import { sql, type Transaction } from 'kysely';
import {
  wegSourceKey,
  type AnschaffungsnaheExclusionReason,
  type AnschaffungsnaheTreatment,
  type BeforeTransferCategory,
  type SourceType,
  type StoredReviewState,
  type TaxCategory,
  type TaxClassification,
  type TaxClassificationId,
  type Treatment,
  type WegSourceFacts,
} from '../../domains/taxation/index.js';
import type { BusinessDate } from '../../shared/index.js';
import { fromNumericAmount } from './money-column.js';
import type { Database } from './schema.js';

/** The TaxClassification rows (§55–§58B): columns, mapping, the idempotency snapshot, and the current classification of each source. */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ENTITY_TYPE = 'TaxClassification';

export const COLUMNS = [
  'id',
  'mre_realm_id',
  'source_type',
  'transaction_split_id',
  'security_deposit_id',
  'weg_annual_statement_id',
  'weg_reserve_position',
  sql<string | null>`weg_withdrawal_unit_share::text`.as('weg_withdrawal_unit_share'),
  'weg_special_assessment_id',
  'weg_use_position',
  sql<string | null>`to_char(weg_use_date, 'YYYY-MM-DD')`.as('weg_use_date'),
  sql<string | null>`weg_use_unit_share::text`.as('weg_use_unit_share'),
  // VC-X-27 (0068, §58M): a cost line by position, with its unit share as classified.
  'weg_cost_line_position',
  sql<string | null>`weg_cost_line_unit_share::text`.as('weg_cost_line_unit_share'),
  // VC-X-56 (0083, §58M Amendment): whether a cost line's measures are evidenced one by one.
  'cost_line_itemized',
  // VC-X-138 Part 2 (0093, §58B Amendment of 2026-12-27): the anschaffungsnahe treatment and its reason.
  'anschaffungsnahe_treatment',
  'anschaffungsnahe_exclusion_reason',
  'tax_category',
  'treatment',
  'review_state',
  'rule_code',
  'rule_version',
  'treatment_rule_code',
  'treatment_rule_version',
  'advisor_party_id',
  'notes',
  'source_references',
  'tax_year',
  'refund_of_year',
  sql<string | null>`to_char(deposit_closing_date, 'YYYY-MM-DD')`.as('deposit_closing_date'),
  sql<string | null>`deposit_retained_amount::text`.as('deposit_retained_amount'),
  sql<string | null>`net_amount::text`.as('net_amount'),
  'annually_recurring',
  'distribution_years',
  'mostly_residential_confirmed',
  'anschaffungsnahe_acquisition_id',
  'construction_period_interest_id',
  // §59F (0058): the period of performance and its points, in one read (the points as JSON, by position).
  sql<string | null>`to_char(performed_from, 'YYYY-MM-DD')`.as('performed_from'),
  sql<string | null>`to_char(performed_until, 'YYYY-MM-DD')`.as('performed_until'),
  'performance_progress_estimated',
  sql<PointRow[] | null>`(SELECT json_agg(json_build_object('through', to_char(p.through, 'YYYY-MM-DD'), 'amount', p.amount::text) ORDER BY p.position)
    FROM tax_classification_performance_progress p WHERE p.classification_id = tax_classification.id)`.as('performance_progress'),
  // §58L (0069): the recorded interest period.
  sql<string | null>`to_char(interest_period_from, 'YYYY-MM-DD')`.as('interest_period_from'),
  sql<string | null>`to_char(interest_period_until, 'YYYY-MM-DD')`.as('interest_period_until'),
  // §59F, VC-X-38 Part 2 (0062): the parts of a partial treatment, by position (none without one); VC-X-156 (0096): the
  // part before the transfer at position 0 with its category.
  sql<
    PartRow[] | null
  >`(SELECT json_agg(json_build_object('position', t.position, 'treatment', t.treatment, 'amount', t.amount::text, 'category', t.category) ORDER BY t.position)
    FROM tax_classification_treatment_part t WHERE t.classification_id = tax_classification.id)`.as('treatment_parts'),
  'supersedes_id',
  'superseded_by',
  'superseded_at',
  'created_at',
  'created_by',
  'version',
] as const;

interface PointRow {
  readonly through: string;
  readonly amount: string;
}

interface PartRow {
  readonly position: 0 | 1 | 2;
  /** `null` exactly for position 0 (VC-X-156, 0096). */
  readonly treatment: 'CAPITALIZED' | 'DEDUCTIBLE' | null;
  readonly amount: string;
  /** VC-X-156 (0096): the category of the part before the transfer; absent in a snapshot written before. */
  readonly category?: BeforeTransferCategory | null;
}

