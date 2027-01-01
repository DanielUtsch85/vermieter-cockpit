import type { FormEvent, ReactNode } from 'react';
import { ApiError, partitionFieldErrors } from '../../api/errors';
import type { PartyWithUsesDto } from '../../api/parties';
import type { PageDto } from '../../api/transactions';
import {
  ALL_PARTY_STATUSES,
  hasPartyFilters,
  PARTY_LIST_FIELD_NAMES,
  partyParamsFromForm,
  toPartySearch,
  withPartyPage,
  type PartyListParams,
} from '../../parties/party-list-params';
import { usesListText } from '../../parties/party-uses';
import { pageCount } from '../../transactions/list-params';
import { Badge } from '../Badge';
import { describeFieldError } from '../error-text';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem } from '../states';
import { inputClass } from '../forms/input-class';
import { INACTIVE_LABEL, MRE_TENANTS_SENTENCE, PARTY_TYPE_TEXT, partyTypeText } from './party-labels';

/**
 * The page „Personen“ (api-design §19.2 rule 3, VC-X-167; Entscheidung des Projektinhabers, 2027-01-01): filter bar
 * (Name, Art, Status, in the URL; the status defaults to active), table (Name with „ungültig“ for an inactive Party,
 * „Art“, „Verwendung“), pages from the server's `total`, 50 per page, „Person anlegen“ and the sentence that MRE's
 * Tenants are not listed here. Below `sm` the rows are cards, so nothing scrolls sideways at 390 px.
 */
