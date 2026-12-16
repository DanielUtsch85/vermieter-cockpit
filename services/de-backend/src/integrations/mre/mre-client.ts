import type { LeaseTermSnapshot, MreTenantLease } from '../../domains/rental-contract-reference/index.js';
import type { MreTenantRecord } from './mre-tenant-lease-body.js';
import type { MreLeaseWriteResult, MreTenantLeaseRead } from './mre-tenant-lease-client.js';
import type { MreEditableProperty, MrePropertyAmendment } from '../../domains/property-reference/index.js';
import type { BusinessDate, ExactDecimal, Money } from '../../shared/index.js';

/**
 * Anti-corruption boundary to MicroRealEstate (ADR-034, mre-integration.md,
 * coding-guidelines §6). Domain and application code depend on this interface
 * and on the DE integration models below, never on MRE DTOs or HTTP.
 */

/** MRE realm roles a landlord-side member can hold (MRE `UserRole`). */
export type MreMemberRole = 'administrator' | 'renter';

/** A Realm the caller belongs to, reduced to what DE needs for authorization. */
export interface MreRealmMembership {
  readonly mreRealmId: string;
  readonly name: string;
  readonly members: readonly { readonly email: string; readonly role: MreMemberRole }[];
}

/** An MRE Property reduced to what DE caches for a PropertyReference (data-model.md §9). */
export interface MreProperty {
  readonly mrePropertyId: string;
  readonly name: string | null;
  readonly address: MreAddress | null;
  /** MRE stores surface as a JS number; DE keeps its decimal text exactly. */
  readonly surface: ExactDecimal | null;
}

export interface MreAddress {
  readonly street1?: string;
  readonly street2?: string;
  readonly zipCode?: string;
  readonly city?: string;
  readonly state?: string;
  readonly country?: string;
}

/**
 * One MRE rent term reduced to what the coverage read shows (api-design.md §37.2): its amount due without the carried
 * balance and MRE's own payment records. Amounts are MRE floats rounded half-up to the cent. Nothing else is read.
 */
export interface MreRentTerm {
  readonly amountDue: Money;
  readonly payments: readonly MreRentPayment[];
  /** The notices MRE recorded as sent for the term (api-design.md §37.12 rule 2), newest first. */
  readonly notices: readonly MreSentNotice[];
}

/** The four MRE templates of a rent term (api-design.md §37.12): rent call, reminder, last reminder, invoice. */
export type MreNoticeDocument = 'rentcall' | 'rentcall_reminder' | 'rentcall_last_reminder' | 'invoice';

export const MRE_NOTICE_DOCUMENTS: readonly MreNoticeDocument[] = ['rentcall', 'rentcall_reminder', 'rentcall_last_reminder', 'invoice'];

/**
 * One sending MRE recorded for a rent term (`emailStatus`, api-design.md §37.12 rule 2): the template and the time of
 * the sending only. `sentTo` and the rest of `emailStatus` are dropped unread. „Gesendet“ means MRE recorded it, not
 * that the mail was delivered.
 */
export interface MreSentNotice {
  readonly document: MreNoticeDocument;
  /** MRE's `sentDate` as an ISO 8601 instant (UTC). */
  readonly sentAt: string;
}

/** An MRE payment record: settlement, not cash (BR-RENT-001). `description` is not read. */
export interface MreRentPayment {
  /** MRE's `DD/MM/YYYY` as a business date; null when it does not parse. */
  readonly date: BusinessDate | null;
  readonly amount: Money;
  readonly type: string | null;
  readonly reference: string | null;
}

/** One rent of an MRE month read (api-design.md §37.3): the Tenant, the term key and the amount due only. */
export interface MreMonthRent {
  readonly mreTenantId: string;
  /** `YYYYMMDDHH` as text. */
  readonly term: string;
  readonly amountDue: Money;
  /** MRE's own state of the term and its amounts (api-design.md §37.9 rule 3), from the same month read. */
  readonly mre: MreMonthRentState;
  /** The notices MRE recorded as sent for the term (api-design.md §37.12 rule 2), from the same month read. */
  readonly notices: readonly MreSentNotice[];
}

/** MRE's `status` of a rent term: `paid`, `partiallypaid`, `notpaid`, and `''` for a term after the current month. */
export type MreTermState = 'PAID' | 'PARTIALLY_PAID' | 'NOT_PAID' | 'NOT_DUE';

