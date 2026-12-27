import { useSyncExternalStore, type MouseEvent } from 'react';
import { askToDiscard, draftsOpen, guardedPageLoad } from './ui/forms/draft-guard';

/**
 * Client-side navigation inside one Realm (`history.pushState`); a Realm change is a page load (routing.ts).
 *
 * With an open draft (mre-integration.md §47.3, VC-X-140) every page change inside the cockpit asks the Rückfrage first
 * (rule 2): `navigate` changes nothing until „Verwerfen“. The browser cannot stop its Zurück and Vor (`popstate`), so
 * then the URL is put back at once and the Rückfrage asked (rule 3). The step is known from an index the cockpit writes
 * into `history.state` (`{ index }`); an entry without one counts as one step back. While the URL is put back, the page
 * keeps showing the path it showed (`held`), and the event does not reach the page.
 */
type Shown = { readonly path: string; readonly search: string };

const readIndex = (state: unknown): number | undefined => {
  const index = (state as { index?: unknown } | null | undefined)?.index;
  return typeof index === 'number' ? index : undefined;
};

let shownIndex = typeof window === 'undefined' ? 0 : (readIndex(window.history.state) ?? 0);
/** What the page showed when a Zurück or Vor was held back; undefined otherwise. */
let held: Shown | undefined;
/** The last path and search the page read: the page shows them. */
let lastRead: Shown = { path: '', search: '' };
/** A held step is being put back: the next `popstate` is that one. */
let restoring = false;
/** After „Verwerfen“ on a held step: the next `popstate` goes through. */
let letThrough = false;
/** Our own events (navigate, replace) are not a browser step. */
let dispatching = false;

function dispatch(): void {
  dispatching = true;
  try {
    window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state as unknown }));
  } finally {
    dispatching = false;
  }
}

function onBrowserStep(event: PopStateEvent): void {
  if (dispatching) return;
  const index = readIndex(window.history.state);
  if (restoring) {
    // The URL is back where the page is: nothing for the page to show.
    restoring = false;
    held = undefined;
    event.stopImmediatePropagation();
    return;
  }
  if (letThrough || !draftsOpen()) {
    letThrough = false;
    held = undefined;
    shownIndex = index ?? shownIndex - 1;
    return;
  }
  const step = index === undefined ? -1 : index - shownIndex;
  if (step === 0) return;
  held = lastRead;
  restoring = true;
  event.stopImmediatePropagation();
  window.history.go(-step);
  askToDiscard(() => {
    letThrough = true;
    window.history.go(step);
  });
}

/** The entry the cockpit was loaded on gets the index it shows (0, or the one it kept across a reload). */
function adoptEntry(): void {
  const index = readIndex(window.history.state);
  shownIndex = index ?? 0;
  if (index === undefined) window.history.replaceState({ ...((window.history.state as object | null) ?? {}), index: shownIndex }, '');
}

if (typeof window !== 'undefined') {
  adoptEntry();
  window.addEventListener('popstate', onBrowserStep, { capture: true });
}

const subscribe = (listener: () => void) => {
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
};

const currentPath = () => {
  const path = held?.path ?? window.location.pathname;
  lastRead = { path, search: lastRead.search };
  return path;
};

export function useLocationPath(): string {
  return useSyncExternalStore(subscribe, currentPath, currentPath);
}

/** The search part of the URL (`?status=IMPORTED`): the list's filters and page (ui-guide.md §3.2). */
const currentSearch = () => {
  const search = held?.search ?? window.location.search ?? '';
  lastRead = { path: lastRead.path, search };
  return search;
};

export function useLocationSearch(): string {
  return useSyncExternalStore(subscribe, currentSearch, currentSearch);
}

/**
 * A page the browser restores from its back-forward cache keeps its memory: the session, its token and the data of
 * the time it was left. After a sign-out in another page of the cockpit that would show a signed-in page again, so a
 * restored page is loaded afresh and checks its session with the authenticator (mre-integration.md §47.2 point 1).
 */
export function reloadWhenRestoredFromCache(target: Pick<Window, 'addEventListener'>, reload: () => void): void {
  target.addEventListener('pageshow', (event) => {
    if (event.persisted) reload();
  });
}

/** A page change inside the cockpit: with an open draft only after the Rückfrage's „Verwerfen“ (rule 2). */
export function navigate(path: string): void {
  if (draftsOpen()) {
    askToDiscard(() => push(path));
    return;
  }
  push(path);
}

/**
 * The page change a save leads to (a created entry's page): the form that was saved is answered, so its inputs are no
 * draft (§47.3 rule 1) and no Rückfrage is asked. Only for the callback of that save.
 */
export function navigateAfterSave(path: string): void {
  push(path);
}

function push(path: string): void {
  shownIndex += 1;
  window.history.pushState({ index: shownIndex }, '', path);
  dispatch();
}

/** The state of an entry replaced in place: its index stays (rule 3). */
const keptState = () => ({ ...((window.history.state as object | null) ?? {}), index: shownIndex });

/**
 * Replaces the current URL by another one of the cockpit, in place (`history.replaceState`): a forwarded old path
 * (routing.ts `forwardedPath`) leaves no history entry, so Back does not return to the old path and forward again.
 */
export function replacePath(pathAndSearch: string): void {
  window.history.replaceState(keptState(), '', `${pathAndSearch}${window.location.hash}`);
  dispatch();
}

/**
 * Changes only the search part of the current URL, in place (`history.replaceState`): a view toggle such as „Alle
 * Zeilen“ adds no history entry, so Back leaves the page instead of stepping through the toggles. Path and fragment
 * stay as they are.
 */
export function replaceSearch(search: string): void {
  const { pathname, hash } = window.location;
  window.history.replaceState(keptState(), '', `${pathname}${search}${hash}`);
  dispatch();
}

/** A plain click on an internal link navigates without a page load; modified clicks keep the browser's behaviour. */
export function onLinkClick(event: MouseEvent<HTMLAnchorElement>, path: string): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(path);
}

/**
 * A link that loads the page (`reload`): with an open draft the Rückfrage first, then the load without the browser's
 * own question a second time (rule 2). Modified clicks keep the browser's behaviour.
 */
export function onReloadLinkClick(event: MouseEvent<HTMLAnchorElement>, href: string): void {
  if (!draftsOpen() || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  guardedPageLoad(() => pageLoad.assign(href));
}

/** The browser's page load of a URL; one object, so a test can watch it (jsdom loads no pages). */
export const pageLoad = {
  assign: (url: string): void => {
    window.location.assign(url);
  },
};

/**
 * For tests between two renders of the App: the index the page shows is read again from the current entry, and no
 * step is held back (rule 3).
 */
export function resetHistoryIndex(): void {
  adoptEntry();
  held = undefined;
  restoring = false;
  letThrough = false;
}
