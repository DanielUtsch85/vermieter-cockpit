import type { ReactNode } from 'react';
import type { FieldError } from '../../api/errors';
import { negateDecimal } from '../../format/money';
import {
  ASSESSMENT_CATEGORY,
  controlId,
  HAUSGELD_CATEGORIES,
  referenceKinds,
  unitOf,
  withReferenceKind,
  type DraftRow,
  type ReferenceKind,
  type RowControl,
  type RowProblem,
  type SplitDirection,
} from '../../transactions/split-draft';
import { describeFieldError } from '../error-text';
import { MoneyText } from '../format';
import { secondaryButtonClass } from '../states';
import { IdText } from '../IdText';
import { NoLinkedProperties } from '../setup/setup-links';
import {
  categoryName,
  choosableDeposits,
  choosableLoans,
  depositChoiceText,
  depositName,
  loanChoiceText,
  loanName,
  propertyName,
  type References,
} from './references';
import { useUnitWeg, useWegUnits } from './weg-units';
import { WegEntryNote, WegEntrySelect } from './WegSplitFields';

/**
 * The rows of a split set and their sum (ui-guide.md §6.4): shared by the split editor (step 3) and the replacement's
 * splits of a correction (step 4), so both read amounts the same way (split-amount.ts, no floating point) and bind the
 * same field names. `idPrefix` keeps the ids of two forms on one page apart; the field-error map stays keyed by
 * `controlId` without it.
 */

export const AMOUNT_TEXTS: Readonly<Record<RowProblem, string>> = {
  EMPTY: 'Betrag fehlt.',
  NEGATIVE: 'Ein Teilbetrag ist nie negativ; die Richtung steht an der Buchung.',
  TOO_MANY_DECIMALS: 'Höchstens zwei Nachkommastellen; es wird nicht gerundet.',
  AMBIGUOUS: 'Mehrdeutig: bitte mit Dezimalkomma schreiben, z. B. 1234,56 oder 1.234,56.',
  INVALID: 'Kein Betrag: Ziffern mit Dezimalkomma, z. B. 1.234,56.',
  TOO_LARGE: 'Höchstens 18 Stellen vor dem Komma.',
  CATEGORY_MISSING: 'Kategorie wählen.',
  PROPERTY_MISSING: 'Objekt wählen.',
  LOAN_MISSING: 'Darlehen wählen.',
  LOAN_CATEGORY: 'Ein Darlehen passt nur zu den Kategorien Darlehenszinsen und Darlehenstilgung.',
  DEPOSIT_MISSING: 'Kaution wählen.',
  DEPOSIT_CATEGORY: 'Eine Kaution passt nur zur Kategorie Kaution (Ein- und Ausgang) und zu Kautionszinsen (nur Eingang).',
  STATEMENT_MISSING: 'Jahresabrechnung wählen.',
  STATEMENT_CATEGORY: 'Eine Jahresabrechnung passt nur zu den Hausgeld-Kategorien (umlagefähig, nicht umlagefähig, Rücklage).',
  ASSESSMENT_MISSING: 'Sonderumlage wählen.',
  ASSESSMENT_CATEGORY: 'Eine Sonderumlage passt nur zur Kategorie Sonderumlage.',
};

/** The problems each row control shows; the amount control shows every other one (split-amount.ts). */
const CONTROL_PROBLEMS: Readonly<Partial<Record<RowControl, readonly RowProblem[]>>> = {
  category: ['CATEGORY_MISSING'],
  property: ['PROPERTY_MISSING'],
  loan: ['LOAN_MISSING', 'LOAN_CATEGORY'],
  deposit: ['DEPOSIT_MISSING', 'DEPOSIT_CATEGORY'],
  weg: ['STATEMENT_MISSING', 'STATEMENT_CATEGORY', 'ASSESSMENT_MISSING', 'ASSESSMENT_CATEGORY'],
};
const NOT_AMOUNT: readonly RowProblem[] = Object.values(CONTROL_PROBLEMS).flat();

export const REFERENCE_LABELS: Readonly<Record<ReferenceKind, string>> = {
  none: 'Kein Bezug',
  property: 'Objekt',
  loan: 'Darlehen (bestehender Bezug)',
  securityDeposit: 'Kaution (bestehender Bezug)',
  wegAnnualStatement: 'Jahresabrechnung',
  wegSpecialAssessment: 'Sonderumlage',
};

