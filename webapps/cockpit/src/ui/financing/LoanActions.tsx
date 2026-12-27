import { useState } from 'react';
import { ifMatchForVersion } from '../../api/client';
import { ApiError } from '../../api/errors';
import type { AmendLoanInputDto, CloseLoanInputDto, LoanAnswer, VoidInputDto } from '../../api/loan-commands';
import type { LoanDto } from '../../api/loans';
import {
  amendFormOf,
  changedBy,
  checkAmend,
  checkClose,
  EMPTY_CLOSE_FORM,
  type AmendField,
  type AmendForm,
  type AmendProblem,
  type CloseForm,
  type CloseProblem,
} from '../../financing/loan-commands';
import { lines } from '../../financing/loan-draft';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { buttonClass, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { CommandAnswer, useF4Command, VoidAction, type RefusalHrefs } from '../forms/command-parts';
import { closingReasonText, F4_FIELD_TEXTS, LOAN_PROBLEM_TEXTS, financingRefusalText } from './financing-labels';
import { boundFieldErrors, FormField } from '../forms/form-parts';
import { partiesOf, partyName, type FinancingNames } from './names';
import { useDraftOf } from '../forms/draft-guard';
import { useDraftBase } from '../forms/draft-base';

/**
 * The Loan's actions on its „Überblick“ (Issue #409, step F4; api-design.md §41 amendment of 2026-12-23, rule 3), only
 * while the Loan is `ACTIVE`: „Korrigieren“, „Darlehen abschließen“ and „Ungültig setzen“. Each opens in place and ends
 * in its Rückfrage; every command sends the Loan's ETag as `If-Match` (rule 1).
 */

type Panel = 'amend' | 'close';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const day = (value: string | null | undefined) =>
  value === null || value === undefined || value === '' ? 'keine Angabe' : (formatBusinessDate(value) ?? value);

export interface LoanCommands {
  readonly amend: (body: AmendLoanInputDto, ifMatch: string) => Promise<LoanAnswer>;
  readonly close: (body: CloseLoanInputDto, ifMatch: string) => Promise<LoanAnswer>;
  readonly void: (body: VoidInputDto, ifMatch: string) => Promise<LoanAnswer>;
}

export function LoanActions(props: {
  readonly loan: LoanDto;
  readonly etag: string | undefined;
  readonly names: FinancingNames;
  /** The Realm's `ACTIVE` Loans for „Umgeschuldet“, read once the close is opened (`onNeedSuccessors`). */
  readonly successors: Loadable<readonly LoanDto[]> | undefined;
  readonly onNeedSuccessors: () => void;
  readonly createHref: string;
  readonly hrefs: RefusalHrefs;
  readonly commands: LoanCommands;
  /** Reads the Loan and its lists again. */
  readonly onSettled: () => void;
}) {
  const [panel, setPanel] = useState<Panel | undefined>(undefined);
  // §47.3 rule 6: while a draft is open, the Loan and the If-Match it started from, not a read in between.
  const base = useDraftBase(props.loan, props.etag ?? ifMatchForVersion(props.loan.version));
  const { value: loan, ifMatch } = base;
  if (loan.status !== 'ACTIVE') return null;
  const sent = (answer: LoanAnswer) => changedBy(loan.version, answer.loan.version);
  return base.provide(
    <section aria-labelledby="darlehen-aktionen" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="darlehen-aktionen" className="text-section font-semibold">
        Darlehen ändern
      </h2>
      {panel === undefined && (
        <div className="flex flex-wrap gap-4">
          <button type="button" className={secondaryButtonClass} onClick={() => setPanel('amend')}>
            Korrigieren
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              props.onNeedSuccessors();
              setPanel('close');
            }}
          >
            Darlehen abschließen
          </button>
        </div>
      )}
      {panel === 'amend' && (
        <AmendPanel
          loan={loan}
          names={props.names}
          hrefs={props.hrefs}
          send={(body) => props.commands.amend(body, ifMatch).then(sent)}
          onSettled={props.onSettled}
          onClose={() => setPanel(undefined)}
        />
      )}
      {panel === 'close' && (
        <ClosePanel
          loan={loan}
          names={props.names}
          successors={props.successors}
          createHref={props.createHref}
          hrefs={props.hrefs}
          send={(body) => props.commands.close(body, ifMatch).then(sent)}
          onSettled={props.onSettled}
          onClose={() => setPanel(undefined)}
        />
      )}
      {panel === undefined && (
        <VoidAction
          refusalText={financingRefusalText}
          id="darlehen-ungueltig"
          title="Darlehen ungültig setzen?"
          warning={<p>Ein ungültiges Darlehen zählt nirgends mehr. Es lässt sich nicht zurücknehmen.</p>}
          send={(reason) => props.commands.void({ reason }, ifMatch).then(sent)}
          onSettled={props.onSettled}
          hrefs={props.hrefs}
        />
      )}
    </section>,
  );
}

