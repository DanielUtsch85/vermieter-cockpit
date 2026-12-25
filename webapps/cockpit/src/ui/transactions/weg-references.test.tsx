// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { envelope } from '../../api/fetch.test-support';
import { PROPERTY, REALM_A, split } from '../../transactions/fixtures.test-support';
import { MEMBERSHIP, WEG } from '../../weg/fixtures.test-support';
import {
  area,
  ASSESSMENT,
  booking,
  callsTo,
  control,
  DETAIL,
  editor,
  EUR,
  many,
  OTHER_ASSESSMENT,
  options,
  optionTexts,
  PUT,
  STATEMENT,
  STATEMENT_PREV,
  type,
  UNIT,
  UNIT_ROUTES,
} from './weg-split.test-support';

/**
 * VC-X-127 rule 11 (weg.md amendment of 2026-12-24, test 10, first half): in a booking's split editor „Jahresabrechnung“
 * is chosen for the three Hausgeld categories with a Wohnung, from the `CONFIRMED` statements of its memberships as
 * „Jahresabrechnung {Jahr} ({WEG})“; „Sonderumlage“ for `WEG_SPECIAL_ASSESSMENT` with a Wohnung, from its assessments
 * that are not `VOID`; „(bestehender Bezug)“ is gone; the detail names both with a link; the split write's WEG refusals
 * are said in German. Mutations 6 and 7. The whole Buchungen area in jsdom, synthetic data only.
 */

afterEach(cleanup);

/** One row in a category with the Wohnung as its object. */
async function rowWithUnit(code: string) {
  await editor();
  type(control('split-0-category'), code);
  type(control('split-0-reference'), 'property');
  type(control('split-0-property'), PROPERTY);
}

