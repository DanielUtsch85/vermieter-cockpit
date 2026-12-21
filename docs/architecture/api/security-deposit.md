# Security deposits

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§47](#47-security-deposit-api) | Security Deposit API |

---

# 47. Security Deposit API

Decisions P5-D1…D9 of `docs/development/phase-5-plan.md` (ADR-013, ADR-039, BR-DEP-001…008). A `SecurityDeposit` is the landlord-side record of one rental deposit (Kaution) held for one MRE Tenant. Its cash is ledger cash only, linked through splits (P5-D3, VC-5-02); its amounts and state are derived on read (P5-D2, VC-5-03). It never changes MRE (P5-D7).

### Routes (Phase 5)

```text
POST /api/v1/security-deposits                          (VC-5-01, §47.1)
GET  /api/v1/security-deposits                          (VC-5-01, §47.1; derived fields and the state filter VC-5-03, §47.3)
GET  /api/v1/security-deposits/{id}                     (VC-5-01, §47.1; derived fields and cash VC-5-03, §47.3; ?checkMre=true VC-5-04, §47.4)
POST /api/v1/security-deposits/{id}/amend               (VC-5-01, §47.1)
POST /api/v1/security-deposits/{id}/void                (VC-5-01, §47.1; DEPOSIT_HAS_SPLITS VC-5-02, §47.2)
PUT  /api/v1/transactions/{id}/splits                   (securityDepositId: VC-5-02, §47.2; also correct and reverse)
POST /api/v1/security-deposits/{id}/close               (VC-5-04, §47.4)
POST /api/v1/security-deposits/{id}/reopen              (VC-5-04, §47.4)
```

Superseded by the plan: `GET /rental-contract-references/{id}/security-deposit` (no `RentalContractReference`, P5-D1; `GET /security-deposits?mreTenantId=` instead), `link-transaction` and `return` (the split is the link, P5-D3), and `reconcile-with-mre` (a comparison read, P5-D7). The plan's `PATCH` is this API's amend command (as §41.1).

## 47.1 Create, read, list, amend, void (VC-5-01, implemented: migration 0037)

- **Domain owner:** Security Deposit. **Authorization:** as §19.1. The deposit, its holding account and its MRE Tenant belong to the caller's Realm. Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`).
- **Status (P5-D2):** `ACTIVE` → `VOID` (here; final). `ACTIVE` ⇄ `CLOSED` comes with VC-5-04.
- **Fixed after creation:** Realm, `mreTenantId`. A deposit recorded for the wrong Tenant is voided and recorded again.
- **Response:**
  - `securityDepositId`, `mreRealmId`, `status`;
  - `mreTenantId`;
  - `expectedAmount` (Money as §31), `expectedAmountSource`: `REQUEST` or `MRE_GUARANTY` (where the value came from on create; an amend sets `REQUEST`);
  - `holdingFinancialAccountId` (or `null`), `interestBearing`, `notes`;
  - `voidedAt`, `voidReason` (`null` unless `VOID`);
  - `createdAt`, `version`.
  - The derived amounts, `state` and `flags` (P5-D2) come with VC-5-03; VC-5-01 answers without them.
  - Single-deposit responses carry `ETag: "<version>"` (§16.1).

### `POST /api/v1/security-deposits`

- **Body** (strict; unknown keys `400`):
  - `mreTenantId` (required): an MRE id, `^[0-9a-f]{24}$` as §20.1;
  - `expectedAmount` (Money as §31, optional): **> 0** (`400 NOT_POSITIVE` for zero; a negative amount is §31's `NEGATIVE_AMOUNT`), EUR. Without it, the default from MRE below;
  - `holdingFinancialAccountId` (UUID, optional);
  - `interestBearing` (boolean, optional, default `true`, P5-D5);
  - `notes` (optional, trimmed, ≤ 2000).
  - Data-model §26's `tenantPartyIds`, `payerPartyId`, `sourceIban`, `destinationIban`, `documentIds`, `receivedAmount`, `returnedAmount` and `outstandingAmount` are unknown keys: dropped or derived (P5-D1, P5-D2).
- **Order of checks:**
  1. `400`;
  2. the holding account: unknown or foreign → `404` (`details.financialAccountId`); not `accountType = SECURITY_DEPOSIT` → `422 NOT_A_SECURITY_DEPOSIT_ACCOUNT` with `details.accountType` (P5-D4). A `CLOSED` account is allowed: it may still hold the cash it held;
  3. a deposit of the Tenant that is not `VOID` exists → `409 CONFLICT` with `reason = "DEPOSIT_EXISTS"` and `details.securityDepositId` (P5-D1);
  4. **the MRE Tenant**, read live with the caller's token, outside any database transaction (P5-D9):
     - read through `GET /tenants` (the Realm's list, as the Party external references do, §20.1), and the Tenant picked by `_id`. **Not** through `GET /tenants/:id`: at the baseline `479d0ad` that route answers `500` for an unknown or malformed id (`toOccupantData(null)` throws, `ObjectId(...)` throws), so a missing Tenant would read as an MRE outage;
     - the Tenant not in the list → `404 NOT_FOUND` with `details.externalId` (`MreTenantNotFoundError`, #100, P5-D1);
     - MRE refuses the token → `401`, refuses the caller → `403`, as every MRE call;
     - MRE unavailable, or an unexpected answer → `503 EXTERNAL_SYSTEM_ERROR`. Nothing is written;
  5. without `expectedAmount`: MRE's `guaranty`, rounded half-up to the cent once at the client (P5-D9), when it is > 0. MRE's default `0`, or a missing value, is `422 EXPECTED_AMOUNT_REQUIRED` (P5-D1).
- **Where the MRE read sits:** checks 2 and 3 are read first in one snapshot, so a request DE refuses anyway never calls MRE. The write transaction repeats them under its locks.
- **Success:** `201` with the deposit (`status = ACTIVE`, `version = 1`); AuditRecord `CREATED` with the Tenant id, `expectedAmount`, `expectedAmountSource`, the holding account and `interestBearing`. Only the Tenant's id and the amount are kept: the client parses the list to `_id`, `guaranty` and `guarantyPayback` and drops the rest; nothing of the Tenant's name or contacts is stored or logged (mre-integration §20.1).
- **Idempotency (§15):** `Idempotency-Key` with scope `security-deposit.create`, fingerprint of the normalized body. A replay answers `201` with the recorded body and `Idempotent-Replayed: true`, without an MRE call; the same key with another payload is `409`.

### `POST /api/v1/security-deposits/{securityDepositId}/amend`

- **Body:** the fields to change, at least one; `null` clears an optional field. Amendable: `expectedAmount` (> 0, not `null`), `holdingFinancialAccountId`, `interestBearing`, `notes`. `mreTenantId` is `400` with code `NOT_AMENDABLE`.
- **Order of checks:**
  1. `400`;
  2. unknown or foreign → `404`;
  3. not `ACTIVE` → `409 CONFLICT` with `reason = "DEPOSIT_NOT_ACTIVE"` and `details.status` (P5-D2: amend while `ACTIVE`; VC-5-04 lets a `CLOSED` deposit amend its `notes` only);
  4. a newly named holding account: as on create (`404`, `422 NOT_A_SECURITY_DEPOSIT_ACCOUNT`);
  5. values equal to the current ones → `200` no-op without a new version or AuditRecord, answered regardless of `If-Match`;
  6. `If-Match` → `412`.
- **Success:** `200` with the deposit (`version` + 1); AuditRecord `AMENDED` with each changed field's old and new value. Amend never calls MRE.

### `POST /api/v1/security-deposits/{securityDepositId}/void`

- **Body:** `{ "reason": "..." }` (required, trimmed, 1–500).
- **Success:** `200` with the deposit (`status = VOID`, `voidedAt`, `voidReason`, `version` + 1); AuditRecord `VOIDED` with the reason. A `VOID` deposit no longer blocks a new one for the Tenant.
- Voiding a `VOID` deposit is a `200` no-op keeping the first reason and time, answered regardless of `If-Match`.
- A `CLOSED` one (VC-5-04) is `409 CONFLICT` with `reason = "DEPOSIT_CLOSED"`.
- While a split references the deposit (from VC-5-02; before it, none can), void is `409 CONFLICT` with `reason = "DEPOSIT_HAS_SPLITS"` and `details.transactionIds`, a reversal's splits included (as `LOAN_HAS_SPLITS`, §41.1).
- `If-Match` as §16.1.

### Reads

- `GET /security-deposits/{securityDepositId}`: one deposit with `ETag`.
- `GET /security-deposits`: `{ items, page, pageSize, total }` (§11), newest `createdAt` first, then `securityDepositId`; count and page in one snapshot.
  - Filters, optional and combined with AND: `status` (a comma-separated list), `mreTenantId`, `holdingFinancialAccountId`. `state` comes with VC-5-03 (§47.3).
  - `page` from 1, `pageSize` 1–200 (default 50); unknown parameters are `400`. An unknown or foreign filter id is an empty page, not `404` (§30.1).
- Reads never call MRE (the comparison is VC-5-04's `?checkMre=true`).

### In the database (VC-5-01)

- **`security_deposit`:**
  - `id uuid`, `mre_realm_id text`, `status text` in (`ACTIVE`, `CLOSED`, `VOID`); `CLOSED` is reached only from VC-5-04;
  - `mre_tenant_id text` (`^[0-9a-f]{24}$`);
  - `expected_amount numeric` (scale ≤ 2, > 0, < 1e18) and `currency text = 'EUR'`; `expected_amount_source text` in (`REQUEST`, `MRE_GUARANTY`);
  - `holding_financial_account_id uuid` with a composite foreign key `(holding_financial_account_id, mre_realm_id)` to `financial_account`;
  - `interest_bearing boolean NOT NULL`, `notes text` (≤ 2000);
  - `voided_at`, `voided_by`, `void_reason` (1–500): set exactly with `VOID` (CHECK);
  - `created_at`, `created_by`, `version`.
- **Partial unique index** `(mre_realm_id, mre_tenant_id) WHERE status <> 'VOID'`. Two concurrent creates for one Tenant cannot both commit; the repository answers the loser `DEPOSIT_EXISTS` (`ON CONFLICT … DO NOTHING` and a re-read).
- **`security_deposit_holding_account`** (before insert, and before update of `holding_financial_account_id` to another non-null value): the account's `account_type` is `SECURITY_DEPOSIT`, read `FOR SHARE`. No route changes an account's type (§16), but nothing in the database forbids it yet; so the migration adds `financial_account_type_held` (before update of `account_type` on `financial_account`), which refuses a change while a deposit that is not `VOID` names the account. The check at write time then stays true.
- **`security_deposit_frozen`** (before update): Realm, `mre_tenant_id`, `currency`, `created_at` and `created_by` are fixed; the amendable fields change only while `ACTIVE`, each change with `version` + 1; the status steps are `ACTIVE` → `VOID` here (VC-5-04 adds close and reopen), with `version` + 1; `VOID` is final; P3-D8's no-op `UPDATE … SET version = version` passes. Only inserted `ACTIVE` with `version = 1`; never deleted.
- Not in the database: the MRE check and default (P5-D1), the order of checks, the reads.

### Concurrency (RC and RR, each with a counter-check)

- **Two creates for one Tenant:** the partial unique index; the loser answers `DEPOSIT_EXISTS`. Counter-check: the index dropped lets both commit.
- **Void against amend:** they serialise on the deposit row (`FOR UPDATE`); the one that waited sees `VOID` (`DEPOSIT_NOT_ACTIVE`) or a new version (`412`) under RC, or fails to serialise (`40001`) under RR.
- **Void and a new create for the Tenant:** a create that waited on the index sees the void committed and succeeds; without the void it answers `DEPOSIT_EXISTS`.

### Tests (VC-5-01)

- **Domain:** the body rules; the default from `guaranty` (a float such as `2999.995` rounded half-up once, `0` and a missing value refused); the amend no-op; the void no-op.
- **Repository:** Realm isolation (a foreign holding account is `404`); `NOT_A_SECURITY_DEPOSIT_ACCOUNT`; `DEPOSIT_EXISTS` and a new deposit after a void; amend with `412`; the AuditRecords `CREATED`, `AMENDED`, `VOIDED`.
- **Schema past the repository**, each with a counter-check: every CHECK; the frozen fields and status steps; `DELETE`; the holding-account guard; the unique index.
- **Concurrency** as above, under RC and RR.
- **MRE client:** the Tenant read from the list, parsed to `_id`, `guaranty` and `guarantyPayback` (each a number or `null`; `guaranty` `0` → `null`, a missing `guarantyPayback` → `null`, P5-D7). The fake MRE's Tenants gain the two fields. `mre.contract.test.ts` pins against the baseline: a Tenant with a `guaranty`, one with MRE's default `0`, and `guarantyPayback` missing until set.
- **API:** every `400` code above; the error mapping (`404 NOT_FOUND` for an unknown Tenant, `422 EXPECTED_AMOUNT_REQUIRED`, `503 EXTERNAL_SYSTEM_ERROR`, nothing written on any of them, end to end against the fake MRE); a refusal and an idempotent replay without an MRE call; amend and void no-ops, `412`; the list filters and order; Realm isolation end to end.

## 47.2 `securityDepositId` on splits (VC-5-02, implemented: migration 0038)

Decisions P5-D3, P5-D5 and P5-D6. The split is the deposit's link to cash, as `loanId` is a Loan's (§41.5). There is no `link-transaction` or `return` command. A receipt, a repayment and an interest credit are each a `TransactionSplit` that carries the deposit's `securityDepositId`. What they add up to is derived on read (P5-D2, VC-5-03).

### `securityDepositId` on a split

`PUT /api/v1/transactions/{id}/splits` (§33.2) accepts `securityDepositId` on a split, lifting its `NOT_SUPPORTED`. `correct` accepts it in `replacement.splits` (§35.2), and a reversal mirrors it (below). Every split in a response carries `securityDepositId` (`null` without one), as do the Transaction reads (§30).

- **Rules for a split with `securityDepositId`:**
  - **The deposit:** of the caller's Realm, else `404 NOT_FOUND` with `details.securityDepositId`, for the first such split in position order. It must not be `VOID`, else `409 CONFLICT` with `reason = "DEPOSIT_NOT_ACTIVE"` and `details.securityDepositId` and `details.status`. This is §47.1's code, as `LOAN_NOT_ACTIVE` serves both a Loan's amend and its splits (§41.1, §41.5): one family of deposit codes (`DEPOSIT_NOT_ACTIVE`, `DEPOSIT_CLOSED`) for amend, void and split (review on #132). VC-5-04 adds `409 DEPOSIT_CLOSED` for a `CLOSED` deposit right after this check (P5-D8); until then no deposit can be `CLOSED` (0037).
  - **The category and the direction** (P5-D3, P5-D5):
    - `SECURITY_DEPOSIT` on an `INFLOW` is a **receipt**;
    - `SECURITY_DEPOSIT` on an `OUTFLOW` is a **repayment**;
    - `SECURITY_DEPOSIT_INTEREST` (new, below) is only allowed on an `INFLOW`; it is an **interest credit**.
    - Any other category is `422 INVALID_SECURITY_DEPOSIT_SPLIT` with `details.position` and `details.reason = "CATEGORY"`. `SECURITY_DEPOSIT_INTEREST` on an `OUTFLOW` is the same with `details.reason = "DIRECTION"`.
    - A **reversal** is exempt from the direction rule, as in §41.5: it has the opposite direction, mirrors its original's splits (§35.3, 0014) and never counts.
  - **Not with a PropertyReference or a Loan:** a deposit is not a property's income or cost (BR-DEP-001), so it is never attributed to one; and a split names at most one thing its cash belongs to. A split with `securityDepositId` and `propertyReferenceId` or `loanId` is `400`, code `NOT_ALLOWED_WITH_SECURITY_DEPOSIT` at `splits.<i>.propertyReferenceId` or `splits.<i>.loanId`.
  - A `SECURITY_DEPOSIT` or `SECURITY_DEPOSIT_INTEREST` split **without** `securityDepositId` stays allowed. It counts for no deposit, and it is still not rent (P5-D6).
  - **Several deposits in one Transaction** are allowed, e.g. a pooled account's interest credit split across its deposits by the user (P5-D5), or one transfer for two leases.
  - **A mixed transfer** (BR-DEP-006), such as the first month's rent plus the deposit, is two or more splits: `RENT_BASE` (and the advance) for the rent, `SECURITY_DEPOSIT` with `securityDepositId` for the deposit. Rent reconciliation sees only the rent splits (P4-D3).
- **Order of checks** (§33.2's and §41.5's, extended):
  1. `400`, `NOT_ALLOWED_WITH_SECURITY_DEPOSIT` among them;
  2. Transaction `404`; `409 TRANSACTION_FROZEN`; `409 SPLIT_SUM_MISMATCH`; `412`; `UNKNOWN_CATEGORY`; PropertyReference `404`, all unchanged;
  3. the Loan checks of §41.5 and §41.7, unchanged;
  4. deposit `404` → `422 INVALID_SECURITY_DEPOSIT_SPLIT` (`CATEGORY`, then `DIRECTION`) → `409 DEPOSIT_NOT_ACTIVE`, each for the first split in position order.
- **Same set again** (§33.2's no-op): `securityDepositId` is part of the comparison. Changing only a split's `securityDepositId` is a change: it gets a new version and the AuditRecord `SPLITS_REPLACED`, and it is refused once the Transaction is frozen.
- **Confirm (§34):** unchanged. A confirmed Transaction's splits, `securityDepositId` included, are frozen (0009). A forgotten or wrong link is fixed by `correct`, whose replacement carries the right splits.

### The category `SECURITY_DEPOSIT_INTEREST`

- Seeded by the migration: code `SECURITY_DEPOSIT_INTEREST`, name `Kautionszinsen`, `category_type = SECURITY_DEPOSIT`, active. It is listed by §36's reads like any other.
- Its type is never `INCOME`, as `SECURITY_DEPOSIT`'s is not (0008, P5-D6): the interest belongs to the tenant and is repaid with the deposit. Its tax meaning is Phase 7's (`VERIFY`, verification-checklist).

### Corrections of deposit cash

- **Reversal** (`correct` and `reverse`, §35.3, §35.9): its splits mirror the original's `securityDepositId` together with category, PropertyReference, `loanId` and amount. 0014's comparison gains `security_deposit_id`, so a reversal cannot drop or change it, and each deposit's history stays complete.
- **Replacement:** its splits follow the rules above, whether copied from the original (§35.2) or given in the request. A copied split whose deposit has become `VOID` is refused like any other (`409 DEPOSIT_NOT_ACTIVE`); the client then sends the replacement's splits. (A deposit with splits cannot be voided, below, so a copied split never meets a `VOID` deposit; the refusal is defence in depth.)

### What counts

A deposit's cash is the splits with its `securityDepositId` on **current** Transactions: `CONFIRMED` or `RECONCILED`, and not a reversal (§35.3), by booking date. A correction replaces them through the replacement's splits. Unconfirmed Transactions do not count. VC-5-03's derived amounts (`received`, `interestCredited`, `returned`, `held`) are built on exactly this rule, per category and direction as above.

### Void (§47.1, now with splits)

- `POST /security-deposits/{id}/void` on a deposit that any split references, a reversal's included and whatever its Transaction's status, is `409 CONFLICT` with `reason = "DEPOSIT_HAS_SPLITS"` and `details.transactionIds` (unique, sorted). This is §47.1's refusal, which VC-5-01 could not reach yet. Its place in §47.1's order is unchanged: after the no-op and `DEPOSIT_CLOSED`, before `412`.
- The splits are read after the deposit's lock, so a void and a split write serialise on the deposit row (below).

### Concurrency and locks (P5-D9)

- **Lock order Transaction → SecurityDeposit**, as Transaction → Loan in §41.5. `securityDepositId` is written through the ledger's own path (`PUT …/splits`, `correct`, `reverse`), which locks the Transaction first (§34.2, §35.5). After that lock, the repository locks the split set's Loans in id order (§41.5) and then its deposits `FOR UPDATE` in id order, and checks them. `correct` and `reverse` lock every deposit they write in one id-ordered step: the original's, which the reversal mirrors, and the replacement's. Past the repository the split guard **writes** the deposit row (P3-D8's no-op), so a stale `void` under REPEATABLE READ fails to serialise (`40001`) instead of passing a share lock.
- **Deposit writers never lock a Transaction or a Loan:** amend and void (and VC-5-04's close and reopen) lock only the deposit row and read splits. Loan writers never lock a deposit. No cycle can arise.
- **Void against a split write:** they serialise on the deposit row. Whichever comes second sees the other's result under READ COMMITTED (the void is refused with `DEPOSIT_HAS_SPLITS`, or the split with `DEPOSIT_NOT_ACTIVE`), or fails to serialise under REPEATABLE READ.
- **The import path writes no splits** (§32), so it never reaches a deposit row.

### In the database (VC-5-02)

- **`transaction_split.security_deposit_id`:**
  - `uuid`, with a composite foreign key `(security_deposit_id, mre_realm_id)` to `security_deposit (id, mre_realm_id)` (0037's `security_deposit_realm_key`), so a split never names another Realm's deposit;
  - an index on `security_deposit_id`;
  - `CHECK (security_deposit_id IS NULL OR (property_reference_id IS NULL AND loan_id IS NULL))`.
- **The seed** of `SECURITY_DEPOSIT_INTEREST` (above); `down` removes it only while no split uses it.
- **`transaction_split_security_deposit` trigger** (before insert or update, only for a split with `security_deposit_id`):
  - it writes the deposit row with P3-D8's no-op, `RETURNING status`, and refuses a `VOID` deposit (0037's frozen trigger lets the no-op pass, also on a `VOID` row);
  - it refuses a category other than `SECURITY_DEPOSIT` and `SECURITY_DEPOSIT_INTEREST`;
  - it refuses `SECURITY_DEPOSIT_INTEREST` on a Transaction that is not `INFLOW`, unless the Transaction's `correction_role` is `REVERSAL`.
  - **Trigger order (review on #67):** BEFORE triggers fire in name order, so it fires after `transaction_split_frozen` and after `transaction_split_loan`. Past the repository the Transaction row is written first, then the Loan rows, then the deposit rows, and raw writers keep P5-D9's order. A test checks the order in `pg_trigger`.
- **`security_deposit_void_unreferenced`** (before update of `security_deposit`, `WHEN (OLD.status <> 'VOID' AND NEW.status = 'VOID')`): a step to `VOID` is refused while a split references the deposit, a reversal's included.
- **0014's mirror** compares `(category, PropertyReference, loan_id, security_deposit_id, amount, currency)`.
- Not in the database: the order of checks (the API) and what counts (a read, VC-5-03).

### Tests (VC-5-02)

- **API:**
  - every `400` (`NOT_ALLOWED_WITH_SECURITY_DEPOSIT` with a PropertyReference and with a Loan, a malformed `securityDepositId`);
  - the error mapping (`404` deposit, `INVALID_SECURITY_DEPOSIT_SPLIT` with both reasons, `DEPOSIT_NOT_ACTIVE`, `DEPOSIT_HAS_SPLITS` on void);
  - `securityDepositId` in the split responses and in `GET /transactions/{id}`.
- **Repository:**
  - the order of checks, including a set with a Loan split and a deposit split;
  - a receipt, a repayment and an interest credit; interest on an `OUTFLOW` refused;
  - several deposits in one set; a mixed rent-and-deposit transfer;
  - the same set again as a no-op, and a changed `securityDepositId` as a change;
  - Realm isolation;
  - void refused with splits, and allowed once none references the deposit.
- **Corrections:**
  - `correct` of a receipt: the copied splits, the replacement's own splits with another deposit or without one, interest on a replacement that is not `INFLOW`;
  - `reverse` of a receipt and of a repayment (the reversal's opposite direction is allowed);
  - which splits count before and after each, by the rule above.
- **Concurrency**, RC and RR, each with a counter-check:
  - a split write against a void of the deposit, both orders: RC sees the other's result; RR past the repository `40001`;
  - two split writes with two deposits in opposite position order: no deadlock, because of the id order;
  - a split set with a Loan and a deposit against a void of each.
- **Schema past the repository**, each with a counter-check:
  - a split with `security_deposit_id` of another Realm;
  - one on a `VOID` deposit;
  - one with another category, and `SECURITY_DEPOSIT_INTEREST` on an `OUTFLOW` that is not a reversal;
  - an `OUTFLOW` reversal mirroring an interest credit, which is allowed;
  - `security_deposit_id` with `property_reference_id`, and with `loan_id`;
  - a reversal whose splits drop or change `security_deposit_id`;
  - a `VOID` step of a deposit with splits;
  - the trigger order in `pg_trigger`.
- **Rent separation (P5-D6), carried into ACC5 (VC-5-05):** a deposit split is not rent cash; a deposit-only Transaction is `422 NO_RENT_CASH` on a manual match; the mixed transfer's suggestion covers only its rent splits.

## 47.3 Derived amounts, state and flags (VC-5-03, implemented)

Decisions P5-D2 and P5-D4. A deposit's figures are never stored. Every read derives them from the cash that counts (§47.2), so a correction of a receipt moves them at once and nothing can drift.

### The cash that counts

The splits with the deposit's `securityDepositId` on **current** Transactions: `CONFIRMED` or `RECONCILED`, and not a reversal (§35.3). Each is one of:

| Kind | Category | Direction |
|---|---|---|
| `RECEIPT` | `SECURITY_DEPOSIT` | `INFLOW` |
| `REPAYMENT` | `SECURITY_DEPOSIT` | `OUTFLOW` |
| `INTEREST` | `SECURITY_DEPOSIT_INTEREST` | `INFLOW` |

Unconfirmed Transactions (`IMPORTED`, `UNREVIEWED`, `CLASSIFIED`) and `IGNORED` ones do not count; a deposit's figures change only when cash is confirmed. A corrected original (`CORRECTED`) and its reversal both drop out; its replacement counts by its own splits.

### The derived amounts (Money, EUR, exact)

- `received` = Σ `RECEIPT`;
- `interestCredited` = Σ `INTEREST`;
- `returned` = Σ `REPAYMENT`;
- `outstanding` = max(`expectedAmount` − `received`, 0); interest never reduces it (P5-D5);
- `held` = `received` + `interestCredited` − `returned`. It is **signed**: a negative `held` shows that more was repaid than was ever held (with the flag below). It is never clamped, so the books can be read off it.

### `state` (derived, P5-D2), the first that applies

1. `CLOSED`: the stored status is `CLOSED` (VC-5-04; until then never);
2. `RETURNED`: `returned` > 0 and `held` ≤ 0;
3. `PARTIALLY_RETURNED`: `returned` > 0;
4. `RECEIVED`: `outstanding` = 0 and `received` > 0;
5. `PARTIALLY_RECEIVED`: `received` > 0;
6. `EXPECTED`.

A `VOID` deposit has no splits (§47.2's void guard), so its state is `EXPECTED`; clients show its `status`. A refinement of P5-D2: P5-D2 says `held` = 0 for `RETURNED`; a negative `held` (more repaid than held) is `RETURNED` too, with `RETURNED_EXCEEDS_HELD`, rather than `PARTIALLY_RETURNED`, which would suggest money is still held.

### `flags` (shown, never refused, P5-D2, P5-D4)

A list, in this order, possibly empty; each `{ code, details }`:

- `RECEIVED_EXCEEDS_EXPECTED`: `received` > `expectedAmount`; `details.excess` (Money). Typically a mistyped expectation or a payment meant as rent.
- `RETURNED_EXCEEDS_HELD`: `held` < 0; `details.excess` (Money, positive).
- `RECEIVED_OUTSIDE_HOLDING_ACCOUNT`: a holding account is set and a counted `RECEIPT` lies on a Transaction of another FinancialAccount; `details.transactionIds` (booking-date order, then id, unique). The cash was moved by hand, or the tenant paid to the Girokonto (P5-D4). Without a holding account there is no such flag; interest and repayments are not checked.

### Response (every deposit response: create, read, list, amend, void)

§47.1's fields, plus:

- `received`, `interestCredited`, `returned`, `outstanding`, `held` (Money);
- `state`, `flags`.

`GET /security-deposits/{id}` (only the single read) adds `cash`: the counted splits in booking-date order, then Transaction id and position, each `{ transactionId, bookingDate, financialAccountId, kind, amount }`. It shows the instalments (§ 551 Abs. 2 BGB) and lets a client find the Transaction behind a flag. The list leaves it out.

A new deposit answers zeros, `EXPECTED` and no flags. Amend and void answer the figures read in their own transaction after the write.

### List filter

`GET /security-deposits` gains `state` (a comma-separated list of the six values, any of them), combined with the other filters by AND. It is applied before paging, so `total` counts the deposits in those states. Order and paging are unchanged (§47.1). The figures are computed in the same `REPEATABLE READ READ ONLY` snapshot as the page (§47.1), so a page never mixes states of two moments.

### Not in VC-5-03

- `heldAtClosing` and `HELD_CHANGED_AFTER_CLOSING` (VC-5-04, P5-D8);
- the MRE comparison (`checkMre`, VC-5-04, P5-D7);
- an `asOf` date: the figures are as of now, all counted cash included. VC-5-04's closing checks use the same sums, restricted to a booking date.

### Concurrency

Reads only, in one snapshot. A split write or a correction that commits meanwhile is seen by the next read. No lock is taken.

### Tests (VC-5-03)

- **Domain:** the sums, `outstanding` and `held` (also negative), each `state` in its order (including `RETURNED` with a negative `held`), each flag and its details, `RECEIVED_OUTSIDE_HOLDING_ACCOUNT` without a holding account, interest not reducing `outstanding`.
- **Repository:**
  - three instalments, one per month: `PARTIALLY_RECEIVED`, then `RECEIVED`; `cash` in booking-date order;
  - only current Transactions count: an unconfirmed receipt does not, a confirmed one does; a correction of a receipt moves `received` to the replacement's amount, a reversal alone removes it;
  - interest credited adds to `held`, not to `received`;
  - a partial and a full repayment: `PARTIALLY_RETURNED`, `RETURNED`; more repaid than held: `RETURNED` with `RETURNED_EXCEEDS_HELD`;
  - a receipt on another account than the holding account flags it, a receipt on the holding account does not;
  - the list filter by `state` with `total`, combined with `status` and `mreTenantId`; Realm isolation.
- **API:** the new fields on every response; `cash` only on the single read; `state` in the list query (`400` for an unknown value).
- **End to end:** the instalments and a mixed first transfer through the HTTP API, then the deposit read; a counter-check that counts unconfirmed Transactions too turns it red.

## 47.4 Closing, reopening and the MRE comparison (VC-5-04, implemented)

Decisions P5-D7 and P5-D8. A deposit ends by `close`: returned in full, a part (or all) retained against claims, or for another reason. A wrong closing is undone by `reopen`, never by a void. MRE's `guaranty` and `guarantyPayback` are compared on demand and never written.

- **Domain owner:** Security Deposit. **Authorization:** as §47.1.
- **Status:** `ACTIVE` → `CLOSED` (close), `CLOSED` → `ACTIVE` (reopen), `ACTIVE` → `VOID` (§47.1). A `CLOSED` deposit is never voided (`409 DEPOSIT_CLOSED`, §47.1).

### `POST /api/v1/security-deposits/{id}/close`

- **Body** (strict):
  - `closingDate` (business date, required): the last day whose cash belongs to the deposit;
  - `reason` (`RETURNED` | `RETAINED` | `OTHER`, required);
  - `closingNote` (trimmed, 1–500): required for `RETAINED` and `OTHER` (`400 REQUIRED`), optional for `RETURNED`. It names the claims a retained part covers (unpaid rent, damage) or the other reason.
- **Order of checks:**
  1. `400`;
  2. deposit unknown or foreign → `404` (`details.securityDepositId`);
  3. the deposit `CLOSED` with exactly these values → `200` no-op (below); `CLOSED` with others, or `VOID` → `409 CONFLICT` with `reason = "DEPOSIT_NOT_ACTIVE"` and `details.status`;
  4. a split with this deposit's id on a Transaction booked **after** `closingDate` that counts or is open → `409 CONFLICT` with `reason = "CASH_AFTER_CLOSING_DATE"` and `details.transactionIds` (booking-date order). As §41.7's check 6: current Transactions (`CONFIRMED`, `RECONCILED`, not a reversal) and open ones (`IMPORTED`, `UNREVIEWED`, `CLASSIFIED`, `IGNORED`); a `CORRECTED` original and its reversal do not;
  5. an **open** split with this deposit's id, on or before `closingDate` → `409 CONFLICT` with `reason = "UNCONFIRMED_CASH"` and `details.transactionIds`. Its confirmation would change `held` behind the closing; the user confirms it (or removes the link) first; an `IGNORED` one can be neither confirmed nor re-split, so the user restores it, removes the link and ignores it again. (A refinement of P5-D8, which speaks of counted cash only.)
  6. by `reason`, on `held` as §47.3 derives it (all counted cash, none lies after `closingDate` by check 4):
     - `RETURNED`: `held` > 0 → `409 CONFLICT` with `reason = "DEPOSIT_STILL_HELD"` and `details.held` (signed Money). A negative `held` (more repaid than held, §47.3's `RETURNED` with `RETURNED_EXCEEDS_HELD`) closes as `RETURNED` (review on #136);
     - `RETAINED`: `held` ≤ 0 → `409 CONFLICT` with `reason = "NOTHING_RETAINED"` and `details.held`;
     - `OTHER`: any `held`;
  7. `If-Match` → `412`.
- **Success:** `200` with the deposit (`status = CLOSED`, `state = CLOSED`, `closing` below, `version` + 1). AuditRecord `CLOSED` with the values and `heldAtClosing`.
  - A repeat with the same values (`closingDate`, `reason`, `closingNote`) is a `200` no-op without a new version or AuditRecord, answered regardless of `If-Match`.
- **`closing`** on every deposit response: `{ closingDate, reason, closingNote, heldAtClosing, retainedAmount }`, or `null` while not `CLOSED`.
  - `heldAtClosing` (Money, signed) is `held` at the moment of closing, **stored** with the closing for the comparison below;
  - `retainedAmount` = max(`heldAtClosing`, 0) for `RETAINED` and `OTHER`, 0 for `RETURNED`: never negative, since nothing is kept when more was repaid than held (review on #136). It stays deposit cash in DE; whether and when it becomes income is Phase 7's (`VERIFY`, P5-D6).
- **Locks (P5-D9):** the deposit `FOR UPDATE`, then its splits and their Transactions are read. No Transaction is locked: deposit writers never do. A split write locks the deposit after its Transaction (§47.2), so a close and a split write serialise on the deposit row.

### `POST /api/v1/security-deposits/{id}/reopen`

- **Body:** empty or `{}` (strict). `If-Match` as everywhere.
- **Order:** `404` → `ACTIVE` → `200` no-op → `VOID` → `409 CONFLICT` with `reason = "DEPOSIT_NOT_CLOSED"` and `details.status` → `412`.
- **Success:** `200` with the deposit `ACTIVE`, `closing = null`, `version` + 1. AuditRecord `REOPENED` that keeps the cleared `closingDate`, `reason`, `closingNote` and `heldAtClosing`.
- Cash found after a closing is linked in between; then the deposit is closed again, through every check above.

### Effects of `CLOSED`

- **Splits (§47.2):** a split with the deposit's id is refused while it is `CLOSED`, **whatever the booking date**: `409 CONFLICT` with `reason = "DEPOSIT_CLOSED"` and `details.securityDepositId`, right after §47.2's `DEPOSIT_NOT_ACTIVE` check. A closing is a cut, not a date filter (review on #123). Exempt, so that a wrong amount is never locked in:
  - a **reversal**: it mirrors its original (0014);
  - a **replacement** whose original has a split with the same deposit: it may keep the link, with any amount (`correct`, §35.2).
  - A late statement is linked after a `reopen`.
- **`HELD_CHANGED_AFTER_CLOSING`** (a flag, §47.3's list, after the others): the deposit is `CLOSED` and the current `held` differs from `heldAtClosing`; `details.heldAtClosing`, `details.held`. A correction after the closing shows here and is never refused. A `RETURNED` deposit with the flag reads "returned, but the books now say otherwise"; the user corrects the cash, or reopens and closes again.
- **Amend (§47.1):** only `notes` may change while `CLOSED`; any other field → `409 DEPOSIT_NOT_ACTIVE` (`details.status = CLOSED`). `closingDate`, `reason` and `closingNote` change only through `reopen` and `close`, so their checks always run.
- **Void:** refused (`DEPOSIT_CLOSED`, §47.1, unchanged).
- **`state`:** `CLOSED` (§47.3).

### `GET /api/v1/security-deposits/{id}?checkMre=true` (P5-D7)

- **Query:** `checkMre` (`true` | `false`, default `false`; anything else `400`). The list has no `checkMre`.
- **Order:** the deposit and its figures are read in one snapshot first (§47.3); then MRE's Tenant list is read with the caller's token, outside any database transaction (as §47.1's create). Nothing is written.
- **Response** adds `mre`:
  - `{ guaranty, guarantyPayback }`, each Money (half-up to the cent once, P5-D9) or `null` (`guaranty` `0` and a missing `guarantyPayback` read as `null`, as §47.1's client);
  - `null` when MRE cannot be asked or no longer has the Tenant.
- **Flags** (after the others):
  - `EXPECTED_DIFFERS_FROM_MRE`: `guaranty` is not `null` and ≠ `expectedAmount`; `details.guaranty`, `details.expectedAmount`;
  - `RETURNED_DIFFERS_FROM_MRE`: the deposit is `CLOSED`, `guarantyPayback` is not `null` and ≠ `returned`; `details.guarantyPayback`, `details.returned`. A value is needed on both sides; a missing one raises no flag. `returned` includes interest repaid with the deposit (P5-D5): `guarantyPayback` is what the tenant got back, so a landlord who enters only the deposit sees the flag, which is meant (the flag shows, it never refuses);
  - `MRE_UNAVAILABLE`: MRE timed out or answered `5xx` (`mre = null`, never an error: the DE side stays readable, BR-MRE-004);
  - `MRE_TENANT_NOT_FOUND`: the Tenant is no longer in the Realm's list (`mre = null`).
- MRE refusing the caller (`401`/`403`) is answered as §47.1's create does: the caller has no business reading MRE's values.
- Without `checkMre` the response has no `mre` key and no MRE flag, and MRE is not asked.

### In the database (migration 0039)

- **`security_deposit` gains:**
  - `closing_date date`, `closing_reason text` in (`RETURNED`, `RETAINED`, `OTHER`), `closing_note text` (1–500), `held_at_closing numeric` (scale ≤ 2);
  - CHECKs: `(status = 'CLOSED') = (closing_date IS NOT NULL)`, the same for `closing_reason` and `held_at_closing`; `closing_reason = 'RETURNED'` → `held_at_closing <= 0`; `closing_reason = 'RETAINED'` → `held_at_closing > 0` and `closing_note IS NOT NULL`; `closing_reason = 'OTHER'` → `closing_note IS NOT NULL`.
- **`security_deposit_frozen` (0037) is replaced:** the steps are `ACTIVE` → `CLOSED`, `CLOSED` → `ACTIVE` and `ACTIVE` → `VOID`. The closing columns are set only in the step to `CLOSED`, cleared only in the step back, and fixed otherwise. While `CLOSED`, only `notes` may change besides a step. The rest of 0037's rules stay (`version` + 1, `VOID` final, P3-D8's no-op).
- **`security_deposit_close_guard`** (before update, `WHEN (OLD.status <> 'CLOSED' AND NEW.status = 'CLOSED')`): refuses a split of the deposit on a Transaction booked after `closing_date` that counts or is open (`CASH_AFTER_CLOSING_DATE`), an open split on or before it (`UNCONFIRMED_CASH`), and a `held_at_closing` that is not the `held` of the counted cash (`HELD_AT_CLOSING`). So a raw writer cannot close past the rules either.
- **`transaction_split_security_deposit` (0038) gains** the `CLOSED` rule above: a `CLOSED` deposit refuses the split, unless the Transaction is a reversal, or a replacement whose original has a split with the same deposit (`DEPOSIT_CLOSED`). It still writes the deposit row first, so a close and a split write serialise on it.
- Not in the database: the MRE comparison (a read) and the order of checks (the API).

### Concurrency (RC and RR, each with a counter-check)

- **Close against a split write naming the deposit:** they serialise on the deposit row. Under RC the one that waited sees the other: the close then refuses with `UNCONFIRMED_CASH` (or `CASH_AFTER_CLOSING_DATE`), or the split with `DEPOSIT_CLOSED`. Under RR past the repository the later one fails to serialise (`40001`).
- **Close against a confirm of an open receipt:** the close refuses the open split (check 5); a confirm after the close finds no open split of the deposit left.
- **Close against a correction of a counted receipt:** both write the deposit row (the correction through its splits), so they serialise; a correction that comes second is allowed (exempt above) and shows as `HELD_CHANGED_AFTER_CLOSING`.
- **Reopen against a split write:** they serialise; the split that waited is then allowed.

### Tests (VC-5-04)

- **Domain:** the close plan in its order (each refusal, the no-op), `retainedAmount`, `HELD_CHANGED_AFTER_CLOSING`, the MRE flags with values present, missing and `0`.
- **Repository:**
  - `RETURNED` after full repayment; `RETAINED` with a part kept; `OTHER`;
  - each refusal with its details; the no-op; `412`;
  - reopen, link late cash, close again; the AuditRecords `CLOSED` and `REOPENED`;
  - after closing: a new split refused, a reversal and a keeping replacement allowed, then `HELD_CHANGED_AFTER_CLOSING`;
  - amend of `notes` only; void refused.
- **Schema past the repository**, each with a counter-check: every new CHECK, the new steps of the frozen trigger, the close guard (each of its three reasons), the split trigger's `CLOSED` rule with both exemptions.
- **Concurrency** as above, under RC and RR.
- **MRE:** the fake MRE's Tenants carry `guarantyPayback` or omit it; `checkMre` with equal and different values, with MRE down (`MRE_UNAVAILABLE`), with the Tenant gone, and without `checkMre` (MRE not asked).
- **API:** every `400`, the error mapping, `closing` on every response, `reopen`.
