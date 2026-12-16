import { createHmac } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** The four rent-notice templates MRE's emailer sends (api-design.md §37.12). */
const NOTICE_TEMPLATES = ['rentcall', 'rentcall_reminder', 'rentcall_last_reminder', 'invoice'] as const;

/**
 * Minimal stand-in for the MRE gateway + API `GET /api/v2/realms`, mirroring the
 * pinned baseline (479d0ad) middleware chain: HS256 JWT verified with the access
 * token secret (401 on failure/expiry), tenant tokens refused (403), realms
 * filtered by member email for account tokens; application and service tokens
 * get 200 with their associated realm, as `checkOrganization` does.
 *
 * `GET /api/v2/properties` (account tokens) answers the properties of the Realm
 * in the `organizationid` header; a missing header or a Realm the account is
 * not a member of is a 404, as upstream (mre-integration.md §21.1). `GET /api/v2/tenants` does the
 * same with the Realm's tenants, ignoring any query string as upstream does (§20.1).
 *
 * `GET /api/v2/rents/tenant/:id/:term` answers one rent term of a Tenant of the Realm in `organizationid`, as
 * `_rentOfOccupant` does: the Tenant is looked up together with `rents.term = term`, so an unknown Tenant, an unknown
 * term and a Tenant of another Realm are all `404` (api-design.md §37.1). `GET /api/v2/rents/:year/:month` answers
 * `{ overview, rents }` with every Tenant's rent of that month and its occupant (§37.3). `GET /api/v2/rents/tenant/:id`
 * answers `{ occupant, rents }` with every term of the Tenant, as `rentsOfOccupant` does (§37.10 rule 4); `404` for an
 * unknown Tenant and one of another Realm.
 *
 * `PATCH /api/v2/rents/payment/:id/:term` behaves as `_updateByTerm` (§37.4): the Tenant comes from the body's `_id`
 * (`500` without it, for another Realm's Tenant or a term it does not have); the settlement is replaced: payments
 * with `amount` > 0 normalised (`date || ''`, `Number(amount)`, …), `promo` and `extracharge` divided by
 * `1 + vatRatio`, the description; the answer is the saved term. A term reads `promo` and `extracharge` multiplied back
 * and rounded to the cent under VAT, notes each ended by `\n`, as `toRentData` does.
 *
 * `PATCH /api/v2/properties/:id` behaves as `propertymanager.update` with the `api` overlay (api-design.md §37.11, pinned
 * by the contract test): `realmId` is dropped and a top-level `$` key is `422`; the property comes from the body's `_id`,
 * never the path's (`500` without a match in the Realm); the fields sent are set, `address` replaced whole, Mongoose's
 * strict mode drops unknown keys; the answer is the saved property with `phone`, `digicode` and the occupancy. Test
 * support only.
 */

export const FAKE_SECRET = 'test-access-token-secret';

export function signJwt(payload: Record<string, unknown>, secret = FAKE_SECRET, expiresInSeconds = 30): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = Buffer.from(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds })).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifyJwt(token: string): Record<string, unknown> | undefined {
  const [header, body, signature] = token.split('.');
  if (header === undefined || body === undefined || signature === undefined) return undefined;
  const expected = createHmac('sha256', FAKE_SECRET).update(`${header}.${body}`).digest('base64url');
  if (expected !== signature) return undefined;
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
  if (typeof payload['exp'] !== 'number' || payload['exp'] * 1000 <= Date.now()) return undefined;
  return payload;
}

export interface FakeRealm {
  _id: string;
  name: string;
  members: { name: string; email: string; role: 'administrator' | 'renter'; registered: boolean }[];
  applications: { clientId: string; [extra: string]: unknown }[];
  /** Served by GET /properties only, never as part of the realm. */
  properties?: Record<string, unknown>[];
  /** Served by GET /tenants only, never as part of the realm. */
  tenants?: Record<string, unknown>[];
  /** Rent terms (`YYYYMMDDHH` numbers) per Tenant `_id`, served by the rent routes only. */
  rents?: Record<string, number[]>;
  /**
   * The fields of a rent term per `tenantId/term`, as MRE's `toRentData` answers them; a term without an entry answers
   * `totalWithoutBalanceAmount` 800 and no payments. Values are sent as given, floats included.
   */
  rentTerms?: Record<string, FakeRentTerm>;
  [extra: string]: unknown;
}

