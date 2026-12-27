// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { envelope } from '../api/fetch.test-support';
import { pageLoad } from '../navigation';
import { BASE_PATH } from '../routing';
import { PROPERTY, REALM_A } from '../transactions/fixtures.test-support';
import { beforeUnloadRegistered } from '../ui/forms/draft-guard';
import { EMAIL } from './fake-backend.test-support';
import { act, click, control, discardDraft, go, openApp, requests, settle, splitRent, type, useDurchstich } from './walk.test-support';

/**
 * Issue #621 (B6, VC-X-140, mre-integration.md §47.3): an open draft across a page change and an expired session,
 * against the whole App with a real Session and the stateful fake backend, as `durchstich-sitzung.test.tsx` does. The
 * texts of the Rückfrage are the owner's decision of 2026-12-27 (question 2).
 */

const backend = useDurchstich();
const here = () => `${window.location.pathname}${window.location.search}`;
const EXPIRED = 'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.';
const QUESTION = 'Entwurf verwerfen?';
const menuLink = (name: string) => within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('link', { name });
const question = () => screen.getByRole('dialog', { name: QUESTION });
const keepEditing = () => fireEvent.click(within(question()).getByRole('button', { name: 'Weiter bearbeiten' }));
/** The page under the sign-in: its container is `hidden` (rule 5); undefined when nothing of the page is mounted. */
const hiddenPage = () => document.getElementById('split-0-amount')?.closest('[hidden]') ?? undefined;

function signInAgain() {
  type(screen.getByLabelText('E-Mail-Adresse'), EMAIL);
  type(screen.getByLabelText('Passwort'), 'synthetisch');
  click('Anmelden');
}

/** The booking's page with a split draft (700,00 Kaltmiete, 150,00 Nebenkosten); `from`: a page before it in the history. */
async function openDraft(from?: string) {
  const t = backend().seedRent('IMPORTED');
  const url = `/cockpit/r/${REALM_A}/buchungen/${t.id}`;
  const opened = await openApp(backend(), from ?? url);
  if (from !== undefined) await go(url);
  await splitRent(PROPERTY, false);
  expect(control('split-1-amount').value).toBe('150,00');
  return { t, url, ...opened };
}

const expectFreshForm = async () => {
  await waitFor(() => control('split-0-amount'));
  expect(control('split-0-amount').value).toBe('850,00');
  expect(document.getElementById('split-1-amount')).toBeNull();
};

describe('rule 2: one Rückfrage for every page change inside the cockpit', () => {
  it('the menu with an open draft: the Rückfrage with its texts, the URL unchanged; „Weiter bearbeiten“ keeps the page and the draft', async () => {
    const { url } = await openDraft();
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    const ask = question();
    expect(ask.getAttribute('aria-modal')).toBe('true');
    expect(ask.textContent).toContain('Auf dieser Seite sind Eingaben nicht gespeichert. Sie gehen verloren, wenn Sie die Seite verlassen.');
    expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Weiter bearbeiten' }));
    expect(here()).toBe(url);
    keepEditing();
    await settle();
    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
    expect(here()).toBe(url);
    expect(control('split-1-amount').value).toBe('150,00');
  });

  it('the menu, then „Verwerfen“: the page changes, and the draft is gone on the way back', async () => {
    const { url } = await openDraft();
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await discardDraft();
    await settle();
    expect(here()).toBe(`/cockpit/r/${REALM_A}/mieten`);
    await go(url);
    await expectFreshForm();
  });

  it('a link of the breadcrumbs asks the same Rückfrage', async () => {
    const { url } = await openDraft();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Brotkrumen' })).getByRole('link', { name: 'Buchungen' }), { button: 0 });
    await settle();
    expect(question()).toBeTruthy();
    expect(here()).toBe(url);
    await discardDraft();
    await settle();
    expect(here()).toBe(`/cockpit/r/${REALM_A}/buchungen`);
  });

  it('„Bestand wechseln“: the Rückfrage before the page load; „Weiter bearbeiten“ loads nothing, „Verwerfen“ loads the choice', async () => {
    await openDraft();
    const assign = vi.spyOn(pageLoad, 'assign').mockImplementation(() => undefined);
    click('Bestand wechseln');
    keepEditing();
    expect(assign).not.toHaveBeenCalled();
    click('Bestand wechseln');
    await discardDraft();
    expect(assign).toHaveBeenCalledWith(BASE_PATH);
    // The browser's own question is not asked a second time on the way out (rule 4).
    expect(beforeUnloadRegistered()).toBe(false);
  });

  it('„Abmelden“: the Rückfrage before anything is signed out; „Verwerfen“ signs out and loads the start page', async () => {
    const { session } = await openDraft();
    const assign = vi.spyOn(pageLoad, 'assign').mockImplementation(() => undefined);
    const signOut = vi.spyOn(session, 'signOut');
    click('Abmelden');
    keepEditing();
    expect(signOut).not.toHaveBeenCalled();
    click('Abmelden');
    await discardDraft();
    expect(signOut).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(BASE_PATH));
  });

  it('counter-check: without a draft the menu changes the page at once, without a Rückfrage', async () => {
    const t = backend().seedRent('IMPORTED');
    await openApp(backend(), `/cockpit/r/${REALM_A}/buchungen/${t.id}`);
    await waitFor(() => control('split-0-amount'));
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
    expect(here()).toBe(`/cockpit/r/${REALM_A}/mieten`);
  });
});

