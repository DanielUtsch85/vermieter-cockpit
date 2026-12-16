import type { LeaseEditability, MreTenantLease } from '../application/index.js';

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
      rent: line.rent,
      expenses: line.expenses.map((e) => ({ title: e.title, amount: e.amount, beginDate: e.beginDate, endDate: e.endDate })),
    })),
    editable,
  };
}
