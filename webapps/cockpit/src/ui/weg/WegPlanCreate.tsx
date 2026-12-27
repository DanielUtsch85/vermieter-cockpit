import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import type { CreateWegEconomicPlanInputDto, WegDto, WegEconomicPlanDto, WegMembershipDto } from '../../api/wegs';
import { formatMoney } from '../../format/money';
import {
  checkCreatePlan,
  COST_GROUPS,
  emptyCostLine,
  emptyPlanForm,
  MAX_COST_LINES,
  PLAN_AMOUNTS,
  type CostLineField,
  type CostLineForm,
  type PlanAmount,
  type PlanForm,
  type PlanProblem,
} from '../../weg/weg-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { Link } from '../Link';
import { buttonClass, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { COST_LINE_PROBLEM_TEXTS, dayText, groupText, PLAN_NOT_AMENDED_TEXT, PLAN_PROBLEM_TEXTS, wegRefusalText, yearPeriodText } from './weg-labels';
import type { WegHrefs } from './WegLinks';
import { useDraftOf } from '../forms/draft-guard';

type Control = 'year' | 'from' | 'resolution' | 'due' | PlanAmount | 'lines' | 'sources' | 'notes';

const AMOUNT_LABELS: Readonly<Record<PlanAmount, string>> = {
  monthlyHausgeld: 'Hausgeld monatlich',
  monthlyReserveContribution: 'Rücklage monatlich',
  recoverableCosts: 'Umlagefähige Kosten (Jahr, gedruckt)',
  nonRecoverableCosts: 'Nicht umlagefähige Kosten (Jahr, gedruckt)',
  income: 'Einnahmen (Jahr, optional)',
  annualReserveContribution: 'Zuführung zur Rücklage (Jahr, optional)',
};

const problemControl = (problem: PlanProblem): Control => {
  if (problem === 'YEAR_INVALID') return 'year';
  if (problem === 'EFFECTIVE_FROM_MISSING') return 'from';
  if (problem === 'RESOLUTION_DATE_INVALID') return 'resolution';
  if (problem === 'DUE_DAY_INVALID') return 'due';
  if (problem === 'NOTHING_MONTHLY') return 'monthlyHausgeld';
  if (problem === 'LINES_TOO_MANY') return 'lines';
  if (problem === 'SOURCES_TOO_MANY' || problem === 'SOURCE_TOO_LONG') return 'sources';
  if (problem === 'NOTES_TOO_LONG') return 'notes';
  return PLAN_AMOUNTS.find((name) => problem.startsWith(`${name}_`)) ?? 'notes';
};

const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  financialYear: 'year',
  effectiveFrom: 'from',
  resolutionDate: 'resolution',
  advanceDueDay: 'due',
  ...Object.fromEntries(PLAN_AMOUNTS.flatMap((name) => [[name, name] as const, [`${name}.amount`, name] as const])),
  costLines: 'lines',
  'costLines.*': 'lines',
  'costLines.*.*': 'lines',
  sourceReferences: 'sources',
  'sourceReferences.*': 'sources',
  notes: 'notes',
};

const LINE_LABELS: Readonly<Record<CostLineField, string>> = {
  position: 'Position',
  description: 'Bezeichnung',
  allocationKey: 'Verteilerschlüssel',
  totalAmount: 'Gesamtbetrag',
  unitShare: 'Anteil der Wohnung',
};

const money = (value: { readonly amount: string; readonly currency: string } | undefined) =>
  value === undefined ? 'keine Angabe' : (formatMoney(value) ?? value.amount);

/** The plan a `409 PLAN_EXISTS` names (rule 6: with a link). */
const existingPlan = (error: unknown): string | undefined =>
  error instanceof ApiError && error.status === 409 && error.details?.['reason'] === 'PLAN_EXISTS' && typeof error.details['economicPlanId'] === 'string'
    ? error.details['economicPlanId']
    : undefined;

/**
 * „Wirtschaftsplan erfassen“ (weg.md amendment of 2026-12-24, VC-X-127 rule 6; api-design.md §49.5): the year, gilt ab,
 * Beschluss vom, the monthly Hausgeld and Rücklage, the two cost groups and the income as printed, the yearly Zuführung,
 * and the cost lines (optional, up to 100); the Rückfrage, then one `Idempotency-Key` per intent. Never a booking.
 */
