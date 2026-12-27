import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from 'react';

/**
 * The open drafts of the page (mre-integration.md §47.3 rule 1, VC-X-140). A form reports its draft with `useDraft`
 * (or `useDraftOf`, which compares its inputs with the values it opened with); an entry ends when the form reports no
 * draft any more or unmounts. The registry lives in this module's memory only: nothing of a draft is ever written to
 * `localStorage`, `sessionStorage`, IndexedDB, a cookie or the URL (rule 7), so a reload or a closed tab loses it, after
 * the browser's own question (rule 4).
 */
const open = new Set<symbol>();

/** The Rückfrage of rule 2, when one is open: what „Verwerfen“ does. */
type Question = { readonly discard: () => void };
let question: Question | undefined;
const questionListeners = new Set<() => void>();

/** After „Verwerfen“ before a page load: the browser's own question of rule 4 is not asked a second time. */
let leaving = false;

const onBeforeUnload = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  // Older browsers need the return value; every browser shows its own text, not the cockpit's (rule 4).
  event.returnValue = '';
};
let listening = false;

/** Rule 4: the browser's question only while a draft is open, so the back-forward cache keeps working otherwise. */
function syncBeforeUnload(): void {
  const wanted = open.size > 0 && !leaving;
  if (wanted === listening || typeof window === 'undefined') return;
  if (wanted) window.addEventListener('beforeunload', onBeforeUnload);
  else window.removeEventListener('beforeunload', onBeforeUnload);
  listening = wanted;
}

/**
 * The drafts of one part of the page (`useDraftBase`, §47.3 rule 6): every draft reported below it is counted there as
 * well, so that part keeps the version its drafts started from. `follow` is „Aktuellen Stand laden“ after a `412`.
 */
export interface DraftScope {
  readonly add: (entry: symbol) => void;
  readonly remove: (entry: symbol) => void;
  readonly follow: () => void;
}

export const DraftScopeContext = createContext<DraftScope | undefined>(undefined);

/** „Aktuellen Stand laden“ of a form: its part of the page takes the version read next (§47.3 rule 6, the `412` path). */
export function useFollowCurrent(): () => void {
  const scope = useContext(DraftScopeContext);
  return () => scope?.follow();
}

/** Whether a form of the page holds a draft (an input changed, an open step of such a form, a request on its way). */
export function draftsOpen(): boolean {
  return open.size > 0;
}

/** A form reports its draft: `isOpen` while one of its inputs differs from its opening value or a request is on its way. */
export function useDraft(isOpen: boolean): void {
  const id = useRef<symbol | undefined>(undefined);
  id.current ??= Symbol('draft');
  const scope = useContext(DraftScopeContext);
  useEffect(() => {
    if (!isOpen) return undefined;
    const entry = id.current as symbol;
    open.add(entry);
    scope?.add(entry);
    syncBeforeUnload();
    return () => {
      open.delete(entry);
      scope?.remove(entry);
      syncBeforeUnload();
    };
  }, [isOpen, scope]);
}

/** A stable text of a form's inputs; a chosen file counts by its name, size and date. */
function serialise(value: unknown): string {
  return (
    JSON.stringify(value, (_key, item: unknown) => {
      if (typeof File !== 'undefined' && item instanceof File) return { file: item.name, size: item.size, modified: item.lastModified };
      if (item instanceof Set) return [...(item as Set<unknown>)];
      if (item instanceof Map) return [...(item as Map<unknown, unknown>)];
      return item;
    }) ?? ''
  );
}

/**
 * Rule 1 for a form: its draft is open while `value` (the form's inputs) differs from the value it opened with. A
 * changed input changed back is no draft (edge case 4). `answered` is the form's answer (the saved result, a count of
 * answers): when it changes to a new answer (a new object, a higher count), the inputs as they then are become the new
 * opening value, so a form answered and still shown is no draft. `active: false` (a closed panel, whose „Abbrechen“
 * discarded the inputs) is no draft either; its inputs as they are become the opening value of its next opening. A
 * command on its way counts through its own hook (`useCommand`, `useIntentCommand`). Returns whether the draft is open.
 */
export function useDraftOf(value: unknown, options: { readonly answered?: unknown; readonly active?: boolean } = {}): boolean {
  const now = serialise(value);
  const opening = useRef(now);
  const lastAnswer = useRef(options.answered);
  const { answered, active = true } = options;
  if (answered !== lastAnswer.current) {
    lastAnswer.current = answered;
    if (answered !== undefined && answered !== null && answered !== false && answered !== 0) opening.current = now;
  }
  if (!active) opening.current = now;
  const changed = now !== opening.current;
  useDraft(changed);
  return changed;
}

/** Rule 2: asks the Rückfrage; „Verwerfen“ runs `discard`, „Weiter bearbeiten“ closes it and keeps everything. */
export function askToDiscard(discard: () => void): void {
  question = { discard };
  for (const listener of questionListeners) listener();
}

/** Runs `go` at once without an open draft; with one, after the Rückfrage's „Verwerfen“ only. */
export function guarded(go: () => void): void {
  if (!draftsOpen()) {
    go();
    return;
  }
  askToDiscard(go);
}

/** A page load after the Rückfrage (a link with `reload`, „Bestand wechseln“, „Abmelden“): asked once, not twice. */
export function guardedPageLoad(load: () => void): void {
  guarded(() => {
    leaving = true;
    syncBeforeUnload();
    load();
  });
}

function closeQuestion(): void {
  question = undefined;
  for (const listener of questionListeners) listener();
}

export function keepEditing(): void {
  closeQuestion();
}

export function discardDrafts(): void {
  const current = question;
  closeQuestion();
  current?.discard();
}

const subscribeQuestion = (listener: () => void) => {
  questionListeners.add(listener);
  return () => questionListeners.delete(listener);
};
const currentQuestion = () => question;

export function useDraftQuestion(): Question | undefined {
  return useSyncExternalStore(subscribeQuestion, currentQuestion, currentQuestion);
}

/** For tests: whether the browser's question of rule 4 is registered now. */
export function beforeUnloadRegistered(): boolean {
  return listening;
}

/** For tests between two renders of the App: no question and no leaving left from the test before. */
export function resetDraftGuard(): void {
  question = undefined;
  leaving = false;
  syncBeforeUnload();
}
