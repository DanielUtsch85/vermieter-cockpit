import type { LoanLettingEndedProposalDto } from '../api/loan-reviews';
import type { LoanAllocationSetDto } from '../api/loans';
import { EMPTY_ALLOCATION_FORM, parseShareInput, type AllocationForm } from './loan-draft';

/**
 * The cockpit for a Loan after the end of letting (api-design.md, financing amendment of 2026-12-23, VC-X-121, rules 2
 * and 3) as pure functions: how a ratio is shown, and how „Als Satz ab {Datum} vorbereiten“ fills the form. The figures
 * are the backend's; the browser only writes the ratio as a percentage and its complement `1 − r` for the prefill, both
 * exactly (integers), never as floating point (ui-guide.md §5.2). Nothing here sends anything.
 */

const FRACTION = /^([1-9]\d*)\/([1-9]\d*)$/;

function parts(ratio: string): readonly [bigint, bigint] | undefined {
  const m = FRACTION.exec(ratio);
  return m === null ? undefined : [BigInt(m[1] ?? '0'), BigInt(m[2] ?? '1')];
}

/** `1/6` → „16,67 %“: the ratio in percent to two places, half up; undefined for a value that is not a fraction. */
export function ratioPercent(ratio: string): string | undefined {
  const p = parts(ratio);
  if (p === undefined) return undefined;
  const [n, d] = p;
  const hundredths = (n * 20_000n + d) / (2n * d);
  const cents = (hundredths % 100n).toString().padStart(2, '0');
  return `${(hundredths / 100n).toString()},${cents} %`;
}

/** `1 − r` as `n/d` (not reduced: `1/6` → `5/6`); undefined when `r` is `1/1` or more, or not a fraction. */
export function complement(ratio: string): string | undefined {
  const p = parts(ratio);
  if (p === undefined) return undefined;
  const [n, d] = p;
  return n < d ? `${(d - n).toString()}/${d.toString()}` : undefined;
}

const isZero = (amount: string) => /^-?0+(\.0+)?$/.test(amount);

/** What the answer proposes: a ratio, fully repayable (rule 2: `notRepayableDebt` 0), or nothing (no number, no ratio). */
export type Proposed = { readonly kind: 'RATIO'; readonly ratio: string } | { readonly kind: 'FULLY_REPAYABLE' } | { readonly kind: 'NONE' };

export function proposed(answer: LoanLettingEndedProposalDto): Proposed {
  const p = answer.proposal;
  if (p === null) return { kind: 'NONE' };
  if (isZero(p.notRepayableDebt.amount)) return { kind: 'FULLY_REPAYABLE' };
  return p.ratio === null ? { kind: 'NONE' } : { kind: 'RATIO', ratio: p.ratio };
}

/** The last `VALID` set that begins before the end of letting: „der Satz vor dem Vermietungsende“. */
export function setBefore(sets: readonly LoanAllocationSetDto[], lettingEndedOn: string): LoanAllocationSetDto | undefined {
  return sets
    .filter((s) => s.status === 'VALID' && s.validFrom < lettingEndedOn)
    .reduce<LoanAllocationSetDto | undefined>((last, s) => (last === undefined || s.validFrom > last.validFrom ? s : last), undefined);
}

/** What the Zuordnung tab's form starts from: `validFrom` always the end of letting; the shares only when `ready`. */
export interface AllocationPrefill {
  readonly form: AllocationForm;
  /** false: the form has only `validFrom`, and the tab says „bitte den Satz von Hand aufteilen“. */
  readonly ready: boolean;
}

/** „Satz ab {Datum} erfassen“ (rule 1): the form with `validFrom` only. */
export const prefillDate = (lettingEndedOn: string): AllocationPrefill => ({ form: { ...EMPTY_ALLOCATION_FORM, validFrom: lettingEndedOn }, ready: true });

/**
 * „Als Satz ab {Datum} vorbereiten“ (rule 2; decided question 3): ratio `1/1` → the object `1/1`; `r` < 1 → the object
 * `r`, outside letting `1 − r`; fully repayable → wholly outside letting. Only when the set before the end of letting
 * names this object alone and nothing outside letting (and the shares fit the form); otherwise the date only.
 */
export function prefillFrom(answer: LoanLettingEndedProposalDto, sets: readonly LoanAllocationSetDto[]): AllocationPrefill {
  const dateOnly: AllocationPrefill = { form: { ...EMPTY_ALLOCATION_FORM, validFrom: answer.lettingEndedOn }, ready: false };
  const before = setBefore(sets, answer.lettingEndedOn);
  const alone =
    before !== undefined &&
    before.outsideLetting === null &&
    before.allocations.length === 1 &&
    before.allocations[0]?.propertyReferenceId.toLowerCase() === answer.propertyReferenceId.toLowerCase();
  if (!alone) return dateOnly;
  const what = proposed(answer);
  if (what.kind === 'FULLY_REPAYABLE') return { form: { ...dateOnly.form, mode: 'WHOLLY_OUTSIDE' }, ready: true };
  if (what.kind !== 'RATIO' || parseShareInput(what.ratio) === undefined) return dateOnly;
  const outside = complement(what.ratio);
  if (outside !== undefined && parseShareInput(outside) === undefined) return dateOnly;
  return {
    form: {
      ...dateOnly.form,
      rows: [
        { propertyReferenceId: before.allocations[0]?.propertyReferenceId ?? answer.propertyReferenceId, share: outside === undefined ? '1/1' : what.ratio },
      ],
      outsideLetting: outside ?? '',
    },
    ready: true,
  };
}