export interface MreMonthRentState {
  readonly state: MreTermState;
  /** MRE's „Rent due“ (`grandTotal`), the carried balance included. */
  readonly totalAmount: Money;
  /** The balance carried into the term. */
  readonly balance: Money;
  /** MRE's settlement of the term. */
  readonly payment: Money;
}

/**
 * One rent term of a Tenant's lease as `GET /rents/tenant/:id` answers it (api-design.md §37.10 rule 4): the term key,
 * the amount due and MRE's own state of the term, as `MreMonthRent` without the Tenant's `_id`.
 */
export interface MreTenantRent {
  /** `YYYYMMDDHH` as text. */
  readonly term: string;
  readonly amountDue: Money;
  readonly mre: MreMonthRentState;
}

/**
 * A payment of an MRE rent term as the write-back reads it (api-design.md §37.4): each value exactly as MRE answered it
 * (a JSON number, string, null or absent), never converted, so the round trip changes nothing.
 */
export interface MreRawPayment {
  readonly date: unknown;
  readonly amount: unknown;
  readonly type: unknown;
  readonly reference: unknown;
  readonly description: unknown;
}

/**
 * An MRE rent term as the write-back reads and writes it back (api-design.md §37.4): the Tenant's `_id`, its VAT ratio
 * and the term's whole settlement with raw values. The occupant object with the Tenant's personal data is dropped.
 */
export interface MreRawTerm {
  readonly mreTenantId: string;
  /** `YYYYMMDDHH` as text. */
  readonly term: string;
  /** 0 when MRE has none. */
  readonly vatRatio: number;
  readonly payments: readonly MreRawPayment[];
  readonly promo: number;
  readonly notepromo: string;
  readonly extracharge: number;
  readonly noteextracharge: string;
  readonly description: string;
}

/** A payment as the write-back sends it, in the form MRE's `_updateByTerm` stores. */
export interface MrePaymentWrite {
  readonly date: unknown;
  readonly amount: number;
  readonly type: unknown;
  readonly reference: unknown;
  readonly description: unknown;
}

/** The body of `PATCH /rents/payment/:id/:term` without its `_id`: the term's whole settlement (§37.4). */
export interface MreTermWrite {
  readonly payments: readonly MrePaymentWrite[];
  readonly promo: number;
  readonly notepromo: string;
  readonly extracharge: number;
  readonly noteextracharge: string;
  readonly description: string;
}

/**
 * How a PATCH ended: MRE answered the saved term; no answer (a timeout, a dropped connection, an unreadable body), so
 * it may or may not have been saved; or MRE refused it with an error status.
 */
export type MreTermWriteResult =
  | { readonly kind: 'ANSWERED'; readonly term: MreRawTerm }
  | { readonly kind: 'NO_ANSWER'; readonly message: string }
  | { readonly kind: 'REFUSED'; readonly status: number };

/**
 * How a property PATCH ended (api-design.md §37.11 rule 3), as `MreTermWriteResult`: MRE answered the saved property; no
 * answer (it may or may not have been saved); or MRE refused it with an error status.
 */
export type MrePropertyWriteResult =
  | { readonly kind: 'ANSWERED'; readonly property: MreEditableProperty }
  | { readonly kind: 'NO_ANSWER'; readonly message: string }
  | { readonly kind: 'REFUSED'; readonly status: number };

/**
 * What DE takes from MRE's answer to `POST /emails` for one Tenant and one term (api-design.md §37.12 rule 4; the shape
 * pinned by `mre-emails.contract.test.ts`, #489): only whether a mail left. `SENT`: every numbered result carries a real
 * message id; `NOT_SENT`: MRE's `<devid>` (the emailer's switch is off); `FAILED`: `500`, an `error` entry, or an answer
 * that is not exactly one entry of the Tenant; `NO_ANSWER`: no readable answer within the timeout (a mail may have left).
 * The Tenant's name, the recipient and MRE's messages are dropped unread and never reach this result.
 */
export type MreNoticeSendResult =
  { readonly kind: 'SENT' } | { readonly kind: 'NOT_SENT' } | { readonly kind: 'FAILED'; readonly status: number } | { readonly kind: 'NO_ANSWER' };

