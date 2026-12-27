import { useState } from 'react';
import type { LoanAllocationSetDto, LoanDto, PartyDto } from '../../api/loans';
import type { ConfirmAnswer, CreateTaxConfirmationInputDto, TaxConfirmationDto } from '../../api/tax-confirmations';
import { checkReason } from '../../rent/reconciliation-rules';
import { formatBusinessDate } from '../../format/dates';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { ReasonField, VoidAction, type VoidLabels } from '../forms/command-parts';
import { CommandRefusal, useIntentCommand } from '../forms/form-parts';
import { financingRefusalText } from './financing-labels';
import { useDraftOf } from '../forms/draft-guard';

/**
 * The tax confirmation of an allocation set (Issue #409, step F4; api-design.md §41 amendment of 2026-12-23, rule 6;
 * taxation.md §58E Part 3): read, „Steuerlich bestätigen“ and „Bestätigung zurückziehen“, only on a multi-entry
 * `PURCHASE_PRICE` set. It is the user's own statement: it makes the item flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`
 * informative in the tax-year view and changes no figure. No text says „schriftlich“, and „Steuerberater“ appears only
 * when one is named.
 */

/** Rule 6: only a set by purchase prices with more than one entry takes a tax confirmation (§58E: `SINGLE_ENTRY`, `NOT_PURCHASE_PRICE`). */
export const needsTaxConfirmation = (set: LoanAllocationSetDto): boolean => set.basis === 'PURCHASE_PRICE' && set.allocations.length > 1;

export const OWN_STATEMENT_HINT =
  'Ihre eigene Angabe: Der Kaufpreisschlüssel dieses Satzes gibt die Nutzung und die steuerliche Zuordnung der Zinsen wieder. DE prüft das nicht.';

const WITHDRAW_LABELS: VoidLabels = {
  open: 'Bestätigung zurückziehen',
  confirm: 'Ja, Bestätigung zurückziehen',
  sending: 'Wird zurückgezogen …',
  what: 'Nicht zurückgezogen',
};

const berlinDay = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });

/** The day of a moment in Europe/Berlin (`confirmedAt`, `withdrawnAt`). */
const dayOf = (moment: string | null) => {
  const time = moment === null ? Number.NaN : Date.parse(moment);
  return Number.isNaN(time) ? 'unbekannt' : berlinDay.format(time);
};

const setDay = (set: LoanAllocationSetDto) => formatBusinessDate(set.validFrom) ?? set.validFrom;

export interface TaxConfirmationProps {
  readonly loan: LoanDto;
  readonly set: LoanAllocationSetDto;
  readonly confirmations: Loadable<readonly TaxConfirmationDto[]>;
  readonly onRetry: () => void;
  /** The Realm's Parties: the advisor's name, and the active ones to choose from. */
  readonly parties: readonly PartyDto[];
  readonly confirm: (body: CreateTaxConfirmationInputDto, key: string) => Promise<ConfirmAnswer>;
  readonly withdraw: (confirmation: TaxConfirmationDto, reason: string) => Promise<TaxConfirmationDto>;
  /** Reads the confirmations (and the Loan's views) again after every answer but a `412`. */
  readonly onSettled: () => void;
  readonly newKey: () => string;
}

export function TaxConfirmation(props: TaxConfirmationProps) {
  const { set, confirmations } = props;
  const headingId = `steuer-${set.allocationSetId}`;
  const nameOf = (partyId: string) => props.parties.find((p) => p.partyId === partyId)?.displayName ?? `Person ${partyId.slice(0, 8)}`;
  return (
    <section aria-labelledby={headingId} className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
      <h4 id={headingId} className="font-semibold">
        Steuerliche Bestätigung
      </h4>
      {confirmations.status === 'pending' ? (
        <LoadingState label="Bestätigungen werden geladen …" />
      ) : confirmations.status === 'error' ? (
        <ReadProblem error={confirmations.error} onRetry={props.onRetry} />
      ) : (
        <Confirmations {...props} items={confirmations.data} nameOf={nameOf} />
      )}
    </section>
  );
}

