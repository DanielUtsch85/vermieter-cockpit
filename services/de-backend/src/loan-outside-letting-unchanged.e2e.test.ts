import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { stageAudit } from './infrastructure/postgres/audit-stage.test-support.js';
import { insertFullRentYears } from './infrastructure/postgres/use-statement-full-rent.test-support.js';
import { databaseUrl, REALM_A, usePhase2App } from './phase-2-acceptance.test-support.js';

/**
 * VC-X-43 (api-design.md §58V "Effect on existing sets"): every figure, flag, fingerprint and response body of the sets
 * that exist before 0077 is the same after it, but the new `null` fields. A fixture of every existing kind (a single
 * entry without a schedule, three MANUAL entries with an odd cent and a day before the first set, a period over a set
 * change, a multi-entry PURCHASE_PRICE set, a VOID set, a set recorded after the year end so a part change carries its
 * fingerprint, an idempotent create) is built through the HTTP API and read: the tax-year views of 2027 and 2028 at both
 * levels, §41.6's two per-property reads, the sets, `GET /property-references/{id}/loans`, the JSON export, the
 * Kassenbuch CSV, the stored idempotency fingerprint and every table's row count and money sums.
 *
 * `before-0077.json` was recorded by this file on main 9284f29 (the code and schema before 0077) with
 * `VC_X43_RECORD_BEFORE=1`; here the same fixture is read after 0077 and must equal it once the keys `outsideLetting`,
 * `useEvidence` and `outsideLettingShare` are removed where they are `null` (and they must be there). Ids are replaced
 * by names, timestamps and `computedOn` by markers, fingerprints (which hash the run's random ids) by first occurrence.
 * Synthetic data only.
 */
const golden = join(dirname(fileURLToPath(import.meta.url)), 'loan-outside-letting-golden', 'before-0077.json');
const RECORD = process.env['VC_X43_RECORD_BEFORE'] === '1';
// VC-X-115 (0085, §58V amendment of 2026-12-22): `lettingEnd`, null on every set of the fixture (none is wholly outside
// letting), on the sets, the property's Loans and the export, additive as the three of 0077.
const NEW_KEYS = new Set(['outsideLetting', 'useEvidence', 'outsideLettingShare', 'lettingEnd']);
// VC-X-123 (§58T amendment of 2026-12-23): `allocationRegime` on the export's Acquisitions, derived from `contractDate`;
// removed where it is `BFH_CASE_LAW` (every Acquisition of the fixture has a contract before 2026-12-23) and counted.
const NEW_REGIME = 'allocationRegime';

const P1 = '0000a043-0000-4000-8000-000000000001';
const P2 = '0000a043-0000-4000-8000-000000000002';
const P3 = '0000a043-0000-4000-8000-000000000003';
const O1 = '0000b043-0000-4000-8000-000000000001';
const O2 = '0000b043-0000-4000-8000-000000000002';
const O3 = '0000b043-0000-4000-8000-000000000003';
const BANK = '0000b043-0000-4000-8000-000000000009';
const ACQ1 = '0000c043-0000-4000-8000-000000000001';
const ACQ2 = '0000c043-0000-4000-8000-000000000002';

/** The response with every id named and every instant marked (structure-stable across runs). */
function normalize(value: unknown, names: ReadonlyMap<string, string>): unknown {
  const others = new Map<string, string>();
  const text = (s: string) =>
    s
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (id) => {
        const lower = id.toLowerCase();
        const named = names.get(lower);
        if (named !== undefined) return named;
        if (!others.has(lower)) others.set(lower, `id-${others.size + 1}`);
        return others.get(lower) as string;
      })
      .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})/g, '<instant>')
      // §58E/§58G fingerprints hash the (random) ids of the run: named by first occurrence, as the ids. Their inputs
      // (P, year, audit record, kind, items with states and parts) are all compared here, and the hash function is untouched.
      .replace(/^[0-9a-f]{64}$/, (hash) => {
        if (!others.has(hash)) others.set(hash, `fingerprint-${others.size + 1}`);
        return others.get(hash) as string;
      });
  const walk = (v: unknown, key?: string): unknown => {
    if (key === 'computedOn' || key === 'exportedOn' || key === 'today') return '<today>';
    if (typeof v === 'string') return text(v);
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(value);
}

