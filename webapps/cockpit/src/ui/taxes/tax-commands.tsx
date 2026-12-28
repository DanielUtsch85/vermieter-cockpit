import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import type { DeClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import type { PartyDto } from '../../api/loans';
import { useF4Command } from '../forms/command-parts';
import { useFollowCurrent } from '../forms/draft-guard';
import type { CommandStage } from '../forms/use-command';
import { ErrorState, Notice, secondaryButtonClass } from '../states';

/**
 * What the commands of „Steuern“, code PR 2, share (taxation.md amendment of 2026-12-25, VC-X-131 rules 7, 8 and 10;
 * ui-guide.md §6.13: „Einordnen mit Rückfrage wie in Schritt F4 der Finanzierung (If-Match, Idempotency-Key, 412 behält
 * den Entwurf)“): the context the view's items and year flags read their commands from, the refusal texts by code, and
 * the answer below a command. After every answer the view is read again (`settle`); the cockpit never patches a figure.
 */

export interface TaxCommands {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly propertyReferenceId: string;
  readonly year: number;
  /** The Realm's Parties: the adviser to choose and to name. */
  readonly parties: readonly PartyDto[];
  /** A new `Idempotency-Key` for one intent. */
  readonly newKey: () => string;
  /** Reads the view, the classifications, their histories and the acknowledgements again. */
  readonly settle: () => void;
}

const TaxCommandsContext = createContext<TaxCommands | undefined>(undefined);

export function TaxCommandsProvider({ value, children }: { readonly value: TaxCommands | undefined; readonly children: ReactNode }) {
  return <TaxCommandsContext.Provider value={value}>{children}</TaxCommandsContext.Provider>;
}

/** The commands of the view; undefined where the view is shown without them. */
export const useTaxCommands = (): TaxCommands | undefined => useContext(TaxCommandsContext);

/** Rule 10: what DE found, and what the user can do in DE; never advice. */
const CONFLICT_TEXTS: Readonly<Record<string, string>> = {
  CLASSIFICATION_SUPERSEDED: 'Diese Einordnung ist inzwischen durch eine neuere ersetzt. Die Sicht wurde neu geladen.',
  ADVISOR_CONFIRMED: 'Die Einordnung ist als vom Steuerberater bestätigt erfasst (laut Eingabe). Ändern lässt sie sich nur durch „Neu einordnen“.',
  SOURCE_NOT_COUNTED: 'Die Quelle dieses Postens zählt nicht mehr (korrigiert, storniert oder ungültig). Bitte die Quelle prüfen.',
  RULE_NOT_REGISTERED: 'Die Regel dieser Einordnung ist in DE nicht mehr vorhanden. Bitte neu einordnen.',
  NO_APPLICABLE_RULE: 'Für das Datum dieses Postens hat DE keine Regel.',
  CLASSIFICATION_EXISTS: 'Für diesen Posten gibt es inzwischen eine Einordnung. Die Sicht wurde neu geladen; bitte erneut prüfen.',
  NOT_CURRENT_CLASSIFICATION: 'Die Einordnung, die ersetzt werden sollte, ist nicht mehr die aktuelle. Die Sicht wurde neu geladen; bitte erneut prüfen.',
  CHANGE_NOT_FLAGGED: 'Diese Änderung steht für dieses Jahr nicht mehr unter den Hinweisen. Die Sicht wurde neu geladen.',
  CHANGE_AMBIGUOUS: 'Zu dieser Änderung gibt es mehrere Arten. Die Sicht wurde neu geladen; bitte den Eintrag erneut wählen.',
};

const UNPROCESSABLE_TEXTS: Readonly<Record<string, string>> = {
  TREATMENT_NOT_ALLOWED: 'Diese Behandlung ist für die Art der Buchung nicht möglich.',
  // VC-X-138 Teil 2 (§58B Amendment of 2026-12-27, decided question 2): the evidence of „Zählt nicht“ on a deductible expense.
  EXCLUSION_EVIDENCE_REQUIRED: '„Zählt nicht“ bei einer sofort abziehbaren Ausgabe braucht mindestens einen Beleg.',
};

/** The text a refusal adds beyond the general one (`ErrorState`), by its code or `reason`. */
export function taxRefusalText(error: unknown, what: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (error.status === 400) return `${what}: Der Server hat die Angaben abgelehnt. Die betroffenen Angaben sind genannt.`;
  if (error.status === 404) return `${what}. Ein genannter Eintrag ist in diesem Bestand nicht vorhanden.`;
  if (error.status === 422) return `${what}. ${UNPROCESSABLE_TEXTS[error.code] ?? `Der Server hat die Angaben abgelehnt (${error.code}).`}`;
  if (error.status === 409) {
    const reason = typeof error.details?.['reason'] === 'string' ? error.details['reason'] : '';
    if (Object.hasOwn(CONFLICT_TEXTS, reason)) return `${what}. ${CONFLICT_TEXTS[reason] ?? ''}`;
    if (reason === '') return `${what}: Derselbe Vorgang wurde schon mit anderen Angaben gesendet. Bitte die Sicht prüfen.`;
    return `${what}: Der Vorgang wurde abgelehnt (${reason}). Die Sicht wurde neu geladen.`;
  }
  return undefined;
}

export const is412 = (error: unknown): boolean => error instanceof ApiError && error.status === 412;

/** Edge case „Concurrent change“: the words of a `412` on a classification and on an acknowledgement (`ATTRIBUTION_CHANGE_DIFFERS`). */
export const CLASSIFICATION_CHANGED = 'Die Einordnung wurde inzwischen geändert.';
export const ACKNOWLEDGEMENT_CHANGED = 'Die Kenntnisnahme wurde inzwischen geändert.';
export const CHANGE_DIFFERS = 'Die Änderung sieht inzwischen anders aus als angezeigt.';
const KEPT = 'Es wurde nichts gesendet; die Sicht wurde neu geladen, Ihre Angaben sind erhalten. Bitte prüfen und erneut senden.';

/** The `412` answer: its words, nothing sent, the draft kept. */
export function StaleAnswer({ error, text }: { readonly error: unknown; readonly text: string }) {
  return (
    <ErrorState error={error}>
      <p className="mt-2">{`${text} ${KEPT}`}</p>
    </ErrorState>
  );
}

/**
 * One review step or withdraw at a time (step F4's `useF4Command`): one request per click, a `412` reads the view and
 * the classification again and keeps the draft (edge case „Concurrent change“), every other answer reads them again too.
 */
export function useTaxCommand<A extends string>(props: { readonly settle: () => void; readonly onAnswer: () => void; readonly onChanged: () => void }) {
  // §47.3 rule 6: after a `412` the draft's base takes the version read next, so „erneut senden“ sends that one.
  const follow = useFollowCurrent();
  return useF4Command<A>({
    onSettled: props.settle,
    onAnswer: props.onAnswer,
    onChanged: props.onChanged,
    onRefused: (error) => {
      if (is412(error)) {
        follow();
        props.settle();
      }
    },
  });
}

/** The answer below a review step or a withdraw: the `412` words, the refusal with its text, or „Bereits so erfasst.“ */
export function TaxCommandAnswer<A extends string>(props: { readonly stage: CommandStage<A, boolean>; readonly what: string; readonly staleText: string }) {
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
  const text = taxRefusalText(stage.error, props.what);
  return (
    <div ref={box} tabIndex={-1}>
      {is412(stage.error) ? (
        <StaleAnswer error={stage.error} text={props.staleText} />
      ) : (
        <ErrorState error={stage.error}>
          {text !== undefined && <p className="mt-2">{text}</p>}
          {stage.retry !== undefined && (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <p>Ob das angekommen ist, ist unklar. „Erneut senden“ schickt dasselbe mit demselben Stand; doppelt wird nichts.</p>
              <button type="button" className={secondaryButtonClass} onClick={stage.retry}>
                Erneut senden
              </button>
            </div>
          )}
        </ErrorState>
      )}
    </div>
  );
}
