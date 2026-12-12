import type { MonthTerms, TenantHistory } from '../application/index.js';

/**
 * The answers of the two term reads beside a Tenant's terms (§37.8, §37.9, §37.10 rule 4): ids and figures only, no
 * name. Exported for the routes (`rent-reconciliations.ts`), the client contract's types and the cockpit's Durchstich
 * fake only.
 */

/** The answer of `GET /rent-reconciliations/months/{month}` (§37.8): ids and figures only, in the route's order. */
export function toMonthTermsDto(t: MonthTerms) {
  return {
    month: t.month,
    mreStatus: t.mreStatus,
    items: t.items.map((i) => ({
      mreTenantId: i.mreTenantId,
      mreRentTerm: i.mreRentTerm,
      inMre: i.inMre,
      amountDue: i.amountDue?.toJSON() ?? null,
      matchedTotal: i.matchedTotal.toJSON(),
      reconciliationCount: i.reconciliationCount,
      coverage: i.coverage,
      openAmount: i.openAmount?.toJSON() ?? null,
      mre:
        i.mre === null
          ? null
          : { state: i.mre.state, totalAmount: i.mre.totalAmount.toJSON(), balance: i.mre.balance.toJSON(), payment: i.mre.payment.toJSON() },
    })),
    totals:
      t.totals === null
        ? null
        : {
            amountDue: t.totals.amountDue.toJSON(),
            matchedTotal: t.totals.matchedTotal.toJSON(),
            openAmount: t.totals.openAmount.toJSON(),
            overpaidAmount: t.totals.overpaidAmount.toJSON(),
          },
  };
}

/** The answer of `GET /rent-reconciliations/tenants/{mreTenantId}/history` (§37.10 rule 4): ids and figures only, newest first. */
export function toTenantHistoryDto(t: TenantHistory) {
  return {
    mreTenantId: t.mreTenantId,
    mreStatus: t.mreStatus,
    items: t.items.map((i) => ({
      mreRentTerm: i.mreRentTerm,
      month: i.month,
      inMre: i.inMre,
      amountDue: i.amountDue?.toJSON() ?? null,
      matchedTotal: i.matchedTotal.toJSON(),
      reconciliationCount: i.reconciliationCount,
      coverage: i.coverage,
      openAmount: i.openAmount?.toJSON() ?? null,
      mre:
        i.mre === null
          ? null
          : { state: i.mre.state, totalAmount: i.mre.totalAmount.toJSON(), balance: i.mre.balance.toJSON(), payment: i.mre.payment.toJSON() },
    })),
  };
}
