import type { AllocationBody, CreateLoanInputDto, CreateLoanTermsInputDto } from '../api/loans';
import { parseAmountInput } from '../transactions/split-amount';

/**
 * The three forms of step F1 (Issue #409; api-design.md §41.1–§41.3) as pure functions: the typed values in, the request
 * body or the problems out. Only what the form itself can know is checked here (a value missing, a number or date not
 * readable, a text too long); the rules between values and against the stored Loan (`BEFORE_START_DATE`,
 * `TERMS_NOT_APPENDED`, `SHARE_SUM_NOT_ONE`, …) are the backend's and come back as field errors or refusals. Amounts are
 * typed in German and sent as the API's decimal strings (split-amount.ts), rates and shares as strings: no floating point
 * and no sum in the browser (ui-guide.md §5.2).
 */

export type DraftResult<B, P extends string> = { readonly ok: true; readonly body: B } | { readonly ok: false; readonly problems: readonly P[] };

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: string) => BUSINESS_DATE.test(value.trim());
const optionalDate = (value: string) => (value.trim() === '' ? undefined : value.trim());
const optionalText = (value: string) => (value.trim() === '' ? undefined : value.trim());

/** One entry per non-empty line, trimmed (sourceReferences, useEvidence: 1–500 characters each, at most 10). */
export function lines(text: string): readonly string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

export const MAX_REFERENCES = 10;
export const MAX_REFERENCE_LENGTH = 500;
export const MAX_NOTES = 2000;
export const MAX_CONTRACT_NUMBER = 100;
export const MAX_BORROWERS = 20;
export const MAX_ALLOCATIONS = 50;

/* ------------------------------------------------------------------ Loan (§41.1) */

export interface LoanForm {
  readonly lenderPartyId: string;
  /** In the order the form lists them (§41.1: the order given). */
  readonly borrowerPartyIds: readonly string[];
  readonly principal: string;
  readonly startDate: string;
  readonly disbursementDate: string;
  readonly maturityDate: string;
  readonly contractNumber: string;
  readonly acquisitionId: string;
  /** „Nachweise“: one per line. */
  readonly sourceReferences: string;
  readonly notes: string;
}

export const EMPTY_LOAN_FORM: LoanForm = {
  lenderPartyId: '',
  borrowerPartyIds: [],
  principal: '',
  startDate: '',
  disbursementDate: '',
  maturityDate: '',
  contractNumber: '',
  acquisitionId: '',
  sourceReferences: '',
  notes: '',
};

export type LoanProblem =
  | 'LENDER_MISSING'
  | 'BORROWER_MISSING'
  | 'TOO_MANY_BORROWERS'
  | 'LENDER_IS_BORROWER'
  | 'PRINCIPAL_MISSING'
  | 'PRINCIPAL_INVALID'
  | 'PRINCIPAL_NOT_POSITIVE'
  | 'START_DATE_MISSING'
  | 'DISBURSEMENT_DATE_INVALID'
  | 'MATURITY_DATE_INVALID'
  | 'CONTRACT_NUMBER_TOO_LONG'
  | 'TOO_MANY_REFERENCES'
  | 'REFERENCE_TOO_LONG'
  | 'NOTES_TOO_LONG';

/** Whether a typed amount is read, and zero; `undefined` when it is not an amount. */
function amountOf(text: string): { readonly amount: string; readonly zero: boolean } | undefined {
  const parsed = parseAmountInput(text);
  return parsed.ok ? { amount: parsed.amount, zero: parsed.cents === '0' } : undefined;
}

function referenceProblems(text: string): ('TOO_MANY_REFERENCES' | 'REFERENCE_TOO_LONG')[] {
  const list = lines(text);
  return [
    ...(list.length > MAX_REFERENCES ? (['TOO_MANY_REFERENCES'] as const) : []),
    ...(list.some((line) => line.length > MAX_REFERENCE_LENGTH) ? (['REFERENCE_TOO_LONG'] as const) : []),
  ];
}

