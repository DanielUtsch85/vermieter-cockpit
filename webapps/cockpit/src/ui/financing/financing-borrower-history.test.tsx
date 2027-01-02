// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { BORROWER_CHANGE, borrowerPeriod, KAI, LOAN, loan, NORA } from '../../financing/fixtures.test-support';
import { loanPath } from '../../routing';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * „Darlehensnehmer mit Datum“ (VC-X-149; ui-guide.md §6.8; `api/financing.md` Amendment of 2027-01-01, question 3, the
 * texts word for word): the history, the overview's label, „Darlehensnehmer wechseln“ with its Rückfrage, `If-Match` and
 * `Idempotency-Key`, „Wechsel aufheben“ only on the latest change with the period's version, and the four refusals.
 * Synthetic data only.
 */

const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const PERIODS = `GET /api/v1/loans/${LOAN}/borrower-changes`;
const CHANGE = `POST /api/v1/loans/${LOAN}/borrower-changes`;
const VOID_CHANGE = `POST /api/v1/loans/${LOAN}/borrower-changes/${BORROWER_CHANGE}/void`;
const debt = () => ({ [`GET /api/v1/loans/${LOAN}/remaining-debt`]: [() => envelope(503, 'SERVICE_UNAVAILABLE')] });
const reads = () => ({
  [LOAN_GET]: [
    () => json(200, loan(), { etag: '"7"' }),
    () => json(200, loan({ version: 2 }), { etag: '"8"' }),
    () => json(200, loan({ version: 2 }), { etag: '"8"' }),
  ],
});

const FIRST = borrowerPeriod();
const LATER = borrowerPeriod({ borrowerPeriodId: BORROWER_CHANGE, validFrom: '2026-07-01', borrowerPartyIds: [KAI], reason: 'Übertragung', version: 3 });

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const history = () => screen.getByRole('region', { name: 'Darlehensnehmer im Zeitverlauf' });
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function overview(routes: Record<string, (() => Response)[]>) {
  const area = financingArea({ ...debt(), ...reads(), ...routes }, loanPath(REALM_A, LOAN));
  await screen.findByRole('region', { name: 'Angaben zum Darlehen' });
  await settle();
  await settle();
  return area;
}

describe('the history and the overview (question 3)', () => {
  it('one view, one read: the overview and the history share one GET of the borrower periods, none per period (#788)', async () => {
    const voided = borrowerPeriod({ borrowerPeriodId: '5ad87b63-89ef-4a01-923c-c4d5e6f70819', validFrom: '2026-09-01', status: 'VOID' });
    const { calls } = await overview({ [PERIODS]: [() => json(200, { items: [FIRST, LATER, voided] })] });
    expect(within(history()).getAllByRole('listitem')).toHaveLength(3);
    expect(callsOf(calls, PERIODS)).toHaveLength(1);
    expect(calls.filter((call) => call.url.includes('/borrower-changes'))).toHaveLength(1);
  });

  it('one line per period „ab {Datum}: {Namen}“, a VOID one „ungültig“; the overview names „Darlehensnehmer (ab {Datum})“', async () => {
    const voided = borrowerPeriod({
      borrowerPeriodId: '5ad87b63-89ef-4a01-923c-c4d5e6f70819',
      validFrom: '2026-09-01',
      status: 'VOID',
      borrowerPartyIds: [NORA, KAI],
    });
    await overview({ [PERIODS]: [() => json(200, { items: [FIRST, LATER, voided] })] });
    const lines = within(history())
      .getAllByRole('listitem')
      .map((li) => li.querySelector('span')?.textContent);
    expect(lines).toEqual(['ab 15.01.2026: Nora Nehmer', 'ab 01.07.2026: Kai Kreditnehmer', 'ab 01.09.2026: Nora Nehmer, Kai Kreditnehmer']);
    expect(within(history()).getByText('ungültig')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Angaben zum Darlehen' }).textContent).toContain('Darlehensnehmer (ab 01.07.2026)');
    // „Wechsel aufheben“ only on the latest VALID change.
    expect(within(history()).getAllByRole('button', { name: 'Wechsel aufheben' })).toHaveLength(1);
  });

  it('only the first period: the label stays „Darlehensnehmer“ and there is nothing to undo', async () => {
    await overview({ [PERIODS]: [() => json(200, { items: [FIRST] })] });
    expect(screen.getByRole('region', { name: 'Angaben zum Darlehen' }).textContent).not.toContain('Darlehensnehmer (ab');
    expect(within(history()).queryByRole('button', { name: 'Wechsel aufheben' })).toBeNull();
  });
});

describe('„Darlehensnehmer wechseln“ (rule 3)', () => {
  it('nothing is sent before „Ja“; the Rückfrage says it word for word; then If-Match of the Loan and an Idempotency-Key', async () => {
    const { calls } = await overview({
      [PERIODS]: [() => json(200, { items: [FIRST] }), () => json(200, { items: [FIRST, LATER] })],
      [CHANGE]: [() => json(201, LATER, { etag: '"3"' })],
    });
    click('Darlehensnehmer wechseln');
    type('Gültig ab', '2026-07-01');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Nora Nehmer' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kai Kreditnehmer' }));
    type('Grund', ' Übertragung ');
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'Darlehensnehmer wechseln' });
    expect(question.textContent).toContain('Ab 01.07.2026 sind die Darlehensnehmer Kai Kreditnehmer; Zinsen ab diesem Tag gehen an sie.');
    expect(writes(calls)).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Ja, Darlehensnehmer wechseln' }));
    await settle();
    await settle();
    const sent = callsOf(calls, CHANGE);
    expect(sent.map((c) => [c.headers.get('if-match'), c.headers.get('idempotency-key'), JSON.parse(c.body ?? 'null') as unknown])).toEqual([
      ['"7"', 'key-1', { validFrom: '2026-07-01', borrowerPartyIds: [KAI], reason: 'Übertragung' }],
    ]);
    expect(callsOf(calls, PERIODS)).toHaveLength(2);
  });

  it('BORROWER_CHANGE_NOT_APPENDED and BORROWERS_UNCHANGED are explained word for word', async () => {
    await overview({
      [PERIODS]: [() => json(200, { items: [FIRST, LATER] })],
      [CHANGE]: [() => envelope(422, 'BORROWER_CHANGE_NOT_APPENDED', { lastValidFrom: '2026-07-01' }), () => envelope(422, 'BORROWERS_UNCHANGED')],
    });
    click('Darlehensnehmer wechseln');
    type('Gültig ab', '2026-05-01');
    type('Grund', 'Übertragung');
    click('Angaben prüfen');
    click('Ja, Darlehensnehmer wechseln');
    await settle();
    expect(
      screen.getByText('Nicht gewechselt. Wechsel werden nur angehängt: „Gültig ab“ muss nach dem Beginn des letzten Wechsels (01.07.2026) liegen.'),
    ).toBeTruthy();
    type('Gültig ab', '2026-08-01');
    click('Angaben prüfen');
    click('Ja, Darlehensnehmer wechseln');
    await settle();
    expect(screen.getByText('Nicht gewechselt. Die Darlehensnehmer sind dieselben wie bisher; es gibt nichts zu wechseln.')).toBeTruthy();
  });
});

