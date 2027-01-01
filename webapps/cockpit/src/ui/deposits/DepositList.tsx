import type { FormEvent, ReactNode } from 'react';
import { ApiError, partitionFieldErrors } from '../../api/errors';
import type { PageDto } from '../../api/transactions';
import type { SecurityDepositDto } from '../../api/security-deposits';
import {
  DEPOSIT_LIST_FIELD_NAMES,
  depositParamsFromForm,
  hasDepositFilters,
  toDepositSearch,
  withDepositPage,
  type DepositListParams,
} from '../../deposits/deposit-list-params';
import { pageCount } from '../../transactions/list-params';
import { Badge } from '../Badge';
import { describeFieldError } from '../error-text';
import { MoneyText } from '../format';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem } from '../states';
import { inputClass } from '../forms/input-class';
import { DEPOSIT_STATE_CODES, DEPOSIT_STATUS_CODES, depositRowState, depositStateLabel, depositStatusLabel } from './deposit-labels';
import { depositAccounts, tenantText, type DepositNames } from './names';

/**
 * The deposit list (api-design.md §47 amendment of 2026-12-23, VC-X-125 rule 2): filter bar (Zustand, Status, Mieter,
 * Kautionskonto, in the URL), table, pages from the server's `total`. The default status is „laufend und abgeschlossen“;
 * a `VOID` deposit only on request, shown „Ungültig“ and never by its `state`. No amount is computed or summed (ui-guide
 * §12). Below `sm` the rows are cards, so nothing scrolls sideways at 390 px (edge case 7).
 */
