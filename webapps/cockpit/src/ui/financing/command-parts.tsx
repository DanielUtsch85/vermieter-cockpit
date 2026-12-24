import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../../api/errors';
import { checkReason, MAX_REASON, type ReasonProblem } from '../../rent/reconciliation-rules';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { Link } from '../Link';
import { useCommand, type CommandStage } from '../rent/use-command';
import { buttonClass, ErrorState, isRetryable, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../transactions/SplitRows';
import { financingRefusalText } from './financing-labels';

/**
 * The pattern every command of step F4 shares (Issue #409; api-design.md §41 amendment of 2026-12-23, rule 1): the form in
 * place, the „Rückfrage“ (`ConfirmStep`) quoting what will be sent, nothing sent before „Ja, …“, one request per click.
 * A `412` keeps the draft and offers „Aktuellen Stand laden“; every other refusal reads the view again and explains the
 * reason (rule 8); the same state again is „Bereits so erfasst.“ (rule 1, edge case 7). No success toast: the changed
 * row is the confirmation (ui-guide.md §4.4).
 */

/** The hrefs a refusal's details link to (`transactionIds`, `loanIds`; rule 8). */
export interface RefusalHrefs {
  readonly transaction: (transactionId: string) => string;
  /** Only where a refusal can name Loans (step F4). */
  readonly loan?: (loanId: string) => string;
}

/** The text a refusal adds beyond the general one; the financing area's by default, the deposits' in „Kautionen“. */
export type RefusalText = (error: unknown, what: string) => string | undefined;

export const REASON_TEXTS: Readonly<Record<ReasonProblem, string>> = {
  REASON_MISSING: 'Ein Grund ist Pflicht.',
  REASON_TOO_LONG: `Höchstens ${MAX_REASON} Zeichen.`,
};

const is412 = (error: unknown) => error instanceof ApiError && error.status === 412;

/** One command at a time; `true` from the call means the row changed, `false` that it was already so. */
export function useF4Command<A extends string>(props: {
  /** Reads the view again (after every answer but a `412`). */
  readonly onSettled: () => void;
  /** Every answer: closes the Rückfrage (the focus goes to the answer). */
  readonly onAnswer?: () => void;
  readonly onChanged?: (action: A) => void;
  /** Every refusal, a `412` included (the view decides what to show beyond the answer). */
  readonly onRefused?: (error: unknown) => void;
}) {
  const command = useCommand<A, boolean>({
    onDone: (action, changed) => {
      props.onAnswer?.();
      props.onSettled();
      if (changed) props.onChanged?.(action);
    },
    onRefused: (_action, error) => {
      props.onAnswer?.();
      props.onRefused?.(error);
      // 412: nothing was sent; the draft stays and the user reads the current state when they choose to.
      if (!is412(error)) props.onSettled();
    },
  });
  return {
    stage: command.stage,
    sending: command.stage.kind === 'sending',
    run: (action: A, call: () => Promise<boolean>) => command.run(action, call, isRetryable),
    reset: command.reset,
  };
}

/**
 * The later entry a `409 TERMS_NOT_LAST` or `ALLOCATION_NOT_LAST` names (`laterTermsId`, `laterAllocationSetId`; rule 4:
 * „names the later one“); undefined for any other answer.
 */
export function laterIdOf(error: unknown, reason: 'TERMS_NOT_LAST' | 'ALLOCATION_NOT_LAST'): string | undefined {
  if (!(error instanceof ApiError) || error.status !== 409 || error.details?.['reason'] !== reason) return undefined;
  const id = error.details[reason === 'TERMS_NOT_LAST' ? 'laterTermsId' : 'laterAllocationSetId'];
  return typeof id === 'string' ? id : undefined;
}

const idsIn = (error: ApiError, key: string): readonly string[] => {
  const value = error.details?.[key];
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
};

/** The bookings and Loans a refusal names, as links (rule 8: `LOAN_HAS_SPLITS`, `SPLITS_AFTER_CLOSING`, `LOAN_REFINANCES`). */
function RefusalLinks({ error, hrefs }: { readonly error: unknown; readonly hrefs: RefusalHrefs | undefined }) {
  if (hrefs === undefined || !(error instanceof ApiError) || error.status !== 409) return null;
  const transactions = idsIn(error, 'transactionIds');
  const loan = hrefs.loan;
  const loans = loan === undefined ? [] : idsIn(error, 'loanIds');
  if (transactions.length === 0 && loans.length === 0) return null;
  return (
    <ul aria-label="Betroffene Einträge" className="mt-2 flex flex-col gap-1">
      {transactions.map((id) => (
        <li key={id}>
          <Link href={hrefs.transaction(id)}>{`Buchung ${id.slice(0, 8)}`}</Link>
        </li>
      ))}
      {loans.map((id) => (
        <li key={id}>
          <Link href={loan?.(id) ?? ''}>{`Darlehen ${id.slice(0, 8)}`}</Link>
        </li>
      ))}
    </ul>
  );
}

/** The answer below a form: the refusal with its reason, the `412` with „Aktuellen Stand laden“, or „Bereits so erfasst.“ */
export function CommandAnswer<A extends string>(props: {
  readonly stage: CommandStage<A, boolean>;
  /** „Nicht ungültig gesetzt“, „Nicht abgeschlossen“, … */
  readonly what: string;
  readonly hrefs?: RefusalHrefs;
  readonly refusalText?: RefusalText;
  readonly onReload: () => void;
}) {
  const { stage } = props;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (stage.kind === 'refused' || stage.kind === 'done') box.current?.focus();
  }, [stage]);
  if (stage.kind === 'done' && !stage.value) {
    return (
      <div ref={box} tabIndex={-1} role="status">
        <Notice tone="info">Bereits so erfasst.</Notice>
      </div>
    );
  }
  if (stage.kind !== 'refused') return null;
  if (is412(stage.error)) {
    return (
      <div ref={box} tabIndex={-1}>
        <ErrorState error={stage.error}>
          <p className="mt-2">Das wurde seit dem Laden geändert. Es wurde nichts gesendet.</p>
          <div className="mt-3">
            <button type="button" className={secondaryButtonClass} onClick={props.onReload}>
              Aktuellen Stand laden
            </button>
          </div>
        </ErrorState>
      </div>
    );
  }
  const text = (props.refusalText ?? financingRefusalText)(stage.error, props.what);
  return (
    <div ref={box} tabIndex={-1}>
      <ErrorState error={stage.error}>
        {text !== undefined && <p className="mt-2">{text}</p>}
        <RefusalLinks error={stage.error} hrefs={props.hrefs} />
        {stage.retry !== undefined && (
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <p>Ob das angekommen ist, ist unklar. „Erneut senden“ schickt dasselbe mit demselben Stand; doppelt wird nichts.</p>
            <button type="button" className={secondaryButtonClass} onClick={stage.retry}>
              Erneut senden
            </button>
          </div>
        )}
      </ErrorState>
    </div>
  );
}

