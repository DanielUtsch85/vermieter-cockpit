import { useState, type ReactNode } from 'react';
import { ifMatchForVersion } from '../../api/client';
import { WithDraftBase } from '../forms/draft-base';
import type { AcquisitionCostDto, AcquisitionPaymentDto, AcquisitionPaymentsDto } from '../../api/acquisition-costs';
import type { AcquisitionDto } from '../../api/acquisitions';
import { Badge } from '../Badge';
import { VoidAction, type VoidLabels } from '../forms/command-parts';
import { DataRow, OptionalText, TextList } from '../forms/form-parts';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { CostCreatePanel, PaymentLinkPanel, type CostCalls } from './CostForms';
import { costCategoryText, costRefusalText, costStatusLabel, dayText, moneyText, notCountingText, paymentStatusLabel, refusalPaymentIds } from './cost-labels';
import { partyText, type AcquisitionNames } from './names';

/**
 * The tab „Kosten und Zahlungen“ (acquisition.md amendment of 2026-12-25, VC-X-128 rule 7; edge cases 5, 6, 10, 11): the
 * price as its own row first, then the costs, then the payment links, each figure as the backend sends it, never summed
 * here (mutation 4). „Kosten erfassen“, „Ungültig setzen“, „Zahlung verknüpfen“ and „Lösen“; a cancelled Acquisition is
 * read-only. Every list is a column of cards, so 390 px never scrolls sideways.
 */

const VOID_COST: VoidLabels = { open: 'Ungültig setzen', confirm: 'Ja, ungültig setzen', sending: 'Wird ungültig gesetzt …', what: 'Nicht ungültig gesetzt' };
const UNLINK: VoidLabels = { open: 'Lösen', confirm: 'Ja, lösen', sending: 'Wird gelöst …', what: 'Nicht gelöst' };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function Card({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <li aria-label={label} className="flex min-w-0 flex-col gap-2 rounded-card border border-border p-4">
      {children}
    </li>
  );
}

/** The payment status as sent; a void cost has none. */
function PaymentStatus({ status }: { readonly status: string | null }) {
  return status === null ? <OptionalText value={null} /> : <Badge label={paymentStatusLabel(status)} />;
}

/** What a payment is for: „Kaufpreis“ or the cost's category. */
const targetText = (payment: AcquisitionPaymentDto, costs: readonly AcquisitionCostDto[]) => {
  if (payment.acquisitionCostId === null) return 'Kaufpreis';
  const cost = costs.find((c) => same(c.costId, payment.acquisitionCostId ?? ''));
  return cost === undefined ? `Kosten ${payment.acquisitionCostId.slice(0, 8)}` : costCategoryText(cost.category);
};

/** Rule 7 and edge case 5: „zählt“ or „zählt nicht“ with the reason, and for a corrected booking its replacement. */
function PaymentCount(props: { readonly payment: AcquisitionPaymentDto; readonly transactionHref: (id: string) => string }) {
  const p = props.payment;
  if (p.counting) return <p>zählt</p>;
  const reason = p.notCountingReason === null ? 'ohne Angabe' : notCountingText(p.notCountingReason);
  return (
    <div className="flex flex-col gap-1">
      <p>{`zählt nicht: ${reason}`}</p>
      {p.notCountingReason === 'TRANSACTION_CORRECTED' &&
        (p.replacementTransactionId === null ? (
          <p className="text-muted">Die Buchung wurde storniert; es gibt keine Ersatzbuchung.</p>
        ) : (
          <p>
            Die Buchung wurde korrigiert. Diese Zahlung lösen und die Ersatzbuchung verknüpfen.{' '}
            <Link href={props.transactionHref(p.replacementTransactionId)}>Ersatzbuchung</Link>
          </p>
        ))}
      {p.unlinkReason !== null && <p className="text-muted">{`Grund: „${p.unlinkReason}“`}</p>}
    </div>
  );
}

