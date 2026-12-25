// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AcquisitionDto } from '../../api/acquisitions';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { ACQ, draft, OWN_BUYER, OWN_OTHER, OWN_SELLER, ownership, sellerRow } from '../../erwerbe/fixtures.test-support';
import { KAI, NORA } from '../../financing/fixtures.test-support';
import { acquisitionPath, ownershipPath } from '../../routing';
import { page, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { erwerbeArea, ownershipReads } from './acquisitions.test-support';

/**
 * The Überblick of an Acquisition with its commands (VC-X-128 rules 4, 10–12; tests 3 and 9; mutations 1, 5, 9, 13):
 * „Übergang erfassen“, „Bestätigen“, „Eigentum an den Übergang angleichen“, „Stornieren“, each with a Rückfrage and its
 * refusals in words. Synthetic data only.
 */

const GET = `GET /api/v1/acquisitions/${ACQ}`;
const HISTORY = `GET /api/v1/property-references/${PROPERTY}/ownerships`;
const cmd = (tail: string) => `POST /api/v1/acquisitions/${ACQ}/${tail}`;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));
const reasons = () => within(screen.getByRole('list', { name: 'Gründe' })).getAllByRole('listitem');
const ROWS = [sellerRow({ validUntil: '2026-02-28' }), ownership({ validFrom: '2026-03-01' })];

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

const reads = (first: AcquisitionDto = draft(), again: AcquisitionDto = first) => ({
  [GET]: [() => json(200, first, { etag: `"${first.version}"` }), ...Array.from({ length: 6 }, () => () => json(200, again, { etag: `"${again.version}"` }))],
  [HISTORY]: ownershipReads(() => json(200, page(ROWS, { pageSize: 200 }))),
});

async function overview(routes: Record<string, (() => Response)[]>) {
  const area = erwerbeArea({ ...reads(), ...routes }, acquisitionPath(REALM_A, ACQ));
  await screen.findByRole('region', { name: 'Angaben zum Erwerb' });
  await settle();
  return area;
}

const value = (label: string) => {
  const dt = within(screen.getByRole('region', { name: 'Angaben zum Erwerb' })).getByText(label, { selector: 'dt' });
  return dt.nextElementSibling?.textContent;
};

describe('the header (rules 4 and 12, test 3)', () => {
  it('`transferDate` as „Eigentum ab“, the regime in words as sent, buyers and sellers by name, the property linking its ownership page', async () => {
    await overview(reads(draft({ economicTransferDate: '2026-04-01', transferDate: '2026-03-01', allocationRegime: 'ESTG_6F' })));
    expect(value('Eigentum ab')).toBe('01.03.2026');
    expect(value('Übergang von Besitz, Nutzen und Lasten')).toBe('01.04.2026');
    expect(value('Aufteilung')).toBe('Aufteilung nach § 6f EStG (Kaufvertrag ab 23.12.2026)');
    expect(value('Käufer')).toBe('Nora Nehmer');
    expect(value('Verkäufer')).toBe('Kai Kreditnehmer');
    expect(screen.getByRole('link', { name: 'Testhaus Wohnung 1' }).getAttribute('href')).toBe(ownershipPath(REALM_A, PROPERTY));
  });

  it('the flag of a late transfer with its level; the BFH regime; a CANCELLED Acquisition offers no command', async () => {
    const flags = [
      {
        code: 'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER',
        level: 'OPEN',
        details: { acquisitionId: ACQ, ownershipStart: '2026-03-01', economicTransferDate: '2026-04-01' },
      },
    ];
    await overview(reads(draft({ transferDate: '2026-03-01', flags } as Partial<AcquisitionDto>)));
    expect(within(screen.getByRole('list', { name: 'Hinweise' })).getByText(/01\.03\.2026.*01\.04\.2026/)).toBeTruthy();
    expect(value('Aufteilung')).toBe('Aufteilung nach der Rechtsprechung des BFH (Kaufvertrag bis 22.12.2026)');
    cleanup();
    await overview(reads(draft({ status: 'CANCELLED', economicTransferDate: null, cancelledAt: '2026-05-01T09:00:00.000Z', cancellationReason: 'Doppelt' })));
    expect(screen.getByText('Storniert: Dieser Erwerb ist nur noch lesbar.')).toBeTruthy();
    for (const name of ['Bestätigen', 'Stornieren', 'Übergang erfassen', 'Eigentum an den Übergang angleichen'])
      expect(screen.queryByRole('button', { name })).toBeNull();
  });
});

