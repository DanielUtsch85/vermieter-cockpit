// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { envelope } from '../../api/fetch.test-support';
import { createQueryClient } from '../../query';
import { detail, page, property, PROPERTY, REALM_A, TX } from '../../transactions/fixtures.test-support';
import { hausgeldProposal, MEMBERSHIP, plan, SETTLE_TX, settlementProposal, STATEMENT_2, WEG } from '../../weg/fixtures.test-support';
import type { References } from './references';
import { HausgeldProposal, SettlementProposal } from './WegProposals';
import { WegUnitsContext, type WegUnitSource } from './weg-units';
import {
  area,
  booking,
  callsTo,
  click,
  control,
  DETAIL,
  draft,
  editor,
  EUR,
  HAUSGELD,
  many,
  options,
  PLANS,
  PUT,
  SETTLEMENT,
  STATEMENT,
  type,
  UNIT_ROUTES,
} from './weg-split.test-support';

/**
 * VC-X-127 rule 11 with the owner's addition to question 4 (weg.md amendment of 2026-12-24, test 10, second half):
 * „Hausgeld-Vorschlag“ and „Abrechnung ausgleichen“ read their proposal, show the backend's figures with their origin in
 * a Rückfrage and fill the draft only after „Ja“; `AMBIGUOUS` fills nothing and names the cases; each refusal has its
 * text and leaves the draft as it is; nothing of a proposal goes into the URL; neither is offered on a confirmed booking.
 * Mutations 8, 11 and 12. The whole Buchungen area in jsdom, synthetic data only.
 */

afterEach(cleanup);

/** Text with the non-breaking spaces of the money format as plain ones. */
const plain = (text: string | null) => (text ?? '').replace(/\u00a0/g, ' ');

const PLAN_ROUTE = () => ({ [PLANS]: many(page([plan()], { pageSize: 200 })) });

/** A draft the user typed before asking: one row in Kaltmiete over the whole amount. */
async function typedDraft() {
  await editor();
  type(control('split-0-category'), 'RENT_BASE');
  expect(draft()).toEqual(['RENT_BASE 350,00 none']);
}