/** „Grund“: required, 1–500 characters after trimming (rule 2), checked once „Weiter“ was pressed. */
export function ReasonField(props: { readonly id: string; readonly value: string; readonly tried: boolean; readonly onChange: (value: string) => void }) {
  const problem = props.tried ? checkReason(props.value) : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={props.id} className="font-semibold">
        Grund
      </label>
      <textarea
        id={props.id}
        className={inputClass}
        rows={2}
        value={props.value}
        aria-invalid={problem !== undefined}
        aria-describedby={problem === undefined ? undefined : `${props.id}-fehler`}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {problem !== undefined && (
        <p id={`${props.id}-fehler`} className="text-label text-danger-text">
          {REASON_TEXTS[problem]}
        </p>
      )}
    </div>
  );
}

/** The words of a reason-only command: its button, the Rückfrage's „Ja, …“, while sending, and a refusal's lead. */
export interface VoidLabels {
  readonly open: string;
  readonly confirm: string;
  readonly sending: string;
  readonly what: string;
}

const VOID_LABELS: VoidLabels = {
  open: 'Ungültig setzen',
  confirm: 'Ja, ungültig setzen',
  sending: 'Wird ungültig gesetzt …',
  what: 'Nicht ungültig gesetzt',
};

/**
 * „Ungültig setzen“ of one entry (rules 3–5): the button opens the reason in place, „Weiter“ the Rückfrage quoting it,
 * and only „Ja, ungültig setzen“ sends. After a `412` the reason stays; after the answer the view is read again.
 */
export function VoidAction(props: {
  /** Unique on the page: the ids of the field and the Rückfrage start with it. */
  readonly id: string;
  /** The Rückfrage's heading, e.g. „Periode ab 01.01.2026 ungültig setzen?“ */
  readonly title: string;
  /** What is voided and what it means; shown in the form and in the Rückfrage. */
  readonly warning: ReactNode;
  readonly send: (reason: string) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly hrefs?: RefusalHrefs;
  readonly refusalText?: RefusalText;
  /** Every refusal, for what the view shows beyond this action (the later entry of rule 4, once the list is read again). */
  readonly onRefused?: (error: unknown) => void;
  /** The words of another reason-only command (rule 6: „Bestätigung zurückziehen“); „Ungültig setzen“ by default. */
  readonly labels?: VoidLabels;
}) {
  const labels = props.labels ?? VOID_LABELS;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'void'>();
  const command = useF4Command<'void'>({
    onSettled: props.onSettled,
    onAnswer: step.close,
    ...(props.onRefused === undefined ? {} : { onRefused: props.onRefused }),
    onChanged: () => {
      setOpen(false);
      setReason('');
      setTried(false);
    },
  });
  const { stage } = command;
  const answer = (
    <CommandAnswer
      stage={stage}
      what={labels.what}
      onReload={props.onSettled}
      {...(props.hrefs === undefined ? {} : { hrefs: props.hrefs })}
      {...(props.refusalText === undefined ? {} : { refusalText: props.refusalText })}
    />
  );
  if (!open) {
    return (
      <div className="mt-3 flex flex-col gap-3">
        {answer}
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
            {labels.open}
          </button>
        </div>
      </div>
    );
  }
  const trimmed = reason.trim();
  return (
    <div className="mt-3 flex flex-col gap-3">
      {answer}
      <div className="text-muted">{props.warning}</div>
      <ReasonField id={`${props.id}-grund`} value={reason} tried={tried} onChange={setReason} />
      {step.asking === 'void' ? (
        <ConfirmStep
          id={`${props.id}-frage`}
          level={4}
          title={props.title}
          confirmLabel={labels.confirm}
          sendingLabel={labels.sending}
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('void', () => props.send(trimmed))}
          onCancel={step.cancel}
        >
          <p>{`Grund: „${trimmed}“`}</p>
          <div className="mt-1">{props.warning}</div>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('void')}
            type="button"
            className={buttonClass}
            onClick={() => {
              setTried(true);
              if (checkReason(reason) === undefined) step.ask('void');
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
