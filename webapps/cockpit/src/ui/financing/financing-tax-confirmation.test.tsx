// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { ACQUISITION, allocationSet, CONFIRMATION, KAI, LOAN, loan, PROPERTY_2, SET, taxConfirmation } from '../../financing/fixtures.test-support';
import { loanPath } from '../../routing';
import { page, property, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * Step F4, code PR 2 in the area (Issue #409; api-design.md §41 amendment of 2026-12-23, rule 6, edge case 6, "Tests the
 * implementation needs" 1, 2 and 7): the tax confirmation only on a multi-entry `PURCHASE_PRICE` set; recording with an
 * `Idempotency-Key` per intent (reused on „Erneut senden“) and nothing before „Ja“; withdrawing with `If-Match`; no text
 * says „schriftlich“. Synthetic data only.
 */

const SETS_GET = `GET /api/v1/loans/${LOAN}/allocations`;
const OTHER_SET = '38b65941-67cd-48ef-ba10-a2b3c4d5e6f7';
const SINGLE_SET = '49c76a52-78de-490a-8b21-b3c4d5e6f708';
const confirmations = (setId: string) => `GET /api/v1/loans/${LOAN}/allocations/${setId}/tax-confirmations`;
const CONFIRM = `POST /api/v1/loans/${LOAN}/allocations/${SET}/tax-confirmations`;
const WITHDRAW = `${CONFIRM}/${CONFIRMATION}/withdraw`;

const byPrice = (overrides: Parameters<typeof allocationSet>[0] = {}) =>
  allocationSet({
    basis: 'PURCHASE_PRICE',
    allocations: [
      { propertyReferenceId: PROPERTY, share: '3/5', acquisitionId: ACQUISITION },
      { propertyReferenceId: PROPERTY_2, share: '2/5', acquisitionId: null },
    ],
    ...overrides,
  });

/** The answers in order, the last one again for every later read (each command reads the Loan's views again). */
const seq = (...answers: (() => Response)[]) => [...answers, ...Array.from({ length: 8 }, () => answers[answers.length - 1] as () => Response)];

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function allocations(routes: Record<string, (() => Response)[]>, theLoan = loan()) {
  const area = financingArea(
    {
      [`GET /api/v1/loans/${LOAN}`]: seq(() => json(200, theLoan, { etag: '"7"' })),
      'GET /api/v1/property-references': seq(() => json(200, page([property()]))),
      ...routes,
    },
    loanPath(REALM_A, LOAN, 'zuordnung'),
  );
  await screen.findByRole('list', { name: 'Zuordnungen' });
  await settle();
  await settle();
  return area;
}

const region = () => screen.getByRole('region', { name: 'Steuerliche Bestätigung' });

describe('which sets show it (rule 6, mutation 5)', () => {
  it('only the multi-entry PURCHASE_PRICE set reads and shows its confirmations; a MANUAL set and a single entry show nothing', async () => {
    const manual = allocationSet({ allocationSetId: OTHER_SET, validFrom: '2026-01-01', status: 'VOID' });
    const single = byPrice({
      allocationSetId: SINGLE_SET,
      validFrom: '2026-01-15',
      status: 'VOID',
      allocations: [{ propertyReferenceId: PROPERTY, share: '1/1', acquisitionId: ACQUISITION }],
    });
    const { calls } = await allocations({
      [SETS_GET]: seq(() => json(200, { items: [manual, single, byPrice()] })),
      [confirmations(SET)]: seq(() => json(200, { items: [] })),
    });
    expect(screen.getAllByRole('region', { name: 'Steuerliche Bestätigung' })).toHaveLength(1);
    expect(within(screen.getByRole('listitem', { name: 'Ab 01.02.2026' })).getByRole('region', { name: 'Steuerliche Bestätigung' })).toBeTruthy();
    expect(calls.filter((call) => call.url.includes('tax-confirmations')).map((call) => new URL(call.url, 'https://x').pathname)).toEqual([
      `/api/v1/loans/${LOAN}/allocations/${SET}/tax-confirmations`,
    ]);
    expect(within(region()).getByText('Noch nicht steuerlich bestätigt.')).toBeTruthy();
  });
});

describe('reading (rule 6)', () => {
  it('the ACTIVE one with its day, reason and named advisor; withdrawn ones under „Frühere Bestätigungen“; never „schriftlich“', async () => {
    const earlier = taxConfirmation({
      confirmationId: OTHER_SET,
      status: 'WITHDRAWN',
      reason: 'Erste Prüfung',
      confirmedAt: '2026-02-20T08:00:00.000Z',
      withdrawnAt: '2026-03-01T23:30:00.000Z',
      withdrawReason: 'Schlüssel geändert',
    });
    await allocations({
      [SETS_GET]: seq(() => json(200, { items: [byPrice()] })),
      [confirmations(SET)]: seq(() => json(200, { items: [taxConfirmation({ advisorPartyId: KAI }), earlier] })),
    });
    expect(within(region()).getByText('Steuerlich bestätigt am 10.03.2026: Schlüssel nach Kaufpreisen geprüft')).toBeTruthy();
    expect(within(region()).getByText('Steuerberater: Kai Kreditnehmer')).toBeTruthy();
    // 23:30 UTC on 01.03. is already 02.03. in Berlin.
    expect(within(screen.getByRole('list', { name: 'Frühere Bestätigungen' })).getByRole('listitem').textContent).toBe(
      'Bestätigt am 20.02.2026: Erste Prüfung; zurückgezogen am 02.03.2026: Schlüssel geändert',
    );
    // One ACTIVE: nothing more to confirm.
    expect(within(region()).queryByRole('button', { name: 'Steuerlich bestätigen' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/schriftlich/i);
    expect(document.body.textContent).not.toContain('vom Steuerberater bestätigt');
  });

  it('without an advisor no „Steuerberater“ is named', async () => {
    await allocations({
      [SETS_GET]: seq(() => json(200, { items: [byPrice()] })),
      [confirmations(SET)]: seq(() => json(200, { items: [taxConfirmation()] })),
    });
    expect(region().textContent).not.toContain('Steuerberater');
  });
});

describe('„Steuerlich bestätigen“ (rule 6, tests 1 and 7)', () => {
  it('the hint, the reason required, nothing before „Ja“; then the key without If-Match, reused on „Erneut senden“', async () => {
    const { calls } = await allocations({
      [SETS_GET]: seq(() => json(200, { items: [byPrice()] })),
      [confirmations(SET)]: seq(
        () => json(200, { items: [] }),
        () => json(200, { items: [] }),
        () => json(200, { items: [taxConfirmation({ advisorPartyId: KAI })] }),
      ),
      [CONFIRM]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => json(201, taxConfirmation({ advisorPartyId: KAI }))],
    });
    click('Steuerlich bestätigen');
    expect(
      screen.getByText(
        'Ihre eigene Angabe: Der Kaufpreisschlüssel dieses Satzes gibt die Nutzung und die steuerliche Zuordnung der Zinsen wieder. DE prüft das nicht.',
      ),
    ).toBeTruthy();
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    type('Grund', 'x'.repeat(501));
    click('Weiter');
    expect(screen.getByText('Höchstens 500 Zeichen.')).toBeTruthy();
    type('Grund', ' Schlüssel nach Kaufpreisen geprüft ');
    type('Steuerberater (optional)', KAI);
    click('Weiter');
    const question = screen.getByRole('dialog', { name: 'Zuordnung ab 01.02.2026 steuerlich bestätigen?' });
    expect(question.textContent).toContain('Grund: „Schlüssel nach Kaufpreisen geprüft“');
    expect(question.textContent).toContain('Steuerberater: Kai Kreditnehmer');
    expect(writes(calls)).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Ja, steuerlich bestätigen' }));
    await settle();
    click('Erneut senden');
    await settle();
    await settle();
    const body = { reason: 'Schlüssel nach Kaufpreisen geprüft', advisorPartyId: KAI };
    expect(sent(calls, CONFIRM)).toEqual([
      { ifMatch: null, key: 'key-1', body },
      { ifMatch: null, key: 'key-1', body },
    ]);
    expect(within(region()).getByText('Steuerlich bestätigt am 10.03.2026: Schlüssel nach Kaufpreisen geprüft')).toBeTruthy();
  });

  it('an ACTIVE one already there (200): „Bereits so erfasst.“ stays next to the re-read ACTIVE confirmation', async () => {
    await allocations({
      [SETS_GET]: seq(() => json(200, { items: [byPrice()] })),
      [confirmations(SET)]: seq(
        () => json(200, { items: [] }),
        () => json(200, { items: [taxConfirmation()] }),
      ),
      [CONFIRM]: [() => json(200, taxConfirmation())],
    });
    click('Steuerlich bestätigen');
    type('Grund', 'Geprüft');
    click('Weiter');
    click('Ja, steuerlich bestätigen');
    await settle();
    await settle();
    expect(within(region()).getByText(/^Steuerlich bestätigt am /)).toBeTruthy();
    expect(within(region()).queryByRole('button', { name: 'Steuerlich bestätigen' })).toBeNull();
    expect(within(region()).getByText('Bereits so erfasst.')).toBeTruthy();
  });

  it('NOTHING_TO_CONFIRM explains its cause', async () => {
    await allocations({
      [SETS_GET]: seq(() => json(200, { items: [byPrice()] })),
      [confirmations(SET)]: seq(() => json(200, { items: [] })),
      [CONFIRM]: [() => envelope(409, 'CONFLICT', { reason: 'NOTHING_TO_CONFIRM', allocationSetId: SET, cause: 'SET_VOID' })],
    });
    click('Steuerlich bestätigen');
    type('Grund', 'Geprüft');
    click('Weiter');
    click('Ja, steuerlich bestätigen');
    await settle();
    expect(screen.getByText('Nicht bestätigt. Die Zuordnung ist inzwischen ungültig gesetzt und braucht keine steuerliche Bestätigung mehr.')).toBeTruthy();
  });

  it('not offered on a voided set or a voided Loan; the confirmation of a voided set stays withdrawable (edge case 6)', async () => {
    await allocations({
      [SETS_GET]: seq(() => json(200, { items: [byPrice({ status: 'VOID', voidedAt: '2026-04-01T08:00:00.000Z', voidReason: 'Falsch' })] })),
      [confirmations(SET)]: seq(() => json(200, { items: [] })),
    });
    expect(within(region()).queryByRole('button', { name: 'Steuerlich bestätigen' })).toBeNull();
    cleanup();
    await allocations(
      {
        [SETS_GET]: seq(() => json(200, { items: [byPrice()] })),
        [confirmations(SET)]: seq(() => json(200, { items: [] })),
      },
      loan({ status: 'VOID' }),
    );
    expect(within(region()).queryByRole('button', { name: 'Steuerlich bestätigen' })).toBeNull();
    cleanup();
    await allocations({
      [SETS_GET]: seq(() => json(200, { items: [byPrice({ status: 'VOID' })] })),
      [confirmations(SET)]: seq(() => json(200, { items: [taxConfirmation()] })),
    });
    expect(within(region()).getByRole('button', { name: 'Bestätigung zurückziehen' })).toBeTruthy();
  });
});

describe('„Bestätigung zurückziehen“ (rule 6, tests 1 and 2)', () => {
  it('the reason with the version as If-Match, after „Ja“; a 412 keeps the reason and sends nothing again', async () => {
    const { calls } = await allocations({
      [SETS_GET]: seq(() => json(200, { items: [byPrice()] })),
      [confirmations(SET)]: seq(
        () => json(200, { items: [taxConfirmation({ version: 4 })] }),
        () =>
          json(200, { items: [taxConfirmation({ status: 'WITHDRAWN', version: 5, withdrawnAt: '2026-04-01T08:00:00.000Z', withdrawReason: 'Neu geprüft' })] }),
      ),
      [WITHDRAW]: [() => envelope(412, 'VERSION_CONFLICT'), () => json(200, taxConfirmation({ status: 'WITHDRAWN', version: 5 }))],
    });
    click('Bestätigung zurückziehen');
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    type('Grund', 'Neu geprüft');
    click('Weiter');
    expect(writes(calls)).toEqual([]);
    click('Ja, Bestätigung zurückziehen');
    await settle();
    expect(screen.getByText('Das wurde seit dem Laden geändert. Es wurde nichts gesendet.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Grund').value).toBe('Neu geprüft');
    expect(callsOf(calls, WITHDRAW)).toHaveLength(1);
    click('Weiter');
    click('Ja, Bestätigung zurückziehen');
    await settle();
    await settle();
    expect(sent(calls, WITHDRAW)).toEqual([
      { ifMatch: '"4"', key: null, body: { reason: 'Neu geprüft' } },
      { ifMatch: '"4"', key: null, body: { reason: 'Neu geprüft' } },
    ]);
    expect(within(screen.getByRole('list', { name: 'Frühere Bestätigungen' })).getByRole('listitem').textContent).toContain('Neu geprüft');
    expect(within(region()).getByRole('button', { name: 'Steuerlich bestätigen' })).toBeTruthy();
  });
});
