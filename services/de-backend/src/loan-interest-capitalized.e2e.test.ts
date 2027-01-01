import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { recordFingerprint } from './application/index.js';
import { createDatabase } from './infrastructure/postgres/database.js';
import { PostgresConstructionPeriodInterestRepository } from './infrastructure/postgres/construction-period-interest-repository.js';
import { day } from './infrastructure/postgres/construction-period.test-support.js';
import { PROPERTIES, REALM_A, REALM_B, codes, databaseUrl, eur, useAcc8, type Json } from './phase-8-acceptance.test-support.js';
import { stageAudit } from './infrastructure/postgres/audit-stage.test-support.js';

/**
 * VC-X-36 end to end (api-design.md §59E "Tests the implementation must have", the example), through the HTTP API against
 * PostgreSQL on ACC8's support module (ACC8 itself unchanged): ACC8's building on P1 (A `3/5`, B `2/5` from 2026-07-01,
 * 2 %) and a second building on P2 (C `1/1`); a Loan L set `MANUAL` P1 `3/5`, P2 `2/5` (from 2026-07-01, so it also
 * covers the counter-check's interest of 2026); a construction-period record R naming L, P1 and P2. The owner's
 * counter-check on 2026 (final but for the Loan item; then held only by the component's own flags), the example of
 * 2028 literally (P1 300.00 and 270.01, P2 200.00 and 180.00, 950.01 once), the variant "R naming P1 only", the
 * refusal without a record and Realm isolation. Synthetic figures; the clock is set explicitly.
 *
 * Since the §59E amendment (VC-X-36 follow-up, Entscheidung des Projektinhabers, 2026-12-18 and 2026-12-21) the API
 * refuses a record's create and `/confirm` and every capitalisation of interest (`422 TREATMENT_NOT_ALLOWED`, reason
 * `LOAN_INTEREST_CAPITALIZATION_EXCLUDED`): the test asserts those refusals and builds R, its confirmations and the
 * capitalised classifications past the API, as stored before the lock; the reads, the amend, the figures and the
 * isolation are asserted through the API as before.
 */
