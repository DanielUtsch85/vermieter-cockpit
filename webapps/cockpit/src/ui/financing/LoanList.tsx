import type { FormEvent, ReactNode } from 'react';
import { ApiError, partitionFieldErrors } from '../../api/errors';
import type { LoanDto, PageDto } from '../../api/loans';
import { hasLoanFilters, LOAN_LIST_FIELD_NAMES, loanParamsFromForm, toLoanSearch, withLoanPage, type LoanListParams } from '../../financing/loan-list-params';
import { formatBusinessDate } from '../../format/dates';
import { describeFieldError } from '../error-text';
import { pageCount } from '../../transactions/list-params';
import { Badge } from '../Badge';
import { DateText, MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem } from '../states';
import { inputClass } from '../forms/input-class';
import { LOAN_STATUS_CODES, loanStatusLabel } from './financing-labels';
import { acquisitionsOf, acquisitionText, partiesOf, partyName, pickerNote, type FinancingNames } from './names';

/**
 * The Loan list (ui-guide.md §6.8; Issue #409, step F1): filter bar (status, a Party as lender or borrower, the
 * Acquisition; api-design.md §41.1), table, pages from the server's `total`. Every state is its own text (§7.4, §11):
 * loading, refused, nothing in the Realm, nothing for these filters, a page beyond the last. No sum of the page (§5.2).
 * Below `sm` the rows are cards, so nothing scrolls sideways at 390 px (§4.2).
 */
export function LoanListView(props: {
  readonly params: LoanListParams;
  readonly list: Loadable<PageDto<LoanDto>>;
  readonly names: FinancingNames;
  readonly listHref: (params: LoanListParams) => string;
  readonly newHref: string;
  readonly loanHref: (loanId: string) => string;
  readonly onFilter: (params: LoanListParams) => void;
  readonly onRetry: () => void;
}) {
  const resetHref = props.listHref({ filters: {}, page: '1', pageSize: props.params.pageSize });
  return (
    <>
      <div>
        <Link href={props.newHref}>Darlehen anlegen</Link>
      </div>
      <LoanFilterBar key={toLoanSearch(props.params)} {...props} resetHref={resetHref} />
      <section aria-labelledby="ergebnis" className="flex flex-col gap-4">
        <h2 id="ergebnis" className="text-section font-semibold">
          Darlehen
        </h2>
        <ListContent {...props} resetHref={resetHref} />
      </section>
    </>
  );
}

