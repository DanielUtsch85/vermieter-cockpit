import type { LoanDto } from '../../api/loans';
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
   * split (api-design.md §41.5). Without it a stored Loan reference is kept, never chosen anew (#333).
   */
  readonly loans?: Loadable<PageDto<LoanDto>>;
}

/** The Loans a split may name: not `VOID` (§41.5: `409 LOAN_NOT_ACTIVE`). A `CLOSED` Loan stays, its closing date is DE's check. */
export function choosableLoans(references: References): readonly LoanDto[] {
  return references.loans?.status === 'success' ? references.loans.data.items.filter((loan) => loan.status !== 'VOID') : [];
}

/**
 * A Loan has no name (§41.1): its contract date, its principal, its contract number where there is one, and „abgeschlossen“
 * for a `CLOSED` one say which it is, without another list (the lender's name would need the Parties).
 */
export function loanChoiceText(loan: LoanDto): string {
  const date = formatBusinessDate(loan.startDate) ?? loan.startDate;
  const principal = formatMoney(loan.principalOriginal) ?? `${loan.principalOriginal.amount} ${loan.principalOriginal.currency}`;
  return [
    `Darlehen vom ${date}`,
    principal,
    ...(loan.contractNumber === null ? [] : [`Vertrag ${loan.contractNumber}`]),
    ...(loan.status === 'CLOSED' ? ['abgeschlossen'] : []),
  ].join(' · ');
}

export function loanName(references: References, loanId: string): string | undefined {
  if (references.loans?.status !== 'success') return undefined;
  const found = references.loans.data.items.find((loan) => loan.loanId.toLowerCase() === loanId.toLowerCase());
  return found === undefined ? undefined : loanChoiceText(found);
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
