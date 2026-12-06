import type { CreatePartyInputDto } from '../api/parties';

/**
 * „Person anlegen“ in „Darlehen anlegen“ (Issue #409; Entscheidung des Projektinhabers, 2026-12-06: „Person anlegen: ja“,
 * nur Name und Art) as a pure function: the typed values in, the body of `POST /parties` (api-design.md §19.1) or the
 * problems out. Only what the API needs to name the Party is asked: its type (`partyType`, fixed after creation) and its
 * name. A person is named by first and last name, an organization by its legal name; `displayName` is made from them, as
 * the backend shows it in every list. Email, phone and the registration number stay with the later area „Personen“.
 * Lengths as the route's schema counts them (UTF-16 units after trimming, at most 200).
 */

export const PARTY_TYPES = ['PERSON', 'ORGANIZATION'] as const;
export type PartyType = (typeof PARTY_TYPES)[number];

/** `displayName`, `firstName`, `lastName` and `legalName` are each at most 200 characters (§19.1). */
export const MAX_PARTY_NAME = 200;

export interface PartyForm {
  /** Empty until the user chooses: the type cannot be changed later (§19.1). */
  readonly partyType: PartyType | '';
  readonly firstName: string;
  readonly lastName: string;
  readonly legalName: string;
}

export const EMPTY_PARTY_FORM: PartyForm = { partyType: '', firstName: '', lastName: '', legalName: '' };

export type PartyProblem =
  'TYPE_MISSING' | 'FIRST_NAME_TOO_LONG' | 'LAST_NAME_MISSING' | 'LAST_NAME_TOO_LONG' | 'NAME_TOO_LONG' | 'LEGAL_NAME_MISSING' | 'LEGAL_NAME_TOO_LONG';

/** First and last name joined by one space, as a person is listed („Nora Nehmer“); the last name alone without a first. */
export const personDisplayName = (firstName: string, lastName: string): string => [firstName.trim(), lastName.trim()].filter((part) => part !== '').join(' ');

export function checkParty(
  form: PartyForm,
): { readonly ok: true; readonly body: CreatePartyInputDto } | { readonly ok: false; readonly problems: readonly PartyProblem[] } {
  if (form.partyType === '') return { ok: false, problems: ['TYPE_MISSING'] };
  const problems: PartyProblem[] = [];
  if (form.partyType === 'ORGANIZATION') {
    const legalName = form.legalName.trim();
    if (legalName === '') problems.push('LEGAL_NAME_MISSING');
    else if (legalName.length > MAX_PARTY_NAME) problems.push('LEGAL_NAME_TOO_LONG');
    if (problems.length > 0) return { ok: false, problems };
    return { ok: true, body: { partyType: 'ORGANIZATION', displayName: legalName, legalName } };
  }
  const firstName = form.firstName.trim();
  const lastName = form.lastName.trim();
  if (firstName.length > MAX_PARTY_NAME) problems.push('FIRST_NAME_TOO_LONG');
  if (lastName === '') problems.push('LAST_NAME_MISSING');
  else if (lastName.length > MAX_PARTY_NAME) problems.push('LAST_NAME_TOO_LONG');
  const displayName = personDisplayName(firstName, lastName);
  // Each part fits, together they do not: the name as listed is too long (both parts ≤ 200, their join up to 401).
  if (problems.length === 0 && displayName.length > MAX_PARTY_NAME) problems.push('NAME_TOO_LONG');
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, body: { partyType: 'PERSON', displayName, ...(firstName === '' ? {} : { firstName }), lastName } };
}
