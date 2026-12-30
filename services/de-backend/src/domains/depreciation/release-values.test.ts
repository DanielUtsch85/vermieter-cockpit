import { describe, expect, it } from 'vitest';
import { planAssetAmend, type DeclaredAfa, type ShorterUsefulLife, type UsefulLifeAmendment } from './asset.js';
import { checkConfirmedReleases } from './release-check.js';
import { germanAmount, releaseText, type ConfirmedRelease, type ReleasedValues } from './release-values.js';
import type { ScheduleInput } from './schedule.js';
import { amount, component, derive, exactBasis, ownerIn, registry, releasedInput, sole, yearOf } from './schedule-purchase.test-support.js';
import { A, B, W, acquisition, asset, day, eur, life, ownership } from './schedule.test-support.js';
import { computeVersionEntries } from './version-compute.js';
import { inputFingerprint, truncateInputs } from './version-fingerprint.js';
import { identity, live } from './version.test-support.js';

/**
 * §59I "Amendment: the release confirms the three values" (VC-X-111; Entscheidung des Projektinhabers, 2026-12-20).
 * The Amendment's synthetic example: one owner A 1/1, basis 300,000.00 from January 2020 (band 2 %), a Gutachten of
 * n = 30 years with the Stichtag 2024-07-01: O = 2023 gives S 2024-07, L 2054-06, R 273,000.00; O = 2026 gives S
 * 2026-01, R 264,000.00; the basis lowered to 290,000.00 gives R 263,900.00. No personal data.
 */

const NOTE = 'Restwert ab dem ersten offenen Jahr freigegeben, Steuerberatung (synthetisch)';
const PART_A = `OWNER:${A}`;
const PART_B = `OWNER:${B}`;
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
const example = (entries: readonly ShorterUsefulLife[], basis = '300000.00'): ScheduleInput =>
  sole(
    exactBasis(basis, { contractDate: day('2019-12-01'), economicTransferDate: day('2020-01-01') }),
    { buildingCompletionYear: 1990, shorterUsefulLives: entries },
    { from: 2020, to: 2060 },
  );
const blockOf = (input: ScheduleInput) => component(derive(input)).shorterUsefulLifeRelease ?? null;
const values = (switchMonth: string, lastMonth: string, parts: readonly (readonly [string, string])[]): ConfirmedRelease => ({
  switchMonth,
  lastMonth,
  residualValues: parts.map(([partKey, value]) => ({ partKey, amount: eur(value) })),
  switchYearForecast: true,
});
const released = (switchMonth: string, lastMonth: string, parts: readonly (readonly [string, string])[]): ReleasedValues => ({
  switchMonth,
  lastMonth,
  residualValues: parts.map(([partKey, value]) => ({ partKey, ownerPartyId: partKey.slice(6), amount: eur(value) })),
  switchYearForecast: true,
});
const O2023 = () => gutachten('2024-07-01', 2023, { declaredAfa: [declared('24000.00', 2023)] });
const O2026 = () => gutachten('2024-07-01', 2026, { declaredAfa: [declared('36000.00', 2025)] });
const named = (entry: ShorterUsefulLife, confirmedRelease?: ConfirmedRelease): UsefulLifeAmendment => ({
  acquisitionId: entry.acquisitionId,
  usefulLifeYears: entry.usefulLifeYears,
  evidence: entry.evidence,
  reviewState: entry.reviewState,
  advisorPartyId: entry.advisorPartyId,
  releaseNote: entry.releaseNote,
  firstOpenYear: entry.firstOpenYear,
  declaredAfa: entry.declaredAfa,
  ...(confirmedRelease === undefined ? {} : { confirmedRelease }),
});
const check = (input: ScheduleInput, entries: readonly UsefulLifeAmendment[]) => checkConfirmedReleases(input, entries, registry);
const reasonsOf = (input: ScheduleInput, year: number) => ownerIn(yearOf(component(derive(input)), year), A)?.reasons ?? [];

