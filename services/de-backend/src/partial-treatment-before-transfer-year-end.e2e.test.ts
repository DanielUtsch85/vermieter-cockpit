import { describe, expect, it } from 'vitest';
import { PROPERTIES, codes, databaseUrl, eur, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-163 end to end over HTTP (api/depreciation.md §59F "Amendment: a work across a year end with a part before the
 * transfer"; Entscheidung des Projektinhabers, 2027-01-01, questions 1–10 as proposed): the amendment's example. The
 * transfer `S` is 2027-12-01; the work runs from 2027-11-01 to 2028-03-31 (20,000.00), evidenced 4,000.00 at `S − 1`
 * (2027-11-30) and 10,000.00 at 2027-12-31. VC-X-156 splits it into part 0 (4,000.00, before the transfer) and part 1
 * (16,000.00, capitalised). Part 1's AfA runs per year of origin on the stretch from `S`:
 * `c₀ = (10,000 − 4,000) / (20,000 − 4,000) = 3/8`, so 6,000.00 for 2027 and 10,000.00 for 2028 (3,000.00 and 5,000.00
 * per owner of 1/2), the 2027 part from December (the owners' start). Recorded with the recording switch on (test-only
 * construction) and re-derived from its stored inputs (the stretch `S … E`, 0082's CHECKs); another point at 2027-12-31
 * changes 2027 (INPUTS_CHANGED); without the point at 2027-12-31 the record is refused (SCHEDULE_NOT_COMPLETE).
 * Synthetic data only; fixed dates.
 */
describe.skipIf(databaseUrl === undefined)('a split at the transfer date across a year end (VC-X-163)', () => {
  const api = useAcc8('before_transfer_year_end_e2e');
  const { at, call, json, classify, booked, schedule, view, record } = api;

  it(
    '6,000.00 and 10,000.00 from the transfer on, recorded and re-derived; another point changes 2027; no point, no record',
    { timeout: 120_000 },
    async () => {
      at('2027-10-20');
      const pr = await api.link(PROPERTIES[2] as string);
      const a = await api.party('Eigentümerin A (synthetisch)');
      const b = await api.party('Eigentümer B (synthetisch)');
      const { acquisitionId: w } = await api.purchase({
        pr,
        buyers: [a, b],
        share: '1/1',
        price: '240000.00',
        contract: '2027-10-15',
        transfer: '2027-12-01',
        costs: [['REAL_ESTATE_TRANSFER_TAX', '24000.00']],
        allocation: { total: '264000.00', land: '66000.00', building: '198000.00' },
      });
      await api.own(pr, a, '1/2', '2027-12-01', w);
      await api.own(pr, b, '1/2', '2027-12-01', w);
      await api.confirm(w);
      const building = await api.building(pr, [w]);
      const account = await api.account();
      at('2029-01-20');
      const [s] = await booked(account, 'OUTFLOW', '2028-04-15', [{ amount: eur('20000.00'), financialCategoryCode: 'MAINTENANCE', propertyReferenceId: pr }]);
      const capitalise = (atYearEnd: string | null, supersedes: string | null) =>
        classify({
          sourceId: s,
          taxCategory: 'MAINTENANCE',
          treatment: 'CAPITALIZED',
          anschaffungsnaheAcquisitionId: w,
          sourceReferences: ['Aufmaß mit Zeit- und Preisbezug (synthetisch)'],
          supersedes,
          performance: {
            from: '2027-11-01',
            until: '2028-03-31',
            progress: [{ through: '2027-11-30', amount: eur('4000.00') }, ...(atYearEnd === null ? [] : [{ through: '2027-12-31', amount: eur(atYearEnd) }])],
            progressEstimated: false,
          },
          partialTreatment: true,
        });
      const first = await capitalise('10000.00', null);
      const itemOf = (sched: Json) => sched.components.find((c: Json) => c.componentId === `TRANSACTION_SPLIT:${s}`);

      const item = itemOf(await schedule(building, 'from=2027&to=2028'));
      expect(codes(item.reasons)).toEqual([]);
      expect([item.status, item.basis.amount, item.start.date, item.start.dateSource]).toEqual([
        'COMPUTABLE',
        eur('16000.00'),
        '2027-12-31',
        'PERFORMANCE_YEAR_END_PROGRESS',
      ]);
      // Alternative A (the share on the whole amount used, 10,000 / 20,000) would give 8,000.00 and 8,000.00.
      expect(item.yearParts).toEqual([
        { year: 2027, through: '2027-12-31', share: '3/8', amount: eur('6000.00') },
        { year: 2028, through: '2028-03-31', share: '5/8', amount: eur('10000.00') },
      ]);
      // The building's 2 %: 6,000.00 × 2 % × 1/12 (from December 2027, the owners' start) = 10.00; 16,000.00 × 2 % = 320.00.
      expect(item.years.map((y: Json) => [y.year, y.amount?.amount ?? null])).toEqual([
        [2027, '10.00'],
        [2028, '320.00'],
      ]);

      // Recorded through 2028: the stored inputs carry the stretch S … E and amount(E) − amount(S − 1), and re-derive them.
      const v1 = await record(building, 2028);
      const stored = itemOf(await json(await call('GET', `/depreciation-assets/${building}/schedule-versions/${v1.versionId}`)));
      expect([stored.start.dateSource, stored.inputs.performedFrom, stored.inputs.performedUntil, stored.inputs.yearParts, stored.inputs.amountUsed]).toEqual([
        'PERFORMANCE_YEAR_END_PROGRESS',
        '2027-12-01',
        '2028-03-31',
        [
          { year: 2027, through: '2027-12-31', share: '3/8' },
          { year: 2028, through: '2028-03-31', share: '5/8' },
        ],
        eur('16000.00'),
      ]);
      // One stored part per owner: 8,000.00 each (3,000.00 + 5,000.00), from December 2027.
      expect(stored.parts.map((p: Json) => [p.basis.amount, p.firstMonth])).toEqual([
        ['8000.00', '2027-12'],
        ['8000.00', '2027-12'],
      ]);
      for (const year of [2027, 2028]) {
        const v = await view(pr, year);
        expect(
          v.depreciation.assets.map((x: Json) => [x.recording.state, x.recording.reproducible]),
          String(year),
        ).toEqual([['UNCHANGED', true]]);
      }

      // Another point at 2027-12-31 (16,000.00: 12,000 of 16,000, 3/4): 2027 changes, 10.00 recorded, 20.00 derived.
      const second = await capitalise('16000.00', first);
      const v2027 = await view(pr, 2027);
      expect(v2027.depreciation.assets.map((x: Json) => x.recording.state)).toEqual(['CHANGED_SINCE_RECORDED']);
      const changed = v2027.flags.find((f: Json) => f.code === 'DEPRECIATION_CHANGED_SINCE_RECORDED');
      expect(changed.details.components).toEqual([
        { componentId: `TRANSACTION_SPLIT:${s}`, change: 'INPUTS_CHANGED', recorded: eur('10.00'), derived: eur('20.00') },
      ]);

      // Without the point at 2027-12-31 (only S − 1): the stretch's year end is missing, not computable, the record refused.
      await capitalise(null, second);
      const without = itemOf(await schedule(building, 'from=2027&to=2028'));
      expect(without.reasons.find((r: Json) => r.code === 'PERFORMANCE_SPANS_YEAR_END').details).toMatchObject({
        from: '2027-12-01',
        until: '2028-03-31',
        missingYearEnds: ['2027-12-31'],
        estimatedYearEnds: [],
      });
      const refused = await call('POST', `/depreciation-assets/${building}/schedule-versions`, await api.recordBody(building, 2028, [2027, 2028]), {
        headers: { 'idempotency-key': api.nextKey('record') },
      });
      expect([refused.status, ((await refused.json()) as Json).error.details.reason]).toEqual([409, 'SCHEDULE_NOT_COMPLETE']);
    },
  );
});
