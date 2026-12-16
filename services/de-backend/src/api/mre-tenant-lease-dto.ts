import type { LeaseEditability, MreTenantLease } from '../application/index.js';
import { ExactDecimal, Money, RoundingMode } from '../shared/index.js';

/** Rule 4: an amount half-up to the cent (as §37.6). The lease itself holds MRE's exact number, which the write sends back. */
const cents = (amount: string): string => Money.rounded(ExactDecimal.of(amount), 'EUR', RoundingMode.HALF_UP).amount;

/** Rule 4's answer: the lease fields and `editable`, nothing else; no name, no contact, no property copy. */
export function toMreTenantLeaseDto(lease: MreTenantLease, editable: LeaseEditability) {
  return {
    mreTenantId: lease.mreTenantId,
    beginDate: lease.beginDate,
    endDate: lease.endDate,
    terminationDate: lease.terminationDate,
    leaseTypeId: lease.leaseTypeId,
    lines: lease.lines.map((line) => ({
      mrePropertyId: line.mrePropertyId,
      entryDate: line.entryDate,
      exitDate: line.exitDate,
      rent: line.rent === null ? null : cents(line.rent),
      expenses: line.expenses.map((e) => ({ title: e.title, amount: cents(e.amount), beginDate: e.beginDate, endDate: e.endDate })),
    })),
    editable,
  };
}
