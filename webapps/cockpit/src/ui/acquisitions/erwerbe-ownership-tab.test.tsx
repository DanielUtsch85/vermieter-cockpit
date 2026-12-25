// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AcquisitionDto } from '../../api/acquisitions';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import type { OwnershipDto } from '../../api/ownerships';
import { ACQ, ACQ_2, dayOf, draft, OWN_BUYER, OWN_OTHER, OWN_SELLER, ownership, sellerRow } from '../../erwerbe/fixtures.test-support';
import { KAI, NORA } from '../../financing/fixtures.test-support';
import { acquisitionPath, ownershipPath } from '../../routing';
import { page, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { erwerbeArea, ownershipReads } from './acquisitions.test-support';

/**
 * The tab „Eigentum“ of an Acquisition (VC-X-128 rule 5, decided question 4; test 4; mutations 6, 7, 14): this
 * Acquisition's rows from the whole history (read page by page), the day before and the day of the transfer, the
 * ownership change on the transfer date with this `acquisitionId`, „Beenden“ and „Ungültig setzen“. Synthetic data only.
 */

const GET = `GET /api/v1/acquisitions/${ACQ}`;
const OWNERSHIPS = `GET /api/v1/property-references/${PROPERTY}/ownerships`;
const CHANGE = `POST /api/v1/property-references/${PROPERTY}/ownership-changes`;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const queryOf = (call: Call) => Object.fromEntries(new URL(call.url, 'https://x').searchParams);
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));

/** Kai holds the whole property until the sale; Nora's row of this draft; a third row of another Acquisition on page 2. */
const SELLER = sellerRow();
const BUYER = ownership({ validFrom: '2026-04-01' });
const ELSEWHERE = ownership({ ownershipId: OWN_OTHER, acquisitionId: ACQ_2, validFrom: '2019-01-01', validUntil: '2019-12-31' });

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

/** The history in pages of `perPage` (as `total` says), the day before (2026-03-31) and the day of the transfer. */
function ownershipAnswers(history: readonly OwnershipDto[], perPage = 200) {
  return ownershipReads((query) => {
    const asOf = query.get('asOf');
    if (asOf === '2026-03-31') return json(200, dayOf(asOf, [SELLER]));
    if (asOf !== null) return json(200, dayOf(asOf, [], { completeness: 'NONE' }));
    const n = Number(query.get('page'));
    return json(200, page(history.slice((n - 1) * perPage, n * perPage), { page: n, pageSize: 200, total: history.length }));
  });
}

async function tab(
  a: AcquisitionDto = draft(),
  history: readonly OwnershipDto[] = [SELLER, BUYER],
  routes: Record<string, (() => Response)[]> = {},
  perPage = 200,
) {
  const area = erwerbeArea(
    {
      [GET]: Array.from({ length: 6 }, () => () => json(200, a, { etag: `"${a.version}"` })),
      [OWNERSHIPS]: ownershipAnswers(history, perPage),
      ...routes,
    },
    acquisitionPath(REALM_A, ACQ, 'eigentum'),
  );
  await screen.findByRole('region', { name: 'Eigentumszeilen dieses Erwerbs' });
  await settle();
  await settle();
  return area;
}

const ownRows = () =>
  [...screen.getByRole('region', { name: 'Eigentumszeilen dieses Erwerbs' }).querySelectorAll('tr[data-ownership]')].map((tr) =>
    tr.getAttribute('data-ownership'),
  );

describe('the rows of this Acquisition (rule 5, test 4)', () => {
  it('the history read page by page with pageSize 200 until the last; a row of this Acquisition on page 2 is shown (mutation 14)', async () => {
    // 201 rows: 200 of other Acquisitions on page 1, this Acquisition's row alone on page 2.
    const filler = Array.from({ length: 200 }, (_, i) =>
      ownership({ ownershipId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, acquisitionId: ACQ_2 }),
    );
    const { calls } = await tab(draft(), [...filler, BUYER]);
    const history = callsOf(calls, OWNERSHIPS)
      .map(queryOf)
      .filter((q) => q['asOf'] === undefined);
    expect(history).toEqual([
      { page: '1', pageSize: '200' },
      { page: '2', pageSize: '200' },
    ]);
    expect(ownRows()).toEqual([OWN_BUYER]);
  });

  it('the day before and the day of the transfer read with `asOf`, with `completeness` and the sum as sent', async () => {
    const { calls } = await tab();
    const days = callsOf(calls, OWNERSHIPS)
      .map(queryOf)
      .map((q) => q['asOf'])
      .filter((d) => d !== undefined);
    expect(new Set(days)).toEqual(new Set(['2026-03-31', '2026-04-01']));
    const eve = screen.getByRole('region', { name: 'Am Tag vor dem Übergang (31.03.2026)' });
    expect(eve.textContent).toContain('Stichtag 31.03.2026: vollständig, Summe der Anteile 1/1');
    expect(within(eve).getByText('Kai Kreditnehmer')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Am Übergang (01.04.2026)' }).textContent).toContain('kein Eigentum erfasst, Summe der Anteile 0/1');
    expect(screen.getByRole('link', { name: 'Alle Eigentumszeilen des Objekts' }).getAttribute('href')).toBe(ownershipPath(REALM_A, PROPERTY));
  });

  it('without a transfer date the tab says so and offers no change', async () => {
    await tab(draft({ economicTransferDate: null, transferDate: '2026-03-01' }));
    expect(screen.getByText('Der Übergang von Besitz, Nutzen und Lasten ist nicht erfasst; zuerst „Übergang erfassen“ im Überblick.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Eigentumswechsel erfassen' })).toBeNull();
  });
});

