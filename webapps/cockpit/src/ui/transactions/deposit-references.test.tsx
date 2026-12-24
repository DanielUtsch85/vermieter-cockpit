// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import type { MreTenant } from '../../api/tenants';
import type { TransactionDetailDto } from '../../api/transactions';
import { DEPOSIT, DEPOSIT_OTHER, deposit, TENANT_A, TENANT_B, TENANTS } from '../../deposits/fixtures.test-support';
import { createQueryClient } from '../../query';
import { category, detail, page, property, REALM_A, split, TX } from '../../transactions/fixtures.test-support';
import { TransactionsArea } from './TransactionsArea';

/**
 * VC-X-125 rule 6 (api-design.md §47 amendment of 2026-12-23, test 6): in a booking's split editor „Kaution“ is chosen
 * like the Loan since F3, for `SECURITY_DEPOSIT` on an inflow and an outflow and `SECURITY_DEPOSIT_INTEREST` on an
 * inflow only, from the Realm's `ACTIVE` deposits by the Tenant's name from MRE; the detail names the deposit with a link;
 * the refusals of §47.2 are said in German. The whole Buchungen area in jsdom with `fireEvent`, synthetic data only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const DETAIL = `GET /api/v1/transactions/${TX}`;
const DEPOSITS = 'GET /api/v1/security-deposits';
const PUT = `PUT /api/v1/transactions/${TX}/splits`;
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
const callsTo = (calls: readonly Call[], route: string) => calls.filter((call) => routeOf(call) === route);

const EUR = (amount: string) => ({ amount, currency: 'EUR' });
const booking =
  (overrides: Partial<TransactionDetailDto> = {}) =>
  () =>
    json(200, detail({ amount: EUR('1500.00'), ...overrides }), { etag: '"3"' });
const CATEGORIES = [
  category(),
  category({ code: 'SECURITY_DEPOSIT', name: 'Kaution', categoryType: 'SECURITY_DEPOSIT' }),
  category({ code: 'SECURITY_DEPOSIT_INTEREST', name: 'Kautionszinsen', categoryType: 'SECURITY_DEPOSIT' }),
];
/** An ACTIVE deposit of Anna, a CLOSED one of Bernd: only Anna's may be chosen (§47.2: `DEPOSIT_CLOSED`). */
const DEPOSIT_LIST = () =>
  json(200, page([deposit(), deposit({ securityDepositId: DEPOSIT_OTHER, mreTenantId: TENANT_B, status: 'CLOSED', state: 'CLOSED' })], { pageSize: 200 }));

