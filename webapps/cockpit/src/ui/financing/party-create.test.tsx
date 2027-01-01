// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json } from '../../api/fetch.test-support';
import { BANK, KAI, loan, NORA, organization, PARTIES, person } from '../../financing/fixtures.test-support';
import { newLoanPath } from '../../routing';
import { page, REALM_A, REALM_B } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * „Person anlegen“ in „Darlehen anlegen“ (Issue #409; Entscheidung des Projektinhabers, 2026-12-06: „Person anlegen: ja“,
 * Rückfrage, nur Name und Art; api-design.md §19.1): opened from the notice of a Realm without Parties or from a picker,
 * it asks type and name, confirms, sends one `POST /parties` with the `Idempotency-Key` of the intent, reads the Parties
 * again and chooses the new one in the picker that opened it. Synthetic data only.
 */

const PARTIES_GET = 'GET /api/v1/parties';
const PARTY_POST = 'POST /api/v1/parties';
const NEW_PERSON = 'f4d215a7-2389-44ab-b6dc-6e7f8091a2b3';
const sent = (calls: ReturnType<typeof financingArea>['calls'], route: string) =>
  callsOf(calls, route).map((call) => ({ body: JSON.parse(call.body ?? 'null') as unknown, key: call.headers.get('idempotency-key') }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const panel = (role: string) => screen.getByRole('region', { name: `Person anlegen (${role})` });

const BANK_BODY = { partyType: 'ORGANIZATION', displayName: 'Testbank Nord eG' };
const PIA = person({ partyId: NEW_PERSON, displayName: 'Pia Probe', firstName: 'Pia', lastName: 'Probe' });
const PIA_BODY = { partyType: 'PERSON', displayName: 'Pia Probe' };

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

function fillPia() {
  type('Art', 'PERSON');
  type('Name', ' Pia Probe ');
}

describe('a Realm without an active Party: „Person anlegen“ in the notice', () => {
  it('type and name, the confirmation, one POST; the form appears with the new Party as lender, the Parties read again', async () => {
    const { calls } = financingArea(
      {
        [PARTIES_GET]: [() => json(200, page([])), () => json(200, page([organization()]))],
        [PARTY_POST]: [() => json(201, organization(), { etag: '"1"' })],
      },
      newLoanPath(REALM_A),
    );
    expect(await screen.findByText(/Dieser Bestand hat noch keine aktive Person/)).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Darlehen anlegen' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Person anlegen (Darlehensnehmer)' })).toBeTruthy();
    click('Person anlegen (Kreditgeber)');
    expect(document.activeElement?.textContent).toBe('Person anlegen (Kreditgeber)');
    expect(screen.queryByRole('button', { name: 'Person anlegen (Darlehensnehmer)' })).toBeNull();
    // Entscheidung des Projektinhabers, 2027-01-01 (#774): the sentence „Weitere Angaben folgen mit dem Bereich
    // „Personen““ is gone without a replacement; the hint keeps its first two sentences.
    expect(within(panel('Kreditgeber')).getByText('Nur Art und Name. Die neue Person wird danach als Kreditgeber gewählt.')).toBeTruthy();
    expect(screen.queryByText(/Weitere Angaben folgen/)).toBeNull();
    click('Person prüfen');
    expect(screen.getByText('Bitte wählen: Person oder Organisation.')).toBeTruthy();
    expect(screen.getByText('Bitte den Namen angeben.')).toBeTruthy();
    expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
    type('Art', 'ORGANIZATION');
    type('Name', ' Testbank Nord eG ');
    click('Person prüfen');
    const dialog = screen.getByRole('dialog', { name: 'Person jetzt anlegen?' });
    expect(dialog.textContent).toContain('Art: Organisation');
    expect(dialog.textContent).toContain('Name: Testbank Nord eG');
    expect(dialog.textContent).toContain('als Kreditgeber gewählt');
    expect(callsOf(calls, PARTY_POST)).toHaveLength(0);
    click('Person jetzt anlegen');
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    expect(sent(calls, PARTY_POST)).toEqual([{ body: BANK_BODY, key: 'key-1' }]);
    expect(callsOf(calls, PARTY_POST)[0]?.headers.has('if-match')).toBe(false);
    expect(screen.getByLabelText<HTMLSelectElement>('Kreditgeber').value).toBe(BANK);
    expect(screen.getByRole('status').textContent).toBe('Person „Testbank Nord eG“ angelegt und als Kreditgeber gewählt.');
    expect(document.activeElement).toBe(screen.getByLabelText('Kreditgeber'));
    await waitFor(() => expect(callsOf(calls, PARTIES_GET)).toHaveLength(2));
  });

  it('the second button: the new person is ticked as borrower, no lender is chosen', async () => {
    const { calls } = financingArea(
      {
        [PARTIES_GET]: [() => json(200, page([])), () => json(200, page([PIA]))],
        [PARTY_POST]: [() => json(201, PIA)],
      },
      newLoanPath(REALM_A),
    );
    await screen.findByText(/Dieser Bestand hat noch keine aktive Person/);
    click('Person anlegen (Darlehensnehmer)');
    expect(document.activeElement?.textContent).toBe('Person anlegen (Darlehensnehmer)');
    fillPia();
    click('Person prüfen');
    expect(screen.getByRole('dialog', { name: 'Person jetzt anlegen?' }).textContent).toContain('als Darlehensnehmer gewählt');
    click('Person jetzt anlegen');
    const box = await screen.findByRole('checkbox', { name: 'Pia Probe' });
    expect((box as HTMLInputElement).checked).toBe(true);
    expect(document.activeElement).toBe(box);
    expect(screen.getByLabelText<HTMLSelectElement>('Kreditgeber').value).toBe('');
    expect(screen.getByRole('status').textContent).toBe('Person „Pia Probe“ angelegt und als Darlehensnehmer gewählt.');
    expect(sent(calls, PARTY_POST)).toEqual([{ body: PIA_BODY, key: 'key-1' }]);
  });

  it('„Abbrechen“ sends nothing and gives the focus back to „Person anlegen“', async () => {
    const { calls } = financingArea({ [PARTIES_GET]: [() => json(200, page([]))] }, newLoanPath(REALM_A));
    await screen.findByText(/Dieser Bestand hat noch keine aktive Person/);
    click('Person anlegen (Darlehensnehmer)');
    type('Art', 'ORGANIZATION');
    type('Name', 'Testbank Nord eG');
    click('Person prüfen');
    click('Abbrechen');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Person prüfen');
    click('Abbrechen');
    expect(screen.queryByRole('region', { name: /Person anlegen/ })).toBeNull();
    expect(document.activeElement?.textContent).toBe('Person anlegen (Darlehensnehmer)');
    await settle();
    expect(callsOf(calls, PARTY_POST)).toHaveLength(0);
  });
});