export const inputClass = 'min-h-touch w-full rounded-input border border-border bg-surface px-3 text-base';

/** Amount, sum and the live rest (§6.4: exact sum; the rest names what is left or too much). */
export function Totals(props: {
  readonly idPrefix?: string;
  readonly amount: string;
  readonly currency: string;
  readonly sum: string;
  readonly rest: string;
  readonly exact: boolean;
}) {
  const over = props.rest.startsWith('-');
  const restText = props.exact
    ? 'Die Teilbeträge decken den Betrag der Buchung genau.'
    : over
      ? 'Zu viel verteilt: die Teilbeträge übersteigen den Betrag der Buchung.'
      : 'Noch nicht verteilt: die Teilbeträge decken den Betrag der Buchung nicht.';
  return (
    <div className="flex flex-col gap-1">
      <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-4">
        <dt className="text-muted">Betrag der Buchung</dt>
        <dd className="text-right">
          <MoneyText money={{ amount: props.amount, currency: props.currency }} />
        </dd>
        <dt className="text-muted">Summe der Teilbeträge</dt>
        <dd className="text-right" data-testid={`${props.idPrefix ?? ''}split-sum`}>
          <MoneyText money={{ amount: props.sum, currency: props.currency }} />
        </dd>
        <dt className="font-semibold">Rest</dt>
        <dd className="text-right font-semibold" data-testid={`${props.idPrefix ?? ''}split-rest-amount`}>
          <MoneyText money={{ amount: over ? negateDecimal(props.rest) : props.rest, currency: props.currency }} />
          {over ? ' zu viel' : ''}
        </dd>
      </dl>
      <p id={`${props.idPrefix ?? ''}split-rest`} role="status" aria-live="polite" className={props.exact ? 'text-success-text' : 'text-warning-text'}>
        {restText}
      </p>
    </div>
  );
}