function area(routes: Record<string, (() => Response)[]>, tenants: () => Promise<readonly MreTenant[]> = () => Promise.resolve(TENANTS)) {
  const { fetch, calls } = routedFetch({
    'GET /api/v1/financial-accounts': [() => json(200, page([]))],
    'GET /api/v1/property-references': [() => json(200, page([property()]))],
    'GET /api/v1/financial-categories': [() => json(200, { items: CATEGORIES })],
    ...routes,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TransactionsArea client={client} realmId={REALM_A} epoch={1} transactionId={TX} search="" readTenants={tenants} />
    </QueryClientProvider>,
  );
  return calls;
}

const control = (id: string) => document.getElementById(id) as HTMLInputElement & HTMLSelectElement;
const type = (element: Element, value: string) => fireEvent.change(element, { target: { value } });
const options = (id: string) => [...control(id).options].map((option) => option.value);
const optionTexts = (id: string) => [...control(id).options].map((option) => option.text);

async function editor() {
  await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
  await settle();
}

afterEach(cleanup);

describe('VC-X-125 rule 6: „Kaution“ in the split editor (test 6)', () => {
  it.each([
    ['a receipt: SECURITY_DEPOSIT on an inflow', 'INFLOW', 'SECURITY_DEPOSIT', true],
    ['a repayment: SECURITY_DEPOSIT on an outflow', 'OUTFLOW', 'SECURITY_DEPOSIT', true],
    ['an interest credit: SECURITY_DEPOSIT_INTEREST on an inflow', 'INFLOW', 'SECURITY_DEPOSIT_INTEREST', true],
    ['never SECURITY_DEPOSIT_INTEREST on an outflow (DIRECTION)', 'OUTFLOW', 'SECURITY_DEPOSIT_INTEREST', false],
    ['never another category (CATEGORY)', 'INFLOW', 'RENT_BASE', false],
  ] as const)('%s', async (_, direction, code, offered) => {
    area({ [DETAIL]: [booking({ direction })], [DEPOSITS]: [DEPOSIT_LIST] });
    await editor();
    type(control('split-0-category'), code);
    expect(options('split-0-reference').includes('securityDeposit')).toBe(offered);
    if (offered) expect(optionTexts('split-0-reference')).toContain('Kaution');
  });

  it('only ACTIVE deposits, by the Tenant’s name from MRE; the split sends the deposit and no object', async () => {
    const calls = area({ [DETAIL]: [booking()], [DEPOSITS]: [DEPOSIT_LIST], [PUT]: [booking({ status: 'CLASSIFIED', version: 4 })] });
    await editor();
    type(control('split-0-category'), 'SECURITY_DEPOSIT');
    type(control('split-0-amount'), '1500,00');
    type(control('split-0-reference'), 'securityDeposit');
    await waitFor(() => expect(optionTexts('split-0-deposit')).toEqual(['Kaution wählen', 'Anna Testmieterin']));
    expect(options('split-0-deposit')).toEqual(['', DEPOSIT]);
    expect(screen.getByText('Kaution wählen.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Aufteilung speichern' }).disabled).toBe(true);
    type(control('split-0-deposit'), DEPOSIT);
    fireEvent.click(screen.getByRole('button', { name: 'Aufteilung speichern' }));
    await waitFor(() => expect(callsTo(calls, PUT)).toHaveLength(1));
    const sent = JSON.parse(callsTo(calls, PUT)[0]?.body ?? '{}') as { splits: Record<string, unknown>[] };
    expect(sent.splits[0]).toMatchObject({ financialCategoryCode: 'SECURITY_DEPOSIT', securityDepositId: DEPOSIT });
    expect(sent.splits[0]?.['propertyReferenceId'] ?? null).toBeNull();
    // The deposits are read once with the statuses that can be named (not VOID); a name never goes to DE.
    const read = new URL(callsTo(calls, DEPOSITS)[0]?.url ?? '', 'https://cockpit.internal');
    expect(Object.fromEntries(read.searchParams)).toEqual({ status: 'ACTIVE,CLOSED', page: '1', pageSize: '200' });
    for (const call of calls) expect(`${call.url} ${call.body ?? ''}`).not.toContain('Anna');
  });

  it('a stored deposit is the choice, not „(bestehender Bezug)“; a category that no longer fits is named', async () => {
    const stored = [split({ amount: EUR('1500.00'), financialCategoryCode: 'SECURITY_DEPOSIT', propertyReferenceId: null, securityDepositId: DEPOSIT })];
    area({ [DETAIL]: [booking({ direction: 'OUTFLOW', status: 'CLASSIFIED', splits: stored })], [DEPOSITS]: [DEPOSIT_LIST] });
    await editor();
    await waitFor(() => expect(control('split-0-deposit').selectedOptions[0]?.text).toBe('Anna Testmieterin'));
    expect(document.body.textContent).not.toContain('bestehender Bezug');
    type(control('split-0-category'), 'SECURITY_DEPOSIT_INTEREST');
    expect(screen.getByText('Eine Kaution passt nur zur Kategorie Kaution (Ein- und Ausgang) und zu Kautionszinsen (nur Eingang).')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Aufteilung speichern' }).disabled).toBe(true);
  });

  it('a Realm without an ACTIVE deposit says where deposits come from', async () => {
    area({ [DETAIL]: [booking()], [DEPOSITS]: [() => json(200, page([deposit({ status: 'CLOSED', state: 'CLOSED' })]))] });
    await editor();
    type(control('split-0-category'), 'SECURITY_DEPOSIT');
    type(control('split-0-reference'), 'securityDeposit');
    expect(await screen.findByText('Im Bestand gibt es keine laufende Kaution; Kautionen entstehen im Bereich „Kautionen“.')).toBeTruthy();
    expect(options('split-0-deposit')).toEqual(['']);
  });

  it('the detail names the deposit by its Tenant with a link to it; without MRE as „Mieter {id}“', async () => {
    const stored = [split({ amount: EUR('1500.00'), financialCategoryCode: 'SECURITY_DEPOSIT', propertyReferenceId: null, securityDepositId: DEPOSIT })];
    area({ [DETAIL]: [booking({ status: 'CONFIRMED', version: 5, confirmedAt: '2026-03-05T10:00:00.000Z', splits: stored })], [DEPOSITS]: [DEPOSIT_LIST] });
    const table = await screen.findByRole('region', { name: 'Aufteilung' });
    await waitFor(() => expect(table.textContent).toContain('Kaution: Anna Testmieterin'));
    const link = within(table).getByRole('link', { name: 'Anna Testmieterin' });
    expect(link.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/kautionen/${DEPOSIT}`);
    expect(table.querySelector(`span[title="${DEPOSIT}"]`)?.textContent).toBe('Anna Testmieterin');
    cleanup();
    area({ [DETAIL]: [booking({ status: 'CONFIRMED', version: 5, splits: stored })], [DEPOSITS]: [DEPOSIT_LIST] }, () => Promise.reject(new Error('MRE down')));
    const without = await screen.findByRole('region', { name: 'Aufteilung' });
    await waitFor(() => expect(without.textContent).toContain(`Kaution: Mieter ${TENANT_A}`));
  });

  it.each([
    [envelope(422, 'INVALID_SECURITY_DEPOSIT_SPLIT', { position: 1, reason: 'DIRECTION' }), 'Teilbetrag 1: Kautionszinsen gibt es nur an einem Eingang.'],
    [
      envelope(422, 'INVALID_SECURITY_DEPOSIT_SPLIT', { position: 2, reason: 'CATEGORY' }),
      'Teilbetrag 2: Ein Teilbetrag mit Kaution braucht die Kategorie Kaution oder Kautionszinsen.',
    ],
    [
      envelope(409, 'CONFLICT', { reason: 'DEPOSIT_CLOSED', securityDepositId: DEPOSIT }),
      'Die Kaution eines Teilbetrags ist abgeschlossen; erst im Bereich „Kautionen“ wiedereröffnen.',
    ],
    [
      envelope(409, 'CONFLICT', { reason: 'DEPOSIT_NOT_ACTIVE', securityDepositId: DEPOSIT, status: 'VOID' }),
      'Die Kaution eines Teilbetrags ist ungültig gesetzt; sie lässt sich keiner Buchung mehr zuordnen.',
    ],
    [envelope(404, 'NOT_FOUND', { securityDepositId: DEPOSIT }), 'Die Kaution eines Teilbetrags wurde in diesem Bestand nicht gefunden.'],
    [
      envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'splits.0.propertyReferenceId', code: 'NOT_ALLOWED_WITH_SECURITY_DEPOSIT', message: 'x' }] }),
      'Ein Teilbetrag mit Kaution hat kein Objekt und kein Darlehen: eine Kaution ist weder Einnahme noch Kosten eines Objekts.',
    ],
  ])('the refusal of §47.2 is said in German (%#)', async (answer, text) => {
    area({ [DETAIL]: [booking()], [DEPOSITS]: [DEPOSIT_LIST], [PUT]: [() => answer] });
    await editor();
    type(control('split-0-category'), 'SECURITY_DEPOSIT');
    type(control('split-0-amount'), '1500,00');
    type(control('split-0-reference'), 'securityDeposit');
    await waitFor(() => expect(options('split-0-deposit')).toContain(DEPOSIT));
    type(control('split-0-deposit'), DEPOSIT);
    fireEvent.click(screen.getByRole('button', { name: 'Aufteilung speichern' }));
    expect(await screen.findByText(text)).toBeTruthy();
  });
});
