// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { json, type Call } from '../../api/fetch.test-support';
import { draft, ACQ_2 } from '../../erwerbe/fixtures.test-support';
import { KAI, NORA, PROPERTY_2 } from '../../financing/fixtures.test-support';
import { page, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { erwerbeArea } from './acquisitions.test-support';

/**
 * The list of Acquisitions (VC-X-128 rule 2, decided question 7; test 1; mutation 2): the filters in the URL and in the
 * request, „Alle“ without `status`, each other choice exactly one value, one read per view, a cancelled row marked
 * „Storniert“, the buyers by name, paging. Synthetic data only.
 */

const LIST = 'GET /api/v1/acquisitions';
const base = `/cockpit/r/${REALM_A}/erwerbe`;
const queryOf = (call: Call) => Object.fromEntries(new URL(call.url, 'https://cockpit.internal').searchParams);

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function list(path: string, answers: (() => Response)[]) {
  const area = erwerbeArea({ [LIST]: answers }, path);
  await screen.findByRole('heading', { name: 'Erwerbe', level: 2 });
  await settle();
  return area;
}

const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);

describe('the list (rule 2, test 1)', () => {
  it('„Alle“ is the default: one read without `status`; a CANCELLED row is muted and marked „Storniert“; buyers by name', async () => {
    const items = [
      draft(),
      draft({ acquisitionId: ACQ_2, status: 'CANCELLED', economicTransferDate: null, acquiredShare: '1/2', cancelledAt: '2026-05-01T09:00:00.000Z' }),
    ];
    const { calls } = await list(base, [() => json(200, page(items, { total: 2 }))]);
    expect(callsOf(calls, LIST)).toHaveLength(1);
    expect(queryOf(callsOf(calls, LIST)[0] as Call)).toEqual({ page: '1', pageSize: '50' });
    const [first, second] = rows();
    expect(
      within(first as HTMLElement)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Testhaus Wohnung 1', 'Nora Nehmer', '01.03.2026', '01.04.2026', '1/1', '250.000,00\u00a0€', 'Entwurf']);
    expect(
      within(second as HTMLElement)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Testhaus Wohnung 1', 'Nora Nehmer', '01.03.2026', 'nicht erfasst', '1/2', '250.000,00\u00a0€', 'Storniert']);
    expect((second as HTMLElement).className).toContain('text-muted');
    expect(screen.getByLabelText<HTMLSelectElement>('Status').value).toBe('');
    expect(
      within(screen.getByLabelText('Status'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Alle', 'Entwurf', 'Bestätigt', 'Storniert']);
  });

  it('each other status choice sends exactly that one value, never two, in one read (mutation 2); the filters go into the URL', async () => {
    const { calls } = await list(base, [() => json(200, page([draft()])), () => json(200, page([draft({ status: 'CONFIRMED' })]))]);
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'CONFIRMED' } });
    fireEvent.change(screen.getByLabelText('Objekt'), { target: { value: PROPERTY } });
    fireEvent.change(screen.getByLabelText('Person'), { target: { value: KAI } });
    fireEvent.click(screen.getByRole('button', { name: 'Filter anwenden' }));
    await screen.findByText('Bestätigt', { selector: 'span' });
    await settle();
    expect(window.location.search).toBe(`?status=CONFIRMED&propertyReferenceId=${PROPERTY}&partyId=${KAI}`);
    const reads = callsOf(calls, LIST);
    expect(reads).toHaveLength(2);
    expect(queryOf(reads[1] as Call)).toEqual({ status: 'CONFIRMED', propertyReferenceId: PROPERTY, partyId: KAI, page: '1', pageSize: '50' });
    expect(new URL((reads[1] as Call).url, 'https://x').searchParams.getAll('status')).toEqual(['CONFIRMED']);
  });

  it('the URL is the request: a filter and a page of the URL are sent as they are; the pages come from `total`', async () => {
    const { calls } = await list(`${base}?status=CANCELLED&propertyReferenceId=${PROPERTY_2}&page=2`, [
      () => json(200, page([draft({ status: 'CANCELLED', propertyReferenceId: PROPERTY_2 })], { page: 2, total: 51 })),
    ]);
    expect(queryOf(callsOf(calls, LIST)[0] as Call)).toEqual({ status: 'CANCELLED', propertyReferenceId: PROPERTY_2, page: '2', pageSize: '50' });
    expect(screen.getByText('Seite 2 von 2 · 51 Erwerbe')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Vorherige Seite' }).getAttribute('href')).toBe(`${base}?status=CANCELLED&propertyReferenceId=${PROPERTY_2}`);
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Filter zurücksetzen' })).toBeTruthy();
  });

  it('an empty Realm says so and offers „Erwerb anlegen“; a row links its Acquisition', async () => {
    await list(base, [() => json(200, page([]))]);
    // ui-guide.md §7.5 (VC-X-168): the link above the list and the one of the empty list.
    const empty = screen.getByText('Noch kein Erwerb.').parentElement as HTMLElement;
    expect(within(empty).getByRole('link', { name: 'Erwerb anlegen' }).getAttribute('href')).toBe(`${base}/neu`);
    expect(screen.getAllByRole('link', { name: 'Erwerb anlegen' }).map((link) => link.getAttribute('href'))).toEqual([`${base}/neu`, `${base}/neu`]);
    cleanup();
    // An empty filter result is no create prompt (ui-guide.md §7.4, §7.5).
    await list(`${base}?status=CANCELLED`, [() => json(200, page([]))]);
    const filtered = screen.getByText('Kein Erwerb passt zu diesen Filtern.').parentElement as HTMLElement;
    expect(within(filtered).queryByRole('link', { name: 'Erwerb anlegen' })).toBeNull();
    expect(screen.queryByText('Noch kein Erwerb.')).toBeNull();
    cleanup();
    await list(base, [() => json(200, page([draft({ buyerPartyIds: [NORA, KAI] })]))]);
    expect(screen.getByRole('link', { name: 'Erwerb Testhaus Wohnung 1 vom 01.03.2026 öffnen' }).getAttribute('href')).toBe(`${base}/${draft().acquisitionId}`);
    expect(screen.getByText('Nora Nehmer, Kai Kreditnehmer')).toBeTruthy();
  });
});
