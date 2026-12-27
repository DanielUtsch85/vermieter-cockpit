// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { envelope } from '../api/fetch.test-support';
import { loanPath } from '../routing';
import { REALM_A } from '../transactions/fixtures.test-support';
import { BANK_NAME } from './fake-financing.test-support';
import { EMAIL } from './fake-backend.test-support';
import { act, click, control, openApp, requests, settle, type, useDurchstich } from './walk.test-support';

/**
 * Issue #621 (B6, VC-X-140, mre-integration.md §47.3), the review of #652 (K6, K7): against the whole App with a real
 * Session and the stateful fake backend. Rule 6: a draft keeps the version it started from, so a change made elsewhere
 * while the session was expired is a `412`, never overwritten. Edge case 8: a `403` of the access check after the
 * sign-in keeps the drafts, hidden, until the check succeeds again.
 */

const backend = useDurchstich();
const EXPIRED = 'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.';
const TITLE = `Darlehen bei ${BANK_NAME}`;

function signInAgain() {
  type(screen.getByLabelText('E-Mail-Adresse'), EMAIL);
  type(screen.getByLabelText('Passwort'), 'synthetisch');
  click('Anmelden');
}

/** The Loan's overview with a draft in „Korrigieren“: a new Vertragsnummer, nothing else touched. */
async function openAmendDraft() {
  const loan = backend().financing.seedLoan();
  const opened = await openApp(backend(), loanPath(REALM_A, loan.id));
  await screen.findByRole('heading', { level: 1, name: TITLE });
  click('Korrigieren');
  type(control('korrektur-vertragsnummer'), 'DARL-2');
  return { loan, ...opened };
}

/** The session ends; a read (as any read of the page would) shows the sign-in over the hidden page. */
async function expire(queryClient: Awaited<ReturnType<typeof openApp>>['queryClient']) {
  backend().expireSession();
  await act(async () => {
    void queryClient.invalidateQueries();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(await screen.findByText(EXPIRED)).toBeTruthy();
}

describe('rule 6: a draft keeps the version it started from (K6)', () => {
  it('„Darlehen ändern“: changed elsewhere while expired, the same account signs in; „Ja, korrigieren“ sends the start version and gets 412', async () => {
    const { loan, queryClient } = await openAmendDraft();
    await expire(queryClient);
    // Another session moves the Loan's maturity meanwhile (version 1 → 2).
    loan.maturityDate = '2040-06-30';
    loan.version = 2;
    signInAgain();
    await screen.findByRole('heading', { level: 1, name: TITLE });
    await settle();
    expect(control('korrektur-vertragsnummer').value).toBe('DARL-2');
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'Darlehen jetzt korrigieren?' });
    // Compared with the Loan the draft started from: only the field the user changed.
    expect(
      within(question)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Vertragsnummer: DARL-1 → DARL-2']);
    click('Ja, korrigieren');
    await settle();
    const amends = requests(backend(), 'POST', /\/amend$/);
    expect(amends.map((s) => s.headers.get('if-match'))).toEqual(['"1"']);
    expect(screen.getByText('Das wurde seit dem Laden geändert. Es wurde nichts gesendet.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aktuellen Stand laden' })).toBeTruthy();
    expect(control('korrektur-vertragsnummer').value).toBe('DARL-2');
    // The other session's change stands.
    expect(loan).toMatchObject({ maturityDate: '2040-06-30', contractNumber: 'DARL-1', version: 2 });
    // „Aktuellen Stand laden“: the next save is against the version read now.
    click('Aktuellen Stand laden');
    await settle();
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(requests(backend(), 'POST', /\/amend$/).map((s) => s.headers.get('if-match'))).toEqual(['"1"', '"2"']);
  });

  it('counter-check: without a change elsewhere the same draft is saved with its version after the sign-in', async () => {
    const { loan, queryClient } = await openAmendDraft();
    await expire(queryClient);
    signInAgain();
    await screen.findByRole('heading', { level: 1, name: TITLE });
    await settle();
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(requests(backend(), 'POST', /\/amend$/).map((s) => s.headers.get('if-match'))).toEqual(['"1"']);
    expect(loan).toMatchObject({ contractNumber: 'DARL-2', maturityDate: '2036-12-31', version: 2 });
  });
});

describe('edge case 8: a 403 of the access check after the sign-in keeps the drafts (K7)', () => {
  it('„Kein Zugriff“ with the page hidden, inert and aria-hidden; a later successful check shows the page with the draft', async () => {
    const { queryClient } = await openAmendDraft();
    await expire(queryClient);
    backend().fault('GET /api/v1/health', { answer: () => envelope(403, 'FORBIDDEN') });
    signInAgain();
    expect(await screen.findByText('Kein Zugriff')).toBeTruthy();
    await settle();
    const field = document.getElementById('korrektur-vertragsnummer');
    expect(field).not.toBeNull();
    const page = field?.closest('[hidden]');
    expect(page).not.toBeNull();
    expect(page?.hasAttribute('inert')).toBe(true);
    expect(page?.getAttribute('aria-hidden')).toBe('true');
    // Nothing of the Loan is named outside the hidden part: the title is the area's.
    expect(screen.queryByRole('heading', { level: 1, name: TITLE })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Angaben prüfen' })).toBeNull();
    // The access check succeeds again (e.g. the role is back): the page with the draft.
    await act(async () => {
      void queryClient.invalidateQueries({ queryKey: ['realm', REALM_A] });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    await waitFor(() => expect(document.getElementById('korrektur-vertragsnummer')?.closest('[hidden]')).toBeNull());
    expect(control('korrektur-vertragsnummer').value).toBe('DARL-2');
    expect(screen.queryByText('Kein Zugriff')).toBeNull();
  });
});
