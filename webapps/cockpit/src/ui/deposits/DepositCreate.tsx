import { useState, type FormEvent } from 'react';
import { newIdempotencyKey } from '../../api/client';
import { ApiError } from '../../api/errors';
import type { CreateSecurityDepositInputDto, SecurityDepositDto } from '../../api/security-deposits';
import type { MreTenant } from '../../api/tenants';
import { checkCreateDeposit, emptyCreateDepositForm, type CreateDepositForm, type CreateDepositProblem } from '../../deposits/deposit-draft';
import { formatMoney } from '../../format/money';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { buttonClass, LoadingState, Notice, ReadProblem } from '../states';
import { inputClass } from '../forms/input-class';
import { CREATE_PROBLEM_TEXTS, depositRefusalText } from './deposit-labels';
import { accountName, depositAccounts, tenantText, type DepositNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

type Control = 'tenant' | 'expected' | 'account' | 'notes';

const IDS: Readonly<Record<Control, string>> = {
  tenant: 'kaution-mieter',
  expected: 'kaution-erwartet',
  account: 'kaution-konto',
  notes: 'kaution-notizen',
};

const PROBLEM_CONTROL: Readonly<Record<CreateDepositProblem, Control>> = {
  TENANT_MISSING: 'tenant',
  EXPECTED_INVALID: 'expected',
  EXPECTED_NOT_POSITIVE: 'expected',
  NOTES_TOO_LONG: 'notes',
};

const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  mreTenantId: 'tenant',
  expectedAmount: 'expected',
  'expectedAmount.amount': 'expected',
  holdingFinancialAccountId: 'account',
  notes: 'notes',
};

/** The Tenants who already have a deposit that is not `VOID` (rule 4: shown, not choosable), by `mreTenantId`. */
export type TakenTenants = ReadonlyMap<string, string>;

/**
 * „Kaution anlegen“ (api-design.md §47 amendment of 2026-12-23, VC-X-125 rule 4): the Tenant from MRE, the expected
 * amount (empty: MRE's `guaranty`, decided question 4), the Kautionskonto (only `SECURITY_DEPOSIT` accounts), „Verzinst“
 * and notes; the Rückfrage, then one `Idempotency-Key` per intent. Without MRE nothing is offered (edge case 1).
 */
export function DepositCreatePage(props: {
  readonly names: DepositNames;
  /** The deposits not `VOID`, read for the choice; undefined while they are read. */
  readonly taken: TakenTenants | undefined;
  readonly preselected: string | undefined;
  readonly create: (body: CreateSecurityDepositInputDto, key: string) => Promise<SecurityDepositDto>;
  readonly onCreated: (deposit: SecurityDepositDto) => void;
  readonly onRetryTenants: () => void;
  readonly listHref: string;
  readonly depositHref: (depositId: string) => string;
  readonly newKey?: () => string;
}) {
  const { tenants } = props.names;
  return (
    <>
      <PageTitle title="Kaution anlegen" />
      <section aria-labelledby="kaution-neu" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="kaution-neu" className="text-section font-semibold">
          Neue Kaution
        </h2>
        {tenants.status === 'pending' || props.taken === undefined ? (
          <LoadingState label="Mieter werden geladen …" />
        ) : tenants.status === 'error' ? (
          <ReadProblem error={tenants.error} onRetry={props.onRetryTenants}>
            <p className="mt-2">MRE ist gerade nicht erreichbar. Ohne die Mieter aus MRE lässt sich keine Kaution anlegen.</p>
          </ReadProblem>
        ) : tenants.data.length === 0 ? (
          <Notice tone="info">In MRE gibt es in diesem Bestand keinen Mieter.</Notice>
        ) : (
          <CreateForm {...props} tenants={tenants.data} taken={props.taken} newKey={props.newKey ?? newIdempotencyKey} />
        )}
        <div>
          <Link href={props.listHref}>Zurück zu den Kautionen</Link>
        </div>
      </section>
    </>
  );
}

