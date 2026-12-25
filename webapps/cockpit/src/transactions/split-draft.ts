import { partitionFieldErrors, type FieldError } from '../api/errors';
import type { RentCategoryCode, SplitInputDto, TransactionDetailDto, TransactionSplitDto } from '../api/transactions';
import { addCents, compareCents, decimalToCents, decimalToInput, differenceAsDecimal, parseAmountInput, type AmountProblem } from './split-amount';

/**
 * The split editor's draft (ui-guide.md §6.4, §10 step 3) and the request it becomes. Pure functions: the component
 * keeps the draft in its state, nothing else is kept in the browser (§11: no new state only in the browser beyond the
 * unsaved draft).
 */

/** The statuses whose split set may be replaced (§6.3: Splits for IMPORTED, UNREVIEWED, CLASSIFIED; api-design §33.2). */
export const SPLITTABLE_STATUSES: readonly string[] = ['IMPORTED', 'UNREVIEWED', 'CLASSIFIED'];

/** Whether the editor is offered. Any other status, an unknown one included, gets none (§7.4: no action for an unknown enum). */
export const splitsEditable = (status: string): boolean => SPLITTABLE_STATUSES.includes(status);

/** 1–100 splits (api-design.md §33.2). */
export const MIN_SPLITS = 1;
export const MAX_SPLITS = 100;

/**
 * The reference of one split. The kind decides which ids it carries, so the exclusions of §6.4 hold by construction:
 * a Loan without an object, a deposit alone, a WEG statement or Sonderumlage with its object only. The kinds of the
 * request schema that the backend refuses (`rentalContractReferenceId`, `wegId`, `maintenanceProjectId`,
 * `acquisitionId`, `taxClassificationId`; §6.4) do not exist here.
 */
export type SplitReference =
  | { readonly kind: 'none' }
  | { readonly kind: 'property'; readonly propertyReferenceId: string }
  | { readonly kind: 'loan'; readonly loanId: string }
  | { readonly kind: 'securityDeposit'; readonly securityDepositId: string }
  | { readonly kind: 'wegAnnualStatement'; readonly wegAnnualStatementId: string; readonly propertyReferenceId: string }
  | { readonly kind: 'wegSpecialAssessment'; readonly wegSpecialAssessmentId: string; readonly propertyReferenceId: string };

export type ReferenceKind = SplitReference['kind'];

export interface DraftRow {
  /** A key for React only; never sent (split ids and positions are the server's, §8). */
  readonly key: string;
  /** The amount as typed. */
  readonly amount: string;
  readonly financialCategoryCode: string;
  readonly reference: SplitReference;
  /**
   * The Loan, deposit or WEG reference the stored split had. A Loan can be chosen in the split editor from Finanzierung
   * F3 on (Issue #409; `referenceKinds` with `loansChoosable`), a deposit from Kautionen code PR 2 on (VC-X-125 rule 6;
   * `depositsFor`), a Jahresabrechnung or Sonderumlage from WEG code PR 3 on (VC-X-127 rule 11; `wegChoosable`: the
   * kept-only rule of #333/#409 ends there); elsewhere each is kept and can be removed.
   */
  readonly kept: SplitReference | undefined;
  readonly description: string;
}

/** The reference a stored split names (api-design.md §33.2). */
export function referenceOf(split: TransactionSplitDto): SplitReference {
  const property = split.propertyReferenceId;
  if (split.wegSpecialAssessmentId !== null && property !== null) {
    return { kind: 'wegSpecialAssessment', wegSpecialAssessmentId: split.wegSpecialAssessmentId, propertyReferenceId: property };
  }
  if (split.wegAnnualStatementId !== null && property !== null) {
    return { kind: 'wegAnnualStatement', wegAnnualStatementId: split.wegAnnualStatementId, propertyReferenceId: property };
  }
  if (split.securityDepositId !== null) return { kind: 'securityDeposit', securityDepositId: split.securityDepositId };
  if (split.loanId !== null) return { kind: 'loan', loanId: split.loanId };
  if (property !== null) return { kind: 'property', propertyReferenceId: property };
  return { kind: 'none' };
}

const isKept = (reference: SplitReference): boolean => reference.kind !== 'none' && reference.kind !== 'property';

