import { useState, type FormEvent, type ReactNode } from 'react';
import type { LandBuildingAllocationDto, LandBuildingAllocationInputDto } from '../../api/acquisition-costs';
import type { AcquisitionDto } from '../../api/acquisitions';
import { newIdempotencyKey } from '../../api/client';
import {
  ALLOCATION_METHODS,
  checkAllocation,
  COMPARISON_METHODS,
  EMPTY_ALLOCATION_FORM,
  REVIEW_STATES,
  type AllocationForm,
  type AllocationProblem,
} from '../../erwerbe/cost-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { buttonClass, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { problemText } from './acquisition-labels';
import { comparisonMethodText, costRefusalText, dayText, keepsDraft, methodText, moneyText, remainingLifeText, reviewStateText } from './cost-labels';
import { allParties, partyText, type AcquisitionNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

/**
 * „Neue Aufteilung erfassen“ (acquisition.md amendment of 2026-12-25, VC-X-128 rule 8, decided question 1 variant B): the
 * fields of §27.3 and §58T, `supersedes` the current allocation (`null` for the first), one `Idempotency-Key` per intent,
 * no `If-Match` (`supersedes` is the optimistic check). The current allocation's movable parts go along unchanged, shown
 * here and named in the Rückfrage. Nothing is summed (mutation 4): `ALLOCATION_SUM_MISMATCH` comes from the backend at
 * „Gesamtbetrag“. A `409 CURRENT_ALLOCATION_CHANGED` keeps the draft with „Aktuellen Stand laden“, as a `412`.
 */

type Control =
  'total' | 'land' | 'building' | 'method' | 'review' | 'date' | 'advisor' | 'sources' | 'notes' | 'cmethod' | 'cland' | 'cbuilding' | 'csources' | 'reason';

const PROBLEMS: Readonly<Record<AllocationProblem, readonly [Control, string]>> = {
  TOTAL_INVALID: ['total', 'Bitte einen Betrag über 0 angeben, z. B. 300000,00.'],
  LAND_INVALID: ['land', 'Bitte einen Betrag angeben (0 ist möglich).'],
  BUILDING_INVALID: ['building', 'Bitte einen Betrag angeben (0 ist möglich).'],
  METHOD_MISSING: ['method', 'Bitte eine Methode wählen.'],
  REVIEW_STATE_MISSING: ['review', 'Bitte einen Prüfstand wählen.'],
  DATE_INVALID: ['date', 'Bitte ein gültiges Datum angeben oder das Feld leer lassen.'],
  COMPARISON_METHOD_MISSING: ['cmethod', 'Bitte eine Methode des Vergleichs wählen.'],
  COMPARISON_LAND_INVALID: ['cland', 'Bitte einen Betrag angeben (0 ist möglich).'],
  COMPARISON_BUILDING_INVALID: ['cbuilding', 'Bitte einen Betrag angeben (0 ist möglich).'],
  COMPARISON_SOURCES_MISSING: ['csources', 'Mindestens eine Quelle des Vergleichs ist Pflicht.'],
  COMPARISON_TOO_MANY_SOURCES: ['csources', problemText('TOO_MANY_SOURCES')],
  COMPARISON_SOURCE_TOO_LONG: ['csources', problemText('SOURCE_TOO_LONG')],
  DEVIATION_REASON_TOO_LONG: ['reason', 'Höchstens 2000 Zeichen.'],
  TOO_MANY_SOURCES: ['sources', problemText('TOO_MANY_SOURCES')],
  SOURCE_TOO_LONG: ['sources', problemText('SOURCE_TOO_LONG')],
  NOTES_TOO_LONG: ['notes', problemText('NOTES_TOO_LONG')],
};

/** `details.fields` of §27.3 at their inputs; `ALLOCATION_SUM_MISMATCH` arrives at `totalAllocableAmount`. */
const SERVER: Readonly<Record<string, Control>> = {
  totalAllocableAmount: 'total',
  'totalAllocableAmount.amount': 'total',
  'totalAllocableAmount.currency': 'total',
  landAmount: 'land',
  'landAmount.amount': 'land',
  buildingAmount: 'building',
  'buildingAmount.amount': 'building',
  method: 'method',
  reviewState: 'review',
  effectiveDate: 'date',
  advisorPartyId: 'advisor',
  sourceReferences: 'sources',
  'sourceReferences.*': 'sources',
  notes: 'notes',
  'comparison.method': 'cmethod',
  'comparison.landValue': 'cland',
  'comparison.landValue.amount': 'cland',
  'comparison.landValue.currency': 'cland',
  'comparison.buildingValue': 'cbuilding',
  'comparison.buildingValue.amount': 'cbuilding',
  'comparison.buildingValue.currency': 'cbuilding',
  'comparison.sourceReferences': 'csources',
  'comparison.sourceReferences.*': 'csources',
  deviationReason: 'reason',
};

/** Question 1, variant B: the movable parts read-only; recording them stays with the API. */
export function MovableParts({ allocation }: { readonly allocation: LandBuildingAllocationDto }) {
  if (allocation.movableParts.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-semibold">Bewegliche Anteile</h4>
      <ol aria-label="Bewegliche Anteile" className="flex flex-col gap-1">
        {allocation.movableParts.map((part, i) => (
          <li key={part.depreciationAssetId}>
            {`${i + 1}. Wirtschaftsgut ${part.depreciationAssetId}: ${moneyText(part.amount)}, Restnutzungsdauer ${remainingLifeText(part.remainingUsefulLifeMonths)} (${part.remainingUsefulLifeBasis})`}
          </li>
        ))}
      </ol>
      <p className="text-muted">Bewegliche Anteile werden über die API erfasst; die AfA-Oberfläche ist zurückgestellt.</p>
    </div>
  );
}

const RETRY_TEXT = 'Ob das angekommen ist, ist unklar. „Erneut senden“ schickt dasselbe mit demselben Schlüssel; doppelt wird nichts.';

export function AllocationCreatePanel(props: {
  readonly acquisition: AcquisitionDto;
  readonly current: LandBuildingAllocationDto | null;
  readonly names: AcquisitionNames;
  readonly create: (body: LandBuildingAllocationInputDto, key: string) => Promise<LandBuildingAllocationDto>;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<AllocationForm>(EMPTY_ALLOCATION_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'send'>();
  const command = useIntentCommand({
    run: props.create,
    newKey: props.newKey ?? newIdempotencyKey,
    onRefused: step.close,
    onDone: () => {
      setOpen(false);
      setForm(EMPTY_ALLOCATION_FORM);
      setTried(false);
      props.onSettled();
    },
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered, active: open });
  if (!open) {
    return (
      <div id="aufteilung-neu">
        <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
          Neue Aufteilung erfassen
        </button>
      </div>
    );
  }
  const currency = props.acquisition.purchasePrice.currency;
  const checked = checkAllocation(form, props.current, currency);
  const refused = command.refusal?.error;
  const server = boundFieldErrors(refused, SERVER);
  const problems = (control: Control) => (tried && !checked.ok ? checked.problems.filter((p) => PROBLEMS[p][0] === control).map((p) => PROBLEMS[p][1]) : []);
  const set = <K extends keyof AllocationForm>(key: K, value: AllocationForm[K]) => {
    command.changed();
    step.cancel();
    setForm((now) => ({ ...now, [key]: value }));
  };
  const field = (control: Control, label: string, render: (aria: Readonly<Record<string, string | boolean | undefined>>) => ReactNode, hint?: string) => (
    <FormField
      id={`aufteilung-${control}`}
      label={label}
      {...(hint === undefined ? {} : { hint })}
      problems={problems(control)}
      server={server.get(control)}
      render={render}
    />
  );
  const text = (control: Control, label: string, key: keyof AllocationForm, hint?: string) =>
    field(
      control,
      label,
      (aria) => (
        <input
          id={`aufteilung-${control}`}
          inputMode="decimal"
          autoComplete="off"
          className={inputClass}
          value={form[key] as string}
          onChange={(e) => set(key, e.target.value as never)}
          {...aria}
        />
      ),
      hint,
    );
  const choice = (control: Control, label: string, key: keyof AllocationForm, values: readonly string[], words: (code: string) => string, empty?: string) =>
    field(control, label, (aria) => (
      <select id={`aufteilung-${control}`} className={inputClass} value={form[key] as string} onChange={(e) => set(key, e.target.value as never)} {...aria}>
        {empty !== undefined && <option value="">{empty}</option>}
        {values.map((v) => (
          <option key={v} value={v}>
            {words(v)}
          </option>
        ))}
      </select>
    ));
  const area = (control: Control, label: string, key: keyof AllocationForm) =>
    field(control, label, (aria) => (
      <textarea
        id={`aufteilung-${control}`}
        rows={2}
        className={inputClass}
        value={form[key] as string}
        onChange={(e) => set(key, e.target.value as never)}
        {...aria}
      />
    ));
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('send');
  };
  const body = checked.ok ? checked.body : undefined;
  const parts = props.current?.movableParts ?? [];
  return (
    <form
      id="aufteilung-neu"
      aria-label="Neue Aufteilung erfassen"
      noValidate
      onSubmit={ask}
      className="flex flex-col gap-3 rounded-card border border-border p-4"
    >
      <h3 className="font-semibold">Neue Aufteilung erfassen</h3>
      <p>
        {props.current === null
          ? 'Die erste Aufteilung dieses Erwerbs.'
          : 'Die neue Aufteilung ersetzt die aktuelle; die aktuelle bleibt in der Historie lesbar. Das Cockpit rechnet keine Summe nach.'}
      </p>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Keine Aufteilung erfasst"
          retryText={RETRY_TEXT}
          sending={command.sending}
          onRetry={command.retry}
          refusalText={costRefusalText}
        >
          {keepsDraft(refused) && (
            <div className="mt-3">
              <button type="button" className={secondaryButtonClass} onClick={props.onSettled}>
                Aktuellen Stand laden
              </button>
            </div>
          )}
        </CommandRefusal>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {text('total', 'Gesamtbetrag', 'totalAllocableAmount')}
        {text('land', 'Boden', 'landAmount')}
        {text('building', 'Gebäude', 'buildingAmount')}
      </div>
      {choice('method', 'Methode', 'method', ALLOCATION_METHODS, methodText, 'Bitte wählen')}
      {choice('review', 'Prüfstand', 'reviewState', REVIEW_STATES, reviewStateText)}
      {field(
        'date',
        'gilt ab (optional)',
        (aria) => (
          <input
            id="aufteilung-date"
            type="date"
            className={inputClass}
            value={form.effectiveDate}
            onChange={(e) => set('effectiveDate', e.target.value)}
            {...aria}
          />
        ),
        `Leer: der Übergang (${dayText(props.acquisition.economicTransferDate)}), wie das Backend ihn setzt.`,
      )}
      {field('advisor', 'Berater (optional)', (aria) => (
        <select id="aufteilung-advisor" className={inputClass} value={form.advisorPartyId} onChange={(e) => set('advisorPartyId', e.target.value)} {...aria}>
          <option value="">Keiner</option>
          {allParties(props.names).map((p) => (
            <option key={p.partyId} value={p.partyId}>
              {p.displayName}
            </option>
          ))}
        </select>
      ))}
      {area('sources', 'Quellen (optional, eine je Zeile)', 'sourceReferences')}
      {area('notes', 'Notizen (optional)', 'notes')}
      <label className="flex min-h-touch items-center gap-2">
        <input type="checkbox" checked={form.withComparison} onChange={(e) => set('withComparison', e.target.checked)} />
        Vergleich angeben
      </label>
      {form.withComparison && (
        <fieldset className="flex min-w-0 flex-col gap-3 rounded-card border border-border p-4">
          <legend className="font-semibold">Vergleich</legend>
          {choice('cmethod', 'Methode des Vergleichs', 'comparisonMethod', COMPARISON_METHODS, comparisonMethodText, 'Bitte wählen')}
          <div className="grid gap-3 sm:grid-cols-2">
            {text('cland', 'Wert des Bodens', 'comparisonLandValue')}
            {text('cbuilding', 'Wert des Gebäudes', 'comparisonBuildingValue')}
          </div>
          {area('csources', 'Quellen des Vergleichs (Pflicht, eine je Zeile)', 'comparisonSources')}
          {area('reason', 'Begründung (optional)', 'deviationReason')}
        </fieldset>
      )}
      {parts.length > 0 && props.current !== null && (
        <div className="flex flex-col gap-1">
          <MovableParts allocation={props.current} />
          <p>Die beweglichen Anteile werden unverändert übernommen.</p>
        </div>
      )}
      {step.asking === 'send' && body !== undefined ? (
        <ConfirmStep
          id="aufteilung-frage"
          title="Neue Aufteilung jetzt erfassen?"
          confirmLabel="Ja, Aufteilung erfassen"
          sendingLabel="Wird gesendet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Gesamtbetrag: ${moneyText(body.totalAllocableAmount)}, Boden: ${moneyText(body.landAmount)}, Gebäude: ${moneyText(body.buildingAmount)}`}</li>
            <li>{`Methode: ${methodText(body.method)}, Prüfstand: ${reviewStateText(body.reviewState ?? 'UNREVIEWED')}`}</li>
            <li>{`gilt ab: ${body.effectiveDate == null ? 'Übergang' : dayText(body.effectiveDate)}`}</li>
            {body.advisorPartyId != null && <li>{`Berater: ${partyText(props.names, body.advisorPartyId)}`}</li>}
            {body.comparison != null && (
              <li>{`Vergleich: ${comparisonMethodText(body.comparison.method)}, Boden ${moneyText(body.comparison.landValue)}, Gebäude ${moneyText(body.comparison.buildingValue)}`}</li>
            )}
            {body.deviationReason != null && <li>{`Begründung: „${body.deviationReason}“`}</li>}
            <li>
              {props.current === null ? 'Ersetzt keine Aufteilung.' : `Ersetzt die aktuelle Aufteilung (${moneyText(props.current.totalAllocableAmount)}).`}
            </li>
            {parts.length > 0 && <li>{`Die beweglichen Anteile werden unverändert übernommen (${parts.length}).`}</li>}
          </ul>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('send')} type="submit" className={buttonClass} disabled={command.sending}>
            Angaben prüfen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={command.sending} onClick={() => setOpen(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </form>
  );
}
