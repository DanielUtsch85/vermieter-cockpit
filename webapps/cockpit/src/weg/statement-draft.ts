import type { WegAnnualStatementDto, WegAnnualStatementInputDto } from '../api/weg-statements';
import { parseAmountInput } from '../transactions/split-amount';
import { meaPartOf } from './mea';
import { COST_GROUPS, MAX_SOURCE, MAX_SOURCES, MAX_WEG_NOTES, sourcesOf, type CostGroup } from './weg-draft';

/**
 * „Jahresabrechnung erfassen“, „Entwurf bearbeiten“ and „Korrektur erfassen“ (weg.md amendment of 2026-12-24, VC-X-127
 * rule 7 and decided question 6) as pure functions: the whole content of §50 typed in German and the body sent as a
 * whole (create and `PUT`). What the form can know is checked here; the rest is the backend's (`OUT_OF_RANGE` of the
 * period, `allocationShare` above `allocationTotal`, `INVALID_SUPERSEDES`, …). No figure is computed: the flags, the sums
 * per classification and the comparison come from the backend (ui-guide.md §12).
 */

export const CLASSIFICATIONS = ['RECOVERABLE', 'NON_RECOVERABLE', 'RESERVE'] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];
export type ClassificationSource = 'USER' | 'PREVIOUS_STATEMENT' | 'PRINTED_GROUP';
export const RESERVE_SOURCES = ['ANNUAL_STATEMENT', 'ASSET_REPORT'] as const;
export type ReserveSource = (typeof RESERVE_SOURCES)[number];
export const RESERVE_KINDS = ['OPENING', 'CONTRIBUTION', 'INTEREST', 'WITHDRAWAL', 'OTHER'] as const;
export type ReserveKind = (typeof RESERVE_KINDS)[number];

export const MAX_STATEMENT_LINES = 200;
export const MAX_RESERVE_LINES = 20;

/** A classification the user did not choose: the stored one with its source, or the one taken over from the Vorjahr. */
export interface Inherited {
  readonly classification: Classification;
  readonly source: Exclude<ClassificationSource, 'USER'>;
  /** The account it belongs to: once the account is changed, it no longer applies. */
  readonly account: string;
}

export interface StatementLineForm {
  readonly position: string;
  readonly account: string;
  readonly group: CostGroup;
  readonly allocationKey: string;
  readonly allocationTotal: string;
  readonly allocationShare: string;
  readonly totalAmount: string;
  readonly unitShare: string;
  /** `''`: not chosen; DE resolves it (P6-D8: the Vorjahr's, else the printed group) and it is sent without one. */
  readonly classification: Classification | '';
  readonly inherited?: Inherited;
}

export interface ReserveLineForm {
  readonly position: string;
  readonly description: string;
  readonly kind: ReserveKind;
  readonly opening: string;
  readonly addition: string;
  readonly withdrawal: string;
  readonly closing: string;
  /** Only on a line of kind `WITHDRAWAL` (VC-7-03). */
  readonly date: string;
}

/** The printed totals: the first six required, the last three optional (§50). */
export const STATEMENT_AMOUNTS = [
  'recoverableSubtotal',
  'nonRecoverableSubtotal',
  'totalCosts',
  'hausgeldRequested',
  'hausgeldPaid',
  'settlementPeak',
  'reserveRequested',
  'reservePaid',
  'settlementResult',
] as const;
export type StatementAmount = (typeof STATEMENT_AMOUNTS)[number];
const OPTIONAL_AMOUNTS: readonly StatementAmount[] = ['reserveRequested', 'reservePaid', 'settlementResult'];

export interface StatementForm {
  readonly financialYear: string;
  readonly periodFrom: string;
  readonly periodUntil: string;
  readonly documentDate: string;
  readonly resolutionDate: string;
  readonly dueDate: string;
  /** The `CONFIRMED` statement this one corrects („Korrektur erfassen“); `''` for none. */
  readonly supersedes: string;
  readonly costLines: readonly StatementLineForm[];
  readonly amounts: Readonly<Record<StatementAmount, string>>;
  readonly reserve: boolean;
  readonly reserveSource: ReserveSource;
  readonly reserveLines: readonly ReserveLineForm[];
  readonly unitShareOpening: string;
  readonly unitShareClosing: string;
  readonly sources: string;
  readonly notes: string;
}

const EMPTY_AMOUNTS = Object.fromEntries(STATEMENT_AMOUNTS.map((name) => [name, ''])) as Record<StatementAmount, string>;

