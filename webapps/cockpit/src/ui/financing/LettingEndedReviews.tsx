import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import type { LoanLettingEndedProposalDto, ProposalInputs } from '../../api/loan-reviews';
import type { LoanDetailDto, PageDto } from '../../api/loans';
import type { PropertyReferenceDto } from '../../api/transactions';
import { proposed, ratioPercent } from '../../financing/letting-ended';
import { formatBusinessDate } from '../../format/dates';
import { parseAmountInput } from '../../transactions/split-amount';
import { describeFieldError } from '../error-text';
import { MoneyText } from '../format';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { buttonClass, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { reviewText } from './financing-labels';
import { DataRow, FormField } from '../forms/form-parts';
import { propertyNameIn } from './names';

type Review = LoanDetailDto['reviews'][number];

const day = (value: string) => formatBusinessDate(value) ?? value;

/** What the overview's actions hand to the Zuordnung tab: the date only, or the proposal read (rule 2's prefill). */
export type ReviewIntent =
  { readonly kind: 'DATE'; readonly lettingEndedOn: string } | { readonly kind: 'PROPOSAL'; readonly answer: LoanLettingEndedProposalDto };

/**
 * The reviews of a Loan on its Überblick (api-design.md, financing amendment of 2026-12-23, VC-X-121 rule 1; decided
 * question 1): an open review is a notice (no error) with two actions, a resolved one a neutral line with a link to its
 * set; none shows nothing. The actions that write (prepare a set) are offered only while the Loan is `ACTIVE`.
 */
export function LettingEndedReviews(props: {
  readonly loan: LoanDetailDto;
  readonly properties: Loadable<PageDto<PropertyReferenceDto>>;
  readonly setHref: (allocationSetId: string) => string;
  readonly read: (inputs: ProposalInputs) => Promise<LoanLettingEndedProposalDto>;
  readonly onPrepare: (intent: ReviewIntent) => void;
}) {
  const { reviews } = props.loan;
  if (reviews.length === 0) return null;
  const name = (id: string) => propertyNameIn(props.properties, id) ?? `Objekt ${id}`;
  return (
    <section aria-label="Prüfhinweise" className="flex flex-col gap-3">
      {reviews.map((r) =>
        r.open ? (
          <OpenReview key={`${r.code}-${r.propertyReferenceId}`} review={r} name={name(r.propertyReferenceId)} {...props} />
        ) : (
          <p key={`${r.code}-${r.propertyReferenceId}`} className="rounded-card border border-border bg-surface p-4 text-text">
            {`Vermietungsende ${day(r.lettingEndedOn)} (${name(r.propertyReferenceId)}): geprüft, `}
            {r.resolvedBySetId === null ? (
              `Satz ab ${day(r.lettingEndedOn)}`
            ) : (
              <Link href={props.setHref(r.resolvedBySetId)}>{`Satz ab ${day(r.lettingEndedOn)}`}</Link>
            )}
          </p>
        ),
      )}
    </section>
  );
}

function OpenReview(props: {
  readonly review: Review;
  readonly name: string;
  readonly loan: LoanDetailDto;
  readonly read: (inputs: ProposalInputs) => Promise<LoanLettingEndedProposalDto>;
  readonly onPrepare: (intent: ReviewIntent) => void;
}) {
  const { review: r } = props;
  const [open, setOpen] = useState(false);
  const text = reviewText(r.code);
  const writes = props.loan.status === 'ACTIVE';
  return (
    <div role="status">
      <Notice tone="info">
        <p className="font-semibold">{text ?? `Prüfhinweis ${r.code}`}</p>
        <p>{props.name}</p>
        <p>{`Vermietungsende: ${day(r.lettingEndedOn)}`}</p>
        {text !== undefined && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={secondaryButtonClass} aria-expanded={open} onClick={() => setOpen(!open)}>
              Vorschlag zur Zinsquote
            </button>
            {writes && (
              <button type="button" className={secondaryButtonClass} onClick={() => props.onPrepare({ kind: 'DATE', lettingEndedOn: r.lettingEndedOn })}>
                {`Satz ab ${day(r.lettingEndedOn)} erfassen`}
              </button>
            )}
          </div>
        )}
        {open && text !== undefined && <ProposalPanel review={r} writes={writes} read={props.read} onPrepare={props.onPrepare} />}
      </Notice>
    </div>
  );
}

type PanelRead =
  | { readonly status: 'idle' }
  | { readonly status: 'pending' }
  | { readonly status: 'error'; readonly error: unknown }
  | { readonly status: 'success'; readonly data: LoanLettingEndedProposalDto };

/**
 * „Vorschlag zur Zinsquote“ (rule 2; decided question 2): two inputs kept only while the panel is open (not stored, not in
 * the URL), the read, and the figures as the backend answers them. The ratio is shown, never applied: „Als Satz ab
 * {Datum} vorbereiten“ only fills the Zuordnung tab's form; nothing is sent from here.
 */
