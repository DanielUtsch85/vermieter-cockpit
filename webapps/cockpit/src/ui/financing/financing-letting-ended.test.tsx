// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json } from '../../api/fetch.test-support';
import { allocationSet, LETTING_END, lettingEndedProposal, LOAN, loan, PROPERTY_2, review, SET_FROM_END } from '../../financing/fixtures.test-support';
import { navigate } from '../../navigation';
import { loanPath } from '../../routing';
import { page, property, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * The cockpit for a Loan after the end of letting (VC-X-121; api-design.md financing amendment of 2026-12-23, rules 1–4,
 * "Tests the implementation needs" 1–5): the review on the Überblick, the proposal panel, the prefill of the set, a set
 * wholly outside letting with self-use, and the set view. Synthetic data only.
 */

const NBSP = '\u00a0';
const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const PROPOSAL = `GET /api/v1/loans/${LOAN}/reviews/letting-ended`;
const SETS_GET = `GET /api/v1/loans/${LOAN}/allocations`;
const SETS_POST = `POST /api/v1/loans/${LOAN}/allocations`;
const TEXT = 'Vermietung des finanzierten Objekts beendet; Satz ab dem Vermietungsende prüfen (Erlösverwendung, Ablösbarkeit).';
const ALONE = allocationSet({ allocations: [{ propertyReferenceId: PROPERTY, share: '1/1', acquisitionId: null }] });
const EVIDENCE = 'Notarvertrag Verkauf (synthetisch)';
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const sent = (calls: ReturnType<typeof financingArea>['calls'], route: string) =>
  callsOf(calls, route).map((call) => ({ body: JSON.parse(call.body ?? 'null') as unknown, key: call.headers.get('idempotency-key') }));
const writes = (calls: ReturnType<typeof financingArea>['calls']) => calls.filter((call) => call.method !== 'GET');
const linked = () => json(200, page([property(), property({ propertyReferenceId: PROPERTY_2, displayName: 'Testhaus Wohnung 2' })]));
/** The linked objects, read on the Überblick (the names of the reviews) and again in the Zuordnung tab. */
const properties = () => ({ 'GET /api/v1/property-references': [linked, linked, linked, linked] });
const debt = () => ({ [`GET /api/v1/loans/${LOAN}/remaining-debt`]: [() => envelope(503, 'SERVICE_UNAVAILABLE')] });

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function overview(reviews: ReturnType<typeof review>[], extra: Record<string, (() => Response)[]> = {}, status: 'ACTIVE' | 'CLOSED' = 'ACTIVE') {
  const area = financingArea({ ...properties(), ...debt(), [LOAN_GET]: [() => json(200, loan({ reviews, status }))], ...extra }, loanPath(REALM_A, LOAN));
  await screen.findByRole('region', { name: 'Angaben zum Darlehen' });
  await settle();
  return area;
}

describe('the review on the Überblick (rule 1, test 1)', () => {
  it('open: a notice (no error) with the cockpit’s text, the object, the date and both actions', async () => {
    await overview([review()]);
    const notice = screen.getByRole('status');
    expect(notice.textContent).toContain(TEXT);
    expect(notice.textContent).toContain('Testhaus Wohnung 1');
    expect(notice.textContent).toContain('Vermietungsende: 01.04.2028');
    expect(within(notice).getByRole('button', { name: 'Vorschlag zur Zinsquote' })).toBeTruthy();
    expect(within(notice).getByRole('button', { name: 'Satz ab 01.04.2028 erfassen' })).toBeTruthy();
    expect(notice.querySelector('.text-danger-text')).toBeNull();
  });

  it('another code: the neutral „Prüfhinweis {code}“, without the text and without actions', async () => {
    // The DTO's type names one code; another one can still arrive from a newer backend.
    await overview([{ ...review(), code: 'SOME_OTHER_REVIEW' } as unknown as ReturnType<typeof review>]);
    const notice = screen.getByRole('status');
    expect(notice.textContent).toContain('Prüfhinweis SOME_OTHER_REVIEW');
    expect(notice.textContent).not.toContain(TEXT);
    expect(within(notice).queryAllByRole('button')).toHaveLength(0);
  });

  it('resolved: one neutral line with a link to its set; none: nothing', async () => {
    await overview([review({ open: false, resolvedBySetId: SET_FROM_END })]);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText(TEXT)).toBeNull();
    const link = screen.getByRole('link', { name: 'Satz ab 01.04.2028' });
    expect(link.parentElement?.textContent).toBe('Vermietungsende 01.04.2028 (Testhaus Wohnung 1): geprüft, Satz ab 01.04.2028');
    expect(link.getAttribute('href')).toBe(`${loanPath(REALM_A, LOAN, 'zuordnung')}#satz-${SET_FROM_END}`);
    cleanup();
    await overview([]);
    expect(screen.queryByRole('region', { name: 'Prüfhinweise' })).toBeNull();
    expect(screen.queryByText(/Vermietungsende/)).toBeNull();
  });

  it('two reviews in the backend’s order; a Loan not ACTIVE shows them without the actions that write (edge cases 1, 6)', async () => {
    await overview([review(), review({ propertyReferenceId: PROPERTY_2, lettingEndedOn: '2028-05-01' })], {}, 'CLOSED');
    const notices = screen.getAllByRole('status');
    expect(notices.map((n) => n.textContent?.includes('Testhaus Wohnung 2'))).toEqual([false, true]);
    expect(screen.queryByRole('button', { name: /^Satz ab/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Vorschlag zur Zinsquote' })).toHaveLength(2);
  });
});

async function readProposal(answer: () => Response, proceeds = '150.000,00') {
  const area = await overview([review()], { [PROPOSAL]: [answer] });
  click('Vorschlag zur Zinsquote');
  expect(screen.getByText('Der Vorschlag wird nicht übernommen. Erfassen Sie den Satz selbst; DE speichert nichts.')).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Tag der Verwendung').value).toBe(LETTING_END);
  type('Einsetzbarer Erlös', proceeds);
  click('Vorschlag lesen');
  await settle();
  return area;
}

describe('the proposal panel (rule 2, test 2)', () => {
  it('the request carries exactly the three parameters; Case B as fraction and percent; nothing is written or put in the URL', async () => {
    const { calls } = await readProposal(() => json(200, lettingEndedProposal()));
    const [call] = callsOf(calls, PROPOSAL);
    expect([...new URL(call?.url ?? '', 'https://cockpit.internal').searchParams.entries()]).toEqual([
      ['propertyReferenceId', PROPERTY],
      ['usableProceeds', '150000.00'],
      ['asOf', LETTING_END],
    ]);
    const figures = screen.getByRole('group', { name: 'Vorschlag' });
    expect(figures.textContent).toContain(`Restschuld am Tag vor dem Vermietungsende180.000,00${NBSP}€`);
    expect(figures.textContent).toContain(`Kaufpreis laut Erwerb, nur zur Information250.000,00${NBSP}€`);
    expect(figures.textContent).toContain(`Nicht ablösbar30.000,00${NBSP}€`);
    expect(figures.textContent).toContain(`Restschuld am Tag der Verwendung180.000,00${NBSP}€`);
    expect(figures.textContent).toContain('1/6 (16,67 %)');
    expect(writes(calls)).toEqual([]);
    expect(window.location.search).toBe('');
    expect(window.location.href).not.toContain('150');
  });

  it('Case A and Case C; a sale price not recorded; no number without a ratio', async () => {
    const money = (amount: string) => ({ amount, currency: 'EUR' });
    await readProposal(() =>
      json(
        200,
        lettingEndedProposal({
          proposal: {
            asOf: LETTING_END,
            usableProceeds: money('150000.00'),
            notRepayableDebt: money('30000.00'),
            continuedDebt: money('30000.00'),
            ratio: '1/1',
          },
        }),
      ),
    );
    expect(screen.getByRole('group', { name: 'Vorschlag' }).textContent).toContain('1/1 (100,00 %)');
    cleanup();
    await readProposal(() =>
      json(
        200,
        lettingEndedProposal({
          salePrice: null,
          proposal: { asOf: LETTING_END, usableProceeds: money('200000.00'), notRepayableDebt: money('0.00'), continuedDebt: money('180000.00'), ratio: null },
        }),
      ),
    );
    const c = screen.getByRole('group', { name: 'Vorschlag' }).textContent ?? '';
    expect(c).toContain('vollständig ablösbar: kein vermietungsbezogener Anteil');
    expect(c).toContain('Kaufpreis laut Erwerb, nur zur Informationnicht erfasst');
    cleanup();
    await readProposal(() => json(200, lettingEndedProposal({ remainingDebtAtEnd: null, proposal: null })));
    expect(screen.getByRole('group', { name: 'Vorschlag' }).textContent).toContain('Restschuld am Tag vor dem Vermietungsendenicht verfügbar');
    expect(screen.getByRole('group', { name: 'Vorschlag' }).textContent).toContain('keine Quote');
    expect(screen.queryByRole('button', { name: /vorbereiten/ })).toBeNull();
  });

  it('asOf before the end is refused in the form; the backend’s 400 at its field; 404 as edge case 3', async () => {
    const { calls } = await overview([review()], {
      [PROPOSAL]: [() => envelope(400, 'VALIDATION_FAILED', { fields: [{ field: 'asOf', code: 'BEFORE_LETTING_END' }] }), () => envelope(404, 'NOT_FOUND')],
    });
    click('Vorschlag zur Zinsquote');
    type('Einsetzbarer Erlös', '150.000,00');
    type('Tag der Verwendung', '2028-03-31');
    click('Vorschlag lesen');
    expect(screen.getByText('Nicht vor dem Vermietungsende (01.04.2028).')).toBeTruthy();
    expect(callsOf(calls, PROPOSAL)).toHaveLength(0);
    type('Tag der Verwendung', '2028-04-02');
    click('Vorschlag lesen');
    await settle();
    expect(screen.getByLabelText('Tag der Verwendung').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Vom Server abgelehnt: liegt vor dem Ende der Vermietung.')).toBeTruthy();
    click('Vorschlag lesen');
    await settle();
    expect(screen.getByText('Für dieses Objekt kennt DE kein Vermietungsende mehr. Bitte die Seite neu laden.')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
  });
});

describe('the prefill of the set (rule 2, decided question 3, test 3)', () => {
  const zuordnung = (sets: unknown[], answer = lettingEndedProposal()) =>
    // The Überblick reads the sets once (whether amounts per property exist), the Zuordnung tab again.
    overview([review()], {
      [PROPOSAL]: [() => json(200, answer)],
      [SETS_GET]: [() => json(200, { items: sets }), () => json(200, { items: sets }), () => json(200, { items: sets }), () => json(200, { items: sets })],
    });

  async function prepared(sets: unknown[], answer = lettingEndedProposal()) {
    const area = await zuordnung(sets, answer);
    click('Vorschlag zur Zinsquote');
    type('Einsetzbarer Erlös', '150.000,00');
    click('Vorschlag lesen');
    await settle();
    click('Als Satz ab 01.04.2028 vorbereiten');
    await screen.findByRole('form', { name: 'Zuordnung anhängen' });
    await settle();
    return area;
  }
  const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;

  it('Case B → the object 1/6 and outside 5/6 from the end of letting, in the Zuordnung tab; nothing sent', async () => {
    const { calls } = await prepared([ALONE]);
    expect(window.location.pathname).toBe(loanPath(REALM_A, LOAN, 'zuordnung'));
    expect(value('Gültig ab')).toBe(LETTING_END);
    expect(value('Objekt 1')).toBe(PROPERTY);
    expect(value('Anteil 1')).toBe('1/6');
    expect(value('Anteil außerhalb der Vermietung (optional)')).toBe('5/6');
    expect(writes(calls)).toEqual([]);
  });

  it('Case A → the object 1/1, a complete form; still nothing is sent without the confirmation (mutation 6)', async () => {
    const money = (amount: string) => ({ amount, currency: 'EUR' });
    const { calls } = await prepared(
      [ALONE],
      lettingEndedProposal({
        proposal: {
          asOf: LETTING_END,
          usableProceeds: money('150000.00'),
          notRepayableDebt: money('30000.00'),
          continuedDebt: money('30000.00'),
          ratio: '1/1',
        },
      }),
    );
    expect(value('Anteil 1')).toBe('1/1');
    expect(value('Anteil außerhalb der Vermietung (optional)')).toBe('');
    await settle();
    await settle();
    expect(writes(calls)).toEqual([]);
    click('Angaben prüfen');
    expect(screen.getByRole('dialog', { name: 'Zuordnung jetzt anhängen?' }).textContent).toContain('Testhaus Wohnung 1: 1/1');
    expect(writes(calls)).toEqual([]);
  });

  it('Case C → wholly outside letting chosen; a set before with two objects → the date only and the sentence', async () => {
    const money = (amount: string) => ({ amount, currency: 'EUR' });
    await prepared(
      [ALONE],
      lettingEndedProposal({
        proposal: { asOf: LETTING_END, usableProceeds: money('200000.00'), notRepayableDebt: money('0.00'), continuedDebt: money('180000.00'), ratio: null },
      }),
    );
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Ganz außerhalb der Vermietung (keine Objekte)' }).checked).toBe(true);
    expect(screen.queryByLabelText('Objekt 1')).toBeNull();
    cleanup();
    await prepared([allocationSet()]);
    expect(screen.getByText('Die Quote betrifft den Anteil dieses Objekts; bitte den Satz von Hand aufteilen.')).toBeTruthy();
    expect(value('Gültig ab')).toBe(LETTING_END);
    expect(value('Objekt 1')).toBe('');
  });

  it('leaving the Zuordnung tab drops the prefill: back again, the form is empty', async () => {
    await prepared([ALONE]);
    expect(value('Gültig ab')).toBe(LETTING_END);
    navigate(loanPath(REALM_A, LOAN));
    await settle();
    await screen.findByRole('region', { name: 'Angaben zum Darlehen' });
    navigate(loanPath(REALM_A, LOAN, 'zuordnung'));
    await settle();
    await screen.findByRole('form', { name: 'Zuordnung anhängen' });
    await settle();
    expect(value('Gültig ab')).toBe('');
    expect(value('Anteil außerhalb der Vermietung (optional)')).toBe('');
  });

  it('„Satz ab {Datum} erfassen“ → the Zuordnung tab with „Gültig ab“ the end of letting', async () => {
    await zuordnung([ALONE]);
    click('Satz ab 01.04.2028 erfassen');
    await screen.findByRole('form', { name: 'Zuordnung anhängen' });
    await settle();
    expect(value('Gültig ab')).toBe(LETTING_END);
    expect(value('Anteil 1')).toBe('');
  });
});

describe('a set wholly outside letting and the set view (rules 3 and 4, tests 4 and 5)', () => {
  const whole = allocationSet({
    allocationSetId: SET_FROM_END,
    validFrom: LETTING_END,
    allocations: [],
    outsideLetting: { share: '1/1' },
    useEvidence: [EVIDENCE],
    lettingEnd: 'SELF_USE',
  });

  async function zuordnung(posts: (() => Response)[], sets: unknown[] = [ALONE]) {
    const area = financingArea(
      {
        ...properties(),
        [LOAN_GET]: [() => json(200, loan()), () => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: sets }), () => json(200, { items: [...sets, whole] })],
        [SETS_POST]: posts,
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    await screen.findByRole('form', { name: 'Zuordnung anhängen' });
    await settle();
    return area;
  }

  it('the body is exactly wholeOutsideBody’s, lettingEnd only with the box; the key is reused on „Erneut senden“', async () => {
    const { calls } = await zuordnung([() => envelope(503, 'SERVICE_UNAVAILABLE'), () => json(201, whole)]);
    fireEvent.click(screen.getByRole('radio', { name: 'Ganz außerhalb der Vermietung (keine Objekte)' }));
    expect(screen.queryByLabelText('Objekt 1')).toBeNull();
    type('Gültig ab', LETTING_END);
    type('Nachweise der Mittelverwendung', EVIDENCE);
    expect(screen.getByText(/Verkauf, Darlehen, verbleibender Erlös; bei Selbstnutzung der Beginn der eigenen Nutzung/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selbstnutzung (Vermietungsende durch eigene Nutzung)' }));
    click('Angaben prüfen');
    const dialog = screen.getByRole('dialog', { name: 'Zuordnung jetzt anhängen?' });
    expect(dialog.textContent).toContain('Ganz außerhalb der Vermietung');
    expect(dialog.textContent).toContain('Grund: Selbstnutzung');
    click('Zuordnung jetzt anhängen');
    await settle();
    click('Erneut senden');
    await settle();
    const body = {
      validFrom: LETTING_END,
      basis: 'MANUAL',
      allocations: [],
      outsideLetting: { share: '1/1' },
      useEvidence: [EVIDENCE],
      lettingEnd: 'SELF_USE',
    };
    expect(sent(calls, SETS_POST)).toEqual([
      { body, key: 'key-1' },
      { body, key: 'key-1' },
    ]);
    expect((await screen.findByRole('status')).textContent).toContain('Zuordnung ab 01.04.2028 angehängt (ganz außerhalb der Vermietung).');
    const set = await screen.findByRole('listitem', { name: 'Ab 01.04.2028' });
    expect(set.textContent).toContain('AnteileGanz außerhalb der Vermietung');
    expect(set.textContent).toContain('Grund: Selbstnutzung');
    expect(set.id).toBe(`satz-${SET_FROM_END}`);
  });

  it('without the box no lettingEnd; the evidence is required; no choice before the first set (edge case 7)', async () => {
    const { calls } = await zuordnung([() => json(201, { ...whole, lettingEnd: null })]);
    fireEvent.click(screen.getByRole('radio', { name: 'Ganz außerhalb der Vermietung (keine Objekte)' }));
    type('Gültig ab', LETTING_END);
    click('Angaben prüfen');
    expect(screen.queryByRole('dialog')).toBeNull();
    type('Nachweise der Mittelverwendung', EVIDENCE);
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    await settle();
    expect(sent(calls, SETS_POST).map((s) => s.body)).toEqual([
      { validFrom: LETTING_END, basis: 'MANUAL', allocations: [], outsideLetting: { share: '1/1' }, useEvidence: [EVIDENCE] },
    ]);
    cleanup();
    await zuordnung([], []);
    expect(screen.queryByRole('radio', { name: 'Ganz außerhalb der Vermietung (keine Objekte)' })).toBeNull();
  });

  it('422 LETTING_NOT_ENDED with and without lettingEndedOn', async () => {
    const refusal = (details: Record<string, unknown>) => () => envelope(422, 'LETTING_NOT_ENDED', details);
    await zuordnung([
      refusal({ propertyReferenceId: PROPERTY, lettingEndedOn: LETTING_END }),
      refusal({ propertyReferenceId: PROPERTY, lettingEndedOn: null }),
    ]);
    fireEvent.click(screen.getByRole('radio', { name: 'Ganz außerhalb der Vermietung (keine Objekte)' }));
    type('Gültig ab', '2028-03-01');
    type('Nachweise der Mittelverwendung', EVIDENCE);
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    await settle();
    expect(screen.getByText(/endet erst am 01\.04\.2028/)).toBeTruthy();
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    await settle();
    expect(screen.getByText(/DE kennt kein Vermietungsende für das bisher zugeordnete Objekt/)).toBeTruthy();
  });

  it('a set with lettingEnd null shows nothing new', async () => {
    await zuordnung([], [ALONE]);
    const set = await screen.findByRole('listitem', { name: 'Ab 01.02.2026' });
    expect(set.textContent).not.toContain('Selbstnutzung');
    expect(set.textContent).not.toContain('Ganz außerhalb der Vermietung');
  });
});
