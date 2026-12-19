import { describe, expect, it } from 'vitest';
import { PROPERTIES, codes, databaseUrl, eur, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-110 end to end over HTTP (api-design.md §59F "Amendment: work across a year end, and the owner's start"; Entscheidung
 * des Projektinhabers, 2026-12-18, E1 and E2, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18;
 * the spec decided on 2026-12-19): a capitalised building item whose work runs from 2027-10-01 to 2028-03-31, with the
 * evidenced state at 2027-12-31, computed in two year parts; recorded with the recording switch on (test-only
 * construction), its stored inputs re-derive the parts; a superseding classification with another point at 31 December
 * changes the fingerprint from 2027 (INPUTS_CHANGED); without the point the record is refused (SCHEDULE_NOT_COMPLETE).
 * Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('work across a year end, recorded (VC-X-110)', () => {
  const api = useAcc8('performance_year_end_e2e');
  const { at, call, json, classify, booked, schedule, view, record } = api;

  it(
    'two year parts from the evidenced state at 31 December, recorded and re-derived; another point changes 2027; no point, no record',
    { timeout: 120_000 },
    async () => {
      at('2022-03-01');
      const pr = await api.link(PROPERTIES[2] as string);
      const owner = await api.party('Eigentümerin A (synthetisch)');
      const { acquisitionId: w } = await api.purchase({
        pr,
        buyers: [owner],
        share: '1/1',
        price: '240000.00',
        contract: '2022-02-01',
        transfer: '2022-03-15',
        costs: [['REAL_ESTATE_TRANSFER_TAX', '24000.00']],
        allocation: { total: '264000.00', land: '66000.00', building: '198000.00' },
      });
      await api.own(pr, owner, '1/1', '2022-03-15', w);
      await api.confirm(w);
      const building = await api.building(pr, [w]);
      const account = await api.account();
      at('2029-01-20');
      // Booked after the window of the check (2022-03-15 to 2025-03-15): an ordinary later cost of the building.
      const [s] = await booked(account, 'OUTFLOW', '2028-04-15', [{ amount: eur('35700.00'), financialCategoryCode: 'MAINTENANCE', propertyReferenceId: pr }]);
      const capitalise = (through: string, amount: string | null, supersedes: string | null) =>
        classify({
          sourceId: s,
          taxCategory: 'MAINTENANCE',
          treatment: 'CAPITALIZED',
          // The points are recorded on the net amount (the amount used); the share applies to the gross basis (item 2).
          netAmount: eur('30000.00'),
          sourceReferences: ['Leistungsstand des Unternehmers (synthetisch)'],
          supersedes,
          performance:
            amount === null
              ? { from: '2027-10-01', until: '2028-03-31' }
              : { from: '2027-10-01', until: '2028-03-31', progress: [{ through, amount: eur(amount) }], progressEstimated: false },
        });
      const first = await capitalise('2027-12-31', '12000.00', null);
      const itemOf = (sched: Json) => sched.components.find((c: Json) => c.componentId === `TRANSACTION_SPLIT:${s}`);

      // E1: 12,000.00 of the net 30,000.00 at 2027-12-31, so 2/5 of the gross basis in 2027 (14,280.00 from January 2027),
      // 3/5 in 2028 (21,420.00 from January 2028); the building's 2 %.
      const live = await schedule(building, 'from=2027&to=2028');
      const item = itemOf(live);
      expect([item.start.date, item.start.dateSource, item.start.method, item.basis.amount]).toEqual([
        '2027-12-31',
        'PERFORMANCE_YEAR_END_PROGRESS',
        'START_OF_YEAR',
        eur('35700.00'),
      ]);
      expect(item.yearParts).toEqual([
        { year: 2027, through: '2027-12-31', share: '2/5', amount: eur('14280.00') },
        { year: 2028, through: '2028-03-31', share: '3/5', amount: eur('21420.00') },
      ]);
      expect(item.years.map((y: Json) => [y.year, y.amount?.amount ?? null])).toEqual([
        [2027, '285.60'],
        [2028, '714.00'],
      ]);
      expect(codes(item.flags)).not.toContain('PERFORMANCE_SPANS_YEAR_END');

      // Recorded through 2028: the stored inputs re-derive the parts (reproducible, unchanged in both years).
      const v1 = await record(building, 2028);
      const stored = await json(await call('GET', `/depreciation-assets/${building}/schedule-versions/${v1.versionId}`));
      const storedItem = itemOf(stored);
      expect([storedItem.start.dateSource, storedItem.inputs.yearParts, storedItem.inputs.amountUsed]).toEqual([
        'PERFORMANCE_YEAR_END_PROGRESS',
        [
          { year: 2027, through: '2027-12-31', share: '2/5' },
          { year: 2028, through: '2028-03-31', share: '3/5' },
        ],
        eur('30000.00'),
      ]);
      expect(storedItem.parts.map((p: Json) => [p.basis.amount, p.firstMonth])).toEqual([['35700.00', '2027-01']]);
      for (const year of [2027, 2028]) {
        const v = await view(pr, year);
        expect(
          v.depreciation.assets.map((x: Json) => [x.recording.state, x.recording.reproducible]),
          String(year),
        ).toEqual([['UNCHANGED', true]]);
      }

      // Another point at 2027-12-31 (15,000.00 of 30,000.00, 1/2): the inputs change from 2027, the earlier of the two first years.
      const second = await capitalise('2027-12-31', '15000.00', first);
      const v2027 = await view(pr, 2027);
      expect(v2027.depreciation.assets.map((x: Json) => x.recording.state)).toEqual(['CHANGED_SINCE_RECORDED']);
      const changed = v2027.flags.find((f: Json) => f.code === 'DEPRECIATION_CHANGED_SINCE_RECORDED');
      expect(changed.details.components).toEqual([
        { componentId: `TRANSACTION_SPLIT:${s}`, change: 'INPUTS_CHANGED', recorded: eur('285.60'), derived: eur('357.00') },
      ]);

      // Without the state at 31 December: not computable, and the record refused.
      await capitalise('2027-12-31', null, second);
      const without = itemOf(await schedule(building, 'from=2027&to=2028'));
      expect(without.reasons.find((r: Json) => r.code === 'PERFORMANCE_SPANS_YEAR_END').details).toMatchObject({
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