/** A term's stored fields: the settlement as MRE keeps it (discounts and debts net of VAT), read through `termView`. */
export interface FakeRentTerm {
  totalWithoutBalanceAmount?: unknown;
  payments?: unknown;
  /** The balance carried into the term; 0 by default. */
  balance?: unknown;
  /**
   * MRE's `status`, `totalAmount` and `payment` (§37.9). By default computed as `toRentData` does: `totalAmount` is the
   * amount due plus the balance, `payment` the sum of the payments, `status` `paid`, `partiallypaid` or `notpaid`.
   * MRE's `''` for a term after the current month depends on the clock, so the fake sends it only when given; the
   * contract test pins it against the image. Given values are sent as given.
   */
  status?: unknown;
  totalAmount?: unknown;
  payment?: unknown;
  /** The Tenant's `vatRatio`, kept per term here. */
  vatRatio?: number;
  /** Settlement discounts (`promo`) and debts (`extracharge`), net amounts as stored. */
  discounts?: { amount: number; description: string }[];
  debts?: { amount: number; description: string }[];
  description?: string;
  /**
   * MRE's `emailStatus` of the term (§37.12 rule 2), sent as given by the month read and the read of one term; MRE's
   * history read `GET /rents/tenant/:id` has none (`rentsOfOccupant` reads no e-mail status), so it never sends it.
   */
  emailStatus?: unknown;
}

/** Switches for the next PATCHes, taken in order: fail with `500` unapplied, or apply and drop the answer. */
export type FakePatchFault = 'FAIL' | 'DROP_ANSWER';

/**
 * Switches for the next `POST /emails`, taken in order: `FAIL` answers `500`; `ERROR_ENTRY` answers `200` with MRE's
 * error entry; `DROP_ANSWER` records the sending and drops the answer; `DROP_UNSENT` drops the answer, nothing sent;
 * `UNRECORDED` answers a real sending without recording it in the term's `emailStatus`; `FAIL_RECORDED` records the
 * sending and answers `500` all the same (MRE's emailer: one contact sent and recorded, another refused, review on #493).
 */
export type FakeEmailFault = 'FAIL' | 'ERROR_ENTRY' | 'DROP_ANSWER' | 'DROP_UNSENT' | 'UNRECORDED' | 'FAIL_RECORDED';

/** The fields `propertymanager.update` sets (the Property schema, `services/common/src/collections/property.ts`). */
const PROPERTY_FIELDS = ['type', 'name', 'description', 'surface', 'price', 'phone', 'digicode', 'address'];

export interface FakeMre {
  apiBaseUrl: string;
  /** The bodies of every property PATCH MRE applied, in order. */
  propertyPatches: unknown[];
  /** Faults for the next property PATCHes, consumed one per PATCH that reaches a property. */
  propertyFaults: FakePatchFault[];
  /** Run before the next property PATCHes are applied, one per PATCH: a change in MRE's form between DE's read and its PATCH. */
  beforePropertyPatch: (() => void)[];
  requests: { path: string; authorization: string | undefined; organizationid: string | undefined }[];
  /** The bodies of every Tenant PATCH MRE applied, in order (§37.13). */
  tenantPatches: Record<string, unknown>[];
  /** Faults for the next Tenant PATCHes, consumed one per PATCH that reaches a Tenant; `REFUSE_409` as MRE's lost-payment refusal. */
  tenantFaults: (FakePatchFault | 'REFUSE_409')[];
  /** Run before the next Tenant PATCHes are applied, one per PATCH (e.g. MRE's own rebuild of the terms). */
  beforeTenantPatch: ((tenant: Record<string, unknown>) => void)[];
  /** The bodies of every PATCH MRE applied, in order. */
  patches: unknown[];
  /** Faults for the next PATCHes, consumed one per PATCH. */
  faults: FakePatchFault[];
  /**
   * MRE's emailer: `false` (the default) answers as with `ALLOW_SENDING_EMAILS` off, status id `<devid>` and nothing
   * recorded; `true` records each sending in the term's `emailStatus` and answers a message id.
   */
  emailSending: { on: boolean };
  /** The bodies of every `POST /emails` that reached a Realm, in order. */
  emails: unknown[];
  /** Faults for the next `POST /emails`, consumed one per request that reaches a Realm. */
  emailFaults: FakeEmailFault[];
  /** Run before the next `POST /emails` answer, one per request: e.g. to hold the answer back. */
  beforeEmailAnswer: (() => Promise<void>)[];
  close(): Promise<void>;
}

