import type { FormEvent, ReactNode } from 'react';
import { ApiError, partitionFieldErrors } from '../../api/errors';
import type { PageDto } from '../../api/transactions';
import type { AcquisitionDto } from '../../api/acquisitions';
import {
  ACQUISITION_LIST_FIELD_NAMES,
  acquisitionParamsFromForm,
  hasAcquisitionFilters,
  toAcquisitionSearch,
  withAcquisitionPage,
  type AcquisitionListParams,
} from '../../erwerbe/acquisition-list-params';
import { formatMoney } from '../../format/money';
import { pageCount } from '../../transactions/list-params';
import { Badge } from '../Badge';
import { describeFieldError } from '../error-text';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem } from '../states';
import { inputClass } from '../forms/input-class';
import { acquisitionStatusLabel, dayText } from './acquisition-labels';
import { partiesText, propertyText, type AcquisitionNames } from './names';

/**
 * The list of Acquisitions (acquisition.md amendment of 2026-12-25, VC-X-128 rule 2, decided question 7): filter bar
 * (Status, Objekt, Person, in the URL), table (Objekt, Käufer, Vertrag vom, Übergang, Erworbener Anteil, Kaufpreis,
 * Status), 50 per page in the backend's order, one read per view. The default is „Alle“ (no `status` sent); a cancelled
 * row is muted and marked „Storniert“. Below `sm` the rows are cards, so nothing scrolls sideways at 390 px (edge case 11).
 */
export function AcquisitionListView(props: {
  readonly params: AcquisitionListParams;
  readonly list: Loadable<PageDto<AcquisitionDto>>;
  readonly names: AcquisitionNames;
  readonly listHref: (params: AcquisitionListParams) => string;
  readonly newHref: string;
  readonly acquisitionHref: (acquisitionId: string) => string;
  readonly onFilter: (params: AcquisitionListParams) => void;
  readonly onRetry: () => void;
}) {
  const resetHref = props.listHref({ filters: {}, page: '1', pageSize: props.params.pageSize });
  return (
    <>
      <div>
        <Link href={props.newHref}>Erwerb anlegen</Link>
      </div>
      {/* Remounted when the names arrive, so a choice of the URL is selected by its name, not as „Unbekannt“. */}
      <FilterBar key={`${toAcquisitionSearch(props.params)}|${props.names.parties.status}|${props.names.references.status}`} {...props} />
      <section aria-labelledby="ergebnis" className="flex flex-col gap-4">
        <h2 id="ergebnis" className="text-section font-semibold">
          Erwerbe
        </h2>
        <ListContent {...props} resetHref={resetHref} />
      </section>
      {hasAcquisitionFilters(props.params) && (
        <div>
          <Link href={resetHref} reload>
            Filter zurücksetzen
          </Link>
        </div>
      )}
    </>
  );
}

type Option = { readonly value: string; readonly text: string };

