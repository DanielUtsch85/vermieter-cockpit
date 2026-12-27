import { envelope, json } from '../api/fetch.test-support';
import type { PropertyReferenceDto } from '../api/transactions';
import { page, REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { createFiguresFake, type FiguresFake } from './fake-financing-figures.test-support';
import { newId, NOW } from './fake-model.test-support';
import type { Money, RealMappings, Schema } from './real-mappings.test-support';

/**
 * The financing side of the Durchstich's fake backend (Issue #409, step F1), split from fake-backend.test-support.ts to
 * keep each file within its size limit: the Realms' Parties, Acquisitions and Loans as the backend's domain objects, and
 * the routes of §41.1–§41.3 the cockpit calls. Every body is read with the route's own schema and the routes' own
 * `readBody` (so a refusal carries exactly the route's field errors), every answer goes through the backend's own `toDto`,
 * and the rules of the repository the cockpit must show are kept in their order of checks (§41.1–§41.3): `404`,
 * `409 LOAN_NOT_ACTIVE`, the `422` kinds, `Idempotency-Key`. Invented names only.
 */

export const BANK_NAME = 'Testbank Nord eG';
export const BORROWER_NAME = 'Nora Nehmer';
export const INACTIVE_NAME = 'Ina Inaktiv';
/** Realm B's Party and Loan: never asked for or shown in Realm A. */
export const FOREIGN_BANK_NAME = 'Fremdbank Süd AG';

interface Party {
  id: string;
  mreRealmId: string;
  partyType: 'PERSON' | 'ORGANIZATION';
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  legalName: string | null;
  registrationNumber: string | null;
  email: null;
  phone: null;
  status: 'ACTIVE' | 'INACTIVE';
  deactivatedAt: Date | null;
  deactivationReason: string | null;
  createdAt: Date;
  version: number;
}

interface Loan {
  id: string;
  mreRealmId: string;
  status: 'ACTIVE' | 'VOID' | 'CLOSED';
  lenderPartyId: string;
  borrowerPartyIds: string[];
  principalOriginal: Money;
  startDate: string;
  disbursementDate: string | null;
  maturityDate: string | null;
  contractNumber: string | null;
  acquisitionId: string | null;
  sourceReferences: string[];
  notes: string | null;
  voidedAt: null;
  voidReason: null;
  closingDate: null;
  closingReason: null;
  refinancedByLoanId: null;
  closingNote: null;
  createdAt: Date;
  version: number;
}

/** A period or a set as stored; `validUntil` is derived on read (§41.2, §41.3). */
interface Entry {
  id: string;
  loanId: string;
  status: 'VALID' | 'VOID';
  validFrom: string;
  data: Record<string, unknown>;
}

export interface FinancingFake {
  readonly parties: Party[];
  readonly loans: Map<string, Loan>;
  readonly terms: Entry[];
  readonly sets: Entry[];
  /** Step F2: the statements recorded and the payments a test books (fake-financing-figures.test-support.ts). */
  readonly figures: FiguresFake;
  /** Realm B's Loan: the id a test opens in Realm A. */
  readonly foreignLoanId: string;
  readonly bankId: string;
  readonly borrowerId: string;
  /** An `ACTIVE` Loan of Realm A from the bank to the borrower, as an earlier step left it (version 1). */
  seedLoan(fields?: Partial<Loan>): Loan;
  route(realm: string, method: string, parts: readonly string[], search: URLSearchParams, headers: Headers, body: unknown): Response | undefined;
}

const party = (mreRealmId: string, partyType: Party['partyType'], displayName: string, status: Party['status'] = 'ACTIVE'): Party => ({
  id: newId(),
  mreRealmId,
  partyType,
  displayName,
  firstName: partyType === 'PERSON' ? (displayName.split(' ')[0] ?? null) : null,
  lastName: partyType === 'PERSON' ? (displayName.split(' ')[1] ?? null) : null,
  legalName: partyType === 'ORGANIZATION' ? displayName : null,
  registrationNumber: null,
  email: null,
  phone: null,
  status,
  deactivatedAt: status === 'INACTIVE' ? NOW : null,
  deactivationReason: status === 'INACTIVE' ? 'Synthetisch deaktiviert' : null,
  createdAt: NOW,
  version: status === 'INACTIVE' ? 2 : 1,
});

const debtFrom = (loan: Loan) => loan.disbursementDate ?? loan.startDate;

/** `validUntil`: the day before the next `VALID` entry's `validFrom`, over the `VALID` ones only; `null` for the last. */
function withValidUntil(entries: readonly Entry[]): (Entry & { validUntil: string | null })[] {
  const valid = entries.filter((e) => e.status === 'VALID').sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1));
  const dayBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return entries.map((e) => {
    const next = valid.find((v) => v.validFrom > e.validFrom);
    return { ...e, validUntil: e.status === 'VALID' && next !== undefined ? dayBefore(next.validFrom) : null };
  });
}

