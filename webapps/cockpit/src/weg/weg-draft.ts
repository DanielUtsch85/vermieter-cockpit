import type {
  AmendWegInputDto,
  AmendWegMembershipInputDto,
  CreateWegEconomicPlanInputDto,
  CreateWegInputDto,
  CreateWegMembershipInputDto,
  WegDto,
  WegMembershipDto,
} from '../api/wegs';
import type { DraftResult } from '../financing/loan-draft';
import { parseAmountInput } from '../transactions/split-amount';
import { meaOf, meaPartOf } from './mea';

/**
 * The forms of the area „WEG“, code PR 1 (weg.md amendment of 2026-12-24, VC-X-127 rules 2–6) as pure functions: what
 * the form itself can know is checked here; the rules against the stored WEG, its memberships and plans
 * (`OVERLAPPING_WEG_MEMBERSHIP`, `WEG_HAS_YEARS`, `PLAN_EXISTS`, …) are the backend's and come back as refusals. No
 * figure is computed: the plan's derived components and flags come from the backend (ui-guide.md §12).
 */

export const MAX_WEG_NAME = 200;
export const MAX_WEG_NOTES = 2000;
export const MAX_SOURCES = 10;
export const MAX_SOURCE = 500;
export const MAX_COST_LINES = 100;

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: string) => BUSINESS_DATE.test(value.trim());
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The sources typed one per line; empty lines dropped. */
export const sourcesOf = (text: string): readonly string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

type SourceProblem = 'SOURCES_TOO_MANY' | 'SOURCE_TOO_LONG';

function sourceProblems(text: string): SourceProblem[] {
  const sources = sourcesOf(text);
  const problems: SourceProblem[] = [];
  if (sources.length > MAX_SOURCES) problems.push('SOURCES_TOO_MANY');
  if (sources.some((source) => source.length > MAX_SOURCE)) problems.push('SOURCE_TOO_LONG');
  return problems;
}

/* ------------------------------------------------------------------ WEG anlegen und korrigieren (rules 2 and 3) */

export interface WegForm {
  readonly displayName: string;
  /** `''`: no Verwalter. */
  readonly administratorPartyId: string;
  /** `'1'`…`'12'`. */
  readonly financialYearStartMonth: string;
  readonly notes: string;
}

export const EMPTY_WEG_FORM: WegForm = { displayName: '', administratorPartyId: '', financialYearStartMonth: '1', notes: '' };

export type WegProblem = 'NAME_MISSING' | 'NAME_TOO_LONG' | 'MONTH_INVALID' | 'NOTES_TOO_LONG';

function wegProblems(form: WegForm): WegProblem[] {
  const problems: WegProblem[] = [];
  const name = form.displayName.trim();
  if (name === '') problems.push('NAME_MISSING');
  if (name.length > MAX_WEG_NAME) problems.push('NAME_TOO_LONG');
  if (monthOf(form.financialYearStartMonth) === undefined) problems.push('MONTH_INVALID');
  if (form.notes.trim().length > MAX_WEG_NOTES) problems.push('NOTES_TOO_LONG');
  return problems;
}

const monthOf = (text: string): number | undefined => {
  const month = /^\d{1,2}$/.test(text) ? Number(text) : NaN;
  return month >= 1 && month <= 12 ? month : undefined;
};

export function checkCreateWeg(form: WegForm): DraftResult<CreateWegInputDto, WegProblem> {
  const problems = wegProblems(form);
  if (problems.length > 0) return { ok: false, problems };
  const notes = form.notes.trim();
  return {
    ok: true,
    body: {
      displayName: form.displayName.trim(),
      financialYearStartMonth: monthOf(form.financialYearStartMonth) ?? 1,
      ...(form.administratorPartyId === '' ? {} : { administratorPartyId: form.administratorPartyId }),
      ...(notes === '' ? {} : { notes }),
    },
  };
}

export const wegFormOf = (weg: WegDto): WegForm => ({
  displayName: weg.displayName,
  administratorPartyId: weg.administratorPartyId ?? '',
  financialYearStartMonth: String(weg.financialYearStartMonth),
  notes: weg.notes ?? '',
});

