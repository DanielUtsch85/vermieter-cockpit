import type { FormEvent, ReactNode } from 'react';
import { ApiError, partitionFieldErrors } from '../../api/errors';
import type { PageDto } from '../../api/transactions';
import type { WegDto } from '../../api/wegs';
import { hasWegFilters, toWegSearch, WEG_LIST_FIELD_NAMES, wegParamsFromForm, withWegPage, type WegListParams } from '../../weg/weg-list-params';
import { pageCount } from '../../transactions/list-params';
import { Badge } from '../Badge';
import { describeFieldError } from '../error-text';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem } from '../states';
import { inputClass } from '../forms/input-class';
import { monthText, wegStatusLabel } from './weg-labels';
import { partyText, unitText, type WegNames } from './names';

/**
 * The list of WEGs (weg.md amendment of 2026-12-24, VC-X-127 rule 2): filter bar (Status, Verwalter, Objekt, in the URL),
 * table (Name, Verwalter, Wirtschaftsjahr ab, Status), pages from the server's `total`, 50 per page. The default status is
 * „Aktiv“; a `VOID` WEG only on request. Below `sm` the rows are cards, so nothing scrolls sideways at 390 px (edge
 * case 9).
 */
export function WegListView(props: {
  readonly params: WegListParams;
  readonly list: Loadable<PageDto<WegDto>>;
  readonly names: WegNames;
  readonly listHref: (params: WegListParams) => string;
  readonly newHref: string;
  readonly wegHref: (wegId: string) => string;
  readonly onFilter: (params: WegListParams) => void;
  readonly onRetry: () => void;
}) {
  const resetHref = props.listHref({ filters: {}, page: '1', pageSize: props.params.pageSize });
  return (
    <>
      <div>
        <Link href={props.newHref}>WEG anlegen</Link>
      </div>
      {/* Remounted when the names arrive, so a choice of the URL is selected by its name, not as „Unbekannt“. */}
      <FilterBar key={`${toWegSearch(props.params)}|${props.names.parties.status}|${props.names.references.status}`} {...props} />
      <section aria-labelledby="ergebnis" className="flex flex-col gap-4">
        <h2 id="ergebnis" className="text-section font-semibold">
          WEGs
        </h2>
        <ListContent {...props} resetHref={resetHref} />
      </section>
      {hasWegFilters(props.params) && (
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
  readonly params: WegListParams;
  readonly list: Loadable<PageDto<WegDto>>;
  readonly names: WegNames;
  readonly onFilter: (params: WegListParams) => void;
}) {
  const failure = props.list.status === 'error' ? props.list.error : undefined;
  const refused = failure instanceof ApiError ? partitionFieldErrors(failure.fields, WEG_LIST_FIELD_NAMES).known : [];
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    props.onFilter(wegParamsFromForm(new FormData(event.currentTarget).entries(), props.params.pageSize));
  };
  const { status, administratorPartyId, propertyReferenceId } = props.params.filters;
  const parties: readonly Option[] =
    props.names.parties.status === 'success' ? props.names.parties.data.items.map((p) => ({ value: p.partyId, text: p.displayName })) : [];
  const units: readonly Option[] =
    props.names.references.status === 'success'
      ? props.names.references.data.items.map((r) => ({ value: r.propertyReferenceId, text: unitText(props.names, r.propertyReferenceId) }))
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
    <form role="search" aria-label="WEGs filtern" onSubmit={submit} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
      <div className="grid gap-4 md:grid-cols-3">
        {select(
          'filter-status',
          'status',
          'Status',
          status,
          [
            { value: 'VOID', text: wegStatusLabel('VOID').text },
            { value: 'ACTIVE,VOID', text: 'Alle, auch ungültige' },
          ],
          wegStatusLabel('ACTIVE').text,
        )}
        {select('filter-verwalter', 'administratorPartyId', 'Verwalter', administratorPartyId, parties)}
        {select('filter-objekt', 'propertyReferenceId', 'Objekt', propertyReferenceId, units)}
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
  readonly params: WegListParams;
  readonly list: Loadable<PageDto<WegDto>>;
  readonly names: WegNames;
  readonly listHref: (params: WegListParams) => string;
  readonly wegHref: (wegId: string) => string;
  readonly resetHref: string;
  readonly onRetry: () => void;
}) {
  const { list, params } = props;
  if (list.status === 'pending') return <LoadingState label="WEGs werden geladen …" />;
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
    return hasWegFilters(params) ? (
      <Notice tone="info">
        <p>Keine WEG passt zu diesen Filtern.</p>
      </Notice>
    ) : (
      <Notice tone="info">
        <p>Noch keine WEG.</p>
        <Link href={props.newHref}>WEG anlegen</Link>
      </Notice>
    );
  }
  if (page.items.length === 0) {
    return (
      <Notice tone="warning">
        <p>{`Seite ${page.page} gibt es nicht; die Liste hat ${pages} ${pages === 1 ? 'Seite' : 'Seiten'}.`}</p>
        <Link href={props.listHref(withWegPage(params, pages))}>Zur letzten Seite</Link>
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
          <caption className="sr-only">{`WEGs, Seite ${page.page} von ${pages}`}</caption>
          <thead className="border-b border-border text-label text-muted max-sm:sr-only">
            <tr>
              {head('Name')}
              {head('Verwalter')}
              {head('Wirtschaftsjahr ab')}
              {head('Status')}
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {page.items.map((weg) => (
              <Row key={weg.wegId} weg={weg} names={props.names} href={props.wegHref(weg.wegId)} />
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

function Row({ weg, names, href }: { readonly weg: WegDto; readonly names: WegNames; readonly href: string }) {
  return (
    <tr className="max-sm:block max-sm:py-2">
      <Cell label="Name">
        <Link href={href} aria-label={`WEG ${weg.displayName} öffnen`}>
          {weg.displayName}
        </Link>
      </Cell>
      <Cell label="Verwalter">{partyText(names, weg.administratorPartyId)}</Cell>
      <Cell label="Wirtschaftsjahr ab">{monthText(weg.financialYearStartMonth)}</Cell>
      <Cell label="Status">
        <Badge label={wegStatusLabel(weg.status)} />
      </Cell>
    </tr>
  );
}

function Pagination(props: {
  readonly page: number;
  readonly pages: number;
  readonly total: number;
  readonly params: WegListParams;
  readonly listHref: (params: WegListParams) => string;
}) {
  const previous = props.page > 1 ? props.listHref(withWegPage(props.params, Math.min(props.page - 1, props.pages))) : undefined;
  const next = props.page < props.pages ? props.listHref(withWegPage(props.params, props.page + 1)) : undefined;
  return (
    <nav aria-label="Seiten der WEG-Liste" className="flex flex-wrap items-center gap-4">
      {previous === undefined ? <span className="text-muted">Vorherige Seite</span> : <Link href={previous}>Vorherige Seite</Link>}
      <p className="tabular-nums">{`Seite ${props.page} von ${props.pages} · ${props.total} ${props.total === 1 ? 'WEG' : 'WEGs'}`}</p>
      {next === undefined ? <span className="text-muted">Nächste Seite</span> : <Link href={next}>Nächste Seite</Link>}
    </nav>
  );
}
