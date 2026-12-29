import { describe, expect, it } from 'vitest';
import { PROPERTIES, REALM_B, databaseUrl, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * §59I "Amendment: the release confirms the three values" (VC-X-111; Entscheidung des Projektinhabers, 2026-12-20) end
 * to end, through the HTTP API wired as in main.ts, on ACC8's purchase (synthetic: building 254,400.00, transfer
 * 2026-07-01, A 3/5, B 2/5) with a Gutachten of n = 30 years to the Stichtag 2028-03-01, first open year 2028: the block
 * shows S 2028-03, L 2058-02, R_A 147,552.00 and R_B 98,368.00 before the release; another Realm is 404 first; a
 * `confirmedRelease` on an entry not released is 400, a different value 422, both writing nothing; the shown values are
 * stored per part; an unchanged released entry keeps them; a moved R turns the years from S into VALUES_CHANGED.
 */
describe.skipIf(databaseUrl === undefined)('the release confirms the three values (§59I Amendment, VC-X-111) end to end', () => {
  const api = useAcc8('release_values_e2e');
  const { at, get, call, schedule } = api;
  const NOTE = 'Restwertmethode freigegeben, Steuerberatung, 2029-02-01 (synthetisch)';

  async function setUp() {
    at('2026-07-01');
    const pr = await api.link(PROPERTIES[0] as string);
    const [a, b] = [await api.party('Käuferin A'), await api.party('Käufer B')].sort() as [string, string];
    const { acquisitionId: w } = await api.purchase({
      pr,
      buyers: [a, b],
      share: '1/1',
      price: '300000.00',
      contract: '2026-05-20',
      transfer: '2026-07-01',
      costs: [
        ['REAL_ESTATE_TRANSFER_TAX', '15000.00'],
        ['NOTARY', '3000.00'],
        ['FINANCING_RELATED', '1200.00'],
      ],
      allocation: { total: '318000.00', land: '63600.00', building: '254400.00' },
    });
    await api.own(pr, a, '3/5', '2026-07-01', w);
    await api.own(pr, b, '2/5', '2026-07-01', w);
    await api.confirm(w);
    const advisor = await api.party('Steuerberatung S');
    return { a, b, w, advisor, building: await api.building(pr, [w]) };
  }

  it(
    'shown before the release; 404 from another Realm, 400 and 422 write nothing; stored per part; kept; VALUES_CHANGED; released again',
    { timeout: 120_000 },
    async () => {
      const { a, b, w, advisor, building } = await setUp();
      at('2029-02-15');
      const declared = [
        { partyId: a, throughYear: 2027, amount: { amount: '4579.20', currency: 'EUR' }, evidenceReference: 'Steuerbescheide 2026–2027 (synthetisch)' },
        { partyId: b, throughYear: 2027, amount: { amount: '3052.80', currency: 'EUR' }, evidenceReference: 'Steuerbescheide 2026–2027 (synthetisch)' },
      ];
      const entry = (extra: Record<string, unknown> = {}) => ({
        acquisitionId: w,
        usefulLifeYears: 30,
        evidence: {
          source: 'Gutachten zur Restnutzungsdauer (synthetisch)',
          date: '2028-03-01',
          valuationDate: '2028-03-01',
          documentReference: 'Gutachten Nr. 0000-SYN',
        },
        reviewState: 'ADVISOR_CONFIRMED',
        advisorPartyId: advisor,
        releaseNote: NOTE,
        firstOpenYear: 2028,
        declaredAfa: declared,
        ...extra,
      });
      const amendRaw = async (body: Record<string, unknown>, options: { realm?: string } = {}) => {
        const { version } = await get(`/depreciation-assets/${building}`);
        return call('POST', `/depreciation-assets/${building}/amend`, body, { headers: { 'if-match': `"${version}"` }, ...options });
      };
      const amend = async (e: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
        const res = await amendRaw({ shorterUsefulLives: [e], ...extra });
        expect(res.status).toBe(200);
        return (await res.json()) as Json;
      };
      // The asset's facts amended (the completion year) leave it UNREVIEWED: confirmed again, as a user would.
      const confirmAsset = async () => {
        const { version } = await get(`/depreciation-assets/${building}`);
        const res = await call('POST', `/depreciation-assets/${building}/confirm`, { reviewState: 'CONFIRMED' }, { headers: { 'if-match': `"${version}"` } });
        expect(res.status).toBe(200);
      };
      const state = async () => ({
        assets: (await api.ctx.pool.query(`SELECT id, version FROM depreciation_asset ORDER BY id`)).rows,
        lives: (await api.ctx.pool.query(`SELECT * FROM depreciation_asset_useful_life ORDER BY asset_id`)).rows,
        values: (
          await api.ctx.pool.query(
            `SELECT part_key, owner_party_id, amount::text, currency FROM depreciation_asset_useful_life_release_value ORDER BY part_key`,
          )
        ).rows,
        audits: (await api.ctx.pool.query(`SELECT count(*)::int AS n FROM audit_record`)).rows[0].n as number,
      });
      const blockOf = async () => (await schedule(building, 'from=2028&to=2028')).components[0].shorterUsefulLifeRelease;
      const reasons2028 = async () => (await schedule(building, 'from=2028&to=2028')).components[0].years[0].owners.flatMap((o: Json) => o.reasons);
      const amounts2028 = async () =>
        Object.fromEntries(
          (await schedule(building, 'from=2028&to=2028')).components[0].years[0].owners.map((o: Json) => [o.ownerPartyId, o.amount?.amount ?? null]),
        );
      const parts = (rA: string, rB: string) =>
        [
          { partKey: `OWNER:${a}`, amount: { amount: rA, currency: 'EUR' } },
          { partKey: `OWNER:${b}`, amount: { amount: rB, currency: 'EUR' } },
        ].sort((x, y) => x.partKey.localeCompare(y.partKey));
      const confirmed = (rA = '147552.00', rB = '98368.00', months: Record<string, string> = {}) => ({
        switchMonth: '2028-03',
        lastMonth: '2058-02',
        residualValues: parts(rA, rB),
        // VC-X-154 rule 3: the fourth statement, required and only `true`.
        switchYearForecast: true,
        ...months,
      });

      // Rule 1: the late entry, not yet released, shows its block (the values the advisor's statement is compared with).
      await amend(entry({ reviewState: 'UNREVIEWED', advisorPartyId: null }));
      const shown = await blockOf();
      expect(shown).toMatchObject({
        acquisitionId: w,
        valuationDate: '2028-03-01',
        switchMonth: '2028-03',
        lastMonth: '2058-02',
        firstOpenYear: 2028,
        state: 'NOT_RELEASED',
      });
      expect(shown.residualValues.map((r: Json) => ({ partKey: r.partKey, amount: r.amount }))).toEqual(parts('147552.00', '98368.00'));
      // VC-X-154 rules 1 and 2: the switch year and the forecast in the text.
      expect(shown.switchYear).toBe(2028);
      expect(shown.text).toContain(
        'Prognose für das Wechseljahr 2028: Die Restnutzungsdauer ab dem Stichtag trägt unter Einschluss der Änderungen bis 2028 die Monate bis Februar 2058 (Aussage der Kanzlei, von DE nicht geprüft)',
      );
      expect(shown.text).toContain('Freigeben nur, wenn die Kanzlei genau diese Werte und die Prognose für das Wechseljahr bestätigt.');

      // Released without confirmedRelease: accepted (238-4), not released, CONFIRMED_VALUES missing, no values stored.
      await amend(entry());
      expect((await reasons2028()).map((r: Json) => [r.code, r.details.missing])).toEqual([
        ['SHORTER_USEFUL_LIFE_RELEASE_MISSING', ['CONFIRMED_VALUES']],
        ['SHORTER_USEFUL_LIFE_RELEASE_MISSING', ['CONFIRMED_VALUES']],
      ]);
      expect((await state()).values).toEqual([]);

      // Edge case 7: another Realm's asset is 404 before anything else; on an entry not ADVISOR_CONFIRMED, 400; nothing written.
      const before = await state();
      const foreign = await amendRaw({ shorterUsefulLives: [entry({ confirmedRelease: confirmed('1.00') })] }, { realm: REALM_B });
      expect(foreign.status).toBe(404);
      const notAllowed = await amendRaw({ shorterUsefulLives: [entry({ reviewState: 'NEEDS_REVIEW', advisorPartyId: null, confirmedRelease: confirmed() })] });
      expect([notAllowed.status, ((await notAllowed.json()) as Json).error]).toMatchObject([
        400,
        { code: 'FIELD_NOT_ALLOWED', details: { field: 'confirmedRelease', index: 0 } },
      ]);
      // A part sent twice (A's amount for B's part key left out) is 400 DUPLICATE at the boundary (review of #538).
      const [first] = confirmed().residualValues;
      const twice = await amendRaw({ shorterUsefulLives: [entry({ confirmedRelease: { ...confirmed(), residualValues: [first, first] } })] });
      expect(twice.status).toBe(400);
      expect(JSON.stringify(await twice.json())).toContain('DUPLICATE');
      // Rule 3: one value a cent off (or the old January rule's month) is 422 RELEASE_VALUES_DIFFER, nothing written.
      const differs = await amendRaw({ shorterUsefulLives: [entry({ confirmedRelease: confirmed('147552.01') })] });
      expect([differs.status, ((await differs.json()) as Json).error]).toMatchObject([
        422,
        {
          code: 'RELEASE_VALUES_DIFFER',
          details: {
            index: 0,
            acquisitionId: w,
            computed: { switchMonth: '2028-03', lastMonth: '2058-02' },
            sent: { switchMonth: '2028-03', lastMonth: '2058-02', residualValues: parts('147552.01', '98368.00') },
          },
        },
      ]);
      expect((await amendRaw({ shorterUsefulLives: [entry({ confirmedRelease: confirmed(undefined, undefined, { switchMonth: '2028-01' }) })] })).status).toBe(
        422,
      );
      // VC-X-154 rule 3: without the forecast, or with any value but `true`, 400 VALIDATION_ERROR naming the field; nothing written.
      const withoutForecast = (() => {
        const { switchYearForecast, ...rest } = confirmed();
        void switchYearForecast;
        return rest;
      })();
      for (const sent of [withoutForecast, { ...confirmed(), switchYearForecast: false }, { ...confirmed(), switchYearForecast: 'true' }]) {
        const refused = await amendRaw({ shorterUsefulLives: [entry({ confirmedRelease: sent })] });
        const body = (await refused.json()) as Json;
        expect([refused.status, body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
        expect(body.error.details.fields.map((f: Json) => f.field)).toEqual(['shorterUsefulLives.0.confirmedRelease.switchYearForecast']);
      }
      expect(await state()).toEqual(before);

      // The shown values: stored per part with the release; the years from S computed (A 4,607.47, B 3,071.64 in 2028).
      await amend(entry({ confirmedRelease: confirmed() }));
      const stored = await state();
      expect(stored.values).toEqual(
        [
          { part_key: `OWNER:${a}`, owner_party_id: a, amount: '147552.00', currency: 'EUR' },
          { part_key: `OWNER:${b}`, owner_party_id: b, amount: '98368.00', currency: 'EUR' },
        ].sort((x, y) => x.part_key.localeCompare(y.part_key)),
      );
      expect(stored.lives[0]).toMatchObject({
        released_switch_month: '2028-03',
        released_last_month: '2058-02',
        released_switch_year_forecast: true,
        review_state: 'ADVISOR_CONFIRMED',
      });
      expect((await blockOf()).state).toBe('RELEASED');
      expect(await reasons2028()).toEqual([]);
      expect(await amounts2028()).toEqual({ [a]: '4607.47', [b]: '3071.64' });

      // An unchanged released entry sent again keeps its values without confirmedRelease; if it sends one, it is compared.
      await amend(entry());
      expect((await state()).values).toEqual(stored.values);
      expect((await state()).lives[0].released_switch_year_forecast).toBe(true);
      const noOp = await amendRaw({ shorterUsefulLives: [entry({ confirmedRelease: confirmed('147552.01') })] });
      expect(noOp.status).toBe(422);
      expect((await state()).values).toEqual(stored.values);

      // Rule 4: an earlier completion year (band 2.5 %) moves only R: VALUES_CHANGED from S, released and computed named.
      await amend(entry(), { buildingCompletionYear: 1920 });
      await confirmAsset();
      expect((await blockOf()).state).toBe('VALUES_CHANGED');
      const changed = (await reasons2028()).find((r: Json) => r.code === 'SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED');
      expect(changed.details.released.residualValues.map((r: Json) => r.amount.amount).sort()).toEqual(['147552.00', '98368.00']);
      expect(changed.details.computed.residualValues.map((r: Json) => r.amount.amount).sort()).toEqual(['146280.00', '97520.00']);
      expect(Object.values(await amounts2028())).toEqual([null, null]);

      // Released again with the new values (and the declared AfA matching the band): computed again.
      const declared25 = [
        { ...declared[0], amount: { amount: '5724.00', currency: 'EUR' } },
        { ...declared[1], amount: { amount: '3816.00', currency: 'EUR' } },
      ];
      await amend(entry({ declaredAfa: declared25, confirmedRelease: confirmed('146280.00', '97520.00') }), { buildingCompletionYear: 1920 });
      await confirmAsset();
      expect((await blockOf()).state).toBe('RELEASED');
      expect(Object.values(await amounts2028()).every((x) => x !== null)).toBe(true);

      // A lower review state drops the stored values (rule 3: only an ADVISOR_CONFIRMED entry holds them).
      await amend(entry({ reviewState: 'NEEDS_REVIEW', advisorPartyId: null, declaredAfa: declared25 }), { buildingCompletionYear: 1920 });
      expect((await state()).values).toEqual([]);
      expect((await state()).lives[0]).toMatchObject({ released_switch_month: null, released_last_month: null, released_switch_year_forecast: null });

      // VC-X-154 rule 4: a release from before (months and values stored, no forecast; written past the command) reads
      // CONFIRMED_VALUES and NOT_RELEASED until it is released again; no backfill.
      await amend(entry({ declaredAfa: declared25, confirmedRelease: confirmed('146280.00', '97520.00') }), { buildingCompletionYear: 1920 });
      await confirmAsset();
      expect((await blockOf()).state).toBe('RELEASED');
      await api.ctx.pool.query(`UPDATE depreciation_asset_useful_life SET released_switch_year_forecast = NULL`);
      expect((await blockOf()).state).toBe('NOT_RELEASED');
      expect((await reasons2028()).map((r: Json) => [r.code, r.details.missing])).toEqual([
        ['SHORTER_USEFUL_LIFE_RELEASE_MISSING', ['CONFIRMED_VALUES']],
        ['SHORTER_USEFUL_LIFE_RELEASE_MISSING', ['CONFIRMED_VALUES']],
      ]);
      // An unchanged amend keeps it as it is (no statement written for it); released again, it holds the forecast.
      await amend(entry({ declaredAfa: declared25 }), { buildingCompletionYear: 1920 });
      expect((await state()).lives[0]).toMatchObject({ released_switch_month: '2028-03', released_switch_year_forecast: null });
      await amend(entry({ declaredAfa: declared25, confirmedRelease: confirmed('146280.00', '97520.00') }), { buildingCompletionYear: 1920 });
      expect((await state()).lives[0].released_switch_year_forecast).toBe(true);
    },
  );
});
