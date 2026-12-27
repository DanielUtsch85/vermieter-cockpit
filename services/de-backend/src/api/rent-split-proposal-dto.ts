import type { RentSplitProposalView } from '../application/index.js';

// Moved out of `rent-reconciliations.ts` to keep that file under the size limit (#645, after #644 merged).
/** §37.6's answer; exported for the client contract's type and the cockpit's Durchstich fake only. */
export function splitProposalDto(p: RentSplitProposalView) {
  return {
    transactionId: p.transactionId,
    mreTenantId: p.mreTenantId,
    mreRentTerm: p.mreRentTerm,
    amount: p.amount.toJSON(),
    term: { rent: p.term.rent.toJSON(), charges: p.term.charges.toJSON(), adjustments: p.term.adjustments.toJSON(), due: p.term.due.toJSON() },
    property: {
      mrePropertyIds: [...p.property.mrePropertyIds],
      propertyReferenceId: p.property.propertyReferenceId,
      unlinkedMrePropertyIds: [...p.property.unlinkedMrePropertyIds],
    },
    splits: p.splits.map((s) => ({ financialCategoryCode: s.financialCategoryCode, amount: s.amount.toJSON(), propertyReferenceId: s.propertyReferenceId })),
    unallocated: p.unallocated.toJSON(),
    flags: p.flags.map(toSplitProposalFlagDto),
  };
}

function toSplitProposalFlagDto(f: RentSplitProposalView['flags'][number]) {
  switch (f.code) {
    case 'AMOUNT_DIFFERS_FROM_TERM':
      return { code: f.code, details: { difference: f.details.difference.toJSON() } };
    case 'TERM_HAS_ADJUSTMENTS':
      return { code: f.code, details: { adjustments: f.details.adjustments.toJSON() } };
    case 'NO_PROPERTY_REFERENCE':
      return {
        code: f.code,
        details: { reason: f.details.reason, mrePropertyIds: [...f.details.mrePropertyIds], unlinkedMrePropertyIds: [...f.details.unlinkedMrePropertyIds] },
      };
    default:
      return { code: f.code };
  }
}
