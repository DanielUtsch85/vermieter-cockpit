import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { AcquisitionCostDto, AcquisitionCostInputDto, AcquisitionPaymentDto, AcquisitionPaymentInputDto } from '../../api/acquisition-costs';
import type { AcquisitionDto } from '../../api/acquisitions';
import { newIdempotencyKey } from '../../api/client';
import type { PageDto, TransactionListItemDto } from '../../api/transactions';
import {
  checkCost,
  checkPayment,
  COST_CATEGORIES,
  EMPTY_COST_FORM,
  EMPTY_PAYMENT_FORM,
  PRICE_TARGET,
  type CostForm,
  type CostProblem,
  type PaymentForm,
  type PaymentProblem,
} from '../../erwerbe/cost-draft';
import { formatTransactionAmount } from '../../format/money';
import { decimalToInput } from '../../transactions/split-amount';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { buttonClass, LoadingState, ReadProblem, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { problemText } from './acquisition-labels';
import { costCategoryText, costRefusalText, dayText, moneyText } from './cost-labels';
import { allParties, partyText, type AcquisitionNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

/**
 * „Kosten erfassen“ and „Zahlung verknüpfen“ (acquisition.md amendment of 2026-12-25, VC-X-128 rules 7 and 10, decided
 * question 5): each in place, with the Rückfrage quoting what is sent and the `Idempotency-Key` of the intent. The booking
 * chooser reads the property's confirmed, current bookings in a chosen range (first page of 50) and offers only outflows;
 * the amount is prefilled with the booking's as sent and the backend caps it (edge case 6: the figures of a refusal as
 * sent, the draft kept).
 */

/** The bookings' date range of the chooser; empty ends are not sent. */
export interface BookingRange {
  readonly from: string;
  readonly to: string;
}

export interface CostCalls {
  readonly createCost: (body: AcquisitionCostInputDto, key: string) => Promise<AcquisitionCostDto>;
  readonly voidCost: (cost: AcquisitionCostDto, reason: string) => Promise<AcquisitionCostDto>;
  readonly linkPayment: (body: AcquisitionPaymentInputDto, key: string) => Promise<AcquisitionPaymentDto>;
  readonly unlinkPayment: (payment: AcquisitionPaymentDto, reason: string) => Promise<AcquisitionPaymentDto>;
  readonly bookingsKey: (range: BookingRange) => QueryKey;
  readonly bookings: (range: BookingRange, signal: AbortSignal) => Promise<PageDto<TransactionListItemDto>>;
}

const COST_TEXTS: Readonly<Record<CostProblem | PaymentProblem, string>> = {
  CATEGORY_MISSING: 'Bitte eine Art wählen.',
  AMOUNT_INVALID: 'Bitte einen Betrag über 0 angeben, z. B. 1500,00.',
  DATE_INVALID: 'Bitte ein gültiges Datum angeben oder das Feld leer lassen.',
  TOO_MANY_SOURCES: problemText('TOO_MANY_SOURCES'),
  SOURCE_TOO_LONG: problemText('SOURCE_TOO_LONG'),
  NOTES_TOO_LONG: problemText('NOTES_TOO_LONG'),
  BOOKING_MISSING: 'Bitte eine Buchung wählen.',
  TARGET_MISSING: 'Bitte „Kaufpreis“ oder Kosten wählen.',
};

type CostControl = 'category' | 'amount' | 'date' | 'party' | 'sources' | 'notes';
const COST_CONTROL: Readonly<Record<CostProblem, CostControl>> = {
  CATEGORY_MISSING: 'category',
  AMOUNT_INVALID: 'amount',
  DATE_INVALID: 'date',
  TOO_MANY_SOURCES: 'sources',
  SOURCE_TOO_LONG: 'sources',
  NOTES_TOO_LONG: 'notes',
};
const COST_SERVER: Readonly<Record<string, CostControl>> = {
  category: 'category',
  amount: 'amount',
  'amount.amount': 'amount',
  'amount.currency': 'amount',
  incurredDate: 'date',
  counterpartyPartyId: 'party',
  sourceReferences: 'sources',
  'sourceReferences.*': 'sources',
  notes: 'notes',
};

const RETRY_TEXT = 'Ob das angekommen ist, ist unklar. „Erneut senden“ schickt dasselbe mit demselben Schlüssel; doppelt wird nichts.';

function Opener(props: { readonly id: string; readonly label: string; readonly onOpen: () => void }) {
  return (
    <div id={props.id}>
      <button type="button" className={secondaryButtonClass} onClick={props.onOpen}>
        {props.label}
      </button>
    </div>
  );
}

function Buttons(props: { readonly trigger: (node: HTMLButtonElement | null) => void; readonly sending: boolean; readonly onCancel: () => void }) {
  return (
    <div className="flex flex-wrap gap-4">
      <button ref={props.trigger} type="submit" className={buttonClass} disabled={props.sending}>
        Angaben prüfen
      </button>
      <button type="button" className={secondaryButtonClass} disabled={props.sending} onClick={props.onCancel}>
        Abbrechen
      </button>
    </div>
  );
}

/** „Kosten erfassen“: Art, Betrag (> 0), Datum, Gegenpartei (any status), Quellen, Notizen. */
export function CostCreatePanel(props: {
  readonly acquisition: AcquisitionDto;
  readonly names: AcquisitionNames;
  readonly calls: CostCalls;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<CostForm>(EMPTY_COST_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'send'>();
  const command = useIntentCommand({
    run: props.calls.createCost,
    newKey: props.newKey ?? newIdempotencyKey,
    onRefused: step.close,
    onDone: () => {
      setOpen(false);
      setForm(EMPTY_COST_FORM);
      setTried(false);
      props.onSettled();
    },
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered, active: open });
  if (!open) return <Opener id="kosten-erfassen" label="Kosten erfassen" onOpen={() => setOpen(true)} />;
  const checked = checkCost(form, props.acquisition.purchasePrice.currency);
  const server = boundFieldErrors(command.refusal?.error, COST_SERVER);
  const problems = (control: CostControl) =>
    tried && !checked.ok ? checked.problems.filter((p) => COST_CONTROL[p] === control).map((p) => COST_TEXTS[p]) : [];
  const set = (key: keyof CostForm, value: string) => {
    command.changed();
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  const field = (control: CostControl, label: string, render: (aria: Readonly<Record<string, string | boolean | undefined>>) => ReactNode) => (
    <FormField id={`kosten-${control}`} label={label} problems={problems(control)} server={server.get(control)} render={render} />
  );
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('send');
  };
  const body = checked.ok ? checked.body : undefined;
  return (
    <form id="kosten-erfassen" aria-label="Kosten erfassen" noValidate onSubmit={ask} className="flex flex-col gap-3 rounded-card border border-border p-4">
      <h3 className="font-semibold">Kosten erfassen</h3>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Keine Kosten erfasst"
          retryText={RETRY_TEXT}
          sending={command.sending}
          onRetry={command.retry}
          refusalText={costRefusalText}
        />
      )}
      {field('category', 'Art', (aria) => (
        <select id="kosten-category" className={inputClass} value={form.category} onChange={(e) => set('category', e.target.value)} {...aria}>
          <option value="">Bitte wählen</option>
          {COST_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {costCategoryText(c)}
            </option>
          ))}
        </select>
      ))}
      {field('amount', 'Betrag', (aria) => (
        <input
          id="kosten-amount"
          inputMode="decimal"
          autoComplete="off"
          className={inputClass}
          value={form.amount}
          onChange={(e) => set('amount', e.target.value)}
          {...aria}
        />
      ))}
      {field('date', 'Datum (optional)', (aria) => (
        <input id="kosten-date" type="date" className={inputClass} value={form.incurredDate} onChange={(e) => set('incurredDate', e.target.value)} {...aria} />
      ))}
      {field('party', 'Gegenpartei (optional)', (aria) => (
        <select
          id="kosten-party"
          className={inputClass}
          value={form.counterpartyPartyId}
          onChange={(e) => set('counterpartyPartyId', e.target.value)}
          {...aria}
        >
          <option value="">Keine</option>
          {allParties(props.names).map((p) => (
            <option key={p.partyId} value={p.partyId}>
              {p.status === 'ACTIVE' ? p.displayName : `${p.displayName} (nicht aktiv)`}
            </option>
          ))}
        </select>
      ))}
      {field('sources', 'Quellen (optional, eine je Zeile)', (aria) => (
        <textarea
          id="kosten-sources"
          rows={2}
          className={inputClass}
          value={form.sourceReferences}
          onChange={(e) => set('sourceReferences', e.target.value)}
          {...aria}
        />
      ))}
      {field('notes', 'Notizen (optional)', (aria) => (
        <textarea id="kosten-notes" rows={2} className={inputClass} value={form.notes} onChange={(e) => set('notes', e.target.value)} {...aria} />
      ))}
      {step.asking === 'send' && body !== undefined ? (
        <ConfirmStep
          id="kosten-frage"
          title="Kosten jetzt erfassen?"
          confirmLabel="Ja, Kosten erfassen"
          sendingLabel="Wird gesendet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Art: ${costCategoryText(body.category)}`}</li>
            <li>{`Betrag: ${moneyText(body.amount)}`}</li>
            <li>{`Datum: ${dayText(body.incurredDate)}`}</li>
            <li>{`Gegenpartei: ${body.counterpartyPartyId == null ? 'keine' : partyText(props.names, body.counterpartyPartyId)}`}</li>
          </ul>
        </ConfirmStep>
      ) : (
        <Buttons trigger={step.trigger('send')} sending={command.sending} onCancel={() => setOpen(false)} />
      )}
    </form>
  );
}

