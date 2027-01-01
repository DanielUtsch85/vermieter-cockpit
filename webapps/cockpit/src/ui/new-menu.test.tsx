// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MENU_AREAS } from '../routing';
import { NEW_MENU_MRE_HINT, NewMenu, newMenuEntries } from './NewMenu';

/**
 * „Neu“ (ui-guide.md §3.4; Entscheidung des Projektinhabers, 2027-01-01, point 1, VC-X-166): every thing to create with
 * its area and the link to its create page, the MRE hint, entries of areas not in the navigation left out. Synthetic
 * data only.
 */

const REALM = '64b7f0c2a1b2c3d4e5f60718';
const base = `/cockpit/r/${REALM}`;

beforeEach(() => window.history.pushState(null, '', `${base}/`));
afterEach(cleanup);

const open = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Neu' }));
  return screen.getByRole('list');
};

describe('the menu „Neu“', () => {
  it('lists every decided entry in order, with its area and the link to its create page', () => {
    render(<NewMenu realmId={REALM} />);
    const list = open();
    const items = within(list).getAllByRole('listitem');
    expect(
      items.map((item) => [within(item).getByRole('link').textContent, within(item).getByRole('link').getAttribute('href'), item.lastChild?.textContent]),
    ).toEqual([
      ['Darlehen anlegen', `${base}/finanzierung/neu`, 'Finanzierung'],
      ['Person anlegen', `${base}/personen/neu`, 'Personen · Bank, Verwalter, Darlehensnehmer'],
      ['Kaution anlegen', `${base}/kautionen/neu`, 'Kautionen'],
      ['WEG anlegen', `${base}/weg/neu`, 'WEG'],
      ['Wirtschaftsplan anlegen (über WEG)', `${base}/weg`, 'WEG'],
      ['Erwerb anlegen', `${base}/erwerbe/neu`, 'Erwerbe'],
      ['Ausgabe einordnen (über Steuerjahr)', `${base}/steuern`, 'Steuern'],
    ]);
  });

  it('the person entry links the person page\'s create (api/party.md §19.2 rule 4, VC-X-167)', () => {
    render(<NewMenu realmId={REALM} />);
    open();
    expect(screen.getByRole('link', { name: 'Person anlegen' }).getAttribute('href')).toBe(`${base}/personen/neu`);
    expect(screen.queryByRole('link', { name: 'Person anlegen (über Darlehen)' })).toBeNull();
  });

  it('names MRE below the entries, verbatim', () => {
    render(<NewMenu realmId={REALM} />);
    const list = open();
    expect(NEW_MENU_MRE_HINT).toBe('Mieter, Objekte und Wohnungen pflegen Sie in MRE.');
    const hint = screen.getByText('Mieter, Objekte und Wohnungen pflegen Sie in MRE.');
    expect(list.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves out, never greys out, the entries of an area not in the navigation', () => {
    const withoutWeg = MENU_AREAS.filter((area) => area.id !== 'weg');
    render(<NewMenu realmId={REALM} menuAreas={withoutWeg} />);
    const list = open();
    const texts = within(list)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(texts).toEqual(['Darlehen anlegen', 'Person anlegen', 'Kaution anlegen', 'Erwerb anlegen', 'Ausgabe einordnen (über Steuerjahr)']);
    expect(list.querySelector('[aria-disabled], [disabled]')).toBeNull();
    expect(newMenuEntries(REALM, []).length).toBe(0);
    // Today every area is in the navigation, so every entry is shown.
    expect(newMenuEntries(REALM)).toHaveLength(7);
  });

  it('is a disclosure: closed at first, opened by the button, closed by Escape with the focus back on the button', () => {
    render(<NewMenu realmId={REALM} />);
    const button = screen.getByRole('button', { name: 'Neu' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list')).toBeNull();
    const list = open();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe(list.parentElement?.id);
    const first = within(list).getAllByRole('link')[0] as HTMLElement;
    first.focus();
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('the choice of an entry closes the list and navigates inside the cockpit; a click outside closes it', () => {
    render(
      <>
        <NewMenu realmId={REALM} />
        <p>Außerhalb</p>
      </>,
    );
    open();
    fireEvent.click(screen.getByRole('link', { name: 'Kaution anlegen' }), { button: 0 });
    expect(window.location.pathname).toBe(`${base}/kautionen/neu`);
    expect(screen.getByRole('button', { name: 'Neu' }).getAttribute('aria-expanded')).toBe('false');
    open();
    fireEvent.pointerDown(screen.getByText('Außerhalb'));
    expect(screen.getByRole('button', { name: 'Neu' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when the focus leaves the list (Tab past the last link), and stays open while the focus moves inside it', () => {
    render(
      <>
        <NewMenu realmId={REALM} />
        <button type="button">Danach</button>
      </>,
    );
    const list = open();
    const links = within(list).getAllByRole('link');
    const last = links[links.length - 1];
    const before = links[links.length - 2];
    if (last === undefined || before === undefined) throw new Error('links missing');
    const toggle = screen.getByRole('button', { name: 'Neu' });
    // Counter-check: the focus moving from one link to the next keeps the list open.
    fireEvent.focusOut(before, { relatedTarget: last });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    // Tab past the last link: the focus goes to the control after the menu, the list closes.
    fireEvent.focusOut(last, { relatedTarget: screen.getByRole('button', { name: 'Danach' }) });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list')).toBeNull();
  });
});