/* ------------------------------------------------------------------ Korrigieren */

type AmendControl = 'lender' | 'borrowers' | 'maturityDate' | 'contractNumber' | 'references' | 'notes';

const AMEND_IDS: Readonly<Record<AmendControl, string>> = {
  lender: 'korrektur-kreditgeber',
  borrowers: 'korrektur-nehmer',
  maturityDate: 'korrektur-laufzeitende',
  contractNumber: 'korrektur-vertragsnummer',
  references: 'korrektur-quellen',
  notes: 'korrektur-notizen',
};

const AMEND_SERVER: Readonly<Record<string, AmendControl>> = {
  lenderPartyId: 'lender',
  borrowerPartyIds: 'borrowers',
  'borrowerPartyIds.*': 'borrowers',
  maturityDate: 'maturityDate',
  contractNumber: 'contractNumber',
  sourceReferences: 'references',
  'sourceReferences.*': 'references',
  notes: 'notes',
};

const AMEND_PROBLEM: Readonly<Record<AmendProblem, AmendControl>> = {
  LENDER_MISSING: 'lender',
  BORROWER_MISSING: 'borrowers',
  TOO_MANY_BORROWERS: 'borrowers',
  LENDER_IS_BORROWER: 'borrowers',
  MATURITY_DATE_INVALID: 'maturityDate',
  CONTRACT_NUMBER_TOO_LONG: 'contractNumber',
  TOO_MANY_REFERENCES: 'references',
  REFERENCE_TOO_LONG: 'references',
  NOTES_TOO_LONG: 'notes',
};

const FIELD_LABELS: Readonly<Record<AmendField, string>> = {
  lenderPartyId: 'Kreditgeber',
  borrowerPartyIds: 'Darlehensnehmer',
  maturityDate: 'Laufzeitende',
  contractNumber: 'Vertragsnummer',
  sourceReferences: 'Quellen',
  notes: 'Notizen',
};

