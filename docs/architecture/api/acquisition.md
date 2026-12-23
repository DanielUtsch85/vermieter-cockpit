# Acquisition API (§27–§28, §58N, §58T)

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§27](#27-acquisition-api) | Acquisition API |
| [§28](#28-acquisition-confirmation) | Acquisition Confirmation |
| [§58N](#58n-recording-the-transfer-of-economic-ownership-vc-x-52-implemented-migration-0067) | Recording the Transfer of Economic Ownership (VC-X-52, implemented: migration 0067) |
| [§58T](#58t-a-plausibility-warning-on-the-landbuilding-allocation-vc-x-44-implemented-migration-0075) | A Plausibility Warning on the Land/Building Allocation (VC-X-44, implemented: migration 0075) |
| [§58T, amendment of 2026-12-23](#amendment-of-2026-12-23--6f-estg-the-allocation-regime-by-the-contract-date-vc-x-123-decided-no-migration) | § 6f EStG: the allocation regime by the contract date (VC-X-123, decided) |

---

# 27. Acquisition API

Decisions P2-D6 (status vs. legal dates), P2-D7 (price once, payments link Transactions) and P2-D8 (confirmation, partial acquisitions) of `docs/development/phase-2-plan.md`.

### Queries

```text
GET /api/v1/acquisitions
GET /api/v1/acquisitions/{acquisitionId}
GET /api/v1/property-references/{propertyReferenceId}/acquisitions
GET /api/v1/acquisitions/{acquisitionId}/costs                      (VC-2-06)
GET /api/v1/acquisitions/{acquisitionId}/payments                   (VC-2-06)
GET /api/v1/acquisitions/{acquisitionId}/land-building-allocations  (VC-2-08, §27.3)
GET /api/v1/acquisitions/{acquisitionId}/owner-allocation           (VC-2-09, §27.4)
GET /api/v1/acquisitions/{acquisitionId}/anschaffungsnahe-herstellungskosten (VC-7-03, §58B)
```

### Commands

```text
POST /api/v1/acquisitions
POST /api/v1/acquisitions/{acquisitionId}/cancel
POST /api/v1/acquisitions/{acquisitionId}/costs                     (VC-2-06)
POST /api/v1/acquisitions/{acquisitionId}/costs/{costId}/void       (VC-2-06)
POST /api/v1/acquisitions/{acquisitionId}/payments                  (VC-2-06)
POST /api/v1/acquisitions/{acquisitionId}/payments/{paymentId}/unlink (VC-2-06)
POST /api/v1/acquisitions/{acquisitionId}/confirm                   (VC-2-07, §28)
POST /api/v1/acquisitions/{acquisitionId}/land-building-allocation  (VC-2-08, §27.3)
POST /api/v1/acquisitions/{acquisitionId}/economic-transfer-date    (VC-X-52, §58N; specified, not implemented)
POST /api/v1/acquisitions/{acquisitionId}/align-ownerships-to-transfer (VC-X-55, §58Q; implemented: migration 0072)
```

## 27.1 Contract (VC-2-05, implemented: migration 0020)

- **Domain owner:** Acquisition. **Authorization:** as §19.1; an Acquisition belongs to the caller's Realm, and so do its PropertyReference, buyers and sellers. Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`).
- **What it is:** the purchase of a **share** of a PropertyReference (`acquiredShare`, P2-D8): "B buys A's half" is an Acquisition with `acquiredShare = 1/2` and buyer B. It is not tied to MRE `Property.price` (mre-integration §32), and it never creates or changes Ownerships itself: WF-002 creates them with the Acquisition's id (§26.1, §26.2).
- **Status (P2-D6):** `DRAFT` → `CONFIRMED` (VC-2-07) and `DRAFT` → `CANCELLED`. Confirmed and cancelled are final in Phase 2. The legal milestones are **dates**, not states.
- **Response:**
  - `acquisitionId`, `mreRealmId`, `propertyReferenceId`, `status`;
  - `purchasePrice` (Money as §31), `acquiredShare` (reduced fraction, §26.1);
  - `contractDate`, `economicTransferDate`, `landRegistryTransferDate` and the derived `transferDate` (`economicTransferDate`, or `contractDate` while that is unset; P2-D6). **VC-X-52 (§58N, implemented: migration 0067):** `transferDate` is `ownershipStart`, the day the buyers' Ownerships begin: the contract date for an Acquisition whose `economicTransferDate` was recorded later by `POST …/economic-transfer-date`, else as above; the response gains `economicTransferRecordedAt`, `economicTransferSourceReferences` (`null` unless recorded by §58N's command) and `flags` (`OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` with its `level`, §58N), all additive. **VC-X-55 (§58Q, implemented: migration 0072):** once `POST …/align-ownerships-to-transfer` aligned the Ownerships, `transferDate` = `ownershipStart` = `economicTransferDate` (and the flag no longer arises); the response gains `ownershipAlignedAt` and `ownershipAlignmentSourceReferences` (`null` unless aligned), additive;
  - `buyerPartyIds`, `sellerPartyIds` (in the order given);
  - `sourceReferences`, `notes`;
  - `cancelledAt`, `cancellationReason`, `confirmedAt` (`null` until VC-2-07);
  - `createdAt`, `version`.
  - Single-Acquisition responses carry `ETag: "<version>"` (§16.1).

### `POST /api/v1/acquisitions`

- **Body** (strict; unknown keys `400`):
  - `propertyReferenceId` (UUID, required).
  - `purchasePrice` (Money as §31, required): the agreed price, **> 0** (`400` `NOT_POSITIVE`), in the Realm's currency (EUR in Phase 2). It is entered once here; there is no `PURCHASE_PRICE` cost (P2-D7).
  - `acquiredShare` (fraction as §26.1, optional, default `"1/1"`).
  - `contractDate` (business date, required; the notarial contract, UC-003's "acquisition date"); `economicTransferDate` and `landRegistryTransferDate` (optional; not before `contractDate`, else `400` `BEFORE_CONTRACT_DATE`). data-model §13.3's `possessionTransferDate` is merged into `economicTransferDate` and is an unknown key.
  - `buyerPartyIds` (1–20 UUIDs, required), `sellerPartyIds` (0–20 UUIDs). No duplicates within a list (`DUPLICATE`), and no Party is both buyer and seller (`400` `BUYER_IS_SELLER` at the seller's position).
  - `sourceReferences` (up to 10 strings of 1–500), `notes` (≤ 2000), trimmed as §26.1.
  - `notarialDocumentId`: `400 NOT_SUPPORTED` until documents exist (as §33.2).
- **Order of checks:** `400` → PropertyReference unknown or foreign → `404` (`details.propertyReferenceId`) → each buyer, then each seller, in the order given: unknown or foreign → `404` (`details.partyId`) → a buyer `INACTIVE` → `422 PARTY_INACTIVE` (`details.partyId`; P2-D1: no new buyer role for an inactive Party). A seller may be inactive (selling ends a relationship).
- **Success:** `201` with the Acquisition (`status = DRAFT`, `version = 1`); AuditRecord `CREATED` with the price, share, dates and parties.
- Several drafts of one PropertyReference may exist (alternatives under negotiation); nothing is unique.
- **Idempotency (§15):** `Idempotency-Key` with scope `acquisition.create`, fingerprint of the normalized body (share reduced, texts trimmed, party lists as given). Replay `201` with the recorded body and `Idempotent-Replayed: true`; another payload with the same key is `409`. Without a key a retry creates a second draft, so clients should always send one.
- **Changing a draft:** there is no `amend` in VC-2-05; a wrong draft is cancelled and created again. An `amend` of drafts comes with the use case that needs it.

### `POST /api/v1/acquisitions/{acquisitionId}/cancel`

- Body `{ "reason": "..." }` (required, trimmed, 1–500). `200` with the Acquisition (`status = CANCELLED`, `cancelledAt`, `cancellationReason`, `version` + 1); AuditRecord `CANCELLED` with the reason.
- Cancelling a cancelled Acquisition is a `200` no-op keeping the first reason and time. A `CONFIRMED` one is final: `409 CONFLICT` with `reason = "ACQUISITION_CONFIRMED"`.
- While `VALID` Ownerships carry its id, cancel is `409 CONFLICT` with `reason = "ACQUISITION_HAS_VALID_OWNERSHIPS"` and `details.ownershipIds` (review on #46): a share from a purchase that never happened must not keep counting. Void them first (§26.1), then cancel.
- **Locks:** the PropertyReference first (the no-op write of every Ownership writer), then the Acquisition `FOR UPDATE`, then its Ownerships are read. That is the order PropertyReference → Parties → Acquisition → Ownerships of every path, so cancel serialises with an Ownership create for the draft (which reads the Acquisition `FOR SHARE`) and with VC-2-06/VC-2-07, without a lock cycle.
- `If-Match` as §16.1; a no-op answers regardless of the version.
- Ownerships are never touched by an Acquisition (P2-D6); `VOID` ones keep the id, for the record. From VC-2-06 on, its costs and payment links stay readable but count nowhere (P2-D6), and cancel serialises with payment writes (P2-D7).

### Reads

- `GET /acquisitions/{id}`: one Acquisition with `ETag`.
- `GET /acquisitions` and `GET /property-references/{id}/acquisitions` (the latter `404` for an unknown or foreign PropertyReference): `{ items, page, pageSize, total }` (§11), ordered by `contractDate` (newest first), then `createdAt`, then `acquisitionId`; count and page in one snapshot. Filters: `status`; on `/acquisitions` also `propertyReferenceId` and `partyId` (buyer or seller). `page` from 1, `pageSize` 1–200 (default 50); unknown parameters are `400`.

### `acquisitionId` on Ownerships (lifting §26.1's `NOT_SUPPORTED`; review on #42)

- `POST /ownerships` and `POST …/ownership-changes` accept `acquisitionId` (UUID). It must name an Acquisition of the same Realm and the **same PropertyReference** (`404` with `details.acquisitionId` otherwise, also for another PropertyReference) whose status is `DRAFT` (`422 ACQUISITION_NOT_DRAFT` with `details.acquisitionId` and `details.status`). In `ownership-changes` it applies to every created Ownership.
- The Acquisition is read under `FOR SHARE`, so a concurrent cancel (which takes it `FOR UPDATE`) either comes first and is seen, or waits. Lock order on every path: PropertyReference, Parties, Acquisition, Ownerships.
- The response's `acquisitionId` is the stored value; it never changes afterwards (frozen-fields trigger).

### In the database (VC-2-05)

- `acquisition`:
  - composite foreign key to `property_reference (id, mre_realm_id)`, and `UNIQUE (id, mre_realm_id, property_reference_id)` for the Ownership link;
  - `status` in (`DRAFT`, `CONFIRMED`, `CANCELLED`); `CANCELLED` exactly with `cancelled_at` and `cancellation_reason`, `CONFIRMED` exactly with `confirmed_at`;
  - price `numeric` with `scale ≤ 2` and `> 0`, `currency` EUR (as the ledger's amounts);
  - `acquired_share` numerator and denominator reduced as `ownership`'s;
  - the transfer dates not before `contract_date`.
- `acquisition_party (acquisition_id, party_id, role, position)`: `role` `BUYER` | `SELLER`; composite foreign keys to the Acquisition and to `party (id, mre_realm_id)`; `UNIQUE (acquisition_id, party_id)` (nobody both buyer and seller).
- A trigger keeps an Acquisition's data fixed after creation: id, Realm, PropertyReference, price and currency, share, the three dates, `source_references`, `notes`, `created_at`, `created_by`. The status columns (`status`, `cancelled_at`, `cancellation_reason`, `confirmed_at`) change only with the transition out of `DRAFT`, and `version`/`updated_at` with it; after it the row is final. Its parties are written only with the draft and never changed or deleted.
- `ownership.acquisition_id`: a composite foreign key `(acquisition_id, mre_realm_id, property_reference_id)` to `acquisition`, so the link is in the Ownership's Realm and PropertyReference; added to `ownership_frozen`'s fixed fields. Both rules between the two hold past the repository too (review on #47): a trigger lets a new Ownership link only a `DRAFT` (status read `FOR SHARE`), and `acquisition_frozen` refuses `DRAFT` → `CANCELLED` while a `VALID` Ownership carries the id. With it, the `0019` trigger message shows sums as `n/d` integers instead of `numeric` decimals (review on #45).

## 27.2 Costs and payments (VC-2-06, implemented: migration 0021)

Decision P2-D7 of `docs/development/phase-2-plan.md`, with P2-D6 for cancelled Acquisitions.

- **What it is:** the purchase price is entered once, on the Acquisition (§27.1). An **AcquisitionCost** is an expected transaction cost (`REAL_ESTATE_TRANSFER_TAX`, `NOTARY`, `LAND_REGISTRY`, `BROKER`, `FINANCING_RELATED`, `OTHER`; there is no `PURCHASE_PRICE`). An **AcquisitionPayment** links a part of a ledger Transaction to the price (`acquisitionCostId = null`) or to one cost. Cash stays in the ledger untouched (ADR-001, ADR-037): no Transaction or split is written by these commands, and there is no `acquisitionId` on splits (§33.2 keeps its `NOT_SUPPORTED`).
- **Authorization:** as §27.1; costs and payments belong to their Acquisition's Realm, and so do the linked Transaction and the counterparty Party. Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`); a cost or payment of another Acquisition is `404` too.
- **Which Acquisitions take writes:** `DRAFT` and `CONFIRMED`. Bills and payments typically arrive after the contract and after the transfer (the tax assessment, the notary's and the land registry's invoices), so confirmation does not close them; "confirmed is final" (P2-D6) is about the Acquisition's own data and its Ownerships. A `CANCELLED` Acquisition takes none: every cost or payment write on it is `409 CONFLICT` with `reason = "ACQUISITION_CANCELLED"`. Its costs and payments stay readable and count nowhere (P2-D6).

### Costs

- **`POST /acquisitions/{id}/costs`**, body (strict):
  - `category` (one of the six above, required);
  - `amount` (Money as §31, required, **> 0** `NOT_POSITIVE`, EUR): the expected amount;
  - `incurredDate` (business date, optional), `counterpartyPartyId` (UUID, optional; a Party of the Realm, any status: the notary need not be active);
  - `sourceReferences`, `notes` as §27.1;
  - `documentId`, `taxClassificationId`: `400 NOT_SUPPORTED` (as §33.2); data-model §14's `transactionSplitId` is replaced by payments and is an unknown key.
- **Order of checks:** `400` → Acquisition unknown or foreign `404` → counterparty `404` (`details.partyId`) → Acquisition `CANCELLED` `409`.
- **Success:** `201` with the cost (`status = ACTIVE`, `version = 1`); AuditRecord `CREATED` on the cost. **Idempotency** as §15, scope `acquisition.cost.create`, fingerprint of the Acquisition id and the normalized body; without a key a retry creates a second cost.
- **`POST /acquisitions/{id}/costs/{costId}/void`**, body `{ "reason": "..." }` (1–500, trimmed): a wrong expected amount is voided and entered again; there is no `amend`. `200` with the cost (`status = VOID`, `voidedAt`, `voidReason`, `version` + 1); AuditRecord `VOIDED`. Voiding a `VOID` cost is a `200` no-op. While payments are linked to it and not unlinked, void is `409 CONFLICT` with `reason = "COST_HAS_PAYMENTS"` and `details.paymentIds`: unlink them first. A `VOID` cost counts nowhere (VC-2-09 leaves it out). `If-Match` on the cost's version as §16.1; a no-op answers regardless.
- **Response:** `costId`, `acquisitionId`, `category`, `amount`, `incurredDate`, `counterpartyPartyId`, `sourceReferences`, `notes`, `status` (`ACTIVE` | `VOID`), `voidedAt`, `voidReason`, the derived `paidAmount` and `paymentStatus`, `createdAt`, `version`; single-cost responses carry `ETag`.

### Payments

- **`POST /acquisitions/{id}/payments`**, body (strict): `transactionId` (UUID, required), `acquisitionCostId` (UUID or `null`, optional; absent or `null` = a payment of the price), `amount` (Money as §31, required, **> 0**, EUR). Installments are several payments; one Transaction may pay several costs (one payment each), and its remainder may stay unlinked.
- **Order of checks:**
  1. `400`;
  2. Acquisition unknown or foreign → `404`; the cost unknown or of another Acquisition → `404` (`details.acquisitionCostId`); the Transaction unknown or foreign → `404` (`details.transactionId`);
  3. Acquisition `CANCELLED` → `409 CONFLICT` `ACQUISITION_CANCELLED`; the cost `VOID` → `409 CONFLICT` `COST_VOID`;
  4. the Transaction not current (§35.3: `CONFIRMED` or `RECONCILED`, and not a reversal) → `422 TRANSACTION_NOT_CURRENT` with `details.status` and `details.correctionRole`; not `OUTFLOW` → `422 NOT_OUTFLOW`; another currency than the Acquisition's → `422 CURRENCY_MISMATCH`;
  5. the live payments of the Transaction plus this one above its amount → `409 INVARIANT_VIOLATION` with `reason = "PAYMENT_EXCEEDS_TRANSACTION"`, `transactionAmount`, `linkedAmount`, `available` (Money);
  6. the counting payments of the cost (or the price) plus this one above its amount → `409 INVARIANT_VIOLATION` with `reason = "PAYMENT_EXCEEDS_COST"` (or `"PAYMENT_EXCEEDS_PRICE"`), `expected`, `paid`, `remaining`.
- **Success:** `201` with the payment, AuditRecord `LINKED` on the payment. **Idempotency** as §15, scope `acquisition.payment.create`; a replay answers the recorded body. Without a key a retry links a second time if the caps allow it, so clients should always send one.
- **`POST /acquisitions/{id}/payments/{paymentId}/unlink`**, body `{ "reason": "..." }` (1–500): `200` with the payment (`unlinkedAt`, `unlinkReason`, `version` + 1); AuditRecord `UNLINKED`. Unlinking an unlinked payment is a `200` no-op. `If-Match` as for void. Allowed on a `DRAFT` or `CONFIRMED` Acquisition, also when the Transaction is no longer current (that is how the user cleans up after a ledger correction).
- **Response:** `paymentId`, `acquisitionId`, `acquisitionCostId`, `transactionId`, `amount`, `counting` (boolean), `notCountingReason` (`null`, or the first of `UNLINKED`, `ACQUISITION_CANCELLED`, `TRANSACTION_CORRECTED`), `transactionStatus`, `replacementTransactionId` (the Transaction's **direct** replacement when corrected, which may itself be corrected since: follow the chain of §35.3 to its current end; `null` after a `reverse`, §35.9), `unlinkedAt`, `unlinkReason`, `createdAt`, `version`; single-payment responses carry `ETag`.

### What counts (derived, never stored)

- A payment is **live** while it is not unlinked and its Acquisition is not `CANCELLED`; it is **counting** while it is live and its Transaction is current (§35.3).
- **Per Transaction:** the live payments sum to at most its amount. A payment of a Transaction corrected since still holds its part until it is unlinked, so the original cannot be linked twice over; the replacement is a new Transaction with its own amount.
- **Per cost and for the price:** `paidAmount` is the sum of the counting payments; `paymentStatus` is `EXPECTED` (no counting payment), `PARTIALLY_PAID` (below the amount) or `PAID` (equal). A sum above the amount is refused (step 6), so `OVERPAID` does not exist. A ledger correction lowers it silently in the ledger's terms but visibly here: the payment reads `TRANSACTION_CORRECTED` with the replacement's id, and the user re-links explicitly (unlink, then link the replacement). Nothing is moved by DE.
- On a `CANCELLED` Acquisition nothing counts: `paidAmount` is `0.00` and `paymentStatus` is `null` for its costs and its price. A `VOID` cost has `paymentStatus = null` too.

### Reads

- `GET /acquisitions/{id}/costs`: `{ items }` in `createdAt`, then `costId` order, `VOID` included; with `?status=ACTIVE|VOID`.
- `GET /acquisitions/{id}/payments`: `{ purchasePrice: { amount, paidAmount, paymentStatus }, items }` in `createdAt`, then `paymentId` order, unlinked included; with `?acquisitionCostId=` (a UUID, or the literal `null` for the price; an empty value is `400`) and `?counting=true|false`.
- Both are unpaged (an Acquisition has a handful of costs and payments) and read in one `REPEATABLE READ READ ONLY` transaction (as `transaction-query-repository.ts`), so the Acquisition, its costs, payments and the Transactions' statuses come from one snapshot. Unknown parameters are `400`.

### Concurrency and locks

- **One serialising path per Acquisition:** every cost or payment write (create, void, link, unlink) first writes the Acquisition's row (the no-op `UPDATE … SET version = version` that §26.1 uses for the PropertyReference), then reads it. Cancel takes the same row `FOR UPDATE` (§27.1), so cancel and every cost or payment write serialise: whichever waits sees the other's result (READ COMMITTED) or is aborted with a serialization failure (REPEATABLE READ), never acts on a stale status. The same holds for two payments of one cost or of the price.
- **Per Transaction:** a link then writes the Transaction's row the same way (the split trigger's touch of §34.2, which 0013 allows on a confirmed Transaction: no field, `version` or `updated_at` changes), and only then sums its live payments. So two links of one Transaction from two Acquisitions serialise, and so does a link with a `correct` or `reverse` of the Transaction (§35.5 locks it `FOR UPDATE`): a link that waited sees the Transaction `CORRECTED` and is refused; a correction that waited leaves the committed payment, which then stops counting.
- **Lock order:** Acquisition, then Transaction. Ownership writers take PropertyReference → Parties → Acquisition (`FOR SHARE`) and never a Transaction; the ledger takes Transaction → accounts and never an Acquisition; cancel and VC-2-07's confirm take PropertyReference → Acquisition. No path takes them the other way round, so there is no lock cycle.
- Each write runs in one READ COMMITTED transaction: claim the `Idempotency-Key` → lock and re-read the Acquisition (and the cost) → lock and read the Transaction → check → write → AuditRecord → record the key. A refusal rolls back the claim (§15).

### In the database (VC-2-06, migration 0021)

- `acquisition_cost`: composite foreign key `(acquisition_id, mre_realm_id)` to `acquisition`, `(counterparty_party_id, mre_realm_id)` to `party`; `UNIQUE (id, acquisition_id)` for the payment link; `category` CHECK; amount `numeric`, scale ≤ 2, `> 0`, `currency` EUR; `status` `ACTIVE` | `VOID`, `VOID` exactly with `voided_at` and `void_reason`.
- `acquisition_payment`: composite foreign keys `(acquisition_id, mre_realm_id)` to `acquisition`, `(acquisition_cost_id, acquisition_id)` to `acquisition_cost` (so the cost is of the same Acquisition), and `(transaction_id, mre_realm_id, currency)` to `ledger_transaction`'s existing `(id, mre_realm_id, currency)` key (so the Transaction is of the Realm and in the payment's currency); the ledger's tables are not altered. Amount as the cost's; unlinked exactly with `unlinked_at` and `unlink_reason`.
- **Frozen:** a cost's data never changes, its only step is `ACTIVE` → `VOID`; a payment's never changes, its only step is the unlink; `version`/`updated_at` move only with that step; neither is deleted.
- **Guards past the repository** (P2-D11), in triggers that take the locks above themselves:
  - every insert or step of a cost or payment writes the Acquisition's row first and refuses a `CANCELLED` one (`ACQUISITION_CANCELLED`);
  - a payment insert refuses a `VOID` cost, writes the Transaction's row and refuses a Transaction that is not current or not `OUTFLOW`, then checks both caps (per Transaction over the live payments, per cost or price over the counting ones);
  - a cost's void is refused while payments not unlinked are linked to it.
- Concurrency tests (two connections, RC and RR) per guard: two links exceeding one Transaction; two links exceeding one cost and the price; link against `cancel`; `unlink` and void against `cancel` (review on #37); link against `void` of the same cost (review on #48: without the Acquisition touch the void would not see the uncommitted payment, and the link's foreign key takes only `KEY SHARE` on the cost); link against a `correct` of the Transaction; and a counter-check that removes each lock and sees its test fail.

---

## 27.3 Land/building allocation (VC-2-08, implemented: migration 0023)

> **Amendment of 2026-12-23 (VC-X-123, decided):** the read gains `allocationRegime` (`BFH_CASE_LAW` | `ESTG_6F`, from the Acquisition's `contractDate`, § 52 Abs. 14b EStG) and two informative flags under § 6f EStG: [§58T, amendment of 2026-12-23](#amendment-of-2026-12-23--6f-estg-the-allocation-regime-by-the-contract-date-vc-x-123-decided-no-migration).

Decision P2-D9 of `docs/development/phase-2-plan.md`. The allocation is recorded **as entered** (contract figure, BMF Arbeitshilfe, appraisal or advisor); Phase 2 does not compute the allocable basis from price and costs, since which costs enter it is a tax rule (`germany/taxation.md`, VERIFY, Phase 7). VC-2-09 distributes the current one among the buyers; depreciation (Phase 8) decides which review states it accepts.

```text
POST /api/v1/acquisitions/{acquisitionId}/land-building-allocation
GET  /api/v1/acquisitions/{acquisitionId}/land-building-allocations
```

- **Authorization:** as §27.1; the allocation and its advisor belong to the Acquisition's Realm.
- **Which Acquisitions take one:** `DRAFT` and `CONFIRMED`, since an allocation is not required to confirm (P2-D8) and often arrives later (an appraisal, the advisor); a `CANCELLED` one is `409 CONFLICT` with `reason = "ACQUISITION_CANCELLED"` (as §27.2).

### `POST …/land-building-allocation`

- **Body** (strict):
  - `totalAllocableAmount` (Money as §31, **> 0**), `landAmount` and `buildingAmount` (Money, **≥ 0**; a zero land part is an Erbbaurecht, a zero building part undeveloped land), all EUR. `landAmount + buildingAmount = totalAllocableAmount` **exactly**, else `400` with `ALLOCATION_SUM_MISMATCH` at `totalAllocableAmount` (no rounding tolerance, P2-D9).
  - `method`: `PURCHASE_CONTRACT` | `BMF_TOOL` | `APPRAISAL` | `ADVISOR` | `OTHER`.
  - `reviewState` (data-model §6.7, optional, default `UNREVIEWED`): `UNREVIEWED` | `NEEDS_REVIEW` | `CONFIRMED` | `ADVISOR_CONFIRMED`. `SUGGESTED` is reserved for machine suggestions and is `400`.
  - `effectiveDate` (business date, optional, default the Acquisition's transfer date, P2-D6).
  - `advisorPartyId` (UUID, optional; a Party of the Realm, any status), `sourceReferences`, `notes` as §27.1; `documentIds`: `400 NOT_SUPPORTED` (as §33.2). Percentages are not accepted (they are derived).
  - `supersedes` (UUID or `null`): the id of the current allocation this one replaces, `null` for the first. It is the optimistic check of this command, since allocations are never changed, only superseded (no `If-Match`).
- **Order of checks:** `400` → Acquisition unknown or foreign `404` → advisor unknown or foreign `404` (`details.partyId`) → `CANCELLED` `409` → `supersedes` is not the current allocation's id (or not `null` when there is none) `409 CONFLICT` with `reason = "CURRENT_ALLOCATION_CHANGED"` and `details.currentAllocationId` (the id or `null`).
- **Success:** `201` with the allocation; the previous current one gets `supersededAt` (its `supersededById` is derived, see below). AuditRecords: `CREATED` on the new allocation (amounts, method, review state, `supersedes`), `SUPERSEDED` on the old one.
- **Idempotency** as §15, scope `acquisition.allocation.create`, fingerprint of the Acquisition id and the normalized body. Without a key a retry is safe anyway: after the first success `supersedes` no longer names the current allocation and the retry is `409 CURRENT_ALLOCATION_CHANGED`.
- **A correction** (other amounts, another review state, an advisor's confirmation) is a new allocation that supersedes the current one; nothing is edited in place, and the history stays readable.

### Response and read

- **Allocation:** `allocationId`, `acquisitionId`, the three amounts (Money), `method`, `reviewState`, `effectiveDate`, `advisorPartyId`, `sourceReferences`, `notes`, `supersedesId`, `supersededAt`, `supersededById` (derived: the id of the allocation whose `supersedesId` names this one, `null` while current), `current` (boolean), `createdAt`, and the derived `landShare` and `buildingShare` (§87 decimal strings, `land / total` and `building / total` rounded half-even to four places, for display only: they need not add to exactly `1.0000`; the amounts are the record).
- `GET …/land-building-allocations`: `{ current, items }`: the current allocation or `null`, and the whole history newest first (`createdAt`, then id), in one `REPEATABLE READ READ ONLY` transaction; unpaged (a handful per Acquisition); unknown parameters are `400`.

### Concurrency and locks

- One READ COMMITTED transaction: claim the key → write the Acquisition row (the no-op of §27.2, so it serialises with cancel, confirm and cost or payment writes) → read the current allocation → check `supersedes` → set the old one's `supersededAt` → insert the new one with `supersedes_id` → AuditRecords → record the key. Two concurrent allocations of one Acquisition therefore run one after the other, and the second gets `409 CURRENT_ALLOCATION_CHANGED` (it names the replaced one); a cancel that comes first is seen.
- Lock order: Acquisition only (the advisor is read without a lock: an inactive advisor is allowed).

### In the database (migration 0023)

- `land_building_allocation`: composite foreign keys `(acquisition_id, mre_realm_id)` to `acquisition` and `(advisor_party_id, mre_realm_id)` to `party`; amounts `numeric`, scale ≤ 2, total `> 0`, land and building `≥ 0`, `land + building = total` (CHECK), EUR; `method` and `review_state` CHECKs; `effective_date` not null.
- At most one current allocation per Acquisition: a unique index on `acquisition_id` where `superseded_at IS NULL`.
- **Write order (review on #52):** the old row's `superseded_at` is set **first**, then the new row is inserted with `supersedes_id`. The other order cannot work: the partial unique index cannot be `DEFERRABLE`, so inserting a second current row first fails at once (`23505`). There is therefore **no stored back-pointer**: a `superseded_by_id` would name a row that does not exist yet at the update. The successor is derived from its `supersedes_id`, so the rows form no cycle and need no deferred foreign key.
- The chain stays in one Acquisition and is consistent: `supersedes_id` references `(id, acquisition_id)` of the same Acquisition (composite foreign key, immediate: the row it names exists) and is unique (one successor at most). A **deferred constraint trigger** checks at commit, for every row written in the transaction, both directions: a row with `superseded_at` has a successor whose `supersedes_id` names it, and a row with `supersedes_id` names a row with `superseded_at` set. So no allocation is superseded without a successor, and none supersedes a row that is still current.
- Frozen: data never changes, rows are never deleted; the only step is setting `superseded_at`, once. A new row is inserted only current (not superseded), and only for an Acquisition that is not `CANCELLED` (its row written first, `acquisition_touch_open` of 0021).
- Tests:
  - **Past the repository**, each with a counter-check: the sum CHECK; a second current row; a supersede without a successor and a successor naming a current row (both at commit); a successor in another Acquisition; a change of data; a delete; an insert on a `CANCELLED` Acquisition; an insert already superseded.
  - **Concurrency:** two allocations of one Acquisition (RC: the second is `CURRENT_ALLOCATION_CHANGED`; RR past the repository: `40001`); an allocation against a cancel (both orders).

## 27.4 Owner-level allocation (VC-2-09, implemented; a read, no migration)

Decision P2-D10 of `docs/development/phase-2-plan.md`, with the rule of data-model §61. A read: it stores nothing and changes nothing.

```text
GET /api/v1/acquisitions/{acquisitionId}/owner-allocation
```

- **Authorization:** as §27.1. Unknown or foreign `404`, malformed `400`, unknown query parameters `400`.
- **Basis (P2-D10):** the Acquisition is split among **its own buyers**, not among all owners of the PropertyReference. The basis is the `VALID` Ownerships carrying its `acquisitionId` (P2-D8). An Ownership closed since still counts: closing ends it later, it does not undo the purchase. Each owner's **weight** is its share divided by `acquiredShare`, an exact reduced fraction (`"n/d"`, §26.1). In a partial acquisition the buyer of `1/2` has weight `1/1` and carries 100 % of price and costs. **Amended by §28.1A (VC-X-30, implemented):** the weight is the buyer's increase over the day before the transfer date divided by `acquiredShare`; each owner also shows `shareBefore` and `acquiredShare`, and a `CONFIRMED` Acquisition failing requirements 2–5 is answered `409 OWNERSHIP_BASIS_INCOMPLETE`.
- **When it answers:**
  - `CONFIRMED`: `basis = "CONFIRMED"`. P2-D8 guarantees one Ownership per buyer from the transfer date, with shares summing to `acquiredShare`, so the weights sum to exactly `1`.
  - `DRAFT`: `basis = "PROVISIONAL"` only when its Ownerships already have the **structure** confirmation requires, that is requirements 2–5 of §28.1 (all start on the transfer date, held only by buyers, every buyer holds one, shares sum to exactly `acquiredShare`). This is a preview while WF-002 is under way, and it never feeds anything; only `CONFIRMED` does (Phase 7/8). Requirements 1 (buyers active) and 6 (the PropertyReference `COMPLETE`) are not needed for a split among the buyers. Otherwise the answer is `409 CONFLICT` with `reason = "OWNERSHIP_BASIS_INCOMPLETE"` and `details.violations` in the format of `CONFIRMATION_BLOCKED` (§28.1, codes 2–5). So a non-buyer never receives a part, and every owner appears once (review on #54): a buyer with a second Ownership carrying the id fails requirement 2, since two of one owner cannot both start on the transfer date (no overlap, P2-D4).
  - `CANCELLED`: `409 CONFLICT` with `reason = "ACQUISITION_CANCELLED"`.
- **Amounts distributed** (each separately, P2-D10):
  - the purchase price;
  - the expected amount of each cost **category**: the sum of its `ACTIVE` costs (§27.2); `VOID` costs count nowhere; categories without costs are left out;
  - when a current land/building allocation exists (§27.3): `landAmount` and `buildingAmount`. Paid amounts are not distributed: the read is about the acquisition's economics, not the cash.
- **Deterministic cents (P2-D10, F4):** for an amount of `A` cents and weights `w_i`, every owner first gets `floor(A × w_i)` cents. The remaining `A − Σ floor(A × w_i)` cents (fewer than the number of owners) go one each to the owners with the largest fractional remainder `A × w_i − floor(A × w_i)`, ties broken by `ownerPartyId` ascending. All of it is computed exactly (integers and fractions, no floating point). So every part is ≥ 0 and every column sums to its amount.
- **Totals are derived, never distributed (F4b):** an owner's `costsTotal` is the sum of their category parts, their `totalAllocableAmount` is `land_i + building_i`. Largest remainder is not monotone (Alabama paradox), so distributing a total separately could give a negative difference. This way every per-owner identity holds by construction. A derived total may differ by at most one cent per component from distributing the total directly; that is intended.
- **Response:**
  - `acquisitionId`, `status`, `basis`, `acquiredShare`, `allocationId` (the current land/building allocation, or `null`);
  - `owners` in `ownerPartyId` order, each with:
    - `ownerPartyId`, `ownershipId`, `share`, `weight`;
    - `purchasePrice` (Money);
    - `costs` (`{ category: Money }` for the categories present) and `costsTotal`;
    - `landAmount`, `buildingAmount`, `totalAllocableAmount` (all `null` without an allocation);
  - `totals`: the undistributed amounts, the same shape, for the reader's check; every column of `owners` sums to them.
- **Snapshot:** one `REPEATABLE READ READ ONLY` transaction reads the Acquisition, its Ownerships, its costs and its current allocation, so the parts always come from one state.
- **Tests:**
  - the review counterexample: weights `3/7, 3/7, 1/7`, land 0.10 €, building 0.01 € → land 4/4/2 ct, building 1/0/0 ct, total 5/4/2 ct;
  - ties broken by `ownerPartyId`;
  - a single buyer gets everything;
  - a partial acquisition (weight `1/1` for a share of `1/2`);
  - `VOID` costs left out;
  - no allocation gives `null` parts;
  - the three status answers, and a `DRAFT` refused as `OWNERSHIP_BASIS_INCOMPLETE` for a non-buyer holding an Ownership with the id and for a buyer holding two (one from the transfer date, one later);
  - a **property test** over random fractions (up to 20 owners, denominators up to 10 000) and random amounts (0 to 10¹⁵ cents): every part ≥ 0, every column sums exactly, each per-owner total equals its parts, and every part is within one cent of `A × w_i`.
- Docs: data-model §61 names this read as the acquisition-side application of its rule.

### Amendment: the movable parts of §59J (VC-X-120, implemented: no migration)

**Status:** decided (Entscheidung des Projektinhabers, 2026-12-23, below: questions 1 and 3 as proposed, question 2 differently: `movableParts` is always present, `[]` without a part); **implemented** (the code PR of VC-X-120, "As implemented (VC-X-120)" at the end of this amendment). The item came from the review of #574 (§59J "As implemented" 10 (g); backlog VC-X-120). The project owner set the order on 2026-12-23: this spec after the code PR of VC-X-119 (#577).

**What it amends:** this section's "Amounts distributed", "Totals are derived", "Response", "Snapshot" and "Tests". **Unchanged guarantees:** every figure of the read for an Acquisition whose current allocation has no movable part (the answer gains only `movableParts: []`, decided question 2); the weights and the largest-remainder rule (P2-D10, F4); the basis rules and the three status answers; Realm isolation; the read stores and changes nothing; every tax figure (the part's AfA is computed in the separate asset's schedule, §59J, and nothing tax-relevant reads this route); §27.3's sum rule (land + building + parts = total, migration 0086).

#### The decided basis (verbatim)

The project owner on 2026-12-23, on the order of work: „#575 mergen, Code-PR VC-X-119 (Go gegeben), VC-X-118 parallel, dann Spec VC-X-120.“ The owner's inclination for the rule, given as a proposal and **not as a decision**:

> Die Aufteilung je Eigentümer (§27.4) zeigt Boden, Gebäude und jeden beweglichen Anteil je Eigentümer nach erworbenem Anteil, dieselbe Verteilung wie beim Gebäude, und ihre Summe ist wieder die Summe von §27.3. Ohne beweglichen Anteil byte-gleich wie heute.

The rule below follows that inclination, except for the answer without a part, which the owner decided differently (question 2, `[]` as in §27.3).

#### As the code stands (main f6fdf6b; paths relative to `services/de-backend/src/`)

- `infrastructure/postgres/owner-allocation-source.ts` reads the current allocation (`superseded_at IS NULL`) with its `land_amount` and `building_amount` only; the movable parts of migration 0086 (`land_building_allocation_movable_part`) are not read.
- `domains/acquisition/owner-allocation.ts` splits `landAmount` and `buildingAmount` by the weights (largest remainder) and derives each owner's `totalAllocableAmount` as `land_i + building_i`; the totals' `totalAllocableAmount` is `landAmount + buildingAmount`.
- `api/owner-allocation.ts` writes those fields. So with a part `K` on the allocation, both `totalAllocableAmount`s read `K` lower than §27.3's `totalAllocableAmount`, and no owner's share of `K` appears.

#### The rule (decided)

1. **Read:** the snapshot (the same `REPEATABLE READ READ ONLY` transaction) also reads the current allocation's movable parts in `position` order: `position`, `depreciationAssetId`, `amount`. A superseded allocation's parts are never read.
2. **Distributed:** each part's `amount` separately, by the same weights and the same largest-remainder rule as `landAmount` and `buildingAmount` (the buyers by acquired share, §28.1A). One part's cents never move to another.
3. **Derived, never distributed (F4b):** an owner's `totalAllocableAmount` is `land_i + building_i + Σ part_i` over the parts. The totals' `totalAllocableAmount` is `landAmount + buildingAmount + Σ amount`, which equals §27.3's `totalAllocableAmount` by its sum rule (decided question 3). Every column of `owners` still sums to `totals`.
4. **Response (decided question 1):** each owner and `totals` gain `movableParts`, a list in `position` order of `{ position, depreciationAssetId, amount }` (Money), the owner's share of that part or, in `totals`, the part's whole amount.
5. **Without a part (decided question 2):** `movableParts` is **always present**, `[]` in `owners` and `totals` when the current allocation has no movable part and when there is no allocation (where land and building stay `null` as today), the same form as §27.3's answer since #574 (§59J "As implemented" 2). Every other key and figure of such an answer is today's; the stored expectations that compare the whole answer move explicitly, with a comment, as §27.3's did.

#### Edge cases (decided)

1. **No allocation:** as today; `landAmount`, `buildingAmount`, `totalAllocableAmount` `null`; `movableParts: []`.
2. **An allocation without parts:** every figure as today; `movableParts: []` in each owner and in `totals`.
3. **One part** (§59J's S-F1 case: 600.00 of the price for C's part of the kitchen, C the sole buyer): C carries 600.00, and `totalAllocableAmount` is §27.3's.
4. **Several parts (up to 10):** each split on its own; the owner's total is the sum of the owner's parts; a cent that the largest-remainder rule gives an owner in one part is not offset in another.
5. **A part of one cent among three buyers:** one owner carries it (largest remainder, ties by `ownerPartyId`), the others 0.00; every part ≥ 0.
6. **A superseded allocation with parts, the current one without:** `movableParts: []` (only the current allocation counts, as for land and building).
7. **`DRAFT` (`PROVISIONAL`):** the same split as a preview.

#### Effect on existing clients and tests

- The cockpit does not read this route. An API client reading `totalAllocableAmount` for an Acquisition with a part sees §27.3's total instead of land + building (a correction; no part could be entered before migration 0086).
- Every answer of this route gains `movableParts` (`[]` without a part). Existing tests of §27.4 that compare the whole answer move explicitly, with a comment naming this decision; no figure in them changes (none has a part). A response-field record (`schema-fields-before-vc-x-66.json`) takes over only the changed entry. The e2e and inventory: no new route, no new query parameter.

#### Tests the implementation needs

1. The S-F1 case: one buyer, one part; the owner's and the totals' `totalAllocableAmount` equal §27.3's.
2. Three owners with weights `3/7, 3/7, 1/7` and two parts (0.01 and 1.00): each part split on its own; per-owner identity `land + building + Σ parts = totalAllocableAmount`; every column sums.
3. The **property test** of this section gains 0–10 random parts: every part ≥ 0, every column sums exactly, each per-owner total equals its parts, each part within one cent of `A × w_i`, and the totals' `totalAllocableAmount` equals land + building + Σ parts.
4. **Without parts:** the JSON answer of an Acquisition without parts (with and without an allocation) equals the answer before the change plus `movableParts: []` in each owner and in `totals` (a stored expectation, moved with a comment).
5. A superseded allocation's parts are not read (counter-check: the current allocation's are).
6. The snapshot: the parts come from the same transaction as the allocation (a part of a newer allocation committed while the read waits is not seen, as the existing snapshot test).
7. Realm isolation unchanged.

#### Mutations

Each applied alone must turn a test red:

1. the parts left out of the owner's `totalAllocableAmount`;
2. the parts distributed as one sum instead of each part on its own;
3. `movableParts` left out without parts (test 4 turns red);
4. the parts of a superseded allocation read;
5. the parts in `depreciationAssetId` order instead of `position` order.

#### Migration

None (a read; the table of migration 0086 is read as it is).

#### Release note

One line under "Changed" in `CHANGELOG.md` with the code: the allocation per owner shows the movable parts and the full total.

#### Open questions (decided below)

1. **The shape of a part in the answer.**
   - **Proposal:** a list `movableParts` per owner and in `totals`, each `{ position, depreciationAssetId, amount }`, in `position` order. Each part's share is visible, as land and building are. `depreciationAssetId` and `amount` are named as in §27.3's answer; `position` is new there, the part's order on the allocation (0086), which §27.3's answer gives only by the order of its list.
   - **Alternative:** one sum `movablePartsAmount` per owner. Smaller, but the split of each part is not visible, and the sum would have to be distributed or derived (F4b says derived).
2. **Without a part: key absent, or `movableParts: []`?**
   - **Proposal:** absent, so the answer without a part stays byte for byte as today (the owner's inclination).
   - **Alternative:** always present, `[]` without parts, as every answer of §27.3 carries `movableParts` (§59J "As implemented" 2). More uniform, but every answer of this route changes.
3. **`totalAllocableAmount` with the parts?**
   - **Proposal:** yes: land + building + Σ parts, per owner and in `totals`, so it equals §27.3's total (the owner's inclination: „ihre Summe ist wieder die Summe von §27.3“).
   - **Alternative:** it stays land + building, and a new field carries the full total. No figure of today changes meaning, but the field's name keeps meaning something other than §27.3's field of the same name.

#### Decided (Entscheidung des Projektinhabers, 2026-12-23)

Questions 1 and 3 as proposed; question 2 differently (always `[]`). The owner's words, verbatim:

> 1. **Form:** wie vorgeschlagen. Liste `movableParts` je Eigentümer und in der Gesamtsumme, je Teil mit Position, Wirtschaftsgut und Betrag. Eine einzige Summe je Eigentümer würde die Zuordnung zum Wirtschaftsgut verlieren, die §59J gerade einführt.
> 2. **Ohne beweglichen Anteil: abweichend, immer `[]`.** §27.3 antwortet seit #574 auf jede Aufteilung ohne Anteile mit `[]`; §27.4 soll dieselbe Form haben, sonst müssen Clients zwei Lesarten desselben Begriffs behandeln. Die Byte-Gleichheit ist bei §27.3 bereits aufgegeben, dort wurde der Golden-Test mit Kommentar bewegt; bei §27.4 genauso. Das Review hatte das Weglassen empfohlen; die Konsistenz der beiden Antworten wiegt für mich schwerer.
> 3. **`totalAllocableAmount`:** wie vorgeschlagen, die Anteile eingerechnet, damit die Summe der von §27.3 entspricht. Kein zweites Summenfeld.

The rule, the edge cases, the tests and mutation 3 above are written to this decision.

#### As implemented (VC-X-120)

No migration; no rule version or pin moves; no route or query parameter is added.

1. **Read (rule 1):** `infrastructure/postgres/owner-allocation-source.ts` reads the current allocation's parts from `land_building_allocation_movable_part` in the same `REPEATABLE READ READ ONLY` transaction, by the allocation's id and Realm, in `position` order: `position`, `depreciation_asset_id`, `amount`. No allocation: no query, `[]`.
2. **Split and total (rules 2, 3):** `domains/acquisition/owner-allocation.ts` splits each part's amount on its own with `largestRemainder` by the owners' weights; the owner's `totalAllocableAmount` is `land_i + building_i + Σ part_i`, the totals' `landAmount + buildingAmount + Σ amount`. `OwnerPart` and `AllocationTotals` carry `movableParts` (`AllocationMovablePart`: `position`, `depreciationAssetId`, `amount`).
3. **Response (rules 4, 5):** `api/owner-allocation.ts` writes `movableParts` in each owner and in `totals`, each `{ position, depreciationAssetId, amount }` (Money), always a list, `[]` without a part or an allocation. The answer form is not otherwise changed; `phase-2-acceptance.e2e.test.ts` and `api/owner-allocation.test.ts`, which compare the whole answer, gain `movableParts: []` with a comment naming the decision; no figure in them moves.
4. **Tests:** `domains/acquisition/owner-allocation.test.ts`: test 1 (S-F1, 600.00 for the sole buyer, both totals 300,000.00 as §27.3), test 2 (weights `3/7, 3/7, 1/7`, parts 0.01 and 1.00 split on their own: 44/43/14 cents, where the sum split at once would give 43/43/15), edge cases 1, 2 and 5, and the property test with 0–10 random parts (each part ≥ 0 and within a cent of `A × w`, each column sums, per-owner and totals identity). `infrastructure/postgres/owner-allocation-source.test.ts`: test 5 (a superseded allocation's part not read, the current one's in `position` order with position 1 on the larger asset id; counter-check: a superseded allocation with a part, the current one without, `[]`) and test 6 (the parts table locked while the read waits; an allocation with a part committed meanwhile is not seen, the next read sees it). `api/owner-allocation.test.ts`: the wire form. Realm isolation (test 7): the existing test (another Realm's Acquisition not found), and the parts query filters by Realm too.
5. **Mutations, each applied alone, each red:** 1 the parts left out of the owner's total (4 tests); 2 the parts split as one sum (3); 3 `movableParts` left out without parts (1); 4 the parts of every allocation of the Acquisition read (2); 5 the parts in `depreciation_asset_id` order (1).
6. **Rides with this PR:** §59E's idempotency check before the lock (`docs/architecture/api/depreciation.md`, §59E amendment, "As implemented (VC-X-36 follow-up)" 3), as the owner decided on 2026-12-21 and asked again on 2026-12-23.

---

# 28. Acquisition Confirmation

Confirmation should validate:

- PropertyReference exists
- Purchase Price exists
- Buyers exist
- ownership data is consistent
- required acquisition data is complete
- any configured review requirements are satisfied

## 28.1 `POST /api/v1/acquisitions/{acquisitionId}/confirm` (VC-2-07, implemented: migration 0022)

Decision P2-D8 of `docs/development/phase-2-plan.md`, with P2-D6 (status) and P2-D4 (completeness). The list above maps to it as: the PropertyReference and the price exist by construction (§27.1: foreign key, price > 0, both fixed); buyers exist and are active; the ownership data is the Ownership set below; Phase 2 has no further required data and no configured review requirements (a land/building allocation is **not** required, P2-D8).

- **Request:** no body (an empty object `{}` is accepted; any key is `400`). `If-Match` as §16.1 on the Acquisition's version; a no-op answers regardless of the version.
- **Order of checks** (as §27.2): `400` → unknown or foreign `404` → already `CONFIRMED`: `200` no-op, without a version check → `CANCELLED`: `409`, also with a stale `If-Match` (a final status answers before the version, as cancel in §27.1) → `If-Match` `412` → `422 CONFIRMATION_BLOCKED`.
- **Domain owner:** Acquisition. **Authorization:** as §27.1.
- **Status:**
  - `DRAFT` → `CONFIRMED`: `200` with the Acquisition (§27.1: `status = CONFIRMED`, `confirmedAt`, `version` + 1); AuditRecord `CONFIRMED` with the transfer date and the ids of the Ownerships it confirms.
  - Already `CONFIRMED`: `200` with the Acquisition unchanged, `Idempotent-Replayed: true`, no new version or AuditRecord (as §34.2).
  - `CANCELLED`: `409 CONFLICT` with `reason = "ACQUISITION_CANCELLED"`.
- **Requirements** (P2-D8), evaluated on the transfer date `d` (P2-D6) over the `VALID` Ownerships that carry this `acquisitionId` ("its Ownerships"); every one that fails is reported, in this order, as `422 CONFIRMATION_BLOCKED` with `details.violations` (a list of `{ code, … }`):
  0. `TRANSFER_DATE_MISSING` (`contractDate`): the Acquisition has `economicTransferDate` (**VC-X-34, §58K open question 4; Entscheidung des Projektinhabers, 2026-11-04:** „In VC-X-34 lehnt `confirm` eine Anschaffung ohne `economicTransferDate` mit `422` ab; der Bericht nennt den Datensatz ohne das Datum unvollständig, und einen unvollständigen Datensatz bestätigt man nicht.“). Reported first, with the others; the code and `details` as §59A's component reason. A transfer on the contract date is entered as such (`economicTransferDate` = `contractDate`). An Acquisition confirmed before VC-X-34 without it stays confirmed (legacy data; the status answers first, so a repeated confirm is the `200` no-op); recording the date on it is VC-X-52. A `DRAFT` Acquisition without it cannot be dated afterwards either: no route changes an Acquisition's dates (`api/acquisitions.ts` has create, `cancel` and `confirm` only), so it is cancelled and entered again with the date, its costs and allocation with it (VC-X-52 covers `DRAFT` too, with the same command and the same rules as for `CONFIRMED`; Entscheidung des Projektinhabers, 2026-11-04: „Ja, VC-X-52 sollte auch DRAFT abdecken, und zwar mit demselben Befehl und denselben Regeln wie für CONFIRMED.“; until VC-X-52 the cancel and re-entry above). **Since VC-X-52 (§58N, implemented: migration 0067) requirement 0 is also in the database:** 0022's `acquisition_step` refuses the transition to `CONFIRMED` without `economic_transfer_date` (`TRANSFER_DATE_MISSING`), before requirements 1–6, past the repository as through it; rows already `CONFIRMED` are untouched, no backfill (§58N open question 6, Entscheidung des Projektinhabers, 2026-11-04). A `DRAFT` or a legacy `CONFIRMED` Acquisition without the date is dated by `POST /acquisitions/{id}/economic-transfer-date` (§58N), with its evidence; a `DRAFT` dated so is confirmed on the day its Ownerships begin (`ownershipStart`, the contract date);
  1. `BUYER_INACTIVE` (`partyId`): each buyer must be an active Party (P2-D1);
  2. `OWNERSHIP_NOT_FROM_TRANSFER_DATE` (`ownershipId`, `validFrom`, `transferDate`): each of its Ownerships starts on `d`;
  3. `OWNER_NOT_A_BUYER` (`ownershipId`, `ownerPartyId`): each is held by a buyer;
  4. `BUYER_WITHOUT_OWNERSHIP` (`partyId`): every buyer holds one (also when it has none at all);
  5. `SHARE_SUM_MISMATCH` (`expected`, `actual`, reduced fractions as §26.1): their shares sum to exactly `acquiredShare`. **Replaced by §28.1A (VC-X-30, implemented, migration 0050):** each buyer's increase over the day before (5a `BUYER_SHARE_NOT_INCREASED`), and the sum of the increases (5b, with `byBuyer`);
  6. `OWNERSHIP_INCOMPLETE` (`date`, `shareSum`): the PropertyReference's ownership is `COMPLETE` on `d` (§26.1, P2-D4), counting **all** its `VALID` Ownerships on that day, also those of other owners.
  Sellers are not checked: a seller's Ownership is closed or changed by WF-002 (§26.2), and requirement 6 catches a sum above or below one.
- **Effect:** status only. Confirmation never creates, closes or changes Ownerships (P2-D8); costs and payments stay writable (§27.2).
- **After confirmation:**
  - The Acquisition is final (P2-D6): cancel answers `409 ACQUISITION_CONFIRMED` (§27.1).
  - Its Ownerships can no longer be **voided**: `POST /ownerships/{id}/void` answers `409 CONFLICT` with `reason = "ACQUISITION_CONFIRMED"` and `details.acquisitionId` (§26.1). They can still be **closed**, directly or by an ownership change (§26.2): a later sale ends them, it does not undo the purchase.
  - New Ownerships cannot carry its id (`422 ACQUISITION_NOT_DRAFT`, §27.1).
  - Confirmation checks completeness at the time of confirming. A later void of **another** owner's recording error on the PropertyReference is not blocked (that Ownership belongs to no confirmed purchase); the read then shows `INCOMPLETE` as for any gap.
- **Concurrency and locks** (one READ COMMITTED transaction, in the order of every path, §27.1): the PropertyReference first (the no-op write of every Ownership writer), then the buyers `FOR SHARE` in id order (a concurrent `deactivate` comes first and is seen, or waits), then the Acquisition `FOR UPDATE`, then its Ownerships and the PropertyReference's Ownerships on `d` are read. So confirm serialises with every Ownership create, close, void and change of the PropertyReference (they take it first), with cancel (same Acquisition lock, same order) and with cost and payment writes (they write the Acquisition row, §27.2). A void of one of its Ownerships takes PropertyReference → Acquisition → Ownership `FOR UPDATE` and so sees a committed confirmation.
- **In the database (migration 0022):**
  - `acquisition_frozen` checks requirements 1–6 again on `DRAFT` → `CONFIRMED`, so a confirmation past the repository is held to the same rules (the check sits in 0022's `acquisition_step`; **since 0067 (§58N) it checks requirement 0 first**, `TRANSFER_DATE_MISSING`, and 0050's functions read `d` as `ownershipStart`); an Acquisition is only **inserted** as `DRAFT`, so the check cannot be bypassed by inserting a confirmed row (as 0011 refuses inserting `CORRECTED`).
  - `ownership_frozen` refuses `VALID` → `VOID` while the Ownership's Acquisition is `CONFIRMED`.
  - **Which locks the guards take (review on #50).** The confirm check does **not** write the PropertyReference. It holds the Acquisition row (the `UPDATE` locks it) and reads the buyers `FOR SHARE` and the Ownerships. This is enough because every concurrent write that confirmation would forbid already meets it on the Acquisition row. The others need no lock:
    - **Writes on the Acquisition row:** a new Ownership carrying the id, a void of one carrying it, a cancel. From 0022 the two Ownership triggers (`ownership_acquisition_draft` of 0020, and the void guard) write the Acquisition row with the no-op `UPDATE … SET version = version` instead of reading it `FOR SHARE`. The repository's own read of the Acquisition in §26.1/§27.1 becomes the same write, so it never upgrades a share lock. A `deactivate` of a buyer meets the buyers' `FOR SHARE`. So the confirm sees each of these (READ COMMITTED), or the later of the two fails to serialise (`40001`, REPEATABLE READ: a share lock alone would not abort a stale snapshot, a write does).
    - **Writes that need no lock:** a close of any Ownership, a void of another owner's, a create for another owner within Σ ≤ 1. They stay allowed after confirmation, so a confirm that misses one is equivalent to the serial order "confirm, then that write". Under REPEATABLE READ a raw confirm and a raw close of another owner both commit, and that is correct, not `40001`.
    - **No deadlock from the reverse order:** past the repository the trigger takes Acquisition → buyers `FOR SHARE`, the reverse of an Ownership create's Parties → Acquisition. Share locks on Parties do not conflict with each other, and the only exclusive Party lock (`deactivate`, `FOR UPDATE`) never takes an Acquisition. So this order cannot close a cycle. The repository path holds the buyers before the Acquisition anyway.
  - From the review on #49: every status step raises `version` by exactly one (Acquisition cancel and confirm, cost void, payment unlink; as 0013 for Transactions), and a cost is only inserted `ACTIVE`, a payment only not unlinked.
- **Schema tests past the repository** (as #47 and §27.2), each with a counter-check (the guard neutralised, the test red):
  - one raw `DRAFT` → `CONFIRMED` per requirement 1–6, refused with its code;
  - an insert as `CONFIRMED` or `CANCELLED`, refused;
  - a raw void of an Ownership of a `CONFIRMED` Acquisition, refused; a raw close of it, allowed;
  - from #49:
    - a status step whose `version` ≠ `OLD.version + 1` (cancel, confirm, cost void, unlink), refused;
    - an insert of a cost as `VOID`, refused;
    - an insert of a payment already unlinked, refused.
- **Concurrency tests:**
  - Through the repository (RC): confirm against an Ownership create, close and void on the same PropertyReference; confirm against `deactivate` of a buyer; confirm against cancel; confirm against a payment link; a void of its Ownership against confirm.
  - Past the repository (RR):
    - a raw confirm against a raw void of its Ownership, a raw insert carrying its id, and a raw `deactivate` of a buyer: `40001`;
    - a raw confirm against a raw close of another owner: both commit.
  - Each lock is counter-checked.

## 28.1A An existing owner buying a further share (VC-X-30, implemented: migration 0050)

**Status:** implemented (VC-X-30, migration 0050): the confirmation function replaced, one guard added (below). No new table, no new route. The schedule's part ("Effect on §59A") is VC-8-02's and implemented with it (§59A, "As implemented (VC-8-02)"). Deviations and details are listed under "As implemented" at the end of this section.

§59A open question 1, option (a), as the reviewer agreed on #178: **the bought part is the increase over the share held the day before.** Today an owner who buys a further share cannot be recorded as a confirmable Acquisition (§59A "An existing owner who buys another share"): A holds `1/2` (Acquisition W) and buys B's `1/2` (Acquisition X, `acquiredShare` `1/2`). Recorded as §26.2 intends (A's `1/2` and B's `1/2` closed, A's `1/1` created with X), requirement 5 of §28.1 compares `1/1` with `1/2` (`SHARE_SUM_MISMATCH`); a second `1/2` Ownership for A is `OVERLAPPING_OWNERSHIP` (§26.1, data-model §12.4). This section changes requirement 5 of §28.1, the weights of §27.4 and §59A's share bought, and keeps every Ownership invariant as it is. Options (b) (a link table per Ownership and Acquisition) and (c) (two Ownerships per owner) stay as §59A describes them and are not taken.

### The rule

For an Acquisition X with transfer date `d` (§27.1, P2-D6) and each buyer `P` of X:

- `held_P(day)` is the sum of the shares of the **`VALID`** Ownerships of `P` on X's PropertyReference that cover `day` (§26.1: inclusive `validFrom` and `validUntil`). `VOID` Ownerships count nowhere, as everywhere (P2-D4). Every `VALID` Ownership counts, whatever Acquisition it carries and whatever that Acquisition's status (none, `DRAFT`, `CONFIRMED`): the held share is ownership truth, not purchase truth.
- **`acquired_P = held_P(d) − held_P(d − 1)`**, an exact reduced fraction (§26.1's arithmetic: numerators and denominators as integers, cross-multiplied, reduced by `gcd`, never decimals). `d − 1` is the calendar day before `d`.
- Because a Party never holds two overlapping `VALID` Ownerships of one PropertyReference (§26.1), `held_P(day)` is the share of **at most one** row. When requirements 2 and 4 hold, `held_P(d)` is the share of `P`'s Ownership carrying X, and `held_P(d − 1)` is the share of the row that ends on `d − 1` (its **predecessor**), or `0` when `P` held nothing that day. The definition does not rely on this: it sums whatever covers the day, so a broken state is reported, not misread.
- A buyer who held nothing on `d − 1` has `acquired_P` = the share of its Ownership carrying X: **unchanged behaviour** for every purchase recorded today.

### Requirement 5 of §28.1, replaced

Requirements 1–4 and 6, their order, codes and details are unchanged. Requirement 5 becomes two checks, reported in this order between 4 and 6:

- **5a `BUYER_SHARE_NOT_INCREASED`** (`partyId`, `shareBefore` = `held_P(d − 1)`, `share` = `held_P(d)`), for each buyer that holds an Ownership carrying X (a buyer without one is requirement 4's) and whose `acquired_P ≤ 0`, by `partyId` ascending. A buyer whose share stays or falls on `d` bought nothing in X: **a decrease is not a purchase**, and a zero or negative part would give §27.4 a zero or negative weight.
- **5b `SHARE_SUM_MISMATCH`** (`expected` = `acquiredShare`, `actual` = `Σ_P acquired_P` over the buyers holding an Ownership carrying X, and the new `byBuyer`: `[{ partyId, shareBefore, share, acquired }]` by `partyId`): the **sum of the increases**, not of the Ownerships' full shares, equals `acquiredShare` exactly. `byBuyer` is additive; the existing fields keep their meaning (`actual` is the sum the rule compares).
- Sellers are still not checked (§28.1): a seller's row is closed by WF-002 (§26.2), and Σ ≤ 1 (§26.1) together with requirement 6 bounds what the buyers can have gained. That B's row ends on `d − 1` matters for B's AfA, not for X's confirmation (below, "The seller side").

`structureViolations` (`domains/acquisition/acquisition.ts`) keeps its role (requirements 2–5 for §28.1 and §27.4) and gains the input it needs: `ConfirmationInput` gets **`beforeTransferDate`**, the `VALID` Ownerships of the PropertyReference covering `d − 1`, beside the existing `onTransferDate` (covering `d`); `structureViolations(current, own, onTransferDate, beforeTransferDate)` computes `held_P` from them. The repository's `confirm` reads `beforeTransferDate` in the same transaction, after the same locks, exactly as it reads `onTransferDate` (§28.1 "Concurrency and locks"). `ConfirmationViolation` gains the `BUYER_SHARE_NOT_INCREASED` variant and `SHARE_SUM_MISMATCH`'s `byBuyer`.

### The row model

The Ownerships stay what §26 makes them: one row per owner and day, shares and `validFrom` fixed, history never overwritten. **No row changes meaning**, and no Ownership is split by Acquisition. For A (W: `1/2`) buying B's `1/2` in X with transfer date `d`, after one §26.2 change with `effectiveDate` = `d`, `close` = [A's W-row, B's W-row], `create` = [A `1/1`], `acquisitionId` = X:

| Ownership | Owner | Share | `validFrom` | `validUntil` | `acquisitionId` |
|---|---|---|---|---|---|
| O1 | A | `1/2` | W's transfer date | `d − 1` | W |
| O2 | B | `1/2` | W's transfer date | `d − 1` | W |
| O3 | A | `1/1` | `d` | open | X |

- `acquired_A` = `1/1` − `1/2` = `1/2` = `acquiredShare`: X is confirmable. W is unaffected: closing O1 and O2 is allowed after W's confirmation (§28.1 "After confirmation"), and W's own requirements were checked on W's transfer date.
- This is exactly data-model §78's temporal example, and the order of §26.2's writes (closes first, then creates) already makes it writable. No §26 rule changes.
- **The other row model is not allowed:** "A's `1/1` starts on `d` while A's `1/2` still runs" overlaps (§26.1, `OVERLAPPING_OWNERSHIP`), and so does "A's old row ends on `d`" (inclusive dates). The old row ends on `d − 1`, the new row starts on `d`: no gap, no overlap.

### The seller side

- **B's row ends on `d − 1`**, which §26.2's `effectiveDate` = `d` gives. Later than `d − 1` is refused by Σ ≤ 1 on `d` (A `1/1` + B). Earlier leaves a gap that confirmation does not refuse (sellers are not checked, and requirement 6 looks at `d` only); it shows as `INCOMPLETE` on the days of the gap (§26.1) and in B's AfA as below.
- **Consistency with §59A's disposal cut-off:** §59A looks for a `CONFIRMED` Acquisition naming B as a seller whose `transferDate` is the day after B's tenure's last `validUntil`. With B's row ending on `d − 1` that is X, and B's last day is the day before X's `economicTransferDate` (§59A, reviewer input on #173). With a gap, none is found and B's year is not computable with `DISPOSAL_DATE_MISSING` (open; decided 2026-10-31, §59A). Nothing in §59A's seller rule changes.
- **A is not a seller** (`BUYER_IS_SELLER`, §27.1), and A's tenure does not end on `d − 1` (below), so no cut-off is searched for A.
- **A seller who keeps a part** (B `3/4` → `1/4`, A `1/4` → `3/4`, X `acquiredShare` `1/2`): B's `3/4` row ends on `d − 1` and a new B `1/4` row starts on `d` **without** X (requirement 3: only buyers hold X's rows). §26.2 applies its `acquisitionId` to every created row, so this cannot be one change today: it is written with the single commands of §26.1 (close B's and A's rows at `d − 1`, create B `1/4` without and A `3/4` with X), each allowed while the PropertyReference is `INCOMPLETE` in between. That limitation is §26.2's and exists for a new buyer just the same; VC-X-30 does not change it (open question 2). For B's AfA it is §59A's reduced share within a tenure (`OWNER_SHARE_CHANGED`), unchanged.

### Edge cases

| Case | Rows on `d − 1` → `d` | Result |
|---|---|---|
| A held nothing, buys B's `1/2` | A — → `1/2` (X) | `acquired_A` = `1/2`: **unchanged** behaviour |
| A `1/2` buys B's `1/2` | A `1/2` (W) → `1/1` (X) | `1/2`: confirmable |
| Partial increase: A `1/4` buys `1/2` of B's `3/4` | A `1/4` → `3/4` (X); B `3/4` → `1/4` (no X) | `acquired_A` = `1/2` = `acquiredShare` |
| Several sellers: A `1/3` buys B's and C's `1/3` in one X (`acquiredShare` `2/3`, sellers B, C) | A `1/3` → `1/1` (X); B, C `1/3` → — | `2/3`: confirmable |
| Two buyers, one already an owner: A `1/2` and new C buy B's `1/2` (`acquiredShare` `1/2`) | A `1/2` → `3/4` (X); C — → `1/4` (X) | `1/4` + `1/4`; §27.4 weights `1/2` and `1/2` |
| A buyer whose share does not rise: A `1/2` → `1/2` (X) beside C — → `1/2` (X), B's `1/2` sold | | 5a for A (`shareBefore` = `share` = `1/2`); 5b holds (`actual` `0 + 1/2`), so 5a alone refuses it |
| A buyer whose share falls (a decrease recorded as a purchase): A `1/2` → `1/4` (X) beside C — → `3/4` (X) | | 5a for A; 5b holds (`−1/4 + 3/4`), so 5a alone keeps a negative part out |
| A voided row on `d − 1` | A's `VOID` `1/2` → `1/1` (X) | the `VOID` row counts nowhere: `acquired_A` = `1/1` |
| A sold, then buys again later (a gap) | A — on `d − 1` | the full share, as a new buyer (§59A: a later tenure, a component of its own) |
| Other owners change on `d` (C sells to D in Acquisition Y, same `d`) | | independent: increases are per buyer of X |
| **Same buyer, two Acquisitions on the same `d`** (A `1/3` buys B's `1/3` in X and C's `1/3` in Y) | A `1/3` → `1/1`, one row, one `acquisitionId` | **not expressible under (a):** the row carries X or Y, so X reads `SHARE_SUM_MISMATCH` (`actual` `2/3`) and Y `BUYER_WITHOUT_OWNERSHIP`. Record it as **one** Acquisition with both sellers (`acquiredShare` `2/3`, the summed price) when that is true; two separate purchases with separate bases on one day need option (b) (open question 1) |
| **Same buyer buys and sells on the same `d`** (A `1/2` buys B's `1/2` in X and sells `1/4` to D in Y) | A `1/2` → `3/4` | **not expressible:** X reads `SHARE_SUM_MISMATCH` (`actual` `1/4`). The net change is all one row can say; open question 1 |
| A `DRAFT` X | | §27.4 answers `PROVISIONAL` only when requirements 2–5 (5a and 5b) hold; §59A lists it with `ACQUISITION_NOT_CONFIRMED` only |
| Rows of another `DRAFT` W' on `d − 1` | A `1/2` (W', `DRAFT`) → `1/1` (X) | the row of W' counts (it is `VALID`); once X is confirmed it can no longer be voided (guard below), so W' is resolved before X is confirmed |

### Once confirmed, the increase stays as confirmed (guard)

Confirmation today freezes X's own rows (no void, §28.1). The increase also depends on each buyer's **predecessor** (the `VALID` row of the buyer ending on `d − 1`), which no rule protects: voiding it, shortening it, or recording a row for the buyer that ends on `d − 1` after X is confirmed would change `acquired_P`, so §27.4's weights would no longer sum to 1 and §59A's bought share would move under a confirmed purchase. VC-X-30 therefore refuses, for a row `R` of owner `P` on PropertyReference `p`, whenever a `VALID` Ownership `N` of the same `P` and `p` with `N.validFrom = R.validUntil + 1` carries a `CONFIRMED` Acquisition:

- a **void** of `R` (`VALID` → `VOID`);
- a **close** of `R` that moves its `validUntil` (only earlier is possible, §26.1), directly or by §26.2;
- a **create** of `R` (`POST /ownerships`, a §26.2 create cannot end before its `effectiveDate`) whose `validUntil` is `N.validFrom − 1`.

Answer `409 CONFLICT` with `reason = "ACQUISITION_CONFIRMED"` (as §26.1's void of a confirmed row) and `details: { acquisitionId, ownershipId }`, `ownershipId` being `N`. The repository checks it under its existing locks (PropertyReference → Parties → Acquisition, §27.1): it reads `N` and writes `N`'s Acquisition row with the no-op `UPDATE … SET version = version` (as 0022 does), then refuses a `CONFIRMED` one. A close of `R` to the same day stays the `200` no-op. A close or void of `N` itself is §28.1's (close allowed, void refused) and unchanged. A row that ends on `d − 1` **before** X is confirmed is simply read by the confirmation. Since a `CONFIRMED` Acquisition's rows start on its transfer date (requirement 2), `N.validFrom` is X's `d` and `R` covers `d − 1`; under no overlap, a row of `P` covering `d − 1` ends exactly there.

**Trigger order (review on #182).** The `BEFORE` triggers on `ownership` fire in name order, and `ownership_predecessor_of_confirmed` sorts after `ownership_acquisition_confirmed`, `ownership_acquisition_draft` and `ownership_frozen`. `ownership_invariants` (0019), which writes the PropertyReference, is an **`AFTER`** trigger and fires after every `BEFORE` trigger whatever its name, so it cannot take the PropertyReference before the guard; the guard therefore writes the PropertyReference itself, then the Acquisition, keeping the order PropertyReference → Acquisition past the repository too. A rename must keep the guard a `BEFORE` trigger that does so; `acquisition-increase-repository.test.ts` pins the trigger list with its timing (`pg_trigger`) and the behaviour (a raw void waiting on a held PropertyReference has not yet written the Acquisition's row).

### Owner-level allocation (§27.4), amended

- **The weight** of buyer `P` is `acquired_P / acquiredShare` (was: the share of `P`'s Ownership carrying X `/ acquiredShare`). For a buyer who held nothing the two are equal; every existing figure stays the same. The weights sum to exactly `1` whenever requirement 5 holds.
- **When it answers:** `PROVISIONAL` for a `DRAFT` and `CONFIRMED` as today, now with 5a and 5b in "requirements 2–5". For a **`CONFIRMED`** Acquisition the read also evaluates requirements 2–5 and answers `409 CONFLICT` `OWNERSHIP_BASIS_INCOMPLETE` with the violations when they fail. That happens only for an Acquisition confirmed **before** 0050 under the full-share rule whose buyer held a share on `d − 1` (the false `1/1` workaround of §59A, "Legacy" below); it never splits by weights that do not sum to 1.
- **Response:** each owner gains **`shareBefore`** (`held_P(d − 1)`, `"0/1"` when none) and **`acquiredShare`** (`acquired_P`); `share` stays the share of the Ownership carrying X, `weight` is derived from `acquiredShare`. Additive.
- **Snapshot:** `owner-allocation-source.ts` also reads, in its one `REPEATABLE READ READ ONLY` transaction, the buyers' `VALID` Ownerships covering `d − 1` and `d`.

### Effect on §59A (the schedule; VC-8-02 implements it with these rules)

**Amended (VC-X-108):** a reduction over several purchases carries the informative hint `SHARE_REDUCTION_SPLIT_BY_CONTRACT`; see §59A "Amendment: a share reduction over several purchases".

- **The share bought** in component X by owner `P` is `acquired_P`, and the owner's weight is §27.4's above. The schedule's owner entry gains `acquiredShare` beside `share` and `weight` (additive).
- **`BUYER_ALREADY_OWNER`** no longer applies to a purchase recorded as above: X is computed. It is **kept only for the legacy case** that option (a) cannot express truthfully: a `CONFIRMED` Acquisition that fails requirement 5a or 5b when evaluated under this rule (confirmed before 0050 with a buyer holding a share on `d − 1`, in practice the `1/1` workaround). Its meaning is narrowed accordingly: "the buyers' increases over the day before do not make up `acquiredShare`", `details: { ownerPartyIds, expected, actual }`, still open, still in §59A's component reasons and §58C's review table (no code is added or removed there). A `DRAFT` X is listed with `ACQUISITION_NOT_CONFIRMED` only.
- **Tenure continuity across the row change.** The tenure is §59A's: `continuousOwners()` (moved to `domains/ownership/tenure.ts` by VC-8-02, §59A "Moves and module edges") joins consecutive `VALID` rows of one Party with no day between them, **whatever their share or Acquisition**. O1 ends on `d − 1` and O3 starts on `d`, so A's tenure that holds W's start date runs on through O3: W's component does **not** end when O1 ends, and no disposal month, `DISPOSAL_DATE_MISSING` or cut-off search arises for A. X's component starts on `d` inside the same tenure. The tenure is derived from the Party's rows, never from the row that carries the component's id.
- **The still-held fraction across the row change.** §59A takes the Party's share on a day (the sum of its `VALID` rows covering the day), not the share of the row carrying the component's id; so the half A bought in W keeps depreciating after O1 ends, because A holds it inside O3. §59A's formula "held ÷ share bought in this component, at most 1" is correct for one component per owner but counts a share twice when an owner has two (A at `1/2` after selling half of `1/1` would read `1` for W **and** X). With VC-X-30 it reads, for owner `P` on day `t`:
  - `S_P(t)`: `P`'s components whose start is on or before `t` and whose tenure holds `t`; each `c` in it has its share bought `acquired_P(c)` (the increase of its Acquisition) and its fraction `f_c` (1 on its start day);
  - the **attributed share** `A_P(t) = Σ acquired_P(c) × f_c` over `S_P(t)`, with the fractions as they stood the day before (and 1 for a component starting on `t`);
  - when `held_P(t) ≥ A_P(t)`, every `f_c` stays as it is (a fraction never rises again, §59A; a surplus is §59A's `OWNER_WITHOUT_ACQUISITION`); when `held_P(t) < A_P(t)`, every `f_c` in `S_P(t)` is multiplied by `held_P(t) / A_P(t)`;
  - each month then takes §59A's largest or smallest daily fraction (`endMonthCounts`), unchanged;
  - with one component this is §59A's running minimum of `min(1, held / bought)` exactly. In the example W's attributed share before `d` is `1/2`, A holds `1/2`; from `d` it is `1/2 + 1/2 = 1/1`, A holds `1/1`: nothing is reduced, both purchases depreciate in full. A component whose fraction fell earlier keeps it when a later purchase raises the held share (W at `1/2` of `1/2` bought, then X `1/2` bought: attributed `1/4 + 1/2 = 3/4` = held, W stays `1/2`, X is `1`).
- **A later reduction across several components** (A at `1/1` from W and X sells `1/2`): the rule reduces **all of A's components pro rata** (each `f_c` = `1/2`). Which purchase a partial sale disposes of (pro rata, the earliest first, the latest first, or as the sale contract names it) is **not covered by `depreciation.md`** and changes each component's residual value. **Proposed:** pro rata, with the new open flag **`SHARE_REDUCTION_SPLIT_TO_VERIFY`** on the owner's year of the reduction in every component concerned, `details: { date, from, to, componentIds }`, only when the owner holds more than one component on that day (open question 3, VERIFY with the tax advisor). It is in no year before such a reduction, so W and X compute without it while A holds `1/1`. §58C's review table gains the code at level open with VC-8-05.
- **`OWNER_WITHOUT_ACQUISITION`** keeps its rule (held more than `Σ acquired_P(c) × f_c`): A at `1/1` from `d` is covered by W and X, and is not flagged. A share raised by §26.2 **without** an Acquisition is flagged as before.
- **`OWNER_SHARE_CHANGED`** is raised on a reduction only, as §59A says; the raise on `d` is X's start, not a change of W.
- **Tests and mutations** of §59A gain: W and X both computed in full from `d` (A `1/2` + `1/2`, owners' bases from each Acquisition); W's component unchanged by O1's end (the mutation "tenure taken from the row carrying the id" turns it red); the pro-rata reduction with `SHARE_REDUCTION_SPLIT_TO_VERIFY`, and its absence with one component; the legacy `1/1` workaround still `BUYER_ALREADY_OWNER`; the mutation "share bought = the Ownership's share" (X's basis owner weight `2/1`, refused by the owners-sum-to-component check).

### Migration 0050

- **Number:** 0050, the next free number when implemented (after 0049). VC-8-03 and VC-8-04, specified with 0050 and 0051, move to 0051 and 0052 (review on #184; see "As implemented" 1).
- **`up`:**
  - `CREATE OR REPLACE FUNCTION acquisition_confirmation_violation(target uuid)`: steps 1–4 and 6 as in 0022, byte for byte; step 5 replaced by **5a** (return `BUYER_SHARE_NOT_INCREASED` when, for a buyer holding a `VALID` Ownership carrying `target`, the sum of its `VALID` shares covering `d` is not greater than the sum covering `d − 1`) and **5b** (return `SHARE_SUM_MISMATCH` when the sum over those buyers of [shares covering `d`] − [shares covering `d − 1`] differs from `acquired_share`). The sums stay exact (`numeric` numerators and denominators, cross-multiplied, `gcd`-reduced, a subtraction as an addition with a negated numerator), as 0022. `acquisition_step` calls it unchanged, so a raw `DRAFT` → `CONFIRMED` is held to the new rule.
  - **`ownership_predecessor_of_confirmed`**: a `BEFORE INSERT OR UPDATE` row trigger on `ownership`, firing on an insert of a `VALID` row with a `valid_until`, on `VALID` → `VOID`, and on a change of `valid_until`. For the row's `valid_until` (the old one on an update), it finds a `VALID` Ownership `n` of the same owner and PropertyReference with `n.valid_from = valid_until + 1` and `n.acquisition_id IS NOT NULL`, writes that Acquisition's row (`UPDATE acquisition SET version = version`, the touch of 0022, so a concurrent raw confirm and this write serialise: READ COMMITTED waits and sees, REPEATABLE READ fails `40001`), and raises `integrity_constraint_violation` with `ACQUISITION_CONFIRMED` when it is `CONFIRMED`. A `DRAFT` successor is touched and allowed.
  - **Legacy check:** `up` lists, with `RAISE NOTICE`, every `CONFIRMED` Acquisition that fails 5a or 5b under the new function (none is changed and `up` does not fail: confirmed is final, and the schedule reports them as `BUYER_ALREADY_OWNER`). The repository test asserts the notice for a seeded case.
- **`down`:** drops the trigger and its function, and restores 0022's function body with `CREATE OR REPLACE` (the text kept in 0050 as a constant, as 0022 keeps `ownershipAcquisitionDraft(false)` for its `down`). An Acquisition confirmed under 0050 stays confirmed after `down`; the old rule only governs new confirmations. `migrate.test.ts`'s up-down-up passes.
- **No new index:** the trigger's lookup uses `ownership_property_reference_idx` (PropertyReference, then owner and `valid_from` filtered); a repository test reads its plan.

### Tests the implementation must have (VC-X-30)

- **Domain (`domains/acquisition/acquisition.test.ts`, `owner-allocation.test.ts`):**
  - every row of the edge-case table above, through `structureViolations` and `planConfirm`, with the exact violations and details (5a's `shareBefore`/`share`, 5b's `byBuyer`);
  - a buyer who held nothing: the result equal to today's for every existing test case (the existing tests unchanged and green);
  - `VOID` rows on `d − 1` and on `d` ignored;
  - the day-before boundary: a predecessor ending on `d − 2` (a gap) counts nothing; one ending on `d − 1` counts; a row starting on `d` is not a predecessor; `d` on 1 January and 1 March of a leap year (`d − 1` = 31 December, 29 February);
  - §27.4: weights `acquired_P / acquiredShare` (A `1/2` → `3/4` and C `1/4`: `1/2` and `1/2`; A `1/2` → `1/1`: `1/1`), `shareBefore` and `acquiredShare` in the parts; the property test of §27.4 extended with random predecessors (every part ≥ 0, columns exact); a `CONFIRMED` legacy Acquisition answered `OWNERSHIP_BASIS_INCOMPLETE`.
- **Database, past the repository (migration 0050), each with a counter-check (the guard neutralised, the test red):**
  - a raw `DRAFT` → `CONFIRMED` for A `1/2` → `1/1` (X `1/2`): allowed; with X `acquiredShare` `1/1`: refused `SHARE_SUM_MISMATCH`; with A `1/2` → `1/2`: refused `BUYER_SHARE_NOT_INCREASED`; with the predecessor `VOID`: the full share counts;
  - each of 0022's requirement tests still refused with its code (steps 1–4 and 6 unchanged);
  - after X's confirmation: a raw void of the predecessor, a raw `valid_until` moved earlier, and a raw insert of a row of A ending on `d − 1` (after A's gap) are refused; the same three on a `DRAFT` X are allowed; a void of a row of another owner and a close of O3 are allowed;
  - the legacy notice for a seeded workaround Acquisition (confirmed under 0049's schema, then `up`);
  - `down` restores 0022's behaviour (the A `1/2` → `1/1` confirm refused again) and up-down-up.
- **Concurrency:**
  - through the repository (RC): confirm X against a void, a close and a create of A's predecessor; whichever comes second sees the first (confirm `BUYER_SHARE_NOT_INCREASED` or `SHARE_SUM_MISMATCH` after a void that made the predecessor vanish; the void `409 ACQUISITION_CONFIRMED` after the confirm);
  - past the repository (RR): a raw confirm against a raw void of the predecessor and against a raw insert ending on `d − 1`: `40001`. Each lock counter-checked (the touch removed: both commit and the confirmed increase is wrong).
- **API:** `422 CONFIRMATION_BLOCKED` with 5a and 5b in their order and shape; `409 ACQUISITION_CONFIRMED` with `ownershipId` on void, close, §26.2 change and create; §27.4's DTO with `shareBefore` and `acquiredShare`.
- **End to end:** the §26.2 change of the row-model table, then confirm X, then §27.4 (`CONFIRMED`, A weight `1/1`) and, once VC-8-02 is implemented, the schedule with W and X both computed (no `BUYER_ALREADY_OWNER`, no `OWNER_WITHOUT_ACQUISITION`). ACC8 (VC-8-06) shows it.

### Counter-checks and mutations

**Counter-checks:** the full share of O3 is never compared with `acquiredShare` (A `1/2` → `1/1` confirms with `1/2`, refuses with `1/1`); a `VOID` predecessor never lowers an increase; no buyer gets a zero or negative weight; a confirmed increase cannot be changed by any later Ownership write; a seller's row is never required by confirmation.

**Mutations** that must turn the tests red (each alone, the suite run, the code restored):

- the day before off by one: `held(d − 2)` or `held(d)` read as the "before" (the gap test and the A `1/2` → `1/1` case);
- summing the full shares again (today's step 5: the A `1/2` → `1/1` confirm refused), in the domain and in 0050's function separately;
- `VOID` rows counted in `held` (the voided-predecessor case);
- 5a dropped (the decrease case confirms with a negative weight; the §27.4 property test fails);
- the seller side, two ways: the guard extended to sellers' rows (a void of B's own recording error after X's confirmation, allowed by §28.1, refused), and confirmation requiring a seller's row to end on `d − 1` (the seller-gap case, allowed, refused);
- the guard's touch of the successor's Acquisition removed (the RR test commits both);
- the guard firing for a `DRAFT` successor (the `DRAFT` cases refused);
- §27.4's weight from the Ownership's share (A `1/1 / 1/2` = `2/1`: the columns no longer sum).

### Not in VC-X-30

- §26.2's `acquisitionId` per created row (a seller keeping a part in one atomic change; open question 2; backlog VC-X-31).
- Option (b) for two Acquisitions of one buyer on one day, or a purchase and a sale of one owner on one day (open question 1).
- The schedule's implementation itself (VC-8-02), which applies the "Effect on §59A" above.

### As implemented (VC-X-30)

1. **Migration number** (review on #184). 0050, the next free number, as this section asked ("the next free number when it is implemented"). The first implementation used 0052, which would have left VC-8-03's planned 0050 and VC-8-04's 0051 sorting before an applied migration, and Kysely's migrator (no `allowUnorderedMigrations`) refuses that. So this migration is 0050, and §59B, §60, data-model, phase-8-plan and the backlog now plan **0051** (VC-8-03) and **0052** (VC-8-04): every number matches its order.
2. **5a and 5b live in `acquisition_increase_violation(target)`**, called as step 5 of the replaced `acquisition_confirmation_violation` (steps 1–4 and 6 are 0022's text, byte for byte, from one template that `down` also uses) and by the legacy check, so the notice reports a 5a/5b failure even when another requirement fails first (a buyer deactivated since, a later gap). `down` drops it with the trigger.
3. **The guard writes the PropertyReference first itself** (see "Trigger order" above): the premise of the review note that `ownership_invariants` fires first does not hold, as it is an `AFTER` trigger. `ownership_acquisition_confirmed` (0022) still writes a voided row's own Acquisition before the PropertyReference past the repository, as since 0022.
4. **No `WHEN` clause** on the trigger: a trigger on `INSERT OR UPDATE` cannot read `OLD` there, so the function returns early unless it is an insert of a `VALID` row with an end, a `VALID` → `VOID`, or a moved end (the old end is looked up on an update).
5. **Index:** on the test data the planner serves the lookup with `ownership_owner_idx` (0019), not `ownership_property_reference_idx`; both exist, nothing is added. The test asserts an index scan on one of the two and the unchanged index list.
6. **Domain:** `ConfirmationOwnership` gains `validUntil`, and `held_P(day)` is summed in the domain over the given rows that cover the day, so the day-before boundary is a domain rule (tested there, with 1 January and 1 March of a leap year); `buyerIncreases` is exported for §27.4. The inputs are `VALID` rows by contract (as `own` and `onTransferDate` before), so the `VOID` cases are tested at the repository and in 0050.
7. **5b counts buyers only.** Where a non-buyer's row carries X (requirement 3) or a buyer's row does not cover `d` (requirement 2), `actual` now differs from 0022's sum over all of X's rows, and 5a/5b are reported beside 2 or 3. Three earlier tests of such broken states changed their expected violations (`acquisition.test.ts` "reports all requirements", the repository's "reports every failed requirement", and `owner-allocation.test.ts`'s DRAFT cases); every well-formed case reads as before.
8. **Repository order of checks and locks.** Close and void write the next Ownership's Acquisition after the PropertyReference and before the row lock (PropertyReference → Acquisition → Ownership); §26.2 writes it after its Ownership locks, where it already writes the change's own Acquisition (`checkAcquisition`); the PropertyReference taken first serialises every writer of these rows. Refusal order: close `200` no-op, `422 INVALID_OWNERSHIP`, then this `409`, then `412`; void `200` no-op, §28.1's own `409`, then this `409`, then `412`; create after the Acquisition checks and before overlap and Σ; §26.2 after the Acquisition check and before the invariants and completeness. Several successors are written in Acquisition id order.
9. **Codes:** the domain outcome `PREDECESSOR_OF_CONFIRMED`, the application error `PredecessorOfConfirmedAcquisitionError`, answered `409 CONFLICT` with `reason = "ACQUISITION_CONFIRMED"` and `details: { acquisitionId, ownershipId }` (message: "The owner's next Ownership carries a confirmed Acquisition; its acquired share cannot change."). No new error code.
10. **§27.4:** the `409 OWNERSHIP_BASIS_INCOMPLETE` message no longer says "draft" ("The Acquisition's Ownerships do not form a complete basis."), as a legacy `CONFIRMED` one gets it too. The source reads the buyers' rows on `d` and `d − 1` only (other owners do not enter a buyer's increase).
11. **Counter-checks** of the guard and its locks disable the trigger in the test's own schema (`ALTER TABLE ownership DISABLE TRIGGER …`): the refused writes pass and `acquisition_increase_violation` then reports the moved increase; under REPEATABLE READ both transactions commit.
12. **Up-down-up** runs in `acquisition-increase-repository.test.ts` under `MIGRATION_ADVISORY_LOCK` (`migrate.test.ts` has none); the legacy notice is tested there on a schema migrated to 0049, the workaround confirmed by a raw `UPDATE` (the repository already applies this rule in TypeScript).
13. **End to end:** a second case of ACC2, in `phase-2-ownership-change.e2e.test.ts` (a second property of the fake MRE): W, the §26.2 change, `PROVISIONAL` then `CONFIRMED` §27.4 with Anna's weight `1/1`, W unaffected, the guard's `409` on a close of O1, a seller's row still closable. The schedule part waits for VC-8-02.
14. **Mutations run** (each alone, red, restored byte-identically): the day before as `d − 2` and as `d`; full shares summed again, in the domain and in 0050 separately; `VOID` rows counted (0050, and the repository's read); 5a dropped; the guard extended to sellers' rows; a seller's row ending on `d − 1` required; the guard's touch of the next Acquisition removed (RR commits both); the guard firing for a `DRAFT`; §27.4's weight from the Ownership's share; the guard's PropertyReference write removed (the trigger-order test); the repository's refusal dropped. The §27.4 property test does not catch "5a dropped" (its increases are all positive); the domain's 5a cases do.

### Open questions for review

1. **Same-day purchases and sales of one owner** cannot be expressed under (a): one row per owner and day carries one Acquisition. **Proposal:** accept the limitation (recorded as one Acquisition where that is true; otherwise not confirmable), and revisit option (b) only when a real case needs it.
2. **A seller keeping a part** needs §26.1's single commands because §26.2 applies `acquisitionId` to every created row (a limitation that exists today for any partial sale). **Proposal:** leave as is; an `acquisitionId` per `create` item of §26.2 would be its own small backlog item (recorded as VC-X-31, planned).
3. **A partial sale by an owner with several purchases:** pro rata across the owner's components with `SHARE_REDUCTION_SPLIT_TO_VERIFY` (open) is a proposal; earliest-first, latest-first or "as the contract names it" are the alternatives. **VERIFY** with the tax advisor (`beratungsfragen.md` §4, "Teilverkauf nach mehreren Erwerben"). **Resolved 2026-11-01** (§59A "Resolved by the tax review (2026-11-01)"): pro rata confirmed (Prüfbericht Frage 11); the rule parameter `shareReduction.verified` is true, so the flag no longer appears.
4. **The predecessor guard** refuses a later void or shortening of a buyer's previous row once X is confirmed (also when that row carries no Acquisition or a `DRAFT` one). **Proposal:** keep it (a confirmed purchase's share must not move); the alternative is to recompute and flag, which would let §27.4's weights stop summing to 1.
5. **Legacy confirmations** (the `1/1` workaround confirmed before 0050) stay confirmed and read `BUYER_ALREADY_OWNER` in the schedule and `OWNERSHIP_BASIS_INCOMPLETE` in §27.4; 0050 reports them and changes nothing. The owner may know whether any exist in real data (real-data-run.md). **Decided by the owner on 2026-10-31 (second set):** legacy `1/1` confirmations are **never rewritten automatically**. They keep reading `BUYER_ALREADY_OWNER` (schedule) and `OWNERSHIP_BASIS_INCOMPLETE` (§27.4), and the user corrects them explicitly (reopen and re-record the purchase as §28.1A describes). Whether such real data exists is checked separately, outside DE.

---

# 58N. Recording the Transfer of Economic Ownership (VC-X-52, implemented: migration 0067)

**Status:** implemented (VC-X-52, migration 0067; below, "As implemented (VC-X-52)"). Open questions 1–8 decided by the owner on 2026-11-04 (below, "Open questions (decided)"; Entscheidung des Projektinhabers, 2026-11-04): 1–4 and 6–8 as proposed, 5 differing from the proposal (`OPEN` when a seller of the same Acquisition in the same Realm has an AfA component, closed by an acknowledgement of §58E Part 2 with the new kind `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER`, else `INFORMATIVE`; the correction itself is the new backlog row VC-X-55). Backlog VC-X-52 (created by the owner's decision on §58K open question 4, K4). **Migration 0067** (Entscheidung des Projektinhabers, 2026-11-04: „Reihenfolge: VC-X-52 direkt nach #266, vor §58M und §58L. Es bekommt die 0067.“). A prerequisite of release stage 1 (`docs/development/freigabe-afa-erfassung.md`, beside VC-X-34). Productive AfA recording stays disabled; nothing here touches it, and no unconfirmed tax assumption reads as released by it.

**What it amends:** §27 (a new command), §27.1 (the response, `transferDate`, "In the database"), §28.1 requirement 0 (now also in the database) and "In the database (migration 0022)", §58K open question 4 and "As implemented (VC-X-34)" 7 and 12 (the date can now be entered), and, depending on open question 1, the readers of §27.1's `transferDate` listed under "The rule for the Ownerships".

**Unchanged guarantees:** an Acquisition's other data (price, share, contract date, land registry date, parties, `sourceReferences`, `notes`) stays fixed after creation (§27.1); `CONFIRMED` and `CANCELLED` stay final as **statuses** (P2-D6): this command changes no status and confirms nothing. `DE_ANSCHAFFUNGSNAHE@1`, the AfA rules and their pinned hashes are unchanged. Realm isolation and §30.1's answers are unchanged. DE still writes no cash, no split and no classification.

**Why a section of its own, after §58M:** VC-X-52 is a backlog item of its own, implemented before §58M and §58L (the owner's order above), so its number is the next free letter, not its place in the order.

### The decided facts (verbatim)

All cited as „Entscheidung des Projektinhabers, 2026-11-04“.

- **The item and its scope** (§58K K4): „Dazu die neue Backlog-Zeile für das Nachtragen an einer bestätigten Anschaffung mit Beleg, inklusive der Regel für Ownerships, die am Vertragsdatum begannen. Ohne die Zeile bliebe jeder Altbestand dauerhaft nicht final.“
- **`DRAFT` too, with the same command and rules:** „Ja, VC-X-52 sollte auch DRAFT abdecken, und zwar mit demselben Befehl und denselben Regeln wie für CONFIRMED.“
- **Requirement 0 in the database, in this migration:** „DB-Wächter für Anforderung 0: ja, aber erst mit VC-X-52 und in dessen Migration, nicht als eigene spätere.“ With the reasons and the rules given with it: „Invarianten gehören in diesem Projekt in die Datenbank, nicht nur in den Domänen-Check (AGENTS.md §28, die Trigger aus 0022). Ein Wächter heute würde aber die Altbestand-Fixtures blockieren, die §59A und die Tests für TRANSFER_DATE_MISSING brauchen, weil confirmAsBeforeVcX34 genau den Übergang DRAFT → CONFIRMED ohne Datum nimmt. Sobald VC-X-52 das Nachtragen erlaubt, ist Altbestand ein reparierbarer Zustand und kein nötiger Testpfad mehr über den Übergang.“ and
  - „Der Trigger acquisition_frozen bekommt die Regel: der Übergang nach CONFIRMED verlangt economic_transfer_date IS NOT NULL. Bestehende CONFIRMED-Zeilen bleiben unberührt, es gibt keinen Backfill.“
  - „Testdaten für Altbestand werden direkt als CONFIRMED eingefügt, nicht über den Übergang. Das ist ehrlicher als ein Repository-Bypass, weil es den Zustand erzeugt, den die Migration vorfindet, nicht den Weg, den sie verbietet.“
  - „down stellt den Trigger aus 0022 wörtlich wieder her.“
- **The order and the size:** „Es ist das kleinste der drei Items: ein Befehl, ein AuditRecord, der Wächter aus Punkt 1, die Ownership-Meldung. Ein Tag.“ and „Es ist faktisch eine Voraussetzung von Stufe 1, nicht nur „vor Freischaltung“. Eine bestätigte Anschaffung ohne Datum hat keinen AfA-Beginn und keine anschaffungsnahe Prüfung; nichts an ihr ist erfassbar. Solange VC-X-52 fehlt, ist jeder Altbestand ein toter Datensatz, der nur durch Storno und Neuanlage lebt.“
- **The tax side** (`docs/germany/pruefbericht-2026-11-01.md`, questions 3 and 14; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): the three-year window starts on the day of the transfer of economic ownership; without that date the record is incomplete; the date is an „Eingabe mit Belegquelle“.

**Decided later (2026-11-04, open question 1):** option (b), the Ownerships stay (below, "Open questions (decided)"). Before that decision this paragraph read: the rule for the Ownerships of a `CONFIRMED` Acquisition that began on the contract date was not decided; the owner's „die Ownership-Meldung“ above read as a notice rather than a move, which is why this spec proposed option (b).

### As the code stands (main dd1e4c7, after VC-X-34, #266; paths relative to `services/de-backend/src/`)

- **No route sets the date later:** `api/acquisitions.ts` has `POST /acquisitions`, `…/cancel` and `…/confirm` only (`:129`, `:182`, `:203`). The date is set on create, not before `contractDate` (`400 BEFORE_CONTRACT_DATE`, §27.1; 0020's CHECK `acquisition_transfer_dates`).
- **The database freezes it:** 0020's `acquisition_frozen` refuses any change of `economic_transfer_date` (and of the other data), refuses any change at all once the status is not `DRAFT`, and lets `version`/`updated_at` move only with a status step.
- **Requirement 0 is the repository's only:** `planConfirm` (`domains/acquisition/acquisition.ts:212`) adds `TRANSFER_DATE_MISSING`; 0022's `acquisition_step` calls `acquisition_confirmation_violation` (replaced by 0050) for requirements 1–6 on `d = coalesce(economic_transfer_date, contract_date)`, not requirement 0 (§58K "As implemented (VC-X-34)" 7). 0022's `acquisition_initial` inserts only `DRAFT`.
- **Legacy data in the tests:** `infrastructure/postgres/legacy-acquisition.test-support.ts` (`confirmAsBeforeVcX34`) takes the raw transition `DRAFT` → `CONFIRMED` of an undated row; used by `infrastructure/postgres/tax-weg.test-support.ts:350`, `depreciation-schedule.e2e.test.ts:431` and `tax-year-transfer-date.e2e.test.ts:83`, `:218`.
- **Who reads which date.** The check (§58K) and the AfA start (§59A, VC-X-33; `domains/depreciation/purchase-work.ts:144`) read `economicTransferDate` alone. §27.1's `transferDate` (`economicTransferDate ?? contractDate`, `domains/acquisition/acquisition.ts:51`) is read as **the day the buyers' Ownerships begin**: by `confirm` (`infrastructure/postgres/acquisition-repository.ts:309`) and 0050's `acquisition_confirmation_violation` (requirements 2–6 and §28.1A's increase over `d − 1`), §27.4 (`infrastructure/postgres/owner-allocation-source.ts:27`), §59A's components (`domains/depreciation/schedule.ts:118`, `ownedFrom`), the seller's cut-off (`domains/depreciation/purchase-tenure.ts:31`, `domains/depreciation/item-part.ts:159`, `domains/depreciation/recording-stage.ts:143`), the listing of a purchase in a year (`infrastructure/postgres/tax-year-depreciation.ts:251`) and the default `effectiveDate` of a land/building allocation (`infrastructure/postgres/land-building-allocation-repository.ts:56`).
- **A `DRAFT` can carry Ownerships.** Confirmation creates none (§28.1 "Effect"); WF-002 writes the buyers' Ownerships with the `DRAFT`'s id **before** `confirm` (requirement 4 needs them), from §27.1's `transferDate`, so for an undated `DRAFT` from the contract date. They can still be voided while the Acquisition is a `DRAFT` (§26.1), not after confirmation. (The backlog row's "a `DRAFT` Acquisition has no Ownerships yet, they begin on its `confirm`" does not hold; corrected here and in the row.)

### The command

```text
POST /api/v1/acquisitions/{acquisitionId}/economic-transfer-date
```

- **Domain owner:** Acquisition. **Authorization:** as §27.1.
- **Which Acquisitions take it:** `DRAFT` and `CONFIRMED`, **with the same command and the same rules** (the owner's decision above), whose `economicTransferDate` is `null`. A `CANCELLED` one takes none.
- **Body** (strict; unknown keys `400`):
  - `economicTransferDate` (business date, required): the day of the transfer of economic ownership (Übergang von Besitz, Nutzen und Lasten).
  - `sourceReferences` (1–10 strings of 1–500, trimmed as §26.1, **at least one**, `400 REQUIRED` for an empty list): the evidence (the tax review's „Eingabe mit Belegquelle“), e.g. the hand-over protocol or the contract clause. Where they are stored is open question 2.
  - `notes` (≤ 2000, optional), recorded in the AuditRecord only.
- **Order of checks** (the first refusal answers; nothing is written):
  1. `400` (body, id);
  2. unknown or foreign → `404`;
  3. `CANCELLED` → `409 CONFLICT` with `reason = "ACQUISITION_CANCELLED"` (also with a stale `If-Match`: a final status answers before the version, as §28.1);
  4. `economicTransferDate` already set → `409 CONFLICT` with `reason = "TRANSFER_DATE_ALREADY_SET"` and `details: { economicTransferDate }` (the stored date; also when it equals the body's: a set date is never changed or confirmed again, and a retry without a key is never applied twice);
  5. `If-Match` (§16.1, optional) on the Acquisition's version → `412`;
  6. `422`: `economicTransferDate` before `contractDate` → `422 BEFORE_CONTRACT_DATE` with `details: { contractDate }` (a `422`, not §27.1's `400`, since the contract date is stored, not in the body); a date after today → open question 3; under option (a) of open question 1 also the blocked moves (`422 TRANSFER_DATE_BLOCKED`, below).
- **Success:** `200` with the Acquisition (§27.1; `economicTransferDate` set, `version` + 1, `ETag`), its `status` unchanged. AuditRecord **`ECONOMIC_TRANSFER_DATE_RECORDED`** on the Acquisition with `economicTransferDate`, `sourceReferences`, `notes`, `contractDate`, the status at the time and, under option (b), `ownershipStart` (below). One AuditRecord; none on any Ownership under option (b).
- **Idempotency (§15):** `Idempotency-Key` with scope `acquisition.transfer-date.record`, fingerprint of the Acquisition id and the normalized body (texts trimmed, `sourceReferences` as given). Replay `200` with the recorded body and `Idempotent-Replayed: true`; another payload with the same key `409`. Without a key a retry answers step 4's `409`, so it is never applied twice.
- **Concurrency and locks** (one READ COMMITTED transaction, the order of every path, §27.1): claim the key → the PropertyReference's no-op write (as every Ownership writer, §26.1) → the Acquisition `FOR UPDATE` → re-read → check → write → AuditRecord → record the key. So it serialises with `confirm` and `cancel` (same order, same Acquisition lock), with cost, payment and allocation writes (they write the Acquisition row, §27.2, §27.3) and with every Ownership write of the PropertyReference. A concurrent `confirm` of a `DRAFT` either comes first (the command then dates a `CONFIRMED` Acquisition, by the same rules) or waits and then sees the date (requirement 0 met). Two recordings of one Acquisition: the second sees the first and answers `TRANSFER_DATE_ALREADY_SET`.
- **No other field moves.** The status, `confirmedAt`, `transferDate` under option (b) (below) and every cost, payment, allocation and Ownership stay as they are.

### `DRAFT` and `CONFIRMED`

- **`CONFIRMED` (legacy data):** an Acquisition confirmed before VC-X-34 without the date (§28.1 requirement 0, legacy). Its buyers' Ownerships began on `contractDate` (requirement 2 was checked on `transferDate` = `contractDate`), and its sellers' rows end on `contractDate − 1` (§28.1A "The seller side"). Those rows can no longer be voided (§28.1), and `validFrom` never changes (0019/0020's `ownership_frozen`). What the recorded date means for them is open question 1.
- **`DRAFT`:** the same command, the same checks and the same AuditRecord. After it, `confirm` finds requirement 0 met. A `DRAFT` **may already carry Ownerships** (written by WF-002 from the contract date while the date was unset, above); a `DRAFT` without any has nothing the rule of open question 1 could find. Whether the rule for the Ownerships applies to a `DRAFT`'s existing rows exactly as to a `CONFIRMED` one is open question 4 (proposal: yes, the same rule).

### The rule for the Ownerships (open question 1; decided 2026-11-04: (b))

**Amended by §58R (VC-X-57, ADR-044; Entscheidung des Projektinhabers, 2026-11-06):** option (b) below stays the rule for every Acquisition confirmed before migration 0073 (legacy data); a `DRAFT` dated by this command has `ownershipStart` = `economicTransferDate` and is confirmed on it, and its §58N flag no longer arises.

When the recorded date equals `contractDate` nothing differs, under either option: the Ownerships already begin on the transfer date. When it is later:

- **(a) Move them.** The command moves the `validFrom` of the buyers' Ownerships carrying the Acquisition, and the `validUntil` of the sellers' rows ending on `contractDate − 1`, to the recorded date (and the day before), under §28.1's locks, and re-checks requirements 2–6 of §28.1 (with §28.1A's 5a/5b) on the new date. Refused (`422 TRANSFER_DATE_BLOCKED` with `details.blockedBy`) while a later fact rests on the old start: a further ownership change or close of those rows (§26.2), a successor row of a seller (§28.1A's guard), a land/building allocation whose `effectiveDate` is the old start (§27.3), a recorded schedule version covering the purchase (§60). It needs 0019/0020's `ownership_frozen` relaxed for this path (`validFrom` is fixed and `validUntil` is "never extended", §26.1), AuditRecords on every moved row, and makes the history of an Ownership movable for the first time.
- **(b) Keep them (proposal).** The Ownerships stay as they are. The recorded date starts the check's window (§58K) and the AfA (§59A) and nothing else. The day the Ownerships begin, today §27.1's `transferDate`, is kept as a date of its own (**`ownershipStart`**), so no reader of it moves:
  - **`ownershipStart`** is `contractDate` for an Acquisition whose `economicTransferDate` was recorded by this command, else `economicTransferDate ?? contractDate` as today. It is derived, not stored: 0067 adds `economic_transfer_recorded_at` (`timestamptz`, `NULL` until this command sets it, with the date), so no existing row changes and no backfill is needed.
  - **Every reader of `transferDate` listed under "As the code stands"** (confirm's requirements 2–6 and 5a/5b, 0050's database function, §27.4, §59A's `ownedFrom` and the seller's cut-off, the listing of a purchase, the allocation's default `effectiveDate`) reads `ownershipStart`; the check and the AfA keep reading `economicTransferDate`. §27.1's response field `transferDate` **is** `ownershipStart` (its meaning as §58K's "Unchanged guarantees" state it: "the day the buyers' Ownerships begin"); `economicTransferDate` is the recorded date. For every Acquisition not dated by this command the two are what they are today.
  - **The notice („die Ownership-Meldung“):** when `ownershipStart` ≠ `economicTransferDate`, the flag **`OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER`** with `details: { acquisitionId, ownershipStart, economicTransferDate }`, on the Acquisition's read (a new `flags` list, additive), on §59A's purchase component and, by it, in the tax-year view's AfA. Its level is open question 5 (proposal: `INFORMATIVE`).
  - **Consequences named:** the buyers hold the share from the contract date while their AfA starts at the transfer (no AfA between the two; the months as §59A); a seller's tenure and AfA end on `contractDate − 1`, the ownership end, not at the transfer (§59A's cut-off finds the Acquisition by `ownershipStart`); the flag names both.

### Example (synthetic)

PropertyReference P. Acquisition L: `contractDate` **2025-03-01**, no `economicTransferDate`, buyer A, seller S, `acquiredShare` `"1/1"`, price 200,000.00, a confirmed allocation with building 160,000.00 (the anschaffungsnahe threshold 15 % = 24,000.00), **confirmed before VC-X-34** (legacy). A's Ownership O_A `"1/1"` from 2025-03-01 carrying L; S's row ends 2025-02-28. A repair of 30,000.00 net, `MAINTENANCE` / `DEDUCTIBLE`, performed 2025-04-07 – 2025-04-25.

- **Before:** the check `NOT_COMPUTABLE` (`TRANSFER_DATE_MISSING`, `{ contractDate: "2025-03-01" }`); the AfA component `TRANSFER_DATE_MISSING` in every year; every year of P from 2025 on not final (`ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`).
- **The command:** `POST …/acquisitions/L/economic-transfer-date` with `{ "economicTransferDate": "2025-05-01", "sourceReferences": ["Übergabeprotokoll 2025-05-01 (synthetisch)"] }` → `200`, `version` + 1, AuditRecord `ECONOMIC_TRANSFER_DATE_RECORDED`.
- **After, under (b):** the check's window 2025-05-01 – 2028-05-01; the repair, performed before it, is outside the window and not summed; the check is computed (its status and `final` by §58B's rules as for any dated Acquisition). The AfA starts in May 2025 (months as §59A: 8/12 of the year's amount in 2025). O_A stays from 2025-03-01, `transferDate` (= `ownershipStart`) stays 2025-03-01, §27.4 still answers `CONFIRMED` with A's weight `1/1`, S's cut-off is unchanged; the flag `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` `{ ownershipStart: "2025-03-01", economicTransferDate: "2025-05-01" }`. **No figure of 2024 moves**, and in 2025 only the AfA (now computed) and the check differ; rent, interest, WEG and every other section are unchanged.
- **After, under (a):** O_A's `validFrom` 2025-05-01 and S's row's `validUntil` 2025-04-30 (with their AuditRecords); refused instead when, say, an allocation of L carries `effectiveDate` 2025-03-01.
- **Why the date matters:** read from the contract date (as before VC-X-34) the repair would lie in the window and, above 24,000.00, be flagged `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN`.
- **Counter-example:** a `DRAFT` L′ with `contractDate` 2025-03-01, no date and no Ownerships: the command with 2025-03-01 (the transfer on the contract date) → `200`; then the buyers' Ownerships from 2025-03-01 and `confirm` → `200` (requirement 0 met). A second command on L′ → `409 TRANSFER_DATE_ALREADY_SET`; one with 2025-02-28 on an undated Acquisition → `422 BEFORE_CONTRACT_DATE`.

### Migration 0067

- **(i) The date's guard** (`acquisition_frozen`, 0020, replaced): exactly one change of the Acquisition's data is allowed, `economic_transfer_date` from `NULL` to a date, together with `economic_transfer_recorded_at` from `NULL` to a time (and the evidence column of open question 2, if any), on a row whose `OLD.status` is `DRAFT` or `CONFIRMED`, with `NEW.status = OLD.status` and `version = OLD.version + 1`. Refused past the repository: a change of a set date (also to `NULL`), a date on a `CANCELLED` row, the date together with a status step, the date without `economic_transfer_recorded_at` (or the reverse), `version` not raised by exactly one, any other field. Everything else of 0020's function (frozen data, final statuses, `ACQUISITION_HAS_VALID_OWNERSHIPS`, `version` only with a step) is unchanged. 0020's CHECK `acquisition_transfer_dates` keeps the date on or after `contract_date`; a CHECK ties `economic_transfer_recorded_at IS NOT NULL` to `economic_transfer_date IS NOT NULL`.
- **(ii) Requirement 0 in the database:** the transition to `CONFIRMED` requires `economic_transfer_date IS NOT NULL` (raised as `TRANSFER_DATE_MISSING`, before requirements 1–6). Rows already `CONFIRMED` are untouched, **no backfill**. **Where:** the owner names `acquisition_frozen`; the transition's check lives in 0022's `acquisition_step` (which calls `acquisition_confirmation_violation`), while `acquisition_frozen` is 0020's. This spec puts requirement 0 into `acquisition_step` and the date's guard into `acquisition_frozen`, and `down` restores **both** verbatim (0022's `acquisition_step`, 0020's `acquisition_frozen`); open question 6 asks the owner to confirm the reading.
- **(iii) Under option (b):** 0050's `acquisition_confirmation_violation` is replaced only in its two `d :=` lines (`ownershipStart`: `contract_date` when `economic_transfer_recorded_at IS NOT NULL`, else `coalesce(economic_transfer_date, contract_date)`), so a `DRAFT` dated by the command is confirmed on the day its Ownerships begin, past the repository as through it (open question 4); `down` restores 0050's function verbatim. Under option (a) instead: `ownership_frozen` admits the moves of this command only (a marker the command sets in its transaction; specified with (a) if chosen).
- **`down`:** refuses while a row carries `economic_transfer_recorded_at` (the recorded dates and their evidence would lose their marker, and 0020's guard could no longer tell them from a created date); otherwise drops the new column(s) and restores the functions above verbatim.
- **Legacy test data, then:** `confirmAsBeforeVcX34` is replaced by a helper that **inserts** the legacy state directly as `CONFIRMED` (the owner's decision), not through the transition. Inserting a `CONFIRMED` row meets 0022's `acquisition_initial` (only `DRAFT`), 0020's `acquisition_party_frozen` (parties only with a `DRAFT`) and `ownership_acquisition_draft` (new Ownerships only for a `DRAFT`); how the helper passes them is open question 7. Its callers (`tax-weg.test-support.ts:350`, `depreciation-schedule.e2e.test.ts:431`, `tax-year-transfer-date.e2e.test.ts:83`, `:218`) switch to it; the VC-X-34 tests keep their legacy cases.
- No other table, column or CHECK changes. `docs/development/api-inventory.md` gains the route (`yarn api:inventory`).

### Effects

- **The anschaffungsnahe check** (§58K): computable from the recorded date; nothing else clears `TRANSFER_DATE_MISSING` (§58K "Nothing clears it but the date"). A capitalisation on the check (`anschaffungsnaheAcquisitionId`) is accepted again for work in the window (0066's guard reads the date).
- **The AfA** (§59A): the purchase component gets its start (`start.dateSource` `ECONOMIC_TRANSFER_DATE`) and is computed by §59A's rules; the per-owner parts and the tenure under (b) as before (`ownershipStart`), under (a) from the moved rows.
- **The tax-year view's finality** (§58C): `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` no longer names L in years outside the window; inside it, by §58B's `final`. A year can turn from `final: false` to `true` (the reverse of VC-X-34's release note, open question 8).
- **The change flags** (§58E `ATTRIBUTION_INPUT_CHANGED`, §58G `PROPERTY_PART_CHANGED`, §58H–§58J): not raised. The date is no input of an item's tax year or of a Loan split's property part (§58K "No interaction with VC-X-28/48/49/50/51's flags": "An `economicTransferDate` entered later would change the check, not a year or a part"); `ECONOMIC_TRANSFER_DATE_RECORDED` is no kind of their tables. The years it changes were not final while the date was missing (§58K), so no final year is reopened silently.
- **Recorded schedule versions** (§60): the date is an input of the purchase component, so `inputFingerprint` of every year of the component changes and a version recorded before shows `DEPRECIATION_CHANGED_SINCE_RECORDED` (open) until a new version supersedes it. Under (a) the command is refused while such a version exists; under (b) nothing is refused. Productively no version exists (recording disabled).

### Tests the implementation needs

- **Domain (pure):** the command's plan: `DRAFT` and `CONFIRMED` the same; the order of checks (`400` → `404` → `409 ACQUISITION_CANCELLED` → `409 TRANSFER_DATE_ALREADY_SET` → `412` → `422`), each refusal alone and the first of two; the date **equal to** `contractDate` accepted, one day before refused `BEFORE_CONTRACT_DATE`; `sourceReferences` empty `400`; under (b) `ownershipStart` for a dated, an undated and a created-with-date Acquisition, and the flag only when they differ.
- **Repository (PostgreSQL):** the example: legacy L (inserted as `CONFIRMED` by the new helper) gets a computed check and AfA start after the command; a `DRAFT` without the date dated by the command and then confirmed (requirement 0 met), with and without existing Ownerships (open question 4); **`CANCELLED`** refused with nothing written; **already set** refused (the same date and another); **Realm isolation:** another Realm's Acquisition `404`, and its undated legacy row stays not computable in its own Realm; **history:** one `ECONOMIC_TRANSFER_DATE_RECORDED` with date, evidence and status, none on an Ownership under (b), none on a refusal; idempotent replay and a key with another payload; concurrency (RC) against `confirm` of the same `DRAFT` (both orders), against `cancel`, and two recordings.
- **Past the repository (0067)**, each with a counter-check (the guard neutralised, the test red): a raw change of a set date, a raw set to `NULL`, a raw date on a `CANCELLED` row, the date with a status step, the date without `economic_transfer_recorded_at`, a raw transition to `CONFIRMED` without the date (refused `TRANSFER_DATE_MISSING`; **counter-check:** with the date it passes); an existing undated `CONFIRMED` row untouched by `up`; **down:** refused with a recorded row, and after removing it `down` restores 0022's and 0020's (and under (b) 0050's) functions verbatim (compared with `pg_get_functiondef` before `up`), then `up` again.
- **Unchanged money sums:** the views of P for the years **before the transfer year** (2024 in the example) equal in every line, section, `result` and `owners` before and after the command; in the transfer year every section but the AfA equal; §27.4's parts unchanged under (b).
- **End to end:** `acquisition-transfer-date.e2e.test.ts` over HTTP: the example (the command, the check, the schedule, the views 2024–2029, the flag), the `DRAFT` path to `confirm`, the refusals, Realm B `404`, the AuditRecords; ACC7 and ACC8 unchanged.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte): the `CANCELLED` check dropped; the already-set check dropped (a set date overwritten); `>` instead of `>=` against `contractDate` (the transfer on the contract date refused); the `DRAFT` status refused; the evidence minimum removed; `version` not raised; the AuditRecord dropped; the guard (i) admitting a change of a set date; the guard admitting a `CANCELLED` row; requirement 0 removed from the transition (ii); `down` without the restore of 0022's trigger; under (b): `ownershipStart` reading `economicTransferDate` (§27.4 answers `409`, the seller's cut-off lost), the flag raised when the dates are equal, the flag dropped.

### Open questions (decided)

1. **The rule for the Ownerships of a `CONFIRMED` Acquisition that began on the contract date, when the recorded date differs.** **Proposal: (b)**, the Ownerships stay; the recorded date starts only the check's window and the AfA; `ownershipStart` keeps every reader of today's `transferDate` where it is; the flag `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` names the difference („die Ownership-Meldung“). Small (one derived date, one flag), no history moved, nothing refused for later facts. **Alternative (a):** move the buyers' `validFrom` and the sellers' closing day to the recorded date under §28.1's locks, requirements 2–6 re-checked, refused while later facts rest on the old start (ownership changes, successor rows, an allocation's `effectiveDate`, a recorded version); legally closer for the seller's AfA end, but it relaxes `ownership_frozen` for the first time and leaves legacy data unrepairable whenever a later fact exists. **Open.** **Decided (as proposed; Entscheidung des Projektinhabers, 2026-11-04, Frage 1):** (b). The Ownerships stay; the recorded date starts the window and the AfA; `ownershipStart` stays the same for every reader of today; the notice names the difference. The alternative (a) is not taken: it would relax `ownership_frozen` for the first time and leave legacy data with later facts unrepairable; P2-D6 (the start on the contract date) is a model decision that does not tip over within VC-X-52.
2. **Where the evidence is stored.** **Proposal:** a column `economic_transfer_source_references` (`text[]`, set with the date, at least one entry, CHECK with it), shown as `economicTransferSourceReferences` in §27.1's response, besides the AuditRecord. **Alternatives:** the AuditRecord only (the evidence then readable only in the history); appended to `sourceReferences` (one list, but a frozen field changes and the evidence is no longer tied to the date). **Decided (as proposed; Frage 2):** the column `economic_transfer_source_references`, set with the date, at least one entry, CHECK. The evidence belongs to the fact, not only to the history.
3. **A date after today.** **Proposal:** allowed, as on create (§27.1 sets no upper bound; a `DRAFT`'s transfer is often fixed by the contract ahead of the day, and the evidence can be the contract clause). **Alternative:** `422 TRANSFER_DATE_IN_FUTURE` after today (Europe/Berlin), since the evidence of a transfer exists only after it; then create should get the same bound (a separate change). **Decided (as proposed; Frage 3):** a date after today is allowed; the contract often fixes the transfer ahead, and `create` has no upper bound either.
4. **A `DRAFT` that already carries Ownerships from the contract date.** **Proposal:** the same rule as for `CONFIRMED` (the owner's „denselben Regeln“): under (b) `ownershipStart` stays `contractDate`, so the existing rows meet requirement 2 and `confirm` passes (0067 (iii)); a `DRAFT` without Ownerships writes them from `ownershipStart` too. **Alternative:** for a `DRAFT` the recorded date is also the ownership start: the rows from the contract date are voided and written again (allowed on a `DRAFT`), but a seller's row closed on `contractDate − 1` cannot be extended (§26.1), so a gap shows as `INCOMPLETE` and the seller's year as `DISPOSAL_DATE_MISSING` (§59A). **Decided (as proposed; Frage 4):** the same rule (b) for a `DRAFT`; existing rows from the contract date meet requirement 2, `confirm` passes. **Superseded for the future by §58R** (VC-X-57, migration 0073; Entscheidung des Projektinhabers, 2026-11-06, §58R Frage 2): before the confirmation a recorded date is the ownership start, so a `DRAFT` dated by this command is confirmed on `economicTransferDate` and its rows from the contract date are refused (repair: §58Q's act, or void and rewrite); a `DRAFT` confirmed under this rule before 0073 keeps it (§58R rule 1, branch 4). The decision stays quoted here and below.
5. **The level of `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER`** (under (b)). **Proposal:** `INFORMATIVE`: it holds no year open, otherwise the legacy data VC-X-52 is meant to repair would stay not final. **Alternatives:** `OPEN`, cleared by an acknowledgement (§58E Part 2's routes with a new kind); or `OPEN` without acknowledgement (every such year stays not final for good). **Decided, differing from the proposal (Frage 5):** not only informative. `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` is `OPEN` as soon as a seller of the same Acquisition in the same Realm has an AfA component, else `INFORMATIVE`: between contract and transfer nobody would get AfA, a wrong figure in DE, not a mere notice; with an external seller DE computes nothing wrong. The `OPEN` is closed by an acknowledgement of §58E Part 2 with the new kind `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER`, so legacy data stays repairable. A new backlog row (**VC-X-55**) takes the actual correction: extending a seller Ownership closed on `contractDate − 1` up to the transfer, with evidence, as an amendment of §26.1.
6. **Where requirement 0 sits in the database.** **Proposal:** in 0022's `acquisition_step` (the trigger that checks the transition), the date's guard in 0020's `acquisition_frozen`; `down` restores both verbatim. This reads the owner's „Der Trigger acquisition_frozen …“ and „down stellt den Trigger aus 0022 wörtlich wieder her“ together (the transition's trigger is 0022's). **Alternative:** both rules in `acquisition_frozen` (literally as worded); `down` then restores 0020's `acquisition_frozen` and leaves 0022's trigger unchanged. **Decided (as proposed; Frage 6):** requirement 0 in 0022's `acquisition_step`, the date's guard in 0020's `acquisition_frozen`, `down` restores both verbatim (the owner: „Meine Formulierung „acquisition_frozen“ war ungenau; der Übergangs-Trigger ist der richtige Ort.“).
7. **How the legacy helper inserts a `CONFIRMED` row.** **Proposal:** one transaction in the test's own schema: `ALTER TABLE … DISABLE TRIGGER` for exactly `acquisition_initial`, `acquisition_party_frozen` and `ownership_acquisition_draft` (no other trigger: 0019's invariants and the frozen guards still run), insert the Acquisition as `CONFIRMED` with `confirmed_at`, its parties and the buyers' Ownerships from the contract date, re-enable, and assert `acquisition_confirmation_violation(id) IS NULL` (the state a confirmation before VC-X-34 produced). The pattern exists (`depreciation-schedule-source.test.ts:512`). **Alternatives:** the old transition in a schema migrated to 0066 and then `up` to 0067 (the most faithful, slower, one schema per such test); or `SET LOCAL session_replication_role = replica` (needs a superuser, the test role is none, and it also turns off the foreign keys). **Decided (as proposed; Frage 7):** the legacy helper disables exactly the three triggers in one transaction and checks `acquisition_confirmation_violation(id) IS NULL` at the end.
8. **The release note and §58K.** **Proposal:** VC-X-52's release note says that legacy data can now be dated, that years of its PropertyReference can turn from `final: false` to `true`, that a new Acquisition can no longer be confirmed without the date past the repository either, and (under (b)) that `transferDate` stays the ownership start; §58K "As implemented (VC-X-34)" 12's last sentence becomes "VC-X-52 (§58N) records the date". **Alternative:** no note of its own, only §58K's sentence changed. **Decided (as proposed; Frage 8):** a release note of its own; §58K's sentence 12 becomes "VC-X-52 (§58N) records the date".

**Decided by the owner on 2026-11-04 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-04“):

„Alle acht beantwortet. Abweichung nur bei Frage 5, und die folgt dem Review von #267.

- **1: (b), wie vorgeschlagen.** Die Ownerships bleiben, das erfasste Datum startet nur Fenster und AfA, `ownershipStart` bleibt für alle heutigen Leser gleich, die Meldung nennt die Abweichung. (a) würde `ownership_frozen` zum ersten Mal lockern und Altbestand mit späteren Fakten unreparierbar lassen. P2-D6 (Beginn am Vertragsdatum) ist eine Modellentscheidung, die nicht nebenbei in VC-X-52 kippt.
- **2: wie vorgeschlagen.** Eigene Spalte `economic_transfer_source_references`, mit dem Datum gesetzt, mindestens ein Eintrag, CHECK. Der Beleg gehört an den Fakt, nicht nur in die Historie.
- **3: wie vorgeschlagen.** Ein Datum nach heute ist erlaubt; der Vertrag legt den Übergang oft voraus fest, und `create` kennt auch keine Obergrenze.
- **4: wie vorgeschlagen.** Für `DRAFT` dieselbe Regel (b); bestehende Zeilen ab Vertragsdatum erfüllen Anforderung 2, `confirm` läuft durch.
- **5: nicht nur informativ.** `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` ist `OPEN`, sobald ein Verkäufer derselben Anschaffung im selben Realm eine AfA-Komponente hat, sonst `INFORMATIVE`. Das Review hat recht: zwischen Vertrag und Übergang bekäme sonst niemand AfA, und das ist eine falsche Zahl in DE, kein bloßer Hinweis. Bei einem externen Verkäufer rechnet DE nichts Falsches, also informativ. Das `OPEN` wird durch eine Quittierung über §58E Teil 2 geschlossen, neuer Kind `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER`; damit bleibt Altbestand reparierbar. Dazu eine neue Backlog-Zeile für die eigentliche Korrektur: das Verlängern einer am `contractDate − 1` geschlossenen Verkäufer-Ownership bis zum Übergang mit Beleg, als Änderung von §26.1, denn heute kann das niemand.
- **6: wie vorgeschlagen.** Anforderung 0 in 0022s `acquisition_step`, der Datumswächter in 0020s `acquisition_frozen`, `down` stellt beide wörtlich her. Meine Formulierung „acquisition_frozen“ war ungenau; der Übergangs-Trigger ist der richtige Ort.
- **7: wie vorgeschlagen.** Der Altbestand-Helfer schaltet in einer Transaktion genau die drei Trigger ab und prüft am Ende `acquisition_confirmation_violation(id) IS NULL`. Die Migrations-Variante ist treuer, aber ein Schema je Test; die Replica-Rolle braucht Superuser und schaltet Fremdschlüssel ab.
- **8: wie vorgeschlagen.** Eigene Release-Note, §58K Satz 12 wird zu „VC-X-52 (§58N) erfasst das Datum“.

Reihenfolge bleibt: VC-X-52 jetzt mit 0067, VC-X-27 danach. Kein Vorziehen.“

**Still open (owner):** none. Open questions 1–8 are decided (2026-11-04, above): 1–4 and 6–8 as proposed (the alternatives not taken), 5 differing from the proposal. **Follow-up backlog row the decisions create:** VC-X-55 (extending a seller Ownership closed on `contractDate − 1` up to the transfer, with evidence; an amendment of §26.1; question 5).

### As implemented (VC-X-52)

Implemented as specified, with the owner's decisions of 2026-11-04 (questions 1–8; „Entscheidung des Projektinhabers, 2026-11-04“); where this section and the decisions differ, the decisions win (deviations below). **Migration 0067** (`0067_acquisition_transfer_date_record`, the next free number on main). One route added (`POST /acquisitions/{acquisitionId}/economic-transfer-date`); `docs/development/api-inventory.md` regenerated with `yarn api:inventory`. Productive AfA recording stays disabled; nothing here touches it. Paths relative to `services/de-backend/src/`.

1. **The command** (`api/acquisitions.ts`, `application/acquisitions.ts` `recordEconomicTransferDate`, `domains/acquisition/transfer-date.ts`, `infrastructure/postgres/acquisition-transfer-date.ts`): the body strict; `sourceReferences` 1–10 strings, trimmed, 1–500 each, an empty or missing list `400 REQUIRED`; `notes` trimmed (empty is `null`), recorded in the AuditRecord only. `planRecordTransferDate` keeps §58N's order after `400`/`404`: `409 ACQUISITION_CANCELLED` (also with a stale `If-Match`) → `409 TRANSFER_DATE_ALREADY_SET` with `details.economicTransferDate` (also for the same date and for a date set on create) → `412` → `422 BEFORE_CONTRACT_DATE` with `details.contractDate`; a date after today is accepted (question 3). `200` with the Acquisition, `ETag`, `version` + 1, the status, `confirmedAt` and every cost, payment, allocation and Ownership unchanged. One AuditRecord `ECONOMIC_TRANSFER_DATE_RECORDED` with `economicTransferDate`, `sourceReferences`, `notes`, `contractDate`, `status` and `ownershipStart`; none on an Ownership, none on a refusal. Idempotency scope `acquisition.transfer-date.record`, fingerprint the id and the normalized body; replay `200` with `Idempotent-Replayed: true`, another payload `409`. Locks: key → PropertyReference (no-op write) → Acquisition `FOR UPDATE` → plan → write → AuditRecord → key, one READ COMMITTED transaction.
2. **`ownershipStart`** (question 1, option (b); `domains/acquisition/acquisition.ts`) replaces the function `transferDate`: the contract date once `economicTransferRecordedAt` is set, else `economicTransferDate ?? contractDate`. Every reader switched: `planConfirm`, `structureViolations` and `buyerIncreases` (§28.1, §28.1A), the repository's `confirm` (`infrastructure/postgres/acquisition-repository.ts`), §27.4 (`infrastructure/postgres/owner-allocation-source.ts`), §59A's `ownedFrom` (`domains/depreciation/schedule.ts`), the seller's cut-off (`domains/depreciation/purchase-tenure.ts`, `item-part.ts`, `recording-stage.ts`; the inline `economicTransferDate ?? contractDate` gone), the listing of a purchase in a year (`infrastructure/postgres/tax-year-depreciation.ts`), the allocation's default `effectiveDate` (`infrastructure/postgres/land-building-allocation-repository.ts`, the SQL `coalesce` now a `CASE` on `economic_transfer_recorded_at`), §27.1's response field `transferDate`, and in the database 0050's `acquisition_confirmation_violation` and `acquisition_increase_violation` (their `d :=` lines, migration 0067 (iii)). The check (§58K) and the AfA start (§59A) read `economicTransferDate` alone, unchanged. `ScheduleAcquisition` carries `economicTransferRecordedAt` (optional; read by `infrastructure/postgres/depreciation-schedule-source.ts`).
3. **The response** (§27.1, additive): `economicTransferRecordedAt`, `economicTransferSourceReferences` (question 2) and `flags`.
4. **The flag** (question 5, decided differing from the proposal): `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` when `ownershipStart` ≠ `economicTransferDate`, `details: { acquisitionId, ownershipStart, economicTransferDate }`. **"A seller has an AfA component"** is read as: a seller of the Acquisition holds a `VALID` Ownership of the same PropertyReference in the same Realm carrying another, not cancelled Acquisition, i.e. a part of a purchase component of §59A (`infrastructure/postgres/ownership-start-reads.ts`, `sellersWithAfaComponent`; `domains/depreciation/purchase-work.ts` reads the same from the schedule's Ownerships). It shows:
   - on the Acquisition's read (`flags[]`, with `level` `OPEN` or `INFORMATIVE`; `infrastructure/postgres/acquisition-rows.ts`);
   - on §59A's purchase component (`flags[]`, `details.level` the decided level; `domains/depreciation/purchase-work.ts`);
   - as a **year flag of the tax-year view** (`domains/taxation/ownership-start-changes.ts`) in every year the gap `[ownershipStart, economicTransferDate − 1]` touches, `details` a list of entries `{ acquisitionId, ownershipStart, economicTransferDate, level, auditRecordId, recordedAt, changeFingerprint, acknowledgement }`; open while an `OPEN` entry has no matching `ACTIVE` acknowledgement (`domains/taxation/tax-year-review.ts`), informative otherwise. The transfer on the contract date raises nothing, and neither does a `CANCELLED` Acquisition (a `DRAFT` dated, then cancelled): `ownershipStartFlag` returns no flag for it, `ownershipStartFactsOf` reads no cancelled one, so the view shows no entry and an acknowledgement of the kind answers `409 CHANGE_NOT_FLAGGED` (review of #268).
5. **The acknowledgement** (§58E Part 2, the new kind): the change is the `ECONOMIC_TRANSFER_DATE_RECORDED` record on the entity `Acquisition`, `items: []`, the fingerprint §58E's canonical JSON over the empty list; the command's snapshot reads the same facts (`infrastructure/postgres/tax-statement-repository.ts`, `application/tax-statements.ts`), `kind` accepts `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` (`api/tax-statements.ts`); no item row is written. A withdrawal opens the year again.
6. **Migration 0067** (question 6): `economic_transfer_recorded_at` and `economic_transfer_source_references` with the CHECKs `acquisition_transfer_record` (time and evidence together, only with the date) and `acquisition_transfer_source_references` (1–10 entries, none `NULL`, none empty); 0020's `acquisition_frozen` admits exactly the one change (the date from `NULL` with its time and evidence on a `DRAFT` or `CONFIRMED` row, no status step, `version` + 1, nothing else) and refuses every other change of the three columns; 0022's `acquisition_step` refuses the transition to `CONFIRMED` without the date (`TRANSFER_DATE_MISSING`) before requirements 1–6; 0050's two functions read `ownershipStart`; `tax_year_acknowledgement` (0065's CHECKs) gains the kind on the entity `Acquisition`, the shape guard (0065's function) refuses any item of it. No existing row changes, no backfill. `down` refuses (`23514`) while a recorded date or an acknowledgement of the new kind exists, else restores every function and CHECK verbatim and drops the columns.
7. **Legacy test data** (question 7): `infrastructure/postgres/legacy-acquisition.test-support.ts` `insertConfirmedAsBeforeVcX34` replaces `confirmAsBeforeVcX34`: one transaction, exactly `acquisition_initial`, `acquisition_party_frozen` and `ownership_acquisition_draft` disabled, the Acquisition inserted `CONFIRMED` with its parties and the buyers' Ownerships from the contract date (sellers' rows named in `close` ended the day before, first), the triggers enabled again, `acquisition_confirmation_violation(id) IS NULL` asserted (else rolled back). Its callers switched: `infrastructure/postgres/tax-weg.test-support.ts`, `depreciation-schedule.e2e.test.ts` (C's undated purchase: B's row closed and C's row inserted by the helper instead of the ownership change), `tax-year-transfer-date.e2e.test.ts` (the K4 refusal kept on a `DRAFT` of its own PropertyReference, the legacy Q inserted), and the new `api.legacy` of `phase-8-acceptance.test-support.ts`. Three existing tests confirmed an undated row raw and now carry the date: `infrastructure/postgres/acquisition-cost-repository.test.ts` (records it first), `loan-allocation-repository.test.ts` (inserted with it); `acquisition-increase-repository.test.ts`'s 0049-schema case inserts its drafts raw (the repository reads 0067's columns). `api/acquisitions.test.ts` (the additive fields) and `phase-2-acceptance.e2e.test.ts` (the route table) name the change.
8. **Effects as specified:** the check computable from the recorded date, the AfA's start `ECONOMIC_TRANSFER_DATE`, years outside the window final by §58B's rules; the change flags of §58E/§58G–§58J not raised (the date is no input of an item's year or part); a recorded schedule version would show `DEPRECIATION_CHANGED_SINCE_RECORDED` (productively none exists). ACC7 and ACC8 unchanged (every Acquisition of both is dated); both green in the full suite.
9. **Tests:** `domains/acquisition/transfer-date.test.ts` (pure: `DRAFT` and `CONFIRMED` the same, the order of checks each alone and the first of two, the contract date accepted and the day before refused, a future date, the fingerprint, `ownershipStart` undated / created with a date / recorded, the flag only when the dates differ, `OPEN` and `INFORMATIVE`); `domains/taxation/ownership-start-changes.test.ts` (pure: the years of the gap, across a year end and a transfer on 1 January, no change for equal dates, the level, no items, the fingerprint per year, `final` with and without an acknowledgement, a withdrawn one not counting, `planAcknowledgement` with and without `kind`); `infrastructure/postgres/acquisition-transfer-date.test.ts` (PostgreSQL: the example on legacy L with `version` + 1, one AuditRecord, no Ownership written, §27.4 unchanged, a read writing nothing; `OPEN` with an in-Realm seller and its counter-check; a `DRAFT` dated then confirmed with Ownerships from the contract date, without any, with the transfer on the contract date, and the counter-check of a `DRAFT` created with the later date; every refusal writing nothing; Realm isolation; idempotency; two recordings at once; 0067's guards past the repository each with its counter-check; requirement 0 in the transition and its counter-check; the acknowledgement kind and its shape guard; `down` refused with a recorded date and otherwise restoring 0020's, 0022's, 0050's and 0065's functions and CHECKs verbatim (compared with `pg_get_functiondef` / `pg_get_constraintdef` of a schema migrated to 0066), an undated `CONFIRMED` row untouched by `up` and `down`, then `up` again); `acquisition-transfer-date.e2e.test.ts` (over HTTP: the example with an external seller: before and after, the refusals, the AuditRecord, the allocation's default `effectiveDate`, the check, the AfA of 2025 (2,133.33), 2024 equal in every figure, 2025 in every section but the AfA, the flag informative, 2025 final once recorded; the in-Realm seller: S2's tenure to 2025-02-28 and the AfA from 2025-05-01, the flag `OPEN` in 2025 only, not final until acknowledged, final after, no figure moved, Realm B `404`; the `DRAFT` path with the key replayed, a future date, `CANCELLED` `409`).
10. **Mutations** (each applied alone, the file restored byte for byte, `sha256sum -c` OK; red tests over the four test files above):

| # | Mutation | File | Red tests | Red in |
|---|---|---|---|---|
| M1 | the CANCELLED check dropped | `domains/acquisition/transfer-date.ts` | 3 | acquisition-transfer-date.e2e.test.ts, domains/acquisition/transfer-date.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M2 | the already-set check dropped (a set date overwritten) | `domains/acquisition/transfer-date.ts` | 5 | acquisition-transfer-date.e2e.test.ts, domains/acquisition/transfer-date.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M3 | the contract date itself refused (`<=` instead of `<`) | `domains/acquisition/transfer-date.ts` | 4 | acquisition-transfer-date.e2e.test.ts, domains/acquisition/transfer-date.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M4 | the DRAFT status refused | `domains/acquisition/transfer-date.ts` | 4 | acquisition-transfer-date.e2e.test.ts, domains/acquisition/transfer-date.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M5a | the evidence minimum removed (API) | `api/acquisitions.ts` | 1 | acquisition-transfer-date.e2e.test.ts |
| M5b | the evidence minimum removed (CHECK) | `infrastructure/postgres/migrations/0067_acquisition_transfer_date_record.ts` | 1 | infrastructure/postgres/acquisition-transfer-date.test.ts |
| M6 | version not raised | `infrastructure/postgres/acquisition-transfer-date.ts` | 8 | acquisition-transfer-date.e2e.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M7 | the AuditRecord dropped | `infrastructure/postgres/acquisition-transfer-date.ts` | 5 | acquisition-transfer-date.e2e.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M8 | the guard admits a change of a set date | `infrastructure/postgres/migrations/0067_acquisition_transfer_date_record.ts` | 1 | infrastructure/postgres/acquisition-transfer-date.test.ts |
| M9 | the guard admits a CANCELLED row | `infrastructure/postgres/migrations/0067_acquisition_transfer_date_record.ts` | 1 | infrastructure/postgres/acquisition-transfer-date.test.ts |
| M10 | requirement 0 removed from the transition | `infrastructure/postgres/migrations/0067_acquisition_transfer_date_record.ts` | 1 | infrastructure/postgres/acquisition-transfer-date.test.ts |
| M11 | down without the restore of 0022's `acquisition_step` | `infrastructure/postgres/migrations/0067_acquisition_transfer_date_record.ts` | 1 | infrastructure/postgres/acquisition-transfer-date.test.ts |
| M12 | ownershipStart reads economicTransferDate | `domains/acquisition/acquisition.ts` | 8 | acquisition-transfer-date.e2e.test.ts, domains/acquisition/transfer-date.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M13 | the flag raised when the dates are equal | `domains/acquisition/transfer-date.ts` | 3 | acquisition-transfer-date.e2e.test.ts, domains/acquisition/transfer-date.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M14 | the flag dropped (Acquisition read) | `infrastructure/postgres/acquisition-rows.ts` | 4 | acquisition-transfer-date.e2e.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M15 | the level ignores the seller (always INFORMATIVE in the view) | `domains/taxation/ownership-start-changes.ts` | 3 | acquisition-transfer-date.e2e.test.ts, domains/taxation/ownership-start-changes.test.ts |
| M16 | the acknowledgement does not close the flag | `domains/taxation/ownership-start-changes.ts` | 2 | acquisition-transfer-date.e2e.test.ts, domains/taxation/ownership-start-changes.test.ts |
| M17 | the shape guard admits items of the new kind | `infrastructure/postgres/migrations/0067_acquisition_transfer_date_record.ts` | 1 | infrastructure/postgres/acquisition-transfer-date.test.ts |
| M18 | 0050's `d :=` lines not patched (ownershipStart only in the code) | `infrastructure/postgres/migrations/0067_acquisition_transfer_date_record.ts` | 2 | acquisition-transfer-date.e2e.test.ts, infrastructure/postgres/acquisition-transfer-date.test.ts |
| M19 | the allocation default effectiveDate from the recorded date | `infrastructure/postgres/land-building-allocation-repository.ts` | 1 | acquisition-transfer-date.e2e.test.ts |
| M20 | the `CANCELLED` filter dropped from `ownershipStartFactsOf` (review of #268) | `infrastructure/postgres/ownership-start-reads.ts` | 1 | acquisition-transfer-date.e2e.test.ts |
| M21 | the flag on a `CANCELLED` Acquisition (review of #268) | `domains/acquisition/transfer-date.ts` | 2 | acquisition-transfer-date.e2e.test.ts, domains/acquisition/transfer-date.test.ts |

11. **Release note (question 8):** an Acquisition confirmed before VC-X-34 without `economicTransferDate` (legacy data) can now be dated with `POST /acquisitions/{id}/economic-transfer-date` and its evidence; its anschaffungsnahe check and its AfA become computable, and tax years of its PropertyReference can turn from `final: false` to `true`. A new Acquisition can no longer be confirmed without the date, also not past the repository (migration 0067). `transferDate` stays the day the Ownerships begin (`ownershipStart`); where it lies before the recorded transfer, `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` names the gap: open, until acknowledged, when a seller of the purchase has an AfA component in DE, else informative. No figure of a year before the transfer moves.

**Deviations:**

1. **Question 5 differs from §58N's proposal** (the owner's decision wins): `OPEN` with an in-Realm seller having an AfA component, closed by an acknowledgement of the new kind; `INFORMATIVE` otherwise. The kind CHECK, the entity CHECK, `_kind_entity` and the shape guard of 0065 are widened by 0067.
2. **Where the `OPEN` lives:** an acknowledgement is per PropertyReference and tax year (§58E Part 2), the schedule (§59A) has none. So on §59A's component the code is informative by code (`INFORMATIVE_CODES`: the buyers' figures are right and stay `CALCULATED`), its `details.level` names the decided level, and the open state and its closing are the tax-year view's year flag in the years of the gap; the view's AfA carries the component flag as informative. On the Acquisition's read `level` is the decided level without an acknowledgement state.
3. **"A seller has an AfA component"** is read through the Ownerships (a `VALID` Ownership of the same PropertyReference carrying another, not cancelled Acquisition), not through the existence of a depreciation asset: the part of a §59A purchase component exists as soon as an asset of the PropertyReference is created, so the level does not change when the asset is entered later.
4. **The functions are patched in place:** 0067 reads each function's definition with `pg_get_functiondef`, replaces the one changed passage (checked to occur exactly once) and executes it; `down` replaces it back. The result is the same as restating the functions, and `down` returns them verbatim by construction (the test compares the definitions).
5. **The evidence CHECK** covers 1–10 entries, no `NULL`, no empty string; trimming and the 500 characters are the API's (a CHECK cannot look into each array element without a function).
6. **A date recorded past the repository without its AuditRecord** has no entry in the tax-year view's flag (there is no record a person could acknowledge); the Acquisition's read and the schedule still show it. The command always writes the record.
7. **The legacy helper writes no AuditRecords** for the row it inserts (as a migration finds the state, not the way to it); the tests of history count only the command's records.

---

# 58T. A Plausibility Warning on the Land/Building Allocation (VC-X-44, implemented: migration 0075)

**Status:** **implemented** (VC-X-44, migration 0075, PR #294; below, "As implemented (VC-X-44)"). **Amended 2026-12-23** (VC-X-123, § 6f EStG, decided 2026-12-23: questions 1–6 as proposed): the allocation regime by the contract date and two informative hints (below, "Amendment of 2026-12-23"). **Open questions 1–10 decided by the owner on 2026-11-06** (verbatim under "Open questions (decided)" at the end of this section; Entscheidung des Projektinhabers, 2026-11-06): 1–4 and 6–10 as proposed; **5 by the alternative**: an `ADVISOR_CONFIRMED` allocation that deviates is `INFORMATIVE` without a reason, with `details.closedBy: "ADVISOR_CONFIRMED"`, which also settles question 6's trade-off. **The implementation's question 1 decided by the owner on 2026-11-06** (verbatim under "As implemented (VC-X-44)"; Entscheidung des Projektinhabers, 2026-11-06): a supersede that repeats `ADVISOR_CONFIRMED` and changes only the reason is refused with `422 REVIEW_STATE_NOT_ALLOWED` (rule 3; implemented in the follow-up PR #296, no migration). The body below is amended accordingly (rules 3–5, the flags, the example, the tests, the mutations, the release note). Backlog VC-X-44 (report P1), created from the tax review of 2026-11-01, question 17 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). **Migration:** 0075 (verified at implementation: main 9e2d54b ends at 0074, and no remote branch carries a 0075). Productive AfA recording stays **disabled**; nothing here touches it. The warning never counts as a release: a reason the user records is the user's statement, not a confirmation by the tax advisor, and no unconfirmed tax assumption reads as released by it.

**What it amends:** §27.3 (the allocation's body, response and "In the database"; one new rule version read by the allocation's route), §59A "Reasons and flags" (two new component flags, one with a level by state), §58C's review table by §59A's carried levels (no new year flag), the export of §58S (the allocation's DTO gains fields, additively), and `domains/tax-rules/`'s registry (one new rule version, pinned). It does **not** amend P8-D3 (`docs/development/phase-8-plan.md`): the allocation stays the user's input and DE does not compute the BMF Arbeitshilfe.

**Unchanged guarantees:** every figure. The AfA basis, the anschaffungsnahe check (§58B), the rates, the months and every rule's pinned hash stay byte for byte as they are; the warning only marks a figure, it never computes or changes one. An allocation is still recorded as entered and never refused for being conspicuous; `land + building = total` exactly, the supersede chain, the frozen rows, the locks and the idempotency of §27.3 are unchanged. Realm isolation and §30.1's answers are unchanged. DE writes no cash, no split and no classification. `docs/product/ui-guide.md` is not touched by this spec.

**Why a section of its own, after §58S:** VC-X-44 is a backlog item of its own; its number is the next free letter (verified on main 22743ef and on every remote branch: §58S is the last §58 letter, and no branch carries a §58T).

### The decided fact (verbatim)

The tax review, question 17, as `docs/germany/beratungsfragen.md` §2 records the answer (Prüfbericht 2026-11-01, Frage 17; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01):

> „Die vertragliche Aufteilung ist zu übernehmen, sofern sie wirtschaftlich haltbar und nicht missbräuchlich ist (BFH IX R 12/14), sonst nach Verkehrswerten; die BMF-Arbeitshilfe dient der Plausibilisierung, ist aber kein Zwang; bei Auffälligkeit warnen und ggf. eine Begründung verlangen; Nebenkosten im selben Verhältnis; Quelle und Methodik speichern. **Folge für DE:** P8-D3 stimmt; die Warnung fehlt (VC-X-44).“

The same answer in the report's table (`docs/germany/pruefbericht-2026-11-01.md`, question 17) and in the checklist (`docs/germany/verification-checklist.md` A3, E2), both „mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01“. E2 names the inputs: „Gesamtkaufpreis, Erwerbsnebenkosten, Bodenwert-/Grundstücksdaten, Gebäudedaten und ggf. abweichende vertragliche/gutachterliche Werte samt Quelle“.

**What the tax review does not give:** a number. Neither the answer, nor the report, nor `docs/germany/*` names a deviation at which a split becomes „auffällig“, and none says which comparison counts. The threshold below is therefore a **provisional value** (open question 2, decided as proposed: the provisional default of `@1` until the advisor names a number), not a legal rule; the BFH decision is cited by the tax review and was not read in its primary text for this spec (**VERIFY** before implementation, as AGENTS.md §16 asks).

### As the code stands (main 22743ef; paths relative to `services/de-backend/src/`)

- **The input:** `api/land-building-allocations.ts:21-50` (the strict body: three amounts, `method`, `reviewState`, `effectiveDate`, `advisorPartyId`, `sourceReferences`, `notes`, `supersedes`; `ALLOCATION_SUM_MISMATCH` at `:46-48`); `domains/acquisition/allocation.ts:10-15` (the methods `PURCHASE_CONTRACT` | `BMF_TOOL` | `APPRAISAL` | `ADVISOR` | `OTHER` and the four review states), `:17-30` (`AllocationData`), `:61-65` (`checkAllocation`: only `ACQUISITION_CANCELLED` and `CURRENT_ALLOCATION_CHANGED`). **No comparison, no deviation, no warning anywhere.**
- **The response:** `api/land-building-allocations.ts:112-133` (`toDto`; `landShare` and `buildingShare` derived by `shareOf`, `domains/acquisition/allocation.ts:50-53`, four places half-even, display only). No `flags`.
- **The table:** `infrastructure/postgres/migrations/0023_land_building_allocation.ts:20-46` (columns and CHECKs), `:52-76` (`land_building_allocation_frozen`, which compares an **explicit column list** at `:58-64`: a new column is not frozen until the function lists it). The insert: `infrastructure/postgres/land-building-allocation-repository.ts:92-110`; the read: `:164-200`.
- **Who reads the allocation for a figure:** §59A's source `infrastructure/postgres/depreciation-schedule-source.ts:133-150` (`id`, `method`, `review_state`, `total`, `building`; **not `land_amount`**); the basis `domains/acquisition/building-cost.ts:194-205` (`NO_ALLOCATION`, `ALLOCATION_NOT_CONFIRMED`, `NO_BUILDING`), called from `domains/depreciation/purchase-work.ts:150-157`; the check's context `infrastructure/postgres/tax-property-context.ts:240-245`; §27.4's `infrastructure/postgres/owner-allocation-source.ts:45`; a recorded version's inputs `domains/depreciation/version-inputs.ts:170-185` (`allocationId`, review state, total, building).
- **Component flags and levels:** `domains/depreciation/purchase-work.ts:294-303` (§58N's `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` with `details.level`, `ACQUISITION_COST_UNPAID`); `domains/depreciation/schedule-review.ts:11-23` (`INFORMATIVE_CODES`; every other code is open), `:30-35` (`LEVEL_BY_DETAILS`, the level by state of §59F); the tax-year view carries the level as raised (`infrastructure/postgres/tax-year-depreciation.ts:48-62`, `levelOf` and `carried`; Taxation never re-decides it) and counts an open AfA item against `final` (`domains/taxation/tax-year-review.ts`, `reviewOf`).
- **The export:** `application/exports.ts:188` lists the allocations, `api/exports.ts:7` renders them with the same `toDto`.
- **The rules:** `domains/depreciation/rules/versions.ts` (Depreciation's versions), `domains/tax-rules/index.ts` (`TAX_RULES`), pinned in `infrastructure/hashing/frozen-rules.test.ts:17` (`PINNED`).

### The rule (as decided)

1. **The comparison is an input, never computed (P8-D3 stands; open question 1).** An allocation may carry one **comparison**: the values of the land and of the building by another method, with that method and its source („Quelle und Methodik speichern“). DE does not compute the Arbeitshilfe, a Bodenrichtwert or an appraisal; the user enters what the tool, the appraisal or the advisor gave. New optional body field of `POST …/land-building-allocation`:
   - `comparison` (object or `null`, strict): `method`: `BMF_TOOL` | `APPRAISAL` | `MARKET_VALUE` | `OTHER`; `landValue` and `buildingValue` (Money as §31, EUR, each **≥ 0**, `landValue + buildingValue` **> 0**, else `400 NOT_POSITIVE` at `comparison.landValue`; another currency than the allocation's `400 CURRENCY_MISMATCH`); `sourceReferences` (1–10 strings of 1–500, trimmed as §26.1, **at least one**, `400 REQUIRED`).
   - The comparison's values need not sum to `totalAllocableAmount`: the Arbeitshilfe and an appraisal give values, not the price. Only their **ratio** is compared.
2. **The deviation.** With `aL = landAmount / totalAllocableAmount` (the allocation's land share) and `cL = landValue / (landValue + buildingValue)` (the comparison's), the deviation is `cL − aL`. It is **conspicuous** when `|cL − aL| ≥ t`, with the threshold `t` from the rule version (rule 5). Decided **exactly**, in cents, without rounding: conspicuous iff `|landValue · total − landAmount · (landValue + buildingValue)| ≥ t · total · (landValue + buildingValue)`. The shares shown are rounded half-even to four places (as `shareOf`); the decision never reads the rounded figures.
   - **`t` = 0.10** (ten percentage points of the land share; question 2, decided as proposed), the **provisional default of `@1`** until the tax advisor names a number (before the first enablement of stage 1 worked into `@1`, after it `@2`; rule 5). **Confirmed 2026-12-18** (below, "The threshold after the tax research of 2026-12-18"): the warning stays at ten points inclusive. **Not from the tax review and not a legal threshold**: a starting point for the owner's decision, chosen to be explainable in one sentence („Grundstücksanteil laut Vertrag 10 %, laut Arbeitshilfe 30 %“).
   - **Both directions** (open question 3): `details.direction` `LAND_SHARE_LOWER` (`aL < cL`: the building part, and with it the AfA, is higher than the comparison's) or `LAND_SHARE_HIGHER`.
   - **Not checked** when `buildingAmount = 0` (no AfA; §59A's `NO_BUILDING` already says so). `landAmount = 0` (an Erbbaurecht, §27.3) is checked like any other split: a comparison with a land value then shows the deviation, and the reason explains it.
3. **The reason** („ggf. eine Begründung verlangen“; open questions 4 and 6). New optional body field `deviationReason` (1–2000, trimmed; only with a `comparison`, else `400 NOT_SUPPORTED` at `deviationReason`). It is never required for the `201`: a conspicuous allocation **without** a reason is recorded, and the warning is open (rule 4). Adding a reason later is a new allocation that supersedes the current one with the same amounts (§27.3 "A correction"), so the history shows when the reason came. **The replacement repeats every field** (amounts, `method`, `reviewState`, `effectiveDate`, `advisorPartyId`, `sourceReferences`, `notes`, `comparison`): nothing is carried over from the superseded row, and an omitted `reviewState` takes §27.3's default `UNREVIEWED` (`api/land-building-allocations.ts:80`), so the basis then answers `ALLOCATION_NOT_CONFIRMED` and the component is `NOT_CALCULABLE` until the split is confirmed again.
   - **An `ADVISOR_CONFIRMED` allocation (question 5, decided; enforced as decided on 2026-11-06):** there is no reason to add one; the review state closes the warning (rule 4). If someone does, the new row **falls back to `CONFIRMED` unless the advisor confirms it anew**. A replacement stores the `reviewState` and `advisorPartyId` it sends and verifies neither (§27.3); nothing is carried over, and DE **never downgrades** a sent review state on its own. Sending `CONFIRMED` without `advisorPartyId` is the fallback (the warning then closed by the reason, `closedBy: "DEVIATION_REASON"`); omitting `reviewState` stores `UNREVIEWED` (E2′). **Sending `ADVISOR_CONFIRMED` again is refused when the new row differs from the superseded `ADVISOR_CONFIRMED` row only in the reason** (Entscheidung des Projektinhabers, 2026-11-06: „Der Server lehnt mit `422` ab, wenn die neue Zeile `ADVISOR_CONFIRMED` behauptet und sich von der überholten `ADVISOR_CONFIRMED`-Zeile nur um die Begründung unterscheidet (gleiche Beträge, Methode, Vergleich, `effectiveDate`).“): DE cannot check that the advisor saw the new text (there is no advisor login), and storing it would put an advisor's confirmation in the history for a text the advisor never saw.
     - **"Only in the reason"** means: the amounts (`totalAllocableAmount`, `landAmount`, `buildingAmount`, with the currency), `method`, the `comparison` (its `method`, both values and its `sourceReferences` in order, as the idempotency fingerprint normalises it; both `null` count as equal) and the resolved `effectiveDate` (an omitted one is the Acquisition's transfer date, as stored) all equal the superseded row's, and the body carries a `deviationReason` the superseded row does not carry (it has none, or another text). **Not compared:** `advisorPartyId`, the allocation's `sourceReferences` and `notes`. The decision does not name them, and changing them does not re-confirm the split: comparing them would let a changed note or another advisor id carry the reason past the refusal.
     - **A genuine re-confirmation** („Ändern sich Beträge oder Vergleich, ist es eine echte Neubestätigung“): with changed amounts or a changed comparison (and equally a changed `method` or `effectiveDate`, which the decision lists among what must be the same), `ADVISOR_CONFIRMED` is stored as sent (`closedBy: "ADVISOR_CONFIRMED"`). **Not refused either:** a `CONFIRMED`, `UNREVIEWED` or `NEEDS_REVIEW` row superseded with `ADVISOR_CONFIRMED` and a reason (the advisor confirms the user's split and its reason); a replacement that leaves the reason out; one that repeats the superseded row's reason unchanged (it differs in nothing, so not "only in the reason").
     - **Error:** `422 REVIEW_STATE_NOT_ALLOWED`, `details: { field: "reviewState", reviewState: "ADVISOR_CONFIRMED", supersededAllocationId, hint }`, the hint „An advisor-confirmed allocation needs no reason: send reviewState CONFIRMED, or leave deviationReason out.“ Order: after the `400`s, the `404`s (Acquisition, advisor Party) and `409 CURRENT_ALLOCATION_CHANGED` (a stale `supersedes` is answered first). Nothing is written: no row, no AuditRecord, the `Idempotency-Key` not claimed (a retry with the same key is refused again, never replayed; the same key then takes the corrected body). In the central error table (`api/error-answers/acquisition.ts`).
     - **Where it is decided:** `checkAdvisorReasonOnly` (`domains/acquisition/allocation.ts`, pure), called by the repository inside the allocation's transaction after the serialising write of the Acquisition row (§27.2) and the read of the current allocation, so no concurrent supersede slips between the read of the superseded row and the insert.
4. **The flags** (`{ code, level, details }`, derived on read, never stored):
   - **`ALLOCATION_DEVIATES_FROM_COMPARISON`** when rule 2 finds the split conspicuous: `details: { allocationId, comparisonMethod, allocationLandShare, comparisonLandShare, deviation, threshold, direction, reasonGiven, reviewState, closedBy, rule: { ruleCode, version } }` (shares and deviation as §87 decimal strings, four places, `deviation` signed `cL − aL`). **Level by state (questions 4 and 5, decided):** `closedBy` says what closed the warning: `"ADVISOR_CONFIRMED"` when the allocation's `reviewState` is one of the version's `closingReviewStates` (`ADVISOR_CONFIRMED`; with or without a reason: the advisor saw the warning when confirming, since the `201` shows it at once), else `"DEVIATION_REASON"` when the allocation carries a `deviationReason`, else `null`. `OPEN` while `closedBy` is `null` (`CONFIRMED`, `UNREVIEWED` and `NEEDS_REVIEW` without a reason), `INFORMATIVE` otherwise. The reason's text is not repeated in the flag; it is on the allocation.
   - **`ALLOCATION_PLAUSIBILITY_NOT_CHECKED`** (`INFORMATIVE`, open question 7) when the allocation's `method` is `PURCHASE_CONTRACT` or `OTHER` and it carries no comparison: `details: { allocationId, method }`. A `BMF_TOOL`, `APPRAISAL` or `ADVISOR` allocation without a comparison carries nothing: its method already is the comparison the tax review names.
   - No flag when a comparison exists and the split is within `t`.
5. **The rule version** (question 9, decided as proposed): a new **`DE_LAND_BUILDING_PLAUSIBILITY@1`** in `domains/depreciation/rules/` (beside `DE_AFA_BUILDING_LINEAR`), composed into `TAX_RULES`, `effectiveFrom` 2006-01-01, `effectiveTo` `null`, `legalBasis` „keine Schwelle im Gesetz; Plausibilisierung nach Prüfbericht 2026-11-01, Frage 17 (BFH IX R 12/14, VERIFY)“, `source` naming this section, the tax review and the owner's decision of 2026-11-06, `parameters: { landShareDeviation: "0.10", landShareDeviationVerified: false, directions: ["LAND_SHARE_LOWER", "LAND_SHARE_HIGHER"], notCheckedMethods: ["PURCHASE_CONTRACT", "OTHER"], closingReviewStates: ["ADVISOR_CONFIRMED"] }` (`landShareDeviationVerified: false` states in the hashed parameters that the threshold is provisional, question 2; `closingReviewStates` is question 5). **The threshold's way to a number (question 2, the owner's precision):** the tax advisor is asked (`docs/germany/beratungsfragen.md` §2, „Nachfrage (offen, VC-X-44)“); an answer that arrives **before the first enablement of stage 1** is worked into `@1` in place, as §60 open question 11 allows for the AfA rules (the pin updated explicitly, in the same commit); an answer **after** it becomes `@2`. Selected by the allocation's `effectiveDate`; without a version on that date, no flag of either code (and a test says so). Its hash is **added** to `PINNED`, a pin of its own (no existing pin changes). It decides no figure, so it is **not** listed in §59A's `ruleVersions` and not in a recorded version's inputs; the flag names it in `details.rule`. `DE_AFA_BUILDING_LINEAR@1`/`@2` and `DE_ANSCHAFFUNGSNAHE@1` are not touched.

### Where the warning appears

- **The allocation's response** (§27.3, `POST` and both lists of `GET …/land-building-allocations`): new fields `comparison` (`{ method, landValue, buildingValue, sourceReferences, landShare }` or `null`; `landShare` derived as `shareOf`; **since VC-X-99 (§58Y Part A)** also the derived display fields `deviation`, `relativeDeviation` and `direction`), `deviationReason` (or `null`) and **`flags`** (rule 4, additive). Each allocation in the history is judged by its own data and the rule version on its own `effectiveDate`, so a superseded allocation still shows what it showed. The `201` of a conspicuous allocation carries the flag at once: that is the warning at the moment of entry.
- **§59A's purchase component:** the current allocation's flags on the component's `flags`, as raised (only the current allocation feeds the component). `ALLOCATION_DEVIATES_FROM_COMPARISON` takes `LEVEL_BY_DETAILS` (open unless `details.closedBy` is `ADVISOR_CONFIRMED` or `DEVIATION_REASON`), `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` joins `INFORMATIVE_CODES`. An open component flag makes every year of the component `PROVISIONAL` (§59A "As implemented (VC-8-02)" 10): the split moves the basis of every year, not only the first. With an unconfirmed allocation the component is `NOT_CALCULABLE` (`ALLOCATION_NOT_CONFIRMED`) anyway; the flag is still shown, so the user sees it before confirming. The source read (`depreciation-schedule-source.ts:133-150`) gains `land_amount` and the comparison columns.
- **The tax-year view (§58C):** through the AfA items, with the level carried (`carried`, `levelOf`): no new year flag and no re-decision in Taxation. While the flag is `OPEN`, the year's `review.open` counts it and `final` is `false`; once a reason is recorded, or the split is `ADVISOR_CONFIRMED` (question 5), it is counted under `review.info` and holds nothing. At the owner level it appears on each owner's AfA item of that component.
- **Not on the anschaffungsnahe check** (§58B; open question 8): the check reads the same allocation, but the year's AfA already holds the year; the check's response is unchanged.
- **The export (§58S):** the allocation's DTO, so `comparison`, `deviationReason` and `flags` appear in `export.json` additively. The CSV is unchanged.

### Level and finality

- **Never blocking the input or the figure:** the allocation is recorded (`201`), the basis and every AfA amount are computed as today (the contractual split is taken, P8-D3); the backlog's „informative, not blocking“ is read as this. **Blocking `final` while no reason is recorded** (proposal, open question 4): the tax review asks for a reason („ggf. eine Begründung verlangen“), and a year final over a conspicuous split without one would claim that nothing needs a person.
- **No release:** neither the reason nor `ADVISOR_CONFIRMED` makes anything released; `ADVISOR_CONFIRMED` closes the warning (question 5), it releases nothing. Productive recording stays disabled (§60 "Turning it on", `docs/development/freigabe-afa-erfassung.md`); a reason is not a written confirmation by the tax advisor; `reviewState` is not changed by any of this.
- **A recorded version** (§60) stores flags with their levels (`domains/depreciation/version-record.ts`). A supersede to add a reason is a new `allocationId`, which moves the version's input fingerprint, so a year recorded before shows `DEPRECIATION_CHANGED_SINCE_RECORDED` (correct: the allocation changed). No productive version exists while recording is disabled.

### Acknowledgement, guards and the migration

- **No acknowledgement** (§58E Part 2 stays as it is; open question 6): the reason on the allocation is the answer the tax review asks for, recorded with the split it explains, frozen with it and visible in its history. No new acknowledgement kind, so `tax_year_acknowledgement`'s CHECKs (0071/0072) are not widened.
- **Migration (the next free number):** on `land_building_allocation`, nullable columns `comparison_method text`, `comparison_land_value numeric`, `comparison_building_value numeric`, `comparison_source_references text[]`, `deviation_reason text`, and the CHECKs:
  1. `land_building_allocation_comparison_complete`: the four comparison columns all `NULL` or all set;
  2. `comparison_method IN ('BMF_TOOL', 'APPRAISAL', 'MARKET_VALUE', 'OTHER')`;
  3. both values `scale ≤ 2`, `≥ 0`, `< 1e18`, and their sum `> 0`;
  4. `cardinality(comparison_source_references) BETWEEN 1 AND 10`;
  5. `deviation_reason` `length BETWEEN 1 AND 2000`, and only with a comparison (`deviation_reason IS NULL OR comparison_method IS NOT NULL`).
  The currency is the row's `currency` (one per allocation). `land_building_allocation_frozen` is replaced (`CREATE OR REPLACE`) with the five columns added to both tuples of `:58-64`, so they never change after the insert; `down` restores 0023's function **verbatim** and drops the columns and CHECKs (refused while a row carries a comparison, so no data is dropped silently). **No backfill:** every existing row has no comparison, so no `ALLOCATION_DEVIATES_FROM_COMPARISON` arises from the migration and **no year turns not final** by it; `PURCHASE_CONTRACT` and `OTHER` rows show the informative hint.
- **The idempotency fingerprint** (`allocationFingerprint`, `domains/acquisition/allocation.ts:68-83`) gains `comparison` (normalised) and `deviationReason`, appended only when present, so a body without them keeps today's fingerprint and a key stored before the change still replays (tested).

### Example (synthetic)

PropertyReference P, Acquisition E (`CONFIRMED`, `economicTransferDate` 2026-07-01, buyer A `"1/1"`), price 400,000.00, counted acquisition costs 30,000.00 (classified, §59D), building completed 1995 (2 %, `DE_AFA_BUILDING_LINEAR@2`). Allocation E1: `PURCHASE_CONTRACT`, `CONFIRMED`, total 400,000.00, land 40,000.00, building 360,000.00 (`aL` = 0.1000).

- **E1 with a comparison** `{ method: "BMF_TOOL", landValue: 120000.00, buildingValue: 280000.00, sourceReferences: ["BMF-Arbeitshilfe, Ausdruck 2026-08-03 (synthetisch)"] }`: `cL` = 0.3000, deviation +0.2000 ≥ 0.10. Exactly: |120,000.00 · 400,000.00 − 40,000.00 · 400,000.00| = 32,000,000,000.00 (in EUR²) ≥ 0.10 · 400,000.00 · 400,000.00 = 16,000,000,000.00 → conspicuous. `201` with `flags: [{ code: "ALLOCATION_DEVIATES_FROM_COMPARISON", level: "OPEN", details: { allocationId: "E1", comparisonMethod: "BMF_TOOL", allocationLandShare: "0.1000", comparisonLandShare: "0.3000", deviation: "0.2000", threshold: "0.10", direction: "LAND_SHARE_LOWER", reasonGiven: false, reviewState: "CONFIRMED", closedBy: null, rule: { ruleCode: "DE_LAND_BUILDING_PLAUSIBILITY", version: 1 } } }]`.
- **The figures are unchanged:** basis (400,000.00 + 30,000.00) · 360,000.00 / 400,000.00 = **387,000.00**; AfA 7,740.00 a year, 2026 6/12 = **3,870.00**, 2027 7,740.00. §59A: the component's years `PROVISIONAL` (the open flag); the tax-year view 2026 of P: the AfA 3,870.00, `review.open` `[{ code: "ALLOCATION_DEVIATES_FROM_COMPARISON", count: 1 }]`, `final: false`. (For the reader only, never shown by DE: by the comparison's ratio the basis would be 430,000.00 · 0.70 = 301,000.00 and the AfA 6,020.00 a year, 1,720.00 less.)
- **The reason added:** E2 supersedes E1 with every field repeated (rule 3): the same amounts, `method: "PURCHASE_CONTRACT"`, **`reviewState: "CONFIRMED"`**, the same `effectiveDate` (2026-07-01) and comparison, and `deviationReason: "Bodenwert wegen Altlasten im Vertrag gemindert, Gutachten folgt (synthetisch)"` → the flag on E2 `INFORMATIVE`, `reasonGiven: true`, `closedBy: "DEVIATION_REASON"`; E1's history entry still shows `OPEN`. The component's years `CALCULATED` (nothing else open), the view 2026 `review.info` counts the code, `final` as every other flag decides. AfA 3,870.00 / 7,740.00, unchanged. **The same replacement without `reviewState`** (E2′): stored `UNREVIEWED` (§27.3's default), the flag on it `INFORMATIVE`, but the component `NOT_CALCULABLE` (`ALLOCATION_NOT_CONFIRMED`) and the year's AfA a gap until the split is confirmed again.
- **Advisor-confirmed (question 5):** E1 entered as `ADVISOR_CONFIRMED` (with `advisorPartyId`), no reason → the flag `INFORMATIVE`, `reasonGiven: false`, `closedBy: "ADVISOR_CONFIRMED"`; the component's years `CALCULATED`. A replacement adding the reason with `reviewState: "CONFIRMED"` and no advisor (the fallback) → stored `CONFIRMED`, `closedBy: "DEVIATION_REASON"`; one sending `ADVISOR_CONFIRMED` again with the same amounts and comparison → `422 REVIEW_STATE_NOT_ALLOWED` at `reviewState`, nothing written (rule 3, decided 2026-11-06); one sending `ADVISOR_CONFIRMED` with changed amounts or a changed comparison (a re-confirmation) → stored as sent, `closedBy: "ADVISOR_CONFIRMED"`. AfA 3,870.00 / 7,740.00 in every case.
- **Within the threshold:** a comparison 60,000.00 / 340,000.00 (`cL` = 0.1500, deviation +0.0500 < 0.10): no flag. **At the edge:** 80,000.00 / 320,000.00 (`cL` = 0.2000, deviation exactly 0.1000): |80,000.00 · 400,000.00 − 40,000.00 · 400,000.00| = 16,000,000,000.00 = 0.10 · 400,000.00 · 400,000.00 → conspicuous (`≥`). **Higher land share:** land 200,000.00 / building 200,000.00 against 120,000.00 / 280,000.00 (deviation −0.2000): conspicuous, `LAND_SHARE_HIGHER`.
- **A comparison that does not sum to the total:** 150,000.00 / 350,000.00 (sum 500,000.00, `cL` = 0.3000, deviation +0.2000): conspicuous as in the first case; |150,000.00 · 400,000.00 − 40,000.00 · 500,000.00| = 40,000,000,000.00 ≥ 0.10 · 400,000.00 · 500,000.00 = 20,000,000,000.00.
- **Without a comparison:** E1 as entered first → `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` (`INFORMATIVE`, `{ allocationId: "E1", method: "PURCHASE_CONTRACT" }`); the same split as `BMF_TOOL` → no flag.

### Tests the implementation needs

- **Domain (pure):** rule 2 exactly, with cents: the example's five cases (0.20, 0.05, the edge 0.10 conspicuous, −0.20 `LAND_SHARE_HIGHER`, the comparison summing to 500,000.00); one cent below the edge not conspicuous and one cent above conspicuous (on both values); `buildingAmount = 0` never checked; `landAmount = 0` with a land value checked; a comparison of 0.00 / x and x / 0.00; shares that round to the same four places but decide differently (the decision never reads the rounded share); the level by `closedBy` for each review state with and without a reason (question 5: `ADVISOR_CONFIRMED` `INFORMATIVE` without a reason, `CONFIRMED` `OPEN`); the details asserted in full for every case (`allocationLandShare`, `comparisonLandShare`, `deviation`, `direction`), not only whether a flag arises; `NOT_CHECKED` for each of the five methods with and without a comparison; no version on the `effectiveDate` → no flag; a seeded property test: for random amounts the decision equals the exact rational comparison, and the basis and every AfA figure are byte-identical with and without a comparison (unchanged money sums).
- **Rule version:** `DE_LAND_BUILDING_PLAUSIBILITY@1` pinned (a new entry of `PINNED`), with a counter-check on a copy: the threshold, a direction and a method each move the hash, `effectiveTo` does not; every existing pin unchanged.
- **API:** `422 REVIEW_STATE_NOT_ALLOWED` with `details.field: "reviewState"` and the hint (rule 3, decided 2026-11-06), also end to end; every new `400` (`comparison` unknown key, method, negative value, sum 0, currency, empty `sourceReferences`, `deviationReason` without comparison, length 2001); the DTO with `comparison`, `deviationReason`, `flags` for `POST` and both lists; the `201` of a conspicuous allocation; the idempotent replay with a comparison; a key stored before the change replayed unchanged; no route added (`docs/development/api-inventory.md` unchanged, `yarn api:inventory:check`).
- **Repository (PostgreSQL):** the round trip of every new column; the history (E1 `OPEN`, E2 `INFORMATIVE`) in one snapshot; **a replacement with the reason but without `reviewState`** (E2′): stored `UNREVIEWED`, the flag `INFORMATIVE` on it, and §59A's component `NOT_CALCULABLE` with `ALLOCATION_NOT_CONFIRMED` (the year's AfA a gap), never `CALCULATED`; AuditRecords: `CREATED` on E2 carries `comparison` and `deviationReason`, `SUPERSEDED` on E1; question 5 (an `ADVISOR_CONFIRMED` E1 `INFORMATIVE`; the replacement adding the reason with `CONFIRMED` stored `CONFIRMED`); **rule 3 as decided on 2026-11-06:** the reason-only supersede with `ADVISOR_CONFIRMED` over an `ADVISOR_CONFIRMED` row `REVIEW_STATE_NOT_ALLOWED`, with no row, no AuditRecord, no idempotency key and the history unchanged; the counter-checks: changed amounts and a changed comparison with `ADVISOR_CONFIRMED` stored as `ADVISOR_CONFIRMED`, the same body with `CONFIRMED` stored, a `CONFIRMED` row superseded with `ADVISOR_CONFIRMED` and a reason not refused; `advisorPartyId`, `sourceReferences` and `notes` changed still refused; Realm isolation of the refusal; Realm isolation (Realm B's allocation not read, its Acquisition `404`).
- **Past the repository (the migration), each with a counter-check (the guard neutralised, the test red) and a mutation:** each CHECK 1–5 (an incomplete comparison, an unknown method, a negative value, a zero sum, eleven sources, an empty reason, a reason without comparison); the frozen trigger refusing a change of each new column (five raw updates); `down` restoring 0023's function verbatim (compared as text) and refusing while a row carries a comparison.
- **§59A and the tax-year view:** the example's 2026 and 2027 at both levels (`PROVISIONAL` → `CALCULATED` once the reason is recorded; `final` `false` → as the other flags decide); the flag carried with its level, never re-decided in Taxation; an unconfirmed allocation (`ALLOCATION_NOT_CONFIRMED` and the flag); a recorded version's year after the supersede (`DEPRECIATION_CHANGED_SINCE_RECORDED`); the check (§58B) unchanged.
- **End to end:** a new `land-building-plausibility.e2e.test.ts` (synthetic values): the example over HTTP (E1, the view, E2, the view), the export file showing the fields, Realm B `404`, no cash mutated (every row and `version` of `ledger_transaction`, `transaction_split`, `acquisition`, `acquisition_cost`, `ownership` unchanged).

### Mutations (each applied alone, restored byte for byte)

| Mutation | Must turn red |
|---|---|
| `≥` replaced by `>` in rule 2 | the edge case (0.10 conspicuous) |
| the absolute value dropped (only `cL − aL ≥ t`) | `LAND_SHARE_HIGHER` (−0.20) |
| the rounded shares compared instead of the exact products | the rounding case, the seeded property test |
| `aL` from `buildingAmount` instead of `landAmount` | the case within the threshold (60,000.00 / 340,000.00, no flag expected) and E1's `direction` and `allocationLandShare` (the 50/50 case stays green: `aL` is 0.5000 either way) |
| `cL` over `totalAllocableAmount` instead of `landValue + buildingValue` | the comparison summing to 500,000.00 through `details.comparisonLandShare` (0.3000, not 0.3750; it stays conspicuous) |
| the threshold read as a constant instead of from the rule version | the "no version on the date" test, the counter-check copy with another threshold |
| `reasonGiven` ignored (`closedBy` never `DEVIATION_REASON`) | E2 `INFORMATIVE`, the view's `final` after the reason |
| `closingReviewStates` ignored (`ADVISOR_CONFIRMED` never closes; question 5) | the `ADVISOR_CONFIRMED` case (`INFORMATIVE`, `CALCULATED`) |
| `reasonGiven` inverted | E1 `OPEN`, the view 2026 `final: false` |
| `ALLOCATION_DEVIATES_FROM_COMPARISON` added to `INFORMATIVE_CODES` | E1's component `PROVISIONAL`, the view's `review.open` |
| `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` left out of `INFORMATIVE_CODES` (open) | the year of a contract split without comparison (`final: true` expected) |
| `NOT_CHECKED` raised for `BMF_TOOL` | the `BMF_TOOL` case (no flag) |
| `buildingAmount = 0` checked | the `NO_BUILDING` case (no flag) |
| the replacement inheriting `reviewState` from the superseded row | E2′ (`UNREVIEWED`, `ALLOCATION_NOT_CONFIRMED`) |
| the flag read from a superseded allocation in §59A | the component after E2 (only the current one) |
| the basis computed from the comparison's ratio | the unchanged money sums (387,000.00, 3,870.00) |
| CHECK 1 dropped | the raw incomplete comparison |
| CHECK 5's second clause dropped | the raw reason without comparison |
| one new column left out of the frozen trigger | the raw update of that column |
| `down` not restoring 0023's function verbatim | the down test (text comparison) |
| the fingerprint without `deviationReason` | the same key with another reason (`409`, not a replay) |
| the Realm filter dropped from the source read | the Realm isolation test |
| rule 3's refusal removed (decided 2026-11-06) | the narrow case (`422`, nothing written), the history after it |
| rule 3 comparing only the amounts, not the comparison | the changed comparison stored as `ADVISOR_CONFIRMED` |
| rule 3 without the condition that the superseded row is `ADVISOR_CONFIRMED` | the `CONFIRMED` row superseded with `ADVISOR_CONFIRMED` and a reason |

### Release note

*A land/building allocation can now carry a comparison (the values of land and building from the BMF Arbeitshilfe, an appraisal or market values, with their source) and a reason. When the allocation's land share differs from the comparison's by ten percentage points or more, in either direction, DE shows `ALLOCATION_DEVIATES_FROM_COMPARISON`: on the allocation, on the AfA schedule's purchase component and in the tax-year view. The ten percentage points are a provisional value, not a legal threshold; the tax advisor has been asked for one. The warning is open, and the year not final, until a reason is recorded by superseding the allocation with every field repeated (an omitted `reviewState` is `UNREVIEWED` again); then it is informative. An allocation confirmed by the advisor (`ADVISOR_CONFIRMED`) needs no reason: the advisor saw the warning when confirming, and it is informative (`closedBy: "ADVISOR_CONFIRMED"`). A replacement that only adds a reason to such an allocation and repeats `ADVISOR_CONFIRMED` is refused (`422 REVIEW_STATE_NOT_ALLOWED` at `reviewState`): send `CONFIRMED` or leave the reason out. A replacement with changed amounts or a changed comparison is a new confirmation and is stored with `ADVISOR_CONFIRMED` as sent. A contract split without any comparison shows the informative `ALLOCATION_PLAUSIBILITY_NOT_CHECKED`. No figure changes and no input is refused for being conspicuous: DE still takes the allocation as entered and does not compute the Arbeitshilfe. Existing allocations carry no comparison, so no year becomes not final by the update. In the tax-year view, each flag of an AfA item now carries its `level` (`OPEN` or `INFORMATIVE`), as the schedule raised it (follow-up of 2026-11-07); no figure, no `final` and no review count changes. Since the follow-up of 2026-11-09, every other item flag of the view carries its `level` in the same shape `{ code, level, details }` (the items of Einnahmen and Werbungskosten, `capitalized`, `notInView`, `unclassified` and `notAttributed`), judged per flag as the review counts it; again no figure, no `final` and no review count changes. The rule `DE_LAND_BUILDING_PLAUSIBILITY@1` appears in `GET /tax-rules`. Productive AfA recording stays disabled.*

### Open questions (decided)

1. **What the comparison is.** **Proposal:** land and building **values** from another method (`BMF_TOOL`, `APPRAISAL`, `MARKET_VALUE`, `OTHER`) with sources, entered by the user; only their ratio is compared. **Alternatives:** (a) only a land share in percent (simpler, but loses the values the tax review wants stored: „Quelle und Methodik speichern“); (b) a land value alone (Bodenrichtwert × area) against the allocation's total, with the building as the rest; (c) DE computes the Arbeitshilfe (contradicts P8-D3 and needs land and building data DE does not hold, E2; not proposed). **Decided (as proposed; Frage 1):** values of land and building by another method, with source; only their ratio is compared.
2. **The threshold.** **Recommended path:** ask the tax advisor for a number (a new question in `beratungsfragen.md` §2): a threshold that decides `final` should not be frozen without a professional source. **Until the answer:** 10 percentage points of the land share, `≥`, as the **provisional default of `DE_LAND_BUILDING_PLAUSIBILITY@1`**, explicitly **not** a legal threshold (the tax review names none); the advisor's number becomes a new version (`@2`, its `effectiveFrom` deciding which allocations it judges, §58), never an in-place change once pinned. **Alternatives for the default:** 5 or 15 percentage points; a relative deviation (e.g. the land part 25 % below the comparison's, which weighs small land shares more); two tiers (informative from 5, open from 10). **Decided (as proposed; Frage 2):** the tax advisor is asked (`beratungsfragen.md` §2, new item); until then 10 percentage points as the provisional value of `@1`, explicitly not a legal threshold. The owner's precision: an answer before the enablement of stage 1 is worked into `@1`, as §60 question 11 allows for the AfA rules; after it, it becomes `@2`.
3. **The direction.** **Proposal:** both (a split may be „auffällig“ either way; `details.direction` tells which). **Alternative:** only `LAND_SHARE_LOWER`, the direction that raises the AfA and is the one the Finanzamt questions. **Decided (as proposed; Frage 3):** both directions, `details.direction` says which.
4. **The level.** **Proposal:** `OPEN` without a reason (the year not final), `INFORMATIVE` with one; never refusing the input or changing a figure. **Alternatives:** (a) always `INFORMATIVE`, as the backlog's „informative, not blocking“ reads literally (then nothing „verlangt“ the reason); (b) `OPEN` until an acknowledgement of §58E Part 2 (question 6); (c) `OPEN` until the allocation is `ADVISOR_CONFIRMED` (question 5). **Decided (as proposed; Frage 4):** `OPEN` without a reason, `INFORMATIVE` with one; never a refused input, never a changed figure.
5. **Does `ADVISOR_CONFIRMED` close it?** **Proposal:** no; the review state confirms the amounts, the reason documents the deviation, and the tax review asks for the reason. **Alternative:** an `ADVISOR_CONFIRMED` allocation is `INFORMATIVE` without a reason (the advisor has seen it); this also avoids question 6's trade-off for advisor-confirmed splits. **Decided (alternative; Frage 5):** an `ADVISOR_CONFIRMED` allocation is `INFORMATIVE` without a reason, with `details.closedBy: "ADVISOR_CONFIRMED"`; the advisor saw the warning when confirming, since the `201` shows it at once. `CONFIRMED` without a reason stays `OPEN`; with one it is `INFORMATIVE`, `closedBy: "DEVIATION_REASON"` (rule 4).
6. **Where the reason lives.** **Proposal:** on the allocation (`deviationReason`), added by a supersede with the same amounts; frozen with the split, in its history, no new acknowledgement kind. **Alternatives:** (a) a §58E acknowledgement with a new kind (no new allocation, so a recorded version's fingerprint does not move; but per year and PropertyReference while the split is per Acquisition, and 0071/0072's CHECKs widen); (b) a separate command setting the reason on the current allocation (the first in-place change of a frozen row; not proposed). **Trade-off of the proposal** (review on #293): on an `ADVISOR_CONFIRMED` allocation the replacement must assert `reviewState: "ADVISOR_CONFIRMED"` and `advisorPartyId` again on a **new** row, which the advisor never saw with the reason; the history then shows an advisor's confirmation of a text that did not exist when it was given. Alternative (a) avoids this (the allocation stays as confirmed). If the proposal stands, the release note and the UI text should say that the advisor's confirmation is repeated by the user, or question 5 should let the reason on such a row drop the review state to `CONFIRMED`. **Decided (as proposed; Frage 6):** the reason on the allocation, by a supersede with the same amounts, every field repeated, no new acknowledgement kind. With question 5 this concerns `CONFIRMED` rows only; a replacement adding a reason to an `ADVISOR_CONFIRMED` row falls back to `CONFIRMED` unless the advisor confirms it anew (rule 3: stored as sent).
7. **The hint without a comparison.** **Proposal:** `ALLOCATION_PLAUSIBILITY_NOT_CHECKED`, informative, for `PURCHASE_CONTRACT` and `OTHER` only. **Alternatives:** no hint at all; a hint for every method; `OPEN` (every legacy contract split's year not final; not proposed). **Decided (as proposed; Frage 7):** `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` informative, only for `PURCHASE_CONTRACT` and `OTHER`.
8. **The anschaffungsnahe check.** **Proposal:** the check's response is unchanged; the year's AfA holds the year. **Alternative:** the same flag, informative, on §58B's check, since its 15 % threshold reads the same building part. **Decided (as proposed; Frage 8):** the anschaffungsnahe check unchanged; the year's AfA holds the year.
9. **Where the threshold lives.** **Proposal:** a new rule version `DE_LAND_BUILDING_PLAUSIBILITY@1` in Depreciation's rules, pinned as a new entry, not in `ruleVersions` (it decides no figure). **Alternatives:** a parameter of `DE_AFA_BUILDING_LINEAR` (new versions `@3`/`@4`, every recorded fingerprint naming the rule moves; not proposed); a configuration value (an unexplained constant, against AGENTS.md §16). **Decided (as proposed; Frage 9):** a rule of its own, `DE_LAND_BUILDING_PLAUSIBILITY@1`, a pin of its own, not in `ruleVersions`.
10. **The release stage.** **Proposal:** a prerequisite of **stage 1** in `docs/development/freigabe-afa-erfassung.md` (every stage-1 purchase reads the allocation; the report's „P1 – vor Freigabe erweiterter Verfahren“ is the latest point, not the earliest); the owner records it there, this spec does not. **Alternatives:** a prerequisite of stage 2, as the report's priority reads; no stage condition. **Decided (as proposed; Frage 10):** a prerequisite of stage 1 in the release protocol. The owner enters it in `docs/development/freigabe-afa-erfassung.md`; this section and its PR do not.

---

**Decided by the owner on 2026-11-06 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-06“; the items 1–10 answer open questions 1–10 above):

„Alle zehn beantwortet. Abweichung nur bei Frage 5, die den Zielkonflikt aus Frage 6 auflöst.

1. **wie vorgeschlagen.** Vergleichswerte für Grund und Gebäude aus einer anderen Methode, mit Quelle, nur das Verhältnis wird verglichen. Der Bericht will Quelle und Methodik gespeichert, ein Prozentwert allein verliert beides.
2. **wie vorgeschlagen.** Schwelle beim Berater erfragen, neuer Punkt in `beratungsfragen.md` §2; bis dahin 10 Prozentpunkte als vorläufiger Wert in `@1`, ausdrücklich keine Rechtsschwelle. Präzisierung: Kommt die Antwort vor der Freischaltung von Stufe 1, wird sie in `@1` eingearbeitet, wie §60 Frage 11 es für die AfA-Regeln erlaubt; danach wird sie `@2`.
3. **wie vorgeschlagen.** Beide Richtungen, `details.direction` sagt welche.
4. **wie vorgeschlagen.** `OPEN` ohne Begründung, `INFORMATIVE` mit; nie Ablehnung der Eingabe, nie eine geänderte Zahl.
5. **Alternative.** Eine `ADVISOR_CONFIRMED`-Aufteilung ist ohne Begründung `INFORMATIVE`, mit `details.closedBy: "ADVISOR_CONFIRMED"`. Der Berater hat den Hinweis bei der Bestätigung gesehen, denn die `201` zeigt ihn sofort; eine zusätzliche Begründung vom Nutzer würde seiner Bestätigung nichts hinzufügen. Damit entfällt der Fall, dass ein Nutzer per Neuerfassung die Beraterbestätigung auf einer Zeile wiederholt, die der Berater nie sah.
6. **wie vorgeschlagen.** Begründung an der Aufteilung, per Supersede mit gleichen Beträgen, alle Felder wiederholt, keine neue Quittierungsart. Mit Frage 5 betrifft das nur `CONFIRMED`-Zeilen; für `ADVISOR_CONFIRMED` gibt es keinen Grund mehr, eine Begründung nachzutragen. Falls es jemand trotzdem tut, fällt die neue Zeile auf `CONFIRMED`, es sei denn, der Berater bestätigt sie neu.
7. **wie vorgeschlagen.** `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` informativ, nur für `PURCHASE_CONTRACT` und `OTHER`.
8. **wie vorgeschlagen.** Die anschaffungsnahe Prüfung bleibt unverändert; die AfA hält das Jahr.
9. **wie vorgeschlagen.** Eigene Regel `DE_LAND_BUILDING_PLAUSIBILITY@1`, eigener Pin, nicht in `ruleVersions`.
10. **wie vorgeschlagen.** Voraussetzung von Stufe 1 im Freigabeprotokoll. Die Aufteilung ist der größte Hebel der AfA über Jahrzehnte; ein Standardkauf ohne diese Warnung wäre kein geprüfter Standardfall.“

**Still open (owner):** none of questions 1–10. The questions the implementation raises are under "As implemented (VC-X-44)".

### As implemented (VC-X-44)

Implemented as specified and decided (open questions 1–10, Entscheidung des Projektinhabers, 2026-11-06; question 5 by the alternative), with **migration 0075** (main 9e2d54b ended at 0074; no remote branch carried a 0075). Paths relative to `services/de-backend/src/`. Productive AfA recording stays disabled; no figure changes, and no input is refused for being conspicuous.

**What was built:**

1. **The check** (`domains/acquisition/allocation-plausibility.ts`, pure): `plausibilityFlags(subject, registry)` selects `DE_LAND_BUILDING_PLAUSIBILITY` on the allocation's own `effectiveDate` (none: no flag of either code), returns nothing for `buildingAmount = 0`, raises `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` for a method in `notCheckedMethods` without a comparison, and decides rule 2 in integer cents (`bigint`): conspicuous iff `|cLand · total − land · cSum| · d ≥ n · total · cSum` with the threshold `n/d` parsed from the version's decimal string; the shown shares and the signed deviation are rounded half-even to four places afterwards and never decide. `closedBy` as rule 4 (the version's `closingReviewStates` first, then the reason); `deviationIsOpen(details)` is the one level function, used by the DTO and by §59A's `LEVEL_BY_DETAILS`.
2. **The rule** (`domains/depreciation/rules/de-land-building-plausibility.ts`): `DE_LAND_BUILDING_PLAUSIBILITY@1` with the parameters of rule 5, in `DEPRECIATION_RULE_VERSIONS` and so in `TAX_RULES` (nine codes; it appears in `GET /tax-rules`). Never named by a component's year, so never in `ruleVersions` or a recorded version's rules. Pinned on its own in `infrastructure/hashing/frozen-rules.test.ts` (`7d8049fd…cef5`), with a counter-check on a copy (the threshold, `landShareDeviationVerified`, a direction, a method, the closing states and the source each move the hash, `effectiveTo` does not); no existing pin changed.
3. **The allocation** (`domains/acquisition/allocation.ts`): `comparison` and `deviationReason`, optional and `null` without; the idempotency fingerprint appends them only when present, so a body without them keeps the fingerprint of before.
4. **The table** (migration 0075, `infrastructure/postgres/migrations/0075_land_building_allocation_plausibility.ts`): the five nullable columns and CHECKs 1–5 as specified (`…_comparison_complete`, `…_comparison_method`, `…_comparison_values`, `…_comparison_sources`, `…_deviation_reason`; 3 and 5 written as `IS NULL OR (…)`, since `NULL AND false` is `false`); `land_building_allocation_frozen` replaced with the five columns in both tuples; `down` refused (`23514`) while a row carries a comparison or a reason, then 0023's function restored verbatim (a text comparison with 0023's source in the test), the CHECKs and columns dropped. No backfill.
5. **The repository** (`infrastructure/postgres/land-building-allocation-repository.ts`): writes and reads the columns (`comparisonOf`, shared with the schedule source); the `CREATED` AuditRecord carries `comparison` and `deviationReason` (`null` without); the idempotency snapshot carries both, and a snapshot stored before 0075 replays with both `null`.
6. **The API** (`api/land-building-allocations.ts`): the body's `comparison` (strict: `method`, `landValue`, `buildingValue`, `sourceReferences` 1–10 strings of 1–500, an empty list `REQUIRED`; a negative value `NEGATIVE_AMOUNT`, a zero sum `NOT_POSITIVE` at `comparison.landValue`, another currency than the allocation's `CURRENCY_MISMATCH`) and `deviationReason` (trimmed, 1–2000; without a comparison `NOT_SUPPORTED`); the DTO's `comparison` (with `landShare`), `deviationReason` and `flags`, derived by `allocationFlagsOf` in `application/land-building-allocations.ts` (the API layer never imports `domains/`), for `POST`, both lists and the export. No route added (`api-inventory.md` unchanged).
7. **§59A** (`domains/depreciation/purchase-work.ts`, `schedule-model.ts`, `schedule-review.ts`, `purchase-component.ts`): the source reads `land_amount`, `effective_date` and the comparison columns of the current allocation (`ScheduleAllocation.plausibility`, optional: a fixture without it raises nothing); the component's flags carry the plausibility flags as raised; `ALLOCATION_DEVIATES_FROM_COMPARISON` in `LEVEL_BY_DETAILS`, `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` in `INFORMATIVE_CODES`. The purchase component now judges its own flags with `flagIsOpen` (as raised) instead of `isOpen(code)`: for every flag it raised before, the two agree (none has a level by details), so only the new code is affected. The tax-year view carries the flags with their details and counts their level (`levelOf`, `carried`), unchanged.
8. **Down chains:** every test that rolls back from the newest migration by hand (seven files) rolls back 0075 first, under `withMigrationLock`, and removes it from `kysely_migration` where the chain does.

**Deviations and interpretations** (none changes a decided rule):

- (a) **Question 5, the supersede of an `ADVISOR_CONFIRMED` row:** superseded by the owner's decision of 2026-11-06 (question 1 below; rule 3). The replacement with `reviewState: "CONFIRMED"` (no advisor) is the fallback, one without `reviewState` is `UNREVIEWED` (E2′), and one that repeats `ADVISOR_CONFIRMED` while changing only the reason is now refused with `422 REVIEW_STATE_NOT_ALLOWED` (follow-up PR #296); with changed amounts or a changed comparison it is stored as sent. DE does not downgrade on its own. Tested in the domain, the repository, the API and end to end.
- (b) **`details.reviewState` and `details.closedBy` always present** (`closedBy: null` while open), so the flag has one shape; `closedBy` values `"ADVISOR_CONFIRMED"` and `"DEVIATION_REASON"`. An `ADVISOR_CONFIRMED` row with a reason shows `closedBy: "ADVISOR_CONFIRMED"` (the review state is checked first) and `reasonGiven: true`.
- (c) **Two parameters beyond rule 5's list:** `landShareDeviationVerified: false` (question 2's provisional value, in the hash) and `closingReviewStates: ["ADVISOR_CONFIRMED"]` (question 5, so the rule's data says what closes it).
- (d) **The view's DTO shows a flag's `code` and `details`, not its `level`** (`flagsDto`, unchanged): the level of the carried flag is seen through `details.closedBy` and through `review.open` / `review.info`.
- (e) **The contract-split hint is everywhere a contract split is:** the existing fixtures with `PURCHASE_CONTRACT` allocations now show `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` (informative) on the component, in the view's `review.info` and in a recorded version's flags; five existing tests were updated for it (`depreciation-schedule-source.test.ts`, `depreciation-schedule-versions.e2e.test.ts`, `tax-year-afa.e2e.test.ts`), and the rule-list tests for the ninth code. No figure and no `final` changed.
- (f) **An unconfirmed allocation's basis is still shown** (§59A, unchanged): for E2′ the component shows `basis.amount` 387,000.00 with every year `NOT_CALCULABLE` and no amount.
- (g) **`CURRENCY_MISMATCH` on the comparison is unreachable over HTTP today**, as §27.3's own: EUR is the only currency, so another one is `UNSUPPORTED_CURRENCY` first (tested).
- (h) **Question 10:** the stage-1 prerequisite is not entered in `docs/development/freigabe-afa-erfassung.md`; the owner enters it.

**Tests** (43 new): `domains/acquisition/allocation-plausibility.test.ts` (14: the example's cases with the details in full, the edge 0.10 exactly and one cent either side on both values and in both directions, building 0, land 0, 0.00 / x and x / 0.00, the rounding case, question 5 for every review state with and without a reason, `deviationIsOpen` with a counter-check, question 7 for all five methods, no version on the date and the threshold, directions and closing states read from the version, a seeded property test of 2,000 cases against an independent reduced fraction, the fingerprint before and after); `domains/depreciation/schedule-plausibility.test.ts` (7: `PROVISIONAL` while open, `CALCULATED` by the reason and by `ADVISOR_CONFIRMED`, the hint, E2′ `NOT_CALCULABLE`, a fixture of before, a seeded property test over 60 cases: every figure byte-identical with and without a comparison and a reason; never in `ruleVersions`; a merged flag judged by code is open); `api/land-building-allocations.test.ts` (+4); `infrastructure/postgres/land-building-plausibility-repository.test.ts` (6: round trip, history and AuditRecords, E2′, question 5, idempotency with a snapshot of before, Realm isolation); `infrastructure/postgres/land-building-plausibility-schema.test.ts` (8: CHECKs 1–5 each with a counter-check, the frozen trigger for each column with a counter-check under 0023's function, `down` refused, verbatim, `up` again); `land-building-plausibility.e2e.test.ts` (2: the example over HTTP with the schedule, the view 2026, the history, the export, E2′, Realm B `404`, no cash, Acquisition, cost or Ownership row changed; question 5, with a version of 2026 recorded before the supersede showing `DEPRECIATION_CHANGED_SINCE_RECORDED` after it, and §58B's check unchanged but the allocation it names); `frozen-rules.test.ts` (+1 pin, +1 counter-check).

**Mutations** (each applied alone by a script, restored byte for byte and checked; the red tests over the new test files named):

| # | Mutation | Result | Red tests (by file) |
|---|---|---|---|
| M1 | `≥` replaced by `>` in rule 2 | red (4) | domain |
| M2 | the absolute value dropped (only `cL − aL ≥ t`) | red (4) | domain |
| M3 | the rounded deviation (four places) compared instead of the exact products | red (3) | domain |
| M4 | `aL` from `buildingAmount` instead of `landAmount` | red (10) | domain |
| M5 | `cL` over `totalAllocableAmount` instead of `landValue + buildingValue` | red (4) | domain |
| M6 | the threshold a constant instead of the version's | red (1) | domain |
| M7 | the reason ignored (`closedBy` never `DEVIATION_REASON`) | red (8) | schedule, domain, e2e, repository |
| M8 | `reasonGiven` inverted | red (8) | domain, e2e, repository |
| M9 | question 5: `closingReviewStates` ignored (`ADVISOR_CONFIRMED` never closes) | red (4) | schedule, domain, e2e, repository |
| M10a | `LEVEL_BY_DETAILS` entry dropped (open by code) | red (3) | schedule, e2e |
| M10b | `ALLOCATION_DEVIATES_FROM_COMPARISON` added to `INFORMATIVE_CODES` | red (1) after the guard test; survived first | schedule |
| M10c | added to `INFORMATIVE_CODES` and the `LEVEL_BY_DETAILS` entry dropped | red (2) | schedule, e2e |
| M11 | `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` left out of `INFORMATIVE_CODES` | red (2) | schedule, e2e |
| M12 | `NOT_CHECKED` raised for every method (`BMF_TOOL` included) | red (2) | schedule, domain |
| M13 | `buildingAmount = 0` checked | red (1) | domain |
| M14 | the replacement inheriting a confirmed `reviewState` (an omitted one `CONFIRMED`) | red (2) | API, e2e |
| M15 | superseded allocations read by §59A's source (the source's guard against two current allocations throws) | red (2) | e2e |
| M16 | the basis computed from the comparison's ratio | red (4) | schedule, e2e |
| M17 | CHECK 1 dropped | red (2) | down (its `DROP CONSTRAINT` fails), schema |
| M18 | CHECK 2 dropped | red (2) | down, schema |
| M19 | CHECK 3's sum `> 0` dropped | red (1) | schema |
| M20 | CHECK 4 dropped | red (2) | down, schema |
| M21 | CHECK 5's second clause dropped | red (1) | schema |
| M22 | `deviation_reason` left out of the frozen trigger | red (1) | schema |
| M23 | `down` not restoring 0023's function verbatim (one space in a message) | red (1) | down |
| M24 | `down`'s refusal dropped | red (1) | down |
| M25 | the fingerprint without `deviationReason` | red (2) | domain, repository |
| M26 | the Realm filter dropped from the list read | red (2) | e2e, repository |
| M27 | the API accepting a reason without a comparison | red (1) | API |
| M28 | the purchase component judging its flags by code (`isOpen`) again | red (3) | schedule, e2e |
| M29 | the rule's threshold edited in place (`0.10` → `0.11`) | red (8) | pins, domain |
| M30 | a snapshot of before: `deviationReason` not defaulted to `null` | red (1) | repository |

M10b survived its first run: `LEVEL_BY_DETAILS` decides before `INFORMATIVE_CODES`, so adding the code there changed nothing a test saw. A recorded version judges a code without raised sources by code (`version-record.ts`), so the by-code default is real behaviour: the guard test "by code the deviation is open and the hint informative" was added, and M10b was applied again alone: red. All 32 runs restored the files byte for byte (checked by the script).

**Questions for the owner** (raised by the implementation; none blocks the PR):

1. **Question 5's fallback, enforced or not?** **Decided by the owner on 2026-11-06** (verbatim below): refused, narrowly; implemented in the follow-up PR #296 (rule 3, "Follow-up: the advisor reason-only supersede refused" below).
2. **The level in the view's flags:** the tax-year view shows a carried flag's `code` and `details` but not its `level` (`flagsDto`, unchanged); the level is visible through `details.closedBy` and `review.open`/`review.info`. Should the view's AfA item flags carry `level`, as the allocation's DTO does? **Decided by the owner on 2026-11-07** (Entscheidung des Projektinhabers, 2026-11-07): yes, in a small PR of its own; implemented ("Follow-up: the level on the AfA item flags" below).
3. **Owner action (question 10):** the stage-1 prerequisite in `docs/development/freigabe-afa-erfassung.md` is the owner's to enter; nothing was ticked or added there.

**Question 1 decided by the owner on 2026-11-06 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-06“; the message's last paragraph, on VC-X-24's turn, is not about this section and not quoted):

„**Frage 1: Option 2, eng gefasst.** Der Server lehnt mit `422` ab, wenn die neue Zeile `ADVISOR_CONFIRMED` behauptet und sich von der überholten `ADVISOR_CONFIRMED`-Zeile nur um die Begründung unterscheidet (gleiche Beträge, Methode, Vergleich, `effectiveDate`). Fehler `REVIEW_STATE_NOT_ALLOWED` am Feld `reviewState` mit dem Hinweis: eine beraterbestätigte Aufteilung braucht keine Begründung; `CONFIRMED` senden oder die Begründung weglassen. Ändern sich Beträge oder Vergleich, ist es eine echte Neubestätigung, und `ADVISOR_CONFIRMED` wird wie gesendet gespeichert.

Warum nicht 1: Ein stilles Herabstufen eines gesendeten Feldes widerspricht dem Grundsatz, dass das Backend speichert, was gesendet wurde, oder ablehnt. Warum nicht 3: Dann steht eine Beraterbestätigung in der Historie für einen Text, den der Berater nie gesehen hat. Die Ablehnung ist der einzige Weg, der weder still ändert noch Irreführendes speichert, und nach Frage 5 gibt es für diesen Fall ohnehin keinen Grund.

**Jetzt mergen.** Der Folge-PR setzt die Ablehnung um, mit Test für den engen Fall und Gegenprobe, dass geänderte Beträge mit `ADVISOR_CONFIRMED` durchgehen.“

**Follow-up: the advisor reason-only supersede refused** (decided 2026-11-06, follow-up PR #296; no migration, no route, no rule version or pin changed; paths relative to `services/de-backend/src/`):

- **What was built:** `checkAdvisorReasonOnly(superseded, next)` in `domains/acquisition/allocation.ts` (pure; the fields compared as rule 3 lists them) and the refusal `REVIEW_STATE_NOT_ALLOWED` in `AllocationRefusal`; the repository (`infrastructure/postgres/land-building-allocation-repository.ts`) reads the superseded row with `allocationsOf` inside the transaction, after the Acquisition's serialising write and `checkAllocation`, compares against the resolved `effectiveDate` (the one it stores) and throws the refusal, so the key claim and every write roll back; `ReviewStateNotAllowedError` (`application/land-building-allocations.ts`) and its row in the central error table (`api/error-answers/acquisition.ts`): `422 REVIEW_STATE_NOT_ALLOWED`, `details: { field, reviewState, supersededAllocationId, hint }`.
- **Interpretations:** the decision's „am Feld `reviewState`“ is `details.field: "reviewState"` on the `422` (the `400` format of §90 is for field errors of the body alone; this one reads the stored row). `advisorPartyId`, `sourceReferences` and `notes` are not compared (rule 3). The comparison's `sourceReferences` are part of „Vergleich“ (the comparison is values, method and source, „Quelle und Methodik speichern“), compared in order, as the fingerprint does. A repeated identical reason is not refused (it differs in nothing).
- **Tests:** `domains/acquisition/allocation.test.ts` (+11: the narrow case with `advisorPartyId`, `sourceReferences`, `notes` and an existing other reason; each compared field changed alone not refused, nine cases; `CONFIRMED` sent, a `CONFIRMED` row, no reason, the same reason, with a counter-check); `infrastructure/postgres/land-building-advisor-reason-guard.test.ts` (9, new: the narrow case writes nothing, no AuditRecord, also with the `effectiveDate` sent and other advisor, sources or notes; the history unchanged and the key not claimed; changed land/building amounts, total, comparison values and comparison method stored `ADVISOR_CONFIRMED`; `CONFIRMED` goes through; a `CONFIRMED` row superseded with `ADVISOR_CONFIRMED` and a reason, with a counter-check; Realm isolation); `application/land-building-allocations.test.ts` (the refusal mapped); `api/land-building-allocations.test.ts` (+1: the `422` in full); `land-building-plausibility.e2e.test.ts` (question 5: the `422` over HTTP and the history unchanged before the fallback).
- **Mutations** (each applied alone by a script, restored byte for byte and checked; over the five affected test files):

| # | Mutation | Result | Red tests |
|---|---|---|---|
| G1 | the refusal removed (the repository no longer throws it) | red (5) | the narrow case, the history after the `422`, the `CONFIRMED` row's counter-check, Realm isolation, e2e question 5 |
| G2 | only the amounts compared, not the comparison | red (7) | domain: the five comparison cases; repository: the changed comparison values and method stored `ADVISOR_CONFIRMED` |
| G3 | the condition that the superseded row is `ADVISOR_CONFIRMED` dropped | red (2) | domain: the `CONFIRMED` row; repository: the `CONFIRMED` row superseded with `ADVISOR_CONFIRMED` and a reason |
| G4 | the unresolved `effectiveDate` compared (an omitted date never equal) | red (4) | the narrow case, the history after the `422`, the counter-check, Realm isolation |
| G5 | the row of the central error table removed (a `500`) | red (2) | API: the `422` in full; e2e question 5 |

**Follow-up: the level on the AfA item flags** (#294's question 2, decided by the owner on 2026-11-07; no migration, no route, no rule version or pin changed; paths relative to `services/de-backend/src/`). The decision, verbatim (Entscheidung des Projektinhabers, 2026-11-07):

„**#294 Frage 2, `level` an AfA-Posten in der Steuerjahressicht: ja, eigener kleiner PR.** Jedes andere Item-Flag trägt dort seine Stufe; die AfA-Posten sollen nicht die Ausnahme sein, sonst muss ein Client zwei Formen lesen.“

- **What was built:** `AfaItemFlag` (`domains/taxation/tax-year-response.ts`: `ViewFlag` with `level: "OPEN" | "INFORMATIVE"`); `afaItemOf` (`domains/taxation/tax-year-depreciation.ts`) carries each component flag with the level the adapter's `carried` gave it (`levelOf`, so `ALLOCATION_DEVIATES_FROM_COMPARISON` is judged per raised flag by `details.closedBy`: `OPEN` with `closedBy: null`, `INFORMATIVE` with `"DEVIATION_REASON"` or `"ADVISOR_CONFIRMED"`); a part flag merged at the property level is `OPEN` while any part raised it open, else `INFORMATIVE`; at an owner's level the owner's part flag as raised. `afaItemDto` (`api/tax-years.ts`) answers `{ code, level, details }` in that order. Deviation (d) above no longer holds for the AfA item flags.
- **Unchanged:** totals, `final`, `review.open` / `review.info`, the codes and their details, the year flags, `depreciation.assets[].reasons`, `capitalized[].component.reasons` and every cash item's flags (still `{ code, details }`). The AfA item is a projection of the live schedule in the view's read; no recorded depreciation version, version fingerprint (`inputFingerprint`, the version's own flags already carry `level`), idempotency fingerprint or stored snapshot contains it, so none moves.
- **Interpretation:** the decision's premise „Jedes andere Item-Flag trägt dort seine Stufe“ does not match the code on main: in the tax-year view the cash items' flags carry `code` and `details` only (`flagsDto`); the level is carried on the allocation's DTO and a recorded version's flags. This follow-up adds `level` to the AfA item flags only, as decided; whether the cash item flags should carry it too is a question to the owner (PR body).
- **Tests:** `domains/taxation/tax-year-depreciation.test.ts` (+2: the deviation `OPEN` without `closedBy`, `INFORMATIVE` by `DEVIATION_REASON` and by `ADVISOR_CONFIRMED`, the hint `INFORMATIVE`, `review` and `final` as before, the money sums identical with and without each flag, the year flags without `level`; the merged part flag `OPEN` while any part is open, each owner its own level, the sums unchanged); `infrastructure/postgres/tax-year-depreciation.test.ts` (+1 block: `carried` judges the deviation by `closedBy`, `levelOf` by code alone would leave it open); `land-building-plausibility.e2e.test.ts` (E1 `OPEN` and E2 `INFORMATIVE` over HTTP at the property and the owner level, every AfA item flag `code, level, details` and every year flag `code, details`, the money of E2's view equal to E1's, the hint `INFORMATIVE`, Realm B's view `404`).

**Follow-up: the level on the money item flags** (decided by the owner on 2026-11-09, the question this follow-up's "Interpretation" above raised; no migration, no route, no rule version or pin changed; paths relative to `services/de-backend/src/`). The decision, verbatim (Entscheidung des Projektinhabers, 2026-11-09):

„**Ja, eigener kleiner PR.** Derselbe Grund wie bei den AfA-Posten: ein Client soll Flags an Posten in einer Form lesen, mit `level` überall. Wenn danach noch eine Postenart ohne `level` übrig ist, gehört sie in denselben PR, nicht in einen dritten.“

- **What was built:** `ItemFlag` (`domains/taxation/tax-year-response.ts`; `AfaItemFlag` is now its alias) is the flag of every item: `TaxYearItem.flags` is `readonly ItemFlag[]`. `leveledFlag` (`domains/taxation/tax-year-review.ts`) gives a money item's flag its level by `flagIsOpen(code, item, details)`, per raised flag; `itemAt` and `notAttributedItem` (`domains/taxation/tax-year-items.ts`) level every flag they place, and `buildTaxYearView` the part-change flags it appends to the entries of `notAttributed` (§58G, §58H). `itemFlagsDto` (`api/tax-years.ts`) answers `{ code, level, details }` for the cash and the AfA items alike. The audit of the response's item kinds: the cash items of both sections, `capitalized`, `notInView`, `unclassified`, `notAttributed` (deposits and Loan interest) and the AfA items, at the property and the owner level; `owners` and `notOwned` carry totals, no items. No item kind is left without `level`.
- **Unchanged:** totals, `final`, `review.open` / `review.info` (`reviewOf` untouched, counting by the same `flagIsOpen`), the codes and their details, the year flags, `depreciation.assets[].reasons`, `depreciation.gaps[]` and `capitalized[].component.reasons` (reasons of an asset, a gap or a component, not item flags). No stored hash contains an item flag: the change fingerprints of §58E / §58G (`changeFingerprint`, `partChangeFingerprint`: Property, year, AuditRecord, kind and the moved items' years or parts), the acknowledgements' stored fingerprints and idempotency fingerprints (the request), a recorded depreciation version's `inputFingerprint` and the export are computed without the view's item flags, so none moves.
- **Tests:** `domains/taxation/tax-year-item-flag-level.test.ts` (OPEN and INFORMATIVE on money items, by a raised flag's details (`CONSTRUCTION_PERIOD_TREATMENT_MIXED` by `recordReviewState`) and by the item (`DUE_DATE_ASSUMED` confirmed or not), at both levels; one item with three codes at two levels, each its own; every place of the view; the money sums, `final` and `review` the same with the flag open, informative or absent); the existing domain, repository (`infrastructure/postgres/tax-year-view-repository`, `-loan-interest-repository`, `-loan-periods-repository`) and API tests now name the level of the flags they compare; `tax-year-item-flags.test-support.ts`, a generic walk over the HTTP response (every `flags` array but the year's must be `{ code, level, details }`, the level agreeing with `review`), run in `tax-year-view.e2e.test.ts` over every view of the file at both levels (requiring flags on the cash items of both sections, `capitalized`, `notInView`, `unclassified` and `notAttributed`, a new case raising `NEEDS_REVIEW` and `UNCLASSIFIED` on the three listed kinds with the money unchanged; Realm B's view `404`), `land-building-plausibility.e2e.test.ts` (the AfA items) and `tax-year-loan-outside-letting.e2e.test.ts` (the Loan items with `outsideLetting`, §58V); the anschaffungsnahe item over HTTP with `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` `OPEN` and `VAT_NOT_SEPARATED` `INFORMATIVE`. `loan-outside-letting-unchanged.e2e.test.ts` (§58V's record before 0077) keeps its record `before-0077.json` unchanged: the views' item flags are compared with `level` removed, each removed level `OPEN` or `INFORMATIVE` and counted.
- **Verification beyond the tests:** the 23 end-to-end files that read the view were run once with the view also built by main's `buildTaxYearView` (27ea86f) on the same read: all 419 views were equal once `level` was removed from the money item flags (406 levels added), so totals, `final`, `review`, codes and details are unchanged.

**Release note:** as above ("Release note").

**The threshold after the tax research of 2026-12-18** (documents only; no migration, no route, no rule version or pin changed):

The tax research of 2026-12-18 (`docs/germany/steuerrecherche-2026-12-18.md`, S-B4, Frage 17), confirmed orally by the tax advisor on 2026-12-18 to the document with checksum `60add355…` (laut Projektinhaber), says a deviation of **more than** ten percentage points between the contract's split and the BMF Arbeitshilfe is defensible as a reason to review, not a legal limit. The owner checked the code and decided that DE keeps its stricter edge:

„B4 habe ich schon am Code geprüft: `allocation-plausibility.ts:143` gibt eine leere Liste zurück, wenn `magnitude * t.d < t.n * total * cSum`, sonst die Warnung. Gewarnt wird also ab zehn Punkten einschließlich. Das ist der Stand, den §58T festschreiben soll; dort braucht es keine Rückfrage mehr.“ (Entscheidung des Projektinhabers, 2026-12-18)

- **The rule:** `DE_LAND_BUILDING_PLAUSIBILITY@1` warns **from ten percentage points inclusive** (`landShareDeviation: "0.10"`, comparison `≥`, rule 2; the edge case of the example stays conspicuous). Warning one point earlier than the research's „mehr als zehn“ is stricter and allowed. The value is no longer provisional: it is the owner's decision, backed by the confirmed research. It is still not a legal threshold.
- **The question to the tax advisor** (open question 2's recommended path) is answered; no further question.
- **Unchanged:** the code, `@1`'s parameters and its pinned hash, including `landShareDeviationVerified: false`. Setting it to `true` changes the hash and is a code change of its own, not part of this documents PR: decided 2026-12-18 as a separate small code PR together with the new `legalBasis` of `DE_ANSCHAFFUNGSNAHE@1` (`owner-decisions.md` §9). There `verified` means „confirmed as a reason to review“ (B4), never a legal tolerance.
- **Done in place (2026-12-18, the code PR decided the same day):** `landShareDeviationVerified: true`, a change note in `source` („als Prüfanlass bestätigt, keine gesetzliche Toleranz“), the module comment saying what is confirmed; the pin moved explicitly from `7d8049fd…cef5` to `eec408d2…3a2c` (a counter-check rebuilds the former). The threshold `0.10` and `≥` are unchanged; no figure, flag or route changes (`invariant-suite.md` §53B).

## Amendment of 2026-12-23: § 6f EStG, the allocation regime by the contract date (VC-X-123, decided: no migration)

**Status:** decided (Entscheidung des Projektinhabers, 2026-12-23: questions 1–6 as proposed, with the go for the two German texts in the version of 4b7b8df; below). Not built; the code PR has its own go. Backlog VC-X-123; VC-X-99 P3 („§ 6f EStG: … erst nach Verkündung“) points to it.

**What it amends:** §27.1's Acquisition read and §27.3's allocation read (one derived field each, additively); §58T rule 4 (two new **informative** flags on the allocation, only on §27.3's allocation DTO and so in §58S's `export.json`, never on an AfA answer); `domains/tax-rules/`'s registry (one new small rule, pinned). **Unchanged guarantees:** every figure. `DE_LAND_BUILDING_PLAUSIBILITY@1` stays as it is (t = 10 percentage points, both directions, for both regimes); no pin of an existing rule moves; no switch moves; recording stays disabled. The allocation is still recorded as entered and never refused; no new error; the AfA basis, §59A's components and their flags, the tax-year view (§58C) and its finality, a recorded version's inputs and every figure of the export stay byte for byte as they are (the export gains only the derived field and the hints, rule 4). DE does not judge whether a contract split „die realen Wertverhältnisse … in grundsätzlicher Weise verfehlt“: that is no number, and the hints name the law, they do not apply it.

#### The decided basis (verbatim)

The project owner on 2026-12-23 (the law text is quoted in full in [`docs/germany/estg-6f-jstg-2026.md`](../../germany/estg-6f-jstg-2026.md)):

> **Entscheidung des Projektinhabers, 23.12.2026: § 6f EStG (JStG 2026), P3 aus VC-X-99 wird spezifiziert**
>
> **Rechtsgrundlage, am amtlichen Text geprüft:** Jahressteuergesetz 2026 vom 21.12.2026, BGBl. 2026 I Nr. 408, ausgegeben am 22.12.2026. Artikel 3 Nr. 4 fügt § 6f EStG ein („Aufteilung eines Gesamtkaufpreises für ein bebautes Grundstück“). Nr. 6 ersetzt § 9 Abs. 5; Satz 2 erklärt § 6f für Werbungskosten für entsprechend anwendbar, also auch für Vermietung und Verpachtung. Nr. 27 fügt § 52 Abs. 14b ein: § 6f ist „erstmals für bebaute Grundstücke anzuwenden, die auf Grund eines nach dem 22. Dezember 2026 rechtswirksam abgeschlossenen obligatorischen Vertrags oder gleichgestellten Rechtsakts angeschafft wurden“. Artikel 35 Abs. 1: Inkrafttreten am Tag nach der Verkündung, also 23.12.2026. Fundstelle https://www.recht.bund.de/eli/bund/bgbl-1/2026/408, PDF-MD5 `47d938258127d2126dae69e5dfc5afcb`. Artikel 3 enthält sonst nichts für Vermietung oder AfA.
>
> **Go für den Spec-PR:** neue Backlog-Zeile mit der nächsten freien Nummer; VC-X-99 P3 verweist auf sie. Ergänzung von §58T und §27.3, Entwurf mit offenen Fragen. Rahmen:
>
> 1. **Regime je Erwerb aus dem Vertragsdatum.** Maßgeblich ist allein `contractDate`: bis einschließlich 22.12.2026 `BFH_CASE_LAW`, ab 23.12.2026 `ESTG_6F`. Nie der wirtschaftliche Übergang, nie die Grundbucheintragung. Abgeleitet, nicht gespeichert; ausgegeben auf dem Erwerb (§27) und der Aufteilung (§27.3). Als eigene kleine Regelversion mit Stichtag und Rechtsgrundlage § 52 Abs. 14b, gepinnt wie die anderen Regeln; Name und Form schlägt die Spec vor.
> 2. **Keine Zahl ändert sich.** `DE_LAND_BUILDING_PLAUSIBILITY@1` bleibt mit t = 10 Prozentpunkten für beide Regime. „In grundsätzlicher Weise verfehlt“ in § 6f Abs. 1 ist keine Zahl; DE urteilt nicht. Kein Pin und kein Schalter bewegt sich.
> 3. **Zwei informative Hinweise unter `ESTG_6F`,** keine offenen Flags, keine Änderung der Jahresendgültigkeit:
>    - (a) bei `method` `PURCHASE_CONTRACT`: Die vertragliche Aufteilung ist nach § 6f Abs. 1 der Besteuerung zugrunde zu legen, sofern sie die realen Wertverhältnisse nicht in grundsätzlicher Weise verfehlt und wirtschaftlich haltbar erscheint.
>    - (b) wenn die Aufteilung von einem `BMF_TOOL`-Vergleichswert um mindestens t abweicht: Nach § 6f Abs. 3 Satz 2 und 3 wird eine von der Arbeitshilfe abweichende Aufteilung nur durch ein Gutachten nachgewiesen, das nach persönlicher Ortsbesichtigung von einem öffentlich bestellten und vereidigten oder nach DIN EN ISO/IEC 17024 zertifizierten Sachverständigen erstellt wurde.
>
>    Codes und deutsche Texte schlägt die Spec vor. Die Texte brauchen mein Go, weil sie später in `ui-guide.md` stehen.
> 4. **Offene Frage für die Spec:** ob `APPRAISAL` zwei Angaben bekommt (Ortsbesichtigung ja/nein, Qualifikation des Sachverständigen) oder `sourceReferences` reicht. Meine Neigung, als Vorschlag: vorerst `sourceReferences`; Felder erst, wenn die Fachperson sagt, dass DE den Nachweis prüfen soll.
> 5. **Abnahmetest, vom Projektinhaber vorgegeben:** zwei Erwerbe mit Verträgen vom 22.12.2026 und vom 23.12.2026, beide mit wirtschaftlichem Übergang am 15.01.2027, gleiche Aufteilung, gleicher Vergleichswert. Der erste `BFH_CASE_LAW` ohne die neuen Hinweise, der zweite `ESTG_6F` mit ihnen; alle Beträge identisch. Rand: Vertrag genau am 22.12.2026 ist altes Recht.
> 6. **Dokumente:** die drei Vorschriften (§ 6f, § 9 Abs. 5 Satz 2, § 52 Abs. 14b) im Wortlaut mit Fundstelle nach `docs/germany/` (Gesetzestext, keine personenbezogenen Daten). In `beratungsfragen.md` die Frage zu § 6f von „nicht verkündet“ auf „verkündet am 22.12.2026, in Kraft seit 23.12.2026“ setzen und für die nächste Beraterrunde schärfen: Gilt bei Verträgen ab 23.12.2026 die vertragliche Aufteilung nach Abs. 1 vorrangig; wann greift die Arbeitshilfe nach Abs. 3 Satz 1; ist ein Gutachten nötig, wenn der Vertrag von der Arbeitshilfe abweicht? Antwort wie bisher mündlich zum Dokument mit Prüfsumme. `verification-checklist.md` ergänzen, CHANGELOG unter Unreleased.
>
> Merge des Spec-PR nach Entscheidung der offenen Fragen und „Gut zum Merge“ auf dem Stand.

The law text was checked against the official PDF on 2026-12-23: its MD5 is the one given above; Article 3 Nr. 4, Nr. 6 and Nr. 27 (c) and Article 35 Abs. 1 read as quoted (Article 3 is not named in Article 35 Abs. 2 to 8).

#### As the code stands (main 14936b5; paths relative to `services/de-backend/src/`)

- **The contract date** is `Acquisition.contractDate` (`domains/acquisition/acquisition.ts:28`), required at create (`api/acquisitions.ts:63`) and never changed afterwards (no route sets it; `economicTransferDate` must not lie before it, `:82`). §27.1's read carries it (`api/acquisitions.ts:354`) and a list of `flags` (`OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` only, `domains/acquisition/acquisition.ts:67-71`).
- **The plausibility flags** are derived by `plausibilityFlags` (`domains/acquisition/allocation-plausibility.ts:125`) from the allocation alone, with `DE_LAND_BUILDING_PLAUSIBILITY` selected on the allocation's `effectiveDate` (`:115-117`); the exact cents comparison is at `:140-147`. They reach two readers: §27.3's response (`application/land-building-allocations.ts:116`, `api/land-building-allocations.ts:237`) and §59A's purchase component (`domains/depreciation/purchase-work.ts:328-332`), where a code that is not in `INFORMATIVE_CODES` and has no `LEVEL_BY_DETAILS` entry **counts as open** (`domains/depreciation/schedule-review.ts:36`, `:54`) and makes every year of the component `PROVISIONAL`.
- **The rule** `DE_LAND_BUILDING_PLAUSIBILITY@1` (`domains/depreciation/rules/de-land-building-plausibility.ts`, pinned `eec408d2…3a2c` in `infrastructure/hashing/frozen-rules.test.ts:136`) decides no figure. Business dates start in 1900 (`shared/business-date.ts:10`).
- No rule, field or flag knows § 6f today.

#### The rule (decided)

1. **The regime (open question 1).** A new rule **`DE_LAND_BUILDING_ALLOCATION_REGIME`** with two versions, selected by the registry **on the Acquisition's `contractDate`** (never `economicTransferDate`, never `landRegistryTransferDate`, never the allocation's `effectiveDate`, never the tax year; owner's decision of 2026-12-23, question 1):
   - `@1`: `effectiveFrom` 1900-01-01, `effectiveTo` 2026-12-22, `parameters: { regime: "BFH_CASE_LAW" }`, `legalBasis` „BFH IX R 12/14, IX R 26/19 (Aufteilung nach Verkehrswerten; vertragliche Aufteilung bindend, sofern nicht grundsätzlich verfehlt); § 52 Abs. 14b EStG (§ 6f nicht anzuwenden)“;
   - `@2`: `effectiveFrom` 2026-12-23, `effectiveTo` `null`, `parameters: { regime: "ESTG_6F" }`, `legalBasis` „§ 6f EStG i. V. m. § 9 Abs. 5 Satz 2 EStG; erstmals anzuwenden nach § 52 Abs. 14b EStG (Vertrag nach dem 22.12.2026), JStG 2026 vom 21.12.2026, BGBl. 2026 I Nr. 408“;
   - `source` naming this section, the owner's decision of 2026-12-23 and the law file under `docs/germany/` with its MD5. Both versions are pinned in `frozen-rules.test.ts` with a counter-check each (the regime and `effectiveFrom` move the hash). It lives in `domains/acquisition/rules/` if the module has none yet, else beside the plausibility rule in `domains/depreciation/rules/` (decided at implementation by where the registry composes it; it is composed into `TAX_RULES` like the others). It decides **no figure**: never in §59A's `ruleVersions`, never in a recorded version's inputs.
   - The day is the boundary of § 52 Abs. 14b: „nach dem 22. Dezember 2026“, so a contract **on** 2026-12-22 is `BFH_CASE_LAW` and one on 2026-12-23 is `ESTG_6F`.
2. **Where it is shown (derived, never stored).** §27.1's Acquisition read gains `allocationRegime: "BFH_CASE_LAW" | "ESTG_6F"` (every read that returns the Acquisition DTO, including §28's confirm answer and the export); §27.3's allocation read gains the same field, from its Acquisition's `contractDate` (each allocation in the history shows its Acquisition's regime, which never changes since `contractDate` never does). A `CANCELLED` Acquisition shows it too. No other route changes; nothing is written; no AuditRecord.
3. **The two hints (open questions 2 and 3).** On §27.3's allocation DTO only, and so in §58S's `export.json`, never on an AfA answer (rule 4), each `level: "INFORMATIVE"`, only when the regime is `ESTG_6F`, derived on read:
   - **(a) `ALLOCATION_CONTRACT_SPLIT_ESTG_6F`** when the allocation's `method` is `PURCHASE_CONTRACT`: `details: { allocationId, contractDate, rule: { ruleCode, version } }` (the regime rule). Text (proposal, question 3): „Kaufvertrag ab dem 23.12.2026: Nach § 6f Abs. 1 EStG ist die Aufteilung im Kaufvertrag der Besteuerung zugrunde zu legen, sofern sie die realen Wertverhältnisse nicht in grundsätzlicher Weise verfehlt und wirtschaftlich haltbar erscheint. DE prüft das nicht.“
   - **(b) `ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F`** when the allocation carries a `comparison` with `method` `BMF_TOOL` and §58T rule 2 finds the split conspicuous with the threshold of `DE_LAND_BUILDING_PLAUSIBILITY` on the allocation's `effectiveDate` (the same exact cents test, the same `t`, both directions, not checked when `buildingAmount` = 0), **whatever** `closedBy` of `ALLOCATION_DEVIATES_FROM_COMPARISON` says: `details: { allocationId, contractDate, comparisonMethod: "BMF_TOOL", deviation, threshold, direction, rule: { ruleCode, version } }` (`deviation`, `threshold`, `direction` as in §58T rule 4). Text (proposal, question 3): „Kaufvertrag ab dem 23.12.2026: Die Aufteilung weicht um mindestens {t} Prozentpunkte von der BMF-Arbeitshilfe ab. Nach § 6f Abs. 3 Satz 2 und 3 EStG wird eine von der Arbeitshilfe abweichende Aufteilung nur durch ein Gutachten nachgewiesen, das nach persönlicher Vorortbesichtigung von einem öffentlich bestellten und vereidigten oder nach DIN EN ISO/IEC 17024 zertifizierten Sachverständigen erstellt wurde.“
   - Under `BFH_CASE_LAW` neither appears. Both may appear together (a contract split with a conspicuous Arbeitshilfe comparison); (b) appears **beside** §58T's `ALLOCATION_DEVIATES_FROM_COMPARISON`, which is unchanged (its level, its closing by a reason or `ADVISOR_CONFIRMED`). (a) appears beside `ALLOCATION_PLAUSIBILITY_NOT_CHECKED` when there is no comparison.
4. **Not on §59A's component, not in the tax-year view (open question 2).** The hints are computed by a function of their own (not by `plausibilityFlags`), called only by §27.3's allocation DTO (`api/land-building-allocations.ts:237`, beside `allocationFlagsOf`), so §59A's purchase component, its years' finality, the tax-year view's `review`, a recorded version's flags and every depreciation (AfA) answer stay byte for byte as today. **The data export of §58S** (`GET /property-references/{id}/export.json`) builds each allocation with that same DTO (`api/exports.ts:92`), as it does for §58T's flags: there the two hints and `allocationRegime` appear additively; the CSV export (`/exports/transactions.csv`) is unchanged. (Passing them through `plausibilityFlags` would make them reach the component, where an unknown code counts as open and makes the years provisional, against „keine Änderung der Jahresendgültigkeit“.)
5. **`APPRAISAL` (open question 4).** No new field: the evidence of § 6f Abs. 3 Satz 3 (the on-site inspection, the expert's qualification) is entered in `sourceReferences` (of the allocation, or of a `comparison` with `method` `APPRAISAL`), as today. DE stores it and does not check it.

#### Edge cases (decided)

1. Contract 2026-12-22, transfer 2027-01-15: `BFH_CASE_LAW`, no new hint (the boundary of § 52 Abs. 14b).
2. Contract 2026-12-23, transfer 2027-01-15: `ESTG_6F`; a `PURCHASE_CONTRACT` allocation carries (a).
3. An `ESTG_6F` allocation with `method` `APPRAISAL` and a `BMF_TOOL` comparison deviating by ≥ t: (b), no (a).
4. A `BMF_TOOL` comparison within t, or a comparison of another method (`APPRAISAL`, `MARKET_VALUE`, `OTHER`) deviating by ≥ t: no (b) (§58T's flag as today).
5. `buildingAmount` = 0: no (b) (nothing is checked, as §58T); (a) still for a `PURCHASE_CONTRACT` split.
6. A contract made subject to an approval (for example by a representative without power) or a „gleichgestellter Rechtsakt“: DE takes `contractDate` as entered; which day is „rechtswirksam abgeschlossen“ is the user's entry and an advisor question (`beratungsfragen.md` §2), not judged by DE.
7. Movable parts (§59J): the base of (b) is land + building, as §58T (§59J rule 7).
8. An allocation superseded later: each in the history carries its own hints, judged by its own data (as §58T).

#### Effect on existing clients and tests

- Additive: `allocationRegime` on two DTOs and two codes in §27.3's `flags`. Every existing Acquisition with `contractDate` ≤ 2026-12-22 (all of today's synthetic data) shows `BFH_CASE_LAW` and no new flag, so every figure and flag of every existing answer is unchanged except the new field.
- The whole-answer expectations of the Acquisition and allocation reads (golden and acceptance tests) move with a comment, only by `allocationRegime`; the export's golden (§58S) moves by `allocationRegime` and, for an `ESTG_6F` case, by the hints. `frozen-rules.test.ts` gains two pins; `registry.test.ts` and the `/tax-rules` entry of `before-vc-x-61.json` gain the new rule (only that line).
- The cockpit reads neither field today (it lists Acquisitions only as a choice for a Loan); `client-contract.ts` derives the types, so they gain the field without a cockpit change.

#### Tests the implementation needs

1. **Acceptance (the owner's):** two Acquisitions of one PropertyReference, contracts 2026-12-22 and 2026-12-23, both with economic transfer 2027-01-15, the same allocation (`PURCHASE_CONTRACT`) and the same `BMF_TOOL` comparison deviating by ≥ t: the first `BFH_CASE_LAW` without (a) and (b), the second `ESTG_6F` with both; every amount of both allocations, of §59A's components and of the tax-year view identical, and the two components' flags identical.
2. Domain: the regime by date on both sides of the boundary (2026-12-22, 2026-12-23) and at 1900-01-01; (a) per method; (b) at exactly t and just below, both directions, `buildingAmount` = 0, another comparison method, a closed §58T warning.
3. API: `allocationRegime` on §27.1's single read, list, create and confirm answers and on §27.3's create and history; the flags on §27.3's answers and in `export.json` (test 6), on no AfA answer.
4. Isolation: §59A's component and the tax-year view of the `ESTG_6F` case carry no new code (the component's flags equal the `BFH_CASE_LAW` case's).
5. Frozen rules: both pins; counter-checks (regime, `effectiveFrom`, `legalBasis` move the hash; `effectiveTo` of `@2` does not).
6. Export (§58S): `export.json` of the `ESTG_6F` case carries `allocationRegime` on the Acquisition and the allocation and the hints in the allocation's `flags`; of the `BFH_CASE_LAW` case, `allocationRegime` only; the CSV export unchanged.

#### Mutations

Each applied alone must turn a test red:

1. the regime selected on `economicTransferDate` instead of `contractDate`;
2. the boundary moved by a day (`@2` from 2026-12-22, or `@1` to 2026-12-23);
3. (a) raised for `BMF_TOOL` instead of `PURCHASE_CONTRACT`;
4. (b) raised for a comparison of any method;
5. (b) raised under `BFH_CASE_LAW`;
6. the hints raised through `plausibilityFlags` (they reach the component);
7. a hint with `level` `OPEN`;
8. the hints left out of the allocation DTO that `export.json` uses (computed only in §27.3's route handler).

#### Migration

None (derived on read; no column).

#### Release note

With the code, one line under "Added" in `CHANGELOG.md`: DE zeigt am Erwerb und an der Aufteilung, ob § 6f EStG gilt (Kaufvertrag ab dem 23.12.2026), und gibt bei solchen Erwerben zwei Hinweise; keine Zahl ändert sich.

#### Open questions (decided below)

1. **Name and form of the regime rule.**
   - **Proposal:** `DE_LAND_BUILDING_ALLOCATION_REGIME` with two versions selected on `contractDate` (`@1` `BFH_CASE_LAW` to 2026-12-22, `@2` `ESTG_6F` from 2026-12-23), as rule 1. The registry's own date selection carries the boundary, as for every rule; a later change of the law is a `@3` from its day.
   - **Alternative:** one version `@1` with a parameter `estg6fFirstContractDate: "2026-12-23"` and the comparison in code. One pin instead of two, but the boundary is a parameter read by hand, not the registry's selection.
2. **Where the hints appear.**
   - **Proposal:** only on §27.3's allocation DTO (rule 4), and so also in §58S's `export.json`; not on §59A's component, not in the tax-year view, not in a recorded version. Finality and every AfA answer stay unchanged.
   - **Alternative:** also on §59A's component as informative codes (`INFORMATIVE_CODES`), so the tax-year view lists them under `review.info`. Visible where the AfA is read, but every AfA answer of an `ESTG_6F` case changes (additively), and a recorded version's flags with it.
3. **Codes and German texts** (they go into `ui-guide.md` later, with the owner's go).
   - **Proposal:** `ALLOCATION_CONTRACT_SPLIT_ESTG_6F` and `ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F` with the texts of rule 3. Text (a) ends with „DE prüft das nicht.“; text (b) states § 6f Abs. 3 Satz 2 and 3 as the law says them.
   - **Alternative:** the owner's wording of rule 3 of his decision without the added sentences, or other wording he gives.
4. **(b) for a contract split.** Whether § 6f Abs. 3 Satz 3 (the appraisal) applies when the allocation is the contract's own split (Abs. 1) and only deviates from the Arbeitshilfe is the advisor question of `beratungsfragen.md` §2.
   - **Proposal:** show (b) for every method as rule 3, beside (a) for a contract split; the text states the law and does not say that the contract split needs an appraisal.
   - **Alternative:** no (b) for `method` `PURCHASE_CONTRACT` until the advisor answers; only (a).
5. **`APPRAISAL`: two fields or `sourceReferences`.**
   - **Proposal (the owner's inclination):** `sourceReferences` for now (rule 5); fields only when the professional says DE should check the evidence.
   - **Alternative:** two optional fields on an `APPRAISAL` allocation or comparison: `onSiteInspection` (boolean) and `expertQualification` (`PUBLICLY_APPOINTED` | `ISO_17024_CERTIFIED` | `OTHER`), stored, not checked; a migration.
6. **The backlog item.**
   - **Proposal:** a new row VC-X-123 (the next free number; VC-X-121 and VC-X-122 are taken by the open #579); VC-X-99's row says P3 is specified there. The code PR closes it.
   - **Alternative:** keep it under VC-X-99 P3.

#### Decided (Entscheidung des Projektinhabers, 2026-12-23)

Questions 1–6 as proposed. The project owner:

> **#581 (§ 6f, VC-X-123), die sechs Fragen, alle wie vorgeschlagen:**
>
> 1. **Regelform:** `DE_LAND_BUILDING_ALLOCATION_REGIME` mit `@1` `BFH_CASE_LAW` bis 22.12.2026 und `@2` `ESTG_6F` ab 23.12.2026, Auswahl nach `contractDate`. In der Spec ausdrücklich: Die Auswahl läuft über das Vertragsdatum, nicht über das Steuerjahr oder `effectiveDate` der Aufteilung; beide Versionen gepinnt.
> 2. **Hinweise nur an §27.3** und damit im Export, nicht an der AfA-Komponente, nicht in der Steuerjahressicht. Die Begründung mit `plausibilityFlags` und der Jahresendgültigkeit ist richtig.
> 3. **Codes und Texte** wie in Regel 3. **Go für die beiden deutschen Texte** in der Fassung von 4b7b8df, einschließlich „DE prüft das nicht.“
> 4. **Hinweis (b) bei jeder Methode**, auch `PURCHASE_CONTRACT`, neutral formuliert. Die Frage, ob bei vertraglicher Aufteilung ein Gutachten nötig ist, liegt bei der Fachperson; bis dahin informiert DE und wertet nicht.
> 5. **`APPRAISAL`:** vorerst `sourceReferences`, keine Felder, keine Migration.
> 6. **Backlog:** neue Zeile VC-X-123; VC-X-99 P3 verweist darauf.
>
> Merge von #581 nach „Gut zum Merge“ auf dem Stand mit den eingetragenen Entscheidungen. Der Code-PR zu VC-X-123 bekommt ein eigenes Go; er reiht sich hinter den drei Cockpit-PRs ein, es sei denn, die Coding-Session arbeitet Backend und Cockpit getrennt, dann darf er parallel laufen.

So: rule 1 selects on `contractDate` only, both versions pinned (stated in rule 1); the hints stay on §27.3's allocation DTO and `export.json` (rule 4); the texts of rule 3 are the version of 4b7b8df; (b) for every method (rule 3, edge case 3); evidence of an appraisal in `sourceReferences` (rule 5); the backlog rows are in place. The code PR starts only with its own go.
