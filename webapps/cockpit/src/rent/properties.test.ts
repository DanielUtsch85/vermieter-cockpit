import { describe, expect, it } from 'vitest';
import type { MreRealmProperty } from '../api/properties';
import { mrePropertyPagePath, occupancyText, propertyTypeText, surfaceText, visibleProperties } from './properties';

/** §37.10 rules 5 and 6 (VC-X-97): the labels, the search and the order of „Objekte“. Synthetic data. */
function property(overrides: Partial<MreRealmProperty>): MreRealmProperty {
  return {
    id: '64b7f0c2a1b2c3d4e5f60730',
    name: '',
    type: '',
    description: '',
    surface: null,
    price: null,
    address: [],
    status: null,
    occupantLabel: '',
    occupancyHistory: [],
    ...overrides,
  };
}

describe('the labels of „Objekte“', () => {
  it('„Art“: MRE’s types in German; an unknown type as MRE writes it (decision 8, `house` of VC-X-91); none „–“', () => {
    expect(['store', 'building', 'apartment', 'room', 'office', 'garage', 'parking', 'letterbox'].map(propertyTypeText)).toEqual([
      'Laden',
      'Gebäude',
      'Wohnung',
      'Zimmer',
      'Büro',
      'Garage',
      'Stellplatz',
      'Briefkasten',
    ]);
    expect(propertyTypeText('house')).toBe('house');
    expect(propertyTypeText('toString')).toBe('toString');
    expect(propertyTypeText('')).toBe('–');
  });

  it('„Fläche“ in m², „–“ without one', () => {
    expect(surfaceText(60.5)).toBe('60,5\u00a0m²');
    expect(surfaceText(1200)).toBe('1.200\u00a0m²');
    expect(surfaceText(null)).toBe('–');
  });

  it('„vermietet an <Name>“ or „frei“; an unknown status „–“', () => {
    expect(occupancyText({ status: 'occupied', occupantLabel: 'Erika Muster' })).toBe('vermietet an Erika Muster');
    expect(occupancyText({ status: 'occupied', occupantLabel: '' })).toBe('vermietet');
    expect(occupancyText({ status: 'vacant', occupantLabel: 'Alt' })).toBe('frei');
    expect(occupancyText({ status: null, occupantLabel: 'Alt' })).toBe('–');
  });

  it('„In MRE öffnen“: MRE’s property page of the Realm, its start page without the Realm’s name', () => {
    expect(mrePropertyPagePath('Bestand Ä/B', '64b7f0c2a1b2c3d4e5f60730')).toBe('/landlord/Bestand%20%C3%84%2FB/properties/64b7f0c2a1b2c3d4e5f60730');
    expect(mrePropertyPagePath(undefined, '64b7f0c2a1b2c3d4e5f60730')).toBe('/landlord');
    expect(mrePropertyPagePath('', '64b7f0c2a1b2c3d4e5f60730')).toBe('/landlord');
  });
});

describe('visibleProperties', () => {
  const list = [
    property({ id: '64b7f0c2a1b2c3d4e5f60733', name: 'Zweitwohnung', address: ['Hafenstraße 3', '00000 Teststadt'] }),
    property({ id: '64b7f0c2a1b2c3d4e5f60732', name: 'Äußere Garage' }),
    property({ id: '64b7f0c2a1b2c3d4e5f60731', name: 'Wohnung', occupantLabel: 'Erika Muster', description: 'Hafenblick' }),
  ];

  it('sorted by name (German order), then id', () => {
    expect(visibleProperties(list, '').map((p) => p.name)).toEqual(['Äußere Garage', 'Wohnung', 'Zweitwohnung']);
  });

  it('the search is over the name and the address only, never the Tenant or the description', () => {
    expect(visibleProperties(list, ' hafenstr ').map((p) => p.name)).toEqual(['Zweitwohnung']);
    expect(visibleProperties(list, 'wohnung').map((p) => p.name)).toEqual(['Wohnung', 'Zweitwohnung']);
    expect(visibleProperties(list, 'Erika')).toEqual([]);
    expect(visibleProperties(list, 'Hafenblick')).toEqual([]);
  });
});
