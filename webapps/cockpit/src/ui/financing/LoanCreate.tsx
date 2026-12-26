import { useEffect, useRef, useState, type FormEvent } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { CreateLoanInputDto, LoanDto } from '../../api/loans';
import type { CreatePartyInputDto, PartyDto } from '../../api/parties';
import { checkLoan, EMPTY_LOAN_FORM, type LoanForm, type LoanProblem } from '../../financing/loan-draft';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { describeFieldError } from '../error-text';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { buttonClass, LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { LOAN_PROBLEM_TEXTS, financingRefusalText } from './financing-labels';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { acquisitionsOf, acquisitionText, partiesOf, partyName, pickerNote, type FinancingNames } from './names';
import { PartyCreatePanel, type PartyRole } from './PartyCreate';

type Control =
  'lender' | 'borrowers' | 'principal' | 'startDate' | 'disbursementDate' | 'maturityDate' | 'contractNumber' | 'acquisition' | 'references' | 'notes';

const IDS: Readonly<Record<Control, string>> = {
  lender: 'darlehen-kreditgeber',
  borrowers: 'darlehen-nehmer',
  principal: 'darlehen-betrag',
  startDate: 'darlehen-vertragsdatum',
  disbursementDate: 'darlehen-auszahlung',
  maturityDate: 'darlehen-faelligkeit',
  contractNumber: 'darlehen-vertragsnummer',
  acquisition: 'darlehen-erwerb',
  references: 'darlehen-nachweise',
  notes: 'darlehen-notizen',
};

/** The names of `details.fields` (§41.1, dotted with an index, §58X) and the control each is bound to. */
const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  lenderPartyId: 'lender',
  borrowerPartyIds: 'borrowers',
  'borrowerPartyIds.*': 'borrowers',
  principalOriginal: 'principal',
  'principalOriginal.amount': 'principal',
  'principalOriginal.currency': 'principal',
  startDate: 'startDate',
  disbursementDate: 'disbursementDate',
  maturityDate: 'maturityDate',
  contractNumber: 'contractNumber',
  acquisitionId: 'acquisition',
  sourceReferences: 'references',
  'sourceReferences.*': 'references',
  notes: 'notes',
};

const PROBLEM_CONTROL: Readonly<Record<LoanProblem, Control>> = {
  LENDER_MISSING: 'lender',
  BORROWER_MISSING: 'borrowers',
  TOO_MANY_BORROWERS: 'borrowers',
  LENDER_IS_BORROWER: 'borrowers',
  PRINCIPAL_MISSING: 'principal',
  PRINCIPAL_INVALID: 'principal',
  PRINCIPAL_NOT_POSITIVE: 'principal',
  START_DATE_MISSING: 'startDate',
  DISBURSEMENT_DATE_INVALID: 'disbursementDate',
  MATURITY_DATE_INVALID: 'maturityDate',
  CONTRACT_NUMBER_TOO_LONG: 'contractNumber',
  TOO_MANY_REFERENCES: 'references',
  REFERENCE_TOO_LONG: 'references',
  NOTES_TOO_LONG: 'notes',
};

const dateText = (value: string | null | undefined) => (value === null || value === undefined ? 'nicht angegeben' : (formatBusinessDate(value) ?? value));

const sameId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The picker a new Party is chosen in, and what it says after „Person anlegen“. */
interface PartyChoice {
  readonly role: PartyRole;
  readonly partyId: string;
  readonly note: string;
}

const choiceNote = (party: PartyDto, role: PartyRole) => `Person „${party.displayName}“ angelegt und als ${role} gewählt.`;

/**
 * „Darlehen anlegen“ (Issue #409, step F1; api-design.md §41.1): lender and borrowers from the Realm's active Parties,
 * the Acquisition optional. „Person anlegen“ next to each picker, and in the notice of a Realm without an active Party,
 * creates a Party in place (PartyCreate.tsx) and chooses it in that picker; the Parties are read again, and until the
 * new one is on the list (or when it is not on its first page) it is offered from the answer of `POST /parties`.
 * „Angaben prüfen“ checks what the form can know and opens the confirmation step, which names what will be stored and that principal, contract date, disbursement and Acquisition stay fixed; only „Darlehen jetzt
 * anlegen“ sends `POST /loans` with the `Idempotency-Key` of the intent. The answer offers the Loan and its terms.
 */
