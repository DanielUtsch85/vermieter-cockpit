import { Money, type BusinessDate, type RuleRegistry } from '../../shared/index.js';
import type { ShorterUsefulLife } from './asset.js';
import { ruleVersionHash, type Fingerprinter } from './fingerprint.js';
import { forecastStatement, germanAmount, germanDate, germanMonth, type ReleaseBlockView, type ReleaseValue } from './release-values.js';
import { deriveSchedule, SCHEDULE_CALCULATION_VERSION, type ScheduleInput } from './schedule.js';
import { RANGE_MAX_YEAR, RANGE_MIN_YEAR, type AnyComponent, type Flag, type ScheduleComponent } from './schedule-model.js';

/**
 * §59I "Amendment: a read-only entry sheet per late entry" (VC-X-155; Entscheidung des Projektinhabers, 2026-12-29:
 * open questions 1–6 and 8 as proposed, 7 as proposed with additions; no AuditRecord for the download). The sheet of
 * one late entry as Markdown, derived from the schedule's own figures: it computes no amount of its own, holds no
 * generation time (the same facts, rule versions and code give the same bytes and the same SHA-256), prints what DE does
 * not hold as „in DE nicht erfasst; mit der Erklärung der Kanzlei beizufügen“ and carries no tenant data (DE holds none).
 * Names and amounts are the user's own data: the sheet is produced on request, never stored and never logged.
 */

/** The sheet's format version (rule 2), also in the schedule's `entrySheet.version`. */
export const ENTRY_SHEET_VERSION = 1;
export const ENTRY_SHEET_FORMAT = `entry-sheet; version=${ENTRY_SHEET_VERSION}`;

/** The schedule's inputs plus the PropertyReference's cached display name (non-authoritative, `null` without one). */
export type EntrySheetInput = Omit<ScheduleInput, 'from' | 'to' | 'ownerPartyId'> & { readonly propertyDisplayName: string | null };

export type EntrySheetOutcome =
  /** The asset has no shorter-life entry for the Acquisition (→ 404). */
  | { readonly kind: 'NO_ENTRY' }
  /** Not a late entry, or the schedule refuses for a reason before §59I (→ 422 ENTRY_SHEET_NOT_APPLICABLE). */
  | { readonly kind: 'NOT_APPLICABLE'; readonly reason: string }
  | { readonly kind: 'SHEET'; readonly markdown: string; readonly sha256: string };

/** The route of rule 1, as the schedule's `entrySheet.path` names it. */
export const entrySheetPath = (assetId: string, acquisitionId: string) =>
  `/depreciation-assets/${assetId}/shorter-life-entries/${acquisitionId}/entry-sheet.md`;

/** The download's file name (rule 1). */
export const entrySheetFileName = (assetId: string, acquisitionId: string) => `eintragsblatt-${assetId}-${acquisitionId}.md`;

const MISSING = 'in DE nicht erfasst; mit der Erklärung der Kanzlei beizufügen';
const NOT_KNOWN_WITHOUT_OPEN_YEAR = 'nicht bestimmbar: erstes offenes Jahr fehlt';
const NOT_KNOWN = 'nicht bestimmbar (siehe Gründe des AfA-Plans)';
const DISCLAIMER = 'DE rechnet und zeigt; DE prüft weder Fristen noch Gutachten. Das Blatt ist keine Steuerberatung.';
// Entscheidung des Projektinhabers, 2026-12-29, A1: as proposed, with the line „Beträge gelten erst nach der Freigabe“.
const FIGURES_IF_RELEASED = 'Jahresbeträge, wie der AfA-Plan sie nach einer Freigabe mit genau diesen Werten zeigt. Beträge gelten erst nach der Freigabe.';
// VC-X-162 (Entscheidung des Projektinhabers, 2026-12-29, A2): the floor case stated, so a tiny R_i over many months reads true.
const ROUNDING =
  'Jahresbetrag = round(R_i × 12 ÷ N), Wechseljahr anteilig, Rest im letzten Jahr; würde der Rest negativ, wird der Jahresbetrag auf den Cent abgerundet';
const ATTACHMENTS = [
  'Anlagen V der Vorjahre',
  'AfA-Verzeichnisse der Vorjahre',
  'Steuerbescheide und Feststellungsbescheide',
  'Erläuterungen zu Abweichungen',
  'das Gutachten selbst',
];

