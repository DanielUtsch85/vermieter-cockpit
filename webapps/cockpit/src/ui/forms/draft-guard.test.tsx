// @vitest-environment jsdom
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigate, pageLoad, resetHistoryIndex } from '../../navigation';
import { Link } from '../Link';
import { DraftQuestion } from './DraftQuestion';
import { beforeUnloadRegistered, draftsOpen, resetDraftGuard, useDraftOf } from './draft-guard';

const act = testingLibraryAct as unknown as (callback: () => void) => void;

/** The registry of open drafts (mre-integration.md §47.3 rule 1) and its Rückfrage (rule 2), without the App. */

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetDraftGuard();
  window.history.replaceState(null, '', '/');
});

function Field(props: { readonly name: string; readonly answered?: number; readonly active?: boolean }) {
  const [value, setValue] = useState('');
  useDraftOf(value, { ...(props.answered === undefined ? {} : { answered: props.answered }), ...(props.active === undefined ? {} : { active: props.active }) });
  return (
    <label>
      {props.name}
      <input value={value} onChange={(event) => setValue(event.target.value)} />
    </label>
  );
}

const typeInto = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('rule 1: the registry of open drafts', () => {
  it('an input changed is a draft; changed back to its opening value, no draft any more (edge case 4)', () => {
    render(<Field name="Grund" />);
    expect(draftsOpen()).toBe(false);
    typeInto('Grund', 'Doppelt erfasst');
    expect(draftsOpen()).toBe(true);
    expect(beforeUnloadRegistered()).toBe(true);
    typeInto('Grund', '');
    expect(draftsOpen()).toBe(false);
    expect(beforeUnloadRegistered()).toBe(false);
  });

  it('an unmounted form leaves no entry', () => {
    const view = render(<Field name="Grund" />);
    typeInto('Grund', 'Doppelt erfasst');
    expect(draftsOpen()).toBe(true);
    view.unmount();
    expect(draftsOpen()).toBe(false);
    expect(beforeUnloadRegistered()).toBe(false);
  });

  it('an answered form is no draft: its inputs at the answer are the new opening value', () => {
    const view = render(<Field name="Grund" answered={0} />);
    typeInto('Grund', 'Doppelt erfasst');
    expect(draftsOpen()).toBe(true);
    view.rerender(<Field name="Grund" answered={1} />);
    expect(draftsOpen()).toBe(false);
    typeInto('Grund', 'Doppelt erfasst, korrigiert');
    expect(draftsOpen()).toBe(true);
  });

  it('a closed panel is no draft', () => {
    const view = render(<Field name="Grund" active />);
    typeInto('Grund', 'Doppelt erfasst');
    expect(draftsOpen()).toBe(true);
    view.rerender(<Field name="Grund" active={false} />);
    expect(draftsOpen()).toBe(false);
  });
});

describe('rule 2 without the App', () => {
  it('edge case 1: two drafts on one page give one Rückfrage; „Verwerfen“ ends both with the page change', () => {
    window.history.replaceState(null, '', '/cockpit/a');
    resetHistoryIndex();
    function Page() {
      const [path, setPath] = useState(window.location.pathname);
      window.onpopstate = () => setPath(window.location.pathname);
      return (
        <>
          {path === '/cockpit/a' && (
            <>
              <Field name="Aufteilung" />
              <Field name="Korrektur" />
            </>
          )}
          <DraftQuestion />
        </>
      );
    }
    render(<Page />);
    typeInto('Aufteilung', '700,00');
    typeInto('Korrektur', 'Doppelt erfasst');
    act(() => navigate('/cockpit/b'));
    expect(screen.getAllByRole('dialog', { name: 'Entwurf verwerfen?' })).toHaveLength(1);
    expect(window.location.pathname).toBe('/cockpit/a');
    act(() => {
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Verwerfen' }));
    });
    expect(window.location.pathname).toBe('/cockpit/b');
    expect(screen.queryByLabelText('Aufteilung')).toBeNull();
    expect(draftsOpen()).toBe(false);
    window.onpopstate = null;
  });

  it('a link with `reload` asks first; „Verwerfen“ loads the page, without the browser question a second time', () => {
    const assign = vi.spyOn(pageLoad, 'assign').mockImplementation(() => undefined);
    render(
      <>
        <Field name="Grund" />
        <Link href="/cockpit/" reload>
          Zur Auswahl des Bestands
        </Link>
        <DraftQuestion />
      </>,
    );
    typeInto('Grund', 'Doppelt erfasst');
    fireEvent.click(screen.getByRole('link', { name: 'Zur Auswahl des Bestands' }), { button: 0 });
    expect(assign).not.toHaveBeenCalled();
    act(() => {
      fireEvent.click(within(screen.getByRole('dialog', { name: 'Entwurf verwerfen?' })).getByRole('button', { name: 'Verwerfen' }));
    });
    expect(assign).toHaveBeenCalledWith('/cockpit/');
    expect(beforeUnloadRegistered()).toBe(false);
  });

  it('counter-check: a link with `reload` and no draft keeps the browser’s own load', () => {
    render(
      <Link href="/cockpit/" reload>
        Zur Auswahl des Bestands
      </Link>,
    );
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    screen.getByRole('link', { name: 'Zur Auswahl des Bestands' }).dispatchEvent(event);
    // jsdom does not load pages; the click was left to the browser (not prevented).
    expect(event.defaultPrevented).toBe(false);
  });
});
