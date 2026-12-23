import type { ReactNode } from 'react';
import { ApiError } from '../../api/errors';
import type { SecurityDepositDto } from '../../api/security-deposits';
import type { MoneyValue } from '../../format/money';
import { DateText, MoneyText, TimestampText } from '../format';
import { DataRow, NOT_AVAILABLE, OptionalText } from '../financing/form-parts';
import { IdText } from '../IdText';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { cashKindText, depositClosingReasonText, depositRowState, depositStatusLabel, expectedSourceText, flagText } from './deposit-labels';
import { Badge } from '../Badge';
import { accountName, tenantText, type DepositNames } from './names';

/**
 * One security deposit (api-design.md §47 amendment of 2026-12-23, VC-X-125 rule 3): Beträge with their sources, the
 * Zahlungen linked to their bookings, every flag, the Abschluss, the comparison with MRE on request, the technical data.
 * Every amount is the backend's (ui-guide §12: nothing computed here); a negative Gehalten is shown as it is (edge case 3).
 */
export function DepositDetailView(props: {
  readonly deposit: SecurityDepositDto;
  readonly names: DepositNames;
  readonly transactionHref: (transactionId: string) => string;
  readonly tenantHref: string;
  /** The read with `?checkMre=true`; undefined until „Mit MRE vergleichen“ is pressed. */
  readonly comparison: Loadable<SecurityDepositDto> | undefined;
  readonly onCompare: () => void;
  readonly children?: ReactNode;
}) {
  const { deposit, names } = props;
  const fromBookings = (money: MoneyValue | null) => (
    <>
      <MoneyText money={money} /> {money !== null && <span className="text-label text-muted">aus bestätigten Buchungen</span>}
    </>
  );
  return (
    <>
      <section aria-labelledby="kaution-status" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-6">
        <h2 id="kaution-status" className="text-section font-semibold">
          {`Kaution von ${tenantText(names, deposit.mreTenantId)}`}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Badge label={depositRowState(deposit)} />
          <Badge label={depositStatusLabel(deposit.status)} />
        </div>
        <p>
          <Link href={props.tenantHref}>Zum Mieter</Link>
        </p>
        {deposit.status === 'VOID' && (
          <Notice tone="info">
            <p>{`Ungültig gesetzt${deposit.voidReason === null ? '' : `, Grund: ${deposit.voidReason}`}. Eine ungültige Kaution zählt nirgends mehr.`}</p>
          </Notice>
        )}
      </section>
      <section aria-labelledby="kaution-betraege" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-6">
        <h2 id="kaution-betraege" className="text-section font-semibold">
          Beträge
        </h2>
        <dl className="divide-y divide-border">
          <DataRow label="Erwartet">
            <MoneyText money={deposit.expectedAmount} /> <span className="text-label text-muted">{expectedSourceText(deposit.expectedAmountSource)}</span>
          </DataRow>
          <DataRow label="Erhalten">{fromBookings(deposit.received)}</DataRow>
          <DataRow label="Zinsen gutgeschrieben">{fromBookings(deposit.interestCredited)}</DataRow>
          <DataRow label="Zurückgezahlt">{fromBookings(deposit.returned)}</DataRow>
          <DataRow label="Noch offen">{fromBookings(deposit.outstanding)}</DataRow>
          <DataRow label="Gehalten">{fromBookings(deposit.held)}</DataRow>
          <DataRow label="Kautionskonto">
            {deposit.holdingFinancialAccountId === null ? (
              <span className="text-muted">Keins</span>
            ) : (
              <IdText id={deposit.holdingFinancialAccountId} name={accountName(names, deposit.holdingFinancialAccountId)} />
            )}
          </DataRow>
          <DataRow label="Verzinst">{deposit.interestBearing ? 'Ja' : 'Nein'}</DataRow>
          <DataRow label="Notizen">
            <OptionalText value={deposit.notes} />
          </DataRow>
        </dl>
      </section>
      <Payments deposit={deposit} names={names} transactionHref={props.transactionHref} />
      <Flags deposit={deposit} transactionHref={props.transactionHref} />
      {deposit.closing !== null && (
        <section aria-labelledby="kaution-abschluss" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-6">
          <h2 id="kaution-abschluss" className="text-section font-semibold">
            Abschluss
          </h2>
          <dl className="divide-y divide-border">
            <DataRow label="Abschlusstag">
              <DateText value={deposit.closing.closingDate} />
            </DataRow>
            <DataRow label="Grund">{depositClosingReasonText(deposit.closing.reason)}</DataRow>
            <DataRow label="Bemerkung">
              <OptionalText value={deposit.closing.closingNote} />
            </DataRow>
            <DataRow label="Gehalten beim Abschluss">
              <MoneyText money={deposit.closing.heldAtClosing} />
            </DataRow>
            <DataRow label="Einbehalten">
              <MoneyText money={deposit.closing.retainedAmount} missing="Keine Angabe" />
            </DataRow>
          </dl>
        </section>
      )}
      {props.children}
      <Comparison deposit={deposit} comparison={props.comparison} onCompare={props.onCompare} />
      <details className="rounded-card border border-border bg-surface p-6">
        <summary className="font-semibold">Technische Angaben</summary>
        <dl className="mt-2 divide-y divide-border">
          <DataRow label="Kautions-ID">
            <IdText id={deposit.securityDepositId} />
          </DataRow>
          <DataRow label="Mieter-ID (MRE)">
            <IdText id={deposit.mreTenantId} />
          </DataRow>
          <DataRow label="Version">
            <span className="tabular-nums">{deposit.version}</span>
          </DataRow>
          <DataRow label="Angelegt">
            <TimestampText value={deposit.createdAt} />
          </DataRow>
          {deposit.voidedAt !== null && (
            <DataRow label="Ungültig gesetzt">
              <TimestampText value={deposit.voidedAt} />
            </DataRow>
          )}
        </dl>
      </details>
    </>
  );
}

