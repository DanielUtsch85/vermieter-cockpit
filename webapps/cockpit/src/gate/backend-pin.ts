/**
 * The integration gate's pinned backend state (ui-guide.md §10, "Gepinnten Backend-Stand festhalten und Routeninventar
 * prüfen"): the `main` commit the cockpit is written against and the route inventory of that commit
 * (`docs/development/api-inventory.md`). `backend-pin.test.ts` fails when the inventory differs from the pinned one or a
 * route the cockpit calls is missing, so a new backend state is checked (routes and DTOs, ui-guide.md §2) before the pin
 * moves. Moving the pin is a change of this file with that check, never a side effect.
 *
 * The pin is 8a31b00, this branch after the merge of `main` 3f56924 (#787, VC-X-158) into it, with the check of ui-guide.md §2: the
 * inventory is the union of 7a2dd9a's (main) and 8889c7e's (this branch), 202 routes, and each check below holds; no
 * route or DTO the cockpit reads changed beyond them. Before it, on this branch, the pin was 8889c7e, the backend commit of „Darlehensnehmer mit Datum“ (VC-X-149; api/financing.md, Amendment of
 * 2027-01-01, decided 2027-01-02), with the check of ui-guide.md §2: three routes more (196 → 199), `GET` and `POST
 * /loans/{loanId}/borrower-changes` and `POST /loans/{loanId}/borrower-changes/{borrowerPeriodId}/void`, all called by
 * „Darlehensnehmer im Zeitverlauf“; their DTO `LoanBorrowerPeriodDto` and body `CreateBorrowerChangeInputDto` are new.
 * No DTO the cockpit reads changed: the Loan's `borrowerPartyIds` is the latest period's list, as the field always was;
 * the export gains `borrowerPeriods` per Loan (the cockpit downloads it without reading it). Before it, on `main`, the pin was 7a2dd9a, the
 * backend commit of the documented classification of later items (VC-X-158; depreciation.md
 * §59H amendment of 2027-01-01, decided 2027-01-02), with the check of ui-guide.md §2: three routes more (196 → 199),
 * `GET` and `POST /depreciation-assets/{assetId}/later-item-classifications` and `POST …/{laterItemClassificationId}/withdraw`,
 * none called by the cockpit (no AfA UI code). DTOs the cockpit reads keep their shape: a separate asset's item component
 * may carry the flag `LATER_ITEM_CLASSIFIED`, and `LATER_ITEM_TO_VERIFY` the keys `classification` and
 * `laterItemClassificationId`, only where a record exists (the cockpit does not read the schedule; the tax-year view's
 * AfA is not shown). The cockpit's own change is the text of `ADDITION_IN_ACQUISITION_YEAR` (`ui/error-text.ts`).
 * Commit of this pull request; it reaches `main` with the merge. Before it the pin was fca065b, `main` after the merge of
 * #760 (VC-X-134 code PR 1) onto #761 (VC-X-164 backend), with the check of ui-guide.md §2: the inventory is byte for byte the one of 967f21e (196 routes); the backend is the union of the
 * two states checked below, so both checks hold together and no other DTO the cockpit reads changed. Before it, on
 * `main`, the pin was 967f21e, the backend commit of the use statements (VC-X-134 code PR 1; taxation.md §58ZA,
 * decided 2026-12-31), with the check of ui-guide.md §2: three routes more (196), `GET` and `POST
 * /property-references/{propertyReferenceId}/use-statements` and `POST /use-statements/{statementId}/void`, none
 * called by the cockpit then (no cockpit code before the owner's go on the ui-guide pull request, §58ZA question 12;
 * called since VC-X-134 code PR 2, see `USED_ROUTES`). DTOs
 * the cockpit reads, additively: the tax-year view gains the block `use` (not read) and the year flags
 * `USE_STATUS_MISSING`, `USE_REDUCTION_NOT_APPLIED` (open), `USE_REDUCED_RENT`, `USE_VACANT` (shown by code with
 * „Hinweis von DE“, rule 6's fallback); the acknowledgements' `changeKind` gains `USE_STATEMENT_CREATED` and
 * `USE_STATEMENT_VOIDED` (kept out of `CHANGE_KINDS`, so the cockpit's list of known kinds stays as it is; their words
 * come with code PR 2); `GET /tax-rules` lists `DE_REDUCED_RENT`. The inventory of main c19f695d is byte for byte the
 * one of 560164f. On this pull request's branch the pin was 843b2cc, the backend commit of the special repayments
 * (VC-X-164; api/financing.md §41, Amendment of 2026-12-31; on `main` since #761 was merged as a merge commit,
 * fe4a7de, whose backend is the same), with the check of ui-guide.md §2: the inventory is byte for byte the one of
 * 560164f (193 routes, no route added). Three DTOs the cockpit reads changed, additively: the schedule's `items` carry
 * `kind` and interleave the rows of kind `SPECIAL_REPAYMENT` (the client keeps them apart, shown in „Plan“),
 * `rebasedOn` gains `kind`; the payments gain `transactions` and `byKind`, each item and `outsideLetting`
 * `specialRepayment` (shown in „Zahlungen“); the remaining debt gains `specialRepaymentsToDate` (shown in
 * „Überblick“). `git log 560164f..843b2cc` over services/de-backend/src/api names besides it: #627's refactorings of
 * the routes' preamble (no answer changed), VC-X-154's required `switchYearForecast` of an AfA release confirmation
 * and VC-X-160's declared AfA (AfA routes, not called by the cockpit), and VC-X-156's part before the transfer: a tax
 * classification's `treatmentParts` and a tax-year item's `treatmentPart` may carry `kind` and `category`, a refusal
 * `beforeTransfer`, and a tax-year item the flags `BEFORE_TRANSFER_PART_OPEN` and `BEFORE_TRANSFER_PART_CLASSIFIED`
 * (the cockpit reads `treatmentParts` only for being set, and shows a flag without a German text with its code, §7.4).
 * Before both the pin was 560164f, the backend commit of the entry sheet per late §59I entry (VC-X-155;
 * depreciation.md §59I
 * amendment, decided 2026-12-29), with the check of ui-guide.md §2: one route more, `GET
 * /depreciation-assets/{assetId}/shorter-life-entries/{acquisitionId}/entry-sheet.md` (192 → 193), not called by the
 * cockpit (no AfA UI code); the schedule's block `shorterUsefulLifeRelease` gains `entrySheet` (the cockpit does not
 * read the schedule). `git log 0a6c8b5..560164f` over services/de-backend/src/api names besides it: VC-X-31's optional
 * `create.<i>.acquisitionId` of `POST /property-references/{propertyReferenceId}/ownership-changes` (additive; the
 * cockpit does not send it, so its requests answer as before), VC-X-157's change kind `DISTRIBUTION_82B_PARTIAL_SALE`
 * in the tax statements (already in `tax-labels.ts`) and #627's refactoring of the loan routes' preamble (no answer
 * changed). Commit of this pull request; it reaches `main` with the merge. Before it the pin was 0a6c8b5, the `main` commit of the anschaffungsnahe treatment of a source (VC-X-138 Teil 2, #668; taxation.md
 * §58B amendment of 2026-12-27), with the check of ui-guide.md §2: the inventory is byte for byte the one of 34aa190 (192
 * routes, no route added); `git log 34aa190..0a6c8b5` over services/de-backend/src/api names only #668's commit. It
 * changed two DTOs the cockpit reads, additively plus one removal: a tax classification gained
 * `anschaffungsnaheTreatment` and `anschaffungsnaheExclusionReason`, present only when stored (shown and sent by
 * „Neu einordnen“ since this pull request), and lost `anschaffungsnaheExtension` (never read or sent by the cockpit; `POST
 * /tax-classifications` refuses it); an `excluded` entry of the 15 % check gained `exclusionReason` with
 * `ANSCHAFFUNGSNAHE_EXCLUDED` (shown under „Nicht gezählt“), and `unlinkedCapitalized` may carry
 * `COUNTS_SEVERAL_ACQUISITIONS` (shown under „Unbestimmt“). Before it the pin was 34aa190, the backend commit of the incidental costs per kind and the purchase-part confirmation
 * (VC-X-147; depreciation.md §59J amendment of 2026-12-27), with the check of ui-guide.md §2: three routes more, `GET` and
 * `POST /acquisitions/{acquisitionId}/purchase-part-confirmations` and `POST …/{confirmationId}/withdraw` (189 → 192),
 * none called by the cockpit (no AfA UI code); the cost classification (`POST …/costs/{costId}/classifications`, not
 * called) requires `movablePartShare`, and the cost DTO's `classification` gains it (the cockpit does not read it). The
 * DTOs of the 15 % check and the split per owner keep their shape; only an Acquisition with a movable part and a
 * `PROPERTY_ONLY` cost gets another building basis. Commit of this pull request; it reaches `main` with the merge. Before
 * it the pin was fd7136e, the `main` commit of the unlinked `CAPITALIZED` sources of the 15 % check (VC-X-138, #647;
 * taxation.md §58B amendment of 2026-12-26), on which „Steuern“ code PR 3 is built (VC-X-131 rule 9), with the check of
 * ui-guide.md §2: the inventory is byte for byte the one of 24f8dd7 (189 routes, no route added); since 24f8dd7 the
 * backend changed three DTOs the cockpit reads, all additively: the 15 % check (`GET
 * /acquisitions/{acquisitionId}/anschaffungsnahe-herstellungskosten`, now called) gained `unlinkedCapitalized`, shown
 * under „Unbestimmt“; a tax classification gained `anschaffungsnaheExtension`, present only when marked (the cockpit does
 * not send or show it); a rent reconciliation gained `suggestionHint` and `olderOpenTerm` (VC-X-136, shown since its own
 * PR). `git log 24f8dd7..fd7136e` over services/de-backend/src/api names no other change of a route the cockpit calls
 * (VC-X-136 moved the rent proposal DTO into its own file with the same shape). Commit of this pull
 * request; it reaches `main` with the merge. Before it the pin was 24f8dd7, the backend commit of the hint „Miete zurückgebucht, Zuordnung prüfen“ (VC-X-137;
 * api/rent-reconciliation.md §37.15, decided 2026-12-27): one route more, `POST
 * /rent-reconciliations/{reconciliationId}/acknowledge-return` (188 → 189), called by „Zur Kenntnis genommen, Zuordnung
 * bleibt“; two DTOs the cockpit reads gained a field, additively: the month item `returnHints` and the single
 * reconciliation read `returnHint`. No other route the cockpit calls changed. Commit of this pull request; it reaches
 * `main` with the merge. Before it the pin was b04aa8e, the `main` commit the area „Erwerbe“ is built on (VC-X-128, code PR 1; acquisition.md amendment of
 * 2026-12-25, rule 13), with the check of ui-guide.md §2: the inventory is byte for byte the one of 5c0bbee (188 routes,
 * no route added); since 5c0bbee the backend changed two DTOs the cockpit reads, both additively: VC-X-123 (#590) added
 * `allocationRegime` to §27.1's Acquisition (read by the loan picker and now by „Erwerbe“) and to §27.3's allocation,
 * with the two § 6f hints in its `flags`; VC-X-126 (#588) set `Cache-Control: no-store` and no `304` under `/api/v1`,
 * which the cockpit's reads never relied on. `git log 5c0bbee..b04aa8e` over services/de-backend/src/api names no other
 * change of a route the cockpit calls than the `export`s for types of the cockpit's own code PRs. Before it the pin was
 * 5c0bbee, the `main` commit the cockpit for a Loan after the end of letting is built on (VC-X-121;
 * api-design financing amendment of 2026-12-23, rule 5): the inventory is byte for byte the one of 5814835 (188 routes);
 * the cockpit now calls `GET /loans/{loanId}/reviews/letting-ended` and shows `reviews` of the single Loan read and
 * `lettingEnd` of the allocation sets; their DTOs are unchanged since 5814835 (`git log 5814835..5c0bbee` over
 * api/loans.ts, api/loan-reviews.ts and api/loan-allocations.ts is empty; client-contract.ts gains their types only).
 * Before it the pin was 5814835, the backend commit of the review after the end of letting (VC-X-115; api-design §58V
 * amendment of 2026-12-22, rules 6 and 7): one route more, `GET /loans/{loanId}/reviews/letting-ended` (187 → 188), and
 * the single Loan read gained `reviews`, the allocation sets `lettingEnd`. Before that the pin was
 * dfe6983, the backend commit of the open task „Mietplan in MRE prüfen“ (VC-X-103; api-design.md §37.13, decided
 * 2026-12-16): two routes more, `GET /mre-lease-drifts` and `POST /mre-tenants/{mreTenantId}/lease/drift-checked`
 * (185 → 187), which the cockpit calls from code PR (3) on; no route the cockpit calls changed. Commit of this pull
 * request; it reaches `main` with the merge. Before it the pin was 290f5c7, the backend commit of „Mietverträge
 * bearbeiten“, §37.13 code PR (2) (rules 4 and 7): two routes more, `GET /mre-tenants/{mreTenantId}/lease` and
 * `POST /mre-tenants/{mreTenantId}/lease/amend` (183 → 185). Before that the pin was 2704760, the backend commit of the three
 * informative hints, §58Y (VC-X-99): no new route (183), but the payments read the cockpit calls
 * (`GET /loans/{loanId}/payments`) gained `instalments` (§58Y Part C), shown under „Zahlungen {Jahr}“. Before that the
 * pin was 22b1803, the backend commit of
 * „Senden …“, §37.12 code PR (4) (VC-X-100; api-design.md §37.12 rule 4 and question
 * 7): two routes more, `GET /mre-rent-notices/sending` and `POST /mre-rent-notices/send` (181 → 183), both called by the
 * send dialog, with their DTOs `RentNoticeSendingDto`, `SendRentNoticeInputDto` and `RentNoticeSendDto`. Before it the pin
 * was 84044ce, the backend commit of „Gesendet laut
 * MRE“ and „Dokumente (PDF)“, §37.12 code PR (3) (rule 2): no new route (181), but two DTOs the cockpit reads gained
 * `notices`, the month item (`items[].notices`) and the term coverage (`mre.notices`). Before that the pin was 94e2609, the backend commit of „Objekte bearbeiten“, code PR (2)
 * (VC-X-98; api-design.md §37.11 rules 4 and 5): two routes more, `GET /mre-properties/{mrePropertyId}` and
 * `POST /mre-properties/{mrePropertyId}/amend` (179 → 181), called by the property editor since code PR (3). Before that
 * the pin was c3406ce („Mietgeschichte eines Mieters“, VC-X-97, §37.10 rule 4: one
 * route more, `GET /rent-reconciliations/tenants/{mreTenantId}/history`, with its DTO `TenantHistoryDto`, 179 routes).
 */
