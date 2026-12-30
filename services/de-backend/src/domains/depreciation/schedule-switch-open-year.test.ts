import { describe, expect, it } from 'vitest';
import type { DeclaredAfa, ShorterUsefulLife } from './asset.js';
import { DE_AFA_BUILDING_LINEAR_V2 } from './rules/de-afa-building-linear.js';
import type { ScheduleInput } from './schedule.js';
import { amount, codes, component, deriveReleased as derive, exactBasis, ownerIn, registry, sole, yearOf } from './schedule-purchase.test-support.js';
import { EXTENSION, item, owner } from './schedule-items.test-support.js';
import { A, B, C, W, X, acquisition, capitalized, day, eur, life, ownership } from './schedule.test-support.js';

const previousDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
import { shorterLifeCaseOf, switchPlanOf } from './shorter-life.js';
import { computeVersionEntries } from './version-compute.js';
import { inputFingerprint, truncateInputs } from './version-fingerprint.js';
import { identity, live } from './version.test-support.js';

/**
 * §59I (VC-X-102; Entscheidung des Projektinhabers, 2026-12-15): the switch to a shorter useful life at the Stichtag's
 * month, never before January of the entry's first open year `O`; the last month `L = B + 12·n − 1` from the base month.
 * §59I's example (synthetic): one owner A 1/1, basis 300,000.00, first month January 2020, completed 1990 (band 2 %,
 * shorter below 50 years), a Gutachten of `n` = 30 years with the Stichtag 2024-07-01, released by the advisor.
 */

const NOTE = 'Restwert ab dem ersten offenen Jahr freigegeben, Steuerberatung (synthetisch)';
const declared = (value: string, throughYear: number, partyId = A): DeclaredAfa => ({
  partyId,
  throughYear,
  amount: eur(value),
  evidenceReference: `Steuerbescheide bis ${throughYear} (synthetisch)`,
});
const gutachten = (valuationDate: string, firstOpenYear: number | null, overrides: Partial<ShorterUsefulLife> = {}): ShorterUsefulLife =>
  life({
    usefulLifeYears: 30,
    evidence: {
      source: 'Gutachten zur Restnutzungsdauer',
      date: day(valuationDate),
      documentReference: 'Gutachten Nr. 0000-SYN',
      valuationDate: day(valuationDate),
    },
    reviewState: 'ADVISOR_CONFIRMED',
    releaseNote: NOTE,
    firstOpenYear,
    ...overrides,
  });
const example = (entries: readonly ShorterUsefulLife[]): ScheduleInput =>
  sole(
    exactBasis('300000.00', { contractDate: day('2019-12-01'), economicTransferDate: day('2020-01-01') }),
    { buildingCompletionYear: 1990, shorterUsefulLives: entries },
    { from: 2020, to: 2060 },
  );
const amounts = (input: ScheduleInput, years: readonly number[]) => {
  const c = component(derive(input));
  // A year after the last one with AfA is not listed: null, as a year without an amount.
  return years.map((y) => {
    const found = c.years.find((x) => x.year === y);
    return found === undefined ? null : amount(ownerIn(found, A)?.amount);
  });
};
const total = (input: ScheduleInput) =>
  component(derive(input))
    .years.map((y) => BigInt((ownerIn(y, A)?.amount?.amount ?? '0').replace('.', '')))
    .reduce((s, x) => s + x, 0n);
const flagsOf = (input: ScheduleInput, year: number) => codes(ownerIn(yearOf(component(derive(input)), year), A)?.flags ?? []);
const reasonsOf = (input: ScheduleInput, year: number) => ownerIn(yearOf(component(derive(input)), year), A)?.reasons ?? [];

