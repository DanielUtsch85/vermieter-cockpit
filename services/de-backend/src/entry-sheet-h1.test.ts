import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entrySheetOf } from './domains/depreciation/index.js';
import { h1Sheet } from './domains/depreciation/entry-sheet.test-support.js';
import { registry } from './domains/depreciation/schedule-purchase.test-support.js';
import { W } from './domains/depreciation/schedule.test-support.js';
import { sha256Fingerprinter } from './infrastructure/hashing/index.js';

/**
 * §59I amendment (VC-X-155), test 1: the entry sheet of the owner's synthetic H1 example (291,000.00 over 282 months from
 * January 2026, `L` June 2049, the yearly amounts of VC-X-150), not released, byte for byte against the stored file, and
 * its checksum: SHA-256 of exactly the UTF-8 bytes of the body (mutation 2). The file is synthetic; it changes only with
 * a decided change of the sheet, the rule or the calculation (`ENTRY_SHEET_RECORD=1` writes it anew, for review). At the
 * top level, not in a layer: it reads a file and hashes with `node:crypto` over the domain's test fixtures. VC-X-160
 * (§59K, decided 2026-12-29) changed `DE_AFA_BUILDING_LINEAR@2` in place: the file was written anew and differs only in
 * that rule's `ruleVersionHash` line (40e36ccb…6daf → 2ef0e21f…445e), so its checksum moved with it.
 */
const expectedFile = new URL('./entry-sheet-h1.expected.txt', import.meta.url);

describe('the entry sheet of the H1 example, byte for byte (§59I amendment, VC-X-155, test 1)', () => {
  const outcome = entrySheetOf(h1Sheet(), W, registry, sha256Fingerprinter);
  if (outcome.kind !== 'SHEET') throw new Error(outcome.kind);
  if (process.env['ENTRY_SHEET_RECORD'] === '1') writeFileSync(expectedFile, outcome.markdown, 'utf8');

  it('equals the stored file to the byte', () => {
    expect(outcome.markdown).toBe(readFileSync(expectedFile, 'utf8'));
  });

  it('its checksum is SHA-256 of the body’s UTF-8 bytes, lower-case hex, and the same on every call', () => {
    const bytes = readFileSync(expectedFile);
    expect(outcome.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(outcome.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(entrySheetOf(h1Sheet(), W, registry, sha256Fingerprinter)).toEqual(outcome);
  });
});
