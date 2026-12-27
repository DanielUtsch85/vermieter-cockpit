import { useState } from 'react';
import type { MonthTermsDto, RentReconciliationReadDto } from '../../api/rent-reconciliations';
import { DateText } from '../format';
import { buttonClass, Notice } from '../states';
import { ReconciliationLink, TransactionLink } from './RentParts';
import { useDraft } from '../forms/draft-guard';

/**
 * „Miete zurückgebucht, Zuordnung prüfen“ (api/rent-reconciliation.md §37.15, VC-X-137; Entscheidung des
 * Projektinhabers, 2026-12-27, Frage 5, with the go for the ui-guide line): the backend computes the hint on read; the
 * browser only shows it. Nothing here releases a reconciliation or writes to MRE (rule 5).
 */
export const RETURN_HINT_TEXT = 'Miete zurückgebucht, Zuordnung prüfen';

type MonthHint = MonthTermsDto['items'][number]['returnHints'][number];
export type ReturnHintDto = NonNullable<RentReconciliationReadDto['returnHint']>;

/** On the term in the month view: the text, then per reconciliation „Zuordnung ansehen“ and „Rückbuchung ansehen“. */
export function MonthReturnHints({ realmId, hints }: { readonly realmId: string; readonly hints: readonly MonthHint[] }) {
  if (hints.length === 0) return null;
  return (
    <div role="note" data-field="rueckbuchung" className="rounded-card border border-warning-text bg-warning-bg p-2 text-warning-text">
      <p className="font-semibold">{RETURN_HINT_TEXT}</p>
      <ul className="flex flex-col">
        {hints.map((h) => (
          <li key={h.reconciliationId} className="flex flex-wrap gap-x-3">
            <span>
              {'Rückbuchung vom '}
              <DateText value={h.returnBookingDate} />
            </span>
            <ReconciliationLink realmId={realmId} id={h.reconciliationId}>
              Zuordnung ansehen
            </ReconciliationLink>
            <TransactionLink realmId={realmId} id={h.returnTransactionId}>
              Rückbuchung ansehen
            </TransactionLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** In the detail of a reconciliation: the text, the return's date and „Rückbuchung ansehen“. */
export function DetailReturnHint({ realmId, hint }: { readonly realmId: string; readonly hint: ReturnHintDto }) {
  return (
    <>
      <span className="block font-semibold">{RETURN_HINT_TEXT}</span>
      {'Rückbuchung vom '}
      <DateText value={hint.returnBookingDate} />
      {' · '}
      <TransactionLink realmId={realmId} id={hint.returnTransactionId}>
        Rückbuchung ansehen
      </TransactionLink>
    </>
  );
}

/**
 * Frage 1: „Zur Kenntnis genommen, Zuordnung bleibt“ ends the hint, stored and audited; the reconciliation stays as it
 * is. The other way to end it is „Zuordnung aufheben“ below (a release, §37.1). One click, no draft to lose.
 */
export function ReturnAcknowledgement(props: {
  readonly hint: ReturnHintDto;
  readonly stale: boolean;
  readonly acknowledge: (returnTransactionId: string) => Promise<unknown>;
  readonly onChanged: () => void;
}) {
  const [state, setState] = useState<'idle' | 'sending' | 'failed'>('idle');
  // mre-integration.md §47.3 rule 1: the form's changed inputs, or its request on the way, are the page's draft.
  useDraft(state === 'sending');
  const run = () => {
    setState('sending');
    props.acknowledge(props.hint.returnTransactionId).then(
      () => {
        setState('idle');
        props.onChanged();
      },
      () => setState('failed'),
    );
  };
  return (
    <section aria-labelledby="rueckbuchung" className="mt-4 rounded-card border border-border bg-surface p-6">
      <h2 id="rueckbuchung" className="text-section font-semibold">
        {RETURN_HINT_TEXT}
      </h2>
      <p className="mb-3 text-muted">Bleibt die Zuordnung richtig: Hinweis zur Kenntnis nehmen. Ist sie falsch: unten „Zuordnung aufheben“.</p>
      <button type="button" className={buttonClass} disabled={props.stale || state === 'sending'} onClick={run}>
        Zur Kenntnis genommen, Zuordnung bleibt
      </button>
      {state === 'failed' && <Notice tone="warning">Die Kenntnisnahme wurde nicht gespeichert. Bitte die Zuordnung neu laden und erneut versuchen.</Notice>}
    </section>
  );
}
