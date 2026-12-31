// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { json } from '../../api/fetch.test-support';
import type { AnschaffungsnaheCheckDto } from '../../api/tax-years';
import { formatMoney } from '../../format/money';
import { taxCheckPath, taxYearPath } from '../../routing';
import {
  ACQUISITION,
  checkDomain,
  entry,
  loadCheckDto,
  SPLIT_EXCLUDED,
  SPLIT_UNLINKED,
  SPLIT_WINDOW,
  STATEMENT,
  STATEMENT_OLD,
} from '../../taxes/check-fixtures.test-support';
import { changeFlag, loadTaxFixtures, PROPERTY, view, YEAR, type TaxFixtures, type ViewOptions } from '../../taxes/fixtures.test-support';
import { anschaffungsnaheExcludedText, CAPITALIZED_NOT_LINKED_TEXT, COUNTS_SEVERAL_ACQUISITIONS_TEXT } from './Hinweise';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { KAI } from '../../financing/fixtures.test-support';
import { settle } from '../financing/financing.test-support';
import { HAUSGELD_LINE_NOT_ITEMIZED_TEXT } from './Hinweise';
import { CHANGE_KIND_CODES, changeKindText } from './tax-labels';
import { pageText, steuernArea } from './taxes.test-support';

/**
 * „Steuern“, code PR 3 (VC-X-131 rule 9, decided question 8; tests 1, 2, 8 and 10; VC-X-138 rule 2): the view's
 * Acquisitions with their link, the 15 % check at `…/steuern/erwerbe/{acquisitionId}` rendered from answers the
 * backend's own `checkDto` built, the §6.11 texts of the six codes of test 8 with the values from `details`, the
 * unlinked `CAPITALIZED` sources under „Unbestimmt“, the refusal of another Acquisition, and the change kinds in German
 * words. Synthetic data only.
 */

const CHECK = `GET /api/v1/acquisitions/${ACQUISITION}/anschaffungsnahe-herstellungskosten`;
const VIEW = `GET /api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`;
let f: TaxFixtures;
let checkDto: (check: Record<string, unknown>) => AnschaffungsnaheCheckDto;

beforeAll(async () => {
  f = await loadTaxFixtures();
  checkDto = await loadCheckDto();
});
beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

const eur = (amount: string) => formatMoney({ amount, currency: 'EUR' })?.replace(/\u00a0/g, ' ') ?? '';
const MONEY = /[-−+]?\d{1,3}(?:\.\d{3})*,\d{2,4} €/g;
const amountsOnPage = () => [...pageText().matchAll(MONEY)].map((m) => m[0]);

function fieldAmounts(answer: unknown): Set<string> {
  const found = new Set<string>();
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (typeof value !== 'object' || value === null) return;
    const v = value as Record<string, unknown>;
    if (typeof v['amount'] === 'string' && typeof v['currency'] === 'string') found.add(eur(v['amount']));
    Object.values(v).forEach(walk);
  };
  walk(answer);
  return found;
}

async function showCheck(overrides: Record<string, unknown> = {}) {
  const answer = checkDto(checkDomain(f, overrides));
  const area = steuernArea({ [CHECK]: [() => json(200, answer)] }, taxCheckPath(REALM_A, ACQUISITION));
  await screen.findByRole('heading', { name: 'Ergebnis der Prüfung', level: 2 });
  await settle();
  return { ...area, answer };
}

async function showView(options: ViewOptions = {}) {
  const answer = view(f, options);
  const area = steuernArea({ [VIEW]: [() => json(200, answer)] }, taxYearPath(REALM_A, PROPERTY, YEAR));
  await screen.findByRole('heading', { name: 'Stand des Jahres', level: 2 });
  await settle();
  return { ...area, answer };
}

const section = (name: string) => screen.getByRole('region', { name });

