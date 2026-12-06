import { describe, expect, it } from 'vitest';
import { checkParty, EMPTY_PARTY_FORM, MAX_PARTY_NAME, personDisplayName } from './party-draft';

/** „Person anlegen“ as a pure function (Issue #409; api-design.md §19.1): only type and name, trimmed, at most 200. */

describe('checkParty', () => {
  it('nothing is sent before the type is chosen', () => {
    expect(checkParty(EMPTY_PARTY_FORM)).toEqual({ ok: false, problems: ['TYPE_MISSING'] });
    expect(checkParty({ ...EMPTY_PARTY_FORM, lastName: 'Nehmer', legalName: 'Testbank Nord eG' })).toEqual({ ok: false, problems: ['TYPE_MISSING'] });
  });

  it('a person: first and last name trimmed, the display name joined by one space; no field of an organization', () => {
    const form = { ...EMPTY_PARTY_FORM, partyType: 'PERSON' as const, firstName: '  Nora ', lastName: ' Nehmer  ', legalName: 'Liegt noch im Feld' };
    expect(checkParty(form)).toEqual({ ok: true, body: { partyType: 'PERSON', displayName: 'Nora Nehmer', firstName: 'Nora', lastName: 'Nehmer' } });
  });

  it('a person without first name: the last name alone, firstName not sent', () => {
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'PERSON', firstName: '   ', lastName: 'Nehmer' })).toEqual({
      ok: true,
      body: { partyType: 'PERSON', displayName: 'Nehmer', lastName: 'Nehmer' },
    });
  });

  it('an organization: the legal name is also the display name; no field of a person', () => {
    const form = { ...EMPTY_PARTY_FORM, partyType: 'ORGANIZATION' as const, firstName: 'Nora', lastName: 'Nehmer', legalName: ' Testbank Nord eG ' };
    expect(checkParty(form)).toEqual({ ok: true, body: { partyType: 'ORGANIZATION', displayName: 'Testbank Nord eG', legalName: 'Testbank Nord eG' } });
  });

  it('missing names', () => {
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'PERSON', firstName: 'Nora', lastName: ' ' })).toEqual({ ok: false, problems: ['LAST_NAME_MISSING'] });
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'ORGANIZATION', legalName: '' })).toEqual({ ok: false, problems: ['LEGAL_NAME_MISSING'] });
  });

  it('the limits: 200 characters each after trimming, and the joined name of a person at most 200', () => {
    const max = 'x'.repeat(MAX_PARTY_NAME);
    const over = 'x'.repeat(MAX_PARTY_NAME + 1);
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'ORGANIZATION', legalName: ` ${max} ` }).ok).toBe(true);
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'ORGANIZATION', legalName: over })).toEqual({ ok: false, problems: ['LEGAL_NAME_TOO_LONG'] });
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'PERSON', lastName: ` ${max} ` }).ok).toBe(true);
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'PERSON', lastName: over })).toEqual({ ok: false, problems: ['LAST_NAME_TOO_LONG'] });
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'PERSON', firstName: over, lastName: 'N' })).toEqual({ ok: false, problems: ['FIRST_NAME_TOO_LONG'] });
    // 99 + 1 + 100 = 200 fits; 100 + 1 + 100 = 201 does not.
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'PERSON', firstName: 'x'.repeat(99), lastName: 'y'.repeat(100) }).ok).toBe(true);
    expect(checkParty({ ...EMPTY_PARTY_FORM, partyType: 'PERSON', firstName: 'x'.repeat(100), lastName: 'y'.repeat(100) })).toEqual({
      ok: false,
      problems: ['NAME_TOO_LONG'],
    });
  });

  it('personDisplayName', () => {
    expect(personDisplayName(' Nora ', ' Nehmer ')).toBe('Nora Nehmer');
    expect(personDisplayName('', 'Nehmer')).toBe('Nehmer');
  });
});
