import { useQuery } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import type { DeClient } from '../../api/client';
import { getTenantHistory, type TenantHistoryDto } from '../../api/rent-reconciliations';
import type { MreProperty } from '../../api/setup';
import type { MreTenant } from '../../api/tenants';
import { currentMonth, mreStateText } from '../../rent/month-overview';
import {
  frequencyText,
  groupHistory,
  leaseEnd,
  mreTenantPagePath,
  readTenantStand,
  sharedNames,
  standText,
  TENANT_STANDS,
  tenantStandSearch,
  visibleTenants,
  type TenantStand,
} from '../../rent/tenants';
import { propertyPath, rentTermPath, tenantListPath, tenantPath } from '../../routing';
import { DateText, MoneyText } from '../format';
import { IdText } from '../IdText';
import { TermDocuments, type ReadTermDocument } from '../rent/RentDocuments';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { coverageShortText } from '../rent/rent-labels';
import { TermDate } from '../rent/RentParts';
import { LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { TechnicalDetails } from '../technical';
import { LeaseDriftTask } from './LeaseDriftTask';
import { LeaseEditor, type LeaseEditorProps } from './LeaseEditor';
import { tenantKeys } from './tenant-keys';
import { TenantDeposit } from './TenantDeposit';

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly realmName?: string | undefined;
  /** MRE's Tenant list with the session's token (`listMreTenants`), read in the browser only (§37.10 rule 2). */
  readonly readTenants: (signal: AbortSignal) => Promise<readonly MreTenant[]>;
  /** MRE's property list (`listMreProperties`): the current names of the lease's properties (§37.10 edge case 7). */
  readonly readProperties?: ((signal: AbortSignal) => Promise<readonly MreProperty[]>) | undefined;
  /** Reads a term's PDF from MRE in the browser (§37.12 rule 3); without it the history offers no „Dokumente (PDF)“. */
  readonly readRentDocument?: ReadTermDocument | undefined;
  /** A new `Idempotency-Key` for a lease change or a „Geprüft“ (§37.13); injectable for tests. */
  readonly newKey?: (() => string) | undefined;
}

/**
 * The area „Mieter“ (api-design.md §37.10 rules 2 to 4, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12): the
 * Tenants of MRE, read-only, at `…/mieter`, and one Tenant at `…/mieter/<mreTenantId>`, taken from the same list read
 * (decision 9: no `/:id` call). Names, contacts and addresses come from MRE in the browser and stay in the page's memory;
 * the DE reads are the rent history and the open task „Mietplan in MRE prüfen“, by the Tenant's MRE id. The one command
 * is „Vertrag ändern“ (§37.13 rule 8, VC-X-103), through the DE backend, with ids, dates and amounts only.
 */
export function TenantsArea(props: AreaProps & { readonly mreTenantId: string | undefined; readonly search: string }) {
  if (props.mreTenantId !== undefined) return <TenantDetailPage key={props.mreTenantId} {...props} mreTenantId={props.mreTenantId} />;
  return <TenantListPage {...props} stand={readTenantStand(props.search)} />;
}

function useTenants(props: AreaProps) {
  const { readTenants } = props;
  return useQuery({ queryKey: tenantKeys.list(props.realmId, props.epoch), queryFn: ({ signal }) => readTenants(signal), retry: false });
}

/** „Laufend · Beendet · Alle“: the filter is a link, kept in the URL (rule 2). */
function StandLinks({ realmId, stand }: { readonly realmId: string; readonly stand: TenantStand }) {
  return (
    <nav aria-label="Stand des Mietvertrags" className="flex flex-wrap gap-4">
      {TENANT_STANDS.map((s) =>
        s.value === stand ? (
          <span key={s.value} aria-current="page" className="font-semibold">
            {s.label}
          </span>
        ) : (
          <Link key={s.value} href={tenantListPath(realmId, tenantStandSearch(s.value))}>
            {s.label}
          </Link>
        ),
      )}
    </nav>
  );
}

/** The property column: the first property's name and „+n“ (§37.9 edge case 7), „–“ without one (§37.10 edge case 1). */
function PropertyText({ tenant }: { readonly tenant: MreTenant }) {
  const [first, ...more] = tenant.properties;
  if (first === undefined) return <>–</>;
  return <>{`${first.copyName === '' ? '–' : first.copyName}${more.length > 0 ? ` +${more.length}` : ''}`}</>;
}

/**
 * „Miete laut MRE“: MRE's `total` per term of the lease's frequency, labelled exactly so and never next to a DE figure
 * (decision 3): the list shows no DE figure at all.
 */
