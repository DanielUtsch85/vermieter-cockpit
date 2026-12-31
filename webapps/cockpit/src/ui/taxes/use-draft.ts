import type { CreateUseStatementInputDto, UseStatementDto } from '../../api/use-statements';
import { decimalToInput, parseAmountInput } from '../../transactions/split-amount';
import { PROBLEMS } from './use-labels';

/**
 * The draft of „Nutzung angeben“ (taxation.md §58ZA, VC-X-134 code PR 2, the form items 2–5; ui-guide.md §6.13 T54) and
 * the body it sends. The browser checks only the shape the schema refuses with `400`; order, overlap and the year are the
 * backend's `422`, shown at the period it names (decided question 6). The inputs of `REDUCED_RENT` are sent only on that
 * use (never `null`s for hidden fields, never stale values). Rents are parsed exactly (`parseAmountInput`, no `Number`).
 * Nothing here computes a ratio, a tier or a share.
 */

export const REDUCED_RENT = 'REDUCED_RENT';
export const MAX_PERIODS = 12;
const MAX_EVIDENCE = 10;
const MAX_EVIDENCE_LENGTH = 500;
/** No choice made (the use, the basis) or „keine Angabe“ (the forecast). */
export const NONE = '';

export interface PeriodDraft {
  readonly from: string;
  readonly until: string;
  readonly use: string;
  readonly agreedRent: string;
  readonly agreedRentEvidence: string;
  readonly localRent: string;
  readonly localRentBasis: string;
  readonly localRentEvidence: string;
  readonly forecast: string;
  readonly forecastEvidence: string;
}

export interface UseDraft {
  readonly periods: readonly PeriodDraft[];
  readonly notes: string;
}

export const emptyPeriod = (from = '', until = ''): PeriodDraft => ({
  from,
  until,
  use: NONE,
  agreedRent: '',
  agreedRentEvidence: '',
  localRent: '',
  localRentBasis: NONE,
  localRentEvidence: '',
  forecast: NONE,
  forecastEvidence: '',
});

/** Prefilled (decided question 5): one period per run of `use.uncovered` as sent, the use not chosen; with no run, one empty period. */
export function draftOfUncovered(uncovered: readonly { readonly from: string; readonly until: string }[]): UseDraft {
  return { periods: uncovered.length === 0 ? [emptyPeriod()] : uncovered.map((run) => emptyPeriod(run.from, run.until)), notes: '' };
}

const lines = (texts: readonly string[] | null) => (texts ?? []).join('\n');
const amountInput = (money: { readonly amount: string } | null) => (money === null ? '' : (decimalToInput(money.amount) ?? money.amount));

/** „Neu angeben“ after a void: the voided statement's periods and inputs as a draft (nothing is sent until „Ja, …“). */
export function draftOfStatement(statement: UseStatementDto): UseDraft {
  return {
    periods: statement.periods.map((p) => ({
      from: p.from,
      until: p.until,
      use: p.use,
      agreedRent: amountInput(p.agreedRent),
      agreedRentEvidence: lines(p.agreedRentEvidence),
      localRent: amountInput(p.localRent),
      localRentBasis: p.localRentBasis ?? NONE,
      localRentEvidence: lines(p.localRentEvidence),
      forecast: p.forecast ?? NONE,
      forecastEvidence: lines(p.forecastEvidence),
    })),
    notes: statement.notes ?? '',
  };
}

/** An evidence field's lines: trimmed, the empty ones left out. */
export const evidenceLines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The controls of a period a problem or a refusal is bound to. */
export type PeriodControl = keyof PeriodDraft;

export interface DraftCheck {
  readonly body?: CreateUseStatementInputDto;
  /** Every problem of the form, in the order of the periods, then those of the whole form. */
  readonly problems: readonly string[];
  /** Per period (by its position): the controls with a problem. */
  readonly invalid: ReadonlyMap<number, ReadonlySet<PeriodControl>>;
}

type Period = CreateUseStatementInputDto['periods'][number];

