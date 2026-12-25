import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DeClient } from '../../api/client';
import { listParties } from '../../api/loans';
import type { MreRealmProperty } from '../../api/properties';
import { listPropertyReferences } from '../../api/transactions';
import {
  amendMembership,
  amendWeg,
  createMembership,
  createPlan,
  createWeg,
  endMembership,
  getMembership,
  getWeg,
  listMemberships,
  listPlans,
  listWegs,
  voidMembership,
  voidPlan,
  voidWeg,
} from '../../api/wegs';
import { berlinToday } from '../../financing/figure-params';
import { navigate } from '../../navigation';
import { realmKey } from '../../query';
import { AREAS, areaPath, newWegPath, propertyPath, transactionPath, wegPath, type WegTab } from '../../routing';
import { chooseMembership, membershipSearch, readMembershipParam } from '../../weg/membership-choice';
import { readWegListParams, toWegApiQuery, toWegSearch, type WegListParams } from '../../weg/weg-list-params';
import { PageTitle } from '../PageTitle';
import { propertyKeys } from '../properties/PropertiesArea';
import { transactionKeys } from '../transactions/TransactionsArea';
import type { WegHrefs } from './WegLinks';
import { WegCreatePage } from './WegCreate';
import { WegDetailView } from './WegDetail';
import { WegListView } from './WegList';
import { MembershipsTab } from './WegMemberships';
import { PlansTab } from './WegPlans';
import type { WegNames } from './names';

/**
 * The query keys of „WEG“, each starting with the Realm and the session's epoch (ui-guide.md §7.3). After a command every
 * read of the Realm's WEGs is stale (the list, the WEG, its memberships and their plans).
 */
export const wegKeys = {
  all: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'wegs'),
  list: (realmId: string, epoch: number, query: Readonly<Record<string, string>>) => realmKey(realmId, epoch, 'wegs', 'list', query),
  detail: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'wegs', 'detail', id),
  memberships: (realmId: string, epoch: number, wegId: string) => realmKey(realmId, epoch, 'wegs', 'memberships', wegId),
  membership: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'wegs', 'membership', id),
  plans: (realmId: string, epoch: number, membershipId: string) => realmKey(realmId, epoch, 'wegs', 'plans', membershipId),
};

const wegArea = AREAS.find((area) => area.id === 'weg');

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** MRE's properties with the session's token, read in the browser only (their type: „Kein WEG-Objekt“). */
  readonly readProperties: (signal: AbortSignal) => Promise<readonly MreRealmProperty[]>;
  /** A test's own `Idempotency-Key`s; `crypto.randomUUID` otherwise. */
  readonly newKey?: () => string;
  /** A test's own clock (the chooser's „valid today“); the browser's otherwise. */
  readonly now?: () => Date;
}

function useWegNames(props: AreaProps, withProperties: boolean): WegNames {
  const parties = useQuery({ queryKey: transactionKeys.parties(props.realmId, props.epoch), queryFn: ({ signal }) => listParties(props.client, signal) });
  const references = useQuery({
    queryKey: transactionKeys.properties(props.realmId, props.epoch),
    queryFn: ({ signal }) => listPropertyReferences(props.client, signal),
  });
  const properties = useQuery({
    queryKey: propertyKeys.list(props.realmId, props.epoch),
    queryFn: ({ signal }) => props.readProperties(signal),
    retry: false,
    enabled: withProperties,
  });
  return { parties, references, properties: withProperties ? properties : { status: 'pending' } };
}

/**
 * „WEG“ (weg.md amendment of 2026-12-24, VC-X-127, code PR 1; ui-guide.md §6.10): the list at `…/weg?…`, „WEG anlegen“
 * at `…/weg/neu`, one WEG at `…/weg/<id>` with the tabs „Mitgliedschaften“ and „Wirtschaftsplan“. Not in the menu yet
 * (rule 1: the entry comes with the code PR that completes the area).
 */
