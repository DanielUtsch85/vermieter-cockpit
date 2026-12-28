import type { BusinessDate, Fingerprinter } from '../../shared/index.js';
import { changeFingerprint } from './attribution-changes.js';
import type { AppliedReduction, Fraction } from './tax-year-shares.js';

/**
 * `DISTRIBUTION_82B_PARTIAL_SALE` in the tax-year view (api-design.md §58C Amendment VC-X-157; Entscheidung des
 * Projektinhabers, 2026-12-28, H1–H8 point 10: „Das Jahr trägt einen offenen Hinweis bis zur Kenntnisnahme mit
 * Bestätigung der Kanzlei“, and 2026-12-29, question 4: „offenes Jahresflag DISTRIBUTION_82B_PARTIAL_SALE plus neue
 * Kenntnisnahme-Art in §58E Teil 2 mit Pflichtvermerk zur Bestätigung der Kanzlei“): an owner reduced their share
 * during a § 82b distribution, and the fold moved the sold fraction of their open rest into the reduction year E. Each
 * entry is `OPEN` until an acknowledgement of §58E Part 2 with the kind `DISTRIBUTION_82B_PARTIAL_SALE` matches it; its
 * reason is the required note naming the Kanzlei's confirmation. The change is the latest AuditRecord of the Ownership
 * with the larger share (the one ending the day before the reduction; it records that end), `items: []` (the shape
 * guard of migration 0094 refuses any). Derived, never stored.
 */

export const PARTIAL_SALE_FLAG = 'DISTRIBUTION_82B_PARTIAL_SALE';
export type PartialSaleKind = typeof PARTIAL_SALE_FLAG;

/** One reduction of a Party's share and the record of the Ownership that ended (read in the caller's snapshot). */
export interface ShareReductionFact {
  readonly closedOwnershipId: string;
  readonly ownerPartyId: string;
  /** D: the first day with the smaller share. */
  readonly reductionDate: BusinessDate;
  /** The closed Ownership's latest AuditRecord; `null` when it has none (the entry then stays open). */
  readonly auditRecordId: string | null;
  readonly recordedAt: Date | null;
}

export interface PartialSaleChange {
  readonly kind: PartialSaleKind;
  readonly entityType: 'Ownership';
  readonly entityId: string;
  readonly auditRecordId: string;
  readonly amendedAt: Date;
  readonly keys: { readonly ownershipId: string; readonly ownerPartyId: string; readonly reductionDate: BusinessDate };
  readonly level: 'OPEN';
  /** Always empty: the change is named by its record (0094's shape guard refuses any item). */
  readonly items: readonly never[];
  readonly changeFingerprint: string;
}

const yearOf = (d: BusinessDate) => Number(d.slice(0, 4));

/** The change's fingerprint (§58E Part 2): the PropertyReference, the year, the record, the kind, no items. */
export const partialSaleFingerprint = (fingerprinter: Fingerprinter, propertyReferenceId: string, year: number, auditRecordId: string) =>
  changeFingerprint(fingerprinter, { propertyReferenceId, year, auditRecordId, kind: PARTIAL_SALE_FLAG, items: [] });

/**
 * The reductions an acknowledgement of `year` may name (§58E Part 2): those whose fold year can be `year`. The fold
 * year is `max(firstYear, year(D))` (§58C Amendment VC-X-157, rule item 1), so never before `year(D)`; the command does
 * not read the § 82b sources (the view shows the flag only where a fold happened). A reduction without a record has no
 * change.
 */
export function partialSaleChanges(
  facts: readonly ShareReductionFact[] | undefined,
  year: number,
  context: { readonly propertyReferenceId: string; readonly fingerprinter: Fingerprinter },
): PartialSaleChange[] {
  return [...(facts ?? [])]
    .filter((f): f is ShareReductionFact & { auditRecordId: string; recordedAt: Date } => f.auditRecordId !== null && f.recordedAt !== null)
    .filter((f) => yearOf(f.reductionDate) <= year)
    .sort((a, b) => (a.closedOwnershipId < b.closedOwnershipId ? -1 : a.closedOwnershipId > b.closedOwnershipId ? 1 : 0))
    .map((f) => ({
      kind: PARTIAL_SALE_FLAG,
      entityType: 'Ownership',
      entityId: f.closedOwnershipId,
      auditRecordId: f.auditRecordId,
      amendedAt: f.recordedAt,
      keys: { ownershipId: f.closedOwnershipId, ownerPartyId: f.ownerPartyId, reductionDate: f.reductionDate },
      level: 'OPEN',
      items: [],
      changeFingerprint: partialSaleFingerprint(context.fingerprinter, context.propertyReferenceId, year, f.auditRecordId),
    }));
}

const fractionJson = (f: Fraction) => ({ numerator: Number(f.numerator), denominator: Number(f.denominator) });

/** One entry of the year flag: a source's reduction folded into the view's year, with its change and acknowledgement. */
export interface PartialSaleEntry {
  readonly sourceId: string;
  readonly reduction: AppliedReduction;
  readonly foldedAmount: unknown;
  readonly change: PartialSaleChange | null;
  readonly acknowledgement: unknown;
}

export const partialSaleEntry = (e: PartialSaleEntry) => ({
  sourceId: e.sourceId,
  ownerPartyId: e.reduction.ownerPartyId,
  ownershipId: e.reduction.closedOwnershipId,
  shareBefore: fractionJson(e.reduction.shareBefore),
  shareAfter: fractionJson(e.reduction.shareAfter),
  soldFraction: fractionJson(e.reduction.soldFraction),
  reductionDate: e.reduction.reductionDate,
  foldedAmount: e.foldedAmount,
  level: 'OPEN' as const,
  auditRecordId: e.change?.auditRecordId ?? null,
  recordedAt: e.change?.amendedAt.toISOString() ?? null,
  changeFingerprint: e.change?.changeFingerprint ?? null,
  acknowledgement: e.acknowledgement,
});

/** Open while an entry has no matching acknowledgement. */
export function partialSaleIsOpen(details: unknown): boolean {
  if (!Array.isArray(details)) return true;
  return details.some((e) => (e as { acknowledgement?: unknown } | null)?.acknowledgement == null);
}
