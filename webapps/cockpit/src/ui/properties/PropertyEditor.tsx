import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { newIdempotencyKey, type DeClient } from '../../api/client';
import { ApiError, partitionFieldErrors } from '../../api/errors';
import {
  amendMreProperty,
  MRE_ADDRESS_KEYS,
  propertyConflictOf,
  readMreProperty,
  type EditableProperty,
  type MreAddressKey,
  type MrePropertyDto,
} from '../../api/mre-property-edit';
import { realmKey } from '../../query';
import { PROPERTY_TYPES, propertyTypeText } from '../../rent/properties';
import {
  amendmentOf,
  rebasedValues,
  contestedFields,
  formValuesOf,
  PROBLEM_FIELDS,
  PROPERTY_FORM_PROBLEM_TEXTS,
  type PropertyFormProblem,
  type PropertyFormValues,
} from '../../rent/property-form';
import { describeFieldError } from '../error-text';
import { buttonClass, ErrorState, isRetryable, LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { transactionKeys } from '../transactions/TransactionsArea';
import { useDraft, useDraftOf } from '../forms/draft-guard';

/** The sentence of #455 answer 4 for a house (§37.11 rule 6); the same stands in `betrieb.md`. */
export const HOUSE_IN_MRE_SENTENCE = 'In der MRE-Oberfläche nicht speichern: Sie kennt die Art „Haus“ nicht und setzt sie zurück.';

const ADDRESS_LABELS: Readonly<Record<MreAddressKey, string>> = {
  street1: 'Straße und Hausnummer',
  street2: 'Adresszusatz',
  zipCode: 'PLZ',
  city: 'Ort',
  state: 'Bundesland',
  country: 'Land',
};

const FIELD_IDS = {
  type: 'objekt-art',
  name: 'objekt-name-feld',
  description: 'objekt-beschreibung',
  surface: 'objekt-flaeche',
  address: 'objekt-adresse',
} as const;
type FieldName = keyof typeof FIELD_IDS;
/** The backend's field names the form binds (§37.11 rule 5); any other refusal is listed in the error. */
const SERVER_FIELDS = ['type', 'name', 'description', 'surface', 'address', 'address.*'] as const;

const inputClass = 'rounded-input border border-border bg-surface px-2 py-1';

/** The query of the editor's read: never shared with the list, read fresh each time the editor opens. */
export const propertyEditKey = (realmId: string, epoch: number, mrePropertyId: string) => realmKey(realmId, epoch, 'mre-property-edit', mrePropertyId);

interface Intent {
  readonly key: string;
  /** The body and the `If-Match` the key was made for: a change of either is a new intent. */
  readonly payload: string;
}

/**
 * „Bearbeiten“ on the property detail (api-design.md §37.11 rule 6, VC-X-98): loads `GET /mre-properties/{id}` and keeps
 * its `ETag`; sends only changed fields with `If-Match` and one `Idempotency-Key` per submission, the same key for its
 * retry; a `412` shows MRE's values beside the user's and keeps the input, „Übernehmen“ sends again against MRE's state.
 * After success it invalidates MRE's property lists and DE's property references. „Miete laut MRE“ is not a field
 * (question 4); `phone` and `digicode` are neither read nor sent.
 */
export function PropertyEditor(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly mrePropertyId: string;
  readonly onClose: () => void;
  readonly onSaved: () => void;
  /** A new key for one submission; injectable for tests. */
  readonly newKey?: () => string;
}) {
  const read = useQuery({
    queryKey: propertyEditKey(props.realmId, props.epoch, props.mrePropertyId),
    queryFn: ({ signal }) => readMreProperty(props.client, props.mrePropertyId, signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  if (read.status === 'pending') return <LoadingState label="Objekt wird zum Bearbeiten geladen …" />;
  if (read.status === 'error') {
    return (
      <ReadProblem error={read.error} onRetry={() => void read.refetch()}>
        <p>Die Angaben zum Bearbeiten kommen über das DE-Backend aus MRE und sind gerade nicht lesbar.</p>
        <button type="button" className={`${secondaryButtonClass} mt-2`} onClick={props.onClose}>
          Abbrechen
        </button>
      </ReadProblem>
    );
  }
  return <PropertyForm {...props} loaded={read.data} newKey={props.newKey ?? newIdempotencyKey} />;
}

function PropertyForm(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly mrePropertyId: string;
  readonly loaded: EditableProperty;
  readonly onClose: () => void;
  readonly onSaved: () => void;
  readonly newKey: () => string;
}) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<PropertyFormValues>(() => formValuesOf(props.loaded.property));
  /** The state the user edits against: the state read, or MRE's state adopted with „Übernehmen“ after a `412`. */
  const [base, setBase] = useState<EditableProperty>(props.loaded);
  const [conflict, setConflict] = useState<EditableProperty | undefined>(undefined);
  /** After „Übernehmen“: the state the user had edited before, to mark the fields both changed (decision of 2026-12-13). */
  const [adoptedFrom, setAdoptedFrom] = useState<MrePropertyDto | undefined>(undefined);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [unchanged, setUnchanged] = useState(false);
  const [refusal, setRefusal] = useState<{ readonly error: unknown; readonly retry: boolean } | undefined>(undefined);
  // mre-integration.md §47.3 rule 1: the form's changed inputs, or its request on the way, are the page's draft.
  useDraftOf(values);
  useDraft(sending);
  const intent = useRef<Intent | undefined>(undefined);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const problem = useRef<HTMLDivElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (refusal !== undefined || conflict !== undefined || adoptedFrom !== undefined) problem.current?.focus();
  }, [refusal, conflict, adoptedFrom]);

  const checked = amendmentOf(base.property, values);
  const problems: readonly PropertyFormProblem[] = checked.ok ? [] : checked.problems;

  const send = (against: EditableProperty) => {
    const result = amendmentOf(against.property, values);
    if (!result.ok || inFlight.current) return;
    if (result.changed.length === 0) {
      // A form without a change sends nothing (rule 6).
      setUnchanged(true);
      return;
    }
    const payload = JSON.stringify([against.etag, result.amendment]);
    if (intent.current?.payload !== payload) intent.current = { key: props.newKey(), payload };
    const key = intent.current.key;
    inFlight.current = true;
    setSending(true);
    setRefusal(undefined);
    setUnchanged(false);
    amendMreProperty(props.client, props.mrePropertyId, { ifMatch: against.etag, idempotencyKey: key, amendment: result.amendment })
      .then(
        () => {
          intent.current = undefined;
          // MRE's lists (the area's and Einrichtung → Objekte's) and DE's references, whose cache the command updated.
          void queryClient.invalidateQueries({ queryKey: realmKey(props.realmId, props.epoch, 'mre-property-list') });
          void queryClient.invalidateQueries({ queryKey: realmKey(props.realmId, props.epoch, 'mre-properties') });
          void queryClient.invalidateQueries({ queryKey: transactionKeys.properties(props.realmId, props.epoch) });
          if (mounted.current) props.onSaved();
        },
        (error: unknown) => {
          if (!mounted.current) return;
          const now = propertyConflictOf(error, props.mrePropertyId);
          if (now !== undefined) {
            intent.current = undefined;
            setConflict(now);
            return;
          }
          setRefusal({ error, retry: isRetryable(error) });
        },
      )
      .finally(() => {
        inFlight.current = false;
        if (mounted.current) setSending(false);
      });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    setConflict(undefined);
    send(base);
  };
  /**
   * „Übernehmen“ (Entscheidung des Projektinhabers, 2026-12-13, on #482 question 1): the form takes MRE's state now and
   * its `ETag`; the user's changes stay, every untouched field takes MRE's value. Nothing is sent: the user saves again.
   */
  const adopt = () => {
    if (conflict === undefined) return;
    setValues(rebasedValues(base.property, values, conflict.property));
    setAdoptedFrom(base.property);
    setBase(conflict);
    setConflict(undefined);
  };
  const change = (next: Partial<PropertyFormValues>) => {
    setValues((current) => ({ ...current, ...next }));
    setUnchanged(false);
    setRefusal((current) => (current === undefined ? undefined : { ...current, retry: false }));
  };

  // The fields the user changed and MRE changed differently meanwhile: before „Übernehmen“ against the 412's state, after
  // it against the adopted state. Only these show the conflict, each with MRE's value beside it.
  const marked =
    conflict !== undefined
      ? { fields: contestedFields(base.property, values, conflict.property), mre: conflict.property }
      : adoptedFrom !== undefined
        ? { fields: contestedFields(adoptedFrom, values, base.property), mre: base.property }
        : undefined;
  const markText = (name: FieldName): string | undefined =>
    marked?.fields.includes(name) === true ? `In MRE inzwischen: ${mreValueText(name, marked.mre)}. Bitte prüfen, welcher Wert gelten soll.` : undefined;
  const markLine = (name: FieldName) => {
    const text = markText(name);
    return text === undefined ? null : (
      <p id={`${FIELD_IDS[name]}-mre`} className="text-label font-semibold text-warning-text">
        {text}
      </p>
    );
  };

  const serverFields = refusal?.error instanceof ApiError ? partitionFieldErrors(refusal.error.fields, SERVER_FIELDS).known : [];
  const hint = (name: FieldName): string | undefined => {
    const texts = [
      ...(tried ? problems.filter((p) => PROBLEM_FIELDS[p] === name).map((p) => PROPERTY_FORM_PROBLEM_TEXTS[p]) : []),
      ...serverFields
        .filter((entry) => entry.pattern === name || (name === 'address' && entry.pattern === 'address.*'))
        .map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}`),
    ];
    return texts.length === 0 ? undefined : texts.join(' ');
  };
  const aria = (name: FieldName, text: string | undefined) => {
    const described = [...(text === undefined ? [] : [`${FIELD_IDS[name]}-fehler`]), ...(markText(name) === undefined ? [] : [`${FIELD_IDS[name]}-mre`])];
    return { 'aria-invalid': text !== undefined, ...(described.length === 0 ? {} : { 'aria-describedby': described.join(' ') }) };
  };
  const errorText = (name: FieldName, text: string | undefined) =>
    text === undefined ? null : (
      <p id={`${FIELD_IDS[name]}-fehler`} className="text-label text-danger-text">
        {text}
      </p>
    );

  const typeHint = hint('type');
  const nameHint = hint('name');
  const descriptionHint = hint('description');
  const surfaceHint = hint('surface');
  const addressHint = hint('address');

  return (
    <form aria-label="Objekt bearbeiten" noValidate onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-muted">Gespeichert wird in MicroRealEstate, über das DE-Backend. Gesendet werden nur geänderte Angaben.</p>
      {conflict !== undefined && (
        <div ref={problem} tabIndex={-1} role="alert" className="rounded-card border border-warning-text bg-warning-bg p-4">
          <p className="font-semibold">Das Objekt wurde inzwischen in MRE geändert.</p>
          <p>
            {`Ihre Eingabe ist erhalten. „Übernehmen“ lädt den jetzigen Stand aus MRE ins Formular; Ihre Änderungen bleiben, gesendet wird erst mit „Speichern“. ${conflictCountText(marked?.fields.length ?? 0)}`}
          </p>
          <div className="mt-3 flex flex-wrap gap-4">
            <button type="button" className={buttonClass} disabled={sending} onClick={adopt}>
              Übernehmen
            </button>
          </div>
        </div>
      )}
      {conflict === undefined && adoptedFrom !== undefined && !sending && refusal === undefined && (
        <div ref={problem} tabIndex={-1}>
          <Notice tone="info">{`Stand aus MRE übernommen, nichts gesendet. Ihre Änderungen sind erhalten. ${conflictCountText(marked?.fields.length ?? 0)} Zum Speichern „Speichern“ wählen.`}</Notice>
        </div>
      )}
      {refusal !== undefined && (
        <div ref={problem} tabIndex={-1}>
          <ErrorState error={refusal.error}>
            {refusal.retry && intent.current !== undefined && (
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <p>Ob die Änderung in MRE angekommen ist, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel.</p>
                <button type="button" className={secondaryButtonClass} disabled={sending} onClick={() => send(base)}>
                  Erneut senden
                </button>
              </div>
            )}
          </ErrorState>
        </div>
      )}
      {unchanged && <Notice tone="info">Keine Änderung: Es wurde nichts gesendet.</Notice>}
      <div className="flex flex-col gap-1">
        <label htmlFor={FIELD_IDS.type} className="font-semibold">
          Art
        </label>
        <select
          id={FIELD_IDS.type}
          className={`${inputClass} max-w-md`}
          value={values.type}
          disabled={sending}
          onChange={(event) => change({ type: PROPERTY_TYPES.find(([type]) => type === event.target.value)?.[0] ?? '' })}
          {...aria('type', typeHint)}
        >
          {values.type === '' && <option value="">Art der Immobilie wählen</option>}
          {PROPERTY_TYPES.map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </select>
        {base.property.type !== '' && values.type === '' && (
          <p className="text-label text-muted">{`In MRE steht die Art „${base.property.type}“, die das Cockpit nicht kennt. Ohne Auswahl bleibt sie, wie sie ist.`}</p>
        )}
        {values.type === 'house' && (
          <p className="text-label">{`Haus: Einfamilienhaus, Doppelhaushälfte, Reihenhaus oder Zweifamilienhaus; kein WEG-Objekt. ${HOUSE_IN_MRE_SENTENCE}`}</p>
        )}
        {markLine('type')}
        {errorText('type', typeHint)}
      </div>
      <TextField
        id={FIELD_IDS.name}
        label="Name"
        value={values.name}
        disabled={sending}
        onChange={(name) => change({ name })}
        hint={nameHint}
        aria={aria('name', nameHint)}
      >
        {markLine('name')}
        {errorText('name', nameHint)}
      </TextField>
      <div className="flex flex-col gap-1">
        <label htmlFor={FIELD_IDS.description} className="font-semibold">
          Beschreibung
        </label>
        <textarea
          id={FIELD_IDS.description}
          rows={3}
          className={inputClass}
          value={values.description}
          readOnly={sending}
          onChange={(event) => change({ description: event.target.value })}
          {...aria('description', descriptionHint)}
        />
        {markLine('description')}
        {errorText('description', descriptionHint)}
      </div>
      <TextField
        id={FIELD_IDS.surface}
        label="Fläche (m²)"
        value={values.surface}
        disabled={sending}
        inputMode="decimal"
        onChange={(surface) => change({ surface })}
        hint={surfaceHint}
        aria={aria('surface', surfaceHint)}
      >
        {markLine('surface')}
        {errorText('surface', surfaceHint)}
      </TextField>
      <fieldset id={FIELD_IDS.address} className="flex flex-col gap-2" {...aria('address', addressHint)}>
        <legend className="font-semibold">Adresse</legend>
        {MRE_ADDRESS_KEYS.map((key) => (
          <TextField
            key={key}
            id={`objekt-adresse-${key}`}
            label={ADDRESS_LABELS[key]}
            value={values.address[key]}
            disabled={sending}
            onChange={(line) => change({ address: { ...values.address, [key]: line } })}
            hint={undefined}
            aria={{}}
          />
        ))}
        {markLine('address')}
        {errorText('address', addressHint)}
      </fieldset>
      {sending && <p role="status">Änderung wird an MRE gesendet …</p>}
      <div className="flex flex-wrap gap-4">
        <button type="submit" className={buttonClass} disabled={sending}>
          {sending ? 'Wird gespeichert …' : 'Speichern'}
        </button>
        <button type="button" className={secondaryButtonClass} disabled={sending} onClick={props.onClose}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}

function TextField(props: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
  readonly hint: string | undefined;
  readonly aria: Record<string, unknown>;
  readonly inputMode?: 'decimal';
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={props.id} className="font-semibold">
        {props.label}
      </label>
      <input
        id={props.id}
        type="text"
        autoComplete="off"
        className={`${inputClass} max-w-md`}
        value={props.value}
        readOnly={props.disabled}
        {...(props.inputMode === undefined ? {} : { inputMode: props.inputMode })}
        onChange={(event) => props.onChange(event.target.value)}
        {...props.aria}
      />
      {props.children}
    </div>
  );
}

/** How many fields show the conflict: only those both the user and MRE changed (decision of 2026-12-13). */
function conflictCountText(count: number): string {
  if (count === 0) return 'Keine Ihrer Änderungen betrifft eine Angabe, die in MRE geändert wurde.';
  return count === 1
    ? 'Eine Angabe haben Sie und MRE unterschiedlich geändert; sie ist markiert, mit dem Wert aus MRE daneben.'
    : `${count} Angaben haben Sie und MRE unterschiedlich geändert; sie sind markiert, mit dem Wert aus MRE daneben.`;
}

/** MRE's value of one field as the mark says it. */
function mreValueText(name: FieldName, mre: MrePropertyDto): string {
  const quoted = (text: string) => (text === '' ? 'leer' : `„${text}“`);
  switch (name) {
    case 'type':
      return quoted(propertyTypeText(mre.type) === '–' ? '' : propertyTypeText(mre.type));
    case 'name':
      return quoted(mre.name);
    case 'description':
      return quoted(mre.description);
    case 'surface':
      return mre.surface === null ? 'leer' : `${mre.surface.replace('.', ',')} m²`;
    case 'address':
      return quoted(
        MRE_ADDRESS_KEYS.map((key) => mre.address[key])
          .filter((line) => line !== '')
          .join(', '),
      );
  }
}
