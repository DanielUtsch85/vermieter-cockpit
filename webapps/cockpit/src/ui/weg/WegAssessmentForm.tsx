import { useState, type FormEvent } from 'react';
import type { FieldError } from '../../api/errors';
import type {
  AmendWegSpecialAssessmentInputDto,
  CreateWegSpecialAssessmentInputDto,
  WegAssessmentUsesInputDto,
  WegSpecialAssessmentDto,
} from '../../api/weg-statements';
import type { WegMembershipDto } from '../../api/wegs';
import { formatMoney } from '../../format/money';
import {
  ASSESSMENT_PURPOSES,
  checkAmendAssessment,
  checkCreateAssessment,
  checkUses,
  emptyInstalment,
  emptyUse,
  MAX_INSTALMENTS,
  MAX_USES,
  type AssessmentForm,
  type AssessmentProblemCode,
  type UseForm,
} from '../../weg/assessment-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command } from '../forms/command-parts';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { buttonClass, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { dayText, wegRefusalText } from './weg-labels';
import { instalmentCodeText, PURPOSE_NOTE, purposeText, USES_NOTE } from './weg-statement-labels';
import { StatementInput } from './WegStatementLines';
import { useDraftOf } from '../forms/draft-guard';

const PROBLEM_TEXTS: Readonly<Record<AssessmentProblemCode, string>> = {
  MISSING: 'Pflichtangabe.',
  DATE_INVALID: 'Kein Datum.',
  AMOUNT_INVALID: 'Kein Betrag: bitte wie 1.234,56 oder 1234 schreiben.',
  NOT_POSITIVE: 'Der Betrag muss größer als 0 sein.',
  POSITION_INVALID: 'Eine Position von 1 bis 1000.',
  DUPLICATE: 'Diese Position gibt es schon.',
  TOO_LONG: 'Zu lang.',
  TOO_MANY: 'Zu viele Einträge.',
};

const SERVER_FIELDS: Readonly<Record<string, string>> = {
  resolutionDate: 'resolutionDate',
  description: 'description',
  purpose: 'purpose',
  totalAmount: 'totalAmount',
  'totalAmount.amount': 'totalAmount',
  unitShare: 'unitShare',
  'unitShare.amount': 'unitShare',
  instalments: 'instalments',
  'instalments.*': 'instalments',
  'instalments.*.*': 'instalments',
  'instalments.*.*.*': 'instalments',
  sourceReferences: 'sources',
  'sourceReferences.*': 'sources',
  notes: 'notes',
  uses: 'uses',
  'uses.*': 'uses',
  'uses.*.*': 'uses',
  'uses.*.*.*': 'uses',
};

const money = (value: { readonly amount: string; readonly currency: string } | null | undefined) =>
  value === undefined || value === null ? 'keine Angabe' : (formatMoney(value) ?? value.amount);

/** The server's field errors at a list (`instalments`, `uses`): §51A's own codes in words, the rest generally. */
const listMessages = (errors: readonly FieldError[] | undefined) => (errors ?? []).map((e) => instalmentCodeText(e.code));

type Mode =
  | {
      readonly kind: 'create';
      readonly create: (body: CreateWegSpecialAssessmentInputDto, key: string) => Promise<WegSpecialAssessmentDto>;
      readonly newKey: () => string;
    }
  | { readonly kind: 'amend'; readonly assessment: WegSpecialAssessmentDto; readonly amend: (body: AmendWegSpecialAssessmentInputDto) => Promise<boolean> };

/**
 * „Sonderumlage erfassen“ and „Korrigieren“ (weg.md amendment of 2026-12-24, VC-X-127 rule 9): Bezeichnung, Zweck (as
 * resolved, „Zweck laut Beschluss, keine steuerliche Einordnung.“), Gesamtbetrag, Anteil der Wohnung, Raten, Quellen,
 * Notizen; Beschluss vom on create only (read-only with the Wohnung on „Korrigieren“). One `Idempotency-Key` per intent
 * on create, the assessment's ETag as If-Match on „Korrigieren“. `INSTALMENTS_DO_NOT_SUM` is shown at the Raten.
 */