function ProposalPanel(props: {
  readonly review: Review;
  readonly writes: boolean;
  readonly read: (inputs: ProposalInputs) => Promise<LoanLettingEndedProposalDto>;
  readonly onPrepare: (intent: ReviewIntent) => void;
}) {
  const { review: r } = props;
  const base = `vorschlag-${r.propertyReferenceId}`;
  const [proceeds, setProceeds] = useState('');
  const [asOf, setAsOf] = useState(r.lettingEndedOn);
  const [tried, setTried] = useState(false);
  const [read, setRead] = useState<PanelRead>({ status: 'idle' });
  const amount = proceeds.trim() === '' ? undefined : parseAmountInput(proceeds);
  const proceedsProblem = tried && (amount === undefined || !amount.ok) ? ['Bitte einen Betrag ab 0 eingeben, etwa 150.000,00.'] : [];
  const asOfProblem = tried && (asOf === '' || asOf < r.lettingEndedOn) ? [`Nicht vor dem Vermietungsende (${day(r.lettingEndedOn)}).`] : [];
  const fields = read.status === 'error' && read.error instanceof ApiError && read.error.status === 400 ? read.error.fields : [];
  const serverOf = (field: string) => fields.filter((entry) => entry.field === field);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (amount === undefined || !amount.ok || asOf === '' || asOf < r.lettingEndedOn || read.status === 'pending') return;
    setRead({ status: 'pending' });
    props.read({ propertyReferenceId: r.propertyReferenceId, usableProceeds: amount.amount, asOf }).then(
      (data) => setRead({ status: 'success', data }),
      (error: unknown) => setRead({ status: 'error', error }),
    );
  };
  return (
    <div className="mt-3 flex flex-col gap-3 border-t border-border pt-3">
      <form aria-label="Vorschlag zur Zinsquote" noValidate onSubmit={submit} className="flex flex-col gap-3">
        <FormField
          id={`${base}-erloes`}
          label="Einsetzbarer Erlös"
          hint="In Euro, etwa 150.000,00. Wird nicht gespeichert."
          problems={proceedsProblem}
          server={serverOf('usableProceeds')}
          render={(aria) => (
            <input
              id={`${base}-erloes`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className={inputClass}
              value={proceeds}
              onChange={(e) => setProceeds(e.target.value)}
              {...aria}
            />
          )}
        />
        <FormField
          id={`${base}-tag`}
          label="Tag der Verwendung"
          hint="Standard: das Vermietungsende."
          problems={asOfProblem}
          server={serverOf('asOf')}
          render={(aria) => (
            <input
              id={`${base}-tag`}
              type="date"
              className={inputClass}
              value={asOf}
              min={r.lettingEndedOn}
              onChange={(e) => setAsOf(e.target.value)}
              {...aria}
            />
          )}
        />
        <div>
          <button type="submit" className={buttonClass} disabled={read.status === 'pending'}>
            {read.status === 'pending' ? 'Vorschlag wird gelesen …' : 'Vorschlag lesen'}
          </button>
        </div>
      </form>
      <p>Der Vorschlag wird nicht übernommen. Erfassen Sie den Satz selbst; DE speichert nichts.</p>
      {read.status === 'error' && <PanelProblem error={read.error} />}
      {read.status === 'success' && <ProposalFigures answer={read.data} writes={props.writes} onPrepare={props.onPrepare} />}
    </div>
  );
}

function PanelProblem({ error }: { readonly error: unknown }) {
  if (error instanceof ApiError && error.status === 404)
    return <p className="text-danger-text">Für dieses Objekt kennt DE kein Vermietungsende mehr. Bitte die Seite neu laden.</p>;
  if (error instanceof ApiError && error.status === 400) {
    const unbound = error.fields.filter((entry) => entry.field !== 'usableProceeds' && entry.field !== 'asOf');
    return (
      <p className="text-danger-text">
        {['Der Server hat die Eingaben abgelehnt.', ...unbound.map((entry) => `${describeFieldError(entry).name}: ${describeFieldError(entry).text}.`)].join(
          ' ',
        )}
      </p>
    );
  }
  return <p className="text-danger-text">Der Vorschlag konnte nicht gelesen werden. Bitte erneut versuchen.</p>;
}

function ProposalFigures(props: {
  readonly answer: LoanLettingEndedProposalDto;
  readonly writes: boolean;
  readonly onPrepare: (intent: ReviewIntent) => void;
}) {
  const a = props.answer;
  const p = a.proposal;
  const what = proposed(a);
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Vorschlag">
        <dl className="divide-y divide-border">
          <DataRow label="Restschuld am Tag vor dem Vermietungsende">
            {a.remainingDebtAtEnd === null ? <span className="text-muted">nicht verfügbar</span> : <MoneyText money={a.remainingDebtAtEnd} />}
          </DataRow>
          <DataRow label="Kaufpreis laut Erwerb, nur zur Information">
            {a.salePrice === null ? <span className="text-muted">nicht erfasst</span> : <MoneyText money={a.salePrice} />}
          </DataRow>
          {p !== null && (
            <>
              <DataRow label="Nicht ablösbar">
                <MoneyText money={p.notRepayableDebt} />
              </DataRow>
              <DataRow label="Restschuld am Tag der Verwendung">
                <MoneyText money={p.continuedDebt} />
              </DataRow>
            </>
          )}
          <DataRow label="Zinsquote">
            {what.kind === 'RATIO' ? (
              <span className="font-mono tabular-nums">{`${what.ratio} (${ratioPercent(what.ratio) ?? '?'})`}</span>
            ) : what.kind === 'FULLY_REPAYABLE' ? (
              'vollständig ablösbar: kein vermietungsbezogener Anteil'
            ) : (
              <span className="text-muted">keine Quote</span>
            )}
          </DataRow>
        </dl>
      </div>
      {props.writes && what.kind !== 'NONE' && (
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => props.onPrepare({ kind: 'PROPOSAL', answer: a })}>
            {`Als Satz ab ${day(a.lettingEndedOn)} vorbereiten`}
          </button>
        </div>
      )}
    </div>
  );
}
