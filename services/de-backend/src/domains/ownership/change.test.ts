import { describe, expect, it } from 'vitest';
import type { BusinessDate } from '../../shared/index.js';
import { changeFingerprint, namedAcquisitions, planChange, rowAcquisitionId, type OwnershipChange } from './change.js';
import type { Ownership, OwnershipId } from './ownership.js';

/** VC-2-04 domain rules (api-design.md §26.2, phase-2-plan P2-D5). */
const day = (value: string) => value as BusinessDate;
const ownership = (
  id: string,
  owner: string,
  share: [number, number],
  from: string,
  until: string | null = null,
  status: 'VALID' | 'VOID' = 'VALID',
): Ownership =>
  ({
    id: id as OwnershipId,
    ownerPartyId: owner,
    share: { numerator: share[0], denominator: share[1] },
    validFrom: day(from),
    validUntil: until === null ? null : day(until),
    status,
    version: 1,
  }) as Ownership;
const half = (owner: string) => ({ ownerPartyId: owner, share: { numerator: 1, denominator: 2 }, sourceReferences: [], notes: null });
const a = ownership('a', 'anna', [1, 2], '2026-08-01');
const b = ownership('b', 'ben', [1, 2], '2026-08-01');
const effectiveDate = day('2030-01-01');

describe('planChange', () => {
  it('a sale to a third party at complete ownership: close Anna, create Dora; complete stays complete', () => {
    expect(planChange([a, b], { effectiveDate, close: ['a'], create: [half('dora')] })).toEqual({
      kind: 'CHANGE',
      closes: [{ ownership: a, validUntil: '2029-12-31' }],
    });
  });

  it('a share change of the same owner: close both halves, Anna takes the whole', () => {
    const plan = planChange([a, b], { effectiveDate, close: ['b', 'a'], create: [{ ...half('anna'), share: { numerator: 1, denominator: 1 } }] });
    // Closes come back in id order: the order they are written and locked.
    expect(plan).toMatchObject({ kind: 'CHANGE', closes: [{ ownership: { id: 'a' } }, { ownership: { id: 'b' } }] });
  });

  it('the listed Ownerships, in the order given: NOT_FOUND, VOID, STARTS_ON_OR_AFTER_EFFECTIVE_DATE, ALREADY_ENDED', () => {
    const voided = ownership('v', 'carl', [1, 4], '2026-08-01', null, 'VOID');
    const later = ownership('l', 'carl', [1, 4], '2030-01-01');
    const ended = ownership('e', 'carl', [1, 4], '2026-08-01', '2029-12-30');
    const existing = [a, b, voided, later, ended];
    const plan = (close: string[]) => planChange(existing, { effectiveDate, close, create: [] });
    expect(plan(['x', 'v'])).toEqual({ kind: 'INVALID_OWNERSHIP', ownershipId: 'x', reason: 'NOT_FOUND' });
    expect(plan(['v', 'x'])).toEqual({ kind: 'INVALID_OWNERSHIP', ownershipId: 'v', reason: 'VOID' });
    expect(plan(['l'])).toEqual({ kind: 'INVALID_OWNERSHIP', ownershipId: 'l', reason: 'STARTS_ON_OR_AFTER_EFFECTIVE_DATE' });
    expect(plan(['e'])).toEqual({ kind: 'INVALID_OWNERSHIP', ownershipId: 'e', reason: 'ALREADY_ENDED' });
  });

  it('a later planned end is shortened; one already ending on effectiveDate − 1 stays; a close-only change of nothing is UNCHANGED', () => {
    const planned = ownership('p', 'anna', [1, 2], '2026-08-01', '2040-12-31');
    const ending = ownership('q', 'ben', [1, 2], '2026-08-01', '2029-12-31');
    expect(planChange([planned, ending], { effectiveDate, close: ['p', 'q'], create: [{ ...half('carl'), share: { numerator: 1, denominator: 1 } }] })).toEqual(
      {
        kind: 'CHANGE',
        closes: [{ ownership: planned, validUntil: '2029-12-31' }],
      },
    );
    expect(planChange([ending], { effectiveDate, close: ['q'], create: [] })).toEqual({ kind: 'UNCHANGED' });
  });

  it('the invariants after the change, with the index of the create: overlap and a day above 1', () => {
    expect(planChange([a, b], { effectiveDate, close: ['a'], create: [half('dora'), half('ben')] })).toEqual({
      kind: 'OVERLAPPING_OWNERSHIP',
      ownershipId: 'b',
      createIndex: 1,
    });
    expect(planChange([a, b], { effectiveDate, close: [], create: [half('dora')] })).toEqual({
      kind: 'OWNERSHIP_TOTAL_EXCEEDS_ONE',
      date: '2030-01-01',
      shareSum: { numerator: 3n, denominator: 2n },
      createIndex: 0,
    });
  });

  it('complete before means complete after; an incomplete ownership may stay incomplete', () => {
    expect(planChange([a, b], { effectiveDate, close: ['a'], create: [{ ...half('dora'), share: { numerator: 1, denominator: 3 } }] })).toEqual({
      kind: 'OWNERSHIP_INCOMPLETE',
      date: '2030-01-01',
      shareSum: { numerator: 5n, denominator: 6n },
    });
    expect(planChange([a], { effectiveDate, close: ['a'], create: [{ ...half('dora'), share: { numerator: 1, denominator: 3 } }] })).toMatchObject({
      kind: 'CHANGE',
    });
    // Leaving with nobody taking over: complete before, incomplete after.
    expect(planChange([a, b], { effectiveDate, close: ['a'], create: [] })).toMatchObject({ kind: 'OWNERSHIP_INCOMPLETE' });
  });

  it('the fingerprint ignores the order of close', () => {
    const change: OwnershipChange = {
      mreRealmId: 'r',
      propertyReferenceId: 'pr',
      effectiveDate,
      reason: 'Verkauf',
      close: ['a', 'b'],
      create: [half('dora')],
      acquisitionId: null,
    };
    expect(changeFingerprint(change)).toBe(changeFingerprint({ ...change, close: ['b', 'a'] }));
    expect(changeFingerprint(change)).not.toBe(changeFingerprint({ ...change, reason: 'Erbfall' }));
  });
});