describe('„Eigentumswechsel erfassen“ (§26.2, rule 5, test 4)', () => {
  it('on the transfer date with this acquisitionId, the sellers’ rows of the day before pre-ticked, shares as entered (mutation 6)', async () => {
    const result = {
      propertyReferenceId: PROPERTY,
      effectiveDate: '2026-04-01',
      reason: 'Kauf',
      closed: [],
      created: [],
      completeness: 'COMPLETE',
      shareSum: '1/1',
    };
    const { calls } = await tab(draft(), [SELLER], { [CHANGE]: [() => json(201, result)] });
    click('Eigentumswechsel erfassen');
    expect(screen.getByText('Wirksam am 01.04.2026; beendete Zeilen enden am Tag davor.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/Kai Kreditnehmer, Anteil 1\/1, ab 01\.01\.2020/).checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Anteil von Nora Nehmer').value).toBe('');
    type('Anteil von Nora Nehmer', ' 2/2 ');
    type('Grund', 'Kauf');
    click('Angaben prüfen');
    const ask = screen.getByRole('dialog', { name: 'Eigentumswechsel jetzt erfassen?' });
    expect(ask.textContent).toContain('Endet am Tag vor dem 01.04.2026: Kai Kreditnehmer, Anteil 1/1');
    expect(ask.textContent).toContain('Neu ab 01.04.2026: Nora Nehmer, Anteil 2/2');
    expect(writes(calls)).toHaveLength(0);
    click('Ja, Eigentumswechsel erfassen');
    await settle();
    expect(sent(calls, CHANGE)).toEqual([
      {
        ifMatch: null,
        key: 'key-1',
        body: { effectiveDate: '2026-04-01', reason: 'Kauf', close: [OWN_SELLER], create: [{ ownerPartyId: NORA, share: '2/2' }], acquisitionId: ACQ },
      },
    ]);
  });

  it('a seller’s row can be unticked; a 200 replay says „Bereits so erfasst.“', async () => {
    const result = {
      propertyReferenceId: PROPERTY,
      effectiveDate: '2026-04-01',
      reason: 'Kauf',
      closed: [],
      created: [],
      completeness: 'COMPLETE',
      shareSum: '1/1',
    };
    const { calls } = await tab(draft(), [SELLER], { [CHANGE]: [() => json(200, result)] });
    click('Eigentumswechsel erfassen');
    fireEvent.click(screen.getByLabelText(/Kai Kreditnehmer, Anteil 1\/1/));
    type('Anteil von Nora Nehmer', '1/1');
    type('Grund', 'Kauf');
    click('Angaben prüfen');
    click('Ja, Eigentumswechsel erfassen');
    expect(await screen.findByText('Bereits so erfasst.')).toBeTruthy();
    expect((sent(calls, CHANGE)[0]?.body as { close: unknown }).close).toEqual([]);
  });

  it.each([
    [envelope(422, 'OWNERSHIP_TOTAL_EXCEEDS_ONE', { date: '2026-04-01', shareSum: '2/1' }), 'Die Summe der Anteile läge am 01.04.2026 bei 2/1, über 1/1.', []],
    [
      envelope(422, 'OWNERSHIP_INCOMPLETE', { date: '2026-04-01', shareSum: '1/2' }),
      'Das Eigentum war am 01.04.2026 vollständig und wäre es danach nicht mehr (1/2).',
      [],
    ],
    [
      envelope(422, 'OVERLAPPING_OWNERSHIP', { ownershipId: OWN_OTHER }),
      'Die Person hat für dieses Objekt schon eine Eigentumszeile, die sich mit dieser überschneidet.',
      [OWN_OTHER],
    ],
    [envelope(422, 'INVALID_OWNERSHIP', { ownershipId: OWN_SELLER, reason: 'ALREADY_ENDED' }), 'Die Eigentumszeile ist schon beendet.', [OWN_SELLER]],
    [envelope(422, 'PARTY_INACTIVE', { partyId: KAI }), 'Eine genannte Person ist nicht aktiv; nur aktive Personen sind wählbar.', []],
    [envelope(422, 'ACQUISITION_NOT_DRAFT'), 'Nur ein Erwerb im Entwurf nimmt neue Eigentumszeilen auf.', []],
  ] as const)('a §26 refusal with its rows: %#', async (answer, text, rows) => {
    await tab(draft(), [SELLER], { [CHANGE]: [() => answer] });
    click('Eigentumswechsel erfassen');
    type('Anteil von Nora Nehmer', '1/1');
    type('Grund', 'Kauf');
    click('Angaben prüfen');
    click('Ja, Eigentumswechsel erfassen');
    await settle();
    expect(screen.getByText(`Kein Eigentumswechsel erfasst. ${text}`)).toBeTruthy();
    const links = screen.queryByRole('list', { name: 'Gründe' });
    expect(
      links === null
        ? []
        : within(links)
            .getAllByRole('link')
            .map((a) => a.textContent),
    ).toEqual(rows.map((id) => `Eigentumszeile ${id.slice(0, 8)}`));
  });

  it('a CONFIRMED or CANCELLED Acquisition offers no change', async () => {
    await tab(draft({ status: 'CONFIRMED' }));
    expect(screen.queryByRole('button', { name: 'Eigentumswechsel erfassen' })).toBeNull();
    cleanup();
    await tab(draft({ status: 'CANCELLED' }));
    expect(screen.queryByRole('button', { name: 'Eigentumswechsel erfassen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Beenden' })).toBeNull();
  });
});