describe('rules 1 and 2: the block and its text', () => {
  it('O = 2023: S the Stichtag’s month, L from the base month, R_A 273,000.00; the text with the values', () => {
    const block = blockOf(example([O2023()]));
    expect(block).toMatchObject({
      acquisitionId: W,
      valuationDate: '2024-07-01',
      switchMonth: '2024-07',
      lastMonth: '2054-06',
      firstOpenYear: 2023,
      state: 'NOT_RELEASED',
    });
    expect(block?.residualValues?.map((r) => [r.partKey, r.ownerPartyId, r.amount.amount])).toEqual([[PART_A, A, '273000.00']]);
    const text = component(derive({ ...example([O2023()]), partyNames: new Map([[A, 'Eigentümerin A (synthetisch)']]) })).shorterUsefulLifeRelease?.text;
    expect(text).toBe(
      'Freigabe der kürzeren Nutzungsdauer laut Gutachten zum Stichtag 01.07.2024: DE rechnet mit Umstellung ab Juli 2024, Restwert zum Umstellungsmonat Eigentümerin A (synthetisch): 273.000,00 € und letztem Monat Juni 2054; Prognose für das Wechseljahr 2024: Die Restnutzungsdauer ab dem Stichtag trägt unter Einschluss der Änderungen bis 2024 die Monate bis Juni 2054 (Aussage der Kanzlei, von DE nicht geprüft); erstes offenes Jahr 2023 (Angabe der Freigabe, von DE nicht geprüft). Freigeben nur, wenn die Kanzlei genau diese Werte und die Prognose für das Wechseljahr bestätigt. Weicht ihre Aussage ab, kann der Eintrag in DE nicht freigegeben werden.',
    );
  });

  it('O = 2026: S January of O, R_A 264,000.00, L still from the base month (never from S)', () => {
    expect(blockOf(example([O2026()]))).toMatchObject({ switchMonth: '2026-01', lastMonth: '2054-06' });
    expect(blockOf(example([O2026()]))?.residualValues?.map((r) => r.amount.amount)).toEqual(['264000.00']);
    // O = 2025: S January 2025, R 270,000.00 (five years of the band, 2020 to 2024, are 30,000.00).
    const o2025 = gutachten('2024-07-01', 2025, { declaredAfa: [declared('30000.00', 2024)] });
    expect(blockOf(example([o2025]))).toMatchObject({ switchMonth: '2025-01', lastMonth: '2054-06' });
    expect(blockOf(example([o2025]))?.residualValues?.map((r) => r.amount.amount)).toEqual(['270000.00']);
  });

  it('shown before the release (UNREVIEWED) and with an old release; S unknown: S and R null, the text says why', () => {
    expect(blockOf(example([gutachten('2024-07-01', 2023, { reviewState: 'UNREVIEWED', releaseNote: null })]))).toMatchObject({
      switchMonth: '2024-07',
      state: 'NOT_RELEASED',
    });
    const unknown = blockOf(example([gutachten('2024-07-01', null)]));
    expect(unknown).toMatchObject({ switchMonth: null, residualValues: null, lastMonth: '2054-06', firstOpenYear: null });
    expect(unknown?.text).toContain('stehen erst mit dem ersten offenen Jahr fest');
  });

  it('S after L: no residual value to confirm; FROM_START and no entry: no block', () => {
    const ended = blockOf(example([gutachten('2024-07-01', 2026, { usefulLifeYears: 1 })]));
    expect(ended).toMatchObject({ switchMonth: '2026-01', lastMonth: '2025-06', residualValues: null });
    expect(ended?.text).toContain('kein Wert zu bestätigen');
    // §59K (VC-X-160) changes this line explicitly: an entry from the start states O = Y1 to stay FROM_START (before: none).
    expect(blockOf(example([gutachten('2020-01-01', 2020)]))).toBeNull();
    expect(blockOf(example([]))).toBeNull();
  });

  it('two owners 3/5 and 2/5: one value per part, sorted by partKey, summing to R; „nicht zugeordnet“ in the text', () => {
    const a = acquisition(exactBasis('300000.00', { contractDate: day('2019-12-01'), economicTransferDate: day('2020-01-01') }));
    const two = (shareB: string | null): ScheduleInput => ({
      ...example([O2023()]),
      acquisitions: [a],
      ownerships: [ownership(A, '3/5', '2020-01-01', null, a.id), ...(shareB === null ? [] : [ownership(B, shareB, '2020-01-01', null, a.id)])],
      partyNames: new Map([
        [A, 'Eigentümerin A (synthetisch)'],
        [B, 'Eigentümer B (synthetisch)'],
      ]),
    });
    expect(blockOf(two('2/5'))?.residualValues?.map((r) => [r.partKey, r.amount.amount])).toEqual([
      [PART_A, '163800.00'],
      [PART_B, '109200.00'],
    ]);
    expect(blockOf(two('2/5'))?.text).toContain(
      'Restwert zum Umstellungsmonat Eigentümerin A (synthetisch): 163.800,00 €\nEigentümer B (synthetisch): 109.200,00 € und letztem Monat Juni 2054',
    );
    // A purchase has no part not owned (shares short of the acquired share are not computable, BUYER_ALREADY_OWNER):
    // no residual value then; the text's „nicht zugeordnet“ is checked on a block with such a part directly.
    expect(blockOf(two(null))?.residualValues).toBeNull();
    const shown = blockOf(two('2/5'));
    if (shown === null) throw new Error('no block');
    const withNotOwned = { ...shown, endedBeforeOpenYear: false, residualValues: [{ partKey: 'NOT_OWNED', ownerPartyId: null, amount: eur('109200.00') }] };
    expect(releaseText(withNotOwned, () => undefined)).toContain('Restwert zum Umstellungsmonat nicht zugeordnet: 109.200,00 € und letztem Monat Juni 2054');
  });

  it('germanAmount groups thousands and keeps the cents', () => {
    expect([germanAmount(eur('273000.00')), germanAmount(eur('0.05')), germanAmount(eur('1234567.80'))]).toEqual(['273.000,00 €', '0,05 €', '1.234.567,80 €']);
  });
});

