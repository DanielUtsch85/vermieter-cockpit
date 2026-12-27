import { useState, type FormEvent, type ReactNode } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { AllocationBody, LoanAllocationSetDto, LoanDto, PageDto } from '../../api/loans';
import type { PropertyReferenceDto } from '../../api/transactions';
import { changedBy, lastValid } from '../../financing/loan-commands';
import { prefillDate, prefillFrom, type AllocationPrefill } from '../../financing/letting-ended';
import { checkAllocation, EMPTY_ALLOCATION_FORM, MAX_ALLOCATIONS, type AllocationForm, type AllocationProblem } from '../../financing/loan-draft';
import { formatBusinessDate } from '../../format/dates';
import { Badge } from '../Badge';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { describeFieldError } from '../error-text';
import { TimestampText } from '../format';
import { IdText } from '../IdText';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { TechnicalDetails } from '../technical';
import { inputClass } from '../forms/input-class';
import { ALLOCATION_PROBLEM_TEXTS, basisText, entryStatusLabel, loanStatusLabel, financingRefusalText } from './financing-labels';
import { VoidAction } from '../forms/command-parts';
import { laterIdOf } from './later-id';
import { boundFieldErrors, CommandRefusal, DataRow, FormField, OptionalText, TextList, useIntentCommand } from '../forms/form-parts';
import type { ReviewIntent } from './LettingEndedReviews';
import { pickerNote, propertyNameIn, propertyText } from './names';
import { useDraftOf } from '../forms/draft-guard';

type Control = 'validFrom' | 'rows' | 'outside' | 'evidence' | 'notes';

const IDS: Readonly<Record<Exclude<Control, 'rows'>, string>> = {
  validFrom: 'zuordnung-gueltig-ab',
  outside: 'zuordnung-ausserhalb',
  evidence: 'zuordnung-nachweise',
  notes: 'zuordnung-notizen',
};

/** §41.3, §58V: the whole list (`SHARE_SUM_NOT_ONE`, the count) and each row's fields bind to the rows. */
const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  validFrom: 'validFrom',
  allocations: 'rows',
  'allocations.*': 'rows',
  'allocations.*.propertyReferenceId': 'rows',
  'allocations.*.share': 'rows',
  'allocations.*.acquisitionId': 'rows',
  basis: 'rows',
  outsideLetting: 'outside',
  'outsideLetting.share': 'outside',
  useEvidence: 'evidence',
  'useEvidence.*': 'evidence',
  notes: 'notes',
};

const PROBLEM_CONTROL: Readonly<Record<AllocationProblem, Control>> = {
  VALID_FROM_MISSING: 'validFrom',
  ROW_PROPERTY_MISSING: 'rows',
  ROW_SHARE_INVALID: 'rows',
  TOO_MANY_ROWS: 'rows',
  OUTSIDE_SHARE_INVALID: 'outside',
  EVIDENCE_MISSING: 'evidence',
  TOO_MANY_REFERENCES: 'evidence',
  REFERENCE_TOO_LONG: 'evidence',
  NOTES_TOO_LONG: 'notes',
};

/** The id of a set's entry in the list: the target of the Überblick's link „Satz ab {Datum}“ (VC-X-121 rule 1). */
export const setAnchor = (allocationSetId: string) => `satz-${allocationSetId}`;

/** What the Überblick handed over (VC-X-121 rules 1 and 2), numbered so the same intent twice fills the form again. */
export interface AllocationIntent {
  readonly intent: ReviewIntent;
  readonly seq: number;
}

/** The form's start: the intent's prefill (rule 2: the shares only for a set before the end naming this object alone). */
export function startOf(intent: AllocationIntent | undefined, sets: readonly LoanAllocationSetDto[]): AllocationPrefill {
  if (intent === undefined) return { form: EMPTY_ALLOCATION_FORM, ready: true };
  return intent.intent.kind === 'DATE' ? prefillDate(intent.intent.lettingEndedOn) : prefillFrom(intent.intent.answer, sets);
}

