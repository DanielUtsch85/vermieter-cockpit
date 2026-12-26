// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { OwnerAllocationDto } from '../../api/acquisition-costs';
import type { AcquisitionDto } from '../../api/acquisitions';
import { envelope, json } from '../../api/fetch.test-support';
import { ACQ, ASSET, draft, OWN_BUYER, ownership, splitDto, splitOwner } from '../../erwerbe/fixtures.test-support';
import { KAI } from '../../financing/fixtures.test-support';
import { acquisitionPath, ownershipPath } from '../../routing';
import { page, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { erwerbeArea, ownershipReads } from './acquisitions.test-support';

/**
 * The tab „Verteilung je Eigentümer“ (VC-X-128 rule 9, decided question 1 variant B; test 8; edge cases 3, 4, 10 and 11;
 * mutation 11): every figure as sent, the line „Summe“ from `totals`, `PROVISIONAL` labelled, the movable parts per owner
 * read-only, and the two `409` answers in words. Synthetic data only.
 */

const GET = `GET /api/v1/acquisitions/${ACQ}`;
const SPLIT = `GET /api/v1/acquisitions/${ACQ}/owner-allocation`;
const HISTORY = `GET /api/v1/property-references/${PROPERTY}/ownerships`;
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const times = <T,>(n: number, answer: () => T) => Array.from({ length: n }, () => answer);
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\u00a0/g, ' ') ?? '';

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

function reads(split: () => Response, acquisition: AcquisitionDto = draft({ status: 'CONFIRMED' })) {
  return {
    [GET]: times(4, () => json(200, acquisition, { etag: `"${acquisition.version}"` })),
    [SPLIT]: times(2, split),
    [HISTORY]: ownershipReads(() => json(200, page([ownership()], { pageSize: 200 }))),
  };
}

async function tab(split: () => Response, acquisition?: AcquisitionDto) {
  const area = erwerbeArea(reads(split, acquisition), acquisitionPath(REALM_A, ACQ, 'verteilung'));
  await screen.findByRole('heading', { name: 'Verteilung je Eigentümer', level: 2 });
  await settle();
  return area;
}

/** The table's rows as lists of cell texts, header first. */
const table = () =>
  within(screen.getByRole('table', { name: 'Verteilung je Eigentümer' }))
    .getAllByRole('row')
    .map((row) => [...row.querySelectorAll('th, td')].map(text));