describe.skipIf(databaseUrl === undefined)('capitalised Loan interest in the AfA basis (§59E) end to end', () => {
  const api = useAcc8('loan_interest_capitalized_e2e');
  const { at, post, get, call, json, view, schedule, record, classify, booked } = api;
  const notInBasis = (v: Json, splitId: string) =>
    v.capitalized.items.find((i: Json) => i.sourceId === splitId)?.flags.find((f: Json) => f.code === 'LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS')?.details;
  const componentOf = (s: Json, splitId: string) => s.components.find((c: Json) => c.componentId === `TRANSACTION_SPLIT:${splitId}`);
  const yearOf = (c: Json, year: number) => c.years.find((y: Json) => y.year === year);
  const cpi = (path: string, body: unknown, version: number, status = 200) =>
    post(`/construction-period-interest/${path}`, body, status, { headers: { 'if-match': `"${version}"` } });
  const actor = { actorType: 'USER', actorId: 'e2e@example.com' } as const;
  const records = () => new PostgresConstructionPeriodInterestRepository(createDatabase(api.pool()));
  const EXCLUDED = 'Darlehenszinsen werden in diesem Bestand nicht aktiviert (Entscheidung des Projektinhabers, 2026-12-18, zu Frage 23).';
  /** A record's confirmation as before the lock (the repository); the API refuses it now. */
  const confirmPast = async (id: string) => {
    const done = await records().confirm(id, REALM_A, { reviewState: 'CONFIRMED', advisorPartyId: null }, actor);
    if (done.kind !== 'CHANGED') throw new Error(done.kind);
  };
  /** A CAPITALIZED interest classification naming R, as stored before the lock. */
  const storedCapitalized = (splitId: string, recordId: string) =>
    api.pool().query(
      `INSERT INTO tax_classification (id, mre_realm_id, source_type, transaction_split_id, tax_category, treatment, review_state, rule_code, rule_version,
         created_by, construction_period_interest_id, treatment_rule_code, treatment_rule_version)
       VALUES ($1, $2, 'TRANSACTION_SPLIT', $3, 'LOAN_INTEREST', 'CAPITALIZED', 'USER_CONFIRMED', 'DE_CATEGORY_DEFAULTS', 1, 'x', $4, 'DE_CONSTRUCTION_PERIOD_INTEREST', 1)`,
      [randomUUID(), REALM_A, splitId, recordId],
    );
  const count = async (table: string) => (await api.pool().query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n as number;

  it(
    'the lock refuses through the API; the counter-check of 2026, the example of 2028, the variant on the state stored before it, Realm isolation',
    { timeout: 300_000 },
    async () => {
      at('2026-07-01');
      const p1 = await api.link(PROPERTIES[0] as string);
      // §58ZA (VC-X-134): a FULL_RENT statement over each year, so `final` and the flags asserted here stay as before.
      await api.fullRent(p1, [2026, 2027, 2028]);
      const [a, b] = [await api.party('Käuferin A'), await api.party('Käufer B')].sort() as [string, string];
      const w = await api.purchase({
        pr: p1,
        buyers: [a, b],
        share: '1/1',
        price: '300000.00',
        contract: '2026-05-20',
        transfer: '2026-07-01',
        costs: [
          ['REAL_ESTATE_TRANSFER_TAX', '15000.00'],
          ['NOTARY', '2000.00'],
          ['LAND_REGISTRY', '1000.00'],
        ],
        allocation: { total: '318000.00', land: '63600.00', building: '254400.00' },
      });
      await api.own(p1, a, '3/5', '2026-07-01', w.acquisitionId);
      await api.own(p1, b, '2/5', '2026-07-01', w.acquisitionId);
      await api.confirm(w.acquisitionId);
      const building1 = await api.building(p1, [w.acquisitionId]);
      const p2 = await api.link(PROPERTIES[1] as string);
      const c = await api.party('Eigentümerin C');
      const w2 = await api.purchase({
        pr: p2,
        buyers: [c],
        share: '1/1',
        price: '200000.00',
        contract: '2026-05-20',
        transfer: '2026-07-01',
        costs: [['REAL_ESTATE_TRANSFER_TAX', '10000.00']],
        allocation: { total: '210000.00', land: '42000.00', building: '168000.00' },
      });
      await api.own(p2, c, '1/1', '2026-07-01', w2.acquisitionId);
      await api.confirm(w2.acquisitionId);
      const building2 = await api.building(p2, [w2.acquisitionId]);
      const bank = await api.party('Bank Beispiel (synthetisch)');
      // VC-X-146 (§58D Amendment of 2026-12-27): C, P2's owner, is a borrower too (before: A and B only), so each part
      // goes to the owners; the borrower variants of VC-X-148 follow the example of 2028 below.
      const loanId = (await post('/loans', { lenderPartyId: bank, borrowerPartyIds: [a, b, c], principalOriginal: eur('80000.00'), startDate: '2026-07-01' }))
        .loanId;
      const set = await post(`/loans/${loanId}/allocations`, {
        validFrom: '2026-07-01',
        basis: 'MANUAL',
        allocations: [
          { propertyReferenceId: p1, share: '3/5' },
          { propertyReferenceId: p2, share: '2/5' },
        ],
      });
      // The set's CREATED record is staged in 2026: written at the real clock, it would be a part change made after 2026's
      // end once the test runs after 31 December 2026 (Europe/Berlin), and 2026 would carry PROPERTY_PART_CHANGED.
      await stageAudit(api.ctx.pool, `UPDATE audit_record SET occurred_at = '2026-07-01T10:00:00Z' WHERE entity_id = $1 AND action = 'CREATED'`, [
        set.allocationSetId,
      ]);
      const facts = {
        loanId,
        propertyReferenceIds: [p1, p2],
        measure: 'Dachgeschossausbau, zwei neue Wohnungen (synthetisch)',
        herstellungFrom: '2026-08-01',
        herstellungUntil: '2028-10-31',
        useIntent: 'Vermietung der neuen Wohnungen (synthetisch)',
        advanceExpenseDeductible: false,
        buildingFundsShare: '1/1',
        earlierYearsTreatment: 'Keine Vorjahre betroffen (synthetisch)',
        sourceReferences: ['Darlehensvertrag (synthetisch)', 'Bauvertrag (synthetisch)'],
      };
      // §59E amendment rule 3: the API refuses the record's create, with the reason alone; nothing written.
      const recordsBefore = await count('construction_period_interest');
      const refusedCreate = (await json(await call('POST', '/construction-period-interest', facts), 422)).error;
      expect([refusedCreate.code, refusedCreate.message, refusedCreate.details]).toEqual([
        'TREATMENT_NOT_ALLOWED',
        EXCLUDED,
        { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED' },
      ]);
      expect(await count('construction_period_interest')).toBe(recordsBefore);
      // R as created before the lock, with an Idempotency-Key.
      const stored = {
        ...facts,
        herstellungFrom: day('2026-08-01'),
        herstellungUntil: day('2028-10-31'),
        buildingFundsShare: { numerator: 1n, denominator: 1n },
        notes: null,
      };
      const made = await records().create({ ...stored, mreRealmId: REALM_A }, actor, { key: 'r-before-lock', fingerprint: recordFingerprint(stored) });
      if (made.kind !== 'CREATED') throw new Error(made.kind);
      const created = await get(`/construction-period-interest/${made.record.id}`);
      const R = created.constructionPeriodInterestId as string;
      expect([created.reviewState, created.version]).toEqual(['UNREVIEWED', 1]);
      // "As implemented (VC-X-36 follow-up)" 3 (Entscheidung des Projektinhabers, 2026-12-21): the key is checked before the
      // lock, so the retry of that create gets its stored answer; another payload under the key 409; a new key the lock.
      const retry = await call('POST', '/construction-period-interest', facts, { headers: { 'idempotency-key': 'r-before-lock' } });
      expect([retry.status, retry.headers.get('idempotent-replayed'), ((await retry.json()) as Json).constructionPeriodInterestId]).toEqual([201, 'true', R]);
      const other = await call(
        'POST',
        '/construction-period-interest',
        { ...facts, measure: 'Anderes Vorhaben (synthetisch)' },
        { headers: { 'idempotency-key': 'r-before-lock' } },
      );
      expect([other.status, ((await other.json()) as Json).error.code]).toEqual([409, 'CONFLICT']);
      const fresh = await call('POST', '/construction-period-interest', facts, { headers: { 'idempotency-key': 'r-after-lock' } });
      expect([fresh.status, ((await fresh.json()) as Json).error.details]).toEqual([422, { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED' }]);
      expect(await count('construction_period_interest')).toBe(recordsBefore + 1);
      const account = await api.account();
      const interest = (amount: string) => ({ amount: eur(amount), financialCategoryCode: 'LOAN_INTEREST', loanId });

      // Classified CAPITALIZED without a record, with R, or on the line FINANCING_COSTS: refused by the lock (§59E amendment
      // rule 1), nothing written; DEDUCTIBLE is not refused. The CAPITALIZED classification is then stored past the API.
      at('2026-10-05');
      const [i0, d0] = await booked(account, 'OUTFLOW', '2026-09-30', [interest('100.00'), interest('1.00')]);
      const classificationsBefore = await count('tax_classification');
      for (const extra of [{}, { constructionPeriodInterestId: R }, { taxCategory: 'FINANCING_COSTS', constructionPeriodInterestId: R }]) {
        const refused = await call('POST', '/tax-classifications', {
          sourceType: 'TRANSACTION_SPLIT',
          sourceId: i0,
          taxCategory: 'LOAN_INTEREST',
          treatment: 'CAPITALIZED',
          reviewState: 'USER_CONFIRMED',
          supersedes: null,
          ...extra,
        });
        const refusal = (await json(refused, 422)).error;
        expect([refusal.code, refusal.message, refusal.details.reason, refusal.details.categoryType]).toEqual([
          'TREATMENT_NOT_ALLOWED',
          EXCLUDED,
          'LOAN_INTEREST_CAPITALIZATION_EXCLUDED',
          'FINANCING',
        ]);
        expect(refusal.details.allowed).toContain('DEDUCTIBLE');
        expect(refusal.details.allowed).not.toContain('CAPITALIZED');
      }
      expect(await count('tax_classification')).toBe(classificationsBefore);
      await classify({ sourceId: d0, taxCategory: 'LOAN_INTEREST', treatment: 'DEDUCTIBLE' });
      await storedCapitalized(i0 as string, R);

      // The owner's counter-check: 2026 recorded and final but for the Loan item (R UNREVIEWED): exactly the flag, at both levels.
      at('2029-10-15');
      await record(building1, 2026);
      for (const owner of [undefined, a, b]) {
        const v = await view(p1, 2026, owner);
        expect([v.review.open, v.review.final], String(owner)).toEqual([[{ code: 'LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS', count: 1 }], false]);
        expect(notInBasis(v, i0 as string)).toEqual({ loanId, allocationSetId: set.allocationSetId, reason: 'RECORD_NOT_CONFIRMED' });
      }
      expect(componentOf(await schedule(building1, 'from=2026&to=2026'), i0 as string)).toBeUndefined();
      // R confirmed: the source enters P1's building with P1's part (60.00 of 100.00); the flag is gone, and 2026 is held
      // open only by the recorded year changed (§59F: the interest keeps its booking date, and the owner's later start moves
      // it; VC-X-110 confirmed that start, E2, so SUBSEQUENT_COST_OWNER_START_TO_VERIFY is no longer raised).
      const cashBefore = await api.cashRows();
      // §59E amendment rule 3: the API refuses `/confirm` with the reason alone and leaves R as it is; confirmed past it.
      const refusedConfirm = (
        await json(await call('POST', `/construction-period-interest/${R}/confirm`, { reviewState: 'CONFIRMED' }, { headers: { 'if-match': '"1"' } }), 422)
      ).error;
      expect([refusedConfirm.code, refusedConfirm.details]).toEqual(['TREATMENT_NOT_ALLOWED', { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED' }]);
      expect([(await get(`/construction-period-interest/${R}`)).version, (await get(`/construction-period-interest/${R}`)).reviewState]).toEqual([
        1,
        'UNREVIEWED',
      ]);
      await confirmPast(R);
      expect(await api.cashRows()).toEqual(cashBefore);
      const confirmed2026 = await view(p1, 2026);
      expect(notInBasis(confirmed2026, i0 as string)).toBeUndefined();
      expect(confirmed2026.review.open.map((o: Json) => o.code).sort()).toEqual(['DEPRECIATION_CHANGED_SINCE_RECORDED']);
      const c0 = componentOf(await schedule(building1, 'from=2026&to=2026'), i0 as string);
      expect([c0.basis.amount, c0.start.method, c0.source.loan, c0.source.constructionPeriodInterestId]).toEqual([
        eur('60.00'),
        'START_OF_YEAR',
        { loanId, allocationSetId: set.allocationSetId, share: '3/5', propertyPart: eur('60.00') },
        R,
      ]);

      // The example of 2028 (§59E), literally.
      at('2028-07-05');
      const [s1] = await booked(account, 'OUTFLOW', '2028-03-31', [interest('500.00')]);
      const [s2] = await booked(account, 'OUTFLOW', '2028-06-30', [interest('450.01')]);
      for (const s of [s1, s2]) await storedCapitalized(s as string, R);
      at('2029-10-15');
      const sched1 = await schedule(building1, 'from=2028&to=2028');
      const sched2 = await schedule(building2, 'from=2028&to=2028');
      const figures = (s: Json, split: string) => {
        const comp = componentOf(s, split);
        const y = yearOf(comp, 2028);
        return [comp.basis.amount.amount, y.amount.amount, ...y.owners.map((o: Json) => o.amount.amount)];
      };
      expect(figures(sched1, s1 as string)).toEqual(['300.00', '6.00', '3.60', '2.40']);
      expect(figures(sched1, s2 as string)).toEqual(['270.01', '5.40', '3.24', '2.16']);
      expect(figures(sched2, s1 as string)).toEqual(['200.00', '4.00', '4.00']);
      expect(figures(sched2, s2 as string)).toEqual(['180.00', '3.60', '3.60']);
      expect(componentOf(sched1, s1 as string).owners.map((o: Json) => [o.ownerPartyId, o.basis.amount])).toEqual([
        [a, '180.00'],
        [b, '120.00'],
      ]);
      const bases = [sched1, sched2].flatMap((s) => [s1, s2].map((x) => Number(componentOf(s, x as string).basis.amount.amount)));
      expect(bases.reduce((x, y) => x + y, 0).toFixed(2)).toBe('950.01');
      for (const [pr, part1, part2] of [
        [p1, '300.00', '270.01'],
        [p2, '200.00', '180.00'],
      ] as const) {
        const v = await view(pr, 2028);
        // §58L rule 8: the Loan has no terms, so by the booking date with INTEREST_PERIOD_UNKNOWN, informative (one VALID set).
        expect(v.capitalized.items.filter((i: Json) => i.sourceId === s1 || i.sourceId === s2).map((i: Json) => [i.lineAmount.amount, codes(i.flags)])).toEqual(
          [
            [part1, ['INTEREST_PERIOD_UNKNOWN']],
            [part2, ['INTEREST_PERIOD_UNKNOWN']],
          ],
        );
        expect(codes(v.review.open)).not.toContain('LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS');
        expect(codes(v.review.open)).not.toContain('INTEREST_PERIOD_UNKNOWN');
        // §59F: SUBSEQUENT_COST_START_TO_VERIFY is withdrawn (Prüfbericht Frage 5 confirmed the rule).
        expect(codes(v.review.open)).not.toContain('SUBSEQUENT_COST_START_TO_VERIFY');
      }

      // VC-X-148 (§59E "Amendment of 2026-12-28"): the owners' parts of the AfA components follow the borrowers among the
      // owners, as the view's item does (VC-X-146). Borrowers A, B and D (D owns nothing): P1 unchanged (A and B both
      // borrowers); P2's owner C is none, so P2's parts go to NOT_OWNED with CAPITALIZED_ITEM_NOT_OWNED on the component,
      // and the view's item carries LOAN_BORROWER_NOT_OWNER for D beside it; the view and the component agree, so
      // LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS does not stand (before VC-X-148: BASIS_MISMATCH).
      const d = await api.party('Ehepartnerin D (synthetisch)');
      const borrowersVersion = async (borrowerPartyIds: readonly string[]) => {
        const version = (await get(`/loans/${loanId}`)).version as number;
        await post(`/loans/${loanId}/amend`, { borrowerPartyIds }, 200, { headers: { 'if-match': `"${version}"` } });
      };
      const ownersOf = (s: Json, split: string) => componentOf(s, split).owners.map((o: Json) => [o.ownerPartyId, o.basis.amount]);
      await borrowersVersion([a, b, d]);
      expect(ownersOf(await schedule(building1, 'from=2028&to=2028'), s1 as string)).toEqual([
        [a, '180.00'],
        [b, '120.00'],
      ]);
      const notOwnedP2 = componentOf(await schedule(building2, 'from=2028&to=2028'), s1 as string);
      expect(ownersOf(await schedule(building2, 'from=2028&to=2028'), s1 as string)).toEqual([]);
      expect(notOwnedP2.flags.find((f: Json) => f.code === 'CAPITALIZED_ITEM_NOT_OWNED')?.details).toMatchObject({ notOwnedBasis: eur('200.00') });
      const p2Borrowers = await view(p2, 2028);
      const p2Item = p2Borrowers.capitalized.items.find((i: Json) => i.sourceId === s1);
      expect([notInBasis(p2Borrowers, s1 as string), p2Item.flags.find((f: Json) => f.code === 'LOAN_BORROWER_NOT_OWNER')?.details]).toEqual([
        undefined,
        { loanId, borrowersNotOwners: [d] },
      ]);
      // Borrower A alone (a borrower amend, edge case 8): A receives P1's whole part, B nothing; the view agrees.
      await borrowersVersion([a]);
      expect(ownersOf(await schedule(building1, 'from=2028&to=2028'), s1 as string)).toEqual([[a, '300.00']]);
      expect(notInBasis(await view(p1, 2028), s1 as string)).toBeUndefined();
      // Realm B reads no schedule of the building.
      expect((await call('GET', `/depreciation-assets/${building1}/schedule?from=2028&to=2028`, undefined, { realm: REALM_B })).status).toBe(404);
      // Back to A, B and C: every part as in the example above.
      await borrowersVersion([a, b, c]);
      expect(figures(await schedule(building2, 'from=2028&to=2028'), s1 as string)).toEqual(['200.00', '4.00', '4.00']);

      // The variant: R naming P1 only. The amend resets the review (RECORD_NOT_CONFIRMED everywhere); confirmed again, P1's
      // items are sources and P2's are not (PROPERTY_NOT_NAMED), P2's building without them.
      await cpi(`${R}/amend`, { propertyReferenceIds: [p1] }, 2);
      expect(notInBasis(await view(p1, 2028), s1 as string)).toMatchObject({ reason: 'RECORD_NOT_CONFIRMED' });
      await confirmPast(R);
      expect(notInBasis(await view(p1, 2028), s1 as string)).toBeUndefined();
      const p2After = await view(p2, 2028);
      expect([notInBasis(p2After, s1 as string), notInBasis(p2After, s2 as string)]).toEqual([
        { loanId, allocationSetId: set.allocationSetId, reason: 'PROPERTY_NOT_NAMED' },
        { loanId, allocationSetId: set.allocationSetId, reason: 'PROPERTY_NOT_NAMED' },
      ]);
      expect(componentOf(await schedule(building2, 'from=2028&to=2028'), s1 as string)).toBeUndefined();
      // Recorded through 2028 (naming the changed 2026): the stored Loan columns reproduce the figures, and the year's
      // recording is UNCHANGED and reproducible.
      const v2 = await record(building1, 2028, [2026]);
      expect(v2.components.find((x: Json) => x.componentId === `TRANSACTION_SPLIT:${s1}`)).toMatchObject({ basis: eur('300.00') });
      const recorded2028 = await view(p1, 2028);
      expect(recorded2028.depreciation.assets.map((x: Json) => [x.recording.state, x.recording.reproducible])).toEqual([['UNCHANGED', true]]);
      // The record's read names its classifications; the list filters by PropertyReference.
      const read = await get(`/construction-period-interest/${R}`);
      expect([read.version, read.propertyReferenceIds, read.classifications.length]).toEqual([4, [p1], 3]);
      expect((await get(`/construction-period-interest?propertyReferenceId=${p2}`)).items).toEqual([]);

      // Realm isolation: Realm B neither reads, lists nor changes R.
      expect((await call('GET', `/construction-period-interest/${R}`, undefined, { realm: REALM_B })).status).toBe(404);
      expect((await get('/construction-period-interest', { realm: REALM_B })).items).toEqual([]);
      expect((await call('POST', `/construction-period-interest/${R}/void`, { reason: 'x' }, { realm: REALM_B })).status).toBe(404);
    },
  );
});
