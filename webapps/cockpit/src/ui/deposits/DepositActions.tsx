import { useState } from 'react';
import { ifMatchForVersion } from '../../api/client';
import { useDraftBase } from '../forms/draft-base';
import type { AmendSecurityDepositInputDto, CloseSecurityDepositInputDto, SecurityDepositDto, VoidSecurityDepositInputDto } from '../../api/security-deposits';
import {
  amendDepositFormOf,
  checkAmendDeposit,
  checkCloseDeposit,
  depositChanged,
  DEPOSIT_CLOSING_REASONS,
  EMPTY_CLOSE_DEPOSIT_FORM,
  type AmendDepositField,
  type AmendDepositForm,
  type AmendDepositProblem,
  type CloseDepositForm,
  type CloseDepositProblem,
} from '../../deposits/deposit-draft';
import { formatMoney, type MoneyValue } from '../../format/money';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command, VoidAction, type RefusalHrefs } from '../forms/command-parts';
import { boundFieldErrors, FormField } from '../forms/form-parts';
import { MoneyText } from '../format';
import { buttonClass, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { AMEND_PROBLEM_TEXTS, CLOSE_PROBLEM_TEXTS, dayText, depositClosingReasonText, depositRefusalText } from './deposit-labels';
import { accountName, depositAccounts, tenantText, type DepositNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

/**
 * The deposit's commands (api-design.md §47 amendment of 2026-12-23, VC-X-125 rule 5) in the pattern of step F4: the form in
 * place, the Rückfrage quoting what is sent, the deposit's ETag as `If-Match` on every command, `412` keeps the draft,
 * the `200` no-op „Bereits so erfasst.“. `ACTIVE`: „Korrigieren“, „Kaution abschließen“, „Ungültig setzen“; `CLOSED`:
 * „Korrigieren“ (Notizen only) and „Wiedereröffnen“; `VOID`: none.
 */

export interface DepositCommands {
  readonly amend: (body: AmendSecurityDepositInputDto, ifMatch: string) => Promise<SecurityDepositDto>;
  readonly close: (body: CloseSecurityDepositInputDto, ifMatch: string) => Promise<SecurityDepositDto>;
  readonly reopen: (ifMatch: string) => Promise<SecurityDepositDto>;
  readonly void: (body: VoidSecurityDepositInputDto, ifMatch: string) => Promise<SecurityDepositDto>;
}

type Panel = 'amend' | 'close' | 'reopen';

const money = (value: MoneyValue | null | undefined) => (value === null || value === undefined ? 'keine Angabe' : (formatMoney(value) ?? value.amount));

export function DepositActions(props: {
  readonly deposit: SecurityDepositDto;
  readonly etag: string | undefined;
  readonly names: DepositNames;
  readonly hrefs: RefusalHrefs;
  readonly commands: DepositCommands;
  /** Reads the deposit again. */
  readonly onSettled: () => void;
}) {
  const [panel, setPanel] = useState<Panel | undefined>(undefined);
  // §47.3 rule 6: while a draft is open, the deposit and the If-Match it started from, not a read in between.
  const base = useDraftBase(props.deposit, props.etag ?? ifMatchForVersion(props.deposit.version));
  const { value: deposit, ifMatch } = base;
  if (deposit.status === 'VOID') return null;
  const sent = (after: SecurityDepositDto) => depositChanged(deposit, after);
  const active = deposit.status === 'ACTIVE';
  return base.provide(
    <section aria-labelledby="kaution-aktionen" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="kaution-aktionen" className="text-section font-semibold">
        Kaution ändern
      </h2>
      {panel === undefined && (
        <div className="flex flex-wrap gap-4">
          <button type="button" className={secondaryButtonClass} onClick={() => setPanel('amend')}>
            Korrigieren
          </button>
          {active ? (
            <button type="button" className={secondaryButtonClass} onClick={() => setPanel('close')}>
              Kaution abschließen
            </button>
          ) : (
            <button type="button" className={secondaryButtonClass} onClick={() => setPanel('reopen')}>
              Wiedereröffnen
            </button>
          )}
        </div>
      )}
      {panel === 'amend' && (
        <AmendPanel
          deposit={deposit}
          names={props.names}
          hrefs={props.hrefs}
          send={(body) => props.commands.amend(body, ifMatch).then(sent)}
          onSettled={props.onSettled}
          onClose={() => setPanel(undefined)}
        />
      )}
      {panel === 'close' && (
        <ClosePanel
          deposit={deposit}
          hrefs={props.hrefs}
          send={(body) => props.commands.close(body, ifMatch).then(sent)}
          onSettled={props.onSettled}
          onClose={() => setPanel(undefined)}
        />
      )}
      {panel === 'reopen' && (
        <ReopenPanel
          deposit={deposit}
          hrefs={props.hrefs}
          send={() => props.commands.reopen(ifMatch).then(sent)}
          onSettled={props.onSettled}
          onClose={() => setPanel(undefined)}
        />
      )}
      {panel === undefined && active && (
        <VoidAction
          id="kaution-ungueltig"
          title="Kaution ungültig setzen?"
          warning={<p>Eine ungültige Kaution zählt nirgends mehr. Es lässt sich nicht zurücknehmen.</p>}
          send={(reason) => props.commands.void({ reason }, ifMatch).then(sent)}
          onSettled={props.onSettled}
          hrefs={props.hrefs}
          refusalText={depositRefusalText}
        />
      )}
    </section>,
  );
}

/* ------------------------------------------------------------------ Korrigieren */

type AmendControl = 'expected' | 'account' | 'notes';

const AMEND_PROBLEM: Readonly<Record<AmendDepositProblem, AmendControl>> = {
  EXPECTED_MISSING: 'expected',
  EXPECTED_INVALID: 'expected',
  EXPECTED_NOT_POSITIVE: 'expected',
  NOTES_TOO_LONG: 'notes',
};

const AMEND_SERVER: Readonly<Record<string, AmendControl>> = {
  expectedAmount: 'expected',
  'expectedAmount.amount': 'expected',
  holdingFinancialAccountId: 'account',
  notes: 'notes',
};

const FIELD_LABELS: Readonly<Record<AmendDepositField, string>> = {
  expected: 'Erwartet',
  holdingFinancialAccountId: 'Kautionskonto',
  interestBearing: 'Verzinst',
  notes: 'Notizen',
};

function AmendPanel(props: {
  readonly deposit: SecurityDepositDto;
  readonly names: DepositNames;
  readonly hrefs: RefusalHrefs;
  readonly send: (body: AmendSecurityDepositInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const { deposit, names } = props;
  const [form, setForm] = useState<AmendDepositForm>(() => amendDepositFormOf(deposit));
  const [tried, setTried] = useState(false);
  const [nothing, setNothing] = useState(false);
  const step = useConfirmStep<'amend'>();
  const command = useF4Command<'amend'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkAmendDeposit(deposit, form);
  const notesOnly = deposit.status === 'CLOSED';
  const set = <K extends keyof AmendDepositForm>(key: K, value: AmendDepositForm[K]) => {
    setNothing(false);
    setForm((current) => ({ ...current, [key]: value }));
  };
  const server = boundFieldErrors(command.stage.kind === 'refused' ? command.stage.error : undefined, AMEND_SERVER);
  const problems = (control: AmendControl) =>
    tried && !checked.ok ? checked.problems.filter((p) => AMEND_PROBLEM[p] === control).map((p) => AMEND_PROBLEM_TEXTS[p]) : [];
  const accountText = (id: string | null) => (id === null || id === '' ? 'keins' : (accountName(names, id) ?? id));
  const before = (field: AmendDepositField): string => {
    if (field === 'expected') return money(deposit.expectedAmount);
    if (field === 'holdingFinancialAccountId') return accountText(deposit.holdingFinancialAccountId);
    if (field === 'interestBearing') return deposit.interestBearing ? 'ja' : 'nein';
    return deposit.notes ?? 'keine Angabe';
  };
  const after = (field: AmendDepositField, body: AmendSecurityDepositInputDto): string => {
    if (field === 'expected') return body.expectedAmount === undefined ? before(field) : money(body.expectedAmount);
    if (field === 'holdingFinancialAccountId') return accountText(body.holdingFinancialAccountId ?? null);
    if (field === 'interestBearing') return body.interestBearing === true ? 'ja' : 'nein';
    return body.notes ?? 'keine Angabe';
  };
  return (
    <form
      noValidate
      aria-labelledby="kaution-korrektur-titel"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!checked.ok) return;
        if (checked.changed.length === 0) setNothing(true);
        else step.ask('amend');
      }}
    >
      <h3 id="kaution-korrektur-titel" className="font-semibold">
        Korrigieren
      </h3>
      <CommandAnswer stage={command.stage} what="Nicht korrigiert" hrefs={props.hrefs} refusalText={depositRefusalText} onReload={props.onSettled} />
      {nothing && (
        <div role="status">
          <Notice tone="info">Nichts geändert.</Notice>
        </div>
      )}
      <fieldset disabled={command.sending} className="flex min-w-0 flex-col gap-4">
        {!notesOnly && (
          <>
            <FormField
              id="kaution-korrektur-erwartet"
              label="Erwartet"
              problems={problems('expected')}
              server={server.get('expected')}
              render={(aria) => (
                <input
                  id="kaution-korrektur-erwartet"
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
              id="kaution-korrektur-konto"
              label="Kautionskonto (optional)"
              problems={[]}
              server={server.get('account')}
              render={(aria) => (
                <select
                  id="kaution-korrektur-konto"
                  className={inputClass}
                  value={form.holdingFinancialAccountId}
                  onChange={(e) => set('holdingFinancialAccountId', e.target.value)}
                  {...aria}
                >
                  <option value="">Keins</option>
                  {depositAccounts(names, deposit.holdingFinancialAccountId).map((a) => (
                    <option key={a.financialAccountId} value={a.financialAccountId}>
                      {a.displayName}
                    </option>
                  ))}
                </select>
              )}
            />
            <label className="flex min-h-touch items-center gap-2">
              <input type="checkbox" checked={form.interestBearing} onChange={(e) => set('interestBearing', e.target.checked)} />
              Verzinst
            </label>
          </>
        )}
        <FormField
          id="kaution-korrektur-notizen"
          label="Notizen (optional)"
          problems={problems('notes')}
          server={server.get('notes')}
          render={(aria) => (
            <textarea
              id="kaution-korrektur-notizen"
              rows={3}
              className={inputClass}
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              {...aria}
            />
          )}
        />
      </fieldset>
      <div>
        <p className="font-semibold">Nicht änderbar</p>
        <ul className="flex flex-col gap-1">
          <li>{`Mieter: ${tenantText(names, deposit.mreTenantId)}`}</li>
          {notesOnly && <li>Erwartet, Kautionskonto und Verzinst: erst wiedereröffnen.</li>}
        </ul>
        <p className="text-muted">Nicht änderbar: Kaution ungültig setzen und neu anlegen.</p>
      </div>
      {step.asking === 'amend' && checked.ok ? (
        <ConfirmStep
          id="kaution-korrektur-frage"
          title="Kaution jetzt korrigieren?"
          confirmLabel="Ja, korrigieren"
          sendingLabel="Wird korrigiert …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('amend', () => props.send(checked.body))}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            {checked.changed.map((field) => (
              <li key={field}>{`${FIELD_LABELS[field]}: ${before(field)} → ${after(field, checked.body)}`}</li>
            ))}
          </ul>
        </ConfirmStep>
      ) : (
        <PanelButtons trigger={step.trigger('amend')} sending={command.sending} onClose={props.onClose} />
      )}
    </form>
  );
}

