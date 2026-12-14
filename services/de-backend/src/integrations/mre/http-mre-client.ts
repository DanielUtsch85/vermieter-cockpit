import { z } from 'zod';
import type { MreEditableProperty, MrePropertyAmendment } from '../../domains/property-reference/index.js';
import { ExactDecimal, Money, RoundingMode, checkBusinessDate, zod3 } from '../../shared/index.js';
import {
  MreClientError,
  type MreAddress,
  type MreClient,
  type MreClientErrorCode,
  type MreProperty,
  type MrePropertyWriteResult,
  type MreRealmMembership,
  type MreRentBreakdown,
  type MreTenantDeposit,
  type MreMonthRent,
  type MreTenantRent,
  type MreRawTerm,
  type MreRentPayment,
  type MreRentTerm,
  type MreNoticeDocument,
  type MreNoticeSendResult,
  type MreSentNotice,
  MRE_NOTICE_DOCUMENTS,
  type MreTermWrite,
  type MreTermWriteResult,
} from './mre-client.js';
import { decimalText, propertyWriteBody, toEditable } from './mre-property-body.js';

export { decimalText, propertyWriteBody } from './mre-property-body.js';

/**
 * MreClient over the MRE landlord API (`/api/v2`, reached through the MRE
 * gateway), verified against the pinned baseline 479d0ad (ADR-036):
 *
 * - `GET /realms` runs MRE's `needAccessToken` → `checkOrganization` →
 *   `notRoles(['tenant'])` chain: 401 for a missing/invalid/expired token,
 *   403 for a tenant session token, otherwise the realms whose `members`
 *   contain the token's account email (secrets already stripped by MRE).
 * - `GET /properties` with `organizationid` returns only that Realm's
 *   properties (mre-integration.md §21.1); 404 when the Realm is not the
 *   caller's. `GET /properties/:id` is not used:
 *   it answers 500 instead of 404 for an unknown or foreign id.
 * - `GET /tenants` with `organizationid` returns every Tenant of that Realm; it
 *   has no filter (mre-integration.md §20.1). `GET /tenants/:id` is not used
 *   either: it also answers 500 for an unknown id.
 * - `GET /rents/tenant/:id/:term` returns one rent term of a Tenant of that Realm;
 *   404 for an unknown Tenant or term (api-design.md §37.1).
 *
 * Only the fields DE needs are read; the MRE DTO never leaves this file.
 */

/**
 * Structure errors (missing `_id`, `members` not an array) reject the whole
 * response. A single member with an unknown shape or role (legacy data, or a role
 * added by a later MRE release) is dropped on its own: a dropped member gets no
 * access, and the caller's other Realms stay usable.
 */
const memberDto = z.object({
  email: z.string().min(1),
  role: z.enum(['administrator', 'renter']),
});
const realmDto = z.object({
  _id: z.string().min(1),
  name: z.string(),
  members: zod3.array(z.unknown()),
});
const realmsDto = zod3.array(realmDto);

/**
 * Every property needs an `_id`, otherwise the whole response is rejected: a
 * silently dropped entry would turn an existing Property into "not found".
 * Display fields are optional cache values; a malformed one is left out.
 */
const propertiesDto = zod3.array(z.object({ _id: z.string().min(1) }).passthrough());
/**
 * Only the `_id` of a Tenant is read; the rest (personal data) is dropped here and never logged
 * (mre-integration.md §20.1). A Tenant without `_id` rejects the whole response, as for properties.
 */
const tenantsDto = zod3.array(z.object({ _id: z.string().min(1) }));
/** The same list for one Tenant's deposit fields (api-design.md §47.1): anything but a finite number is no value. */
const tenantDepositsDto = zod3.array(z.object({ _id: z.string().min(1), guaranty: z.unknown().optional(), guarantyPayback: z.unknown().optional() }));
/**
 * The Tenant list's lease (§37.6): the frequency and, of each property, its rent, its dates (`DD/MM/YYYY`, as
 * `toOccupantData` formats them) and its expenses; a property without its record is skipped, as `computeRent` does.
 */
