// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { taxYearPath } from '../../routing';
import {
  acknowledgement,
  ACKNOWLEDGEMENT,
  AUDIT_RECORD,
  changeFlag,
  classification,
  CLASSIFICATION,
  CLASSIFICATION_OLD,
  FINGERPRINT,
  loadTaxFixtures,
  NORA,
  ownershipStartFlag,
  partChangeFlag,
  PROPERTY,
  SPLIT_REPAIR,
  view,
  YEAR,
  type TaxFixtures,
  type ViewOptions,
} from '../../taxes/fixtures.test-support';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { settle } from '../financing/financing.test-support';
import { DraftQuestion } from '../forms/DraftQuestion';
import { Link } from '../Link';
import { API_ONLY_TEXT } from './ClassifyItem';
import { pageText, steuernArea } from './taxes.test-support';

/**
 * The commands of „Steuern“, code PR 2 (VC-X-131 rules 7 and 8; tests 6 and 7; mutations „expectedFingerprint
 * re-computed in the browser“, „If-Match left out of a review command“ and „the Idempotency-Key reused across two
 * intents“): classifying an item and acknowledging a change in jsdom, over the real client. Synthetic data only.
 */

const VIEW = `GET /api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`;
const ONE = `/api/v1/tax-classifications/${CLASSIFICATION}`;
const HISTORY = 'GET /api/v1/tax-classifications';
const ACKS = `/api/v1/property-references/${PROPERTY}/tax-years/${YEAR}/acknowledgements`;
let f: TaxFixtures;

beforeAll(async () => {
  f = await loadTaxFixtures();
});
beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

const repeat = <T,>(n: number, answer: () => T) => Array.from({ length: n }, () => answer);

async function show(routes: Record<string, (() => Response)[]>, options: ViewOptions = {}) {
  const answer = view(f, options);
  const area = steuernArea({ [VIEW]: repeat(4, () => json(200, answer)), ...routes }, taxYearPath(REALM_A, PROPERTY, YEAR));
  await screen.findByRole('heading', { name: 'Stand des Jahres', level: 2 });
  await settle();
  for (const details of document.querySelectorAll('details')) details.open = true;
  return area;
}

const click = (name: string | RegExp, scope: HTMLElement = document.body) => fireEvent.click(within(scope).getByRole('button', { name }));
const viewReads = (calls: readonly Call[]) => calls.filter((c) => c.method === 'GET' && new URL(c.url, 'https://x').pathname === VIEW.slice(4)).length;
const posts = (calls: readonly Call[], suffix: string) => calls.filter((c) => c.method === 'POST' && new URL(c.url, 'https://x').pathname.endsWith(suffix));
const repairCard = () => {
  const list = screen.getByRole('list', { name: 'Posten Erhaltungsaufwand' });
  return within(list).getAllByRole('listitem')[0] as HTMLElement;
};

/** Opens the repair item's panel; its classification is `CLASSIFICATION` at version 3 unless `current` says otherwise. */
async function openRepair(current = classification(f), extra: Record<string, (() => Response)[]> = {}) {
  const area = await show(
    {
      [`GET ${ONE}`]: repeat(3, () => json(200, current, { etag: `"${current.version}"` })),
      [HISTORY]: repeat(3, () => json(200, { items: [classification(f, { version: 1, supersededAt: new Date('2026-02-10T09:00:00Z') }), current] })),
      ...extra,
    },
    { repair: { classificationId: CLASSIFICATION, origin: 'CLASSIFICATION' } },
  );
  click('Einordnen', repairCard());
  await screen.findByRole('list', { name: 'Verlauf der Einordnung' });
  await settle();
  return area;
}

