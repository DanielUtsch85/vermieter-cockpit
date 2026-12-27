import type { ReactNode } from 'react';
import type { TaxYearDto } from '../../api/tax-years';
import { areaPath, AREAS, depositPath, loanPath, transactionPath } from '../../routing';
import { DateText, MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import { ClassifyItem } from './ClassifyItem';
import { hinweisOf } from './Hinweise';
import { dateSourceText, detailKeyText, flagSentence, flagText, originText, reviewStateText, sourceTypeText, treatmentText } from './tax-labels';

/**
 * An item of the tax-year view and the flags of an item or of the year (taxation.md amendment of 2026-12-25, VC-X-131
 * rule 6): every field as sent, nothing computed. A flag shows its German text where the cockpit has one, else its code
 * with „Hinweis von DE“, and its `details` as given; never an invented explanation.
 */

export type TaxYearItemDto = TaxYearDto['notInView']['items'][number];
export type TaxFlagDto = TaxYearDto['flags'][number];

const isMoney = (value: unknown): value is { readonly amount: string; readonly currency: string } =>
  typeof value === 'object' &&
  value !== null &&
  Object.keys(value).length === 2 &&
  typeof (value as { amount?: unknown }).amount === 'string' &&
  typeof (value as { currency?: unknown }).currency === 'string';

/** A value of `details` as given: Money formatted (never re-computed), a list or an object as its JSON text. */
function DetailValue({ value }: { readonly value: unknown }) {
  if (isMoney(value)) return <MoneyText money={value} />;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return <span className="break-all">{String(value)}</span>;
  return <code className="break-all font-mono text-label">{JSON.stringify(value)}</code>;
}

/** A flag's `details` as given (rule 6); keys in words only where the amendment names them. */
export function FlagDetails({ code, details }: { readonly code: string; readonly details: unknown }) {
  if (details === undefined || details === null) return null;
  if (typeof details !== 'object' || Array.isArray(details)) {
    return (
      <p className="text-label">
        <DetailValue value={details} />
      </p>
    );
  }
  const entries = Object.entries(details as Record<string, unknown>);
  if (entries.length === 0) return null;
  return (
    <dl className="grid gap-x-3 text-label sm:grid-cols-[12rem_1fr]">
      {entries.map(([key, value]) => (
        <div key={key} className="contents">
          <dt className="text-muted">{detailKeyText(code, key)}</dt>
          <dd className="min-w-0">
            <DetailValue value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** §58D's flag on interest of a multi-entry `PURCHASE_PRICE` set: its tax confirmation stays in „Finanzierung“ (question 6). */
const TO_VERIFY = 'LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY';

function loanIdOf(details: unknown): string | undefined {
  const loanId = typeof details === 'object' && details !== null ? (details as { readonly loanId?: unknown }).loanId : undefined;
  return typeof loanId === 'string' && loanId !== '' ? loanId : undefined;
}

/** One flag: its text or its code with „Hinweis von DE“, an item flag's level, and its details. */
export function FlagEntry({ flag, realmId }: { readonly flag: TaxFlagDto & { readonly level?: string }; readonly realmId?: string }) {
  const text = flagText(flag.code);
  const sentence = flagSentence(flag.code);
  // VC-X-131 code PR 3 (rules 6 and 9): the §6.11 text where it applies, with the code; its details stay shown as given.
  const hinweis = realmId === undefined ? undefined : hinweisOf(flag, realmId);
  const loanId = flag.code === TO_VERIFY && realmId !== undefined ? loanIdOf(flag.details) : undefined;
  return (
    <li className="flex flex-col gap-1">
      <p>
        {hinweis !== undefined ? (
          <code className="font-mono text-label text-muted">{flag.code}</code>
        ) : text === undefined ? (
          <>
            <IdText id={flag.code} /> <span>Hinweis von DE</span>
          </>
        ) : (
          <>
            <span className="font-semibold">{text}</span> <code className="font-mono text-label text-muted">{flag.code}</code>
          </>
        )}
        {flag.level === 'OPEN' && <span className="text-label"> (offen)</span>}
        {flag.level === 'INFORMATIVE' && <span className="text-label"> (Information)</span>}
      </p>
      {sentence !== undefined && <p>{sentence}</p>}
      {hinweis !== undefined && <div className="flex flex-col gap-1">{hinweis}</div>}
      <FlagDetails code={flag.code} details={flag.details} />
      {loanId !== undefined && realmId !== undefined && (
        <Link href={loanPath(realmId, loanId, 'zuordnung')}>Zur steuerlichen Bestätigung der Zuordnung in „Finanzierung“</Link>
      )}
    </li>
  );
}

const weg = AREAS.find((area) => area.id === 'weg');

/** Rule 6: the source with a link to its area (a booking, a deposit, the WEG area for a WEG source). */
function SourceText({ item, realmId }: { readonly item: TaxYearItemDto; readonly realmId: string }) {
  const label = sourceTypeText(item.sourceType);
  if (item.sourceType === 'TRANSACTION_SPLIT' && item.transactionId !== null) return <Link href={transactionPath(realmId, item.transactionId)}>{label}</Link>;
  if (item.sourceType === 'DEPOSIT_CLOSING') return <Link href={depositPath(realmId, item.sourceId)}>{label}</Link>;
  if (item.sourceType.startsWith('WEG_') && weg !== undefined) return <Link href={areaPath(realmId, weg)}>{label}</Link>;
  return <span>{label}</span>;
}

const ruleText = (rule: { readonly ruleCode: string; readonly version: number } | null): string =>
  rule === null ? 'keine' : `${rule.ruleCode}, Version ${rule.version}`;

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col sm:flex-row sm:gap-3">
      <dt className="text-label text-muted sm:w-48 sm:shrink-0">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** One item (rule 6); the owner's `share` at the owner level. */
export function ItemCard({ item, realmId, ownerLevel }: { readonly item: TaxYearItemDto; readonly realmId: string; readonly ownerLevel: boolean }) {
  const attribution = item.attribution;
  return (
    <li className="rounded-card border border-border bg-surface p-3">
      <dl className="flex flex-col gap-1">
        <Field label="Datum">
          <DateText value={item.date} /> <span className="text-label text-muted">({dateSourceText(item.dateSource)})</span>
        </Field>
        <Field label="Quelle">
          <SourceText item={item} realmId={realmId} />
        </Field>
        <Field label="Betrag">
          <MoneyText money={item.amount} {...(item.direction === null ? {} : { direction: item.direction })} />
        </Field>
        <Field label="Betrag in der Zeile">
          <MoneyText money={item.lineAmount} missing="keiner" />
        </Field>
        <Field label="Behandlung">{treatmentText(item.treatment)}</Field>
        <Field label="Stand">{reviewStateText(item.reviewState)}</Field>
        <Field label="Herkunft">{originText(item.origin)}</Field>
        <Field label="Regel">{ruleText(item.rule)}</Field>
        {attribution !== null && (
          <Field label="Zuordnung zum Jahr">
            {attribution.proposedYear}, {ruleText(attribution.rule)}
            {attribution.overridden && ', überschrieben'}
          </Field>
        )}
        {item.distribution !== null && (
          <Field label="Anteil dieses Jahres (§ 82b EStDV)">
            <MoneyText money={item.distribution.yearAmount} />
          </Field>
        )}
        {ownerLevel && (
          <Field label="Anteil des Eigentümers">
            {item.share === null ? (
              <span className="text-muted">keiner</span>
            ) : (
              <>
                {item.share.share} · <MoneyText money={item.share.amount} />
              </>
            )}
          </Field>
        )}
      </dl>
      {item.flags.length > 0 && (
        <ul aria-label="Hinweise zum Posten" className="mt-2 flex flex-col gap-2">
          {item.flags.map((flag, i) => (
            <FlagEntry key={`${flag.code}-${i}`} flag={flag} realmId={realmId} />
          ))}
        </ul>
      )}
      <ClassifyItem item={item} />
    </li>
  );
}

/** A list of items, „keine“ when empty (rule 2: never 0,00 €). */
export function ItemList({
  items,
  realmId,
  ownerLevel,
  label,
}: {
  readonly items: readonly TaxYearItemDto[];
  readonly realmId: string;
  readonly ownerLevel: boolean;
  readonly label: string;
}) {
  if (items.length === 0) return <p className="text-muted">keine</p>;
  return (
    <ul aria-label={label} className="flex flex-col gap-2">
      {items.map((item, i) => (
        <ItemCard key={`${item.sourceType}-${item.sourceId}-${item.sourcePosition ?? ''}-${i}`} item={item} realmId={realmId} ownerLevel={ownerLevel} />
      ))}
    </ul>
  );
}
