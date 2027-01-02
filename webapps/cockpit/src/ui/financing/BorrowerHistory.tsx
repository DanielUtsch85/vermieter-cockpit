import { useState, type FormEvent } from 'react';
import type { CreateBorrowerChangeInputDto } from '../../api/loan-commands';
import type { LoanBorrowerPeriodDto, LoanDto } from '../../api/loans';
import { changedBy } from '../../financing/loan-commands';
import { formatBusinessDate } from '../../format/dates';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, ReadProblem, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { VoidAction, type VoidLabels } from '../forms/command-parts';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { useDraftOf } from '../forms/draft-guard';
import { describeFieldError } from '../error-text';
import { financingRefusalText } from './financing-labels';
import { partiesOf, partyName, type FinancingNames } from './names';

/**
 * „Darlehensnehmer mit Datum“ (ui-guide.md §6.8; `api/financing.md` Amendment of 2027-01-01, VC-X-149; texts of
 * question 3, Go des Projektinhabers 2027-01-02, word for word): the list „Darlehensnehmer im Zeitverlauf“, one line per
 * period „ab {Datum}: {Namen}“ (a `VOID` one greyed, „ungültig“), „Wechsel aufheben“ on the latest change, and the
 * action „Darlehensnehmer wechseln“ with „Gültig ab“, „Darlehensnehmer“ and „Grund“, ending in the Rückfrage. The change
 * sends the Loan's ETag as `If-Match` and the `Idempotency-Key` of the intent; the void the period's `version`.
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const day = (value: string) => formatBusinessDate(value) ?? value;

const UNDO_LABELS: VoidLabels = {
  open: 'Wechsel aufheben',
  confirm: 'Ja, Wechsel aufheben',
  sending: 'Wird aufgehoben …',
  what: 'Nicht aufgehoben',
};

/** The date after which the overview names its borrowers, „Darlehensnehmer (ab {Datum})“: the latest VALID period's start when it is not the first's. */
export function borrowersSince(periods: readonly LoanBorrowerPeriodDto[]): string | undefined {
  const valid = periods.filter((p) => p.status === 'VALID');
  const first = valid[0];
  const latest = valid.at(-1);
  return first === undefined || latest === undefined || latest.validFrom === first.validFrom ? undefined : latest.validFrom;
}

/** The latest VALID period, when it is a change (not the first period): the one „Wechsel aufheben“ applies to. */
function undoable(periods: readonly LoanBorrowerPeriodDto[]): LoanBorrowerPeriodDto | undefined {
  const valid = periods.filter((p) => p.status === 'VALID');
  return valid.length > 1 ? valid.at(-1) : undefined;
}