const day = (value: string | null | undefined) => (value === null || value === undefined ? 'offen' : (formatBusinessDate(value) ?? value));

/**
 * The tab „Zuordnung“ (ui-guide.md §6.8; api-design.md §41.3, §58V): one Loan, several objects through dated sets whose
 * shares sum to exactly 1/1. The sets as the API lists them, `VOID` ones included and marked, and „Neue Zuordnung
 * anhängen“ with the shares as fractions `n/d` from the linked objects. The sum is the backend's (`SHARE_SUM_NOT_ONE`):
 * the browser neither adds nor rounds a share (§5.2). F1 offers the basis „Anteile von Hand“; a set by purchase prices
 * is shown when it exists.
 */
export function AllocationTab(props: {
  readonly loan: LoanDto;
  readonly sets: Loadable<readonly LoanAllocationSetDto[]>;
  readonly properties: Loadable<PageDto<PropertyReferenceDto>>;
  readonly onRetry: () => void;
  readonly create: (body: AllocationBody, key: string) => Promise<LoanAllocationSetDto>;
  readonly onCreated: () => void;
  /** Step F4 (§41 amendment of 2026-12-23, rule 4): „Ungültig setzen“ of the last `VALID` set, only while `ACTIVE`. */
  readonly voidSet?: (set: LoanAllocationSetDto, reason: string) => Promise<LoanAllocationSetDto>;
  readonly onVoided?: () => void;
  readonly newKey?: () => string;
  readonly intent?: AllocationIntent | undefined;
  /** Step F4, rule 6: the tax confirmation below a set (the area decides for which sets; nothing for the others). */
  readonly taxConfirmation?: (set: LoanAllocationSetDto) => ReactNode;
}) {
  const { sets, properties, voidSet } = props;
  const voidable = props.loan.status === 'ACTIVE' && sets.status === 'success' ? lastValid(sets.data) : undefined;
  // Rule 4: a `409 ALLOCATION_NOT_LAST` names the later set; the list is read again and the action moves to it, so the
  // answer stays above the list and names the later set by its start.
  const [later, setLater] = useState<string | undefined>(undefined);
  const laterSet = later === undefined || sets.status !== 'success' ? undefined : sets.data.find((s) => s.allocationSetId === later);
  return (
    <>
      <section aria-labelledby="zuordnung" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="zuordnung" className="text-section font-semibold">
          Zuordnung zu Objekten
        </h2>
        {laterSet !== undefined && (
          <Notice tone="warning">
            <p>
              {'Nicht ungültig gesetzt. Inzwischen gibt es eine spätere Zuordnung, '}
              <a href={`#${setAnchor(laterSet.allocationSetId)}`} className="underline">{`ab ${day(laterSet.validFrom)}`}</a>
              {'; nur die letzte gültige lässt sich ungültig setzen.'}
            </p>
          </Notice>
        )}
        {sets.status === 'pending' ? (
          <LoadingState label="Zuordnungen werden geladen …" />
        ) : sets.status === 'error' ? (
          <ReadProblem error={sets.error} onRetry={props.onRetry} />
        ) : sets.data.length === 0 ? (
          <p className="text-muted">Noch nicht zugeordnet. Ohne Zuordnung gibt es keine Beträge je Objekt.</p>
        ) : (
          <ol aria-label="Zuordnungen" className="flex flex-col gap-4">
            {sets.data.map((set) => (
              <AllocationSet
                key={set.allocationSetId}
                set={set}
                properties={properties}
                tax={props.taxConfirmation?.(set)}
                action={
                  voidSet !== undefined && set.allocationSetId === voidable?.allocationSetId ? (
                    <VoidAction
                      refusalText={financingRefusalText}
                      id={`satz-${set.allocationSetId}-ungueltig`}
                      title={`Zuordnung ab ${day(set.validFrom)} ungültig setzen?`}
                      warning={<p>Die Zuordnung zählt danach nicht mehr; die vorige gilt wieder weiter. Das lässt sich nicht zurücknehmen.</p>}
                      send={(reason) => voidSet(set, reason).then((answer) => changedBy(set.version, answer.version))}
                      onSettled={() => props.onVoided?.()}
                      onRefused={(error) => setLater(laterIdOf(error, 'ALLOCATION_NOT_LAST'))}
                    />
                  ) : undefined
                }
              />
            ))}
          </ol>
        )}
      </section>
      {sets.status === 'success' && (
        <section aria-labelledby="zuordnung-neu" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
          <h2 id="zuordnung-neu" className="text-section font-semibold">
            Neue Zuordnung anhängen
          </h2>
          {props.loan.status !== 'ACTIVE' ? (
            <Notice tone="info">
              <p>{`Das Darlehen ist „${loanStatusLabel(props.loan.status).text}“ und nimmt keine neue Zuordnung an.`}</p>
            </Notice>
          ) : properties.status === 'pending' ? (
            <LoadingState label="Objekte werden geladen …" />
          ) : properties.status === 'error' ? (
            <ReadProblem error={properties.error} onRetry={props.onRetry} />
          ) : properties.data.items.length === 0 ? (
            <Notice tone="info">
              <p>In diesem Bestand ist noch kein Objekt verknüpft. Objekte werden in der Übersicht unter „Objekte verknüpfen“ verknüpft.</p>
            </Notice>
          ) : (
            <AllocationFormView
              key={props.intent?.seq ?? 0}
              properties={properties.data}
              start={startOf(props.intent, sets.data)}
              // Edge case 7: wholly outside letting is never the first set (the backend's `422` would refuse it anyway).
              outsideOffered={sets.data.some((set) => set.status === 'VALID')}
              create={props.create}
              newKey={props.newKey ?? newIdempotencyKey}
              onCreated={props.onCreated}
            />
          )}
        </section>
      )}
    </>
  );
}

