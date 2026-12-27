import {
  AccessError,
  MreUnavailableError,
  amendMreProperty,
  amendMreTenantLease,
  checkMreLeaseDrift,
  amendLoan,
  closeLoan,
  createLoan,
  getLettingEndedProposal,
  getLoan,
  getLoanReviews,
  getMonthTerms,
  getReturnHint,
  acknowledgeReturn,
  getTenantTerms,
  getTenantHistory,
  listRentTenants,
  listLoans,
  voidLoan,
  getMreProperty,
  getMreTenantLease,
  listMreLeaseDrifts,
  readRentNoticeSending,
  sendRentNotice,
  type Fingerprinter,
  type MrePropertyAmendStore,
  type MreLeaseReader,
  type MreLeaseTermsReader,
  type MreLeaseWriter,
  type TenantTermRecords,
  type MreEditablePropertyReader,
  type MreNoticeSender,
  type MrePropertyLookup,
  type MrePropertyWriter,
  type MreRentTermLookup,
  type MreRentTermReader,
  type MreMonthReader,
  type MreTenantRentsReader,
  type MreWriteBackTermReader,
  type MreWriteBackTermWriter,
  type MreRentBreakdownReader,
  type MreTenantDepositReader,
  type MreTenantLookup,
  type PrincipalVerifier,
} from './application/index.js';
import { createHash } from 'node:crypto';
import type { Kysely } from 'kysely';
import {
  PostgresMreLeaseAmendStore,
  PostgresMreLeaseDriftStore,
  PostgresMrePropertyAmendStore,
  PostgresLoanRepository,
  PostgresLoanReviewRepository,
  PostgresRentNoticeSendStore,
  PostgresRentReturnHints,
  PostgresRentTenantTermQueries,
  tenantTermRecords,
  type Database,
} from './infrastructure/postgres/index.js';
import { MreAuthError, MreClientError, MreTenantRecord, bearerToken, verifyMrePrincipal, type MreClient } from './integrations/mre/index.js';

/**
 * Adapts the MRE integration to the application's ports. Lives outside the
 * layers so neither side depends on the other.
 */
export function mrePrincipalVerifier(client: MreClient): PrincipalVerifier {
  return async (authorizationHeader, mreRealmId) => {
    try {
      return await verifyMrePrincipal(client, authorizationHeader, mreRealmId);
    } catch (error) {
      if (error instanceof MreAuthError) {
        const code = error.code === 'UNAUTHENTICATED' ? 'UNAUTHENTICATED' : error.code === 'NOT_A_REALM_MEMBER' ? 'FORBIDDEN' : 'AUTH_UNAVAILABLE';
        // §93A rule 6 (a): the reason travels with the FORBIDDEN of a foreign Realm only.
        throw new AccessError(code, error.message, code === 'FORBIDDEN' ? error.reason : undefined);
      }
      throw error;
    }
  };
}

export interface PrincipalCacheOptions {
  /** Upper bound on an entry's lifetime, whatever the token's `exp` says. */
  readonly maxTtlMs?: number;
  /** Upper bound on entries; the least recently used one is dropped first. */
  readonly maxEntries?: number;
  readonly now?: () => number;
}

/**
 * Caches successful verifications per token and Realm (issue #161, mre-integration.md §47.1), so a page loading several
 * resources asks MRE once. An entry lives until the token's `exp`, at most `maxTtlMs`; `exp` is read only after MRE has
 * accepted the token, so it is signed. Rejections (401, 403, 503) are never cached; concurrent requests for the same key
 * share one MRE call. The cache is per process: each instance verifies for itself.
 */
export function cachingPrincipalVerifier(verify: PrincipalVerifier, options: PrincipalCacheOptions = {}): PrincipalVerifier {
  const maxTtlMs = options.maxTtlMs ?? 30_000;
  const maxEntries = options.maxEntries ?? 1000;
  const now = options.now ?? Date.now;
  const entries = new Map<string, { principal: Awaited<ReturnType<PrincipalVerifier>>; expiresAt: number }>();
  const inFlight = new Map<string, ReturnType<PrincipalVerifier>>();

  return async (authorizationHeader, mreRealmId) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined || mreRealmId === undefined || mreRealmId === '') return verify(authorizationHeader, mreRealmId);
    // The token itself is not kept as a key; the separator keeps (token, Realm) pairs distinct.
    const key = `${createHash('sha256').update(token).digest('hex')}\u0000${mreRealmId}`;

    const hit = entries.get(key);
    if (hit !== undefined) {
      entries.delete(key);
      if (hit.expiresAt > now()) {
        entries.set(key, hit);
        return hit.principal;
      }
    }
    const pending = inFlight.get(key);
    if (pending !== undefined) return pending;

    const verification = verify(authorizationHeader, mreRealmId);
    inFlight.set(key, verification);
    try {
      const principal = await verification;
      const exp = tokenExpiryMs(token);
      const expiresAt = Math.min(exp ?? -Infinity, now() + maxTtlMs);
      if (expiresAt > now()) {
        entries.set(key, { principal, expiresAt });
        if (entries.size > maxEntries) entries.delete(entries.keys().next().value as string);
      }
      return principal;
    } finally {
      inFlight.delete(key);
    }
  };
}

