import type { ReactNode } from 'react';
import type { TaxYearDto } from '../../api/tax-years';
import { DateText, MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import { ACKNOWLEDGEABLE_FLAGS, AcknowledgementList, ChangeFlag, changeEntriesOf } from './Acknowledgements';
import { TaxCommandsProvider, type TaxCommands } from './tax-commands';
import { FlagDetails, FlagEntry, ItemList, type TaxFlagDto, type TaxYearItemDto } from './TaxItems';
import { USE_FLAG_CODES } from './use-labels';
import { finalUseLine, UseFlagEntry, UseOfYear } from './UseOfYear';
import {
  AFA_LINES,
  AFA_YEAR_FLAGS,
  afaCodesOf,
  BEFORE_AFA_TEXT,
  BEFORE_DEPRECIATION,
  checkStatusText,
  flagText,
  REVIEW_STATE_TEXTS,
  taxCategoryText,
  unknownBasis,
  WITH_AFA_TEXT,
} from './tax-labels';

/**
 * The tax-year view of „Steuern“, code PR 1 (taxation.md amendment of 2026-12-25, VC-X-131 rules 2–6; ui-guide.md
 * §6.13): read only, top to bottom as rule 3 orders it, with „Nutzung im Jahr“ after „Stand des Jahres“ (§58ZA, VC-X-134
 * code PR 2, decided question 2; `UseOfYear.tsx`). Every amount is a field of the answer; nothing is summed,
 * rounded or computed here. Without the AfA (rule 5): the lines `AFA_BUILDING` and `AFA_SEPARATE_ASSETS` and the block
 * `depreciation` are never rendered, and the result and the Werbungskosten total only with `BEFORE_DEPRECIATION`.
 * Below `sm` every line is a card with the amount under its label, so nothing scrolls sideways at 390 px (test 11).
 */

type Money = TaxYearDto['result']['amount'];
interface Totals {
  readonly einnahmen: { readonly total: Money };
  readonly werbungskosten: { readonly total: Money };
  readonly result: { readonly amount: Money; readonly basis: string };
}
/** A line of either section (both have the one line shape of `sectionDto`). */
type Line = TaxYearDto['werbungskosten']['lines'][number];

/** The cash items of a line (an AfA line's items have no `sourceType`; those lines are never shown). */
const cashItems = (line: Line): readonly TaxYearItemDto[] => (line.items as readonly object[]).filter((i): i is TaxYearItemDto => 'sourceType' in i);

export interface ViewNames {
  readonly property: string;
  readonly party: (partyId: string) => string | undefined;
}

export interface ViewHrefs {
  readonly owner: (ownerPartyId: string) => string;
  /** Code PR 3 (rule 9): the 15 % check of an Acquisition under „Steuern“. */
  readonly check?: (acquisitionId: string) => string;
}

/**
 * Rule 9 (code PR 3): each Acquisition of the view's `acquisitions` with its status, window and `final` with its reasons
 * as sent, and the link to its 15 % check (the entry's `href` names the route the check page reads).
 */
function Acquisitions({ view, hrefs }: { readonly view: TaxYearDto; readonly hrefs: ViewHrefs }) {
  return (
    <Section id="erwerbe" title="15 %-Prüfung je Erwerb">
      {view.acquisitions.length === 0 ? (
        <p className="text-muted">keine</p>
      ) : (
        <ul aria-label="Erwerbe" className="flex flex-col gap-2">
          {view.acquisitions.map((a) => (
            <li key={a.acquisitionId} className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3">
              <p>
                Erwerb <IdText id={a.acquisitionId} /> · {checkStatusText(a.status) ?? a.status}
              </p>
              <p className="text-label">
                Zeitraum{' '}
                {a.window === null ? (
                  <span className="text-muted">Nicht verfügbar</span>
                ) : (
                  <>
                    <DateText value={a.window.from} /> bis <DateText value={a.window.until} />
                  </>
                )}
              </p>
              <p className="text-label">
                {a.final ? 'Keine offenen Punkte nach den Regeln von DE' : 'Vorläufig'}
                {a.notFinalReasons.length > 0 && (
                  <>
                    {': '}
                    {a.notFinalReasons.map((reason, i) => (
                      <span key={reason}>
                        {i > 0 && ', '}
                        <code className="font-mono">{reason}</code>
                      </span>
                    ))}
                  </>
                )}
              </p>
              {hrefs.check !== undefined && <Link href={hrefs.check(a.acquisitionId)}>Zur 15 %-Prüfung</Link>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Section({ id, title, children }: { readonly id: string; readonly title: string; readonly children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-section font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Rule 5: an amount only with `BEFORE_DEPRECIATION`, with its sentence; else no amount and the other sentence. */
function ByBasis({ basis, money, label }: { readonly basis: string; readonly money: Money; readonly label: string }) {
  if (basis === BEFORE_DEPRECIATION) {
    return (
      <div className="flex flex-col gap-1">
        <p className="flex flex-col sm:flex-row sm:justify-between sm:gap-3">
          <span>{label}</span>
          <MoneyText money={money} />
        </p>
        <p className="text-label text-muted">{BEFORE_AFA_TEXT}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <p>{label}</p>
      <p className="text-label text-muted">{WITH_AFA_TEXT}</p>
      {unknownBasis(basis) && (
        <p className="text-label">
          Grundlage <code className="font-mono">{basis}</code>
        </p>
      )}
    </div>
  );
}

/**
 * A year flag; the four acknowledgeable flags with their changes to acknowledge (rule 8; owner, 2026-12-26); the use
 * flags with their sentences (§58ZA, VC-X-134 code PR 2; ui-guide §6.13 T20–T26, T23a).
 */
function YearFlag(props: { readonly flag: TaxFlagDto; readonly view: TaxYearDto; readonly realmId: string; readonly party?: ViewNames['party'] }) {
  const { flag, realmId, party } = props;
  if (USE_FLAG_CODES.has(flag.code)) return <UseFlagEntry flag={flag} view={props.view} />;
  const entries = ACKNOWLEDGEABLE_FLAGS.has(flag.code) ? changeEntriesOf(flag) : undefined;
  return entries === undefined ? (
    <FlagEntry flag={flag} realmId={realmId} />
  ) : (
    <ChangeFlag flag={flag} entries={entries} {...(party === undefined ? {} : { party })} />
  );
}

/** Rule 4: „Vorläufig“ with the open points by code, or „Keine offenen Punkte …“; the year flags; the review counts. */
function YearState({ view, realmId, party }: { readonly view: TaxYearDto; readonly realmId: string; readonly party?: ViewNames['party'] }) {
  const afa = afaCodesOf(view);
  const open = view.review.open.filter((entry) => !afa.has(entry.code));
  const afaOpen = view.review.open.filter((entry) => afa.has(entry.code));
  const afaCount = afaOpen.reduce((n, entry) => n + entry.count, 0);
  const yearFlags = view.flags.filter((flag) => !AFA_YEAR_FLAGS.has(flag.code));
  return (
    <Section id="stand-des-jahres" title="Stand des Jahres">
      {view.review.final ? (
        <div className="flex flex-col gap-1">
          <p className="font-semibold">Keine offenen Punkte nach den Regeln von DE</p>
          <p>Das ist keine steuerliche Prüfung.</p>
          {/* §58ZA decided question 12: the year's use replaces the sentence of #618 (T30, T31). */}
          <p>{finalUseLine(view.use)}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="font-semibold">Vorläufig</p>
          <ul aria-label="Offene Punkte" className="flex flex-col gap-1">
            {open.map((entry) => {
              const text = flagText(entry.code);
              return (
                <li key={entry.code}>
                  {text ?? (
                    <>
                      <IdText id={entry.code} /> Hinweis von DE
                    </>
                  )}{' '}
                  ({entry.count})
                </li>
              );
            })}
            {afaOpen.length > 0 && <li>AfA: offene Punkte ({afaCount})</li>}
          </ul>
        </div>
      )}
      {yearFlags.length > 0 && (
        <ul aria-label="Hinweise zum Jahr" className="flex flex-col gap-2">
          {yearFlags.map((flag, i) => (
            <YearFlag key={`${flag.code}-${i}`} flag={flag} view={view} realmId={realmId} {...(party === undefined ? {} : { party })} />
          ))}
        </ul>
      )}
      <AcknowledgementList />
      <dl aria-label="Stand der Posten" className="grid gap-x-3 sm:grid-cols-[18rem_1fr]">
        {Object.entries(REVIEW_STATE_TEXTS).map(([code, text]) => (
          <div key={code} className="contents">
            <dt>{text}</dt>
            <dd className="tabular-nums">{view.review.reviewStates[code as keyof TaxYearDto['review']['reviewStates']] ?? 0}</dd>
          </div>
        ))}
      </dl>
      <p className="text-label text-muted">Fragen zum Einzelfall gehen an die Kanzlei.</p>
    </Section>
  );
}

/** One line: label, total, item count, the § 82b subtotals, and its items when opened. */
function LineRow({ line, realmId, ownerLevel }: { readonly line: Line; readonly realmId: string; readonly ownerLevel: boolean }) {
  const label = taxCategoryText(line.taxCategory);
  const items = cashItems(line);
  return (
    <li className="border-b border-border py-2">
      <details>
        <summary className="flex min-h-touch cursor-pointer flex-col sm:flex-row sm:justify-between sm:gap-3">
          <span>
            {label} <span className="text-label text-muted">({line.itemCount} Posten)</span>
          </span>
          <MoneyText money={line.total} />
        </summary>
        {line.subtotals !== null && (
          <dl className="mb-2 flex flex-col text-label">
            <div className="flex flex-col sm:flex-row sm:justify-between">
              <dt>davon sofort abziehbar</dt>
              <dd>
                <MoneyText money={line.subtotals.immediate} />
              </dd>
            </div>
            <div className="flex flex-col sm:flex-row sm:justify-between">
              <dt>davon verteilt nach § 82b EStDV</dt>
              <dd>
                <MoneyText money={line.subtotals.distributed82b} />
              </dd>
            </div>
          </dl>
        )}
        <ItemList items={items} realmId={realmId} ownerLevel={ownerLevel} label={`Posten ${label}`} />
      </details>
    </li>
  );
}

function Lines(props: { readonly lines: readonly Line[]; readonly label: string; readonly realmId: string; readonly ownerLevel: boolean }) {
  const shown = props.lines.filter((line) => !AFA_LINES.has(line.line));
  if (shown.length === 0) return <p className="text-muted">keine</p>;
  return (
    <ul aria-label={props.label} className="flex flex-col">
      {shown.map((line) => (
        <LineRow key={line.line} line={line} realmId={props.realmId} ownerLevel={props.ownerLevel} />
      ))}
    </ul>
  );
}

/** The totals of an owner or of `notOwned` (rule 3, „Je Eigentümer“), the Werbungskosten total and the result by rule 5. */
function TotalsBlock({ totals }: { readonly totals: Totals }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-col sm:flex-row sm:justify-between sm:gap-3">
        <span>Einnahmen</span>
        <MoneyText money={totals.einnahmen.total} />
      </p>
      <ByBasis basis={totals.result.basis} money={totals.werbungskosten.total} label="Werbungskosten" />
      <ByBasis basis={totals.result.basis} money={totals.result.amount} label="Ergebnis" />
    </div>
  );
}

function Owners({ view, names, hrefs }: { readonly view: TaxYearDto; readonly names: ViewNames; readonly hrefs: ViewHrefs }) {
  const owners = view.owners ?? [];
  const incomplete = view.flags.find((flag) => flag.code === 'OWNERSHIP_INCOMPLETE');
  return (
    <Section id="je-eigentuemer" title="Je Eigentümer">
      {owners.length === 0 && view.notOwned === null && <p className="text-muted">keine</p>}
      <ul aria-label="Eigentümer" className="flex flex-col gap-3">
        {owners.map((owner) => (
          <li key={owner.ownerPartyId} className="rounded-card border border-border bg-surface p-3">
            <p className="font-semibold">
              <IdText id={owner.ownerPartyId} name={names.party(owner.ownerPartyId)} />
            </p>
            <TotalsBlock totals={owner} />
            <Link href={hrefs.owner(owner.ownerPartyId)}>Sicht dieses Eigentümers</Link>
          </li>
        ))}
        {view.notOwned !== null && (
          <li className="rounded-card border border-border bg-surface p-3">
            <p className="font-semibold">Nicht zugeordneter Anteil</p>
            {incomplete !== undefined && <FlagDetails code={incomplete.code} details={incomplete.details} />}
            <TotalsBlock totals={view.notOwned} />
          </li>
        )}
      </ul>
    </Section>
  );
}

const ruleStatusText = (status: string | null): string =>
  status === 'SUPERSEDED' ? 'ersetzt' : status === 'ACTIVE' ? 'gültig' : status === null ? 'nicht bekannt' : status;

function Rules({ view }: { readonly view: TaxYearDto }) {
  return (
    <Section id="regeln" title="Regeln">
      {view.ruleVersions.length === 0 ? (
        <p className="text-muted">keine</p>
      ) : (
        <ul aria-label="Regeln" className="flex flex-col gap-2">
          {view.ruleVersions.map((rule) => (
            <li key={`${rule.ruleCode}-${rule.version}`} className="flex flex-col">
              <span>
                <IdText id={rule.ruleCode} />, Version {rule.version}
                {rule.status === 'SUPERSEDED' && <span className="font-semibold"> (ersetzt)</span>}
              </span>
              <span className="text-label text-muted">
                {rule.title ?? 'ohne Titel'}
                {rule.legalBasis === null ? '' : ` · ${rule.legalBasis}`} · {ruleStatusText(rule.status)} · {rule.itemCount} Posten
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function TaxYearPage({
  view,
  names,
  hrefs,
  realmId,
  commands,
}: {
  readonly view: TaxYearDto;
  readonly names: ViewNames;
  readonly hrefs: ViewHrefs;
  readonly realmId: string;
  /** Code PR 2's commands (rules 7 and 8); without them the view is read only. */
  readonly commands?: TaxCommands;
}) {
  const ownerLevel = view.level === 'OWNER';
  const basis = view.result.basis;
  return (
    <TaxCommandsProvider value={commands}>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <p className="font-semibold">{names.property}</p>
          <p>
            Steuerjahr {view.year} ·{' '}
            {ownerLevel && view.ownerPartyId !== null ? (
              <>
                Eigentümer <IdText id={view.ownerPartyId} name={names.party(view.ownerPartyId)} />
              </>
            ) : (
              'Objekt'
            )}
          </p>
          <p className="text-label text-muted">
            Stand <DateText value={view.computedOn} />
          </p>
        </header>
        <YearState view={view} realmId={realmId} party={names.party} />
        <UseOfYear view={view} />
        <Section id="ergebnis" title="Ergebnis">
          <ByBasis basis={basis} money={view.result.amount} label="Ergebnis" />
        </Section>
        <Section id="einnahmen" title="Einnahmen">
          <Lines lines={view.einnahmen.lines} label="Zeilen der Einnahmen" realmId={realmId} ownerLevel={ownerLevel} />
          <p className="flex flex-col font-semibold sm:flex-row sm:justify-between sm:gap-3">
            <span>Summe der Einnahmen</span>
            <MoneyText money={view.einnahmen.total} />
          </p>
        </Section>
        <Section id="werbungskosten" title="Werbungskosten">
          <Lines lines={view.werbungskosten.lines} label="Zeilen der Werbungskosten" realmId={realmId} ownerLevel={ownerLevel} />
          <ByBasis basis={basis} money={view.werbungskosten.total} label="Summe der Werbungskosten" />
        </Section>
        <Section id="nicht-zugeordnet" title="Nicht zugeordnet">
          <ItemList items={view.notAttributed.items} realmId={realmId} ownerLevel={ownerLevel} label="Nicht zugeordnet" />
        </Section>
        <Section id="nicht-eingeordnet" title="Nicht eingeordnet">
          <ItemList items={view.unclassified.items} realmId={realmId} ownerLevel={ownerLevel} label="Nicht eingeordnet" />
        </Section>
        <Section id="aktiviert" title="Aktiviert, nicht im Ergebnis">
          <ItemList items={view.capitalized.items} realmId={realmId} ownerLevel={ownerLevel} label="Aktiviert" />
          {view.capitalized.items.length > 0 && (
            <p className="flex flex-col sm:flex-row sm:justify-between sm:gap-3">
              <span>Summe aktiviert</span>
              <MoneyText money={view.capitalized.total} />
            </p>
          )}
        </Section>
        <Section id="nicht-steuerlich" title="Nicht steuerlich">
          <ItemList items={view.notInView.items} realmId={realmId} ownerLevel={ownerLevel} label="Nicht steuerlich" />
        </Section>
        <Acquisitions view={view} hrefs={hrefs} />
        {!ownerLevel && <Owners view={view} names={names} hrefs={hrefs} />}
        <Rules view={view} />
      </div>
    </TaxCommandsProvider>
  );
}
