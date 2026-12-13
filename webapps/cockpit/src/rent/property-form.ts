import type { AmendMrePropertyInputDto, MrePropertyDto } from '../api/mre-property-edit';
import { MRE_ADDRESS_KEYS, type MreAddressKey } from '../api/mre-property-edit';
import { isKnownPropertyType, type PropertyType } from './properties';

/**
 * The property editor's form (api-design.md §37.11 rule 6, VC-X-98): its values, what a submission sends and why a value
 * is refused. Pure functions; the values stay in the page's memory. Only changed fields are sent, `address` whole when
 * one of its lines changed (rule 3), `price` never (question 4). The limits are the backend's (rule 5): `name` trimmed
 * 1–200, `description` up to 2000 as typed, `surface` ≥ 0 with at most two decimals and nine integer digits or none, each
 * address line trimmed up to 200.
 */

export interface PropertyFormValues {
  /** One of the nine, or `''` while none is chosen (an empty or unknown type preselects nothing, edge case 4). */
  readonly type: PropertyType | '';
  readonly name: string;
  readonly description: string;
  /** As typed, `,` or `.` as the decimal mark; `''` for none. */
  readonly surface: string;
  readonly address: Readonly<Record<MreAddressKey, string>>;
}

export type PropertyFormProblem = 'NAME_MISSING' | 'NAME_TOO_LONG' | 'DESCRIPTION_TOO_LONG' | 'SURFACE_INVALID' | 'ADDRESS_TOO_LONG';

export const PROPERTY_FORM_PROBLEM_TEXTS: Readonly<Record<PropertyFormProblem, string>> = {
  NAME_MISSING: 'Bitte einen Namen angeben.',
  NAME_TOO_LONG: 'Der Name ist zu lang (höchstens 200 Zeichen).',
  DESCRIPTION_TOO_LONG: 'Die Beschreibung ist zu lang (höchstens 2000 Zeichen).',
  SURFACE_INVALID: 'Bitte eine Fläche in m² mit höchstens zwei Nachkommastellen angeben, etwa „71,5“, oder das Feld leeren.',
  ADDRESS_TOO_LONG: 'Eine Adresszeile ist zu lang (höchstens 200 Zeichen).',
};

/** The form's field of each problem, as the backend names the field (`address` for any of its lines). */
export const PROBLEM_FIELDS: Readonly<Record<PropertyFormProblem, 'name' | 'description' | 'surface' | 'address'>> = {
  NAME_MISSING: 'name',
  NAME_TOO_LONG: 'name',
  DESCRIPTION_TOO_LONG: 'description',
  SURFACE_INVALID: 'surface',
  ADDRESS_TOO_LONG: 'address',
};

const SURFACE = /^(0|[1-9]\d{0,8})(\.\d{1,2})?$/;

/** A decimal text with `,` as the mark, as the form shows it (`71.5` → `71,5`); `''` for none. */
function surfaceInput(surface: string | null): string {
  return surface === null ? '' : surface.replace('.', ',');
}

/** The values a loaded state starts the form with. */
export function formValuesOf(property: MrePropertyDto): PropertyFormValues {
  return {
    type: isKnownPropertyType(property.type) ? property.type : '',
    name: property.name,
    description: property.description,
    surface: surfaceInput(property.surface),
    address: Object.fromEntries(MRE_ADDRESS_KEYS.map((key) => [key, property.address[key]])) as Record<MreAddressKey, string>,
  };
}

/** A decimal text without trailing zeros of the fraction (`71.50` → `71.5`, `70.0` → `70`), to compare two surfaces. */
function canonicalDecimal(text: string): string {
  if (!text.includes('.')) return text;
  const trimmed = text.replace(/0+$/, '');
  return trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed;
}

/** The surface as typed: `null` for none, the decimal text, or `undefined` when it is not one the backend takes. */
function surfaceOf(input: string): string | null | undefined {
  const text = input.trim().replace(',', '.');
  if (text === '') return null;
  return SURFACE.test(text) ? text : undefined;
}

export type PropertyAmendmentResult =
  | { readonly ok: true; readonly amendment: AmendMrePropertyInputDto; readonly changed: readonly string[] }
  | { readonly ok: false; readonly problems: readonly PropertyFormProblem[] };

