import type { WegMembershipDto } from '../api/wegs';

/**
 * The membership chooser „Wohnung“ (weg.md amendment of 2026-12-24, VC-X-127 rule 5): plans hang off a membership, so the
 * tabs after „Mitgliedschaften“ show one membership at a time. The URL's `?mitgliedschaft=` wins where it names a
 * membership of the WEG; else the one valid today (`ACTIVE`, `validFrom ≤ today ≤ validUntil`, open-ended included),
 * else the latest (an `ACTIVE` one before a `VOID` one, then the latest `validFrom`, then the latest created).
 */
export const MEMBERSHIP_PARAM = 'mitgliedschaft';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const readMembershipParam = (search: string): string | undefined => {
  const value = new URLSearchParams(search).get(MEMBERSHIP_PARAM)?.trim();
  return value === undefined || value === '' ? undefined : value;
};

export const membershipSearch = (membershipId: string): string => `?${new URLSearchParams({ [MEMBERSHIP_PARAM]: membershipId }).toString()}`;

const validOn = (m: WegMembershipDto, today: string) => m.status === 'ACTIVE' && m.validFrom <= today && (m.validUntil === null || today <= m.validUntil);

const later = (a: WegMembershipDto, b: WegMembershipDto): number => {
  if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
  if (a.validFrom !== b.validFrom) return a.validFrom > b.validFrom ? -1 : 1;
  return a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0;
};

/** The membership the tabs show; undefined without any (edge case 1). */
export function chooseMembership(memberships: readonly WegMembershipDto[], requested: string | undefined, today: string): WegMembershipDto | undefined {
  if (requested !== undefined) {
    const asked = memberships.find((m) => same(m.membershipId, requested));
    if (asked !== undefined) return asked;
  }
  return memberships.find((m) => validOn(m, today)) ?? [...memberships].sort(later)[0];
}
