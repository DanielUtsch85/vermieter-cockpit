import { useState, type ReactNode } from 'react';
import type { DeClient } from '../api/client';
import type { HealthDto } from '../api/health';
import type { MreRealmProperty } from '../api/properties';
import { MENU_AREAS, areaPath, setupPath } from '../routing';
import { useSession } from '../session/use-session';
import { describeError } from './error-text';
import { secondaryButtonClass } from './states';
import { IdText } from './IdText';
import { Link } from './Link';
import { OpenTasks } from './OpenTasks';
import { TechnicalDetails } from './technical';

const berlinDate = new Intl.DateTimeFormat('de-DE', { dateStyle: 'full', timeZone: 'Europe/Berlin' });
const berlinTime = new Intl.DateTimeFormat('de-DE', { timeStyle: 'medium', timeZone: 'Europe/Berlin' });

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[14rem_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * The overview as working navigation (ui-guide.md §6.2): date, Realm, connection context and links to the version-1
 * areas, no invented figures. It also shows the integration gate (§10) from the shell: the session through the MRE
 * authenticator with its last renewal and the Realm DE verified; the Realm's ids are technical details, collapsed at
 * the end; the pinned backend state is not shown, it is kept in the repository (gate/backend-pin.ts; Issue #352 des
 * Projektinhabers, 2026-11-12, point 2). „Einrichtung“ links the setup a fresh Realm needs before its first import and
 * its first split with an object (Issue #365). „Offene Aufgaben“ counts what is left to do in the Bestand and links each
 * list with its filter, by reads only (Issue #439, OpenTasks.tsx).
 */
export function OverviewPage(props: {
  readonly client: DeClient;
  readonly epoch: number;
  readonly realmId: string;
  readonly realmName: string | undefined;
  readonly health: HealthDto | undefined;
  readonly renewedAt: Date | undefined;
  /** MRE's property list in the browser, for the fifth count „Art der Immobilie wählen“ (api-design.md §37.11 rule 8). */
  readonly readProperties: (signal: AbortSignal) => Promise<readonly MreRealmProperty[]>;
}) {
  const session = useSession();
  const [renewal, setRenewal] = useState<{ busy: boolean; failure?: string }>({ busy: false });

  const renew = () => {
    setRenewal({ busy: true });
    session.renew().then(
      () => setRenewal({ busy: false }),
      (error: unknown) => setRenewal({ busy: false, failure: describeError(error).text }),
    );
  };

  return (
    <>
      <section aria-labelledby="verbindung" className="rounded-card border border-border bg-surface p-6">
        <h2 id="verbindung" className="mb-2 text-section font-semibold">
          Verbindung
        </h2>
        <dl className="divide-y divide-border">
          <Row label="Heute">{berlinDate.format(new Date())}</Row>
          <Row label="Bestand">
            <IdText name={props.realmName} id={props.realmId} />
          </Row>
          <Row label="Fachdaten (DE)">{props.health === undefined ? 'Wird geprüft …' : 'Zugriff bestätigt für diesen Bestand'}</Row>
          <Row label="Sitzung erneuert">
            <span className="tabular-nums">
              {props.renewedAt === undefined ? 'Seit der Anmeldung noch nicht' : `zuletzt um ${berlinTime.format(props.renewedAt)}`}
            </span>{' '}
            <button type="button" className={`${secondaryButtonClass} ml-2`} disabled={renewal.busy} onClick={renew}>
              Jetzt erneuern
            </button>
            {renewal.failure !== undefined && (
              <p role="alert" className="mt-2 text-danger-text">
                {renewal.failure}
              </p>
            )}
          </Row>
        </dl>
      </section>
      <OpenTasks client={props.client} realmId={props.realmId} epoch={props.epoch} readProperties={props.readProperties} />
      <section aria-labelledby="bereiche" className="rounded-card border border-border bg-surface p-6">
        <h2 id="bereiche" className="mb-2 text-section font-semibold">
          Arbeitsbereiche
        </h2>
        <ul className="flex flex-col gap-2">
          {MENU_AREAS.filter((area) => area.id !== 'uebersicht').map((area) => (
            <li key={area.id}>
              <Link href={areaPath(props.realmId, area)}>{area.label}</Link>{' '}
              {area.available !== undefined && <span className="text-muted">{`· ${area.available}`}</span>}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="einrichtung" className="rounded-card border border-border bg-surface p-6">
        <h2 id="einrichtung" className="mb-2 text-section font-semibold">
          Einrichtung
        </h2>
        <ul className="flex flex-col gap-2">
          <li>
            <Link href={setupPath(props.realmId, 'konto')}>Konto anlegen</Link>{' '}
            <span className="text-muted">· ein Finanzkonto für den Import; ein Bankkonto mit IBAN</span>
          </li>
          <li>
            <Link href={setupPath(props.realmId, 'objekte')}>Objekte verknüpfen</Link>{' '}
            <span className="text-muted">· Objekte aus MicroRealEstate für Aufteilung und Objektfilter</span>
          </li>
        </ul>
      </section>
      <section aria-label="Technische Angaben der Verbindung" className="rounded-card border border-border bg-surface px-6 py-2">
        <TechnicalDetails
          spacing=""
          entries={[
            ['Bestand (MRE-ID)', props.realmId],
            ['Zugriff bestätigt für', props.health === undefined ? 'Wird geprüft …' : props.health.mreRealmId],
          ]}
        />
      </section>
    </>
  );
}