export function PlanCreateForm(props: {
  readonly weg: WegDto;
  readonly membership: WegMembershipDto;
  readonly hrefs: WegHrefs;
  readonly create: (body: CreateWegEconomicPlanInputDto, key: string) => Promise<WegEconomicPlanDto>;
  readonly newKey: () => string;
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const [form, setForm] = useState<PlanForm>(() => emptyPlanForm(''));
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'plan'>();
  const command = useIntentCommand({ run: props.create, newKey: props.newKey, onDone: props.onDone, onRefused: step.close });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkCreatePlan(form);
  const server = boundFieldErrors(command.refusal?.error, SERVER_FIELDS);
  const problems = (control: Control) =>
    tried && !checked.ok ? checked.problems.filter((p) => problemControl(p) === control).map((p) => PLAN_PROBLEM_TEXTS[p]) : [];
  const lineProblem = (index: number, field: CostLineField) =>
    tried && !checked.ok ? checked.lineProblems.filter((p) => p.index === index && p.field === field).map((p) => COST_LINE_PROBLEM_TEXTS[p.problem]) : [];
  const update = (next: (current: PlanForm) => PlanForm) => {
    command.changed();
    step.cancel();
    setForm(next);
  };
  const set = <K extends keyof PlanForm>(key: K, value: PlanForm[K]) => update((current) => ({ ...current, [key]: value }));
  const setLine = (index: number, patch: Partial<CostLineForm>) =>
    update((current) => ({ ...current, costLines: current.costLines.map((line, i) => (i === index ? { ...line, ...patch } : line)) }));
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('plan');
  };
  const body = checked.ok ? checked.body : undefined;
  const existing = existingPlan(command.refusal?.error);
  const text =
    (id: string, key: keyof PlanForm, extra: Readonly<Record<string, string>> = {}) =>
    (aria: Readonly<Record<string, string | boolean | undefined>>) => (
      <input
        id={id}
        type="text"
        autoComplete="off"
        className={inputClass}
        value={form[key] as string}
        onChange={(e) => set(key, e.target.value)}
        {...extra}
        {...aria}
      />
    );
  return (
    <form aria-label="Wirtschaftsplan erfassen" noValidate onSubmit={ask} className="flex flex-col gap-4 border-t border-border pt-4">
      <h3 className="font-semibold">Wirtschaftsplan erfassen</h3>
      <p className="text-muted">{PLAN_NOT_AMENDED_TEXT}</p>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Kein Wirtschaftsplan erfasst"
          retryText="Ob der Wirtschaftsplan erfasst wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; er entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
          refusalText={wegRefusalText}
        >
          {existing !== undefined && (
            <p className="mt-2">
              <Link
                href={props.hrefs.plans(props.weg.wegId, props.membership.membershipId)}
              >{`Bestehenden Wirtschaftsplan ${existing.slice(0, 8)} ansehen`}</Link>
            </p>
          )}
        </CommandRefusal>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="plan-jahr"
          label="Wirtschaftsjahr"
          hint={
            /^\d{4}$/.test(form.financialYear.trim())
              ? yearPeriodText(Number(form.financialYear.trim()), props.weg.financialYearStartMonth)
              : 'Das Jahr, in dem das Wirtschaftsjahr beginnt.'
          }
          problems={problems('year')}
          server={server.get('year')}
          render={text('plan-jahr', 'financialYear', { inputMode: 'numeric' })}
        />
        <FormField
          id="plan-ab"
          label="gilt ab"
          problems={problems('from')}
          server={server.get('from')}
          render={text('plan-ab', 'effectiveFrom', { type: 'date' })}
        />
        <FormField
          id="plan-beschluss"
          label="Beschluss vom (optional)"
          problems={problems('resolution')}
          server={server.get('resolution')}
          render={text('plan-beschluss', 'resolutionDate', { type: 'date' })}
        />
        <FormField
          id="plan-faellig"
          label="Vorschuss fällig am Tag (optional)"
          problems={problems('due')}
          server={server.get('due')}
          render={text('plan-faellig', 'advanceDueDay', { inputMode: 'numeric' })}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {PLAN_AMOUNTS.map((name) => (
          <FormField
            key={name}
            id={`plan-${name}`}
            label={AMOUNT_LABELS[name]}
            problems={problems(name)}
            server={server.get(name)}
            render={text(`plan-${name}`, name, { inputMode: 'decimal' })}
          />
        ))}
      </div>
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="font-semibold">Kostenzeilen (optional)</legend>
        {[...problems('lines'), ...(server.get('lines') ?? []).map(() => 'Vom Server abgelehnt: bitte die Zeilen prüfen.')].map((message) => (
          <p key={message} className="text-label text-danger-text">
            {message}
          </p>
        ))}
        {form.costLines.map((line, index) => (
          <div key={index} role="group" aria-label={`Kostenzeile ${index + 1}`} className="grid gap-2 rounded-card border border-border p-3 sm:grid-cols-3">
            {(Object.keys(LINE_LABELS) as CostLineField[]).map((field) => (
              <FormField
                key={field}
                id={`plan-zeile-${index}-${field}`}
                label={LINE_LABELS[field]}
                problems={lineProblem(index, field)}
                server={undefined}
                render={(aria) => (
                  <input
                    id={`plan-zeile-${index}-${field}`}
                    type="text"
                    autoComplete="off"
                    className={inputClass}
                    value={line[field]}
                    onChange={(e) => setLine(index, { [field]: e.target.value })}
                    {...aria}
                  />
                )}
              />
            ))}
            <FormField
              id={`plan-zeile-${index}-gruppe`}
              label="Gruppe"
              problems={[]}
              server={undefined}
              render={(aria) => (
                <select
                  id={`plan-zeile-${index}-gruppe`}
                  className={inputClass}
                  value={line.group}
                  onChange={(e) => setLine(index, { group: COST_GROUPS.find((g) => g === e.target.value) ?? 'RECOVERABLE' })}
                  {...aria}
                >
                  {COST_GROUPS.map((group) => (
                    <option key={group} value={group}>
                      {groupText(group)}
                    </option>
                  ))}
                </select>
              )}
            />
            <div className="flex items-end">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => update((current) => ({ ...current, costLines: current.costLines.filter((_, i) => i !== index) }))}
              >
                Zeile entfernen
              </button>
            </div>
          </div>
        ))}
        {form.costLines.length < MAX_COST_LINES && (
          <div>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => update((current) => ({ ...current, costLines: [...current.costLines, emptyCostLine(current.costLines.length + 1)] }))}
            >
              Zeile hinzufügen
            </button>
          </div>
        )}
      </fieldset>
      <FormField
        id="plan-quellen"
        label="Quellen (optional)"
        hint="Eine je Zeile, höchstens 10."
        problems={problems('sources')}
        server={server.get('sources')}
        render={(aria) => (
          <textarea id="plan-quellen" rows={2} className={inputClass} value={form.sources} onChange={(e) => set('sources', e.target.value)} {...aria} />
        )}
      />
      <FormField
        id="plan-notizen"
        label="Notizen (optional)"
        problems={problems('notes')}
        server={server.get('notes')}
        render={(aria) => (
          <textarea id="plan-notizen" rows={2} className={inputClass} value={form.notes} onChange={(e) => set('notes', e.target.value)} {...aria} />
        )}
      />
      {step.asking === 'plan' && body !== undefined ? (
        <ConfirmStep
          id="plan-frage"
          title="Wirtschaftsplan jetzt erfassen?"
          confirmLabel="Ja, erfassen"
          sendingLabel="Wird erfasst …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Wirtschaftsjahr: ${body.financialYear} (${yearPeriodText(body.financialYear, props.weg.financialYearStartMonth)})`}</li>
            <li>{`gilt ab: ${dayText(body.effectiveFrom)}`}</li>
            <li>{`Beschluss vom: ${body.resolutionDate === undefined || body.resolutionDate === null ? 'keine Angabe' : dayText(body.resolutionDate)}`}</li>
            <li>{`Vorschuss fällig am Tag: ${body.advanceDueDay ?? 'keine Angabe'}`}</li>
            {PLAN_AMOUNTS.map((name) => (
              <li key={name}>{`${AMOUNT_LABELS[name]}: ${money(body[name] ?? undefined)}`}</li>
            ))}
            <li>{`Kostenzeilen: ${body.costLines === undefined ? 'keine' : body.costLines.length}`}</li>
            {body.costLines?.map((line) => (
              <li key={line.position} className="ml-4">
                {`${line.position}. ${line.description} (${line.allocationKey}): ${money(line.totalAmount)}, Anteil ${money(line.unitShare)}, ${groupText(line.group)}`}
              </li>
            ))}
            <li>{`Quellen: ${body.sourceReferences === undefined ? 'keine' : body.sourceReferences.join('; ')}`}</li>
            <li>{`Notizen: ${body.notes ?? 'keine'}`}</li>
          </ul>
          <p className="mt-2">Es wird keine Buchung erzeugt. Die Anteile „umlagefähig“ und „nicht umlagefähig“ leitet DE aus dem Plan ab.</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('plan')} type="submit" className={buttonClass} disabled={command.sending}>
            Angaben prüfen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={command.sending} onClick={props.onClose}>
            Abbrechen
          </button>
        </div>
      )}
    </form>
  );
}
