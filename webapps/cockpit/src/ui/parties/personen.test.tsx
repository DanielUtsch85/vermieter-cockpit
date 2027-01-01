// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import type { PartyWithUsesDto } from '../../api/parties';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { newPartyPath, parseRoute, partyPath } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { PartiesArea } from './PartiesArea';

/**
 * „Personen“ (api-design §19.2 test 9, VC-X-167; Entscheidung des Projektinhabers, 2027-01-01): the list with its texts,
 * the filters in the URL, create, rename with `412`, „Ungültig setzen“ only for a Party not in use, the `409
 * PARTY_IN_USE` text with the reload, and the MRE sentence. Synthetic data.
 */

const P1 = '5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const P2 = '6b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e';
const P3 = '7c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e6f';
const LIST = 'GET /api/v1/parties';
const GET = `GET /api/v1/parties/${P1}`;
const AMEND = `POST /api/v1/parties/${P1}/amend`;
const DEACTIVATE = `POST /api/v1/parties/${P1}/deactivate`;
const LIST_PATH = `/cockpit/r/${REALM_A}/personen`;
const MRE_SENTENCE = 'Mieter aus MRE erscheinen hier nicht; sie werden in MRE gepflegt.';

function party(overrides: Record<string, unknown> = {}): PartyWithUsesDto {
  return {
    partyId: P1,
    mreRealmId: REALM_A,
    partyType: 'PERSON',
    displayName: 'Nora Testperson',
    firstName: 'Nora',
    lastName: 'Testperson',
    email: null,
    phone: null,
    status: 'ACTIVE',
    deactivatedAt: null,
    deactivationReason: null,
    createdAt: '2026-05-01T08:00:00.000Z',
    version: 3,
    uses: { roles: [], inUse: false },
    ...overrides,
  };
}

const queryOf = (call: Call | undefined) => Object.fromEntries(new URL(call?.url ?? '', 'https://cockpit.internal').searchParams);
const bodyOf = (call: Call | undefined) => JSON.parse(call?.body ?? 'null') as unknown;

function Routed(props: { readonly client: ReturnType<typeof createDeClient>; readonly newKey: () => string }) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  const area = route.kind === 'area' ? route : undefined;
  return (
    <PartiesArea
      client={props.client}
      realmId={REALM_A}
      epoch={1}
      partyId={area?.partyId}
      newParty={area?.newParty === true}
      search={search}
      newKey={props.newKey}
    />
  );
}

function personen(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch(routes);
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  let keys = 0;
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} newKey={() => `key-${(keys += 1)}`} />
    </QueryClientProvider>,
  );
  return { calls };
}

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the list (rule 3)', () => {
  it('asks for ACTIVE by default; shows Name, Art, Verwendung with the four roles in order, „—“ and „ungültig“; the MRE sentence', async () => {
    const { calls } = personen(
      {
        [LIST]: [
          () =>
            json(
              200,
              page([
                party({ uses: { roles: ['LENDER', 'BORROWER', 'WEG_ADMINISTRATOR', 'OWNER'], inUse: true } }),
                party({
                  partyId: P2,
                  partyType: 'ORGANIZATION',
                  displayName: 'Testbank Nord eG',
                  firstName: undefined,
                  lastName: undefined,
                  legalName: 'Testbank Nord eG',
                  uses: { roles: [], inUse: true },
                }),
                party({ partyId: P3, displayName: 'Alt Testperson', status: 'INACTIVE', uses: { roles: ['OWNER'], inUse: true } }),
              ]),
            ),
        ],
      },
      LIST_PATH,
    );
    const table = await screen.findByRole('table');
    await settle();
    expect(queryOf(callsOf(calls, LIST)[0])).toEqual({ status: 'ACTIVE', page: '1', pageSize: '50' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Name', 'Art', 'Verwendung']);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      'Nora TestpersonPersonDarlehensgeber, Darlehensnehmer, Verwalter, Eigentümer',
      // Edge case 1: used only elsewhere, „—“ in the list.
      'Testbank Nord eGOrganisation—',
      'Alt TestpersonungültigPersonEigentümer',
    ]);
    expect(within(table).getByRole('link', { name: 'Person Nora Testperson öffnen' }).getAttribute('href')).toBe(partyPath(REALM_A, P1));
    expect(screen.getByRole('link', { name: 'Person anlegen' }).getAttribute('href')).toBe(newPartyPath(REALM_A));
    // Mutation 5: the sentence of the decided basis.
    expect(screen.getByText(MRE_SENTENCE)).toBeTruthy();
  });

  it('the filters are in the URL and in the request: name, Art, status; „Alle, auch ungültige“ asks without a status', async () => {
    const { calls } = personen(
      { [LIST]: [() => json(200, page([])), () => json(200, page([]))] },
      `${LIST_PATH}?name=Nord&partyType=ORGANIZATION&status=INACTIVE`,
    );
    await screen.findByText('Keine Person passt zu diesen Filtern.');
    expect(queryOf(callsOf(calls, LIST)[0])).toEqual({ name: 'Nord', partyType: 'ORGANIZATION', status: 'INACTIVE', page: '1', pageSize: '50' });
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Nord');
    expect(screen.getByLabelText<HTMLSelectElement>('Art').value).toBe('ORGANIZATION');
    expect(screen.getByRole('link', { name: 'Filter zurücksetzen' }).getAttribute('href')).toBe(LIST_PATH);
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ALLE' } });
    fireEvent.change(screen.getByLabelText('Art'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filter anwenden' }));
    await settle();
    expect(window.location.search).toBe('?name=Nord&status=ALLE');
    await settle();
    expect(queryOf(callsOf(calls, LIST)[1])).toEqual({ name: 'Nord', page: '1', pageSize: '50' });
  });

  it('an empty Realm says so', async () => {
    personen({ [LIST]: [() => json(200, page([]))] }, LIST_PATH);
    expect(await screen.findByText('In diesem Bestand gibt es noch keine Person.')).toBeTruthy();
  });
});