const leaseDate = z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/);
const tenantLeasesDto = zod3.array(
  z.object({
    _id: z.string().min(1),
    frequency: z.string().optional(),
    properties: zod3
      .array(
        z.object({
          property: z.unknown().optional(),
          rent: zod3.number().nullish(),
          entryDate: leaseDate.nullish(),
          exitDate: leaseDate.nullish(),
          expenses: zod3.array(z.object({ amount: zod3.number(), beginDate: leaseDate.nullish(), endDate: leaseDate.nullish() })).nullish(),
        }),
      )
      .optional(),
  }),
);
/** A lease entry's populated property record (§37.6, #368): only its MRE id is read. */
const propertyRecordId = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) });
/** A rent term of `GET /rents/tenant/:id/:term`: only its key, its amount due and its payments are read. */
const rentTermDto = z.object({
  term: zod3.integer(),
  totalWithoutBalanceAmount: zod3.number(),
  payments: zod3.array(
    z.object({
      date: z.unknown().optional(),
      amount: zod3.number(),
      type: z.unknown().optional(),
      reference: z.unknown().optional(),
    }),
  ),
  /** Read by `noticesOf` only: the template and `sentDate` of each sending (api-design.md §37.12 rule 2). */
  emailStatus: z.unknown().optional(),
});
/**
 * `GET /rents/:year/:month`: of each rent only the Tenant's `_id`, its term, its amount due, MRE's own state of the
 * term (`status`, `totalAmount`, `balance`, `payment`; api-design.md §37.9 rule 3) and, of `emailStatus`, the template
 * and `sentDate` of each sending (§37.12 rule 2) are read. The occupant, the payments, `sentTo` and the rest are
 * dropped unread.
 */
const monthDto = z.object({
  rents: zod3.array(
    z.object({
      _id: z.string().regex(/^[0-9a-f]{24}$/),
      term: zod3.integer(),
      totalWithoutBalanceAmount: zod3.number(),
      status: z.enum(['', 'paid', 'partiallypaid', 'notpaid']),
      totalAmount: zod3.number(),
      balance: zod3.number(),
      payment: zod3.number(),
      emailStatus: z.unknown().optional(),
    }),
  ),
});
/**
 * `GET /rents/tenant/:id` (api-design.md §37.10 rule 4): `{ occupant, rents }`. Of each rent only the six fields of
 * the month read are read; `occupant`, the payments and the rest are dropped unread (not even checked for shape).
 */
const tenantRentsDto = z.object({
  rents: zod3.array(
    z.object({
      term: zod3.integer(),
      totalWithoutBalanceAmount: zod3.number(),
      status: z.enum(['', 'paid', 'partiallypaid', 'notpaid']),
      totalAmount: zod3.number(),
      balance: zod3.number(),
      payment: zod3.number(),
    }),
  ),
});
/** MRE's `status` (`frontdata.js` `toRentData`) to §37.9's state; any other value fails the parse above. */
const MRE_TERM_STATE = { '': 'NOT_DUE', paid: 'PAID', partiallypaid: 'PARTIALLY_PAID', notpaid: 'NOT_PAID' } as const;
/**
 * A rent term for the write-back's round trip (api-design.md §37.4): the Tenant's `_id`, `vatRatio` and the settlement
 * with each payment value kept as MRE sent it. MRE's `toRentData` always answers `promo`, `notepromo`, `extracharge`
 * and `noteextracharge`; `description` may be absent. The occupant and the rest are dropped.
 */
const rawTermDto = z.object({
  _id: z.string().regex(/^[0-9a-f]{24}$/),
  term: zod3.integer(),
  vatRatio: zod3.number().optional(),
  payments: zod3.array(
    z.object({
      date: z.unknown().optional(),
      amount: z.unknown().optional(),
      type: z.unknown().optional(),
      reference: z.unknown().optional(),
      description: z.unknown().optional(),
    }),
  ),
  promo: zod3.number(),
  notepromo: z.string(),
  extracharge: zod3.number(),
  noteextracharge: z.string(),
  description: z.string().nullish(),
});
/** `get`'s answer for a `404` the caller reads as "not there". */
const ABSENT = Symbol('ABSENT');
const addressPart = z.string().optional().catch(undefined);
const addressDto = z.object({
  street1: addressPart,
  street2: addressPart,
  zipCode: addressPart,
  city: addressPart,
  state: addressPart,
  country: addressPart,
});

