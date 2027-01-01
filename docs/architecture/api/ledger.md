# Ledger: financial accounts, transactions, bank import, categories

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§29](#29-financialaccount-api) | FinancialAccount API |
| [§30](#30-transaction-api) | Transaction API |
| [§31](#31-create-manual-transaction) | Create Manual Transaction |
| [§32](#32-bank-import-api) | Bank Import API |
| [§33](#33-transaction-split-command) | Transaction Split Command |
| [§34](#34-confirm-transaction) | Confirm Transaction |
| [§35](#35-correct-transaction) | Correct Transaction |
| [§36](#36-financial-categories-api) | Financial Categories API |

---

# 29. FinancialAccount API

Use `FinancialAccount`, not `Account`. DE references to a financial account use `financialAccountId`.

### Queries

```text
GET /api/v1/financial-accounts
GET /api/v1/financial-accounts/{financialAccountId}
```

### Commands

```text
POST /api/v1/financial-accounts
POST /api/v1/financial-accounts/{financialAccountId}/close
```

Account types (`accountType`, per `data-model.md` §16): `BANK`, `SECURITY_DEPOSIT`, `LOAN_SETTLEMENT`, `CASH`, `OTHER`. The MVP may support a narrower subset.

## 29.1 `POST /api/v1/financial-accounts` — contract

- **Domain owner:** Financial Ledger.
- **Authorization:** authenticated MRE identity; scoped to the caller's Realm; the account is created within that Realm.
- **Field mapping:** request/response fields match the domain model verbatim (`data-model.md` §16): `accountType`, `displayName`, `currency`, `status`, optional `iban`. The response id is `financialAccountId` (the domain `id`). A FinancialAccount has **no** `propertyReferenceId` — a cash account is not owned by one property; property associations live on Transactions/Splits, not on the account.
- **Inputs:**
  ```json
  {
    "accountType": "BANK",
    "displayName": "Girokonto ...",
    "currency": "EUR",
    "iban": "DE..."
  }
  ```
  `accountType` from the list above; `currency` must be supported (Phase 1: at least `EUR`); `iban` is optional and stored as an external identifier only, never as internal identity.
- **Outputs:** `201 Created` with the `FinancialAccount` (`financialAccountId`, `accountType`, `displayName`, `currency`, `status = OPEN`, Realm, timestamps).
- **Error codes:** `400` invalid/unsupported `accountType` or `currency`; `401/403` missing identity / wrong Realm; `409` an `Idempotency-Key` reused with a **different** payload.
- **Idempotency:** accepts an `Idempotency-Key`. The same key with a semantically identical payload returns the original account (idempotent replay, no second account created); the same key with a different payload returns `409`.
- **Side effects:** creates the account; writes an AuditRecord.

`POST /{financialAccountId}/close` sets `status = CLOSED`; historical Transactions remain valid (`data-model.md` §16). Rejected if the account is not in the caller's Realm.

## 29.2 Implementation (VC-1-03)

- **Validation (`400 VALIDATION_ERROR`, `details.fields[]` with `REQUIRED` / `INVALID_FORMAT`):** `accountType` from the five types; `displayName` trimmed, 1–200 characters; `currency` supported (Phase 1: `EUR`); `iban` optional, normalized (spaces removed, upper case) and checked for structure and the ISO 7064 mod-97 checksum. An `Idempotency-Key` must be 1–255 visible ASCII characters.
- **Idempotency:** the key is scoped to the Realm and the command. "Semantically identical" means the same **normalized** payload, so `DE89 3704 …` and `DE893704…` are one request. A replay answers exactly like the original (`201`, the same body as recorded at creation, e.g. still `OPEN` / `version 1` after the account was closed) with the header `Idempotent-Replayed: true`. Concurrent requests with the same key create exactly one account.
- **Close:** `200` with the account (`status = CLOSED`, `closedAt`, `version` +1, AuditRecord `CLOSED`). Closing a closed account is a `200` no-op without an AuditRecord. An id that is not a UUID is `400`; an unknown account or one of another Realm is `404`.
- **Response:** `financialAccountId`, `mreRealmId`, `accountType`, `displayName`, `currency`, `iban` (normalized or `null`), `status`, `createdAt`, `closedAt`, `version`.

## 29.3 Read and list FinancialAccounts (VC-X-25, implemented; issue #160)

The queries of §29's route list. A deposit's `holdingFinancialAccountId` (§47.1) is chosen from the list filtered by `accountType=SECURITY_DEPOSIT`.

- **Authorization:** the caller's Realm only. Another Realm's or an unknown id → `404`; an id that is not a UUID → `400`.
- **Single read** (`GET /financial-accounts/{financialAccountId}`): the response of §29.2, with `ETag: "<version>"` (§16.1).
- **List** (`GET /financial-accounts[?status=&accountType=&page=&pageSize=]`): `{ items, page, pageSize, total }`, as §41.1.
  - `page` ≥ 1 (default 1), `pageSize` 1–200 (default 50);
  - optional filters `status` (`OPEN`, `CLOSED`) and `accountType` (the five types of §29), each comma-separated; unknown values → `400`;
  - order: `displayName` case-insensitive ascending (`lower(display_name)`, as §19; `displayName` is required here), then `createdAt`, then id;
  - count and page in one snapshot;
  - unknown parameters, an unknown filter value or a `page`/`pageSize` out of range → `400 VALIDATION_ERROR` with `details.fields[]` (as §29.2);
  - items as the single read, without `ETag`.
- **Tests (implementation):** more than one page; an unknown parameter (`?statuss=CLOSED`) → `400`; mixed-case `displayName`s sort case-insensitively; both filters combined; another Realm's id → `404`.
- **As implemented (VC-X-25):** both lists in `reads.e2e.test.ts`. No index on `lower(display_name)` yet: a Realm holds a handful of accounts and references, and a migration now would collide with VC-7-02's 0046 in flight. Add one (as `party_realm_name_idx`, 0016) with the next migration once lists grow. **VC-X-26 (done):** migration 0047 (VC-7-03, §58B) adds `financial_account_realm_name_idx` and `property_reference_realm_name_idx`; a test reads the plan of both lists' first page (`tax-weg-guards.test.ts`).
- **Nothing is written,** no AuditRecord.

---

# 30. Transaction API

### Queries

```text
GET /api/v1/transactions
GET /api/v1/transactions/{id}
GET /api/v1/property-references/{propertyReferenceId}/transactions
```

The Kassenbuch as CSV with these filters, `GET /api/v1/exports/transactions.csv`, is §58S (VC-X-04).

Useful filters:

- date range
- account
- property
- status
- `reviewable` (pre-classification transactions: `status` ∈ { `IMPORTED`, `UNREVIEWED` })
- financial category
- counterparty
- source
- unreconciled
- needs review

## 30.1 Implementation (VC-X-21)

- **`GET /api/v1/transactions/{id}`:** `200` with the Transaction (§31.2 plus the confirmation and correction fields) and its `splits` (as §33.2, in position order), with `ETag: "<version>"` for the next `If-Match` (§16.1). Both are read in one snapshot. Unknown or foreign → `404`, a malformed id → `400`.
- **`GET /api/v1/transactions`:** `200` with `{ items, page, pageSize, total }` (§11), newest booking first (then creation, then id). `items` are Transactions without their splits. Filters, all optional and combined with AND:
  - `financialAccountId`;
  - `status`: a comma-separated list, any of them;
  - `provenance` (the source of §30): a comma-separated list of `MANUAL`, `BANK_CSV`, `BANK_API`, `MIGRATION`, `CORRECTION`, any of them (e.g. `provenance=BANK_CSV` for imported ones); another value is `400`. A correction's reversal and replacement are `CORRECTION` (data-model §17.8): for a corrected import, `provenance=BANK_CSV` still lists the `CORRECTED` original but not its reversal and replacement, and with `current=true` the whole chain drops out (the original by status, the replacement by provenance; review notes on #35 and #36);
  - `reviewable=true`: `IMPORTED` or `UNREVIEWED`, and together with `status` both must hold;
  - `propertyReferenceId`: the Transaction's own **or** one of its splits';
  - `financialCategoryCode`: at least one split of that category (a code such as `RENT_BASE`). Unsplit Transactions never match. A deactivated category still matches its historical splits. An unknown code matches nothing, unlike in the split commands (§33), where it is `400 UNKNOWN_CATEGORY`: a read filter for a code that has no splits is an empty answer, not an error (review note on #34). A malformed code is `400`;
  - `bookingDateFrom` / `bookingDateTo`: inclusive, `400 INVALID_RANGE` when inverted;
  - `current=true`: only the current Transactions of §35.3, i.e. `CONFIRMED` or `RECONCILED` and not a reversal. A chain shows only its last member: neither the `CORRECTED` originals nor their reversals. Combined with `status` like the other filters, so `current=true&status=RECONCILED` lists the reconciled ones and `current=true&status=CORRECTED` lists nothing. Summing a `current=true` list (signed by `direction`, over all pages) gives the net effect of §35.3 per account and period; per category and PropertyReference the current Transactions' splits are needed, since the list items carry none (review note on #31).
  - `rentAllocation`: a comma-separated list of `NONE`, `PARTIAL`, `FULL`, any of them: the Transactions whose rent allocation (§30.1A) is in one of these states, e.g. `rentAllocation=NONE,PARTIAL` for „Mietanteil noch frei“. Each item of both lists carries the field `rentAllocation` (§30.1A, VC-X-81).
- **`GET /api/v1/property-references/{propertyReferenceId}/transactions`:** the same list with `propertyReferenceId` taken from the path (the Transaction's own or one of its splits'), with the same filters and paging. A `propertyReferenceId` query parameter is unknown there (`400`). An unknown or foreign PropertyReference is `404 NOT_FOUND` with `details.propertyReferenceId`, not an empty page; a malformed id is `400`.
- **Paging:** `page` starts at 1. `pageSize` is 1–200, default 50. `total` and `items` come from the same snapshot.
- **Query plan (VC-X-19, migration 0015):** the page's ids are read in list order from the index `(mre_realm_id, booking_date DESC, created_at DESC, id DESC)`, and the scan stops at offset + limit. Only then is the DTO read for those rows, so the two link subqueries (`reversalTransactionId`, `replacementTransactionId`) run once per row of the page, each an index probe, and never for the rows the offset skips. A plan test (`EXPLAIN`) holds this. A deep page still walks its offset in the index; keyset paging is a later choice.
- **Refusals:** unknown parameters are `400`.
- **Realm:** only the caller's Realm is ever read; another Realm's ids simply match nothing.
- **No match possible:** `status` together with `reviewable=true` without a common status (e.g. `status=CONFIRMED&reviewable=true`) is an empty page, not an error.
- **Raw list:** without `status` or `current` the list also holds `CORRECTED` originals, reversals and `IGNORED` Transactions.
- **Not yet:**
  - The filters for counterparty (no counterparty fields on Transactions yet), unreconciled (Phase 4, reconciliation) and needs review (meaning still open). For rent, the list has the field and filter `rentAllocation` (§30.1A, #381 part 2, VC-X-81, implemented); a general "unreconciled" stays open.

## 30.1A Rent allocation in the list (#381 part 2, VC-X-81, implemented: no migration)

**Status:** **implemented** (VC-X-81; no migration; "As implemented (VC-X-81)" at the end of this section). The ten open questions were decided **as proposed** (Entscheidung des Projektinhabers, 2026-11-17; "Decided" below). Specified in the docs PR #382; backend and the cockpit's Buchungsliste in **one** PR, after part 1 of #381 (the honest status filter). One field on the list items and one filter on §30.1's list; no write, no migration, no new route, no new error code. `RECONCILED` keeps its meaning of §35.4 and P4-D3: nothing here sets it or reads it as "rent matched".

**Decided by the owner on 2026-11-16 (chat)** (Entscheidung des Projektinhabers, 2026-11-16): „Ja: Spec, dann bauen“, for part 2 of #381: first a short spec section in api-design and a backlog row (a field in the list DTO and a filter), then backend and list in one PR, after part 1. Not decided and not proposed: setting `RECONCILED` after a rent reconciliation (the status makes a Transaction not correctable, §35.4; P4-D3 left it open on purpose).

**Why:** a confirmed rent payment that was split, confirmed and fully matched to a term still reads „Bestätigt“ in the Buchungsliste. Whether its rent share is matched shows only in the detail („Davon bestätigt zugeordnet“, „Noch frei“, from §37.2's per-Transaction read) and on the page „Mietabgleich“. The list cannot answer „which confirmed rent payments are still free?“ without opening each one.

### The definitions (exactly §37.1's cash rules and §37.2's per-Transaction read)

The list reuses the definitions behind the detail, so the list and the detail never disagree:

- **Rent share** (`rentAmount`) = §37.2's `rentCash`: the sum of the Transaction's splits in the categories `RENT_BASE`, `RENT_OPERATING_COST_ADVANCE`, `RENT_OPERATING_COST_SETTLEMENT` (P4-D3; `RENT_CATEGORIES` of `domains/rent-reconciliation/reconciliation.ts`, the same list as the cash guard of 0030/0031). Splits of any other category, and the unsplit rest of a Transaction, are not rent share. A counted Transaction's splits are frozen (§34.2), so its rent share never changes.
- **Allocated** (`allocatedAmount`) = §37.2's `matchedTotal`: Σ `matchedAmount` of the Transaction's **`CONFIRMED`** reconciliations. `SUGGESTED`, `REJECTED` and `RELEASED` ones never count (open question 2). The MRE write-back state (§37.4, §37.5) plays no part: a `CONFIRMED` match is allocated whether or not it was written back.
- **Free** (`freeAmount`) = §37.2's `available` = rent share − allocated (`availableOf`, §37.1). The cash guard of 0030 (`RENT_CASH_EXCEEDED`) keeps it ≥ 0.
- **Allocatable** (the field is not `null`): the Transaction is **counted** (§37.1: `CONFIRMED` or `RECONCILED`, and not a reversal), it is an **`INFLOW`**, and its rent share is > 0. These are checks 3–5 of §37.1's order: exactly the Transactions a match can name (open questions 1 and 3).

### The list item field `rentAllocation`

Every item of `GET /api/v1/transactions` and of `GET /api/v1/property-references/{propertyReferenceId}/transactions` gains one field:

- `rentAllocation`: `null` when the Transaction is not allocatable (above); else
  - `state`: `NONE` (allocated = 0), `PARTIAL` (0 < allocated < rent share) or `FULL` (allocated ≥ rent share; by the cash guard only `=` occurs, and `≥` leaves no fifth case);
  - `rentAmount`, `allocatedAmount`, `freeAmount`: Money as §31 (`{ "amount": "850.00", "currency": "EUR" }`, the fixed-scale digit string of `Money.toJSON`, never a float). The client never subtracts: `freeAmount` is given (open question 9).
- **Example** (850.00 rent share, one confirmed match of 600.00): `"rentAllocation": { "state": "PARTIAL", "rentAmount": { "amount": "850.00", "currency": "EUR" }, "allocatedAmount": { "amount": "600.00", "currency": "EUR" }, "freeAmount": { "amount": "250.00", "currency": "EUR" } }`.
- **Why `null` and not a fourth state:** an unconfirmed Transaction, a reversal, a `CORRECTED` original, an `IGNORED` one, an `OUTFLOW` and a Transaction without a rent split cannot be allocated at all; a state `NOT_APPLICABLE` would invite a badge on every row. `null` says „nothing to allocate“, as §37.2's `available` is `null` for cash that is not counted.
- **The whole Transaction's rent share,** also in the PropertyReference's list: a Transaction listed there because one of its splits names the PropertyReference shows the rent share of all its rent splits, as the detail does. Reconciliations are per Transaction, not per split.
- **Only the lists.** `GET /transactions/{id}` (the detail reads §37.2 beside it), the command responses that use `toDto` and the Kassenbuch export's columns (§58S) are unchanged (open questions 5 and 6).

### The filter `rentAllocation`

- **Query** (strict, §58W): `rentAllocation`, a comma-separated list of `NONE`, `PARTIAL`, `FULL`, any of them, parsed by §30.1's `anyOf` helper as `status` and `provenance` are (open question 4). An empty value, an empty element, another case or another value is `400 VALIDATION_ERROR` with `{ "field": "rentAllocation", "code": "INVALID_FORMAT" }` (since VC-X-117 (api-design.md §90A) `INVALID_ENUM`) (the plain name, as `status` on this route, §58W "As implemented (VC-X-61)"); given twice it is refused as every repeated key (§58W decision 5).
- **„Mietanteil noch frei“** is `rentAllocation=NONE,PARTIAL`: allocatable Transactions with a free rest.
- **Meaning:** a Transaction matches when it is allocatable **and** its `state` is in the list. A Transaction whose field would be `null` never matches any value.
- **Combination:** AND with every other filter of §30.1, as they combine with each other. `rentAllocation` alone already implies `current=true`'s set (counted ⊂ current), so `current=true` adds nothing; `status=UNREVIEWED&rentAllocation=NONE` is an empty page, not an error (as `status` with `reviewable=true`, §30.1 "No match possible"). With `financialCategoryCode` or `propertyReferenceId` the rent share is still the whole Transaction's.
- **Paging and order:** unchanged (§30.1, §58W): `page`, `pageSize`, newest booking first; `total` counts the filtered set in the same snapshot.
- **The export** (§58S) accepts the filter too, because §58S takes §30.1's filters through the same `filtered` function so the two never diverge; it adds no column (open question 5).
- **Not a status filter:** the filter reads the reconciliations, never `status`; the `status` values and `current=true` keep their meaning (part 1 of #381 changes only the cockpit's offer of them).

### In the database and the code (performance)

- **One aggregate per page, in the list's snapshot.** §30.1's list already reads count, page ids and rows in one `REPEATABLE READ READ ONLY` transaction. After the rows, **one** further statement reads, for the page's ids only, the rent share (Σ `transaction_split.amount` joined to `financial_category` with `code IN RENT_CATEGORIES`, grouped by `transaction_id`) and the allocated sum (Σ `rent_payment_reconciliation.matched_amount` with `status = 'CONFIRMED'`, grouped by `transaction_id`), both restricted to the caller's Realm. Never a query per row; never for the rows the offset skips (as VC-X-19's link subqueries). The field is derived from these two sums and the row's `status`, `correction_role` and `direction`.
- **The filter** is a predicate in `filtered` (`transaction-reads.ts`): the counted, `INFLOW` and rent-share conditions on the row, and two correlated sums (rent share, allocated) compared per the requested states. It is built from the same SQL fragments as the page aggregate, so the filter and the field cannot disagree (one helper, tested against both).
- **Indexes:** the rent sum reads `transaction_split_position_key (transaction_id, position)` (0008); the allocated sum reads the partial unique index `rent_payment_reconciliation_confirmed_key (transaction_id, mre_tenant_id, mre_rent_term) WHERE status = 'CONFIRMED'` (0030). **No migration.** A plan test (`EXPLAIN`, as VC-X-19) holds that the page aggregate and the filter probe these two indexes and scan neither table sequentially, with a counter-check (the partial index dropped in the test's transaction turns the plan to a scan). The filtered count walks the Realm's filtered rows as every other filter does; a Realm has a few thousand Transactions a year.
- **Domains:** the rule (`rentAllocationOf(counted, direction, rentCash, matchedTotal)` → the field or `null`) lives beside `availableOf` in `domains/rent-reconciliation`, so the detail's `available` and the list's `freeAmount` are one function. The Ledger domain gains no import of rent-reconciliation; the PostgreSQL adapter (which may import both, architecture.test.ts) reads both sums, and the list use case returns the field beside each Transaction.
- **Realm isolation:** both sums and the filter's subqueries carry `mre_realm_id = caller's Realm` besides the composite foreign keys (0030, 0045); another Realm's reconciliations of a colliding id never count.
- **No write:** a pure read. No AuditRecord, no `version` or `ETag` change, no MRE call, no `Idempotency-Key`.

### The cockpit (Buchungsliste, in the same PR)

- **Badge** in the status cell, below the `StatusBadge`, only when `rentAllocation` is not `null` (open question 7); the text says the state, the colour only repeats it (ui-guide §4.1, §4.3):
  - `FULL`: „Miete zugeordnet“;
  - `PARTIAL`: „Miete teilweise zugeordnet“, followed by „noch frei“ and `freeAmount` in the money format of the list (e.g. „noch frei 250,00 €“);
  - `NONE`: „Miete nicht zugeordnet“ (not „Miete offen“: „offene Miete“ reads as a rent arrear of the tenant).
- **Shortcut** „Mietanteil noch frei“: a checkbox in the row of „Nur zu prüfende …“ and „Nur aktuelle …“, which sends `rentAllocation=NONE,PARTIAL` and is restored from the URL like the others; a refusal is shown at the checkbox as the other filter errors (open question 8). No automatic coupling with the status checkboxes: a status choice without „Bestätigt“ gives an empty list, as today with `current`.
- **Labels** in `labels.ts` beside the status labels; the texts go into ui-guide (the Buchungsliste's section) with the implementation PR. The cockpit's pin (`BACKEND_PIN`) moves to the backend commit; `USED_ROUTES` is unchanged (no new route).

### Inventory and the parameter catalogue

No route is added: `docs/development/api-inventory.md` is unchanged. §58W's route table (the parameter catalogue) gains `rentAllocation` (comma list) on `/transactions`, `/property-references/:propertyReferenceId/transactions` and `/exports/transactions.csv`, recorded under an "As implemented (VC-X-81)" here by the implementation PR, as §58W's decision 8 asks.

### Tests the implementation needs

- **Domain:** `rentAllocationOf` at each boundary: allocated 0, one cent, rent share − one cent, equal; `null` for each reason (unconfirmed, `IGNORED`, reversal, `CORRECTED`, `OUTFLOW`, no rent split, a rent share of 0.00 if one can occur); `freeAmount` equals `availableOf`.
- **Repository / API:** the field on a page with mixed rows (rent and non-rent, several matches on one Transaction, one Transaction over two terms); `RELEASED`, `SUGGESTED` and `REJECTED` not summed; a release turning `FULL` into `PARTIAL` or `NONE`; a correction's replacement starting at `NONE` and its `CORRECTED` original `null`; the PropertyReference list with a split of another PropertyReference; the filter alone, with `status`, `current`, `financialAccountId`, `propertyReferenceId`, `bookingDate*`; `total` and `items` agreeing over two pages; each `400` (empty, `OPEN`, lower case, repeated key); the export with the filter (rows filtered, columns unchanged).
- **List and detail agree:** for every Transaction of a seeded Realm, `rentAllocation` matches §37.2's read (`rentAmount` = `rentCash`, `allocatedAmount` = `matchedTotal`, `freeAmount` = `available`; `null` exactly when `available` is `null`, `direction` is `OUTFLOW` or `rentCash` is `null`).
- **Unchanged:** every list answer without the parameter is unchanged but for the new field (the recorded answers updated by that field alone); money sums, AuditRecords and versions unchanged by any list read.
- **Realm isolation:** Realm B's reconciliations never in Realm A's sums or filter; Realm B's request with A's ids an empty page.
- **Plan test** as above, with its counter-check.
- **Cockpit:** each badge text and none for `null`; the shortcut writes and restores the URL; a `400` shown at the checkbox; the e2e run (Durchstich) shows „Miete nicht zugeordnet“ before and „Miete zugeordnet“ after the confirmed match.
- **Mutations** (each alone, restored byte for byte): `RELEASED` summed; `SUGGESTED` summed; the `INFLOW` condition dropped; the reversal condition dropped; `FULL` at `>` instead of `≥`; the Realm condition dropped from the allocated sum; the filter built without the counted condition; the aggregate run per row (the plan or a query counter turns red).

### Open questions for review (decided as proposed, see "Decided" below)

1. **`null` or a state for "nothing to allocate".** **Proposal:** `null` whenever the Transaction is not counted, not `INFLOW` or has no rent share, so the cockpit shows a badge only where a match is possible. **Alternative:** a fourth state `NOT_APPLICABLE` (always an object), or `null` only without a rent share and a state `NOT_COUNTED` for an unconfirmed rent payment.
2. **Which reconciliations count as allocated.** **Proposal:** `CONFIRMED` only, as §37.2's `matchedTotal` and the cash guard; `RELEASED` gives its cash back, `SUGGESTED` and `REJECTED` never held any. **Alternative:** count `SUGGESTED` ones too, or show them separately (`suggestedAmount`), so a pending suggestion is visible in the list.
3. **An `OUTFLOW` with a rent split** (e.g. a rent repaid to a tenant). **Proposal:** `null`, as §37.1 refuses to match it (`TRANSACTION_NOT_INFLOW`); otherwise it would read „Miete nicht zugeordnet“ forever. The detail's „Noch frei“ (§37.2's `available`) still shows its rent share as free; the implementation PR may align the detail's text for an `OUTFLOW` („nicht zuordenbar“). **Alternative:** follow §37.2 exactly and show such a Transaction as `NONE`.
4. **The filter's form.** **Proposal:** `rentAllocation` as a comma list of the states (`NONE,PARTIAL` for „noch frei“), with the existing `anyOf` helper and its refusals. **Alternative:** a single alias `rentAllocation=OPEN` (= `NONE` or `PARTIAL`), or a boolean `rentFree=true`.
5. **The export.** **Proposal:** the export accepts the filter (§58S takes §30.1's filters through the same function) and adds no column. **Alternative:** the export refuses it (`400`, an unknown parameter there), or also adds the three amounts and the state as columns (a change of VC-X-04's columns).
6. **The single read and the command responses.** **Proposal:** only the two lists carry the field; `GET /transactions/{id}` and the commands stay as they are, and the detail keeps reading §37.2. **Alternative:** add it to `GET /transactions/{id}` too, for a uniform DTO.
7. **The badge texts.** **Proposal:** „Miete zugeordnet“, „Miete teilweise zugeordnet · noch frei 250,00 €“, „Miete nicht zugeordnet“, and no badge for `null`. **Alternative:** „Miete offen“ for `NONE`, as in the issue (risk: read as a rent arrear); or „Mietanteil frei“ / „Mietanteil teilweise frei“ to echo the filter.
8. **The shortcut.** **Proposal:** a checkbox „Mietanteil noch frei“ beside „Nur aktuelle …“, sending `rentAllocation=NONE,PARTIAL`. **Alternative:** a select „Mietzuordnung“ with „alle / nicht zugeordnet / teilweise / vollständig / noch frei“.
9. **`freeAmount` in the field.** **Proposal:** yes: the client shows money and never computes it. **Alternative:** only `rentAmount` and `allocatedAmount`, the cockpit subtracts (as decimal strings).
10. **The field's name.** **Proposal:** `rentAllocation` (the cockpit's „Zuordnung“), distinct from `RECONCILED` and from the resource name `rent-reconciliations`, so nobody reads it as the status. **Alternative:** `rentReconciliation` or `rentCoverage` (the latter is §37.2's per-term word, with other states).

### Decided (Entscheidung des Projektinhabers, 2026-11-17)

> #382: alles wie vorgeschlagen, alle zehn Punkte. Nur bestätigte Zuordnungen zählen, passend zu `matchedTotal` und „noch frei“ an anderer Stelle; der Export übernimmt den Filter ohne neue Spalte, damit das Kassenbuch als Datei unverändert bleibt.

So, each as proposed: (1) `null` when there is nothing to allocate (not counted, not `INFLOW`, no rent share), no fourth state; (2) only `CONFIRMED` reconciliations count (`SUGGESTED`, `REJECTED`, `RELEASED` never); (3) an `OUTFLOW` with a rent split is `null`; (4) the filter is a comma list of `NONE`, `PARTIAL`, `FULL`, no alias; (5) the export accepts the filter and adds no column; (6) only the two lists carry the field, not `GET /transactions/{id}` nor the command responses; (7) the badge texts „Miete zugeordnet“, „Miete teilweise zugeordnet · noch frei …“, „Miete nicht zugeordnet“, none for `null`; (8) the shortcut is a checkbox „Mietanteil noch frei“ (`rentAllocation=NONE,PARTIAL`, a URL parameter); (9) `freeAmount` is in the field; (10) the name is `rentAllocation`. **Not** decided and not done: setting `RECONCILED` (§35.4, P4-D3).

### As implemented (VC-X-81)

No migration, no new route (`docs/development/api-inventory.md` and `yarn api:inventory:check` unchanged, 177 routes), no new error code, no write.

1. **Rule** (`domains/rent-reconciliation/reconciliation.ts`): `rentAllocationOf({ counted, direction, rentCash, matchedTotal })` → `RentAllocation | null` beside `availableOf`; `RENT_ALLOCATION_STATES`. `freeAmount` and `availableOf` go through one private function (`freeRentOf`); the cash rules' "counted" is one function `isCounted(status, correctionRole)`, used by `checkMatch`, §37.2's per-Transaction read and the list. A rent share of `0.00` (only possible with a zero split, which §33 refuses) is `null`, as `checkMatch` refuses it (`NO_RENT_CASH`).
2. **Ledger port** (`domains/ledger/transaction-query.ts`): `TransactionFilter.rentAllocation` and `TransactionPage.rentSums` (by Transaction id: `rentCash` or `null`, `matchedTotal`). The Ledger domain names the three states only to carry the filter and imports nothing of rent-reconciliation (architecture.test.ts).
3. **PostgreSQL** (`infrastructure/postgres/transaction-rent-sums.ts`): one SQL fragment (`rentSums`) correlated to `ledger_transaction`, both sums held to the caller's Realm; the page aggregate `rentSumsOfPage` (one statement after the page's rows, in the list's `REPEATABLE READ READ ONLY` snapshot, `CROSS JOIN LATERAL` over the page's ids only) and the filter `rentAllocationPredicate` in `filtered` (counted, `INFLOW`, rent share > 0, the state by `CASE` from the same fragment) use it. An empty state list matches nothing (`matchesNothing`). The currency of both sums is the Transaction's (composite foreign keys of 0008 and 0030).
4. **Use case** (`application/read-transactions.ts`): both lists return `{ transaction, rentAllocation }` items, applying `rentAllocationOf` to the page's sums; a page whose sums miss an item is an error, never a silent `null`. **API** (`api/transaction-dto.ts`): `rentAllocation` parsed by `anyOf(RENT_ALLOCATION_STATES)` on both lists and, through the shared schema, on the export; `sendPage` adds `rentAllocation` (`toRentAllocationDto`) after the Transaction's fields. `toDto` is unchanged, so the single read and every command response are too. `client-contract.ts` gains `RentAllocationDto` and `TransactionListItemDto`.
5. **Plan** (`transaction-rent-allocation-plan.test.ts`, 20 Realms × 500 confirmed rent payments, every other one with a `CONFIRMED` and a `RELEASED` match): the page aggregate is exactly one statement per list read; the rent sum reads `transaction_split_position_key`, the allocated sum `rent_payment_reconciliation_confirmed_key`, each once per row of the page (50 loops for page 2, never for the skipped rows), neither table sequentially; the filtered count and page probe the same two indexes. Counter-check: with the partial index dropped in a rolled-back transaction the allocated sum no longer uses it and reads more rows than the page has matches.
6. **The answers recorded before VC-X-61** (`query-parameters-golden/before-vc-x-61.json`, §58W) were written again: they differ only by `,"rentAllocation":null` after each list item's last field (11 items in 5 answers); with it removed every answer, the CSV exports included, is the earlier record byte for byte.
7. **Parameter catalogue** (§58W decision 8): the rows `/transactions`, `/property-references/:propertyReferenceId/transactions` and `/exports/transactions.csv` of §58W's route table name `rentAllocation`.
8. **Cockpit** (Buchungsliste): the badge under the `StatusBadge` (`RentAllocationBadge`, labels in `labels.ts`: `FULL` success, `NONE` and `PARTIAL` warning, ui-guide §4.1); the shortcut „Mietanteil noch frei“ as a checkbox in the row of „Nur zu prüfende …“ and „Nur aktuelle …“, a URL parameter (`?rentAllocation=NONE%2CPARTIAL`) restored from the URL, its refusal shown at the checkbox; another state in the URL (a typed `FULL`) is named under the checkbox and dropped by „Filter anwenden“, as an unoffered status. The client refuses a page whose `rentAllocation` breaks this section (on an item that cannot be allocated, a wrong state, amounts that do not add up as cents, another currency). The Durchstich's fake answers the field through the backend's own rule and mapping. `BACKEND_PIN` moved to the backend commit (DTO change); `USED_ROUTES` unchanged.
9. **Not done:** the detail's text for an `OUTFLOW` with a rent split (open question 3's "may align"): §37.2's read still shows its rent share as „Noch frei“; the list shows nothing for it. The ui-guide sentence for the Buchungsliste is proposed in the PR, not written here (ui-guide is changed by its own PR).

---

# 31. Create Manual Transaction

```text
POST /api/v1/transactions
```

Manual creation should be allowed but provenance must be explicit.

Example:

```json
{
  "financialAccountId": "...",
  "bookingDate": "2026-09-01",
  "amount": {
    "amount": "1250.00",
    "currency": "EUR"
  },
  "direction": "INFLOW",
  "description": "Rent September",
  "propertyReferenceId": "...",
  "provenance": "MANUAL"
}
```

## 31.1 Contract

- **Domain owner:** Financial Ledger.
- **Authorization:** MRE identity; Realm-scoped; the target `financialAccountId` must belong to that Realm.
- **Inputs:** `financialAccountId` (required), `amount` (non-negative Money + `currency`, required), `direction` `INFLOW|OUTFLOW` (required), `bookingDate` (required); optional `valueDate`, `description`, `propertyReferenceId`, `rentalContractReferenceId`; `provenance = MANUAL`.
- **Outputs:** `201 Created` with the Transaction (`status = UNREVIEWED`).
- **Error codes:** `400` negative amount, missing `direction`, amount not representable in the currency scale, or unsupported currency; `404` unknown / other-Realm `financialAccountId`; `409` an `Idempotency-Key` reused with a **different** payload.
- **Idempotency:** accepts an `Idempotency-Key`. The same key with a semantically identical payload returns the original Transaction (no duplicate); the same key with a different payload returns `409`.
- **Side effects:** creates one Transaction; writes an AuditRecord.

## 31.2 Implementation (VC-1-04)

- **Money:** `amount` is `{ "amount": "<decimal string>", "currency": "EUR" }`. A JSON number or exponent notation is `400` (no float in transit). Field codes: `NEGATIVE_AMOUNT`, `SCALE_EXCEEDED` (more than two decimals for EUR, never rounded), `UNSUPPORTED_CURRENCY`, `AMOUNT_OUT_OF_RANGE`; `CURRENCY_MISMATCH` when it differs from the account's currency (no FX, data-model §17.7). Zero is allowed (non-negative, §17.4).
- **Dates:** `bookingDate` (required) and `valueDate` are real calendar dates `YYYY-MM-DD` within 1900–2100 (§88); timestamps or impossible dates are `400 INVALID_FORMAT`, other years `400 OUT_OF_RANGE`. Stored as `date`, never as a timestamp.
- **Optional fields:** an explicit `null` for `valueDate`, `description` or `propertyReferenceId` means the same as omitting it.
- **References:** `financialAccountId` and the optional `propertyReferenceId` must exist **in the caller's Realm**, otherwise `404` (same answer for unknown and foreign). The schema enforces this too (composite foreign keys with the Realm).
- **Decisions not fixed by §31.1:**
  - **Closed account → `409 CONFLICT`** with `details.reason = "ACCOUNT_CLOSED"`. Earlier Transactions stay valid (data-model §16), only new ones are refused. The account is locked `FOR SHARE` while posting, so a concurrent close waits and cannot slip in between check and insert.
  - **`rentalContractReferenceId` → `400 NOT_SUPPORTED`** until `RentalContractReference` exists (VC later), instead of storing an unchecked id.
  - `provenance` may be omitted or `MANUAL`; anything else is `400` (other provenances come from imports).
- **Idempotency:** as §15. The fingerprint is the normalized payload (`"1250"` and `"1250.00"` are one request; id case is ignored). A replay answers with the Transaction as created, before any check, so it still succeeds after the account was closed. A **rejected** request rolls back its key claim: the client may fix the request and retry with the same key.
- **Response:** `transactionId`, `mreRealmId`, `financialAccountId`, `amount`, `direction`, `bookingDate`, `valueDate`, `description`, `propertyReferenceId`, `provenance`, `status`, `createdAt`, `version`.

## 31.3 Amend an unconfirmed Transaction (VC-X-16)

```text
POST /api/v1/transactions/{id}/amend
```

An explicit command, not a `PATCH` (§3). A confirmed Transaction is never amended; it is corrected (§35).

- **Body:** only the fields to change, at least one. The fields are `financialAccountId`, `amount`, `direction`, `bookingDate`, `valueDate`, `description` and `propertyReferenceId`, with the rules of §31.2. An explicit `null` clears `valueDate`, `description` or `propertyReferenceId`. Unknown keys and an empty body are `400`.
- **Amendable:** `IMPORTED`, `UNREVIEWED`, `CLASSIFIED`. Otherwise `409 CONFLICT` with `reason = "NOT_AMENDABLE"` and the `status`. For a confirmed Transaction use `correct`; for an `IGNORED` one, `restore` it first.
- **Imported Transactions** (`provenance` not `MANUAL`) keep the values of their bank row: account, amount, direction, dates **and `description`**.
  - Changing any of them is `409 CONFLICT` with `reason = "IMPORTED_FIELDS_FIXED"` and `fields`. Only `propertyReferenceId` changes. Repeating a current value is fine.
  - `description` is the bank's Verwendungszweck, and its only copy (AGENTS.md §22: source information is not destroyed). Review items compare it side by side (§32.3), and rent matching reads it (§38).
  - A note of the user's own comes later as a separate field.
  - A wrong bank row is ignored, or corrected after confirmation, which keeps the original and its import identity (§35.3).
- **Account:**
  - The target must be in the Realm (`404`) and in the amount's currency (`400 CURRENCY_MISMATCH`).
  - Moving to a **different, closed** account is `409 ACCOUNT_CLOSED`. The Transaction's own account may have been closed since, as in §35.2.
  - The account is locked `FOR SHARE` after the Transaction (lock order §35.5).
- **Splits:**
  - A changed amount invalidates the split set of a `CLASSIFIED` Transaction. The set is dropped, and the Transaction returns to `UNREVIEWED` (only manual Transactions can change their amount).
  - The response carries `splitsDropped: true` next to the Transaction's fields and the new `status`, and the AuditRecord carries `splitsDropped` too. Otherwise the response has `splitsDropped: false`.
  - Other changes keep the split set, and with it `CLASSIFIED`.
- **`200`** with the Transaction (version + 1, AuditRecord `AMENDED` with each changed field's old and new value) and `splitsDropped`. Values equal to the current ones are a `200` no-op without a new version or AuditRecord (naturally idempotent, like §33).
- **Concurrency:** the row lock serializes two amendments. With `If-Match` (§16.1) the second of two edits based on the same version gets `412 VERSION_CONFLICT` instead of silently overwriting the first; without it, the later one wins.

## 31.4 Ignore and restore (VC-X-16)

```text
POST /api/v1/transactions/{id}/ignore     { "reason": "…" }
POST /api/v1/transactions/{id}/restore
```

- **`ignore`:**
  - Takes an `IMPORTED`, `UNREVIEWED` or `CLASSIFIED` Transaction to `IGNORED` (domain-model §21). It is then excluded from ledger totals, not confirmable and not amendable. Its splits are kept and cannot be replaced through the API (§33 refuses `IGNORED`).
  - That freeze is enforced by the application, not the database: `transaction_split_frozen` (0009) covers only the confirmed states. `restore` therefore relies on the splits being unchanged, and a later confirmation still re-checks the sum (0010).
  - `reason` is required (trimmed, 1–500) and goes into the AuditRecord `IGNORED`.
  - Already `IGNORED` is a `200` no-op with `Idempotent-Replayed: true`.
  - A confirmed Transaction is `409 CONFLICT` with `reason = "NOT_IGNORABLE"`: it is corrected, not ignored.
  - An ignored imported row still counts for deduplication, so a re-import does not bring it back.
- **`restore`:**
  - Takes an `IGNORED` Transaction back to `CLASSIFIED` if it kept a split set. Those splits still cover its amount, which cannot change while ignored.
  - Otherwise it goes back to its entry status (`UNREVIEWED` for manual Transactions, `IMPORTED` for imported ones).
  - Writes the AuditRecord `RESTORED`. Anything not `IGNORED` is `409 CONFLICT` with `reason = "NOT_IGNORED"` and the `status`.
  - **Retry:** unlike `ignore`, a repeated `restore` is not a `200` no-op, because the target state is not known from the request alone. A client whose first answer was lost gets `409 NOT_IGNORED`. The `status` there is the state the first `restore` reached, so `NOT_IGNORED` with an unconfirmed `status` means "already restored".
- Both take the Transaction's row lock (§34.2) and answer `404` for an unknown or foreign Transaction.

---

# 32. Bank Import API

```text
POST /api/v1/imports/bank-transactions
GET  /api/v1/imports                                                (VC-X-74, §32.6)
GET  /api/v1/imports/{importBatchId}
GET  /api/v1/imports/{importBatchId}/review-items
POST /api/v1/imports/{importBatchId}/review-items/{reviewItemId}/resolve
```

Input may initially use CSV upload.

Responsibilities: parse, validate, normalize, fingerprint, detect duplicates, create `IMPORTED` Transactions for genuinely new rows, flag ambiguous cross-file matches for human review (creating no Transaction), preserve source metadata.

## 32.1 Contract

- **Domain owner:** Financial Ledger (bank-import adapter).
- **Authorization:** MRE identity; Realm-scoped; the target `financialAccountId` must belong to that Realm.
- **Inputs:** multipart CSV upload plus:
  ```json
  {
    "financialAccountId": "...",
    "adapterId": "generic-csv",
    "adapterVersion": "1",
    "columnMapping": {
      "bookingDate": "Buchungstag",
      "amount": "Betrag",
      "counterpartyName": "Empfaenger",
      "counterpartyIban": "IBAN",
      "description": "Verwendungszweck"
    }
  }
  ```
  **Normalized row schema** (after mapping/normalization, per `data-model.md` §70.2–70.3): `bookingDate`, optional `valueDate`, non-negative `amount` + derived `direction`, `currency`, `counterpartyIbanRaw` / `counterpartyNameRaw`, `description`, optional `externalTransactionId`.
- **Outputs:** `201 Created` with an `ImportBatch` summary: `importBatchId`, `transactionCount`, `duplicateCount`, `needsReviewCount`, `errorCount`, and per-row results (`created` / `duplicate` / `needs_review` / `error`, each with a reason where applicable).
  - A `needs_review` result carries its **`reviewItemId`** and the **owning `importBatchId`** of that item (the `ImportReviewItem`, `data-model.md` §20A), plus the `conflictingTransactionIds`, so it can be listed (§32.3) and resolved (§32.2) under the correct path. An **adapter-version conflict** (`data-model.md` §70.4) is reported as `needs_review` with a **new** item owned by this batch.
  - A `duplicate` result is **structured by its cause** via a `duplicateOf` discriminator:
    - `TRANSACTION` — the row's identity matches an already-imported Transaction; the result references that `transactionId`;
    - `RESOLVED_REVIEW_ITEM` — the row re-presents a source identity whose `ImportReviewItem` is already `RESOLVED` (`data-model.md` §20A Ownership and Retry): the result carries the `reviewItemId`, its **owning `importBatchId`**, and the stored `resolution`; when `resolution = CREATE` it also carries the **same** `createdTransactionId`, and when `resolution = SKIP` the `createdTransactionId` field is **absent by definition** (no Transaction exists). In both variants **no new decision is made and no additional Transaction is created**.
  - `needsReviewCount` counts only the `PENDING` items **owned by this batch**: a row that re-presents a source identity whose item is still `PENDING` in an earlier batch references that existing item and does **not** increment this batch's counter (`data-model.md` §20A Ownership and Retry).
- **Error codes:** `400` unparseable file, missing mapping, unsupported `currency`, amount not representable; `404` unknown / other-Realm `financialAccountId`; `422` per-row normalization failures (reported per row; the batch still returns).
- **Idempotency:** duplicate detection uses the versioned identity in `data-model.md` §70 (stable external id, else adapter-bound source-statement + source-row identity), scoped to `(realm, financialAccountId)`. Re-importing the same file creates no duplicate Transactions and increments `duplicateCount`. Ambiguous cross-file matches are **not** auto-deduped — they become `needs_review` (see §32.2). A re-presented identity whose review item is already `RESOLVED` yields the structured `RESOLVED_REVIEW_ITEM` duplicate above — the stored decision is never re-opened and no additional Transaction is created. The same source row under a different `adapterVersion` (fallback branch) is an adapter-version conflict → `needs_review`, never an automatic Transaction (`data-model.md` §70.4).
- **Side effects:** creates `IMPORTED` Transactions for genuinely new rows only; **creates no Transaction for `needs_review` rows** — a newly ambiguous row creates an `ImportReviewItem` **owned by this batch** (resolved via §32.2), while a re-presented still-`PENDING` identity only references the existing item of its owning batch (no second item, `data-model.md` §20A); while own `PENDING` items remain, the batch `status` reflects it (e.g. `NEEDS_REVIEW`); creates one `ImportBatch`; writes an AuditRecord.

## 32.1a Implementation (VC-1-05 / VC-1-06)

- **Upload:** `multipart/form-data` with exactly two parts: `metadata` (a JSON string: `financialAccountId`, `adapterId`, `adapterVersion`, plus the adapter's own options such as `columnMapping` at the same level, §32.4) and `file`. The file is capped at **5 MiB** (`413` with `Connection: close`, nothing parsed): a declared `Content-Length` beyond the cap is refused before reading, otherwise reading stops at the cap; a missing or unexpected part, non-JSON metadata or a non-multipart body is `400 VALIDATION_ERROR`. An unknown adapter or version is `400` with field `adapterId` / `NOT_SUPPORTED`.
- **File-level errors** (§32.4: the file as a whole cannot be read) are `400 IMPORT_ERROR` with `details.reason` (e.g. `MISSING_COLUMN`); no batch is stored.
- **The file's own account** (#107, `generic-csv` v2 with `columnMapping.accountIban`, §32.5): checked against the FinancialAccount before anything is written; a refusal is `422 ACCOUNT_IBAN_MISMATCH` with `details.reason` — `ACCOUNT_IBAN_MISMATCH` (another account), `MIXED_ACCOUNT_IBANS` (the rows name several), `ACCOUNT_IBAN_MISSING` (the column is mapped but empty), `ACCOUNT_HAS_NO_IBAN` (the FinancialAccount has none to compare with: drop the mapping to import without the check) — plus `accountIban` and `fileIbans`; no batch is stored.
- **Per-row failures** do not fail the request: the batch is `201` and each such row has outcome `error` with field codes (the `422` of §32.1 is reported per row, not as the status). A sixth outcome `skipped` (`reason: ZERO_AMOUNT`) reports rows that move no cash, such as `0,00` balance lines; they are counted in `skippedCount`, not as errors.
- **Closed accounts:** an import may still post rows booked **up to and including the closing day** (the `Europe/Berlin` calendar day of `closedAt`) — statements usually arrive after an account was closed. Later rows are `error` with `bookingDate` / `ACCOUNT_CLOSED`. Manual Transactions stay refused on closed accounts (§31.2).
- **Duplicate rules** (`data-model.md` §70): a review item with the row's full source identity is always checked first (referenced while `PENDING`, structured duplicate once `RESOLVED`). A row with an external id is then decided by it, independent of adapter: same id **and** same content fingerprint → `duplicate/TRANSACTION`; same id, other content → new item `EXTERNAL_ID_CONTENT_CONFLICT`; no id match but the same content as an imported Transaction without id → new item `AMBIGUOUS_CROSS_FILE_MATCH`; else created. A row with a balance whose balance identity is unique in its file (`generic-csv` v2, `data-model.md` §70.6) is then decided by it, independent of adapter: one Transaction of the account with that identity and the same content fingerprint → `duplicate/TRANSACTION`; one with other content → new item `BALANCE_IDENTITY_CONTENT_CONFLICT`; several → new item `AMBIGUOUS_CROSS_FILE_MATCH` naming all; none → the rules below. Otherwise the full source-row identity (adapter id + version, statement key = source statement id else `sha256:<content hash>`, row key = source row id else `pos:<n>`) decides: imported Transaction → `duplicate/TRANSACTION`; review item → referenced while `PENDING`, `duplicate/RESOLVED_REVIEW_ITEM` once resolved. The same row under another adapter version → new item `ADAPTER_VERSION_CONFLICT`. The same content fingerprint as an imported Transaction of **another** statement (including rows imported via external id) → new item `AMBIGUOUS_CROSS_FILE_MATCH`. Two identical rows **within one file** are two Transactions (their positions differ).
- **Concurrency:** the import locks the account row; two uploads of one file serialize, the second sees the first's rows as duplicates. Unique indexes on both identity branches and on the review-item identity back this up in the schema.
- **Response** (`201`, also `GET /imports/{importBatchId}`, `404` for unknown and foreign batches): `importBatchId`, `mreRealmId`, `financialAccountId`, `adapterId`, `adapterVersion`, `sourceFilename`, `contentHash`, `status` (`COMPLETED` | `NEEDS_REVIEW`), `transactionCount`, `duplicateCount`, `needsReviewCount`, `errorCount`, `skippedCount`, `importedAt`, `importedBy`, `firstBookingDate` and `lastBookingDate` (VC-X-75, §32.6: the range of the batch's rows, duplicates included, `null` when none counts), `rows` (in file order, each with `position`), `continuity` (VC-1-12, `data-model.md` §70.6; `null` unless the file has a balance column with at least one value): `order` (`OLDEST_FIRST` | `NEWEST_FIRST`), `breaks` (each `{ position, expectedBalanceAfter, balanceAfter }`: where the balance does not follow from the previous row, e.g. in a filtered export) and `previousExport` (`OVERLAPS` the oldest row is already imported with its balance identity, `CHAINS` it continues from a balance of its own day or of the last earlier day with a balance, `GAP` earlier balances exist but none of those it continues from, `NO_EARLIER_BALANCE`). The report never refuses a file or changes a row's outcome.
- **`continuityMissing`** (VC-X-77, migration 0079; (Entscheidung des Projektinhabers, 2026-11-16): „**Saldo-Grund aus dem Backend:** ja, `continuityMissing: NO_BALANCE_COLUMN | NO_ROW_WITH_BALANCE` im Import-DTO. Kleine Backlog-Zeile, zusammen mit `firstBookingDate`/`lastBookingDate` aus #369, weil beides dasselbe DTO ändert.“): why `continuity` is `null`, on the upload answer and `GET /imports/{importBatchId}` (not in the list, §32.6, which has no `continuity` either). `NO_BALANCE_COLUMN`: the file was read without a balance column (`generic-csv` v1, or v2 without `columnMapping.balanceAfter`; the adapter says so in `ParsedStatement.balanceColumn`); `NO_ROW_WITH_BALANCE`: the column was read, but no row the report reads (a row without error, skipped rows excluded) had a balance — an empty column, only error or zero-amount rows, or no data row at all. `null` while there is a report. Stored in `import_batch.continuity_missing` with two CHECKs (`import_batch_continuity_missing_value`: one of the two; `import_batch_continuity_or_missing`: never together with a report). Batches stored before 0079: version 1 batches without a report get `NO_BALANCE_COLUMN` (v1 has no balance column); version 2 batches without a report keep `null`, their reason was never recorded, and the cockpit falls back to its earlier wording (#370). **Decided 2026-11-16 as built** (#379's question 2; (Entscheidung des Projektinhabers, 2026-11-16): „Leerer Saldo-Grund für v2-Importe vor 0079: in Ordnung. Nicht ableitbar, betrifft nur die Testinstallation; der Produktivstart beginnt mit leerer Datenbank. Der Text aus #370 bleibt für diese Fälle.“).
- **Audit:** one AuditRecord `IMPORTED` on the `ImportBatch` with the counts.

## 32.2 Resolve an ambiguous review item

```text
POST /api/v1/imports/{importBatchId}/review-items/{reviewItemId}/resolve
```

Resolves the `ImportReviewItem` (`data-model.md` §20A) identified by `reviewItemId`.

- **Domain owner:** Financial Ledger (bank-import adapter).
- **Authorization:** MRE identity; Realm-scoped; the `ImportBatch` and the `ImportReviewItem` must belong to the caller's Realm.
- **Path validation:** the item must belong to the path batch — `ImportReviewItem.importBatchId == {importBatchId}` (the owning batch, `data-model.md` §20A). A `reviewItemId` that exists but is owned by a different batch is answered with `404` under this path.
- **Inputs:** `{ "resolution": "CREATE" | "SKIP" }`.
- **Outputs:** `200 OK` with the updated `ImportReviewItem` (`status = RESOLVED`, the stored `resolution`, `resolvedByAccountId`/`resolvedAt`, and on `CREATE` `createdTransactionId` = the single new `IMPORTED` Transaction); the **owning** batch's `needsReviewCount` (identical to the path batch, per path validation) is decremented.
- **Error codes:** `404` unknown / other-Realm `importBatchId` or `reviewItemId`, or a review item not owned by `{importBatchId}`; `409` item already `RESOLVED` with a **different** resolution; `422` invalid `resolution` value.
- **Idempotency:** resolving an already-`RESOLVED` item with the **same** resolution is a `200` no-op returning the prior outcome (including the same `createdTransactionId`); a **different** resolution returns `409` (a review decision is never silently reversed). Identity is the canonical `reviewItemId`.
- **Side effects:** on `CREATE`, exactly **one** `IMPORTED` Transaction is created (an explicit human decision — never treated as a duplicate of the conflicting row) and recorded in `createdTransactionId`; on `SKIP`, **no** Transaction is created; the item becomes `RESOLVED`; writes an AuditRecord.

## 32.3 List review items

```text
GET /api/v1/imports/{importBatchId}/review-items
```

- **Domain owner:** Financial Ledger (bank-import adapter).
- **Authorization:** MRE identity; Realm-scoped; the `ImportBatch` must belong to the caller's Realm.
- **Inputs:** path `importBatchId`; optional query filter `status` (`PENDING` | `RESOLVED`).
- **Outputs:** `200 OK` with the list of `ImportReviewItem`s **owned by** `{importBatchId}` (`ImportReviewItem.importBatchId == {importBatchId}`, `data-model.md` §20A): each with `reviewItemId`, `status`, `ambiguityReason`, `normalizedRow`, `conflictingTransactionIds`, and when resolved `resolution` / `resolvedByAccountId` / `resolvedAt` / `createdTransactionId`. Items owned by other batches are never listed here, even if a later import re-presented their identity.
- **Error codes:** `404` unknown / other-Realm `importBatchId`.
- **Idempotency:** safe, read-only, repeatable.
- **Side effects:** none (read-only).

## 32.3a Implementation (VC-1-06a)

- **List** (`GET …/review-items`, optional `status=PENDING|RESOLVED`, other values `400`): `200` with `{ importBatchId, items }`, the items **owned by** the batch in file order. Each item: `reviewItemId`, `importBatchId`, `financialAccountId`, `adapterId`, `adapterVersion`, `status`, `ambiguityReason` (`AMBIGUOUS_CROSS_FILE_MATCH` | `ADAPTER_VERSION_CONFLICT` | `EXTERNAL_ID_CONTENT_CONFLICT` | `BALANCE_IDENTITY_CONTENT_CONFLICT`), `normalizedRow` (with `position`, `statementKey`, `rowKey`), `conflictingTransactionIds` **and** `conflictingTransactions` — the conflicting Transactions themselves (dates, amount, direction, counterparty, description, external id, their batch), so the row and what it may duplicate can be shown side by side — `priorReviewItemIds`, `resolution`, `resolvedByAccountId` (the MRE email), `resolvedAt`, `createdTransactionId`, `createdAt`. Unknown and foreign batches are `404`.
- **Resolve** (`POST …/resolve`, body `{ "resolution": "CREATE" | "SKIP" }`): `200` with the item (as in the list, without `conflictingTransactions`). Missing or invalid `resolution` → `422 VALIDATION_ERROR`; malformed ids → `400`; an item not owned by the path batch, unknown or foreign → `404`.
  - **Same resolution again:** `200` no-op with `Idempotent-Replayed: true` and the same `createdTransactionId`. **Other resolution:** `409 CONFLICT`, `details.reason = "ALREADY_RESOLVED"`, `details.resolution` = the stored one.
  - **`CREATE`** creates exactly one `IMPORTED` Transaction from the stored normalized row: the batch's provenance, the owning batch as `importBatchId`, the row's source identity (adapter, statement, row, fingerprint) and a link to the item. It keeps the row's balance (§70.6) and the row's external id unless the reason was `EXTERNAL_ID_CONTENT_CONFLICT` or another Transaction of the account holds that id meanwhile (`data-model.md` §70.4). A row booked after the account's closing day (Europe/Berlin, as for imports, §32.1a) is `409 CONFLICT` with `reason = "ACCOUNT_CLOSED"`; `SKIP` is always possible.
  - The owning batch's `needsReviewCount` is decremented; at `0` its `status` becomes `COMPLETED`. Its stored per-row outcomes stay as the import answered them.
  - Resolves serialize with imports into the same account (account row lock, then item row lock); two concurrent `CREATE`s create one Transaction, the second is the replay.
  - One AuditRecord `RESOLVED` on the `ImportReviewItem` (resolution, reason, conflicts, created Transaction).

## 32.4 Adapter `generic-csv`, version 1 (VC-1-10)

The first adapter reads any bank's CSV export with a header row. The ledger only sees the normalized row (`domains/ledger/bank-statement.ts`); adapters live in `integrations/bank-import/` behind the `BankStatementAdapter` port and are selected by `adapterId` + `adapterVersion`.

- **Options** (the adapter-specific part of the import request, §32.1; all except `columnMapping` optional):
  - `columnMapping`: header names for `bookingDate` and `amount` (required) and optionally `valueDate`, `currency`, `counterpartyName`, `counterpartyIban`, `description`, `externalTransactionId`, `sourceRowId`. Unknown keys are refused.
  - `delimiter` `;` (default) | `,` | tab; `decimalSeparator` `,` (default) | `.`; `dateFormat` `DD.MM.YYYY` (default) | `DD.MM.YY` (e.g. Sparkasse CSV-CAMT; `YY` always means `20YY`, nothing inferred per row) | `YYYY-MM-DD`; `encoding` `utf-8` (default) | `windows-1252`; `skipLines` 0–50 (preamble lines before the header).
- **Amount:** one signed column. A leading `-` is `OUTFLOW`, otherwise `INFLOW`; the stored amount is non-negative (§17.4). Thousands separators are accepted only at every third digit. Anything ambiguous is a row error, never guessed; more decimals than the currency allows are `SCALE_EXCEEDED`, never rounded; a zero amount is `ZERO_AMOUNT` (no cash moved, no direction).
- **Currency:** the account's. A mapped currency column must match it (`CURRENCY_MISMATCH`, no FX).
- **Normalization (§70.3):** reference placeholders in `externalTransactionId` / `sourceRowId` (`NOTPROVIDED`, `NONREF`, `NONE`, `N/A`, dashes) become null; whitespace trimmed and collapsed, IBANs without spaces and upper case (kept raw, not validated), dates as `YYYY-MM-DD` within §88's range, amounts canonical.
- **Identity inputs (§70.2):** `contentHash` = SHA-256 of the raw file bytes; `sourceStatementId` = none (a CSV export has no statement id); `sourceRowPosition` = 1-based data-row ordinal; `sourceRowId` and `externalTransactionId` only if mapped. The content fingerprint is SHA-256 over field set v1 (booking and value date, amount, currency, direction, counterparty IBAN else name, description).
- **File-level errors (→ `400`, nothing imported):** `INVALID_OPTIONS`, `UNSUPPORTED_ENCODING` (UTF-8 is decoded strictly, so a Windows-1252 file is refused instead of garbling umlauts), `UNPARSEABLE` (e.g. a broken quote; the message names the line), `EMPTY`, `MISSING_COLUMN`, `AMBIGUOUS_COLUMN`, `TOO_MANY_ROWS` (more than 10,000).
- **Row-level errors (→ per-row `error`, the batch still returns):** `REQUIRED`, `INVALID_FORMAT`, `OUT_OF_RANGE`, `SCALE_EXCEEDED`, `AMOUNT_OUT_OF_RANGE`, `ZERO_AMOUNT`, `CURRENCY_MISMATCH`, `TOO_LONG` (over 2,000 characters), `COLUMN_COUNT`.
- **Untrusted input (technology.md §36):** cell values are parsed as data only; nothing is evaluated.

## 32.5 Adapter `generic-csv`, version 2 (VC-1-12, ADR-043)

Version 1 plus the bank's running balance (`data-model.md` §70.6). Select it with `adapterVersion: "2"`; version 1 stays available and refuses the new mapping key.

- **Options:** as §32.4, and `columnMapping.balanceAfter` (optional): the header of the column with the balance after each booking (BBBank, Volksbank: `Saldo nach Buchung`); `columnMapping.accountIban` (optional, #107): the header of the column with the file's own account (BBBank, Volksbank: `IBAN Auftragskonto`), normalized like a counterparty IBAN and checked against the FinancialAccount (§32.1a); it changes no row. Rows with an empty account cell (e.g. a sum or footer line) are not counted; all filled cells must name the same account.
- **Presets** (#108, VC-1-14): `preset` in place of `columnMapping` selects a mapping shipped with the adapter version; the other options (format, `skipLines`) stay as usual. A preset never changes under a released version; a changed mapping is a new name. A preset together with a `columnMapping`, or an unknown name, is `INVALID_OPTIONS`; version 1 has no presets.
  - `vr-banking`: the export of the cooperative banks' online banking (BBBank, Volksbanken, Raiffeisenbanken) — `Buchungstag`, `Valutadatum`, `Betrag`, `Waehrung`, `Name Zahlungsbeteiligter`, `IBAN Zahlungsbeteiligter`, `Verwendungszweck`, `Saldo nach Buchung` (balance), `IBAN Auftragskonto` (the file's own account); `;`, decimal comma, `DD.MM.YYYY` (the defaults). The account needs an IBAN (§32.1a, `ACCOUNT_HAS_NO_IBAN`); without one, use a `columnMapping` without `accountIban` — an IBAN cannot be added to an existing FinancialAccount.
- **Balance:** parsed like the amount (sign, decimal separator, thousands separators), kept signed in the account currency's scale; an empty cell is no balance. A malformed or too precise balance is a row error on `balanceAfter` (`INVALID_FORMAT`, `SCALE_EXCEEDED`, `AMOUNT_OUT_OF_RANGE`).
- **Identity inputs:** as §32.4; the content fingerprint keeps field set v1 (the balance is not part of it), so v1 and v2 rows of one booking have the same fingerprint. A row's balance identity is `(booking date, amount, direction, balance)`, used only when unique in its file.
- **Stored:** every Transaction created from a row with a balance keeps it (`source_balance_after`, fixed after creation, migration 0034); it is import evidence, never a ledger balance, and not part of the Transaction responses.
- **Switching from v1:** rows imported under v1 carry no balance; the first v2 file that overlaps them sends the shared rows to review once (§70.4).

## 32.6 List the imports of a Realm (#369, VC-X-74, implemented)

**Status:** implemented in #377 (backlog VC-X-74), backend and cockpit in one PR; open questions 5–7 decided as built (Entscheidung des Projektinhabers, 2026-11-16); the booking range per item (VC-X-75) and the cockpit's filters (VC-X-76) follow in „Import und Vorschlag, Nachträge“; see "As implemented" below. One read, `GET /api/v1/imports`; no write. The order follows the owner: this spec, then the backend, then the cockpit's list under the import form.

**Decided by the owner on 2026-11-16 (chat)** (verbatim; Entscheidung des Projektinhabers, 2026-11-16):

> **#369, Liste der Importe: Ja.** Spec-PR für `GET /imports` zuerst: seitenweise, neueste zuerst, Filter Konto und Status. Dann Backend, dann die Liste unter dem Importformular mit offenen Klärfällen hervorgehoben. Die Route ändert das Inventar, der Pin zieht mit.

**As the code stands (main 1fb2ddc):** a batch is read only by its id (`GET /imports/{importBatchId}`, §32.1a). The table `import_batch` (0006, 0007, 0034) holds everything the list needs except the preset (open question 6). Its only indexes are the primary key and `UNIQUE (id, mre_realm_id)`.

```text
GET /api/v1/imports[?financialAccountId=&status=&page=&pageSize=]
```

- **Domain owner:** Financial Ledger (bank-import adapter). **Authorization:** as §32.1. Every route under `/api/v1` is guarded (`401`; `403` for a caller who is not a member of the Realm or has no DE role, only `administrator` has one, mre-integration §47.1). Only the caller's Realm's batches are ever read.
- **Query** (strict, §58W), all optional and combined with AND:
  - `financialAccountId` (UUID; malformed → `400 INVALID_FORMAT`). An unknown or foreign account matches nothing: an empty page, not `404`, as every read filter (§30.1, §37.1). The name follows §30.1's filter of the same meaning (the owner's "Konto");
  - `status`: a comma-separated list of `COMPLETED`, `NEEDS_REVIEW`, any of them; another value is `400 INVALID_FORMAT` (since VC-X-117 (api-design.md §90A) `INVALID_ENUM`);
  - `page` and `pageSize`: the shared paging of §58W (`page` 1–1,000,000, default 1; `pageSize` 1–200, default 50). The API has no cursor paging: §58W keeps `cursor` unknown on every route, and §82's cursor is "later if needed". This list uses the same paging as every other list;
  - unknown parameters → `400`.
- **Order:** newest first, by `importedAt` descending, then `importBatchId` descending, so equal timestamps page stably.
- **Items:** the single read's batch (§32.1a) **without** `rows` and `continuity`, which can hold 10,000 rows per batch (they stay on `GET /imports/{importBatchId}`):
  - `importBatchId`, `mreRealmId`, `financialAccountId`;
  - `adapterId`, `adapterVersion`;
  - `sourceFilename` (may be `null`), `contentHash`;
  - `status` (`COMPLETED` | `NEEDS_REVIEW`);
  - the counters `transactionCount`, `duplicateCount`, `needsReviewCount`, `errorCount`, `skippedCount`;
  - `importedAt`, `importedBy`;
  - `firstBookingDate`, `lastBookingDate` (VC-X-75, see "Booking range" below): `YYYY-MM-DD` as every booking date of the API, both `null` when no row of the batch counts.
  - **Open review items:** `needsReviewCount` is already that number. It counts the batch's own `PENDING` items (§32.1), each resolve decrements it (§32.3a), and `status` is `NEEDS_REVIEW` exactly while it is above 0 (CHECK `import_batch_status_matches`, 0006). So the cockpit highlights `status = NEEDS_REVIEW` and shows `needsReviewCount`; no second field. A row that re-presents another batch's `PENDING` item is counted in the owning batch, not here (§32.1).
- **Response `200`:** `{ items, page, pageSize, total }` (§11), count and page in one `REPEATABLE READ READ ONLY` snapshot. A Realm without imports answers an empty page.
- **No MRE call;** nothing is written and no AuditRecord is added.
- **Query plan:** as §30.1. The page's ids are read in list order from an index and the scan stops at offset + limit; only then are the page's rows read (without `rows`). **Proposal:** migration (the next free number at implementation, today 0078) with `import_batch_realm_imported_idx ON import_batch (mre_realm_id, imported_at DESC, id DESC)`; the account filter runs on it. A plan test (`EXPLAIN`) holds it, with a counter-check that the plan without the index is a sequential scan. Open question 5 asks whether the index waits until lists grow, as §29.3 once did.
- **Route order:** `GET /imports` is its own path and does not meet `GET /imports/{importBatchId}`.

**Example (synthetic):** two `vr-banking` imports into one account, the second with one review item open: `GET /imports?financialAccountId=A` answers the second first with `status: "NEEDS_REVIEW"`, `needsReviewCount: 1`, then the first with `COMPLETED`. After `resolve` of that item the same call shows the second `COMPLETED`, `needsReviewCount: 0`. `GET /imports?status=NEEDS_REVIEW` then answers an empty page.

**Inventory and pin:** the route changes `docs/development/api-inventory.md` (`yarn api:inventory`, one more route), so `yarn api:inventory:check` and the cockpit's `backend-pin.test.ts` turn red until both move. The implementation PR regenerates the inventory, and the cockpit pin (`webapps/cockpit/src/gate/backend-pin.ts`: `commit`, `routes`, `inventorySha256`, and `USED_ROUTES` once the UI calls it) follows in it, after checking the routes and DTOs as ui-guide §2 asks.

**Tests the implementation needs:** paging over more than one page with equal `importedAt`; both filters alone and together, a foreign account an empty page, a malformed one and an unknown `status` `400`; `needsReviewCount` and `status` before and after a resolve; another Realm's batches never listed (also with its `financialAccountId` as the filter); `rows` and `continuity` absent; the plan test. **Mutations** (each alone, restored byte for byte): the Realm filter dropped; the order ascending; `status` filter ignored; `total` read outside the page's snapshot; `rows` left in the items.

### As implemented (VC-X-74, #377)

As specified above, with open questions 5–7 read as their proposals (decided as built on 2026-11-16, below): the index comes with migration 0078 (5); the list shows adapter and version, no preset, and no column is added (6); no booking-date range per item (7). Where the text leaves room, the narrowest reading, each listed in the PR for the owner:

- **Code:** the port `ImportBatchQueries` (`domains/ledger/import-batch-list.ts`), its PostgreSQL store `PostgresImportBatchQueries` (`import-batch-queries.ts`) and the use case `listImportBatches` (`application/bank-import.ts`). `ImportRepository` is unchanged. The single read's mapping `toDto` is now the list's `toSummaryDto` plus `rows` and `continuity`: the same keys in the same order, so `GET /imports/{importBatchId}` and the upload answer byte for byte as before.
- **Query:** `status` is read as §30.1's comma-separated list of the same helper (`anyOf`): an empty value, an empty element (`COMPLETED,`), another case (`completed`) and a review-item status (`PENDING`) are `400 INVALID_FORMAT` (since VC-X-117 (api-design.md §90A) `INVALID_ENUM`; the key given twice stays `INVALID_FORMAT`). `financialAccountId` is lower-cased as in §30.1. `cursor` and `accountId` are unknown parameters (`400`). A well-formed `financialAccountId` that is not a UUID of the store matches nothing.
- **Snapshot and plan:** in one `REPEATABLE READ READ ONLY` transaction the count is the first statement, so the snapshot is fixed before the page is read; then the page's ids from the index in list order with `LIMIT`/`OFFSET`, then only those rows, without `rows` and `continuity`. A test commits a batch from another connection between the count and the page: it is in neither.
- **Migration 0078:** `import_batch_realm_imported_idx ON import_batch (mre_realm_id, imported_at DESC, id DESC)`, an index only; its down drops it. The tests that take the schema down to an earlier migration (0063–0073) take 0078 down first, as they do 0074–0077.
- **Plan test** (`import-batch-list-plan.test.ts`, as VC-X-19's): 50 Realms with 400 batches each; page 2 of 20 reads 40 rows of the index in order, no sequential scan, at most the page sorted; the account filter (alone and with `status`) runs on the same index. Counter-check: with the index dropped in a rolled-back transaction the same statement is a sequential scan of `import_batch`.
- **Goldens:** the records of VC-X-65 and VC-X-66 (`error-answers-golden`, `express-behaviour-golden`) predate the route; their walks leave it out by the explicit list of #375, with its counter-check that the list is exactly the routes the records do not hold. `api/import-batches.test.ts` tests its answers. The §58W walk (`api/query-parameters.test.ts`) covers it: 177 routes, 21 paged.
- **Realm isolation:** besides the store and the end-to-end test, the slice-1 acceptance checks that Realm B lists none of Realm A's imports, also with A's account as the filter.
- **Inventory and pin:** 176 → 177 routes. The cockpit's `BACKEND_PIN` names this PR's backend commit (it reaches `main` with the merge), `USED_ROUTES` gains `GET /api/v1/imports`.
- **Cockpit:** „Bisherige Importe“ under the import form on `…/import`, the first page of 20, the page in the URL (`?page=2`), no filter sent. Each import: file (or „Datei ohne Namen“), time, account, the counters and the status; one link to its result. An import with `status = NEEDS_REVIEW` is highlighted: the badge „Klärfälle offen“, a border, „n offene Klärfälle“ (`needsReviewCount`), and the link reads „Klärfälle bearbeiten“. The list is read again after an import and after a decision. The UI text for ui-guide is proposed in the PR (not in ui-guide yet).

### Booking range (VC-X-75) and the cockpit's filters (VC-X-76), „Import und Vorschlag, Nachträge“

**Decided by the owner on 2026-11-16 (chat)** (verbatim; Entscheidung des Projektinhabers, 2026-11-16): „Filter in der Oberfläche: ja, als Folge-PR, nicht in diesem. Kurzwahl „Nur mit offenen Klärfällen“ (`status=NEEDS_REVIEW`) und eine Kontoauswahl nach dem Muster der Buchungsliste, beide als URL-Parameter, beide über die Filter, die die Route schon hat.“ and „20 je Seite: bleibt.“ The owner then moved the filters into the same follow-up PR as the booking range (chat, 2026-11-16).

- **Booking range, the rule** (amended by question 8, decided 2026-11-16: duplicates count; and by question 9, decided 2026-11-16: re-presented review items count). `firstBookingDate` / `lastBookingDate` are the earliest and latest booking date of the rows the batch stored, **duplicates included**: (1) the booking date of the Transaction each `created` row and each `duplicate` row with `duplicateOf: TRANSACTION` names (`rows[].transactionId`; an imported Transaction's booking date is fixed, §31.3), (2) `normalizedRow.bookingDate` of the review item each `duplicate` row with `duplicateOf: RESOLVED_REVIEW_ITEM` names (`rows[].reviewItemId`; an item of an earlier batch, `RESOLVED` by `CREATE` or `SKIP`), (2a) `normalizedRow.bookingDate` of the review item each `needs_review` row names that another batch owns (`rows[].reviewItemId` with `rows[].importBatchId` not this batch: an earlier batch's item re-presented while `PENDING`, also once it is resolved since; read by `import_review_item_pkey` like (2); the item, its decision and `needsReviewCount` stay with the owning batch, only the date counts in both files), and (3) `normalizedRow.bookingDate` of every review item the batch **owns** (`import_review_item.import_batch_id`), `PENDING` or `RESOLVED` (a `CREATE` books that same date, a `SKIP` keeps it on the item). **Not counted:** `error` and `skipped` rows (their parsed row is not stored, and the owner decided not to store it). Both `null` when nothing counts, e.g. a file of error and zero-amount rows only. A re-import of an already imported file therefore has the range of the Transactions and items its duplicates and re-presented rows name. All sources are fixed once the import has committed (no write path changes a stored item's row or an imported booking date), so the range never changes afterwards.
- **Where.** Every read of a batch: the list items, `GET /imports/{importBatchId}` and the upload answer (the same `toSummaryDto`). One statement (`import-booking-range.ts`) for the page's ids, inside the list's `REPEATABLE READ READ ONLY` snapshot after the page's rows; the single read and the upload call the same statement.
- **Plan, no index of its own.** The batches by primary key, `jsonb_array_elements(rows)` for the `created` and `duplicate` rows, the Transactions by their id (`ledger_transaction_pkey`, or `UNIQUE (id, mre_realm_id)`), the review items a duplicate names by their id (`import_review_item_pkey`), the batch's own review items through `import_review_item_batch_idx` (0006). A plan test (`import-booking-range-plan.test.ts`, 20 Realms × 100 batches × 20 rows, plus two duplicate rows per batch naming an earlier batch's Transaction and resolved item) holds it: no sequential scan, one row per Transaction probe and per named-item probe, exactly the page's own and named review items read; counter-check: without the review-item index the statement reads every item of the Realm. Every table is held to the Realm.
- **Cockpit.** Each import of „Bisherige Importe“ shows „Buchungen 01.10.2026 – 31.10.2026“, nothing when both are `null`. The client refuses an item whose range is not both-or-neither or whose first date is after the last.
- **Filters (VC-X-76).** A form above the list: „Konto der Importe“ (the accounts by name, as the Buchungsliste's account filter, ui-guide §6.3; an id the list does not hold stays chosen as „Konto <id>“) and the shortcut „Nur mit offenen Klärfällen“, applied with „Filter anwenden“, reset with „Filter zurücksetzen“. Both are URL parameters of `…/import` (`?status=NEEDS_REVIEW&financialAccountId=<id>&page=2`), sent as the route's own filters; a URL value the list cannot send (another status, an id that is not a UUID) is read as no filter. Applying starts at page 1; the page links keep the filters. An empty filtered list says „Keine Importe zu diesen Filtern.“. The client refuses an answer with an import that does not match the filters sent. 20 per page as before. No backend change for the filters. The label „Konto der Importe“ (not „Konto“, which the import form above already uses) is **decided 2026-11-16 as built** (#379's question 5; (Entscheidung des Projektinhabers, 2026-11-16): „„Konto der Importe“: passt, die Begründung mit dem zweiten „Konto“ auf derselben Seite ist richtig.“).

**Open questions for review** (numbered across §32.6, §37.6 and §37.7, as in the spec PR):

5. **The index.** **Proposal:** the migration with `import_batch_realm_imported_idx` in the implementation PR. **Alternative:** no migration now: a Realm has a few imports per account and month, so the index waits until lists grow, as §29.3's name index did.
   **Decided 2026-11-16 as built** (migration 0078 and its plan test; (Entscheidung des Projektinhabers, 2026-11-16)): „Index per Migration 0078 ja, der Plan-Test macht ihn nachprüfbar.“
6. **The preset.** The batch stores `adapterId` and `adapterVersion`, not the `preset` (§32.5) a file was read with, so the list cannot show "vr-banking". **Proposal:** the list shows adapter and version only; no migration for it. **Alternative:** a column `preset` (nullable, set from the import's options from then on; earlier batches `null`), in the same migration as the index.
   **Decided 2026-11-16 as built** (no preset column; (Entscheidung des Projektinhabers, 2026-11-16)): „Keine Vorlage in der Liste ja.“
7. **"Bis zu welchem Datum"** (#369's second observation; not in the owner's decision). **Proposal:** not in this list; the result page of a batch shows its rows. **Alternative:** `firstBookingDate` and `lastBookingDate` per item, the range of the batch's rows with a booking date (all outcomes but file errors), read from the stored `rows`, or from the Transactions created by the batch (which leaves out the duplicates).
   **Decided 2026-11-16: not in #377, as a follow-up** (Entscheidung des Projektinhabers, 2026-11-16): „Kein Datumsbereich in diesem PR ja, aber nicht endgültig: Das Issue nennt ausdrücklich „bis zu welchem Datum eingelesen“, und dafür muss man heute jedes Ergebnis öffnen. Dafür eine eigene Backlog-Zeile: `firstBookingDate`/`lastBookingDate` je Import im Summary-DTO, aus den Zeilen des Imports, als kleiner Folge-PR nach dem Merge.“ Built as VC-X-75 ("Booking range" above). The stored `rows` carry no dates (each names its Transaction or review item), so the range is read from what they name.
8. **The booking range: which rows** (VC-X-75). **Built first** (#379): the narrowest reading, the batch's own rows (created rows' Transactions and its own review items); duplicates, rows re-presenting another batch's item, error and zero-amount rows did not count. So a re-import of an already imported file showed no range, and a closing line `0,00` on the last day of a statement does not extend it. **Alternative:** count duplicates too, by the date of the Transaction or item they name (the same booking, but stored by another import); error and zero-amount rows cannot count without storing their parsed dates.
   **Decided 2026-11-16: duplicates count** (Entscheidung des Projektinhabers, 2026-11-16): „Buchungszeitraum: Änderung, Duplikate zählen mit. Der Zweck aus #369 ist „welche Datei bis zu welchem Datum eingelesen ist“; ein erneut eingelesener Kontoauszug ohne Zeitraum widerspricht dem. Duplikatzeilen zählen über das Buchungsdatum der Buchung oder des Klärfalls, den sie nennen. Fehler- und Nullzeilen bleiben außen vor, dafür müsste das geparste Datum gespeichert werden, und das ist es nicht wert.“ Built in the follow-up to #379 ("Booking range, the rule" above, amended): duplicate rows count by the Transaction or resolved review item they name; rows re-presenting another batch's pending item, error and zero-amount rows stay out.
9. **Rows re-presenting another import's open Klärfall** (VC-X-75; #380's question). **Built in #380:** a `needs_review` row of a re-import that names an earlier batch's still `PENDING` item did not count in the re-import's range (it is not a duplicate row; the item is counted by the batch that owns it). **Alternative:** count it like a duplicate, by the date of the item it names.
   **Decided 2026-11-16: counts like a duplicate** (Entscheidung des Projektinhabers, 2026-11-16): „Mitzählen wie ein Duplikat. Die Regel aus #379 Punkt 1 ist: Der Zeitraum sagt, welche Buchungstage die Datei enthält, nicht, wem die Buchung oder der Klärfall gehört. Eine Zeile, die auf einen offenen Klärfall eines früheren Imports zeigt, steht mit diesem Datum in der neuen Datei und gehört deshalb in deren Zeitraum, genau wie eine Duplikatzeile ihre Buchung nennt. Der Klärfall selbst bleibt beim Import, dem er gehört; `needsReviewCount` und die Entscheidung ändern sich nicht, nur das Datum zählt doppelt, einmal je Datei. Als kleiner Folge-PR mit #380, nicht blockierend für den Praxistest.“ Built in the follow-up to #380 ("Booking range, the rule" above, source (2a)).

---

# 33. Transaction Split Command

Preferred:

```text
PUT /api/v1/transactions/{transactionId}/splits
```

Request (amounts are **non-negative**; splits inherit the Transaction's `direction`):

```json
{
  "splits": [
    {
      "amount": "600.00",
      "financialCategoryCode": "LOAN_INTEREST",
      "loanId": "..."
    },
    {
      "amount": "600.00",
      "financialCategoryCode": "LOAN_PRINCIPAL",
      "loanId": "..."
    }
  ]
}
```

The command replaces the current unconfirmed split proposal atomically.

## 33.1 Contract

- **Domain owner:** Financial Ledger.
- **Authorization:** MRE identity; Realm-scoped; the Transaction must belong to the caller's Realm.
- **Inputs:** the full replacement list of splits; each `amount` is a **non-negative** Money in the Transaction's currency, plus `financialCategoryCode` and optional domain references. A split carries **no** `direction`.
- **Validation:** `sum(splits.amount) == transaction.amount` **exactly** (`data-model.md` §18).
- **Outputs:** `200 OK` with the updated split set.
- **Error codes:** `400` negative split amount, a split carrying a `direction`, or currency mismatch; `409` split sum ≠ transaction amount, or the Transaction is already `CONFIRMED` (splits are frozen — correct via reversal, ADR-037); `404` unknown / other-Realm transaction.
- **Idempotency:** naturally idempotent — a full atomic replacement of the unconfirmed proposal.
- **Side effects:** replaces the unconfirmed split proposal; writes an AuditRecord.

## 33.2 Implementation (VC-1-07)

- **Request:** `{ "splits": [ … ] }` with 1–100 splits, each `amount` (Money string pair, §86), `financialCategoryCode` (§36), optional `propertyReferenceId` and `description` (≤ 500 characters, trimmed; explicit `null` = omitted). Unknown keys are refused.
- **`400`:**
  - Per field: `NEGATIVE_AMOUNT`, `SCALE_EXCEEDED`, `INVALID_FORMAT` (also a JSON number as amount).
  - `NOT_ALLOWED` for a `direction` on a split.
  - `NOT_SUPPORTED` for references whose entities do not exist yet (`wegId`, `rentalContractReferenceId`, `maintenanceProjectId`, `acquisitionId`, `taxClassificationId`; `securityDepositId` until VC-5-02): refused rather than stored unchecked. `acquisitionId` stays refused for good since VC-2-06: an Acquisition's payments link Transactions from the acquisition side (§27.2, P2-D7), not splits. `loanId` is accepted from VC-3-05 under the rules of §41.5. `securityDepositId` is accepted from VC-5-02 under the rules of §47.2. `wegAnnualStatementId` is accepted from VC-6-04 under the rules of §51. `wegSpecialAssessmentId` is accepted from VC-6-05 under the rules of §51A.
  - `UNKNOWN_CATEGORY` for an unknown or inactive code; `CURRENCY_MISMATCH` for a split currency other than the Transaction's, with the split's path (`splits.<i>.amount.currency`, VC-X-18).
- **`404`:** unknown or foreign Transaction; a `propertyReferenceId` not in the caller's Realm.
- **`409 INVARIANT_VIOLATION`**, `details.reason = "SPLIT_SUM_MISMATCH"`, with `expected`, `actual` and `difference` as Money: the sum differs from the Transaction amount by any amount, one cent included.
- **`409 CONFLICT`**, `reason = "TRANSACTION_FROZEN"`, with the `status`: the Transaction is `CONFIRMED`, `RECONCILED`, `CORRECTED` or `IGNORED`.
- **Status:** a valid set moves `IMPORTED` / `UNREVIEWED` to `CLASSIFIED` (domain-model §21); `CLASSIFIED` stays `CLASSIFIED`.
- **Replacement and idempotency:**
  - **Changed set:** replaced as a whole under the Transaction's row lock. The Transaction's `version` increases by 1, and one AuditRecord `SPLITS_REPLACED` is written.
  - **Same set again:** same order, same values (`"600"` equals `"600.00"`). Answered `200` with the stored set, no new version and no AuditRecord, even after confirmation. Only a **different** set is frozen.
- **Response `200`:** `transactionId`, `amount`, `direction`, `status`, `version`, `splits` (`splitId`, `position`, `amount`, `financialCategoryCode`, `propertyReferenceId`, `description`).
- **Category and direction are deliberately not cross-checked:** an `INCOME` category on an `OUTFLOW` (e.g. a refunded rent, `RENT_BASE` on the way out) or an expense category on an `INFLOW` (an insurance refund) is legitimate. The category says *what* the money is; `direction` says which way it moved. Do not add such a check.
- **Schema:** a split references its Transaction together with the Realm and the currency (composite foreign key), so it can never belong to another Realm's Transaction or carry another currency. Its amount is non-negative with at most two decimals.

---

# 34. Confirm Transaction

```text
POST /api/v1/transactions/{id}/confirm
```

## 34.1 Contract

- **Domain owner:** Financial Ledger.
- **Authorization:** MRE identity; Realm-scoped.
- **Inputs:** none beyond the path `{id}`.
- **Validation:** transaction exists in the caller's Realm; valid `amount` / `direction` (`data-model.md` §17.4); complete split coverage with exact sum (`data-model.md` §18); references resolve; no blocking review state.
- **Outputs:** `200 OK` with the Transaction at `status = CONFIRMED`. Confirming an already-`CONFIRMED` transaction returns `200` with the existing confirmed Transaction (no-op).
- **Error codes:** `404` unknown / other-Realm transaction; `409` split sum ≠ amount; `422` unresolved references / blocking review. Already-confirmed is **not** an error — it is a `200` no-op (see idempotency).
- **Idempotency:** repeated `confirm` of the same transaction is a consistent `200` no-op returning the existing confirmed Transaction; confirmed cash fields are immutable thereafter (ADR-037).
- **Side effects:** status → `CONFIRMED`; AuditRecord created; downstream recalculation may be triggered.

## 34.2 Implementation (VC-1-08)

- **Confirmable:** a `CLASSIFIED` Transaction (VC-1-07) whose split set still sums exactly to its amount (re-checked under the Transaction's row lock, not taken from when it was stored) and whose splits use only active categories.
- **`200`:** the Transaction (as in §31.2) with `status = CONFIRMED`, `confirmedAt`, `confirmedBy` (the MRE email), `version` + 1; one AuditRecord `CONFIRMED`. Already `CONFIRMED` or `RECONCILED` → `200` with the Transaction unchanged and `Idempotent-Replayed: true`, no new version or AuditRecord.
- **`409`:**
  - `INVARIANT_VIOLATION` with `reason = "SPLITS_MISSING"`: no split set yet (`IMPORTED`/`UNREVIEWED`). The complete coverage of §24 is required.
  - `INVARIANT_VIOLATION` with `reason = "SPLIT_SUM_MISMATCH"`, `expected`/`actual`/`difference`.
  - `CONFLICT` with `reason = "NOT_CONFIRMABLE"` and the `status`: `CORRECTED` or `IGNORED`.
- **`422 REVIEW_REQUIRED`** with `reason = "INACTIVE_CATEGORY"` and `financialCategoryCodes`: a split's category was deactivated since the split was stored (an unresolved reference): split again before confirming. PropertyReferences are bound by foreign key and cannot be unresolved; there is no other blocking review state for an existing Transaction in Phase 1.
- **`404`:** unknown or foreign Transaction; `400` for a malformed id.
- **Concurrency:** confirm takes the same row lock as a split replacement, so a replacement that waited on a confirm finds the Transaction frozen; two confirms yield one confirmation and one no-op.
- **Immutability (ADR-037), enforced by the database** (migration 0009), once `CONFIRMED` (and in the later `RECONCILED`/`CORRECTED`):
  - **Frozen fields:** account, Realm, amount, currency, direction, booking and value date, `confirmedAt`/`confirmedBy`, and the provenance and import identity a re-import relies on (`provenance`, import batch, external id, adapter, source keys, content fingerprint, review item). From VC-1-11 on also `propertyReferenceId`, `description` and the correction link (§35.6), so every change of a confirmed Transaction goes through `correct`.
  - **Status only moves forward:** `CONFIRMED` → `RECONCILED` / `CORRECTED`, `RECONCILED` → `CORRECTED` (domain-model §21). `CORRECTED` is terminal; nothing returns to `CONFIRMED` or to an unconfirmed state, so a superseded Transaction cannot be revived and counted twice.
  - **No deletion**, and its splits cannot be inserted, changed or deleted. Before migration 0011 (VC-1-11) the database left `description` and `propertyReferenceId` editable; no endpoint ever changed them.
  - `confirmed_at`/`confirmed_by` are set exactly for the confirmed states (CHECK).
- **Split invariant in the database** (migration 0010, VC-1-09): a Transaction becomes `CONFIRMED` only with splits in its currency summing exactly to its amount, and none is inserted already confirmed, so "confirmed ⇒ covered exactly" holds for every row, not only for those confirmed through this endpoint. This includes two writers at once: the split trigger writes the Transaction row (a no-op update), so a split change and a confirmation in different sessions serialize instead of missing each other, under every isolation level.

---

# 35. Correct Transaction

```text
POST /api/v1/transactions/{id}/correct
```

**Phase-1 scope:** correction is **not part of the Phase-1 exit**; it is a gated fast-follow (VC-1-11, see `docs/roadmap.md` Phase 1). The behavior is fixed by ADR-037: the confirmed Transaction is never changed; a linked **reversal** negates it and a linked **replacement** carries the corrected values. The contract below is the specification VC-1-11 implements.

Example request:

```json
{
  "reason": "Incorrect booking date",
  "replacement": {
    "bookingDate": "2026-09-02"
  }
}
```

## 35.1 Contract

- **Domain owner:** Financial Ledger.
- **Authorization:** MRE identity; Realm-scoped, as §34.
- **Correctable:** a Transaction in status `CONFIRMED` that is not itself a reversal. A replacement is an ordinary confirmed Transaction and can be corrected again, which extends the chain (§35.3).
- **One step, all or nothing:** in one database transaction the command
  1. creates the **reversal**,
  2. creates the **replacement**, already `CONFIRMED`,
  3. moves the original `CONFIRMED` → `CORRECTED` (domain-model §21) and writes one AuditRecord.

  Either all three happen or nothing does. There is never a moment in which the original is `CORRECTED` but its replacement does not yet count, or in which both count.
- **Outputs:** `201 Created` with `{ "original": …, "reversal": …, "replacement": … }`, each a Transaction as §31.2 plus the correction fields (§35.4).

## 35.2 Request

- **`reason`** (required): trimmed, 1–500 characters. It is stored in the AuditRecord, not on the Transactions.
- **`replacement`** (required object): the fields that differ from the original. Omitted fields are copied from the original. Unknown keys are `400`.
  - `amount` (Money, §31.2 rules: non-negative, scale, currency of the account), `direction`, `bookingDate`, `valueDate`, `description`, `propertyReferenceId`. For the last three an explicit `null` clears the value.
  - `financialAccountId`: another account of the same Realm and currency (no FX, data-model §17.7). Moving the Transaction to a **different, closed** account is `409 ACCOUNT_CLOSED`, as for a new manual Transaction (§31.2).
  - `splits`: a full split set with the rules of §33. If omitted, the original's splits are copied (same positions, amounts, categories, PropertyReferences, descriptions).
- **Closed account of the original:** reversal and replacement may both be posted to the original's account even if it was closed since, with any of the changes above (amount, dates, direction, splits, …). They restate a movement already recorded on that account, they are not a new one, so a mistake on a closed account stays correctable.
- **Coverage:** the replacement is confirmed in the same step, so its splits must cover its amount exactly (`409 INVARIANT_VIOLATION`, `SPLIT_SUM_MISMATCH`). They must also use only active categories (`422 REVIEW_REQUIRED`, `INACTIVE_CATEGORY`), as §34.2. A changed `amount` therefore needs new `splits` unless the copied ones still sum exactly.
- **Must change something:** a request whose replacement equals the original in every field it can set (account, amount, direction, booking and value date, `description`, `propertyReferenceId`) and in its split set is `409 CONFLICT` with `reason = "NO_CHANGE"`. A change of `description` or `propertyReferenceId` alone is a correction like any other: a confirmed Transaction has no other way to change (§35.6), and an in-place edit would bypass the audit chain.
- **Bank transactions:** correcting amount, date or account of a `BANK_CSV`/`BANK_API` Transaction is allowed (e.g. after a parser error), with the required `reason`. The ledger then differs from the bank statement on purpose, and the original keeps the bank row. A later statement reconciliation should flag such replacements for review; it is not part of VC-1-11.

## 35.3 The records

| | Reversal | Replacement |
| --- | --- | --- |
| `correctionOfTransactionId` | the original | the original |
| `correctionRole` | `REVERSAL` | `REPLACEMENT` |
| account, currency, `amount` | as the original | from the request, else the original's |
| `direction` | the **opposite** of the original (data-model §17.4) | from the request, else the original's |
| `bookingDate`, `valueDate` | **as the original**, so every period the original counted in nets to zero | from the request, else the original's |
| `description`, `propertyReferenceId` | as the original | from the request, else the original's |
| splits | mirror of the original's (same positions, amounts, categories, PropertyReferences) | from the request, else copied |
| `provenance` | `CORRECTION` | `CORRECTION` |
| import identity (batch, external id, adapter, source keys, fingerprint, review item) | none | none |
| counterparty (`counterpartyNameRaw`, `counterpartyIbanRaw`, #111) | as the original | as the original |
| `status` | `CONFIRMED`; `confirmedAt` = time of the correction, `confirmedBy` = the acting MRE user's email | `CONFIRMED`; `confirmedAt` = time of the correction, `confirmedBy` = the acting MRE user's email |

- **The original keeps everything:** its fields, splits, `confirmedAt`/`confirmedBy`, provenance and import identity. Only its status changes, to `CORRECTED`. A re-import of its bank row is therefore still a duplicate of the original, also once it is `CORRECTED`, and never recreates it (data-model §70).
- **Closed account:** see §35.2. Neither record is refused because the original's account was closed since.
- **Chain:** an original has at most one reversal and one replacement. A later correction of the replacement links to the replacement, not to the first original, so the chain is a list `T₁ → T₂ → …`. In that list every member except the last is `CORRECTED` and the last is the current one. A reversal is never corrected (§35.4, `NOT_CORRECTABLE` with `correctionRole = "REVERSAL"`): a mistake in a correction is fixed by correcting its replacement.
- **Net effect (ADR-037, reporting):** per account, period (by `bookingDate`), category and PropertyReference, the sum over `CONFIRMED`, `RECONCILED` and `CORRECTED` Transactions with sign by `direction` equals the sum over the current ones alone. "Current" means `CONFIRMED` or `RECONCILED` and not a reversal. Each original and its reversal cancel exactly, so the full chain stays visible and nothing is counted twice. Category and PropertyReference mean the **split** level (each split's category and PropertyReference), which is what reports aggregate. The rule holds at Transaction level (`propertyReferenceId` of the Transaction) as well, since the reversal copies it.

## 35.4 Response and errors

- **Transaction fields added by correction** (in every Transaction response from VC-1-11 on): `correctionOfTransactionId` and `correctionRole` (both `null` on an ordinary Transaction), and on a `CORRECTED` original `reversalTransactionId` and `replacementTransactionId`.
- **Counterparty** (in every Transaction response from #109 on): `counterpartyNameRaw` and `counterpartyIbanRaw`, read-only, as the bank file named them (data-model §70.2; IBAN as normalized on import). `null` when the file had no such column or value, and on manual Transactions. A reversal or replacement keeps the counterparty of the Transaction it corrects (#111, migration 0035 for earlier corrections): a correction changes amount, dates, description or splits, never who paid; its import identity stays `none` (§35.3).
- **AuditRecord:** one record `CORRECTED` on the original: actor (the MRE email), `reason`, the reversal and replacement ids, the changed fields with old and new values, `previousVersion`/`newVersion`. This is a deliberate exception to "one AuditRecord per new Transaction" (§31.1): reversal and replacement are created by this one act and get **no record of their own**. From either of them the record is found through `correctionOfTransactionId` (the original's record names both).
- **`400`:** malformed id or body (§31.2 / §33 field codes).
- **`404`:** unknown or foreign Transaction; a target account or PropertyReference not in the caller's Realm.
- **`409`:**
  - `CONFLICT` with `reason = "ALREADY_CORRECTED"` and `reversalTransactionId`/`replacementTransactionId`, so a client that lost the first answer can find the result.
  - `CONFLICT` with `reason = "NOT_CORRECTABLE"`, in the pattern of `NOT_CONFIRMABLE` (§34.2). `details` always carry the `status`, and for a reversal also `correctionRole = "REVERSAL"`:
    - `status` `IMPORTED`, `UNREVIEWED` or `CLASSIFIED`: not confirmed yet. Split and confirm it instead. Changing its cash fields before confirmation has no endpoint in Phase 1 (backlog VC-X-16);
    - `status` `IGNORED`;
    - `status` `RECONCILED` (see below);
    - `status` `CONFIRMED` with `correctionRole = "REVERSAL"`.
  - `CONFLICT` with `reason = "NO_CHANGE"` or `"ACCOUNT_CLOSED"`.
  - `INVARIANT_VIOLATION` with `SPLIT_SUM_MISMATCH`.
- **`422`:** `REVIEW_REQUIRED` with `INACTIVE_CATEGORY`.
- **Reconciled Transactions:** a `RECONCILED` Transaction is matched to MRE rent state, and correcting it must also undo or re-evaluate that match (workflows: "invalidate/re-evaluate affected reconciliations"). Until Phase 4 specifies that, correcting a `RECONCILED` Transaction is `409 CONFLICT` with `reason = "NOT_CORRECTABLE"` and `status = "RECONCILED"`. The status rule `RECONCILED → CORRECTED` (§34.2) stays in place for then. Phase 1 has no `RECONCILED` Transactions. Phase 4 does not use `RECONCILED`: rent reconciliation is a record of its own (§37.1, P4-D3), and a Transaction with a `CONFIRMED` one is refused with `TRANSACTION_RENT_RECONCILED` instead.

## 35.5 Idempotency and concurrency

- **`Idempotency-Key`** as §15, scoped to the Realm and the command. The fingerprint is the original's id plus the normalized request. A replay answers `201` with the result as recorded and `Idempotent-Replayed: true`. A rejected request rolls back its key claim.
- **Without a key** a retry is still safe: the original is `CORRECTED` by then, so the retry gets `409 ALREADY_CORRECTED` with the ids of the existing correction. It never creates a second one.
- **Locks:** the original is locked `FOR UPDATE`, the same lock as confirm and split replacement (§34.2). Of two concurrent corrections, one creates the chain and the other gets `ALREADY_CORRECTED`. A split replacement waiting on the lock finds the original frozen. The replacement's account is locked `FOR SHARE` as in §31.2.
- **Lock order (rule):** first the original `FOR UPDATE`, then the account(s) `FOR SHARE` (if two, in id order). Import and account close never take a Transaction lock after an account lock, so this order cannot deadlock with them; later commands must keep it.

## 35.6 Enforced by the database

- `correction_of_transaction_id` references a Transaction **of the same Realm** (composite foreign key, like the other references).
- `correction_role` and `correction_of_transaction_id` are both set or both `NULL`, and `provenance = 'CORRECTION'` exactly when they are set.
- At most one `REVERSAL` and one `REPLACEMENT` per original (unique index).
- A reversal matches its original: same Realm, account, currency, amount, booking and value date, and opposite direction.
- A reversal **mirrors the original's splits** (migration 0014, VC-X-17): both split sets are the same multiset of category, PropertyReference, amount and currency. Position and description may differ. Checked at commit, so the splits may be written after the reversal row.
- A Transaction is `CORRECTED` exactly when its reversal exists. The replacement is there for `correct` and absent for `reverse` (§35.9, migration 0012). This is checked by a deferred constraint trigger at commit, so the reversal may be written before or after the original's status change.
- A replacement can only be **inserted while its original is not yet `CORRECTED`** (migration 0012, checked at the insert). It therefore comes before the status change, and a reversed Transaction never gets one later. The check locks the original `FOR SHARE`, so it also waits for, and then sees, a concurrent reversal.
- `CORRECTED` is reached only from `CONFIRMED` or `RECONCILED`, never from an unconfirmed status, and no row is inserted as `CORRECTED`. Before migration 0011 a `CLASSIFIED` row whose splits covered it could be updated straight to `CORRECTED`; 0011 closes that.
- The target of a correction link is never a reversal.
- On a confirmed Transaction `propertyReferenceId`, `description` and the correction link are frozen too (extends the 0009 list, §34.2).
- The other triggers stay as they are: immutability (0009) and "confirmed ⇒ covered exactly" (0010). So reversal and replacement are written unconfirmed, get their splits and are then confirmed, all in the same transaction.

## 35.7 Out of scope for VC-1-11

- **A reversal without replacement:** done since as `reverse` (§35.9, VC-X-15).
- Correction of `RECONCILED` Transactions (Phase 4, see §35.4).
- Bulk corrections.
- **Closed periods:** the reversal takes the original's dates, so it changes the totals of the original's period. Phase 1 has no period close. When tax years or reports get closed (Phase 7/9), those phases decide how a correction into a closed period is handled (refused, or reversal dated in the open period).


## 35.8 Implementation (VC-1-11)

- **Migration 0011:** `correction_of_transaction_id` / `correction_role` with the composite foreign key, the CHECK and the unique index of §35.6. The immutability trigger of 0009 is extended in place, so the frozen fields stay one list: it now also freezes `property_reference_id`, `description` and the link, and refuses `CORRECTED` from an unconfirmed status. The chain itself is checked by the deferred constraint trigger `ledger_transaction_correction_chain`. It fires on the status change and on the linked inserts, only for rows in a chain, and re-reads the rows at commit.
- **Write order** inside one READ COMMITTED transaction:
  1. claim the `Idempotency-Key`;
  2. lock the original `FOR UPDATE`;
  3. **re-read it in a new statement**: a request that waited on a concurrent correction then sees its links, which a subquery of the locking statement would not;
  4. lock the accounts `FOR SHARE` in id order;
  5. check;
  6. reversal and replacement, each inserted `CLASSIFIED`, given its splits, then `CONFIRMED`;
  7. original → `CORRECTED` (version + 1);
  8. one AuditRecord `CORRECTED`;
  9. record the key.
- **Error mapping:**
  - Unknown or inactive categories in requested `splits` are `400 VALIDATION_ERROR` with `replacement.splits.<i>.financialCategoryCode` / `UNKNOWN_CATEGORY`, as §33. An inactive category in the *copied* splits is `422 INACTIVE_CATEGORY`.
  - A replacement in another currency than the target account is `400 CURRENCY_MISMATCH` with the field at fault (VC-X-18): `replacement.amount.currency` for a requested amount, `replacement.splits.<i>.amount.currency` for a requested split, and `replacement.financialAccountId` for a copied amount or split that no longer matches the changed account's currency.
- **Version:** reversal and replacement start at `version 1` and stay there; their confirmation is part of their creation.

## 35.9 Reverse without a replacement (VC-X-15)

```text
POST /api/v1/transactions/{id}/reverse     { "reason": "Duplicate manual entry" }
```

For a confirmed Transaction that should not exist at all, e.g. a duplicate manual entry or a payment booked to the wrong ledger. It is `correct` without a replacement: the same step, the same records and the same rules, except as listed here.

- **Effect:** in one transaction the command writes the confirmed **reversal** (§35.3: same account, amount and dates, opposite direction, mirrored splits; the original's closed account is fine) and moves the original to `CORRECTED`. There is **no replacement**: the original's `replacementTransactionId` stays `null`.
- **Net effect:** the rule of §35.3 holds unchanged, and needs no new one. The original and its reversal cancel exactly, and there is no current Transaction left, so both the chain's sum and the current sum are zero. Reversing the current replacement of a chain ends the chain the same way.
- **Final:** a reversed Transaction never gets a replacement later; reinstating it is a new Transaction. The database checks this (§35.6): a replacement can only be inserted while its original is not yet `CORRECTED`. The rule rests on the order of the writes, so neither a touched `updated_at` nor a savepoint changes it.
- **Request:** `reason` is required (trimmed, 1–500 characters). Nothing else, and unknown keys are `400`. `Idempotency-Key` (§15, own scope `transaction.reverse`) and `If-Match` (§16.1) work as for `correct`.
- **`201`:** `{ "original": …, "reversal": …, "replacement": null }`. AuditRecord **`REVERSED`** on the original, with `reason`, `previousStatus` and the reversal's id (§35.4: no record of its own for the reversal).
- **Refusals:** as `correct`: `404`; `409 ALREADY_CORRECTED`, where `replacementTransactionId` is `null` for a reversed original; `409 NOT_CORRECTABLE` (unconfirmed, `IGNORED`, `RECONCILED`, or a reversal itself); `412 VERSION_CONFLICT`. A reversed Transaction also answers `ALREADY_CORRECTED` to a later `correct`.
- **Not for unconfirmed Transactions:** use `ignore` there (§31.4); nothing was confirmed that needs reversing.

---

# 36. Financial Categories API

Mostly read-only reference data.

```text
GET /api/v1/financial-categories
GET /api/v1/financial-categories/{code}
```

Administrative extension, if allowed:

```text
POST /api/v1/financial-categories
```

Core category codes should remain stable.

**Implementation (VC-1-07):** `GET /financial-categories` → `{ items: [{ code, name, categoryType, active }] }`, active first, then by code; `GET /financial-categories/{code}` → one category, `404` if unknown, `400` for a malformed code. In Phase 1 the catalog is global (the same for every Realm) and seeded by migration 0008: the examples of `data-model.md` §19 plus common landlord categories (`RENT_OPERATING_COST_SETTLEMENT`, `INSURANCE`, `PROPERTY_TAX`, `BANK_FEES`, `SECURITY_DEPOSIT`, `OWNER_CONTRIBUTION`/`OWNER_WITHDRAWAL`, `TRANSFER`, …). Codes are deactivated, never reused; the administrative `POST` is not implemented.
