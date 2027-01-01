// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { json } from '../../api/fetch.test-support';
import type { TaxYearDto } from '../../api/tax-years';
import { formatMoney, formatTransactionAmount } from '../../format/money';
import { taxYearPath } from '../../routing';
import { DEPOSIT, KAI, loadTaxFixtures, NORA, PROPERTY, view, YEAR, type TaxFixtures, type ViewOptions } from '../../taxes/fixtures.test-support';
import { REALM_A, TX } from '../../transactions/fixtures.test-support';
import { settle } from '../financing/financing.test-support';
import { pageText, steuernArea } from './taxes.test-support';
import { BEFORE_AFA_TEXT, WITH_AFA_TEXT } from './tax-labels';

/**
 * The tax-year view of „Steuern“, code PR 1 (VC-X-131 rules 2–6; tests 1–4 and 11; mutations of the result, the AfA, the
 * basis, `final`, the owner's `share` and `notOwned`): rendered from answers the backend's own `taxYearDto` built, at
 * both levels. Synthetic data only.
 */

const VIEW = `GET /api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`;
let f: TaxFixtures;

beforeAll(async () => {
  f = await loadTaxFixtures();
});
beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function show(options: ViewOptions = {}) {
  const answer = view(f, options);
  const owner = options.ownerPartyId ?? undefined;
  const area = steuernArea({ [VIEW]: [() => json(200, answer)] }, taxYearPath(REALM_A, PROPERTY, YEAR, owner));
  await screen.findByRole('heading', { name: 'Stand des Jahres', level: 2 });
  await settle();
  return { ...area, answer };
}

const eur = (amount: string) => formatMoney({ amount, currency: 'EUR' })?.replace(/\u00a0/g, ' ') ?? '';
const MONEY = /[-−+]?\d{1,3}(?:\.\d{3})*,\d{2} €/g;
const amountsOnPage = () => [...pageText().matchAll(MONEY)].map((m) => m[0]);

/** Every Money of the answer, as the cockpit may format it (plain, or with a Transaction's direction). */
function fieldAmounts(answer: unknown): Set<string> {
  const found = new Set<string>();
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (typeof value !== 'object' || value === null) return;
    const v = value as Record<string, unknown>;
    if (typeof v['amount'] === 'string' && typeof v['currency'] === 'string') {
      const money = { amount: v['amount'], currency: v['currency'] };
      for (const text of [formatMoney(money), formatTransactionAmount(money, 'OUTFLOW')]) if (text !== undefined) found.add(text.replace(/\u00a0/g, ' '));
    }
    Object.values(v).forEach(walk);
  };
  walk(answer);
  return found;
}

const section = (name: string) => screen.getByRole('region', { name });

