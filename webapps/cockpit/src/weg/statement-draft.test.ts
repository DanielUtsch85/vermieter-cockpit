import { describe, expect, it } from 'vitest';
import { checkAmendAssessment, checkCreateAssessment, checkUses, EMPTY_ASSESSMENT_FORM, emptyUse } from './assessment-draft';
import { assessment, statement, STATEMENT_2 } from './fixtures.test-support';
import {
  checkStatement,
  EMPTY_STATEMENT_FORM,
  lineSource,
  replaceBodyOf,
  signedAmountOf,
  statementFormOf,
  takeOverLines,
  type StatementForm,
} from './statement-draft';

/**
 * The pure checks of code PR 2 (VC-X-127 rules 7 and 9, decided question 6): what the forms send, and where a problem is
 * named. The sums are the backend's (ui-guide.md §12): nothing here adds or derives a figure. Synthetic data only.
 */

const eur = (amount: string) => ({ amount, currency: 'EUR' as const });
const codes = (check: { ok: boolean; problems?: readonly { at: string; code: string }[] }) =>
  check.ok ? [] : (check.problems ?? []).map((p) => `${p.at}:${p.code}`);

const FILLED: StatementForm = {
  ...EMPTY_STATEMENT_FORM,
  financialYear: '2026',
  periodFrom: '2026-07-01',
  periodUntil: '2027-06-30',
  costLines: [
    {
      ...(EMPTY_STATEMENT_FORM.costLines[0] ?? takeOverLines(statement())[0]!),
      account: 'Hausmeister',
      allocationKey: 'MEA',
      totalAmount: '1.200,00',
      unitShare: '-15,06',
    },
  ],
  amounts: {
    recoverableSubtotal: '-15,06',
    nonRecoverableSubtotal: '0',
    totalCosts: '-15,06',
    hausgeldRequested: '100',
    hausgeldPaid: '100',
    settlementPeak: '-115,06',
    reserveRequested: '',
    reservePaid: '',
    settlementResult: '',
  },
};

describe('the statement form (rule 7)', () => {
  it('signed amounts: a credit line and a Guthaben stay negative (edge case 4, mutation 4); „-0“ is 0', () => {
    expect(signedAmountOf('-1.234,56')).toEqual(eur('-1234.56'));
    expect(signedAmountOf('−12,5')).toEqual(eur('-12.50'));
    expect(signedAmountOf('-0')).toEqual(eur('0.00'));
    expect(signedAmountOf('abc')).toBe('INVALID');
    expect(signedAmountOf(' ')).toBeUndefined();
    const checked = checkStatement(FILLED);
    expect(checked.ok && checked.body.settlementPeak).toEqual(eur('-115.06'));
    expect(checked.ok && checked.body.costLines[0]?.unitShare).toEqual(eur('-15.06'));
  });

  it('every problem at its control: year, dates, period order, lines, amounts; the optional amounts may stay empty', () => {
    expect(codes(checkStatement(EMPTY_STATEMENT_FORM))).toEqual(
      expect.arrayContaining([
        'financialYear:MISSING',
        'periodFrom:MISSING',
        'periodUntil:MISSING',
        'costLines.0.account:MISSING',
        'costLines.0.allocationKey:MISSING',
        'costLines.0.totalAmount:MISSING',
        'amounts.settlementPeak:MISSING',
      ]),
    );
    expect(codes(checkStatement(EMPTY_STATEMENT_FORM))).not.toContain('amounts.reserveRequested:MISSING');
    expect(codes(checkStatement({ ...FILLED, financialYear: '26', periodUntil: '2026-06-30' }))).toEqual([
      'financialYear:YEAR_INVALID',
      'periodUntil:BEFORE_FROM',
    ]);
    const twice = FILLED.costLines[0]!;
    expect(codes(checkStatement({ ...FILLED, costLines: [twice, { ...twice, allocationTotal: '1,2345' }] }))).toEqual([
      'costLines.1.position:DUPLICATE',
      'costLines.1.allocationTotal:QUANTITY_INVALID',
    ]);
    expect(codes(checkStatement({ ...FILLED, costLines: [] }))).toEqual(['costLines:NO_LINES']);
  });

  it('„Zeilen aus dem Vorjahr übernehmen“ (question 6): account, key, group and classification, no amounts or quantities; the source „wie im Vorjahr“ while the account stays', () => {
    const lines = takeOverLines(
      statement({
        costLines: [{ ...statement().costLines[0]!, classification: 'NON_RECOVERABLE', classificationSource: 'USER' }],
      }),
    );
    expect(lines).toEqual([
      {
        position: '1',
        account: 'Hausmeister',
        group: 'RECOVERABLE',
        allocationKey: 'MEA',
        allocationTotal: '',
        allocationShare: '',
        totalAmount: '',
        unitShare: '',
        classification: '',
        inherited: { classification: 'NON_RECOVERABLE', source: 'PREVIOUS_STATEMENT', account: 'Hausmeister' },
      },
    ]);
    expect(lineSource(lines[0]!)).toBe('PREVIOUS_STATEMENT');
    expect(lineSource({ ...lines[0]!, account: 'Anders' })).toBeUndefined();
    expect(lineSource({ ...lines[0]!, classification: 'RESERVE' })).toBe('USER');
  });

  it('the stored content round-trips: the form of a statement checks to its replace body; supersedes only when named', () => {
    const stored = statement({ notes: 'Testnotiz', sourceReferences: ['Abrechnung S. 1'] });
    const checked = checkStatement(statementFormOf(stored));
    const { supersedes: _none, ...withoutSupersedes } = replaceBodyOf(stored, STATEMENT_2);
    expect(checked.ok && checked.body).toEqual(withoutSupersedes);
    expect(replaceBodyOf(stored, STATEMENT_2).supersedes).toBe(STATEMENT_2);
    const corrected = checkStatement(statementFormOf(stored, STATEMENT_2));
    expect(corrected.ok && corrected.body.supersedes).toBe(STATEMENT_2);
  });
});