/** „Zahlung verknüpfen“: a booking of the property (outflows only), then „Kaufpreis“ or a cost, and the amount. */
export function PaymentLinkPanel(props: {
  readonly acquisition: AcquisitionDto;
  readonly costs: readonly AcquisitionCostDto[];
  readonly calls: CostCalls;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<BookingRange>({ from: props.acquisition.contractDate, to: '' });
  const [searched, setSearched] = useState<BookingRange | undefined>(undefined);
  const [form, setForm] = useState<PaymentForm>(EMPTY_PAYMENT_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'send'>();
  const bookings = useQuery({
    queryKey: props.calls.bookingsKey(searched ?? range),
    queryFn: ({ signal }) => props.calls.bookings(searched ?? range, signal),
    enabled: open && searched !== undefined,
  });
  const command = useIntentCommand({
    run: props.calls.linkPayment,
    newKey: props.newKey ?? newIdempotencyKey,
    onRefused: step.close,
    onDone: () => {
      setOpen(false);
      setForm(EMPTY_PAYMENT_FORM);
      setSearched(undefined);
      setTried(false);
      props.onSettled();
    },
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf({ range, form }, { answered: command.answered, active: open });
  if (!open) return <Opener id="zahlung-verknuepfen" label="Zahlung verknüpfen" onOpen={() => setOpen(true)} />;
  const checked = checkPayment(form, props.acquisition.purchasePrice.currency);
  const problems = (keys: readonly PaymentProblem[]) =>
    tried && !checked.ok ? checked.problems.filter((p) => keys.includes(p)).map((p) => COST_TEXTS[p]) : [];
  const set = (next: Partial<PaymentForm>) => {
    command.changed();
    step.cancel();
    setForm((current) => ({ ...current, ...next }));
  };
  const outflows = bookings.status === 'success' ? bookings.data.items.filter((t) => t.direction === 'OUTFLOW') : [];
  const chosen = outflows.find((t) => t.transactionId === form.transactionId);
  const costs = props.costs.filter((c) => c.status !== 'VOID');
  const targetText = (target: string) =>
    target === PRICE_TARGET ? 'Kaufpreis' : costCategoryText(costs.find((c) => c.costId === target)?.category ?? 'OTHER');
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('send');
  };
  const body = checked.ok ? checked.body : undefined;
  const bookingProblems = problems(['BOOKING_MISSING']);
  return (
    <form
      id="zahlung-verknuepfen"
      aria-label="Zahlung verknüpfen"
      noValidate
      onSubmit={ask}
      className="flex flex-col gap-3 rounded-card border border-border p-4"
    >
      <h3 className="font-semibold">Zahlung verknüpfen</h3>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Keine Zahlung verknüpft"
          retryText={RETRY_TEXT}
          sending={command.sending}
          onRetry={command.retry}
          refusalText={costRefusalText}
        />
      )}
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="font-semibold">Buchung des Objekts</legend>
        <p className="text-label text-muted">Bestätigte, aktuelle Buchungen im Zeitraum, die ersten 50; angeboten werden nur Ausgaben.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1">
            von
            <input type="date" className={inputClass} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            bis
            <input type="date" className={inputClass} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          </label>
        </div>
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setSearched({ ...range })}>
            Buchungen suchen
          </button>
        </div>
        {searched !== undefined && bookings.status === 'pending' && <LoadingState label="Buchungen werden geladen …" />}
        {searched !== undefined && bookings.status === 'error' && <ReadProblem error={bookings.error} onRetry={() => void bookings.refetch()} />}
        {searched !== undefined && bookings.status === 'success' && outflows.length === 0 && (
          <p className="text-muted">Keine passende Ausgabe in diesem Zeitraum.</p>
        )}
        {outflows.length > 0 && (
          <ul aria-label="Buchungen" className="flex flex-col gap-1">
            {outflows.map((t) => (
              <li key={t.transactionId}>
                <label className="flex min-h-touch items-center gap-2">
                  <input
                    type="radio"
                    name="zahlung-buchung"
                    checked={form.transactionId === t.transactionId}
                    onChange={() => set({ transactionId: t.transactionId, amount: decimalToInput(t.amount.amount) ?? t.amount.amount })}
                  />
                  {`${dayText(t.bookingDate)}: ${formatTransactionAmount(t.amount, t.direction) ?? t.amount.amount}${t.description === null ? '' : `, ${t.description}`}`}
                </label>
              </li>
            ))}
          </ul>
        )}
        {bookingProblems.length > 0 && <p className="text-label text-danger-text">{bookingProblems.join(' ')}</p>}
      </fieldset>
      <FormField
        id="zahlung-target"
        label="für"
        problems={problems(['TARGET_MISSING'])}
        server={undefined}
        render={(aria) => (
          <select id="zahlung-target" className={inputClass} value={form.target} onChange={(e) => set({ target: e.target.value })} {...aria}>
            <option value="">Bitte wählen</option>
            <option value={PRICE_TARGET}>Kaufpreis</option>
            {costs.map((c) => (
              <option key={c.costId} value={c.costId}>
                {`${costCategoryText(c.category)} (${moneyText(c.amount)})`}
              </option>
            ))}
          </select>
        )}
      />
      <FormField
        id="zahlung-amount"
        label="Betrag"
        hint="Vorbelegt mit dem Betrag der Buchung; das Backend begrenzt ihn."
        problems={problems(['AMOUNT_INVALID'])}
        server={undefined}
        render={(aria) => (
          <input
            id="zahlung-amount"
            inputMode="decimal"
            autoComplete="off"
            className={inputClass}
            value={form.amount}
            onChange={(e) => set({ amount: e.target.value })}
            {...aria}
          />
        )}
      />
      {step.asking === 'send' && body !== undefined ? (
        <ConfirmStep
          id="zahlung-frage"
          title="Zahlung jetzt verknüpfen?"
          confirmLabel="Ja, Zahlung verknüpfen"
          sendingLabel="Wird gesendet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Buchung: ${chosen === undefined ? body.transactionId.slice(0, 8) : `${dayText(chosen.bookingDate)}, ${moneyText(chosen.amount)}`}`}</li>
            <li>{`für: ${targetText(form.target)}`}</li>
            <li>{`Betrag: ${moneyText(body.amount)}`}</li>
          </ul>
        </ConfirmStep>
      ) : (
        <Buttons trigger={step.trigger('send')} sending={command.sending} onCancel={() => setOpen(false)} />
      )}
    </form>
  );
}
