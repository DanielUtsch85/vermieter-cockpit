// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { allocationSet, BOOKED_TX, KAI, LOAN, LOAN_OTHER, loan, statement, STATEMENT, terms } from '../../financing/fixtures.test-support';
import { loanPath, transactionPath } from '../../routing';
import { page, property, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * Step F4, code PR 1 in the area (Issue #409; api-design.md §41 amendment of 2026-12-23, rules 1–5 and 8, "Tests the
 * implementation needs" 1–6): every command opens in place, ends in its Rückfrage and sends nothing before „Ja, …“, always
 * with If-Match; a 412 keeps the draft; each refusal explains its reason. Synthetic data only.
 */

const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const VOID = `POST /api/v1/loans/${LOAN}/void`;
const AMEND = `POST /api/v1/loans/${LOAN}/amend`;
const CLOSE = `POST /api/v1/loans/${LOAN}/close`;
const TERMS_GET = `GET /api/v1/loans/${LOAN}/terms`;
const STATEMENTS_GET = `GET /api/v1/loans/${LOAN}/balance-statements`;
const SETS_GET = `GET /api/v1/loans/${LOAN}/allocations`;
const LATER = '2b3c4d5e-6f70-4819-9a2b-3c4d5e6f7081';

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({ ifMatch: call.headers.get('if-match'), body: JSON.parse(call.body ?? 'null') as unknown }));
const debt = { [`GET /api/v1/loans/${LOAN}/remaining-debt`]: [() => envelope(503, 'SERVICE_UNAVAILABLE')] };
/** The Loan as read, with its ETag, then after each of up to two commands. */
const reads = (first = loan(), again = first) => ({
  [LOAN_GET]: [() => json(200, first, { etag: '"7"' }), () => json(200, again, { etag: '"8"' }), () => json(200, again, { etag: '"8"' })],
});

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function overview(routes: Record<string, (() => Response)[]>) {
  const area = financingArea({ ...debt, ...reads(), ...routes }, loanPath(REALM_A, LOAN));
  await screen.findByRole('region', { name: 'Angaben zum Darlehen' });
  await settle();
  return area;
}

const actions = () => screen.getByRole('region', { name: 'Darlehen ändern' });

describe('„Ungültig setzen“ of the Loan (rules 1–3, tests 1–3)', () => {
  it('the reason is required (empty, 501 characters); nothing is sent before „Ja“; then the reason with the ETag', async () => {
    const { calls } = await overview({
      ...reads(loan(), loan({ status: 'VOID', version: 2, voidReason: 'Doppelt erfasst' })),
      [VOID]: [() => json(200, loan({ status: 'VOID', version: 2 }))],
    });
    within(actions()).getByRole('button', { name: 'Ungültig setzen' }).click();
    await settle();
    expect(screen.getByText('Ein ungültiges Darlehen zählt nirgends mehr. Es lässt sich nicht zurücknehmen.')).toBeTruthy();
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    type('Grund', 'x'.repeat(501));
    click('Weiter');
    expect(screen.getByText('Höchstens 500 Zeichen.')).toBeTruthy();
    type('Grund', '  Doppelt erfasst ');
    click('Weiter');
    const question = screen.getByRole('dialog', { name: 'Darlehen ungültig setzen?' });
    expect(question.textContent).toContain('Grund: „Doppelt erfasst“');
    expect(writes(calls)).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Ja, ungültig setzen' }));
    await settle();
    await settle();
    expect(sent(calls, VOID)).toEqual([{ ifMatch: '"7"', body: { reason: 'Doppelt erfasst' } }]);
    // No success toast: the Loan read again shows its status, and the actions are gone with it.
    expect(callsOf(calls, LOAN_GET)).toHaveLength(2);
    expect(screen.queryByRole('region', { name: 'Darlehen ändern' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Angaben zum Darlehen' }).textContent).toContain('Grund: Doppelt erfasst');
  });

  it('412: nothing sent, the reason kept, „Aktuellen Stand laden“ reads again; nothing is re-sent by itself', async () => {
    const { calls } = await overview({ [VOID]: [() => envelope(412, 'VERSION_CONFLICT')] });
    within(actions()).getByRole('button', { name: 'Ungültig setzen' }).click();
    await settle();
    type('Grund', 'Doppelt erfasst');
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    expect(screen.getByText('Das wurde seit dem Laden geändert. Es wurde nichts gesendet.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Grund').value).toBe('Doppelt erfasst');
    expect(callsOf(calls, LOAN_GET)).toHaveLength(1);
    click('Aktuellen Stand laden');
    await settle();
    expect(callsOf(calls, LOAN_GET)).toHaveLength(2);
    expect(callsOf(calls, VOID)).toHaveLength(1);
  });

  it('LOAN_HAS_SPLITS names the bookings with links; an unknown reason is named neutrally (rule 8, mutation 7)', async () => {
    const other = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
    await overview({
      [VOID]: [
        () => envelope(409, 'CONFLICT', { reason: 'LOAN_HAS_SPLITS', transactionIds: [BOOKED_TX, other] }),
        () => envelope(409, 'CONFLICT', { reason: 'SOMETHING_NEW' }),
      ],
    });
    within(actions()).getByRole('button', { name: 'Ungültig setzen' }).click();
    await settle();
    type('Grund', 'Doppelt erfasst');
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    expect(
      screen.getByText(
        'Nicht ungültig gesetzt. Das Darlehen ist in 2 Buchungen zugeordnet. Zuerst die Zuordnung in diesen Buchungen ändern oder das Darlehen korrigieren.',
      ),
    ).toBeTruthy();
    const links = within(screen.getByRole('list', { name: 'Betroffene Einträge' })).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([transactionPath(REALM_A, BOOKED_TX), transactionPath(REALM_A, other)]);
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    expect(screen.getByText('Nicht ungültig gesetzt: Der Vorgang wurde abgelehnt (SOMETHING_NEW). Bitte die Seite neu laden.')).toBeTruthy();
    expect(screen.queryByText(/mit anderen Angaben/)).toBeNull();
  });

  it('the same state again: „Bereits so erfasst.“ (edge case 7)', async () => {
    await overview({ [AMEND]: [() => json(200, loan())] });
    click('Korrigieren');
    type('Vertragsnummer (optional)', 'TB-2026-002');
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(screen.getByText('Bereits so erfasst.')).toBeTruthy();
  });
});

describe('Korrigieren (rule 3, test 4)', () => {
  it('only the changed field, with „vorher → nachher“ in the Rückfrage and the ETag; the fixed fields are not editable', async () => {
    const { calls } = await overview({ [AMEND]: [() => json(200, loan({ version: 2, notes: 'Zinsbindung geprüft' }))] });
    click('Korrigieren');
    expect(screen.getByText('Nicht änderbar: Darlehen ungültig setzen und neu erfassen.')).toBeTruthy();
    expect(screen.queryByLabelText(/Ursprungsbetrag/)).toBeNull();
    type('Notizen (optional)', 'Zinsbindung geprüft');
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'Darlehen jetzt korrigieren?' });
    expect(
      within(question)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Notizen: keine Angabe → Zinsbindung geprüft']);
    expect(writes(calls)).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Ja, korrigieren' }));
    await settle();
    expect(sent(calls, AMEND)).toEqual([{ ifMatch: '"7"', body: { notes: 'Zinsbindung geprüft' } }]);
  });

  it('nothing changed: „Nichts geändert.“, nothing sent (mutation 3)', async () => {
    const { calls } = await overview({});
    click('Korrigieren');
    click('Angaben prüfen');
    expect(screen.getByText('Nichts geändert.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writes(calls)).toEqual([]);
  });

  it('an inactive Party is named at its field (edge case 4)', async () => {
    await overview({ [AMEND]: [() => envelope(422, 'PARTY_INACTIVE', { partyId: KAI })] });
    click('Korrigieren');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kai Kreditnehmer' }));
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    const group = screen.getByRole('group', { name: 'Darlehensnehmer' });
    expect(group.textContent).toContain('Diese Person ist deaktiviert und bekommt keine neue Rolle.');
  });
});

describe('Darlehen abschließen (rule 3, test 5, edge cases 2–3)', () => {
  const successors = (items: ReturnType<typeof loan>[]) => ({ 'GET /api/v1/loans': [() => json(200, page(items))] });

  it('„Umgeschuldet“ offers the other ACTIVE Loans, never this one, and sends the successor', async () => {
    const { calls } = await overview({
      ...successors([loan(), loan({ loanId: LOAN_OTHER, startDate: '2030-01-15' })]),
      [CLOSE]: [() => json(200, loan({ status: 'CLOSED', version: 2 }))],
    });
    click('Darlehen abschließen');
    await settle();
    expect(new URL(callsOf(calls, 'GET /api/v1/loans')[0]?.url ?? '', 'https://cockpit.internal').searchParams.get('status')).toBe('ACTIVE');
    type('Abschlusstag', '2030-01-31');
    fireEvent.click(screen.getByRole('radio', { name: 'Umgeschuldet' }));
    const choice = await screen.findByLabelText<HTMLSelectElement>('Nachfolgedarlehen');
    expect([...choice.options].map((o) => o.value)).toEqual(['', LOAN_OTHER]);
    fireEvent.change(choice, { target: { value: LOAN_OTHER } });
    click('Angaben prüfen');
    click('Ja, abschließen');
    await settle();
    expect(sent(calls, CLOSE)).toEqual([{ ifMatch: '"7"', body: { closingDate: '2030-01-31', reason: 'REFINANCED', refinancedByLoanId: LOAN_OTHER } }]);
  });

  it('no other ACTIVE Loan: „Zuerst das neue Darlehen anlegen.“ with the link', async () => {
    await overview(successors([loan()]));
    click('Darlehen abschließen');
    await settle();
    fireEvent.click(screen.getByRole('radio', { name: 'Umgeschuldet' }));
    expect(await screen.findByText('Zuerst das neue Darlehen anlegen.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Darlehen anlegen' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/finanzierung/neu`);
  });

  it('„Zurückgezahlt“ with debt left: the actual remaining debt; „Sonstiges“ needs the note', async () => {
    const { calls } = await overview({
      ...successors([]),
      [CLOSE]: [() => envelope(409, 'CONFLICT', { reason: 'REMAINING_DEBT_NOT_ZERO', actual: { amount: '1250.00', currency: 'EUR' } })],
    });
    click('Darlehen abschließen');
    await settle();
    type('Abschlusstag', '2030-01-31');
    fireEvent.click(screen.getByRole('radio', { name: 'Zurückgezahlt' }));
    click('Angaben prüfen');
    click('Ja, abschließen');
    await settle();
    expect(screen.getByText(/Restschuld am Abschlusstag laut Buchungen: 1\.250,00.€\. Zurückgezahlt geht erst bei 0,00 €\./)).toBeTruthy();
    expect(sent(calls, CLOSE)[0]?.body).toEqual({ closingDate: '2030-01-31', reason: 'REPAID' });
    fireEvent.click(screen.getByRole('radio', { name: 'Sonstiges' }));
    click('Angaben prüfen');
    expect(screen.getByText('Bei „Sonstiges“ ist die Bemerkung Pflicht.')).toBeTruthy();
    expect(callsOf(calls, CLOSE)).toHaveLength(1);
  });

  it('a CLOSED Loan offers no action and names its successor as a link', async () => {
    const closed = loan({ status: 'CLOSED', closingDate: '2030-01-31', closingReason: 'REFINANCED', refinancedByLoanId: LOAN_OTHER });
    await overview({ ...reads(closed), [`GET /api/v1/loans/${LOAN_OTHER}`]: [() => json(200, loan({ loanId: LOAN_OTHER }))] });
    expect(screen.queryByRole('region', { name: 'Darlehen ändern' })).toBeNull();
    const link = screen.getByRole('link', { name: /^Darlehen bei / });
    expect(link.getAttribute('href')).toBe(loanPath(REALM_A, LOAN_OTHER));
  });
});

describe('„Ungültig setzen“ of periods and bank confirmations (rules 4–5, test 6)', () => {
  const later = terms({ termsId: LATER, validFrom: '2031-02-01', version: 3 });

  it('only on the last VALID period, with its version as If-Match; TERMS_NOT_LAST reads again', async () => {
    const { calls } = financingArea(
      {
        ...reads(),
        [TERMS_GET]: [() => json(200, { items: [terms(), later] }), () => json(200, { items: [terms(), later] })],
        [`POST /api/v1/loans/${LOAN}/terms/${LATER}/void`]: [() => envelope(409, 'CONFLICT', { reason: 'TERMS_NOT_LAST', laterTermsId: 'x' })],
      },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    await screen.findByRole('list', { name: 'Perioden' });
    await settle();
    const periods = within(screen.getByRole('list', { name: 'Perioden' })).getAllByRole('listitem', { name: /^Ab / });
    expect(periods.map((p) => within(p).queryByRole('button', { name: 'Ungültig setzen' }) !== null)).toEqual([false, true]);
    fireEvent.click(within(periods[1] as HTMLElement).getByRole('button', { name: 'Ungültig setzen' }));
    type('Grund', 'Zins falsch');
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    expect(sent(calls, `POST /api/v1/loans/${LOAN}/terms/${LATER}/void`)).toEqual([{ ifMatch: '"3"', body: { reason: 'Zins falsch' } }]);
    expect(screen.getByText(/Inzwischen gibt es eine spätere Periode/)).toBeTruthy();
    expect(callsOf(calls, TERMS_GET)).toHaveLength(2);
  });

  it('only on the last VALID allocation set, with its version as If-Match', async () => {
    const first = allocationSet();
    const second = allocationSet({ allocationSetId: LATER, validFrom: '2028-04-01', version: 2 });
    const { calls } = financingArea(
      {
        ...reads(),
        'GET /api/v1/property-references': [() => json(200, page([property()])), () => json(200, page([property()]))],
        [SETS_GET]: [() => json(200, { items: [first, second] }), () => json(200, { items: [first, { ...second, status: 'VOID', version: 3 }] })],
        [`POST /api/v1/loans/${LOAN}/allocations/${LATER}/void`]: [() => json(200, { ...second, status: 'VOID', version: 3 })],
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    await screen.findByRole('list', { name: 'Zuordnungen' });
    await settle();
    expect(screen.getAllByRole('button', { name: 'Ungültig setzen' })).toHaveLength(1);
    click('Ungültig setzen');
    type('Grund', 'Anteile falsch');
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    expect(sent(calls, `POST /api/v1/loans/${LOAN}/allocations/${LATER}/void`)).toEqual([{ ifMatch: '"2"', body: { reason: 'Anteile falsch' } }]);
  });

  it('TERMS_NOT_LAST and ALLOCATION_NOT_LAST name the later entry from the list read again, linked (rule 4)', async () => {
    const NEWER = '3c4d5e6f-7081-492a-8b3c-4d5e6f708192';
    const newer = terms({ termsId: NEWER, validFrom: '2032-02-01', version: 1 });
    financingArea(
      {
        ...reads(),
        [TERMS_GET]: [() => json(200, { items: [terms(), later] }), () => json(200, { items: [terms(), later, newer] })],
        [`POST /api/v1/loans/${LOAN}/terms/${LATER}/void`]: [() => envelope(409, 'CONFLICT', { reason: 'TERMS_NOT_LAST', laterTermsId: NEWER })],
      },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    await screen.findByRole('list', { name: 'Perioden' });
    await settle();
    click('Ungültig setzen');
    type('Grund', 'Zins falsch');
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    await settle();
    const section = screen.getByRole('region', { name: 'Konditionen' });
    expect(section.textContent).toContain(
      'Nicht ungültig gesetzt. Inzwischen gibt es eine spätere Periode, ab 01.02.2032; nur die letzte gültige lässt sich ungültig setzen.',
    );
    expect(within(section).getByRole('link', { name: 'ab 01.02.2032' }).getAttribute('href')).toBe(`#periode-${NEWER}`);
    // The action moved to the later period, the last VALID one now.
    const periods = within(screen.getByRole('list', { name: 'Perioden' })).getAllByRole('listitem', { name: /^Ab / });
    expect(periods.map((p) => within(p).queryByRole('button', { name: 'Ungültig setzen' }) !== null)).toEqual([false, false, true]);
    cleanup();

    const first = allocationSet();
    const second = allocationSet({ allocationSetId: LATER, validFrom: '2028-04-01', version: 2 });
    const third = allocationSet({ allocationSetId: NEWER, validFrom: '2029-01-01', version: 1 });
    financingArea(
      {
        ...reads(),
        'GET /api/v1/property-references': [() => json(200, page([property()])), () => json(200, page([property()]))],
        [SETS_GET]: [() => json(200, { items: [first, second] }), () => json(200, { items: [first, second, third] })],
        [`POST /api/v1/loans/${LOAN}/allocations/${LATER}/void`]: [
          () => envelope(409, 'CONFLICT', { reason: 'ALLOCATION_NOT_LAST', laterAllocationSetId: NEWER }),
        ],
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    await screen.findByRole('list', { name: 'Zuordnungen' });
    await settle();
    click('Ungültig setzen');
    type('Grund', 'Anteile falsch');
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    await settle();
    const sets = screen.getByRole('region', { name: 'Zuordnung zu Objekten' });
    expect(sets.textContent).toContain('Inzwischen gibt es eine spätere Zuordnung, ab 01.01.2029');
    expect(within(sets).getByRole('link', { name: 'ab 01.01.2029' }).getAttribute('href')).toBe(`#satz-${NEWER}`);
  });

  it('a CLOSED Loan: no void of a period, but of each VALID bank confirmation (§41.7)', async () => {
    const closed = loan({ status: 'CLOSED', closingDate: '2030-01-31', closingReason: 'REPAID' });
    financingArea({ ...reads(closed), [TERMS_GET]: [() => json(200, { items: [terms()] })] }, loanPath(REALM_A, LOAN, 'konditionen'));
    await screen.findByRole('list', { name: 'Perioden' });
    expect(screen.queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
    cleanup();
    const voided = statement({ statementId: LATER, status: 'VOID', voidReason: 'Falsches Jahr' });
    const { calls } = financingArea(
      {
        ...reads(closed),
        [STATEMENTS_GET]: [() => json(200, { items: [statement(), voided] }), () => json(200, { items: [statement({ status: 'VOID', version: 2 }), voided] })],
        [`POST /api/v1/loans/${LOAN}/balance-statements/${STATEMENT}/void`]: [() => json(200, statement({ status: 'VOID', version: 2 }))],
      },
      loanPath(REALM_A, LOAN, 'bankbestaetigungen'),
    );
    await screen.findByRole('list', { name: 'Bankbestätigungen' });
    expect(screen.getAllByRole('button', { name: 'Ungültig setzen' })).toHaveLength(1);
    click('Ungültig setzen');
    type('Grund', 'Doppelt erfasst');
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    await settle();
    expect(sent(calls, `POST /api/v1/loans/${LOAN}/balance-statements/${STATEMENT}/void`)).toEqual([{ ifMatch: '"1"', body: { reason: 'Doppelt erfasst' } }]);
    expect(screen.queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
  });
});
