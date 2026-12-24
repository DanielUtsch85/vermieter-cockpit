// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import type { SecurityDepositDto } from '../../api/security-deposits';
import { CASH_TX, deposit, DEPOSIT, HOLDING, TENANT_A } from '../../deposits/fixtures.test-support';
import { depositPath, tenantPath, transactionPath } from '../../routing';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { depositsArea } from './deposits.test-support';

/**
 * One deposit and its commands (VC-X-125 rules 3 and 5, edge cases 3 and 4; tests 2, 4 and 5; mutations 1, 3, 4, 5, 8).
 * Synthetic data only.
 */

const GET = `GET /api/v1/security-deposits/${DEPOSIT}`;
const cmd = (tail: string) => `POST /api/v1/security-deposits/${DEPOSIT}/${tail}`;
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({ ifMatch: call.headers.get('if-match'), body: JSON.parse(call.body ?? 'null') as unknown }));
const searchOf = (call: Call | undefined) => new URL(call?.url ?? '', 'https://cockpit.internal').search;

const HELD = deposit({
  state: 'RECEIVED',
  holdingFinancialAccountId: HOLDING,
  received: eur('1500.00'),
  held: eur('1500.00'),
  outstanding: eur('0.00'),
  version: 7,
  cash: [{ transactionId: CASH_TX, bookingDate: '2026-02-03', financialAccountId: HOLDING, kind: 'RECEIPT', amount: eur('1500.00') }],
});

/** The deposit as read with its ETag, then as read again after a command. */
const reads = (first = HELD, again = first) => ({
  [GET]: [() => json(200, first, { etag: '"7"' }), () => json(200, again, { etag: '"8"' }), () => json(200, again, { etag: '"8"' })],
});

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function detail(routes: Record<string, (() => Response)[]>) {
  const area = depositsArea({ ...reads(), ...routes }, depositPath(REALM_A, DEPOSIT));
  await screen.findByRole('region', { name: 'Beträge' });
  await settle();
  return area;
}

const region = (name: string) => screen.getByRole('region', { name });
const actions = () => region('Kaution ändern');