export interface HttpMreClientOptions {
  /** MRE landlord API base URL including `/api/v2`, e.g. `http://gateway:8080/api/v2`. */
  readonly apiBaseUrl: string;
  /** Per-request timeout. */
  readonly timeoutMs: number;
  readonly fetch?: typeof globalThis.fetch;
}

export class HttpMreClient implements MreClient {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof globalThis.fetch;

  constructor(private readonly options: HttpMreClientOptions) {
    this.baseUrl = options.apiBaseUrl.replace(/\/+$/, '');
    this.fetchFn = options.fetch ?? globalThis.fetch;
  }

  async listRealms(accessToken: string): Promise<readonly MreRealmMembership[]> {
    const body = await this.get('/realms', accessToken);
    const parsed = realmsDto.safeParse(body);
    if (!parsed.success) {
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE realms shape: ${parsed.error.message}`);
    }
    return parsed.data.map((realm) => ({
      mreRealmId: realm._id,
      name: realm.name,
      members: realm.members.flatMap((member) => {
        const parsedMember = memberDto.safeParse(member);
        return parsedMember.success ? [{ email: parsedMember.data.email, role: parsedMember.data.role }] : [];
      }),
    }));
  }

  async listProperties(accessToken: string, mreRealmId: string): Promise<readonly MreProperty[]> {
    // checkOrganization answers 404 when the Realm is not one of the caller's
    // (membership revoked after the access guard ran): no access, not an outage.
    const body = await this.get('/properties', accessToken, mreRealmId, 'FORBIDDEN');
    const parsed = propertiesDto.safeParse(body);
    if (!parsed.success) {
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE properties shape: ${parsed.error.message}`);
    }
    return parsed.data.map((property) => ({
      mrePropertyId: property._id,
      name: typeof property['name'] === 'string' && property['name'] !== '' ? property['name'] : null,
      address: toAddress(property['address']),
      surface: toSurface(property['surface']),
    }));
  }

  async listTenantIds(accessToken: string, mreRealmId: string): Promise<readonly string[]> {
    const body = await this.get('/tenants', accessToken, mreRealmId, 'FORBIDDEN');
    const parsed = tenantsDto.safeParse(body);
    if (!parsed.success) {
      // The issue paths only, never the values: the body holds personal data.
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE tenants shape at ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
    }
    return parsed.data.map((tenant) => tenant._id);
  }

  async readTenantDeposit(accessToken: string, mreRealmId: string, mreTenantId: string): Promise<MreTenantDeposit | undefined> {
    const body = await this.get('/tenants', accessToken, mreRealmId, 'FORBIDDEN');
    const parsed = tenantDepositsDto.safeParse(body);
    if (!parsed.success) {
      // The issue paths only, never the values: the body holds personal data.
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE tenants shape at ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
    }
    const tenant = parsed.data.find((t) => t._id === mreTenantId);
    if (tenant === undefined) return undefined;
    const amount = (value: unknown) => (typeof value === 'number' ? (toCents(value) ?? null) : null);
    const guaranty = amount(tenant.guaranty);
    return { guaranty: guaranty !== null && guaranty.isPositive() ? guaranty : null, guarantyPayback: amount(tenant.guarantyPayback) };
  }

  async readRentBreakdown(accessToken: string, mreRealmId: string, mreTenantId: string, term: string): Promise<MreRentBreakdown | undefined> {
    const body = await this.get('/tenants', accessToken, mreRealmId, 'FORBIDDEN');
    const parsed = tenantLeasesDto.safeParse(body);
    if (!parsed.success) {
      // The issue paths only, never the values: the body holds personal data.
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE tenants shape at ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
    }
    const tenant = parsed.data.find((t) => t._id === mreTenantId);
    if (tenant === undefined || !/^\d{10}$/.test(term)) return undefined;
    const termRead = await this.readRentTerm(accessToken, mreRealmId, mreTenantId, term);
    if (termRead === undefined) return undefined;
    // tasks/1_base.js: the properties whose entry and exit enclose the term, and of each the expenses whose dates do,
    // compared at the lease's frequency (a month for `months`, else the day).
    const unit = (tenant.frequency ?? 'months') === 'months' ? 6 : 8;
    const key = term.slice(0, unit);
    const dateKey = (date: string | null | undefined) =>
      date == null ? undefined : `${date.slice(6, 10)}${date.slice(3, 5)}${date.slice(0, 2)}`.slice(0, unit);
    const encloses = (from: string | null | undefined, to: string | null | undefined) => {
      const [a, b] = [dateKey(from), dateKey(to)];
      return (a === undefined || a <= key) && (b === undefined || key <= b);
    };
    let rent = 0;
    let charges = 0;
    const mrePropertyIds: string[] = [];
    for (const p of tenant.properties ?? []) {
      if (p.property == null || !encloses(p.entryDate, p.exitDate)) continue;
      rent += p.rent ?? 0;
      for (const e of p.expenses ?? []) if (encloses(e.beginDate ?? p.entryDate, e.endDate ?? p.exitDate)) charges += e.amount;
      // #368: only the record's `_id` is kept; its name and address never reach the result or an error message.
      const id = propertyRecordId.safeParse(p.property);
      if (!id.success) throw new MreClientError('UNAVAILABLE', 'Unexpected MRE lease property id');
      if (!mrePropertyIds.includes(id.data._id)) mrePropertyIds.push(id.data._id);
    }
    const [rentMoney, chargesMoney] = [toCents(rent), toCents(charges)];
    if (rentMoney === undefined || chargesMoney === undefined) throw new MreClientError('UNAVAILABLE', 'Unexpected MRE lease amount');
    return { rent: rentMoney, charges: chargesMoney, due: termRead.amountDue, mrePropertyIds };
  }

  async rentTermExists(accessToken: string, mreRealmId: string, mreTenantId: string, term: string): Promise<boolean> {
    return (await this.readRentTerm(accessToken, mreRealmId, mreTenantId, term)) !== undefined;
  }

  async readRentTerm(accessToken: string, mreRealmId: string, mreTenantId: string, term: string): Promise<MreRentTerm | undefined> {
    const body = await this.get(`/rents/tenant/${encodeURIComponent(mreTenantId)}/${encodeURIComponent(term)}`, accessToken, mreRealmId, 'ABSENT');
    if (body === ABSENT) return undefined;
    // Only the term key, the amount due and the payments are read; the rest (the Tenant's name and contact data,
    // a payment's description) is dropped here and never appears in an error message.
    const parsed = rentTermDto.safeParse(body);
    if (!parsed.success || String(parsed.data.term) !== term) {
      throw new MreClientError('UNAVAILABLE', 'Unexpected MRE rent term shape');
    }
    const amountDue = toCents(parsed.data.totalWithoutBalanceAmount);
    const payments = parsed.data.payments.map((p): MreRentPayment | undefined => {
      const amount = toCents(p.amount);
      return amount === undefined ? undefined : { date: toBusinessDate(p.date), amount, type: textOrNull(p.type), reference: textOrNull(p.reference) };
    });
    if (amountDue === undefined || payments.some((p) => p === undefined)) {
      throw new MreClientError('UNAVAILABLE', 'Unexpected MRE rent term amount');
    }
    return { amountDue, payments: payments as MreRentPayment[], notices: noticesOf(parsed.data.emailStatus) };
  }

  async listRentTerms(accessToken: string, mreRealmId: string, year: number, month: number): Promise<readonly MreMonthRent[]> {
    // checkOrganization answers 404 when the Realm is not one of the caller's: no access, not an outage.
    const body = await this.get(`/rents/${year}/${String(month).padStart(2, '0')}`, accessToken, mreRealmId, 'FORBIDDEN');
    const parsed = monthDto.safeParse(body);
    // The issue paths only, never the values: the body holds the Tenants' personal data.
    if (!parsed.success) {
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE month shape at ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
    }
    const rents = parsed.data.rents.map((r): MreMonthRent | undefined => {
      // Each amount rounded to the cent on its own before anything is summed (§37.9 edge case 8).
      const [amountDue, totalAmount, balance, payment] = [r.totalWithoutBalanceAmount, r.totalAmount, r.balance, r.payment].map(toCents);
      const term = String(r.term);
      if (amountDue === undefined || totalAmount === undefined || balance === undefined || payment === undefined || !/^\d{10}$/.test(term)) return undefined;
      return {
        mreTenantId: r._id,
        term,
        amountDue,
        mre: { state: MRE_TERM_STATE[r.status], totalAmount, balance, payment },
        notices: noticesOf(r.emailStatus),
      };
    });
    // No partial list (§37.8): one rent that does not read makes the whole month UNAVAILABLE.
    if (rents.some((r) => r === undefined)) throw new MreClientError('UNAVAILABLE', 'Unexpected MRE month amount');
    return rents as MreMonthRent[];
  }

  async listTenantRents(accessToken: string, mreRealmId: string, mreTenantId: string): Promise<readonly MreTenantRent[] | undefined> {
    const body = await this.get(`/rents/tenant/${encodeURIComponent(mreTenantId)}`, accessToken, mreRealmId, 'ABSENT');
    if (body === ABSENT) return undefined;
    const parsed = tenantRentsDto.safeParse(body);
    // The issue paths only, never the values: the body holds the Tenant's personal data.
    if (!parsed.success) {
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE rent history shape at ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
    }
    const rents = parsed.data.rents.map((r): MreTenantRent | undefined => {
      const [amountDue, totalAmount, balance, payment] = [r.totalWithoutBalanceAmount, r.totalAmount, r.balance, r.payment].map(toCents);
      const term = String(r.term);
      if (amountDue === undefined || totalAmount === undefined || balance === undefined || payment === undefined || !/^\d{10}$/.test(term)) return undefined;
      return { term, amountDue, mre: { state: MRE_TERM_STATE[r.status], totalAmount, balance, payment } };
    });
    // No partial list (§37.10 rule 4): one rent that does not read makes the whole history UNAVAILABLE.
    if (rents.some((r) => r === undefined)) throw new MreClientError('UNAVAILABLE', 'Unexpected MRE rent history amount');
    return rents as MreTenantRent[];
  }

  async readRentTermForWriteBack(accessToken: string, mreRealmId: string, mreTenantId: string, term: string): Promise<MreRawTerm | undefined> {
    const body = await this.get(`/rents/tenant/${encodeURIComponent(mreTenantId)}/${encodeURIComponent(term)}`, accessToken, mreRealmId, 'ABSENT');
    if (body === ABSENT) return undefined;
    const raw = toRawTerm(body, mreTenantId, term);
    if (raw === undefined) throw new MreClientError('UNAVAILABLE', 'Unexpected MRE rent term shape');
    return raw;
  }

  async writeRentTermPayments(accessToken: string, mreRealmId: string, mreTenantId: string, term: string, write: MreTermWrite): Promise<MreTermWriteResult> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/rents/payment/${encodeURIComponent(mreTenantId)}/${encodeURIComponent(term)}`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json', 'content-type': 'application/json', organizationid: mreRealmId },
        // MRE's _updateByTerm looks the Tenant up by the body's _id and never reads the path's (review on #75).
        body: JSON.stringify({ _id: mreTenantId, ...write }),
        signal: AbortSignal.timeout(this.options.timeoutMs),
        redirect: 'error',
      });
    } catch (error) {
      return { kind: 'NO_ANSWER', message: `MRE request failed: ${String(error)}` };
    }
    if (response.status === 401) throw new MreClientError('UNAUTHENTICATED', 'MRE rejected the access token');
    if (response.status === 403) throw new MreClientError('FORBIDDEN', 'MRE refused the caller');
    // checkOrganization answers 404 when the Realm is not one of the caller's: no access, nothing written.
    if (response.status === 404) throw new MreClientError('FORBIDDEN', 'MRE does not grant access to this Realm');
    if (response.status !== 200) return { kind: 'REFUSED', status: response.status };
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { kind: 'NO_ANSWER', message: 'MRE returned a non-JSON body' };
    }
    const saved = toRawTerm(body, mreTenantId, term);
    // An unreadable answer says nothing about what MRE saved: the caller reads the term again.
    return saved === undefined ? { kind: 'NO_ANSWER', message: 'Unexpected MRE rent term shape' } : { kind: 'ANSWERED', term: saved };
  }

  async readEditableProperty(accessToken: string, mreRealmId: string, mrePropertyId: string): Promise<MreEditableProperty | undefined> {
    // checkOrganization answers 404 when the Realm is not one of the caller's: no access, not an outage.
    const body = await this.get('/properties', accessToken, mreRealmId, 'FORBIDDEN');
    const listed = propertiesDto.safeParse(body);
    if (!listed.success) throw new MreClientError('UNAVAILABLE', `Unexpected MRE properties shape: ${listed.error.message}`);
    const found = listed.data.find((property) => property._id === mrePropertyId);
    if (found === undefined) return undefined;
    const property = toEditable(found);
    // The paths only, never the values: a property's answer may hold a Tenant's name (`occupantLabel`).
    if (property === undefined) throw new MreClientError('UNAVAILABLE', 'Unexpected MRE property shape');
    return property;
  }

  async amendProperty(accessToken: string, mreRealmId: string, mrePropertyId: string, write: MrePropertyAmendment): Promise<MrePropertyWriteResult> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/properties/${encodeURIComponent(mrePropertyId)}`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json', 'content-type': 'application/json', organizationid: mreRealmId },
        // MRE's update looks the property up by the body's _id and never reads the path's (§37.11 point 1).
        body: JSON.stringify(propertyWriteBody(mrePropertyId, write)),
        signal: AbortSignal.timeout(this.options.timeoutMs),
        redirect: 'error',
      });
    } catch (error) {
      return { kind: 'NO_ANSWER', message: `MRE request failed: ${String(error)}` };
    }
    if (response.status === 401) throw new MreClientError('UNAUTHENTICATED', 'MRE rejected the access token');
    if (response.status === 403) throw new MreClientError('FORBIDDEN', 'MRE refused the caller');
    // checkOrganization answers 404 when the Realm is not one of the caller's: no access, nothing written.
    if (response.status === 404) throw new MreClientError('FORBIDDEN', 'MRE does not grant access to this Realm');
    if (response.status !== 200) return { kind: 'REFUSED', status: response.status };
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { kind: 'NO_ANSWER', message: 'MRE returned a non-JSON body' };
    }
    const saved = toEditable(body);
    // An unreadable answer, or one of another property, says nothing about what MRE saved: the caller reads again.
    return saved === undefined || saved.mrePropertyId !== mrePropertyId
      ? { kind: 'NO_ANSWER', message: 'Unexpected MRE property shape' }
      : { kind: 'ANSWERED', property: saved };
  }

  async sendNotice(accessToken: string, mreRealmId: string, mreTenantId: string, term: string, document: MreNoticeDocument): Promise<MreNoticeSendResult> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/emails`, {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json', 'content-type': 'application/json', organizationid: mreRealmId },
        // One Tenant and one term: with several, MRE pairs the n-th term with the n-th Tenant it finds (§37.12 point 4).
        body: JSON.stringify({ document, tenantIds: [mreTenantId], terms: [term], year: Number(term.slice(0, 4)), month: Number(term.slice(4, 6)) }),
        signal: AbortSignal.timeout(this.options.timeoutMs),
        redirect: 'error',
      });
    } catch {
      return { kind: 'NO_ANSWER' };
    }
    if (response.status === 401) throw new MreClientError('UNAUTHENTICATED', 'MRE rejected the access token');
    if (response.status === 403) throw new MreClientError('FORBIDDEN', 'MRE refused the caller');
    if (response.status === 404) throw new MreClientError('FORBIDDEN', 'MRE does not grant access to this Realm');
    // The body is never read on a failure: MRE's error entry names the Tenant (#489).
    if (response.status !== 200) return { kind: 'FAILED', status: response.status };
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { kind: 'NO_ANSWER' };
    }
    return noticeSendResultOf(body, mreTenantId);
  }

  private async get(path: string, accessToken: string, mreRealmId?: string, notFound: MreClientErrorCode | 'ABSENT' = 'UNAVAILABLE'): Promise<unknown> {
    const headers: Record<string, string> = { authorization: `Bearer ${accessToken}`, accept: 'application/json' };
    if (mreRealmId !== undefined) headers['organizationid'] = mreRealmId;
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        headers,
        signal: AbortSignal.timeout(this.options.timeoutMs),
        // Never follow a redirect with the caller's token; a redirect means a misconfigured gateway.
        redirect: 'error',
      });
    } catch (error) {
      throw new MreClientError('UNAVAILABLE', `MRE request failed: ${String(error)}`);
    }

    if (response.status === 401) throw new MreClientError('UNAUTHENTICATED', 'MRE rejected the access token');
    if (response.status === 403) throw new MreClientError('FORBIDDEN', 'MRE refused the caller');
    if (response.status === 404 && notFound === 'FORBIDDEN') {
      throw new MreClientError('FORBIDDEN', 'MRE does not grant access to this Realm');
    }
    if (response.status === 404 && notFound === 'ABSENT') return ABSENT;
    if (response.status !== 200) {
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE status ${response.status}`);
    }

    try {
      return await response.json();
    } catch {
      throw new MreClientError('UNAVAILABLE', 'MRE returned a non-JSON body');
    }
  }
}

