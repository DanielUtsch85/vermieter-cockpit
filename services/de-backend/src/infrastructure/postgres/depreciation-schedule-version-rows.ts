import { sql, type RawBuilder, type Transaction } from 'kysely';
import {
  centsText,
  type NewScheduleVersion,
  type PartRateKind,
  type ScheduleVersion,
  type ScheduleVersionStatus,
  type VersionComponent,
  type VersionInputs,
  type VersionPart,
} from '../../domains/depreciation/index.js';
import type { BusinessDate } from '../../shared/index.js';
import type { Database } from './schema.js';

/**
 * The rows of a recorded schedule version (api-design.md §60, migration 0052): one multi-row insert per table, and the
 * version read back row by row. Amounts are `numeric(14,2)` (cents in the domain), fractions two `bigint`s, months the
 * `date` of their first day. Raw SQL: the eight tables are written and read here only.
 */

type Trx = Transaction<Database>;
/** §59I amendment (migration 0084): the released values as stored (cents as text). */
type ReleasedJson = { switchMonth: string; lastMonth: string; residualValues: { partKey: string; amount: string }[]; switchYearForecast?: true };
const releasedOf = (j: ReleasedJson, toCents: (t: string) => bigint) => ({
  switchMonth: j.switchMonth,
  lastMonth: j.lastMonth,
  residualValues: j.residualValues.map((r) => ({ partKey: r.partKey, amount: toCents(r.amount) })),
  // VC-X-154 (rule 7): the forecast for the switch year, as recorded.
  ...(j.switchYearForecast === true ? { switchYearForecast: true as const } : {}),
});
const cents = (text: string): bigint => {
  const negative = text.startsWith('-');
  const [whole, fraction = ''] = text.replace('-', '').split('.') as [string, string?];
  const value = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  return negative ? -value : value;
};
const frac = (n: string | number, d: string | number) => `${n}/${d}`;
const split = (f: string) => f.split('/') as [string, string];
const monthDate = (month: string) => `${month}-01`;

/** Inserts `rows` with one statement per chunk (`values` gives a row's values in `columns`' order). */
async function insertRows<T>(trx: Trx, table: string, columns: readonly string[], rows: readonly T[], values: (row: T) => readonly RawBuilder<unknown>[]) {
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    await sql`INSERT INTO ${sql.table(table)} (${sql.join(columns.map((c) => sql.ref(c)))}) VALUES ${sql.join(
      chunk.map((row) => sql`(${sql.join(values(row))})`),
    )}`.execute(trx);
  }
}
const v = (value: unknown, type?: string): RawBuilder<unknown> => (type === undefined ? sql`${value}` : sql`${value}::${sql.raw(type)}`);

