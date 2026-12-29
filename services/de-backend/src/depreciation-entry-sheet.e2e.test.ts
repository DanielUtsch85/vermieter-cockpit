import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PROPERTIES, REALM_B, databaseUrl, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * §59I "Amendment: a read-only entry sheet per late entry" (VC-X-155; Entscheidung des Projektinhabers, 2026-12-29) end
 * to end, through the HTTP API wired as in main.ts, on the purchase of VC-X-111's e2e test (synthetic: building
 * 254,400.00, transfer 2026-07-01, A 3/5, B 2/5, a Gutachten of n = 30 years to the Stichtag 2028-03-01, first open year
 * 2028): the sheet names the property's cached display name and both owners; its header is SHA-256 of the body and
 * equals the schedule's `entrySheet.sha256`; another Realm is `404` before the entry is looked up (mutation 6); without an
 * entry `404` with `acquisitionId`; a download writes nothing (no AuditRecord, rule 8 and the decision of 2026-12-29).
 */
describe.skipIf(databaseUrl === undefined)('the entry sheet of a late entry (§59I amendment, VC-X-155) end to end', () => {
  const api = useAcc8('entry_sheet_e2e');
  const { at, get, call, schedule } = api;

  it('served with its checksum, linked from the schedule, 404 from another Realm first, writes nothing', { timeout: 120_000 }, async () => {
    at('2026-07-01');
    const pr = await api.link(PROPERTIES[0] as string);
    const [a, b] = [await api.party('Käuferin A (synthetisch)'), await api.party('Käufer B (synthetisch)')].sort() as [string, string];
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
      ],
      allocation: { total: '318000.00', land: '63600.00', building: '254400.00' },
    });
    await api.own(pr, a, '3/5', '2026-07-01', w);
    await api.own(pr, b, '2/5', '2026-07-01', w);
    await api.confirm(w);
    const building = await api.building(pr, [w]);
    at('2029-02-15');
    const { version } = await get(`/depreciation-assets/${building}`);
    const amended = await call(
      'POST',
      `/depreciation-assets/${building}/amend`,
      {
        shorterUsefulLives: [
          {
            acquisitionId: w,
            usefulLifeYears: 30,
            evidence: {
              source: 'Gutachten zur Restnutzungsdauer (synthetisch)',
              date: '2028-03-01',
              valuationDate: '2028-03-01',
              documentReference: 'Gutachten Nr. 0000-SYN',
            },
            reviewState: 'UNREVIEWED',
            advisorPartyId: null,
            releaseNote: null,
            firstOpenYear: 2028,
            declaredAfa: [
              { partyId: a, throughYear: 2027, amount: { amount: '4579.20', currency: 'EUR' }, evidenceReference: 'Steuerbescheide 2026–2027 (synthetisch)' },
              { partyId: b, throughYear: 2027, amount: { amount: '3052.80', currency: 'EUR' }, evidenceReference: 'Steuerbescheide 2026–2027 (synthetisch)' },
            ],
          },
        ],
      },
      { headers: { 'if-match': `"${version}"` } },
    );
    expect(amended.status, await amended.clone().text()).toBe(200);

    const path = `/depreciation-assets/${building}/shorter-life-entries/${w}/entry-sheet.md`;
    const writes = async () => ({
      audits: (await api.ctx.pool.query(`SELECT count(*)::int AS n FROM audit_record`)).rows[0].n as number,
      assets: (await api.ctx.pool.query(`SELECT id, version FROM depreciation_asset ORDER BY id`)).rows,
      idempotency: (await api.ctx.pool.query(`SELECT count(*)::int AS n FROM idempotency_key`)).rows[0].n as number,
    });
    const before = await writes();

    const res = await call('GET', path);
    expect(res.status).toBe(200);
    const bytes = Buffer.from(await res.arrayBuffer());
    const body = bytes.toString('utf8');
    // Test 3: the header is SHA-256 of exactly these bytes, and the schedule's block names the same.
    const sha = createHash('sha256').update(bytes).digest('hex');
    expect(res.headers.get('x-entry-sheet-sha256')).toBe(sha);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe(`attachment; filename="eintragsblatt-${building}-${w}.md"`);
    const block = (await schedule(building, 'from=2028&to=2028')).components[0].shorterUsefulLifeRelease;
    expect(block.entrySheet).toEqual({ path, sha256: sha, version: 1 });
    // Test 2: a second request, the same bytes; a range or owner filter on the schedule does not move the checksum.
    expect(Buffer.from(await (await call('GET', path)).arrayBuffer()).equals(bytes)).toBe(true);
    expect((await schedule(building, `from=2030&to=2031&ownerPartyId=${a}`)).components[0].shorterUsefulLifeRelease.entrySheet.sha256).toBe(sha);

    // The owners' names and the property's cached display name are on the sheet; DE holds no tenant data (rule 8).
    expect(body).toContain('- Objekt: Wohnung Beispielallee 1\n');
    expect(body).toContain('Käuferin A (synthetisch)');
    expect(body).toContain('Käufer B (synthetisch)');
    expect(body).toContain('- Umstellungsmonat S: März 2028\n');
    expect(body).toContain('147.552,00 €');
    expect(body).toContain('98.368,00 €');
    expect(body).not.toMatch(/Mieter|Tenant|tenant/);

    // Test 6: another Realm is 404 NOT_FOUND on the asset, before the entry is looked up (an unknown Acquisition too).
    for (const acquisitionId of [w, '00000000-0000-4000-8000-000000000999']) {
      const foreign = await call('GET', `/depreciation-assets/${building}/shorter-life-entries/${acquisitionId}/entry-sheet.md`, undefined, { realm: REALM_B });
      expect(foreign.status).toBe(404);
      expect(((await foreign.json()) as Json).error).toMatchObject({ code: 'NOT_FOUND', details: { assetId: building } });
    }
    const none = await call('GET', `/depreciation-assets/${building}/shorter-life-entries/00000000-0000-4000-8000-000000000999/entry-sheet.md`);
    expect(none.status).toBe(404);
    expect(((await none.json()) as Json).error).toMatchObject({ code: 'NOT_FOUND', details: { acquisitionId: '00000000-0000-4000-8000-000000000999' } });

    // Rule 8 and the decision of 2026-12-29: no AuditRecord, no write of any kind.
    expect(await writes()).toEqual(before);
  });
});