/** A Tenant's deposit fields as MRE keeps them (operational context only, BR-DEP-007). */
export interface MreTenantDeposit {
  readonly guaranty: Money | null;
  readonly guarantyPayback: Money | null;
}

/**
 * One rent term of a Tenant broken into rent and charges (api-design.md §37.6), each rounded half-up to the cent once.
 * `toRentData` has no separate rent and charges, and the Tenant list drops the stored `rents[]` (`toOccupantData`,
 * baseline `479d0ad`); so `rent` and `charges` are the lease's for the term as `computeRent` takes them
 * (`tasks/1_base.js`), and `due` is the term's `totalWithoutBalanceAmount`. `mrePropertyIds` are the `property._id`s of
 * the lease entries `rent` is summed from, distinct, in lease order (#368); nothing else of a property record is kept.
 */
export interface MreRentBreakdown {
  readonly rent: Money;
  readonly charges: Money;
  readonly due: Money;
  readonly mrePropertyIds: readonly string[];
}

export type MreClientErrorCode =
  /** MRE rejected the token (missing, malformed, expired, bad signature): HTTP 401. */
  | 'UNAUTHENTICATED'
  /** MRE accepted the token but refused the caller (e.g. a tenant token): HTTP 403. */
  | 'FORBIDDEN'
  /** MRE unreachable, timed out, or answered with an unexpected status or body. */
  | 'UNAVAILABLE';

export class MreClientError extends Error {
  override readonly name = 'MreClientError';

