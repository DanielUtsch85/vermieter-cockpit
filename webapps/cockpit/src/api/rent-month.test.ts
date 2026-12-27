import { describe, expect, it } from 'vitest';
import { monthTerms, TENANT, TERM } from '../rent/fixtures.test-support';
import { REALM_A } from '../transactions/fixtures.test-support';
import { USED_ROUTES } from '../gate/backend-pin';
import { createDeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { getMonthTerms } from './rent-reconciliations';

/** Client contract of Issue #440 (api-design.md §37.8): the month read as it leaves the browser, and what it accepts. */
function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}
const refused = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return (error as ApiError).code;
};

describe('#440: GET /rent-reconciliations/months/{month} (§37.8)', () => {
  it('the month in the path, no query, no body; the answer in the server order', async () => {
    const { client: de, calls } = client(json(200, monthTerms()));
    expect(await getMonthTerms(de, '2026-03')).toEqual(monthTerms());
    const url = new URL(calls[0]?.url ?? '', 'https://cockpit.internal');
    expect([calls[0]?.method, url.pathname, url.search]).toEqual(['GET', '/api/v1/rent-reconciliations/months/2026-03', '']);
    expect(calls[0]?.headers.get('organizationid')).toBe(REALM_A);
    expect(calls[0]?.body).toBeUndefined();
    expect(USED_ROUTES).toContainEqual(['GET', '/api/v1/rent-reconciliations/months/:month']);
  });

  it('another month, a term of another month, a pair listed twice, a malformed id or MRE values without MRE are refused, never shown', async () => {
    const [first] = monthTerms().items;
    if (first === undefined) throw new Error('fixture');
    for (const answer of [
      monthTerms({ month: '2026-04' }),
      monthTerms({ items: [{ ...first, mreRentTerm: '2026040100' }] }),
      monthTerms({ items: [first, first] }),
      monthTerms({ items: [{ ...first, mreTenantId: 'Erika Beispiel' }] }),
      monthTerms({ mreStatus: 'UNAVAILABLE' }),
      // `inMre` without MRE, even with no amount due (review of #447, M19).
      monthTerms({
        mreStatus: 'UNAVAILABLE',
        items: [{ ...first, inMre: false, amountDue: null, coverage: null, openAmount: null, mre: null }],
        totals: null,
      }),
      // §37.9: MRE's state without MRE, or for a term MRE did not list; sums under UNAVAILABLE or missing under AVAILABLE.
      monthTerms({ mreStatus: 'UNAVAILABLE', items: [{ ...first, inMre: null, amountDue: null, coverage: null, openAmount: null }], totals: null }),
      monthTerms({ items: [{ ...first, inMre: false, amountDue: null, coverage: null, openAmount: null }] }),
      monthTerms({ items: [{ ...first, mre: null }] }),
      monthTerms({ totals: null }),
      monthTerms({ mreStatus: 'UNAVAILABLE', items: [] }),
    ]) {
      const { client: de } = client(json(200, answer));
      expect(await refused(getMonthTerms(de, '2026-03'))).toBe(CLIENT_CODES.unexpected);
    }
    // Counter-check: UNAVAILABLE with DE's terms only (no MRE value) is accepted.
    const unavailable = monthTerms({
      mreStatus: 'UNAVAILABLE',
      items: [
        {
          mreTenantId: TENANT,
          mreRentTerm: TERM,
          inMre: null,
          amountDue: null,
          matchedTotal: { amount: '300.00', currency: 'EUR' },
          reconciliationCount: 1,
          coverage: null,
          openAmount: null,
          mre: null,
          notices: null,
          returnHints: [],
        },
      ],
      totals: null,
    });
    const { client: de } = client(json(200, unavailable));
    expect(await getMonthTerms(de, '2026-03')).toEqual(unavailable);
  });
});