describe('rule 3: the comparison (edge cases 4 and 7)', () => {
  const input = example([O2023()]);

  it('equal values: RELEASED with the computed values, per part', () => {
    const result = check(input, [named(O2023(), values('2024-07', '2054-06', [[PART_A, '273000.00']]))]);
    expect(result.kind).toBe('RELEASED');
    if (result.kind === 'RELEASED')
      expect(result.values.get(W)?.residualValues.map((r) => [r.partKey, r.ownerPartyId, r.amount.amount])).toEqual([[PART_A, A, '273000.00']]);
  });

  it('a different R, S (January) or L: RELEASE_VALUES_DIFFER with computed and sent', () => {
    expect(check(input, [named(O2023(), values('2024-07', '2054-06', [[PART_A, '276000.00']]))])).toEqual({
      kind: 'RELEASE_VALUES_DIFFER',
      index: 0,
      acquisitionId: W,
      computed: {
        switchMonth: '2024-07',
        lastMonth: '2054-06',
        residualValues: [{ partKey: PART_A, ownerPartyId: A, amount: { amount: '273000.00', currency: 'EUR' } }],
      },
      sent: { switchMonth: '2024-07', lastMonth: '2054-06', residualValues: [{ partKey: PART_A, amount: { amount: '276000.00', currency: 'EUR' } }] },
    });
    expect(check(input, [named(O2023(), values('2024-01', '2054-06', [[PART_A, '273000.00']]))]).kind).toBe('RELEASE_VALUES_DIFFER');
    // O = 2026: L computed from S (2055-12) is refused; the base month's L (2054-06) passes.
    const late = example([O2026()]);
    expect(check(late, [named(O2026(), values('2026-01', '2055-12', [[PART_A, '264000.00']]))]).kind).toBe('RELEASE_VALUES_DIFFER');
    expect(check(late, [named(O2026(), values('2026-01', '2054-06', [[PART_A, '264000.00']]))]).kind).toBe('RELEASED');
    // One cent off is a difference.
    expect(check(input, [named(O2023(), values('2024-07', '2054-06', [[PART_A, '273000.01']]))]).kind).toBe('RELEASE_VALUES_DIFFER');
  });

  it('per part, never the sum: two owners with their amounts swapped differ; a missing or extra part differs', () => {
    const a = acquisition(exactBasis('300000.00', { contractDate: day('2019-12-01'), economicTransferDate: day('2020-01-01') }));
    const two: ScheduleInput = {
      ...input,
      acquisitions: [a],
      ownerships: [ownership(A, '2/3', '2020-01-01', null, a.id), ownership(B, '1/3', '2020-01-01', null, a.id)],
    };
    const sent = (parts: readonly (readonly [string, string])[]) => check(two, [named(O2023(), values('2024-07', '2054-06', parts))]).kind;
    expect(
      sent([
        [PART_A, '182000.00'],
        [PART_B, '91000.00'],
      ]),
    ).toBe('RELEASED');
    expect(
      sent([
        [PART_A, '91000.00'],
        [PART_B, '182000.00'],
      ]),
    ).toBe('RELEASE_VALUES_DIFFER');
    expect(sent([[PART_A, '273000.00']])).toBe('RELEASE_VALUES_DIFFER');
    // One part missing, the other with its right amount (review of #538: kills dropping the length check).
    expect(sent([[PART_A, '182000.00']])).toBe('RELEASE_VALUES_DIFFER');
    expect(
      sent([
        [PART_A, '182000.00'],
        [PART_B, '91000.00'],
        [`OWNER:${W}`, '0.00'],
      ]),
    ).toBe('RELEASE_VALUES_DIFFER');
    // A part sent twice never stands for another part (review of #538); counter-check: A and B once each, above.
    expect(
      sent([
        [PART_A, '182000.00'],
        [PART_A, '182000.00'],
      ]),
    ).toBe('RELEASE_VALUES_DIFFER');
  });

  it('edge case 4: S unknown, refused with computed.switchMonth null', () => {
    const result = check(example([gutachten('2024-07-01', null)]), [
      named(gutachten('2024-07-01', null), values('2024-07', '2054-06', [[PART_A, '273000.00']])),
    ]);
    expect(result).toMatchObject({ kind: 'RELEASE_VALUES_DIFFER', computed: { switchMonth: null, residualValues: null } });
  });

  it('edge case 7: on an entry not ADVISOR_CONFIRMED or without a block, CONFIRMED_RELEASE_NOT_ALLOWED at its index', () => {
    const sent = values('2024-07', '2054-06', [[PART_A, '273000.00']]);
    const unreviewed = gutachten('2024-07-01', 2023, { reviewState: 'NEEDS_REVIEW', releaseNote: null });
    expect(check(example([unreviewed]), [named(unreviewed, sent)])).toEqual({ kind: 'CONFIRMED_RELEASE_NOT_ALLOWED', index: 0 });
    // §59K (VC-X-160) changes this line explicitly: O = Y1 keeps the entry FROM_START (before: none stated).
    const fromStart = gutachten('2020-01-01', 2020);
    expect(check(example([fromStart]), [named(fromStart, sent)])).toEqual({ kind: 'CONFIRMED_RELEASE_NOT_ALLOWED', index: 0 });
  });
});