describe('rule 3: Zurück and Vor', () => {
  const list = `/cockpit/r/${REALM_A}/buchungen`;

  it('Zurück with a draft: the URL is put back at once and the Rückfrage asked; „Verwerfen“ takes the step again', async () => {
    const { url } = await openDraft(list);
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => expect(question()).toBeTruthy());
    await waitFor(() => expect(here()).toBe(url));
    expect(control('split-1-amount').value).toBe('150,00');
    await discardDraft();
    await waitFor(() => expect(here()).toBe(list));
    await waitFor(() => expect(document.getElementById('split-0-amount')).toBeNull());
  });

  it('Zurück with a draft, then „Weiter bearbeiten“: the page and the draft stay, the URL is the draft page', async () => {
    const { url } = await openDraft(list);
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => expect(question()).toBeTruthy());
    keepEditing();
    await waitFor(() => expect(here()).toBe(url));
    expect(control('split-1-amount').value).toBe('150,00');
  });

  it('Vor with a draft: the same; the URL stays at the draft page', async () => {
    const t = backend().seedRent('IMPORTED');
    const url = `/cockpit/r/${REALM_A}/buchungen/${t.id}`;
    await openApp(backend(), url);
    await go(list);
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => expect(here()).toBe(url));
    await splitRent(PROPERTY, false);
    await act(async () => {
      window.history.forward();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => expect(question()).toBeTruthy());
    await waitFor(() => expect(here()).toBe(url));
    await discardDraft();
    await waitFor(() => expect(here()).toBe(list));
  });

  it('Zurück by two entries at once (history.go(-2)) with a draft: put back by two, and „Verwerfen“ goes back by two', async () => {
    const middle = `/cockpit/r/${REALM_A}/mieten`;
    const t = backend().seedRent('IMPORTED');
    const url = `/cockpit/r/${REALM_A}/buchungen/${t.id}`;
    // Four entries the cockpit wrote: the step back by two lands on one with the index the cockpit wrote into it.
    await openApp(backend(), list);
    await go(middle);
    await go(`/cockpit/r/${REALM_A}/objekte`);
    await go(url);
    await splitRent(PROPERTY, false);
    await act(async () => {
      window.history.go(-2);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => expect(question()).toBeTruthy());
    await waitFor(() => expect(here()).toBe(url));
    expect(control('split-1-amount').value).toBe('150,00');
    await discardDraft();
    await waitFor(() => expect(here()).toBe(middle));
  });

  it('counter-check: Zurück without a draft goes back at once, without a Rückfrage', async () => {
    const t = backend().seedRent('IMPORTED');
    await openApp(backend(), list);
    await go(`/cockpit/r/${REALM_A}/buchungen/${t.id}`);
    await waitFor(() => control('split-0-amount'));
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => expect(here()).toBe(list));
    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
  });
});