describe('the view’s Acquisitions (rule 9)', () => {
  it('each Acquisition of `acquisitions` with its status, window and reasons as sent, and the link to its 15 % check', async () => {
    await showView({
      overrides: {
        acquisitions: [
          {
            acquisitionId: ACQUISITION,
            transferDate: '2024-11-01',
            window: { from: '2024-11-01', until: '2027-10-31' },
            status: 'NOT_ABOVE_THRESHOLD',
            final: false,
            notFinalReasons: ['UNCLASSIFIED_SOURCES'],
            href: `/api/v1/acquisitions/${ACQUISITION}/anschaffungsnahe-herstellungskosten`,
          },
        ],
      },
    });
    const acquisitions = section('15 %-Prüfung je Erwerb');
    const text = (acquisitions.textContent ?? '').replace(/\u00a0/g, ' ');
    expect(text).toContain('Nicht über 15 %');
    expect(text).toContain('01.11.2024 bis 31.10.2027');
    expect(text).toContain('Vorläufig: UNCLASSIFIED_SOURCES');
    expect(within(acquisitions).getByRole('link', { name: 'Zur 15 %-Prüfung' }).getAttribute('href')).toBe(taxCheckPath(REALM_A, ACQUISITION));
  });

  it('a view without Acquisitions says „keine“', async () => {
    await showView();
    expect(section('15 %-Prüfung je Erwerb').textContent).toContain('keine');
  });
});

