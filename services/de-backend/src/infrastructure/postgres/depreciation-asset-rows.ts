import { sql } from 'kysely';
import type {
  AssetReviewState,
  AssetStatus,
  DeclaredAfa,
  DepreciationAsset,
  DepreciationAssetId,
  DepreciationMethod,
  ItemLink,
  PurchaseMethod,
  SupportedAssetType,
} from '../../domains/depreciation/index.js';
import { sortedDeclaredAfa } from '../../domains/depreciation/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import type { DeclaredAfaRow } from './schema.js';

/** The DepreciationAsset rows (migrations 0049, 0051, 0053, 0056, 0061): the columns read, their mapping, the stored fields and the snapshot. */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ASSET_COLUMNS = [
  'id',
  'mre_realm_id',
  'property_reference_id',
  'asset_type',
  'status',
  'building_completion_year',
  'description',
  'useful_life_years',
  'useful_life_basis',
  sql<string | null>`to_char(acquired_on, 'YYYY-MM-DD')`.as('acquired_on'),
  'source_references',
  'depreciation_method',
  'review_state',
  'advisor_party_id',
  'notes',
  'voided_at',
  'void_reason',
  'created_at',
  'version',
] as const;

export interface AssetRow {
  id: string;
  mre_realm_id: string;
  property_reference_id: string;
  asset_type: string;
  status: string;
  building_completion_year: number | null;
  description: string | null;
  useful_life_years: number | null;
  useful_life_basis: string | null;
  acquired_on: string | null;
  source_references: string[];
  depreciation_method: string;
  review_state: string;
  advisor_party_id: string | null;
  notes: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Date;
  version: number;
}

export interface EntryRow {
  asset_id: string;
  acquisition_id: string;
  useful_life_years: number;
  evidence_source: string;
  evidence_date: string;
  evidence_document_reference: string | null;
  review_state: string;
  advisor_party_id: string | null;
  /** §59G (0056): `NULL` on an entry from before 0056 ("not stated"). */
  valuation_date: string | null;
  release_note: string | null;
  /** §59G Part 2 (0061): per owner, `[]` for none. */
  declared_afa: DeclaredAfaRow[];
  /** §59I (VC-X-102): the first open year of the release, `NULL` for none (no backfill). */
  first_open_year: number | null;
  /** §59I amendment (VC-X-111, 0084): the released months, both or neither; the values per part read beside. */
  released_switch_month?: string | null;
  released_last_month?: string | null;
  /** §59I amendment (VC-X-154, 0095): the forecast for the switch year, `true` or `NULL` (a release from before). */
  released_switch_year_forecast?: boolean | null;
  release_values?: readonly { part_key: string; owner_party_id: string | null; amount: string; currency: string }[];
}

/** §59I amendment (VC-X-111): the released values of an entry row, or `{}` for none. */
export const releasedValuesOf = (e: EntryRow) =>
  e.released_switch_month === null || e.released_switch_month === undefined || e.released_last_month === null || e.released_last_month === undefined
    ? {}
    : {
        releasedValues: {
          switchMonth: e.released_switch_month,
          lastMonth: e.released_last_month,
          residualValues: [...(e.release_values ?? [])]
            .sort((x, y) => (x.part_key < y.part_key ? -1 : x.part_key > y.part_key ? 1 : 0))
            .map((r) => ({ partKey: r.part_key, ownerPartyId: r.owner_party_id, amount: Money.of(r.amount, r.currency) })),
          switchYearForecast: e.released_switch_year_forecast === true,
        },
      };

/** §59G Part 2: a declared AfA as the domain holds it (the amount in EUR, as the guard of 0061 checked it). */
export const declaredAfaOf = (rows: readonly DeclaredAfaRow[]): DeclaredAfa[] =>
  sortedDeclaredAfa(
    rows.map((r) => ({ partyId: r.partyId, throughYear: r.throughYear, amount: Money.of(r.amount, 'EUR'), evidenceReference: r.evidenceReference })),
  );

/** §59G Part 2: the column's JSON (`amount` a decimal string, in `partyId` order). */
export const declaredAfaJson = (rows: readonly DeclaredAfa[]): string =>
  JSON.stringify(
    sortedDeclaredAfa(rows).map((r) => ({ partyId: r.partyId, throughYear: r.throughYear, amount: r.amount.amount, evidenceReference: r.evidenceReference })),
  );

/** §59C (0053): a purchase's method entry. */
export interface MethodRow {
  asset_id: string;
  acquisition_id: string;
  consideration: string;
  method: string;
  special_depreciation: string[];
  subsidies_received: boolean;
  new_building_by_conversion: boolean;
  other_special_case: boolean;
  other_special_case_note: string | null;
  evidence_source: string;
  evidence_date: string;
  evidence_document_reference: string | null;
  review_state: string;
  advisor_party_id: string | null;
  notes: string | null;
}