describe('„Wechsel aufheben“ (rule 4)', () => {
  it('the period version as If-Match and the reason; the refusals BORROWER_CHANGE_NOT_LAST and FIRST_BORROWER_PERIOD word for word', async () => {
    const { calls } = await overview({
      [PERIODS]: [1, 2, 3, 4].map(() => () => json(200, { items: [FIRST, LATER] })),
      [VOID_CHANGE]: [
        () => envelope(409, 'CONFLICT', { reason: 'BORROWER_CHANGE_NOT_LAST', laterBorrowerPeriodId: '5ad87b63-89ef-4a01-923c-c4d5e6f70819' }),
        () => envelope(409, 'CONFLICT', { reason: 'FIRST_BORROWER_PERIOD' }),
      ],
    });
    within(history()).getByRole('button', { name: 'Wechsel aufheben' }).click();
    await settle();
    type('Grund', 'Falsch erfasst');
    click('Weiter');
    click('Ja, Wechsel aufheben');
    await settle();
    expect(callsOf(calls, VOID_CHANGE).map((c) => [c.headers.get('if-match'), JSON.parse(c.body ?? 'null') as unknown])).toEqual([
      ['"3"', { reason: 'Falsch erfasst' }],
    ]);
    expect(screen.getByText('Nicht aufgehoben. Es gibt einen späteren Wechsel; nur der letzte lässt sich aufheben.')).toBeTruthy();
    click('Weiter');
    click('Ja, Wechsel aufheben');
    await settle();
    expect(
      screen.getByText(
        'Nicht aufgehoben. Die Darlehensnehmer ab Vertragsbeginn lassen sich nicht aufheben; falsch erfasste Namen über „Korrigieren“ berichtigen.',
      ),
    ).toBeTruthy();
  });

  it('a Loan not ACTIVE offers neither „Darlehensnehmer wechseln“ nor „Wechsel aufheben“', async () => {
    await overview({
      [LOAN_GET]: [() => json(200, loan({ status: 'VOID', voidReason: 'Doppelt' }), { etag: '"7"' })],
      [PERIODS]: [() => json(200, { items: [FIRST, LATER] })],
    });
    expect(within(history()).queryByRole('button')).toBeNull();
  });
});