export const emptyStatementLine = (position: number): StatementLineForm => ({
  position: String(position),
  account: '',
  group: 'RECOVERABLE',
  allocationKey: '',
  allocationTotal: '',
  allocationShare: '',
  totalAmount: '',
  unitShare: '',
  classification: '',
});

export const emptyReserveLine = (position: number): ReserveLineForm => ({
  position: String(position),
  description: '',
  kind: 'CONTRIBUTION',
  opening: '',
  addition: '',
  withdrawal: '',
  closing: '',
  date: '',
});

export const EMPTY_STATEMENT_FORM: StatementForm = {
  financialYear: '',
  periodFrom: '',
  periodUntil: '',
  documentDate: '',
  resolutionDate: '',
  dueDate: '',
  supersedes: '',
  costLines: [emptyStatementLine(1)],
  amounts: EMPTY_AMOUNTS,
  reserve: false,
  reserveSource: 'ANNUAL_STATEMENT',
  reserveLines: [],
  unitShareOpening: '',
  unitShareClosing: '',
  sources: '',
  notes: '',
};

/** Where a line's classification comes from, as the form shows it (rule 7's words, question 6). */
export function lineSource(line: StatementLineForm): ClassificationSource | undefined {
  if (line.classification !== '') return 'USER';
  return line.inherited !== undefined && line.inherited.account === line.account.trim() ? line.inherited.source : undefined;
}

/* ------------------------------------------------------------------ the stored statement as a form */

type Money = { readonly amount: string; readonly currency: string };

/** A stored amount in German notation for the form („-12,50“, „1234,56“): no thousands points, so it reads back exactly. */
export function amountText(money: Money | null | undefined): string {
  if (money === null || money === undefined) return '';
  const [whole = '', fraction = ''] = money.amount.split('.');
  return fraction === '' ? whole : `${whole},${fraction}`;
}

const quantityText = (value: string | null) => (value === null ? '' : value.replace('.', ','));

/** The whole content of a stored statement: for „Entwurf bearbeiten“, and for „Korrektur erfassen“ with `supersedes`. */
export function statementFormOf(statement: WegAnnualStatementDto, supersedes?: string): StatementForm {
  return {
    financialYear: String(statement.financialYear),
    periodFrom: statement.periodFrom,
    periodUntil: statement.periodUntil,
    documentDate: statement.documentDate ?? '',
    resolutionDate: statement.resolutionDate ?? '',
    dueDate: statement.dueDate ?? '',
    supersedes: supersedes ?? statement.supersedes ?? '',
    costLines: statement.costLines.map((line) => ({
      position: String(line.position),
      account: line.account,
      group: line.group,
      allocationKey: line.allocationKey,
      allocationTotal: quantityText(line.allocationTotal),
      allocationShare: quantityText(line.allocationShare),
      totalAmount: amountText(line.totalAmount),
      unitShare: amountText(line.unitShare),
      // A classification DE resolved stays resolved by DE (sent without one), so its source stays (§50).
      ...(line.classificationSource === 'USER'
        ? { classification: line.classification }
        : { classification: '' as const, inherited: { classification: line.classification, source: line.classificationSource, account: line.account } }),
    })),
    amounts: Object.fromEntries(STATEMENT_AMOUNTS.map((name) => [name, amountText(statement[name])])) as Record<StatementAmount, string>,
    reserve: statement.reserve !== null,
    reserveSource: statement.reserve?.source ?? 'ANNUAL_STATEMENT',
    reserveLines: (statement.reserve?.lines ?? []).map((line) => ({
      position: String(line.position),
      description: line.description,
      kind: line.kind,
      opening: amountText(line.opening),
      addition: amountText(line.addition),
      withdrawal: amountText(line.withdrawal),
      closing: amountText(line.closing),
      date: line.date ?? '',
    })),
    unitShareOpening: amountText(statement.reserve?.unitShareOpening),
    unitShareClosing: amountText(statement.reserve?.unitShareClosing),
    sources: statement.sourceReferences.join('\n'),
    notes: statement.notes ?? '',
  };
}

const defined = <T extends Record<string, unknown>>(entries: T) =>
  Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== null && value !== undefined)) as { [K in keyof T]: NonNullable<T[K]> };