function MreRent({ tenant }: { readonly tenant: MreTenant }) {
  return (
    <>
      <MoneyText money={tenant.total} missing="–" /> <span className="text-muted">{frequencyText(tenant.frequency)}</span>
    </>
  );
}

/** One cell: a line with its column name in front below `sm` (as the loan list), a table cell from `sm`. */
export function Cell({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <td
      data-label={label}
      className="p-2 max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1 max-sm:before:shrink-0 max-sm:before:text-label max-sm:before:text-muted max-sm:before:content-[attr(data-label)]"
    >
      <div className="min-w-0 break-words max-sm:text-right">{children}</div>
    </td>
  );
}

/** The empty list of MRE's Tenants (ui-guide.md §7.5, VC-X-168): Tenants are kept in MRE, not here. */
export const NO_TENANT_TEXT = 'Noch kein Mieter. Mieter pflegen Sie in MRE.';

function TenantListPage(props: AreaProps & { readonly stand: TenantStand }) {
  const tenants = useTenants(props);
  // The search text lives in this component only: never in the URL, storage or a request (rule 2, decision 5).
  const [searchText, setSearchText] = useState('');
  const searchId = useId();
  let body: ReactNode;
  if (tenants.status === 'pending') body = <LoadingState label="Mieter werden aus MRE geladen …" />;
  else if (tenants.status === 'error') {
    // Edge case 8: no partial list.
    body = (
      <ReadProblem error={tenants.error} onRetry={() => void tenants.refetch()}>
        <p>Die Mieterliste kommt aus MRE; MRE ist gerade nicht lesbar. Es wird keine Teilliste gezeigt.</p>
      </ReadProblem>
    );
  } else {
    const shown = visibleTenants(tenants.data, props.stand, searchText);
    const shared = sharedNames(tenants.data);
    body =
      tenants.data.length === 0 ? (
        // ui-guide.md §7.5 (VC-X-168): a list from MRE names MRE; an empty result of the filter or the search stays as it was.
        <p className="text-muted">{NO_TENANT_TEXT}</p>
      ) : shown.length === 0 ? (
        <p className="text-muted">{searchText.trim() === '' ? 'Keine Mieter für diesen Filter.' : 'Kein Mieter mit diesem Namen für diesen Filter.'}</p>
      ) : (
        // Below `sm` each row is a card with the column name before each value (as the loan list): no side scroll at 390 px.
        <table className="w-full text-left max-sm:block">
          <thead className="border-b border-border text-label text-muted max-sm:sr-only">
            <tr>
              {['Name', 'Objekt', 'Mietbeginn', 'Mietende', 'Stand', 'Miete laut MRE'].map((label) => (
                <th key={label} scope="col" className="p-2">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {shown.map((t) => (
              <tr key={t.id} className="max-sm:block max-sm:py-2">
                <Cell label="Name">
                  <Link href={tenantPath(props.realmId, t.id)}>{t.name === '' ? 'Ohne Namen' : t.name}</Link>
                  {(t.name === '' || shared.has(t.name)) && (
                    <>
                      {' '}
                      <IdText id={t.id} />
                    </>
                  )}
                </Cell>
                <Cell label="Objekt">
                  <PropertyText tenant={t} />
                </Cell>
                <Cell label="Mietbeginn">
                  <DateText value={t.beginDate} missing="–" />
                </Cell>
                <Cell label="Mietende">
                  <DateText value={leaseEnd(t)} missing="–" />
                </Cell>
                <Cell label="Stand">{standText(t.status)}</Cell>
                <Cell label="Miete laut MRE">
                  <MreRent tenant={t} />
                </Cell>
              </tr>
            ))}
          </tbody>
        </table>
      );
  }
  return (
    <>
      <p className="text-muted">Aus MicroRealEstate, nur lesend. Ändern in MRE.</p>
      <StandLinks realmId={props.realmId} stand={props.stand} />
      <div className="flex flex-col gap-1">
        <label htmlFor={searchId}>Suche nach Name</label>
        <input
          id={searchId}
          type="search"
          className="max-w-md rounded border border-border px-2 py-1"
          value={searchText}
          autoComplete="off"
          onChange={(event) => setSearchText(event.target.value)}
        />
      </div>
      <section aria-label="Mieter" className="rounded-card border border-border bg-surface p-6">
        {body}
      </section>
    </>
  );
}

export function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * The lease (rule 3, decision 4): no `legalForm`, `siret`, `vatRatio`; the discount only when it is not zero. With
 * „Vertrag ändern“ (§37.13 rule 8); a terminated lease says that it cannot be withdrawn here, without a way to MRE for it.
 */
function LeaseCard({
  realmId,
  tenant,
  propertyNames,
  editor,
}: {
  readonly realmId: string;
  readonly tenant: MreTenant;
  readonly propertyNames: ReadonlyMap<string, string>;
  readonly editor: Omit<LeaseEditorProps, 'realmId' | 'mreTenantId' | 'propertyNames'>;
}) {
  return (
    <section aria-labelledby="mietvertrag" className="rounded-card border border-border bg-surface p-6">
      <h2 id="mietvertrag" className="mb-2 text-section font-semibold">
        Mietvertrag
      </h2>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[14rem_1fr]">
        <Field label="Referenz">{tenant.reference === '' ? '–' : tenant.reference}</Field>
        <Field label="Vertrag">{tenant.leaseName === '' ? '–' : tenant.leaseName}</Field>
        <Field label="Mietbeginn">
          <DateText value={tenant.beginDate} missing="–" />
        </Field>
        <Field label="Mietende">
          <DateText value={tenant.endDate} missing="–" />
        </Field>
        <Field label="Gekündigt zum">
          <DateText value={tenant.terminationDate} missing="–" />
          {tenant.terminationDate !== null && (
            <span className="block text-label text-muted">Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.</span>
          )}
        </Field>
        <Field label="Stand">{standText(tenant.status)}</Field>
        <Field label="Kaution laut MRE">
          <MoneyText money={tenant.guaranty} missing="–" />
          <TenantDeposit client={editor.client} realmId={realmId} epoch={editor.epoch} mreTenantId={tenant.id} mreNamesDeposit={tenant.guaranty !== null} />
        </Field>
        {tenant.discount !== null && (
          <Field label="Nachlass laut MRE">
            <MoneyText money={tenant.discount} />
          </Field>
        )}
        <Field label="Miete laut MRE">
          <MreRent tenant={tenant} />
        </Field>
      </dl>
      <h3 className="mt-4 font-semibold">Objekte des Vertrags</h3>
      {tenant.properties.length === 0 ? (
        <p className="text-muted">Kein Objekt im Vertrag.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {tenant.properties.map((p, n) => {
            // The current name from MRE's property list where known, else the lease's copy (edge case 7).
            const name = (p.id === null ? undefined : propertyNames.get(p.id)) ?? (p.copyName === '' ? '–' : p.copyName);
            return (
              <li key={`${p.id ?? 'ohne'}-${n}`} className="flex flex-col gap-1 py-2">
                {/* A property ↔ its Tenants (decision 10): the property's detail, by its MRE id only. */}
                <span className="font-semibold">{p.id === null ? name : <Link href={propertyPath(realmId, p.id)}>{name}</Link>}</span>
                <span>
                  {'Miete laut Vertrag: '}
                  <MoneyText money={p.rent} missing="–" />
                  {' · Einzug '}
                  <DateText value={p.entryDate} missing="–" />
                  {' · Auszug '}
                  <DateText value={p.exitDate} missing="–" />
                </span>
                {p.expenses.length > 0 && (
                  <ul className="text-label">
                    {p.expenses.map((e, k) => (
                      <li key={k}>
                        {`${e.title === '' ? 'Nebenkosten' : e.title}: `}
                        <MoneyText money={e.amount} missing="–" />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <LeaseEditor {...editor} realmId={realmId} mreTenantId={tenant.id} propertyNames={propertyNames} />
    </section>
  );
}

/** Contact data (decision 5): this card of the detail only. Plain text: no `mailto:` or `tel:` link puts it into a URL. */
function ContactCard({ tenant }: { readonly tenant: MreTenant }) {
  return (
    <section aria-labelledby="kontakt" className="rounded-card border border-border bg-surface p-6">
      <h2 id="kontakt" className="mb-2 text-section font-semibold">
        Kontakt
      </h2>
      {tenant.contacts.length === 0 && tenant.address.length === 0 ? (
        <p className="text-muted">Keine Kontaktdaten in MRE.</p>
      ) : (
        <>
          {tenant.contacts.length > 0 && (
            <ul className="flex flex-col gap-2">
              {tenant.contacts.map((c, n) => (
                <li key={n} data-field="kontakt">
                  {c.name !== '' && <span className="font-semibold">{c.name}</span>}
                  {c.email !== '' && <span className="block">{c.email}</span>}
                  {c.phones.map((p) => (
                    <span key={p} className="block">
                      {p}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {tenant.address.length > 0 && (
            <address className="mt-2 not-italic" data-field="anschrift">
              {tenant.address.map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </address>
          )}
        </>
      )}
    </section>
  );
}

type HistoryItem = TenantHistoryDto['items'][number];

/** „Stand laut MRE“ with „gezahlt x von y“; „–“ for a term MRE did not answer (as the month overview). */
function MreStateText({ mre }: { readonly mre: HistoryItem['mre'] }) {
  if (mre === null) return <>–</>;
  return (
    <>
      {mreStateText(mre.state)}
      {', gezahlt '}
      <MoneyText money={mre.payment} />
      {' von '}
      <MoneyText money={mre.totalAmount} />
    </>
  );
}

interface HistoryProps {
  readonly realmId: string;
  readonly mreTenantId: string;
  /** For the PDF's file name only (§37.12 rule 3): the name as the browser read it from MRE, `''` when unknown. */
  readonly tenantName: string;
  readonly readDocument: ReadTermDocument | undefined;
}

function HistoryRows({ realmId, mreTenantId, tenantName, readDocument, items }: HistoryProps & { readonly items: readonly HistoryItem[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {items.map((i) => (
        <li key={i.mreRentTerm} className="flex flex-col gap-1 py-2">
          <span className="font-semibold">
            <TermDate term={i.mreRentTerm} />
          </span>
          <span>
            {'Soll laut MRE: '}
            <MoneyText money={i.amountDue} missing="unbekannt" />
          </span>
          {/* DE's side, shown whatever MRE answered (BR-MRE-004, §37.10 edge case 8): what is matched, and how often. */}
          <span data-field="zugeordnet">
            {'Zugeordnet (Bankabgleich): '}
            <MoneyText money={i.matchedTotal} />
            {i.reconciliationCount > 0 && ` (${i.reconciliationCount} ${i.reconciliationCount === 1 ? 'Zuordnung' : 'Zuordnungen'})`}
          </span>
          {/* Two values of their own under their own labels, never merged (§37.10 "Amounts stay apart"). */}
          <span data-field="deckung">{`Deckung (Bankabgleich): ${coverageShortText(i.coverage)}`}</span>
          <span data-field="mre-stand">
            {'Stand laut MRE: '}
            <MreStateText mre={i.mre} />
          </span>
          {i.inMre === false && <span className="text-label text-muted">In MRE nicht (mehr) im Vertrag; nur die Zuordnung in DE</span>}
          <span>
            {/* MRE's history read has no notices (§37.12 rule 2): the opened term shows them. */}
            <Link href={rentTermPath(realmId, { mreTenantId, mreRentTerm: i.mreRentTerm })}>Termin öffnen</Link>
          </span>
          {i.inMre === true && <TermDocuments read={readDocument} mreTenantId={mreTenantId} term={i.mreRentTerm} tenantName={tenantName} />}
        </li>
      ))}
    </ul>
  );
}

/** The rent history (rule 4, decision 7): by year, newest first; older years and the future terms folded. */
function HistoryCard(props: HistoryProps & { readonly client: DeClient; readonly epoch: number }) {
  const history = useQuery({
    queryKey: tenantKeys.history(props.realmId, props.epoch, props.mreTenantId),
    queryFn: ({ signal }) => getTenantHistory(props.client, props.mreTenantId, signal),
  });
  const [showFuture, setShowFuture] = useState(false);
  let body: ReactNode;
  if (history.status === 'pending') body = <LoadingState label="Mietgeschichte wird geladen (DE und MRE) …" />;
  else if (history.status === 'error') body = <ReadProblem error={history.error} onRetry={() => void history.refetch()} />;
  else {
    const { years, future } = groupHistory(history.data.items, currentMonth(new Date()));
    body = (
      <>
        {history.data.mreStatus === 'UNAVAILABLE' && (
          <Notice tone="warning">MRE ist gerade nicht erreichbar: Gezeigt werden nur die Zuordnungen von DE, ohne Soll und ohne Stand laut MRE.</Notice>
        )}
        {history.data.mreStatus === 'NOT_RETURNED' && (
          <Notice tone="warning">MRE liefert für diesen Mieter keine Termine: Gezeigt werden nur die Zuordnungen von DE.</Notice>
        )}
        {years.length === 0 && future.length === 0 && <p className="text-muted">Keine Termine.</p>}
        {years.map((y) => (
          <details key={y.year} open={y.open} className="py-1">
            <summary className="min-h-touch cursor-pointer py-2 font-semibold">{y.year}</summary>
            <HistoryRows {...props} items={y.items} />
          </details>
        ))}
        {future.length > 0 && (
          <div className="mt-2">
            <button type="button" className={secondaryButtonClass} aria-expanded={showFuture} onClick={() => setShowFuture((shown) => !shown)}>
              {showFuture ? 'Künftige Termine ausblenden' : `Auch künftige Termine zeigen (${future.length})`}
            </button>
            {showFuture && <HistoryRows {...props} items={future} />}
          </div>
        )}
      </>
    );
  }
  return (
    <section aria-labelledby="mietgeschichte" className="rounded-card border border-border bg-surface p-6">
      <h2 id="mietgeschichte" className="mb-2 text-section font-semibold">
        Mietgeschichte
      </h2>
      {body}
    </section>
  );
}

function TenantDetailPage(props: AreaProps & { readonly mreTenantId: string }) {
  const tenants = useTenants(props);
  const { readProperties } = props;
  const found = tenants.data?.some((t) => t.id === props.mreTenantId) === true;
  // The current property names, only for a Tenant that is shown: „nicht gefunden“ reads nothing more (decision 9).
  const properties = useQuery({
    queryKey: tenantKeys.properties(props.realmId, props.epoch),
    queryFn: ({ signal }) => (readProperties === undefined ? Promise.reject(new Error('no property read')) : readProperties(signal)),
    enabled: readProperties !== undefined && found,
    retry: false,
  });
  const propertyNames = new Map((properties.data ?? []).filter((p) => p.name !== '').map((p) => [p.id, p.name]));
  const listHref = tenantListPath(props.realmId);
  const mreHref = mreTenantPagePath(props.realmName, props.mreTenantId);
  const newKey = props.newKey === undefined ? {} : { newKey: props.newKey };
  const driftProps = { client: props.client, realmId: props.realmId, epoch: props.epoch, mreTenantId: props.mreTenantId, mreHref, ...newKey };
  // The title never carries the name: it would reach the browser's history (rule 8).
  const title = <PageTitle title="Mieter im Detail" />;
  if (tenants.status === 'pending') {
    return (
      <>
        {title}
        <LoadingState label="Mieter wird aus MRE geladen …" />
      </>
    );
  }
  if (tenants.status === 'error') {
    // Edge case 8: without MRE the lease is not shown; the history still shows DE's side.
    return (
      <>
        {title}
        <ReadProblem error={tenants.error} onRetry={() => void tenants.refetch()}>
          <p>Vertrag und Kontakt kommen aus MRE; MRE ist gerade nicht lesbar.</p>
        </ReadProblem>
        <LeaseDriftTask {...driftProps} />
        <HistoryCard
          realmId={props.realmId}
          mreTenantId={props.mreTenantId}
          tenantName=""
          readDocument={props.readRentDocument}
          client={props.client}
          epoch={props.epoch}
        />
      </>
    );
  }
  const tenant = tenants.data.find((t) => t.id === props.mreTenantId);
  if (tenant === undefined) {
    // Decision 9: „nicht gefunden“ with the link to the list; no second attempt, no `/:id` call, no history read.
    return (
      <>
        {title}
        <Notice tone="warning">Dieser Mieter wurde in MRE nicht gefunden.</Notice>
        <p>
          <Link href={listHref}>Zur Mieterliste</Link>
        </p>
      </>
    );
  }
  const shared = sharedNames(tenants.data).has(tenant.name);
  return (
    <>
      {title}
      <section aria-labelledby="mieter-name" className="flex flex-col gap-2">
        <h2 id="mieter-name" className="text-section font-semibold">
          {tenant.name === '' ? 'Ohne Namen' : tenant.name}
          {(tenant.name === '' || shared) && (
            <>
              {' '}
              <IdText id={tenant.id} />
            </>
          )}
        </h2>
        <p className="flex flex-wrap gap-4">
          <Link href={listHref}>Zur Mieterliste</Link>
          <Link href={mreHref} title="Öffnet in einem neuen Tab" newTab>
            In MRE öffnen
          </Link>
        </p>
      </section>
      <LeaseDriftTask {...driftProps} />
      <LeaseCard
        realmId={props.realmId}
        tenant={tenant}
        propertyNames={propertyNames}
        editor={{ client: props.client, epoch: props.epoch, mreHref, ...newKey }}
      />
      <ContactCard tenant={tenant} />
      <HistoryCard
        realmId={props.realmId}
        mreTenantId={tenant.id}
        tenantName={tenant.name}
        readDocument={props.readRentDocument}
        client={props.client}
        epoch={props.epoch}
      />
      {/* Ids only; never a name, a contact or an address (rule 8). */}
      <TechnicalDetails entries={[['Mieter in MRE', tenant.id]]} spacing="" />
    </>
  );
}