export type WegField = 'displayName' | 'administratorPartyId' | 'financialYearStartMonth' | 'notes';

/** Only the changed fields (rule 3); a Verwalter or notes cleared are sent as `null`. */
export function checkAmendWeg(
  weg: WegDto,
  form: WegForm,
):
  | { readonly ok: true; readonly body: AmendWegInputDto; readonly changed: readonly WegField[] }
  | { readonly ok: false; readonly problems: readonly WegProblem[] } {
  const problems = wegProblems(form);
  if (problems.length > 0) return { ok: false, problems };
  const body: { -readonly [K in keyof AmendWegInputDto]: AmendWegInputDto[K] } = {};
  const changed: WegField[] = [];
  const name = form.displayName.trim();
  if (name !== weg.displayName) {
    body.displayName = name;
    changed.push('displayName');
  }
  const party = form.administratorPartyId === '' ? null : form.administratorPartyId;
  if ((party ?? '') !== (weg.administratorPartyId ?? '') && !(party !== null && weg.administratorPartyId !== null && same(party, weg.administratorPartyId))) {
    body.administratorPartyId = party;
    changed.push('administratorPartyId');
  }
  const month = monthOf(form.financialYearStartMonth) ?? weg.financialYearStartMonth;
  if (month !== weg.financialYearStartMonth) {
    body.financialYearStartMonth = month;
    changed.push('financialYearStartMonth');
  }
  const notes = form.notes.trim() === '' ? null : form.notes.trim();
  if (notes !== (weg.notes ?? null)) {
    body.notes = notes;
    changed.push('notes');
  }
  return { ok: true, body, changed };
}

/* ------------------------------------------------------------------ Mitgliedschaft hinzufügen (rule 4, question 5) */

export interface MembershipForm {
  readonly propertyReferenceId: string;
  /** „Anteil“ and „Gesamt“ in German notation (decided question 5). */
  readonly numerator: string;
  readonly denominator: string;
  readonly validFrom: string;
  readonly validUntil: string;
  /** One source per line, up to 10. */
  readonly sources: string;
  readonly notes: string;
}

export const EMPTY_MEMBERSHIP_FORM: MembershipForm = {
  propertyReferenceId: '',
  numerator: '',
  denominator: '',
  validFrom: '',
  validUntil: '',
  sources: '',
  notes: '',
};

export type MembershipProblem =
  | 'UNIT_MISSING'
  | 'NUMERATOR_MISSING'
  | 'NUMERATOR_INVALID'
  | 'NUMERATOR_NOT_POSITIVE'
  | 'DENOMINATOR_MISSING'
  | 'DENOMINATOR_INVALID'
  | 'DENOMINATOR_NOT_POSITIVE'
  | 'VALID_FROM_MISSING'
  | 'VALID_UNTIL_INVALID'
  | 'VALID_UNTIL_BEFORE_FROM'
  | SourceProblem
  | 'NOTES_TOO_LONG';

const PART_PROBLEM = {
  numerator: { EMPTY: 'NUMERATOR_MISSING', INVALID: 'NUMERATOR_INVALID', NOT_POSITIVE: 'NUMERATOR_NOT_POSITIVE' },
  denominator: { EMPTY: 'DENOMINATOR_MISSING', INVALID: 'DENOMINATOR_INVALID', NOT_POSITIVE: 'DENOMINATOR_NOT_POSITIVE' },
} as const;