/** A term as `toRentData` answers it, with `_id` and `vatRatio` (§37.4). */
function termView(tenantId: string, term: number, fields: FakeRentTerm = {}, withEmailStatus = true): Record<string, unknown> {
  const vat = fields.vatRatio ?? 0;
  const gross = (amount: number) => (vat && amount > 0 ? Math.round(amount * (1 + vat) * 100) / 100 : amount);
  const promo = (fields.discounts ?? []).reduce((sum, d) => sum + d.amount, 0);
  const extracharge = (fields.debts ?? []).reduce((sum, d) => sum + d.amount, 0);
  return {
    _id: tenantId,
    term,
    month: Number(String(term).slice(4, 6)),
    year: Number(String(term).slice(0, 4)),
    totalWithoutBalanceAmount: fields.totalWithoutBalanceAmount ?? 800,
    payments: fields.payments ?? [],
    ...mreState(fields),
    promo: gross(promo),
    notepromo: (fields.discounts ?? []).map((d) => `${d.description}\n`).join(''),
    extracharge: gross(extracharge),
    noteextracharge: (fields.debts ?? []).map((d) => `${d.description}\n`).join(''),
    description: fields.description,
    vatRatio: vat,
    occupant: { _id: tenantId, name: 'not read by DE', contacts: [{ email: 'tenant@example.com' }] },
    ...(withEmailStatus && fields.emailStatus !== undefined ? { emailStatus: fields.emailStatus } : {}),
  };
}

/** `toRentData`'s `status`, `totalAmount`, `balance` and `payment` (MRE `479d0ad`, `frontdata.js`), unless given; no clock. */
function mreState(fields: FakeRentTerm): Record<string, unknown> {
  const due = typeof fields.totalWithoutBalanceAmount === 'number' ? fields.totalWithoutBalanceAmount : 800;
  const balance = fields.balance ?? 0;
  const paid = Array.isArray(fields.payments)
    ? fields.payments.reduce((sum: number, p: { amount?: unknown }) => sum + (typeof p.amount === 'number' ? p.amount : 0), 0)
    : 0;
  const totalAmount = fields.totalAmount ?? (typeof balance === 'number' ? due + balance : due);
  const payment = fields.payment ?? paid;
  const computed =
    typeof totalAmount === 'number' && typeof payment === 'number' && (totalAmount <= 0 || payment - totalAmount >= 0)
      ? 'paid'
      : typeof payment === 'number' && payment > 0
        ? 'partiallypaid'
        : 'notpaid';
  return { status: fields.status ?? computed, totalAmount, balance, payment };
}

