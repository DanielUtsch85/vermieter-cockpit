// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json } from '../../api/fetch.test-support';
import { AREAS, MENU_AREAS, parseRoute, taxCheckPath, taxYearPath } from '../../routing';
import { loadTaxFixtures, NORA, PROPERTY, view, YEAR, type TaxFixtures } from '../../taxes/fixtures.test-support';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { settle } from '../financing/financing.test-support';
import { pageText, steuernArea } from './taxes.test-support';

/**
 * The paths and refusals of „Steuern“, code PR 1 (VC-X-131 rule 1, the edge cases; tests 5 and 10): a malformed path is
 * not found without a request, each refusal of the view in its words, an answer of another property, year or owner is
 * never shown, and the choice of property and year (decided question 11). Synthetic data only.
 */

const VIEW = `GET /api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`;
const steuern = AREAS.find((a) => a.id === 'steuern');
let f: TaxFixtures;

beforeAll(async () => {
  f = await loadTaxFixtures();
});
beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

const viewCalls = (calls: readonly { url: string }[]) => calls.filter((c) => c.url.includes('/tax-years/'));

describe('the paths (rule 1, test 5)', () => {
  it('`/steuern` is the choice, `/steuern/{id}/{year}` the view, `/steuern/erwerbe/{id}` the 15 % check; a malformed id, a year outside 2000–2100 or another segment is not found', () => {
    // After „Erwerbe“, with its menu entry since code PR 3 (decided question 2).
    expect(AREAS.at(-1)).toBe(steuern);
    expect(AREAS.at(-2)?.id).toBe('erwerbe');
    expect(steuern?.label).toBe('Steuern');
    expect(steuern?.menu).toBeUndefined();
    expect(MENU_AREAS.at(-1)).toBe(steuern);
    expect(steuern?.available).toBe(
      'Steuerjahressicht je Objekt und Eigentümer lesen, Posten einordnen, Änderungen zur Kenntnis nehmen und die 15 %-Prüfung je Erwerb, ohne AfA',
    );
    const base = `/cockpit/r/${REALM_A}/steuern`;
    expect(parseRoute(base)).toMatchObject({ kind: 'area', area: steuern });
    expect(parseRoute(`${base}/${PROPERTY.toUpperCase()}/2025`)).toMatchObject({ kind: 'area', taxPropertyId: PROPERTY, taxYear: 2025 });
    expect(parseRoute(`${base}/${PROPERTY}/2000`)).toMatchObject({ taxYear: 2000 });
    expect(parseRoute(`${base}/${PROPERTY}/2100`)).toMatchObject({ taxYear: 2100 });
    // Code PR 3 (rule 9): the 15 % check, its id lower-cased; never a year with it.
    expect(parseRoute(`${base}/erwerbe/${PROPERTY.toUpperCase()}`)).toEqual({ kind: 'area', realmId: REALM_A, area: steuern, taxAcquisitionId: PROPERTY });
    expect(taxCheckPath(REALM_A, PROPERTY)).toBe(`${base}/erwerbe/${PROPERTY}`);
    for (const bad of [
      `${base}/kein-objekt/2025`,
      `${base}/${PROPERTY}/1999`,
      `${base}/${PROPERTY}/2101`,
      `${base}/${PROPERTY}/20x5`,
      `${base}/${PROPERTY}/02025`,
      `${base}/${PROPERTY}`,
      `${base}/${PROPERTY}/2025/mehr`,
      `${base}/erwerbe`,
      `${base}/erwerbe/abc`,
      `${base}/erwerbe/${PROPERTY}/2025`,
    ]) {
      expect(parseRoute(bad), bad).toEqual({ kind: 'notFound' });
    }
  });

  it('a malformed `eigentuemer` shows „Seite nicht gefunden“ and sends no read of the view', async () => {
    const { calls } = steuernArea({}, `${taxYearPath(REALM_A, PROPERTY, YEAR)}?eigentuemer=nicht-gueltig`);
    expect(await screen.findByText('Seite nicht gefunden')).toBeTruthy();
    await settle();
    expect(viewCalls(calls)).toEqual([]);
  });
});

