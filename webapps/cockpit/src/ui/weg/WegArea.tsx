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
import {
  amendAssessment,
  confirmStatement,
  createAssessment,
  createStatement,
  getAssessment,
  getComparison,
  getStatement,
  listAssessments,
  listStatements,
  replaceStatement,
  replaceUses,
  voidAssessment,
  voidStatement,
} from '../../api/weg-statements';
import { berlinToday } from '../../financing/figure-params';
import { navigate, navigateAfterSave } from '../../navigation';
import { realmKey } from '../../query';
import { AREAS, areaPath, newWegPath, propertyPath, transactionPath, wegEntryPath, wegPath, type WegTab } from '../../routing';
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
import { AssessmentPage, AssessmentsTab } from './WegAssessments';
import { StatementPage } from './WegStatementDetail';
import { StatementsTab, type StatementReads } from './WegStatements';
import { unitText, type WegNames } from './names';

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
  statements: (realmId: string, epoch: number, membershipId: string) => realmKey(realmId, epoch, 'wegs', 'statements', membershipId),
  statement: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'wegs', 'statement', id),
  comparison: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'wegs', 'comparison', id),
  assessments: (realmId: string, epoch: number, membershipId: string) => realmKey(realmId, epoch, 'wegs', 'assessments', membershipId),
  assessment: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'wegs', 'assessment', id),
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
 * „WEG“ (weg.md amendment of 2026-12-24, VC-X-127, code PRs 1 and 2; ui-guide.md §6.10): the list at `…/weg?…`, „WEG
 * anlegen“ at `…/weg/neu`, one WEG at `…/weg/<id>` with the tabs „Mitgliedschaften“, „Wirtschaftsplan“,
 * „Jahresabrechnung“ and „Sonderumlagen“, and a statement's or an assessment's own page below its tab. Not in the menu
 * yet (rule 1: the entry comes with the code PR that completes the area, code PR 3).
 */
