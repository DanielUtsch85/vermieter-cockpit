import { useState, type FormEvent, type ReactNode } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { CreateLoanTermsInputDto, LoanDto, LoanTermsDto } from '../../api/loans';
import { changedBy, lastValid } from '../../financing/loan-commands';
import { checkTerms, EMPTY_TERMS_FORM, PAYMENT_INTERVALS, REPAYMENT_MODELS, type TermsForm, type TermsProblem } from '../../financing/loan-draft';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import { Badge } from '../Badge';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { DateText, MoneyText, TimestampText } from '../format';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem } from '../states';
import { TechnicalDetails } from '../technical';
import { inputClass } from '../forms/input-class';
import { entryStatusLabel, intervalText, loanStatusLabel, rateText, repaymentModelText, TERMS_PROBLEM_TEXTS, financingRefusalText } from './financing-labels';
import { VoidAction } from '../forms/command-parts';
import { laterIdOf } from './later-id';
import { boundFieldErrors, CommandRefusal, DataRow, FormField, NO_ENTRY, OptionalText, useIntentCommand } from '../forms/form-parts';
import { useDraftOf } from '../forms/draft-guard';

type Control =
  'validFrom' | 'rate' | 'model' | 'payment' | 'interval' | 'firstPayment' | 'atStart' | 'fixedRateUntil' | 'initialRate' | 'specialLimit' | 'notes';

const IDS: Readonly<Record<Control, string>> = {
  validFrom: 'periode-gueltig-ab',
  rate: 'periode-zinssatz',
  model: 'periode-tilgungsart',
  payment: 'periode-rate',
  interval: 'periode-intervall',
  firstPayment: 'periode-erste-zahlung',
  atStart: 'periode-restschuld',
  fixedRateUntil: 'periode-zinsbindung',
  initialRate: 'periode-anfangstilgung',
  specialLimit: 'periode-sondertilgung',
  notes: 'periode-notizen',
};

const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  validFrom: 'validFrom',
  interestRate: 'rate',
  repaymentModel: 'model',
  scheduledPayment: 'payment',
  'scheduledPayment.amount': 'payment',
  'scheduledPayment.currency': 'payment',
  paymentIntervalMonths: 'interval',
  firstPaymentDate: 'firstPayment',
  principalAtStart: 'atStart',
  'principalAtStart.amount': 'atStart',
  'principalAtStart.currency': 'atStart',
  fixedRateUntil: 'fixedRateUntil',
  initialRepaymentRate: 'initialRate',
  specialRepaymentLimit: 'specialLimit',
  'specialRepaymentLimit.amount': 'specialLimit',
  'specialRepaymentLimit.currency': 'specialLimit',
  notes: 'notes',
};

const PROBLEM_CONTROL: Readonly<Record<TermsProblem, Control>> = {
  VALID_FROM_MISSING: 'validFrom',
  RATE_MISSING: 'rate',
  RATE_INVALID: 'rate',
  RATE_TOO_MANY_DECIMALS: 'rate',
  RATE_OUT_OF_RANGE: 'rate',
  PAYMENT_MISSING: 'payment',
  PAYMENT_INVALID: 'payment',
  PAYMENT_NOT_POSITIVE: 'payment',
  FIRST_PAYMENT_MISSING: 'firstPayment',
  PRINCIPAL_AT_START_INVALID: 'atStart',
  PRINCIPAL_AT_START_NOT_POSITIVE: 'atStart',
  FIXED_RATE_UNTIL_INVALID: 'fixedRateUntil',
  INITIAL_RATE_INVALID: 'initialRate',
  SPECIAL_LIMIT_INVALID: 'specialLimit',
  NOTES_TOO_LONG: 'notes',
};

const day = (value: string | null | undefined) => (value === null || value === undefined ? 'offen' : (formatBusinessDate(value) ?? value));

/**
 * The tab „Konditionen“ (ui-guide.md §6.8; api-design.md §41.2): the Loan's periods as the API lists them, `VOID` ones
 * included and marked, and „Neue Periode anhängen“: periods are appended, never overwritten (§6.8). The schedule is not
 * computed here (no plan in the browser, §6.8): the tab „Plan“ reads it from `/schedule` (step F2).
 */
