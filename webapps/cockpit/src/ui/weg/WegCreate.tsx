import { useState, type FormEvent } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { FieldError } from '../../api/errors';
import type { CreateWegInputDto, WegDto } from '../../api/wegs';
import { checkCreateWeg, EMPTY_WEG_FORM, type WegForm, type WegProblem } from '../../weg/weg-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { buttonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { conflictReason, financialYearText, MONTHS, WEG_PROBLEM_TEXTS, wegRefusalText } from './weg-labels';
import { choosableParties, partyText, type WegNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

export type WegControl = 'name' | 'party' | 'month' | 'notes';

const PROBLEM_CONTROL: Readonly<Record<WegProblem, WegControl>> = {
  NAME_MISSING: 'name',
  NAME_TOO_LONG: 'name',
  MONTH_INVALID: 'month',
  NOTES_TOO_LONG: 'notes',
};

export const WEG_SERVER_FIELDS: Readonly<Record<string, WegControl>> = {
  displayName: 'name',
  administratorPartyId: 'party',
  financialYearStartMonth: 'month',
  notes: 'notes',
};

/** `PARTY_INACTIVE` belongs to „Verwalter“ (rule 3: „at the field“). */
export const PARTY_INACTIVE_FIELD_TEXT = 'Dieser Verwalter ist nicht aktiv; nur aktive Personen sind wählbar.';

/** The four fields of „WEG anlegen“ and of its „Korrigieren“ (rules 2 and 3). */
export function WegFields(props: {
  readonly prefix: string;
  readonly form: WegForm;
  readonly names: WegNames;
  /** A Verwalter stored before, kept choosable while it is inactive. */
  readonly keepParty?: string | null;
  readonly problems: (control: WegControl) => readonly string[];
  readonly server: ReadonlyMap<WegControl, readonly FieldError[]>;
  readonly partyInactive: boolean;
  readonly onChange: <K extends keyof WegForm>(key: K, value: WegForm[K]) => void;
}) {
  const id = (name: string) => `${props.prefix}-${name}`;
  const parties = choosableParties(props.names, props.keepParty);
  return (
    <>
      <FormField
        id={id('name')}
        label="Name"
        problems={props.problems('name')}
        server={props.server.get('name')}
        render={(aria) => (
          <input
            id={id('name')}
            type="text"
            autoComplete="off"
            className={inputClass}
            value={props.form.displayName}
            onChange={(e) => props.onChange('displayName', e.target.value)}
            {...aria}
          />
        )}
      />
      <FormField
        id={id('verwalter')}
        label="Verwalter (optional)"
        hint="Aus den Personen dieses Bestands; nur aktive sind wählbar."
        problems={props.partyInactive ? [PARTY_INACTIVE_FIELD_TEXT] : []}
        server={props.server.get('party')}
        render={(aria) => (
          <select
            id={id('verwalter')}
            className={inputClass}
            value={props.form.administratorPartyId}
            onChange={(e) => props.onChange('administratorPartyId', e.target.value)}
            {...aria}
          >
            <option value="">Kein Verwalter</option>
            {parties.map((p) => (
              <option key={p.partyId} value={p.partyId} disabled={p.status !== 'ACTIVE'}>
                {p.status === 'ACTIVE' ? p.displayName : `${p.displayName} (nicht aktiv)`}
              </option>
            ))}
          </select>
        )}
      />
      <FormField
        id={id('monat')}
        label="Wirtschaftsjahr beginnt im Monat"
        problems={props.problems('month')}
        server={props.server.get('month')}
        render={(aria) => (
          <select
            id={id('monat')}
            className={inputClass}
            value={props.form.financialYearStartMonth}
            onChange={(e) => props.onChange('financialYearStartMonth', e.target.value)}
            {...aria}
          >
            {MONTHS.map((month, index) => (
              <option key={month} value={String(index + 1)}>
                {month}
              </option>
            ))}
          </select>
        )}
      />
      <FormField
        id={id('notizen')}
        label="Notizen (optional)"
        problems={props.problems('notes')}
        server={props.server.get('notes')}
        render={(aria) => (
          <textarea
            id={id('notizen')}
            rows={3}
            className={inputClass}
            value={props.form.notes}
            onChange={(e) => props.onChange('notes', e.target.value)}
            {...aria}
          />
        )}
      />
    </>
  );
}

export const wegProblemsOf = (tried: boolean, problems: readonly WegProblem[] | undefined) => (control: WegControl) =>
  tried && problems !== undefined ? problems.filter((p) => PROBLEM_CONTROL[p] === control).map((p) => WEG_PROBLEM_TEXTS[p]) : [];

/**
 * „WEG anlegen“ (weg.md amendment of 2026-12-24, VC-X-127 rule 2): Name, Verwalter (only `ACTIVE` Parties), the month the
 * Wirtschaftsjahr begins (Januar by default) and notes; the Rückfrage, then one `Idempotency-Key` per intent.
 */
export function WegCreatePage(props: {
  readonly names: WegNames;
  readonly create: (body: CreateWegInputDto, key: string) => Promise<WegDto>;
  readonly onCreated: (weg: WegDto) => void;
  readonly listHref: string;
  readonly newKey?: () => string;
}) {
  const [form, setForm] = useState<WegForm>(EMPTY_WEG_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({ run: props.create, newKey: props.newKey ?? newIdempotencyKey, onDone: props.onCreated, onRefused: step.close });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkCreateWeg(form);
  const set = <K extends keyof WegForm>(key: K, value: WegForm[K]) => {
    command.changed();
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('create');
  };
  const body = checked.ok ? checked.body : undefined;
  return (
    <>
      <PageTitle title="WEG anlegen" />
      <section aria-labelledby="weg-neu" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="weg-neu" className="text-section font-semibold">
          Neue WEG
        </h2>
        <form aria-label="WEG anlegen" noValidate onSubmit={ask} className="flex flex-col gap-4">
          {command.refusal !== undefined && (
            <CommandRefusal
              refusal={command.refusal}
              what="Keine WEG angelegt"
              retryText="Ob die WEG angelegt wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; die WEG entsteht nie doppelt."
              sending={command.sending}
              onRetry={command.retry}
              refusalText={wegRefusalText}
            />
          )}
          <WegFields
            prefix="weg-neu"
            form={form}
            names={props.names}
            problems={wegProblemsOf(tried, checked.ok ? undefined : checked.problems)}
            server={boundFieldErrors(command.refusal?.error, WEG_SERVER_FIELDS)}
            partyInactive={conflictReason(command.refusal?.error) === 'PARTY_INACTIVE'}
            onChange={set}
          />
          {step.asking === 'create' && body !== undefined ? (
            <ConfirmStep
              id="weg-frage"
              title="WEG jetzt anlegen?"
              confirmLabel="WEG jetzt anlegen"
              sendingLabel="WEG wird angelegt …"
              sending={command.sending}
              disabled={false}
              onConfirm={() => command.send(body)}
              onCancel={step.cancel}
            >
              <ul className="mt-2 flex flex-col gap-1">
                <li>{`Name: ${body.displayName}`}</li>
                <li>{`Verwalter: ${body.administratorPartyId === undefined || body.administratorPartyId === null ? 'keiner' : partyText(props.names, body.administratorPartyId)}`}</li>
                <li>{`Wirtschaftsjahr: ${financialYearText(body.financialYearStartMonth ?? 1)}`}</li>
                <li>{`Notizen: ${body.notes ?? 'keine'}`}</li>
              </ul>
            </ConfirmStep>
          ) : (
            <div>
              <button ref={step.trigger('create')} type="submit" className={buttonClass} disabled={command.sending}>
                Angaben prüfen
              </button>
            </div>
          )}
        </form>
        <div>
          <Link href={props.listHref}>Zurück zu den WEGs</Link>
        </div>
      </section>
    </>
  );
}
