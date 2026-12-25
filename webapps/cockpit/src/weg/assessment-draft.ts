import type {
  AmendWegSpecialAssessmentInputDto,
  CreateWegSpecialAssessmentInputDto,
  WegAssessmentUsesInputDto,
  WegSpecialAssessmentDto,
} from '../api/weg-statements';
import { parseAmountInput } from '../transactions/split-amount';
import { amountText } from './statement-draft';
import { MAX_SOURCE, MAX_SOURCES, MAX_WEG_NOTES, sourcesOf } from './weg-draft';

/**
 * „Sonderumlage erfassen“, „Korrigieren“ and „Verwendungen erfassen“ (weg.md amendment of 2026-12-24, VC-X-127 rule 9;
 * §51A) as pure functions. Whether the instalments sum to the unit's share and fall due in order is the backend's check
 * (`INSTALMENTS_DO_NOT_SUM`, `DUE_DATES_NOT_INCREASING` at `instalments`): the cockpit computes no figure (ui-guide.md
 * §12); `paid`, `outstanding`, `covered`, `overdue` and the status come from the backend.
 */

export const ASSESSMENT_PURPOSES = ['MAINTENANCE', 'MODERNISATION', 'LIQUIDITY', 'OTHER'] as const;
export type AssessmentPurpose = (typeof ASSESSMENT_PURPOSES)[number];
export const MAX_INSTALMENTS = 24;
export const MAX_USES = 50;

export interface InstalmentForm {
  readonly position: string;
  readonly dueDate: string;
  readonly amount: string;
}

export interface AssessmentForm {
  readonly resolutionDate: string;
  readonly description: string;
  readonly purpose: AssessmentPurpose;
  readonly totalAmount: string;
  readonly unitShare: string;
  readonly instalments: readonly InstalmentForm[];
  readonly sources: string;
  readonly notes: string;
}

export const emptyInstalment = (position: number): InstalmentForm => ({ position: String(position), dueDate: '', amount: '' });

export const EMPTY_ASSESSMENT_FORM: AssessmentForm = {
  resolutionDate: '',
  description: '',
  purpose: 'MAINTENANCE',
  totalAmount: '',
  unitShare: '',
  instalments: [emptyInstalment(1)],
  sources: '',
  notes: '',
};

export const assessmentFormOf = (a: WegSpecialAssessmentDto): AssessmentForm => ({
  resolutionDate: a.resolutionDate,
  description: a.description,
  purpose: ASSESSMENT_PURPOSES.find((p) => p === a.purpose) ?? 'OTHER',
  totalAmount: amountText(a.totalAmount),
  unitShare: amountText(a.unitShare),
  instalments: a.instalments.map((i) => ({ position: String(i.position), dueDate: i.dueDate, amount: amountText(i.amount) })),
  sources: a.sourceReferences.join('\n'),
  notes: a.notes ?? '',
});

export type AssessmentProblemCode = 'MISSING' | 'DATE_INVALID' | 'AMOUNT_INVALID' | 'NOT_POSITIVE' | 'POSITION_INVALID' | 'DUPLICATE' | 'TOO_LONG' | 'TOO_MANY';

/** A problem at a control: `description`, `unitShare`, `instalments.0.amount`, `uses.1.date`, … */
export interface AssessmentProblem {
  readonly at: string;
  readonly code: AssessmentProblemCode;
}

type Money = { readonly amount: string; readonly currency: 'EUR' };
type Check<B> = { readonly ok: true; readonly body: B } | { readonly ok: false; readonly problems: readonly AssessmentProblem[] };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isZero = (amount: string) => /^0+(\.0+)?$/.test(amount);