describe('the 15 % check (rule 9, tests 1, 2 and 10)', () => {
  it('one read; status, window, the percentages, the threshold, the sums and the years as sent, nothing computed', async () => {
    const { calls, answer } = await showCheck();
    expect(calls.filter((c) => c.url.includes('anschaffungsnahe'))).toHaveLength(1);
    const result = (section('Ergebnis der Prüfung').textContent ?? '').replace(/\u00a0/g, ' ');
    expect(result).toContain('Nicht über 15 %');
    expect(result).toContain('01.11.2024 bis 31.10.2027');
    // percentOfBasis and percentOfBasisUpper exactly as sent; 8.765,43 / 23.456,7891 × 15 is not 13,57.
    expect(result).toContain('13,57 % bis 14,68 %');
    expect(result).toContain(`15 %: ${eur('23456.7891')}`);
    expect(result).toContain(`${eur('8765.43')} bis ${eur('9876.54')}`);
    expect(within(section('Ergebnis der Prüfung')).getByRole('link', { name: '2025' }).getAttribute('href')).toBe(taxYearPath(REALM_A, PROPERTY, 2025));
    const allowed = fieldAmounts(answer);
    for (const amount of amountsOnPage()) expect(allowed, amount).toContain(amount.replace(/^[−+]/, '-'));
    expect(pageText()).not.toMatch(/schriftlich|endgültig|Vollständig/);
  });

  it('final shows „Keine offenen Punkte nach den Regeln von DE“ with „Das ist keine steuerliche Prüfung.“, never „Vorläufig“', async () => {
    await showCheck({ final: true, flags: [] });
    const result = section('Ergebnis der Prüfung').textContent ?? '';
    expect(result).toContain('Keine offenen Punkte nach den Regeln von DE');
    expect(result).toContain('Das ist keine steuerliche Prüfung.');
    expect(result).not.toContain('Vorläufig');
  });

  it('VC-X-138 rule 2: an unlinked CAPITALIZED source is listed under „Unbestimmt“ with its reason code and the §6.11 text', async () => {
    await showCheck();
    const undetermined = section('Unbestimmt');
    const cards = within(undetermined)
      .getAllByRole('listitem')
      .filter((li) => li.textContent?.includes(SPLIT_UNLINKED.slice(0, 8)));
    expect(cards).toHaveLength(1);
    expect(cards[0]?.textContent).toContain('CAPITALIZED_NOT_LINKED');
    expect(cards[0]?.textContent).toContain(CAPITALIZED_NOT_LINKED_TEXT);
    expect(cards[0]?.textContent).not.toContain('Hinweis von DE');
    // The same text for the reason of „Vorläufig“ (ui-guide §6.11, the owner's go of 2026-12-27, evening, point 4.1).
    expect(within(section('Ergebnis der Prüfung')).getByRole('list', { name: 'Gründe' }).textContent).toContain(CAPITALIZED_NOT_LINKED_TEXT);
    expect(cards[0]?.textContent?.replace(/\u00a0/g, ' ')).toContain(eur('777.77'));
    expect(section('Gezählte Quellen').textContent).not.toContain(SPLIT_UNLINKED.slice(0, 8));
  });

  it('VC-X-138 Teil 2: the §6.11 text of CAPITALIZED_NOT_LINKED is the one of #664 Frage 9, the earlier one is gone', async () => {
    await showCheck();
    expect(CAPITALIZED_NOT_LINKED_TEXT).toContain('ist noch nicht eingeordnet');
    expect(pageText()).not.toContain('ist nicht mit dem Erwerb verknüpft');
    expect(pageText()).not.toContain('oder als Erweiterung (zählt nicht)');
  });

  it('VC-X-138 Teil 2: COUNTS_SEVERAL_ACQUISITIONS under „Unbestimmt“ and as a reason of „Vorläufig“, with its §6.11 text', async () => {
    const several = entry(f, {
      sourceId: SPLIT_UNLINKED,
      treatment: 'CAPITALIZED',
      origin: 'CLASSIFICATION',
      amountUsed: f.money('777.77'),
      reason: 'COUNTS_SEVERAL_ACQUISITIONS',
    });
    await showCheck({
      unlinkedCapitalized: [several],
      flags: [{ code: 'NOT_FINAL', details: { reasons: ['COUNTS_SEVERAL_ACQUISITIONS'] } }],
    });
    const cards = within(section('Unbestimmt'))
      .getAllByRole('listitem')
      .filter((li) => li.textContent?.includes(SPLIT_UNLINKED.slice(0, 8)));
    expect(cards).toHaveLength(1);
    expect(cards[0]?.textContent).toContain('COUNTS_SEVERAL_ACQUISITIONS');
    expect(cards[0]?.textContent).toContain(COUNTS_SEVERAL_ACQUISITIONS_TEXT);
    expect(cards[0]?.textContent).not.toContain('Hinweis von DE');
    expect(within(section('Ergebnis der Prüfung')).getByRole('list', { name: 'Gründe' }).textContent).toContain(COUNTS_SEVERAL_ACQUISITIONS_TEXT);
    expect(COUNTS_SEVERAL_ACQUISITIONS_TEXT).toBe(
      'Diese Ausgabe soll zur 15 %-Grenze zählen, liegt aber im Dreijahresfenster mehrerer Erwerbe dieses Objekts; DE zählt sie nur einmal und weiß nicht, bei welchem Erwerb, deshalb bleibt die Prüfung offen. Verknüpfen Sie die Ausgabe mit dem Erwerb, zu dem sie gehört; Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.',
    );
  });

  it('VC-X-138 Teil 2: a source classed EXCLUDED is under „Nicht gezählt“ with ANSCHAFFUNGSNAHE_EXCLUDED and its reason as {Grund}', async () => {
    await showCheck();
    const cards = within(section('Nicht gezählt'))
      .getAllByRole('listitem')
      .filter((li) => li.textContent?.includes(SPLIT_EXCLUDED.slice(0, 8)));
    expect(cards).toHaveLength(1);
    const text = cards[0]?.textContent ?? '';
    expect(text).toContain('ANSCHAFFUNGSNAHE_EXCLUDED');
    expect(text).toContain(
      'Diese Ausgabe zählt nach Ihrer Einordnung nicht zur 15 %-Grenze: Später entstandener Schaden, beim Erwerb nicht angelegt. Die Einordnung können Sie hier ansehen und ändern.',
    );
    expect(text).not.toContain('Hinweis von DE');
    expect(text.replace(/\u00a0/g, ' ')).toContain(eur('333.33'));
    expect(section('Gezählte Quellen').textContent).not.toContain(SPLIT_EXCLUDED.slice(0, 8));
  });

  it('VC-X-138 Teil 2: each of the four reasons gives its §6.11 word; an entry without its reason stays unworded', async () => {
    const words = {
      EXTENSION: 'Erweiterung (neue Fläche oder Substanz)',
      ANNUAL_MAINTENANCE: 'Jährlich übliche Erhaltungsarbeit',
      LATER_DAMAGE: 'Später entstandener Schaden, beim Erwerb nicht angelegt',
      NOT_BUILDING_WORK: 'Keine Bauleistung am Gebäude',
    };
    const excluded = Object.keys(words).map((exclusionReason, i) =>
      entry(f, { sourceId: `e4c27e6a-8f9b-4dab-8bcd-5e6f7a8b9c0${i}`, inWindow: null, reason: 'ANSCHAFFUNGSNAHE_EXCLUDED', exclusionReason }),
    );
    excluded.push(entry(f, { sourceId: 'e4c27e6a-8f9b-4dab-8bcd-5e6f7a8b9c09', inWindow: null, reason: 'ANSCHAFFUNGSNAHE_EXCLUDED' }));
    await showCheck({ excluded });
    const text = section('Nicht gezählt').textContent ?? '';
    for (const word of Object.values(words)) expect(text).toContain(anschaffungsnaheExcludedText(word));
    const bare = within(section('Nicht gezählt'))
      .getAllByRole('listitem')
      .filter((li) => li.textContent?.includes('e4c27e6a') && li.textContent.includes('Hinweis von DE'));
    expect(bare).toHaveLength(1);
  });

  it('an answer naming another Acquisition is refused, never shown (test 10)', async () => {
    const answer = checkDto(checkDomain(f, { acquisitionId: SPLIT_WINDOW }));
    steuernArea({ [CHECK]: [() => json(200, answer)] }, taxCheckPath(REALM_A, ACQUISITION));
    await screen.findByRole('alert');
    expect(pageText()).not.toContain('13,57');
    expect(screen.queryByRole('heading', { name: 'Ergebnis der Prüfung' })).toBeNull();
  });

  it('a malformed Acquisition id is not found without a request (rule 1)', async () => {
    const { calls } = steuernArea({}, `/cockpit/r/${REALM_A}/steuern/erwerbe/abc`);
    await screen.findByText('Seite nicht gefunden');
    expect(calls.filter((c) => c.url.includes('/acquisitions/'))).toEqual([]);
  });

  it('„Einordnen“ on an entry opens code PR 2’s panel for its source (rule 7)', async () => {
    const answer = checkDto(checkDomain(f));
    const { calls } = steuernArea(
      { [CHECK]: [() => json(200, answer)], 'GET /api/v1/tax-classifications': [() => json(200, page([], { pageSize: 50 }))] },
      taxCheckPath(REALM_A, ACQUISITION),
    );
    await screen.findByRole('heading', { name: 'Ergebnis der Prüfung', level: 2 });
    const counted = section('Gezählte Quellen');
    fireEvent.click(within(counted).getAllByRole('button', { name: 'Einordnen' })[0] as HTMLElement);
    await within(counted).findByRole('heading', { name: 'Einordnung' });
    await settle();
    const history = calls.find((c) => c.url.includes('/tax-classifications'));
    expect(new URL(history?.url ?? '', 'https://x').searchParams.get('sourceId')).toBe(SPLIT_WINDOW);
  });
});