export const BACKEND_PIN = {
  commit: '8a31b003d68a6b38112f56b916cd44ee54c8a3fb',
  /** `Routes: 202.` in the inventory. */
  routes: 202,
  /** SHA-256 of `docs/development/api-inventory.md` at the pinned commit. */
  inventorySha256: '5e1311c145a551c423cee793a45d13a21c19c6c718c482e1ecdf68d387329f40',
} as const;

/** Every DE route the cockpit calls, as the inventory names it (method, path with `:parameter`). */
export const USED_ROUTES: readonly (readonly [method: string, path: string])[] = [
  ['GET', '/api/v1/health'],
  // Step 2 (ui-guide.md §10): the transaction list and detail, and the lists that name accounts, objects and categories.
  ['GET', '/api/v1/transactions'],
  ['GET', '/api/v1/transactions/:transactionId'],
  ['GET', '/api/v1/financial-accounts'],
  ['GET', '/api/v1/property-references'],
  ['GET', '/api/v1/financial-categories'],
  // Step 3 (ui-guide.md §10): the split editor replaces the whole split set with `If-Match` (api-design.md §33.2).
  ['PUT', '/api/v1/transactions/:transactionId/splits'],
  // Step 4 (ui-guide.md §10): confirm with `If-Match` (api-design.md §34), correct with `If-Match` and `Idempotency-Key` (§35).
  ['POST', '/api/v1/transactions/:transactionId/confirm'],
  ['POST', '/api/v1/transactions/:transactionId/correct'],
  // „Stornieren“ (Entscheidung des Projektinhabers, 2026-11-11): reverse without a replacement, `If-Match` and
  // `Idempotency-Key` as correct (api-design.md §35.9).
  ['POST', '/api/v1/transactions/:transactionId/reverse'],
  // Step 5 (ui-guide.md §6.5, §10): the bank import (multipart), its result read again, its review items and their resolve
  // under the owning batch (api-design.md §32.1a–§32.3a).
  ['POST', '/api/v1/imports/bank-transactions'],
  ['GET', '/api/v1/imports/:importBatchId'],
  // „Bisherige Importe“ under the import form (Issue #369; Entscheidung des Projektinhabers, 2026-11-16): the Realm's
  // imports newest first, paged, open review items highlighted (api-design.md §32.6). A read; its filters `status`
  // (only NEEDS_REVIEW) and `financialAccountId` are sent when chosen (VC-X-76).
  ['GET', '/api/v1/imports'],
  ['GET', '/api/v1/imports/:importBatchId/review-items'],
  ['POST', '/api/v1/imports/:importBatchId/review-items/:reviewItemId/resolve'],
  // Step 6 (ui-guide.md §6.6, §10): suggest, the list and one reconciliation, confirm and reject (`If-Match`), and as
  // separate commands the write-back to MRE, the release and the removal from MRE (api-design.md §37.1–§37.5); the
  // coverage of a term and of a Transaction (§37.2). No `Idempotency-Key` on any of them (§7.3).
  // „Offene Aufgaben“ on the overview (Issue #439; Entscheidung des Projektinhabers, 2026-12-10) reads `total` of
  // lists above with `pageSize=1`: `GET /imports?status=NEEDS_REVIEW`, `GET /transactions?reviewable=true`,
  // `GET /rent-reconciliations?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,FAILED` (VC-X-87, the reason of the pin)
  // and, since 2026-12-12, `GET /rent-reconciliations?status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED,REMOVAL_FAILED`
  // (the same route and filter; no new pin).
  ['POST', '/api/v1/rent-reconciliations/suggest'],
  ['GET', '/api/v1/rent-reconciliations'],
  ['GET', '/api/v1/rent-reconciliations/:reconciliationId'],
  ['POST', '/api/v1/rent-reconciliations/:reconciliationId/confirm'],
  ['POST', '/api/v1/rent-reconciliations/:reconciliationId/reject'],
  ['POST', '/api/v1/rent-reconciliations/:reconciliationId/write-back-to-mre'],
  ['POST', '/api/v1/rent-reconciliations/:reconciliationId/release'],
  ['POST', '/api/v1/rent-reconciliations/:reconciliationId/remove-from-mre'],
  ['GET', '/api/v1/rent-reconciliations/terms/:mreTenantId/:mreRentTerm'],
  ['GET', '/api/v1/transactions/:transactionId/rent-reconciliations'],
  // Step 8 (Entscheidung des Projektinhabers, 2026-11-11; ui-guide.md §6.6 steps 2 and 3): the split proposal of a term
  // for an unconfirmed inflow, a read applied only through the split editor (api-design.md §37.6), and the manual match,
  // created `CONFIRMED` with an `Idempotency-Key` of the intent (§37.1). Both routes are in the pinned inventory.
  ['GET', '/api/v1/rent-reconciliations/split-proposal'],
  ['POST', '/api/v1/rent-reconciliations'],
  // Setup of a Realm (Issue #365; Entscheidung des Projektinhabers, 2026-11-16): „Konto anlegen“ with an
  // `Idempotency-Key` of the intent (api-design.md §29.1, §29.2) and „Objekte verknüpfen“ without one (natural key,
  // §23.1). Both routes are in the pinned inventory; the Realm's MRE property list is MRE's own `GET /api/v2/properties`.
  ['POST', '/api/v1/financial-accounts'],
  ['POST', '/api/v1/property-references/link'],
  // Choosing the Tenant and the term (Issue #364; Entscheidung des Projektinhabers, 2026-11-16): the Realm's Tenants by
  // their MRE id from its reconciliations, and a Tenant's terms around the booking date (api-design.md §37.7), in
  // „Aufteilungsvorschlag aus MRE“ and „Manuell zuordnen“. Both are reads; the typed id and key stay possible.
  ['GET', '/api/v1/rent-reconciliations/tenants'],
  ['GET', '/api/v1/rent-reconciliations/terms/:mreTenantId'],
  // „Monatsübersicht“ of the Mietabgleich (Issue #440; Entscheidung des Projektinhabers, 2026-12-10): every rent term of
  // a month, open terms first (api-design.md §37.8). A read; the reason of the pin (a new route and its DTO).
  ['GET', '/api/v1/rent-reconciliations/months/:month'],
  // „Zur Kenntnis genommen, Zuordnung bleibt“ (VC-X-137; api/rent-reconciliation.md §37.15, Frage 1; Entscheidung des
  // Projektinhabers, 2026-12-27): ends the hint „Miete zurückgebucht, Zuordnung prüfen“ of one reconciliation, audited;
  // the reason of the pin (a new route).
  ['POST', '/api/v1/rent-reconciliations/:reconciliationId/acknowledge-return'],
  // „Mieter“ (api-design.md §37.10 rule 4, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12, decision 6): a
  // Tenant's rent history by its MRE id, MRE's state beside DE's coverage. A read; the reason of the pin (a new route and
  // its DTO). The names, contacts and the list come from MRE's own `GET /api/v2/tenants` in the browser, never from DE.
  ['GET', '/api/v1/rent-reconciliations/tenants/:mreTenantId/history'],
  // Finanzierung, step F1 (Issue #409; ui-guide.md §6.8): the Loans with their filters and one Loan, „Darlehen anlegen“,
  // its terms and its allocation sets, each create with an `Idempotency-Key` of the intent (api-design.md §41.1–§41.3),
  // and the Realm's Parties and Acquisitions that name lender, borrowers and the financed Acquisition (§19.1, §27.1).
  // All routes are in the pinned inventory, and none of their DTOs changed since the pin (`git log c644974..` over
  // loans.ts, loan-terms.ts, loan-allocations.ts, parties.ts, acquisitions.ts and domains/financing is empty): the pin stays.
  ['GET', '/api/v1/loans'],
  ['POST', '/api/v1/loans'],
  ['GET', '/api/v1/loans/:loanId'],
  ['GET', '/api/v1/loans/:loanId/terms'],
  ['POST', '/api/v1/loans/:loanId/terms'],
  ['GET', '/api/v1/loans/:loanId/allocations'],
  ['POST', '/api/v1/loans/:loanId/allocations'],
  // The Loan after the end of letting (VC-X-121; financing amendment of 2026-12-23, rules 1–4): the proposal of a ratio,
  // a read only, applied by nobody (§58V amendment of 2026-12-22, rule 7). The single read above carries `reviews`; a set
  // wholly outside letting is the same `POST …/allocations` with `wholeOutsideBody`.
  ['GET', '/api/v1/loans/:loanId/reviews/letting-ended'],
  // Finanzierung, step F4, code PR 1 (VC-X-124; financing amendment of 2026-12-23, rules 1–5 and 7): correct, close and
  // void a Loan, void its last period and last set and a bank confirmation, each with `If-Match`. All six are in the
  // pinned inventory and unchanged since the pin; the backend only exports `amendBody`, `closeBody` and `voidBody` of
  // api/loans.ts for types (the void bodies of terms, sets and statements are equal): the pin stays.
  ['POST', '/api/v1/loans/:loanId/amend'],
  ['POST', '/api/v1/loans/:loanId/close'],
  ['POST', '/api/v1/loans/:loanId/void'],
  ['POST', '/api/v1/loans/:loanId/terms/:termsId/void'],
  ['POST', '/api/v1/loans/:loanId/allocations/:allocationSetId/void'],
  ['POST', '/api/v1/loans/:loanId/balance-statements/:statementId/void'],
  // Step F4, code PR 2 (VC-X-124, rule 6): the tax confirmation of a multi-entry `PURCHASE_PRICE` set, read, recorded with
  // an `Idempotency-Key` and withdrawn with `If-Match` (taxation.md §58E Part 3). All three are in the pinned inventory and
  // unchanged since the pin; the backend only exports `confirmBody` of api/tax-statements.ts for types: the pin stays.
  ['GET', '/api/v1/loans/:loanId/allocations/:allocationSetId/tax-confirmations'],
  ['POST', '/api/v1/loans/:loanId/allocations/:allocationSetId/tax-confirmations'],
  ['POST', '/api/v1/loans/:loanId/allocations/:allocationSetId/tax-confirmations/:confirmationId/withdraw'],
  // „Kautionen“, code PR 1 (VC-X-125; security-deposit.md amendment of 2026-12-23, rule 7): the seven routes of §47 but
  // `tax-meaning`. All are in the pinned inventory and unchanged since the pin; the backend only exports `createBody`,
  // `amendBody`, `closeBody` and `toDto` of api/security-deposits.ts for types: the pin stays.
  ['GET', '/api/v1/security-deposits'],
  ['POST', '/api/v1/security-deposits'],
  ['GET', '/api/v1/security-deposits/:securityDepositId'],
  ['POST', '/api/v1/security-deposits/:securityDepositId/amend'],
  ['POST', '/api/v1/security-deposits/:securityDepositId/close'],
  ['POST', '/api/v1/security-deposits/:securityDepositId/reopen'],
  ['POST', '/api/v1/security-deposits/:securityDepositId/void'],
  // „WEG“, code PR 1 (VC-X-127; weg.md amendment of 2026-12-24, rule 12): WEGs, memberships and Wirtschaftspläne (§49.1,
  // §49.2, §49.5). All are in the pinned inventory and unchanged since the pin; the backend only exports the body schemas
  // of api/wegs.ts and `planBody`/`planDto` of api/weg-economic-plans.ts for types: the pin stays. Never the `tax-meaning`
  // reads; the statements and assessments follow below (code PR 2), the proposals with code PR 3.
  ['GET', '/api/v1/wegs'],
  ['POST', '/api/v1/wegs'],
  ['GET', '/api/v1/wegs/:wegId'],
  ['POST', '/api/v1/wegs/:wegId/amend'],
  ['POST', '/api/v1/wegs/:wegId/void'],
  ['GET', '/api/v1/wegs/:wegId/memberships'],
  ['POST', '/api/v1/wegs/:wegId/memberships'],
  ['GET', '/api/v1/weg-memberships/:membershipId'],
  ['POST', '/api/v1/weg-memberships/:membershipId/amend'],
  ['POST', '/api/v1/weg-memberships/:membershipId/end'],
  ['POST', '/api/v1/weg-memberships/:membershipId/void'],
  ['GET', '/api/v1/weg-memberships/:membershipId/economic-plans'],
  ['POST', '/api/v1/weg-memberships/:membershipId/economic-plans'],
  ['POST', '/api/v1/weg-economic-plans/:planId/void'],
  // „WEG“, code PR 2 (VC-X-127 rules 7–9): Jahresabrechnungen with their comparison (§50, §51) and Sonderumlagen (§51A).
  // In the pinned inventory and unchanged since the pin; the backend only exports `statementBody`, `statementDto`,
  // `comparisonDto` (api/weg-annual-statements.ts) and `createBody`, `amendBody`, `usesBody`, `assessmentDto`
  // (api/weg-special-assessments.ts) for types: the pin stays. Never the `settlement-proposal` (code PR 3) nor a
  // `tax-meaning` read.
  ['GET', '/api/v1/weg-memberships/:membershipId/annual-statements'],
  ['POST', '/api/v1/weg-memberships/:membershipId/annual-statements'],
  ['GET', '/api/v1/weg-annual-statements/:statementId'],
  ['PUT', '/api/v1/weg-annual-statements/:statementId'],
  ['POST', '/api/v1/weg-annual-statements/:statementId/confirm'],
  ['POST', '/api/v1/weg-annual-statements/:statementId/void'],
  ['GET', '/api/v1/weg-annual-statements/:statementId/comparison'],
  ['GET', '/api/v1/weg-memberships/:membershipId/special-assessments'],
  ['POST', '/api/v1/weg-memberships/:membershipId/special-assessments'],
  ['GET', '/api/v1/weg-special-assessments/:assessmentId'],
  ['POST', '/api/v1/weg-special-assessments/:assessmentId/amend'],
  ['PUT', '/api/v1/weg-special-assessments/:assessmentId/uses'],
  ['POST', '/api/v1/weg-special-assessments/:assessmentId/void'],
  // „WEG“, code PR 3 (VC-X-127 rule 11): a Wohnung's memberships for the split editor's choice of a Jahresabrechnung or
  // Sonderumlage (§49.2), and the Hausgeld and settlement proposals (§49.6, §51), reads applied only to the editor's
  // draft. In the pinned inventory and unchanged since the pin; the backend only exports `proposalDto`
  // (api/weg-economic-plans.ts) and `settlementDto` (api/weg-annual-statements.ts) for types: the pin stays.
  ['GET', '/api/v1/property-references/:propertyReferenceId/weg-memberships'],
  ['GET', '/api/v1/transactions/:transactionId/hausgeld-proposal'],
  ['GET', '/api/v1/transactions/:transactionId/settlement-proposal'],
  // „Person anlegen“ in „Darlehen anlegen“ (Issue #409; Entscheidung des Projektinhabers, 2026-12-06): a Party with type and
  // name only, with an `Idempotency-Key` of the intent (api-design.md §19.1). In the pinned inventory; its schema and DTO
  // are unchanged since the pin (only `createBody` is exported for client-contract.ts): the pin stays.
  ['POST', '/api/v1/parties'],
  ['GET', '/api/v1/parties'],
  ['GET', '/api/v1/acquisitions'],
  // „Erwerbe“, code PR 1 (VC-X-128; acquisition.md amendment of 2026-12-25, rules 2–6 and 13): the Acquisitions (§27.1)
  // with create, cancel, confirm (§28.1), the economic transfer (§58N) and the alignment (§58Q); the Ownerships (§25–§26)
  // with create, close, void, the ownership change and the reads of a day and of the history. `GET /acquisitions`,
  // `GET /loans` (with `acquisitionId`), `GET /parties`, `POST /parties` and `GET /property-references` are above. The pin
  // moved to b04aa8e with this code PR (above). Never §58B, §59D or a depreciation route; the split per owner came
  // with code PR 3 (below).
  ['POST', '/api/v1/acquisitions'],
  ['GET', '/api/v1/acquisitions/:acquisitionId'],
  ['POST', '/api/v1/acquisitions/:acquisitionId/cancel'],
  ['POST', '/api/v1/acquisitions/:acquisitionId/confirm'],
  ['POST', '/api/v1/acquisitions/:acquisitionId/economic-transfer-date'],
  ['POST', '/api/v1/acquisitions/:acquisitionId/align-ownerships-to-transfer'],
  ['POST', '/api/v1/ownerships'],
  ['POST', '/api/v1/ownerships/:ownershipId/close'],
  ['POST', '/api/v1/ownerships/:ownershipId/void'],
  ['GET', '/api/v1/property-references/:propertyReferenceId/ownerships'],
  ['POST', '/api/v1/property-references/:propertyReferenceId/ownership-changes'],
  // „Erwerbe“, code PR 2 (VC-X-128; rules 7, 8 and 13, decided questions 1 and 5): the costs and payment links (§27.2)
  // and the land/building allocations (§27.3). The bookings of „Zahlung verknüpfen“ are `GET /transactions` above. All in
  // the pinned inventory; their DTOs are the ones of b04aa8e (`git log b04aa8e..` over services/de-backend/src/api,
  // application and domains/acquisition names VC-X-10's request log and rate limit, which change no route and no DTO,
  // and code PR 1 with its merge): the pin stays. Never §58B, §59D or a depreciation route.
  ['POST', '/api/v1/acquisitions/:acquisitionId/costs'],
  ['GET', '/api/v1/acquisitions/:acquisitionId/costs'],
  ['POST', '/api/v1/acquisitions/:acquisitionId/costs/:costId/void'],
  ['POST', '/api/v1/acquisitions/:acquisitionId/payments'],
  ['GET', '/api/v1/acquisitions/:acquisitionId/payments'],
  ['POST', '/api/v1/acquisitions/:acquisitionId/payments/:paymentId/unlink'],
  ['POST', '/api/v1/acquisitions/:acquisitionId/land-building-allocation'],
  ['GET', '/api/v1/acquisitions/:acquisitionId/land-building-allocations'],
  // „Erwerbe“, code PR 3 (VC-X-128; rule 9): the split per owner (§27.4 with the movable parts of VC-X-120, read only under
  // decided question 1 variant B). In the pinned inventory; its answer is the one of b04aa8e: since then code PR 1 only
  // lifted it into the exported `ownerAllocationDto` with the same output (`api/owner-allocation.test.ts` unchanged), and
  // VC-X-10 changed no route and no DTO: the pin stays. Never §58B, §59D or a depreciation route.
  ['GET', '/api/v1/acquisitions/:acquisitionId/owner-allocation'],
  // „Steuern“, code PR 1 (VC-X-131; taxation.md amendment of 2026-12-25, rules 2 and 5, decided question 10): the tax-year
  // view of §58C at the property and the owner level, read only. In the pinned inventory; its answer is the one of
  // b04aa8e: code PR 1 only exports `taxYearDto` for types (`api/tax-years.test.ts` unchanged): the pin stays. Never an AfA
  // route (`/depreciation…`, `/building-value…`, §59D), never §58B (code PR 3); the Parties and PropertyReferences are above.
  ['GET', '/api/v1/property-references/:propertyReferenceId/tax-years/:year'],
  // „Steuern“, code PR 2 (VC-X-131; rules 7 and 8, decided questions 5 and 6): a classification with its history and its
  // three review steps (§56, §57; each step with `If-Match`, the create with an `Idempotency-Key`), and the acknowledgements
  // of a year (§58E Part 2; create with an `Idempotency-Key`, withdraw with `If-Match`). All in the pinned inventory and
  // unchanged since b04aa8e (`git log b04aa8e..` over api/tax-classifications.ts, api/tax-statements.ts, application and
  // domains/taxation is empty); the backend only exports `createBody`, `advisorBody`, `markBody`, `classificationDto`
  // and `acknowledgeBody` for types: the pin stays. Never an AfA route, never §58B (code PR 3).
  ['GET', '/api/v1/tax-classifications'],
  ['POST', '/api/v1/tax-classifications'],
  ['GET', '/api/v1/tax-classifications/:classificationId'],
  ['POST', '/api/v1/tax-classifications/:classificationId/confirm'],
  ['POST', '/api/v1/tax-classifications/:classificationId/advisor-confirm'],
  ['POST', '/api/v1/tax-classifications/:classificationId/mark-needs-review'],
  ['GET', '/api/v1/property-references/:propertyReferenceId/tax-years/:year/acknowledgements'],
  ['POST', '/api/v1/property-references/:propertyReferenceId/tax-years/:year/acknowledgements'],
  ['POST', '/api/v1/property-references/:propertyReferenceId/tax-years/:year/acknowledgements/:acknowledgementId/withdraw'],
  // „Steuern“, code PR 3 (VC-X-131 rule 9, decided question 8): the 15 % check of an Acquisition, reached from the view's
  // `acquisitions`. In the pinned inventory; its DTO gained `unlinkedCapitalized` with VC-X-138 (#647), which moved the pin
  // to fd7136e (above); the backend only exports `checkDto` of api/tax-meanings.ts for types. Not an AfA route: it reads
  // no depreciation, and the gates of „Erwerbe“ and „Steuern“ still forbid `depreciation`, `afa`, `building-value` and
  // `cost-classif` everywhere (api/acquisitions.test.ts, api/tax-years.test.ts).
  ['GET', '/api/v1/acquisitions/:acquisitionId/anschaffungsnahe-herstellungskosten'],
  // „Steuern“, „Nutzung im Jahr“ (VC-X-134 code PR 2; taxation.md §58ZA, decided questions 1–12): the use statements of
  // a property and year, entered with an `Idempotency-Key` of the intent and voided with `If-Match`. In the pinned
  // inventory since 967f21e (above); `git diff fca065b..27b7e69` over services/de-backend/src changes comments only and
  // the inventory is unchanged, so the pin stays. The backend only exports `voidUseStatementBody` for types.
  ['GET', '/api/v1/property-references/:propertyReferenceId/use-statements'],
  ['POST', '/api/v1/property-references/:propertyReferenceId/use-statements'],
  ['POST', '/api/v1/use-statements/:statementId/void'],
  // Finanzierung, step F2 (Issue #409; ui-guide.md §6.8): the plan (api-design.md §41.4), the remaining debt on a day and
  // the payments of a year, each also per property, and the lender's statements read and recorded with an
  // `Idempotency-Key` of the intent (§41.6). All routes are in the pinned inventory; their DTOs did not change since the
  // pin (`git log c644974..` over loan-terms.ts, loan-debt.ts, cents.ts and domains/financing names only the F1 commit,
  // which exported `createBody`): the pin stays. F2 only exports `toScheduleDto`, `toDebtDto` and `createBody` for types.
  ['GET', '/api/v1/loans/:loanId/schedule'],
  ['GET', '/api/v1/loans/:loanId/remaining-debt'],
  ['GET', '/api/v1/loans/:loanId/payments'],
  ['GET', '/api/v1/loans/:loanId/balance-statements'],
  ['POST', '/api/v1/loans/:loanId/balance-statements'],
  // Finanzierung, step F3 (Issue #409; ui-guide.md §6.8): the payment proposal of the plan for an unconfirmed outflow
  // (api-design.md §41.5), a read applied only through the split editor's draft; the Loans the editor offers come from
  // `GET /loans` above. In the pinned inventory; its DTO is unchanged (F3 only exports `toProposalDto` and extracts
  // `toPaymentsDto` for types, the answers byte for byte as before): the pin stays.
  ['GET', '/api/v1/loans/:loanId/payment-proposal'],
  // „Kassenbuch herunterladen“ over the transaction list (Issue #441; Entscheidung des Projektinhabers, 2026-12-10): the
  // Kassenbuch export of api-design.md §58S, both dialects, with the list's filters. In the pinned inventory; the route,
  // its query and its file are unchanged since the pin (`git log c644974..` over api/exports.ts, api/transaction-csv.ts
  // and application/exports.ts is empty; VC-X-81's `rentAllocation` filter is in the pin): the pin stays.
  ['GET', '/api/v1/exports/transactions.csv'],
  // „Daten exportieren (JSON)“ on the property detail in „Objekte“ (Entscheidung des Projektinhabers, 2026-12-25, point 3):
  // the property export of api-design.md §58S, a file handed to the browser; the cockpit reads no field of it. In the
  // pinned inventory since VC-X-04; the route and its answer headers are unchanged since the pin (`git log 5c0bbee..`
  // over api/exports.ts and application/exports.ts is empty): the pin stays.
  ['GET', '/api/v1/property-references/:propertyReferenceId/export.json'],
  // „Bearbeiten“ on the property detail (api-design.md §37.11 rule 6, VC-X-98, code PR (3)): the editable fields of one MRE
  // property with their `ETag`, and the change with `If-Match` and `Idempotency-Key`, which the DE backend writes to MRE
  // (rule 1: never from the browser). Both in the pinned inventory since #481: the pin stayed then.
  ['GET', '/api/v1/mre-properties/:mrePropertyId'],
  ['POST', '/api/v1/mre-properties/:mrePropertyId/amend'],
  // „Senden …“ in the month view and on a term (api-design.md §37.12 rule 5, question 7, VC-X-100, code PR (4)): the DE
  // backend's switch, and the sending with `Idempotency-Key`, which the DE backend makes in MRE (never the browser).
  ['GET', '/api/v1/mre-rent-notices/sending'],
  ['POST', '/api/v1/mre-rent-notices/send'],
  // „Vertrag ändern“ on the tenant detail (api-design.md §37.13 rule 8, VC-X-103, code PR (3)): the lease with its `ETag`,
  // and the change with `If-Match` and `Idempotency-Key`, which the DE backend writes to MRE (never the browser); the open
  // task „Mietplan in MRE prüfen“, read on the tenant detail and counted on the overview, and its „Geprüft“. All four in
  // the pinned inventory since dfe6983: the pin stays.
  ['GET', '/api/v1/mre-tenants/:mreTenantId/lease'],
  ['POST', '/api/v1/mre-tenants/:mreTenantId/lease/amend'],
  ['GET', '/api/v1/mre-lease-drifts'],
  ['POST', '/api/v1/mre-tenants/:mreTenantId/lease/drift-checked'],
  // VC-X-149 (api/financing.md Amendment of 2027-01-01; ui-guide.md §6.8 „Darlehensnehmer mit Datum“): the history of a
  // Loan's borrowers, the change with the Loan's ETag as `If-Match` and an `Idempotency-Key` of the intent, the void with
  // the period's `version`.
  ['GET', '/api/v1/loans/:loanId/borrower-changes'],
  ['POST', '/api/v1/loans/:loanId/borrower-changes'],
  ['POST', '/api/v1/loans/:loanId/borrower-changes/:borrowerPeriodId/void'],
];