export function createFinancingFake(real: RealMappings, references: () => readonly PropertyReferenceDto[]): FinancingFake {
  const bank = party(REALM_A, 'ORGANIZATION', BANK_NAME);
  const borrower = party(REALM_A, 'PERSON', BORROWER_NAME);
  const parties: Party[] = [bank, borrower, party(REALM_A, 'PERSON', INACTIVE_NAME, 'INACTIVE'), party(REALM_B, 'ORGANIZATION', FOREIGN_BANK_NAME)];
  const foreignBank = parties[3];
  const loans = new Map<string, Loan>();
  const foreignLoanId = newId();
  loans.set(foreignLoanId, {
    id: foreignLoanId,
    mreRealmId: REALM_B,
    status: 'ACTIVE',
    lenderPartyId: foreignBank?.id ?? '',
    borrowerPartyIds: [borrower.id],
    principalOriginal: real.Money.of('99000.00', 'EUR'),
    startDate: '2026-01-01',
    disbursementDate: null,
    maturityDate: null,
    contractNumber: 'FREMD-1',
    acquisitionId: null,
    sourceReferences: [],
    notes: null,
    voidedAt: null,
    voidReason: null,
    closingDate: null,
    closingReason: null,
    refinancedByLoanId: null,
    closingNote: null,
    createdAt: NOW,
    version: 1,
  });
  const terms: Entry[] = [];
  const sets: Entry[] = [];
  const keys = new Map<string, { fingerprint: string; dto: unknown }>();

  const refused = (schema: Schema, body: unknown) => {
    const read = real.readBody(schema, body);
    return read.ok ? { data: read.data as Record<string, unknown> } : { refusal: envelope(400, 'VALIDATION_ERROR', { fields: read.errors }) };
  };
  /**
   * §15: the key per Realm and scope; the same body replays the recorded answer (`Idempotent-Replayed`), another one is
   * `409`. `create` answers a refusal (a `Response`, nothing recorded) or the created entry's DTO.
   */
  const idempotent = (realm: string, scope: string, headers: Headers, body: unknown, create: () => Response | { readonly dto: unknown }): Response => {
    const key = headers.get('idempotency-key');
    const fingerprint = JSON.stringify(body);
    const stored = key === null ? undefined : keys.get(`${realm}:${scope}:${key}`);
    if (stored !== undefined) {
      return stored.fingerprint === fingerprint ? json(201, stored.dto, { etag: '"1"', 'idempotent-replayed': 'true' }) : envelope(409, 'CONFLICT');
    }
    const result = create();
    if (result instanceof Response) return result;
    if (key !== null) keys.set(`${realm}:${scope}:${key}`, { fingerprint, dto: result.dto });
    return json(201, result.dto, { etag: '"1"' });
  };

  const createLoan = (realm: string, headers: Headers, body: unknown): Response => {
    const read = refused(real.schemas.createLoan, body);
    if (read.refusal !== undefined) return read.refusal;
    const d = read.data as { lenderPartyId: string; borrowerPartyIds: string[]; principalOriginal: Money; startDate: string } & Record<string, unknown>;
    return idempotent(realm, 'loan.create', headers, body, () => {
      const named = [d.lenderPartyId, ...d.borrowerPartyIds];
      const own = (id: string) => parties.find((p) => p.id === id && p.mreRealmId === realm);
      const unknown = named.find((id) => own(id) === undefined);
      if (unknown !== undefined) return envelope(404, 'NOT_FOUND', { partyId: unknown });
      const inactive = named.find((id) => own(id)?.status === 'INACTIVE');
      if (inactive !== undefined) return envelope(422, 'PARTY_INACTIVE', { partyId: inactive });
      const loan: Loan = {
        id: newId(),
        mreRealmId: realm,
        status: 'ACTIVE',
        lenderPartyId: d.lenderPartyId,
        borrowerPartyIds: d.borrowerPartyIds,
        principalOriginal: d.principalOriginal,
        startDate: d.startDate,
        disbursementDate: (d['disbursementDate'] as string | null | undefined) ?? null,
        maturityDate: (d['maturityDate'] as string | null | undefined) ?? null,
        contractNumber: (d['contractNumber'] as string | null | undefined) ?? null,
        acquisitionId: (d['acquisitionId'] as string | null | undefined) ?? null,
        sourceReferences: ((d['sourceReferences'] as (string | null)[] | undefined) ?? []).filter((r): r is string => r !== null),
        notes: (d['notes'] as string | null | undefined) ?? null,
        voidedAt: null,
        voidReason: null,
        closingDate: null,
        closingReason: null,
        refinancedByLoanId: null,
        closingNote: null,
        createdAt: NOW,
        version: 1,
      };
      loans.set(loan.id, loan);
      return { dto: real.loan(loan) };
    });
  };

  /**
   * `POST /loans/{id}/amend` (step F4): the real schema, then `If-Match` against the Loan's version (`412
   * VERSION_CONFLICT`, nothing changed), then the changes; the version moves by one.
   */
  const amendLoan = (loan: Loan, headers: Headers, body: unknown): Response => {
    const read = refused(real.schemas.amendLoan, body);
    if (read.refusal !== undefined) return read.refusal;
    const version = Number((headers.get('if-match') ?? '').replace(/^W\//, '').replace(/"/g, ''));
    if (version !== loan.version) return envelope(412, 'VERSION_CONFLICT', { expectedVersions: [version], currentVersion: loan.version });
    if (loan.status !== 'ACTIVE') return envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ACTIVE', status: loan.status });
    const d = read.data;
    for (const field of ['lenderPartyId', 'borrowerPartyIds', 'maturityDate', 'contractNumber', 'notes'] as const) {
      if (field in d) (loan as unknown as Record<string, unknown>)[field] = d[field];
    }
    if ('sourceReferences' in d) loan.sourceReferences = ((d['sourceReferences'] as (string | null)[] | null) ?? []).filter((r): r is string => r !== null);
    loan.version += 1;
    return json(200, real.loan(loan), { etag: `"${loan.version}"` });
  };

  /** §41.2 and §41.3 share the order of checks: `404`, `409 LOAN_NOT_ACTIVE`, before the debt, not appended. */
  const appendable = (loan: Loan, entries: readonly Entry[], validFrom: string, kind: 'TERMS' | 'ALLOCATION'): Response | undefined => {
    if (loan.status !== 'ACTIVE') return envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ACTIVE', status: loan.status });
    if (validFrom < debtFrom(loan)) return envelope(422, `${kind}_BEFORE_DEBT`, { debtFrom: debtFrom(loan) });
    const last = entries
      .filter((e) => e.loanId === loan.id && e.status === 'VALID')
      .sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1))
      .at(-1);
    if (last !== undefined && validFrom <= last.validFrom) return envelope(422, `${kind}_NOT_APPENDED`, { lastValidFrom: last.validFrom });
    return undefined;
  };

  const createTerms = (realm: string, loan: Loan, headers: Headers, body: unknown): Response => {
    const read = refused(real.schemas.createTerms, body);
    if (read.refusal !== undefined) return read.refusal;
    const d = read.data;
    return idempotent(realm, `loan.terms.create:${loan.id}`, headers, body, () => {
      const refusal = appendable(loan, terms, d['validFrom'] as string, 'TERMS');
      if (refusal !== undefined) return refusal;
      if (d['principalAtStart'] !== undefined && !terms.some((e) => e.loanId === loan.id && e.status === 'VALID')) {
        return envelope(422, 'PRINCIPAL_AT_START_ON_FIRST_TERMS');
      }
      const entry: Entry = { id: newId(), loanId: loan.id, status: 'VALID', validFrom: d['validFrom'] as string, data: d };
      terms.push(entry);
      return { dto: termsDto(entry) };
    });
  };

  const termsDto = (e: Entry) => {
    const validUntil = withValidUntil(terms.filter((t) => t.loanId === e.loanId)).find((t) => t.id === e.id)?.validUntil ?? null;
    const d = e.data;
    return real.loanTerms({
      id: e.id,
      loanId: e.loanId,
      status: e.status,
      validFrom: e.validFrom,
      validUntil,
      interestRate: d['interestRate'],
      repaymentModel: d['repaymentModel'],
      scheduledPayment: d['scheduledPayment'] ?? null,
      firstPaymentDate: d['firstPaymentDate'],
      principalAtStart: d['principalAtStart'] ?? null,
      fixedRateUntil: d['fixedRateUntil'] ?? null,
      initialRepaymentRate: d['initialRepaymentRate'] ?? null,
      specialRepaymentLimit: d['specialRepaymentLimit'] ?? null,
      notes: d['notes'] ?? null,
      paymentIntervalMonths: d['paymentIntervalMonths'] ?? 1,
      voidedAt: null,
      voidReason: null,
      createdAt: NOW,
      version: 1,
    });
  };

  const createSet = (realm: string, loan: Loan, headers: Headers, body: unknown): Response => {
    const read = refused(real.schemas.createAllocation, body);
    if (read.refusal !== undefined) return read.refusal;
    const d = read.data;
    return idempotent(realm, `loan.allocation.create:${loan.id}`, headers, body, () => {
      const refusal = appendable(loan, sets, d['validFrom'] as string, 'ALLOCATION');
      if (refusal !== undefined) return refusal;
      const entries = d['allocations'] as { propertyReferenceId: string }[];
      const foreign = entries.find((a) => !references().some((r) => r.mreRealmId === realm && r.propertyReferenceId === a.propertyReferenceId));
      if (foreign !== undefined) return envelope(404, 'NOT_FOUND', { propertyReferenceId: foreign.propertyReferenceId });
      const entry: Entry = { id: newId(), loanId: loan.id, status: 'VALID', validFrom: d['validFrom'] as string, data: d };
      sets.push(entry);
      return { dto: setDto(entry) };
    });
  };

  const setDto = (e: Entry) => {
    const validUntil = withValidUntil(sets.filter((s) => s.loanId === e.loanId)).find((s) => s.id === e.id)?.validUntil ?? null;
    const d = e.data;
    return real.allocationSet({
      id: e.id,
      loanId: e.loanId,
      status: e.status,
      validFrom: e.validFrom,
      validUntil,
      basis: d['basis'],
      allocations: (d['allocations'] as { propertyReferenceId: string; share?: unknown; acquisitionId?: string }[]).map((a) => ({
        propertyReferenceId: a.propertyReferenceId,
        share: a.share,
        acquisitionId: a.acquisitionId ?? null,
      })),
      outsideLetting: (d['outsideLetting'] as { share: unknown } | null | undefined) ?? null,
      useEvidence: (d['useEvidence'] as string[] | null | undefined) ?? null,
      notes: d['notes'] ?? null,
      voidedAt: null,
      voidReason: null,
      createdAt: NOW,
      version: 1,
    });
  };

  /** The sets as the domain reads them (§41.3): `validUntil` derived, the shares as parsed by the route's schema. */
  const setViews = () =>
    withValidUntil(sets).map((e) => ({
      id: e.id,
      loanId: e.loanId,
      mreRealmId: loans.get(e.loanId)?.mreRealmId ?? '',
      status: e.status,
      validFrom: e.validFrom,
      validUntil: e.validUntil,
      basis: e.data['basis'],
      allocations: (e.data['allocations'] as { propertyReferenceId: string; share?: unknown; acquisitionId?: string }[]).map((a) => ({
        propertyReferenceId: a.propertyReferenceId,
        share: a.share,
        acquisitionId: a.acquisitionId ?? null,
      })),
      outsideLetting: (e.data['outsideLetting'] as { share: unknown } | null | undefined) ?? null,
      useEvidence: null,
      notes: null,
      voidedAt: null,
      voidReason: null,
      createdAt: NOW,
      version: 1,
    }));
  const figures = createFiguresFake(real, { terms, sets: setViews, idempotent });
  /**
   * `POST /parties` (§19.1): the route's schema and `readBody`, then a field of the other type (`NOT_ALLOWED_FOR_TYPE`,
   * checked before the key as `createParty` does), then `Idempotency-Key` (scope `party.create`). Active, version 1.
   */
  const createParty = (realm: string, headers: Headers, body: unknown): Response => {
    const read = refused(real.schemas.createParty, body);
    if (read.refusal !== undefined) return read.refusal;
    const d = read.data as { partyType: Party['partyType']; displayName: string } & Record<string, string | null | undefined>;
    const other = d.partyType === 'PERSON' ? ['legalName', 'registrationNumber'] : ['firstName', 'lastName'];
    const notAllowed = other.filter((field) => d[field] !== undefined && d[field] !== null);
    if (notAllowed.length > 0) return envelope(400, 'VALIDATION_ERROR', { fields: notAllowed.map((field) => ({ field, code: 'NOT_ALLOWED_FOR_TYPE' })) });
    return idempotent(realm, 'party.create', headers, body, () => {
      const created: Party = {
        ...party(realm, d.partyType, d.displayName),
        firstName: d['firstName'] ?? null,
        lastName: d['lastName'] ?? null,
        legalName: d['legalName'] ?? null,
      };
      parties.push(created);
      return { dto: real.party(created) };
    });
  };

  const listLoans = (realm: string, search: URLSearchParams): Response => {
    const known = new Set(['status', 'partyId', 'acquisitionId', 'page', 'pageSize']);
    const unknown = [...search.keys()].find((name) => !known.has(name));
    if (unknown !== undefined) return envelope(400, 'VALIDATION_ERROR', { fields: [{ field: unknown, code: 'UNKNOWN_PARAMETER' }] });
    const status = search.get('status');
    const partyId = search.get('partyId');
    const acquisitionId = search.get('acquisitionId');
    const list = [...loans.values()]
      .filter((l) => l.mreRealmId === realm)
      .filter((l) => status === null || l.status === status)
      .filter((l) => partyId === null || l.lenderPartyId === partyId || l.borrowerPartyIds.includes(partyId))
      .filter((l) => acquisitionId === null || l.acquisitionId === acquisitionId)
      .sort((a, b) => (a.startDate > b.startDate ? -1 : a.startDate < b.startDate ? 1 : 0));
    return json(200, page(list.map(real.loan)));
  };

  const seedLoan = (fields: Partial<Loan> = {}): Loan => {
    const loan: Loan = {
      id: newId(),
      mreRealmId: REALM_A,
      status: 'ACTIVE',
      lenderPartyId: bank.id,
      borrowerPartyIds: [borrower.id],
      principalOriginal: real.Money.of('120000.00', 'EUR'),
      startDate: '2026-01-01',
      disbursementDate: null,
      maturityDate: '2036-12-31',
      contractNumber: 'DARL-1',
      acquisitionId: null,
      sourceReferences: [],
      notes: null,
      voidedAt: null,
      voidReason: null,
      closingDate: null,
      closingReason: null,
      refinancedByLoanId: null,
      closingNote: null,
      createdAt: NOW,
      version: 1,
      ...fields,
    };
    loans.set(loan.id, loan);
    return loan;
  };

  return {
    seedLoan,
    parties,
    loans,
    terms,
    sets,
    figures,
    foreignLoanId,
    bankId: bank.id,
    borrowerId: borrower.id,
    route: (realm, method, parts, search, headers, body) => {
      const [head, id, sub, ...rest] = parts;
      if (head === 'parties' && id === undefined && method === 'GET') return json(200, page(parties.filter((p) => p.mreRealmId === realm).map(real.party)));
      if (head === 'parties' && id === undefined && method === 'POST') return createParty(realm, headers, body);
      if (head === 'acquisitions' && id === undefined && method === 'GET') return json(200, page([]));
      if (head !== 'loans' || rest.length > 0) return undefined;
      if (id === undefined) return method === 'GET' ? listLoans(realm, search) : method === 'POST' ? createLoan(realm, headers, body) : undefined;
      const loan = loans.get(id);
      if (loan?.mreRealmId !== realm) return envelope(404, 'NOT_FOUND', { loanId: id });
      // §58V amendment of 2026-12-22, rule 6: the single read carries `reviews` (api/loans.ts); the fake has no Ownerships,
      // so no end of letting and no review, as the real backend answers for these Loans.
      if (method === 'GET' && sub === undefined) return json(200, { ...real.loan(loan), reviews: [] }, { etag: `"${loan.version}"` });
      if (method === 'POST' && sub === 'amend') return amendLoan(loan, headers, body);
      if (method === 'GET' && sub === 'terms') return json(200, { items: terms.filter((e) => e.loanId === loan.id).map(termsDto) });
      if (method === 'POST' && sub === 'terms') return createTerms(realm, loan, headers, body);
      if (method === 'GET' && sub === 'allocations') return json(200, { items: sets.filter((e) => e.loanId === loan.id).map(setDto) });
      if (method === 'POST' && sub === 'allocations') return createSet(realm, loan, headers, body);
      return sub === undefined ? undefined : figures.route(realm, loan, method, sub, search, headers, body);
    },
  };
}
