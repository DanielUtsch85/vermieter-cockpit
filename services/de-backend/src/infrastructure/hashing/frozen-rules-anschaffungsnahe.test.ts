import { describe, expect, it } from 'vitest';
import { ruleVersionHash } from '../../domains/depreciation/index.js';
import { DE_ANSCHAFFUNGSNAHE_V1 } from '../../domains/taxation/index.js';
import type { BusinessDate } from '../../shared/index.js';
import { sha256Fingerprinter } from './sha256-fingerprinter.js';

/**
 * The counter-checks of `DE_ANSCHAFFUNGSNAHE@1` (§59F, §58M, §58B, VC-X-156), moved out of `frozen-rules.test.ts`
 * unchanged when that file passed the size limit (coding-guidelines §3). The pinned hash itself stays in
 * `frozen-rules.test.ts`'s `PINNED`; here each change made in place is undone on a copy and must give the hash pinned
 * before it, and each new parameter must move the hash.
 */

/** The change note VC-X-38 Part 2 added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const PART_2_NOTE = '; VC-X-38 Part 2 in place: performance.partialTreatment, Entscheidung des Projektinhabers 2026-11-02 (239-2), api-design §59F';
/** The change note VC-X-27 (§58M) added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const HAUSGELD_NOTE =
  '; VC-X-27 in place: hausgeldMaintenance, Prüfbericht 2026-11-01, Frage 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidung des Projektinhabers 2026-11-04, api-design §58M';
/** `performance.legalBasis` of `DE_ANSCHAFFUNGSNAHE@1` before 2026-12-18 (the Fundstelle BMF 20.10.2017). */
const LEGAL_BASIS_BEFORE_FUNDSTELLE = '§ 6 Abs. 1 Nr. 1a EStG; BMF 20.10.2017, Rn. 1 ff. (Durchführung der Maßnahme)';
/** The change note VC-X-56 (§58M Amendment) added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const VC_X_56_NOTE =
  '; VC-X-56 in place: hausgeldMaintenance.lines MAINTENANCE/CAPITALIZED and aboveThreshold, Steuerrecherche 2026-12-18, D1–D4 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers 2026-12-18 und 2026-12-20, api-design §58M Amendment VC-X-56';
/** The change note VC-X-138 (§58B Amendment of 2026-12-26) added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const VC_X_138_NOTE =
  '; VC-X-138 in place: unlinkedCapitalized, Anweisung des Projektinhabers 2026-12-26 (B4) und Entscheidung des Projektinhabers 2026-12-27, api/taxation.md §58B Amendment of 2026-12-26; BFH 14.06.2016, IX R 25/14 (Recherche 2026-12-13, nicht von einer Fachperson bestätigt; beratungsfragen.md §14)';
/** The change note VC-X-138 Part 2 (§58B Amendment of 2026-12-27) added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const VC_X_138_P2_NOTE =
  '; VC-X-138 Part 2 in place: treatment, Entscheidung des Projektinhabers 2026-12-28, api/taxation.md §58B Amendment of 2026-12-27; Steuerrecherche 2026-12-27, G2c (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-27)';
/** The change note VC-X-156 (§59F Amendment "work across the transfer date") added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const VC_X_156_NOTE =
  '; VC-X-156 in place: performance.partialTreatment at the window start (straddledEdge START_AND_END, beforeTransferPart, beforeTransferCategories), Entscheidung des Projektinhabers 2026-12-28 (H1–H8, Punkt 8) und 2026-12-29, api/depreciation.md §59F Amendment VC-X-156; Steuerrecherche 2026-12-28, H4 (mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 28.12.2026)';
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-156: `straddledEdge` `END`, without the part before the transfer and its change note. */
const beforeVcx156 = (v: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const partial = v.parameters.performance.partialTreatment;
  if (partial === undefined) return v;
  const { beforeTransferPart: _part, beforeTransferCategories: _categories, ...rest } = partial;
  return {
    ...v,
    parameters: { ...v.parameters, performance: { ...v.parameters.performance, partialTreatment: { ...rest, straddledEdge: 'END' } } },
    source: v.source.replace(VC_X_156_NOTE, ''),
  };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-138 Part 2: without `treatment` and its change note (and before VC-X-156). */
const beforeVcx138p2 = (rule: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const v = beforeVcx156(rule);
  const { treatment: _withdrawn, ...parameters } = v.parameters;
  return { ...v, parameters, source: v.source.replace(VC_X_138_P2_NOTE, '') };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-138: without `unlinkedCapitalized` and its change note (and before Part 2). */
const beforeVcx138 = (rule: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const v = beforeVcx138p2(rule);
  const { unlinkedCapitalized: _withdrawn, ...parameters } = v.parameters;
  return { ...v, parameters, source: v.source.replace(VC_X_138_NOTE, '') };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-56: no capitalised line, manual review above 15 %, no change note (and before VC-X-138). */
const beforeVcx56 = (rule: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const v = beforeVcx138(rule);
  const q = v.parameters.hausgeldMaintenance;
  if (q === undefined) return v;
  const lines = q.lines.filter((line) => !(line.taxCategory === 'MAINTENANCE' && line.treatment === 'CAPITALIZED'));
  return {
    ...v,
    parameters: { ...v.parameters, hausgeldMaintenance: { ...q, lines, aboveThreshold: 'NO_SUGGESTION_MANUAL_REVIEW' } },
    source: v.source.replace(VC_X_56_NOTE, ''),
  };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before 2026-12-18: the old Fundstelle in `performance.legalBasis` (and before VC-X-56). */
const beforeFundstelle = (v: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const old = beforeVcx56(v);
  return {
    ...old,
    parameters: { ...old.parameters, performance: { ...old.parameters.performance, legalBasis: LEGAL_BASIS_BEFORE_FUNDSTELLE } },
  };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-27: without `hausgeldMaintenance` and its change note (and with the old Fundstelle). */
const beforeHausgeld = (v: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const old = beforeFundstelle(v);
  const { hausgeldMaintenance: _withdrawn, ...parameters } = old.parameters;
  return { ...old, parameters, source: old.source.replace(HAUSGELD_NOTE, '') };
};
/** The change note of §59H (VC-X-101) in `DE_AFA_MOVABLE_LINEAR@1`'s `source`. */

describe('the counter-checks of DE_ANSCHAFFUNGSNAHE@1 (§60)', () => {
  it('counter-checks on a copy of the check rule (§59F): the search range days and the outer bound change the hash; the version before VC-X-38 had the pinned e8e55a58…c3ff', () => {
    const v = beforeHausgeld(DE_ANSCHAFFUNGSNAHE_V1);
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    for (const performance of [
      { ...v.parameters.performance, undatedReadAfterWindowDays: 366 },
      { ...v.parameters.performance, plausibleYearsFromSourceDate: 4 },
    ]) {
      expect(hash({ ...v, parameters: { ...v.parameters, performance } })).not.toBe(hash(v));
    }
    const { performance: _withdrawn, ...withoutPerformance } = v.parameters;
    const before = {
      ...v,
      parameters: withoutPerformance as typeof v.parameters,
      source: v.source.replace(
        '; VC-X-38 in place: Prüfbericht 2026-11-01, Fragen 14, 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); owner decision 2026-11-01, api-design §59F' +
          PART_2_NOTE,
        '',
      ),
    };
    expect(hash(before)).toBe('e8e55a5894d1eed98cd53e772c539d06a4c7ca1e7ca1c93200e2dd81fdc7c3ff');
  });

  it('counter-checks on a copy of the check rule (VC-X-38 Part 2): the partial treatment changes the hash; the version before it had the pinned 6f14e4ac…1c57', () => {
    const v = beforeHausgeld(DE_ANSCHAFFUNGSNAHE_V1);
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const partial = v.parameters.performance.partialTreatment;
    expect(partial).toBeDefined();
    const withPartial = (p: object | undefined) => ({
      ...v,
      parameters: { ...v.parameters, performance: { ...v.parameters.performance, partialTreatment: p } },
    });
    expect(hash(withPartial({ ...partial, grossWindowPart: 'PRO_RATA_HALF_EVEN' }) as typeof v)).not.toBe(hash(v));
    const { partialTreatment: _withdrawn, ...performanceBefore } = v.parameters.performance;
    const before = { ...v, parameters: { ...v.parameters, performance: performanceBefore }, source: v.source.replace(PART_2_NOTE, '') };
    expect(before.source).not.toBe(v.source);
    expect(hash(before)).toBe('6f14e4ac6a9639f1cabb134036519af8f64bbd73ae430c0b1e7f44cfc5111c57');
  });

  it('counter-checks on a copy of the check rule (review of #252): the straddled edge changes the hash; without it the pinned dadb1895…6587', () => {
    const v = beforeHausgeld(DE_ANSCHAFFUNGSNAHE_V1);
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const partial = v.parameters.performance.partialTreatment;
    expect(partial?.straddledEdge).toBe('END');
    const withPartial = (p: object) =>
      ({ ...v, parameters: { ...v.parameters, performance: { ...v.parameters.performance, partialTreatment: p } } }) as typeof v;
    expect(hash(withPartial({ ...partial, straddledEdge: 'BOTH' }))).not.toBe(hash(v));
    const { straddledEdge: _withdrawn, ...partialBefore } = partial ?? {};
    expect(hash(withPartial(partialBefore))).toBe('dadb1895baf30b42ea3dd5029e04a1888fc7dc96c1d7cab155efc397d7ad6587');
  });

  it('counter-checks on a copy of the check rule (VC-X-27, §58M): each Hausgeld parameter changes the hash; without it the former pinned d4e797c4…9f45', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const q = v.parameters.hausgeldMaintenance;
    expect(q?.statementsUntil).toBe('SEARCH_RANGE_END');
    expect(v.source).toContain(HAUSGELD_NOTE);
    for (const changed of [
      { ...q, statementsUntil: 'OUTER_BOUND_END' },
      { ...q, statementsFrom: 'SEARCH_RANGE_START' },
      { ...q, judgedLines: ['RECOVERABLE', 'NON_RECOVERABLE'] },
      { ...q, lines: [{ taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE' }] },
    ]) {
      expect(hash({ ...v, parameters: { ...v.parameters, hausgeldMaintenance: changed } } as typeof v)).not.toBe(hash(v));
    }
    expect(hash(beforeHausgeld(v))).toBe('d4e797c45dc1c24b7c2d389bdfaccd9a73756ec7e0b65c7413639fba712a9f45');
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
  });

  it('counter-checks on a copy of the check rule (2026-12-18): the Fundstelle in performance.legalBasis changes the hash; with the old one the former pinned 7cbb166d…5eae', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    expect(v.parameters.performance.legalBasis).toBe(
      '§ 6 Abs. 1 Nr. 1a EStG (Durchführung der Maßnahme); BMF 26.01.2026, BStBl I S. 272, Rn. 54–68 (ersetzt BMF 20.10.2017)',
    );
    expect(hash(beforeFundstelle(v))).not.toBe(hash(v));
    expect(hash(beforeFundstelle(v))).toBe('7cbb166d2593d3af818f039a68048bba8948cf672fd8b01bfa61dee8e78c5eae');
  });

  it('counter-checks on a copy of the check rule (VC-X-56, §58M Amendment): each aboveThreshold value and the new line change the hash; without them the former pinned cc6c1494…f2c2', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const q = v.parameters.hausgeldMaintenance;
    const above = q?.aboveThreshold;
    expect(typeof above).toBe('object');
    expect(q?.lines).toContainEqual({ taxCategory: 'MAINTENANCE', treatment: 'CAPITALIZED' });
    expect(v.source).toContain(VC_X_56_NOTE);
    for (const changed of [
      { suggestion: 'CAPITALIZED_ALL' },
      { notItemized: 'FINAL' },
      { reversal: 'STATEMENT_PERIOD_UNTIL_YEAR' },
      { basis: 'UNIT_SHARE_NET' },
      { legalBasis: '§ 6 Abs. 1 Nr. 1a EStG' },
      { source: 'Recherche' },
    ]) {
      const hausgeldMaintenance = { ...q, aboveThreshold: { ...(above as object), ...changed } };
      expect(hash({ ...v, parameters: { ...v.parameters, hausgeldMaintenance } } as typeof v)).not.toBe(hash(v));
    }
    const oneLess = { ...q, lines: q?.lines.slice(0, 2) };
    expect(hash({ ...v, parameters: { ...v.parameters, hausgeldMaintenance: oneLess } } as typeof v)).not.toBe(hash(v));
    expect(hash(beforeVcx56(v))).toBe('cc6c149486bfe810ab8a4b65ccb489ee542f6c67356acf2643198a6f7df2fec2');
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
  });

  it('counter-checks on a copy of the check rule (VC-X-138, §58B Amendment of 2026-12-26): another unlinkedCapitalized value, or none, changes the hash; without it and its note the former pinned 0152f9a9…5c47', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    expect(v.parameters.unlinkedCapitalized).toBe('LISTED_UPPER_BOUND_NOT_FINAL');
    expect(v.source).toContain(VC_X_138_NOTE);
    const other = { ...v, parameters: { ...v.parameters, unlinkedCapitalized: 'LISTED_ONLY' } } as unknown as typeof v;
    expect(hash(other)).not.toBe(hash(v));
    const { unlinkedCapitalized: _withdrawn, ...without } = v.parameters;
    expect(hash({ ...v, parameters: without })).not.toBe(hash(v));
    expect(hash(beforeVcx138(v))).toBe('0152f9a90222a3d2eede5c5b7e733707360f1c60b73b0d85d6dc9462531a5c47');
  });

  it('counter-checks on a copy of the check rule (VC-X-138 Part 2, §58B Amendment of 2026-12-27): another value or reason, or no parameter, changes the hash; without it and its note the former pinned b59b3661…12c3', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const t = v.parameters.treatment;
    expect(t).toEqual({ values: ['COUNTS', 'EXCLUDED', 'OPEN'], exclusionReasons: ['EXTENSION', 'ANNUAL_MAINTENANCE', 'LATER_DAMAGE', 'NOT_BUILDING_WORK'] });
    expect(v.source).toContain(VC_X_138_P2_NOTE);
    for (const changed of [
      { ...t, values: ['COUNTS', 'EXCLUDED'] },
      { ...t, exclusionReasons: ['EXTENSION', 'ANNUAL_MAINTENANCE', 'LATER_DAMAGE'] },
    ]) {
      expect(hash({ ...v, parameters: { ...v.parameters, treatment: changed } } as typeof v)).not.toBe(hash(v));
    }
    const { treatment: _withdrawn, ...without } = v.parameters;
    expect(hash({ ...v, parameters: without })).not.toBe(hash(v));
    expect(hash(beforeVcx138p2(v))).toBe('b59b3661aed4c7baa2a5fddfc3cb9508e71a5b387cadc6138e31ed09cda612c3');
  });

  it('counter-checks on a copy of the check rule (VC-X-156, §59F Amendment): the straddled edge, the part before the transfer and each category change the hash; without them and the note the former pinned 9f916261…6ad0', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const partial = v.parameters.performance.partialTreatment;
    expect(partial?.straddledEdge).toBe('START_AND_END');
    expect(partial?.beforeTransferPart).toBe('OPEN_UNTIL_CLASSIFIED');
    expect(partial?.beforeTransferCategories).toEqual(['BUILDING_ACQUISITION_COST', 'ADDITIONAL_PURCHASE_PRICE', 'PRODUCTION_COST', 'ADVANCE_WERBUNGSKOSTEN']);
    expect(v.source).toContain(VC_X_156_NOTE);
    const withPartial = (p: object) =>
      ({ ...v, parameters: { ...v.parameters, performance: { ...v.parameters.performance, partialTreatment: p } } }) as typeof v;
    const { beforeTransferPart: _part, beforeTransferCategories: _categories, ...rest } = partial ?? {};
    for (const changed of [
      { ...partial, straddledEdge: 'END' },
      { ...partial, beforeTransferPart: 'DEDUCTIBLE' },
      { ...rest, beforeTransferCategories: partial?.beforeTransferCategories },
      { ...partial, beforeTransferCategories: ['BUILDING_ACQUISITION_COST', 'ADDITIONAL_PURCHASE_PRICE', 'PRODUCTION_COST'] },
      { ...rest, beforeTransferPart: partial?.beforeTransferPart },
    ]) {
      expect(hash(withPartial(changed))).not.toBe(hash(v));
    }
    expect(hash({ ...v, source: v.source.replace(VC_X_156_NOTE, '') })).not.toBe(hash(v));
    expect(hash(beforeVcx156(v))).toBe('9f916261eb1941d904548f49de65251389cc09cc5e256961d903f2d09d6e6ad0');
  });
});