/** The body of `POST …/use-statements` from the draft, or the problems that keep „Weiter“ from opening the Rückfrage. */
export function checkUseDraft(year: number, draft: UseDraft): DraftCheck {
  const problems: string[] = [];
  const invalid = new Map<number, Set<PeriodControl>>();
  const mark = (index: number, ...controls: PeriodControl[]) => {
    const set = invalid.get(index) ?? new Set<PeriodControl>();
    for (const control of controls) set.add(control);
    invalid.set(index, set);
  };
  let evidenceTooLarge = false;
  const evidence = (index: number, control: PeriodControl, text: string): string[] => {
    const found = evidenceLines(text);
    if (found.length > MAX_EVIDENCE || found.some((line) => line.length > MAX_EVIDENCE_LENGTH)) {
      evidenceTooLarge = true;
      mark(index, control);
    }
    return found;
  };
  const periods: Period[] = [];
  draft.periods.forEach((p, index) => {
    const n = index + 1;
    if (p.use === NONE) {
      problems.push(PROBLEMS.use(n));
      mark(index, 'use');
    }
    if (!BUSINESS_DATE.test(p.from) || !BUSINESS_DATE.test(p.until)) {
      problems.push(PROBLEMS.dates(n));
      mark(index, ...(BUSINESS_DATE.test(p.from) ? [] : (['from'] as const)), ...(BUSINESS_DATE.test(p.until) ? [] : (['until'] as const)));
    }
    if (p.use !== REDUCED_RENT) {
      periods.push({ from: p.from, until: p.until, use: p.use as Period['use'] });
      return;
    }
    const agreed = parseAmountInput(p.agreedRent);
    const local = parseAmountInput(p.localRent);
    if (!agreed.ok || !local.ok) {
      problems.push(PROBLEMS.amount(n));
      mark(index, ...(agreed.ok ? [] : (['agreedRent'] as const)), ...(local.ok ? [] : (['localRent'] as const)));
    }
    if (p.localRentBasis === NONE) {
      problems.push(PROBLEMS.basis(n));
      mark(index, 'localRentBasis');
    }
    const agreedEvidence = evidence(index, 'agreedRentEvidence', p.agreedRentEvidence);
    const localEvidence = evidence(index, 'localRentEvidence', p.localRentEvidence);
    if (agreedEvidence.length === 0 || localEvidence.length === 0) {
      problems.push(PROBLEMS.evidence(n));
      mark(
        index,
        ...(agreedEvidence.length === 0 ? (['agreedRentEvidence'] as const) : []),
        ...(localEvidence.length === 0 ? (['localRentEvidence'] as const) : []),
      );
    }
    const forecast = p.forecast === NONE ? undefined : p.forecast;
    const forecastEvidence = forecast === undefined ? [] : evidence(index, 'forecastEvidence', p.forecastEvidence);
    if (forecast !== undefined && forecastEvidence.length === 0) {
      problems.push(PROBLEMS.forecastEvidence(n));
      mark(index, 'forecastEvidence');
    }
    periods.push({
      from: p.from,
      until: p.until,
      use: REDUCED_RENT,
      agreedRent: { amount: agreed.ok ? agreed.amount : '', currency: 'EUR' },
      agreedRentEvidence: agreedEvidence,
      localRent: { amount: local.ok ? local.amount : '', currency: 'EUR' },
      localRentBasis: p.localRentBasis as NonNullable<Period['localRentBasis']>,
      localRentEvidence: localEvidence,
      ...(forecast === undefined ? {} : { forecast: forecast as NonNullable<Period['forecast']>, forecastEvidence }),
    });
  });
  if (evidenceTooLarge) problems.push(PROBLEMS.evidenceSize);
  if (draft.periods.length > MAX_PERIODS) problems.push(PROBLEMS.periods);
  if (problems.length > 0) return { problems, invalid };
  const notes = draft.notes.trim();
  return { body: { year, periods, ...(notes === '' ? {} : { notes }) }, problems, invalid };
}
