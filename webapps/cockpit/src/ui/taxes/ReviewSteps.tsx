import { useState, type ReactNode } from 'react';
import { reviewTaxClassification, type ReadClassification, type ReviewStep } from '../../api/tax-classifications';
import { checkReason } from '../../rent/reconciliation-rules';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { ReasonField } from '../forms/command-parts';
import { useDraftOf } from '../forms/draft-guard';
import { buttonClass, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { CLASSIFICATION_CHANGED, TaxCommandAnswer, useTaxCommand, type TaxCommands } from './tax-commands';

/**
 * The three review steps of a classification (taxation.md §57; amendment of 2026-12-25, VC-X-131 rule 7): „Einordnung
 * bestätigen“, „Als vom Steuerberater bestätigt erfassen“ and „Zur Prüfung markieren“. Each opens in place, „Weiter“
 * opens the Rückfrage naming what changes, and only „Ja, …“ sends, with the classification's `ETag` as `If-Match`. A
 * `412` keeps the draft and reads the classification and the view again; any other answer reads them again too.
 */

interface StepProps {
  readonly commands: TaxCommands;
  readonly read: ReadClassification;
  /** Unique on the page. */
  readonly id: string;
}

/** One step: its button, the fields in place, the Rückfrage and the answer. */
function StepFrame(props: {
  readonly id: string;
  readonly commands: TaxCommands;
  readonly openLabel: string;
  readonly title: string;
  readonly confirmLabel: string;
  readonly sendingLabel: string;
  readonly what: string;
  /** The fields, when the step has any. */
  readonly fields?: ReactNode;
  /** What the Rückfrage quotes. */
  readonly summary: ReactNode;
  /** The step's inputs: changed while open, they are the page's draft (§47.3 rule 1). */
  readonly draft: unknown;
  /** Whether the fields allow „Weiter“ (checked once pressed). */
  readonly check: () => boolean;
  readonly send: () => Promise<boolean>;
  /** Clears the fields after the change was recorded. */
  readonly onReset: () => void;
  readonly onTried: () => void;
}) {
  const [open, setOpen] = useState(false);
  const step = useConfirmStep<'step'>();
  const command = useTaxCommand<'step'>({
    settle: props.commands.settle,
    onAnswer: step.close,
    onChanged: () => {
      setOpen(false);
      props.onReset();
    },
  });
  useDraftOf(props.draft, { answered: command.stage.kind === 'done' ? command.stage : undefined, active: open });
  const answer = <TaxCommandAnswer stage={command.stage} what={props.what} staleText={CLASSIFICATION_CHANGED} />;
  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        {answer}
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
            {props.openLabel}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {answer}
      {props.fields !== undefined && (
        <fieldset disabled={step.asking !== undefined || command.sending} className="flex min-w-0 flex-col gap-2">
          {props.fields}
        </fieldset>
      )}
      {step.asking === 'step' ? (
        <ConfirmStep
          id={`${props.id}-frage`}
          level={4}
          title={props.title}
          confirmLabel={props.confirmLabel}
          sendingLabel={props.sendingLabel}
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('step', props.send)}
          onCancel={step.cancel}
        >
          {props.summary}
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('step')}
            type="button"
            className={buttonClass}
            onClick={() => {
              props.onTried();
              if (props.check()) step.ask('step');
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

const sendStep = (props: StepProps, step: ReviewStep) => () => reviewTaxClassification(props.commands.client, props.read, step);

/** `confirm`: `NEEDS_REVIEW` → `USER_CONFIRMED` (§57). */
export function ConfirmClassification(props: StepProps) {
  return (
    <StepFrame
      id={`${props.id}-bestaetigen`}
      commands={props.commands}
      openLabel="Einordnung bestätigen"
      title="Einordnung bestätigen?"
      confirmLabel="Ja, Einordnung bestätigen"
      sendingLabel="Wird bestätigt …"
      what="Nicht bestätigt"
      draft={null}
      summary={<p>Die Einordnung gilt danach als von Ihnen bestätigt. Sie bleibt im Verlauf sichtbar.</p>}
      check={() => true}
      send={sendStep(props, { kind: 'confirm' })}
      onReset={() => undefined}
      onTried={() => undefined}
    />
  );
}

/** `advisor-confirm` with the optional adviser Party and note (§57): a statement „laut Eingabe“, never checked by DE. */
export function AdvisorConfirmClassification(props: StepProps) {
  const [advisor, setAdvisor] = useState('');
  const [note, setNote] = useState('');
  const trimmed = note.trim();
  const choosable = props.commands.parties.filter((p) => p.status === 'ACTIVE');
  const nameOf = (partyId: string) => props.commands.parties.find((p) => p.partyId === partyId)?.displayName ?? `Person ${partyId.slice(0, 8)}`;
  const body = { ...(advisor === '' ? {} : { advisorPartyId: advisor }), ...(trimmed === '' ? {} : { note: trimmed }) };
  const id = `${props.id}-berater`;
  return (
    <StepFrame
      id={id}
      commands={props.commands}
      openLabel="Als vom Steuerberater bestätigt erfassen"
      title="Als vom Steuerberater bestätigt erfassen?"
      confirmLabel="Ja, so erfassen"
      sendingLabel="Wird erfasst …"
      what="Nicht erfasst"
      draft={{ advisor, note }}
      fields={
        <>
          <label htmlFor={`${id}-person`} className="font-semibold">
            Steuerberater (optional)
          </label>
          <select id={`${id}-person`} className={inputClass} value={advisor} onChange={(e) => setAdvisor(e.target.value)}>
            <option value="">Keine Angabe</option>
            {choosable.map((p) => (
              <option key={p.partyId} value={p.partyId}>
                {p.displayName}
              </option>
            ))}
          </select>
          <label htmlFor={`${id}-notiz`} className="font-semibold">
            Notiz (optional)
          </label>
          <textarea id={`${id}-notiz`} className={inputClass} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </>
      }
      summary={
        <>
          <p>Die Einordnung wird als vom Steuerberater bestätigt erfasst (laut Eingabe). DE prüft diese Angabe nicht.</p>
          {advisor !== '' && <p>{`Steuerberater: ${nameOf(advisor)}`}</p>}
          {trimmed !== '' && <p>{`Notiz: „${trimmed}“`}</p>}
        </>
      }
      check={() => true}
      send={sendStep(props, { kind: 'advisor-confirm', body })}
      onReset={() => {
        setAdvisor('');
        setNote('');
      }}
      onTried={() => undefined}
    />
  );
}

/** `mark-needs-review` with its required reason (§57). */
export function MarkNeedsReview(props: StepProps) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const trimmed = reason.trim();
  return (
    <StepFrame
      id={`${props.id}-pruefen`}
      commands={props.commands}
      openLabel="Zur Prüfung markieren"
      title="Zur Prüfung markieren?"
      confirmLabel="Ja, zur Prüfung markieren"
      sendingLabel="Wird markiert …"
      what="Nicht markiert"
      draft={reason}
      fields={<ReasonField id={`${props.id}-pruefen-grund`} value={reason} tried={tried} onChange={setReason} />}
      summary={
        <>
          <p>{`Grund: „${trimmed}“`}</p>
          <p>Der Posten gilt danach als zu prüfen und das Jahr als vorläufig.</p>
        </>
      }
      check={() => checkReason(reason) === undefined}
      send={sendStep(props, { kind: 'mark-needs-review', body: { reason: trimmed } })}
      onReset={() => {
        setReason('');
        setTried(false);
      }}
      onTried={() => setTried(true)}
    />
  );
}