/** Writes the version's header and rows; returns its id. The guards of 0052 check the rest. */
export async function insertVersion(trx: Trx, mreRealmId: string, versionNumber: number, version: NewScheduleVersion, id?: string): Promise<string> {
  const a = version.inputs.asset;
  const { rows } = await sql<{ id: string }>`
    INSERT INTO depreciation_schedule_version (id, mre_realm_id, asset_id, property_reference_id, version_number, status, from_year, through_year,
      computed_on, calculation_version, currency, asset_type, depreciation_method, building_completion_year, description, useful_life_years,
      acquired_on, asset_review_state, asset_version, input_fingerprint, output_fingerprint, reason, recorded_by)
    VALUES (coalesce(${id ?? null}::uuid, gen_random_uuid()), ${mreRealmId}, ${version.assetId}, ${version.propertyReferenceId}, ${versionNumber}, 'CURRENT', ${version.fromYear}, ${version.throughYear},
      ${version.computedOn}, ${version.calculationVersion}, ${version.inputs.currency}, ${a.assetType}, ${a.depreciationMethod}, ${a.buildingCompletionYear},
      ${a.description}, ${a.usefulLifeYears}, ${a.acquiredOn}, ${a.reviewState}, ${a.assetVersion}, ${version.inputFingerprint}, ${version.outputFingerprint},
      ${version.reason}, ${version.recordedBy})
    RETURNING id
  `.execute(trx);
  const versionId = (rows[0] as { id: string }).id;
  const head = [v(versionId, 'uuid'), v(mreRealmId)];
  await insertRows(
    trx,
    'depreciation_schedule_version_rule',
    ['version_id', 'mre_realm_id', 'rule_code', 'rule_version', 'rule_version_hash', 'first_year', 'last_year'],
    version.inputs.rules,
    (r) => [...head, v(r.ruleCode), v(r.version), v(r.ruleVersionHash), v(r.firstYear), v(r.lastYear)],
  );
  await insertRows(trx, 'depreciation_schedule_version_component', COMPONENT_COLUMNS, version.inputs.components, (c) => [
    ...head,
    v(version.propertyReferenceId, 'uuid'),
    ...componentValues(c),
  ]);
  const parts = version.inputs.components.flatMap((c) => c.parts.map((p) => ({ c, p })));
  await insertRows(trx, 'depreciation_schedule_version_part', PART_COLUMNS, parts, ({ c, p }) => [...head, v(c.componentId), ...partValues(p)]);
  const fractions = parts.flatMap(({ c, p }) => p.fractions.map((f) => ({ c, p, f })));
  await insertRows(
    trx,
    'depreciation_schedule_version_fraction',
    ['version_id', 'mre_realm_id', 'component_id', 'part_key', 'month', 'fraction_numerator', 'fraction_denominator'],
    fractions,
    ({ c, p, f }) => [
      ...head,
      v(c.componentId),
      v(p.partKey),
      v(monthDate(f.month), 'date'),
      v(split(f.fraction)[0], 'bigint'),
      v(split(f.fraction)[1], 'bigint'),
    ],
  );
  await insertRows(
    trx,
    'depreciation_schedule_version_year',
    ['version_id', 'mre_realm_id', 'year', 'amount', 'residual_value', 'input_fingerprint', 'output_fingerprint'],
    version.years,
    (y) => [...head, v(y.year), v(centsText(y.amount), 'numeric'), v(centsText(y.residualValue), 'numeric'), v(y.inputFingerprint), v(y.outputFingerprint)],
  );
  await insertRows(
    trx,
    'depreciation_schedule_entry',
    [
      'version_id',
      'mre_realm_id',
      'year',
      'component_id',
      'part_key',
      'months',
      'fraction_numerator',
      'fraction_denominator',
      'amount',
      'cumulative',
      'residual_value',
    ],
    version.entries,
    (e) => [
      ...head,
      v(e.year),
      v(e.componentId),
      v(e.partKey),
      v(e.months),
      v(e.fraction === null ? null : split(e.fraction)[0], 'bigint'),
      v(e.fraction === null ? null : split(e.fraction)[1], 'bigint'),
      v(centsText(e.amount), 'numeric'),
      v(centsText(e.cumulative), 'numeric'),
      v(centsText(e.residualValue), 'numeric'),
    ],
  );
  await insertRows(
    trx,
    'depreciation_schedule_version_flag',
    ['version_id', 'mre_realm_id', 'year', 'component_id', 'part_key', 'code', 'level'],
    version.flags,
    (f) => [...head, v(f.year, 'integer'), v(f.componentId, 'text'), v(f.partKey, 'text'), v(f.code), v(f.level)],
  );
  return versionId;
}

const COMPONENT_COLUMNS = [
  'version_id', 'mre_realm_id', 'property_reference_id', 'component_id', 'kind', 'position', 'basis_amount', 'start_date', 'start_date_source',
  'start_method', 'start_month', 'rate_kind', 'useful_life_years', 'acquisition_id', 'purchase_price', 'counted_cost_ids', 'counted_costs_total',
  'excluded_cost_ids', 'excluded_costs_total', 'allocation_id', 'allocation_review_state', 'total_allocable_amount', 'building_amount',
  'shorter_life_review_state', 'source_type', 'source_id', 'source_position', 'classification_id', 'classification_review_state', 'tax_category',
  'item_date', 'item_date_source', 'item_tax_year', 'anschaffungsnahe_acquisition_id', 'method_consideration', 'method',
  'method_special_depreciation', 'method_subsidies_received', 'method_new_building_by_conversion', 'method_other_special_case', 'method_review_state',
  'cost_classification_ids', 'loan_id', 'allocation_set_id', 'share_numerator', 'share_denominator', 'construction_period_interest_id',
  'shorter_life_valuation_date', 'item_performed_from', 'item_performed_until', 'shorter_life_declared_afa',
  'shorter_life_first_open_year', 'shorter_life_evidence_date', 'item_year_parts', 'item_amount_used', 'shorter_life_released_values',
  'movable_part_position', 'movable_part_amount', 'remaining_useful_life_months', 'remaining_useful_life_basis',
]; // prettier-ignore

