import { describe, expect, it } from 'vitest';
import { entrySheetOf, sheetText, withEntrySheets, type EntrySheetInput } from './entry-sheet.js';
import { h1, h1Sheet, NAMES, PROPERTY_NAME, releasedSheet, twoOwnersSheet, zeroPartSheet, declared, gutachten } from './entry-sheet.test-support.js';
import { amount, component, derive, deriveReleased, exactBasis, ownerIn, registry } from './schedule-purchase.test-support.js';
import { A, B, W, day } from './schedule.test-support.js';
import type { Fingerprinter } from './fingerprint.js';

/**
 * §59I "Amendment: a read-only entry sheet per late entry" (VC-X-155; Entscheidung des Projektinhabers, 2026-12-29) in
 * the domain: the sections in their order, the figures from the schedule, the edge cases 1–7 and determinism. The
 * byte-for-byte file of the H1 example and the real SHA-256 are `entry-sheet-h1.test.ts`'s. A
 * length-tagged fingerprinter stands in for SHA-256 here (the domain may not import `node:crypto`). Synthetic data.
 */

const fp: Fingerprinter = { sha256Hex: (text) => `fp:${text.length}:${text}` };
const sheet = (input: EntrySheetInput, acquisitionId = W) => {
  const outcome = entrySheetOf(input, acquisitionId, registry, fp);
  if (outcome.kind !== 'SHEET') throw new Error(JSON.stringify(outcome));
  return outcome.markdown;
};
const outcome = (input: EntrySheetInput, acquisitionId = W) => entrySheetOf(input, acquisitionId, registry, fp);
const section = (md: string, heading: string) => {
  const start = md.indexOf(`## ${heading}`);
  const end = md.indexOf('\n## ', start + 1);
  return md.slice(start, end === -1 ? undefined : end);
};
const MISSING = 'in DE nicht erfasst; mit der Erklärung der Kanzlei beizufügen';
const withInput = (input: EntrySheetInput, change: (i: EntrySheetInput) => EntrySheetInput) => change(input);