describe('the switch plan (§59I rules 3 and 4, pure)', () => {
  const parameters = DE_AFA_BUILDING_LINEAR_V2.parameters.shorterUsefulLife;
  const F = 2020 * 12;
  const plan = (valuationDate: string, firstOpenYear: number | null, evidenceDate = valuationDate) =>
    switchPlanOf({ firstMonth: F, valuationDate: day(valuationDate), evidenceDate: day(evidenceDate), firstOpenYear, usefulLifeYears: 30, parameters });

  it('O in or before the Stichtag’s year: S is the Stichtag’s month; L counted from it', () => {
    expect(plan('2024-07-01', 2023)).toMatchObject({
      kind: 'SWITCH',
      baseMonth: 2024 * 12 + 6,
      switchMonth: 2024 * 12 + 6,
      lastMonth: 2054 * 12 + 5,
      closedYears: null,
    });
    expect(plan('2024-07-01', 2024)).toMatchObject({ switchMonth: 2024 * 12 + 6, closedYears: null });
  });

  it('O after the Stichtag’s year: S January of O, L unchanged, the years from the Stichtag’s through O − 1 closed', () => {
    expect(plan('2024-07-01', 2026)).toMatchObject({
      switchMonth: 2026 * 12,
      lastMonth: 2054 * 12 + 5,
      closedYears: { from: 2024, to: 2025, firstOpenYear: 2026 },
    });
  });

  it('no January rule: a Stichtag on 1 January and one in July of the same year switch in different months', () => {
    expect(plan('2024-01-01', 2023)).toMatchObject({ switchMonth: 2024 * 12, lastMonth: 2053 * 12 + 11 });
    expect(plan('2024-12-31', 2023)).toMatchObject({ switchMonth: 2024 * 12 + 11, lastMonth: 2054 * 12 + 10 });
  });

  it('a Stichtag in the first year after F: FROM_START (S = F) with O = Y1; without O the first open year missing (§59K rule 1); the document of the first year', () => {
    // §59K (VC-X-160) changes this test explicitly: an entry from the start needs O; before, `null` was FROM_START too.
    expect(plan('2020-07-01', null)).toMatchObject({ kind: 'SWITCH', switchMonth: F, firstOpenYearMissing: true, fromStart: true });
    expect(plan('2020-07-01', 2020).kind).toBe('FROM_START');
  });

  it('a late document with an early Stichtag: O needed; O ≤ Y1 FROM_START, O > Y1 the switch at January of O with L from F', () => {
    expect(plan('2020-07-01', null, '2027-03-01')).toMatchObject({ kind: 'SWITCH', switchMonth: F, firstOpenYearMissing: true });
    expect(plan('2020-07-01', 2020, '2027-03-01').kind).toBe('FROM_START');
    expect(plan('2020-07-01', 2023, '2027-03-01')).toMatchObject({ switchMonth: 2023 * 12, lastMonth: 2049 * 12 + 11, closedYears: { from: 2020, to: 2022 } });
  });

  it('a late Stichtag without O: the first open year missing, S at the Stichtag’s month meanwhile', () => {
    expect(plan('2024-07-01', null)).toMatchObject({ switchMonth: 2024 * 12 + 6, firstOpenYearMissing: true, closedYears: null });
  });

  it('the case names FIRST_OPEN_YEAR after RELEASE_NOTE and before DECLARED_AFA; the threshold ignores O', () => {
    const c = shorterLifeCaseOf({
      entry: gutachten('2024-07-01', null, { reviewState: 'CONFIRMED', releaseNote: null }),
      contractDate: day('2019-12-01'),
      firstMonth: F,
      parameters,
      thresholdOf: () => 50,
    });
    expect(c).toMatchObject({
      kind: 'FROM_EVIDENCE_YEAR',
      fromYear: 2024,
      shorter: true,
      releaseMissing: ['ADVISOR_CONFIRMED', 'RELEASE_NOTE', 'FIRST_OPEN_YEAR', 'CONFIRMED_VALUES'],
    });
    const late = shorterLifeCaseOf({
      entry: gutachten('2024-07-01', 2030, { usefulLifeYears: 45 }),
      contractDate: day('2019-12-01'),
      firstMonth: F,
      parameters,
      thresholdOf: () => 50,
    });
    // (2024 − 2020) + 45 = 49 < 50: shorter, whatever O.
    expect(late).toMatchObject({ shorter: true });
  });

  it('edge case 7: a Stichtag in the contract year before the first year, with a late document, is judged from Y1 (max(YE, Y1)), n at the threshold not shorter', () => {
    const c = shorterLifeCaseOf({
      entry: gutachten('2019-12-15', 2023, {
        usefulLifeYears: 50,
        evidence: { source: 'Gutachten', date: day('2027-03-01'), documentReference: 'Gutachten Nr. 0000-SYN', valuationDate: day('2019-12-15') },
      }),
      contractDate: day('2019-12-01'),
      firstMonth: F,
      parameters,
      thresholdOf: () => 50,
    });
    // (max(2019, 2020) − 2020) + 50 = 50, not below 50: the band stays; from YE it would read 49 and be shorter.
    expect(c).toMatchObject({ kind: 'FROM_EVIDENCE_YEAR', yearsFromFirstYear: 50, shorter: false });
  });
});

