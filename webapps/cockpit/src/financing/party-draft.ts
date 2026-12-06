import type { CreatePartyInputDto } from '../api/parties';

/**
 * „Person anlegen“ in „Darlehen anlegen“ (Issue #409; Entscheidung des Projektinhabers, 2026-12-06: „Person anlegen: ja“,
 * nur Name und Art; zu #413: „1 einzelnes Feld Name“) as a pure function: the typed values in, the body of
 * `POST /parties` (api-design.md §19.1) or the problems out. The route requires only `partyType` (fixed after creation)
 * and `displayName` (1–200 characters, trimmed); every other field is optional. The one field „Name“ is sent as
 * `displayName` and nothing else: splitting it into first and last name, or copying it into `legalName`, would store a
 * guess. Email, phone, the names of the data model and the registration number stay with the later area „Personen“.
 * Lengths as the route's schema counts them (UTF-16 units after trimming).
 */

export const PARTY_TYPES = ['PERSON', 'ORGANIZATION'] as const;
export type PartyType = (typeof PARTY_TYPES)[number];

/** `displayName` is at most 200 characters (§19.1). */
export const MAX_PARTY_NAME = 200;

export interface PartyForm {
  /** Empty until the user chooses: the type cannot be changed later (§19.1). */
  readonly partyType: PartyType | '';
  readonly name: string;
}

export const EMPTY_PARTY_FORM: PartyForm = { partyType: '', name: '' };

export type PartyProblem = 'TYPE_MISSING' | 'NAME_MISSING' | 'NAME_TOO_LONG';

export function checkParty(
  form: PartyForm,
): { readonly ok: true; readonly body: CreatePartyInputDto } | { readonly ok: false; readonly problems: readonly PartyProblem[] } {
  const problems: PartyProblem[] = [];
  if (form.partyType === '') problems.push('TYPE_MISSING');
  const name = form.name.trim();
  if (name === '') problems.push('NAME_MISSING');
  else if (name.length > MAX_PARTY_NAME) problems.push('NAME_TOO_LONG');
  if (problems.length > 0 || form.partyType === '') return { ok: false, problems };
  return { ok: true, body: { partyType: form.partyType, displayName: name } };
}
