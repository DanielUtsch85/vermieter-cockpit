import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FIELD_ERROR_CODES } from './api/field-error-codes.js';
import { asBeforeVcX117, asBeforeVcX117Deep, sha256, VC_X117_MARK, withoutMark } from './vc-x-117-goldens.test-support.js';

/**
 * VC-X-117 (api-design.md §90A, decided question 7): the goldens were written again only where a field code moved from
 * `INVALID_FORMAT` to `INVALID_ENUM`, and each such entry differs from its earlier record in nothing but that code. On the
 * files alone, without a run: a text golden's marked entry, mapped back (`asBeforeVcX117`), hashes to its mark, the hash
 * of the earlier entry; an entry without a mark has no moved code; a hashed golden's marked entry names an earlier hash
 * other than its own (the run of `error-answers-unchanged.test.ts` checks that its answers, mapped back, hash to it). The
 * counts are those of the headers of the four tests. And every field code the goldens hold is one of `FieldErrorCode`.
 * No database; synthetic values only.
 */
const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => JSON.parse(readFileSync(join(here, path), 'utf8')) as Record<string, unknown>;
type Entry = Record<string, unknown> & { vcX117Before?: string };

const TEXT_GOLDENS: Record<string, number> = {
  'query-parameters-golden/before-vc-x-61.json': 1,
  'body-fields-golden/before-vc-x-69.json': 2,
};
const HASHED_GOLDENS: Record<string, Record<string, number>> = {
  'error-answers-golden/before-vc-x-65.json': { bodies: 18, queries: 27 },
  'error-answers-golden/schema-fields-before-vc-x-66.json': { bodies: 14, queries: 4 },
  'express-behaviour-golden/before-vc-x-66.json': { routes: 0 },
};

const marked = (entries: Record<string, Entry>) => Object.entries(entries).filter(([, e]) => e[VC_X117_MARK] !== undefined);

describe('VC-X-117: the goldens differ from their records before in nothing but the code (§90A question 7)', () => {
  it.each(Object.entries(TEXT_GOLDENS))('%s: each marked entry, mapped back, is its earlier record; the others kept no moved code', (path, count) => {
    const entries = read(path) as Record<string, Entry>;
    expect(marked(entries).map(([key]) => key)).toHaveLength(count);
    for (const [key, entry] of Object.entries(entries)) {
      const plain = withoutMark(entry);
      const before = asBeforeVcX117Deep(plain);
      if (entry[VC_X117_MARK] === undefined) expect(before, key).toEqual(plain);
      else {
        expect(JSON.stringify(before), key).not.toBe(JSON.stringify(plain));
        expect(sha256(JSON.stringify(before)), key).toBe(entry[VC_X117_MARK]);
      }
    }
  });

  it.each(Object.entries(HASHED_GOLDENS))('%s: the marked entries and their earlier hashes', (path, counts) => {
    const golden = read(path);
    for (const [section, count] of Object.entries(counts)) {
      const entries = golden[section] as Record<string, Entry>;
      expect(marked(entries), `${section}`).toHaveLength(count);
      for (const [key, entry] of marked(entries)) {
        expect(entry[VC_X117_MARK], key).toMatch(/^[0-9a-f]{64}$/);
        expect(entry[VC_X117_MARK], key).not.toBe(entry['sha256']);
      }
      // An entry not written again shows no moved code in its first and last answer.
      for (const [key, entry] of Object.entries(entries).filter(([, e]) => e[VC_X117_MARK] === undefined))
        for (const at of ['first', 'last']) expect(asBeforeVcX117(String(entry[at])), `${key} ${at}`).toBe(entry[at]);
    }
  });

  it('counter-check: the mapping back moves every INVALID_ENUM but that of lettingEnd, and nothing else', () => {
    const text = '{"fields":[{"field":"kind","code":"INVALID_ENUM"},{"field":"lettingEnd","code":"INVALID_ENUM"},{"field":"x","code":"REQUIRED"}]}';
    expect(asBeforeVcX117(text)).toBe(
      '{"fields":[{"field":"kind","code":"INVALID_FORMAT"},{"field":"lettingEnd","code":"INVALID_ENUM"},{"field":"x","code":"REQUIRED"}]}',
    );
    expect(asBeforeVcX117('{"kind":"INVALID_ENUM"}')).toBe('{"kind":"INVALID_ENUM"}');
  });

  it('every field code the goldens hold is one of FieldErrorCode (§90A rule 5)', () => {
    const codes = new Set<string>();
    const collect = (value: unknown): void => {
      if (typeof value === 'string') for (const m of value.matchAll(/"field":"(?:[^"\\]|\\.)*","code":"([A-Z_]+)"/g)) codes.add(m[1] as string);
      else if (Array.isArray(value)) value.forEach(collect);
      else if (typeof value === 'object' && value !== null) Object.values(value).forEach(collect);
    };
    for (const path of [...Object.keys(TEXT_GOLDENS), ...Object.keys(HASHED_GOLDENS)]) collect(read(path));
    expect(codes.size).toBeGreaterThanOrEqual(10);
    expect([...codes].filter((code) => !(FIELD_ERROR_CODES as readonly string[]).includes(code))).toEqual([]);
    expect(codes).toContain('INVALID_ENUM');
  });
});
