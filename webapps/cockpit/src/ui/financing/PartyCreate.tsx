import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { CreatePartyInputDto, PartyDto } from '../../api/parties';
import { checkParty, EMPTY_PARTY_FORM, PARTY_TYPES, type PartyForm, type PartyProblem, type PartyType } from '../../financing/party-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { secondaryButtonClass } from '../states';
import { inputClass } from '../transactions/SplitRows';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from './form-parts';

/**
 * „Person anlegen“ inside „Darlehen anlegen“ (Issue #409; Entscheidung des Projektinhabers, 2026-12-06: „Person anlegen:
 * ja“, eine Rückfrage, nur Name und Art): a slim part in place, opened from the lender or the borrower picker, so a new
 * Realm without Parties comes to a Loan without any API call. It asks only what `POST /parties` needs to name the Party
 * (api-design.md §19.1; party-draft.ts), checks what it can know, asks before it sends (ConfirmStep) and sends with the
 * `Idempotency-Key` of the intent (`useIntentCommand`, as the forms of F1). The server's field errors are bound to the
 * inputs. It is no `<form>`: it sits inside the Loan's form, so Enter in one of its inputs checks this part and never
 * submits the Loan.
 */

export type PartyRole = 'Kreditgeber' | 'Darlehensnehmer';

type Control = 'type' | 'firstName' | 'lastName' | 'legalName';

const PARTY_TYPE_TEXT: Readonly<Record<PartyType, string>> = { PERSON: 'Person', ORGANIZATION: 'Organisation' };

export const PARTY_PROBLEM_TEXTS: Readonly<Record<PartyProblem, string>> = {
  TYPE_MISSING: 'Bitte wählen: Person oder Organisation.',
  FIRST_NAME_TOO_LONG: 'Höchstens 200 Zeichen.',
  LAST_NAME_MISSING: 'Bitte den Nachnamen angeben.',
  LAST_NAME_TOO_LONG: 'Höchstens 200 Zeichen.',
  NAME_TOO_LONG: 'Vorname und Nachname zusammen höchstens 200 Zeichen.',
  LEGAL_NAME_MISSING: 'Bitte den Namen der Organisation angeben.',
  LEGAL_NAME_TOO_LONG: 'Höchstens 200 Zeichen.',
};

const PROBLEM_CONTROL: Readonly<Record<PartyProblem, Control>> = {
  TYPE_MISSING: 'type',
  FIRST_NAME_TOO_LONG: 'firstName',
  LAST_NAME_MISSING: 'lastName',
  LAST_NAME_TOO_LONG: 'lastName',
  NAME_TOO_LONG: 'lastName',
  LEGAL_NAME_MISSING: 'legalName',
  LEGAL_NAME_TOO_LONG: 'legalName',
};

/** `details.fields` of §19.1; `displayName` is made from the last name (a person) or the legal name (an organization). */
const serverFields = (partyType: PartyType | ''): Readonly<Record<string, Control>> => ({
  partyType: 'type',
  firstName: 'firstName',
  lastName: 'lastName',
  legalName: 'legalName',
  displayName: partyType === 'ORGANIZATION' ? 'legalName' : 'lastName',
});

export function PartyCreatePanel(props: {
  /** Unique on the page: the ids of the inputs start with it. */
  readonly id: string;
  /** The picker that opened the part; the new Party is chosen there. */
  readonly role: PartyRole;
  readonly create: (body: CreatePartyInputDto, key: string) => Promise<PartyDto>;
  readonly newKey: () => string;
  readonly onCreated: (party: PartyDto) => void;
  readonly onCancel: () => void;
}) {
  const [form, setForm] = useState<PartyForm>(EMPTY_PARTY_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({ run: props.create, newKey: props.newKey, onDone: props.onCreated, onRefused: step.close });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const checked = checkParty(form);
  const server = boundFieldErrors(command.refusal?.error, serverFields(form.partyType));
  const problems = (control: Control) =>
    tried && !checked.ok ? checked.problems.filter((p) => PROBLEM_CONTROL[p] === control).map((p) => PARTY_PROBLEM_TEXTS[p]) : [];
  const set = <K extends keyof PartyForm>(key: K, value: PartyForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    command.changed();
  };
  const ask = () => {
    setTried(true);
    if (checked.ok && !command.sending) step.ask('create');
  };
  // Enter in an input of this part checks it; it must not submit the Loan's form around it.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    ask();
  };
  const locked = step.asking !== undefined || command.sending;
  const ids = { type: `${props.id}-art`, firstName: `${props.id}-vorname`, lastName: `${props.id}-nachname`, legalName: `${props.id}-name` };
  const text = (control: 'firstName' | 'lastName' | 'legalName', label: string, hint?: string) => (
    <FormField
      id={ids[control]}
      label={label}
      {...(hint === undefined ? {} : { hint })}
      problems={problems(control)}
      server={server.get(control)}
      render={(aria) => (
        <input
          id={ids[control]}
          type="text"
          autoComplete="off"
          className={inputClass}
          value={form[control]}
          onChange={(e) => set(control, e.target.value)}
          {...aria}
        />
      )}
    />
  );
  const body = checked.ok ? checked.body : undefined;

  return (
    <section aria-labelledby={`${props.id}-titel`} className="flex min-w-0 flex-col gap-3 rounded-card border border-border p-4" onKeyDown={onKeyDown}>
      <h3 id={`${props.id}-titel`} ref={heading} tabIndex={-1} className="font-semibold">
        {`Person anlegen (${props.role})`}
      </h3>
      <p className="text-label text-muted">
        {`Nur Art und Name. Die neue Person wird danach als ${props.role} gewählt. Weitere Angaben folgen mit dem Bereich „Personen“.`}
      </p>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Keine Person angelegt"
          retryText="Ob die Person angelegt wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; die Person entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
        />
      )}
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-3">
        <FormField
          id={ids.type}
          label="Art"
          hint="Lässt sich später nicht ändern."
          problems={problems('type')}
          server={server.get('type')}
          render={(aria) => (
            <select id={ids.type} className={inputClass} value={form.partyType} onChange={(e) => set('partyType', e.target.value as PartyType | '')} {...aria}>
              <option value="">Bitte wählen</option>
              {PARTY_TYPES.map((partyType) => (
                <option key={partyType} value={partyType}>
                  {PARTY_TYPE_TEXT[partyType]}
                </option>
              ))}
            </select>
          )}
        />
        {form.partyType === 'PERSON' && (
          <>
            {text('firstName', 'Vorname (optional)')}
            {text('lastName', 'Nachname')}
          </>
        )}
        {form.partyType === 'ORGANIZATION' && text('legalName', 'Name der Organisation', 'Der Name laut Register oder Vertrag, z. B. „Testbank Nord eG“.')}
      </fieldset>
      {step.asking === 'create' && body !== undefined ? (
        <ConfirmStep
          id={`${props.id}-frage`}
          level={4}
          title="Person jetzt anlegen?"
          confirmLabel="Person jetzt anlegen"
          sendingLabel="Person wird angelegt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Art: ${PARTY_TYPE_TEXT[body.partyType]}`}</li>
            <li>{`Name: ${body.displayName}`}</li>
          </ul>
          <p className="mt-2">{`Die Person wird als „Aktiv“ angelegt und als ${props.role} gewählt. Die Art lässt sich danach nicht ändern.`}</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('create')} type="button" className={secondaryButtonClass} disabled={command.sending} onClick={ask}>
            Person prüfen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={command.sending} onClick={props.onCancel}>
            Abbrechen
          </button>
        </div>
      )}
    </section>
  );
}
