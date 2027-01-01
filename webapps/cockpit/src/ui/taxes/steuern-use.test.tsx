// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { json, type Call } from '../../api/fetch.test-support';
import { taxYearPath } from '../../routing';
import {
  acknowledgement,
  AUDIT_RECORD,
  FINGERPRINT,
  loadTaxFixtures,
  NORA,
  PROPERTY,
  reducedPeriod,
  STATEMENT,
  usePeriod,
  view,
  YEAR,
  type TaxFixtures,
} from '../../taxes/fixtures.test-support';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { settle } from '../financing/financing.test-support';
import { pageText, steuernArea } from './taxes.test-support';

/**
 * „Nutzung im Jahr“ in the tax-year view (taxation.md §58ZA, VC-X-134 code PR 2, tests 1–7, 12 and 15; mutations 1, 2,
 * 6, 7 and 8): the block `use` as the backend's own `taxYearDto` builds it, the use flags with their sentences (T20–T26,
 * T23a), the line of a final year (T30, T31) and the change kinds (T40, T41). Synthetic data only; the ratio, percent
 * and share of the reduced-rent period deliberately do not fit its rents.
 */

const VIEW = `GET /api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`;
const ACKS = `/api/v1/property-references/${PROPERTY}/tax-years/${YEAR}/acknowledgements`;
let f: TaxFixtures;

beforeAll(async () => {
  f = await loadTaxFixtures();
});
beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

interface UseOptions {
  readonly use?: Record<string, unknown>;
  readonly flags?: readonly Record<string, unknown>[];
  readonly open?: readonly { code: string; count: number }[];
  readonly info?: readonly { code: string; count: number }[];
  readonly final?: boolean;
  readonly ownerPartyId?: string;
  readonly routes?: Record<string, (() => Response)[]>;
}

const block = (overrides: Record<string, unknown> = {}) => ({
  statementId: STATEMENT,
  periods: [usePeriod()],
  uncovered: [],
  ruleVersion: 'DE_REDUCED_RENT@1',
  ...overrides,
});

async function show(options: UseOptions = {}) {
  const answer = view(f, {
    ...(options.ownerPartyId === undefined ? {} : { ownerPartyId: options.ownerPartyId }),
    yearFlags: options.flags ?? [],
    overrides: {
      use: block(options.use),
      review: {
        final: options.final === true,
        open: options.open ?? [],
        info: options.info ?? [],
        reviewStates: { SUGGESTED: 0, USER_CONFIRMED: 0, ADVISOR_CONFIRMED: 0, NEEDS_REVIEW: 0 },
      },
    },
  });
  const area = steuernArea(
    { [VIEW]: Array.from({ length: 3 }, () => () => json(200, answer)), ...options.routes },
    taxYearPath(REALM_A, PROPERTY, YEAR, options.ownerPartyId),
  );
  await screen.findByRole('heading', { name: 'Nutzung im Jahr', level: 2 });
  await settle();
  return { ...area, answer };
}

const section = (name: string) => screen.getByRole('region', { name });
const textOf = (element: Element | null | undefined) => (element?.textContent ?? '').replace(/\u00a0/g, ' ');
const nutzung = () => textOf(section('Nutzung im Jahr'));
const periods = () =>
  within(section('Nutzung im Jahr'))
    .getAllByRole('listitem')
    .filter((li) => li.closest('ul')?.getAttribute('aria-label') === 'Zeiträume der Nutzung');
const yearFlags = () => textOf(within(section('Stand des Jahres')).getByRole('list', { name: 'Hinweise zum Jahr' }));
const flagItem = (code: string) =>
  within(within(section('Stand des Jahres')).getByRole('list', { name: 'Hinweise zum Jahr' }))
    .getAllByRole('listitem')
    .find((li) => li.textContent?.includes(code));

const REDUCED = { from: `${YEAR}-07-01`, until: `${YEAR}-12-31` };
const FIRST_HALF = { from: `${YEAR}-01-01`, until: `${YEAR}-06-30` };