describe('„Beenden“ and „Ungültig setzen“ per row (rule 5)', () => {
  it('„Ungültig setzen“ is not offered on a row of a CONFIRMED Acquisition, „Beenden“ is (mutation 7)', async () => {
    await tab(draft({ status: 'CONFIRMED' }));
    const row = screen.getByRole('region', { name: 'Eigentumszeilen dieses Erwerbs' });
    expect(within(row).getByRole('button', { name: 'Beenden' })).toBeTruthy();
    expect(within(row).queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
    cleanup();
    await tab(draft());
    expect(within(screen.getByRole('region', { name: 'Eigentumszeilen dieses Erwerbs' })).getByRole('button', { name: 'Ungültig setzen' })).toBeTruthy();
  });

  it('„Ungültig setzen“ with the row’s version as If-Match and the reason required (mutation 9); „Beenden“ with the last day', async () => {
    const VOID = `POST /api/v1/ownerships/${OWN_BUYER}/void`;
    const CLOSE = `POST /api/v1/ownerships/${OWN_BUYER}/close`;
    const { calls } = await tab(draft(), [SELLER, BUYER], {
      [VOID]: [() => json(200, ownership({ validFrom: '2026-04-01', status: 'VOID', version: 3 }))],
      [CLOSE]: [() => json(200, ownership({ validFrom: '2026-04-01', validUntil: '2026-06-30', version: 3 }))],
    });
    const region = screen.getByRole('region', { name: 'Eigentumszeilen dieses Erwerbs' });
    fireEvent.click(within(region).getByRole('button', { name: 'Ungültig setzen' }));
    click('Weiter');
    expect(screen.queryByRole('dialog')).toBeNull();
    type('Grund', 'Falsch erfasst');
    click('Weiter');
    expect(writes(calls)).toHaveLength(0);
    click(/^Ja, ungültig setzen/);
    await settle();
    expect(sent(calls, VOID)).toEqual([{ ifMatch: '"2"', key: null, body: { reason: 'Falsch erfasst' } }]);
    fireEvent.click(within(region).getByRole('button', { name: 'Beenden' }));
    type('Letzter Tag', '2026-06-30');
    click('Weiter');
    expect(screen.getByRole('dialog', { name: 'Eigentumszeile von Nora Nehmer beenden?' }).textContent).toContain('endet am 30.06.2026');
    click('Ja, beenden');
    await settle();
    expect(sent(calls, CLOSE)).toEqual([{ ifMatch: '"2"', key: null, body: { validUntil: '2026-06-30' } }]);
  });

  it('a void on a confirmed Acquisition refused by the server (409 ACQUISITION_CONFIRMED) in words', async () => {
    const VOID = `POST /api/v1/ownerships/${OWN_BUYER}/void`;
    await tab(draft(), [SELLER, BUYER], { [VOID]: [() => envelope(409, 'CONFLICT', { reason: 'ACQUISITION_CONFIRMED' })] });
    fireEvent.click(within(screen.getByRole('region', { name: 'Eigentumszeilen dieses Erwerbs' })).getByRole('button', { name: 'Ungültig setzen' }));
    type('Grund', 'Falsch');
    click('Weiter');
    click(/^Ja, ungültig setzen/);
    await settle();
    expect(screen.getByText(/Der Erwerb ist bestätigt; eine Eigentumszeile dazu wird beendet, nicht ungültig gesetzt\./)).toBeTruthy();
    expect(ELSEWHERE.acquisitionId).toBe(ACQ_2);
  });
});