/** Reasons of §59I's own (the sheet is served with them); any other reason of the component refuses the sheet (edge case 3). */
const OWN_REASON = (code: string) => code.startsWith('SHORTER_USEFUL_LIFE_') || code === 'DECLARED_AFA_DIFFERS';

/**
 * A free text of the user (a name, the evidence's source, a reference, the release note) on one line of the sheet: line
 * breaks become a space, a backslash is escaped first and then `|`, so neither a list item nor a table row breaks
 * (review of #703).
 */
export const sheetText = (text: string) =>
  text
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|');

const monthNumber = (label: string) => Number(label.slice(0, 4)) * 12 + Number(label.slice(5, 7)) - 1;
const year = (label: string) => Number(label.slice(0, 4));

/**
 * The sheet of the late entry for `acquisitionId` (rules 1–9, edge cases 1–7). The schedule is derived over the whole
 * range at the property level, so neither the request's range nor an owner filter changes a byte.
 */
export function entrySheetOf(input: EntrySheetInput, acquisitionId: string, registry: RuleRegistry, fingerprinter: Fingerprinter): EntrySheetOutcome {
  const entry = input.asset.shorterUsefulLives.find((e) => e.acquisitionId === acquisitionId);
  if (entry === undefined) return { kind: 'NO_ENTRY' };
  const { propertyDisplayName, ...base } = input;
  const schedule = deriveSchedule({ ...base, from: RANGE_MIN_YEAR, to: RANGE_MAX_YEAR, ownerPartyId: null }, registry);
  const component = schedule.components.find((c): c is ScheduleComponent => c.kind === 'ACQUISITION' && c.acquisitionId === acquisitionId);
  if (component === undefined) return { kind: 'NOT_APPLICABLE', reason: 'NO_PURCHASE_COMPONENT' };
  const block = component.shorterUsefulLifeRelease ?? null;
  if (block === null) {
    const fromStart = component.rate?.shorterUsefulLife?.method === 'FROM_START';
    return { kind: 'NOT_APPLICABLE', reason: fromStart ? 'FROM_START' : (component.reasons[0]?.code ?? 'NOT_A_LATE_ENTRY') };
  }
  // Edge case 3: the schedule cannot compute `R_i` for a reason before §59I (a missing allocation, a missing transfer date).
  const known = block.switchMonth !== null && monthNumber(block.switchMonth) <= monthNumber(block.lastMonth);
  if (known && block.residualValues === null) {
    const refusal = component.reasons.find((r) => !OWN_REASON(r.code) && !r.code.endsWith('_NOT_CONFIRMED'));
    return { kind: 'NOT_APPLICABLE', reason: refusal?.code ?? 'RESIDUAL_VALUE_NOT_COMPUTABLE' };
  }
  // The figures (DE's prior-year AfA, the yearly amounts from `S`): those the schedule shows once this entry is released
  // with exactly the values of its block (Entscheidung des Projektinhabers, 2026-12-29, A1): before a release the schedule
  // shows no figure for an entry that is not `ADVISOR_CONFIRMED`, and the Kanzlei confirms the values before the release.
  const figures = block.state === 'RELEASED' ? component : (asReleased(base, entry, block, registry) ?? component);
  const series = closedSeriesOf(base, entry, component, block, registry);
  const markdown = render({ input, propertyDisplayName, entry, component, figures, block, series, registry, fingerprinter });
  return { kind: 'SHEET', markdown, sha256: fingerprinter.sha256Hex(markdown) };
}

/**
 * Rule 7: each purchase component with a release block gains `entrySheet` (`path`, the checksum the route would answer
 * now, the format version), or `null` where the route would answer `422`. Additive; nothing else changes.
 */
export function withEntrySheets<S extends { readonly assetId: string; readonly components: readonly AnyComponent[] }>(
  schedule: S,
  input: EntrySheetInput,
  registry: RuleRegistry,
  fingerprinter: Fingerprinter,
): S {
  const components = schedule.components.map((c) => {
    if (c.kind !== 'ACQUISITION' || c.shorterUsefulLifeRelease === null || c.shorterUsefulLifeRelease === undefined) return c;
    const sheet = entrySheetOf(input, c.acquisitionId, registry, fingerprinter);
    const entrySheet =
      sheet.kind === 'SHEET' ? { path: entrySheetPath(schedule.assetId, c.acquisitionId), sha256: sheet.sha256, version: ENTRY_SHEET_VERSION } : null;
    return { ...c, shorterUsefulLifeRelease: { ...c.shorterUsefulLifeRelease, entrySheet } };
  });
  return { ...schedule, components };
}