  constructor(
    readonly code: MreClientErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface MreClient {
  /**
   * Realms the bearer of `accessToken` is a member of. MRE verifies the token
   * (signature, expiry) and resolves membership server-side.
   */
  listRealms(accessToken: string): Promise<readonly MreRealmMembership[]>;

  /**
   * Properties of one Realm as visible to the bearer of `accessToken`; MRE
   * enforces membership and Realm isolation (mre-integration.md §21.1).
   */
  listProperties(accessToken: string, mreRealmId: string): Promise<readonly MreProperty[]>;

  /**
   * The `_id`s of one Realm's Tenants, as visible to the bearer of `accessToken`. MRE's list has no filter, so the
   * caller looks for the id itself (mre-integration.md §20.1); nothing else of a Tenant is read.
   */
  listTenantIds(accessToken: string, mreRealmId: string): Promise<readonly string[]>;

  /**
   * One Tenant's deposit fields, read from the Realm's list `GET /tenants` (api-design.md §47.1): at the baseline
   * `GET /tenants/:id` answers `500` for an unknown or malformed id, so a missing Tenant would read as an outage.
   * Undefined when the list has no such Tenant. Only `guaranty` and `guarantyPayback` are kept (P5-D7), each rounded
   * half-up to the cent once; `guaranty` `0` (MRE's default) and a missing `guarantyPayback` are `null`.
   */
  readTenantDeposit(accessToken: string, mreRealmId: string, mreTenantId: string): Promise<MreTenantDeposit | undefined>;

  /**
   * One rent term of a Tenant (api-design.md §37.6): the lease's properties from the Realm's list `GET /tenants`, then
   * the term's amount due from `GET /rents/tenant/:id/:term`; undefined when the list has no such Tenant or MRE no
   * such term. Only amounts, dates and the enclosing properties' `_id`s are kept.
   */
  readRentBreakdown(accessToken: string, mreRealmId: string, mreTenantId: string, term: string): Promise<MreRentBreakdown | undefined>;

  /**
   * Whether the MRE Tenant `mreTenantId` of the Realm has the rent term `term` (`YYYYMMDDHH`), read through
   * `GET /rents/tenant/:id/:term` (mre-integration.md §19). MRE answers `404` for an unknown Tenant, an unknown term
   * and a Tenant of another Realm; at the baseline also when its own database read fails (the error is swallowed),
   * so `false` means "MRE did not return this term" (api-design.md §37.1). Nothing of the term is kept.
   */
  rentTermExists(accessToken: string, mreRealmId: string, mreTenantId: string, term: string): Promise<boolean>;

  /**
   * The rent term as `rentTermExists` reads it, parsed to its amount due and payments (api-design.md §37.2);
   * undefined on MRE's `404`, with the same meaning.
   */
  readRentTerm(accessToken: string, mreRealmId: string, mreTenantId: string, term: string): Promise<MreRentTerm | undefined>;

  /**
   * Every rent of the Realm in one month, `GET /rents/:year/:month` (api-design.md §37.3), parsed to the Tenant's
   * `_id`, the term and the amount due; the occupant object with the Tenant's name and contacts is dropped.
   */
  listRentTerms(accessToken: string, mreRealmId: string, year: number, month: number): Promise<readonly MreMonthRent[]>;

  /**
   * Every rent term of one Tenant's lease, `GET /rents/tenant/:id` (api-design.md §37.10 rule 4), future terms included,
   * each parsed as `listRentTerms` parses a rent. The occupant object with the Tenant's name and contacts and each
   * term's payments are dropped unread. Undefined on MRE's `404`: an unknown Tenant or one of another Realm.
   */
  listTenantRents(accessToken: string, mreRealmId: string, mreTenantId: string): Promise<readonly MreTenantRent[] | undefined>;

  /**
   * The rent term as `readRentTerm` reads it, with its raw values for the write-back's round trip (api-design.md
   * §37.4); undefined on MRE's `404`.
   */
  readRentTermForWriteBack(accessToken: string, mreRealmId: string, mreTenantId: string, term: string): Promise<MreRawTerm | undefined>;

  /**
   * `PATCH /rents/payment/:id/:term` with `_id: mreTenantId` in the body (MRE ignores the path's `:id`, review on
   * #75): replaces the term's whole settlement with `write`. `401` / `403` throw as everywhere; every other outcome is
   * a result, since a PATCH without an answer may still have been saved.
   */
  writeRentTermPayments(accessToken: string, mreRealmId: string, mreTenantId: string, term: string, write: MreTermWrite): Promise<MreTermWriteResult>;

  /**
   * One property's editable fields from the Realm's list `GET /properties` (api-design.md §37.11 rule 4; `GET
   * /properties/:id` answers `500` for a missing id): `_id`, `type`, `name`, `description`, `surface`, `price` and the six
   * address keys, `""` for a missing text, the numbers as decimal texts of up to 15 significant digits. `phone`,
   * `digicode` and the occupancy are dropped unread. Undefined when the list has no such property.
   */
  readEditableProperty(accessToken: string, mreRealmId: string, mrePropertyId: string): Promise<MreEditableProperty | undefined>;

  /**
   * `PATCH /properties/:id` with `_id: mrePropertyId` in the body (MRE's handler never reads the path's id, §37.11 point
   * 1): `write`'s fields only, `address` whole, `surface` a JSON number from its decimal text; never `realmId`, `phone`,
   * `digicode`, `price` or a `$` key. Of the answer only the editable fields are kept. `401` / `403` throw as everywhere;
   * every other outcome is a result.
   */
  amendProperty(accessToken: string, mreRealmId: string, mrePropertyId: string, write: MrePropertyAmendment): Promise<MrePropertyWriteResult>;

  /**
   * `POST /emails` for exactly one Tenant and one term (api-design.md §37.12 rule 4): `{ document, tenantIds: [id], terms:
   * [term], year, month }`. `401` / `403` / `404` (a Realm not the caller's) throw as everywhere; every other outcome is a
   * result, since a call without an answer may still have sent the mail.
   */
  sendNotice(accessToken: string, mreRealmId: string, mreTenantId: string, term: string, document: MreNoticeDocument): Promise<MreNoticeSendResult>;

  /**
   * One Tenant's lease from the Realm's list (api-design.md §37.13 rule 4) and its list record for the PATCH of the same
   * command (rule 3); undefined when the list has no such Tenant.
   */
  readTenantLease(accessToken: string, mreRealmId: string, mreTenantId: string): Promise<MreTenantLeaseRead | undefined>;

  /** The Tenant's terms with MRE's due amount and payments (§37.13 rule 7 steps 4 and 9); undefined on MRE's `404`. */
  listTenantLeaseTerms(accessToken: string, mreRealmId: string, mreTenantId: string): Promise<readonly LeaseTermSnapshot[] | undefined>;

  /** `PATCH /tenants/:id` with the body of §37.13 rule 6, built from the record and the lease after the change. */
  amendTenantLease(accessToken: string, mreRealmId: string, record: MreTenantRecord, lease: MreTenantLease): Promise<MreLeaseWriteResult>;
}
