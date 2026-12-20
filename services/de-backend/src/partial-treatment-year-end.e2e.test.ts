import { describe, expect, it } from 'vitest';
import { PROPERTIES, codes, databaseUrl, eur, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-110 open question 8 end to end over HTTP (api-design.md §59F "Amendment: work across a year end", decided as
 * proposed by the owner on 2026-12-20): §59F's example of item 13. The transfer 2026-03-15 gives the window's end `W`
 * 2029-03-15; the work runs from 2028-11-01 to 2029-04-30 (9,000.00), evidenced 3,000.00 at 2028-12-31 and 6,000.00 at
 * `W`. The partial treatment capitalises 6,000.00; its AfA runs per year of origin on the capitalised part: 3,000.00
 * from January 2028 and 3,000.00 from January 2029 (`cₖ = amount(Dₖ) / amount(W)`), the evidenced figures; recorded and
 * re-derived from its stored inputs. Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('a partially treated item across a year end (VC-X-110, open question 8)', () => {
  const api = useAcc8('partial_year_end_e2e');
  const { at, call, json, classify, booked, schedule, view, record } = api;

  it('the capitalised part in two year parts of 3,000.00, recorded and re-derived', { timeout: 120_000 }, async () => {
    at('2026-03-01');
    const pr = await api.link(PROPERTIES[2] as string);
    const owner = await api.party('Eigentümerin A (synthetisch)');
    const { acquisitionId: w } = await api.purchase({
      pr,
      buyers: [owner],
      share: '1/1',
      price: '240000.00',
      contract: '2026-02-01',
      transfer: '2026-03-15',
      costs: [['REAL_ESTATE_TRANSFER_TAX', '24000.00']],
      allocation: { total: '264000.00', land: '66000.00', building: '198000.00' },
    });
    await api.own(pr, owner, '1/1', '2026-03-15', w);
    await api.confirm(w);
    const building = await api.building(pr, [w]);
    const account = await api.account();
    at('2029-08-01');
    const [s] = await booked(account, 'OUTFLOW', '2029-05-10', [{ amount: eur('9000.00'), financialCategoryCode: 'MAINTENANCE', propertyReferenceId: pr }]);
    await classify({
      sourceId: s,
      taxCategory: 'MAINTENANCE',
      treatment: 'CAPITALIZED',
      anschaffungsnaheAcquisitionId: w,
      netAmount: eur('9000.00'),
      sourceReferences: ['Leistungsstand des Unternehmers (synthetisch)'],
      performance: {
        from: '2028-11-01',
        until: '2029-04-30',
        progress: [
          { through: '2028-12-31', amount: eur('3000.00') },
          { through: '2029-03-15', amount: eur('6000.00') },
        ],
        progressEstimated: false,
      },
      partialTreatment: true,
    });
    const itemOf = (sched: Json) => sched.components.find((c: Json) => c.componentId === `TRANSACTION_SPLIT:${s}`);

    const item = itemOf(await schedule(building, 'from=2028&to=2029'));
    expect(codes(item.reasons)).toEqual([]);
    expect([item.status, item.basis.amount, item.start.date, item.start.dateSource, item.start.month]).toEqual([
      'COMPUTABLE',
      eur('6000.00'),
      '2028-12-31',
      'PERFORMANCE_YEAR_END_PROGRESS',
      '2028-01',
    ]);
    // Item 2 on the whole amount used would give 2,000.00 and 4,000.00 (3,000 / 9,000 of 6,000).
    expect(item.yearParts).toEqual([
      { year: 2028, through: '2028-12-31', share: '1/2', amount: eur('3000.00') },
      { year: 2029, through: '2029-03-15', share: '1/2', amount: eur('3000.00') },
    ]);
    // The building's 2 %: 3,000.00 × 2 % in 2028, 6,000.00 × 2 % in 2029.
    expect(item.years.map((y: Json) => [y.year, y.amount?.amount ?? null])).toEqual([
      [2028, '60.00'],
      [2029, '120.00'],
    ]);

    // Recorded through 2028: the stored inputs carry the capitalised part's shares, `W` and amount(W), and re-derive them.
    const v1 = await record(building, 2028);
    const stored = itemOf(await json(await call('GET', `/depreciation-assets/${building}/schedule-versions/${v1.versionId}`)));
    expect([stored.start.dateSource, stored.inputs.yearParts, stored.inputs.amountUsed]).toEqual([
      'PERFORMANCE_YEAR_END_PROGRESS',
      [
        { year: 2028, through: '2028-12-31', share: '1/2' },
        { year: 2029, through: '2029-03-15', share: '1/2' },
      ],
      eur('6000.00'),
    ]);
    const v = await view(pr, 2028);
    expect(v.depreciation.assets.map((x: Json) => [x.recording.state, x.recording.reproducible])).toEqual([['UNCHANGED', true]]);
  });
});
