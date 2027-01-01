import { ApiError } from '../../api/errors';
import type { CodeLabel } from '../transactions/labels';
import { financingRefusalText } from '../financing/financing-labels';

/**
 * The words of the page „Personen“ (api-design §19.2 rule 3, edge case 1 and rule 2; Entscheidung des Projektinhabers,
 * 2027-01-01, question 6; ui-guide §6.14).
 */

/** „Art“: the Party's type, as „Person anlegen“ names it. */
export const PARTY_TYPE_TEXT: Readonly<Record<'PERSON' | 'ORGANIZATION', string>> = { PERSON: 'Person', ORGANIZATION: 'Organisation' };

export const partyTypeText = (partyType: string): string => (Object.hasOwn(PARTY_TYPE_TEXT, partyType) ? PARTY_TYPE_TEXT[partyType as 'PERSON'] : partyType);

/** The marker of an inactive Party. */
export const INACTIVE_LABEL: CodeLabel = { text: 'ungültig', tone: 'warning', known: true };

/** The page's sentence (decided basis: „Keine Mieter aus MRE auf dieser Seite (§20.1), das steht als Satz in der Spec.“). */
export const MRE_TENANTS_SENTENCE = 'Mieter aus MRE erscheinen hier nicht; sie werden in MRE gepflegt.';

/** What „Ungültig setzen“ answers when the refusal is not sent (`VoidAction`'s `what`). */
export const NOT_DEACTIVATED = 'Nicht ungültig gesetzt';

/** `409 PARTY_IN_USE` of `deactivate` (rule 2): the decided text; the view is read again with the answer. */
export const PARTY_IN_USE_TEXT = `${NOT_DEACTIVATED}: die Person wird noch verwendet. Die Sicht wurde neu geladen.`;

export const isPartyInUse = (error: unknown): boolean => error instanceof ApiError && error.status === 409 && error.details?.['reason'] === 'PARTY_IN_USE';

/** The refusals of the page's commands: `PARTY_IN_USE` with its decided text, every other one as the financing area words it. */
export function partyRefusalText(error: unknown, what: string): string | undefined {
  if (isPartyInUse(error)) return PARTY_IN_USE_TEXT;
  return financingRefusalText(error, what);
}