describe('the §6.11 texts (test 8), with the values from details', () => {
  it('on the check: HAUSGELD_LINE_NOT_ITEMIZED, LINE_SHARE_DIFFERS (open), PREDECESSOR_CLASSIFIED and ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD', async () => {
    await showCheck();
    const text = pageText();
    expect(text).toContain(HAUSGELD_LINE_NOT_ITEMIZED_TEXT);
    const positions = screen.getByRole('list', { name: 'Betroffene Positionen' });
    expect(within(positions).getByRole('link').textContent).toContain(`${STATEMENT.slice(0, 8)}`);
    expect(within(positions).getByRole('link').textContent).toContain('Position 4');
    expect(text).toContain(
      `Der gedruckte Anteil der Position 7 (${eur('412.50')}) weicht vom Anteil nach dem Verteilungsschlüssel (${eur('412.47')}) um mehr als einen Cent ab; DE übernimmt den gedruckten Betrag. Solange die Abweichung besteht, bleibt das Jahr vorläufig; klären Sie den gültigen Anteil mit der Verwaltung und bei Fragen zur Behandlung mit Ihrer Kanzlei.`,
    );
    expect(text).not.toContain('Prüfen Sie die Abrechnung');
    expect(text).toContain(
      'Diese Jahresabrechnung ersetzt eine frühere Fassung, deren Positionen schon eingeordnet waren; DE übernimmt diese Einordnung nicht. Ordnen Sie die Position in dieser Fassung erneut ein.',
    );
    expect(text).toContain(`Frühere Fassung: Jahresabrechnung ${STATEMENT_OLD.slice(0, 8)}`);
    expect(text).toContain(
      `Die Instandhaltungskosten seit dem Erwerb liegen bei 13,57 bis 14,68 % der Vergleichsbasis; bis zur Grenze von 15 % fehlen noch ${eur('3210.98')}, der Zeitraum endet am 31.10.2027. Liegen sie in diesem Zeitraum über 15 %, werden alle Instandhaltungskosten des Zeitraums, auch der aus dem Hausgeld gezahlte Anteil, zu anschaffungsnahen Herstellungskosten: der Abzug in schon veranlagten Jahren wird nach § 175 Abs. 1 S. 1 Nr. 2 AO rückgängig gemacht, und die AfA der Folgejahre wird neu berechnet.`,
    );
  });

  it('the pre-warning with one percentage when the upper bound is equal or not set', async () => {
    const domain = checkDomain(f);
    const flags = (domain.flags as Record<string, unknown>[]).map((flag) =>
      flag.code === 'ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD' ? { ...flag, details: { ...(flag.details as object), percentOfBasisUpper: '13.57' } } : flag,
    );
    await showCheck({ flags });
    expect(pageText()).toContain('liegen bei 13,57 % der Vergleichsbasis');
  });

  it('on the view: HAUSGELD_SHARE_CAPITALIZED with its two links, LINE_SHARE_DIFFERS at the statement, ASSESSMENT_CHANGE_175_AO in both directions', async () => {
    const sources = [{ sourceType: 'WEG_STATEMENT_COST_LINE', sourceId: STATEMENT, sourcePosition: 7 }];
    await showView({
      repair: {
        flags: [
          {
            code: 'HAUSGELD_SHARE_CAPITALIZED',
            level: 'INFORMATIVE',
            details: { acquisitionId: ACQUISITION, statementId: STATEMENT, position: 7, account: 'Dach' },
          },
          {
            code: 'LINE_SHARE_DIFFERS',
            level: 'INFORMATIVE',
            details: { statementId: STATEMENT, position: 7, derived: { amount: '412.47', currency: 'EUR' }, printed: { amount: '412.50', currency: 'EUR' } },
          },
        ],
      },
      yearFlags: [
        { code: 'ASSESSMENT_CHANGE_175_AO', details: { acquisitionId: ACQUISITION, direction: 'ABOVE', sources } },
        { code: 'ASSESSMENT_CHANGE_175_AO', details: { acquisitionId: ACQUISITION, direction: 'NO_LONGER_ABOVE', sources } },
      ],
    });
    const text = pageText();
    expect(text).toContain(
      'Diese Position der WEG-Jahresabrechnung ist als anschaffungsnaher Herstellungsaufwand eingeordnet; ihr Anteil zählt deshalb nicht als Werbungskosten dieses Jahres, sondern geht in die AfA des Gebäudes ein. Die Einordnung können Sie in der 15 %-Prüfung des Erwerbs ansehen und ändern.',
    );
    const toCheck = screen.getAllByRole('link', { name: 'Zur 15 %-Prüfung des Erwerbs' });
    expect(toCheck.map((a) => a.getAttribute('href'))).toEqual([taxCheckPath(REALM_A, ACQUISITION)]);
    expect(screen.getAllByRole('link', { name: `Jahresabrechnung ${STATEMENT}, Position 7` }).length).toBeGreaterThan(0);
    expect(text).toContain(
      `Der gedruckte Anteil der Position 7 (${eur('412.50')}) weicht vom Anteil nach dem Verteilungsschlüssel (${eur('412.47')}) um mehr als einen Cent ab; DE übernimmt den gedruckten Betrag. Prüfen Sie die Abrechnung und fragen Sie bei Bedarf bei der Verwaltung nach.`,
    );
    expect(text.match(/Bescheidänderung nach § 175 Abs\. 1 S\. 1 Nr\. 2 AO möglich/g)).toHaveLength(2);
    expect(text).toContain(
      'Die Instandhaltungskosten des Erwerbs liegen jetzt über 15 %; das betrifft die Einordnung von Kosten dieses schon abgeschlossenen Jahres, und ein bereits ergangener Bescheid kann deshalb nach § 175 Abs. 1 S. 1 Nr. 2 AO geändert werden (rückwirkendes Ereignis).',
    );
    expect(text).toContain(
      'Die Instandhaltungskosten des Erwerbs liegen nicht mehr über 15 %; das betrifft die Einordnung von Kosten dieses schon abgeschlossenen Jahres, und ein bereits ergangener Bescheid kann deshalb nach § 175 Abs. 1 S. 1 Nr. 2 AO geändert werden (rückwirkendes Ereignis).',
    );
    expect(text.match(/Das ist eine Information; die Änderung des Bescheids ist Sache Ihrer Kanzlei\./g)).toHaveLength(2);
    // Never in error colour, and its sources without amounts.
    for (const list of screen.getAllByRole('list', { name: 'Quellen der Bescheidänderung' })) {
      expect(list.closest('li')?.closest('[class*="danger"]')).toBeNull();
      expect(list.textContent ?? '').not.toMatch(/€/);
    }
  });

  it('a code of the six without the values its text needs falls back to the code and „Hinweis von DE“ (rule 6)', async () => {
    await showView({ repair: { flags: [{ code: 'LINE_SHARE_DIFFERS', level: 'OPEN', details: { statementId: STATEMENT } }] } });
    const repair = screen.getAllByRole('list', { name: 'Hinweise zum Posten' }).find((list) => list.textContent?.includes('LINE_SHARE_DIFFERS'));
    expect(repair?.textContent).toContain('Hinweis von DE');
    expect(pageText()).not.toContain('Der gedruckte Anteil');
  });
});

