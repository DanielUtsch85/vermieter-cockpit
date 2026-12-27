import type { LoanForm, LoanProblem } from '../../financing/loan-draft';

/**
 * One list of fields per form (#625 step 2, mre-integration.md §47.3, VC-X-140): each entry names a control of the
 * form, its id, its label, the names of `details.fields` the server binds to it (api-design.md §41.1, dotted with an
 * index, §58X), the form's own problems shown at it, the kind of input and the key of the form's value. From the list
 * come the ids, the binding of the server's field errors (`boundFieldErrors`), the problems per control and the draft
 * state of §47.3 rule 1 (`draftValues`). The form still renders its own layout: the list replaces the maps, not the JSX.
 * A new field is one entry here; a test checks that every field of the route's schema maps to a control.
 */
export interface FieldEntry<C extends string, P extends string, K extends string> {
  readonly control: C;
  readonly id: string;
  readonly label: string;
  /** The names of `details.fields` bound to the control: the field, and `field.*` or `field.amount` where it has parts. */
  readonly server: readonly string[];
  readonly problems: readonly P[];
  readonly input: 'text' | 'date' | 'select' | 'checkboxes' | 'textarea';
  /** The key of the form's value the control edits. */
  readonly value: K;
}

export interface FieldMaps<C extends string, P extends string> {
  readonly ids: Readonly<Record<C, string>>;
  readonly serverFields: Readonly<Record<string, C>>;
  readonly problemControl: Readonly<Partial<Record<P, C>>>;
}

export function fieldMaps<C extends string, P extends string, K extends string>(list: readonly FieldEntry<C, P, K>[]): FieldMaps<C, P> {
  const ids = {} as Record<C, string>;
  const serverFields: Record<string, C> = {};
  const problemControl: Partial<Record<P, C>> = {};
  for (const entry of list) {
    ids[entry.control] = entry.id;
    for (const name of entry.server) serverFields[name] = entry.control;
    for (const problem of entry.problems) problemControl[problem] = entry.control;
  }
  return { ids, serverFields, problemControl };
}

/** The values of the listed fields, the draft of rule 1: a form is a draft while they differ from their opening. */
export function draftValues<K extends string>(list: readonly { readonly value: K }[], form: Readonly<Record<K, unknown>>): readonly unknown[] {
  return list.map((entry) => form[entry.value]);
}

export type LoanControl =
  'lender' | 'borrowers' | 'principal' | 'startDate' | 'disbursementDate' | 'maturityDate' | 'contractNumber' | 'acquisition' | 'references' | 'notes';

/** „Darlehen anlegen“ (`POST /api/v1/loans`, api-design.md §41.1). */
export const LOAN_CREATE_FIELDS: readonly FieldEntry<LoanControl, LoanProblem, keyof LoanForm>[] = [
  {
    control: 'lender',
    id: 'darlehen-kreditgeber',
    label: 'Kreditgeber',
    server: ['lenderPartyId'],
    problems: ['LENDER_MISSING'],
    input: 'select',
    value: 'lenderPartyId',
  },
  {
    control: 'borrowers',
    id: 'darlehen-nehmer',
    label: 'Darlehensnehmer',
    server: ['borrowerPartyIds', 'borrowerPartyIds.*'],
    problems: ['BORROWER_MISSING', 'TOO_MANY_BORROWERS', 'LENDER_IS_BORROWER'],
    input: 'checkboxes',
    value: 'borrowerPartyIds',
  },
  {
    control: 'principal',
    id: 'darlehen-betrag',
    label: 'Ursprungsbetrag in Euro',
    server: ['principalOriginal', 'principalOriginal.amount', 'principalOriginal.currency'],
    problems: ['PRINCIPAL_MISSING', 'PRINCIPAL_INVALID', 'PRINCIPAL_NOT_POSITIVE'],
    input: 'text',
    value: 'principal',
  },
  {
    control: 'startDate',
    id: 'darlehen-vertragsdatum',
    label: 'Vertragsdatum',
    server: ['startDate'],
    problems: ['START_DATE_MISSING'],
    input: 'date',
    value: 'startDate',
  },
  {
    control: 'disbursementDate',
    id: 'darlehen-auszahlung',
    label: 'Auszahlung (optional)',
    server: ['disbursementDate'],
    problems: ['DISBURSEMENT_DATE_INVALID'],
    input: 'date',
    value: 'disbursementDate',
  },
  {
    control: 'maturityDate',
    id: 'darlehen-faelligkeit',
    label: 'Fälligkeit (optional)',
    server: ['maturityDate'],
    problems: ['MATURITY_DATE_INVALID'],
    input: 'date',
    value: 'maturityDate',
  },
  {
    control: 'contractNumber',
    id: 'darlehen-vertragsnummer',
    label: 'Vertragsnummer (optional)',
    server: ['contractNumber'],
    problems: ['CONTRACT_NUMBER_TOO_LONG'],
    input: 'text',
    value: 'contractNumber',
  },
  {
    control: 'acquisition',
    id: 'darlehen-erwerb',
    label: 'Finanzierter Erwerb (optional)',
    server: ['acquisitionId'],
    problems: [],
    input: 'select',
    value: 'acquisitionId',
  },
  {
    control: 'references',
    id: 'darlehen-nachweise',
    label: 'Nachweise (optional)',
    server: ['sourceReferences', 'sourceReferences.*'],
    problems: ['TOO_MANY_REFERENCES', 'REFERENCE_TOO_LONG'],
    input: 'textarea',
    value: 'sourceReferences',
  },
  { control: 'notes', id: 'darlehen-notizen', label: 'Notizen (optional)', server: ['notes'], problems: ['NOTES_TOO_LONG'], input: 'textarea', value: 'notes' },
];
