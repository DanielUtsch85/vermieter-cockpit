import { useQuery } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import type { DeClient } from '../../api/client';
import { downloadPropertyExport } from '../../api/exports';
import type { MreRealmProperty } from '../../api/properties';
import { listPropertyReferences } from '../../api/transactions';
import { realmKey } from '../../query';
import {
  isNoWegProperty,
  mrePropertyPagePath,
  needsPropertyType,
  occupancyText,
  propertyTypeText,
  surfaceText,
  visibleProperties,
} from '../../rent/properties';
import { propertyListPath, propertyPath, setupPath, tenantPath } from '../../routing';
import { DateText, MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { SETUP_LABELS } from '../setup/setup-links';
import { LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { TechnicalDetails } from '../technical';
import { Cell, Field } from '../tenants/TenantsArea';
import { transactionKeys } from '../transactions/TransactionsArea';
import { PropertyEditor } from './PropertyEditor';
import { PropertyExport } from './PropertyExport';

/** Query keys of „Objekte“; MRE's list lives in the page's memory only (§37.10 rule 8), never in storage. */
export const propertyKeys = {
  list: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'mre-property-list'),
};

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly realmName?: string | undefined;
  /** MRE's property list with the session's token (`listMreRealmProperties`), read in the browser only (§37.10 rule 5). */
  readonly readProperties: (signal: AbortSignal) => Promise<readonly MreRealmProperty[]>;
  /** The URL's search part: `art=offen` filters the list to the properties without a known type (§37.11 rule 8). */
  readonly search?: string;
}

/** `…/objekte?art=offen` (§37.11 rule 8): the open task „Art der Immobilie wählen“ links the list filtered by it. */
export const OPEN_TYPE_SEARCH = '?art=offen';

/** Whether the list shows only the properties whose type is empty or unknown; any other `art` is ignored. */
export function openTypeOnly(search: string | undefined): boolean {
  return new URLSearchParams(search ?? '').get('art') === 'offen';
}

/**
 * The area „Objekte“ (api-design.md §37.10 rules 5 and 6, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12,
 * decisions 8 and 9): the properties of MRE at `…/objekte`, and one property at `…/objekte/<mrePropertyId>`, taken from the same list read (no
 * `/:id` call). The DE reads are the Realm's property references, for „im Cockpit verknüpft“, as Einrichtung → Objekte
 * reads them, and, for „Bearbeiten“, the editable fields of one property (§37.11 rule 6, VC-X-98: the change goes
 * through the DE backend, never from the browser to MRE). Linking stays in Einrichtung → Objekte. `phone` and
 * `digicode` are never read (decision 8). `…/objekte?art=offen` lists the properties without a known type (rule 8).
 */
export function PropertiesArea(props: AreaProps & { readonly mrePropertyId: string | undefined }) {
  if (props.mrePropertyId !== undefined) return <PropertyDetailPage key={props.mrePropertyId} {...props} mrePropertyId={props.mrePropertyId} />;
  return <PropertyListPage {...props} />;
}

function useProperties(props: AreaProps) {
  const { readProperties } = props;
  return useQuery({ queryKey: propertyKeys.list(props.realmId, props.epoch), queryFn: ({ signal }) => readProperties(signal), retry: false });
}

/** DE's property references, as Einrichtung → Objekte reads them: the MRE ids linked in the cockpit. */
function useLinked(props: AreaProps, enabled: boolean) {
  return useQuery({
    queryKey: transactionKeys.properties(props.realmId, props.epoch),
    queryFn: ({ signal }) => listPropertyReferences(props.client, signal),
    enabled,
  });
}

/**
 * What DE's references tell: the linked MRE ids, and whether that is all of them. The read is one page (the picker's
 * size, as Einrichtung → Objekte reads it); with more references than the page holds (`total > items.length`) an id
 * not on the page is not known to be unlinked (ui-guide §3.3: the page says when it shows less than all).
 */
interface Linked {
  readonly ids: ReadonlySet<string>;
  /** The PropertyReference of each linked MRE id (for the JSON export, §58S). */
  readonly references: ReadonlyMap<string, string>;
  readonly complete: boolean;
}