describe('the block „Nutzung im Jahr“ as sent (test 1)', () => {
  it('after „Stand des Jahres“: each period with its dates, days and use; on REDUCED_RENT the rents, basis, ratio n/d with ratioPercent, band, tier, forecast', async () => {
    await show({ use: { periods: [usePeriod({ ...FIRST_HALF, days: 181 }), reducedPeriod(f)] } });
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.slice(0, 3)).toEqual(['Stand des Jahres', 'Nutzung im Jahr', 'Ergebnis']);
    expect(nutzung()).toContain(
      'Hier geben Sie an, wie das Objekt in diesem Jahr genutzt wurde. Die Angabe gilt für das ganze Objekt und alle Eigentümer; DE leitet sie nicht aus Mieten, Verträgen oder MRE ab.',
    );
    const [full, reduced] = periods().map(textOf);
    expect(full).toBe(`01.01.${YEAR} bis 30.06.${YEAR} · 181 Tage · voll vermietet`);
    expect(reduced).toContain(`01.07.${YEAR} bis 31.12.${YEAR} · 184 Tage · verbilligt vermietet`);
    expect(reduced).toContain('Vereinbarte Warmmiete je Monat (Kaltmiete und Betriebskosten, die der Mieter zahlt)600,00 €');
    expect(reduced).toContain('Ortsübliche Warmmiete je Monat (Kaltmiete und umlagefähige Betriebskosten)1.000,00 €');
    expect(reduced).toContain('Grundlage der ortsüblichen MieteMietspiegel');
    expect(reduced).toContain('Verhältnis 5/12 (41,67 %)');
    expect(reduced).toContain('Bereich: unter 50 %');
    expect(reduced).toContain('Stufe laut Regel von DE: anteilig');
    expect(reduced).toContain('Totalüberschussprognose (Ihre Angabe): keine Angabe');
    expect(nutzung()).toContain('Regel DE_REDUCED_RENT@1');
    expect(nutzung()).not.toContain('Für 2025 gibt es noch keine Angabe zur Nutzung.');
  });

  it('band and tier null read T7, ruleVersion null T11; the other bands, tiers and forecasts in words; unknown codes as sent', async () => {
    await show({
      use: {
        ruleVersion: null,
        periods: [
          reducedPeriod(f, { ...FIRST_HALF, band: null, tier: null, forecast: 'POSITIVE' }),
          reducedPeriod(f, { band: 'FORECAST_DECIDES', tier: 'FULL', forecast: 'NEGATIVE' }),
        ],
      },
    });
    const [none, decides] = periods().map(textOf);
    expect(none).toContain('keine Stufe: für dieses Jahr hat DE keine Regel zur verbilligten Vermietung');
    expect(none).not.toContain('Bereich:');
    expect(none).toContain('Totalüberschussprognose (Ihre Angabe): positiv');
    expect(decides).toContain('Bereich: 50 % bis unter 66 %');
    expect(decides).toContain('Stufe laut Regel von DE: voll');
    expect(decides).toContain('Totalüberschussprognose (Ihre Angabe): negativ');
    expect(nutzung()).toContain('Für dieses Jahr hat DE keine Regel zur verbilligten Vermietung; klären Sie die Behandlung mit Ihrer Kanzlei.');
    expect(nutzung()).not.toContain('Regel DE_REDUCED_RENT');
    cleanup();
    await show({ use: { periods: [reducedPeriod(f, { band: 'FROM_66', tier: 'FULL' }), usePeriod({ ...FIRST_HALF, use: 'VACANT' })] } });
    expect(periods().map(textOf)[0]).toContain('Bereich: ab 66 %');
    expect(periods().map(textOf)[1]).toContain('leer stehend');
    cleanup();
    await show({
      use: {
        periods: [
          usePeriod({ ...FIRST_HALF, use: 'OWN_USE_OR_FREE', share: { numerator: '0', denominator: '1' } }),
          reducedPeriod(f, { use: 'REDUCED_RENT', localRentBasis: 'NEUE_BASIS', band: 'NEUER_BEREICH', tier: 'NEUE_STUFE' }),
        ],
      },
    });
    expect(periods().map(textOf)[0]).toContain('selbstgenutzt / unentgeltlich überlassen');
    const unknown = periods().map(textOf)[1];
    expect(unknown).toContain('Grundlage der ortsüblichen MieteNEUE_BASIS');
    expect(unknown).toContain('Bereich: NEUER_BEREICH');
    expect(unknown).toContain('Stufe laut Regel von DE: NEUE_STUFE');
    cleanup();
    await show({ use: { periods: [usePeriod({ use: 'NEUE_NUTZUNG' })] } });
    expect(textOf(periods()[0])).toContain('· NEUE_NUTZUNG');
  });

  it('at the owner level the same block, read only with T50 (test 12): no „Nutzung angeben“, no „Ungültig setzen“', async () => {
    await show({ ownerPartyId: NORA, use: { periods: [usePeriod({ ...FIRST_HALF, days: 181 }), reducedPeriod(f)] } });
    expect(nutzung()).toContain('Die Nutzung gilt für das ganze Objekt. Angeben und ungültig setzen können Sie sie in der Sicht des Objekts.');
    expect(textOf(periods()[1])).toContain('Verhältnis 5/12 (41,67 %)');
    expect(screen.queryByRole('button', { name: 'Nutzung angeben' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
    expect(nutzung()).not.toContain('Nicht änderbar');
    expect(within(section('Nutzung im Jahr')).getByRole('button', { name: 'Angaben anzeigen' })).toBeTruthy();
    cleanup();
    await show({ ownerPartyId: NORA, use: { statementId: null, periods: [], uncovered: [{ from: `${YEAR}-01-01`, until: `${YEAR}-12-31`, days: 365 }] } });
    expect(screen.queryByRole('button', { name: 'Nutzung angeben' })).toBeNull();
    expect(nutzung()).toContain(`Ohne Angabe: 01.01.${YEAR} bis 31.12.${YEAR} (365 Tage) – zu prüfen`);
  });
});

describe('what the browser never computes (test 4, mutation 1)', () => {
  it('a ratio, percent and share that do not fit the rents are shown as sent', async () => {
    await show({
      use: { periods: [reducedPeriod(f)] },
      flags: [
        {
          code: 'USE_REDUCTION_NOT_APPLIED',
          details: { periods: [{ ...REDUCED, use: 'REDUCED_RENT', tier: 'PARTIAL', ratio: { numerator: '5', denominator: '12' } }] },
        },
      ],
      open: [{ code: 'USE_REDUCTION_NOT_APPLIED', count: 1 }],
    });
    const text = textOf(periods()[0]);
    expect(text).toContain('Verhältnis 5/12 (41,67 %)');
    expect(text).toContain('Anteil laut Regel von DE: 5/12 – nicht angewendet');
    // 600,00 € of 1.000,00 € would be 3/5 and 60 %: never shown.
    expect(text).not.toMatch(/3\/5|60,00 %|60 %/);
  });
});

describe('„nicht angewendet“ exactly at the periods the flag lists (test 2, mutation 8)', () => {
  it('T9 at the listed period only, T10 below the periods with the flag; without the flag neither', async () => {
    const listed = { ...FIRST_HALF, use: 'REDUCED_RENT', tier: 'PARTIAL', ratio: { numerator: '1', denominator: '3' } };
    await show({
      use: {
        periods: [
          reducedPeriod(f, {
            ...FIRST_HALF,
            days: 181,
            share: { numerator: '1', denominator: '3' },
            ratio: { numerator: '1', denominator: '3' },
            ratioPercent: '33.33',
          }),
          reducedPeriod(f, { band: 'FROM_66', tier: 'FULL', share: { numerator: '1', denominator: '1' } }),
        ],
      },
      flags: [{ code: 'USE_REDUCTION_NOT_APPLIED', details: { periods: [listed] } }],
      open: [{ code: 'USE_REDUCTION_NOT_APPLIED', count: 1 }],
    });
    const [first, second] = periods().map(textOf);
    expect(first).toContain('Anteil laut Regel von DE: 1/3 – nicht angewendet');
    expect(second).not.toContain('nicht angewendet');
    const hint =
      'DE kürzt die Werbungskosten, auch AfA und Schuldzinsen, nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat. Bis dahin stehen sie ungekürzt in der Sicht, und das Jahr bleibt vorläufig.';
    expect(nutzung()).toContain(hint);
    cleanup();
    await show({ use: { periods: [reducedPeriod(f, { share: { numerator: '5', denominator: '12' } })] } });
    expect(nutzung()).not.toContain('nicht angewendet');
    expect(nutzung()).not.toContain(hint);
  });
});

describe('the uncovered days (test 3, mutations 2 and 7)', () => {
  it('each run with „zu prüfen“ and T13, never in error colour; the year „Vorläufig“, never „Keine offenen Punkte …“; no statement T2', async () => {
    await show({
      use: {
        statementId: null,
        periods: [],
        uncovered: [
          { from: `${YEAR}-01-01`, until: `${YEAR}-03-31`, days: 90 },
          { from: `${YEAR}-10-01`, until: `${YEAR}-12-31`, days: 92 },
        ],
      },
      flags: [
        {
          code: 'USE_STATUS_MISSING',
          details: {
            uncovered: [
              { from: `${YEAR}-01-01`, until: `${YEAR}-03-31` },
              { from: `${YEAR}-10-01`, until: `${YEAR}-12-31` },
            ],
          },
        },
      ],
      open: [{ code: 'USE_STATUS_MISSING', count: 1 }],
    });
    expect(nutzung()).toContain(`Für ${YEAR} gibt es noch keine Angabe zur Nutzung.`);
    const runs = within(section('Nutzung im Jahr')).getByRole('list', { name: 'Tage ohne Angabe' });
    expect([...runs.querySelectorAll('li')].map(textOf)).toEqual([
      `Ohne Angabe: 01.01.${YEAR} bis 31.03.${YEAR} (90 Tage) – zu prüfen`,
      `Ohne Angabe: 01.10.${YEAR} bis 31.12.${YEAR} (92 Tage) – zu prüfen`,
    ]);
    for (const li of runs.querySelectorAll('li')) expect(li.className).not.toMatch(/danger/);
    expect(runs.closest('[class*="danger"]')).toBeNull();
    expect(nutzung()).toContain(
      'Für diese Tage stehen die Werbungskosten ungekürzt in der Sicht. Das Jahr bleibt vorläufig, bis Sie die Nutzung für jeden Tag mit Eigentum angeben.',
    );
    const state = section('Stand des Jahres');
    expect(within(state).getByText('Vorläufig')).toBeTruthy();
    expect([...within(state).getByRole('list', { name: 'Offene Punkte' }).querySelectorAll(':scope > li')].map((li) => li.textContent)).toEqual([
      'Nutzung im Jahr: zu prüfen (1)',
    ]);
    expect(pageText()).not.toContain('Keine offenen Punkte');
    expect(pageText()).not.toContain('Nutzung im Jahr laut Ihrer Angabe');
  });
});

describe('the use flags (test 5; ui-guide §6.13 T20–T26, T23a)', () => {
  it('USE_STATUS_MISSING: label, code, level, the sentence with its runs; without runs the other variant', async () => {
    await show({
      use: {
        statementId: STATEMENT,
        periods: [usePeriod({ from: `${YEAR}-04-01`, days: 275 })],
        uncovered: [{ from: `${YEAR}-01-01`, until: `${YEAR}-03-31`, days: 90 }],
      },
      flags: [{ code: 'USE_STATUS_MISSING', details: { uncovered: [{ from: `${YEAR}-01-01`, until: `${YEAR}-03-31` }] } }],
      open: [{ code: 'USE_STATUS_MISSING', count: 1 }],
    });
    const flag = textOf(flagItem('USE_STATUS_MISSING'));
    expect(flag).toContain('Nutzung im Jahr: zu prüfen USE_STATUS_MISSING (offen)');
    expect(flag).toContain(
      `Für 01.01.${YEAR} bis 31.03.${YEAR} fehlt die Angabe, wie das Objekt genutzt wurde; die Werbungskosten dieser Tage stehen ungekürzt in der Sicht, und das Jahr bleibt vorläufig. Geben Sie unter „Nutzung im Jahr“ an, ob das Objekt voll vermietet, verbilligt vermietet, selbstgenutzt oder unentgeltlich überlassen war oder leer stand.`,
    );
    expect(flag).not.toContain('Hinweis von DE');
    cleanup();
    await show({
      use: { statementId: null, periods: [], uncovered: [] },
      flags: [{ code: 'USE_STATUS_MISSING', details: { uncovered: [] } }],
      open: [{ code: 'USE_STATUS_MISSING', count: 1 }],
    });
    expect(yearFlags()).toContain(
      'Für dieses Jahr gibt es keine Angabe zur Nutzung; das Jahr bleibt vorläufig. Geben Sie die Nutzung unter „Nutzung im Jahr“ an.',
    );
  });

  it('USE_REDUCTION_NOT_APPLIED: T22 also under „Vorläufig“, T23 with its periods; with ruleVersion null T23’s variant only for all-REDUCED_RENT periods, else T23a', async () => {
    const periodsOf = (...uses: string[]) =>
      uses.map((use, i) => ({
        ...(i === 0 ? FIRST_HALF : REDUCED),
        use,
        tier: null,
        ratio: use === 'REDUCED_RENT' ? { numerator: '1', denominator: '3' } : null,
      }));
    const variant =
      'Für dieses Jahr hat DE keine Regel zur verbilligten Vermietung; DE kürzt nichts, und das Jahr bleibt vorläufig. Klären Sie die Behandlung mit Ihrer Kanzlei.';
    const t23a =
      'Für dieses Jahr hat DE keine Regel nach § 21 Abs. 2 EStG; DE kürzt die Werbungskosten nicht, auch nicht für die Zeiträume, in denen das Objekt nach Ihrer Angabe selbstgenutzt oder unentgeltlich überlassen war, und das Jahr bleibt vorläufig. Klären Sie die Behandlung mit Ihrer Kanzlei.';
    await show({
      flags: [{ code: 'USE_REDUCTION_NOT_APPLIED', details: { periods: periodsOf('REDUCED_RENT', 'OWN_USE_OR_FREE') } }],
      open: [{ code: 'USE_REDUCTION_NOT_APPLIED', count: 1 }],
    });
    const open = [...within(section('Stand des Jahres')).getByRole('list', { name: 'Offene Punkte' }).querySelectorAll(':scope > li')].map(
      (li) => li.textContent,
    );
    expect(open).toEqual(['Kürzung nach § 21 Abs. 2 EStG nicht angewendet (1)']);
    const flag = textOf(flagItem('USE_REDUCTION_NOT_APPLIED'));
    expect(flag).toContain('Kürzung nach § 21 Abs. 2 EStG nicht angewendet USE_REDUCTION_NOT_APPLIED (offen)');
    expect(flag).toContain(
      `Nach Ihrer Angabe zur Nutzung liegt der Anteil laut Regel von DE für 01.01.${YEAR} bis 30.06.${YEAR}, 01.07.${YEAR} bis 31.12.${YEAR} unter 1. DE kürzt die Werbungskosten, auch AfA und Schuldzinsen, nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat; bis dahin stehen sie ungekürzt in der Sicht, und das Jahr bleibt vorläufig. Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.`,
    );
    // The flag's details as given (rule 6 of VC-X-131).
    expect(flag).toContain('periods[{');
    cleanup();
    // Question 11, case 1: every listed period REDUCED_RENT.
    await show({
      use: { ruleVersion: null },
      flags: [{ code: 'USE_REDUCTION_NOT_APPLIED', details: { periods: periodsOf('REDUCED_RENT', 'REDUCED_RENT') } }],
      open: [{ code: 'USE_REDUCTION_NOT_APPLIED', count: 1 }],
    });
    expect(yearFlags()).toContain(variant);
    expect(yearFlags()).not.toContain(t23a);
    expect(yearFlags()).not.toContain('Nach Ihrer Angabe zur Nutzung liegt der Anteil');
    cleanup();
    // Question 11, case 2: one period OWN_USE_OR_FREE.
    await show({
      use: { ruleVersion: null },
      flags: [{ code: 'USE_REDUCTION_NOT_APPLIED', details: { periods: periodsOf('REDUCED_RENT', 'OWN_USE_OR_FREE') } }],
      open: [{ code: 'USE_REDUCTION_NOT_APPLIED', count: 1 }],
    });
    expect(yearFlags()).toContain(t23a);
    expect(yearFlags()).not.toContain(variant);
  });

  it('USE_REDUCED_RENT and USE_VACANT: informative, T24–T26 with their periods; T25’s addition only with FORECAST_DECIDES and no forecast', async () => {
    const reducedFlag = (forecast: string | null) => ({
      code: 'USE_REDUCED_RENT',
      details: { periods: [{ ...REDUCED, ratio: { numerator: '3', denominator: '5' }, tier: 'PARTIAL', forecast }] },
    });
    const addition =
      'Im Bereich von 50 % bis unter 66 % gilt nach der Regel von DE die Stufe „voll“ nur mit Ihrer Angabe einer positiven Totalüberschussprognose mit Beleg, sonst „anteilig“; DE rechnet die Prognose nicht.';
    await show({
      use: { periods: [usePeriod({ ...FIRST_HALF, use: 'VACANT', days: 181 }), reducedPeriod(f, { band: 'FORECAST_DECIDES' })] },
      flags: [reducedFlag(null), { code: 'USE_VACANT', details: { periods: [FIRST_HALF] } }],
      info: [
        { code: 'USE_REDUCED_RENT', count: 1 },
        { code: 'USE_VACANT', count: 1 },
      ],
    });
    const reduced = textOf(flagItem('USE_REDUCED_RENT'));
    expect(reduced).toContain('Verbilligte Vermietung USE_REDUCED_RENT (Information)');
    expect(reduced).toContain(
      `Für 01.07.${YEAR} bis 31.12.${YEAR} ist das Objekt nach Ihrer Angabe verbilligt vermietet; Verhältnis und Stufe stehen unter „Nutzung im Jahr“. DE kürzt die Werbungskosten nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat. ${addition}`,
    );
    const vacant = textOf(flagItem('USE_VACANT'));
    expect(vacant).toContain('Leerstand USE_VACANT (Information)');
    expect(vacant).toContain(
      `Für 01.01.${YEAR} bis 30.06.${YEAR} stand das Objekt nach Ihrer Angabe leer; DE zieht die Werbungskosten dieser Tage ab. Das setzt voraus, dass Sie das Objekt vermieten wollten; das prüft DE nicht. Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.`,
    );
    cleanup();
    await show({ use: { periods: [reducedPeriod(f, { band: 'FORECAST_DECIDES', forecast: 'POSITIVE' })] }, flags: [reducedFlag('POSITIVE')] });
    expect(yearFlags()).toContain('ist das Objekt nach Ihrer Angabe verbilligt vermietet');
    expect(yearFlags()).not.toContain(addition);
    cleanup();
    await show({ use: { periods: [reducedPeriod(f, { band: 'BELOW_HALF' })] }, flags: [reducedFlag(null)] });
    expect(yearFlags()).not.toContain(addition);
  });

  it('a use flag without values in its details shows its label and code, the sentence without them; T27 is not built', async () => {
    await show({
      flags: [
        { code: 'USE_VACANT', details: null },
        { code: 'USE_OWN_OR_FREE', details: { periods: [FIRST_HALF] } },
      ],
    });
    const vacant = textOf(flagItem('USE_VACANT'));
    expect(vacant).toBe('Leerstand USE_VACANT');
    // USE_OWN_OR_FREE (T27) comes with code PR 3: until then its code with „Hinweis von DE“.
    expect(textOf(flagItem('USE_OWN_OR_FREE'))).toContain('USE_OWN_OR_FREE Hinweis von DE');
    expect(yearFlags()).not.toContain('Selbstnutzung oder unentgeltliche Überlassung');
  });
});

describe('the line of a final year replaces NOT_CHECKED_21_2 (test 6, mutations 2 and 6)', () => {
  it('final: T30 with every period’s use and dates as sent, never the old sentence; without periods T31; provisional: neither', async () => {
    await show({ final: true, use: { periods: [usePeriod({ ...FIRST_HALF, days: 181 }), usePeriod({ ...REDUCED, days: 184, use: 'VACANT' })] } });
    const state = textOf(section('Stand des Jahres'));
    expect(state).toContain('Keine offenen Punkte nach den Regeln von DE');
    expect(state).toContain(
      `Nutzung im Jahr laut Ihrer Angabe: voll vermietet vom 01.01.${YEAR} bis 30.06.${YEAR}; leer stehend vom 01.07.${YEAR} bis 31.12.${YEAR}. DE prüft diese Angabe nicht.`,
    );
    expect(pageText()).not.toContain('Nicht von DE geprüft');
    expect(pageText()).not.toContain('verbilligte oder unentgeltliche Überlassung (§ 21 Abs. 2 EStG)');
    cleanup();
    await show({ final: true, use: { periods: [] } });
    expect(textOf(section('Stand des Jahres'))).toContain('Für dieses Jahr gibt es keine Angabe zur Nutzung.');
    cleanup();
    await show({ final: false, open: [{ code: 'USE_REDUCTION_NOT_APPLIED', count: 1 }] });
    expect(pageText()).not.toContain('Nutzung im Jahr laut Ihrer Angabe');
    expect(pageText()).not.toContain('Keine offenen Punkte');
    expect(within(section('Stand des Jahres')).getByText('Vorläufig')).toBeTruthy();
  });
});

describe('the change kinds of the use statements (test 7)', () => {
  const useChange = (kind: string) => ({
    code: 'ATTRIBUTION_INPUT_CHANGED',
    details: [
      {
        kind,
        entityType: 'UseStatement',
        entityId: STATEMENT,
        useStatementId: STATEMENT,
        taxYear: YEAR,
        auditRecordId: AUDIT_RECORD,
        amendedAt: '2026-03-01T08:00:00.000Z',
        changeFingerprint: FINGERPRINT,
        acknowledgement: null,
        items: [],
      },
    ],
  });
  const posts = (calls: readonly Call[]) => calls.filter((c) => c.method === 'POST' && new URL(c.url, 'https://x').pathname === ACKS);

  it('USE_STATEMENT_VOIDED shows T41 with its code and no moved item; „Zur Kenntnis nehmen“ sends the entry as given', async () => {
    const { calls } = await show({
      flags: [useChange('USE_STATEMENT_VOIDED')],
      open: [{ code: 'ATTRIBUTION_INPUT_CHANGED', count: 1 }],
      routes: { [`POST ${ACKS}`]: [() => json(201, acknowledgement(f))] },
    });
    const change = screen.getByRole('list', { name: 'Änderungen der Zuordnung' });
    expect(change.textContent).toContain('Art Angabe zur Nutzung ungültig gesetzt (USE_STATEMENT_VOIDED)');
    expect(change.textContent).toContain('verschiebt keinen Posten');
    expect(within(change).queryByRole('list', { name: 'Verschobene Posten' })).toBeNull();
    fireEvent.click(within(change).getByRole('button', { name: 'Zur Kenntnis nehmen' }));
    fireEvent.change(within(change).getByLabelText('Grund'), { target: { value: 'Gesehen' } });
    fireEvent.click(within(change).getByRole('button', { name: 'Weiter' }));
    fireEvent.click(within(change).getByRole('button', { name: 'Ja, zur Kenntnis nehmen' }));
    await waitFor(() => expect(posts(calls)).toHaveLength(1));
    expect(posts(calls)[0]?.body).toBe(
      JSON.stringify({ auditRecordId: AUDIT_RECORD, kind: 'USE_STATEMENT_VOIDED', expectedFingerprint: FINGERPRINT, reason: 'Gesehen' }),
    );
    cleanup();
    await show({ flags: [useChange('USE_STATEMENT_CREATED')] });
    expect(screen.getByRole('list', { name: 'Änderungen der Zuordnung' }).textContent).toContain('Art Angabe zur Nutzung erfasst (USE_STATEMENT_CREATED)');
  });
});

describe('390 px (test 15)', () => {
  it('no table, each period a card whose rows stack below sm', async () => {
    await show({ use: { periods: [reducedPeriod(f)], uncovered: [{ from: `${YEAR}-01-01`, until: `${YEAR}-06-30`, days: 181 }] } });
    const block = section('Nutzung im Jahr');
    expect(block.querySelectorAll('table')).toHaveLength(0);
    for (const row of block.querySelectorAll('dl > div')) expect(row.className).toMatch(/(^| )flex-col( |$).*sm:flex-row/);
  });
});
