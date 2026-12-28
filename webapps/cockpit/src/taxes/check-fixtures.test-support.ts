import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AnschaffungsnaheCheckDto } from '../api/tax-years';
import { PROPERTY } from '../transactions/fixtures.test-support';
import type { TaxFixtures } from './fixtures.test-support';

/**
 * Synthetic 15 % checks for „Steuern“ code PR 3 (VC-X-131 rule 9, test 8): each answer is built by the backend's own
 * `checkDto` (`api/tax-meanings.ts`, loaded by path in the test only) from a check of the domain's shape
 * (`domains/taxation/anschaffungsnahe-types.ts`) with the backend's `Money`. No real names, addresses or amounts; the
 * percentages and the remaining amount deliberately do not follow from the sums (a browser computation turns a test red).
 */

const backendSrc = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../services/de-backend/src');

export const ACQUISITION = '8d6b0e9a-1f2c-4d34-8f56-f708192a3b4c';
export const STATEMENT = '9e7c1f0b-2a3d-4e45-9a67-08192a3b4c5d';
export const STATEMENT_OLD = 'af8d2a1c-3b4e-4f56-8b78-192a3b4c5d6f';
export const SPLIT_WINDOW = 'b09e3b2d-4c5f-4a67-9c89-2a3b4c5d6e70';
export const SPLIT_UNLINKED = 'c1af4c3e-5d6f-4b78-8d9a-3b4c5d6e7f81';
export const SPLIT_OPEN = 'd2b05d4f-6e7a-4c89-9eab-4c5d6e7f8092';
export const SPLIT_EXCLUDED = 'e4c27e6a-8f9b-4dab-8bcd-5e6f7a8b9c0d';

export async function loadCheckDto(): Promise<(check: Record<string, unknown>) => AnschaffungsnaheCheckDto> {
  const api = (await import(/* @vite-ignore */ resolve(backendSrc, 'api/tax-meanings.ts'))) as { checkDto: (c: unknown) => AnschaffungsnaheCheckDto };
  return (check) => api.checkDto(check);
}

/** A domain entry (`CheckEntry`): a split of 2025 counted in the window, unless overridden. */
export function entry(f: TaxFixtures, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sourceType: 'TRANSACTION_SPLIT',
    sourceId: SPLIT_WINDOW,
    sourcePosition: null,
    date: '2025-04-07',
    taxYear: 2025,
    taxCategory: 'MAINTENANCE',
    treatment: 'DEDUCTIBLE',
    reviewState: 'SUGGESTED',
    origin: 'DEFAULT',
    classificationId: null,
    grossAmount: f.money('4321.09'),
    netAmount: null,
    amountUsed: f.money('4321.09'),
    performance: null,
    inWindow: { lower: f.money('4321.09'), upper: f.money('4321.09') },
    suggestedTreatment: null,
    reason: null,
    flags: [],
    ...overrides,
  };
}

/**
 * A check of 2025 not above the threshold and not final: one counted split, an unclassified one, an undetermined one, an
 * unlinked `CAPITALIZED` split (VC-X-138), a deductible split classed `EXCLUDED` with `LATER_DAMAGE` (VC-X-138 Teil 2,
 * the `excluded` entry with `ANSCHAFFUNGSNAHE_EXCLUDED` the spec names for this fixture), a WEG cost line with `LINE_SHARE_DIFFERS`, an unjudged line with
 * `PREDECESSOR_CLASSIFIED`, a not itemised line, and the pre-warning.
 */
