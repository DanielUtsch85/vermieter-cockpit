import { describe, expect, it } from 'vitest';
import { canonicalJson, type Fingerprinter } from '../../shared/index.js';
import {
  MRE_PROPERTY_ETAG,
  MRE_PROPERTY_TYPES,
  amendFingerprint,
  amendmentWrite,
  cacheObservation,
  changedFields,
  holdsAmendment,
  mrePropertyETag,
  type MreEditableProperty,
} from './mre-property-edit.js';

/** §37.11 rules 3 to 5 (VC-X-98): the ETag, the no-op and verification check, the write and the fingerprint. Synthetic values only. */
/** A stand-in for SHA-256 (no Node module in a domain test): 64 hex digits that change with every character. */
const sha: Fingerprinter = {
  sha256Hex: (text) => {
    let h = 2166136261;
    let out = '';
    for (let round = 0; round < 8; round++) {
      for (const c of `${round}${text}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
      out += h.toString(16).padStart(8, '0');
    }
    return out;
  },
};
const ADDRESS = { street1: 'Musterweg 1', street2: '', zipCode: '10115', city: 'Berlin', state: '', country: 'DE' };
const read: MreEditableProperty = {
  mrePropertyId: '6512f0c2a1b2c3d4e5f60b01',
  type: 'apartment',
  name: 'Wohnung A',
  description: 'Synthetisch',
  surface: '70.25',
  price: '650',
  address: ADDRESS,
};

describe('the ETag (rule 4)', () => {
  it('is "mp-" and the first 32 hex digits of SHA-256 over the canonical JSON of the seven fields', () => {
    const tag = mrePropertyETag(read, sha);
    expect(tag).toMatch(MRE_PROPERTY_ETAG);
    const seven = {
      mrePropertyId: read.mrePropertyId,
      type: 'apartment',
      name: 'Wohnung A',
      description: 'Synthetisch',
      surface: '70.25',
      price: '650',
      address: ADDRESS,
    };
    expect(tag).toBe(`mp-${sha.sha256Hex(canonicalJson(seven)).slice(0, 32)}`);
  });

  it('is the same for the same seven fields, whatever else MRE holds', () => {
    // phone, digicode and the occupancy are never read, so they cannot reach the state.
    expect(mrePropertyETag({ ...read, address: { ...ADDRESS } }, sha)).toBe(mrePropertyETag(read, sha));
  });

  it.each([
    ['mrePropertyId', { mrePropertyId: '6512f0c2a1b2c3d4e5f60b02' }],
    ['type', { type: 'house' }],
    ['name', { name: 'Wohnung B' }],
    ['description', { description: '' }],
    ['surface', { surface: '70.26' }],
    ['surface to none', { surface: null }],
    ['price', { price: '651' }],
    ['an address line', { address: { ...ADDRESS, street2: 'Hinterhaus' } }],
    ['the country', { address: { ...ADDRESS, country: 'AT' } }],
  ])('changes with %s', (_label, change) => {
    expect(mrePropertyETag({ ...read, ...change }, sha)).not.toBe(mrePropertyETag(read, sha));
  });
});

describe('the no-op and the verification (rule 5 steps 5 and 8)', () => {
  it('holds when every field of the amendment has its value in the state', () => {
    expect(holdsAmendment(read, { type: 'apartment', name: 'Wohnung A' })).toBe(true);
    expect(holdsAmendment(read, { address: { ...ADDRESS } })).toBe(true);
  });

  it('compares the surface as a number, and none only with none', () => {
    expect(holdsAmendment(read, { surface: '70.250' })).toBe(true);
    expect(holdsAmendment(read, { surface: '70.2' })).toBe(false);
    expect(holdsAmendment(read, { surface: null })).toBe(false);
    expect(holdsAmendment({ ...read, surface: null }, { surface: null })).toBe(true);
  });

  it('compares the address key by key', () => {
    expect(holdsAmendment(read, { address: { ...ADDRESS, zipCode: '10117' } })).toBe(false);
    expect(changedFields(read, { address: { ...ADDRESS, zipCode: '10117' } })).toEqual(['address']);
  });

  it('names the fields that differ in the order of the rule, never price', () => {
    expect(changedFields(read, { address: { ...ADDRESS, city: 'Potsdam' }, name: 'Wohnung B', type: 'house', description: 'Synthetisch' })).toEqual([
      'type',
      'name',
      'address',
    ]);
  });
});

describe('the write (rule 3)', () => {
  it('holds only the fields that differ, the address whole', () => {
    const write = amendmentWrite(read, { type: 'house', name: 'Wohnung A', address: { ...ADDRESS, city: 'Potsdam' } });
    expect(write).toEqual({ type: 'house', address: { ...ADDRESS, city: 'Potsdam' } });
  });

  it('writes none as null', () => {
    expect(amendmentWrite(read, { surface: null })).toEqual({ surface: null });
  });
});

describe('the fingerprint (rule 5 step 3)', () => {
  it('is the path id and the normalised body', () => {
    expect(amendFingerprint(read.mrePropertyId, { surface: '70.50', name: 'X' })).toBe(amendFingerprint(read.mrePropertyId, { name: 'X', surface: '70.5' }));
    expect(amendFingerprint(read.mrePropertyId, { name: 'X' })).not.toBe(amendFingerprint('6512f0c2a1b2c3d4e5f60b02', { name: 'X' }));
    expect(amendFingerprint(read.mrePropertyId, { surface: null })).not.toBe(amendFingerprint(read.mrePropertyId, {}));
  });
});

describe('the cache observation (question 6)', () => {
  it('reads the state as HttpMreClient.listProperties would', () => {
    const at = new Date('2027-01-01T00:00:00Z');
    const seen = cacheObservation(read, at);
    expect(seen).toMatchObject({ kind: 'FOUND', observedAt: at, displayName: 'Wohnung A' });
    if (seen.kind !== 'FOUND') throw new Error('found');
    expect(seen.cachedAddress).toEqual({ street1: 'Musterweg 1', zipCode: '10115', city: 'Berlin', country: 'DE' });
    expect(seen.cachedSurface?.toString()).toBe('70.25');
    const empty = cacheObservation(
      { ...read, name: '', surface: '-1', address: { street1: '', street2: '', zipCode: '', city: '', state: '', country: '' } },
      at,
    );
    expect(empty).toMatchObject({ displayName: null, cachedAddress: null, cachedSurface: null });
  });
});

describe('the nine types (VC-X-91)', () => {
  it('are MRE’s eight and house', () => {
    expect(MRE_PROPERTY_TYPES).toEqual(['store', 'building', 'apartment', 'room', 'office', 'garage', 'parking', 'letterbox', 'house']);
  });
});