/**
 * The draft for a stored split set: category, amount, reference and description of each split, nothing else (§8: no
 * split id, position or status back into the request). Without splits, one row over the whole amount.
 */
export function draftFromSplits(splits: readonly TransactionSplitDto[], amount: string, newKey: () => string): DraftRow[] {
  if (splits.length === 0) {
    return [{ key: newKey(), amount: decimalToInput(amount) ?? '', financialCategoryCode: '', reference: { kind: 'none' }, kept: undefined, description: '' }];
  }
  return splits.map((split) => {
    const reference = referenceOf(split);
    return {
      key: newKey(),
      amount: decimalToInput(split.amount.amount) ?? split.amount.amount,
      financialCategoryCode: split.financialCategoryCode,
      reference,
      kept: isKept(reference) ? reference : undefined,
      description: split.description ?? '',
    };
  });
}

export const draftFromDetail = (t: TransactionDetailDto, newKey: () => string): DraftRow[] => draftFromSplits(t.splits, t.amount.amount, newKey);

/** The categories a split with a Loan may have (api-design.md §41.5: else `422 INVALID_LOAN_SPLIT`, `CATEGORY`). */
export const LOAN_CATEGORIES: readonly string[] = ['LOAN_INTEREST', 'LOAN_PRINCIPAL'];
export const isLoanCategory = (code: string): boolean => LOAN_CATEGORIES.includes(code);

/** The direction of a Transaction, as the deposit rule of §47.2 reads it. */
export type SplitDirection = 'INFLOW' | 'OUTFLOW';

/**
 * Whether a split of this category on a Transaction of this direction may name a deposit (api-design.md §47.2, VC-X-125
 * rule 6): `SECURITY_DEPOSIT` on an inflow (receipt) or an outflow (repayment), `SECURITY_DEPOSIT_INTEREST` on an inflow
 * only (interest credit). Anything else is `422 INVALID_SECURITY_DEPOSIT_SPLIT` (`CATEGORY` or `DIRECTION`).
 */
export function isDepositCategory(code: string, direction: SplitDirection): boolean {
  return code === 'SECURITY_DEPOSIT' || (code === 'SECURITY_DEPOSIT_INTEREST' && direction === 'INFLOW');
}

/** The Hausgeld categories a split naming a Jahresabrechnung may have (§51: else `422 INVALID_WEG_STATEMENT_SPLIT`, `CATEGORY`). */
export const HAUSGELD_CATEGORIES: readonly string[] = ['WEG_RECOVERABLE', 'WEG_NON_RECOVERABLE', 'WEG_RESERVE_CONTRIBUTION'];
/** The one category of a split naming a Sonderumlage (§51A: else `422 INVALID_WEG_ASSESSMENT_SPLIT`, `CATEGORY`). */
export const ASSESSMENT_CATEGORY = 'WEG_SPECIAL_ASSESSMENT';

/** The Wohnung a row names (its object, or the unit of its WEG reference); undefined without one. */
export function unitOf(row: Pick<DraftRow, 'reference'>): string | undefined {
  const reference = row.reference;
  return 'propertyReferenceId' in reference && reference.propertyReferenceId !== '' ? reference.propertyReferenceId : undefined;
}

/**
 * The kinds a row offers: none, an object, and the kept reference of its stored split. With `loansChoosable` (the split
 * editor of an outflow, Finanzierung F3, Issue #409) a Loan is offered too, but only where the backend takes it: for the
 * categories `LOAN_INTEREST` and `LOAN_PRINCIPAL` (§41.5), or where the row has a Loan already (its category is then
 * named as a problem, `LOAN_CATEGORY`, rather than the Loan dropped silently). With `depositsFor` (the split editor, the
 * Transaction's direction; VC-X-125 rule 6) a deposit is offered the same way: for the categories and directions of
 * `isDepositCategory`, or where the row has a deposit already (`DEPOSIT_CATEGORY`).
 */
