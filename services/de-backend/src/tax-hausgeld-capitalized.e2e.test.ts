import { describe, expect, it } from 'vitest';
import { createDatabase } from './infrastructure/postgres/index.js';
import { confirmedStatementsOf } from './infrastructure/postgres/weg-statements.test-support.js';
import { ExactDecimal, Money } from './shared/index.js';
import { PROPERTIES, REALM_A, databaseUrl, eur, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-56 end to end over HTTP (api-design.md §58M "Amendment: the Hausgeld maintenance share above 15 %", "The test
 * case"; Steuerrecherche 2026-12-18, D1–D4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am
 * 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18 and 2026-12-20): P, owned by A from 2027-01-01, member of a
 * WEG from 2027-01-01; Q transferred 2027-01-01, building 200,000.00 (2 %), threshold 30,000.00; R1 (net 28,000.00,
 * gross 33,320.00, May 2027) and L1 (statement 2028, position 3, net 2,500.00, gross 2,975.00, September 2028,
 * itemised). Direction 1 (above, capitalised: AfA 666.40, then 725.90) and direction 2 (the refund X1 brings the sum to
 * exactly 30,000.00, then the „Rückabwicklung“). Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('a Hausgeld maintenance share capitalised on the check end to end (VC-X-56)', () => {
  const api = useAcc8('tax_hausgeld_capitalized_e2e');
  const { at, call, json, classify, booked } = api;
  const cost = (position: number, account: string, group: 'RECOVERABLE' | 'NON_RECOVERABLE', unitShare: string) => ({
    position,
    account,
    group,
    allocationKey: 'MEA',
    allocationTotal: null,
    allocationShare: null,
    totalAmount: Money.of(unitShare, 'EUR').multiply(ExactDecimal.of('20'), 'HALF_UP'),
    unitShare: Money.of(unitShare, 'EUR'),
    classification: null,
  });
  const statementOf = async (membership: string, year: number, lines: ReturnType<typeof cost>[], from?: string) => {
    const [id] = await confirmedStatementsOf(
      createDatabase(api.ctx.pool),
      { mreRealmId: REALM_A, membershipId: membership, years: [year], costLines: lines, ...(from === undefined ? {} : { firstFrom: from }) },
      { actorType: 'USER', actorId: 'anna@example.com' },
      new Date(`${year + 1}-02-01T10:00:00Z`),
    );
    return id as string;
  };
  const ordinary = [cost(1, 'Hausmeister', 'RECOVERABLE', '1800.00'), cost(4, 'Verwaltervergütung', 'NON_RECOVERABLE', '600.00')];
  const lineOf = (v: Json, code: string): Json => v.werbungskosten.lines.find((l: Json) => l.line === code);
  const total = (v: Json, code: string) => lineOf(v, code)?.total.amount ?? '0.00';
  const figures = (v: Json) => [total(v, 'MAINTENANCE'), total(v, 'WEG_HAUSGELD'), v.capitalized.total.amount, total(v, 'AFA_BUILDING')];
  const afaItems = (v: Json) => lineOf(v, 'AFA_BUILDING').items.map((i: Json) => [i.kind, i.basis.amount, i.start.month, i.amount.amount]);
  const flagOf = (v: Json, code: string) => v.flags.filter((f: Json) => f.code === code).map((f: Json) => f.details);
  const reasons = (c: Json) => (c.flags.find((f: Json) => f.code === 'NOT_FINAL')?.details.reasons ?? []) as string[];
  const entry = (c: Json, sourceId: string | undefined) => c.sources.find((e: Json) => e.sourceId === sourceId);

  it(
    'the test case in both directions: the check, the views of 2027–2029 with the reversal and the item, the AfA, ASSESSMENT_CHANGE_175_AO',
    { timeout: 180_000 },
    async () => {
      at('2026-12-01');
      const pr = await api.link(PROPERTIES[0] as string);
      const owner = await api.party('Eigentümerin A (synthetisch)');
      const { acquisitionId: q } = await api.purchase({
        pr,
        buyers: [owner],
        share: '1/1',
        price: '250000.00',
        contract: '2026-12-01',
        transfer: '2027-01-01',
        allocation: { total: '250000.00', land: '50000.00', building: '200000.00' },
      });
      await api.own(pr, owner, '1/1', '2027-01-01', q);
      await api.confirm(q);
      await api.building(pr, [q]);
      const { wegId } = await api.post('/wegs', { displayName: 'WEG Beispielweg (synthetisch)' });
      const { membershipId: m } = await api.post(`/wegs/${wegId}/memberships`, {
        propertyReferenceId: pr,
        miteigentumsanteil: '50/1000',
        validFrom: '2027-01-01',
      });
      const account = await api.account();
      at('2027-07-01');
      const [r1] = await booked(account, 'OUTFLOW', '2027-06-10', [{ amount: eur('33320.00'), financialCategoryCode: 'MAINTENANCE', propertyReferenceId: pr }]);
      const performanceR1 = { from: '2027-05-03', until: '2027-05-28' };
      const r1Deductible = await classify({
        sourceId: r1,
        taxCategory: 'MAINTENANCE',
        treatment: 'DEDUCTIBLE',
        netAmount: eur('28000.00'),
        performance: performanceR1,
      });
      at('2028-07-01');
      await booked(account, 'OUTFLOW', '2028-06-15', [{ amount: eur('4800.00'), financialCategoryCode: 'WEG_NON_RECOVERABLE', propertyReferenceId: pr }]);
      at('2029-03-01');
      const s27 = await statementOf(m, 2027, ordinary);
      const s28 = await statementOf(m, 2028, [...ordinary, cost(3, 'Instandsetzung Treppenhaus', 'NON_RECOVERABLE', '2975.00')]);
      for (const st of [s27, s28]) {
        await classify({ sourceType: 'WEG_STATEMENT_COST_LINE', sourceId: st, sourcePosition: 4, taxCategory: 'NOT_RELEVANT', treatment: 'NOT_RELEVANT' });
      }
      const l1Body = { sourceType: 'WEG_STATEMENT_COST_LINE', sourceId: s28, sourcePosition: 3, taxCategory: 'MAINTENANCE', netAmount: eur('2500.00') };
      const performanceL1 = { from: '2028-09-04', until: '2028-09-22' };
      // 422 ITEMIZED_EVIDENCE_REQUIRED: itemised without a source reference; nothing written.
      const refused = await json(
        await call('POST', '/tax-classifications', { ...l1Body, treatment: 'DEDUCTIBLE', reviewState: 'USER_CONFIRMED', itemized: true }),
        422,
      );
      expect(refused.error.code).toBe('ITEMIZED_EVIDENCE_REQUIRED');
      const l1Deductible = await classify({
        ...l1Body,
        treatment: 'DEDUCTIBLE',
        performance: performanceL1,
        itemized: true,
        sourceReferences: ['Rechnung Treppenhaus der Verwaltung (synthetisch)'],
      });

      // Direction 1, read on 2029-03-01: 30,500.00, "15.25", R1 and L1 suggested, affectedYears [2027, 2028].
      const c1 = await api.check(q);
      expect([c1.status, c1.percentOfBasis, c1.sum.amount, c1.affectedYears]).toEqual(['ABOVE_THRESHOLD', '15.25', '30500.00', [2027, 2028]]);
      expect([entry(c1, r1).suggestedTreatment, entry(c1, s28).suggestedTreatment]).toEqual(['CAPITALIZED', 'CAPITALIZED']);
      expect(c1.flags.find((f: Json) => f.code === 'HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH').details.lines).toEqual([
        {
          statementId: s28,
          position: 3,
          inWindow: { lower: { amount: '2500.00', currency: 'EUR' }, upper: { amount: '2500.00', currency: 'EUR' } },
          cause: 'NOT_CLASSIFIED',
        },
      ]);
      expect(reasons(c1)).toContain('HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD');
      expect(reasons(c1)).not.toContain('HAUSGELD_LINE_NOT_ITEMIZED');
      // Before a person follows the suggestion no figure moves; both ended years carry the informative flag.
      const before = await Promise.all([2027, 2028].map((y) => api.view(pr, y)));
      expect(before.map(figures)).toEqual([
        ['33320.00', '0.00', '0.00', '4000.00'],
        ['0.00', '4800.00', '0.00', '4000.00'],
      ]);
      for (const [i, v] of before.entries()) {
        expect(flagOf(v, 'ASSESSMENT_CHANGE_175_AO')).toEqual([
          { acquisitionId: q, direction: 'ABOVE', sources: [expect.objectContaining({ sourceId: i === 0 ? r1 : s28 })] },
        ]);
      }

      // A follows the suggestion: R1 and L1 CAPITALIZED on Q.
      const r1Capitalized = await classify({
        sourceId: r1,
        taxCategory: 'MAINTENANCE',
        treatment: 'CAPITALIZED',
        netAmount: eur('28000.00'),
        performance: performanceR1,
        anschaffungsnaheAcquisitionId: q,
        supersedes: r1Deductible,
      });
      const l1Capitalized = await classify({
        ...l1Body,
        treatment: 'CAPITALIZED',
        performance: performanceL1,
        itemized: true,
        sourceReferences: ['Rechnung Treppenhaus der Verwaltung (synthetisch)'],
        anschaffungsnaheAcquisitionId: q,
        supersedes: l1Deductible,
      });
      const c2 = await api.check(q);
      // The line keeps counting (rule item 1); the open flag is gone.
      expect([c2.status, c2.percentOfBasis, c2.sum.amount]).toEqual(['ABOVE_THRESHOLD', '15.25', '30500.00']);
      expect(c2.flags.map((f: Json) => f.code)).not.toContain('HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH');
      const [v27, v28, v29] = await Promise.all([2027, 2028, 2029].map((y) => api.view(pr, y)));
      expect([v27, v28, v29].map(figures)).toEqual([
        ['0.00', '0.00', '33320.00', '4666.40'],
        ['0.00', '1825.00', '2975.00', '4725.90'],
        ['0.00', '0.00', '0.00', '4725.90'],
      ]);
      expect(afaItems(v28)).toEqual([
        ['ACQUISITION', '200000.00', '2027-01', '4000.00'],
        ['CAPITALIZED_ITEM', '33320.00', '2027-01', '666.40'],
        ['CAPITALIZED_ITEM', '2975.00', '2028-01', '59.50'],
      ]);
      // The reversal on WEG_HAUSGELD and the item in capitalized: equal and opposite, the owner's part as the property's.
      const reversal = lineOf(v28, 'WEG_HAUSGELD').items.find((i: Json) => i.flags.some((f: Json) => f.code === 'HAUSGELD_SHARE_CAPITALIZED'));
      expect([reversal.sourceType, reversal.sourceId, reversal.sourcePosition, reversal.amount.amount]).toEqual([
        'WEG_STATEMENT_COST_LINE',
        s28,
        3,
        '-2975.00',
      ]);
      expect(v28.capitalized.items.map((i: Json) => [i.sourceType, i.sourcePosition, i.amount.amount])).toEqual([['WEG_STATEMENT_COST_LINE', 3, '2975.00']]);
      expect(v28.owners.map((o: Json) => o.capitalized.total.amount)).toEqual(['2975.00']);
      expect(flagOf(v28, 'HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED')).toEqual([]);
      // The owner's view: the same figures.
      expect(figures(await api.view(pr, 2028, owner))).toEqual(['0.00', '1825.00', '2975.00', '4725.90']);
      // Direction 2, read on 2030-03-01: the refund X1 (net 500.00) brings the sum to exactly 30,000.00, not above.
      at('2029-04-20');
      const [x1] = await booked(account, 'INFLOW', '2029-04-15', [{ amount: eur('595.00'), financialCategoryCode: 'MAINTENANCE', propertyReferenceId: pr }]);
      await classify({ sourceId: x1, taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE', netAmount: eur('500.00'), performance: performanceR1 });
      at('2030-03-01');
      const c3 = await api.check(q);
      expect([c3.status, c3.percentOfBasis, c3.sum.amount, c3.affectedYears]).toEqual(['NOT_ABOVE_THRESHOLD', '15.00', '30000.00', []]);
      for (const id of [r1, s28]) {
        expect(entry(c3, id).flags).toContainEqual({ code: 'ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE', details: { acquisitionId: q } });
      }
      const below = await Promise.all([2027, 2028].map((y) => api.view(pr, y)));
      // Nothing moves until A supersedes; both years say the assessment must be changed.
      expect(below.map(figures)).toEqual([
        ['0.00', '0.00', '33320.00', '4666.40'],
        ['0.00', '1825.00', '2975.00', '4725.90'],
      ]);
      for (const v of below) expect(flagOf(v, 'ASSESSMENT_CHANGE_175_AO')).toMatchObject([{ acquisitionId: q, direction: 'NO_LONGER_ABOVE' }]);
      // The „Rückabwicklung“: A supersedes both with DEDUCTIBLE; 2027 and 2028 as before, no additional AfA, X1 in 2029.
      await classify({
        sourceId: r1,
        taxCategory: 'MAINTENANCE',
        treatment: 'DEDUCTIBLE',
        netAmount: eur('28000.00'),
        performance: performanceR1,
        supersedes: r1Capitalized,
      });
      await classify({ ...l1Body, treatment: 'DEDUCTIBLE', performance: performanceL1, supersedes: l1Capitalized });
      const back = await Promise.all([2027, 2028, 2029].map((y) => api.view(pr, y)));
      expect(back.map(figures)).toEqual([
        ['33320.00', '0.00', '0.00', '4000.00'],
        ['0.00', '4800.00', '0.00', '4000.00'],
        ['-595.00', '0.00', '0.00', '4000.00'],
      ]);
      for (const v of back) expect(flagOf(v, 'ASSESSMENT_CHANGE_175_AO')).toEqual([]);
    },
  );

  it(
    'an owner from July and a line billed a year late: the AfA from the owner’s start (11.90, then 23.80) and from the year of the work (CAPITALIZED_YEAR_DIFFERS)',
    { timeout: 180_000 },
    async () => {
      at('2027-06-01');
      const pr = await api.link(PROPERTIES[1] as string);
      const owner = await api.party('Eigentümer B (synthetisch)');
      const { acquisitionId: q } = await api.purchase({
        pr,
        buyers: [owner],
        share: '1/1',
        price: '250000.00',
        contract: '2027-06-01',
        transfer: '2027-07-01',
        allocation: { total: '250000.00', land: '50000.00', building: '200000.00' },
      });
      await api.own(pr, owner, '1/1', '2027-07-01', q);
      await api.confirm(q);
      await api.building(pr, [q]);
      const { wegId } = await api.post('/wegs', { displayName: 'WEG Beispielhof (synthetisch)' });
      const { membershipId: m } = await api.post(`/wegs/${wegId}/memberships`, {
        propertyReferenceId: pr,
        miteigentumsanteil: '50/1000',
        validFrom: '2027-07-01',
      });
      at('2030-03-01');
      const s27 = await statementOf(m, 2027, [cost(3, 'Instandsetzung Aufzug', 'NON_RECOVERABLE', '1190.00')], '2027-07-01');
      const s29 = await statementOf(m, 2029, [cost(3, 'Instandsetzung Klingelanlage', 'NON_RECOVERABLE', '595.00')]);
      const capitalise = (sourceId: string, net: string, performance: { from: string; until: string }) =>
        classify({
          sourceType: 'WEG_STATEMENT_COST_LINE',
          sourceId,
          sourcePosition: 3,
          taxCategory: 'MAINTENANCE',
          treatment: 'CAPITALIZED',
          netAmount: eur(net),
          performance,
          itemized: true,
          sourceReferences: ['Rechnung der Verwaltung (synthetisch)'],
          anschaffungsnaheAcquisitionId: q,
        });
      await capitalise(s27, '1000.00', { from: '2027-09-06', until: '2027-09-24' });
      await capitalise(s29, '500.00', { from: '2028-11-03', until: '2028-11-20' });
      const items = (v: Json) =>
        lineOf(v, 'AFA_BUILDING')
          .items.filter((i: Json) => i.kind === 'CAPITALIZED_ITEM')
          .map((i: Json) => [
            i.basis.amount,
            i.start.month,
            i.months,
            i.amount.amount,
            i.flags.map((f: Json) => f.code).filter((c: string) => c === 'CAPITALIZED_YEAR_DIFFERS'),
          ]);
      const [v27, v28, v29] = await Promise.all([2027, 2028, 2029].map((y) => api.view(pr, y)));
      // July owner: the reversal in 2027, the item START_OF_YEAR counted from the owner's start (6/12 × 2 % × 1,190.00 =
      // 11.90), never 12 months (E2).
      expect([total(v27, 'WEG_HAUSGELD'), v27.capitalized.total.amount]).toEqual(['-1190.00', '1190.00']);
      expect(items(v27)).toEqual([['1190.00', '2027-01', 6, '11.90', []]]);
      // 2028: 23.80; the late-billed line's AfA from January 2028 (11.90), with the informative flag; no reversal yet.
      expect(items(v28)).toEqual([
        ['1190.00', '2027-01', 12, '23.80', []],
        ['595.00', '2028-01', 12, '11.90', ['CAPITALIZED_YEAR_DIFFERS']],
      ]);
      expect([total(v28, 'WEG_HAUSGELD'), v28.capitalized.total.amount]).toEqual(['0.00', '0.00']);
      // 2029: its reversal and item in the year of the statement's periodFrom (D2).
      expect([total(v29, 'WEG_HAUSGELD'), v29.capitalized.total.amount]).toEqual(['-595.00', '595.00']);
      // No Hausgeld deducted in 2027 or 2029: the open flag, the reversal stands (open question 8).
      expect(flagOf(v29, 'HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED')).toEqual([
        { ownerPartyId: owner, deducted: { amount: '0.00', currency: 'EUR' }, reversed: { amount: '595.00', currency: 'EUR' } },
      ]);
      expect(v29.review.open).toContainEqual({ code: 'HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED', count: 1 });
    },
  );

  it(
    'a statement superseded over HTTP after a line of it was capitalised (open question 9): the reversal, the item and the AfA item drop out; the successor’s line unjudged with PREDECESSOR_CLASSIFIED',
    { timeout: 180_000 },
    async () => {
      at('2026-12-01');
      const pr = await api.link(PROPERTIES[2] as string);
      const owner = await api.party('Eigentümerin C (synthetisch)');
      const { acquisitionId: q } = await api.purchase({
        pr,
        buyers: [owner],
        share: '1/1',
        price: '250000.00',
        contract: '2026-12-01',
        transfer: '2027-01-01',
        allocation: { total: '250000.00', land: '50000.00', building: '200000.00' },
      });
      await api.own(pr, owner, '1/1', '2027-01-01', q);
      await api.confirm(q);
      await api.building(pr, [q]);
      const { wegId } = await api.post('/wegs', { displayName: 'WEG Beispielgasse (synthetisch)' });
      const { membershipId: m } = await api.post(`/wegs/${wegId}/memberships`, {
        propertyReferenceId: pr,
        miteigentumsanteil: '50/1000',
        validFrom: '2027-01-01',
      });
      at('2029-03-01');
      const body = (supersedes: string | null) => ({
        financialYear: 2028,
        periodFrom: '2028-01-01',
        periodUntil: '2028-12-31',
        supersedes,
        costLines: [
          { position: 1, account: 'Hausmeister', group: 'RECOVERABLE', allocationKey: 'MEA', totalAmount: eur('36000.00'), unitShare: eur('1800.00') },
          {
            position: 3,
            account: 'Instandsetzung Treppenhaus',
            group: 'NON_RECOVERABLE',
            allocationKey: 'MEA',
            totalAmount: eur('59500.00'),
            unitShare: eur('2975.00'),
          },
        ],
        recoverableSubtotal: eur('1800.00'),
        nonRecoverableSubtotal: eur('2975.00'),
        totalCosts: eur('4775.00'),
        hausgeldRequested: eur('4775.00'),
        hausgeldPaid: eur('4775.00'),
        settlementPeak: eur('0.00'),
      });
      const confirmed = async (supersedes: string | null) => {
        const { statementId } = await json(await call('POST', `/weg-memberships/${m}/annual-statements`, body(supersedes)), 201);
        await json(await call('POST', `/weg-annual-statements/${statementId}/confirm`), 200);
        return statementId as string;
      };
      const old = await confirmed(null);
      await classify({
        sourceType: 'WEG_STATEMENT_COST_LINE',
        sourceId: old,
        sourcePosition: 3,
        taxCategory: 'MAINTENANCE',
        treatment: 'CAPITALIZED',
        netAmount: eur('2500.00'),
        performance: { from: '2028-09-04', until: '2028-09-22' },
        itemized: true,
        sourceReferences: ['Rechnung Treppenhaus der Verwaltung (synthetisch)'],
        anschaffungsnaheAcquisitionId: q,
      });
      const capitalisedItems = (v: Json) => afaItems(v).filter((i: Json[]) => i[0] === 'CAPITALIZED_ITEM');
      const before = await api.view(pr, 2028);
      expect([total(before, 'WEG_HAUSGELD'), before.capitalized.total.amount]).toEqual(['-2975.00', '2975.00']);
      expect(capitalisedItems(before)).toEqual([['CAPITALIZED_ITEM', '2975.00', '2028-01', '59.50']]);

      // The statement is superseded over HTTP; the old line's classification stays current (superseded_at null), but its
      // statement is SUPERSEDED: on the next read the reversal, the item and the AfA item are gone (counter-check above).
      const successor = await confirmed(old);
      const after = await api.view(pr, 2028);
      expect([total(after, 'WEG_HAUSGELD'), after.capitalized.total.amount, after.capitalized.items]).toEqual(['0.00', '0.00', []]);
      expect(lineOf(after, 'WEG_HAUSGELD')?.items ?? []).toEqual([]);
      expect(capitalisedItems(after)).toEqual([]);
      expect(afaItems(after)).toEqual([['ACQUISITION', '200000.00', '2027-01', '4000.00']]);
      const stillCurrent = await api.ctx.pool.query(
        `SELECT count(*)::int AS n FROM tax_classification WHERE weg_annual_statement_id = $1 AND weg_cost_line_position = 3 AND superseded_at IS NULL AND treatment = 'CAPITALIZED'`,
        [old],
      );
      expect(stillCurrent.rows[0].n).toBe(1);
      // The check: only the successor's line, unjudged, with PREDECESSOR_CLASSIFIED naming the old classification.
      const check = await api.check(q);
      const notCounted = check.flags.find((f: Json) => f.code === 'WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED');
      expect(notCounted.details.statementIds).toEqual([successor]);
      expect(notCounted.details.lines).toMatchObject([
        { statementId: successor, position: 3, flags: [{ code: 'PREDECESSOR_CLASSIFIED', details: { statementId: old } }] },
      ]);
    },
  );
});
