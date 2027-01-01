// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json } from '../../api/fetch.test-support';
import {
  ACQUISITION,
  allocationSet,
  BANK,
  INACTIVE,
  KAI,
  LOAN,
  LOAN_OTHER,
  loan,
  NORA,
  organization,
  PROPERTY_2,
  terms,
  TERMS,
} from '../../financing/fixtures.test-support';
import { acquisitionPath, loanPath, newLoanPath } from '../../routing';
import { page, property, PROPERTY, REALM_A, REALM_B } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * The Finanzierung area of step F1 (Issue #409; ui-guide.md §6.8): the list with its filters and pages in the URL, one
 * Loan with the tabs Überblick, Konditionen and Zuordnung, every state of a read, and only the Realm of the page asked
 * and shown (§7.3). The forms are in financing-forms.test.tsx. Synthetic data only.
 */

const NBSP = ' ';
const LIST = `/cockpit/r/${REALM_A}/finanzierung`;
const LOANS = 'GET /api/v1/loans';
const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const TERMS_GET = `GET /api/v1/loans/${LOAN}/terms`;
const SETS_GET = `GET /api/v1/loans/${LOAN}/allocations`;
const urlOf = (calls: ReturnType<typeof financingArea>['calls'], route: string) => callsOf(calls, route).map((call) => call.url);

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the Loan list (api-design.md §41.1)', () => {
  it('reads the first page and names the lender; amount, dates and status as the server sent them; a row opens the Loan', async () => {
    const { calls } = financingArea({ [LOANS]: [() => json(200, page([loan(), loan({ loanId: LOAN_OTHER, status: 'VOID', disbursementDate: null })]))] }, LIST);
    const table = await screen.findByRole('table', { name: 'Darlehen, Seite 1 von 1' });
    expect(urlOf(calls, LOANS)).toEqual(['/api/v1/loans?page=1&pageSize=50']);
    const rows = within(table).getAllByRole('row').slice(1);
    await waitFor(() => expect(rows[0]?.textContent).toContain('Testbank Nord eG'));
    expect(rows[0]?.textContent).toContain(`250.000,00${NBSP}€`);
    expect(rows[0]?.textContent).toContain('15.01.2026');
    expect(rows[0]?.textContent).toContain('01.02.2026');
    expect(rows[0]?.textContent).toContain('Aktiv');
    // No disbursement date is an optional field left empty (Entscheidung des Projektinhabers, 2026-12-06).
    expect(rows[1]?.textContent).toContain('Keine Angabe');
    expect(rows[1]?.textContent).toContain('Ungültig');
    expect(screen.getByText('Seite 1 von 1 · 2 Darlehen')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Darlehen anlegen' }).getAttribute('href')).toBe(newLoanPath(REALM_A));
    // The lender's name is a link to the Loan as well (Entscheidung des Projektinhabers, 2026-12-06).
    expect(
      within(rows[0] as HTMLElement)
        .getByRole('link', { name: 'Testbank Nord eG' })
        .getAttribute('href'),
    ).toBe(loanPath(REALM_A, LOAN));
    expect(
      within(rows[1] as HTMLElement)
        .getByRole('link', { name: 'Testbank Nord eG' })
        .getAttribute('href'),
    ).toBe(loanPath(REALM_A, LOAN_OTHER));
    fireEvent.click(within(rows[0] as HTMLElement).getByRole('link', { name: 'Darlehen vom 15.01.2026 bei Testbank Nord eG öffnen' }));
    expect(window.location.pathname).toBe(loanPath(REALM_A, LOAN));
  });

  it('the filters go into the URL and the request; a new filter starts on page 1', async () => {
    const { calls } = financingArea({ [LOANS]: [() => json(200, page([loan()], { page: 2, total: 60 })), () => json(200, page([loan()]))] }, `${LIST}?page=2`);
    await screen.findByRole('table');
    expect(screen.getByText('Seite 2 von 2 · 60 Darlehen')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('option', { name: 'Testbank Nord eG' })).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ACTIVE' } });
    fireEvent.change(screen.getByLabelText('Kreditgeber oder Darlehensnehmer'), { target: { value: BANK } });
    fireEvent.change(screen.getByLabelText('Erwerb'), { target: { value: ACQUISITION } });
    fireEvent.click(screen.getByRole('button', { name: 'Filter anwenden' }));
    await waitFor(() => expect(urlOf(calls, LOANS)).toHaveLength(2));
    expect(window.location.search).toBe(`?status=ACTIVE&partyId=${BANK}&acquisitionId=${ACQUISITION}`);
    expect(urlOf(calls, LOANS)[1]).toBe(`/api/v1/loans?status=ACTIVE&partyId=${BANK}&acquisitionId=${ACQUISITION}&page=1&pageSize=50`);
  });

  it('a value of the URL the bar cannot name stays selected as it is; an unknown parameter is never sent', async () => {
    const { calls } = financingArea({ [LOANS]: [() => json(200, page([]))] }, `${LIST}?partyId=${LOAN_OTHER}&q=Bank`);
    const filtered = (await screen.findByText('Kein Darlehen passt zu diesen Filtern.')).parentElement as HTMLElement;
    // An empty filter result is no create prompt (ui-guide.md §7.4, §7.5).
    expect(within(filtered).queryByRole('link', { name: 'Darlehen anlegen' })).toBeNull();
    expect(screen.queryByText('Noch kein Darlehen.')).toBeNull();
    expect(urlOf(calls, LOANS)).toEqual([`/api/v1/loans?partyId=${LOAN_OTHER}&page=1&pageSize=50`]);
    expect(screen.getByLabelText<HTMLSelectElement>('Kreditgeber oder Darlehensnehmer').value).toBe(LOAN_OTHER);
    expect(screen.getByRole('option', { name: `Unbekannt (${LOAN_OTHER})` })).toBeTruthy();
  });

  it('every state has its own text: empty Realm, a page beyond the last, a refused filter with its field error', async () => {
    financingArea({ [LOANS]: [() => json(200, page([]))] }, LIST);
    // ui-guide.md §7.5 (VC-X-168): the empty list names what is missing and offers the create.
    const empty = (await screen.findByText('Noch kein Darlehen.')).parentElement as HTMLElement;
    expect(within(empty).getByRole('link', { name: 'Darlehen anlegen' }).getAttribute('href')).toBe(newLoanPath(REALM_A));
    cleanup();
    financingArea({ [LOANS]: [() => json(200, page([], { page: 3, total: 2 }))] }, `${LIST}?page=3`);
    expect(await screen.findByText('Seite 3 gibt es nicht; die Liste hat 1 Seite.')).toBeTruthy();
    cleanup();
    financingArea({ [LOANS]: [() => envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'status', code: 'INVALID_FORMAT' }] })] }, `${LIST}?status=OPEN`);
    expect(await screen.findByText('Eingaben prüfen')).toBeTruthy();
    expect(screen.getByLabelText('Status').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Vom Server abgelehnt: ungültig oder nicht vorgesehen.')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Filter zurücksetzen' }).length).toBeGreaterThan(0);
  });

  it('Realm isolation: a Loan or a Party of another Realm refuses the page, nothing of it is shown', async () => {
    financingArea(
      {
        [LOANS]: [() => json(200, page([loan(), loan({ loanId: LOAN_OTHER, mreRealmId: REALM_B, contractNumber: 'FREMD' })]))],
        'GET /api/v1/parties': [() => json(200, page([organization({ mreRealmId: REALM_B })]))],
      },
      LIST,
    );
    expect(await screen.findByText('Antwort eines anderen Bestands')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Testbank Nord eG')).toBeNull();
  });
});

