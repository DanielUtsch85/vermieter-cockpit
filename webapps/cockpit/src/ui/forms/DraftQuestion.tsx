import { useEffect, useRef, type KeyboardEvent } from 'react';
import { buttonClass, secondaryButtonClass } from '../states';
import { discardDrafts, keepEditing, useDraftQuestion } from './draft-guard';

const TITLE_ID = 'entwurf-verwerfen';

/**
 * The Rückfrage before a page change with an open draft (mre-integration.md §47.3 rule 2; texts: Entscheidung des
 * Projektinhabers, 2026-12-27, question 2; ui-guide.md §7.4). A modal `role="dialog"`: „Weiter bearbeiten“ is the
 * default with the focus and closes it, the focus returns to where it was; Escape is „Weiter bearbeiten“; the focus
 * stays inside the dialog (Tab and Shift+Tab move between its two buttons). „Verwerfen“ lets the page change, and the
 * drafts end with their forms. Nothing is sent either way.
 */
export function DraftQuestion() {
  const question = useDraftQuestion();
  if (question === undefined) return null;
  return <Question />;
}

function Question() {
  const keep = useRef<HTMLButtonElement>(null);
  const discard = useRef<HTMLButtonElement>(null);
  const before = useRef<Element | null>(null);
  useEffect(() => {
    before.current = document.activeElement;
    keep.current?.focus();
    return () => {
      const element = before.current;
      if (element instanceof HTMLElement && element.isConnected) element.focus();
    };
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      keepEditing();
      return;
    }
    if (event.key !== 'Tab') return;
    event.preventDefault();
    const next = document.activeElement === keep.current ? discard.current : keep.current;
    next?.focus();
  };
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-text/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        aria-describedby={`${TITLE_ID}-text`}
        className="flex max-w-md flex-col gap-4 rounded-card border border-border bg-surface p-6"
        onKeyDown={onKeyDown}
      >
        <h2 id={TITLE_ID} className="text-section font-semibold">
          Entwurf verwerfen?
        </h2>
        <p id={`${TITLE_ID}-text`}>Auf dieser Seite sind Eingaben nicht gespeichert. Sie gehen verloren, wenn Sie die Seite verlassen.</p>
        <div className="flex flex-wrap gap-4">
          <button ref={keep} type="button" className={buttonClass} onClick={keepEditing}>
            Weiter bearbeiten
          </button>
          <button ref={discard} type="button" className={secondaryButtonClass} onClick={discardDrafts}>
            Verwerfen
          </button>
        </div>
      </div>
    </div>
  );
}