function PanelButtons(props: { readonly trigger: (element: HTMLButtonElement | null) => void; readonly sending: boolean; readonly onClose: () => void }) {
  return (
    <div className="flex flex-wrap gap-4">
      <button ref={props.trigger} type="submit" className={buttonClass} disabled={props.sending}>
        Angaben prüfen
      </button>
      <button type="button" className={secondaryButtonClass} disabled={props.sending} onClick={props.onClose}>
        Abbrechen
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ Kaution abschließen */

const CLOSE_SERVER: Readonly<Record<string, 'date' | 'note'>> = { closingDate: 'date', closingNote: 'note' };

function ClosePanel(props: {
  readonly deposit: SecurityDepositDto;
  readonly hrefs: RefusalHrefs;
  readonly send: (body: CloseSecurityDepositInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const [form, setForm] = useState<CloseDepositForm>(EMPTY_CLOSE_DEPOSIT_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'close'>();
  const command = useF4Command<'close'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkCloseDeposit(form);
  const set = <K extends keyof CloseDepositForm>(key: K, value: CloseDepositForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const server = boundFieldErrors(command.stage.kind === 'refused' ? command.stage.error : undefined, CLOSE_SERVER);
  const problems = (codes: readonly CloseDepositProblem[]) =>
    tried && !checked.ok ? checked.problems.filter((p) => codes.includes(p)).map((p) => CLOSE_PROBLEM_TEXTS[p]) : [];
  const reasonProblems = problems(['REASON_MISSING']);
  return (
    <form
      noValidate
      aria-labelledby="kaution-abschluss-titel"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (checked.ok) step.ask('close');
      }}
    >
      <h3 id="kaution-abschluss-titel" className="font-semibold">
        Kaution abschließen
      </h3>
      <CommandAnswer stage={command.stage} what="Nicht abgeschlossen" hrefs={props.hrefs} refusalText={depositRefusalText} onReload={props.onSettled} />
      <fieldset disabled={command.sending} className="flex min-w-0 flex-col gap-4">
        <FormField
          id="kaution-abschluss-tag"
          label="Abschlusstag"
          problems={problems(['CLOSING_DATE_MISSING'])}
          server={server.get('date')}
          render={(aria) => (
            <input
              id="kaution-abschluss-tag"
              type="date"
              className={inputClass}
              value={form.closingDate}
              onChange={(e) => set('closingDate', e.target.value)}
              {...aria}
            />
          )}
        />
        <fieldset className="flex min-w-0 flex-col gap-1" aria-describedby="kaution-abschluss-gehalten">
          <legend className="font-semibold">Grund</legend>
          <p id="kaution-abschluss-gehalten" className="text-label text-muted">
            {'Gehalten jetzt: '}
            <MoneyText money={props.deposit.held} />
          </p>
          {DEPOSIT_CLOSING_REASONS.map((value) => (
            <label key={value} className="flex min-h-touch items-center gap-2">
              <input type="radio" name="kaution-abschluss-grund" value={value} checked={form.reason === value} onChange={() => set('reason', value)} />
              {depositClosingReasonText(value)}
            </label>
          ))}
          {reasonProblems.length > 0 && <p className="text-label text-danger-text">{reasonProblems.join(' ')}</p>}
        </fieldset>
        <FormField
          id="kaution-abschluss-bemerkung"
          label={form.reason === 'RETURNED' || form.reason === '' ? 'Bemerkung (optional)' : 'Bemerkung'}
          hint="Welche Forderungen der Einbehalt deckt, z. B. Mietrückstand oder Schaden."
          problems={problems(['NOTE_MISSING', 'NOTE_TOO_LONG'])}
          server={server.get('note')}
          render={(aria) => (
            <textarea
              id="kaution-abschluss-bemerkung"
              rows={3}
              className={inputClass}
              value={form.closingNote}
              onChange={(e) => set('closingNote', e.target.value)}
              {...aria}
            />
          )}
        />
      </fieldset>
      {step.asking === 'close' && checked.ok ? (
        <ConfirmStep
          id="kaution-abschluss-frage"
          title="Kaution jetzt abschließen?"
          confirmLabel="Ja, abschließen"
          sendingLabel="Wird abgeschlossen …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('close', () => props.send(checked.body))}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Abschlusstag: ${dayText(checked.body.closingDate)}`}</li>
            <li>{`Grund: ${depositClosingReasonText(checked.body.reason)}`}</li>
            <li>{`Bemerkung: ${checked.body.closingNote ?? 'keine'}`}</li>
            <li>{`Gehalten jetzt: ${money(props.deposit.held)}`}</li>
          </ul>
        </ConfirmStep>
      ) : (
        <PanelButtons trigger={step.trigger('close')} sending={command.sending} onClose={props.onClose} />
      )}
    </form>
  );
}

/* ------------------------------------------------------------------ Wiedereröffnen */

function ReopenPanel(props: {
  readonly deposit: SecurityDepositDto;
  readonly hrefs: RefusalHrefs;
  readonly send: () => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const command = useF4Command<'reopen'>({ onSettled: props.onSettled, onChanged: props.onClose });
  return (
    <div className="flex flex-col gap-4">
      <CommandAnswer stage={command.stage} what="Nicht wiedereröffnet" hrefs={props.hrefs} refusalText={depositRefusalText} onReload={props.onSettled} />
      <ConfirmStep
        id="kaution-wiedereroeffnen-frage"
        level={3}
        title="Kaution wiedereröffnen?"
        confirmLabel="Ja, wiedereröffnen"
        sendingLabel="Wird wiedereröffnet …"
        sending={command.sending}
        disabled={false}
        onConfirm={() => command.run('reopen', props.send)}
        onCancel={props.onClose}
      >
        <p className="mt-2">Der Abschluss wird aufgehoben; Abschlusstag, Grund und Bemerkung bleiben in der Historie.</p>
      </ConfirmStep>
    </div>
  );
}