describe('the review steps (rule 7; test 6)', () => {
  it('„Zur Prüfung markieren“: the Rückfrage, If-Match with the ETag read, one request for a double click, the view read again', async () => {
    const { calls } = await openRepair(classification(f), { [`POST ${ONE}/mark-needs-review`]: [() => json(200, classification(f, { version: 4 }))] });
    expect(within(repairCard()).getByRole('list', { name: 'Verlauf der Einordnung' }).textContent).toContain('ersetzt am 10.02.2026');
    expect(screen.queryByRole('button', { name: 'Einordnung bestätigen' })).toBeNull();
    click('Zur Prüfung markieren');
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: '  Rechnung fehlt  ' } });
    click('Weiter');
    const dialog = screen.getByRole('dialog', { name: 'Zur Prüfung markieren?' });
    expect(dialog.textContent).toContain('Grund: „Rechnung fehlt“');
    expect(posts(calls, '/mark-needs-review')).toHaveLength(0);
    click('Ja, zur Prüfung markieren', dialog);
    click(/Wird markiert/, dialog);
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    const sent = posts(calls, '/mark-needs-review');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.headers.get('if-match')).toBe('"3"');
    expect(sent[0]?.headers.get('idempotency-key')).toBeNull();
    expect(JSON.parse(sent[0]?.body ?? '')).toEqual({ reason: 'Rechnung fehlt' });
  });

  it('a 412 keeps the draft, reads the classification and the view again and says so; the next send takes the new ETag', async () => {
    const { calls } = await openRepair(classification(f), {
      [`POST ${ONE}/mark-needs-review`]: [() => envelope(412, 'PRECONDITION_FAILED'), () => json(200, classification(f, { version: 5 }))],
      [`GET ${ONE}`]: [() => json(200, classification(f), { etag: '"3"' }), () => json(200, classification(f, { version: 4 }), { etag: '"4"' })],
    });
    click('Zur Prüfung markieren');
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: 'Rechnung fehlt' } });
    click('Weiter');
    click('Ja, zur Prüfung markieren');
    await screen.findByText(/Die Einordnung wurde inzwischen geändert\./);
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    expect(calls.filter((c) => c.method === 'GET' && c.url.endsWith(ONE))).toHaveLength(2);
    expect(screen.getByLabelText<HTMLTextAreaElement>('Grund').value).toBe('Rechnung fehlt');
    click('Weiter');
    click('Ja, zur Prüfung markieren');
    await waitFor(() => expect(posts(calls, '/mark-needs-review')).toHaveLength(2));
    expect(posts(calls, '/mark-needs-review').map((c) => c.headers.get('if-match'))).toEqual(['"3"', '"4"']);
  });

  it('„Einordnung bestätigen“ on NEEDS_REVIEW and „Als vom Steuerberater bestätigt erfassen“ each send If-Match and their body', async () => {
    const needs = classification(f, { reviewState: 'NEEDS_REVIEW' });
    const { calls } = await openRepair(needs, {
      [`POST ${ONE}/confirm`]: [() => json(200, classification(f, { version: 4 }))],
      [`POST ${ONE}/advisor-confirm`]: [() => json(200, needs)],
    });
    expect(screen.queryByRole('button', { name: 'Zur Prüfung markieren' })).toBeNull();
    click('Einordnung bestätigen');
    click('Weiter');
    click('Ja, Einordnung bestätigen');
    await waitFor(() => expect(posts(calls, '/confirm')).toHaveLength(1));
    click('Als vom Steuerberater bestätigt erfassen');
    fireEvent.change(screen.getByLabelText('Steuerberater (optional)'), { target: { value: NORA } });
    fireEvent.change(screen.getByLabelText('Notiz (optional)', { selector: 'textarea[id$="berater-notiz"]' }), { target: { value: 'Telefonat' } });
    click('Weiter');
    const dialog = screen.getByRole('dialog', { name: 'Als vom Steuerberater bestätigt erfassen?' });
    expect(dialog.textContent).toContain('(laut Eingabe)');
    click('Ja, so erfassen', dialog);
    await screen.findByText('Bereits so erfasst.');
    const confirm = posts(calls, '/confirm')[0];
    const advisor = posts(calls, '/advisor-confirm')[0];
    expect([confirm?.headers.get('if-match'), JSON.parse(confirm?.body ?? '')]).toEqual(['"3"', {}]);
    expect(advisor?.headers.get('if-match')).toMatch(/^"[34]"$/);
    expect(JSON.parse(advisor?.body ?? '')).toEqual({ advisorPartyId: NORA, note: 'Telefonat' });
    expect(pageText()).not.toMatch(/schriftlich/i);
  });
});