/**
 * What a submission sends against the state `base` (the state read, or MRE's state adopted after a `412`): only the
 * fields whose value differs. An empty amendment means nothing to send. A surface left as shown is unchanged even when
 * MRE holds more decimals than the field takes (edge case 5).
 */
export function amendmentOf(base: MrePropertyDto, values: PropertyFormValues): PropertyAmendmentResult {
  const problems: PropertyFormProblem[] = [];
  const amendment: { -readonly [K in keyof AmendMrePropertyInputDto]: AmendMrePropertyInputDto[K] } = {};

  if (values.type !== '' && values.type !== base.type) amendment.type = values.type;

  // Compared as typed first: a value of MRE with spaces around it, left as shown, is no change.
  const name = values.name.trim();
  if (values.name !== base.name && name !== base.name) {
    if (name === '') problems.push('NAME_MISSING');
    else if (name.length > 200) problems.push('NAME_TOO_LONG');
    else amendment.name = name;
  }

  if (values.description !== base.description) {
    if (values.description.length > 2000) problems.push('DESCRIPTION_TOO_LONG');
    else amendment.description = values.description;
  }

  if (values.surface !== surfaceInput(base.surface)) {
    const surface = surfaceOf(values.surface);
    if (surface === undefined) problems.push('SURFACE_INVALID');
    else if (surface === null ? base.surface !== null : base.surface === null || canonicalDecimal(surface) !== canonicalDecimal(base.surface)) {
      amendment.surface = surface;
    }
  }

  const lines = Object.fromEntries(MRE_ADDRESS_KEYS.map((key) => [key, values.address[key].trim()])) as Record<MreAddressKey, string>;
  if (MRE_ADDRESS_KEYS.some((key) => values.address[key] !== base.address[key] && lines[key] !== base.address[key])) {
    if (MRE_ADDRESS_KEYS.some((key) => lines[key].length > 200)) problems.push('ADDRESS_TOO_LONG');
    else amendment.address = lines;
  }

  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, amendment, changed: Object.keys(amendment) };
}

/**
 * The form after a `412` and „Übernehmen“ (rule 6): what the user changed against the state they edited stays theirs,
 * every other field takes MRE's value now, so the next submission sends only the user's changes and never overwrites
 * a change made elsewhere meanwhile with a value the user did not touch.
 */
export function rebasedValues(edited: MrePropertyDto, values: PropertyFormValues, now: MrePropertyDto): PropertyFormValues {
  const before = formValuesOf(edited);
  const after = formValuesOf(now);
  const keep = <K extends keyof PropertyFormValues>(key: K): PropertyFormValues[K] =>
    JSON.stringify(values[key]) === JSON.stringify(before[key]) ? after[key] : values[key];
  return { type: keep('type'), name: keep('name'), description: keep('description'), surface: keep('surface'), address: keep('address') };
}

/** The form's fields as the conflict marks name them (`address` for all six lines together). */
export type PropertyFormField = keyof PropertyFormValues;
const FORM_FIELDS: readonly PropertyFormField[] = ['type', 'name', 'description', 'surface', 'address'];

/**
 * The fields to mark after a `412` (Entscheidung des Projektinhabers, 2026-12-13, on #482 question 1): the user changed
 * them against the state edited, MRE changed them too meanwhile, and the two values now differ. Only these show the
 * conflict on the page, each with MRE's value beside it. A field both set to the same value is no conflict.
 */
export function contestedFields(edited: MrePropertyDto, values: PropertyFormValues, now: MrePropertyDto): readonly PropertyFormField[] {
  const before = formValuesOf(edited);
  const after = formValuesOf(now);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const typed = (key: PropertyFormField) => (key === 'name' ? values.name.trim() : key === 'address' ? trimmedAddress(values) : values[key]);
  return FORM_FIELDS.filter((key) => !same(values[key], before[key]) && !same(after[key], before[key]) && !same(typed(key), after[key]));
}

function trimmedAddress(values: PropertyFormValues): Record<MreAddressKey, string> {
  return Object.fromEntries(MRE_ADDRESS_KEYS.map((key) => [key, values.address[key].trim()])) as Record<MreAddressKey, string>;
}
