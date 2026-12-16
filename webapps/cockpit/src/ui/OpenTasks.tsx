import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { DeClient } from '../api/client';
import type { MreRealmProperty } from '../api/properties';
import {
  countOpenImports,
  countOpenLeaseDrifts,
  countOpenRemovals,
  countOpenRent,
  countOpenTransactions,
  OPEN_REMOVAL,
  OPEN_RENT,
  OPEN_TRANSACTIONS,
} from '../api/open-tasks';
import { realmKey } from '../query';
import { needsPropertyType } from '../rent/properties';
import { AREAS, areaPath, propertyListPath, rentListPath, tenantListPath, tenantPath, type Area, type AreaId } from '../routing';
import { toSearch } from '../transactions/list-params';
import { historySearch } from './imports/ImportHistory';
import { Link } from './Link';
import { OPEN_TYPE_SEARCH, propertyKeys } from './properties/PropertiesArea';
import { rentListSearch } from './rent/ReconciliationList';
import { LoadingState, ReadProblem, secondaryButtonClass } from './states';

const fetchedAt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Europe/Berlin' });

/**
 * Query keys of the four counts: under the prefix of their list, so whatever invalidates the list (an import, a resolve,
 * a confirm, a write-back) invalidates the count too (ui-guide.md §7.3).
 */
export const openTaskKeys = {
  imports: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'import-history', 'open-count'),
  transactions: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'transactions', 'open-count'),
  rent: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'rent-reconciliations', 'open-count'),
  removal: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'rent-reconciliations', 'removal-count'),
  /** Under `mre-lease-drifts`: a change or a „geprüft“ that invalidates the Tenant's drifts invalidates the count. */
  leaseDrift: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'mre-lease-drifts', 'open-count'),
};

function area(id: AreaId): Area {
  const found = AREAS.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`Unknown area ${id}`);
  return found;
}
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The links: each list with exactly the filter its count was read with, built by the list's own URL function. */
export function openTaskLinks(realmId: string, onlyDriftTenantId?: string) {
  return {
    // One open drift: that Tenant's page, where the task and „Geprüft“ are; more: the list „Mieter“ (§37.13 as implemented).
    leaseDrift: onlyDriftTenantId === undefined ? tenantListPath(realmId) : tenantPath(realmId, onlyDriftTenantId),
    imports: areaPath(realmId, area('import'), historySearch({ page: 1, openOnly: true, financialAccountId: undefined })),
    transactions: areaPath(realmId, area('buchungen'), toSearch({ filters: { ...OPEN_TRANSACTIONS }, page: '1', pageSize: '50' })),
    rent: rentListPath(realmId, rentListSearch({ status: OPEN_RENT.status, mreWriteBackState: OPEN_RENT.mreWriteBackState, page: 1 })),
    removal: rentListPath(realmId, rentListSearch({ status: OPEN_REMOVAL.status, mreWriteBackState: OPEN_REMOVAL.mreWriteBackState, page: 1 })),
    propertyType: `${propertyListPath(realmId)}${OPEN_TYPE_SEARCH}`,
  };
}

interface Task {
  readonly id: 'imports' | 'transactions' | 'rent' | 'removal' | 'propertyType' | 'leaseDrift';
  readonly label: string;
  readonly href: string;
  readonly read: UseQueryResult<number>;
  readonly text: (n: number) => string;
  /** With zero, no entry at all (the fifth and sixth counts, §37.11 rule 8, §37.13); the four other DE counts show their zero. */
  readonly hiddenWhenZero?: true;
  /** What a failed read says instead of the error (MRE's list: „nicht lesbar“, the other counts still show). */
  readonly unreadable?: string;
}

/**
 * „Offene Aufgaben“ of the overview (Issue #439; Entscheidung des Projektinhabers, 2026-12-10): four counts of the chosen
 * Bestand, each a read of an existing list's `total` (api/open-tasks.ts), each linking that list with exactly its filter.
 * The fourth, „Zahlung aus MRE zu entfernen“, came with the owner's decision of 2026-12-12 on #445, question 2. Reads
 * only; opening the overview triggers no booking, no transfer and no removal. Each read stands alone: one that fails is
 * shown as its error with „Erneut laden“ and hides none of the others. The fifth, „Art der Immobilie wählen“ (api-design.md
 * §37.11 rule 8, #455 answer 4), counts MRE's properties without a known type from MRE's list in the browser: no entry
 * at zero, „Aus MRE gerade nicht lesbar.“ while MRE is down. The sixth, „Mietplan in MRE prüfen“ (§37.13, decision of 2026-12-16), counts the Tenants with an open lease drift, no entry at zero. All six empty is „Keine offenen Aufgaben“. The time of the
 * reads is said (ui-guide.md §3.3: separate reads, not one snapshot; their range when they differ).
 */
