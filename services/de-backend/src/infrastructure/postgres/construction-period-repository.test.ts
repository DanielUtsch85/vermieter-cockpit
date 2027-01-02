import { sha256Fingerprinter as fingerprinter } from '../hashing/index.js';
import { Kysely, PostgresDialect, type CompiledQuery } from 'kysely';
import { describe, expect, it } from 'vitest';
import { TAX_RULES } from '../../domains/tax-rules/index.js';
import { buildTaxYearView, type TaxYearView } from '../../domains/taxation/index.js';
import { capitalizedItemsIn } from './capitalized-items.js';
import { REALM, OTHER_REALM, actor, databaseUrl, day, facts, useConstructionDatabase } from './construction-period.test-support.js';
import type { Database } from './schema.js';
import { PostgresTaxClassificationRepository } from './tax-classification-repository.js';
import { capitalizedSources, taxYearSnapshot } from './tax-year-reads.js';
import { readTaxYearHeld } from './tax-year-reads.test-support.js';

/**
 * VC-X-36 persistence (api-design.md §59E): the record's commands with their AuditRecords, idempotency, `If-Match` and
 * Realm isolation; the lock of the §59E amendment (VC-X-36 follow-up) before a classification's record checks, each
 * refusal leaving cash, classification and record unchanged; the classifications stored before the lock (`stored`); the two disjoint reads of the capitalised sources (a PropertyReference's split and a Loan's split
 * each once, P's part per PropertyReference, a classification superseded twice one source); the adapter refusing a
 * source read twice; the view's one snapshot; the plans of the new queries (the pattern of `tax-year-depreciation.test.ts`).
 * Synthetic data.
 */
const today = day('2029-10-15');

