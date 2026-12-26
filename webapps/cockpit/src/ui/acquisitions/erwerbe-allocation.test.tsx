// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LandBuildingAllocationDto, LandBuildingAllocationsDto } from '../../api/acquisition-costs';
import type { AcquisitionDto } from '../../api/acquisitions';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { ACQ, ALLOC, ALLOC_OLD, allocationDto, ASSET, draft } from '../../erwerbe/fixtures.test-support';
import { NORA } from '../../financing/fixtures.test-support';
import { acquisitionPath } from '../../routing';
import { page, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { erwerbeArea, ownershipReads } from './acquisitions.test-support';

/**
 * The tab „Aufteilung“ (VC-X-128 rules 8 and 12, decided question 1 variant B; tests 7 and 9; edge cases 8 and 9; mutations
 * 3, 4, 10, 12): the current allocation and every flag as sent, the movable parts read-only, the history with its links,
 * and „Neue Aufteilung erfassen“ with `supersedes`, the parts carried over and every refusal of §27.3. Synthetic data only.
 */

const GET = `GET /api/v1/acquisitions/${ACQ}`;
const LIST = `GET /api/v1/acquisitions/${ACQ}/land-building-allocations`;
const CREATE = `POST /api/v1/acquisitions/${ACQ}/land-building-allocation`;
const HISTORY = `GET /api/v1/property-references/${PROPERTY}/ownerships`;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sent = (calls: Call[]) =>
  callsOf(calls, CREATE).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));
const current = () => screen.getByRole('article', { name: 'Aktuelle Aufteilung von Boden und Gebäude' });
const value = (scope: HTMLElement, label: string) =>
  within(scope)
    .getByText(label, { selector: 'dt' })
    .nextElementSibling?.textContent?.replace(/\u00a0/g, ' ');
const eur = (amount: string) => ({ amount, currency: 'EUR' });

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

const times = <T,>(n: number, answer: () => T) => Array.from({ length: n }, () => answer);
const listOf = (now: LandBuildingAllocationDto | null, older: readonly LandBuildingAllocationDto[] = []): LandBuildingAllocationsDto => ({
  current: now,
  items: [...(now === null ? [] : [now]), ...older],
});

function reads(list: LandBuildingAllocationsDto, again: LandBuildingAllocationsDto = list, acquisition: AcquisitionDto = draft()) {
  return {
    [GET]: times(6, () => json(200, acquisition, { etag: `"${acquisition.version}"` })),
    [LIST]: [() => json(200, list), ...times(6, () => json(200, again))],
    [HISTORY]: ownershipReads(() => json(200, page([], { pageSize: 200 }))),
  };
}

async function tab(routes: Record<string, (() => Response)[]>) {
  const area = erwerbeArea(routes, acquisitionPath(REALM_A, ACQ, 'aufteilung'));
  await screen.findByRole('region', { name: 'Aktuelle Aufteilung' });
  await settle();
  return area;
}

const PART = { depreciationAssetId: ASSET, amount: eur('5000.00'), remainingUsefulLifeMonths: 54, remainingUsefulLifeBasis: 'Gutachten Küche (synthetisch)' };

function fill(values: { total: string; land: string; building: string; method?: string }) {
  click('Neue Aufteilung erfassen');
  type('Gesamtbetrag', values.total);
  type('Boden', values.land);
  type('Gebäude', values.building);
  fireEvent.change(screen.getByLabelText('Methode'), { target: { value: values.method ?? 'APPRAISAL' } });
}

