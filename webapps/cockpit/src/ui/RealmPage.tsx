import { listMreProperties } from '../api/setup';
import { listMreTenantNames } from '../api/tenant-names';
import { listMreRealmProperties } from '../api/properties';
import { listMreTenants } from '../api/tenants';
import { fetchRentDocument } from '../api/rent-documents';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { createDeClient } from '../api/client';
import { ApiError } from '../api/errors';
import { fetchHealth, type HealthDto } from '../api/health';
import { realmKey } from '../query';
import { leaveRealm, type Area, type LoanTab, type RentTermKey, type SetupPage, type WegTab, type AcquisitionTab } from '../routing';
import { useSession } from '../session/use-session';
import { AppShell } from './AppShell';
import { OverviewPage } from './OverviewPage';
import { useRealms } from './RealmChoice';
import { ErrorState, LoadingState, secondaryButtonClass } from './states';
import { DepositsArea } from './deposits/DepositsArea';
import { PartiesArea } from './parties/PartiesArea';
import { WegArea } from './weg/WegArea';
import { AcquisitionsArea } from './acquisitions/AcquisitionsArea';
import { TaxesArea } from './taxes/TaxesArea';
import { FinancingArea } from './financing/FinancingArea';
import { ImportArea } from './imports/ImportArea';
import { RentArea } from './rent/RentArea';
import { AccountSetup } from './setup/AccountSetup';
import { PropertySetup } from './setup/PropertySetup';
import { SetupRealmContext } from './setup/setup-links';
import { PropertiesArea } from './properties/PropertiesArea';
import { TenantsArea } from './tenants/TenantsArea';
import { TransactionsArea } from './transactions/TransactionsArea';

/**
 * One Realm: its DE client (`organizationid` = the Realm of the URL) and the access check through `GET /api/v1/health`.
 * A `403` says the caller has no DE role in this Realm; the cockpit never switches to another Realm on its own
 * (mre-integration.md §47.2 point 4), it offers the choice.
 */