interface ClassificationRow {
  id: string;
  mre_realm_id: string;
  source_type: string;
  transaction_split_id: string | null;
  security_deposit_id: string | null;
  weg_annual_statement_id: string | null;
  weg_reserve_position: number | null;
  weg_withdrawal_unit_share: string | null;
  weg_special_assessment_id: string | null;
  weg_use_position: number | null;
  weg_use_date: string | null;
  weg_use_unit_share: string | null;
  weg_cost_line_position: number | null;
  weg_cost_line_unit_share: string | null;
  cost_line_itemized: boolean;
  anschaffungsnahe_treatment: string | null;
  anschaffungsnahe_exclusion_reason: string | null;
  tax_category: string;
  treatment: string | null;
  review_state: string;
  rule_code: string;
  rule_version: number;
  treatment_rule_code: string | null;
  treatment_rule_version: number | null;
  advisor_party_id: string | null;
  notes: string | null;
  source_references: string[];
  tax_year: number | null;
  refund_of_year: number | null;
  deposit_closing_date: string | null;
  deposit_retained_amount: string | null;
  net_amount: string | null;
  annually_recurring: boolean;
  distribution_years: number | null;
  mostly_residential_confirmed: boolean | null;
  anschaffungsnahe_acquisition_id: string | null;
  construction_period_interest_id: string | null;
  performed_from: string | null;
  performed_until: string | null;
  performance_progress_estimated: boolean | null;
  performance_progress: PointRow[] | null;
  treatment_parts: PartRow[] | null;
  interest_period_from: string | null;
  interest_period_until: string | null;
  supersedes_id: string | null;
  superseded_by: string | null;
  superseded_at: Date | null;
  created_at: Date;
  created_by: string;
  version: number;
}

/** The current classification of each WEG source, by `sourceType/sourceId/position`. */
export async function currentOfWeg(trx: Transaction<Database>, facts: readonly WegSourceFacts[]): Promise<Map<string, TaxClassification>> {
  const statements = [...new Set(facts.filter((f) => f.sourceType === 'WEG_RESERVE_WITHDRAWAL').map((f) => f.sourceId))];
  const assessments = [...new Set(facts.filter((f) => f.sourceType === 'WEG_ASSESSMENT_USE').map((f) => f.sourceId))];
  if (statements.length === 0 && assessments.length === 0) return new Map();
  const rows = await trx
    .selectFrom('tax_classification')
    .select(COLUMNS)
    .where('superseded_at', 'is', null)
    .where((eb) =>
      eb.or([
        ...(statements.length === 0 ? [] : [eb('weg_annual_statement_id', 'in', statements)]),
        ...(assessments.length === 0 ? [] : [eb('weg_special_assessment_id', 'in', assessments)]),
      ]),
    )
    .execute();
  return new Map(rows.map((r) => toDomain(r)).map((c) => [wegSourceKey(c), c]));
}

