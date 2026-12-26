import type { LandBuildingAllocationDto, LandBuildingAllocationInputDto, LandBuildingAllocationsDto } from '../../api/acquisition-costs';
import type { AcquisitionDto } from '../../api/acquisitions';
import { formatTimestamp } from '../../format/dates';
import { DataRow, OptionalText, TextList } from '../financing/form-parts';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { regimeText } from './acquisition-labels';
import { AllocationCreatePanel, MovableParts } from './AllocationForm';
import { allocationFlagLine, comparisonMethodText, dayText, directionText, methodText, moneyText, reviewStateText, shareText } from './cost-labels';
import { partyText, type AcquisitionNames } from './names';

/**
 * The tab „Aufteilung“ (acquisition.md amendment of 2026-12-25, VC-X-128 rules 8 and 12, decided question 1 variant B;
 * edge cases 8–11): the current allocation with every field, its comparison, reason and flags as sent, its movable parts
 * read-only; below, the history newest first, each superseded one naming its successor. „Neue Aufteilung erfassen“ only on
 * an Acquisition that is not cancelled. The history scrolls in its own box at 390 px.
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const when = (value: string | null) => (value === null ? 'nicht erfasst' : (formatTimestamp(value) ?? value));
const anchor = (id: string) => `aufteilung-${id}`;

/** One allocation's fields (§27.3, §58T, §59J); the shares as sent, rounded, for display only. */
function AllocationCard(props: {
  readonly allocation: LandBuildingAllocationDto;
  readonly names: AcquisitionNames;
  readonly all: readonly LandBuildingAllocationDto[];
  readonly heading: string;
}) {
  const x = props.allocation;
  const c = x.comparison;
  const successor = x.supersededById === null ? undefined : props.all.find((other) => same(other.allocationId, x.supersededById ?? ''));
  const flags = x.flags.map(allocationFlagLine);
  return (
    <article id={anchor(x.allocationId)} aria-label={props.heading} className="flex min-w-0 flex-col gap-3 rounded-card border border-border p-4">
      <h3 className="font-semibold">{props.heading}</h3>
      {x.supersededById !== null && (
        <p>
          {`ersetzt am ${when(x.supersededAt)} durch `}
          <a href={`#${anchor(x.supersededById)}`}>
            {successor === undefined ? `Aufteilung ${x.supersededById.slice(0, 8)}` : `die Aufteilung vom ${when(successor.createdAt)}`}
          </a>
        </p>
      )}
      <dl className="divide-y divide-border">
        <DataRow label="Regel">{regimeText(x.allocationRegime)}</DataRow>
        <DataRow label="Gesamtbetrag">{moneyText(x.totalAllocableAmount)}</DataRow>
        <DataRow label="Boden">{`${moneyText(x.landAmount)} (Anteil ${shareText(x.landShare)}, gerundet, nur zur Anzeige)`}</DataRow>
        <DataRow label="Gebäude">{`${moneyText(x.buildingAmount)} (Anteil ${shareText(x.buildingShare)}, gerundet, nur zur Anzeige)`}</DataRow>
        <DataRow label="Methode">{methodText(x.method)}</DataRow>
        <DataRow label="Prüfstand">{reviewStateText(x.reviewState)}</DataRow>
        <DataRow label="gilt ab">{dayText(x.effectiveDate)}</DataRow>
        <DataRow label="Berater">{x.advisorPartyId === null ? <OptionalText value={null} /> : partyText(props.names, x.advisorPartyId)}</DataRow>
        <DataRow label="Quellen">
          <TextList items={x.sourceReferences} label="Quellen" />
        </DataRow>
        <DataRow label="Notizen">
          <OptionalText value={x.notes} />
        </DataRow>
        <DataRow label="Vergleich">
          {c === null ? (
            <OptionalText value={null} />
          ) : (
            <ul aria-label="Vergleich" className="flex flex-col gap-1">
              <li>{`Methode: ${comparisonMethodText(c.method)}`}</li>
              <li>{`Boden: ${moneyText(c.landValue)}, Gebäude: ${moneyText(c.buildingValue)}`}</li>
              <li>{`Bodenanteil im Vergleich: ${shareText(c.landShare)}`}</li>
              <li>{`Abweichung: ${shareText(c.deviation)} (relativ ${shareText(c.relativeDeviation)}), ${directionText(c.direction)}`}</li>
              <li>{`Quellen: ${c.sourceReferences.join('; ')}`}</li>
            </ul>
          )}
        </DataRow>
        <DataRow label="Begründung">
          <OptionalText value={x.deviationReason} />
        </DataRow>
        <DataRow label="erfasst am">{when(x.createdAt)}</DataRow>
      </dl>
      {flags.length > 0 && (
        <ul aria-label="Hinweise" className="flex flex-col gap-2">
          {flags.map((flag, i) => (
            <li key={i} data-code={flag.code}>
              <Notice tone={flag.tone}>{flag.text}</Notice>
            </li>
          ))}
        </ul>
      )}
      <MovableParts allocation={x} />
    </article>
  );
}

export function AllocationTab(props: {
  readonly acquisition: AcquisitionDto;
  readonly allocations: Loadable<LandBuildingAllocationsDto>;
  readonly names: AcquisitionNames;
  readonly create: (body: LandBuildingAllocationInputDto, key: string) => Promise<LandBuildingAllocationDto>;
  readonly onRetry: () => void;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const a = props.acquisition;
  if (props.allocations.status === 'pending') return <LoadingState label="Aufteilung wird geladen …" />;
  if (props.allocations.status === 'error') return <ReadProblem error={props.allocations.error} onRetry={props.onRetry} />;
  const { current, items } = props.allocations.data;
  const history = [...items]
    .filter((x) => current === null || !same(x.allocationId, current.allocationId))
    .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
  return (
    <>
      {a.status === 'CANCELLED' && <Notice tone="info">Storniert: Die Aufteilungen bleiben lesbar und zählen nicht.</Notice>}
      <section aria-labelledby="erwerb-aufteilung" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-aufteilung" className="text-section font-semibold">
          Aktuelle Aufteilung
        </h2>
        {current === null ? (
          <p className="text-muted">Keine Aufteilung erfasst.</p>
        ) : (
          <AllocationCard allocation={current} names={props.names} all={items} heading="Aktuelle Aufteilung von Boden und Gebäude" />
        )}
        {a.status !== 'CANCELLED' && (
          <AllocationCreatePanel
            acquisition={a}
            current={current}
            names={props.names}
            create={props.create}
            onSettled={props.onSettled}
            newKey={props.newKey}
          />
        )}
      </section>
      <section aria-labelledby="erwerb-aufteilung-historie" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-aufteilung-historie" className="text-section font-semibold">
          Frühere Aufteilungen
        </h2>
        {history.length === 0 ? (
          <p className="text-muted">Keine frühere Aufteilung.</p>
        ) : (
          <div className="max-h-[40rem] overflow-y-auto">
            <ul aria-label="Frühere Aufteilungen" className="flex flex-col gap-3">
              {history.map((x) => (
                <li key={x.allocationId}>
                  <AllocationCard allocation={x} names={props.names} all={items} heading={`Aufteilung vom ${when(x.createdAt)}`} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}