/** The JWT's `exp` in milliseconds, or undefined without a numeric one (then nothing is cached). */
function tokenExpiryMs(token: string): number | undefined {
  try {
    const payload: unknown = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    const exp = typeof payload === 'object' && payload !== null ? (payload as { exp?: unknown }).exp : undefined;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Existence is decided from `GET /properties` (the Realm's list), never from
 * `GET /properties/:id`, which answers 500 for unknown ids (mre-integration.md §21.1).
 */
export function mrePropertyLookup(client: MreClient): MrePropertyLookup {
  return async (authorizationHeader, mreRealmId, mrePropertyId) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    let properties;
    try {
      properties = await client.listProperties(token, mreRealmId);
    } catch (error) {
      throw mreError(error);
    }
    const property = properties.find((p) => p.mrePropertyId === mrePropertyId);
    return property === undefined
      ? undefined
      : { mrePropertyId: property.mrePropertyId, name: property.name, address: property.address, surface: property.surface };
  };
}

/**
 * Existence is decided client-side from `GET /tenants` (the Realm's full list: MRE has no filter), never from
 * `GET /tenants/:id`, which answers 500 for unknown ids (mre-integration.md §20.1).
 */
export function mreTenantLookup(client: MreClient): MreTenantLookup {
  return async (authorizationHeader, mreRealmId, mreTenantId) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return (await client.listTenantIds(token, mreRealmId)).includes(mreTenantId);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** One Tenant's deposit fields from the Realm's list `GET /tenants`, with the caller's own token (api-design.md §47.1). */
export function mreTenantDepositReader(client: MreClient): MreTenantDepositReader {
  return async (authorizationHeader, mreRealmId, mreTenantId) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.readTenantDeposit(token, mreRealmId, mreTenantId);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** A rent term's totals of a Tenant from the Realm's list, with the caller's own token (api-design.md §37.6). */
export function mreRentBreakdownReader(client: MreClient): MreRentBreakdownReader {
  return async (authorizationHeader, mreRealmId, mreTenantId, mreRentTerm) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.readRentBreakdown(token, mreRealmId, mreTenantId, mreRentTerm);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** Whether MRE returns the Tenant's rent term in the Realm, with the caller's own token (api-design.md §37.1). */
export function mreRentTermLookup(client: MreClient): MreRentTermLookup {
  return async (authorizationHeader, mreRealmId, mreTenantId, mreRentTerm) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.rentTermExists(token, mreRealmId, mreTenantId, mreRentTerm);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** The rent term with its amount due and payments, read with the caller's own token (api-design.md §37.2). */
export function mreRentTermReader(client: MreClient): MreRentTermReader {
  return async (authorizationHeader, mreRealmId, mreTenantId, mreRentTerm) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.readRentTerm(token, mreRealmId, mreTenantId, mreRentTerm);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** Every rent of the Realm in one month, read with the caller's own token (api-design.md §37.3). */
export function mreMonthReader(client: MreClient): MreMonthReader {
  return async (authorizationHeader, mreRealmId, year, month) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.listRentTerms(token, mreRealmId, year, month);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** Every rent term of one Tenant, read with the caller's own token (api-design.md §37.10 rule 4). */
export function mreTenantRentsReader(client: MreClient): MreTenantRentsReader {
  return async (authorizationHeader, mreRealmId, mreTenantId) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.listTenantRents(token, mreRealmId, mreTenantId);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** The rent term with its raw values for the write-back (api-design.md §37.4), read with the caller's own token. */
export function mreWriteBackTermReader(client: MreClient): MreWriteBackTermReader {
  return async (authorizationHeader, mreRealmId, mreTenantId, mreRentTerm) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.readRentTermForWriteBack(token, mreRealmId, mreTenantId, mreRentTerm);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** The write-back's PATCH (api-design.md §37.4) with the caller's own token; only a refusal of the caller throws. */
export function mreWriteBackTermWriter(client: MreClient): MreWriteBackTermWriter {
  return async (authorizationHeader, mreRealmId, mreTenantId, mreRentTerm, write) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.writeRentTermPayments(token, mreRealmId, mreTenantId, mreRentTerm, write);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** One property's editable fields from the Realm's list, with the caller's own token (api-design.md §37.11 rule 4). */
export function mreEditablePropertyReader(client: MreClient): MreEditablePropertyReader {
  return async (authorizationHeader, mreRealmId, mrePropertyId) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await client.readEditableProperty(token, mreRealmId, mrePropertyId);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** The property PATCH (api-design.md §37.11 rule 3) with the caller's own token; only a refusal of the caller throws. */
export function mrePropertyWriter(client: MreClient): MrePropertyWriter {
  return async (authorizationHeader, mreRealmId, mrePropertyId, write) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      const result = await client.amendProperty(token, mreRealmId, mrePropertyId, write);
      return result.kind === 'NO_ANSWER' ? { kind: 'NO_ANSWER' } : result;
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** §37.11's read and amend of an MRE property (VC-X-98), as `composition.ts` and the acceptance suites wire them. */
export function mrePropertyCommands(client: MreClient, store: MrePropertyAmendStore, fingerprinter: Fingerprinter, now?: () => Date) {
  const readProperty = mreEditablePropertyReader(client);
  return {
    get: getMreProperty({ readProperty, fingerprinter }),
    amend: amendMreProperty({ store, readProperty, writeProperty: mrePropertyWriter(client), fingerprinter, ...(now === undefined ? {} : { now }) }),
  };
}

/** One Tenant's lease and list record from the Realm's list (api-design.md §37.13 rule 4) with the caller's own token. */
export function mreLeaseReader(client: MreClient): MreLeaseReader {
  return withToken((token, mreRealmId, mreTenantId: string) => client.readTenantLease(token, mreRealmId, mreTenantId));
}

/** The Tenant's terms with due amounts and payments (§37.13 rule 7 steps 4 and 9) with the caller's own token. */
export function mreLeaseTermsReader(client: MreClient): MreLeaseTermsReader {
  return withToken((token, mreRealmId, mreTenantId: string) => client.listTenantLeaseTerms(token, mreRealmId, mreTenantId));
}

/** The lease PATCH (§37.13 rule 6) with the caller's own token; only a refusal of the caller throws. */
export function mreLeaseWriter(client: MreClient): MreLeaseWriter {
  return withToken(async (token, mreRealmId, record: unknown, lease: Parameters<MreLeaseWriter>[3]) => {
    // The record passes through the application opaquely (rule 3); only the client's own type builds a body.
    if (!(record instanceof MreTenantRecord)) throw new Error('The lease write needs the MRE tenant record of the same command');
    const result = await client.amendTenantLease(token, mreRealmId, record, lease);
    return result.kind === 'NO_ANSWER' ? { kind: 'NO_ANSWER' as const } : result;
  });
}

/**
 * §37.13's read and amend of an MRE Tenant's lease (VC-X-103), as `composition.ts` and the acceptance suites wire them: the record
 * store and DE's records of the Tenant's terms on `db`.
 */
export function mreTenantLeaseCommands(client: MreClient, db: Kysely<Database>, fingerprinter: Fingerprinter) {
  const readLease = mreLeaseReader(client);
  const drifts = new PostgresMreLeaseDriftStore(db);
  const termRecords: TenantTermRecords = (realm, tenant) => tenantTermRecords(db, realm, tenant);
  return {
    get: getMreTenantLease({ readLease, fingerprinter }),
    amend: amendMreTenantLease({
      store: new PostgresMreLeaseAmendStore(db),
      readLease,
      readTerms: mreLeaseTermsReader(client),
      writeLease: mreLeaseWriter(client),
      termRecords,
      fingerprinter,
    }),
    listDrifts: listMreLeaseDrifts(drifts),
    checkDrift: checkMreLeaseDrift(drifts, fingerprinter),
  };
}

/** The editors of MRE's own records through DE: §37.11's property (VC-X-98) and §37.13's lease (VC-X-103), as `composition.ts` wires them. */
export function mreEditCommands(client: MreClient, db: Kysely<Database>, fingerprinter: Fingerprinter, now?: () => Date) {
  return {
    mreProperties: mrePropertyCommands(client, new PostgresMrePropertyAmendStore(db), fingerprinter, now),
    mreTenantLeases: mreTenantLeaseCommands(client, db, fingerprinter),
  };
}

/** Runs an MRE call with the bearer token of the header, translating the client's errors to the application's. */
function withToken<A extends unknown[], R>(call: (token: string, mreRealmId: string, ...args: A) => Promise<R>) {
  return async (authorizationHeader: string, mreRealmId: string, ...args: A): Promise<R> => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      return await call(token, mreRealmId, ...args);
    } catch (error) {
      throw mreError(error);
    }
  };
}

/** `POST /emails` for one Tenant and one term (api-design.md §37.12 rule 4) with the caller's own token. */
export function mreNoticeSender(client: MreClient): MreNoticeSender {
  return async (authorizationHeader, mreRealmId, mreTenantId, term, document) => {
    const token = bearerToken(authorizationHeader);
    if (token === undefined) throw new AccessError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    try {
      const result = await client.sendNotice(token, mreRealmId, mreTenantId, term, document);
      return result.kind === 'FAILED' ? { kind: 'FAILED' } : result;
    } catch (error) {
      throw mreError(error);
    }
  };
}

/**
 * §37.12's sending of one rent notice and the switch's read (VC-X-100 code PR (4)), as main.ts and the suites wire them:
 * the claim store on `db`, the DE switch and MRE's timeout from the configuration.
 */
export function rentNoticeCommands(
  client: MreClient,
  db: Kysely<Database>,
  config: { readonly DE_ALLOW_SENDING_EMAILS: boolean; readonly MRE_TIMEOUT_MS: number },
  fingerprinter: Fingerprinter,
  now?: () => Date,
) {
  return {
    sending: readRentNoticeSending({ enabled: config.DE_ALLOW_SENDING_EMAILS }),
    send: sendRentNotice({
      enabled: config.DE_ALLOW_SENDING_EMAILS,
      store: new PostgresRentNoticeSendStore(db),
      readTerm: mreRentTermReader(client),
      send: mreNoticeSender(client),
      fingerprinter,
      mreTimeoutMs: config.MRE_TIMEOUT_MS,
      ...(now === undefined ? {} : { now }),
    }),
  };
}

function mreError(error: unknown): unknown {
  if (error instanceof MreClientError) {
    if (error.code === 'UNAUTHENTICATED') return new AccessError('UNAUTHENTICATED', error.message);
    if (error.code === 'FORBIDDEN') return new AccessError('FORBIDDEN', error.message);
    return new MreUnavailableError(error.message);
  }
  return error;
}

/**
 * §41.1's Loan commands over the database, with the review reads of §58V's amendment of 2026-12-22 (rules 6 and 7,
 * VC-X-115): one wiring for `main.ts` and the acceptance apps.
 */
export function loanCommands(db: Kysely<Database>, now?: () => Date) {
  const repository = new PostgresLoanRepository(db);
  const clock = now === undefined ? {} : { now };
  const reviews = { repository: new PostgresLoanReviewRepository(db) };
  return {
    create: createLoan({ repository }),
    get: getLoan({ repository }),
    list: listLoans({ repository }),
    amend: amendLoan({ repository }),
    void: voidLoan({ repository, ...clock }),
    close: closeLoan({ repository }),
    reviews: getLoanReviews(reviews),
    lettingEndedProposal: getLettingEndedProposal(reviews),
  };
}

/**
 * The Tenant and term reads of §37.7 (#364: the Tenants from DE alone; a Tenant's terms from MRE's month reads beside
 * DE's matches), §37.8 (#440: every term of a month, one MRE month read beside DE's matches of the month) and §37.10
 * rule 4 (VC-X-97: a Tenant's every term, one MRE call beside every DE match of the Tenant), with the return hints of
 * §37.15 (VC-X-137: computed on read; only their acknowledgement is stored). One wiring for `composition.ts`.
 */
export function rentTermReads(db: Kysely<Database>, client: MreClient) {
  const queries = new PostgresRentTenantTermQueries(db);
  const hints = new PostgresRentReturnHints(db);
  return {
    tenants: listRentTenants({ queries }),
    tenantTerms: getTenantTerms({ queries, lookupMreTenant: mreTenantLookup(client), readMreMonth: mreMonthReader(client) }),
    monthTerms: getMonthTerms({ queries, readMreMonth: mreMonthReader(client), returnHints: hints }),
    returnHint: getReturnHint({ hints }),
    acknowledgeReturn: acknowledgeReturn({ hints }),
    tenantHistory: getTenantHistory({ queries, readMreTenantRents: mreTenantRentsReader(client) }),
  };
}