describe('„Person anlegen“ at the pickers of „Darlehen anlegen“', () => {
  it('from the borrowers: the new person is ticked and focused, the lender stays; offered before it is on the list', async () => {
    // The list read again does not hold the new Party (the first page of 200): it is offered from the answer.
    const { calls } = financingArea(
      {
        [PARTIES_GET]: [() => json(200, page(PARTIES)), () => json(200, page(PARTIES))],
        [PARTY_POST]: [() => json(201, PIA)],
        'POST /api/v1/loans': [() => json(201, loan({ borrowerPartyIds: [NORA, NEW_PERSON] }))],
      },
      newLoanPath(REALM_A),
    );
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    type('Kreditgeber', BANK);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Nora Nehmer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Person anlegen (Darlehensnehmer)' }));
    expect(screen.queryByRole('button', { name: 'Person anlegen (Kreditgeber)' })).toBeNull();
    fillPia();
    fireEvent.click(within(panel('Darlehensnehmer')).getByRole('button', { name: 'Person prüfen' }));
    click('Person jetzt anlegen');
    const box = await screen.findByRole('checkbox', { name: 'Pia Probe' });
    expect((box as HTMLInputElement).checked).toBe(true);
    expect(document.activeElement).toBe(box);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Nora Nehmer' }).checked).toBe(true);
    expect(screen.getByLabelText<HTMLSelectElement>('Kreditgeber').value).toBe(BANK);
    expect(screen.getByRole('option', { name: 'Pia Probe' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Person „Pia Probe“ angelegt und als Darlehensnehmer gewählt.');
    expect(sent(calls, PARTY_POST)).toEqual([{ body: PIA_BODY, key: 'key-1' }]);
    await waitFor(() => expect(callsOf(calls, PARTIES_GET)).toHaveLength(2));
    await settle();
    expect(screen.getByRole('checkbox', { name: 'Pia Probe' })).toBeTruthy();

    type('Ursprungsbetrag in Euro', '250.000,00');
    type('Vertragsdatum', '2026-01-15');
    click('Angaben prüfen');
    expect(screen.getByRole('dialog', { name: 'Darlehen jetzt anlegen?' }).textContent).toContain('Darlehensnehmer: Nora Nehmer, Pia Probe');
    click('Darlehen jetzt anlegen');
    await screen.findByText(/Darlehen bei Testbank Nord eG über/);
    expect(sent(calls, 'POST /api/v1/loans')[0]?.body).toMatchObject({ lenderPartyId: BANK, borrowerPartyIds: [NORA, NEW_PERSON] });
  });

  it('from the lender: the new Party is chosen as lender and the earlier choice is replaced', async () => {
    financingArea(
      {
        [PARTIES_GET]: [() => json(200, page(PARTIES)), () => json(200, page([...PARTIES, PIA]))],
        [PARTY_POST]: [() => json(201, PIA)],
      },
      newLoanPath(REALM_A),
    );
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    type('Kreditgeber', KAI);
    fireEvent.click(screen.getByRole('button', { name: 'Person anlegen (Kreditgeber)' }));
    expect(document.activeElement?.textContent).toBe('Person anlegen (Kreditgeber)');
    fillPia();
    fireEvent.click(within(panel('Kreditgeber')).getByRole('button', { name: 'Person prüfen' }));
    click('Person jetzt anlegen');
    await screen.findByText('Person „Pia Probe“ angelegt und als Kreditgeber gewählt.');
    expect(screen.getByLabelText<HTMLSelectElement>('Kreditgeber').value).toBe(NEW_PERSON);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Pia Probe' }).checked).toBe(false);
    expect(document.activeElement).toBe(screen.getByLabelText('Kreditgeber'));
  });

  it('Enter in a name checks the person and never submits the Loan', async () => {
    const { calls } = financingArea({}, newLoanPath(REALM_A));
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    fireEvent.click(screen.getByRole('button', { name: 'Person anlegen (Kreditgeber)' }));
    fillPia();
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });
    expect(screen.getByRole('dialog', { name: 'Person jetzt anlegen?' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Darlehen jetzt anlegen?' })).toBeNull();
    expect(screen.queryByText('Bitte den Kreditgeber wählen.')).toBeNull();
    expect(callsOf(calls, PARTY_POST)).toHaveLength(0);
  });

  it('a lost answer: „Erneut senden“ sends the same body with the same key; a changed name is a new intent', async () => {
    const { calls } = financingArea(
      { [PARTY_POST]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR'), () => envelope(503, 'EXTERNAL_SYSTEM_ERROR'), () => json(201, PIA)] },
      newLoanPath(REALM_A),
    );
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    fireEvent.click(screen.getByRole('button', { name: 'Person anlegen (Darlehensnehmer)' }));
    type('Art', 'PERSON');
    type('Name', 'Pia Prob');
    fireEvent.click(within(panel('Darlehensnehmer')).getByRole('button', { name: 'Person prüfen' }));
    click('Person jetzt anlegen');
    expect(await screen.findByText(/Ob die Person angelegt wurde, ist unklar/)).toBeTruthy();
    click('Erneut senden');
    await waitFor(() => expect(callsOf(calls, PARTY_POST)).toHaveLength(2));
    await screen.findByRole('button', { name: 'Erneut senden' });
    type('Name', 'Pia Probe');
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull();
    fireEvent.click(within(panel('Darlehensnehmer')).getByRole('button', { name: 'Person prüfen' }));
    click('Person jetzt anlegen');
    await screen.findByText('Person „Pia Probe“ angelegt und als Darlehensnehmer gewählt.');
    expect(sent(calls, PARTY_POST)).toEqual([
      { body: { partyType: 'PERSON', displayName: 'Pia Prob' }, key: 'key-1' },
      { body: { partyType: 'PERSON', displayName: 'Pia Prob' }, key: 'key-1' },
      { body: PIA_BODY, key: 'key-2' },
    ]);
  });

  it('the server field errors of §19.1 are bound to the names, in German; nothing is chosen', async () => {
    financingArea(
      {
        [PARTY_POST]: [
          () =>
            envelope(400, 'VALIDATION_ERROR', {
              fields: [
                { field: 'displayName', code: 'REQUIRED' },
                { field: 'partyType', code: 'INVALID_FORMAT' },
                { field: 'legalName', code: 'NOT_ALLOWED_FOR_TYPE' },
              ],
            }),
        ],
      },
      newLoanPath(REALM_A),
    );
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    fireEvent.click(screen.getByRole('button', { name: 'Person anlegen (Kreditgeber)' }));
    fillPia();
    fireEvent.click(within(panel('Kreditgeber')).getByRole('button', { name: 'Person prüfen' }));
    click('Person jetzt anlegen');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Keine Person angelegt: der Server hat die Angaben abgelehnt. Die betroffenen Felder sind markiert.');
    expect(alert.textContent).toContain('legalName: bei dieser Art (Person oder Organisation) nicht vorgesehen');
    expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Vom Server abgelehnt: fehlt. Vom Server abgelehnt: bei dieser Art (Person oder Organisation) nicht vorgesehen.')).toBeTruthy();
    expect(screen.getByLabelText('Art').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Vom Server abgelehnt: ungültig oder nicht vorgesehen.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull();
    expect(screen.getByLabelText<HTMLSelectElement>('Kreditgeber').value).toBe('');
    expect(screen.queryByRole('checkbox', { name: 'Pia Probe' })).toBeNull();
  });

  it.each([
    ['another Realm', { ...PIA, mreRealmId: REALM_B }, 'Antwort eines anderen Bestands'],
    ['another name', { ...PIA, displayName: 'Paul Probe' }, 'Unerwartete Antwort'],
  ])('an answer of %s is refused: nothing is offered or chosen', async (_, answer, title) => {
    financingArea({ [PARTY_POST]: [() => json(201, answer)] }, newLoanPath(REALM_A));
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    fireEvent.click(screen.getByRole('button', { name: 'Person anlegen (Darlehensnehmer)' }));
    fillPia();
    fireEvent.click(within(panel('Darlehensnehmer')).getByRole('button', { name: 'Person prüfen' }));
    click('Person jetzt anlegen');
    expect((await screen.findByRole('alert')).textContent).toContain(title);
    expect(screen.queryByRole('checkbox', { name: /Probe/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Probe/ })).toBeNull();
  });
});