describe('VC-X-127 rule 11: Jahresabrechnung and Sonderumlage in the split editor (test 10)', () => {
  it.each([
    ['WEG_RECOVERABLE', true, false],
    ['WEG_NON_RECOVERABLE', true, false],
    ['WEG_RESERVE_CONTRIBUTION', true, false],
    ['WEG_SPECIAL_ASSESSMENT', false, true],
    ['RENT_BASE', false, false],
  ] as const)('a row in %s with a Wohnung offers Jahresabrechnung %s, Sonderumlage %s (mutation 7)', async (code, statementOffered, assessmentOffered) => {
    area({ [DETAIL]: booking(), ...UNIT_ROUTES() });
    await rowWithUnit(code);
    expect(options('split-0-reference').includes('wegAnnualStatement')).toBe(statementOffered);
    expect(options('split-0-reference').includes('wegSpecialAssessment')).toBe(assessmentOffered);
    expect(document.body.textContent).not.toContain('bestehender Bezug');
  });

  it('without a Wohnung neither is offered', async () => {
    area({ [DETAIL]: booking(), ...UNIT_ROUTES() });
    await editor();
    type(control('split-0-category'), 'WEG_RECOVERABLE');
    expect(options('split-0-reference')).toEqual(['none', 'property']);
    type(control('split-0-category'), 'WEG_SPECIAL_ASSESSMENT');
    expect(options('split-0-reference')).toEqual(['none', 'property']);
  });

  it('only CONFIRMED statements of the Wohnung, as „Jahresabrechnung {Jahr} ({WEG})“; the split sends the statement and the Wohnung (mutation 6)', async () => {
    const calls = area({ [DETAIL]: booking(), ...UNIT_ROUTES(), [PUT]: booking({ status: 'CLASSIFIED', version: 4 }) });
    await rowWithUnit('WEG_RECOVERABLE');
    type(control('split-0-reference'), 'wegAnnualStatement');
    expect(optionTexts('split-0-reference')).toContain('Jahresabrechnung');
    await waitFor(() => expect(options('split-0-weg')).toEqual(['', STATEMENT]));
    expect(optionTexts('split-0-weg')).toEqual(['Jahresabrechnung wählen', 'Jahresabrechnung 2026 (WEG Teststraße 1)']);
    expect(screen.getByText('Jahresabrechnung wählen.')).toBeTruthy();
    expect(control('split-0-property').value).toBe(PROPERTY);
    type(control('split-0-weg'), STATEMENT);
    fireEvent.click(screen.getByRole('button', { name: 'Aufteilung speichern' }));
    await waitFor(() => expect(callsTo(calls, PUT)).toHaveLength(1));
    const sent = JSON.parse(callsTo(calls, PUT)[0]?.body ?? '{}') as { splits: Record<string, unknown>[] };
    expect(sent.splits).toEqual([
      { amount: EUR('350.00'), financialCategoryCode: 'WEG_RECOVERABLE', wegAnnualStatementId: STATEMENT, propertyReferenceId: PROPERTY },
    ]);
    // The Wohnung's WEG is read once: its memberships, the WEG, the statements and assessments of each membership.
    expect(callsTo(calls, UNIT)).toHaveLength(1);
    expect(new URL(callsTo(calls, UNIT)[0]?.url ?? '', 'https://cockpit.internal').search).toBe('?page=1&pageSize=200');
  });

  it('Sonderumlagen that are not VOID; a stored statement no longer offered stays with its status and can be changed', async () => {
    area({ [DETAIL]: booking(), ...UNIT_ROUTES() });
    await rowWithUnit('WEG_SPECIAL_ASSESSMENT');
    type(control('split-0-reference'), 'wegSpecialAssessment');
    await waitFor(() => expect(options('split-0-weg')).toEqual(['', ASSESSMENT, OTHER_ASSESSMENT]));
    expect(optionTexts('split-0-weg')).toEqual([
      'Sonderumlage wählen',
      'Sonderumlage Dachsanierung (WEG Teststraße 1)',
      'Sonderumlage Aufzug (WEG Teststraße 1) · beglichen',
    ]);
    cleanup();
    const stored = [split({ amount: EUR('350.00'), financialCategoryCode: 'WEG_RECOVERABLE', wegAnnualStatementId: STATEMENT_PREV })];
    area({ [DETAIL]: booking({ status: 'CLASSIFIED', splits: stored }), ...UNIT_ROUTES() });
    await editor();
    await waitFor(() => expect(control('split-0-weg').selectedOptions[0]?.text).toBe('Jahresabrechnung 2025 (WEG Teststraße 1) · ersetzt'));
    expect(options('split-0-weg')).toEqual(['', STATEMENT, STATEMENT_PREV]);
    // Another category no longer fits a statement: named, and the set is not saved.
    type(control('split-0-category'), 'WEG_SPECIAL_ASSESSMENT');
    expect(screen.getByText('Eine Jahresabrechnung passt nur zu den Hausgeld-Kategorien (umlagefähig, nicht umlagefähig, Rücklage).')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Aufteilung speichern' }).disabled).toBe(true);
  });

  it('a Wohnung without a confirmed statement says where statements come from', async () => {
    area({
      [DETAIL]: booking(),
      ...UNIT_ROUTES(),
      [`GET /api/v1/weg-memberships/${MEMBERSHIP}/annual-statements`]: many({ items: [], page: 1, pageSize: 200, total: 0 }),
    });
    await rowWithUnit('WEG_RECOVERABLE');
    type(control('split-0-reference'), 'wegAnnualStatement');
    expect(await screen.findByText('Für diese Wohnung gibt es keine bestätigte Jahresabrechnung; Jahresabrechnungen entstehen im Bereich „WEG“.')).toBeTruthy();
    expect(options('split-0-weg')).toEqual(['']);
  });

  it('the detail names the statement and the assessment with links into „WEG“, the id in the title', async () => {
    const stored = [
      split({ amount: EUR('300.00'), financialCategoryCode: 'WEG_RECOVERABLE', wegAnnualStatementId: STATEMENT }),
      split({
        splitId: '6b4f8c7e-9d01-4b12-8d34-d5e6f708192a',
        position: 2,
        amount: EUR('50.00'),
        financialCategoryCode: 'WEG_SPECIAL_ASSESSMENT',
        wegSpecialAssessmentId: ASSESSMENT,
      }),
    ];
    area({ [DETAIL]: booking({ status: 'CONFIRMED', version: 5, confirmedAt: '2026-03-05T10:00:00.000Z', splits: stored }), ...UNIT_ROUTES() });
    const table = await screen.findByRole('region', { name: 'Aufteilung' });
    const statementLink = await within(table).findByRole('link', { name: 'Jahresabrechnung 2026 (WEG Teststraße 1)' });
    expect(statementLink.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/weg/${WEG}/jahresabrechnung/${STATEMENT}?mitgliedschaft=${MEMBERSHIP}`);
    const assessmentLink = within(table).getByRole('link', { name: 'Sonderumlage Dachsanierung (WEG Teststraße 1)' });
    expect(assessmentLink.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/weg/${WEG}/sonderumlagen/${ASSESSMENT}?mitgliedschaft=${MEMBERSHIP}`);
    expect(table.querySelector(`span[title="${STATEMENT}"]`)).not.toBeNull();
    // A confirmed booking has no split editor and no proposal (ui-guide.md §6.10).
    expect(screen.queryByRole('form', { name: 'Aufteilung bearbeiten' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hausgeld-Vorschlag' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Jahresabrechnung wählen' })).toBeNull();
  });

  it.each([
    [envelope(422, 'NO_WEG_MEMBERSHIP', { position: 1, reason: 'NO_UNIT' }), 'Teilbetrag 1: Ein Teilbetrag in einer WEG-Kategorie braucht die Wohnung.'],
    [
      envelope(422, 'NO_WEG_MEMBERSHIP', { position: 1, reason: 'NO_MEMBERSHIP', propertyReferenceId: PROPERTY, bookingDate: '2026-03-01' }),
      'Teilbetrag 1: Die Wohnung gehört am 01.03.2026 zu keiner WEG.',
    ],
    [
      envelope(422, 'INVALID_WEG_STATEMENT_SPLIT', { position: 1, reason: 'CATEGORY' }),
      'Teilbetrag 1: Eine Jahresabrechnung passt nur zu den Hausgeld-Kategorien (umlagefähig, nicht umlagefähig, Rücklage).',
    ],
    [
      envelope(422, 'INVALID_WEG_STATEMENT_SPLIT', { position: 1, reason: 'UNIT' }),
      'Teilbetrag 1: Die Jahresabrechnung gehört zu einer anderen Wohnung als der Teilbetrag.',
    ],
    [
      envelope(409, 'CONFLICT', { reason: 'STATEMENT_NOT_CURRENT', wegAnnualStatementId: STATEMENT, status: 'SUPERSEDED', supersededBy: STATEMENT_PREV }),
      'Die Jahresabrechnung eines Teilbetrags ist nicht (mehr) die bestätigte; ausgeglichen wird nur die geltende Abrechnung.',
    ],
    [
      envelope(422, 'INVALID_WEG_ASSESSMENT_SPLIT', { position: 1, reason: 'CATEGORY' }),
      'Teilbetrag 1: Eine Sonderumlage passt nur zur Kategorie Sonderumlage.',
    ],
    [
      envelope(422, 'INVALID_WEG_ASSESSMENT_SPLIT', { position: 1, reason: 'UNIT' }),
      'Teilbetrag 1: Die Sonderumlage gehört zu einer anderen Wohnung als der Teilbetrag.',
    ],
    [
      envelope(409, 'CONFLICT', { reason: 'ASSESSMENT_NOT_ACTIVE', wegSpecialAssessmentId: ASSESSMENT, status: 'VOID' }),
      'Die Sonderumlage eines Teilbetrags ist ungültig gesetzt.',
    ],
    [envelope(404, 'NOT_FOUND', { wegAnnualStatementId: STATEMENT }), 'Die Jahresabrechnung eines Teilbetrags wurde in diesem Bestand nicht gefunden.'],
    [envelope(404, 'NOT_FOUND', { wegSpecialAssessmentId: ASSESSMENT }), 'Die Sonderumlage eines Teilbetrags wurde in diesem Bestand nicht gefunden.'],
    [
      envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'splits.0.loanId', code: 'NOT_ALLOWED_WITH_WEG_STATEMENT', message: 'x' }] }),
      'Ein Teilbetrag mit Jahresabrechnung hat kein Darlehen und keine Kaution.',
    ],
    [
      envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'splits.0.loanId', code: 'NOT_ALLOWED_WITH_WEG_ASSESSMENT', message: 'x' }] }),
      'Ein Teilbetrag mit Sonderumlage hat kein Darlehen, keine Kaution und keine Jahresabrechnung.',
    ],
  ])('the split write’s WEG refusal is said in German (%#)', async (answer, text) => {
    area({ [DETAIL]: booking(), ...UNIT_ROUTES(), [PUT]: [() => answer] });
    await rowWithUnit('WEG_RECOVERABLE');
    type(control('split-0-reference'), 'wegAnnualStatement');
    await waitFor(() => expect(options('split-0-weg')).toContain(STATEMENT));
    type(control('split-0-weg'), STATEMENT);
    fireEvent.click(screen.getByRole('button', { name: 'Aufteilung speichern' }));
    expect(await screen.findByText(text, { exact: false })).toBeTruthy();
    if (text.includes('zu keiner WEG')) expect(screen.getByRole('link', { name: 'WEG' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/weg`);
  });
});