function FilterBar(props: {
  readonly params: AcquisitionListParams;
  readonly list: Loadable<PageDto<AcquisitionDto>>;
  readonly names: AcquisitionNames;
  readonly onFilter: (params: AcquisitionListParams) => void;
}) {
  const failure = props.list.status === 'error' ? props.list.error : undefined;
  const refused = failure instanceof ApiError ? partitionFieldErrors(failure.fields, ACQUISITION_LIST_FIELD_NAMES).known : [];
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    props.onFilter(acquisitionParamsFromForm(new FormData(event.currentTarget).entries(), props.params.pageSize));
  };
  const { status, propertyReferenceId, partyId } = props.params.filters;
  const parties: readonly Option[] =
    props.names.parties.status === 'success' ? props.names.parties.data.items.map((p) => ({ value: p.partyId, text: p.displayName })) : [];
  const objects: readonly Option[] =
    props.names.references.status === 'success'
      ? props.names.references.data.items.map((r) => ({ value: r.propertyReferenceId, text: propertyText(props.names, r.propertyReferenceId) }))
      : [];
  const select = (id: string, name: string, label: string, value: string | undefined, options: readonly Option[], all = 'Alle') => {
    const texts = refused.filter((entry) => entry.field === name).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}.`);
    const error = texts.length === 0 ? undefined : texts.join(' ');
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <select
          id={id}
          name={name}
          defaultValue={value ?? ''}
          className={inputClass}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : `${id}-fehler`}
        >
          <option value="">{all}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.text}
            </option>
          ))}
          {/* A value of the URL the list cannot name stays selected as it is, never silently dropped. */}
          {value !== undefined && !options.some((option) => option.value === value) && <option value={value}>{`Unbekannt (${value})`}</option>}
        </select>
        {error !== undefined && (
          <p id={`${id}-fehler`} className="text-label text-danger-text">
            {error}
          </p>
        )}
      </div>
    );
  };
  return (
    <form role="search" aria-label="Erwerbe filtern" onSubmit={submit} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
      <div className="grid gap-4 md:grid-cols-3">
        {select(
          'filter-status',
          'status',
          'Status',
          status,
          ['DRAFT', 'CONFIRMED', 'CANCELLED'].map((code) => ({ value: code, text: acquisitionStatusLabel(code).text })),
        )}
        {select('filter-objekt', 'propertyReferenceId', 'Objekt', propertyReferenceId, objects)}
        {select('filter-person', 'partyId', 'Person', partyId, parties)}
      </div>
      <div>
        <button type="submit" className={buttonClass}>
          Filter anwenden
        </button>
      </div>
    </form>
  );
}

function ListContent(props: {
  readonly newHref: string;
  readonly params: AcquisitionListParams;
  readonly list: Loadable<PageDto<AcquisitionDto>>;
  readonly names: AcquisitionNames;
  readonly listHref: (params: AcquisitionListParams) => string;
  readonly acquisitionHref: (acquisitionId: string) => string;
  readonly resetHref: string;
  readonly onRetry: () => void;
}) {
  const { list, params } = props;
  if (list.status === 'pending') return <LoadingState label="Erwerbe werden geladen …" />;
  if (list.status === 'error') {
    return (
      <ReadProblem error={list.error} onRetry={props.onRetry}>
        {list.error instanceof ApiError && list.error.status === 400 && (
          <Link href={props.resetHref} reload>
            Filter zurücksetzen
          </Link>
        )}
      </ReadProblem>
    );
  }
  const page = list.data;
  const pages = pageCount(page.total, page.pageSize);
  if (page.total === 0) {
    // ui-guide.md §7.5: without filters the empty list names what is missing and offers the create (VC-X-168).
    return hasAcquisitionFilters(params) ? (
      <Notice tone="info">
        <p>Kein Erwerb passt zu diesen Filtern.</p>
      </Notice>
    ) : (
      <Notice tone="info">
        <p>Noch kein Erwerb.</p>
        <Link href={props.newHref}>Erwerb anlegen</Link>
      </Notice>
    );
  }
  if (page.items.length === 0) {
    return (
      <Notice tone="warning">
        <p>{`Seite ${page.page} gibt es nicht; die Liste hat ${pages} ${pages === 1 ? 'Seite' : 'Seiten'}.`}</p>
        <Link href={props.listHref(withAcquisitionPage(params, pages))}>Zur letzten Seite</Link>
      </Notice>
    );
  }
  const head = (text: string) => (
    <th scope="col" className="p-3">
      {text}
    </th>
  );
  return (
    <>
      <div className="rounded-card border border-border bg-surface p-4 sm:p-0">
        <table className="w-full text-left max-sm:block">
          <caption className="sr-only">{`Erwerbe, Seite ${page.page} von ${pages}`}</caption>
          <thead className="border-b border-border text-label text-muted max-sm:sr-only">
            <tr>
              {head('Objekt')}
              {head('Käufer')}
              {head('Vertrag vom')}
              {head('Übergang')}
              {head('Erworbener Anteil')}
              {head('Kaufpreis')}
              {head('Status')}
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {page.items.map((acquisition) => (
              <Row key={acquisition.acquisitionId} acquisition={acquisition} names={props.names} href={props.acquisitionHref(acquisition.acquisitionId)} />
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page.page} pages={pages} total={page.total} params={params} listHref={props.listHref} />
    </>
  );
}

function Cell({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <td
      data-label={label}
      className="p-3 max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1 max-sm:before:shrink-0 max-sm:before:text-label max-sm:before:text-muted max-sm:before:content-[attr(data-label)]"
    >
      <div className="min-w-0 break-words max-sm:text-right">{children}</div>
    </td>
  );
}

function Row({ acquisition: a, names, href }: { readonly acquisition: AcquisitionDto; readonly names: AcquisitionNames; readonly href: string }) {
  const cancelled = a.status === 'CANCELLED';
  return (
    <tr className={`max-sm:block max-sm:py-2 ${cancelled ? 'text-muted' : ''}`} data-status={a.status}>
      <Cell label="Objekt">
        <Link href={href} aria-label={`Erwerb ${propertyText(names, a.propertyReferenceId)} vom ${dayText(a.contractDate)} öffnen`}>
          {propertyText(names, a.propertyReferenceId)}
        </Link>
      </Cell>
      <Cell label="Käufer">{partiesText(names, a.buyerPartyIds)}</Cell>
      <Cell label="Vertrag vom">{dayText(a.contractDate)}</Cell>
      <Cell label="Übergang">{dayText(a.economicTransferDate)}</Cell>
      <Cell label="Erworbener Anteil">{a.acquiredShare}</Cell>
      <Cell label="Kaufpreis">{formatMoney(a.purchasePrice) ?? a.purchasePrice.amount}</Cell>
      <Cell label="Status">
        <Badge label={acquisitionStatusLabel(a.status)} />
      </Cell>
    </tr>
  );
}

function Pagination(props: {
  readonly page: number;
  readonly pages: number;
  readonly total: number;
  readonly params: AcquisitionListParams;
  readonly listHref: (params: AcquisitionListParams) => string;
}) {
  const previous = props.page > 1 ? props.listHref(withAcquisitionPage(props.params, Math.min(props.page - 1, props.pages))) : undefined;
  const next = props.page < props.pages ? props.listHref(withAcquisitionPage(props.params, props.page + 1)) : undefined;
  return (
    <nav aria-label="Seiten der Erwerbsliste" className="flex flex-wrap items-center gap-4">
      {previous === undefined ? <span className="text-muted">Vorherige Seite</span> : <Link href={previous}>Vorherige Seite</Link>}
      <p className="tabular-nums">{`Seite ${props.page} von ${props.pages} · ${props.total} ${props.total === 1 ? 'Erwerb' : 'Erwerbe'}`}</p>
      {next === undefined ? <span className="text-muted">Nächste Seite</span> : <Link href={next}>Nächste Seite</Link>}
    </nav>
  );
}
