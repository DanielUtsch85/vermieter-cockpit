import { ApiError } from '../../api/errors';
import type { LoanDto, PartyDto } from '../../api/loans';
import type { SecurityDepositDto } from '../../api/security-deposits';
import type { MreTenant } from '../../api/tenants';
import type { FinancialAccountDto, FinancialCategoryDto, PageDto, PropertyReferenceDto } from '../../api/transactions';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import type { Loadable } from '../RealmChoice';

/** The lists that name the ids of a Transaction (ui-guide.md §6.3: "Konto-ID/aufgelöstes Label"), each in its state. */
export interface References {
  readonly accounts: Loadable<PageDto<FinancialAccountDto>>;
  readonly properties: Loadable<PageDto<PropertyReferenceDto>>;
  readonly categories: Loadable<readonly FinancialCategoryDto[]>;
  /**
   * The Realm's Loans (`GET /loans`, first page of 200 as the objects; Finanzierung F3, Issue #409). Given only to the
   * split editor of an outflow: there a Loan can be chosen as the reference of a `LOAN_INTEREST` or `LOAN_PRINCIPAL`
   * split (api-design.md §41.5). Without it a stored Loan reference is kept, never chosen anew (#333). The detail and the
   * correction get it too where a split names a Loan or may name one (Issue #420): there it names the Loan.
   */
  readonly loans?: Loadable<PageDto<LoanDto>>;
  /**
   * The Realm's Parties (`GET /parties`, first page of 200), read with the Loans under the financing area's key
   * (`financingKeys.parties`, Issue #420 point 3): they name a Loan's lender.
   */
  readonly parties?: Loadable<PageDto<PartyDto>>;
  /**
   * The Realm's deposits (`GET /security-deposits`, first page of 200, `ACTIVE` and `CLOSED`; VC-X-125 rule 6). Given to
   * the split editor, which offers the `ACTIVE` ones, and to the detail where a split names one: there it names the
   * deposit by its Tenant. Without it a stored deposit reference is kept, never chosen anew.
   */
  readonly deposits?: Loadable<PageDto<SecurityDepositDto>>;
  /** MRE's Tenants, read in the browser (as in „Mieter“ and „Kautionen“): they name a deposit. */
  readonly tenants?: Loadable<readonly MreTenant[]>;
}

/** The deposits a split may name: `ACTIVE` only (§47.2: `VOID` is `DEPOSIT_NOT_ACTIVE`, `CLOSED` is `DEPOSIT_CLOSED`). */
export function choosableDeposits(references: References): readonly SecurityDepositDto[] {
  return references.deposits?.status === 'success' ? references.deposits.data.items.filter((deposit) => deposit.status === 'ACTIVE') : [];
}

/** A deposit by its Tenant's name from MRE, „Mieter {id}“ where MRE names none (VC-X-125 rule 2). */
export function depositChoiceText(deposit: SecurityDepositDto, references: Pick<References, 'tenants'>): string {
  const tenants = references.tenants;
  const name = tenants?.status === 'success' ? tenants.data.find((t) => t.id === deposit.mreTenantId)?.name : undefined;
  const who = name === undefined || name === '' ? `Mieter ${deposit.mreTenantId}` : name;
  return deposit.status === 'CLOSED' ? `${who} · abgeschlossen` : deposit.status === 'VOID' ? `${who} · ungültig` : who;
}

/** A deposit a split names, by `depositChoiceText`; undefined while the deposits are not read or it is not on their page. */
export function depositName(references: References, securityDepositId: string): string | undefined {
  if (references.deposits?.status !== 'success') return undefined;
  const found = references.deposits.data.items.find((d) => d.securityDepositId.toLowerCase() === securityDepositId.toLowerCase());
  return found === undefined ? undefined : depositChoiceText(found, references);
}

/** `422 INVALID_SECURITY_DEPOSIT_SPLIT` (§47.2): why a split cannot name its deposit. */
const DEPOSIT_SPLIT_REASONS: Readonly<Record<string, string>> = {
  CATEGORY: 'Ein Teilbetrag mit Kaution braucht die Kategorie Kaution oder Kautionszinsen.',
  DIRECTION: 'Kautionszinsen gibt es nur an einem Eingang.',
};

/**
 * A refusal of a split set because of its deposits (§47.2): `422 INVALID_SECURITY_DEPOSIT_SPLIT` with the split's
 * position and reason, `409 DEPOSIT_NOT_ACTIVE` or `DEPOSIT_CLOSED`, `404` naming `details.securityDepositId`, or `400
 * NOT_ALLOWED_WITH_SECURITY_DEPOSIT` at a split's object or Loan. Undefined for any other.
 */