const backendSrc = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../services/de-backend/src');

describe('the change kinds in German words (the owner’s note of 2026-12-26)', () => {
  it('every kind the acknowledgement route takes has words; an entry shows them with its code, and still sends the code', async () => {
    const rule = (await import(/* @vite-ignore */ resolve(backendSrc, 'domains/taxation/attribution-rule.ts'))) as {
      CHANGE_KINDS: readonly string[];
      USE_STATEMENT_CHANGE_KINDS: readonly string[];
    };
    const parts = (await import(/* @vite-ignore */ resolve(backendSrc, 'domains/taxation/attribution-parts.ts'))) as { PART_CHANGE_KINDS: readonly string[] };
    const kinds = [
      ...rule.CHANGE_KINDS,
      // §58ZA (VC-X-134 code PR 2): the use statements' two kinds, kept out of CHANGE_KINDS by the backend.
      ...rule.USE_STATEMENT_CHANGE_KINDS,
      ...parts.PART_CHANGE_KINDS,
      'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER',
      'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER',
      'DISTRIBUTION_82B_PARTIAL_SALE',
    ];
    expect([...CHANGE_KIND_CODES].sort()).toEqual([...kinds].sort());
    await showView({ yearFlags: [changeFlag()] });
    const changes = screen.getByRole('list', { name: 'Änderungen der Zuordnung' });
    expect(changes.textContent).toContain(`Art ${changeKindText('RENT_DUE_DAYS_AMENDED') ?? ''} (RENT_DUE_DAYS_AMENDED)`);
    expect(changeKindText('RENT_DUE_DAYS_AMENDED')).toBe('Fälligkeit der Miete geändert');
  });
});