describe('§59I’s example (the columns O = 2023 and O = 2026)', () => {
  it('O = 2023: the band to June 2024, from July each month 1/360 of 273,000.00; 2024 7,550.00, 9,100.00 a year, 2054 4,550.00', () => {
    const input = example([gutachten('2024-07-01', 2023, { declaredAfa: [declared('24000.00', 2023)] })]);
    expect(amounts(input, [2020, 2023, 2024, 2025, 2053, 2054, 2055])).toEqual(['6000.00', '6000.00', '7550.00', '9100.00', '9100.00', '4550.00', null]);
    expect(total(input)).toBe(30000000n);
    expect(flagsOf(input, 2024)).not.toContain('SHORTER_LIFE_YEAR_CLOSED');
  });

  it('O = 2026: the band through 2025, from January 2026 264,000.00 over 342 months; 2054 4,631.52; 2024 and 2025 carry SHORTER_LIFE_YEAR_CLOSED', () => {
    const input = example([gutachten('2024-07-01', 2026, { declaredAfa: [declared('36000.00', 2025)] })]);
    // VC-X-150 (§59I amendment of 2026-12-28, rewritten explicitly): 28 years of round(264,000.00 × 12 ÷ 342) = 9,263.16,
    // the remainder 4,631.52 in 2054. Before (cumulative): 9,263.15 in 2028 and 4,631.58 in 2054.
    expect(amounts(input, [2024, 2025, 2026, 2027, 2028, 2054, 2055])).toEqual(['6000.00', '6000.00', '9263.16', '9263.16', '9263.16', '4631.52', null]);
    expect(total(input)).toBe(30000000n);
    for (const year of [2024, 2025]) {
      expect(ownerIn(yearOf(component(derive(input)), year), A)?.flags).toContainEqual({
        code: 'SHORTER_LIFE_YEAR_CLOSED',
        details: { acquisitionId: W, valuationDate: '2024-07-01', firstOpenYear: 2026 },
      });
    }
    expect(flagsOf(input, 2023)).not.toContain('SHORTER_LIFE_YEAR_CLOSED');
    expect(flagsOf(input, 2026)).not.toContain('SHORTER_LIFE_YEAR_CLOSED');
    // Informative: the closed years stay computed and do not enter the review's open list.
    expect(derive(input).review.open.map((r) => r.code)).not.toContain('SHORTER_LIFE_YEAR_CLOSED');
  });

  it('O = 2025: S January 2025 (the Stichtag’s year 2024 closed), 2024 at 6,000.00, closed; 2025 not', () => {
    const input = example([gutachten('2024-07-01', 2025, { declaredAfa: [declared('30000.00', 2024)] })]);
    expect(amounts(input, [2024, 2025])).toEqual(['6000.00', '9152.54']);
    expect(total(input)).toBe(30000000n);
    expect([flagsOf(input, 2024).includes('SHORTER_LIFE_YEAR_CLOSED'), flagsOf(input, 2025).includes('SHORTER_LIFE_YEAR_CLOSED')]).toEqual([true, false]);
  });

  it('a later cost in the pool: one begun after S runs to L (June 2054), one begun before S is spread from S to L; each closes to the cent', () => {
    const input = {
      ...example([gutachten('2024-07-01', 2023, { declaredAfa: [declared('24000.00', 2023)] })]),
      capitalizedItems: [
        capitalized(EXTENSION, '2030-03-03', '12000.00', [[A, '1/1']]),
        capitalized(EXTENSION.replace('72', '76'), '2022-05-05', '6000.00', [[A, '1/1']]),
      ],
    };
    const s = derive(input);
    for (const i of [0, 1]) {
      const years = item(s, i).years;
      const sum = years.map((y) => BigInt((owner(y, A)?.amount?.amount ?? '0').replace('.', ''))).reduce((x, y) => x + y, 0n);
      expect([years.at(-1)?.year, codes(years.flatMap((y) => y.flags)).includes('REMAINING_USEFUL_LIFE_ENDED')]).toEqual([2054, false]);
      expect(sum).toBe(i === 0 ? 600000n : 1200000n);
    }
  });

  it('a sale in year(S) before S: the seller never reaches the switch (band only, no declared AfA asked); after S: the spread until the sale', () => {
    // A and B 1/2 each (basis 150,000.00 each); B sells the whole 1/2 to C (C's own purchase X, no entry: the band).
    const sale = (transfer: string, declaredB: DeclaredAfa[]): ScheduleInput => {
      const base = example([gutachten('2024-07-01', 2023, { declaredAfa: [declared('12000.00', 2023), ...declaredB] })]);
      return {
        ...base,
        acquisitions: [
          ...base.acquisitions,
          acquisition({
            id: X,
            purchasePrice: eur('100000.00'),
            acquiredShare: { numerator: 1, denominator: 2 },
            contractDate: day('2024-01-15'),
            economicTransferDate: day(transfer),
            sellerPartyIds: [B],
            allocation: {
              id: '0000bbbb-0000-4000-8000-000000000092',
              method: 'PURCHASE_CONTRACT',
              reviewState: 'CONFIRMED',
              totalAllocableAmount: eur('100000.00'),
              buildingAmount: eur('100000.00'),
            },
          }),
        ],
        ownerships: [
          ownership(A, '1/2', '2020-01-01', null, W),
          ownership(B, '1/2', '2020-01-01', previousDay(transfer), W),
          ownership(C, '1/2', transfer, null, X),
        ],
      };
    };
    const ofParty = (input: ScheduleInput, party: string, years: readonly number[]) => {
      const c = component(derive(input), 0);
      return years.map((y) => {
        const found = c.years.find((x) => x.year === y);
        return found === undefined ? null : amount(ownerIn(found, party)?.amount);
      });
    };
    const before = sale('2024-04-01', []);
    expect(ofParty(before, B, [2023, 2024, 2025])).toEqual(['3000.00', '750.00', null]);
    expect(JSON.stringify(component(derive(before), 0))).not.toContain('SHORTER_USEFUL_LIFE_RELEASE_MISSING');
    expect(ofParty(before, A, [2024, 2025])).toEqual(['3775.00', '4550.00']);
    const after = sale('2025-04-01', [declared('12000.00', 2023, B)]);
    expect(ofParty(after, B, [2024, 2025, 2026])).toEqual(['3775.00', '1137.50', null]);
  });

  it('the declared AfA through year(S) − 1: 2025 for O = 2026 (one through 2023 counts as none); 2023 for O = 2023', () => {
    const missing = example([gutachten('2024-07-01', 2026, { declaredAfa: [declared('24000.00', 2023)] })]);
    expect(reasonsOf(missing, 2026)).toContainEqual(
      expect.objectContaining({ code: 'SHORTER_USEFUL_LIFE_RELEASE_MISSING', details: expect.objectContaining({ missing: ['DECLARED_AFA'] }) }),
    );
    expect(amounts(missing, [2025, 2026])).toEqual(['6000.00', null]);
    const differs = example([gutachten('2024-07-01', 2026, { declaredAfa: [declared('35999.99', 2025)] })]);
    expect(codes(reasonsOf(differs, 2026))).toEqual(['DECLARED_AFA_DIFFERS']);
  });

  it('the first open year missing: the years from the Stichtag’s year not computed (FIRST_OPEN_YEAR), the band years before stand', () => {
    const input = example([gutachten('2024-07-01', null, { declaredAfa: [declared('24000.00', 2023)] })]);
    expect(amounts(input, [2023, 2024])).toEqual(['6000.00', null]);
    expect(reasonsOf(input, 2024)).toContainEqual(
      expect.objectContaining({
        code: 'SHORTER_USEFUL_LIFE_RELEASE_MISSING',
        details: expect.objectContaining({ missing: ['FIRST_OPEN_YEAR', 'CONFIRMED_VALUES'] }),
      }),
    );
  });

  it('the first open year missing, a row through another year than YE − 1 recorded: not judged, neither DECLARED_AFA nor DECLARED_AFA_DIFFERS', () => {
    const input = example([gutachten('2024-07-01', null, { declaredAfa: [declared('36000.00', 2025)] })]);
    const reasons = reasonsOf(input, 2024);
    expect(codes(reasons)).toEqual(['SHORTER_USEFUL_LIFE_RELEASE_MISSING']);
    expect(reasons[0]?.details).toMatchObject({ missing: ['FIRST_OPEN_YEAR', 'CONFIRMED_VALUES'] });
  });

  it('a Stichtag in the first year (2020-07-01, its document too): FROM_START with O = Y1, 10,000.00 a year through December 2049', () => {
    // §59K (VC-X-160) changes this test explicitly: the entry states O = 2020 (before: none needed).
    const input = example([gutachten('2020-07-01', 2020)]);
    expect(amounts(input, [2020, 2049, 2050])).toEqual(['10000.00', '10000.00', null]);
  });

  it('a late document with an early Stichtag: without O not computable from 2020; O 2023 switches in 2023 with 282,000.00 to December 2049', () => {
    const late = (o: number | null, extra: Partial<ShorterUsefulLife> = {}) =>
      example([
        gutachten('2020-07-01', o, {
          evidence: { source: 'Gutachten', date: day('2027-03-01'), documentReference: 'Gutachten Nr. 0000-SYN', valuationDate: day('2020-07-01') },
          ...extra,
        }),
      ]);
    expect(amounts(late(null), [2020])).toEqual([null]);
    // Without O, `year(S) − 1` is unknown: the declared AfA is named while none is recorded, a recorded one not judged yet.
    expect(reasonsOf(late(null), 2020)).toContainEqual(
      expect.objectContaining({ details: expect.objectContaining({ missing: ['FIRST_OPEN_YEAR', 'CONFIRMED_VALUES', 'DECLARED_AFA'] }) }),
    );
    // A recorded row is not judged before O is entered: never DECLARED_AFA_DIFFERS, never DECLARED_AFA (As implemented 5).
    const notJudged = reasonsOf(late(null, { declaredAfa: [declared('1.00', 2019)] }), 2020);
    expect(codes(notJudged)).toEqual(['SHORTER_USEFUL_LIFE_RELEASE_MISSING']);
    expect(notJudged[0]?.details).toMatchObject({ missing: ['FIRST_OPEN_YEAR', 'CONFIRMED_VALUES'] });
    expect(amounts(late(2020), [2020, 2049, 2050])).toEqual(['10000.00', '10000.00', null]);
    const switched = late(2023, { declaredAfa: [declared('18000.00', 2022)] });
    // VC-X-150 (rewritten explicitly): 26 years of round(282,000.00 × 12 ÷ 324) = 10,444.44, the remainder 10,444.56 in
    // 2049 (before, cumulative: 10,444.44).
    expect(amounts(switched, [2022, 2023, 2049, 2050])).toEqual(['6000.00', '10444.44', '10444.56', null]);
    expect(total(switched)).toBe(30000000n);
    expect([2020, 2021, 2022].map((y) => flagsOf(switched, y).includes('SHORTER_LIFE_YEAR_CLOSED'))).toEqual([true, true, true]);
  });

  it('S after L: SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR from O, never the residual in one month nor the band', () => {
    const input = example([gutachten('2024-07-01', 2026, { usefulLifeYears: 1, declaredAfa: [declared('36000.00', 2025)] })]);
    expect(amounts(input, [2025, 2026])).toEqual(['6000.00', null]);
    expect(reasonsOf(input, 2026)).toContainEqual({
      code: 'SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR',
      details: { acquisitionId: W, valuationDate: '2024-07-01', firstOpenYear: 2026, lastMonth: '2025-06' },
    });
  });
});

