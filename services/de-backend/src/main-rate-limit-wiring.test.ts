import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * VC-X-10 (api-design.md §93A rules 6–9): `main.ts` runs on import, so the wiring of the limiter is pinned on its source,
 * as in main-start-checks.test.ts. The limiter takes the three settings from the config and goes into `createApp`; the
 * request log takes `DE_TRUSTED_PROXY`. The limiter itself is tested in api/rate-limit.test.ts.
 */
const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'main.ts'), 'utf8');

/** The text of a call `name({ … })` up to its closing `});` at the start of a line. */
function callBlock(text: string, name: string): string {
  const start = text.indexOf(`${name}({\n`);
  if (start < 0) return '';
  const end = text.indexOf('\n});', start);
  return end < 0 ? '' : text.slice(start, end + 1);
}

export function wiringProblems(text: string): string[] {
  const problems: string[] = [];
  const limiter = callBlock(text, 'const rateLimiter = createRateLimiter');
  if (!limiter) problems.push('no limiter');
  for (const line of [
    'signin: config.DE_RATE_LIMIT_SIGNIN,',
    'requests: config.DE_RATE_LIMIT_REQUESTS,',
    'requestsPerMinute: config.DE_RATE_LIMIT_REQUESTS_PER_MINUTE,',
  ]) {
    if (limiter && !limiter.includes(`\n  ${line}\n`)) problems.push(`limiter without ${line.split(':')[0]}`);
  }
  const app = callBlock(text, 'const app = createApp');
  if (!/\n {2}rateLimiter,\n/.test(app)) problems.push('app without limiter');
  const requestLog = /\n {2}requestLog: \{([^\n]*)\},\n/.exec(app)?.[1] ?? '';
  if (!requestLog.includes(' trustedProxy: config.DE_TRUSTED_PROXY ')) problems.push('request log without trusted proxy');
  return problems;
}

describe('main.ts wires the limiter and the trusted proxy (§93A)', () => {
  it('is wired', () => {
    expect(wiringProblems(source)).toEqual([]);
  });

  it('counter-check: a missing limiter, a fixed limit or a missing trusted proxy are found', () => {
    expect(wiringProblems(source.replace('\n  rateLimiter,\n', '\n'))).toEqual(['app without limiter']);
    expect(wiringProblems(source.replace('requestsPerMinute: config.DE_RATE_LIMIT_REQUESTS_PER_MINUTE,', 'requestsPerMinute: 600,'))).toEqual([
      'limiter without requestsPerMinute',
    ]);
    expect(wiringProblems(source.replace('trustedProxy: config.DE_TRUSTED_PROXY', 'trustedProxy: undefined'))).toEqual(['request log without trusted proxy']);
  });
});