/**
 * The stored content as the body of a `PUT`, exactly as stored, with `supersedes` set: „Bestätigen“ with the choice
 * „ersetzt die bestätigte Abrechnung vom …“ (rule 7) writes it first, since the confirm itself takes an empty body.
 * A classification DE resolved is sent without one, so its source stays.
 */
export function replaceBodyOf(statement: WegAnnualStatementDto, supersedes: string): WegAnnualStatementInputDto {
  return {
    financialYear: statement.financialYear,
    periodFrom: statement.periodFrom,
    periodUntil: statement.periodUntil,
    ...defined({ documentDate: statement.documentDate, resolutionDate: statement.resolutionDate, dueDate: statement.dueDate }),
    supersedes,
    costLines: statement.costLines.map((line) => ({
      position: line.position,
      account: line.account,
      group: line.group,
      allocationKey: line.allocationKey,
      ...defined({ allocationTotal: line.allocationTotal, allocationShare: line.allocationShare }),
      totalAmount: line.totalAmount,
      unitShare: line.unitShare,
      ...(line.classificationSource === 'USER' ? { classification: line.classification } : {}),
    })),
    recoverableSubtotal: statement.recoverableSubtotal,
    nonRecoverableSubtotal: statement.nonRecoverableSubtotal,
    totalCosts: statement.totalCosts,
    hausgeldRequested: statement.hausgeldRequested,
    hausgeldPaid: statement.hausgeldPaid,
    settlementPeak: statement.settlementPeak,
    ...defined({ reserveRequested: statement.reserveRequested, reservePaid: statement.reservePaid, settlementResult: statement.settlementResult }),
    ...(statement.reserve === null
      ? {}
      : {
          reserve: {
            source: statement.reserve.source,
            lines: statement.reserve.lines.map((line) => ({
              position: line.position,
              description: line.description,
              kind: line.kind,
              ...defined({ opening: line.opening, addition: line.addition, withdrawal: line.withdrawal, closing: line.closing, date: line.date }),
            })),
            ...defined({ unitShareOpening: statement.reserve.unitShareOpening, unitShareClosing: statement.reserve.unitShareClosing }),
          },
        }),
    ...(statement.sourceReferences.length === 0 ? {} : { sourceReferences: [...statement.sourceReferences] }),
    ...defined({ notes: statement.notes }),
  };
}

/**
 * „Zeilen aus dem Vorjahr übernehmen“ (decided question 6): the accounts, allocation keys, groups and classifications of
 * the Vorjahr's `CONFIRMED` statement, no amounts and no quantities. Each line names its classification's source as „wie
 * im Vorjahr“ and is sent without one, so DE resolves it from that statement (P6-D8) and stores the same source.
 */
export const takeOverLines = (previous: WegAnnualStatementDto): readonly StatementLineForm[] =>
  previous.costLines.map((line) => ({
    ...emptyStatementLine(line.position),
    account: line.account,
    group: line.group,
    allocationKey: line.allocationKey,
    inherited: { classification: line.classification, source: 'PREVIOUS_STATEMENT', account: line.account },
  }));

/* ------------------------------------------------------------------ the check and the body */

export type StatementProblemCode =
  | 'MISSING'
  | 'YEAR_INVALID'
  | 'DATE_INVALID'
  | 'BEFORE_FROM'
  | 'AMOUNT_INVALID'
  | 'QUANTITY_INVALID'
  | 'POSITION_INVALID'
  | 'DUPLICATE'
  | 'TOO_LONG'
  | 'TOO_MANY'
  | 'NO_LINES';

/** A problem at a control: `financialYear`, `amounts.totalCosts`, `costLines.0.account`, `reserveLines.1.date`, … */
export interface StatementProblem {
  readonly at: string;
  readonly code: StatementProblemCode;
}

export type StatementCheck =
  { readonly ok: true; readonly body: WegAnnualStatementInputDto } | { readonly ok: false; readonly problems: readonly StatementProblem[] };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A signed amount typed in German (a credit line or a Guthaben is negative, §50); `undefined` for an empty field. */
export function signedAmountOf(text: string): Money | 'INVALID' | undefined {
  const value = text.trim();
  if (value === '') return undefined;
  const negative = /^[-\u2212]/.test(value);
  const parsed = parseAmountInput(negative ? value.slice(1).trim() : value);
  if (!parsed.ok) return 'INVALID';
  const zero = /^0+(\.0+)?$/.test(parsed.amount);
  return { amount: negative && !zero ? `-${parsed.amount}` : parsed.amount, currency: 'EUR' };
}

