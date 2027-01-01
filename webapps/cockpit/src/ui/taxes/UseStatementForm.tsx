import { useState, type ReactNode } from 'react';
import { ApiError, type FieldError } from '../../api/errors';
import { createUseStatement, type CreateUseStatementInputDto } from '../../api/use-statements';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { describeFieldError } from '../error-text';
import { useDraftOf } from '../forms/draft-guard';
import { CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { inputClass } from '../forms/input-class';
import { buttonClass, secondaryButtonClass } from '../states';
import { taxRefusalText, type TaxCommands } from './tax-commands';
import { checkUseDraft, emptyPeriod, MAX_PERIODS, NONE, REDUCED_RENT, type PeriodControl, type PeriodDraft, type UseDraft } from './use-draft';
import {
  BASIS_CODES,
  basisText,
  CONFIRM_LABEL,
  CONFIRM_TEXT,
  confirmTitle,
  FORECAST_CODES,
  FORECAST_LABEL,
  forecastText,
  forecastWord,
  fieldText,
  fieldsText,
  INPUT_LABELS,
  L,
  NO_FORECAST,
  NOT_ENTERED,
  REDUCED_RENT_HINT,
  SENDING_LABEL,
  STATEMENT_EXISTS,
  UNPROCESSABLE_USE_TEXTS,
  USE_CODES,
  useText,
  WHOLE_OBJECT_HINT,
} from './use-labels';

/**
 * „Nutzung angeben“ (taxation.md §58ZA, VC-X-134 code PR 2, the form items 1–8; ui-guide.md §6.13 T51–T78): 1–12
 * periods with „von“, „bis“ and „Nutzung“ (none preselected), the inputs of `REDUCED_RENT` only on that use and only
 * then sent, the note, the form's own problems before „Weiter“ (T54), the Rückfrage (T61–T63) and one request per click
 * with an `Idempotency-Key` per intent and no `If-Match`. After every answer the view and the list are read again; the
 * draft stays after a refusal (`409 USE_STATEMENT_EXISTS`: T70). A `422` is shown at the period it names, a `400` field
 * error at its control. No ratio, tier or share is computed for a preview.
 */

const day = (value: string) => formatBusinessDate(value) ?? value;
const money = (amount: { readonly amount: string; readonly currency: string } | null | undefined) =>
  amount === null || amount === undefined ? '' : (formatMoney(amount) ?? `${amount.amount} ${amount.currency}`);

/** A `422` of the create bound to its period: the text with „Zeitraum {index + 1}“ and the controls it names. */
interface BoundRefusal {
  readonly index: number;
  readonly text: string;
  readonly controls: readonly PeriodControl[];
}

const CONTROL_FIELDS: ReadonlySet<string> = new Set([
  'from',
  'until',
  'use',
  'agreedRent',
  'agreedRentEvidence',
  'localRent',
  'localRentBasis',
  'localRentEvidence',
  'forecast',
  'forecastEvidence',
]);
const asControl = (field: string): PeriodControl | undefined => (CONTROL_FIELDS.has(field) ? (field as PeriodControl) : undefined);

function unprocessableOf(error: unknown): BoundRefusal | undefined {
  if (!(error instanceof ApiError) || error.status !== 422) return undefined;
  const words = UNPROCESSABLE_USE_TEXTS[error.code];
  const index = error.details?.['index'];
  if (words === undefined || typeof index !== 'number' || !Number.isInteger(index) || index < 0) return undefined;
  const raw = error.details?.['fields'];
  const fields = Array.isArray(raw) ? raw.filter((f): f is string => typeof f === 'string') : [];
  const year = error.details?.['year'];
  const text = words(index + 1, { year: typeof year === 'number' || typeof year === 'string' ? String(year) : '', fields: fieldsText(fields) });
  const named = fields.map(asControl).filter((c): c is PeriodControl => c !== undefined);
  const controls: PeriodControl[] = error.code.startsWith('PERIOD')
    ? ['from', 'until']
    : error.code === 'REDUCED_RENT_INPUT_NOT_ALLOWED'
      ? ['use', ...named]
      : named;
  return { index, text, controls };
}

/** The refusal texts of „Nutzung angeben“: T70, T71–T76 and T78, else the existing texts of „Steuern“. */
export function statementRefusalText(error: unknown, what: string): string | undefined {
  if (error instanceof ApiError && error.status === 409 && error.details?.['reason'] === 'USE_STATEMENT_EXISTS') return `${what}. ${STATEMENT_EXISTS}`;
  const bound = unprocessableOf(error);
  if (bound !== undefined) return `${what}. ${bound.text}`;
  return taxRefusalText(error, what);
}

/** A `400`'s field errors by period and control (`periods.{i}.{field}`, `…amount`, `….{k}`), and those of `notes`. */
function serverErrorsOf(error: unknown): { readonly periods: ReadonlyMap<string, readonly FieldError[]>; readonly notes: readonly FieldError[] } {
  const periods = new Map<string, FieldError[]>();
  const notes: FieldError[] = [];
  if (!(error instanceof ApiError) || error.status !== 400) return { periods, notes };
  for (const entry of error.fields) {
    if (entry.field === 'notes') notes.push(entry);
    const match = /^periods\.(\d+)\.([A-Za-z]+)(?:\..*)?$/.exec(entry.field);
    const control = match === null ? undefined : asControl(match[2] ?? '');
    if (match === null || control === undefined) continue;
    const key = `${match[1] ?? ''}.${control}`;
    periods.set(key, [...(periods.get(key) ?? []), entry]);
  }
  return { periods, notes };
}

/** One line per period of the Rückfrage, as it will be sent (dates, use; on REDUCED_RENT the two rents, the basis and the forecast). */
function summaryOf(period: CreateUseStatementInputDto['periods'][number], n: number): string {
  const head = `${L.period(n)}: ${day(period.from)} bis ${day(period.until)}, ${useText(period.use)}`;
  if (period.use !== REDUCED_RENT) return head;
  return [
    head,
    `${fieldText('agreedRent')} ${money(period.agreedRent)}`,
    `${fieldText('localRent')} ${money(period.localRent)}`,
    `${INPUT_LABELS.localRentBasis}: ${period.localRentBasis === null || period.localRentBasis === undefined ? '' : basisText(period.localRentBasis)}`,
    forecastText(period.forecast ?? null),
  ].join(', ');
}

export function UseStatementForm(props: { readonly year: number; readonly commands: TaxCommands; readonly initial: UseDraft; readonly onClose: () => void }) {
  const { commands, year } = props;
  const [draft, setDraft] = useState<UseDraft>(props.initial);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({
    run: (body: CreateUseStatementInputDto, key: string) => createUseStatement(commands.client, commands.propertyReferenceId, body, key),
    newKey: commands.newKey,
    onDone: () => {
      step.close();
      commands.settle();
      props.onClose();
    },
    // Every refusal reads the view and the list again; the draft stays.
    onRefused: () => {
      step.close();
      commands.settle();
    },
  });
  // §47.3 rule 1: the changed inputs of the open form are the page's draft.
  useDraftOf(draft, { answered: command.answered });
  const change = (next: UseDraft) => {
    setDraft(next);
    command.changed();
  };
  const changePeriod = (index: number, patch: Partial<PeriodDraft>) =>
    change({ ...draft, periods: draft.periods.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  const { body, problems, invalid } = checkUseDraft(year, draft);
  const error = command.refusal?.error;
  const bound = unprocessableOf(error);
  const server = serverErrorsOf(error);
  return (
    <section aria-labelledby="nutzung-angeben" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-3">
      <h3 id="nutzung-angeben" className="font-semibold">
        {L.enter}
      </h3>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what={NOT_ENTERED}
          retryText="Ob die Angabe angekommen ist, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; die Angabe entsteht dadurch nicht doppelt."
          sending={command.sending}
          onRetry={command.retry}
          refusalText={statementRefusalText}
        />
      )}
      <fieldset disabled={step.asking !== undefined || command.sending} className="flex min-w-0 flex-col gap-3">
        {draft.periods.map((period, index) => (
          <PeriodFields
            key={index}
            index={index}
            period={period}
            tried={tried}
            invalid={invalid.get(index)}
            bound={bound?.index === index ? bound : undefined}
            server={server.periods}
            canRemove={draft.periods.length > 1}
            onChange={(patch) => changePeriod(index, patch)}
            onRemove={() => change({ ...draft, periods: draft.periods.filter((_, i) => i !== index) })}
          />
        ))}
        {draft.periods.length < MAX_PERIODS && (
          <div>
            <button type="button" className={secondaryButtonClass} onClick={() => change({ ...draft, periods: [...draft.periods, emptyPeriod()] })}>
              {L.add}
            </button>
          </div>
        )}
        <p className="text-label text-muted">{WHOLE_OBJECT_HINT}</p>
        <FormField
          id="nutzung-notiz"
          label={L.notes}
          problems={[]}
          server={server.notes}
          render={(aria) => (
            <textarea
              id="nutzung-notiz"
              className={inputClass}
              rows={2}
              maxLength={2000}
              value={draft.notes}
              onChange={(e) => change({ ...draft, notes: e.target.value })}
              {...aria}
            />
          )}
        />
      </fieldset>
      {tried && problems.length > 0 && (
        <ul role="alert" aria-label="Probleme der Angabe" className="text-label text-danger-text">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {step.asking === 'create' && body !== undefined ? (
        <ConfirmStep
          id="nutzung-angeben-frage"
          level={4}
          title={confirmTitle(year)}
          confirmLabel={CONFIRM_LABEL}
          sendingLabel={SENDING_LABEL}
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="flex flex-col gap-1">
            {body.periods.map((p, i) => (
              <li key={i}>{summaryOf(p, i + 1)}</li>
            ))}
          </ul>
          <p className="mt-1">{CONFIRM_TEXT}</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('create')}
            type="button"
            className={buttonClass}
            onClick={() => {
              setTried(true);
              if (body !== undefined) step.ask('create');
            }}
          >
            {L.next}
          </button>
          <button type="button" className={secondaryButtonClass} onClick={props.onClose}>
            {L.cancel}
          </button>
        </div>
      )}
    </section>
  );
}

/** A group of radio buttons with a legend; nothing preselected where `value` is `NONE` and no option has it. */
function Choice(props: {
  readonly id: string;
  readonly legend: string;
  readonly value: string;
  readonly options: readonly (readonly [value: string, label: string])[];
  readonly invalid: boolean;
  readonly messages: readonly string[];
  readonly onChange: (value: string) => void;
}) {
  return (
    <fieldset
      className="flex min-w-0 flex-col gap-1"
      aria-invalid={props.invalid}
      aria-describedby={props.messages.length > 0 ? `${props.id}-fehler` : undefined}
    >
      <legend className="font-semibold">{props.legend}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {props.options.map(([value, label]) => (
          <label key={value} className="flex min-h-touch items-center gap-2">
            <input type="radio" name={props.id} value={value} checked={props.value === value} onChange={() => props.onChange(value)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {props.messages.length > 0 && (
        <p id={`${props.id}-fehler`} className="text-label text-danger-text">
          {props.messages.join(' ')}
        </p>
      )}
    </fieldset>
  );
}

const describeServer = (entries: readonly FieldError[] | undefined) =>
  (entries ?? []).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}.`);

/** One period of the form: „von“, „bis“, „Nutzung“, and on REDUCED_RENT its inputs with T60. */
function PeriodFields(props: {
  readonly index: number;
  readonly period: PeriodDraft;
  readonly tried: boolean;
  readonly invalid: ReadonlySet<PeriodControl> | undefined;
  readonly bound: BoundRefusal | undefined;
  readonly server: ReadonlyMap<string, readonly FieldError[]>;
  readonly canRemove: boolean;
  readonly onChange: (patch: Partial<PeriodDraft>) => void;
  readonly onRemove: () => void;
}) {
  const { index, period } = props;
  const n = index + 1;
  const id = (control: PeriodControl) => `nutzung-${index}-${control}`;
  const flagged = (control: PeriodControl) => (props.tried && props.invalid?.has(control) === true) || props.bound?.controls.includes(control) === true;
  const serverOf = (control: PeriodControl) => props.server.get(`${index}.${control}`);
  const text = (control: PeriodControl, label: string, render: (aria: Readonly<Record<string, string | boolean | undefined>>) => ReactNode) => (
    <FormField
      id={id(control)}
      label={label}
      problems={[]}
      server={serverOf(control)}
      render={(aria) =>
        render({
          ...aria,
          'aria-invalid': flagged(control) || (serverOf(control)?.length ?? 0) > 0,
          ...(props.bound?.controls.includes(control) === true
            ? { 'aria-describedby': [aria['aria-describedby'], `nutzung-${index}-abgelehnt`].filter((v) => typeof v === 'string').join(' ') }
            : {}),
        })
      }
    />
  );
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-card border border-border p-3">
      <legend className="font-semibold">{L.period(n)}</legend>
      {props.bound !== undefined && (
        <p id={`nutzung-${index}-abgelehnt`} className="text-label text-danger-text">
          {props.bound.text}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {text('from', L.from, (aria) => (
          <input id={id('from')} type="date" className={inputClass} value={period.from} onChange={(e) => props.onChange({ from: e.target.value })} {...aria} />
        ))}
        {text('until', L.until, (aria) => (
          <input
            id={id('until')}
            type="date"
            className={inputClass}
            value={period.until}
            onChange={(e) => props.onChange({ until: e.target.value })}
            {...aria}
          />
        ))}
      </div>
      <Choice
        id={id('use')}
        legend={L.use}
        value={period.use}
        options={USE_CODES.map((code) => [code, useText(code)] as const)}
        invalid={flagged('use')}
        messages={describeServer(serverOf('use'))}
        onChange={(use) => props.onChange({ use })}
      />
      {period.use === REDUCED_RENT && (
        <div className="flex flex-col gap-2">
          <p className="text-label text-muted">{REDUCED_RENT_HINT}</p>
          {text('agreedRent', INPUT_LABELS.agreedRent, (aria) => (
            <input
              id={id('agreedRent')}
              inputMode="decimal"
              className={inputClass}
              value={period.agreedRent}
              onChange={(e) => props.onChange({ agreedRent: e.target.value })}
              {...aria}
            />
          ))}
          {text('agreedRentEvidence', INPUT_LABELS.agreedRentEvidence, (aria) => (
            <textarea
              id={id('agreedRentEvidence')}
              className={inputClass}
              rows={2}
              value={period.agreedRentEvidence}
              onChange={(e) => props.onChange({ agreedRentEvidence: e.target.value })}
              {...aria}
            />
          ))}
          {text('localRent', INPUT_LABELS.localRent, (aria) => (
            <input
              id={id('localRent')}
              inputMode="decimal"
              className={inputClass}
              value={period.localRent}
              onChange={(e) => props.onChange({ localRent: e.target.value })}
              {...aria}
            />
          ))}
          <Choice
            id={id('localRentBasis')}
            legend={INPUT_LABELS.localRentBasis}
            value={period.localRentBasis}
            options={BASIS_CODES.map((code) => [code, basisText(code)] as const)}
            invalid={flagged('localRentBasis')}
            messages={describeServer(serverOf('localRentBasis'))}
            onChange={(localRentBasis) => props.onChange({ localRentBasis })}
          />
          {text('localRentEvidence', INPUT_LABELS.localRentEvidence, (aria) => (
            <textarea
              id={id('localRentEvidence')}
              className={inputClass}
              rows={2}
              value={period.localRentEvidence}
              onChange={(e) => props.onChange({ localRentEvidence: e.target.value })}
              {...aria}
            />
          ))}
          <Choice
            id={id('forecast')}
            legend={FORECAST_LABEL}
            value={period.forecast}
            options={[[NONE, NO_FORECAST] as const, ...FORECAST_CODES.map((code) => [code, forecastWord(code)] as const)]}
            invalid={flagged('forecast')}
            messages={describeServer(serverOf('forecast'))}
            onChange={(forecast) => props.onChange({ forecast })}
          />
          {period.forecast !== NONE &&
            text('forecastEvidence', INPUT_LABELS.forecastEvidence, (aria) => (
              <textarea
                id={id('forecastEvidence')}
                className={inputClass}
                rows={2}
                value={period.forecastEvidence}
                onChange={(e) => props.onChange({ forecastEvidence: e.target.value })}
                {...aria}
              />
            ))}
        </div>
      )}
      {props.canRemove && (
        <div>
          <button type="button" className={secondaryButtonClass} onClick={props.onRemove}>
            {L.remove}
          </button>
        </div>
      )}
    </fieldset>
  );
}
