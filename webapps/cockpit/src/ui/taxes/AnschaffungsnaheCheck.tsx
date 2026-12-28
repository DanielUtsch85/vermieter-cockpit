import type { ReactNode } from 'react';
import type { AnschaffungsnaheCheckDto } from '../../api/tax-years';
import { taxYearPath } from '../../routing';
import { DateText, MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import { ClassifyItem } from './ClassifyItem';
import {
  anschaffungsnaheExcludedText,
  CAPITALIZED_NOT_LINKED_TEXT,
  COUNTS_SEVERAL_ACQUISITIONS_TEXT,
  notItemizedLines,
  NotItemizedHinweis,
  percentText,
} from './Hinweise';
import { TaxCommandsProvider, type TaxCommands } from './tax-commands';
import { checkStatusText, exclusionReasonText, reviewStateText, sourceTypeText, taxCategoryText, treatmentText } from './tax-labels';
import { FlagDetails, FlagEntry } from './TaxItems';

/**
 * The 15 % check of an Acquisition under „Steuern“ (`…/steuern/erwerbe/{acquisitionId}`; taxation.md amendment of
 * 2026-12-25, VC-X-131 rule 9, decided question 8; code PR 3): status, window, `percentOfBasis` and
 * `percentOfBasisUpper` as given, `threshold`, `sum`, the sources, the unclassified and undetermined entries (with the
 * unlinked `CAPITALIZED` sources of VC-X-138 under „Unbestimmt“, with Teil 2's `COUNTS_SEVERAL_ACQUISITIONS`, and the
 * sources classed `EXCLUDED` under „Nicht gezählt“ with their reason), `affectedYears`, `final` with its reasons, and the
 * §6.11 texts for the codes they cover (Hinweise.tsx). Every value is a field of the answer: the percentage, the
 * remaining amount and every sum are never computed in the browser. Never an AfA figure.
 */

export type CheckEntryDto = AnschaffungsnaheCheckDto['sources'][number];
type CheckFlagDto = AnschaffungsnaheCheckDto['flags'][number];

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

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

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col sm:flex-row sm:gap-3">
      <dt className="text-label text-muted sm:w-56 sm:shrink-0">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** A code without a text: the code and „Hinweis von DE“ (rule 6). */
const Unworded = ({ code }: { readonly code: string }) => (
  <>
    <IdText id={code} /> <span>Hinweis von DE</span>
  </>
);

/** The reasons with a §6.11 text (`CAPITALIZED_NOT_LINKED`; VC-X-138 Teil 2: `COUNTS_SEVERAL_ACQUISITIONS`). */
const REASON_TEXTS: Readonly<Record<string, string>> = {
  CAPITALIZED_NOT_LINKED: CAPITALIZED_NOT_LINKED_TEXT,
  COUNTS_SEVERAL_ACQUISITIONS: COUNTS_SEVERAL_ACQUISITIONS_TEXT,
};

/**
 * A reason with its code and its §6.11 text; `ANSCHAFFUNGSNAHE_EXCLUDED` with the word of the entry's stored
 * `exclusionReason` as {Grund} (VC-X-138 Teil 2); any other code, or that one without its reason, unworded.
 */
function Reason({ code, exclusionReason }: { readonly code: string; readonly exclusionReason?: string | undefined }) {
  const text =
    code === 'ANSCHAFFUNGSNAHE_EXCLUDED'
      ? exclusionReason === undefined
        ? undefined
        : anschaffungsnaheExcludedText(exclusionReasonText(exclusionReason))
      : REASON_TEXTS[code];
  if (text === undefined) return <Unworded code={code} />;
  return (
    <>
      <code className="font-mono text-label text-muted">{code}</code> <span>{text}</span>
    </>
  );
}

const Percent = ({ value }: { readonly value: string | null }) =>
  value === null ? <span className="text-muted">Nicht verfügbar</span> : <>{percentText(value)} %</>;

/** One entry of a list of the check: every field as sent, its flags with their §6.11 text where one applies. */
function EntryCard({ entry, realmId }: { readonly entry: CheckEntryDto; readonly realmId: string }) {
  return (
    <li className="rounded-card border border-border bg-surface p-3">
      <dl className="flex flex-col gap-1">
        <Field label="Datum">
          <DateText value={entry.date} /> <span className="text-label text-muted">(Steuerjahr {entry.taxYear})</span>
        </Field>
        <Field label="Quelle">
          {sourceTypeText(entry.sourceType)} <IdText id={entry.sourceId} />
          {entry.sourcePosition !== null && `, Position ${entry.sourcePosition}`}
          {entry.account !== undefined && ` (${entry.account})`}
        </Field>
        <Field label="Betrag">
          <MoneyText money={entry.amountUsed} />
        </Field>
        {entry.inWindow !== null && (
          <Field label="Im Zeitraum">
            <MoneyText money={entry.inWindow.lower} />
            {entry.inWindow.upper.amount !== entry.inWindow.lower.amount && (
              <>
                {' bis '}
                <MoneyText money={entry.inWindow.upper} />
              </>
            )}
          </Field>
        )}
        <Field label="Kategorie">{taxCategoryText(entry.taxCategory)}</Field>
        <Field label="Behandlung">{treatmentText(entry.treatment)}</Field>
        <Field label="Stand">{reviewStateText(entry.reviewState)}</Field>
        {entry.reason !== null && (
          <Field label="Grund">
            <Reason code={entry.reason} exclusionReason={entry.exclusionReason} />
          </Field>
        )}
      </dl>
      {entry.flags.length > 0 && (
        <ul aria-label="Hinweise zum Eintrag" className="mt-2 flex flex-col gap-2">
          {entry.flags.map((flag, i) => (
            <FlagEntry key={`${flag.code}-${i}`} flag={flag} realmId={realmId} />
          ))}
        </ul>
      )}
      <ClassifyItem item={entry} />
    </li>
  );
}

function Entries({ entries, realmId, label }: { readonly entries: readonly CheckEntryDto[]; readonly realmId: string; readonly label: string }) {
  if (entries.length === 0) return <p className="text-muted">keine</p>;
  return (
    <ul aria-label={label} className="flex flex-col gap-2">
      {entries.map((entry, i) => (
        <EntryCard key={`${entry.sourceType}-${entry.sourceId}-${entry.sourcePosition ?? ''}-${i}`} entry={entry} realmId={realmId} />
      ))}
    </ul>
  );
}

/** `NOT_FINAL`: „Vorläufig“ with each reason; `HAUSGELD_LINE_NOT_ITEMIZED` with its §6.11 text and the positions. */
function State({ check, realmId }: { readonly check: AnschaffungsnaheCheckDto; readonly realmId: string }) {
  if (check.final) {
    return (
      <div className="flex flex-col gap-1">
        <p className="font-semibold">Keine offenen Punkte nach den Regeln von DE</p>
        <p>Das ist keine steuerliche Prüfung.</p>
      </div>
    );
  }
  const notFinal = check.flags.find((flag) => flag.code === 'NOT_FINAL');
  const details = record(notFinal?.details);
  const reasons = Array.isArray(details?.reasons) ? details.reasons.filter((r): r is string => typeof r === 'string') : [];
  return (
    <div className="flex flex-col gap-2">
      <p className="font-semibold">Vorläufig</p>
      {reasons.length > 0 && (
        <ul aria-label="Gründe" className="flex flex-col gap-2">
          {reasons.map((reason) => (
            <li key={reason}>
              {reason === 'HAUSGELD_LINE_NOT_ITEMIZED' ? (
                <>
                  <code className="font-mono text-label text-muted">{reason}</code>
                  <NotItemizedHinweis realmId={realmId} lines={notItemizedLines(check.flags)} />
                </>
              ) : (
                <Reason code={reason} />
              )}
            </li>
          ))}
        </ul>
      )}
      {typeof details?.note === 'string' && <p className="text-label">{details.note}</p>}
    </div>
  );
}

/** The check's flags other than `NOT_FINAL` (shown by State); an unjudged line's `PREDECESSOR_CLASSIFIED` below its flag. */
function CheckFlags({ flags, realmId }: { readonly flags: readonly CheckFlagDto[]; readonly realmId: string }) {
  const shown = flags.filter((flag) => flag.code !== 'NOT_FINAL');
  if (shown.length === 0) return <p className="text-muted">keine</p>;
  return (
    <ul aria-label="Hinweise der Prüfung" className="flex flex-col gap-3">
      {shown.map((flag, i) => {
        const lines = flag.code === 'WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED' ? record(flag.details)?.lines : undefined;
        const lineFlags = (Array.isArray(lines) ? lines : []).flatMap((line) => {
          const flagsOfLine = record(line)?.flags;
          return Array.isArray(flagsOfLine)
            ? flagsOfLine.map(record).filter((f): f is Record<string, unknown> => f !== undefined && typeof f.code === 'string')
            : [];
        });
        return (
          <li key={`${flag.code}-${i}`} className="flex flex-col gap-2">
            <ul className="flex flex-col gap-2">
              <FlagEntry flag={flag} realmId={realmId} />
            </ul>
            {lineFlags.length > 0 && (
              <ul aria-label="Hinweise zu den Positionen" className="ml-4 flex flex-col gap-2">
                {lineFlags.map((f, j) => (
                  <FlagEntry key={`${String(f.code)}-${j}`} flag={{ code: String(f.code), details: f.details }} realmId={realmId} />
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function AnschaffungsnaheCheckPage({
  check,
  realmId,
  propertyName,
  commands,
}: {
  readonly check: AnschaffungsnaheCheckDto;
  readonly realmId: string;
  readonly propertyName: string;
  /** Code PR 2's „Einordnen“ on each entry (rule 7); without them the check is read only. */
  readonly commands?: TaxCommands;
}) {
  return (
    <TaxCommandsProvider value={commands}>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <p className="font-semibold">{propertyName}</p>
          <p>
            Erwerb <IdText id={check.acquisitionId} />
          </p>
        </header>
        <Section id="pruefung-ergebnis" title="Ergebnis der Prüfung">
          <dl className="flex flex-col gap-1">
            <Field label="Stand">{checkStatusText(check.status) ?? <Unworded code={check.status} />}</Field>
            {check.notComputableReason !== null && (
              <Field label="Nicht berechenbar, weil">
                <Unworded code={check.notComputableReason} />
              </Field>
            )}
            <Field label="Übergang">
              <DateText value={check.transferDate} />
            </Field>
            <Field label="Zeitraum">
              {check.window === null ? (
                <span className="text-muted">Nicht verfügbar</span>
              ) : (
                <>
                  <DateText value={check.window.from} /> bis <DateText value={check.window.until} />
                </>
              )}
            </Field>
            <Field label="Anteil an der Vergleichsbasis">
              <Percent value={check.percentOfBasis} />
              {check.percentOfBasisUpper !== null && check.percentOfBasisUpper !== check.percentOfBasis && (
                <>
                  {' bis '}
                  <Percent value={check.percentOfBasisUpper} />
                </>
              )}
            </Field>
            <Field label="Grenze">
              {check.thresholdPercent === null ? null : `${check.thresholdPercent} %: `}
              <MoneyText money={check.threshold} />
              {check.thresholdWithUnclassified !== null && (
                <>
                  {', mit nicht eingeordneten Kosten '}
                  <MoneyText money={check.thresholdWithUnclassified} />
                </>
              )}
            </Field>
            <Field label="Summe">
              <MoneyText money={check.sum} />
              {check.sumUpper.amount !== check.sum.amount && (
                <>
                  {' bis '}
                  <MoneyText money={check.sumUpper} />
                </>
              )}
            </Field>
            {check.acquiredShare !== '1/1' && (
              <Field label={`Erworbener Anteil ${check.acquiredShare}`}>
                <MoneyText money={check.attributableAmount} />
                {check.attributableAmountUpper.amount !== check.attributableAmount.amount && (
                  <>
                    {' bis '}
                    <MoneyText money={check.attributableAmountUpper} />
                  </>
                )}
              </Field>
            )}
            <Field label="Betroffene Steuerjahre">
              {check.affectedYears === null || check.affectedYears.length === 0 ? (
                <span className="text-muted">keine</span>
              ) : (
                <span className="flex flex-wrap gap-x-3">
                  {check.affectedYears.map((year) => (
                    <Link key={year} href={taxYearPath(realmId, check.propertyReferenceId, year)}>
                      {String(year)}
                    </Link>
                  ))}
                </span>
              )}
            </Field>
          </dl>
          <State check={check} realmId={realmId} />
        </Section>
        <Section id="pruefung-hinweise" title="Hinweise">
          <CheckFlags flags={check.flags} realmId={realmId} />
        </Section>
        <Section id="pruefung-quellen" title="Gezählte Quellen">
          <Entries entries={check.sources} realmId={realmId} label="Gezählte Quellen" />
        </Section>
        <Section id="pruefung-nicht-eingeordnet" title="Nicht eingeordnet">
          <Entries entries={check.unclassified} realmId={realmId} label="Nicht eingeordnet" />
        </Section>
        <Section id="pruefung-unbestimmt" title="Unbestimmt">
          <Entries entries={[...check.undetermined, ...check.unlinkedCapitalized]} realmId={realmId} label="Unbestimmt" />
        </Section>
        <Section id="pruefung-nicht-gezaehlt" title="Nicht gezählt">
          <Entries entries={check.excluded} realmId={realmId} label="Nicht gezählt" />
        </Section>
        {check.outsideSearchRange.length > 0 && (
          <Section id="pruefung-ausserhalb" title="Außerhalb des Suchzeitraums">
            <Entries entries={check.outsideSearchRange} realmId={realmId} label="Außerhalb des Suchzeitraums" />
          </Section>
        )}
        {check.basis !== null && check.basis !== undefined && (
          <Section id="pruefung-basis" title="Vergleichsbasis">
            <FlagDetails code="BASIS" details={check.basis} />
          </Section>
        )}
      </div>
    </TaxCommandsProvider>
  );
}