export function RealmPage(props: {
  readonly realmId: string;
  readonly area: Area;
  /** A Transaction of the Buchungen area (`…/buchungen/<transactionId>`). */
  readonly transactionId?: string | undefined;
  /** An import of the Import area (`…/import/<importBatchId>`). */
  readonly importBatchId?: string | undefined;
  /** A rent reconciliation of the area „Mieten“ (`…/mieten/<reconciliationId>`). */
  readonly reconciliationId?: string | undefined;
  /** An MRE rent term of the area „Mieten“ (`…/mieten/termin/<mreTenantId>/<mreRentTerm>`). */
  readonly rentTerm?: RentTermKey | undefined;
  /** The month of the „Monatsübersicht“ (`…/mieten/monat/<YYYY-MM>`; Issue #440). */
  readonly rentMonth?: string | undefined;
  /** „Abgleich“ under „Mieten“ (`…/mieten/abgleich`; api-design.md §37.10). */
  readonly rentList?: boolean | undefined;
  /** One Tenant of the area „Mieter“ (`…/mieter/<mreTenantId>`; api-design.md §37.10 rule 3). */
  readonly mreTenantId?: string | undefined;
  /** One property of the area „Objekte“ (`…/objekte/<mrePropertyId>`; api-design.md §37.10 rule 6). */
  readonly mrePropertyId?: string | undefined;
  /** A setup page of the overview (`…/einrichtung/konto`, `…/einrichtung/objekte`; Issue #365). */
  readonly setup?: SetupPage | undefined;
  /** A Loan of the Finanzierung area and its tab (`…/finanzierung/<loanId>[/konditionen|/zuordnung]`; Issue #409). */
  readonly loanId?: string | undefined;
  readonly loanTab?: LoanTab | undefined;
  /** „Darlehen anlegen“ (`…/finanzierung/neu`). */
  readonly newLoan?: boolean | undefined;
  /** A Party (`…/personen/<partyId>`) and „Person anlegen“ (`…/personen/neu`; api-design §19.2, VC-X-167). */
  readonly partyId?: string | undefined;
  readonly newParty?: boolean | undefined;
  /** A security deposit (`…/kautionen/<depositId>`) and „Kaution anlegen“ (`…/kautionen/neu`; VC-X-125). */
  readonly depositId?: string | undefined;
  readonly newDeposit?: boolean | undefined;
  /** A WEG and its tab (`…/weg/<wegId>[/wirtschaftsplan]`) and „WEG anlegen“ (`…/weg/neu`; VC-X-127). */
  readonly wegId?: string | undefined;
  readonly wegTab?: WegTab | undefined;
  /** A Jahresabrechnung or Sonderumlage of the tab (`…/jahresabrechnung/<id>`, `…/sonderumlagen/<id>`). */
  readonly wegEntryId?: string | undefined;
  readonly newWeg?: boolean | undefined;
  /** An Acquisition and its tab, „Erwerb anlegen“ and the ownership of a property (`…/erwerbe/…`; VC-X-128). */
  readonly acquisitionId?: string | undefined;
  readonly acquisitionTab?: AcquisitionTab | undefined;
  readonly newAcquisition?: boolean | undefined;
  readonly ownershipPropertyId?: string | undefined;
  /** The tax-year view of „Steuern“ (`…/steuern/<propertyReferenceId>/<year>`; VC-X-131). */
  readonly taxPropertyId?: string | undefined;
  readonly taxYear?: number | undefined;
  /** The 15 % check of „Steuern“ (`…/steuern/erwerbe/<acquisitionId>`; VC-X-131 rule 9, code PR 3). */
  readonly taxAcquisitionId?: string | undefined;
  /** The URL's search part: the list's filters and page, the import's „Alle Zeilen“. */
  readonly search?: string;
  /** The URL's path: the focus moves to the page title when it changes (AppShell). */
  readonly path?: string;
  readonly epoch: number;
  readonly email: string | undefined;
  readonly renewedAt: Date | undefined;
}) {
  const session = useSession();
  const client = useMemo(() => createDeClient({ tokens: session, realmId: props.realmId }), [session, props.realmId]);
  const health = useQuery({ queryKey: realmKey(props.realmId, props.epoch, 'health'), queryFn: ({ signal }) => fetchHealth(client, signal) });
  const realms = useRealms(props.epoch);
  const realm = realms.data?.find((r) => r.id === props.realmId);
  const realmName = realm?.name;

  // §47.3 edge case 8: a `403` (or another failure) of the access check after the area was shown in this Realm keeps the
  // area mounted, hidden, `inert` and `aria-hidden`, so its drafts stay until the user leaves; a later successful check
  // shows it again with them. Nothing of it is visible meanwhile; only `AccessProblem` is.
  const shown = useRef<{ readonly realmId: string; readonly health: HealthDto } | undefined>(undefined);
  if (health.isSuccess) shown.current = { realmId: props.realmId, health: health.data };
  const kept = !health.isSuccess && health.isError && shown.current?.realmId === props.realmId ? shown.current.health : undefined;
  const areaHealth = health.isSuccess ? health.data : kept;
  const hidden = kept === undefined ? { className: 'contents' } : { hidden: true, inert: '', 'aria-hidden': true as const };

  const access = health.isPending ? (
    <LoadingState label="Zugriff auf den Bestand wird geprüft …" />
  ) : health.isError ? (
    <AccessProblem error={health.error} onRetry={() => void health.refetch()} />
  ) : null;

  return (
    <AppShell
      realmId={props.realmId}
      realmName={realmName}
      area={props.area}
      email={props.email}
      access={access}
      areaHidden={kept !== undefined}
      focusKey={props.path}
    >
      {areaHealth !== undefined && (
        <div {...hidden}>
          <SetupRealmContext.Provider value={props.realmId}>
            <AreaContent {...props} client={client} realmName={realmName} realmMembers={realm?.registeredMembers} health={areaHealth} />
          </SetupRealmContext.Provider>
        </div>
      )}
    </AppShell>
  );
}

