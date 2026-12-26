/**
 * Which purchase is listed (§59A): a `CONFIRMED` one, or a `DRAFT` one that an Ownership carries; a `CANCELLED` one
 * never. The one place of this rule: the schedule (`schedule.ts`) and the tax year's read
 * (`infrastructure/postgres/tax-year-depreciation.ts`, where taxation and depreciation meet, §59B) both call it, so the
 * schedule and the tax year cannot disagree (#626 step 1; Anweisung des Projektinhabers, 2026-12-26, A3).
 */
export function isListedPurchase(status: string, carriedByOwnership: boolean): boolean {
  return status === 'CONFIRMED' || (status === 'DRAFT' && carriedByOwnership);
}