describe('DISTRIBUTION_82B_PARTIAL_SALE (VC-X-157; ui-guide §6.11, the owner’s go of 2026-12-29, question 6)', () => {
  const partialSale = (acknowledged: boolean) => ({
    code: 'DISTRIBUTION_82B_PARTIAL_SALE',
    level: acknowledged ? 'INFORMATIVE' : 'OPEN',
    details: [
      {
        sourceId: '0000bbbb-0000-4000-8000-000000000157',
        ownerPartyId: KAI,
        ownershipId: '0000cccc-0000-4000-8000-000000000001',
        shareBefore: { numerator: 1, denominator: 1 },
        shareAfter: { numerator: 1, denominator: 2 },
        soldFraction: { numerator: 1, denominator: 2 },
        reductionDate: '2027-07-01',
        foldedAmount: { amount: '4000.00', currency: 'EUR' },
        level: 'OPEN',
        auditRecordId: '0000dddd-0000-4000-8000-000000000001',
        recordedAt: '2027-07-02T09:00:00.000Z',
        changeFingerprint: 'c'.repeat(64),
        acknowledgement: acknowledged ? { acknowledgementId: 'k1', acknowledgedAt: '2028-03-02T10:00:00.000Z', acknowledgedBy: 'nutzer-1' } : null,
      },
    ],
  });

  it('the text with the seller’s name, the date, the shares and the amount as sent; „Zur Kenntnis nehmen“ while open', async () => {
    await showView({ yearFlags: [partialSale(false)] });
    const changes = screen.getByRole('list', { name: 'Änderungen der Zuordnung' });
    expect(changes.textContent?.replace(/\u00a0/g, ' ')).toContain(
      `Kai Kreditnehmer hat am 01.07.2027 einen Teil seines Anteils verkauft (1/1 → 1/2). DE zieht den verkauften Bruchteil des offenen Rests der Verteilung nach § 82b EStDV (${eur('4000.00')}) in diesem Jahr ab; die Auslegung ist nicht höchstrichterlich belegt. Nehmen Sie den Hinweis zur Kenntnis, wenn Ihre Kanzlei sie bestätigt hat.`,
    );
    expect(changes.textContent).toContain('Art Anteil während einer Verteilung nach § 82b EStDV teilweise verkauft (DISTRIBUTION_82B_PARTIAL_SALE)');
    expect(within(changes).getByRole('button', { name: 'Zur Kenntnis nehmen' })).toBeTruthy();
  });

  it('acknowledged: no button, the day of the acknowledgement; without a value its text needs, no text (rule 6)', async () => {
    await showView({ yearFlags: [partialSale(true)] });
    const changes = screen.getByRole('list', { name: 'Änderungen der Zuordnung' });
    expect(within(changes).queryByRole('button', { name: 'Zur Kenntnis nehmen' })).toBeNull();
    expect(changes.textContent).toContain('Zur Kenntnis genommen am 02.03.2028');
    cleanup();
    const flag = partialSale(false);
    const { foldedAmount: _missing, ...rest } = flag.details[0] as Record<string, unknown>;
    await showView({ yearFlags: [{ ...flag, details: [rest] }] });
    expect(pageText()).not.toContain('einen Teil seines Anteils verkauft');
  });
});
