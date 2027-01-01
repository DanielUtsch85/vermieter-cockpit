import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { CreatePartyInputDto, PartyDto } from '../../api/parties';
import { checkParty, EMPTY_PARTY_FORM, PARTY_TYPES, type PartyForm, type PartyProblem, type PartyType } from '../../financing/party-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { financingRefusalText } from './financing-labels';
import { useDraftOf } from '../forms/draft-guard';

/**
 * „Person anlegen“ inside „Darlehen anlegen“ (Issue #409; Entscheidung des Projektinhabers, 2026-12-06: „Person anlegen:
 * ja“, eine Rückfrage, nur Name und Art): a slim part in place, opened from the lender or the borrower picker, so a new
 * Realm without Parties comes to a Loan without any API call. It asks only what `POST /parties` requires: „Art“ and one
 * field „Name“ (zu #413: „1 einzelnes Feld Name“; api-design.md §19.1; party-draft.ts), checks what it can know, asks before it sends (ConfirmStep) and sends with the
 * `Idempotency-Key` of the intent (`useIntentCommand`, as the forms of F1). The server's field errors are bound to the
 * inputs. It is no `<form>`: it sits inside the Loan's form, so Enter in one of its inputs checks this part and never
 * submits the Loan. The page „Personen“ uses the same part without a role (api-design §19.2 rule 3, VC-X-167: „Person
 * anlegen“ with the same form and fields); the new Party is then not chosen anywhere.
 */

export type PartyRole = 'Kreditgeber' | 'Darlehensnehmer' | 'Käufer';

type Control = 'type' | 'name';

const PARTY_TYPE_TEXT: Readonly<Record<PartyType, string>> = { PERSON: 'Person', ORGANIZATION: 'Organisation' };

export const PARTY_PROBLEM_TEXTS: Readonly<Record<PartyProblem, string>> = {
  TYPE_MISSING: 'Bitte wählen: Person oder Organisation.',
  NAME_MISSING: 'Bitte den Namen angeben.',
  NAME_TOO_LONG: 'Höchstens 200 Zeichen.',
};

const PROBLEM_CONTROL: Readonly<Record<PartyProblem, Control>> = { TYPE_MISSING: 'type', NAME_MISSING: 'name', NAME_TOO_LONG: 'name' };

/** `details.fields` of §19.1: the type to „Art“, every name of the Party to the one field „Name“ (only `displayName` is sent). */
const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  partyType: 'type',
  displayName: 'name',
  firstName: 'name',
  lastName: 'name',
  legalName: 'name',
};

export function PartyCreatePanel(props: {
  /** Unique on the page: the ids of the inputs start with it. */
  readonly id: string;
  /** The picker that opened the part; the new Party is chosen there. None on the page „Personen“. */
  readonly role?: PartyRole;
  readonly create: (body: CreatePartyInputDto, key: string) => Promise<PartyDto>;
  readonly newKey: () => string;
  readonly onCreated: (party: PartyDto) => void;
  readonly onCancel: () => void;
}) {
  const [form, setForm] = useState<PartyForm>(EMPTY_PARTY_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({ run: props.create, newKey: props.newKey, onDone: props.onCreated, onRefused: step.close });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const checked = checkParty(form);
  const server = boundFieldErrors(command.refusal?.error, SERVER_FIELDS);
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
  const ids = { type: `${props.id}-art`, name: `${props.id}-name` };
  const body = checked.ok ? checked.body : undefined;

  return (
    <section aria-labelledby={`${props.id}-titel`} className="flex min-w-0 flex-col gap-3 rounded-card border border-border p-4" onKeyDown={onKeyDown}>
      <h3 id={`${props.id}-titel`} ref={heading} tabIndex={-1} className="font-semibold">
        {props.role === undefined ? 'Person anlegen' : `Person anlegen (${props.role})`}
      </h3>
      <p className="text-label text-muted">
        {props.role === undefined
          ? 'Nur Art und Name.'
          : `Nur Art und Name. Die neue Person wird danach als ${props.role} gewählt. Weitere Angaben folgen mit dem Bereich „Personen“.`}
      </p>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusalText={financingRefusalText}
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
        <FormField
          id={ids.name}
          label="Name"
          hint="Wie die Person in Listen erscheinen soll, z. B. „Nora Nehmer“ oder „Testbank Nord eG“; höchstens 200 Zeichen."
          problems={problems('name')}
          server={server.get('name')}
          render={(aria) => (
            <input
              id={ids.name}
              type="text"
              autoComplete="off"
              className={inputClass}
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              {...aria}
            />
          )}
        />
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
          <p className="mt-2">
            {props.role === undefined
              ? 'Die Person wird als „Aktiv“ angelegt. Die Art lässt sich danach nicht ändern.'
              : `Die Person wird als „Aktiv“ angelegt und als ${props.role} gewählt. Die Art lässt sich danach nicht ändern.`}
          </p>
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
