import { useState, type FormEvent, type ReactNode } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { FieldError } from '../../api/errors';
import type {
  AmendWegMembershipInputDto,
  CreateWegMembershipInputDto,
  EndWegMembershipInputDto,
  VoidWegInputDto,
  WegDto,
  WegMembershipDto,
} from '../../api/wegs';
import { meaText } from '../../weg/mea';
import { checkCreateMembership, EMPTY_MEMBERSHIP_FORM, type MembershipForm, type MembershipProblem } from '../../weg/weg-draft';
import { Badge } from '../Badge';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { Link } from '../Link';
import { buttonClass, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { dayText, MEMBERSHIP_PROBLEM_TEXTS, wegRefusalText, wegStatusLabel } from './weg-labels';
import { OverlapDetails, type OtherReaders, type WegHrefs } from './WegLinks';
import { RowPanel } from './WegMembershipActions';
import { isHouse, referenceOf, unitText, type WegNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

export interface MembershipCommands {
  readonly create: (body: CreateWegMembershipInputDto, key: string) => Promise<WegMembershipDto>;
  readonly amend: (membershipId: string, body: AmendWegMembershipInputDto, ifMatch: string) => Promise<WegMembershipDto>;
  readonly end: (membershipId: string, body: EndWegMembershipInputDto, ifMatch: string) => Promise<WegMembershipDto>;
  readonly void: (membershipId: string, body: VoidWegInputDto, ifMatch: string) => Promise<WegMembershipDto>;
}

type Panel = { readonly kind: 'add' } | { readonly kind: 'amend' | 'end' | 'void'; readonly membershipId: string };

export const untilText = (until: string | null) => (until === null ? 'offen' : dayText(until));

/**
 * The tab „Mitgliedschaften“ (weg.md amendment of 2026-12-24, VC-X-127 rule 4): every membership of the WEG with its
 * Wohnung (linked to „Objekte“, „Kein WEG-Objekt“ beside a house), the Miteigentumsanteil as printed in German notation,
 * von, bis and status; „Mitgliedschaft hinzufügen“ and per row „Korrigieren“, „Mitgliedschaft beenden“, „Ungültig setzen“.
 * Each command takes the membership's version as `If-Match`; the create one `Idempotency-Key` per intent.
 */
export function MembershipsTab(props: {
  readonly weg: WegDto;
  readonly memberships: readonly WegMembershipDto[];
  readonly names: WegNames;
  readonly hrefs: WegHrefs;
  readonly commands: MembershipCommands;
  readonly readOther: OtherReaders;
  readonly onSettled: () => void;
  readonly newKey?: () => string;
}) {
  const [panel, setPanel] = useState<Panel | undefined>(undefined);
  const close = () => setPanel(undefined);
  const active = props.weg.status === 'ACTIVE';
  const open = panel !== undefined && panel.kind !== 'add' ? props.memberships.find((m) => m.membershipId === panel.membershipId) : undefined;
  return (
    <section aria-labelledby="weg-mitgliedschaften" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="weg-mitgliedschaften" className="text-section font-semibold">
        Mitgliedschaften
      </h2>
      {props.memberships.length === 0 ? (
        <Notice tone="info">Diese WEG hat noch keine Mitgliedschaft.</Notice>
      ) : (
        <MembershipTable {...props} active={active} onAction={(kind, membershipId) => setPanel({ kind, membershipId })} />
      )}
      {active && panel === undefined && (
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setPanel({ kind: 'add' })}>
            Mitgliedschaft hinzufügen
          </button>
        </div>
      )}
      {panel?.kind === 'add' && (
        <AddPanel
          names={props.names}
          hrefs={props.hrefs}
          readOther={props.readOther}
          create={props.commands.create}
          newKey={props.newKey ?? newIdempotencyKey}
          onDone={() => {
            props.onSettled();
            close();
          }}
          onClose={close}
        />
      )}
      {open !== undefined && panel !== undefined && panel.kind !== 'add' && (
        <RowPanel key={`${panel.kind}-${open.membershipId}`} kind={panel.kind} membership={open} {...props} onClose={close} />
      )}
    </section>
  );
}

function MembershipTable(props: {
  readonly memberships: readonly WegMembershipDto[];
  readonly names: WegNames;
  readonly hrefs: WegHrefs;
  readonly active: boolean;
  readonly onAction: (kind: 'amend' | 'end' | 'void', membershipId: string) => void;
}) {
  const head = (text: string) => (
    <th scope="col" className="p-3">
      {text}
    </th>
  );
  return (
    <table className="w-full text-left max-sm:block">
      <caption className="sr-only">Mitgliedschaften der WEG</caption>
      <thead className="border-b border-border text-label text-muted max-sm:sr-only">
        <tr>
          {head('Wohnung')}
          {head('Miteigentumsanteil')}
          {head('von')}
          {head('bis')}
          {head('Status')}
          {head('Aktionen')}
        </tr>
      </thead>
      <tbody className="divide-y divide-border max-sm:block">
        {props.memberships.map((m) => {
          const reference = referenceOf(props.names, m.propertyReferenceId);
          const unit = unitText(props.names, m.propertyReferenceId);
          return (
            <tr key={m.membershipId} className="max-sm:block max-sm:py-2">
              <Cell label="Wohnung">
                {reference === undefined ? unit : <Link href={props.hrefs.property(reference.mrePropertyId)}>{unit}</Link>}
                {isHouse(props.names, m.propertyReferenceId) && <span className="ml-2 text-label text-warning-text">Kein WEG-Objekt</span>}
              </Cell>
              <Cell label="Miteigentumsanteil">
                <span className="tabular-nums">{meaText(m.miteigentumsanteil)}</span>
              </Cell>
              <Cell label="von">{dayText(m.validFrom)}</Cell>
              <Cell label="bis">{untilText(m.validUntil)}</Cell>
              <Cell label="Status">
                <Badge label={wegStatusLabel(m.status)} />
              </Cell>
              <Cell label="Aktionen">
                {props.active && m.status === 'ACTIVE' ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      aria-label={`${unit}: Korrigieren`}
                      onClick={() => props.onAction('amend', m.membershipId)}
                    >
                      Korrigieren
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      aria-label={`${unit}: Mitgliedschaft beenden`}
                      onClick={() => props.onAction('end', m.membershipId)}
                    >
                      Mitgliedschaft beenden
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      aria-label={`${unit}: Ungültig setzen`}
                      onClick={() => props.onAction('void', m.membershipId)}
                    >
                      Ungültig setzen
                    </button>
                  </div>
                ) : (
                  <span className="text-muted">–</span>
                )}
              </Cell>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Cell({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <td
      data-label={label}
      className="p-3 max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1 max-sm:before:shrink-0 max-sm:before:text-label max-sm:before:text-muted max-sm:before:content-[attr(data-label)]"
    >
      <div className="min-w-0 break-words max-sm:text-right">{children}</div>
    </td>
  );
}

/* ------------------------------------------------------------------ Mitgliedschaft hinzufügen */

type AddControl = 'unit' | 'numerator' | 'denominator' | 'from' | 'until' | 'sources' | 'notes';

const ADD_PROBLEM: Readonly<Record<MembershipProblem, AddControl>> = {
  UNIT_MISSING: 'unit',
  NUMERATOR_MISSING: 'numerator',
  NUMERATOR_INVALID: 'numerator',
  NUMERATOR_NOT_POSITIVE: 'numerator',
  DENOMINATOR_MISSING: 'denominator',
  DENOMINATOR_INVALID: 'denominator',
  DENOMINATOR_NOT_POSITIVE: 'denominator',
  VALID_FROM_MISSING: 'from',
  VALID_UNTIL_INVALID: 'until',
  VALID_UNTIL_BEFORE_FROM: 'until',
  SOURCES_TOO_MANY: 'sources',
  SOURCE_TOO_LONG: 'sources',
  NOTES_TOO_LONG: 'notes',
};

const ADD_SERVER: Readonly<Record<string, AddControl>> = {
  propertyReferenceId: 'unit',
  // The backend checks the fraction as one field (`OUT_OF_RANGE`: the part exceeds the whole); shown at „Anteil“.
  miteigentumsanteil: 'numerator',
  validFrom: 'from',
  validUntil: 'until',
  sourceReferences: 'sources',
  'sourceReferences.*': 'sources',
  notes: 'notes',
};

function AddPanel(props: {
  readonly names: WegNames;
  readonly hrefs: WegHrefs;
  readonly readOther: OtherReaders;
  readonly create: (body: CreateWegMembershipInputDto, key: string) => Promise<WegMembershipDto>;
  readonly newKey: () => string;
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const [form, setForm] = useState<MembershipForm>(EMPTY_MEMBERSHIP_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'add'>();
  const command = useIntentCommand({ run: props.create, newKey: props.newKey, onDone: props.onDone, onRefused: step.close });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkCreateMembership(form);
  const server = boundFieldErrors(command.refusal?.error, ADD_SERVER);
  const problems = (control: AddControl) =>
    tried && !checked.ok ? checked.problems.filter((p) => ADD_PROBLEM[p] === control).map((p) => MEMBERSHIP_PROBLEM_TEXTS[p]) : [];
  const set = <K extends keyof MembershipForm>(key: K, value: MembershipForm[K]) => {
    command.changed();
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  const references = props.names.references.status === 'success' ? props.names.references.data.items : [];
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('add');
  };
  const body = checked.ok ? checked.body : undefined;
  const input =
    (id: string, key: keyof MembershipForm, extra: Readonly<Record<string, string>> = {}) =>
    (aria: Readonly<Record<string, string | boolean | undefined>>) => (
      <input id={id} type="text" autoComplete="off" className={inputClass} value={form[key]} onChange={(e) => set(key, e.target.value)} {...extra} {...aria} />
    );
  return (
    <form aria-label="Mitgliedschaft hinzufügen" noValidate onSubmit={ask} className="flex flex-col gap-4">
      <h3 className="font-semibold">Mitgliedschaft hinzufügen</h3>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Keine Mitgliedschaft hinzugefügt"
          retryText="Ob die Mitgliedschaft hinzugefügt wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; sie entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
          refusalText={wegRefusalText}
        >
          <OverlapDetails error={command.refusal.error} readers={props.readOther} hrefs={props.hrefs} />
        </CommandRefusal>
      )}
      <FormField
        id="mitgliedschaft-wohnung"
        label="Wohnung"
        hint="Aus den verknüpften Objekten dieses Bestands."
        problems={problems('unit')}
        server={server.get('unit')}
        render={(aria) => (
          <select
            id="mitgliedschaft-wohnung"
            className={inputClass}
            value={form.propertyReferenceId}
            onChange={(e) => set('propertyReferenceId', e.target.value)}
            {...aria}
          >
            <option value="">Bitte wählen</option>
            {references.map((r) => (
              <option key={r.propertyReferenceId} value={r.propertyReferenceId}>
                {`${unitText(props.names, r.propertyReferenceId)}${isHouse(props.names, r.propertyReferenceId) ? ' (Kein WEG-Objekt)' : ''}`}
              </option>
            ))}
          </select>
        )}
      />
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="font-semibold">Miteigentumsanteil</legend>
        <p className="text-label text-muted">Wie gedruckt, in deutscher Schreibweise, z. B. Anteil 125,5 und Gesamt 10.000.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="mitgliedschaft-anteil"
            label="Anteil"
            problems={problems('numerator')}
            server={server.get('numerator')}
            render={input('mitgliedschaft-anteil', 'numerator', { inputMode: 'decimal' })}
          />
          <FormField
            id="mitgliedschaft-gesamt"
            label="Gesamt"
            problems={problems('denominator')}
            server={server.get('denominator')}
            render={input('mitgliedschaft-gesamt', 'denominator', { inputMode: 'decimal' })}
          />
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="mitgliedschaft-von"
          label="von"
          problems={problems('from')}
          server={server.get('from')}
          render={input('mitgliedschaft-von', 'validFrom', { type: 'date' })}
        />
        <FormField
          id="mitgliedschaft-bis"
          label="bis (optional)"
          hint="Leer: offen."
          problems={problems('until')}
          server={server.get('until')}
          render={input('mitgliedschaft-bis', 'validUntil', { type: 'date' })}
        />
      </div>
      <SourcesAndNotes prefix="mitgliedschaft" form={form} problems={problems} server={server} onChange={set} />
      {step.asking === 'add' && body !== undefined ? (
        <ConfirmStep
          id="mitgliedschaft-frage"
          title="Mitgliedschaft jetzt hinzufügen?"
          confirmLabel="Ja, hinzufügen"
          sendingLabel="Wird hinzugefügt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Wohnung: ${unitText(props.names, body.propertyReferenceId)}`}</li>
            {/* Decided question 5: the German notation and the form sent, so the conversion stays visible. */}
            <li>{`Miteigentumsanteil: ${meaText(body.miteigentumsanteil)} (gesendet als ${body.miteigentumsanteil})`}</li>
            <li>{`von: ${dayText(body.validFrom)}`}</li>
            <li>{`bis: ${untilText(body.validUntil ?? null)}`}</li>
            <li>{`Quellen: ${body.sourceReferences === undefined ? 'keine' : body.sourceReferences.join('; ')}`}</li>
            <li>{`Notizen: ${body.notes ?? 'keine'}`}</li>
          </ul>
        </ConfirmStep>
      ) : (
        <PanelButtons trigger={step.trigger('add')} sending={command.sending} onClose={props.onClose} />
      )}
    </form>
  );
}

export function SourcesAndNotes<C extends string>(props: {
  readonly prefix: string;
  readonly form: { readonly sources: string; readonly notes: string };
  readonly problems: (control: C | 'sources' | 'notes') => readonly string[];
  readonly server: ReadonlyMap<C | 'sources' | 'notes', readonly FieldError[]>;
  readonly onChange: (key: 'sources' | 'notes', value: string) => void;
}) {
  return (
    <>
      <FormField
        id={`${props.prefix}-quellen`}
        label="Quellen (optional)"
        hint="Eine je Zeile, höchstens 10 (z. B. Teilungserklärung, Seite 4)."
        problems={props.problems('sources')}
        server={props.server.get('sources')}
        render={(aria) => (
          <textarea
            id={`${props.prefix}-quellen`}
            rows={3}
            className={inputClass}
            value={props.form.sources}
            onChange={(e) => props.onChange('sources', e.target.value)}
            {...aria}
          />
        )}
      />
      <FormField
        id={`${props.prefix}-notizen`}
        label="Notizen (optional)"
        problems={props.problems('notes')}
        server={props.server.get('notes')}
        render={(aria) => (
          <textarea
            id={`${props.prefix}-notizen`}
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

export function PanelButtons(props: {
  readonly trigger: (element: HTMLButtonElement | null) => void;
  readonly sending: boolean;
  readonly onClose: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-4">
      <button ref={props.trigger} type="submit" className={buttonClass} disabled={props.sending}>
        Angaben prüfen
      </button>
      <button type="button" className={secondaryButtonClass} disabled={props.sending} onClick={props.onClose}>
        Abbrechen
      </button>
    </div>
  );
}