function linkedOf(
  data: { readonly items: readonly { readonly mrePropertyId: string; readonly propertyReferenceId: string }[]; readonly total: number } | undefined,
): Linked | undefined {
  if (data === undefined) return undefined;
  return {
    ids: new Set(data.items.map((r) => r.mrePropertyId)),
    references: new Map(data.items.map((r) => [r.mrePropertyId, r.propertyReferenceId])),
    complete: data.total <= data.items.length,
  };
}

/** „Nicht verknüpft“ only when DE's references are read in full; otherwise not known. */
const notLinked = (linked: Linked | undefined, mrePropertyId: string) => linked !== undefined && linked.complete && !linked.ids.has(mrePropertyId);

/**
 * „im Cockpit verknüpft“: „ja“ or „nein“; „…“ while DE's references are read; „unbekannt“ while they cannot be read,
 * and for an id not on a partial page.
 */
function linkedText(linked: Linked | undefined, pending: boolean, mrePropertyId: string): string {
  if (pending) return '…';
  if (linked === undefined) return 'unbekannt';
  if (linked.ids.has(mrePropertyId)) return 'ja';
  return linked.complete ? 'nein' : 'unbekannt';
}

/** The hint when DE has more references than one read holds (ui-guide §3.3). */
function PartialHint({ linked }: { readonly linked: Linked | undefined }) {
  if (linked === undefined || linked.complete) return null;
  return (
    <p className="text-label text-muted">
      Im Cockpit sind mehr Objekte verknüpft, als eine Abfrage liefert; bei „unbekannt“ steht die Verknüpfung unter Einrichtung → Objekte.
    </p>
  );
}

const nameText = (p: MreRealmProperty) => (p.name === '' ? 'Ohne Namen' : p.name);

/** The empty list of MRE's properties (ui-guide.md §7.5, VC-X-168): properties are kept in MRE, not here. */
export const NO_PROPERTY_TEXT = 'Noch kein Objekt. Objekte pflegen Sie in MRE.';