export function CostsTab(props: {
  readonly acquisition: AcquisitionDto;
  readonly costs: Loadable<readonly AcquisitionCostDto[]>;
  readonly payments: Loadable<AcquisitionPaymentsDto>;
  readonly names: AcquisitionNames;
  readonly transactionHref: (transactionId: string) => string;
  readonly calls: CostCalls;
  readonly onRetry: () => void;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const a = props.acquisition;
  const [showVoid, setShowVoid] = useState(false);
  const [voidRefusal, setVoidRefusal] = useState<{ readonly costId: string; readonly error: unknown } | undefined>(undefined);
  const writable = a.status !== 'CANCELLED';
  if (props.costs.status === 'pending' || props.payments.status === 'pending') return <LoadingState label="Kosten und Zahlungen werden geladen …" />;
  if (props.costs.status === 'error') return <ReadProblem error={props.costs.error} onRetry={props.onRetry} />;
  if (props.payments.status === 'error') return <ReadProblem error={props.payments.error} onRetry={props.onRetry} />;
  const costs = props.costs.data;
  const { purchasePrice, items: payments } = props.payments.data;
  const shownCosts = showVoid ? costs : costs.filter((c) => c.status !== 'VOID');
  const voidCount = costs.length - costs.filter((c) => c.status !== 'VOID').length;
  const paymentById = (id: string) => payments.find((p) => same(p.paymentId, id));
  return (
    <>
      {!writable && <Notice tone="info">Storniert: Kosten und Zahlungen zählen nicht.</Notice>}
      <section aria-labelledby="erwerb-kosten" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-kosten" className="text-section font-semibold">
          Kosten
        </h2>
        <ul aria-label="Kaufpreis und Kosten" className="flex flex-col gap-3">
          <Card label="Kaufpreis">
            <h3 className="font-semibold">Kaufpreis</h3>
            <dl className="divide-y divide-border">
              <DataRow label="erwartet">{moneyText(purchasePrice.amount)}</DataRow>
              <DataRow label="bezahlt">{moneyText(purchasePrice.paidAmount)}</DataRow>
              <DataRow label="Status">
                <PaymentStatus status={purchasePrice.paymentStatus} />
              </DataRow>
            </dl>
          </Card>
          {shownCosts.map((cost) => (
            <Card key={cost.costId} label={costCategoryText(cost.category)}>
              <h3 className="font-semibold">
                {costCategoryText(cost.category)}
                {cost.status === 'VOID' && (
                  <span className="ml-2">
                    <Badge label={costStatusLabel(cost.status)} />
                  </span>
                )}
              </h3>
              <dl className="divide-y divide-border">
                <DataRow label="erwartet">{moneyText(cost.amount)}</DataRow>
                <DataRow label="bezahlt">{moneyText(cost.paidAmount)}</DataRow>
                <DataRow label="Status">
                  <PaymentStatus status={cost.paymentStatus} />
                </DataRow>
                <DataRow label="Datum">{dayText(cost.incurredDate)}</DataRow>
                <DataRow label="Gegenpartei">
                  {cost.counterpartyPartyId === null ? <OptionalText value={null} /> : partyText(props.names, cost.counterpartyPartyId)}
                </DataRow>
                <DataRow label="Quellen">
                  <TextList items={cost.sourceReferences} label="Quellen" />
                </DataRow>
                <DataRow label="Notizen">
                  <OptionalText value={cost.notes} />
                </DataRow>
                {cost.voidReason !== null && <DataRow label="Grund der Ungültigkeit">{cost.voidReason}</DataRow>}
              </dl>
              {writable && cost.status !== 'VOID' && (
                <div>
                  {/* §47.3 rule 6: while the reason is a draft, the cost (and its version's If-Match) it started from. */}
                  <WithDraftBase value={cost} ifMatch={ifMatchForVersion(cost.version)}>
                    {(base) => (
                      <VoidAction
                        id={`kosten-${base.costId}-ungueltig`}
                        title={`${costCategoryText(base.category)} über ${moneyText(base.amount)} ungültig setzen?`}
                        labels={VOID_COST}
                        warning={<p>Ungültige Kosten bleiben lesbar und zählen nicht mehr. Verknüpfte Zahlungen zuerst lösen.</p>}
                        send={(reason) => props.calls.voidCost(base, reason).then((after) => after.version !== base.version)}
                        onSettled={props.onSettled}
                        onRefused={(error) => setVoidRefusal({ costId: base.costId, error })}
                        refusalText={costRefusalText}
                      />
                    )}
                  </WithDraftBase>
                  {voidRefusal !== undefined && same(voidRefusal.costId, cost.costId) && refusalPaymentIds(voidRefusal.error).length > 0 && (
                    <ul aria-label="Verknüpfte Zahlungen" className="mt-2 flex flex-col gap-1">
                      {refusalPaymentIds(voidRefusal.error).map((id) => {
                        const payment = paymentById(id);
                        return (
                          <li key={id}>
                            {payment === undefined ? (
                              `Zahlung ${id.slice(0, 8)}`
                            ) : (
                              <Link href={props.transactionHref(payment.transactionId)}>{`Zahlung über ${moneyText(payment.amount)}`}</Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </Card>
          ))}
        </ul>
        {costs.length === 0 && <p className="text-muted">Keine Kosten erfasst.</p>}
        {voidCount > 0 && (
          <label className="flex min-h-touch items-center gap-2">
            <input type="checkbox" checked={showVoid} onChange={(e) => setShowVoid(e.target.checked)} />
            {`Ungültige Kosten zeigen (${voidCount})`}
          </label>
        )}
        {writable && <CostCreatePanel acquisition={a} names={props.names} calls={props.calls} onSettled={props.onSettled} newKey={props.newKey} />}
      </section>
      <section aria-labelledby="erwerb-zahlungen" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-zahlungen" className="text-section font-semibold">
          Zahlungen
        </h2>
        {payments.length === 0 ? (
          <p className="text-muted">Keine Zahlung verknüpft.</p>
        ) : (
          <ul aria-label="Verknüpfte Zahlungen" className="flex flex-col gap-3">
            {payments.map((p) => (
              <Card key={p.paymentId} label={`Zahlung über ${moneyText(p.amount)}`}>
                <dl className="divide-y divide-border">
                  <DataRow label="Buchung">
                    <Link href={props.transactionHref(p.transactionId)}>{`Buchung ${p.transactionId.slice(0, 8)}`}</Link>
                  </DataRow>
                  <DataRow label="für">{targetText(p, costs)}</DataRow>
                  <DataRow label="Betrag">{moneyText(p.amount)}</DataRow>
                  <DataRow label="Zählt">
                    <PaymentCount payment={p} transactionHref={props.transactionHref} />
                  </DataRow>
                </dl>
                {writable && p.unlinkedAt === null && (
                  <WithDraftBase value={p} ifMatch={ifMatchForVersion(p.version)}>
                    {(base) => (
                      <VoidAction
                        id={`zahlung-${base.paymentId}-loesen`}
                        title={`Zahlung über ${moneyText(base.amount)} lösen?`}
                        labels={UNLINK}
                        warning={<p>Die Zahlung bleibt lesbar und zählt nicht mehr. Die Buchung bleibt unverändert.</p>}
                        send={(reason) => props.calls.unlinkPayment(base, reason).then((after) => after.version !== base.version)}
                        onSettled={props.onSettled}
                        refusalText={costRefusalText}
                      />
                    )}
                  </WithDraftBase>
                )}
              </Card>
            ))}
          </ul>
        )}
        {writable && <PaymentLinkPanel acquisition={a} costs={costs} calls={props.calls} onSettled={props.onSettled} newKey={props.newKey} />}
      </section>
    </>
  );
}