describe('the allocation as sent (rules 8 and 12, test 7)', () => {
  it('every field, the shares rounded for display only, the comparison and the reason; land 0 shown as sent (edge case 8)', async () => {
    const comparison = {
      method: 'BMF_TOOL',
      landValue: eur('60000.00'),
      buildingValue: eur('190000.00'),
      sourceReferences: ['Arbeitshilfe (synthetisch)'],
      landShare: '0.2400',
      deviation: '0.0400',
      relativeDeviation: '0.1667',
      direction: 'LAND_SHARE_LOWER',
    };
    await tab(
      reads(
        listOf(
          allocationDto({
            advisorPartyId: NORA,
            reviewState: 'NEEDS_REVIEW',
            comparison,
            deviationReason: 'Lage (synthetisch)',
            allocationRegime: 'ESTG_6F',
          } as Partial<LandBuildingAllocationDto>),
        ),
      ),
    );
    expect(value(current(), 'Regel')).toBe('Aufteilung nach § 6f EStG (Kaufvertrag ab 23.12.2026)');
    expect(value(current(), 'Boden')).toBe('50.000,00 € (Anteil 0,2000, gerundet, nur zur Anzeige)');
    expect(value(current(), 'Gebäude')).toBe('200.000,00 € (Anteil 0,8000, gerundet, nur zur Anzeige)');
    expect(value(current(), 'Methode')).toBe('Kaufvertrag');
    expect(value(current(), 'Prüfstand')).toBe('zu prüfen');
    expect(value(current(), 'gilt ab')).toBe('01.04.2026');
    expect(value(current(), 'Berater')).toBe('Nora Nehmer');
    expect(value(current(), 'Begründung')).toBe('Lage (synthetisch)');
    const compared = within(current()).getByRole('list', { name: 'Vergleich' });
    expect(within(compared).getByText('Methode: Arbeitshilfe des BMF')).toBeTruthy();
    expect(within(compared).getByText('Abweichung: 0,0400 (relativ 0,1667), Bodenanteil niedriger als im Vergleich')).toBeTruthy();
    cleanup();
    await tab(reads(listOf(allocationDto({ landAmount: eur('0.00'), buildingAmount: eur('250000.00'), landShare: '0.0000', buildingShare: '1.0000' }))));
    expect(value(current(), 'Boden')).toBe('0,00 € (Anteil 0,0000, gerundet, nur zur Anzeige)');
  });

  it('every flag with its level; the § 6f hints informative, never in error or warning colour (rule 12; mutation 10)', async () => {
    const deviates = (level: string, closedBy: string | null) => ({
      code: 'ALLOCATION_DEVIATES_FROM_COMPARISON',
      level,
      details: { allocationLandShare: '0.2000', comparisonLandShare: '0.3500', direction: 'LAND_SHARE_LOWER', threshold: '0.10', closedBy },
    });
    const flags = [
      deviates('OPEN', null),
      deviates('INFORMATIVE', 'DEVIATION_REASON'),
      deviates('INFORMATIVE', 'ADVISOR_CONFIRMED'),
      { code: 'ALLOCATION_PLAUSIBILITY_NOT_CHECKED', level: 'INFORMATIVE', details: { method: 'PURCHASE_CONTRACT' } },
      { code: 'ALLOCATION_CONTRACT_SPLIT_ESTG_6F', level: 'INFORMATIVE', details: { contractDate: '2027-01-10' } },
      {
        code: 'ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F',
        level: 'INFORMATIVE',
        details: { threshold: '0.10', deviation: '0.1500', direction: 'LAND_SHARE_LOWER' },
      },
    ];
    await tab(reads(listOf(allocationDto({ flags } as Partial<LandBuildingAllocationDto>))));
    const items = within(within(current()).getByRole('list', { name: 'Hinweise' })).getAllByRole('listitem');
    expect(items.map((li) => li.dataset['code'])).toEqual(flags.map((f) => f.code));
    const text = items.map((li) => li.textContent ?? '');
    expect(text[0]).toMatch(/Bodenanteil 0,2000 gegenüber 0,3500.*Schwelle 10 Prozentpunkte\): offen\.$/);
    expect(text[1]).toMatch(/: erledigt durch Begründung\.$/);
    expect(text[2]).toMatch(/: erledigt: vom Berater bestätigt\.$/);
    expect(text[3]).toBe('Nicht auf Plausibilität geprüft: Ohne Vergleich wird eine Aufteilung nach Kaufvertrag nicht geprüft (informativ).');
    expect(text[4]).toBe(
      'Kaufvertrag ab dem 23.12.2026: Nach § 6f Abs. 1 EStG ist die Aufteilung im Kaufvertrag der Besteuerung zugrunde zu legen, sofern sie die realen Wertverhältnisse nicht in grundsätzlicher Weise verfehlt und wirtschaftlich haltbar erscheint. DE prüft das nicht.',
    );
    expect(text[5]).toMatch(
      /^Kaufvertrag ab dem 23\.12\.2026: Die Aufteilung weicht um mindestens 10 Prozentpunkte von der BMF-Arbeitshilfe ab\. Nach § 6f Abs\. 3 Satz 2 und 3 EStG/,
    );
    const tone = (li: HTMLElement) => li.firstElementChild?.className ?? '';
    expect(tone(items[0] as HTMLElement)).toMatch(/warning/);
    for (const li of items.slice(1)) {
      expect(tone(li)).toMatch(/border-info-text/);
      expect(tone(li)).not.toMatch(/danger|warning/);
    }
  });

  it('the movable parts read-only (question 1, variant B); the history newest first, each superseded one naming its successor', async () => {
    const now = allocationDto({ movableParts: [PART], supersedesId: ALLOC_OLD, createdAt: '2026-05-01T09:00:00.000Z' });
    const old = allocationDto({
      allocationId: ALLOC_OLD,
      current: false,
      supersededAt: '2026-05-01T09:00:00.000Z',
      supersededById: ALLOC,
      createdAt: '2026-04-03T09:00:00.000Z',
    });
    const older = allocationDto({
      allocationId: ASSET,
      current: false,
      supersededById: ALLOC_OLD,
      supersededAt: '2026-04-03T09:00:00.000Z',
      createdAt: '2026-04-01T09:00:00.000Z',
    });
    await tab(reads(listOf(now, [older, old])));
    const parts = within(current()).getByRole('list', { name: 'Bewegliche Anteile' });
    expect(parts.textContent?.replace(/\u00a0/g, ' ')).toBe(
      `1. Wirtschaftsgut ${ASSET}: 5.000,00 €, Restnutzungsdauer 4 Jahre 6 Monate (Gutachten Küche (synthetisch))`,
    );
    expect(within(current()).getByText('Bewegliche Anteile werden über die API erfasst; die AfA-Oberfläche ist zurückgestellt.')).toBeTruthy();
    const history = within(screen.getByRole('list', { name: 'Frühere Aufteilungen' })).getAllByRole('article');
    expect(history.map((x) => x.id)).toEqual([`aufteilung-${ALLOC_OLD}`, `aufteilung-${ASSET}`]);
    const link = within(history[0] as HTMLElement).getByRole('link', { name: /^die Aufteilung vom / });
    expect(link.getAttribute('href')).toBe(`#aufteilung-${ALLOC}`);
    expect(within(history[0] as HTMLElement).getByText(/^ersetzt am 01\.05\.2026/)).toBeTruthy();
  });
});

