import { describe, expect, it } from 'vitest';
import type { PartyWithUsesDto } from '../api/parties';
import { partyParamsFromForm, readPartyListParams, toPartyApiQuery, toPartySearch } from './party-list-params';
import { canDeactivate, usesDetailText, usesListText } from './party-uses';
import { checkRename, renameFieldsOf, renameFormOf } from './rename-draft';

/** The pure parts of „Personen“ (api-design §19.2 rules 1–3, VC-X-167). Synthetic data. */

const base = {
  partyId: '5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  mreRealmId: '64b7f0c2a1b2c3d4e5f60718',
  displayName: 'Nora Testperson',
  email: null,
  phone: null,
  status: 'ACTIVE',
  deactivatedAt: null,
  deactivationReason: null,
  createdAt: '2026-05-01T08:00:00.000Z',
  version: 3,
  uses: { roles: [], inUse: false },
} as const;
const person = (overrides: Record<string, unknown> = {}) =>
  ({ ...base, partyType: 'PERSON', firstName: 'Nora', lastName: 'Testperson', ...overrides }) as unknown as PartyWithUsesDto;
const organization = (overrides: Record<string, unknown> = {}) =>
  ({ ...base, partyType: 'ORGANIZATION', displayName: 'Testbank', legalName: null, registrationNumber: null, ...overrides }) as unknown as PartyWithUsesDto;

describe('the list parameters (rule 3: name, Art, status in the URL; status default active)', () => {
  it('default ACTIVE in the request, not in the URL; ALLE asks without a status; unknown parameters are ignored', () => {
    const none = readPartyListParams('?foo=1');
    expect(toPartyApiQuery(none)).toEqual({ status: 'ACTIVE', page: '1', pageSize: '50' });
    expect(toPartySearch(none)).toBe('');
    expect(toPartyApiQuery(readPartyListParams('?status=ALLE&name=%25'))).toEqual({ name: '%', page: '1', pageSize: '50' });
    const form = partyParamsFromForm(
      [
        ['name', ' Nord '],
        ['partyType', 'PERSON'],
        ['status', ''],
      ],
      '50',
    );
    expect(toPartySearch(form)).toBe('?name=Nord&partyType=PERSON');
  });
});

describe('Verwendung (rule 1, edge case 1, question 3)', () => {
  it('the four roles in the server’s order, „—“, „an anderer Stelle verwendet“ only in the detail', () => {
    const all = { roles: ['LENDER', 'BORROWER', 'WEG_ADMINISTRATOR', 'OWNER'], inUse: true } as const;
    expect(usesListText(all)).toBe('Darlehensgeber, Darlehensnehmer, Verwalter, Eigentümer');
    expect(usesListText({ roles: [], inUse: true })).toBe('—');
    expect(usesDetailText({ roles: [], inUse: true })).toBe('an anderer Stelle verwendet');
    expect(usesDetailText({ roles: [], inUse: false })).toBe('—');
    expect(usesDetailText({ roles: ['OWNER'], inUse: true })).toBe('Eigentümer');
  });

  it('„Ungültig setzen“ only for an active Party not in use (rule 2)', () => {
    expect(canDeactivate(person())).toBe(true);
    expect(canDeactivate(person({ uses: { roles: [], inUse: true } }))).toBe(false);
    expect(canDeactivate(person({ status: 'INACTIVE' }))).toBe(false);
  });
});

describe('„Umbenennen“ (question 4: displayName and the name fields of the type)', () => {
  it('a PERSON: displayName, firstName, lastName; only the changed ones are sent, an emptied one as null', () => {
    const p = person();
    expect(renameFieldsOf(p)).toEqual(['displayName', 'firstName', 'lastName']);
    const form = { ...renameFormOf(p), displayName: ' Nora Neu ', firstName: '' };
    expect(checkRename(p, form)).toEqual({ ok: true, body: { displayName: 'Nora Neu', firstName: null }, changed: ['displayName', 'firstName'] });
    expect(checkRename(p, renameFormOf(p))).toEqual({ ok: true, body: {}, changed: [] });
  });

  it('an ORGANIZATION: displayName and legalName; an empty name or more than 200 characters is refused', () => {
    const o = organization();
    expect(renameFieldsOf(o)).toEqual(['displayName', 'legalName']);
    expect(checkRename(o, { ...renameFormOf(o), legalName: 'Testbank eG' })).toMatchObject({ ok: true, body: { legalName: 'Testbank eG' } });
    const refused = checkRename(o, { ...renameFormOf(o), displayName: ' ', legalName: 'x'.repeat(201) });
    expect(refused.ok).toBe(false);
    if (!refused.ok)
      expect([...refused.problems]).toEqual([
        ['displayName', 'NAME_MISSING'],
        ['legalName', 'NAME_TOO_LONG'],
      ]);
  });
});
