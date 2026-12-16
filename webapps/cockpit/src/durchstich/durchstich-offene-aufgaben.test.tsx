// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { envelope } from '../api/fetch.test-support';
import { REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { QueryClient } from '@tanstack/react-query';
import { fetchedText, openTaskKeys } from '../ui/OpenTasks';
import { importKeys } from '../ui/imports/ImportArea';
import { rentKeys } from '../ui/rent/rent-keys';
import { transactionKeys } from '../ui/transactions/TransactionsArea';
import { readRentListParams, rentListSearch } from '../ui/rent/ReconciliationList';
import { EMAIL } from './fake-backend.test-support';
import { click, commands, importCsv, IMPORT, openApp, requests, settle, type, useDurchstich } from './walk.test-support';

/**
 * Issue #439 (Entscheidung des Projektinhabers, 2026-12-10): „Offene Aufgaben“ on the overview against the App and the
 * stateful fake backend (`fireEvent` only). Four counts (the fourth since the owner's decision of 2026-12-12 on #445,
 * question 2) from `total` of the existing lists, each read with `pageSize=1`;
 * each entry links its list with exactly the filter it was counted with; „Keine offenen Aufgaben“ with the time of the
 * reads (ui-guide.md §3.3); a failed read is its own error and hides neither of the others; opening the overview sends
 * no command.
 */

const backend = useDurchstich();
const OVERVIEW = `/cockpit/r/${REALM_A}/`;
const card = () => screen.findByRole('region', { name: 'Offene Aufgaben' });
const entry = async (name: string) => within(await card()).findByRole('listitem', { name });
const NOW = '2026-12-10T13:04:05.000Z';

afterEach(() => {
  vi.useRealTimers();
});

/** The reads of the card: exactly these four, each the first page of one item, of Realm A. */
function cardReads() {
  return [
    ...requests(backend(), 'GET', '/api/v1/imports'),
    ...requests(backend(), 'GET', '/api/v1/transactions'),
    ...requests(backend(), 'GET', '/api/v1/rent-reconciliations'),
  ].map((s) => `${s.path}${s.search} ${s.headers.get('organizationid') ?? ''}`);
}

/** Every Transaction of Realm A that `reviewable=true` counts (§30.1). */
const reviewableOfA = () =>
  [...backend().transactions.values()].filter((t) => t.mreRealmId === REALM_A && ['IMPORTED', 'UNREVIEWED'].includes(t.status)).length;

/** A confirmed reconciliation of a confirmed rent payment, in the given write-back state. */
function confirmedRec(state: string, realm = REALM_A) {
  const t = backend().seedRent('CONFIRMED');
  if (realm !== REALM_A) t.mreRealmId = realm;
  return backend().seedReconciliation(t, {
    mreRealmId: realm,
    status: 'CONFIRMED',
    confirmedAt: new Date('2026-10-02T08:00:00Z'),
    confirmedBy: EMAIL,
    mreWriteBackState: state,
    ...(state === 'FAILED' ? { mreWriteBackError: 'MRE_UNAVAILABLE', mreWriteBackFailedAt: new Date('2026-10-02T09:00:00Z') } : {}),
    ...(state === 'WRITTEN'
      ? {
          mreWrittenBackAt: new Date('2026-10-02T09:00:00Z'),
          mreWrittenBackBy: EMAIL,
          mrePayment: { date: '01/10/2026', amount: t.amount, type: 'transfer', reference: 'DE-RPR-x' },
        }
      : {}),
  });
}

/** A released reconciliation in the given write-back state (§37.5). */
function releasedRec(state: string, realm = REALM_A) {
  const t = backend().seedRent('CONFIRMED');
  if (realm !== REALM_A) t.mreRealmId = realm;
  return backend().seedReconciliation(t, {
    mreRealmId: realm,
    status: 'RELEASED',
    confirmedAt: new Date('2026-10-02T08:00:00Z'),
    confirmedBy: EMAIL,
    releasedAt: new Date('2026-10-03T08:00:00Z'),
    releasedBy: EMAIL,
    releaseReason: 'Falsche Buchung',
    mreWriteBackState: state,
  });
}

const REMOVAL_TEXT = (n: number) =>
  `${n} aufgehobene ${n === 1 ? 'Zuordnung' : 'Zuordnungen'}, deren Zahlung noch aus MRE zu entfernen ist (Entfernen erforderlich oder fehlgeschlagen)`;

describe('Offene Aufgaben on the overview (#439)', () => {
  it('the counts of the chosen Bestand from total, read with pageSize=1; each entry links its list with exactly that filter', async () => {
    // Realm A: an import with an open review item, its imported rows, two confirmed matches not in MRE (one never
    // written, one failed) and one written; Realm B: one more not written, which Realm A must not count.
    await openApp(backend(), IMPORT);
    await importCsv();
    confirmedRec('NOT_WRITTEN');
    confirmedRec('FAILED');
    confirmedRec('WRITTEN');
    confirmedRec('NOT_WRITTEN', REALM_B);
    backend().seedReconciliation(backend().seedRent('CONFIRMED'));
    const reviewable = reviewableOfA();
    expect(reviewable).toBeGreaterThan(1);
    backend().sent.length = 0;

    fireEvent.click(within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('link', { name: 'Übersicht' }), { button: 0 });
    const imports = await entry('Klärfälle im Import');
    expect(await within(imports).findByText('1 Import mit offenen Klärfällen')).toBeTruthy();
    const transactions = await entry('Zu prüfende Buchungen');
    expect(await within(transactions).findByText(`${reviewable} Buchungen noch nicht geprüft`)).toBeTruthy();
    const rent = await entry('Übertragung an MRE ausstehend');
    expect(await within(rent).findByText('2 bestätigte Zuordnungen nicht an MRE übertragen (nicht übertragen oder fehlgeschlagen)')).toBeTruthy();

    expect(within(imports).getByRole('link', { name: 'Klärfälle im Import' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/import?status=NEEDS_REVIEW`);
    expect(within(transactions).getByRole('link', { name: 'Zu prüfende Buchungen' }).getAttribute('href')).toBe(
      `/cockpit/r/${REALM_A}/buchungen?reviewable=true`,
    );
    expect(within(rent).getByRole('link', { name: 'Übertragung an MRE ausstehend' }).getAttribute('href')).toBe(
      `/cockpit/r/${REALM_A}/mieten/abgleich?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED`,
    );
    expect(cardReads().sort()).toEqual(
      [
        `/api/v1/imports?page=1&pageSize=1&status=NEEDS_REVIEW ${REALM_A}`,
        `/api/v1/transactions?reviewable=true&page=1&pageSize=1 ${REALM_A}`,
        `/api/v1/rent-reconciliations?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED&page=1&pageSize=1 ${REALM_A}`,
        `/api/v1/rent-reconciliations?status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED%2CREMOVAL_FAILED&page=1&pageSize=1 ${REALM_A}`,
      ].sort(),
    );
    // Reads only: opening the overview triggers no booking and no transfer.
    expect(commands(backend())).toEqual([]);
    expect(within(await card()).getByText(/^Abgerufen (am|zwischen) /)).toBeTruthy();
  });

  it('the links open the lists with their filter: the rent list reads mreWriteBackState from the URL and sends it', async () => {
    const open = confirmedRec('NOT_WRITTEN');
    const failed = confirmedRec('FAILED');
    confirmedRec('WRITTEN');
    await openApp(backend(), OVERVIEW);
    const rent = await entry('Übertragung an MRE ausstehend');
    await within(rent).findByText(/^2 bestätigte Zuordnungen/);
    backend().sent.length = 0;
    fireEvent.click(within(rent).getByRole('link', { name: 'Übertragung an MRE ausstehend' }), { button: 0 });
    const list = await screen.findByRole('list', { name: /^Zuordnungen, Seite 1 von 1/ });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getAllByText('MRE: nicht übertragen')).toHaveLength(1);
    expect(within(list).getAllByText('MRE: Übertragung fehlgeschlagen')).toHaveLength(1);
    expect(screen.getByText(/Nur mit MRE-Stand: nicht übertragen oder Übertragung fehlgeschlagen\./)).toBeTruthy();
    expect(requests(backend(), 'GET', '/api/v1/rent-reconciliations').map((s) => s.search)).toEqual([
      '?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED&page=1&pageSize=50',
    ]);
    expect([open.id, failed.id].every((id) => document.querySelector(`a[href$="/mieten/${id}"]`) !== null)).toBe(true);

    // „Filter MRE-Stand zurücksetzen“ keeps the status and lists every confirmed match again, the written one too.
    fireEvent.click(screen.getByRole('link', { name: 'Filter MRE-Stand zurücksetzen' }), { button: 0 });
    expect(window.location.search).toBe('?status=CONFIRMED');
    await screen.findByText('MRE: übertragen');
    expect(within(await screen.findByRole('list', { name: /^Zuordnungen, Seite 1 von 1/ })).getAllByRole('listitem')).toHaveLength(3);
    expect(commands(backend())).toEqual([]);
  });

  it('the fourth count: released matches whose payment is still to be removed from MRE; its link opens the list with that filter', async () => {
    // Realm A: one removal required, one failed, one removed, one in progress, one released without a write-back and one
    // confirmed match; Realm B: one more removal required, which Realm A must not count.
    const required = releasedRec('REMOVAL_REQUIRED');
    const failed = releasedRec('REMOVAL_FAILED');
    releasedRec('REMOVED');
    releasedRec('REMOVING');
    releasedRec('NOT_WRITTEN');
    confirmedRec('WRITTEN');
    releasedRec('REMOVAL_REQUIRED', REALM_B);
    await openApp(backend(), OVERVIEW);
    const removal = await entry('Zahlung aus MRE zu entfernen');
    expect(await within(removal).findByText(REMOVAL_TEXT(2))).toBeTruthy();
    const link = within(removal).getByRole('link', { name: 'Zahlung aus MRE zu entfernen' });
    expect(link.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/mieten/abgleich?status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED%2CREMOVAL_FAILED`);
    expect(commands(backend())).toEqual([]);

    backend().sent.length = 0;
    fireEvent.click(link, { button: 0 });
    const list = await screen.findByRole('list', { name: /^Zuordnungen, Seite 1 von 1/ });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getAllByText('MRE: Entfernen erforderlich')).toHaveLength(1);
    expect(within(list).getAllByText('MRE: Entfernen fehlgeschlagen')).toHaveLength(1);
    expect(screen.getByText(/Nur mit MRE-Stand: Entfernen erforderlich oder Entfernen fehlgeschlagen\./)).toBeTruthy();
    expect(requests(backend(), 'GET', '/api/v1/rent-reconciliations').map((s) => s.search)).toEqual([
      '?status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED%2CREMOVAL_FAILED&page=1&pageSize=50',
    ]);
    expect([required.id, failed.id].every((id) => document.querySelector(`a[href$="/mieten/${id}"]`) !== null)).toBe(true);
    expect(commands(backend())).toEqual([]);
  });

  it('the sixth count „Mietplan in MRE prüfen“ (§37.13): hidden at zero; one open drift links its Tenant, more link the list „Mieter“', async () => {
    const one = {
      mreRealmId: REALM_A,
      mreTenantId: '64b7f0c2a1b2c3d4e5f60720',
      auditRecordId: '0b7c2f8e-1d3a-4c5b-9e6f-7a8b9c0d1e2f',
      terms: ['2026010100'],
      driftAt: NOW,
    };
    try {
      await openApp(backend(), OVERVIEW);
      await entry('Zahlung aus MRE zu entfernen');
      await settle();
      expect(within(await card()).queryByRole('listitem', { name: 'Mietplan in MRE prüfen' })).toBeNull();
      expect(requests(backend(), 'GET', '/api/v1/mre-lease-drifts').map((s) => s.search)).toEqual(['?page=1&pageSize=1']);

      backend().leaseDrifts.push(one, { ...one, mreRealmId: REALM_B });
      cleanup();
      await openApp(backend(), OVERVIEW);
      const single = await entry('Mietplan in MRE prüfen');
      expect(await within(single).findByText('1 Mieter, deren Mietplan in MRE nach einer Vertragsänderung zu prüfen ist')).toBeTruthy();
      expect(within(single).getByRole('link', { name: 'Mietplan in MRE prüfen' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/mieter/${one.mreTenantId}`);

      backend().leaseDrifts.push({ ...one, mreTenantId: '64b7f0c2a1b2c3d4e5f60799' });
      cleanup();
      await openApp(backend(), OVERVIEW);
      const two = await entry('Mietplan in MRE prüfen');
      expect(await within(two).findByText('2 Mieter, deren Mietplan in MRE nach einer Vertragsänderung zu prüfen ist')).toBeTruthy();
      expect(within(two).getByRole('link', { name: 'Mietplan in MRE prüfen' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/mieter`);
      expect(commands(backend())).toEqual([]);
    } finally {
      backend().leaseDrifts.length = 0;
    }
  });

  it('the rent list ignores a write-back state it does not know: no filter is sent', async () => {
    confirmedRec('NOT_WRITTEN');
    await openApp(backend(), `/cockpit/r/${REALM_A}/mieten/abgleich?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,NOPE`);
    await screen.findByRole('list', { name: /^Zuordnungen, Seite 1 von 1/ });
    expect(requests(backend(), 'GET', '/api/v1/rent-reconciliations').map((s) => s.search)).toEqual(['?status=CONFIRMED&page=1&pageSize=50']);
    expect(screen.queryByText(/Nur mit MRE-Stand/)).toBeNull();
  });

  it('nothing open: „Keine offenen Aufgaben“ with the time of the reads, no list', async () => {
    // The clock stands at NOW. The fake MRE's refresh cookie was set on the real clock, so whether it is still valid at
    // NOW depends on the day the test runs; the session is ended explicitly, and the user signs in at NOW.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
    backend().expireSession();
    backend().fresh();
    await openApp(backend(), OVERVIEW);
    type(await screen.findByLabelText('E-Mail-Adresse'), EMAIL);
    type(screen.getByLabelText('Passwort'), 'synthetisch');
    click('Anmelden');
    const region = await card();
    expect(await within(region).findByText('Keine offenen Aufgaben')).toBeTruthy();
    expect(within(region).queryByRole('list')).toBeNull();
    // 13:04:05 UTC is 14:04:05 in Berlin.
    expect(within(region).getByText('Abgerufen am 10.12.2026, 14:04:05')).toBeTruthy();
    expect(commands(backend())).toEqual([]);
  });

  it('one failed read is shown as its error with „Erneut laden“; the other counts stay; a retry reads only that list again', async () => {
    backend().fresh();
    confirmedRec('FAILED');
    backend().fault('GET /api/v1/transactions', { answer: () => envelope(503, 'EXTERNAL_SYSTEM_ERROR', undefined, { 'retry-after': '5' }) });
    await openApp(backend(), OVERVIEW);
    const transactions = await entry('Zu prüfende Buchungen');
    expect(await within(transactions).findByRole('alert')).toBeTruthy();
    expect(within(await entry('Klärfälle im Import')).getByText('0 Importe mit offenen Klärfällen')).toBeTruthy();
    expect(within(await entry('Übertragung an MRE ausstehend')).getByText(/^1 bestätigte Zuordnung nicht an MRE übertragen/)).toBeTruthy();
    expect(within(await entry('Zahlung aus MRE zu entfernen')).getByText(REMOVAL_TEXT(0))).toBeTruthy();
    // The link of the failed entry still leads to its list.
    expect(within(transactions).getByRole('link', { name: 'Zu prüfende Buchungen' }).getAttribute('href')).toBe(
      `/cockpit/r/${REALM_A}/buchungen?reviewable=true`,
    );
    // Not „Keine offenen Aufgaben“ while a read failed, even with the others at 0.
    expect(screen.queryByText('Keine offenen Aufgaben')).toBeNull();

    const before = { imports: requests(backend(), 'GET', '/api/v1/imports').length, rent: requests(backend(), 'GET', '/api/v1/rent-reconciliations').length };
    fireEvent.click(within(transactions).getByRole('button', { name: 'Erneut laden' }));
    expect(await within(transactions).findByText('0 Buchungen noch nicht geprüft')).toBeTruthy();
    expect(requests(backend(), 'GET', '/api/v1/imports')).toHaveLength(before.imports);
    expect(requests(backend(), 'GET', '/api/v1/rent-reconciliations')).toHaveLength(before.rent);
    expect(commands(backend())).toEqual([]);
  });

  it('every read failing: five errors and MRE „nicht lesbar“, no count, no time, no empty state; „Neu laden“ reads all again, still GET only', async () => {
    backend().fresh();
    backend().mreUp = false;
    for (const route of ['GET /api/v1/imports', 'GET /api/v1/transactions', 'GET /api/v1/mre-lease-drifts']) {
      backend().fault(route, { answer: () => envelope(503, 'EXTERNAL_SYSTEM_ERROR') });
    }
    // The rent list is read twice, once per count: one fault each.
    const down = { answer: () => envelope(503, 'EXTERNAL_SYSTEM_ERROR') };
    backend().fault('GET /api/v1/rent-reconciliations', down, down);
    await openApp(backend(), OVERVIEW);
    const region = await card();
    // The sixth count (§37.13, „Mietplan in MRE prüfen“) is hidden at zero, but a failed read is shown.
    for (const name of [
      'Klärfälle im Import',
      'Zu prüfende Buchungen',
      'Übertragung an MRE ausstehend',
      'Zahlung aus MRE zu entfernen',
      'Mietplan in MRE prüfen',
    ]) {
      expect(await within(await entry(name)).findByRole('alert')).toBeTruthy();
    }
    // The fifth count (§37.11 rule 8) reads MRE: down is its own sentence, not an error of the DE backend.
    expect(await within(await entry('Art der Immobilie wählen')).findByText('Aus MRE gerade nicht lesbar.')).toBeTruthy();
    expect(within(region).queryByText(/^Abgerufen/)).toBeNull();
    backend().mreUp = true;
    fireEvent.click(within(region).getByRole('button', { name: 'Neu laden' }));
    expect(await within(region).findByText('Keine offenen Aufgaben')).toBeTruthy();
    await settle();
    expect(cardReads()).toHaveLength(8);
    expect(requests(backend(), 'GET', '/api/v2/properties')).toHaveLength(2);
    expect(commands(backend())).toEqual([]);
  });

  it('an answer outside the filter asked is refused, not counted', async () => {
    backend().fresh();
    const written = confirmedRec('WRITTEN');
    // A confirmed, written match answered to both rent reads: outside the filter of each.
    const outside = {
      answer: () =>
        new Response(JSON.stringify({ items: [{ ...written, reconciliationId: written.id }], page: 1, pageSize: 1, total: 1 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    };
    backend().fault('GET /api/v1/rent-reconciliations', outside, outside);
    await openApp(backend(), OVERVIEW);
    const rent = await entry('Übertragung an MRE ausstehend');
    expect(await within(rent).findByRole('alert')).toBeTruthy();
    expect(within(rent).queryByText(/bestätigte Zuordnung/)).toBeNull();
    const removal = await entry('Zahlung aus MRE zu entfernen');
    expect(await within(removal).findByRole('alert')).toBeTruthy();
    expect(within(removal).queryByText(/aufgehobene Zuordnung/)).toBeNull();
  });
});

describe('each count is invalidated with its list (ui-guide.md §7.3; review of #470)', () => {
  // The overview reads its counts again whenever it is opened, so a walk through the pages cannot show this: what keeps a
  // count true while it stays cached is that whatever invalidates its list (an import, a decision, a confirm, a release,
  // a transfer or a removal) invalidates the count too, because its key lies under the list's prefix.
  it('invalidating a list marks exactly its counts stale, and no other', async () => {
    const client = new QueryClient();
    const counts = {
      imports: openTaskKeys.imports(REALM_A, 1),
      transactions: openTaskKeys.transactions(REALM_A, 1),
      rent: openTaskKeys.rent(REALM_A, 1),
      removal: openTaskKeys.removal(REALM_A, 1),
    };
    const lists = [
      [importKeys.historyAll(REALM_A, 1), ['imports']],
      [transactionKeys.all(REALM_A, 1), ['transactions']],
      [rentKeys.all(REALM_A, 1), ['rent', 'removal']],
    ] as const;
    for (const [list, expected] of lists) {
      for (const key of Object.values(counts)) client.setQueryData(key, 0);
      await client.invalidateQueries({ queryKey: list, refetchType: 'none' });
      const stale = Object.entries(counts)
        .filter(([, key]) => client.getQueryState(key)?.isInvalidated === true)
        .map(([name]) => name);
      expect(stale, String(list)).toEqual(expected);
    }
  });
});

describe('the time of the reads (ui-guide.md §3.3)', () => {
  it('one time when the reads share their second, else the range of the separate reads', () => {
    const at = Date.parse(NOW);
    expect(fetchedText([at, at + 200, at + 900])).toBe('Abgerufen am 10.12.2026, 14:04:05');
    expect(fetchedText([at + 2_000, at])).toBe('Abgerufen zwischen 10.12.2026, 14:04:05 und 10.12.2026, 14:04:07 (einzelne Abrufe)');
  });
});

describe('the rent list filter mreWriteBackState in the URL (VC-X-87)', () => {
  it('read when every state is known, written back as one comma list; an unknown state or an empty one is no filter', () => {
    expect(readRentListParams('?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,FAILED')).toEqual({
      status: 'CONFIRMED',
      mreWriteBackState: ['NOT_WRITTEN', 'FAILED'],
      page: 1,
    });
    expect(rentListSearch({ status: 'CONFIRMED', mreWriteBackState: ['NOT_WRITTEN', 'FAILED'], page: 2 })).toBe(
      '?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED&page=2',
    );
    for (const bad of ['NOPE', '', 'not_written', 'NOT_WRITTEN,', 'NOT_WRITTEN,NOPE']) {
      expect(readRentListParams(`?status=CONFIRMED&mreWriteBackState=${bad}`), bad).toEqual({ status: 'CONFIRMED', page: 1 });
    }
    expect(rentListSearch(readRentListParams('?status=CONFIRMED'))).toBe('?status=CONFIRMED');
  });
});

describe('the fifth count „Art der Immobilie wählen“ (api-design.md §37.11 rule 8, #455 answer 4)', () => {
  const ids = ['64b7f0c2a1b2c3d4e5f60750', '64b7f0c2a1b2c3d4e5f60751', '64b7f0c2a1b2c3d4e5f60752', '64b7f0c2a1b2c3d4e5f60753'];

  it('counts an empty and an unknown type, never „house“ or another of the nine (mutation 14); links the open list', async () => {
    backend().fresh();
    backend().setup.mreProperties.set(REALM_A, [
      { _id: ids[0] ?? '', name: 'Objekt A', type: '' },
      { _id: ids[1] ?? '', name: 'Objekt B', type: 'villa' },
      { _id: ids[2] ?? '', name: 'Objekt C', type: 'house' },
      { _id: ids[3] ?? '', name: 'Objekt D', type: 'garage' },
    ]);
    await openApp(backend(), OVERVIEW);
    const task = await entry('Art der Immobilie wählen');
    expect(await within(task).findByText('2 Objekte ohne bekannte Art')).toBeTruthy();
    expect(within(task).getByRole('link', { name: 'Art der Immobilie wählen' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/objekte?art=offen`);
    expect(requests(backend(), 'GET', '/api/v2/properties')).toHaveLength(1);
    expect(commands(backend())).toEqual([]);
  });

  it('none open while a DE count is not zero: no entry „Art der Immobilie wählen“, the list with the others', async () => {
    backend().fresh();
    confirmedRec('NOT_WRITTEN');
    backend().setup.mreProperties.set(REALM_A, [{ _id: ids[2] ?? '', name: 'Objekt C', type: 'house' }]);
    await openApp(backend(), OVERVIEW);
    expect(await within(await entry('Übertragung an MRE ausstehend')).findByText(/^1 bestätigte Zuordnung/)).toBeTruthy();
    await settle();
    expect(requests(backend(), 'GET', '/api/v2/properties')).toHaveLength(1);
    expect(within(await card()).queryByText('Keine offenen Aufgaben')).toBeNull();
    expect(within(await card()).queryByRole('listitem', { name: 'Art der Immobilie wählen' })).toBeNull();
  });

  it('MRE down: „Aus MRE gerade nicht lesbar.“, the four counts of the DE backend still shown', async () => {
    backend().fresh();
    backend().mreUp = false;
    await openApp(backend(), OVERVIEW);
    expect(await within(await entry('Art der Immobilie wählen')).findByText('Aus MRE gerade nicht lesbar.')).toBeTruthy();
    expect(await within(await entry('Zu prüfende Buchungen')).findByText(/noch nicht geprüft/)).toBeTruthy();
    backend().mreUp = true;
  });
});
