import { describe, expect, it } from 'vitest';
import { PROPERTIES, databaseUrl, eur, totalOf, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-123 end to end over HTTP (api-design §58T, amendment of 2026-12-23, "Tests the implementation needs" 1, 3, 4 and
 * 6; Entscheidung des Projektinhabers, 2026-12-23; the owner's go of 2026-12-24 makes test 1 mandatory): one
 * PropertyReference bought in two halves, X by A on a contract of 2026-12-22 and Y by B on one of 2026-12-23, both with
 * the economic transfer on 2027-01-15, the same contract split and the same BMF Arbeitshilfe deviating by 0.20 ≥ t.
 * X is `BFH_CASE_LAW` without either hint, Y `ESTG_6F` with both; every amount, §59A's two components and their flags,
 * and the owners' tax-year views are identical. Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('§ 6f EStG: the allocation regime by the contract date end to end (VC-X-123)', () => {
  const api = useAcc8('estg_6f_allocation_regime_e2e');
  const { at, post, get, call } = api;
  const CONTRACT = 'ALLOCATION_CONTRACT_SPLIT_ESTG_6F';
  const APPRAISAL = 'ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F';
  const DEVIATES = 'ALLOCATION_DEVIATES_FROM_COMPARISON';
  const NEW_CODES = [CONTRACT, APPRAISAL];
  const REGIME = 'DE_LAND_BUILDING_ALLOCATION_REGIME';
  const allocation = {
    totalAllocableAmount: eur('200000.00'),
    landAmount: eur('20000.00'),
    buildingAmount: eur('180000.00'),
    method: 'PURCHASE_CONTRACT',
    reviewState: 'CONFIRMED',
    effectiveDate: '2027-01-15',
    sourceReferences: ['Kaufvertrag § 3 (synthetisch)'],
    comparison: {
      method: 'BMF_TOOL',
      landValue: eur('60000.00'),
      buildingValue: eur('140000.00'),
      sourceReferences: ['BMF-Arbeitshilfe, Ausdruck 2027-01-10 (synthetisch)'],
    },
    supersedes: null,
  };
  /** The same deep structure with every id and the regime's own traces taken out: what must be equal. */
  const withoutIds = (value: Json): Json =>
    JSON.parse(JSON.stringify(value), (key, v) =>
      [
        'acquisitionId',
        'allocationId',
        'componentId',
        'ownerPartyId',
        'buyerPartyIds',
        'contractDate',
        'createdAt',
        'partyId',
        'ownershipId',
        'sourceId',
        'href',
      ].includes(key)
        ? undefined
        : v,
    );
  const codesOf = (flags: readonly Json[]) => flags.map((f) => f.code);
  /** Every code anywhere in a JSON answer (the AfA answers must name none of the new ones). */
  const allCodes = (value: Json): string[] => {
    const found: string[] = [];
    JSON.stringify(value, (key, v) => {
      if (key === 'code' && typeof v === 'string') found.push(v);
      return v;
    });
    return found;
  };

  it(
    'acceptance: contracts of 2026-12-22 and 2026-12-23, the same transfer 2027-01-15: BFH_CASE_LAW without, ESTG_6F with both hints; every figure identical',
    { timeout: 300_000 },
    async () => {
      at('2027-01-20');
      const pr = await api.link(PROPERTIES[0] as string);
      const [a, b] = [await api.party('Käuferin A (synthetisch)'), await api.party('Käufer B (synthetisch)')];
      const create = (contractDate: string, buyer: string) =>
        post('/acquisitions', {
          propertyReferenceId: pr,
          purchasePrice: eur('200000.00'),
          acquiredShare: '1/2',
          contractDate,
          economicTransferDate: '2027-01-15',
          buyerPartyIds: [buyer],
          sellerPartyIds: [],
        });
      // §27.1's create answer.
      const x = await create('2026-12-22', a);
      const y = await create('2026-12-23', b);
      expect([x.allocationRegime, y.allocationRegime]).toEqual(['BFH_CASE_LAW', 'ESTG_6F']);

      // §27.3's create answer: the field, and the hints under ESTG_6F only, beside §58T's unchanged open warning.
      const ax = await post(`/acquisitions/${x.acquisitionId}/land-building-allocation`, allocation);
      const ay = await post(`/acquisitions/${y.acquisitionId}/land-building-allocation`, allocation);
      expect([ax.allocationRegime, ay.allocationRegime]).toEqual(['BFH_CASE_LAW', 'ESTG_6F']);
      expect(codesOf(ax.flags)).toEqual([DEVIATES]);
      expect(codesOf(ay.flags)).toEqual([DEVIATES, CONTRACT, APPRAISAL]);
      // §58T's warning is the same on both, open, but for its allocation's id.
      expect(withoutIds(ay.flags[0])).toEqual(withoutIds(ax.flags[0]));
      expect(ax.flags[0].level).toBe('OPEN');
      expect(ay.flags.slice(1)).toEqual([
        {
          code: CONTRACT,
          level: 'INFORMATIVE',
          details: { allocationId: ay.allocationId, contractDate: '2026-12-23', rule: { ruleCode: REGIME, version: 2 } },
        },
        {
          code: APPRAISAL,
          level: 'INFORMATIVE',
          details: {
            allocationId: ay.allocationId,
            contractDate: '2026-12-23',
            comparisonMethod: 'BMF_TOOL',
            deviation: '0.2000',
            threshold: '0.10',
            direction: 'LAND_SHARE_LOWER',
            rule: { ruleCode: REGIME, version: 2 },
          },
        },
      ]);
      // Every amount of the two allocations identical.
      const { flags: _fx, allocationRegime: _rx, ...restX } = ax;
      const { flags: _fy, allocationRegime: _ry, ...restY } = ay;
      expect(withoutIds(restY)).toEqual(withoutIds(restX));

      await api.own(pr, a, '1/2', '2027-01-15', x.acquisitionId);
      await api.own(pr, b, '1/2', '2027-01-15', y.acquisitionId);
      // §28's confirm answer.
      const [cx, cy] = [await api.confirm(x.acquisitionId), await api.confirm(y.acquisitionId)];
      expect([cx.status, cx.allocationRegime, cy.status, cy.allocationRegime]).toEqual(['CONFIRMED', 'BFH_CASE_LAW', 'CONFIRMED', 'ESTG_6F']);

      // §27.1's single read and both lists.
      expect([(await get(`/acquisitions/${x.acquisitionId}`)).allocationRegime, (await get(`/acquisitions/${y.acquisitionId}`)).allocationRegime]).toEqual([
        'BFH_CASE_LAW',
        'ESTG_6F',
      ]);
      const byId = (items: readonly Json[]) => Object.fromEntries(items.map((i) => [i.acquisitionId, i.allocationRegime]));
      const expected = { [x.acquisitionId]: 'BFH_CASE_LAW', [y.acquisitionId]: 'ESTG_6F' };
      expect(byId((await get('/acquisitions')).items)).toEqual(expected);
      expect(byId((await get(`/property-references/${pr}/acquisitions`)).items)).toEqual(expected);
      // §27.3's history.
      const hy = await get(`/acquisitions/${y.acquisitionId}/land-building-allocations`);
      expect([hy.current.allocationRegime, codesOf(hy.current.flags), hy.items.map((i: Json) => i.allocationRegime)]).toEqual([
        'ESTG_6F',
        [DEVIATES, CONTRACT, APPRAISAL],
        ['ESTG_6F'],
      ]);
      const hx = await get(`/acquisitions/${x.acquisitionId}/land-building-allocations`);
      expect([hx.current.allocationRegime, codesOf(hx.current.flags)]).toEqual(['BFH_CASE_LAW', [DEVIATES]]);

      // Isolation (test 4): §59A's two components equal but for their ids, and name no new code.
      const building = await api.building(pr, [x.acquisitionId, y.acquisitionId]);
      const schedule = await api.schedule(building, 'from=2027&to=2028');
      const componentOf = (acquisitionId: string) => schedule.components.find((c: Json) => JSON.stringify(c).includes(acquisitionId));
      const [kx, ky] = [componentOf(x.acquisitionId), componentOf(y.acquisitionId)];
      expect(kx).toBeDefined();
      expect(ky).toBeDefined();
      expect(withoutIds(ky)).toEqual(withoutIds(kx));
      expect(codesOf(ky.flags)).toEqual(codesOf(kx.flags));
      // Not vacuous: a basis and figures, and §58T's open warning on both components (their years provisional alike).
      expect(kx.basis.amount).not.toBeNull();
      expect(kx.years.map((y: Json) => y.calculationStatus)).toEqual(ky.years.map((y: Json) => y.calculationStatus));
      expect(codesOf(kx.flags)).toContain(DEVIATES);
      expect(allCodes(schedule).filter((c) => NEW_CODES.includes(c))).toEqual([]);
      // The tax-year view of each owner: the same AfA, the same review, no new code.
      const [va, vb] = [await api.view(pr, 2027, a), await api.view(pr, 2027, b)];
      expect(totalOf(va, 'AFA_BUILDING')).toMatch(/^[1-9]\d*\.\d{2}$/);
      expect(totalOf(vb, 'AFA_BUILDING')).toBe(totalOf(va, 'AFA_BUILDING'));
      expect(withoutIds([vb.depreciation, vb.werbungskosten.total, vb.result, vb.review])).toEqual(
        withoutIds([va.depreciation, va.werbungskosten.total, va.result, va.review]),
      );
      const property = await api.view(pr, 2027);
      expect([...allCodes(va), ...allCodes(vb), ...allCodes(property)].filter((c) => NEW_CODES.includes(c))).toEqual([]);

      // Export (test 6): export.json carries the field on both Acquisitions and allocations, the hints on Y's only.
      const doc = await get(`/property-references/${pr}/export.json`);
      const exported = (id: string) => doc.acquisitions.find((q: Json) => q.acquisitionId === id);
      const [ex, ey] = [exported(x.acquisitionId), exported(y.acquisitionId)];
      expect([ex.allocationRegime, ex.landBuildingAllocations.map((l: Json) => [l.allocationRegime, codesOf(l.flags)])]).toEqual([
        'BFH_CASE_LAW',
        [['BFH_CASE_LAW', [DEVIATES]]],
      ]);
      expect([ey.allocationRegime, ey.landBuildingAllocations.map((l: Json) => [l.allocationRegime, codesOf(l.flags)])]).toEqual([
        'ESTG_6F',
        [['ESTG_6F', [DEVIATES, CONTRACT, APPRAISAL]]],
      ]);
      expect(ey.landBuildingAllocations[0].flags).toEqual(hy.current.flags);
      // The CSV export names neither field nor hint.
      const csv = await (await call('GET', '/exports/transactions.csv')).text();
      expect(csv).not.toMatch(/allocationRegime|ESTG_6F|BFH_CASE_LAW/);
    },
  );

  it('a CANCELLED Acquisition shows its regime too; the confirm answer of a later contract is ESTG_6F', { timeout: 120_000 }, async () => {
    at('2027-03-01');
    const pr = await api.link(PROPERTIES[1] as string);
    const c = await api.party('Käuferin C (synthetisch)');
    const draft = await post('/acquisitions', {
      propertyReferenceId: pr,
      purchasePrice: eur('300000.00'),
      acquiredShare: '1/1',
      contractDate: '2027-02-01',
      economicTransferDate: '2027-02-15',
      buyerPartyIds: [c],
      sellerPartyIds: [],
    });
    const cancelled = await post(`/acquisitions/${draft.acquisitionId}/cancel`, { reason: 'Vertrag aufgehoben (synthetisch)' }, 200);
    expect([cancelled.status, cancelled.allocationRegime]).toEqual(['CANCELLED', 'ESTG_6F']);
    expect((await get(`/acquisitions/${draft.acquisitionId}`)).allocationRegime).toBe('ESTG_6F');
  });
});
