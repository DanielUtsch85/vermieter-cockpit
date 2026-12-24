# Security deposits

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§47](#47-security-deposit-api) | Security Deposit API |
| [§47, amendment of 2026-12-23](#amendment-of-2026-12-23-the-cockpits-area-kautionen-vc-x-125-decided-no-migration) | The cockpit's area „Kautionen“ (VC-X-125, decided) |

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

---

## Amendment of 2026-12-23: the cockpit's area „Kautionen“ (VC-X-125, decided: no migration)

**Status:** decided (Entscheidung des Projektinhabers, 2026-12-23: questions 1–6 as proposed, with the go for the ui-guide §6.9 passage in the version of 4078ef3; below). Two code PRs as question 1, each starting with the owner's go: **code PR 1 (rules 1–5, 7, 8) implemented in #586** (go to start on 2026-12-23: „Erster Kautionen-Code-PR, Bereich mit Befehlen, Menüpunkt noch nicht sichtbar: Go.“; below, "As implemented (VC-X-125, code PR 1)"); **code PR 2 (rule 6, the menu entry, the links from „Mieter“, test 7) implemented in #PRNUM** (go to start on 2026-12-24: „Kautionen, zweiter Code-PR (Aufteilungs-Editor, Menüpunkt, Links aus „Mieter“): Go.“; below, "As implemented (VC-X-125, code PR 2)"). A cockpit specification: the backend of §47.1 to §47.4 is built and unchanged; this section says how the cockpit offers it as the P1 area „Kautionen“ (ui-guide §3, row „Kautionen | Erwartet/erhalten/gehalten/zurückgezahlt, Abschluss | P1“; §6.9). The passage for `docs/development/ui-guide.md` §6.9 („Wie gebaut“) is part of this pull request, with the project owner's go in the version of 4078ef3 (question 6, below).

**What it adds:** in the cockpit only: the area „Kautionen“ with list, detail, create, correct (`amend`), void, close and reopen, the comparison with MRE (`checkMre=true`), and the choice of a deposit in a booking's split editor. **Unchanged guarantees:** every route, field, status, flag and error answer of §47 (only the type contract `client-contract.ts` gains the deposit's types by exporting the existing schemas, as F1 did for loans); no amount is computed in the cockpit (`received`, `interestCredited`, `returned`, `outstanding`, `held`, `state` and `flags` come from the backend, ui-guide §12); received money is never typed into a form (ui-guide §6.9: it comes from a confirmed booking's split); DE stores no tenant names (they come from MRE in the browser, as in the area „Mieter“); the tax meaning of a retained deposit (`GET …/tax-meaning`, taxation.md §58A) stays with the tax year and is **not** part of this area; Realm isolation.

#### The decided basis (verbatim)

The project owner on 2026-12-23:

> Go für **Schritt F4 der Finanzierung zuerst**, dann Kautionen.
>
> Gründe: Finanzierung ist der angefangene P1-Bereich; F1 bis F3 sind gebaut, und ein Bereich ohne Korrektur und Abschluss ist für den Produktivstart nicht fertig. […] Kautionen hat im Cockpit heute nichts, und die P1-Reihenfolge stellt es ohnehin hinter die Finanzierung; ein zweiter halbfertiger Bereich hilft niemandem.
>
> […] Spec-PR wie üblich mit offenen Fragen; der ui-guide-Abschnitt braucht mein Go auf dem Spec-PR. Danach ohne weiteres Nachfragen der Spec-PR für Kautionen.

ui-guide §3: „P1 … Finanzierung, Kautionen, WEG, Erwerbe, Personen, Objekte. Menüpunkte für P1 erscheinen erst, wenn ihr Bereich fertig ist.“

#### As the code stands (main 14936b5)

Backend (`services/de-backend/src/api/security-deposits.ts`, unchanged since the cockpit's pin 5814835; the last deposit change is #465):

| Action | Route | Body | Refusals (in order, §47) |
|---|---|---|---|
| Create | `POST /security-deposits` | `mreTenantId` (required), `expectedAmount` (> 0, optional: else MRE's `guaranty`), `holdingFinancialAccountId`, `interestBearing` (default `true`, § 551 Abs. 3 BGB), `notes`; `Idempotency-Key` | `404` Tenant or account; `422 NOT_A_SECURITY_DEPOSIT_ACCOUNT`; `422 EXPECTED_AMOUNT_REQUIRED`; `409 DEPOSIT_EXISTS { securityDepositId }` (one per Tenant that is not `VOID`); MRE down `503`, nothing written |
| List | `GET /security-deposits` | `status`, `state` (comma lists), `mreTenantId`, `holdingFinancialAccountId`, `page`, `pageSize` | unknown parameter `400` |
| Read | `GET /security-deposits/{id}` | `?checkMre=true` adds `mre { guaranty, guarantyPayback }` and the MRE flags | `404` |
| Correct | `POST …/{id}/amend` | `expectedAmount`, `holdingFinancialAccountId`, `interestBearing`, `notes` (`null` clears); `mreTenantId` `400 NOT_AMENDABLE`; no reason field | `409 DEPOSIT_NOT_ACTIVE` (while `CLOSED` only `notes`); equal values `200` no-op; `412` |
| Void | `POST …/{id}/void` | `{ reason }` 1–500 | VOID `200` no-op; `409 DEPOSIT_CLOSED`; `409 DEPOSIT_HAS_SPLITS { transactionIds }`; `412` |
| Close | `POST …/{id}/close` | `closingDate`, `reason` `RETURNED`\|`RETAINED`\|`OTHER`, `closingNote` (required for `RETAINED` and `OTHER`) | same values `200` no-op, else `409 DEPOSIT_NOT_ACTIVE`; `409 CASH_AFTER_CLOSING_DATE`, `UNCONFIRMED_CASH { transactionIds }`; `RETURNED` with `held` > 0 `409 DEPOSIT_STILL_HELD { held }`; `RETAINED` with `held` ≤ 0 `409 NOTHING_RETAINED { held }`; `412` |
| Reopen | `POST …/{id}/reopen` | `{}` | `ACTIVE` `200` no-op; `409 DEPOSIT_NOT_CLOSED`; `412` |

If-Match is optional on the commands (a missing header is no check); a stale one is `412`. The detail carries `cash[]` (`transactionId`, `bookingDate`, `financialAccountId`, `kind` `RECEIPT`\|`REPAYMENT`\|`INTEREST`, `amount`); `held` is signed and never clamped; `state` (`EXPECTED` … `CLOSED`) is derived and differs from the stored `status` (`ACTIVE`, `CLOSED`, `VOID`); a `VOID` deposit has `state = EXPECTED` and is shown by its `status`. Flags: `RECEIVED_EXCEEDS_EXPECTED`, `RETURNED_EXCEEDS_HELD`, `RECEIVED_OUTSIDE_HOLDING_ACCOUNT`, `HELD_CHANGED_AFTER_CLOSING`, and with `checkMre` `EXPECTED_DIFFERS_FROM_MRE`, `RETURNED_DIFFERS_FROM_MRE`, `MRE_UNAVAILABLE`, `MRE_TENANT_NOT_FOUND`. A split links cash to a deposit (§47.2): `SECURITY_DEPOSIT` on an inflow (receipt) or outflow (repayment), `SECURITY_DEPOSIT_INTEREST` on an inflow; it excludes `propertyReferenceId` and `loanId`.

Cockpit (`webapps/cockpit/src/`):

- No area „Kautionen“ (`routing.ts` `AREAS`); no deposit route in `USED_ROUTES` (`gate/backend-pin.ts`); no deposit type in `client-contract.ts` (`toDto` is exported; `createBody`, `amendBody`, `voidBody`, `closeBody` are module-private in `security-deposits.ts`).
- The split editor keeps an existing deposit link but offers none (`transactions/split-draft.ts:44-49`, „lists belong to the Kautionen … areas“; `referenceKinds` :103-108); `SplitRows.tsx:52` „Kaution (bestehender Bezug)“ and `TransactionDetail.tsx:202-215` show the raw id.
- The area „Mieter“ shows „Kaution laut MRE“ (`ui/tenants/TenantsArea.tsx:247-249`, MRE's `guaranty`); tenant names come from MRE in the browser (`api/tenant-names.ts`).
- The account setup knows the type „Kautionskonto“ (`setup/account-draft.ts:22`); `GET /financial-accounts` is already used and filters by `accountType`.
- The structure to follow is the area „Finanzierung“ (`ui/financing/FinancingArea.tsx`: list, new, detail; URL filters `financing/loan-list-params.ts`; `useIntentCommand` for creates; the If-Match commands of step F4 as specified in api-design §41's amendment of 2026-12-23, VC-X-124).
- ui-guide §6.9 line 427 („Auswahl der Konten ist Teil der benannten Leselücke“) is stale: the read exists (#160, #165).

#### The rule (decided)

1. **The area and its menu entry (open question 1).** „Kautionen“ after „Finanzierung“ in `AREAS`, path `/kautionen`, `/kautionen/neu`, `/kautionen/{id}`; the menu entry appears with the code PR that completes the area (ui-guide §3), its `available` text naming what it offers.
2. **List.** Columns: Mieter (name from MRE; while MRE cannot be read „Mieter {mreTenantId}“), Erwartet, Erhalten, Gehalten, Zurückgezahlt, Zustand, Status, Hinweise (number of flags). Filters in the URL: Zustand, Status (default „laufend und abgeschlossen“, `VOID` only on request), Mieter, Kautionskonto; 50 per page. The words of `state`: „Erwartet“, „Teilweise erhalten“, „Erhalten“, „Teilweise zurückgezahlt“, „Zurückgezahlt“, „Abgeschlossen“; of `status`: „Laufend“, „Abgeschlossen“, „Ungültig“. A `VOID` row shows „Ungültig“, never its `state`.
3. **Detail.**
   - **Beträge** with their sources (ui-guide §4.4): Erwartet („laut Anlage“ or „laut MRE“ by `expectedAmountSource`), Erhalten, Zinsen gutgeschrieben, Zurückgezahlt, Noch offen, Gehalten, each „aus bestätigten Buchungen“; a negative Gehalten shown as it is, with its flag; `null` „Nicht verfügbar“.
   - **Zahlungen:** `cash[]` as rows (Datum, Art „Eingang“/„Rückzahlung“/„Zinsen“, Betrag, Konto), each linked to its booking.
   - **Hinweise:** every flag with its text and details, links for `transactionIds` (ui-guide §7.4); none hidden.
   - **Abschluss** (when `CLOSED`): Abschlusstag, Grund, Bemerkung, „Gehalten beim Abschluss“, „Einbehalten“ (`retainedAmount`).
   - **Vergleich mit MRE:** the button „Mit MRE vergleichen“ reads `?checkMre=true` on request; it shows „Kaution laut MRE“ and „Rückzahlung laut MRE“ beside DE's values, with „Ein Vergleich, kein Zahlungsnachweis.“ (ui-guide §6.9); `MRE_UNAVAILABLE` „MRE ist gerade nicht erreichbar.“.
   - **Technische Angaben:** ids, version, created.
   - A link to the tenant in „Mieter“; the tenant's detail in „Mieter“ gains the link „Kaution in DE“ (`?mreTenantId=`) when one exists.
4. **Create („Kaution anlegen“).** Mieter (chosen from MRE's tenants; one with a deposit that is not `VOID` is shown as „hat bereits eine Kaution“ with a link and cannot be chosen), Erwartet (prefilled empty; the hint „Leer: der Betrag laut MRE ({guaranty}) wird übernommen.“), Kautionskonto (from `GET /financial-accounts?accountType=SECURITY_DEPOSIT`, optional), Verzinst (default yes, the hint „§ 551 Abs. 3 BGB; bei Gewerbe kann es anders vereinbart sein.“), Notizen; `useIntentCommand` with one Idempotency-Key per intent. `422 EXPECTED_AMOUNT_REQUIRED` at the field „Erwartet“; `409 DEPOSIT_EXISTS` links the existing deposit; `503` „MRE ist gerade nicht erreichbar. Es wurde nichts angelegt.“
5. **Commands on the detail** in the pattern of F4 (api-design §41, amendment of 2026-12-23, rule 1): the form in place, the Rückfrage (`ConfirmStep`) quoting what is sent, If-Match from the deposit's ETag always, 412 keeps the draft with „Aktuellen Stand laden“, `200` no-op „Bereits so erfasst.“, every other refusal read again with its text:
   - **„Korrigieren“** (`ACTIVE`: Erwartet, Kautionskonto, Verzinst, Notizen; `CLOSED`: Notizen only); only changed fields sent; no reason field (the backend has none); the Rückfrage shows „vorher → nachher“; „Mieter“ read-only („Nicht änderbar: Kaution ungültig setzen und neu anlegen.“).
   - **„Kaution abschließen“** (`ACTIVE`): Abschlusstag, Grund „Zurückgezahlt“ / „Einbehalten“ / „Sonstiges“, Bemerkung (required for „Einbehalten“ and „Sonstiges“, the hint „Welche Forderungen der Einbehalt deckt, z. B. Mietrückstand oder Schaden.“); the current Gehalten shown beside the choice. Refusals with links: `CASH_AFTER_CLOSING_DATE`, `UNCONFIRMED_CASH` („Zuerst diese Buchungen bestätigen oder die Zuordnung aufheben.“); `DEPOSIT_STILL_HELD` („Gehalten: {held}. Zurückgezahlt geht erst, wenn nichts mehr gehalten wird.“); `NOTHING_RETAINED`.
   - **„Wiedereröffnen“** (`CLOSED`): no field, the Rückfrage „Der Abschluss wird aufgehoben; Abschlusstag, Grund und Bemerkung bleiben in der Historie.“
   - **„Ungültig setzen“** (`ACTIVE`): Grund (required, 1–500), the warning „Eine ungültige Kaution zählt nirgends mehr. Es lässt sich nicht zurücknehmen.“; `DEPOSIT_HAS_SPLITS` names the bookings with links; `DEPOSIT_CLOSED` „Erst wiedereröffnen.“
6. **The split editor (open question 2).** In a booking's split editor, the reference kind „Kaution“ becomes choosable like the Loan since step F3: a list of the Realm's `ACTIVE` deposits by tenant name, for the categories `SECURITY_DEPOSIT` (inflow and outflow) and `SECURITY_DEPOSIT_INTEREST` (inflow only); the label „(bestehender Bezug)“ goes; `TransactionDetail` shows „Kaution: {Mieter}“ with a link instead of the id. The refusals of §47.2 (`422 INVALID_SECURITY_DEPOSIT_SPLIT`, `DEPOSIT_NOT_ACTIVE`, `DEPOSIT_CLOSED`, `400 NOT_ALLOWED_WITH_SECURITY_DEPOSIT`) get their texts.
7. **Contract and pin.** `client-contract.ts` gains `SecurityDepositDto`, `CreateSecurityDepositInputDto`, `AmendSecurityDepositInputDto`, `CloseSecurityDepositInputDto` and the reason type of the void; the backend exports the four schemas, nothing else. The pin stays (no backend change since 5814835); `USED_ROUTES` gains the seven routes of §47 (not `tax-meaning`).
8. **Words** (ui-guide §4.4): „Kaution anlegen“, „Korrigieren“, „Kaution abschließen“, „Wiedereröffnen“, „Ungültig setzen“, „Mit MRE vergleichen“; never „Löschen“; never „Auszahlen“ or „Verrechnen“ as commands (repayment and retention are bookings and the closing).

#### Edge cases (decided)

1. MRE cannot be read: the list and detail still show DE's values with „Mieter {mreTenantId}“; create is not offered („MRE ist gerade nicht erreichbar.“).
2. A pooled interest credit of the bank: split by the user across deposits in the split editor (rule 6); the detail shows each share under „Zinsen“.
3. `held` negative (more repaid than held): shown negative with `RETURNED_EXCEEDS_HELD`; closing as „Zurückgezahlt“ is allowed (§47.4).
4. A correction after the closing changes `held`: `HELD_CHANGED_AFTER_CLOSING` shows both values; „Wiedereröffnen“ and closing again is the way to a new `heldAtClosing`.
5. A tenant in MRE without a deposit in DE, but with „Kaution laut MRE“: the tenant's detail offers „Kaution in DE anlegen“ (to `/kautionen/neu?mieter={id}`).
6. A received amount on another account than the Kautionskonto: the flag `RECEIVED_OUTSIDE_HOLDING_ACCOUNT` with its bookings; never refused.
7. 390 px: list as cards, forms in one column, no side scroll.

#### Effect on existing clients and tests

- Backend: only `export` of four schemas; no behaviour, no golden moves.
- Cockpit: the split editor's tests that pin „Kaution (bestehender Bezug)“ and the kept-only rule change with rule 6; the area „Mieter“ gains a link; the overview lists the new area.

#### Tests the implementation needs

1. List: the filters in the URL and in the request; `VOID` only on request; a `VOID` row shows „Ungültig“; the tenant name from MRE, the fallback with the id.
2. Detail: every amount with its source; a negative Gehalten shown; every flag with its details and links; `null` „Nicht verfügbar“; „Mit MRE vergleichen“ reads `checkMre=true` only on request.
3. Create: the Idempotency-Key reused on „Erneut senden“; an empty Erwartet sends no `expectedAmount`; only `SECURITY_DEPOSIT` accounts offered; a tenant with a deposit not choosable; `DEPOSIT_EXISTS` links; `503` text.
4. Each command: the exact request with If-Match, nothing sent before „Ja“, the reason required for the void, `closingNote` required for „Einbehalten“ and „Sonstiges“, the `200` no-op text, 412 keeps the draft; each refusal of rule 5 with its links.
5. Correct: only changed fields; on `CLOSED` only Notizen editable.
6. Split editor: „Kaution“ choosable for the three category and direction cases and not otherwise; only `ACTIVE` deposits; the detail shows the tenant name with a link.
7. The browser walk (`browser-e2e`, a new file): create a deposit, link a receipt in a booking and confirm it, see Erhalten, close as „Zurückgezahlt“ refused with `DEPOSIT_STILL_HELD`, then link the repayment and close.

#### Mutations

Each applied alone must turn a test red:

1. a command sent without If-Match;
2. a `VOID` deposit shown by its `state`;
3. a negative Gehalten shown as 0,00 €;
4. `checkMre=true` read on every detail load;
5. the void sent with an empty reason;
6. „Kaution“ offered on a `SECURITY_DEPOSIT_INTEREST` outflow;
7. a `CLOSED` deposit offered in the split editor;
8. a flag dropped from the Hinweise.

#### Migration

None (cockpit only; the backend exports types).

#### Release note

With the code, one line under "Added" in `CHANGELOG.md`: Das Cockpit hat den Bereich „Kautionen“: Kautionen anlegen, lesen, korrigieren, abschließen, wiedereröffnen und ungültig setzen, mit MRE vergleichen und in Buchungen zuordnen.

#### Open questions (decided below)

1. **Scope and code PRs.**
   - **Proposal:** two code PRs: (1) the area with list, detail, create and the commands (rules 1–5, 7, 8), the menu entry not yet shown; (2) the split editor (rule 6), after which the menu entry appears, since only then can received money reach a deposit in the cockpit.
   - **Alternative A:** one code PR for all.
   - **Alternative B:** (1) only, the split editor later; the menu entry would then show an area where Erhalten can only change through the API.
2. **The split editor.**
   - **Proposal:** „Kaution“ choosable as the Loan since F3 (rule 6), part of this area.
   - **Alternative:** keep the kept-only rule of #333 and #409 („Kaution und WEG bleiben, wie sie sind“) and link deposits only through the API.
3. **The MRE comparison.**
   - **Proposal:** on request by a button (rule 3), since each read calls MRE live.
   - **Alternative:** always on the detail; slower, and a detail that fails with MRE down.
4. **Create from MRE's tenant.**
   - **Proposal:** `expectedAmount` left empty takes MRE's `guaranty` (the backend's rule), with the hint naming it; the tenant's detail in „Mieter“ offers „Kaution in DE anlegen“.
   - **Alternative:** always require the amount in the form.
5. **Words.**
   - **Proposal:** the words of rule 8 and the state words of rule 2; „Einbehalten“ for `RETAINED`.
   - **Alternative:** other wording given by the owner.
6. **Texts and the ui-guide passage.**
   - **Proposal:** the texts as written and the passage „Wie gebaut“ in ui-guide §6.9 of this pull request, with the owner's go here; the stale sentence on the „Leselücke“ (§6.9) is corrected in the same passage.
   - **Alternative:** other wording given by the owner.

#### Decided (Entscheidung des Projektinhabers, 2026-12-23)

Questions 1–6 as proposed. The project owner:

> #583 Kautionen: alle sechs wie vorgeschlagen, Go für den ui-guide-Abschnitt

The ui-guide §6.9 passage is the version of 4078ef3 (unchanged since). So: two code PRs, (1) the area with its commands, the menu entry not yet shown, (2) the split editor, with which the menu entry appears.

#### As implemented (VC-X-125, code PR 1)

The project owner's go to start, 2026-12-23: „3. Erster Kautionen-Code-PR, Bereich mit Befehlen, Menüpunkt noch nicht sichtbar: Go.“ Stacked on step F4's code PR 1 (#585), whose command parts it reuses.

1. **Area (rule 1).** `routing.ts`: „Kautionen“ after „Finanzierung“ in `AREAS` with `menu: false`; `MENU_AREAS` (every area but those with `menu: false`) feeds the navigation (`AppShell`) and the overview's list (`OverviewPage`), so the area answers `/kautionen`, `/kautionen/neu` (`?mieter=` preselects the Tenant) and `/kautionen/{id}` but no link of the UI leads there yet. Code PR 2 drops `menu: false`.
2. **List (rule 2).** `ui/deposits/DepositList.tsx` with `deposits/deposit-list-params.ts`: the columns, the filters Zustand, Status, Mieter and Kautionskonto in the URL under the API's names, `status` defaulted to `ACTIVE,CLOSED` in the request (never in the URL), 50 per page, pages from the server's `total`; a `VOID` row shows „Ungültig“ as Zustand (`depositRowState`); the Tenant's name from MRE (`listMreTenants` in the browser, under the query key of „Mieter“), else „Mieter {mreTenantId}“; cards below `sm`.
3. **Detail (rule 3).** `ui/deposits/DepositDetail.tsx`: Beträge with „laut Anlage“ / „laut MRE“ (`expectedAmountSource` `REQUEST` / `MRE_GUARANTY`) and „aus bestätigten Buchungen“, the amounts as the backend sends them (a negative Gehalten as it is); Zahlungen from `cash[]`, each linked to its booking; every flag with its text and details, `transactionIds` linked, an unknown flag named („Hinweis {code}“); the Abschluss; „Mit MRE vergleichen“ reads `?checkMre=true` under its own query key only when pressed, then „Erneut vergleichen“ reads it again; Technische Angaben; „Zum Mieter“.
4. **Create (rule 4).** `ui/deposits/DepositCreate.tsx` with `deposits/deposit-draft.ts`: Tenants from MRE; one with a deposit that is not `VOID` is a disabled option „(hat bereits eine Kaution)“ and listed below with a link (read by `GET /security-deposits?status=ACTIVE,CLOSED&pageSize=200`); an empty Erwartet sends no `expectedAmount`, with the hint naming MRE's `guaranty`; Kautionskonto, Verzinst (default yes, with its hint), Notizen; `useIntentCommand` with one key per intent and „Erneut senden“ with the same key; `422 EXPECTED_AMOUNT_REQUIRED` at „Erwartet“, `409 DEPOSIT_EXISTS` with „Bestehende Kaution öffnen“, `503` „MRE ist gerade nicht erreichbar. Es wurde nichts angelegt.“; without MRE's Tenants no form and, in the list, no link (edge case 1). After the create the page opens the new deposit.
5. **Commands (rule 5).** `ui/deposits/DepositActions.tsx` in the pattern of F4 (`useF4Command`, `CommandAnswer`, `VoidAction`, `ConfirmStep`), each with the deposit's ETag as `If-Match`: „Korrigieren“ (`ACTIVE`: Erwartet, Kautionskonto, Verzinst, Notizen; `CLOSED`: Notizen only; only changed fields, „vorher → nachher“, „Nichts geändert.“), „Kaution abschließen“ (`ACTIVE`; Gehalten beside the reasons, the note required for „Einbehalten“ and „Sonstiges“), „Wiedereröffnen“ (`CLOSED`; its Rückfrage text), „Ungültig setzen“ (`ACTIVE`; reason 1–500, the warning). The refusals' texts come from `depositRefusalText` (`ui/deposits/deposit-labels.ts`); the bookings they name are linked. F4's `CommandAnswer`, `VoidAction` and `CommandRefusal` gained an optional `refusalText`; the Loan link of `RefusalHrefs` became optional.
6. **Contract and pin (rule 7).** The backend exports `createBody`, `amendBody`, `closeBody` and `voidBody` of `api/security-deposits.ts` (`toDto` was exported already); `client-contract.ts` gains `SecurityDepositDto`, `CreateSecurityDepositInputDto`, `AmendSecurityDepositInputDto` (without `mreTenantId`), `CloseSecurityDepositInputDto` and `VoidSecurityDepositInputDto`. `USED_ROUTES` gains the seven routes; the pin stays. `api/security-deposits.ts` checks the Realm of every answer and refuses an answer for another deposit or Tenant.
7. **Words (rule 8)** as written; no „Löschen“, „Auszahlen“ or „Verrechnen“.
8. **Deviations.** (a) The links from „Mieter“ („Kaution in DE“, „Kaution in DE anlegen“; rule 3's last point and edge case 5) move to code PR 2, so the hidden area is not reachable from the visible UI before its menu entry; `/kautionen/neu?mieter=` is built. (b) The Kautionskonten are filtered in the browser from the Realm's account picker (`GET /financial-accounts`, the read the Buchungen area shares), not read with `?accountType=SECURITY_DEPOSIT`: one read for both areas; only open ones are offered, and the deposit's own closed one stays choosable in the correction. (c) The „hat bereits eine Kaution“ list reads at most 200 deposits (the backend's page limit); beyond that the backend's `409 DEPOSIT_EXISTS` still refuses and links.
9. **Tests.** `deposits/deposit-draft.test.ts` (tests 1, 3–5 without the browser, and the texts), `api/security-deposits.test.ts` (paths, query, If-Match, Idempotency-Key, Realm and id checks), `ui/deposits/deposits-list.test.tsx` (tests 1 and 3, edge case 1), `ui/deposits/deposits-detail.test.tsx` (tests 2, 4 and 5); `routing.test.ts`, `shell.test.tsx` and `app.test.tsx` updated for the hidden area. Mutations 1–5 and 8, each applied alone, turned a test red; 6, 7 and test 7 belong to code PR 2.
10. **No migration, no backend behaviour change.**

#### As implemented (VC-X-125, code PR 2)

The project owner's go to start, 2026-12-24: „1. **Kautionen, zweiter Code-PR (Aufteilungs-Editor, Menüpunkt, Links aus „Mieter“): Go.** Zuerst, weil er den Bereich sichtbar macht und die P1-Reihenfolge einhält.“

1. **Menu entry (rule 1).** `routing.ts`: „Kautionen“ loses `menu: false`, so the navigation (`AppShell`) and the overview's list (`OverviewPage`) show it after „Finanzierung“; its `available` text names what the area offers: „Kautionen anlegen, lesen, korrigieren, abschließen, wiedereröffnen und ungültig setzen, mit MRE vergleichen und in Buchungen zuordnen“. No area has `menu: false` now; the field stays for the next P1 area.
2. **The split editor (rule 6).** `transactions/split-draft.ts`: `isDepositCategory(code, direction)` is §47.2's rule (`SECURITY_DEPOSIT` on an inflow or an outflow, `SECURITY_DEPOSIT_INTEREST` on an inflow only); `referenceKinds` offers `securityDeposit` for it, or where the row names a deposit already, as it offers the Loan since F3; `checkDraft` names `DEPOSIT_MISSING` („Kaution wählen.“) and, with the Transaction's direction, `DEPOSIT_CATEGORY`; a new row control `deposit`. `ui/transactions/SplitRows.tsx`: the kind is „Kaution“ (no „(bestehender Bezug)“), its list the Realm's `ACTIVE` deposits by the Tenant's name from MRE (`choosableDeposits`, `depositChoiceText` in `references.ts`), „Mieter {mreTenantId}“ where MRE names none; a Realm without an `ACTIVE` deposit says „Im Bestand gibt es keine laufende Kaution; Kautionen entstehen im Bereich „Kautionen“.“ `TransactionsArea.tsx` reads the deposits (`GET /security-deposits?status=ACTIVE,CLOSED&page=1&pageSize=200`, under the prefix of „Kautionen“, so its commands reach it) when the editor is shown or a stored split names a deposit, and MRE's Tenants (the key of „Mieter“) only when there is a deposit to name; a confirm, a save or a correction marks the reads of „Kautionen“ stale.
3. **The detail (rule 6).** `TransactionDetail.tsx`: „Kaution: {Mieter}“ linked to `/kautionen/{id}`, the id in the `title`, as the Loan since #420.
4. **The refusals of §47.2 (rule 6).** `depositSplitRefusalText` in `references.ts`, shown by the editor beside the Loan's: `422 INVALID_SECURITY_DEPOSIT_SPLIT` with the position and `CATEGORY` or `DIRECTION`, `409 DEPOSIT_NOT_ACTIVE`, `409 DEPOSIT_CLOSED`, the deposit's `404`, and `400 NOT_ALLOWED_WITH_SECURITY_DEPOSIT`.
5. **„Mieter“ (rule 3's last point, edge case 5).** `ui/tenants/TenantDeposit.tsx`, beside „Kaution laut MRE“ on the tenant's detail: it reads `GET /security-deposits?mreTenantId={id}&status=ACTIVE,CLOSED` (the Tenant's id only, never a name) and shows „Kaution in DE“ (to `/kautionen?mreTenantId={id}`) where one exists, else „Kaution in DE anlegen“ (to `/kautionen/neu?mieter={id}`) where MRE names a deposit; nothing where neither; „Die Kaution in DE ist gerade nicht lesbar.“ where DE cannot be read.
6. **Deviations.** (a) „Korrigieren“ of a booking keeps a stored deposit as before („Kaution (bestehender Bezug)“, kept or removed, never chosen anew): rule 6 names the split editor, and the correction may change the direction, which decides the choice. (b) The list of choosable deposits reads at most 200 (the backend's page limit), as the „hat bereits eine Kaution“ list of code PR 1; a deposit beyond it is still named by its id where a split names it.
7. **Tests.** `ui/transactions/deposit-references.test.tsx` (test 6: the three category and direction cases and the two refused ones, only `ACTIVE` deposits by name, the split sent with `securityDepositId` and no object, a stored deposit chosen and its category named, the detail's name and link, the texts of §47.2); `ui/tenants/tenants-area.test.tsx` (the two links and DE unreadable); `routing.test.ts` and `shell.test.tsx` (the menu entry); test 7 in `webapps/cockpit/e2e/kautionen.spec.ts` with Realm D of `e2e/stack.ts` (create from „Mieter“, the receipt linked and confirmed, Erhalten, „Zurückgezahlt“ refused with `DEPOSIT_STILL_HELD`, the repayment linked, the close). Mutation 6 („Kaution“ offered on a `SECURITY_DEPOSIT_INTEREST` outflow) and mutation 7 (a `CLOSED` deposit offered), each applied alone, turned tests of `deposit-references.test.tsx` red.
8. **No migration, no backend change.**
