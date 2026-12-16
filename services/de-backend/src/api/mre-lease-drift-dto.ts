import type { MreLeaseDrift } from '../application/index.js';

/** One open drift of the task „Mietplan in MRE prüfen“ (§37.13) as answered: ids, terms, the time; no name, no amount. */
export const toMreLeaseDriftDto = (drift: MreLeaseDrift) => ({
  mreRealmId: drift.mreRealmId,
  mreTenantId: drift.mreTenantId,
  auditRecordId: drift.auditRecordId,
  terms: drift.terms,
  driftAt: drift.driftAt,
});
