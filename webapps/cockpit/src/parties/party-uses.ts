import type { PartyRoleDto, PartyWithUsesDto } from '../api/parties';

/**
 * The words of the page „Personen“ for a Party's `uses` (api-design §19.2 rules 1 and 3, edge case 1; Entscheidung des
 * Projektinhabers, 2027-01-01, questions 3 and 6). The roles keep the server's fixed order (LENDER, BORROWER,
 * WEG_ADMINISTRATOR, OWNER); a role the cockpit does not know is shown with its code, never dropped.
 */
export const ROLE_TEXT: Readonly<Record<PartyRoleDto, string>> = {
  LENDER: 'Darlehensgeber',
  BORROWER: 'Darlehensnehmer',
  WEG_ADMINISTRATOR: 'Verwalter',
  OWNER: 'Eigentümer',
};

/** „—“: no role in the list (edge case 1: a Party used only elsewhere reads „—“ there too). */
export const NO_ROLE = '—';
/** The detail's words for a Party in use without one of the four roles (question 3). */
export const USED_ELSEWHERE = 'an anderer Stelle verwendet';

const roleText = (role: string) => (Object.hasOwn(ROLE_TEXT, role) ? ROLE_TEXT[role as PartyRoleDto] : role);

/** „Verwendung“ in the list: the roles' labels, or „—“. */
export function usesListText(uses: PartyWithUsesDto['uses']): string {
  return uses.roles.length === 0 ? NO_ROLE : uses.roles.map(roleText).join(', ');
}

/** „Verwendung“ in the detail: the roles' labels; without a role „an anderer Stelle verwendet“ when in use, else „—“. */
export function usesDetailText(uses: PartyWithUsesDto['uses']): string {
  if (uses.roles.length > 0) return uses.roles.map(roleText).join(', ');
  return uses.inUse ? USED_ELSEWHERE : NO_ROLE;
}

/** Rule 2: „Ungültig setzen“ is offered only for an active Party no row refers to. */
export const canDeactivate = (party: PartyWithUsesDto): boolean => party.status === 'ACTIVE' && !party.uses.inUse;