export function AssessmentFormPanel(props: {
  readonly mode: Mode;
  readonly initial: AssessmentForm;
  readonly unit: string;
  readonly membership: WegMembershipDto;
  readonly onCreated: (assessment: WegSpecialAssessmentDto) => void;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const { mode } = props;
  const [form, setForm] = useState<AssessmentForm>(props.initial);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'send'>();
  const intent = useIntentCommand({
    run: (body: CreateWegSpecialAssessmentInputDto, key: string) =>
      mode.kind === 'create' ? mode.create(body, key) : Promise.reject(new Error('Kein Erfassen beim Korrigieren')),
    newKey: mode.kind === 'create' ? mode.newKey : () => '',
    onDone: props.onCreated,
    onRefused: step.close,
  });
  const amend = useF4Command<'send'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: amend.stage.kind === 'done' ? amend.stage : intent.answered });
  const created = mode.kind === 'create' ? checkCreateAssessment(form) : undefined;
  const amended = mode.kind === 'amend' ? checkAmendAssessment(form) : undefined;
  const checked = created ?? amended;
  const sending = mode.kind === 'create' ? intent.sending : amend.sending;
  const refusal = mode.kind === 'create' ? intent.refusal?.error : amend.stage.kind === 'refused' ? amend.stage.error : undefined;
  const server = boundFieldErrors(refusal, SERVER_FIELDS);
  const problems = (at: string): readonly string[] =>
    tried && checked !== undefined && !checked.ok ? checked.problems.filter((p) => p.at === at).map((p) => PROBLEM_TEXTS[p.code]) : [];
  const update = (next: (current: AssessmentForm) => AssessmentForm) => {
    intent.changed();
    step.cancel();
    setForm(next);
  };
  const setInstalment = (index: number, patch: Partial<AssessmentForm['instalments'][number]>) =>
    update((c) => ({ ...c, instalments: c.instalments.map((i, n) => (n === index ? { ...i, ...patch } : i)) }));
  const field = (at: string, label: string, value: string, set: (value: string) => void, extra: { mode?: 'decimal' | 'numeric'; type?: 'date' } = {}) => (
    <StatementInput
      id={`su-${at.replace(/\./g, '-')}`}
      label={label}
      value={value}
      problems={[...problems(at), ...(server.get(at) ?? []).map(() => 'Vom Server abgelehnt: bitte prüfen.')]}
      onChange={set}
      {...extra}
    />
  );
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked?.ok === true && !sending) step.ask('send');
  };
  const title = mode.kind === 'create' ? 'Sonderumlage erfassen' : 'Korrigieren';
  const body = checked?.ok === true ? checked.body : undefined;
  return (
    <form aria-label={title} noValidate onSubmit={ask} className="flex flex-col gap-4 border-t border-border pt-4">
      <h3 className="font-semibold">{title}</h3>
      {mode.kind === 'create' && intent.refusal !== undefined && (
        <CommandRefusal
          refusal={intent.refusal}
          what="Keine Sonderumlage erfasst"
          retryText="Ob die Sonderumlage erfasst wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; sie entsteht nie doppelt."
          sending={intent.sending}
          onRetry={intent.retry}
          refusalText={wegRefusalText}
        />
      )}
      {mode.kind === 'amend' && <CommandAnswer stage={amend.stage} what="Nicht korrigiert" refusalText={wegRefusalText} onReload={props.onSettled} />}
      {mode.kind === 'amend' && (
        <ul aria-label="Nicht änderbar" className="text-muted">
          <li>{`Wohnung: ${props.unit}`}</li>
          <li>{`Beschluss vom: ${dayText(mode.assessment.resolutionDate)}`}</li>
        </ul>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {mode.kind === 'create' &&
          field('resolutionDate', 'Beschluss vom', form.resolutionDate, (v) => update((c) => ({ ...c, resolutionDate: v })), { type: 'date' })}
        {field('description', 'Bezeichnung', form.description, (v) => update((c) => ({ ...c, description: v })))}
        <FormField
          id="su-zweck"
          label="Zweck"
          hint={PURPOSE_NOTE}
          problems={[]}
          server={server.get('purpose')}
          render={(aria) => (
            <select
              id="su-zweck"
              className={inputClass}
              value={form.purpose}
              onChange={(e) => update((c) => ({ ...c, purpose: ASSESSMENT_PURPOSES.find((p) => p === e.target.value) ?? 'OTHER' }))}
              {...aria}
            >
              {ASSESSMENT_PURPOSES.map((p) => (
                <option key={p} value={p}>
                  {purposeText(p)}
                </option>
              ))}
            </select>
          )}
        />
        {field('totalAmount', 'Gesamtbetrag der WEG (optional)', form.totalAmount, (v) => update((c) => ({ ...c, totalAmount: v })), { mode: 'decimal' })}
        {field('unitShare', 'Anteil der Wohnung', form.unitShare, (v) => update((c) => ({ ...c, unitShare: v })), { mode: 'decimal' })}
      </div>
      <fieldset aria-describedby="su-raten-fehler" className="flex min-w-0 flex-col gap-2">
        <legend className="font-semibold">Raten</legend>
        <div id="su-raten-fehler">
          {[...problems('instalments'), ...listMessages(server.get('instalments'))].map((message) => (
            <p key={message} className="text-label text-danger-text">
              {message}
            </p>
          ))}
        </div>
        {form.instalments.map((i, index) => (
          <div key={index} role="group" aria-label={`Rate ${index + 1}`} className="grid gap-2 rounded-card border border-border p-3 sm:grid-cols-4">
            {field(`instalments.${index}.position`, 'Position', i.position, (v) => setInstalment(index, { position: v }), { mode: 'numeric' })}
            {field(`instalments.${index}.dueDate`, 'Fälligkeit', i.dueDate, (v) => setInstalment(index, { dueDate: v }), { type: 'date' })}
            {field(`instalments.${index}.amount`, 'Betrag', i.amount, (v) => setInstalment(index, { amount: v }), { mode: 'decimal' })}
            <div className="flex items-end">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => update((c) => ({ ...c, instalments: c.instalments.filter((_, n) => n !== index) }))}
              >
                Rate entfernen
              </button>
            </div>
          </div>
        ))}
        {form.instalments.length < MAX_INSTALMENTS && (
          <div>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => update((c) => ({ ...c, instalments: [...c.instalments, emptyInstalment(c.instalments.length + 1)] }))}
            >
              Rate hinzufügen
            </button>
          </div>
        )}
      </fieldset>
      <FormField
        id="su-quellen"
        label="Quellen (optional)"
        hint="Eine je Zeile, höchstens 10."
        problems={problems('sources')}
        server={server.get('sources')}
        render={(aria) => (
          <textarea
            id="su-quellen"
            rows={2}
            className={inputClass}
            value={form.sources}
            onChange={(e) => update((c) => ({ ...c, sources: e.target.value }))}
            {...aria}
          />
        )}
      />
      <FormField
        id="su-notizen"
        label="Notizen (optional)"
        problems={problems('notes')}
        server={server.get('notes')}
        render={(aria) => (
          <textarea
            id="su-notizen"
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
          id="su-frage"
          title={mode.kind === 'create' ? 'Sonderumlage jetzt erfassen?' : 'Sonderumlage jetzt korrigieren?'}
          confirmLabel={mode.kind === 'create' ? 'Ja, erfassen' : 'Ja, korrigieren'}
          sendingLabel={mode.kind === 'create' ? 'Wird erfasst …' : 'Wird korrigiert …'}
          sending={sending}
          disabled={false}
          onConfirm={() => {
            if (mode.kind === 'create' && created?.ok === true) intent.send(created.body);
            if (mode.kind === 'amend' && amended?.ok === true) {
              const sent = amended.body;
              amend.run('send', () => mode.amend(sent));
            }
          }}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            {created?.ok === true && <li>{`Beschluss vom: ${dayText(created.body.resolutionDate)}`}</li>}
            <li>{`Bezeichnung: ${body.description}`}</li>
            <li>{`Zweck: ${purposeText(body.purpose)} (${PURPOSE_NOTE})`}</li>
            <li>{`Gesamtbetrag der WEG: ${money(body.totalAmount)}`}</li>
            <li>{`Anteil der Wohnung: ${money(body.unitShare)}`}</li>
            {body.instalments.map((i) => (
              <li key={i.position} className="ml-4">{`Rate ${i.position}: ${money(i.amount)}, fällig am ${dayText(i.dueDate)}`}</li>
            ))}
          </ul>
          <p className="mt-2">Es wird keine Buchung erzeugt.</p>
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

/** „Verwendungen erfassen“ (rule 9): the whole list with `PUT …/uses` and If-Match; a use never creates a booking. */
export function UsesFormPanel(props: {
  readonly initial: readonly UseForm[];
  readonly replace: (body: WegAssessmentUsesInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const [uses, setUses] = useState<readonly UseForm[]>(props.initial);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'uses'>();
  const command = useF4Command<'uses'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(uses, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkUses(uses);
  const server = boundFieldErrors(command.stage.kind === 'refused' ? command.stage.error : undefined, SERVER_FIELDS);
  const problems = (at: string) => (tried && !checked.ok ? checked.problems.filter((p) => p.at === at).map((p) => PROBLEM_TEXTS[p.code]) : []);
  const set = (index: number, patch: Partial<UseForm>) => {
    step.cancel();
    setUses((current) => current.map((u, n) => (n === index ? { ...u, ...patch } : u)));
  };
  return (
    <form
      aria-label="Verwendungen erfassen"
      noValidate
      className="flex flex-col gap-4 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (checked.ok) step.ask('uses');
      }}
    >
      <h3 className="font-semibold">Verwendungen erfassen</h3>
      <Notice tone="info">{USES_NOTE}</Notice>
      <CommandAnswer stage={command.stage} what="Verwendungen nicht gespeichert" refusalText={wegRefusalText} onReload={props.onSettled} />
      {[...problems('uses'), ...listMessages(server.get('uses'))].map((message) => (
        <p key={message} className="text-label text-danger-text">
          {message}
        </p>
      ))}
      {uses.map((u, index) => (
        <div key={index} role="group" aria-label={`Verwendung ${index + 1}`} className="grid gap-2 rounded-card border border-border p-3 sm:grid-cols-4">
          <StatementInput
            id={`vw-${index}-position`}
            label="Position"
            mode="numeric"
            value={u.position}
            problems={problems(`uses.${index}.position`)}
            onChange={(v) => set(index, { position: v })}
          />
          <StatementInput
            id={`vw-${index}-datum`}
            label="Datum"
            type="date"
            value={u.date}
            problems={problems(`uses.${index}.date`)}
            onChange={(v) => set(index, { date: v })}
          />
          <StatementInput
            id={`vw-${index}-bezeichnung`}
            label="Bezeichnung"
            value={u.description}
            problems={problems(`uses.${index}.description`)}
            onChange={(v) => set(index, { description: v })}
          />
          <StatementInput
            id={`vw-${index}-anteil`}
            label="Anteil der Wohnung"
            mode="decimal"
            value={u.unitShare}
            problems={problems(`uses.${index}.unitShare`)}
            onChange={(v) => set(index, { unitShare: v })}
          />
          <div>
            <button type="button" className={secondaryButtonClass} onClick={() => setUses((current) => current.filter((_, n) => n !== index))}>
              Verwendung entfernen
            </button>
          </div>
        </div>
      ))}
      {uses.length < MAX_USES && (
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setUses((current) => [...current, emptyUse(current.length + 1)])}>
            Verwendung hinzufügen
          </button>
        </div>
      )}
      {step.asking === 'uses' && checked.ok ? (
        <ConfirmStep
          id="vw-frage"
          title="Verwendungen jetzt speichern?"
          confirmLabel="Ja, speichern"
          sendingLabel="Wird gespeichert …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('uses', () => props.replace(checked.body))}
          onCancel={step.cancel}
        >
          <p>{`Die Liste wird als Ganzes ersetzt: ${checked.body.uses.length === 0 ? 'keine Verwendung' : `${checked.body.uses.length} Verwendungen`}.`}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {checked.body.uses.map((u) => (
              <li key={u.position}>{`${u.position}. ${dayText(u.date)}: ${u.description}, Anteil ${money(u.unitShare)}`}</li>
            ))}
          </ul>
          <p className="mt-1">{USES_NOTE}</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('uses')} type="submit" className={buttonClass} disabled={command.sending}>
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
