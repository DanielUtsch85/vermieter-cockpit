import type { OwnerAllocationDto } from '../../api/acquisition-costs';
import { ApiError } from '../../api/errors';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { conflictReason, type RefusalNames } from './acquisition-labels';
import { COST_CATEGORY_TEXTS, costCategoryText, moneyText } from './cost-labels';
import { partyText, type AcquisitionNames } from './names';
import { RefusalList, type OwnershipHrefs } from './OwnershipParts';

/**
 * The tab „Verteilung je Eigentümer“ (acquisition.md amendment of 2026-12-25, VC-X-128 rule 9, decided question 1 variant
 * B; edge cases 3, 4, 10 and 11): §27.4 per owner as sent, the line „Summe“ from `totals`; nothing is redistributed or
 * added up here. `PROVISIONAL` carries its label (mutation 11); `409 OWNERSHIP_BASIS_INCOMPLETE` names its violations in
 * the words of rule 11 with a link to the tab „Eigentum“, `409 ACQUISITION_CANCELLED` says „Storniert: keine Verteilung.“
 * The movable parts are read per owner, never changed. The table scrolls inside its own box, so 390 px never scrolls the
 * page sideways.
 */

type Owner = OwnerAllocationDto['owners'][number];
type Money = Owner['purchasePrice'];
type Part = Owner['movableParts'][number];

const PROVISIONAL = 'Vorläufig: Der Erwerb ist noch nicht bestätigt; diese Verteilung ist eine Vorschau.';
const amount = (money: Money | null) => (money === null ? 'nicht erfasst' : moneyText(money));

/** The cost categories in the order of rule 15, then any the cockpit does not know, as sent. */
function categoriesOf(split: OwnerAllocationDto): readonly string[] {
  const sent = new Set([...Object.keys(split.totals.costs), ...split.owners.flatMap((o) => Object.keys(o.costs))]);
  const known = Object.keys(COST_CATEGORY_TEXTS).filter((c) => sent.has(c));
  return [...known, ...[...sent].filter((c) => !Object.hasOwn(COST_CATEGORY_TEXTS, c))];
}

/** The positions of the movable parts as `totals` sends them (§27.4 amendment, VC-X-120). */
const positionsOf = (split: OwnerAllocationDto): readonly Part[] => split.totals.movableParts;

const partAt = (parts: readonly Part[], position: number) => parts.find((p) => p.position === position);

interface Row {
  readonly label: string;
  readonly share: string;
  readonly shareBefore: string;
  readonly weight: string;
  readonly figures: {
    readonly purchasePrice: Money;
    readonly costs: Readonly<Record<string, Money>>;
    readonly costsTotal: Money;
    readonly landAmount: Money | null;
    readonly buildingAmount: Money | null;
    readonly movableParts: readonly Part[];
    readonly totalAllocableAmount: Money | null;
  };
}