function AreaContent(props: {
  readonly client: ReturnType<typeof createDeClient>;
  readonly realmId: string;
  readonly realmName: string | undefined;
  /** The Realm's registered members (MRE's blind copies of a sent notice, §37.12); unknown while the list is read. */
  readonly realmMembers: number | undefined;
  readonly area: Area;
  readonly transactionId?: string | undefined;
  readonly importBatchId?: string | undefined;
  readonly reconciliationId?: string | undefined;
  readonly rentTerm?: RentTermKey | undefined;
  readonly rentMonth?: string | undefined;
  readonly rentList?: boolean | undefined;
  readonly mreTenantId?: string | undefined;
  readonly mrePropertyId?: string | undefined;
  readonly setup?: SetupPage | undefined;
  readonly loanId?: string | undefined;
  readonly loanTab?: LoanTab | undefined;
  readonly newLoan?: boolean | undefined;
  readonly partyId?: string | undefined;
  readonly newParty?: boolean | undefined;
  readonly depositId?: string | undefined;
  readonly newDeposit?: boolean | undefined;
  readonly wegId?: string | undefined;
  readonly wegTab?: WegTab | undefined;
  readonly wegEntryId?: string | undefined;
  readonly newWeg?: boolean | undefined;
  readonly acquisitionId?: string | undefined;
  readonly acquisitionTab?: AcquisitionTab | undefined;
  readonly newAcquisition?: boolean | undefined;
  readonly ownershipPropertyId?: string | undefined;
  /** The tax-year view of „Steuern“ (`…/steuern/<propertyReferenceId>/<year>`; VC-X-131). */
  readonly taxPropertyId?: string | undefined;
  readonly taxYear?: number | undefined;
  /** The 15 % check of „Steuern“ (`…/steuern/erwerbe/<acquisitionId>`; VC-X-131 rule 9, code PR 3). */
  readonly taxAcquisitionId?: string | undefined;
  readonly search?: string;
  readonly epoch: number;
  readonly health: HealthDto;
  readonly renewedAt: Date | undefined;
}) {
  const session = useSession();
  switch (props.area.id) {
    case 'uebersicht':
      if (props.setup === 'konto') return <AccountSetup client={props.client} realmId={props.realmId} epoch={props.epoch} />;
      if (props.setup === 'objekte') return <PropertySetup client={props.client} realmId={props.realmId} epoch={props.epoch} />;
      return (
        <OverviewPage
          client={props.client}
          epoch={props.epoch}
          realmId={props.realmId}
          realmName={props.realmName}
          health={props.health}
          renewedAt={props.renewedAt}
          readProperties={(signal) => listMreRealmProperties(session, props.realmId, undefined, signal)}
        />
      );
    case 'buchungen':
      return (
        <TransactionsArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          transactionId={props.transactionId}
          search={props.search ?? ''}
          readTenants={(signal) => listMreTenants(session, props.realmId, undefined, signal)}
        />
      );
    case 'import':
      return <ImportArea client={props.client} realmId={props.realmId} epoch={props.epoch} importBatchId={props.importBatchId} search={props.search ?? ''} />;
    case 'mieten':
      return (
        <RentArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          reconciliationId={props.reconciliationId}
          rentTerm={props.rentTerm}
          rentMonth={props.rentMonth}
          rentList={props.rentList}
          search={props.search ?? ''}
          realmName={props.realmName}
          realmMembers={props.realmMembers}
          readTenantNames={(signal) => listMreTenantNames(session, props.realmId, undefined, signal)}
          readRentDocument={(request, signal) => fetchRentDocument(session, props.realmId, request, undefined, signal)}
          readTenants={(signal) => listMreTenants(session, props.realmId, undefined, signal)}
        />
      );
    case 'mieter':
      return (
        <TenantsArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          mreTenantId={props.mreTenantId}
          search={props.search ?? ''}
          realmName={props.realmName}
          readTenants={(signal) => listMreTenants(session, props.realmId, undefined, signal)}
          readProperties={(signal) => listMreProperties(session, props.realmId, undefined, signal)}
          readRentDocument={(request, signal) => fetchRentDocument(session, props.realmId, request, undefined, signal)}
        />
      );
    case 'objekte':
      return (
        <PropertiesArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          mrePropertyId={props.mrePropertyId}
          realmName={props.realmName}
          search={props.search ?? ''}
          readProperties={(signal) => listMreRealmProperties(session, props.realmId, undefined, signal)}
        />
      );
    case 'finanzierung':
      return (
        <FinancingArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          loanId={props.loanId}
          loanTab={props.loanTab}
          newLoan={props.newLoan === true}
          search={props.search ?? ''}
        />
      );
    case 'personen':
      return (
        <PartiesArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          partyId={props.partyId}
          newParty={props.newParty === true}
          search={props.search ?? ''}
        />
      );
    case 'kautionen':
      return (
        <DepositsArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          depositId={props.depositId}
          newDeposit={props.newDeposit === true}
          search={props.search ?? ''}
          readTenants={(signal) => listMreTenants(session, props.realmId, undefined, signal)}
        />
      );
    case 'weg':
      return (
        <WegArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          wegId={props.wegId}
          wegTab={props.wegTab ?? 'mitgliedschaften'}
          wegEntryId={props.wegEntryId}
          newWeg={props.newWeg === true}
          search={props.search ?? ''}
          readProperties={(signal) => listMreRealmProperties(session, props.realmId, undefined, signal)}
        />
      );
    case 'erwerbe':
      return (
        <AcquisitionsArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          acquisitionId={props.acquisitionId}
          acquisitionTab={props.acquisitionTab ?? 'ueberblick'}
          newAcquisition={props.newAcquisition === true}
          ownershipPropertyId={props.ownershipPropertyId}
          search={props.search ?? ''}
        />
      );
    case 'steuern':
      return (
        <TaxesArea
          client={props.client}
          realmId={props.realmId}
          epoch={props.epoch}
          propertyReferenceId={props.taxPropertyId}
          year={props.taxYear}
          acquisitionId={props.taxAcquisitionId}
          search={props.search ?? ''}
        />
      );
  }
}

/**
 * The failed access check. `403`: no DE role in this Realm; the user may choose another Realm, the cockpit does not
 * switch by itself (§47.2 point 4). Anything else (`503`, no answer): shown, checked again only on the user's request.
 */
export function AccessProblem({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }) {
  return (
    <ErrorState error={error}>
      <div className="mt-3 flex gap-2">
        {error instanceof ApiError && error.status === 403 ? (
          <button type="button" className={secondaryButtonClass} onClick={leaveRealm}>
            Anderen Bestand wählen
          </button>
        ) : (
          <button type="button" className={secondaryButtonClass} onClick={onRetry}>
            Erneut prüfen
          </button>
        )}
      </div>
    </ErrorState>
  );
}