describe('the split per owner as sent (rule 9, test 8)', () => {
  it('per owner every column as sent, each cost category in the order of rule 15 and the line „Summe“ from totals; nothing summed here', async () => {
    const two: OwnerAllocationDto = splitDto({
      owners: [
        splitOwner({ costs: { NOTARY: eur('1500.00'), REAL_ESTATE_TRANSFER_TAX: eur('6000.00') }, costsTotal: eur('7500.00') }),
        splitOwner({
          ownerPartyId: KAI,
          ownershipId: OWN_BUYER.replace('d4', 'e4'),
          share: '1/2',
          shareBefore: '0',
          weight: '1/2',
          purchasePrice: eur('125000.00'),
          costs: { NOTARY: eur('1500.00'), REAL_ESTATE_TRANSFER_TAX: eur('6000.00') },
          // Not the sum of its parts on purpose: the cockpit shows what the server sends (mutation 4).
          costsTotal: eur('7499.99'),
        }),
      ],
      totals: {
        purchasePrice: eur('250000.00'),
        costs: { NOTARY: eur('3000.00'), REAL_ESTATE_TRANSFER_TAX: eur('12000.00') },
        costsTotal: eur('15000.00'),
        landAmount: eur('50000.00'),
        buildingAmount: eur('200000.00'),
        movableParts: [],
        totalAllocableAmount: eur('250000.00'),
      },
    });
    const { calls } = await tab(() => json(200, two));
    expect(table()).toEqual([
      ['Eigentümer', 'Anteil', 'Anteil vorher', 'Gewicht', 'Kaufpreis', 'Grunderwerbsteuer', 'Notar', 'Kosten gesamt', 'Boden', 'Gebäude', 'Summe aufteilbar'],
      ['Nora Nehmer', '1/2', '0', '1/2', '125.000,00 €', '6.000,00 €', '1.500,00 €', '7.500,00 €', '25.000,00 €', '100.000,00 €', '125.000,00 €'],
      ['Kai Kreditnehmer', '1/2', '0', '1/2', '125.000,00 €', '6.000,00 €', '1.500,00 €', '7.499,99 €', '25.000,00 €', '100.000,00 €', '125.000,00 €'],
      ['Summe', '', '', '', '250.000,00 €', '12.000,00 €', '3.000,00 €', '15.000,00 €', '50.000,00 €', '200.000,00 €', '250.000,00 €'],
    ]);
    expect(screen.queryByText(/Vorläufig/)).toBeNull();
    expect(callsOf(calls, SPLIT)).toHaveLength(1);
    expect(screen.getByText('Alle Beträge wie vom Server berechnet; das Cockpit verteilt nichts neu.')).toBeTruthy();
  });

  it('a further share bought by an owner (edge case 3) and a partial purchase (edge case 4): share before, weight as sent', async () => {
    await tab(() => json(200, splitDto({ owners: [splitOwner({ share: '3/4', shareBefore: '1/4', acquiredShare: '1/2', weight: '1/1' })] })));
    expect(table()[1]?.slice(0, 4)).toEqual(['Nora Nehmer', '3/4', '1/4', '1/1']);
  });

  it('`PROVISIONAL` carries its label (mutation 11); no allocation yet: Boden, Gebäude and Summe aufteilbar „nicht erfasst“', async () => {
    const provisional = splitDto({
      basis: 'PROVISIONAL',
      allocationId: null,
      owners: [splitOwner({ landAmount: null, buildingAmount: null, totalAllocableAmount: null })],
      totals: { ...splitDto().totals, landAmount: null, buildingAmount: null, totalAllocableAmount: null },
    });
    await tab(() => json(200, provisional), draft());
    expect(screen.getByText('Vorläufig: Der Erwerb ist noch nicht bestätigt; diese Verteilung ist eine Vorschau.')).toBeTruthy();
    expect(screen.getByText('Keine Aufteilung von Boden und Gebäude erfasst: Boden, Gebäude und Summe aufteilbar fehlen.')).toBeTruthy();
    expect(table()[1]?.slice(-3)).toEqual(['nicht erfasst', 'nicht erfasst', 'nicht erfasst']);
  });

  it('the movable parts per owner and in „Summe“, one column per position, named by their asset; read only (question 1 variant B)', async () => {
    const part = (amount: string) => ({ position: 1, depreciationAssetId: ASSET, amount: eur(amount) });
    await tab(() =>
      json(
        200,
        splitDto({
          owners: [splitOwner({ movableParts: [part('2500.00')] })],
          totals: { ...splitDto().totals, movableParts: [part('5000.00')] },
        }),
      ),
    );
    const rows = table();
    expect(rows[0]).toContain('Beweglicher Anteil 1');
    expect(rows[1]?.[rows[0]?.indexOf('Beweglicher Anteil 1') ?? -1]).toBe('2.500,00 €');
    expect(rows[2]?.[rows[0]?.indexOf('Beweglicher Anteil 1') ?? -1]).toBe('5.000,00 €');
    expect(text(screen.getByRole('list', { name: 'Bewegliche Anteile' }))).toBe(`Beweglicher Anteil 1: Wirtschaftsgut ${ASSET}`);
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('a cost category the cockpit does not know: its column after the known ones with its amount; an owner without a category „keine“; an unknown `basis` named (deviations c and d)', async () => {
    const unknown = 'SURVEYOR_FEE' as keyof OwnerAllocationDto['totals']['costs'];
    const odd: OwnerAllocationDto = splitDto({
      basis: 'ESTIMATED' as OwnerAllocationDto['basis'],
      owners: [
        splitOwner({ costs: { NOTARY: eur('1500.00'), [unknown]: eur('700.00') }, costsTotal: eur('2200.00') }),
        splitOwner({ ownerPartyId: KAI, ownershipId: OWN_BUYER.replace('d4', 'e4'), costs: { NOTARY: eur('1500.00') }, costsTotal: eur('1500.00') }),
      ],
      totals: { ...splitDto().totals, costs: { NOTARY: eur('3000.00'), [unknown]: eur('700.00') }, costsTotal: eur('3700.00') },
    });
    await tab(() => json(200, odd));
    const rows = table();
    const notary = rows[0]?.indexOf('Notar') ?? -1;
    const column = notary + 1;
    expect(rows[0]?.[column]).toContain('SURVEYOR_FEE');
    expect(rows[0]?.[column + 1]).toBe('Kosten gesamt');
    expect(rows.map((r) => r[column])).toEqual([rows[0]?.[column], '700,00 €', 'keine', '700,00 €']);
    expect(screen.getByText('Unbekannte Grundlage (ESTIMATED)')).toBeTruthy();
    expect(screen.queryByText(/Vorläufig/)).toBeNull();
  });

  it('the split is read only on its own tab: none on „Überblick“, exactly one on „Verteilung je Eigentümer“', async () => {
    const overview = erwerbeArea(
      reads(() => json(200, splitDto())),
      acquisitionPath(REALM_A, ACQ),
    );
    await screen.findByRole('link', { name: 'Verteilung je Eigentümer' });
    await settle();
    expect(callsOf(overview.calls, SPLIT)).toHaveLength(0);
    cleanup();
    const { calls } = await tab(() => json(200, splitDto()));
    expect(callsOf(calls, SPLIT)).toHaveLength(1);
  });

  it('the table scrolls inside its own box (edge case 11)', async () => {
    await tab(() => json(200, splitDto()));
    expect(screen.getByRole('group', { name: 'Verteilung je Eigentümer, scrollbar' }).className).toContain('overflow-x-auto');
  });
});

describe('the answers without a split (rule 9, edge case 10)', () => {
  it('`409 OWNERSHIP_BASIS_INCOMPLETE`: its violations in the words of rule 11, the rows linked, and the way to the tab „Eigentum“', async () => {
    const violations = [
      { code: 'OWNERSHIP_NOT_FROM_TRANSFER_DATE', ownershipId: OWN_BUYER, validFrom: '2026-03-01', transferDate: '2026-04-01' },
      { code: 'BUYER_WITHOUT_OWNERSHIP', partyId: KAI },
    ];
    erwerbeArea(
      reads(() => envelope(409, 'CONFLICT', { reason: 'OWNERSHIP_BASIS_INCOMPLETE', violations }), draft()),
      acquisitionPath(REALM_A, ACQ, 'verteilung'),
    );
    const reasons = await screen.findByRole('list', { name: 'Gründe' });
    await settle();
    expect([...reasons.querySelectorAll('li')].map((li) => li.getAttribute('data-code'))).toEqual([
      'OWNERSHIP_NOT_FROM_TRANSFER_DATE',
      'BUYER_WITHOUT_OWNERSHIP',
    ]);
    expect(text(reasons)).toContain('Die Eigentumszeile von Nora Nehmer beginnt am 01.03.2026, nicht am Übergang 01.04.2026.');
    expect(text(reasons)).toContain('Für Kai Kreditnehmer fehlt die Eigentumszeile.');
    expect(
      within(reasons)
        .getByRole('link', { name: `Eigentumszeile ${OWN_BUYER.slice(0, 8)}` })
        .getAttribute('href'),
    ).toBe(ownershipPath(REALM_A, PROPERTY));
    expect(screen.getByRole('link', { name: 'Zum Tab „Eigentum“' }).getAttribute('href')).toBe(acquisitionPath(REALM_A, ACQ, 'eigentum'));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('`409 ACQUISITION_CANCELLED`: „Storniert: keine Verteilung.“, no table', async () => {
    erwerbeArea(
      reads(() => envelope(409, 'CONFLICT', { reason: 'ACQUISITION_CANCELLED' }), draft({ status: 'CANCELLED' })),
      acquisitionPath(REALM_A, ACQ, 'verteilung'),
    );
    expect(await screen.findByText('Storniert: keine Verteilung.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('the tab is a link of the Acquisition, after „Aufteilung“', async () => {
    await tab(() => json(200, splitDto()));
    const tabs = screen.getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith(acquisitionPath(REALM_A, ACQ)));
    expect(tabs.map((l) => l.textContent).slice(-2)).toEqual(['Aufteilung', 'Verteilung je Eigentümer']);
    expect(tabs.at(-1)?.getAttribute('aria-current')).toBe('page');
  });
});
