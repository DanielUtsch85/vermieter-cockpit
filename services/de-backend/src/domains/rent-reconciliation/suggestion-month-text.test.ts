import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import { monthsInText, suggestPairs, type SuggestionCandidate, type SuggestionInput, type SuggestionTerm } from './suggestion.js';

/**
 * §37.14 (VC-X-136; Entscheidung des Projektinhabers, 2026-12-27, zu #634): the month in the purpose text and an older
 * open month of the same Tenant. Synthetic data only.
 */
const eur = (amount: string) => Money.of(amount, 'EUR');
const X = '6512f0c2a1b2c3d4e5f60a01';
const Y = '6512f0c2a1b2c3d4e5f60a02';
const IBAN_X = 'DE00000000000000000001';
const IBAN_Y = 'DE00000000000000000002';
const term = (mreTenantId: string, mreRentTerm: string, open = '800.00', inWindow = true): SuggestionTerm => ({
  mreTenantId,
  mreRentTerm,
  openAmount: eur(open),
  inWindow,
});
const tx = (transactionId: string, bookingDate: string, description: string | null, counterpartyIban: string | null = IBAN_X): SuggestionCandidate => ({
  transactionId,
  bookingDate: bookingDate as BusinessDate,
  available: eur('800.00'),
  counterpartyIban,
  description,
});
const input = (overrides: Partial<SuggestionInput>): SuggestionInput => ({ terms: [], candidates: [], handled: [], open: [], history: [], ...overrides });
const historyX = [{ mreTenantId: X, counterpartyIban: IBAN_X }];
const show = (i: SuggestionInput) =>
  suggestPairs(i).map(
    (s) =>
      `${s.transactionId}→${s.mreTenantId === X ? 'X' : 'Y'}/${s.mreRentTerm}:${s.confidence}:${s.suggestionReason}${s.suggestionHint === null ? '' : `:${s.suggestionHint}@${s.olderOpenTerm}`}`,
  );

describe('monthsInText (Frage 1)', () => {
  it('reads MM.YY and MM/YY with a year from 20 to 99 as 20YY', () => {
    expect([...monthsInText('Miete 01.27')]).toEqual(['202701']);
    expect([...monthsInText('Miete 1/27')]).toEqual(['202701']);
    expect([...monthsInText('Miete 12/99')]).toEqual(['209912']);
  });

  it('does not read a two-digit year below 20, nor a two-digit year that is part of a date', () => {
    expect([...monthsInText('Miete 01.19')]).toEqual([]);
    expect([...monthsInText('DATUM 28.09.27, 10.15 UHR')]).toEqual([]);
    expect([...monthsInText('09.27.2027')]).toEqual([]);
  });

  it('does not read a clock time before „Uhr“ as MM.YY, in any case, with or without a space (review on #644)', () => {
    for (const text of ['DATUM 02.02.2027, 10.45 UHR', '09.31 Uhr', '11.20UHR', '10/45 uhr', '12.59   Uhr']) expect([...monthsInText(text)]).toEqual([]);
    // Counter-check: the same digits without „Uhr“ are a month.
    expect([...monthsInText('Miete 10.45')]).toEqual(['204510']);
  });

  it('a payment with the execution time from minute 20 keeps its suggestion (review on #644)', () => {
    const one = (time: string) =>
      input({ terms: [term(X, '2027020100')], candidates: [tx('t1', '2027-02-02', `MIETE DATUM 02.02.2027, ${time} UHR`)], history: historyX });
    expect(show(one('10.45'))).toEqual(['t1→X/2027020100:HIGH:EXACT_AMOUNT_IBAN_HISTORY']);
    expect(show(one('10.45'))).toEqual(show(one('10.15')));
  });

  it('keeps the spellings of §37.3 and still leaves a name without a year and a full date unread', () => {
    expect([...monthsInText('01.2027 2027-02 März 2027')].sort()).toEqual(['202701', '202702', '202703']);
    expect([...monthsInText('Miete Januar')]).toEqual([]);
    expect([...monthsInText('28.01.2027')]).toEqual([]);
  });
});

