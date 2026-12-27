import { useState, type FormEvent } from 'react';
import type { WegAnnualStatementDto, WegAnnualStatementInputDto, WegAnnualStatementListItemDto } from '../../api/weg-statements';
import type { WegDto } from '../../api/wegs';
import { formatMoney } from '../../format/money';
import { checkStatement, STATEMENT_AMOUNTS, takeOverLines, type StatementAmount, type StatementForm } from '../../weg/statement-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command } from '../forms/command-parts';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { buttonClass, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { dayText, groupText, wegRefusalText, yearPeriodText } from './weg-labels';
import { classificationText, peakText, STATEMENT_PROBLEM_TEXTS } from './weg-statement-labels';
import { CostLinesFields, ReserveFields, StatementInput, type Update } from './WegStatementLines';
import { useDraftOf } from '../forms/draft-guard';

export const AMOUNT_LABELS: Readonly<Record<StatementAmount, string>> = {
  recoverableSubtotal: 'Zwischensumme umlagefähig',
  nonRecoverableSubtotal: 'Zwischensumme nicht umlagefähig',
  totalCosts: 'Gesamtkosten der Wohnung',
  hausgeldRequested: 'Hausgeld angefordert',
  hausgeldPaid: 'Hausgeld bezahlt',
  settlementPeak: 'Abrechnungsspitze',
  reserveRequested: 'Rücklage angefordert (optional)',
  reservePaid: 'Rücklage bezahlt (optional)',
  settlementResult: 'Abrechnungsergebnis (optional)',
};

const HEADER_DATES = [
  ['periodFrom', 'Zeitraum von'],
  ['periodUntil', 'Zeitraum bis'],
  ['documentDate', 'Datum der Abrechnung (optional)'],
  ['resolutionDate', 'Beschluss vom (optional)'],
  ['dueDate', 'fällig am (optional)'],
] as const;

/** The API's (dotted) field names bound to the form's controls; a line's own field errors are shown at the lines. */
const SERVER_FIELDS: Readonly<Record<string, string>> = {
  financialYear: 'financialYear',
  periodFrom: 'periodFrom',
  periodUntil: 'periodUntil',
  documentDate: 'documentDate',
  resolutionDate: 'resolutionDate',
  dueDate: 'dueDate',
  costLines: 'costLines',
  'costLines.*': 'costLines',
  'costLines.*.*': 'costLines',
  ...Object.fromEntries(STATEMENT_AMOUNTS.flatMap((name) => [[name, `amounts.${name}`] as const, [`${name}.amount`, `amounts.${name}`] as const])),
  reserve: 'reserve',
  'reserve.*': 'reserve',
  'reserve.*.*': 'reserve',
  'reserve.*.*.*': 'reserve',
  sourceReferences: 'sources',
  'sourceReferences.*': 'sources',
  notes: 'notes',
};

const money = (value: { readonly amount: string; readonly currency: string } | null | undefined) =>
  value === undefined || value === null ? 'keine Angabe' : (formatMoney(value) ?? value.amount);

export type StatementFormMode =
  | { readonly kind: 'create' }
  /** „Korrektur erfassen“: a new draft with the content of the confirmed one, `supersedes` naming it. */
  | { readonly kind: 'correct'; readonly of: WegAnnualStatementDto }
  /** „Entwurf bearbeiten“: the whole content with `PUT` and If-Match. */
  | { readonly kind: 'edit'; readonly statement: WegAnnualStatementDto; readonly replace: (body: WegAnnualStatementInputDto) => Promise<boolean> };

/**
 * „Jahresabrechnung erfassen“, „Korrektur erfassen“ and „Entwurf bearbeiten“ (weg.md amendment of 2026-12-24, VC-X-127
 * rule 7 and decided question 6; ui-guide.md §6.10 „DRAFT editierbar über vollständigen PUT“): the whole content of §50,
 * the Rückfrage quoting it, then one `Idempotency-Key` per intent (create) or the statement's ETag as If-Match (edit).
 * „Zeilen aus dem Vorjahr übernehmen“ fills the lines of the Vorjahr's confirmed statement without amounts. Never a booking.
 */