function Payments(props: { readonly deposit: SecurityDepositDto; readonly names: DepositNames; readonly transactionHref: (id: string) => string }) {
  const cash = props.deposit.cash ?? [];
  return (
    <section aria-labelledby="kaution-zahlungen" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-6">
      <h2 id="kaution-zahlungen" className="text-section font-semibold">
        Zahlungen
      </h2>
      {cash.length === 0 ? (
        <p className="text-muted">Noch keine bestätigte Buchung zu dieser Kaution.</p>
      ) : (
        <ul aria-label="Zahlungen zur Kaution" className="divide-y divide-border">
          {cash.map((row, index) => (
            <li key={`${row.transactionId}-${row.kind}-${index}`} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              <span className="flex flex-wrap gap-2">
                <DateText value={row.bookingDate} />
                <span>{cashKindText(row.kind)}</span>
                <IdText id={row.financialAccountId} name={accountName(props.names, row.financialAccountId)} />
              </span>
              <span className="flex flex-wrap items-baseline gap-2">
                <MoneyText money={row.amount} />
                <Link href={props.transactionHref(row.transactionId)}>Buchung öffnen</Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const transactionIdsOf = (details: Readonly<Record<string, unknown>> | undefined): readonly string[] => {
  const value = details?.['transactionIds'];
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
};

/** Every flag with its text and details; the bookings it names linked (rule 3: none hidden). */
function Flags(props: { readonly deposit: SecurityDepositDto; readonly transactionHref: (id: string) => string }) {
  const { flags } = props.deposit;
  return (
    <section aria-labelledby="kaution-hinweise" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-6">
      <h2 id="kaution-hinweise" className="text-section font-semibold">
        Hinweise
      </h2>
      {flags.length === 0 ? (
        <p className="text-muted">Keine Hinweise.</p>
      ) : (
        <ul aria-label="Hinweise zur Kaution" className="flex flex-col gap-2">
          {flags.map((flag, index) => {
            const details = flag.details as Readonly<Record<string, unknown>> | undefined;
            const ids = transactionIdsOf(details);
            return (
              <li key={`${flag.code}-${index}`}>
                <Notice tone="warning">
                  <p>{flagText(flag.code, details)}</p>
                  {ids.length > 0 && (
                    <ul className="mt-1 flex flex-wrap gap-x-4">
                      {ids.map((id) => (
                        <li key={id}>
                          <Link href={props.transactionHref(id)}>{`Buchung ${id.slice(0, 8)}`}</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Notice>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** „Mit MRE vergleichen“ (rule 3, decided question 3): read only on request, a comparison and never a proof of payment. */
function Comparison(props: {
  readonly deposit: SecurityDepositDto;
  readonly comparison: Loadable<SecurityDepositDto> | undefined;
  readonly onCompare: () => void;
}) {
  const { comparison } = props;
  return (
    <section aria-labelledby="kaution-mre" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-6">
      <h2 id="kaution-mre" className="text-section font-semibold">
        Vergleich mit MRE
      </h2>
      {comparison === undefined ? (
        <div>
          <button type="button" className={secondaryButtonClass} onClick={props.onCompare}>
            Mit MRE vergleichen
          </button>
        </div>
      ) : comparison.status === 'pending' ? (
        <LoadingState label="MRE wird gelesen …" />
      ) : comparison.status === 'error' ? (
        <ReadProblem error={comparison.error} onRetry={props.onCompare} />
      ) : (
        <>
          <ComparisonRows deposit={comparison.data} />
          <div>
            <button type="button" className={secondaryButtonClass} onClick={props.onCompare}>
              Erneut vergleichen
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function ComparisonRows({ deposit }: { readonly deposit: SecurityDepositDto }) {
  const unavailable = deposit.flags.some((f) => f.code === 'MRE_UNAVAILABLE');
  const mre = deposit.mre ?? null;
  return (
    <>
      {unavailable && <Notice tone="warning">MRE ist gerade nicht erreichbar.</Notice>}
      <dl className="divide-y divide-border">
        <DataRow label="Kaution laut MRE">
          {mre === null ? <span className="text-muted">{NOT_AVAILABLE}</span> : <MoneyText money={mre.guaranty} missing="Keine Angabe" />}
          {' · in DE erwartet '}
          <MoneyText money={deposit.expectedAmount} />
        </DataRow>
        <DataRow label="Rückzahlung laut MRE">
          {mre === null ? <span className="text-muted">{NOT_AVAILABLE}</span> : <MoneyText money={mre.guarantyPayback} missing="Keine Angabe" />}
          {' · in DE zurückgezahlt '}
          <MoneyText money={deposit.returned} />
        </DataRow>
      </dl>
      <p className="text-label text-muted">Ein Vergleich, kein Zahlungsnachweis.</p>
    </>
  );
}

/** A deposit that cannot be read: `404` its own text (another Realm's id is `404`, never shown). */
export function DepositReadProblem(props: { readonly error: unknown; readonly listHref: string; readonly onRetry: () => void }) {
  if (props.error instanceof ApiError && props.error.status === 404) {
    return (
      <Notice tone="warning">
        <p>Diese Kaution gibt es in diesem Bestand nicht.</p>
        <Link href={props.listHref}>Zu den Kautionen</Link>
      </Notice>
    );
  }
  return <ReadProblem error={props.error} onRetry={props.onRetry} />;
}