export function referenceKinds(row: DraftRow, loansChoosable = false, depositsFor?: SplitDirection, wegChoosable = false): readonly ReferenceKind[] {
  const kinds: ReferenceKind[] = ['none', 'property'];
  if (loansChoosable && (isLoanCategory(row.financialCategoryCode) || row.reference.kind === 'loan')) kinds.push('loan');
  if (depositsFor !== undefined && (isDepositCategory(row.financialCategoryCode, depositsFor) || row.reference.kind === 'securityDeposit')) {
    kinds.push('securityDeposit');
  }
  // VC-X-127 rule 11: a Jahresabrechnung for the three Hausgeld categories, a Sonderumlage for WEG_SPECIAL_ASSESSMENT,
  // each only with a Wohnung (mutation 7); a row that names one keeps the choice, so it can be changed or removed.
  const unit = unitOf(row) !== undefined;
  if (wegChoosable && ((unit && HAUSGELD_CATEGORIES.includes(row.financialCategoryCode)) || row.reference.kind === 'wegAnnualStatement')) {
    kinds.push('wegAnnualStatement');
  }
  if (wegChoosable && ((unit && row.financialCategoryCode === ASSESSMENT_CATEGORY) || row.reference.kind === 'wegSpecialAssessment')) {
    kinds.push('wegSpecialAssessment');
  }
  if (row.kept !== undefined && !kinds.includes(row.kept.kind)) kinds.push(row.kept.kind);
  return kinds;
}

/** Changing the kind removes the ids the new kind does not use (§6.4: "Nicht verwendete Referenzen … gezielt entfernen"). */
export function withReferenceKind(row: DraftRow, kind: ReferenceKind): DraftRow {
  if (kind === 'none') return { ...row, reference: { kind: 'none' } };
  if (kind === 'property') {
    const property = 'propertyReferenceId' in row.reference ? row.reference.propertyReferenceId : '';
    return { ...row, reference: { kind: 'property', propertyReferenceId: property } };
  }
  if (row.kept?.kind === kind) return { ...row, reference: row.kept };
  // A Loan chosen anew (F3): its id comes from the Loan list of the row.
  if (kind === 'loan') return row.reference.kind === 'loan' ? row : { ...row, reference: { kind: 'loan', loanId: '' } };
  // A deposit chosen anew (VC-X-125 rule 6): its id comes from the deposit list of the row.
  if (kind === 'securityDeposit')
    return row.reference.kind === 'securityDeposit' ? row : { ...row, reference: { kind: 'securityDeposit', securityDepositId: '' } };
  // A Jahresabrechnung or Sonderumlage chosen anew (VC-X-127 rule 11): the row's Wohnung stays, the entry comes from its list.
  const unit = unitOf(row) ?? '';
  if (kind === 'wegAnnualStatement')
    return row.reference.kind === kind ? row : { ...row, reference: { kind, wegAnnualStatementId: '', propertyReferenceId: unit } };
  if (kind === 'wegSpecialAssessment')
    return row.reference.kind === kind ? row : { ...row, reference: { kind, wegSpecialAssessmentId: '', propertyReferenceId: unit } };
  return row;
}

export function addRow(rows: readonly DraftRow[], newKey: () => string): readonly DraftRow[] {
  if (rows.length >= MAX_SPLITS) return rows;
  return [...rows, { key: newKey(), amount: '', financialCategoryCode: '', reference: { kind: 'none' }, kept: undefined, description: '' }];
}

export function removeRow(rows: readonly DraftRow[], key: string): readonly DraftRow[] {
  return rows.length <= MIN_SPLITS ? rows : rows.filter((row) => row.key !== key);
}

export type RowProblem =
  | AmountProblem
  | 'CATEGORY_MISSING'
  | 'PROPERTY_MISSING'
  | 'LOAN_MISSING'
  | 'LOAN_CATEGORY'
  | 'DEPOSIT_MISSING'
  | 'DEPOSIT_CATEGORY'
  | 'STATEMENT_MISSING'
  | 'STATEMENT_CATEGORY'
  | 'ASSESSMENT_MISSING'
  | 'ASSESSMENT_CATEGORY';

export interface DraftCheck {
  /** Per row, in order: what keeps it from being sent. */
  readonly problems: readonly (readonly RowProblem[])[];
  /** The sum of the readable amounts, as the API's decimal string. */
  readonly sum: string;
  /** Transaction amount minus the sum, signed: `0.00` when it is covered exactly. */
  readonly rest: string;
  readonly exact: boolean;
  readonly countOk: boolean;
  /** Every row readable and complete, 1–100 rows, and the sum equal to the amount exactly (no tolerance, §6.4). */
  readonly complete: boolean;
}