describe('one Loan: Überblick (ui-guide.md §6.8)', () => {
  it('the lender names the page; every field, an optional null as „Keine Angabe“; the version with its ETag in „Technische Angaben“', async () => {
    financingArea(
      { [LOAN_GET]: [() => json(200, loan({ borrowerPartyIds: [NORA, KAI], acquisitionId: ACQUISITION }), { etag: '"1"' })] },
      loanPath(REALM_A, LOAN),
    );
    const card = await screen.findByRole('region', { name: 'Angaben zum Darlehen' });
    await waitFor(() => expect(card.textContent).toContain('Testbank Nord eG'));
    expect(within(card).getByRole('list', { name: 'Darlehensnehmer' }).textContent).toBe('Nora NehmerKai Kreditnehmer');
    expect(card.textContent).toContain(`250.000,00${NBSP}€`);
    expect(card.textContent).toContain('Erwerb vom 20.11.2025');
    // VC-X-128 rule 14: the financed Acquisition links its „Überblick“ in „Erwerbe“.
    expect(within(card).getByRole('link', { name: 'Erwerb öffnen' }).getAttribute('href')).toBe(acquisitionPath(REALM_A, ACQUISITION));
    expect(card.textContent).toContain('Darlehensvertrag vom 15.01.2026 (synthetisch)');
    expect(card.textContent).toContain('TB-2026-001');
    // maturityDate and notes are null: optional fields, „Keine Angabe“ (Entscheidung des Projektinhabers, 2026-12-06).
    expect(within(card).getAllByText('Keine Angabe')).toHaveLength(2);
    expect(within(card).queryByText('Nicht verfügbar')).toBeNull();
    expect(card.textContent).toContain('Technische Angaben');
    expect(card.textContent).toContain('1 (ETag "1")');
    expect(card.textContent).toContain(LOAN);
    const tabs = screen.getByRole('navigation', { name: 'Teile des Darlehens' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Überblick', 'Konditionen', 'Plan', 'Zahlungen', 'Zuordnung', 'Bankbestätigungen']);
    expect(within(tabs).getByRole('link', { name: 'Überblick' }).getAttribute('aria-current')).toBe('page');
    expect(within(tabs).getByRole('link', { name: 'Bankbestätigungen' }).getAttribute('href')).toBe(loanPath(REALM_A, LOAN, 'bankbestaetigungen'));
  });

  it('a void and a closed Loan say so; a Party not in the list keeps its id', async () => {
    financingArea(
      {
        [LOAN_GET]: [
          () =>
            json(
              200,
              loan({
                status: 'VOID',
                voidedAt: '2026-03-01T10:00:00.000Z',
                voidReason: 'Doppelt erfasst',
                lenderPartyId: INACTIVE,
                borrowerPartyIds: [LOAN_OTHER],
              }),
            ),
        ],
      },
      loanPath(REALM_A, LOAN),
    );
    const card = await screen.findByRole('region', { name: 'Angaben zum Darlehen' });
    expect(card.textContent).toContain('Ungültig');
    expect(card.textContent).toContain('Doppelt erfasst');
    await waitFor(() => expect(card.textContent).toContain('Ina Inaktiv'));
    expect(card.textContent).toContain(`Name nicht verfügbar ${LOAN_OTHER}`);
  });

  it('404 is „not found or not accessible“ with the way back to the list; an answer for another Loan or Realm is not shown', async () => {
    financingArea({ [LOAN_GET]: [() => envelope(404, 'NOT_FOUND', { loanId: LOAN })] }, loanPath(REALM_A, LOAN));
    expect(await screen.findByText('Nicht gefunden')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Zur Darlehensliste' }).getAttribute('href')).toBe(LIST);
    cleanup();
    financingArea({ [LOAN_GET]: [() => json(200, loan({ mreRealmId: REALM_B }))] }, loanPath(REALM_A, LOAN));
    expect(await screen.findByText('Antwort eines anderen Bestands')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Angaben zum Darlehen' })).toBeNull();
    cleanup();
    financingArea({ [LOAN_GET]: [() => json(200, loan({ loanId: LOAN_OTHER }))] }, loanPath(REALM_A, LOAN));
    expect(await screen.findByText('Unerwartete Antwort')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Angaben zum Darlehen' })).toBeNull();
  });
});

describe('one Loan: Konditionen (api-design.md §41.2)', () => {
  it('the tab is its own URL; the periods as listed, a void one marked; rate, interval and money as strings', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [TERMS_GET]: [
          () =>
            json(200, {
              items: [
                terms({ validUntil: '2031-01-31' }),
                terms({ termsId: LOAN_OTHER, status: 'VOID', validFrom: '2031-02-01', voidReason: 'Tippfehler', voidedAt: '2026-04-01T08:00:00.000Z' }),
                terms({
                  termsId: PROPERTY_2,
                  validFrom: '2031-02-01',
                  repaymentModel: 'INTEREST_ONLY',
                  scheduledPayment: null,
                  paymentIntervalMonths: 3,
                  interestRate: '0.000',
                }),
              ],
            }),
        ],
      },
      loanPath(REALM_A, LOAN),
    );
    await screen.findByRole('region', { name: 'Angaben zum Darlehen' });
    fireEvent.click(screen.getByRole('link', { name: 'Konditionen' }));
    expect(window.location.pathname).toBe(loanPath(REALM_A, LOAN, 'konditionen'));
    const periods = await screen.findByRole('list', { name: 'Perioden' });
    expect(urlOf(calls, TERMS_GET)).toEqual([`/api/v1/loans/${LOAN}/terms`]);
    const [first, voided, third] = within(periods).getAllByRole('listitem');
    expect(first?.textContent).toContain('01.02.2026 bis 31.01.2031');
    expect(first?.textContent).toContain(`3,450${NBSP}% p. a.`);
    expect(first?.textContent).toContain(`1.135,42${NBSP}€`);
    expect(first?.textContent).toContain('monatlich');
    expect(first?.textContent).toContain('Ein Planwert; der Zins danach ist noch nicht bekannt.');
    expect(first?.textContent).toContain(TERMS);
    expect(voided?.textContent).toContain('Ungültig');
    expect(voided?.textContent).toContain('Tippfehler');
    expect(third?.textContent).toContain('bis offen');
    expect(third?.textContent).toContain('Keine feste Rate');
    expect(third?.textContent).toContain('vierteljährlich');
    expect(third?.textContent).toContain(`0,000${NBSP}%`);
    expect(screen.getByRole('heading', { name: 'Neue Periode anhängen' })).toBeTruthy();
  });

  it('no periods yet, a refused read with a retry, and a void Loan without the form', async () => {
    financingArea(
      { [LOAN_GET]: [() => json(200, loan({ status: 'VOID' }))], [TERMS_GET]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR'), () => json(200, { items: [] })] },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Erneut laden' }));
    expect(await screen.findByText('Noch keine Konditionen erfasst. Ohne Periode hat das Darlehen keinen Plan.')).toBeTruthy();
    expect(screen.getByText('Das Darlehen ist „Ungültig“ und nimmt keine neuen Konditionen an.')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Periode anhängen' })).toBeNull();
  });

  it('a period of another Loan refuses the whole list', async () => {
    financingArea(
      { [LOAN_GET]: [() => json(200, loan())], [TERMS_GET]: [() => json(200, { items: [terms(), terms({ loanId: LOAN_OTHER })] })] },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    expect(await screen.findByText('Unerwartete Antwort')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Perioden' })).toBeNull();
    expect(screen.queryByRole('form', { name: 'Periode anhängen' })).toBeNull();
  });
});

describe('one Loan: Zuordnung (api-design.md §41.3, §58V)', () => {
  const PROPERTIES = 'GET /api/v1/property-references';

  it('the sets with the names of the linked objects, each share as the server sent it, the part outside letting and its evidence', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [
          () =>
            json(200, {
              items: [
                allocationSet({
                  allocations: [
                    { propertyReferenceId: PROPERTY, share: '1/2', acquisitionId: null },
                    { propertyReferenceId: PROPERTY_2, share: '3/10', acquisitionId: null },
                  ],
                  outsideLetting: { share: '1/5' },
                  useEvidence: ['Auszahlungsbeleg (synthetisch)'],
                }),
              ],
            }),
        ],
        [PROPERTIES]: [
          () => json(200, page([property(), property({ propertyReferenceId: PROPERTY_2, displayName: null, mrePropertyId: '64b7f0c2a1b2c3d4e5f60799' })])),
        ],
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    const sets = await screen.findByRole('list', { name: 'Zuordnungen' });
    await waitFor(() => expect(within(sets).getByRole('list', { name: 'Anteile je Objekt' }).textContent).toContain('Testhaus Wohnung 1'));
    const shares = within(sets).getByRole('list', { name: 'Anteile je Objekt' });
    expect(
      within(shares)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Testhaus Wohnung 11/2', 'Objekt 64b7f0c2a1b2c3d4e5f607993/10']);
    expect(sets.textContent).toContain('Anteile von Hand');
    expect(sets.textContent).toContain('1/5');
    expect(sets.textContent).toContain('Auszahlungsbeleg (synthetisch)');
    expect(urlOf(calls, SETS_GET)).toEqual([`/api/v1/loans/${LOAN}/allocations`]);
    expect(urlOf(calls, PROPERTIES)).toEqual(['/api/v1/property-references?page=1&pageSize=200']);
    expect(screen.getByRole('form', { name: 'Zuordnung anhängen' })).toBeTruthy();
  });

  it('unallocated, no linked object, and a set of another Loan', async () => {
    financingArea(
      { [LOAN_GET]: [() => json(200, loan())], [SETS_GET]: [() => json(200, { items: [] })], [PROPERTIES]: [() => json(200, page([]))] },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    expect(await screen.findByText('Noch nicht zugeordnet. Ohne Zuordnung gibt es keine Beträge je Objekt.')).toBeTruthy();
    expect(await screen.findByText(/noch kein Objekt verknüpft/)).toBeTruthy();
    cleanup();
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet({ loanId: LOAN_OTHER })] })],
        [PROPERTIES]: [() => json(200, page([property()]))],
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    expect(await screen.findByText('Unerwartete Antwort')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Zuordnungen' })).toBeNull();
  });

  it('Realm isolation: an object of another Realm refuses the object list; the shares keep their ids', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet()] })],
        [PROPERTIES]: [() => json(200, page([property({ mreRealmId: REALM_B })]))],
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    const sets = await screen.findByRole('list', { name: 'Zuordnungen' });
    await settle();
    expect(sets.textContent).toContain(`Name nicht verfügbar ${PROPERTY}`);
    expect(sets.textContent).not.toContain('Testhaus Wohnung 1');
    expect(await screen.findByText('Antwort eines anderen Bestands')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Zuordnung anhängen' })).toBeNull();
  });

  it('a set without a share outside the letting says so (Issue #420 point 6: null is a statement there, not a missing entry)', async () => {
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [SETS_GET]: [() => json(200, { items: [allocationSet()] })] }, loanPath(REALM_A, LOAN, 'zuordnung'));
    const sets = await screen.findByRole('list', { name: 'Zuordnungen' });
    expect(sets.textContent).toContain('Außerhalb der VermietungKein Anteil außerhalb der Vermietung');
    expect(sets.textContent).not.toContain('Außerhalb der VermietungKeine Angabe');
  });
});