/** VC-X-27 (§58M): the current classification of each cost line of `statementIds`, by `statementId/position`. */
export async function currentOfCostLines(trx: Transaction<Database>, statementIds: readonly string[]): Promise<Map<string, TaxClassification>> {
  if (statementIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom('tax_classification')
    .select(COLUMNS)
    .where('weg_annual_statement_id', 'in', [...statementIds])
    .where('weg_cost_line_position', 'is not', null)
    .where('superseded_at', 'is', null)
    .execute();
  return new Map(rows.map((r) => [`${r.weg_annual_statement_id as string}/${r.weg_cost_line_position as number}`, toDomain(r)]));
}

/** The current classification of each split. */
export async function currentOf(trx: Transaction<Database>, splitIds: readonly string[]): Promise<Map<string, TaxClassification>> {
  if (splitIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom('tax_classification')
    .select(COLUMNS)
    .where('transaction_split_id', 'in', [...splitIds])
    .where('superseded_at', 'is', null)
    .execute();
  return new Map(rows.map((r) => [r.transaction_split_id as string, toDomain(r)]));
}

/** The current classification of each deposit. */
export async function currentOfDeposits(trx: Transaction<Database>, depositIds: readonly string[]): Promise<Map<string, TaxClassification>> {
  if (depositIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom('tax_classification')
    .select(COLUMNS)
    .where('security_deposit_id', 'in', [...depositIds])
    .where('superseded_at', 'is', null)
    .execute();
  return new Map(rows.map((r) => [r.security_deposit_id as string, toDomain(r)]));
}

export async function readOne(trx: Transaction<Database>, id: string): Promise<TaxClassification> {
  return toDomain(await trx.selectFrom('tax_classification').select(COLUMNS).where('id', '=', id).executeTakeFirstOrThrow());
}

const eurOrNull = (amount: string | null) => (amount === null ? null : fromNumericAmount(amount, 'EUR'));

export function toDomain(row: ClassificationRow): TaxClassification {
  return {
    id: row.id as TaxClassificationId,
    mreRealmId: row.mre_realm_id,
    sourceType: row.source_type as SourceType,
    sourceId: (row.transaction_split_id ?? row.security_deposit_id ?? row.weg_annual_statement_id ?? row.weg_special_assessment_id) as string,
    taxCategory: row.tax_category as TaxCategory,
    treatment: row.treatment as Treatment | null,
    reviewState: row.review_state as StoredReviewState,
    rule: { ruleCode: row.rule_code, version: row.rule_version },
    advisorPartyId: row.advisor_party_id,
    notes: row.notes,
    sourceReferences: row.source_references,
    taxYear: row.tax_year,
    refundOfYear: row.refund_of_year,
    depositClosing:
      row.deposit_closing_date === null || row.deposit_retained_amount === null
        ? null
        : { closingDate: row.deposit_closing_date as BusinessDate, retainedAmount: fromNumericAmount(row.deposit_retained_amount, 'EUR') },
    sourcePosition: row.weg_reserve_position ?? row.weg_use_position ?? row.weg_cost_line_position,
    reserveWithdrawal: row.weg_withdrawal_unit_share === null ? null : { unitShare: fromNumericAmount(row.weg_withdrawal_unit_share, 'EUR') },
    assessmentUse:
      row.weg_use_date === null || row.weg_use_unit_share === null
        ? null
        : { date: row.weg_use_date as BusinessDate, unitShare: fromNumericAmount(row.weg_use_unit_share, 'EUR') },
    // VC-X-27: present only on a cost line's classification, so every other classification keeps its shape.
    ...(row.weg_cost_line_unit_share === null
      ? {}
      : { costLine: { unitShare: fromNumericAmount(row.weg_cost_line_unit_share, 'EUR'), itemized: row.cost_line_itemized } }),
    netAmount: eurOrNull(row.net_amount),
    annuallyRecurring: row.annually_recurring,
    distributionYears: row.distribution_years,
    mostlyResidentialConfirmed: row.mostly_residential_confirmed,
    anschaffungsnaheAcquisitionId: row.anschaffungsnahe_acquisition_id,
    // VC-X-138 Part 2: present only when stored, so every other classification keeps its shape.
    ...(row.anschaffungsnahe_treatment === null ? {} : { anschaffungsnaheTreatment: row.anschaffungsnahe_treatment as AnschaffungsnaheTreatment }),
    ...(row.anschaffungsnahe_exclusion_reason === null
      ? {}
      : { anschaffungsnaheExclusionReason: row.anschaffungsnahe_exclusion_reason as AnschaffungsnaheExclusionReason }),
    constructionPeriodInterestId: row.construction_period_interest_id,
    performance:
      row.performed_from === null || row.performed_until === null
        ? null
        : {
            from: row.performed_from as BusinessDate,
            until: row.performed_until as BusinessDate,
            progress: (row.performance_progress ?? []).map((p) => ({ through: p.through as BusinessDate, amount: fromNumericAmount(p.amount, 'EUR') })),
            progressEstimated: row.performance_progress_estimated,
          },
    // VC-X-38 Part 2: present only on a partial treatment, so every other classification keeps its shape.
    ...(row.treatment_parts === null || row.treatment_parts.length === 0
      ? {}
      : {
          treatmentParts: row.treatment_parts.map((p) => ({
            position: p.position,
            treatment: p.treatment,
            amount: fromNumericAmount(p.amount, 'EUR'),
            ...(p.position === 0 ? { category: p.category ?? null } : {}),
          })),
        }),
    // VC-X-40: present only when recorded, so every other classification keeps its shape.
    ...(row.interest_period_from === null || row.interest_period_until === null
      ? {}
      : { interestPeriod: { from: row.interest_period_from as BusinessDate, until: row.interest_period_until as BusinessDate } }),
    treatmentRule:
      row.treatment_rule_code === null || row.treatment_rule_version === null
        ? null
        : { ruleCode: row.treatment_rule_code, version: row.treatment_rule_version },
    supersedes: row.supersedes_id,
    supersededBy: row.superseded_by,
    supersededAt: row.superseded_at,
    createdAt: row.created_at,
    createdBy: row.created_by,
    version: row.version,
  };
}

/** The columns a snapshot of an earlier item may lack: read as null (or false). */
type LaterColumns =
  | 'security_deposit_id'
  | 'tax_year'
  | 'refund_of_year'
  | 'deposit_closing_date'
  | 'deposit_retained_amount'
  | 'weg_annual_statement_id'
  | 'weg_reserve_position'
  | 'weg_withdrawal_unit_share'
  | 'weg_special_assessment_id'
  | 'weg_use_position'
  | 'weg_use_date'
  | 'weg_use_unit_share'
  | 'net_amount'
  | 'annually_recurring'
  | 'distribution_years'
  | 'mostly_residential_confirmed'
  | 'anschaffungsnahe_acquisition_id'
  | 'treatment_rule_code'
  | 'treatment_rule_version'
  | 'construction_period_interest_id'
  | 'performed_from'
  | 'performed_until'
  | 'performance_progress_estimated'
  | 'performance_progress'
  | 'treatment_parts'
  | 'weg_cost_line_position'
  | 'weg_cost_line_unit_share'
  | 'interest_period_from'
  | 'interest_period_until'
  | 'cost_line_itemized'
  | 'anschaffungsnahe_treatment'
  | 'anschaffungsnahe_exclusion_reason';

/** The created row as JSON for the idempotency store. Snapshots of VC-7-01/-02 lack the later fields (read as null). */
interface ClassificationSnapshot {
  readonly row: Omit<ClassificationRow, 'created_at' | 'superseded_at' | LaterColumns> &
    Partial<Pick<ClassificationRow, LaterColumns>> & {
      readonly created_at: string;
      /** VC-X-138 (0090): a snapshot written before 0093 carries the marker; read as `EXCLUDED`/`EXTENSION` (decided question 6). */
      readonly anschaffungsnahe_extension?: boolean;
    };
}

export function toSnapshot(c: TaxClassification): ClassificationSnapshot {
  return {
    row: {
      id: c.id,
      mre_realm_id: c.mreRealmId,
      source_type: c.sourceType,
      transaction_split_id: c.sourceType === 'TRANSACTION_SPLIT' ? c.sourceId : null,
      security_deposit_id: c.sourceType === 'DEPOSIT_CLOSING' ? c.sourceId : null,
      weg_annual_statement_id: c.sourceType === 'WEG_RESERVE_WITHDRAWAL' || c.sourceType === 'WEG_STATEMENT_COST_LINE' ? c.sourceId : null,
      weg_reserve_position: c.sourceType === 'WEG_RESERVE_WITHDRAWAL' ? c.sourcePosition : null,
      weg_withdrawal_unit_share: c.reserveWithdrawal?.unitShare.amount ?? null,
      weg_special_assessment_id: c.sourceType === 'WEG_ASSESSMENT_USE' ? c.sourceId : null,
      weg_use_position: c.sourceType === 'WEG_ASSESSMENT_USE' ? c.sourcePosition : null,
      weg_use_date: c.assessmentUse?.date ?? null,
      weg_use_unit_share: c.assessmentUse?.unitShare.amount ?? null,
      tax_category: c.taxCategory,
      treatment: c.treatment,
      review_state: c.reviewState,
      rule_code: c.rule.ruleCode,
      rule_version: c.rule.version,
      treatment_rule_code: c.treatmentRule?.ruleCode ?? null,
      treatment_rule_version: c.treatmentRule?.version ?? null,
      advisor_party_id: c.advisorPartyId,
      notes: c.notes,
      source_references: [...c.sourceReferences],
      tax_year: c.taxYear,
      refund_of_year: c.refundOfYear,
      deposit_closing_date: c.depositClosing?.closingDate ?? null,
      deposit_retained_amount: c.depositClosing?.retainedAmount.amount ?? null,
      net_amount: c.netAmount?.amount ?? null,
      annually_recurring: c.annuallyRecurring,
      distribution_years: c.distributionYears,
      mostly_residential_confirmed: c.mostlyResidentialConfirmed,
      anschaffungsnahe_acquisition_id: c.anschaffungsnaheAcquisitionId,
      // VC-X-138 Part 2: only when stored, so a snapshot of an earlier classification keeps its shape.
      ...(c.anschaffungsnaheTreatment === undefined ? {} : { anschaffungsnahe_treatment: c.anschaffungsnaheTreatment }),
      ...(c.anschaffungsnaheExclusionReason === undefined ? {} : { anschaffungsnahe_exclusion_reason: c.anschaffungsnaheExclusionReason }),
      // §59E: only when set, so a snapshot of an earlier classification keeps its shape.
      ...(c.constructionPeriodInterestId === null ? {} : { construction_period_interest_id: c.constructionPeriodInterestId }),
      // §59F: only when set, so a snapshot of an earlier classification keeps its shape.
      ...(c.performance === null
        ? {}
        : {
            performed_from: c.performance.from,
            performed_until: c.performance.until,
            performance_progress_estimated: c.performance.progressEstimated,
            performance_progress: c.performance.progress.map((p) => ({ through: p.through, amount: p.amount.amount })),
          }),
      // VC-X-27: only when set.
      ...((c.costLine ?? null) === null
        ? {}
        : {
            weg_cost_line_position: c.sourcePosition,
            weg_cost_line_unit_share: c.costLine?.unitShare.amount ?? null,
            // VC-X-56: only when itemised, so a snapshot of an earlier classification keeps its shape.
            ...(c.costLine?.itemized === true ? { cost_line_itemized: true } : {}),
          }),
      // VC-X-38 Part 2: only when set.
      ...((c.treatmentParts ?? null) === null
        ? {}
        : {
            treatment_parts: (c.treatmentParts ?? []).map((p) => ({
              position: p.position,
              treatment: p.treatment,
              amount: p.amount.amount,
              ...(p.position === 0 ? { category: p.category ?? null } : {}),
            })),
          }),
      // VC-X-40: only when set.
      ...((c.interestPeriod ?? null) === null
        ? {}
        : { interest_period_from: c.interestPeriod?.from ?? null, interest_period_until: c.interestPeriod?.until ?? null }),
      supersedes_id: c.supersedes,
      superseded_by: c.supersededBy,
      created_at: c.createdAt.toISOString(),
      created_by: c.createdBy,
      version: c.version,
    },
  };
}

/** Written by toSnapshot in the same codebase, so its shape is trusted; a created classification is current. */
export function fromSnapshot(result: unknown): TaxClassification {
  const { row } = result as ClassificationSnapshot;
  const { anschaffungsnahe_extension: marked, ...rest } = row;
  // VC-X-138 Part 2 (edge case 10): a key stored with the marker replays as the migrated row reads.
  const extension = marked === true && row.anschaffungsnahe_treatment === undefined;
  return toDomain({
    ...rest,
    security_deposit_id: row.security_deposit_id ?? null,
    tax_year: row.tax_year ?? null,
    refund_of_year: row.refund_of_year ?? null,
    deposit_closing_date: row.deposit_closing_date ?? null,
    deposit_retained_amount: row.deposit_retained_amount ?? null,
    weg_annual_statement_id: row.weg_annual_statement_id ?? null,
    weg_reserve_position: row.weg_reserve_position ?? null,
    weg_withdrawal_unit_share: row.weg_withdrawal_unit_share ?? null,
    weg_special_assessment_id: row.weg_special_assessment_id ?? null,
    weg_use_position: row.weg_use_position ?? null,
    weg_use_date: row.weg_use_date ?? null,
    weg_use_unit_share: row.weg_use_unit_share ?? null,
    net_amount: row.net_amount ?? null,
    annually_recurring: row.annually_recurring ?? false,
    distribution_years: row.distribution_years ?? null,
    mostly_residential_confirmed: row.mostly_residential_confirmed ?? null,
    anschaffungsnahe_acquisition_id: row.anschaffungsnahe_acquisition_id ?? null,
    treatment_rule_code: row.treatment_rule_code ?? null,
    treatment_rule_version: row.treatment_rule_version ?? null,
    construction_period_interest_id: row.construction_period_interest_id ?? null,
    performed_from: row.performed_from ?? null,
    performed_until: row.performed_until ?? null,
    performance_progress_estimated: row.performance_progress_estimated ?? null,
    performance_progress: row.performance_progress ?? null,
    treatment_parts: row.treatment_parts ?? null,
    weg_cost_line_position: row.weg_cost_line_position ?? null,
    weg_cost_line_unit_share: row.weg_cost_line_unit_share ?? null,
    interest_period_from: row.interest_period_from ?? null,
    interest_period_until: row.interest_period_until ?? null,
    cost_line_itemized: row.cost_line_itemized ?? false,
    anschaffungsnahe_treatment: extension ? 'EXCLUDED' : (row.anschaffungsnahe_treatment ?? null),
    anschaffungsnahe_exclusion_reason: extension ? 'EXTENSION' : (row.anschaffungsnahe_exclusion_reason ?? null),
    created_at: new Date(row.created_at),
    superseded_at: null,
  });
}
