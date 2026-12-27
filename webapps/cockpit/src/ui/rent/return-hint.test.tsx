// @vitest-environment jsdom
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { confirmed, monthTerms, read, REC } from '../../rent/fixtures.test-support';
import { parseRoute } from '../../routing';
import { detail, REALM_A, TX } from '../../transactions/fixtures.test-support';
import { rentKeys } from './rent-keys';
import { RentArea } from './RentArea';

/**
 * „Miete zurückgebucht, Zuordnung prüfen“ (VC-X-137; api/rent-reconciliation.md §37.15; Entscheidung des
 * Projektinhabers, 2026-12-27, Fragen 1 und 5) in jsdom with the real client: the hint on the term of the month view with
 * „Zuordnung ansehen“ and „Rückbuchung ansehen“, the hint in the detail, and „Zur Kenntnis genommen, Zuordnung bleibt“,
 * sent only on the click, once, with the return's id; nothing is released, nothing goes to MRE.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const RETURN_TX = '5e0c7a1b-2d3e-4f50-8a61-b72c83d94e05';
const REC_2 = '9a7c1f0e-2b3d-4e45-9f67-a8192a3b4c5d';
const AREA = `/cockpit/r/${REALM_A}/mieten`;
const DETAIL = `GET /api/v1/rent-reconciliations/${REC}`;
const TX_GET = `GET /api/v1/transactions/${TX}`;
const ACK = `POST /api/v1/rent-reconciliations/${REC}/acknowledge-return`;
const MONTH = 'GET /api/v1/rent-reconciliations/months/2026-03';
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
const posts = (calls: Call[]) => calls.filter((call) => call.method === 'POST');
const repeat = <T,>(n: number, answer: () => T) => Array.from({ length: n }, () => answer);
const hint = { reconciliationId: REC, returnTransactionId: RETURN_TX, returnBookingDate: '2026-03-20' };

function Routed({ client }: { readonly client: ReturnType<typeof createDeClient> }) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  if (route.kind !== 'area') return null;
  return (
    <RentArea
      client={client}
      realmId={REALM_A}
      epoch={1}
      reconciliationId={route.reconciliationId}
      rentTerm={route.rentTerm}
      rentMonth={route.rentMonth}
      rentList={route.rentList}
      search={search}
    />
  );
}

function area(routes: Record<string, (() => Response)[]>, path: string, queryClient: QueryClient = createQueryClient()) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch(routes);
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={queryClient}>
      <Routed client={client} />
    </QueryClientProvider>,
  );
  return { calls, queryClient };
}

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the hint on the term of the month view (§37.15 Frage 5)', () => {
  it('the text with the return date, „Zuordnung ansehen“ and „Rückbuchung ansehen“; only on the term that has it; nothing is sent', async () => {
    const base = monthTerms();
    const items = base.items.map((item, index) =>
      index === 1 ? { ...item, returnHints: [hint, { reconciliationId: REC_2, returnTransactionId: RETURN_TX, returnBookingDate: '2026-03-20' }] } : item,
    );
    const { calls } = area({ [MONTH]: [() => json(200, { ...base, items })] }, `${AREA}/monat/2026-03`);
    const list = await screen.findByRole('list', { name: 'Miettermine März 2026' });
    const rows = within(list)
      .getAllByRole('listitem')
      .filter((row) => row.parentElement === list);
    const notes = rows.map((row) => within(row).queryByRole('note'));
    expect(notes.map((note) => note !== null)).toEqual([false, true, false, false, false]);
    const note = notes[1] as HTMLElement;
    expect(note.textContent).toContain('Miete zurückgebucht, Zuordnung prüfen');
    expect(note.textContent).toContain('Rückbuchung vom 20.03.2026');
    expect(
      within(note)
        .getAllByRole('link', { name: 'Zuordnung ansehen' })
        .map((a) => a.getAttribute('href')),
    ).toEqual([`${AREA}/${REC}`, `${AREA}/${REC_2}`]);
    expect(
      within(note)
        .getAllByRole('link', { name: 'Rückbuchung ansehen' })
        .map((a) => a.getAttribute('href')),
    ).toEqual([`/cockpit/r/${REALM_A}/buchungen/${RETURN_TX}`, `/cockpit/r/${REALM_A}/buchungen/${RETURN_TX}`]);
    // The coverage of the term stays as the server answered it (Frage 2: the hint never changes a sum).
    expect(rows[1]?.textContent?.replace(/\u00a0/g, ' ')).toContain('Teilweise zugeordnet');
    await settle();
    expect(calls.map(routeOf)).toEqual([MONTH]);
  });
});

describe('the hint in the detail and its acknowledgement (§37.15 Frage 1)', () => {
  it('shown with the return and its link; one click sends one POST with the return id; then the hint and the button are gone', async () => {
    const withHint = () => json(200, read({ ...confirmed() }), { etag: '"2"' });
    const { calls } = area(
      {
        [DETAIL]: [() => json(200, { ...read({ ...confirmed() }), returnHint: hint }, { etag: '"2"' }), ...repeat(5, withHint)],
        [TX_GET]: repeat(6, () => json(200, detail({ status: 'CONFIRMED' }))),
        [ACK]: [() => json(200, { ...read({ ...confirmed() }), returnHint: null }, { etag: '"2"' })],
      },
      `${AREA}/${REC}`,
    );
    const button = await screen.findByRole<HTMLButtonElement>('button', { name: 'Zur Kenntnis genommen, Zuordnung bleibt' });
    expect(screen.getAllByText('Miete zurückgebucht, Zuordnung prüfen').length).toBe(2);
    expect(screen.getByRole('link', { name: 'Rückbuchung ansehen' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/buchungen/${RETURN_TX}`);
    await settle();
    expect(posts(calls)).toEqual([]);
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Zur Kenntnis genommen, Zuordnung bleibt' })).toBeNull());
    expect(screen.queryByText('Miete zurückgebucht, Zuordnung prüfen')).toBeNull();
    const sent = posts(calls);
    expect(sent.map(routeOf)).toEqual([ACK]);
    expect(JSON.parse(sent[0]?.body ?? '')).toEqual({ returnTransactionId: RETURN_TX });
    // The reconciliation stays: confirmed, its release still offered below (the other way to end the hint).
    expect(screen.getByRole('button', { name: 'Zuordnung aufheben' })).toBeTruthy();
    expect(calls.some((call) => call.url.includes('/api/v2/'))).toBe(false);
  });

  it('without a hint: no line, no button', async () => {
    area(
      { [DETAIL]: [() => json(200, read({ ...confirmed() }), { etag: '"2"' })], [TX_GET]: [() => json(200, detail({ status: 'CONFIRMED' }))] },
      `${AREA}/${REC}`,
    );
    await screen.findByText('Angaben zur Zuordnung');
    await settle();
    expect(screen.queryByText('Miete zurückgebucht, Zuordnung prüfen')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Zur Kenntnis genommen, Zuordnung bleibt' })).toBeNull();
  });

  it('409 NO_RETURN_HINT: said at the button; the hint stays until a read says otherwise; a refetch sends nothing by itself', async () => {
    const withHint = () => json(200, { ...read({ ...confirmed() }), returnHint: hint }, { etag: '"2"' });
    const { calls, queryClient } = area(
      {
        [DETAIL]: repeat(6, withHint),
        [TX_GET]: repeat(6, () => json(200, detail({ status: 'CONFIRMED' }))),
        [ACK]: [() => envelope(409, 'CONFLICT', { reason: 'NO_RETURN_HINT', returnTransactionId: RETURN_TX, returnHint: null })],
      },
      `${AREA}/${REC}`,
    );
    const button = await screen.findByRole<HTMLButtonElement>('button', { name: 'Zur Kenntnis genommen, Zuordnung bleibt' });
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: rentKeys.all(REALM_A, 1) });
    });
    expect(posts(calls)).toEqual([]);
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    expect(await screen.findByText(/Die Kenntnisnahme wurde nicht gespeichert/)).toBeTruthy();
    expect(posts(calls).map(routeOf)).toEqual([ACK]);
    expect(screen.getByRole('button', { name: 'Zur Kenntnis genommen, Zuordnung bleibt' })).toBeTruthy();
  });
});