function AmendPanel(props: {
  readonly loan: LoanDto;
  readonly names: FinancingNames;
  readonly hrefs: RefusalHrefs;
  readonly send: (body: AmendLoanInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const { loan } = props;
  const [form, setForm] = useState<AmendForm>(() => amendFormOf(loan));
  const [tried, setTried] = useState(false);
  const [nothing, setNothing] = useState(false);
  const step = useConfirmStep<'amend'>();
  const command = useF4Command<'amend'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkAmend(loan, form);
  const set = <K extends keyof AmendForm>(key: K, value: AmendForm[K]) => {
    setNothing(false);
    setForm((current) => ({ ...current, [key]: value }));
  };
  const error = command.stage.kind === 'refused' ? command.stage.error : undefined;
  const server = boundFieldErrors(error, AMEND_SERVER);
  // §41.1 edge case 4: an inactive Party is named at its field.
  const inactive = error instanceof ApiError && error.status === 422 && error.code === 'PARTY_INACTIVE' ? error.details?.['partyId'] : undefined;
  const inactiveAt: AmendControl | undefined = typeof inactive !== 'string' ? undefined : same(inactive, form.lenderPartyId) ? 'lender' : 'borrowers';
  const problems = (control: AmendControl) => [
    ...(tried && !checked.ok ? checked.problems.filter((p) => AMEND_PROBLEM[p] === control).map((p) => LOAN_PROBLEM_TEXTS[p]) : []),
    ...(inactiveAt === control ? ['Diese Person ist deaktiviert und bekommt keine neue Rolle. Bitte eine aktive Person wählen.'] : []),
    ...(server.get(control) ?? []).filter((e) => Object.hasOwn(F4_FIELD_TEXTS, e.code)).map((e) => F4_FIELD_TEXTS[e.code] ?? e.code),
  ];
  const parties = partiesOf(props.names);
  // The Loan's own Parties stay choosable even when deactivated since; a new choice is among the active ones (§41.1).
  const choosable = parties.filter(
    (p) => p.status === 'ACTIVE' || same(p.partyId, loan.lenderPartyId) || loan.borrowerPartyIds.some((id) => same(id, p.partyId)),
  );
  const nameOf = (id: string) => partyName(props.names, id) ?? id;
  const text = (control: Exclude<AmendControl, 'lender' | 'borrowers'>, label: string, key: 'maturityDate' | 'contractNumber', type = 'text') => (
    <FormField
      id={AMEND_IDS[control]}
      label={label}
      problems={problems(control)}
      server={server.get(control)}
      render={(aria) => (
        <input
          id={AMEND_IDS[control]}
          type={type}
          autoComplete="off"
          className={inputClass}
          value={form[key]}
          onChange={(e) => set(key, e.target.value)}
          {...aria}
        />
      )}
    />
  );
  const area = (control: 'references' | 'notes', label: string, key: 'sourceReferences' | 'notes', hint?: string) => (
    <FormField
      id={AMEND_IDS[control]}
      label={label}
      {...(hint === undefined ? {} : { hint })}
      problems={problems(control)}
      server={server.get(control)}
      render={(aria) => (
        <textarea id={AMEND_IDS[control]} className={inputClass} rows={3} value={form[key]} onChange={(e) => set(key, e.target.value)} {...aria} />
      )}
    />
  );
  const before = (field: AmendField): string => {
    if (field === 'lenderPartyId') return nameOf(loan.lenderPartyId);
    if (field === 'borrowerPartyIds') return loan.borrowerPartyIds.map(nameOf).join(', ');
    if (field === 'maturityDate') return day(loan.maturityDate);
    if (field === 'sourceReferences') return loan.sourceReferences.length === 0 ? 'keine' : loan.sourceReferences.join('; ');
    return loan[field] ?? 'keine Angabe';
  };
  const after = (field: AmendField): string => {
    if (field === 'lenderPartyId') return nameOf(form.lenderPartyId);
    if (field === 'borrowerPartyIds') return form.borrowerPartyIds.map(nameOf).join(', ');
    if (field === 'maturityDate') return day(form.maturityDate.trim());
    if (field === 'sourceReferences') return lines(form.sourceReferences).join('; ') || 'keine';
    return form[field].trim() === '' ? 'keine Angabe' : form[field].trim();
  };
  return (
    <form
      noValidate
      aria-labelledby="korrektur-titel"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!checked.ok) return;
        if (checked.changed.length === 0) setNothing(true);
        else step.ask('amend');
      }}
    >
      <h3 id="korrektur-titel" className="font-semibold">
        Korrigieren
      </h3>
      <CommandAnswer refusalText={financingRefusalText} stage={command.stage} what="Nicht korrigiert" hrefs={props.hrefs} onReload={props.onSettled} />
      {nothing && (
        <div role="status">
          <Notice tone="info">Nichts geändert.</Notice>
        </div>
      )}
      <fieldset disabled={command.sending} className="flex min-w-0 flex-col gap-4">
        <FormField
          id={AMEND_IDS.lender}
          label="Kreditgeber"
          problems={problems('lender')}
          server={server.get('lender')}
          render={(aria) => (
            <select id={AMEND_IDS.lender} className={inputClass} value={form.lenderPartyId} onChange={(e) => set('lenderPartyId', e.target.value)} {...aria}>
              <option value="">Bitte wählen</option>
              {choosable.map((party) => (
                <option key={party.partyId} value={party.partyId}>
                  {party.displayName}
                </option>
              ))}
            </select>
          )}
        />
        <fieldset
          id={AMEND_IDS.borrowers}
          className="flex min-w-0 flex-col gap-1"
          aria-describedby={problems('borrowers').length === 0 ? undefined : `${AMEND_IDS.borrowers}-fehler`}
        >
          <legend className="font-semibold">Darlehensnehmer</legend>
          <ul aria-label="Personen als Darlehensnehmer" className="flex flex-col gap-1">
            {choosable.map((party) => (
              <li key={party.partyId}>
                <label className="flex min-h-touch items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.borrowerPartyIds.some((id) => same(id, party.partyId))}
                    onChange={(e) =>
                      set(
                        'borrowerPartyIds',
                        e.target.checked ? [...form.borrowerPartyIds, party.partyId] : form.borrowerPartyIds.filter((id) => !same(id, party.partyId)),
                      )
                    }
                  />
                  <span className="min-w-0 break-words">{party.displayName}</span>
                </label>
              </li>
            ))}
          </ul>
          {problems('borrowers').length > 0 && (
            <p id={`${AMEND_IDS.borrowers}-fehler`} className="text-label text-danger-text">
              {problems('borrowers').join(' ')}
            </p>
          )}
        </fieldset>
        {text('maturityDate', 'Laufzeitende (optional)', 'maturityDate', 'date')}
        {text('contractNumber', 'Vertragsnummer (optional)', 'contractNumber')}
        {area('references', 'Quellen (optional)', 'sourceReferences', 'Eine Quelle je Zeile, höchstens 10.')}
        {area('notes', 'Notizen (optional)', 'notes')}
      </fieldset>
      <div>
        <p className="font-semibold">Nicht änderbar</p>
        <ul className="flex flex-col gap-1">
          <li>{`Ursprungsbetrag: ${formatMoney(loan.principalOriginal) ?? loan.principalOriginal.amount}`}</li>
          <li>{`Vertragsdatum: ${day(loan.startDate)} · Auszahlung: ${day(loan.disbursementDate)}`}</li>
          <li>{`Finanzierter Erwerb: ${loan.acquisitionId === null ? 'keiner' : 'wie oben'}`}</li>
        </ul>
        <p className="text-muted">Nicht änderbar: Darlehen ungültig setzen und neu erfassen.</p>
      </div>
      {step.asking === 'amend' && checked.ok ? (
        <ConfirmStep
          id="korrektur-frage"
          title="Darlehen jetzt korrigieren?"
          confirmLabel="Ja, korrigieren"
          sendingLabel="Wird korrigiert …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('amend', () => props.send(checked.body))}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            {checked.changed.map((field) => (
              <li key={field}>{`${FIELD_LABELS[field]}: ${before(field)} → ${after(field)}`}</li>
            ))}
          </ul>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('amend')} type="submit" className={buttonClass} disabled={command.sending}>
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