export function WegArea(
  props: AreaProps & {
    readonly wegId: string | undefined;
    readonly wegTab: WegTab;
    readonly wegEntryId?: string | undefined;
    readonly newWeg: boolean;
    readonly search: string;
  },
) {
  const queryClient = useQueryClient();
  const names = useWegNames(props, props.wegId !== undefined);
  const listHref = (params?: WegListParams) => (wegArea === undefined ? '' : areaPath(props.realmId, wegArea, params === undefined ? '' : toWegSearch(params)));
  const settle = () => void queryClient.invalidateQueries({ queryKey: wegKeys.all(props.realmId, props.epoch) });
  const hrefs: WegHrefs = {
    weg: (id) => wegPath(props.realmId, id),
    membership: (wegId, membershipId) => `${wegPath(props.realmId, wegId, 'mitgliedschaften')}${membershipSearch(membershipId)}`,
    plans: (wegId, membershipId) => `${wegPath(props.realmId, wegId, 'wirtschaftsplan')}${membershipSearch(membershipId)}`,
    statements: (wegId, membershipId) => `${wegPath(props.realmId, wegId, 'jahresabrechnung')}${membershipSearch(membershipId)}`,
    assessments: (wegId, membershipId) => `${wegPath(props.realmId, wegId, 'sonderumlagen')}${membershipSearch(membershipId)}`,
    statement: (wegId, membershipId, id) => `${wegEntryPath(props.realmId, wegId, 'jahresabrechnung', id)}${membershipSearch(membershipId)}`,
    assessment: (wegId, membershipId, id) => `${wegEntryPath(props.realmId, wegId, 'sonderumlagen', id)}${membershipSearch(membershipId)}`,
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
          navigateAfterSave(hrefs.weg(weg.wegId));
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
    readonly wegEntryId?: string | undefined;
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
  const newKey = props.newKey === undefined ? {} : { newKey: props.newKey };
  const statementReads = (membershipId: string): StatementReads => ({
    listKey: wegKeys.statements(props.realmId, props.epoch, membershipId),
    list: (signal) => listStatements(client, membershipId, signal),
    one: (statementId) => getStatement(client, statementId).then((r) => r.data),
  });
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
      {(weg, items) => {
        if (props.wegTab === 'mitgliedschaften') {
          return (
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
              {...newKey}
            />
          );
        }
        if (chosen === undefined) return null;
        if (props.wegTab === 'wirtschaftsplan') {
          return (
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
              {...newKey}
            />
          );
        }
        const unit = (membershipId: string) => {
          const membership = items.find((m) => m.membershipId.toLowerCase() === membershipId.toLowerCase());
          return membership === undefined ? `Mitgliedschaft ${membershipId.slice(0, 8)}` : unitText(props.names, membership.propertyReferenceId);
        };
        if (props.wegTab === 'jahresabrechnung') {
          const openStatement = (s: { readonly membershipId: string; readonly statementId: string }) =>
            navigateAfterSave(props.hrefs.statement(props.wegId, s.membershipId, s.statementId));
          if (props.wegEntryId !== undefined) {
            const statementId = props.wegEntryId;
            return (
              <StatementPage
                key={statementId}
                weg={weg}
                statementId={statementId}
                hrefs={props.hrefs}
                statementKey={wegKeys.statement(props.realmId, props.epoch, statementId)}
                comparisonKey={wegKeys.comparison(props.realmId, props.epoch, statementId)}
                readStatement={(signal) => getStatement(client, statementId, signal)}
                readComparison={(signal) => getComparison(client, statementId, signal)}
                reads={statementReads}
                commands={{
                  create: (membershipId, body, key) => createStatement(client, membershipId, body, key),
                  replace: (body, ifMatch) => replaceStatement(client, statementId, body, ifMatch),
                  confirm: (ifMatch) => confirmStatement(client, statementId, ifMatch),
                  void: (body, ifMatch) => voidStatement(client, statementId, body, ifMatch),
                }}
                onCreated={openStatement}
                onSettled={props.onSettled}
                {...newKey}
              />
            );
          }
          return (
            <StatementsTab
              key={chosen.membershipId}
              weg={weg}
              membership={chosen}
              hrefs={props.hrefs}
              reads={statementReads(chosen.membershipId)}
              create={(body, key) => createStatement(client, chosen.membershipId, body, key)}
              onCreated={openStatement}
              onSettled={props.onSettled}
              {...newKey}
            />
          );
        }
        const openAssessment = (a: { readonly membershipId: string; readonly assessmentId: string }) =>
          navigateAfterSave(props.hrefs.assessment(props.wegId, a.membershipId, a.assessmentId));
        if (props.wegEntryId !== undefined) {
          const assessmentId = props.wegEntryId;
          return (
            <AssessmentPage
              key={assessmentId}
              weg={weg}
              memberships={items}
              unit={unit}
              hrefs={props.hrefs}
              assessmentKey={wegKeys.assessment(props.realmId, props.epoch, assessmentId)}
              read={(signal) => getAssessment(client, assessmentId, signal)}
              commands={{
                create: (body, key) => createAssessment(client, chosen.membershipId, body, key),
                amend: (body, ifMatch) => amendAssessment(client, assessmentId, body, ifMatch),
                uses: (body, ifMatch) => replaceUses(client, assessmentId, body, ifMatch),
                void: (body, ifMatch) => voidAssessment(client, assessmentId, body, ifMatch),
              }}
              onSettled={props.onSettled}
            />
          );
        }
        return (
          <AssessmentsTab
            key={chosen.membershipId}
            weg={weg}
            membership={chosen}
            unit={unit(chosen.membershipId)}
            hrefs={props.hrefs}
            listKey={wegKeys.assessments(props.realmId, props.epoch, chosen.membershipId)}
            readList={(signal) => listAssessments(client, chosen.membershipId, signal)}
            create={(body, key) => createAssessment(client, chosen.membershipId, body, key)}
            onCreated={openAssessment}
            onSettled={props.onSettled}
            {...newKey}
          />
        );
      }}
    </WegDetailView>
  );
}