export function LoanCreatePage(props: {
  readonly names: FinancingNames;
  readonly create: (body: CreateLoanInputDto, key: string) => Promise<LoanDto>;
  readonly onCreated: () => void;
  /** `POST /parties` (§19.1) for „Person anlegen“. */
  readonly createParty: (body: CreatePartyInputDto, key: string) => Promise<PartyDto>;
  /** Reads the Parties again after „Person anlegen“. */
  readonly onPartyCreated: () => void;
  /** Reads the Parties again after a failed read. */
  readonly onRetryNames: () => void;
  readonly listHref: string;
  readonly loanHref: (loanId: string, tab?: 'konditionen') => string;
  readonly newKey?: () => string;
}) {
  const [created, setCreated] = useState<LoanDto | undefined>(undefined);
  /** The Parties created on this page, by the answers of `POST /parties`. */
  const [added, setAdded] = useState<readonly PartyDto[]>([]);
  /** The Party created from the notice, chosen in the picker of its button once the form appears. */
  const [first, setFirst] = useState<PartyChoice | undefined>(undefined);
  /** The notice's „Person anlegen“ open for a picker, or the one cancelled last (its button gets the focus back). */
  const [notice, setNotice] = useState<{ readonly role: PartyRole; readonly open: boolean } | undefined>(undefined);
  const noticeButtons = useRef(new Map<PartyRole, HTMLButtonElement>());
  useEffect(() => {
    if (notice !== undefined && !notice.open) noticeButtons.current.get(notice.role)?.focus();
  }, [notice]);
  const { parties } = props.names;
  const newKey = props.newKey ?? newIdempotencyKey;
  const listed = partiesOf(props.names);
  // The list wins once it holds the new Party (its status included); until then the answer of `POST /parties` names it.
  const active = [...listed, ...added.filter((party) => !listed.some((p) => sameId(p.partyId, party.partyId)))].filter((party) => party.status === 'ACTIVE');
  const nameOf = (partyId: string) => active.find((party) => sameId(party.partyId, partyId))?.displayName ?? partyName(props.names, partyId);
  const partyCreated = (party: PartyDto) => {
    setAdded((current) => [...current, party]);
    props.onPartyCreated();
  };
  return (
    <>
      <PageTitle title="Darlehen anlegen" />
      <section aria-labelledby="darlehen-neu" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="darlehen-neu" className="text-section font-semibold">
          Neues Darlehen
        </h2>
        {created !== undefined ? (
          <Created loan={created} nameOf={nameOf} loanHref={props.loanHref} onNext={() => setCreated(undefined)} />
        ) : parties.status === 'pending' ? (
          <LoadingState label="Personen werden geladen …" />
        ) : parties.status === 'error' ? (
          <ReadProblem error={parties.error} onRetry={props.onRetryNames} />
        ) : active.length === 0 ? (
          <>
            <Notice tone="info">
              <p>
                Dieser Bestand hat noch keine aktive Person. Kreditgeber und Darlehensnehmer sind Personen oder Organisationen; legen Sie die erste hier an.
                Weitere Personen lassen sich danach im Formular anlegen.
              </p>
            </Notice>
            {notice?.open === true ? (
              <PartyCreatePanel
                id="person-erste"
                role={notice.role}
                create={props.createParty}
                newKey={newKey}
                onCancel={() => setNotice({ role: notice.role, open: false })}
                onCreated={(party) => {
                  setFirst({ role: notice.role, partyId: party.partyId, note: choiceNote(party, notice.role) });
                  partyCreated(party);
                }}
              />
            ) : (
              <div className="flex flex-wrap gap-4">
                {(['Kreditgeber', 'Darlehensnehmer'] as const).map((role) => (
                  <button
                    key={role}
                    ref={(element) => {
                      if (element === null) noticeButtons.current.delete(role);
                      else noticeButtons.current.set(role, element);
                    }}
                    type="button"
                    className={secondaryButtonClass}
                    onClick={() => setNotice({ role, open: true })}
                  >
                    {`Person anlegen (${role})`}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <LoanFormView
            names={props.names}
            active={active}
            nameOf={nameOf}
            first={first}
            create={props.create}
            createParty={props.createParty}
            onPartyCreated={partyCreated}
            newKey={newKey}
            onCreated={(loan) => {
              setCreated(loan);
              props.onCreated();
            }}
          />
        )}
        <div>
          <Link href={props.listHref}>Zur Darlehensliste</Link>
        </div>
      </section>
    </>
  );
}

function Created(props: {
  readonly loan: LoanDto;
  readonly nameOf: (partyId: string) => string | undefined;
  readonly loanHref: (loanId: string, tab?: 'konditionen') => string;
  readonly onNext: () => void;
}) {
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => answer.current?.focus(), []);
  const lender = props.nameOf(props.loan.lenderPartyId) ?? props.loan.lenderPartyId;
  const amount = formatMoney(props.loan.principalOriginal) ?? props.loan.principalOriginal.amount;
  return (
    <div ref={answer} tabIndex={-1} role="status" className="flex flex-col gap-3">
      <Notice tone="success">
        <p>{`Darlehen bei ${lender} über ${amount} angelegt (Vertragsdatum ${dateText(props.loan.startDate)}).`}</p>
        <p className="mt-2 flex flex-wrap gap-4">
          <Link href={props.loanHref(props.loan.loanId)}>Darlehen öffnen</Link>
          <Link href={props.loanHref(props.loan.loanId, 'konditionen')}>Konditionen erfassen</Link>
        </p>
      </Notice>
      <div>
        <button type="button" className={secondaryButtonClass} onClick={props.onNext}>
          Weiteres Darlehen anlegen
        </button>
      </div>
    </div>
  );
}

function LoanFormView(props: {
  readonly names: FinancingNames;
  /** The active Parties to choose from: the list's, and those created on this page. */
  readonly active: readonly PartyDto[];
  readonly nameOf: (partyId: string) => string | undefined;
  /** The Party created from the notice before the form appeared: chosen as lender or ticked as borrower. */
  readonly first: PartyChoice | undefined;
  readonly create: (body: CreateLoanInputDto, key: string) => Promise<LoanDto>;
  readonly createParty: (body: CreatePartyInputDto, key: string) => Promise<PartyDto>;
  readonly onPartyCreated: (party: PartyDto) => void;
  readonly newKey: () => string;
  readonly onCreated: (loan: LoanDto) => void;
}) {
  const [form, setForm] = useState<LoanForm>(() =>
    props.first === undefined
      ? EMPTY_LOAN_FORM
      : props.first.role === 'Kreditgeber'
        ? { ...EMPTY_LOAN_FORM, lenderPartyId: props.first.partyId }
        : { ...EMPTY_LOAN_FORM, borrowerPartyIds: [props.first.partyId] },
  );
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({ run: props.create, newKey: props.newKey, onDone: props.onCreated, onRefused: step.close });
  const { active, nameOf } = props;
  /** Which picker „Person anlegen“ is open for; one at a time. */
  const [opening, setOpening] = useState<PartyRole | undefined>(undefined);
  const [choice, setChoice] = useState<PartyChoice | undefined>(props.first);
  const openers = useRef(new Map<PartyRole, HTMLButtonElement>());
  const back = useRef<PartyRole | undefined>(undefined);
  // After „Person anlegen“ the focus goes to the picker the Party was chosen in; after „Abbrechen“ back to its button.
  useEffect(() => {
    if (choice !== undefined) {
      const target = choice.role === 'Kreditgeber' ? document.getElementById(IDS.lender) : document.getElementById(`${IDS.borrowers}-${choice.partyId}`);
      target?.focus();
    }
  }, [choice]);
  useEffect(() => {
    if (opening !== undefined || back.current === undefined) return;
    openers.current.get(back.current)?.focus();
    back.current = undefined;
  }, [opening]);
  const checked = checkLoan(form);
  const server = boundFieldErrors(command.refusal?.error, SERVER_FIELDS);
  const problems = (control: Control) =>
    tried && !checked.ok ? checked.problems.filter((p) => PROBLEM_CONTROL[p] === control).map((p) => LOAN_PROBLEM_TEXTS[p]) : [];
  const set = <K extends keyof LoanForm>(key: K, value: LoanForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    command.changed();
  };
  const partyCreated = (role: PartyRole) => (party: PartyDto) => {
    props.onPartyCreated(party);
    if (role === 'Kreditgeber') set('lenderPartyId', party.partyId);
    else set('borrowerPartyIds', [...active.filter((p) => form.borrowerPartyIds.includes(p.partyId)).map((p) => p.partyId), party.partyId]);
    setOpening(undefined);
    setChoice({ role, partyId: party.partyId, note: choiceNote(party, role) });
  };
  const opener = (role: PartyRole) =>
    opening === undefined && (
      <div>
        <button
          ref={(element) => {
            if (element === null) openers.current.delete(role);
            else openers.current.set(role, element);
          }}
          type="button"
          className={secondaryButtonClass}
          aria-label={`Person anlegen (${role})`}
          onClick={() => {
            setChoice(undefined);
            setOpening(role);
          }}
        >
          Person anlegen
        </button>
      </div>
    );
  const panel = (role: PartyRole, id: string) =>
    opening === role && (
      <PartyCreatePanel
        id={id}
        role={role}
        create={props.createParty}
        newKey={props.newKey}
        onCreated={partyCreated(role)}
        onCancel={() => {
          back.current = role;
          setOpening(undefined);
        }}
      />
    );
  const chosenNote = (role: PartyRole) =>
    choice?.role === role && (
      <p role="status" className="text-label text-success-text">
        {choice.note}
      </p>
    );
  const toggleBorrower = (party: PartyDto, on: boolean) => {
    const chosen = new Set(form.borrowerPartyIds);
    if (on) chosen.add(party.partyId);
    else chosen.delete(party.partyId);
    // The order of the list (§41.1 keeps the order given).
    set(
      'borrowerPartyIds',
      active.filter((p) => chosen.has(p.partyId)).map((p) => p.partyId),
    );
  };
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('create');
  };
  const locked = step.asking !== undefined || command.sending;
  const text = (control: Control, label: string, value: string, key: keyof LoanForm, hint?: string, type = 'text') => (
    <FormField
      id={IDS[control]}
      label={label}
      {...(hint === undefined ? {} : { hint })}
      problems={problems(control)}
      server={server.get(control)}
      render={(aria) => (
        <input id={IDS[control]} type={type} autoComplete="off" className={inputClass} value={value} onChange={(e) => set(key, e.target.value)} {...aria} />
      )}
    />
  );
  const area = (control: Control, label: string, value: string, key: 'sourceReferences' | 'notes', hint: string) => (
    <FormField
      id={IDS[control]}
      label={label}
      hint={hint}
      problems={problems(control)}
      server={server.get(control)}
      render={(aria) => <textarea id={IDS[control]} rows={3} className={inputClass} value={value} onChange={(e) => set(key, e.target.value)} {...aria} />}
    />
  );
  const borrowerProblems = [
    ...problems('borrowers'),
    ...(server.get('borrowers') ?? []).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}.`),
  ];
  const body = checked.ok ? checked.body : undefined;

  return (
    <form aria-label="Darlehen anlegen" noValidate onSubmit={ask} className="flex flex-col gap-4">
      {command.refusal !== undefined && (
        <CommandRefusal
          refusalText={financingRefusalText}
          refusal={command.refusal}
          what="Kein Darlehen angelegt"
          retryText="Ob das Darlehen angelegt wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; das Darlehen entsteht nie doppelt."
          sending={command.sending}
          onRetry={command.retry}
        />
      )}
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4">
        <FormField
          id={IDS.lender}
          label="Kreditgeber"
          hint={pickerNote(props.names.parties, 'Personen') ?? 'Eine aktive Person oder Organisation des Bestands, etwa die Bank.'}
          problems={problems('lender')}
          server={server.get('lender')}
          render={(aria) => (
            <select id={IDS.lender} className={inputClass} value={form.lenderPartyId} onChange={(e) => set('lenderPartyId', e.target.value)} {...aria}>
              <option value="">Bitte wählen</option>
              {active.map((party) => (
                <option key={party.partyId} value={party.partyId}>
                  {party.displayName}
                </option>
              ))}
            </select>
          )}
        />
        {chosenNote('Kreditgeber')}
        {opener('Kreditgeber')}
        {panel('Kreditgeber', 'person-kreditgeber')}
        <fieldset
          id={IDS.borrowers}
          aria-describedby={borrowerProblems.length === 0 ? undefined : `${IDS.borrowers}-fehler`}
          className="flex min-w-0 flex-col gap-1"
        >
          <legend className="font-semibold">Darlehensnehmer</legend>
          <ul aria-label="Personen als Darlehensnehmer" className="flex flex-col gap-1">
            {active.map((party) => (
              <li key={party.partyId}>
                <label className="flex min-h-touch items-center gap-2">
                  <input
                    id={`${IDS.borrowers}-${party.partyId}`}
                    type="checkbox"
                    checked={form.borrowerPartyIds.includes(party.partyId)}
                    onChange={(e) => toggleBorrower(party, e.target.checked)}
                  />
                  <span className="min-w-0 break-words">{party.displayName}</span>
                </label>
              </li>
            ))}
          </ul>
          {borrowerProblems.length > 0 && (
            <p id={`${IDS.borrowers}-fehler`} className="text-label text-danger-text">
              {borrowerProblems.join(' ')}
            </p>
          )}
          {chosenNote('Darlehensnehmer')}
          {opener('Darlehensnehmer')}
        </fieldset>
        {panel('Darlehensnehmer', 'person-darlehensnehmer')}
        {text('principal', 'Ursprungsbetrag in Euro', form.principal, 'principal', 'Der Betrag laut Vertrag, z. B. 250.000,00.')}
        {text('startDate', 'Vertragsdatum', form.startDate, 'startDate', undefined, 'date')}
        {text(
          'disbursementDate',
          'Auszahlung (optional)',
          form.disbursementDate,
          'disbursementDate',
          'Ab der Auszahlung wird der ganze Betrag geschuldet; ohne Datum ab dem Vertragsdatum.',
          'date',
        )}
        {text('maturityDate', 'Fälligkeit (optional)', form.maturityDate, 'maturityDate', undefined, 'date')}
        {text('contractNumber', 'Vertragsnummer (optional)', form.contractNumber, 'contractNumber')}
        <FormField
          id={IDS.acquisition}
          label="Finanzierter Erwerb (optional)"
          {...(pickerNote(props.names.acquisitions, 'Erwerbe') === undefined ? {} : { hint: pickerNote(props.names.acquisitions, 'Erwerbe') ?? '' })}
          problems={[]}
          server={server.get('acquisition')}
          render={(aria) => (
            <select id={IDS.acquisition} className={inputClass} value={form.acquisitionId} onChange={(e) => set('acquisitionId', e.target.value)} {...aria}>
              <option value="">Kein Erwerb</option>
              {acquisitionsOf(props.names).map((acquisition) => (
                <option key={acquisition.acquisitionId} value={acquisition.acquisitionId}>
                  {acquisitionText(acquisition)}
                </option>
              ))}
            </select>
          )}
        />
        {area(
          'references',
          'Nachweise (optional)',
          form.sourceReferences,
          'sourceReferences',
          'Eine Zeile je Nachweis, etwa „Darlehensvertrag vom …“. Dokumente nennen, keine Personen.',
        )}
        {area('notes', 'Notizen (optional)', form.notes, 'notes', 'Höchstens 2000 Zeichen.')}
      </fieldset>
      <Notice tone="info">
        <p>
          Ursprungsbetrag, Vertragsdatum, Auszahlung und Erwerb lassen sich später nicht ändern. Ein falsch erfasstes Darlehen wird ungültig gesetzt und neu
          erfasst.
        </p>
      </Notice>
      {step.asking === 'create' && body !== undefined ? (
        <ConfirmStep
          id="darlehen-frage"
          title="Darlehen jetzt anlegen?"
          confirmLabel="Darlehen jetzt anlegen"
          sendingLabel="Darlehen wird angelegt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            <li>{`Kreditgeber: ${nameOf(body.lenderPartyId) ?? body.lenderPartyId}`}</li>
            <li>{`Darlehensnehmer: ${body.borrowerPartyIds.map((id) => nameOf(id) ?? id).join(', ')}`}</li>
            <li>{`Ursprungsbetrag: ${formatMoney(body.principalOriginal) ?? body.principalOriginal.amount}`}</li>
            <li>{`Vertragsdatum: ${dateText(body.startDate)} · Auszahlung: ${dateText(body.disbursementDate)} · Fälligkeit: ${dateText(body.maturityDate)}`}</li>
          </ul>
          <p className="mt-2">Das Darlehen wird als „Aktiv“ angelegt. Ursprungsbetrag, Vertragsdatum, Auszahlung und Erwerb sind danach fest.</p>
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
