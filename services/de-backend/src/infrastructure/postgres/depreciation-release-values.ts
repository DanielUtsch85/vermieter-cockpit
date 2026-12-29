import type { Transaction } from 'kysely';
import {
  namesConfirmedRelease,
  planAssetAmend,
  type AssetAmendment,
  type DepreciationAsset,
  type ReleaseCheck,
  type ReleaseVerifier,
  type ShorterUsefulLife,
} from '../../domains/depreciation/index.js';
import { businessDayOf } from '../../domains/ledger/index.js';
import type { CapitalizedSourcesReader } from './capitalized-items.js';
import { readScheduleIn } from './depreciation-schedule-source.js';
import { type EveryColumn } from './every-column.js';
import type { Database, DepreciationAssetUsefulLifeReleaseValueTable } from './schema.js';

/**
 * §59I "Amendment: the release confirms the three values" (VC-X-111, migration 0084): the amend's comparison of a
 * `confirmedRelease` in its own transaction, and the per-part rows of the values a release stored.
 */

/** A value row leaves no column to the database: every one is written (`EveryColumn`, #629, VC-X-145). */
type ValueLeftToTheDatabase = never;

/**
 * With a `confirmedRelease` in the body: the schedule's inputs read in the amend's transaction (under the asset's lock),
 * the asset as the amend leaves it, and the application's check (rule 3). `undefined` when no entry sends one.
 */
export async function releaseCheckOf(
  trx: Transaction<Database>,
  capitalizedSources: CapitalizedSourcesReader | undefined,
  now: () => Date,
  current: DepreciationAsset,
  amendment: AssetAmendment,
  releases: ReleaseVerifier | undefined,
): Promise<ReleaseCheck | undefined> {
  const named = amendment.shorterUsefulLives ?? [];
  if (!namesConfirmedRelease(named)) return undefined;
  // A value nobody compared is never stored: without the check a confirmed release cannot be taken.
  if (releases === undefined) throw new Error('A confirmedRelease needs the release check (§59I amendment, VC-X-111)');
  // The purchase components' release blocks do not read the capitalised items; without the reader none are read.
  const read = await readScheduleIn(trx, capitalizedSources ?? (() => Promise.resolve([])), businessDayOf(now()), current.id, current.mreRealmId, null);
  if (read === undefined) throw new Error(`DepreciationAsset ${current.id} vanished`);
  const planned = planAssetAmend(current, amendment).next;
  return releases(
    {
      asset: { ...current, ...planned },
      acquisitions: read.acquisitions,
      ownerships: read.ownerships,
      capitalizedItems: read.capitalizedItems,
      links: read.links,
    },
    named,
  );
}

/** The released values' months as the entry's columns (both or neither), with the forecast of VC-X-154 (0095). */
export const releasedColumns = (entry: ShorterUsefulLife) => ({
  released_switch_month: entry.releasedValues?.switchMonth ?? null,
  released_last_month: entry.releasedValues?.lastMonth ?? null,
  released_switch_year_forecast: entry.releasedValues?.switchYearForecast === true ? true : null,
});

/** Removes an entry's stored values (before its months change: `depreciation_asset_useful_life_released_guard`). */
export async function deleteReleasedValues(trx: Transaction<Database>, assetId: string, acquisitionId: string): Promise<void> {
  await trx.deleteFrom('depreciation_asset_useful_life_release_value').where('asset_id', '=', assetId).where('acquisition_id', '=', acquisitionId).execute();
}

/** One row per part of the values the entry holds (after the entry row carries the months). */
export async function insertReleasedValues(trx: Transaction<Database>, assetId: string, mreRealmId: string, entry: ShorterUsefulLife): Promise<void> {
  const values = entry.releasedValues?.residualValues ?? [];
  if (values.length === 0) return;
  await trx
    .insertInto('depreciation_asset_useful_life_release_value')
    .values(
      values.map(
        (v) =>
          ({
            asset_id: assetId,
            acquisition_id: entry.acquisitionId,
            mre_realm_id: mreRealmId,
            part_key: v.partKey,
            owner_party_id: v.ownerPartyId,
            amount: v.amount.amount,
            currency: v.amount.currency,
          }) satisfies EveryColumn<DepreciationAssetUsefulLifeReleaseValueTable, ValueLeftToTheDatabase>,
      ),
    )
    .execute();
}