/** An allocation quantity typed in German („10.000“, „125,5“, „0“) → the backend's decimal; 0 is allowed (§50). */
function quantityOf(text: string): { readonly ok: true; readonly value: string } | { readonly ok: false } | undefined {
  if (text.trim() === '') return undefined;
  const part = meaPartOf(text);
  if (part.ok) return { ok: true, value: part.part };
  return part.problem === 'NOT_POSITIVE' ? { ok: true, value: '0' } : { ok: false };
}

const positionOf = (text: string): number | undefined => {
  const value = /^\d{1,4}$/.test(text.trim()) ? Number(text.trim()) : NaN;
  return value >= 1 && value <= 1000 ? value : undefined;
};

export function checkStatement(form: StatementForm): StatementCheck {
  const problems: StatementProblem[] = [];
  const at = (where: string, code: StatementProblemCode) => problems.push({ at: where, code });
  const year = /^\d{4}$/.test(form.financialYear.trim()) ? Number(form.financialYear.trim()) : NaN;
  if (!(year >= 1900 && year <= 2200)) at('financialYear', form.financialYear.trim() === '' ? 'MISSING' : 'YEAR_INVALID');
  const date = (name: 'periodFrom' | 'periodUntil' | 'documentDate' | 'resolutionDate' | 'dueDate', required: boolean) => {
    const value = form[name].trim();
    if (value === '') {
      if (required) at(name, 'MISSING');
      return undefined;
    }
    if (!DATE.test(value)) {
      at(name, 'DATE_INVALID');
      return undefined;
    }
    return value;
  };
  const periodFrom = date('periodFrom', true);
  const periodUntil = date('periodUntil', true);
  const documentDate = date('documentDate', false);
  const resolutionDate = date('resolutionDate', false);
  const dueDate = date('dueDate', false);
  if (periodFrom !== undefined && periodUntil !== undefined && periodUntil < periodFrom) at('periodUntil', 'BEFORE_FROM');

  if (form.costLines.length === 0) at('costLines', 'NO_LINES');
  if (form.costLines.length > MAX_STATEMENT_LINES) at('costLines', 'TOO_MANY');
  const seen = new Set<number>();
  const costLines = form.costLines.map((line, i) => {
    const position = positionOf(line.position);
    if (position === undefined) at(`costLines.${i}.position`, line.position.trim() === '' ? 'MISSING' : 'POSITION_INVALID');
    else if (seen.has(position)) at(`costLines.${i}.position`, 'DUPLICATE');
    else seen.add(position);
    const text = (name: 'account' | 'allocationKey', max: number) => {
      const value = line[name].trim();
      if (value === '') at(`costLines.${i}.${name}`, 'MISSING');
      else if (value.length > max) at(`costLines.${i}.${name}`, 'TOO_LONG');
      return value;
    };
    const account = text('account', 200);
    const allocationKey = text('allocationKey', 100);
    const quantity = (name: 'allocationTotal' | 'allocationShare') => {
      const value = quantityOf(line[name]);
      if (value?.ok === false) at(`costLines.${i}.${name}`, 'QUANTITY_INVALID');
      return value?.ok === true ? value.value : undefined;
    };
    const allocationTotal = quantity('allocationTotal');
    const allocationShare = quantity('allocationShare');
    const money = (name: 'totalAmount' | 'unitShare') => {
      const value = signedAmountOf(line[name]);
      if (value === undefined) at(`costLines.${i}.${name}`, 'MISSING');
      if (value === 'INVALID') at(`costLines.${i}.${name}`, 'AMOUNT_INVALID');
      return typeof value === 'object' ? value : { amount: '0', currency: 'EUR' };
    };
    const totalAmount = money('totalAmount');
    const unitShare = money('unitShare');
    return {
      position: position ?? 0,
      account,
      group: line.group,
      allocationKey,
      ...(allocationTotal === undefined ? {} : { allocationTotal }),
      ...(allocationShare === undefined ? {} : { allocationShare }),
      totalAmount,
      unitShare,
      ...(line.classification === '' ? {} : { classification: line.classification }),
    };
  });

  const amounts: Partial<Record<StatementAmount, Money>> = {};
  for (const name of STATEMENT_AMOUNTS) {
    const value = signedAmountOf(form.amounts[name]);
    if (value === 'INVALID') at(`amounts.${name}`, 'AMOUNT_INVALID');
    else if (value === undefined && !OPTIONAL_AMOUNTS.includes(name)) at(`amounts.${name}`, 'MISSING');
    else if (value !== undefined) amounts[name] = value;
  }

  const reserve = form.reserve ? reserveOf(form, at, periodFrom, periodUntil) : undefined;
  const sources = sourcesOf(form.sources);
  if (sources.length > MAX_SOURCES) at('sources', 'TOO_MANY');
  if (sources.some((source) => source.length > MAX_SOURCE)) at('sources', 'TOO_LONG');
  const notes = form.notes.trim();
  if (notes.length > MAX_WEG_NOTES) at('notes', 'TOO_LONG');
  if (problems.length > 0) return { ok: false, problems };
  const required = (name: StatementAmount) => amounts[name] ?? { amount: '0', currency: 'EUR' };
  const optional = (name: StatementAmount) => (amounts[name] === undefined ? {} : { [name]: amounts[name] });
  return {
    ok: true,
    body: {
      financialYear: year,
      periodFrom: periodFrom ?? '',
      periodUntil: periodUntil ?? '',
      ...(documentDate === undefined ? {} : { documentDate }),
      ...(resolutionDate === undefined ? {} : { resolutionDate }),
      ...(dueDate === undefined ? {} : { dueDate }),
      ...(form.supersedes === '' ? {} : { supersedes: form.supersedes }),
      costLines,
      recoverableSubtotal: required('recoverableSubtotal'),
      nonRecoverableSubtotal: required('nonRecoverableSubtotal'),
      totalCosts: required('totalCosts'),
      hausgeldRequested: required('hausgeldRequested'),
      hausgeldPaid: required('hausgeldPaid'),
      ...optional('reserveRequested'),
      ...optional('reservePaid'),
      settlementPeak: required('settlementPeak'),
      ...optional('settlementResult'),
      ...(reserve === undefined ? {} : { reserve }),
      ...(sources.length === 0 ? {} : { sourceReferences: [...sources] }),
      ...(notes === '' ? {} : { notes }),
    },
  };
}

