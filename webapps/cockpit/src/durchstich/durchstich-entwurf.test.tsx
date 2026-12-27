// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PROPERTY, REALM_A } from '../transactions/fixtures.test-support';
import { EMAIL } from './fake-backend.test-support';
import { click, control, go, openApp, requests, settle, splitRent, type, useDurchstich } from './walk.test-support';

/**
 * Issue #621 (B6, VC-X-140): an open draft is lost without a warning. Reproduced on `main` against the whole App with a
 * real Session and the stateful fake backend, as `durchstich-sitzung.test.tsx` does. Each `it` shows what the cockpit
 * does today; each `it.fails` is the outcome the spec proposes (open questions of the spec PR) and fails today. The
 * texts of the Rückfrage („Entwurf verwerfen?“, „Verwerfen“, „Weiter bearbeiten“) are the spec's proposal.
 */

const backend = useDurchstich();
const here = () => `${window.location.pathname}${window.location.search}`;
const EXPIRED = 'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.';
const menuLink = (name: string) => within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('link', { name });

function signInAgain() {
  type(screen.getByLabelText('E-Mail-Adresse'), EMAIL);
  type(screen.getByLabelText('Passwort'), 'synthetisch');
  click('Anmelden');
}

async function openDraft() {
  const t = backend().seedRent('IMPORTED');
  const url = `/cockpit/r/${REALM_A}/buchungen/${t.id}`;
  await openApp(backend(), url);
  await splitRent(PROPERTY, false);
  expect(control('split-1-amount').value).toBe('150,00');
  return url;
}

describe('#621: a click in the menu with an open draft', () => {
  it('today: the page changes at once, without a Rückfrage, and the draft is gone on the way back', async () => {
    const url = await openDraft();
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    expect(here()).not.toBe(url);
    expect(screen.queryByRole('dialog')).toBeNull();
    await go(url);
    await waitFor(() => control('split-0-amount'));
    expect(control('split-0-amount').value).toBe('850,00');
    expect(document.getElementById('split-1-amount')).toBeNull();
  });

  it.fails('proposed: a Rückfrage first; „Weiter bearbeiten“ keeps the page and the draft', async () => {
    const url = await openDraft();
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    const ask = screen.getByRole('dialog', { name: 'Entwurf verwerfen?' });
    expect(here()).toBe(url);
    fireEvent.click(within(ask).getByRole('button', { name: 'Weiter bearbeiten' }));
    await settle();
    expect(here()).toBe(url);
    expect(control('split-1-amount').value).toBe('150,00');
  });
});

describe('#621: the session ends while a draft is open', () => {
  it('today: the sign-in replaces the page; after it the same URL opens with an empty form', async () => {
    const url = await openDraft();
    backend().expireSession();
    click('Aufteilung speichern');
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    expect(document.getElementById('split-1-amount')).toBeNull();
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    await waitFor(() => control('split-0-amount'));
    expect(here()).toBe(url);
    expect(control('split-0-amount').value).toBe('850,00');
    expect(document.getElementById('split-1-amount')).toBeNull();
    // Nothing was saved: the refused save is the only one.
    expect(requests(backend(), 'PUT', /\/splits$/)).toHaveLength(1);
  });

  it.fails('proposed: the sign-in lies over the page; after it with the same account the draft is still there, nothing sent by itself', async () => {
    const url = await openDraft();
    backend().expireSession();
    click('Aufteilung speichern');
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    await waitFor(() => control('split-0-amount'));
    expect(here()).toBe(url);
    expect(control('split-0-amount').value).toBe('700,00');
    expect(control('split-1-amount').value).toBe('150,00');
    expect(requests(backend(), 'PUT', /\/splits$/)).toHaveLength(1);
  });
});