export function PartyListView(props: {
  readonly params: PartyListParams;
  readonly list: Loadable<PageDto<PartyWithUsesDto>>;
  readonly listHref: (params: PartyListParams) => string;
  readonly newHref: string;
  readonly partyHref: (partyId: string) => string;
  readonly onFilter: (params: PartyListParams) => void;
  readonly onRetry: () => void;
}) {
  const resetHref = props.listHref({ filters: {}, page: '1', pageSize: props.params.pageSize });
  return (
    <>
      <p className="text-muted">{MRE_TENANTS_SENTENCE}</p>
      <div>
        <Link href={props.newHref}>Person anlegen</Link>
      </div>
      <FilterBar key={toPartySearch(props.params)} params={props.params} list={props.list} onFilter={props.onFilter} />
      <section aria-label="Personen" className="flex flex-col gap-4">
        <ListContent {...props} resetHref={resetHref} />
      </section>
      {hasPartyFilters(props.params) && (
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
  readonly params: PartyListParams;
  readonly list: Loadable<PageDto<PartyWithUsesDto>>;
  readonly onFilter: (params: PartyListParams) => void;
}) {
  const failure = props.list.status === 'error' ? props.list.error : undefined;
  const refused = failure instanceof ApiError ? partitionFieldErrors(failure.fields, PARTY_LIST_FIELD_NAMES).known : [];
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    props.onFilter(partyParamsFromForm(new FormData(event.currentTarget).entries(), props.params.pageSize));
  };
  const errorOf = (name: string) => {
    const texts = refused.filter((entry) => entry.field === name).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}.`);
    return texts.length === 0 ? undefined : texts.join(' ');
  };
  const described = (id: string, error: string | undefined) => ({
    'aria-invalid': error !== undefined,
    'aria-describedby': error === undefined ? undefined : `${id}-fehler`,
  });
  const errorText = (id: string, error: string | undefined) =>
    error === undefined ? null : (
      <p id={`${id}-fehler`} className="text-label text-danger-text">
        {error}
      </p>
    );
  const select = (id: string, name: string, label: string, value: string | undefined, options: readonly Option[], first: string) => {
    const error = errorOf(name);
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <select id={id} name={name} defaultValue={value ?? ''} className={inputClass} {...described(id, error)}>
          <option value="">{first}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.text}
            </option>
          ))}
          {/* A value of the URL the list cannot name stays selected as it is, never silently dropped. */}
          {value !== undefined && !options.some((option) => option.value === value) && <option value={value}>{`Unbekannt (${value})`}</option>}
        </select>
        {errorText(id, error)}
      </div>
    );
  };
  const { name, partyType, status } = props.params.filters;
  const nameError = errorOf('name');
  return (
    <form role="search" aria-label="Personen filtern" onSubmit={submit} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="filter-name" className="font-semibold">
            Name
          </label>
          <input id="filter-name" name="name" type="search" defaultValue={name ?? ''} className={inputClass} {...described('filter-name', nameError)} />
          {errorText('filter-name', nameError)}
        </div>
        {select(
          'filter-art',
          'partyType',
          'Art',
          partyType,
          Object.entries(PARTY_TYPE_TEXT).map(([value, text]) => ({ value, text })),
          'Alle',
        )}
        {select(
          'filter-status',
          'status',
          'Status',
          status,
          [
            { value: 'INACTIVE', text: INACTIVE_LABEL.text },
            { value: ALL_PARTY_STATUSES, text: 'Alle, auch ungültige' },
          ],
          'Aktiv',
        )}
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
  readonly params: PartyListParams;
  readonly list: Loadable<PageDto<PartyWithUsesDto>>;
  readonly listHref: (params: PartyListParams) => string;
  readonly partyHref: (partyId: string) => string;
  readonly resetHref: string;
  readonly onRetry: () => void;
}) {
  const { list, params } = props;
  if (list.status === 'pending') return <LoadingState label="Personen werden geladen …" />;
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
    return (
      <Notice tone="info">
        <p>{hasPartyFilters(params) ? 'Keine Person passt zu diesen Filtern.' : 'In diesem Bestand gibt es noch keine Person.'}</p>
      </Notice>
    );
  }
  if (page.items.length === 0) {
    return (
      <Notice tone="warning">
        <p>{`Seite ${page.page} gibt es nicht; die Liste hat ${pages} ${pages === 1 ? 'Seite' : 'Seiten'}.`}</p>
        <Link href={props.listHref(withPartyPage(params, pages))}>Zur letzten Seite</Link>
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
      <div className="rounded-card border border-border bg-surface">
        <table className="w-full border-collapse text-left">
          <thead className="max-sm:sr-only">
            <tr className="border-b border-border">
              {head('Name')}
              {head('Art')}
              {head('Verwendung')}
            </tr>
          </thead>
          <tbody className="max-sm:block max-sm:divide-y max-sm:divide-border max-sm:px-3">
            {page.items.map((party) => (
              <Row key={party.partyId} party={party} href={props.partyHref(party.partyId)} />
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

function Row({ party, href }: { readonly party: PartyWithUsesDto; readonly href: string }) {
  return (
    <tr className="max-sm:block max-sm:py-2">
      <Cell label="Name">
        <span className="flex flex-wrap items-center gap-2">
          <Link href={href} aria-label={`Person ${party.displayName} öffnen`}>
            {party.displayName}
          </Link>
          {party.status === 'INACTIVE' && <Badge label={INACTIVE_LABEL} />}
        </span>
      </Cell>
      <Cell label="Art">{partyTypeText(party.partyType)}</Cell>
      <Cell label="Verwendung">{usesListText(party.uses)}</Cell>
    </tr>
  );
}

function Pagination(props: {
  readonly page: number;
  readonly pages: number;
  readonly total: number;
  readonly params: PartyListParams;
  readonly listHref: (params: PartyListParams) => string;
}) {
  const previous = props.page > 1 ? props.listHref(withPartyPage(props.params, Math.min(props.page - 1, props.pages))) : undefined;
  const next = props.page < props.pages ? props.listHref(withPartyPage(props.params, props.page + 1)) : undefined;
  return (
    <nav aria-label="Seiten der Personenliste" className="flex flex-wrap items-center gap-4">
      {previous === undefined ? <span className="text-muted">Vorherige Seite</span> : <Link href={previous}>Vorherige Seite</Link>}
      <p className="tabular-nums">{`Seite ${props.page} von ${props.pages} · ${props.total} ${props.total === 1 ? 'Person' : 'Personen'}`}</p>
      {next === undefined ? <span className="text-muted">Nächste Seite</span> : <Link href={next}>Nächste Seite</Link>}
    </nav>
  );
}