function AllocationSet({
  set: s,
  properties,
  tax,
  action,
}: {
  readonly set: LoanAllocationSetDto;
  readonly properties: Loadable<PageDto<PropertyReferenceDto>>;
  readonly tax?: ReactNode;
  readonly action?: ReactNode;
}) {
  const headingId = `zuordnung-${s.allocationSetId}`;
  return (
    <li id={setAnchor(s.allocationSetId)} aria-labelledby={headingId} className="rounded-card border border-border p-4">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h3 id={headingId} className="font-semibold">{`Ab ${day(s.validFrom)}`}</h3>
        <Badge label={entryStatusLabel(s.status)} />
      </div>
      <dl className="divide-y divide-border">
        <DataRow label="Gültig">{`${day(s.validFrom)} bis ${day(s.validUntil)}`}</DataRow>
        <DataRow label="Grundlage">{basisText(s.basis)}</DataRow>
        <DataRow label="Anteile">
          {s.allocations.length === 0 ? (
            // VC-X-121 rule 4: a set without objects is wholly outside letting (§58V amendment of 2026-12-22, rule 3).
            'Ganz außerhalb der Vermietung'
          ) : (
            <ul aria-label="Anteile je Objekt" className="flex flex-col gap-1">
              {s.allocations.map((a) => (
                <li key={a.propertyReferenceId} className="flex flex-wrap justify-between gap-x-4">
                  <IdText name={propertyNameIn(properties, a.propertyReferenceId)} id={a.propertyReferenceId} />
                  <span className="font-mono tabular-nums">{a.share}</span>
                </li>
              ))}
            </ul>
          )}
        </DataRow>
        {s.lettingEnd === 'SELF_USE' && <DataRow label="Vermietungsende">Grund: Selbstnutzung</DataRow>}
        <DataRow label="Außerhalb der Vermietung">
          {/* `null` says something here (Issue #420 point 6): the whole Loan serves the letting. */}
          {s.outsideLetting === null ? (
            <span className="text-muted">Kein Anteil außerhalb der Vermietung</span>
          ) : (
            <span className="font-mono tabular-nums">{s.outsideLetting.share}</span>
          )}
        </DataRow>
        <DataRow label="Nachweise der Mittelverwendung">
          <TextList items={s.useEvidence} label="Nachweise der Mittelverwendung" expected={s.outsideLetting !== null} />
        </DataRow>
        <DataRow label="Notizen">
          <OptionalText value={s.notes} />
        </DataRow>
        {s.status === 'VOID' && (
          <DataRow label="Ungültig gesetzt">
            <TimestampText value={s.voidedAt} />
            <span className="block">
              Grund: <OptionalText value={s.voidReason} expected />
            </span>
          </DataRow>
        )}
      </dl>
      {tax}
      {action}
      <TechnicalDetails
        entries={[
          ['Zuordnungs-ID', s.allocationSetId],
          ['Version', String(s.version)],
          ...s.allocations.flatMap((a) => (a.acquisitionId === null ? [] : [[`Erwerbs-ID (${a.share})`, a.acquisitionId] as const])),
        ]}
      />
    </li>
  );
}