describe('rule 3: which entries keep their values (planAssetAmend)', () => {
  const stored = released('2024-07', '2054-06', [[PART_A, '273000.00']]);
  const current = asset({ buildingCompletionYear: 1990, shorterUsefulLives: [{ ...O2023(), releasedValues: stored }] });
  const after = (entry: UsefulLifeAmendment, map?: ReadonlyMap<string, ReleasedValues>) =>
    planAssetAmend(current, { shorterUsefulLives: [entry] }, map).next.shorterUsefulLives[0]?.releasedValues ?? null;

  it('unchanged and still ADVISOR_CONFIRMED: the values kept, no confirmedRelease needed', () => {
    expect(after(named(O2023()))).toEqual(stored);
  });

  it('a changed fact (Stichtag, n, first open year, declared AfA, note) drops them; so does a lower review state', () => {
    expect(after(named({ ...O2023(), usefulLifeYears: 29 }))).toBeNull();
    expect(after(named({ ...O2023(), firstOpenYear: 2024 }))).toBeNull();
    expect(after(named({ ...O2023(), declaredAfa: [declared('24000.01', 2023)] }))).toBeNull();
    expect(after(named({ ...O2023(), releaseNote: `${NOTE}.` }))).toBeNull();
    expect(after(named({ ...O2023(), reviewState: 'NEEDS_REVIEW' }))).toBeNull();
  });

  it('a compared release brings its values, also for a changed fact', () => {
    const fresh = released('2024-07', '2054-06', [[PART_A, '272999.99']]);
    expect(after(named({ ...O2023(), usefulLifeYears: 29 }), new Map([[W, fresh]]))).toEqual(fresh);
  });
});