describe('„Hausgeld-Vorschlag“ (test 10)', () => {
  it('reads the proposal for the booking’s Wohnung, asks with origin, case, splits; fills only after „Ja“; nothing goes into the URL (mutation 8)', async () => {
    const calls = area({ [DETAIL]: booking(), [HAUSGELD]: many(hausgeldProposal()), ...PLAN_ROUTE(), [PUT]: booking({ status: 'CLASSIFIED', version: 4 }) });
    await typedDraft();
    const url = window.location.href;
    click('Hausgeld-Vorschlag');
    const ask = await screen.findByRole('group', { name: 'Hausgeld-Vorschlag übernehmen?' });
    expect(ask.textContent).toContain('Vorschlag aus dem Wirtschaftsplan vom 20.11.2025.');
    expect(ask.textContent).toContain('FallHausgeld und Rücklage');
    const splits = within(ask).getByRole('list', { name: 'Vorgeschlagene Teilbeträge' });
    expect(splits.textContent).toMatch(/Hausgeld umlagefähig200,00\s€Hausgeld nicht umlagefähig100,00\s€Zuführung Rücklage50,00\s€/);
    // Before „Ja“ the draft is the user's (mutation 8: never applied without the Rückfrage).
    expect(draft()).toEqual(['RENT_BASE 350,00 none']);
    expect(new URL(callsTo(calls, HAUSGELD)[0]?.url ?? '', 'https://cockpit.internal').search).toBe(`?propertyReferenceId=${PROPERTY}`);
    fireEvent.click(within(ask).getByRole('button', { name: 'Ja, in den Entwurf übernehmen' }));
    expect(draft()).toEqual(['WEG_RECOVERABLE 200,00 property', 'WEG_NON_RECOVERABLE 100,00 property', 'WEG_RESERVE_CONTRIBUTION 50,00 property']);
    expect(screen.getByText('Vorschlag in den Entwurf übernommen. Noch ist nichts gespeichert: „Aufteilung speichern“ sendet die Aufteilung.')).toBeTruthy();
    expect(window.location.href).toBe(url);
    expect(callsTo(calls, PUT)).toHaveLength(0);
    click('Aufteilung speichern');
    await waitFor(() => expect(callsTo(calls, PUT)).toHaveLength(1));
    const sent = JSON.parse(callsTo(calls, PUT)[0]?.body ?? '{}') as { splits: unknown[] };
    expect(sent.splits).toEqual([
      { amount: EUR('200.00'), financialCategoryCode: 'WEG_RECOVERABLE', propertyReferenceId: PROPERTY },
      { amount: EUR('100.00'), financialCategoryCode: 'WEG_NON_RECOVERABLE', propertyReferenceId: PROPERTY },
      { amount: EUR('50.00'), financialCategoryCode: 'WEG_RESERVE_CONTRIBUTION', propertyReferenceId: PROPERTY },
    ]);
    for (const call of calls) expect(call.url).not.toContain('WEG_');
    expect(window.location.href).toBe(url);
  });

  it('„Nein“ leaves the draft; the flags are named; a plan without a resolution date names its year', async () => {
    const flags = [
      { code: 'AMOUNT_DIFFERS_FROM_PLAN', details: { difference: EUR('10.00') } },
      { code: 'PLAN_OF_EARLIER_YEAR', details: { financialYear: 2025 } },
      { code: 'ALREADY_SPLIT', details: {} },
    ];
    area({
      [DETAIL]: booking(),
      [HAUSGELD]: many(hausgeldProposal({ case: 'PROPORTIONAL', flags })),
      [PLANS]: many(page([plan({ resolutionDate: null, financialYear: 2025, effectiveFrom: '2025-01-01' })])),
    });
    await typedDraft();
    click('Hausgeld-Vorschlag');
    const ask = await screen.findByRole('group', { name: 'Hausgeld-Vorschlag übernehmen?' });
    expect(ask.textContent).toContain('Vorschlag aus dem Wirtschaftsplan 2025 (gültig ab 01.01.2025, ohne Beschlussdatum).');
    expect(ask.textContent).toContain('anteilig nach dem Plan');
    const hints = within(ask).getByRole('list', { name: 'Hinweise zum Vorschlag' });
    expect(plain(hints.textContent)).toContain('Der Betrag weicht um 10,00 € vom Plan ab; vorgeschlagen ist die Aufteilung im Verhältnis des Plans.');
    expect(hints.textContent).toContain('vorgeschlagen ist nach dem Plan des Wirtschaftsjahrs 2025.');
    expect(hints.textContent).toContain('Die Buchung ist schon aufgeteilt; der Vorschlag ersetzt die Aufteilung im Entwurf.');
    fireEvent.click(within(ask).getByRole('button', { name: 'Nein' }));
    expect(draft()).toEqual(['RENT_BASE 350,00 none']);
    expect(screen.getByText('Vorschlag nicht übernommen; der Entwurf ist unverändert.')).toBeTruthy();
  });

  it('AMBIGUOUS fills nothing, names the cases in words and offers no choice of case (mutation 11)', async () => {
    // The backend sends no splits with AMBIGUOUS (§49.6); even an answer that carried some fills nothing.
    const ambiguous = hausgeldProposal({
      case: 'AMBIGUOUS',
      flags: [{ code: 'AMBIGUOUS_AMOUNT', details: { cases: ['HAUSGELD_ONLY', 'RESERVE_ONLY'] } }],
    });
    area({ [DETAIL]: booking(), [HAUSGELD]: many(ambiguous), ...PLAN_ROUTE() });
    await typedDraft();
    click('Hausgeld-Vorschlag');
    const ask = await screen.findByRole('group', { name: 'Hausgeld-Vorschlag übernehmen?' });
    expect(ask.textContent).toContain('Der Betrag passt zu mehreren Fällen (nur Hausgeld, nur Rücklage). Bitte von Hand aufteilen.');
    expect(within(ask).queryByRole('button', { name: 'Ja, in den Entwurf übernehmen' })).toBeNull();
    expect(within(ask).queryByRole('radio')).toBeNull();
    expect(draft()).toEqual(['RENT_BASE 350,00 none']);
    fireEvent.click(within(ask).getByRole('button', { name: 'Schließen' }));
    expect(draft()).toEqual(['RENT_BASE 350,00 none']);
  });

  it.each([
    [
      envelope(409, 'CONFLICT', { reason: 'NOT_PROPOSABLE', direction: 'OUTFLOW', status: 'CONFIRMED' }),
      'Nur eine unbestätigte Ausgabe bekommt einen Hausgeld-Vorschlag. Diese Buchung ist eine Ausgabe mit Status „Bestätigt“.',
      undefined,
    ],
    [envelope(422, 'NO_WEG_MEMBERSHIP', { reason: 'NO_UNIT' }), 'Zuerst die Wohnung angeben.', undefined],
    [
      envelope(422, 'NO_WEG_MEMBERSHIP', { reason: 'NO_MEMBERSHIP', propertyReferenceId: PROPERTY, bookingDate: '2026-03-01' }),
      'Die Wohnung gehört am 01.03.2026 zu keiner WEG.',
      ['WEG', `/cockpit/r/${REALM_A}/weg`],
    ],
    [
      envelope(422, 'NO_ECONOMIC_PLAN', { membershipId: MEMBERSHIP, bookingDate: '2026-03-01' }),
      'Am 01.03.2026 gilt kein Wirtschaftsplan dieser Mitgliedschaft.',
      ['Wirtschaftsplan', `/cockpit/r/${REALM_A}/weg/${WEG}/wirtschaftsplan?mitgliedschaft=${MEMBERSHIP}`],
    ],
  ] as const)('a refusal has its text and leaves the draft unchanged (mutation 12, %#)', async (answer, text, link) => {
    area({ [DETAIL]: booking(), [HAUSGELD]: [() => answer.clone()], ...UNIT_ROUTES() });
    await typedDraft();
    click('Hausgeld-Vorschlag');
    expect(await screen.findByText(text, { exact: false })).toBeTruthy();
    if (link !== undefined) await waitFor(() => expect(screen.getByRole('link', { name: link[0] }).getAttribute('href')).toBe(link[1]));
    expect(draft()).toEqual(['RENT_BASE 350,00 none']);
    expect(screen.queryByRole('group', { name: 'Hausgeld-Vorschlag übernehmen?' })).toBeNull();
  });

  it('a chosen Wohnung is sent; without one and without the booking’s, none is sent', async () => {
    const calls = area({ [DETAIL]: booking({ propertyReferenceId: null }), [HAUSGELD]: [() => envelope(422, 'NO_WEG_MEMBERSHIP', { reason: 'NO_UNIT' })] });
    await editor();
    expect(control('hausgeld-wohnung').value).toBe('');
    click('Hausgeld-Vorschlag');
    expect(await screen.findByText('Zuerst die Wohnung angeben.', { exact: false })).toBeTruthy();
    expect(new URL(callsTo(calls, HAUSGELD)[0]?.url ?? '', 'https://cockpit.internal').search).toBe('');
  });

  it('not on an inflow', async () => {
    area({ [DETAIL]: booking({ direction: 'INFLOW' }) });
    await editor();
    expect(screen.queryByRole('button', { name: 'Hausgeld-Vorschlag' })).toBeNull();
  });
});