/**
 * §58C follow-up (Entscheidung des Projektinhabers, 2026-11-09, after this record): every item flag of a tax-year view
 * carries `level`. The record is kept as recorded before 0077; here `level` is removed from the item flags of a view
 * (every `flags` array but the year's at the body's root) and counted, each `OPEN` or `INFORMATIVE`.
 */
function withoutItemFlagLevels(body: unknown, seen: { count: number }): unknown {
  const walk = (v: unknown, root: boolean): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x, false));
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => {
        if (k !== 'flags' || root || !Array.isArray(x)) return [k, walk(x, false)];
        return [
          k,
          x.map((flag: Record<string, unknown>) => {
            const { level, ...rest } = flag;
            expect(['OPEN', 'INFORMATIVE']).toContain(level);
            seen.count += 1;
            return rest;
          }),
        ];
      }),
    );
  };
  return walk(body, true);
}

/**
 * §58Y Part C (VC-X-99 P9, Entscheidung des Projektinhabers, 2026-12-14, after this record): the payments read answers
 * `instalments` beside the payments. The record is kept as recorded before 0077; here `instalments` is removed from each
 * payments body and counted, each with a status of §58Y.
 */
function withoutInstalments(body: unknown, seen: { count: number }): unknown {
  const { instalments, ...rest } = body as { instalments?: { status?: string } };
  expect(['AS_PLANNED', 'FEWER_THAN_PLANNED', 'MORE_THAN_PLANNED', 'FEWER_AND_MORE', 'NO_SCHEDULE']).toContain(instalments?.status);
  seen.count += 1;
  return rest;
}

/**
 * VC-X-164 (§58O amendment, special repayments, Entscheidung des Projektinhabers, 2026-12-31, after this record): the
 * payments read answers `transactions` and `byKind` and a `specialRepayment` on each item and on `outsideLetting`; the
 * remaining debt answers `specialRepaymentsToDate`. The fixture books no special repayment: each is removed where it is
 * zero (and checked to be there), `transactions` where its kinds are all `INSTALMENT`, `byKind` where its special
 * repayments are none, and the `kind` of the remaining debt's `rebasedOn` where it is `INSTALMENT`.
 */
function withoutSpecialRepayments(body: unknown, seen: { count: number }): unknown {
  const zero = (m: unknown) => (m as { amount?: string } | undefined)?.amount === '0.00';
  const { transactions, byKind, specialRepaymentsToDate, ...rest } = body as Record<string, unknown>;
  if ('specialRepaymentsToDate' in (body as object)) {
    expect(zero(specialRepaymentsToDate)).toBe(true);
    seen.count += 1;
  }
  if ('transactions' in (body as object) || 'byKind' in (body as object)) {
    expect((transactions as { kind: string }[]).every((t) => t.kind === 'INSTALMENT')).toBe(true);
    expect((byKind as { specialRepayment: { count: number } }).specialRepayment.count).toBe(0);
    seen.count += 1;
  }
  const part = (x: unknown) => {
    if (x === null || typeof x !== 'object') return x;
    const { specialRepayment, ...others } = x as Record<string, unknown>;
    if (!('specialRepayment' in x)) return x;
    expect(zero(specialRepayment)).toBe(true);
    seen.count += 1;
    return others;
  };
  if (rest['rebasedOn'] !== null && typeof rest['rebasedOn'] === 'object') {
    const { kind, ...others } = rest['rebasedOn'] as { kind?: string };
    expect(kind).toBe('INSTALMENT');
    seen.count += 1;
    rest['rebasedOn'] = others;
  }
  if (Array.isArray(rest['items'])) rest['items'] = rest['items'].map(part);
  if ('outsideLetting' in rest) rest['outsideLetting'] = part(rest['outsideLetting']);
  return rest;
}

/**
 * §58ZA (VC-X-134, after this record): a view answers the block `use`. The record is kept as recorded before 0098; here
 * `use` is removed from each view and counted, each the fixture's one FULL_RENT period over the year, nothing uncovered.
 */