describe('rules 3 and 4 in the schedule: CONFIRMED_VALUES and VALUES_CHANGED', () => {
  const withValues = (entry: ShorterUsefulLife, basis = '300000.00') =>
    example([{ ...entry, releasedValues: released('2024-07', '2054-06', [[PART_A, '273000.00']]) }], basis);

  it('an old release without values: CONFIRMED_VALUES between FIRST_OPEN_YEAR and DECLARED_AFA; with values computed, state RELEASED', () => {
    expect(reasonsOf(example([gutachten('2024-07-01', null)]), 2024)).toEqual([
      { code: 'SHORTER_USEFUL_LIFE_RELEASE_MISSING', details: expect.objectContaining({ missing: ['FIRST_OPEN_YEAR', 'CONFIRMED_VALUES', 'DECLARED_AFA'] }) },
    ]);
    expect(reasonsOf(example([O2023()]), 2024)).toEqual([
      { code: 'SHORTER_USEFUL_LIFE_RELEASE_MISSING', details: expect.objectContaining({ missing: ['CONFIRMED_VALUES'] }) },
    ]);
    const input = withValues(O2023());
    expect(reasonsOf(input, 2024)).toEqual([]);
    expect(amount(ownerIn(yearOf(component(derive(input)), 2025), A)?.amount)).toBe('9100.00');
    expect(blockOf(input)?.state).toBe('RELEASED');
  });

  it('only R moved (basis 290,000.00): VALUES_CHANGED with released and computed, directly after RELEASE_MISSING; nothing computed', () => {
    const input = withValues(gutachten('2024-07-01', 2023, { declaredAfa: [] }), '290000.00');
    expect(blockOf(input)?.state).toBe('VALUES_CHANGED');
    const reasons = reasonsOf(input, 2025);
    expect(reasons.map((r) => r.code)).toEqual(['SHORTER_USEFUL_LIFE_RELEASE_MISSING', 'SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED']);
    expect(reasons[1]?.details).toEqual({
      acquisitionId: W,
      released: {
        switchMonth: '2024-07',
        lastMonth: '2054-06',
        residualValues: [{ partKey: PART_A, ownerPartyId: A, amount: { amount: '273000.00', currency: 'EUR' } }],
      },
      computed: {
        switchMonth: '2024-07',
        lastMonth: '2054-06',
        residualValues: [{ partKey: PART_A, ownerPartyId: A, amount: { amount: '263900.00', currency: 'EUR' } }],
      },
    });
    expect(amount(ownerIn(yearOf(component(derive(input)), 2025), A)?.amount)).toBeNull();
    // The years before S keep the band: nothing moved there.
    expect(amount(ownerIn(yearOf(component(derive(input)), 2023), A)?.amount)).toBe('5800.00');
  });
});