export function OpenTasks(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** MRE's property list in the browser (`listMreRealmProperties`): the fifth count reads it, no DE route (§37.11 rule 8). */
  readonly readProperties: (signal: AbortSignal) => Promise<readonly MreRealmProperty[]>;
}) {
  const { client, realmId, epoch, readProperties } = props;
  const imports = useQuery({ queryKey: openTaskKeys.imports(realmId, epoch), queryFn: ({ signal }) => countOpenImports(client, signal) });
  const transactions = useQuery({ queryKey: openTaskKeys.transactions(realmId, epoch), queryFn: ({ signal }) => countOpenTransactions(client, signal) });
  const rent = useQuery({ queryKey: openTaskKeys.rent(realmId, epoch), queryFn: ({ signal }) => countOpenRent(client, signal) });
  const removal = useQuery({ queryKey: openTaskKeys.removal(realmId, epoch), queryFn: ({ signal }) => countOpenRemovals(client, signal) });
  // The same read and query key as the list „Objekte“ (`mre-property-list`): an edit that invalidates the list updates the
  // count. Derived, never stored; MRE down hides none of the four DE counts (BR-MRE-004).
  const propertyType = useQuery({
    queryKey: propertyKeys.list(realmId, epoch),
    queryFn: ({ signal }) => readProperties(signal),
    retry: false,
    select: (list: readonly MreRealmProperty[]) => list.filter((p) => needsPropertyType(p.type)).length,
  });
  // One read, two views of it (same key, same cache): the count and, with exactly one, the Tenant to link.
  const driftQuery = {
    queryKey: openTaskKeys.leaseDrift(realmId, epoch),
    queryFn: ({ signal }: { signal: AbortSignal }) => countOpenLeaseDrifts(client, signal),
  };
  const leaseDrift = useQuery({ ...driftQuery, select: (d) => d.total });
  const driftTenant = useQuery({ ...driftQuery, select: (d) => d.onlyMreTenantId });
  const links = openTaskLinks(realmId, driftTenant.data);
  const tasks: readonly Task[] = [
    {
      id: 'imports',
      label: 'Klärfälle im Import',
      href: links.imports,
      read: imports,
      text: (n) => `${count(n, 'Import', 'Importe')} mit offenen Klärfällen`,
    },
    {
      id: 'transactions',
      label: 'Zu prüfende Buchungen',
      href: links.transactions,
      read: transactions,
      text: (n) => `${count(n, 'Buchung', 'Buchungen')} noch nicht geprüft`,
    },
    {
      id: 'rent',
      label: 'Übertragung an MRE ausstehend',
      href: links.rent,
      read: rent,
      text: (n) => `${count(n, 'bestätigte Zuordnung', 'bestätigte Zuordnungen')} nicht an MRE übertragen (nicht übertragen oder fehlgeschlagen)`,
    },
    {
      id: 'removal',
      label: 'Zahlung aus MRE zu entfernen',
      href: links.removal,
      read: removal,
      text: (n) =>
        `${count(n, 'aufgehobene Zuordnung', 'aufgehobene Zuordnungen')}, deren Zahlung noch aus MRE zu entfernen ist (Entfernen erforderlich oder fehlgeschlagen)`,
    },
    {
      // §37.11 rule 8 (#455 answer 4): the properties whose type is empty or none of the nine; `house` is known.
      id: 'propertyType',
      label: 'Art der Immobilie wählen',
      href: links.propertyType,
      read: propertyType,
      text: (n) => `${count(n, 'Objekt', 'Objekte')} ohne bekannte Art`,
      hiddenWhenZero: true,
      unreadable: 'Aus MRE gerade nicht lesbar.',
    },
    {
      // §37.13, Entscheidung des Projektinhabers 2026-12-16, Punkt 1: a lease change whose rent plan MRE did not keep.
      id: 'leaseDrift',
      label: 'Mietplan in MRE prüfen',
      href: links.leaseDrift,
      read: leaseDrift,
      text: (n) => `${count(n, 'Mieter', 'Mieter')}, deren Mietplan in MRE nach einer Vertragsänderung zu prüfen ist`,
      hiddenWhenZero: true,
    },
  ];
  const loaded = tasks.flatMap((task) => (task.read.status === 'success' ? [task.read] : []));
  const none = loaded.length === tasks.length && loaded.every((read) => read.data === 0);
  const times = loaded.map((read) => read.dataUpdatedAt);
  const busy = tasks.some((task) => task.read.isFetching);
  return (
    <section aria-labelledby="offene-aufgaben" className="rounded-card border border-border bg-surface p-6">
      <h2 id="offene-aufgaben" className="mb-2 text-section font-semibold">
        Offene Aufgaben
      </h2>
      {none ? (
        <p>Keine offenen Aufgaben</p>
      ) : (
        <ul aria-label="Offene Aufgaben dieses Bestands" className="flex flex-col divide-y divide-border">
          {tasks
            .filter((task) => !(task.hiddenWhenZero === true && task.read.status === 'success' && task.read.data === 0))
            .map((task) => (
              <li key={task.id} aria-label={task.label} className="flex flex-col gap-1 py-2">
                <Link href={task.href}>{task.label}</Link>
                {task.read.status === 'pending' ? (
                  <LoadingState label="Wird gezählt …" />
                ) : task.read.status === 'error' ? (
                  task.unreadable === undefined ? (
                    <ReadProblem error={task.read.error} onRetry={() => void task.read.refetch()} />
                  ) : (
                    <p className="text-muted">{task.unreadable}</p>
                  )
                ) : (
                  <p className={`tabular-nums ${task.read.data === 0 ? 'text-muted' : 'font-semibold'}`}>{task.text(task.read.data)}</p>
                )}
              </li>
            ))}
        </ul>
      )}
      {times.length > 0 && <p className="mt-2 text-label text-muted">{fetchedText(times)}</p>}
      <button type="button" className={`${secondaryButtonClass} mt-3`} disabled={busy} onClick={() => tasks.forEach((task) => void task.read.refetch())}>
        Neu laden
      </button>
    </section>
  );
}

/** „Abgerufen am 10.12.2026, 14:03:12“, or the range of the reads when they differ (ui-guide.md §3.3). */
export function fetchedText(times: readonly number[]): string {
  const first = fetchedAt.format(Math.min(...times));
  const last = fetchedAt.format(Math.max(...times));
  return first === last ? `Abgerufen am ${first}` : `Abgerufen zwischen ${first} und ${last} (einzelne Abrufe)`;
}
