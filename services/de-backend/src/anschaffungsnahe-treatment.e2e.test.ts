import { describe, expect, it } from 'vitest';
import { PROPERTIES, databaseUrl, eur, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-138 Part 2 end to end over HTTP (api/taxation.md §58B „Amendment of 2026-12-27: the anschaffungsnahe treatment of
 * a source“; Entscheidung des Projektinhabers, 2026-12-28): the field rules (edge cases 7–9, 13, 14 and 16), each value
 * stored, read back by the check and audited, a superseding classification moving the source between the lists, a
 * deductible source excluded with evidence (edge case 12) and outside every window (edge case 15) with the tax-year
 * view unchanged, the replay of a key stored with 0090's marker (edge case 10) and the order of the checks (rule 7).
 * Threshold 29,700.00 (building 198,000.00 × 15 %), transfer 2026-03-15, read with the window closed. Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('the anschaffungsnahe treatment through the API (VC-X-138 Part 2)', () => {
  const api = useAcc8('anschaffungsnahe_treatment_e2e');
  const { at, call, json, classify, booked } = api;
  const reasons = (c: Json) => (c.flags.find((f: Json) => f.code === 'NOT_FINAL')?.details.reasons ?? []) as string[];
  const ids = (list: Json[]) => list.map((e: Json) => e.sourceId);
  const excludedOf = (c: Json) => c.excluded.map((e: Json) => [e.sourceId, e.reason, e.exclusionReason]);
  const T = 'anschaffungsnaheTreatment';
  const R = 'anschaffungsnaheExclusionReason';

  it(
    'the field rules, the 422, the order of the checks; each value stored, audited and read by the check; the replay of the marker',
    { timeout: 240_000 },
    async () => {
      at('2026-03-01');
      const pr = await api.link(PROPERTIES[0] as string);
      const owner = await api.party('Eigentümerin A (synthetisch)');
      const { acquisitionId: q } = await api.purchase({
        pr,
        buyers: [owner],
        share: '1/1',
        price: '264000.00',
        contract: '2026-03-01',
        transfer: '2026-03-15',
        allocation: { total: '264000.00', land: '66000.00', building: '198000.00' },
      });
      await api.own(pr, owner, '1/1', '2026-03-15', q);
      await api.confirm(q);
      const account = await api.account();
      at('2027-07-01');
      const april = { from: '2027-04-01', until: '2027-04-30' };
      const maintenance = (amount: string) => ({ amount: eur(amount), financialCategoryCode: 'MAINTENANCE', propertyReferenceId: pr });
      const [raise] = await booked(account, 'OUTFLOW', '2027-05-20', [maintenance('24000.00')]);
      const [paint] = await booked(account, 'OUTFLOW', '2027-06-10', [maintenance('10000.00')]);
      const [storm] = await booked(account, 'OUTFLOW', '2027-06-20', [maintenance('8000.00')]);
      const raiseBody = { sourceId: raise, taxCategory: 'MAINTENANCE', treatment: 'CAPITALIZED', netAmount: eur('24000.00'), performance: april };
      const stormBody = { sourceId: storm, taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE', netAmount: eur('8000.00'), performance: april };
      const open = await classify({ ...raiseBody, [T]: 'OPEN' });
      await classify({ sourceId: paint, taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE', netAmount: eur('10000.00'), performance: april });
      const stormPlain = await classify({ ...stormBody, sourceReferences: ['Rechnung Sturmschaden (synthetisch)'] });
      const count = async () => (await api.pool().query(`SELECT count(*)::int AS n FROM tax_classification`)).rows[0].n as number;
      const audit = async (id: string) =>
        (await api.pool().query(`SELECT metadata FROM audit_record WHERE entity_id = $1 AND action = 'TAX_CLASSIFIED'`, [id])).rows[0].metadata;

      // The field rules over HTTP (400, nothing written).
      const send = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
        call('POST', '/tax-classifications', { sourceType: 'TRANSACTION_SPLIT', reviewState: 'USER_CONFIRMED', ...body }, { headers });
      const fields = async (body: Record<string, unknown>) => (await json(await send(body), 400)).error.details.fields;
      const before = await count();
      expect(await fields({ ...raiseBody, supersedes: open, [T]: 'EXCLUDED' })).toEqual([{ field: R, code: 'REQUIRED' }]);
      expect(await fields({ ...raiseBody, supersedes: open, [R]: 'EXTENSION' })).toEqual([{ field: R, code: 'NOT_ALLOWED_WITH_TREATMENT' }]);
      expect(await fields({ ...raiseBody, supersedes: open, [T]: 'EXCLUDED', [R]: 'ANNUAL_MAINTENANCE' })).toEqual([
        { field: R, code: 'NOT_ALLOWED_WITH_TREATMENT' },
      ]);
      expect(await fields({ ...raiseBody, supersedes: open, anschaffungsnaheExtension: true })).toEqual([
        { field: 'anschaffungsnaheExtension', code: 'INVALID_FORMAT' },
      ]);
      for (const value of ['COUNTS', 'OPEN']) {
        expect(await fields({ ...stormBody, supersedes: stormPlain, [T]: value })).toEqual([{ field: T, code: 'NOT_ALLOWED_WITH_TREATMENT' }]);
      }
      for (const reason of ['EXTENSION', 'ANNUAL_MAINTENANCE']) {
        expect(await fields({ ...stormBody, supersedes: stormPlain, [T]: 'EXCLUDED', [R]: reason })).toEqual([
          { field: R, code: 'NOT_ALLOWED_WITH_TREATMENT' },
        ]);
      }
      for (const value of ['COUNTS', 'OPEN']) {
        expect(await fields({ ...raiseBody, supersedes: open, annuallyRecurring: true, [T]: value })).toEqual([{ field: T, code: 'NOT_ALLOWED' }]);
      }
      expect(await fields({ ...raiseBody, supersedes: open, annuallyRecurring: true, [T]: 'EXCLUDED', [R]: 'EXTENSION' })).toEqual([
        { field: R, code: 'NOT_ALLOWED' },
      ]);
      expect(await count()).toBe(before);

      // Edge case 13 and rule 7: without evidence 422, nothing stored; after the 400s, before §58B's checks and supersedes.
      const unevidenced = { ...stormBody, supersedes: stormPlain, [T]: 'EXCLUDED', [R]: 'LATER_DAMAGE', sourceReferences: [] };
      const refused = await json(await send(unevidenced), 422);
      expect(refused.error).toEqual({
        code: 'EXCLUSION_EVIDENCE_REQUIRED',
        message: 'An exclusion of an immediately deductible expense needs a source reference as evidence.',
        details: {},
      });
      expect((await json(await send({ ...unevidenced, [T]: 'COUNTS', [R]: null }), 400)).error.details.fields).toEqual([
        { field: T, code: 'NOT_ALLOWED_WITH_TREATMENT' },
      ]);
      expect((await json(await send({ ...unevidenced, netAmount: eur('8000.01') }), 422)).error.code).toBe('EXCLUSION_EVIDENCE_REQUIRED');
      expect((await json(await send({ ...unevidenced, supersedes: null }), 422)).error.code).toBe('EXCLUSION_EVIDENCE_REQUIRED');
      expect(await count()).toBe(before);

      // The view of 2027 before any exclusion: its Werbungskosten never move by the field (edge case 12).
      at('2029-08-01');
      const viewBefore = await api.view(pr, 2027);

      // OPEN: listed, NOT_COMPUTABLE; the storm summed (10,000.00 + 8,000.00).
      const asOpen = await api.check(q);
      expect([asOpen.status, asOpen.notComputableReason, asOpen.sum.amount, asOpen.sumUpper.amount, ids(asOpen.unlinkedCapitalized)]).toEqual([
        'NOT_COMPUTABLE',
        'CAPITALIZED_NOT_LINKED',
        '18000.00',
        '42000.00',
        [raise],
      ]);
      expect(await audit(open)).toMatchObject({ [T]: 'OPEN' });

      // COUNTS: summed in the one check that holds it (edge case 5), above.
      const counts = await classify({ ...raiseBody, [T]: 'COUNTS', supersedes: open });
      const asCounts = await api.check(q);
      expect([asCounts.status, asCounts.sum.amount, ids(asCounts.sources).sort(), asCounts.unlinkedCapitalized, reasons(asCounts)]).toEqual([
        'ABOVE_THRESHOLD',
        '42000.00',
        [paint, raise, storm].sort(),
        [],
        [],
      ]);
      expect(await audit(counts)).toMatchObject({ [T]: 'COUNTS' });
      expect(await audit(counts)).not.toHaveProperty(R);

      // EXCLUDED/EXTENSION with the storm EXCLUDED/LATER_DAMAGE (with evidence): 10,000.00, NOT_ABOVE (edge cases 5 and 12).
      const excluded = await classify({ ...raiseBody, [T]: 'EXCLUDED', [R]: 'EXTENSION', supersedes: counts });
      const stormExcluded = await classify({
        ...stormBody,
        supersedes: stormPlain,
        [T]: 'EXCLUDED',
        [R]: 'LATER_DAMAGE',
        sourceReferences: ['Gutachten Sturm (synthetisch)'],
      });
      const asExcluded = await api.check(q);
      expect([asExcluded.status, asExcluded.sum.amount, asExcluded.sumUpper.amount, ids(asExcluded.sources), asExcluded.final]).toEqual([
        'NOT_ABOVE_THRESHOLD',
        '10000.00',
        '10000.00',
        [paint],
        true,
      ]);
      expect(excludedOf(asExcluded)).toEqual([
        [raise, 'ANSCHAFFUNGSNAHE_EXCLUDED', 'EXTENSION'],
        [storm, 'ANSCHAFFUNGSNAHE_EXCLUDED', 'LATER_DAMAGE'],
      ]);
      const stored = await api
        .pool()
        .query(`SELECT id, anschaffungsnahe_treatment AS t, anschaffungsnahe_exclusion_reason AS r FROM tax_classification WHERE id = ANY($1)`, [
          [excluded, stormExcluded],
        ]);
      expect(Object.fromEntries(stored.rows.map((r) => [r.id, [r.t, r.r]]))).toEqual({
        [excluded]: ['EXCLUDED', 'EXTENSION'],
        [stormExcluded]: ['EXCLUDED', 'LATER_DAMAGE'],
      });
      expect(await audit(stormExcluded)).toMatchObject({ treatment: 'DEDUCTIBLE', [T]: 'EXCLUDED', [R]: 'LATER_DAMAGE' });
      // The tax-year view's totals are those without the field (the storm stays deductible).
      expect((await api.view(pr, 2027)).totals).toEqual(viewBefore.totals);

      // Edge case 16: a recurring source EXCLUDED/ANNUAL_MAINTENANCE is stored and stays ANNUALLY_RECURRING.
      at('2027-08-01');
      const [service] = await booked(account, 'OUTFLOW', '2027-07-20', [maintenance('1500.00')]);
      await classify({
        sourceId: service,
        taxCategory: 'MAINTENANCE',
        treatment: 'CAPITALIZED',
        annuallyRecurring: true,
        performance: april,
        [T]: 'EXCLUDED',
        [R]: 'ANNUAL_MAINTENANCE',
      });
      at('2029-08-01');
      const withService = await api.check(q);
      expect([withService.sum.amount, withService.excluded.map((e: Json) => [e.sourceId, e.reason])]).toEqual([
        '10000.00',
        [
          [service, 'ANNUALLY_RECURRING'],
          [raise, 'ANSCHAFFUNGSNAHE_EXCLUDED'],
          [storm, 'ANSCHAFFUNGSNAHE_EXCLUDED'],
        ],
      ]);

      // Edge case 15: a deductible source EXCLUDED outside every window (booked and performed in 2031): stored; the view as without.
      at('2031-07-01');
      const [late] = await booked(account, 'OUTFLOW', '2031-06-20', [maintenance('3000.00')]);
      const lateBody = { sourceId: late, taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE', performance: { from: '2031-06-01', until: '2031-06-10' } };
      const latePlain = await classify(lateBody);
      const lateView = await api.view(pr, 2031);
      const checkBefore = await api.check(q);
      await classify({
        ...lateBody,
        supersedes: latePlain,
        [T]: 'EXCLUDED',
        [R]: 'NOT_BUILDING_WORK',
        sourceReferences: ['Rechnung Gartenpflege (synthetisch)'],
      });
      expect((await api.view(pr, 2031)).totals).toEqual(lateView.totals);
      expect(await api.check(q)).toEqual(checkBefore);

      // Edge case 10: a key stored with 0090's marker (its snapshot as written before 0093) replays with the same classification.
      at('2029-08-01');
      const [extension] = await booked(account, 'OUTFLOW', '2027-05-25', [maintenance('500.00')]);
      const marked = { sourceId: extension, taxCategory: 'MAINTENANCE', treatment: 'CAPITALIZED', performance: april, [T]: 'EXCLUDED', [R]: 'EXTENSION' };
      const first = await json(await send(marked, { 'idempotency-key': 'vc-x-138-marker' }), 201);
      await api.pool().query(
        `UPDATE idempotency_key
          SET result = jsonb_set(result #- '{row,anschaffungsnahe_treatment}' #- '{row,anschaffungsnahe_exclusion_reason}', '{row,anschaffungsnahe_extension}', 'true')
        WHERE key = 'vc-x-138-marker'`,
      );
      const snapshot = await api.pool().query(`SELECT result FROM idempotency_key WHERE key = 'vc-x-138-marker'`);
      expect(snapshot.rows[0].result.row).toMatchObject({ anschaffungsnahe_extension: true });
      expect(snapshot.rows[0].result.row).not.toHaveProperty('anschaffungsnahe_treatment');
      const replay = await send(marked, { 'idempotency-key': 'vc-x-138-marker' });
      expect(replay.headers.get('idempotent-replayed')).toBe('true');
      const replayed = await json(replay, 201);
      expect([replayed.classificationId, replayed[T], replayed[R], 'anschaffungsnaheExtension' in replayed]).toEqual([
        first.classificationId,
        'EXCLUDED',
        'EXTENSION',
        false,
      ]);
    },
  );
});
