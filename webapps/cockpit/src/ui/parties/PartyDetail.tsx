import { useState } from 'react';
import type { AmendPartyInputDto, PartyWithUsesDto } from '../../api/parties';
import { ApiError } from '../../api/errors';
import { canDeactivate, usesDetailText } from '../../parties/party-uses';
import { checkRename, renameFieldsOf, renameFormOf, type RenameField, type RenameForm, type RenameProblem } from '../../parties/rename-draft';
import { Badge } from '../Badge';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command, VoidAction } from '../forms/command-parts';
import { useDraftBase } from '../forms/draft-base';
import { useDraftOf } from '../forms/draft-guard';
import { boundFieldErrors, FormField } from '../forms/form-parts';
import { inputClass } from '../forms/input-class';
import { Link } from '../Link';
import { buttonClass, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { INACTIVE_LABEL, isPartyInUse, PARTY_IN_USE_TEXT, partyRefusalText, partyTypeText } from './party-labels';

/**
 * One Party on the page „Personen“ (api-design §19.2 rules 2 and 3, VC-X-167): „Art“, „Verwendung“ (the four roles, or
 * „an anderer Stelle verwendet“ for a Party used only elsewhere, edge case 1) and „ungültig“; „Umbenennen“ (displayName
 * and the name fields of the type, `If-Match`, also for an inactive Party) and „Ungültig setzen“ only for an active Party
 * that is not in use, with the reason. A `409 PARTY_IN_USE` (a use added since the read) shows the decided text and the
 * view is read again, after which „Ungültig setzen“ is no longer offered.
 */

export interface PartyCommands {
  readonly amend: (body: AmendPartyInputDto, ifMatch: string) => Promise<boolean>;
  readonly deactivate: (reason: string, ifMatch: string) => Promise<boolean>;
}

export function PartyDetailView(props: {
  readonly party: PartyWithUsesDto;
  readonly etag: string;
  readonly commands: PartyCommands;
  /** Reads the Party (and the list) again. */
  readonly onSettled: () => void;
}) {
  // §47.3 rule 6: while a draft is open, the Party and the If-Match it started from, not a read in between.
  const base = useDraftBase(props.party, props.etag);
  const { value: party, ifMatch } = base;
  const [renaming, setRenaming] = useState(false);
  // The refusal stays visible after the reload hid „Ungültig setzen“ (rule 2).
  const [inUse, setInUse] = useState(false);
  return base.provide(
    <>
      <section aria-label="Angaben" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-6">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
          <dt className="font-semibold">Art</dt>
          <dd>{partyTypeText(props.party.partyType)}</dd>
          <dt className="font-semibold">Verwendung</dt>
          <dd>{usesDetailText(props.party.uses)}</dd>
        </dl>
        {props.party.status === 'INACTIVE' && (
          <div>
            <Badge label={INACTIVE_LABEL} />
          </div>
        )}
      </section>
      <section aria-label="Person ändern" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        {inUse && !canDeactivate(props.party) && (
          <div role="alert">
            <Notice tone="warning">{PARTY_IN_USE_TEXT}</Notice>
          </div>
        )}
        {renaming ? (
          <RenamePanel party={party} send={(body) => props.commands.amend(body, ifMatch)} onSettled={props.onSettled} onClose={() => setRenaming(false)} />
        ) : (
          <div>
            <button type="button" className={secondaryButtonClass} onClick={() => setRenaming(true)}>
              Umbenennen
            </button>
          </div>
        )}
        {!renaming && canDeactivate(props.party) && (
          <VoidAction
            id="person-ungueltig"
            title="Person ungültig setzen?"
            warning={<p>Die Person wird nicht gelöscht; sie bleibt als „ungültig“ erhalten.</p>}
            send={(reason) => props.commands.deactivate(reason, ifMatch)}
            onSettled={props.onSettled}
            onRefused={(error) => setInUse(isPartyInUse(error))}
            refusalText={partyRefusalText}
          />
        )}
      </section>
    </>,
  );
}

const FIELD_LABEL: Readonly<Record<RenameField, string>> = {
  displayName: 'Name',
  firstName: 'Vorname',
  lastName: 'Nachname',
  legalName: 'Firmenname',
};

const PROBLEM_TEXT: Readonly<Record<RenameProblem, string>> = {
  NAME_MISSING: 'Bitte den Namen angeben.',
  NAME_TOO_LONG: 'Höchstens 200 Zeichen.',
};

/** `details.fields` of §19.1, each to its own input. */
const SERVER_FIELDS: Readonly<Record<string, RenameField>> = {
  displayName: 'displayName',
  firstName: 'firstName',
  lastName: 'lastName',
  legalName: 'legalName',
};

function RenamePanel(props: {
  readonly party: PartyWithUsesDto;
  readonly send: (body: AmendPartyInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const { party } = props;
  const [form, setForm] = useState<RenameForm>(() => renameFormOf(party));
  const [tried, setTried] = useState(false);
  const [nothing, setNothing] = useState(false);
  const step = useConfirmStep<'rename'>();
  const command = useF4Command<'rename'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkRename(party, form);
  const server = boundFieldErrors(command.stage.kind === 'refused' ? command.stage.error : undefined, SERVER_FIELDS);
  const set = (field: RenameField, value: string) => {
    setNothing(false);
    setForm((current) => ({ ...current, [field]: value }));
  };
  const shown = (value: string | null | undefined) => (value === null || value === undefined || value === '' ? 'keine Angabe' : value);
  const before = (field: RenameField) => shown((party as Partial<Record<RenameField, string | null>>)[field]);
  return (
    <form
      noValidate
      aria-labelledby="person-umbenennen-titel"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!checked.ok) return;
        if (checked.changed.length === 0) setNothing(true);
        else step.ask('rename');
      }}
    >
      <h3 id="person-umbenennen-titel" className="font-semibold">
        Umbenennen
      </h3>
      <CommandAnswer stage={command.stage} what="Nicht umbenannt" refusalText={partyRefusalText} onReload={props.onSettled} />
      {nothing && (
        <div role="status">
          <Notice tone="info">Nichts geändert.</Notice>
        </div>
      )}
      <fieldset disabled={command.sending} className="flex min-w-0 flex-col gap-4">
        {renameFieldsOf(party).map((field) => {
          const id = `person-umbenennen-${field}`;
          const problem = tried && !checked.ok ? checked.problems.get(field) : undefined;
          return (
            <FormField
              key={field}
              id={id}
              label={FIELD_LABEL[field]}
              problems={problem === undefined ? [] : [PROBLEM_TEXT[problem]]}
              server={server.get(field)}
              render={(aria) => (
                <input
                  id={id}
                  type="text"
                  autoComplete="off"
                  className={inputClass}
                  value={form[field]}
                  onChange={(e) => set(field, e.target.value)}
                  {...aria}
                />
              )}
            />
          );
        })}
      </fieldset>
      {step.asking === 'rename' && checked.ok ? (
        <ConfirmStep
          id="person-umbenennen-frage"
          title="Person jetzt umbenennen?"
          confirmLabel="Ja, umbenennen"
          sendingLabel="Wird umbenannt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('rename', () => props.send(checked.body))}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            {checked.changed.map((field) => (
              <li key={field}>{`${FIELD_LABEL[field]}: ${before(field)} → ${shown(checked.body[field])}`}</li>
            ))}
          </ul>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('rename')} type="submit" className={buttonClass}>
            Weiter
          </button>
          <button type="button" className={secondaryButtonClass} onClick={props.onClose}>
            Abbrechen
          </button>
        </div>
      )}
    </form>
  );
}

/** The Party could not be read: not found in this Realm, or another problem with a retry. */
export function PartyReadProblem(props: { readonly error: unknown; readonly listHref: string; readonly onRetry: () => void }) {
  if (props.error instanceof ApiError && props.error.status === 404) {
    return (
      <Notice tone="warning">
        <p>Diese Person gibt es in diesem Bestand nicht.</p>
        <Link href={props.listHref}>Zu den Personen</Link>
      </Notice>
    );
  }
  return <ReadProblem error={props.error} onRetry={props.onRetry} />;
}
