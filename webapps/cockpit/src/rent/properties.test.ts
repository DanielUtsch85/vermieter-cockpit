import { describe, expect, it } from 'vitest';
import type { MreRealmProperty } from '../api/properties';
import {
  isNoWegProperty,
  mrePropertyPagePath,
  needsPropertyType,
  occupancyText,
  PROPERTY_TYPES,
  propertyTypeText,
  surfaceText,
  visibleProperties,
} from './properties';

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
  it('„Art“: the nine types in German, `house` as „Haus“ (§37.11 rule 7); an unknown type as MRE writes it; none „–“', () => {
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
    expect(propertyTypeText('house')).toBe('Haus');
    expect(propertyTypeText('villa')).toBe('villa');
    expect(propertyTypeText('toString')).toBe('toString');
    expect(propertyTypeText('')).toBe('–');
  });

  it('the nine types are the backend’s nine (§37.11 rule 5), each with a German label', () => {
    expect(PROPERTY_TYPES.map(([type]) => type).sort()).toEqual(
      ['apartment', 'building', 'garage', 'house', 'letterbox', 'office', 'parking', 'room', 'store'].sort(),
    );
  });

  it('„Art der Immobilie wählen“: an empty or unknown type; `house` and MRE’s eight are known (mutation 14)', () => {
    expect(needsPropertyType('')).toBe(true);
    expect(needsPropertyType('villa')).toBe(true);
    expect(needsPropertyType('toString')).toBe(true);
    expect(needsPropertyType('house')).toBe(false);
    expect(PROPERTY_TYPES.every(([type]) => !needsPropertyType(type))).toBe(true);
  });

  it('„Kein WEG-Objekt“: a house only, never a „Wohnung“ or another type (mutation 15)', () => {
    expect(isNoWegProperty('house')).toBe(true);
    expect(PROPERTY_TYPES.filter(([type]) => isNoWegProperty(type)).map(([type]) => type)).toEqual(['house']);
    expect(isNoWegProperty('')).toBe(false);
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
