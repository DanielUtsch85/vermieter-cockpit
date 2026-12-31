import { describe, expect, it } from 'vitest';
import { LOAN, paymentProposal } from './fixtures.test-support';
import {
  draftAsSpecialRepayment,
  draftFromLoanProposal,
  entryText,
  proposalFlagText,
  purposeFormatText,
  sourceText,
  specialRepaymentQuestion,
} from './payment-proposal';

/** Finanzierung F3 (Issue #409; api-design.md §41.5): the payment proposal as draft rows and as German text. Synthetic data. */

const NBSP = '\u00a0';
const EUR = (amount: string) => ({ amount, currency: 'EUR' });
let n = 0;
const newKey = () => `k${(n += 1)}`;

describe('draftFromLoanProposal: the proposal into the draft only', () => {
  it('each split with its Loan, in the order proposed; no row for a rest of 0', () => {
    expect(draftFromLoanProposal(paymentProposal(), EUR('1000.00'), newKey)?.map((row) => [row.financialCategoryCode, row.amount, row.reference])).toEqual([
      ['LOAN_INTEREST', '60,00', { kind: 'loan', loanId: LOAN }],
      ['LOAN_PRINCIPAL', '940,00', { kind: 'loan', loanId: LOAN }],
    ]);
  });

  it('unallocated is its own row without category and reference; the rows add up to the amount', () => {
    const proposal = paymentProposal({
      amount: EUR('100.50'),
      splits: [{ financialCategoryCode: 'LOAN_INTEREST', loanId: LOAN, amount: EUR('60.00') }],
      unallocated: EUR('40.50'),
    });
    expect(draftFromLoanProposal(proposal, EUR('100.50'), newKey)?.map((row) => [row.financialCategoryCode, row.amount, row.reference.kind])).toEqual([
      ['LOAN_INTEREST', '60,00', 'loan'],
      ['', '40,50', 'none'],
    ]);
  });

  it('another amount or currency than the Transaction, or an unreadable rest, takes nothing over', () => {
    expect(draftFromLoanProposal(paymentProposal(), EUR('1000.01'), newKey)).toBeUndefined();
    expect(draftFromLoanProposal(paymentProposal(), { amount: '1000.00', currency: 'CHF' }, newKey)).toBeUndefined();
    expect(draftFromLoanProposal(paymentProposal({ unallocated: EUR('x') }), EUR('1000.00'), newKey)).toBeUndefined();
    expect(draftFromLoanProposal(paymentProposal({ splits: [], unallocated: EUR('0.00') }), EUR('1000.00'), newKey)).toBeUndefined();
  });
});

describe('the source, the entry and the flags in German (§7.4: an unknown code keeps its code)', () => {
  it('source and format', () => {
    expect(sourceText('SCHEDULE', null)).toBe('Aus dem Tilgungsplan (Plan aus Konditionen): der Verwendungszweck nennt keine lesbare Aufteilung.');
    expect(sourceText('PURPOSE_TEXT', null)).toBe('Aus dem Verwendungszweck der Buchung: die Bank nennt Zinsen und Tilgung.');
    expect(sourceText('OTHER', null)).toBe('Unbekannte Herkunft des Vorschlags (OTHER).');
    expect(purposeFormatText('NEW_BANK')).toBe('Format NEW_BANK');
    expect(purposeFormatText('toString')).toBe('Format toString');
    expect(entryText({ number: 10, paymentDate: '2026-11-30' })).toBe('Nr. 10 · 30.11.2026');
  });

  it('a difference below the plan says unter, with the amount without its sign', () => {
    const flag = { code: 'AMOUNT_DIFFERS_FROM_SCHEDULE', details: { difference: EUR('-0.50') } };
    expect(proposalFlagText(flag, EUR('1000.00')).text.startsWith(`Die Zahlung liegt 0,50${NBSP}€ unter der Rate laut Plan (1.000,00${NBSP}€)`)).toBe(true);
  });

  it('a stated purpose split that does not add up names both amounts; missing details stay readable', () => {
    const stated = { interest: EUR('1.00'), principal: EUR('2.00') };
    expect(proposalFlagText({ code: 'PURPOSE_SPLIT_NOT_MATCHING', details: { format: 'BBBANK_LOAN_DEBIT', stated } }, EUR('1.00')).text).toBe(
      'Der Verwendungszweck passt zu Darlehenslastschrift der BBBank, nennt Zinsen 1,00 €, Tilgung 2,00 €, das ergibt nicht den Betrag der Zahlung. Vorgeschlagen ist die Aufteilung laut Plan.',
    );
    expect(proposalFlagText({ code: 'SPLIT_DIFFERS_FROM_SCHEDULE' }, EUR('1.00')).text).toContain('Zinsen unbekannt, Tilgung unbekannt');
    expect(proposalFlagText({ code: 'constructor' }, EUR('1.00'))).toEqual({
      text: 'Hinweis des Servers ohne deutsche Beschreibung (constructor).',
      known: false,
    });
  });
});

describe('VC-X-164: „Als Sondertilgung buchen“ and the difference above the rate (question 9, ui-guide.md §6.8)', () => {
  it('a difference above the plan is #410’s text, with the amount; below the plan stays as it was', () => {
    const over = { code: 'AMOUNT_DIFFERS_FROM_SCHEDULE', details: { difference: EUR('100.00') } };
    expect(proposalFlagText(over, EUR('1000.00'))).toEqual({
      text: `100,00${NBSP}€ über der Rate, geht in die Tilgung (Sondertilgung in der Rate).`,
      known: true,
    });
    const under = { code: 'AMOUNT_DIFFERS_FROM_SCHEDULE', details: { difference: EUR('-100.00') } };
    expect(proposalFlagText(under, EUR('1000.00')).text).toContain('unter der Rate laut Plan');
  });

  it('the draft: the whole amount as one LOAN_PRINCIPAL split of the chosen Loan; no Loan or an unreadable amount gives none', () => {
    expect(
      draftAsSpecialRepayment(LOAN, EUR('5000.00'), newKey)?.map((row) => [row.financialCategoryCode, row.amount, row.reference, row.description]),
    ).toEqual([['LOAN_PRINCIPAL', '5000,00', { kind: 'loan', loanId: LOAN }, '']]);
    expect(draftAsSpecialRepayment('', EUR('5000.00'), newKey)).toBeUndefined();
    expect(draftAsSpecialRepayment(LOAN, EUR('fünf'), newKey)).toBeUndefined();
  });

  it('the Rückfrage verbatim, from the value date; without one from the booking date (question 11)', () => {
    expect(specialRepaymentQuestion({ amount: EUR('5000.00'), valueDate: '2027-02-15', bookingDate: '2027-02-16' })).toBe(
      `Die Restschuld sinkt um 5.000,00${NBSP}€ ab dem 15.02.2027; der Tilgungsplan wird ab diesem Tag neu gerechnet.`,
    );
    expect(specialRepaymentQuestion({ amount: EUR('5000.00'), valueDate: null, bookingDate: '2027-02-16' })).toBe(
      `Die Restschuld sinkt um 5.000,00${NBSP}€ ab dem 16.02.2027; der Tilgungsplan wird ab diesem Tag neu gerechnet.`,
    );
  });
});