/**
 * The sendings of a rent's `emailStatus` (api-design.md §37.12 rule 2), newest first. MRE (`frontdata.js` `toRentData`)
 * spreads the emailer's rows of the term into it, one list per template (`rentcall: [{ sentTo, sentDate }, …]`), beside
 * its own `status`, `last` and `count`. Only the four templates' lists are read, and of each entry only `sentDate`:
 * `sentTo` is never read, so it cannot reach a DTO, a log or an error. An entry whose `sentDate` is not a time is
 * skipped; `emailStatus` missing or of another shape reads as no sending. The notices never make a rent unreadable.
 */
/**
 * MRE's answer to `POST /emails` for one Tenant (the shape of #489): `[{ name, tenantId, document, term, "0": { …, status:
 * { id } }, "1": … }]`, one numbered result per contact address. Only `tenantId`, the numbered keys' `status.id` and
 * whether `error` is there are looked at; `name`, `email`, `status.to` and `status.message` are never read.
 */
function noticeSendResultOf(body: unknown, mreTenantId: string): MreNoticeSendResult {
  if (!Array.isArray(body) || body.length !== 1) return { kind: 'FAILED', status: 200 };
  const entry: unknown = body[0];
  if (typeof entry !== 'object' || entry === null) return { kind: 'FAILED', status: 200 };
  const record = entry as Record<string, unknown>;
  if (record['tenantId'] !== mreTenantId || 'error' in record) return { kind: 'FAILED', status: 200 };
  const ids = Object.keys(record)
    .filter((key) => /^\d+$/.test(key))
    .map((key) => {
      const result = record[key];
      const status = typeof result === 'object' && result !== null ? (result as Record<string, unknown>)['status'] : undefined;
      const id = typeof status === 'object' && status !== null ? (status as Record<string, unknown>)['id'] : undefined;
      return typeof id === 'string' && id !== '' ? id : undefined;
    });
  // Any real message id means a mail left, even if another address of the Tenant has none.
  if (ids.some((id) => id !== undefined && id !== '<devid>')) return { kind: 'SENT' };
  if (ids.length > 0 && ids.every((id) => id === '<devid>')) return { kind: 'NOT_SENT' };
  return { kind: 'FAILED', status: 200 };
}

