import { describe, expect, it } from 'vitest';
import type { MrePropertyDto } from '../api/mre-property-edit';
import {
  amendmentOf,
  contestedFields,
  formValuesOf,
  PROBLEM_FIELDS,
  rebasedValues,
  PROPERTY_FORM_PROBLEM_TEXTS,
  type PropertyFormValues,
} from './property-form';

/** The property editor's form (api-design.md §37.11 rules 3, 5 and 6; question 4): only changed fields, the backend's limits. */

const BASE: MrePropertyDto = {
  mrePropertyId: 'prop-1',
  type: 'apartment',
  name: 'Musterweg 1, Whg. 2',
  description: 'Dachgeschoss',
  surface: '71.5',
  price: '700',
  address: { street1: 'Musterweg 1', street2: '', zipCode: '12345', city: 'Musterstadt', state: '', country: 'Deutschland' },
};

/** The exact result of a submission that sends `amendment`: nothing more, nothing less. */
const sends = (amendment: Record<string, unknown>) => ({ ok: true, amendment, changed: Object.keys(amendment) });

const edit = (change: Partial<PropertyFormValues>, base: MrePropertyDto = BASE) => amendmentOf(base, { ...formValuesOf(base), ...change });

describe('formValuesOf', () => {
  it('the loaded state, the surface with a decimal comma; no price field', () => {
    const values = formValuesOf(BASE);
    expect(values).toEqual({ type: 'apartment', name: BASE.name, description: 'Dachgeschoss', surface: '71,5', address: BASE.address });
    expect(values).not.toHaveProperty('price');
  });

  it('an empty or unknown type preselects nothing; house is one of the nine', () => {
    expect(formValuesOf({ ...BASE, type: '' }).type).toBe('');
    expect(formValuesOf({ ...BASE, type: 'villa' }).type).toBe('');
    expect(formValuesOf({ ...BASE, type: 'house' }).type).toBe('house');
    expect(formValuesOf({ ...BASE, surface: null }).surface).toBe('');
  });
});