function PropertyListPage(props: AreaProps) {
  const properties = useProperties(props);
  const references = useLinked(props, true);
  // The search text lives in this component only: never in the URL, storage or a request (rule 5).
  const [searchText, setSearchText] = useState('');
  const searchId = useId();
  const linked = linkedOf(references.data);
  const openOnly = openTypeOnly(props.search);
  let body: ReactNode;
  // The rows come from MRE and wait for nothing else; „Im Cockpit verknüpft“ shows „…“ until DE answers.
  if (properties.status === 'pending') body = <LoadingState label="Objekte werden aus MRE geladen …" />;
  else if (properties.status === 'error') {
    // Edge case 8: no partial list.
    body = (
      <ReadProblem error={properties.error} onRetry={() => void properties.refetch()}>
        <p>Die Objektliste kommt aus MRE; MRE ist gerade nicht lesbar. Es wird keine Teilliste gezeigt.</p>
      </ReadProblem>
    );
  } else {
    const shown = visibleProperties(openOnly ? properties.data.filter((p) => needsPropertyType(p.type)) : properties.data, searchText);
    body =
      properties.data.length === 0 ? (
        // ui-guide.md §7.5 (VC-X-168): a list from MRE names MRE; an empty result of the search or of „offen“ stays as it was.
        <p className="text-muted">{NO_PROPERTY_TEXT}</p>
      ) : shown.length === 0 ? (
        <p className="text-muted">{searchText.trim() !== '' ? 'Kein Objekt mit diesem Namen oder dieser Adresse.' : 'Jedes Objekt hat eine Art.'}</p>
      ) : (
        // Below `sm` each row is a card with the column name before each value (as the loan list): no side scroll at 390 px.
        <table className="w-full text-left max-sm:block">
          <thead className="border-b border-border text-label text-muted max-sm:sr-only">
            <tr>
              {['Name', 'Art', 'Fläche', 'Miete laut MRE', 'Adresse', 'Belegung', 'Im Cockpit verknüpft'].map((label) => (
                <th key={label} scope="col" className="p-2">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {shown.map((p) => (
              <tr key={p.id} className="max-sm:block max-sm:py-2">
                <Cell label="Name">
                  <Link href={propertyPath(props.realmId, p.id)}>{nameText(p)}</Link>
                  {p.name === '' && (
                    <>
                      {' '}
                      <IdText id={p.id} />
                    </>
                  )}
                </Cell>
                <Cell label="Art">{propertyTypeText(p.type)}</Cell>
                <Cell label="Fläche">{surfaceText(p.surface)}</Cell>
                <Cell label="Miete laut MRE">
                  <MoneyText money={p.price} missing="–" />
                </Cell>
                <Cell label="Adresse">{p.address.length === 0 ? '–' : p.address.join(', ')}</Cell>
                <Cell label="Belegung">{occupancyText(p)}</Cell>
                <Cell label="Im Cockpit verknüpft">{linkedText(linked, references.status === 'pending', p.id)}</Cell>
              </tr>
            ))}
          </tbody>
        </table>
      );
  }
  return (
    <>
      <p className="text-muted">Aus MicroRealEstate. Bearbeiten im Objekt; verknüpfen unter Einrichtung → Objekte.</p>
      {openOnly && (
        <p>
          {'Gezeigt werden nur Objekte ohne bekannte Art („Art der Immobilie wählen“). '}
          <Link href={propertyListPath(props.realmId)}>Alle Objekte</Link>
        </p>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={searchId}>Suche nach Name oder Adresse</label>
        <input
          id={searchId}
          type="search"
          className="max-w-md rounded border border-border px-2 py-1"
          value={searchText}
          autoComplete="off"
          onChange={(event) => setSearchText(event.target.value)}
        />
      </div>
      {references.status === 'error' && (
        <ReadProblem error={references.error} onRetry={() => void references.refetch()}>
          <p>Ob ein Objekt im Cockpit verknüpft ist, kann gerade nicht gelesen werden.</p>
        </ReadProblem>
      )}
      <PartialHint linked={linked} />
      <section aria-label="Objekte" className="rounded-card border border-border bg-surface p-6">
        {body}
      </section>
    </>
  );
}

/** The occupancy history (rule 6): names and dates, each linking to the tenant detail; „frei“ keeps it (edge case 2). */
function OccupancyCard({ realmId, property }: { readonly realmId: string; readonly property: MreRealmProperty }) {
  return (
    <section aria-labelledby="belegung" className="rounded-card border border-border bg-surface p-6">
      <h2 id="belegung" className="mb-2 text-section font-semibold">
        Belegung
      </h2>
      {property.occupancyHistory.length === 0 ? (
        <p className="text-muted">In MRE war dieses Objekt noch nicht vermietet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {property.occupancyHistory.map((o, n) => (
            <li key={`${o.mreTenantId ?? 'ohne'}-${n}`} className="flex flex-col gap-1 py-2">
              <span className="font-semibold">
                {o.mreTenantId === null ? (
                  o.name === '' ? (
                    'Ohne Namen'
                  ) : (
                    o.name
                  )
                ) : (
                  <Link href={tenantPath(realmId, o.mreTenantId)}>{o.name === '' ? 'Ohne Namen' : o.name}</Link>
                )}
              </span>
              <span>
                {'Von '}
                <DateText value={o.beginDate} missing="–" />
                {' bis '}
                <DateText value={o.endDate} missing="–" />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PropertyDetailPage(props: AreaProps & { readonly mrePropertyId: string }) {
  const properties = useProperties(props);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const found = properties.data?.some((p) => p.id === props.mrePropertyId) === true;
  // DE's references only for a property that is shown: „nicht gefunden“ reads nothing more (decision 9).
  const references = useLinked(props, found);
  const listHref = propertyListPath(props.realmId);
  // The title never carries the name: it would reach the browser's history (rule 8).
  const title = <PageTitle title="Objekt im Detail" />;
  if (properties.status === 'pending') {
    return (
      <>
        {title}
        <LoadingState label="Objekt wird aus MRE geladen …" />
      </>
    );
  }
  if (properties.status === 'error') {
    return (
      <>
        {title}
        <ReadProblem error={properties.error} onRetry={() => void properties.refetch()}>
          <p>Das Objekt kommt aus MRE; MRE ist gerade nicht lesbar.</p>
        </ReadProblem>
      </>
    );
  }
  const property = properties.data.find((p) => p.id === props.mrePropertyId);
  if (property === undefined) {
    // Decision 9: „nicht gefunden“ with the link to the list; no second attempt, no `/:id` call.
    return (
      <>
        {title}
        <Notice tone="warning">Dieses Objekt wurde in MRE nicht gefunden.</Notice>
        <p>
          <Link href={listHref}>Zur Objektliste</Link>
        </p>
      </>
    );
  }
  const linked = linkedOf(references.data);
  // The JSON export (§58S) needs DE's PropertyReference; an MRE property not linked in the cockpit has none.
  const referenceId = linked?.references.get(property.id);
  return (
    <>
      {title}
      <section aria-labelledby="objekt-name" className="flex flex-col gap-2">
        <h2 id="objekt-name" className="text-section font-semibold">
          {nameText(property)}
          {property.name === '' && (
            <>
              {' '}
              <IdText id={property.id} />
            </>
          )}
        </h2>
        <p className="flex flex-wrap gap-4">
          <Link href={listHref}>Zur Objektliste</Link>
          <Link href={mrePropertyPagePath(props.realmName, property.id)} title="Öffnet in einem neuen Tab" newTab>
            In MRE öffnen
          </Link>
        </p>
      </section>
      <section aria-labelledby="objekt-daten" className="rounded-card border border-border bg-surface p-6">
        <h2 id="objekt-daten" className="mb-2 text-section font-semibold">
          Objekt laut MRE
        </h2>
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[14rem_1fr]">
          <Field label="Art">
            {propertyTypeText(property.type)}
            {/* VC-X-91 (§37.11 rule 7): one sentence, no warning colour; nothing hidden or blocked. */}
            {isNoWegProperty(property.type) && <span className="ml-2 text-muted">Kein WEG-Objekt</span>}
          </Field>
          <Field label="Fläche">{surfaceText(property.surface)}</Field>
          <Field label="Miete laut MRE">
            <MoneyText money={property.price} missing="–" />
          </Field>
          <Field label="Adresse">
            {property.address.length === 0
              ? '–'
              : property.address.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
          </Field>
          <Field label="Beschreibung">{property.description === '' ? '–' : <span className="whitespace-pre-line">{property.description}</span>}</Field>
          <Field label="Belegung">{occupancyText(property)}</Field>
          <Field label="Im Cockpit verknüpft">{linkedText(linked, references.status === 'pending', property.id)}</Field>
        </dl>
        {references.status === 'error' && (
          <ReadProblem error={references.error} onRetry={() => void references.refetch()}>
            <p>Ob dieses Objekt im Cockpit verknüpft ist, kann gerade nicht gelesen werden.</p>
          </ReadProblem>
        )}
        <PartialHint linked={linked} />
        {saved && !editing && (
          <div className="mt-2">
            <Notice tone="success">Gespeichert in MRE.</Notice>
          </div>
        )}
        {!editing && (
          <p className="mt-2">
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                setSaved(false);
                setEditing(true);
              }}
            >
              Bearbeiten
            </button>
          </p>
        )}
        {referenceId !== undefined && (
          <PropertyExport
            realmId={props.realmId}
            epoch={props.epoch}
            propertyReferenceId={referenceId}
            download={() => downloadPropertyExport(props.client, referenceId)}
          />
        )}
        {notLinked(linked, property.id) && (
          <p className="mt-2">
            {
              'Nicht verknüpft: Ohne Verknüpfung steht das Objekt in der Aufteilung einer Buchung nicht zur Wahl, und seine Daten lassen sich nicht exportieren. '
            }
            <Link href={setupPath(props.realmId, 'objekte')}>{`Einrichtung → ${SETUP_LABELS.objekte}`}</Link>
          </p>
        )}
      </section>
      {editing && (
        <section aria-labelledby="objekt-bearbeiten" className="rounded-card border border-border bg-surface p-6">
          <h2 id="objekt-bearbeiten" className="mb-2 text-section font-semibold">
            Objekt bearbeiten
          </h2>
          <PropertyEditor
            client={props.client}
            realmId={props.realmId}
            epoch={props.epoch}
            mrePropertyId={property.id}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              setSaved(true);
            }}
          />
        </section>
      )}
      <OccupancyCard realmId={props.realmId} property={property} />
      {/* Ids only; never a name or an address (rule 8). */}
      <TechnicalDetails entries={[['Objekt in MRE', property.id]]} spacing="" />
    </>
  );
}
