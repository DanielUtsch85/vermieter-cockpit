import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import type { LoanPaymentProposalDto } from '../../api/loan-figures';
import {
  draftAsSpecialRepayment,
  draftFromLoanProposal,
  entryText,
  proposalFlagText,
  sourceText,
  specialRepaymentQuestion,
} from '../../financing/payment-proposal';
import { splitsEditable } from '../../transactions/split-draft';
import { endReasonText, PLAN_SOURCE } from '../financing/figure-labels';
import { MoneyText } from '../format';
import { IdText } from '../IdText';
import { buttonClass, ErrorState, LoadingState, Notice, secondaryButtonClass } from '../states';
import { categoryName, choosableLoans, loanChoiceText, type References } from './references';
import type { DraftSlot } from './SplitEditor';
import { inputClass } from '../forms/input-class';

/** What was read for which Loan and which version of the Transaction. */
type Read =
  | { readonly status: 'reading'; readonly loanId: string }
  | { readonly status: 'error'; readonly loanId: string; readonly error: unknown }
  | { readonly status: 'read'; readonly loanId: string; readonly proposal: LoanPaymentProposalDto; readonly applied: boolean };

/** „Als Sondertilgung buchen“: the Rückfrage for a Loan, then its outcome. */
type Special = { readonly stage: 'asked' | 'applied' | 'declined'; readonly loanId: string };

/** Refusals of `GET …/payment-proposal` (§41.5) beyond the general text: what they mean for this Transaction. */
function refusalText(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const reason = error.details?.['reason'];
  if (error.status === 404) return 'Das Darlehen oder die Buchung wurde in diesem Bestand nicht gefunden.';
  if (error.status !== 409) return undefined;
  if (reason === 'LOAN_NOT_ACTIVE') return 'Das Darlehen ist ungültig gesetzt; es nimmt keine Zahlung an.';
  if (reason === 'NOT_PROPOSABLE') return 'Einen Vorschlag gibt es nur für einen noch nicht bestätigten Ausgang.';
  if (reason === 'NO_SCHEDULE') {
    const end = error.details?.['endReason'];
    return `Der Tilgungsplan des Darlehens hat keine Zahlung${typeof end === 'string' ? ` (${endReasonText(end)})` : ''}. Bitte die Konditionen im Bereich „Finanzierung“ prüfen.`;
  }
  return typeof reason === 'string' ? `Der Server hat die Anfrage abgelehnt (${reason}).` : undefined;
}

/**
 * Finanzierung F3 (Issue #409; ui-guide.md §6.8, api-design.md §41.5): „Zinsen und Tilgung vorschlagen“ (Issue #420) for an
 * unconfirmed outflow. The user chooses the Loan; the button reads `GET /loans/{id}/payment-proposal?transactionId=` and
 * puts its splits into the split editor's draft, as the rent proposal does: nothing is saved before „Aufteilung
 * speichern“, nothing is confirmed (§6.8: „keine unbeaufsichtigte Split-/Confirm-Kette“). Shown beside it: the source
 * (purpose text or plan), the matched plan entry, the plan's split as the counter-check, `unallocated` and every flag.
 */