/* ------------------------------------------------------------------ Darlehen abschließen */

const CLOSE_TEXTS: Readonly<Record<CloseProblem, string>> = {
  CLOSING_DATE_MISSING: 'Bitte den Abschlusstag angeben.',
  REASON_MISSING: 'Bitte den Grund wählen.',
  SUCCESSOR_MISSING: 'Bitte das Nachfolgedarlehen wählen.',
  NOTE_MISSING: 'Bei „Sonstiges“ ist die Bemerkung Pflicht.',
  NOTE_TOO_LONG: 'Höchstens 500 Zeichen.',
};

const REASON_OPTIONS = [
  ['REPAID', 'Zurückgezahlt'],
  ['REFINANCED', 'Umgeschuldet'],
  ['OTHER', 'Sonstiges'],
] as const;

const CLOSE_SERVER: Readonly<Record<string, 'date' | 'successor' | 'note'>> = {
  closingDate: 'date',
  refinancedByLoanId: 'successor',
  closingNote: 'note',
};

function ClosePanel(props: {
  readonly loan: LoanDto;
  readonly names: FinancingNames;
  readonly successors: Loadable<readonly LoanDto[]> | undefined;
  readonly createHref: string;
  readonly hrefs: RefusalHrefs;
  readonly send: (body: CloseLoanInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const [form, setForm] = useState<CloseForm>(EMPTY_CLOSE_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'close'>();
  const command = useF4Command<'close'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkClose(form);
  const set = <K extends keyof CloseForm>(key: K, value: CloseForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const server = boundFieldErrors(command.stage.kind === 'refused' ? command.stage.error : undefined, CLOSE_SERVER);
  const problems = (codes: readonly CloseProblem[]) =>
    tried && !checked.ok ? checked.problems.filter((p) => codes.includes(p)).map((p) => CLOSE_TEXTS[p]) : [];
  const fieldTexts = (control: 'date' | 'successor' | 'note') =>
    (server.get(control) ?? []).filter((e) => Object.hasOwn(F4_FIELD_TEXTS, e.code)).map((e) => F4_FIELD_TEXTS[e.code] ?? e.code);
  // Rule 3: the successor is one of the Realm's other ACTIVE Loans, never this one.
  const others = props.successors?.status === 'success' ? props.successors.data.filter((l) => l.status === 'ACTIVE' && !same(l.loanId, props.loan.loanId)) : [];
  const successorName = (loanId: string) => {
    const found = others.find((l) => same(l.loanId, loanId));
    const lender = found === undefined ? undefined : partyName(props.names, found.lenderPartyId);
    return lender === undefined ? `Darlehen ${loanId.slice(0, 8)}` : `Darlehen bei ${lender} vom ${day(found?.startDate)}`;
  };
  return (
    <form
      noValidate
      aria-labelledby="abschluss-titel"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (checked.ok) step.ask('close');
      }}
    >
      <h3 id="abschluss-titel" className="font-semibold">
        Darlehen abschließen
      </h3>
      <CommandAnswer refusalText={financingRefusalText} stage={command.stage} what="Nicht abgeschlossen" hrefs={props.hrefs} onReload={props.onSettled} />
      <fieldset disabled={command.sending} className="flex min-w-0 flex-col gap-4">
        <FormField
          id="abschluss-tag"
          label="Abschlusstag"
          problems={[...problems(['CLOSING_DATE_MISSING']), ...fieldTexts('date')]}
          server={server.get('date')}
          render={(aria) => (
            <input
              id="abschluss-tag"
              type="date"
              className={inputClass}
              value={form.closingDate}
              onChange={(e) => set('closingDate', e.target.value)}
              {...aria}
            />
          )}
        />
        <fieldset className="flex min-w-0 flex-col gap-1">
          <legend className="font-semibold">Grund</legend>
          {REASON_OPTIONS.map(([value, label]) => (
            <label key={value} className="flex min-h-touch items-center gap-2">
              <input type="radio" name="abschluss-grund" value={value} checked={form.reason === value} onChange={() => set('reason', value)} />
              {label}
            </label>
          ))}
          {problems(['REASON_MISSING']).length > 0 && <p className="text-label text-danger-text">{problems(['REASON_MISSING']).join(' ')}</p>}
        </fieldset>
        {form.reason === 'REFINANCED' &&
          (props.successors === undefined || props.successors.status === 'pending' ? (
            <p className="text-muted">Laufende Darlehen werden geladen …</p>
          ) : props.successors.status === 'error' ? (
            <p className="text-danger-text">Die laufenden Darlehen konnten nicht gelesen werden. Bitte die Seite neu laden.</p>
          ) : others.length === 0 ? (
            <Notice tone="info">
              <p>Zuerst das neue Darlehen anlegen.</p>
              <Link href={props.createHref}>Darlehen anlegen</Link>
            </Notice>
          ) : (
            <FormField
              id="abschluss-nachfolger"
              label="Nachfolgedarlehen"
              problems={[...problems(['SUCCESSOR_MISSING']), ...fieldTexts('successor')]}
              server={server.get('successor')}
              render={(aria) => (
                <select
                  id="abschluss-nachfolger"
                  className={inputClass}
                  value={form.refinancedByLoanId}
                  onChange={(e) => set('refinancedByLoanId', e.target.value)}
                  {...aria}
                >
                  <option value="">Bitte wählen</option>
                  {others.map((l) => (
                    <option key={l.loanId} value={l.loanId}>
                      {successorName(l.loanId)}
                    </option>
                  ))}
                </select>
              )}
            />
          ))}
        <FormField
          id="abschluss-bemerkung"
          label={form.reason === 'OTHER' ? 'Bemerkung' : 'Bemerkung (optional)'}
          problems={problems(['NOTE_MISSING', 'NOTE_TOO_LONG'])}
          server={server.get('note')}
          render={(aria) => (
            <textarea
              id="abschluss-bemerkung"
              className={inputClass}
              rows={2}
              value={form.closingNote}
              onChange={(e) => set('closingNote', e.target.value)}
              {...aria}
            />
          )}
        />
      </fieldset>
      <p className="text-muted">Nach dem Abschluss nimmt das Darlehen keine Konditionen und Zuordnungen mehr an; die Restschuld ist ab dem Folgetag 0,00 €.</p>
      {step.asking === 'close' && checked.ok ? (
        <ConfirmStep
          id="abschluss-frage"
          title="Darlehen jetzt abschließen?"
          confirmLabel="Ja, abschließen"
          sendingLabel="Wird abgeschlossen …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('close', () => props.send(checked.body))}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Abschlusstag: ${day(checked.body.closingDate)}`}</li>
            <li>{`Grund: ${closingReasonText(checked.body.reason)}`}</li>
            {checked.body.refinancedByLoanId != null && <li>{`Nachfolgedarlehen: ${successorName(checked.body.refinancedByLoanId)}`}</li>}
            {checked.body.closingNote != null && <li>{`Bemerkung: „${checked.body.closingNote}“`}</li>}
          </ul>
          <p className="mt-2">Nach dem Abschluss nimmt das Darlehen keine Konditionen und Zuordnungen mehr an; die Restschuld ist ab dem Folgetag 0,00 €.</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('close')} type="submit" className={buttonClass} disabled={command.sending}>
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