/**
 * The draft against the Transaction's amount. An unreadable Transaction amount is never covered. With `direction` a
 * deposit's category is checked against it (§47.2); without it (a correction, whose direction may change) only that a
 * deposit is chosen.
 */
export function checkDraft(rows: readonly DraftRow[], transactionAmount: string, direction?: SplitDirection): DraftCheck {
  let sum = '0';
  const problems = rows.map((row) => {
    const found: RowProblem[] = [];
    const parsed = parseAmountInput(row.amount);
    if (parsed.ok) sum = addCents(sum, parsed.cents);
    else found.push(parsed.problem);
    if (row.financialCategoryCode === '') found.push('CATEGORY_MISSING');
    if ('propertyReferenceId' in row.reference && row.reference.propertyReferenceId === '') found.push('PROPERTY_MISSING');
    if (row.reference.kind === 'loan' && row.reference.loanId === '') found.push('LOAN_MISSING');
    if (row.reference.kind === 'loan' && row.financialCategoryCode !== '' && !isLoanCategory(row.financialCategoryCode)) found.push('LOAN_CATEGORY');
    if (row.reference.kind === 'securityDeposit' && row.reference.securityDepositId === '') found.push('DEPOSIT_MISSING');
    if (
      row.reference.kind === 'securityDeposit' &&
      direction !== undefined &&
      row.financialCategoryCode !== '' &&
      !isDepositCategory(row.financialCategoryCode, direction)
    ) {
      found.push('DEPOSIT_CATEGORY');
    }
    const category = row.financialCategoryCode;
    if (row.reference.kind === 'wegAnnualStatement') {
      if (row.reference.wegAnnualStatementId === '') found.push('STATEMENT_MISSING');
      if (category !== '' && !HAUSGELD_CATEGORIES.includes(category)) found.push('STATEMENT_CATEGORY');
    }
    if (row.reference.kind === 'wegSpecialAssessment') {
      if (row.reference.wegSpecialAssessmentId === '') found.push('ASSESSMENT_MISSING');
      if (category !== '' && category !== ASSESSMENT_CATEGORY) found.push('ASSESSMENT_CATEGORY');
    }
    return found;
  });
  const total = decimalToCents(transactionAmount);
  const exact = total !== undefined && compareCents(sum, total) === 0;
  const countOk = rows.length >= MIN_SPLITS && rows.length <= MAX_SPLITS;
  return {
    problems,
    sum: differenceAsDecimal(sum, '0'),
    rest: total === undefined ? '0.00' : differenceAsDecimal(total, sum),
    exact,
    countOk,
    complete: exact && countOk && problems.every((found) => found.length === 0),
  };
}

/** The rent categories (P4-D3, api-design.md §37.1), checked against the backend's list by the type. */
const RENT_CATEGORIES: Readonly<Record<RentCategoryCode, true>> = { RENT_BASE: true, RENT_OPERATING_COST_ADVANCE: true, RENT_OPERATING_COST_SETTLEMENT: true };

/**
 * The rows (by index) in a rent category without an object (Issue #368; Entscheidung des Projektinhabers, 2026-11-16:
 * „vor dem Speichern einer Mietkategorie ohne Objekt ein Hinweis, kein Blocker“). A hint only: such a row is saved as it is.
 */
export function rentRowsWithoutProperty(rows: readonly DraftRow[]): readonly number[] {
  return rows.flatMap((row, index) => (Object.hasOwn(RENT_CATEGORIES, row.financialCategoryCode) && !('propertyReferenceId' in row.reference) ? [index] : []));
}

/**
 * The request of `PUT /transactions/{id}/splits` (api-design.md §33.2, ui-guide.md §5.3, §8): the whole set, each split
 * with its amount in the Transaction's currency, its category, the ids of its reference kind and a description when one
 * is typed. No split id, position, status or direction; no UI field. Throws for a row that is not complete.
 */
export function toSplitsRequest(rows: readonly DraftRow[], currency: string): { readonly splits: readonly SplitInputDto[] } {
  return {
    splits: rows.map((row): SplitInputDto => {
      const parsed = parseAmountInput(row.amount);
      if (!parsed.ok) throw new TypeError(`Split amount not readable: ${parsed.problem}`);
      const description = row.description.trim();
      return {
        amount: { amount: parsed.amount, currency },
        financialCategoryCode: row.financialCategoryCode,
        ...referenceIds(row.reference),
        ...(description === '' ? {} : { description }),
      };
    }),
  };
}