function LoanFilterBar(props: {
  readonly params: LoanListParams;
  readonly list: Loadable<PageDto<LoanDto>>;
  readonly names: FinancingNames;
  readonly resetHref: string;
  readonly onFilter: (params: LoanListParams) => void;
}) {
  const failure = props.list.status === 'error' ? props.list.error : undefined;
  const refused = failure instanceof ApiError ? partitionFieldErrors(failure.fields, LOAN_LIST_FIELD_NAMES).known : [];
  const errorOf = (name: string) => {
    const texts = refused.filter((entry) => entry.field === name).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}.`);
    return texts.length === 0 ? undefined : texts.join(' ');
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    props.onFilter(loanParamsFromForm(new FormData(event.currentTarget).entries(), props.params.pageSize));
  };
  const parties = partiesOf(props.names);
  const acquisitions = acquisitionsOf(props.names);
  const { status, partyId, acquisitionId } = props.params.filters;
  const select = (
    id: string,
    name: 'status' | 'partyId' | 'acquisitionId',
    label: string,
    value: string | undefined,
    options: readonly { readonly value: string; readonly text: string }[],
    note?: string,
  ) => {
    const error = errorOf(name);
    const described = [...(note === undefined ? [] : [`${id}-info`]), ...(error === undefined ? [] : [`${id}-fehler`])];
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
          aria-describedby={described.length === 0 ? undefined : described.join(' ')}
        >
          <option value="">Alle</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.text}
            </option>
          ))}
          {/* A value of the URL the list cannot name stays selected as it is, never silently dropped. */}
          {value !== undefined && !options.some((option) => option.value === value) && <option value={value}>{`Unbekannt (${value})`}</option>}
        </select>
        {note !== undefined && (
          <p id={`${id}-info`} className="text-label text-muted">
            {note}
          </p>
        )}
        {error !== undefined && (
          <p id={`${id}-fehler`} className="text-label text-danger-text">
            {error}
          </p>
        )}
      </div>
    );
  };
  return (
    <form role="search" aria-label="Darlehen filtern" onSubmit={submit} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
      <div className="grid gap-4 md:grid-cols-3">
        {select(
          'filter-status',
          'status',
          'Status',
          status,
          LOAN_STATUS_CODES.map((code) => ({ value: code, text: loanStatusLabel(code).text })),
        )}
        {select(
          'filter-person',
          'partyId',
          'Kreditgeber oder Darlehensnehmer',
          partyId,
          parties.map((party) => ({ value: party.partyId, text: party.displayName })),
          pickerNote(props.names.parties, 'Personen'),
        )}
        {select(
          'filter-erwerb',
          'acquisitionId',
          'Erwerb',
          acquisitionId,
          acquisitions.map((acquisition) => ({ value: acquisition.acquisitionId, text: acquisitionText(acquisition) })),
          pickerNote(props.names.acquisitions, 'Erwerbe'),
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className={buttonClass}>
          Filter anwenden
        </button>
        {hasLoanFilters(props.params) && (
          <Link href={props.resetHref} reload>
            Filter zurücksetzen
          </Link>
        )}
      </div>
    </form>
  );
}

function ListContent(props: {
  readonly newHref: string;
  readonly params: LoanListParams;
  readonly list: Loadable<PageDto<LoanDto>>;
  readonly names: FinancingNames;
  readonly listHref: (params: LoanListParams) => string;
  readonly loanHref: (loanId: string) => string;
  readonly resetHref: string;
  readonly onRetry: () => void;
}) {
  const { list, params } = props;
  if (list.status === 'pending') return <LoadingState label="Darlehen werden geladen …" />;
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
    return hasLoanFilters(params) ? (
      <Notice tone="info">
        <p>Kein Darlehen passt zu diesen Filtern.</p>
        <Link href={props.resetHref} reload>
          Filter zurücksetzen
        </Link>
      </Notice>
    ) : (
      // ui-guide.md §7.5: the empty list names what is missing and offers the create (VC-X-168).
      <Notice tone="info">
        <p>Noch kein Darlehen.</p>
        <Link href={props.newHref}>Darlehen anlegen</Link>
      </Notice>
    );
  }
  if (page.items.length === 0) {
    return (
      <Notice tone="warning">
        <p>{`Seite ${page.page} gibt es nicht; die Liste hat ${pages} ${pages === 1 ? 'Seite' : 'Seiten'}.`}</p>
        <Link href={props.listHref(withLoanPage(params, pages))}>Zur letzten Seite</Link>
      </Notice>
    );
  }
  return (
    <>
      <div className="rounded-card border border-border bg-surface p-4 sm:p-0">
        <table className="w-full text-left max-sm:block">
          <caption className="sr-only">{`Darlehen, Seite ${page.page} von ${pages}`}</caption>
          <thead className="border-b border-border text-label text-muted max-sm:sr-only">
            <tr>
              <th scope="col" className="p-3">
                Vertragsdatum
              </th>
              <th scope="col" className="p-3">
                Kreditgeber
              </th>
              <th scope="col" className="p-3 text-right">
                Ursprungsbetrag
              </th>
              <th scope="col" className="p-3">
                Auszahlung
              </th>
              <th scope="col" className="p-3">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {page.items.map((loan) => (
              <Row key={loan.loanId} loan={loan} names={props.names} href={props.loanHref(loan.loanId)} />
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page.page} pages={pages} total={page.total} params={params} listHref={props.listHref} />
    </>
  );
}

/** One cell: a line with its column name in front below `sm` (as the Buchungsdetail's splits), a table cell from `sm`. */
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

function Row({ loan, names, href }: { readonly loan: LoanDto; readonly names: FinancingNames; readonly href: string }) {
  const date = formatBusinessDate(loan.startDate) ?? loan.startDate;
  const lender = partyName(names, loan.lenderPartyId);
  return (
    <tr className="max-sm:block max-sm:py-2">
      <Cell label="Vertragsdatum">
        <Link href={href} aria-label={`Darlehen vom ${date}${lender === undefined ? '' : ` bei ${lender}`} öffnen`}>
          <DateText value={loan.startDate} />
        </Link>
      </Cell>
      <Cell label="Kreditgeber">
        {/* The lender's name opens the Loan too (Entscheidung des Projektinhabers, 2026-12-06): the name is what one looks for. */}
        <Link href={href}>
          <IdText name={lender} id={loan.lenderPartyId} />
        </Link>
      </Cell>
      <Cell label="Ursprungsbetrag" className="whitespace-nowrap sm:text-right">
        <MoneyText money={loan.principalOriginal} />
      </Cell>
      <Cell label="Auszahlung">
        <DateText value={loan.disbursementDate} missing="Keine Angabe" />
      </Cell>
      <Cell label="Status">
        <Badge label={loanStatusLabel(loan.status)} />
      </Cell>
    </tr>
  );
}

function Pagination(props: {
  readonly page: number;
  readonly pages: number;
  readonly total: number;
  readonly params: LoanListParams;
  readonly listHref: (params: LoanListParams) => string;
}) {
  const previous = props.page > 1 ? props.listHref(withLoanPage(props.params, Math.min(props.page - 1, props.pages))) : undefined;
  const next = props.page < props.pages ? props.listHref(withLoanPage(props.params, props.page + 1)) : undefined;
  return (
    <nav aria-label="Seiten der Darlehensliste" className="flex flex-wrap items-center gap-4">
      {previous === undefined ? (
        <span className="text-muted">Vorherige Seite</span>
      ) : (
        <Link href={previous} rel="prev">
          Vorherige Seite
        </Link>
      )}
      <p className="tabular-nums">{`Seite ${props.page} von ${props.pages} · ${props.total} Darlehen`}</p>
      {next === undefined ? (
        <span className="text-muted">Nächste Seite</span>
      ) : (
        <Link href={next} rel="next">
          Nächste Seite
        </Link>
      )}
    </nav>
  );
}
