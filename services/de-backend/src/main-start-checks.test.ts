import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * VC-X-63 (api-design.md §58Z rule 5): `main.ts` runs on import, so its start is pinned on its source. It applies no
 * migration (that is `de-migrate`, `src/migrate.ts`); before the first job and before listen it awaits
 * `exitUnlessFitToStart`, whose checks, log lines and exit are tested in service-role.test.ts.
 */
const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'main.ts'), 'utf8');

export function startCheckProblems(text: string): string[] {
  const problems: string[] = [];
  if (/migrateToLatest/.test(text)) problems.push('migrates at start');
  const checks = text.indexOf('await exitUnlessFitToStart(pool, processLog.error);');
  if (checks < 0) problems.push('no start checks');
  const firstJob = Math.min(
    ...['startIdempotencyKeyCleanup({', 'startAuditPseudonymisation({', 'checkStoredRuleReferences(db)', 'app.listen(']
      .map((n) => text.indexOf(n))
      .filter((i) => i >= 0),
  );
  if (checks >= 0 && checks > firstJob) problems.push('checks after the start');
  return problems;
}

describe('main.ts starts without migrating, after the start checks (§58Z rule 5)', () => {
  it('is wired', () => {
    expect(startCheckProblems(source)).toEqual([]);
  });

  it('counter-check: a migration at start, missing checks or checks after the first job are found', () => {
    expect(startCheckProblems(`${source}\nawait migrateToLatest(pool);`)).toEqual(['migrates at start']);
    expect(startCheckProblems(source.replace('await exitUnlessFitToStart(pool, processLog.error);', ''))).toEqual(['no start checks']);
    const line = 'await exitUnlessFitToStart(pool, processLog.error);\n';
    expect(startCheckProblems(source.replace(line, '') + line)).toEqual(['checks after the start']);
  });
});