describe('rule 8: the version inputs carry the released values', () => {
  const input = releasedInput(example([O2023()]));

  it('stored with the component; the stored inputs recompute to the entries for every throughYear', () => {
    const state = live(input, registry, 2056);
    expect(state.inputs.components[0]?.acquisition?.shorterLifeReleasedValues).toEqual({
      switchMonth: '2024-07',
      lastMonth: '2054-06',
      residualValues: [{ partKey: PART_A, amount: 27300000n }],
      // VC-X-154 rule 7: the recorded release carries the forecast for the switch year.
      switchYearForecast: true,
    });
    for (const through of [2023, 2024, 2054, 2056]) {
      expect(computeVersionEntries(truncateInputs(state.inputs, through), registry, 2020, through)).toEqual(state.entries.filter((e) => e.year <= through));
    }
  });

  it('other released values change the fingerprint from S’s year, not before it', () => {
    const other = (cents: bigint) => {
      const inputs = live(input, registry, 2056).inputs;
      const c = inputs.components[0];
      const a = c?.acquisition;
      if (c === undefined || a?.shorterLifeReleasedValues === undefined) throw new Error('no released values');
      const values = { ...a.shorterLifeReleasedValues, residualValues: [{ partKey: PART_A, amount: cents }] };
      return { ...inputs, components: [{ ...c, acquisition: { ...a, shorterLifeReleasedValues: values } }] };
    };
    expect(inputFingerprint(other(27300000n), 2024, identity)).not.toBe(inputFingerprint(other(27300001n), 2024, identity));
    expect(inputFingerprint(truncateInputs(other(27300000n), 2023), 2023, identity)).toBe(
      inputFingerprint(truncateInputs(other(27300001n), 2023), 2023, identity),
    );
  });
});

/**
 * §59I "Amendment: the release also confirms the forecast for the switch year" (VC-X-154; Entscheidung des
 * Projektinhabers, 2026-12-29, #687): the block's `switchYear`, the forecast in the text, the fourth statement stored
 * with the release, and a release from before read as not released (`CONFIRMED_VALUES`).
 */