describe.skipIf(databaseUrl === undefined)('construction-period records and capitalised Loan interest (§59E)', () => {
  const ctx = useConstructionDatabase('construction_period_repository_test');
  const viewOf = async (pr: string, year: number, ownerPartyId: string | null = null): Promise<TaxYearView> => {
    const read = await ctx.classifications.readTaxYear(pr, REALM, year, ownerPartyId, today);
    if (read === undefined) throw new Error('no PropertyReference');
    const outcome = buildTaxYearView(read, { year, ownerPartyId, today, registry: TAX_RULES, fingerprinter });
    if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
    return outcome.view;
  };
  const sourcesOf = (pr: string, realm = REALM) =>
    taxYearSnapshot(ctx.db, (trx) => capitalizedItemsIn(trx, realm, pr, today, (t, r, p, d, also) => capitalizedSources(t, TAX_RULES, r, p, d, also)));
  const audit = async (id: string) =>
    (await ctx.pool.query(`SELECT action, previous_version, new_version FROM audit_record WHERE entity_id = $1 ORDER BY occurred_at, id`, [id])).rows;

  it('create, find, list, amend (a changed fact resets), confirm, void: AuditRecords, If-Match, idempotency, Realm isolation', async () => {
    const [p1, p2] = [await ctx.propertyReference(), await ctx.propertyReference()];
    const { loanId } = await ctx.loan([[p1, 1n, 1n]]);
    const key = { key: 'cpi-1', fingerprint: 'f1' };
    const created = await ctx.records.create(facts([p2, p1], { loanId }), actor, key);
    if (created.kind !== 'CREATED') throw new Error(created.kind);
    const r = created.record;
    expect([r.propertyReferenceIds, r.reviewState, r.status, r.version, r.loanId]).toEqual([[p1, p2].sort(), 'UNREVIEWED', 'VALID', 1, loanId]);
    expect(await ctx.records.create(facts([p1], { loanId }), actor, key)).toEqual({ kind: 'REPLAYED', record: r });
    expect((await ctx.records.create(facts([p1], { loanId }), actor, { key: 'cpi-1', fingerprint: 'f2' })).kind).toBe('IDEMPOTENCY_CONFLICT');
    expect((await ctx.records.create(facts([p1], { loanId: (await ctx.loan(null, '2028-01-01', OTHER_REALM)).loanId }), actor)).kind).toBe('LOAN_NOT_FOUND');
    expect((await ctx.records.create(facts([await ctx.propertyReference(OTHER_REALM)]), actor)).kind).toBe('PROPERTY_REFERENCE_NOT_FOUND');

    const confirmed = await ctx.records.confirm(r.id, REALM, { reviewState: 'CONFIRMED', advisorPartyId: null }, actor, [1]);
    expect(confirmed).toMatchObject({ kind: 'CHANGED', changed: true, record: { reviewState: 'CONFIRMED', version: 2 } });
    expect(await ctx.records.amend(r.id, REALM, { notes: 'Bauvertrag nachgereicht' }, actor, [1])).toMatchObject({
      kind: 'VERSION_CONFLICT',
      currentVersion: 2,
    });
    // notes keep the confirmation; the funds share resets it (never carried under an old confirmation).
    expect(await ctx.records.amend(r.id, REALM, { notes: 'Bauvertrag nachgereicht' }, actor, [2])).toMatchObject({
      record: { reviewState: 'CONFIRMED', version: 3 },
    });
    const amended = await ctx.records.amend(r.id, REALM, { buildingFundsShare: { numerator: 4n, denominator: 5n }, propertyReferenceIds: [p1] }, actor);
    expect(amended).toMatchObject({
      kind: 'CHANGED',
      record: { reviewState: 'UNREVIEWED', propertyReferenceIds: [p1], buildingFundsShare: { numerator: 4n, denominator: 5n } },
    });
    const advisor = await ctx.party('Steuerberaterin (synthetisch)');
    expect(await ctx.records.confirm(r.id, REALM, { reviewState: 'ADVISOR_CONFIRMED', advisorPartyId: advisor }, actor)).toMatchObject({
      record: { reviewState: 'ADVISOR_CONFIRMED', advisorPartyId: advisor },
    });
    expect((await ctx.records.confirm(r.id, REALM, { reviewState: 'ADVISOR_CONFIRMED', advisorPartyId: await ctx.party('X', OTHER_REALM) }, actor)).kind).toBe(
      'PARTY_NOT_FOUND',
    );
    expect((await ctx.records.amend(r.id, OTHER_REALM, { notes: 'x' }, actor)).kind).toBe('NOT_FOUND');
    expect(await ctx.records.find(r.id, OTHER_REALM)).toBeUndefined();
    expect(await ctx.records.list(OTHER_REALM, {})).toEqual([]);
    expect((await ctx.records.list(REALM, { propertyReferenceId: p2 })).map((x) => x.id)).not.toContain(r.id);
    expect((await ctx.records.list(REALM, { loanId, propertyReferenceId: p1 })).map((x) => x.id)).toEqual([r.id]);
    expect(await ctx.records.void(r.id, REALM, 'doppelt erfasst', actor)).toMatchObject({ record: { status: 'VOID', voidReason: 'doppelt erfasst' } });
    expect((await ctx.records.amend(r.id, REALM, { notes: 'x' }, actor)).kind).toBe('RECORD_VOID');
    expect((await ctx.records.void(r.id, REALM, 'nochmal', actor)).kind).toBe('RECORD_VOID');
    expect((await audit(r.id)).map((a) => a.action)).toEqual(['CREATED', 'CONFIRMED', 'AMENDED', 'AMENDED', 'CONFIRMED', 'VOIDED']);
  });

  it('the lock before the record checks through the repository (§59E amendment): every capitalisation of interest refused, the record checks still reached on another split; nothing changed', async () => {
    const [pr, elsewhere] = [await ctx.propertyReference(), await ctx.propertyReference()];
    const { loanId } = await ctx.loan([[pr, 1n, 1n]]);
    const other = await ctx.loan([[pr, 1n, 1n]]);
    const {
      splitIds: [interest, repair, onPr],
    } = await ctx.booked(
      [
        ctx.split('100.00', 'LOAN_INTEREST', { loanId }),
        ctx.split('70.00', 'MAINTENANCE', { propertyReferenceId: pr }),
        ctx.split('30.00', 'LOAN_INTEREST', { propertyReferenceId: pr }),
      ],
      '2028-03-31',
    );
    const record = await ctx.record(facts([pr], { loanId }), false);
    const valid = await ctx.record(facts([pr], { loanId }));
    const deductible = await ctx.record(facts([pr], { loanId, advanceExpenseDeductible: true }));
    const ofOther = await ctx.record(facts([elsewhere], { loanId: other.loanId }));
    const voided = await ctx.record(facts([pr], { loanId }));
    await ctx.records.void(voided.id, REALM, 'falsch', actor);
    const foreign = await ctx.record({ ...facts([await ctx.propertyReference(OTHER_REALM)]), mreRealmId: OTHER_REALM }, false);
    const state = async () => ({
      cash: (await ctx.pool.query(`SELECT to_jsonb(s) AS r FROM transaction_split s WHERE id = ANY($1)`, [[interest, onPr]])).rows,
      classifications: (await ctx.pool.query(`SELECT count(*)::int AS n FROM tax_classification`)).rows,
      records: (await ctx.pool.query(`SELECT id, version FROM construction_period_interest ORDER BY id`)).rows,
    });
    const before = await state();
    // No record, a valid one, an unconfirmed, a deductible, another Loan's, a void, an unknown and another Realm's: the same answer.
    for (const id of [null, valid.id, record.id, deductible.id, ofOther.id, voided.id, '0000cccc-0000-4000-8000-00000000ffff', foreign.id]) {
      expect(await ctx.classify(interest as string, { constructionPeriodInterestId: id })).toMatchObject({
        kind: 'TREATMENT_NOT_ALLOWED',
        reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED',
        categoryType: 'FINANCING',
      });
    }
    // The line does not avoid it (FINANCING_COSTS, MAINTENANCE on a LOAN_INTEREST split), nor booking it on the PropertyReference.
    expect(await ctx.classify(interest as string, { taxCategory: 'FINANCING_COSTS', constructionPeriodInterestId: valid.id })).toMatchObject({
      kind: 'TREATMENT_NOT_ALLOWED',
      reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED',
    });
    expect(await ctx.classify(interest as string, { taxCategory: 'MAINTENANCE' })).toMatchObject({
      kind: 'TREATMENT_NOT_ALLOWED',
      reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED',
    });
    expect(await ctx.classify(onPr as string, {})).toMatchObject({ kind: 'TREATMENT_NOT_ALLOWED', reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED' });
    // `allowed` is the category's treatments without CAPITALIZED.
    const refused = await ctx.classify(interest as string, {});
    expect('allowed' in refused && refused.allowed).not.toContain('CAPITALIZED');
    // A split that is not interest still reaches the record checks (§59E check 3).
    expect(await ctx.classify(repair as string, { taxCategory: 'MAINTENANCE', constructionPeriodInterestId: valid.id })).toMatchObject({
      kind: 'CONSTRUCTION_PERIOD_INTEREST_MISMATCH',
    });
    expect(await state()).toEqual(before);
    // Counter-check: DEDUCTIBLE on the same split is accepted, without a record link.
    const created = await ctx.classify(interest as string, { treatment: 'DEDUCTIBLE' });
    expect(created).toMatchObject({ kind: 'CREATED', classification: { treatment: 'DEDUCTIBLE', constructionPeriodInterestId: null } });
    expect((await ctx.records.find(valid.id, REALM))?.classifications).toEqual([]);
  });

  it('the two reads are disjoint: a PropertyReference’s and a Loan’s split of one Transaction each once; P’s part per PropertyReference; superseded twice, one source', async () => {
    const [p1, p2] = [await ctx.propertyReference(), await ctx.propertyReference()];
    const [a, b, c] = [await ctx.party('A'), await ctx.party('B'), await ctx.party('C')];
    await ctx.owner(p1, a, [3, 5]);
    await ctx.owner(p1, b, [2, 5]);
    await ctx.owner(p2, c, [1, 1]);
    const { loanId } = await ctx.loan([
      [p1, 3n, 5n],
      [p2, 2n, 5n],
    ]);
    const loanRecord = await ctx.record(facts([p1, p2], { loanId }));
    const prRecord = await ctx.record(facts([p1]));
    const first = await ctx.booked(
      [ctx.split('500.00', 'LOAN_INTEREST', { loanId }), ctx.split('40.00', 'LOAN_INTEREST', { propertyReferenceId: p1 })],
      '2028-03-31',
    );
    const second = await ctx.booked([ctx.split('450.01', 'LOAN_INTEREST', { loanId })], '2028-06-30');
    const [loanSplit, prSplit] = first.splitIds as [string, string];
    const later = second.splitIds[0] as string;
    await ctx.stored(loanSplit, loanRecord.id);
    await ctx.stored(prSplit, prRecord.id);
    // Superseded twice: still one source.
    const deductible = await ctx.classify(later, { treatment: 'DEDUCTIBLE', constructionPeriodInterestId: loanRecord.id });
    if (deductible.kind !== 'CREATED') throw new Error(deductible.kind);
    const again = await ctx.classify(later, { treatment: 'DEDUCTIBLE', supersedes: deductible.classification.id });
    if (again.kind !== 'CREATED') throw new Error(again.kind);
    await ctx.stored(later, loanRecord.id, again.classification.id);

    const ofP1 = await sourcesOf(p1);
    // The PropertyReference's own splits first, then the Loans' (two disjoint reads), each once.
    expect(ofP1.map((i) => [i.sourceId, i.lineAmount.amount, i.loan?.share ?? null, i.constructionPeriodInterestId])).toEqual([
      [prSplit, '40.00', null, prRecord.id],
      [loanSplit, '300.00', '3/5', loanRecord.id],
      [later, '270.01', '3/5', loanRecord.id],
    ]);
    // VC-X-148 (§59E "Amendment of 2026-12-28"): the Loan's only borrower owns nothing, so P1's part goes to NOT_OWNED
    // (before: A 162.01, B 108.00 by the Ownership shares).
    expect(ofP1.find((i) => i.sourceId === later)?.parts.map((p) => [p.participant, p.amount.amount])).toEqual([['NOT_OWNED', '270.01']]);
    const ofP2 = await sourcesOf(p2);
    expect(ofP2.map((i) => [i.sourceId, i.lineAmount.amount])).toEqual([
      [loanSplit, '200.00'],
      [later, '180.00'],
    ]);
    // Over both buildings the Loan's splits once: 950.01.
    const loanTotal = [...ofP1, ...ofP2].filter((i) => i.loan !== null && i.loan !== undefined).reduce((s, i) => s + Number(i.lineAmount.amount), 0);
    expect(loanTotal.toFixed(2)).toBe('950.01');
    // The adapter refuses a source read twice (a constructed reader breaking 0027), never two components.
    await expect(
      taxYearSnapshot(ctx.db, async (trx) =>
        capitalizedItemsIn(trx, REALM, p1, today, async (t, r, p, d, also) => {
          const read = await capitalizedSources(t, TAX_RULES, r, p, d, also);
          return [...read, read[0] as (typeof read)[number]];
        }),
      ),
    ).rejects.toThrow(/read twice/);
    // A set appended from a later validFrom (P1 1/1) leaves the parts by the booking date's set unchanged.
    await ctx.appendSet(loanId, [[p1, 1n, 1n]], '2029-01-01');
    expect((await sourcesOf(p1)).map((i) => i.lineAmount.amount)).toEqual(['40.00', '300.00', '270.01']);
    expect((await sourcesOf(p2)).map((i) => i.lineAmount.amount)).toEqual(['200.00', '180.00']);
    // Realm isolation: another Realm reads nothing of P1.
    expect(await sourcesOf(p1, OTHER_REALM)).toEqual([]);
  });

  it('VC-X-148: the Loan read carries its borrowers; the owners’ parts follow them per PropertyReference (edge case 7); a borrower amend moves them; Realm isolation', async () => {
    const [p1, p2] = [await ctx.propertyReference(), await ctx.propertyReference()];
    const [a, b, c] = [await ctx.party('A'), await ctx.party('B'), await ctx.party('C')];
    await ctx.owner(p1, a, [3, 5]);
    await ctx.owner(p1, b, [2, 5]);
    await ctx.owner(p2, c, [1, 1]);
    // Borrowers B and C: A, an owner of P1, is none; C owns only P2.
    const { loanId } = await ctx.loan(
      [
        [p1, 3n, 5n],
        [p2, 2n, 5n],
      ],
      '2028-01-01',
      REALM,
      [b, c],
    );
    const loanRecord = await ctx.record(facts([p1, p2], { loanId }));
    const {
      splitIds: [s],
    } = await ctx.booked([ctx.split('500.00', 'LOAN_INTEREST', { loanId })], '2028-03-31');
    await ctx.stored(s as string, loanRecord.id);
    const partsOf = async (pr: string, realm = REALM) =>
      (await sourcesOf(pr, realm)).map((i) => [i.lineAmount.amount, i.parts.map((p) => [p.participant, p.amount.amount])]);
    expect(await partsOf(p1)).toEqual([['300.00', [[b, '300.00']]]]);
    expect(await partsOf(p2)).toEqual([['200.00', [[c, '200.00']]]]);
    // A borrower amend (all of P1's owners borrowers): the parts by the Ownership shares again, in every year read.
    await ctx.pool.query(`UPDATE loan SET borrower_party_ids = $2, version = version + 1 WHERE id = $1`, [loanId, [a, b, c]]);
    expect(await partsOf(p1)).toEqual([
      [
        '300.00',
        [
          [a, '180.00'],
          [b, '120.00'],
        ],
      ],
    ]);
    expect(await partsOf(p1, OTHER_REALM)).toEqual([]);
  });

  it('VC-X-149 (rule 8): the component’s owner parts read the borrowers of the period valid on the booking date, as the view’s item does', async () => {
    const p1 = await ctx.propertyReference();
    const [a, b] = [await ctx.party('A'), await ctx.party('B')];
    await ctx.owner(p1, a, [1, 2]);
    await ctx.owner(p1, b, [1, 2]);
    const { loanId } = await ctx.loan([[p1, 1n, 1n]], '2028-01-01', REALM, [a, b]);
    const loanRecord = await ctx.record(facts([p1], { loanId }));
    const {
      splitIds: [march],
    } = await ctx.booked([ctx.split('400.00', 'LOAN_INTEREST', { loanId })], '2028-03-31');
    const {
      splitIds: [september],
    } = await ctx.booked([ctx.split('200.00', 'LOAN_INTEREST', { loanId })], '2028-09-30');
    await ctx.stored(march as string, loanRecord.id);
    await ctx.stored(september as string, loanRecord.id);
    // A dated change past the repository (the period, then the mirror): B released from 2028-07-01.
    await ctx.inTransaction(async (c) => {
      await c.query(
        `INSERT INTO loan_borrower_period (mre_realm_id, loan_id, status, valid_from, borrower_party_ids, reason, created_by)
         VALUES ($1, $2, 'VALID', '2028-07-01', ARRAY[$3]::uuid[], 'Entlassung aus der Mithaft (synthetisch)', 'x')`,
        [REALM, loanId, a],
      );
      await c.query(`UPDATE loan SET borrower_party_ids = ARRAY[$2]::uuid[], version = version + 1 WHERE id = $1`, [loanId, a]);
    });
    const byId = (pairs: string[][]) => pairs.sort((x, y) => (x[0] as string).localeCompare(y[0] as string));
    const component = Object.fromEntries((await sourcesOf(p1)).map((i) => [i.sourceId, byId(i.parts.map((p) => [p.participant, p.amount.amount]))]));
    expect(component).toEqual({
      [march as string]: byId([
        [a, '200.00'],
        [b, '200.00'],
      ]),
      [september as string]: [[a, '200.00']],
    });
    // The view's capitalised items agree: B's part is the March half only.
    const v = await viewOf(p1, 2028);
    expect([v.capitalized.total.amount, (v.owners ?? []).map((o) => [o.ownerPartyId, o.capitalized.total.amount])]).toEqual([
      '600.00',
      byId([
        [a, '400.00'],
        [b, '200.00'],
      ]),
    ]);
  });

  it('a classification stored before 0055 (no record) stays readable and flagged CONSTRUCTION_PERIOD_INTEREST_MISSING; a confirmed record without a building: NO_COMPONENT', async () => {
    const pr = await ctx.propertyReference();
    await ctx.owner(pr, await ctx.party('Eigentümerin'), [1, 1]);
    const { loanId } = await ctx.loan([[pr, 1n, 1n]]);
    const {
      splitIds: [old, current],
    } = await ctx.booked([ctx.split('100.00', 'LOAN_INTEREST', { loanId }), ctx.split('50.00', 'LOAN_INTEREST', { loanId })], '2028-03-31');
    // As stored before 0055: the guard did not exist yet.
    await ctx.pool.query(`ALTER TABLE tax_classification DISABLE TRIGGER tax_classification_construction_period`);
    try {
      await ctx.pool.query(
        `INSERT INTO tax_classification (mre_realm_id, source_type, transaction_split_id, tax_category, treatment, review_state, rule_code, rule_version, created_by)
         VALUES ($1, 'TRANSACTION_SPLIT', $2, 'LOAN_INTEREST', 'CAPITALIZED', 'USER_CONFIRMED', 'DE_CATEGORY_DEFAULTS', 1, 'x')`,
        [REALM, old],
      );
    } finally {
      await ctx.pool.query(`ALTER TABLE tax_classification ENABLE TRIGGER tax_classification_construction_period`);
    }
    const record = await ctx.record(facts([pr], { loanId }));
    await ctx.stored(current as string, record.id);
    const v = await viewOf(pr, 2028);
    const reasons = Object.fromEntries(
      v.capitalized.items.map((i) => [
        i.sourceId,
        (i.flags.find((f) => f.code === 'LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS')?.details as { reason?: string })?.reason,
      ]),
    );
    expect(reasons).toEqual({ [old as string]: 'CONSTRUCTION_PERIOD_INTEREST_MISSING', [current as string]: 'NO_COMPONENT' });
    expect(v.review.final).toBe(false);
  });

  it('concurrency: a classification’s create waits on a void of its record in progress and is then refused (VOID); a create first holds the void back', async () => {
    const pr = await ctx.propertyReference();
    const { loanId } = await ctx.loan([[pr, 1n, 1n]]);
    const {
      splitIds: [first, second],
    } = await ctx.booked([ctx.split('100.00', 'LOAN_INTEREST', { loanId }), ctx.split('50.00', 'LOAN_INTEREST', { loanId })], '2028-03-31');
    const record = await ctx.record(facts([pr], { loanId }));
    const waiting = async (text: string) => {
      const deadline = Date.now() + 5_000;
      for (;;) {
        const { rows } = await ctx.pool.query(`SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE $1`, [`%${text}%`]);
        if (rows.length > 0) return;
        if (Date.now() > deadline) throw new Error('not waiting');
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    };
    // The void in progress holds the record's row: the create waits, then sees VOID.
    const holder = await ctx.pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(`UPDATE construction_period_interest SET status = 'VOID', voided_at = now(), void_reason = 'x', version = version + 1 WHERE id = $1`, [
        record.id,
      ]);
      // DEDUCTIBLE naming a record still takes the record's checks (the lock refuses CAPITALIZED only).
      const create = ctx.classify(first as string, { treatment: 'DEDUCTIBLE', constructionPeriodInterestId: record.id });
      await waiting('construction_period_interest');
      await holder.query('COMMIT');
      expect((await create).kind).toBe('CONSTRUCTION_PERIOD_INTEREST_VOID');
    } finally {
      holder.release();
    }
    // The other order: a create in progress (its no-op on the record written) holds the void back until it commits.
    const other = await ctx.record(facts([pr], { loanId }));
    const creator = await ctx.pool.connect();
    try {
      await creator.query('BEGIN');
      await creator.query(`UPDATE construction_period_interest SET version = version WHERE id = $1`, [other.id]);
      const voiding = ctx.records.void(other.id, REALM, 'falsch', actor);
      await waiting('construction_period_interest');
      await creator.query(
        `INSERT INTO tax_classification (mre_realm_id, source_type, transaction_split_id, tax_category, treatment, review_state, rule_code, rule_version, created_by,
           construction_period_interest_id, treatment_rule_code, treatment_rule_version)
         VALUES ($1, 'TRANSACTION_SPLIT', $2, 'LOAN_INTEREST', 'CAPITALIZED', 'USER_CONFIRMED', 'DE_CATEGORY_DEFAULTS', 1, 'x', $3, 'DE_CONSTRUCTION_PERIOD_INTEREST', 1)`,
        [REALM, second, other.id],
      );
      await creator.query('COMMIT');
      expect((await voiding).kind).toBe('CHANGED');
    } finally {
      creator.release();
    }
    // The classification committed before the void names a record now VOID: no source (RECORD_VOID).
    expect((await ctx.records.find(other.id, REALM))?.classifications.map((c) => c.splitId)).toEqual([second]);
  });

  it(
    'the plans of the second read of Loan interest and of the construction-period conditions inside the view snapshot use their indexes',
    { timeout: 60_000 },
    async () => {
      const pr = await ctx.propertyReference();
      await ctx.owner(pr, await ctx.party('Eigentümerin'), [1, 1]);
      const { loanId } = await ctx.loan([[pr, 1n, 1n]]);
      const record = await ctx.record(facts([pr], { loanId }));
      const {
        splitIds: [split],
      } = await ctx.booked([ctx.split('100.00', 'LOAN_INTEREST', { loanId })], '2028-03-31');
      await ctx.stored(split as string, record.id);
      // Real statistics: 3,000 classifications of repairs on another PropertyReference, naming no record (as the §58D plans).
      const other = await ctx.propertyReference();
      const giro = (await ctx.pool.query(`SELECT id FROM financial_account WHERE mre_realm_id = $1 LIMIT 1`, [REALM])).rows[0].id as string;
      await ctx.pool.query(
        `WITH t AS (INSERT INTO ledger_transaction (mre_realm_id, financial_account_id, amount, currency, direction, booking_date, provenance, status, created_by)
         SELECT $1, $2, 1, 'EUR', 'OUTFLOW', date '2027-03-01' + (g % 200), 'MANUAL', 'UNREVIEWED', 'x' FROM generate_series(1, 3000) g RETURNING id)
       INSERT INTO transaction_split (transaction_id, mre_realm_id, position, amount, currency, financial_category_id, property_reference_id, created_by)
       SELECT t.id, $1, 1, 1, 'EUR', (SELECT id FROM financial_category WHERE code = 'MAINTENANCE'), $3, 'x' FROM t`,
        [REALM, giro, other],
      );
      await ctx.pool.query(
        `UPDATE ledger_transaction SET status = 'CONFIRMED', confirmed_at = now(), confirmed_by = 'x', version = version + 1
        WHERE status = 'UNREVIEWED' AND id IN (SELECT transaction_id FROM transaction_split WHERE property_reference_id = $1)`,
        [other],
      );
      await ctx.pool.query(
        `INSERT INTO tax_classification (mre_realm_id, source_type, transaction_split_id, tax_category, treatment, review_state, rule_code, rule_version, created_by)
       SELECT $1, 'TRANSACTION_SPLIT', s.id, 'MAINTENANCE', 'DEDUCTIBLE', 'USER_CONFIRMED', 'DE_CATEGORY_DEFAULTS', 1, 'x' FROM transaction_split s WHERE s.property_reference_id = $2`,
        [REALM, other],
      );
      await ctx.pool.query('ANALYZE');
      const sent: CompiledQuery[] = [];
      const logged = new Kysely<Database>({ dialect: new PostgresDialect({ pool: ctx.pool }), log: (e) => void (e.level === 'query' && sent.push(e.query)) });
      await new PostgresTaxClassificationRepository(logged).readTaxYear(pr, REALM, 2028, null, today);
      /** The plan of the first statement sent that matches, with seq scans off; `without` drops an index in a rolled-back transaction. */
      const planOf = async (match: (sql: string) => boolean, without?: string) => {
        const query = sent.find((q) => match(q.sql));
        if (query === undefined) throw new Error('query not sent');
        const client = await ctx.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL enable_seqscan = off');
          if (without !== undefined) await client.query(`DROP INDEX ${without}`);
          return JSON.stringify((await client.query(`EXPLAIN (FORMAT JSON) ${query.sql}`, [...query.parameters])).rows[0]['QUERY PLAN']);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      // (a) The second read: the Loans' interest splits of the Loans whose VALID sets name P, every year.
      const loanRead = (q: string) => q.includes('"la"."property_reference_id" = $') && q.includes('"c"."code" = $') && q.includes('"treatment" = $');
      const loanPlan = await planOf(loanRead);
      expect(loanPlan).toContain('transaction_split_loan_idx');
      // The entries by the PropertyReference (0026's loan_allocation_property_reference_idx) or, from the set side, by the
      // unique (set_id, property_reference_id) of 0026: whichever the planner prices lower (as §58D's plans).
      expect(loanPlan).toMatch(/"loan_allocation_(property_reference_idx|property)"/);
      // (b) The conditions: the current classification of each split, the current classifications naming a record, and the
      // interest of the split's Transaction (the record and its PropertyReferences are read by their primary keys).
      const links = (q: string) => q.includes('"construction_period_interest_id" from "tax_classification"') && q.includes('"superseded_at" is null');
      // By the split (the current classification's unique index, or the history's by split): never a scan of the table.
      expect(await planOf(links)).toMatch(/"tax_classification_(current|split_idx)"/);
      const naming = (q: string) => q.includes('"tc"."construction_period_interest_id" in');
      // The current classifications naming the records (0055's partial index for exactly this read).
      expect(await planOf(naming)).toContain('tax_classification_construction_period_current');
      const transactionInterest = (q: string) => q.includes('select "s"."id", "s"."transaction_id", "s"."loan_id", "s"."property_reference_id", "c"."code"');
      expect(await planOf(transactionInterest)).toContain('transaction_split_position_key');
      // Counter-checks: without the index the plan names it no more (the assertions above are not vacuous).
      expect(await planOf(loanRead, 'transaction_split_loan_idx')).not.toContain('transaction_split_loan_idx');
      const dropped = 'tax_classification_construction_period_current';
      expect(await planOf(naming, dropped)).not.toContain(dropped);
    },
  );

  it('one snapshot: a record confirmed between the view’s own reads and the AfA’s is seen by neither', async () => {
    const pr = await ctx.propertyReference();
    await ctx.owner(pr, await ctx.party('Eigentümerin'), [1, 1]);
    const { loanId } = await ctx.loan([[pr, 1n, 1n]]);
    const {
      splitIds: [split],
    } = await ctx.booked([ctx.split('100.00', 'LOAN_INTEREST', { loanId })], '2028-03-31');
    const record = await ctx.record(facts([pr], { loanId }), false);
    await ctx.stored(split as string, record.id);
    const read = await readTaxYearHeld(
      ctx.pool,
      async () => {
        expect((await ctx.records.confirm(record.id, REALM, { reviewState: 'CONFIRMED', advisorPartyId: null }, actor)).kind).toBe('CHANGED');
      },
      TAX_RULES,
      pr,
      REALM,
      2028,
      null,
      today,
    );
    if (read === undefined) throw new Error('no read');
    expect(read.interest?.get(split as string)?.record?.reviewState).toBe('UNREVIEWED');
    const outcome = buildTaxYearView(read, { year: 2028, ownerPartyId: null, today, registry: TAX_RULES, fingerprinter });
    if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
    expect(outcome.view.capitalized.items[0]?.flags.find((f) => f.code === 'LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS')?.details).toMatchObject({
      reason: 'RECORD_NOT_CONFIRMED',
    });
    // After it: the record is confirmed, the source counts (no building: NO_COMPONENT).
    expect((await viewOf(pr, 2028)).capitalized.items[0]?.flags.find((f) => f.code === 'LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS')?.details).toMatchObject({
      reason: 'NO_COMPONENT',
    });
  });
});