export function StatementFormPanel(props: {
  readonly mode: StatementFormMode;
  readonly weg: WegDto;
  readonly initial: StatementForm;
  /** The membership's statements (the Vorjahr's confirmed one is taken over from there). */
  readonly statements: readonly WegAnnualStatementListItemDto[];
  readonly readStatement: (statementId: string) => Promise<WegAnnualStatementDto>;
  readonly create: (body: WegAnnualStatementInputDto, key: string) => Promise<WegAnnualStatementDto>;
  readonly newKey: () => string;
  readonly onCreated: (statement: WegAnnualStatementDto) => void;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const { mode } = props;
  const [form, setForm] = useState<StatementForm>(props.initial);
  const [tried, setTried] = useState(false);
  const [takeOver, setTakeOver] = useState<string | undefined>(undefined);
  const step = useConfirmStep<'send'>();
  const intent = useIntentCommand({ run: props.create, newKey: props.newKey, onDone: props.onCreated, onRefused: step.close });
  const edit = useF4Command<'send'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: edit.stage.kind === 'done' ? edit.stage : intent.answered });
  const checked = checkStatement(form);
  const sending = mode.kind === 'edit' ? edit.sending : intent.sending;
  const refusal = mode.kind === 'edit' ? (edit.stage.kind === 'refused' ? edit.stage.error : undefined) : intent.refusal?.error;
  const server = boundFieldErrors(refusal, SERVER_FIELDS);
  const problems = (at: string): readonly string[] =>
    tried && !checked.ok ? checked.problems.filter((p) => p.at === at).map((p) => STATEMENT_PROBLEM_TEXTS[p.code]) : [];
  const serverAt = (control: string) => (server.get(control) ?? []).map(() => 'Vom Server abgelehnt: bitte die Angaben prüfen.');
  const update: Update = (next) => {
    intent.changed();
    step.cancel();
    setTakeOver(undefined);
    setForm(next);
  };
  const year = /^\d{4}$/.test(form.financialYear.trim()) ? Number(form.financialYear.trim()) : undefined;
  const takeOverLinesFromPrevious = () => {
    if (year === undefined) return setTakeOver('Zuerst das Wirtschaftsjahr angeben.');
    const previous = props.statements.find((s) => s.status === 'CONFIRMED' && s.financialYear === year - 1);
    if (previous === undefined) return setTakeOver(`Für ${year - 1} gibt es keine bestätigte Jahresabrechnung dieser Mitgliedschaft.`);
    props.readStatement(previous.statementId).then(
      (statement) => {
        update((current) => ({ ...current, costLines: takeOverLines(statement) }));
        setTakeOver(`${statement.costLines.length} Zeilen aus ${statement.financialYear} übernommen, ohne Beträge. Bitte die Beträge eintragen.`);
      },
      () => setTakeOver('Die Jahresabrechnung des Vorjahrs ließ sich nicht lesen. Bitte erneut versuchen.'),
    );
  };
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !sending) step.ask('send');
  };
  const body = checked.ok ? checked.body : undefined;
  const title = mode.kind === 'edit' ? 'Entwurf bearbeiten' : mode.kind === 'correct' ? 'Korrektur erfassen' : 'Jahresabrechnung erfassen';
  const text = (
    control: string,
    value: string,
    set: (value: string) => void,
    label: string,
    extra: { mode?: 'decimal' | 'numeric'; type?: 'date'; hint?: string } = {},
  ) => (
    <StatementInput
      key={control}
      id={`abr-${control.replace('.', '-')}`}
      label={label}
      value={value}
      problems={[...problems(control), ...serverAt(control)]}
      onChange={set}
      {...extra}
    />
  );
  return (
    <form aria-label={title} noValidate onSubmit={ask} className="flex flex-col gap-4 border-t border-border pt-4">
      <h3 className="font-semibold">{title}</h3>
      {mode.kind === 'edit' ? (
        <CommandAnswer stage={edit.stage} what="Entwurf nicht gespeichert" refusalText={wegRefusalText} onReload={props.onSettled} />
      ) : (
        intent.refusal !== undefined && (
          <CommandRefusal
            refusal={intent.refusal}
            what="Keine Jahresabrechnung erfasst"
            retryText="Ob die Jahresabrechnung erfasst wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; sie entsteht nie doppelt."
            sending={intent.sending}
            onRetry={intent.retry}
            refusalText={wegRefusalText}
          />
        )
      )}
      {form.supersedes !== '' && (
        <Notice tone="info">{`Diese Abrechnung ersetzt beim Bestätigen die bestätigte Abrechnung ${form.supersedes.slice(0, 8)}.`}</Notice>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {text('financialYear', form.financialYear, (v) => update((c) => ({ ...c, financialYear: v })), 'Wirtschaftsjahr', {
          mode: 'numeric',
          hint: year === undefined ? 'Das Jahr, in dem das Wirtschaftsjahr beginnt.' : yearPeriodText(year, props.weg.financialYearStartMonth),
        })}
        {HEADER_DATES.map(([name, label]) => text(name, form[name], (v) => update((c) => ({ ...c, [name]: v })), label, { type: 'date' }))}
      </div>
      <CostLinesFields form={form} update={update} problems={problems} server={serverAt('costLines')}>
        {mode.kind === 'create' && (
          <div className="flex flex-col gap-1">
            <div>
              <button type="button" className={secondaryButtonClass} onClick={takeOverLinesFromPrevious}>
                Zeilen aus dem Vorjahr übernehmen
              </button>
            </div>
            {takeOver !== undefined && (
              <p role="status" className="text-label text-muted">
                {takeOver}
              </p>
            )}
          </div>
        )}
      </CostLinesFields>
      <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
        <legend className="font-semibold">Summen wie gedruckt</legend>
        {STATEMENT_AMOUNTS.map((name) =>
          text(`amounts.${name}`, form.amounts[name], (v) => update((c) => ({ ...c, amounts: { ...c.amounts, [name]: v } })), AMOUNT_LABELS[name], {
            mode: 'decimal',
            ...(name === 'settlementPeak' ? { hint: 'Nachzahlung positiv, Guthaben mit Minus (-120,00).' } : {}),
          }),
        )}
      </fieldset>
      <ReserveFields form={form} update={update} problems={problems} server={serverAt('reserve')} />
      <FormField
        id="abr-quellen"
        label="Quellen (optional)"
        hint="Eine je Zeile, höchstens 10."
        problems={[...problems('sources'), ...serverAt('sources')]}
        server={undefined}
        render={(aria) => (
          <textarea
            id="abr-quellen"
            rows={2}
            className={inputClass}
            value={form.sources}
            onChange={(e) => update((c) => ({ ...c, sources: e.target.value }))}
            {...aria}
          />
        )}
      />
      <FormField
        id="abr-notizen"
        label="Notizen (optional)"
        problems={[...problems('notes'), ...serverAt('notes')]}
        server={undefined}
        render={(aria) => (
          <textarea
            id="abr-notizen"
            rows={2}
            className={inputClass}
            value={form.notes}
            onChange={(e) => update((c) => ({ ...c, notes: e.target.value }))}
            {...aria}
          />
        )}
      />
      {step.asking === 'send' && body !== undefined ? (
        <ConfirmStep
          id="abr-frage"
          title={mode.kind === 'edit' ? 'Entwurf jetzt speichern?' : 'Jahresabrechnung jetzt als Entwurf erfassen?'}
          confirmLabel={mode.kind === 'edit' ? 'Ja, speichern' : 'Ja, erfassen'}
          sendingLabel={mode.kind === 'edit' ? 'Wird gespeichert …' : 'Wird erfasst …'}
          sending={sending}
          disabled={false}
          onConfirm={() => (mode.kind === 'edit' ? edit.run('send', () => mode.replace(body)) : intent.send(body))}
          onCancel={step.cancel}
        >
          <Summary body={body} weg={props.weg} />
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('send')} type="submit" className={buttonClass} disabled={sending}>
            Angaben prüfen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={sending} onClick={props.onClose}>
            Abbrechen
          </button>
        </div>
      )}
    </form>
  );
}