function collector() {
  const problems: AssessmentProblem[] = [];
  const at = (where: string, code: AssessmentProblemCode) => problems.push({ at: where, code });
  /** An amount ≥ 0 (`positive`: > 0) typed in German; undefined when empty or wrong (the problem is noted). */
  const money = (where: string, text: string, required: boolean, positive: boolean): Money | undefined => {
    if (text.trim() === '') {
      if (required) at(where, 'MISSING');
      return undefined;
    }
    const parsed = parseAmountInput(text);
    if (!parsed.ok) {
      at(where, 'AMOUNT_INVALID');
      return undefined;
    }
    if (positive && isZero(parsed.amount)) {
      at(where, 'NOT_POSITIVE');
      return undefined;
    }
    return { amount: parsed.amount, currency: 'EUR' };
  };
  const date = (where: string, text: string): string => {
    const value = text.trim();
    if (value === '') at(where, 'MISSING');
    else if (!DATE.test(value)) at(where, 'DATE_INVALID');
    return value;
  };
  const positions = (prefix: string) => {
    const seen = new Set<number>();
    return (index: number, text: string): number => {
      const value = /^\d{1,4}$/.test(text.trim()) ? Number(text.trim()) : NaN;
      if (!(value >= 1 && value <= 1000)) at(`${prefix}.${index}.position`, text.trim() === '' ? 'MISSING' : 'POSITION_INVALID');
      else if (seen.has(value)) at(`${prefix}.${index}.position`, 'DUPLICATE');
      else seen.add(value);
      return Number.isNaN(value) ? 0 : value;
    };
  };
  const text = (where: string, value: string, max: number) => {
    const trimmed = value.trim();
    if (trimmed === '') at(where, 'MISSING');
    else if (trimmed.length > max) at(where, 'TOO_LONG');
    return trimmed;
  };
  return { problems, at, money, date, positions, text };
}

function contentOf(form: AssessmentForm, c: ReturnType<typeof collector>) {
  const description = c.text('description', form.description, 200);
  const totalAmount = c.money('totalAmount', form.totalAmount, false, false);
  const unitShare = c.money('unitShare', form.unitShare, true, true);
  if (form.instalments.length === 0) c.at('instalments', 'MISSING');
  if (form.instalments.length > MAX_INSTALMENTS) c.at('instalments', 'TOO_MANY');
  const position = c.positions('instalments');
  const instalments = form.instalments.map((i, index) => ({
    position: position(index, i.position),
    dueDate: c.date(`instalments.${index}.dueDate`, i.dueDate),
    amount: c.money(`instalments.${index}.amount`, i.amount, true, true) ?? { amount: '0', currency: 'EUR' as const },
  }));
  const sources = sourcesOf(form.sources);
  if (sources.length > MAX_SOURCES) c.at('sources', 'TOO_MANY');
  if (sources.some((s) => s.length > MAX_SOURCE)) c.at('sources', 'TOO_LONG');
  const notes = form.notes.trim();
  if (notes.length > MAX_WEG_NOTES) c.at('notes', 'TOO_LONG');
  return {
    description,
    purpose: form.purpose,
    ...(totalAmount === undefined ? {} : { totalAmount }),
    unitShare: unitShare ?? { amount: '0', currency: 'EUR' as const },
    instalments,
    ...(sources.length === 0 ? {} : { sourceReferences: [...sources] }),
    ...(notes === '' ? {} : { notes }),
  };
}

export function checkCreateAssessment(form: AssessmentForm): Check<CreateWegSpecialAssessmentInputDto> {
  const c = collector();
  const resolutionDate = c.date('resolutionDate', form.resolutionDate);
  const content = contentOf(form, c);
  return c.problems.length > 0 ? { ok: false, problems: c.problems } : { ok: true, body: { ...content, resolutionDate } };
}

/** „Korrigieren“: the whole content but `resolutionDate` (read-only with the Wohnung, rule 9). */
export function checkAmendAssessment(form: AssessmentForm): Check<AmendWegSpecialAssessmentInputDto> {
  const c = collector();
  const content = contentOf(form, c);
  return c.problems.length > 0 ? { ok: false, problems: c.problems } : { ok: true, body: content };
}

export interface UseForm {
  readonly position: string;
  readonly date: string;
  readonly description: string;
  readonly unitShare: string;
}

export const emptyUse = (position: number): UseForm => ({ position: String(position), date: '', description: '', unitShare: '' });

export const usesFormOf = (a: WegSpecialAssessmentDto): readonly UseForm[] =>
  a.uses.map((u) => ({ position: String(u.position), date: u.date, description: u.description, unitShare: amountText(u.unitShare) }));

/** „Verwendungen erfassen“: the whole list (`PUT …/uses`), up to 50; an empty list removes every use. */
export function checkUses(uses: readonly UseForm[]): Check<WegAssessmentUsesInputDto> {
  const c = collector();
  if (uses.length > MAX_USES) c.at('uses', 'TOO_MANY');
  const position = c.positions('uses');
  const body = uses.map((u, index) => ({
    position: position(index, u.position),
    date: c.date(`uses.${index}.date`, u.date),
    description: c.text(`uses.${index}.description`, u.description, 200),
    unitShare: c.money(`uses.${index}.unitShare`, u.unitShare, true, true) ?? { amount: '0', currency: 'EUR' as const },
  }));
  return c.problems.length > 0 ? { ok: false, problems: c.problems } : { ok: true, body: { uses: body } };
}