export function TermsTab(props: {
  readonly loan: LoanDto;
  readonly terms: Loadable<readonly LoanTermsDto[]>;
  readonly onRetry: () => void;
  readonly create: (body: CreateLoanTermsInputDto, key: string) => Promise<LoanTermsDto>;
  readonly onCreated: () => void;
  /** Step F4 (§41 amendment of 2026-12-23, rule 4): „Ungültig setzen“ of the last `VALID` period, only while `ACTIVE`. */
  readonly voidTerms?: (period: LoanTermsDto, reason: string) => Promise<LoanTermsDto>;
  readonly onVoided?: () => void;
  readonly newKey?: () => string;
}) {
  const { terms } = props;
  const voidable = props.loan.status === 'ACTIVE' && terms.status === 'success' ? lastValid(terms.data) : undefined;
  const { voidTerms } = props;
  // Rule 4: a `409 TERMS_NOT_LAST` names the later period. The list is read again, so the action moves to that period;
  // this notice above the list keeps the answer and names the later one by its start.
  const [later, setLater] = useState<string | undefined>(undefined);
  const laterPeriod = later === undefined || terms.status !== 'success' ? undefined : terms.data.find((p) => p.termsId === later);
  return (
    <>
      <section aria-labelledby="konditionen" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="konditionen" className="text-section font-semibold">
          Konditionen
        </h2>
        {laterPeriod !== undefined && (
          <Notice tone="warning">
            <p>
              {'Nicht ungültig gesetzt. Inzwischen gibt es eine spätere Periode, '}
              <a href={`#periode-${laterPeriod.termsId}`} className="underline">{`ab ${day(laterPeriod.validFrom)}`}</a>
              {'; nur die letzte gültige lässt sich ungültig setzen.'}
            </p>
          </Notice>
        )}
        {terms.status === 'pending' ? (
          <LoadingState label="Konditionen werden geladen …" />
        ) : terms.status === 'error' ? (
          <ReadProblem error={terms.error} onRetry={props.onRetry} />
        ) : terms.data.length === 0 ? (
          <p className="text-muted">Noch keine Konditionen erfasst. Ohne Periode hat das Darlehen keinen Plan.</p>
        ) : (
          <ol aria-label="Perioden" className="flex flex-col gap-4">
            {terms.data.map((period) => (
              <Period
                key={period.termsId}
                period={period}
                action={
                  voidTerms !== undefined && period.termsId === voidable?.termsId ? (
                    <VoidAction
                      refusalText={financingRefusalText}
                      id={`periode-${period.termsId}-ungueltig`}
                      title={`Periode ab ${day(period.validFrom)} ungültig setzen?`}
                      warning={<p>Die Periode zählt danach nicht mehr für den Plan; eine neue wird angehängt. Das lässt sich nicht zurücknehmen.</p>}
                      send={(reason) => voidTerms(period, reason).then((answer) => changedBy(period.version, answer.version))}
                      onSettled={() => props.onVoided?.()}
                      onRefused={(error) => setLater(laterIdOf(error, 'TERMS_NOT_LAST'))}
                    />
                  ) : undefined
                }
              />
            ))}
          </ol>
        )}
      </section>
      {terms.status === 'success' && (
        <section aria-labelledby="periode-neu" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
          <h2 id="periode-neu" className="text-section font-semibold">
            Neue Periode anhängen
          </h2>
          {props.loan.status !== 'ACTIVE' ? (
            <Notice tone="info">
              <p>{`Das Darlehen ist „${loanStatusLabel(props.loan.status).text}“ und nimmt keine neuen Konditionen an.`}</p>
            </Notice>
          ) : (
            <TermsFormView
              followUp={terms.data.some((period) => period.status === 'VALID')}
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

function Period({ period: p, action }: { readonly period: LoanTermsDto; readonly action?: ReactNode }) {
  const headingId = `periode-${p.termsId}`;
  return (
    <li aria-labelledby={headingId} className="rounded-card border border-border p-4">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h3 id={headingId} className="font-semibold">{`Ab ${day(p.validFrom)}`}</h3>
        <Badge label={entryStatusLabel(p.status)} />
      </div>
      <dl className="divide-y divide-border">
        <DataRow label="Gültig">{`${day(p.validFrom)} bis ${day(p.validUntil)}`}</DataRow>
        <DataRow label="Zinssatz">{`${rateText(p.interestRate)} p. a.`}</DataRow>
        <DataRow label="Tilgungsart">{repaymentModelText(p.repaymentModel)}</DataRow>
        <DataRow label="Rate">
          {p.scheduledPayment === null && p.repaymentModel === 'INTEREST_ONLY' ? (
            <span className="text-muted">Keine feste Rate: gezahlt werden die Zinsen der Periode.</span>
          ) : (
            <MoneyText money={p.scheduledPayment} />
          )}
        </DataRow>
        <DataRow label="Zahlungsintervall">{intervalText(p.paymentIntervalMonths)}</DataRow>
        <DataRow label="Erste Zahlung">
          <DateText value={p.firstPaymentDate} />
        </DataRow>
        <DataRow label="Restschuld zu Beginn">
          <MoneyText money={p.principalAtStart} missing={NO_ENTRY} />
        </DataRow>
        <DataRow label="Zinsbindung bis">
          <DateText value={p.fixedRateUntil} missing={NO_ENTRY} />
          {p.fixedRateUntil !== null && <span className="block text-label text-muted">Ein Planwert; der Zins danach ist noch nicht bekannt.</span>}
        </DataRow>
        <DataRow label="Anfängliche Tilgung">
          {p.initialRepaymentRate === null ? <OptionalText value={null} /> : `${rateText(p.initialRepaymentRate)} p. a.`}
        </DataRow>
        <DataRow label="Sondertilgung je Kalenderjahr">
          <MoneyText money={p.specialRepaymentLimit} missing={NO_ENTRY} />
        </DataRow>
        <DataRow label="Notizen">
          <OptionalText value={p.notes} />
        </DataRow>
        {p.status === 'VOID' && (
          <DataRow label="Ungültig gesetzt">
            <TimestampText value={p.voidedAt} />
            <span className="block">
              Grund: <OptionalText value={p.voidReason} expected />
            </span>
          </DataRow>
        )}
      </dl>
      {action}
      <TechnicalDetails
        entries={[
          ['Perioden-ID', p.termsId],
          ['Version', String(p.version)],
        ]}
      />
    </li>
  );
}

function TermsFormView(props: {
  readonly followUp: boolean;
  readonly create: (body: CreateLoanTermsInputDto, key: string) => Promise<LoanTermsDto>;
  readonly newKey: () => string;
  readonly onCreated: () => void;
}) {
  const [form, setForm] = useState<TermsForm>(EMPTY_TERMS_FORM);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<LoanTermsDto | undefined>(undefined);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({
    run: props.create,
    newKey: props.newKey,
    onDone: (period: LoanTermsDto) => {
      setDone(period);
      setForm(EMPTY_TERMS_FORM);
      setTried(false);
      step.close();
      props.onCreated();
    },
    onRefused: step.close,
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkTerms(form, props.followUp);
  const server = boundFieldErrors(command.refusal?.error, SERVER_FIELDS);
  const problems = (control: Control) =>
    tried && !checked.ok ? checked.problems.filter((p) => PROBLEM_CONTROL[p] === control).map((p) => TERMS_PROBLEM_TEXTS[p]) : [];
  const set = <K extends keyof TermsForm>(key: K, value: TermsForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setDone(undefined);
    command.changed();
  };
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('create');
  };
  const annuity = form.repaymentModel === 'ANNUITY';
  const input = (control: Control, label: string, key: keyof TermsForm, hint?: string, type = 'text') => (
    <FormField
      id={IDS[control]}
      label={label}
      {...(hint === undefined ? {} : { hint })}
      problems={problems(control)}
      server={server.get(control)}
      render={(aria) => (
        <input
          id={IDS[control]}
          type={type}
          autoComplete="off"
          inputMode={type === 'text' ? 'decimal' : undefined}
          className={inputClass}
          value={String(form[key])}
          onChange={(e) => set(key, e.target.value as never)}
          {...aria}
        />
      )}
    />
  );
  const body = checked.ok ? checked.body : undefined;

  return (
    <form aria-label="Periode anhängen" noValidate onSubmit={ask} className="flex flex-col gap-4">
      {done !== undefined && (
        <div role="status">
          <Notice tone="success">
            <p>{`Periode ab ${day(done.validFrom)} angehängt (${rateText(done.interestRate)}, ${repaymentModelText(done.repaymentModel)}).`}</p>
          </Notice>
        </div>
      )}
      {command.refusal !== undefined && (
        <CommandRefusal
          refusalText={financingRefusalText}
          refusal={command.refusal}
          what="Keine Periode angehängt"
          retryText="Ob die Periode angehängt wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; die Periode entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
        />
      )}
      <fieldset disabled={step.asking !== undefined || command.sending} className="grid min-w-0 gap-4 md:grid-cols-2">
        {input('validFrom', 'Gültig ab', 'validFrom', 'Perioden werden nur angehängt: nach dem Beginn der letzten gültigen Periode.', 'date')}
        {input('rate', 'Zinssatz in % p. a.', 'interestRate', 'Nominalzins, z. B. 3,45; höchstens drei Nachkommastellen.')}
        <FormField
          id={IDS.model}
          label="Tilgungsart"
          problems={[]}
          server={server.get('model')}
          render={(aria) => (
            <select
              id={IDS.model}
              className={inputClass}
              value={form.repaymentModel}
              onChange={(e) => set('repaymentModel', REPAYMENT_MODELS.find((m) => m === e.target.value) ?? 'ANNUITY')}
              {...aria}
            >
              {REPAYMENT_MODELS.map((model) => (
                <option key={model} value={model}>
                  {repaymentModelText(model)}
                </option>
              ))}
            </select>
          )}
        />
        {annuity ? (
          input('payment', 'Rate in Euro', 'scheduledPayment', 'Wie im Vertrag; DE berechnet sie nicht aus der Anfangstilgung.')
        ) : (
          <p className="text-muted md:self-end">Ohne feste Rate: gezahlt werden die Zinsen der Periode.</p>
        )}
        <FormField
          id={IDS.interval}
          label="Zahlungsintervall"
          problems={[]}
          server={server.get('interval')}
          render={(aria) => (
            <select
              id={IDS.interval}
              className={inputClass}
              value={String(form.paymentIntervalMonths)}
              onChange={(e) => set('paymentIntervalMonths', PAYMENT_INTERVALS.find((n) => String(n) === e.target.value) ?? 1)}
              {...aria}
            >
              {PAYMENT_INTERVALS.map((months) => (
                <option key={months} value={String(months)}>
                  {intervalText(months)}
                </option>
              ))}
            </select>
          )}
        />
        {input('firstPayment', 'Erste Zahlung', 'firstPaymentDate', 'Nicht vor „Gültig ab“; die weiteren folgen im Intervall am selben Tag.', 'date')}
        {props.followUp &&
          input(
            'atStart',
            'Restschuld zu Beginn in Euro (optional)',
            'principalAtStart',
            'Nur für eine Folgeperiode, wie der Anschlussvertrag sie nennt; leer: aus dem Plan.',
          )}
        {input('fixedRateUntil', 'Zinsbindung bis (optional)', 'fixedRateUntil', undefined, 'date')}
        {input('initialRate', 'Anfängliche Tilgung in % (optional)', 'initialRepaymentRate', 'Nur zur Information; die Rate bleibt die eingegebene.')}
        {input('specialLimit', 'Sondertilgung je Kalenderjahr in Euro (optional)', 'specialRepaymentLimit')}
        <FormField
          id={IDS.notes}
          label="Notizen (optional)"
          problems={problems('notes')}
          server={server.get('notes')}
          render={(aria) => (
            <textarea id={IDS.notes} rows={2} className={inputClass} value={form.notes} onChange={(e) => set('notes', e.target.value)} {...aria} />
          )}
        />
      </fieldset>
      {step.asking === 'create' && body !== undefined ? (
        <ConfirmStep
          id="periode-frage"
          title="Periode jetzt anhängen?"
          confirmLabel="Periode jetzt anhängen"
          sendingLabel="Periode wird angehängt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Gültig ab ${day(body.validFrom)}, Zinssatz ${rateText(body.interestRate)} p. a., ${repaymentModelText(body.repaymentModel)}`}</li>
            <li>
              {`Rate: ${body.scheduledPayment === undefined ? 'keine feste Rate' : (formatMoney(body.scheduledPayment) ?? body.scheduledPayment.amount)}, ${intervalText(form.paymentIntervalMonths)}, erste Zahlung am ${day(body.firstPaymentDate)}`}
            </li>
            {body.principalAtStart !== undefined && <li>{`Restschuld zu Beginn: ${formatMoney(body.principalAtStart) ?? body.principalAtStart.amount}`}</li>}
          </ul>
          <p className="mt-2">Eine Periode wird angehängt, nie überschrieben. Eine falsche lässt sich nur als letzte ungültig setzen und neu erfassen.</p>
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