export function checkDomain(f: TaxFixtures, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    acquisitionId: ACQUISITION,
    propertyReferenceId: PROPERTY,
    acquisitionStatus: 'CONFIRMED',
    transferDate: '2024-11-01',
    contractDate: '2024-09-15',
    window: { from: '2024-11-01', until: '2027-10-31' },
    searchRange: { from: '2024-08-01', until: '2028-01-31' },
    outerBound: { from: '2024-05-01', until: '2028-04-30' },
    acquiredShare: { numerator: 1, denominator: 1 },
    rule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
    status: 'NOT_ABOVE_THRESHOLD',
    notComputableReason: null,
    basis: null,
    thresholdPercent: 15,
    threshold: '23456.7891',
    thresholdWithUnclassified: null,
    sum: f.money('8765.43'),
    attributableAmount: f.money('8765.43'),
    percentOfBasis: '13.57',
    sumUpper: f.money('9876.54'),
    attributableAmountUpper: f.money('9876.54'),
    percentOfBasisUpper: '14.68',
    sources: [
      entry(f),
      entry(f, {
        sourceType: 'WEG_STATEMENT_COST_LINE',
        sourceId: STATEMENT,
        sourcePosition: 7,
        treatment: 'CAPITALIZED',
        origin: 'CLASSIFICATION',
        amountUsed: f.money('412.50'),
        grossAmount: f.money('412.50'),
        inWindow: { lower: f.money('412.50'), upper: f.money('412.50') },
        costLine: { statementPeriod: { from: '2025-01-01', until: '2025-12-31' }, account: 'Instandhaltung Dach' },
        flags: [{ code: 'LINE_SHARE_DIFFERS', details: { statementId: STATEMENT, position: 7, derived: f.money('412.47'), printed: f.money('412.50') } }],
      }),
    ],
    excluded: [
      entry(f, {
        sourceId: SPLIT_EXCLUDED,
        origin: 'CLASSIFICATION',
        amountUsed: f.money('333.33'),
        grossAmount: f.money('333.33'),
        inWindow: null,
        reason: 'ANSCHAFFUNGSNAHE_EXCLUDED',
        exclusionReason: 'LATER_DAMAGE',
      }),
    ],
    unclassified: [
      entry(f, { sourceId: SPLIT_OPEN, taxCategory: 'UNCLASSIFIED', treatment: null, inWindow: null, amountUsed: f.money('55.55'), beyondSearchRange: false }),
    ],
    undetermined: [
      entry(f, {
        sourceId: 'e3c16e5a-7f8b-4d9a-8fbc-5d6e7f8091a3',
        amountUsed: f.money('66.66'),
        inWindow: { lower: f.money('0.00'), upper: f.money('66.66') },
      }),
    ],
    outsideSearchRange: [],
    unlinkedCapitalized: [
      entry(f, {
        sourceId: SPLIT_UNLINKED,
        treatment: 'CAPITALIZED',
        origin: 'CLASSIFICATION',
        amountUsed: f.money('777.77'),
        reason: 'CAPITALIZED_NOT_LINKED',
      }),
    ],
    affectedYears: [2024, 2025],
    final: false,
    flags: [
      { code: 'NOT_FINAL', details: { reasons: ['UNCLASSIFIED_SOURCES', 'HAUSGELD_LINE_NOT_ITEMIZED', 'CAPITALIZED_NOT_LINKED'] } },
      {
        code: 'WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED',
        details: {
          statementIds: [STATEMENT],
          lines: [
            {
              statementId: STATEMENT,
              position: 3,
              account: 'Instandhaltung',
              unitShare: f.money('99.99'),
              flags: [{ code: 'PREDECESSOR_CLASSIFIED', details: { statementId: STATEMENT_OLD, classificationIds: ['f4d27f6b-8091-4eab-8cde-6f708192a3b4'] } }],
            },
          ],
        },
      },
      {
        code: 'HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH',
        details: { lines: [{ statementId: STATEMENT, position: 4, inWindow: { lower: f.money('120.00'), upper: f.money('120.00') }, cause: 'NOT_ITEMIZED' }] },
      },
      {
        code: 'ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD',
        details: {
          acquisitionId: ACQUISITION,
          preWarningPercent: 12,
          thresholdPercent: 15,
          percentOfBasis: '13.57',
          percentOfBasisUpper: '14.68',
          remainingToThreshold: f.money('3210.98'),
          windowUntil: '2027-10-31',
          note: 'Synthetische Notiz.',
        },
      },
    ],
    ...overrides,
  };
}
