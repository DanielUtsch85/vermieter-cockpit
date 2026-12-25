import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, fireEvent, render, screen } from '@testing-library/react';
import { createDeClient } from '../../api/client';
import { countingTokens, json, routedFetch, type Call } from '../../api/fetch.test-support';
import type { TransactionDetailDto } from '../../api/transactions';
import { createQueryClient } from '../../query';
import { category, detail, page, property, PROPERTY, REALM_A, TX } from '../../transactions/fixtures.test-support';
import { assessment, ASSESSMENT, MEMBERSHIP, membership, statement, STATEMENT, STATEMENT_2, STATEMENT_PREV, weg, WEG } from '../../weg/fixtures.test-support';
import { TransactionsArea } from './TransactionsArea';

/**
 * The Buchungen area in jsdom for the split editor's WEG choices and proposals (weg.md amendment of 2026-12-24, VC-X-127
 * rule 11, test 10). Every route a test reaches gets enough answers (`many`; review K1 on #593): none runs empty, a
 * read again after a save included. Synthetic data only.
 */

export const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
export const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

export const many = (body: unknown, n = 8, headers: Record<string, string> = {}) => Array.from({ length: n }, () => () => json(200, body, headers));

export const DETAIL = `GET /api/v1/transactions/${TX}`;
export const PUT = `PUT /api/v1/transactions/${TX}/splits`;
export const HAUSGELD = `GET /api/v1/transactions/${TX}/hausgeld-proposal`;
export const SETTLEMENT = `GET /api/v1/transactions/${TX}/settlement-proposal`;
export const UNIT = `GET /api/v1/property-references/${PROPERTY}/weg-memberships`;
export const PLANS = `GET /api/v1/weg-memberships/${MEMBERSHIP}/economic-plans`;
export const STATEMENTS = `GET /api/v1/weg-memberships/${MEMBERSHIP}/annual-statements`;
export const ASSESSMENTS = `GET /api/v1/weg-memberships/${MEMBERSHIP}/special-assessments`;
export const WEG_READ = `GET /api/v1/wegs/${WEG}`;

export const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
export const callsTo = (calls: readonly Call[], route: string) => calls.filter((call) => routeOf(call) === route);

export const EUR = (amount: string) => ({ amount, currency: 'EUR' });

/** An unconfirmed outflow of 350,00 for the Wohnung, as read with its ETag. */
export const booking = (overrides: Partial<TransactionDetailDto> = {}) =>
  many(detail({ amount: EUR('350.00'), direction: 'OUTFLOW', propertyReferenceId: PROPERTY, ...overrides }), 8, { etag: '"3"' });

export const CATEGORIES = [
  category(),
  category({ code: 'WEG_RECOVERABLE', name: 'Hausgeld umlagefähig', categoryType: 'WEG_FUNDS' }),
  category({ code: 'WEG_NON_RECOVERABLE', name: 'Hausgeld nicht umlagefähig', categoryType: 'WEG_FUNDS' }),
  category({ code: 'WEG_RESERVE_CONTRIBUTION', name: 'Zuführung Rücklage', categoryType: 'WEG_FUNDS' }),
  category({ code: 'WEG_SPECIAL_ASSESSMENT', name: 'Sonderumlage', categoryType: 'WEG_FUNDS' }),
];

/**
 * The Wohnung's WEG: one membership of „WEG Teststraße 1“ with a `CONFIRMED` statement 2026, a `SUPERSEDED` one 2025 and
 * a `DRAFT` 2027; an `ACTIVE` Sonderumlage, a `SETTLED` and a `VOID` one.
 */
export const OTHER_ASSESSMENT = 'e4b5c6d7-8f90-4a1b-b3c4-d5e6f7081920';
export const VOID_ASSESSMENT = 'f5c6d7e8-9012-4b2c-84d5-e6f708192031';
export const UNIT_ROUTES = (): Record<string, (() => Response)[]> => ({
  [UNIT]: many(page([membership()], { pageSize: 200 })),
  [WEG_READ]: many(weg(), 8, { etag: '"3"' }),
  [STATEMENTS]: many(
    page([
      statement({ status: 'CONFIRMED' }),
      statement({ statementId: STATEMENT_PREV, financialYear: 2025, status: 'SUPERSEDED', supersededBy: STATEMENT }),
      statement({ statementId: STATEMENT_2, financialYear: 2027, status: 'DRAFT' }),
    ]),
  ),
  [ASSESSMENTS]: many(
    page([
      assessment(),
      assessment({ assessmentId: OTHER_ASSESSMENT, description: 'Aufzug', status: 'SETTLED' }),
      assessment({ assessmentId: VOID_ASSESSMENT, description: 'Fassade', status: 'VOID' }),
    ]),
  ),
});
export { ASSESSMENT, STATEMENT, STATEMENT_PREV };

export function area(routes: Record<string, (() => Response)[]>) {
  const { fetch, calls } = routedFetch({
    'GET /api/v1/financial-accounts': many(page([])),
    'GET /api/v1/property-references': many(page([property()])),
    'GET /api/v1/financial-categories': many({ items: CATEGORIES }),
    ...routes,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TransactionsArea client={client} realmId={REALM_A} epoch={1} transactionId={TX} search="" />
    </QueryClientProvider>,
  );
  return calls;
}

export const control = (id: string) => document.getElementById(id) as HTMLInputElement & HTMLSelectElement;
export const type = (element: Element, value: string) => fireEvent.change(element, { target: { value } });
export const options = (id: string) => [...control(id).options].map((option) => option.value);
export const optionTexts = (id: string) => [...control(id).options].map((option) => option.text);
export const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

export async function editor() {
  await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
  await settle();
}

/** The draft as the rows show it: category, amount and reference kind of each. */
export function draft(): readonly string[] {
  const rows: string[] = [];
  for (let i = 0; control(`split-${i}-category`) !== null; i += 1) {
    rows.push(`${control(`split-${i}-category`).value} ${control(`split-${i}-amount`).value} ${control(`split-${i}-reference`).value}`);
  }
  return rows;
}
