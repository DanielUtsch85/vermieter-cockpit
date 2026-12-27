import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { newIdempotencyKey, type DeClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import { listParties } from '../../api/loans';
import { getAnschaffungsnaheCheck, getTaxYear } from '../../api/tax-years';
import { listPropertyReferences } from '../../api/transactions';
import { berlinToday } from '../../financing/figure-params';
import { navigate } from '../../navigation';
import { realmKey } from '../../query';
import { AREAS, areaPath, OWNER_PARAM, taxCheckPath, taxYearPath } from '../../routing';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { LoadingState, ReadProblem, buttonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { transactionKeys } from '../transactions/TransactionsArea';
import { AnschaffungsnaheCheckPage } from './AnschaffungsnaheCheck';
import type { TaxCommands } from './tax-commands';
import { TaxYearPage, type ViewNames } from './TaxYearView';

/**
 * „Steuern“, code PRs 1 and 2 (taxation.md amendment of 2026-12-25, VC-X-131; ui-guide.md §6.13): the choice of a property and
 * a year at `…/steuern`, and the tax-year view at `…/steuern/<propertyReferenceId>/<year>` (property level) or with
 * `?eigentuemer=<partyId>` (owner level), one `GET …/tax-years/{year}` per view (rule 2). Code PR 2: classifying an item
 * and acknowledging a change (rules 7 and 8, `ClassifyItem.tsx`, `Acknowledgements.tsx`). Code PR 3: the 15 % check of
 * an Acquisition at `…/steuern/erwerbe/<acquisitionId>`, one `GET …/anschaffungsnahe-herstellungskosten` (rule 9,
 * `AnschaffungsnaheCheck.tsx`), reached from the view's `acquisitions`, and the menu entry (rule 1). Never the AfA.
 */

export const taxKeys = {
  view: (realmId: string, epoch: number, propertyId: string, year: number, ownerPartyId: string | null) =>
    realmKey(realmId, epoch, 'steuern', 'view', propertyId, year, ownerPartyId ?? ''),
  check: (realmId: string, epoch: number, acquisitionId: string) => realmKey(realmId, epoch, 'steuern', 'check', acquisitionId),
};

const area = AREAS.find((candidate) => candidate.id === 'steuern');
/** A DE resource id; a malformed `eigentuemer` is not found without a request (rule 1). */
const RESOURCE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** A test's own clock (the default year); the browser's otherwise. */
  readonly now?: () => Date;
  /** A test's own `Idempotency-Key`s; one per intent otherwise (rules 7 and 8). */
  readonly newKey?: () => string;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function useNames(props: AreaProps) {
  const parties = useQuery({ queryKey: transactionKeys.parties(props.realmId, props.epoch), queryFn: ({ signal }) => listParties(props.client, signal) });
  const references = useQuery({
    queryKey: transactionKeys.properties(props.realmId, props.epoch),
    queryFn: ({ signal }) => listPropertyReferences(props.client, signal),
  });
  const party = (partyId: string): string | undefined => parties.data?.items.find((p) => same(p.partyId, partyId))?.displayName ?? undefined;
  const property = (propertyId: string): string => {
    const name = references.data?.items.find((r) => same(r.propertyReferenceId, propertyId))?.displayName;
    return name === undefined || name === null || name === '' ? `Objekt ${propertyId.slice(0, 8)}` : name;
  };
  return { references, party, property, parties: parties.data?.items ?? [] };
}

const textOf = (value: FormDataEntryValue | null): string => (typeof value === 'string' ? value : '');

/** The year as rule 1 takes it: a whole number from 2000 to 2100, else undefined. */
function readYear(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d{4}$/.test(trimmed)) return undefined;
  const year = Number(trimmed);
  return year < MIN_YEAR || year > MAX_YEAR ? undefined : year;
}

export function TaxesArea(
  props: AreaProps & {
    readonly propertyReferenceId: string | undefined;
    readonly year: number | undefined;
    readonly search: string;
    /** Code PR 3: the Acquisition of the 15 % check (`…/steuern/erwerbe/<acquisitionId>`). */
    readonly acquisitionId?: string | undefined;
  },
) {
  const names = useNames(props);
  if (props.acquisitionId !== undefined) return <CheckPart key={props.acquisitionId} {...props} acquisitionId={props.acquisitionId} names={names} />;
  if (props.propertyReferenceId === undefined || props.year === undefined) return <ChoicePage {...props} names={names} />;
  const owner = new URLSearchParams(props.search).get(OWNER_PARAM);
  if (owner !== null && !RESOURCE_ID.test(owner)) return <NotFound realmId={props.realmId} />;
  return (
    <ViewPart
      key={`${props.propertyReferenceId}-${props.year}-${owner ?? ''}`}
      {...props}
      propertyReferenceId={props.propertyReferenceId}
      year={props.year}
      ownerPartyId={owner === null ? null : owner.toLowerCase()}
      names={names}
    />
  );
}

function NotFound({ realmId }: { readonly realmId: string }) {
  return (
    <div role="alert" className="flex flex-col gap-2">
      <p className="font-semibold">Seite nicht gefunden</p>
      {area !== undefined && <Link href={areaPath(realmId, area)}>Zur Auswahl von Objekt und Jahr</Link>}
    </div>
  );
}

/** `/steuern`: a property of the Realm and a year, by default the previous calendar year in Berlin (decided question 11). */
function ChoicePage(props: AreaProps & { readonly names: ReturnType<typeof useNames> }) {
  const defaultYear = String(Number(berlinToday((props.now ?? (() => new Date()))()).slice(0, 4)) - 1);
  const [error, setError] = useState<string | undefined>(undefined);
  const references = props.names.references;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const property = textOf(form.get('objekt'));
    const year = readYear(textOf(form.get('jahr')));
    if (property === '') return setError('Bitte ein Objekt wählen.');
    if (year === undefined) return setError(`Bitte ein Jahr von ${MIN_YEAR} bis ${MAX_YEAR} angeben.`);
    setError(undefined);
    navigate(taxYearPath(props.realmId, property, year));
  };
  if (references.status === 'pending') return <LoadingState label="Objekte werden geladen …" />;
  if (references.status === 'error') return <ReadProblem error={references.error} onRetry={() => void references.refetch()} />;
  const items = references.data.items;
  return (
    <section aria-labelledby="auswahl" className="flex flex-col gap-4">
      <h2 id="auswahl" className="text-section font-semibold">
        Objekt und Jahr wählen
      </h2>
      {items.length === 0 ? (
        <p className="text-muted">Keine Objekte verknüpft.</p>
      ) : (
        <form onSubmit={submit} noValidate className="flex max-w-md flex-col gap-3">
          <label htmlFor="steuern-objekt" className="font-semibold">
            Objekt
          </label>
          <select id="steuern-objekt" name="objekt" defaultValue="" className={inputClass}>
            <option value="">Bitte wählen</option>
            {items.map((r) => (
              <option key={r.propertyReferenceId} value={r.propertyReferenceId}>
                {props.names.property(r.propertyReferenceId)}
              </option>
            ))}
          </select>
          <label htmlFor="steuern-jahr" className="font-semibold">
            Jahr
          </label>
          <input id="steuern-jahr" name="jahr" inputMode="numeric" defaultValue={defaultYear} className={inputClass} />
          {error !== undefined && (
            <p role="alert" className="text-danger-text">
              {error}
            </p>
          )}
          <div>
            <button type="submit" className={buttonClass}>
              Steuerjahr anzeigen
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

/** „Vorjahr“, „Folgejahr“ and a field for 2000–2100 (decided question 11); the level stays. */
function YearChoice(props: { readonly realmId: string; readonly propertyReferenceId: string; readonly year: number; readonly ownerPartyId: string | null }) {
  const [error, setError] = useState<string | undefined>(undefined);
  const href = (year: number) => taxYearPath(props.realmId, props.propertyReferenceId, year, props.ownerPartyId ?? undefined);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const year = readYear(textOf(new FormData(event.currentTarget).get('jahr')));
    if (year === undefined) return setError(`Bitte ein Jahr von ${MIN_YEAR} bis ${MAX_YEAR} angeben.`);
    setError(undefined);
    navigate(href(year));
  };
  return (
    <nav aria-label="Jahr" className="flex flex-wrap items-end gap-4">
      {props.year > MIN_YEAR && <Link href={href(props.year - 1)}>Vorjahr</Link>}
      {props.year < MAX_YEAR && <Link href={href(props.year + 1)}>Folgejahr</Link>}
      <form onSubmit={submit} noValidate className="flex items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-label">Jahr</span>
          <input name="jahr" inputMode="numeric" defaultValue={String(props.year)} className={`${inputClass} w-24`} />
        </label>
        <button type="submit" className={buttonClass}>
          Anzeigen
        </button>
      </form>
      {error !== undefined && (
        <p role="alert" className="text-danger-text">
          {error}
        </p>
      )}
    </nav>
  );
}

const detailOf = (error: ApiError, key: string): unknown => error.details?.[key];

/** The edge cases of the view's refusals (`404`, `404` with `ownerPartyId`, `422`, `409`); any other as every area. */
function ViewProblem(props: {
  readonly error: unknown;
  readonly year: number;
  readonly ownerName: string | undefined;
  readonly ownerPartyId: string | null;
  readonly propertyHref: string;
  readonly onRetry: () => void;
}) {
  const { error } = props;
  const alert = (text: string, link?: boolean) => (
    <div role="alert" className="flex flex-col gap-2 rounded-card border border-danger-text bg-danger-bg p-4 text-danger-text">
      <p>{text}</p>
      {link === true && <Link href={props.propertyHref}>Zur Sicht des Objekts</Link>}
    </div>
  );
  if (error instanceof ApiError && error.status === 404) {
    return detailOf(error, 'ownerPartyId') === undefined ? alert('Objekt nicht gefunden.') : alert('Diese Person ist nicht bekannt.', true);
  }
  if (error instanceof ApiError && error.status === 422 && error.code === 'NOT_AN_OWNER_IN_YEAR') {
    const name = props.ownerName ?? `Person ${props.ownerPartyId ?? ''}`;
    return alert(`${name} ist ${props.year} nicht Eigentümer dieses Objekts.`, true);
  }
  if (error instanceof ApiError && error.status === 409 && detailOf(error, 'reason') === 'TAX_YEAR_TOO_LARGE') {
    const limit = detailOf(error, 'limit');
    const count = detailOf(error, 'itemCount');
    return alert(`Dieses Jahr hat mehr als ${String(limit)} Posten (${String(count)}); die Gesamtsicht ist nicht verfügbar.`);
  }
  return <ReadProblem error={error} onRetry={props.onRetry} />;
}

function ViewPart(
  props: AreaProps & {
    readonly propertyReferenceId: string;
    readonly year: number;
    readonly ownerPartyId: string | null;
    readonly names: ReturnType<typeof useNames>;
  },
) {
  const { client, realmId, epoch, propertyReferenceId, year, ownerPartyId } = props;
  const view = useQuery({
    queryKey: taxKeys.view(realmId, epoch, propertyReferenceId, year, ownerPartyId),
    queryFn: ({ signal }) => getTaxYear(client, propertyReferenceId, year, ownerPartyId, signal),
  });
  const names: ViewNames = { property: props.names.property(propertyReferenceId), party: props.names.party };
  const queryClient = useQueryClient();
  // Rules 7 and 8: after every answer the area's reads are read again; the cockpit never patches what it shows.
  const commands: TaxCommands = {
    client,
    realmId,
    epoch,
    propertyReferenceId,
    year,
    parties: props.names.parties,
    newKey: props.newKey ?? newIdempotencyKey,
    settle: () => void queryClient.invalidateQueries({ queryKey: realmKey(realmId, epoch, 'steuern') }),
  };
  const propertyHref = taxYearPath(realmId, propertyReferenceId, year);
  return (
    <>
      <PageTitle title={`Steuerjahr ${year}`} />
      <div className="flex flex-col gap-4">
        <YearChoice realmId={realmId} propertyReferenceId={propertyReferenceId} year={year} ownerPartyId={ownerPartyId} />
        {ownerPartyId !== null && <Link href={propertyHref}>Zur Sicht des Objekts</Link>}
        {view.status === 'pending' && <LoadingState label="Steuerjahr wird geladen …" />}
        {view.status === 'error' && (
          <ViewProblem
            error={view.error}
            year={year}
            ownerName={ownerPartyId === null ? undefined : props.names.party(ownerPartyId)}
            ownerPartyId={ownerPartyId}
            propertyHref={propertyHref}
            onRetry={() => void view.refetch()}
          />
        )}
        {view.status === 'success' && (
          <TaxYearPage
            view={view.data}
            names={names}
            realmId={realmId}
            commands={commands}
            hrefs={{
              owner: (partyId) => taxYearPath(realmId, propertyReferenceId, year, partyId),
              check: (acquisitionId) => taxCheckPath(realmId, acquisitionId),
            }}
          />
        )}
      </div>
    </>
  );
}

/** Rule 9: the 15 % check of an Acquisition, one read; a refusal as in every area (`ReadProblem`). */
function CheckPart(props: AreaProps & { readonly acquisitionId: string; readonly names: ReturnType<typeof useNames> }) {
  const { client, realmId, epoch, acquisitionId } = props;
  const check = useQuery({
    queryKey: taxKeys.check(realmId, epoch, acquisitionId),
    queryFn: ({ signal }) => getAnschaffungsnaheCheck(client, acquisitionId, signal),
  });
  const queryClient = useQueryClient();
  const commands = (propertyReferenceId: string): TaxCommands => ({
    client,
    realmId,
    epoch,
    propertyReferenceId,
    // No year here: only the acknowledgements of a year read it, and the check has none.
    year: 0,
    parties: props.names.parties,
    newKey: props.newKey ?? newIdempotencyKey,
    settle: () => void queryClient.invalidateQueries({ queryKey: realmKey(realmId, epoch, 'steuern') }),
  });
  return (
    <>
      <PageTitle title="15 %-Prüfung" />
      <div className="flex flex-col gap-4">
        {check.status === 'pending' && <LoadingState label="15 %-Prüfung wird geladen …" />}
        {check.status === 'error' && <ReadProblem error={check.error} onRetry={() => void check.refetch()} />}
        {check.status === 'success' && (
          <AnschaffungsnaheCheckPage
            check={check.data}
            realmId={realmId}
            propertyName={props.names.property(check.data.propertyReferenceId)}
            commands={commands(check.data.propertyReferenceId)}
          />
        )}
      </div>
    </>
  );
}