function CreateForm(props: {
  readonly names: DepositNames;
  readonly tenants: readonly MreTenant[];
  readonly taken: TakenTenants;
  readonly preselected: string | undefined;
  readonly create: (body: CreateSecurityDepositInputDto, key: string) => Promise<SecurityDepositDto>;
  readonly onCreated: (deposit: SecurityDepositDto) => void;
  readonly depositHref: (depositId: string) => string;
  readonly newKey: () => string;
}) {
  const initial =
    props.preselected !== undefined && props.tenants.some((t) => t.id === props.preselected) && !props.taken.has(props.preselected) ? props.preselected : '';
  const [form, setForm] = useState<CreateDepositForm>(() => emptyCreateDepositForm(initial));
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({ run: props.create, newKey: props.newKey, onDone: props.onCreated, onRefused: step.close });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkCreateDeposit(form);
  const server = boundFieldErrors(command.refusal?.error, SERVER_FIELDS);
  const problems = (control: Control) =>
    tried && !checked.ok ? checked.problems.filter((p) => PROBLEM_CONTROL[p] === control).map((p) => CREATE_PROBLEM_TEXTS[p]) : [];
  // `422 EXPECTED_AMOUNT_REQUIRED` belongs to „Erwartet“ (rule 4).
  const expectedRequired = command.refusal?.error instanceof ApiError && command.refusal.error.code === 'EXPECTED_AMOUNT_REQUIRED';
  const set = <K extends keyof CreateDepositForm>(key: K, value: CreateDepositForm[K]) => {
    command.changed();
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  const tenant = props.tenants.find((t) => t.id === form.mreTenantId);
  const guaranty = tenant?.guaranty === null || tenant?.guaranty === undefined ? undefined : formatMoney(tenant.guaranty);
  const accounts = depositAccounts(props.names);
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('create');
  };
  const body = checked.ok ? checked.body : undefined;
  const existing = existingDeposit(command.refusal?.error);
  return (
    <form aria-label="Kaution anlegen" noValidate onSubmit={ask} className="flex flex-col gap-4">
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Keine Kaution angelegt"
          retryText="Ob die Kaution angelegt wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; die Kaution entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
          refusalText={depositRefusalText}
        >
          {existing !== undefined && (
            <p className="mt-2">
              <Link href={props.depositHref(existing)}>Bestehende Kaution öffnen</Link>
            </p>
          )}
        </CommandRefusal>
      )}
      <FormField
        id={IDS.tenant}
        label="Mieter"
        hint="Aus MRE. Ein Mieter mit einer Kaution in DE ist nicht wählbar."
        problems={problems('tenant')}
        server={server.get('tenant')}
        render={(aria) => (
          <select id={IDS.tenant} className={inputClass} value={form.mreTenantId} onChange={(e) => set('mreTenantId', e.target.value)} {...aria}>
            <option value="">Bitte wählen</option>
            {props.tenants.map((t) => {
              const has = props.taken.has(t.id);
              return (
                <option key={t.id} value={t.id} disabled={has}>
                  {has ? `${tenantText(props.names, t.id)} (hat bereits eine Kaution)` : tenantText(props.names, t.id)}
                </option>
              );
            })}
          </select>
        )}
      />
      <TakenLinks tenants={props.tenants} taken={props.taken} names={props.names} depositHref={props.depositHref} />
      <FormField
        id={IDS.expected}
        label="Erwartet (optional)"
        hint={
          guaranty === undefined
            ? 'Leer: der Betrag laut MRE wird übernommen; MRE nennt für diesen Mieter keinen.'
            : `Leer: der Betrag laut MRE (${guaranty}) wird übernommen.`
        }
        problems={[...problems('expected'), ...(expectedRequired ? ['MRE nennt für diesen Mieter keine Kaution. Bitte den Betrag angeben.'] : [])]}
        server={server.get('expected')}
        render={(aria) => (
          <input
            id={IDS.expected}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className={inputClass}
            value={form.expected}
            onChange={(e) => set('expected', e.target.value)}
            {...aria}
          />
        )}
      />
      <FormField
        id={IDS.account}
        label="Kautionskonto (optional)"
        hint={accounts.length === 0 ? 'In diesem Bestand gibt es noch kein Kautionskonto.' : 'Nur Konten der Art „Kautionskonto“.'}
        problems={[]}
        server={server.get('account')}
        render={(aria) => (
          <select
            id={IDS.account}
            className={inputClass}
            value={form.holdingFinancialAccountId}
            onChange={(e) => set('holdingFinancialAccountId', e.target.value)}
            {...aria}
          >
            <option value="">Keins</option>
            {accounts.map((a) => (
              <option key={a.financialAccountId} value={a.financialAccountId}>
                {a.displayName}
              </option>
            ))}
          </select>
        )}
      />
      <div className="flex flex-col gap-1">
        <label className="flex min-h-touch items-center gap-2">
          <input type="checkbox" checked={form.interestBearing} onChange={(e) => set('interestBearing', e.target.checked)} />
          Verzinst
        </label>
        <p className="text-label text-muted">§ 551 Abs. 3 BGB; bei Gewerbe kann es anders vereinbart sein.</p>
      </div>
      <FormField
        id={IDS.notes}
        label="Notizen (optional)"
        problems={problems('notes')}
        server={server.get('notes')}
        render={(aria) => (
          <textarea id={IDS.notes} rows={3} className={inputClass} value={form.notes} onChange={(e) => set('notes', e.target.value)} {...aria} />
        )}
      />
      {step.asking === 'create' && body !== undefined ? (
        <ConfirmStep
          id="kaution-frage"
          title="Kaution jetzt anlegen?"
          confirmLabel="Kaution jetzt anlegen"
          sendingLabel="Kaution wird angelegt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Mieter: ${tenantText(props.names, body.mreTenantId)}`}</li>
            <li>
              {`Erwartet: ${
                body.expectedAmount === undefined
                  ? `laut MRE${guaranty === undefined ? '' : ` (${guaranty})`}`
                  : (formatMoney({ amount: body.expectedAmount.amount, currency: body.expectedAmount.currency }) ?? body.expectedAmount.amount)
              }`}
            </li>
            <li>{`Kautionskonto: ${
              body.holdingFinancialAccountId === undefined || body.holdingFinancialAccountId === null
                ? 'keins'
                : (accountName(props.names, body.holdingFinancialAccountId) ?? body.holdingFinancialAccountId)
            }`}</li>
            <li>{`Verzinst: ${body.interestBearing === false ? 'nein' : 'ja'}`}</li>
          </ul>
          <p className="mt-2">Erhalten wird nichts eingetippt: Geld kommt nur aus einer bestätigten Buchung.</p>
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

/** The deposit `409 DEPOSIT_EXISTS` names (rule 4: linked). */
function existingDeposit(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || error.status !== 409 || error.details?.['reason'] !== 'DEPOSIT_EXISTS') return undefined;
  const id = error.details['securityDepositId'];
  return typeof id === 'string' ? id : undefined;
}

/** The Tenants that already have a deposit, each with a link to it (rule 4: „hat bereits eine Kaution“ with a link). */
function TakenLinks(props: {
  readonly tenants: readonly MreTenant[];
  readonly taken: TakenTenants;
  readonly names: DepositNames;
  readonly depositHref: (depositId: string) => string;
}) {
  const listed = props.tenants.filter((t) => props.taken.has(t.id));
  if (listed.length === 0) return null;
  return (
    <ul aria-label="Mieter mit Kaution" className="flex flex-col gap-1 text-label">
      {listed.map((t) => (
        <li key={t.id}>
          {`${tenantText(props.names, t.id)} hat bereits eine Kaution: `}
          <Link href={props.depositHref(props.taken.get(t.id) ?? '')}>öffnen</Link>
        </li>
      ))}
    </ul>
  );
}