interface RenderInput {
  readonly input: EntrySheetInput;
  readonly propertyDisplayName: string | null;
  readonly entry: ShorterUsefulLife;
  readonly component: ScheduleComponent;
  /** The component whose yearly figures the sheet prints (`component` itself once released). */
  readonly figures: ScheduleComponent;
  readonly block: ReleaseBlockView;
  /** §59K edge case 9: the two series of an entry from the start with closed years; `null` for any other entry. */
  readonly series: ClosedSeriesView | null;
  readonly registry: RuleRegistry;
  readonly fingerprinter: Fingerprinter;
}

function render({ input, propertyDisplayName, entry, component, figures, block, series, registry, fingerprinter }: RenderInput): string {
  const nameOf = (partyId: string | null) => (partyId === null ? 'nicht zugeordnet' : sheetText(input.partyNames?.get(partyId) ?? partyId));
  const acquisition = input.acquisitions.find((a) => a.id === component.acquisitionId);
  const money = (m: Money | null | undefined) => (m === null || m === undefined ? NOT_KNOWN : germanAmount(m));
  const dateOrNone = (d: BusinessDate | null | undefined) => (d === null || d === undefined ? 'nicht erfasst' : germanDate(d));
  const ownerAmount = (partyId: string | null, y: number) =>
    figures.years.find((c) => c.year === y)?.owners.find((o) => o.ownerPartyId === partyId)?.amount ?? null;
  const lines: string[] = [];
  const push = (...l: string[]) => lines.push(...l);

  // 3.1 Kopf.
  const rules = [...new Map(figures.years.flatMap((y) => (y.rule === null ? [] : [[`${y.rule.ruleCode}@${y.rule.version}`, y.rule] as const]))).values()]
    .sort((a, b) => (a.ruleCode < b.ruleCode ? -1 : a.ruleCode > b.ruleCode ? 1 : a.version - b.version))
    .map((r) => {
      const rule = registry.find({ ruleCode: r.ruleCode, version: r.version });
      return `- ${r.ruleCode}@${r.version}: ${rule === undefined ? 'nicht im Regelwerk' : ruleVersionHash(rule, fingerprinter)}`;
    });
  push(
    '# Eintragsblatt §59I',
    '',
    `- Format: ${ENTRY_SHEET_FORMAT}`,
    `- Berechnungsversion: ${SCHEDULE_CALCULATION_VERSION}`,
    '- Regelversionen (ruleVersionHash):',
    ...rules.map((r) => `  ${r}`),
    '',
    DISCLAIMER,
    '',
  );

  // 3.2 Objekt und Erwerb.
  push(
    '## Objekt und Erwerb',
    '',
    `- Objekt: ${sheetText(propertyDisplayName ?? input.asset.propertyReferenceId)}`,
    `- Erwerb: ${component.acquisitionId}`,
    `- Vertragsdatum: ${dateOrNone(acquisition?.contractDate)}`,
    `- Wirtschaftlicher Übergang: ${dateOrNone(acquisition?.economicTransferDate)}`,
    `- Erworbener Anteil: ${acquisition === undefined ? 'nicht erfasst' : `${acquisition.acquiredShare.numerator}/${acquisition.acquiredShare.denominator}`}`,
    `- Beginn der AfA: ${component.start === null ? 'nicht bestimmbar' : germanMonth(component.start.month)}`,
    `- Beginn der Vermietung: ${MISSING}`,
    '',
    '| Teil | Eigentümer | Anteil |',
    '| --- | --- | --- |',
    ...component.owners.map((o) => `| OWNER:${o.ownerPartyId} | ${nameOf(o.ownerPartyId)} | ${o.share} |`),
    '',
  );

  // 3.3 Basis.
  const b = component.basis;
  push(
    '## Basis',
    '',
    `- Kaufpreis: ${money(b.purchasePrice)}`,
    `- Anschaffungsnebenkosten: ${money(b.acquisitionCosts)}`,
    `- Aufteilbarer Betrag: ${money(b.totalAllocableAmount)}`,
    `- Gebäudeanteil laut Aufteilung: ${money(b.buildingAmount)}`,
    `- Aufteilung nach: ${b.allocationMethod ?? 'keine Aufteilung erfasst'}`,
    `- Bemessungsgrundlage des Gebäudes: ${money(b.amount)}`,
    ...component.owners.map((o) => `- Anteil ${nameOf(o.ownerPartyId)}: ${money(o.basis)}`),
    '',
  );

  // 3.4 Vorjahre.
  const switchYear = block.switchMonth === null ? null : year(block.switchMonth);
  push(switchYear === null ? '## Vorjahre' : `## Vorjahre (bis ${switchYear - 1})`, '');
  push(`- Erklärte, anerkannte und berichtigte AfA je Jahr: ${MISSING}`);
  for (const o of uniqueOwners(component)) {
    const declared = entry.declaredAfa.find((d) => d.partyId === o);
    if (declared === undefined) {
      push(`- ${nameOf(o)}: erklärte AfA ${MISSING}`);
      continue;
    }
    const computed = computedThrough(figures, o, declared.throughYear);
    const differs = figures.years
      .flatMap((y) => y.owners.filter((w) => w.ownerPartyId === o).flatMap((w) => w.reasons))
      .some((r: Flag) => r.code === 'DECLARED_AFA_DIFFERS');
    push(
      `- ${nameOf(o)}: erklärte AfA bis ${declared.throughYear} ${germanAmount(declared.amount)} (Beleg: ${sheetText(declared.evidenceReference)}); von DE berechnet ${money(computed)}; Differenz ${computed === null ? NOT_KNOWN : germanAmount(declared.amount.subtract(computed))}${differs ? ' (DECLARED_AFA_DIFFERS offen)' : ''}`,
    );
    // §59K edge case 9 (VC-X-160): for an entry from the start with closed years, both series and the one matched.
    if (series !== null && declared.throughYear === series.throughYear) {
      const reciprocal = computedThrough(series.reciprocal, o, series.throughYear);
      const band = computedThrough(series.band, o, series.throughYear);
      const matched =
        reciprocal !== null && declared.amount.equals(reciprocal)
          ? 'der 1/n-Reihe ab Beginn'
          : band !== null && declared.amount.equals(band)
            ? 'der Bandsatz-Reihe'
            : 'keiner der beiden Reihen';
      push(
        `  - Reihe der abgeschlossenen Jahre (§59K): 1/n-Reihe ab Beginn ${money(reciprocal)}; Bandsatz-Reihe ${money(band)}; die erklärte AfA entspricht ${matched}`,
      );
    }
  }
  push('');

  // 3.5 Erstes offenes Jahr.
  push('## Erstes offenes Jahr', '', `- Jahr: ${entry.firstOpenYear === null ? 'fehlt' : String(entry.firstOpenYear)}`, `- Grund: ${MISSING}`, '');

  // 3.6 Gutachten.
  push(
    '## Gutachten',
    '',
    `- Stichtag: ${dateOrNone(entry.evidence.valuationDate)}`,
    `- Datum des Dokuments: ${germanDate(entry.evidence.date)}`,
    `- Quelle: ${sheetText(entry.evidence.source)}`,
    `- Fundstelle: ${entry.evidence.documentReference === null || entry.evidence.documentReference === undefined ? 'nicht erfasst' : sheetText(entry.evidence.documentReference)}`,
    `- Nutzungsdauer laut Gutachten: ${entry.usefulLifeYears} Jahre`,
    `- Ersteller: ${MISSING}`,
    `- Qualifikation: ${MISSING}`,
    `- Methode: ${MISSING}`,
    '',
  );

  // 3.7 Werte.
  push('## Werte', '');
  const lastYear = year(block.lastMonth);
  if (block.switchMonth === null) {
    push(
      `- Umstellungsmonat S: ${NOT_KNOWN_WITHOUT_OPEN_YEAR}`,
      `- Restwert R_i: ${NOT_KNOWN_WITHOUT_OPEN_YEAR}`,
      `- Letzter Monat L (einschließlich): ${germanMonth(block.lastMonth)}`,
      `- Jahresbeträge: ${NOT_KNOWN_WITHOUT_OPEN_YEAR}`,
    );
  } else if (monthNumber(block.switchMonth) > monthNumber(block.lastMonth)) {
    push(
      `- Umstellungsmonat S: ${germanMonth(block.switchMonth)}`,
      `- Letzter Monat L (einschließlich): ${germanMonth(block.lastMonth)}`,
      '- Die Restnutzungsdauer endet vor dem Umstellungsmonat; es bleibt kein Restwert zu verteilen und kein Jahresbetrag.',
    );
  } else {
    const months = monthNumber(block.lastMonth) - monthNumber(block.switchMonth) + 1;
    push(
      `- Umstellungsmonat S: ${germanMonth(block.switchMonth)}`,
      `- Letzter Monat L (einschließlich): ${germanMonth(block.lastMonth)}`,
      `- Monatszahl N = L − S + 1: ${months}`,
      `- Wechseljahr: ${switchYear}`,
      // VC-X-154 rule 2 (§59I rule 3.7): the forecast for the switch year, as the release confirms it.
      `- ${forecastStatement(switchYear, block.lastMonth)}`,
      `- Rundung: ${ROUNDING}`,
      `- ${block.state === 'RELEASED' ? 'Jahresbeträge laut AfA-Plan.' : FIGURES_IF_RELEASED}`,
      '',
    );
    if (block.residualValues === null) push(`- Restwert R_i und Jahresbeträge: ${NOT_KNOWN}`);
    else {
      const sy = switchYear as number;
      push('| Teil | Eigentümer | Restwert R_i | Wechseljahr | Jahresbetrag | Letztes Jahr |', '| --- | --- | --- | --- | --- | --- |');
      for (const r of block.residualValues) {
        const full = sy + 1 < lastYear ? money(ownerAmount(r.ownerPartyId, sy + 1)) : 'kein volles Jahr';
        const last = sy < lastYear ? `${lastYear}: ${money(ownerAmount(r.ownerPartyId, lastYear))}` : 'im Wechseljahr';
        push(`| ${r.partKey} | ${nameOf(r.ownerPartyId)} | ${germanAmount(r.amount)} | ${sy}: ${money(ownerAmount(r.ownerPartyId, sy))} | ${full} | ${last} |`);
      }
    }
  }
  push('');

  // 3.8 Freigabe.
  const state = { NOT_RELEASED: 'nicht freigegeben', RELEASED: 'freigegeben', VALUES_CHANGED: 'freigegeben, Werte inzwischen geändert' }[block.state];
  push('## Freigabe', '', `- Stand: ${state}`);
  const released = block.state === 'NOT_RELEASED' ? null : (entry.releasedValues ?? null);
  if (released !== null) {
    const mark = block.state === 'VALUES_CHANGED' ? ' (weicht von den berechneten Werten ab)' : '';
    push(
      `- Gespeicherte Werte${mark}: S ${germanMonth(released.switchMonth)}, L ${germanMonth(released.lastMonth)}, ${residualList(released.residualValues, nameOf)}`,
    );
    if (block.state === 'VALUES_CHANGED')
      push(
        `- Berechnete Werte: S ${block.switchMonth === null ? NOT_KNOWN_WITHOUT_OPEN_YEAR : germanMonth(block.switchMonth)}, L ${germanMonth(block.lastMonth)}, ${block.residualValues === null ? `R_i ${NOT_KNOWN}` : residualList(block.residualValues, nameOf)}`,
      );
  }
  push(
    `- Freigabevermerk: ${entry.releaseNote === null || entry.releaseNote === undefined ? 'keiner' : sheetText(entry.releaseNote)}`,
    '',
    '**Vorlage der Erklärung der Kanzlei (H1c):**',
    '',
  );
  const owners = uniqueOwners(component).map(nameOf).join(', ');
  const objekt = sheetText(propertyDisplayName ?? input.asset.propertyReferenceId);
  const erwerb = acquisition === undefined ? component.acquisitionId : `Vertrag vom ${germanDate(acquisition.contractDate)}`;
  const volumen = block.residualValues === null ? '[…]' : `[${residualList(block.residualValues, nameOf)}]`;
  push(
    `> Für [${objekt}, ${owners}, ${erwerb}] wurde die Prognose für [${switchYear ?? '…'}] unter Einschluss der seit dem Gutachtenstichtag eingetretenen Änderungen geprüft. Erstes für die AfA offenes Jahr [${entry.firstOpenYear ?? '…'}, Grund: …]. Bestätigt werden der erste Monat [${block.switchMonth === null ? '…' : germanMonth(block.switchMonth)}], das noch verfügbare Volumen ${volumen} und der letzte Monat einschließlich [${germanMonth(block.lastMonth)}]. Die AfA der Vorjahre ist abgestimmt. Abweichungen und Vorbehalte […]. Eintragsblatt [Version ${ENTRY_SHEET_VERSION}, SHA-256 siehe Begleitangabe]. Datum, Funktion und Form der Bestätigung […].`,
    '',
  );

  // 3.9 Beizufügen.
  push('## Beizufügen', '', ...ATTACHMENTS.map((a) => `- ${a}`));
  return `${lines.join('\n')}\n`;
}

