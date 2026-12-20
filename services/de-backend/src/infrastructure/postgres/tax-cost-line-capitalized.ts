import { sql, type Transaction } from 'kysely';
import { costLineMeaning, type CapitalizedCostLine, type CapitalizedSourceInput } from '../../domains/taxation/index.js';
import { lineShareDiffers } from '../../domains/weg/index.js';
import type { BusinessDate } from '../../shared/index.js';
import { fromNumericAmount } from './money-column.js';
import type { Database } from './schema.js';
import { currentOfCostLines } from './tax-classification-rows.js';

/**
 * VC-X-56 (api-design.md §58M "Amendment: the Hausgeld maintenance share above 15 %", items 7–14): the cost lines of the
 * PropertyReference's `CONFIRMED` statements whose current classification is `CAPITALIZED` (on the anschaffungsnahe
 * check), in the caller's transaction. A superseded statement's line is not read (open question 9: its reversal and item
 * drop out on the next read). Read by the tax-year view (the reversal and `capitalized`) and by Depreciation's sources.
 */
export async function capitalizedCostLinesOf(trx: Transaction<Database>, mreRealmId: string, propertyReferenceId: string): Promise<CapitalizedCostLine[]> {
  const rows = await trx
    .selectFrom('weg_statement_cost_line as l')
    .innerJoin('weg_annual_statement as st', 'st.id', 'l.statement_id')
    .innerJoin('weg_membership as m', 'm.id', 'st.membership_id')
    .innerJoin('tax_classification as c', (join) =>
      join.onRef('c.weg_annual_statement_id', '=', 'l.statement_id').onRef('c.weg_cost_line_position', '=', 'l.position'),
    )
    .select([
      'st.id as statement_id',
      'st.membership_id',
      'm.property_reference_id',
      sql<string>`to_char(st.period_from, 'YYYY-MM-DD')`.as('period_from'),
      sql<string>`to_char(st.period_until, 'YYYY-MM-DD')`.as('period_until'),
      'l.position',
      'l.account',
      'l.allocation_total',
      'l.allocation_share',
      sql<string>`l.total_amount::text`.as('total_amount'),
      sql<string>`l.unit_share::text`.as('unit_share'),
      'l.currency',
    ])
    .where('st.mre_realm_id', '=', mreRealmId)
    .where('m.property_reference_id', '=', propertyReferenceId)
    .where('st.status', '=', 'CONFIRMED')
    .where('c.superseded_at', 'is', null)
    .where('c.treatment', '=', 'CAPITALIZED')
    .orderBy('st.period_until')
    .orderBy('st.id')
    .orderBy('l.position')
    .execute();
  const current = await currentOfCostLines(trx, [...new Set(rows.map((r) => r.statement_id))]);
  return rows.flatMap((r): CapitalizedCostLine[] => {
    const classification = current.get(`${r.statement_id}/${r.position}`);
    if (classification === undefined) return [];
    const unitShare = fromNumericAmount(r.unit_share, r.currency);
    return [
      {
        statementId: r.statement_id,
        membershipId: r.membership_id,
        propertyReferenceId: r.property_reference_id,
        periodFrom: r.period_from as BusinessDate,
        periodUntil: r.period_until as BusinessDate,
        position: r.position,
        account: r.account,
        unitShare,
        classification,
        lineShareDiffers: lineShareDiffers({
          allocationTotal: r.allocation_total,
          allocationShare: r.allocation_share,
          totalAmount: fromNumericAmount(r.total_amount, r.currency),
          unitShare,
        }),
      },
    ];
  });
}

/** The same lines as Depreciation's capitalised sources (§59B, item 11), each with its classification's link. */
export async function capitalizedCostLineSources(
  trx: Transaction<Database>,
  mreRealmId: string,
  propertyReferenceId: string,
): Promise<CapitalizedSourceInput[]> {
  const lines = await capitalizedCostLinesOf(trx, mreRealmId, propertyReferenceId);
  return lines.map((line) => ({ meaning: costLineMeaning(line), anschaffungsnaheAcquisitionId: line.classification.anschaffungsnaheAcquisitionId }));
}
