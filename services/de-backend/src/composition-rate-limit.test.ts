import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createApp } from './api/index.js';
import { unusedCommands } from './api/app.test-support.js';
import { REALM, admin } from './api/transactions.test-support.js';
import { AccessError, type PrincipalVerifier } from './application/index.js';
import { rateLimiterFrom, requestLogFrom } from './composition.js';
import { SIGNIN_FAILURES } from './api/rate-limit.js';

/**
 * VC-X-141 (api-design.md §96A rule 4, "Tests the implementation needs" (3); Entscheidung des Projektinhabers,
 * 2026-12-27, question 4): replaces the text test `main-rate-limit-wiring.test.ts` (VC-X-10) by a call. The limiter
 * `main.ts` builds with `rateLimiterFrom(config)` answers `429` at the configured limit, each limit from its own
 * setting; the request log from `requestLogFrom(config)` takes `DE_TRUSTED_PROXY`. No database.
 */
const refused: PrincipalVerifier = async () => {
  throw new AccessError('UNAUTHENTICATED', 'bad token');
};

async function statuses(verify: PrincipalVerifier, settings: Parameters<typeof rateLimiterFrom>[0], count: number): Promise<number[]> {
  const rateLimiter = rateLimiterFrom(settings);
  const server = createApp({ isReady: async () => true, verifyPrincipal: verify, rateLimiter, ...unusedCommands }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const answers: number[] = [];
    for (let i = 0; i < count; i++) {
      answers.push((await fetch(`${base}/api/v1/health`, { headers: { authorization: 'Bearer a.b.c', organizationid: REALM } })).status);
    }
    return answers;
  } finally {
    rateLimiter.stop();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('the limiter as main.ts builds it from the config (§96A rule 4, §93A rules 6–10)', () => {
  it('sign-in: `on` answers 429 after the failed sign-ins; `log-only` never', async () => {
    const on = await statuses(
      refused,
      { DE_RATE_LIMIT_SIGNIN: 'on', DE_RATE_LIMIT_REQUESTS: 'log-only', DE_RATE_LIMIT_REQUESTS_PER_MINUTE: 1000 },
      SIGNIN_FAILURES + 1,
    );
    expect(on.slice(0, SIGNIN_FAILURES)).toEqual(Array<number>(SIGNIN_FAILURES).fill(401));
    expect(on.at(-1)).toBe(429);
    const logOnly = await statuses(
      refused,
      { DE_RATE_LIMIT_SIGNIN: 'log-only', DE_RATE_LIMIT_REQUESTS: 'on', DE_RATE_LIMIT_REQUESTS_PER_MINUTE: 1000 },
      SIGNIN_FAILURES + 1,
    );
    expect(logOnly).toEqual(Array<number>(SIGNIN_FAILURES + 1).fill(401));
  });

  it('requests: `on` answers 429 past the configured requests a minute; `log-only` never', async () => {
    const on = await statuses(admin, { DE_RATE_LIMIT_SIGNIN: 'log-only', DE_RATE_LIMIT_REQUESTS: 'on', DE_RATE_LIMIT_REQUESTS_PER_MINUTE: 3 }, 4);
    expect(on).toEqual([200, 200, 200, 429]);
    const logOnly = await statuses(admin, { DE_RATE_LIMIT_SIGNIN: 'on', DE_RATE_LIMIT_REQUESTS: 'log-only', DE_RATE_LIMIT_REQUESTS_PER_MINUTE: 3 }, 4);
    expect(logOnly).toEqual([200, 200, 200, 200]);
  });

  it('the request log takes DE_TRUSTED_PROXY', () => {
    expect(requestLogFrom({ DE_TRUSTED_PROXY: '10.0.0.2' }, () => undefined).trustedProxy).toBe('10.0.0.2');
    expect(requestLogFrom({ DE_TRUSTED_PROXY: undefined }, () => undefined).trustedProxy).toBeUndefined();
  });

  // `main.ts` runs on import (§96A question 4), so that it passes these two to `createApp` is pinned on its text.
  it('main.ts passes rateLimiterFrom(config) and requestLogFrom(config) to createApp', () => {
    const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'main.ts'), 'utf8');
    expect(main).toContain('const rateLimiter = rateLimiterFrom(config);');
    expect(main).toMatch(/createApp\(\{\n {2}requestLog: requestLogFrom\(config\),\n {2}rateLimiter,\n/);
    expect(main).toContain('rateLimiter.stop();');
  });
});
