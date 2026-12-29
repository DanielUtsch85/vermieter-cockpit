import { describe, expect, it } from 'vitest';
import { PROPERTIES, databaseUrl, useAcc8, type Json } from './phase-8-acceptance.test-support.js';
import { standardMethodBody } from './infrastructure/postgres/depreciation-method.test-support.js';

/**
 * §59K "An Entry with Evidence from the Start, Entered after Earlier Years Are Closed" (VC-X-160; Entscheidung des
 * Projektinhabers, 2026-12-29) end to end, through the HTTP API wired as in main.ts, on the decision's example (synthetic):
 * purchase 2015-04-01 (contract 2015-03-01), building part 180,000.00, completed 1958 (2 %, shorter below 50 years), A 3/5
 * (108,000.00), B 2/5 (72,000.00), a Gutachten dated and valued 2015-04-01 with `n` = 30, first open year 2023, entered
 * in 2026. Created with the declared AfA (0097's guard accepts it), released with the shown values, read back: each owner's
 * closed years in its own series and the residual from January 2023; an owner differing reads DECLARED_AFA_DIFFERS from
 * 2023; without the first open year every year from 2015 is not computable. No personal data.
 */
describe.skipIf(databaseUrl === undefined)('an entry from the start with closed years (§59K, VC-X-160) end to end', () => {
  const api = useAcc8('from_start_closed_e2e');
  const { at, get, post, call, schedule } = api;
  const NOTE = 'Restwert ab dem ersten offenen Jahr freigegeben, Steuerberatung, 2026-10-01 (synthetisch)';

  async function setUp(property: number) {
    at('2015-04-01');
    const pr = await api.link(PROPERTIES[property] as string);
    const [a, b] = [await api.party('Käuferin A'), await api.party('Käufer B')].sort() as [string, string];
    const { acquisitionId: w } = await api.purchase({
      pr,
      buyers: [a, b],
      share: '1/1',
      price: '200000.00',
      contract: '2015-03-01',
      transfer: '2015-04-01',
      costs: [],
      allocation: { total: '200000.00', land: '20000.00', building: '180000.00' },
    });
    await api.own(pr, a, '3/5', '2015-04-01', w);
    await api.own(pr, b, '2/5', '2015-04-01', w);
    await api.confirm(w);
    at('2026-10-30');
    const advisor = await api.party('Steuerberatung S');
    return { pr, a, b, w, advisor };
  }
  const declared = (partyId: string, amount: string) => ({
    partyId,
    throughYear: 2022,
    amount: { amount, currency: 'EUR' },
    evidenceReference: 'Steuerbescheide 2015–2022 (synthetisch)',
  });

  it(
    'created with O 2023 and the declared AfA, released with the shown values: A on 1/30, B on the band rate; B differing then; O missing',
    { timeout: 120_000 },
    async () => {
      const { pr, a, b, w, advisor } = await setUp(0);
      const entry = (extra: Record<string, unknown> = {}) => ({
        acquisitionId: w,
        usefulLifeYears: 30,
        evidence: {
          source: 'Gutachten zur Restnutzungsdauer (synthetisch)',
          date: '2015-04-01',
          valuationDate: '2015-04-01',
          documentReference: 'Gutachten Nr. 0000-SYN',
        },
        reviewState: 'ADVISOR_CONFIRMED',
        advisorPartyId: advisor,
        releaseNote: NOTE,
        firstOpenYear: 2023,
        // A: the 1/30 series through 2022 (27,900.00); B: the band-rate series (11,160.00).
        declaredAfa: [declared(a, '27900.00'), declared(b, '11160.00')],
        ...extra,
      });
      const created = await post('/depreciation-assets', {
        propertyReferenceId: pr,
        buildingCompletionYear: 1958,
        reviewState: 'CONFIRMED',
        purchaseMethods: [standardMethodBody(w)],
        shorterUsefulLives: [entry()],
      });
      const assetId = created.assetId as string;
      expect(created.shorterUsefulLives[0]).toMatchObject({ firstOpenYear: 2023, reviewState: 'ADVISOR_CONFIRMED' });
      const amend = async (e: Record<string, unknown>) => {
        const { version } = await get(`/depreciation-assets/${assetId}`);
        const res = await call('POST', `/depreciation-assets/${assetId}/amend`, { shorterUsefulLives: [e] }, { headers: { 'if-match': `"${version}"` } });
        expect(res.status).toBe(200);
        return (await res.json()) as Json;
      };
      const ownersOf = async (from: number, to: number) =>
        (await schedule(assetId, `from=${from}&to=${to}`)).components[0].years.map((y: Json) => [
          y.year,
          ...[a, b].map((p) => y.owners.find((o: Json) => o.ownerPartyId === p)?.amount?.amount ?? null),
        ]);
      const reasonsOf = async (year: number, partyId: string) =>
        (await schedule(assetId, `from=${year}&to=${year}`)).components[0].years[0].owners.find((o: Json) => o.ownerPartyId === partyId).reasons;

      // Shown before the release: S 2023-01, L 2045-03, R_A 80,100.00, R_B 60,840.00.
      const block = (await schedule(assetId, 'from=2023&to=2023')).components[0].shorterUsefulLifeRelease;
      expect(block).toMatchObject({ switchMonth: '2023-01', lastMonth: '2045-03', firstOpenYear: 2023, state: 'NOT_RELEASED' });
      const values = block.residualValues.map((r: Json) => ({ partKey: r.partKey, amount: r.amount }));
      expect(Object.fromEntries(values.map((r: Json) => [r.partKey, r.amount.amount]))).toEqual({ [`OWNER:${a}`]: '80100.00', [`OWNER:${b}`]: '60840.00' });
      expect((await reasonsOf(2023, a)).map((r: Json) => [r.code, r.details.missing])).toEqual([['SHORTER_USEFUL_LIFE_RELEASE_MISSING', ['CONFIRMED_VALUES']]]);

      // Released with the shown values: A's closed years 1/30, B's the band; the residual from January 2023.
      await amend(entry({ confirmedRelease: { switchMonth: '2023-01', lastMonth: '2045-03', residualValues: values, switchYearForecast: true } }));
      expect((await schedule(assetId, 'from=2023&to=2023')).components[0].shorterUsefulLifeRelease.state).toBe('RELEASED');
      expect(await ownersOf(2015, 2016)).toEqual([
        [2015, '2700.00', '1080.00'],
        [2016, '3600.00', '1440.00'],
      ]);
      expect(await ownersOf(2022, 2023)).toEqual([
        [2022, '3600.00', '1440.00'],
        [2023, '3600.00', '2734.38'],
      ]);
      // 2045 is the last year (L 2045-03): the schedule ends there.
      expect(await ownersOf(2045, 2046)).toEqual([[2045, '900.00', '683.64']]);
      const flags2016 = (await schedule(assetId, 'from=2016&to=2016')).components[0].years[0].owners.flatMap((o: Json) => o.flags.map((f: Json) => f.code));
      expect(flags2016.filter((c: string) => c === 'SHORTER_LIFE_YEAR_CLOSED')).toHaveLength(2);

      // Edge case 9 (B6, „dasselbe Blatt“; VC-X-155): the entry sheet is served and names per owner both series and the one matched.
      const sheet = await call('GET', `/depreciation-assets/${assetId}/shorter-life-entries/${w}/entry-sheet.md`);
      expect(sheet.status).toBe(200);
      const markdown = await sheet.text();
      expect(markdown).toContain(
        '  - Reihe der abgeschlossenen Jahre (§59K): 1/n-Reihe ab Beginn 27.900,00 €; Bandsatz-Reihe 16.740,00 €; die erklärte AfA entspricht der 1/n-Reihe ab Beginn\n',
      );
      expect(markdown).toContain(
        '  - Reihe der abgeschlossenen Jahre (§59K): 1/n-Reihe ab Beginn 18.600,00 €; Bandsatz-Reihe 11.160,00 €; die erklärte AfA entspricht der Bandsatz-Reihe\n',
      );
      expect(sheet.headers.get('x-entry-sheet-sha256')).toBe(
        (await schedule(assetId, 'from=2023&to=2023')).components[0].shorterUsefulLifeRelease.entrySheet.sha256,
      );

      // B's declared AfA a cent off both series: B from 2023 not computable, both values named. The amend changed the
      // entry, so the stored values are dropped (VC-X-111) and CONFIRMED_VALUES is named beside it; the closed years stand.
      await amend(entry({ declaredAfa: [declared(a, '27900.00'), declared(b, '11160.01')] }));
      expect((await reasonsOf(2023, b)).map((r: Json) => r.code)).toEqual(['SHORTER_USEFUL_LIFE_RELEASE_MISSING', 'DECLARED_AFA_DIFFERS']);
      expect(await reasonsOf(2023, b)).toContainEqual({
        code: 'DECLARED_AFA_DIFFERS',
        details: {
          acquisitionId: w,
          throughYear: 2022,
          declaredAfa: { amount: '11160.01', currency: 'EUR' },
          computedAfa: { amount: '18600.00', currency: 'EUR' },
          bandRateAfa: { amount: '11160.00', currency: 'EUR' },
        },
      });
      // B's closed years now show the 1/30 series (2,400.00); A's stay on its series; A's 2023 is not B's block.
      expect(await ownersOf(2022, 2023)).toEqual([
        [2022, '3600.00', '2400.00'],
        [2023, null, null],
      ]);
      expect((await reasonsOf(2023, a)).map((r: Json) => [r.code, r.details.missing])).toEqual([['SHORTER_USEFUL_LIFE_RELEASE_MISSING', ['CONFIRMED_VALUES']]]);

      // Without the first open year (and so without the declared AfA, 0097's guard): every year from 2015 not computable.
      await amend(entry({ firstOpenYear: null, declaredAfa: [] }));
      expect(await ownersOf(2015, 2016)).toEqual([
        [2015, null, null],
        [2016, null, null],
      ]);
      expect((await reasonsOf(2015, a)).map((r: Json) => [r.code, r.details.missing])).toEqual([
        ['SHORTER_USEFUL_LIFE_RELEASE_MISSING', ['FIRST_OPEN_YEAR', 'CONFIRMED_VALUES', 'DECLARED_AFA']],
      ]);
      // O = Y1: FROM_START as before §59K, 1/30 from 2015-04 for both, no release asked for.
      await amend(entry({ firstOpenYear: 2015, declaredAfa: [], reviewState: 'CONFIRMED', advisorPartyId: null, releaseNote: null }));
      expect(await ownersOf(2015, 2016)).toEqual([
        [2015, '2700.00', '1800.00'],
        [2016, '3600.00', '2400.00'],
      ]);
      expect((await schedule(assetId, 'from=2015&to=2015')).components[0].shorterUsefulLifeRelease).toBeNull();
    },
  );
});
