import { useEffect, useRef, type ReactNode } from 'react';
import { replacePath, useLocationPath, useLocationSearch } from '../navigation';
import { BASE_PATH, forwardedPath, parseRoute, realmSwitchEffect, realmSwitching, reloadPage, type RealmLock } from '../routing';
import { keepSessionAlive } from '../session/keep-alive';
import type { Session, SessionState } from '../session/session';
import { useSession, useSessionState } from '../session/use-session';
import { Link } from './Link';
import { LoginPage } from './LoginPage';
import { RealmChoice } from './RealmChoice';
import { RealmPage } from './RealmPage';
import { DraftQuestion } from './forms/DraftQuestion';
import { buttonClass, CenteredPage, LoadingState } from './states';

type SignedIn = Extract<SessionState, { readonly status: 'signedIn' }>;

/**
 * The top of the cockpit: the session decides what is shown (mre-integration.md §47.2), then the URL. A URL of another
 * Realm than the one this document shows is never rendered from this memory: the page is loaded afresh (RealmLock).
 * While it is shown, the session is renewed in the background within the owner's limits (`keepAlive`, Issue #366); its
 * timers and listeners end with the sign-out and with the App. An old path of the area „Mieten“ (`…/mietabgleich…`) is
 * shown as its new path at once and replaced in the address bar (api-design.md §37.10 rule 1).
 *
 * When the session ends without a sign-out (`expired`), the sign-in lies over the page instead of replacing it
 * (mre-integration.md §47.3 rule 5): the page stays mounted with its drafts, but nothing of it is visible (`hidden`,
 * `inert`, `aria-hidden`). After a sign-in of the same account it is shown again as it was and every area reads again
 * with the new epoch; another account (`account` moved) discards it, and the same URL renders afresh. The page and the
 * Rückfrage of rule 2 sit in one container in every state, so React keeps them mounted across the sign-in.
 */
export function App({
  realmLock,
  reload = reloadPage,
  keepAlive = keepSessionAlive,
}: {
  readonly realmLock: RealmLock;
  readonly reload?: () => void;
  readonly keepAlive?: (session: Session) => () => void;
}) {
  const session = useSession();
  useEffect(() => keepAlive(session), [keepAlive, session]);
  const state = useSessionState();
  const lastSignedIn = useRef<SignedIn | undefined>(undefined);
  if (state.status === 'signedIn') lastSignedIn.current = state;
  else if (state.status !== 'signedOut' || !state.expired) lastSignedIn.current = undefined;
  const shown = state.status === 'signedIn' ? state : lastSignedIn.current;
  const locationPath = useLocationPath();
  const search = useLocationSearch();
  const forward = forwardedPath(locationPath, search);
  useEffect(() => {
    if (forward !== undefined) replacePath(forward);
  }, [forward]);
  const path = forward === undefined ? locationPath : forward.slice(0, forward.length - search.length);
  const route = shown !== undefined ? parseRoute(path) : undefined;
  const switching = state.status === 'signedIn' && realmSwitching(route, realmLock);

  useEffect(realmSwitchEffect(switching, reload), [switching, reload]);

  function realmContent(s: SignedIn): ReactNode {
    if (route === undefined || route.kind === 'realmChoice') return <RealmChoice epoch={s.epoch} />;
    if (route.kind === 'notFound') {
      return (
        <CenteredPage title="Seite nicht gefunden">
          <Link href={BASE_PATH} reload>
            Zur Auswahl des Bestands
          </Link>
        </CenteredPage>
      );
    }
    if (switching) {
      return (
        <CenteredPage title="Bestand wird gewechselt">
          <LoadingState label="Die Seite wird für den anderen Bestand neu geladen …" />
        </CenteredPage>
      );
    }
    return (
      <RealmPage
        realmId={route.realmId}
        area={route.area}
        transactionId={route.transactionId}
        importBatchId={route.importBatchId}
        reconciliationId={route.reconciliationId}
        rentTerm={route.rentTerm}
        rentMonth={route.rentMonth}
        rentList={route.rentList}
        mreTenantId={route.mreTenantId}
        mrePropertyId={route.mrePropertyId}
        setup={route.setup}
        loanId={route.loanId}
        loanTab={route.loanTab}
        newLoan={route.newLoan}
        partyId={route.partyId}
        newParty={route.newParty}
        depositId={route.depositId}
        newDeposit={route.newDeposit}
        wegId={route.wegId}
        wegTab={route.wegTab}
        wegEntryId={route.wegEntryId}
        newWeg={route.newWeg}
        acquisitionId={route.acquisitionId}
        acquisitionTab={route.acquisitionTab}
        newAcquisition={route.newAcquisition}
        ownershipPropertyId={route.ownershipPropertyId}
        taxPropertyId={route.taxPropertyId}
        taxAcquisitionId={route.taxAcquisitionId}
        taxYear={route.taxYear}
        search={search}
        path={path}
        epoch={s.epoch}
        email={s.email}
        renewedAt={s.renewedAt}
      />
    );
  }

  switch (state.status) {
    case 'checking':
      return (
        <CenteredPage title="Vermieter Cockpit">
          <LoadingState label="Sitzung wird geprüft …" />
        </CenteredPage>
      );
    case 'unavailable':
      return (
        <CenteredPage title="Anmeldung nicht erreichbar">
          <p role="alert">Die Anmeldung von MicroRealEstate antwortet nicht. Bitte später erneut versuchen.</p>
          <button type="button" className={buttonClass} onClick={() => void session.start()}>
            Erneut versuchen
          </button>
        </CenteredPage>
      );
    case 'signedOut':
      if (!state.expired || shown === undefined) return <LoginPage expired={state.expired} />;
      return (
        <CoveredPage shown={shown} covered>
          {realmContent(shown)}
        </CoveredPage>
      );
    case 'signedIn':
      return (
        <CoveredPage shown={state} covered={false}>
          {realmContent(state)}
        </CoveredPage>
      );
  }
}

/**
 * The page and the Rückfrage of rule 2 in one container in every state, keyed by the account: another account discards
 * them. While `covered`, the sign-in lies over them as a modal dialog and nothing of them is visible (§47.3 rule 5).
 */
function CoveredPage({ shown, covered, children }: { readonly shown: SignedIn; readonly covered: boolean; readonly children: ReactNode }) {
  const hiddenWhileCovered = covered ? { hidden: true, inert: '', 'aria-hidden': true as const } : {};
  return (
    <>
      <div key={`konto-${shown.account}`} {...hiddenWhileCovered}>
        {children}
        <DraftQuestion />
      </div>
      {covered && <LoginPage expired dialog />}
    </>
  );
}
