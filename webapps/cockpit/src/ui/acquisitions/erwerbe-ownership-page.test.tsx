// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { json, type Call } from '../../api/fetch.test-support';
import type { OwnershipDto } from '../../api/ownerships';
import { ACQ, dayOf, OWN_BUYER, OWN_SELLER, ownership, sellerRow } from '../../erwerbe/fixtures.test-support';
import { KAI, NORA } from '../../financing/fixtures.test-support';
import { acquisitionPath, ownershipPath } from '../../routing';
import { page, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { erwerbeArea, ownershipReads } from './acquisitions.test-support';

/**
 * The ownership page of a property (VC-X-128 rule 6, decided question 3; test 5): the Stichtag in the URL and in the
 * request (`asOf`), `completeness` and the sum as sent, the history paged with `VOID` marked and the Acquisition linked,
 * and the commands outside a purchase, never with an `acquisitionId`. Synthetic data only.
 */

const OWNERSHIPS = `GET /api/v1/property-references/${PROPERTY}/ownerships`;
const CREATE = 'POST /api/v1/ownerships';
const CHANGE = `POST /api/v1/property-references/${PROPERTY}/ownership-changes`;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const queryOf = (call: Call) => Object.fromEntries(new URL(call.url, 'https://x').searchParams);
const body = (calls: Call[], route: string) => callsOf(calls, route).map((call) => JSON.parse(call.body ?? 'null') as unknown);

const ROWS: readonly OwnershipDto[] = [
  sellerRow({ validUntil: '2026-03-31' }),
  ownership({ validFrom: '2026-04-01' }),
  ownership({ ownershipId: 'f6a7b8c9-d0e1-4f2a-8b3c-5d6e7f809a1b', status: 'VOID', voidReason: 'Falsch', voidedAt: '2026-04-02T09:00:00.000Z' }),
];

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function open(path: string, routes: Record<string, (() => Response)[]> = {}, total = ROWS.length) {
  const area = erwerbeArea(
    {
      [OWNERSHIPS]: ownershipReads((query) => {
        const asOf = query.get('asOf');
        if (asOf !== null)
          return json(
            200,
            dayOf(asOf, asOf >= '2026-04-01' ? [ROWS[1] as OwnershipDto] : [], {
              completeness: asOf >= '2026-04-01' ? 'COMPLETE' : 'INCOMPLETE',
              shareSum: asOf >= '2026-04-01' ? '1/1' : '0/1',
            }),
          );
        return json(200, page(ROWS, { page: Number(query.get('page')), pageSize: 50, total }));
      }),
      ...routes,
    },
    path,
  );
  await screen.findByRole('region', { name: /^Eigentum am Stichtag/ });
  await settle();
  return area;
}

const history = () => screen.getByRole('region', { name: 'Alle Eigentumszeilen' });

describe('the ownership page (rule 6, test 5)', () => {
  it('without `stichtag` the day is today in Berlin, sent as `asOf`; `completeness` and `shareSum` as sent', async () => {
    const { calls } = await open(ownershipPath(REALM_A, PROPERTY));
    const days = callsOf(calls, OWNERSHIPS)
      .map(queryOf)
      .filter((q) => q['asOf'] !== undefined);
    expect(days).toEqual([{ asOf: '2026-06-15' }]);
    const region = screen.getByRole('region', { name: 'Eigentum am Stichtag 15.06.2026' });
    expect(region.textContent).toContain('vollständig, Summe der Anteile 1/1');
    expect(within(region).getByText('Nora Nehmer')).toBeTruthy();
  });

  it('the Stichtag of the URL is the request; choosing another day puts it into the URL', async () => {
    const { calls } = await open(ownershipPath(REALM_A, PROPERTY, '2026-03-15'));
    expect(
      callsOf(calls, OWNERSHIPS)
        .map(queryOf)
        .filter((q) => q['asOf'] !== undefined),
    ).toEqual([{ asOf: '2026-03-15' }]);
    expect(screen.getByRole('region', { name: 'Eigentum am Stichtag 15.03.2026' }).textContent).toContain('unvollständig, Summe der Anteile 0/1');
    type('Stichtag', '2026-05-01');
    click('Anzeigen');
    await settle();
    expect(window.location.search).toBe('?stichtag=2026-05-01');
    expect(
      callsOf(calls, OWNERSHIPS)
        .map(queryOf)
        .filter((q) => q['asOf'] !== undefined)
        .at(-1),
    ).toEqual({ asOf: '2026-05-01' });
  });

  it('the history paged by 50 with the page in the URL; a VOID row marked „ungültig“; a row’s Acquisition linked', async () => {
    const { calls } = await open(`${ownershipPath(REALM_A, PROPERTY, '2026-06-15')}&seite=2`, {}, 120);
    expect(
      callsOf(calls, OWNERSHIPS)
        .map(queryOf)
        .filter((q) => q['asOf'] === undefined),
    ).toEqual([{ page: '2', pageSize: '50' }]);
    expect(screen.getByText('Seite 2 von 3 · 120 Zeilen')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Nächste Seite' }).getAttribute('href')).toBe(`${ownershipPath(REALM_A, PROPERTY, '2026-06-15')}&seite=3`);
    expect(screen.getByRole('link', { name: 'Vorherige Seite' }).getAttribute('href')).toBe(ownershipPath(REALM_A, PROPERTY, '2026-06-15'));
    const rows = [...history().querySelectorAll('tr[data-ownership]')];
    expect(rows.map((tr) => tr.querySelector('[data-label="Status"]')?.textContent)).toEqual(['gültig', 'gültig', 'ungültig']);
    expect((rows[2] as HTMLElement).className).toContain('text-muted');
    expect(
      within(rows[1] as HTMLElement)
        .getByRole('link', { name: `Erwerb ${ACQ.slice(0, 8)}` })
        .getAttribute('href'),
    ).toBe(acquisitionPath(REALM_A, ACQ));
    expect((rows[0] as HTMLElement).querySelector('[data-label="Erwerb"]')?.textContent).toBe('–');
    // A VOID row offers no command.
    expect(within(rows[2] as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('„Eigentum erfassen“ without acquisitionId; nothing before „Ja“', async () => {
    const { calls } = await open(ownershipPath(REALM_A, PROPERTY), {
      [CREATE]: [() => json(201, ownership({ ownerPartyId: KAI, acquisitionId: null, share: '1/2' }))],
    });
    click('Eigentum erfassen');
    type('Eigentümer', KAI);
    type('Anteil (z. B. 1/2)', '1/2');
    type('von', '2027-01-01');
    type(/Quellen/, 'Erbschein (synthetisch)');
    click('Angaben prüfen');
    expect(screen.getByRole('dialog', { name: 'Eigentum jetzt erfassen?' }).textContent).toContain('Kai Kreditnehmer: Anteil 1/2 ab 01.01.2027, ohne Erwerb.');
    expect(callsOf(calls, CREATE)).toHaveLength(0);
    click('Ja, Eigentum erfassen');
    await settle();
    const [sent] = body(calls, CREATE) as Record<string, unknown>[];
    expect(sent).toEqual({
      propertyReferenceId: PROPERTY,
      ownerPartyId: KAI,
      share: '1/2',
      validFrom: '2027-01-01',
      sourceReferences: ['Erbschein (synthetisch)'],
    });
    expect(sent).not.toHaveProperty('acquisitionId');
    expect(callsOf(calls, CREATE)[0]?.headers.get('idempotency-key')).toBe('key-1');
  });

  it('„Eigentumswechsel erfassen“ on the Stichtag with acquisitionId null; the rows of the day before closable, none pre-ticked; free new rows', async () => {
    const result = {
      propertyReferenceId: PROPERTY,
      effectiveDate: '2026-06-15',
      reason: 'Schenkung',
      closed: [],
      created: [],
      completeness: 'COMPLETE',
      shareSum: '1/1',
    };
    const { calls } = await open(ownershipPath(REALM_A, PROPERTY, '2026-06-15'), { [CHANGE]: [() => json(201, result)] });
    click('Eigentumswechsel erfassen');
    expect(screen.getByText('Wirksam am 15.06.2026; beendete Zeilen enden am Tag davor.')).toBeTruthy();
    const close = screen.getByLabelText<HTMLInputElement>(/Nora Nehmer, Anteil 1\/1, ab 01\.04\.2026/);
    expect(close.checked).toBe(false);
    fireEvent.click(close);
    type('Eigentümer 1', KAI);
    type('Anteil von Kai Kreditnehmer', '1/1');
    type('Grund', 'Schenkung');
    click('Angaben prüfen');
    click('Ja, Eigentumswechsel erfassen');
    await settle();
    expect(body(calls, CHANGE)).toEqual([
      { effectiveDate: '2026-06-15', reason: 'Schenkung', close: [OWN_BUYER], create: [{ ownerPartyId: KAI, share: '1/1' }], acquisitionId: null },
    ]);
    expect(OWN_SELLER).not.toBe(NORA);
  });

  it('„Beenden“ and „Ungültig setzen“ of a history row with If-Match; no Acquisition is read', async () => {
    const VOID = `POST /api/v1/ownerships/${OWN_SELLER}/void`;
    const { calls } = await open(ownershipPath(REALM_A, PROPERTY), { [VOID]: [() => json(200, sellerRow({ status: 'VOID', version: 2 }))] });
    const first = history().querySelector(`tr[data-ownership="${OWN_SELLER}"]`) as HTMLElement;
    expect(within(first).getByRole('button', { name: 'Beenden' })).toBeTruthy();
    fireEvent.click(within(first).getByRole('button', { name: 'Ungültig setzen' }));
    type('Grund', 'Doppelt');
    click('Weiter');
    click(/^Ja, ungültig setzen/);
    await settle();
    expect(callsOf(calls, VOID).map((c) => [c.headers.get('if-match'), c.body])).toEqual([['"1"', JSON.stringify({ reason: 'Doppelt' })]]);
    expect(calls.some((c) => c.url.includes('/acquisitions'))).toBe(false);
  });
});