const residualList = (values: readonly Pick<ReleaseValue, 'ownerPartyId' | 'amount'>[], nameOf: (p: string | null) => string) =>
  values.map((v) => `R ${nameOf(v.ownerPartyId)} ${germanAmount(v.amount)}`).join('; ');

/**
 * The purchase component as the schedule derives it once `entry` is released with the values of `block` (VC-X-111 rule 3:
 * the values the client copies from the block); `undefined` while `S` or `R_i` is not known.
 */
function asReleased(base: Omit<EntrySheetInput, 'propertyDisplayName'>, entry: ShorterUsefulLife, block: ReleaseBlockView, registry: RuleRegistry) {
  if (block.switchMonth === null || block.residualValues === null) return undefined;
  const released: ShorterUsefulLife = {
    ...entry,
    reviewState: 'ADVISOR_CONFIRMED',
    releasedValues: { switchMonth: block.switchMonth, lastMonth: block.lastMonth, residualValues: block.residualValues, switchYearForecast: true },
  };
  const asset = { ...base.asset, shorterUsefulLives: base.asset.shorterUsefulLives.map((e) => (e === entry ? released : e)) };
  const schedule = deriveSchedule({ ...base, asset, from: RANGE_MIN_YEAR, to: RANGE_MAX_YEAR, ownerPartyId: null }, registry);
  return schedule.components.find((c): c is ScheduleComponent => c.kind === 'ACQUISITION' && c.acquisitionId === entry.acquisitionId);
}

