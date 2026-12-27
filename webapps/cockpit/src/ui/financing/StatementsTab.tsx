import { useState, type FormEvent, type ReactNode } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { CreateLoanBalanceStatementInputDto, LoanBalanceStatementDto } from '../../api/loan-figures';
import type { LoanDto } from '../../api/loans';
import { changedBy } from '../../financing/loan-commands';
import { checkStatement, EMPTY_STATEMENT_FORM, type StatementForm, type StatementProblem } from '../../financing/statement-draft';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import { Badge } from '../Badge';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { MoneyText, TimestampText } from '../format';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem } from '../states';
import { TechnicalDetails } from '../technical';
import { inputClass } from '../forms/input-class';
import { ACTUAL_SOURCE, figureRefusalText, STATEMENT_PROBLEM_TEXTS } from './figure-labels';
import { entryStatusLabel, loanStatusLabel, financingRefusalText } from './financing-labels';
import { VoidAction } from '../forms/command-parts';
import { boundFieldErrors, CommandRefusal, DataRow, FormField, OptionalText, useIntentCommand } from '../forms/form-parts';
import { useDraftOf } from '../forms/draft-guard';

type Control = 'statementDate' | 'balance' | 'source' | 'notes';

const IDS: Readonly<Record<Control, string>> = {
  statementDate: 'bestaetigung-datum',
  balance: 'bestaetigung-saldo',
  source: 'bestaetigung-quelle',
  notes: 'bestaetigung-notizen',
};

/** §41.6: the body's fields, and the Money's members, bound to their inputs. */
const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  statementDate: 'statementDate',
  balance: 'balance',
  'balance.amount': 'balance',
  'balance.currency': 'balance',
  source: 'source',
  notes: 'notes',
};

const PROBLEM_CONTROL: Readonly<Record<StatementProblem, Control>> = {
  DATE_MISSING: 'statementDate',
  BALANCE_MISSING: 'balance',
  BALANCE_NEGATIVE: 'balance',
  BALANCE_INVALID: 'balance',
  SOURCE_MISSING: 'source',
  SOURCE_TOO_LONG: 'source',
  NOTES_TOO_LONG: 'notes',
};

const day = (value: string) => formatBusinessDate(value) ?? value;

/**
 * The tab „Bankbestätigungen“ (ui-guide.md §6.8; api-design.md §41.6): the lender's statements (Saldenmitteilungen) with
 * DE's comparison against the actual remaining debt on their day, and „Bankbestätigung erfassen“: amount, day and
 * source, no file (§6.8 „kein PDF-Upload“). A statement is evidence: a difference changes no booking and no figure.
 */
