import { describe, expect, it } from 'vitest';
import type { DeclaredAfa, ShorterUsefulLife } from './asset.js';
import { entrySheetOf, type EntrySheetInput } from './entry-sheet.js';
import { NAMES, PROPERTY_NAME } from './entry-sheet.test-support.js';
import type { Fingerprinter } from './fingerprint.js';
import { exactBasis, registry, sole } from './schedule-purchase.test-support.js';
import { A, B, W, day, eur, life, ownership } from './schedule.test-support.js';

/**
 * §59K edge case 9 (VC-X-160; Entscheidung des Projektinhabers, 2026-12-29, B6: „dasselbe Blatt“): the entry sheet of
 * VC-X-155 for an entry from the start entered after earlier years are closed. It names per owner the declared AfA and
 * which series it matched. The decision's example (synthetic, as H5c): building part 180,000.00 from April 2015,
 * completed 1958 (2 %), `n` = 30, first open year 2023; the `1/30` series through 2022 is 46,500.00, the band-rate
 * series 27,900.00. A late entry's sheet is unchanged (`entry-sheet-h1.test.ts` pins it byte for byte). No personal data.
 */

const fp: Fingerprinter = { sha256Hex: (text) => `fp:${text.length}` };
const NOTE = 'Restwert ab dem ersten offenen Jahr freigegeben, Steuerberatung (synthetisch)';
const declared = (value: string, partyId = A, throughYear = 2022): DeclaredAfa => ({
  partyId,
  throughYear,
  amount: eur(value),
  evidenceReference: `Steuerbescheide bis ${throughYear} (synthetisch)`,
});
const report = (firstOpenYear: number | null, declaredAfa: readonly DeclaredAfa[]): ShorterUsefulLife =>
  life({
    usefulLifeYears: 30,
    evidence: {
      source: 'Gutachten zur Restnutzungsdauer (synthetisch)',
      date: day('2015-04-01'),
      documentReference: 'Gutachten Nr. 0000-SYN',
      valuationDate: day('2015-04-01'),
    },
    reviewState: 'ADVISOR_CONFIRMED',
    releaseNote: NOTE,
    firstOpenYear,
    declaredAfa,
  });
const input = (entry: ShorterUsefulLife, twoOwners = false): EntrySheetInput => {
  const base = sole(exactBasis('180000.00', { contractDate: day('2015-03-01'), economicTransferDate: day('2015-04-01') }), {
    buildingCompletionYear: 1958,
    shorterUsefulLives: [entry],
  });
  const { from: _from, to: _to, ownerPartyId: _owner, ...rest } = base;
  const ownerships = twoOwners ? [ownership(A, '3/5', '2015-04-01', null, W), ownership(B, '2/5', '2015-04-01', null, W)] : rest.ownerships;
  return { ...rest, ownerships, partyNames: NAMES, propertyDisplayName: PROPERTY_NAME };
};
const sheet = (i: EntrySheetInput) => {
  const outcome = entrySheetOf(i, W, registry, fp);
  if (outcome.kind !== 'SHEET') throw new Error(JSON.stringify(outcome));
  return outcome.markdown;
};
const section = (md: string, heading: string) => {
  const start = md.indexOf(`## ${heading}`);
  const end = md.indexOf('\n## ', start + 1);
  return md.slice(start, end === -1 ? undefined : end);
};
const seriesLine = (matched: string) =>
  `  - Reihe der abgeschlossenen Jahre (§59K): 1/n-Reihe ab Beginn 46.500,00 €; Bandsatz-Reihe 27.900,00 €; die erklärte AfA entspricht ${matched}\n`;

describe('the entry sheet of an entry from the start with closed years (§59K edge case 9, VC-X-160)', () => {
  it('served like a late entry: S January 2023, L March 2045, the first open year 2023', () => {
    const md = sheet(input(report(2023, [declared('46500.00')])));
    expect(section(md, 'Vorjahre (bis 2022)')).toContain('## Vorjahre (bis 2022)');
    expect(section(md, 'Werte')).toContain(
      '- Umstellungsmonat S: Januar 2023\n- Letzter Monat L (einschließlich): März 2045\n- Monatszahl N = L − S + 1: 267\n',
    );
    expect(section(md, 'Erstes offenes Jahr')).toContain('- Jahr: 2023\n');
  });

  it('per owner the declared AfA and the series it matched: the 1/n series, the band-rate series, neither', () => {
    const vorjahre = (value: string) => section(sheet(input(report(2023, [declared(value)]))), 'Vorjahre');
    expect(vorjahre('46500.00')).toContain(
      '- Eigentümerin A (synthetisch): erklärte AfA bis 2022 46.500,00 € (Beleg: Steuerbescheide bis 2022 (synthetisch)); von DE berechnet 46.500,00 €; Differenz 0,00 €\n' +
        seriesLine('der 1/n-Reihe ab Beginn'),
    );
    expect(vorjahre('27900.00')).toContain('von DE berechnet 27.900,00 €; Differenz 0,00 €\n' + seriesLine('der Bandsatz-Reihe'));
    // Neither (and a cent off): the closed years show 1/n, the block open, both series named.
    for (const value of ['30000.00', '27900.01']) {
      expect(vorjahre(value)).toContain('(DECLARED_AFA_DIFFERS offen)\n' + seriesLine('keiner der beiden Reihen'));
    }
  });

  it('two owners: each owner on its own, one on the 1/n series and one on the band-rate series', () => {
    const md = section(sheet(input(report(2023, [declared('27900.00', A), declared('11160.00', B)]), true)), 'Vorjahre');
    expect(md).toContain(
      '  - Reihe der abgeschlossenen Jahre (§59K): 1/n-Reihe ab Beginn 27.900,00 €; Bandsatz-Reihe 16.740,00 €; die erklärte AfA entspricht der 1/n-Reihe ab Beginn\n',
    );
    expect(md).toContain(
      '  - Reihe der abgeschlossenen Jahre (§59K): 1/n-Reihe ab Beginn 18.600,00 €; Bandsatz-Reihe 11.160,00 €; die erklärte AfA entspricht der Bandsatz-Reihe\n',
    );
  });

  it('O = Y1: FROM_START, no sheet (422 as before); without O the sheet names the first open year as missing, no series line', () => {
    expect(entrySheetOf(input(report(2015, [])), W, registry, fp)).toEqual({ kind: 'NOT_APPLICABLE', reason: 'FROM_START' });
    const md = sheet(input(report(null, [declared('46500.00')])));
    expect(section(md, 'Erstes offenes Jahr')).toContain('- Jahr: fehlt\n');
    expect(md).toContain('- Umstellungsmonat S: nicht bestimmbar: erstes offenes Jahr fehlt\n');
    expect(md).not.toContain('Reihe der abgeschlossenen Jahre');
  });
});