describe('„Abrechnung ausgleichen“ (test 10)', () => {
  const settle = async () => {
    click('Jahresabrechnung wählen');
    await waitFor(() => expect(options('ausgleich-abrechnung')).toEqual(['', STATEMENT]));
  };

  it('offers only CONFIRMED statements of the Wohnung; asks with origin, Abrechnungsspitze and ALREADY_SETTLED with links; fills after „Ja“', async () => {
    const settled = settlementProposal({ flags: [{ code: 'ALREADY_SETTLED', details: { transactionIds: [SETTLE_TX] } }] });
    const calls = area({
      [DETAIL]: booking({ amount: EUR('30.60') }),
      ...UNIT_ROUTES(),
      [SETTLEMENT]: many(settled),
      [PUT]: booking({ amount: EUR('30.60'), status: 'CLASSIFIED', version: 4 }),
    });
    await editor();
    const url = window.location.href;
    await settle();
    click('Abrechnung ausgleichen');
    const ask = await screen.findByRole('group', { name: 'Abrechnungsausgleich übernehmen?' });
    expect(ask.textContent).toContain('Vorschlag aus der Jahresabrechnung 2026 (WEG Teststraße 1).');
    expect(ask.textContent).toMatch(/Abrechnungsspitze30,60\s€ \(Nachzahlung\)/);
    expect(ask.textContent).toContain('Diese Abrechnung ist schon mit 1 Buchung ausgeglichen.');
    expect(
      within(ask)
        .getByRole('link', { name: `Buchung ${SETTLE_TX.slice(0, 8)}` })
        .getAttribute('href'),
    ).toBe(`/cockpit/r/${REALM_A}/buchungen/${SETTLE_TX}`);
    expect(new URL(callsTo(calls, SETTLEMENT)[0]?.url ?? '', 'https://cockpit.internal').search).toBe(`?statementId=${STATEMENT}`);
    expect(draft()).toEqual([' 30,60 none']);
    fireEvent.click(within(ask).getByRole('button', { name: 'Ja, in den Entwurf übernehmen' }));
    expect(draft()).toEqual(['WEG_RECOVERABLE 20,40 wegAnnualStatement', 'WEG_NON_RECOVERABLE 10,20 wegAnnualStatement']);
    expect(window.location.href).toBe(url);
    click('Aufteilung speichern');
    await waitFor(() => expect(callsTo(calls, PUT)).toHaveLength(1));
    const sent = JSON.parse(callsTo(calls, PUT)[0]?.body ?? '{}') as { splits: unknown[] };
    expect(sent.splits).toEqual([
      { amount: EUR('20.40'), financialCategoryCode: 'WEG_RECOVERABLE', wegAnnualStatementId: STATEMENT, propertyReferenceId: PROPERTY },
      { amount: EUR('10.20'), financialCategoryCode: 'WEG_NON_RECOVERABLE', wegAnnualStatementId: STATEMENT, propertyReferenceId: PROPERTY },
    ]);
  });

  it('the settlement flags are named', async () => {
    const flags = [
      { code: 'AMOUNT_DIFFERS_FROM_PEAK', details: { difference: EUR('-0.60') } },
      { code: 'MIXED_DIFFERENCES', details: {} },
      { code: 'NO_MATCHING_DIFFERENCE', details: {} },
      { code: 'ALREADY_SPLIT', details: {} },
    ];
    area({ [DETAIL]: booking({ amount: EUR('30.00') }), ...UNIT_ROUTES(), [SETTLEMENT]: many(settlementProposal({ amount: EUR('30.00'), flags })) });
    await editor();
    await settle();
    click('Abrechnung ausgleichen');
    const hints = within(await screen.findByRole('group', { name: 'Abrechnungsausgleich übernehmen?' })).getByRole('list', { name: 'Hinweise zum Vorschlag' });
    expect(plain(hints.textContent)).toContain('Der Betrag weicht um -0,60 € von der Abrechnungsspitze ab.');
    expect(hints.textContent).toContain('in verschiedene Richtungen ab');
    expect(hints.textContent).toContain('vorgeschlagen ist alles als nicht umlagefähig.');
    expect(hints.textContent).toContain('Die Buchung ist schon aufgeteilt');
  });

  it.each([
    [
      envelope(409, 'CONFLICT', { reason: 'NOT_PROPOSABLE', status: 'CONFIRMED' }),
      'Nur eine unbestätigte Buchung bekommt einen Abrechnungsausgleich. Diese Buchung hat den Status „Bestätigt“.',
    ],
    [
      envelope(409, 'CONFLICT', { reason: 'STATEMENT_NOT_CURRENT', wegAnnualStatementId: STATEMENT, status: 'SUPERSEDED', supersededBy: STATEMENT_2 }),
      'Nur eine bestätigte, nicht ersetzte Abrechnung lässt sich ausgleichen.',
    ],
    [envelope(409, 'CONFLICT', { reason: 'NOTHING_TO_SETTLE', statementId: STATEMENT }), 'Diese Abrechnung hat keine Abrechnungsspitze.'],
    [
      envelope(422, 'SETTLEMENT_DIRECTION_MISMATCH', { expected: 'INFLOW' }),
      'Eine Nachzahlung ist eine Ausgabe, ein Guthaben eine Einnahme. Für diese Abrechnung erwartet: eine Einnahme (Guthaben).',
    ],
  ] as const)('a refusal has its text and leaves the draft unchanged (mutation 12, %#)', async (answer, text) => {
    area({ [DETAIL]: booking(), ...UNIT_ROUTES(), [SETTLEMENT]: [() => answer.clone()] });
    await typedDraft();
    await settle();
    click('Abrechnung ausgleichen');
    expect(await screen.findByText(text, { exact: false })).toBeTruthy();
    expect(draft()).toEqual(['RENT_BASE 350,00 none']);
  });
});

