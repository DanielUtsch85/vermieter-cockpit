import type { RuleRegistry } from '../../shared/index.js';
import type { UsefulLifeAmendment } from './asset.js';
import { sameValues, valuesJson, type ReleasedValues } from './release-values.js';
import { scheduleWorks } from './schedule.js';
import type { ScheduleInput } from './schedule-model.js';

/**
 * §59I "Amendment: the release confirms the three values" (VC-X-111, rule 3, edge cases 4, 7 and 8): the amend's
 * `confirmedRelease` compared with the values DE computes for the asset as the amend leaves it, in the amend's own
 * transaction. Equal, per part and to the cent: the values to store with each entry. Different: `422
 * RELEASE_VALUES_DIFFER`, nothing written. On an entry without a release block (`FROM_START`, or no late entry) or one
 * whose resulting review state is not `ADVISOR_CONFIRMED`: `400 FIELD_NOT_ALLOWED`.
 */
export type ReleaseCheck =
  | { readonly kind: 'RELEASED'; readonly values: ReadonlyMap<string, ReleasedValues> }
  | { readonly kind: 'CONFIRMED_RELEASE_NOT_ALLOWED'; readonly index: number }
  | {
      readonly kind: 'RELEASE_VALUES_DIFFER';
      readonly index: number;
      readonly acquisitionId: string;
      readonly computed: ReturnType<typeof valuesJson>;
      readonly sent: {
        readonly switchMonth: string;
        readonly lastMonth: string;
        readonly residualValues: readonly { readonly partKey: string; readonly amount: { readonly amount: string; readonly currency: string } }[];
      };
    };

/** The check the application passes to the repository (it holds the rule registry, the store the transaction). */
export type ReleaseVerifier = (input: Omit<ScheduleInput, 'today' | 'from' | 'to' | 'ownerPartyId'>, named: readonly UsefulLifeAmendment[]) => ReleaseCheck;

/** Whether an amend names any `confirmedRelease` (only then the schedule is read in the amend). */
export const namesConfirmedRelease = (named: readonly UsefulLifeAmendment[] | undefined) => (named ?? []).some((e) => e.confirmedRelease !== undefined);

/**
 * `input.asset` is the asset as the amend leaves it (its planned facts), so a changed Stichtag, first open year or
 * completion year is judged as it will be stored.
 */
export function checkConfirmedReleases(
  input: Omit<ScheduleInput, 'today' | 'from' | 'to' | 'ownerPartyId'>,
  named: readonly UsefulLifeAmendment[],
  registry: RuleRegistry,
): ReleaseCheck {
  // Edge case 7 first: the resulting review state needs no computation.
  for (const [index, e] of named.entries()) {
    if (e.confirmedRelease === undefined) continue;
    const resulting = input.asset.shorterUsefulLives.find((x) => x.acquisitionId === e.acquisitionId);
    if (resulting?.reviewState !== 'ADVISOR_CONFIRMED') return { kind: 'CONFIRMED_RELEASE_NOT_ALLOWED', index };
  }
  const { works } = scheduleWorks(input, registry);
  const values = new Map<string, ReleasedValues>();
  for (const [index, e] of named.entries()) {
    const sent = e.confirmedRelease;
    if (sent === undefined) continue;
    const block = works.find((w) => w.acquisition.id === e.acquisitionId)?.release ?? null;
    if (block === null) return { kind: 'CONFIRMED_RELEASE_NOT_ALLOWED', index };
    // Edge case 4: without `S` (the first open year missing) nothing can be confirmed; `computed.switchMonth` is `null`.
    if (block.switchMonth === null || block.residualValues === null || !sameValues(sent, block)) {
      return {
        kind: 'RELEASE_VALUES_DIFFER',
        index,
        acquisitionId: e.acquisitionId,
        computed: valuesJson(block),
        sent: {
          switchMonth: sent.switchMonth,
          lastMonth: sent.lastMonth,
          residualValues: sent.residualValues.map((r) => ({ partKey: r.partKey, amount: r.amount.toJSON() })),
        },
      };
    }
    // VC-X-154 rule 4: stored together with the forecast for the switch year the release confirmed (rule 3).
    values.set(e.acquisitionId, {
      switchMonth: block.switchMonth,
      lastMonth: block.lastMonth,
      residualValues: block.residualValues,
      switchYearForecast: sent.switchYearForecast,
    });
  }
  return { kind: 'RELEASED', values };
}