describe('amendmentOf: only what differs is sent', () => {
  it('the form as loaded sends nothing', () => {
    expect(edit({})).toEqual({ ok: true, amendment: {}, changed: [] });
  });

  it('one changed field is the whole body; price never', () => {
    expect(edit({ type: 'house' })).toEqual({ ok: true, amendment: { type: 'house' }, changed: ['type'] });
    expect(edit({ description: '' })).toEqual({ ok: true, amendment: { description: '' }, changed: ['description'] });
  });

  it('an unknown type of MRE left unchosen is not sent', () => {
    expect(edit({}, { ...BASE, type: 'villa' })).toEqual(sends({}));
    expect(edit({ type: 'house' }, { ...BASE, type: 'villa' })).toEqual(sends({ type: 'house' }));
  });

  it('the name is trimmed; spaces around a value of MRE left as shown are no change', () => {
    expect(edit({ name: '  Neu  ' })).toEqual(sends({ name: 'Neu' }));
    expect(edit({ name: ` ${BASE.name} ` })).toEqual(sends({}));
    expect(edit({}, { ...BASE, name: ' Mit Rand ' })).toEqual(sends({}));
  });

  it('name: required, at most 200 characters', () => {
    expect(edit({ name: '   ' })).toEqual({ ok: false, problems: ['NAME_MISSING'] });
    expect(edit({ name: 'x'.repeat(201) })).toEqual({ ok: false, problems: ['NAME_TOO_LONG'] });
    expect(edit({ name: 'x'.repeat(200) })).toEqual(sends({ name: 'x'.repeat(200) }));
  });

  it('description: as typed, at most 2000 characters', () => {
    expect(edit({ description: ' a ' })).toEqual(sends({ description: ' a ' }));
    expect(edit({ description: 'x'.repeat(2001) })).toEqual({ ok: false, problems: ['DESCRIPTION_TOO_LONG'] });
  });

  it('surface: comma or point, at most two decimals, empty for none, the same number is no change', () => {
    expect(edit({ surface: '80' })).toEqual(sends({ surface: '80' }));
    expect(edit({ surface: '80,25' })).toEqual(sends({ surface: '80.25' }));
    expect(edit({ surface: '' })).toEqual(sends({ surface: null }));
    expect(edit({ surface: '71,50' })).toEqual(sends({}));
    expect(edit({ surface: '71.5' })).toEqual(sends({}));
    expect(edit({ surface: '12' }, { ...BASE, surface: null })).toEqual(sends({ surface: '12' }));
    for (const bad of ['-1', '1,234', 'abc', '01', '1234567890']) expect(edit({ surface: bad })).toEqual({ ok: false, problems: ['SURFACE_INVALID'] });
  });

  it('a surface of MRE with more decimals, left as shown, is unchanged (edge case 5)', () => {
    expect(edit({}, { ...BASE, surface: '71.555' })).toEqual(sends({}));
  });

  it('address: whole when one line changed, each line trimmed; at most 200 per line', () => {
    expect(edit({ address: { ...BASE.address, city: ' Andersstadt ' } })).toEqual(sends({ address: { ...BASE.address, city: 'Andersstadt' } }));
    expect(edit({ address: { ...BASE.address, city: ' Musterstadt ' } })).toEqual(sends({}));
    expect(edit({ address: { ...BASE.address, street2: 'x'.repeat(201) } })).toEqual({ ok: false, problems: ['ADDRESS_TOO_LONG'] });
  });

  it('several problems at once, each with a German text and its field', () => {
    const result = edit({ name: '', surface: 'x', description: 'x'.repeat(2001) });
    expect(result).toEqual({ ok: false, problems: ['NAME_MISSING', 'DESCRIPTION_TOO_LONG', 'SURFACE_INVALID'] });
    for (const problem of Object.keys(PROBLEM_FIELDS) as (keyof typeof PROBLEM_FIELDS)[]) expect(PROPERTY_FORM_PROBLEM_TEXTS[problem]).toMatch(/\.$/);
  });
});

describe('rebasedValues (412 and „Übernehmen“, §37.11 rule 6)', () => {
  it('the user’s changes stay, every untouched field takes MRE’s value now; the next amendment is only the user’s', () => {
    const now: MrePropertyDto = { ...BASE, description: 'Von anderer Stelle', address: { ...BASE.address, city: 'Neustadt' } };
    const values = { ...formValuesOf(BASE), name: 'Neu' };
    const rebased = rebasedValues(BASE, values, now);
    expect(rebased).toEqual({ ...formValuesOf(now), name: 'Neu' });
    expect(amendmentOf(now, rebased)).toEqual({ ok: true, amendment: { name: 'Neu' }, changed: ['name'] });
  });

  it('a changed address line keeps the user’s whole address', () => {
    const now: MrePropertyDto = { ...BASE, address: { ...BASE.address, city: 'Neustadt' } };
    const values = { ...formValuesOf(BASE), address: { ...BASE.address, street2: 'Hinterhaus' } };
    expect(rebasedValues(BASE, values, now).address).toEqual({ ...BASE.address, street2: 'Hinterhaus' });
  });
});

describe('contestedFields (412, Entscheidung des Projektinhabers 2026-12-13)', () => {
  it('only a field the user and MRE both changed, to different values', () => {
    const now: MrePropertyDto = { ...BASE, name: 'MRE neu', description: 'MRE neu', surface: '80', address: { ...BASE.address, city: 'Neustadt' } };
    const values = { ...formValuesOf(BASE), name: 'Ich neu', surface: '80', type: 'house' as const, address: { ...BASE.address, city: ' Neustadt ' } };
    // name: both, different → marked; surface and address: both, same value → not; type: only the user; description: only MRE.
    expect(contestedFields(BASE, values, now)).toEqual(['name']);
    expect(contestedFields(BASE, formValuesOf(BASE), now)).toEqual([]);
  });
});
