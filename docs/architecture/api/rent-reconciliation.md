# Rent reconciliation and MRE write-back

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§37](#37-rent-reconciliation-api) | Rent Reconciliation API |
| [§38](#38-rent-match-suggestion) | Rent Match Suggestion |
| [§39](#39-confirm-rent-reconciliation) | Confirm Rent Reconciliation |
| [§40](#40-mre-rent-write-back) | MRE Rent Write-Back |

---

# 37. Rent Reconciliation API

Decisions: `docs/development/phase-4-plan.md` (P4-D1…D8). Data: data-model §18A. Items: backlog §3c. The route list below is refined by those items' spec PRs.

### Queries

```text
GET /api/v1/rent-reconciliations                                    (VC-4-01, §37.1)
GET /api/v1/rent-reconciliations/{id}                               (VC-4-01, §37.1; ?checkMre=true VC-4-04, §37.4)
GET /api/v1/rent-reconciliations/suggestions                        (VC-4-03, §37.3: ?status=SUGGESTED)
GET /api/v1/rent-reconciliations/terms/{mreTenantId}/{mreRentTerm}  (VC-4-02, §37.2)
GET /api/v1/rent-reconciliations/tenants                            (VC-X-72, §37.7)
GET /api/v1/rent-reconciliations/terms/{mreTenantId}?from=&to=      (VC-X-72, §37.7)
GET /api/v1/rent-reconciliations/months/{month}                     (VC-X-86, §37.8)
GET /api/v1/rent-reconciliations/tenants/{mreTenantId}/history     (VC-X-97, §37.10)
GET /api/v1/transactions/{transactionId}/rent-reconciliations       (VC-4-02, §37.2)
```

### Commands

```text
POST /api/v1/rent-reconciliations                                   (VC-4-01, §37.1: manual match)
POST /api/v1/rent-reconciliations/{id}/release                      (VC-4-01, §37.1)
POST /api/v1/rent-reconciliations/suggest                           (VC-4-03, §37.3)
POST /api/v1/rent-reconciliations/{id}/confirm                      (VC-4-03, §37.3)
POST /api/v1/rent-reconciliations/{id}/reject                       (VC-4-03, §37.3)
POST /api/v1/rent-reconciliations/{id}/write-back-to-mre            (VC-4-04, §37.4)
POST /api/v1/rent-reconciliations/{id}/remove-from-mre              (VC-4-05, §37.5)
POST /api/v1/rent-reconciliations/{id}/acknowledge-return           (VC-X-137, §37.15)
```

## 37.1 Manual match, read, list, release (VC-4-01, implemented: migration 0030)

Decisions P4-D1, P4-D2, P4-D3 and P4-D7 (release and the correction rule) of `docs/development/phase-4-plan.md`. A `RentPaymentReconciliation` links counted rent cash of one DE Transaction to one MRE rent term (ADR-004A). It never creates or changes a Transaction, and it never changes MRE: write-back is VC-4-04.

- **Domain owner:** Integration / Financial Ledger. **Authorization:** as §19.1. The reconciliation, its Transaction and the MRE Tenant belong to the caller's Realm. Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`).
- **Status (P4-D2):**
  - `CONFIRMED` → `RELEASED` (here; final);
  - `SUGGESTED` → `CONFIRMED` | `REJECTED` comes with VC-4-03. In VC-4-01 a reconciliation is created `CONFIRMED` by a human and never `SUGGESTED`.
- **Fixed after creation:** Realm, `transactionId`, `mreTenantId`, `mreRentTerm`, `matchedAmount`, `notes`. A wrong match is released and matched again.
- **Response:**
  - `reconciliationId`, `mreRealmId`, `status`;
  - `transactionId`, `mreTenantId`, `mreRentTerm`;
  - `matchedAmount` (Money as §31);
  - `confidence`, `suggestionReason` (`null` until VC-4-03);
  - `suggestionHint`, `olderOpenTerm`: `OLDER_TERM_OPEN` and the older open term's key on a suggestion capped by §37.14 rule 3, else both `null` (VC-X-136);
  - `confirmedAt`, `confirmedBy` (the acting MRE user's email);
  - `releasedAt`, `releasedBy`, `releaseReason` (`null` unless `RELEASED`);
  - `notes`;
  - `mreWriteBackState`: `NOT_WRITTEN` in VC-4-01. VC-4-04 adds the other states and their fields (P4-D6);
  - `createdAt`, `version`.
  - Single-reconciliation responses carry `ETag: "<version>"` (§16.1).
  - `GET /rent-reconciliations/{id}` and `POST …/{id}/acknowledge-return` also carry `returnHint`: `null`, or `{ reconciliationId, returnTransactionId, returnBookingDate }` of a returned rent ([§37.15](#3715-a-returned-rent-the-hint-miete-zurückgebucht-zuordnung-prüfen-vc-x-137-implemented-migration-0089), VC-X-137). The list, the suggestion run and the other commands do not carry it.

### The cash rules (P4-D3)

- **Counted:** the Transaction is `CONFIRMED` or `RECONCILED`, and not a reversal (§35.3's "current").
- **`INFLOW`.**
- **Rent cash** = the sum of its splits with category `RENT_BASE`, `RENT_OPERATING_COST_ADVANCE` or `RENT_OPERATING_COST_SETTLEMENT`. A counted Transaction's splits are frozen (§34.2), so its rent cash never changes.
- **Available** = rent cash − Σ `matchedAmount` of its `CONFIRMED` reconciliations. The two Transaction lists carry it per item as `rentAllocation.freeAmount` (§30.1A, VC-X-81) for a counted `INFLOW` Transaction with rent cash > 0; for any other item `rentAllocation` is `null`.
- **At most one `CONFIRMED` reconciliation per Transaction, `mreTenantId` and `mreRentTerm`.** Several Transactions may match one term (a rent paid in two transfers), and one Transaction may match several terms (two months in one transfer, BR-RENT-008), each with its own `matchedAmount`.

### `POST /api/v1/rent-reconciliations`

- **Body** (strict; unknown keys `400`):
  - `transactionId` (UUID, required);
  - `mreTenantId` (required): an MRE id, `^[0-9a-f]{24}$` as §20.1;
  - `mreRentTerm` (required): MRE's term key `YYYYMMDDHH` as a 10-digit string. Its date must exist and its hour be `00`–`23` (`400 INVALID_TERM`). MRE's monthly terms end in `0100`, but other frequencies exist, so DE checks only the form and leaves the rest to MRE;
  - `matchedAmount` (Money as §31, required): **> 0** (`400 NOT_POSITIVE`), EUR;
  - `notes` (optional, trimmed, ≤ 2000).
- **Order of checks:**
  1. `400`;
  2. the Transaction unknown or foreign → `404` (`details.transactionId`);
  3. the Transaction not counted → `409 CONFLICT` with `reason = "TRANSACTION_NOT_COUNTED"` and `details.status`, `details.correctionRole`;
  4. `OUTFLOW` → `422 TRANSACTION_NOT_INFLOW`;
  5. no rent cash (no split in the rent categories) → `422 NO_RENT_CASH`;
  6. a `CONFIRMED` reconciliation for the same Transaction and term exists → `409 CONFLICT` with `reason = "ALREADY_MATCHED"` and `details.reconciliationId`;
  7. `matchedAmount` > available → `409 CONFLICT` with `reason = "RENT_CASH_EXCEEDED"` and `details.rentCash`, `details.available`;
  8. **the MRE term**, read live with the caller's token (`GET /rents/tenant/:id/:term`, P4-D1):
     - the Tenant or the term unknown in the Realm (MRE `404`) → `422 MRE_RENT_TERM_NOT_FOUND` with `details.mreTenantId`, `details.mreRentTerm`. At the baseline MRE also answers `404` when its own database read fails (`_findOccupants(...).catch(logger.error)` in `_rentOfOccupant`), so the code means "MRE did not return this term", and the message says so (review on #76);
     - MRE refuses the token → `401`, refuses the caller → `403`, as the access guard (§47.1 of mre-integration);
     - MRE unavailable, or an unexpected answer → `503 EXTERNAL_SYSTEM_ERROR`, as every other MRE call (§20.1, §23.1). Nothing is written (BR-MRE-004: only the match waits, the ledger stays available).
- **Where the MRE read sits:** checks 2–7 are read first in one snapshot, so a request DE refuses anyway never calls MRE. The MRE read then runs **outside** any database transaction (P4-D8). The write transaction repeats checks 2–7 under its locks, so a change in between answers as above.
- **Success:** `201` with the reconciliation (`status = CONFIRMED`, `confirmedAt`, `confirmedBy`, `mreWriteBackState = NOT_WRITTEN`, `version = 1`).
  - AuditRecord `CONFIRMED` with the Transaction, the Tenant, the term, `matchedAmount` and `manual = true`.
  - Only ids are stored and audited. The MRE answer is parsed to the term's existence and not kept; the Tenant's name and contact data never leave the client (mre-integration §20.1).
- **Idempotency (§15):** `Idempotency-Key` with scope `rent-reconciliation.create`, fingerprint of the normalized body. A replay answers `201` with the recorded body and `Idempotent-Replayed: true`, without an MRE call; the same key with another payload is `409`.
- **Locks (P4-D8):** the Transaction row first, written with P3-D8's no-op `UPDATE ledger_transaction SET version = version` (0013 allows it on a confirmed row), then the Transaction's `CONFIRMED` reconciliations are read. Nothing else is locked.

### `POST /api/v1/rent-reconciliations/{reconciliationId}/release`

- **Body:** `{ "reason": "..." }` (required, trimmed, 1–500).
- **Order of checks:**
  1. `400`;
  2. unknown or foreign → `404`;
  3. `RELEASED` → `200` no-op keeping the first reason and time, answered regardless of `If-Match` (as §41.1's void);
  4. `SUGGESTED` or `REJECTED` → `409 CONFLICT` with `reason = "NOT_RELEASABLE"` and `details.status`;
  5. `If-Match` → `412`.
- **Success:** `200` with the reconciliation (`status = RELEASED`, `releasedAt`, `releasedBy`, `releaseReason`, `version` + 1); AuditRecord `RELEASED` with the reason and `matchedAmount`. Its cash is available again.
- **DE-only (P4-D7):** release never calls MRE, so it works during an MRE outage. Its effect on a reconciliation already written back (`REMOVAL_REQUIRED`) and the refusal while a write-back runs come with VC-4-04; in VC-4-01 nothing is written back.
- **Locks:** the Transaction row first, as on create, then the reconciliation `FOR UPDATE`. A release and a create on the same Transaction serialise on it.

### Reads

- `GET /rent-reconciliations/{reconciliationId}`: one reconciliation with `ETag`.
- `GET /rent-reconciliations`: `{ items, page, pageSize, total }` (§11), newest `createdAt` first, then `reconciliationId`; count and page in one snapshot.
  - Filters, all optional and combined with AND: `status` (a comma-separated list, any of them), `mreWriteBackState` (a comma-separated list of §37.4/§37.5's write-back states, any of them; VC-X-87, "Amendment: the filter `mreWriteBackState`" below), `transactionId`, `mreTenantId`, `mreRentTerm`.
  - `page` from 1, `pageSize` 1–200 (default 50); unknown parameters are `400`. An unknown or foreign `transactionId` filter is an empty page, not `404`, as a read filter (§30.1).
  - `…/suggestions` of the route list above is `?status=SUGGESTED` (VC-4-03) and gets no route of its own.
- Reads never call MRE. The coverage of a term and of a Transaction (P4-D5) is VC-4-02 (§37.2).

### Corrections of a matched Transaction (P4-D7)

- **`POST /transactions/{id}/correct` (§35) and `…/reverse` (§35.9)** gain a refusal right after `NOT_CORRECTABLE`: the Transaction has a `CONFIRMED` reconciliation → `409 CONFLICT` with `reason = "TRANSACTION_RENT_RECONCILED"` and `details.reconciliationIds` (in id order). The user releases first; the match then never points at cash that no longer counts (ADR-004A).
- **`RECONCILED` (§35.4) is unchanged:** rent reconciliation never sets it (P4-D3), so correcting a `RECONCILED` Transaction stays `NOT_CORRECTABLE` until a later item gives that status a meaning.
- A replacement can be matched again after its release. Nothing is carried over: the original's reconciliations stay `RELEASED`.

### In the database (migration 0030)

- **`rent_payment_reconciliation`:**
  - `id uuid`, `mre_realm_id text`, `status text` in (`SUGGESTED`, `CONFIRMED`, `REJECTED`, `RELEASED`);
  - `transaction_id uuid` with a composite foreign key `(transaction_id, mre_realm_id)` to `ledger_transaction`;
  - `mre_tenant_id text` (`^[0-9a-f]{24}$`), `mre_rent_term text` (`^[0-9]{10}$`);
  - `matched_amount numeric` (scale ≤ 2, > 0, < 1e18, as the ledger) and `currency text = 'EUR'`;
  - `confidence`, `suggestion_reason` (VC-4-03; `NULL` here);
  - `confirmed_at`, `confirmed_by`, `released_at`, `released_by`, `release_reason` (1–500), `notes` (≤ 2000);
  - `mre_write_back_state text` with `CHECK (mre_write_back_state = 'NOT_WRITTEN')`, which VC-4-04 widens;
  - `created_at`, `created_by`, `version`.
- **CHECKs:**
  - `(status IN ('CONFIRMED', 'RELEASED')) = (confirmed_at IS NOT NULL)`, the same for `confirmed_by`;
  - `(status = 'RELEASED') = (released_at IS NOT NULL)`, the same for `released_by` and `release_reason`.
- **Partial unique index** `(transaction_id, mre_tenant_id, mre_rent_term) WHERE status = 'CONFIRMED'`. Under it two concurrent creates of the same match cannot both commit; the repository answers the loser `ALREADY_MATCHED` (`ON CONFLICT … DO NOTHING` and a re-read).
- **`rent_payment_reconciliation_frozen`** (before update): the fixed fields above never change; the status steps are only `SUGGESTED` → `CONFIRMED` | `REJECTED` and `CONFIRMED` → `RELEASED`, each raising `version` by one. No `DELETE` (a trigger refuses it).
- **`rent_payment_reconciliation_cash`** (before insert, and before update when `NEW.status = 'CONFIRMED'` and `OLD.status <> 'CONFIRMED'`):
  - an insert is only `SUGGESTED` or `CONFIRMED` with `version = 1`, as `loan_initial` (0024). `REJECTED` and `RELEASED` are reached only by the steps, so no row is born past the cash guard or with another version (review on #77);
  - writes the Transaction row first (the no-op of P3-D8, `RETURNING status, direction, correction_role`), so every confirm serialises on the Transaction;
  - refuses a Transaction not counted (`TRANSACTION_NOT_COUNTED`), not `INFLOW` (`TRANSACTION_NOT_INFLOW`), or without rent cash (`NO_RENT_CASH`);
  - refuses when the sum of `matched_amount` over the Transaction's `CONFIRMED` reconciliations plus this one exceeds its rent cash (`RENT_CASH_EXCEEDED`). The guard re-reads both sums after the Transaction write, so under READ COMMITTED it sees every confirm that committed before it.
- **`ledger_transaction_rent_reconciled`** (before update of `status` on `ledger_transaction`, when it becomes `CORRECTED`): refuses while a `CONFIRMED` reconciliation names the Transaction (`TRANSACTION_RENT_RECONCILED`). The correction path holds the Transaction `FOR UPDATE` (§35.5), so this guard and the cash guard serialise on the same row.
- Not in the database: the MRE check (P4-D1), the order of checks, and the reads.

### Concurrency (RC and RR, each with a counter-check)

- **Two creates on the same Transaction** (different terms) whose amounts together exceed the rent cash: they serialise on the Transaction row. Under READ COMMITTED the second sees the first and answers `RENT_CASH_EXCEEDED`; under REPEATABLE READ it fails to serialise (`40001`). Counter-check: the guard's Transaction write → `FOR SHARE` lets both commit under RR.
- **Two creates of the same match:** the partial unique index; the loser answers `ALREADY_MATCHED`.
- **Create against a correction:** a create that waited sees `CORRECTED` (`TRANSACTION_NOT_COUNTED`) under RC, or fails with `40001` under RR; a correction that waited sees the reconciliation and answers `TRANSACTION_RENT_RECONCILED`, or fails with `40001`.
- **Release against a create:** after the release commits, its cash is available to a create that waited (RC).

### Tests (VC-4-01)

- **Domain:** the cash rules (counted, `INFLOW`, rent categories, available with released ones not counting); the term key's form; the order of checks.
- **Repository:**
  - Realm isolation (a Transaction of another Realm is `404`);
  - each refusal of the cash rules, with a reversal, a `CORRECTED` original, an unconfirmed Transaction, an `OUTFLOW`, and a Transaction whose only split is `INSURANCE`;
  - one Transaction over two terms; two Transactions over one term; a release making cash available again;
  - the AuditRecords `CONFIRMED` and `RELEASED`.
- **The correction rule:** `correct` and `reverse` refused while `CONFIRMED`, allowed after release, each through the API and past the repository; counter-check: the trigger dropped turns the past-the-repository test red.
- **Concurrency** as above, under RC and RR, each with its counter-check.
- **Schema past the repository**, each with a counter-check: every CHECK; the frozen fields and status steps; `DELETE`; the cash guard's four refusals; the unique index.
- **MRE client:** `rentTermExists(token, realm, tenantId, term)` parsed to existence only (the term key must come back); MRE `404` → not found, `401` / `403` / other as the existing client. The fake MRE gains Tenants with rent terms (the term read only; the PATCH is VC-4-04). `mre.contract.test.ts` pins the term read against the baseline: a known term, an unknown term and an unknown Tenant are `404`.
- **API:** every `400` code above; the error mapping (`422 MRE_RENT_TERM_NOT_FOUND`, `503 EXTERNAL_SYSTEM_ERROR`, nothing written on either, end to end against the fake MRE); idempotent replay and a refusal without an MRE call; release no-op, `412`, `NOT_RELEASABLE`; the list filters and order; Realm isolation end to end.

### Amendment: the filter `mreWriteBackState` (VC-X-87, implemented: no migration)

**Status:** **implemented** (VC-X-87, issue #439; no migration, no new route). Specified and implemented in one pull request by the owner's decision of 2026-12-10 ("The decided basis (verbatim)"), which settles the questions a separate spec pull request would have asked; the one interpretation it leaves open is listed under "Open questions" with its proposal, which the code follows until the owner decides otherwise.

**What it amends:** the list read `GET /rent-reconciliations` of "Reads" above gains one optional filter. **Unchanged guarantees:** the answer's shape and order, paging and `total` in one snapshot, Realm isolation, the other filters, every status and write-back state and their steps (§37.4, §37.5), and every command. Reads still never call MRE.

**The decided basis (verbatim):** „**#439, offene Aufgaben auf der Übersicht:** nur Lese-Zugriffe, nichts wird ausgelöst. Drei Zähler aus `total` der vorhandenen Listen: Importe mit `status=NEEDS_REVIEW`, Buchungen mit `reviewable=true`, Mietzuordnungen `status=CONFIRMED` ohne Übertragung. Für den dritten fehlt ein Filter: Dafür ein kleiner Spec-Zusatz in §37.1, Filter `mreWriteBackState` als Komma-Liste auf `GET /rent-reconciliations`, nach dem Muster von §58W. Keine neue Route, keine Migration. Jeder Eintrag verlinkt die Liste mit genau diesem Filter in der URL. Leerstand: „Keine offenen Aufgaben“ mit Datum des Abrufs (§3.3: Ladezeitpunkt beschriften).“ (Entscheidung des Projektinhabers, 2026-12-10.)

**As the code stood (main `502ea3d`):** `listQuery` in `services/de-backend/src/api/rent-reconciliations.ts` read `status` (a comma list parsed into an array of `RECONCILIATION_STATUSES`), `transactionId`, `mreTenantId`, `mreRentTerm` and the paging; `ReconciliationFilter` (`domains/rent-reconciliation/reconciliation.ts`) and the repository's `list` had no write-back state. The column `mre_write_back_state` holds the eight states of `WRITE_BACK_STATES` (migrations 0032, 0033).

**The rule:**

1. `mreWriteBackState` (optional): a comma-separated list of `NOT_WRITTEN`, `PENDING`, `WRITTEN`, `FAILED`, `REMOVAL_REQUIRED`, `REMOVING`, `REMOVED`, `REMOVAL_FAILED`; a reconciliation matches when its state is any of them. Combined with every other filter by AND.
2. Parsed exactly as `status` on the same route (§58W's pattern): an unknown value, an empty value, an empty element (`NOT_WRITTEN,`), another case (`failed`) or a space in the list is `400 VALIDATION_ERROR` with `{ "field": "mreWriteBackState", "code": "INVALID_FORMAT" }` (the plain name, §58W rule 7; since VC-X-117 (api-design.md §90A) `INVALID_ENUM`); the key given twice is refused as every repeated key (§58W decision 5). A value repeated inside the list (`FAILED,FAILED`) is accepted and means the same as once, as for `status`.
3. **„Ohne Übertragung“ (#439):** the overview counts `status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,FAILED` — a confirmed match whose payment is not in MRE: never written (`NOT_WRITTEN`, which is also the return of a not-round-trippable attempt, §37.4) or failed (`FAILED`, retried by the same command). Not counted: `PENDING` (an attempt runs; open question 1), `WRITTEN` (done), and the states that exist only on `RELEASED` (§37.5). The filter itself takes any list; the choice of these two states is the cockpit's.

**Edge cases:** a state no row has is an empty page (`total = 0`), not `404`; with `status=RELEASED&mreWriteBackState=NOT_WRITTEN` the released matches never written back are listed (`NOT_WRITTEN` exists on both statuses); another Realm's rows are never counted.

**Effect on existing clients and tests:** none; a request without the parameter answers as before. The route inventory is unchanged (177 routes). §58W's parameter catalogue names the parameter on `/rent-reconciliations`.

**Migration:** none.

**Open questions:**

1. **An expired `PENDING`.** A `PENDING` whose lease has expired is an abandoned attempt: the next write-back claims it again or fails it (`LEASE_EXPIRED`, §37.4), but until then it reads `PENDING`. **Proposal (built):** not counted as „ohne Übertragung“ — the conservative reading of the decision's „ohne Übertragung“: a running attempt may still reach MRE, and the list cannot tell a live lease from an expired one without a filter on `mreWriteBackLeaseUntil`. **Alternatives:** (a) count every `PENDING` (`NOT_WRITTEN,PENDING,FAILED`): an attempt that is running for seconds shows as a task; (b) a further filter for an expired lease (a spec change of its own).

### As implemented (VC-X-87)

1. **API:** `listQuery` gains `mreWriteBackState`, parsed by the same transform as `status` (split on `,`, each an element of `WRITE_BACK_STATES`, at least one); `ReconciliationFilter.mreWriteBackState`; the repository adds `mre_write_back_state IN (…)` to the count and the page of the one snapshot.
2. **Cockpit (#439):** „Offene Aufgaben“ on the overview reads `GET /imports?page=1&pageSize=1&status=NEEDS_REVIEW` (§32.6), `GET /transactions?reviewable=true&page=1&pageSize=1` (§30.1) and `GET /rent-reconciliations?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,FAILED&page=1&pageSize=1` and shows `total` of each; each entry links its list with exactly that filter (`…/import?status=NEEDS_REVIEW`, `…/buchungen?reviewable=true`, `…/mietabgleich?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED`). The rent list reads `mreWriteBackState` from its URL (a list with a state the client does not know is no filter) and sends it; the import and transaction lists already read `status=NEEDS_REVIEW` and `reviewable=true` from theirs. No command is sent by opening the overview. `BACKEND_PIN` moves to the backend commit of this filter (the query the cockpit sends changed; the route inventory did not). **Fourth count** (Entscheidung des Projektinhabers, 2026-12-12, zu #445 Frage 2: „vierter Zähler „Zahlung aus MRE zu entfernen“, eigener kleiner PR, Link `status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED,REMOVAL_FAILED`, Backend unverändert“): the overview also reads `GET /rent-reconciliations?status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED,REMOVAL_FAILED&page=1&pageSize=1` and links `…/mietabgleich?status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED%2CREMOVAL_FAILED`; the filter was already in this route, so the backend is unchanged and the fourth count moves no pin. Not counted: `REMOVING` (an attempt runs), the same open question 1 as `PENDING` for the third count (an expired lease on either state hangs invisibly; backlog VC-X-96).
3. **Tests:** `api/rent-reconciliations.test.ts` (the list passes the filter; every state accepted; a value twice in the list accepted; unknown, empty, an empty element, lower case and a space refused with `INVALID_FORMAT` on `mreWriteBackState`, since VC-X-117 (api-design.md §90A) `INVALID_ENUM`; the key twice refused; no command called on a refusal); `api/query-parameters-rules.test.ts` (the comma list named without an index, §58W rule 7); `infrastructure/postgres/rent-write-back-store.test.ts` (against PostgreSQL: rows in `NOT_WRITTEN`, `PENDING`, `WRITTEN`, `FAILED`, `REMOVAL_REQUIRED` and a released `NOT_WRITTEN`; each state alone, the pair with and without `status=CONFIRMED`, a state no row has, `total` with `pageSize=1`, Realm isolation); in the cockpit `api/open-tasks.test.ts`, `durchstich/durchstich-offene-aufgaben.test.tsx` and a step of the browser walk (`e2e/durchstich.spec.ts`).
4. **Mutations** (each applied alone and restored byte for byte, each turned a test red; the table is in the pull request): backend — the repository's `IN` dropped; the filter applied to `status` instead; the parameter left out of the query schema; any string accepted as a state; the values trimmed and upper-cased; cockpit — `PENDING` counted too; the rent list ignoring `mreWriteBackState` in its URL; the rent link and the transaction link without their filter; „Keine offenen Aufgaben“ although a read failed; one failed read hiding the other counts; no time of the reads; an answer outside the filter counted; `pageSize` 50 instead of 1; a count read sent as a `POST`.
5. **No deviation** from the decision.

## 37.2 Coverage reads: per term and per Transaction (VC-4-02, implemented)

Decision P4-D5 of `docs/development/phase-4-plan.md`, BR-RENT-006/007. Two derived reads that show MRE's operational state and DE's cash **next to each other, never merged** (ADR-004A, the Phase-4 exit's "distinct records"). Nothing is stored; a read never writes, in DE or in MRE.

- **Domain owner:** Integration / Financial Ledger. **Authorization:** as §37.1. Reads use one `REPEATABLE READ READ ONLY` snapshot for the DE side; the MRE read runs outside it (P4-D8).

### `GET /api/v1/rent-reconciliations/terms/{mreTenantId}/{mreRentTerm}`

- **Path:** `mreTenantId` as §37.1 (`^[0-9a-f]{24}$`), `mreRentTerm` a term key (`400 INVALID_TERM` as §37.1). No query parameters (`400`).
- **DE side** (from DE alone, always answered): every reconciliation of the Realm for this Tenant and term, in `createdAt` order, each as §37.1's response; `matchedTotal` = Σ `matchedAmount` of the `CONFIRMED` ones (Money, `0.00` when none). A term without any reconciliation is not `404`: its DE side is empty.
- **MRE side**, read live with the caller's token (`GET /rents/tenant/:id/:term`, as §37.1):
  - `mreStatus`:
    - `AVAILABLE`: `mre` = `{ amountDue, payments }`;
    - `NOT_RETURNED`: MRE answered `404` (an unknown or deleted Tenant or term, or MRE's swallowed database error, §37.1); `mre` = `null`;
    - `UNAVAILABLE`: MRE down or an unexpected answer; `mre` = `null`. The DE side is still answered (BR-MRE-004): an outage never hides DE's matches. A refused token or caller is still `401` / `403` (§37.1): access is not degraded silently.
  - `amountDue`: MRE's amount due for the term **without** the carried balance (`totalWithoutBalanceAmount`, P4-D4), as Money.
  - `payments`: MRE's own payment records of the term, each `{ date, amount, type, reference }` in MRE's order. `date` is converted from MRE's `DD/MM/YYYY` to a business date, `null` when it does not parse; `description` is not read (MRE's own form drops it, P4-D6's MRE facts). They are **MRE settlement, not cash** (BR-RENT-001) and never enter `matchedTotal` or the coverage.
  - **MRE amounts are floats.** Every **finite** amount is taken exactly from its shortest round-trip decimal text, **exponent notation included**, and rounded half-up to the cent, the precision MRE's own UI shows. Only a non-finite amount or one outside Money's range (§31) is an unexpected answer (`UNAVAILABLE`).
    - Exponent notation is a real answer at the baseline (review on #78): `totalWithoutBalanceAmount` is `grandTotal − balance`, where `grandTotal` is rounded to the cent (`7_total.js`) but the carried `balance` is not (`5_balance.js`). A term whose own amount is 0 with a balance that is no exact cent float gives e.g. `2.831068712794149e-15`, which is `0.00` due, not an outage.
    - Unlike the cached `surface` (mre-integration §21.1), where leaving a malformed value out is enough, an amount due cannot be left out: the coverage needs it.
    - A negative half cent rounds away from zero (`-0.005` → `-0.01`, decimal.js' HALF_UP), and a rounded negative zero is `0.00`, never `-0.00` (review on #78).
  - The Tenant's name and contact data are not read (mre-integration §20.1); the client parses the term to these fields only.
- **`coverage`** (derived, BR-RENT-006/007), from `matchedTotal` against `amountDue`; `null` unless `mreStatus = AVAILABLE`:
  - `UNMATCHED`: `matchedTotal` = 0 and `amountDue` > 0;
  - `PARTIALLY_MATCHED`: 0 < `matchedTotal` < `amountDue`;
  - `MATCHED`: `matchedTotal` = `amountDue` (also 0 = 0);
  - `OVERPAID`: `matchedTotal` > `amountDue`;
  - `openAmount` = `amountDue` − `matchedTotal`, signed (negative when overpaid). The overpaid rest stays visible until its meaning is decided (BR-RENT-007); nothing is carried to another term.
- **Response:** `{ mreTenantId, mreRentTerm, reconciliations, matchedTotal, mreStatus, mre, coverage, openAmount }`.
- **Realm isolation:** the DE side is filtered to the caller's Realm; the MRE read carries the caller's Realm in `organizationid`, so another Realm's Tenant is `NOT_RETURNED`.

### `GET /api/v1/transactions/{transactionId}/rent-reconciliations`

- **Path:** a Transaction id (`400` malformed). No query parameters.
- Unknown or foreign Transaction → `404` (`details.transactionId`), as §30.1. Never calls MRE.
- **Response:**
  - `transactionId`, `status`, `direction`, `correctionRole`;
  - `counted`: the cash rules' "counted" (§37.1: `CONFIRMED` or `RECONCILED`, not a reversal);
  - `rentCash`: Σ of its `RENT_*` splits (Money), `null` without one;
  - `matchedTotal`: Σ `matchedAmount` of its `CONFIRMED` reconciliations (Money, `0.00` when none);
  - `available`: `rentCash` − `matchedTotal` when `counted` and `rentCash` ≠ `null`, else `null` (cash that is not counted is not available to match);
  - `reconciliations`: every reconciliation of the Transaction, any status, in `createdAt` order, each as §37.1's response.
- A Transaction that is not rent (no `RENT_*` split) answers with `rentCash = null` and its (empty) list, not `404`: the read describes, the match refuses (§37.1).
- The rest after the matches (`available` > 0) stays visible: it is the "unresolved" part of BR-RENT-007 until it is matched or its meaning is decided.
- **The Buchungsliste uses these definitions** (§30.1A, #381 part 2, VC-X-81, implemented): its `rentAllocation` carries `rentAmount` = `rentCash`, `allocatedAmount` = `matchedTotal` and `freeAmount` = `available`, computed by the same rule, for a counted `INFLOW` Transaction with rent cash (else `null`). So „Davon bestätigt zugeordnet“ and „Noch frei“ in the detail and the badge in the list agree.

### In the code

- **Domain:** `coverageOf(amountDue, matchedTotal)` → `{ coverage, openAmount }`; the cash view of §37.1 (`MatchCash`, `availableOf`) reused for the Transaction read.
- **MRE client:** `readRentTerm(token, realm, tenantId, term)` → `{ amountDue, payments }` or `undefined` on `404`; `rentTermExists` (§37.1) becomes `readRentTerm(…) !== undefined`, so both parse one shape. The manual match therefore also answers `503` when the term's amount due or a payment amount is malformed, not only the coverage read `UNAVAILABLE`. That cannot happen at the baseline, whose `update` keeps only `Number(amount) > 0` payments and whose totals are numbers (review on #79). The fake MRE gains `totalWithoutBalanceAmount` and payments per term; `mre.contract.test.ts` pins both fields against the baseline (a Tenant with rent 800: `totalWithoutBalanceAmount` 800, `payments` an array, a payment written through MRE's own `PATCH` coming back with `date`, `amount`, `type` and `reference`).
- **No migration.**

### Tests (VC-4-02)

- **Domain:** `coverageOf` at each boundary (0 of 0, 0 of due, a cent short, exact, a cent over), `openAmount` signed.
- **MRE client:** the fields parsed and nothing else (a body with a name and contacts leaves no trace in the result or an error message); float amounts (`799.9999999999999` → `800.00`, `0.1 + 0.2` → `0.30`, `2.831068712794149e-15` → `0.00`, `-1e-14` → `0.00`) rounded half-up; a non-finite or out-of-range amount, a missing `totalWithoutBalanceAmount`, a non-array `payments` → `UNAVAILABLE`; a payment date that does not parse → `null`; `404` → `undefined`.
- **Repository:** the DE side in one snapshot, Realm-filtered; `matchedTotal` over `CONFIRMED` only (a `RELEASED` one listed, not summed); the Transaction read with `counted`, `rentCash`, `available` for a counted rent Transaction, an unconfirmed one (`available = null`), a reversal, and a non-rent Transaction (`rentCash = null`).
- **Use case:** `AVAILABLE`, `NOT_RETURNED` and `UNAVAILABLE` each with the DE side answered; `401`/`403` passed through; the Transaction read never asks MRE.
- **API:** the path and query `400`s; `404` for an unknown Transaction; the response shapes.
- **End to end** against the fake MRE: a term matched by two Transactions (`PARTIALLY_MATCHED`, then `MATCHED`, then `OVERPAID` after a third), MRE's own payments shown separately and never summed; MRE down → `UNAVAILABLE` with DE's matches; another Realm sees `NOT_RETURNED` and an empty DE side.
- **Counter-checks:** MRE's payments summed into `matchedTotal`; `RELEASED` summed; the coverage boundary off by one cent; the MRE amount truncated instead of rounded; exponent notation refused (the `e-15` case turns red); an MRE outage turned into a `503`.

## 37.3 Suggestions: suggest, confirm, reject (VC-4-03, implemented: migration 0031)

**Amendment implemented (VC-X-136, Entscheidung des Projektinhabers, 2026-12-27):** a late rent and the month in the purpose text, [§37.14](#3714-a-late-rent-and-the-month-in-the-purpose-text-vc-x-136-implemented-migration-0088).

Decisions P4-D4 and P4-D5 of `docs/development/phase-4-plan.md`, BR-RENT-004. A suggestion is a stored `SUGGESTED` reconciliation: it never counts, never consumes cash and never changes MRE. A human confirms or rejects it. Confirmation runs the checks of §37.1 again, so a stale suggestion can never confirm wrong cash.

- **Domain owner and authorization:** as §37.1.
- **Status (P4-D2):** `SUGGESTED` → `CONFIRMED` (confirm) | `REJECTED` (reject, final). Both steps raise `version` by one.

### `POST /api/v1/rent-reconciliations/suggest`

- **Body** (strict): `from`, `to` as `YYYY-MM` (`400 INVALID_FORMAT`). `from` ≤ `to` (`400 INVALID_RANGE`), at most 12 months inclusive (`400 RANGE_TOO_LONG`). No `Idempotency-Key`: suggesting is idempotent by design (below).
- **1. MRE, outside any database transaction (P4-D8):** for each month of the window, and for the month before `from` and the month after `to`, `GET /rents/:year/:month` with the caller's token and Realm.
  - The two neighbouring months are read **for the uniqueness check only**: nothing is suggested for their terms.
  - Without them, a Transaction booked from the 15th to the end of a boundary month would look unique for one term in one run, and ambiguous in a run over a wider window (review on #80). Of each rent only the Tenant's `_id`, the `term` and `totalWithoutBalanceAmount` are read (amounts as §37.2). The occupant object with the Tenant's name and contacts is dropped by the client and never logged. If any month fails → `503 EXTERNAL_SYSTEM_ERROR` and nothing is written. A `401`/`403` is as §37.1.
- **2. DE, in one `REPEATABLE READ READ ONLY` snapshot:**
  - **open amount of a term** = MRE's amount due − Σ `matchedAmount` of the Realm's `CONFIRMED` reconciliations for that Tenant and term. MRE's own payments are not subtracted (BR-RENT-001). Terms with open amount ≤ 0 are skipped.
  - **candidates:** the Realm's counted `INFLOW` Transactions (§37.1) with available rent cash > 0.
  - **a pair (Transaction, term) fits** when the Transaction's available rent cash **equals** the term's open amount exactly, and its booking date lies from the 15th of the month before the term's month to the last day of the term's month. The term's month is the `YYYYMM` of its key.
  - **pairs already handled:**
    - a pair (Transaction, Tenant, term) with a `REJECTED`, `RELEASED` or `CONFIRMED` reconciliation is no fit and is never suggested again. A `CONFIRMED` one acts through the cash and the open amount anyway;
    - a pair with an **open `SUGGESTED`** reconciliation **stays in the graph as competition**, whether or not its amounts still match. It is never written again, but its Transaction and its term are not unique for any other pair (review on #80). Without that rule, two runs would suggest two Transactions for one term, or one Transaction for two terms, where a single run over both would have suggested nothing.
- **3. The rule** (deterministic, independent of input order):
  - The fits and the open suggestions form a bipartite graph between Transactions and terms, the neighbouring months' terms included. A fit whose Transaction and term have no other edge is **unique** → suggested.
  - **The month in the purpose text** (#125, real-data run F10), before the uniqueness check: a candidate whose description names the month of some of its fits keeps only those fits. Read are `MM.YYYY`, `MM/YYYY`, `YYYY-MM`, and a German month name with a four-digit year (`Oktober 2026`, `Okt. 2026`). A name without a year is not read, since `Jan` and `August` are first names. A full date (`DD.MM.YYYY`, `YYYY-MM-DD`) is not read either (review on #127): in a German transfer it is mostly the execution date (`DATUM 28.09.2027, 10.15 UHR`), which for a tenant who pays early names the month before. A text naming none of its fits' months changes nothing.
  - **IBAN history decides the rest:** a fit is a *history fit* when an earlier `CONFIRMED` reconciliation of the same Tenant names a Transaction with the same `counterparty_iban_raw` (not null). Among the non-unique fits, keep only the history fits, and keep the open suggestions as edges. A history fit whose Transaction and term have no other edge → suggested. A term of a neighbouring month is never suggested, but its edges block.
  - **In order from an anchor** (#125): a tenant who pays before the month (e.g. on the 28th) makes a chain in which every payment fits two terms of the same Tenant, so no pair is unique and the IBAN history cannot decide. The remaining fits are assigned in order, per Tenant:
    - a walk starts only at an open term whose **month before is done** for that Tenant: its term's open amount is ≤ 0, it was decided in this run, or it has an open suggestion;
    - a lease start (no term the month before) is **no anchor**, and neither is an open month before: read from the middle of a chain, or with the first payment not imported, the whole chain would shift by one month;
    - each consecutive month takes the **oldest** remaining candidate (booking date, then id) that fits it, as long as it has a counterparty IBAN (the same for all of the Tenant's walks), fits no other Tenant's term and no earlier open term, and has no open suggestion;
    - the walk stops at the first month without such a candidate. A Tenant who skipped a month is therefore placed one month late until the user corrects it: the suggestion is `MEDIUM` and never authoritative.
  - Everything else is left alone: partial and combined payments, overpayments, and ambiguous amounts. The user matches those by hand (§37.1).
  - **`confidence`:** `HIGH` for a history fit (whether it was unique or decided by the history), `MEDIUM` for a unique fit without history.
  - **`suggestionReason`:** `EXACT_AMOUNT_IN_ORDER` for the walk; else `EXACT_AMOUNT_PURPOSE_MONTH` when the text's month removed other fits of the candidate; else `EXACT_AMOUNT_IBAN_HISTORY` for a history fit; else `EXACT_AMOUNT`. `confidence` stays as above.
  - **`matchedAmount`:** the open amount.
- **4. Write** (one READ COMMITTED transaction):
  - lock the chosen pairs' Transaction rows in id order (P3-D8's no-op write; Transaction → reconciliation);
  - re-check each pair: still counted, still the same available rent cash, still no reconciliation for the pair. A pair that changed is skipped, not refused;
  - insert it `SUGGESTED` with `version = 1` and one AuditRecord `SUGGESTED` (Transaction, Tenant, term, amount, confidence, reason).
- **Success:** `200 { from, to, items, skipped }`. `items` are the reconciliations written by this run, in Transaction id order. A repeat over the same window writes nothing new and answers `items: []`. `skipped` counts the inflows no rule could see (#126, §37.6).
- **Concurrency:** two runs over one window cannot both write a pair. The partial unique index `(transaction_id, mre_tenant_id, mre_rent_term) WHERE status = 'SUGGESTED'` (0031) is the arbiter, and the loser skips (`ON CONFLICT … DO NOTHING`).

### `POST /api/v1/rent-reconciliations/{reconciliationId}/confirm`

- **Body** (strict, may be empty): `matchedAmount` (Money, optional). When given it is > 0 (`400 NOT_POSITIVE`) and not above the suggested amount (`422 ABOVE_SUGGESTION` with `details.suggested`): a confirmation may lower the amount, never raise it (P4-D5). Without it, the suggested amount is kept.
- **Order of checks:**
  1. `400`;
  2. unknown or foreign → `404`;
  3. `CONFIRMED` with the same amount → `200` no-op whatever the version; `CONFIRMED` with another amount, `REJECTED` or `RELEASED` → `409 CONFLICT` with `reason = "NOT_CONFIRMABLE"` and `details.status`;
  4. `ABOVE_SUGGESTION`;
  5. checks 3–7 of §37.1 for the Transaction with the amount to confirm: `TRANSACTION_NOT_COUNTED`, `TRANSACTION_NOT_INFLOW`, `NO_RENT_CASH`, `ALREADY_MATCHED`, `RENT_CASH_EXCEEDED`. The suggestion itself never counts as consumed cash;
  6. the MRE term, read live: as §37.1 (`422 MRE_RENT_TERM_NOT_FOUND`, `503`), read outside any database transaction after checks 1–5;
  7. **`409 CONFLICT` with `reason = "SUGGESTION_STALE"`** and `details.openAmount`: the amount to confirm is above the term's open amount now. This is MRE's amount due, read in step 6, minus the term's `CONFIRMED` matches; someone matched the term in between. A deliberate overpayment is still possible by hand (§37.1);
  8. `If-Match` → `412`.
- The write repeats checks 3–5 and 7 under the locks (Transaction row first, then the reconciliation `FOR UPDATE`), with the MRE amount of step 6.
- **Success:** `200` with the reconciliation (`status = CONFIRMED`, `confirmedAt`, `confirmedBy`, `matchedAmount`, `version` + 1; `confidence` and `suggestionReason` kept). AuditRecord `CONFIRMED` with `manual = false`, `suggestedAmount` and `matchedAmount`. Never calls the write-back (BR-MRE-005).

### `POST /api/v1/rent-reconciliations/{reconciliationId}/reject`

- **Body:** `{ "reason": "..." }` (required, trimmed, 1–500).
- **Order:**
  1. `400`;
  2. `404`;
  3. `REJECTED` → `200` no-op keeping the first reason;
  4. `CONFIRMED` or `RELEASED` → `409 CONFLICT` with `reason = "NOT_REJECTABLE"` and `details.status`;
  5. `If-Match` → `412`.
- **Success:** `200` (`status = REJECTED`, `rejectedAt`, `rejectedBy`, `rejectReason`, `version` + 1). AuditRecord `REJECTED` with the reason. The pair is never suggested again.
- **Locks:** the reconciliation `FOR UPDATE` only. A rejection consumes no cash, so it takes no Transaction lock.
- The §37.1 response gains `rejectedAt`, `rejectedBy`, `rejectReason` (`null` unless `REJECTED`).

### Reads

- `GET /rent-reconciliations?status=SUGGESTED` lists the open suggestions (§37.1's list). The route list's `…/suggestions` is that filter and has no route of its own.

### In the database (migration 0031)

- **`rent_payment_reconciliation` gains** `rejected_at`, `rejected_by` and `reject_reason` (1–500, trimmed). CHECK `(status = 'REJECTED') =` each of them `IS NOT NULL`.
- **CHECK:** `status <> 'SUGGESTED' OR (confidence IS NOT NULL AND suggestion_reason IS NOT NULL)`. `suggestion_reason` must be one of `EXACT_AMOUNT`, `EXACT_AMOUNT_IBAN_HISTORY`, `EXACT_AMOUNT_PURPOSE_MONTH` or `EXACT_AMOUNT_IN_ORDER` when set (the last two from migration 0036, #125).
- **Partial unique index** `(transaction_id, mre_tenant_id, mre_rent_term) WHERE status = 'SUGGESTED'`.
- **`rent_payment_reconciliation_frozen`:** `matched_amount` may change only in the step `SUGGESTED` → `CONFIRMED`, and only to a lower positive amount. The other fixed fields are unchanged.
- **`rent_payment_reconciliation_cash` on a `SUGGESTED` insert:** it writes the Transaction row as for a confirm, then refuses a Transaction not counted, not `INFLOW`, or without rent cash. There is no sum check, because a suggestion consumes nothing. The step into `CONFIRMED` gets the full check of §37.1, as today.
- Not in the database: the rule, the MRE reads, the order of checks.

### Tests (VC-4-03)

- **Domain, the rule, each with its fixture:**
  - one Transaction and one term with equal amounts → `MEDIUM`;
  - an open suggestion T1–A blocks a new T2–A, and T1 with an open suggestion for A is not suggested for B (review on #80);
  - a Transaction booked on the 20th of `to` that also fits the month after `to` → nothing; the neighbouring month's term itself never suggested;
  - two Transactions for one term → nothing;
  - two terms for one Transaction → nothing;
  - the IBAN history deciding one of two → `HIGH`, and the other not suggested;
  - the history on both sides → nothing;
  - a booking date one day before the 15th of the prior month, and one day after the term's month → no fit;
  - an amount a cent off → no fit;
  - a handled pair (each status) → excluded;
  - an open amount ≤ 0 → skipped;
  - permuted input gives the same result.
- **Repository:**
  - the DE snapshot (counted `INFLOW` with available cash, the term sums, the IBAN history within the Realm);
  - the write skipping a pair changed in between;
  - the AuditRecords `SUGGESTED`, `CONFIRMED` (`manual = false`) and `REJECTED`;
  - confirm and reject with every refusal in order, and the no-ops;
  - lowering the amount on confirm.
- **Concurrency (RC and RR, each with a counter-check):**
  - two suggest runs over one window → each pair once (the index);
  - a confirm against a manual match of the same cash → `RENT_CASH_EXCEEDED`, RR `40001`;
  - a confirm against a correction of the Transaction → as §37.1.
- **Schema past the repository, each with a counter-check:**
  - the new CHECKs and the index;
  - `matched_amount` raised on confirm, or changed outside the step, refused;
  - a `SUGGESTED` insert on an unconfirmed or `OUTFLOW` Transaction refused.
- **MRE client:** `listRentTerms(token, realm, year, month)` parsed to `{ mreTenantId, term, amountDue }` only (no name, contacts or payments). An unexpected shape → `UNAVAILABLE`. The fake MRE gains the month read. `mre.contract.test.ts` pins `GET /rents/:year/:month` against the baseline: the Tenant's rent of that month comes back with `_id`, `term` and `totalWithoutBalanceAmount`, and another Realm's month does not list it.
- **Use case and API:**
  - the window `400`s;
  - MRE down → `503`, nothing written;
  - a repeat writes nothing;
  - confirm's `ABOVE_SUGGESTION`, `SUGGESTION_STALE` and `MRE_RENT_TERM_NOT_FOUND`, and reject's `NOT_REJECTABLE`.
- **End to end** against the fake MRE: suggest over two months → confirm one (it counts in §37.2's coverage), reject another (never suggested again), lower an amount on confirm; a suggestion never counts before its confirmation.
- **Counter-checks:**
  - the rule summing MRE's payments into the open amount;
  - a rejected pair suggested again;
  - open suggestions excluded before the uniqueness check (both blocking tests turn red);
  - the neighbouring months not read;
  - ambiguity broken by input order;
  - the booking window off by a day;
  - confirm without the live MRE read;
  - confirm raising the amount;
  - a suggestion counted as consumed cash.

## 37.4 Write-back to MRE (VC-4-04, implemented: migration 0032)

Decision P4-D6 of `docs/development/phase-4-plan.md`, and P4-D7's effect of a release on a written-back match. BR-MRE-005/006, BR-RENT-010, BR-OPEN-005 (decided: explicit). A write-back adds **one MRE payment** for one `CONFIRMED` reconciliation, marked with DE's identity, and records the outcome. It never changes the reconciliation's status, its Transaction or its cash. The MRE baseline is `479d0ad`, as for every MRE call (mre-integration §47.1).

- **Domain owner and authorization:** as §37.1. MRE is called with the caller's own token and Realm: the write-back is the human's action, under the human's MRE rights.
- **No database transaction is open during an MRE call** (P4-D8). The protocol is claim → read → write → verify → record.

### The MRE side (baseline `479d0ad`)

- **Read:** `GET /rents/tenant/:id/:term` (§37.1), here parsed **to its raw values** for the round trip:
  - `_id`, `vatRatio`;
  - `payments[]` with `date`, `amount`, `type`, `reference`, `description`, each as read (JSON numbers and strings, never converted to Money);
  - `promo`, `notepromo`, `extracharge`, `noteextracharge`, `description`.
- **Write:** `PATCH /rents/payment/:id/:term`. MRE's `updateByTerm` never reads the path's `:id`. `_updateByTerm` looks the Tenant up with `findOne({ _id: body._id, realmId })` and `payTerm` replaces the term's whole settlement with the body: payments, the settlement discount (`promo`), the extra charge (`extracharge`) and the description. So:
  - the body carries `_id: mreTenantId`, and the path's `:id` is the same value (review on #75). Without `_id`, or with a Tenant of another of the caller's Realms, MRE answers `500`. A Realm the caller is not a member of is `checkOrganization`'s `404`, read as no access (`403`);
  - every field DE does not send is lost. The body is therefore the term as read, plus DE's payment.
  - MRE drops payments whose `amount` is missing or ≤ 0 on every save, its own form's included. DE treats them as not part of the term.
  - MRE stores each payment normalised: `date || ''`, `Number(amount)`, `type || ''`, `reference || ''`, `description || ''`. DE compares payments in that form, so one that never went through MRE's save (an import, a seed) is no mismatch once it has (review on #82).
  - MRE divides `promo` and `extracharge` by `1 + vatRatio` on the way in and multiplies and rounds them to the cent on the way out. Under a VAT ratio a round trip can change them, hence `MRE_TERM_NOT_ROUND_TRIPPABLE` below.
  - The answer is the saved term in the read's shape (`toRentData`).
- **DE's payment:**
  - `date`: the Transaction's booking date as `DD/MM/YYYY`;
  - `amount`: `matchedAmount` as a JSON number written from its decimal text (`"800.10"` → `800.1`), never by float arithmetic on cents;
  - `type`: `transfer`;
  - `reference`: the **DE marker** `DE-RPR-<reconciliationId>` (lower-case UUID). MRE payments have no stable id (mre-integration §41). MRE's own form keeps `reference` for a `transfer`, so the marker survives a later save in MRE;
  - `description`: `""`.
- **The marker is DE's payment identity.** A payment whose `reference` is the marker is DE's payment for that reconciliation, wherever it is in the term's list.

### `POST /api/v1/rent-reconciliations/{reconciliationId}/write-back-to-mre`

- **Body:** none, or `{}` (strict). No `Idempotency-Key`: the command is idempotent by design (a `WRITTEN` no-op, and every attempt reads before it writes). `If-Match` optional (§16.1).
- **Order of checks:**
  1. `400`;
  2. unknown or foreign → `404`;
  3. `status` not `CONFIRMED` → `409 CONFLICT` with `reason = "NOT_WRITABLE"` and `details.status`;
  4. `WRITTEN` → `200` no-op without an MRE call, whatever the version;
  5. `PENDING` with a live lease, its own or another reconciliation's of the same Realm and `mreTenantId` → `409 CONFLICT` with `reason = "WRITE_BACK_IN_PROGRESS"` and `details.reconciliationId` (the holder);
  6. `If-Match` → `412`.
- **1. Claim** (one READ COMMITTED transaction; the reconciliation row only, never the Transaction, P4-D8):
  - the reconciliation `FOR UPDATE`, and checks 2–6 again;
  - other reconciliations of the same Realm and `mreTenantId` that are `PENDING` with an **expired** lease are set to `FAILED` (`LEASE_EXPIRED`), each with an AuditRecord `WRITE_BACK_ABANDONED`, in the same transaction that takes the new lease (review on #75);
  - its own expired `PENDING` is claimed again;
  - set `PENDING` with a new `attemptId` (UUID) and `leaseUntil = now() + 2 × the MRE timeout`, `version` + 1, and an AuditRecord `WRITE_BACK_STARTED` with the `attemptId`;
  - two claims for the same Tenant: the partial unique index lets one commit; the other answers `WRITE_BACK_IN_PROGRESS`.
- **2. Read** the term (outside any transaction):
  - MRE `404` → record `FAILED` (`MRE_RENT_TERM_NOT_FOUND`) and answer `422 MRE_RENT_TERM_NOT_FOUND` (§37.1's neutral wording);
  - MRE down → `FAILED` (`MRE_UNAVAILABLE`), `503 EXTERNAL_SYSTEM_ERROR`;
  - `401` / `403` → `FAILED` (`MRE_FORBIDDEN`), answered as §37.1;
  - the marker found **once** with DE's date and amount: an earlier attempt wrote it (a crash between write and record, or a lost answer). Go to **5. Record** as `WRITTEN`, **without a PATCH**;
  - the marker found more than once, or with another date or amount (changed in MRE by hand) → `FAILED` (`MRE_PAYMENT_CHANGED`), `409 CONFLICT` with that reason. DE never repairs a payment in MRE;
  - `vatRatio` ≠ 0 and `promo` or `extracharge` ≠ 0 → back to `NOT_WRITTEN` (the marker is absent, so nothing of DE's is in MRE), an AuditRecord `WRITE_BACK_NOT_ROUND_TRIPPABLE`, and `409 CONFLICT` with `reason = "MRE_TERM_NOT_ROUND_TRIPPABLE"`. The user records the payment in MRE by hand.
- **3. Write:** the PATCH with the body above: every payment read (amount > 0) in its order, normalised as MRE stores it, then DE's payment; `promo`, `extracharge` and `description` as read; `notepromo` and `noteextracharge` with their trailing `\n` removed, as MRE's form does (the read joins notes with `\n`).
- **4. Verify** the term in the PATCH answer:
  - exactly one payment with the marker, DE's date and amount (the same JSON number DE sent, which MRE stores as it is), type `transfer`;
  - every payment read, normalised as MRE stores it, in its order;
  - `promo`, `extracharge` and `description` as read.
  - No answer, an error answer, or a failed verification → **read the term once more** and verify that read the same way. It passes → `WRITTEN`: the PATCH reached MRE and only its answer was lost. It fails:
    - the marker is absent → `FAILED` (`MRE_UNAVAILABLE` without an answer, `MRE_WRITE_REFUSED` with an error answer), `503 EXTERNAL_SYSTEM_ERROR`;
    - the marker is there but the term's other content differs (someone edited the Tenant in MRE in between) → `FAILED` (`MRE_TERM_CHANGED`), `409 CONFLICT` with that reason.
- **5. Record** (one READ COMMITTED transaction): only while the row is still `PENDING` with **this** `attemptId`:
  - `WRITTEN` with `mreWrittenBackAt`, `mreWrittenBackBy` and `mrePayment`, the snapshot of DE's payment as MRE stores it (`date`, `amount` as Money, `type`, `reference`); AuditRecord `WRITE_BACK_WRITTEN` with the `attemptId` and whether a PATCH was sent;
  - `FAILED` with `mreWriteBackError` and `mreWriteBackFailedAt`; AuditRecord `WRITE_BACK_FAILED` with the code;
  - `version` + 1 either way;
  - the lease was lost (another attempt took over after `leaseUntil`) → nothing is recorded and the answer is `409 CONFLICT` with `reason = "WRITE_BACK_IN_PROGRESS"`. The other attempt reads before it writes, so it finds this attempt's payment.
- **Success:** `200` with the reconciliation (`mreWriteBackState = WRITTEN`, `mreWrittenBackAt`, `mreWrittenBackBy`, `mrePayment`, `version`). Each error after the claim carries `details.reason` (the code) and `details.mreWriteBackState` (`FAILED` or `NOT_WRITTEN`); a `401` / `403` from MRE is recorded as `MRE_FORBIDDEN` and answered as §37.1. Its ETag is the recorded version.
- **Failure keeps the match (BR-RENT-010).** The reconciliation stays `CONFIRMED`; its cash stays matched. `FAILED` is visible in every read and retried by the same command.
- **Exactly once (BR-MRE-006):** a `WRITTEN` write-back is a no-op; every attempt reads before it writes; a PATCH body holds the marker once and the PATCH replaces the whole settlement, so a PATCH that reaches MRE late cannot add a second payment. The lease of twice the MRE timeout **assumes MRE finishes a request within twice the timeout** (review on #82): DE's timeout only ends DE's side, and MRE completes a request after its client has gone. For VC-4-04 a later PATCH is harmless (it holds the marker once and replaces the whole settlement). **For VC-4-05** it is not: a PATCH landing after a release and a removal would add DE's payment back while DE shows `REMOVED`, and undo MRE edits in between. The removal therefore touches a `FAILED` or `PENDING` state only after `leaseUntil` plus a margin, and `?checkMre=true` reports a payment that reappears (`PRESENT` on `REMOVED`).
- **Residual risk, accepted (P4-D6):** MRE has no version or ETag. An edit of the same Tenant in MRE between DE's read and DE's PATCH can be lost, or can make DE's payment lost; the latter is detected (`MRE_TERM_CHANGED`), the former is not. The window is one request (mre-integration §42–44).

### `mreWriteBackState` (P4-D6, P4-D7)

- `NOT_WRITTEN` → `PENDING` (claim) → `WRITTEN` | `FAILED` | `NOT_WRITTEN` (not round-trippable);
- `FAILED` → `PENDING` (retry); `PENDING` with an expired lease → `PENDING` (its own retry) or `FAILED` (`LEASE_EXPIRED`, another reconciliation's claim);
- with the release (`CONFIRMED` → `RELEASED`, §37.1): `NOT_WRITTEN` stays; `WRITTEN`, `FAILED` and an expired `PENDING` become **`REMOVAL_REQUIRED`**, because DE's payment is, or may be, in MRE. A failed attempt may have reached MRE without an answer; the removal (VC-4-05) reads first and finds nothing to remove if it did not. `PENDING` with a live lease → `409 CONFLICT` with `reason = "WRITE_BACK_IN_PROGRESS"`;
- `REMOVING`, `REMOVED` and `REMOVAL_FAILED` come with VC-4-05.
- The response of §37.1 gains `mreWrittenBackAt`, `mreWrittenBackBy`, `mrePayment` (`null` unless written), `mreWriteBackError`, `mreWriteBackFailedAt` (`null` unless `FAILED`), and `mreWriteBackLeaseUntil` (`null` unless `PENDING`). The `attemptId` stays internal.
- Release stays DE-only and never calls MRE (BR-MRE-004). Confirm and the manual create never write back (BR-MRE-005).

### `GET /api/v1/rent-reconciliations/{reconciliationId}?checkMre=true`

- **Presence check** for a marker deleted in MRE by hand. A read only: it never changes the state and writes no AuditRecord.
- `checkMre` is `true` or `false` (default); any other value is `400`. The list keeps refusing it (§37.1).
- The response gains `mrePresence`:
  - `null` without `checkMre`, or when the state is neither `WRITTEN` nor `REMOVAL_REQUIRED` (no MRE call);
  - `PRESENT` when the term read live holds a payment with the marker, `MISSING` when it does not or the term is gone, `UNAVAILABLE` when MRE is down. `401` / `403` are answered as §37.1.

### In the database (migration 0032)

- **`rent_payment_reconciliation` gains:**
  - `mre_write_back_attempt_id uuid`, `mre_write_back_lease_until timestamptz`: set exactly when `PENDING`;
  - `mre_written_back_at timestamptz`, `mre_written_back_by text`, `mre_payment jsonb` (`date`, `amount`, `type`, `reference`): set when `WRITTEN`, kept into `REMOVAL_REQUIRED`, `NULL` when `NOT_WRITTEN`, `PENDING` or `FAILED`;
  - `mre_write_back_error text` in (`MRE_RENT_TERM_NOT_FOUND`, `MRE_UNAVAILABLE`, `MRE_FORBIDDEN`, `MRE_WRITE_REFUSED`, `MRE_PAYMENT_CHANGED`, `MRE_TERM_CHANGED`, `LEASE_EXPIRED`) and `mre_write_back_failed_at timestamptz`: set exactly when `FAILED`.
- **CHECKs:**
  - `mre_write_back_state` in (`NOT_WRITTEN`, `PENDING`, `WRITTEN`, `FAILED`, `REMOVAL_REQUIRED`);
  - `PENDING`, `WRITTEN` and `FAILED` only on `CONFIRMED`; `REMOVAL_REQUIRED` only on `RELEASED`;
  - the field sets above.
- **Partial unique index** `(mre_realm_id, mre_tenant_id) WHERE mre_write_back_state = 'PENDING'`: one write-back per MRE Tenant at a time (VC-4-05 adds `REMOVING`).
- **`rent_payment_reconciliation_frozen`:**
  - a change that keeps `status` may change only the write-back fields, with `version` + 1, along the steps above; `PENDING` → `PENDING` only from an expired lease, with a new `attemptId`;
  - with the step `CONFIRMED` → `RELEASED`, `mre_write_back_state` becomes exactly `NOT_WRITTEN` from `NOT_WRITTEN` and `REMOVAL_REQUIRED` from the others; a live lease refuses the release (`WRITE_BACK_IN_PROGRESS`). A written-back match is never released silently;
  - the other status steps keep `NOT_WRITTEN`;
  - the fixed fields and status steps of 0030/0031 are unchanged.
- `down` restores 0031's functions exactly, as 0031's `down` does for 0030.
- Not in the database: the MRE calls, the verification, the order of checks.

### Concurrency (RC and RR, each with a counter-check)

- **Two write-backs of one reconciliation:** the second waits on the row in its claim and answers `WRITE_BACK_IN_PROGRESS` (RC), or fails with `40001` (RR).
- **Two write-backs of two terms of one Tenant:** the index; the loser answers `WRITE_BACK_IN_PROGRESS`.
- **A takeover after an expired lease,** by the same reconciliation and by another one of the same Tenant (the expired row becomes `FAILED`, `LEASE_EXPIRED`, with its AuditRecord). VC-4-04 tests this (review on #75).
- **A record after a lost lease** writes nothing.
- **Release against a write-back:** a release during `PENDING` is refused; a claim that waited on a release sees `RELEASED` (`NOT_WRITABLE`) under RC, or fails with `40001` under RR.

### Tests (VC-4-04)

- **Domain:** the state steps; the PATCH body from a term read (raw values kept, notes trimmed, payments ≤ 0 dropped, DE's payment last); the marker; the verification (each mismatch); the round-trip rule (VAT with `promo`, with `extracharge`, VAT alone, neither); the amount written from decimal text (`800.10`, `0.01`, `1234567.89`).
- **MRE client:** `readRentTermForWriteBack` keeps the raw values and drops the occupant's personal data; `writeRentTermPayments` sends the PATCH with `_id` in the body and the caller's token and Realm; an unexpected shape → `UNAVAILABLE`.
- **Fake MRE** gains the PATCH with `_updateByTerm`'s behaviour: the Tenant from the body's `_id` (`500` without it, or for another Realm), payments ≤ 0 dropped, `promo` and `extracharge` through `vatRatio`, the saved term answered; and switches to fail a PATCH, to apply a PATCH but drop its answer, and to delay it.
- **`mre.contract.test.ts`** pins the PATCH against the baseline: a payment with a marker written next to an existing one, both read back with their raw values; the description and a `promo` kept (no VAT); without `_id` → `500`; another Realm's token → no change. Each case restores the term it changed.
- **Repository:** claim, record and the takeover; the lease; the record after a lost lease; the AuditRecords; release's effect on each state.
- **Use case:**
  - the order claim → read → PATCH → verify → record, and no database transaction open during an MRE call;
  - a `WRITTEN` no-op without an MRE call;
  - **a crash between PATCH and record** (the record throws after the PATCH): the row stays `PENDING`; after the lease expires the retry finds the marker and records `WRITTEN` without a second PATCH; the fake MRE counts one PATCH;
  - a lost PATCH answer → the second read → `WRITTEN`;
  - each failure code and its answer; not round-trippable back to `NOT_WRITTEN`.
- **API:** the `400`s (a body, `checkMre=yes`), the error mapping, `ETag`, `mrePresence` with each value.
- **End to end** against the fake MRE: confirm → write back → the term shows DE's payment next to MRE's own payment and DE's Transaction stays one record (§37.2's coverage unchanged); a repeat adds nothing; a payment deleted in MRE by hand → `mrePresence = MISSING`; MRE down → `FAILED`, then a retry → `WRITTEN`; release of a written match → `REMOVAL_REQUIRED`; Realm isolation.
- **Schema past the repository**, each with a counter-check: the new CHECKs, the index, each allowed and refused state step, release setting `REMOVAL_REQUIRED`, a release under a live lease refused.
- **Concurrency** as above, under RC and RR, each with its counter-check.
- **Counter-checks:**
  - the PATCH without `_id`;
  - a field of the term not sent back (`description`, `promo`, an existing payment);
  - no read before the write (the crash test adds a second payment);
  - the marker check skipped on a retry;
  - the verification skipped (a `MRE_TERM_CHANGED` case turns `WRITTEN`);
  - the amount written by float arithmetic from cents;
  - the round-trip rule dropped;
  - the record without the `attemptId` check;
  - the takeover without failing the expired row (the claim is refused by the index);
  - release keeping `WRITTEN`;
  - the index not unique;
  - the presence check changing the state.

## 37.5 Removal from MRE after release (VC-4-05, implemented: migration 0033)

Decision P4-D7 of `docs/development/phase-4-plan.md`: the protocol of §37.4 in reverse. A released reconciliation whose payment is, or may be, in MRE (`REMOVAL_REQUIRED`) has DE's payment removed from the MRE term. Everything else in the term stays. Release stays DE-only (BR-MRE-004); removal is the separate, explicit command. It never changes the reconciliation's status, its Transaction or its cash.

- **Domain owner and authorization:** as §37.1. MRE is called with the caller's own token and Realm.
- **No database transaction is open during an MRE call** (P4-D8). The protocol is claim → read → write → verify → record, as §37.4.
- **It removes only DE's payment:** the one payment whose `reference` is the marker `DE-RPR-<reconciliationId>` with DE's date and amount (§37.4). A payment without DE's marker is never removed. A marker payment changed in MRE by hand is not removed either (`MRE_PAYMENT_CHANGED`).

### The lease assumption (review on #82)

§37.4's lease assumes MRE finishes a request within twice the timeout. A write-back PATCH that MRE completes after DE gave up would put DE's payment back, and would undo MRE edits made in between. So:

- the reconciliation keeps the end of its **latest** lease, write-back or removal: `mreLastLeaseUntil`. Every claim raises it to its own lease if that ends later; it is never lowered or cleared, so a shorter retry cannot hide a longer lease still running;
- a removal is refused before `mreLastLeaseUntil` **plus one MRE timeout** (a margin for clock skew between DE and MRE): `409 CONFLICT` with `reason = "REMOVAL_TOO_EARLY"` and `details.notBefore`. A `WRITTEN` reconciliation's lease ended long ago, so in practice only a release right after a failed or abandoned write-back waits;
- `?checkMre=true` (§37.4) also reads `REMOVAL_FAILED` and `REMOVED`. `PRESENT` on `REMOVED` reports a payment that reappeared in MRE. DE does not remove it again by itself; the user removes it in MRE (residual risk, accepted, as §37.4's).

### `POST /api/v1/rent-reconciliations/{reconciliationId}/remove-from-mre`

- **Body:** none, or `{}` (strict). No `Idempotency-Key`; `If-Match` optional (§16.1).
- **Order of checks:**
  1. `400`;
  2. unknown or foreign → `404`;
  3. `status` not `RELEASED` → `409 CONFLICT` with `reason = "NOT_REMOVABLE"` and `details.status`;
  4. `REMOVED` → `200` no-op without an MRE call, whatever the version;
  5. `NOT_WRITTEN` (nothing of DE's was ever in MRE) → `409 CONFLICT` with `reason = "NOT_REMOVABLE"` and `details.mreWriteBackState`;
  6. `REMOVING` with a live lease, its own or another reconciliation's of the same Realm and `mreTenantId` (also a `PENDING` write-back) → `409 CONFLICT` with `reason = "WRITE_BACK_IN_PROGRESS"` and `details.reconciliationId`;
  7. before `mreLastLeaseUntil` + one MRE timeout → `409 REMOVAL_TOO_EARLY` (above);
  8. `If-Match` → `412`.
- **1. Claim** (one READ COMMITTED transaction; reconciliation rows only): as §37.4's, from `REMOVAL_REQUIRED` or `REMOVAL_FAILED`. It sets `REMOVING` with a new `attemptId` and lease, `version` + 1, and writes an AuditRecord `REMOVAL_STARTED`. Expired leases of other reconciliations of the same Tenant are failed in the same transaction: an expired `REMOVING` becomes `REMOVAL_FAILED` (`LEASE_EXPIRED`), an expired `PENDING` becomes `FAILED` (`LEASE_EXPIRED`), each with an AuditRecord `WRITE_BACK_ABANDONED`. The Tenant index covers `PENDING` and `REMOVING`: one MRE write per Tenant at a time.
- **2. Read** the term (§37.4's raw read):
  - MRE `404` → `REMOVAL_FAILED` (`MRE_RENT_TERM_NOT_FOUND`), `422`. MRE also answers `404` when its own database read fails (review on #76), so a missing term is no proof that the payment is gone;
  - MRE down → `REMOVAL_FAILED` (`MRE_UNAVAILABLE`), `503`; `401` / `403` → `REMOVAL_FAILED` (`MRE_FORBIDDEN`), answered as §37.1;
  - the marker **absent**: nothing of DE's is in MRE (removed by hand, or an earlier attempt removed it and crashed). Go to **5. Record** as `REMOVED`, **without a PATCH**;
  - the marker more than once, or with another date or amount → `REMOVAL_FAILED` (`MRE_PAYMENT_CHANGED`), `409`. DE never removes or repairs a payment it cannot identify exactly;
  - the marker once, but `vatRatio` ≠ 0 with `promo` or `extracharge` ≠ 0 → back to `REMOVAL_REQUIRED` (a removal is still required; a former `REMOVAL_FAILED` code is dropped), an AuditRecord `REMOVAL_NOT_ROUND_TRIPPABLE`, and `409 CONFLICT` with `reason = "MRE_TERM_NOT_ROUND_TRIPPABLE"`. The user removes DE's payment in MRE by hand; the next removal then reads it absent and records `REMOVED`.
- **3. Write:** the PATCH of §37.4 with every payment read except DE's, in its order and normalised as MRE stores it; `promo`, `extracharge`, `description` and the notes as §37.4; `_id: mreTenantId` in the body.
- **4. Verify** the answer: no payment with the marker, every other payment read in its order, the settlement as read. Without an answer or on a mismatch, read once more:
  - it passes → `REMOVED`;
  - the marker still there with the rest as read → `REMOVAL_FAILED` (`MRE_UNAVAILABLE` without an answer, `MRE_WRITE_REFUSED` with an error answer), `503`;
  - anything else changed → `REMOVAL_FAILED` (`MRE_TERM_CHANGED`), `409`.
- **5. Record** (one READ COMMITTED transaction), only while the row is `REMOVING` with **this** `attemptId`:
  - `REMOVED` with `mreRemovedAt` and `mreRemovedBy`; `mrePayment` stays as the record of what was written. AuditRecord `REMOVED` with the `attemptId` and whether a PATCH was sent;
  - `REMOVAL_FAILED` with `mreWriteBackError` and `mreWriteBackFailedAt`; AuditRecord `REMOVAL_FAILED`;
  - `version` + 1 either way;
  - a lost lease records nothing and answers `WRITE_BACK_IN_PROGRESS`.
- **Success:** `200` with the reconciliation (`mreWriteBackState = REMOVED`, `mreRemovedAt`, `mreRemovedBy`). Errors after the claim carry `details.reason` and `details.mreWriteBackState`, as §37.4.
- **Exactly once:** `REMOVED` is a no-op; every attempt reads before it writes; a PATCH without DE's payment that reaches MRE late removes nothing more.

### `mreWriteBackState` with removal (P4-D7)

- on `RELEASED`: `REMOVAL_REQUIRED` | `REMOVAL_FAILED` → `REMOVING` (claim) → `REMOVED` | `REMOVAL_FAILED` | `REMOVAL_REQUIRED` (not round-trippable); `REMOVING` with an expired lease → `REMOVING` (its own retry) or `REMOVAL_FAILED` (`LEASE_EXPIRED`, another reconciliation's claim);
- `REMOVED` and `NOT_WRITTEN` are final on `RELEASED`.
- The response of §37.1 gains `mreRemovedAt`, `mreRemovedBy` (`null` unless `REMOVED`) and `mreLastLeaseUntil`; `mreWriteBackLeaseUntil`, `mreWriteBackError` and `mreWriteBackFailedAt` also hold for `REMOVING` and `REMOVAL_FAILED`.
- Releasing stays as §37.4. With VC-4-05 it also uses the **database's clock** for the lease, as the claim and the trigger do (review on #83); the trigger's `WRITE_BACK_IN_PROGRESS` on the release path is answered `409`, never `500`.

### In the database (migration 0033)

- **`rent_payment_reconciliation` gains** `mre_last_lease_until timestamptz` (raised by every claim to `greatest(mre_last_lease_until, the new lease)`, never lowered or cleared; the trigger enforces both), `mre_removed_at timestamptz` and `mre_removed_by text` (set exactly when `REMOVED`).
- **Backfill:** every row claimed under 0032 (any state but `NOT_WRITTEN`) gets `mre_last_lease_until = coalesce(mre_write_back_lease_until, mre_write_back_failed_at, mre_written_back_at, released_at) + interval '2 minutes'`. Their real lease end is unknown, but it is at most twice the longest MRE timeout DE accepts (`MRE_TIMEOUT_MS` ≤ 60 s) after the claim, and the claim came before the failure, the write and the release. `released_at` covers the riskiest rows (review on #84): a `REMOVAL_REQUIRED` that came from `FAILED` or an expired `PENDING` has its lease, its failure time and its written time cleared by 0032's release.
- **CHECKs:**
  - `mre_write_back_state` adds `REMOVING`, `REMOVED`, `REMOVAL_FAILED`, all three only on `RELEASED`;
  - the attempt and the lease set exactly when `PENDING` or `REMOVING`; the error and its time exactly when `FAILED` or `REMOVAL_FAILED`;
  - the written fields as 0032, also kept through `REMOVING`, `REMOVED` and `REMOVAL_FAILED`;
  - `mre_last_lease_until` not null once a claim has happened: every state but `NOT_WRITTEN` (`PENDING`, `WRITTEN`, `FAILED`, `REMOVAL_REQUIRED`, `REMOVING`, `REMOVED`, `REMOVAL_FAILED`; every `REMOVAL_REQUIRED` comes from a claim). So the trigger's `now()` > `mre_last_lease_until` and `REMOVAL_TOO_EARLY` never see `NULL`.
- **The Tenant index** becomes `(mre_realm_id, mre_tenant_id) WHERE mre_write_back_state IN ('PENDING', 'REMOVING')`.
- **§37.4's write-back claim changes with it** (review on #84): its holders are the Tenant's `PENDING` **and** `REMOVING` rows. A live `REMOVING` answers `WRITE_BACK_IN_PROGRESS`; an expired one becomes `REMOVAL_FAILED` (`LEASE_EXPIRED`) with an AuditRecord `WRITE_BACK_ABANDONED`, in the same transaction that takes the new lease. Without that, an abandoned removal would block every write-back of the Tenant through the index until someone retried the removal.
- **`rent_payment_reconciliation_frozen`:** on a `RELEASED` row, a change that keeps `status` is a removal step with `version` + 1: `REMOVAL_REQUIRED` | `REMOVAL_FAILED` → `REMOVING` only when `now()` is past `mre_last_lease_until` (the margin stays in the application); `REMOVING` → `REMOVING` only from an expired lease with a new attempt; `REMOVING` → `REMOVED` | `REMOVAL_FAILED` | `REMOVAL_REQUIRED`. 0032's steps are unchanged, plus `mre_last_lease_until` set on each claim and never lowered or cleared.
- `down` restores 0032's functions, constraints and index exactly.

### Concurrency (RC and RR, each with a counter-check)

- **Two removals of one reconciliation:** the second waits on the row and answers `WRITE_BACK_IN_PROGRESS` (RC) or fails with `40001` (RR).
- **A removal and a write-back of two terms of one Tenant:** the index; the loser answers `WRITE_BACK_IN_PROGRESS`.
- **A takeover after an expired lease,** by the same reconciliation, and by another one of the Tenant (an expired `REMOVING` becomes `REMOVAL_FAILED`, an expired `PENDING` becomes `FAILED`, each `LEASE_EXPIRED`).
- **A write-back after an abandoned removal of the same Tenant:** the write-back's claim fails the expired `REMOVING` (`REMOVAL_FAILED`, `LEASE_EXPIRED`) and takes its own lease; under a live `REMOVING` it answers `WRITE_BACK_IN_PROGRESS`.
- **A record after a lost lease** writes nothing.

### Tests (VC-4-05)

- **Domain:** the PATCH body without DE's payment; the verification (marker gone, every other payment and the settlement as read); the steps; `REMOVAL_TOO_EARLY` at the margin's edge.
- **Repository:** claim, record and takeover; `mre_last_lease_until` kept through record and release; the release with the database's clock (an application clock running ahead does not turn the trigger's refusal into a `500`).
- **Migration:** a 0032 row `FAILED` → released → 0033 gets `mre_last_lease_until = released_at + 2 minutes`, and a removal before it plus the margin is `REMOVAL_TOO_EARLY`; a 0032 `WRITTEN` row gets `mre_written_back_at + 2 minutes`; `NOT_WRITTEN` rows stay `NULL`.
- **Use case:**
  - the order claim → read → PATCH → verify → record;
  - `REMOVED` a no-op without an MRE call;
  - the marker absent → `REMOVED` without a PATCH;
  - a crash between PATCH and record: after the lease, the retry finds the marker absent and records `REMOVED` without a second PATCH;
  - a lost answer → the second read → `REMOVED`;
  - each failure code; not round-trippable back to the state before.
- **Fake MRE:** unchanged PATCH behaviour (§37.4); the removal uses it.
- **`mre.contract.test.ts`:** a removal of a DE payment written next to an existing one; the existing payment, the promo and the description kept.
- **API:** the `400`s, the error mapping, `REMOVAL_TOO_EARLY` with `details.notBefore`, `mrePresence` on `REMOVED`.
- **End to end** against the fake MRE: confirm → write back → release → remove (MRE's own payment kept, DE's gone, coverage of §37.2 unchanged); a repeat adds nothing; a release right after an abandoned write-back waits for the lease; a payment that reappears is `PRESENT` on `REMOVED`; Realm isolation.
- **Schema past the repository,** each with a counter-check: the new CHECKs, the widened index, each removal step allowed and refused, a claim before `mre_last_lease_until` refused.
- **Concurrency** as above, under RC and RR, each with its counter-check.
- **Counter-checks:**
  - a payment without DE's exact marker removed;
  - the read before the write skipped (the crash test then sends a second PATCH);
  - the verification skipped;
  - the lease margin dropped (the removal right after an abandoned write-back proceeds);
  - `mre_last_lease_until` cleared on record or release;
  - the index without `REMOVING`;
  - the write-back claim's holders only `PENDING` (the write-back after an abandoned removal is then refused for good);
  - the backfill without `released_at`, and `REMOVAL_REQUIRED` left out of the CHECK;
  - the record without the attempt check;
  - the release's lease check on the application's clock.

## 37.6 Rent split proposal and the suggest hint (#126, real-data run F11, implemented)

**Amended by VC-X-73 (#368): implemented (#374); open question 1 decided on 2026-11-16 as a change, implemented in the follow-up PR.** The proposal names the lease's property and sets it on every split when exactly one of the MRE properties that enclose the term is linked in DE; the unlinked others are named ("The lease's property in the proposal" below).

Finding F11 of `real-data-run.md`: every rent payment needs `PUT …/splits` (`RENT_BASE` + `RENT_OPERATING_COST_ADVANCE`) and `confirm` before `suggest` sees it (P4-D3), and the split always repeats MRE's own breakdown of the term. A suggest run over unsplit or unconfirmed inflows answered an empty list without saying why.

### `GET /api/v1/rent-reconciliations/split-proposal?transactionId=&mreTenantId=&mreRentTerm=`

A read, never a write, as §41.5's payment proposal. The client applies a proposal through `PUT …/splits`.

- **Query** (strict): `transactionId` (UUID), `mreTenantId` (24-hex), `mreRentTerm` (`YYYYMMDDHH`), all required (`400 REQUIRED`, malformed `400 INVALID_FORMAT`).
- **Refusals**, in this order:
  1. `400`;
  2. Transaction unknown or foreign → `404` (`details.transactionId`);
  3. the Transaction is not `INFLOW`, or not unconfirmed (`IMPORTED`, `UNREVIEWED`, `CLASSIFIED`) → `409 CONFLICT` with `reason = "NOT_PROPOSABLE"` and `details.direction`, `details.status`: a confirmed Transaction's splits are frozen (0009), so a proposal could not be applied;
  4. the MRE term, read with the caller's token outside any database transaction (P4-D8): the Tenant or the term not in the Realm → `422 MRE_RENT_TERM_NOT_FOUND` (§37.1's code and details); MRE unavailable → `503`; `401`/`403` as §37.1.
- **The breakdown, from MRE (baseline `479d0ad`):** `GET /rents/tenant/:id/:term` (§37.1) answers `toRentData`, which has no separate rent and charges. The Realm's Tenant list `GET /tenants` (already read for §20.1 and §47.1) answers each Tenant through `toOccupantData`, which **drops the stored `rents[]`** (`delete occupant.rents`) but keeps the lease: `frequency` and `properties[]`, each with `rent`, `entryDate`, `exitDate` and `expenses[]` (`amount`, `beginDate`, `endDate`), dates as `DD/MM/YYYY`. (The first draft read `rents[].total`; the contract suite against the pinned images refused it on #138.)
  - `rent` and `charges` are the lease's for the term, as `computeRent` takes them (`businesslogic/tasks/1_base.js`): the properties whose `entryDate`–`exitDate` encloses the term, and of each the expenses whose `beginDate`–`endDate` (else the property's dates) encloses it, compared at the lease's frequency (the month for `months`, else the day); a property without its record is skipped. Summed, then half-up to the cent once (P4-D8). These are the **current** lease values: a lease changed after the term was computed differs from the stored term, which shows through `due` as `TERM_HAS_ADJUSTMENTS` or `AMOUNT_DIFFERS_FROM_TERM` (review on #137);
  - `due` = the term's `totalWithoutBalanceAmount` from `GET /rents/tenant/:id/:term`, the amount §37.1 and §37.3 work with (`grandTotal` − `balance`);
  - the client keeps only these amounts and dates; the rest of the Tenant (name, contacts) is dropped and never logged. A Tenant not in the list, or a term MRE does not have (`404`), is `422 MRE_RENT_TERM_NOT_FOUND`;
  - `adjustments` = `due` − `rent` − `charges` (debts, discounts, VAT). Usually 0 for a residential lease.
- **The proposal** for the Transaction's `amount`:
  - `RENT_BASE` = min(`rent`, `amount`);
  - `RENT_OPERATING_COST_ADVANCE` = min(`charges`, `amount` − `RENT_BASE`);
  - `unallocated` = `amount` − both. A split of amount 0 is left out. Their sum plus `unallocated` is `amount`.
- **Flags** (a list, possibly empty):
  - `AMOUNT_DIFFERS_FROM_TERM` with `details.difference` (`amount` − `due`, signed Money);
  - `TERM_HAS_ADJUSTMENTS` with `details.adjustments`: MRE's term has debts, discounts or VAT; they are not split, and any part of `amount` for them stays `unallocated`;
  - `ALREADY_SPLIT`: the Transaction has splits; the proposal ignores them.
- **Response `200`:** `{ transactionId, mreTenantId, mreRentTerm, amount, term: { rent, charges, adjustments, due }, splits: [{ financialCategoryCode, amount }], unallocated, flags }`. The DE side is read in one `REPEATABLE READ READ ONLY` snapshot before the MRE read.
- **Example** (the real-data case, anonymized): a term of rent R and charges C with no adjustments, and an inflow of R + C: `RENT_BASE` R and `RENT_OPERATING_COST_ADVANCE` C, `unallocated` 0, no flags. An inflow of R + C − 10.00: `RENT_BASE` R, the advance C − 10.00, `AMOUNT_DIFFERS_FROM_TERM` with −10.00.
- **Not in #126:** a proposal in bulk over a window; proposing the Tenant or term for a Transaction (that is `suggest`, §37.3, once the Transaction is split and confirmed).

### The suggest hint (§37.3)

`POST /rent-reconciliations/suggest` answers `{ from, to, items, skipped }`. `skipped` counts the Realm's `INFLOW` Transactions booked in the window's booking range (§37.3: from the 15th of the month before `from` to the last day of `to`) that no rule could see:

- `unconfirmed`: status `IMPORTED`, `UNREVIEWED` or `CLASSIFIED`; `IGNORED` ones are not counted;
- `noRentCash`: counted (§37.1: `CONFIRMED` or `RECONCILED`, not a reversal) with no split in a rent category (P4-D3), so no rent cash at all. A counted Transaction is always split (§34), so this is every confirmed inflow that is not rent: a deposit receipt, deposit interest, a refund, and also a rent payment classified under another category. It says "check whether one of these is rent", not "split first" (review on #137).

Both are counts (non-negative integers), read in §37.3's snapshot; a Transaction is in at most one. An empty `items` with `skipped.unconfirmed` > 0 tells the user to split and confirm first, and the split proposal above does the split; `skipped.noRentCash` > 0 asks to check the categories of those inflows. Nothing else in §37.3 changes.

- `decidedBefore` (VC-X-78; (Entscheidung des Projektinhabers, 2026-11-16): „**Zahl der ausgelassenen Paare:** ja, `skipped.decidedBefore`. Eigene kleine Zeile, nicht dringend.“): the **pairs** (Transaction, Tenant, term) of the run's window that fit — the term in the window (not a neighbour month) with a positive open amount equal to the candidate's available rent cash, the booking inside the term's booking window — but are left out because a reconciliation of exactly that pair is `REJECTED` or `RELEASED` and none of it is `SUGGESTED` or `CONFIRMED`. Counted before the uniqueness rules of §37.3 (whether the pair would also have been unique is not decided), so it counts pairs, not Transactions: one inflow fitting two decided terms counts twice, and it is not "a Transaction in at most one" like the other two. **Decided 2026-11-16 as built** (#379's question 3; (Entscheidung des Projektinhabers, 2026-11-16): „`decidedBefore` zählt Paare, wie gebaut. Der Hinweis spricht von Paaren, und ein Eingang, der zu zwei entschiedenen Terminen passt, ist zwei ausgelassene Entscheidungen.“). Read from §37.3's snapshot (`decided`, the candidates' pairs with such reconciliations) and counted by `countDecidedBefore` (`domains/rent-reconciliation/suggestion.ts`). The cockpit names the number after every run (#370's hint, now with the count).

### Tests (#126)

- **Domain:** the proposal with an exact amount, a lower and a higher one, adjustments, `ALREADY_SPLIT`; zero splits left out; the sum identity.
- **MRE client:** the lease of the Tenant list for the term (entry, exit and expense dates at the month boundary, a property without its record), then the term's `totalWithoutBalanceAmount` (floats rounded half-up once); a Tenant or term MRE does not have; the fake MRE's Tenants gain `properties[]` in `toOccupantData`'s shape; `mre.contract.test.ts` pins that shape (no `rents[]`, dates `DD/MM/YYYY`) at the baseline.
- **Repository / application:** the refusals in order; the DE snapshot; no MRE call on a `400`, `404` or `NOT_PROPOSABLE`.
- **Suggest:** `skipped` with an unconfirmed, a counted non-rent (a deposit receipt) and a counted rent inflow in the window, one outside it, an ignored one, and one of another Realm.
- **End to end:** the real-data shape (rent plus advance) through the proposal, `PUT …/splits` with it, `confirm`, then `suggest` finds it.

### The lease's property in the proposal (#368, VC-X-73, implemented)

**Status:** implemented in #374 (backlog VC-X-73); see "As implemented (VC-X-73)" below. It amends this section's MRE read, response and tests; the refusals, the arithmetic of the proposal and the other flags are unchanged. No migration.

**Decided by the owner on 2026-11-16 (chat)** (verbatim; Entscheidung des Projektinhabers, 2026-11-16):

> **#368, Objekt im Aufteilungsvorschlag: Ja.** Genau ein verknüpftes Objekt am Mietvertrag wird Bezug aller Teilbeträge, sonst leer mit Hinweis. Fehlt dem Aufteilungsvorschlag-DTO das Objekt des Mietvertrags, kommt es als kleine Ergänzung in §37.6 und ins Backend, bevor die UI es nutzt. …

**As the code stands (main 1fb2ddc):** the DTO lacks it, so the addition is needed. The response above names no property: `splits` carry `financialCategoryCode` and `amount` only, and `RentSplitProposalView` (`application/rent-split-proposal.ts`) has no property field. The MRE client already reads the lease that holds it: `readRentBreakdown` (`integrations/mre/http-mre-client.ts`) walks `properties[]` of the Tenant in `GET /tenants` and keeps an entry for the term only when it has its `property` record and its `entryDate`–`exitDate` encloses the term. It then drops the record. `mre.contract.test.ts` pins that record as an object with `_id` (the MRE property id) at the baseline `479d0ad`.

**The rule:**

- **The term's MRE properties:** `mrePropertyIds` are the `property._id`s of the lease entries that `rent` is summed from (the same entries, in the same enclosure check at the lease's frequency), distinct, in lease order. An `_id` that is not `^[0-9a-f]{24}$` is an unexpected answer (`503`, as any malformed MRE amount). The client keeps the ids only; the property's name and address in the record are dropped and never logged, like the rest of the Tenant.
- **The linked PropertyReference:** for each id, the Realm's PropertyReference with that `mrePropertyId` (§23.1's natural key, so at most one), whatever its `externalReferenceState` (§33 accepts every PropertyReference of the Realm on a split). DE reads it in a second short `REPEATABLE READ READ ONLY` read **after** the MRE read, because the ids are only known then. A PropertyReference linked in between is seen; one linked after the answer is not.
- **`propertyReferenceId`** is set when **exactly one** of the MRE properties that enclose the term is linked, however many enclose it: what counts is the number of linked properties, not of the lease's MRE properties (open question 1, decided 2026-11-16). The term's other, unlinked properties are named in `property.unlinkedMrePropertyIds` (in lease order; empty when there are none), and the whole amount goes to the linked one: a flat with a garage or parking space under one lease is the normal case, the garage usually has no object of its own in DE, and for tax both belong to the same letting. Otherwise it is `null`, and the reason says why:
  - `NO_PROPERTY_FOR_TERM`: no lease entry with a property record encloses the term;
  - `SEVERAL_PROPERTIES`: two or more of the enclosing properties are linked ("mehrere verknüpfte Objekte");
  - `PROPERTY_NOT_LINKED`: one or more enclose it, and the Realm has a PropertyReference for none of them.
- **Every proposed split** carries that `propertyReferenceId` (the same value on all, `null` when not set), so the proposal can go to `PUT …/splits` unchanged (§33.2: `propertyReferenceId` is optional there).
- **The note** ("sonst leer mit Hinweis"): a fourth flag `NO_PROPERTY_REFERENCE` with `details.reason` (one of the three above), `details.mrePropertyIds` and `details.unlinkedMrePropertyIds` (the unlinked ones among them: "`details` nennt die nicht verknüpften IDs"), raised exactly when `propertyReferenceId` is `null`. It is a flag like the others (data, not an error), so the proposal is still answered `200`. With a linked property and unlinked others there is no flag: `property.unlinkedMrePropertyIds` names them, and the client says so at the term („Der Mietvertrag umfasst außerdem 1 nicht verknüpftes Objekt; der ganze Betrag wird dem verknüpften Objekt zugeordnet.“).

**Response `200`, amended:** `{ transactionId, mreTenantId, mreRentTerm, amount, term: { rent, charges, adjustments, due }, property: { mrePropertyIds, propertyReferenceId, unlinkedMrePropertyIds }, splits: [{ financialCategoryCode, amount, propertyReferenceId }], unallocated, flags }`. Every existing field keeps its name, its value and its order of computation; a client that ignores the new fields sees the old answer.

**Example (synthetic):** a Tenant with one flat (MRE id `6a…01`) linked as PropertyReference `P`, term `2026100100`, inflow R + C: `property: { mrePropertyIds: ["6a…01"], propertyReferenceId: "P" }`, both splits with `propertyReferenceId: "P"`, no flags. The same lease with a garage `6a…02` added from 01/10/2026 and not linked: `property: { mrePropertyIds: ["6a…01", "6a…02"], propertyReferenceId: "P", unlinkedMrePropertyIds: ["6a…02"] }`, both splits with `"P"`, no flags (decided 2026-11-16). With the garage linked too, as PropertyReference `G`: `propertyReferenceId: null` on the property and on both splits, `unlinkedMrePropertyIds: []`, flag `NO_PROPERTY_REFERENCE` with `reason: "SEVERAL_PROPERTIES"`.

**Unchanged:** the refusals and their order (a `400`, `404` or `NOT_PROPOSABLE` still costs no MRE call and no second DE read); `rent`, `charges`, `due`, `adjustments`, the splits' amounts, `unallocated` and the three existing flags; the Realm rules (the MRE read carries the caller's Realm; the PropertyReference read is filtered to it, so another Realm's link of the same MRE property is never found); no write in DE or MRE, no AuditRecord.

**Tests the implementation needs:**

- **MRE client:** `mrePropertyIds` from the entries that enclose the term (an entry ended before the term, one starting after it, one without its record, the same property twice), a malformed `_id` → `UNAVAILABLE`; the record's other fields leave no trace in the result or an error message; the fake MRE's Tenants carry `property: { _id }` as the contract pins it.
- **Application:** each reason and the flag with its details; the PropertyReference of another Realm with the same `mrePropertyId` not found; a `MISSING` PropertyReference still taken; no PropertyReference read on a refusal.
- **API and end to end:** the amended response shape; the proposal applied through `PUT …/splits` keeps the property on every split; Realm isolation.
- **Mutations** (each alone, restored byte for byte): "exactly one" relaxed to "the first"; the enclosure check skipped for the ids (a property ended before the term counts); the Realm filter dropped from the PropertyReference read; the flag not raised when `null`; the `propertyReferenceId` set on the first split only.

**Open questions for review** (numbered across §32.6, §37.6 and §37.7, as in the spec PR):

1. **"Genau ein verknüpftes Objekt am Mietvertrag":** **Proposal:** the reading of #368, "Hat der Mietvertrag des Termins genau ein Objekt, und ist es verknüpft": exactly one MRE property encloses the term, and it is linked; a lease with a flat and a garage gets no property (`SEVERAL_PROPERTIES`), even when only the flat is linked. **Alternative:** exactly one of the enclosing properties is linked, and it is taken even when others are not, so the garage's share of the rent would be booked on the flat.
   **Decided 2026-11-16: the alternative** (a change of the proposal built in #374; Entscheidung des Projektinhabers, 2026-11-16): „Wohnung und Garage: Änderung. Entscheidend ist die Zahl der verknüpften Objekte, nicht der MRE-Objekte des Vertrags. Umfasst der Termin mehrere MRE-Objekte, von denen genau eines in DE verknüpft ist, wird dieses Objekt Bezug aller Teilbeträge, und der Termin nennt die nicht verknüpften („Der Mietvertrag umfasst außerdem 1 nicht verknüpftes Objekt; der ganze Betrag wird dem verknüpften Objekt zugeordnet.“). Erst zwei oder mehr verknüpfte Objekte ergeben „mehrere Objekte“ und einen leeren Bezug. Begründung: Wohnung plus Garage oder Stellplatz in einem Vertrag ist der Normalfall, die Garage hat in DE meist kein eigenes Objekt, und steuerlich gehören beide zur selben Vermietung. Als Folge-PR: `soleTermProperty` prüft die Verknüpfung je ID, `details` nennt die nicht verknüpften IDs, §37.6 Frage 1 entsprechend entschieden.“ The rule above is amended accordingly.

**Questions 2–4 of the implementation PR #374, decided 2026-11-16 as built** (Entscheidung des Projektinhabers, 2026-11-16; no code change):

2. **The hint before saving** a rent category without an object: „Fester Hinweis, kein Bestätigungsschritt.“ A permanent warning above „Aufteilung speichern“ while the draft has such rows; no extra click.
3. **The hint after saving:** „Hinweis bleibt nach dem Speichern, solange die Buchung bearbeitbar ist.“
4. **`RENT_OPERATING_COST_SETTLEMENT`:** „Betriebskostenabrechnung zählt als Mietkategorie.“ (for the hint, P4-D3's list).

The ui-guide paragraph of #374's question 5 is in ui-guide §6.6 step 2: „Absatz für ui-guide §6.6: okay, mit der Anpassung aus Punkt 1.“

**As implemented (VC-X-73, #374; open question 1 as decided on 2026-11-16 in the follow-up PR):** as specified above. #374 first built open question 1 as its proposal (exactly one enclosing MRE property, and it linked); the follow-up PR implements the decision of 2026-11-16 (the number of linked properties counts). Narrowest readings where the text leaves room, each listed in the PR for the owner:

- the links of all the term's MRE properties are read in one query (`PostgresPropertyReferenceRepository.findLinkedIds`, its own `REPEATABLE READ READ ONLY` transaction, filtered by the Realm, any `externalReferenceState`); with no MRE property no DE read is made. `soleTermProperty` then counts the linked ones per id;
- the unlinked ids are a field of `property` (`unlinkedMrePropertyIds`, always present, empty when none), and also in the flag's `details` when there is no object; with exactly one linked there is no flag;
- the `_id` check (`^[0-9a-f]{24}$`, else `UNAVAILABLE`) applies to the entries that enclose the term, the ones whose ids are kept; an entry outside the term or without its record is skipped before it, as before;
- `NO_PROPERTY_REFERENCE` is the last flag, after `ALREADY_SPLIT`.

The cockpit takes it over (#368, same PR): „Vorschlag in Aufteilung übernehmen“ sets the proposed object as „Bezug: Objekt“ of every row of that term, or leaves „Kein Bezug“ with the flag's reason shown at the term and a note after the takeover; the proposal table shows the object per line. Since the follow-up PR the term names unlinked objects beside the linked one („Der Mietvertrag umfasst außerdem N nicht verknüpftes Objekt“ / „N nicht verknüpfte Objekte; der ganze Betrag wird dem verknüpften Objekt zugeordnet.“), `SEVERAL_PROPERTIES` reads „mehrere verknüpfte Objekte“, and `PROPERTY_NOT_LINKED` with more than one MRE property reads „Keines der Objekte des Mietvertrags ist in DE verknüpft.“; the client also refuses an answer whose unlinked ids are not the term's own, or whose object is not the one linked property (unlinked ≠ all ids but one). Before saving, a rent category (`RENT_BASE`, `RENT_OPERATING_COST_ADVANCE`, `RENT_OPERATING_COST_SETTLEMENT`) without an object gets a hint at the save button, no blocker (Entscheidung des Projektinhabers, 2026-11-16). The two questions of the follow-up PR (#376) are decided as built (Entscheidung des Projektinhabers, 2026-11-16): „**Text bei mehreren verknüpften Objekten ohne Zahl:** reicht.“ and „**Terminschlüssel bei jeder Änderung der Mieter-ID leeren:** ja, so lassen.“ The client refuses a proposal whose splits name different objects, or whose object and flag disagree.

## 37.7 Choosing the Tenant and the term: the Realm's Tenants and a Tenant's terms (#364, VC-X-72, implemented)

**Status:** implemented in #375 (backlog VC-X-72), backend and cockpit in one PR; open questions 2–4 **decided by the owner on 2026-11-16 as built** (as proposed); the cockpit's window changed by the same decision to the second month before through the month after the booking date; see "As implemented (VC-X-72)" below. Two reads, no write, no migration. They add two routes to §37's route list; nothing of §37.1–37.6 changes. The routes that take `mreTenantId` and `mreRentTerm` (§37.1, §37.2, §37.6) keep them as they are, so a typed id stays possible.

**Decided by the owner on 2026-11-16 (chat)** (verbatim; Entscheidung des Projektinhabers, 2026-11-16):

> **#364, Mieter und Termin auswählen: Ja, mit einer Ergänzung.** Mieter-IDs aus den bisherigen Zuordnungen des Bestands und die Termine des gewählten Mieters als Liste, weiter ohne Namen. Die Terminliste braucht einen DE-Read, der die Miettermine eines Mieters aus MRE liefert (DE liest sie heute schon für Vorschlag und Aufteilungsvorschlag, nur nicht als Liste). Dafür zuerst ein kurzer Spec-Abschnitt in api-design, dann Backend, dann UI. Die ID bleibt zusätzlich als Freitext erlaubt, für einen Mieter ohne bisherige Zuordnung.

- **Domain owner and authorization:** as §37.1. Every route under `/api/v1` is guarded: no or an invalid token is `401`, a caller who is not a member of the Realm or has no DE role is `403` (only the MRE Realm role `administrator` has DE access; `renter` has none, mre-integration §47.1). Both reads answer from the caller's Realm only.
- **No names:** neither read asks MRE for a name, and the MRE client keeps no name or contact data (mre-integration §20.1). Names come later through the Persons with an MRE reference (owner's decision of 2026-11-11 on #353, point 8). Until then the cockpit shows the ids.

### (a) The Tenant ids: does `GET /rent-reconciliations` suffice?

No, so a small read of its own follows. `GET /rent-reconciliations` (§37.1) lists **reconciliations**, not Tenants. It has an `mreTenantId` filter, but no distinct option and no grouping. To build the list of Tenants the cockpit would page through **every** reconciliation of the Realm (at most 200 per page) and drop the duplicates itself. That list grows by one row per Tenant, term and payment each month. Each page is its own snapshot, so the pages can shift between two calls. The distinct Tenants are few and stay few; the reconciliations do not.

### `GET /api/v1/rent-reconciliations/tenants`

- **Query** (strict, §58W): `page` (1–1,000,000, default 1) and `pageSize` (1–200, default 50), the shared paging of §58W. No filter. Unknown parameters are `400`.
- **Items:** one per distinct `mreTenantId` among the Realm's reconciliations of **any** status (open question 2):
  - `mreTenantId`;
  - `latestMreRentTerm`: the highest term key among them;
  - `reconciliationCount`: how many reconciliations name the Tenant, any status;
  - `latestCreatedAt`: the `createdAt` of the Tenant's latest reconciliation.
- **Order:** `latestCreatedAt` descending, then `mreTenantId`, so the Tenant matched last comes first and pages are stable.
- **Response `200`:** `{ items, page, pageSize, total }` (§11), with `total` and `items` in one snapshot. A Realm without reconciliations answers an empty page, never `404`.
- **No MRE call:** the ids come from DE alone. A Tenant deleted in MRE since then is still listed; the term read below then answers `NOT_RETURNED`.
- **In the database:** a `GROUP BY mre_tenant_id` over the Realm's `rent_payment_reconciliation` rows, served by `rent_payment_reconciliation_term_idx (mre_realm_id, mre_tenant_id, mre_rent_term)` (0030). No migration.
- **Route order:** `tenants` is no UUID, so the route is registered before `GET /rent-reconciliations/{reconciliationId}`, which would answer it `400`.

### (b) `GET /api/v1/rent-reconciliations/terms/{mreTenantId}?from=YYYY-MM&to=YYYY-MM`

The list beside §37.2's single term `GET …/terms/{mreTenantId}/{mreRentTerm}`: the Tenant's terms in a window, each with its amount due from MRE and DE's matched cash.

- **Path:** `mreTenantId` as §37.1 (`^[0-9a-f]{24}$`, `400 INVALID_FORMAT`).
- **Query** (strict): `from` and `to` as `YYYY-MM`, both required (`400 REQUIRED`, `400 INVALID_FORMAT`); `from` ≤ `to` (`400 INVALID_RANGE`); at most 12 months inclusive (`400 RANGE_TOO_LONG`). These are the window rules and codes of §37.3's `suggest` (open question 3). Unknown parameters are `400`.
- **MRE side,** read live with the caller's token, outside any database transaction (P4-D8), with what DE already reads for `suggest` and the split proposal:
  1. `GET /tenants` of the Realm (`listTenantIds`, mre-integration §20.1): only the `_id`s are kept. The Tenant is not among them → `mreStatus = NOT_RETURNED`, and nothing more is asked of MRE;
  2. for each month of the window, `GET /rents/:year/:month` (`listRentTerms`, §37.3), kept only for `mreTenantId`. Of each rent only the Tenant's `_id`, the `term` and `totalWithoutBalanceAmount` are read, and the occupant object is dropped (as §37.3).
  - `mreStatus`: `AVAILABLE` when every call answered. `NOT_RETURNED` as above. `UNAVAILABLE` when MRE is down or any call gives an unexpected answer, a single month included: no partial MRE list. A refused token or caller is still `401` / `403` (§37.1), never degraded.
  - `amountDue` per term: `totalWithoutBalanceAmount` as Money, rounded half-up to the cent as §37.2 (exponent notation included).
  - Which terms MRE lists for a month is MRE's: a monthly lease has one term per month, ending in `0100`. DE checks the form of the key (`^\d{10}$`) and no frequency.
- **DE side,** in one `REPEATABLE READ READ ONLY` snapshot, answered whatever `mreStatus` is (BR-MRE-004: an outage never hides DE's matches): the Realm's reconciliations of `mreTenantId` whose term key's `YYYYMM` lies in the window. `matchedTotal` per term = Σ `matchedAmount` of the `CONFIRMED` ones (as §37.2).
- **Items:** one per term key found on either side, so a term DE matched but MRE no longer lists still appears:
  - `mreRentTerm` (the 10-digit key `YYYYMMDDHH`) and `month` (`YYYY-MM`, its first six digits);
  - `inMre`: whether MRE's month read listed it (`null` unless `AVAILABLE`);
  - `amountDue`: MRE's (Money), `null` unless `AVAILABLE` and listed;
  - `matchedTotal`: DE's (Money, `0.00` when none);
  - `reconciliationCount`: DE's reconciliations of the term, any status;
  - `coverage` and `openAmount`: `coverageOf(amountDue, matchedTotal)` of §37.2, `null` whenever `amountDue` is `null`.
  - `returnHints`: the hints of a returned rent on the pair's `CONFIRMED` reconciliations, `{ reconciliationId, returnTransactionId, returnBookingDate }` sorted by `reconciliationId`, `[]` when there is none ([§37.15](#3715-a-returned-rent-the-hint-miete-zurückgebucht-zuordnung-prüfen-vc-x-137-implemented-migration-0089), VC-X-137). It changes no other field.
- **Order:** `mreRentTerm` descending (the newest term first).
- **Response `200`:** `{ mreTenantId, from, to, mreStatus, items }`. Not paged: a window of at most 12 months holds at most one term per month for a monthly lease, and the window bounds the rest.
- **Tenant not found:** an unknown Tenant, a Tenant of another Realm and one deleted in MRE are not `404`. They answer `200` with `mreStatus = NOT_RETURNED` and the DE side, as §37.2 answers an unknown term: the read describes. (open question 4) A deleted Tenant's earlier matches stay visible. A malformed id is `400`.
- **Realm isolation:** the DE side is filtered to the caller's Realm. Each MRE call carries the caller's Realm in `organizationid`, so another Realm's Tenant is not in the list (`NOT_RETURNED`) and its rents are not in the months.
- **Cost:** at most 13 MRE calls per request (the list and 12 months), each reading the whole Realm's list or month. That is as many as `suggest` makes for a 12-month window (14), and the cockpit asks only after a Tenant is chosen.
- **In the code:** a use case beside `getRentTerm` (§37.2) built from the existing ports (`listTenantIds`, `listRentTerms`, the reconciliation read by Tenant and term range, `coverageOf`); no new MRE route and no new MRE parse. The fake MRE and `mre.contract.test.ts` need nothing new: both reads are pinned already (§20.1, §37.3).

### What the cockpit does with them (pointer; UI after the backend)

Choose a Tenant from (a), or type an id for a Tenant without an earlier reconciliation. Then choose a term from (b), for the Buchungsdetail's "Aufteilungsvorschlag aus MRE" (§37.6) and "Manuell zuordnen" (§37.1). The window comes from the cockpit (e.g. around the booking date); the UI text belongs in ui-guide with the UI PR.

### Inventory

Both routes change `docs/development/api-inventory.md` (`yarn api:inventory`, 174 → 176 routes with VC-X-72 alone). The cockpit's pin (`webapps/cockpit/src/gate/backend-pin.ts`, `BACKEND_PIN` and `USED_ROUTES`) moves in the implementation PR or, at the latest, in the UI PR that calls them.

### Tests the implementation needs

- **(a):** Tenants of several reconciliations and statuses counted once each; the order with equal `latestCreatedAt`; paging over more than one page; another Realm's reconciliations never listed; an unknown parameter `400`; the route not swallowed by `/{reconciliationId}`; no MRE call (the fake's call count unchanged).
- **(b):** the query `400`s; `AVAILABLE` with a term on both sides, on the MRE side only and on the DE side only (`inMre: false`); `matchedTotal` over `CONFIRMED` only; coverage at its boundaries (as §37.2); `NOT_RETURNED` for an unknown Tenant and for one of another Realm, both with the DE side; `UNAVAILABLE` when one month of the window fails, with the DE side; `401` / `403` passed through; nothing of a Tenant but the ids in the result or a log; the window edges (a term of the month before `from` and after `to` not listed).
- **Mutations** (each alone, restored byte for byte): the Realm filter dropped from either DE read; `RELEASED` summed into `matchedTotal`; a failed month skipped instead of `UNAVAILABLE`; the DE-only terms left out; the Tenant check skipped (an unknown Tenant answered `AVAILABLE` with an empty list); the window's upper bound exclusive.

### As implemented (VC-X-72, #375)

As specified above, with open questions 2–4 read as their proposals until the owner answers them: (a) counts reconciliations of any status; (b) takes `from` and `to` as required, at most 12 months; an unknown Tenant answers `200` with `NOT_RETURNED`. Where the text leaves room, the narrowest reading, each listed in the PR for the owner:

- **Code:** the port `RentTenantTermQueries` (`domains/rent-reconciliation/tenant-terms.ts`), its PostgreSQL store `PostgresRentTenantTermQueries` (`rent-tenant-terms-store.ts`, each read in its own `REPEATABLE READ READ ONLY` transaction, filtered by the Realm), and the use cases `listRentTenants` and `getTenantTerms` (`application/rent-tenant-terms.ts`). `RentReconciliationRepository` and the MRE client are unchanged; the Tenant check is the existing `mreTenantLookup` (`GET /tenants`, §20.1), the months the existing `mreMonthReader` (§37.3).
- **Order of the reads in (b):** MRE first (the Tenant, then the months from `from` to `to` one after the other), then DE's snapshot. `NOT_RETURNED` asks no month. Any call MRE cannot answer (`MreUnavailableError`, an unexpected shape included) is `UNAVAILABLE` for the whole list; a refused token or caller stays `401` / `403`.
- **MRE's months:** of each month only the rents of `mreTenantId` whose key starts with that month's `YYYYMM` are kept; a key of another month in a month's answer is left out, so the list never holds a term outside the window. A term listed twice keeps the last amount read.
- **DE's window:** term keys from `{from}0000` up to, not including, the first key of the month after `to` (`{to+1}0000`), text comparison on the 10-digit key, as `rent_payment_reconciliation_term_idx` orders it.
- **Query check:** (b) shares `suggest`'s refinement (§37.3), so the codes are the same, including its reading of a malformed month: a `from` that fails `YYYY-MM` can still add `INVALID_RANGE` or `RANGE_TOO_LONG` on `to` when both strings compare (as `suggest` answers today).
- **Goldens:** the records of VC-X-65 and VC-X-66 (`error-answers-golden`, `express-behaviour-golden`) predate the two routes; their walks leave them out by an explicit list, with a counter-check that the list is exactly the routes the records do not hold. `api/rent-tenant-terms.test.ts` tests their answers. The §58W walk (`api/query-parameters.test.ts`) and the Phase-4 Realm-isolation table cover both.
- **Inventory and pin:** 174 → 176 routes. The cockpit's `BACKEND_PIN` names this PR's backend commit (it reaches `main` with the merge), `USED_ROUTES` gains both routes.
- **Cockpit:** in „Aufteilungsvorschlag aus MRE“ and „Manuell zuordnen“, „Mieter aus bisherigen Zuordnungen“ lists the first page of (a) (200, the largest page) and „Miettermin aus MRE“ the terms of (b) around the booking date (#375: from the month before to the month after; since the follow-up PR from the **second** month before to the month after, see below). A choice fills the MRE id and the term key beside it; both fields stay editable, for a Tenant without an earlier match and for a key outside the window or while MRE is not reachable. No name anywhere. The UI text is in ui-guide §6.6 step 2 (the paragraph of #375 with the window of the decision below).
- **Window changed (follow-up PR, Entscheidung des Projektinhabers, 2026-11-16, on #375):** „**Zeitfenster: ändern** auf zwei Monate davor bis einen Monat danach. Nachzahler sind häufiger als Vorauszahler; vier MRE-Monatsreads sind vertretbar.“ The cockpit (`termWindow`, `webapps/cockpit/src/rent/term-choice.ts`) asks (b) for `from` = the second month before the booking month and `to` = the month after it: four months, so four MRE month reads and one Tenant read, well inside the route's twelve. A booking of 1 October 2026 asks `?from=2026-08&to=2026-11`. The route is unchanged; only the window the cockpit sends moved. The same decision keeps the term key typable („**Terminschlüssel eintippbar:** behalten.“) and the first page of 200 Tenants without paging („**200 Mieter:** reicht, keine Seiten.“).

### Open questions for review (numbered across §32.6, §37.6 and §37.7, as in the spec PR)

2. **Which reconciliations name a Tenant for (a).** **Proposal:** any status: each one names a Tenant MRE returned when it was made, a `REJECTED` suggestion included. **Alternative:** `CONFIRMED` and `RELEASED` only, the matches a person made or confirmed. **Decided by the owner on 2026-11-16: as proposed** (as built in #375; „**Mieterliste über alle Status**, auch abgelehnte: ja.“ and „**§37.7 Fragen 2–4 wie gebaut:** ja.“; Entscheidung des Projektinhabers, 2026-11-16).
3. **The window of (b).** **Proposal:** `from` and `to` required, at most 12 months, as `suggest`; the cockpit sets them, e.g. from the month before the booking date to the month after. **Alternative:** both optional, default the 12 months up to the current month (Europe/Berlin). **Decided by the owner on 2026-11-16: as proposed for the route** (`from`/`to` required, at most 12 months), **the cockpit's window changed** to the second month before through the month after the booking date (see "As implemented (VC-X-72)"; Entscheidung des Projektinhabers, 2026-11-16).
4. **An unknown Tenant in (b).** **Proposal:** `200` with `mreStatus = NOT_RETURNED` and the DE side, as §37.2. **Alternative:** `404 NOT_FOUND` with `details.mreTenantId` when MRE does not list the Tenant **and** DE has no reconciliation of it. **Decided by the owner on 2026-11-16: as proposed** (as built in #375; Entscheidung des Projektinhabers, 2026-11-16).


## 37.8 The month overview: every rent term of a month with its open amount (#440, VC-X-86, implemented: no migration)

**Amendment implemented (VC-X-137, Entscheidung des Projektinhabers, 2026-12-27; migration 0089):** each item carries `returnHints`, a returned rent and its hint, [§37.15](#3715-a-returned-rent-the-hint-miete-zurückgebucht-zuordnung-prüfen-vc-x-137-implemented-migration-0089).

**Status:** **implemented in #447** (VC-X-86), backend and cockpit in one pull request; see "As implemented (VC-X-86)" at the end of this section. One read, no write, no migration, no new MRE call. The nine open questions were decided by the owner on 2026-12-10, eight as proposed and question 5 (the order) changed; see "Decisions (Entscheidung des Projektinhabers, 2026-12-10)". The rules below are the decided rules, with the order and the counter as written there.

**What it amends:** §37's route list gains one route. Nothing of §37.1–§37.7 changes: no status, no field and no answer of an existing route. The route reuses §37.2's `coverageOf` and `matchedTotal`, §37.7's `mreStatus` and its per-term item, and §37.3's MRE month read (`mreMonthReader`).

**Unchanged guarantees:** MRE's amount due and DE's matched cash stay **next to each other, never merged** (ADR-004A, §37.2); MRE's own payments never enter `matchedTotal` or the coverage (BR-RENT-001); Realm isolation (the DE side filtered to the caller's Realm, the MRE call carrying the caller's Realm in `organizationid`); no name or contact data of a Tenant is read, kept, logged or answered (mre-integration §20.1, §37.7 "No names"); BR-MRE-004 (an MRE outage never hides DE's matches); every money sum and every rounding of §37.2. `docs/development/ui-guide.md` is not touched by this spec; the UI PR adds a short paragraph to ui-guide §6.6 (decision 9).

**Why a section of its own, numbered 37.8:** it is a read of §37's Rent Reconciliation API beside §37.2 and §37.7; §37.7 is the last subsection of §37 on main `502ea3d` and no remote branch carries a §37.8. Backlog VC-X-86 is the next free cross-cutting number (VC-X-85 is the highest on main and on every remote branch).

### The decided basis (verbatim)

Issue #440 („Mietabgleich: Monatsübersicht mit offenen Mietbeträgen“), its acceptance criteria (verbatim):

> - [ ] Für den gewählten Bestand und Monat zeigt die Übersicht die fälligen Miettermine je Mietverhältnis.
> - [ ] Pro Termin sind der Sollbetrag laut MicroRealEstate, die Summe bestätigter Zuordnungen und der offene Betrag sichtbar. Teilzahlungen und Überzahlungen sind erkennbar.
> - [ ] Termine ohne Zuordnung erscheinen ebenfalls. Wenn der Sollbetrag nicht abrufbar ist, wird der offene Betrag als unbekannt angezeigt.
> - [ ] Aus der Liste lässt sich die vorhandene Detailansicht des jeweiligen Miettermins öffnen.

The owner's decision (Entscheidung des Projektinhabers, 2026-12-10):

> **#440, Monatsübersicht: ja, neue Backend-Route, Spec zuerst.** Mit vorhandenen Abrufen geht es nicht, weil `…/terms/{mreTenantId}` nur Mieter kennt, zu denen DE schon eine Zuordnung hat; das Issue will gerade die Termine ohne Zuordnung. Also §37.8: `GET /rent-reconciliations/months/{YYYY-MM}`, ein MRE-Monatsread über den vorhandenen `mreMonthReader` plus die DE-Zuordnungen des Monats, je Termin Soll, bestätigt zugeordnet, offen, `coverage`, mit `mreStatus` wie in §37.7 und `UNAVAILABLE` ohne Teilliste. Keine Migration, kein neuer MRE-Aufruf. Reihenfolge wie immer: Spec-PR mit Fragen, meine Antworten, dann Backend und UI.

### As the code stands (main `502ea3d`; paths relative to `services/de-backend/src/` unless named otherwise)

1. **The MRE month read exists and is wired.** `mreMonthReader(client)` (`wiring.ts`) wraps `MreClient.listRentTerms(token, realm, year, month)` with the caller's own bearer token; the port is `MreMonthReader` (`application/rent-reconciliations.ts`), each rent an `MreMonthRentView { mreTenantId, term, amountDue }`. `main.ts` hands it to `suggestReconciliations` (§37.3) and `getTenantTerms` (§37.7 (b)).
2. **What that read parses.** `HttpMreClient.listRentTerms` (`integrations/mre/http-mre-client.ts`) calls `GET /rents/:year/:month` and parses `monthDto`: per rent only `_id` (`^[0-9a-f]{24}$`), `term` (an integer, kept as text and checked `^\d{10}$`) and `totalWithoutBalanceAmount`, rounded half-up to the cent (`toCents`, §37.2). The occupant object with names and contacts, the properties, the lease and MRE's payments are dropped unread. An unexpected shape or amount is `MreClientError('UNAVAILABLE')`; an issue path, never a value, goes into the message. MRE's `404` on this route is read as `FORBIDDEN` (MRE's `checkOrganization` answers `404` for a Realm the caller is not a member of), so it is a `403`, not an outage.
3. **So the month read knows the Tenant id, the term key and the amount due, nothing else.** In MRE the Tenant document is the occupant with its lease (`leaseId`, `beginDate`/`endDate`/`terminationDate`, mre-integration §6), so `mreTenantId` is the reference of the Mietverhältnis; there is no separate lease id in the read, and none is added here (no new MRE parse).
4. **§37.7 (b) is per Tenant.** `getTenantTerms` (`application/rent-tenant-terms.ts`) asks `lookupMreTenant` (`GET /tenants`) and then `readMreMonth` for each month, keeps only the rents of one `mreTenantId` whose key starts with the month's `YYYYMM`, and reads DE through `RentTenantTermQueries.tenantTerms(realm, mreTenantId, fromTerm, beforeTerm)` (`domains/rent-reconciliation/tenant-terms.ts`, store `infrastructure/postgres/rent-tenant-terms-store.ts`, one `REPEATABLE READ READ ONLY` transaction filtered by the Realm). A Tenant without any reconciliation is not in §37.7 (a)'s list, so the cockpit cannot reach its terms except by typing the id: the gap the owner names.
5. **The coverage.** `coverageOf(amountDue, matchedTotal)` and `matchedTotalOf` (`domains/rent-reconciliation/reconciliation.ts`): `COVERAGES = UNMATCHED | PARTIALLY_MATCHED | MATCHED | OVERPAID`; `openAmount` = `amountDue` − `matchedTotal`, signed; `matchedTotal` sums the `CONFIRMED` reconciliations only. A written-back reconciliation stays `CONFIRMED` (its `mreWriteBackState` is a separate field, §37.4), so it is summed; `SUGGESTED`, `REJECTED` and `RELEASED` are not.
6. **`mreStatus`** is `MreStatus = AVAILABLE | NOT_RETURNED | UNAVAILABLE` (`application/rent-reconciliations.ts`).
7. **The route file.** `api/rent-reconciliations.ts` validates `YYYY-MM` as `yearMonth = ^\d{4}-(0[1-9]|1[0-2])$` (§37.3's `suggest`, §37.7 (b)'s `from`/`to`); a failed regex is `400 INVALID_FORMAT` (`api/validation.ts`). `GET /rent-reconciliations/:reconciliationId` is registered after the fixed paths (`tenants`, `terms/…`), which it would otherwise answer `400`.
8. **The DE index.** `rent_payment_reconciliation_term_idx (mre_realm_id, mre_tenant_id, mre_rent_term)` and `rent_payment_reconciliation_list_idx (mre_realm_id, created_at DESC, id DESC)` (migration 0030). Neither has the term key right after the Realm.
9. **The cockpit.** `webapps/cockpit/src/ui/rent/RentArea.tsx` serves `…/mietabgleich` (suggest form and reconciliation list), `…/mietabgleich/<reconciliationId>` and `…/mietabgleich/termin/<mreTenantId>/<mreRentTerm>`, the latter rendered by `TermCoverageView` (`TermCoverage.tsx`, §37.2's read; URL in `webapps/cockpit/src/routing.ts`). The Tenant is shown by `TenantText` (`RentParts.tsx`): „Mieter in MRE“ and the id, never a name. `rent-labels.ts` has the texts of `mreStatus` and `coverage`, including `null` („Keine Aussage möglich …“).

### `GET /api/v1/rent-reconciliations/months/{month}`

- **Domain owner and authorization:** as §37.1 and §37.7. No or an invalid token `401`, a caller without DE access in the Realm `403`, the identity provider not reachable `503` (the access guard, mre-integration §47.1). The Realm is the caller's (`organizationid`); there is no Realm or Bestand parameter.
- **Path:** `month` as `YYYY-MM` with a real month, exactly §37.3's `yearMonth` (`^\d{4}-(0[1-9]|1[0-2])$`); anything else `400 VALIDATION_ERROR` with `field: "month"`, `code: "INVALID_FORMAT"` (`2026-13`, `2026-1`, `202612`, `2026-12-01`). No range check beyond the form: a past or future month is answered as MRE answers it (decision 4).
- **Query:** none. Any parameter is `400` (§58W, `INVALID_FORMAT` per parameter).
- **Route order:** the path cannot collide with `GET /rent-reconciliations/{reconciliationId}`, wherever it is registered: that route takes exactly **one** segment after `/rent-reconciliations/`, and `months/{month}` has **two**; Express matches whole segments, so `/rent-reconciliations/months/2026-12` never reaches the `{reconciliationId}` handler and is never answered `400` for an invalid `reconciliationId`. This differs from §37.7's `tenants`, a single segment that `{reconciliationId}` would take and that must therefore be registered before it. No other `GET` of §37 has two segments that could take the path: `terms/{mreTenantId}` begins with the fixed word `terms`, and the two-segment routes under `{reconciliationId}` (`/confirm`, `/reject`, …) are `POST`s. (Corrected in the implementation PR; the spec said "registered before …, as §37.7's `tenants`", which named the wrong reason.)
- **MRE side,** read first, live, with the caller's token, outside any database transaction (P4-D8): **one** call of the existing `mreMonthReader` for the month (`GET /rents/:year/:month`). No `GET /tenants`, no per-term read, no new parse.
  - Of each rent only `mreTenantId`, `term` and `amountDue` are used, as the client returns them (point 2 above). A rent whose key does not start with the month's `YYYYMM` is left out, as in §37.7's implementation, so no item lies outside the month.
  - A key listed twice for the same Tenant keeps the last amount read (as §37.7).
  - `mreStatus` (the values of §37.7):
    - `AVAILABLE`: MRE answered; its rents are the month's MRE terms (possibly none);
    - `UNAVAILABLE`: MRE down, a timeout, or an unexpected answer (`MreUnavailableError`, an unexpected shape or amount included). **No partial MRE list:** no MRE term and no `amountDue` is answered, not even of rents that parsed;
    - `NOT_RETURNED` does **not** occur here: the read asks no single Tenant or term, and a month without rents is `AVAILABLE` with no MRE terms.
  - A refused token or caller (`401` / `403`, MRE's `404` on the Realm included, point 2) is answered as that error, never degraded to `UNAVAILABLE` (§37.1).
- **DE side,** in one `REPEATABLE READ READ ONLY` snapshot after the MRE read, answered whatever `mreStatus` is (BR-MRE-004): the Realm's reconciliations of **any** Tenant whose term key lies in [`YYYYMM0000`, first key of the next month) (text comparison on the 10-digit key, as §37.7), with their status and `matchedAmount`. Through a new method on the existing port (`RentTenantTermQueries`, e.g. `monthTerms(realm, fromTerm, beforeTerm)`); no new table, column or index.
- **Items:** one per (`mreTenantId`, `mreRentTerm`) found on either side, as §37.7 (b) (decision 3 for the DE-only ones and for `UNAVAILABLE`):
  - `mreTenantId`: the MRE id of the Tenant, which is the reference of the Mietverhältnis (point 3). No name, no property, no lease field;
  - `mreRentTerm`: the 10-digit key `YYYYMMDDHH`;
  - `inMre`: whether MRE's month read listed the pair; `null` unless `AVAILABLE`;
  - `amountDue`: MRE's amount due without the carried balance (`totalWithoutBalanceAmount`, P4-D4), Money as §31; `null` unless `AVAILABLE` and listed. This is the Soll;
  - `matchedTotal`: Σ `matchedAmount` of the pair's `CONFIRMED` reconciliations, Money, `0.00` when none (decision 1). This is „bestätigt zugeordnet“;
  - `reconciliationCount`: the pair's reconciliations of any status (as §37.7);
  - `coverage` and `openAmount`: `coverageOf(amountDue, matchedTotal)` of §37.2, `null` whenever `amountDue` is `null`. `openAmount` is signed: negative when overpaid (decision 2). This is „offen“.
- **Order (decision 5, sorted in the backend, deterministic):** open terms first. The sort key of an item is (group, `mreTenantId` ascending, `mreRentTerm` ascending), with
  - **group 1:** `coverage` is not `MATCHED` **and** `reconciliationCount = 0` (a term without any reconciliation: „darunter zuerst die ohne jede Zuordnung“);
  - **group 2:** every other item whose `coverage` is not `MATCHED`: `PARTIALLY_MATCHED`, `OVERPAID`, and an `UNMATCHED` term with only `RELEASED`, `REJECTED` or `SUGGESTED` reconciliations (`reconciliationCount > 0`);
  - **group 3:** `coverage = MATCHED` (including `0.00` of `0.00`).
  - **`coverage = null`** (`UNAVAILABLE`, or `inMre: false`) counts as **not `MATCHED`**, so as open: group 1 with `reconciliationCount = 0`, else group 2. Every such item comes from DE's side and so has a reconciliation, which puts it in group 2. (This placement is a reading of the decision's „Deckung nicht MATCHED“: an unknown coverage is not a confirmed one.)
  - Keys compared as text (ids are lowercase hex, term keys 10 digits), so the order is the same in every run; the cockpit shows the items in the route's order and does not re-sort.
- **Response `200`:**

  ```json
  {
    "month": "2026-12",
    "mreStatus": "AVAILABLE",
    "items": [
      {
        "mreTenantId": "6650f1a2b3c4d5e6f7a8b9c0",
        "mreRentTerm": "2026120100",
        "inMre": true,
        "amountDue": { "amount": "850.00", "currency": "EUR" },
        "matchedTotal": { "amount": "400.00", "currency": "EUR" },
        "reconciliationCount": 1,
        "coverage": "PARTIALLY_MATCHED",
        "openAmount": { "amount": "450.00", "currency": "EUR" }
      }
    ]
  }
  ```

  (synthetic ids and amounts). Not paged: a month holds at most the Realm's MRE rents of that month plus DE's matched terms of it, the same set `suggest` already reads per month. No sums over the items (decision 6), and no count fields: the counter of decision 6 is counted by the cockpit from the items (below).
- **Never `404`:** a month without MRE rents and without DE reconciliations answers `200` with `items: []` and the `mreStatus` of the read.
- **Realm isolation:** the DE read is filtered to the caller's Realm; the MRE call carries the caller's Realm in `organizationid`, so another Realm's rents are not in the month (pinned in `mre.contract.test.ts` since §37.3: "another Realm's month does not list it").
- **Cost:** one MRE call per request (as each month of §37.7 (b)), reading the Realm's whole month, plus one DE read. The DE read has no index with the term key right after the Realm (point 8): it reads the Realm's range of `rent_payment_reconciliation_term_idx` or the Realm's rows. With one row per Tenant, term and payment that is small for a private landlord's Realm; the implementation shows the plan in its PR. A new index would need a migration, which the decision excludes; should the plan be unacceptable, that comes back to the owner as a question, not as a silent migration.
- **In the code (pointer):** a use case beside `getTenantTerms` (`application/rent-tenant-terms.ts`, or a sibling file if the 600-line limit requires it) from `readMreMonth`, the new port method, `matchedTotalOf` and `coverageOf`; a DTO `toMonthTermsDto` beside `toTenantTermsDto` (`api/rent-reconciliations.ts`). The MRE client, the fake MRE and `mre.contract.test.ts` need nothing new: the month read is pinned since §37.3.

### Edge cases

1. **A term MRE lists and DE never matched** (a Tenant DE knows nothing about, with no reconciliation and no Party with an MRE reference): an item with `matchedTotal = 0.00`, `reconciliationCount = 0` and `UNMATCHED` (or `MATCHED` when `amountDue = 0.00`). DE needs no record of the Tenant: this is the case the owner's decision is about.
2. **A term DE matched that MRE's month does not list** (`AVAILABLE`, `inMre: false`): an item with DE's figures and `amountDue`, `coverage`, `openAmount` `null`, as §37.7 (b) (decision 3).
3. **`amountDue = 0.00`** (a month without rent in MRE's terms): `MATCHED` with nothing matched (0 = 0, §37.2), `OVERPAID` with any confirmed match.
4. **Two terms of one Tenant in the month** (a frequency other than monthly; DE checks the key's form only, §37.1): two items.
5. **A partial payment:** `PARTIALLY_MATCHED`, `openAmount` > 0. **An overpayment:** `OVERPAID`, `openAmount` < 0; nothing is carried to another term (BR-RENT-007). **A term paid in two transfers:** one item, `matchedTotal` their sum, `reconciliationCount` 2.
6. **A `RELEASED` or `REJECTED` reconciliation, an open `SUGGESTED` one:** counted in `reconciliationCount`, not in `matchedTotal` (decision 1).
7. **MRE down or a malformed month:** `UNAVAILABLE`; no item carries an MRE figure (decision 3 for which items appear at all).
8. **A month in the future or far in the past:** answered as MRE answers it (decision 4).
9. **A Tenant whose lease has ended:** listed if and only if MRE's month read lists a term of it in that month; DE does not filter by lease dates, which the read does not carry (decision 7).
10. **Sorting within a group:** two terms of one Tenant in one group follow `mreRentTerm` ascending; an item changes its group only by its own coverage or `reconciliationCount`.

### Effect on existing clients and tests

- No existing route, DTO or answer changes. `docs/development/api-inventory.md` gains one route with the implementation (`yarn api:inventory`, 177 → 178 on main `502ea3d`).
- The records of VC-X-65 and VC-X-66 (`services/de-backend/src/error-answers-unchanged.test.ts`, `express-behaviour-unchanged.test.ts`) leave the route out by their explicit list (as for §37.7's two routes, "As implemented (VC-X-72)"), or the implementation PR records it in them; the §58W walk (`api/query-parameters.test.ts`) and the Phase-4 Realm-isolation table take the new route.
- The cockpit's `BACKEND_PIN` and `USED_ROUTES` (`webapps/cockpit/src/gate/backend-pin.ts`) move in the UI PR that calls the route.

### Tests the implementation needs

- **API:** the path `400`s (`2026-13`, `2026-00`, `2026-1`, `202612`, `2026-12-01`, `abc`) with `field: "month"`; any query parameter `400`; the route not swallowed by `/{reconciliationId}`; `401` / `403` passed through, MRE's `404` on the Realm as `403`.
- **Use case:** `AVAILABLE` with a term on both sides, on the MRE side only (a Tenant without any reconciliation) and on the DE side only (`inMre: false`); `matchedTotal` over `CONFIRMED` only, with a `RELEASED`, a `REJECTED` and a `SUGGESTED` one listed in `reconciliationCount` and not summed; coverage at its boundaries (0 of 0, 0 of due, a cent short, exact, a cent over, as §37.2); `UNAVAILABLE` with no MRE figure and the DE side as decided in decision 3; a rent of another month in MRE's answer left out; exactly one MRE month call and no `GET /tenants` (the fake's call counts); the order of decision 5 with an item of each group (and a `null` coverage with `inMre: false`), shuffled input giving the same order.
- **Repository:** the month range on both edges (a key of the last hour of the month before and of `{next month}0000` not read); Realm isolation (another Realm's reconciliation of the same Tenant and term never read); one snapshot.
- **Privacy:** nothing of a Tenant but the id in the result, an error or a log (a fake MRE body with a name and contacts leaves no trace, as §37.3's client test).
- **End to end** against the fake MRE: two Tenants in a month, one matched in two transfers (`MATCHED`), one without any match (`UNMATCHED`), then an overpayment (`OVERPAID`); MRE down → `UNAVAILABLE`; another Realm sees neither.

### Mutations (each applied alone, restored byte for byte; each must turn a test red)

1. The Realm filter dropped from the DE month read.
2. `RELEASED` (or `SUGGESTED`) summed into `matchedTotal`.
3. The MRE-only terms left out (only DE's matched terms answered): the owner's case disappears.
4. The DE-only terms left out.
5. The parsed rents kept as a partial list when the read fails (`AVAILABLE` with what parsed).
6. The month's upper bound inclusive (`{next month}0000` read).
7. The key-prefix filter on MRE's answer dropped (a rent of another month answered).
8. `GET /tenants` asked as well (the call count turns red).
9. An MRE `403` degraded to `UNAVAILABLE`.
10. Group 1 and group 2 merged (a term without any reconciliation no longer before a partial one).
11. A `null` coverage sorted as `MATCHED` (group 3).
12. The order left to the input (no sort): the shuffled-input test turns red.

### Migration

None (decided). No new table, column, constraint or index.

### Release note

„Mietabgleich: Monatsübersicht. Für einen Monat zeigt das Cockpit alle Miettermine aus MicroRealEstate mit Sollbetrag, bestätigt zugeordneter Summe und offenem Betrag, auch Termine ohne Zuordnung; jeder Termin öffnet seine Detailansicht.“ (with the UI PR; `CHANGELOG.md` under `[Unreleased]`).

### What the cockpit does with it (sketch; UI after the backend, text for ui-guide only with the owner's go)

- **Where:** a sub-page of the Mietabgleich area, `…/mietabgleich/monat/<YYYY-MM>` (the month in the path, so a link is reproducible, as `…/termin/…`), title „Monatsübersicht“. The area's start page (`RentOverview` in `RentArea.tsx`) links to it („Monatsübersicht“, the default month of decision 4).
- **Month picker:** „Vorheriger Monat“ and „Nächster Monat“ as links, and a month field with „Anzeigen“; changing the month is a page change, never a command.
- **Counter (decision 6):** above the table „n von m Terminen offen“, counted by the cockpit from the returned items: m = number of items, n = items whose `coverage` is not `MATCHED` (a `null` coverage counts as open). No new field: the answer is not paged, so the items are the whole answer and counting them is exact, with the same rule „open“ the backend sorts by. Shown only when `mreStatus = AVAILABLE`: under `UNAVAILABLE` the items are only DE's matched terms, so „von m Terminen“ would state a total that is unknown; the cockpit then shows the notice and no counter.
- **Table, one row per item, in the route's order (open terms first, decision 5):** „Mieter in MRE“ with the id (`TenantText`, as `TermCoverage` and §37.7's choice: no name, nothing guessed from the id), „Termin“ (the key's date and the key, `TermText`), „Soll laut MRE“ (`amountDue`), „Bestätigt zugeordnet“ (`matchedTotal`), „Offen“ (`openAmount`; `null` as „unbekannt“, never „bezahlt“), „Deckung“ (the existing `coverageText` labels, shortened), and „Termin öffnen“ to the existing detail `…/mietabgleich/termin/<mreTenantId>/<mreRentTerm>` (`TermCoverageView`, §37.2), where MRE's own payments and every reconciliation of the term are shown.
- **Over- and partial payments:** recognisable by the coverage label; an overpayment's negative `openAmount` shown as „Überzahlt“ with the amount (decision 2).
- **`UNAVAILABLE`:** a notice above the table („MRE war nicht erreichbar … Sollbeträge und offene Beträge unbekannt“, from the existing `mreStatusText`), rows as decided in decision 3. A DE-only row (`inMre: false`) says „In MRE für diesen Monat nicht geliefert“.
- **No totals line** (decision 6); „Keine offenen Termine“ only when MRE answered and every row is `MATCHED` (ui-guide §6.6: „Keine Vorschläge“ heißt nicht „Alle Mieten bezahlt“).

### Decisions (Entscheidung des Projektinhabers, 2026-12-10)

The owner's answer to the nine open questions of the spec PR #443 (verbatim):

> Alle neun, acht davon wie vorgeschlagen, eine Änderung bei 5:
> 1. Nur CONFIRMED, übertragene zählen mit: wie vorgeschlagen.
> 2. Deckung mit Teil- und Überzahlung, offener Betrag mit Vorzeichen, negativ als „Überzahlt“: wie vorgeschlagen.
> 3. UNAVAILABLE nie halb, DE-Zuordnungen bleiben sichtbar mit Soll und offen „unbekannt“: wie vorgeschlagen; leere Liste wäre falsch, denn die DE-Seite ist bekannt.
> 4. Jeder Monat abrufbar, Start mit dem laufenden Monat: wie vorgeschlagen.
> 5. Sortierung: Änderung. Offene Termine zuerst (Deckung nicht MATCHED, darunter zuerst die ohne jede Zuordnung), innerhalb jeder Gruppe nach Mietverhältnis-ID, dann Termin. Die Seite dient der Monatskontrolle; was zu tun ist, soll oben stehen. Deterministisch, im Backend sortiert, nicht im Browser.
> 6. Keine Monatssummen: wie vorgeschlagen. Stattdessen ein Zähler „3 von 8 Terminen offen“, eine Anzahl, keine Summe.
> 7. Beendete Mietverhältnisse ohne Filter, wie MRE liefert: wie vorgeschlagen.
> 8. Mieter ohne DE-Zuordnung als „ohne Zuordnung“, ohne weiteren Hinweis: wie vorgeschlagen.
> 9. ui-guide §6.6: Go für einen kurzen Absatz im UI-PR, nur was gebaut ist, einschließlich der Sortierregel aus Punkt 5.

Per question: the rule now, and the alternatives not taken.

1. **Which matches count as „bestätigt zugeordnet“: as proposed.** `matchedTotal` sums `CONFIRMED` only; reconciliations written back to MRE stay `CONFIRMED` and count. Not taken: a separate `suggestedTotal`; counting only written-back ones.
2. **Over- and partial payments: as proposed.** `coverage` and a signed `openAmount`; the cockpit shows a negative one as „Überzahlt“. Not taken: `openAmount` floored at `0.00` with an `overpaidAmount`; extra flags beside `coverage`.
3. **DE-only terms and `UNAVAILABLE`: as proposed.** Never a partial MRE list; DE's matched terms of the month stay as items with `amountDue`, `coverage` and `openAmount` `null` (shown „unbekannt“); under `AVAILABLE` a DE-only term stays with `inMre: false`. Not taken: `items: []` under `UNAVAILABLE` („leere Liste wäre falsch, denn die DE-Seite ist bekannt“); dropping DE-only terms.
4. **The month: as proposed.** Any `YYYY-MM` of the form; the cockpit starts with the current month (Europe/Berlin). Not taken: the previous month as default; `400 OUT_OF_RANGE` for later months.
5. **Order: changed.** Open terms first, sorted in the backend, deterministic: groups 1–3 and the key of "Order (decision 5)" above. Readings of this section, not the owner's words: "ohne jede Zuordnung" is `reconciliationCount = 0` (reconciliations of any status); an item with `coverage = null` is "not `MATCHED`" and so open, in group 1 without any reconciliation, else group 2. Not taken: the proposal's plain id order; the largest `openAmount` first; a sort in the browser.
6. **No sums: as proposed, and a counter.** „n von m Terminen offen“, a count, no sum. The cockpit counts the returned items (m = all items, n = `coverage` not `MATCHED`, `null` included) and shows the counter only under `AVAILABLE`. No new field (`openCount`, `termCount`): the answer is not paged, so counting the items is exact and cannot disagree with the list. Not taken: `totals` with money sums. Revidiert durch §37.9 am 11.12. (2026-12-11): `totals` in the backend under `AVAILABLE`.
7. **Ended leases: as proposed.** No filter; DE lists what MRE's month read lists, no new parse. Not taken: reading `endDate`/`terminationDate`.
8. **A Tenant or Realm DE knows nothing about: as proposed.** Listed with `UNMATCHED`, shown as „ohne Zuordnung“, no further hint; no DE record of the Tenant or the Realm needed. Not taken: `deKnowsTenant`.
9. **ui-guide: go.** The UI PR adds a short paragraph to ui-guide §6.6 with only what is built, including the order of decision 5. This spec still leaves ui-guide untouched. Not taken: no ui-guide text.

### As implemented (VC-X-86)

1. **API:** `GET /rent-reconciliations/months/:month` in `api/rent-reconciliations.ts`, the path checked by §37.3's `yearMonth` (`400 VALIDATION_ERROR`, `field: "month"`, `INVALID_FORMAT`), any query parameter refused by name (§58W; a bad month and a parameter are named together, the month first, as on §37.7's routes). Registered beside `tenants`, before `{reconciliationId}`, for reading order only (see "Route order"). DTO `toMonthTermsDto`, client type `MonthTermsDto` (`api/client-contract.ts`). Route inventory 177 → 178.
2. **Use case:** `getMonthTerms` and the order `compareMonthTerms` in `application/rent-month-terms.ts` (a sibling of `rent-tenant-terms.ts`): one `readMreMonth` call (the existing `mreMonthReader`), the month's key prefix filter, the last amount of a key listed twice, `UNAVAILABLE` on `MreUnavailableError` with no MRE figure, a refused caller passed through; then one DE read; one item per (`mreTenantId`, `mreRentTerm`); `matchedTotalOf` and `coverageOf` of §37.2; the groups 1–3 of decision 5 with a `null` coverage as open; ids and keys compared as text. `mreStatus` is `AVAILABLE` or `UNAVAILABLE` (the type excludes `NOT_RETURNED`).
3. **DE read:** `RentTenantTermQueries.monthTerms(realm, fromTerm, beforeTerm)` (`domains/rent-reconciliation/tenant-terms.ts`), stored in `PostgresRentTenantTermQueries` (`rent-tenant-terms-store.ts`): one `REPEATABLE READ READ ONLY` transaction, `mre_realm_id = $1 AND mre_rent_term >= $2 AND mre_rent_term < $3`, any status. No migration, no new index (decided). The plan reads the Realm's range of `rent_payment_reconciliation_term_idx` (the Realm is its first column) or the Realm's rows; for a private landlord's Realm that is small. No plan problem was found, so nothing comes back to the owner.
4. **Cockpit:** `…/mietabgleich/monat/<YYYY-MM>` („Monatsübersicht“, a sub-page of the Mietabgleich area, as the sketch), linked from the area's start page as „Monatsübersicht“ to the current month in Europe/Berlin. „Vorheriger Monat“ and „Nächster Monat“ are links; there is no month field (see deviation 2). Above the rows „n von m Terminen offen“, counted from the items, only under `AVAILABLE` and only when there are items. One row per item in the route's order (never re-sorted): the term's date and its coverage („Nicht zugeordnet“, „Teilweise zugeordnet“, „Vollständig zugeordnet“, „Überzahlt“, „Deckung unbekannt“), „Soll laut MRE“, „Bestätigt zugeordnet“ and „Offen“ (a negative one as „Überzahlt“ with its amount; `null` as „unbekannt“), the MRE Tenant id and the term key on a small line with „ohne Zuordnung“ when the term has no reconciliation (decision 8) and „In MRE für diesen Monat nicht geliefert“ for `inMre: false`, and „Termin öffnen“ to `…/mietabgleich/termin/<mreTenantId>/<mreRentTerm>`. Under `UNAVAILABLE` a notice above the rows and no counter. No sums. `BACKEND_PIN` moves to the backend commit of this route, `USED_ROUTES` names it; ui-guide §6.6 gains the paragraph of decision 9.
5. **Tests:** `api/rent-month-terms.test.ts` (the answer and what is passed on; the path `400`s `2026-13`, `2026-00`, `2026-1`, `202612`, `2026-12-01`, `abc` and more; query parameters by name; `months/2026-12` answered `200` by this route and not `400` by `{reconciliationId}`, with the one-segment `months` as counter-check; `401`/`403` passed through; a past and a future month answered); `application/rent-month-terms.test.ts` (both sides, MRE-only, DE-only, the statuses summed or only counted, the coverage boundaries, the prefix filter, a key twice, `UNAVAILABLE`, an empty month, a refused caller with no DE read, the order of each group with shuffled input); `infrastructure/postgres/rent-tenant-terms-store.test.ts` (the month's edges `…113023` and `{next month}0000` left out, any status, Realm isolation, no AuditRecord); `rent-month-terms.e2e.test.ts` against the fake MRE and PostgreSQL (one month read and no Tenant list asked; two transfers `MATCHED`, a Tenant without any match `UNMATCHED`, an overpayment `OVERPAID`; MRE down; Realm B; no name in the answer); the §58W walk, the records of VC-X-65 and VC-X-66 (the route added to their `ADDED_SINCE_RECORD` lists, as their header says for routes added after the record) and the Phase-4 Realm-isolation table take the route. Cockpit: `routing.test.ts`, `rent/month-overview.test.ts`, `api/rent-month.test.ts`, `ui/rent/month-overview.test.tsx`, and a step of the browser walk (`e2e/durchstich.spec.ts`: October matched, November without any match, „Termin öffnen“, no command sent).
6. **Mutations** (each applied alone and restored byte for byte; the table is in the pull request): the twelve of "Mutations" above, with mutation 8 applied as a second MRE call in the use case (the use case has no Tenant lookup to add), plus the month left unchecked at the API and the query checked before the path; each turned a test red. Moving the route after `{reconciliationId}` stays green, as "Route order" says.
7. **Deviations:** (1) "Route order" corrected (above). (2) The cockpit sketch's month field with „Anzeigen“ is not built: the two links and the month in the URL reach every month; whether a field is wanted is a question for the owner in the pull request. (3) The sketch's "table" is built as the list rows of the Mietabgleich's other lists (one row per term, the figures on one line), so a 390 px screen needs no horizontal scroll; also a question for the owner.

---

## 37.9 The rents month view of the Cockpit: step 1 of way C, read-only (VC-X-94, implemented: no migration)

**Status:** **implemented in #466** (VC-X-94), backend and cockpit in one pull request; see "As implemented (VC-X-94)" at the end of this section. Specified and decided in #462: no migration, no new MRE call. It is step 1 of the order in ADR-046's amendment (VC-X-88): „the rents month view, read-only, on calls already tested“. The owner decided all eight open questions on 2026-12-11 as proposed, with additions; see "Decided (Entscheidung des Projektinhabers, 2026-12-11)" at the end. The rules below are the proposals as decided, changed where that subsection says so. The code PR follows.

**What it amends:** §37.8's route `GET /rent-reconciliations/months/{month}` gains MRE fields that its one call `GET /rents/:year/:month` already returns. The cockpit's month overview (§37.8, „What the cockpit does with it“) gains the columns and controls below. Under decision 2, the cockpit also reads `GET /api/v2/tenants` itself, as it reads `GET /api/v2/properties` (`webapps/cockpit/src/api/setup.ts`).

**Unchanged guarantees:**
- MRE's amount due and DE's matched cash stay **next to each other, never merged** (ADR-004A, §37.2). MRE's own state of a term („laut MRE“) is shown beside DE's coverage („laut Bankabgleich“) and never replaces or feeds it.
- MRE's payments never enter `matchedTotal` or the coverage (BR-RENT-001).
- Realm isolation: as §37.8.
- The DE backend reads, keeps, logs and answers no name or contact data of a Tenant (mre-integration §20.1, §37.7 „No names“). This holds whatever question 2 decides: under its proposal, names reach only the browser, never the DE backend.
- BR-MRE-004 (an MRE outage never hides DE's matches), `mreStatus` and its rules, the order of §37.8 decision 5.
- No write. No payment is entered, no notice is sent, nothing in MRE changes from this view.
- `docs/development/ui-guide.md` is not touched by this spec pull request. ui-guide §6.6 says today, for the month overview, „MRE-ID des Mieters“ and „keine Summen“. The code PR brings §6.6 in line with the decisions on questions 2 and 4, with a short paragraph, as §37.8 decision 9 did, and only with the owner's go.

### The decided basis (verbatim)

The owner's decision of 2026-12-10 (`weiterfuehrung.md` §6.1, E1) on way C, and the order of ADR-046's amendment, confirmed on 2026-12-11:

> „Vorgeschlagene Reihenfolge ist gut 👍“

> **Kurz für die Programmiersitzung: Schritt 1 starten.** VC-X-91 wird nicht vorgezogen; der Spec-PR kommt mit dem Objekteditor in Schritt 3. (Entscheidung des Projektinhabers, 2026-12-11)

Step 1 of that order (ADR-046, amendment VC-X-88): „the rents month view, read-only, on calls already tested“.

### As the code stands (main `45c5cfd`)

Paths are relative to `services/de-backend/src/` unless named otherwise.

1. **MRE's screen** (MIT base `479d0ad`, `webapps/landlord/src/pages/[organization]/rents/[yearMonth]/index.js`, `components/rents/RentTable.js`, `RentOverview.js`). One page per month, with:
   - a month picker;
   - four cards: the number of rents, „Not paid“ with sum and count, „Paid“ with sum and count (paid and partially paid);
   - filters by state (`notpaid`, `partiallypaid`, `paid`) and a search over the tenant's name, manager, contacts and payment references.
   - Per rent: the tenant's name, the last notice sent with its date and PDF, the rent, the balance carried in, „Rent due“ (`totalAmount`, balance included), „Settlement“ (`payment`), and buttons to enter a payment and open the rent history.
   - Selected rents can be sent invoices, first, second and last notices by e-mail.
2. **MRE's answer** (`services/api/src/managers/frontdata.js` `toRentData`, `rentmanager.js`). `GET /rents/:year/:month` returns `{ overview, rents }`. Per rent it includes:
   - `term`, `balance`, `totalAmount` (`grandTotal`, balance included), `totalWithoutBalanceAmount`, `payment`, `newBalance` (`payment − grandTotal`), `payments[]` and `promo`/`extracharge`;
   - `status`: `''` for a term after the current month. Otherwise `paid` when `totalAmount ≤ 0` or `newBalance ≥ 0`, else `partiallypaid` when `payment > 0`, else `notpaid`. The status therefore includes the carried balance and is measured against today;
   - `emailStatus`, and the occupant with name, contacts and properties.
   
   The `overview` counts and sums the rents. It does not count `status`, though. It recomputes the paid condition without the date comparison, so for a future month it counts `paid` or `notpaid` where `status` is `''`. DE never shows `overview` (edge case 8).
3. **What DE parses of it.** `HttpMreClient.listRentTerms` (`integrations/mre/http-mre-client.ts`, `monthDto`) keeps per rent only `_id`, `term` and `totalWithoutBalanceAmount`; everything else is dropped unread (§37.8 point 2). The call is contract-tested (`mre.contract.test.ts`, since §37.3).
4. **The cockpit's month overview** (`webapps/cockpit/src/ui/rent/MonthOverview.tsx`, §37.8):
   - It shows per term:
     - the Tenant's id („Mieter in MRE“, no name);
     - the term;
     - „Soll laut MRE“ (`totalWithoutBalanceAmount`);
     - „Bestätigt zugeordnet“;
     - „Offen“;
     - „Deckung“;
     - a link to the term's detail.
   - It has month links and the counter „n von m Terminen offen“; no sums (§37.8 decision 6).
   - So, of MRE's screen, it lacks: names, MRE's own state of a term and its settlement, sums, a filter and search, the notices, and the actions.
5. **The cockpit already reads MRE in the browser:** `GET /api/v2/realms` (read in `session/mre-authenticator.ts`, shown by `RealmChoice.tsx`) and `GET /api/v2/properties` (`api/setup.ts`), with the session's token, through the central API client (ui-guide §7.1).

### The rule (proposal)

1. **One page, the existing one.** The month view is §37.8's „Monatsübersicht“ at `…/mietabgleich/monat/<YYYY-MM>`, extended; no second month page (question 1).
2. **Names in the browser only** (question 2). Through the central API client, the cockpit reads `GET /api/v2/tenants` once per page with the session's token and `organizationid`. It keeps `_id`, `name` and the first property's `name` in the page's memory to label the rows.
   - Nothing of it is sent to the DE backend, stored in the browser (no local or session storage), logged or put into a URL.
   - If the read fails, the rows show the id as today, with a short notice; the money columns are unaffected.
3. **MRE's state of a term beside DE's coverage** (question 3). Each item of §37.8's answer gains `mre`, which is `null` unless `mreStatus = AVAILABLE` and `inMre = true`:
   - `state`, one of:
     - `PAID`, `PARTIALLY_PAID` or `NOT_PAID`, from MRE's `status` `paid`, `partiallypaid` or `notpaid`;
     - `NOT_DUE`, from MRE's `''`;
   - `totalAmount` (MRE's „Rent due“, the carried balance included);
   - `balance` (the carried balance);
   - `payment` (MRE's settlement of the term).
   
   All three amounts are Money, rounded to the cent as §37.2's `toCents`. Parsed from the same `GET /rents/:year/:month` call, with no second call. An unknown `status` or a missing amount is an unexpected answer, so `UNAVAILABLE` (§37.8, „No partial MRE list“).
   - In the cockpit: a column „Stand laut MRE“ with the state and „gezahlt x von y“. It sits next to „Deckung (Bankabgleich)“, never in the same column and never combined into one verdict.
4. **Sums** (question 4). The answer gains `totals`, which is `null` unless `AVAILABLE`. All of its fields are Money, summed over the items that have an `amountDue` (MRE listed them in the month):
   - `amountDue`: Σ `amountDue`;
   - `matchedTotal`: Σ `matchedTotal` of those items. Confirmed money on a DE-only term (`inMre: false`) is **not** in it, because that term has no Soll to set it against. The line therefore reads „bestätigt zugeordnet auf Termine laut MRE“, not „everything matched in the month“. The DE-only rows stay visible in the table;
   - `openAmount`: Σ of the **positive** `openAmount`s only, so what is still owed. An overpayment never offsets another term's open amount. If A is 500.00 open and B 500.00 overpaid, `openAmount` is 500.00, not 0.00. This is the same idea as MRE's „Not paid“ card, which sums only the debit balances;
   - `overpaidAmount`: Σ |`openAmount`| of the items with a negative `openAmount` (`OVERPAID`), shown separately as „überzahlt“.
   
   So `amountDue − matchedTotal = openAmount − overpaidAmount` holds exactly; a test pins it. The cockpit shows the four in one line under the counter. Under `UNAVAILABLE` there is no totals line, as there is no counter.
5. **Filter and search** (question 5), in the cockpit, over the returned items, without a new request:
   - a filter by DE coverage: „offen“ (not `MATCHED`, `null` included), „teilweise“, „gedeckt“, „überzahlt“;
   - a filter by MRE state;
   - with names, a search over the shown name. There is no search over contacts or payment references.
   
   The filter is part of the URL query (`?deckung=…&mre=…`) so a view is reproducible; the search text is not part of it, since it may hold a name.
6. **No notices and no actions** (questions 6 and 7):
   - No sent notices, PDFs or e-mails (step 4).
   - No payment entry: the bank import and the write-back carry it, §40.
   - No rent history: step 2.
   - Each row keeps „Termin öffnen“. The page gets one link „In MRE öffnen“ to MRE's own month page for whatever is not rebuilt yet (ADR-046 point 2).
7. **The counter and the order of §37.8 stay** as decided, DE's coverage deciding „offen“.

### Edge cases (proposal)

1. **A future month:** MRE's `status` is `''` → `NOT_DUE`, shown as „noch nicht fällig“; DE's coverage is computed as today.
2. **MRE `paid` through a carried credit while DE has matched nothing:** „Stand laut MRE: bezahlt“ beside „Deckung: offen“. Both are true in their own terms; the page explains the difference in one sentence under the table, not per row.
3. **MRE `notpaid` because of an old balance while DE shows this term `MATCHED`:** the same, the other way round.
4. **A DE-only row** (`inMre: false`) **or `UNAVAILABLE`:** `mre` is `null`; the column shows „–“, never „offen“.
5. **The tenant list read fails or a Tenant is missing in it** (ended lease, another Realm's id never occurs): the id as today; no name guessed.
6. **Two Tenants with the same name:** both shown with the name and the id as `IdText` (decided; see "Decided", point 2).
7. **A Tenant with several properties:** the first property's name and „+n“.
8. **Rounding:** MRE's amounts are not always cents. Only `grandTotal` is rounded; `balance` (the previous `grandTotal − payment`), `payment` (a sum) and `totalWithoutBalanceAmount` (`grandTotal − balance`) are unrounded floating-point values. `toCents` rounds each half-up to the cent before anything is summed, so MRE's own card sums and DE's `totals` may differ by cents. DE shows only its own sums, never MRE's `overview`.

### Effect on existing clients and tests

- §37.8's answer gains two fields, `mre` per item and `totals`, and drops none. The cockpit is the only client. `BACKEND_PIN` and `USED_ROUTES` (`webapps/cockpit/src/gate/backend-pin.ts`) move with the UI.
- `monthDto` parses four more fields. `suggest` (§37.3) and the tenant terms (§37.7) use the same parse, so an MRE answer without them now becomes `UNAVAILABLE` there too. The pinned image always sends them, which the contract test pins.
- `mre.contract.test.ts` adds `status`, `totalAmount`, `balance` and `payment` to the month read, including `''` for a future month. It also adds `GET /tenants` as the cockpit reads it: the Tenant's `name` and the name of its first property, at the path the pinned image returns (read from the image in the code PR, not assumed here).
- No route is added: `api-inventory.md` is unchanged.

### Tests the implementation needs

- **Client:** the four fields parsed and rounded; each of MRE's statuses mapped; an unknown status and a missing amount → `UNAVAILABLE`, not a partial list.
- **Use case and API:** `mre` set only for `AVAILABLE` and `inMre`; `totals` only under `AVAILABLE` and over items with an `amountDue`; an overpayment next to an open term (A 500.00 open, B 500.00 overpaid → `openAmount` 500.00, `overpaidAmount` 500.00); a DE-only term's confirmed money not in `totals.matchedTotal`; `amountDue − matchedTotal = openAmount − overpaidAmount` on every fixture; DE's coverage unchanged by any MRE state (a term MRE calls `paid` with nothing matched stays `UNMATCHED`).
- **Privacy:** a fake MRE body with names and contacts leaves no trace in the DE answer, an error or a log (as §37.8).
- **Cockpit:**
  - names from the tenant read, the id when it fails;
  - no name in a URL, in storage or in a request to `/api/v1`;
  - the filters from and into the URL query;
  - the search over names only;
  - „Stand laut MRE“ and „Deckung (Bankabgleich)“ in separate columns;
  - `NOT_DUE` as „noch nicht fällig“;
  - no totals line and no counter under `UNAVAILABLE`.
- **End to end** against the real stack (browser-e2e): a month with two Tenants, one paid in MRE and matched in DE, one unpaid in both. The names are visible and the sums are right.

### Mutations (each applied alone, restored byte for byte; each must turn a test red)

1. MRE's `paid` fed into the coverage (a term without match shown as `MATCHED`).
2. `mre` answered under `UNAVAILABLE` from what parsed.
3. An unknown `status` mapped to `NOT_PAID` instead of `UNAVAILABLE`.
4. `totals` answered under `UNAVAILABLE`.
5. `totals` summing an item without `amountDue` as `0.00`.
6. The tenant name sent in a request to the DE backend.
7. The search text written into the URL.
8. The MRE state and the coverage rendered as one combined value or under one label (reworded by the owner on 2026-12-11, see "As implemented (VC-X-94)"; before: „rendered in one column“).
9. `totals.openAmount` nets an overpayment (sums the signed `openAmount`).
10. `totals.matchedTotal` includes a DE-only term's confirmed money.

### Migration

None. No table, column, constraint or index.

### Release note

„Mieten: die Monatsübersicht zeigt jetzt die Namen der Mieter, den Stand laut MicroRealEstate neben dem Bankabgleich, Summen und Filter.“ It comes with the code PR, worded by its decisions (`CHANGELOG.md` under `[Unreleased]`).

### Open questions

1. **Where the view lives.**
   - *Proposal:* extend §37.8's „Monatsübersicht“ in the Mietabgleich area: one page per month, which already has the month picker, the counter and the detail links.
   - *Alternatives:*
     - (a) A new area „Mieten“ in the menu with its own month page. Closer to MRE's navigation, but two month pages showing the same terms.
     - (b) Move §37.8's page into such an area. This changes the URL that §37.8 and the overview's tasks link to.
2. **Tenant names.** DE has shown ids only, by the owner's decision of 2026-11-11 on #353, point 8, which §37.7 „No names“ records as: names come later through the Persons with an MRE reference. Without names, the view cannot replace MRE's.
   - *Proposal:* the browser reads `GET /api/v2/tenants` itself and keeps the names in the page's memory only. The DE backend's rule (no names read, kept, logged or answered) stays as it is. This revises point 8 for the display only.
   - *Alternatives:*
     - (a) Ids only, as today. Then the landlord keeps MRE's screen for the weekly look, and step 1 brings little.
     - (b) Names through Persons with an MRE reference first: a spec of its own, a migration, and data the landlord enters twice.
     - (c) The DE backend reads and answers the names. This breaks mre-integration §20.1.
3. **MRE's state of a term.**
   - *Proposal:* show MRE's `status` and its settlement next to DE's coverage, labelled „laut MRE“ and „laut Bankabgleich“, parsed from the call DE already makes. MRE's state includes the carried balance and payments entered in MRE by hand; DE's coverage counts confirmed bank matches only. They answer different questions, so they are not merged (ADR-004A).
   - *Alternatives:*
     - (a) DE's coverage only, as today. Payments entered in MRE by hand stay invisible here.
     - (b) MRE's state only, as in MRE's screen. This hides the bank grounding, the point of the Mietabgleich.
4. **Sums.** §37.8 decision 6 said: „a count, no sum … Not taken: `totals` with money sums.“
   - *Proposal:* now add `totals` (Soll, bestätigt zugeordnet, offen, überzahlt; rule 4) under `AVAILABLE`, computed in the backend, because MRE's screen shows sums and the landlord compares them. „Offen“ is the sum of what is still owed; overpayments are shown on their own and never offset it.
   - *Alternative:* keep decision 6, with no sums.
5. **Filter and search.**
   - *Proposal:* filters by DE coverage and by MRE state, kept in the URL; a search over names only, not in the URL.
   - *Alternatives:*
     - (a) No search.
     - (b) A search over payment references as well. This would need MRE's `payments[]` in the cockpit, which is a parse beyond this spec.
6. **Sent notices.**
   - *Proposal:* not in step 1. They belong to step 4 with the PDFs and e-mails, whose `/documents/*` downloads have no contract test yet.
   - *Alternative:* show the date of the last sent notice, read-only and without the PDF. This needs `emailStatus` parsed now.
7. **Actions and the way back to MRE.**
   - *Proposal:* no action on this page.
     - Payment entry stays with the bank import and the write-back.
     - Notices come in step 4.
     - The rent history comes in step 2.
     - One link „In MRE öffnen“ leads to MRE's month page.
   - *Alternative:* no link; the landlord opens MRE as today.
8. **Backend or browser for MRE's state.**
   - *Proposal:* the DE backend parses MRE's state in its existing contract-tested call, one adapter, no MRE logic in the browser (ui-guide §7.1).
   - *Alternative:* the cockpit reads `GET /api/v2/rents/:year/:month` itself, names included, and the backend stays unchanged. This is a second MRE call for the same month, and status mapping in browser code.


### Decided (Entscheidung des Projektinhabers, 2026-12-11)

All eight questions are decided **as proposed, with additions**. The owner's words (verbatim):

> Die acht Antworten zu #462, offenbar nicht angekommen, deshalb noch einmal vollständig. Alle wie vorgeschlagen, mit Zusätzen:
>
> 1. Wo: Die Monatsübersicht aus §37.8 erweitern, keine zweite Monatsseite. Ob der Bereich später „Mieten“ statt „Mietabgleich“ heißt, wird mit Schritt 2 entschieden; die URL bleibt jetzt stabil.
> 2. Mieternamen im Browser: ja. Revidiert #353 Punkt 8 nur für die Anzeige. Das DE-Backend liest, speichert, loggt und beantwortet weiterhin keinen Namen. Der Mutations-Test „Name in einer Anfrage an /api/v1“ ist Pflicht. Lesefehler: ID wie heute plus Notice, Geldspalten unberührt. Gleiche Namen: ID als IdText dazu.
> 3. Stand laut MRE neben Deckung: ja. Zwei Spalten, nie ein gemeinsames Urteil; der Erklärsatz einmal unter der Tabelle. Beschriftungen „laut MRE“ und „laut Bankabgleich“.
> 4. Summen: ja, totals im Backend, nur unter AVAILABLE, nur über Positionen mit amountDue. Revidiert §37.8 Entscheidung 6; dort einen Satz „revidiert durch §37.9 am 11.12.“ ergänzen. Der Browser summiert weiterhin nichts (§5.2).
> 5. Filter und Suche: ja. Filter in der URL, Suchtext nicht. Suche nur über den angezeigten Namen, nicht über Zahlungsreferenzen.
> 6. Mahnungen: nicht in Schritt 1. Auch nicht das Datum der letzten Mahnung; emailStatus bleibt ungeparst.
> 7. Keine Aktionen, ein Link „In MRE öffnen“. Die Pfadform der MRE-Monatsseite aus der gepinnten Oberfläche lesen und im Code-PR mit einem Test belegen.
> 8. MRE-Stand im Backend parsen, nicht im Browser. Ein Adapter, eine Vertragsprüfung.
>
> Zwei Zusätze zum Abschnitt „Wirkung auf bestehende Clients“: Dass suggest (§37.3) und die Mieterterme (§37.7) durch das strengere monthDto ebenfalls UNAVAILABLE werden können, nehme ich hin, weil das gepinnte Image die Felder immer sendet. Der Vertragstest nagelt dafür drei Fälle fest: status: '' für einen künftigen Monat, eine Miete mit leerem payments[], eine Miete mit Guthaben (balance < 0). Die Pfade für Name und erstes Objekt in GET /tenants werden im Code-PR aus dem Image gelesen.

What the additions change in the rules above:

1. **Place:** as rule 1. The URL `…/mietabgleich/monat/<YYYY-MM>` stays as it is; whether the area is renamed „Mieten“ is decided with step 2.
2. **Names:** as rule 2.
   - Mutation 6 (a name in a request to the DE backend, `/api/v1`) is **mandatory**.
   - When the tenant read fails, the rows show the id as today plus a notice; the money columns are unaffected.
   - **Edge case 6 changes:** two Tenants with the same name are shown with the name and the id as `IdText`, the cockpit's existing id component, instead of „the first characters of the id“.
3. **MRE's state:** as rule 3. There are two columns, labelled „laut MRE“ and „laut Bankabgleich“, and never a joint verdict. The explanation (edge cases 2 and 3) appears once, under the table.
4. **Sums:** as rule 4: `totals` in the backend, only under `AVAILABLE`, only over items with `amountDue`.
   - The browser still sums nothing (ui-guide §5.2).
   - §37.8 decision 6 gets the sentence „revidiert durch §37.9 am 11.12.“.
5. **Filter and search:** as rule 5. Filters are in the URL; the search text is not. The search covers only the shown name, not payment references.
6. **Notices:** not in step 1, and not the date of the last notice either; `emailStatus` stays unparsed.
7. **Actions:** none, and one link „In MRE öffnen“. The code PR reads the path form of MRE's month page from the pinned landlord app at `479d0ad` and pins it with a test.
8. **Where MRE's state is parsed:** in the backend: one adapter, one contract test.
9. **Effect on existing clients (addition):** the owner accepts that `suggest` (§37.3) and the tenant terms (§37.7) can also become `UNAVAILABLE` through the stricter `monthDto`, because the pinned image always sends the fields. `mre.contract.test.ts` pins three cases of the month read:
   - `status: ''` for a future month;
   - a rent with an empty `payments[]`;
   - a rent with a credit (`balance < 0`).
   
   The code PR reads the paths of the name and of the first property in `GET /tenants` from the image.

### As implemented (VC-X-94)

Paths are relative to `services/de-backend/src/` unless named otherwise.

1. **MRE adapter:** `HttpMreClient.listRentTerms` (`integrations/mre/http-mre-client.ts`, `monthDto`) parses `status` (`''`, `paid`, `partiallypaid` or `notpaid`; any other value fails the parse), `totalAmount`, `balance` and `payment`. Each amount is rounded on its own by `toCents` (edge case 8). A rent that does not read makes the whole month `UNAVAILABLE`, never a partial list. `MreMonthRent` and `MreMonthRentView` gain `mre` (state `PAID`, `PARTIALLY_PAID`, `NOT_PAID` or `NOT_DUE`). `suggest` (§37.3) and the tenant terms (§37.7) use the same parse and never read `mre`.
2. **Use case:** `getMonthTerms` (`application/rent-month-terms.ts`) sets `mre` from the rent MRE listed, so it is `null` for a DE-only term and under `UNAVAILABLE`; it never touches `coverage`. `totalsOf` sums over the items with an `amountDue`: `openAmount` over the positive open amounts only, `overpaidAmount` over the absolute negative ones. `totals` is `null` under `UNAVAILABLE`.
3. **API:** `toMonthTermsDto` (`api/rent-reconciliations.ts`) answers `mre` per item and `totals`. No route is added; the inventory stays at 178.
4. **Contract test** (`mre.contract.test.ts`, the pinned image): the three cases of the owner's addition, on terms that do not depend on the run's date:
   - `status: ''` for a 2099 term, read as `NOT_DUE`;
   - a 2025 term with 1000 paid of 800; the next term has `balance: -200` and an empty `payments[]`, the one after has `balance: 600`;
   - a part payment, read as `partiallypaid`.

   `GET /tenants`: the Tenant's `name` at `[].name`, and its first property's name at `[].properties[0].property.name` (MRE `479d0ad`, `toOccupantData`, with `properties.propertyId` populated).
5. **Cockpit** (`webapps/cockpit/src/`):
   - `api/tenant-names.ts` reads `GET /api/v2/tenants` with the session's token and `organizationid`. It keeps the id, the name, the first property's name and the count of the other properties, in the query cache only (`rentKeys.tenantNames`). If the read fails, the page shows the ids with a notice and the amounts are unchanged.
   - `ui/rent/MonthOverview.tsx`, per row:
     - the name, with `IdText` when another Tenant has the same name; the first property and „+n“;
     - „Deckung (Bankabgleich)“ and „Stand laut MRE“ as two labelled values, one below the other. The MRE state reads „bezahlt“, „teilweise bezahlt“, „nicht bezahlt“ or „noch nicht fällig“, each with „gezahlt x von y“, and „–“ when there is no MRE state.
   - `ui/rent/MonthOverview.tsx`, on the page:
     - the explanation sentence, once, under the list;
     - the totals line under the counter;
     - the filters as links: `?deckung=offen|teilweise|gedeckt|ueberzahlt&mre=bezahlt|teilweise-bezahlt|nicht-bezahlt|nicht-faellig`, kept by the month links;
     - the name search, held in the component's state only;
     - „In MRE öffnen“, in a new tab.
   - `rent/month-overview.ts` has the filters, the labels and `mreMonthPagePath`. The link is `/landlord/<Realm name>/rents/YYYY.MM`, read from MRE `479d0ad`: `RentOverview.js` pushes `/${organization.selected.name}/rents/${periodAsString}`, `Rent.js` formats the period as `YYYY.MM`, and the landlord's base path is `/landlord`. Without the Realm's name the link is `/landlord`. `rent/month-overview.test.ts` pins this.
   - `api/rent-reconciliations.ts` `getMonthTerms` refuses an answer with:
     - `mre` for a term MRE did not list;
     - `mre` or `totals` under `UNAVAILABLE`;
     - no `totals` under `AVAILABLE`.
   - `BACKEND_PIN` moves to the backend commit of this pull request. `USED_ROUTES` is unchanged, because the names come from an MRE read, not a DE route.
6. **Tests:**
   - **Client:** each status; an unknown status; a status in another case; an amount that is missing, textual or non-finite; one bad rent among good ones; the rounding.
   - **Use case:** MRE `paid` beside `UNMATCHED`; every state passed through; `mre` `null` for DE-only and under `UNAVAILABLE`; A 500.00 open and B 500.00 overpaid; the identity on every fixture; an item without `amountDue` not summed.
   - **API.**
   - **End to end** against the fake MRE and PostgreSQL: a term paid in MRE through a carried credit and open laut Bankabgleich.
   - **Cockpit in jsdom:** names; equal names; a missing Tenant; a failed read; no name in a request to `/api/v1`, in the URL or in storage; the two fields; `NOT_DUE`; the filters from and into the URL; the search over names only; the link.
   - **Browser run** (`webapps/cockpit/e2e/durchstich.spec.ts`): October with two Tenants, one matched and paid in MRE, one unpaid in both. It checks names, sums, filter, search, the link, and that no name goes to DE.
7. **Mutations:** each was applied alone and restored byte for byte; the table is in the pull request. All ten of "Mutations" above turned a test red. Mutation 2 was applied twice: as a partial MRE list in the adapter, and as the cockpit accepting `mre` under `UNAVAILABLE`.
8. **Deviations and open points:**
   1. The rows stay §37.8's list, not a table. „Deckung (Bankabgleich)“ and „Stand laut MRE“ are two values of their own in each row, one below the other, each under its own label, never one combined text. The owner decided this on 2026-12-11:

      > Liste behalten, keine Tabelle. „Zwei Spalten“ meinte zwei getrennte Angaben, keine Layoutvorgabe; 390 px ohne seitliches Scrollen hat Vorrang. In jeder Zeile der Liste stehen „Deckung (Bankabgleich)“ und „Stand laut MRE“ als zwei eigene, beschriftete Werte untereinander, nie in einem zusammengesetzten Text. Mutation 8 aus §37.9 wird dazu umformuliert: „MRE-Stand und Deckung als ein gemeinsamer Wert oder unter einer Beschriftung gerendert“ statt „in einer Spalte“. (Entscheidung des Projektinhabers, 2026-12-11)
   2. The fake MRE (`fake-mre.test-support.ts`) computes `status` without the clock and sends `''` only when a test sets it. The contract test pins the date rule against the image.
   3. The MRE-state filter is offered only under `AVAILABLE`, and the name search only when the names were read. The search text survives a change of the filters on the same page.
   4. `ui-guide.md` §6.6: the paragraph that replaces „keine Summen“ comes with this pull request, by the owner's go of 2026-12-11 („ui-guide §6.6: Go. Der Absatz ersetzt „keine Summen“ und wird mit dem Code-PR eingetragen; ich lese ihn dort im Review, nicht vorab.“). „Reihenfolge wie vom Backend geliefert, nie im Browser sortiert“ stays; filters are no sorting.

## 37.10 Tenants and properties in the Cockpit: step 2 of way C, read-only, with the rent history (VC-X-97, specified, decided: no migration)

**Status:** **specified, decided** (VC-X-97, spec PR #469). This is step 2 of the order in ADR-046's amendment (VC-X-88): „the lists of tenants and properties and their details read-only, with the rent history“. **Code PR (1), the rename, is implemented in #473**; see "As implemented (VC-X-97, PR (1))" at the end. **Code PR (2), the backend read with its contract test and the tenant pages, is implemented in #474**; see "As implemented (VC-X-97, PR (2))". **Code PR (3), the property pages, is implemented in #475**; see "As implemented (VC-X-97, PR (3))". With it step 2 is built. The owner decided the eleven open questions on 2026-12-12, questions 1 to 10 as proposed with additions and question 11 otherwise (three code PRs); see "Decided (Entscheidung des Projektinhabers, 2026-12-12)" at the end. The rules below are the proposals as decided, changed where that subsection says so. The code PRs follow, in the order of decision 11.

**What it adds:**
- Pages in the cockpit:
  - a tenant list and a tenant detail with the rent history;
  - a property list and a property detail.
- The area name „Mieten“ (decision 1).
- One DE read, `GET /api/v1/rent-reconciliations/tenants/{mreTenantId}/history`: every term of one Tenant, MRE's state next to DE's coverage. It uses one new MRE call, `GET /rents/tenant/:id`, which gets a contract test first (ADR-046 amendment, point 5).
- The lists and details themselves come from the two MRE reads the cockpit already makes in the browser, `GET /api/v2/tenants` and `GET /api/v2/properties`.

**Unchanged guarantees:**
- **Names and contact data stay out of the DE backend.** The DE backend reads, keeps, logs and answers no name, contact or address of a Tenant (mre-integration §20.1, §37.7 „No names“). Names reach the browser only, as §37.9 decision 2 decided. The new DE read parses no occupant data and drops MRE's `occupant` object unread.
- **Amounts stay apart.** MRE's amount due and DE's matched cash stay **next to each other, never merged** (ADR-004A, §37.2), and MRE's state never feeds DE's coverage (BR-RENT-001). This is as §37.9 rule 3, with the labels „Stand laut MRE“ and „Deckung (Bankabgleich)“ as two separate values.
- **No write.** No tenant, lease, property or payment changes; editing is steps 3 and 5. Every page has „In MRE öffnen“ for what is not rebuilt (ADR-046 point 2).
- **MRE outages.** BR-MRE-004: an MRE outage never hides DE's matches. `mreStatus` keeps its rules (§37.7, §37.8).
- **Realm isolation.** As §37.7 and §37.8: every MRE call carries the caller's Realm in `organizationid`, and the DE side is filtered to the caller's Realm.
- **ui-guide.** `docs/development/ui-guide.md` is not touched by this spec pull request. Code PR (1) brings §3.1 (navigation), and PRs (2) and (3) a new subsection for the pages, in line with the decisions and only with the owner's go.

### The decided basis (verbatim)

The order of ADR-046's amendment, confirmed on 2026-12-11 („Vorgeschlagene Reihenfolge ist gut 👍“), and the start of this step:

> **Schritt 2 starten.** Spezifikation zuerst, die offenen Fragen darin; die Bereichsfrage „Mieten“ oder „Mietabgleich“ gehört dazu, mit Vorschlag. (Entscheidung des Projektinhabers, 2026-12-12)

From §37.9's decisions (Entscheidung des Projektinhabers, 2026-12-11), point 2: names in the browser through the central API client, never in the DE backend.

### As the code stands (main `711031c`)

1. **MRE's screens** (MIT base `479d0ad`, `webapps/landlord/src/pages/[organization]/tenants/index.js`, `tenants/[id].js`, `properties/index.js`, `properties/[id].js`):
   - **Tenants:** a list with name, properties, lease dates and state, filtered by „in progress“ and „terminated“ and searched by name. The detail has tabs for the tenant, the lease, the billing and the documents, plus a rent history dialog.
   - **Properties:** a list with name, type, surface, rent, address and „vacant“ or „occupied“. The detail shows the property and its occupancy history.
   - Every field in these screens can be edited there.
2. **What MRE answers** (`services/api/src/managers/frontdata.js`):
   - **`GET /tenants`** (`occupantmanager.all`, `toOccupantData`). Per Tenant:
     - `_id`, `name`, `reference`, `contract` (the lease's name), `legalForm`, `siret`;
     - `beginDate`, `endDate`, `terminationDate` (each `DD/MM/YYYY`), and `frequency`;
     - `status` (`inprogress`, or `stopped` once `terminationDate` or `endDate` lies before today) and `terminated`;
     - `guaranty`, `vatRatio`, `discount`, `rental`, `expenses`, `total`;
     - `contacts` and the address fields (`street1`, `street2`, `zipCode`, `city`, `country`);
     - `properties[]`, each with `rent`, `expenses[]`, `entryDate`, `exitDate` and a **copy** of the property as it was when the lease was saved (ADR-046 amendment, „Stability“).
     
     The stored `rents[]` is dropped.
   - **`GET /properties`** (`propertymanager.all`, `toProperty`), sorted by name. Per property:
     - `_id`, `type`, `name`, `description`, `surface`, `price`, `address`;
     - `phone` and `digicode` (the door code);
     - `status` (`vacant` or `occupied`), `available`, `beginDate`, `endDate`, `lastBusyDay`;
     - `occupantLabel` (the current Tenant's name);
     - `occupancyHistory[]` with `id`, `name`, `beginDate` and `endDate` of every Tenant.
   - **`GET /rents/tenant/:id`** (`rentmanager.rentsOfOccupant`) answers `{ occupant, rents }`:
     - `occupant` is `toOccupantData` of the Tenant.
     - `rents[]` holds **every** term of the lease, from its begin to its end, future terms included. Each term is `toRentData` with `term`, `status`, `totalAmount`, `balance`, `payment`, `newBalance`, `totalWithoutBalanceAmount` and `payments[]`, as §37.9 point 2 describes.
     - An unknown Tenant and one of another Realm answer `404` (`_findOccupants` by Realm and id). **No contract test pins this call yet.**
   - `GET /properties/:id` and `GET /tenants/:id` answer `500` for an unknown id. `mre.contract.test.ts` pins that error case for both; the shape of a successful answer it pins for `GET /properties/:id` only, not for `GET /tenants/:id`.
3. **What DE already reads and pins** (`services/de-backend/src/integrations/mre/mre.contract.test.ts`): `GET /tenants` (ids, the guaranty, the properties with rent and dates), `GET /properties`, `GET /properties/:id`, `GET /rents/:year/:month`, `GET /rents/tenant/:id/:term`.
4. **The cockpit** (`webapps/cockpit/src/`):
   - It already reads in the browser:
     - `GET /api/v2/properties` (`api/setup.ts`, `listMreProperties`, for Einrichtung → Objekte);
     - `GET /api/v2/tenants` (`api/tenant-names.ts`, `listMreTenantNames`, keeping id, name and the first property's name).
   - The area „Mietabgleich“ (`routing.ts`, segment `mietabgleich`) holds the reconciliation pages and, since #466, the „Monatsübersicht“ at `…/mietabgleich/monat/<YYYY-MM>`.
   - There is no tenant or property page.

### The rule (as decided)

1. **Navigation** (decisions 1 and 2):
   - The area „Mietabgleich“ is renamed **„Mieten“**, with the segment `mieten`.
   - Its landing page `…/mieten` is the month overview of the current month (Europe/Berlin). The reconciliation list, today's landing page `…/mietabgleich`, becomes the sub-page „Abgleich“ at **`…/mieten/abgleich`**, with the same query parameters (`status`, `mreWriteBackState`, `page`).
   - Old paths are forwarded in the cockpit (the router, no server redirect), the query unchanged, each path form to its own target:

     | Old path | New path |
     |---|---|
     | `…/mietabgleich` (with or without a query) | `…/mieten/abgleich` (the query unchanged) — **not** `…/mieten`, which is the month overview |
     | `…/mietabgleich/<reconciliationId>` | `…/mieten/<reconciliationId>` |
     | `…/mietabgleich/termin/<mreTenantId>/<mreRentTerm>` | `…/mieten/termin/<mreTenantId>/<mreRentTerm>` |
     | `…/mietabgleich/monat/<YYYY-MM>` | `…/mieten/monat/<YYYY-MM>` |
     | any other path under `…/mietabgleich/…` | „nicht gefunden“, as today |

     A reconciliation id is a UUID, so it never collides with the literal segments `abgleich`, `termin` and `monat`. So bookmarks and old links keep working; the overview's „Offene Aufgaben“ and every other link in the cockpit point to the new paths directly. Each row of the table is tested, the query included (decision 1).
   - Two new areas follow it in the menu: **„Mieter“** (segment `mieter`) and **„Objekte“** (segment `objekte`). „Personen“ (DE's Persons, P1) stays separate, and Einrichtung → Objekte stays where it is (decision 2).
2. **The tenant list** (`…/mieter`; decision 3), read from `GET /api/v2/tenants` through the central API client:
   - The columns:
     - the name;
     - the property (the first one and „+n“, as §37.9 edge case 7);
     - „Mietbeginn“ (`beginDate`);
     - „Mietende“ (`terminationDate` when set, else `endDate`);
     - „läuft“ or „beendet“ (MRE's `status`);
     - „Miete laut MRE“ (`total`, per term of the lease's frequency). MRE's `total` (`toOccupantData`) sums the rent of **every** `properties[]` entry, a property already moved out of included, and every expense regardless of its dates, then subtracts the discount and adds VAT. It can therefore differ from the amount due of the current term; the column is labelled exactly „Miete laut MRE“, is never compared with DE's figures and never stands next to a DE figure (decision 3).
   - No open amount per Tenant in the list (decision 3).
   - Sorted by name.
   - A filter „laufend“ (the default), „beendet“ or „alle“, kept in the URL query (`?stand=…`). A search over the shown name, which is **not** put in the URL.
   - Each row opens the detail.
3. **The tenant detail** (`…/mieter/<mreTenantId>`; decisions 4 and 5): taken from the same list read, without `GET /tenants/:id` (decision 9).
   - **The lease:**
     - name, reference and lease name;
     - begin, end, termination and frequency;
     - Kaution laut MRE (`guaranty`);
     - per property: its name, rent and expenses, entry and exit date;
     - the total per term.
     - Not shown: `legalForm`, `siret` and `vatRatio`; `discount` only when it is not zero (decision 4).
   - **Contact data** (names of contacts, e-mail addresses, phone numbers and the postal address), read-only, **in the detail only** (decision 5): in the page's memory only, never in a list, never in the search, never in a URL, in browser storage, in the DE backend, in a log or in `TechnicalDetails`.
   - **The rent history** (rule 4).
   - Links: „Termin öffnen“ per term (§37.2's page), the property's detail, and „In MRE öffnen“ to MRE's tenant page.
4. **The rent history: `GET /api/v1/rent-reconciliations/tenants/{mreTenantId}/history`** (decisions 6 and 7). The contract test for `GET /rents/tenant/:id` comes first.
   - **Path:** `mreTenantId` as §37.1 (`^[0-9a-f]{24}$`, `400 INVALID_FORMAT`). No query; unknown parameters are `400` (§58W).
   - **MRE side:** one call, `GET /rents/tenant/:id`, live with the caller's token, outside any database transaction (P4-D8).
     - Of each rent only `term`, `status`, `totalAmount`, `balance`, `payment` and `totalWithoutBalanceAmount` are read. `occupant` and `payments[]` are dropped unread.
     - `404` → `mreStatus = NOT_RETURNED`.
     - MRE down, or any unexpected answer (a missing amount, an unknown `status`, a malformed key) → `UNAVAILABLE`. There is no partial list.
     - A refused token or caller stays `401` / `403`.
   - **DE side:** in one `REPEATABLE READ READ ONLY` snapshot, answered whatever `mreStatus` is (BR-MRE-004): the Realm's reconciliations of the Tenant, any term. It uses `rent_payment_reconciliation_term_idx`; no migration.
   - **Items:** one per term key found on either side, newest first. Each has the fields of §37.8's items, and `mre` as §37.9 rule 3: `mreRentTerm`, `month`, `inMre`, `amountDue`, `matchedTotal`, `reconciliationCount`, `coverage`, `openAmount`, `mre`. Amounts are rounded to the cent as §37.2's `toCents`.
   - **Response `200`:** `{ mreTenantId, mreStatus, items }`. It is not paged: MRE answers the whole lease in one call. No `totals`: a Tenant's balance is MRE's carried `balance` of the current term, shown as part of `mre`.
   - **Tenant not found:** an unknown Tenant, one of another Realm, or one deleted in MRE answers `200` with `NOT_RETURNED` and the DE side, as §37.7 (b).
   - **Cost:** one MRE call instead of the up to 13 per 12 months of §37.7 (b).
   - **In the cockpit:** the terms grouped by year, newest first. By default only terms up to the current month; the future terms are folded, and „Auch künftige Termine zeigen“ shows them (decision 7). Per term:
     - „Soll laut MRE“;
     - „Deckung (Bankabgleich)“;
     - „Stand laut MRE“ with „gezahlt x von y“;
     - „Termin öffnen“.
5. **The property list** (`…/objekte`; decision 8), read from `GET /api/v2/properties`:
   - The columns:
     - the name;
     - „Art“ (MRE's `type` in German; an unknown type is shown as MRE writes it, which prepares `house` of VC-X-91; decision 8);
     - „Fläche“;
     - „Miete laut MRE“ (`price`);
     - the address;
     - „vermietet an <Name>“ or „frei“ (`status`, `occupantLabel`);
     - „im Cockpit verknüpft“ yes or no, from DE's property references, as Einrichtung → Objekte shows it.
   - Sorted by name. A search over the name and address, not put in the URL.
6. **The property detail** (`…/objekte/<mrePropertyId>`), taken from the same list read, without `GET /properties/:id` (decision 9):
   - the fields of the list, and `description`;
   - the occupancy history: names and dates, each linking to the tenant detail;
   - a link to Einrichtung → Objekte when the property is not linked;
   - „In MRE öffnen“.
   - `phone` and `digicode` are **not** shown (decision 8).
7. **Links from what exists** (decision 10): the month overview's tenant name opens the tenant detail. A term's detail (§37.2) gains a link to its Tenant.
8. **Memory only.** Names, contacts and addresses stay in the page's memory (the query cache). They are never sent to the DE backend, stored in the browser, logged, put into a URL or shown in `TechnicalDetails`, as §37.9 rule 2; contacts are not searched either (decision 5).

### Edge cases (as decided)

1. **A Tenant without a property:** „–“ in the property column; the history as MRE answers it.
2. **A property without a current Tenant:** „frei“. The occupancy history still lists the former Tenants.
3. **Two Tenants with the same name:** the name and the id as `IdText` (§37.9 decision 2).
4. **A malformed id in the URL:** „nicht gefunden“ without a request, as `routing.ts` treats DE ids.
   **An id the list does not hold** (decision 9): the tenant detail and the property detail say „nicht gefunden“ with a link to their list. There is no second attempt: no `/:id` call and no second list read. The tenant detail then shows no history; a Tenant's earlier matches stay reachable through „Abgleich“ and the term pages. The route of rule 4 still answers `NOT_RETURNED` with the DE side for such a Tenant.
5. **A date MRE answers in another form than `DD/MM/YYYY`:** shown as „–“. No date is computed from it in the browser.
6. **A frequency other than monthly** (`weeks`, `days`, `hours`, `years`): the history lists MRE's terms as they come, with their 10-digit keys. „Miete laut MRE“ names the frequency („je Woche“).
7. **A property copy that is outdated** (ADR-046, „Stability“): the tenant detail shows the property's name from the property list by its id when it is there, and the copy only otherwise. The rent per property is the lease's (`properties[].rent`), never the property's `price`.
8. **MRE unreachable:**
   - The lists show a short notice and no rows. There is no partial list.
   - The tenant detail still shows the DE side of the history (`UNAVAILABLE`).
9. **A long lease:** one item per term. A lease of 30 years has 360 monthly terms, so one answer stays small. The cockpit shows the current and the previous year open and the older years folded.

### Effect on existing clients and tests

- **Route list and pins:**
  - One new route in §37's queries: `api-inventory.md` gains one line (`yarn api:inventory`).
  - The cockpit's `BACKEND_PIN` and `USED_ROUTES` move with the UI.
- **MRE client:** a new client method for `GET /rents/tenant/:id`. It reuses the rent parse of §37.9 (`monthDto` rules) for the six fields. The fake MRE serves the call.
- **Contract test** (`mre.contract.test.ts`), before the first use:
  - `GET /rents/tenant/:id` answers `{ occupant, rents }` with every term of the lease, future terms with `status` `''`;
  - the six fields per term;
  - `404` for an unknown Tenant and for one of another Realm.
- **Cockpit routing:**
  - The rename changes the paths that §37.8, §37.9 and the overview's tasks link to. The cockpit's own links move to the new paths (the task links to `…/mieten/abgleich?…`); the forward table of rule 1 keeps old links valid.
  - The month overview's URL becomes `…/mieten/monat/<YYYY-MM>`.
  - The browser run's paths (`webapps/cockpit/e2e/`) move to the new paths in code PR (1) (decision 11).
  - The area of §37.8 is the same page.

### Tests the implementation needs

- **Backend:**
  - `AVAILABLE` with terms on both sides, on the MRE side only, and on the DE side only (`inMre: false`);
  - `NOT_RETURNED` (`404` from MRE) with the DE side;
  - `UNAVAILABLE` for an MRE outage, an unknown `status` and a missing amount, each with the DE side;
  - `matchedTotal` over `CONFIRMED` only;
  - another Realm's reconciliations never listed;
  - `401` / `403` passed through;
  - an unknown query parameter `400`;
  - the route not swallowed by `GET /rent-reconciliations/{reconciliationId}`;
  - exactly one MRE call per request.
- **Privacy:** a fake MRE answer with names, contacts and addresses in `occupant` leaves no trace in the DE answer, an error or a log.
- **Cockpit:**
  - the lists from the MRE reads, sorted, filtered (the filter in and out of the URL) and searched (the search text never in the URL);
  - the details from the list read, with no `/:id` call;
  - an id not in the list: „nicht gefunden“ with the link to the list, and no further request;
  - no name, contact or address in a URL, in storage, in `TechnicalDetails` or in a request to `/api/v1`; contacts only on the detail, never in the list and never matched by the search;
  - `phone` and `digicode` not rendered, neither on the property detail nor on the tenant detail: `GET /tenants` carries them too, in each `properties[].property` copy (`toOccupantData`);
  - „Stand laut MRE“ and „Deckung (Bankabgleich)“ as two labelled values;
  - future terms hidden by default;
  - the forward, each row of rule 1's table: the bare `…/mietabgleich` with the task card's filter (`?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,FAILED`) lands on „Abgleich“ with that filter sent, **not** on the month overview; the other path forms land on their pages, the query kept; an unknown path under `…/mietabgleich/…` stays „nicht gefunden“;
  - the overview's task links point to `…/mieten/abgleich?…` directly, without a forward.
- **End to end** against the real stack (browser-e2e): a Tenant with a property and three months, one matched in DE; the list, the detail and the history show it; the property shows „vermietet an“ the Tenant.

### Mutations (each applied alone, restored byte for byte; each must turn a test red)

1. MRE's `paid` fed into the coverage.
2. `occupant` parsed or answered by the DE read.
3. An unknown `status` mapped instead of `UNAVAILABLE`.
4. A `404` from MRE answered as an empty `AVAILABLE` list.
5. The DE-only terms left out of the history.
6. The search text written into the URL.
7. A name sent in a request to the DE backend.
8. `digicode` rendered on the property detail, and (separately) on the tenant detail from a `properties[].property` copy.
9. The forward dropping the query.
10. The tenant detail asking `GET /api/v2/tenants/:id`.
11. The bare `…/mietabgleich` forwarded to `…/mieten` (the month overview) instead of `…/mieten/abgleich`.
12. A contact field (an e-mail address or a phone number) sent in a request to the DE backend (`/api/v1`) (decision 5).
13. A contact field matched by the tenant list's search (decision 5).

### Migration

None. No table, column, constraint or index.

### Release note (with code PRs (1) to (3))

„Mieten, Mieter und Objekte: Der Bereich Mietabgleich heißt jetzt Mieten. Neu sind die Listen und Detailseiten der Mieter und Objekte aus MicroRealEstate, lesend, mit der Mietgeschichte je Mieter neben dem Bankabgleich.“

### Open questions (decided, see below)

1. **The area's name: „Mieten“ or „Mietabgleich“.**
   - *Proposal:* „Mieten“, segment `mieten`, with the month overview as its landing page (`…/mieten`) and the reconciliation list as the sub-page „Abgleich“ (`…/mieten/abgleich`). Old `mietabgleich` paths are forwarded by rule 1's table: the bare `…/mietabgleich` with its query to `…/mieten/abgleich`, the others to the same form under `…/mieten/…`.
     - Since #466 the area holds more than matching: MRE's weekly screen is the month view.
     - MRE and the landlord say „Mieten“.
     - The menu then reads „Mieten · Mieter · Objekte“, like MRE's.
   - *Alternatives:*
     - (a) Keep „Mietabgleich“ and add „Monatsübersicht“ as a link only. Nothing moves, but the weekly screen stays one level down.
     - (b) Rename the label only and keep the segment `mietabgleich`. No forward is needed, but the URL and the menu then say different things.
2. **Where the lists live.**
   - *Proposal:* two areas of their own, „Mieter“ and „Objekte“, after „Mieten“, as in MRE's menu.
     - The landlord finds them where MRE has them, so the switch costs no search.
     - ui-guide §3.1 already plans „Objekte“ (P1). This brings it forward under ADR-046's order.
     - „Personen“ (DE's Persons, P1) stays separate.
     - Einrichtung → Objekte (linking a property to DE) stays where it is, and the property detail links to it.
   - *Alternatives:*
     - (a) Both as sub-pages of „Mieten“. The menu stays shorter.
     - (b) „Mieter“ under „Mieten“, and „Objekte“ as its own area.
3. **The tenant list's columns.**
   - *Proposal:* as rule 2: name, property, begin, end, läuft/beendet and Miete laut MRE; the filter „laufend“ by default.
   - *Note:* „Miete laut MRE“ is MRE's `total`, which can differ from the current term's amount due (rule 2). Showing MRE's figure as MRE computes it is the proposal; computing a current rent in the browser from `properties[]` and expense dates is not.
   - *Alternative:* add an open amount per Tenant. This needs the history of every Tenant, one MRE call each, so it is not proposed for the list.
4. **What the tenant detail shows of the lease.**
   - *Proposal:* as rule 3:
     - shown: the lease, its properties with rent and expenses, the Kaution laut MRE, and the total;
     - not shown: `legalForm`, `siret`, `vatRatio` and `discount` (unless not zero).
   - *Alternative:* every field of MRE's lease tab.
5. **Contact data in the tenant detail** (names of contacts, e-mail addresses, phone numbers, the postal address). This goes beyond §37.9 decision 2, which allowed names.
   - *Proposal:* show them in the detail only, read-only, in the browser's memory as rule 8, never in a list, the DE backend, storage or a URL. The landlord needs them for a call or a letter, and they are the landlord's own data in their own browser.
   - *Alternative:* names only, contacts through „In MRE öffnen“.
6. **The source of the rent history.**
   - *Proposal:* the new DE read of rule 4, using one MRE call `GET /rents/tenant/:id` with a contract test, MRE's state next to DE's coverage.
   - *Alternatives:*
     - (a) §37.7 (b) in windows of 12 months. There is no new MRE call, but there is no MRE state, and up to 13 calls per year shown.
     - (b) The browser reads `GET /api/v2/rents/tenant/:id` itself. Then there is no DE coverage beside it, and MRE's money is not checked by the backend's parse.
7. **Which terms the history shows.**
   - *Proposal:* the route answers every term of the lease. The cockpit shows the terms up to the current month, and the future ones on „Auch künftige Termine zeigen“.
   - *Alternative:* the route takes `from` and `to`, as §37.7 (b).
8. **The property pages' fields.**
   - *Proposal:* as rules 5 and 6, without `phone` and `digicode`. The door code is an access secret and has no place on a page that can be screenshotted or shared.
   - *Alternative:* every field of MRE's property page.
9. **Detail pages without `/:id` calls.**
   - *Proposal:* the details are taken from the list reads, which are contract-tested. `GET /tenants/:id` and `GET /properties/:id` answer `500` for an unknown id (the error case pinned in `mre.contract.test.ts`), and the shape of a successful `GET /tenants/:id` answer is not pinned.
   - *Alternative:* the `/:id` calls, with a contract test each and a `500` read as „nicht gefunden“.
10. **Links between the pages.**
    - *Proposal:* as rule 7: name → tenant detail from the month overview, a term → its Tenant, and a property ↔ its Tenants.
    - *Alternative:* no new links in the existing pages; the lists are reached from the menu only.
11. **The order of the code PRs.**
    - *Proposal:* two PRs.
      - First: the backend read with its contract test, and the tenant pages with the rename.
      - Then: the property pages.
      
      Each is small enough to review in one sitting.
    - *Alternative:* one PR for all of step 2.

### Decided (Entscheidung des Projektinhabers, 2026-12-12)

Questions 1 to 10 are decided **as proposed, with additions**; question 11 **otherwise**: three code PRs instead of two. The owner's words (verbatim):

> **#469, die elf Fragen zu §37.10.** Alle wie vorgeschlagen bis auf die letzte, mit Zusätzen:
>
> 1. **„Mieten“**, Segment `mieten`, Monatsübersicht als Einstieg, „Abgleich“ als Unterseite. Die Weiterleitungstabelle aus Regel 1 wird im Code-PR Zeile für Zeile getestet, einschließlich der Query, und „Offene Aufgaben“ sowie alle anderen internen Links zeigen direkt auf die neuen Pfade.
> 2. **„Mieter“ und „Objekte“ als eigene Bereiche**, hinter „Mieten“. „Personen“ bleibt getrennt, Einrichtung → Objekte bleibt, wo es ist.
> 3. **Spaltenliste wie Regel 2.** „Miete laut MRE“ genau so beschriftet und nie neben einer DE-Zahl; kein offener Betrag je Mieter in der Liste.
> 4. **Vertragsfelder wie Regel 3**, `legalForm`, `siret`, `vatRatio` weg, `discount` nur wenn ungleich null.
> 5. **Kontaktdaten: ja, nur im Detail**, nur im Seitenspeicher, nie in der Liste, nie in der Suche, nie in URL, Storage, DE-Backend, Logs oder `TechnicalDetails`. Der Mutations-Test „Kontaktfeld in einer Anfrage an `/api/v1`“ kommt zu dem für Namen dazu.
> 6. **Historie über den DE-Read** auf `GET /rents/tenant/:id`, Vertragstest zuerst.
> 7. **Alle Termine, künftige eingeklappt.**
> 8. **Objektfelder ohne `phone` und `digicode`.** Bei „Art“ unbekannte Werte so zeigen, wie MRE sie schreibt; das ist die Vorbereitung für `house` aus VC-X-91.
> 9. **Keine `/:id`-Aufrufe.** Eine ID, die in der Liste fehlt, zeigt „nicht gefunden“ mit Link zur Liste, kein zweiter Versuch.
> 10. **Verknüpfungen wie Regel 7.**
> 11. **Drei PRs statt zwei**, in dieser Reihenfolge: (1) nur die Umbenennung mit Weiterleitungen, Menü, Link-Umstellung und den angepassten Playwright-Pfaden; (2) Backend-Read mit Vertragstest plus Mieterliste und -detail; (3) Objektliste und -detail. Die Umbenennung berührt jede bestehende Seite und die e2e-Spezifikation; getrennt ist sie in einer Sitzung prüfbar und bei einem Fehler allein zurücknehmbar.
>
> Zum Hinweis am Ende: Der Einzeiler-Konflikt in der Backlog-Zeile mit #468 wird per Merge-Commit gelöst, einverstanden.

What changed against the proposals (each written into the rules above):

1. **Decision 9 changes edge case 4:** a tenant id the list does not hold shows „nicht gefunden“ with a link to the list, like a property id; the proposal had shown „In MRE nicht (mehr) vorhanden“ with the DE side of the history.
2. **Decision 5 adds** the bans on the search and on `TechnicalDetails`, and mutations 12 and 13.
3. **Decision 3 adds** that „Miete laut MRE“ never stands next to a DE figure, and no open amount per Tenant in the list.
4. **Decision 11, the code PRs in this order:**
   1. the rename only: the forward table of rule 1, the menu, the cockpit's links to the new paths, and the browser run's paths (`webapps/cockpit/e2e/`);
   2. the backend read of rule 4 with its contract test first, and the tenant list and detail;
   3. the property list and detail.

   `docs/development/ui-guide.md` §3.1 moves with PR (1), and only with the owner's go.

### As implemented (VC-X-97, PR (1))

Code PR (1), #473: the rename only, as decision 11 says. No backend change, no route, no migration; `BACKEND_PIN` and `USED_ROUTES` unchanged.

1. **Navigation** (`webapps/cockpit/src/routing.ts`):
   - The area is `mieten`, label „Mieten“.
   - `…/mieten` shows the month overview of the current month (Europe/Berlin, `currentMonth`).
   - `…/mieten/abgleich` is the list with the suggestions, page title „Abgleich“; `abgleich/<anything>` is not found.
   - The month overview links „Abgleich“, and „Abgleich“ links „Monatsübersicht“.
2. **Forwards:**
   - `forwardedPath` maps each row of rule 1's table, the query unchanged, and nothing else.
   - `App` shows the new page at once and replaces the address with `history.replaceState`, so no history entry is added.
3. **Links:** `rentListPath` builds `…/mieten/abgleich?…`. „Offene Aufgaben“ use it for both rent tasks; the other links move with `reconciliationPath`, `rentTermPath` and `rentMonthPath`.
4. **Tests:**
   - `routing.test.ts`: every row of the table, with and without a query, and the paths that are not forwarded.
   - `durchstich/durchstich-mieten.test.tsx`: the App against the fake backend, one case per row. The bare old path with the task filter lands on „Abgleich“ with the filter sent and no month read.
   - The browser run (`e2e/durchstich.spec.ts`) follows the new paths and opens one old bookmark of the list.
   - Mutations 9 and 11, and three more (any old path forwarded, the address not replaced, the task link to `…/mieten`), each turned tests red.
5. **ui-guide.md:** §3.1 names „Mieten“ with its sub-pages „Monatsübersicht“ (`…/mieten`) and „Abgleich“ (`…/mieten/abgleich`); §6.6 gives the new month path and says that the old paths are forwarded. „Mieter“ and „Objekte“ come into §3.1 with PRs (2) and (3), when the pages exist. The owner's go (verbatim):

   > Ja. #473 darf in ui-guide §3.1 „Mietabgleich“ durch „Mieten“ ersetzen und „Monatsübersicht“ (Einstieg, `…/mieten`) sowie „Abgleich“ (`…/mieten/abgleich`) als Unterseiten eintragen. Das folgt direkt aus Frage 1 zu §37.10. […] In §6.6 den Pfad `…/mietabgleich/monat/<JJJJ-MM>` auf `…/mieten/monat/<JJJJ-MM>` umstellen und in einem Satz sagen, dass die alten `mietabgleich`-Pfade im Router weitergeleitet werden. […] „Mieter“ und „Objekte“ noch nicht in §3.1 aufnehmen; die kommen mit PR (2) und (3), wenn die Seiten existieren. §3.1 beschreibt, was gebaut ist, nicht was geplant ist. (Entscheidung des Projektinhabers, 2026-12-12)

### As implemented (VC-X-97, PR (2))

Code PR (2), #474: the backend read of a Tenant's rent history with its contract test, the tenant list „Mieter“ and the tenant detail. No migration, no command, no write.

1. **Contract test first** (`services/de-backend/src/integrations/mre/mre.contract.test.ts`, against the pinned MRE image in CI's compose smoke): `GET /rents/tenant/:id` answers `{ occupant, rents }`; each rent has `term`, `totalWithoutBalanceAmount`, `status` (`''`, `paid`, `partiallypaid`, `notpaid`), `totalAmount`, `balance` and `payment`; a future term has status `''`; an unknown Tenant and a Tenant of another Realm answer `404`.
2. **MRE client** (`HttpMreClient.listTenantRents`): parses `rents[]` with those six fields only; `occupant` is never parsed. A `404` is `undefined` (`NOT_RETURNED`). An unknown `status`, an amount that does not read or a key that is not ten digits makes the whole answer `UNAVAILABLE` (no partial list); the error names the issue paths only, never a value.
3. **Route** `GET /rent-reconciliations/tenants/{mreTenantId}/history` (179 routes; `NO_QUERY`; a malformed id is `400 INVALID_FORMAT`): one MRE call and one `REPEATABLE READ READ ONLY` read of DE's matches of the Realm (`getTenantHistory`). One item per term key on either side, newest first, with `month`; DE's side is answered whatever `mreStatus` is. `inMre`, `amountDue`, `coverage`, `openAmount` and `mre` only under `AVAILABLE`; MRE's state is shown beside the coverage and never feeds it. DTO `TenantHistoryDto` (`api/rent-term-dtos.ts`, beside `toMonthTermsDto`, moved there to keep `rent-reconciliations.ts` under the file-size limit).
4. **Cockpit, „Mieter“** (`webapps/cockpit/src/ui/tenants/TenantsArea.tsx`, `src/api/tenants.ts`, `src/rent/tenants.ts`): the menu entry „Mieter“ after „Mieten“ (`…/mieter`). The list is MRE's own `GET /api/v2/tenants`, read in the browser, kept in the page's memory only: name, object (first and „+n“), Mietbeginn, Mietende (termination date, else end), Stand and „Miete laut MRE“ with its frequency; no DE figure and no open amount. The filter „Laufend · Beendet · Alle“ is in the URL (`?stand=`); the search is over the name only and never leaves the component. An answer that is not a list shows the problem and no partial list.
5. **Cockpit, the detail** (`…/mieter/<mreTenantId>`): taken from the same list read, never `GET /tenants/:id`. An id not in the list shows „Dieser Mieter wurde in MRE nicht gefunden.“ with „Zur Mieterliste“ and reads nothing more. Cards „Mietvertrag“ (no `legalForm`, `siret`, `vatRatio`; „Nachlass laut MRE“ only when not zero; the property's current name from MRE's property list where known, else the lease's copy; never `digicode` or the copy's `phone`), „Kontakt“ (plain text, no `mailto:` or `tel:`) and „Mietgeschichte“ (by year, the current and the previous year open, older years folded; future terms behind „Auch künftige Termine zeigen (n)“; per term „Zugeordnet (Bankabgleich)“ with DE's matched sum and count, shown whatever MRE answered, so an MRE outage never hides DE's side (BR-MRE-004, edge case 8); „Deckung (Bankabgleich)“ and „Stand laut MRE“ apart; „Termin öffnen“). The page title is „Mieter im Detail“; the name is an `h2`, never in the title. `TechnicalDetails` shows the id only. „In MRE öffnen“ opens MRE's tenant page.
6. **Links** (rule 7): a Tenant's name in the month overview opens its detail; the term's coverage view has „Mieter öffnen“.
7. **Integration gate:** `BACKEND_PIN` moves to the backend commit of this PR (179 routes); `USED_ROUTES` gains the history route.
8. **Tests:** the contract test; the client's parse (12 refused shapes); the application service and the route; an e2e test against the database and the fake MRE (no personal data in any log line, realm isolation); in the cockpit the parse of MRE's list, the filter, search and grouping, the area in jsdom, a walk against the fake backend (menu, list, detail, history, no name or contact in any `/api/v1` request); the browser run of "Tests the implementation needs" for the tenant part (`e2e/durchstich.spec.ts`: the seed's Tenant with its property and terms from October, October matched in DE and written back; the list shows both Tenants, the detail the lease, and the history October with its matched sum, coverage and MRE state, no name in any DE request), the property part with PR (3); and the promise of #473: an old `…/mietabgleich` path never shows „Seite nicht gefunden“, not even for one render. Mutations 1 to 8, 10, 12 and 13 (8 on the tenant detail; the property detail comes with PR (3)) each turned tests red.
9. **ui-guide.md:** §3.1 names „Mieter“ (the owner's go: „„Mieter“ und „Objekte“ … die kommen mit PR (2) und (3), wenn die Seiten existieren“, 2026-12-12). CorrectionResult's hint now says „unter Mieten → Abgleich“, as promised in #473.

### As implemented (VC-X-97, PR (3))

Code PR (3), #475: the property list „Objekte“ and the property detail. Cockpit only: no backend change, no new route, no migration, no command, no write; `BACKEND_PIN` stays.

1. **Read** (`webapps/cockpit/src/api/properties.ts`, `listMreRealmProperties`): MRE's own `GET /api/v2/properties` with `organizationid`, read in the browser, kept in the page's memory only (query key `mre-property-list`, apart from Einrichtung → Objekte's `mre-properties`, which keeps id and name only). Kept per property: id, name, `type` as written, `description`, `surface` (a finite number above zero, else none), `price` as Money (rounded as `mreAmount`), the address lines, `status` (`occupied`, `vacant`, else none), `occupantLabel` and `occupancyHistory[]` (the Tenant's id when it is an MRE id, name, dates as `mreDate`). **Not read:** `phone`, `digicode`, `available`, `beginDate`, `endDate`, `lastBusyDay`, `location`. An entry without a valid id is left out; an answer that is not a list is an error, never an empty list.
2. **The list** (`…/objekte`, the menu entry „Objekte“ after „Mieter“; `src/ui/properties/PropertiesArea.tsx`, `src/rent/properties.ts`): name, „Art“ (MRE's eight types in German: Laden, Gebäude, Wohnung, Zimmer, Büro, Garage, Stellplatz, Briefkasten; an unknown type as MRE writes it, e.g. `villa`; since §37.11's code PR (3) a ninth, `house` → „Haus“), „Fläche“ in m², „Miete laut MRE“, the address, „Belegung“ („vermietet an <Name>“, „vermietet“ without MRE's label, „frei“, an unknown status „–“) and „Im Cockpit verknüpft“ („ja“, „nein“; „unbekannt“ with the read problem while DE's `GET /property-references` cannot be read, as Einrichtung → Objekte reads it). Sorted by name (German order), then id. The search is over the name and the address lines only, never the Tenant or the description, and never leaves the component. Below `sm` each row is a card (the loan list's pattern), so 390 px has no side scroll. MRE not readable: the problem and no rows.
3. **The detail** (`…/objekte/<mrePropertyId>`): taken from the same list read, never `GET /properties/:id`. A malformed id is „nicht gefunden“ in the router; an id not in the list shows „Dieses Objekt wurde in MRE nicht gefunden.“ with „Zur Objektliste“ and reads nothing more (DE's references only for a property that is shown). The card „Objekt laut MRE“ has the list's fields and the description; „Belegung“ lists MRE's occupancy history, each Tenant linked to its detail, also for a property that is „frei“ (edge case 2). Not linked: a sentence and the link „Einrichtung → Objekte verknüpfen“. The page title is „Objekt im Detail“; the name is an `h2`. `TechnicalDetails` shows the id only. „In MRE öffnen“ opens MRE's property page (`/landlord/<Realm name>/properties/<id>`).
4. **Links** (decision 10, a property ↔ its Tenants): the tenant detail's lease names each property with its MRE id as a link to the property detail; the occupancy history links back.
5. **Tests:** the parse of MRE's list (`phone`, `digicode` and the rest not kept); the labels, the search and the order; the area in jsdom (list, search not in the URL, MRE or DE not readable, detail, „frei“ with former Tenants, not found without a further request, no `phone` or `digicode` on the page, no name or address in any `/api/v1` request); the routes; a walk against the fake backend (menu, list, detail, its Tenant and back by the lease's link, no command, no `/:id` call); and the browser run's property part (`e2e/durchstich.spec.ts`: from the tenant detail the lease's property, „vermietet an“ the seed's Tenant, linked „ja“, the Tenant in its occupancy; the list with both properties and their Tenants; no side scroll at 390 px for list and detail).
6. **Mutations** (each applied alone, restored byte for byte, each turned tests red): 8 on the property detail (`digicode` into the description, `phone` into the name; on the tenant detail it was shown in PR (2)); 6 (the search text into the URL); 7 (the properties' names, Tenants and addresses in a DE request, on the list and on the detail); 10 (`GET /api/v2/properties/:id`); DE's references read for a property not found; „ja“ and „nein“ swapped; an unknown type as „–“; „frei“ as „vermietet“; the occupancy hidden for a „frei“ property; the search over the Tenant; a non-list answer as an empty list; the lease's property without its link; the setup link for a linked property; the name in the page title.
7. **ui-guide.md:** §3.1's row „Objekte“ now says what is built and stands after „Mieter“ (the owner's go of 2026-12-12, quoted in PR (2) point 9).
8. **Follow-up to #475** (the review's notes 1 to 3): „Im Cockpit verknüpft“ is „…“ while DE's references are read, and the list's rows show as soon as MRE has answered, without waiting for DE. When DE has more references than one read holds (`total > items.length`), an id not on the page is „unbekannt“, never „nein“. The page then says so, and the detail shows no link to Einrichtung → Objekte (ui-guide §3.3). In ui-guide, line 22 keeps only the missing entry point to the accounts, and the row „Liste ‚Deine Objekte‘“ of §9 says it is built (Entscheidung des Projektinhabers, 2026-12-12: „Zeile 22 und die Zeile ‚Liste ‚Deine Objekte‘‘ in den offenen Punkten dann im selben PR anpassen. Dabei nur den Objekt-Teil streichen: Wenn der Einstieg zu den Konten weiterhin fehlt, bleibt der halbe Satz dazu stehen.“).

## 37.11 Editing properties in the Cockpit, and the property type „Haus“: step 3 of way C, the first write path (VC-X-98, VC-X-91, specified, decided: no migration)

**Status:** **specified, decided** (VC-X-98 and VC-X-91; the ten questions decided by the owner on 2026-12-13, eight as proposed, questions 4 and 10 otherwise, below). This is step 3 of the order in ADR-046's amendment (VC-X-88): „the property editor with `PATCH /properties/:id`, contract-tested, which also carries VC-X-91“. It is the **first write path of way C**: the first time the Cockpit changes MRE data that is not a rent payment. The decided questions are at the end. The code follows in three pull requests (question 1); code PR (1), the contract test, is #479, and **code PR (2), the backend (the client's PATCH, the read route and the amend command), is #481**, and **code PR (3), the cockpit (the editor, „Haus“, „Kein WEG-Objekt“ and the fifth open task), is #482**; see "As implemented (VC-X-98, PR (1))", "… PR (2))" and "… PR (3))" at the end.

**What it adds:**
- One MRE call that DE has not made before, **`PATCH /api/v2/properties/:id`**. It gets its contract test **first**, in a code pull request of its own, before any code uses it (ADR-046 point 5; the owner's decision below). The test's result is recorded as an addendum to ADR-046's amendment (VC-X-88), because it settles the question that amendment left open for writes.
- Two DE routes, both running through the DE backend:
  - `GET /api/v1/mre-properties/{mrePropertyId}`: the editable fields of one MRE property with an `ETag`;
  - `POST /api/v1/mre-properties/{mrePropertyId}/amend`: the change, with `Idempotency-Key` and `If-Match`.
- In the Cockpit:
  - an editor on the property detail (`…/objekte/<mrePropertyId>`);
  - the property type **„Haus“** (`house`, VC-X-91);
  - the hint „Kein WEG-Objekt“;
  - the open task „Art der Immobilie wählen“.

**What it amends:**
- **ADR-046's amendment (VC-X-88):** the addendum on the write path (rule 1).
- **§16.1's last point** („Making it required … applies to all changing commands at once“), and **§13** with the status table before it (`428 PRECONDITION_REQUIRED`), as question 2 decided. Both change with code PR (2).
- **§37.10 rule 5 and its "As implemented (PR (3))" point 2:** „Art“ knows a ninth value, `house` → „Haus“.
- **`mre-integration.md` §21.1:** gains the pinned behaviour of the PATCH, with code PR (1).
- **`betrieb.md`:** gains the sentence of #455 answer 4, with the code PR that offers „Haus“.

**Unchanged guarantees:**
- **No write from the browser to MRE.** The browser keeps reading MRE directly (§37.10). It never sends a changing request to MRE (the owner's decision below).
- **MRE stays the source of the property's data** (`mre-integration.md` §52). DE stores nothing of its own about a property's type, name, address, surface or rent (#455 answer 2). The only exceptions are the idempotency record (§15), the AuditRecord, and the cache of a linked PropertyReference (question 6).
- **Names and contact data of Tenants stay out of the DE backend** (§37.10). MRE's property answers carry `occupantLabel` and `occupancyHistory[].name`. DE drops them unread, as it drops `phone` and `digicode`.
- **Money.** `price` is MRE's figure. It never becomes a DE Money value and never feeds any DE calculation (§21.1: „`price` … is **not** used as Money“). It is never shown next to a DE figure (§37.10 decision 8). In this step it is shown as „Miete laut MRE“ and **not edited** (question 4).
- **Leases.** Nothing of a Tenant or lease changes. A lease keeps the copy of the property it holds (ADR-046 amendment, „Stability“), and `PATCH /tenants/:id` stays step 5.
- **WEG.** No WEG area, route or figure is hidden or blocked for a house (the owner's decision below). DE's WEG module is unchanged.
- **Realm isolation.** As §37.7 and §37.10. Every MRE call carries the caller's token and Realm. MRE's handler also filters by Realm.
- **No migration.** The idempotency store and the AuditRecord table take the new scope and entity type as they are (below, "As the code stands" point 5).
- **ui-guide.** `docs/development/ui-guide.md` is not touched by this spec pull request. Question 9 gave the go for three passages in code PR (3), §3.1 without „Miete laut MRE“.

### The decided basis (verbatim)

The start of step 3, with two requirements for the spec (Entscheidung des Projektinhabers, 2026-12-13):

> **Schritt 3 starten**, Spezifikation zuerst: Objekte bearbeiten zusammen mit VC-X-91 (Objektart „Haus“). Zwei Vorgaben für die Spec, weil es der erste Schreibpfad von Weg C ist:
>
> - Jeder Schreibzugriff auf MRE läuft über das DE-Backend, nie aus dem Browser, nach dem Muster von Write-back und §58W: `Idempotency-Key`, `If-Match` gegen den gelesenen Stand, Realm-Prüfung, Vertragstest für `PATCH /properties` vorab. Das entscheidet zugleich die Machbarkeits-Frage aus VC-X-88, deshalb gehört das Ergebnis dort als Nachtrag hinein.
> - Die vier Antworten zu #455 vom 11.12. sind gesetzt: `house`, Beschriftung „Haus“, Ablage im MRE-`type`, kein Ausblenden der WEG-Bereiche, nur Hinweis; leeres oder unbekanntes `type` erzeugt eine offene Aufgabe „Art der Immobilie wählen“.

The four answers on #455, given in the chat on 2026-12-11 and recorded on #455 the same day (Entscheidung des Projektinhabers, 2026-12-11):

> 1. **Umfang:** die Beschriftung und daraus abgeleitet ein Merkmal „WEG-Einheit ja/nein“. Bei einem Haus werden die WEG-Bereiche **nicht ausgeblendet**, sondern zeigen den Hinweis „Kein WEG-Objekt“. Ausblenden kommt frühestens, wenn sich der Hinweis im echten Betrieb bewährt hat.
> 2. **Ablage:** im Feld `type` der MRE-Property, über die MRE-API. MRE bleibt die Quelle der Objektdaten (§52), DE speichert dazu nichts Eigenes.
> 3. **Kennung:** `house`, Bezeichnung „Haus“, Hilfetext „Einfamilienhaus, Doppelhaushälfte, Reihenhaus, Zweifamilienhaus; kein WEG-Objekt“.
> 4. **MRE-Oberfläche:** Der Verlust ist hinnehmbar. Bei einem leeren oder unbekannten `type` legt das Cockpit die offene Aufgabe „Art der Immobilie wählen“ an. Dazu kommt ein Satz in `betrieb.md`: Ein Objekt, das auf „Haus“ umgestellt ist, nicht mehr in der MRE-Oberfläche speichern.

The order of ADR-046's amendment, confirmed on 2026-12-11 („Vorgeschlagene Reihenfolge ist gut“), point 3: „the property editor with `PATCH /properties/:id`, contract-tested, which also carries VC-X-91“.

The "pattern of write-back and §58W" is read here as:
- §37.4, the write-back: the MRE call is made by the DE backend with the caller's token and Realm; there is no database transaction during an MRE call; DE reads before it writes and verifies after; a repeat is harmless.
- §58W and §58X: strict requests, so an unknown query parameter or body field is named and refused.
- §15 and §16.1 for `Idempotency-Key` and `If-Match`.

### As the code stands (main `e87d3a1`)

1. **MRE's handler** (MIT base `479d0ad`, `services/api/src/managers/propertymanager.js`, `update`; route `PATCH /properties/:id` in `services/api/src/routes.js`):
   - It runs `Property.findOneAndUpdate({ realmId: req.realm._id, _id: req.body._id }, req.body, { new: true })`, then answers `toProperty` of the saved document with its Tenants (`_toPropertiesData`).
   - The path's `:id` is never read: the target is `_id` from the body. The same holds for `PATCH /rents/payment` (§37.4).
   - A body without operators is applied by Mongoose as `$set`. Fields not sent stay. A field sent replaces the stored value. `address` is a nested path of the schema (`_id: false`), not a subschema of its own. Sent as an object, it is set as a whole, so a partial `address` is expected to drop the keys not sent; contract case 3 pins this.
   - The schema (`services/common/src/collections/property.ts`) has `type`, `name`, `description` (strings), `surface`, `price` (numbers), `phone`, `digicode` (strings) and `address` (`street1`, `street2`, `zipCode`, `city`, `state`, `country`). Mongoose's strict mode drops other keys. `type` is a free string, so MRE stores `house` as it is.
   - **No match** (an unknown id, or an id of another Realm): `findOneAndUpdate` returns `null` and `_toPropertiesData` fails on it, so MRE answers **`500`** with nothing changed. This is read from the code, not yet pinned.
   - **A body without `_id`:** the filter's `_id` is then `undefined`. What MongoDB does with that filter at the baseline (no match, or the Realm's first property) is **not known from reading the code**. The contract test pins it. DE never sends such a body (rule 3).
   - **The answer** carries `toProperty`: the fields above, `phone` and `digicode` included, plus `status`, `occupantLabel` and `occupancyHistory[]` with Tenants' names.
   - **Roles:** any member of the Realm may call it. MRE checks the role only for the Realm's own settings (`realmmanager.js`).
   - **No version.** Mongoose's `__v` is not raised by `findOneAndUpdate` and is not in `toProperty`. MRE has no ETag. So DE's `If-Match` cannot rest on an MRE version (rule 4).
2. **The `api` overlay** (`deploy/mre-api`, `realm-398.patch`): `realmId` is removed from every body, and a top-level `$` key is refused with `422`. DE's body has neither.
3. **MRE's form** (`webapps/landlord/src/components/properties/types.js`) offers eight types: `store`, `building`, `apartment`, `room`, `office`, `garage`, `parking`, `letterbox`. Saving a property in MRE's form resets a type the form does not know (#455).
4. **What DE reads and pins** (`services/de-backend/src/integrations/mre/`):
   - `HttpMreClient.listProperties` reads `GET /properties` and keeps `_id`, `name`, `address` and `surface` for a PropertyReference (data-model §9). It reads no `type` and no `price`.
   - `mre.contract.test.ts` pins `GET /properties`, `GET /properties/:id`, and the `500` of `GET /properties/:id` for an id of another Realm. It does not pin `PATCH /properties/:id`.
   - The only MRE write DE makes is `PATCH /rents/payment/:id/:term` (§37.4, §37.5).
   - `POST /property-references/{id}/refresh` re-reads a linked property's cached fields (VC-1-02).
5. **DE's stores:**
   - `idempotency_key` (migration 0004): a row per (Realm, scope, key) with `request_fingerprint`, `resource_id` and `result`. `scope` is free text. The rows are kept for seven days (§15, migration 0074).
   - `audit_record` (migrations 0002, 0003, 0076): `entity_type` and `action` are free text.
   - So neither needs a migration for a new scope or entity type.
6. **The cockpit** (`webapps/cockpit/src/`):
   - `rent/properties.ts` labels the eight types in German. Any other value shows as MRE writes it (§37.10 decision 8, „die Vorbereitung für `house` aus VC-X-91“).
   - The property detail (`ui/properties/PropertiesArea.tsx`) is read-only.
   - „Offene Aufgaben“ on the overview (`ui/OpenTasks.tsx`, `api/open-tasks.ts`) has four counts, all from DE reads.
   - The cockpit has no WEG area yet (ui-guide §3.1: „WEG“, P1).

### The rule (decided 2026-12-13)

1. **The write path: always through the DE backend** (the owner's decision; ADR-046 amendment, addendum).
   - The browser never sends a changing request to MRE. Every MRE write is a DE command. The DE command makes the MRE call with the caller's token and Realm, under the caller's MRE rights, as §37.4 does.
   - Each new MRE write call gets a contract test against the pinned images first, in a pull request of its own, before any code uses it (ADR-046 point 5).
   - The addendum to ADR-046's amendment records this rule and the result of the contract test for `PATCH /properties/:id`.
   - This holds for every later step of way C (step 4: e-mails; step 5: tenants and leases). Each still follows the spec-first process.
2. **The contract test, before the code** (code PR (1), questions 1 and 10). `mre.contract.test.ts` gains `PATCH /properties/:id` against the pinned images with their overlays. Each case restores what it changed. It pins:
   1. a body `{ _id, type: "house" }` → `200`, the answer and a later `GET /properties` show `type: "house"`, and every other field is unchanged (`name`, `description`, `surface`, `price`, `address`, `phone`, `digicode`);
   2. a body with `name`, `description`, `surface` and a whole `address` → each as sent, the rest unchanged (`price` included);
   3. a body with an `address` that lacks `street2` → the stored `address` has no `street2` (MRE sets the nested path as a whole);
   4. an id of another Realm of the same account → no change there. It also pins MRE's status;
   5. an unknown id → no change in the Realm. It also pins MRE's status;
   6. a body without `_id`, sent by the test alone (DE never sends one, rule 3): the test pins what MRE does, with one property in each of two Realms of the same account. The rule for the result is decided (question 10):
      - **no property changes, or a property of the same Realm changes:** code PR (1) goes on. A change in the same Realm becomes point 8 of #400, with a later overlay fix („PATCH ohne `_id` ablehnen“);
      - **a property of another Realm changes:** code PR (1) stops. The finding is handled like the PDF path: a private security advisory draft, the overlay fix first, and the write path only after it (`SECURITY.md`);
   7. `realmId` in the body is dropped (the overlay), and a top-level `$set` key is `422` (the overlay);
   8. the answer's shape: the fields DE keeps (rule 3), and the fields DE drops are there (`phone`, `digicode`, `occupantLabel`, `occupancyHistory`), so the client's drop is tested against reality.
3. **The MRE call** (`MreClient.amendProperty`, code PR (2)):
   - `PATCH /api/v2/properties/:id`, the path's `:id` and the body's `_id` both set to the `mrePropertyId` (as §37.4). The client refuses to send a body without `_id`.
   - The body holds `_id` and only the fields the command changes. It never holds `realmId`, `phone`, `digicode` or any `$` key. `address` is always sent whole, all six keys, each a string (`""` for none).
   - `surface` is written as a JSON number from its decimal text, never by float arithmetic (§37.4's rule for `amount`). The body never holds `price` (question 4).
   - From MRE's answer DE keeps only `_id`, `type`, `name`, `description`, `surface`, `price` and `address`. `phone`, `digicode`, `status`, `occupantLabel`, `occupancyHistory` and the rest are dropped unread and never logged.
   - An unexpected status or shape → `UNAVAILABLE` (as §37.4's client).
4. **`GET /api/v1/mre-properties/{mrePropertyId}`** (the read state for `If-Match`):
   - **Read:** MRE's `GET /properties` (contract-tested), not `GET /properties/:id`, whose `500` for a missing id would read as an outage (`mre-integration.md` §21.1). The property is looked up by `_id` in the list.
   - **Answer `200`:** `{ mrePropertyId, type, name, description, surface, price, address }`, each as MRE holds it. `surface` and `price` are decimal texts or `null`. `address` has its six keys, `""` for a missing one. Nothing else.
   - **`ETag: "mp-<hash>"`**: a strong tag. `<hash>` is the first 32 hex digits of SHA-256 over a canonical JSON of exactly these seven fields, in a fixed key order. Any change of one of them, in MRE's form or by DE, changes the tag. A change of `phone`, `digicode` or the occupancy does not.
   - **Errors:**
     - not in the Realm's list → `404 NOT_FOUND`;
     - a malformed id (not 24 hex digits) → `400`;
     - MRE down → `503 EXTERNAL_SYSTEM_ERROR`;
     - MRE's `401`/`403` → as §37.1.
   - **Strict:** any query parameter is `400` (§58W).
5. **`POST /api/v1/mre-properties/{mrePropertyId}/amend`** (the command; scope `mre-property.amend`):
   - **Headers:**
     - `Idempotency-Key`: required (question 2). A missing key is `400 VALIDATION_ERROR` with `field = "Idempotency-Key"`, `code = "REQUIRED"`;
     - `If-Match`: required (question 2). A missing one is `428 PRECONDITION_REQUIRED`. `*` is refused as missing. The format is as §16.1, and a tag that is not an `mp-` tag never matches.
   - **Body** (strict, §58X): an object with at least one of `type`, `name`, `description`, `surface`, `address`; an empty object is `400`. `price` is not editable in this step (question 4): like any other key it is an unknown field, `400`.
     - `type`: one of the nine values `store`, `building`, `apartment`, `room`, `office`, `garage`, `parking`, `letterbox`, `house`. Any other value is `400 INVALID_FORMAT` (since VC-X-117 (api-design.md §90A) `INVALID_ENUM`). DE writes no value the editor does not offer.
     - `name`: trimmed, 1–200 characters (question 7).
     - `description`: 0–2000 characters, kept as typed.
     - `surface`: a decimal text `≥ 0` with at most two decimals and at most 9 integer digits, or `null` for none.
     - `address`: an object with exactly the six keys, each a trimmed string of 0–200 characters.
   - **Order of checks:**
     1. the Realm check of every route (`organizationid`, the caller's membership resolved through MRE, `mre-integration.md` §47.1), before any check of the request, as §58X has it;
     2. `400` (path, headers, body), then the `428`;
     3. **idempotent replay:** the key exists for (Realm, scope). The same fingerprint (the path's id and the normalised body, not `If-Match`) → the recorded result, status and `ETag` as then, without an MRE call. Another fingerprint → `409 IDEMPOTENCY_CONFLICT` (§15);
     4. **read** the property as rule 4 does. Not in the list → `404`; MRE down → `503`; `401`/`403` → as §37.1;
     5. **no-op:** every field of the body equals the value read → `200` with the read state and its `ETag`. There is no PATCH, whatever `If-Match` says (§16.1's 2xx exception: the desired state is already there). A retry after a lost answer is therefore a retry, not a conflict;
     6. **`If-Match`:** no tag equals the `ETag` of the state read → `412 VERSION_CONFLICT` with `details.currentETag` and the state read in `details.current`. Nothing is written. The client shows the difference and lets the user apply again (as §16.1's "Reading the current version");
     7. **write:** the PATCH of rule 3;
     8. **verify** the answer: every field sent has the value sent, normalised as rule 4 reads it. No answer, an error answer, or a failed check → **read once more** (rule 4's read) and check that read the same way:
        - it passes → success (the PATCH reached MRE, only its answer was lost);
        - it fails → `503 EXTERNAL_SYSTEM_ERROR` with `details.reason = "MRE_WRITE_REFUSED"` (an error answer) or `"MRE_UNAVAILABLE"` (none), and nothing recorded (a retry with the same key runs again);
     9. **record** (one READ COMMITTED transaction, after the MRE call):
        - the idempotency row with the result;
        - an AuditRecord (`entity_type = "MreProperty"`, `entity_id = mrePropertyId`, `action = "AMENDED_IN_MRE"`, the actor, `metadata` with the Realm and the names of the fields changed, plus `type` before and after; no free-text values, question 8);
        - question 6's cache step.
        - If the key's row was inserted by a concurrent request in between, the insert finds it: the same fingerprint → that request's recorded result; another → `409 IDEMPOTENCY_CONFLICT`.
   - **No database transaction is open during an MRE call**, and **no claim before it.** The order is read → write → verify → record. A crash between the PATCH and the record leaves no key. The retry with the same key reads the property, finds the body's values there (step 5) and records the no-op's answer. MRE sees one PATCH.
   - **Success:** `200` with the state after the write (rule 4's fields) and its new `ETag`. A no-op also answers `200`.
   - **Residual risk, accepted with the order above (review of #481):** a crash between the PATCH and the record leaves the change in MRE, and the retry with the same key records it as a no-op, so **no AuditRecord** names it, although DE made it. Without a claim before the MRE call the two cases cannot be told apart; the idempotency row and the cache step are still written.
   - **Residual risk, accepted as in §37.4 (question 3):** MRE has no version. An edit of the **same fields** in MRE's form between DE's read (step 4) and DE's PATCH (step 7) is overwritten. The window is one request. An edit of other fields is not lost, because the PATCH sets only the fields sent.
6. **The editor in the cockpit** (code PR (3)):
   - The property detail gains „Bearbeiten“. The form loads `GET /mre-properties/{id}` and keeps its `ETag`. The detail itself stays on MRE's list read (§37.10).
   - **Fields:**
     - „Art“: a choice of the nine types in German, „Haus“ with the help text of #455 answer 3. An empty or unknown type preselects nothing and says „Art der Immobilie wählen“;
     - „Name“;
     - „Beschreibung“;
     - „Fläche (m²)“;
     - the six address lines.
     `phone` and `digicode` are neither shown nor sent (§37.10 decision 8).
   - **„Miete laut MRE“** stays a display, not a field (question 4): MRE's `price`, with „In MRE öffnen“ beside it. It becomes editable with the lease editor, once its meaning (MRE's default for new leases) can be seen on the page. `price` still counts in the `ETag` (rule 4), so a change of it in MRE is detected.
   - **Sending:**
     - Only changed fields are sent. A form without a change sends nothing.
     - The `Idempotency-Key` is generated once per form submission and reused when the same submission is retried after a network error.
     - `If-Match` is the loaded `ETag`.
   - **`412`:** the form shows the values now in MRE beside the user's own, and does not discard the user's input (as the split editor keeps its 412 conflict version visible). „Übernehmen“ sends again with the new `ETag`. *(Decided more precisely on 2026-12-13, see "Decisions on code PR (3)": „Übernehmen“ takes MRE's state and `ETag` into the form and sends nothing; MRE's value stands only beside a field both changed differently.)*
   - **After success:** the cockpit invalidates the MRE property list (`mre-property-list`), the setup list of Einrichtung → Objekte and, after question 6's cache step, DE's property references.
   - „In MRE öffnen“ stays. For a property of type `house`, the editor says once: „In der MRE-Oberfläche nicht speichern: Sie kennt die Art „Haus“ nicht und setzt sie zurück.“ (#455 answer 4; the same sentence goes into `betrieb.md`).
7. **„Haus“ and „Kein WEG-Objekt“** (VC-X-91, #455 answers 1 and 3):
   - `propertyTypeText` gains `house` → „Haus“. The list, the detail and the tenant detail show it.
   - **The feature „WEG-Einheit ja/nein“** is derived in the cockpit from MRE's `type`. `house` means **no**. Every other type makes **no statement**: a „Wohnung“ is not shown as a WEG unit, because MRE does not know it.
   - **The hint „Kein WEG-Objekt“** (one sentence, no warning colour) stands:
     - on the property detail of a house, beside „Art“;
     - on every page of a WEG area or a WEG reference that names a house, once such a page exists (ui-guide §6.10; question 5);
     - nothing is hidden or blocked. WEG data a user entered for a house stays visible and usable.
8. **The open task „Art der Immobilie wählen“** (#455 answer 4):
   - **The count:** „Offene Aufgaben“ on the overview gains a fifth count, the properties of the Realm whose `type` is empty or not one of the nine values. It is read from MRE's property list in the browser (the same read as `…/objekte`, query key `mre-property-list`), so no DE route changes. It is derived, never stored: it disappears when the type is set, in the cockpit or in MRE.
   - **The link:** `…/objekte?art=offen`, the property list filtered to these properties. `art` is the list's only URL parameter; the search stays out of the URL (§37.10). Each row then links to its editor.
   - **MRE down:** this count says „nicht lesbar“, and the other four counts still show (BR-MRE-004's spirit: an MRE outage hides nothing of DE's). With zero such properties, there is no entry (as the other counts).

### Edge cases (decided)

1. **A property not in the Realm's list** (deleted in MRE, another Realm, a typo): the read and the command answer `404`. There is no PATCH, so MRE's `500` for a missing id (point 1) is never reached.
2. **A property changed in MRE's form after the editor loaded:** `412` with the new state (rule 5 step 6), unless the change made exactly the user's values (no-op `200`).
3. **A house saved in MRE's form:** MRE resets `type` to one of its eight, or to empty. If empty, the open task counts it again. The editor's sentence and `betrieb.md` warn of this (#455 answer 4, accepted loss).
4. **A type DE does not know**, written by an import or by hand into MRE: shown as MRE writes it (§37.10 decision 8) and counted by the open task. The editor preselects nothing. Saving another field without choosing a type leaves `type` as it is, because only changed fields are sent.
5. **`surface` or `price` stored by MRE with more than two decimals or as a float artefact** (`99.99000000001`): the read shows MRE's value as a decimal text of up to 15 significant digits. `price` is never sent (question 4); an unchanged `surface` is not sent either. The editor's field shows it rounded to two decimals only when the user edits it.
6. **An `address` with only some keys in MRE:** read with `""` for each missing key. Saving the address writes all six (rule 3). A key MRE had as `undefined` becomes `""`, which MRE's form shows the same way.
7. **Two users edit the same property in the cockpit:** the second gets `412` (the first changed the `ETag`), or a no-op `200` if they set the same values.
8. **The same submission twice** (a double click, a retry after a timeout): the same `Idempotency-Key` → at most one PATCH per request, the same values and one result. If both run at the same time, two equal PATCHes can reach MRE: both read the old state before either writes. That is harmless, because they set the same values. A second request that reads after the first wrote answers a no-op. Either way the end state is the one wanted, and the record's insert makes both answer one result.
9. **A key older than seven days** is a new request (§15). With the values already in MRE, it is a no-op.
10. **A renter member of the Realm** (MRE role `renter`): MRE lets every member edit, and so does DE (point 1). The cockpit is a landlord's app; no extra role check is proposed.

### Effect on existing clients and tests

- No existing route, field or answer changes. The route inventory gains two routes.
- `BACKEND_PIN` of the cockpit moves to the backend commit of code PR (2) in code PR (3). *(As implemented: the pin moved already in code PR (2), #481, because the cockpit's gate test checks the route inventory of every backend change; see "As implemented (VC-X-98, PR (2))" point 8.)*
- `mre-integration.md` §21.1 gains the PATCH's pinned behaviour. §37.10's „Art“ list gains `house`.
- The fake MRE (`fake-mre.test-support.ts`) gains `PATCH /properties/:id` with MRE's behaviour: `$set` of the fields sent, `address` replaced whole, `500` without a match, the answer with `phone`, `digicode` and the occupancy. It also gains switches to fail the PATCH, to apply it and drop the answer, and to change the property between the read and the PATCH.

### Tests the implementation needs

- **Contract (code PR (1)):** rule 2's eight cases against the pinned images with overlays.
- **MRE client:**
  - the body (`_id` set, only changed fields, `address` whole, numbers from decimal text, no `realmId`, `phone` or `digicode`);
  - no body without `_id`;
  - the answer's drop: `phone`, `digicode` and Tenants' names absent from the result and from every log line;
  - an unexpected shape → `UNAVAILABLE`.
- **Domain:**
  - the ETag (the same for the same seven fields; changed by each one of them; unchanged by `phone`, `digicode` or the occupancy);
  - the no-op check;
  - the body validation (each refusal, the nine types, `house` accepted, an empty body refused, `price` refused as an unknown field).
- **Use case:**
  - the order read → write → verify → record, with no database transaction during an MRE call;
  - the replay without an MRE call;
  - `409` on another fingerprint;
  - `412` with the current state;
  - the no-op without a PATCH and regardless of `If-Match`;
  - a lost answer → the second read → success;
  - an error answer with the values absent → `503` and no record;
  - **a crash between the PATCH and the record:** the retry with the same key records success, and the fake MRE counts one PATCH;
  - two concurrent requests with one key answer one result.
- **API:** the `400`s (each field, an unknown body key, a query parameter, a missing `Idempotency-Key`), the `428`, the error mapping, the `ETag`, Realm isolation (another Realm's property → `404`).
- **End to end** against the fake MRE and the database:
  - read → amend `type` to `house` → read shows `house` with a new `ETag`;
  - the old `ETag` now `412`;
  - the AuditRecord without free-text values;
  - no Tenant's name in any log line.
- **Cockpit:**
  - the editor (fields, only changed fields sent, the key reused on retry, `412` keeping the input, invalidation);
  - „Haus“ in the list, the detail and the tenant detail;
  - „Kein WEG-Objekt“ on a house and nowhere else;
  - the fifth count with empty, unknown, `house` and known types, MRE down;
  - `…/objekte?art=offen`.
- **Browser run (browser-e2e):** on the real stack, set a property to „Haus“ in the cockpit; MRE's own `GET /properties` then answers `house`.

### Mutations (each applied alone, restored byte for byte; each must turn a test red)

1. The client sends the body without `_id` (code PR (2), question 10: „Body ohne `_id` gesendet“ must turn red).
2. The client sends `address` partially (only the changed key).
3. The client sends every field read, not only the changed ones.
4. `phone` or `digicode` kept from the answer.
5. `occupantLabel` written to a log line.
6. The ETag computed without `address` (a changed address keeps the tag).
7. The `If-Match` check skipped.
8. The no-op check skipped (a retry after a lost answer becomes `412`).
9. The verification skipped (an error answer with the values absent answers success).
10. The record before the PATCH (a failed PATCH leaves a recorded success).
11. The replay keyed without the path's id (one key amends two properties).
12. `type` accepted as free text (`villa` written to MRE).
13. The cockpit writes to MRE directly (a `PATCH` to `/api/v2/properties` from the browser).
14. The fifth count reads `house` as unknown.
15. „Kein WEG-Objekt“ shown for `apartment`.
16. `price` accepted in the amend body (question 4).

### Migration

None. The idempotency store and the AuditRecord table take the new scope and entity type as they are (point 5).

### Release note (with code PR (3))

„Objekte bearbeiten: Art, Name, Beschreibung, Fläche und Adresse eines Objekts lassen sich im Cockpit ändern; das Cockpit schreibt über das DE-Backend in MicroRealEstate. Neu ist die Art „Haus“ (Einfamilienhaus, Doppelhaushälfte, Reihenhaus, Zweifamilienhaus; kein WEG-Objekt). Ein Objekt ohne bekannte Art erscheint unter „Offene Aufgaben“. Ein Objekt der Art „Haus“ nicht in der MRE-Oberfläche speichern: Sie setzt die Art zurück.“

### The questions, decided (Entscheidung des Projektinhabers, 2026-12-13)

The owner decided the ten questions in the chat on 2026-12-13, eight as proposed and two otherwise (4 and 10). The answers, verbatim:

> Die zehn Fragen zu #478, entschieden. Acht wie vorgeschlagen, zwei anders (4 und 10):
>
> 1. **Drei Code-PRs** in der genannten Reihenfolge: Vertragstest, Backend, Cockpit.
> 2. **`If-Match` und `Idempotency-Key` Pflicht** für diesen Befehl, `428 PRECONDITION_REQUIRED` und `400 REQUIRED`. Der Satz für §16.1 wie vorgeschlagen; die neue Kategorie in §13 samt Zeile in der Statustabelle.
> 3. **Restrisiko akzeptiert**, wie P4-D6 beim Write-back. Kein zweiter Lesezugriff vor dem PATCH.
> 4. **`price` nicht editierbar** in diesem Schritt. Das Feld ist MREs Vorgabe für neue Verträge, und genau das wird im Cockpit als „die Miete“ missverstanden, solange es keinen Vertragseditor gibt. Anzeige „Miete laut MRE“ bleibt, dazu „In MRE öffnen“. Editierbar wird es mit dem Vertragseditor, wenn seine Bedeutung auf der Seite erkennbar ist. Die sieben Felder für den `If-Match`-Hash bleiben trotzdem sieben; `price` geht in den Hash ein, damit eine Änderung in MRE erkannt wird.
> 5. **„Kein WEG-Objekt“ jetzt im Objektdetail**, nicht im Split-Editor. Die WEG-Seiten übernehmen den Hinweis, wenn sie gebaut werden.
> 6. **Cache der verknüpften PropertyReference im Record-Schritt aktualisieren**, aus der PATCH-Antwort, wie `refresh` es täte, mit Version und AuditRecord. Kein zweiter MRE-Read.
> 7. **`name` Pflicht**, 1 bis 200 Zeichen.
> 8. **AuditRecord: nur Feldnamen**, dazu `type` vorher und nachher. Keine Freitextwerte.
> 9. **ui-guide: Go** für die drei Stellen in Code-PR (3), mit einer Änderung aus Punkt 4: In §3.1 lautet die Feldliste „Art, Name, Beschreibung, Fläche, Adresse“, ohne „Miete laut MRE“.
> 10. **Vertragsfall ohne `_id`: nicht anhalten, sondern die Regel jetzt festlegen.** DE sendet `_id` immer; das wird durch einen Mutationstest in Code-PR (2) festgenagelt („Body ohne `_id` gesendet“ muss rot werden). Ergibt der Vertragstest, dass MRE einen Body ohne `_id` auf ein Objekt **desselben** Realms anwendet, geht Code-PR (1) weiter, und der Befund wird Punkt 8 in #400 mit einem späteren Overlay-Fix („PATCH ohne `_id` ablehnen“). Ergibt er, dass ein Objekt eines **anderen** Realms geändert werden kann, hält PR (1) an, und der Befund läuft wie der PDF-Pfad: privater Advisory-Entwurf, Overlay zuerst, Schreibpfad erst danach.

The questions as they were put, each with its decision:

1. **The pull requests.**
   - *Proposal:* three code pull requests, in this order:
     1. the contract test of rule 2 alone, with `mre-integration.md` §21.1 and the ADR-046 addendum's result;
     2. the backend: the client, the two routes, the fake MRE and their tests;
     3. the cockpit: the editor, „Haus“, „Kein WEG-Objekt“, the fifth count, `betrieb.md`, the ui-guide rows of question 9.
   - *Alternative:* (2) and (3) together. That is one larger review, but the route and its first client land at once.
   - **Decided:** as proposed, three code pull requests in this order.
2. **`If-Match` and `Idempotency-Key` required for this command.**
   - *Proposal:* both required: `428` without `If-Match`, `400 REQUIRED` without the key. §16.1's last point gets one sentence: „A command that writes to MRE requires `If-Match` from the start, because MRE keeps no version of its own and a write without it would overwrite blindly; the decision for DE's own commands stays as it is.“
   - `428` with `code = "PRECONDITION_REQUIRED"` is new: a category in §13 and a row in the status table above it. RFC 6585 §3 gives this status to a missing precondition.
   - *Alternative:* both optional, as §16.1 and §15 have them for DE's commands, and the cockpit always sends them. That keeps one rule for all commands, but a client that leaves them out writes blindly into MRE.
   - **Decided:** as proposed, with §16.1's sentence and the new category in §13 with its row in the status table.
3. **The residual risk** of rule 5 (an edit of the same fields in MRE's form within one request is overwritten).
   - *Proposal:* accept it, as P4-D6 accepted it for the write-back (§37.4).
   - *Alternative:* a second read right before the PATCH. That narrows the window but does not close it, and costs a call per write.
   - **Decided:** as proposed; no second read before the PATCH.
4. **The rent (`price`) in the editor.**
   - *Proposal:* editable, labelled „Miete laut MRE“, with the sentence of rule 6. It is MRE's default rent for a new lease and changes no existing lease.
   - *Alternative:* not editable in the cockpit, and „In MRE öffnen“ for it. That avoids a field whose effect a user may misread.
   - **Decided otherwise:** `price` is **not editable** in this step. „Miete laut MRE“ stays as a display with „In MRE öffnen“; it becomes editable with the lease editor. The `ETag` keeps its seven fields, `price` included (rules 3 to 6 and the release note follow this).
5. **Where „Kein WEG-Objekt“ stands now.**
   - *Proposal:* on the property detail now. The WEG pages carry it when they are built: their spec takes it from here, and ui-guide §6.10 gains the sentence (question 9).
   - *Alternative:* also now in the split editor, beside a WEG reference (Jahresabrechnung, Sonderumlage) on a split whose property is a house. That is one more MRE lookup in the split editor.
   - **Decided:** as proposed; on the property detail now, not in the split editor.
6. **The cache of a linked PropertyReference.** After a name, address or surface change, DE's cache (data-model §9) still holds the old values until „Aktualisieren“.
   - *Proposal:* the record step applies the change to the cache of the Realm's PropertyReference linked to this MRE property, if there is one, from the PATCH's answer, exactly as `POST …/refresh` would (its version, its AuditRecord). There is no second MRE read.
   - *Alternative:* leave the cache alone; the cockpit calls `refresh` after a successful amend. That is two requests, and a failure between them leaves the cache stale until the next refresh.
   - **Decided:** as proposed; the record step updates the cache from the PATCH's answer, with its version and AuditRecord, without a second MRE read.
7. **`name` required.**
   - *Proposal:* 1–200 characters, never empty. Every list, the setup and DE's PropertyReference show it.
   - *Alternative:* allow empty, as MRE does.
   - **Decided:** as proposed, 1 to 200 characters.
8. **What the AuditRecord keeps.**
   - *Proposal:* the field names changed, and `type` before and after; no free-text values (name, description, address), because they may hold a person's data and MRE holds them anyway.
   - *Alternative:* the values before and after, under the pseudonymisation of migration 0076.
   - **Decided:** as proposed; field names only, plus `type` before and after.
9. **ui-guide.md** (only with the owner's go).
   - *Proposal:* code PR (3) may:
     - add to §3.1's row „Objekte“: „bearbeiten (Art, Name, Beschreibung, Fläche, Adresse) über das DE-Backend“ (the list as decided, without „Miete laut MRE“);
     - add to §6.7 after „Keine Objekt-Stammdaten in DE neu editieren.“: „Bearbeitet wird in MRE über das DE-Backend (api-design §37.11); DE speichert davon nichts.“;
     - add to §6.10 one sentence: „Bei einem Objekt der Art „Haus“ zeigt jede WEG-Seite den Hinweis „Kein WEG-Objekt“; nichts wird ausgeblendet.“
   - *Alternative:* no ui-guide change in this step.
   - **Decided:** go for the three passages in code PR (3), with §3.1's list „Art, Name, Beschreibung, Fläche, Adresse“ (question 4).
10. **The contract test's case 6** (a body without `_id`).
    - *Proposal:* if MRE changes a property, code PR (1) stops and the owner decides: an overlay that refuses a PATCH without `_id`, or no write path for properties.
    - *Alternative:* go on regardless, because DE never sends such a body. The risk is then only MRE's own form, as before.
    - **Decided otherwise:** no stop for the owner; the rule is set now (rule 2, case 6). DE always sends `_id`, pinned by mutation 1 in code PR (2). A body without `_id` applied in the **same** Realm: PR (1) goes on, and the finding becomes point 8 of #400 with a later overlay fix. A property of **another** Realm changed: PR (1) stops, a private advisory draft, the overlay first, the write path after it.


### Decisions on code PR (3) (Entscheidung des Projektinhabers, 2026-12-13)

The two questions of #482, decided in the chat, quoted as given:

> Beide angenommen.
>
> 1. **„Übernehmen“ nach 412:** Ja. Die vom Nutzer geänderten Felder bleiben, alle anderen kommen frisch aus MRE, und das Formular bekommt den neuen `ETag`. Zwei Bedingungen: „Übernehmen“ sendet nichts, der Nutzer speichert danach ausdrücklich noch einmal. Und ein Feld, das der Nutzer geändert hat **und** das in MRE inzwischen anders ist, wird markiert, mit dem MRE-Wert daneben, damit die Entscheidung bewusst fällt; nur bei solchen Feldern steht der Konflikt sichtbar auf der Seite.
>
> 2. **ui-guide §3.1, Zeile „Objekte“:** Ja, „nur lesend“ und „Ändern in MRE“ entfallen, in Code-PR (3), wenn der Editor da ist.

This makes rule 6's `412` point precise: „Übernehmen“ is no second send, and the table of all fields gives way to marks at the fields in conflict.

### As implemented (VC-X-98, PR (1))

Code PR (1), #479: the contract test of rule 2, before any code uses the call. No DE code, route or migration.

1. **The eight cases** (`services/de-backend/src/integrations/mre/mre.contract.test.ts`, against the pinned MRE images with their overlays in CI's `compose-smoke`; each case restores what it changed). Two properties in one Realm and one in a second Realm of the same account; every case compares the editable fields of all three before and after:
   1. `{ _id, type: "house" }` → `200`; the answer and `GET /properties` show `house`, every other field unchanged, the other properties untouched;
   2. `name`, `description`, `surface` and a whole `address` → each as sent; `type`, `price`, `phone` and `digicode` unchanged;
   3. an `address` without `street2` → stored without `street2`: MRE sets the nested path as a whole, so DE always sends all six keys (rule 3);
   4. another Realm's property, both ways (path and `_id` of the other Realm under `organizationid` of this one) → `500`, nothing changes in either Realm;
   5. an unknown id → `500`, nothing changes;
   6. **a body without `_id` → `500`, and no property of either Realm changes.** Read from the code, the reason is that Mongoose keeps `_id: undefined` in the filter and the driver sends it as `null`, which matches no document. So the case of question 10 that would stop the write path (a change in another Realm) does not occur, nor does a change in the same Realm: no point 8 for #400;
   7. `realmId` in the body is dropped by the overlay (the property stays in its Realm); a top-level `$set` is `422`, nothing changes;
   8. the answer carries `_id`, `type`, `name`, `description`, `surface`, `price`, `address`, and the fields DE drops unread: `phone`, `digicode`, `occupantLabel`, `occupancyHistory`.
2. **Recorded:** the result in the addendum to ADR-046's amendment (English and German) and the pinned behaviour in `mre-integration.md` §21.1.

### As implemented (VC-X-98, PR (2))

Code PR (2), #481: the backend of the editor. No migration, no cockpit change; the cockpit's editor, „Haus“ and „Kein WEG-Objekt“ come with code PR (3).

1. **The client** (`integrations/mre/http-mre-client.ts`, the body and the read shape in `mre-property-body.ts`):
   - `amendProperty` sends `PATCH /api/v2/properties/:id` with the body of `propertyWriteBody`: `_id` always (it throws without a 24-hex id), then only `type`, `name`, `description`, `surface` (a JSON number from its decimal text, or `null`) and `address` (all six keys) as given. Nothing else of the write object is ever copied, so `price`, `realmId`, `phone`, `digicode` or a `$` key cannot reach MRE.
   - `readEditableProperty` reads `GET /properties` and finds the property by `_id` (rule 4). Both keep only the seven fields: a missing text reads as `""`, a missing address as six empty keys, and a number as a decimal text of up to 15 significant digits (edge cases 5 and 6). `phone`, `digicode`, `status`, `occupantLabel` and `occupancyHistory` are dropped unread; an error message names paths, never values.
   - **Different from rule 3's last point:** a PATCH answer that is not `200` is `REFUSED` with its status, and a `200` with an unexpected shape or another `_id` is `NO_ANSWER`; `401` is `UNAUTHENTICATED`, `403`/`404` `FORBIDDEN`. Rule 5 step 8 needs the two kinds apart (`MRE_WRITE_REFUSED` against `MRE_UNAVAILABLE`); the read keeps rule 4's `UNAVAILABLE`.
2. **The rule** (`domains/property-reference/mre-property-edit.ts`, pure): the `ETag` `mp-` and the first 32 hex digits of SHA-256 over the canonical JSON of the seven fields (through the `Fingerprinter` port, `price` included); the no-op test; the write of **only the fields that differ** from the state read (`address` whole); the replay fingerprint over the path's id and the normalised body (`surface` as exact decimal).
3. **The command** (`application/mre-property-edit.ts`): replay (peek) → read → no-op → `If-Match` → PATCH → verify → record, as rule 5.
   - A no-op records the idempotency row and the cache step, but **no AuditRecord**: nothing changed in MRE.
   - Verify: an `ANSWERED` that does not hold the values, an error answer or none → one more read. It passes → success; it fails → `503` with `MRE_WRITE_REFUSED` (an answer came) or `MRE_UNAVAILABLE` (none), nothing recorded.
4. **The record** (`infrastructure/postgres/mre-property-amend-store.ts`): one READ COMMITTED transaction after the MRE call: claim the key (a concurrent same fingerprint → its result, another → `409`), the result, the AuditRecord (`MreProperty`, `AMENDED_IN_MRE`, `metadata` `{ mreRealmId, fields, typeBefore, typeAfter }`, `new_version` `null`: an MRE property has no DE version), and question 6's cache step: the linked PropertyReference takes the PATCH answer as a `FOUND` observation through the same code as the refresh (`applyObservation`), with its version and AuditRecord. A property without a reference has no cache step.
5. **The routes** (`api/mre-properties.ts`): `GET /api/v1/mre-properties/{mrePropertyId}` and `POST …/amend`, both `200` with `ETag: "mp-…"`.
   - **The order of the `400`s, more precise than step 2:** the path, then a query parameter, then the body (an unknown field named alone, §58X), then the headers (`Idempotency-Key` `REQUIRED` or `INVALID_FORMAT`, `If-Match` `INVALID_FORMAT`), then the `428`. `*` and a list of weak tags count as missing.
   - `412 VERSION_CONFLICT` carries `details.currentETag` and `details.current`; `503 EXTERNAL_SYSTEM_ERROR` carries `details.reason`. Both answers come from the central table.
   - `§13`, the table of §14 and `§16.1` now name the `428` (question 2).
6. **Tests:** the domain rule, the client against a fake MRE, the command against an in-memory world, the routes (`api/mre-properties.test.ts`), and against PostgreSQL `mre-property-edit.e2e.test.ts` (read → amend → read with the new `ETag`, the old one `412`; the AuditRecord without free text; the cache step; replay and `409`; a crash between PATCH and record; a lost answer; no Tenant's name in a log line). The contract test gains the case "DE's client: `amendProperty` sends `_id` and the fields, `readEditableProperty` reads them back without `phone` or `digicode`" (CI's `compose-smoke`), and the PATCH block now restores after each case (`afterEach`), as #479's review asked.
7. **Mutations** (each applied alone, restored byte for byte; each turned tests red): 1 (the body without `_id`: 12 tests), 2 (`address` partial), 3 (every field sent), 4 (`phone`/`digicode` kept), 5 (`occupantLabel` logged), 6 (the `ETag` without `address`), 7 (`If-Match` skipped), 8 (no-op skipped), 9 (verification skipped), 10 (record before the PATCH), 11 (the fingerprint without the path's id), 12 (`type` as free text), 16 (`price` in the body). 13 to 15 concern the cockpit and run with code PR (3).
8. **The cockpit's backend pin** (`webapps/cockpit/src/gate/backend-pin.ts`) moves to this PR's backend commit (181 routes, the new inventory's hash), earlier than "Effect on existing clients and tests" planned: the gate test fails on any inventory change. `USED_ROUTES` is unchanged; the cockpit calls the new routes with code PR (3).

### As implemented (VC-X-98, PR (3))

Code PR (3), #482: the cockpit. No backend change, no migration; the pin stays at #481's commit, and `USED_ROUTES` gains the two routes.

1. **The client** (`src/api/mre-property-edit.ts`): `readMreProperty` and `amendMreProperty` on the two DE routes, with `If-Match` and `Idempotency-Key` through the DE client. An answer for another property, without the `"mp-…"` tag or of another shape is refused as unexpected, never shown. `propertyConflictOf` takes a `412`'s `details.currentETag` and `details.current` for „Übernehmen“. The DTO types come from the backend's `client-contract.ts` (`MrePropertyDto`, `AmendMrePropertyInputDto`). Every write goes to `/api/v1/mre-properties/…`; the browser sends no changing request to MRE (rule 1).
2. **The form** (`src/rent/property-form.ts`, pure): the loaded values (an empty or unknown type preselects nothing; the surface with a decimal comma, as MRE holds it), and the amendment of **only the fields that differ** from the state edited (`address` whole when one line changed, each line trimmed; `name` trimmed; `price` never). A value of MRE with spaces around it, or a surface with more decimals (edge case 5), left as shown, is no change. **Different from edge case 5's last sentence:** the field shows such a surface as MRE holds it (`99,99000000001`), not rounded; left as shown it is not sent, and a user who edits it gets the two-decimal refusal until they shorten it themselves. Rounding on the first edit would send a value the user did not type. The limits are the backend's: `name` 1–200, `description` up to 2000, `surface` ≥ 0 with at most two decimals and nine integer digits or empty, an address line up to 200; each refusal is a German sentence at its field.
3. **The editor** (`src/ui/properties/PropertyEditor.tsx`): „Bearbeiten“ on the property detail opens it below „Objekt laut MRE“; it loads the route with its `ETag` (never from a cache). Fields as rule 6; „Miete laut MRE“ stays on the detail as a display. A form without a change sends nothing („Keine Änderung: Es wurde nichts gesendet.“).
   - **The key:** one per submission, kept while the same body is sent against the same `ETag` (a retry after no answer, „Erneut senden“); a changed input or a new `ETag` is a new submission with a new key.
   - **`412`** (as decided on 2026-12-13, "Decisions on code PR (3)"): a notice that the object was changed in MRE, the input kept, and „Übernehmen“. A field the user changed **and** MRE changed meanwhile to another value is marked at the field: „In MRE inzwischen: <value>. Bitte prüfen, welcher Wert gelten soll.“ (also in its `aria-describedby`); no other field shows the conflict, and the notice says how many are marked. „Übernehmen“ sends nothing: the form takes MRE's `ETag` and MRE's value for every field the user did not change, keeps the user's changes and their marks, and says „Stand aus MRE übernommen, nichts gesendet.“. The next „Speichern“ sends only the user's changes against the new `ETag`, with a new key. A mark goes when the user takes MRE's value.
   - **After success:** the editor closes, the detail says „Gespeichert in MRE.“, and the cockpit invalidates `mre-property-list`, `mre-properties` (Einrichtung → Objekte) and DE's property references.
   - With „Haus“ chosen, the editor says: „Haus: Einfamilienhaus, Doppelhaushälfte, Reihenhaus oder Zweifamilienhaus; kein WEG-Objekt.“ and #455 answer 4's sentence.
4. **„Haus“ and „Kein WEG-Objekt“** (`src/rent/properties.ts`): the nine types in one list (`PROPERTY_TYPES`, the backend's nine), `house` → „Haus“; `needsPropertyType` and `isNoWegProperty` (house only). The list and the detail show „Haus“; the detail shows „Kein WEG-Objekt“ beside „Art“ for a house only. The tenant detail shows no „Art“ (it names its properties by name), so nothing changed there.
5. **The fifth open task** (`src/ui/OpenTasks.tsx`): „Art der Immobilie wählen“, „N Objekt(e) ohne bekannte Art“, from the same read and query key as the list (`mre-property-list`), linking `…/objekte?art=offen`. Zero shows no entry; MRE down says „Aus MRE gerade nicht lesbar.“ while the four DE counts still show. The list with `?art=offen` shows only these properties, with a note and the link „Alle Objekte“.
6. **Tests:** the client (`mre-property-edit.test.ts`, with its own gate test of both routes), the form (`property-form.test.ts`), the editor, „Haus“, „Kein WEG-Objekt“ and `?art=offen` in jsdom (`property-editor.test.tsx`), the fifth count in the overview Durchstich (`durchstich-offene-aufgaben.test.tsx`), and in the browser against the real stack (`e2e/durchstich.spec.ts`: a property set to „Haus“ in the editor, then MRE's own list answers `house`, with no changing request from the browser to `/api/v2`).
7. **Mutations** (each applied alone, restored; each turned tests red): 13 (the cockpit's write sent to MRE's path instead of the DE route: 6 tests), 14 (the fifth count reads `house` as unknown: 2 tests), 15 („Kein WEG-Objekt“ also for an apartment: 2 tests). After the review of #482, four further mutations turn tests red too: no entry at zero removed (`hiddenWhenZero`), the invalidation of `mre-properties` or of DE's property references removed, and the surface compared as text instead of as a number.

## 37.12 Rent calls, reminders and their PDFs in the Cockpit: step 4 of way C, read-mostly, sending behind a switch (VC-X-100, specified, decided: no migration)

**Status:** **specified, decided; built: code PRs (1), (3), (2) and (4)** (VC-X-100; decided by the owner on 2026-12-14, below "The owner's decision"; below "As implemented (VC-X-100, PR (1))", "As implemented (VC-X-100, PR (3))", "As implemented (VC-X-100, PR (2))" and "As implemented (VC-X-100, PR (4))"). Sending stays off in operation: both switches are off, and only the owner turns them on (`betrieb.md` §9.10). **When (Entscheidung des Projektinhabers, 2026-12-15):** „**Versand einschalten:** Das ist an das Go-live gekoppelt, nicht an einen Termin. Bedingungen: die Abnahme aus #391 ist durch, inklusive echtem PDF auf dem Mac mini; der Gate-Fall zum Emailer-Overlay ist grün; und Daniel hat mit dem SMTP-Fänger in der Testumgebung einmal eine Mahnung an sich selbst geschickt und das Ergebnis gesehen. Erst dann setzt Daniel beide Schalter, `ALLOW_SENDING_EMAILS` und `DE_ALLOW_SENDING_EMAILS`, mit einem Eintrag in betrieb.md unter dem Datum. Bis dahin bleibt beides aus.“ The conditions and the dated entry are kept in `betrieb.md` §9.10. This is step 4 of the order in ADR-046's amendment (VC-X-88): „rent calls, reminders and PDFs“. The owner started it on 2026-12-13 with three requirements (below, "The decided basis"). The questions at the end are decided: all as proposed, except question 5 (the file name carries the Tenant's name), with additions to questions 7, 8 and 10; the rules below are written to the decision. Code PRs in the order (1), (3), (2), (4).

### As implemented (VC-X-100, PR (1))

Code PR (1), #487: the contract test of the PDF route (rule 6, first bullet), before any code uses it. No DE code, route or migration.

1. **The cases** (`services/de-backend/src/integrations/mre/mre-documents.contract.test.ts`, a file of its own next to `mre.contract.test.ts` and run in the same CI step, against the pinned MRE images with their overlays in CI's `compose-smoke`), with two synthetic Tenants „Erika Müller-Lüdenscheidt“ and „Otto Nebenmieter“ in one Realm and a term of February 2025:
   1. each of the four types → `200`, `application/pdf`, a body that starts with `%PDF-`, `Content-Disposition: attachment; filename="Erika M_ller-L_denscheidt-2025020100.pdf"`: the name in the overlay's character set, umlauts as `_` (the set the Cockpit's own file name uses, rule 3); and the text of the PDF, extracted with `unpdf` (a dev dependency of the DE backend, used only by this test), holds the name and the month („Februar 2025“ or „February 2025“, by the Realm's locale) and not the other Tenant's name;
   2. the same Tenant under the other Realm → `404` for each type;
   3. an unknown type, a malformed id, a term with a hyphen or of 11 digits, an unknown Tenant → `404`;
   4. without a token → `401`, no PDF.
2. **Recorded:** the pinned behaviour in `mre-integration.md` §21.1, and the result as the second addendum to ADR-046's amendment (`architecture-decisions.md`, rule 1 (1)).

**What it adds:**
- **Reading, in the Cockpit:**
  - the notices MRE has sent for a term (rent call, reminder, last reminder, invoice), each with its date, in the rents month view (§37.9) and in the rent history of a Tenant (§37.10);
  - the four PDFs of a Tenant's term (rent call, reminder, last reminder, invoice), shown and downloaded.
- **Contract tests first:** `GET /api/v2/documents/:document/:id/:term` against the pinned images **with the `pdfgenerator` overlay of #458** (VC-X-93), before any code uses the route. `POST /api/v2/emails` gets its own contract test before the sending path uses it, in the code PR that makes the emailer's switch work (rule 1).
- **Sending, as a write path of its own** (the pattern of §37.11): a DE command that sends one notice for one Tenant and term through MRE, with `Idempotency-Key`, a preview before sending and `ConfirmStep`. It is refused unless the DE backend's own switch (`DE_ALLOW_SENDING_EMAILS`, question 7) is on, and a mail leaves only when the emailer's `ALLOW_SENDING_EMAILS` is on as well. Both are off in operation, and only the owner turns them on. A claim before the MRE call keeps a retry or a double click from sending twice (rule 4).
- **A fix of the stack (found while writing this spec):** MRE's emailer at `479d0ad` ignores `ALLOW_SENDING_EMAILS: 'false'` when `NODE_ENV` is `production`, and the stack sets both (below, "As the code stands" point 3). So sending is today **not** off in the stack, contrary to `betrieb.md` §9.4. This spec proposes an `emailer` overlay that makes the switch work (question 2).

**What it amends:**
- **ADR-046's amendment (VC-X-88):** `POST /emails` and the `/documents/*` downloads leave the list "Calls without a contract test" with their code PRs.
- **§37.9 and §37.10:** the month view and the rent history gain the sent notices (rule 2).
- **`mre-integration.md` §21:** gains the pinned behaviour of the two routes.
- **`betrieb.md` §9.4:** the emailer bullet is corrected in this pull request (it says the sending is off, which is not so); the overlay and the switch come with code PR (2).

**Unchanged guarantees:**
- **No write from the browser to MRE** (§37.11 rule 1, ADR-046 addendum). Sending is a write: it changes MRE's `Email` collection and reaches the Tenant. It runs only as a DE command.
- **Names and contact data of Tenants stay out of the DE backend** (§37.10). MRE's answers to `POST /emails` and the e-mail status carry Tenants' names and e-mail addresses (`name`, `email`, `sentTo`, `status.to`). DE drops them unread. The PDFs carry names and addresses; they never pass through the DE backend (rule 3).
- **Money.** The amounts in MRE's PDFs are MRE's figures. They never become DE Money values and are never shown next to a DE figure (§37.10 decision 8).
- **Realm isolation.** As §37.7 and §37.10: every MRE call carries the caller's token and Realm.
- **No migration.** The idempotency store and the AuditRecord table take the new scope and entity type as they are (§37.11 "As the code stands" point 5).
- **ui-guide.** `docs/development/ui-guide.md` is not touched by this spec pull request (question 9).
- **Test data.** Only synthetic Tenants, addresses and amounts in tests, fixtures, screenshots and rendered PDFs (the owner's requirement below; rule 7).

### The owner's decision (verbatim)

Entscheidung des Projektinhabers, 2026-12-14, in the chat on the ten open questions of this section:

> **Die zehn Fragen zu #484: alle wie vorgeschlagen, mit einer Abweichung bei 5 und zwei Zusätzen.**
>
> - **5, Dateiname:** `<typ>-<JJJJ-MM>-<name>.pdf`, also mit dem Mieternamen, bereinigt auf denselben Zeichenvorrat wie im Overlay aus #458 (Buchstaben, Ziffern, `.`, `_`, `-`, Leerzeichen; Umlaute werden zu `_`). Grund: Fünf Mahnungen eines Monats hießen sonst alle gleich, und der Browser nummeriert sie durch. Die Datei landet auf der eigenen Platte des Vermieters; das verletzt die Regel „Namen nur im Seitenspeicher“ nicht, die sich auf URL, Storage, Logs und das DE-Backend bezieht. Keine ID im Dateinamen.
> - **Zusatz zu 7 und 8:** Der Sende-Dialog ist ein `ConfirmStep` mit sichtbarer Vorschau des PDFs, das gesendet wird, dazu Typ, Monat, Mietername und das Datum der letzten Sendung. Ohne geöffnete Vorschau kein Senden. Beide Schalter schaltet nur Daniel ein; bis dahin zeigt das Cockpit „Senden ist in dieser Installation ausgeschaltet“ statt des Knopfs.
> - **Zusatz zu 10:** Alle vier Vorlagen, aber im Audit-Eintrag des DE-Befehls stehen Typ, Monat und MRE-Mieter-ID, kein Name und keine Adresse.
>
> Die Reihenfolge aus 1 gilt: (1) Vertragstest PDF-Route, (3) Lesen, (2) Emailer-Overlay mit Gate-Fall, (4) Senden zuletzt. #484 kann gemergt werden; Status „specified, decided“, Datum 14.12.

What it changes in the rules below: rule 3 (the file name), rule 5 (the dialog and the text with the switch off), the tests, and the order of the code PRs ((3) before (2), as question 1 allowed). Rule 4's AuditRecord already holds type, term and MRE Tenant id only.

### The decided basis (verbatim)

The start of step 4 (Entscheidung des Projektinhabers, 2026-12-13), given in the chat on the question „Go für Schritt 4 (E-Mails und PDFs)?“ with the proposal „Heute Nacht schreibe ich nur die Spezifikation als Spec-PR, ohne Code“: „1 ja“. With three requirements for the spec, quoted as given:

> Zu 1 drei Vorgaben für die Spezifikation, damit die Fragen morgen kurz ausfallen:
>
> - Schritt 4 bleibt lesend, soweit es geht: PDFs anzeigen und herunterladen, gesendete Mahnungen mit Datum zeigen. Das **Versenden** von E-Mails ist ein eigener Schreibpfad nach dem Muster von §37.11 (DE-Backend, `Idempotency-Key`, Vorschau vor dem Senden, `ConfirmStep`), und er bleibt hinter `ALLOW_SENDING_EMAILS`, das im Betrieb aus ist und nur Daniel einschaltet.
> - Die `/documents/*`-Routen bekommen zuerst Vertragstests, auch gegen das Overlay aus #458, weil der Download genau diese Route nutzt.
> - Keine echten Mieterdaten in Tests, Fixtures oder Screenshots, auch nicht in gerenderten PDFs.

The order of ADR-046's amendment, confirmed on 2026-12-11 („Vorgeschlagene Reihenfolge ist gut“), point 4: „rent calls, reminders and PDFs“. The write-path rule of the addendum (2026-12-13) holds for this step (§37.11 rule 1: „This holds for every later step of way C (step 4: e-mails; …)“).

### As the code stands (main `5f8b385`)

1. **The gateway** (MIT base `479d0ad`, `services/gateway/src/index.ts`):
   - `/api/v2/documents` and `/api/v2/templates` go to the `pdfgenerator` (`/pdfgenerator/documents/…`); the rest of `/api/v2` goes to the `api`.
   - The gateway has **no route to the emailer**. A landlord's sending goes through the `api`: `POST /api/v2/emails` (`services/api/src/routes.js`), which calls the emailer inside the network.
2. **The `pdfgenerator`** (`services/pdfgenerator/src/routes/documents.js`; every route needs an access token and the Realm header):
   - **`GET /documents/:document/:id/:term`** renders a PDF for one Tenant and term from a template (`invoice`, `rentcall`, `rentcall_reminder`, `rentcall_last_reminder`) and answers it as a download (`Content-Disposition: attachment`, the file name from the Tenant's name and the term). Any error answers `404`. This is the route of the four PDFs. It renders on each call; nothing is stored.
   - `GET /documents` and `GET /documents/:id` read the Realm's uploaded or text documents. `POST /documents/upload`, `POST /documents`, `PATCH /documents` and `DELETE /documents/:ids` write them. These are not part of this step (question 6).
   - **The overlay** (`deploy/mre-pdfgenerator`, `vcx93-pdf-route.patch` on top of the patches of #396 and #398; `betrieb.md` §11.7, §11.8): the PDF route accepts only the four document types, a Tenant id of 24 hex digits and a term of 4 to 10 digits, and answers `404` for anything else before a template, data or file name is built; it reads the Tenant by id **and** Realm; the file name is reduced to a plain base name (umlauts become `_`); the rendered files must stay inside their directories. The compose gate covers the overlay (part M, `.github/scripts/compose-mre-security-gate.sh`). **No contract test of DE pins the route's answer** (status, content type, the PDF itself) for a valid request.
3. **The emailer** (`services/emailer/src/`):
   - `POST /emailer` with `{templateName, recordId, params: {term}}` builds the e-mail for one Tenant (`recordId`) and term, with the PDF from the `pdfgenerator` as attachment, and sends it through the Realm's own mail account from MRE's settings (`thirdParties`: Gmail, SMTP or Mailgun). Templates: the four above, plus `otp` and `reset_password` of the authenticator.
   - **The switch:** `ALLOW_SENDING_EMAILS` is `NODE_ENV === 'production' || ALLOW_SENDING_EMAILS === 'true'` (`index.js`). The stack sets `NODE_ENV: production` **and** `ALLOW_SENDING_EMAILS: 'false'` for the emailer (`docker-compose.yml`), so the switch is **on**. Whether an e-mail actually leaves then depends only on whether the Realm has a mail account in MRE's settings. `betrieb.md` §9.4 and the comment in `docker-compose.proxy.yml` say the sending is off; this is not so. Setting `NODE_ENV` to anything else is no fix: the shared error handler then returns stack traces in error answers (`services/common/src/utils/middlewares.ts`).
   - **When the switch is off**, the emailer still builds the content and fetches the PDF, but sends nothing, writes no record, and answers `200` with a status `{id: '<devid>', to, message}`. There is no preview or dry run besides this.
   - **What is recorded:** only a sent e-mail writes a row in MRE's `Email` collection (`services/common/src/collections/email.ts`: `templateName`, `recordId`, `params.term`, `sentTo`, `sentDate`, `emailId`, `status: 'queued'`). Nothing records whether the mail was delivered.
4. **`POST /api/v2/emails`** (`services/api/src/managers/emailmanager.js`):
   - The body is `{document, tenantIds, terms?, year, month}`. It reads the Realm's Tenants among `tenantIds` and calls the emailer once per Tenant.
   - The term of the n-th Tenant is `terms[n]`, where n counts the Tenants **as found**, not as sent. With several Tenants and several terms, a term can go to the wrong Tenant. DE sends one Tenant and one term per call (rule 4).
   - The answer is one entry per Tenant with the Tenant's name, the e-mail and the status. **Any failed Tenant makes the whole answer `500`**, the successful ones included.
   - Any member of the Realm may call it. It has no idempotency: a repeated call sends again.
5. **The sent notices in MRE's reads:** `GET /rents/:year/:month` and the read of one term, `GET /rents/tenant/:id/:term`, add `emailStatus` to each rent; the history of a Tenant, `GET /rents/tenant/:id`, does **not** (`rentsOfOccupant` reads no e-mail status). It is built from the `Email` rows of the term (`services/api/src/managers/rentmanager.js`, `frontdata.js`): `status` (a flag per template), `last` and `count` per template, with `sentTo` and `sentDate` of each sending. The emailer's status query has no Realm filter, but the `api` attaches the rows only to the Realm's own Tenants by their ids. MRE's landlord app shows the flags and the dates on its rents page.
6. **DE today:**
   - The DE backend calls neither the `pdfgenerator` nor the emailer nor `POST /emails` (`services/de-backend/src`); `mre.contract.test.ts` pins none of them.
   - `HttpMreClient.listRentTerms` reads `GET /rents/:year/:month` (§37.9) and `listTenantRents` reads `GET /rents/tenant/:id` (§37.10). Both keep the Tenant, the term, the amount due and MRE's state, and drop `emailStatus` unread.
   - §37.10 question 6 put the sent notices into this step: „They belong to step 4 with the PDFs and e-mails, whose `/documents/*` downloads have no contract test yet.“
   - The cockpit downloads one file today, the cash book CSV of the DE backend (#441).

### The rule (proposed; questions below)

1. **Order of the code pull requests** (question 1):
   - **(1) Contract test of the PDF route**, no other code: `GET /api/v2/documents/:document/:id/:term` against the pinned images with their overlays (rule 6). The result is recorded as a second addendum to ADR-046's amendment.
   - **(2) The stack and the contract test of `POST /emails`:** the `emailer` overlay that makes `ALLOW_SENDING_EMAILS` the only switch (question 2), its gate case, `betrieb.md`, and the contract cases of `POST /api/v2/emails` (rule 6). They belong together: at the pinned stack the emailer's switch is on (point 3 of "As the code stands"), so the case "switch off" can run only once the overlay is there. Its result goes into the same addendum.
   - **(3) Reading:** the sent notices and the PDFs in the cockpit (rules 2 and 3).
   - **(4) Sending:** the DE command and the cockpit's dialog (rules 4 and 5), only after (2) is merged.
2. **The sent notices, read-only** (question 3):
   - The DE backend's `listRentTerms` (month) and its read of one term keep, per rent, **only** the template name and `sentDate` of each sending of the four templates. `sentTo` and everything else of `emailStatus` are dropped unread.
   - The month view (§37.9) shows per row „Zahlungsaufforderung“, „Mahnung“, „Letzte Mahnung“ or „Rechnung“ with the date of the last sending (`DD.MM.YYYY`), and the count when it is more than one.
   - The rent history (§37.10) shows the same only for a term the user opens: MRE's history read carries no `emailStatus` (point 5 of "As the code stands"), so the DE backend reads that one term (`GET /rents/tenant/:id/:term`, already contract-tested) rather than one call per term of the history.
   - Wording: „gesendet am“ means MRE recorded the sending. It does not say that the mail was delivered or read (point 3 of "As the code stands").
3. **The PDFs, read-only, in the browser** (question 4):
   - The browser fetches `GET /api/v2/documents/<type>/<tenantId>/<term>` from MRE with the session's token and Realm, as it reads `/api/v2/tenants` (§37.10). The PDF never passes through the DE backend, because it carries the Tenant's name and address.
   - „Anzeigen“ opens the PDF in a new tab from a `blob:` URL; „Herunterladen“ saves it under a file name the cockpit builds: `<typ>-<YYYY-MM>-<name>.pdf` (for example `mahnung-2027-02-Erika Muster.pdf` for a synthetic Tenant), with the Tenant's name as the browser has it from MRE, reduced to the character set of the overlay of #458 (letters, digits, `.`, `_`, `-`, space; umlauts and every other character become `_`), and no id. The file lands on the landlord's own disk; the name is never in a URL, in storage, in a log or in the DE backend (the owner's decision, question 5).
   - Offered for the four types in the rent history of a Tenant and in the row of the month view. A `404` shows „Dieses Dokument kann MRE gerade nicht erzeugen.“; nothing is retried.
   - The `blob:` URL is revoked after use; nothing is stored in the browser.
4. **Sending, a write path of its own** (the owner's requirement; question 7):
   - **Route:** `POST /api/v1/mre-rent-notices/send` with `{ mreTenantId, term, document }`, `document` one of `rentcall`, `rentcall_reminder`, `rentcall_last_reminder`, `invoice`. Strict body (§58W): any other field is named and refused.
   - **`Idempotency-Key` required** (§15, scope `mre-rent-notice.send`, fingerprint of the normalized body). A replay answers the recorded result with `Idempotent-Replayed: true` and sends nothing. Another body with the same key is `409`.
   - **The switch first:** with the DE backend's `DE_ALLOW_SENDING_EMAILS` not `true`, the command answers `409 SENDING_DISABLED` before any claim or MRE call, and records nothing but the refusal in the log (no Tenant data).
   - **Read before write:** the command reads the Tenant's term (`GET /rents/tenant/:id/:term`); an unknown term or Tenant of another Realm is `404`. It then calls `POST /api/v2/emails` with **one** Tenant and **one** term: `{ document, tenantIds: [mreTenantId], terms: [term], year, month }`.
   - **A claim before the MRE call, because an e-mail is not idempotent.** §37.11 records after MRE answers, which is harmless there: a repeated PATCH sets the same values (its edge case 8). A repeated `POST /emails` sends a second mail to the Tenant. So the command claims first, in its own short transaction, before it reads or sends:
     - the claim transaction first takes `pg_advisory_xact_lock` on a hash of (Realm, scope `mre-rent-notice.send`, fingerprint). The table has no unique index on the fingerprint, so without the lock two requests with different keys could both find no live claim and both insert; the lock makes the check and the insert one step for every request with the same fingerprint, and it ends with the short transaction, never held during an MRE call;
     - under the lock it inserts the idempotency row of its key (Realm, scope, key, fingerprint) with `result` `NULL`: this row **is** the claim, `IN_PROGRESS`, and its `created_at` starts the lease (as `PENDING` in §37.4). The table has these columns already (`idempotency_key`, migration 0004): `result` may be `NULL`, and the lock needs no index, so no migration is needed;
     - **the lease covers every MRE call before the result is written:** the read, `POST /emails` and the verify read, each bounded by the MRE timeout, so the lease is 4 × the MRE timeout (the three calls plus one timeout as margin for the database steps). A retry can therefore only find an expired claim when the first request is no longer inside any of its MRE calls;
     - the same key with a live claim (a double click, a retry after a timeout while the first is still running) → `409 SEND_IN_PROGRESS`, nothing sent;
     - another key with the **same fingerprint** (the same Tenant, term and document) and a live claim in the Realm → `409 SEND_IN_PROGRESS` as well, so two dialogs cannot send the same notice at the same moment;
     - the same key whose claim has **expired** without a result (the process died between `POST /emails` and the record, or the record failed): the command does **not** send again. It writes the result `outcome: "UNKNOWN"` and answers it: „Ob die E-Mail gesendet wurde, ist unklar. Bitte in MRE prüfen.“ A later replay answers the same;
     - after MRE's answer (and the verify read, below) the command writes the result into the claimed row (one transaction, only while the row still has `result` `NULL`), then answers;
     - **a late first request:** if that conditional write changes no row (the lease ran out after all, and a retry has already written `UNKNOWN`), the first request still answers its **real** result, and its AuditRecord records that real `outcome` with `lateResult: true`. The stored row stays `UNKNOWN`, so later replays answer `UNKNOWN`; the cockpit's text for it sends the user to MRE, where the sending is visible;
     - **retention:** the idempotency rows are deleted after 7 days (migration 0074), a claim without a result as well. A replay with the same key after that would claim afresh and could send again. This is accepted: the key belongs to one open dialog (rule 5), the cockpit never reuses it after the dialog closes, and no client retries a send for days.
   - **No database transaction during the MRE call** (§37.4).
   - **The answer:** `{ mreTenantId, term, document, sentAt, outcome: "SENT" | "NOT_SENT" | "NOT_RECORDED" | "UNKNOWN" }`. DE reads from MRE's answer only whether the entry has an `error` and whether the status is MRE's `<devid>` (sending off in MRE: `NOT_SENT`). Names, addresses and MRE's message are dropped unread. A failure from MRE (a `500`, or an entry with `error`) is verified like a sending (below): only when the term shows no new sending of `document` is the answer `502 MRE_SEND_FAILED` with no Tenant data; a new sending, or a verify read that fails, is `outcome: "UNKNOWN"`. MRE's emailer sends to every contact address with `Promise.all` and records each mail at once, so with two contacts one mail can have left and been recorded while the other address is refused and the whole answer is `500`; answering „nicht gesendet“ then would let a new dialog send the first contact the mail twice (review on #493). The claim's row gets the result, so a replay with the same key does not send again.
   - **Verify after**, whenever MRE may have sent: after a real sending, after no answer and after MRE's failure (not after `<devid>`), the command reads the term again and checks that a new sending of `document` is recorded. For a real sending without it the answer is `outcome: "NOT_RECORDED"`. MRE's emailer saves the mail's row without waiting for the save, so a real sending can in theory still be missing on the verify read; the answer is then `NOT_RECORDED`, whose text sends the user to MRE. After `NOT_SENT` there is nothing to verify (MRE writes no row when its switch is off), so the answer stays `NOT_SENT`.
   - **AuditRecord:** entity type `MreRentNotice`, action `SEND`, with `mreTenantId`, `term`, `document`, `outcome` and, for a late first request, `lateResult: true`; no name, no address, no e-mail.
   - **A resend is a new key.** The cockpit offers a resend only with the date of the last sending in the confirmation text.
5. **The dialog in the cockpit** (the owner's requirement):
   - „Senden …“ in the rent history and in the month view's row, only for a term MRE knows, only when the DE backend reports the switch on (question 7). While it is off, the place of the button shows „Senden ist in dieser Installation ausgeschaltet“. Only the owner turns either switch on.
   - **Preview before sending, required:** the dialog is a `ConfirmStep` that shows the PDF that will be sent, visibly (rule 3's „Anzeigen“, embedded in the dialog); „Jetzt senden“ stays disabled until that preview has been opened. With it the dialog shows the document type, the month, the Tenant's name (in the browser only), the recipient as MRE has it (the Tenant's e-mail address, read in the browser from `/api/v2/tenants`, §37.10's detail), and the date of the last sending of this type.
   - **`ConfirmStep`:** „Jetzt senden“ is a second step after the preview, with the sentence „Die E-Mail geht sofort an <address>. Sie lässt sich nicht zurückholen.“. A new `Idempotency-Key` per open dialog; the button is disabled while the request runs, and the backend's claim (rule 4) makes a double click or a retry send once even without the browser's lock.
   - After sending: „Gesendet am <date>“, or for `NOT_SENT` „Nicht gesendet: der Versand ist in MRE ausgeschaltet.“, or for `NOT_RECORDED` „MRE hat den Versand nicht verbucht. Bitte in MRE prüfen.“, or for `UNKNOWN` „Ob die E-Mail gesendet wurde, ist unklar. Bitte in MRE prüfen.“, or for `409 SEND_IN_PROGRESS` „Diese E-Mail wird gerade gesendet.“. The month view and the history are re-read.
6. **The contract tests** (the owner's requirement; the PDF route in code PR (1), `POST /emails` in code PR (2)), in `mre.contract.test.ts`, against the pinned images **with the overlays of #396, #398 and #458**, with synthetic data only:
   - `GET /documents/:document/:id/:term` for each of the four types and a synthetic Tenant and term of the Realm: `200`, `application/pdf`, a body that starts with `%PDF-`, `Content-Disposition: attachment` with a plain base name; the same for a Tenant of another Realm: `404`; an unknown type, a malformed id or term: `404` (the overlay's input check, at the contract level only); without a token: `401`.
   - The PDF's text is not compared byte for byte (it carries a creation date); a test extracts the text and checks that the synthetic Tenant's name and the term appear, and that no value from outside the fixture appears.
   - `POST /emails` with the emailer's switch **off**: one Tenant, one term: `200`, one entry with MRE's `<devid>` status, and **no** new row in `Email` (the following `GET /rents/:year/:month` has no new sending); two Tenants and two terms (the index mismatch of point 4) pinned as it is; a Tenant of another Realm: an empty answer; any failure: `500` for the whole answer.
   - With the switch **on**, the test needs a mail account. The contract test runs it against a local SMTP catcher in the compose network (question 2), never against a real mail server.
7. **Test data** (the owner's requirement): every Tenant, address, e-mail address and amount in tests, fixtures, screenshots and **rendered PDFs** is synthetic (`example.com`/`example.org` addresses, invented names marked as such). Rendered PDFs are never committed; a test that renders one checks it in memory and discards it. The existing rule (`CONTRIBUTING.md`) applies to e-mails caught by the SMTP catcher as well.

### Edge cases (proposed)

1. **A term MRE does not know:** the PDF route answers `404`; the cockpit shows rule 3's text. The send command answers `404` before any MRE call.
2. **No mail account in the Realm's settings:** MRE's emailer answers `422`, the `api` turns it into `500`; DE reads the term again and, with no new sending, answers `502 MRE_SEND_FAILED`. A `500` after which the term does show a new sending (one of several contacts sent, another refused) answers `UNKNOWN` instead (rule 4). The dialog says „MRE konnte die E-Mail nicht senden. Ist in MRE ein E-Mail-Konto eingerichtet?“.
3. **The Tenant has no e-mail address:** same as 2 (MRE's `422` „missing recipient email“); the preview already shows „Keine E-Mail-Adresse in MRE“ and disables „Jetzt senden“.
4. **The switch is turned off between preview and send:** `409 SENDING_DISABLED`; nothing sent.
5. **A sending that MRE records but the mail server rejects later:** MRE records `queued` only; the Cockpit cannot see the delivery. „gesendet am“ stays the wording (rule 2).
6. **Two people send the same notice at once:** the second gets `409 SEND_IN_PROGRESS` while the first's claim is live (rule 4). Once the first has finished, a second sending is a resend (question 8): its confirmation names the first one's date after a re-read.
7. **A double click or a retry after a timeout while the first request runs:** the same key with a live claim → `409 SEND_IN_PROGRESS`; one mail.
8. **The process dies after `POST /emails` and before the record:** the claim stays without a result. A retry with the same key after the lease → `UNKNOWN`, nothing sent again; the user checks in MRE. A retry before the lease ends → `409 SEND_IN_PROGRESS`.

### Effect on existing clients and tests

- `listRentTerms` and the read of one term gain the parsed notices; their tests gain the cases that `sentTo` is never kept. `listTenantRents` is unchanged.
- The fake MRE (`fake-mre.test-support.ts`) gains `emailStatus` in its rent answers, `POST /api/v2/emails` and the PDF route, with synthetic data.
- The cockpit's backend pin moves with the code PR that adds the DE route (as §37.11).
- The route inventory gains `POST /api/v1/mre-rent-notices/send` (and the switch's read, question 7).
- `docker-compose.yml` gains the emailer overlay (code PR (2)); the compose gate gains its case.

### Tests the implementation needs

1. The contract tests of rule 6.
2. The parse: notices kept by template and date, `sentTo` dropped, unknown templates ignored (`otp`, `reset_password` never appear in a rent, but the parse does not rely on it).
3. The send command: switch off → `409` with no claim and no MRE call; idempotent replay with no second MRE call; two concurrent requests with the same key → one MRE call, the other `409 SEND_IN_PROGRESS`; the same body under two keys **truly in parallel against PostgreSQL** (two connections, started together, `DE_TEST_DATABASE_URL`) → one MRE call and one `409`, repeated enough times to catch the race without the advisory lock; a first request whose MRE call outlasts the lease (fake MRE with a delay, lease shortened in the test) while a retry writes `UNKNOWN` → the first answers its real result, its AuditRecord has `lateResult: true`, the row stays `UNKNOWN` and a replay answers `UNKNOWN`; an expired claim without result → `UNKNOWN` and no MRE call; a failed record after MRE's answer → the retry answers `UNKNOWN` after the lease, never a second MRE call; another Realm → `404`; MRE's `500` → `502` with no Tenant data in the answer or the log, and a replay sends nothing; `<devid>` → `NOT_SENT` with no verify read; the verify-after read; the AuditRecord's fields.
4. The cockpit: the preview, the two-step confirm, one send per dialog on a double click, the three outcomes' texts, the PDF fetched with token and Realm and its `blob:` URL revoked, the download's file name `<typ>-<YYYY-MM>-<name>.pdf` with the overlay's character set (umlauts and other characters as `_`, no id); „Jetzt senden“ disabled until the preview is opened; the text „Senden ist in dieser Installation ausgeschaltet“ while the switch is off.
5. The emailer overlay: switch `'false'` with `NODE_ENV: production` sends nothing (the gate case), switch `'true'` sends to the SMTP catcher.
6. The browser e2e (CI's `browser-e2e`): open a PDF of a synthetic Tenant; the send dialog with the switch off shows „Senden ist in dieser Installation ausgeschaltet“ and no button.
7. **Mutations** (each applied alone): sending without the switch check; the claim written after the MRE call instead of before; the advisory lock removed (the parallel two-keys test must fail); the lease shorter than the MRE calls before the write; an expired claim sending again; keeping `sentTo`; the PDF through the DE backend; an id in the file name, or a character outside the overlay's set; `ConfirmStep` skipped; sending without the opened preview; two Tenants in one `POST /emails`.

### Questions (decided 2026-12-14: all as proposed, except 5; additions to 7, 8 and 10; above, "The owner's decision")

1. **Order of the code PRs.**
   - *Proposal:* four PRs as rule 1: (1) the contract test of the PDF route, (2) the emailer overlay, its gate case and the contract test of `POST /emails` (the case "switch off" needs the working switch), (3) reading, (4) sending. (3) can come before (2); (4) only after (2).
   - *Alternative:* the contract test of `POST /emails` in (1) with the emailer's switch turned off in the test compose by `NODE_ENV`; rejected in the proposal, because `NODE_ENV` other than `production` makes MRE answer stack traces (point 3 of "As the code stands") and the test would then not run the stack as operated.
2. **Making the emailer's switch work.**
   - *Proposal:* an `emailer` overlay (`deploy/mre-emailer`, as the other three overlays: a patch against the MIT base, a checksum, the pinned digest) that reads only `ALLOW_SENDING_EMAILS === 'true'`. `NODE_ENV` stays `production`. A gate case in the compose gate checks that with `'false'` nothing is sent and nothing is recorded. For the contract test with the switch on, a local SMTP catcher runs in the test compose only, never in operation.
   - *Alternatives:* (a) no overlay; instead remove every mail account from the Realms' settings and rely on that; (b) take the `emailer` out of the stack until sending is wanted (the authenticator's `otp` and `reset_password` also use it; neither is used by the Cockpit today).
   - Until this is decided and merged: `betrieb.md` §9.4 says plainly that the switch does not work and that no mail account may be entered in MRE's settings.
3. **What the Cockpit shows of sent notices.**
   - *Proposal:* type and date of the last sending, plus the count when more than one; in the month view, and in the rent history for the term opened; no recipient address.
   - *Alternative:* also the recipient address, read in the browser (it is a contact datum, which §37.10 keeps to the detail).
4. **Where the PDF is fetched.**
   - *Proposal:* in the browser, directly from MRE (rule 3); the DE backend never carries a PDF.
   - *Alternative:* through the DE backend as a proxy (one place for logging and the Realm check, but the PDF's personal data would pass DE).
5. **The download's file name.**
   - *Proposal:* `<typ>-<YYYY-MM>.pdf` in German (`zahlungsaufforderung`, `mahnung`, `letzte-mahnung`, `rechnung`), without the Tenant's name.
   - *Alternative:* MRE's name (`<Tenant name>-<term>.pdf`, umlauts as `_` by the overlay).
   - **Decided (2026-12-14), differently:** `<typ>-<YYYY-MM>-<name>.pdf`, the name reduced to the overlay's character set, no id (rule 3).
6. **MRE's uploaded and text documents** (`GET /documents`, `GET /documents/:id`, and the writes).
   - *Proposal:* not in this step. The ui-guide lists document uploads as a gap; they would need their own contract tests and a decision on stored files.
   - *Alternative:* a read-only list in the Tenant's detail now.
7. **The DE backend's switch.**
   - *Proposal:* an environment variable `DE_ALLOW_SENDING_EMAILS` of the DE backend (its own name, so it is not mistaken for the emailer's `ALLOW_SENDING_EMAILS` in `betrieb.md` and `.env`), default off, independent of the emailer's (both must be on for a mail to leave); a read route `GET /api/v1/mre-rent-notices/sending` answers `{ enabled }` so the cockpit hides „Senden …“ while it is off. `betrieb.md` states that only the owner turns either on.
   - *Alternative:* one switch only, the emailer's; the cockpit learns it from MRE's `<devid>` status after a first try.
8. **Repeated sending.**
   - *Proposal:* allowed, with the last sending's date in the confirmation text (rule 4); no lock beyond the live claim of rule 4 (which only stops the same notice while it is being sent).
   - *Alternative:* refuse a second sending of the same type and term within 24 hours unless the user ticks „Erneut senden“.
9. **ui-guide.**
   - *Proposal:* a go for two passages in code PR (3) and (4): §3.1's rents and tenants rows gain „Dokumente (PDF) anzeigen“, and a new short section for the send dialog (preview, `ConfirmStep`, the texts of rule 5).
   - *Alternative:* no ui-guide change in this step.
10. **Which notices are offered for sending.**
    - *Proposal:* all four MRE templates, as MRE's landlord app offers them.
    - *Alternative:* only the reminders („Mahnung“, „Letzte Mahnung“) first; rent call and invoice later.

### As implemented (VC-X-100, PR (3))

Code PR (3): reading the sent notices and the PDFs (rules 2 and 3). No new route, no migration, no MRE write; the route inventory is unchanged (181 routes), and two DTOs the cockpit reads gain a field, so `BACKEND_PIN` moves to the backend commit of this pull request (84044ce). `USED_ROUTES` is unchanged.

1. **The DE backend** (`http-mre-client.ts`, `noticesOf`; since PR (4) in `mre-notice-body.ts`):
   - `listRentTerms` (`GET /rents/:year/:month`) and `readRentTerm` (`GET /rents/tenant/:id/:term`) read, of each rent's `emailStatus`, only the lists of the four templates, and of each entry only `sentDate`. `sentTo`, MRE's own `status`, `last` and `count`, and any other template (`otp`, `reset_password`) are never read, so the recipient cannot reach a DTO, a log or an error message.
   - An entry whose `sentDate` is not a time is skipped; a rent without `emailStatus` has no notice. The notices never make a rent or the month unreadable: they are shown, never computed with. (The spec left this open; this is the implementation's choice.)
   - The answers: `GET /rent-reconciliations/months/{month}` gains `items[].notices`, `[{ document, sentAt }]` newest first, `sentAt` an ISO instant; `null` unless MRE answered and listed the term. `GET /rent-reconciliations/terms/{mreTenantId}/{mreRentTerm}` gains `mre.notices`. The history (`…/tenants/{mreTenantId}/history`) has none: MRE's history read carries no `emailStatus`.
2. **The cockpit:**
   - **Month view:** each row MRE listed shows „Gesendet laut MRE: Zahlungsaufforderung am 01.03.2026 · Mahnung am 12.03.2026 (2-mal)“, or „nichts“. The day is the one in Europe/Berlin. A DE-only term shows neither notices nor PDFs.
   - **The term page** (also reached by „Termin öffnen“ from the rent history): the same line under „MRE-Zahlungsstand“, with the sentence on what „gesendet“ means, and a section „Dokumente aus MRE“.
   - **Rent history:** each term MRE lists offers „Dokumente (PDF)“.
   - **The PDFs** (`api/rent-documents.ts`, `ui/rent/RentDocuments.tsx`):
     - „Dokumente (PDF)“ is folded (`<details>`), so a row stays short at 390 px, and lists the four types, each with „Anzeigen“ and „Herunterladen“;
     - the browser fetches `GET /api/v2/documents/<type>/<tenantId>/<term>` from MRE with the session's token and `organizationid`, and checks the type, the id and the term before any request;
     - „Anzeigen“ opens the tab inside the click (`window.open`, `opener` set to `null`) and then shows the PDF from a `blob:` URL;
     - „Herunterladen“ saves it as `<typ>-<YYYY-MM>-<name>.pdf`, the name reduced to the overlay's character set and left out when unknown;
     - every `blob:` URL is revoked after `OBJECT_URL_LIFETIME_MS` (60 s);
     - MRE's `404` shows „Dieses Dokument kann MRE gerade nicht erzeugen.“, and nothing is retried. An answer that is not a PDF is never shown;
     - the name for the file name comes from MRE's list in the browser (the month view's names, or the Tenant of the detail).
3. **ui-guide.md §3.1** (the owner's go, question 9): the rows „Mieten“ and „Mieter“ name the documents.
4. **Tests:**
   - the parse (`http-mre-client.test.ts`): `emailStatus` as MRE's `toRentData` answers it, with `status`, `last`, `count`, `otp` and an entry without a time; only template and time kept, newest first; no `sentTo` in the result;
   - the DTOs (`rent-month-terms.test.ts`, `rent-reconciliations.test.ts`), and the month read against PostgreSQL (`rent-month-terms.e2e.test.ts`) with a recipient that never appears in the answer;
   - the cockpit (`rent-documents.test.ts`, `rent-documents.test.tsx`, `tenants-area.test.tsx`):
     - the file name for the four types, with umlauts, other characters, no id and no name;
     - the request (path, token, Realm, never `/api/v1/`), `404` without a retry, a non-PDF refused and malformed input never requested;
     - the notices with the Berlin day and the count;
     - „Anzeigen“ with `opener` cleared and the `blob:` URL revoked;
     - „Herunterladen“ with its file name;
     - no name in any request, URL or storage;
   - the browser run (`durchstich.spec.ts`): a seeded Tenant's invoice from the history, shown in a new tab from a `blob:` URL and saved as `rechnung-2026-10-E2E Mieterin.pdf`, no side scroll at the page's width, and no request to the DE backend for it.
5. **Mutations** (each applied alone, each turned a test red):
   - keeping `sentTo`;
   - the PDF fetched through `/api/v1/`;
   - a character outside the overlay's set (`À`–`ÿ` allowed);
   - the term key in the file name;
   - the `blob:` URL never revoked;
   - `opener` not cleared;
   - the count dropped.
6. **Not in this pull request:** no contract test pins a sent notice in MRE's month read yet. A sending can only be made once the emailer's switch works, so it comes with code PR (2) (rule 6, `POST /emails` with the switch off and on).

### As implemented (VC-X-100, PR (2))

Code PR (2): the stack and the contract test of `POST /emails` (rule 1 (2), rule 6, question 2). No DE route, no migration, no cockpit change; the route inventory and `BACKEND_PIN` are unchanged.

1. **The `emailer` overlay** (`deploy/mre-emailer`, `betrieb.md` §11.10): one file of the pinned image is replaced, `services/emailer/src/index.js`, so that `ALLOW_SENDING_EMAILS` is the only switch: a mail leaves only when it is exactly `'true'`. Before, the image's own `NODE_ENV production` turned sending on whatever the switch said ("As the code stands" point 3). Built like the other three overlays (`FROM` the pinned digest, the checksum of the original verified in the build, one `COPY`), checked by `mre-overlay-check.sh` and listed in `image-pin-check.sh`. The stack keeps `ALLOW_SENDING_EMAILS: 'false'`; only the owner turns it on. The service gains a healthcheck on `/health`, so `docker compose up --wait` waits for it.
2. **The SMTP catcher** (`docker-compose.mail-test.yml`, CI only, never in operation): Mailpit (`axllent/mailpit:v1.35.1`, pinned by digest) in the compose network, its API on `127.0.0.1:8025`. It listens on port 587 because the emailer at `479d0ad` passes `config.ports` instead of `config.port` to nodemailer, which then takes its default 587; the Realm's configured port is never used. The file also lets the test run turn the switch on (`MRE_TEST_ALLOW_SENDING_EMAILS`).
3. **The contract test** (`services/de-backend/src/integrations/mre/mre-emails.contract.test.ts`; a file of its own like `mre-documents.contract.test.ts` of code PR (1), rather than inside `mre.contract.test.ts` as rule 6 said, because it needs the catcher and runs twice). One account with Realm A, whose mail account (`thirdParties.smtp`) points at the catcher, and Realm B; a lease type, a property and three synthetic Tenants (two with a lease, one without), `@example.org` addresses only.
   - **Switch off** (the gate case of question 2 and test 5: `'false'` with the image's `NODE_ENV production` and a working mail account): one Tenant and one term → `200`, one entry `{ name, tenantId, document, term, "0": { document, tenantId, term, email, status } }` (MRE's `emailmanager.js` spreads the emailer's answer, an array with one element per contact address, into the entry; measured in CI on #489, where the first run expected a top-level `status` and was red) with `"0".email` `test@example.com` and `"0".status.id` `<devid>`, nothing at the catcher, and `notices: []` in the DE backend's read of the term and of the month; two Tenants `[second, first]` with terms `[February, March]` → the entries `[[first, February], [second, March]]` (the index mismatch of point 4, pinned as it is); a Tenant of Realm B with Realm A → `200` and `[]`; `[first, noLease]` → `500`, with the first entry's `"0".status.id` `<devid>` and, for the Tenant without a lease, no `"0"` but `error: { status: 500, message }` whose message names the Tenant.
   - **Switch on**: `rentcall_reminder` for one Tenant → `200`, the entry's keys exactly `0`, `document`, `name`, `tenantId`, `term`, `"0".email` the Tenant's address and `"0".status.id` a real message id; the catcher has exactly one mail to that Tenant, with a subject and one `application/pdf` attachment, and none to the other Tenant; MRE's raw `emailStatus` records the recipient; the DE backend's notice has exactly the keys `document` and `sentAt`, `sentAt` within 5 s of the sending, and the month read has the same notice. This is the contract case "a sent notice in MRE's month read" that PR (3) left open (its point 6).
4. **CI** (`compose-smoke`, `docs/development/ci-checks.md`): the job starts the catcher and the emailer with the mail-test file, runs the contract tests with the switch off, restarts the emailer with the switch on and runs `mre-emails.contract.test.ts` again, and finally (`if: always()`) restarts the emailer with `'false'` and removes the catcher.
5. **What code PR (4) reads:** only `"0".status.id` (`<devid>` = not sent) and whether `error` is there. `name`, `"0".email`, `"0".status.to`, `"0".status.message` and `error.message` carry the Tenant's name or address; DE never reads, keeps, logs or audits them (rule 4, the addition to question 10). The comment of the test's schema says the same.
6. **Not demonstrated:** the gate case was not run red against the unpatched pinned emailer. Both checks of the case still tell the two images apart without a second build: at `479d0ad` `<devid>` comes only from the branch where the switch is off, so the plain image (`NODE_ENV production`) would answer a real message id under `"0"`, and the catcher would hold a mail (point 3 of "As the code stands").
7. **Documents:** ADR-046's second addendum (the result), `betrieb.md` §9.4 and §11.10, `mre-integration.md` §21, `ci-checks.md`.

### As implemented (VC-X-100, PR (4))

Code PR (4): sending, the DE command (rule 4, question 7) and the dialog (rule 5). Two routes more (181 → 183), no migration; `BACKEND_PIN` moves to the backend commit of this PR.

1. **The read route** `GET /api/v1/mre-rent-notices/sending` → `{ enabled }` (question 7), from `DE_ALLOW_SENDING_EMAILS` (`config.ts`: exactly `true` or `false`, unset `false`, read once at start, logged at start). `docker-compose.yml` does not pass it to `de-backend`, as `DEPRECIATION_RECORDING_ENABLED`; turning it on is an override file of the owner (`betrieb.md` §9.10). `compose-auth-smoke.sh` shows the shipped stack answers `enabled: false` and `409 SENDING_DISABLED`.
2. **The command** `POST /api/v1/mre-rent-notices/send` (`api/mre-rent-notices.ts`, `application/mre-rent-notice-send.ts`, the claim store's port in `domains/rent-reconciliation/rent-notice-send.ts` and its PostgreSQL adapter `infrastructure/postgres/rent-notice-send-store.ts`, MRE's answer read in `integrations/mre/mre-notice-body.ts`): the strict body `{ mreTenantId, term, document }` (a 24-hex id, a term key `YYYYMMDDHH` as everywhere, one of the four templates), `Idempotency-Key` required (`400` without). The order of rule 4:
   1. the switch (`409 SENDING_DISABLED`, no claim, no MRE call);
   2. the claim, one READ COMMITTED transaction under `pg_advisory_xact_lock(hashtextextended('<realm>|mre-rent-notice.send|<fingerprint>', 0))`: the key's row (another body → `409 CONFLICT`; a result → the replay with `Idempotent-Replayed: true`; a live claim → `409 SEND_IN_PROGRESS`; an expired claim without a result → `UNKNOWN` recorded with its AuditRecord and answered, nothing sent), then a live claim of another key with the same fingerprint (`409 SEND_IN_PROGRESS`), then the row of the key with `result` `NULL` (the `idempotency_key` table of migration 0004 as it is; `resource_id` the MRE Tenant id). The fingerprint is SHA-256 of `[mreTenantId, term, document]`. The lease is 4 × `MRE_TIMEOUT_MS` (the read, `POST /emails`, the verify read, and one as margin), on the database's clock;
   3. the read of the term (`GET /rents/tenant/:id/:term`, the caller's token): undefined → `404 NOT_FOUND`;
   4. `POST /emails` with `{ document, tenantIds: [id], terms: [term], year, month }`, one Tenant and one term (point 4 of "As the code stands": never two);
   5. the answer read as PR (2) point 5 says: exactly one entry for the Tenant, no `error`, every numbered key with a non-empty `status.id`; a real id on any key → sent, `<devid>` on every key → `NOT_SENT`; anything else, and any status other than `200`, → MRE's failure. The body of a failure is never read;
   6. for a sending, for no answer and for MRE's failure, the verify read of the term: one more sending of the template in `notices` than before → `SENT` (for a failure → `UNKNOWN`); for a failure with the count unchanged → `MRE_SEND_FAILED`, and with a verify read that fails → `UNKNOWN`;
   7. the result written into the row while it has none, with the AuditRecord (`entity_type` `MreRentNotice`, `entity_id` the MRE Tenant id, `action` `SEND`, `metadata` `{ mreRealmId, mreTenantId, term, document, outcome }`, `outcome` `MRE_SEND_FAILED` for a failure), in one transaction. A row that has a result already (the lease ran out, a retry wrote `UNKNOWN`) keeps it; the AuditRecord is written all the same with `lateResult: true`, and the first request answers its real result.

   No transaction is open during an MRE call. The answer is `{ mreTenantId, term, document, sentAt, outcome }`; MRE's failure with no new sending on the verify read is `502 MRE_SEND_FAILED`, recorded under the key, so a replay answers `502` again and sends nothing.
3. **Choices the rule left open,** made here:
   - **A failure before MRE has the request releases the claim** (the row is deleted while it has no result): an unknown term (`404`), a read that fails (`503 EXTERNAL_SYSTEM_ERROR`), and MRE refusing `POST /emails` with `401`, `403` or `404` (an access error). Nothing can have been sent, so the key is free again and never answered `UNKNOWN`.
   - **No answer from `POST /emails`** (a timeout, a broken connection, a body that is not JSON): the verify read decides, `SENT` when MRE recorded a new sending, else `UNKNOWN`. A verify read that fails is no new sending.
   - **A real message id without a new record in MRE** is `NOT_RECORDED`; `<devid>` is `NOT_SENT` with no verify read.
   - **MRE's failure is verified too** (review on #493): with several contacts MRE's emailer can send and record one mail before another address is refused, and then answers `500`. The verify read decides: no new sending → `502 MRE_SEND_FAILED`; a new sending, or a verify read that fails or finds no term → `UNKNOWN`. No new DTO value, so `BACKEND_PIN` stays.
   - **`sentAt`** is the time the command sent, whatever the outcome; for `UNKNOWN` after an expired claim it is the time of the retry.
   - **Several contact addresses:** MRE's emailer sends one mail per distinct address and answers one numbered key per address (PR (2) point 3). Any real id means a mail left.
4. **The dialog** (`webapps/cockpit/src/ui/rent/SendNotice.tsx`, `api/rent-notices.ts`): „Senden …“ in each row of the month view for a term MRE listed, and on the term page under „Dokumente aus MRE“, which is the term the rent history opens (the history list itself has no notices, rule 2, and links to the term). The switch is read once per Realm; while it is off the place shows „Senden ist in dieser Installation ausgeschaltet“; while it is unread, unreadable, or the page has no browser read of MRE, nothing is shown. The dialog is a `ConfirmStep` „E-Mail senden“ with:
   - the template to choose (default „Zahlungsaufforderung“), the month, the Tenant's name, the recipients and „Zuletzt gesendet“ of the chosen template (from the term's `notices`; „noch nie“, or „unbekannt“ when MRE gave no state);
   - **the recipients:** every distinct e-mail address among the Tenant's contacts in MRE's `/api/v2/tenants`, lower-cased, as MRE's emailer builds its list (`emailparts/recipients/invoice`), read in the browser; none → „Keine E-Mail-Adresse in MRE“ and „Jetzt senden“ disabled (edge case 3). The blind copies MRE adds in production (the Realm's registered members) are not listed one by one; since 2026-12-16 the dialog says „Kopie an die weiteren Mitglieder des Bestands“ when the Realm has more than one registered member (below, "As implemented (VC-X-100, the two additions of 2026-12-16)"); `betrieb.md` §9.10 says so;
   - „Vorschau anzeigen“: the PDF from MRE, embedded in an `iframe` from a `blob:` URL that is revoked on another template, on „Abbrechen“ and after sending. „Jetzt senden“ stays disabled until the preview is shown, with the reason under it;
   - the sentence „Die E-Mail geht sofort an <addresses>. Sie lässt sich nicht zurückholen.“;
   - one `Idempotency-Key` per open dialog and template (another template is another body, so it gets a new key; since 2026-12-16 each template's key is made once per dialog and kept, below "The recipients and the keys"); the button is disabled while the request runs; a failure without an outcome (a network error, `503`) keeps the dialog and its key for the retry.
   After the answer the dialog closes and the row shows rule 5's text (`SENT` „Gesendet am <Tag>“, Europe/Berlin), `409 SEND_IN_PROGRESS` „Diese E-Mail wird gerade gesendet.“, `502` edge case 2's text; the rent reads of the Realm are invalidated, so the month view and the term are read again. `409 SENDING_DISABLED` re-reads the switch, and the place shows the text for off (edge case 4). The request to the DE backend carries the ids, the term and the template only.
5. **Tests:** the client's reading of `POST /emails` against the fake MRE and eleven other shapes (`http-mre-client-notice-send.test.ts`); the command against ports in memory (`mre-rent-notice-send.test.ts`); the claim against PostgreSQL (`rent-notice-send-store.test.ts`: twelve keys of one notice at once over warmed connections, 20 rounds, and two connections started together, 50 rounds, each one claim; an expired claim, a late record, the AuditRecord's fields); end to end through HTTP with PostgreSQL and the fake MRE (`mre-rent-notice-send.e2e.test.ts`: the switch off, a replay, `NOT_SENT`, MRE's error entry and its `500`, another Realm `404`, the strict body, MRE's `500` after a sending it recorded (`UNKNOWN`, not `502`, the replay sends nothing), two keys in parallel while MRE holds the answer, a retry inside 3 × the timeout still `409`, a lease that runs out with the late result; no Tenant name or address in a log line or a row); the config; in the cockpit the dialog in jsdom (`send-notice.test.tsx`) and `rent-notices.test.ts`; in the browser run (`durchstich.spec.ts`) the switch off in the month view and on the term, no button and no sending.
6. **Mutations** (each applied alone, each turned tests red): the switch check removed; `POST /emails` before the claim; the advisory lock removed (red only after the parallel tests warmed the pool first: without it the connections opened one after another and the race did not show); the lease 1 × the timeout; an expired claim claimed again; two Tenants in one `POST /emails`; in the cockpit the switch ignored, the `ConfirmStep` skipped, „Jetzt senden“ without the preview, without a recipient, the same key after another template, no re-read after sending, the preview's URL not revoked. Keeping `sentTo` and the PDF through the DE backend belong to PR (3); the file name's characters to PR (3).
7. **Not demonstrated:** a real sending through the whole stack. CI runs the DE backend with its switch off, and the sending path with both switches on is shown against the fake MRE only; the contract test of PR (2) pins MRE's side.
8. **Documents:** `betrieb.md` §9.4 and §9.10, `.env.example`, ui-guide §6.6a, `mre-integration.md` §21.1.

### The recipients and the keys (Entscheidung des Projektinhabers, 2026-12-16)

The question left open after code PR (4) (#493): the recipients as MRE builds them (every contact address of the Tenant, the Realm's registered members in blind copy) and a new key per template. The owner's answer, in the chat on 2026-12-16:

> „Frage aus #493: Ja, so wie am 15.12. entschieden, mit den zwei Zusätzen: Hat der Bestand mehr als ein Mitglied, steht im Dialog der Satz „Kopie an die weiteren Mitglieder des Bestands“; und der Schlüssel je Mitteilungsart wird einmal pro Dialog erzeugt und in einer Map gehalten, ein Wechsel der Art und zurück erzeugt keinen neuen, mit einer Mutation dafür.“

### As implemented (VC-X-100, the two additions of 2026-12-16)

1. **The copy sentence** (`SendNotice.tsx`, `COPY_TO_MEMBERS`): when the Realm has more than one registered member, the dialog shows „Kopie an die weiteren Mitglieder des Bestands“ under the sentence of the recipients. The count comes from MRE's `GET /api/v2/realms`, which the cockpit already reads in the browser for the Realm choice and the header (`listRealms`, `session/mre-authenticator.ts`): of `members` only the entries with `registered: true` are counted, the members MRE's emailer copies (`emailparts/recipients/invoice`); no name or address is kept. While the list is not read the count is unknown and the sentence is not shown. Nothing passes through the DE backend.
2. **One key per template, kept** (`SendNotice.tsx`): the dialog holds a map from template to `Idempotency-Key`; a template's key is made the first time the template is chosen and is the same whenever the template is chosen again in the same dialog, so a retry after a failure without an answer, through another template and back, sends under the first key (rule 4 answers it once). A new dialog starts an empty map.
3. **Tests** (`send-notice.test.tsx`, `session.test.ts`): Zahlungsaufforderung → Mahnung → Zahlungsaufforderung → Mahnung → Zahlungsaufforderung sends under the first key, with two keys made; the sentence with two registered members, not with one and not with an unknown count; the Realm list counts only `registered: true`, and a `members` that is not a list counts 0.
4. **Mutations** (each applied alone, each turned a test red): a new key on every change of the template; the sentence from one member on; the sentence while the count is unknown; every member counted, registered or not.
5. **Documents:** `betrieb.md` §9.10, `owner-decisions.md` §7; ui-guide §6.6a names the sentence and the map of keys since the owner's go of 2026-12-17 (`owner-decisions.md` §8).
6. **The sender is the only address MRE leaves out of the blind copy** (a finding, no change to the dialog; Entscheidung des Projektinhabers, 2026-12-18, `owner-decisions.md` §9). In production MRE copies every registered member whose address is not the sending account's `fromEmail` (`services/emailer/src/emailparts/recipients/invoice/index.js` at `479d0ad`: `registered && email !== fromEmail`). So if the Realm's only registered member has another address than the sending account, that member gets a copy although the dialog does not show the copy sentence, because there is only one registered member. ui-guide gets no second sentence: the case concerns the sender's own account, not another person's address. The comparison with `fromEmail` is exact, upper and lower case included: the Tenant's addresses are lower-cased, `fromEmail` and the members' addresses are not (same file, line 45), so a member registered as `Name@…` gets a copy of a mail the sending account sends as `name@…`; `betrieb.md` §9.10 says how to avoid it. MRE builds one mail for each distinct address among the Tenant's contacts, each with the same blind copy (same file, lines 29–53), so a Tenant with two addresses means two copies for every copied member. Both are findings (Entscheidung des Projektinhabers, 2026-12-18): no change to the dialog, no overlay, no backlog item.

## 37.13 Editing a Tenant's lease in the Cockpit: step 5 of way C (VC-X-103, implemented: no migration)

**Status:** **implemented: code PR (1), the contract test, code PR (2), the backend, the backend of the open task „Mietplan in MRE prüfen“ (decided 2026-12-16), code PR (3), the Cockpit, and the two browser tests code PR (3) left out („no side-scroll at 390 px“ and the `browser-e2e` run of a rent change, VC-X-105) done** (VC-X-103; the eleven questions decided by the owner on 2026-12-16, all as proposed, with additions to questions 1, 4 and 7, below). Contract case 8 showed that MRE cannot withdraw a termination through `PATCH /tenants/:id`; by the owner's decision of 2026-12-16 `WITHDRAW_TERMINATION` drops out of step 5, which now has **three** changes ("Contract case 8" below). This is step 5, the last step of the order in ADR-046's amendment (VC-X-88): „editing tenants and leases last, spec-first, because of the recomputed rent schedule“. It is the second write path of way C into MRE's own data, after the property editor (§37.11), and the first that changes the rent schedule. The rule and the edge cases below carry the decisions. The code follows in three pull requests (question 11): (1) the contract test of `PATCH /tenants/:id`, merged before (2) the backend begins, then (3) the cockpit.

**What it adds:**
- One MRE call that DE has not made before, **`PATCH /api/v2/tenants/:id`**, with its contract test **first**, in a code pull request of its own (ADR-046 point 5; the addendum's rule). Its result goes into ADR-046's amendment as a second addendum.
- Two DE routes, both through the DE backend:
  - `GET /api/v1/mre-tenants/{mreTenantId}/lease`: the lease fields of one MRE Tenant, no name or contact, with an `ETag`;
  - `POST /api/v1/mre-tenants/{mreTenantId}/lease/amend`: one change of the lease, with `Idempotency-Key` and `If-Match`.
- In the Cockpit, on the tenant detail (`…/mieter/<mreTenantId>`, §37.10), the card „Mietvertrag“ gains „Vertrag ändern“ with three changes (question 2; „Kündigung zurücknehmen“ dropped out after contract case 8, decided 2026-12-16):
  - **„Kündigung eintragen“** (MRE's `terminationDate`);
  - **„Vertrag verlängern“** (MRE's `endDate`, later only);
  - **„Miete oder Nebenkosten ändern ab …“** (a new rent or new advance payments from the first day of a month, never backwards).

**What it amends:**
- **ADR-046's amendment:** an addendum with the result of the contract test (rule 2); it became the third, after step 4's.
- **§37.10:** the card „Mietvertrag“ gains the action; its reads stay as they are.
- **`mre-integration.md` §20.1:** gains the pinned behaviour of `PATCH /tenants/:id` with code PR (1).
- **The rule „no names in the DE backend“** (§37.9 decision 2, §37.10): revised for this one write path only, in the narrow form of rule 3 (question 1, decided 2026-12-16; also recorded in `owner-decisions.md` §7).
- **`betrieb.md`:** a sentence that a lease changed in the Cockpit should not be saved again in MRE's form in the same minute (edge case 9).

**Unchanged guarantees:**
- **No write from the browser to MRE** (ADR-046 addendum, 2026-12-13). The browser keeps reading MRE directly for names and contacts (§37.10).
- **MRE stays the source of the lease** (`mre-integration.md` §52). DE stores nothing of its own about a lease's dates, rents or advance payments. The only exceptions are the idempotency record (§15) and the AuditRecord, which hold no amount of MRE's and no name.
- **No backward change of a due amount.** A change never alters what MRE asks for a term before its effective month. Rule 6 builds the body so that it cannot, and rule 7 step 9 checks it after the write.
- **Payments.** MRE's payments and DE's written-back payments (§37.4) stay where they are. MRE keeps them through the rebuild (`Contract.update` → `payTerm`); the contract test pins it, and rule 7 step 9 checks it.
- **Money.** MRE's `rent` and expense `amount` are MRE's figures. They never become DE Money values and never feed a DE calculation. They are shown as „laut MRE“ and never next to a DE figure (§37.10 decision 8). The consequences for DE's coverage are shown as counts of terms, not as sums (rule 8).
- **DE's reconciliation is unchanged.** Matches, suggestions, coverage and the write-back keep their rules (§37.1–§37.5). A change of a later term's due amount changes the coverage of that term as MRE's own form would; DE does not hide or recompute it.
- **Security deposits** (§47.1) are unchanged. `guaranty` is not edited in this step (question 3).
- **Realm isolation.** As §37.7 and §37.10. Every MRE call carries the caller's token and Realm; MRE's handler filters by Realm (`findOne({ _id, realmId })`).
- **No migration.** The idempotency store and the AuditRecord table take the new scope and entity type as they are (§37.11 "As the code stands" point 5).
- **ui-guide.** `docs/development/ui-guide.md` is not touched by this spec pull request (question 10).

### The decided basis (verbatim)

The order of ADR-046's amendment, confirmed on 2026-12-11 („Vorgeschlagene Reihenfolge ist gut“), point 5: „editing tenants and leases last, spec-first, because of the recomputed rent schedule“ („Mieter und Verträge bearbeiten zuletzt, spec-first, wegen des neu berechneten Mietplans“).

The rule for every MRE write of way C (Entscheidung des Projektinhabers, 2026-12-13, at the start of step 3):

> Jeder Schreibzugriff auf MRE läuft über das DE-Backend, nie aus dem Browser, nach dem Muster von Write-back und §58W: `Idempotency-Key`, `If-Match` gegen den gelesenen Stand, Realm-Prüfung, Vertragstest für `PATCH /properties` vorab.

§37.11 rule 1 records that this holds for step 5.

The start of step 5 (Entscheidung des Projektinhabers, 2026-12-15, in answer to „Soll ich mit der Spezifikation für Schritt 5 anfangen?“, proposed as „Mieter und Verträge im Cockpit bearbeiten … zuerst nur die Spezifikation mit den offenen Fragen, noch keinen Code“):

> Ja, fang mit der Spezifikation für Schritt 5 an

The rule on names, which step 5 meets (Entscheidung des Projektinhabers, 2026-12-11, §37.9 decision 2):

> 2. Mieternamen im Browser: ja. Revidiert #353 Punkt 8 nur für die Anzeige. Das DE-Backend liest, speichert, loggt und beantwortet weiterhin keinen Namen. Der Mutations-Test „Name in einer Anfrage an /api/v1“ ist Pflicht.

### As the code stands (main `6b20362`)

1. **MRE's handler** (MIT base `479d0ad`, `services/api/src/managers/occupantmanager.js`, `update`; route `PATCH /tenants/:id` in `services/api/src/routes.js`):
   - **Target:** the path's `:id`, looked up with `findOne({ _id, realmId })`. Not found → **`404` „tenant not found“**, nothing changed. Unlike `PATCH /properties` (§37.11) the body's `_id` is not the target. A malformed id is expected to answer `500` (the cast fails); the contract test pins both.
   - **The body is the whole Tenant.** `_formatTenant(req.body)` builds the new document from the body alone:
     - no `name` (and, for a person, no `manager`) → **`422` „missing fields“**;
     - no `properties` → the handler fails on `.map` (expected `500`);
     - **no `reference` → a new random reference** (`nanoid`, 12 characters). The reference is what tenants write on their transfers, so a body without it would change it silently;
     - `isCompany` not true → `company`, `legalForm`, `siret` and `capital` are set to `null`;
     - dates are read as `DD/MM/YYYY` (`beginDate`, `endDate`, `terminationDate`, each property line's `entryDate` and `exitDate`, each expense's `beginDate` and `endDate`).
   - **Saving:** `Tenant.updateOne({ realmId, _id }, newOccupant)`. A body without operators is applied as `$set`, so a top-level field not sent stays; a field sent replaces the stored value, arrays as a whole. `documents` is taken from the stored Tenant, not from the body.
   - **Property lines:** a line without `property` (the copy of the property, ADR-046 amendment „Stability“) gets the stored line's copy for the same `propertyId`, else the property as it is now.
   - **The rent schedule is rebuilt** when `beginDate`, `endDate` and every line's `rent`, `entryDate` and `exitDate` are set (`_propertiesHaveRentData`): `Contract.update(stored contract, modification)` (`managers/contract.js`):
     - `_checkLostPayments`: a term with a payment, a settlement discount, a debt or a description that would fall outside `beginDate` … (`terminationDate` or `endDate`) → **`409`** with the terms and amounts in the message, nothing changed;
     - `create` computes every term anew from the lines: a term gets a line's `rent` and the line's expenses whose dates cover it, for each line whose `entryDate` … `exitDate` covers the term (`businesslogic/tasks/1_base.js`). So **a change of a line's `rent` changes every term the line covers, the past ones included**;
     - `payTerm` then puts each paid term's payments, settlement discounts and VAT, debts and description back, and recomputes the balances from there on.
   - Otherwise (a lease without full rent data): refused with `409` if a term is paid, else the schedule is emptied.
   - **Not atomic.** `findOne` and `updateOne` are two statements. A payment written to the same Tenant between them (`PATCH /rents/payment`, from DE's write-back or MRE's form) is lost, because the rebuild starts from the Tenant read first. The window is the handler's own run time.
   - **The answer** is `toOccupantData` of the saved Tenant: the whole Tenant with names, contacts and address, the lease, the property copies, without `rents`.
   - **Roles:** any member of the Realm. The `api` overlay (`realm-398.patch`) removes `realmId` from the body and refuses a top-level `$` key with `422`.
2. **What a term carries afterwards** (`GET /rents/tenant/:id`, contract-tested in step 2, §37.10): the recomputed `grandTotal` and `totalWithoutBalanceAmount` per term, the payments kept.
3. **What MRE models and what it does not:**
   - a line has **one `rent` for its whole `entryDate` … `exitDate`**. MRE has no rent with a validity date. A rent from a later month is only possible as a second line of the same property: the first line ends (`exitDate`), the second begins (`entryDate`) with the new `rent`. Whether the handler and the term computation accept two lines with the same `propertyId` is **not known from reading the code** (the merge of the copy takes the first stored line with that id; the term computation takes every line that covers the term). The contract test decides it (rule 2, case 3);
   - an expense has its own `beginDate` and `endDate`, so new advance payments from a month are a closed expense plus a new one, in the same line;
   - `frequency` is not in the schema; every Tenant here is monthly (`toOccupantData` answers `months`).
4. **What DE reads today:**
   - the Realm's Tenant list `GET /tenants` (§20.1, §37.6, §37.10). §37.6 already parses `properties[]` with `rent`, `entryDate`, `exitDate` and `expenses[]`; `toOccupantData` drops the stored `rents`;
   - the rent history `GET /rents/tenant/:id` (§37.10) and one term `GET /rents/tenant/:id/:term` (§37.1);
   - the DE backend parses no name, contact or address of a Tenant and drops them unread (§37.9, §37.10).
5. **DE's write-back** (§37.4) claims a term with a lease row; a second write-back for a term of the same Tenant waits or answers `WRITE_BACK_IN_PROGRESS`. Nothing ties it to a change of the lease yet.
6. **The cockpit:** the tenant detail (`ui/tenants/…`, §37.10) shows the card „Mietvertrag“ read-only, with „In MRE öffnen“.

### The rule (decided 2026-12-16)

1. **The write path** is §37.11 rule 1 unchanged: a DE command, the MRE call with the caller's token and Realm, no database transaction during the call, read before write, verify after, `Idempotency-Key`, `If-Match`, the contract test first.

2. **The contract test, before the code** (code PR (1)). `mre.contract.test.ts` gains `PATCH /tenants/:id` against the pinned images with their overlays, on Tenants it creates and deletes itself (synthetic names, no payments other than those it writes). It pins:
   1. **round trip:** a body built by rule 6 from the list record, with no change → `200`, and the stored Tenant is unchanged: `reference`, `name`, `contacts`, address, every line and expense, and every term's amounts and payments (read through `GET /rents/tenant/:id` before and after);
   2. **a body without `reference`** → a new reference (the hazard DE avoids by always sending it);
   3. **a second line of the same property** from the first of a month, the first line ending the day before, with a payment written in a term before and one after: every term before the month has the same amounts and payments as before; every term from the month has the new rent and keeps its payments. If MRE refuses or mishandles two lines of one property, code PR (1) stops and the question comes back to the owner with the finding. A change of `rent` in place is **not** allowed as a substitute: `AMOUNTS_FROM` then drops out of this step (question 4, decided);
   4. **new advance payments from a month** (the old expense closed, a new one opened in the same line): the same checks as case 3;
   5. **a line split in the middle of a month:** the month carries both rents. This is why rule 5 allows only the first of a month;
   6. **termination** inside the lease → the terms after it are gone, the terms before unchanged; **termination before a paid term** → `409`, nothing changed;
   7. **extension** of `endDate` → new terms at the end, every existing term unchanged;
   8. **withdrawing a termination** (`terminationDate` not sent; and sent as `null`): what MRE stores in each case. DE sends whichever case 8 shows to remove it. *Result:* neither removes it, nor does `''`; `WITHDRAW_TERMINATION` dropped out ("Contract case 8" below);
   9. **another Realm's Tenant** with this Realm's token → no change there; and an **unknown id** → no change, MRE's status pinned (`404` expected); a **malformed id** → status pinned;
   10. **without `name`** → `422`; `realmId` in the body dropped and a top-level `$set` → `422` (the overlay);
   11. **the answer's shape:** the fields DE keeps (rule 4) are there, and so are the fields DE drops (names, contacts, address, `contactEmails`), so the client's drop is tested against reality.

3. **Names in the DE backend: in transit only** (question 1). MRE refuses a body without `name` (point 1), and the body is the whole Tenant. Under the decided write path the DE backend must therefore send the Tenant's name, contacts and address back to MRE unchanged. The narrow rule:
   - the DE backend takes them from MRE's own answer to `GET /tenants` and puts them into the `PATCH` body, inside the MRE client module, as opaque values it does not parse, compare, transform or keep beyond the one command;
   - they are never logged, never in an error, an answer of `/api/v1`, an AuditRecord, the idempotency record, a metric or a trace attribute; the browser never sends them to `/api/v1` (§37.9's mutation test stays);
   - MRE's answer to the `PATCH` is dropped except for the lease fields of rule 4.
   - **Three tightenings (question 1, decided):**
     - MRE's answer to `GET /tenants` is **not cached** in the DE backend, not even for the life of the idempotency record: the command reads it, builds the body and lets it go; a replay answers the recorded lease state, never the Tenant;
     - the **privacy test** uses an invented name that occurs nowhere else in the repository and checks the request and application logs, the error answers, the AuditRecord, the idempotency row and the trace attributes of a command for it;
     - the **mutation „a name in a log call“** (mutation 10) must turn that test red.

4. **`GET /api/v1/mre-tenants/{mreTenantId}/lease`** (the read state for `If-Match`):
   - **Read:** the Realm's list `GET /tenants`, the Tenant by `_id` (never `GET /tenants/:id`, whose `500` would read as an outage). Not listed → `404 NOT_FOUND`; malformed id → `400`; MRE down → `503`; MRE's `401`/`403` → as §37.1.
   - **Answer `200`:** `mreTenantId`, `beginDate`, `endDate`, `terminationDate` (ISO dates or `null`), `leaseTypeId` (MRE's `leaseId`), and `lines[]`, each `{ mrePropertyId, entryDate, exitDate, rent, expenses[] }`, each expense `{ title, amount, beginDate, endDate }`. `rent` and `amount` are decimal texts from MRE's numbers, each half-up to the cent (P4-D8, as §37.6). Plus `editable` (rule 5's preconditions as booleans with a reason each, so the Cockpit can say why an action is greyed out). Nothing else; no name, no contact, no property copy.
   - **`ETag: "ml-<hash>"`**: the first 32 hex digits of SHA-256 over a canonical JSON of exactly the answer's lease fields (not `editable`). A change in MRE's form of any of them changes the tag; a change of a name, a contact or a payment does not.
   - **Strict:** any query parameter is `400` (§58W).

5. **The three changes** (`POST …/lease/amend`, scope `mre-tenant-lease.amend`; body strict, §58X, exactly one of these; `WITHDRAW_TERMINATION` dropped out after contract case 8, decided 2026-12-16):
   - `{ "change": "TERMINATE", "terminationDate": "YYYY-MM-DD" }`: within `beginDate` … `endDate`. DE refuses it with `409 TERMS_AFTER_END` and the term list when a term after it has a DE match that is not released (§37.1), or a write-back that is not removed (§37.5), so no DE record is left pointing at a term MRE drops. MRE's own `409` for a payment after it (point 1) maps to the same code with `details.source = "MRE"`.
   - `{ "change": "EXTEND", "endDate": "YYYY-MM-DD" }`: later than the current `endDate` (question 5: no shortening).
   - `{ "change": "AMOUNTS_FROM", "mrePropertyId": "…", "effectiveMonth": "YYYY-MM", "rent": "…" , "expenses": [ { "title": "…", "amount": "…" } ] }`: `rent` or `expenses` or both; the month's first day must lie inside the line and after its `entryDate`, and not after the lease's end. Amounts are decimal texts `≥ 0`, at most two decimals, at most 9 integer digits; titles 1–100 characters. `expenses` replaces the set of expenses that cover the month (question 6). A month in the past is allowed (question 7) but never changes a term before it.
   - `{ "change": "WITHDRAW_TERMINATION" }` is an unknown `change`, `400`, like any other value.
   - Anything else (`beginDate`, a new or removed property, `leaseTypeId`, `guaranty`, `vatRatio`, `discount`, names, contacts) is not a change of this step (question 3): an unknown field, `400`.

6. **The `PATCH` body** (`MreClient.amendTenantLease`, code PR (2)), built from the record of `GET /tenants` read in rule 7 step 4:
   - every top-level field of MRE's Tenant schema as read (point 1; `reference` always, `isCompany` and the company fields as read), without `realmId`, `rents`, `documents`, `stepperMode` and the fields `toOccupantData` adds (`status`, `terminated`, `lease`, `office`, `parking`, `contactEmails`, `hasContactEmails`, `rental`, `expenses`, `total`, `filesToUpload`). The exact list is what case 1 of the contract test proves to be a no-op;
   - each property line with `propertyId`, `rent`, `entryDate`, `exitDate` and `expenses[]` only, **never the copy `property`** (MRE keeps the stored copy);
   - **`terminationDate` always, as read**, with every change (contract case 8): a body without it keeps MRE's stored termination but rebuilds the schedule up to `endDate`, so a lease with a termination would get its terms after the termination back. A test of the MRE client pins it, with a mutation that leaves the field out;
   - then the one change:
     - `TERMINATE` / `EXTEND`: the date field alone;
     - `AMOUNTS_FROM` with `rent`: the line ends on the day before `effectiveMonth` (its expenses that run past that day end there too); a new line of the same `propertyId` begins on the month's first day, with the old `exitDate`, the new `rent` and the expenses that covered the month (or the new ones);
     - `AMOUNTS_FROM` with `expenses` only: in the same line, each expense that covers the month ends on the day before; each new expense begins on the month's first day and ends with the line;
   - dates as `DD/MM/YYYY`; amounts as JSON numbers from their decimal text, never by float arithmetic (§37.4's rule for `amount`);
   - never a `$` key; the path's `:id` is the `mreTenantId`.

7. **`POST /api/v1/mre-tenants/{mreTenantId}/lease/amend`** (the command):
   - **Headers:** `Idempotency-Key` required (`400`), `If-Match` required (`428`; `*` refused; only an `ml-` tag can match), as §37.11 rule 5.
   - **Order of checks:**
     1. the Realm check (`mre-integration.md` §47.1), before any check of the request (§58X);
     2. `400` (path, headers, body), then `428`;
     3. **idempotent replay** for (Realm, scope, key): the same fingerprint (path id and normalised body, not `If-Match`) → the recorded result without an MRE call; another → `409 IDEMPOTENCY_CONFLICT` (§15);
     4. **read** the Tenant (rule 4) and its terms (`GET /rents/tenant/:id`). Not listed → `404`; MRE down → `503`;
     5. **no-op:** the change is already there (the same termination date, the same end date, a line and expenses exactly as the change would build them) → `200` with the read state and its `ETag`, no `PATCH`, whatever `If-Match` says (§16.1's 2xx exception);
     6. **`If-Match`:** no tag equals the read state's → `412 VERSION_CONFLICT` with `details.currentETag` and the state in `details.current`;
     7. **DE's preconditions:** rule 5's checks against the state read and DE's own records (`TERMS_AFTER_END`, a line or month out of range → `409` with a reason); a write-back of this Tenant in `PENDING` under a live lease → `409 WRITE_BACK_IN_PROGRESS` (edge case 8);
     8. **write:** the `PATCH` of rule 6;
     9. **verify:** read the Tenant and its terms again (MRE's answer to the `PATCH` is not trusted alone, as §37.11):
        - the change is there (the date, or the lines and expenses as built);
        - **every term before the effective month** (for `AMOUNTS_FROM`), or **every term that remains** (for the date changes, except the new ones of an extension), has the same `grandTotal` and the same payments as in step 4;
        - **every payment of step 4** is still there, in its term, with its amount (this also catches a payment lost in the handler's window, point 1).
        - The change is not there → `503 EXTERNAL_SYSTEM_ERROR` with `details.reason = "MRE_WRITE_REFUSED"` (an error answer) or `"MRE_UNAVAILABLE"` (none), nothing recorded, a retry with the same key runs again.
        - The change is there but a term before it changed or a payment is missing → **`200` with `details.warnings[]`** naming the terms (never the amounts' sources or names), an AuditRecord `MRE_LEASE_AMEND_DRIFT` with the term list, and the open task „Mietplan in MRE prüfen“ for this Tenant (question 8). DE does not try to repair MRE.
     10. **record** (one READ COMMITTED transaction, after the MRE call): the idempotency row with the result; an AuditRecord (`entity_type = "MreTenantLease"`, `entity_id = mreTenantId`, `action = "AMENDED_IN_MRE"`, the actor, `metadata` with the Realm, the change kind, the dates and `effectiveMonth`, and the number of terms whose due amount changed; **no amount of MRE's, no name**, question 9).
   - **Answer `200`:** the state read in step 9 as rule 4 answers it, its `ETag`, and `affectedTerms`: the count of terms whose due amount changed, the count of those with a DE match, and the count of those with a payment in MRE.
   - **No database transaction during an MRE call, no claim before it**, as §37.11: a crash between the `PATCH` and the record leaves no key; the retry reads, finds the change (step 5) and records the no-op's answer. MRE sees one `PATCH`.

8. **The Cockpit** (code PR (3)):
   - „Vertrag ändern“ on the card „Mietvertrag“ opens one dialog per change, each with the values „laut MRE“ and a `ConfirmStep` (ui-guide §7).
   - **Before confirming,** the dialog says what will happen, from the lease and the rent history already loaded: „Ab <Monat>: Miete laut MRE <alt> → <neu>“; „<n> Monate werden neu berechnet, davon <m> mit Zahlungen und <k> mit Zuordnungen aus dem Bankabgleich“; for a termination, the months that end. Counts, not DE sums (§37.10 decision 8).
   - **Terms named one by one** (question 7, decided): every term from the effective month that has a confirmed DE match (§37.1) or a written-back payment (§37.4) is listed by its month, not only counted, because its coverage changes afterwards. The list names the month and whether it is a match or a written-back payment; no amount, no name.
   - After the change the rent history and DE's coverage of the Tenant are read again. A warning of rule 7 step 9 is shown as a `Notice` that stays until dismissed and links to the open task.
   - A `412` shows the difference between the state shown and MRE's and offers „Neu laden“.
   - The Tenant's name is shown from the browser's own MRE read, as today; nothing of it goes to `/api/v1`.
   - **A lease with a termination** offers no withdrawal and does not point to „In MRE öffnen“ for it, because MRE's own form cannot withdraw it either ("Contract case 8" below). The card says: „Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.“

### Edge cases (decided)

1. **A Tenant without full rent data** (no `endDate`, or a line without `rent`): MRE would empty the schedule. `editable` says „Vertrag ist in MRE unvollständig“, every change is `409 LEASE_INCOMPLETE`, and the Cockpit points to MRE.
2. **Two lines of one property already** (made in MRE's form): read and shown as they are. `AMOUNTS_FROM` acts on the line that covers the month; a month covered by two lines of the same property is `409 AMBIGUOUS_LINE`.
3. **A Tenant with several properties:** `AMOUNTS_FROM` names one `mrePropertyId`; the other lines stay as they are.
4. **`effectiveMonth` in the past** (question 7): allowed. Only the terms from that month change; the dialog names how many of them are paid or matched. Terms before it never change (rule 7 step 9).
5. **The same amounts as before** → the no-op of rule 7 step 5, no new line.
6. **Termination on the last day of a month vs. inside a month:** MRE keeps the term of the termination month whole (its term computation is by month). The dialog says so; DE adds nothing pro rata.
7. **A change made in MRE's form between the dialog's read and the confirm** → `412`; between DE's read in step 4 and the `PATCH` → MRE rebuilds from its own stored Tenant, so DE's body could undo that change. The window is DE's own run time; rule 7 step 9 sees a lost payment, not a lost lease edit. `betrieb.md` gains the sentence of "What it amends".
8. **DE's own write-back during a change:** step 7 refuses while one is `PENDING`; a write-back that starts after step 7 races with the handler's window (point 1). Step 9 catches a payment lost that way, and the write-back's own `mrePresence` check (§37.4) shows it as `MISSING`, so it is visible and can be written again.
9. **MRE's form saved afterwards** with the old values: MRE's normal behaviour, not DE's concern; DE shows MRE's state as it is.
10. **Realm isolation:** another Realm's id is not in the caller's list → `404`, no `PATCH`.
11. **MRE refuses** (`409` lost payments, `422`): mapped to `409` with `details.source = "MRE"` and MRE's reason class, never MRE's message text (it can name amounts).
12. **A security deposit** (§47.1) of the Tenant is not touched; its `expectedAmount` stays what was recorded.

### Effect on existing clients and tests

- Existing routes and answers are unchanged. The tenant detail gains an action; its reads stay.
- §37.6's parser of `properties[]` is reused for rule 4, so a second line of one property must parse there too (it does: lines are a list).
- `mre.contract.test.ts` gains the cases of rule 2; the fake MRE gains the handler's behaviour (rebuild, `409` for lost payments, new reference without one, the race switch).

### Tests the implementation needs

- **Contract** (code PR (1)): rule 2, each case restoring what it changed.
- **MRE client:** the body of rule 6 for each change, built from a recorded list record; the copy `property` never sent; `reference` always sent; amounts from decimal text (`850.10`, `0.01`, `1234567.89`); the answer's names and contacts dropped; a body without `_id`-path refused.
- **Domain:** each change's preconditions; the line split on the month boundary; the no-op detection; the `ETag` canonical form (a name or payment change does not change it, a lease change does).
- **Use case:** the order read → checks → `PATCH` → verify → record; no transaction during an MRE call; a lost answer → the second read → success; a crash between `PATCH` and record → retry records the no-op, one `PATCH`; `TERMS_AFTER_END` with a DE match; `WRITE_BACK_IN_PROGRESS`; the drift warning with a fake MRE that changes an earlier term or drops a payment; MRE's `409` mapped without its text.
- **Privacy** (question 1, decided): with an invented name that occurs nowhere else in the repository, a test that the request and application logs, the error answers, the AuditRecord, the idempotency row and the trace attributes of a command hold no name, contact or address of the synthetic Tenant (searched in every captured output); and that nothing of the `GET /tenants` answer is kept after the command; §37.9's browser test stays.
- **API:** the `400`s, `428`, `412` with `details.current`, the replay, strict body and query.
- **Cockpit:** each dialog, the counts, the `ConfirmStep`, `412` and „Neu laden“, the warning `Notice`, no name in any request to `/api/v1`, no side-scroll at 390 px.
- **Browser e2e** (`browser-e2e`): a rent change from next month on a synthetic Tenant; the history shows the new amount from that month and the old one before.

### Mutations (each applied alone, restored byte for byte; each must turn a test red)

1. Not sending `reference` in the body.
2. Sending the copy `property` of a line.
3. Ending the old line on the effective month's first day instead of the day before.
4. Changing the line's `rent` in place instead of splitting it.
5. Skipping the check of terms before the effective month in step 9.
6. Skipping the check of payments in step 9.
7. Writing the name into the AuditRecord's `metadata`.
8. Skipping `TERMS_AFTER_END` for a term with a DE match.
9. Comparing `If-Match` against a tag that includes a payment.
10. A name passed to a log call in the MRE client (question 1: the privacy test must turn red).
11. Keeping MRE's `GET /tenants` answer in a cache or in the idempotency record.
12. Listing the matched and written-back terms in the dialog as a count only.

### Migration

None (the stores take the new scope and entity type as they are). A migration, if one turns out to be needed, takes the next free number at implementation.

### Release note (with code PR (3))

„Mietverträge im Cockpit ändern: Kündigung eintragen, Vertrag verlängern, Miete oder Nebenkosten ab einem Monat ändern. Die Änderung schreibt das Cockpit über das DE-Backend in MicroRealEstate; frühere Monate bleiben unverändert.“

### The questions (as proposed; decided below)

1. **Names in the DE backend, in transit.** MRE's `PATCH /tenants/:id` refuses a body without `name` and rebuilds the Tenant from the body (point 1), so under the decided write path the DE backend has to carry the name, contacts and address from MRE's read into MRE's write.
   - *Proposal:* allow exactly that transit, in the narrow form of rule 3 (opaque, in the MRE client only, never logged, kept, audited or answered), with the privacy test. This revises §37.9 decision 2 („Das DE-Backend liest, speichert, loggt und beantwortet weiterhin keinen Namen“) for this one write only.
   - *Alternative A:* an `api` overlay that lets `PATCH /tenants/:id` take a partial body (the stored Tenant as the base, the body's fields on top, `reference` kept). DE then sends lease fields only and never touches a name. Costs: one more MRE overlay to keep (VC-X-06), a gate case, and MRE's own form unaffected only if the overlay keeps the full-body path as it is.
   - *Alternative B:* step 5 waits for an own DE module for tenants and leases (ADR-046 "Perspective"); the Cockpit keeps „In MRE öffnen“ for lease changes.
2. **Scope: which changes.**
   - *Proposal:* the four of rule 5 as first proposed (termination, withdrawing it, extension, new rent or advance payments from a month; the withdrawal dropped out after contract case 8). They are the changes a running lease needs during the year.
   - *Alternative:* also creating a Tenant (`POST /tenants`, a contract test of its own) and moving out a property line. Proposed as a later step, once the four have run in real operation.
3. **Not edited in this step:** names, contacts, address, company data, `beginDate`, adding or removing a property, the lease type, `guaranty`, `vatRatio`, `discount`.
   - *Proposal:* all stay in MRE's form („In MRE öffnen“). Names and contacts would need question 1's transit for their own values, and `guaranty` touches §47.1.
   - *Alternative:* contacts (e-mail, phone) in this step too, because rent calls (§37.12) need a valid e-mail.
4. **How a rent change from a month is written.**
   - *Proposal:* split the line (rule 6): the old line ends the day before, a second line of the same property begins with the new rent. The past cannot change by construction, and MRE's rent history shows the change in the month it happens.
   - *Alternative:* change the line's `rent` in place. MRE then recomputes **every past term** of the line with the new rent; paid terms keep their payments but show a new due amount, and DE's coverage of past months changes. Not proposed.
   - If the contract test (case 3) shows MRE cannot hold two lines of one property, code PR (1) stops and this question comes back with the finding.
5. **Shortening a lease (`endDate` earlier).**
   - *Proposal:* no; a lease ends early by termination, which MRE models as `terminationDate` and which keeps the agreed end visible.
   - *Alternative:* allow it under the same checks as termination.
6. **What `expenses` means in `AMOUNTS_FROM`.**
   - *Proposal:* the full set of advance payments from that month (the dialog shows the current ones prefilled; a line removed in the dialog ends). This matches how a Nebenkosten-Anpassung is written: a new monthly advance from a date.
   - *Alternative:* one expense at a time, by title.
7. **An effective month in the past.**
   - *Proposal:* allowed, because a rent increase is often entered late; only terms from that month change, the dialog names how many are paid or matched, and terms before it never change.
   - *Alternative:* only the current or a future month; a late increase is then entered in MRE's form.
8. **What happens on drift** (a term before the change or a payment differs after the write, rule 7 step 9).
   - *Proposal:* the change counts as made (`200` with warnings), an AuditRecord, and the open task „Mietplan in MRE prüfen“ on the overview. DE never repairs MRE on its own.
   - *Alternative:* answer `503` and leave the repair to the user; the change is then in MRE but DE says it failed, which a retry would show as a no-op.
9. **The AuditRecord's content.**
   - *Proposal:* the change kind, the dates and `effectiveMonth`, and counts; no amount of MRE's and no name, as §37.11 question 8 decided for properties („keine Freitextwerte“).
   - *Alternative:* the old and new rent as decimal texts, so the record alone tells the change. Amounts are not personal data, but they are MRE's figures, not DE's.
10. **ui-guide.** The dialogs need texts and a place in ui-guide §6 (a passage for the tenant detail, next to §6.6a).
    - *Proposal:* a go for code PR (3) to add them there, as for §37.11 question 9.
11. **Order of the code.**
    - *Proposal:* three pull requests as in steps 3 and 4: (1) the contract test, alone, with the addendum to ADR-046; (2) the backend (client, read route, command); (3) the cockpit. (1) is merged before (2) starts, so a finding of case 3 can stop the step before code exists.

### The questions, decided (Entscheidung des Projektinhabers, 2026-12-16)

All eleven as proposed, with additions to questions 1, 4 and 7, quoted as given:

> #503, die elf Fragen zu §37.13: alle wie vorgeschlagen, mit Zusätzen zu 1, 4 und 7.
>
> 1. Namen im Transit: ja, in der engen Form von Regel 3. Das revidiert §37.9 Entscheidung 2 genau für diesen einen Schreibpfad und ist so in owner-decisions.md festzuhalten. Drei Verschärfungen: Die Antwort von GET /tenants wird im Backend nicht zwischengespeichert, auch nicht für die Dauer der Idempotenz; der Datenschutztest prüft Logs, Fehlerantworten, AuditRecord, Idempotenz-Zeile und Trace-Attribute mit einem erfundenen Namen, der sonst nirgends vorkommt; und die Mutation „Name in einem Log-Aufruf“ muss rot werden. Alternative A (Overlay für Teil-Bodies) lehne ich ab, weil sie MRE-Logik zum Zusammenführen in unsere Verantwortung holt; Alternative B wäre das Ende von Schritt 5.
> 2. Umfang: die vier Änderungen. Mieter anlegen und Objektzeile ausziehen später.
> 3. Nicht bearbeitet: alles wie aufgezählt, Kontakte eingeschlossen; für die E-Mail-Adresse bleibt „In MRE öffnen“.
> 4. Mietänderung durch Zeilenteilung. Zeigt Vertragsfall 3, dass MRE zwei Zeilen desselben Objekts nicht trägt, hält PR (1) an, und die Frage kommt mit dem Befund zurück; eine Änderung in place wird dann nicht als Ersatz zugelassen, sondern AMOUNTS_FROM entfällt für diesen Schritt.
> 5. Kein Verkürzen.
> 6. expenses als vollständige Menge ab dem Monat.
> 7. Wirkmonat in der Vergangenheit: erlaubt. Zusatz für den Dialog: Hat ein Termin ab dem Wirkmonat eine bestätigte Zuordnung oder eine übertragene Zahlung, nennt der Dialog diese Termine einzeln, nicht nur als Zahl, weil ihre Deckung sich danach ändert.
> 8. Drift: 200 mit Warnungen, AuditRecord, offene Aufgabe „Mietplan in MRE prüfen“. DE repariert nichts.
> 9. AuditRecord: Art, Daten, effectiveMonth, Zähler. Keine MRE-Beträge, kein Name.
> 10. ui-guide: Go für Code-PR (3).
> 11. Drei PRs, (1) gemergt, bevor (2) beginnt.

Per question:

1. **As proposed, tightened.** Rule 3 with its three tightenings; mutations 10 and 11. This revises §37.9 decision 2 for this one write path only; every other DE route keeps „no name read, kept, logged or answered“. Alternatives A and B are refused.
2. **As proposed.** Creating a Tenant and moving out a property line come later.
3. **As proposed,** contacts included; for the e-mail address the Cockpit keeps „In MRE öffnen“.
4. **As proposed, with a stop rule.** If contract case 3 fails, code PR (1) stops and the question comes back with the finding; a change in place is not a substitute, and `AMOUNTS_FROM` then drops out of this step (rule 2 case 3).
5. **As proposed.** No shortening.
6. **As proposed.** `expenses` is the full set from the month.
7. **As proposed, with an addition for the dialog.** Rule 8: the terms from the effective month with a confirmed match or a written-back payment are named one by one; mutation 12.
8. **As proposed.**
9. **As proposed.**
10. **As proposed.** Go for code PR (3) to add the dialogs to ui-guide §6.
11. **As proposed.** (1) is merged before (2) begins.

### Contract case 8: withdrawing a termination (finding; Entscheidung des Projektinhabers, 2026-12-16)

**The finding** (code PR (1), #504, `mre-tenants.contract.test.ts` case 8, CI job `compose-smoke`): **MRE cannot withdraw a termination through `PATCH /tenants/:id`.** With `terminationDate` sent as `null`, as `''`, or left out of the body, MRE answers `200`, **keeps the stored `terminationDate`**, and still rebuilds the schedule up to `endDate` (twelve terms instead of nine in the test). The Tenant is then marked terminated in MRE while its schedule runs to the end: an inconsistent record. Read from the code at `479d0ad`: `_formatTenant` maps `null`, `''` and a missing value alike to `undefined`; Mongoose leaves `undefined` out of the `$set`, so the stored value stays; `Contract.update` gets no `termination` and rebuilds the whole schedule.

**MRE's own form cannot either** (read at `479d0ad`, not run): the lease form (`webapps/landlord/src/components/tenants/forms/LeaseContractForm.js`) sends `terminationDate: lease.terminationDate?.format('DD/MM/YYYY') || ''`, so a cleared date goes out as `''`; the tenant page merges it over the stored Tenant (`pages/[organization]/tenants/[id].js`, `onSubmit`) and sends it with the same `PATCH /tenants/:id` (`store/Tenant.js`, `update`). Contract case 8 pins `''` too. So „In MRE öffnen“ is no way out, and rule 8 says so.

**The decision (verbatim):**

> **Option 1: `WITHDRAW_TERMINATION` entfällt für Schritt 5.**
>
> Begründung: Option 2 erzeugt einen Zustand, der lügt, ein Vertrag mit Kündigung zum Vertragsende gilt in MRE als gekündigt, mit Status und Markierung, obwohl niemand gekündigt hat. Option 3 ist ein Overlay, das MRE-Semantik für einen seltenen Fall ändert, mit Gate-Fall und Pflege unter VC-X-06; das Verhältnis von Nutzen zu Verantwortung stimmt nicht. Eine Kündigung zurückzunehmen passiert selten genug, dass der Fall warten kann.
>
> Drei Dinge dazu in #504:
>
> - In §37.13 bleibt der Fall als dokumentierter Befund stehen: MRE behält `terminationDate` bei `null` und bei fehlendem Feld und baut trotzdem alle Termine neu auf, belegt durch den Vertragstest. Regel 5 nennt nur noch drei Änderungen.
> - Bitte prüfen und notieren, ob das MRE-Formular am Stand `479d0ad` eine Kündigung selbst zurücknehmen kann; wenn es denselben Handler mit leerem oder fehlendem Feld nutzt, kann es das nicht, und der Dialog darf dann nicht „In MRE öffnen“ als Ausweg nennen, sondern sagt ehrlich: „Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.“
> - Eine Backlog-Zeile „Kündigung zurücknehmen“ als planned, mit zwei Wegen für später: kleines Overlay oder das eigene DE-Modul aus der ADR-046-Perspektive. Entschieden wird das, wenn der Fall im Echtbetrieb zum ersten Mal auftritt.
>
> Danach Doku ergänzen, #504 mergen.

**What follows:**
1. `WITHDRAW_TERMINATION` drops out of step 5; rule 5 names three changes. Option 2 (a termination on `endDate`) and option 3 (an `api` overlay that removes the field) were refused.
2. Case 8 stays in the contract test and pins the behaviour as it is, so a change of MRE's images that would make a withdrawal possible turns it red.
3. The Cockpit says „Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.“ (rule 8) and does not offer „In MRE öffnen“ for it.
4. Backlog VC-X-104 „Kündigung zurücknehmen“, planned, with two ways for later: a small overlay, or DE's own module of ADR-046's "Perspective". It is decided when the case first occurs in real operation.

### The open task „Mietplan in MRE prüfen“ (Entscheidung des Projektinhabers, 2026-12-16)

PR (2) left open how the task of rule 7 step 9 is read and ended without a migration. The owner's answer, verbatim:

> **1.** Die Aufgabe entsteht aus dem Drift-AuditRecord, zählt auf der Übersicht und endet mit „geprüft“. Zwei Vorgaben: „Geprüft“ ist selbst ein AuditRecord desselben Mieters (Aktion `MRE_LEASE_DRIFT_CHECKED`), keine neue Tabelle; offen ist ein Mieter, dessen jüngster Drift-Record jünger ist als sein jüngster Geprüft-Record. Die Einschränkung mit der Aufbewahrungsfrist in §37.13 als Satz festhalten; sie ist hinnehmbar, weil die Frist in Jahren bemessen ist und eine Aufgabe, die so lange niemand ansieht, auch keine mehr ist.

**What follows:**
1. A Tenant's task is open while its newest `MreTenantLease` / `MRE_LEASE_AMEND_DRIFT` record in the Realm is newer than its newest `MreTenantLease` / `MRE_LEASE_DRIFT_CHECKED` record (or it has none). „Geprüft“ writes such a record. No table, no migration.
2. The overview counts the open tasks (code PR (3), the Cockpit).
3. **The retention restriction, as a fact of the code:** the restriction the owner names does not occur. `audit_record` keeps every record: migration 0076 (VC-X-24, §58U) refuses `DELETE` and `TRUNCATE` by trigger, and the retention of §58U only pseudonymises the personal values of a Party's `AMENDED` records after ten years; it never touches `MreTenantLease` records, which hold ids, terms and times only. A drift record therefore never disappears, and an open task cannot vanish by retention. Should records ever be deleted after a period, an unchecked task older than that period would disappear with its record; by the owner's reasoning above that is acceptable, since the period is measured in years.

### As implemented (VC-X-103, PR (1))

Code PR (1), #504: the contract test of rule 2, before any code uses the call. No DE code, route or migration.

1. **The eleven cases** (`services/de-backend/src/integrations/mre/mre-tenants.contract.test.ts`, a file of its own next to `mre.contract.test.ts`, run in CI's `compose-smoke` against the pinned MRE images with their overlays). Two Realms of one account with a property each; synthetic Tenants (rent 700, one expense of 100, a contact), terms read through `GET /rents/tenant/:id`, payments written through `PATCH /rents/payment`. The body is built as rule 6 says: the list record without `realmId`, `rents`, `documents`, `stepperMode`, `__v`, `frequency` and the fields `toOccupantData` adds (`status`, `terminated`, `lease`, `office`, `parking`, `contactEmails`, `hasContactEmails`, `rental`, `expenses`, `preTaxTotal`, `vat`, `total`, `filesToUpload`, `hasPayments`), each line with `propertyId`, `rent`, `entryDate`, `exitDate` and `expenses` only.
   1. the list record sent back → `200`; the Tenant, every term's amounts and every payment unchanged (the exact list above is what makes it a no-op);
   2. a body without `reference` → a new random reference of 12 characters;
   3. **a second line of the same property from the first of a month → `200`; every term before the month unchanged with its payment, every term from it with the new rent and its payment kept. MRE carries two lines of one property, so `AMOUNTS_FROM` stays** (question 4's stop rule does not apply);
   4. new advance payments from a month (the old expense closed, a new one in the same line) → the same checks as case 3;
   5. a line split in the middle of a month → that month carries both rents;
   6. a termination before a paid term → `409`, nothing changed; inside the lease → the terms after it gone, the terms before unchanged;
   7. an extension of `endDate` → new terms at the end, every existing term unchanged;
   8. withdrawing a termination with `null`, `''` or the field left out → `200`, the stored `terminationDate` stays, the schedule goes back to `endDate` (the finding above). The first version of the case expected the termination to go and was red in CI (`compose-smoke` on `d80922d`: `expected '30/09/2025' to be null`); it was rewritten to pin the behaviour as it is. Hence rule 6: DE sends `terminationDate` with every change;
   9. another Realm's Tenant and an unknown id → `404`, nothing changed; a malformed id → `500`;
   10. without `name` → `422`; `realmId` in the body dropped and a top-level `$set` refused with `422` (the overlay);
   11. the answer is the saved Tenant through `toOccupantData`: the lease fields of rule 4, and the names, contacts and `contactEmails` DE drops unread; no `rents`.
2. **Recorded:** the result in the third addendum to ADR-046's amendment (English and German), the pinned behaviour in `mre-integration.md` §20.1, the decision in `owner-decisions.md` §7, backlog VC-X-103 and VC-X-104.
3. **CI:** `ci.yml` runs the file in `compose-smoke` with the other two contract files; `ci-checks.md` names it.

### As implemented (VC-X-103, PR (2))

Code PR (2): the backend. No migration (the stores take the new scope `mre-tenant-lease.amend` and the entity type `MreTenantLease` as they are).

1. **Domain** (`domains/rental-contract-reference/mre-tenant-lease.ts`): the lease of rule 4, the three changes, rule 5's preconditions (`refuseChange`: `LEASE_INCOMPLETE`, `AMBIGUOUS_LINE`, `LEASE_CHANGE_NOT_POSSIBLE` with the condition `TERMINATION_OUTSIDE_LEASE`, `END_NOT_LATER`, `NO_LINE_FOR_MONTH`, `MONTH_NOT_AFTER_ENTRY` or `MONTH_AFTER_LEASE_END`), `editable` (`withdrawTermination` always `false`, reason `NOT_POSSIBLE_IN_MRE`), the change as built (`applyChange`), the no-op and verification check (`holdsChange`), the `ETag` (`ml-` and 32 hex digits over the canonical lease fields), the fingerprint, and the drift of step 9 (`driftedTerms`).
2. **MRE client** (`integrations/mre/mre-tenant-lease-body.ts`, `mre-tenant-lease-client.ts`): the lease read from the Realm's list `GET /tenants`; the Tenant's list record held as an opaque `MreTenantRecord` that prints, serialises and inspects as `[MRE tenant record]`, so a log call, an error or `JSON.stringify` of it shows no name; the body of rule 6 built from it (`reference` always, `terminationDate` always as the lease holds it, lines without the copy `property`, amounts as numbers from their decimal text, never a `$` key); the terms through `GET /rents/tenant/:id`; MRE's answer to the `PATCH` read for its lease fields only.
3. **Use case** (`application/mre-tenant-lease-edit.ts`): rule 7 steps 3 to 10 in order. `TERMS_AFTER_END` names the terms after the termination's month that have a match `CONFIRMED` or `SUGGESTED`, or a write-back in `PENDING`, `WRITTEN`, `REMOVAL_REQUIRED`, `REMOVING` or `REMOVAL_FAILED`; `WRITE_BACK_IN_PROGRESS` when a write-back of the Tenant holds its lease by the database clock. MRE's own `409`/`422` is a `409` with `details.source = "MRE"`, `details.mreStatus`, and `details.reason` `TERMS_AFTER_END` (MRE's `409` for a termination) or `MRE_REFUSED`; never MRE's text.
4. **Store** (`infrastructure/postgres/mre-tenant-lease-amend-store.ts`): peek before the MRE calls, claim and record after them in one READ COMMITTED transaction, as §37.11. AuditRecords: `MreTenantLease` / `AMENDED_IN_MRE` with `metadata` `{ mreRealmId, kind, effectiveMonth, dates, dueChanged }`, and, on drift, `MreTenantLease` / `MRE_LEASE_AMEND_DRIFT` with `{ mreRealmId, terms }`. No amount, no name.
5. **Routes** (`api/mre-tenant-lease.ts`, `api/mre-tenant-lease-dto.ts`, `api/error-answers/mre-tenant-lease.ts`): `GET /api/v1/mre-tenants/{mreTenantId}/lease` and `POST …/lease/amend`, strict query; the body one strict object, so an unknown field is named by itself whatever `change` says (§58X), with a missing field of the change `REQUIRED` and a field of another change `NOT_ALLOWED_FOR_CHANGE`; the `409`s as `CONFLICT` with `details.reason` set to the code, as the other commands answer theirs. The drift warning is `details.warnings: [{ code: "MRE_LEASE_DRIFT", terms }]` in the `200` answer.
6. **Deviations from the rule, with their reason:**
   - `EXTEND` moves, with `endDate`, each line's `exitDate` and each expense's `endDate` that equalled the old end (rule 6 says "the date field alone"). Without it the new terms would carry no rent; contract case 7 sends it so.
   - The due amount of a term is MRE's `totalAmount` in `GET /rents/tenant/:id` (`toRentData` answers `rent.total.grandTotal` under that name; there is no field `grandTotal` in the answer).
   - An expenses-only `AMOUNTS_FROM` may start in the line's entry month (rule 5 says "after its `entryDate`" for both). Such a change splits no line: it replaces the line's expenses from its first day, so no term before the month changes and rule 7 step 9 holds; only a new `rent` needs an earlier part of the line to keep. Test: `mre-tenant-lease.test.ts` „lets an expenses-only change start in the entry month“.
   - Amounts: the lease read holds MRE's `rent` and `amount` as their exact decimal text, and the body of rule 6 sends every amount the change does not set back exactly as MRE holds it; only rule 4's answer (`toMreTenantLeaseDto`, also the `current` of a `412`) rounds half-up to the cent. A rounded amount sent back (`700.005` as `700.01`) would make MRE rebuild every term of the line, the past ones included (review of #505 on `3949df6`). Tests: `http-mre-client-tenant-lease.test.ts` „sends every amount the change does not set as MRE holds it“ for `TERMINATE`, `EXTEND` and `AMOUNTS_FROM` on another line and on the split line, and the e2e „an amount MRE holds beyond the cent“.
   - The DE backend has no tracing, so the privacy test has no trace attributes to search; it searches the console and the process's standard output and error.
7. **Not built in this PR:** the open task „Mietplan in MRE prüfen“ of rule 7 step 9, then a question to the owner; decided on 2026-12-16 and built from the AuditRecord above ("As implemented (VC-X-103, the drift task)").
8. **Tests:** domain (`mre-tenant-lease.test.ts`), MRE client against the fake MRE (`http-mre-client-tenant-lease.test.ts`; the fake gained `PATCH /tenants/:id` as the contract test pins it), use case against ports in memory (`mre-tenant-lease-edit.test.ts`), routes (`api/mre-tenant-lease.test.ts`), and end to end with PostgreSQL (`mre-tenant-lease-edit.e2e.test.ts`) including the privacy test with an invented name that occurs nowhere else in the repository, searched in every log line, answer, error, AuditRecord and idempotency row of a run with a success, a replay, a `412`, MRE's `409`, a `503` and a `400`. Mutations run, each red: the spec's list but the cockpit's (12), the write without `terminationDate`, the read rounding to the cent, the write sending the rounded amount, the answer not rounding, and an expenses-only change refused in the entry month.

### As implemented (VC-X-103, the drift task)

The open task „Mietplan in MRE prüfen“ as decided on 2026-12-16 ("The open task" above), backend only; the Cockpit (the counter on the overview, the task on the tenant detail, „geprüft“) follows with code PR (3). No migration.

1. **Domain** (`domains/rental-contract-reference/mre-lease-drift.ts`): an open drift is `{ mreRealmId, mreTenantId, auditRecordId, terms, driftAt }`, the Tenant's newest drift record; the store port `MreLeaseDriftStore` with `list` and `check`. Ids, terms and times only: no name, no amount (rule 3).
2. **Store** (`infrastructure/postgres/mre-lease-drift-store.ts`): one query derives the open drifts from `audit_record` (per Tenant the newest `MRE_LEASE_AMEND_DRIFT`, open while no `MRE_LEASE_DRIFT_CHECKED` of the Tenant is as new or newer), both filtered by the Realm DE wrote into the records' `metadata.mreRealmId`, newest first. „Geprüft“ is one READ COMMITTED transaction: the `Idempotency-Key` is claimed (scope `mre-tenant-lease.drift-checked`), the record named must be a drift record of this Tenant in the Realm, the Tenant's open drift must be that record, and then `MreTenantLease` / `MRE_LEASE_DRIFT_CHECKED` is written with `metadata` `{ mreRealmId, driftAuditRecordId }` and the user as actor.
3. **Use case** (`application/mre-lease-drift.ts`): the list in the caller's Realm; „geprüft“ with the fingerprint of Tenant and record.
4. **Routes** (`api/mre-tenant-lease.ts`, `api/mre-lease-drift-dto.ts`, `api/error-answers/mre-tenant-lease.ts`):
   - `GET /api/v1/mre-lease-drifts`: the Realm's open drifts with §11's paging (`page`, `pageSize`, `total`) and an optional `mreTenantId`; strict query (§58W). The overview counts with `pageSize=1` and `total`, as its other counters.
   - `POST /api/v1/mre-tenants/{mreTenantId}/lease/drift-checked` with `Idempotency-Key` (required) and the strict body `{ "auditRecordId": "<uuid>" }`, the drift record the list named. `200` with `{ mreTenantId, checkedAuditRecordId, recorded }`; a replay answers the same with `Idempotent-Replayed: true`. A record that is no drift of this Tenant in the Realm is `404 NOT_FOUND` with `details.auditRecordId`; a newer open drift of the Tenant is `409 CONFLICT` with `details.reason = "NEWER_DRIFT"` and `details.current`, the drift to check instead; the key reused with another body is `409` as everywhere (§15).
5. **Choices of the implementation, not of the decision:**
   - „Geprüft“ names the drift record, so a drift that arrives while the user looks at the older one is not closed unseen (the `409` with the newer one).
   - A `404` or `409 NEWER_DRIFT` rolls the claimed `Idempotency-Key` back with the transaction, so the same key sent again is answered afresh (the same refusal, or the new answer once the situation changed), never left without a result (review of #507: returning instead of rolling back committed the key with no result, and a retry with it was a `500` for seven days).
   - Checking a drift that is already checked is a `200` no-op with `recorded: false`: nothing is written. Two checks of the same open drift with different keys at the same moment may both write a record; both are true, and the task is closed either way.
   - The order is by the records' `occurred_at`, the time of their transaction. A drift whose amend transaction began before a „geprüft“ and committed after it would count as older and stay closed; with one user and seconds per amend this is not expected, and the drift's warning was shown in the amend's answer.
6. **Tests:** routes (`api/mre-lease-drift.test.ts`: paging and filter, the strict query and body, the key, the lowercased id, `404`, `409 NEWER_DRIFT`, the replay header), use case (`application/mre-lease-drift.test.ts`), and PostgreSQL (`infrastructure/postgres/mre-lease-drift-store.test.ts`: the open rule with a check older, equal and newer, a drift after the check, Realm isolation of drift and check records, paging, the record written, replay, key conflict, the no-op, `404` for an older or foreign or non-drift record, `409` for a newer drift, the same key after a `404` and after a `409`), and HTTP with PostgreSQL (`mre-lease-drift.e2e.test.ts`: the same key sent twice after a `404` and after a `409 NEWER_DRIFT`). Mutations run, each red: the open rule's `>` as `>=`, the Realm filter dropped from the drift records, from the checked records, and from the record named, the newer-drift check dropped, the checked record written without an open drift, and `NOT_FOUND` and `SUPERSEDED` each returned instead of rolled back (red in the store test and in `mre-lease-drift.e2e.test.ts`, which sends the same key twice over HTTP).

### As implemented (VC-X-103, PR (3))

Code PR (3): the Cockpit. No backend change but the client types (`client-contract.ts`: `MreTenantLeaseDto`, `AmendMreTenantLeaseInputDto`, `AmendedMreTenantLeaseDto`, `MreLeaseDriftDto`, `MreLeaseDriftCheckDto`); no route, no migration, the pin stays (`dfe6983`, the four routes already in its inventory).

1. **Client** (`webapps/cockpit/src/api/mre-tenant-lease.ts`): `readMreTenantLease` (the `ETag` must be `"ml-"` and 32 hex digits), `amendMreTenantLease` (`If-Match`, `Idempotency-Key`; the answer's lease, `affectedTerms` and the drifted terms of `details.warnings` apart), `leaseConflictOf` (the `412`'s `current` and `currentETag`), `listMreLeaseDrifts`, `checkMreLeaseDrift` and `newerDriftOf` (the `409 NEWER_DRIFT`'s `current`). Every answer is checked strictly, as the property editor's: another Tenant or Realm, another page, a malformed date, amount, term or id is refused, never shown.
2. **„Vertrag ändern“** on the card „Mietvertrag“ (`ui/tenants/LeaseEditor.tsx`, `LeaseParts.tsx`, `lease-refusal.tsx`; the pure part in `rent/lease-change.ts`): the lease read fresh when the action opens; the three changes as buttons, each greyed out with its reason when `editable` says no; one dialog each with the values „laut MRE“; „Weiter“ checks the input and opens the `ConfirmStep` with the preview; „In MRE ändern“ sends. One `Idempotency-Key` per confirmed change and `If-Match`; a retry after an unclear answer sends the same key. `AMOUNTS_FROM` sends only what differs from MRE (a new `rent`, the full set of `expenses`, or both), so an expenses-only change splits no line.
3. **The preview** counts from the history the page already loaded (no request): „Ab <Monat>: Miete laut MRE <alt> → <neu>“ and the expenses likewise; „<n> Monate werden neu berechnet, davon <m> mit Zahlungen und <k> mit Zuordnungen aus dem Bankabgleich“ (a termination: „<n> Monate enden …“ and the months by name; an extension: the months added); and the terms from the change's month with a confirmed match or a payment one by one, by month and kind, without amount or name.
4. **After the change:** MRE's Tenant list, the history (with DE's coverage), the drifts (with the overview's count) and the lease are read again; a success `Notice` gives `affectedTerms`. A drift warning is a `Notice` that stays until „Hinweis ausblenden“ and links to the open task on the same page.
5. **`412`:** the values that differ between the lease shown and MRE's (dates, each line with rent and expenses) and „Neu laden“, which takes MRE's state and `ETag`; the input stays, nothing is sent until confirmed again, with a new key.
6. **Refusals** in German by `details.reason`: `LEASE_INCOMPLETE` (with „In MRE öffnen“, edge case 1), `AMBIGUOUS_LINE`, `LEASE_CHANGE_NOT_POSSIBLE` with each of its five conditions, `TERMS_AFTER_END` with the terms listed, `WRITE_BACK_IN_PROGRESS`, MRE's own `409`/`422` said to come from MRE (with its status, never its text), and `503` (`MRE_WRITE_REFUSED` and unavailable).
7. **A terminated lease:** the card says „Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.“ under „Gekündigt zum“; there is no withdrawal and no „In MRE öffnen“ for it.
8. **The open task on the tenant detail** (`ui/tenants/LeaseDriftTask.tsx`): `GET /mre-lease-drifts?mreTenantId=…`; with an item, the card „Mietplan in MRE prüfen“ names the time and the terms (by date) and offers „Geprüft“ for exactly that `auditRecordId` (one key per record). A `409 NEWER_DRIFT` shows that a newer drift exists, the list is read again and the newer one is checked with a new key. DE data only: shown also while MRE is not readable.
9. **The overview** (`ui/OpenTasks.tsx`, `countOpenLeaseDrifts` in `api/open-tasks.ts`): a sixth count „Mietplan in MRE prüfen“ from `total` of `GET /mre-lease-drifts?page=1&pageSize=1`, hidden at zero like the fifth. **The link target (chosen here):** with exactly one open drift, the page of its Tenant (the one item the count read names it), where the task and „Geprüft“ are; with more, the list „Mieter“. The list has no filter for open tasks; one would need either a Tenant list read of DE's or a second read per Tenant, and neither is worth it for a count expected to be rare.
10. **No name to `/api/v1`:** every request carries ids, dates and amounts only; the tests search every DE request of a run for the synthetic Tenant's name and contact.
11. **Deviations, with their reason:**
    - **„Confirmed DE match or written-back payment“ (question 7) from the history DTO as it is.** The history (`TenantHistoryDto`) has no write-back state per term and counts every reconciliation in `reconciliationCount`, whatever its status. The Cockpit therefore takes a confirmed match from `matchedTotal` > 0 (the sum of `CONFIRMED` matches only) and a payment from `mre.payment` > 0, named „Zahlung laut MRE“: it covers a payment DE wrote back and one entered in MRE alike, which the history cannot tell apart. No backend change was made for it; should the difference matter, the history would need the write-back state per term. Entscheidung des Projektinhabers, 2026-12-16 (in the chat, to the question of #508: „Ja und du hast für alle obigen Änderungen mein ok“): as proposed, the label „Zahlung laut MRE“ stays and the history gets no write-back state per term.
    - **The counts are the Cockpit's own, before the change,** from MRE's terms in the history (`inMre` true) in the range; the backend's `affectedTerms` after the change (terms whose due amount changed) can differ, e.g. a term in the range whose amount stays the same. Both are shown: the preview before, `affectedTerms` after.
    - **A termination ends the terms after the termination's month** (a term on the first of a month at or before the date stays), as contract case 6 showed.
    - **Two required tests were missing from this pull request (done with VC-X-105):** „no side-scroll at 390 px“ (the dialog uses the card's own layout, stacked fields and wrapping rows, but no browser test checks the width) and the `browser-e2e` run of "Tests the implementation needs" (a rent change from next month on a synthetic Tenant; the component tests run the real clients against scripted answers only). Both followed in a pull request of their own, backlog VC-X-105 ("As implemented (VC-X-105)" below).
12. **Fixes from the review of #508 (on `aeae6a9`):**
    - **No change without the preview.** „In MRE ändern“ was enabled while the rent history was loading or unreadable, so a change could be sent without the counts and the terms one by one (rule 8, question 7). It is now disabled until the preview stands, with the reason as its description („Die Mietgeschichte wird geladen …“, or „nicht lesbar … Ohne diese Vorschau wird nichts gesendet.“ with „Erneut laden“); the send itself checks the same. Tests: the history answering `500` and the history pending, each with no `POST …/lease/amend`.
    - **The `412` compares every field the `ETag` covers.** `mreLeaseETag` (backend `domains/rental-contract-reference/mre-tenant-lease.ts`) hashes `mreTenantId`, `beginDate`, `endDate`, `terminationDate`, `leaseTypeId`, and per line `mrePropertyId`, `entryDate`, `exitDate`, `rent` and each expense's `title`, `amount`, `beginDate`, `endDate`. The difference showed neither `leaseTypeId` nor the line's property, so a changed lease type or a swapped property was reported as a change below the cent. Now `leaseTypeId` is its own row „Vertragsart laut MRE“ (the id, no name), and each line names its property with its id; `mreTenantId` is equal by `leaseConflictOf`. The sentence of an amount below the cent stands only when all of them are equal. Tests: a changed `leaseTypeId`, a swapped `mrePropertyId`, all equal.
13. **A carried note from the review of #505:** `mreLeaseETag` hashes MRE's exact amounts, while rule 4's answer shows them rounded to the cent. Two states whose amounts look equal can therefore have different `ETag`s, e.g. after someone saved `700.004` in MRE's form. A `412` then shows no difference in the values; the Cockpit says so („in MRE hat sich ein Betrag unterhalb eines Cents geändert, den die Anzeige rundet“) and „Neu laden“ takes the new tag.
14. **Tests:** client (`api/mre-tenant-lease.test.ts`), the counter (`api/open-tasks.test.ts`, and on the overview with the stateful fake in `durchstich-offene-aufgaben.test.tsx`: hidden at zero, one links the Tenant, two the list, a failed read shown), the pure preview (`rent/lease-change.test.ts`), and the components (`ui/tenants/lease-editor.test.tsx`: each dialog, the counts, the terms one by one, the `ConfirmStep`, `412` and „Neu laden“, the drift `Notice`, refusals with the same key for a retry, the termination sentence, an incomplete lease, „Geprüft“ with its `409`, and no name in any DE request). Mutations run, each red: the preview's range without its first month, a new key on every send, `409 NEWER_DRIFT` not read, the overview never linking the single Tenant, any `ETag` accepted, the termination sentence dropped, a `412` not read as a conflict, the drift `Notice` not kept, and the match taken from `reconciliationCount`; after the review of #508: `disabled={false}` put back (red), the `leaseTypeId` row dropped (red), the property left out of the line text (red); the send's own guard removed alone stays green, because the disabled button already stops the send (a second guard, kept on purpose).

---

## 37.14 A late rent and the month in the purpose text (VC-X-136, implemented: migration 0088)

**Status:** implemented (below, „As implemented (VC-X-136)“), as decided by the owner on 2026-12-27: questions 1–5 as proposed; migration 0088 with the hint columns, `suggestionHint` and `olderOpenTerm` in the DTO, the ui-guide line with the owner's go. Reported in #615.

**What it amends:** §37.3, step 3 ("The month in the purpose text", "`confidence`"). **Unchanged guarantees:** a suggestion is never authoritative and needs the user's confirm (§37.3); only exact amounts; the pairs already handled; the neighbouring months only for the uniqueness check, with one exception: rule 1 may suggest the term of the month before `from` when the purpose text names exactly that month (below); the walk in order from an anchor; Realm isolation; nothing is written to MRE by a suggestion.

**The decided basis (verbatim):** „B2. #615 Mietabgleich. Vorgaben: Nennt der Verwendungszweck genau einen offenen Monat, gewinnt er, auch außerhalb des Fensters. Widerspricht der Text allen Treffern: kein Vorschlag. Nennt der Text keinen Monat und ist beim selben Mieter ein älterer Monat offen: höchstens MEDIUM mit Hinweis. Kein Bezug auf § 366 BGB in Texten oder Doku. Offene Fragen: welche Monatsschreibweisen erkannt werden, Verhalten bei zwei genannten Monaten.“ (Anweisung des Projektinhabers, 2026-12-26)

**Reproduced (Grundsatz 1):** `services/de-backend/src/domains/rent-reconciliation/suggestion-late-payer.test.ts`, with `suggestPairs` directly. One Tenant with a known IBAN, January and February 2027 each open with 800.00 €, one payment of 800.00 € on 2 February 2027:

| Purpose text | Today | Expected |
|---|---|---|
| empty | February, `HIGH` | February, at most `MEDIUM`, with a hint (January is open) |
| „Miete Januar 2027“ | February, `HIGH` | January |

The two expected rows are `it.fails` in that file: they pass while the wrong answer lasts. The code PR turns them into `it`.

**As the code stands** (main `8f15712`, `domains/rent-reconciliation/suggestion.ts`):

- A pair fits only inside the term's booking window (`bookingWindow`: the 15th of the month before to the last day of the month). For a payment on 2 February the January term is outside, so it is never a fit.
- The month of the text is applied after the fits are built, and only to them (`kept.length === 0 … continue`). A text that names a month outside every fit's month is therefore ignored, and the other fits stand.
- `confidence` is `HIGH` for every history fit, whatever else is open for the Tenant.

**The rule (proposal):**

1. **One named open month wins.** If the purpose text names exactly one month M (`monthsInText`, question 1), and the Transaction's available rent cash equals the open amount of a term of month M of a Tenant with whom the Transaction could fit by amount, the candidate's only fit is that term, also when the booking date lies outside M's booking window. "With whom it could fit" means a Tenant the Transaction fits by amount in some term of the run, or a history fit for its IBAN (question 3). Its `suggestionReason` is `EXACT_AMOUNT_PURPOSE_MONTH`; `confidence` as §37.3. Then the uniqueness check runs as today, so two candidates naming the same month still suggest nothing.
2. **A text against every fit: no suggestion.** If the text names one or more months, and none of them is the month of a fit or an open term reachable by rule 1, the candidate gets no suggestion at all (today its fits stand). Its edges still block in the graph, so it does not make another pair unique.
3. **No month named, an older month open: at most `MEDIUM`, with a hint.** If the text names no month and the suggested term's Tenant has an open term (open amount > 0) of an earlier month, inside the run or the month before `from` (question 5), the suggestion's `confidence` is `MEDIUM` even for a history fit, and it carries the hint `OLDER_TERM_OPEN` with that month (question 4). The walk in order is unchanged: it starts only where the month before is done, so this applies to it only for months further back.
4. **No legal reference** in a text, a code or this document about which debt a payment settles.
5. **The months read** stay those of §37.3 unless question 1 decides otherwise.

**Edge cases (proposal):**

- The named month is settled (open ≤ 0) or handled for this pair: rule 1 does not apply; rule 2 applies (the text names no open month), so no suggestion.
- The named month's term has a different open amount (a partial payment): no exact fit, so rule 2, no suggestion; the user matches by hand.
- The named month lies after the booking window (a payment far ahead): rule 1 applies as well, within the range of question 5.
- **The month before `from` named** (`inWindow: false`), the case of #615 in a run for February alone: rule 1 applies, and its term **is** suggested (the one exception to „never suggested“ of §37.3). Without it, a run for February would leave the January rent of #615 without a suggestion. The month after `to` named: no suggestion; the candidate blocks (question 5 keeps rule 1 to the window and the month before `from`).
- Two Tenants with the same open amount for the named month: not unique, nothing suggested (as today).

**Effect on existing clients and tests:** answers of `POST /rent-reconciliations/suggest` change in the three cases above. Existing tests in `suggestion.test.ts` that expect `HIGH` with an older open month, or a suggestion against the text, change explicitly (listed in the code PR). A stored `SUGGESTED` reconciliation is not rewritten.

**Tests the implementation needs:** the two `it.fails` cases as `it`; rule 1 with the named month inside and outside the window, with history and without; rule 1 with two candidates naming the same month (nothing); rule 1 with the named month as the month before `from` (`inWindow: false`, suggested) and as the month after `to` (not suggested); rule 2 with a text naming a settled month, a month without a term, a neighbouring month; rule 3 with and without history, with the older month settled (no cap), with the hint's month; the walk unchanged (the existing #125 cases); the hint in the DTO, the database (if question 4 takes a column) and the cockpit text.

**Mutations (each alone, each turns a test red):** rule 1 only inside the window (today); rule 2 back to "text ignored"; rule 3 without the cap; the hint dropped; rule 1 taking a month the text names twice as two months; the `inWindow` filter left as it is (the month before `from` not suggested).

**Migration:** none, unless question 4 takes a column (then the next free number at implementation).

**Release note:** „Nennt der Verwendungszweck einer Mietzahlung genau einen offenen Monat, schlägt DE diesen Monat vor, auch wenn die Zahlung erst im Folgemonat kam. Ist bei demselben Mieter ein älterer Monat offen, ist der Vorschlag höchstens „mittel“ und nennt diesen Monat.“

**Open questions:**

1. **Which spellings of a month are read?** **Proposal:** those of §37.3 (`MM.YYYY`, `MM/YYYY`, `YYYY-MM`, a German month name with a four-digit year), plus `MM.YY` and `MM/YY` with a two-digit year from 20 to 99 read as 20YY. A name without a year stays unread (first names), a full date stays unread (execution date). **Alternatives:** (a) unchanged; (b) also a German month name without a year, the year taken from the booking date (wrong around the year's end, and `Jan`, `August` are names).
2. **Two months named.** **Proposal:** a text naming two or more months never picks one: if exactly one of them is the month of a fit (or an open term reachable by rule 1), that one is taken, as today's rule keeps the fits whose month is named; if more than one is, nothing is suggested for the candidate; if none, rule 2. **Alternatives:** (a) two named months always mean "no suggestion" (simpler; also drops „Miete Februar 2027, Nachzahlung Januar 2027“ where only one fits); (b) the earliest named open month wins.
3. **Which Tenant rule 1 may reach.** **Proposal:** only a Tenant the Transaction already fits by amount in some term of the run, or whose IBAN history names the Transaction's IBAN. **Alternative:** any Tenant of the Realm with that open amount in month M (wider; more chances for a wrong Tenant).
4. **How the hint is carried.** **Proposal:** a nullable column `suggestion_hint` on the reconciliation (code `OLDER_TERM_OPEN`) and `olderOpenTerm` (the term key) in the DTO; the cockpit shows „Beim selben Mieter ist ein älterer Monat offen: {Monat}.“ (a ui-guide line, which needs the owner's go). Needs a migration. **Alternative:** no stored hint; the cockpit derives it from the month overview (§37.8) on display (no migration, but the suggestion alone does not say why it is `MEDIUM`).
5. **How far back an older month counts, and how far rule 1 reaches.** **Proposal:** the months of the run's window and the month before `from` (as the neighbouring months today), for both; rule 1 suggests the month before `from` (edge cases), the month after `to` never. **Alternative (c):** rule 1 only inside the run's window: then a run for February alone does not solve #615, only a run for January and February does. **Alternatives:** (a) twelve months back; (b) every open term of the Tenant (more reads from MRE).

### Decided (Entscheidung des Projektinhabers, 2026-12-27)

„== #634 (B2, Monat im Verwendungszweck, VC-X-136): alle fünf wie vorgeschlagen ==
1. Heutige Schreibweisen plus MM.YY und MM/YY; Monatsname ohne Jahr und volles Datum bleiben ungelesen.
2. Zwei Monate: genau ein passender gilt; mehrere passende oder keiner: kein Vorschlag.
3. Regel 1 erreicht nur einen Mieter, zu dem die Buchung im Lauf passt oder dessen IBAN-Historie passt.
4. Spalte suggestion_hint mit Migration, olderOpenTerm im DTO. Go für die ui-guide-Zeile mit dem Text „Beim selben Mieter ist ein älterer Monat offen: {Monat}.“
5. Fenster des Laufs plus der Monat davor.“

Questions 1–5 as proposed. The ui-guide line with the text „Beim selben Mieter ist ein älterer Monat offen: {Monat}.“ is added by the code PR (the owner's go is above).


### As implemented (VC-X-136)

1. **Where:** `domains/rent-reconciliation/suggestion.ts` (`suggestPairs`, `monthsInText`); persistence in `infrastructure/postgres/rent-suggestion-store.ts` and `rent-reconciliation-rows.ts`; the DTO in `api/rent-reconciliations.ts`; the cockpit line in `webapps/cockpit/src/ui/rent/ReconciliationDetail.tsx` with `olderTermOpenText` (`rent-labels.ts`).
2. **Question 1:** `monthsInText` also reads `MM.YY` and `MM/YY` with a year from 20 to 99 as 20YY, not when the two digits belong to a date (a dot before, or a dot or slash with a digit after), and not when „Uhr“ follows (any case, with or without spaces): `10.45 UHR` is the execution time after the execution date, never October 2045 (review on #644; a test with minutes from 20, and the #127 case with `10.45 UHR` unchanged). A name without a year and a full date stay unread.
3. **Rule 1 and question 3:** a candidate whose text names months reaches the terms of a named month in the run (the window and the month before `from`, question 5) with an open amount equal to its available rent cash, of a Tenant it already fits (amount and booking window) in a term of the run, or of a Tenant whose IBAN history names its IBAN. A term of the named month alone does not make its Tenant reachable. Those terms replace the candidate's fits, with `EXACT_AMOUNT_PURPOSE_MONTH`; the uniqueness check runs as before. A reached term of the month before `from` is suggested although `inWindow` is false; the month after `to` is never reached, and a fit there stays a blocking edge only.
4. **Rule 2 and question 2:** the named months that fit (a fit of the candidate or a reached term) are counted as months, so a month named twice is one. None, or more than one: the candidate gets no suggestion, and its fits stay in the graph and block (also against the walk in order, which stops at it). Exactly one: that month.
5. **Rule 3:** for a suggestion whose candidate's text names no month, the oldest term of the same Tenant in the run (window and the month before `from`) with an earlier month, an open amount above zero, and neither a suggestion of this run nor an open suggestion, caps `confidence` at `MEDIUM` and gives `suggestionHint = OLDER_TERM_OPEN` with `olderOpenTerm` = its key. The walk in order is unchanged.
6. **Question 4, migration 0088 (`0088_rent_suggestion_hint`):** two nullable columns instead of one: `suggestion_hint` (`OLDER_TERM_OPEN`) and `older_open_term` (the term key), since the DTO's `olderOpenTerm` must be read back from the row. One CHECK: both or none, only `OLDER_TERM_OPEN`, only on a row created as a suggestion (`suggestion_reason` set), the older term a key earlier than the row's own. A trigger of its own keeps both fixed after creation, so 0033's frozen-fields function is unchanged. Existing rows keep `NULL`; a stored suggestion is not rewritten. `down` refuses while a row carries a hint. The AuditRecord `SUGGESTED` carries both values in its metadata.
7. **Cockpit:** the detail of a reconciliation shows under „Vorschlag“ the line „Beim selben Mieter ist ein älterer Monat offen: {Monat}.“, the month as „Januar 2027“ (ui-guide.md §6.6, Go des Projektinhabers, 2026-12-27).
8. **No legal reference** in a text, a code or this section about which debt a payment settles (rule 4).
9. **Tests:** `suggestion-late-payer.test.ts` (the two `it.fails` of #615 and the month before `from` now `it`; the three „today“ cases removed); `suggestion-month-text.test.ts` (question 1; rule 1 inside and outside the window, with and without history, two candidates, the month after `to`, question 3; rule 2 with a settled month, a month without a term, a partly paid month, the blocking edge; question 2 with one and with two fitting months and a month named twice; rule 3 with and without history, the older month settled, the oldest month and the month before `from`, a month suggested in the run or with an open suggestion, a named month); the #125 walk cases in `suggestion.test.ts` unchanged; `rent-suggestion-hint-schema.test.ts` (the CHECK with counter-checks, fixed after creation with a step passing, the repository writes and reads the hint, `down` refused with a hint, `down` and `up` on an empty table); `rent-area.test.tsx` (the line in the detail, none without the hint). Existing expectations changed explicitly: the full object in `suggestion.test.ts` and the AuditRecord metadata in `rent-suggestion-store.test.ts` carry the two new `null` fields.
10. **Mutations,** each alone against these tests, each turning tests red: rule 1 only inside the booking window (7 red); rule 2 back to „text ignored“ (6); rule 3 without the cap (3); the hint dropped (3); a month named twice counted as two months (2); the month before `from` not suggested (1); the trigger of 0088 dropped (2, schema test); the exclusion of a clock time before „Uhr“ dropped (4).
---

## 37.15 A returned rent: the hint „Miete zurückgebucht, Zuordnung prüfen“ (VC-X-137, implemented: migration 0089)

**Status:** **implemented** (VC-X-137, migration 0089), backend and cockpit in one pull request; see „As implemented (VC-X-137)“ at the end of this section. Decided by the owner on 2026-12-27 (below): questions 1–5 as proposed. The hint is computed on read; only the acknowledgement „Zur Kenntnis genommen, Zuordnung bleibt“ is stored and audited. The ui-guide line (§6.6) carries the text with the owner's go. Reported in #616. The number §37.15 follows §37.14 of the open spec PR for VC-X-136 (#634); if that one does not merge first, the numbers stay as they are.

**What it amends:** §37.8 (the month overview) and §37.1's read of a reconciliation; the cockpit's rents month view (§37.9). **Unchanged guarantees:** a `CONFIRMED` reconciliation stays `CONFIRMED` until the user releases it (§37.1); nothing is released, rejected or changed automatically; nothing is written to or removed from MRE (§37.4, §37.5); the coverage, the open amount and the totals of §37.8 stay as they are; the cash book and the tax year already count the outflow and do not change; only `INFLOW` Transactions can be matched (`TRANSACTION_NOT_INFLOW`); Realm isolation.

**The decided basis (verbatim):** „B3. #616 Rücklastschrift, erste Stufe: Hinweis „Miete zurückgebucht, Zuordnung prüfen“ mit Links auf Zuordnungen gleicher IBAN und Betrag. Keine automatische Freigabe, keine MRE-Änderung. Offene Frage: wann der Hinweis endet.“ (Anweisung des Projektinhabers, 2026-12-26)

**Reproduced (Grundsatz 1):** `services/de-backend/src/rent-chargeback.e2e.test.ts`, wired as in `main.ts` against a fake MRE and PostgreSQL. A rent inflow of 800.00 € on 1 May 2027 is matched to May. Then an outflow of 800.00 € on 5 May 2027 in `RENT_BASE` is confirmed, with the same synthetic IBAN as the inflow (set on both before confirming, since a manual Transaction has none). Afterwards `GET /rent-reconciliations/months/2027-05` still answers May with `coverage: "MATCHED"`, `openAmount` 0.00, and no word of the return. The expected hint is `it.fails` in that file; the code PR turns it into `it`.

**As the code stands** (main `80a327f`):

- A reconciliation is created only for an `INFLOW` (`domains/rent-reconciliation/reconciliation.ts`, `TRANSACTION_NOT_INFLOW`). A confirmed `OUTFLOW` in a rent category touches no reconciliation, no coverage read and no suggestion.
- The month overview (§37.8) sums `CONFIRMED` matches per term; it reads no outflow.

**The rule (proposal):**

1. **A returned rent** is a counted `OUTFLOW` Transaction (§37.1's "counted": `CONFIRMED` or `RECONCILED`, not a reversal) with at least one split in a rent category (P4-D3, the categories of rent cash).
2. **Its candidate** is found in two steps (question 2):
   - **matching inflows:** the Realm's counted `INFLOW` Transactions with at least one `CONFIRMED` reconciliation whose **amount equals the return's amount** (the Transactions' totals, `amount`, not their splits: a bank return reverses the whole transfer, whatever categories either side was split into), whose `counterparty_iban_raw` **equals the return's, both not null** (B3: „gleicher IBAN und Betrag“; a return or an inflow without IBAN has no candidate), and whose booking date lies at most 60 days before the return's;
   - **the newest of them:** of the matching inflows only the one with the latest booking date before the return (then the larger id) is the candidate. A tenant who pays the same amount from the same IBAN every month has two or three matching inflows in 60 days, and the bank returns one transfer, almost always the last one; without this step the hint would also stand at every month before, which was not returned.
   - All `CONFIRMED` reconciliations of that inflow carry the hint (one transfer matched to two months: both).
3. **The hint:** each candidate reconciliation carries the hint `RENT_RETURNED` with the return's `transactionId` and booking date, as long as question 1 says it lasts. The hint changes nothing else: status, `matchedAmount`, coverage, open amount and MRE stay.
4. **Where it shows (question 3):**
   - in the month overview (§37.8) per term: `returnHints`, a list of `{ reconciliationId, returnTransactionId, returnBookingDate }`, empty when there is none;
   - in the reconciliation read (§37.1) as `returnHint` (null or the same object);
   - in the cockpit's month view (§37.9) on the term: „Miete zurückgebucht, Zuordnung prüfen“, with a link to each candidate reconciliation and to the return. A new ui-guide line needs the owner's go.
5. **No automatic step:** DE never releases, rejects or splits the reconciliation, and never writes to MRE because of a hint. The user releases by hand (§37.1) and removes the payment from MRE (§37.5) if it was written back.

**Edge cases (proposal):**

- **The usual case, the same rent every month:** the inflows of earlier months match too; only the newest before the return is the candidate (rule 2). If the bank returned an older one, the hint stands at the wrong month and the user finds the right one by the return's date; question 2 has the alternative.
- **A mixed inflow** (1,000.00 € in, split 800.00 € rent and 200.00 € other costs; 1,000.00 € returned): the totals match, so its reconciliation carries the hint, whatever the splits of the return are. A return of 800.00 € alone against that inflow: no candidate (rule 2 compares totals).
- One transfer matched to two months: both reconciliations carry the hint.
- The return is corrected or reversed later: it is no longer counted, so the hint ends.
- The candidate is already `RELEASED`: no hint (only `CONFIRMED` ones).
- A refund of an overpayment, booked as an outflow in a rent category, looks like a return: the hint appears; the user confirms by ending it (question 1).

**Effect on existing clients and tests:** the month overview and the reconciliation read get one field each (additive); the schema snapshots for those answers are re-recorded for that field only. Existing answers without a return are unchanged except for the empty field.

**Tests the implementation needs:** the `it.fails` case as `it`; a return without IBAN and an inflow without IBAN (no hint); the same IBAN and amount in three consecutive months (only the newest carries it); the mixed inflow of 1,000.00 € with 800.00 € rent, returned in full (hint) and returned with 800.00 € (no hint); an amount that differs by a cent (no hint); a return more than 60 days later (no hint); a `RELEASED` candidate (no hint); two candidates; the return corrected (hint gone); the hint's end as question 1 decides; Realm isolation (a return in Realm B gives no hint in Realm A); no MRE request and no write besides the hint (audit count); the cockpit text and links.

**Mutations (each alone, each turns a test red):** the IBAN condition dropped; a missing IBAN accepted; every matching inflow taken, not the newest; the splits compared instead of the totals; the amount compared with a tolerance; the 60 days dropped; `RELEASED` counted; the hint shown in another Realm; the hint changing `coverage`.

**Migration:** none, if the hint is computed on read and ends by question 1's option (a) or (c); one, if it ends by an acknowledgement (question 1 (b)), then the next free number at implementation.

**Release note:** „Bucht die Bank eine Miete zurück, zeigt DE beim Mietmonat den Hinweis „Miete zurückgebucht, Zuordnung prüfen“ mit den passenden Zuordnungen. DE gibt nichts automatisch frei und ändert nichts in MRE.“

**Open questions:**

1. **When does the hint end?** **Proposal:** (a) when the candidate reconciliation is released, or (b) when the user acknowledges it („Zur Kenntnis genommen, Zuordnung bleibt“, stored with time and user, audited), whichever comes first. Needs a migration for (b). **Alternatives:** (c) only when the reconciliation is released (no migration; a refund of an overpayment keeps the hint for good); (d) after a fixed time (no migration; a missed hint disappears silently).
2. **What makes a candidate?** **Proposal:** as B3 says, the same IBAN (both not null) and the same amount, compared as the two Transactions' totals; the inflow at most 60 days before the return; of the matching inflows only the newest before the return. **Alternatives:** (a) when the return has no IBAN, the amount alone (goes beyond B3: more false hints with several tenants paying the same rent, but a manual or imported return without IBAN also gets one); (b) the rent splits of the return compared with `matchedAmount` (a return classified only partly as rent would still find its month; a mixed inflow returned in full would not); (c) every matching inflow, the newest first and the others as further links (the right month is always among them, at the cost of a hint at every earlier month); (d) another window than 60 days.
3. **Where is the hint carried?** **Proposal:** computed on read in §37.8 and §37.1 (no stored hint), with the acknowledgement of question 1 (b) as its own table. **Alternative:** a stored hint row written when the outflow is confirmed (also for a return confirmed before the code exists only by a backfill).
4. **Returns confirmed before the code PR:** **Proposal:** the computed hint covers them too, from the day the code runs. **Alternative:** only returns confirmed afterwards.
5. **The cockpit text and its place:** **Proposal:** on the term in the month view, the text „Miete zurückgebucht, Zuordnung prüfen“ and links „Zuordnung ansehen“ and „Rückbuchung ansehen“; a new ui-guide line (needs the owner's go). **Alternative:** also a count on the start page.

### Decided (Entscheidung des Projektinhabers, 2026-12-27)

„== #636 (B3, Rücklastschrift, VC-X-137): alle fünf wie vorgeschlagen ==
1. Hinweis endet mit Freigabe der Zuordnung oder Kenntnisnahme („Zur Kenntnis genommen, Zuordnung bleibt“, auditiert), was zuerst kommt; Migration für die Kenntnisnahme.
2. Kandidat: gleicher Gesamtbetrag der Überweisung, gleiche IBAN auf beiden Seiten, Eingang höchstens 60 Tage vor der Rückbuchung, nur der jüngste.
3. Hinweis beim Lesen berechnet, nur die Kenntnisnahme gespeichert.
4. Rückbuchungen vor dem Code-PR bekommen den Hinweis auch.
5. Am Termin in der Monatsansicht mit „Zuordnung ansehen“ und „Rückbuchung ansehen“. Go für die ui-guide-Zeile mit dem Text „Miete zurückgebucht, Zuordnung prüfen“.“

Questions 1–5 as proposed. The ui-guide line with the text „Miete zurückgebucht, Zuordnung prüfen“ is added by the code PR (the owner's go is above).

### As implemented (VC-X-137)

1. **Migration 0089** (`0089_rent_return_acknowledgement`): the table `rent_return_acknowledgement` (`id`, `mre_realm_id`, `reconciliation_id`, `return_transaction_id`, `acknowledged_at`, `acknowledged_by`). Both references are composite foreign keys with the Realm (`(reconciliation_id, mre_realm_id)` to the reconciliation, `(return_transaction_id, mre_realm_id)` to the Transaction); for the first, the reconciliation table gains `UNIQUE (id, mre_realm_id)`. One row per pair (`UNIQUE (reconciliation_id, return_transaction_id)`). A trigger refuses every `UPDATE` and `DELETE` (append-only). `down` refuses while a row exists; on an empty table it drops the table, its function and the added key.
2. **The rule** (`domains/rent-reconciliation/return-hint.ts`, pure): rules 1–3 and question 2 as decided. The IBANs are compared as stored (`counterparty_iban_raw`), equal and both not null; the amounts as the Transactions' totals, exactly; the inflow lies on the return's day or up to 60 days before it (the return's own day counts as "before"); of the matching inflows with a `CONFIRMED` reconciliation the newest is the candidate (later booking date, then the larger id). An inflow whose reconciliations are all `RELEASED` is no candidate, so it does not hide an older confirmed one.
3. **The reads** (`infrastructure/postgres/rent-return-hint-store.ts`): three SQL reads per request, in one `REPEATABLE READ READ ONLY` transaction: the asked `CONFIRMED` reconciliations' inflows with an IBAN; the counted outflows with a rent split, an IBAN among those, dated from the earliest of those inflows to 60 days after the latest; the counted inflows with their `CONFIRMED` reconciliations for those IBANs and dates; and the stored acknowledgements of the asked ids. The pure rule decides on that.
4. **Two returns reach one reconciliation:** it carries the newer return's hint (one hint per reconciliation).
5. **Where it shows:** the month overview (§37.8) per item `returnHints`, the hints of the item's own reconciliations, sorted by `reconciliationId`, `[]` when there is none; the single read (§37.1) `returnHint`. The hint object has no code field (rule 3's `RENT_RETURNED`): there is one kind of hint, and its field name says it.
6. **The acknowledgement** (question 1 (b)): `POST /api/v1/rent-reconciliations/{reconciliationId}/acknowledge-return` with the strict body `{ returnTransactionId }` (UUID). Without `If-Match`: it changes nothing of the reconciliation, whose `version` stays. It locks the reconciliation row, recomputes the hint and stores the pair only if the reconciliation carries the hint of exactly that return now, then writes the AuditRecord `RETURN_ACKNOWLEDGED` on the reconciliation (metadata `acknowledgementId`, `returnTransactionId`, `returnBookingDate`). Answers: `200` with the reconciliation read (as `GET`, `returnHint` now `null` or another return's) and its `ETag`; the same pair again: `200`, nothing written; another return or no hint: `409 CONFLICT` with `reason: "NO_RETURN_HINT"`, `returnTransactionId` and the current `returnHint`; an unknown or foreign reconciliation: `404`. No MRE request besides the access check of every request.
7. **Per pair:** an acknowledgement ends the hint of that return only; a later return of the same transfer gives a new hint. The release (§37.1) ends it too, since only `CONFIRMED` reconciliations carry a hint.
8. **Cockpit:** the month view shows on the term „Miete zurückgebucht, Zuordnung prüfen“ with the return's date, „Zuordnung ansehen“ and „Rückbuchung ansehen“ (question 5); the reconciliation's page shows the hint in its details and a section with „Zur Kenntnis genommen, Zuordnung bleibt“, sent only on the click; the release stays in its own section. The backend pin moves to the backend commit of this pull request (189 routes).
9. **Tests:** `domains/rent-reconciliation/return-hint.test.ts` (the rule, 11), `infrastructure/postgres/rent-return-hint-store.test.ts` (against PostgreSQL, 12: three months, no or another IBAN, a cent, 61 days, an outflow outside rent, the mixed inflow, a return split into rent and other costs, a released match, two months then a release, the return reversed, Realm isolation, the acknowledgement with its audit, `NO_RETURN_HINT` and `404`, append-only and the composite keys, `down` refused and `down`/`up`), `rent-chargeback.e2e.test.ts` (the reproduction now `it`: month and single read, `409`, the acknowledgement, audits, MRE requests), the cockpit's `ui/rent/return-hint.test.tsx` and the client contract.
10. **Mutations** (each alone, restored from a copy; each turned a test red): the IBAN condition dropped; a missing IBAN on both sides accepted; every matching inflow taken (the last one); the return's rent splits compared instead of its total; the amount compared with a tolerance of one cent; the 60 days dropped; an inflow after the return accepted; `RELEASED` counted; the Realm filter of the returns dropped; an outflow outside rent counted; the acknowledgement ignored; the older return named; the append-only trigger made ineffective. The rule never touches coverage, so „the hint changing `coverage`“ has no code to mutate; the e2e test checks that the month's coverage stays `MATCHED`. Dropping the SQL condition „inflow IBAN not null“ alone stays green: the rule refuses it as well.


# 38. Rent Match Suggestion

A suggestion may use:

- amount
- booking date
- tenant Party
- MRE Tenant
- rent term
- bank reference
- historical match patterns

Suggestions remain non-authoritative.

---

# 39. Confirm Rent Reconciliation

Confirmation must:

1. validate Transaction
2. validate MRE rent term
3. validate matched amount
4. prevent duplicate matching
5. create reconciliation record
6. preserve actor and timestamp

MRE write-back should be a separate explicit command.

---

# 40. MRE Rent Write-Back

Refined by §37.4 (VC-4-04).

```text
POST /api/v1/rent-reconciliations/{id}/write-back-to-mre
```

Responsibilities:

- verify reconciliation confirmed
- build MRE payment payload
- call supported MRE API
- record MRE response
- ensure idempotency
- mark write-back state