function SplitTable({ split, names }: { readonly split: OwnerAllocationDto; readonly names: AcquisitionNames }) {
  const categories = categoriesOf(split);
  const positions = positionsOf(split);
  const rows: readonly Row[] = split.owners.map((o) => ({
    label: partyText(names, o.ownerPartyId),
    share: o.share,
    shareBefore: o.shareBefore,
    weight: o.weight,
    figures: o,
  }));
  const header = [
    'Eigentümer',
    'Anteil',
    'Anteil vorher',
    'Gewicht',
    'Kaufpreis',
    ...categories.map(costCategoryText),
    'Kosten gesamt',
    'Boden',
    'Gebäude',
    ...positions.map((p) => `Beweglicher Anteil ${p.position}`),
    'Summe aufteilbar',
  ];
  const cells = (f: Row['figures']) => [
    amount(f.purchasePrice),
    ...categories.map((c) => (Object.hasOwn(f.costs, c) ? amount(f.costs[c] ?? null) : 'keine')),
    amount(f.costsTotal),
    amount(f.landAmount),
    amount(f.buildingAmount),
    ...positions.map((p) => amount(partAt(f.movableParts, p.position)?.amount ?? null)),
    amount(f.totalAllocableAmount),
  ];
  return (
    <div className="max-w-full overflow-x-auto" tabIndex={0} role="group" aria-label="Verteilung je Eigentümer, scrollbar">
      <table className="min-w-max text-left">
        <caption className="sr-only">Verteilung je Eigentümer</caption>
        <thead>
          <tr>
            {header.map((h) => (
              <th key={h} scope="col" className="border-b border-border px-3 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={split.owners[i]?.ownershipId ?? i}>
              <th scope="row" className="border-b border-border px-3 py-2 font-normal">
                {r.label}
              </th>
              <td className="border-b border-border px-3 py-2">{r.share}</td>
              <td className="border-b border-border px-3 py-2">{r.shareBefore}</td>
              <td className="border-b border-border px-3 py-2">{r.weight}</td>
              {cells(r.figures).map((c, j) => (
                <td key={j} className="border-b border-border px-3 py-2">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="px-3 py-2 font-semibold">
              Summe
            </th>
            <td className="px-3 py-2" />
            <td className="px-3 py-2" />
            <td className="px-3 py-2" />
            {cells(split.totals).map((c, j) => (
              <td key={j} className="px-3 py-2 font-semibold">
                {c}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function SplitTab(props: {
  readonly split: Loadable<OwnerAllocationDto>;
  readonly names: AcquisitionNames;
  readonly refusal: RefusalNames;
  readonly hrefs: OwnershipHrefs;
  readonly ownershipTabHref: string;
  readonly onRetry: () => void;
}) {
  if (props.split.status === 'pending') return <LoadingState label="Verteilung wird geladen …" />;
  if (props.split.status === 'error') {
    const error = props.split.error;
    const reason = error instanceof ApiError ? conflictReason(error) : '';
    if (reason === 'ACQUISITION_CANCELLED') return <Notice tone="info">Storniert: keine Verteilung.</Notice>;
    if (reason === 'OWNERSHIP_BASIS_INCOMPLETE') {
      return (
        <Notice tone="warning">
          <p>Die Eigentumszeilen erfüllen die Voraussetzungen am Übergang nicht; eine Verteilung gibt es erst danach:</p>
          <RefusalList error={error} names={props.refusal} hrefs={props.hrefs} />
          <p className="mt-2">
            <Link href={props.ownershipTabHref}>Zum Tab „Eigentum“</Link>
          </p>
        </Notice>
      );
    }
    return <ReadProblem error={error} onRetry={props.onRetry} />;
  }
  const split = props.split.data;
  const positions = positionsOf(split);
  return (
    <section aria-labelledby="erwerb-verteilung" className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="erwerb-verteilung" className="text-section font-semibold">
        Verteilung je Eigentümer
      </h2>
      {split.basis === 'PROVISIONAL' && <Notice tone="info">{PROVISIONAL}</Notice>}
      {split.basis !== 'PROVISIONAL' && split.basis !== 'CONFIRMED' && <Notice tone="info">{`Unbekannte Grundlage (${split.basis})`}</Notice>}
      {split.allocationId === null && <p className="text-muted">Keine Aufteilung von Boden und Gebäude erfasst: Boden, Gebäude und Summe aufteilbar fehlen.</p>}
      <SplitTable split={split} names={props.names} />
      {positions.length > 0 && (
        <div className="flex flex-col gap-1">
          <ol aria-label="Bewegliche Anteile" className="flex flex-col gap-1">
            {positions.map((p) => (
              <li key={p.position}>{`Beweglicher Anteil ${p.position}: Wirtschaftsgut ${p.depreciationAssetId}`}</li>
            ))}
          </ol>
          <p className="text-muted">Bewegliche Anteile werden über die API erfasst; die AfA-Oberfläche ist zurückgestellt.</p>
        </div>
      )}
      <p className="text-muted">Alle Beträge wie vom Server berechnet; das Cockpit verteilt nichts neu.</p>
    </section>
  );
}