export function DepositListView(props: {
  readonly params: DepositListParams;
  readonly list: Loadable<PageDto<SecurityDepositDto>>;
  readonly names: DepositNames;
  readonly listHref: (params: DepositListParams) => string;
  /** Undefined while MRE cannot be read: no create then (edge case 1). */
  readonly newHref: string | undefined;
  readonly depositHref: (depositId: string) => string;
  readonly onFilter: (params: DepositListParams) => void;
  readonly onRetry: () => void;
}) {
  const resetHref = props.listHref({ filters: {}, page: '1', pageSize: props.params.pageSize });
  return (
    <>
      <div>
        {props.newHref === undefined ? (
          props.names.tenants.status === 'error' && (
            <Notice tone="warning">MRE ist gerade nicht erreichbar. Kautionen lassen sich erst wieder anlegen, wenn MRE antwortet.</Notice>
          )
        ) : (
          <Link href={props.newHref}>Kaution anlegen</Link>
        )}
      </div>
      <FilterBar key={toDepositSearch(props.params)} {...props} />
      <section aria-labelledby="ergebnis" className="flex flex-col gap-4">
        <h2 id="ergebnis" className="text-section font-semibold">
          Kautionen
        </h2>
        <ListContent {...props} resetHref={resetHref} />
      </section>
      {hasDepositFilters(props.params) && (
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
  readonly params: DepositListParams;
  readonly list: Loadable<PageDto<SecurityDepositDto>>;
  readonly names: DepositNames;
  readonly onFilter: (params: DepositListParams) => void;
}) {
  const failure = props.list.status === 'error' ? props.list.error : undefined;
  const refused = failure instanceof ApiError ? partitionFieldErrors(failure.fields, DEPOSIT_LIST_FIELD_NAMES).known : [];
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    props.onFilter(depositParamsFromForm(new FormData(event.currentTarget).entries(), props.params.pageSize));
  };
  const { state, status, mreTenantId, holdingFinancialAccountId } = props.params.filters;
  const tenants: readonly Option[] =
    props.names.tenants.status === 'success' ? props.names.tenants.data.map((t) => ({ value: t.id, text: tenantText(props.names, t.id) })) : [];
  const accounts = depositAccounts(props.names, holdingFinancialAccountId).map((a) => ({ value: a.financialAccountId, text: a.displayName }));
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
    <form role="search" aria-label="Kautionen filtern" onSubmit={submit} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
      <div className="grid gap-4 md:grid-cols-4">
        {select(
          'filter-zustand',
          'state',
          'Zustand',
          state,
          DEPOSIT_STATE_CODES.map((code) => ({ value: code, text: depositStateLabel(code).text })),
        )}
        {select(
          'filter-status',
          'status',
          'Status',
          status,
          [
            ...DEPOSIT_STATUS_CODES.map((code) => ({ value: code, text: depositStatusLabel(code).text })),
            { value: 'ACTIVE,CLOSED,VOID', text: 'Alle, auch ungültige' },
          ],
          'Laufend und abgeschlossen',
        )}
        {select('filter-mieter', 'mreTenantId', 'Mieter', mreTenantId, tenants)}
        {select('filter-konto', 'holdingFinancialAccountId', 'Kautionskonto', holdingFinancialAccountId, accounts)}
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
  readonly newHref: string | undefined;
  readonly params: DepositListParams;
  readonly list: Loadable<PageDto<SecurityDepositDto>>;
  readonly names: DepositNames;
  readonly listHref: (params: DepositListParams) => string;
  readonly depositHref: (depositId: string) => string;
  readonly resetHref: string;
  readonly onRetry: () => void;
}) {
  const { list, params } = props;
  if (list.status === 'pending') return <LoadingState label="Kautionen werden geladen …" />;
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
    // ui-guide.md §7.5: without filters the empty list names what is missing and offers the create (VC-X-168); while
    // MRE cannot be read there is no create (edge case 1), and the notice above the list says so.
    return hasDepositFilters(params) ? (
      <Notice tone="info">
        <p>Keine Kaution passt zu diesen Filtern.</p>
      </Notice>
    ) : (
      <Notice tone="info">
        <p>Noch keine Kaution.</p>
        {props.newHref !== undefined && <Link href={props.newHref}>Kaution anlegen</Link>}
      </Notice>
    );
  }
  if (page.items.length === 0) {
    return (
      <Notice tone="warning">
        <p>{`Seite ${page.page} gibt es nicht; die Liste hat ${pages} ${pages === 1 ? 'Seite' : 'Seiten'}.`}</p>
        <Link href={props.listHref(withDepositPage(params, pages))}>Zur letzten Seite</Link>
      </Notice>
    );
  }
  const head = (text: string, right = false) => (
    <th scope="col" className={`p-3 ${right ? 'text-right' : ''}`}>
      {text}
    </th>
  );
  return (
    <>
      <div className="rounded-card border border-border bg-surface p-4 sm:p-0">
        <table className="w-full text-left max-sm:block">
          <caption className="sr-only">{`Kautionen, Seite ${page.page} von ${pages}`}</caption>
          <thead className="border-b border-border text-label text-muted max-sm:sr-only">
            <tr>
              {head('Mieter')}
              {head('Erwartet', true)}
              {head('Erhalten', true)}
              {head('Gehalten', true)}
              {head('Zurückgezahlt', true)}
              {head('Zustand')}
              {head('Status')}
              {head('Hinweise', true)}
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {page.items.map((deposit) => (
              <Row key={deposit.securityDepositId} deposit={deposit} names={props.names} href={props.depositHref(deposit.securityDepositId)} />
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page.page} pages={pages} total={page.total} params={params} listHref={props.listHref} />
    </>
  );
}

function Cell({ label, className = '', children }: { readonly label: string; readonly className?: string; readonly children: ReactNode }) {
  return (
    <td
      data-label={label}
      className={`p-3 max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1 max-sm:before:shrink-0 max-sm:before:text-label max-sm:before:text-muted max-sm:before:content-[attr(data-label)] ${className}`}
    >
      <div className="min-w-0 break-words max-sm:text-right">{children}</div>
    </td>
  );
}

function Row({ deposit, names, href }: { readonly deposit: SecurityDepositDto; readonly names: DepositNames; readonly href: string }) {
  const tenant = tenantText(names, deposit.mreTenantId);
  return (
    <tr className="max-sm:block max-sm:py-2">
      <Cell label="Mieter">
        <Link href={href} aria-label={`Kaution von ${tenant} öffnen`}>
          {tenant}
        </Link>
      </Cell>
      <Cell label="Erwartet" className="sm:text-right">
        <MoneyText money={deposit.expectedAmount} />
      </Cell>
      <Cell label="Erhalten" className="sm:text-right">
        <MoneyText money={deposit.received} />
      </Cell>
      <Cell label="Gehalten" className="sm:text-right">
        <MoneyText money={deposit.held} />
      </Cell>
      <Cell label="Zurückgezahlt" className="sm:text-right">
        <MoneyText money={deposit.returned} />
      </Cell>
      <Cell label="Zustand">
        <Badge label={depositRowState(deposit)} />
      </Cell>
      <Cell label="Status">
        <Badge label={depositStatusLabel(deposit.status)} />
      </Cell>
      <Cell label="Hinweise" className="sm:text-right">
        <span className="tabular-nums">{deposit.flags.length === 0 ? 'keine' : String(deposit.flags.length)}</span>
      </Cell>
    </tr>
  );
}

function Pagination(props: {
  readonly page: number;
  readonly pages: number;
  readonly total: number;
  readonly params: DepositListParams;
  readonly listHref: (params: DepositListParams) => string;
}) {
  const previous = props.page > 1 ? props.listHref(withDepositPage(props.params, Math.min(props.page - 1, props.pages))) : undefined;
  const next = props.page < props.pages ? props.listHref(withDepositPage(props.params, props.page + 1)) : undefined;
  return (
    <nav aria-label="Seiten der Kautionsliste" className="flex flex-wrap items-center gap-4">
      {previous === undefined ? <span className="text-muted">Vorherige Seite</span> : <Link href={previous}>Vorherige Seite</Link>}
      <p className="tabular-nums">{`Seite ${props.page} von ${props.pages} · ${props.total} ${props.total === 1 ? 'Kaution' : 'Kautionen'}`}</p>
      {next === undefined ? <span className="text-muted">Nächste Seite</span> : <Link href={next}>Nächste Seite</Link>}
    </nav>
  );
}
