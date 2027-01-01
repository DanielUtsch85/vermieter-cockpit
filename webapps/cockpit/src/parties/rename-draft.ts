import type { AmendPartyInputDto, PartyDto } from '../api/parties';

/**
 * „Umbenennen“ (api-design §19.2 rule 3; Entscheidung des Projektinhabers, 2027-01-01, question 4) as a pure function:
 * `displayName` and the name fields of the Party's type (`firstName` and `lastName` of a PERSON, `legalName` of an
 * ORGANIZATION), nothing else. The body of `POST /parties/{id}/amend` carries each field that changed; an emptied optional
 * field is sent as `null`, which clears it (§19.1). Nothing changed: nothing is sent. Lengths as the route counts them
 * (UTF-16 units after trimming, at most 200 each).
 */
export const MAX_NAME = 200;

export type RenameField = 'displayName' | 'firstName' | 'lastName' | 'legalName';

export interface RenameForm {
  readonly displayName: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly legalName: string;
}

export type RenameProblem = 'NAME_MISSING' | 'NAME_TOO_LONG';

/** The name fields of a Party's type, in the order the form shows them. */
export const renameFieldsOf = (party: Pick<PartyDto, 'partyType'>): readonly RenameField[] =>
  party.partyType === 'PERSON' ? ['displayName', 'firstName', 'lastName'] : ['displayName', 'legalName'];

const textOf = (party: PartyDto, field: Exclude<RenameField, 'displayName'>): string => {
  const value = (party as Partial<Record<RenameField, string | null>>)[field];
  return typeof value === 'string' ? value : '';
};

export function renameFormOf(party: PartyDto): RenameForm {
  return { displayName: party.displayName, firstName: textOf(party, 'firstName'), lastName: textOf(party, 'lastName'), legalName: textOf(party, 'legalName') };
}

export function checkRename(
  party: PartyDto,
  form: RenameForm,
):
  | { readonly ok: true; readonly body: AmendPartyInputDto; readonly changed: readonly RenameField[] }
  | { readonly ok: false; readonly problems: ReadonlyMap<RenameField, RenameProblem> } {
  const problems = new Map<RenameField, RenameProblem>();
  const fields = renameFieldsOf(party);
  for (const field of fields) {
    const value = form[field].trim();
    if (field === 'displayName' && value === '') problems.set(field, 'NAME_MISSING');
    else if (value.length > MAX_NAME) problems.set(field, 'NAME_TOO_LONG');
  }
  if (problems.size > 0) return { ok: false, problems };
  const body: Record<string, string | null> = {};
  const changed: RenameField[] = [];
  for (const field of fields) {
    const value = form[field].trim();
    const current = field === 'displayName' ? party.displayName : textOf(party, field);
    if (value === current) continue;
    changed.push(field);
    body[field] = value === '' ? null : value;
  }
  return { ok: true, body, changed };
}