describe('never on a booking whose splits are frozen (ui-guide.md §6.10; mutation 8)', () => {
  it.each(['CONFIRMED', 'RECONCILED', 'CORRECTED', 'IGNORED'] as const)('%s: neither proposal is offered, even where the editor stays', (status) => {
    const loaded = { status: 'success', data: page([property()]) } as const;
    const references: References = { accounts: { status: 'success', data: page([]) }, properties: loaded, categories: { status: 'success', data: [] } };
    const source: WegUnitSource = {
      key: (id) => ['weg-unit', id],
      load: () => Promise.reject(new Error('not read')),
      hrefs: { area: '', statement: () => '', assessment: () => '', plans: () => '', transaction: () => '' },
    };
    const slot = { transaction: detail({ direction: 'OUTFLOW', status, transactionId: TX }), apply: () => undefined, disabled: false };
    render(
      <QueryClientProvider client={createQueryClient()}>
        <WegUnitsContext.Provider value={source}>
          <HausgeldProposal slot={slot} references={references} load={() => Promise.resolve(hausgeldProposal())} loadPlans={() => Promise.resolve([])} />
          <SettlementProposal slot={slot} references={references} load={() => Promise.resolve(settlementProposal())} />
        </WegUnitsContext.Provider>
      </QueryClientProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Hausgeld-Vorschlag' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Jahresabrechnung wählen' })).toBeNull();
  });
});