export function SplitRow(props: {
  /** Prefixes the ids of the row's controls, so two forms with rows can share a page (step 4's correction). */
  readonly idPrefix?: string;
  readonly row: DraftRow;
  readonly index: number;
  readonly currency: string;
  readonly problems: readonly RowProblem[];
  readonly bound: ReadonlyMap<string, readonly FieldError[]>;
  readonly references: References;
  /**
   * Whether a row without a Loan is offered one where `references` has the Loans (default). „Korrigieren“ offers it
   * only while the replacement is an outflow (Issue #420 point 5; api-design.md §41.5 `DIRECTION`); a row that names a
   * Loan keeps its choice, so it can be changed or removed, and a refusal names the direction.
   */
  readonly loansOffered?: boolean;
  /**
   * The Transaction's direction where a deposit can be chosen (the split editor with the Realm's deposits, VC-X-125 rule
   * 6); undefined elsewhere, where a stored deposit is kept, never chosen anew.
   */
  readonly depositsFor?: SplitDirection;
  readonly canRemove: boolean;
  readonly onChange: (update: (row: DraftRow) => DraftRow) => void;
  readonly onRemove: () => void;
}) {
  const { row, index, references } = props;
  const prefix = props.idPrefix ?? '';
  const local = (control: RowControl): readonly string[] =>
    props.problems.filter((p) => (control === 'amount' ? !NOT_AMOUNT.includes(p) : (CONTROL_PROBLEMS[control] ?? []).includes(p))).map((p) => AMOUNT_TEXTS[p]);
  const field = (control: RowControl, label: string, render: (aria: Record<string, string | boolean | undefined>) => ReactNode) => (
    <Field id={prefix + controlId(index, control)} label={label} local={local(control)} server={props.bound.get(controlId(index, control))} render={render} />
  );
  const categories = references.categories.status === 'success' ? references.categories.data : [];
  const active = categories.filter((c) => c.active);
  const current = row.financialCategoryCode;
  const properties = references.properties.status === 'success' ? references.properties.data.items : [];
  const reference = row.reference;
  // F3 (Issue #409): the split editor of an outflow hands the Loan list; then a Loan is chosen, not only kept.
  const loansChoosable = references.loans !== undefined;
  const offerLoan = loansChoosable && (props.loansOffered !== false || reference.kind === 'loan');
  const loans = choosableLoans(references);
  const depositsChoosable = props.depositsFor !== undefined && references.deposits !== undefined;
  const deposits = choosableDeposits(references);
  // VC-X-127 rule 11: inside the Buchungen area (its WEG provider) a Jahresabrechnung or Sonderumlage is chosen, read
  // for the row's Wohnung only where the row is in a WEG category or names one.
  const wegChoosable = useWegUnits() !== undefined;
  const wegReference = reference.kind === 'wegAnnualStatement' || reference.kind === 'wegSpecialAssessment' ? reference : undefined;
  const wegRow = wegReference !== undefined || HAUSGELD_CATEGORIES.includes(current) || current === ASSESSMENT_CATEGORY;
  const unitWeg = useUnitWeg(wegChoosable && wegRow ? unitOf(row) : undefined);

  return (
    <fieldset className="grid gap-3 rounded-card border border-border p-4 md:grid-cols-2">
      <legend className="px-1 font-semibold">{`Teilbetrag ${index + 1}`}</legend>
      {field('category', 'Kategorie', (aria) => (
        <select
          id={prefix + controlId(index, 'category')}
          value={current}
          className={inputClass}
          onChange={(event) => props.onChange((r) => ({ ...r, financialCategoryCode: event.target.value }))}
          {...aria}
        >
          <option value="">Kategorie wählen</option>
          {active.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
          {current !== '' && !active.some((c) => c.code === current) && (
            <option value={current}>{`${categoryName(references, current) ?? 'Kategorie'} ${current} (nicht wählbar)`}</option>
          )}
        </select>
      ))}
      {field('amount', `Betrag in ${props.currency}`, (aria) => (
        <input
          id={prefix + controlId(index, 'amount')}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={row.amount}
          className={`${inputClass} text-right tabular-nums`}
          onChange={(event) => props.onChange((r) => ({ ...r, amount: event.target.value }))}
          {...aria}
        />
      ))}
      {field('reference', 'Bezug', (aria) => (
        <select
          id={prefix + controlId(index, 'reference')}
          value={reference.kind}
          className={inputClass}
          onChange={(event) => props.onChange((r) => withReferenceKind(r, event.target.value as ReferenceKind))}
          {...aria}
        >
          {referenceKinds(row, offerLoan, depositsChoosable ? props.depositsFor : undefined, wegChoosable).map((kind) => (
            <option key={kind} value={kind}>
              {kind === 'loan' && loansChoosable ? 'Darlehen' : kind === 'securityDeposit' && depositsChoosable ? 'Kaution' : REFERENCE_LABELS[kind]}
            </option>
          ))}
        </select>
      ))}
      {reference.kind === 'property' &&
        field('property', 'Objekt', (aria) => (
          <select
            id={prefix + controlId(index, 'property')}
            value={reference.propertyReferenceId}
            className={inputClass}
            onChange={(event) => props.onChange((r) => ({ ...r, reference: { kind: 'property', propertyReferenceId: event.target.value } }))}
            {...aria}
          >
            <option value="">Objekt wählen</option>
            {properties.map((p) => (
              <option key={p.propertyReferenceId} value={p.propertyReferenceId}>
                {p.displayName ?? `Objekt ohne Namen (${p.propertyReferenceId})`}
              </option>
            ))}
            {reference.propertyReferenceId !== '' && !properties.some((p) => p.propertyReferenceId === reference.propertyReferenceId) && (
              <option value={reference.propertyReferenceId}>{`Objekt ${reference.propertyReferenceId}`}</option>
            )}
          </select>
        ))}
      {reference.kind === 'property' && references.properties.status === 'success' && properties.length === 0 && (
        <div className="md:col-span-2">
          <NoLinkedProperties id={`${prefix}${controlId(index, 'property')}-leer`} />
        </div>
      )}
      {reference.kind === 'loan' &&
        loansChoosable &&
        field('loan', 'Darlehen', (aria) => (
          <select
            id={prefix + controlId(index, 'loan')}
            value={reference.loanId}
            className={inputClass}
            onChange={(event) => props.onChange((r) => ({ ...r, reference: { kind: 'loan', loanId: event.target.value } }))}
            {...aria}
          >
            <option value="">Darlehen wählen</option>
            {loans.map((loan) => (
              <option key={loan.loanId} value={loan.loanId}>
                {loanChoiceText(loan, references)}
              </option>
            ))}
            {reference.loanId !== '' && !loans.some((loan) => loan.loanId === reference.loanId) && (
              <option value={reference.loanId}>{loanName(references, reference.loanId) ?? `Darlehen ${reference.loanId}`}</option>
            )}
          </select>
        ))}
      {reference.kind === 'loan' && loansChoosable && references.loans?.status === 'success' && loans.length === 0 && (
        <p className="text-label text-muted md:col-span-2">Im Bestand gibt es kein wählbares Darlehen; Darlehen entstehen im Bereich „Finanzierung“.</p>
      )}
      {reference.kind === 'securityDeposit' &&
        depositsChoosable &&
        field('deposit', 'Kaution', (aria) => (
          <select
            id={prefix + controlId(index, 'deposit')}
            value={reference.securityDepositId}
            className={inputClass}
            onChange={(event) => props.onChange((r) => ({ ...r, reference: { kind: 'securityDeposit', securityDepositId: event.target.value } }))}
            {...aria}
          >
            <option value="">Kaution wählen</option>
            {deposits.map((deposit) => (
              <option key={deposit.securityDepositId} value={deposit.securityDepositId}>
                {depositChoiceText(deposit, references)}
              </option>
            ))}
            {reference.securityDepositId !== '' && !deposits.some((d) => d.securityDepositId === reference.securityDepositId) && (
              <option value={reference.securityDepositId}>
                {depositName(references, reference.securityDepositId) ?? `Kaution ${reference.securityDepositId}`}
              </option>
            )}
          </select>
        ))}
      {reference.kind === 'securityDeposit' && depositsChoosable && references.deposits?.status === 'success' && deposits.length === 0 && (
        <p className="text-label text-muted md:col-span-2">Im Bestand gibt es keine laufende Kaution; Kautionen entstehen im Bereich „Kautionen“.</p>
      )}
      {wegReference !== undefined &&
        wegChoosable &&
        field('property', 'Wohnung', (aria) => (
          <select
            id={prefix + controlId(index, 'property')}
            value={wegReference.propertyReferenceId}
            className={inputClass}
            onChange={(event) =>
              props.onChange((r) => ({
                ...r,
                reference:
                  wegReference.kind === 'wegAnnualStatement'
                    ? { kind: 'wegAnnualStatement', wegAnnualStatementId: '', propertyReferenceId: event.target.value }
                    : { kind: 'wegSpecialAssessment', wegSpecialAssessmentId: '', propertyReferenceId: event.target.value },
              }))
            }
            {...aria}
          >
            <option value="">Wohnung wählen</option>
            {properties.map((p) => (
              <option key={p.propertyReferenceId} value={p.propertyReferenceId}>
                {p.displayName ?? `Objekt ohne Namen (${p.propertyReferenceId})`}
              </option>
            ))}
            {wegReference.propertyReferenceId !== '' && !properties.some((p) => p.propertyReferenceId === wegReference.propertyReferenceId) && (
              <option value={wegReference.propertyReferenceId}>{`Wohnung ${wegReference.propertyReferenceId}`}</option>
            )}
          </select>
        ))}
      {wegReference !== undefined &&
        wegChoosable &&
        field('weg', REFERENCE_LABELS[wegReference.kind], (aria) => (
          <WegEntrySelect
            id={prefix + controlId(index, 'weg')}
            reference={wegReference}
            unit={unitWeg}
            aria={aria}
            className={inputClass}
            onChange={(id) =>
              props.onChange((r) => ({
                ...r,
                reference:
                  wegReference.kind === 'wegAnnualStatement' ? { ...wegReference, wegAnnualStatementId: id } : { ...wegReference, wegSpecialAssessmentId: id },
              }))
            }
          />
        ))}
      {wegReference !== undefined && wegChoosable && <WegEntryNote reference={wegReference} unit={unitWeg} />}
      {reference.kind !== 'none' &&
        reference.kind !== 'property' &&
        !(reference.kind === 'loan' && loansChoosable) &&
        !(reference.kind === 'securityDeposit' && depositsChoosable) &&
        !(wegReference !== undefined && wegChoosable) && (
          <KeptReference idPrefix={prefix} index={index} reference={reference} references={references} bound={props.bound} />
        )}
      {field('description', 'Beschreibung (optional)', (aria) => (
        <input
          id={prefix + controlId(index, 'description')}
          type="text"
          maxLength={500}
          value={row.description}
          className={inputClass}
          onChange={(event) => props.onChange((r) => ({ ...r, description: event.target.value }))}
          {...aria}
        />
      ))}
      <div className="flex items-end">
        <button type="button" className={secondaryButtonClass} disabled={!props.canRemove} onClick={props.onRemove}>
          {`Teilbetrag ${index + 1} entfernen`}
        </button>
      </div>
    </fieldset>
  );
}

/** A Loan, deposit or WEG reference kept from the stored split where it is not chosen: shown with its id, removable. */
function KeptReference(props: {
  readonly idPrefix: string;
  readonly index: number;
  readonly reference: Exclude<DraftRow['reference'], { kind: 'none' } | { kind: 'property' }>;
  readonly references: References;
  readonly bound: ReadonlyMap<string, readonly FieldError[]>;
}) {
  const r = props.reference;
  const id =
    r.kind === 'loan'
      ? r.loanId
      : r.kind === 'securityDeposit'
        ? r.securityDepositId
        : r.kind === 'wegAnnualStatement'
          ? r.wegAnnualStatementId
          : r.wegSpecialAssessmentId;
  const property = 'propertyReferenceId' in r ? r.propertyReferenceId : undefined;
  const errors = props.bound.get(controlId(props.index, 'property'));
  const propertyId = props.idPrefix + controlId(props.index, 'property');
  return (
    <div className="flex flex-col gap-1 md:col-span-2">
      <p className="text-label text-muted">
        {`${REFERENCE_LABELS[r.kind]}: `}
        <code className="font-mono">{id}</code>
      </p>
      {property !== undefined && (
        <p id={propertyId} tabIndex={-1} className="text-label text-muted" aria-invalid={errors === undefined ? undefined : true}>
          {'Objekt: '}
          <IdText name={propertyName(props.references, property)} id={property} />
        </p>
      )}
      {errors !== undefined && <p className="text-label text-danger-text">{errors.map((e) => describeFieldError(e).text).join(', ')}</p>}
    </div>
  );
}

export function Field(props: {
  readonly id: string;
  readonly label: string;
  readonly local: readonly string[];
  readonly server: readonly FieldError[] | undefined;
  readonly render: (aria: Record<string, string | boolean | undefined>) => ReactNode;
}) {
  const messages = [...props.local, ...(props.server ?? []).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}`)];
  const messageId = `${props.id}-hinweis`;
  const aria = messages.length === 0 ? {} : { 'aria-invalid': true, 'aria-describedby': messageId };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={props.id} className="text-label text-muted">
        {props.label}
      </label>
      {props.render(aria)}
      {messages.length > 0 && (
        <p id={messageId} className="text-label text-danger-text">
          {messages.join(' ')}
        </p>
      )}
    </div>
  );
}

/** What the choice lists cannot offer (§3.3; first page of 200, Entscheidung des Projektinhabers, 2026-11-10). */
export function ReferenceNotes({ references }: { readonly references: References }) {
  const notes: string[] = [];
  const lists = [
    ['Objekte', references.properties],
    ['Kategorien', references.categories],
    ...(references.loans === undefined ? [] : ([['Darlehen', references.loans]] as const)),
    ...(references.deposits === undefined ? [] : ([['Kautionen', references.deposits]] as const)),
  ] as const;
  for (const [label, list] of lists) {
    if (list.status === 'pending') notes.push(`${label} werden geladen …`);
    if (list.status === 'error') notes.push(`${label} konnten nicht geladen werden; die Auswahl zeigt nur die gespeicherten Werte.`);
    if (list.status === 'success' && 'total' in list.data && list.data.total > list.data.items.length) {
      notes.push(`Die Auswahl zeigt die ersten ${list.data.items.length} von ${list.data.total} ${label}.`);
    }
  }
  if (notes.length === 0) return null;
  return (
    <ul role="status" className="text-label text-muted">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}