function componentValues(c: VersionComponent): RawBuilder<unknown>[] {
  const q = c.acquisition;
  const i = c.item;
  const m = c.method;
  // §60B rule 2 (VC-X-119, migration 0087): a purchase part's facts in the purchase columns, its own in four new ones.
  const pp = c.purchasePart;
  const money = (x: bigint | undefined) => v(x === undefined ? null : centsText(x), 'numeric');
  return [
    v(c.componentId), v(c.kind), v(c.position), money(c.basis), v(c.start.date, 'date'), v(c.start.dateSource), v(c.start.method),
    v(c.start.month === null ? null : monthDate(c.start.month), 'date'), v(c.rate.kind), v(c.rate.usefulLifeYears, 'integer'),
    v(q?.acquisitionId ?? pp?.acquisitionId ?? null, 'uuid'), money(q?.purchasePrice ?? pp?.purchasePrice),
    v(q?.countedCostIds ?? pp?.countedCostIds ?? null, 'uuid[]'), money(q?.countedCostsTotal ?? pp?.countedCostsTotal),
    v(q?.excludedCostIds ?? pp?.excludedCostIds ?? null, 'uuid[]'), money(q?.excludedCostsTotal ?? pp?.excludedCostsTotal),
    v(q?.allocationId ?? pp?.allocationId ?? null, 'uuid'), v(q?.allocationReviewState ?? pp?.allocationReviewState ?? null, 'text'),
    money(q?.totalAllocableAmount ?? pp?.totalAllocableAmount), money(q?.buildingAmount), v(q?.shorterLifeReviewState ?? null, 'text'),
    v(i?.sourceType ?? null, 'text'), v(i?.sourceId ?? null, 'uuid'), v(i?.sourcePosition ?? null, 'integer'), v(i?.classificationId ?? null, 'uuid'),
    v(i?.classificationReviewState ?? null, 'text'), v(i?.taxCategory ?? null, 'text'), v(i?.itemDate ?? null, 'date'), v(i?.itemDateSource ?? null, 'text'),
    v(i?.itemTaxYear ?? null, 'integer'), v(i?.anschaffungsnaheAcquisitionId ?? null, 'uuid'),
    // §59C (migration 0053): the method entry that let the purchase compute.
    v(m?.consideration ?? null, 'text'), v(m?.method ?? null, 'text'), v(m === null ? null : m.specialDepreciation, 'text[]'),
    v(m?.subsidiesReceived ?? null, 'boolean'), v(m?.newBuildingByConversion ?? null, 'boolean'), v(m?.otherSpecialCase ?? null, 'boolean'),
    v(m?.reviewState ?? null, 'text'),
    // §59D (migration 0054): the classifications that decided a counted or excluded cost.
    v(q?.costClassificationIds ?? pp?.costClassificationIds ?? null, 'uuid[]'),
    // §59E (migration 0055): the Loan of a Loan interest source and its record.
    v(i?.loan?.loanId ?? null, 'uuid'), v(i?.loan?.allocationSetId ?? null, 'uuid'),
    v(i?.loan?.share.split('/')[0] ?? null, 'bigint'), v(i?.loan?.share.split('/')[1] ?? null, 'bigint'),
    v(i?.loan === undefined || i.loan === null ? null : (i.constructionPeriodInterestId ?? null), 'uuid'),
    // §59G (migration 0056): the valuation date of the shorter life used.
    v(q?.shorterLifeValuationDate ?? null, 'date'),
    // §59F (migration 0058): the period of the work whose completion is the item's start.
    v(i?.performedFrom ?? null, 'date'), v(i?.performedUntil ?? null, 'date'),
    // §59G Part 2 (migration 0061): the declared AfA of a late evidence whose residual value is spread (cents as text).
    v(q?.shorterLifeDeclaredAfa === undefined ? null : JSON.stringify(q.shorterLifeDeclaredAfa.map((r) => ({ ...r, amount: centsText(r.amount) }))), 'jsonb'),
    // §59I (migration 0080): the first open year and the document's date that re-derive `S` and `L`.
    v(q?.shorterLifeFirstOpenYear ?? null, 'integer'), v(q?.shorterLifeEvidenceDate ?? null, 'date'),
    // §59F amendment (migration 0082, VC-X-110): the years of origin of work across a year end and the amount used.
    v(i?.yearParts === undefined ? null : JSON.stringify(i.yearParts.map((y) => ({ year: y.year, through: y.through, shareNumerator: y.share.split('/')[0], shareDenominator: y.share.split('/')[1] ?? '1' }))), 'jsonb'),
    v(i?.amountUsed === undefined ? null : centsText(i.amountUsed), 'numeric'),
    // §59I amendment (migration 0084, VC-X-111): the values the release confirmed (cents as text).
    v(q?.shorterLifeReleasedValues === undefined ? null : JSON.stringify({ ...q.shorterLifeReleasedValues, residualValues: q.shorterLifeReleasedValues.residualValues.map((r) => ({ partKey: r.partKey, amount: centsText(r.amount) })) }), 'jsonb'),
    // §60B (migration 0087, VC-X-119): the part's row on the allocation, its amount and its remaining life.
    v(pp?.positionOnAllocation ?? null, 'integer'), money(pp?.amount), v(pp?.remainingUsefulLifeMonths ?? null, 'integer'),
    v(pp?.remainingUsefulLifeBasis ?? null, 'text'),
  ]; // prettier-ignore
}

