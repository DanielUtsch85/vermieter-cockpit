/**
 * The Miteigentumsanteil in the cockpit (weg.md amendment of 2026-12-24, VC-X-127 rule 4 and decided question 5): two
 * fields „Anteil“ and „Gesamt“ in German notation (decimal comma, optional thousands points: „125,5“ / „10.000“), sent as
 * the backend's `"n/d"` with a decimal point and no separator (`"125.5/10000"`, api-design.md §49.2), and the stored
 * `"n/d"` shown in German notation („125,5/10.000“). Only the notation is converted: the fraction is never reduced, never
 * turned into a percentage and nothing is computed from it (mutation 3). Whether the part exceeds the whole is the
 * backend's check (`OUT_OF_RANGE`).
 */

/** At most 9 integer digits and 3 decimals per part, as the backend takes them (domains/weg/mea.ts). */
const PLAIN = /^(\d{1,9})(?:,(\d{1,3}))?$/;
const GROUPED = /^(\d{1,3}(?:\.\d{3}){1,2})(?:,(\d{1,3}))?$/;
const STORED_PART = /^(\d{1,9})(?:\.(\d{1,3}))?$/;

export type MeaPartProblem = 'EMPTY' | 'INVALID' | 'NOT_POSITIVE';

/** One part typed in German → the backend's decimal (`"125,50"` → `"125.5"`, `"10.000"` → `"10000"`), or why not. */
export function meaPartOf(text: string): { readonly ok: true; readonly part: string } | { readonly ok: false; readonly problem: MeaPartProblem } {
  const value = text.trim();
  if (value === '') return { ok: false, problem: 'EMPTY' };
  const match = PLAIN.exec(value) ?? GROUPED.exec(value);
  if (match === null) return { ok: false, problem: 'INVALID' };
  const whole = (match[1] ?? '').replace(/\./g, '').replace(/^0+(?=\d)/, '');
  if (whole.length > 9) return { ok: false, problem: 'INVALID' };
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  if (/^0+$/.test(whole) && fraction === '') return { ok: false, problem: 'NOT_POSITIVE' };
  return { ok: true, part: fraction === '' ? whole : `${whole}.${fraction}` };
}

/** The two parts as the backend's `"n/d"`; never reduced. */
export const meaOf = (numerator: string, denominator: string): string => `${numerator}/${denominator}`;

const grouped = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

function germanPart(part: string): string | undefined {
  const match = STORED_PART.exec(part);
  if (match === null) return undefined;
  const fraction = match[2];
  return fraction === undefined ? grouped(match[1] ?? '') : `${grouped(match[1] ?? '')},${fraction}`;
}

/** The stored `"n/d"` in German notation („125,5/10.000“); a value of another form is shown as it is, never dropped. */
export function meaText(stored: string): string {
  const [numerator, denominator, ...rest] = stored.split('/');
  if (numerator === undefined || denominator === undefined || rest.length > 0) return stored;
  const n = germanPart(numerator);
  const d = germanPart(denominator);
  return n === undefined || d === undefined ? stored : `${n}/${d}`;
}
