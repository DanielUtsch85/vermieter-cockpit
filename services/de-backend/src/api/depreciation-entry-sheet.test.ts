import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DepreciationAssetNotFoundError,
  EntrySheetNotApplicableError,
  ShorterLifeEntryNotFoundError,
  type GetEntrySheet,
  type PrincipalVerifier,
} from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * §59I amendment (VC-X-155) HTTP contract, rule 1: the entry sheet's route, its headers, its errors and its log line.
 * Without a database (the command is a stub; the sheet itself is the domain's, the Realm and the audit log the e2e
 * test's). Synthetic data.
 */
const REALM = '64b0c0ffee0000000000000a';
const ASSET = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const ACQ = '1b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const BODY = '# Eintragsblatt §59I\n\n- Eigentümerin A (synthetisch): 291.000,00 €\n';
const SHA = 'c'.repeat(64);
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });

let server: Server | undefined;
let lines: string[] = [];
async function start(entrySheet: GetEntrySheet): Promise<string> {
  lines = [];
  server = createApp({
    isReady: async () => true,
    verifyPrincipal: admin,
    requestLog: { write: (line) => lines.push(line), clientKey: () => '00000000' },
    ...commandsWith({ depreciationAssets: { entrySheet } }),
  }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});
const path = `/depreciation-assets/${ASSET}/shorter-life-entries/${ACQ}/entry-sheet.md`;
const get = (base: string, p = path) => fetch(`${base}/api/v1${p}`, { headers: { authorization: 'Bearer a.b.c', organizationid: REALM } });
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; details?: unknown } }).error;

describe('GET …/shorter-life-entries/{acquisitionId}/entry-sheet.md (§59I amendment, VC-X-155, rule 1)', () => {
  it('200: the body’s bytes, text/markdown, attachment with the file name, no-store, the SHA-256 and the format; no ETag', async () => {
    const calls: unknown[] = [];
    const base = await start(async (input) => {
      calls.push({ ...input, principal: input.principal.mreRealmId });
      return { assetId: input.assetId, acquisitionId: input.acquisitionId, markdown: BODY, sha256: SHA };
    });
    const res = await get(base);
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(Buffer.from(BODY, 'utf8'))).toBe(true);
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe(`attachment; filename="eintragsblatt-${ASSET}-${ACQ}.md"`);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-entry-sheet-sha256')).toBe(SHA);
    expect(res.headers.get('x-entry-sheet-format')).toBe('entry-sheet; version=1');
    expect(res.headers.get('etag')).toBeNull();
    expect(calls).toEqual([{ principal: REALM, assetId: ASSET, acquisitionId: ACQ }]);
  });

  it('rule 8: the log line names the path with its two ids only: no name, no amount, no body', async () => {
    const base = await start(async (input) => ({ ...input, markdown: BODY, sha256: SHA }));
    await (await get(base)).arrayBuffer();
    const text = lines.join('\n');
    expect(text).toContain(path);
    for (const secret of ['Eigentümerin', 'synthetisch', '291.000,00', 'Eintragsblatt', SHA]) expect(text).not.toContain(secret);
  });

  it('404 NOT_FOUND for an unknown asset (another Realm’s included); 404 with acquisitionId without an entry', async () => {
    let base = await start(async () => {
      throw new DepreciationAssetNotFoundError(ASSET);
    });
    let res = await get(base);
    expect(res.status).toBe(404);
    expect(await errorOf(res)).toMatchObject({ code: 'NOT_FOUND', details: { assetId: ASSET } });
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    base = await start(async () => {
      throw new ShorterLifeEntryNotFoundError(ACQ);
    });
    res = await get(base);
    expect(res.status).toBe(404);
    expect(await errorOf(res)).toEqual({
      code: 'NOT_FOUND',
      message: 'The asset has no shorter useful life entry for this acquisition.',
      details: { acquisitionId: ACQ },
    });
  });

  it('422 ENTRY_SHEET_NOT_APPLICABLE with acquisitionId and reason (FROM_START, a refused schedule)', async () => {
    for (const reason of ['FROM_START', 'ALLOCATION_MISSING']) {
      const base = await start(async () => {
        throw new EntrySheetNotApplicableError(ACQ, reason);
      });
      const res = await get(base);
      expect(res.status).toBe(422);
      expect((await errorOf(res)).code).toBe('ENTRY_SHEET_NOT_APPLICABLE');
      expect((await errorOf(await get(base))).details).toEqual({ acquisitionId: ACQ, reason });
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = undefined;
    }
  });

  it('400 for a malformed id or a query parameter; the command does not run', async () => {
    let ran = 0;
    const base = await start(async (input) => {
      ran += 1;
      return { ...input, markdown: BODY, sha256: SHA };
    });
    const bad = await get(base, `/depreciation-assets/nope/shorter-life-entries/${ACQ}/entry-sheet.md`);
    expect(bad.status).toBe(400);
    expect(await errorOf(bad)).toMatchObject({ code: 'VALIDATION_ERROR' });
    const query = await get(base, `${path}?from=2026`);
    expect(query.status).toBe(400);
    expect(ran).toBe(0);
  });
});