function noticesOf(emailStatus: unknown): MreSentNotice[] {
  if (typeof emailStatus !== 'object' || emailStatus === null) return [];
  const notices: MreSentNotice[] = [];
  for (const document of MRE_NOTICE_DOCUMENTS) {
    const sendings: unknown = (emailStatus as Record<string, unknown>)[document];
    if (!Array.isArray(sendings)) continue;
    for (const sending of sendings as unknown[]) {
      const sentDate = typeof sending === 'object' && sending !== null ? (sending as Record<string, unknown>)['sentDate'] : undefined;
      const time = typeof sentDate === 'string' ? Date.parse(sentDate) : Number.NaN;
      if (Number.isFinite(time)) notices.push({ document, sentAt: new Date(time).toISOString() });
    }
  }
  return notices.sort((a, b) => (a.sentAt < b.sentAt ? 1 : a.sentAt > b.sentAt ? -1 : 0));
}

/**
 * An MRE float amount as Money (api-design.md §37.2): exactly its shortest round-trip decimal text, exponent notation
 * included (`grandTotal − balance` of a term with 0 due gives e.g. `2.831068712794149e-15`, review on #78), rounded
 * half-up to the cent. decimal.js' HALF_UP rounds a negative half away from zero (`-0.005` → `-0.01`), and a rounded
 * negative zero is `0.00`. Undefined for a non-finite amount or one outside Money's range.
 */