describe('rule 1: one named open month wins', () => {
  const late = (description: string, history: SuggestionInput['history'] = historyX) =>
    input({ terms: [term(X, '2027010100'), term(X, '2027020100')], candidates: [tx('t1', '2027-02-02', description)], history });

  it('the named month outside the booking window, with IBAN history → that month, HIGH, EXACT_AMOUNT_PURPOSE_MONTH', () => {
    expect(show(late('Miete 01/2027'))).toEqual(['t1→X/2027010100:HIGH:EXACT_AMOUNT_PURPOSE_MONTH']);
  });

  it('without history: reached through the fit of February → January, MEDIUM', () => {
    expect(show(late('Miete 01/2027', []))).toEqual(['t1→X/2027010100:MEDIUM:EXACT_AMOUNT_PURPOSE_MONTH']);
  });

  it('the named month inside the booking window stays as before', () => {
    expect(
      show(input({ terms: [term(X, '2027010100'), term(X, '2027020100')], candidates: [tx('t1', '2027-01-20', 'Miete Februar 2027')], history: historyX })),
    ).toEqual(['t1→X/2027020100:HIGH:EXACT_AMOUNT_PURPOSE_MONTH']);
  });

  it('two candidates naming the same month → nothing', () => {
    const i = input({
      terms: [term(X, '2027010100'), term(X, '2027020100')],
      candidates: [tx('t1', '2027-02-02', 'Miete 01/2027'), tx('t2', '2027-02-03', 'Miete 01/2027')],
      history: historyX,
    });
    expect(show(i)).toEqual([]);
  });

  it('the month after `to` named → no suggestion, and the candidate blocks', () => {
    const i = input({
      terms: [term(X, '2027010100'), term(X, '2027020100', '800.00', false)],
      candidates: [tx('t1', '2027-01-20', 'Miete Februar 2027')],
      history: historyX,
    });
    expect(show(i)).toEqual([]);
  });

  it('reaches only a Tenant it fits or whose IBAN history names its IBAN (Frage 3)', () => {
    // t1 fits X's February only; Y has January open with the same amount but no fit and no history: rule 2, nothing.
    const i = input({
      terms: [term(X, '2027010100', '0.00'), term(X, '2027020100'), term(Y, '2027010100'), term(Y, '2027020100', '500.00')],
      candidates: [tx('t1', '2027-02-02', 'Miete 01/2027')],
      history: historyX,
    });
    expect(show(i)).toEqual([]);
    // With Y's IBAN in the history for this IBAN, Y is reachable.
    expect(show({ ...i, history: [...historyX, { mreTenantId: Y, counterpartyIban: IBAN_X }] })).toEqual(['t1→Y/2027010100:HIGH:EXACT_AMOUNT_PURPOSE_MONTH']);
  });
});

describe('rule 2: a text against every fit → no suggestion', () => {
  const run = (description: string, terms: readonly SuggestionTerm[]) =>
    show(input({ terms, candidates: [tx('t1', '2027-02-02', description)], history: historyX }));

  it('a settled month named → nothing (today: February)', () => {
    expect(run('Miete 01/2027', [term(X, '2027010100', '0.00'), term(X, '2027020100')])).toEqual([]);
  });

  it('a month without a term named → nothing', () => {
    expect(run('Miete 03/2026', [term(X, '2027010100', '0.00'), term(X, '2027020100')])).toEqual([]);
  });

  it('a partly paid month named (another open amount) → nothing', () => {
    expect(run('Miete 01/2027', [term(X, '2027010100', '300.00'), term(X, '2027020100')])).toEqual([]);
  });

  it('the blocked candidate still blocks: another payment for February is not unique', () => {
    const i = input({
      terms: [term(X, '2027010100', '0.00'), term(X, '2027020100')],
      candidates: [tx('t1', '2027-02-02', 'Miete 01/2027'), tx('t2', '2027-02-05', null, IBAN_Y)],
    });
    expect(show(i)).toEqual([]);
  });
});

