import { entrySheetOf, type DepreciationScheduleSource, type Fingerprinter } from '../domains/depreciation/index.js';
import { businessDayOf } from '../domains/ledger/index.js';
import { TAX_RULES } from '../domains/tax-rules/index.js';
import type { RuleRegistry } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { DepreciationAssetNotFoundError } from './depreciation-assets.js';

/**
 * §59I "Amendment: a read-only entry sheet per late entry" (VC-X-155; Entscheidung des Projektinhabers, 2026-12-29). The
 * sheet is derived on every request from the schedule's snapshot, never stored, and the command writes nothing: no
 * AuditRecord, as with the exports (§58S; „Kein AuditRecord für den Download, wie bei den Exporten (§58S); die Logzeile
 * nennt nur Ids.“). The checks in rule 1's order: the asset (`404`, another Realm's first), the entry (`404`), applicable
 * (`422`).
 */

/** The asset has no shorter-life entry for the Acquisition (→ 404 NOT_FOUND with `acquisitionId`). */
export class ShorterLifeEntryNotFoundError extends Error {
  override readonly name = 'ShorterLifeEntryNotFoundError';

  constructor(readonly acquisitionId: string) {
    super(`No shorter useful life entry for acquisition ${acquisitionId}`);
  }
}

/** The entry is not a late entry, or the schedule refuses before §59I (→ 422 ENTRY_SHEET_NOT_APPLICABLE). */
export class EntrySheetNotApplicableError extends Error {
  override readonly name = 'EntrySheetNotApplicableError';

  constructor(
    readonly acquisitionId: string,
    readonly reason: string,
  ) {
    super(`No entry sheet for acquisition ${acquisitionId}: ${reason}`);
  }
}

export interface EntrySheet {
  readonly assetId: string;
  readonly acquisitionId: string;
  readonly markdown: string;
  /** SHA-256 (lower-case hex) of exactly the UTF-8 bytes of `markdown`. */
  readonly sha256: string;
}

export type GetEntrySheet = (input: { readonly principal: RealmPrincipal; readonly assetId: string; readonly acquisitionId: string }) => Promise<EntrySheet>;

export function getEntrySheet(deps: {
  readonly source: DepreciationScheduleSource;
  readonly registry?: RuleRegistry;
  readonly fingerprinter: Fingerprinter;
  readonly now?: () => Date;
}): GetEntrySheet {
  const registry = deps.registry ?? TAX_RULES;
  return async ({ principal, assetId, acquisitionId }) => {
    const read = await deps.source.read(assetId, principal.mreRealmId, null);
    if (read === undefined) throw new DepreciationAssetNotFoundError(assetId);
    const today = businessDayOf((deps.now ?? (() => new Date()))());
    const outcome = entrySheetOf(
      {
        asset: read.asset,
        acquisitions: read.acquisitions,
        ownerships: read.ownerships,
        capitalizedItems: read.capitalizedItems,
        links: read.links,
        ...(read.partyNames === undefined ? {} : { partyNames: read.partyNames }),
        today,
        propertyDisplayName: read.propertyDisplayName ?? null,
      },
      acquisitionId,
      registry,
      deps.fingerprinter,
    );
    if (outcome.kind === 'NO_ENTRY') throw new ShorterLifeEntryNotFoundError(acquisitionId);
    if (outcome.kind === 'NOT_APPLICABLE') throw new EntrySheetNotApplicableError(acquisitionId, outcome.reason);
    return { assetId, acquisitionId, markdown: outcome.markdown, sha256: outcome.sha256 };
  };
}