export function WegArea(props: AreaProps & { readonly wegId: string | undefined; readonly wegTab: WegTab; readonly newWeg: boolean; readonly search: string }) {
  const queryClient = useQueryClient();
  const names = useWegNames(props, props.wegId !== undefined);
  const listHref = (params?: WegListParams) => (wegArea === undefined ? '' : areaPath(props.realmId, wegArea, params === undefined ? '' : toWegSearch(params)));
  const settle = () => void queryClient.invalidateQueries({ queryKey: wegKeys.all(props.realmId, props.epoch) });
  const hrefs: WegHrefs = {
    weg: (id) => wegPath(props.realmId, id),
    membership: (wegId, membershipId) => `${wegPath(props.realmId, wegId, 'mitgliedschaften')}${membershipSearch(membershipId)}`,
    plans: (wegId, membershipId) => `${wegPath(props.realmId, wegId, 'wirtschaftsplan')}${membershipSearch(membershipId)}`,
    transaction: (id) => transactionPath(props.realmId, id),
    property: (mrePropertyId) => propertyPath(props.realmId, mrePropertyId),
  };

  if (props.newWeg) {
    return (
      <WegCreatePage
        names={names}
        create={(body, key) => createWeg(props.client, body, key)}
        onCreated={(weg) => {
          settle();
          navigate(hrefs.weg(weg.wegId));
        }}
        listHref={listHref()}
        {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
      />
    );
  }
  if (props.wegId !== undefined) {
    return <WegPage key={props.wegId} {...props} wegId={props.wegId} names={names} hrefs={hrefs} listHref={listHref()} onSettled={settle} />;
  }
  return <ListPart {...props} params={readWegListParams(props.search)} names={names} listHref={listHref} />;
}

function ListPart(props: AreaProps & { readonly params: WegListParams; readonly names: WegNames; readonly listHref: (params?: WegListParams) => string }) {
  const query = toWegApiQuery(props.params);
  const list = useQuery({ queryKey: wegKeys.list(props.realmId, props.epoch, query), queryFn: ({ signal }) => listWegs(props.client, query, signal) });
  return (
    <>
      <PageTitle title="WEG" />
      <WegListView
        params={props.params}
        list={list}
        names={props.names}
        listHref={props.listHref}
        newHref={newWegPath(props.realmId)}
        wegHref={(id) => wegPath(props.realmId, id)}
        onFilter={(next) => navigate(props.listHref(next))}
        onRetry={() => void list.refetch()}
      />
    </>
  );
}

function WegPage(
  props: AreaProps & {
    readonly wegId: string;
    readonly wegTab: WegTab;
    readonly search: string;
    readonly names: WegNames;
    readonly hrefs: WegHrefs;
    readonly listHref: string;
    readonly onSettled: () => void;
  },
) {
  const read = useQuery({
    queryKey: wegKeys.detail(props.realmId, props.epoch, props.wegId),
    queryFn: ({ signal }) => getWeg(props.client, props.wegId, signal),
  });
  const memberships = useQuery({
    queryKey: wegKeys.memberships(props.realmId, props.epoch, props.wegId),
    queryFn: ({ signal }) => listMemberships(props.client, props.wegId, signal),
  });
  const today = berlinToday((props.now ?? (() => new Date()))());
  const chosen = memberships.status === 'success' ? chooseMembership(memberships.data.items, readMembershipParam(props.search), today) : undefined;
  const search = chosen === undefined ? '' : membershipSearch(chosen.membershipId);
  const client = props.client;
  return (
    <WegDetailView
      read={read}
      memberships={memberships}
      chosen={chosen}
      names={props.names}
      tab={props.wegTab}
      tabHref={(tab) => `${wegPath(props.realmId, props.wegId, tab)}${search}`}
      chooseHref={(membershipId) => `${wegPath(props.realmId, props.wegId, props.wegTab)}${membershipSearch(membershipId)}`}
      listHref={props.listHref}
      hrefs={props.hrefs}
      commands={{
        amend: (body, ifMatch) => amendWeg(client, props.wegId, body, ifMatch),
        void: (body, ifMatch) => voidWeg(client, props.wegId, body, ifMatch),
      }}
      onRetry={() => {
        void read.refetch();
        void memberships.refetch();
      }}
      onSettled={props.onSettled}
    >
      {(weg, items) =>
        props.wegTab === 'mitgliedschaften' ? (
          <MembershipsTab
            weg={weg}
            memberships={items}
            names={props.names}
            hrefs={props.hrefs}
            commands={{
              create: (body, key) => createMembership(client, props.wegId, body, key),
              amend: (id, body, ifMatch) => amendMembership(client, id, body, ifMatch),
              end: (id, body, ifMatch) => endMembership(client, id, body, ifMatch),
              void: (id, body, ifMatch) => voidMembership(client, id, body, ifMatch),
            }}
            readOther={{
              membership: { key: (id) => wegKeys.membership(props.realmId, props.epoch, id), read: (id, signal) => getMembership(client, id, signal) },
              weg: { key: (id) => wegKeys.detail(props.realmId, props.epoch, id), read: (id, signal) => getWeg(client, id, signal).then((r) => r.data) },
            }}
            onSettled={props.onSettled}
            {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
          />
        ) : (
          chosen !== undefined && (
            <PlansTab
              key={chosen.membershipId}
              weg={weg}
              membership={chosen}
              hrefs={props.hrefs}
              plansKey={wegKeys.plans(props.realmId, props.epoch, chosen.membershipId)}
              readPlans={(signal) => listPlans(client, chosen.membershipId, signal)}
              commands={{
                create: (body, key) => createPlan(client, chosen.membershipId, body, key),
                void: (id, body, ifMatch) => voidPlan(client, id, body, ifMatch),
              }}
              onSettled={props.onSettled}
              {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
            />
          )
        )
      }
    </WegDetailView>
  );
}