export function StatementsTab(props: {
  readonly loan: LoanDto;
  readonly statements: Loadable<readonly LoanBalanceStatementDto[]> | undefined;
  readonly onRetry: () => void;
  readonly create: (body: CreateLoanBalanceStatementInputDto, key: string) => Promise<LoanBalanceStatementDto>;
  readonly onCreated: () => void;
  /** Step F4 (§41 amendment of 2026-12-23, rule 5): „Ungültig setzen“ of every `VALID` statement, also on a `CLOSED` Loan. */
  readonly voidStatement?: (statement: LoanBalanceStatementDto, reason: string) => Promise<LoanBalanceStatementDto>;
  readonly onVoided?: () => void;
  readonly newKey?: () => string;
}) {
  const { statements, voidStatement } = props;
  const voidable = (s: LoanBalanceStatementDto) => voidStatement !== undefined && props.loan.status !== 'VOID' && s.status === 'VALID';
  return (
    <>
      <section aria-labelledby="bestaetigungen" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="bestaetigungen" className="text-section font-semibold">
          Bankbestätigungen
        </h2>
        <p className="text-muted">
          Was die Bank als Saldo bestätigt, neben der Ist-Restschuld aus bestätigten Buchungen. Eine Abweichung ist ein Hinweis zum Prüfen; sie verändert keine
          Buchung.
        </p>
        {statements === undefined ? (
          <Notice tone="info">
            <p>Das Darlehen ist ungültig gesetzt und zählt nirgends: es hat keine Bankbestätigungen.</p>
          </Notice>
        ) : statements.status === 'pending' ? (
          <LoadingState label="Bankbestätigungen werden geladen …" />
        ) : statements.status === 'error' ? (
          <ReadProblem error={statements.error} onRetry={props.onRetry}>
            {figureRefusalText(statements.error) !== undefined && <p>{figureRefusalText(statements.error)}</p>}
          </ReadProblem>
        ) : statements.data.length === 0 ? (
          <p className="text-muted">Noch keine Bankbestätigung erfasst.</p>
        ) : (
          <ol aria-label="Bankbestätigungen" className="flex flex-col gap-4">
            {statements.data.map((statement) => (
              <Statement
                key={statement.statementId}
                statement={statement}
                action={
                  voidStatement !== undefined && voidable(statement) ? (
                    <VoidAction
                      refusalText={financingRefusalText}
                      id={`bestaetigung-${statement.statementId}-ungueltig`}
                      title={`Bestätigung vom ${day(statement.statementDate)} ungültig setzen?`}
                      warning={<p>Die Bestätigung zählt danach nicht mehr; sie bleibt mit dem Grund in der Liste. Das lässt sich nicht zurücknehmen.</p>}
                      send={(reason) => voidStatement(statement, reason).then((answer) => changedBy(statement.version, answer.version))}
                      onSettled={() => props.onVoided?.()}
                    />
                  ) : undefined
                }
              />
            ))}
          </ol>
        )}
      </section>
      {statements?.status === 'success' && (
        <section aria-labelledby="bestaetigung-neu" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
          <h2 id="bestaetigung-neu" className="text-section font-semibold">
            Bankbestätigung erfassen
          </h2>
          {props.loan.status === 'VOID' ? (
            <Notice tone="info">
              <p>{`Das Darlehen ist „${loanStatusLabel(props.loan.status).text}“ und nimmt keine Bankbestätigung an.`}</p>
            </Notice>
          ) : (
            <StatementFormView create={props.create} newKey={props.newKey ?? newIdempotencyKey} onCreated={props.onCreated} />
          )}
        </section>
      )}
    </>
  );
}

function Statement({ statement: s, action }: { readonly statement: LoanBalanceStatementDto; readonly action?: ReactNode }) {
  const headingId = `bestaetigung-${s.statementId}`;
  return (
    <li aria-labelledby={headingId} className="rounded-card border border-border p-4">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h3 id={headingId} className="font-semibold">{`Bestätigung vom ${day(s.statementDate)}`}</h3>
        <Badge label={entryStatusLabel(s.status)} />
      </div>
      <dl className="divide-y divide-border">
        <DataRow label="Saldo laut Bank">
          <MoneyText money={s.balance} />
        </DataRow>
        <DataRow label="Quelle">{s.source}</DataRow>
        <DataRow label="Ist-Restschuld an dem Tag">
          <MoneyText money={s.comparison.actualOnDate} />
          <span className="block text-label text-muted">{`${ACTUAL_SOURCE}, so wie sie heute gebucht sind.`}</span>
        </DataRow>
        <DataRow label="Abweichung">
          <MoneyText money={s.comparison.difference} />
          <span className="block text-label text-muted">Bank minus Ist; verändert keine Buchung.</span>
        </DataRow>
        <DataRow label="Notizen">
          <OptionalText value={s.notes} />
        </DataRow>
        <DataRow label="Erfasst">
          <TimestampText value={s.createdAt} />
        </DataRow>
        {s.status === 'VOID' && (
          <DataRow label="Ungültig gesetzt">
            <TimestampText value={s.voidedAt} />
            <span className="block">
              Grund: <OptionalText value={s.voidReason} expected />
            </span>
          </DataRow>
        )}
      </dl>
      {action}
      <TechnicalDetails
        entries={[
          ['Bestätigungs-ID', s.statementId],
          ['Version', String(s.version)],
        ]}
      />
    </li>
  );
}