export function checkCreateMembership(form: MembershipForm): DraftResult<CreateWegMembershipInputDto, MembershipProblem> {
  const problems: MembershipProblem[] = [];
  if (form.propertyReferenceId === '') problems.push('UNIT_MISSING');
  const numerator = meaPartOf(form.numerator);
  if (!numerator.ok) problems.push(PART_PROBLEM.numerator[numerator.problem]);
  const denominator = meaPartOf(form.denominator);
  if (!denominator.ok) problems.push(PART_PROBLEM.denominator[denominator.problem]);
  const validFrom = form.validFrom.trim();
  const validUntil = form.validUntil.trim();
  if (!isDate(validFrom)) problems.push('VALID_FROM_MISSING');
  if (validUntil !== '' && !isDate(validUntil)) problems.push('VALID_UNTIL_INVALID');
  if (isDate(validFrom) && isDate(validUntil) && validUntil < validFrom) problems.push('VALID_UNTIL_BEFORE_FROM');
  problems.push(...sourceProblems(form.sources));
  if (form.notes.trim().length > MAX_WEG_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0 || !numerator.ok || !denominator.ok) return { ok: false, problems };
  const sources = sourcesOf(form.sources);
  const notes = form.notes.trim();
  return {
    ok: true,
    body: {
      propertyReferenceId: form.propertyReferenceId,
      miteigentumsanteil: meaOf(numerator.part, denominator.part),
      validFrom,
      ...(validUntil === '' ? {} : { validUntil }),
      ...(sources.length === 0 ? {} : { sourceReferences: [...sources] }),
      ...(notes === '' ? {} : { notes }),
    },
  };
}

/* ------------------------------------------------------------------ Korrigieren und beenden (rule 4) */

export interface MembershipAmendForm {
  readonly sources: string;
  readonly notes: string;
}

export const membershipAmendFormOf = (membership: WegMembershipDto): MembershipAmendForm => ({
  sources: membership.sourceReferences.join('\n'),
  notes: membership.notes ?? '',
});

export type MembershipAmendField = 'sourceReferences' | 'notes';
export type MembershipAmendProblem = SourceProblem | 'NOTES_TOO_LONG';

export function checkAmendMembership(
  membership: WegMembershipDto,
  form: MembershipAmendForm,
):
  | { readonly ok: true; readonly body: AmendWegMembershipInputDto; readonly changed: readonly MembershipAmendField[] }
  | { readonly ok: false; readonly problems: readonly MembershipAmendProblem[] } {
  const problems: MembershipAmendProblem[] = [...sourceProblems(form.sources)];
  if (form.notes.trim().length > MAX_WEG_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0) return { ok: false, problems };
  const body: { -readonly [K in keyof AmendWegMembershipInputDto]: AmendWegMembershipInputDto[K] } = {};
  const changed: MembershipAmendField[] = [];
  const sources = sourcesOf(form.sources);
  if (sources.join('\n') !== membership.sourceReferences.join('\n')) {
    body.sourceReferences = [...sources];
    changed.push('sourceReferences');
  }
  const notes = form.notes.trim() === '' ? null : form.notes.trim();
  if (notes !== (membership.notes ?? null)) {
    body.notes = notes;
    changed.push('notes');
  }
  return { ok: true, body, changed };
}

export type EndProblem = 'VALID_UNTIL_MISSING';

export function checkEndMembership(validUntil: string): DraftResult<{ readonly validUntil: string }, EndProblem> {
  return isDate(validUntil) ? { ok: true, body: { validUntil: validUntil.trim() } } : { ok: false, problems: ['VALID_UNTIL_MISSING'] };
}

/** A command changed the entry when its version moved; the same version is the `200` no-op („Bereits so erfasst.“). */
export const versionMoved = (before: { readonly version: number }, after: { readonly version: number }): boolean => after.version !== before.version;

/* ------------------------------------------------------------------ Wirtschaftsplan erfassen (rule 6) */

export const COST_GROUPS = ['RECOVERABLE', 'NON_RECOVERABLE'] as const;
export type CostGroup = (typeof COST_GROUPS)[number];

export interface CostLineForm {
  readonly position: string;
  readonly description: string;
  readonly allocationKey: string;
  readonly totalAmount: string;
  readonly unitShare: string;
  readonly group: CostGroup;
}

export const emptyCostLine = (position: number): CostLineForm => ({
  position: String(position),
  description: '',
  allocationKey: '',
  totalAmount: '',
  unitShare: '',
  group: 'RECOVERABLE',
});