describe('„Neu einordnen“ (rule 7, question 5; test 6)', () => {
  const create = 'POST /api/v1/tax-classifications';

  it('supersedes the current one, one Idempotency-Key per intent, the same key for „Erneut senden“, the view read again', async () => {
    const { calls } = await openRepair(classification(f), {
      [create]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => json(201, classification(f)), () => json(201, classification(f))],
    });
    const panel = within(repairCard());
    click('Neu einordnen', repairCard());
    fireEvent.change(panel.getByLabelText('Behandlung'), { target: { value: 'DISTRIBUTED_82B' } });
    click('Weiter');
    expect(screen.getByRole('alert').textContent).toContain('die Zahl der Jahre ist Pflicht');
    fireEvent.change(panel.getByLabelText('Verteilung auf Jahre (§ 82b EStDV)'), { target: { value: '3' } });
    fireEvent.click(panel.getByRole('checkbox'));
    fireEvent.change(panel.getByLabelText('Steuerjahr (optional)'), { target: { value: '2025' } });
    click('Weiter');
    click('Ja, neu einordnen');
    click('Erneut senden', await screen.findByRole('alert'));
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    click('Neu einordnen', repairCard());
    click('Weiter');
    click('Ja, neu einordnen');
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(3));
    const sent = posts(calls, '/tax-classifications');
    expect(JSON.parse(sent[0]?.body ?? '')).toEqual({
      sourceType: 'TRANSACTION_SPLIT',
      sourceId: SPLIT_REPAIR,
      taxCategory: 'MAINTENANCE',
      treatment: 'DISTRIBUTED_82B',
      supersedes: CLASSIFICATION,
      taxYear: 2025,
      distributionYears: 3,
      mostlyResidentialConfirmed: true,
    });
    const keys = sent.map((c) => c.headers.get('idempotency-key'));
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(sent.map((c) => c.headers.get('if-match'))).toEqual([null, null, null]);
  });

  it('the draft starts with the current classification: a changed line carries its tax year, note and § 82b on (review K1)', async () => {
    const current = classification(f, { treatment: 'DISTRIBUTED_82B', taxYear: 2024, notes: 'Dach', distributionYears: 4, mostlyResidentialConfirmed: true });
    const { calls } = await openRepair(current, { [create]: [() => json(201, current)] });
    click('Neu einordnen', repairCard());
    fireEvent.change(within(repairCard()).getByLabelText('Zeile'), { target: { value: 'OTHER_EXPENSE' } });
    click('Weiter');
    click('Ja, neu einordnen');
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(1));
    expect(JSON.parse(posts(calls, '/tax-classifications')[0]?.body ?? '')).toEqual({
      sourceType: 'TRANSACTION_SPLIT',
      sourceId: SPLIT_REPAIR,
      taxCategory: 'OTHER_EXPENSE',
      treatment: 'DISTRIBUTED_82B',
      supersedes: CLASSIFICATION,
      taxYear: 2024,
      notes: 'Dach',
      distributionYears: 4,
      mostlyResidentialConfirmed: true,
    });
  });

  it('an item with a position: its sourcePosition is in the body (§58B; review K2 c)', async () => {
    const current = classification(f, { sourcePosition: 2 });
    const { calls } = await show(
      {
        [`GET ${ONE}`]: repeat(3, () => json(200, current, { etag: '"3"' })),
        [HISTORY]: repeat(3, () => json(200, { items: [current] })),
        [create]: [() => json(201, current)],
      },
      { repair: { classificationId: CLASSIFICATION, origin: 'CLASSIFICATION', sourcePosition: 2 } },
    );
    click('Einordnen', repairCard());
    await screen.findByRole('list', { name: 'Verlauf der Einordnung' });
    await settle();
    click('Neu einordnen', repairCard());
    click('Weiter');
    click('Ja, neu einordnen');
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(1));
    expect(JSON.parse(posts(calls, '/tax-classifications')[0]?.body ?? '')).toMatchObject({ sourceId: SPLIT_REPAIR, sourcePosition: 2 });
  });

  it.each([
    ['sourceReferences', ['Beleg 1']],
    ['costLine', { unitShare: '1/2', itemized: false }],
    ['netAmount', { amount: '100.00', currency: 'EUR' }],
    ['performance', { from: '2025-01-01', until: '2025-12-31' }],
    ['treatmentParts', [{ treatment: 'DEDUCTIBLE', amount: { amount: '1.00', currency: 'EUR' } }]],
    ['interestPeriod', { from: '2025-01-01', until: '2025-12-31' }],
    ['annuallyRecurring', true],
    ['anschaffungsnaheAcquisitionId', '6e7f8091-a2b3-4c4d-8e5f-6a7b8c9d0e1f'],
    ['constructionPeriodInterestId', '6e7f8091-a2b3-4c4d-8e5f-6a7b8c9d0e1f'],
  ])('a classification with %s, a field the cockpit does not offer: no „Neu einordnen“, the text of question 5', async (field, value) => {
    await openRepair({ ...classification(f), [field]: value });
    expect(screen.getByText(API_ONLY_TEXT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Neu einordnen' })).toBeNull();
  });

  it('VC-X-138 Teil 2: „Zählt nicht“ on a CAPITALIZED Erhaltung source needs its reason; the body carries both, no evidence', async () => {
    const { calls } = await openRepair(classification(f), { [create]: [() => json(201, classification(f))] });
    const panel = within(repairCard());
    click('Neu einordnen', repairCard());
    fireEvent.change(panel.getByLabelText('Behandlung'), { target: { value: 'CAPITALIZED' } });
    const field = panel.getByLabelText<HTMLSelectElement>('Einordnung zur 15 %-Prüfung');
    expect([...field.options].map((o) => o.text)).toEqual(['Keine Angabe', 'Zählt', 'Zählt nicht', 'Offen']);
    fireEvent.change(field, { target: { value: 'EXCLUDED' } });
    const reason = panel.getByLabelText<HTMLSelectElement>('Grund für „Zählt nicht“');
    // ANNUAL_MAINTENANCE needs annuallyRecurring, which the cockpit does not offer (rule 4).
    expect([...reason.options].map((o) => o.value)).toEqual(['', 'EXTENSION', 'LATER_DAMAGE', 'NOT_BUILDING_WORK']);
    expect(panel.queryByLabelText('Beleg (eine Angabe je Zeile)')).toBeNull();
    click('Weiter');
    expect(screen.getByRole('alert').textContent).toContain('Grund für „Zählt nicht“: bitte wählen.');
    fireEvent.change(reason, { target: { value: 'EXTENSION' } });
    click('Weiter');
    const dialog = screen.getByRole('dialog', { name: 'Posten neu einordnen?' });
    expect(dialog.textContent).toContain('15 %-Prüfung: Zählt nicht: Erweiterung (neue Fläche oder Substanz)');
    click('Ja, neu einordnen', dialog);
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(1));
    expect(JSON.parse(posts(calls, '/tax-classifications')[0]?.body ?? '')).toEqual({
      sourceType: 'TRANSACTION_SPLIT',
      sourceId: SPLIT_REPAIR,
      taxCategory: 'MAINTENANCE',
      treatment: 'CAPITALIZED',
      supersedes: CLASSIFICATION,
      anschaffungsnaheTreatment: 'EXCLUDED',
      anschaffungsnaheExclusionReason: 'EXTENSION',
    });
  });

  it('VC-X-138 Teil 2: on a DEDUCTIBLE source only „Zählt nicht“ with two reasons and a required evidence, sent as sourceReferences', async () => {
    const { calls } = await openRepair(classification(f), { [create]: [() => json(201, classification(f))] });
    const panel = within(repairCard());
    click('Neu einordnen', repairCard());
    const field = panel.getByLabelText<HTMLSelectElement>('Einordnung zur 15 %-Prüfung');
    expect([...field.options].map((o) => o.value)).toEqual(['', 'EXCLUDED']);
    fireEvent.change(field, { target: { value: 'EXCLUDED' } });
    const reason = panel.getByLabelText<HTMLSelectElement>('Grund für „Zählt nicht“');
    expect([...reason.options].map((o) => o.value)).toEqual(['', 'LATER_DAMAGE', 'NOT_BUILDING_WORK']);
    fireEvent.change(reason, { target: { value: 'LATER_DAMAGE' } });
    click('Weiter');
    expect(screen.getByRole('alert').textContent).toContain('Beleg: bei einer sofort abziehbaren Ausgabe mindestens eine Angabe.');
    fireEvent.change(panel.getByLabelText('Beleg (eine Angabe je Zeile)'), { target: { value: '  Gutachten 7 \n\n Foto  ' } });
    click('Weiter');
    const dialog = screen.getByRole('dialog', { name: 'Posten neu einordnen?' });
    expect(dialog.textContent).toContain('15 %-Prüfung: Zählt nicht: Später entstandener Schaden, beim Erwerb nicht angelegt');
    expect(dialog.textContent).toContain('Beleg „Gutachten 7“, „Foto“');
    click('Ja, neu einordnen', dialog);
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(1));
    expect(JSON.parse(posts(calls, '/tax-classifications')[0]?.body ?? '')).toEqual({
      sourceType: 'TRANSACTION_SPLIT',
      sourceId: SPLIT_REPAIR,
      taxCategory: 'MAINTENANCE',
      treatment: 'DEDUCTIBLE',
      supersedes: CLASSIFICATION,
      anschaffungsnaheTreatment: 'EXCLUDED',
      anschaffungsnaheExclusionReason: 'LATER_DAMAGE',
      sourceReferences: ['Gutachten 7', 'Foto'],
    });
  });

  it('VC-X-138 Teil 2: a stored exclusion with evidence is shown, offers „Neu einordnen“ and is carried; a line without the field drops it', async () => {
    const current = classification(f, {
      anschaffungsnaheTreatment: 'EXCLUDED',
      anschaffungsnaheExclusionReason: 'NOT_BUILDING_WORK',
      sourceReferences: ['Rechnung 12'],
    });
    const { calls } = await openRepair(current, { [create]: [() => json(201, current), () => json(201, current)] });
    const card = repairCard();
    expect(card.textContent).toContain('15 %-Prüfung: Zählt nicht: Keine Bauleistung am Gebäude');
    expect(card.textContent).toContain('Beleg: Rechnung 12');
    expect(within(card).getByRole('list', { name: 'Verlauf der Einordnung' }).textContent).toContain('15 %-Prüfung: Zählt nicht: Keine Bauleistung am Gebäude');
    expect(screen.queryByText(API_ONLY_TEXT)).toBeNull();
    click('Neu einordnen', card);
    expect(within(card).getByLabelText<HTMLTextAreaElement>('Beleg (eine Angabe je Zeile)').value).toBe('Rechnung 12');
    fireEvent.change(within(card).getByLabelText('Notiz (optional)', { selector: 'textarea[id$="-notiz"]' }), { target: { value: 'Zaun' } });
    click('Weiter');
    click('Ja, neu einordnen');
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(1));
    expect(JSON.parse(posts(calls, '/tax-classifications')[0]?.body ?? '')).toMatchObject({
      treatment: 'DEDUCTIBLE',
      notes: 'Zaun',
      anschaffungsnaheTreatment: 'EXCLUDED',
      anschaffungsnaheExclusionReason: 'NOT_BUILDING_WORK',
      sourceReferences: ['Rechnung 12'],
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Neu einordnen' })).toBeTruthy());
    click('Neu einordnen', repairCard());
    fireEvent.change(within(repairCard()).getByLabelText('Zeile'), { target: { value: 'OTHER_EXPENSE' } });
    expect(within(repairCard()).queryByLabelText('Einordnung zur 15 %-Prüfung')).toBeNull();
    click('Weiter');
    click('Ja, neu einordnen');
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(2));
    const second = JSON.parse(posts(calls, '/tax-classifications')[1]?.body ?? '') as Record<string, unknown>;
    expect(second.taxCategory).toBe('OTHER_EXPENSE');
    for (const key of ['anschaffungsnaheTreatment', 'anschaffungsnaheExclusionReason', 'sourceReferences']) expect(second).not.toHaveProperty(key);
  });

  it('VC-X-138 Teil 2: a CAPITALIZED source stored „Zählt“ keeps it; changed to DEDUCTIBLE the value is no longer offered or sent', async () => {
    const current = classification(f, { treatment: 'CAPITALIZED', anschaffungsnaheTreatment: 'COUNTS' });
    const { calls } = await openRepair(current, { [create]: [() => json(201, current)] });
    expect(repairCard().textContent).toContain('15 %-Prüfung: Zählt');
    click('Neu einordnen', repairCard());
    expect(within(repairCard()).getByLabelText<HTMLSelectElement>('Einordnung zur 15 %-Prüfung').value).toBe('COUNTS');
    fireEvent.change(within(repairCard()).getByLabelText('Behandlung'), { target: { value: 'DEDUCTIBLE' } });
    expect(within(repairCard()).getByLabelText<HTMLSelectElement>('Einordnung zur 15 %-Prüfung').value).toBe('');
    click('Weiter');
    click('Ja, neu einordnen');
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(1));
    expect(JSON.parse(posts(calls, '/tax-classifications')[0]?.body ?? '')).not.toHaveProperty('anschaffungsnaheTreatment');
  });

  it('VC-X-138 Teil 2: a 422 EXCLUSION_EVIDENCE_REQUIRED is named in words', async () => {
    await openRepair(classification(f), { [create]: [() => envelope(422, 'EXCLUSION_EVIDENCE_REQUIRED')] });
    const panel = within(repairCard());
    click('Neu einordnen', repairCard());
    fireEvent.change(panel.getByLabelText('Einordnung zur 15 %-Prüfung'), { target: { value: 'EXCLUDED' } });
    fireEvent.change(panel.getByLabelText('Grund für „Zählt nicht“'), { target: { value: 'NOT_BUILDING_WORK' } });
    fireEvent.change(panel.getByLabelText('Beleg (eine Angabe je Zeile)'), { target: { value: 'Beleg' } });
    click('Weiter');
    click('Ja, neu einordnen');
    expect((await screen.findByRole('alert')).textContent).toContain('„Zählt nicht“ bei einer sofort abziehbaren Ausgabe braucht mindestens einen Beleg.');
  });

  it('VC-X-138 Teil 2: the field is never offered on a WEG statement cost line, also with WEG_SPENDING (rule 2; review K2)', async () => {
    const current = classification(f, { sourceType: 'WEG_STATEMENT_COST_LINE', sourcePosition: 1, taxCategory: 'WEG_SPENDING', treatment: 'CAPITALIZED' });
    const area = await show(
      {
        [`GET ${ONE}`]: repeat(3, () => json(200, current, { etag: `"${current.version}"` })),
        [HISTORY]: repeat(3, () => json(200, { items: [current] })),
      },
      { repair: { classificationId: CLASSIFICATION, origin: 'CLASSIFICATION', sourceType: 'WEG_STATEMENT_COST_LINE', sourcePosition: 1 } },
    );
    expect(area).toBeTruthy();
    click('Einordnen', repairCard());
    await screen.findByRole('list', { name: 'Verlauf der Einordnung' });
    await settle();
    click('Neu einordnen', repairCard());
    const panel = within(repairCard());
    expect(panel.getByLabelText<HTMLSelectElement>('Behandlung').value).toBe('CAPITALIZED');
    expect(panel.queryByLabelText('Einordnung zur 15 %-Prüfung')).toBeNull();
  });

  it.each([
    ['COUNTS', 'Zählt'],
    ['OPEN', 'Offen'],
  ])('VC-X-138 Teil 2: after „Zählt nicht“ with a reason, %s is sent without reason or evidence (review K2)', async (value, word) => {
    const { calls } = await openRepair(classification(f), { [create]: [() => json(201, classification(f))] });
    const panel = within(repairCard());
    click('Neu einordnen', repairCard());
    fireEvent.change(panel.getByLabelText('Behandlung'), { target: { value: 'CAPITALIZED' } });
    fireEvent.change(panel.getByLabelText('Einordnung zur 15 %-Prüfung'), { target: { value: 'EXCLUDED' } });
    fireEvent.change(panel.getByLabelText('Grund für „Zählt nicht“'), { target: { value: 'EXTENSION' } });
    fireEvent.change(panel.getByLabelText('Einordnung zur 15 %-Prüfung'), { target: { value } });
    click('Weiter');
    const dialog = screen.getByRole('dialog', { name: 'Posten neu einordnen?' });
    expect(dialog.textContent).toContain(`15 %-Prüfung: ${word}`);
    expect(dialog.textContent).not.toContain('Erweiterung');
    click('Ja, neu einordnen', dialog);
    await waitFor(() => expect(posts(calls, '/tax-classifications')).toHaveLength(1));
    const body = JSON.parse(posts(calls, '/tax-classifications')[0]?.body ?? '') as Record<string, unknown>;
    expect(body).toMatchObject({ treatment: 'CAPITALIZED', anschaffungsnaheTreatment: value });
    expect(body).not.toHaveProperty('anschaffungsnaheExclusionReason');
    expect(body).not.toHaveProperty('sourceReferences');
  });

  it('VC-X-138 Teil 2: the field is not offered on a line outside the Erhaltung lines', async () => {
    await openRepair(classification(f, { taxCategory: 'OTHER_EXPENSE' }));
    click('Neu einordnen', repairCard());
    expect(within(repairCard()).queryByLabelText('Einordnung zur 15 %-Prüfung')).toBeNull();
  });

  it('a superseded classification offers no review step (review K2 b)', async () => {
    await openRepair(classification(f, { reviewState: 'NEEDS_REVIEW', supersededBy: CLASSIFICATION_OLD, supersededAt: new Date('2026-03-01T09:00:00Z') }));
    for (const name of ['Einordnung bestätigen', 'Als vom Steuerberater bestätigt erfassen', 'Zur Prüfung markieren']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });
});