describe('VC-X-154: the forecast for the switch year', () => {
  it('rule 1: switchYear the year of S; S unknown: null; a Stichtag before O: the year O; S after L: shown', () => {
    expect(blockOf(example([O2023()]))).toMatchObject({ switchMonth: '2024-07', switchYear: 2024 });
    expect(blockOf(example([O2026()]))).toMatchObject({ switchMonth: '2026-01', switchYear: 2026 });
    expect(blockOf(example([gutachten('2024-07-01', null)]))).toMatchObject({ switchMonth: null, switchYear: null });
    const ended = blockOf(example([gutachten('2024-07-01', 2026, { usefulLifeYears: 1 })]));
    expect(ended).toMatchObject({ switchMonth: '2026-01', switchYear: 2026, residualValues: null });
    // O = 2025 (Stichtag before O): January of O; a Stichtag in the first open year: the Stichtag's month.
    const o2025 = gutachten('2024-07-01', 2025, { declaredAfa: [declared('30000.00', 2024)] });
    expect(blockOf(example([o2025]))).toMatchObject({ switchMonth: '2025-01', switchYear: 2025 });
    expect(blockOf(example([gutachten('2024-07-01', 2024, { declaredAfa: [declared('24000.00', 2023)] })]))).toMatchObject({
      switchMonth: '2024-07',
      switchYear: 2024,
    });
    // Rule 2: the variants without S and with S > L stay byte for byte as before VC-X-154 (no forecast in them).
    expect(ended?.text).toBe(
      'Freigabe der kürzeren Nutzungsdauer laut Gutachten zum Stichtag 01.07.2024: Die Restnutzungsdauer endet mit Juni 2025 vor dem Umstellungsmonat Januar 2026; erstes offenes Jahr 2026 (Angabe der Freigabe, von DE nicht geprüft). Es bleibt kein Restwert zu verteilen und kein Wert zu bestätigen.',
    );
    expect(blockOf(example([gutachten('2024-07-01', null)]))?.text).toBe(
      'Freigabe der kürzeren Nutzungsdauer laut Gutachten zum Stichtag 01.07.2024: DE rechnet mit letztem Monat Juni 2054; Umstellungsmonat und Restwert je Eigentümer stehen erst mit dem ersten offenen Jahr fest, das in der Freigabe fehlt. Freigeben erst, wenn das erste offene Jahr erfasst ist und die Kanzlei die dann angezeigten Werte bestätigt.',
    );
  });

  it('rule 2: the forecast after the last month, before the first open year; the closing sentence names it', () => {
    const text = blockOf(example([O2026()]))?.text ?? '';
    expect(text).toContain(
      'letztem Monat Juni 2054; Prognose für das Wechseljahr 2026: Die Restnutzungsdauer ab dem Stichtag trägt unter Einschluss der Änderungen bis 2026 die Monate bis Juni 2054 (Aussage der Kanzlei, von DE nicht geprüft); erstes offenes Jahr 2026',
    );
    expect(
      text.endsWith(
        'Freigeben nur, wenn die Kanzlei genau diese Werte und die Prognose für das Wechseljahr bestätigt. Weicht ihre Aussage ab, kann der Eintrag in DE nicht freigegeben werden.',
      ),
    ).toBe(true);
  });

  it('rule 4: a compared release stores the forecast with the values', () => {
    const result = checkConfirmedReleases(example([O2023()]), [named(O2023(), values('2024-07', '2054-06', [[PART_A, '273000.00']]))], registry);
    expect(result.kind).toBe('RELEASED');
    if (result.kind === 'RELEASED') expect(result.values.get(W)?.switchYearForecast).toBe(true);
  });

  it('rule 4: a release from before (no forecast) reads CONFIRMED_VALUES and NOT_RELEASED; nothing from S is computed', () => {
    const legacy = example([{ ...O2023(), releasedValues: { ...released('2024-07', '2054-06', [[PART_A, '273000.00']]), switchYearForecast: false } }]);
    expect(reasonsOf(legacy, 2024)).toEqual([
      { code: 'SHORTER_USEFUL_LIFE_RELEASE_MISSING', details: expect.objectContaining({ missing: ['CONFIRMED_VALUES'] }) },
    ]);
    expect(blockOf(legacy)?.state).toBe('NOT_RELEASED');
    expect(amount(ownerIn(yearOf(component(derive(legacy)), 2025), A)?.amount)).toBeNull();
    // Counter-check: the same values with the forecast are released.
    const full = example([{ ...O2023(), releasedValues: released('2024-07', '2054-06', [[PART_A, '273000.00']]) }]);
    expect(reasonsOf(full, 2024)).toEqual([]);
    expect(blockOf(full)?.state).toBe('RELEASED');
  });

  it('rule 7: a release from before is not recorded in the version inputs', () => {
    const legacy = example([{ ...O2023(), releasedValues: { ...released('2024-07', '2054-06', [[PART_A, '273000.00']]), switchYearForecast: false } }]);
    expect(live(legacy, registry, 2056).inputs.components[0]?.acquisition?.shorterLifeReleasedValues).toBeUndefined();
  });

  it('edge cases: an unchanged amend keeps the stored confirmation (and a release from before as it is); a changed fact drops it', () => {
    const stored = released('2024-07', '2054-06', [[PART_A, '273000.00']]);
    const old = { ...stored, switchYearForecast: false };
    const plan = (v: ReleasedValues, entry: UsefulLifeAmendment) =>
      planAssetAmend(asset({ buildingCompletionYear: 1990, shorterUsefulLives: [{ ...O2023(), releasedValues: v }] }), { shorterUsefulLives: [entry] }).next
        .shorterUsefulLives[0]?.releasedValues ?? null;
    expect(plan(stored, named(O2023()))).toEqual(stored);
    expect(plan(old, named(O2023()))).toEqual(old);
    expect(plan(stored, named({ ...O2023(), usefulLifeYears: 29 }))).toBeNull();
  });
});