export interface PlanForm {
  readonly financialYear: string;
  readonly effectiveFrom: string;
  readonly resolutionDate: string;
  readonly advanceDueDay: string;
  readonly monthlyHausgeld: string;
  readonly monthlyReserveContribution: string;
  readonly recoverableCosts: string;
  readonly nonRecoverableCosts: string;
  readonly income: string;
  readonly annualReserveContribution: string;
  readonly costLines: readonly CostLineForm[];
  readonly sources: string;
  readonly notes: string;
}

export const emptyPlanForm = (financialYear: string): PlanForm => ({
  financialYear,
  effectiveFrom: '',
  resolutionDate: '',
  advanceDueDay: '',
  monthlyHausgeld: '',
  monthlyReserveContribution: '',
  recoverableCosts: '',
  nonRecoverableCosts: '',
  income: '',
  annualReserveContribution: '',
  costLines: [],
  sources: '',
  notes: '',
});

/** The amounts of the plan; the first four are required, the last two optional. */
export const PLAN_AMOUNTS = [
  'monthlyHausgeld',
  'monthlyReserveContribution',
  'recoverableCosts',
  'nonRecoverableCosts',
  'income',
  'annualReserveContribution',
] as const;
export type PlanAmount = (typeof PLAN_AMOUNTS)[number];
const OPTIONAL_AMOUNTS: readonly PlanAmount[] = ['income', 'annualReserveContribution'];

export type PlanProblem =
  | 'YEAR_INVALID'
  | 'EFFECTIVE_FROM_MISSING'
  | 'RESOLUTION_DATE_INVALID'
  | 'DUE_DAY_INVALID'
  | `${PlanAmount}_MISSING`
  | `${PlanAmount}_INVALID`
  | 'NOTHING_MONTHLY'
  | 'LINES_TOO_MANY'
  | SourceProblem
  | 'NOTES_TOO_LONG';

export type CostLineField = 'position' | 'description' | 'allocationKey' | 'totalAmount' | 'unitShare';
/** A problem of one cost line: its index in the form and the field. */
export interface CostLineProblem {
  readonly index: number;
  readonly field: CostLineField;
  readonly problem: 'MISSING' | 'INVALID' | 'TOO_LONG' | 'DUPLICATE';
}

type Money = { readonly amount: string; readonly currency: 'EUR' };

/** An amount typed in German; `undefined` for an empty field, `'INVALID'` for anything that is no amount ≥ 0. */
function amountOf(text: string): Money | 'INVALID' | undefined {
  if (text.trim() === '') return undefined;
  const parsed = parseAmountInput(text);
  return parsed.ok ? { amount: parsed.amount, currency: 'EUR' } : 'INVALID';
}

const isZero = (money: Money) => /^0+(\.0+)?$/.test(money.amount);

function linesOf(lines: readonly CostLineForm[]): {
  readonly problems: CostLineProblem[];
  readonly body: NonNullable<CreateWegEconomicPlanInputDto['costLines']>;
} {
  const problems: CostLineProblem[] = [];
  const body: { position: number; description: string; allocationKey: string; totalAmount: Money; unitShare: Money; group: CostGroup }[] = [];
  const positions = new Map<number, number>();
  lines.forEach((line, index) => {
    const position = /^\d{1,4}$/.test(line.position.trim()) ? Number(line.position.trim()) : NaN;
    if (!(position >= 1 && position <= 1000)) problems.push({ index, field: 'position', problem: line.position.trim() === '' ? 'MISSING' : 'INVALID' });
    else if (positions.has(position)) problems.push({ index, field: 'position', problem: 'DUPLICATE' });
    else positions.set(position, index);
    const description = line.description.trim();
    if (description === '') problems.push({ index, field: 'description', problem: 'MISSING' });
    else if (description.length > 200) problems.push({ index, field: 'description', problem: 'TOO_LONG' });
    const key = line.allocationKey.trim();
    if (key === '') problems.push({ index, field: 'allocationKey', problem: 'MISSING' });
    else if (key.length > 100) problems.push({ index, field: 'allocationKey', problem: 'TOO_LONG' });
    const total = amountOf(line.totalAmount);
    if (total === undefined || total === 'INVALID') problems.push({ index, field: 'totalAmount', problem: total === undefined ? 'MISSING' : 'INVALID' });
    const share = amountOf(line.unitShare);
    if (share === undefined || share === 'INVALID') problems.push({ index, field: 'unitShare', problem: share === undefined ? 'MISSING' : 'INVALID' });
    if (typeof total === 'object' && typeof share === 'object') {
      body.push({ position, description, allocationKey: key, totalAmount: total, unitShare: share, group: line.group });
    }
  });
  return { problems, body };
}