function StatementFormView(props: {
  readonly create: (body: CreateLoanBalanceStatementInputDto, key: string) => Promise<LoanBalanceStatementDto>;
  readonly newKey: () => string;
  readonly onCreated: () => void;
}) {
  const [form, setForm] = useState<StatementForm>(EMPTY_STATEMENT_FORM);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<LoanBalanceStatementDto | undefined>(undefined);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({
    run: props.create,
    newKey: props.newKey,
    onDone: (statement: LoanBalanceStatementDto) => {
      setDone(statement);
      setForm(EMPTY_STATEMENT_FORM);
      setTried(false);
      step.close();
      props.onCreated();
    },
    onRefused: step.close,
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkStatement(form);
  const server = boundFieldErrors(command.refusal?.error, SERVER_FIELDS);
  const problems = (control: Control) =>
    tried && !checked.ok ? checked.problems.filter((p) => PROBLEM_CONTROL[p] === control).map((p) => STATEMENT_PROBLEM_TEXTS[p]) : [];
  const set = (key: keyof StatementForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setDone(undefined);
    command.changed();
  };
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('create');
  };
  const field = (control: Control, label: string, hint: string | undefined, render: 'date' | 'amount' | 'text' | 'area') => (
    <FormField
      id={IDS[control]}
      label={label}
      {...(hint === undefined ? {} : { hint })}
      problems={problems(control)}
      server={server.get(control)}
      render={(aria) =>
        render === 'area' ? (
          <textarea id={IDS[control]} rows={2} className={inputClass} value={form[control]} onChange={(e) => set(control, e.target.value)} {...aria} />
        ) : (
          <input
            id={IDS[control]}
            type={render === 'date' ? 'date' : 'text'}
            autoComplete="off"
            inputMode={render === 'amount' ? 'decimal' : undefined}
            className={inputClass}
            value={form[control]}
            onChange={(e) => set(control, e.target.value)}
            {...aria}
          />
        )
      }
    />
  );
  const body = checked.ok ? checked.body : undefined;

  return (
    <form aria-label="Bankbestätigung erfassen" noValidate onSubmit={ask} className="flex flex-col gap-4">
      {done !== undefined && (
        <div role="status">
          <Notice tone="success">
            <p>{`Bankbestätigung vom ${day(done.statementDate)} über ${formatMoney(done.balance) ?? done.balance.amount} erfasst.`}</p>
          </Notice>
        </div>
      )}
      {command.refusal !== undefined && (
        <CommandRefusal
          refusalText={financingRefusalText}
          refusal={command.refusal}
          what="Keine Bankbestätigung erfasst"
          retryText="Ob die Bankbestätigung erfasst wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; sie entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
        />
      )}
      <fieldset disabled={step.asking !== undefined || command.sending} className="grid min-w-0 gap-4 md:grid-cols-2">
        {field('statementDate', 'Datum der Bestätigung', 'Der Tag, zu dem die Bank den Saldo nennt; nicht vor dem Schuldbeginn.', 'date')}
        {field('balance', 'Saldo laut Bank in Euro', 'Die Restschuld, die die Bank nennt, z. B. 180.000,00; 0 ist möglich.', 'amount')}
        {field('source', 'Quelle', 'Woher der Saldo stammt, etwa „Jahreskontoauszug 2027“. Kein Dokument hochladen.', 'text')}
        {field('notes', 'Notizen (optional)', undefined, 'area')}
      </fieldset>
      {step.asking === 'create' && body !== undefined ? (
        <ConfirmStep
          id="bestaetigung-frage"
          title="Bankbestätigung jetzt erfassen?"
          confirmLabel="Bankbestätigung jetzt erfassen"
          sendingLabel="Bankbestätigung wird erfasst …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Saldo ${formatMoney(body.balance) ?? body.balance.amount} am ${day(body.statementDate)}`}</li>
            <li>{`Quelle: ${body.source}`}</li>
          </ul>
          <p className="mt-2">
            Die Bestätigung wird neben die Ist-Restschuld gestellt; eine Abweichung verändert keine Buchung. Erfasst wird sie nur angehängt, nie geändert.
          </p>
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