describe('„Neue Aufteilung erfassen“ (rule 8, test 7 and 9; mutations 3, 4 and 12)', () => {
  it('the first: `supersedes` null, no If-Match, one key; nothing summed before sending, nothing before „Ja“', async () => {
    const { calls } = await tab({ ...reads(listOf(null)), [CREATE]: [() => json(201, allocationDto())] });
    expect(screen.getByText('Keine Aufteilung erfasst.')).toBeTruthy();
    // 50.000 + 150.000 ≠ 250.000: the cockpit sends it; ALLOCATION_SUM_MISMATCH is the backend's.
    fill({ total: '250.000,00', land: '50.000,00', building: '150.000,00', method: 'PURCHASE_CONTRACT' });
    click('Angaben prüfen');
    expect(screen.getByText('Ersetzt keine Aufteilung.')).toBeTruthy();
    expect(callsOf(calls, CREATE)).toEqual([]);
    click('Ja, Aufteilung erfassen');
    await settle();
    expect(sent(calls)).toEqual([
      {
        ifMatch: null,
        key: 'key-1',
        body: {
          totalAllocableAmount: eur('250000.00'),
          landAmount: eur('50000.00'),
          buildingAmount: eur('150000.00'),
          method: 'PURCHASE_CONTRACT',
          reviewState: 'UNREVIEWED',
          supersedes: null,
        },
      },
    ]);
  });

  it('a correction: `supersedes` the current id and its movable parts carried over unchanged, named in the Rückfrage', async () => {
    const { calls } = await tab({
      ...reads(listOf(allocationDto({ movableParts: [PART], supersedesId: ALLOC_OLD }))),
      [CREATE]: [() => json(201, allocationDto())],
    });
    fill({ total: '250.000,00', land: '40.000,00', building: '205.000,00' });
    expect(
      within(screen.getByRole('form', { name: 'Neue Aufteilung erfassen' })).getByText('Die beweglichen Anteile werden unverändert übernommen.'),
    ).toBeTruthy();
    click('Angaben prüfen');
    expect(screen.getByText('Die beweglichen Anteile werden unverändert übernommen (1).')).toBeTruthy();
    click('Ja, Aufteilung erfassen');
    await settle();
    expect(sent(calls)[0]?.body).toEqual({
      totalAllocableAmount: eur('250000.00'),
      landAmount: eur('40000.00'),
      buildingAmount: eur('205000.00'),
      method: 'APPRAISAL',
      reviewState: 'UNREVIEWED',
      supersedes: ALLOC,
      movableParts: [PART],
    });
  });

  it('the reason only with a comparison; the comparison needs a source; gilt ab and Berater as chosen', async () => {
    const { calls } = await tab({ ...reads(listOf(allocationDto())), [CREATE]: [() => json(201, allocationDto())] });
    fill({ total: '250000', land: '60000', building: '190000' });
    expect(screen.queryByLabelText('Begründung (optional)')).toBeNull();
    fireEvent.change(screen.getByLabelText('Prüfstand'), { target: { value: 'CONFIRMED' } });
    type('gilt ab (optional)', '2026-05-01');
    fireEvent.change(screen.getByLabelText('Berater (optional)'), { target: { value: NORA } });
    fireEvent.click(screen.getByLabelText('Vergleich angeben'));
    fireEvent.change(screen.getByLabelText('Methode des Vergleichs'), { target: { value: 'MARKET_VALUE' } });
    type('Wert des Bodens', '70000');
    type('Wert des Gebäudes', '180000');
    type('Begründung (optional)', 'Lage (synthetisch)');
    click('Angaben prüfen');
    expect(screen.getByText('Mindestens eine Quelle des Vergleichs ist Pflicht.')).toBeTruthy();
    type('Quellen des Vergleichs (Pflicht, eine je Zeile)', 'Gutachterausschuss (synthetisch)');
    click('Angaben prüfen');
    click('Ja, Aufteilung erfassen');
    await settle();
    expect(sent(calls)[0]?.body).toEqual({
      totalAllocableAmount: eur('250000.00'),
      landAmount: eur('60000.00'),
      buildingAmount: eur('190000.00'),
      method: 'APPRAISAL',
      reviewState: 'CONFIRMED',
      effectiveDate: '2026-05-01',
      advisorPartyId: NORA,
      supersedes: ALLOC,
      comparison: {
        method: 'MARKET_VALUE',
        landValue: eur('70000.00'),
        buildingValue: eur('180000.00'),
        sourceReferences: ['Gutachterausschuss (synthetisch)'],
      },
      deviationReason: 'Lage (synthetisch)',
    });
  });

  it('`409 CURRENT_ALLOCATION_CHANGED` keeps the draft with „Aktuellen Stand laden“; the next send names the new current with a new key', async () => {
    const newer = allocationDto({ allocationId: ALLOC_OLD, movableParts: [PART] });
    const { calls } = await tab({
      ...reads(listOf(allocationDto()), listOf(newer, [allocationDto({ current: false, supersededById: ALLOC_OLD })])),
      [CREATE]: [() => envelope(409, 'CONFLICT', { reason: 'CURRENT_ALLOCATION_CHANGED', currentAllocationId: ALLOC_OLD }), () => json(201, allocationDto())],
    });
    fill({ total: '250000', land: '45000', building: '205000' });
    click('Angaben prüfen');
    click('Ja, Aufteilung erfassen');
    expect(await screen.findByText(/Keine Aufteilung erfasst\. Die aktuelle Aufteilung wurde inzwischen ersetzt\./)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Boden').value).toBe('45000');
    click('Aktuellen Stand laden');
    await within(current()).findByRole('list', { name: 'Bewegliche Anteile' });
    expect(screen.getByLabelText<HTMLInputElement>('Boden').value).toBe('45000');
    click('Angaben prüfen');
    click('Ja, Aufteilung erfassen');
    await settle();
    const [first, second] = sent(calls);
    expect(first).toMatchObject({ key: 'key-1', body: { supersedes: ALLOC } });
    expect(second).toMatchObject({ key: 'key-2', body: { supersedes: ALLOC_OLD, movableParts: [PART] } });
  });

  it('`REVIEW_STATE_NOT_ALLOWED` in German; `ALLOCATION_SUM_MISMATCH` at „Gesamtbetrag“', async () => {
    await tab({
      ...reads(listOf(allocationDto())),
      [CREATE]: [
        () =>
          envelope(422, 'REVIEW_STATE_NOT_ALLOWED', {
            field: 'reviewState',
            reviewState: 'ADVISOR_CONFIRMED',
            hint: 'An advisor-confirmed allocation needs no reason.',
          }),
        () => envelope(400, 'VALIDATION_FAILED', { fields: [{ field: 'totalAllocableAmount', code: 'ALLOCATION_SUM_MISMATCH' }] }),
      ],
    });
    fill({ total: '250000', land: '50000', building: '190000' });
    click('Angaben prüfen');
    click('Ja, Aufteilung erfassen');
    expect(
      await screen.findByText(
        'Keine Aufteilung erfasst. Eine vom Berater bestätigte Aufteilung braucht keine Begründung: Prüfstand „bestätigt“ wählen oder die Begründung weglassen.',
      ),
    ).toBeTruthy();
    click('Angaben prüfen');
    click('Ja, Aufteilung erfassen');
    await screen.findByText(/Vom Server abgelehnt: Boden, Gebäude/);
    const total = screen.getByLabelText('Gesamtbetrag');
    expect(document.getElementById(`${total.id}-fehler`)?.textContent).toBe(
      'Vom Server abgelehnt: Boden, Gebäude und bewegliche Anteile ergeben zusammen nicht den Gesamtbetrag.',
    );
  });

  it('a CANCELLED Acquisition offers no new allocation (edge case 10)', async () => {
    await tab(reads(listOf(allocationDto()), undefined, draft({ status: 'CANCELLED' })));
    expect(screen.getByText('Storniert: Die Aufteilungen bleiben lesbar und zählen nicht.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Neue Aufteilung erfassen' })).toBeNull();
  });
});