function toCents(value: number): Money | undefined {
  const text = decimalText(value);
  if (text === undefined) return undefined;
  try {
    return Money.rounded(ExactDecimal.of(text), 'EUR', RoundingMode.HALF_UP);
  } catch {
    return undefined;
  }
}

/** A term of the read or of the PATCH's answer, for the Tenant and term asked; undefined for any other shape. */
function toRawTerm(body: unknown, mreTenantId: string, term: string): MreRawTerm | undefined {
  const parsed = rawTermDto.safeParse(body);
  if (!parsed.success || parsed.data._id !== mreTenantId || String(parsed.data.term) !== term) return undefined;
  const d = parsed.data;
  return {
    mreTenantId: d._id,
    term: String(d.term),
    vatRatio: d.vatRatio ?? 0,
    payments: d.payments.map((p) => ({ date: p.date, amount: p.amount, type: p.type, reference: p.reference, description: p.description })),
    promo: d.promo,
    notepromo: d.notepromo,
    extracharge: d.extracharge,
    noteextracharge: d.noteextracharge,
    description: d.description ?? '',
  };
}

/** MRE's payment date `DD/MM/YYYY` as a business date, or null. */
function toBusinessDate(value: unknown): MreRentPayment['date'] {
  if (typeof value !== 'string') return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (match === null) return null;
  const result = checkBusinessDate(`${match[3]}-${match[2]}-${match[1]}`);
  return 'date' in result ? result.date : null;
}

const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);

/** The address parts MRE has, or null when there are none. */
function toAddress(value: unknown): MreAddress | null {
  const parsed = addressDto.safeParse(value);
  if (!parsed.success) return null;
  const parts = Object.fromEntries(Object.entries(parsed.data).filter(([, part]) => part !== undefined && part !== ''));
  return Object.keys(parts).length === 0 ? null : parts;
}

/**
 * MRE `surface` is a JS number. Its shortest round-trip decimal text (64.5 →
 * "64.5") is taken exactly, never through float arithmetic. Negative,
 * non-finite or exponent-notation values are not a usable surface and are left out.
 */
function toSurface(value: unknown): ExactDecimal | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  try {
    return ExactDecimal.of(String(value));
  } catch {
    return null;
  }
}