describe('the view as sent (rules 2, 3 and 6; tests 1 and 2)', () => {
  it('the property level: one read, the header, every section of rule 3 in order, and every amount a field of the answer', async () => {
    const { calls, answer } = await show();
    const reads = calls.filter((c) => c.url.includes('/tax-years/'));
    expect(reads).toHaveLength(1);
    expect(new URL(reads[0]?.url ?? '', 'https://x').search).toBe('');
    const text = pageText();
    expect(text).toContain('Testhaus Wohnung 1');
    expect(text).toContain(`Steuerjahr ${YEAR} · Objekt`);
    expect(text).toContain('Stand 15.06.2026');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'Stand des Jahres',
      'Nutzung im Jahr',
      'Ergebnis',
      'Einnahmen',
      'Werbungskosten',
      'Nicht zugeordnet',
      'Nicht eingeordnet',
      'Aktiviert, nicht im Ergebnis',
      'Nicht steuerlich',
      '15 %-Prüfung je Erwerb',
      'Je Eigentümer',
      'Regeln',
    ]);
    const allowed = fieldAmounts(answer);
    expect(amountsOnPage().length).toBeGreaterThan(10);
    for (const amount of amountsOnPage()) expect(allowed, amount).toContain(amount);
    // The totals as sent, never the sums of their lines (910,00 € + 0,00 € is not 911,11 €).
    expect(
      within(section('Einnahmen'))
        .getByText('Summe der Einnahmen')
        .parentElement?.textContent?.replace(/\u00a0/g, ' '),
    ).toContain(eur('911.11'));
    expect(
      within(section('Werbungskosten'))
        .getByText('Summe der Werbungskosten')
        .parentElement?.textContent?.replace(/\u00a0/g, ' '),
    ).toContain(eur('4972.03'));
    expect((section('Ergebnis').textContent ?? '').replace(/\u00a0/g, ' ')).toContain(eur('-4060.92'));
  });

  it('a line shows its place in words, total, count and the § 82b subtotals, and opens to its items with every field of rule 6', async () => {
    await show();
    const lines = within(screen.getByRole('list', { name: 'Zeilen der Werbungskosten' })).getAllByRole('listitem', { hidden: true });
    const maintenance = lines.find((li) => li.textContent?.includes('Erhaltungsaufwand'));
    const t = (maintenance?.textContent ?? '').replace(/\u00a0/g, ' ');
    expect(t).toContain('(1 Posten)');
    expect(t).toContain(`davon sofort abziehbar${eur('1230.40')}`);
    expect(t).toContain(`davon verteilt nach § 82b EStDV${eur('0.00')}`);
    expect(t).toContain('Sofort abziehbar');
    expect(t).toContain('Bestätigt');
    expect(t).toContain('Eingeordnet');
    expect(t).toContain('DE_TAX_MAINTENANCE, Version 2');
    expect(t).toContain(`${YEAR}, DE_TAX_CASH_TIMING, Version 1, überschrieben`);
    // A code without a German text shows itself with „Hinweis von DE“ and its details as given.
    expect(t).toContain('DUE_DATE_ASSUMED Hinweis von DE (Information)');
    expect(t).toContain('dueDate2025-05-10');
    // An empty line has no items: „keine“, never 0,00 € as an item.
    const interest = lines.find((li) => li.textContent?.includes('Schuldzinsen'));
    expect(interest?.textContent).toContain('keine');
    // The source links to its area: the booking, the deposit.
    expect(screen.getAllByRole('link', { name: 'Buchung', hidden: true })[0]?.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/buchungen/${TX}`);
    expect(within(section('Nicht zugeordnet')).getByRole('link', { name: 'Abschluss einer Kaution' }).getAttribute('href')).toBe(
      `/cockpit/r/${REALM_A}/kautionen/${DEPOSIT}`,
    );
    expect(within(section('Nicht zugeordnet')).getByText('Abschluss der Kaution', { exact: false })).toBeTruthy();
  });

  it('„Je Eigentümer“: each owner by name with a link to their level, and „Nicht zugeordneter Anteil“ apart, never folded into an owner', async () => {
    await show();
    const owners = within(section('Je Eigentümer')).getAllByRole('listitem');
    expect(owners).toHaveLength(3);
    const [nora, kai, notOwned] = owners.map((li) => (li.textContent ?? '').replace(/\u00a0/g, ' '));
    expect(nora).toContain('Nora Nehmer');
    expect(nora).toContain(eur('455.00'));
    expect(nora).toContain(eur('-160.20'));
    expect(kai).toContain('Kai Kreditnehmer');
    expect(kai).toContain(eur('444.44'));
    expect(notOwned).toContain('Nicht zugeordneter Anteil');
    expect(notOwned).toContain(eur('11.56'));
    expect(notOwned).toContain(eur('-2.63'));
    expect(nora).not.toContain(eur('11.56'));
    expect(kai).not.toContain(eur('11.56'));
    expect(
      within(owners[0] as HTMLElement)
        .getByRole('link', { name: 'Sicht dieses Eigentümers' })
        .getAttribute('href'),
    ).toBe(taxYearPath(REALM_A, PROPERTY, YEAR, NORA));
    expect(
      within(owners[1] as HTMLElement)
        .getByRole('link', { name: 'Sicht dieses Eigentümers' })
        .getAttribute('href'),
    ).toBe(taxYearPath(REALM_A, PROPERTY, YEAR, KAI));
  });

  it('the owner level: one read with ownerPartyId, the owner in the header, each item with the owner’s share, no „Je Eigentümer“', async () => {
    const { calls } = await show({ ownerPartyId: NORA });
    const reads = calls.filter((c) => c.url.includes('/tax-years/'));
    expect(reads.map((c) => new URL(c.url, 'https://x').search)).toEqual([`?ownerPartyId=${NORA}`]);
    expect(pageText()).toContain(`Steuerjahr ${YEAR} · Eigentümer Nora Nehmer`);
    const rent = within(screen.getByRole('list', { name: 'Zeilen der Einnahmen' })).getAllByRole('listitem', { hidden: true })[0];
    expect((rent?.textContent ?? '').replace(/\u00a0/g, ' ')).toContain(`Anteil des Eigentümers1/2 · ${eur('455.00')}`);
    expect(screen.queryByRole('heading', { name: 'Je Eigentümer' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Zur Sicht des Objekts' })[0]?.getAttribute('href')).toBe(taxYearPath(REALM_A, PROPERTY, YEAR));
  });

  it('„Regeln“: every version as sent, a SUPERSEDED one marked „ersetzt“ and kept beside its successor', async () => {
    await show();
    const rules = within(section('Regeln'))
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '');
    expect(rules).toHaveLength(2);
    expect(rules[0]).toContain('DE_TAX_MAINTENANCE, Version 1 (ersetzt)');
    expect(rules[1]).toContain('DE_TAX_MAINTENANCE, Version 2');
    expect(rules[1]).not.toContain('ersetzt');
  });

  it('the edge cases: LOAN_INTEREST_NOT_ATTRIBUTED shows interestTotal as „gebuchte Zinsen der Darlehen“; an empty list says „keine“', async () => {
    await show();
    const year = within(section('Stand des Jahres')).getByRole('list', { name: 'Hinweise zum Jahr' });
    expect((year.textContent ?? '').replace(/\u00a0/g, ' ')).toContain(`gebuchte Zinsen der Darlehen${eur('321.09')}`);
    expect(within(section('Aktiviert, nicht im Ergebnis')).getByText('keine')).toBeTruthy();
  });

  it('mobile 390 px (test 11): every line and item is a card with the amount under its label below sm, no table to scroll', async () => {
    await show();
    expect(document.querySelectorAll('table')).toHaveLength(0);
    for (const summary of document.querySelectorAll('summary')) expect(summary.className).toMatch(/(^| )flex-col( |$).*sm:flex-row/);
  });
});

describe('the year’s state (rule 4, test 3)', () => {
  it('final false: „Vorläufig“ with every open code and its count, the AfA codes under one entry, the review counts in words', async () => {
    await show();
    const state = section('Stand des Jahres');
    expect(within(state).getByText('Vorläufig')).toBeTruthy();
    const open = within(state).getByRole('list', { name: 'Offene Punkte' }).querySelectorAll(':scope > li');
    expect([...open].map((li) => li.textContent)).toEqual([
      'Nicht eingeordnet (1)',
      'LOAN_INTEREST_NOT_ATTRIBUTED Hinweis von DE (1)',
      'Nicht zugeordneter Anteil (1)',
      'AfA: offene Punkte (2)',
    ]);
    const counts = state.querySelector('dl[aria-label="Stand der Posten"]')?.textContent ?? '';
    expect(counts).toContain('Vorschlag3');
    expect(counts).toContain('Bestätigt1');
    expect(counts).toContain('Vom Steuerberater bestätigt (laut Eingabe)0');
    expect(counts).toContain('Zu prüfen0');
    expect(pageText()).not.toContain('Keine offenen Punkte');
  });

  it('final true: „Keine offenen Punkte nach den Regeln von DE“ with „Das ist keine steuerliche Prüfung.“, no word of a final year', async () => {
    await show({ final: true });
    const state = section('Stand des Jahres');
    expect(within(state).getByText('Keine offenen Punkte nach den Regeln von DE')).toBeTruthy();
    expect(within(state).getByText('Das ist keine steuerliche Prüfung.')).toBeTruthy();
    // §58ZA decided question 12 (VC-X-134 code PR 2, T30): the year's use as sent replaces the sentence of #618.
    expect(
      within(state).getByText(`Nutzung im Jahr laut Ihrer Angabe: voll vermietet vom 01.01.${YEAR} bis 31.12.${YEAR}. DE prüft diese Angabe nicht.`),
    ).toBeTruthy();
    expect(pageText()).not.toContain('Nicht von DE geprüft');
    expect(within(state).queryByText('Vorläufig')).toBeNull();
    // No „geprüft“ for the year.
    const text = pageText();
    for (const word of ['Vollständig', 'vollständig', 'endgültig', 'Endgültig', 'geprüft', 'schriftlich', 'Schriftlich']) expect(text).not.toContain(word);
    expect(text).toContain('Fragen zum Einzelfall gehen an die Kanzlei.');
  });

  const SHARED = { code: 'PERFORMANCE_DATE_MISSING', level: 'OPEN', details: null };
  const withFlag = (items: readonly { readonly flags: readonly unknown[] }[]) => items.map((i) => ({ ...i, flags: [...i.flags, SHARED] }));
  async function showTweaked(tweak: (answer: TaxYearDto) => object) {
    const answer = view(f, { withAfa: true });
    const tweaked = { ...answer, ...tweak(answer) } as TaxYearDto;
    steuernArea({ [VIEW]: [() => json(200, tweaked)] }, taxYearPath(REALM_A, PROPERTY, YEAR));
    await screen.findByRole('heading', { name: 'Stand des Jahres', level: 2 });
    await settle();
    const state = section('Stand des Jahres');
    const open = [...within(state).getByRole('list', { name: 'Offene Punkte' }).querySelectorAll(':scope > li')].map((li) => li.textContent);
    const year = within(state).getByRole('list', { name: 'Hinweise zum Jahr' }).textContent ?? '';
    return { open, year };
  }
  /** The AfA item and the cash part named by `cash` carry the shared code; `review.open` counts it twice. */
  const sharedOn = (cash: 'line' | 'notAttributed') => (answer: TaxYearDto) => ({
    werbungskosten: {
      ...answer.werbungskosten,
      lines: answer.werbungskosten.lines.map((l) =>
        l.line === 'AFA_BUILDING' || (cash === 'line' && l.line === 'MAINTENANCE') ? { ...l, items: withFlag(l.items) } : l,
      ),
    },
    ...(cash === 'notAttributed' ? { notAttributed: { items: withFlag(answer.notAttributed.items) } } : {}),
    review: { ...answer.review, open: [...answer.review.open, { code: SHARED.code, count: 2 }] },
  });

  it('a code a cash line’s item and an AfA item share (PERFORMANCE_DATE_MISSING) stays among „Offene Punkte“ with its whole count, not under „AfA“', async () => {
    const { open } = await showTweaked(sharedOn('line'));
    expect(open).toContain('PERFORMANCE_DATE_MISSING Hinweis von DE (2)');
    expect(open).toContain('AfA: offene Punkte (3)');
  });

  it('a code a not attributed item and an AfA item share stays among „Offene Punkte“, not under „AfA“', async () => {
    const { open } = await showTweaked(sharedOn('notAttributed'));
    expect(open).toContain('PERFORMANCE_DATE_MISSING Hinweis von DE (2)');
    expect(open).toContain('AfA: offene Punkte (3)');
  });

  it('a year flag outside the six AfA year flags whose code a gap carries too (TRANSFER_DATE_MISSING) stays among „Offene Punkte“ and in „Hinweise zum Jahr“ with its details', async () => {
    const { open, year } = await showTweaked((answer) => ({
      depreciation: {
        ...answer.depreciation,
        gaps: [...answer.depreciation.gaps, { code: 'TRANSFER_DATE_MISSING', assetId: null, componentId: null, ownerPartyIds: [], details: {} }],
      },
      flags: [...answer.flags, { code: 'TRANSFER_DATE_MISSING', details: { acquisitionDate: '2025-04-01' } }],
      review: { ...answer.review, open: [...answer.review.open, { code: 'TRANSFER_DATE_MISSING', count: 1 }] },
    }));
    expect(open).toContain('TRANSFER_DATE_MISSING Hinweis von DE (1)');
    expect(open).toContain('AfA: offene Punkte (3)');
    expect(year).toContain('TRANSFER_DATE_MISSING');
    expect(year).toContain('acquisitionDate');
    expect(year).not.toContain('DEPRECIATION_SCHEDULE_NOT_RECORDED');
  });

  it('no rendered text carries a word rule 4 or rule 10 rules out while the year is provisional', async () => {
    await show({ withAfa: true });
    const text = pageText();
    for (const word of ['schriftlich', 'endgültig', 'Vollständig']) expect(text).not.toContain(word);
  });
});

describe('the result and the AfA (rule 5, test 4)', () => {
  const afaAmounts = (answer: TaxYearDto) => {
    const afa = answer.werbungskosten.lines.filter((l) => l.line.startsWith('AFA_'));
    return [...afa.map((l) => l.total), ...(answer.depreciation.amount === null ? [] : [answer.depreciation.amount])]
      .filter((m) => m.amount !== '0.00')
      .map((m) => eur(m.amount));
  };

  it('with AFA_BUILDING and AFA_SEPARATE_ASSETS: neither line, no AfA amount, no depreciation field and no AfA flag detail is rendered', async () => {
    const { answer } = await show({ withAfa: true });
    expect(answer.werbungskosten.lines.map((l) => l.line)).toEqual(['MAINTENANCE', 'LOAN_INTEREST', 'AFA_BUILDING', 'AFA_SEPARATE_ASSETS']);
    const text = pageText();
    for (const amount of afaAmounts(answer)) expect(text).not.toContain(amount);
    for (const word of [
      'AFA_BUILDING',
      'AFA_SEPARATE_ASSETS',
      'DEPRECIATION_SCHEDULE_NOT_RECORDED',
      'DEPRECIATION_METHOD_NOT_CONFIRMED',
      answer.depreciation.note,
    ]) {
      expect(text).not.toContain(word);
    }
    expect(within(screen.getByRole('list', { name: 'Zeilen der Werbungskosten' })).getAllByRole('listitem', { hidden: true }).length).toBeGreaterThanOrEqual(2);
  });

  it('BEFORE_DEPRECIATION: the result and the Werbungskosten total, each with „Ergebnis vor AfA. …“', async () => {
    await show({ basis: 'BEFORE_DEPRECIATION' });
    expect(within(section('Ergebnis')).getByText(BEFORE_AFA_TEXT)).toBeTruthy();
    expect(within(section('Werbungskosten')).getByText(BEFORE_AFA_TEXT)).toBeTruthy();
    expect(pageText()).toContain(eur('-4060.92'));
    expect(pageText()).toContain(eur('4972.03'));
    expect(pageText()).not.toContain(WITH_AFA_TEXT);
  });

  for (const basis of ['AFTER_DEPRECIATION', 'PARTIAL_DEPRECIATION']) {
    it(`${basis}: neither result.amount nor werbungskosten.total anywhere, both places with the sentence of rule 5`, async () => {
      const { answer } = await show({ basis, withAfa: true });
      const text = pageText();
      expect(text).not.toContain(eur(answer.result.amount.amount));
      expect(text).not.toContain(eur(answer.werbungskosten.total.amount));
      expect(within(section('Ergebnis')).getByText(WITH_AFA_TEXT)).toBeTruthy();
      expect(within(section('Werbungskosten')).getByText(WITH_AFA_TEXT)).toBeTruthy();
      expect(text).not.toContain(BEFORE_AFA_TEXT);
      // The owners' totals follow the same rule; the lines without AfA keep their totals.
      for (const owner of answer.owners ?? []) {
        expect(text).not.toContain(eur(owner.result.amount.amount));
        expect(text).not.toContain(eur(owner.werbungskosten.total.amount));
      }
      expect(text).toContain(eur('1230.40'));
      expect(text).toContain(eur('911.11'));
    });
  }

  it('a basis the cockpit does not know is treated like AFTER_DEPRECIATION (no amount) and shows its code', async () => {
    await show({ basis: 'SOME_NEW_BASIS' });
    const text = pageText();
    expect(text).not.toContain(eur('-4060.92'));
    expect(text).not.toContain(eur('4972.03'));
    expect(within(section('Ergebnis')).getByText(WITH_AFA_TEXT)).toBeTruthy();
    expect(within(section('Ergebnis')).getByText('SOME_NEW_BASIS')).toBeTruthy();
  });
});