/**
 * What a row would send, as a comparable string: the amount as a decimal (as typed when it is not readable), the
 * category, the ids of its reference kind and the trimmed description. Keys and the kept reference are not sent.
 */
function rowIntent(row: DraftRow): string {
  const parsed = parseAmountInput(row.amount);
  return JSON.stringify([parsed.ok ? parsed.amount : `?${row.amount}`, row.financialCategoryCode, referenceIds(row.reference), row.description.trim()]);
}

/**
 * Whether the draft differs from the stored split set: a save would change it (Entscheidung des Projektinhabers,
 * 2026-11-11: „Buchung bestätigen“ is locked while it does). `700` and `700,00` are the same amount; the order of the
 * rows counts. Without stored splits, the untouched draft (one row over the whole amount, no category) is no change.
 */
export function draftDiffers(rows: readonly DraftRow[], splits: readonly TransactionSplitDto[], transactionAmount: string): boolean {
  const stored = draftFromSplits(splits, transactionAmount, () => '');
  return rows.length !== stored.length || rows.some((row, index) => rowIntent(row) !== rowIntent(stored[index] ?? row));
}

/** The ids a reference sends: exactly those of its kind. */
function referenceIds(reference: SplitReference): Partial<SplitInputDto> {
  switch (reference.kind) {
    case 'none':
      return {};
    case 'property':
      return { propertyReferenceId: reference.propertyReferenceId };
    case 'loan':
      return { loanId: reference.loanId };
    case 'securityDeposit':
      return { securityDepositId: reference.securityDepositId };
    case 'wegAnnualStatement':
      return { wegAnnualStatementId: reference.wegAnnualStatementId, propertyReferenceId: reference.propertyReferenceId };
    case 'wegSpecialAssessment':
      return { wegSpecialAssessmentId: reference.wegSpecialAssessmentId, propertyReferenceId: reference.propertyReferenceId };
  }
}

/** The controls of one row, in screen order. */
export const ROW_CONTROLS = ['category', 'amount', 'reference', 'property', 'loan', 'deposit', 'weg', 'description'] as const;
export type RowControl = (typeof ROW_CONTROLS)[number];

export const controlId = (index: number, control: RowControl): string => `split-${index}-${control}`;

/** The names of `details.fields` (§58X: dotted with the index) that a row's control shows. */
const FIELD_CONTROLS: readonly (readonly [pattern: string, control: RowControl])[] = [
  ['splits.*.financialCategoryCode', 'category'],
  ['splits.*.amount', 'amount'],
  ['splits.*.amount.amount', 'amount'],
  ['splits.*.amount.currency', 'amount'],
  ['splits.*.propertyReferenceId', 'property'],
  ['splits.*.loanId', 'reference'],
  ['splits.*.securityDepositId', 'reference'],
  ['splits.*.wegAnnualStatementId', 'reference'],
  ['splits.*.wegSpecialAssessmentId', 'reference'],
  ['splits.*.description', 'description'],
];

/**
 * Field errors by control id for the rows that were sent; the rest (`splits`, `(body)`, `If-Match`, an index beyond
 * the rows, an unknown name) binds to nothing and stays in the summary only (ui-guide.md §7.4).
 */
export function bindSplitFieldErrors(fields: readonly FieldError[], rowCount: number): ReadonlyMap<string, readonly FieldError[]> {
  const map = new Map<string, FieldError[]>();
  for (const entry of partitionFieldErrors(
    fields,
    FIELD_CONTROLS.map(([pattern]) => pattern),
  ).known) {
    const index = Number(entry.field.split('.')[1]);
    const control = FIELD_CONTROLS.find(([pattern]) => pattern === entry.pattern)?.[1];
    if (control === undefined || index >= rowCount) continue;
    const id = controlId(index, control);
    map.set(id, [...(map.get(id) ?? []), entry]);
  }
  return map;
}

/** The first bound control in screen order (§4.3: a refused form focuses its first wrong field). */
export function firstBoundControl(bound: ReadonlyMap<string, unknown>, rowCount: number): string | undefined {
  for (let index = 0; index < rowCount; index += 1) {
    for (const control of ROW_CONTROLS) if (bound.has(controlId(index, control))) return controlId(index, control);
  }
  return undefined;
}