export function checkLoan(form: LoanForm): DraftResult<CreateLoanInputDto, LoanProblem> {
  const problems: LoanProblem[] = [];
  if (form.lenderPartyId === '') problems.push('LENDER_MISSING');
  if (form.borrowerPartyIds.length === 0) problems.push('BORROWER_MISSING');
  if (form.borrowerPartyIds.length > MAX_BORROWERS) problems.push('TOO_MANY_BORROWERS');
  if (form.lenderPartyId !== '' && form.borrowerPartyIds.includes(form.lenderPartyId)) problems.push('LENDER_IS_BORROWER');
  const principal = amountOf(form.principal);
  if (form.principal.trim() === '') problems.push('PRINCIPAL_MISSING');
  else if (principal === undefined) problems.push('PRINCIPAL_INVALID');
  else if (principal.zero) problems.push('PRINCIPAL_NOT_POSITIVE');
  if (!isDate(form.startDate)) problems.push('START_DATE_MISSING');
  if (form.disbursementDate.trim() !== '' && !isDate(form.disbursementDate)) problems.push('DISBURSEMENT_DATE_INVALID');
  if (form.maturityDate.trim() !== '' && !isDate(form.maturityDate)) problems.push('MATURITY_DATE_INVALID');
  if (form.contractNumber.trim().length > MAX_CONTRACT_NUMBER) problems.push('CONTRACT_NUMBER_TOO_LONG');
  problems.push(...referenceProblems(form.sourceReferences));
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0 || principal === undefined) return { ok: false, problems };
  const references = lines(form.sourceReferences);
  const body: CreateLoanInputDto = {
    lenderPartyId: form.lenderPartyId,
    borrowerPartyIds: [...form.borrowerPartyIds],
    principalOriginal: { amount: principal.amount, currency: 'EUR' },
    startDate: form.startDate.trim(),
    ...defined({
      disbursementDate: optionalDate(form.disbursementDate),
      maturityDate: optionalDate(form.maturityDate),
      contractNumber: optionalText(form.contractNumber),
      acquisitionId: form.acquisitionId === '' ? undefined : form.acquisitionId,
      sourceReferences: references.length === 0 ? undefined : [...references],
      notes: optionalText(form.notes),
    }),
  };
  return { ok: true, body };
}

/** The entries whose value is given: an optional field the user left empty is not sent at all. */
function defined<T extends Record<string, unknown>>(entries: T): Partial<{ [K in keyof T]: Exclude<T[K], undefined> }> {
  return Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined)) as Partial<{ [K in keyof T]: Exclude<T[K], undefined> }>;
}

/* ------------------------------------------------------------------ Terms (§41.2) */

export const REPAYMENT_MODELS = ['ANNUITY', 'INTEREST_ONLY'] as const;
export type RepaymentModel = (typeof REPAYMENT_MODELS)[number];
/** §58O, VC-X-53: the months between two planned payments. */
export const PAYMENT_INTERVALS = [1, 3, 6, 12] as const;
export type PaymentInterval = (typeof PAYMENT_INTERVALS)[number];

export interface TermsForm {
  readonly validFrom: string;
  readonly interestRate: string;
  readonly repaymentModel: RepaymentModel;
  readonly scheduledPayment: string;
  readonly paymentIntervalMonths: PaymentInterval;
  readonly firstPaymentDate: string;
  /** Only for a follow-up period (§41.2: never on the Loan's first period). */
  readonly principalAtStart: string;
  readonly fixedRateUntil: string;
  readonly initialRepaymentRate: string;
  readonly specialRepaymentLimit: string;
  readonly notes: string;
}

export const EMPTY_TERMS_FORM: TermsForm = {
  validFrom: '',
  interestRate: '',
  repaymentModel: 'ANNUITY',
  scheduledPayment: '',
  paymentIntervalMonths: 1,
  firstPaymentDate: '',
  principalAtStart: '',
  fixedRateUntil: '',
  initialRepaymentRate: '',
  specialRepaymentLimit: '',
  notes: '',
};

export type TermsProblem =
  | 'VALID_FROM_MISSING'
  | 'RATE_MISSING'
  | 'RATE_INVALID'
  | 'RATE_TOO_MANY_DECIMALS'
  | 'RATE_OUT_OF_RANGE'
  | 'PAYMENT_MISSING'
  | 'PAYMENT_INVALID'
  | 'PAYMENT_NOT_POSITIVE'
  | 'FIRST_PAYMENT_MISSING'
  | 'PRINCIPAL_AT_START_INVALID'
  | 'PRINCIPAL_AT_START_NOT_POSITIVE'
  | 'FIXED_RATE_UNTIL_INVALID'
  | 'INITIAL_RATE_INVALID'
  | 'SPECIAL_LIMIT_INVALID'
  | 'NOTES_TOO_LONG';

/**
 * A percentage p.a. as typed (`3,45`, `3.45`, `0`) to the API's decimal string (`3.45`): at most three decimals and below
 * 100 (§41.2). A comma or a point is the decimal separator: a rate below 100 has no thousands. Pure string work.
 */