describe('acknowledging a change (rule 8; tests 6 and 7)', () => {
  it('„Zur Kenntnis nehmen“ sends auditRecordId, kind and expectedFingerprint byte for byte, with a key; the view read again', async () => {
    const { calls } = await show({ [`POST ${ACKS}`]: [() => json(201, acknowledgement(f))] }, { yearFlags: [changeFlag()] });
    const change = screen.getByRole('list', { name: 'Änderungen der Zuordnung' });
    expect(change.textContent).toContain('RENT_DUE_DAYS_AMENDED');
    expect(change.textContent).toContain(`von ${YEAR} nach ${YEAR + 1}`);
    expect(change.textContent).toContain('Noch nicht zur Kenntnis genommen');
    click('Zur Kenntnis nehmen', change);
    click('Weiter', change);
    expect(within(change).getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    fireEvent.change(within(change).getByLabelText('Grund'), { target: { value: 'Erklärung noch offen' } });
    click('Weiter', change);
    click('Ja, zur Kenntnis nehmen', change);
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    const sent = posts(calls, '/acknowledgements');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toBe(
      JSON.stringify({ auditRecordId: AUDIT_RECORD, kind: 'RENT_DUE_DAYS_AMENDED', expectedFingerprint: FINGERPRINT, reason: 'Erklärung noch offen' }),
    );
    expect(sent[0]?.headers.get('idempotency-key')).toMatch(/\S/);
    expect(sent[0]?.headers.get('if-match')).toBeNull();
  });

  it('the other three acknowledgeable flags offer it too, each entry sent as it comes: §58G with its kind, §58N without one (owner, 2026-12-26)', async () => {
    const cases = [
      { flag: partChangeFlag(), shown: 'LOAN_ALLOCATION_APPENDED_IN_PAST', moved: 'Anteil von', kind: { kind: 'LOAN_ALLOCATION_APPENDED_IN_PAST' } },
      { flag: ownershipStartFlag(), shown: 'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', moved: 'verschiebt keinen Posten', kind: {} },
    ];
    for (const c of cases) {
      const { calls } = await show({ [`POST ${ACKS}`]: [() => json(201, acknowledgement(f))] }, { yearFlags: [c.flag] });
      const change = screen.getByRole('list', { name: 'Änderungen der Zuordnung' });
      expect(change.textContent).toContain(c.shown);
      expect(change.textContent).toContain(c.moved);
      click('Zur Kenntnis nehmen', change);
      fireEvent.change(within(change).getByLabelText('Grund'), { target: { value: 'Gesehen' } });
      click('Weiter', change);
      click('Ja, zur Kenntnis nehmen', change);
      await waitFor(() => expect(posts(calls, '/acknowledgements')).toHaveLength(1));
      expect(posts(calls, '/acknowledgements')[0]?.body).toBe(
        JSON.stringify({ auditRecordId: AUDIT_RECORD, ...c.kind, expectedFingerprint: FINGERPRINT, reason: 'Gesehen' }),
      );
      cleanup();
    }
  });

  it('a 412 ATTRIBUTION_CHANGE_DIFFERS keeps the reason and reads the view again; an acknowledged entry offers nothing', async () => {
    const { calls } = await show(
      { [`POST ${ACKS}`]: [() => envelope(412, 'ATTRIBUTION_CHANGE_DIFFERS', { auditRecordId: AUDIT_RECORD, currentFingerprint: 'f'.repeat(64) })] },
      { yearFlags: [changeFlag()] },
    );
    const change = screen.getByRole('list', { name: 'Änderungen der Zuordnung' });
    click('Zur Kenntnis nehmen', change);
    fireEvent.change(within(change).getByLabelText('Grund'), { target: { value: 'Gesehen' } });
    click('Weiter', change);
    click('Ja, zur Kenntnis nehmen', change);
    await screen.findByText(/Die Änderung sieht inzwischen anders aus als angezeigt\./);
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    expect(within(change).getByLabelText<HTMLTextAreaElement>('Grund').value).toBe('Gesehen');
    cleanup();
    await show({}, { yearFlags: [changeFlag(true)] });
    const done = screen.getByRole('list', { name: 'Änderungen der Zuordnung' });
    expect(done.textContent).toContain('Zur Kenntnis genommen am 02.04.2026');
    expect(within(done).queryByRole('button', { name: 'Zur Kenntnis nehmen' })).toBeNull();
  });

  it('the acknowledgements of the year on request, „Zurücknehmen“ with If-Match and a reason', async () => {
    const { calls } = await show({
      [`GET ${ACKS}`]: [() => json(200, { items: [acknowledgement(f)] }), () => json(200, { items: [acknowledgement(f, { status: 'WITHDRAWN' })] })],
      [`POST ${ACKS}/${ACKNOWLEDGEMENT}/withdraw`]: [() => json(200, acknowledgement(f, { status: 'WITHDRAWN', version: 2 }))],
    });
    expect(calls.filter((c) => c.url.includes('/acknowledgements'))).toHaveLength(0);
    click('Kenntnisnahmen anzeigen');
    const list = await screen.findByRole('list', { name: 'Kenntnisnahmen' });
    expect(list.textContent).toContain('Erklärung noch nicht abgegeben (synthetisch)');
    click('Zurücknehmen', list);
    fireEvent.change(within(list).getByLabelText('Grund'), { target: { value: 'Irrtum' } });
    click('Weiter', list);
    click('Ja, zurücknehmen', list);
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    const sent = posts(calls, '/withdraw');
    expect([sent[0]?.headers.get('if-match'), JSON.parse(sent[0]?.body ?? '')]).toEqual(['"1"', { reason: 'Irrtum' }]);
    await waitFor(() => expect(screen.getByRole('list', { name: 'Kenntnisnahmen' }).textContent).toContain('Zurückgenommen'));
  });

  it('LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY links the tax confirmation in „Finanzierung“ (question 6)', async () => {
    const loanId = '9c4d8a7b-0e1f-4a23-9b45-7f8091a2b3c4';
    await show(
      {},
      {
        repair: {
          flags: [{ code: 'LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY', level: 'OPEN', details: { loanId, allocationSetId: 'set-1', confirmation: null } }],
        },
      },
    );
    const link = within(repairCard()).getByRole('link', { name: 'Zur steuerlichen Bestätigung der Zuordnung in „Finanzierung“' });
    expect(link.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/finanzierung/${loanId}/zuordnung`);
  });
});

describe('the drafts of „Steuern“ (mre-integration.md §47.3 rule 1, VC-X-140)', () => {
  it('a changed classification is a draft: a menu link asks „Entwurf verwerfen?“, „Weiter bearbeiten“ keeps it', async () => {
    await openRepair(classification(f));
    // The menu of the shell, with the App's Rückfrage (the area renders without the shell here).
    render(
      <nav aria-label="Hauptnavigation">
        <Link href={`/cockpit/r/${REALM_A}/finanzierung`}>Finanzierung</Link>
        <DraftQuestion />
      </nav>,
    );
    const panel = within(repairCard());
    click('Neu einordnen', repairCard());
    fireEvent.change(panel.getByLabelText('Behandlung'), { target: { value: 'DISTRIBUTED_82B' } });
    const before = window.location.pathname;
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('link', { name: 'Finanzierung' }));
    const dialog = await screen.findByRole('dialog', { name: 'Entwurf verwerfen?' });
    expect(window.location.pathname).toBe(before);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter bearbeiten' }));
    expect(panel.getByLabelText<HTMLSelectElement>('Behandlung').value).toBe('DISTRIBUTED_82B');
  });
});