describe('the recorded inputs (§60, §59I rule 1)', () => {
  const input = (o: number) => example([gutachten('2024-07-01', o, { declaredAfa: [declared(o > 2024 ? '36000.00' : '24000.00', o > 2024 ? 2025 : 2023)] })]);

  it('the stored inputs recompute to the derivation’s entries, every throughYear, to the cent; the first open year stored', () => {
    for (const o of [2023, 2026]) {
      const state = live(input(o), registry, 2056);
      expect(state.inputs.components[0]?.acquisition?.shorterLifeFirstOpenYear).toBe(o);
      for (const through of [2023, 2024, 2026, 2054, 2056]) {
        expect(computeVersionEntries(truncateInputs(state.inputs, through), registry, 2020, through)).toEqual(state.entries.filter((e) => e.year <= through));
      }
    }
  });

  it('a changed first open year changes the fingerprint from the first year', () => {
    // One input, its entry swapped (the same Ownership ids, so only the entry differs); O 2023 and 2024 give the same S.
    const shared = example([]);
    const withEntry = (o: number) =>
      live(
        { ...shared, asset: { ...shared.asset, shorterUsefulLives: [gutachten('2024-07-01', o, { declaredAfa: [declared('24000.00', 2023)] })] } },
        registry,
        2056,
      ).inputs;
    expect(inputFingerprint(withEntry(2023), 2020, identity)).not.toBe(inputFingerprint(withEntry(2024), 2020, identity));
    // Counter-check: the same entry, the same fingerprint.
    expect(inputFingerprint(withEntry(2023), 2056, identity)).toBe(inputFingerprint(withEntry(2023), 2056, identity));
  });
});