describe('the detail (rule 3, test 2)', () => {
  it('every amount with its source; the payments linked to their bookings; the account by name', async () => {
    const { calls } = await detail({});
    expect(searchOf(callsOf(calls, GET)[0])).toBe('');
    const amounts = plain(region('Beträge').textContent);
    expect(amounts).toContain('Erwartet1.500,00 € laut Anlage');
    expect(amounts).toContain('Erhalten1.500,00 € aus bestätigten Buchungen');
    expect(amounts).toContain('Zinsen gutgeschrieben0,00 € aus bestätigten Buchungen');
    expect(amounts).toContain('Noch offen0,00 €');
    expect(amounts).toContain('KautionskontoKautionskonto Testbank');
    const payments = region('Zahlungen');
    expect(plain(payments.textContent)).toContain('03.02.2026EingangKautionskonto Testbank1.500,00 €');
    expect(within(payments).getByRole('link', { name: 'Buchung öffnen' }).getAttribute('href')).toBe(transactionPath(REALM_A, CASH_TX));
    expect(screen.getByRole('link', { name: 'Zum Mieter' }).getAttribute('href')).toBe(tenantPath(REALM_A, TENANT_A));
    expect(screen.getByRole('heading', { name: 'Kaution von Anna Testmieterin' })).toBeTruthy();
  });

  it('a negative Gehalten is shown as it is with its flag (edge case 3, mutation 3); every flag with its details and links (mutation 8)', async () => {
    const first = deposit({
      held: eur('-20.00'),
      expectedAmountSource: 'MRE_GUARANTY',
      flags: [
        { code: 'RETURNED_EXCEEDS_HELD', details: { excess: eur('20.00') } },
        { code: 'RECEIVED_OUTSIDE_HOLDING_ACCOUNT', details: { transactionIds: [CASH_TX] } },
        { code: 'SOMETHING_NEW', details: {} } as unknown as SecurityDepositDto['flags'][number],
      ],
    });
    depositsArea(reads(first), depositPath(REALM_A, DEPOSIT));
    await screen.findByRole('region', { name: 'Beträge' });
    expect(plain(region('Beträge').textContent)).toContain('Gehalten-20,00 € aus bestätigten Buchungen');
    expect(plain(region('Beträge').textContent)).toContain('laut MRE');
    const flags = within(region('Hinweise')).getByRole('list', { name: 'Hinweise zur Kaution' });
    const items = within(flags)
      .getAllByRole('listitem')
      .filter((li) => li.parentElement === flags);
    expect(items.map((li) => plain(li.textContent))).toEqual([
      'Mehr zurückgezahlt als gehalten: 20,00 € zu viel.',
      `Eingang auf einem anderen Konto als dem Kautionskonto, in einer Buchung. Das ist erlaubt; bitte prüfen.Buchung ${CASH_TX.slice(0, 8)}`,
      'Hinweis SOMETHING_NEW',
    ]);
    expect(
      within(flags)
        .getByRole('link', { name: `Buchung ${CASH_TX.slice(0, 8)}` })
        .getAttribute('href'),
    ).toBe(transactionPath(REALM_A, CASH_TX));
  });

  it('„Mit MRE vergleichen“ reads checkMre=true only on request (mutation 4); MRE_UNAVAILABLE its text', async () => {
    const compared = deposit({ ...HELD, mre: { guaranty: eur('1400.00'), guarantyPayback: null } });
    const { calls } = await detail({
      [GET]: [
        () => json(200, HELD, { etag: '"7"' }),
        () => json(200, compared),
        () => json(200, deposit({ ...HELD, mre: null, flags: [{ code: 'MRE_UNAVAILABLE', details: {} }] })),
      ],
    });
    expect(callsOf(calls, GET).map(searchOf)).toEqual(['']);
    click('Mit MRE vergleichen');
    await settle();
    await settle();
    expect(callsOf(calls, GET).map(searchOf)).toEqual(['', '?checkMre=true']);
    const mre = region('Vergleich mit MRE');
    expect(plain(mre.textContent)).toContain('Kaution laut MRE1.400,00 € · in DE erwartet 1.500,00 €');
    expect(plain(mre.textContent)).toContain('Rückzahlung laut MREKeine Angabe · in DE zurückgezahlt 0,00 €');
    expect(mre.textContent).toContain('Ein Vergleich, kein Zahlungsnachweis.');
    click('Erneut vergleichen');
    await settle();
    await settle();
    expect(callsOf(calls, GET).map(searchOf)).toEqual(['', '?checkMre=true', '?checkMre=true']);
    expect(region('Vergleich mit MRE').textContent).toContain('MRE ist gerade nicht erreichbar.');
  });

  it('a closed deposit shows its Abschluss; a VOID deposit has no actions; 404 its text', async () => {
    const closed = deposit({
      status: 'CLOSED',
      state: 'CLOSED',
      closing: { closingDate: '2026-12-31', reason: 'RETAINED', closingNote: 'Schaden', heldAtClosing: eur('300.00'), retainedAmount: eur('300.00') },
      flags: [{ code: 'HELD_CHANGED_AFTER_CLOSING', details: { heldAtClosing: eur('300.00'), held: eur('250.00') } }],
    });
    depositsArea(reads(closed), depositPath(REALM_A, DEPOSIT));
    const closing = await screen.findByRole('region', { name: 'Abschluss' });
    expect(plain(closing.textContent)).toBe(
      'AbschlussAbschlusstag31.12.2026GrundEinbehaltenBemerkungSchadenGehalten beim Abschluss300,00 €Einbehalten300,00 €',
    );
    expect(plain(region('Hinweise').textContent)).toContain('beim Abschluss 300,00 €, jetzt 250,00 €');
    expect(within(actions()).getByRole('button', { name: 'Wiedereröffnen' })).toBeTruthy();
    expect(within(actions()).queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
    expect(within(actions()).queryByRole('button', { name: 'Kaution abschließen' })).toBeNull();
    cleanup();
    depositsArea(reads(deposit({ status: 'VOID', voidReason: 'Doppelt' })), depositPath(REALM_A, DEPOSIT));
    await screen.findByRole('region', { name: 'Beträge' });
    expect(screen.queryByRole('region', { name: 'Kaution ändern' })).toBeNull();
    expect(screen.getByText(/Ungültig gesetzt, Grund: Doppelt/)).toBeTruthy();
    cleanup();
    depositsArea({ [GET]: [() => envelope(404, 'NOT_FOUND', { securityDepositId: DEPOSIT })] }, depositPath(REALM_A, DEPOSIT));
    expect(await screen.findByText('Diese Kaution gibt es in diesem Bestand nicht.')).toBeTruthy();
  });
});

describe('„Korrigieren“ (rule 5, test 5)', () => {
  it('only changed fields, with the ETag; the Rückfrage shows vorher → nachher; nothing before „Ja“', async () => {
    const { calls } = await detail({ ...reads(HELD, deposit({ ...HELD, version: 8 })), [cmd('amend')]: [() => json(200, deposit({ ...HELD, version: 8 }))] });
    within(actions()).getByRole('button', { name: 'Korrigieren' }).click();
    await settle();
    click('Angaben prüfen');
    expect(screen.getByRole('status').textContent).toBe('Nichts geändert.');
    fireEvent.change(screen.getByLabelText('Erwartet'), { target: { value: '1.600,00' } });
    fireEvent.click(screen.getByLabelText('Verzinst'));
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'Kaution jetzt korrigieren?' });
    expect(plain(question.textContent)).toContain('Erwartet: 1.500,00 € → 1.600,00 €');
    expect(question.textContent).toContain('Verzinst: ja → nein');
    expect(writes(calls)).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Ja, korrigieren' }));
    await settle();
    await settle();
    expect(sent(calls, cmd('amend'))).toEqual([{ ifMatch: '"7"', body: { expectedAmount: { amount: '1600.00', currency: 'EUR' }, interestBearing: false } }]);
    expect(callsOf(calls, GET)).toHaveLength(2);
  });

  it('a CLOSED deposit offers the notes only; the Tenant is never editable', async () => {
    await detail(reads(deposit({ status: 'CLOSED', state: 'CLOSED', closing: null })));
    within(actions()).getByRole('button', { name: 'Korrigieren' }).click();
    await settle();
    expect(screen.queryByLabelText('Erwartet')).toBeNull();
    expect(screen.queryByLabelText('Verzinst')).toBeNull();
    expect(screen.getByLabelText('Notizen (optional)')).toBeTruthy();
    expect(screen.getByText('Nicht änderbar: Kaution ungültig setzen und neu anlegen.')).toBeTruthy();
  });

  it('the same state again is „Bereits so erfasst.“; 412 keeps the draft with „Aktuellen Stand laden“', async () => {
    await detail({ [cmd('amend')]: [() => json(200, HELD), () => envelope(412, 'VERSION_CONFLICT')] });
    within(actions()).getByRole('button', { name: 'Korrigieren' }).click();
    await settle();
    fireEvent.change(screen.getByLabelText('Notizen (optional)'), { target: { value: 'Neu' } });
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(screen.getByText('Bereits so erfasst.')).toBeTruthy();
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(screen.getByRole('button', { name: 'Aktuellen Stand laden' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Notizen (optional)').value).toBe('Neu');
  });
});

describe('„Kaution abschließen“, „Wiedereröffnen“ and „Ungültig setzen“ (rule 5, test 4)', () => {
  it('the close: Gehalten shown; the note required for „Einbehalten“; the body with the ETag; DEPOSIT_STILL_HELD', async () => {
    const { calls } = await detail({ [cmd('close')]: [() => envelope(409, 'CONFLICT', { reason: 'DEPOSIT_STILL_HELD', held: eur('1500.00') })] });
    within(actions()).getByRole('button', { name: 'Kaution abschließen' }).click();
    await settle();
    expect(plain(screen.getByText(/Gehalten jetzt/).textContent)).toBe('Gehalten jetzt: 1.500,00 €');
    fireEvent.change(screen.getByLabelText('Abschlusstag'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByLabelText('Einbehalten'));
    click('Angaben prüfen');
    expect(screen.getByText('Bei „Einbehalten“ und „Sonstiges“ ist die Bemerkung Pflicht.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Zurückgezahlt'));
    click('Angaben prüfen');
    expect(writes(calls)).toEqual([]);
    click('Ja, abschließen');
    await settle();
    expect(sent(calls, cmd('close'))).toEqual([{ ifMatch: '"7"', body: { closingDate: '2026-12-31', reason: 'RETURNED' } }]);
    expect(plain(screen.getByRole('alert').textContent)).toContain('Gehalten: 1.500,00 €. Zurückgezahlt geht erst, wenn nichts mehr gehalten wird.');
  });

  it('UNCONFIRMED_CASH and CASH_AFTER_CLOSING_DATE link their bookings', async () => {
    await detail({
      [cmd('close')]: [
        () => envelope(409, 'CONFLICT', { reason: 'UNCONFIRMED_CASH', transactionIds: [CASH_TX] }),
        () => envelope(409, 'CONFLICT', { reason: 'CASH_AFTER_CLOSING_DATE', transactionIds: [CASH_TX] }),
      ],
    });
    within(actions()).getByRole('button', { name: 'Kaution abschließen' }).click();
    await settle();
    fireEvent.change(screen.getByLabelText('Abschlusstag'), { target: { value: '2026-01-31' } });
    fireEvent.click(screen.getByLabelText('Zurückgezahlt'));
    for (const text of ['Zuerst diese Buchungen bestätigen oder die Zuordnung aufheben.', 'Nach dem Abschlusstag gibt es noch Zahlungen zur Kaution']) {
      click('Angaben prüfen');
      click('Ja, abschließen');
      await settle();
      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain(text);
      expect(
        within(alert)
          .getByRole('link', { name: `Buchung ${CASH_TX.slice(0, 8)}` })
          .getAttribute('href'),
      ).toBe(transactionPath(REALM_A, CASH_TX));
    }
  });

  it('the reopen: its Rückfrage, an empty body with the ETag', async () => {
    const closed = deposit({ status: 'CLOSED', state: 'CLOSED', version: 7 });
    const { calls } = await detail({ ...reads(closed, deposit({ version: 8 })), [cmd('reopen')]: [() => json(200, deposit({ version: 8 }))] });
    within(actions()).getByRole('button', { name: 'Wiedereröffnen' }).click();
    await settle();
    expect(screen.getByText('Der Abschluss wird aufgehoben; Abschlusstag, Grund und Bemerkung bleiben in der Historie.')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    click('Ja, wiedereröffnen');
    await settle();
    expect(sent(calls, cmd('reopen'))).toEqual([{ ifMatch: '"7"', body: {} }]);
  });

  it('the void: the reason required (mutation 5), its warning, the reason with the ETag; DEPOSIT_HAS_SPLITS links', async () => {
    const { calls } = await detail({ [cmd('void')]: [() => envelope(409, 'CONFLICT', { reason: 'DEPOSIT_HAS_SPLITS', transactionIds: [CASH_TX] })] });
    within(actions()).getByRole('button', { name: 'Ungültig setzen' }).click();
    await settle();
    expect(screen.getByText('Eine ungültige Kaution zählt nirgends mehr. Es lässt sich nicht zurücknehmen.')).toBeTruthy();
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: 'Doppelt angelegt' } });
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    expect(sent(calls, cmd('void'))).toEqual([{ ifMatch: '"7"', body: { reason: 'Doppelt angelegt' } }]);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Die Kaution ist in einer Buchung zugeordnet.');
    expect(within(alert).getByRole('link', { name: `Buchung ${CASH_TX.slice(0, 8)}` })).toBeTruthy();
  });
});