describe('§26.2A (VC-X-31): an Acquisition per created row', () => {
  const X = 'aaaaaaaa-0000-4000-8000-000000000001';
  const Y = 'aaaaaaaa-0000-4000-8000-000000000002';
  const base: OwnershipChange = {
    mreRealmId: 'r',
    propertyReferenceId: 'pr',
    effectiveDate,
    reason: 'Teilverkauf',
    close: ['b', 'a'],
    create: [half('ben'), half('anna')],
    acquisitionId: X,
  };

  it("the row's value: the item's when the key is present (null overrides), else the top level, else none", () => {
    expect(rowAcquisitionId(base, half('anna'))).toBe(X);
    expect(rowAcquisitionId(base, { ...half('anna'), acquisitionId: Y })).toBe(Y);
    expect(rowAcquisitionId(base, { ...half('ben'), acquisitionId: null })).toBeNull();
    expect(rowAcquisitionId({ acquisitionId: null }, half('ben'))).toBeNull();
    expect(rowAcquisitionId({ acquisitionId: null }, { ...half('ben'), acquisitionId: Y })).toBe(Y);
  });

  it('the named Acquisitions: distinct, in id order, the top level included even when no row uses it (decision 7)', () => {
    expect(namedAcquisitions({ ...base, acquisitionId: null, create: [] })).toEqual([]);
    expect(namedAcquisitions({ ...base, create: [] })).toEqual([X]);
    expect(
      namedAcquisitions({
        ...base,
        acquisitionId: Y,
        create: [
          { ...half('ben'), acquisitionId: X },
          { ...half('anna'), acquisitionId: X },
        ],
      }),
    ).toEqual([X, Y]);
    expect(
      namedAcquisitions({
        ...base,
        acquisitionId: null,
        create: [
          { ...half('ben'), acquisitionId: Y },
          { ...half('anna'), acquisitionId: X },
        ],
      }),
    ).toEqual([X, Y]);
    expect(namedAcquisitions({ ...base, create: [{ ...half('ben'), acquisitionId: null }, half('anna')] })).toEqual([X]);
  });

  it('the fingerprint of a body without item keys is the form from before §26.2A, byte for byte (decision 5)', () => {
    expect(changeFingerprint(base)).toBe(`["pr","2030-01-01","Teilverkauf",["a","b"],[["ben",1,2,[],null],["anna",1,2,[],null]],"${X}"]`);
    expect(changeFingerprint({ ...base, acquisitionId: null })).toBe(
      '["pr","2030-01-01","Teilverkauf",["a","b"],[["ben",1,2,[],null],["anna",1,2,[],null]],null]',
    );
  });

  it('with item keys the resolved row values are one element more; a different item value is a different payload', () => {
    const seller = { ...base, create: [{ ...half('ben'), acquisitionId: null }, half('anna')] };
    expect(changeFingerprint(seller)).toBe(`["pr","2030-01-01","Teilverkauf",["a","b"],[["ben",1,2,[],null],["anna",1,2,[],null]],"${X}",[null,"${X}"]]`);
    expect(changeFingerprint(seller)).not.toBe(changeFingerprint(base));
    expect(changeFingerprint(seller)).not.toBe(changeFingerprint({ ...base, create: [{ ...half('ben'), acquisitionId: Y }, half('anna')] }));
    // Edge case 8: an explicit item value equal to the default is still another payload than the body without the key.
    expect(changeFingerprint({ ...base, create: [{ ...half('ben'), acquisitionId: X }, half('anna')] })).not.toBe(changeFingerprint(base));
  });
});
