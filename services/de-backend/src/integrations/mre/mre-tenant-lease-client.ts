import { z } from 'zod';
import type { LeaseTermSnapshot, MreTenantLease } from '../../domains/rental-contract-reference/index.js';
import { ExactDecimal, Money, RoundingMode, zod3 } from '../../shared/index.js';
import { MreClientError } from './mre-client.js';
import { decimalText } from './mre-property-body.js';
import { leaseWriteBody, readTenantLease, type MreTenantRecord } from './mre-tenant-lease-body.js';

/*
 * The HTTP side of §37.13 (VC-X-103), split from `http-mre-client.ts`: the lease read from the Realm's Tenant list, the
 * PATCH of rule 6, and the terms with their payments for the verification of rule 7 step 9.
 */

/** How the lease PATCH ended, as `MrePropertyWriteResult`: MRE answered the saved lease; no answer; or a refusal. */
export type MreLeaseWriteResult =
  | { readonly kind: 'ANSWERED'; readonly lease: MreTenantLease }
  | { readonly kind: 'NO_ANSWER'; readonly message: string }
  | { readonly kind: 'REFUSED'; readonly status: number };

export interface MreTenantLeaseRead {
  readonly lease: MreTenantLease;
  /** The list record, for the PATCH of the same command only (rule 3); never kept beyond it. */
  readonly record: MreTenantRecord;
}

/** `HttpMreClient`'s GET with its status handling; `ABSENT` for a 404 read as "not there". */
export type MreGet = (path: string, accessToken: string, mreRealmId: string, notFound: 'FORBIDDEN' | 'ABSENT') => Promise<unknown>;

const tenantIds = zod3.array(z.object({ _id: z.string().min(1) }).passthrough());
/**
 * `GET /rents/tenant/:id`: of each rent its term, `totalAmount` (MRE's `rent.total.grandTotal`, as `toRentData` names it)
 * and its payments' amounts; the occupant is dropped unread.
 */
const leaseTermsDto = z.object({
  rents: zod3.array(
    z.object({
      term: zod3.integer(),
      totalAmount: zod3.number(),
      payments: zod3.array(z.object({ amount: zod3.number() }).passthrough()).nullish(),
    }),
  ),
});

function centsText(value: number): string | undefined {
  const text = decimalText(value);
  if (text === undefined) return undefined;
  try {
    return Money.rounded(ExactDecimal.of(text), 'EUR', RoundingMode.HALF_UP).amount;
  } catch {
    return undefined;
  }
}

export class MreTenantLeaseHttp {
  constructor(
    private readonly get: MreGet,
    private readonly absent: symbol,
    private readonly options: { readonly baseUrl: string; readonly fetchFn: typeof globalThis.fetch; readonly timeoutMs: number },
  ) {}

  /**
   * One Tenant's lease from the Realm's list `GET /tenants` (rule 4: never `GET /tenants/:id`, whose `500` would read as
   * an outage); undefined when the list has no such Tenant. A listed Tenant whose lease does not read is UNAVAILABLE.
   * The list is not kept: the caller holds the one record for one command (rule 3, question 1's first tightening).
   */
  async read(accessToken: string, mreRealmId: string, mreTenantId: string): Promise<MreTenantLeaseRead | undefined> {
    const body = await this.get('/tenants', accessToken, mreRealmId, 'FORBIDDEN');
    const parsed = tenantIds.safeParse(body);
    // The issue paths only, never the values: the body holds personal data.
    if (!parsed.success)
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE tenants shape at ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
    const entry = parsed.data.find((t) => t._id === mreTenantId);
    if (entry === undefined) return undefined;
    const read = readTenantLease(entry);
    if (read === undefined) throw new MreClientError('UNAVAILABLE', 'Unexpected MRE tenant lease shape');
    return read;
  }

  /** Every term of the Tenant with MRE's due amount and its payments (rule 7 steps 4 and 9); undefined on MRE's `404`. */
  async terms(accessToken: string, mreRealmId: string, mreTenantId: string): Promise<readonly LeaseTermSnapshot[] | undefined> {
    const body = await this.get(`/rents/tenant/${encodeURIComponent(mreTenantId)}`, accessToken, mreRealmId, 'ABSENT');
    if (body === this.absent) return undefined;
    const parsed = leaseTermsDto.safeParse(body);
    if (!parsed.success)
      throw new MreClientError('UNAVAILABLE', `Unexpected MRE rent history shape at ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
    const terms = parsed.data.rents.map((r): LeaseTermSnapshot | undefined => {
      const grandTotal = centsText(r.totalAmount);
      const payments = (r.payments ?? []).map((p) => centsText(p.amount));
      const term = String(r.term);
      if (grandTotal === undefined || payments.some((p) => p === undefined) || !/^\d{10}$/.test(term)) return undefined;
      return { term, grandTotal, payments: payments as string[] };
    });
    if (terms.some((t) => t === undefined)) throw new MreClientError('UNAVAILABLE', 'Unexpected MRE rent history amount');
    return terms as LeaseTermSnapshot[];
  }

  /** `PATCH /tenants/:id` with the body of rule 6. Throws for `401`/`403`; every other outcome is a result. */
  async amend(accessToken: string, mreRealmId: string, record: MreTenantRecord, lease: MreTenantLease): Promise<MreLeaseWriteResult> {
    const body = leaseWriteBody(record, lease);
    let response: Response;
    try {
      response = await this.options.fetchFn(`${this.options.baseUrl}/tenants/${encodeURIComponent(lease.mreTenantId)}`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json', 'content-type': 'application/json', organizationid: mreRealmId },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.timeoutMs),
        redirect: 'error',
      });
    } catch (error) {
      // The error's own text only: it never holds the body.
      return { kind: 'NO_ANSWER', message: `MRE request failed: ${error instanceof Error ? error.name : 'error'}` };
    }
    if (response.status === 401) throw new MreClientError('UNAUTHENTICATED', 'MRE rejected the access token');
    if (response.status === 403) throw new MreClientError('FORBIDDEN', 'MRE refused the caller');
    if (response.status !== 200) return { kind: 'REFUSED', status: response.status };
    let answer: unknown;
    try {
      answer = await response.json();
    } catch {
      return { kind: 'NO_ANSWER', message: 'MRE returned a non-JSON body' };
    }
    // The answer is the whole Tenant (contract case 11): only its lease fields are read, the rest is dropped (rule 3).
    const saved = readTenantLease(answer);
    return saved === undefined || saved.lease.mreTenantId !== lease.mreTenantId
      ? { kind: 'NO_ANSWER', message: 'Unexpected MRE tenant shape' }
      : { kind: 'ANSWERED', lease: saved.lease };
  }
}