const PART_COLUMNS = [
  'version_id', 'mre_realm_id', 'component_id', 'part_key', 'owner_party_id', 'ownership_ids', 'share_numerator', 'share_denominator',
  'weight_numerator', 'weight_denominator', 'basis_amount', 'first_month', 'rate_kind', 'useful_life_years', 'tenure_from', 'last_day',
  'last_day_source', 'pool_key',
]; // prettier-ignore

function partValues(p: VersionPart): RawBuilder<unknown>[] {
  return [
    v(p.partKey), v(p.ownerPartyId, 'uuid'), v(p.ownershipIds, 'uuid[]'), v(split(p.share)[0], 'bigint'), v(split(p.share)[1], 'bigint'),
    v(split(p.weight)[0], 'bigint'), v(split(p.weight)[1], 'bigint'), v(centsText(p.basis), 'numeric'), v(monthDate(p.firstMonth), 'date'),
    v(p.rateKind), v(p.usefulLifeYears, 'integer'), v(p.tenureFrom, 'date'), v(p.lastDay, 'date'), v(p.lastDaySource, 'text'), v(p.poolKey, 'text'),
  ]; // prettier-ignore
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading a version back

type Row = Record<string, unknown>;
const text = (x: unknown) => x as string;
const day = (x: unknown) => (x === null ? null : (x as string)) as BusinessDate | null;
const month = (x: unknown) => (x as string).slice(0, 7);
const num = (x: unknown) => (x === null ? null : Number(x));

/** The header columns, dates as text and amounts as text (exact). */
export const HEADER = sql`v.id, v.asset_id, v.property_reference_id, v.version_number, v.status, v.superseded_by_id, v.superseded_at, v.from_year,
  v.through_year, to_char(v.computed_on, 'YYYY-MM-DD') AS computed_on, v.calculation_version, v.currency, v.asset_type, v.depreciation_method,
  v.building_completion_year, v.description, v.useful_life_years, to_char(v.acquired_on, 'YYYY-MM-DD') AS acquired_on, v.asset_review_state,
  v.asset_version, v.input_fingerprint, v.output_fingerprint, v.reason, v.recorded_at, v.recorded_by, v.version,
  (SELECT p.id FROM depreciation_schedule_version p WHERE p.asset_id = v.asset_id AND p.version_number = v.version_number - 1) AS supersedes_id`;

/** The whole version (`full`), or its header, rule rows and year rows only (the list, §60 "Reads"). */
export async function readVersions(trx: Trx, headers: readonly Row[], full: boolean): Promise<ScheduleVersion[]> {
  if (headers.length === 0) return [];
  const ids = headers.map((h) => text(h['id']));
  const of = async (query: RawBuilder<Row>) => (await query.execute(trx)).rows;
  const where = sql`version_id = ANY(${ids}::uuid[])`;
  const rules = await of(sql`SELECT * FROM depreciation_schedule_version_rule WHERE ${where} ORDER BY rule_code, rule_version`);
  const years = await of(sql`SELECT version_id, year, amount::text AS amount, residual_value::text AS residual_value, input_fingerprint, output_fingerprint
    FROM depreciation_schedule_version_year WHERE ${where} ORDER BY year`);
  const components = full
    ? await of(sql`SELECT *, basis_amount::text AS basis, purchase_price::text AS price, counted_costs_total::text AS counted, excluded_costs_total::text AS excluded,
        total_allocable_amount::text AS total, building_amount::text AS building, to_char(start_date, 'YYYY-MM-DD') AS start_day,
        to_char(start_month, 'YYYY-MM') AS start_ym, to_char(item_date, 'YYYY-MM-DD') AS item_day,
        to_char(shorter_life_valuation_date, 'YYYY-MM-DD') AS shorter_life_valuation_day,
        to_char(shorter_life_evidence_date, 'YYYY-MM-DD') AS shorter_life_evidence_day,
        to_char(item_performed_from, 'YYYY-MM-DD') AS item_performed_from_day, to_char(item_performed_until, 'YYYY-MM-DD') AS item_performed_until_day,
        share_numerator::text AS share_n, share_denominator::text AS share_d, item_amount_used::text AS item_amount_used_text,
        movable_part_amount::text AS movable_part_amount_text
        FROM depreciation_schedule_version_component WHERE ${where} ORDER BY position`)
    : [];
  const parts = full
    ? await of(sql`SELECT *, basis_amount::text AS basis, to_char(first_month, 'YYYY-MM') AS first_ym, to_char(tenure_from, 'YYYY-MM-DD') AS tenure_day,
        to_char(last_day, 'YYYY-MM-DD') AS last_day_text FROM depreciation_schedule_version_part WHERE ${where} ORDER BY component_id, part_key`)
    : [];
  const fractions = full
    ? await of(sql`SELECT version_id, component_id, part_key, to_char(month, 'YYYY-MM') AS month, fraction_numerator, fraction_denominator
        FROM depreciation_schedule_version_fraction WHERE ${where} ORDER BY month`)
    : [];
  const entries = full
    ? await of(sql`SELECT version_id, year, component_id, part_key, months, fraction_numerator, fraction_denominator, amount::text AS amount,
        cumulative::text AS cumulative, residual_value::text AS residual_value FROM depreciation_schedule_entry WHERE ${where}
        ORDER BY year, component_id, part_key`)
    : [];
  const flags = full
    ? await of(sql`SELECT * FROM depreciation_schedule_version_flag WHERE ${where} ORDER BY year NULLS FIRST, code, component_id, part_key`)
    : [];
  return headers.map((h) => {
    const id = text(h['id']);
    const mine = (rows: readonly Row[]) => rows.filter((r) => r['version_id'] === id);
    const inputs: VersionInputs = {
      currency: text(h['currency']),
      asset: {
        assetType: text(h['asset_type']),
        depreciationMethod: text(h['depreciation_method']),
        buildingCompletionYear: num(h['building_completion_year']),
        description: h['description'] as string | null,
        usefulLifeYears: num(h['useful_life_years']),
        acquiredOn: day(h['acquired_on']),
        reviewState: text(h['asset_review_state']),
        assetVersion: Number(h['asset_version']),
      },
      calculationVersion: Number(h['calculation_version']),
      rules: mine(rules).map((r) => ({
        ruleCode: text(r['rule_code']),
        version: Number(r['rule_version']),
        ruleVersionHash: text(r['rule_version_hash']),
        firstYear: Number(r['first_year']),
        lastYear: Number(r['last_year']),
      })),
      components: mine(components).map((c) => componentOf(c, mine(parts), mine(fractions))),
    };
    return {
      versionId: id,
      assetId: text(h['asset_id']),
      propertyReferenceId: text(h['property_reference_id']),
      versionNumber: Number(h['version_number']),
      status: text(h['status']) as ScheduleVersionStatus,
      supersedesVersionId: (h['supersedes_id'] as string | null) ?? null,
      supersededByVersionId: (h['superseded_by_id'] as string | null) ?? null,
      supersededAt: (h['superseded_at'] as Date | null) ?? null,
      fromYear: Number(h['from_year']),
      throughYear: Number(h['through_year']),
      reason: text(h['reason']),
      recordedAt: h['recorded_at'] as Date,
      recordedBy: text(h['recorded_by']),
      computedOn: text(h['computed_on']) as BusinessDate,
      calculationVersion: Number(h['calculation_version']),
      inputFingerprint: text(h['input_fingerprint']),
      outputFingerprint: text(h['output_fingerprint']),
      inputs,
      years: mine(years).map((y) => ({
        year: Number(y['year']),
        amount: cents(text(y['amount'])),
        residualValue: cents(text(y['residual_value'])),
        inputFingerprint: text(y['input_fingerprint']),
        outputFingerprint: text(y['output_fingerprint']),
      })),
      entries: mine(entries).map((e) => ({
        year: Number(e['year']),
        componentId: text(e['component_id']),
        partKey: text(e['part_key']),
        months: Number(e['months']),
        fraction: e['fraction_numerator'] === null ? null : frac(text(e['fraction_numerator']), text(e['fraction_denominator'])),
        amount: cents(text(e['amount'])),
        cumulative: cents(text(e['cumulative'])),
        residualValue: cents(text(e['residual_value'])),
      })),
      flags: mine(flags).map((f) => ({
        year: num(f['year']),
        componentId: (f['component_id'] as string | null) ?? null,
        partKey: (f['part_key'] as string | null) ?? null,
        code: text(f['code']),
        level: text(f['level']) as 'OPEN' | 'INFORMATIVE',
      })),
      version: Number(h['version']),
    };
  });
}

function componentOf(c: Row, parts: readonly Row[], fractions: readonly Row[]): VersionComponent {
  const componentId = text(c['component_id']);
  const acquisition = c['kind'] === 'ACQUISITION';
  const purchasePart = c['kind'] === 'PURCHASE_PART';
  return {
    componentId,
    kind: text(c['kind']) as VersionComponent['kind'],
    position: Number(c['position']),
    computable: true,
    basis: cents(text(c['basis'])),
    start: { date: day(c['start_day']), dateSource: text(c['start_date_source']), method: text(c['start_method']), month: text(c['start_ym']) },
    rate: { kind: text(c['rate_kind']) as PartRateKind, usefulLifeYears: num(c['useful_life_years']) },
    acquisition: acquisition
      ? {
          acquisitionId: text(c['acquisition_id']),
          purchasePrice: cents(text(c['price'])),
          countedCostIds: c['counted_cost_ids'] as string[],
          countedCostsTotal: cents(text(c['counted'])),
          excludedCostIds: c['excluded_cost_ids'] as string[],
          excludedCostsTotal: cents(text(c['excluded'])),
          costClassificationIds: c['cost_classification_ids'] as string[],
          allocationId: text(c['allocation_id']),
          allocationReviewState: text(c['allocation_review_state']),
          totalAllocableAmount: cents(text(c['total'])),
          buildingAmount: cents(text(c['building'])),
          shorterLifeReviewState: (c['shorter_life_review_state'] as string | null) ?? null,
          ...(c['shorter_life_valuation_day'] === null ? {} : { shorterLifeValuationDate: day(c['shorter_life_valuation_day']) as BusinessDate }),
          ...(c['shorter_life_evidence_day'] === null ? {} : { shorterLifeEvidenceDate: day(c['shorter_life_evidence_day']) as BusinessDate }),
          ...(c['shorter_life_first_open_year'] === null ? {} : { shorterLifeFirstOpenYear: num(c['shorter_life_first_open_year']) as number }),
          ...(c['shorter_life_declared_afa'] === null || c['shorter_life_declared_afa'] === undefined
            ? {}
            : {
                shorterLifeDeclaredAfa: (c['shorter_life_declared_afa'] as { partyId: string; throughYear: number; amount: string }[]).map((r) => ({
                  partyId: r.partyId,
                  throughYear: r.throughYear,
                  amount: cents(r.amount),
                })),
              }),
          ...(c['shorter_life_released_values'] === null || c['shorter_life_released_values'] === undefined
            ? {}
            : { shorterLifeReleasedValues: releasedOf(c['shorter_life_released_values'] as ReleasedJson, cents) }),
        }
      : null,
    method:
      acquisition && c['method'] !== null
        ? {
            consideration: text(c['method_consideration']),
            method: text(c['method']),
            specialDepreciation: c['method_special_depreciation'] as string[],
            subsidiesReceived: c['method_subsidies_received'] as boolean,
            newBuildingByConversion: c['method_new_building_by_conversion'] as boolean,
            otherSpecialCase: c['method_other_special_case'] as boolean,
            reviewState: text(c['method_review_state']),
          }
        : null,
    item:
      acquisition || purchasePart
        ? null
        : {
            sourceType: text(c['source_type']),
            sourceId: text(c['source_id']),
            sourcePosition: num(c['source_position']),
            classificationId: (c['classification_id'] as string | null) ?? null,
            classificationReviewState: text(c['classification_review_state']),
            taxCategory: text(c['tax_category']),
            itemDate: day(c['item_day']) as BusinessDate,
            itemDateSource: text(c['item_date_source']),
            itemTaxYear: Number(c['item_tax_year']),
            anschaffungsnaheAcquisitionId: (c['anschaffungsnahe_acquisition_id'] as string | null) ?? null,
            ...(c['item_performed_until_day'] === null || c['item_performed_until_day'] === undefined
              ? {}
              : { performedFrom: day(c['item_performed_from_day']) as BusinessDate, performedUntil: day(c['item_performed_until_day']) as BusinessDate }),
            // §59F amendment (migration 0082): the year parts and the amount used, only where stored.
            ...(c['item_year_parts'] === null || c['item_year_parts'] === undefined
              ? {}
              : {
                  yearParts: (c['item_year_parts'] as { year: number; through: string; shareNumerator: string; shareDenominator: string }[]).map((y) => ({
                    year: y.year,
                    through: y.through as BusinessDate,
                    share: `${y.shareNumerator}/${y.shareDenominator}`,
                  })),
                  amountUsed: cents(text(c['item_amount_used_text'])),
                }),
            ...(c['loan_id'] === null || c['loan_id'] === undefined
              ? {}
              : {
                  loan: { loanId: text(c['loan_id']), allocationSetId: text(c['allocation_set_id']), share: `${text(c['share_n'])}/${text(c['share_d'])}` },
                  constructionPeriodInterestId: (c['construction_period_interest_id'] as string | null) ?? null,
                }),
          },
    // §60B (migration 0087, VC-X-119): a purchase part's facts, only on one (no key on any other component).
    ...(purchasePart
      ? {
          purchasePart: {
            acquisitionId: text(c['acquisition_id']),
            allocationId: text(c['allocation_id']),
            allocationReviewState: text(c['allocation_review_state']),
            purchasePrice: cents(text(c['price'])),
            totalAllocableAmount: cents(text(c['total'])),
            amount: cents(text(c['movable_part_amount_text'])),
            remainingUsefulLifeMonths: Number(c['remaining_useful_life_months']),
            remainingUsefulLifeBasis: text(c['remaining_useful_life_basis']),
            positionOnAllocation: Number(c['movable_part_position']),
            countedCostIds: c['counted_cost_ids'] as string[],
            countedCostsTotal: cents(text(c['counted'])),
            excludedCostIds: c['excluded_cost_ids'] as string[],
            excludedCostsTotal: cents(text(c['excluded'])),
            costClassificationIds: c['cost_classification_ids'] as string[],
          },
        }
      : {}),
    parts: parts
      .filter((p) => p['component_id'] === componentId)
      .map((p) => ({
        partKey: text(p['part_key']),
        ownerPartyId: (p['owner_party_id'] as string | null) ?? null,
        ownershipIds: p['ownership_ids'] as string[],
        share: frac(text(p['share_numerator']), text(p['share_denominator'])),
        weight: frac(text(p['weight_numerator']), text(p['weight_denominator'])),
        basis: cents(text(p['basis'])),
        firstMonth: text(p['first_ym']),
        rateKind: text(p['rate_kind']) as PartRateKind,
        usefulLifeYears: num(p['useful_life_years']),
        tenureFrom: day(p['tenure_day']),
        lastDay: day(p['last_day_text']),
        lastDaySource: (p['last_day_source'] as VersionPart['lastDaySource']) ?? null,
        poolKey: (p['pool_key'] as string | null) ?? null,
        fractions: fractions
          .filter((f) => f['component_id'] === componentId && f['part_key'] === p['part_key'])
          .map((f) => ({ month: month(f['month']), fraction: frac(text(f['fraction_numerator']), text(f['fraction_denominator'])) })),
      })),
  };
}