export type PlanCheck =
  | { readonly ok: true; readonly body: CreateWegEconomicPlanInputDto }
  | { readonly ok: false; readonly problems: readonly PlanProblem[]; readonly lineProblems: readonly CostLineProblem[] };

export function checkCreatePlan(form: PlanForm): PlanCheck {
  const problems: PlanProblem[] = [];
  const year = /^\d{4}$/.test(form.financialYear.trim()) ? Number(form.financialYear.trim()) : NaN;
  if (!(year >= 1900 && year <= 2200)) problems.push('YEAR_INVALID');
  if (!isDate(form.effectiveFrom)) problems.push('EFFECTIVE_FROM_MISSING');
  if (form.resolutionDate.trim() !== '' && !isDate(form.resolutionDate)) problems.push('RESOLUTION_DATE_INVALID');
  const dueText = form.advanceDueDay.trim();
  const due = /^\d{1,2}$/.test(dueText) ? Number(dueText) : NaN;
  if (dueText !== '' && !(due >= 1 && due <= 31)) problems.push('DUE_DAY_INVALID');
  const amounts: Partial<Record<PlanAmount, Money>> = {};
  for (const name of PLAN_AMOUNTS) {
    const value = amountOf(form[name]);
    if (value === 'INVALID') problems.push(`${name}_INVALID`);
    else if (value === undefined && !OPTIONAL_AMOUNTS.includes(name)) problems.push(`${name}_MISSING`);
    else if (value !== undefined) amounts[name] = value;
  }
  // §49.5: a plan with neither Hausgeld nor Rücklage is refused (`NOT_POSITIVE`); said before sending.
  const { monthlyHausgeld, monthlyReserveContribution, recoverableCosts, nonRecoverableCosts } = amounts;
  if (monthlyHausgeld !== undefined && monthlyReserveContribution !== undefined && isZero(monthlyHausgeld) && isZero(monthlyReserveContribution)) {
    problems.push('NOTHING_MONTHLY');
  }
  if (form.costLines.length > MAX_COST_LINES) problems.push('LINES_TOO_MANY');
  const lines = linesOf(form.costLines);
  problems.push(...sourceProblems(form.sources));
  if (form.notes.trim().length > MAX_WEG_NOTES) problems.push('NOTES_TOO_LONG');
  if (
    problems.length > 0 ||
    lines.problems.length > 0 ||
    monthlyHausgeld === undefined ||
    monthlyReserveContribution === undefined ||
    recoverableCosts === undefined ||
    nonRecoverableCosts === undefined
  ) {
    return { ok: false, problems, lineProblems: lines.problems };
  }
  const sources = sourcesOf(form.sources);
  const notes = form.notes.trim();
  return {
    ok: true,
    body: {
      financialYear: year,
      effectiveFrom: form.effectiveFrom.trim(),
      ...(form.resolutionDate.trim() === '' ? {} : { resolutionDate: form.resolutionDate.trim() }),
      ...(dueText === '' ? {} : { advanceDueDay: due }),
      monthlyHausgeld,
      monthlyReserveContribution,
      recoverableCosts,
      nonRecoverableCosts,
      ...(amounts.income === undefined ? {} : { income: amounts.income }),
      ...(amounts.annualReserveContribution === undefined ? {} : { annualReserveContribution: amounts.annualReserveContribution }),
      ...(lines.body.length === 0 ? {} : { costLines: lines.body }),
      ...(sources.length === 0 ? {} : { sourceReferences: [...sources] }),
      ...(notes === '' ? {} : { notes }),
    },
  };
}
