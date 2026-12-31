// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { json } from '../../api/fetch.test-support';
import { BOOKED_TX, LOAN, loan, schedule, scheduleEntry, terms } from '../../financing/fixtures.test-support';
import { loanPath } from '../../routing';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * The owner's five points from reviewing the F2 views (Entscheidung des Projektinhabers, 2026-12-06; Issue #409, F3 PR):
 * the booked-split flag once only, „Keine Angabe“ for optional fields, one year choice on „Plan“ and „Zahlungen“, the
 * lender's name as a link (financing-area.test.tsx) and entries named „Nr. 1 · …“ (financing-figures.test.tsx).
 * Synthetic data only.
 */

const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const SCHEDULE = `GET /api/v1/loans/${LOAN}/schedule`;
const TERMS = `GET /api/v1/loans/${LOAN}/terms`;
const eur = (amount: string) => ({ amount, currency: 'EUR' });

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the booked-split flag once only (point 1)', () => {
  const flag = {
    code: 'BOOKED_SPLIT_DIFFERS_FROM_PLAN' as const,
    details: {
      transactionId: BOOKED_TX,
      booked: { interest: eur('6.00'), principal: eur('294.00') },
      planned: { interest: eur('5.00'), principal: eur('295.00') },
    },
  };
  const plan = schedule({
    items: [scheduleEntry(), scheduleEntry({ number: 10, paymentDate: '2028-01-31', flags: [flag] })],
    rebasedOn: { kind: 'INSTALMENT', bookingDate: '2028-01-31', entryNumber: 10, actualBalance: eur('100.00'), transactionId: BOOKED_TX, flags: [flag] },
  });

  it('above, a sentence with a link to the entry in its year; the link lands on the entry, which carries the flag in full', async () => {
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, plan)] }, `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027`);
    const summary = await screen.findByLabelText('Zusammenfassung des Plans');
    const link = within(summary).getByRole('link', { name: 'Eintrag 10' });
    expect(link.getAttribute('href')).toBe(`${loanPath(REALM_A, LOAN, 'plan')}?jahr=2028#eintrag-10`);
    expect(screen.queryByRole('list', { name: 'Hinweise zu Zahlung 10' })).toBeNull();
    fireEvent.click(link);
    await settle();
    expect(window.location.search).toBe('?jahr=2028');
    const row = document.getElementById('eintrag-10');
    expect(row?.textContent).toContain('Nr. 10 · 31.01.2028');
    expect(document.activeElement).toBe(row);
    expect(within(screen.getByRole('list', { name: 'Hinweise zu Zahlung 10' })).getByRole('listitem').textContent).toContain('gebucht Zinsen');
    expect(summary.textContent).not.toContain('gebucht Zinsen');
  });

  it('a rebasing flag that no entry carries, and an unknown one, stay in full above (§7.4: never dropped)', async () => {
    const unknown = { code: 'NEW_FLAG', details: {} } as unknown as typeof flag;
    const loose = schedule({ items: [scheduleEntry()], rebasedOn: { ...plan.rebasedOn!, flags: [flag, unknown] } });
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, loose)] }, `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027`);
    const list = await screen.findByRole('list', { name: 'Hinweise zur letzten Ausrichtung' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent?.slice(0, 30)),
    ).toEqual(['Hinweis: Die gebuchte Aufteilu', 'Hinweis (unbekannt): Hinweis d']);
    expect(screen.queryByRole('link', { name: /^Eintrag/ })).toBeNull();
  });
});

describe('„Keine Angabe“ for optional fields, „Nicht verfügbar“ only where a value should be there (point 2)', () => {
  it('a period without its optional values says „Keine Angabe“; a void one without its reason „Nicht verfügbar“', async () => {
    const period = terms({ principalAtStart: null, fixedRateUntil: null, specialRepaymentLimit: null, initialRepaymentRate: null, notes: null });
    const voided = terms({ termsId: 'f0000000-0000-4000-8000-000000000001', status: 'VOID', voidedAt: '2026-03-01T09:00:00.000Z', voidReason: null });
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [TERMS]: [() => json(200, { items: [period, voided] })] }, loanPath(REALM_A, LOAN, 'konditionen'));
    const [first, second] = await screen.findAllByRole('listitem', { name: /^Ab / });
    const text = first?.textContent ?? '';
    for (const label of ['Restschuld zu Beginn', 'Zinsbindung bis', 'Anfängliche Tilgung', 'Sondertilgung je Kalenderjahr', 'Notizen']) {
      expect(text).toContain(`${label}Keine Angabe`);
    }
    expect(text).not.toContain('Nicht verfügbar');
    expect(second?.textContent).toContain('Grund: Nicht verfügbar');
  });

  it('a plan whose last period names no fixed-rate end: „Keine Angabe“ with the reason', async () => {
    const plan = schedule({ summary: { ...schedule().summary, fixedRateEnd: null } });
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, plan)] }, `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027`);
    const summary = await screen.findByLabelText('Zusammenfassung des Plans');
    expect(summary.textContent).toContain('Restschuld nach ZinsbindungKeine Angabe (die letzte Periode nennt keine Zinsbindung)');
  });
});

describe('one year choice on „Plan“ and „Zahlungen“ (point 3)', () => {
  it('„Plan“ has the field „Jahr“ too: a typed year goes into the URL, the plan is not read again', async () => {
    const { calls } = financingArea(
      { [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, schedule())] },
      `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027`,
    );
    const field = await screen.findByLabelText<HTMLInputElement>('Jahr');
    expect(field.value).toBe('2027');
    fireEvent.change(field, { target: { value: '2030' } });
    fireEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
    await screen.findByText(/^Im Jahr 2030 ist keine Zahlung geplant/);
    expect(window.location.search).toBe('?jahr=2030');
    expect(callsOf(calls, SCHEDULE)).toHaveLength(1);
    expect(
      within(screen.getByRole('navigation', { name: 'Jahre des Plans' }))
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Vorjahr', 'Folgejahr']);
  });
});
