import type { RentReconciliationDto } from '../../api/rent-reconciliations';
import type { PageDto } from '../../api/transactions';
import { MoneyText } from '../format';
import type { Loadable } from '../RealmChoice';
import { LoadingState, ReadProblem } from '../states';
import { STATUS_FILTERS, WRITE_BACK_STATES, writeBackStateLabel } from './rent-labels';
import { IdText } from '../IdText';
import { Link } from '../Link';
import { ReconciliationBadges, ReconciliationLink, TermDate } from './RentParts';

/**
 * The list's filters and page in the URL (ui-guide.md §3.2): `?status=CONFIRMED&page=2`; `alle` lists every status.
 * `mreWriteBackState` is a comma list of write-back states (api-design.md §37.1, VC-X-87), set by the overview's „Offene
 * Aufgaben“ (#439): `?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,FAILED`. A list with a state the client does not
 * know is read as no filter, never sent.
 */
export interface RentListParams {
  /** undefined: every status. */
  readonly status: string | undefined;
  /** undefined: every write-back state. */
  readonly mreWriteBackState?: readonly string[] | undefined;
  readonly page: number;
}

const ALL = 'alle';

function readWriteBackStates(value: string | null): readonly string[] | undefined {
  if (value === null) return undefined;
  const states = value.split(',');
  return states.every((state) => WRITE_BACK_STATES.includes(state)) ? states : undefined;
}

export function readRentListParams(search: string): RentListParams {
  const params = new URLSearchParams(search);
  const status = params.get('status');
  const page = params.get('page') ?? '1';
  const mreWriteBackState = readWriteBackStates(params.get('mreWriteBackState'));
  return {
    status: status === ALL ? undefined : STATUS_FILTERS.some(([code]) => code !== undefined && code === status) ? (status ?? undefined) : 'SUGGESTED',
    ...(mreWriteBackState === undefined ? {} : { mreWriteBackState }),
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

export function rentListSearch(params: RentListParams): string {
  const search = new URLSearchParams({ status: params.status ?? ALL });
  if (params.mreWriteBackState !== undefined) search.set('mreWriteBackState', params.mreWriteBackState.join(','));
  if (params.page > 1) search.set('page', String(params.page));
  return `?${search.toString()}`;
}

/** „nicht übertragen oder Übertragung fehlgeschlagen“: the filter's states as the badges name them, without „MRE: “. */
const writeBackFilterText = (states: readonly string[]) => states.map((state) => writeBackStateLabel(state).text.replace(/^MRE: /, '')).join(' oder ');

const EMPTY: Readonly<Record<string, string>> = {
  SUGGESTED: 'Keine offenen Vorschläge. Das heißt nicht, dass alle Mieten bezahlt sind: oben einen Zeitraum ermitteln.',
  CONFIRMED: 'Keine bestätigten Zuordnungen.',
  RELEASED: 'Keine aufgehobenen Zuordnungen.',
  REJECTED: 'Keine abgelehnten Vorschläge.',
};

/**
 * The reconciliations of the Realm (api-design.md §37.1: newest first), one status at a time: the term's date as the
 * main text, the amount, status and write-back state as two badges, the MRE Tenant id and the term key on one small
 * line (they stay visible until there are Tenant names; Entscheidung des Projektinhabers, 2026-11-11), and one link per
 * row, to the reconciliation; its Transaction and the term's coverage are linked from there (Issue #353 des
 * Projektinhabers, 2026-11-12, point 8). Loading, empty and error are distinct states (ui-guide.md §7.4); pages from
 * the server's `total`.
 */
export function ReconciliationListView(props: {
  readonly realmId: string;
  readonly params: RentListParams;
  readonly list: Loadable<PageDto<RentReconciliationDto>>;
  readonly href: (params: RentListParams) => string;
  readonly onRetry: () => void;
}) {
  const { params, list } = props;
  return (
    <section aria-labelledby="zuordnungen" className="rounded-card border border-border bg-surface p-6">
      <h2 id="zuordnungen" className="mb-2 text-section font-semibold">
        Vorschläge und Zuordnungen
      </h2>
      <nav aria-label="Status der Zuordnungen">
        <ul className="mb-3 flex flex-wrap gap-4">
          {STATUS_FILTERS.map(([code, label]) => (
            <li key={label}>
              {code === params.status ? (
                <span aria-current="page" className="font-semibold">
                  {label}
                </span>
              ) : (
                <Link href={props.href({ status: code, page: 1 })}>{label}</Link>
              )}
            </li>
          ))}
        </ul>
      </nav>
      {params.mreWriteBackState !== undefined && (
        <p className="mb-3">
          {`Nur mit MRE-Stand: ${writeBackFilterText(params.mreWriteBackState)}. `}
          <Link href={props.href({ status: params.status, page: 1 })}>Filter MRE-Stand zurücksetzen</Link>
        </p>
      )}
      {list.status === 'pending' ? (
        <LoadingState label="Zuordnungen werden geladen …" />
      ) : list.status === 'error' ? (
        <ReadProblem error={list.error} onRetry={props.onRetry} />
      ) : list.data.total === 0 ? (
        <p className="text-muted">
          {params.mreWriteBackState !== undefined
            ? 'Keine Zuordnungen mit diesem MRE-Stand.'
            : params.status === undefined
              ? 'Noch keine Vorschläge oder Zuordnungen.'
              : (EMPTY[params.status] ?? 'Keine Einträge.')}
        </p>
      ) : (
        <Rows {...props} page={list.data} />
      )}
    </section>
  );
}

function Rows(props: {
  readonly realmId: string;
  readonly params: RentListParams;
  readonly page: PageDto<RentReconciliationDto>;
  readonly href: (params: RentListParams) => string;
}) {
  const { page } = props;
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  if (page.items.length === 0) {
    return (
      <p>
        {`Seite ${page.page} gibt es nicht. `}
        <Link href={props.href({ ...props.params, page: pages })}>Zur letzten Seite</Link>
      </p>
    );
  }
  return (
    <>
      <ul aria-label={`Zuordnungen, Seite ${page.page} von ${pages}`} className="flex flex-col divide-y divide-border">
        {page.items.map((r) => (
          <li key={r.reconciliationId} className="flex flex-col gap-1 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold">
                <TermDate term={r.mreRentTerm} />
              </span>
              <MoneyText money={r.matchedAmount} />
              <ReconciliationBadges r={r} />
            </div>
            <p className="text-label text-muted">
              {'Mieter in MRE '}
              <IdText id={r.mreTenantId} />
              {' · Terminschlüssel '}
              <IdText id={r.mreRentTerm} />
            </p>
            <div>
              <ReconciliationLink realmId={props.realmId} id={r.reconciliationId}>
                {r.status === 'SUGGESTED' ? 'Vorschlag prüfen' : 'Zuordnung öffnen'}
              </ReconciliationLink>
            </div>
          </li>
        ))}
      </ul>
      <nav aria-label="Seiten" className="mt-3 flex flex-wrap items-center gap-4">
        {page.page > 1 && <Link href={props.href({ ...props.params, page: page.page - 1 })}>Vorherige Seite</Link>}
        <p className="tabular-nums">{`Seite ${page.page} von ${pages} · ${page.total} ${page.total === 1 ? 'Eintrag' : 'Einträge'}`}</p>
        {page.page < pages && <Link href={props.href({ ...props.params, page: page.page + 1 })}>Nächste Seite</Link>}
      </nav>
    </>
  );
}
