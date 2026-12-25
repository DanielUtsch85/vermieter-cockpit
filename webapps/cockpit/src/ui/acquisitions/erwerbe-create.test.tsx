// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { draft } from '../../erwerbe/fixtures.test-support';
import { INACTIVE, KAI, NORA, person } from '../../financing/fixtures.test-support';
import { PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { erwerbeArea } from './acquisitions.test-support';

/**
 * „Erwerb anlegen“ (VC-X-128 rule 3; test 2): only `ACTIVE` buyers choosable, the field refusals at their fields
 * (`BUYER_IS_SELLER`, `DUPLICATE`, `BEFORE_CONTRACT_DATE`, `PARTY_INACTIVE`), nothing sent before „Ja“, the
 * `Idempotency-Key` reused on „Erneut senden“, „Person anlegen“ beside the buyers. Synthetic data only.
 */

const CREATE = 'POST /api/v1/acquisitions';
const path = `/cockpit/r/${REALM_A}/erwerbe/neu`;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sent = (calls: Call[]) => callsOf(calls, CREATE).map((c) => ({ key: c.headers.get('idempotency-key'), body: JSON.parse(c.body ?? 'null') as unknown }));
const group = (name: string | RegExp) => screen.getByRole('group', { name });

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function open(routes: Record<string, (() => Response)[]> = {}) {
  const area = erwerbeArea(routes, path);
  await screen.findByRole('form', { name: 'Erwerb anlegen' });
  await settle();
  return area;
}

function fill() {
  type('Objekt', PROPERTY);
  type('Kaufpreis (EUR)', '250000,00');
  type('Erworbener Anteil', '1/2');
  type('Vertrag vom', '2026-03-01');
  type(/Übergang von Besitz, Nutzen und Lasten/, '2026-04-01');
  fireEvent.click(within(group('Käufer')).getByLabelText('Nora Nehmer'));
  fireEvent.click(within(group(/Verkäufer/)).getByLabelText('Kai Kreditnehmer'));
  type(/Quellen/, 'Kaufvertrag (synthetisch)');
}

const BODY = {
  propertyReferenceId: PROPERTY,
  purchasePrice: { amount: '250000.00', currency: 'EUR' },
  acquiredShare: '1/2',
  contractDate: '2026-03-01',
  economicTransferDate: '2026-04-01',
  buyerPartyIds: [NORA],
  sellerPartyIds: [KAI],
  sourceReferences: ['Kaufvertrag (synthetisch)'],
};

describe('„Erwerb anlegen“ (rule 3, test 2)', () => {
  it('the form text, „1/1“ by default, the hint of the transfer; only ACTIVE buyers, sellers of any status', async () => {
    await open();
    expect(
      screen.getByText('Kaufpreis, Anteil, Daten und Beteiligte sind nach dem Anlegen fest. Ein falscher Entwurf wird storniert und neu angelegt.'),
    ).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Erworbener Anteil').value).toBe('1/1');
    expect(screen.getByText('Ohne dieses Datum lässt sich der Erwerb nicht bestätigen.')).toBeTruthy();
    const buyers = within(group('Käufer'))
      .getAllByRole('checkbox')
      .map((c) => c.id.split('-').slice(2).join('-'));
    expect(buyers).not.toContain(INACTIVE);
    expect(buyers).toContain(NORA);
    expect(within(group(/Verkäufer/)).getByLabelText('Ina Inaktiv (nicht aktiv)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Löschen/ })).toBeNull();
  });

  it('nothing is sent before „Ja“; the Rückfrage names what is stored; the body as typed (share „1/2“ unreduced) with a key', async () => {
    const { calls } = await open({
      [CREATE]: [() => json(201, draft({ acquiredShare: '1/2' }), { etag: '"1"' })],
      [`GET /api/v1/acquisitions/${draft().acquisitionId}`]: [() => json(200, draft())],
    });
    fill();
    click('Angaben prüfen');
    const ask = screen.getByRole('dialog', { name: 'Erwerb jetzt anlegen?' });
    expect(ask.textContent).toContain('Käufer: Nora Nehmer');
    expect(ask.textContent).toContain('Verkäufer: Kai Kreditnehmer');
    expect(ask.textContent).toContain('Übergang: 01.04.2026');
    expect(callsOf(calls, CREATE)).toHaveLength(0);
    click('Abbrechen');
    expect(callsOf(calls, CREATE)).toHaveLength(0);
    click('Angaben prüfen');
    click('Ja, Erwerb anlegen');
    await settle();
    expect(sent(calls)).toEqual([{ key: 'key-1', body: BODY }]);
    expect(window.location.pathname).toBe(`/cockpit/r/${REALM_A}/erwerbe/${draft().acquisitionId}`);
  });

  it('the form checks what it can: no buyer, a buyer as seller, a price of 0, a transfer before the contract', async () => {
    const { calls } = await open();
    type('Kaufpreis (EUR)', '0');
    type('Vertrag vom', '2026-03-01');
    type(/Übergang von Besitz/, '2026-02-01');
    fireEvent.click(within(group(/Verkäufer/)).getByLabelText('Kai Kreditnehmer'));
    click('Angaben prüfen');
    expect(screen.getByText('Bitte ein Objekt wählen.')).toBeTruthy();
    expect(screen.getByText('Bitte einen Betrag über 0 angeben, z. B. 250000,00.')).toBeTruthy();
    expect(screen.getByText('Der Übergang liegt vor dem Vertrag.')).toBeTruthy();
    expect(screen.getByText('Mindestens ein Käufer.')).toBeTruthy();
    fireEvent.click(within(group('Käufer')).getByLabelText('Kai Kreditnehmer'));
    click('Angaben prüfen');
    expect(screen.getByText('Eine Person ist nicht Käufer und Verkäufer zugleich.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(callsOf(calls, CREATE)).toHaveLength(0);
  });

  it('each field refusal of the server at its field: BUYER_IS_SELLER, DUPLICATE, BEFORE_CONTRACT_DATE; PARTY_INACTIVE at „Käufer“', async () => {
    await open({
      [CREATE]: [
        () =>
          envelope(400, 'VALIDATION_FAILED', {
            fields: [
              { field: 'sellerPartyIds.0', code: 'BUYER_IS_SELLER' },
              { field: 'buyerPartyIds.1', code: 'DUPLICATE' },
              { field: 'economicTransferDate', code: 'BEFORE_CONTRACT_DATE' },
            ],
          }),
        () => envelope(422, 'PARTY_INACTIVE', { partyId: NORA }),
      ],
    });
    fill();
    click('Angaben prüfen');
    click('Ja, Erwerb anlegen');
    await screen.findByText(/Vom Server abgelehnt: diese Person ist schon Käufer/);
    expect(within(group(/Verkäufer/)).getByText(/Vom Server abgelehnt: diese Person ist schon Käufer und kann nicht zugleich Verkäufer sein\./)).toBeTruthy();
    expect(within(group('Käufer')).getByText('Vom Server abgelehnt: doppelt angegeben.')).toBeTruthy();
    const transfer = screen.getByLabelText(/Übergang von Besitz/);
    expect(document.getElementById(`${transfer.id}-fehler`)?.textContent).toBe('Vom Server abgelehnt: liegt vor dem Vertrag.');
    click('Angaben prüfen');
    click('Ja, Erwerb anlegen');
    expect(await within(group('Käufer')).findByText('Ein gewählter Käufer ist nicht aktiv; nur aktive Personen sind als Käufer wählbar.')).toBeTruthy();
  });

  it('„Erneut senden“ after a lost answer sends the same body with the same key; a changed input is a new intent', async () => {
    const { calls } = await open({
      [CREATE]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => envelope(503, 'SERVICE_UNAVAILABLE'), () => envelope(503, 'SERVICE_UNAVAILABLE')],
    });
    fill();
    click('Angaben prüfen');
    click('Ja, Erwerb anlegen');
    fireEvent.click(await screen.findByRole('button', { name: 'Erneut senden' }));
    await settle();
    type(/Notizen/, 'Neu');
    click('Angaben prüfen');
    click('Ja, Erwerb anlegen');
    await settle();
    expect(sent(calls).map((s) => s.key)).toEqual(['key-1', 'key-1', 'key-2']);
    expect(sent(calls)[0]?.body).toEqual(sent(calls)[1]?.body);
  });

  it('„Person anlegen“ beside the buyers creates a Party and ticks it as buyer', async () => {
    const created = person({ partyId: 'f0e1d2c3-b4a5-4697-8879-6a5b4c3d2e1f', displayName: 'Paul Probe' });
    const { calls } = await open({ 'POST /api/v1/parties': [() => json(201, created)] });
    click('Person anlegen (Käufer)');
    type('Art', 'PERSON');
    type('Name', 'Paul Probe');
    click('Person prüfen');
    click('Person jetzt anlegen');
    await settle();
    expect(callsOf(calls, 'POST /api/v1/parties')).toHaveLength(1);
    expect(within(group('Käufer')).getByLabelText<HTMLInputElement>('Paul Probe').checked).toBe(true);
  });
});