describe('two months named (Frage 2)', () => {
  it('exactly one of them fits → that one', () => {
    const i = input({
      terms: [term(X, '2027010100', '0.00'), term(X, '2027020100')],
      candidates: [tx('t1', '2027-02-02', 'Miete Februar 2027, Nachzahlung Januar 2027')],
      history: historyX,
    });
    expect(show(i)).toEqual(['t1→X/2027020100:HIGH:EXACT_AMOUNT_IBAN_HISTORY']);
  });

  it('both fit → nothing', () => {
    const i = input({
      terms: [term(X, '2027010100'), term(X, '2027020100')],
      candidates: [tx('t1', '2027-02-02', 'Miete Februar 2027, Nachzahlung Januar 2027')],
      history: historyX,
    });
    expect(show(i)).toEqual([]);
  });

  it('a month named twice is one month', () => {
    const i = input({ terms: [term(X, '2027010100'), term(X, '2027020100')], candidates: [tx('t1', '2027-02-02', 'Januar 2027 01/2027')], history: historyX });
    expect(show(i)).toEqual(['t1→X/2027010100:HIGH:EXACT_AMOUNT_PURPOSE_MONTH']);
  });
});

describe('rule 3: no month named, an older month open → at most MEDIUM, with the hint', () => {
  const run = (terms: readonly SuggestionTerm[], candidates = [tx('t1', '2027-02-02', null)], history = historyX) =>
    show(input({ terms, candidates, history }));

  it('with history → MEDIUM, OLDER_TERM_OPEN with January', () => {
    expect(run([term(X, '2027010100'), term(X, '2027020100')])).toEqual(['t1→X/2027020100:MEDIUM:EXACT_AMOUNT_IBAN_HISTORY:OLDER_TERM_OPEN@2027010100']);
  });

  it('without history → MEDIUM, with the hint', () => {
    expect(run([term(X, '2027010100', '500.00'), term(X, '2027020100')], undefined, [])).toEqual([
      't1→X/2027020100:MEDIUM:EXACT_AMOUNT:OLDER_TERM_OPEN@2027010100',
    ]);
  });

  it('the older month settled → no cap, no hint', () => {
    expect(run([term(X, '2027010100', '0.00'), term(X, '2027020100')])).toEqual(['t1→X/2027020100:HIGH:EXACT_AMOUNT_IBAN_HISTORY']);
  });

  it('the hint names the oldest open month; the month before `from` counts', () => {
    expect(run([term(X, '2026120100', '300.00', false), term(X, '2027010100', '500.00'), term(X, '2027020100')])).toEqual([
      't1→X/2027020100:MEDIUM:EXACT_AMOUNT_IBAN_HISTORY:OLDER_TERM_OPEN@2026120100',
    ]);
  });

  it('an older month suggested in the same run, or with an open suggestion, is no older open month', () => {
    const both = [tx('t0', '2027-01-03', null), tx('t1', '2027-02-02', null)];
    // t0 fits January only (February's window starts on 15 January), t1 February only.
    expect(run([term(X, '2027010100'), term(X, '2027020100')], both)).toEqual([
      't0→X/2027010100:HIGH:EXACT_AMOUNT_IBAN_HISTORY',
      't1→X/2027020100:HIGH:EXACT_AMOUNT_IBAN_HISTORY',
    ]);
    const withOpen = input({
      terms: [term(X, '2027010100'), term(X, '2027020100')],
      candidates: [tx('t1', '2027-02-02', null)],
      open: [{ transactionId: 't9', mreTenantId: X, mreRentTerm: '2027010100' }],
      history: historyX,
    });
    expect(show(withOpen)).toEqual(['t1→X/2027020100:HIGH:EXACT_AMOUNT_IBAN_HISTORY']);
  });

  it('a named month is not capped by rule 3', () => {
    expect(run([term(X, '2027010100'), term(X, '2027020100')], [tx('t1', '2027-02-02', 'Miete 02/2027')])).toEqual([
      't1→X/2027020100:HIGH:EXACT_AMOUNT_IBAN_HISTORY',
    ]);
  });
});
