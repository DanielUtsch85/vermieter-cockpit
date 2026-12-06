import { describe, expect, it } from 'vitest';
import { checkParty, EMPTY_PARTY_FORM, MAX_PARTY_NAME } from './party-draft';

/** „Person anlegen“ as a pure function (Issue #409; api-design.md §19.1): only type and one name, trimmed, at most 200. */

describe('checkParty', () => {
  it('nothing is sent before the type is chosen and the name given', () => {
    expect(checkParty(EMPTY_PARTY_FORM)).toEqual({ ok: false, problems: ['TYPE_MISSING', 'NAME_MISSING'] });
    expect(checkParty({ partyType: '', name: 'Nora Nehmer' })).toEqual({ ok: false, problems: ['TYPE_MISSING'] });
    expect(checkParty({ partyType: 'PERSON', name: '   ' })).toEqual({ ok: false, problems: ['NAME_MISSING'] });
  });

  it('a person and an organization: the trimmed name as displayName and nothing else', () => {
    expect(checkParty({ partyType: 'PERSON', name: '  Nora Nehmer ' })).toEqual({ ok: true, body: { partyType: 'PERSON', displayName: 'Nora Nehmer' } });
    expect(checkParty({ partyType: 'ORGANIZATION', name: ' Testbank Nord eG ' })).toEqual({
      ok: true,
      body: { partyType: 'ORGANIZATION', displayName: 'Testbank Nord eG' },
    });
  });

  it('the limit: 200 characters after trimming', () => {
    expect(checkParty({ partyType: 'ORGANIZATION', name: ` ${'x'.repeat(MAX_PARTY_NAME)} ` }).ok).toBe(true);
    expect(checkParty({ partyType: 'PERSON', name: 'x'.repeat(MAX_PARTY_NAME + 1) })).toEqual({ ok: false, problems: ['NAME_TOO_LONG'] });
  });
});
