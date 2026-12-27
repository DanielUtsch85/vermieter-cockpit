import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError, partitionFieldErrors, type FieldError } from '../../api/errors';
import { describeFieldError } from '../error-text';
import { useDraft } from './draft-guard';
import { ErrorState, isRetryable, secondaryButtonClass } from '../states';

/**
 * The parts the three forms of step F1 share (Issue #409): one command per intent of the user with its
 * `Idempotency-Key` (ui-guide.md §7.3), the refusal with its retry (§7.4), and a labelled input with the form's own
 * problems and the server's field errors bound to it.
 */

/** One intent: the body and its key. The same body keeps the key; a changed one gets a new key. */
interface Intent<B> {
  readonly key: string;
  readonly payload: string;
  readonly body: B;
}

export interface Refusal {
  readonly error: unknown;
  /** No answer or `5xx`: „Erneut senden“ sends the same body with the same key (never a second entry). */
  readonly retry: boolean;
}

/**
 * Sends a create command once per click: a second click while it runs does nothing; a lost answer offers the same body
 * with the same key again (`retry`); a changed input ends that offer (`changed`) and the next send is a new intent.
 */
export function useIntentCommand<B, R>(props: {
  readonly run: (body: B, key: string) => Promise<R>;
  readonly newKey: () => string;
  readonly onDone: (result: R) => void;
  readonly onRefused?: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | undefined>(undefined);
  // How often the command was answered with success: the form's `useDraftOf` takes its inputs then as saved (rule 1).
  const [answered, setAnswered] = useState(0);
  // A command on its way is a draft of the page (mre-integration.md §47.3 edge case 3).
  useDraft(sending);
  const intent = useRef<Intent<B> | undefined>(undefined);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const send = (body: B) => {
    if (inFlight.current) return;
    const payload = JSON.stringify(body);
    if (intent.current?.payload !== payload) intent.current = { key: props.newKey(), payload, body };
    const key = intent.current.key;
    inFlight.current = true;
    setSending(true);
    setRefusal(undefined);
    props
      .run(body, key)
      .then(
        (result) => {
          if (!mounted.current) return;
          intent.current = undefined;
          setAnswered((n) => n + 1);
          props.onDone(result);
        },
        (error: unknown) => {
          if (!mounted.current) return;
          props.onRefused?.();
          setRefusal({ error, retry: isRetryable(error) });
        },
      )
      .finally(() => {
        inFlight.current = false;
        if (mounted.current) setSending(false);
      });
  };
  return {
    sending,
    refusal,
    answered,
    send,
    /** „Erneut senden“: exactly the body of the open intent, with its key. */
    retry: () => {
      if (intent.current !== undefined) send(intent.current.body);
    },
    /** An input changed: the retry of the earlier body goes, the refusal's text stays. */
    changed: () => setRefusal((current) => (current === undefined ? undefined : { ...current, retry: false })),
  };
}

/** The server's field errors a form can bind, by its own control name; `patterns` maps the API's (dotted) names. */
export function boundFieldErrors<C extends string>(error: unknown, patterns: Readonly<Record<string, C>>): ReadonlyMap<C, readonly FieldError[]> {
  const map = new Map<C, FieldError[]>();
  if (!(error instanceof ApiError)) return map;
  for (const entry of partitionFieldErrors(error.fields, Object.keys(patterns)).known) {
    const control = Object.hasOwn(patterns, entry.pattern) ? patterns[entry.pattern] : undefined;
    if (control !== undefined) map.set(control, [...(map.get(control) ?? []), entry]);
  }
  return map;
}

/**
 * The refusal above a form: the general text, what it means for the entry (financing-labels.ts), every field error of
 * the answer, and „Erneut senden“ where the outcome is unknown. Takes the focus when it appears.
 */
export function CommandRefusal(props: {
  readonly refusal: Refusal;
  /** „Kein Darlehen angelegt“, „Keine Periode angelegt“, … */
  readonly what: string;
  /** What „Erneut senden“ does, in the words of the entry. */
  readonly retryText: string;
  readonly sending: boolean;
  readonly onRetry: () => void;
  /** The area's own texts (the financing area's `financingRefusalText`, the deposits' in „Kautionen“). */
  readonly refusalText: (error: unknown, what: string) => string | undefined;
  /** Below the text: what the refusal links to (an existing deposit). */
  readonly children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), [props.refusal]);
  const text = props.refusalText(props.refusal.error, props.what);
  return (
    <div ref={box} tabIndex={-1}>
      <ErrorState error={props.refusal.error}>
        {text !== undefined && <p className="mt-2">{text}</p>}
        {props.children}
        {props.refusal.retry && (
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <p>{props.retryText}</p>
            <button type="button" className={secondaryButtonClass} disabled={props.sending} onClick={props.onRetry}>
              Erneut senden
            </button>
          </div>
        )}
      </ErrorState>
    </div>
  );
}

/** A labelled input with its hint, the form's own problems (once tried) and the server's field errors. */
export function FormField(props: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly problems: readonly string[];
  readonly server: readonly FieldError[] | undefined;
  readonly render: (aria: Readonly<Record<string, string | boolean | undefined>>) => ReactNode;
}) {
  const messages = [...props.problems, ...(props.server ?? []).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}.`)];
  const hintId = `${props.id}-info`;
  const errorId = `${props.id}-fehler`;
  const described = [...(props.hint === undefined ? [] : [hintId]), ...(messages.length === 0 ? [] : [errorId])];
  const aria = { 'aria-invalid': messages.length > 0, ...(described.length === 0 ? {} : { 'aria-describedby': described.join(' ') }) };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={props.id} className="font-semibold">
        {props.label}
      </label>
      {props.render(aria)}
      {props.hint !== undefined && (
        <p id={hintId} className="text-label text-muted">
          {props.hint}
        </p>
      )}
      {messages.length > 0 && (
        <p id={errorId} className="text-label text-danger-text">
          {messages.join(' ')}
        </p>
      )}
    </div>
  );
}

/** A `<dl>` row of a card (as the Buchungsdetail's): label left, value right from `sm`, stacked below. */
export function DataRow({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[14rem_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/**
 * „Keine Angabe“ for an optional field left empty, „Nicht verfügbar“ only where a value should be there and is missing
 * (Entscheidung des Projektinhabers, 2026-12-06, zu den Ansichten von F2; ui-guide.md §4.4: never an invented value).
 */
export const NO_ENTRY = 'Keine Angabe';
export const NOT_AVAILABLE = 'Nicht verfügbar';

/** A text the API may send as `null`: „Keine Angabe“ then, or „Nicht verfügbar“ where it is `expected`. */
export function OptionalText({ value, expected = false }: { readonly value: string | null | undefined; readonly expected?: boolean }) {
  return value === null || value === undefined || value === '' ? <span className="text-muted">{expected ? NOT_AVAILABLE : NO_ENTRY}</span> : <>{value}</>;
}

/** A list of texts (Nachweise): one per line, or „Keine Angabe“ („Nicht verfügbar“ where it is `expected`). */
export function TextList({
  items,
  label,
  expected = false,
}: {
  readonly items: readonly string[] | null | undefined;
  readonly label: string;
  readonly expected?: boolean;
}) {
  if (items === null || items === undefined || items.length === 0) return <span className="text-muted">{expected ? NOT_AVAILABLE : NO_ENTRY}</span>;
  return (
    <ul aria-label={label} className="flex flex-col gap-1">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