/** Checked by the table's CHECKs. */
export const methodOf = (m: MethodRow): PurchaseMethod => ({
  acquisitionId: m.acquisition_id,
  consideration: m.consideration as PurchaseMethod['consideration'],
  method: m.method as PurchaseMethod['method'],
  specialDepreciation: m.special_depreciation as PurchaseMethod['specialDepreciation'],
  subsidiesReceived: m.subsidies_received,
  newBuildingByConversion: m.new_building_by_conversion,
  otherSpecialCase: m.other_special_case,
  otherSpecialCaseNote: m.other_special_case_note,
  evidence: { source: m.evidence_source, date: m.evidence_date as BusinessDate, documentReference: m.evidence_document_reference },
  reviewState: m.review_state as AssetReviewState,
  advisorPartyId: m.advisor_party_id,
  notes: m.notes,
});

export function toDomain(row: AssetRow, entries: readonly EntryRow[], items: readonly ItemLink[], methods: readonly MethodRow[] = []): DepreciationAsset {
  return {
    id: row.id as DepreciationAssetId,
    mreRealmId: row.mre_realm_id,
    propertyReferenceId: row.property_reference_id,
    // Checked by the table's CHECKs.
    assetType: row.asset_type as SupportedAssetType,
    status: row.status as AssetStatus,
    buildingCompletionYear: row.building_completion_year,
    description: row.description,
    usefulLifeYears: row.useful_life_years,
    usefulLifeBasis: row.useful_life_basis,
    acquiredOn: row.acquired_on as BusinessDate | null,
    items,
    sourceReferences: row.source_references,
    depreciationMethod: row.depreciation_method as DepreciationMethod,
    reviewState: row.review_state as AssetReviewState,
    advisorPartyId: row.advisor_party_id,
    shorterUsefulLives: entries.map((e) => ({
      acquisitionId: e.acquisition_id,
      usefulLifeYears: e.useful_life_years,
      evidence: {
        source: e.evidence_source,
        date: e.evidence_date as BusinessDate,
        documentReference: e.evidence_document_reference,
        valuationDate: e.valuation_date as BusinessDate | null,
      },
      reviewState: e.review_state as AssetReviewState,
      advisorPartyId: e.advisor_party_id,
      releaseNote: e.release_note,
      declaredAfa: declaredAfaOf(e.declared_afa),
      firstOpenYear: e.first_open_year,
      ...releasedValuesOf(e),
    })),
    purchaseMethods: methods.map(methodOf),
    notes: row.notes,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    createdAt: row.created_at,
    version: row.version,
  };
}

/** The CREATED record (§59): every stored field and each entry. */
export function storedFields(asset: DepreciationAsset): Record<string, unknown> {
  return {
    propertyReferenceId: asset.propertyReferenceId,
    assetType: asset.assetType,
    buildingCompletionYear: asset.buildingCompletionYear,
    ...(asset.assetType === 'SEPARATE_ASSET'
      ? {
          description: asset.description,
          usefulLifeYears: asset.usefulLifeYears,
          usefulLifeBasis: asset.usefulLifeBasis,
          acquiredOn: asset.acquiredOn,
          items: asset.items,
        }
      : {}),
    sourceReferences: asset.sourceReferences,
    depreciationMethod: asset.depreciationMethod,
    reviewState: asset.reviewState,
    advisorPartyId: asset.advisorPartyId,
    shorterUsefulLives: asset.shorterUsefulLives,
    // §59C: the entries a building is created with (`[]` on a separate asset).
    purchaseMethods: asset.purchaseMethods,
    notes: asset.notes,
  };
}

export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const e = error as { code?: string; constraint?: string };
  return e.code === '23505' && e.constraint === constraint;
}

type AssetSnapshot = Omit<DepreciationAsset, 'voidedAt' | 'createdAt'> & { readonly voidedAt: string | null; readonly createdAt: string };

export function toSnapshot(asset: DepreciationAsset): AssetSnapshot {
  return { ...asset, voidedAt: asset.voidedAt?.toISOString() ?? null, createdAt: asset.createdAt.toISOString() };
}

/** Written by toSnapshot in the same codebase, so its shape is trusted. */
export function fromSnapshot(result: unknown): DepreciationAsset {
  const snapshot = result as AssetSnapshot;
  return {
    ...snapshot,
    // §59G Part 2: the declared amounts come back as `{ amount, currency }` and are Money again.
    shorterUsefulLives: snapshot.shorterUsefulLives.map((e) => ({
      ...e,
      declaredAfa: (e.declaredAfa ?? []).map((r) => {
        const m = r.amount as unknown as { amount: string; currency: string };
        return { ...r, amount: Money.of(m.amount, m.currency) };
      }),
    })),
    voidedAt: snapshot.voidedAt === null ? null : new Date(snapshot.voidedAt),
    createdAt: new Date(snapshot.createdAt),
  };
}