describe('„Übergang erfassen“ (§58N, rule 4)', () => {
  it('offered only while the date is null; the source required; the exact request with If-Match and a key; nothing before „Ja“', async () => {
    const { calls } = await overview({
      ...reads(draft({ economicTransferDate: null, transferDate: '2026-03-01' }), draft({ transferDate: '2026-03-01', version: 4 })),
      [cmd('economic-transfer-date')]: [() => json(200, draft({ transferDate: '2026-03-01', version: 4 }))],
    });
    click('Übergang erfassen');
    const panel = document.getElementById('erwerb-uebergang') as HTMLElement;
    type(/Übergang von Besitz, Nutzen und Lasten/, '2026-04-01');
    fireEvent.click(within(panel).getByRole('button', { name: 'Angaben prüfen' }));
    expect(within(panel).getByText('Mindestens eine Quelle ist Pflicht.')).toBeTruthy();
    type(/Quellen \(Pflicht/, 'Übergabeprotokoll (synthetisch)');
    fireEvent.click(within(panel).getByRole('button', { name: 'Angaben prüfen' }));
    expect(screen.getByRole('dialog', { name: 'Übergang jetzt erfassen?' }).textContent).toContain('01.04.2026 (danach nicht mehr änderbar)');
    expect(writes(calls)).toHaveLength(0);
    click('Ja, Übergang erfassen');
    await settle();
    await settle();
    expect(sent(calls, cmd('economic-transfer-date'))).toEqual([
      { ifMatch: '"3"', key: 'key-1', body: { economicTransferDate: '2026-04-01', sourceReferences: ['Übergabeprotokoll (synthetisch)'] } },
    ]);
    expect(screen.queryByRole('button', { name: 'Übergang erfassen' })).toBeNull();
  });

  it('BEFORE_CONTRACT_DATE and TRANSFER_DATE_ALREADY_SET in words; a 412 keeps the draft and offers „Aktuellen Stand laden“', async () => {
    await overview({
      ...reads(draft({ economicTransferDate: null })),
      [cmd('economic-transfer-date')]: [
        () => envelope(422, 'BEFORE_CONTRACT_DATE', { contractDate: '2026-03-01' }),
        () => envelope(409, 'CONFLICT', { reason: 'TRANSFER_DATE_ALREADY_SET', economicTransferDate: '2026-04-01' }),
        () => envelope(412, 'PRECONDITION_FAILED'),
      ],
    });
    click('Übergang erfassen');
    type(/Übergang von Besitz, Nutzen und Lasten/, '2026-02-01');
    type(/Quellen \(Pflicht/, 'Protokoll');
    const send = async () => {
      click('Angaben prüfen');
      click('Ja, Übergang erfassen');
      await settle();
    };
    await send();
    expect(screen.getByText('Übergang nicht erfasst. Der Übergang liegt vor dem Vertrag vom 01.03.2026.')).toBeTruthy();
    type(/Notizen/, 'a');
    await send();
    expect(screen.getByText('Übergang nicht erfasst. Der Übergang ist bereits erfasst (01.04.2026); er wird nie geändert.')).toBeTruthy();
    type(/Notizen/, 'b');
    await send();
    expect(screen.getByRole('button', { name: 'Aktuellen Stand laden' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/Übergang von Besitz, Nutzen und Lasten/).value).toBe('2026-02-01');
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Notizen/).value).toBe('b');
  });
});

/** Every code of rule 11 with the words the line must carry (mutation 5: a code dropped or shown without its details). */
const VIOLATIONS: readonly [Record<string, unknown>, RegExp][] = [
  [{ code: 'TRANSFER_DATE_MISSING', contractDate: '2026-03-01' }, /Übergang von Besitz, Nutzen und Lasten ist nicht erfasst/],
  [{ code: 'BUYER_INACTIVE', partyId: NORA }, /Nora Nehmer ist deaktiviert/],
  [
    { code: 'OWNERSHIP_NOT_FROM_TRANSFER_DATE', ownershipId: OWN_BUYER, validFrom: '2026-03-01', transferDate: '2026-04-01' },
    /Nora Nehmer beginnt am 01\.03\.2026, nicht am Übergang 01\.04\.2026/,
  ],
  [{ code: 'OWNER_NOT_A_BUYER', ownershipId: OWN_OTHER, ownerPartyId: KAI }, /Kai Kreditnehmer ist kein Käufer/],
  [{ code: 'BUYER_WITHOUT_OWNERSHIP', partyId: NORA }, /Für Nora Nehmer fehlt die Eigentumszeile/],
  [{ code: 'BUYER_SHARE_NOT_INCREASED', partyId: NORA, shareBefore: '1/2', share: '1/2' }, /Nora Nehmer steigt am Übergang nicht \(1\/2 → 1\/2\)/],
  [
    { code: 'SHARE_SUM_MISMATCH', expected: '1/1', actual: '1/2', byBuyer: [{ partyId: NORA, shareBefore: '0/1', share: '1/2', acquired: '1/2' }] },
    /laut Erwerb 1\/1, laut Eigentumszeilen 1\/2\. Nora Nehmer: 0\/1 → 1\/2, erworben 1\/2/,
  ],
  [{ code: 'OWNERSHIP_INCOMPLETE', date: '2026-04-01', shareSum: '1/2' }, /Am 01\.04\.2026 ist das Eigentum nicht vollständig \(1\/2\)/],
  [
    { code: 'SELLER_SHARE_CHANGED_BEFORE_TRANSFER', partyId: KAI, shareOnContractEve: '1/1', shareOnTransferEve: '0/1' },
    /Kai Kreditnehmer hält am Tag vor dem Übergang 0\/1, vor dem Vertrag 1\/1/,
  ],
];

describe('„Bestätigen“ (§28.1, rules 10 and 11, test 3)', () => {
  it('the Rückfrage names the transfer and the rows of this Acquisition; the request with If-Match and `{}`; nothing before „Ja“', async () => {
    const { calls } = await overview({
      ...reads(draft(), draft({ status: 'CONFIRMED', version: 4 })),
      [cmd('confirm')]: [() => json(200, draft({ status: 'CONFIRMED', version: 4 }))],
    });
    click('Bestätigen');
    const ask = screen.getByRole('dialog', { name: 'Erwerb jetzt bestätigen?' });
    expect(ask.textContent).toContain('Übergang: 01.04.2026');
    expect(within(ask).getByRole('list', { name: 'Eigentumszeilen' }).textContent).toBe('Nora Nehmer: Anteil 1/1 ab 01.03.2026');
    expect(writes(calls)).toHaveLength(0);
    click('Ja, bestätigen');
    await settle();
    expect(sent(calls, cmd('confirm'))).toEqual([{ ifMatch: '"3"', key: null, body: {} }]);
  });

  it('CONFIRMATION_BLOCKED: every code of rule 11 in words with its details and row links, an unknown code as „Unbekannter Grund“ (mutation 5)', async () => {
    const violations = [...VIOLATIONS.map(([v]) => v), { code: 'NEW_RULE', partyId: NORA }];
    await overview({ ...reads(draft({ economicTransferDate: null })), [cmd('confirm')]: [() => envelope(422, 'CONFIRMATION_BLOCKED', { violations })] });
    click('Bestätigen');
    click('Ja, bestätigen');
    await settle();
    expect(screen.getByText('Nicht bestätigt. Die Voraussetzungen der Bestätigung sind nicht erfüllt:')).toBeTruthy();
    const items = reasons();
    expect(items.map((li) => li.getAttribute('data-code'))).toEqual([...VIOLATIONS.map(([v]) => v['code']), 'NEW_RULE']);
    VIOLATIONS.forEach(([, words], i) => expect(items[i]?.textContent, String(i)).toMatch(words));
    expect(items.at(-1)?.textContent).toBe(`Unbekannter Grund (NEW_RULE): partyId: ${NORA}`);
    // The rows a violation names link the ownership page; the missing transfer points to its command.
    expect(
      within(items[2] as HTMLElement)
        .getByRole('link', { name: `Eigentumszeile ${OWN_BUYER.slice(0, 8)}` })
        .getAttribute('href'),
    ).toBe(ownershipPath(REALM_A, PROPERTY));
    expect(
      within(items[0] as HTMLElement)
        .getByRole('link', { name: 'Übergang erfassen' })
        .getAttribute('href'),
    ).toBe('#erwerb-uebergang');
  });

  it('a 200 without a change says „Bereits so erfasst.“; a 412 offers „Aktuellen Stand laden“', async () => {
    await overview({ [cmd('confirm')]: [() => json(200, draft()), () => envelope(412, 'PRECONDITION_FAILED')] });
    click('Bestätigen');
    click('Ja, bestätigen');
    expect(await screen.findByText('Bereits so erfasst.')).toBeTruthy();
    click('Bestätigen');
    click('Ja, bestätigen');
    expect(await screen.findByRole('button', { name: 'Aktuellen Stand laden' })).toBeTruthy();
  });
});

/** The seven codes of `blockedBy` (§58Q), each with the words, dates and the row link it must carry (mutation 13). */
const BLOCKERS: readonly [Record<string, unknown>, RegExp, string | undefined][] = [
  [{ code: 'SELLER_KEEPS_PART', ownershipId: OWN_SELLER }, /Kai Kreditnehmer behält nach dem Vertrag einen Anteil/, OWN_SELLER],
  [
    { code: 'SELLER_ROW_IN_GAP', ownershipId: OWN_SELLER, validFrom: '2026-03-15' },
    /Kai Kreditnehmer hat eine Eigentumszeile ab 15\.03\.2026, zwischen Vertrag und Übergang/,
    OWN_SELLER,
  ],
  [
    { code: 'BUYER_ROW_ENDS_BEFORE_TRANSFER', ownershipId: OWN_BUYER, validUntil: '2026-03-20' },
    /von Nora Nehmer endet am 20\.03\.2026, vor dem Übergang/,
    OWN_BUYER,
  ],
  [{ code: 'BUYER_PREDECESSOR_NOT_ADJACENT', partyId: NORA }, /frühere Eigentumszeile von Nora Nehmer endet nicht am Tag vor dem Vertrag/, undefined],
  [{ code: 'OVERLAPPING_OWNERSHIP', ownershipId: OWN_SELLER }, /würde eine Eigentumszeile die Zeile von Kai Kreditnehmer überschneiden/, OWN_SELLER],
  [{ code: 'OWNERSHIP_TOTAL_EXCEEDS_ONE', date: '2026-03-10', shareSum: '3/2' }, /Summe der Anteile am 10\.03\.2026 bei 3\/2, über 1\/1/, undefined],
  [
    { code: 'CONFIRMATION_REQUIREMENTS', violations: [{ code: 'BUYER_WITHOUT_OWNERSHIP', partyId: NORA }] },
    /Voraussetzungen der Bestätigung am Übergang nicht erfüllt/,
    undefined,
  ],
];

const LATE = draft({ economicTransferDate: '2026-04-01', transferDate: '2026-03-01' });

async function align(answer: () => Response) {
  const area = await overview({ ...reads(LATE), [cmd('align-ownerships-to-transfer')]: [answer] });
  click('Eigentum an den Übergang angleichen');
  type(/Quellen \(Pflicht/, 'Übergabeprotokoll');
  click('Angaben prüfen');
  click('Ja, angleichen');
  await settle();
  return area;
}

describe('„Eigentum an den Übergang angleichen“ (§58Q, rule 4, test 3)', () => {
  it('offered only where it applies: a late transfer not aligned yet; never while the dates agree, after aligning or without a transfer', async () => {
    for (const a of [
      draft(),
      draft({ economicTransferDate: null, transferDate: '2026-03-01' }),
      draft({ transferDate: '2026-03-01', ownershipAlignedAt: '2026-04-02T09:00:00.000Z' }),
    ]) {
      await overview(reads(a));
      expect(screen.queryByRole('button', { name: 'Eigentum an den Übergang angleichen' })).toBeNull();
      cleanup();
    }
    await overview(reads(LATE));
    expect(screen.getByRole('button', { name: 'Eigentum an den Übergang angleichen' })).toBeTruthy();
  });

  it('the request with If-Match and a key, the sources required, the answer read again', async () => {
    const { calls } = await align(() =>
      json(200, { acquisition: draft({ version: 4 }), extended: [], moved: [], completeness: 'COMPLETE', shareSum: '1/1' }, { etag: '"4"' }),
    );
    expect(sent(calls, cmd('align-ownerships-to-transfer'))).toEqual([{ ifMatch: '"3"', key: 'key-1', body: { sourceReferences: ['Übergabeprotokoll'] } }]);
    expect(callsOf(calls, GET).length).toBeGreaterThan(1);
  });

  it('OWNERSHIPS_ALREADY_ALIGNED with the date as sent', async () => {
    await align(() =>
      envelope(409, 'CONFLICT', { reason: 'OWNERSHIPS_ALREADY_ALIGNED', ownershipStart: '2026-04-01', ownershipAlignedAt: '2026-04-02T09:00:00.000Z' }),
    );
    expect(screen.getByText('Nicht angeglichen. Die Eigentumszeilen sind bereits an den Übergang angeglichen (Eigentum ab 01.04.2026).')).toBeTruthy();
  });

  const NOT_APPLICABLE: Readonly<Record<string, string>> = {
    TRANSFER_DATE_NOT_RECORDED: 'nur für einen nachträglich erfassten Übergang',
    TRANSFER_ON_CONTRACT_DATE: 'am Tag des Vertrags; es gibt nichts anzugleichen',
    CONFIRMED_FROM_TRANSFER: 'bereits mit Eigentum ab dem Übergang bestätigt',
    NO_SELLER_ROW: 'Kein Verkäufer hat eine Eigentumszeile, die am Tag vor dem Vertrag endet',
    SOMETHING_NEW: 'Unbekannter Grund (SOMETHING_NEW)',
  };
  it.each(Object.keys(NOT_APPLICABLE))('OWNERSHIP_EXTENSION_NOT_APPLICABLE %s with its own text, never another reason’s (mutation 13)', async (reason) => {
    await align(() => envelope(422, 'OWNERSHIP_EXTENSION_NOT_APPLICABLE', { reason }));
    const text = screen.getByText(/^Nicht angeglichen\./).textContent ?? '';
    expect(text).toContain(NOT_APPLICABLE[reason]);
    expect(Object.entries(NOT_APPLICABLE).filter(([other, words]) => other !== reason && text.includes(words))).toEqual([]);
  });

  it.each(BLOCKERS.map((b) => [b[0]['code'], ...b] as const))(
    'OWNERSHIP_EXTENSION_BLOCKED with %s alone: its text, dates and link',
    async (_code, blocker, words, link) => {
      await align(() => envelope(422, 'OWNERSHIP_EXTENSION_BLOCKED', { blockedBy: [blocker] }));
      expect(screen.getByText('Nicht angeglichen. Eine spätere Angabe beruht auf den bisherigen Daten der Eigentumszeilen:')).toBeTruthy();
      const first = reasons()[0] as HTMLElement;
      expect(first.getAttribute('data-code')).toBe(blocker['code']);
      expect(first.textContent).toMatch(words);
      if (link !== undefined)
        expect(
          within(first)
            .getByRole('link', { name: `Eigentumszeile ${link.slice(0, 8)}` })
            .getAttribute('href'),
        ).toBe(ownershipPath(REALM_A, PROPERTY));
      else expect(within(first).queryByRole('link')).toBeNull();
    },
  );

  it('all seven at once and an unknown code: one line each in order; CONFIRMATION_REQUIREMENTS lists its violations in the words of rule 11', async () => {
    await align(() =>
      envelope(422, 'OWNERSHIP_EXTENSION_BLOCKED', { blockedBy: [...BLOCKERS.map(([b]) => b), { code: 'FUTURE_BLOCKER', ownershipId: OWN_OTHER }] }),
    );
    const codes = reasons().map((li) => li.getAttribute('data-code'));
    expect(codes).toEqual([...BLOCKERS.map(([b]) => b['code']), 'BUYER_WITHOUT_OWNERSHIP', 'FUTURE_BLOCKER']);
    expect(reasons()[7]?.textContent).toBe('Für Nora Nehmer fehlt die Eigentumszeile.');
    expect(reasons()[8]?.textContent).toBe(`Unbekannter Grund (FUTURE_BLOCKER): ownershipId: ${OWN_OTHER}`);
  });
});

describe('„Stornieren“ (§27.1, rule 10)', () => {
  it('the reason required (mutation 9); the request with If-Match and the reason; nothing before „Ja“', async () => {
    const { calls } = await overview({
      ...reads(draft(), draft({ status: 'CANCELLED', version: 4 })),
      [cmd('cancel')]: [() => json(200, draft({ status: 'CANCELLED', version: 4, cancellationReason: 'Doppelt angelegt' }))],
    });
    click('Stornieren');
    click('Weiter');
    expect(screen.queryByRole('dialog')).toBeNull();
    type('Grund', '   ');
    click('Weiter');
    expect(screen.queryByRole('dialog')).toBeNull();
    type('Grund', 'Doppelt angelegt');
    click('Weiter');
    expect(writes(calls)).toHaveLength(0);
    click('Ja, stornieren');
    await settle();
    expect(sent(calls, cmd('cancel'))).toEqual([{ ifMatch: '"3"', key: null, body: { reason: 'Doppelt angelegt' } }]);
  });

  it('ACQUISITION_HAS_VALID_OWNERSHIPS names the rows with links to the ownership page', async () => {
    await overview({
      [cmd('cancel')]: [() => envelope(409, 'CONFLICT', { reason: 'ACQUISITION_HAS_VALID_OWNERSHIPS', ownershipIds: [OWN_BUYER, OWN_OTHER] })],
    });
    click('Stornieren');
    type('Grund', 'Falsch');
    click('Weiter');
    click('Ja, stornieren');
    await settle();
    expect(screen.getByText('Nicht storniert. Zuerst die Eigentumszeilen dieses Erwerbs ungültig setzen.')).toBeTruthy();
    const links = within(screen.getByRole('list', { name: 'Gründe' })).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      [`Eigentumszeile ${OWN_BUYER.slice(0, 8)}`, ownershipPath(REALM_A, PROPERTY)],
      [`Eigentumszeile ${OWN_OTHER.slice(0, 8)}`, ownershipPath(REALM_A, PROPERTY)],
    ]);
  });

  it('an unknown 409 reason and an unknown 422 code say „Unbekannter Grund“', async () => {
    await overview({ [cmd('cancel')]: [() => envelope(409, 'CONFLICT', { reason: 'NEW_REASON' }), () => envelope(422, 'NEW_CODE')] });
    click('Stornieren');
    type('Grund', 'Falsch');
    click('Weiter');
    click('Ja, stornieren');
    await settle();
    expect(screen.getByText('Nicht storniert: Unbekannter Grund (NEW_REASON). Bitte die Seite neu laden.')).toBeTruthy();
    type('Grund', 'Falsch 2');
    click('Weiter');
    click('Ja, stornieren');
    await settle();
    expect(screen.getByText('Nicht storniert: Unbekannter Grund (NEW_CODE).')).toBeTruthy();
  });
});