export function parseRateInput(
  text: string,
): { readonly ok: true; readonly rate: string } | { readonly ok: false; readonly problem: 'INVALID' | 'DECIMALS' | 'RANGE' } {
  const value = text.trim();
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(value);
  if (match === null) return { ok: false, problem: 'INVALID' };
  const integer = (match[1] ?? '').replace(/^0+(?=\d)/, '');
  const fraction = match[2];
  if (fraction !== undefined && fraction.length > 3) return { ok: false, problem: 'DECIMALS' };
  if (integer.length > 2) return { ok: false, problem: 'RANGE' };
  return { ok: true, rate: fraction === undefined ? integer : `${integer}.${fraction}` };
}

export function checkTerms(form: TermsForm, followUp: boolean): DraftResult<CreateLoanTermsInputDto, TermsProblem> {
  const problems: TermsProblem[] = [];
  if (!isDate(form.validFrom)) problems.push('VALID_FROM_MISSING');
  const rate = parseRateInput(form.interestRate);
  if (form.interestRate.trim() === '') problems.push('RATE_MISSING');
  else if (!rate.ok) problems.push(rate.problem === 'DECIMALS' ? 'RATE_TOO_MANY_DECIMALS' : rate.problem === 'RANGE' ? 'RATE_OUT_OF_RANGE' : 'RATE_INVALID');
  const annuity = form.repaymentModel === 'ANNUITY';
  const payment = amountOf(form.scheduledPayment);
  if (annuity) {
    if (form.scheduledPayment.trim() === '') problems.push('PAYMENT_MISSING');
    else if (payment === undefined) problems.push('PAYMENT_INVALID');
    else if (payment.zero) problems.push('PAYMENT_NOT_POSITIVE');
  }
  if (!isDate(form.firstPaymentDate)) problems.push('FIRST_PAYMENT_MISSING');
  const atStart = followUp && form.principalAtStart.trim() !== '' ? amountOf(form.principalAtStart) : undefined;
  if (followUp && form.principalAtStart.trim() !== '') {
    if (atStart === undefined) problems.push('PRINCIPAL_AT_START_INVALID');
    else if (atStart.zero) problems.push('PRINCIPAL_AT_START_NOT_POSITIVE');
  }
  if (form.fixedRateUntil.trim() !== '' && !isDate(form.fixedRateUntil)) problems.push('FIXED_RATE_UNTIL_INVALID');
  const initial = form.initialRepaymentRate.trim() === '' ? undefined : parseRateInput(form.initialRepaymentRate);
  if (initial !== undefined && !initial.ok) problems.push('INITIAL_RATE_INVALID');
  const limit = form.specialRepaymentLimit.trim() === '' ? undefined : amountOf(form.specialRepaymentLimit);
  if (form.specialRepaymentLimit.trim() !== '' && limit === undefined) problems.push('SPECIAL_LIMIT_INVALID');
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0 || !rate.ok) return { ok: false, problems };
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const body: CreateLoanTermsInputDto = {
    validFrom: form.validFrom.trim(),
    interestRate: rate.rate,
    repaymentModel: form.repaymentModel,
    ...(annuity && payment !== undefined ? { scheduledPayment: eur(payment.amount) } : {}),
    firstPaymentDate: form.firstPaymentDate.trim(),
    paymentIntervalMonths: form.paymentIntervalMonths,
    ...(atStart === undefined ? {} : { principalAtStart: eur(atStart.amount) }),
    ...defined({
      fixedRateUntil: optionalDate(form.fixedRateUntil),
      initialRepaymentRate: initial?.ok === true ? initial.rate : undefined,
      specialRepaymentLimit: limit === undefined ? undefined : eur(limit.amount),
      notes: optionalText(form.notes),
    }),
  };
  return { ok: true, body };
}

/* ------------------------------------------------------------------ Allocation (§41.3, §58V) */

export interface AllocationRow {
  readonly propertyReferenceId: string;
  /** `n/d` as typed. */
  readonly share: string;
}

export interface AllocationForm {
  /**
   * „Anteile je Objekt“ (§41.3), or „Ganz außerhalb der Vermietung (keine Objekte)“ (§58V amendment of 2026-12-22, rule
   * 3; VC-X-121 rule 3): no rows, `outsideLetting` `1/1`, the evidence required.
   */
  readonly mode: 'ROWS' | 'WHOLLY_OUTSIDE';
  /** With `WHOLLY_OUTSIDE` only: „Selbstnutzung“ sends `lettingEnd: "SELF_USE"`. */
  readonly selfUse: boolean;
  readonly validFrom: string;
  readonly rows: readonly AllocationRow[];
  /** §58V: the part outside letting, `n/d`; empty for none. */
  readonly outsideLetting: string;
  /** §58V rule 4: „Nachweise der Mittelverwendung“, one per line; required with a part outside letting. */
  readonly useEvidence: string;
  readonly notes: string;
}