function withoutUse(body: unknown, seen: { count: number }): unknown {
  if (body === null || typeof body !== 'object' || !('use' in body)) return body;
  const { use, ...rest } = body as { use: { periods: { use: string; from: string; until: string }[]; uncovered: unknown[]; ruleVersion: string | null } };
  expect([use.periods.map((p) => [p.use, p.from.slice(5), p.until.slice(5)]), use.uncovered, use.ruleVersion]).toEqual([
    [['FULL_RENT', '01-01', '12-31']],
    [],
    'DE_REDUCED_RENT@1',
  ]);
  seen.count += 1;
  return rest;
}

/** Removes the new keys where they are `null` (and `allocationRegime` where it is `BFH_CASE_LAW`); counts them, so the test can show they were answered. */
function withoutNewNulls(value: unknown, seen: { count: number }): unknown {
  if (Array.isArray(value)) return value.map((x) => withoutNewNulls(x, seen));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).flatMap(([k, x]) => {
        if ((NEW_KEYS.has(k) && x === null) || (k === NEW_REGIME && x === 'BFH_CASE_LAW')) {
          seen.count += 1;
          return [];
        }
        return [[k, withoutNewNulls(x, seen)]];
      }),
    );
  }
  return value;
}

describe.skipIf(databaseUrl === undefined)('existing allocation sets unchanged by 0077 (VC-X-43, §58V)', () => {
  const { ctx, call, json, eur } = usePhase2App('loan_outside_unchanged_e2e');
  let pool: pg.Pool;
  const names = new Map<string, string>();
  const name = (id: string, as: string) => {
    names.set(id.toLowerCase(), as);
    return id;
  };
  const A = (method: string, path: string, body?: unknown, extra?: Record<string, string>) => call(REALM_A, method, path, body, extra);
  const created = async (path: string, body: unknown, key: string, extra?: Record<string, string>) =>
    (await json<Record<string, string>>(await A('POST', path, body, extra), 201))[key] as string;

  beforeAll(async () => {
    ({ pool } = ctx);
    for (const [id, n] of [
      [P1, 'P1'],
      [P2, 'P2'],
      [P3, 'P3'],
      [O1, 'O1'],
      [O2, 'O2'],
      [O3, 'O3'],
      [BANK, 'BANK'],
      [ACQ1, 'ACQ1'],
      [ACQ2, 'ACQ2'],
    ] as const)
      name(id, n);
    for (const [i, id] of [P1, P2, P3].entries()) {
      await pool.query(
        `INSERT INTO property_reference (id, mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, $3, 'ACTIVE', 'x')`,
        [id, REALM_A, `6512f0c2a1b2c3d4e5f6a04${i + 1}`],
      );
      // §58ZA (VC-X-134, after this record): a FULL_RENT statement over each year, so the views' flags, `review` and
      // `final` stay as recorded; the block `use` is checked and removed before the comparison (below).
      await insertFullRentYears(pool, REALM_A, id, [2027, 2028]);
    }
    for (const [id, display, type] of [
      [O1, 'Eigentümerin Eins', 'PERSON'],
      [O2, 'Eigentümer Zwei', 'PERSON'],
      [O3, 'Eigentümerin Drei', 'PERSON'],
      [BANK, 'Bank Beispiel', 'ORGANIZATION'],
    ] as const) {
      await pool.query(`INSERT INTO party (id, mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, $2, $3, $4, 'ACTIVE', 'x')`, [
        id,
        REALM_A,
        type,
        display,
      ]);
    }
    for (const [pr, owner, share] of [
      [P1, O1, '1/2'],
      [P1, O2, '1/2'],
      [P2, O3, '1/1'],
      [P3, O3, '1/1'],
    ] as const) {
      name(
        await created('/ownerships', { propertyReferenceId: pr, ownerPartyId: owner, share, validFrom: '2026-01-01' }, 'ownershipId'),
        `OWN-${pr.slice(-1)}-${owner.slice(-1)}`,
      );
    }
    // Acquisitions transferred long ago (no anschaffungsnahe window in 2027/2028), prices 300,000.00 and 200,000.01.
    for (const [id, pr, price] of [
      [ACQ1, P1, '300000.00'],
      [ACQ2, P2, '200000.01'],
    ] as const) {
      await pool.query(
        `INSERT INTO acquisition (id, mre_realm_id, property_reference_id, status, purchase_price, currency, acquired_share_numerator, acquired_share_denominator, contract_date, economic_transfer_date, created_by)
         VALUES ($1, $2, $3, 'DRAFT', $4, 'EUR', 1, 1, '2020-01-01', '2020-01-01', 'x')`,
        [id, REALM_A, pr, price],
      );
    }
    const loan = async (n: string, principal: string) =>
      name(
        await created('/loans', { lenderPartyId: BANK, borrowerPartyIds: [O1, O3], principalOriginal: eur(principal), startDate: '2027-01-01' }, 'loanId'),
        n,
      );
    const terms = async (loanId: string) =>
      name(
        await created(
          `/loans/${loanId}/terms`,
          { validFrom: '2027-01-01', interestRate: '3.000', repaymentModel: 'INTEREST_ONLY', firstPaymentDate: '2027-01-31' },
          'termsId',
        ),
        `TERMS-${names.get(loanId)}`,
      );
    const set = async (loanId: string, n: string, body: unknown, extra?: Record<string, string>) =>
      name(await created(`/loans/${loanId}/allocations`, body, 'allocationSetId', extra), n);
    const L1 = await loan('L1', '100000.00');
    const L2 = await loan('L2', '180000.00');
    const L3 = await loan('L3', '90000.00');
    const L4 = await loan('L4', '50000.00');
    await terms(L2);
    await terms(L3);
    await terms(L4);
    // L1: one entry, no schedule (§58L rule 8). L2: three MANUAL entries from February, then halves from 2027-04-16.
    await set(L1, 'S1', { validFrom: '2027-01-01', allocations: [{ propertyReferenceId: P3, share: '1/1' }] });
    const thirds = [P1, P2, P3].map((propertyReferenceId) => ({ propertyReferenceId, share: '1/3' }));
    await set(L2, 'S2A', { validFrom: '2027-02-01', basis: 'MANUAL', allocations: thirds }, { 'idempotency-key': 'vc-x-43-unchanged-1' });
    const halves = await set(L2, 'S2B', {
      validFrom: '2027-04-16',
      allocations: [
        { propertyReferenceId: P1, share: '1/2' },
        { propertyReferenceId: P2, share: '1/2' },
      ],
    });
    // L3: a multi-entry PURCHASE_PRICE set. L4: its only set VOID.
    await set(L3, 'S3', {
      validFrom: '2027-01-01',
      basis: 'PURCHASE_PRICE',
      allocations: [
        { propertyReferenceId: P1, acquisitionId: ACQ1 },
        { propertyReferenceId: P2, acquisitionId: ACQ2 },
      ],
    });
    const voided = await set(L4, 'S4', { validFrom: '2027-01-01', allocations: [{ propertyReferenceId: P1, share: '1/1' }] });
    await json(await A('POST', `/loans/${L4}/allocations/${voided}/void`, { reason: 'falsches Objekt (synthetisch)' }), 200);
    // S2B recorded after the year end: a part change of 2027 with its fingerprint (§58G).
    await stageAudit(pool, `UPDATE audit_record SET occurred_at = '2028-02-10T10:00:00Z' WHERE entity_id = $1 AND action = 'CREATED'`, [halves]);

    const giro = name(await created('/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' }, 'financialAccountId'), 'GIRO');
    let t = 0;
    const debit = async (bookingDate: string, splits: readonly [string, string, string][]) => {
      const amount = splits.reduce((s, [a]) => s + Number(a.replace('.', '')), 0);
      const id = name(
        await created(
          '/transactions',
          { financialAccountId: giro, amount: eur((amount / 100).toFixed(2)), direction: 'OUTFLOW', bookingDate },
          'transactionId',
        ),
        `T${++t}`,
      );
      const res = await json<{ splits: { splitId: string }[] }>(
        await A('PUT', `/transactions/${id}/splits`, {
          splits: splits.map(([a, financialCategoryCode, loanId]) => ({ amount: eur(a), financialCategoryCode, loanId })),
        }),
        200,
      );
      res.splits.forEach((s, i) => name(s.splitId, `T${t}-S${i + 1}`));
      await json(await A('POST', `/transactions/${id}/confirm`), 200);
    };
    await debit('2027-01-29', [['451.20', 'LOAN_INTEREST', L2]]);
    await debit('2027-02-26', [['123.45', 'LOAN_INTEREST', L1]]);
    await debit('2027-03-31', [
      ['100.00', 'LOAN_INTEREST', L2],
      ['400.00', 'LOAN_PRINCIPAL', L2],
    ]);
    await debit('2027-04-30', [['300.00', 'LOAN_INTEREST', L2]]);
    await debit('2027-05-31', [['77.77', 'LOAN_INTEREST', L3]]);
    await debit('2027-06-30', [['50.00', 'LOAN_INTEREST', L4]]);
    await debit('2028-01-31', [['449.99', 'LOAN_INTEREST', L2]]);
  });

  it('the views of 2027 and 2028 at both levels, Financing, the sets, the export, the CSV, the fingerprints and the money sums equal the record before 0077', async () => {
    const read = async (path: string) => {
      const res = await A('GET', path);
      const type = res.headers.get('content-type') ?? '';
      return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
    };
    const reads: Record<string, unknown> = {};
    for (const [pr, owners] of [
      [P1, [O1, O2]],
      [P2, [O3]],
      [P3, [O3]],
    ] as const) {
      for (const year of [2027, 2028]) {
        reads[`view ${names.get(pr)} ${year}`] = await read(`/property-references/${pr}/tax-years/${year}`);
        for (const o of owners)
          reads[`view ${names.get(pr)} ${year} ${names.get(o)}`] = await read(`/property-references/${pr}/tax-years/${year}?ownerPartyId=${o}`);
      }
      reads[`loans of ${names.get(pr)}`] = await read(`/property-references/${pr}/loans`);
      // The export lists the Loans by their (random) ids: sorted by name here, the order of ids is no figure.
      const exported = await read(`/property-references/${pr}/export.json`);
      const byName = (l: { loan: { loanId: string } }) => names.get(l.loan.loanId) ?? '';
      (exported.body as { loans: { loan: { loanId: string } }[] }).loans.sort((x, y) => (byName(x) < byName(y) ? -1 : 1));
      reads[`export ${names.get(pr)}`] = exported;
    }
    for (const n of ['L1', 'L2', 'L3', 'L4']) {
      const id = [...names].find(([, v]) => v === n)?.[0] as string;
      reads[`sets ${n}`] = await read(`/loans/${id}/allocations`);
      for (const asOf of ['2027-03-31', '2027-12-31']) reads[`debt ${n} ${asOf}`] = await read(`/loans/${id}/remaining-debt?asOf=${asOf}&perProperty=true`);
      for (const year of [2027, 2028]) reads[`payments ${n} ${year}`] = await read(`/loans/${id}/payments?year=${year}&perProperty=true`);
    }
    reads['csv'] = await read('/exports/transactions.csv?rows=splits');
    reads['idempotency'] = (await pool.query(`SELECT scope, key, request_fingerprint FROM idempotency_key WHERE scope = 'loan.allocation.create'`)).rows;
    // Every table's row count and the sum of each of its numeric columns.
    const columns = await pool.query(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND data_type IN ('numeric', 'integer', 'bigint') AND table_name NOT LIKE 'kysely%' ORDER BY table_name, column_name`,
    );
    const tables = await pool.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'kysely%' ORDER BY table_name`,
    );
    const sums: Record<string, string> = {};
    for (const { table_name } of tables.rows as { table_name: string }[]) {
      sums[`${table_name}.count`] = (await pool.query(`SELECT count(*)::text AS n FROM "${table_name}"`)).rows[0].n as string;
    }
    for (const { table_name, column_name } of columns.rows as { table_name: string; column_name: string }[]) {
      sums[`${table_name}.${column_name}`] = (await pool.query(`SELECT coalesce(sum("${column_name}"), 0)::text AS s FROM "${table_name}"`)).rows[0]
        .s as string;
    }
    // Columns added after the record by 0080 (VC-X-102, §59I), 0082 (VC-X-110, §59F), 0084 (VC-X-111, §59I amendment, a new table) and
    // 0086 (VC-X-114, §59J, a new table; no value in this fixture) and 0087 (VC-X-119, §60B, columns on the version component;
    // no value in this fixture) and 0089 (VC-X-137, §37.15, a new table; no row in this fixture) and 0091 (VC-X-24 Part 2,
    // §58U, a new table; no hold in this fixture) and 0092 (VC-X-147, §59J amendment, a new table; no confirmation in this
    // fixture; its text column `movable_part_share` is not summed): not part of the record. 0093 (VC-X-138 Part 2) adds two
    // text columns to tax_classification and drops a boolean one: none is summed, so nothing is listed here.
    for (const added of [
      'depreciation_schedule_version_component.movable_part_amount',
      'depreciation_schedule_version_component.movable_part_position',
      'depreciation_schedule_version_component.remaining_useful_life_months',
      'land_building_allocation_movable_part.count',
      'land_building_allocation_movable_part.amount',
      'land_building_allocation_movable_part.position',
      'land_building_allocation_movable_part.remaining_useful_life_months',
      'depreciation_asset_useful_life.first_open_year',
      'depreciation_schedule_version_component.shorter_life_first_open_year',
      'depreciation_schedule_version_component.item_amount_used',
      'depreciation_asset_useful_life_release_value.count',
      'depreciation_asset_useful_life_release_value.amount',
      'rent_return_acknowledgement.count',
      'audit_retention_hold.count',
      'audit_retention_hold.year',
      'acquisition_purchase_part_confirmation.count',
      'acquisition_purchase_part_confirmation.version',
      // 0100 (VC-X-158, §59H amendment of 2027-01-01, a new table): no documented classification of a later item here.
      'depreciation_later_item_classification.count',
      'depreciation_later_item_classification.source_position',
      'depreciation_later_item_classification.version',
    ]) {
      expect(sums[added]).toBe('0');
      delete sums[added];
    }
    // 0098 (VC-X-134, §58ZA, two new tables): the six FULL_RENT statements of the fixture (above) and their periods, not part
    // of the record (`created_txid` is the inserting transaction's, no figure).
    expect([sums['use_statement.count'], sums['use_statement_period.count'], sums['use_statement.tax_year']]).toEqual(['6', '6', String(3 * (2027 + 2028))]);
    for (const key of Object.keys(sums)) if (key.startsWith('use_statement.') || key.startsWith('use_statement_period.')) delete sums[key];
    // 0101 (VC-X-149, a new table): one backfilled or first period per Loan, version 1, not part of the record.
    expect([sums['loan_borrower_period.count'], sums['loan_borrower_period.version']]).toEqual([sums['loan.count'], sums['loan.count']]);
    for (const key of Object.keys(sums)) if (key.startsWith('loan_borrower_period.')) delete sums[key];
    reads['sums'] = sums;
    // §58ZA: `use` is removed before the ids are named, so its (random) statement ids shift no name of the record.
    const uses = { count: 0 };
    for (const [key, r] of Object.entries(reads))
      if (key.startsWith('view ')) reads[key] = { ...(r as { body: unknown }), body: withoutUse((r as { body: unknown }).body, uses) };
    // §58ZA (VC-X-134, decided 2026-12-31): each property's file answers its two FULL_RENT statements in `useStatements`,
    // additively; checked and removed before the ids are named, as `use`.
    for (const [key, r] of Object.entries(reads)) {
      if (!key.startsWith('export ')) continue;
      const { useStatements, ...rest } = (r as { body: { useStatements: { year: number; status: string; periods: { use: string }[] }[] } }).body;
      expect(
        useStatements.map((u) => [u.year, u.status, u.periods.map((x) => x.use)]),
        key,
      ).toEqual([
        [2027, 'VALID', ['FULL_RENT']],
        [2028, 'VALID', ['FULL_RENT']],
      ]);
      reads[key] = { ...(r as object), body: rest };
      uses.count += 1;
    }
    // VC-X-149 (Amendment of 2027-01-01, rule 9, after this record): each Loan of a file answers `borrowerPeriods`,
    // additively; without a dated change the one period from `startDate` with the Loan's list. Checked and removed before
    // the ids are named, as `useStatements`.
    const periods = { count: 0 };
    for (const [key, r] of Object.entries(reads)) {
      if (!key.startsWith('export ')) continue;
      type Exported = { loan: { loanId: string; startDate: string; borrowerPartyIds: string[] }; borrowerPeriods: Record<string, unknown>[] };
      const body = (r as { body: { loans: Exported[] } }).body;
      const loans = body.loans.map(({ borrowerPeriods, ...rest }) => {
        expect(
          borrowerPeriods.map((p) => [p['loanId'], p['status'], p['validFrom'], p['validUntil'], p['borrowerPartyIds'], p['reason'], p['version']]),
          key,
        ).toEqual([[rest.loan.loanId, 'VALID', rest.loan.startDate, null, rest.loan.borrowerPartyIds, null, 1]]);
        periods.count += 1;
        return rest;
      });
      reads[key] = { ...(r as object), body: { ...body, loans } };
    }
    expect(periods.count).toBeGreaterThan(0);
    const now = normalize(reads, names);

    if (RECORD) {
      writeFileSync(golden, `${JSON.stringify(now, null, 2)}\n`);
      return;
    }
    const seen = { count: 0 };
    const levels = { count: 0 };
    const instalments = { count: 0 };
    const special = { count: 0 };
    const after = Object.fromEntries(
      Object.entries(withoutNewNulls(now, seen) as Record<string, { status: number; body: unknown }>).map(([key, r]) => [
        key,
        key.startsWith('view ')
          ? { ...r, body: withoutItemFlagLevels(r.body, levels) }
          : key.startsWith('payments ') && r.status === 200
            ? { ...r, body: withoutSpecialRepayments(withoutInstalments(r.body, instalments), special) }
            : key.startsWith('debt ') && r.status === 200
              ? { ...r, body: withoutSpecialRepayments(r.body, special) }
              : r,
      ]),
    );
    // VC-X-146 (§58D Amendment of 2026-12-27, Entscheidung des Projektinhabers, 2026-12-27): the record's owner figures of
    // P1 moved explicitly, by a patch of only those values: every Loan's borrowers are O1 and O3, so O1 receives P1's whole
    // part (2027 205.00, 2028 225.00; before: O1 and O2 102.50 and 112.50 each) and O2 nothing; P3's L1 item carries
    // LOAN_BORROWER_NOT_OWNER for O1, who owns none of L1's PropertyReferences (rule 6 as decided on the code PR).
    const before = JSON.parse(readFileSync(golden, 'utf8')) as Record<string, unknown>;
    expect(Object.keys(after)).toEqual(Object.keys(before));
    for (const key of Object.keys(before)) expect((after as Record<string, unknown>)[key], key).toEqual(before[key]);
    // The new fields are answered (as null) on the sets, the items, the segments, Financing and the export.
    expect(seen.count).toBeGreaterThan(50);
    // The item flags of the views carry their level (the price key's flag on the Loan items among them).
    expect(levels.count).toBeGreaterThan(0);
    // Every view answers its block `use` and every property file its `useStatements` (§58ZA), the fixture's FULL_RENT years.
    expect(uses.count).toBe(Object.keys(before).filter((k) => k.startsWith('view ') || k.startsWith('export ')).length);
    // Every payments read answers its instalments (§58Y Part C).
    expect(instalments.count).toBe(Object.entries(before).filter(([k, r]) => k.startsWith('payments ') && (r as { status: number }).status === 200).length);
    // Every payments and debt read answers the special repayments' fields (VC-X-164).
    expect(special.count).toBeGreaterThan(0);
    // The record itself proves its case: the odd cent, the part change's fingerprint, the price key's flag, the VOID set.
    const text = JSON.stringify(before);
    for (const needle of ['"amount":"33.34"', 'PROPERTY_PART_CHANGED', 'changeFingerprint', 'LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY', '"status":"VOID"'])
      expect(text, needle).toContain(needle);
  });
});