export async function startFakeMre(realms: FakeRealm[]): Promise<FakeMre> {
  const requests: FakeMre['requests'] = [];
  const patches: unknown[] = [];
  const faults: FakePatchFault[] = [];
  const tenantPatches: Record<string, unknown>[] = [];
  const tenantFaults: FakeMre['tenantFaults'] = [];
  const beforeTenantPatch: FakeMre['beforeTenantPatch'] = [];
  const propertyPatches: unknown[] = [];
  const propertyFaults: FakePatchFault[] = [];
  const beforePropertyPatch: (() => void)[] = [];
  const emailSending = { on: false };
  const emails: unknown[] = [];
  const emailFaults: FakeEmailFault[] = [];
  const beforeEmailAnswer: (() => Promise<void>)[] = [];
  const server: Server = createServer((req, res) => {
    const organizationid = req.headers['organizationid'];
    const realmHeader = typeof organizationid === 'string' ? organizationid : undefined;
    requests.push({ path: req.url ?? '', authorization: req.headers.authorization, organizationid: realmHeader });
    // MRE's list routes take no filter: a query string is ignored (mre-integration.md §20.1).
    const path = (req.url ?? '').split('?')[0];
    const rentTerm = /^\/api\/v2\/rents\/tenant\/([^/]+)\/([^/]+)$/.exec(path ?? '');
    const tenantRents = /^\/api\/v2\/rents\/tenant\/([^/]+)$/.exec(path ?? '');
    const rentMonth = /^\/api\/v2\/rents\/(\d{4})\/(\d{1,2})$/.exec(path ?? '');
    const rentPayment = req.method === 'PATCH' ? /^\/api\/v2\/rents\/payment\/([^/]+)\/([^/]+)$/.exec(path ?? '') : null;
    if (rentPayment !== null) {
      patchTerm(req, res, rentPayment[2] ?? '');
      return;
    }
    if (req.method === 'POST' && path === '/api/v2/emails') {
      postEmails(req, res);
      return;
    }
    const tenantPath = req.method === 'PATCH' ? /^\/api\/v2\/tenants\/([^/]+)$/.exec(path ?? '') : null;
    if (tenantPath !== null) {
      patchTenant(req, res, tenantPath[1] ?? '');
      return;
    }
    if (req.method === 'PATCH' && /^\/api\/v2\/properties\/[^/]+$/.test(path ?? '')) {
      patchProperty(req, res);
      return;
    }
    if (
      path !== '/api/v2/realms' &&
      path !== '/api/v2/properties' &&
      path !== '/api/v2/tenants' &&
      rentTerm === null &&
      tenantRents === null &&
      rentMonth === null
    ) {
      res.writeHead(404).end();
      return;
    }
    const token = req.headers.authorization?.split(' ')[1];
    const payload = token === undefined ? undefined : verifyJwt(token);
    const json = (body: unknown) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (rentMonth !== null) {
      const account = payload?.['account'] as { email?: string } | undefined;
      if (account === undefined) {
        res.writeHead(401).end('Unauthorized');
        return;
      }
      const realm = realms.find((r) => r._id === realmHeader && r.members.some((m) => m.email === account.email));
      if (realm === undefined) {
        res.writeHead(404).end();
        return;
      }
      // _getRentsDataByTerm: every Tenant's rents with a term inside the month, as toRentData with the occupant.
      const prefix = `${rentMonth[1]}${String(Number(rentMonth[2])).padStart(2, '0')}`;
      const rents = Object.entries(realm.rents ?? {}).flatMap(([tenantId, terms]) =>
        terms.filter((t) => String(t).startsWith(prefix)).map((t) => termView(tenantId, t, realm.rentTerms?.[`${tenantId}/${t}`])),
      );
      json({ overview: { countAll: rents.length }, rents });
      return;
    }
    if (tenantRents !== null) {
      const account = payload?.['account'] as { email?: string } | undefined;
      if (account === undefined) {
        res.writeHead(401).end('Unauthorized');
        return;
      }
      const realm = realms.find((r) => r._id === realmHeader && r.members.some((m) => m.email === account.email));
      const [, tenantId = ''] = tenantRents;
      // rentsOfOccupant: `_findOccupants(realm, id)`, so an unknown Tenant and one of another Realm are 404.
      const terms = realm?.rents?.[tenantId];
      if (terms === undefined) {
        res.writeHead(404).end();
        return;
      }
      // `{ occupant, rents }`: the occupant as toOccupantData answers it, with personal data DE must not read.
      json({
        occupant: { _id: tenantId, name: 'not read by DE', contacts: [{ email: 'tenant@example.com', phone: '+49 30 0000000' }], street1: 'Musterweg 1' },
        rents: terms.map((t) => termView(tenantId, t, realm?.rentTerms?.[`${tenantId}/${t}`], false)),
      });
      return;
    }
    if (rentTerm !== null) {
      const account = payload?.['account'] as { email?: string } | undefined;
      if (account === undefined) {
        res.writeHead(401).end('Unauthorized');
        return;
      }
      const realm = realms.find((r) => r._id === realmHeader && r.members.some((m) => m.email === account.email));
      const [, tenantId = '', term = ''] = rentTerm;
      // Tenant and term in one lookup, as `_findOccupants(realm, tenantId, Number(term))` filters on `rents.term`.
      const found = realm?.rents?.[tenantId]?.includes(Number(term)) === true;
      if (!found) {
        res.writeHead(404).end();
        return;
      }
      json(termView(tenantId, Number(term), realm?.rentTerms?.[`${tenantId}/${term}`]));
      return;
    }
    if (path === '/api/v2/properties' || path === '/api/v2/tenants') {
      const account = payload?.['account'] as { email?: string } | undefined;
      if (account === undefined) {
        res.writeHead(401).end('Unauthorized');
        return;
      }
      const realm = realms.find((r) => r._id === realmHeader && r.members.some((m) => m.email === account.email));
      if (realm === undefined) {
        res.writeHead(404).end();
        return;
      }
      json((path === '/api/v2/tenants' ? realm.tenants : realm.properties) ?? []);
      return;
    }
    const visible = (list: FakeRealm[]) => list.map(({ properties: _properties, tenants: _tenants, rents: _rents, rentTerms: _rentTerms, ...realm }) => realm);
    const application = payload?.['application'] as { clientId?: string } | undefined;
    if (application !== undefined) {
      json(visible(realms.filter((r) => r.applications.some((a) => a.clientId === application.clientId))));
      return;
    }
    const service = payload?.['service'] as { realmId?: string } | undefined;
    if (service !== undefined) {
      json(visible(realms.filter((r) => r._id === service.realmId)));
      return;
    }
    const account = payload?.['account'] as { email?: string; role?: string } | undefined;
    if (account === undefined) {
      res.writeHead(401).end('Unauthorized');
      return;
    }
    if (account.role === 'tenant') {
      res.writeHead(403).end('Forbidden');
      return;
    }
    json(visible(realms.filter((r) => r.members.some((m) => m.email === account.email))));
  });
  /** `_updateByTerm`: the Tenant from the body's `_id`, never from the path; the whole settlement replaced. */
  function patchTerm(req: IncomingMessage, res: ServerResponse, term: string): void {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const token = req.headers.authorization?.split(' ')[1];
      const account = (token === undefined ? undefined : verifyJwt(token))?.['account'] as { email?: string } | undefined;
      if (account === undefined) {
        res.writeHead(401).end('Unauthorized');
        return;
      }
      const realm = realms.find((r) => r._id === req.headers['organizationid'] && r.members.some((m) => m.email === account.email));
      if (realm === undefined) {
        res.writeHead(404).end();
        return;
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
      const tenantId = typeof body['_id'] === 'string' ? body['_id'] : undefined;
      // findOne({ _id: body._id, realmId }) finds nothing → occupant.frequency throws; payTerm throws outside the contract.
      if (tenantId === undefined || realm.rents?.[tenantId]?.includes(Number(term)) !== true) {
        res.writeHead(500).end('Internal Server Error');
        return;
      }
      const fault = faults.shift();
      if (fault === 'FAIL') {
        res.writeHead(500).end('Internal Server Error');
        return;
      }
      const key = `${tenantId}/${term}`;
      const stored: FakeRentTerm = (realm.rentTerms ??= {})[key] ?? {};
      const vat = stored.vatRatio ?? 0;
      const net = (amount: number) => amount * (vat ? 1 / (1 + vat) : 1);
      const payments = Array.isArray(body['payments']) ? (body['payments'] as Record<string, unknown>[]) : [];
      const promo = Number(body['promo'] ?? 0);
      const extracharge = Number(body['extracharge'] ?? 0);
      realm.rentTerms[key] = {
        ...stored,
        payments: payments
          .filter(({ amount }) => amount && Number(amount) > 0)
          .map((p) => ({
            date: p['date'] || '',
            amount: Number(p['amount']),
            type: p['type'] || '',
            reference: p['reference'] || '',
            description: p['description'] || '',
          })),
        discounts: promo ? [{ amount: net(promo), description: String(body['notepromo'] || '') }] : [],
        debts: extracharge ? [{ amount: net(extracharge), description: String(body['noteextracharge'] || '') }] : [],
        description: typeof body['description'] === 'string' && body['description'] !== '' ? body['description'] : '',
      };
      patches.push(body);
      if (fault === 'DROP_ANSWER') {
        res.destroy();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(termView(tenantId, Number(term), realm.rentTerms[key])));
    });
  }

  /**
   * `emailmanager.send` with the emailer behind it (#489, mre-integration.md §21.1): one entry per Tenant found, with one
   * numbered key per contact address. An unknown Tenant or term answers no entry (MRE finds no occupant to send to).
   */
  function postEmails(req: IncomingMessage, res: ServerResponse): void {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      void (async () => {
        const account = verifyJwt(req.headers.authorization?.split(' ')[1] ?? '')?.['account'] as { email?: string } | undefined;
        if (account === undefined) {
          res.writeHead(401).end('Unauthorized');
          return;
        }
        const realm = realms.find((r) => r._id === req.headers['organizationid'] && r.members.some((m) => m.email === account.email));
        if (realm === undefined) {
          res.writeHead(404).end();
          return;
        }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
        emails.push(body);
        // One of the four templates, taken from the list (never the request's own text), so no request names a property.
        const document = NOTICE_TEMPLATES.find((t) => t === body['document']);
        if (document === undefined) {
          res.writeHead(422, { 'content-type': 'application/json' }).end('{"message":"unknown document"}');
          return;
        }
        const tenantId = Array.isArray(body['tenantIds']) ? String(body['tenantIds'][0]) : '';
        const term = Array.isArray(body['terms']) ? String(body['terms'][0]) : '';
        const fault = emailFaults.shift();
        await beforeEmailAnswer.shift()?.();
        if (fault === 'FAIL') {
          res.writeHead(500).end('Internal Server Error');
          return;
        }
        if (fault === 'DROP_UNSENT') {
          res.destroy();
          return;
        }
        if (realm.rents?.[tenantId]?.includes(Number(term)) !== true) {
          res.writeHead(200, { 'content-type': 'application/json' }).end('[]');
          return;
        }
        const entry = { name: 'not read by DE', tenantId, document, term: Number(term) };
        if (fault === 'ERROR_ENTRY') {
          const error = { status: 500, message: 'Something went wrong when sending the email to not read by DE' };
          res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify([{ ...entry, error }]));
          return;
        }
        const id = emailSending.on ? `<${emails.length}@fake.example.com>` : '<devid>';
        if (emailSending.on && fault !== 'UNRECORDED') {
          const stored: FakeRentTerm = ((realm.rentTerms ??= {})[`${tenantId}/${term}`] ??= {});
          const status = (stored.emailStatus ?? {}) as Record<string, unknown>;
          const sendings = Array.isArray(status[document]) ? (status[document] as unknown[]) : [];
          stored.emailStatus = { ...status, [document]: [{ sentTo: 'tenant@example.com', sentDate: new Date().toISOString() }, ...sendings] };
        }
        if (fault === 'FAIL_RECORDED') {
          res.writeHead(500).end('Internal Server Error');
          return;
        }
        if (fault === 'DROP_ANSWER') {
          res.destroy();
          return;
        }
        const zero = { document, tenantId, term: Number(term), email: emailSending.on ? 'tenant@example.com' : 'test@example.com', status: { id } };
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify([{ ...entry, '0': zero }]));
      })();
    });
  }

  /** `propertymanager.update` behind the overlay: `findOneAndUpdate({ realmId, _id: body._id }, body)`, then `toProperty`. */
  function patchProperty(req: IncomingMessage, res: ServerResponse): void {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      // The token always goes through the signature check (an absent one as ""), so no request value decides whether it runs.
      const account = verifyJwt(req.headers.authorization?.split(' ')[1] ?? '')?.['account'] as { email?: string } | undefined;
      if (account === undefined) {
        res.writeHead(401).end('Unauthorized');
        return;
      }
      const realm = realms.find((r) => r._id === req.headers['organizationid'] && r.members.some((m) => m.email === account.email));
      if (realm === undefined) {
        res.writeHead(404).end();
        return;
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
      // The overlay (realm-398.patch): a top-level operator is refused, `realmId` dropped.
      if (Object.keys(body).some((key) => key.startsWith('$'))) {
        res.writeHead(422).end('Unprocessable Entity');
        return;
      }
      delete body['realmId'];
      const property = typeof body['_id'] === 'string' ? realm.properties?.find((p) => p['_id'] === body['_id']) : undefined;
      // No match: findOneAndUpdate returns null and `_toPropertiesData(null)` throws.
      if (property === undefined) {
        res.writeHead(500).end('Internal Server Error');
        return;
      }
      beforePropertyPatch.shift()?.();
      const fault = propertyFaults.shift();
      if (fault === 'FAIL') {
        res.writeHead(500).end('Internal Server Error');
        return;
      }
      for (const field of PROPERTY_FIELDS) if (field in body) property[field] = body[field];
      propertyPatches.push(body);
      if (fault === 'DROP_ANSWER') {
        res.destroy();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(
        JSON.stringify({
          ...property,
          status: 'vacant',
          occupantLabel: 'not read by DE',
          occupancyHistory: [{ id: '6512f0c2a1b2c3d4e5f60aff', name: 'not read by DE', beginDate: '01/01/2025', endDate: null }],
        }),
      );
    });
  }

  /**
   * `PATCH /tenants/:id` as `occupantmanager.update` with the `api` overlay (§37.13, pinned by `mre-tenants.contract.test.ts`):
   * a malformed id `500`, an unknown one or another Realm's `404`, no `name` `422`; a body without `reference` gets a new
   * one; `terminationDate` `null`, `''` or absent keeps the stored one (contract case 8). The terms are not rebuilt here:
   * a test does that in `beforeTenantPatch`.
   */
  function patchTenant(req: IncomingMessage, res: ServerResponse, id: string): void {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const account = verifyJwt(req.headers.authorization?.split(' ')[1] ?? '')?.['account'] as { email?: string } | undefined;
      if (account === undefined) {
        res.writeHead(401).end('Unauthorized');
        return;
      }
      if (!/^[0-9a-f]{24}$/.test(id)) {
        res.writeHead(500).end('Internal Server Error');
        return;
      }
      const realm = realms.find((r) => r._id === req.headers['organizationid'] && r.members.some((m) => m.email === account.email));
      const index = realm?.tenants?.findIndex((t) => t['_id'] === id) ?? -1;
      const tenant = realm?.tenants?.[index];
      if (realm?.tenants === undefined || tenant === undefined) {
        res.writeHead(404).end();
        return;
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
      if (Object.keys(body).some((key) => key.startsWith('$')) || typeof body['name'] !== 'string' || body['name'] === '') {
        res.writeHead(422).end('Unprocessable Entity: Mrs Example owes 123.45');
        return;
      }
      delete body['realmId'];
      const fault = tenantFaults.shift();
      if (fault === 'FAIL' || fault === 'REFUSE_409') {
        res.writeHead(fault === 'FAIL' ? 500 : 409).end('Conflict: Mrs Example paid 123.45');
        return;
      }
      beforeTenantPatch.shift()?.(tenant);
      const stored = tenant['terminationDate'];
      const termination = body['terminationDate'];
      // A spread, not a write per body key: the stored record takes the body's fields as own properties (CodeQL
      // js/remote-property-injection on a `tenant[key] = …` loop).
      const updated: Record<string, unknown> = {
        ...tenant,
        ...body,
        _id: tenant['_id'],
        terminationDate: termination === null || termination === '' || termination === undefined ? (stored ?? null) : termination,
        reference: typeof body['reference'] === 'string' ? body['reference'] : `R${Math.floor(Math.random() * 1e9)}`,
      };
      realm.tenants[index] = updated;
      tenantPatches.push(body);
      if (fault === 'DROP_ANSWER') {
        res.destroy();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...updated, status: 'enabled', contactEmails: ['tenant@example.com'] }));
    });
  }

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    apiBaseUrl: `http://127.0.0.1:${port}/api/v2`,
    requests,
    patches,
    faults,
    tenantPatches,
    tenantFaults,
    beforeTenantPatch,
    propertyPatches,
    propertyFaults,
    beforePropertyPatch,
    emailSending,
    emails,
    emailFaults,
    beforeEmailAnswer,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}