describe('the refusals of the view (edge cases, test 5)', () => {
  const at = async (answer: () => Response, owner?: string) => {
    const area = steuernArea({ [VIEW]: [answer] }, taxYearPath(REALM_A, PROPERTY, YEAR, owner));
    await screen.findByRole('alert');
    await settle();
    return area;
  };

  it('`404`: „Objekt nicht gefunden.“', async () => {
    await at(() => envelope(404, 'NOT_FOUND'));
    expect(screen.getByRole('alert').textContent).toBe('Objekt nicht gefunden.');
  });

  it('`404` with details.ownerPartyId: „Diese Person ist nicht bekannt.“ with the link to the property level', async () => {
    await at(() => envelope(404, 'NOT_FOUND', { ownerPartyId: NORA }), NORA);
    expect(screen.getByRole('alert').textContent).toContain('Diese Person ist nicht bekannt.');
    expect(screen.getAllByRole('link', { name: 'Zur Sicht des Objekts' }).map((a) => a.getAttribute('href'))).toContain(taxYearPath(REALM_A, PROPERTY, YEAR));
  });

  it('`422 NOT_AN_OWNER_IN_YEAR`: „{Name} ist {year} nicht Eigentümer dieses Objekts.“ with the link to the property level', async () => {
    await at(() => envelope(422, 'NOT_AN_OWNER_IN_YEAR', { ownerPartyId: NORA, year: YEAR }), NORA);
    await screen.findByText(/Nora Nehmer ist 2025/);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Nora Nehmer ist 2025 nicht Eigentümer dieses Objekts.');
    expect(alert.querySelector('a')?.getAttribute('href')).toBe(taxYearPath(REALM_A, PROPERTY, YEAR));
  });

  it('`409 TAX_YEAR_TOO_LARGE`: the limit and the count in words, no figure and no partial sum', async () => {
    await at(() => envelope(409, 'CONFLICT', { reason: 'TAX_YEAR_TOO_LARGE', itemCount: 5001, limit: 5000, pagedList: '/api/v1/x' }));
    expect(screen.getByRole('alert').textContent).toBe('Dieses Jahr hat mehr als 5000 Posten (5001); die Gesamtsicht ist nicht verfügbar.');
    expect(pageText()).not.toMatch(/\d,\d{2}\s€/);
  });

  it('an answer of another year, property, owner or level is refused with a technical error, never its figures (test 10)', async () => {
    for (const [overrides, owner] of [
      [{ year: YEAR + 1 }, undefined],
      [{ propertyReferenceId: NORA }, undefined],
      [{ level: 'OWNER' }, undefined],
      [{ ownerPartyId: NORA, level: 'OWNER' }, undefined],
      [{ ownerPartyId: PROPERTY, level: 'OWNER' }, NORA],
    ] as const) {
      const foreign = view(f, { ownerPartyId: owner ?? null, overrides });
      await at(() => json(200, foreign), owner);
      expect(screen.getByRole('alert').textContent).toContain('Unerwartete Antwort');
      expect(screen.queryByRole('heading', { name: 'Stand des Jahres' })).toBeNull();
      expect(pageText()).not.toContain('911,11');
      cleanup();
    }
  });
});

describe('the choice of property and year (rule 1, decided question 11)', () => {
  it('lists the properties, proposes the previous calendar year in Berlin and opens the property level of the year chosen', async () => {
    const { calls } = steuernArea({ [VIEW]: [() => json(200, view(f))] }, `/cockpit/r/${REALM_A}/steuern`);
    const select = await screen.findByLabelText('Objekt');
    expect(screen.getByLabelText<HTMLInputElement>('Jahr').value).toBe('2025');
    expect(viewCalls(calls)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Steuerjahr anzeigen' }));
    expect(screen.getByRole('alert').textContent).toBe('Bitte ein Objekt wählen.');
    fireEvent.change(select, { target: { value: PROPERTY } });
    fireEvent.change(screen.getByLabelText('Jahr'), { target: { value: '1999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Steuerjahr anzeigen' }));
    expect(screen.getByRole('alert').textContent).toBe('Bitte ein Jahr von 2000 bis 2100 angeben.');
    fireEvent.change(screen.getByLabelText('Jahr'), { target: { value: '2025' } });
    fireEvent.click(screen.getByRole('button', { name: 'Steuerjahr anzeigen' }));
    expect(window.location.pathname).toBe(taxYearPath(REALM_A, PROPERTY, YEAR));
  });

  it('„Vorjahr“ and „Folgejahr“ keep the level; the field takes 2000–2100 only', async () => {
    const owner = view(f, { ownerPartyId: NORA });
    steuernArea({ [VIEW]: [() => json(200, owner)] }, taxYearPath(REALM_A, PROPERTY, YEAR, NORA));
    await screen.findByRole('heading', { name: 'Stand des Jahres' });
    expect(screen.getByRole('link', { name: 'Vorjahr' }).getAttribute('href')).toBe(taxYearPath(REALM_A, PROPERTY, YEAR - 1, NORA));
    expect(screen.getByRole('link', { name: 'Folgejahr' }).getAttribute('href')).toBe(taxYearPath(REALM_A, PROPERTY, YEAR + 1, NORA));
    const field = screen.getByRole('textbox', { name: 'Jahr' });
    fireEvent.change(field, { target: { value: '2101' } });
    fireEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
    expect(screen.getByRole('alert').textContent).toBe('Bitte ein Jahr von 2000 bis 2100 angeben.');
  });
});
