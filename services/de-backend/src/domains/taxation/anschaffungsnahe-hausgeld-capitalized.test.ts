import { describe, expect, it } from 'vitest';
import { RuleRegistry, type RuleVersion } from '../../shared/index.js';
import { R1, check, eur, example, flagOf, judged, keys, line, performed, reasonsOf, statement } from './anschaffungsnahe-hausgeld.test-support.js';
import type { HausgeldStatement } from './anschaffungsnahe-hausgeld.js';
import { DE_ANSCHAFFUNGSNAHE_V1, type AnschaffungsnaheParameters, type HausgeldMaintenanceParameters } from './rules/de-anschaffungsnahe.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import type { TaxClassification } from './tax-classification.js';

/**
 * §58M Amendment (VC-X-56, items 4–6, 9; Steuerrecherche 2026-12-18, D1 and D3, mündlich bestätigt durch den
 * Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18 and 2026-12-20): above
 * 15 % an itemised cost line performed wholly in the window is suggested `CAPITALIZED`; the lines not capitalised on this
 * Acquisition hold the check open, each with its cause. §58M's example (b) (synthetic): L1 = st-2027/3 (June–July 2027),
 * L3 = st-2029/2 (across the window's end), L4 = st-2029/3 (January 2029).
 */

const itemised = (
  statementId: string,
  position: number,
  net: string,
  p: ReturnType<typeof performed> | null,
  unitShare: string,
  extra: Partial<TaxClassification> = {},
) =>
  judged(statementId, position, net, p, { costLine: { unitShare: eur(unitShare), itemized: true }, sourceReferences: ['Rechnung der Verwaltung'], ...extra });

/** Example (b) with every maintenance line itemised; `l1` replaces L1's classification. */
function itemisedExample(l1?: TaxClassification): HausgeldStatement[] {
  const [s26, s27, s28, s29] = example(performed('2029-01-10', '2029-01-20')) as [HausgeldStatement, HausgeldStatement, HausgeldStatement, HausgeldStatement];
  const relabel = (st: HausgeldStatement, changes: Record<number, TaxClassification>) => ({
    ...st,
    lines: st.lines.map((l) => (changes[l.position] === undefined ? l : { ...l, current: changes[l.position] as TaxClassification })),
  });
  return [
    s26,
    relabel(s27, { 3: l1 ?? itemised('st-2027', 3, '1680.67', performed('2027-06-01', '2027-07-15'), '2000.00') }),
    s28,
    relabel(s29, {
      2: itemised('st-2029', 2, '2521.01', performed('2029-02-15', '2029-04-14', [['2029-03-15', '1500.00']]), '3000.00', {
        sourceReferences: ['Leistungsaufstellung der Verwaltung'],
      }),
      3: itemised('st-2029', 3, '2016.81', performed('2029-01-10', '2029-01-20'), '2400.00'),
    }),
  ];
}

const manualReview = (() => {
  const v = DE_ANSCHAFFUNGSNAHE_V1;
  const q = v.parameters.hausgeldMaintenance as HausgeldMaintenanceParameters;
  const parameters: AnschaffungsnaheParameters = { ...v.parameters, hausgeldMaintenance: { ...q, aboveThreshold: 'NO_SUGGESTION_MANUAL_REVIEW' } };
  const changed: RuleVersion<AnschaffungsnaheParameters> = { ...v, parameters };
  return new RuleRegistry([...TAXATION_RULE_VERSIONS.filter((r) => r.ruleCode !== 'DE_ANSCHAFFUNGSNAHE'), changed]);
})();

type AboveLine = { readonly statementId: string; readonly position: number; readonly cause?: string };
const aboveLines = (c: ReturnType<typeof check>) => (flagOf(c, 'HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH') as unknown as { lines: AboveLine[] }).lines;
const suggestions = (c: ReturnType<typeof check>) => c.sources.map((e) => [keys([e])[0], e.suggestedTreatment]);