export function LoanProposal(props: {
  readonly slot: DraftSlot;
  readonly references: References;
  readonly load: (loanId: string, signal: AbortSignal) => Promise<LoanPaymentProposalDto>;
}) {
  const t = props.slot.transaction;
  const [chosen, setChosen] = useState('');
  const [read, setRead] = useState<Read | undefined>(undefined);
  const [special, setSpecial] = useState<Special | undefined>(undefined);
  const request = useRef<AbortController | undefined>(undefined);
  const slot = useRef(props.slot);
  slot.current = props.slot;
  useEffect(() => () => request.current?.abort(), []);
  if (t.direction !== 'OUTFLOW' || !splitsEditable(t.status) || props.references.loans === undefined) return null;

  const loans = choosableLoans(props.references);
  // One Loan in the Realm is chosen already; with several the user picks one (never a guess).
  const loanId = chosen !== '' ? chosen : loans.length === 1 ? (loans[0]?.loanId ?? '') : '';
  const propose = () => {
    if (loanId === '' || props.slot.disabled || read?.status === 'reading') return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setRead({ status: 'reading', loanId });
    props.load(loanId, controller.signal).then(
      (proposal) => {
        if (controller.signal.aborted) return;
        const current = slot.current;
        const rows = draftFromLoanProposal(proposal, current.transaction.amount, () => '');
        const applied = rows !== undefined && !current.disabled;
        if (applied) current.apply((newKey) => draftFromLoanProposal(proposal, current.transaction.amount, newKey));
        setRead({ status: 'read', loanId, proposal, applied });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setRead({ status: 'error', loanId, error });
      },
    );
  };

  return (
    <section aria-labelledby="darlehenszahlung" className="flex flex-col gap-3 rounded-card border border-border p-4">
      <h3 id="darlehenszahlung" className="font-semibold">
        Darlehensrate
      </h3>
      <p className="text-muted">
        Für die Rate eines Darlehens: DE schlägt Zinsen und Tilgung aus dem Verwendungszweck oder dem Tilgungsplan vor. Übernommen wird nur in den Entwurf;
        gespeichert wird erst mit „Aufteilung speichern“, bestätigt erst mit „Buchung bestätigen“.
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="vorschlag-darlehen" className="text-label text-muted">
            Darlehen
          </label>
          <select
            id="vorschlag-darlehen"
            className={inputClass}
            value={loanId}
            disabled={props.slot.disabled}
            onChange={(event) => {
              setChosen(event.target.value);
              setRead(undefined);
              setSpecial(undefined);
            }}
          >
            <option value="">Darlehen wählen</option>
            {loans.map((loan) => (
              <option key={loan.loanId} value={loan.loanId}>
                {loanChoiceText(loan, props.references)}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className={secondaryButtonClass} disabled={loanId === '' || props.slot.disabled || read?.status === 'reading'} onClick={propose}>
          Zinsen und Tilgung vorschlagen
        </button>
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={loanId === '' || props.slot.disabled}
          onClick={() => setSpecial({ stage: 'asked', loanId })}
        >
          Als Sondertilgung buchen
        </button>
      </div>
      {props.references.loans.status === 'pending' && <LoadingState label="Darlehen werden geladen …" />}
      {props.references.loans.status === 'error' && <ErrorState error={props.references.loans.error} />}
      {props.references.loans.status === 'success' && loans.length === 0 && (
        <p className="text-muted">Im Bestand gibt es kein wählbares Darlehen; Darlehen entstehen im Bereich „Finanzierung“.</p>
      )}
      {read?.status === 'reading' && <LoadingState label="Vorschlag für Zinsen und Tilgung wird gelesen …" />}
      {read?.status === 'error' && (
        <ErrorState error={read.error}>{refusalText(read.error) !== undefined && <p className="mt-2">{refusalText(read.error)}</p>}</ErrorState>
      )}
      {read?.status === 'read' && <ProposalView proposal={read.proposal} applied={read.applied} references={props.references} />}
      {special?.stage === 'asked' && (
        <SpecialRepaymentAsk
          transaction={t}
          loanId={special.loanId}
          references={props.references}
          disabled={props.slot.disabled}
          onYes={() => {
            const chosenLoan = special.loanId;
            props.slot.apply((newKey) => draftAsSpecialRepayment(chosenLoan, slot.current.transaction.amount, newKey));
            setSpecial({ stage: 'applied', loanId: chosenLoan });
          }}
          onNo={() => setSpecial({ stage: 'declined', loanId: special.loanId })}
        />
      )}
      {(special?.stage === 'applied' || special?.stage === 'declined') && (
        <div role="status">
          <Notice tone="info">
            {special.stage === 'applied'
              ? 'Als Sondertilgung in den Entwurf übernommen. Noch ist nichts gespeichert: „Aufteilung speichern“ sendet die Aufteilung.'
              : 'Nicht übernommen; der Entwurf ist unverändert.'}
          </Notice>
        </div>
      )}
    </section>
  );
}

function ProposalView(props: { readonly proposal: LoanPaymentProposalDto; readonly applied: boolean; readonly references: References }) {
  const p = props.proposal;
  const entry = p.scheduleEntry;
  return (
    <div className="flex flex-col gap-3">
      <dl aria-label="Zahlungsvorschlag" className="grid gap-x-4 gap-y-1 sm:grid-cols-[14rem_1fr]">
        <dt className="text-muted">Herkunft</dt>
        <dd className="min-w-0 break-words">{sourceText(p.source, p.purposeFormat)}</dd>
        <dt className="text-muted">Planeintrag</dt>
        <dd className="min-w-0 break-words">
          {`${entryText(entry)}: Rate `}
          <MoneyText money={entry.payment} />
          {', Restschuld vorher '}
          <MoneyText money={entry.balanceBefore} />
        </dd>
        <dt className="text-muted">Aufteilung laut Plan (Gegenprobe)</dt>
        <dd className="min-w-0 break-words">
          {'Zinsen '}
          <MoneyText money={p.scheduleSplit.interest} />
          {', Tilgung '}
          <MoneyText money={p.scheduleSplit.principal} />
          <span className="block text-label text-muted">{PLAN_SOURCE}</span>
        </dd>
      </dl>
      <ul aria-label="Vorgeschlagene Teilbeträge" className="flex flex-col gap-1">
        {p.splits.map((split) => (
          <li key={split.financialCategoryCode} className="flex flex-wrap justify-between gap-x-4">
            <IdText name={categoryName(props.references, split.financialCategoryCode)} id={split.financialCategoryCode} missing="Unbekannte Kategorie" />
            <MoneyText money={split.amount} />
          </li>
        ))}
        <li className="flex flex-wrap justify-between gap-x-4 font-semibold">
          <span>Nicht zugeordneter Rest</span>
          <MoneyText money={p.unallocated} />
        </li>
      </ul>
      {p.unallocated.amount !== '0.00' && <p className="text-muted">Der Rest wird als eigene Zeile ohne Kategorie übernommen; bitte selbst zuordnen.</p>}
      {/* One style for the card (Issue #420 point 4): each flag a warning `Notice`, the outcome an info or warning one. */}
      {p.flags.length > 0 && (
        <ul aria-label="Hinweise zum Vorschlag" className="flex flex-col gap-2">
          {p.flags.map((flag, i) => (
            <li key={i}>
              <Notice tone="warning">{proposalFlagText(flag, entry.payment).text}</Notice>
            </li>
          ))}
        </ul>
      )}
      <div role="status">
        {props.applied ? (
          <Notice tone="info">Vorschlag in den Entwurf übernommen. Noch ist nichts gespeichert: „Aufteilung speichern“ sendet die Aufteilung.</Notice>
        ) : (
          <Notice tone="warning">Der Vorschlag passt nicht zum Betrag dieser Buchung oder der Entwurf ist gerade gesperrt; er wurde nicht übernommen.</Notice>
        )}
      </div>
    </div>
  );
}

/**
 * The Rückfrage of „Als Sondertilgung buchen“ (VC-X-164; ui-guide.md §6.8; Entscheidung des Projektinhabers, 2026-12-31,
 * question 9, the confirmation adapted to question 1): the decided sentence with the amount and the value date (without
 * one the booking date, question 11), the Loan and the one split it puts into the draft. „Ja“ fills the draft only; it
 * is saved with „Aufteilung speichern“ and counts once the booking is confirmed (§41.5), never by itself (§6.8).
 */
function SpecialRepaymentAsk(props: {
  readonly transaction: DraftSlot['transaction'];
  readonly loanId: string;
  readonly references: References;
  readonly disabled: boolean;
  readonly onYes: () => void;
  readonly onNo: () => void;
}) {
  const t = props.transaction;
  const loan = choosableLoans(props.references).find((l) => l.loanId === props.loanId);
  const fits = draftAsSpecialRepayment(props.loanId, t.amount, () => '') !== undefined;
  return (
    <div role="group" aria-label="Als Sondertilgung buchen?" className="flex flex-col gap-3 rounded-card border border-border p-4">
      <p className="font-semibold">Als Sondertilgung buchen?</p>
      <p>{specialRepaymentQuestion(t)}</p>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[14rem_1fr]">
        <dt className="text-muted">Darlehen</dt>
        <dd className="min-w-0 break-words">{loan === undefined ? props.loanId : loanChoiceText(loan, props.references)}</dd>
        <dt className="text-muted">Teilbetrag</dt>
        <dd className="min-w-0 break-words">
          <IdText name={categoryName(props.references, 'LOAN_PRINCIPAL')} id="LOAN_PRINCIPAL" missing="Unbekannte Kategorie" />
          {': '}
          <MoneyText money={t.amount} />
        </dd>
      </dl>
      <p className="text-label text-muted">
        Der ganze Betrag wird Tilgung dieses Darlehens, ohne Zinsanteil. Übernommen wird nur in den Entwurf; gespeichert wird erst mit „Aufteilung speichern“,
        gezählt erst mit „Buchung bestätigen“.
      </p>
      {!fits && <Notice tone="warning">Der Betrag dieser Buchung ist nicht lesbar; er wird nicht übernommen.</Notice>}
      <div className="flex flex-wrap gap-4">
        {fits && (
          <button type="button" className={buttonClass} disabled={props.disabled} onClick={props.onYes}>
            Ja, in den Entwurf übernehmen
          </button>
        )}
        <button type="button" className={secondaryButtonClass} onClick={props.onNo}>
          {fits ? 'Nein' : 'Schließen'}
        </button>
      </div>
    </div>
  );
}