function Confirmations(props: TaxConfirmationProps & { readonly items: readonly TaxConfirmationDto[]; readonly nameOf: (partyId: string) => string }) {
  const active = props.items.find((c) => c.status === 'ACTIVE');
  const earlier = props.items.filter((c) => c.status !== 'ACTIVE');
  const offered = active === undefined && props.set.status === 'VALID' && props.loan.status !== 'VOID';
  // Rule 1, edge case 7: a `200` means „Bereits so erfasst.“. The re-read then shows the ACTIVE confirmation and the form
  // disappears, so the message lives here, above the condition.
  const [unchanged, setUnchanged] = useState(false);
  return (
    <>
      {unchanged && (
        <div role="status">
          <Notice tone="info">Bereits so erfasst.</Notice>
        </div>
      )}
      {active === undefined ? (
        <p className="text-muted">Noch nicht steuerlich bestätigt.</p>
      ) : (
        <div>
          <p>{`Steuerlich bestätigt am ${dayOf(active.confirmedAt)}: ${active.reason}`}</p>
          {active.advisorPartyId !== null && <p>{`Steuerberater: ${props.nameOf(active.advisorPartyId)}`}</p>}
          <VoidAction
            refusalText={financingRefusalText}
            id={`steuer-${active.confirmationId}-zurueck`}
            title={`Steuerliche Bestätigung der Zuordnung ab ${setDay(props.set)} zurückziehen?`}
            warning={<p>Die Zuordnung gilt danach wieder als steuerlich zu prüfen. Die Bestätigung bleibt unter „Frühere Bestätigungen“ sichtbar.</p>}
            send={(reason) => props.withdraw(active, reason).then((answer) => answer.version !== active.version)}
            onSettled={props.onSettled}
            labels={WITHDRAW_LABELS}
          />
        </div>
      )}
      {offered && <ConfirmForm {...props} onUnchanged={setUnchanged} />}
      {earlier.length > 0 && (
        <div>
          <h5 className="font-semibold">Frühere Bestätigungen</h5>
          <ul aria-label="Frühere Bestätigungen" className="flex flex-col gap-1">
            {earlier.map((c) => (
              <li key={c.confirmationId}>
                {`Bestätigt am ${dayOf(c.confirmedAt)}: ${c.reason}`}
                {c.advisorPartyId !== null && ` (Steuerberater: ${props.nameOf(c.advisorPartyId)})`}
                {`; zurückgezogen am ${dayOf(c.withdrawnAt)}: ${c.withdrawReason ?? ''}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** „Steuerlich bestätigen“: Grund (required), optional Steuerberater, the Rückfrage, one `Idempotency-Key` per intent. */
function ConfirmForm(props: TaxConfirmationProps & { readonly nameOf: (partyId: string) => string; readonly onUnchanged: (unchanged: boolean) => void }) {
  const id = `steuer-${props.set.allocationSetId}`;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [advisor, setAdvisor] = useState('');
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'confirm'>();
  const command = useIntentCommand({
    run: props.confirm,
    newKey: props.newKey,
    onDone: (answer: ConfirmAnswer) => {
      step.close();
      setOpen(false);
      setReason('');
      setAdvisor('');
      setTried(false);
      props.onUnchanged(!answer.created);
      props.onSettled();
    },
    onRefused: () => {
      step.close();
      props.onSettled();
    },
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf({ reason, advisor }, { answered: command.answered, active: open });
  const trimmed = reason.trim();
  const body: CreateTaxConfirmationInputDto = advisor === '' ? { reason: trimmed } : { reason: trimmed, advisorPartyId: advisor };
  const choosable = props.parties.filter((p) => p.status === 'ACTIVE');
  const refusal = command.refusal !== undefined && (
    <CommandRefusal
      refusalText={financingRefusalText}
      refusal={command.refusal}
      what="Nicht bestätigt"
      retryText="Ob die Bestätigung angekommen ist, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; sie entsteht nie doppelt."
      sending={command.sending}
      onRetry={command.retry}
    />
  );
  if (!open) {
    return (
      <div className="flex flex-col gap-3">
        {refusal}
        <div>
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              props.onUnchanged(false);
              setOpen(true);
            }}
          >
            Steuerlich bestätigen
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {refusal}
      <p className="text-muted">{OWN_STATEMENT_HINT}</p>
      <fieldset disabled={step.asking !== undefined || command.sending} className="flex min-w-0 flex-col gap-3">
        <ReasonField
          id={`${id}-grund`}
          value={reason}
          tried={tried}
          onChange={(value) => {
            setReason(value);
            command.changed();
          }}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`${id}-berater`} className="font-semibold">
            Steuerberater (optional)
          </label>
          <select
            id={`${id}-berater`}
            className={inputClass}
            value={advisor}
            onChange={(e) => {
              setAdvisor(e.target.value);
              command.changed();
            }}
          >
            <option value="">Keine Angabe</option>
            {choosable.map((p) => (
              <option key={p.partyId} value={p.partyId}>
                {p.displayName}
              </option>
            ))}
          </select>
        </div>
      </fieldset>
      {step.asking === 'confirm' ? (
        <ConfirmStep
          id={`${id}-frage`}
          level={4}
          title={`Zuordnung ab ${setDay(props.set)} steuerlich bestätigen?`}
          confirmLabel="Ja, steuerlich bestätigen"
          sendingLabel="Wird bestätigt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <p>{`Grund: „${trimmed}“`}</p>
          {advisor !== '' && <p>{`Steuerberater: ${props.nameOf(advisor)}`}</p>}
          <p className="mt-1">{OWN_STATEMENT_HINT}</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('confirm')}
            type="button"
            className={buttonClass}
            onClick={() => {
              setTried(true);
              if (checkReason(reason) === undefined) step.ask('confirm');
            }}
          >
            Weiter
          </button>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </div>
  );
}