export function depositSplitRefusalText(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (error.code === 'INVALID_SECURITY_DEPOSIT_SPLIT') {
    const reason = error.details?.['reason'];
    const position = error.details?.['position'];
    const where = typeof position === 'number' ? `Teilbetrag ${position}: ` : '';
    const why = typeof reason === 'string' && Object.hasOwn(DEPOSIT_SPLIT_REASONS, reason) ? DEPOSIT_SPLIT_REASONS[reason] : `Grund ${String(reason)}.`;
    return `${where}${why ?? ''}`;
  }
  const reason = error.details?.['reason'] ?? error.code;
  if (reason === 'DEPOSIT_NOT_ACTIVE') return 'Die Kaution eines Teilbetrags ist ungültig gesetzt; sie lässt sich keiner Buchung mehr zuordnen.';
  if (reason === 'DEPOSIT_CLOSED') return 'Die Kaution eines Teilbetrags ist abgeschlossen; erst im Bereich „Kautionen“ wiedereröffnen.';
  if (error.status === 404 && typeof error.details?.['securityDepositId'] === 'string')
    return 'Die Kaution eines Teilbetrags wurde in diesem Bestand nicht gefunden.';
  if (error.status === 400 && error.fields.some((f) => f.code === 'NOT_ALLOWED_WITH_SECURITY_DEPOSIT')) {
    return 'Ein Teilbetrag mit Kaution hat kein Objekt und kein Darlehen: eine Kaution ist weder Einnahme noch Kosten eines Objekts.';
  }
  return undefined;
}

/** The Loans a split may name: not `VOID` (§41.5: `409 LOAN_NOT_ACTIVE`). A `CLOSED` Loan stays, its closing date is DE's check. */
export function choosableLoans(references: References): readonly LoanDto[] {
  return references.loans?.status === 'success' ? references.loans.data.items.filter((loan) => loan.status !== 'VOID') : [];
}

/**
 * A Loan has no name (§41.1). What tells it apart comes first (Issue #420 point 3: a narrow choice cuts the end off):
 * its contract number where there is one, its lender's name where the Parties name it, its principal and its contract
 * date, „abgeschlossen“ for a `CLOSED` one and „ungültig“ for a `VOID` one (only a stored split can still name it).
 * The same text in the „Darlehensrate“ card, in the rows of a split set and in the stored split set of the detail.
 */
export function loanChoiceText(loan: LoanDto, references: Pick<References, 'parties'>): string {
  const date = formatBusinessDate(loan.startDate) ?? loan.startDate;
  const principal = formatMoney(loan.principalOriginal) ?? `${loan.principalOriginal.amount} ${loan.principalOriginal.currency}`;
  const parties = references.parties;
  const lender = parties?.status === 'success' ? parties.data.items.find((party) => party.partyId === loan.lenderPartyId)?.displayName : undefined;
  return [
    ...(loan.contractNumber === null ? [] : [loan.contractNumber]),
    ...(lender === undefined ? [] : [lender]),
    principal,
    date,
    ...(loan.status === 'CLOSED' ? ['abgeschlossen'] : loan.status === 'VOID' ? ['ungültig'] : []),
  ].join(' · ');
}

/** A Loan a split names, by `loanChoiceText`; undefined while the Loans are not read or the Loan is not on their page. */
export function loanName(references: References, loanId: string): string | undefined {
  if (references.loans?.status !== 'success') return undefined;
  const found = references.loans.data.items.find((loan) => loan.loanId.toLowerCase() === loanId.toLowerCase());
  return found === undefined ? undefined : loanChoiceText(found, references);
}

/** `422 INVALID_LOAN_SPLIT` (§41.5): why a split cannot name its Loan. */
const LOAN_SPLIT_REASONS: Readonly<Record<string, string>> = {
  CATEGORY: 'Ein Teilbetrag mit Darlehen braucht die Kategorie Darlehenszinsen oder Darlehenstilgung.',
  DIRECTION: 'Ein Darlehen kann nur an einem Ausgang hängen.',
};

/**
 * A refusal of a split set because of its Loans, as `PUT …/splits` and `correct` send it (§41.5): `422
 * INVALID_LOAN_SPLIT` with the split's position and reason, or `404` naming `details.loanId`. Undefined for any other.
 */
export function loanSplitRefusalText(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (error.code === 'INVALID_LOAN_SPLIT') {
    const reason = error.details?.['reason'];
    const position = error.details?.['position'];
    const where = typeof position === 'number' ? `Teilbetrag ${position}: ` : '';
    const why = typeof reason === 'string' && Object.hasOwn(LOAN_SPLIT_REASONS, reason) ? LOAN_SPLIT_REASONS[reason] : `Grund ${String(reason)}.`;
    return `${where}${why ?? ''}`;
  }
  if (error.status === 404 && typeof error.details?.['loanId'] === 'string') return 'Das Darlehen eines Teilbetrags wurde in diesem Bestand nicht gefunden.';
  return undefined;
}

export function accountName(references: References, id: string): string | undefined {
  return references.accounts.status === 'success' ? references.accounts.data.items.find((a) => a.financialAccountId === id)?.displayName : undefined;
}

/** A PropertyReference's cached display name (api-design.md §23.3); undefined when unknown or without a name. */
export function propertyName(references: References, id: string): string | undefined {
  if (references.properties.status !== 'success') return undefined;
  return references.properties.data.items.find((p) => p.propertyReferenceId === id)?.displayName ?? undefined;
}

export function categoryName(references: References, code: string): string | undefined {
  return references.categories.status === 'success' ? references.categories.data.find((c) => c.code === code)?.name : undefined;
}