describe('the entry sheet of a late entry (§59I amendment, VC-X-155)', () => {
  it('rule 3: the sections in their order, with the disclaimer, the format, the calculation version and the rule versions', () => {
    const md = sheet(h1Sheet());
    const headings = md.split('\n').filter((l) => l.startsWith('#'));
    expect(headings).toEqual([
      '# Eintragsblatt §59I',
      '## Objekt und Erwerb',
      '## Basis',
      '## Vorjahre (bis 2025)',
      '## Erstes offenes Jahr',
      '## Gutachten',
      '## Werte',
      '## Freigabe',
      '## Beizufügen',
    ]);
    expect(md).toContain('- Format: entry-sheet; version=1\n- Berechnungsversion: 1\n');
    expect(md).toMatch(/- Regelversionen \(ruleVersionHash\):\n {2}- DE_AFA_BUILDING_LINEAR@2: fp:/);
    expect(md).toContain('DE rechnet und zeigt; DE prüft weder Fristen noch Gutachten. Das Blatt ist keine Steuerberatung.');
    expect(md.endsWith('- das Gutachten selbst\n')).toBe(true);
  });

  it('the H1 example (VC-X-150): S January 2026, L June 2049 inclusive, N 282, R 291.000,00 €, 12.382,98 € a year, 6.191,46 € in 2049', () => {
    const werte = section(sheet(h1Sheet()), 'Werte');
    expect(werte).toContain(
      '- Umstellungsmonat S: Januar 2026\n- Letzter Monat L (einschließlich): Juni 2049\n- Monatszahl N = L − S + 1: 282\n- Wechseljahr: 2026\n',
    );
    expect(werte).toContain(
      '- Rundung: Jahresbetrag = round(R_i × 12 ÷ N), Wechseljahr anteilig, Rest im letzten Jahr; würde der Rest negativ, wird der Jahresbetrag auf den Cent abgerundet\n',
    );
    expect(werte).toContain(`| OWNER:${A} | Eigentümerin A (synthetisch) | 291.000,00 € | 2026: 12.382,98 € | 12.382,98 € | 2049: 6.191,46 € |`);
  });

  it('VC-X-162 (A2): 0,39 € over 282 months runs through without abort: 23 × 0,01 € and 0,16 € in 2049, the floor case named', () => {
    // Synthetic: basis 0.40 from July 2024 (band 2 %), DE's AfA through 2025 0.01 as declared, so R_i 0,39 € from January 2026.
    const input = { ...h1({}, [declared('0.01', 2025)], '0.40'), partyNames: NAMES, propertyDisplayName: PROPERTY_NAME };
    const werte = section(sheet(input), 'Werte');
    expect(werte).toContain('- Monatszahl N = L − S + 1: 282\n');
    expect(werte).toContain(
      '- Rundung: Jahresbetrag = round(R_i × 12 ÷ N), Wechseljahr anteilig, Rest im letzten Jahr; würde der Rest negativ, wird der Jahresbetrag auf den Cent abgerundet\n',
    );
    expect(werte).toContain(`| OWNER:${A} | Eigentümerin A (synthetisch) | 0,39 € | 2026: 0,01 € | 0,01 € | 2049: 0,16 € |`);
    // The figures the sheet prints are those of the schedule once released with these values (A1): every year from S.
    const yearly = component(deriveReleased(h1({}, [declared('0.01', 2025)], '0.40'))).years;
    const amounts = yearly.filter((y) => y.year >= 2026).map((y) => [y.year, amount(ownerIn(y, A)?.amount)]);
    expect(amounts).toEqual([...Array.from({ length: 23 }, (_, i) => [2026 + i, '0.01']), [2049, '0.16']]);
  });

  it('the property display name and the owners’ names are printed; without them their ids (edge case 7)', () => {
    const md = sheet(h1Sheet());
    expect(md).toContain(`- Objekt: ${PROPERTY_NAME}\n`);
    expect(md).toContain(`| OWNER:${A} | Eigentümerin A (synthetisch) | 1/1 |`);
    const bare = sheet({ ...h1Sheet({}, null), partyNames: new Map() });
    expect(bare).toContain(`- Objekt: ${h1Sheet().asset.propertyReferenceId}\n`);
    expect(bare).toContain(`| OWNER:${A} | ${A} | 1/1 |`);
    expect(bare).not.toContain('synthetisch) |');
  });

  it('free texts stay on one line and inside their cell: line breaks become a space, `|` is escaped (review of #703)', () => {
    expect(sheetText('a|b\r\nc\nd\re')).toBe('a\\|b c d e');
    expect(sheetText('x\\')).toBe('x\\\\');
    expect(sheetText('x\\|y')).toBe('x\\\\\\|y');
    const evidence = { source: 'Gutachten\nZeile 2', date: day('2025-07-01'), documentReference: 'Nr. 1|2\r\nAnlage', valuationDate: day('2025-07-01') };
    const input = withInput(
      h1Sheet(
        { evidence, releaseNote: 'Vermerk\nzweite Zeile', declaredAfa: [{ ...declared('9000.00', 2025), evidenceReference: 'Bescheid|2025\nSeite 2' }] },
        'Objekt | Nord\nHaus 2',
      ),
      (i) => ({
        ...i,
        partyNames: new Map([[A, 'Name | mit Strich\nund Umbruch']]),
      }),
    );
    const md = sheet(input);
    expect(md).toContain('- Objekt: Objekt \\| Nord Haus 2\n');
    expect(md).toContain(`| OWNER:${A} | Name \\| mit Strich und Umbruch | 1/1 |\n`);
    expect(md).toContain('- Quelle: Gutachten Zeile 2\n');
    expect(md).toContain('- Fundstelle: Nr. 1\\|2 Anlage\n');
    expect(md).toContain('- Freigabevermerk: Vermerk zweite Zeile\n');
    expect(md).toContain('(Beleg: Bescheid\\|2025 Seite 2)');
    // Each table row keeps its columns: the share table 3, the Werte table 6 (no unescaped `|` from a free text).
    const cols = (row: string) => row.replace(/\\\|/g, '').split('|').length - 2;
    const rows = md.split('\n').filter((l) => l.startsWith('| OWNER:'));
    expect(rows.map(cols)).toEqual([3, 6]);
    // A name ending in a backslash: escaped, so it cannot swallow the next cell's `|`.
    const slash = sheet(withInput(h1Sheet(), (i) => ({ ...i, partyNames: new Map([[A, 'Name endet mit \\']]) })));
    const slashRows = slash.split('\n').filter((l) => l.startsWith('| OWNER:'));
    expect(slashRows[0]).toBe(`| OWNER:${A} | Name endet mit \\\\ | 1/1 |`);
    const cells = (row: string) => row.replace(/\\\\/g, '').replace(/\\\|/g, '').split('|').length - 2;
    expect(slashRows.map(cells)).toEqual([3, 6]);
  });

  it('VC-X-154: Werte carries the forecast line for the switch year; before the release the line „Beträge gelten erst nach der Freigabe“ (A1)', () => {
    const werte = section(sheet(h1Sheet()), 'Werte');
    expect(werte).toContain(
      '- Prognose für das Wechseljahr 2026: Die Restnutzungsdauer ab dem Stichtag trägt unter Einschluss der Änderungen bis 2026 die Monate bis Juni 2049 (Aussage der Kanzlei, von DE nicht geprüft)\n',
    );
    expect(werte).toContain(
      '- Jahresbeträge, wie der AfA-Plan sie nach einer Freigabe mit genau diesen Werten zeigt. Beträge gelten erst nach der Freigabe.\n',
    );
    expect(section(sheet(releasedSheet()), 'Werte')).not.toContain('Beträge gelten erst nach der Freigabe');
  });

  it('rule 4: every fact DE does not hold is printed as „in DE nicht erfasst“, never empty, never invented', () => {
    const md = sheet(h1Sheet());
    expect(md).toContain(`- Beginn der Vermietung: ${MISSING}\n`);
    expect(md).toContain(`- Erklärte, anerkannte und berichtigte AfA je Jahr: ${MISSING}\n`);
    expect(section(md, 'Erstes offenes Jahr')).toContain(`- Jahr: 2026\n- Grund: ${MISSING}\n`);
    for (const fact of ['Ersteller', 'Qualifikation', 'Methode']) expect(section(md, 'Gutachten')).toContain(`- ${fact}: ${MISSING}\n`);
    expect(md).not.toMatch(/: \n/);
    expect(md).not.toMatch(/\| \|/);
  });

  it('Vorjahre: the declared AfA with its evidence, DE’s own AfA through the same year and the difference', () => {
    expect(section(sheet(h1Sheet()), 'Vorjahre')).toContain(
      '- Eigentümerin A (synthetisch): erklärte AfA bis 2025 9.000,00 € (Beleg: Steuerbescheide bis 2025 (synthetisch)); von DE berechnet 9.000,00 €; Differenz 0,00 €\n',
    );
  });

  it('two owners 3/5 and 2/5: each part with its name, share, R_i and yearly amounts; neither dropped', () => {
    const md = sheet(twoOwnersSheet());
    expect(md).toContain(`| OWNER:${A} | Eigentümerin A (synthetisch) | 3/5 |`);
    expect(md).toContain(`| OWNER:${B} | Eigentümer B (synthetisch) | 2/5 |`);
    const werte = section(md, 'Werte');
    expect(werte).toContain(`| OWNER:${A} | Eigentümerin A (synthetisch) | 174.600,00 € |`);
    expect(werte).toContain(`| OWNER:${B} | Eigentümer B (synthetisch) | 116.400,00 € |`);
    expect(section(md, 'Vorjahre')).toContain('Eigentümer B (synthetisch): erklärte AfA bis 2025 3.600,00 €');
    expect(md).toContain('[Beispielobjekt Nord (synthetisch), Eigentümerin A (synthetisch), Eigentümer B (synthetisch), Vertrag vom 01.06.2024]');
  });

  it('a part with 0.00: printed with 0,00 €, its yearly amounts 0,00 €, not dropped', () => {
    const werte = section(sheet(zeroPartSheet()), 'Werte');
    expect(werte).toContain(`| OWNER:${A} | Eigentümerin A (synthetisch) | 291.000,00 € | 2026: 12.382,98 € | 12.382,98 € | 2049: 6.191,46 € |`);
    expect(werte).toContain(`| OWNER:${B} | Eigentümer B (synthetisch) | 0,00 € | 2026: 0,00 € | 0,00 € | 2049: 0,00 € |`);
  });

  it('edge case 1: no first open year: S, R_i and the yearly amounts „nicht bestimmbar“, L shown', () => {
    const werte = section(sheet(h1Sheet({ firstOpenYear: null })), 'Werte');
    expect(werte).toContain('- Umstellungsmonat S: nicht bestimmbar: erstes offenes Jahr fehlt\n');
    expect(werte).toContain('- Restwert R_i: nicht bestimmbar: erstes offenes Jahr fehlt\n');
    expect(werte).toContain('- Letzter Monat L (einschließlich): Juni 2049\n');
    expect(werte).toContain('- Jahresbeträge: nicht bestimmbar: erstes offenes Jahr fehlt\n');
  });

  it('edge case 2: S > L: the sheet says no residual is left and shows no yearly amount', () => {
    // n = 1 year to the Stichtag 2025-07-01: L June 2026; the first open year 2027: S January 2027.
    const md = sheet(h1Sheet({ usefulLifeYears: 1, firstOpenYear: 2027, declaredAfa: [declared('15000.00', 2026)] }));
    expect(md).toContain('- Umstellungsmonat S: Januar 2027\n- Letzter Monat L (einschließlich): Juni 2026\n');
    const werte = section(md, 'Werte');
    expect(werte).toContain('es bleibt kein Restwert zu verteilen und kein Jahresbetrag');
    expect(werte).not.toContain('| Teil |');
  });

  it('a released entry: the stored values and the release note; the figures are the schedule’s', () => {
    const freigabe = section(sheet(releasedSheet()), 'Freigabe');
    expect(freigabe).toContain('- Stand: freigegeben\n');
    expect(freigabe).toContain('- Gespeicherte Werte: S Januar 2026, L Juni 2049, R Eigentümerin A (synthetisch) 291.000,00 €\n');
    expect(freigabe).toContain(`- Freigabevermerk: ${h1Sheet().asset.shorterUsefulLives[0]?.releaseNote}\n`);
    expect(section(sheet(releasedSheet()), 'Werte')).toContain('- Jahresbeträge laut AfA-Plan.\n');
  });

  it('edge case 4: VALUES_CHANGED: the stored and the computed values, marked, and a new checksum', () => {
    const released = releasedSheet();
    // The basis lowered after the release: R moves, the stored values stay.
    const moved = withInput(released, (i) => ({
      ...i,
      acquisitions: i.acquisitions.map((a) => ({
        ...a,
        ...exactBasis('290000.00', { contractDate: a.contractDate, economicTransferDate: a.economicTransferDate }),
      })),
    }));
    const md = sheet(moved);
    const freigabe = section(md, 'Freigabe');
    expect(freigabe).toContain('- Stand: freigegeben, Werte inzwischen geändert\n');
    expect(freigabe).toContain(
      '- Gespeicherte Werte (weicht von den berechneten Werten ab): S Januar 2026, L Juni 2049, R Eigentümerin A (synthetisch) 291.000,00 €\n',
    );
    expect(freigabe).toMatch(/- Berechnete Werte: S Januar 2026, L Juni 2049, R Eigentümerin A \(synthetisch\) 281\.\d{3},\d{2} €\n/);
    expect(outcome(moved)).not.toEqual(outcome(released));
  });

  it('the H1c template: the known values filled in, the unknown ones „[…]“, the sheet named by version and checksum', () => {
    const freigabe = section(sheet(h1Sheet()), 'Freigabe');
    expect(freigabe).toContain(
      '> Für [Beispielobjekt Nord (synthetisch), Eigentümerin A (synthetisch), Vertrag vom 01.06.2024] wurde die Prognose für [2026] unter Einschluss der seit dem Gutachtenstichtag eingetretenen Änderungen geprüft. Erstes für die AfA offenes Jahr [2026, Grund: …]. Bestätigt werden der erste Monat [Januar 2026], das noch verfügbare Volumen [R Eigentümerin A (synthetisch) 291.000,00 €] und der letzte Monat einschließlich [Juni 2049]. Die AfA der Vorjahre ist abgestimmt. Abweichungen und Vorbehalte […]. Eintragsblatt [Version 1, SHA-256 siehe Begleitangabe]. Datum, Funktion und Form der Bestätigung […].\n',
    );
  });

  it('determinism (test 2): the same facts give the same bytes; a changed fact changes them', () => {
    const base = outcome(h1Sheet());
    expect(outcome(h1Sheet())).toEqual(base);
    // Neither "today" nor the order of the names map moves a byte: the sheet holds no time.
    expect(outcome({ ...h1Sheet(), today: day('2027-03-01') })).toEqual(base);
    expect(outcome({ ...h1Sheet(), partyNames: new Map([...NAMES].reverse()) })).toEqual(base);
    const changed = [
      h1Sheet({ releaseNote: `${h1Sheet().asset.shorterUsefulLives[0]?.releaseNote} geändert` }),
      h1Sheet({ declaredAfa: [declared('9000.01', 2025)] }),
      h1Sheet({ evidence: { ...gutachten([]).evidence, valuationDate: day('2025-08-01') } }),
      withInput(h1Sheet(), (i) => ({
        ...i,
        acquisitions: i.acquisitions.map((a) => ({
          ...a,
          ...exactBasis('299000.00', { contractDate: a.contractDate, economicTransferDate: a.economicTransferDate }),
        })),
      })),
    ];
    for (const c of changed) expect(outcome(c)).not.toEqual(base);
    expect(sheet(h1Sheet())).not.toMatch(/\d{2}:\d{2}|T\d{2}:/);
  });

  it('404 / 422 outcomes: no entry; FROM_START; a refusal before §59I names the schedule’s first reason (edge case 3)', () => {
    expect(outcome(h1Sheet(), '0000cccc-0000-4000-8000-000000000009')).toEqual({ kind: 'NO_ENTRY' });
    // An early Gutachten (Stichtag at the purchase): the shorter life from the start, no late entry. §59K (VC-X-160;
    // Entscheidung des Projektinhabers, 2026-12-29, B1; changed explicitly): it states its first open year, here the first
    // year 2024 (open), so FROM_START; without it, or with a later one, the sheet is served (entry-sheet-from-start.test.ts).
    const fromStart = h1Sheet({ evidence: { ...gutachten([]).evidence, date: day('2024-07-01'), valuationDate: day('2024-07-01') }, firstOpenYear: 2024 });
    expect(outcome(fromStart)).toEqual({ kind: 'NOT_APPLICABLE', reason: 'FROM_START' });
    const unallocated = withInput(h1Sheet(), (i) => ({ ...i, acquisitions: i.acquisitions.map((a) => ({ ...a, allocation: null })) }));
    const refused = outcome(unallocated);
    expect(refused.kind).toBe('NOT_APPLICABLE');
    const first = component(derive({ ...h1(), acquisitions: unallocated.acquisitions })).reasons[0]?.code;
    expect(refused).toEqual({ kind: 'NOT_APPLICABLE', reason: first });
  });

  it('rule 7: the schedule’s block names the sheet with its path, checksum and version; null where not applicable', () => {
    const input = h1Sheet();
    const schedule = derive({ ...h1(), partyNames: NAMES });
    const linked = withEntrySheets(schedule, input, registry, fp);
    const block = component(linked).shorterUsefulLifeRelease;
    const expected = entrySheetOf(input, W, registry, fp);
    expect(block?.entrySheet).toEqual({
      path: `/depreciation-assets/${input.asset.id}/shorter-life-entries/${W}/entry-sheet.md`,
      sha256: expected.kind === 'SHEET' ? expected.sha256 : 'none',
      version: 1,
    });
    // Additive: the rest of the schedule is unchanged.
    expect({ ...component(linked), shorterUsefulLifeRelease: null }).toEqual({ ...component(schedule), shorterUsefulLifeRelease: null });
  });

  it('no part is invented for an unknown owner (a sole owner shows one row), and a Party without a name reads as its id', () => {
    const md = sheet({ ...h1Sheet(), partyNames: new Map([[B, 'Eigentümer B (synthetisch)']]) });
    expect(md.match(/\| OWNER:/g)).toHaveLength(2);
    expect(md).toContain(`| OWNER:${A} | ${A} | 291.000,00 € |`);
  });
});