export function BorrowerHistory(props: {
  readonly loan: LoanDto;
  readonly ifMatch: string;
  readonly periods: Loadable<readonly LoanBorrowerPeriodDto[]>;
  readonly names: FinancingNames;
  readonly onRetry: () => void;
  readonly create: (body: CreateBorrowerChangeInputDto, ifMatch: string, key: string) => Promise<LoanBorrowerPeriodDto>;
  readonly voidChange: (period: LoanBorrowerPeriodDto, reason: string) => Promise<LoanBorrowerPeriodDto>;
  readonly newKey: () => string;
  /** Reads the Loan and its lists again. */
  readonly onSettled: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { periods, loan } = props;
  const active = loan.status === 'ACTIVE';
  const namesOf = (ids: readonly string[]) => ids.map((id) => partyName(props.names, id) ?? id).join(', ');
  const latest = periods.status === 'success' ? undoable(periods.data) : undefined;
  return (
    <section aria-labelledby="darlehensnehmer-verlauf" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="darlehensnehmer-verlauf" className="text-section font-semibold">
        Darlehensnehmer im Zeitverlauf
      </h2>
      {periods.status === 'pending' ? (
        <LoadingState label="Darlehensnehmer werden geladen …" />
      ) : periods.status === 'error' ? (
        <ReadProblem error={periods.error} onRetry={props.onRetry} />
      ) : (
        <ol aria-label="Darlehensnehmer im Zeitverlauf" className="flex flex-col gap-2">
          {periods.data.map((period) => (
            <li key={period.borrowerPeriodId} className={period.status === 'VOID' ? 'text-muted' : undefined}>
              <span>{`ab ${day(period.validFrom)}: ${namesOf(period.borrowerPartyIds)}`}</span>
              {period.status === 'VOID' && <span className="ml-2">ungültig</span>}
              {active && latest !== undefined && period.borrowerPeriodId === latest.borrowerPeriodId && (
                <div className="mt-2">
                  <VoidAction
                    refusalText={financingRefusalText}
                    id={`wechsel-${period.borrowerPeriodId}-aufheben`}
                    title={`${UNDO_LABELS.open}?`}
                    warning={<p>{`ab ${day(period.validFrom)}: ${namesOf(period.borrowerPartyIds)}`}</p>}
                    labels={UNDO_LABELS}
                    send={(reason) => props.voidChange(period, reason).then((answer) => changedBy(period.version, answer.version))}
                    onSettled={props.onSettled}
                  />
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {active &&
        (open ? (
          <ChangeForm
            loan={loan}
            names={props.names}
            create={(body, key) => props.create(body, props.ifMatch, key)}
            newKey={props.newKey}
            onDone={() => {
              setOpen(false);
              props.onSettled();
            }}
            onClose={() => setOpen(false)}
          />
        ) : (
          <div>
            <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
              Darlehensnehmer wechseln
            </button>
          </div>
        ))}
    </section>
  );
}

type Control = 'validFrom' | 'borrowers' | 'reason';

const IDS: Readonly<Record<Control, string>> = {
  validFrom: 'wechsel-gueltig-ab',
  borrowers: 'wechsel-nehmer',
  reason: 'wechsel-grund',
};

const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  validFrom: 'validFrom',
  borrowerPartyIds: 'borrowers',
  'borrowerPartyIds.*': 'borrowers',
  reason: 'reason',
};

interface ChangeDraft {
  readonly validFrom: string;
  readonly borrowerPartyIds: readonly string[];
  readonly reason: string;
}

function ChangeForm(props: {
  readonly loan: LoanDto;
  readonly names: FinancingNames;
  readonly create: (body: CreateBorrowerChangeInputDto, key: string) => Promise<LoanBorrowerPeriodDto>;
  readonly newKey: () => string;
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const [form, setForm] = useState<ChangeDraft>(() => ({ validFrom: '', borrowerPartyIds: props.loan.borrowerPartyIds, reason: '' }));
  const step = useConfirmStep<'change'>();
  const command = useIntentCommand({
    run: props.create,
    newKey: props.newKey,
    onDone: () => {
      step.close();
      props.onDone();
    },
    onRefused: step.close,
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const server = boundFieldErrors(command.refusal?.error, SERVER_FIELDS);
  const borrowerErrors = (server.get('borrowers') ?? []).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}.`);
  const set = <K extends keyof ChangeDraft>(key: K, value: ChangeDraft[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    command.changed();
  };
  const body: CreateBorrowerChangeInputDto = { validFrom: form.validFrom, borrowerPartyIds: [...form.borrowerPartyIds], reason: form.reason.trim() };
  const nameOf = (id: string) => partyName(props.names, id) ?? id;
  // The Loan's own Parties stay choosable even when deactivated since; a new choice is among the active ones (§41.1).
  const choosable = partiesOf(props.names).filter((p) => p.status === 'ACTIVE' || props.loan.borrowerPartyIds.some((id) => same(id, p.partyId)));
  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (!command.sending) step.ask('change');
  };
  return (
    <form aria-label="Darlehensnehmer wechseln" noValidate onSubmit={ask} className="flex flex-col gap-4">
      <h3 className="font-semibold">Darlehensnehmer wechseln</h3>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusalText={financingRefusalText}
          refusal={command.refusal}
          what="Nicht gewechselt"
          retryText="Ob der Wechsel erfasst wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; der Wechsel entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
        />
      )}
      <fieldset disabled={step.asking !== undefined || command.sending} className="flex min-w-0 flex-col gap-4">
        <FormField
          id={IDS.validFrom}
          label="Gültig ab"
          problems={[]}
          server={server.get('validFrom')}
          render={(aria) => (
            <input
              id={IDS.validFrom}
              type="date"
              autoComplete="off"
              className={inputClass}
              value={form.validFrom}
              onChange={(e) => set('validFrom', e.target.value)}
              {...aria}
            />
          )}
        />
        <fieldset
          id={IDS.borrowers}
          className="flex min-w-0 flex-col gap-1"
          aria-describedby={borrowerErrors.length === 0 ? undefined : `${IDS.borrowers}-fehler`}
        >
          <legend className="font-semibold">Darlehensnehmer</legend>
          <ul aria-label="Personen als Darlehensnehmer" className="flex flex-col gap-1">
            {choosable.map((party) => (
              <li key={party.partyId}>
                <label className="flex min-h-touch items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.borrowerPartyIds.some((id) => same(id, party.partyId))}
                    onChange={(e) =>
                      set(
                        'borrowerPartyIds',
                        e.target.checked ? [...form.borrowerPartyIds, party.partyId] : form.borrowerPartyIds.filter((id) => !same(id, party.partyId)),
                      )
                    }
                  />
                  <span className="min-w-0 break-words">{party.displayName}</span>
                </label>
              </li>
            ))}
          </ul>
          {borrowerErrors.length > 0 && (
            <p id={`${IDS.borrowers}-fehler`} className="text-label text-danger-text">
              {borrowerErrors.join(' ')}
            </p>
          )}
        </fieldset>
        <FormField
          id={IDS.reason}
          label="Grund"
          problems={[]}
          server={server.get('reason')}
          render={(aria) => (
            <textarea id={IDS.reason} rows={2} className={inputClass} value={form.reason} onChange={(e) => set('reason', e.target.value)} {...aria} />
          )}
        />
      </fieldset>
      {step.asking === 'change' ? (
        <ConfirmStep
          id="wechsel-frage"
          title="Darlehensnehmer wechseln"
          confirmLabel="Ja, Darlehensnehmer wechseln"
          sendingLabel="Wird gesendet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <p className="mt-2">{`Ab ${day(form.validFrom)} sind die Darlehensnehmer ${body.borrowerPartyIds.map(nameOf).join(', ')}; Zinsen ab diesem Tag gehen an sie.`}</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('change')} type="submit" className={buttonClass} disabled={command.sending}>
            Angaben prüfen
          </button>
          <button type="button" className={secondaryButtonClass} onClick={props.onClose} disabled={command.sending}>
            Abbrechen
          </button>
        </div>
      )}
    </form>
  );
}
