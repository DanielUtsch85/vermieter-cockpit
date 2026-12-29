import type { DeclaredAfa, ShorterUsefulLife } from './asset.js';
import type { EntrySheetInput } from './entry-sheet.js';
import { exactBasis, releasedInput, sole } from './schedule-purchase.test-support.js';
import { A, B, day, eur, life, ownership, W } from './schedule.test-support.js';

/**
 * The synthetic inputs of the entry sheet's tests (§59I amendment, VC-X-155): the owner's H1 example of VC-X-150 (one
 * building, basis 300,000.00 from July 2024, completed 1990 (band 2 %), a Gutachten of `n` = 24 years to the Stichtag
 * 2025-07-01, first open year 2026: `S` January 2026, `L` June 2049, `R` 291,000.00 over 282 months). Names, the
 * property's display name and the evidence are invented; no personal data. No `expect` here.
 */
export const NOTE = 'Restwert ab dem ersten offenen Jahr freigegeben, Steuerberatung (synthetisch)';
export const PROPERTY_NAME = 'Beispielobjekt Nord (synthetisch)';
export const NAMES: ReadonlyMap<string, string> = new Map([
  [A, 'Eigentümerin A (synthetisch)'],
  [B, 'Eigentümer B (synthetisch)'],
]);
export const declared = (value: string, throughYear: number, partyId = A): DeclaredAfa => ({
  partyId,
  throughYear,
  amount: eur(value),
  evidenceReference: `Steuerbescheide bis ${throughYear} (synthetisch)`,
});
export const gutachten = (declaredAfa: readonly DeclaredAfa[], overrides: Partial<ShorterUsefulLife> = {}): ShorterUsefulLife =>
  life({
    usefulLifeYears: 24,
    evidence: {
      source: 'Gutachten zur Restnutzungsdauer (synthetisch)',
      date: day('2025-07-01'),
      documentReference: 'Gutachten Nr. 0000-SYN',
      valuationDate: day('2025-07-01'),
    },
    reviewState: 'ADVISOR_CONFIRMED',
    releaseNote: NOTE,
    firstOpenYear: 2026,
    declaredAfa,
    ...overrides,
  });

const sheetInput = (input: ReturnType<typeof sole>, propertyDisplayName: string | null = PROPERTY_NAME): EntrySheetInput => {
  const { from: _from, to: _to, ownerPartyId: _owner, ...rest } = input;
  return { ...rest, partyNames: NAMES, propertyDisplayName };
};

/** The H1 example, not released (sole owner A). */
export const h1 = (entry: Partial<ShorterUsefulLife> = {}, declaredAfa: readonly DeclaredAfa[] = [declared('9000.00', 2025)], basis = '300000.00') =>
  sole(exactBasis(basis, { contractDate: day('2024-06-01'), economicTransferDate: day('2024-07-01') }), {
    buildingCompletionYear: 1990,
    shorterUsefulLives: [gutachten(declaredAfa, entry)],
  });
export const h1Sheet = (entry: Partial<ShorterUsefulLife> = {}, propertyDisplayName: string | null = PROPERTY_NAME) =>
  sheetInput(h1(entry), propertyDisplayName);

/** The H1 example with two owners A 3/5 and B 2/5. */
export const twoOwnersSheet = () =>
  sheetInput({
    ...h1({}, [declared('5400.00', 2025), declared('3600.00', 2025, B)]),
    ownerships: [ownership(A, '3/5', '2024-07-01', null, W), ownership(B, '2/5', '2024-07-01', null, W)],
  });

/** The H1 example released with the values its block shows (VC-X-111 rule 3). */
export const releasedSheet = () => sheetInput(releasedInput(h1()));

/** Two owners, B's share so small that its basis rounds to 0.00: a part with R_i 0.00 (test 4). */
export const zeroPartSheet = () =>
  sheetInput({
    ...h1({}, [declared('9000.00', 2025), declared('0.00', 2025, B)]),
    ownerships: [ownership(A, '99999999/100000000', '2024-07-01', null, W), ownership(B, '1/100000000', '2024-07-01', null, W)],
  });