describe('rule 4: the browser question only while a draft is open', () => {
  it('no listener before the draft, one while it is open, none after „Verwerfen“', async () => {
    const t = backend().seedRent('IMPORTED');
    await openApp(backend(), `/cockpit/r/${REALM_A}/buchungen/${t.id}`);
    await waitFor(() => control('split-0-amount'));
    expect(beforeUnloadRegistered()).toBe(false);
    await splitRent(PROPERTY, false);
    await settle();
    expect(beforeUnloadRegistered()).toBe(true);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await discardDraft();
    await settle();
    expect(beforeUnloadRegistered()).toBe(false);
  });
});

describe('rule 5: the session ends while a draft is open', () => {
  it('the same account: the sign-in lies over the hidden page; after it the draft is still there, nothing sent by itself (edge case 7)', async () => {
    const { url } = await openDraft();
    const title = document.title;
    backend().expireSession();
    click('Aufteilung speichern');
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    // Nothing of the page is visible while no one is signed in: hidden, inert, aria-hidden.
    const page = hiddenPage();
    expect(page).toBeDefined();
    expect(page?.hasAttribute('inert')).toBe(true);
    expect(page?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('heading', { name: /Buchung vom/ })).toBeNull();
    const signIn = screen.getByRole('dialog', { name: 'Anmelden' });
    expect(signIn.getAttribute('aria-modal')).toBe('true');
    expect(signIn.closest('[hidden]')).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('E-Mail-Adresse'));
    expect(document.title).toContain('Anmelden');
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    expect(screen.queryByRole('dialog', { name: 'Anmelden' })).toBeNull();
    // The tab names the page again, not „Anmelden“.
    expect(document.title).toBe(title);
    expect(hiddenPage()).toBeUndefined();
    expect(here()).toBe(url);
    expect(control('split-0-amount').value).toBe('700,00');
    expect(control('split-1-amount').value).toBe('150,00');
    await settle();
    expect(requests(backend(), 'PUT', /\/splits$/)).toHaveLength(1);
  });

  it('the same account, with a read again under the sign-in (an invalidation): the page keeps its data and the draft', async () => {
    const { queryClient } = await openDraft();
    backend().expireSession();
    click('Aufteilung speichern');
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    await act(async () => {
      void queryClient.invalidateQueries();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(control('split-1-amount').value).toBe('150,00');
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    expect(control('split-0-amount').value).toBe('700,00');
    expect(control('split-1-amount').value).toBe('150,00');
  });

  it('another account signs in: the page is discarded; the same URL renders afresh, with no draft', async () => {
    const { url } = await openDraft();
    backend().expireSession();
    click('Aufteilung speichern');
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    backend().tokenEmail = 'zweites-konto@example.com';
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    expect(here()).toBe(url);
    await expectFreshForm();
  });

  it('a missing e-mail in the new token counts as another account: the page is discarded', async () => {
    await openDraft();
    backend().expireSession();
    click('Aufteilung speichern');
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    backend().tokenEmail = undefined;
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    await expectFreshForm();
  });

  it('a missing e-mail in the old token counts as another account: the page is discarded', async () => {
    backend().tokenEmail = undefined;
    await openDraft();
    backend().expireSession();
    click('Aufteilung speichern');
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    backend().tokenEmail = EMAIL;
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    await expectFreshForm();
  });

  it('no e-mail in either token is another account too (not undefined === undefined): the page is discarded', async () => {
    backend().tokenEmail = undefined;
    await openDraft();
    backend().expireSession();
    click('Aufteilung speichern');
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    await expectFreshForm();
  });

  it('a renewal that returns another account: a new epoch, the cache cleared, the page discarded, no Rückfrage', async () => {
    const { session, queryClient } = await openDraft();
    const before = session.getState();
    expect(before).toMatchObject({ status: 'signedIn', epoch: 0 });
    backend().tokenEmail = 'zweites-konto@example.com';
    await act(async () => {
      await session.renew();
    });
    expect(session.getState()).toMatchObject({ status: 'signedIn', email: 'zweites-konto@example.com', epoch: 1 });
    expect(queryClient.getQueryCache().findAll({ predicate: (query) => query.queryKey[2] === 0 })).toEqual([]);
    await expectFreshForm();
    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
  });

  it('counter-check: a renewal with the same account keeps the page, its epoch and the draft', async () => {
    const { session } = await openDraft();
    await act(async () => {
      await session.renew();
    });
    expect(session.getState()).toMatchObject({ status: 'signedIn', epoch: 0 });
    expect(control('split-1-amount').value).toBe('150,00');
  });

  it('a sign-out without expiry (another tab): the page is discarded as before, the sign-in page in its place', async () => {
    const { session } = await openDraft();
    await act(async () => {
      await session.signOut();
    });
    expect(screen.getByRole('heading', { name: 'Anmelden' })).toBeTruthy();
    expect(document.getElementById('split-0-amount')).toBeNull();
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    await expectFreshForm();
  });
});

describe('the edge cases of §47.3', () => {
  it('edge case 2: an open confirmation step of a form with a draft counts as its draft', async () => {
    const t = backend().seedRent('CONFIRMED');
    await openApp(backend(), `/cockpit/r/${REALM_A}/buchungen/${t.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Korrektur erfassen' }));
    type(control('korrektur-reason'), 'Verwendungszweck falsch erfasst');
    type(control('korrektur-description'), 'Miete Oktober Testwohnung (korrigiert)');
    click('Korrektur ausführen');
    expect(screen.getByRole('button', { name: 'Jetzt korrigieren' })).toBeTruthy();
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    expect(question()).toBeTruthy();
  });

  it('edge case 2, counter-check: a confirmation step without inputs („Buchung bestätigen“) is no draft', async () => {
    const t = backend().seedRent('IMPORTED');
    await openApp(backend(), `/cockpit/r/${REALM_A}/buchungen/${t.id}`);
    await splitRent(PROPERTY);
    await screen.findByText(/Aufteilung gespeichert \(Status/);
    fireEvent.click(await screen.findByRole('button', { name: 'Buchung bestätigen' }));
    expect(screen.getByRole('button', { name: 'Jetzt bestätigen' })).toBeTruthy();
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
    expect(here()).toBe(`/cockpit/r/${REALM_A}/mieten`);
  });

  it('edge case 3: a request on its way counts as a draft; „Verwerfen“ leaves and the late answer is ignored', async () => {
    const { t } = await openDraft();
    let release: () => void = () => undefined;
    const fetch = backend().fetch;
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) =>
      init?.method === 'PUT' ? new Promise<Response>((resolve) => (release = () => resolve(fetch(input, init)))) : fetch(input, init),
    );
    click('Aufteilung speichern');
    await settle();
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    expect(question()).toBeTruthy();
    await discardDraft();
    await settle();
    expect(here()).toBe(`/cockpit/r/${REALM_A}/mieten`);
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // The save itself went through on the server once; the page shows nothing of it.
    expect(t.splits).toHaveLength(2);
    expect(screen.queryByText(/Aufteilung gespeichert/)).toBeNull();
  });

  it('edge case 4: an input changed back to its opening value is no draft any more', async () => {
    const t = backend().seedRent('CONFIRMED');
    await openApp(backend(), `/cockpit/r/${REALM_A}/buchungen/${t.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Korrektur erfassen' }));
    type(control('korrektur-reason'), 'Verwendungszweck falsch erfasst');
    await settle();
    expect(beforeUnloadRegistered()).toBe(true);
    type(control('korrektur-reason'), '');
    await settle();
    expect(beforeUnloadRegistered()).toBe(false);
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
  });

  it('edge case 5: a form answered with a refusal (409) keeps its draft, and leaving asks first', async () => {
    const { t, url } = await openDraft();
    backend().fault(`PUT /api/v1/transactions/${t.id}/splits`, { answer: () => envelope(409, 'TRANSACTION_NOT_EDITABLE') });
    click('Aufteilung speichern');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(control('split-1-amount').value).toBe('150,00');
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    expect(question()).toBeTruthy();
    expect(here()).toBe(url);
  });

  it('edge case 6: the session expires while the Rückfrage is open: the sign-in over both; after it the Rückfrage is still open', async () => {
    const { session, url } = await openDraft();
    fireEvent.click(menuLink('Mieten'), { button: 0 });
    await settle();
    expect(question()).toBeTruthy();
    await act(() => {
      session.expire();
    });
    expect(await screen.findByText(EXPIRED)).toBeTruthy();
    // The Rückfrage is part of the hidden page.
    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
    signInAgain();
    await screen.findByRole('heading', { name: /Buchung vom/ });
    expect(question()).toBeTruthy();
    expect(here()).toBe(url);
    keepEditing();
    expect(control('split-1-amount').value).toBe('150,00');
  });
});

describe('rule 7: memory only', () => {
  it('after a draft is typed, localStorage, sessionStorage, the cookies and the URL are unchanged', async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    const t = backend().seedRent('IMPORTED');
    const url = `/cockpit/r/${REALM_A}/buchungen/${t.id}`;
    await openApp(backend(), url);
    const cookies = document.cookie;
    const local = vi.spyOn(Storage.prototype, 'setItem');
    await splitRent(PROPERTY, false);
    await settle();
    expect(local).not.toHaveBeenCalled();
    expect([window.localStorage.length, window.sessionStorage.length]).toEqual([0, 0]);
    expect(document.cookie).toBe(cookies);
    expect(here()).toBe(url);
    expect(window.location.hash).toBe('');
  });

  it('a correction draft as well: no storage written, the URL unchanged', async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    const t = backend().seedRent('CONFIRMED');
    const url = `/cockpit/r/${REALM_A}/buchungen/${t.id}`;
    await openApp(backend(), url);
    const cookies = document.cookie;
    const stored = vi.spyOn(Storage.prototype, 'setItem');
    fireEvent.click(await screen.findByRole('button', { name: 'Korrektur erfassen' }));
    type(control('korrektur-reason'), 'Verwendungszweck falsch erfasst');
    type(control('korrektur-description'), 'Miete Oktober Testwohnung (korrigiert)');
    await settle();
    expect(beforeUnloadRegistered()).toBe(true);
    expect(stored).not.toHaveBeenCalled();
    expect([window.localStorage.length, window.sessionStorage.length]).toEqual([0, 0]);
    expect(document.cookie).toBe(cookies);
    expect(here()).toBe(url);
  });
});

describe('the keyboard in the Rückfrage', () => {
  it('Escape is „Weiter bearbeiten“; Tab stays inside the dialog; the focus returns to the link afterwards', async () => {
    await openDraft();
    const link = menuLink('Mieten');
    link.focus();
    fireEvent.click(link, { button: 0 });
    await settle();
    const ask = question();
    const keep = within(ask).getByRole('button', { name: 'Weiter bearbeiten' });
    const discard = within(ask).getByRole('button', { name: 'Verwerfen' });
    expect(document.activeElement).toBe(keep);
    fireEvent.keyDown(document.activeElement as Element, { key: 'Tab' });
    expect(document.activeElement).toBe(discard);
    fireEvent.keyDown(document.activeElement as Element, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(keep);
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    await settle();
    expect(screen.queryByRole('dialog', { name: QUESTION })).toBeNull();
    expect(document.activeElement).toBe(menuLink('Mieten'));
    expect(control('split-1-amount').value).toBe('150,00');
  });
});
