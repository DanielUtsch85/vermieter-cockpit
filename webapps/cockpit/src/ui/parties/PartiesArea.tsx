import { useQuery, useQueryClient } from '@tanstack/react-query';
import { newIdempotencyKey, type DeClient } from '../../api/client';
import { amendParty, createParty, deactivateParty, getParty, listPartiesWithUses } from '../../api/parties';
import { navigate, navigateAfterSave } from '../../navigation';
import { readPartyListParams, toPartyApiQuery, toPartySearch, type PartyListParams } from '../../parties/party-list-params';
import { realmKey } from '../../query';
import { AREAS, areaPath, newPartyPath, partyPath } from '../../routing';
import { PartyCreatePanel } from '../financing/PartyCreate';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { LoadingState } from '../states';
import { PartyDetailView, PartyReadProblem } from './PartyDetail';
import { MRE_TENANTS_SENTENCE } from './party-labels';
import { PartyListView } from './PartyList';

/**
 * The query keys of „Personen“, each starting with the Realm and the session's epoch (ui-guide.md §7.3). They share the
 * prefix of the Party pickers of the other areas (`transactionKeys.parties`), so after a command every read of the
 * Realm's Parties is stale: the list, the Party, and the names the other areas show.
 */
export const partyKeys = {
  all: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'parties'),
  list: (realmId: string, epoch: number, query: Readonly<Record<string, string>>) => realmKey(realmId, epoch, 'parties', 'list', query),
  detail: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'parties', 'detail', id),
};

const partiesArea = AREAS.find((area) => area.id === 'personen');

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** A test's own `Idempotency-Key`s; `crypto.randomUUID` otherwise. */
  readonly newKey?: () => string;
}

/**
 * „Personen“ (api-design §19.2 rule 3, VC-X-167; Entscheidung des Projektinhabers, 2027-01-01; ui-guide.md §6.14): the
 * list at `…/personen?…`, „Person anlegen“ at `…/personen/neu` with the form of „Darlehen anlegen“, one Party at
 * `…/personen/<id>` with „Umbenennen“ and „Ungültig setzen“. In the menu directly after „Finanzierung“ (question 5).
 */
export function PartiesArea(props: AreaProps & { readonly partyId: string | undefined; readonly newParty: boolean; readonly search: string }) {
  const queryClient = useQueryClient();
  const listHref = (params?: PartyListParams) =>
    partiesArea === undefined ? '' : areaPath(props.realmId, partiesArea, params === undefined ? '' : toPartySearch(params));
  const settle = () => void queryClient.invalidateQueries({ queryKey: partyKeys.all(props.realmId, props.epoch) });
  const partyHref = (id: string) => partyPath(props.realmId, id);

  if (props.newParty) {
    return (
      <>
        <PageTitle title="Person anlegen" />
        <p className="text-muted">{MRE_TENANTS_SENTENCE}</p>
        <PartyCreatePanel
          id="personen-neu"
          create={(body, key) => createParty(props.client, body, key)}
          newKey={props.newKey ?? newIdempotencyKey}
          onCreated={(party) => {
            settle();
            navigateAfterSave(partyHref(party.partyId));
          }}
          onCancel={() => navigate(listHref())}
        />
      </>
    );
  }
  if (props.partyId !== undefined) {
    return <PartyPage key={props.partyId} {...props} partyId={props.partyId} listHref={listHref()} onSettled={settle} />;
  }
  const params = readPartyListParams(props.search);
  return <ListPart {...props} params={params} listHref={listHref} partyHref={partyHref} />;
}

function ListPart(
  props: AreaProps & {
    readonly params: PartyListParams;
    readonly listHref: (params?: PartyListParams) => string;
    readonly partyHref: (id: string) => string;
  },
) {
  const query = toPartyApiQuery(props.params);
  const list = useQuery({
    queryKey: partyKeys.list(props.realmId, props.epoch, query),
    queryFn: ({ signal }) => listPartiesWithUses(props.client, query, signal),
  });
  return (
    <PartyListView
      params={props.params}
      list={list}
      listHref={props.listHref}
      newHref={newPartyPath(props.realmId)}
      partyHref={props.partyHref}
      onFilter={(next) => navigate(props.listHref(next))}
      onRetry={() => void list.refetch()}
    />
  );
}

function PartyPage(props: AreaProps & { readonly partyId: string; readonly listHref: string; readonly onSettled: () => void }) {
  const read = useQuery({
    queryKey: partyKeys.detail(props.realmId, props.epoch, props.partyId),
    queryFn: ({ signal }) => getParty(props.client, props.partyId, signal),
  });
  if (read.status === 'pending') return <LoadingState label="Person wird geladen …" />;
  if (read.status === 'error') return <PartyReadProblem error={read.error} listHref={props.listHref} onRetry={() => void read.refetch()} />;
  const { data: party, etag } = read.data;
  // `true` when the Party changed; the `200` no-op of an already inactive Party keeps its version (§19.1).
  const changed = (after: { readonly version: number }) => after.version !== party.version;
  return (
    <>
      <PageTitle title={party.displayName} />
      <div>
        <Link href={props.listHref}>Zu den Personen</Link>
      </div>
      <PartyDetailView
        party={party}
        etag={etag}
        commands={{
          amend: (body, ifMatch) => amendParty(props.client, party.partyId, body, ifMatch).then(changed),
          deactivate: (reason, ifMatch) => deactivateParty(props.client, party.partyId, { reason }, ifMatch).then(changed),
        }}
        onSettled={props.onSettled}
      />
    </>
  );
}