/** What is sent, as the Rückfrage quotes it. */
function Summary({ body, weg }: { readonly body: WegAnnualStatementInputDto; readonly weg: WegDto }) {
  return (
    <>
      <ul className="mt-2 flex flex-col gap-1">
        <li>{`Wirtschaftsjahr: ${body.financialYear} (${yearPeriodText(body.financialYear, weg.financialYearStartMonth)})`}</li>
        <li>{`Zeitraum: ${dayText(body.periodFrom)}–${dayText(body.periodUntil)}`}</li>
        <li>{`Kostenzeilen: ${body.costLines.length}`}</li>
        {body.costLines.map((line) => (
          <li key={line.position} className="ml-4">
            {`${line.position}. ${line.account} (${line.allocationKey}): ${money(line.totalAmount)}, Anteil ${money(line.unitShare)}, ${groupText(line.group)}, Einordnung ${
              line.classification === undefined || line.classification === null ? 'wie im Vorjahr, sonst wie gedruckt' : classificationText(line.classification)
            }`}
          </li>
        ))}
        {STATEMENT_AMOUNTS.map((name) => (
          <li key={name}>{`${AMOUNT_LABELS[name]}: ${money(body[name])}${name === 'settlementPeak' ? ` (${peakText(body.settlementPeak)})` : ''}`}</li>
        ))}
        <li>{`Rücklagenteil: ${body.reserve === undefined || body.reserve === null ? 'keiner' : `${body.reserve.lines.length} Zeilen`}`}</li>
        {body.supersedes !== undefined && body.supersedes !== null && <li>{`ersetzt beim Bestätigen: ${body.supersedes.slice(0, 8)}`}</li>}
      </ul>
      <p className="mt-2">Es wird keine Buchung erzeugt. Erfasst wird ein Entwurf; bestätigt wird er getrennt.</p>
    </>
  );
}