describe('a cost line above 15 % (§58M Amendment, VC-X-56)', () => {
  it('itemised and wholly in the window: suggested CAPITALIZED, its year among affectedYears; across the end never; the causes NOT_CLASSIFIED and STRADDLES_WINDOW', () => {
    const c = check(itemisedExample());
    expect([c.status, c.percentOfBasis, c.sum]).toEqual(['ABOVE_THRESHOLD', '15.76', eur('31197.48')]);
    expect(suggestions(c)).toEqual([
      ['R1', 'CAPITALIZED'],
      ['st-2027/3', 'CAPITALIZED'],
      ['st-2029/2', null],
      ['st-2029/3', 'CAPITALIZED'],
    ]);
    expect(c.affectedYears).toEqual([2027, 2029]);
    expect(reasonsOf(c)).toEqual(['WEG_STATEMENT_MISSING', 'HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD']);
    expect(aboveLines(c).map((l) => [l.position, l.cause])).toEqual([
      [3, 'NOT_CLASSIFIED'],
      [2, 'STRADDLES_WINDOW'],
      [3, 'NOT_CLASSIFIED'],
    ]);
  });

  it('a line not itemised: no suggestion, cause NOT_ITEMIZED before STRADDLES_WINDOW, and HAUSGELD_LINE_NOT_ITEMIZED after the other reasons', () => {
    const notItemised = judged('st-2027', 3, '1680.67', performed('2027-06-01', '2027-07-15'));
    const c = check(itemisedExample(notItemised));
    expect(suggestions(c)[1]).toEqual(['st-2027/3', null]);
    expect(c.affectedYears).toEqual([2027, 2029]);
    expect(reasonsOf(c)).toEqual(['WEG_STATEMENT_MISSING', 'HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD', 'HAUSGELD_LINE_NOT_ITEMIZED']);
    const lines = aboveLines(c);
    expect(lines.map((l) => [l.statementId, l.cause])).toEqual([
      ['st-2027', 'NOT_ITEMIZED'],
      ['st-2029', 'STRADDLES_WINDOW'],
      ['st-2029', 'NOT_CLASSIFIED'],
    ]);
    // Not itemised and across the end: NOT_ITEMIZED first (§58M's example (b), every line not itemised).
    const b = check(example(performed('2029-01-10', '2029-01-20')));
    expect(aboveLines(b).map((l) => l.cause)).toEqual(['NOT_ITEMIZED', 'NOT_ITEMIZED', 'NOT_ITEMIZED']);
  });

  it('capitalised on this check: still summed, no longer among the open lines; the flag goes once every line is capitalised or straddling is split', () => {
    const capitalised = itemised('st-2027', 3, '1680.67', performed('2027-06-01', '2027-07-15'), '2000.00', {
      treatment: 'CAPITALIZED',
      anschaffungsnaheAcquisitionId: 'acq-q',
      treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
    });
    const c = check(itemisedExample(capitalised));
    expect([c.status, c.sum]).toEqual(['ABOVE_THRESHOLD', eur('31197.48')]);
    expect(suggestions(c)[1]).toEqual(['st-2027/3', 'CAPITALIZED']);
    const lines = aboveLines(c);
    expect(lines.map((l) => `${l.statementId}/${l.position}`)).toEqual(['st-2029/2', 'st-2029/3']);
  });

  it('capitalised on another Acquisition: that check’s, never summed here (only once, §58B)', () => {
    const elsewhere = itemised('st-2027', 3, '1680.67', performed('2027-06-01', '2027-07-15'), '2000.00', {
      treatment: 'CAPITALIZED',
      anschaffungsnaheAcquisitionId: 'acq-other',
      treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
    });
    const c = check(itemisedExample(elsewhere));
    expect(keys([...c.sources, ...c.excluded, ...c.undetermined])).not.toContain('st-2027/3');
    expect([c.sum, c.status]).toEqual([eur('29516.81'), 'NOT_ABOVE_THRESHOLD']);
  });

  it('back below 15 %: a line capitalised on this check carries ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE, as a split does', () => {
    const capitalised = itemised('st-2027', 3, '1680.67', performed('2027-06-01', '2027-07-15'), '2000.00', {
      treatment: 'CAPITALIZED',
      anschaffungsnaheAcquisitionId: 'acq-q',
      treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
    });
    // (a): L4 after the window, 14.74 %.
    const [s26, s27, s28, s29] = example(performed('2029-05-02', '2029-05-20'));
    const statements = [
      s26,
      { ...s27, lines: s27!.lines.map((l) => (l.position === 3 ? { ...l, current: capitalised } : l)) },
      s28,
      s29,
    ] as HausgeldStatement[];
    const c = check(statements);
    expect([c.status, c.percentOfBasis, c.affectedYears]).toEqual(['NOT_ABOVE_THRESHOLD', '14.74', []]);
    const l1 = c.sources.find((e) => e.sourceId === 'st-2027' && e.sourcePosition === 3);
    expect(l1?.flags).toContainEqual({ code: 'ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE', details: { acquisitionId: 'acq-q' } });
    expect(flagOf(c, 'HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH')).toBeUndefined();
  });

  it('a rule version with "NO_SUGGESTION_MANUAL_REVIEW" keeps VC-X-27: itemised lines are not suggested, no cause, no HAUSGELD_LINE_NOT_ITEMIZED', () => {
    const c = check(itemisedExample(judged('st-2027', 3, '1680.67', performed('2027-06-01', '2027-07-15'))), { registry: manualReview });
    expect(suggestions(c)).toEqual([
      ['R1', 'CAPITALIZED'],
      ['st-2027/3', null],
      ['st-2029/2', null],
      ['st-2029/3', null],
    ]);
    expect(c.affectedYears).toEqual([2027]);
    expect(reasonsOf(c)).toEqual(['WEG_STATEMENT_MISSING', 'HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD']);
    const lines = (flagOf(c, 'HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH') as { lines: object[] }).lines;
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(l).not.toHaveProperty('cause');
  });

  it('a statement superseded after a capitalisation (open question 9): the successor’s line starts unjudged with PREDECESSOR_CLASSIFIED', () => {
    const successor = statement(2027, () => [
      { ...line(3, 'Instandsetzung Fassade', '2000.00', null), predecessor: { statementId: 'st-2027-old', classificationId: 'c-old-3' } },
      { ...line(4, 'Verwaltervergütung', '600.00', null), predecessor: null },
    ]);
    const [s26, , s28, s29] = itemisedExample();
    const c = check([s26, successor, s28, s29] as HausgeldStatement[], { sources: [R1] });
    const unjudged = (flagOf(c, 'WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED') as unknown as { lines: { position: number; flags?: unknown }[] }).lines;
    expect(unjudged.map((l) => [l.position, l.flags])).toEqual([
      [3, [{ code: 'PREDECESSOR_CLASSIFIED', details: { statementId: 'st-2027-old', classificationIds: ['c-old-3'] } }]],
      [4, undefined],
    ]);
    expect(reasonsOf(c)).toContain('WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED');
  });
});