describe('the assessment forms (rule 9)', () => {
  it('create needs the resolution date and positive amounts; the sum of the instalments is the backend’s check', () => {
    expect(codes(checkCreateAssessment(EMPTY_ASSESSMENT_FORM))).toEqual([
      'resolutionDate:MISSING',
      'description:MISSING',
      'unitShare:MISSING',
      'instalments.0.dueDate:MISSING',
      'instalments.0.amount:MISSING',
    ]);
    const form = {
      ...EMPTY_ASSESSMENT_FORM,
      resolutionDate: '2026-03-10',
      description: 'Dach',
      unitShare: '1.000,00',
      instalments: [{ position: '1', dueDate: '2026-04-01', amount: '1' }],
    };
    const created = checkCreateAssessment(form);
    expect(created.ok && created.body).toEqual({
      description: 'Dach',
      purpose: 'MAINTENANCE',
      unitShare: eur('1000.00'),
      instalments: [{ position: 1, dueDate: '2026-04-01', amount: eur('1.00') }],
      resolutionDate: '2026-03-10',
    });
    expect(codes(checkCreateAssessment({ ...form, unitShare: '0' }))).toEqual(['unitShare:NOT_POSITIVE']);
  });

  it('amend never sends the resolution date; the uses are the whole list, an empty one allowed', () => {
    const amended = checkAmendAssessment({
      ...EMPTY_ASSESSMENT_FORM,
      description: 'Dach',
      unitShare: '10',
      instalments: [{ position: '1', dueDate: '2026-04-01', amount: '10' }],
    });
    expect(amended.ok && 'resolutionDate' in amended.body).toBe(false);
    expect(checkUses([])).toEqual({ ok: true, body: { uses: [] } });
    expect(codes(checkUses([emptyUse(1), emptyUse(1)]))).toEqual([
      'uses.0.date:MISSING',
      'uses.0.description:MISSING',
      'uses.0.unitShare:MISSING',
      'uses.1.position:DUPLICATE',
      'uses.1.date:MISSING',
      'uses.1.description:MISSING',
      'uses.1.unitShare:MISSING',
    ]);
    expect(assessment().uses).toEqual([]);
  });
});