/** §59K edge case 9: the purchase component with its closed years at `1/n` from the start, and with them at the band rate. */
interface ClosedSeriesView {
  readonly throughYear: number;
  readonly reciprocal: ScheduleComponent;
  readonly band: ScheduleComponent;
}

/**
 * §59K edge case 9 (VC-X-160; Entscheidung des Projektinhabers, 2026-12-29, B6: „dasselbe Blatt“): for an entry from the
 * start (Stichtag and document in or before the first year) with a first open year after it, the schedule's own two
 * series through `O − 1`: the entry without a declared AfA (its closed years then show the `1/n` series) and the purchase
 * without the entry (the band-rate series from `F`). Computes no amount of its own; `null` for any other entry.
 */
function closedSeriesOf(
  base: Omit<EntrySheetInput, 'propertyDisplayName'>,
  entry: ShorterUsefulLife,
  component: ScheduleComponent,
  block: ReleaseBlockView,
  registry: RuleRegistry,
): ClosedSeriesView | null {
  const first = component.start === null ? null : year(component.start.month);
  const valuation = entry.evidence.valuationDate ?? null;
  if (first === null || valuation === null || block.switchMonth === null) return null;
  if (year(valuation) > first || year(entry.evidence.date) > first || year(block.switchMonth) <= first) return null;
  const derived = (lives: readonly ShorterUsefulLife[]) =>
    deriveSchedule(
      { ...base, asset: { ...base.asset, shorterUsefulLives: lives }, from: RANGE_MIN_YEAR, to: RANGE_MAX_YEAR, ownerPartyId: null },
      registry,
    ).components.find((c): c is ScheduleComponent => c.kind === 'ACQUISITION' && c.acquisitionId === entry.acquisitionId);
  const others = base.asset.shorterUsefulLives.filter((e) => e !== entry);
  const reciprocal = derived([...others, { ...entry, declaredAfa: [], releasedValues: null }]);
  const band = derived(others);
  return reciprocal === undefined || band === undefined ? null : { throughYear: year(block.switchMonth) - 1, reciprocal, band };
}

/** The component's owners in their order, each once (an owner with two tenures is one part). */
function uniqueOwners(component: ScheduleComponent): string[] {
  return [...new Set(component.owners.map((o) => o.ownerPartyId))];
}

/** DE's AfA of the owner through `throughYear`: the sum of the schedule's shown yearly amounts; `null` if one is not known. */
function computedThrough(component: ScheduleComponent, partyId: string, throughYear: number): Money | null {
  let sum: Money | null = null;
  for (const y of component.years) {
    if (y.year > throughYear) continue;
    const o = y.owners.find((w) => w.ownerPartyId === partyId);
    if (o === undefined) continue;
    if (o.amount === null) return null;
    sum = sum === null ? o.amount : sum.add(o.amount);
  }
  return sum ?? Money.zero('EUR');
}