export const EMPTY_ALLOCATION_FORM: AllocationForm = {
  mode: 'ROWS',
  selfUse: false,
  validFrom: '',
  rows: [{ propertyReferenceId: '', share: '' }],
  outsideLetting: '',
  useEvidence: '',
  notes: '',
};

export type AllocationProblem =
  | 'VALID_FROM_MISSING'
  | 'ROW_PROPERTY_MISSING'
  | 'ROW_SHARE_INVALID'
  | 'TOO_MANY_ROWS'
  | 'OUTSIDE_SHARE_INVALID'
  | 'EVIDENCE_MISSING'
  | 'TOO_MANY_REFERENCES'
  | 'REFERENCE_TOO_LONG'
  | 'NOTES_TOO_LONG';

/**
 * A share as typed (`1/2`, ` 3 / 10 `) to §26.1's notation `n/d`, spaces removed; undefined when it is not a fraction of
 * positive integers. Not reduced, not compared and not summed here: the range, the reduction and the exact sum of one are
 * the backend's (`OUT_OF_RANGE`, `SHARE_SUM_NOT_ONE`).
 */
export function parseShareInput(text: string): string | undefined {
  const value = text.replace(/\s+/g, '');
  return /^[1-9]\d{0,8}\/[1-9]\d{0,8}$/.test(value) ? value : undefined;
}

export function checkAllocation(form: AllocationForm): DraftResult<AllocationBody, AllocationProblem> {
  if (form.mode === 'WHOLLY_OUTSIDE') return checkWhollyOutside(form);
  const problems: AllocationProblem[] = [];
  if (!isDate(form.validFrom)) problems.push('VALID_FROM_MISSING');
  if (form.rows.length > MAX_ALLOCATIONS) problems.push('TOO_MANY_ROWS');
  if (form.rows.some((row) => row.propertyReferenceId === '')) problems.push('ROW_PROPERTY_MISSING');
  if (form.rows.some((row) => parseShareInput(row.share) === undefined)) problems.push('ROW_SHARE_INVALID');
  const outside = form.outsideLetting.trim() === '' ? undefined : parseShareInput(form.outsideLetting);
  if (form.outsideLetting.trim() !== '' && outside === undefined) problems.push('OUTSIDE_SHARE_INVALID');
  const evidence = lines(form.useEvidence);
  if (form.outsideLetting.trim() !== '' && evidence.length === 0) problems.push('EVIDENCE_MISSING');
  problems.push(...referenceProblems(form.useEvidence));
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0) return { ok: false, problems };
  const body: AllocationBody = {
    validFrom: form.validFrom.trim(),
    basis: 'MANUAL',
    allocations: form.rows.map((row) => ({ propertyReferenceId: row.propertyReferenceId, share: parseShareInput(row.share) ?? row.share })),
    ...(outside === undefined ? {} : { outsideLetting: { share: outside } }),
    ...(evidence.length === 0 ? {} : { useEvidence: [...evidence] }),
    ...defined({ notes: optionalText(form.notes) }),
  };
  return { ok: true, body };
}

/**
 * A set wholly outside letting (§58V amendment of 2026-12-22, rule 3; VC-X-121 rule 3): exactly `wholeOutsideBody`'s
 * form, `allocations: []` (never an empty row), `outsideLetting` `1/1`, the evidence required, and `lettingEnd` only when
 * „Selbstnutzung“ is ticked. Whether the letting has ended is the backend's (`LETTING_NOT_ENDED`).
 */
function checkWhollyOutside(form: AllocationForm): DraftResult<AllocationBody, AllocationProblem> {
  const problems: AllocationProblem[] = [];
  if (!isDate(form.validFrom)) problems.push('VALID_FROM_MISSING');
  const evidence = lines(form.useEvidence);
  if (evidence.length === 0) problems.push('EVIDENCE_MISSING');
  problems.push(...referenceProblems(form.useEvidence));
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    body: {
      validFrom: form.validFrom.trim(),
      basis: 'MANUAL',
      allocations: [],
      outsideLetting: { share: '1/1' },
      useEvidence: [...evidence],
      ...(form.selfUse ? { lettingEnd: 'SELF_USE' as const } : {}),
      ...defined({ notes: optionalText(form.notes) }),
    },
  };
}
