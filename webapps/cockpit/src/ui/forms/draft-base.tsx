import { useContext, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DraftScopeContext, type DraftScope } from './draft-guard';

/**
 * mre-integration.md §47.3 rule 6 (VC-X-140): „A save then sends the If-Match of the version the draft started from. If
 * the record changed meanwhile, the existing `412` path applies.“ A part of the page that sends `If-Match` passes the
 * record it read and its `If-Match` here and uses what comes back: the current read while no draft below it is open;
 * while one is (an input changed, an open step, a request on its way), the record and the `If-Match` of the moment it
 * opened, whatever is read in between (a sign-in of the same account, an invalidation). So a save compares the draft
 * with the record it started from and sends that version; a change by someone else meanwhile is a `412`, never
 * overwritten. „Aktuellen Stand laden“ (`useFollowCurrent`) takes the version read next; with no draft open, the current
 * read again. `provide` wraps the forms whose drafts count.
 */
export interface DraftBase<T> {
  readonly value: T;
  readonly ifMatch: string;
  /** „Aktuellen Stand laden“ of a form that has its own button for it (the same as `useFollowCurrent` below `provide`). */
  readonly follow: () => void;
  readonly provide: (children: ReactNode) => ReactNode;
}

interface Store extends DraftScope {
  readonly subscribe: (listener: () => void) => () => void;
  readonly isOpen: () => boolean;
}

function createStore(parent: DraftScope | undefined, onFollow: () => void): Store {
  const entries = new Set<symbol>();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  return {
    add: (entry) => {
      entries.add(entry);
      parent?.add(entry);
      notify();
    },
    remove: (entry) => {
      entries.delete(entry);
      parent?.remove(entry);
      notify();
    },
    follow: () => {
      onFollow();
      parent?.follow();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isOpen: () => entries.size > 0,
  };
}

export function useDraftBase<T>(value: T, ifMatch: string): DraftBase<T> {
  const parent = useContext(DraftScopeContext);
  const [, rerender] = useState(0);
  const base = useRef({ value, ifMatch });
  /** After „Aktuellen Stand laden“: the `If-Match` it was pressed on; the next read with another one is taken. */
  const following = useRef<string | undefined>(undefined);
  const [store] = useState(() =>
    createStore(parent, () => {
      following.current = base.current.ifMatch;
      rerender((n) => n + 1);
    }),
  );
  const open = useSyncExternalStore(store.subscribe, store.isOpen, store.isOpen);
  if (!open || (following.current !== undefined && ifMatch !== following.current)) {
    base.current = { value, ifMatch };
    following.current = undefined;
  }
  return {
    value: base.current.value,
    ifMatch: base.current.ifMatch,
    follow: store.follow,
    provide: (children) => <DraftScopeContext.Provider value={store}>{children}</DraftScopeContext.Provider>,
  };
}

/** `useDraftBase` for a part of the page that has its record only after a read: `children` gets the base. */
export function WithDraftBase<T>(props: {
  readonly value: T;
  readonly ifMatch: string;
  readonly children: (value: T, ifMatch: string, follow: () => void) => ReactNode;
}) {
  const base = useDraftBase(props.value, props.ifMatch);
  return base.provide(props.children(base.value, base.ifMatch, base.follow));
}