function AllocationFormView(props: {
  readonly properties: PageDto<PropertyReferenceDto>;
  readonly start: AllocationPrefill;
  readonly outsideOffered: boolean;
  readonly create: (body: AllocationBody, key: string) => Promise<LoanAllocationSetDto>;
  readonly newKey: () => string;
  readonly onCreated: () => void;
}) {
  const [form, setForm] = useState<AllocationForm>(props.start.form);
  const [byHand, setByHand] = useState(!props.start.ready);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<LoanAllocationSetDto | undefined>(undefined);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({
    run: props.create,
    newKey: props.newKey,
    onDone: (set: LoanAllocationSetDto) => {
      setDone(set);
      setForm(EMPTY_ALLOCATION_FORM);
      setByHand(false);
      setTried(false);
      step.close();
      props.onCreated();
    },
    onRefused: step.close,
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkAllocation(form);
  const server = boundFieldErrors(command.refusal?.error, SERVER_FIELDS);
  const problems = (control: Control) =>
    tried && !checked.ok ? checked.problems.filter((p) => PROBLEM_CONTROL[p] === control).map((p) => ALLOCATION_PROBLEM_TEXTS[p]) : [];
  const change = (next: AllocationForm) => {
    setForm(next);
    setDone(undefined);
    if (next.mode !== form.mode) setByHand(false);
    command.changed();
  };
  const setRow = (index: number, row: Partial<AllocationForm['rows'][number]>) =>
    change({ ...form, rows: form.rows.map((current, i) => (i === index ? { ...current, ...row } : current)) });
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('create');
  };
  const name = (id: string) => {
    const found = props.properties.items.find((p) => p.propertyReferenceId === id);
    return found === undefined ? id : propertyText(found);
  };
  const rowMessages = [
    ...problems('rows'),
    ...(server.get('rows') ?? []).map((entry) => `Vom Server abgelehnt (${entry.field}): ${describeFieldError(entry).text}.`),
  ];
  const note = pickerNote({ status: 'success', data: props.properties }, 'Objekte');
  const body = checked.ok ? checked.body : undefined;
  const whole = form.mode === 'WHOLLY_OUTSIDE';

  return (
    <form aria-label="Zuordnung anhängen" noValidate onSubmit={ask} className="flex flex-col gap-4">
      {done !== undefined && (
        <div role="status">
          <Notice tone="success">
            <p>
              {done.allocations.length === 0
                ? `Zuordnung ab ${day(done.validFrom)} angehängt (ganz außerhalb der Vermietung).`
                : `Zuordnung ab ${day(done.validFrom)} angehängt (${done.allocations.length} ${done.allocations.length === 1 ? 'Objekt' : 'Objekte'}).`}
            </p>
          </Notice>
        </div>
      )}
      {command.refusal !== undefined && (
        <CommandRefusal
          refusalText={financingRefusalText}
          refusal={command.refusal}
          what="Keine Zuordnung angehängt"
          retryText="Ob die Zuordnung angehängt wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; sie entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
        />
      )}
      {byHand && (
        <Notice tone="info">
          <p>Die Quote betrifft den Anteil dieses Objekts; bitte den Satz von Hand aufteilen.</p>
        </Notice>
      )}
      <fieldset disabled={step.asking !== undefined || command.sending} className="flex min-w-0 flex-col gap-4">
        {props.outsideOffered && (
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="font-semibold">Art der Zuordnung</legend>
            {(
              [
                ['ROWS', 'Anteile je Objekt'],
                ['WHOLLY_OUTSIDE', 'Ganz außerhalb der Vermietung (keine Objekte)'],
              ] as const
            ).map(([mode, label]) => (
              <label key={mode} className="flex min-h-touch items-center gap-2">
                <input type="radio" name="zuordnung-art" value={mode} checked={form.mode === mode} onChange={() => change({ ...form, mode })} />
                {label}
              </label>
            ))}
          </fieldset>
        )}
        <FormField
          id={IDS.validFrom}
          label="Gültig ab"
          hint="Nicht vor dem Schuldbeginn; nach dem Beginn der letzten gültigen Zuordnung."
          problems={problems('validFrom')}
          server={server.get('validFrom')}
          render={(aria) => (
            <input
              id={IDS.validFrom}
              type="date"
              className={inputClass}
              value={form.validFrom}
              onChange={(e) => change({ ...form, validFrom: e.target.value })}
              {...aria}
            />
          )}
        />
        {whole ? (
          <label className="flex min-h-touch items-center gap-2">
            <input type="checkbox" checked={form.selfUse} onChange={(e) => change({ ...form, selfUse: e.target.checked })} />
            Selbstnutzung (Vermietungsende durch eigene Nutzung)
          </label>
        ) : (
          <>
            <fieldset
              aria-describedby={rowMessages.length === 0 ? 'zuordnung-anteile-info' : 'zuordnung-anteile-info zuordnung-anteile-fehler'}
              className="flex min-w-0 flex-col gap-2"
            >
              <legend className="font-semibold">Anteile je Objekt</legend>
              <p id="zuordnung-anteile-info" className="text-label text-muted">
                {`Je Objekt ein Bruch wie 1/2 oder 3/10. Alle Anteile, mit dem Anteil außerhalb der Vermietung, ergeben genau 1; das prüft DE.${note === undefined ? '' : ` ${note}`}`}
              </p>
              <ol aria-label="Zeilen der Zuordnung" className="flex flex-col gap-2">
                {form.rows.map((row, i) => (
                  <li key={i} className="grid min-w-0 gap-2 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
                    <div className="flex min-w-0 flex-col gap-1">
                      <label htmlFor={`zuordnung-objekt-${i}`} className="text-label text-muted">{`Objekt ${i + 1}`}</label>
                      <select
                        id={`zuordnung-objekt-${i}`}
                        className={inputClass}
                        value={row.propertyReferenceId}
                        onChange={(e) => setRow(i, { propertyReferenceId: e.target.value })}
                      >
                        <option value="">Bitte wählen</option>
                        {props.properties.items.map((p) => (
                          <option key={p.propertyReferenceId} value={p.propertyReferenceId}>
                            {propertyText(p)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <label htmlFor={`zuordnung-anteil-${i}`} className="text-label text-muted">{`Anteil ${i + 1}`}</label>
                      <input
                        id={`zuordnung-anteil-${i}`}
                        type="text"
                        autoComplete="off"
                        className={`${inputClass} font-mono`}
                        value={row.share}
                        onChange={(e) => setRow(i, { share: e.target.value })}
                      />
                    </div>
                    {form.rows.length > 1 && (
                      <button type="button" className={secondaryButtonClass} onClick={() => change({ ...form, rows: form.rows.filter((_, j) => j !== i) })}>
                        {`Zeile ${i + 1} entfernen`}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
              {form.rows.length < MAX_ALLOCATIONS && (
                <div>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    onClick={() => change({ ...form, rows: [...form.rows, { propertyReferenceId: '', share: '' }] })}
                  >
                    Objekt hinzufügen
                  </button>
                </div>
              )}
              {rowMessages.length > 0 && (
                <p id="zuordnung-anteile-fehler" className="text-label text-danger-text">
                  {rowMessages.join(' ')}
                </p>
              )}
            </fieldset>
            <FormField
              id={IDS.outside}
              label="Anteil außerhalb der Vermietung (optional)"
              hint="Der Teil der Mittel, der für keine Vermietung verwendet wurde (z. B. privat), als Bruch wie 1/5."
              problems={problems('outside')}
              server={server.get('outside')}
              render={(aria) => (
                <input
                  id={IDS.outside}
                  type="text"
                  autoComplete="off"
                  className={`${inputClass} font-mono`}
                  value={form.outsideLetting}
                  onChange={(e) => change({ ...form, outsideLetting: e.target.value })}
                  {...aria}
                />
              )}
            />
          </>
        )}
        <FormField
          id={IDS.evidence}
          label={!whole && form.outsideLetting.trim() === '' ? 'Nachweise der Mittelverwendung (optional)' : 'Nachweise der Mittelverwendung'}
          hint={
            whole
              ? 'Verkauf, Darlehen, verbleibender Erlös; bei Selbstnutzung der Beginn der eigenen Nutzung. Eine Zeile je Nachweis; Dokumente nennen, keine Personen.'
              : 'Eine Zeile je Nachweis, etwa „Auszahlungsbeleg der Bank vom …“. Dokumente nennen, keine Personen. Pflicht mit einem Anteil außerhalb der Vermietung.'
          }
          problems={problems('evidence')}
          server={server.get('evidence')}
          render={(aria) => (
            <textarea
              id={IDS.evidence}
              rows={3}
              className={inputClass}
              value={form.useEvidence}
              onChange={(e) => change({ ...form, useEvidence: e.target.value })}
              {...aria}
            />
          )}
        />
        <FormField
          id={IDS.notes}
          label="Notizen (optional)"
          problems={problems('notes')}
          server={server.get('notes')}
          render={(aria) => (
            <textarea
              id={IDS.notes}
              rows={2}
              className={inputClass}
              value={form.notes}
              onChange={(e) => change({ ...form, notes: e.target.value })}
              {...aria}
            />
          )}
        />
      </fieldset>
      {step.asking === 'create' && body !== undefined ? (
        <ConfirmStep
          id="zuordnung-frage"
          title="Zuordnung jetzt anhängen?"
          confirmLabel="Zuordnung jetzt anhängen"
          sendingLabel="Zuordnung wird angehängt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Gültig ab ${day(body.validFrom)}`}</li>
            {body.allocations.length === 0 && <li>Ganz außerhalb der Vermietung</li>}
            {body.allocations.map((a) => (
              <li key={a.propertyReferenceId}>{`${name(a.propertyReferenceId)}: ${a.share ?? ''}`}</li>
            ))}
            {body.allocations.length > 0 && body.outsideLetting != null && <li>{`Außerhalb der Vermietung: ${body.outsideLetting.share}`}</li>}
            {'lettingEnd' in body && body.lettingEnd === 'SELF_USE' && <li>Grund: Selbstnutzung</li>}
          </ul>
          <p className="mt-2">Eine Zuordnung wird angehängt, nie überschrieben. Eine falsche lässt sich nur als letzte ungültig setzen und neu erfassen.</p>
        </ConfirmStep>
      ) : (
        <div>
          <button ref={step.trigger('create')} type="submit" className={buttonClass} disabled={command.sending}>
            Angaben prüfen
          </button>
        </div>
      )}
    </form>
  );
}