describe('„Person anlegen“ (rule 3: the form of „Darlehen anlegen“)', () => {
  it('asks Art and Name, sends once with the Idempotency-Key and opens the new Party', async () => {
    const { calls } = personen(
      {
        'POST /api/v1/parties': [() => json(201, party({ uses: undefined, displayName: 'Neu Testperson' }))],
        [GET]: [() => json(200, party({ displayName: 'Neu Testperson' }), { etag: '"1"' })],
      },
      newPartyPath(REALM_A),
    );
    expect(await screen.findByRole('heading', { name: 'Person anlegen' })).toBeTruthy();
    expect(screen.getByText(MRE_SENTENCE)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Art'), { target: { value: 'PERSON' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Neu Testperson ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Person prüfen' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Person jetzt anlegen' }));
    await settle();
    await settle();
    const create = callsOf(calls, 'POST /api/v1/parties');
    expect(create).toHaveLength(1);
    expect(bodyOf(create[0])).toEqual({ partyType: 'PERSON', displayName: 'Neu Testperson' });
    expect(create[0]?.headers.get('idempotency-key')).toBe('key-1');
    expect(window.location.pathname).toBe(partyPath(REALM_A, P1));
  });
});

describe('one Party: Verwendung, „Umbenennen“ and „Ungültig setzen“ (rules 2 and 3)', () => {
  it('a Party used only elsewhere reads „an anderer Stelle verwendet“ and is not offered „Ungültig setzen“ (mutation 4)', async () => {
    personen({ [GET]: [() => json(200, party({ uses: { roles: [], inUse: true } }), { etag: '"3"' })] }, partyPath(REALM_A, P1));
    expect(await screen.findByText('an anderer Stelle verwendet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Umbenennen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
  });

  it('an inactive Party shows „ungültig“ and keeps „Umbenennen“; no „Ungültig setzen“', async () => {
    personen({ [GET]: [() => json(200, party({ status: 'INACTIVE' }), { etag: '"3"' })] }, partyPath(REALM_A, P1));
    expect(await screen.findByText('ungültig')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Umbenennen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
  });

  it('„Umbenennen“ sends the changed name fields with If-Match; a 412 keeps the draft and offers the current state', async () => {
    const { calls } = personen(
      {
        [GET]: [() => json(200, party({ uses: { roles: ['LENDER'], inUse: true } }), { etag: '"3"' })],
        [AMEND]: [() => envelope(412, 'VERSION_CONFLICT', { expectedVersions: [3], currentVersion: 4 })],
      },
      partyPath(REALM_A, P1),
    );
    expect(await screen.findByText('Darlehensgeber')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Umbenennen' }));
    expect(screen.getAllByRole('textbox').map((input) => (input as HTMLInputElement).value)).toEqual(['Nora Testperson', 'Nora', 'Testperson']);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Nora Neuname' } });
    fireEvent.change(screen.getByLabelText('Nachname'), { target: { value: 'Neuname' } });
    fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, umbenennen' }));
    expect(await screen.findByText('Das wurde seit dem Laden geändert. Es wurde nichts gesendet.')).toBeTruthy();
    const amend = callsOf(calls, AMEND);
    expect(amend).toHaveLength(1);
    expect(bodyOf(amend[0])).toEqual({ displayName: 'Nora Neuname', lastName: 'Neuname' });
    expect(amend[0]?.headers.get('if-match')).toBe('"3"');
    // The draft stays.
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Nora Neuname');
    expect(screen.getByRole('button', { name: 'Aktuellen Stand laden' })).toBeTruthy();
  });

  it('„Ungültig setzen“ for a Party not in use: the reason, then the refusal 409 PARTY_IN_USE with its text, the view read again', async () => {
    const { calls } = personen(
      {
        [GET]: [
          () => json(200, party(), { etag: '"3"' }),
          // Read again after the refusal: a use was added since.
          () => json(200, party({ uses: { roles: ['BORROWER'], inUse: true } }), { etag: '"3"' }),
        ],
        [DEACTIVATE]: [() => envelope(409, 'CONFLICT', { reason: 'PARTY_IN_USE', partyId: P1 })],
      },
      partyPath(REALM_A, P1),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Ungültig setzen' }));
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: 'Dublette' } });
    fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, ungültig setzen' }));
    expect(await screen.findByText('Darlehensnehmer')).toBeTruthy();
    await settle();
    expect(screen.getAllByText('Nicht ungültig gesetzt: die Person wird noch verwendet. Die Sicht wurde neu geladen.')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
    const sent = callsOf(calls, DEACTIVATE);
    expect(sent).toHaveLength(1);
    expect(bodyOf(sent[0])).toEqual({ reason: 'Dublette' });
    expect(sent[0]?.headers.get('if-match')).toBe('"3"');
    expect(callsOf(calls, GET)).toHaveLength(2);
  });
});