function reserveOf(
  form: StatementForm,
  at: (where: string, code: StatementProblemCode) => void,
  periodFrom: string | undefined,
  periodUntil: string | undefined,
): NonNullable<WegAnnualStatementInputDto['reserve']> {
  if (form.reserveLines.length > MAX_RESERVE_LINES) at('reserveLines', 'TOO_MANY');
  const seen = new Set<number>();
  const money = (where: string, text: string) => {
    const value = signedAmountOf(text);
    if (value === 'INVALID') at(where, 'AMOUNT_INVALID');
    return typeof value === 'object' ? value : undefined;
  };
  const lines = form.reserveLines.map((line, i) => {
    const position = positionOf(line.position);
    if (position === undefined) at(`reserveLines.${i}.position`, line.position.trim() === '' ? 'MISSING' : 'POSITION_INVALID');
    else if (seen.has(position)) at(`reserveLines.${i}.position`, 'DUPLICATE');
    else seen.add(position);
    const description = line.description.trim();
    if (description === '') at(`reserveLines.${i}.description`, 'MISSING');
    else if (description.length > 200) at(`reserveLines.${i}.description`, 'TOO_LONG');
    const figures = Object.fromEntries(
      (['opening', 'addition', 'withdrawal', 'closing'] as const).flatMap((name) => {
        const value = money(`reserveLines.${i}.${name}`, line[name]);
        return value === undefined ? [] : [[name, value]];
      }),
    );
    const date = line.kind === 'WITHDRAWAL' ? line.date.trim() : '';
    if (date !== '' && !DATE.test(date)) at(`reserveLines.${i}.date`, 'DATE_INVALID');
    else if (date !== '' && periodFrom !== undefined && periodUntil !== undefined && (date < periodFrom || date > periodUntil)) {
      at(`reserveLines.${i}.date`, 'DATE_INVALID');
    }
    return { position: position ?? 0, description, kind: line.kind, ...figures, ...(date === '' ? {} : { date }) };
  });
  const opening = money('unitShareOpening', form.unitShareOpening);
  const closing = money('unitShareClosing', form.unitShareClosing);
  return {
    source: form.reserveSource,
    lines,
    ...(opening === undefined ? {} : { unitShareOpening: opening }),
    ...(closing === undefined ? {} : { unitShareClosing: closing }),
  };
}

export { COST_GROUPS };
