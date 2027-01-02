# Financing: loans, plans, remaining debt

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§41](#41-loan-api) | Loan API |
| [§41, amendment of 2026-12-23](#amendment-of-2026-12-23-the-cockpits-step-f4-correction-and-closing-vc-x-124-decided-no-migration) | The cockpit's step F4, correction and closing (VC-X-124, decided) |
| [§41, amendment of 2026-12-31](#amendment-of-2026-12-31-special-repayments-named-in-the-plan-the-payments-and-the-remaining-debt-vc-x-164-implemented-no-migration) | Special repayments named in the plan, the payments and the remaining debt (VC-X-164, implemented: no migration) |
| [§42](#42-create-loan) | Create Loan |
| [§43](#43-loan-terms) | Loan Terms |
| [§44](#44-loan-allocation) | Loan Allocation |
| [§45](#45-loan-schedule-query) | Loan Schedule Query |
| [§46](#46-loan-payment-reconciliation) | Loan Payment Reconciliation |
| [§58O](#58o-payment-interval-on-the-loans-terms-vc-x-53-implemented-migration-0070) | Payment Interval on the Loan's Terms (VC-X-53, implemented: migration 0070) |
| [§58P](#58p-loan-terms-changes-and-closings-as-part-changes-vc-x-54-implemented-migration-0071) | Loan Terms Changes and Closings as Part Changes (VC-X-54, implemented: migration 0071) |
| [§58V](#58v-a-loan-partly-used-outside-letting-vc-x-43-implemented-migration-0077) | A Loan Partly Used Outside Letting (VC-X-43, implemented: migration 0077) |

---

# 41. Loan API

Decisions: `docs/development/phase-3-plan.md` (P3-D1…D8). Data: data-model §21–24. Items: backlog §3b.


### As implemented (VC-X-105, the two browser tests)

The two tests of "Tests the implementation needs" that code PR (3) left out (point 11 above), in `webapps/cockpit/e2e/vertragseditor.spec.ts` (a file of its own: `durchstich.spec.ts` is at the size limit for a test file, and the name sorts after it so that the Tenant this test adds does not exist yet when the walk counts the Realm's Tenants), test „Vertrag ändern“, run by the CI job `browser-e2e` against the real DE backend, the pinned MRE and PostgreSQL through Caddy. No production code, no route, no migration; the pin stays.

1. **Its own synthetic Tenant** (`addLeaseTenant` in `e2e/stack.ts`): a property, a monthly lease type and a Tenant made through MRE's API in Realm W right before the test, so no other walk sees the change. The lease starts on the first of the month before the run's month (Europe/Berlin, the browser's time zone) and runs two years, at 600,00 rent plus 100,00 charges, so the run's month is due and next month lies inside the lease on any day of the run. Invented name, no real data.
2. **The rent change from next month:** „Vertrag ändern“, „Miete oder Nebenkosten ändern ab …“ with „Ab Monat“ next month and the rent „laut MRE“ (600,00) prefilled; 650,00 entered; the `ConfirmStep` shows „Miete laut MRE 600,00 € → 650,00 €“; „In MRE ändern“ sends `POST …/lease/amend` with `If-Match` (`"ml-…"`) and exactly `{change: AMOUNTS_FROM, mrePropertyId, effectiveMonth, rent: "650.00"}` (no `expenses`: only what differs, point 2). The answer is `200`, the success `Notice` stands and no drift warning.
3. **The history read again** (the test waits for that read after the change, so no check passes on the page's earlier state): „Soll laut MRE“ 750,00 € in next month and the month after, 700,00 € in the run's month (before: 700,00 € in both). Mutation run: next month expected at 700,00 € after the change turns the test red.
4. **No side-scroll at 390 px** (`expectNoSideScroll`, ui-guide §4.2): the list of the three changes, the dialogs „Kündigung eintragen“ and „Vertrag verlängern“ (each closed with „Abbrechen“, nothing sent), the amounts dialog, its `ConfirmStep` with the preview, and the tenant detail after the change.
5. **Privacy and rule 1:** no request of the run to `/api/v1` carries the Tenant's or the property's name (URL and body), and the browser sends no changing request to MRE's data routes.
### Queries

```text
GET /api/v1/loans                                                  (VC-3-01, §41.1)
GET /api/v1/loans/{loanId}                                         (VC-3-01, §41.1)
GET /api/v1/loans/{loanId}/terms                                   (VC-3-02, §41.2)
GET /api/v1/loans/{loanId}/allocations[?asOf=|?status=]            (VC-3-03, §41.3)
GET /api/v1/property-references/{propertyReferenceId}/loans[?asOf=] (VC-3-03, §41.3)
GET /api/v1/loans/{loanId}/schedule[?from=&to=]                    (VC-3-04, §41.4)
GET /api/v1/loans/{loanId}/payment-proposal?transactionId=         (VC-3-05, §41.5)
GET /api/v1/loans/{loanId}/remaining-debt[?asOf=&perProperty=]    (VC-3-06, §41.6)
GET /api/v1/loans/{loanId}/payments?year=[&perProperty=]          (VC-3-06, §41.6)
GET /api/v1/loans/{loanId}/balance-statements[?status=]            (VC-3-06, §41.6)
```

### Commands

```text
POST /api/v1/loans                                                 (VC-3-01, §41.1)
POST /api/v1/loans/{loanId}/amend                                  (VC-3-01, §41.1)
POST /api/v1/loans/{loanId}/void                                   (VC-3-01, §41.1)
POST /api/v1/loans/{loanId}/terms                                  (VC-3-02, §41.2)
POST /api/v1/loans/{loanId}/terms/{termsId}/void                   (VC-3-02, §41.2)
POST /api/v1/loans/{loanId}/allocations                            (VC-3-03, §41.3)
POST /api/v1/loans/{loanId}/allocations/{allocationSetId}/void     (VC-3-03, §41.3)
POST /api/v1/loans/{loanId}/balance-statements                     (VC-3-06, §41.6)
POST /api/v1/loans/{loanId}/balance-statements/{statementId}/void  (VC-3-06, §41.6)
POST /api/v1/loans/{loanId}/close                                  (VC-3-07, §41.7)
```

This list is complete for Phase 3; ACC3 (VC-3-08) compares it with the app's routes, as ACC2 does for Phase 2. The former `recalculate-schedule`, `reconcile-payment` and `refinance` commands are dropped:
- the schedule is derived on read (P3-D5);
- a payment is a split carrying `loanId` (P3-D4);
- refinancing is a new Loan plus `close` (P3-D7).

## 41.1 Contract (VC-3-01, implemented: migration 0024)

- **Domain owner:** Financing. **Authorization:** as §19.1. A Loan belongs to the caller's Realm, and so do its lender, its borrowers and its Acquisition. Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`).
- **What it is (P3-D1):** one canonical financing contract. It is never duplicated per property: properties come only through allocations (VC-3-03). Full disbursement is assumed: `principalOriginal` is owed from the disbursement date (staged disbursement is a later item).
- **Status:**
  - `ACTIVE` → `VOID` (here);
  - `ACTIVE` → `CLOSED` (VC-3-07, §41.7).
  - Both are final.
- **Response:**
  - `loanId`, `mreRealmId`, `status`;
  - `lenderPartyId`, `borrowerPartyIds` (in the order given);
  - `principalOriginal` (Money as §31);
  - `startDate`, `disbursementDate` (as stored, may be `null`), and the derived `debtFrom` (`disbursementDate`, or `startDate` while that is unset); `maturityDate`;
  - `contractNumber`, `acquisitionId`, `sourceReferences`, `notes`;
  - `voidedAt`, `voidReason`;
  - `closingDate`, `closingReason`, `refinancedByLoanId`, `closingNote` (`null` unless `CLOSED`, §41.7);
  - `createdAt`, `version`.
  - Single-Loan responses carry `ETag: "<version>"` (§16.1).

### `POST /api/v1/loans`

- **Body** (strict; unknown keys `400`):
  - `lenderPartyId` (UUID, required).
  - `borrowerPartyIds` (1–20 UUIDs, required). No duplicates (`DUPLICATE`). The lender is not a borrower (`400` `LENDER_IS_BORROWER` at the borrower's position). Borrowers are not checked against Ownership: a borrower need not be an owner (P3-D1).
  - `principalOriginal` (Money as §31, required): **> 0** (`400` `NOT_POSITIVE`), EUR.
  - `startDate` (business date, required): the contract date.
  - `disbursementDate` (optional): not before `startDate` (`400` `BEFORE_START_DATE`).
  - `maturityDate` (optional): after `disbursementDate`, or after `startDate` while that is unset (`400` `NOT_AFTER_DISBURSEMENT`).
  - `contractNumber` (≤ 100), `sourceReferences` (up to 10 strings of 1–500) and `notes` (≤ 2000), trimmed as §26.1.
  - `acquisitionId` (UUID, optional): an Acquisition of the Realm that the Loan finances, in any status. It is informational and has no effect on the Acquisition.
  - `documentIds`: `400 NOT_SUPPORTED` until documents exist (as §33.2). Data-model §21's `repaymentType`, `paymentFrequency` and `currentTermsId` belong to the terms (P3-D2) and are unknown keys here.
- **Order of checks:**
  1. `400`;
  2. the lender, then each borrower in the order given: unknown or foreign → `404` (`details.partyId`);
  3. the Acquisition: unknown or foreign → `404` (`details.acquisitionId`);
  4. the lender, then each borrower: `INACTIVE` → `422 PARTY_INACTIVE` (`details.partyId`; P2-D1: no new role for an inactive Party).
- **Success:** `201` with the Loan (`status = ACTIVE`, `version = 1`); AuditRecord `CREATED` with the principal, the dates and the parties. Nothing is unique: two Loans may share a contract number, e.g. at different lenders.
- **Idempotency (§15):** `Idempotency-Key` with scope `loan.create`, fingerprint of the normalized body. A replay answers `201` with the recorded body and `Idempotent-Replayed: true`; the same key with another payload is `409`.

### `POST /api/v1/loans/{loanId}/amend`

- **Body:** the fields to change, at least one; `null` clears an optional field. Amendable fields:
  - `lenderPartyId`;
  - `borrowerPartyIds` (the whole list, replaced; same rules as on create);
  - `maturityDate` (same rule as on create);
  - `contractNumber`, `sourceReferences`, `notes`.
- The fixed fields (`principalOriginal`, `startDate`, `disbursementDate`, `acquisitionId`) are `400` with code `NOT_AMENDABLE`. A wrong one is voided and entered again (P3-D1).
- **Order of checks (review on #59):** a final status answers before anything about the request's Parties, as in §27.1 and §28.1.
  1. `400`;
  2. Loan unknown or foreign → `404`;
  3. the Loan not `ACTIVE` → `409 CONFLICT` with `reason = "LOAN_NOT_ACTIVE"` and `details.status`. This holds also when the values equal the current ones: a `VOID` or `CLOSED` Loan answers no amend with `200`;
  4. the merged values break a rule of create (the lender amended to a current borrower, `maturityDate` not after the debt starts) → `400` with `LENDER_IS_BORROWER` (at the borrower's position) or `NOT_AFTER_DISBURSEMENT`;
  5. values equal to the current ones → `200` no-op (below);
  6. a Party newly named (a new lender, or a borrower not in the current list): unknown or foreign → `404` (`details.partyId`), then `INACTIVE` → `422 PARTY_INACTIVE`. A borrower who stays in the list may have become inactive since: that is an existing role (P2-D1);
  7. `If-Match` → `412`.
- **Success:** `200` with the Loan (`version` + 1; AuditRecord `AMENDED` with each changed field's old and new value). Values equal to the current ones are a `200` no-op without a new version or AuditRecord, answered regardless of `If-Match` (as §19.1).

### `POST /api/v1/loans/{loanId}/void`

- **Body:** `{ "reason": "..." }` (required, trimmed, 1–500).
- **Success:** `200` with the Loan (`status = VOID`, `voidedAt`, `voidReason`, `version` + 1); AuditRecord `VOIDED` with the reason.
- Voiding a `VOID` Loan is a `200` no-op keeping the first reason and time. A `CLOSED` one is final: `409 CONFLICT` with `reason = "LOAN_CLOSED"`.
- While a split references the Loan, void is `409 CONFLICT` with `reason = "LOAN_HAS_SPLITS"` and `details.transactionIds` (from VC-3-05; before it, no split can). A reversal's splits count, so the Loan's history stays complete. Its terms, allocations and statements (VC-3-02, -03, -06) do not block a void: they count nowhere once the Loan is `VOID`.
- While a `CLOSED` Loan names it as `refinancedByLoanId`, void is `409 CONFLICT` with `reason = "LOAN_REFINANCES"` and `details.loanIds` (VC-3-07, §41.7).
- `If-Match` as §16.1; a no-op answers regardless of the version.
- **Locks (P3-D8):** the Loan `FOR UPDATE`, then its splits are read; no Transaction is locked. From VC-3-05 the split guard writes the Loan row after its Transaction lock, so a split write and a void serialise on the Loan row: whichever waits sees the other's result (READ COMMITTED) or fails to serialise (REPEATABLE READ).

### Reads

- `GET /loans/{loanId}`: one Loan with `ETag`.
- `GET /loans`: `{ items, page, pageSize, total }` (§11), ordered by `startDate` (newest first), then `createdAt`, then `loanId`; count and page in one snapshot.
  - Filters: `status`; `partyId` (lender or borrower); `acquisitionId`.
  - `page` from 1, `pageSize` 1–200 (default 50); unknown parameters are `400`.
  - `propertyReferenceId` is not a filter here: a Loan reaches a property only through allocations, so `GET /property-references/{id}/loans` comes with VC-3-03.

### In the database (VC-3-01)

- **`loan`:**
  - `lender_party_id` with a composite foreign key to `party (id, mre_realm_id)`; `borrower_party_ids` (below);
  - `principal_original` `numeric` with `scale ≤ 2`, `> 0` and `< 1e18`; `currency` EUR (as the ledger's amounts);
  - the date order as above (CHECK);
  - `acquisition_id` with a composite foreign key to `acquisition (id, mre_realm_id)`;
  - `status` in (`ACTIVE`, `VOID`, `CLOSED`): `VOID` exactly with `voided_at` and `void_reason`. The closing columns come with VC-3-07 (§41.7, migration 0029).
- **Borrowers are a column of the Loan (review on #59):** `borrower_party_ids uuid[]`, in the order given, rather than a child table. Then every rule about them is a rule about one row:
  - `cardinality` 1–20, one-dimensional, and no `NULL` element (`array_position(borrower_party_ids, NULL) IS NULL`; review on #59: `NOT (x = ANY (…))` is `NULL` with a `NULL` element, which a CHECK passes), all in one CHECK; no duplicates (the trigger below, which leaves `NULL` to the CHECK so the CHECK is tight on its own);
  - **the lender is never a borrower:** `CHECK (NOT (lender_party_id = ANY (borrower_party_ids)))`. It holds in both directions at once, for a new borrower and for the lender amended to a current borrower. A swap (lender A and borrower B → lender B and borrower A) is one `UPDATE` and passes;
  - **changes only with a version step of an `ACTIVE` Loan:** `loan_frozen` below covers the column like any amendable field. A separate table would need a deferred trigger to see whether the Loan row was stepped in the same transaction (`xmin`), and P3-D8's no-op write would pass that check without a step;
  - **Realm and existence:** an array cannot carry a foreign key. A trigger (`loan_parties`, on insert and on a change of `lender_party_id` or `borrower_party_ids`) checks that every newly named Party exists in the Loan's Realm, reading it `FOR SHARE`, and that it is `ACTIVE` (below). DE never deletes a Party (no route), and other tables' foreign keys refuse deleting a referenced one. For the array, the migration adds the same guard: a `BEFORE DELETE` trigger on `party` refuses deleting a Party that a Loan names as lender or borrower, so a check at write time stays true.
  - `GET /loans?partyId=` uses a GIN index on the column (`lender_party_id = $1 OR borrower_party_ids @> ARRAY[$1]`).
- **`loan_frozen` trigger:**
  - keeps `id`, Realm, principal, currency, `start_date`, `disbursement_date`, `acquisition_id`, `created_at` and `created_by` fixed;
  - allows the amendable fields to change only while `ACTIVE`, each change with `version` + 1;
  - allows the status to change only out of `ACTIVE`, with `version` + 1 exactly (as 0022);
  - makes `VOID` and `CLOSED` final;
  - lets the no-op `UPDATE … SET version = version` of P3-D8 through.
  - A Loan is only inserted `ACTIVE`, and never deleted.
- **Active Parties past the repository** (as 0020 for buyers): `loan_parties` refuses linking an `INACTIVE` Party as a **newly named** lender or borrower (one not in the old row). A borrower who stays may be inactive (P2-D1). The trigger reads the Party `FOR SHARE`; the repository locks the newly named Parties `FOR SHARE` in id order before the Loan, so a concurrent `deactivate` comes first and is seen, or waits.
- **Lock order:** Parties → Loan, as Parties → Acquisition (§27.1).

### Tests (VC-3-01)

- **API:** every `400` code above; `404` for each kind of reference; `PARTY_INACTIVE` for a lender and a borrower; idempotent replay and conflict; amend no-op, `412` and `NOT_AMENDABLE`; amend and void of a `VOID` Loan; the list filters and order.
- **Repository:** Realm isolation of every read and command; `deactivate` of a borrower racing a create (RC and RR); amend against void.
- **Schema tests past the repository**, each with a counter-check (the guard neutralised, the test red):
  - a fixed field changed;
  - a status step without `version` + 1, or out of `VOID`;
  - an insert as `VOID`;
  - the borrowers changed on a `VOID` Loan, or on an `ACTIVE` one without `version` + 1;
  - the lender as a borrower, in both directions: a borrower added who is the lender, and the lender amended to a current borrower;
  - a swap of lender and borrower in one `UPDATE`, which is allowed;
  - a duplicate borrower; a borrower of another Realm or unknown; deleting a Party a Loan names;
  - an `INACTIVE` Party linked.

## 41.2 Loan terms (VC-3-02, implemented: migration 0025)

Decision P3-D2 of `docs/development/phase-3-plan.md`. Terms are the Loan's conditions over time: periods, appended, never overwritten. A follow-up rate with the same lender (Anschlussfinanzierung) is a new period; refinancing with another lender is a new Loan (P3-D7).

- **Domain owner:** Financing. **Authorization:** as §41.1; the terms belong to the Loan's Realm. An unknown or foreign Loan or terms id is `404`.
- **Response** (one period):
  - `termsId`, `loanId`, `status` (`VALID` | `VOID`);
  - `validFrom`, and the derived `validUntil`: the day before the next `VALID` period's `validFrom`, or `null` for the last;
  - `interestRate`: nominal percent p.a. as an exact decimal string with three decimals, e.g. `"3.450"`;
  - `repaymentModel` (`ANNUITY` | `INTEREST_ONLY`);
  - `scheduledPayment` (Money as §31, or `null` for `INTEREST_ONLY`), `firstPaymentDate`;
  - `principalAtStart` (Money or `null`);
  - `fixedRateUntil`, `initialRepaymentRate` (decimal string or `null`), `specialRepaymentLimit` (Money per calendar year, or `null`), `notes`;
  - `paymentIntervalMonths` (integer 1, 3, 6 or 12, never `null`; §58O, VC-X-53: 1 for every period stored before it);
  - `voidedAt`, `voidReason`, `createdAt`, `version`.
  - Single-period responses carry `ETag: "<version>"`.

### `POST /api/v1/loans/{loanId}/terms`

- **Body** (strict; unknown keys `400`):
  - `validFrom` (business date, required).
  - `interestRate` (string, required): a decimal with at most three decimals, `0 ≤ rate < 100` (`400` `INVALID_FORMAT` / `OUT_OF_RANGE`). `0` is allowed (an interest-free loan, e.g. within a family). A JSON number is `400`, as for Money (no float in transit).
  - `repaymentModel` (required): `ANNUITY` or `INTEREST_ONLY`. Linear repayment is a later item (P3-D2) and is `400` `INVALID_FORMAT` (`INVALID_ENUM` since VC-X-117, api-design.md §90A).
  - `scheduledPayment` (Money, > 0, EUR): **required** for `ANNUITY` (`400` `REQUIRED`), **not allowed** for `INTEREST_ONLY` (`400` `NOT_ALLOWED_FOR_MODEL`), whose payment is the period's interest. Entered as on the contract; DE does not compute it from `initialRepaymentRate` (P3-D2).
  - `firstPaymentDate` (business date, required): not before `validFrom` (`400` `BEFORE_VALID_FROM`). Later payments fall every `paymentIntervalMonths` months on the same day, clamped to the month's last day and always counted from `firstPaymentDate` (monthly 31 Jan → 28/29 Feb → 31 Mar; quarterly 31 Jan → 30 Apr → 31 Jul; §58O rule 2). VC-3-02 implements this already, since the annuity check needs the carried-over balance; VC-3-04 exposes the schedule.
  - `principalAtStart` (Money, > 0, optional): the balance this period starts from, as the follow-up contract states it (e.g. after special repayments). Not on a Loan's first period, which starts from `principalOriginal` (`422` `PRINCIPAL_AT_START_ON_FIRST_TERMS`); never above `principalOriginal` (`422` `PRINCIPAL_AT_START_EXCEEDS_ORIGINAL`, since Phase 3 has no further disbursement, P3-D1).
  - `fixedRateUntil` (business date, optional; not before `validFrom`, `400` `BEFORE_VALID_FROM`), `initialRepaymentRate` (decimal string as `interestRate`, optional), `specialRepaymentLimit` (Money ≥ 0, optional), `notes` (≤ 2000, trimmed): informational only, they change nothing in the schedule's entries; the last period's `fixedRateUntil` dates §41.4's `summary.fixedRateEnd` (#119).
  - `paymentIntervalMonths` (optional, a JSON integer in {1, 3, 6, 12}, default 1; §58O, VC-X-53, Entscheidung des Projektinhabers, 2026-11-05, question 1): the months between two planned payments of the period. A string, a fraction or `null` → `400 INVALID_FORMAT`; another integer → `400 OUT_OF_RANGE`; JSON `3.0` is the integer 3. A follow-up period may state another interval (question 4).
  - `paymentFrequency`: unknown key (data-model §21's enum is not used; the interval is `paymentIntervalMonths`, VC-X-53).
- **Order of checks:**
  1. `400`;
  2. Loan unknown or foreign → `404`;
  3. Loan not `ACTIVE` → `409 CONFLICT` with `reason = "LOAN_NOT_ACTIVE"` and `details.status`;
  4. `validFrom` before the Loan's `debtFrom` → `422 TERMS_BEFORE_DEBT` with `details.debtFrom`;
  5. `validFrom` not after the last `VALID` period's `validFrom` → `422 TERMS_NOT_APPENDED` with `details.lastValidFrom` (periods are only appended, P3-D2);
  5a. `validFrom` not after the last `VALID` period's `firstPaymentDate` → `422 PREVIOUS_TERMS_WITHOUT_PAYMENT` with `details.termsId` and `details.firstPaymentDate` (review on #61): the previous period would end before its first payment, and its interest up to the follow-up would silently vanish from the plan. So every `VALID` period has at least one payment;
  6. `principalAtStart` as above → `422`;
  7. **an annuity must repay (review on #58):** for `ANNUITY`, `scheduledPayment` must exceed the first period's interest over the period's interval, `round_half_up(balance × rate × paymentIntervalMonths / 100 / 12)` to the cent (§58O rule 6), on the balance the period starts from: `principalAtStart`, or else the planned balance carried over from the previous periods on `validFrom` (P3-D5; for the first period `principalOriginal`). Otherwise `422 PAYMENT_DOES_NOT_COVER_INTEREST` with `details.firstInterest` and `details.balance`. So VC-3-02 already implements P3-D5's derivation as a domain function; VC-3-04 exposes it as a read.
- **Success:** `201` with the period (`status = VALID`, `version = 1`); AuditRecord `CREATED` on `LoanTerms` with the fields. **Idempotency (§15):** scope `loan.terms.create`, fingerprint of the Loan id and the normalized body.

### `POST /api/v1/loans/{loanId}/terms/{termsId}/void`

- Body `{ "reason": "..." }` (1–500, trimmed). `200` with the period (`status = VOID`, `voidedAt`, `voidReason`, `version` + 1); AuditRecord `VOIDED`. A `VOID` period counts nowhere: not in `validUntil`, the append rule or the schedule.
- **Order of checks:** `400` → Loan or terms unknown or foreign → `404` → already `VOID`: `200` no-op keeping the first reason → Loan not `ACTIVE` → `409 LOAN_NOT_ACTIVE` → a later `VALID` period exists → `409 CONFLICT` with `reason = "TERMS_NOT_LAST"` and `details.laterTermsId` (only the last period is voidable, P3-D2) → `If-Match` → `412`.
- Correcting a wrong period: void it while it is the last one, then append the right one.

### `GET /api/v1/loans/{loanId}/terms`

- `{ items }`, ordered by `validFrom`, then `createdAt`; `VOID` periods included, each with its `validUntil` derived over the `VALID` ones only. `?status=VALID|VOID`. Unpaged (a Loan has a handful of periods); one snapshot (`REPEATABLE READ READ ONLY`). Unknown parameters are `400`.

### Concurrency and locks (P3-D8)

- Every terms write (create, void) first locks the **Loan row** `FOR UPDATE`, then reads its periods; past the repository both triggers write the Loan row first (below). Two appends to one Loan therefore serialise, and so do an append and a void or close of the Loan. No Transaction is locked (Loan writers never do, P3-D8).
- Past the repository the insert trigger writes the Loan row with the no-op of P3-D8 before it reads the periods, so under REPEATABLE READ a concurrent append fails to serialise (`40001`) instead of reading a stale last period.

### In the database (VC-3-02)

- `loan_terms`:
  - composite foreign key `(loan_id, mre_realm_id)` to `loan`;
  - `interest_rate numeric` with `scale ≤ 3`, `≥ 0` and `< 100`; `initial_repayment_rate` likewise;
  - `repayment_model` in (`ANNUITY`, `INTEREST_ONLY`); `scheduled_payment` present exactly for `ANNUITY` (CHECK), `> 0`, scale ≤ 2, EUR;
  - `first_payment_date ≥ valid_from`, `fixed_rate_until ≥ valid_from`; `principal_at_start > 0`; `special_repayment_limit ≥ 0`;
  - `status` in (`VALID`, `VOID`), `VOID` exactly with `voided_at` and `void_reason`;
  - `payment_interval_months smallint NOT NULL DEFAULT 1`, CHECK `loan_terms_payment_interval` `IN (1, 3, 6, 12)` (migration 0070, VC-X-53; frozen by `loan_terms_frozen` as every data column);
  - a unique index on `(loan_id, valid_from) WHERE status = 'VALID'`.
- `loan_terms_append` (before insert): writes the Loan row (P3-D8's no-op), then refuses a period on a Loan that is not `ACTIVE`, before its `debtFrom`, not after the last `VALID` period's `validFrom`, or not after its `firstPaymentDate`; only inserted `VALID` with version 1.
- `loan_terms_frozen` (before update or delete): the data never changes; the only step is `VALID` → `VOID` with `version` + 1 exactly, and only while no later `VALID` period exists; never deleted. **Before it looks for a later period it writes the Loan row too** (P3-D8's no-op; review on #61). Otherwise a raw void of the last period and a raw append behind it would miss each other: the void would not see the uncommitted append, and both would commit with a voided period that is no longer the last. With the write both meet on the Loan row: under READ COMMITTED the void waits and then sees the new period (refused), under REPEATABLE READ the later one fails to serialise (`40001`).
- Not in the database: the annuity check (it needs the schedule's derivation) and the `principalAtStart` rules against the Loan (a cross-row comparison the repository makes under the Loan lock).

### Tests (VC-3-02)

- **Domain:** the first interest and the carried-over balance (hand-computed, including `round_half_up` at half a cent); `PAYMENT_DOES_NOT_COVER_INTEREST` at equality and one cent above; rate `0`.
- **API:** every `400` code above; `NOT_ALLOWED_FOR_MODEL`; a JSON number as rate; the error mapping.
- **Repository:** order of checks; append and void with their refusals; `validUntil` derived over `VALID` periods only; idempotency; Realm isolation.
- **Concurrency:** two appends to one Loan (RC: the second sees the first and is `TERMS_NOT_APPENDED`; RR past the repository: `40001`); an append against a void of the Loan; **a void of the last period against an append behind it, past the repository** (RC: the void waits on the Loan row and is refused; RR: `40001`), with a counter-check (the Loan write in `loan_terms_frozen` removed, the test red).
- **Schema past the repository**, each with a counter-check: an insert before the last period, an insert not after the last period's `firstPaymentDate`, on a `VOID` Loan, before `debtFrom`, as `VOID`; a changed field; a void of a period that is not the last; a step without `version` + 1; a delete; `scheduled_payment` with `INTEREST_ONLY` or without it for `ANNUITY`.

## 41.3 Loan allocation (VC-3-03, implemented: migration 0026)

Decision P3-D3 of `docs/development/phase-3-plan.md`, ADR-038. One Loan is never duplicated per property (ADR-014, BR-FIN-002). It reaches its PropertyReferences through **allocation sets**: one exact fraction per property, summing to exactly `1/1`, valid from a date. One basis for principal, interest and remaining debt (ADR-038). The allocated amounts are derived by VC-3-06 (largest remainder, ties by `propertyReferenceId`) and never stored.

- **Domain owner:** Financing. **Authorization:** as §41.1; the set, its PropertyReferences and its Acquisitions belong to the Loan's Realm. Unknown, foreign or malformed ids are answered as §30.1.
- **Sets, like terms (§41.2):** appended after the last one, never edited, only the last one voidable. A set's `validUntil` is derived: the day before the next `VALID` set's `validFrom`, or `null` for the last. Before the first set the Loan is **unallocated** (P3-D3, BR-FIN-009).
- **Response** (one set):
  - `allocationSetId`, `loanId`, `status` (`VALID` | `VOID`), `validFrom`, derived `validUntil`;
  - `basis` (`MANUAL` | `PURCHASE_PRICE`);
  - `allocations`: `[{ propertyReferenceId, share, acquisitionId }]` in the order given, `share` a reduced fraction `"n/d"` (§26.1's notation), `acquisitionId` only for `PURCHASE_PRICE` (else `null`);
  - `notes`, `voidedAt`, `voidReason`, `createdAt`, `version`; single-set responses carry `ETag`.

### `POST /api/v1/loans/{loanId}/allocations`

- **Body** (strict):
  - `validFrom` (business date, required).
  - `basis` (`MANUAL` | `PURCHASE_PRICE`, default `MANUAL`).
  - `allocations` (1–50 entries, required), one per PropertyReference (`DUPLICATE` at the later position):
    - `MANUAL`: `{ propertyReferenceId, share }`. `share` as §26.1 (`"n/d"`, `0 < n ≤ d ≤ 10000`, input may be unreduced, stored reduced). The shares sum to exactly `1/1`, else `400` with field `allocations` and code `SHARE_SUM_NOT_ONE`. An `acquisitionId` is `400` `NOT_ALLOWED_FOR_BASIS`.
    - `PURCHASE_PRICE`: `{ propertyReferenceId, acquisitionId }`, the default of ADR-038 ("defaulted from the financed purchase amount"). DE derives `share_i = price_i / Σ price` exactly and reduced, from those Acquisitions' `purchasePrice` in cents. The denominator may then exceed 10 000; it is stored and returned exactly. A `share` is `400` `NOT_ALLOWED_FOR_BASIS`; the same Acquisition twice is `DUPLICATE`.
    - A single-property Loan is a set with one entry: `"1/1"`, or one Acquisition.
  - `notes` (≤ 2000, trimmed).
- **Order of checks** (as §41.2):
  1. `400`;
  2. Loan unknown or foreign → `404`;
  3. Loan not `ACTIVE` → `409 LOAN_NOT_ACTIVE` with `details.status`;
  4. `validFrom` before the Loan's `debtFrom` → `422 ALLOCATION_BEFORE_DEBT` with `details.debtFrom`;
  5. `validFrom` not after the last `VALID` set's `validFrom` → `422 ALLOCATION_NOT_APPENDED` with `details.lastValidFrom`;
  6. each PropertyReference, in the order given: unknown or foreign → `404` (`details.propertyReferenceId`);
  7. `PURCHASE_PRICE` only, each Acquisition in the order given: unknown, foreign, or of another PropertyReference than its entry → `404` (`details.acquisitionId`); `CANCELLED` → `422 ACQUISITION_CANCELLED` (`details.acquisitionId`; P3-D3 takes `CONFIRMED` and `DRAFT` ones).
- **Success:** `201` with the set (`status = VALID`, `version = 1`); AuditRecord `CREATED` on `LoanAllocationSet` with the basis, `validFrom` and every entry. **Idempotency (§15):** scope `loan.allocation.create`, fingerprint of the Loan id and the normalized body (shares reduced). The fractions of a `PURCHASE_PRICE` set are fixed when it is written: a later cancel of one of its Acquisitions does not change it (prices themselves never change, §27.1). To follow a change, append a new set.

### `POST /api/v1/loans/{loanId}/allocations/{allocationSetId}/void`

- Body `{ "reason": "..." }`. As §41.2's terms void: `404` → already `VOID` `200` no-op → `409 LOAN_NOT_ACTIVE` → a later `VALID` set exists → `409 CONFLICT` with `reason = "ALLOCATION_NOT_LAST"` and `details.laterAllocationSetId` → `412`. AuditRecord `VOIDED`. A `VOID` set counts nowhere.

### Reads

- `GET /api/v1/loans/{loanId}/allocations`: `{ items }`, every set in `validFrom`, then `createdAt` order, `VOID` included, with `validUntil` over the `VALID` ones. `?status=`.
- `GET /api/v1/loans/{loanId}/allocations?asOf=d`: `{ asOf, set }`, the `VALID` set covering `d`, or `set: null` while the Loan is unallocated on `d`. `status` and `asOf` cannot be combined (`400`). The property-level amounts that need a set (VC-3-06) answer `409 LOAN_NOT_ALLOCATED` instead of inventing one (BR-FIN-009).
- `GET /api/v1/property-references/{propertyReferenceId}/loans[?asOf=d]` (`404` for an unknown or foreign PropertyReference): the Loans allocated to it, `VOID` Loans left out (they count nowhere). Each item:
  - `loanId`, `status`, `lenderPartyId`, `principalOriginal`;
  - `allocationSetId`, `validFrom`, `validUntil`, `basis`, `share`: the property's entry in one set.
  - Without `asOf`, one item per `VALID` set that contains the property, as a history. With `asOf`, only the sets covering `d`, so at most one item per Loan.
  - Ordered by `validFrom` (newest first), then `loanId`. Unpaged; a property has few Loans.
- All reads in one `REPEATABLE READ READ ONLY` snapshot; unknown parameters are `400`.

### Concurrency and locks (P3-D8)

- A set write (create, void) locks the **Loan row** `FOR UPDATE` first, then reads its sets. PropertyReferences and Acquisitions are only read: their ids, Realm and prices never change, and a cancel racing a `PURCHASE_PRICE` set is equivalent to "set, then cancel" (the fractions stay, as above). No Transaction is locked.
- Past the repository both triggers write the Loan row first (P3-D8's no-op), as `loan_terms_append` and `loan_terms_frozen` do (§41.2): two raw appends serialise, and a raw void of the last set meets a raw append behind it on the Loan row.

### In the database (VC-3-03)

- `loan_allocation_set`:
  - composite foreign key `(loan_id, mre_realm_id)` to `loan`; `UNIQUE (id, mre_realm_id)`;
  - `basis` in (`MANUAL`, `PURCHASE_PRICE`); status fields as `loan_terms`;
  - a unique index on `(loan_id, valid_from) WHERE status = 'VALID'`.
- `loan_allocation` `(set_id, mre_realm_id, position, property_reference_id, share_numerator, share_denominator, acquisition_id)`:
  - composite foreign keys to the set `(set_id, mre_realm_id)` and to `property_reference (id, mre_realm_id)`;
  - `acquisition_id` with a composite foreign key to `acquisition (id, mre_realm_id, property_reference_id)` (0020's key), so an Acquisition of another property cannot be named;
  - `share_numerator`, `share_denominator` as `numeric` integers (scale 0): `0 < n ≤ d`, `gcd(n, d) = 1`;
  - `UNIQUE (set_id, property_reference_id)`;
  - rows are never updated or deleted.
- `loan_allocation_set_append` (before insert): writes the Loan row (P3-D8), then refuses a set on a Loan that is not `ACTIVE`, before `debtFrom`, or not after the last `VALID` set's `validFrom`; only inserted `VALID` with version 1.
- `loan_allocation_set_frozen` (before update or delete): data never changes; the only step is `VALID` → `VOID` with `version` + 1, for the last `VALID` set only, writing the Loan row before looking for a later set; never deleted.
- **The sum is exactly one, at commit:** a **deferred** constraint trigger on `loan_allocation_set` (insert) and `loan_allocation` (insert) sums the set's fractions exactly in integer arithmetic (as 0019's share sums) and refuses anything but `1/1`. Rows are only ever added, every share is positive, and a set of sum one cannot take another row without exceeding it. So a committed set is never changed by adding rows past the repository, and a set without rows is refused.
- `basis = MANUAL` rows have no `acquisition_id`, and `PURCHASE_PRICE` rows have one: a CHECK through the set is not possible, so the deferred trigger checks it with the sum.
- Not in the database: `ACQUISITION_CANCELLED` (a status read when the set is written; a later cancel keeps the set, above), `d ≤ 10000` for `MANUAL` (§26.1's input format; a `PURCHASE_PRICE` denominator is unbounded) and the 1–50 entries of a request. The repository and the API check them.

### Tests (VC-3-03)

- **Domain:**
  - the derivation from prices, exact and reduced (e.g. 300 000.00 and 175 000.00 → `12/19`, `7/19`), with a denominator above 10 000;
  - the manual sum, `1/3 + 1/3 + 1/3` exactly one, `1/3 + 2/3 + 1/10000` not;
  - the set covering a day, and `validUntil`.
- **API:** every `400` code (`SHARE_SUM_NOT_ONE`, `NOT_ALLOWED_FOR_BASIS`, `DUPLICATE`, the share format); the error mapping; `asOf` with `status`.
- **Repository:**
  - order of checks;
  - an Acquisition of another property, which is `404`;
  - a `CANCELLED` Acquisition;
  - idempotency; void only of the last set;
  - the three reads with `asOf` before, on and after a change of set, and `null` before the first;
  - a `VOID` Loan left out of the property list; Realm isolation.
- **Concurrency:** two appends (RC sees the first; RR `40001`); an append against a void of the Loan; a raw void of the last set against a raw append behind it (RC refused; RR `40001`).
- **Schema past the repository**, each with a counter-check:
  - a set whose shares sum below or above one, or that has no rows;
  - a row added to a committed set;
  - a row updated or deleted; a set edited or deleted;
  - an append not after the last set; a void that is not of the last set;
  - an Acquisition of another property; the basis and `acquisition_id` disagreeing.

## 41.4 Loan schedule (VC-3-04, implemented)

Decision P3-D5 of `docs/development/phase-3-plan.md`, ADR-015. The schedule is the **plan**: derived on read from the Loan and its `VALID` terms periods (§41.2), never stored, never cash. The same Loan and terms always give the same schedule, so there is no `scheduleVersion` and no recalculate command. VC-3-02 already implements the derivation (`deriveSchedule`), since the annuity check needs the carried-over balance; VC-3-04 exposes it.

- **Domain owner:** Financing. **Authorization:** as §41.1. An unknown or foreign Loan is `404`.
- **Status:** a schedule is read for a Loan in any status. A `VOID` Loan's plan is shown as its terms state it, and it counts nowhere (§41.1). A `CLOSED` Loan's plan ends at its `closingDate` (§41.7).

### `GET /api/v1/loans/{loanId}/schedule[?from=&to=]`

- **Query** (strict; unknown parameters are `400`):
  - `from`, `to`: business dates, both optional and inclusive, applied to `paymentDate`;
  - `to` before `from` → `400` with field `to` and code `BEFORE_FROM`.
  - The window only filters `items`. Balances are always derived from the Loan's start, and `summary` always covers the whole plan.
- **Derivation** (P3-D5), periods in `validFrom` order, `VOID` periods ignored:
  - **Payment dates:** every `paymentIntervalMonths` months from each period's `firstPaymentDate` (§58O rule 2), the k-th on `addMonths(firstPaymentDate, k × paymentIntervalMonths)`, clamped to the month's last day and always counted from `firstPaymentDate` (monthly 31 Jan → 28 Feb → 31 Mar → 30 Apr).
  - **Where a period's payments stop:** before the next `VALID` period's `validFrom`; never after the Loan's `maturityDate`; once the balance is 0; and once the entries' intervals reach 600 months in all (50 years: 600 monthly, 200 quarterly, 100 half-yearly, 50 yearly payments; §58O rule 3).
  - **Balance:** the first period starts from `principalOriginal`. A later period starts from its `principalAtStart` when it states one, else from the balance carried over.
  - **Interest:** `round_half_up(balanceBefore × rate × paymentIntervalMonths / 100 / 12)` to the cent, the full interval on every entry, the first one too (§58O rules 4, question 3), a 30/360 convention, in integer arithmetic (cents as bigint, the rate in thousandths of a percent). A lender's own schedule may differ by cents; the plan is a plan, and the ledger is the truth.
  - **Principal:**
    - `ANNUITY`: `min(scheduledPayment − interest, balanceBefore)`. So the last payment is smaller, and the balance never falls below 0;
    - `INTEREST_ONLY`: 0.
  - `payment = interest + principal`; `balanceAfter = balanceBefore − principal`.
- **Response** `200`:
  - `loanId`, `from`, `to` (as given, or `null`).
  - `items`: `[{ number, paymentDate, termsId, balanceBefore, interest, principal, payment, balanceAfter, flags }]` in `paymentDate` order. `number` is the payment's position in the whole plan, starting at 1, so a window keeps the numbers. Amounts are Money (§31, EUR). `flags` (§58O question 12 (c)): `BOOKED_SPLIT_DIFFERS_FROM_PLAN` with `details { transactionId, booked: { interest, principal }, planned: { interest, principal } }` on the entry a booked payment's split differs from, informative, never repeated on the rebased entries after it; else `[]`.
  - **Rebased on the bookings (§58O question 12 (b), VC-X-53):** every booked payment of the Loan (the counted splits of §41.5, same snapshot) re-anchors the plan on the actual remaining debt (§41.6) on its booking date: a regular debit (with a `LOAN_INTEREST` split) counts as its nearest entry paid, a principal-only payment matches no entry; the entries after it are computed from that actual debt by the same rules. `rebasedOn`: `{ bookingDate, entryNumber, actualBalance, transactionId, flags }` of the last re-anchoring, or `null` without a booked payment (then the plan is exactly the contract plan). Taxation never reads this plan; it reads the contract plan (due dates, §58L periods).
  - `summary`, over the whole plan:
    - `payments` (count), `firstPaymentDate`, `lastPaymentDate` (`null` without payments);
    - `totalInterest`, `totalPrincipal`;
    - `balanceDue`: the balance after the last payment;
    - `endReason`, one of:
      - `PAID_OFF`: the balance reached 0, so `balanceDue` is 0;
      - `MATURITY`: the next payment would fall after `maturityDate`, and `balanceDue` is due on `maturityDate`. This is how an `INTEREST_ONLY` plan ends (P3-D5), and an annuity that has not repaid by then;
      - `PAYMENT_CAP`: 600 payments were reached, e.g. `INTEREST_ONLY` without `maturityDate`;
      - `NO_TERMS`: no `VALID` period, so no payments, and `balanceDue` is `principalOriginal`. A Loan without terms has no plan, which is not an error.
    - **Ties (review on #65):** `PAID_OFF` before `MATURITY` before `PAYMENT_CAP`. A plan paid off by a payment on `maturityDate`, or by its 600th payment, is `PAID_OFF`. A 600th payment after which the next one would fall after `maturityDate` ends the plan with `MATURITY`.
    - **A follow-up period after the plan reached 0** (review on #65): when it states no `principalAtStart`, it starts from 0 and has no payments, and the plan stays `PAID_OFF`. §41.2 lets such a period be appended (its first interest is 0); it is shown in the terms and has no entries here.
    - `fixedRateEnd` (#119): the balance at the end of the fixed-rate period (Restschuld nach Zinsbindung), `{ date, balance }` or `null`.
      - `date` is the **last** `VALID` period's `fixedRateUntil`. An earlier period's date is history; `null` when the last period states none.
      - `balance` is the planned remaining debt of §41.6 on that date: the balance after every payment on or before it (before the first payment, the balance the period starts from), 0 when paid off before it, 0 from `maturityDate` on with `MATURITY`, and 0 when a `CLOSED` Loan's closing date is before it (§41.7).
      - The plan itself does not change at that date: it goes on at the same rate, since the follow-up rate is unknown (`fixedRateUntil` stays informational for the entries, §41.2).
  - Unpaged: at most 600 items. One snapshot (`REPEATABLE READ READ ONLY`) of the Loan and its periods.
- **Example** (hand-computed; the reference for the tests):
  - The Loan: `principalOriginal` 1 000.00, one `ANNUITY` period at `"6.000"` with payment 300.00, `firstPaymentDate` 2027-01-31, no `maturityDate`. A monthly rate of 0.5 %.

    | # | paymentDate | balanceBefore | interest | principal | payment | balanceAfter |
    |---|---|---|---|---|---|---|
    | 1 | 2027-01-31 | 1 000.00 | 5.00 | 295.00 | 300.00 | 705.00 |
    | 2 | 2027-02-28 | 705.00 | 3.53 (3.525 rounds up) | 296.47 | 300.00 | 408.53 |
    | 3 | 2027-03-31 | 408.53 | 2.04 (2.04265) | 297.96 | 300.00 | 110.57 |
    | 4 | 2027-04-30 | 110.57 | 0.55 (0.55285) | 110.57 | 111.12 | 0.00 |

  - `summary`: 4 payments, `totalInterest` 11.12, `totalPrincipal` 1 000.00, `balanceDue` 0.00, `endReason = PAID_OFF`.
- **Not here:** the actual remaining debt from the ledger and the planned-vs-actual comparison are VC-3-06 (P3-D6). The payment proposal for a Transaction is VC-3-05 (P3-D4). Property-level amounts are VC-3-06.

### Tests (VC-3-04)

- **Domain:**
  - the example above, row for row;
  - a carry-over into a follow-up period, and a `principalAtStart` that restarts the balance;
  - `INTEREST_ONLY` up to `maturityDate` (`MATURITY`, the principal as `balanceDue`), and without a `maturityDate` (`PAYMENT_CAP` at 600);
  - an annuity cut by `maturityDate` with a `balanceDue`;
  - month-end clamping; `NO_TERMS`.
  - `fixedRateEnd` (#119): `fixedRateUntil` before the first payment, on a due date, between two, after the payoff; `MATURITY`; the last period's date with a `principalAtStart`; a `CLOSED` Loan; the property test against the oracle.
- **Property test** (seeded, deterministic, no new dependency), over a few hundred random full annuities (principal, rate, a payment above the first interest, no `maturityDate`):
  - Σ principal = `principalOriginal` exactly, and `endReason = PAID_OFF`;
  - every row has `payment = interest + principal` and `balanceAfter = balanceBefore − principal`, and each row's `balanceBefore` is the previous row's `balanceAfter`;
  - only the last payment is below `scheduledPayment`.
- **API:**
  - the response shape and Money format;
  - `from`/`to`: the window keeps the numbers and the summary;
  - `BEFORE_FROM`; unknown parameters; `404`; the error mapping.
- **Repository:**
  - the Loan's `VALID` periods only, a `VOID` period ignored;
  - Realm isolation; one snapshot.
- **Counter-checks:**
  - in the domain: `round_half_up` replaced by truncation, the cap on the last principal, the carry-over, `principalAtStart`, the stop at the next period and at `maturityDate`, and the clamping;
  - the property test must fail for each of them.

## 41.5 Loan payments (VC-3-05, implemented: migration 0027)

Decision P3-D4 of `docs/development/phase-3-plan.md`, ADR-015, BR-FIN-004/005. An actual payment is ledger cash only. Its interest and principal are separate `TransactionSplit`s with the seeded categories `LOAN_INTEREST` and `LOAN_PRINCIPAL` (migration 0008, data-model §72), each carrying the Loan's `loanId`. The split is the link: data-model §25's `LoanPaymentReconciliation` and §46's `reconcile-payment` are dropped. Deviations from the plan are derived (P3-D5, VC-3-06).

### `loanId` on a split

`PUT /api/v1/transactions/{id}/splits` (§33.2) accepts `loanId` on a split, lifting its `NOT_SUPPORTED`. `correct` accepts it in `replacement.splits` (§35.2), and a reversal mirrors it (below). Every split in a response carries `loanId` (`null` without one), as do the Transaction reads (§30).

- **Rules for a split with `loanId`:**
  - **The Loan:** of the caller's Realm, else `404 NOT_FOUND` with `details.loanId`, for the first such split in position order. It must not be `VOID`, else `409 CONFLICT` with `reason = "LOAN_NOT_ACTIVE"` and `details.loanId` and `details.status`. For a `CLOSED` Loan, a split on a Transaction booked after `closingDate` is then `409 LOAN_CLOSED` (§41.7).
  - **The category:** `LOAN_INTEREST` or `LOAN_PRINCIPAL`, else `422 INVALID_LOAN_SPLIT` with `details.position` and `details.reason = "CATEGORY"`.
  - **The direction:** the Transaction is `OUTFLOW`, else `422 INVALID_LOAN_SPLIT` with `details.reason = "DIRECTION"`. A **reversal** is exempt (review on #58): it has the opposite direction, mirrors its original's splits (§35.3, 0014) and never counts. Originals and replacements must be `OUTFLOW`.
  - **No PropertyReference with it:** a Loan reaches its properties only through its allocation (§41.3, BR-FIN-002/007), so it is never attributed twice. A split with both is `400`, code `NOT_ALLOWED_WITH_LOAN` at `splits.<i>.propertyReferenceId`.
  - A `LOAN_*` split **without** `loanId` stays allowed and counts for no Loan.
  - Several Loans in one Transaction are allowed, e.g. two loans paid in one bank debit.
- **Order of checks** (§33.2's, extended):
  1. `400`, `NOT_ALLOWED_WITH_LOAN` among them;
  2. Transaction `404`; `409 TRANSACTION_FROZEN`; `409 SPLIT_SUM_MISMATCH`; `412`; `UNKNOWN_CATEGORY`; PropertyReference `404`, all unchanged;
  3. Loan `404` → `422 INVALID_LOAN_SPLIT` (`CATEGORY`, then `DIRECTION`) → `409 LOAN_NOT_ACTIVE`, each for the first split in position order.
- **Same set again** (§33.2's no-op): `loanId` is part of the comparison. Changing only a split's `loanId` is a change: it gets a new version and the AuditRecord `SPLITS_REPLACED`, and it is refused once the Transaction is frozen.
- **Confirm (§34):** unchanged. A confirmed Transaction's splits, `loanId` included, are frozen (0009). A forgotten or wrong `loanId` is fixed by `correct`, whose replacement carries the right splits (P3-D4).

### Corrections of a payment (review on #58)

- **Reversal** (`correct` and `reverse`, §35.3, §35.9): its splits mirror the original's `loanId` together with category, PropertyReference and amount. 0014's comparison gains `loan_id`, so a reversal cannot drop or change it, and each Loan's history stays complete.
- **Replacement:** its splits follow the rules above, whether copied from the original (§35.2) or given in the request. A copied split whose Loan has become `VOID` is refused like any other (`409 LOAN_NOT_ACTIVE`). The client then sends the replacement's splits. (A Loan with splits cannot be voided, below, so this needs a Loan voided before any of its splits was written.)
- **Closing date (P3-D7, VC-3-07):** a reversal takes the original's booking date and is allowed whenever the original was. A replacement booked after the Loan's `closingDate` is refused like any new split. §41.7 adds the rule to the guard below.

### What counts

A Loan's actual payments are the splits with its `loanId` of **current** Transactions: `CONFIRMED` or `RECONCILED`, and not a reversal (§35.3), by booking date. A correction replaces them through the replacement's splits. Unconfirmed Transactions do not count. VC-3-06's reads (remaining debt, planned vs actual, per property) are built on exactly this rule. Property-level figures attribute a split with `loanId` through the Loan's allocation set valid on its booking date (§41.3).

### `GET /api/v1/loans/{loanId}/payment-proposal?transactionId=`

A read, never a write (ADR-015: the plan never becomes cash). The client applies a proposal through `PUT …/splits`.

- **Query** (strict): `transactionId` is required (`400 REQUIRED`, malformed `400`).
- **Refusals**, in this order:
  1. `400`;
  2. Loan unknown or foreign → `404` (`details.loanId`); Transaction unknown or foreign → `404` (`details.transactionId`);
  3. Loan `VOID` → `409 LOAN_NOT_ACTIVE`;
  4. the Transaction is not `OUTFLOW`, or not unconfirmed (`IMPORTED`, `UNREVIEWED` or `CLASSIFIED`) → `409 CONFLICT` with `reason = "NOT_PROPOSABLE"` and `details.direction` and `details.status`;
  5. the Loan's schedule (§41.4) has no payments → `409 CONFLICT` with `reason = "NO_SCHEDULE"` and `details.endReason`.
- **The schedule entry:** the payment of the whole plan whose `paymentDate` is nearest to the Transaction's `bookingDate`. On a tie it is the earlier one. A bank debit booked a day or two before or after its due date matches it.
- **The proposal:**
  - **interest** = `min(entry.interest, amount)`;
  - **principal** = `amount − interest`, for an `ANNUITY` entry;
  - for an `INTEREST_ONLY` entry no principal is proposed; the rest stays `unallocated` (P3-D4: "interest only, any rest flagged").
  - `splits` has a `LOAN_INTEREST` and a `LOAN_PRINCIPAL` split with this `loanId`, in that order; a split of amount 0 is left out. Their sum plus `unallocated` is the Transaction's `amount`.
- **Flags** (a list, possibly empty):
  - `AMOUNT_DIFFERS_FROM_SCHEDULE` with `details.difference` (amount − `entry.payment`, signed Money): e.g. a special repayment or a changed rate. The principal absorbs the difference.
  - `AMOUNT_BELOW_INTEREST`: the amount does not cover the entry's interest.
  - `REST_NOT_PLANNED`: an `INTEREST_ONLY` entry and an amount above its interest.
  - `ALREADY_SPLIT`: the Transaction has splits already; the proposal ignores them.
  - `PURPOSE_SPLIT_NOT_MATCHING` (informative, §58O question 12 (a)) with `details { format, stated }`: a named bank format recognised the purpose text, but its split is unreadable (`stated: null`) or does not add up to the amount; the plan's split is proposed.
  - `SPLIT_DIFFERS_FROM_SCHEDULE` (informative) with `details { purposeText, schedule }` (both `{ interest, principal }`): the purpose text's split, proposed, differs from the plan's.
- **The purpose text (§58O question 12 (a), VC-X-53; Entscheidung des Projektinhabers, 2026-11-05, question 12, condition 1):** the Transaction's `description` is read by the named bank formats (`LOAN_PURPOSE_FORMATS`, as the CSV import's presets: a format never changes under its name; today `BBBANK_LOAN_DEBIT`: `RECHN.ZINS <interest> TILG./ENTG. <principal> TILGUNG PER <date>`, German amounts, `DD.MM.YYYY`, any whitespace between the tokens, case as the bank writes it). Where one reads a split that adds up to the amount exactly, that split is proposed (`source = PURPOSE_TEXT`); a text no format recognises gives the plan's split silently (`source = SCHEDULE`, no flag). The proposal reads the contract plan (§41.4 without the rebase), so it changes only where a purpose text states the split. A person still confirms the splits (ADR-015).
- **Response `200`:**
  - `loanId`, `transactionId`, `bookingDate`, `amount`;
  - `scheduleEntry`: `{ number, paymentDate, termsId, interest, principal, payment, balanceBefore }`;
  - `splits`: `[{ financialCategoryCode, loanId, amount }]`;
  - `unallocated` (Money), `source` (`PURPOSE_TEXT` | `SCHEDULE`), `purposeFormat` (the format's name or `null`), `scheduleSplit` (`{ interest, principal }`, the plan's split, the counter-check), `flags`.
  - One `REPEATABLE READ READ ONLY` snapshot of the Loan, its terms and the Transaction.
- **Example** (§41.4's Loan): a Transaction of 300.00 booked on 2027-03-01 matches entry 2 (2027-02-28, 1 day away). It proposes `LOAN_INTEREST` 3.53 and `LOAN_PRINCIPAL` 296.47, with no flags. A Transaction of 400.00 on the same day proposes 3.53 and 396.47 with `AMOUNT_DIFFERS_FROM_SCHEDULE` (difference 100.00).

### Concurrency and locks (P3-D8; review on #58)

- **Lock order Transaction → Loan.** `loanId` is written through the ledger's own path (`PUT …/splits`, `correct`, `reverse`), which locks the Transaction first (§34.2, §35.5). After that lock, the repository locks the split set's Loans `FOR UPDATE` in id order and checks them. `correct` and `reverse` lock every Loan they write in one id-ordered step: the original's, which the reversal mirrors, and the replacement's (review on #68). Past the repository the split guard **writes** the Loan row (P3-D8's no-op, as 0022 does for the Acquisition, lesson of #50). Then a stale `void` under REPEATABLE READ fails to serialise (`40001`) instead of passing a share lock.
- **Loan writers never lock a Transaction:** void, terms, allocations and, later, close and statements lock the Loan row and only read splits. No cycle can arise.
- **Void against a split write:** they serialise on the Loan row. Whichever comes second sees the other's result under READ COMMITTED (the void is refused with `LOAN_HAS_SPLITS`, or the split with `LOAN_NOT_ACTIVE`), or fails to serialise under REPEATABLE READ.
- **The import path writes no splits.** Imports create unconfirmed Transactions (§32); their splits come through `PUT …/splits` later. So the import never reaches a Loan row, and has nothing to retry. The application's commands run under READ COMMITTED; a `40001` arises only for a raw writer under REPEATABLE READ, where the tests show it.

### In the database (VC-3-05)

- **`transaction_split.loan_id`:**
  - `uuid`, with a composite foreign key `(loan_id, mre_realm_id)` to `loan`, so a split never names another Realm's Loan;
  - an index on `loan_id`;
  - `CHECK (loan_id IS NULL OR property_reference_id IS NULL)`.
- **`transaction_split_loan` trigger** (before insert or update, only for a split with `loan_id`):
  - it writes the Loan row with P3-D8's no-op, `RETURNING status`, and refuses a `VOID` Loan;
  - it refuses a category other than `LOAN_INTEREST` and `LOAN_PRINCIPAL`;
  - it refuses a Transaction that is not `OUTFLOW`, unless the Transaction's `correction_role` is `REVERSAL`.
  - The frozen-splits rules (0009/0010) and the split trigger's own Transaction write are unchanged.
  - **Trigger order (review on #67):** it fires after `transaction_split_frozen`, since BEFORE triggers fire in name order. So past the repository the Transaction row is written before the Loan row, and raw writers keep P3-D8's Transaction → Loan. A test checks the order in `pg_trigger`; a renamed trigger that sorted first would turn it red.
  - §41.7 adds the `closingDate` check here.
- **`loan_void_unreferenced`** (before update of `loan`): a step to `VOID` is refused while a split references the Loan, a reversal's included. With the guard's Loan write, a void and a split cannot both commit past the repository either.
- **0014's mirror** compares `(category, PropertyReference, loan_id, amount, currency)`.
- Not in the database: the proposal (a read), and the order of checks (the API).

### Tests (VC-3-05)

- **API:**
  - every `400` (`NOT_ALLOWED_WITH_LOAN`, a malformed `loanId`);
  - the error mapping (`404` Loan, `INVALID_LOAN_SPLIT` with its reasons, `LOAN_NOT_ACTIVE`);
  - `loanId` in the split responses and in `GET /transactions/{id}`;
  - the proposal's query, its refusals and its shape.
- **Repository:**
  - the order of checks;
  - several Loans in one set;
  - the same set again as a no-op, and a changed `loanId` as a change;
  - Realm isolation.
- **Corrections:**
  - `correct` of a payment with `loanId`: the copied splits, the replacement's own splits with another Loan or without a Loan, and a replacement that is not `OUTFLOW`;
  - `reverse` of a payment with `loanId`;
  - the payments that count before and after each, by the rule above.
- **Proposal (domain):**
  - the example above;
  - the nearest entry and a tie;
  - `INTEREST_ONLY` with a rest;
  - an amount below the interest;
  - `ALREADY_SPLIT`.
- **Concurrency**, RC and RR, each with a counter-check:
  - a split write against a void of the Loan, both orders: RC sees the other's result; RR past the repository `40001`;
  - two split writes with two Loans in opposite position order: no deadlock, because of the id order.
- **Schema past the repository**, each with a counter-check:
  - a split with `loan_id` of another Realm;
  - one on a `VOID` Loan;
  - one with another category, or on an `INFLOW` Transaction that is not a reversal;
  - an `INFLOW` reversal mirroring a payment, which is allowed;
  - `loan_id` with `property_reference_id`;
  - a reversal whose splits drop or change `loan_id`;
  - a `VOID` step of a Loan with splits.

## 41.6 Remaining debt, payments and lender statements (VC-3-06, implemented: migration 0028)

Decision P3-D6 of `docs/development/phase-3-plan.md`, ADR-016, BR-FIN-006. Remaining debt is **derived**: from the contract (§41.1), the ledger (the payments that count, §41.5) and the plan (§41.4). It is never stored and never taken from a bank balance. A lender's statement is evidence that is compared with the derived value; it never replaces it.

- **Domain owner:** Financing. **Authorization:** as §41.1. An unknown or foreign Loan is `404`. A `VOID` Loan counts nowhere: its reads answer `409 CONFLICT` with `reason = "LOAN_NOT_ACTIVE"`.
- **The business date `asOf`** defaults to today in Europe/Berlin, from the server's clock.
- **All amounts are exact in cents.** Every read below is one `REPEATABLE READ READ ONLY` snapshot of the Loan, its terms, its allocation sets, the counted splits and the statements.

### Definitions on a day `d`

- **Owed from `debtFrom`** (`disbursementDate`, else `startDate`; §41.1, full disbursement). Before `debtFrom` the actual and the planned remaining debt are both 0, and so is `principalPaid` (with `NO_TERMS` the planned values stay `null`).
- **Principal paid** on `d` = Σ `LOAN_PRINCIPAL` splits with this `loanId` that count (§41.5: of current Transactions, `CONFIRMED` or `RECONCILED` and not a reversal), with booking date ≤ `d`.
- **Actual remaining debt** = `principalOriginal` − principal paid. It is negative when more principal has been paid than was lent (a booking error, or a payment of another Loan); the read shows that rather than hiding it.
- **Planned remaining debt** = the plan's balance after its last payment on or before `d` (§41.4). Before the first payment it is the balance the period in effect starts from (`principalOriginal`, or its `principalAtStart`). With `NO_TERMS` there is no plan, and the planned values are `null`.
- **Since VC-X-53, `planned` is the forecast from the last booked payment** (§58O question 12 (b); Entscheidung des Projektinhabers, 2026-11-05, question 12, condition 2): the plan rebased on the actual remaining debt after the last payment booked on or before `d`, so its `difference` shows only what happened since; `plannedAsContracted` and `differenceAsContracted` are the former `planned` and `difference` (the contract plan, the difference cumulative).
- **Maturity (review on #69):** with `endReason = MATURITY` the plan's `balanceDue` is due on `maturityDate` (§41.4, P3-D2). So from `maturityDate` on, inclusive, `planned` is **0**: the balance due counts as repaid as planned on that day. A bullet repayment paid on time then shows a difference of 0, and an overdue one shows the full balance as a positive difference. With `PAID_OFF`, `planned` is 0 after the last payment anyway. With `PAYMENT_CAP` there is no due date, and `planned` stays at `balanceDue`.
- **Difference** = actual − planned, signed. Since VC-X-53 it shows what happened after the last booked payment (a payment not yet booked, cents of rounding); special repayments, missed or late payments and a first payment's pro-rata interest show cumulatively in `differenceAsContracted` = actual − `plannedAsContracted`.
- **After a `CLOSED` Loan's `closingDate`** both are 0 (§41.7).

### Per property

- **The allocation:** the Loan's `VALID` allocation set covering `d` (§41.3). Each property-level amount distributes its total by the set's exact fractions into cents by **largest remainder**, ties by `propertyReferenceId`, as Phase 2 does for owners (§27.4).
- **Derived, never distributed (F4b):** `actual` and `planned` are distributed; each property's `difference` is its `actual − planned`. Largest remainder is not monotone, so distributing the difference separately could break `difference_i = actual_i − planned_i`. Distributing it this way keeps every per-property identity by construction, and each column still sums exactly to its total.
- **A negative total** (an actual remaining debt below 0) is distributed by its absolute value, and the sign is restored on each part.
- **Unallocated:** with `perProperty=true` and no set covering `d`, the read answers `409 CONFLICT` with `reason = "LOAN_NOT_ALLOCATED"` and `details.asOf` (BR-FIN-009: it never invents a share). Without `perProperty`, the Loan-level values are answered whatever the allocation.

### `GET /api/v1/loans/{loanId}/remaining-debt[?asOf=&perProperty=]`

- **Query** (strict; unknown parameters are `400`): `asOf` (business date), `perProperty` (`true`/`false`, default `false`).
- **Response `200`:**
  - `loanId`, `asOf`, `debtFrom`;
  - `principalOriginal`, `principalPaid`, `actual`;
  - `planned` (Money or `null`), `difference` (signed Money or `null`), `planEndReason` (§41.4's `endReason`);
  - `plannedAsContracted`, `differenceAsContracted` (as `planned` and `difference`, from the contract plan; VC-X-53), `rebasedOn` (§41.4's, the last re-anchoring booked on or before `asOf`, or `null`);
  - `latestStatement`: the `VALID` statement with the latest `statementDate` on or before `asOf` (of several that day, the last created), with its comparison (below), or `null`;
  - `fixedRateEnd` (#119): §41.4's `summary.fixedRateEnd`, the same whatever `asOf`; it is the plan's figure, so a special repayment shows as `actual` below `planned`, not here;
  - with `perProperty=true`: `allocationSetId`, `items: [{ propertyReferenceId, share, actual, planned, difference }]` in the set's order.
- **Order of refusals:** `400` → Loan `404` → `VOID` `409 LOAN_NOT_ACTIVE` → `409 LOAN_NOT_ALLOCATED`.
- **Example** (§41.4's Loan of 1 000.00, debt from 2027-01-01):
  - Two payments are confirmed, booked 2027-01-31 and 2027-02-28, with principal 295.00 and 296.47.
  - On `asOf = 2027-03-15`: `principalPaid` = 591.47, `actual` = 408.53, `planned` = 408.53 (after entry 2), `difference` = 0.00.
  - With a set of `2/3` and `1/3` from 2027-01-01, `actual` is distributed as 272.35 and 136.18. In cents, 40 853 × 2/3 = 27 235⅓ and 40 853 × 1/3 = 13 617⅔. The floors 27 235 and 13 617 leave one cent, which goes to the larger remainder, ⅔ against ⅓. So the parts are 272.35 and 136.18. `planned` is distributed the same way, and each `difference` is 0.00.

### `GET /api/v1/loans/{loanId}/payments?year=[&perProperty=]`

The interest and principal **paid** in a calendar year, for reports and, later, tax (Phase 7 interprets the interest; `germany/taxation.md`, VERIFY).

- **Query:** `year` (required, `2000`–`2100`), `perProperty` as above.
- **What it sums:** the counted `LOAN_INTEREST` and `LOAN_PRINCIPAL` splits with this `loanId`, with booking dates in the year.
- **Response `200`:** `loanId`, `year`, `interest`, `principal`, and `payments` (the number of Transactions). **Since VC-X-99 (§58Y Part C):** also `instalments`, the informative count of the year's interest instalments against the plan (`{ status, paymentIntervalMonths, expected, booked, missing, extra, ambiguous, asOf }`), the same at the Loan level and with `perProperty=true`; it changes none of the sums.
- **With `perProperty=true`:**
  - each split is attributed by the set covering **its booking date**, then distributed into cents by largest remainder, ties by `propertyReferenceId`;
  - the parts are summed per property and category: `items: [{ propertyReferenceId, interest, principal }]`, ordered by `propertyReferenceId`;
  - each column sums exactly to its total;
  - if any counted split of the year falls on a day without a set → `409 LOAN_NOT_ALLOCATED` with `details.bookingDate`, the first such date.
- **Refusals:** `400` (`year` missing or out of range) → `404` → `409 LOAN_NOT_ACTIVE` → `409 LOAN_NOT_ALLOCATED`.

### Lender statements: `LoanBalanceStatement`

A balance the lender reports on a date, e.g. from the annual account statement (ADR-016: evidence, never the truth).

- **`POST /api/v1/loans/{loanId}/balance-statements`**
  - **Body** (strict):
    - `statementDate` (business date, required);
    - `balance` (Money ≥ 0, EUR, required);
    - `source` (1–200 characters, trimmed, required, e.g. "Jahreskontoauszug 2027");
    - `notes` (≤ 2000).
  - **Order of checks:**
    1. `400`;
    2. `404`;
    3. Loan `VOID` → `409 LOAN_NOT_ACTIVE` (a `CLOSED` Loan: `statementDate` after `closingDate` → `422 STATEMENT_AFTER_CLOSING`, §41.7);
    4. `statementDate` before `debtFrom` → `422 STATEMENT_BEFORE_DEBT` with `details.debtFrom`.
  - **Success:** `201` with the statement and its comparison; AuditRecord `CREATED`.
  - **Idempotency (§15):** scope `loan.statement.create`.
  - Several statements may exist for one date, e.g. a correction letter: the comparison takes each as it is.
- **`POST …/balance-statements/{statementId}/void`:** body `{ reason }`. As the other voids:
  - `404`;
  - an already `VOID` statement → `200` no-op;
  - Loan `VOID` → `409 LOAN_NOT_ACTIVE`;
  - `412` on a version conflict;
  - AuditRecord `VOIDED`.
  - Statements are never edited: void and record again.
- **`GET …/balance-statements[?status=]`:** `{ items }` by `statementDate`, then `createdAt`, each with its comparison. `404`; a `VOID` Loan `409 LOAN_NOT_ACTIVE` (it counts nowhere).
- **Fields of a statement:** `statementId`, `loanId`, `status` (`VALID` | `VOID`), `statementDate`, `balance`, `source`, `notes`, `voidedAt`, `voidReason`, `createdAt`, `version`, and its comparison:
  - `comparison: { actualOnDate, difference }`, where `actualOnDate` is the actual remaining debt on `statementDate` as derived now, and `difference` = `balance − actualOnDate`, signed;
  - the comparison is derived at each read, so it follows later corrections of the ledger.
- **Locks (P3-D8):** a statement write locks the Loan row `FOR UPDATE`. Past the repository the statement's trigger writes the Loan row (P3-D8's no-op), so a statement and a void of the Loan serialise.
- **In the database:** table `loan_balance_statement`:
  - a composite foreign key to `loan`;
  - `balance` `numeric`, scale ≤ 2, ≥ 0;
  - `source`, `notes` and the status fields as `loan_terms`.
  - `loan_balance_statement_append` (before insert): writes the Loan row, refuses a `VOID` Loan and a date before `debtFrom`; only inserted `VALID` with version 1.
  - `loan_balance_statement_frozen` (before update or delete): data never changes; the only step is `VALID` → `VOID` with `version` + 1; never deleted.
  - Not in the database: the comparison (a read).

### Tests (VC-3-06)

- **Domain:**
  - actual, planned and difference on days before `debtFrom`, before the first payment, on a payment date and between payments;
  - `MATURITY` (review on #69): `planned` the day before and on `maturityDate`; the difference for a bullet repayment paid on `maturityDate` (0) and for one not paid (the full balance), also per property; `PAYMENT_CAP` keeping `balanceDue`; a counter-check with the old rule (the balance due kept after `maturityDate`), which must turn these tests red;
  - a special repayment (actual below planned);
  - a missed payment (above);
  - a principal paid beyond the original (negative);
  - `NO_TERMS`;
  - the example above;
  - largest remainder, ties by `propertyReferenceId`, a negative total, the derived difference;
  - a **property test**: per-property columns sum exactly to their totals and `difference_i = actual_i − planned_i`.
- **Repository:**
  - only counted splits: an unconfirmed payment, a reversal, a corrected original and its replacement, a split of another Loan, a `LOAN_INTEREST` split;
  - booking dates up to and including `asOf`;
  - the set covering `asOf`, and before the first set;
  - the payments of a year per property with a set change within the year;
  - the latest statement;
  - Realm isolation; one snapshot.
- **Statements:**
  - create with its order of checks;
  - idempotency;
  - void as a no-op;
  - the comparison following a later correction;
  - concurrency of a statement against a void of the Loan (RC sees it; RR past the repository `40001`), with a counter-check;
  - the schema past the repository (a `VOID` Loan, before the debt, inserted as `VOID`, an edit, a delete), each with a counter-check.
- **API:** every `400`, the error mapping, `perProperty`, the Money format of signed values.

## 41.7 Closing a Loan and refinancing (VC-3-07, implemented: migration 0029)

Decision P3-D7 of `docs/development/phase-3-plan.md`. A Loan ends by `close`: repaid, taken over by another Loan, or for another reason. Refinancing with another lender (Umschuldung) is a new Loan (§41.1) plus closing the old one as `REFINANCED`. With the same lender (Anschlussfinanzierung) it is a new terms period (§41.2). There is no `refinance` command.

- **Domain owner:** Financing. **Authorization:** as §41.1.
- **Status:** `ACTIVE` → `CLOSED`, final (§41.1). A `CLOSED` Loan is never voided (`409 LOAN_CLOSED`, §41.1) and never amended (`409 LOAN_NOT_ACTIVE`).

### `POST /api/v1/loans/{loanId}/close`

- **Body** (strict):
  - `closingDate` (business date, required);
  - `reason` (`REPAID` | `REFINANCED` | `OTHER`, required);
  - `refinancedByLoanId` (UUID): required for `REFINANCED` (`400 REQUIRED`), refused otherwise (`400 NOT_ALLOWED_FOR_REASON`); the Loan itself is `400 SELF_REFERENCE`;
  - `closingNote` (trimmed, 1–500): required for `OTHER` (`400 REQUIRED`), optional otherwise.
- **Order of checks:**
  1. `400`;
  2. Loan unknown or foreign → `404` (`details.loanId`);
  3. the Loan `CLOSED` with exactly these values → `200` no-op (below); `CLOSED` with others, or `VOID` → `409 CONFLICT` with `reason = "LOAN_NOT_ACTIVE"` and `details.status`;
  4. `closingDate` before `debtFrom` → `422 CLOSING_BEFORE_DEBT` with `details.debtFrom`;
  5. `REFINANCED`: the named Loan unknown or foreign → `404` with `details.refinancedByLoanId`; not `ACTIVE` → `422 REFINANCING_LOAN_NOT_ACTIVE` with `details.status`. Requiring `ACTIVE` also rules out a cycle: a Loan that is closed cannot take over another.
  6. a split with this `loanId` that could still count, on a Transaction booked after `closingDate` → `409 CONFLICT` with `reason = "SPLITS_AFTER_CLOSING"` and `details.transactionIds` (booking-date order). Closing must not leave a counting or open split behind it (review on #71):
     - **these count:** splits of **current** Transactions (`CONFIRMED`, `RECONCILED`, not a reversal) and of **open** ones (`IMPORTED`, `UNREVIEWED`, `CLASSIFIED`, and `IGNORED`, which `restore` can bring back, §31);
     - **these do not:** a `CORRECTED` original and its reversal. They cancel out exactly (0014 mirrors `loan_id`), §41.6 never counts them, and they are frozen, so they could never be removed.
     - A payment booked on the old Loan after the date by mistake (typical at a refinancing date) is corrected first, and the close then passes.
  7. `REPAID`: the actual remaining debt on `closingDate` (§41.6, by the counted splits) is not 0 → `409 CONFLICT` with `reason = "REMAINING_DEBT_NOT_ZERO"` and `details.actual` (signed Money: positive while debt is left, negative when more was paid);
  8. `If-Match` → `412`.
- **Success:** `200` with the Loan (`status = CLOSED`, `closingDate`, `closingReason`, `refinancedByLoanId`, `closingNote`, `version` + 1).
  - AuditRecord `CLOSED` with the values and `settledAmount`: the actual remaining debt on `closingDate`, signed. It is 0 for `REPAID`. For `REFINANCED` it is the amount the other Loan took over (P3-D7).
  - A repeat with the same values is a `200` no-op without a new version or AuditRecord, answered regardless of `If-Match` (as §41.1's void).
- **Locks (P3-D8):** the Loan `FOR UPDATE`, and with `REFINANCED` both Loans in id order; then the splits and their Transactions are read. No Transaction is locked: Loan writers never do.
- **The `REPAID` check holds at closing.** The ledger stays the truth (ADR-015): a reversal or correction of a payment dated on or before `closingDate` stays allowed after closing (§41.5). The read then shows the deviation in `closing.actualOnClosingDate` (below), rather than the close being undone.

### Effects of `CLOSED`

- **Splits (§41.5, the guard of 0027):**
  - a split with the Loan's `loanId` on a Transaction booked **after** `closingDate` is refused: `409 CONFLICT` with `reason = "LOAN_CLOSED"` and `details.loanId`, `details.closingDate`. Its position in the order of checks is right after the `VOID` check of §41.5;
  - a **reversal** is exempt. It takes the original's booking date, so it is allowed whenever the original was;
  - a replacement booked after `closingDate` is refused like any new split;
  - splits on or before `closingDate` stay allowed, e.g. a payment found later.
- **A Transaction's booking date (§31.3 amend):** moving an unconfirmed Transaction's booking date after the `closingDate` of a Loan that one of its splits names is refused the same way (`409 LOAN_CLOSED`). Otherwise an amend would carry a split past the date.
- **Remaining debt (§41.6):**
  - after `closingDate` `actual` and `planned` are 0, and so is `difference`. With `NO_TERMS`, `planned` and `difference` stay `null`. `principalPaid` stays the sum of what was paid. For `REFINANCED` it is not `principalOriginal`: the rest was taken over, not paid;
  - on and before `closingDate` the values are derived as for an `ACTIVE` Loan;
  - the response gains `closing`: `{ closingDate, reason, refinancedByLoanId, actualOnClosingDate }`, or `null`. `actualOnClosingDate` is derived now, so a later correction shows here;
  - per property: the zeros are distributed as any amount (each part 0), still by the set covering `asOf`.
- **Payments (§41.6):** unchanged. No split lies after `closingDate`.
- **Schedule (§41.4):**
  - entries with `paymentDate` after `closingDate` are omitted;
  - the summary covers the entries left;
  - `endReason` is `CLOSED` when an entry was omitted. Otherwise it is unchanged: a plan that was paid off or matured on or before the closing keeps its reason.
  - `SCHEDULE_END_REASONS` becomes `PAID_OFF`, `MATURITY`, `PAYMENT_CAP`, `CLOSED`, `NO_TERMS`.
- **Payment proposal (§41.5):** from that schedule. A Transaction booked after `closingDate` → `409 CONFLICT` with `reason = "LOAN_CLOSED"` and `details.closingDate`, after the `VOID` check, since its splits would be refused.
- **Terms and allocations (§41.2, §41.3):** create and void stay refused (`409 LOAN_NOT_ACTIVE`, as today). A closed contract gets no new conditions, and its last set stays open-ended, so it covers every day after the closing.
- **Statements (§41.6):**
  - create on a `CLOSED` Loan is allowed with `statementDate` on or before `closingDate`, e.g. the lender's final statement;
  - a later date → `422 STATEMENT_AFTER_CLOSING` with `details.closingDate`, after `STATEMENT_BEFORE_DEBT`;
  - void stays allowed;
  - the comparison is unchanged: `actualOnDate` on a date on or before `closingDate`.

### In the database (migration 0029)

- **`loan` gains:**
  - `closing_date date`;
  - `closing_reason text` in (`REPAID`, `REFINANCED`, `OTHER`);
  - `refinanced_by_loan_id uuid`, with a composite foreign key `(refinanced_by_loan_id, mre_realm_id)` to `loan`;
  - `closing_note text` (1–500, trimmed).
- **CHECKs on `loan`:**
  - `(status = 'CLOSED') = (closing_date IS NOT NULL)`, and the same for `closing_reason`;
  - `(closing_reason = 'REFINANCED') = (refinanced_by_loan_id IS NOT NULL)`;
  - `closing_reason <> 'OTHER' OR closing_note IS NOT NULL`;
  - `refinanced_by_loan_id <> id`;
  - `closing_date >= coalesce(disbursement_date, start_date)`.
- **`loan_frozen`:** the closing columns are set only in the step `ACTIVE` → `CLOSED`, and fixed after it. 0024's trigger already gives this together with the CHECKs: the CHECKs allow the columns only on a `CLOSED` row, and a `CLOSED` row is final. The step's `version` + 1 rule is unchanged.
- **`loan_close_guard`** (before update, `WHEN (OLD.status <> 'CLOSED' AND NEW.status = 'CLOSED')`):
  - refuses a split of the Loan on a Transaction booked after `closing_date` whose status is not `CORRECTED` and whose `correction_role` is not `REVERSAL` (`SPLITS_AFTER_CLOSING`, the rule of check 6);
  - for `REPAID`, refuses a counted `LOAN_PRINCIPAL` sum up to `closing_date` other than `principal_original` (`REMAINING_DEBT_NOT_ZERO`);
  - for `REFINANCED`, writes the named Loan's row (P3-D8's no-op, `RETURNING status`) and refuses one not `ACTIVE`. A concurrent void of that Loan then serialises with the close. A missing or self reference is left to the CHECKs, since BEFORE triggers fire before them.
- **`transaction_split_loan` (0027):**
  - after the `VOID` refusal, refuses a `CLOSED` Loan when the Transaction's `booking_date` is after `closing_date` and its `correction_role` is not `REVERSAL` (`LOAN_CLOSED`);
  - it still writes the Loan row first, so a close and a split write serialise on it;
  - the trigger keeps its name and so its place after `transaction_split_frozen` (review on #67).
- **`ledger_transaction_loan_closing`** (before update of `booking_date` on `ledger_transaction`, when it changes):
  - writes the rows of the Loans the Transaction's splits name, in id order (P3-D8's Transaction → Loan);
  - refuses when one is `CLOSED` and the new date is after its `closing_date` (`LOAN_CLOSED`).
- **`loan_balance_statement_append` (0028):** also refuses a `statement_date` after a `CLOSED` Loan's `closing_date` (`STATEMENT_AFTER_CLOSING`).
- Not in the database: the effects on the reads (derived), and the order of checks.

### Concurrency

- **Close against a split write:** they serialise on the Loan row. The split guard writes it after the Transaction lock; close locks it `FOR UPDATE`.
  - Under READ COMMITTED whichever comes second sees the other's result:
    - a close that waited answers `SPLITS_AFTER_CLOSING` (or `REMAINING_DEBT_NOT_ZERO`);
    - a split that waited answers `LOAN_CLOSED`.
  - Under REPEATABLE READ the second fails to serialise (`40001`).
- **Close against an amend of a booking date:** the same, on the Loan row written by `ledger_transaction_loan_closing`.
- **`REFINANCED` against a void of the named Loan:**
  - the close writes that Loan's row. A void that waited sees the `CLOSED` Loan naming it under READ COMMITTED and is refused with `LOAN_REFINANCES` (below); under REPEATABLE READ a stale void fails to serialise (`40001`);
  - a void that came first leaves the named Loan `VOID`, and the close that waited answers `REFINANCING_LOAN_NOT_ACTIVE`;
  - the close repository locks both Loans in id order, so two closes naming each other cannot deadlock. Only one of them can pass, since the second finds the other `CLOSED`.

### A Loan that took over another is never voided (review on #71)

- **Why:** a `CLOSED` Loan with `REFINANCED` names its successor, and its AuditRecord's `settledAmount` is the amount that Loan took over. `CLOSED` is final. A void of the successor would leave the reference pointing at a Loan that counts nowhere, and the settled amount taken over by nobody. That could never be repaired.
- **`POST /loans/{id}/void`** (§41.1) gains a refusal after `LOAN_HAS_SPLITS`: a `CLOSED` Loan names this one as `refinancedByLoanId` → `409 CONFLICT` with `reason = "LOAN_REFINANCES"` and `details.loanIds` (in id order).
  - Before the old Loan is closed, the successor can still be voided, e.g. a wrongly entered one. A close naming it then answers `REFINANCING_LOAN_NOT_ACTIVE`.
- **In the database:** `loan_void_unreferenced` (0027) also refuses the step to `VOID` while a `CLOSED` Loan names the Loan in `refinanced_by_loan_id` (`LOAN_REFINANCES`). With the close guard's write on the named Loan's row, a void and a close naming it cannot both commit past the repository either.
- **Locks:** the void locks its Loan `FOR UPDATE` and reads the Loans naming it; no other row is locked. A close naming it writes that row too, so the two serialise as above.

### Tests (VC-3-07)

- **Domain:**
  - the order of checks;
  - `REPAID` with 0, a rest and an overpayment;
  - `REFINANCED` with `settledAmount`;
  - the no-op;
  - remaining debt on and after `closingDate`, including `NO_TERMS` and per property;
  - the schedule cut with `endReason = CLOSED`, and a plan paid off before the closing keeping `PAID_OFF`;
  - the proposal after closing;
  - a counter-check: the reads without the closing rule.
- **Repository:**
  - Realm isolation;
  - the refinancing Loan unknown, foreign, `VOID` or `CLOSED`;
  - `SPLITS_AFTER_CLOSING` for a current, an unconfirmed and an `IGNORED` split; not for a `CORRECTED` original and its reversal: the refinancing scenario (a payment booked on the old Loan after the date, corrected to the new one, then the close passes), with a counter-check (the rule counting every status);
  - the audit record with `settledAmount`;
  - after closing:
    - a split after `closingDate` refused, one on it allowed;
    - a reversal of an earlier payment allowed;
    - a replacement after it refused;
    - an amend of a booking date past it refused;
  - statements before and after `closingDate`;
  - terms and allocations refused.
- **Concurrency**, RC and RR, each with a counter-check (the guard's Loan write → `FOR SHARE` turns RR red):
  - close against a split write, both orders;
  - close against a booking-date amend;
  - `REFINANCED` against a void of the named Loan, both orders; a counter-check: `loan_close_guard` without the write on the named Loan's row turns the RR test red;
  - two booking-date amends of Transactions naming two Loans in opposite order: no deadlock (id order, as #68), with a counter-check (`ledger_transaction_loan_closing` in position order);
  - the split guard's reversal exemption removed (counter-check: a reversal after the close refused).
- **Void of a successor (`LOAN_REFINANCES`):** refused after the close and allowed before it, in the repository and past it, each with a counter-check.
- **Schema past the repository**, each with a counter-check:
  - every CHECK above;
  - the closing columns changed after closing, or set without the step;
  - `loan_close_guard`'s three refusals;
  - the split guard's closing rule with the reversal exempt;
  - the booking-date trigger;
  - the statement rule.
- **API:**
  - every `400`;
  - the error mapping;
  - `closing` in the remaining-debt read;
  - the schedule's `CLOSED`.

## Amendment of 2026-12-23: the cockpit's step F4, correction and closing (VC-X-124, decided: no migration)

**Status:** decided (Entscheidung des Projektinhabers, 2026-12-23: questions 1–6 as proposed, with the go for the ui-guide passage in the version of 05a77d7; below). Two code PRs, each with its own go to start and to merge: **code PR 1 (rules 1–5, 7–9) implemented in #585** (go to start on 2026-12-23: „Erster F4-Code-PR, Aktionen und Ungültigsetzen: Go.“; below, "As implemented (VC-X-124, code PR 1)"); **code PR 2 (rule 6, the tax confirmation) implemented in #591** (go to start on 2026-12-24: „F4 Teil 2 (Steuerbestätigung, Regel 6 von #582): Go.“; below, "As implemented (VC-X-124, code PR 2)"). Step F4 is complete. A cockpit specification: the backend of §41.1, §41.2, §41.3, §41.6, §41.7 and §58E Part 3 (`taxation.md`) is built and unchanged; this section says how the cockpit's area „Finanzierung“ offers its corrections and its closing (step F4 of Issue #409). The passage for `docs/development/ui-guide.md` §6.8 („Wie gebaut (Schritt F4)“) is part of this pull request, with the project owner's go in the version of 05a77d7 (question 5, below).

**What it adds:** in the cockpit only: correcting a Loan (`amend`), closing it (`close`), voiding it (`void`); voiding the last terms period and the last allocation set; voiding a bank confirmation; reading, recording and withdrawing the tax confirmation of an allocation set. **Unchanged guarantees:** every route, field, status and error answer of the backend (only the type contract `client-contract.ts` gains the input and answer types of routes the backend already has, by exporting their schemas, which Issue #409 allows: „Keine Backend-Änderung außer `export` für Typen“); nothing is deleted or overwritten (§41: void and append, never edit); no figure is computed in the cockpit; the construction-period interest is **not** part of F4 (owner, 2026-12-23: since #548 its create and confirm are locked); Realm isolation.

#### The decided basis (verbatim)

The project owner on 2026-12-23:

> Go für **Schritt F4 der Finanzierung zuerst**, dann Kautionen.
>
> Gründe: Finanzierung ist der angefangene P1-Bereich; F1 bis F3 sind gebaut, und ein Bereich ohne Korrektur und Abschluss ist für den Produktivstart nicht fertig. Wer sich beim Anlegen vertippt, muss `amend` und `void` in der Oberfläche haben, nicht nur in der API. Die Steuerbestätigung einer Zuordnung aus F4 wirkt zudem in die Steuerjahressicht. Kautionen hat im Cockpit heute nichts, und die P1-Reihenfolge stellt es ohnehin hinter die Finanzierung; ein zweiter halbfertiger Bereich hilft niemandem.
>
> Zum Umfang von F4 nach Issue #409: `amend`, `close`, `void` des Darlehens, `void` einer Konditionsperiode und einer Zuordnung, jeweils mit Rückfrage und Pflichtgrund; Steuerbestätigungen einer Zuordnung lesen und erfassen; Bankbestätigung ungültig setzen (ui-guide §6.8 verweist darauf). **Nicht** in F4: die Unterseite Bauzeitzinsen. Seit #548 ist das Anlegen und Bestätigen gesperrt, eine Oberfläche dafür wäre eine Seite ohne Funktion; bestehende Nachweise, falls je welche existieren, bleiben API-Sache. Sprache nach ui-guide §4.4: „Ungültig setzen“, „Zeitraum beenden“, „Korrigieren“, nie „Löschen“.
>
> Spec-PR wie üblich mit offenen Fragen; der ui-guide-Abschnitt braucht mein Go auf dem Spec-PR. Danach ohne weiteres Nachfragen der Spec-PR für Kautionen.

Issue #409, step F4: „`amend`, `close`, `void` des Darlehens, `void` einer Periode oder Zuordnung, jeweils mit Rückfrage und Pflichtgrund; Steuerbestätigung einer Zuordnung (`tax-confirmations`) lesen und erfassen.“

#### As the code stands (main 14936b5)

Backend (`services/de-backend/src/api/`), unchanged since the cockpit's pin 5814835 for these files:

| Action | Route | Body | Checks and refusals (in order) |
|---|---|---|---|
| Correct the Loan | `POST /loans/{loanId}/amend` (`loans.ts:235`, §41.1) | any of `lenderPartyId`, `borrowerPartyIds`, `maturityDate`, `contractNumber`, `sourceReferences`, `notes`; **no reason field**; `principalOriginal`, `startDate`, `disbursementDate`, `acquisitionId` `400 NOT_AMENDABLE` | `404`; `409 LOAN_NOT_ACTIVE`; `400 LENDER_IS_BORROWER`, `NOT_AFTER_DISBURSEMENT`; equal values `200` no-op; Party `404`, `422 PARTY_INACTIVE`; `412` |
| Void the Loan | `POST /loans/{loanId}/void` (`loans.ts:262`) | `{ reason }` 1–500 | VOID `200` no-op; `409 LOAN_CLOSED`; `409 LOAN_HAS_SPLITS { transactionIds }` (any split, reversals included); `409 LOAN_REFINANCES { loanIds }`; `412` |
| Close the Loan | `POST /loans/{loanId}/close` (`loans.ts:285`, §41.7) | `closingDate`, `reason` `REPAID`\|`REFINANCED`\|`OTHER`, `refinancedByLoanId` (only and required for `REFINANCED`, not its own id), `closingNote` 1–500 (required for `OTHER`) | `404`; same values `200` no-op, else `409 LOAN_NOT_ACTIVE`; `422 CLOSING_BEFORE_DEBT { debtFrom }`; successor `404`, `422 REFINANCING_LOAN_NOT_ACTIVE`; `409 SPLITS_AFTER_CLOSING { transactionIds }`; REPAID only `409 REMAINING_DEBT_NOT_ZERO { actual }`; `412` |
| Void a terms period | `POST /loans/{loanId}/terms/{termsId}/void` (`loan-terms.ts:159`, §41.2) | `{ reason }` | `404`; VOID `200`; `409 LOAN_NOT_ACTIVE`; `409 TERMS_NOT_LAST { laterTermsId }`; `412` |
| Void an allocation set | `POST /loans/{loanId}/allocations/{allocationSetId}/void` (`loan-allocations.ts:232`, §41.3) | `{ reason }` | as terms, `409 ALLOCATION_NOT_LAST { laterAllocationSetId }` |
| Void a bank confirmation | `POST /loans/{loanId}/balance-statements/{statementId}/void` (`loan-debt.ts:114`, §41.6) | `{ reason }` | `404`; VOID `200`; Loan VOID `409 LOAN_NOT_ACTIVE`; `412`; allowed on a CLOSED Loan |
| Tax confirmations | `GET`, `POST` and `POST …/{confirmationId}/withdraw` under `/loans/{loanId}/allocations/{allocationSetId}/tax-confirmations` (`tax-statements.ts`, `taxation.md` §58E Part 3) | confirm `{ reason, advisorPartyId? }`; withdraw `{ reason }` | confirm: `404`s, `409 NOTHING_TO_CONFIRM { cause }` (`LOAN_VOID`, `SET_VOID`, `NOT_PURCHASE_PRICE`, `SINGLE_ENTRY`), an ACTIVE one `200` no-op, else `201`; withdraw: `404`, WITHDRAWN `200`, `412` |

If-Match is optional on every command (a missing header is no check; a mismatch `412 VERSION_CONFLICT`); list items carry `version`, no ETag. Only the confirm reads an `Idempotency-Key`. A tax confirmation applies only to a **multi-entry `PURCHASE_PRICE`** set; it makes the item flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` informative in the tax-year view, so the year can become `final`; it changes no figure.

Cockpit (`webapps/cockpit/src/`):

- None of these routes is called; `api/loans.test.ts:247` pins that („the F4 routes are not used yet“). `getLoan` returns the Loan's ETag „for the commands of F4“ (`api/loans.ts:65`).
- The views already show the results: „Ungültig gesetzt“ with the reason on the Loan (`ui/financing/LoanDetail.tsx:150-164`), terms, sets and statements; „Abgeschlossen“ with `closingReasonText` (`financing-labels.ts:56-62`). Hints already promise voiding: „…lässt sich nur als letzte ungültig setzen und neu erfassen“ (`TermsTab.tsx:356`, `AllocationTab.tsx:395`), „Ein falsch erfasstes Darlehen wird ungültig gesetzt und neu erfasst“ (`LoanCreate.tsx:472`).
- The cockpit creates only `MANUAL` sets (`financing/loan-draft.ts:313`), so a set that takes a tax confirmation exists only when it was created through the API; the tax-year view is not in the cockpit.
- `useIntentCommand` (`ui/financing/form-parts.tsx:30`) is for creates with an Idempotency-Key, without If-Match. The precedent of a void with a required reason, a confirmation step and If-Match with 412 is „Zuordnung aufheben“ in `ui/rent/MreActions.tsx` (`useCommand` of `ui/rent/use-command.ts`, `ConfirmStep`).
- `financingRefusalText` knows only `LOAN_NOT_ACTIVE` among the 409 reasons (`financing-labels.ts:174-177`); any other 409 falls to the text „derselbe Vorgang wurde schon mit anderen Angaben gesendet“ (`:200`), which is wrong for every refusal of F4.
- `client-contract.ts` has no type for the amend, close and void bodies (non-exported in `loans.ts:96/112/114`, `loan-terms.ts:96`, `loan-allocations.ts:171`, `loan-debt.ts:46`) nor for the tax confirmation (`tax-statements.ts:59-60`; `confirmationDto` is exported; the name `confirmBody` is taken by the rent import, `client-contract.ts:26`).
- ui-guide §6.8 ends with „Ungültig setzen kommt mit Schritt F4.“ (line 419); §4.4 line 132: „„Ungültig setzen“, „Zeitraum beenden“, „Zuordnung aufheben“, „Stornieren“ und „Korrigieren“ nicht als einheitliches „Löschen“ übersetzen.“

#### The rule (decided)

1. **One pattern for every command (open question 1).** Each action is a button that opens its form in place; the form ends in `ConfirmStep` („Rückfrage“) quoting what will be sent, the reason as „Grund: „…““; nothing is sent before „Ja, …“. Every command sends **If-Match**: the Loan's ETag for the Loan's commands, `ifMatchForVersion(item.version)` for a period, set, statement or confirmation. The one exception is recording a tax confirmation: its route reads no If-Match and there is no version yet (`tax-statements.ts:167-184`); it sends an Idempotency-Key instead (rule 6). On `412`: „Das wurde seit dem Laden geändert. Es wurde nichts gesendet.“ with „Aktuellen Stand laden“; the draft (reason, fields) is kept and the user decides again (ui-guide §7.3). On every other refusal the view reads again and shows the reason's text (rule 8). A `200` no-op is reported as „Bereits so erfasst.“ No success toast; the changed row is the confirmation (§4.4).
2. **The reason (open question 2).** Every void and the withdraw of a confirmation need a reason: one field „Grund“ (required, 1–500 characters, trimmed; checked in the form as `checkReason` does in `ui/rent/DecisionActions.tsx`). The close takes its reason as the backend does: the choice „Zurückgezahlt“ / „Umgeschuldet“ / „Sonstiges“, with „Bemerkung“ required for „Sonstiges“ (`closingNote`). **The correction has no reason field**: the backend has none (§41.1), and a field the backend does not store would be a promise DE does not keep; the Rückfrage lists the changed values „vorher → nachher“.
3. **Überblick, the Loan's actions** (only while the Loan is `ACTIVE`; open question 3):
   - **„Korrigieren“**: the fields that may change (Kreditgeber, Darlehensnehmer, Laufzeitende, Vertragsnummer, Quellen, Notizen), prefilled; the fixed fields (Betrag, Beginn, Auszahlung, Erwerb) shown read-only with „Nicht änderbar: Darlehen ungültig setzen und neu erfassen.“ Only changed fields are sent; with none changed, „Nichts geändert.“ and nothing is sent.
   - **„Darlehen abschließen“**: Abschlusstag, Grund, for „Umgeschuldet“ the successor chosen from the Realm's `ACTIVE` Loans (`GET /loans?status=ACTIVE`, the Loan itself left out), for „Sonstiges“ the Bemerkung. Below: „Nach dem Abschluss nimmt das Darlehen keine Konditionen und Zuordnungen mehr an; die Restschuld ist ab dem Folgetag 0,00 €.“
   - **„Ungültig setzen“**: the reason; the warning „Ein ungültiges Darlehen zählt nirgends mehr. Es lässt sich nicht zurücknehmen.“ Refused with `LOAN_HAS_SPLITS`: the text names the bookings with links („Das Darlehen ist in 3 Buchungen zugeordnet. Zuerst die Zuordnung in diesen Buchungen ändern oder das Darlehen korrigieren.“).
   - A `CLOSED` Loan offers none of the three; its successor appears as a link „Nachfolgedarlehen: {Name}“ instead of the id under „Technische Angaben“.
4. **Konditionen and Zuordnung: „Ungültig setzen“ only on the last `VALID` period or set** (§41.2, §41.3), only while the Loan is `ACTIVE`; the hint below the form stays (it already says so). `409 TERMS_NOT_LAST` / `ALLOCATION_NOT_LAST` (a later one appeared meanwhile) reads again and names the later one.
5. **Bankbestätigungen: „Ungültig setzen“** on each `VALID` statement, also on a `CLOSED` Loan (§41.7), with the reason; ui-guide §6.8's sentence „Ungültig setzen kommt mit Schritt F4.“ becomes true.
6. **Tax confirmation of a set (open question 4).** In Zuordnung, on each **multi-entry `PURCHASE_PRICE`** set only (for every other set nothing is shown; DE needs no confirmation there):
   - **reading:** `GET …/tax-confirmations` when the set is shown; the ACTIVE one as „Steuerlich bestätigt am {Datum}: {Grund}“ with the advisor's name when `advisorPartyId` is set; withdrawn ones under „Frühere Bestätigungen“;
   - **„Steuerlich bestätigen“** (none ACTIVE, the set `VALID`, the Loan not `VOID`): Grund (required), optional „Steuerberater“ (a Party of the Realm), the hint „Ihre eigene Angabe: Der Kaufpreisschlüssel dieses Satzes gibt die Nutzung und die steuerliche Zuordnung der Zinsen wieder. DE prüft das nicht.“, with an Idempotency-Key per intent (`useIntentCommand`'s rule: „Erneut senden“ reuses it);
   - **„Bestätigung zurückziehen“** with a reason and If-Match;
   - no text says „schriftlich“; the label is „Steuerlich bestätigt“, never „vom Steuerberater bestätigt“ unless an advisor is named (then „Steuerberater: {Name}“ beside it).
7. **Contract and pin.** `client-contract.ts` gains the input types `AmendLoanInputDto`, `CloseLoanInputDto`, `VoidInputDto` (one reason-only type, the void bodies are equal), `TaxConfirmationDto`, `CreateTaxConfirmationInputDto` (alias, no clash with the rent import); the backend exports the schemas, nothing else. The pin stays (no backend change); `USED_ROUTES` gains the nine routes; `api/loans.test.ts`'s counter-check is replaced by a positive list.
8. **Refusal texts** (`financing-labels.ts`, rule 6 of §7.4): one German text per new reason, with its details: `LOAN_CLOSED`, `LOAN_HAS_SPLITS` (links), `LOAN_REFINANCES` (links), `TERMS_NOT_LAST`, `ALLOCATION_NOT_LAST`, `SPLITS_AFTER_CLOSING` (links), `REMAINING_DEBT_NOT_ZERO` („Restschuld am Abschlusstag laut Buchungen: {actual}. Zurückgezahlt geht erst bei 0,00 €.“), `NOTHING_TO_CONFIRM` per cause, `CLOSING_BEFORE_DEBT`, `REFINANCING_LOAN_NOT_ACTIVE`, `PARTY_INACTIVE`, `NOT_AMENDABLE`, `SELF_REFERENCE`; the fallback for an unknown 409 reason becomes neutral („Der Vorgang wurde abgelehnt ({reason}). Bitte die Seite neu laden.“).
9. **Words** (ui-guide §4.4): „Ungültig setzen“, „Korrigieren“, „Darlehen abschließen“, „Steuerlich bestätigen“, „Bestätigung zurückziehen“; never „Löschen“. „Zeitraum beenden“ is not used in F4 (no F4 action ends a period without voiding it).

#### Edge cases (decided)

1. A Loan voided or closed meanwhile (`409 LOAN_NOT_ACTIVE`, `LOAN_CLOSED`): read again; the actions disappear with the status.
2. Close with `REPAID` while bookings are missing: `REMAINING_DEBT_NOT_ZERO` shows `actual`; the user books the missing payments or chooses another reason.
3. The successor list is empty: „Umgeschuldet“ shows „Zuerst das neue Darlehen anlegen.“ with a link to „Darlehen anlegen“.
4. A correction that names an inactive Party: `422 PARTY_INACTIVE` at the field.
5. The last period voided leaves none: the Loan shows the existing text for a Loan without terms (F1).
6. A tax confirmation on a set voided later: the confirmation stays listed (withdraw still possible, §58E); the set shows „Ungültig gesetzt“.
7. A `200` no-op after a stale page (the same values, the same reason): „Bereits so erfasst.“, the view reads again.
8. 390 px: every form in one column, the Rückfrage below the form, no side scroll.

#### Effect on existing clients and tests

- Backend: only `export` of seven schemas; no behaviour, no golden moves. `client-contract.ts` gains types; its type test runs on them.
- Cockpit: `api/loans.test.ts:239-258` changes (the counter-check becomes the positive list); the area's existing tests stay green; fixtures gain nothing (the DTOs already carry `status`, `voidedAt`, `voidReason`, the closing fields and `version`).

#### Tests the implementation needs

1. Per command: the exact request (path, body, `If-Match` from the ETag or `version`), nothing sent before „Ja“, the reason required (empty and 501 characters refused in the form), the `200` no-op text.
2. `412`: the draft kept, „Aktuellen Stand laden“ reads again, nothing re-sent by itself.
3. Each refusal of rule 8 shows its text with its details (links for `transactionIds`, `loanIds`); the neutral fallback for an unknown reason.
4. The correction: only changed fields sent; no change → nothing sent; the fixed fields not editable.
5. The close: `refinancedByLoanId` only with „Umgeschuldet“, the Loan itself not in the list; `closingNote` required with „Sonstiges“.
6. Void of terms and sets offered only on the last `VALID` one and only while `ACTIVE`; statements also on `CLOSED`.
7. Tax confirmation: shown only for a multi-entry `PURCHASE_PRICE` set; the Idempotency-Key reused on „Erneut senden“; withdraw with If-Match; no text contains „schriftlich“.
8. The browser walk (`browser-e2e`, a new file beside `durchstich.spec.ts`, which is at its size limit): correct a Loan, void the last period, close a Loan with „Zurückgezahlt“ refused and then „Sonstiges“, void a statement.

#### Mutations

Each applied alone must turn a test red:

1. a command other than recording a tax confirmation sent without If-Match;
2. a void sent with an empty reason;
3. the correction sending unchanged fields;
4. „Ungültig setzen“ offered on a period that is not the last;
5. the tax confirmation offered on a `MANUAL` set;
6. `refinancedByLoanId` sent with „Zurückgezahlt“;
7. an unknown 409 reason shown with the „anderen Angaben“ text;
8. a command sent before the Rückfrage's „Ja“.

#### Migration

None (cockpit only; the backend exports types).

#### Release note

With the code, one line under "Added" in `CHANGELOG.md`: Im Cockpit lassen sich Darlehen korrigieren, abschließen und ungültig setzen, die letzte Konditionsperiode, die letzte Zuordnung und Bankbestätigungen ungültig setzen und Zuordnungen nach Kaufpreisen steuerlich bestätigen.

#### Open questions (decided below)

1. **The pattern.**
   - **Proposal:** the form in place with `ConfirmStep`, If-Match always (also where the backend would accept none), 412 keeps the draft, as rule 1 („Zuordnung aufheben“ of the area Mieten is the model).
   - **Alternative:** a modal dialog per action. ui-guide has no modal pattern so far; the area would differ from Mieten and Buchungen.
2. **The correction without a reason.**
   - **Proposal:** no reason field (the backend stores none); the Rückfrage shows „vorher → nachher“; the AuditRecord keeps the change.
   - **Alternative A:** a required „Grund“ written into `notes`. It would mix the Loan's notes with the history and overwrite them.
   - **Alternative B:** a backend change (a `reason` on `amend`): outside F4 („Keine Backend-Änderung außer `export` für Typen“), a spec of its own.
3. **The Loan's actions and the word for closing.**
   - **Proposal:** „Korrigieren“, „Darlehen abschließen“, „Ungültig setzen“ on the Überblick, only while `ACTIVE`; „Darlehen abschließen“ fits the status „Abgeschlossen“ the area shows.
   - **Alternative:** „Zeitraum beenden“ for the close, as §4.4 lists it; it reads as ending a period, not as closing a Loan with a reason.
4. **The tax confirmation.**
   - **Proposal:** as rule 6, shown only on multi-entry `PURCHASE_PRICE` sets (today only from the API), with the hint that it is the user's own statement.
   - **Alternative:** leave it out of F4 until the cockpit creates `PURCHASE_PRICE` sets or shows the tax-year view; then no set in the cockpit ever shows it, but nothing is offered that has no visible effect.
5. **Texts and the ui-guide passage.**
   - **Proposal:** the texts of rules 1–9 and the passage „Wie gebaut (Schritt F4)“ in ui-guide §6.8 of this pull request, with the owner's go here; the sentence „Ungültig setzen kommt mit Schritt F4.“ stays until the code PR, which updates it.
   - **Alternative:** other wording given by the owner.
6. **One code PR or two.**
   - **Proposal:** two: (1) the Loan's actions, the voids of periods, sets and statements (rules 1–5, 7–9); (2) the tax confirmation (rule 6). Each is reviewable alone; (2) touches a tax effect.
   - **Alternative:** one code PR for all.

#### Decided (Entscheidung des Projektinhabers, 2026-12-23)

Questions 1–6 as proposed. The project owner:

> Alle sechs wie vorgeschlagen:
>
> 1. **Ablauf:** Formular an Ort und Stelle mit Rückfrage, If-Match immer, 412 behält den Entwurf. Ein Muster für Mieten, Buchungen und Finanzierung; kein Modal.
> 2. **Korrigieren ohne Grundfeld:** ja. Ein Feld, das das Backend nicht speichert, wäre ein Versprechen ohne Deckung; „vorher → nachher“ in der Rückfrage und der Audit-Eintrag `AMENDED` genügen. Die Notizen bleiben Notizen.
> 3. **„Darlehen abschließen“**, nur bei laufendem Darlehen. „Zeitraum beenden“ bleibt der Begriff für Perioden und wird in F4 nicht gebraucht; die Spec sagt das richtig.
> 4. **Steuerbestätigung** nur an Sätzen nach Kaufpreisen mit mehreren Objekten, mit dem Hinweis auf die eigene Angabe. Solche Sätze entstehen heute nur über die API, aber das Cockpit zeigt sie, und was es zeigt, soll es auch bestätigen können.
> 5. **Texte wie formuliert. Go für den ui-guide-Abschnitt** in der Fassung von 05a77d7.
> 6. **Zwei Code-PRs**, erst Aktionen und Ungültigsetzen, dann die Steuerbestätigung. Jeder bekommt sein eigenes Go zum Start und zum Merge; das Go zum Start des ersten gebe ich mit dem Merge von #582.
>
> Merge von #582 nach „Gut zum Merge“.

So: code PR 1 covers rules 1–5 and 7–9, code PR 2 rule 6; each starts and merges only with its own go.

#### As implemented (VC-X-124, code PR 1)

Code PR #585, stacked on #584 (VC-X-121, both change `ui/financing`); paths relative to `webapps/cockpit/src/`. No migration, no route, no behaviour of the backend changes.

1. **Contract and pin (rule 7).** `services/de-backend/src/api/loans.ts` exports `amendBody`, `closeBody` and `voidBody`, nothing else; `client-contract.ts` gains `AmendLoanInputDto` (without the four fixed fields), `CloseLoanInputDto` and `VoidInputDto` (the void bodies of a terms period, a set and a statement are equal to the Loan's). The tax confirmation's types come with code PR 2. The pin stays (5c0bbee); `USED_ROUTES` gains the six routes of this PR; `api/loans.test.ts`'s counter-check is replaced by a positive list, which also pins that the three tax-confirmation routes are not used yet.
2. **The client (rule 1).** `api/loan-commands.ts`: `amendLoan`, `closeLoan` and `voidLoan` send the Loan's ETag as `If-Match`, `voidLoanTerms`, `voidLoanAllocation` and `voidBalanceStatement` the row's `version`; none sends an `Idempotency-Key`. An answer for another Realm, Loan or row is refused, never shown.
3. **One pattern (rules 1, 2).** `ui/financing/command-parts.tsx`: `useF4Command` (over `useCommand` of the area Mieten: one request per click, a late answer after leaving ignored), `CommandAnswer` (the 412 with „Das wurde seit dem Laden geändert. Es wurde nichts gesendet.“ and „Aktuellen Stand laden“, which reads again only when pressed; every other refusal reads the Loan's views again and shows `financingRefusalText` with the bookings and Loans of `transactionIds` and `loanIds` as links; „Erneut senden“ only where the outcome is unknown), `ReasonField` (1–500 characters after trimming, `checkReason` of `rent/reconciliation-rules.ts`) and `VoidAction` (button → reason → „Weiter“ → Rückfrage quoting „Grund: „…““ → „Ja, ungültig setzen“). „Bereits so erfasst.“ when the answer carries the version sent (`changedBy`): the backend answers `200` either way. After every answer but a 412 every read of the Realm's Loans is invalidated (`financingKeys.all`).
4. **Überblick (rule 3).** `ui/financing/LoanActions.tsx`, the section „Darlehen ändern“ between „Angaben zum Darlehen“ and the reviews, only while `ACTIVE`: „Korrigieren“ (the six fields prefilled, the Loan's own Parties choosable even when deactivated since; `financing/loan-commands.ts` `checkAmend` sends only the changed fields, an emptied one as `null`, emptied sources as `[]`; with none, „Nichts geändert.“; `PARTY_INACTIVE` at the field of that Party), „Darlehen abschließen“ (the successors read from `GET /loans?status=ACTIVE` only once the close is opened, this Loan left out; `checkClose` sends `refinancedByLoanId` only with „Umgeschuldet“ and the note only when written) and „Ungültig setzen“. A `CLOSED` Loan shows „Nachfolgedarlehen“ as a link named by the successor's lender, and its id no longer under „Technische Angaben“.
5. **Konditionen, Zuordnung, Bankbestätigungen (rules 4, 5).** `lastValid` picks the `VALID` entry with the latest `validFrom`; only it carries „Ungültig setzen“, only while `ACTIVE`. Each `VALID` statement carries it while the Loan is not `VOID` (also `CLOSED`, §41.7).
6. **Refusal texts (rule 8).** `financing-labels.ts`: the 409 reasons `LOAN_CLOSED`, `LOAN_HAS_SPLITS`, `LOAN_REFINANCES`, `TERMS_NOT_LAST`, `ALLOCATION_NOT_LAST`, `SPLITS_AFTER_CLOSING`, `REMAINING_DEBT_NOT_ZERO` (with `actual`), the 422 codes `CLOSING_BEFORE_DEBT` and `REFINANCING_LOAN_NOT_ACTIVE` (`PARTY_INACTIVE` was there), the field codes `NOT_AMENDABLE` and `SELF_REFERENCE`; a 409 with an unknown reason now reads „Der Vorgang wurde abgelehnt ({reason}). Bitte die Seite neu laden.“, a 409 without a reason (an Idempotency-Key reused with another body, §15) keeps its text. `NOTHING_TO_CONFIRM` comes with code PR 2.
7. **ui-guide §6.8:** the sentence „Ungültig setzen kommt mit Schritt F4.“ now says that a statement is voided with a reason (decided, question 5). The passage „Wie gebaut (Schritt F4)“ is unchanged.
8. **Tests.** `api/loan-commands.test.ts` (test 1 at the client), `financing/loan-commands.test.ts` (tests 4–6 as pure functions), `ui/financing/financing-f4.test.tsx` (tests 1–6 in the area), `ui/label-prototype.test.ts` (the neutral fallback), `api/loans.test.ts` and `gate/backend-pin.test.ts` (rule 7), and the browser walk `e2e/finanzierung-korrektur.spec.ts` (test 8) on its own Realm K, seeded in `e2e/stack.ts` (`seedCorrections`).
9. **Mutations** 1–4 and 6–8, each applied alone on a copy, each turned a test red; mutation 5 belongs to code PR 2.
10. **Deviation:** none from rules 1–5 and 7–9.
11. **The later entry (rule 4, review of #585).** `409 TERMS_NOT_LAST` and `ALLOCATION_NOT_LAST` read the list again, which moves „Ungültig setzen“ to the later entry and with it the action that was refused. So `TermsTab` and `AllocationTab` keep the answer above the list and name the later entry from the list read again by its start, linked to it (`laterTermsId`, `laterAllocationSetId`; `laterIdOf` in `command-parts.tsx`): „Nicht ungültig gesetzt. Inzwischen gibt es eine spätere Periode, ab {Datum}; nur die letzte gültige lässt sich ungültig setzen.“ (the same for „Zuordnung“). While the later entry is not yet in the list, the action's own text stays as before. `financing-f4.test.tsx` pins both.


#### As implemented (VC-X-124, code PR 2)

Code PR #591; paths relative to `webapps/cockpit/src/`. No migration, no route, no behaviour of the backend changes.

1. **Contract and pin (rule 7).** `services/de-backend/src/api/tax-statements.ts` exports `confirmBody`, nothing else; `client-contract.ts` gains `TaxConfirmationDto` (from `confirmationDto`, already exported) and `CreateTaxConfirmationInputDto` (from `confirmBody`, imported under another name: `confirmBody` is the rent import's). The withdraw takes `VoidInputDto` (its body is the same reason-only body). The pin stays (5c0bbee); `USED_ROUTES` gains the three routes; `api/loans.test.ts`'s positive list now holds them too.
2. **The client (rules 1, 6).** `api/tax-confirmations.ts`: `listTaxConfirmations`, `confirmAllocationSet` (an `Idempotency-Key`, no `If-Match`; the answer's `201` or `200` tells `created`) and `withdrawTaxConfirmation` (the confirmation's `version` as `If-Match`). An answer naming another Loan, set or confirmation is refused, never shown (the DTO carries no Realm; the Loan and the set were read in this Realm).
3. **Which sets (rule 6).** `ui/financing/TaxConfirmation.tsx` `needsTaxConfirmation`: `basis` `PURCHASE_PRICE` with more than one entry; `FinancingArea.tsx` reads `GET …/tax-confirmations` only for such a set (`financingKeys.taxConfirmations`, under the Realm's `loans` prefix, so every F4 answer reads it again) and `AllocationTab` shows it below the set's data; every other set shows nothing.
4. **Reading.** The ACTIVE confirmation as „Steuerlich bestätigt am {Datum}: {Grund}“ (the day of `confirmedAt` in Europe/Berlin), with „Steuerberater: {Name}“ only when `advisorPartyId` is set; the withdrawn ones under „Frühere Bestätigungen“ with both days and both reasons; without one, „Noch nicht steuerlich bestätigt.“
5. **„Steuerlich bestätigen“** (no ACTIVE one, the set `VALID`, the Loan not `VOID`): the hint of rule 6, „Grund“ (`ReasonField`, 1–500 characters), „Steuerberater (optional)“ from the Realm's active Parties, the Rückfrage quoting both, „Ja, steuerlich bestätigen“. `useIntentCommand` keeps the key of the intent: „Erneut senden“ after a lost answer sends the same body with the same key, a changed field starts a new intent. A `200` (an ACTIVE one already there) is „Bereits so erfasst.“; every refusal reads the views again and shows `financingRefusalText`, which gains `NOTHING_TO_CONFIRM` with one text per `cause` (`LOAN_VOID`, `SET_VOID`, `NOT_PURCHASE_PRICE`, `SINGLE_ENTRY`) and a neutral one for an unknown cause.
6. **„Bestätigung zurückziehen“** on the ACTIVE confirmation, also on a set voided later (edge case 6): `VoidAction` of code PR 1 with its own words (`VoidLabels`: „Bestätigung zurückziehen“, „Ja, Bestätigung zurückziehen“, „Nicht zurückgezogen“); the reason required, `If-Match` from the `version`, a `412` keeps the reason.
7. **Words.** No text says „schriftlich“; „Steuerberater“ appears only with a named advisor; never „vom Steuerberater bestätigt“.
8. **Tests.** `api/tax-confirmations.test.ts` (test 1 at the client: path, body, key and `If-Match`; the foreign answer refused), `ui/financing/financing-tax-confirmation.test.tsx` (tests 1, 2 and 7 in the area, edge case 6), `api/loans.test.ts` and `gate/backend-pin.test.ts` (rule 7). The browser walk of test 8 covers code PR 1's actions only; the cockpit creates no `PURCHASE_PRICE` set, so a browser walk would need a set seeded through the API: not added.
9. **Mutations**, each applied alone on a copy, each turned a test red: 1 (the withdraw without `If-Match`), 2 (the withdraw with an empty reason), 5 (the confirmation offered on a `MANUAL` set), 8 (recording sent at „Weiter“, before „Ja“); besides, a new key on „Erneut senden“ and „Schriftlich bestätigt“ in the text.
10. **Deviation:** none from rule 6.

---

## Amendment of 2026-12-31: special repayments named in the plan, the payments and the remaining debt (VC-X-164, implemented: no migration)

**Status:** **decided** (VC-X-164; issue #410; spec pull request #759; Entscheidung des Projektinhabers, 2026-12-31: question 1 the alternative (a), day-exact under 30/360 from the value date; 2–8 and 10 as proposed; 9 with an adapted confirmation; Entscheidung des Projektinhabers, 2026-12-31: questions 11 and 12 as proposed; below, "Decided"). The rules below are written as decided. **Backend implemented** (code pull request, below "As implemented (VC-X-164, backend)"); **cockpit implemented** without a further go, as decided (code pull request, below "As implemented (VC-X-164, cockpit)"; the ui-guide §6.8 lines of question 9 with it).

**What it amends:** §41.4 (the schedule: a row per special repayment, `rebasedOn.kind`), §41.6 (the payments of a year: each payment with its kind, sums per kind; the remaining debt: `specialRepaymentsToDate`), §58O open question 12 (b) (the interest of the interval in which a special repayment is booked, open question 1), ui-guide §6.8 (open question 9).

**Unchanged guarantees:**
- The ledger stays the truth (ADR-015): nothing is stored, no split, classification or cash changes; no migration.
- Which payment counts (§41.5), `actual`, `principalPaid`, `differenceAsContracted`, the contract plan (`loanSchedule`) and everything Taxation reads from it: due dates, §58A's 10-day rule, §58L's periods, every figure of the tax-year view. A special repayment is principal, which is no tax figure (`LOAN_PRINCIPAL`, `DE_CATEGORY_DEFAULTS@1`).
- The bank method of #93 (`bank-method.test.ts`, Entscheidung des Projektinhabers, 2026-12-31): 30/360, interest rounded half up to the cent per payment, the year as the sum of its payments. Every plan without a special repayment is cent for cent as today.
- No check of a contractual right to special repayments, and no category of its own for a Vorfälligkeitsentschädigung (recorded in #410 as „Entscheidung des Projektinhabers, 2026-12-06“; open question 8).
- Realm isolation, the snapshots of §41.6, the order of refusals of every route.

### The decided basis (verbatim)

The owner on 2026-12-31 (chat, decision on the next work): „2. Danach #410 Sondertilgung: Spec mit Fragen, nach der Bankmethode aus #752.“

The bank method it refers to (Entscheidung des Projektinhabers, 2026-12-31, on #93): „Monatszins = Restschuld des Vormonats × Nominalzins ÷ 12 (30/360), kaufmännisch auf den Cent gerundet je Monat; Tilgung = Rate − Zins; die Jahreszeilen sind Summen der Monate.“ The bank's plan the owner compared has no special repayment; how that bank computes the interest of a month with one is not shown by it (open question 1).

The scope of #410 (the issue of 2026-12-06): a special repayment is named as such in the plan, the payments of a year and the remaining debt, and can be booked from a booking's detail in the cockpit; „Keine Prüfung des vertraglichen Sondertilgungsrechts“; „keine Vorfälligkeitsentschädigung als eigene Kategorie“; „Keine Änderung an Rebase-Regel, Steuerjahressicht oder Zinsperioden.“

### As the code stands (main `958326e6`)

Paths relative to `services/de-backend/src/`.

- **The rule exists, unnamed.** `domains/financing/rebase.ts`, `reconciledPlan`: a booked payment with a `LOAN_INTEREST` split is regular and matched to its nearest entry; a principal-only payment matches no entry and restarts the plan with the first entry after its booking date, from the actual remaining debt then (§58O open question 12 (b), decided 2026-11-05). Nothing in a response says which payment was which.
- **The interest after a special repayment.** The restarted entry computes its interest on the reduced balance for its **full** interval (`periodInterest`, `domains/financing/terms.ts`, the full interval on every entry, §41.4). §58O's example: 120 000.00 at 3 %, 600.00 monthly, entry 1 on 2027-01-31 as planned, 5 000.00 principal-only on 2027-02-15: entry 2 (2027-02-28) 286.75 / 313.25 / 114 386.75, entry 3 285.97 / 314.03 / 114 072.72.
- **The payments of a year** (`paymentsInYear`, `domains/financing/debt.ts`; §41.6): `interest`, `principal`, `payments` (a count) and `instalments` (VC-X-99's count of interest instalments against the plan); no list of payments.
- **The remaining debt** (§41.6): `actual`, `planned`, `difference`, `plannedAsContracted`, `differenceAsContracted`, `rebasedOn` (`{ bookingDate, entryNumber, actualBalance, transactionId, flags }`), no sum of special repayments.
- **`specialRepaymentLimit`** is stored on the terms and shown, informative only (§41.2).
- **The cockpit** (`webapps/cockpit/src/ui/financing/`: `PlanTab.tsx`, `PaymentsTab.tsx`, `RemainingDebt.tsx`; `ui/transactions/LoanProposal.tsx`): no special repayment is labelled; booking one is the general split editor with `LOAN_PRINCIPAL` and the Loan.

### The rule (proposal)

1. **The kind of a payment.** A booked payment of a Loan (the counted splits of one Transaction with that `loanId`, §41.5) is `SPECIAL_REPAYMENT` when it has a `LOAN_PRINCIPAL` split and no `LOAN_INTEREST` split, else `INSTALMENT`. It is exactly the rebase's rule, named, not changed. An instalment with a higher amount than planned stays `INSTALMENT` with `AMOUNT_DIFFERS_FROM_SCHEDULE` (#410).
2. **The schedule (§41.4).** Between the entries, one row per special repayment booked on or before the read: `{ kind: 'SPECIAL_REPAYMENT', bookingDate, amount, transactionId, balanceAfter }`, `balanceAfter` the actual remaining debt after it; the plan's entries carry `kind: 'INSTALMENT'`. The rows are ordered by date, a special repayment on an entry's date after that entry. `rebasedOn` gains `kind`. A row is not numbered (entry numbers stay the plan's).
3. **The interest of the interval with a special repayment (decided 2026-12-31, question 1, alternative (a)).** Day-exact under 30/360 within the interval, from the special repayment's **value date** (`ledger_transaction.value_date`): with `D = 30 × paymentIntervalMonths` the interval's days and `d` the 30/360 days from the interval's start (the previous entry's date; for the first entry, its own interval of `D` days back from it) to the value date, the entry's interest is `round_half_up((B_before × d + B_after × (D − d)) × rate / 360)` to the cent, once, in integer arithmetic (`B_before` the balance before, `B_after` the actual remaining debt after the special repayment; several special repayments in one interval add one segment each). The day count is the German 30/360 (each month 30 days, the 31st and the last day of February counted as day 30). Principal = `payment − interest`, the balance from `B_after`. §58O's example becomes: entry 2 **293.00 / 307.00 / 114 393.00**, entry 3 **285.98 / 314.02 / 114 078.98**. A special repayment valued on an entry's date after that entry is paid affects the next entry only (`d = 0` there). The row carries the informative flag `SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE` with the hint „Zinswirkung nach Wertstellung; mit dem ersten echten Kontoauszug nach einer Sondertilgung prüfen.“ The plan stays a plan; the booked splits are what counts. Without a value date the booking date stands in, with the informative flag `VALUE_DATE_MISSING` (question 11, decided 2026-12-31). Booking and value date on either side of an entry's date (question 12, decided 2026-12-31): for a special repayment the restart and the segment both follow the value date, in both directions. **Booked before the entry, valued after it** (booked 2027-02-27, valued 2027-03-02, entry 2027-02-28): the entry still bears interest on the old remaining debt, and the special repayment changes the next entry with its segment from the value date (§58O's Loan M with February debited as planned: entry 2027-02-28 299.25 / 300.75, entry 2027-03-31 2 days on 119 399.25 and 28 on 114 399.25, 286.83). **Valued before the entry, booked after it** (valued 2027-02-27, booked 2027-03-01): the entry before the booking takes the segment from the value date, and the plan restarts from the value date after the fact (Loan M: entry 2027-02-28 27 days on 119 700.00 and 3 on 114 700.00, 298.00).
4. **The payments of a year (§41.6).** The response gains `transactions: [{ transactionId, bookingDate, kind, interest, principal }]` in booking order, and `byKind: { instalment: { interest, principal, count }, specialRepayment: { principal, count } }`; `interest`, `principal`, `payments` and `instalments` stay as they are. With `perProperty=true` each item of `items` gains `specialRepayment` (its part of the special repayments, distributed as the principal is).
5. **The remaining debt (§41.6).** `specialRepaymentsToDate`: the sum of the special repayments booked from `debtFrom` to `asOf`, so `differenceAsContracted` can be read (Loan level only; open question 5).
6. **No check of the right.** `specialRepaymentLimit` stays informative; DE neither sums special repayments against it nor refuses one (#410).

### Edge cases (proposal)

1. **Two special repayments in one interval:** each named; by rule 3 the interval has three segments (before the first, between, after the second), each at its balance.
2. **A special repayment before the first entry** (between payout and the first payment): by rule 3 within the first entry's interval of `D` days; the first entry stays a full interval (§41.4, §58O rule 4).
3. **A special repayment reversed:** a reversal does not count (§41.5), so the payment disappears from every list and the plan as before.
4. **A Loan at 0 %, or an `INTEREST_ONLY` period:** a regular debit at 0 % has no interest split and would be named `SPECIAL_REPAYMENT` (and is today a restart without a matched entry). Open question 6.
5. **A special repayment that pays the Loan off:** the plan ends (`PAID_OFF`, §41.4); the row shows `balanceAfter` 0.00.
6. **A `CLOSED` Loan:** rows after `closingDate` are not shown, as the plan's entries (§41.7).

### Example (synthetic, §58O's Loan M)

| Row | Date | Kind | Interest | Principal | Balance after |
|---|---|---|---:|---:|---:|
| 1 | 2027-01-31 | `INSTALMENT` | 300.00 | 300.00 | 119 700.00 |
| – | 2027-02-15 | `SPECIAL_REPAYMENT` | – | 5 000.00 | 114 700.00 |
| 2 | 2027-02-28 | `INSTALMENT` | 293.00 (today 286.75) | 307.00 | 114 393.00 |
| 3 | 2027-03-31 | `INSTALMENT` | 285.98 (today 285.97) | 314.02 | 114 078.98 |

Entry 2: 15 days (2027-01-31 to the value date 2027-02-15) on 119 700.00 and 15 days on 114 700.00: 149.625 + 143.375 = 293.00. The payments of 2027 (row 1 and the special repayment booked, value date 2027-02-15): `byKind.specialRepayment` { principal 5 000.00, count 1 }; the remaining debt on 2027-02-20: `specialRepaymentsToDate` 5 000.00, `differenceAsContracted` −5 000.00.

### Effect on existing clients and tests

- New response fields only; the goldens of the Loan responses are recorded anew, and only the new fields may differ (#410).
- Under rule 3 the planned rows after a special repayment change (`planned`, `difference`, `fixedRateEnd` of such a Loan); every Loan without one is byte for byte as today. The tests of §58O's example and `rebase.test.ts` change explicitly.
- No tax figure changes (Taxation reads the contract plan and the booked splits).

### Tests the implementation needs

- Rule 1 at its edges: principal only, interest only, both, a reversal.
- Rule 3 with the example: the entry of the interval, the next entry, a special repayment valued on an entry's date (`d = 0`), on the 31st and at the end of February (30/360), two in one interval, one before the first entry, value date and booking date differing within one interval; with each `paymentIntervalMonths` (1, 3, 6, 12); rounding once per entry.
- Question 12 as decided, each with a regular debit of that entry booked on its date (Loan M): booked before an entry's date and valued after it (booked 2027-02-27, valued 2027-03-02, entry 2027-02-28): entry 2027-02-28 299.25 / 300.75, entry 2027-03-31 286.83; valued before an entry's date and booked after it (valued 2027-02-27, booked 2027-03-01): entry 2027-02-28 298.00, then the next entry from the actual remaining debt.
- The payments read: `transactions` ordered, `byKind` sums equal `interest` and `principal`, `perProperty` parts summing to the totals.
- `specialRepaymentsToDate` before, on and after a booking date.
- Every plan without a special repayment equal to today's (`bank-method.test.ts` unchanged).

### Mutations (each applied alone, each must turn a test red)

1. Name a payment with both splits `SPECIAL_REPAYMENT`.
2. Compute the interval's interest on the reduced balance for the full interval (today's rule), or on the balance before for the full interval.
3. Count a reversed special repayment.
4. Leave the special repayment out of `byKind` but in `principal`.
5. Count the days from the booking date instead of the value date.
6. Count actual calendar days instead of 30/360.

### Migration

None: the kind is derived from the splits.

### Release note

„Finanzierung: Sondertilgungen heißen jetzt so, im Tilgungsplan als eigene Zeile, in der Zahlungsliste eines Jahres mit Summe und in der Restschuld als ‚davon Sondertilgungen‘. Gebucht werden sie aus der Buchung heraus.“ (wording open question 9)

### Open questions (for the owner; reserved by §33A.2 where marked)

1. **The interest of the interval with a special repayment (amounts; reserved).** **Proposal:** rule 3, the bank method as decided („Restschuld des Vormonats“): the interval's interest stays on the balance before the special repayment, the reduction bears interest from the next entry. **Alternatives:** (a) day-exact under 30/360 within the interval (in the example: 15 days on 119 700.00 and 15 on 114 700.00, entry 2 **293.00 / 307.00 / 114 393.00**, entry 3 285.98 / 314.02 / 114 078.98); (b) today's rule, the full interval on the reduced balance (286.75 / 313.25). The bank's plan of #93 shows no special repayment; a statement of the bank after a real special repayment would show which applies. The plan is a plan either way; the booked splits are what counts.
2. **The kind rule.** **Proposal:** rule 1, principal-only is `SPECIAL_REPAYMENT` (the rebase's rule, #410). **Alternative:** a special repayment only when also its amount is not the plan's payment (fewer false names at 0 %), at the cost of a second rule beside the rebase's.
3. **The schedule's rows.** **Proposal:** interleaved rows without a number (rule 2). **Alternative:** a separate list `specialRepayments` beside `items`.
4. **The payments read's shape.** **Proposal:** `transactions` and `byKind` (rule 4); #410's names `specialRepayments` and `instalments` cannot both be added, since `instalments` already names VC-X-99's count. **Alternative:** `specialRepayments` (sum) and `instalmentPayments` (sum), no list.
5. **`specialRepaymentsToDate` per property.** **Proposal:** Loan level only. **Alternative:** also in `items` with `perProperty=true`, distributed by the set on each booking date.
6. **A Loan at 0 % or an interest-free regular debit.** **Proposal:** as rule 1, named `SPECIAL_REPAYMENT`, with an informative flag `PRINCIPAL_ONLY_ON_DUE_DATE` when its amount equals the plan's payment and its date is nearest an entry; the rebase unchanged. **Alternative:** match such a debit to its entry as a regular one (a change of the rebase rule, which #410 excludes).
7. **`fixedRateEnd`.** **Proposal:** unchanged, the plan's figure (ui-guide §6.8). **Alternative:** a second figure with the special repayments booked so far.
8. **The scope of 2026-12-06.** The decision is recorded in #410 („Entscheidung des Projektinhabers, 2026-12-06“), not in a chat this session saw. **Proposal:** it stands: no check of the right, no category for a Vorfälligkeitsentschädigung (booked as the user classifies it).
9. **The cockpit (ui-guide; reserved).** **Proposal:** #410's texts: „Als Sondertilgung buchen“ on the detail of an outgoing booking with a Loan, the confirmation „Die Restschuld sinkt um <Betrag>; der Tilgungsplan wird ab dem nächsten Termin neu gerechnet.“ (under rule 3: „ab dem übernächsten Termin“ when the booking lies inside an interval, open with question 1), the label „Sondertilgung“, „davon Sondertilgungen bis <Datum>“, and at `AMOUNT_DIFFERS_FROM_SCHEDULE` with a positive difference „<Differenz> über der Rate, geht in die Tilgung (Sondertilgung in der Rate)“. The wording is the owner's.
10. **The order of the code pull requests.** **Proposal:** backend first (rules 1–5, goldens), then the cockpit. **Alternative:** one pull request.
11. **No value date (new, after the decision; amounts; decided 2026-12-31 as proposed).** `ledger_transaction.value_date` may be `null` (an import without it, a hand-entered booking). **Proposal:** the booking date stands in, with the informative flag `VALUE_DATE_MISSING` on the row beside the hint of rule 3. **Alternative:** no day-exact segment without a value date (the interval on the balance before, the reduction from the next entry), flagged the same way.

12. **Booking and value date in different intervals (new, after the decision, review of #759; amounts; reserved; decided 2026-12-31 as proposed).** The rebase restarts the plan by the **booking date** (§58O (b): the first entry after it, from the actual remaining debt on it); rule 3's segment is counted from the **value date**. When an entry's date lies between the two (booked 2027-02-27 and valued 2027-03-02 around the entry of 2027-02-28, or valued 2027-02-27 and booked 2027-03-01), the two disagree on which entry the special repayment changes and on `B_before`. **Proposal:** for a special repayment both follow the value date: it changes the first entry after its value date, with its segment there, and the plan restarts from the actual remaining debt after the payments valued on or before it (a regular debit keeps its booking date and its matched entry; the change of §58O (b) is for special repayments only). **Alternative:** when an entry's date lies between booking and value date, no day-exact segment: the restart by booking date as before §58O (b) (the next entry on the reduced balance for its full interval), with the informative flag `VALUE_DATE_IN_OTHER_INTERVAL`.

### Decided (Entscheidung des Projektinhabers, 2026-12-31)

The owner's words (chat, 2026-12-31), verbatim:

> == #759 (VC-X-164, Sondertilgungen) ==
> 1. Alternative (a): taggenau nach 30/360 innerhalb des Intervalls, ab dem Wertstellungstag der Buchung (im Beispiel 15 Tage auf 119.700,00 und 15 Tage auf 114.700,00, Rate 2: 293,00 / 307,00 / 114.393,00). Begründung: „Restschuld des Vormonats“ beschreibt den regulären Plan ohne Zwischenbuchung; bei einer Sondertilgung rechnen Banken mit der Wertstellung. Der Plan bleibt ein Plan; die gebuchten Aufteilungen zählen. Informativer Hinweis an der Sondertilgungszeile: „Zinswirkung nach Wertstellung; mit dem ersten echten Kontoauszug nach einer Sondertilgung prüfen.“ Nach der ersten echten Sondertilgung prüfe ich die Methode und melde das Ergebnis.
> 2–8, 10 wie vorgeschlagen; zu 8: der Rahmen vom 06.12. gilt weiter (keine Prüfung des Sondertilgungsrechts, keine eigene Kategorie für die Vorfälligkeitsentschädigung); hiermit auch außerhalb des Issues festgehalten.
> 9. ui-guide-Go für die Texte aus #410 mit einer Anpassung an Frage 1: Rückfrage „Die Restschuld sinkt um <Betrag> ab dem <Wertstellungsdatum>; der Tilgungsplan wird ab diesem Tag neu gerechnet.“ Übrige Texte wie vorgeschlagen.
> Start-Go für den Backend-Code-PR nach Merge der Spec (Beträge ändern sich: Zins des Intervalls); Cockpit danach ohne weiteres Go.

Per question:
1. **Alternative (a)**: rule 3 as written above (day-exact under 30/360 from the value date, with the informative hint). The owner checks the method after the first real special repayment.
2. to 7. **As proposed** (rules 1, 2, 4, 5; edge case 4 with the informative flag `PRINCIPAL_ONLY_ON_DUE_DATE`; `fixedRateEnd` unchanged).
8. **As proposed**: no check of the contractual right, no category of its own for a Vorfälligkeitsentschädigung; now also recorded outside the issue.
9. **The cockpit's texts (ui-guide go)**: #410's texts, the confirmation adapted: „Die Restschuld sinkt um <Betrag> ab dem <Wertstellungsdatum>; der Tilgungsplan wird ab diesem Tag neu gerechnet.“ The ui-guide §6.8 lines come with the cockpit code pull request.
10. **As proposed**: backend first, then the cockpit; the overall order of 2026-12-31: #759 backend, #758 code PR 1, #759 cockpit, #758 code PR 2.
11. Question 11 arose from the decision of question 1 (the value date can be missing); decided on 2026-12-31, below.
12. Question 12 arose from the review of the decided text (booking and value date on either side of an entry's date); decided on 2026-12-31, below.

### Decided (Entscheidung des Projektinhabers, 2026-12-31, questions 11 and 12)

The owner's words (chat, 2026-12-31, the later message), verbatim:

> #759 Frage 11: wie vorgeschlagen, ohne Wertstellung gilt das Buchungsdatum.
> #759 Frage 12: wie vorgeschlagen, liegt ein Ratentermin zwischen Buchung und Wertstellung, gelten für Neustart und Zins der Wertstellungstag; die Rate dazwischen rechnet noch mit der alten Restschuld.
> #759 nach „Gut zum Merge“ mergen.

Per question:
11. **As proposed**: without a value date the booking date stands in for rule 3, and the row carries the informative flag `VALUE_DATE_MISSING`.
12. **As proposed**: for a special repayment the restart of §58O (b) and rule 3's segment both follow the value date; it changes the first entry after its value date. Read per direction (the proposal's wording, which the owner chose; his second half-sentence „die Rate dazwischen rechnet noch mit der alten Restschuld“ describes the first direction, his example's):
    - **booked before the entry, valued after it:** the entry between still bears interest on the old remaining debt; the next entry takes the segment from the value date;
    - **valued before the entry, booked after it:** the entry is the first after the value date, so it takes the segment from the value date (the plan restarts from the value date after the fact).
    A regular debit keeps its booking date and its matched entry. The amounts are in rule 3.

Direction 2 confirmed (Entscheidung des Projektinhabers, 2026-12-31, a repetition of the answer above), verbatim:

> Nein. Bei Wertstellung 27.02. und Buchung 01.03. rechnet die Rate vom 28.02. taggenau: 27 Tage alte und 3 Tage gesenkte Restschuld, 298,00 €, nicht 299,25 €. Die Wertstellung bestimmt die Zinsrechnung in beiden Richtungen; mein Halbsatz „die Rate dazwischen rechnet noch mit der alten Restschuld“ gilt nur für Richtung 1 (Buchung vor dem Termin, Wertstellung danach). Spec und Code wie gebaut, kein Umbau.

So the reading per direction above stands, with the amounts of rule 3; spec and code unchanged.

### As implemented (VC-X-164, backend)

1. **Rule 1:** `kindOf` (`domains/financing/rebase.ts`): a booked payment without a `LOAN_INTEREST` split is `SPECIAL_REPAYMENT`, else `INSTALMENT`; the rebase's own test, named. `rebasedOn` carries `kind`.
2. **Rule 3:** the counted splits carry the Transaction's `valueDate` (`countedSplitsOf`, `ledger_transaction.value_date`). A special repayment restarts the plan at the first entry after its value date and hands that entry the parts of its interval before the value date (`PlanRestart.accrual`); the entry's interest is `accruedInterest` (`domains/financing/accrual.ts`): `round_half_up((Σ bₖ × dₖ + B_after × (D − Σ dₖ)) × rate / 360)` in one rounding, `D = 30 × paymentIntervalMonths`, the days by `days360` (German 30/360). Without segments it is exactly `periodInterest`, so every plan without a special repayment is cent for cent as before (`bank-method.test.ts` unchanged). Two special repayments in one interval add a segment each. The interval's start is the previous entry's date, for the first entry its own interval back from it.
3. **Questions 11 and 12 (Entscheidung des Projektinhabers, 2026-12-31, as proposed):** without a value date the booking date stands in, the row carries `VALUE_DATE_MISSING`. The plan is re-anchored in the order the payments take effect (`effectiveDate`: a special repayment's value date, a regular debit's booking date), each restart from the actual remaining debt after the payments effective on or before its day (`actualEffective`); so a special repayment changes the first entry after its value date: booked before an entry and valued after it, that entry bears interest on the old debt; valued before an entry and booked after it, that entry takes the segment from the value date (rule 3's amounts, 299.25 and 298.00). `rebasedOn` is the latest booked restart on or before the day. A special repayment's row keeps `balanceAfter` by its booking date.
4. **Rule 2:** `GET /loans/{id}/schedule` interleaves `{ kind: 'SPECIAL_REPAYMENT', bookingDate, valueDate, amount, transactionId, balanceAfter, flags }` between the entries (by booking date; on an entry's date after it), not numbered; the entries carry `kind: 'INSTALMENT'`. The rows follow `from`/`to` and a `CLOSED` Loan's closing as the entries. Flags: `SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE` always, `VALUE_DATE_MISSING`, `PRINCIPAL_ONLY_ON_DUE_DATE` (question 6: its amount is the plan's payment of the entry nearest its booking date).
5. **Rule 4:** `GET /loans/{id}/payments` gains `transactions` and `byKind`; with `perProperty=true` each item and `outsideLetting` gain `specialRepayment` (the same parts of the same splits as `principal`, so they sum exactly). `outsideLetting.specialRepayment` is beside the spec's text, so the parts sum to `byKind.specialRepayment.principal` with a part outside letting.
6. **Rule 5:** `GET /loans/{id}/remaining-debt` gains `specialRepaymentsToDate` (Loan level; in the per-property answer also at the top, never in `items`).
7. **A regular debit of the entry before the interval, taking effect after a special repayment in it** (January's debit booked late): it re-anchors from its own entry as before (§58O (b)), and the special repayment's segments stay, each lower by the debit's principal, so the entry bears day-exact interest as decided (no deviation).
8. **The cockpit** reads the new answer with the entries in `items` and the special repayments apart (`webapps/cockpit/src/api/loan-figures.ts`); it shows nothing new yet (the cockpit pull request follows; it does since "As implemented (VC-X-164, cockpit)" below).
9. **Tests:** `special-repayment.test.ts` (the example, question 12 both ways and the late regular debit, value vs. booking date, `d = 0`, two in one interval, before the first entry, intervals 1, 3, 6, 12, paid off, `days360`, rounding once, the flags, rule 1), `rebase.test.ts` (Loan M and the large special repayment updated explicitly), `debt.test.ts` (rule 4 per property, rule 5), the routes' tests, the cockpit's client test. No migration.
10. **Mutations** (each applied alone, restored from a copy): 1 (both kinds `SPECIAL_REPAYMENT`) turns `debt.test.ts` rule 4 and five more red; 2 (the reduced balance, or the balance before, for the full interval) the example in `rebase.test.ts` and `special-repayment.test.ts`; 3 (a reversed original counted) `loan-debt-repository.test.ts` „a reversed special repayment does not count“; 4 (`byKind` without the special repayment) `debt.test.ts` rule 4; 5 (the days from the booking date) „counts from the value date“; 6 (calendar days) the 30/360 test, quarterly and half-yearly.
11. **Records:** `query-parameters-unchanged` and `loan-outside-letting-unchanged` are not re-recorded: the new fields are removed before the comparison and checked to be there (`kind` `INSTALMENT`, the special repayments zero), as `instalments` was.

### As implemented (VC-X-164, cockpit)

Paths relative to `webapps/cockpit/src/`. Nothing is computed in the browser (ui-guide §5.2, §6.8): every amount, kind and flag is the backend's; the cockpit orders and labels.

1. **The plan (rule 2; `ui/financing/PlanTab.tsx`, `planRowsInYear` in `financing/figure-params.ts`):** the year's table shows each special repayment booked in that year between the entries, in the schedule's order (by date, on an entry's date after that entry), not numbered: „Sondertilgung · <Buchungstag>“, „Wertstellung <Datum>“ beneath when the value date differs, the amount under „Tilgung“, `balanceAfter` under „Restschuld danach“, „–“ for „Restschuld vorher“, „Zinsen“ and „Rate“, a link „Buchung öffnen“ and every flag in full. `SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE` reads the owner's hint verbatim („Zinswirkung nach Wertstellung; mit dem ersten echten Kontoauszug nach einer Sondertilgung prüfen.“, question 1). `VALUE_DATE_MISSING` and `PRINCIPAL_ONLY_ON_DUE_DATE` read texts of the cockpit, not decided wording: „Die Buchung hat keine Wertstellung; die Zinswirkung rechnet ab dem Buchungsdatum.“ and „Ohne Zinsanteil gebucht und so hoch wie die Rate laut Plan am nächsten Termin; DE zählt die Zahlung als Sondertilgung. Ist es die reguläre Rate, bitte die Aufteilung der Buchung prüfen.“ An unknown flag keeps its code (§7.4). The caption counts both („Planeinträge 2026, 12 Zahlungen, 1 Sondertilgung“); a year with a special repayment and no entry shows its row. `rebasedOn` of kind `SPECIAL_REPAYMENT` reads „Seit der Sondertilgung vom …“. The tab's introduction says the interest of an interval with a special repayment is day-exact from its value date (30/360). `fixedRateEnd` is unchanged (question 7).
2. **The payments (rule 4; `ui/financing/PaymentsTab.tsx`):** the totals block is unchanged; beneath it „Raten und Sondertilgungen“: `byKind` as sent („Raten“: Zinsen, Tilgung and the count; „Sondertilgungen“: the principal and the count) and, when there are any, the table „Gezählte Buchungen <Jahr>“ of `transactions` in booking order (Buchungstag as a link to the booking, Art „Rate“ or „Sondertilgung“, an unknown kind with its code, Zinsen, Tilgung). The per-property table gains the column „davon Sondertilgungen“ for each item and `outsideLetting`.
3. **The remaining debt (rule 5; `ui/financing/RemainingDebt.tsx`):** under „Ursprungsbetrag und getilgt“ the line „davon Sondertilgungen bis <Stichtag>: <specialRepaymentsToDate>“ (question 9's label, the day the read's `asOf`); „Zuletzt an Buchungen ausgerichtet“ names a special repayment as „Sondertilgung vom …“.
4. **„Als Sondertilgung buchen“ (question 9; `ui/transactions/LoanProposal.tsx`, `draftAsSpecialRepayment` and `specialRepaymentQuestion` in `financing/payment-proposal.ts`):** in the card „Darlehensrate“ of an unconfirmed outflow, beside „Zinsen und Tilgung vorschlagen“, for the Loan chosen there (none is guessed among several). It opens the Rückfrage with the decided sentence verbatim, „Die Restschuld sinkt um <Betrag> ab dem <Wertstellungsdatum>; der Tilgungsplan wird ab diesem Tag neu gerechnet.“, the date the booking's value date and without one its booking date (question 11), and below it the Loan, the one split and the note that the whole amount becomes principal of this Loan and is saved with „Aufteilung speichern“ and counted with „Buchung bestätigen“. „Ja, in den Entwurf übernehmen“ puts that one `LOAN_PRINCIPAL` split of the whole amount with the Loan into the split editor's draft, „Nein“ leaves it. Read as the Hausgeld proposals do (VC-X-127 rule 11): the Rückfrage fills the draft only, nothing is saved or confirmed by it (§6.8 „keine unbeaufsichtigte Split-/Confirm-Kette“); the payment is a special repayment by rule 1 once confirmed.
5. **`AMOUNT_DIFFERS_FROM_SCHEDULE`** of the payment proposal with a positive difference reads question 9's text: „<Differenz> über der Rate, geht in die Tilgung (Sondertilgung in der Rate).“; below the rate the text is unchanged.
6. **ui-guide.md §6.8** gains the block „Sondertilgungen“ with question 9's texts only (the ui-guide go of 2026-12-31); nothing else of the ui-guide changes.
7. **Backend pin** (`gate/backend-pin.ts`) moved from 560164f to 843b2cc, the backend commit, with the check of ui-guide §2 (the inventory byte for byte the same, 193 routes; the DTOs that changed named there). 843b2cc is on `main` since #761 was merged as a merge commit (fe4a7de). After #760 (VC-X-134 code PR 1, pin 967f21e, 196 routes) merged first, the pin moved to fca065b, `main` with both backends: its inventory is byte for byte the one of 967f21e, and the cockpit reads the DTOs of both checks.
8. **Tests:** `financing/figure-params.test.ts` (the order of the rows, the year), `financing/payment-proposal.test.ts` (the draft, the Rückfrage with and without a value date, the difference above the rate), `ui/financing/financing-special-repayments.test.tsx` (the plan's rows and flags, the payments by kind and per property, „davon Sondertilgungen bis“, the re-anchoring named), `ui/transactions/loan-proposal.test.tsx` (the Rückfrage, „Ja“ into the draft only and saved with „Aufteilung speichern“, „Nein“, no Loan guessed, none for an inflow), `financing-figures.test.tsx` updated for the new column; the browser walk `e2e/sondertilgung.spec.ts` with its own Realm (`e2e/sondertilgung-seed.ts`: §58O's Loan M a year earlier, entry 2 at 293,00 / 307,00 / 114.393,00), run by CI's `browser-e2e`.
9. **Mutations** (each applied alone, restored from a copy): the booking date before the value date in the Rückfrage, a special repayment on an entry's date before it, the per-property column showing the principal, „Sondertilgung“ labelled „Rate“, and the draft's category `LOAN_INTEREST` each turn tests red.

---

## Amendment of 2027-01-01: a dated history of a Loan's borrowers (VC-X-149, implemented: migration 0101)

**Status:** **implemented** (VC-X-149, migration 0101; backend and cockpit in one code pull request; below, "As implemented (VC-X-149)"). **Decided** by the owner on 2027-01-02, all four questions as proposed (below, "Decided"). Originally: **specified, open questions pending** (below, "Open questions (for the owner)"). The start go for the spec and for the code PR is the owner's decision of 2027-01-01, point 2 (below, "The decided basis"): spec and code follow the existing decisions, questions go to the owner only where amounts or texts are affected. The four questions below are those; every other point is written as a rule, with the decision it follows. The code PR comes after the owner has decided them; it carries the migration (the next free number at implementation) and the ui-guide lines of question 3 once the owner has given the go.

**What it amends:**
- §41.1: the borrowers get a dated history (rules 1–4). `POST /loans` writes its first period; the amend's `borrowerPartyIds` stays a correction (rule 5, open question 1). The Loan's response keeps `borrowerPartyIds`; it is the list of the latest period.
- `taxation.md` §58D, "Amendment of 2026-12-27" (VC-X-146): rules 1, 5 and 6 read the borrowers valid on the share date; edge case 5 and decided question 6 ("today's borrowers for every date") are **replaced** (rule 6 below).
- §58V, "Amendment of 2026-12-22" (VC-X-115): the end of letting `E` (rule 5) and the check of a set wholly outside letting (rule 3) scan each day with the borrowers of that day; `salePrice` (rule 7) names the sellers among the borrowers on `E − 1` (rule 7 below).
- `depreciation.md` §59E, "Amendment of 2026-12-28" (VC-X-148): the owner parts of a capitalised Loan item read the borrowers valid on the booking date (rule 8).
- The export of a PropertyReference (§58S), §19.2's uses of a Party and `GET /loans?partyId=` also name the borrowers of earlier periods (rule 9).

**Unchanged guarantees:**
- **Property level:** every figure of a PropertyReference stays to the cent. The borrowers decide only who among P's owners receives P's part (§58D, VC-X-146), never P's part.
- **Realm isolation:** a period, its Parties and its Loan belong to one Realm; the history is read in the same snapshot and Realm as the Loan's sets.
- **Per period, the rules of §41.1:** 1–20 borrowers, no duplicates, no `NULL`, the lender never a borrower.
- **No dated change, no change:** a Loan with no dated change (every Loan after the migration, rule 11) has exactly one period with today's list from its `startDate`; every figure, flag, review and fingerprint of it is byte for byte today's.
- **No rule version, no pinned hash:** the attribution to owners is code (§58C, P7-D7), not a rule of `domains/taxation/rules/` or `domains/depreciation/rules/`; `frozen-rules.test.ts` does not change.
- **The §59B boundary:** Depreciation imports nothing of Taxation; the history is a Financing fact, read by each side itself.
- **AfA:** the AfA stages and `DEPRECIATION_RECORDING_ENABLED` are untouched. AfA component owner parts are not recorded productively, so rule 8 changes no recorded figure.

### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-27, Abend (#648; `taxation.md` §58D, "Amendment of 2026-12-27", "Decided"), point 6:

> „6. Darlehensnehmer: die heutigen für alle Daten, wie vorgeschlagen; Verlauf mit Datum ins Backlog.“

Recorded there as: "As proposed: today's borrowers for every date; a dated borrower history is backlog row VC-X-149, after the go-live."

Entscheidung des Projektinhabers, 2027-01-01, point 2:

> „2. Danach die beiden „nach dem Go-live“-Punkte, die ohne Termin sonst liegen bleiben: VC-X-149 (#648, Punkt 1.6) und VC-X-158 (§59H-Einordnungshilfe), je Spec-Satz und Code nach den bestehenden Entscheidungen; Fragen an mich nur, wo Beträge oder Texte betroffen sind.“

The rule the history serves, G1 (Entscheidung des Projektinhabers, 2026-12-27, Ergänzung, point 5; `taxation.md` §58D, "Amendment of 2026-12-27"):

> „…Zinsen eines Darlehens gehen an seine Darlehensnehmer, soweit sie Eigentümer des Objekts sind, untereinander nach ihren Eigentumsanteilen am Buchungstag; …“

### The legal basis (confirmed)

Tax research of 2026-12-27, G1d (`docs/germany/steuerrecherche-2026-12-27.md`), which the tax advisor confirmed orally to the document with checksum `e2fa3171…a32e95`, according to the project owner on 2026-12-27 (`steuerrecherche-2026-12-27-abgleich.md`):

> „**Folge für § 58D und § 58V Frage 6.** Zuerst den abzugsfähigen Zinsanteil nach Mittelverwendung bestimmen, danach dessen persönliche Zurechnung. Nach Vermietungsende den bisherigen Finanzierungszusammenhang, einen Schuldnerwechsel und die Erlösverwendung prüfen.“

So a change of debtor is a fact of a date: before it the interest is the former borrowers', after it the new ones'. Today DE can only say "these are the borrowers" for every date.

### As the code stands (main `2910674e`)

Paths relative to `services/de-backend/src/`.

- **The column.** `loan.borrower_party_ids uuid[]` (`infrastructure/postgres/migrations/0024_loan.ts`): CHECK `loan_borrowers` (one-dimensional, 1–20, no `NULL`), CHECK `loan_lender_not_borrower`, trigger `loan_parties` (no duplicate; a newly named Party of the Realm and `ACTIVE`), `party_named_by_loan` (a Party a Loan names is never deleted), `loan_frozen` (only an `ACTIVE` Loan changes; `start_date` never). No validity date.
- **The amend.** `POST /loans/:loanId/amend` (`api/loans.ts`, `amendBody`) → `infrastructure/postgres/loan-repository.ts`, `amend`: `UPDATE loan` in place, `version` + 1, AuditRecord `AMENDED` with `changes.borrowerPartyIds: { from, to }`. No effective date: the new list applies to every date.
- **The read.** `infrastructure/postgres/loan-review-reads.ts`, `loanBorrowersOf`: `Map<loanId, borrowerPartyIds>`, no dates. It feeds:
  - the tax-year view: `infrastructure/postgres/tax-year-reads.ts` → `domains/taxation/tax-year-view.ts` (`loanBorrowers`) → `domains/taxation/tax-year-letting-end.ts` (`withReceivers`, the review of a pair) → `domains/taxation/loan-letting-end.ts` (`receiversOf`, `borrowerReceivers`): one list for both share dates (the booking date and `E − 1`); the open flag `LOAN_BORROWER_NOT_OWNER`; `loanBorrowerHoldingsOf` reads the Ownerships of that one list;
  - the part change's fingerprints: `infrastructure/postgres/part-reads.ts` → `domains/taxation/attribution-parts.ts` (`lettingEndContextOf`);
  - capitalised interest (VC-X-148): `infrastructure/postgres/capitalized-loan-interest.ts` → `domains/taxation/capitalized-items.ts` (`borrowerReceivers` on the booking date).
- **The end of letting.** `domains/financing/letting-end.ts` (`borrowerTenures`, `lettingEndsOf`: `E` is the first day no borrower holds P), `domains/financing/letting-ended-review.ts` (the review, `salePrice` by sellers among the borrowers), `infrastructure/postgres/loan-allocation-letting-end.ts` (`checkLettingEnded` on the append of a set): each takes one list, `loan.borrowerPartyIds`, for every day.
- **Not date-dependent:** `application/exports.ts` (§58S: the Parties a Loan names), `infrastructure/postgres/party-uses.ts` (the borrower array as a use), `GET /loans?partyId=` (`borrower_party_ids @> ARRAY[…]`).

### The rule (proposal)

1. **The history.** Each Loan has an append-only list of **borrower periods** `{ borrowerPeriodId, loanId, status (VALID | VOID), validFrom, borrowerPartyIds, reason, createdAt, voidedAt, voidReason, version }`. The `VALID` periods are gap-free: the first has `validFrom = startDate`; each later one starts after the one before; a period's `validUntil` is derived (the day before the next `VALID` period's `validFrom`, or `null`). Rows are never deleted; their data are never edited except by rule 5.
2. **The mirror.** `loan.borrower_party_ids` is always the list of the latest `VALID` period, checked at commit (a deferred constraint trigger). `POST /loans` writes the first period in its transaction. So every reader of today's column keeps working, and a Loan with one period is today's Loan.
3. **Adding a change.** `POST /api/v1/loans/{loanId}/borrower-changes`, body (strict) `{ validFrom, borrowerPartyIds, reason }` (`borrowerPartyIds` as §41.1's create; `reason` 1–500, trimmed, required: the debtor change's document). Order of checks, as §41.3:
   1. `400` (field codes as §41.1; `LENDER_IS_BORROWER` at the borrower's position);
   2. Loan unknown or foreign → `404`;
   3. Loan not `ACTIVE` → `409 LOAN_NOT_ACTIVE` with `details.status` (as the amend: a `CLOSED` Loan is final);
   4. `validFrom` not after the latest `VALID` period's `validFrom` → `422 BORROWER_CHANGE_NOT_APPENDED` with `details.lastValidFrom`;
   5. the list equal (as a set) to the latest period's → `422 BORROWERS_UNCHANGED`;
   6. a newly named Party (not in the latest period): unknown or foreign `404` (`details.partyId`), then `INACTIVE` `422 PARTY_INACTIVE`;
   7. `If-Match` (the Loan's ETag) → `412`.
   Success `201` with the period; the Loan row `version` + 1 (the mirror). AuditRecord `CREATED` on `LoanBorrowerPeriod` with `validFrom`, the list and the reason. **Idempotency (§15):** scope `loan.borrower-change.create`, fingerprint of the Loan id and the normalised body.
4. **Voiding the latest change.** `POST /api/v1/loans/{loanId}/borrower-changes/{borrowerPeriodId}/void`, body `{ reason }`. As §41.3's void: `404` → already `VOID` `200` no-op → `409 LOAN_NOT_ACTIVE` → a later `VALID` period `409 CONFLICT`, `reason = "BORROWER_CHANGE_NOT_LAST"`, `details.laterBorrowerPeriodId` → the first period (from `startDate`) `409 CONFLICT`, `reason = "FIRST_BORROWER_PERIOD"` → `412`. The mirror returns to the period before; AuditRecord `VOIDED`. Reads: `GET /api/v1/loans/{loanId}/borrower-changes` (every period, `VOID` included, in `validFrom`, then `createdAt` order, with `validUntil`), and `?asOf=d` (`{ asOf, period }`); one `REPEATABLE READ READ ONLY` snapshot.
5. **The amend stays a correction.** `POST /loans/{id}/amend` with `borrowerPartyIds` corrects a wrongly recorded list; it records no change of debtor. Which periods it corrects is open question 1; the proposal corrects the latest `VALID` period (and so the mirror), with the AuditRecord `AMENDED` on the Loan as today. On a Loan with one period this is today's behaviour for every date.
6. **The attribution (§58D, VC-X-146) reads the period valid on the share date.** The share date is unchanged: the booking date, or `E − 1` for the days from the end of letting (rule 5 there). Each side takes the borrowers of the period valid on its own day; the receivers, weights, cents and `NOT_OWNED` are VC-X-146's. There is no day accrual across a change of borrowers: an item booked on a day goes to that day's borrowers among the owners, as G1 decided („am Buchungstag“). `LOAN_BORROWER_NOT_OWNER` names the borrowers of that day's period who are no owner; the holdings of rule 6 as decided on the code PR are read for every borrower of any `VALID` period.
7. **The end of letting (§58V, VC-X-115).** A day `d` counts as held when a borrower **of the period valid on `d`** holds a `VALID` Ownership of P on `d`. `E` is the first day not held, following a held day, as before. The review, its year flag, `checkLettingEnded` and the proposal read use this scan; `salePrice` counts the Acquisitions whose sellers include a borrower of the period valid on `E − 1`.
8. **Capitalised interest (§59E, VC-X-148).** The component's owner parts follow the borrowers of the period valid on the booking date, as the tax-year view's `capitalized` item does (VC-X-148's rule: view and component agree to the cent). This is a rule, not a question: AfA component owner parts are not recorded productively, so no recorded figure changes.
9. **Not date-dependent.** The export of a PropertyReference (§58S) gains per Loan `borrowerPeriods` beside `terms` and `allocationSets` and names every Party of every period; §19.2's uses and `party_named_by_loan` count a Party of any period (a former borrower stays in use); `GET /loans?partyId=` finds a Loan when the Party is its lender or a borrower of any `VALID` period.
10. **The fingerprints** (§58G, §58P) hash the receivers as VC-X-146 rule 11 says. A dated change that moves receivers of an acknowledged year shows the change as unacknowledged again (VC-X-146 question 3, decided). Whether a change dated in a year already past 31 December is more than that is open question 2.

### Edge cases (proposal)

1. **A change on the booking date:** the item goes to the new period's borrowers (a period is valid from its first day).
2. **A change between the booking date and `E − 1`:** each side of the item takes its own day's period (rule 6).
3. **A change to a borrower who owns nothing** (only a spouse, C): from `validFrom` no borrower holds P, so `validFrom` becomes an end of letting `E` by rule 7, with the open review and year flag; which owners receive the days from such an `E` is open question 4.
4. **A change back** (A, then A and B, then A): three periods; a change back to the list before is allowed (only the latest list counts for `BORROWERS_UNCHANGED`).
5. **A change dated in the future:** accepted; the Loan's `borrowerPartyIds` (the mirror) shows the new list at once, the reads of earlier days keep the earlier period (question 3 names the text).
6. **The lender amended** to a Party that is a borrower of any `VALID` period: `400 LENDER_IS_BORROWER`, as today for the current list.
7. **A `VOID` or `CLOSED` Loan:** no change, no void (`409 LOAN_NOT_ACTIVE`); its periods stay readable.
8. **A Loan's `startDate`** never changes (`loan_frozen`), so the first period's `validFrom` never moves.

### Example (synthetic)

P is owned by A and B at 1/2 each throughout. Loan L (`startDate` 2024-03-01) has borrowers A and B; B is released by the bank from 2025-07-01 (change: A alone). 900.00 interest of L for P is booked on 2025-06-30 and again on 2025-07-31.

| Booking date | Period | Today (list A, for every date) | With this amendment |
|---|---|---|---|
| 2025-06-30 | A and B | A 900.00, B – | A 450.00, B 450.00 |
| 2025-07-31 | A | A 900.00, B – | A 900.00, B – |

P's figure is 1 800.00 in every column. Without the dated change (the Loan as migrated, A and B for every date) both items go half and half, as today.

### Effect on existing clients and tests

- **No figure moves** without a dated change (rule 2, the migration); every existing test and golden stays, except additive ones: the new routes in the route inventory, `borrowerPeriods` in the export golden, the Loan's `version` after a change.
- **The amend's tests** stay: a Loan with one period corrects every date, as today (`tax-year-loan-interest-borrowers.e2e.test.ts`, the amend back to A and B).
- **The cockpit:** the Loan page gains the history and the action of question 3; the backend pin moves.

### Tests the implementation needs

- **Schema**, each with a counter-check: a period before `startDate`, not after the latest, with 0 or 21 borrowers, a `NULL`, a duplicate, the lender as a borrower; an edited or deleted row; a void of a period that is not the latest or of the first; the mirror differing from the latest period at commit; another Realm's Party; a Party of an earlier period deleted.
- **API and repository:** every refusal of rules 3 and 4 in order, idempotency (replay and other payload `409`), `If-Match`, the reads with `asOf` before, on and after a change, Realm B `404`.
- **Concurrency:** two changes at once (RC sees the first, RR `40001`); a change against the amend of the same Loan; a change against a void.
- **Domain:** rule 6 with the example to the cent at both levels, both sides of edge case 2, the property level equal with and without the history; rule 7's scan with edge case 3; rule 8 (view and component agree); rule 10 (an acknowledged year reopened by a dated change).
- **Migration:** up on a database with Loans of 1 and 20 borrowers, `VOID` and `CLOSED` ones: one period each, equal to the column; the tax-year views and fingerprints of a fixture byte for byte before and after; `down` refuses while a dated change exists.

### Mutations (each applied alone, each must turn a test red)

1. The attribution reads the latest period for every date (today's rule).
2. The side from `E` reads the booking date's period.
3. The end-of-letting scan reads one list for every day.
4. The component's owner parts read the latest period (view and component differ).
5. The mirror not updated by a void.
6. The backfill starting at `debtFrom` instead of `startDate` (a gap before a disbursement).
7. `GET /loans?partyId=` reads the mirror only.

### Migration

The next free number at implementation. A table `loan_borrower_period` (composite foreign key `(loan_id, mre_realm_id)` to `loan`; `borrower_party_ids uuid[]` with 0024's CHECKs; a unique index on `(loan_id, valid_from) WHERE status = 'VALID'`; append, void and frozen triggers as §41.3's sets; the deferred mirror check; `party_named_by_loan` widened to the new column). **Backfill:** one `VALID` period per Loan, `VOID` and `CLOSED` ones included, from its `startDate` with its current `borrower_party_ids`, so nothing moves. `down` refuses while any Loan has more than one period, else drops the table and restores 0024's `party_named_by_loan`.

### Release note

„Darlehen: Ein Wechsel der Darlehensnehmer lässt sich jetzt mit Datum erfassen. Zinsen gehen an die Darlehensnehmer, die am Buchungstag gelten. Ohne erfassten Wechsel ändert sich nichts.“ (wording open question 3)

### Open questions (for the owner)

1. **What the amend corrects on a Loan with dated changes (amounts).**
   - **Proposal:** the latest `VALID` period only (rule 5). Figures move only from its `validFrom`; earlier periods are corrected by voiding the later changes and adding them anew. On a Loan with one period this is today's amend.
   - **Alternative (a):** every period: the amend replaces the list of every `VALID` period, which makes the dated changes meaningless (in effect today's behaviour); the figures of every year move.
   - **Alternative (b):** the amend of `borrowerPartyIds` is refused on a Loan with more than one `VALID` period (`409 CONFLICT`, `reason = "BORROWER_HISTORY_EXISTS"`); corrections only by void and re-add. Clear, but a typo in the latest list needs two steps.
2. **A change dated in a year already past 31 December (amounts, visible in a filed year).**
   - **Proposal:** as VC-X-146 question 2 decided for the switch to G1: the new figures and the release note, nothing of its own. An acknowledged year whose receivers move shows the change as unacknowledged again (rule 10).
   - **Alternative:** the change is an attribution input change: a new §58E kind (e.g. `LOAN_BORROWERS_CHANGED` on `LoanBorrowerPeriod`, added and voided), recorded for each year after its 31 December that the change moves, so a filed year names it. This widens the kind CHECK of `tax_year_acknowledgement` (0071's, last replaced by 0098) and its entity clause in the migration, and adds a review row and a cockpit text.
   - **Weighing:** the research's sentence „Bei alten Jahren die Unterschiede je Person ausweisen und Änderungen festgestellter Werte der Kanzlei vorlegen.“ speaks for the alternative; the proposal follows VC-X-146 question 2, which the owner decided for a change of the same effect (new figures per person in earlier years), and leaves showing the differences to the reopened acknowledgement.
3. **The cockpit texts (texts; ui-guide, the owner's go).** **Proposal** for `ui-guide.md` §6.8, a block „Darlehensnehmer mit Datum“, added by the code PR after the owner's go:
   - the action on the Loan's overview „Darlehensnehmer wechseln“, the fields „Gültig ab“ (as the terms and the allocation), „Darlehensnehmer“ and „Grund“, the Rückfrage „Ab {Datum} sind die Darlehensnehmer {Namen}; Zinsen ab diesem Tag gehen an sie.“;
   - the list „Darlehensnehmer im Zeitverlauf“ with one line per period, „ab {Datum}: {Namen}“ (a `VOID` one greyed, „ungültig“), the action „Wechsel aufheben“ on the latest change; the overview shows „Darlehensnehmer (ab {Datum})“ when the latest period starts after the first;
   - `BORROWER_CHANGE_NOT_APPENDED`: „Wechsel werden nur angehängt: „Gültig ab“ muss nach dem Beginn des letzten Wechsels ({lastValidFrom}) liegen.“ (the sentence of `ALLOCATION_NOT_APPENDED`); `BORROWERS_UNCHANGED`: „Die Darlehensnehmer sind dieselben wie bisher; es gibt nichts zu wechseln.“; `409` `BORROWER_CHANGE_NOT_LAST`: „Es gibt einen späteren Wechsel; nur der letzte lässt sich aufheben.“; `FIRST_BORROWER_PERIOD`: „Die Darlehensnehmer ab Vertragsbeginn lassen sich nicht aufheben; falsch erfasste Namen über „Korrigieren“ berichtigen.“ No new field code: `validFrom` before `startDate` is `422 BORROWER_CHANGE_NOT_APPENDED` (the first period starts on `startDate`); the field codes of the list are §41.1's, with their texts in `FIELD_CODE_TEXTS` (the pattern of ui-guide §4.4, §7.4: a short phrase after the field name, lower case, no full stop);
   - the release note above.
   - **Alternative:** the history only as a read (no action in the cockpit, changes by the API only), the texts of the refusals then only in the summary; or other wording, the owner's.
4. **An end of letting by a change of borrowers, not by a sale (amounts).** Under rule 7, a change to borrowers who own nothing of P (edge case 3) makes `validFrom` an end of letting `E`; VC-X-146 rule 5 then gives P's part of the days from `E` to the borrowers among P's owners on `E − 1`, the former borrowers.
   - **Proposal:** so, as rule 5 reads: the review `LOAN_LETTING_ENDED_REVIEW` opens and holds the years from `E` open until a set from `E` is recorded (for example wholly outside letting), the research's „Schuldnerwechsel … prüfen“.
   - **Alternative:** a change of borrowers yields no `E` (only an Ownership change does); the items from `validFrom` have no borrower among the owners and go to `NOT_OWNED` with `LOAN_BORROWER_NOT_OWNER` (VC-X-146 rule 7), the year not final either. No review, and the owners receive nothing.


#### Decided (Entscheidung des Projektinhabers, 2027-01-02)

The owner's words (verbatim):

„== #782 (VC-X-149, Darlehensnehmer mit Datum) ==
1. wie vorgeschlagen: das Bearbeiten korrigiert nur die letzte Periode.
2. wie vorgeschlagen: neue Zahlen plus Freigabevermerk wie VC-X-146 Frage 2; eine wieder geöffnete Kenntnisnahme zeigt es. Backlog-Zeile P3 „Unterschiede je Person bei alten Jahren ausweisen“ für die Alternative, ohne Termin.
3. Texte Go, wörtlich wie im Abschnitt.
4. wie vorgeschlagen: der Wechseltag ist ein Ende der Vermietung E nach §58V Regel 5, mit Prüfung.
Mergen nach „Gut zum Merge“; Start-Go für den Code-PR nach dem Merge (Beträge je Eigentümer ändern sich), Migration legt nur an.“

Per question:
1. **As proposed:** the amend's `borrowerPartyIds` corrects the latest `VALID` period only (rule 5).
2. **As proposed:** the new figures and the release note, as VC-X-146 question 2; a reopened acknowledgement shows the change (rule 10). The alternative, showing the differences per person in earlier years, is backlog row VC-X-171 (P3, no date).
3. **As proposed:** the texts of question 3 are given the go word for word; the code PR adds them to ui-guide §6.8 and the cockpit unchanged.
4. **As proposed:** a change of borrowers to borrowers who own nothing of P makes its `validFrom` an end of letting `E` under §58V rule 5, with the review `LOAN_LETTING_ENDED_REVIEW`.

The code PR has its start go once this section is merged. Its migration only adds (the period table and its backfill of one period per Loan from today's list); it changes and deletes nothing.

### As implemented (VC-X-149)

Paths relative to `services/de-backend/src/` unless named otherwise.

1. **Migration 0101** (`infrastructure/postgres/migrations/0101_loan_borrower_period.ts`; 0100 went to VC-X-158, merged first) only adds: the table `loan_borrower_period` (Realm-scoped, `VALID | VOID`, `valid_from`, `borrower_party_ids`, `reason`, `version`), one `VALID` period per Loan backfilled from today's `borrower_party_ids` from `start_date` (with its `created_at`/`created_by`, reason `null`), then the triggers: parties of the Realm, append only after the latest `VALID` period, frozen rows, the first period never `VOID`, and the deferred mirror trigger (`loan.borrower_party_ids` = the latest `VALID` period at commit, rule 2). `party_named_by_loan` reads every period (rule 9). Its `down` refuses while any Loan has more than one period.
2. **Rules 1, 3, 4** (`domains/financing/borrower-periods.ts`, `application/loan-borrower-changes.ts`, `api/loan-borrower-changes.ts`, `infrastructure/postgres/loan-borrower-period-repository.ts`): `GET /loans/{id}/borrower-changes` (and `?asOf=` → `{ asOf, period | null }`), `POST …/borrower-changes` (If-Match the Loan's ETag, `Idempotency-Key`, `201` with the period's version as ETag) and `POST …/{borrowerPeriodId}/void` (If-Match the period's version), in the decided order of refusals. A writer takes the Parties it names `FOR SHARE` in id order, then the Loan row `FOR UPDATE` (the amend's order), so a change, an amend and a void of one Loan wait for each other.
3. **Rule 5 (question 1):** the amend's `borrowerPartyIds` corrects the latest `VALID` period (and with it the mirror); a lender who is a borrower of an earlier `VALID` period is a `400` field error `LENDER_IS_BORROWER` at `lenderPartyId` (edge case 6).
4. **Rules 6–8:** the readers take a `Borrowers` value, either today's list or the history (`borrowersOn(day)`): the attribution per share date (`domains/taxation/attribution-parts.ts`, `tax-year-view.ts`), the end-of-letting scan per day and `salePrice` on `E − 1` (`domains/financing/letting-end.ts`, `letting-ended-review.ts`, `domains/taxation/loan-letting-end.ts`, `tax-year-letting-end.ts`; question 4 gives `E` with the review), the capitalised component per booking date (`infrastructure/postgres/capitalized-loan-interest.ts`). A one-period history gives byte for byte today's answer.
5. **Rule 9:** the export carries `borrowerPeriods` per Loan after `allocationSets` (not counted in `recordCount`); §19.2's uses and `GET /loans?partyId=` find a Party of any `VALID` period.
6. **Rule 10:** the fingerprints hash the receivers per share date, so a dated change in an acknowledged year reopens it (question 2, the release note below in `CHANGELOG.md`).
7. **The cockpit** (paths under `webapps/cockpit/src/`; `ui/financing/BorrowerHistory.tsx`, `api/loans.ts`, `api/loan-commands.ts`, `ui/financing/financing-labels.ts`): question 3's texts word for word, ui-guide §6.8 block „Darlehensnehmer mit Datum“. `gate/backend-pin.ts` moves to the backend commit of this pull request (199 routes), and after the merge of `main` with #787 (VC-X-158) to that merge commit (202 routes).
8. **Beside the spec's text:** the first period has `reason: null`; it also stands for the days before `startDate` (a read `?asOf` before `startDate` answers `period: null`); the new borrowers of a change are checked in body order; the amend's refusal for an earlier period's borrower names `lenderPartyId`. `FIRST_BORROWER_PERIOD` names the cockpit's action „Korrigieren“ (point 12).
9. **Tests:** `domains/financing/borrower-periods.test.ts`, `domains/taxation/tax-year-loan-borrower-history.test.ts` (the example to the cent, edge cases 1–3, rule 10), `infrastructure/postgres/loan-borrower-period-schema.test.ts` (guards, backfill, up/down), `loan-borrower-period-repository.test.ts` (order of refusals, replay, If-Match, amend, concurrency), `construction-period-repository.test.ts` (rule 8), `loan-borrower-history.e2e.test.ts` (eight walks, among them a change and its void leaving the view byte for byte the same), `api/loan-borrower-changes.test.ts`; in the cockpit `ui/financing/financing-borrower-history.test.tsx` and the gate in `api/loans.test.ts`. `loan-letting-ended-review.e2e.test.ts` „VC-X-149 (§41 rule 7, question 4): the sale price by the borrowers on E − 1, not by a later period …“ keeps A's sale price in the proposal after a dated change to C from after `E` (reading the latest period turns it red). The route goldens gain the three routes additively; the export records remove `borrowerPeriods` after checking it. No frozen rule's hash moves.
10. **Mutations** (each applied alone, restored from a copy): the latest period for every date, the side from `E` read on the booking date, the scan reading one list, the component reading the latest period, the mirror not reset by a void, the backfill from `debtFrom`, and `?partyId=` reading the mirror only each turn tests red.
11. **Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2027-01-02):** a void that would restore a borrower who is no longer ACTIVE is refused like rule 3's change naming an inactive Party; the spec left the case open. Before, 0024's `loan_parties` trigger raised on the mirror's write and the answer was `500 INTERNAL_ERROR`. Now the void checks, after rule 4's refusals (`412` included) and before any write, in the same transaction and without a further lock, the Parties the restored list names anew, and answers `422 PARTY_INACTIVE` with `details.partyId`, the change's answer. Tests: `loan-borrower-period-repository.test.ts` and `loan-borrower-history.e2e.test.ts` „a void that would restore a borrower no longer ACTIVE …“, each with the void of a twin Loan whose borrower is ACTIVE as the counter-check; dropping the check turns both red.

12. **Decided (Entscheidung des Projektinhabers, 2027-01-02, #788)**, verbatim: „1. Anfragegrenze: Der Browser-Job in der CI bekommt eine eigene Grenze von 3000 je Minute, nur über die CI-Konfiguration des Jobs; Mac mini und Compose-Vorgabe bleiben bei 600. Bedingung: Vorher prüfen, ob die neue Ansicht „Darlehensnehmer im Zeitverlauf“ die Regel „je Ansicht genau ein Lesen“ einhält; sendet das Cockpit dort je Darlehen oder je Periode eine eigene Anfrage, ist das der Fehler, und die Grenze bleibt, wie sie ist. Ergebnis der Prüfung im PR nennen. Die 429 im Browser-Job gelten bis dahin als Befund, nicht als Flake. 2. Text FIRST_BORROWER_PERIOD: „… falsch erfasste Namen über „Korrigieren“ korrigieren.“ wird zu „… falsch erfasste Namen über „Korrigieren“ berichtigen.“ Text wie Schaltfläche, ui-guide entsprechend.“
    - **The check of point 1:** a Loan's page reads `GET /loans/{id}/borrower-changes` exactly once. „Angaben zum Darlehen“ (for „Darlehensnehmer (ab {Datum})“) and „Darlehensnehmer im Zeitverlauf“ share one query key (`financingKeys.borrowerPeriods`), so the cockpit sends one request per view, none per period and none from the Loan list; after a change or a void the invalidation reads it once more. `financing-borrower-history.test.tsx` („one view, one read …“) pins it. So the browser-e2e job has its own limit `DE_RATE_LIMIT_REQUESTS_PER_MINUTE: '3000'` in `.github/workflows/ci.yml` (`docs/development/ci-checks.md`); `docker-compose.proxy.yml` and the Mac mini keep 600.
    - **The text of point 2:** the decided text read „… falsch erfasste Namen über „Bearbeiten“ korrigieren.“; it now reads, in `financing-labels.ts`, in ui-guide.md §6.8 and in open question 3 above: „Die Darlehensnehmer ab Vertragsbeginn lassen sich nicht aufheben; falsch erfasste Namen über „Korrigieren“ berichtigen.“

---

# 42. Create Loan

Superseded by §41.1 (`POST /api/v1/loans`).

---

# 43. Loan Terms

Superseded by §41.2.

---

# 44. Loan Allocation

Superseded by §41.3 (`POST /api/v1/loans/{id}/allocations`, a new dated set; the former `PUT` is gone, since sets are never overwritten).

---

# 45. Loan Schedule Query

Superseded by §41.4 (`GET /api/v1/loans/{id}/schedule[?from=&to=]`, derived on read; `version` is gone, since nothing is stored, P3-D5).

---

# 46. Loan Payment Reconciliation

Superseded by §41.5 (P3-D4): the split's `loanId` is the link, so there is no `reconcile-payment` command; `GET /api/v1/loans/{id}/payment-proposal?transactionId=` proposes the splits, and deviations from the plan are derived (VC-3-06).

---

# 58O. Payment Interval on the Loan's Terms (VC-X-53, implemented: migration 0070)

**Status:** **implemented** (VC-X-53, migration 0070; below, "As implemented (VC-X-53)"); **open questions 1–12 decided by the owner on 2026-11-05**, all as proposed, 8 and 12 with additions (Entscheidung des Projektinhabers, 2026-11-05; below, "Open questions (decided)"). Specified as: backlog VC-X-53, created by the owner's decision on §58L open question 4 (Entscheidung des Projektinhabers, 2026-11-04). **Migration:** one, the next free number at implementation (0070 at the time of writing: main 10709ad ends at 0069). Productive AfA recording stays disabled; nothing here touches it, and no unconfirmed tax assumption reads as released by it (open question 8 names the one tax question this item raises).

**What it amends:** §41.2 (the field `paymentIntervalMonths`, its order of checks, the annuity check 7, "In the database"; the bullet "`paymentFrequency`: unknown key; Phase 3 is monthly only" and P3-D2's "monthly only"), §41.4 (payment dates, interest, the 600-payment cap), §41.5's proposal and §41.6's planned remaining debt (through the schedule only), §41.7's cut schedule (unchanged rule, new dates), §58A's due date of a Loan interest split (`interestTiming`'s first period), §58L rule 1 (the schedule's period now follows the interval) and its "As implemented (VC-X-40)" (the new item flag for a recorded `interestPeriod` that deviates from the plan); data-model §21/§22 (`paymentFrequency` "not stored" becomes `paymentIntervalMonths`, stored).

**Unchanged guarantees:** with `paymentIntervalMonths = 1`, the value of every existing terms period (no backfill, the column's default), **every derived figure is the same as today, cent for cent and byte for byte apart from the new DTO key**: the schedule, the planned remaining debt and its per-property parts, the payment proposal, the payments read (open question 12's proposal changes the schedule's later rows, `planned`, `difference` and `fixedRateEnd` only where the bookings deviate from the plan, and the proposal only where a purpose text states the split), §58A's years and due dates, §58L's periods and parts, §59E's sources, ACC7 and ACC8. Terms stay appended, never edited, only the last one voidable (P3-D2). The ledger stays the truth (ADR-015): the interval changes only the plan, never a split, a classification or cash. §58L's rules 2–10 (calendar days, one `distribute` per split, uncovered days, rule 8 without a schedule, the owners on the booking date, the year by payment) are unchanged; the recorded `interestPeriod` is never read by the 10-day rule; its precedence against the plan is "Precedence of the plan and the recorded `interestPeriod`" below (open question 11). `DE_CASH_TIMING@1` and its pinned hash are unchanged (the hash covers the rule's parameters, `infrastructure/hashing/frozen-rules.test.ts:85`, not the schedule). Realm isolation, idempotency and the locks of P3-D8 are unchanged. Financing's `paymentsInYear` (§41.6) stays by the booking date's set (§58L decision 12).

**Why a section of its own, after §58N:** VC-X-53 is a backlog item of its own; §58L created it and left the payment interval out of VC-X-40, so its number is the next free letter (verified: §58N is the last §58 letter on main 10709ad).

### The decided fact (verbatim)

Cited as „Entscheidung des Projektinhabers, 2026-11-04“ (the owner's answer on §58L open question 4, L4; recorded in full in §58L "Decided by the owner on 2026-11-04 (chat)"):

> - **L4: wie vorgeschlagen, plus eine Backlog-Zeile.** Der erfasste `interestPeriod` an der Klassifikation macht das Dezember-Beispiel abbildbar und ist verhältnismäßig, weil deutsche Annuitätendarlehen fast immer monatlich zahlen. Der dauerhaft richtige Ort des Fakts ist aber das Zahlungsintervall in den Konditionen, denn ein jährlich zahlendes Darlehen hat heute auch einen falschen Plan und eine falsche Restschuld. Also neue Zeile `paymentIntervalMonths` an den Terms; sobald sie da ist, wird ein erfasster Zeitraum, der vom Plan abweicht, geflaggt.

So two things are decided: **the field** (`paymentIntervalMonths` on the terms, the lasting place of the fact) and **the flag** (once the field exists, a recorded `interestPeriod` that deviates from the plan is flagged). Everything else below (the values, the derivation, the flag's name and level, the precedence of the plan over the recorded period, the first payment's reconciliation with the real bookings, the migration) is this section's proposal and open to the owner (open questions 1–12). The name of the field is the owner's; data-model §21's `paymentFrequency` (an enum, "fixed to `MONTHLY`" by P3-D2) is not used.

### As the code stands (main 10709ad; paths relative to `services/de-backend/src/`)

- **The terms have no interval:** `LoanTermsData` (`domains/financing/terms.ts:23-37`) has no such field; the module's doc states "monthly payments from `firstPaymentDate`" (`:5-10`). The create body is strict (`api/loan-terms.ts:32-45`), so `paymentFrequency` and any other key are `400` (pinned by `api/loan-terms.test.ts:151` and `api/loans.test.ts:160`). The response (`api/loan-terms.ts:266-286`), the `CREATED` AuditRecord's metadata (`infrastructure/postgres/loan-terms-repository.ts:135-149`) and the idempotency fingerprint (`terms.ts:308-322`) carry no interval.
- **The schedule is monthly:** `walkSchedule` (`terms.ts:116-149`) takes `addMonths(period.firstPaymentDate, k)` for k = 0, 1, 2, … (`:129`), stops at the next `VALID` period's `validFrom`, after `maturityDate`, at a balance of 0 and at `MAX_PAYMENTS = 600` entries in all (`:93-94`, `:128`), and charges `monthlyInterest(balance, rate)` = `round_half_up(balance × rate / 100 / 12)` (`:75-80`, `:131`). `addMonths` counts from the original date and clamps to the month's last day (`shared/business-date.ts:43-58`). The annuity check 7 of §41.2 compares `scheduledPayment` with one month's interest (`terms.ts:348-353`).
- **Everything else reads that one schedule:** the planned remaining debt `plannedBalanceOn` (`terms.ts:274-285`) and `debtOn` (`domains/financing/debt.ts:67-86`); `fixedRateEnd` (`terms.ts:222-232`); the cut at a closing `closedSchedule`/`loanSchedule` (`terms.ts:238-263`); the payment proposal's `nearestEntry` (`domains/financing/payment-proposal.ts:46-57`); the 10-day rule's timing (`infrastructure/postgres/tax-source-facts.ts:243-258`); §58L's period facts (`infrastructure/postgres/loan-interest-periods.ts:14-23`, used by the view, §58G's `partOn`, §58I Part 2 and §59E); §58E's `LOAN_TERMS_ADDED`/`_VOIDED` and §58H's `LOAN_CLOSED` year changes (`domains/taxation/attribution-history.ts:204-208`, `:240-246`). Every one of them reads the terms through `periodsOf`/`toTerms` (`loan-terms-repository.ts:279-291`, `:300`), so one new column reaches them all.
- **The interest period of an entry:** `interestTiming` (`domains/taxation/cash-timing.ts:117-141`) takes the entry nearest to the booking date and the period from the day after the previous entry to its payment date; **the first entry's period is one month long** (`addMonths(due, -1)`, `:131`). §58L's `interestPeriodOf` (`domains/taxation/loan-interest-periods.ts:44-56`) clips it at `debtFrom`.
- **So a non-monthly Loan is wrong in three places today:** its plan has a payment every month (twelve where the lender debits four or one), its planned remaining debt falls monthly, and its interest periods are one month long, so an annual or quarterly interest is distributed by the last month's sets (§58L Example 2). VC-X-40's recorded `interestPeriod` on the classification (`tax_classification.interest_period_from`/`_until`, migration 0069) repairs the third for one split at a time; nothing compares it with the plan.
- **The database:** `loan_terms` (`infrastructure/postgres/migrations/0025_loan_terms.ts:20-45`) with `loan_terms_append` (`:52-88`) and `loan_terms_frozen` (`:89-126`), whose `IS DISTINCT FROM` lists every data column by name (`:97-103`), so a new column is not frozen until that list names it.
- **The flags:** §58L's `INTEREST_PERIOD_UNKNOWN` (`domains/taxation/tax-year-loan-interest.ts:154-157`; its level `domains/taxation/tax-year-review.ts:91-92`) is the only flag about the interest period; no flag reads the recorded period.

### The rule

1. **The field.** Each terms period has `paymentIntervalMonths`, an integer in **{1, 3, 6, 12}** (monthly, quarterly, half-yearly, yearly; open question 1): the months between two planned payments of that period. **Default 1**: a create without the key is a monthly period, exactly as today; every existing period is 1 (the column's default, no backfill, no AuditRecord).
2. **Payment dates** (§41.4): a period's k-th payment falls on `addMonths(firstPaymentDate, k × paymentIntervalMonths)`, k = 0, 1, 2, …, always counted from `firstPaymentDate` and clamped to the month's last day (open question 2: the anchor is `firstPaymentDate`, not the calendar). Quarterly from 2027-01-31: 2027-04-30, 2027-07-31, 2027-10-31, 2028-01-31; quarterly from 2027-11-30: 2028-02-29, 2028-05-30, 2028-08-30; half-yearly from 2027-08-31: 2028-02-29, 2028-08-31; yearly from 2028-02-29: 2029-02-28, 2030-02-28, 2031-02-28, 2032-02-29. With 1 this is today's formula.
3. **Where a period's payments stop:** unchanged (before the next `VALID` period's `validFrom`, never after `maturityDate`, once the balance is 0), and **the cap is 50 years of intervals**: the plan ends with `PAYMENT_CAP` once the sum of the entries' intervals reaches 600 months (600 monthly, 200 quarterly, 100 half-yearly, 50 yearly payments; open question 9). With 1 this is today's 600 payments.
4. **Interest per entry:** `round_half_up(balanceBefore × rate × paymentIntervalMonths / 100 / 12)` to the cent, the same 30/360 convention, in integer arithmetic (`monthlyInterest` becomes `periodInterest(balance, rate, months)`; with 1 the same function). **Every entry charges its full interval**, the first entry of a period too, as today's first monthly entry charges a full month whatever the days since `debtFrom` or `validFrom` (open question 3).
5. **Principal, payment, balance:** unchanged formulas per entry (`ANNUITY`: `min(scheduledPayment − interest, balanceBefore)`; `INTEREST_ONLY`: 0). `scheduledPayment` is the payment **per interval**, as on the contract (a quarterly rate of 1 800.00 is entered as 1 800.00).
6. **The annuity check** (§41.2 check 7): `scheduledPayment` must exceed the first entry's interest **over the period's interval** (rule 4); `details.firstInterest` is that amount. With 1, unchanged.
7. **Successive terms** may have different intervals (an Anschlussfinanzierung may change it; open question 4). Each period's entries follow its own interval from its own `firstPaymentDate`; the balance carries over as today.
8. **The interest period of an entry** (§58A's `economicPeriod`, §58L rule 1): from the day after the previous entry of the plan (whatever its period) to the entry's payment date, as today; **the first entry of the plan runs from `addMonths(paymentDate, −paymentIntervalMonths)` + 1 day**, the interval of its own period instead of one month (`cash-timing.ts:131`), clipped at `debtFrom` by §58L rule 1 as today. So the entry's period and its interest (rule 4) are the same interval, except for a first entry after `debtFrom` or a follow-up period starting off the previous rhythm (open question 3).
9. **A closing** (§41.7): unchanged: entries after `closingDate` are omitted, `endReason = CLOSED` when one was. A closing inside an interval leaves the days from the last kept entry to the closing without an entry, as today a closing inside a month does (open question 5).

### The first payment: the simple rule plus reconciliation with the real bookings (open question 12; issue #121, case A)

Open question 12 by the owner's request („Ja, 25.09. war die Auszahlung, nimm es als Frage 12 auf“; Entscheidung des Projektinhabers, 2026-11-05, for its place as question 12 of this section only; its content is open). It comes from the real-data run's finding F9 (`docs/development/real-data-run.md`, step 2; #121), which the first real debit answered (amounts stay out of this document):

- the total debit equals the planned payment (the annuity is fixed);
- the lender charged interest for **36 days** by 30/360 (exactly 1.2 times one month's interest), from the payout to the end of the first payment's period, and the **principal share is reduced by the difference**: #121's **case A** (Teilzinsen inside the first payment), not a separate debit;
- so the plan (§41.4, rule 4 above: a full interval on the first entry) overstates the first principal share; every later balance, the planned remaining debt and `summary.fixedRateEnd` deviate by that difference (growing by its interest); and §58L's interest period of the first payment is payout – end of the first period, not one month.

**The owner's direction for question 12** (chat, 2026-11-05; quoted as direction, the substance stays open question 12): „Warum machen wir es nicht so, dass die einfach Regel gilt und dann die Daten immer mit dem echten Upload abgeglichen und bei Abweichungen auf die Echtwelt Daten korrigiert werden“ (and, asked whether question 12 is to be rewritten accordingly: „Ja“).

**What the code does today** (main 10709ad; checked for this rewrite):

- **The schedule never looks at the ledger.** `walkSchedule` starts from `principalOriginal` (`domains/financing/terms.ts:122`) and only a terms period's `principalAtStart` restarts the balance (`:125`); its inputs are the Loan and its terms (`application/loan-terms.ts:143`, `loanSchedule(inputs.loan, inputs.periods)`). So the plan is computed from the contract start for its whole length, whatever was booked.
- **The planned remaining debt is the contract plan too:** `debtOn`'s `planned` is `plannedBalanceOn(principalOriginal, maturityDate, periods, d + 1)` (`domains/financing/debt.ts:84`), again from the contract start (`terms.ts:274-285`); `summary.fixedRateEnd` the same (`terms.ts:222-232`). Only **`actual`** reads the ledger: `principalOriginal` − the counted `LOAN_PRINCIPAL` splits up to `d` (`debt.ts:46-59`, `:74`, `:80`), and `difference = actual − planned` is therefore **cumulative**: one stub difference, special repayment or missed payment stays in every later `difference`, and every later planned row keeps the contract's balance.
- **The payment proposal takes the plan's split:** `proposePayment` (`domains/financing/payment-proposal.ts:62-78`) proposes `min(entry.interest, amount)` as interest and the rest as principal for the nearest entry (`:66-71`); the only deviation it states is `AMOUNT_DIFFERS_FROM_SCHEDULE` for the total (`:73`). It reads no purpose text: `ProposalTransaction` has no description (`:11-20`), although the Transaction has one (`ledger_transaction.description`, `infrastructure/postgres/schema.ts:573`; the rent suggestion already reads months from it, `domains/rent-reconciliation/suggestion.ts:97`).
- **Tax figures use only booked splits:** the tax-year view's Loan interest is the counted `LOAN_INTEREST` splits (`infrastructure/postgres/tax-year-reads.ts:239-281`, the category filter `:260`); the plan contributes **dates only** (§58A's due date through `interestTiming`, `tax-source-facts.ts:243-258`; §58L's interest period, `loan-interest-periods.ts:14-23`), never an amount. Principal is no tax figure.

**Proposal** (open question 12): **the simple rule stays** (rule 4: a full interval on every entry, the first one too; no new terms field), **and the plan is reconciled with the real bookings**:

- **(a) The split from the bank's purpose text.** The payment proposal (§41.5) reads the Transaction's purpose text (`description`) and, where it states the split, proposes **that** split: the BBBank form `RECHN.ZINS <interest> TILG./ENTG. <principal> TILGUNG PER <date>` (`<interest>`, `<principal>` German amounts such as `1.234,56`; `<date>` `DD.MM.YYYY`; spaces between the tokens tolerant, case as the bank writes it). The parsed split is used only when `<interest> + <principal>` equals the debit's amount exactly; otherwise, and for any other text or bank format, **no parsed proposal**: the plan's split as today (the fallback), with the flag `PURPOSE_SPLIT_NOT_MATCHING` (informative) only when the pattern was found but did not add up. The plan's split is always computed beside it as the counter-check: the response gains `source` (`PURPOSE_TEXT` | `SCHEDULE`) and `scheduleSplit: { interest, principal }`, and a parsed split that differs from the plan's carries `SPLIT_DIFFERS_FROM_SCHEDULE` (informative, with both splits). The pattern is code (one parser per bank format, versioned by its name, e.g. `BBBANK_LOAN_DEBIT`); other formats are added when real data shows them. A person still confirms the splits (§41.5; DE never writes splits on its own, ADR-015).
- **(b) The plan re-anchored on the actual remaining debt ("rebased").** The schedule (§41.4) and the planned remaining debt (§41.6) read the Loan's counted splits (§41.5's counting rule, in the same snapshot). The **last booked payment** is the latest booking date of a counted split of the Loan. A regular debit (one with a `LOAN_INTEREST` split) is matched to its nearest entry (§41.5's `nearestEntry`) and counts as that entry paid; a principal-only payment (a special repayment) matches no entry. **The rebase starts with the first entry after the matched entry, or, for a principal-only payment, with the first entry after its booking date**: that entry and every later one are computed from the actual remaining debt on the last booked payment's date (§41.6's `actual`), with the same rules (rule 4, the annuity, the interval, the stops); every earlier entry stays the contract's plan. So a stub difference, a special repayment or a missed principal changes the following rows once and does not propagate as a difference: `planned` and `difference` (§41.6) and `summary.fixedRateEnd` read the rebased plan. The contract plan stays visible beside it: the schedule's response gains `rebasedOn: { bookingDate, entryNumber, actualBalance }` (or `null` without a booked payment, then the plan is exactly today's), and the remaining-debt read gains `plannedAsContracted` and `differenceAsContracted` (today's `planned` and `difference`, cumulative). **Taxation keeps reading the plan as contracted** (its payment dates; `loanSchedule` unchanged for `tax-source-facts.ts`, `loan-interest-periods.ts`, `attribution-history.ts`), so a rebase that ends a plan earlier (after a special repayment) moves no due date and no interest period, and no tax figure changes.
- **(c) A deviation flagged once, on its payment.** Where a booked payment's split differs from its matched entry's (interest or principal; the total is `AMOUNT_DIFFERS_FROM_SCHEDULE`'s, unchanged), the schedule's entry carries `BOOKED_SPLIT_DIFFERS_FROM_PLAN` with `{ transactionId, booked: { interest, principal }, planned: { interest, principal } }`, **informative**: it changes no tax figure (the booked splits are what counts, above) and no later entry repeats it, since the rows after it are rebased. It is shown in the schedule's items and in the remaining-debt read's `rebasedOn`; not in the tax-year view.
- **§58L's first interest period** (payout to the end of the first period) is **not** derived: it matters only when an allocation set changes inside that stub, and then the recorded `interestPeriod` of VC-X-40 (the fallback of "Precedence of the plan and the recorded `interestPeriod`" above) states it, flagged by `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE` as any deviation (open where the parts differ).
- **No migration** for question 12 under this proposal (the parser and the rebase are code; the purpose text and the splits exist).
- **Unchanged for a Loan without a booked payment, or booked exactly as planned:** the rebased plan equals the contract plan cent for cent, so ACC7 and ACC8 (no terms or monthly terms; tax figures from splits) stay unchanged. **Changed by design:** `planned`, `difference` and `fixedRateEnd` of a Loan whose bookings deviated from the plan (e.g. §41.6's tests of a special repayment, which then assert `differenceAsContracted` for the cumulative figure).

**Example (synthetic).** Loan F: `principalOriginal` 120 000.00, paid out (`disbursementDate`) 2027-04-25, one `ANNUITY` period from 2027-04-25 at `"3.000"`, `scheduledPayment` 600.00, `firstPaymentDate` 2027-05-31, monthly. The plan's first entry: 300.00 / 300.00 / 119 700.00. The bank debits 600.00 on 2027-05-31 with the purpose text `RECHN.ZINS 360,00 TILG./ENTG. 240,00 TILGUNG PER 31.05.2027` (36 days of interest, synthetic figures).

- **(a)** The proposal: `source = PURPOSE_TEXT`, interest **360.00**, principal **240.00** (360.00 + 240.00 = 600.00, the debit); `scheduleSplit` 300.00 / 300.00; `SPLIT_DIFFERS_FROM_SCHEDULE`. With the text `RECHN.ZINS 360,00 TILG./ENTG. 250,00 TILGUNG PER 31.05.2027` (610.00 ≠ 600.00): no parsed proposal, the plan's 300.00 / 300.00 with `PURPOSE_SPLIT_NOT_MATCHING`. With another bank's text: the plan's split, no flag.
- **(b)** Once the splits 360.00 / 240.00 are confirmed: `actual` 119 760.00; `rebasedOn` { 2027-05-31, entry 1, 119 760.00 }; the next entries from it: 2027-06-30 **299.40 / 300.60 / 119 459.40**, 2027-07-31 **298.65 / 301.35 / 119 158.05** (the contract plan: 299.25 / 300.75 / 119 399.25 and 298.50 / 301.50 / 119 097.75). On 2027-06-15: `planned` 119 760.00, `difference` **0.00**; `plannedAsContracted` 119 700.00, `differenceAsContracted` **+60.00**.
- **(c)** Entry 1 carries `BOOKED_SPLIT_DIFFERS_FROM_PLAN` (booked 360.00 / 240.00, planned 300.00 / 300.00), informative; entry 2, booked as rebased (299.40 / 300.60), carries none.
- **After a special repayment** (Loan M of the example below: entry 1 on 2027-01-31 booked as planned, then a principal-only `LOAN_PRINCIPAL` split of 5 000.00 booked 2027-02-15): `actual` 114 700.00; the special repayment matches no entry (it would otherwise be nearest to entry 2, 13 days against 15, and swallow it), so the rebase starts with entry 2, the first after 2027-02-15: entry 2 (2027-02-28) **286.75 / 313.25 / 114 386.75**, entry 3 285.97 (285.966875) / 314.03 / 114 072.72 (the contract plan: 299.25 / 300.75 / 119 399.25). On 2027-02-20: `planned` 114 700.00, `difference` 0.00; `differenceAsContracted` −5 000.00.
- **The tax-year view:** the 2027-05-31 debit's interest is 360.00 by its split (as today); its §58L period is the plan's 2027-05-01 – 2027-05-31 unless a recorded `interestPeriod` states 2027-04-25 – 2027-05-31.

**Alternative (a) of question 12, kept from the earlier versions of this section: `firstInterestFrom` on the terms** (with its figures; under this alternative in the same migration as `paymentIntervalMonths`):

- **The field:** `firstInterestFrom` (business date, optional, `null` by default) on a terms period: the day interest starts to accrue for the first entry. Only on a Loan's **first** terms period (`422 FIRST_INTEREST_FROM_NOT_ON_FIRST_TERMS` otherwise, the mirror of `PRINCIPAL_AT_START_ON_FIRST_TERMS`); not before the Loan's `debtFrom` (`422 FIRST_INTEREST_BEFORE_DEBT` with `details.debtFrom`); **not after the first entry's period start** `addMonths(firstPaymentDate, −paymentIntervalMonths) + 1 day` (`400 AFTER_PERIOD_START`).
- **The first entry's interest** (review round 1 on #272: equality with rule 4 by construction): rule 4's full interval **plus the extra days before the period start**, in one rounding: `round_half_up(balanceBefore × rate × (n × 30 + extraDays) / 100 / 360)` to the cent, where `periodStart = addMonths(firstPaymentDate, −n) + 1 day` and `extraDays = days30/360(firstInterestFrom − 1 day, periodStart − 1 day)`, the days from `firstInterestFrom` up to and including the day before the period start. `days30/360(a, b) = (Y2 − Y1) × 360 + (M2 − M1) × 30 + (D2 − D1)`, D1 = 31 → 30, D2 = 31 → 30 only when D1 ≥ 30 (the 30/360 "bond basis"). Since `n × 30 / 360 = n / 12`, **`firstInterestFrom` = `periodStart` gives `extraDays` = 0 and exactly rule 4's interest for every month and quarter** (a period start on 30 March, 1 March, 1 April, a due date on the 29th, February or a quarter ending in June alike). The real case (a payout on the 25th of a 30-day month, the period starting on the 1st of the next month): `extraDays` = 30 − 24 = 6, 30 + 6 = **36**, the lender's figure. (A plain bond count from `firstInterestFrom` to the payment date would not reduce to rule 4: a period start of 1 April with the payment on 29 April counts 28, not 30.)
- **Annuity unchanged:** `scheduledPayment` stays the payment; `principal = min(scheduledPayment − interest, balanceBefore)`, so the stub's extra interest lowers the first principal share and every later balance follows. `INTEREST_ONLY`: the first payment is the stub's interest. Check 7 (§41.2) compares `scheduledPayment` with this first interest.
- **§58L / §58A:** the first entry's interest period starts at `firstInterestFrom` (rule 8 above; the clip at `debtFrom` then changes nothing). The 10-day rule's `economicPeriod` of that entry is the same period (one function); its due date is unchanged.
- **`null`:** today's behaviour (rule 4 and rule 8 above), byte for byte; every existing period is `null` (no backfill), so ACC7 and ACC8 are unchanged.
- **API, database:** the create body gains `firstInterestFrom` (optional), the response gains it (`null`), the AuditRecord's metadata and the fingerprint only when not `null`; in **the same migration** as `paymentIntervalMonths`: `first_interest_from date NULL`, CHECK `first_interest_from IS NULL OR first_interest_from <= first_payment_date`, `loan_terms_append` refusing it on a period that is not the Loan's first `VALID` one and before `debtFrom`, `loan_terms_frozen` with the column in its list, `down` refusing while a value is stated.

**Its example (synthetic; recomputed in review round 1 on #272).** Loan F: `principalOriginal` 120 000.00, paid out (`disbursementDate`) **2027-04-25**, one `ANNUITY` period from 2027-04-25 at `"3.000"`, `scheduledPayment` 600.00, `firstPaymentDate` 2027-05-31, monthly. The first entry's period starts 2027-05-01; `firstInterestFrom` 2027-04-25 gives `extraDays` = days30/360(2027-04-24, 2027-04-30) = **6**, so 30 + 6 = **36 days**.

| # | paymentDate | `firstInterestFrom` `null` (today): interest / principal / balanceAfter | `firstInterestFrom` 2027-04-25: interest / principal / balanceAfter |
|---|---|---|---|
| 1 | 2027-05-31 | 300.00 / 300.00 / 119 700.00 | **360.00** (120 000.00 × 3 % × 36/360, 1.2 × 300.00) / **240.00** / **119 760.00** |
| 2 | 2027-06-30 | 299.25 / 300.75 / 119 399.25 | 299.40 / 300.60 / 119 459.40 |
| 3 | 2027-07-31 | 298.50 / 301.50 / 119 097.75 | 298.65 / 301.35 / 119 158.05 |

- The payment is 600.00 in both; the balances differ by 60.00, 60.15, 60.30, …; `planned` (§41.6) and `fixedRateEnd` follow the right column.
- The figures are those of the first version of this example; only the dates moved (from a February payout to an April one), since the new count gives 36 days only for a 30-day month.
- §58L: the debit of 2027-05-31 has the interest period **2027-04-25 – 2027-05-31** (37 calendar days, §58L rule 2 counts calendar days; the extra days are 30/360 only for the interest) instead of 2027-05-01 – 2027-05-31.
- **February variant** (paid out and `firstInterestFrom` 2027-02-25, `firstPaymentDate` 2027-03-31, period start 2027-03-01): `extraDays` = days30/360(2027-02-24, 2027-02-28) = **4**, 34 days: interest **340.00**, principal **260.00**, balance **119 740.00** (the plain bond count from 2027-02-25 to 2027-03-31 would give 36 and 360.00; open question 12 names the choice).
- **With interval 3** (Loan F quarterly, `scheduledPayment` 1 800.00, `firstPaymentDate` 2027-03-31, period start 2027-01-01, paid out and `firstInterestFrom` **2026-12-25**): `extraDays` = days30/360(2026-12-24, 2026-12-31) = **7** (D2 = 31 stays, D1 = 24 < 30), 90 + 7 = **97 days**: interest **970.00**, principal **830.00**, balance **119 170.00**; the second entry (2027-06-30) 893.78 (893.775) / 906.22 / 118 263.78; the first interest period 2026-12-25 – 2027-03-31. (The first version had 96 days and 960.00 by the plain count.)

### Effects

- **Schedule (§41.4):** the entries and the summary follow rules 2–5; `number`, the window and `endReason` work as today. `fixedRateEnd` reads the planned balance as today, so it follows the interval.
- **Remaining debt (§41.6):** `planned` is the balance after the last entry on or before `d` (unchanged definition): for a quarterly Loan it steps once a quarter, so a Loan the lender debits quarterly no longer shows a positive `difference` in the months between. `actual`, `difference`, the per-property distribution (largest remainder, ties by `propertyReferenceId`) and `LOAN_NOT_ALLOCATED` are unchanged. `MATURITY` and `PAYMENT_CAP` keep their meaning.
- **Payment proposal (§41.5):** proposes from the nearest entry of the interval's plan; its interest is the interval's (rule 4). Refusals unchanged.
- **Payments read (§41.6):** unchanged (by the booking date, from the ledger).
- **Closings (§41.7):** the cut is unchanged; `settledAmount`, `SPLITS_AFTER_CLOSING` and `REMAINING_DEBT_NOT_ZERO` read the ledger and are unchanged. The schedule's `balanceDue` after a cut is the omitted entry's `balanceBefore`, as today.
- **§58A's 10-day rule:** the due date of a Loan interest split is the nearest entry of the interval's plan (source `LOAN_SCHEDULE`, unchanged); its window, its "payment and due date in the window" test (§58F) and `DE_CASH_TIMING@1` are unchanged (open question 8). A split's year can move only where the nearest entry of the interval's plan differs from the monthly one's, e.g. a quarterly Loan due on the 5th of February, May, August and November (`firstPaymentDate` 2027-02-05) with a debit booked 2028-01-03: the same terms without the interval (monthly from 2027-02-05), whose nearest entry 2028-01-05 lies in the window (2027 by the 10-day rule), the quarterly plan's nearest entry 2028-02-05 (33 days, against 59 to 2027-11-05) does not (2028, the booking year). Such a move is caused by a `LoanTerms` record and is flagged as today by §58E's year kinds `LOAN_TERMS_ADDED`/`_VOIDED` (`attribution-history.ts:204-208`, which reads the same `loanSchedule`).
- **§58L's interest periods:** rule 8 above makes the schedule's period the interval, so a quarterly or yearly Loan's interest is distributed over the quarter or the year by the sets valid on each day, **without a recorded `interestPeriod`** (§58L Example 2 with `paymentIntervalMonths = 12` and `firstPaymentDate` 2026-12-31, entries 2026-12-31, 2027-12-31, …: the debit of 2027-12-30 is nearest to 2027-12-31, its period 2027-01-01 – 2027-12-31, P1 2,730.00, P2 920.00, as with the recorded period). A recorded period still wins (§58L rule 1).
- **§59E's capitalised interest** reads the same period (`loanPeriodFactsOf`): a quarterly construction-period interest spanning a set change now meets `SEVERAL_ALLOCATION_SETS` where a monthly period did not; the rule is unchanged.
- **The new flag** (below) is the only new code in the tax-year view.

### The deviation flag (the owner's decision; its form open questions 6 and 7)

- **Name:** `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE`, an **item flag** on the Loan interest item of a split whose current classification records an `interestPeriod` (VC-X-40) **and** whose Loan has a schedule (at least one entry, so not §58L rule 8).
- **When:** the recorded `{ from, until }` differs from the schedule's period of the split (rule 8 above: `interestTiming` over the interval's plan, nearest entry to the booking date, clipped at `debtFrom`) in either end. Equal periods raise nothing; under open question 5's proposal a recorded period from the day after a `CLOSED` Loan's last kept entry to its `closingDate` counts as equal. A Loan without terms has no plan to deviate from (no flag; rule 8 of §58L does not apply either, the recorded period wins).
- **Level (open question 6, proposal): open when the deviation matters, informative otherwise.** The view distributes the split once by the recorded period (as today) and once by the schedule's (§58L rules 2–5); **open** when the two give different parts for some PropertyReference (or one is covered and the other not), **informative** when every part is the same (e.g. a recorded 2027-04-02 – 2027-07-01 against the schedule's 2027-04-01 – 2027-06-30, both in one set). The level is the same in every view, since it compares the whole distribution. An open flag makes the year not final (§58C's rule for `final`); it clears when the terms state the right interval (a new or re-entered terms period, §41.2) or the classification is superseded by one with a matching or no `interestPeriod`; there is no acknowledgement for it.
- **`details`:** `{ loanId, recorded: { from, until }, schedule: { from, until }, termsId, paymentIntervalMonths, partsDiffer }` (`termsId` and `paymentIntervalMonths` of the period of the nearest entry; `partsDiffer` decides the level, as `validAllocationSets` does for `INTEREST_PERIOD_UNKNOWN`, `tax-year-review.ts:91-92`).
- **Where it shows:** on the item in the PropertyReference and owner views of every PropertyReference the split is attributed to, counted in the year's `review` like every item flag; on a not attributed entry (§58L rule 3) it is listed informative (the year is open by `LOAN_INTEREST_NOT_ATTRIBUTED` anyway, as VC-X-40's deviation (d) keeps `INTEREST_PERIOD_UNKNOWN` off such entries). Not in Financing's reads (the plan is Financing's, the classification is Taxation's).
- **Not a change flag:** it is no `ATTRIBUTION_INPUT_CHANGED` or `PROPERTY_PART_CHANGED` kind; it appears and disappears with the inputs, like `INTEREST_PERIOD_UNKNOWN`.
- **After the deployment** every recorded `interestPeriod` on a Loan whose terms keep the default 1 is compared with a monthly plan, so a recorded quarter or year is flagged at once (open question 7, proposal: as the owner's decision says, no exemption). No year is productively filed yet, so this is a release note, not a deployment flag (as §58L open question 2).

### Precedence of the plan and the recorded `interestPeriod` (open question 11)

Owner's context of 2026-11-05 (chat; context, not a decision on the open questions): the interval on the terms is the lasting place of the fact; once it exists, the plan itself gives the interest period, and VC-X-40's recorded `interestPeriod` per split (§58L L4, migration 0069) shrinks to the fallback for "interval missing / plan does not match" or becomes secondary. L4 itself (the recorded period wins over the schedule's for the allocation) is a decision of 2026-11-04; changing its precedence is an amendment the owner makes with open question 11.

- **Primary source: the plan with its interval.** For a Loan with a schedule (at least one `VALID` terms period), the interest period of a split is the schedule's (rule 8 above, §58L rule 1's `interestTiming` clipped at `debtFrom`). Entering the right interval on the terms is the intended way to get a quarterly or yearly period; the release note and the flag point there.
- **The recorded `interestPeriod` only where** (proposal, open question 11):
  1. the Loan has **no schedule** (no `VALID` terms; §58L rule 8 would otherwise apply): the recorded period is the only source, and no flag is raised (there is no plan to deviate from);
  2. the recorded period **deviates from the plan**: it stays in effect for the allocation (L4 unchanged in effect), and the split carries `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE` (open where the parts differ). So the deviation is never silent, and it is resolved by putting the interval on the terms or superseding the classification;
  3. the recorded period **equals the plan's**: it changes nothing (the same parts), no flag; it is redundant and may stay.
- **The 10-day rule** never reads the recorded period (L4, unchanged); it reads the plan's due date.
- **Existing recorded periods** (0069's `tax_classification.interest_period_from`/`_until`) are **kept as they are**: no migration touches, moves or deletes them (0069's frozen guard stays), no AuditRecord is written for them. From the deployment on, each is compared with its Loan's plan and flagged when it deviates (open question 7: also on Loans still at interval 1). A person resolves a flag by entering the interval on the terms (the recorded period then equals the plan and the flag disappears) or by superseding the classification without `interestPeriod`.
- **New recorded periods:** `POST /tax-classifications` keeps accepting `interestPeriod` (VC-X-40's checks unchanged) under the proposal; under alternative (b) of open question 11 it is refused on a split whose Loan has a schedule.
- **In the view:** `loanAllocation.interestPeriod.source` stays `LOAN_SCHEDULE` or `CLASSIFICATION` (VC-X-40's values); with the proposal, `CLASSIFICATION` appears only in cases 1 and 2 above (in case 3 the source reads `LOAN_SCHEDULE`, the recorded period being redundant), so a `CLASSIFICATION` source on a Loan with a schedule always comes with the flag.

### API

- **`POST /api/v1/loans/{loanId}/terms`** (§41.2): the body gains `paymentIntervalMonths` (optional, a JSON integer in {1, 3, 6, 12}, default 1). A string, a fraction or `null` → `400 INVALID_FORMAT`; another integer → `400 OUT_OF_RANGE`. `paymentFrequency` stays an unknown key (`400`). Its place in the order of checks is step 1 (`400`); check 7 uses it (rule 6).
- **Idempotency (§15):** the fingerprint gains the interval **only when it is not 1**, so a key stored before the deployment replays (an omitted key and an explicit 1 are the same request).
- **AuditRecord `CREATED`** on `LoanTerms`: the metadata gains `paymentIntervalMonths` (always, from the deployment on); readers treat its absence in older records as 1.
- **`POST …/terms/{termsId}/void`:** unchanged (no body change; a period is never edited, so the interval of a wrong period is corrected by void and re-append while it is the last one, P3-D2).
- **Responses (additive):** every terms period (`POST`, `GET …/terms`, the void's `200`) gains `paymentIntervalMonths` (integer, never `null`). The schedule's items and summary, the remaining debt and the proposal keep their shapes (their figures follow the rule). The tax-year view gains only the new flag code.
- **No route changes;** `docs/development/api-inventory.md` unchanged (`yarn api:inventory:check`).

### Migration (the next free number at implementation; 0070 at the time of writing)

- `ALTER TABLE loan_terms ADD COLUMN payment_interval_months smallint NOT NULL DEFAULT 1`, with `CONSTRAINT loan_terms_payment_interval CHECK (payment_interval_months IN (1, 3, 6, 12))`. Existing rows read 1 (a constant default; no `UPDATE`, so `loan_terms_frozen` does not fire and writes no version, and no AuditRecord is written: **no backfill**).
- **Frozen:** `loan_terms_frozen` is replaced (`CREATE OR REPLACE FUNCTION`) with `payment_interval_months` added to both rows of its `IS DISTINCT FROM` (`0025_loan_terms.ts:97-103`); everything else of 0025's function stays word for word (the Loan write, `TERMS_NOT_LAST`, the `VALID` → `VOID` step with `version` + 1, never deleted).
- **`loan_terms_append`:** unchanged (the CHECK covers the values; the append rules do not read the interval).
- **`first_interest_from`** only under open question 12's alternative (a): in this migration as well, as described under "The first payment" (the column, its CHECK, the append rule, the frozen list, `down`). Open question 12's proposal needs no migration.
- **Not in the database:** the annuity check (needs the derivation, as today), the `400` codes, the flag (derived on read).
- **`down`:** refuses (`RAISE EXCEPTION`, naming the first such terms id) while any row has `payment_interval_months <> 1`, since dropping it would turn a quarterly plan silently monthly; otherwise restores 0025's `loan_terms_frozen` verbatim and drops the column (and with it the CHECK). The down tests of earlier migrations that run later `down`s first run this one first too.

### Example (synthetic)

PropertyReferences P1 and P2 (`propertyReferenceId` P1 < P2); P1 owned by A and B `"1/2"` each (A < B), P2 by C `"1/1"`, all from 2026-01-01. Two Loans, each `principalOriginal` 120 000.00, `debtFrom` 2027-01-01, one `ANNUITY` period from 2027-01-01 at `"3.000"`, no `maturityDate`. Sets of each Loan, `MANUAL`: S1 from 2027-01-01, P1 `"1/1"`; S2 from **2027-03-01**, P1 `"1/2"`, P2 `"1/2"`. All debits confirmed `OUTFLOW`s with `LOAN_INTEREST` and `LOAN_PRINCIPAL` splits naming the Loan, each exactly the contract's payment (for Loan Q the quarterly table below, also where its terms are entered without the interval).

**Loan M, monthly** (`paymentIntervalMonths` 1 or omitted; `scheduledPayment` 600.00, `firstPaymentDate` 2027-01-31). Unchanged by this item:

| # | paymentDate | balanceBefore | interest | principal | balanceAfter |
|---|---|---|---|---|---|
| 1 | 2027-01-31 | 120 000.00 | 300.00 | 300.00 | 119 700.00 |
| 2 | 2027-02-28 | 119 700.00 | 299.25 | 300.75 | 119 399.25 |
| 3 | 2027-03-31 | 119 399.25 | 298.50 (298.498125) | 301.50 | 119 097.75 |
| 4 | 2027-04-30 | 119 097.75 | 297.74 (297.744375) | 302.26 | 118 795.49 |
| … | … | … | … | … | … |
| 12 | 2027-12-31 | 116 658.44 | 291.65 | 308.35 | 116 350.09 |

2027: 12 payments, interest 3 550.09, principal 3 649.91.

**Loan Q, quarterly** (`paymentIntervalMonths` 3; `scheduledPayment` 1 800.00 per quarter, `firstPaymentDate` 2027-03-31). Interest `round_half_up(balance × 3 % × 3 / 12)`:

| # | paymentDate | balanceBefore | interest | principal | balanceAfter |
|---|---|---|---|---|---|
| 1 | 2027-03-31 | 120 000.00 | 900.00 | 900.00 | 119 100.00 |
| 2 | 2027-06-30 | 119 100.00 | 893.25 | 906.75 | 118 193.25 |
| 3 | 2027-09-30 | 118 193.25 | 886.45 (886.449375) | 913.55 | 117 279.70 |
| 4 | 2027-12-31 | 117 279.70 | 879.60 (879.59775) | 920.40 | 116 359.30 |

2027: 4 payments, interest 3 559.30, principal 3 640.70. The annuity check 7: 1 800.00 > 900.00.

**Loan Q as it must be entered today** (the same contract, no interval, so monthly from 2027-03-31 with 1 800.00): entries every month from 2027-03-31, the first 300.00 interest and 1 500.00 principal (balance 118 500.00), the second 296.25 and 1 503.75 (116 996.25), …, the tenth on 2027-12-31 leaving 104 830.12.

**Remaining debt (§41.6)**, the debits paid as planned:

| `asOf` | Loan M `planned` = `actual` | Loan Q today: `planned` / `actual` / `difference` | Loan Q with interval 3: `planned` = `actual`, `difference` |
|---|---|---|---|
| 2027-02-15 | 119 700.00 | 120 000.00 / 120 000.00 / 0.00 (no entry before 03-31) | 120 000.00, 0.00 |
| 2027-05-15 | 118 795.49 | 116 996.25 / 119 100.00 / **+2 103.75** | 119 100.00, 0.00 |
| 2027-12-31 | 116 350.09 | 104 830.12 / 116 359.30 / **+11 529.18** | 116 359.30, 0.00 |

Per property on 2027-05-15 (S2): Loan Q with interval 3, 119 100.00 → P1 **59 550.00**, P2 **59 550.00**; Loan M, 118 795.49 = 11 879 549 cents, 5 939 774.5 each, the cent to the lower id: P1 **59 397.75**, P2 **59 397.74** (unchanged).

**Interest period and distribution of the debit of 2027-03-31** (no recorded `interestPeriod`):

| | Period (schedule, §58L rule 1) | Segments | P1 | P2 |
|---|---|---|---|---|
| Loan M, 298.50 | 2027-03-01 – 2027-03-31 | S2 31 days | 149.25 | 149.25 |
| Loan Q today (monthly plan), 900.00 | 2027-03-01 – 2027-03-31 (the first entry, one month) | S2 31 days | 450.00 | 450.00 |
| **Loan Q with interval 3**, 900.00 | **2027-01-01 – 2027-03-31** (`addMonths(2027-03-31, −3)` + 1 day = 2027-01-01, 90 days; the clip at `debtFrom` changes nothing) | S1 59 days, S2 31 days | `w_P1` = 59/90 + 31/90 × 1/2 = **149/180**: **745.00** | `w_P2` = **31/180**: **155.00** |

- **The owners:** P1's 745.00 → A 372.50, B 372.50; P2's 155.00 → C. Each split's parts sum to its amount (90 000 cents × 149/180 = 74 500 exactly).
- **Loan Q's debit of 2027-06-30** (893.25, period 2027-04-01 – 2027-06-30, wholly S2, §58L rule 7): 89 325 cents, 44 662.5 each, the cent to the lower id: P1 **446.63**, P2 **446.62**.
- **Loan Q's 2027 by PropertyReference** (the September debit 886.45 = 88 645 cents, 44 322.5 each: P1 443.23, P2 443.22; the December debit 879.60: 439.80 each; both periods wholly S2):
  - **with interval 3:** P1 745.00 + 446.63 + 443.23 + 439.80 = **2 074.66**, P2 155.00 + 446.62 + 443.22 + 439.80 = **1 484.64**; sum **3 559.30**;
  - **today** (monthly plan, every debit's period the month of its nearest entry, all in S2): P1 450.00 + 446.63 + 443.23 + 439.80 = **1 779.66**, P2 450.00 + 446.62 + 443.22 + 439.80 = **1 779.64**; sum **3 559.30**;
  - the interval moves 295.00 from P2 to P1 and nothing into or out of the year; the sum is the Loan's interest of 2027 in both.
- **The year:** 2027 for each debit (booked in 2027; no window case).

**The deviation flag:**

- Loan Q entered **without** the interval, its debit of 2027-03-31 classified with the recorded `interestPeriod` 2027-01-01 – 2027-03-31 (VC-X-40): the view distributes by the recorded period (P1 745.00, P2 155.00), the schedule's period is 2027-03-01 – 2027-03-31 (P1 450.00, P2 450.00): **`INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE` open** (`partsDiffer: true`), 2027 not final.
- The same with **interval 3** on the terms: the schedule's period equals the recorded one: **no flag**.
- Interval 3 and the debit of 2027-06-30 recorded as 2027-04-02 – 2027-07-01 (the lender's statement off by a day): deviates, both periods wholly in S2, the parts the same (446.63, 446.62): **informative** (`partsDiffer: false`).

### Interaction with VC-X-54 and the change flags (§58E, §58G, §58H)

- **Setting the interval on an existing Loan** is a terms record: void the last period and append it again with the interval (P3-D2), or append a follow-up period. Both are `LoanTerms` AuditRecords (`CREATED`/`VOIDED`).
- **A year that moves** by such a record (the 10-day case above) is flagged as today: `LOAN_TERMS_ADDED`/`_VOIDED` are §58E's year kinds (0064, 0065) and read the schedule through `loanSchedule`, which then carries the interval.
- **A part that moves** (Loan Q's March debit: P1 450.00 → 745.00, P2 450.00 → 155.00 when the interval is entered after 2027's end) is **not flagged** until VC-X-54 makes terms records `PROPERTY_PART_CHANGED` kinds (**done: VC-X-54, §58P, migration 0071; flagged as `LOAN_TERMS_PART_ADDED` from then on, the pin inverted**); VC-X-40's pinning test ("a `LoanTerms` record after the year's end can move a part without a flag") stays, and VC-X-53 adds the interval case to it. Today's §58L already has the same gap for `firstPaymentDate` and terms changes; the interval makes it more frequent, since entering it on an existing non-monthly Loan is the expected step (open question 10).
- **The deviation flag** itself is no change kind (above); it may appear or disappear with such a record, which is visible in `review`, not acknowledged.
- **§58G, §58I Part 2, §59E:** follow the period through the one shared function (`distributeOverPeriod`, `loanPeriodFactsOf`); no rule of theirs changes.

### The code that changes (pointers)

- `domains/financing/terms.ts`: `LoanTermsData.paymentIntervalMonths`, `SchedulePeriod` (the Pick), `walkSchedule` (dates, interest, the cap in months), `periodInterest`, check 7, `termsFingerprint` (only when ≠ 1); the module's doc;
- `api/loan-terms.ts` (body, response), `infrastructure/postgres/loan-terms-repository.ts` (`COLUMNS`, insert, `toTerms`, the AuditRecord's metadata), `infrastructure/postgres/schema.ts` (`LoanTermsTable`);
- the schedule's entries carry the period's interval, so `interestTiming`'s first entry can take it (`domains/taxation/cash-timing.ts:131`; `LoanPeriodFacts` gains the first entry's interval or each entry's period start), read in `tax-source-facts.ts:243-258`, `loan-interest-periods.ts:14-23` and `attribution-history.ts`;
- `domains/taxation/tax-year-loan-interest.ts` (the flag, the second distribution for its level), `tax-year-review.ts` (the level by `partsDiffer`);
- the migration.

### The text that changes with the implementation

- §41.2: the field, the `paymentFrequency` bullet replaced, check 7, the response, "In the database"; §41.4: "Payment dates", "Interest", the cap; data-model §21/§22 (`paymentFrequency` "not stored" → `paymentIntervalMonths`); `docs/development/phase-3-plan.md`'s P3-D2 "monthly only" annotated with VC-X-53;
- §58L "As the code stands" ("The schedule is monthly only") and Example 2 (the interval as the lasting source); §58A's Loan interest period (the first entry's interval);
- the invariant suite: "a terms period's plan pays every `paymentIntervalMonths` months from `firstPaymentDate`" beside the existing schedule invariants.

### Tests the implementation needs

- **Domain (Financing, pure):**
  - Loan M's and Loan Q's tables row for row, the summaries, the annuity check at equality and one cent above for intervals 3, 6 and 12;
  - **unchanged money sums for monthly Loans:** a seeded property test over a few hundred plans (several periods, `principalAtStart`, `INTEREST_ONLY`, `maturityDate`, closings) comparing every entry, the summary, `plannedBalanceOn`, `debtOn` and `fixedRateEnd` with interval 1 (explicit and omitted) against today's derivation kept as an oracle in the test: identical in every cent;
  - the property test of §41.4 for each interval (Σ principal = `principalOriginal`, `payment = interest + principal`, `balanceAfter = balanceBefore − principal`, only the last payment below `scheduledPayment`);
  - **day of month 29–31:** quarterly from the 31st (30 April, 31 July), from 30 November (29 February in a leap year, then the 30th again), half-yearly from 31 August, yearly from 29 February (28 February, back to 29 February in 2032), always counted from `firstPaymentDate` (a counter-check: counting from the previous, clamped date drifts to the 28th);
  - **the first period:** a first entry after `debtFrom` with interval 3 charging a full quarter (rule 4); `debtFrom` 2027-01-15, `firstPaymentDate` 2027-03-31;
  - **an interval change via new terms:** monthly to quarterly and quarterly to yearly, the carried balance, the stop before `validFrom`, each period's own rhythm; `PREVIOUS_TERMS_WITHOUT_PAYMENT` unchanged;
  - **a closing mid-interval:** a quarterly Loan closed on 2027-05-15 (entries after it omitted, `endReason = CLOSED`, `balanceDue` 119 100.00, the omitted 2027-06-30 entry's `balanceBefore`), and one closed on a payment date (no entry omitted, the reason kept);
  - the cap: 200 quarterly / 50 yearly payments `PAYMENT_CAP`, 600 monthly unchanged; `MATURITY` between two quarterly entries;
  - the proposal's nearest entry on a quarterly plan;
  - **the reconciliation (open question 12, proposal):** the parser on the BBBank form (the example's text; German amounts with thousands separators; extra spaces), a text whose two amounts do not add up to the debit (`PURPOSE_SPLIT_NOT_MATCHING`, the plan's split), a text without the pattern and other bank formats (the plan's split, no flag), a parsed split equal to the plan's (no `SPLIT_DIFFERS_FROM_SCHEDULE`); the rebase after Loan F's stub (299.40 / 300.60 / 119 459.40, `difference` 0.00, `differenceAsContracted` +60.00), after Loan M's special repayment (286.75 / 313.25 / 114 386.75, the special repayment matching no entry), after a debit booked a day early and a day late (the matched entry not planned twice), after a missed payment, with interval 3, and without any booked payment (`rebasedOn` `null`, the plan byte-identical to today); `fixedRateEnd` from the rebased plan; `BOOKED_SPLIT_DIFFERS_FROM_PLAN` on the deviating entry only, never on the rebased ones; Taxation's dates from the contract plan (a rebase that ends the plan earlier moves no due date and no §58L period, every tax figure unchanged); Realm isolation of the splits the rebase reads; one snapshot; the §41.6 tests of a special repayment moved to `differenceAsContracted`;
  - **`firstInterestFrom` (open question 12's alternative (a), only if chosen):** `null` byte-identical to today (the seeded oracle test above with `null` and without the key); Loan F's 36-day stub row for row (payout on the 25th of a 30-day month: 360.00 / 240.00 / 119 760.00, the later balances, `planned`, `fixedRateEnd`); the February variant (4 extra days, 340.00); together with interval 3 (7 extra days at a 31 December, 97 days, 970.00); **`firstInterestFrom` equal to the period start giving exactly rule 4's interest** for a 30-day month (period start 1 May, due 31 May; and due on the 29th of April), for February (period start 1 February and 29/30 January for due dates on the 28th/29th), for a quarter ending in June (period start 1 April, due 30 June), monthly and with interval 3, each against rule 4 computed alone; the bond-basis count at month ends (D1 = 31, D2 = 31 with D1 < 30 and ≥ 30); `INTEREST_ONLY` with a stub; the refusals (`FIRST_INTEREST_FROM_NOT_ON_FIRST_TERMS`, `FIRST_INTEREST_BEFORE_DEBT`, `AFTER_PERIOD_START`), past the repository too, each with a counter-check; §58L's first period 2027-02-25 – 2027-03-31 and its distribution across a set change on 2027-03-01.
- **Domain (Taxation, pure):** the example's distribution (745.00 / 155.00, the owners, the June cent, 2027's lines, the sum 3 559.30 unchanged); §58L Example 2 with interval 12 equal to the recorded year; the first period of the interval clipped at `debtFrom`; the 10-day case above (2027 with the monthly plan, 2028 with the quarterly), and `LOAN_TERMS_ADDED` flagging it; the precedence cases 1–3 (no schedule: the recorded period used, no flag; deviating: used and flagged; equal: `source` `LOAN_SCHEDULE`), an existing 0069 period kept unchanged after `up`; the deviation flag: equal (none), parts differ (open), parts equal (informative), no terms (none), a not attributed entry (informative), the flag the same in every view; `INTEREST_PERIOD_UNKNOWN` unchanged; every non-interest line, section and `result` unchanged; for every split the parts sum to its amount, per Loan and year attributed + not attributed = the Loan's interest.
- **API:** the new key's `400`s (`INVALID_FORMAT` for `"3"`, `2.5` and `null`; `OUT_OF_RANGE` for 0, 2, 4 and 24; JSON `3.0` parses as the integer 3 and is accepted), the default, the response key on every terms read, `paymentFrequency` still `400`, the fingerprint (a key stored without the field replays; the same key with 3 is `IDEMPOTENCY_CONFLICT`).
- **Repository (PostgreSQL):** create and read with each value, the AuditRecord's metadata (history: `CREATED` with the interval, `VOIDED` unchanged, a period re-entered with another interval as void + create), the schedule, remaining debt and proposal reads through the real tables; **Realm isolation:** another Realm's Loan with the same dates and a different interval changes nothing here, and every read carries the Realm; one snapshot.
- **Schema past the repository**, each with a counter-check: a raw insert with 0, 2, 24 and `NULL` refused, with 1, 3, 6 and 12 accepted; a raw update of `payment_interval_months` on a `VALID` and on a `VOID` row refused by `loan_terms_frozen`, the void step itself still accepted; existing rows read 1 after `up`; `down` refused with a row ≠ 1 and passing (0025's function back, verbatim) without one.
- **End to end:** a new `loan-payment-interval.e2e.test.ts`: Loan Q through the HTTP API (terms, schedule, remaining debt at the three dates, per property), its 2027 tax-year view at both levels with the figures above, the deviation flag's three cases, Realm isolation.
- **ACC7 and ACC8 byte-identical:** no line of `phase-7-acceptance*` or `phase-8-acceptance*` changes and both stay green (their Loans have no terms or monthly terms, so interval 1); a repository test renders ACC8's tax-year view with the interval omitted and with an explicit 1 and asserts the two JSON responses equal byte for byte. `phase-3-acceptance.e2e.test.ts` stays green; where a test compares a terms response by equality, the new key is the only addition.

### Mutations (each applied alone, restored byte for byte)

| Mutation | Must turn red |
|---|---|
| the payment date `addMonths(firstPaymentDate, k)` again (interval ignored) | Loan Q's table, the e2e test |
| the date counted from the previous entry (`addMonths(previous, n)`, drift at month ends) | the 29–31 tests |
| the interest with one month for every interval | Loan Q's interest, check 7 |
| the interest with the interval twice (`× n²`) | Loan Q's table |
| the cap still 600 payments for every interval | the cap tests |
| the first entry's period one month again (`cash-timing.ts:131`) | the 745.00/155.00 distribution, §58L Example 2 with interval 12 |
| the fingerprint always including the interval | the stored-key replay |
| the flag compared with `until` only | the off-by-a-day case (informative) |
| the flag always open | the informative case |
| the flag never raised | the open case |
| the flag's level per view (comparing P's part only) | the same-level-in-every-view test |
| the migration's CHECK without one value (e.g. `IN (1, 3, 6)`) | the schema test with 12 |
| `loan_terms_frozen` without the new column | the raw update test |
| `down` without its refusal | the down test |
| the proposal taking the parsed split although it does not add up to the debit | the `PURPOSE_SPLIT_NOT_MATCHING` test |
| the parser accepting another bank's text as BBBank's | the other-format fallback test |
| the proposal without the counter-check (`scheduleSplit` missing, no `SPLIT_DIFFERS_FROM_SCHEDULE`) | the example's proposal |
| the rebase starting with the matched entry itself (planned twice) | the early-debit test |
| a special repayment matched to its nearest entry | Loan M's 286.75 |
| no rebase (the contract plan again) | Loan F's 299.40 and `difference` 0.00 |
| Taxation reading the rebased plan's dates | the early-payoff tax test |
| `BOOKED_SPLIT_DIFFERS_FROM_PLAN` repeated on every later entry | the flag-once test |
| (alternative (a) only) `firstInterestFrom` ignored in the interest (full interval again) | Loan F's stub rows |
| the stub's days counted as calendar days instead of 30/360 | Loan F's 360.00 (37 calendar days would give 370.00) |
| the plain bond count from `firstInterestFrom` to the payment date instead of `n × 30 + extraDays` | the equality tests (29 April, February, June), the February variant |
| `extraDays` counted to the period start inclusive (one day too many) | the equality tests, the 36-day case |
| two roundings (rule 4's interest and the extra days rounded apart) | a cent case in the property test |
| the stub's extra interest added to the payment instead of taken from the principal | the fixed-annuity test (payment 600.00) |
| the first §58L period not starting at `firstInterestFrom` | §58L's 2027-02-25 period |
| `loan_terms_append` without the first-period rule | the schema test of a second period with a value |
| the recorded period ignored where the Loan has no schedule (precedence case 1) | the no-terms case with a recorded quarter |
| `source` reported `CLASSIFICATION` for a recorded period equal to the plan (precedence case 3) | the redundant-period test |

### Release note (proposal; the release note as implemented is under "As implemented (VC-X-53)")

*From VC-X-53 on, a Loan's terms period states its payment interval (`paymentIntervalMonths`: 1, 3, 6 or 12; default 1). Every existing period is monthly, as before, and every figure of a monthly Loan is unchanged. For a Loan entered with another interval, the schedule pays every 3, 6 or 12 months with that interval's interest, the planned remaining debt steps accordingly, and the tax-year view distributes each interest debit over the whole quarter, half-year or year by the allocation sets valid on each day, without a recorded interest period. To correct an existing non-monthly Loan, void its last terms period and enter it again with the interval, or append a follow-up period; a year it moves is flagged as before (`LOAN_TERMS_ADDED`/`_VOIDED`), a part it moves is not yet (VC-X-54; flagged from VC-X-54 on, §58P). A recorded interest period on a classification that differs from the Loan's plan is now flagged (`INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE`), open where it changes a PropertyReference's part, so recorded quarters and years on Loans still entered as monthly show up at once. With open question 12's proposal, the payment proposal takes the interest and principal from the bank's purpose text where it states them (BBBank's form), and the schedule and the planned remaining debt are re-anchored on the actual remaining debt after the last booked payment, so a first payment with pro-rata interest (Teilzinsen) or a special repayment no longer leaves a lasting difference; the contract plan's figures stay visible as `plannedAsContracted`; a split that differs from the plan is flagged once, informative. No year is productively filed yet, so the deployment raises no change flag.*

### Open questions (decided)

**Decided by the owner on 2026-11-05 (chat), verbatim** (cited as „Entscheidung des Projektinhabers, 2026-11-05“):

> - **1: wie vorgeschlagen** ({1, 3, 6, 12}).
> - **2: wie vorgeschlagen** (Anker `firstPaymentDate`).
> - **3: wie vorgeschlagen** (voller Intervall auf jedem Eintrag, auch dem ersten).
> - **4: wie vorgeschlagen** (Intervallwechsel in Folgeperiode erlaubt).
> - **5: wie vorgeschlagen** (Schließung unverändert; erfasster Zeitraum bis `closingDate` gilt als planpassend).
> - **6: wie vorgeschlagen** (`INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE`, offen bei abweichenden Anteilen, informativ bei gleichen, keine Quittierung).
> - **7: wie vorgeschlagen** (ab Deployment geflaggt).
> - **8: wie vorgeschlagen**, Ergänzung: die Beraterfrage zu „regelmäßig wiederkehrend“ bei Intervall über 1 jetzt in `beratungsfragen.md` §3 aufnehmen; bis zur Antwort gilt der Posten als unbestätigt.
> - **9: wie vorgeschlagen** (600 Monate).
> - **10: wie vorgeschlagen** (VC-X-53 allein, VC-X-54 danach).
> - **11: wie vorgeschlagen** (Plan primär, erfasster Zeitraum als Fallback, gewinnt bei Abweichung mit Flag).
> - **12: wie vorgeschlagen** (einfache Regel plus Abgleich mit echten Buchungen, kein Terms-Feld, keine Migration), mit zwei Bedingungen:
>   1. Der Verwendungszweck-Parser ist ein benanntes Bankformat wie die CSV-Presets, kein fest verdrahteter Regex; unbekanntes Format liefert still den Planvorschlag; die Herkunft (`PURPOSE_TEXT`, `SCHEDULE`) steht in der Antwort.
>   2. Die Umbasierung ändert die Bedeutung von `planned` zu „Prognose ab letzter Buchung“; das steht in einem Satz in §41.6 und in der Invariant-Suite, `plannedAsContracted` ist der alte Wert. Kein ADR nötig.
>
> Damit ist #121 beantwortet: Fall A ist durch die erste echte Lastschrift belegt, DE gleicht ab statt zu modellieren; die Zeile im Real-Data-Run wird mit Verweis auf §58O Frage 12 geschlossen.

So every question below is decided as its proposal states, with the two additions: (8) the Steuerberater question on „regelmäßig wiederkehrend“ for intervals above 1 is in `docs/germany/beratungsfragen.md` §3, and until it is answered that case counts as unconfirmed; (12) the purpose-text parser is a named bank format like the CSV import's presets (an unknown format silently gives the plan's split, the answer carries `source`), and the rebase changes the meaning of `planned` to the forecast from the last booked payment (one sentence in §41.6 and in the invariant suite; `plannedAsContracted` is the former value; no ADR). The questions as they were put:

1. **The allowed values.** **Proposal:** {1, 3, 6, 12}: the intervals German loan contracts use (monatlich, vierteljährlich, halbjährlich, jährlich), each dividing the year, so every plan repeats on the same calendar months. **Alternatives:** (a) every divisor of 12 (1, 2, 3, 4, 6, 12), for the rare two- or four-monthly contract; (b) any integer 1–12, with plans that drift through the calendar months.
2. **The anchor.** **Proposal:** `firstPaymentDate`, each payment `k × n` months after it (as today's monthly rule; a calendar-quarter Loan is one whose `firstPaymentDate` is a quarter's end). **Alternative:** calendar-anchored intervals (quarters ending in March, June, September, December, whatever `firstPaymentDate`), which needs a rule for a `firstPaymentDate` off that grid.
3. **The first entry and stubs.** (The plan's rule; how real stubs are reconciled is open question 12.) **Proposal:** every entry charges its full interval (rule 4), the first one of a period too, as today's first monthly entry charges a full month; the first entry's interest period is its interval clipped at `debtFrom` (rule 8). A lender's stub interest then differs from the plan by the stub, as today by a part month (the ledger is the truth). **Alternatives:** (a) for intervals above 1, the first entry's interest pro rata by 30/360 days since `debtFrom` or the previous entry (a monthly plan unchanged, but two rules); (b) for every interval, which changes today's monthly figures (refused by "unchanged behaviour").
4. **A different interval in a follow-up period.** **Proposal:** allowed (an Anschlussfinanzierung may change the rhythm); each period follows its own interval from its own `firstPaymentDate`, and the first entry after the change charges its full interval while its §58L period runs from the day after the previous entry. **Alternatives:** (a) refused (`422 PAYMENT_INTERVAL_CHANGED`) until stubs are decided; (b) allowed only with `principalAtStart` (the follow-up contract restating the balance).
5. **A closing inside an interval.** **Proposal:** unchanged (§41.7: the entries after `closingDate` omitted, no stub entry; the final interest's schedule period is the nearest kept entry's, as today), and a recorded `interestPeriod` from the day after the last kept entry to `closingDate` counts as matching the plan for the flag (the closing's stub). **Alternative:** a closing stub in the derivation for every interval (the period of a split booked after the last kept entry runs to `closingDate`), which changes the final period of monthly Loans with a set change in their last month.
6. **The flag's name and level.** **Proposal:** `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE`, an item flag, open when the recorded and the schedule's period give different parts, informative when the parts are equal; cleared by right terms or a superseding classification, no acknowledgement. **Alternatives:** (a) always open (every off-by-a-day statement blocks `final` until the classification is restated); (b) always informative (the decision's „geflaggt“ without effect on `final`); (c) open with an acknowledgement of §58E Part 2 (a new kind, migration of 0065's CHECKs).
7. **Existing recorded periods on Loans still at interval 1.** **Proposal:** flagged from the deployment on, like any other (that is the decision's purpose: it shows where the terms need the interval), with the release note. **Alternative:** compared only for classifications created after the deployment, or only for Loans whose terms state an interval other than 1 (fewer flags, but a monthly-entered annual Loan stays unnoticed).
8. **The 10-day rule with longer intervals.** **Proposal:** unchanged in form (`DE_CASH_TIMING@1`, its hash, §58F): the due date is the nearest entry of the interval's plan, which is now right where today's monthly plan invents due dates; the Steuerberater is asked before enablement whether quarterly, half-yearly and yearly interest count as „regelmäßig wiederkehrend“ (§ 11 EStG; not part of the tax review of 2026-11-01), and until the answer the item counts as unconfirmed for that case. **Alternatives:** (a) the 10-day rule only for interval 1, longer intervals by the booking date (a new rule version); (b) no question, treated as monthly.
9. **The 50-year cap.** **Proposal:** 600 months of intervals (rule 3), so the cap keeps meaning 50 years. **Alternative:** 600 payments for every interval (600 years for a yearly Loan; harmless with a `maturityDate`, but `INTEREST_ONLY` without one then plans six centuries).
10. **VC-X-54 and the order.** **Proposal:** VC-X-53 first, on its own (one migration); VC-X-54 after it, then also covering a part moved by an interval entered after the year's end (the pinning test extended until then). **Alternatives:** (a) both in one item and PR (terms records as part kinds with 0065 widened, one migration for both); (b) VC-X-54 first, so the first interval entered on an old Loan is already flagged as a part change.
11. **Keep the recorded `interestPeriod` as a fallback, or deprecate it.** **Proposal:** keep it as a secondary fallback (above, "Precedence"): the plan with its interval is the primary source; the recorded period is used only for a Loan without a schedule and, where it deviates from the plan, still for the allocation but always with `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE`; equal to the plan it is redundant and the view reports `LOAN_SCHEDULE`; existing periods kept and flagged when they deviate; new ones still accepted; no migration. **Alternatives:** (a) **the plan wins** once the Loan has a schedule: a deviating recorded period is ignored for the allocation and only shown (the flag informative), the recorded period counting only for Loans without terms (amends L4's precedence; Loans still at interval 1 with a recorded quarter or year then fall back to the monthly period until their terms are corrected); (b) **deprecate:** as (a), and `POST /tax-classifications` refuses `interestPeriod` on a split whose Loan has a schedule (`422 INTEREST_PERIOD_FROM_SCHEDULE`), existing ones kept (0069 frozen) and read as in (a); (c) keep L4 unchanged (the recorded period always wins, the flag as above), which is the proposal without the reporting rule for case 3.
12. **Teilzinsen der ersten Rate (#121, Fall A).** (Its place as question 12: Entscheidung des Projektinhabers, 2026-11-05. The owner's direction of 2026-11-05: „Warum machen wir es nicht so, dass die einfach Regel gilt und dann die Daten immer mit dem echten Upload abgeglichen und bei Abweichungen auf die Echtwelt Daten korrigiert werden“; the substance stays open.) The first real debit showed case A: interest for 36 days 30/360 from the payout, the annuity fixed, the principal share reduced. **Proposal:** the simple rule plus reconciliation with the real bookings (above, "The first payment"): (a) the proposal takes the split from the bank's purpose text (`RECHN.ZINS <interest> TILG./ENTG. <principal> TILGUNG PER <date>`) where it adds up to the debit, else the plan's split (fallback and counter-check); (b) the schedule and the planned remaining debt are rebased on the actual remaining debt after the last booked payment, the contract plan kept as `plannedAsContracted`/`differenceAsContracted`, Taxation reading the contract plan's dates; (c) `BOOKED_SPLIT_DIFFERS_FROM_PLAN` once on that payment, informative; §58L's stub period through the recorded `interestPeriod` where a set changes inside it; no migration. **Alternatives:** (a) `firstInterestFrom` on the first terms period, the first interest over rule 4's full interval plus the bond-basis `extraDays` before the period start in one rounding (equal to rule 4 by construction when it is the period start; 36 days in the real case; Loan F 360.00 / 240.00 / 119 760.00, the February variant 340.00, quarterly 970.00), in the same migration; (a′) the same field with the plain bond count from `firstInterestFrom` to the payment date (Loan F 36 days, the February variant 36 days and 360.00, quarterly 96 days and 960.00; no equality with rule 4 for due dates not on the 31st); a lender on 30E/360 would count differently in months of 31 days and February, which the real data cannot tell; (b) `firstInterestOverride`, the first interest as an amount from the lender's statement (no date for §58L's period); (c) a separate backlog row and migration after VC-X-53; (d) the reconciliation of the proposal without the rebase (the plan stays the contract's, `difference` cumulative as today); (e) case B as well (the stub as a separate debit), not seen in the real data.

### As implemented (VC-X-53)

Implemented as specified and decided (questions 1–12, Entscheidung des Projektinhabers, 2026-11-05; above, "Open questions (decided)"), with **migration 0070** (the next free number; verified: 0069 was the last on main f574a96). Paths relative to `services/de-backend/src/`.

**What was built:**

1. **The field** (`domains/financing/terms.ts`): `LoanTermsData.paymentIntervalMonths` (`PAYMENT_INTERVALS` 1, 3, 6, 12), in `SchedulePeriod`; `walkSchedule` takes the k-th date as `addMonths(firstPaymentDate, k × n)`, the interest `periodInterest(balance, rate, n)` (one rounding; `monthlyInterest` is `periodInterest` with 1), the cap as 600 months of intervals; check 7 over the interval; `termsFingerprint` gains the interval only when it is not 1.
2. **The API and the store:** the create body's `paymentIntervalMonths` (JSON integer; a string, a fraction, `null` or a boolean `400 INVALID_FORMAT`, another integer `400 OUT_OF_RANGE`; default 1), every terms response, the `CREATED` AuditRecord's metadata (always), `toTerms`; an idempotency snapshot stored before VC-X-53 replays as 1.
3. **The rebase** (`domains/financing/rebase.ts`, `reconciledPlan`): the counted splits of the Loan (§41.5, read in the schedule's snapshot, `scheduleInputs`, and in §41.6's `debtInputs`) grouped per Transaction; a regular debit (with a `LOAN_INTEREST` split) matched to its nearest entry of the contract plan, a principal-only payment to none; each re-anchors the plan (a `PlanRestart` in `walkSchedule`) with the entry after it, on the actual remaining debt after its booking date. `planOf`/`loanPlan` return the plan with `plannedBefore` (the planned balance, rebased from the last restart booked before the date). The schedule (`getLoanSchedule`) reads the rebased plan with `rebasedOn` and the entries' `flags`; `debtOn` gives `planned`/`difference` from it and `plannedAsContracted`/`differenceAsContracted` from the contract plan, `rebasedOn` of the day; `fixedRateEnd` from the rebased plan in both reads. `loanSchedule` stays the contract plan: Taxation (`tax-source-facts.ts`, `loan-interest-periods.ts`, `attribution-history.ts`) reads only it.
4. **The purpose text** (`domains/financing/purpose-formats.ts`): `LOAN_PURPOSE_FORMATS`, a registry by name as `GENERIC_CSV_PRESETS` (a format never changes under its name), today `BBBANK_LOAN_DEBIT`; `readPurpose` tries each, the first that recognises the text reads it. `proposePayment` proposes the text's split where it adds up to the amount (`source = PURPOSE_TEXT`, `purposeFormat`), else the plan's (`SCHEDULE`); `scheduleSplit` always; `PURPOSE_SPLIT_NOT_MATCHING` and `SPLIT_DIFFERS_FROM_SCHEDULE` informative.
5. **Taxation** (`domains/taxation/cash-timing.ts`, `loan-interest-periods.ts`, `tax-year-loan-interest.ts`, `tax-year-review.ts`): `interestTiming` takes the first entry's interval (`firstIntervalOf`), `LoanPeriodFacts` gains `firstIntervalMonths`, `entryTerms` and `closingDate`; `interestPeriodOf` returns the schedule's period (`LOAN_SCHEDULE`) for a recorded period equal to it (precedence case 3); `deviationOf` gives the deviation (either end; the closing stub of question 5 matches); the view's read carries it per split (`deviation`), `loanInterestOf` distributes the split once more by the schedule's period for `partsDiffer`, `deriveLoanItem` raises `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE` with `details { loanId, recorded, schedule, termsId, paymentIntervalMonths, partsDiffer }`, `flagIsOpen` opens it where `partsDiffer`.
6. **Migration 0070** (`0070_loan_terms_payment_interval.ts`): `payment_interval_months smallint NOT NULL DEFAULT 1`, CHECK `loan_terms_payment_interval` `IN (1, 3, 6, 12)`, no `UPDATE` (no version, no AuditRecord); `loan_terms_frozen` replaced with the column in its list, otherwise 0025's function word for word; `down` refuses (`23000`, naming the first such terms id) while a period is not 1, then restores 0025's function verbatim (compared with `pg_get_functiondef` before 0070) and drops the column.

**Deviations and interpretations:**

- (a) **The rebase is per booked payment, not only the last** (§58O (b) names the last booked payment): every booked payment re-anchors the plan in turn, each entry following the restart before it. With one booked payment this is §58O's text exactly (Loan F's and Loan M's figures); with several it is what example (c) requires (entry 2, booked as rebased, carries no flag) and keeps "no later entry repeats it". So the entries before the last restart are the plan as it stood before each booking, the contract's up to the first booking.
- (b) **The proposal reads the contract plan** (§58O "Unchanged guarantees": the proposal changes only where a purpose text states the split); `scheduleSplit` is the contract plan's entry. The schedule, `planned`, `difference` and `fixedRateEnd` read the rebased plan.
- (c) `rebasedOn` carries `transactionId` and `flags` (the `BOOKED_SPLIT_DIFFERS_FROM_PLAN` of the payment that re-anchored, as (c) wants it shown in the remaining-debt read's `rebasedOn`) besides `{ bookingDate, entryNumber, actualBalance }`; `entryNumber` is the number of the last entry before the rebased ones (a special repayment's: the last entry on or before its booking date; 0 before the first). In the remaining-debt read it is the last re-anchoring booked on or before `asOf`.
- (d) Edge rules of the rebase: a later booking with an entry at or before an earlier restart supersedes it; a restart whose entry the plan does not reach (the plan paid off earlier) applies where the plan ended; an actual debt below 0 re-anchors at 0; a follow-up period's `principalAtStart` still restarts the balance from its first entry when the rebase lies at or before it (the contract states it).
- (e) **The named format:** `LOAN_PURPOSE_FORMATS` lives in Financing (pure; the domain may not import the import adapters); every format is tried in order (a Transaction need not come from an import preset), the first that recognises the text reads it. The answer carries `purposeFormat` besides `source`. `PURPOSE_SPLIT_NOT_MATCHING` also covers a recognised pattern with an unreadable amount or date (`stated: null`). The pattern is case-sensitive, as the bank writes it.
- (f) `plannedAsContracted` and `differenceAsContracted` are Loan-level only (§58O names the read, not the per-property items; the items' `planned` and `difference` are the rebased ones, distributed as before).
- (g) The flag on a not attributed entry carries `notAttributed: true` in its `details`, so `flagIsOpen` keeps it informative there whatever `partsDiffer`.
- (h) A boolean `paymentIntervalMonths` is `400 INVALID_FORMAT` as a string or a fraction.
- (i) **Figures of existing tests that change by the decided rule** (question 12, condition 2): `phase-3-acceptance.e2e.test.ts`'s special repayment (2027-03-31: `planned` 233 195.50, `difference` 0.00; the former figures 238 195.50 / −5 000.00 asserted as `plannedAsContracted` / `differenceAsContracted`, per property likewise) and `debt.test.ts`'s special repayment; `tax-year-loan-periods-repository.test.ts`'s January 2028 debit with a recorded month on a monthly Loan now carries `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE` (question 7). Every other change in existing tests is the new DTO keys (`paymentIntervalMonths`, `plannedAsContracted`, `differenceAsContracted`, `rebasedOn`, `flags`, `source`, `purposeFormat`, `scheduleSplit`) and `paymentIntervalMonths: 1` in test literals.
- (j) **ACC7 and ACC8 unchanged** (no line of `phase-7-acceptance*` or `phase-8-acceptance*` touched) and green. The byte check of "omitted against explicit 1" is made in `loan-payment-interval.e2e.test.ts` on a monthly Loan with a 10-day-rule debit (its 2027 view at the property and an owner level, rendered before and after voiding the terms and entering them again with an explicit 1), not on ACC8's world, whose Loan has no attributed item.
- (k) `acquisition-transfer-date.test.ts`'s down chain runs 0070's `down` first (it removes the later migrations' rows and migrates up again).
- (l) No pinned rule hash changes (`DE_CASH_TIMING@1` untouched; `frozen-rules.test.ts` unchanged). No route changes; `api-inventory.md` unchanged (`yarn api:inventory:check` green). Productive AfA recording stays disabled.

**Tests:** `domains/financing/payment-interval.test.ts` (Loan M and Loan Q row for row, the half-yearly and yearly plans, the day of month 29–31 with the drift counter-check, the full first interval, the interval changes, the closing mid-interval and on a payment date, the cap in months, `MATURITY` between entries, the nearest entry, check 7 at equality and a cent above for 3, 6, 12, the fingerprint, 400 seeded monthly plans against today's derivation kept as an oracle, the §41.4 property test per interval); `domains/financing/rebase.test.ts` (no booking byte-identical, Loan F 299.40 / 300.60 / 119 459.40 with `difference` 0.00 and `differenceAsContracted` +60.00, the flag once, Loan M 286.75 / 313.25 / 114 386.75, a day early and late, a missed payment, interval 3, `fixedRateEnd`, a plan ended earlier with the contract plan intact, a closing); `domains/financing/purpose-formats.test.ts` (German amounts, the format, unknown formats, the registry, the proposal's sources and flags); `domains/taxation/loan-interest-interval.test.ts` (rule 8, 745.00 / 155.00 and the owners, 2027 by PropertyReference with the sum 3 559.30 unchanged, Example 2 with interval 12, the 10-day case, the precedence cases 1–3, the flag open, informative, absent, on a not attributed entry, the whole-distribution level, the closing stub, the sums); `tax-year-loan-periods.test.ts` (the VC-X-54 pinning test with the interval case); `infrastructure/postgres/loan-terms-interval-repository.test.ts` (each value with its AuditRecord, void + re-create, idempotency and an older snapshot, the reads through the real tables writing nothing, Taxation on the contract plan, Realm isolation, 0070's CHECK, frozen guard, existing rows and `down` past the repository, each with a counter-check); `api/loan-terms.test.ts` (the `400`s, the default, the key, the proposal's and schedule's DTOs); `loan-payment-interval.e2e.test.ts` (Loan Q through the API at both levels, the flag's three cases, Loan F through the purpose text with the rebase, the byte check, Realm isolation).

**Mutations** (each applied alone, restored byte for byte with `sha256sum -c`; red tests over the new and affected files):

| Mutation | Red |
|---|---|
| the payment date addMonths(firstPaymentDate, k) again (interval ignored) | 11 |
| the date counted from the previous entry (drift at month ends) | 11 |
| the interest with one month for every interval | 13 |
| the interest with the interval twice (× n²) | 19 |
| the cap still 600 payments for every interval | 1 |
| the first entry period one month again (interestTiming) | 8 |
| the fingerprint always including the interval | 1 |
| the flag compared with until only | 7 |
| the flag always open | 3 |
| the flag never raised | 4 |
| the flag level per view (comparing the view own part only) | 1 |
| the migration CHECK without 12 (IN (1, 3, 6)) | 4 |
| loan_terms_frozen without the new column | 2 |
| down without its refusal | 1 |
| the proposal taking the parsed split although it does not add up | 1 |
| the parser accepting another case (case-insensitive pattern) | 1 |
| an unknown format not silent (flagged) | 2 |
| the proposal without the counter-check (no SPLIT_DIFFERS_FROM_SCHEDULE) | 2 |
| the rebase starting with the matched entry itself (planned twice) | 11 |
| a special repayment matched to its nearest entry | 1 |
| no rebase (the contract plan again) | 12 |
| Taxation reading the rebased plan dates | 1 |
| BOOKED_SPLIT_DIFFERS_FROM_PLAN repeated (compared with the contract plan) | 2 |
| the recorded period ignored where the Loan has no schedule (case 1) | 1 |
| source CLASSIFICATION for a recorded period equal to the plan (case 3) | 2 |
| the closing stub not matching the plan (question 5) | 1 |
| the API default 3 instead of 1 | 4 |
| the AuditRecord without the interval | 1 |
| planned not rebased (plannedBefore of the contract plan) | 6 |

**Release note (as implemented):**

*From VC-X-53 on, each Loan terms period states its payment interval (`paymentIntervalMonths`: 1, 3, 6 or 12; default 1). Every existing period is monthly, and every figure of a monthly Loan is unchanged. A Loan entered with another interval pays every 3, 6 or 12 months in its plan with that interval's interest, and the tax-year view distributes each interest debit over the whole quarter, half-year or year by the allocation sets of each day, without a recorded interest period. **There are now two plans.** Financing shows the plan **rebased** on the actual remaining debt after the last booked payment: the schedule, the remaining debt's `planned` (now the forecast from the last booking) and `difference`, and `fixedRateEnd`; the contract plan's figures stay visible beside it as `plannedAsContracted` and `differenceAsContracted`, and a booked split that differs from the plan is flagged once, informative (`BOOKED_SPLIT_DIFFERS_FROM_PLAN`). **Taxation reads the due dates (10-day rule) and the §58L interest periods from the contract plan**, never from the rebased one, so no tax figure depends on the rebase; the tax figures stay the booked splits. The payment proposal takes the interest and principal from the bank's purpose text where a named format states them (today BBBank's, `BBBANK_LOAN_DEBIT`) and they add up to the debit, and says so (`source`); otherwise it proposes the plan's split, as before. A recorded interest period that differs from the Loan's plan is flagged (`INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE`), open where it changes a PropertyReference's part, so recorded quarters and years on Loans still entered as monthly show up at once: void the last terms period and enter it again with the interval (a part that moves by it is flagged from VC-X-54 on, §58P). Whether quarterly, half-yearly and yearly interest counts as „regelmäßig wiederkehrend“ for the 10-day rule is open with the Steuerberater (`beratungsfragen.md` §3) and unconfirmed until answered. No year is productively filed yet, so the deployment raises no change flag; productive AfA recording stays disabled.*

---

# 58P. Loan Terms Changes and Closings as Part Changes (VC-X-54, implemented: migration 0071)

**Status:** **implemented** (VC-X-54, migration 0071; below, "As implemented (VC-X-54)"); **open questions 1–11 decided by the owner on 2026-11-05, all as proposed** ("Open questions (decided)" at the end of this section; Entscheidung des Projektinhabers, 2026-11-05). Backlog VC-X-54, created by the owner's decision on §58L open question 10 (Entscheidung des Projektinhabers, 2026-11-04) and placed after VC-X-53 by the owner's decision on §58O open question 10 (Entscheidung des Projektinhabers, 2026-11-05). **Migration:** one, the next free number at implementation (**0071** at the time of writing: main 425de07 ends at 0070). Productive AfA recording stays disabled; nothing here touches it, and no unconfirmed tax assumption reads as released by it (the item adds a change flag; it changes no figure).

**What it amends:** §58G (the kinds of `PROPERTY_PART_CHANGED`, its "Not a part change" list, "In the database"), §58L "Interaction with VC-X-28/48/49/50/51" (the bullet "Terms and a closing move the period, not only the year"), §58O "Interaction with VC-X-54 and the change flags" (the bullet "A part that moves … is not flagged until VC-X-54"), §58E Part 2's body `kind` (three more values), the invariant suite's "no silent move of a part"; migration 0065's (as widened by 0067) `tax_year_acknowledgement` CHECKs and its shape guard.

**Unchanged guarantees:** **every figure of the tax-year view is unchanged** (the parts are those of the terms, the closing and the sets as now recorded, §58D decision 1 as amended by §58L; the flag only says that they differ from what they were before a record made after the year's end). The tax year of every split (§58A, `DE_CASH_TIMING@1` and its pinned hash); `ATTRIBUTION_INPUT_CHANGED`, its kinds `LOAN_TERMS_ADDED`/`_VOIDED`/`LOAN_CLOSED` and their year items (§58E Part 1, §58H Part 1); §58G's set kinds, §58H Part 2's deposit kinds, §58I Part 2's correction kinds and their rules; the part item's shape, the fingerprint, the levels, the routes, the order of checks and `CHANGE_AMBIGUOUS` (§58G); §58L's rules 1–10, §58O's rules, its precedence of the plan and the recorded `interestPeriod` and its deviation flag; Financing (§41), its rebased plan (§58O question 12) and `paymentsInYear`; §59E and §60. The view writes nothing (P7-D8). No route changes.

**Why a section of its own, after §58O:** VC-X-54 is a backlog item of its own; §58L created it and left it out of VC-X-40, and §58O open question 10 (decided) orders it after VC-X-53. Its number is the next free letter (verified: §58O is the last §58 letter on main 425de07).

### The decided fact (verbatim)

Cited as „Entscheidung des Projektinhabers, 2026-11-04“ (the owner's answer on §58L open questions 2, 3 and 5–12; recorded in full in §58L "Decided by the owner on 2026-11-04 (chat)"):

> - **L2, L3, L5 bis L12: wie vorgeschlagen.** Kein Deployment-Flag, ganzer Split nicht zugeordnet bei Lücken, Kalendertage, Eigentümer am Buchungstag, eine Verteilung je Split, `INTEREST_PERIOD_UNKNOWN` wie vorgeschlagen, §59E-Fall bleibt mit `SEVERAL_ALLOCATION_SETS` außerhalb der Basis, Konditionen und Schließungen als neue Zeile, eigener E2E-Test, Financing bleibt operativ.

§58L open question 10's proposal, which that answer took: „not in VC-X-40; a new backlog row (**VC-X-54**, created) for `PROPERTY_PART_CHANGED` kinds of `LoanTerms` and `Loan` `CLOSED` records (migration), as VC-X-49 left VC-X-50; until then a test pins that such a record after the year's end can move a part without a flag.“ And on the order, cited as „Entscheidung des Projektinhabers, 2026-11-05“ (§58O "Open questions (decided)"):

> - **10: wie vorgeschlagen** (VC-X-53 allein, VC-X-54 danach).

§58O open question 10's proposal: „VC-X-54 after it, then also covering a part moved by an interval entered after the year's end (the pinning test extended until then).“

So three things are decided: **terms records and closings become kinds of `PROPERTY_PART_CHANGED`** (not of a new code; §58G open question 1, decided 2026-11-03: „`PROPERTY_PART_CHANGED` als ein Code für alles, was den Anteil statt des Jahres verschiebt; die Quelle steht im `kind`“), **with a migration**, and **an interval entered after a year's end is covered**. Everything else below (the kinds' names and granularity, the rule's edges, the items, the migration's form, the test that replaces the pin) is this section's proposal and open to the owner (open questions 1–11).

### As the code stands (main 425de07; paths relative to `services/de-backend/src/`)

- **The part kinds:** `PART_CHANGE_KINDS` (`domains/taxation/attribution-parts.ts:27-34`) lists the set kinds (§58G), the deposit kinds (§58H Part 2) and the correction kinds (§58I Part 2); `PartChangeEntityType` (`:36`) is `LoanAllocationSet | RentPaymentReconciliation | Transaction`. The API's `kind` is `z.enum([...CHANGE_KINDS, ...PART_CHANGE_KINDS, OWNERSHIP_START_FLAG])` (`api/tax-statements.ts:43`), so a code may not stand in both lists.
- **Terms records and the closing are year kinds only:** `CHANGE_KINDS` (`domains/taxation/attribution-rule.ts:8-18`) holds `LOAN_TERMS_ADDED`, `LOAN_TERMS_VOIDED` and `LOAN_CLOSED`. `termsChanges` (`domains/taxation/attribution-history.ts:196-245`) replays each Loan's terms records, derives the payment dates per side (`datesOf`, `:253-256`) and flags only items whose **year** moves (`movedItems` with `attributeTaxYear`, `:226-230`); `closingChanges` (`:276-314`) does the same with the schedule without and with the closing (`:295-296`). Their candidates are the window splits of Loans a `VALID` set of which names P (`infrastructure/postgres/attribution-reads.ts:170-233`, the windows `:191`), filtered by `concerns` (`attribution-history.ts:211`).
- **The part changes read sets only:** for Loans, `partChanges` (`attribution-parts.ts:146-…`) walks only `LoanAllocationSet` records (`:162-168`) and computes P's part per side with `partOn` (`:172`; `domains/taxation/attribution-part-rule.ts:25-39`, the view's own `distributeOverPeriod`). Each candidate carries **one** interest period, computed **now** (`PartCandidate.period`, `attribution-parts.ts:56-63`; filled from the view's read in `infrastructure/postgres/part-reads.ts:47`), and `partChangeInputOf` reads the AuditRecords of `LoanAllocationSet` only (`part-reads.ts:33-39`). So a record that changes the period cannot be judged: there is no "before" period.
- **The period depends on the terms and the closing:** `interestPeriodOf` (`domains/taxation/loan-interest-periods.ts:51-61`) takes the recorded `interestPeriod` (VC-X-40) or the schedule's period of the nearest entry (`schedulePeriodOf`, `:64-71`, with the first entry's interval of VC-X-53), and the facts come from the **contract** plan of the `VALID` terms, cut at a closing (`infrastructure/postgres/loan-interest-periods.ts:21-39`; §58O question 12 (b): Taxation never reads the rebased plan). A terms record (a new `firstPaymentDate`, interval, rate that ends the plan earlier, a void) or a closing (entries after `closingDate` omitted) therefore changes a split's period, and with a set boundary inside the old or new period, P's part.
- **The pin:** `domains/taxation/tax-year-loan-periods.test.ts:428-451` ("pinned until VC-X-54 …"): new terms due on the 15th move P1's part 230.00 → 155.00, the quarterly interval 230.00 → 282.44, each without `PROPERTY_PART_CHANGED`.
- **The database:** `tax_year_acknowledgement`'s `change_kind` CHECK (0065 `:21-24`, `:41`; widened by 0067 with `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER`, `0067_acquisition_transfer_date_record.ts:30-32`, `:139-146`), `change_entity_type` (`LoanTerms` and `Loan` already listed), `tax_year_acknowledgement_kind_entity` (0065 `:28-33` plus 0067's `Acquisition` clause): it binds `Loan` to `LOAN_CLOSED` alone and has **no clause for `LoanTerms`**, which is bound by elimination only (every other entity type's clause refuses `LOAN_TERMS_*`, and every other kind has a clause naming its own entity). The shape guard `tax_year_acknowledgement_item_shape()` admits part items only under the set, deposit and correction kinds (0065 `:59`), with 0067's patch for its own kind (`0067_…:96-111`, by `pg_get_functiondef`).
- **Found while specifying (open question 10):** under §58O question 5, a recorded `interestPeriod` from the day after a `CLOSED` Loan's last kept entry to its `closingDate` "matches the plan" (`deviationOf`, `loan-interest-periods.ts:94`), and `interestPeriodOf` then returns **the schedule's** period (`:59`), not the recorded stub: the stub is not flagged, but it is not used either. Only `deviationOf` is tested for that case (`domains/taxation/loan-interest-interval.test.ts:184-189`). Example 2 below meets it.

### The rule

**A Loan's terms record or closing recorded after a year's end that moves P's part of an interest item of that year is a part change, by §58G's one rule, with the terms or the closing as the input.**

1. **The records:** each `LoanTerms` AuditRecord `CREATED` or `VOIDED` and each `Loan` AuditRecord `CLOSED` of a candidate Loan, each judged alone (§58E Part 1), with `occurred_at` **after 31 December of `year`** (Europe/Berlin, `recordedAfter`; open question 6).
2. **The candidates:** §58G's: the counting `LOAN_INTEREST` splits with a `loanId` of a Loan **any** of whose sets (`VALID` or `VOID`) names P, in the whole year (not only the windows: a period moves anywhere in the year).
3. **The two sides:**
   - for a **terms** record: the Loan's `VALID` terms just before and just after the record (§58E's replay of the terms records, as `termsChanges`), **the closing as now** (as `termsChanges`);
   - for the **closing**: the terms as now, the Loan without and with the closing (as `closingChanges`);
   - everything else as read now: the sets (§41.3, with `validUntil`), `debtFrom`, the split's current classification with its recorded `interestPeriod` and `taxYear` override.
4. **P's part per side:** the split's interest period by `interestPeriodOf` over **that side's contract plan** (§58L rule 1 with §58O's interval and precedence: the recorded period where it deviates from that side's plan, the plan's where it equals it, §58L rule 8 by the booking date where that side has no schedule), then `partOn` (§58G's table: `ATTRIBUTED` with the part, `NOT_ATTRIBUTED`, `NONE`).
5. **Only items whose tax year is `year` on both sides** (§58A per side, `attributeTaxYear` with that side's due date, as `termsChanges` derives it): an item whose year moves is the year kind's (`LOAN_TERMS_ADDED`/`_VOIDED`, `LOAN_CLOSED`), not a part item (§58G rule 1: "the same on both sides"; open question 4).
6. **Moved:** §58G's `partMoved` (decided 2026-11-03, open question 3): the states differ, not between `NOT_ATTRIBUTED` and `NONE`, or both `ATTRIBUTED` with other amounts (a one-cent move counts).
7. **The kind** (open question 1): `LOAN_TERMS_PART_ADDED` (`LoanTerms` `CREATED`), `LOAN_TERMS_PART_VOIDED` (`LoanTerms` `VOIDED`, open question 2), `LOAN_CLOSED_PART` (`Loan` `CLOSED`). One change per record, PropertyReference and year, with every item it moved; `changeFingerprint` as §58G (the parts in it).
8. **A history that does not fit** (records not ending in the current status, a second `CLOSED`): `ATTRIBUTION_HISTORY_INCONSISTENT` with `LoanTerms` or `Loan`, the records unused and the status held, exactly as the year kinds report it (one entry per entity, not one per flag).

**What fires, in short:** a terms record or closing after the year's end that changes an interest split's period so that the split's weights change: a new or voided terms period with another `firstPaymentDate`, **another `paymentIntervalMonths`** (VC-X-53; §58O "Interaction with VC-X-54"), another rate or payment that ends the plan earlier or later, the first terms of a Loan without terms (rule 8 on the before side) or the void of its only terms (rule 8 on the after side), a closing that omits the entry nearest to a final debit; in each case only where a set boundary lies in the old or the new period, or a day of one of them has no set.

**What does not fire:**

- **A record that leaves every part equal:** a change of the period inside one set (§58L rule 7: the same `distribute` over the same set), a rate change that moves no payment date, the interval entered where every period lies in one set, a void and re-entry with identical dates.
- **A record on or before 31 December of the item's year** (the 31-December rule).
- **A split whose year moves:** the year kind flags it (rule 5).
- **A recorded `interestPeriod` that deviates on both sides:** it wins on both (§58O precedence case 2), so the parts are equal; `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE` may appear or disappear with the record, which is no change kind (§58O "The deviation flag").
- **§58O's rebase and every booked split:** Taxation reads the contract plan only (§58O question 12 (b), decided), so a confirmed split that re-anchors Financing's plan moves no period; a ledger correction is §58I Part 2's. **A recorded `interestPeriod`** is a person's statement on the split (§58G "Not a part change").
- **A closing of a Loan without terms** (no schedule on either side, §58L rule 8 on both) and the Loan voided (§41.1: only without splits).
- **The deployment itself** (no AuditRecord; §58L open question 2's reasoning): existing records after a year's end are judged from the deployment on (open question 6), which is a release note, not a deployment flag.

### Items and details

- **The flag's entry** is §58G's, `kind` one of the three, `entityType` `LoanTerms` or `Loan`, and the kind's own keys: **`{ loanId, termsId, validFrom }`** for the terms kinds (as `LOAN_TERMS_ADDED`'s, `attribution-history.ts:239`), **`{ loanId, closingDate, closingReason }`** for `LOAN_CLOSED_PART` (as `LOAN_CLOSED`'s, `:309`).
- **`items`:** §58G's part shape, `sourceType` `TRANSACTION_SPLIT`, `{ sourceId, taxYear, stateBefore, partBefore, stateAfter, partAfter }`, sorted by `sourceType`, then `sourceId`. **No interest period in the items** (open question 8): the current period is on the item's `loanAllocation.interestPeriod` (§58L), and the stored part item, the fingerprint and the `ACKNOWLEDGED` AuditRecord keep §58G's shape.
- **The year flag and the item flag** `PROPERTY_PART_CHANGED` as §58G, the level by state (open while an entry has no acknowledgement).

### Acknowledgement (§58E Part 2, §58G, reused)

`POST …/tax-years/{year}/acknowledgements` with `kind` one of the three new values. No route, no step of the order of checks changes. **One record can now be a year change and a part change of the same year:** a terms record that moves a window split's year (§58O "Effects", the 10-day case) and another split's part, or a closing doing both, answers `409 CHANGE_AMBIGUOUS` without `kind` (`details.kinds` e.g. `["LOAN_TERMS_ADDED", "LOAN_TERMS_PART_ADDED"]`); with `kind` each is acknowledged alone. This is the first case of `CHANGE_AMBIGUOUS` for Loans (§58G "As implemented (VC-X-48)" 6). The command derives the new kinds in its own snapshot (`partChangeInputOf`, read with the terms and the closing). An acknowledgement clears only its own change (§58E, decided 2026-11-02).

### Migration (the next free number at implementation; 0071 at the time of writing)

`0071_tax_year_loan_schedule_part_kinds` (open question 9):

- **`tax_year_acknowledgement_change_kind_check`:** 0067's list plus `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED`, `LOAN_CLOSED_PART` (dropped and re-added under its name, as 0063–0067).
- **`tax_year_acknowledgement_change_entity_type_check`:** unchanged (`LoanTerms`, `Loan` are listed).
- **`tax_year_acknowledgement_kind_entity`:** 0067's text with the `Loan` clause widened to `(change_entity_type = 'Loan') = (change_kind IN ('LOAN_CLOSED', 'LOAN_CLOSED_PART'))`. **No `LoanTerms` clause** is added: the elimination already binds the terms kinds to `LoanTerms` and `LoanTerms` to the terms kinds, so an explicit clause would be redundant and no mutation of it could turn a test red; a schema test pins the elimination instead (below).
- **The shape guard** `tax_year_acknowledgement_item_shape()`: the part kinds' `IN` list of 0065 (`:59`) gains the three kinds, patched in the current definition by `pg_get_functiondef` as 0067 does (the passage must occur exactly once, else the migration fails); the `DEPOSIT_CLOSING` test then refuses a deposit item under them, and a year item under them is refused by the first test. `tax_year_acknowledgement_part_item` is unchanged (`source_type` `TRANSACTION_SPLIT`).
- **`down`:** refuses (`check_violation`, before changing anything) while an acknowledgement of a new kind exists (`ACTIVE` or `WITHDRAWN`: a person's statement is never dropped silently, as 0060–0067); otherwise reverses the patch and restores 0067's CHECKs verbatim. The down tests that run later `down`s first (0060, 0063, 0064, 0065, 0067 and `acquisition-transfer-date.test.ts`'s chain) run 0071's first.
- **No column** on `loan_terms`, `loan`, `loan_allocation_set` or any ledger or Taxation table. No backfill, no AuditRecord.

### Example (synthetic)

PropertyReferences P1 and P2 (`propertyReferenceId` P1 < P2); P1 owned by A and B `"1/2"` each (A < B), P2 by C `"1/1"`, all from 2026-01-01. Confirmed `OUTFLOW` debits with `LOAN_INTEREST` (and `LOAN_PRINCIPAL`) splits naming the Loan. Records with their `occurred_at` (UTC).

**1. The interval entered after the year's end (VC-X-53).** §58O's Loan Q: `principalOriginal` 120 000.00, `debtFrom` 2027-01-01, `ANNUITY` at `"3.000"`, `scheduledPayment` 1 800.00, `firstPaymentDate` 2027-03-31; sets `MANUAL` S1 from 2027-01-01 (P1 `"1/1"`), S2 from **2027-03-01** (P1 `"1/2"`, P2 `"1/2"`). The lender debits quarterly; the interest splits: d1 2027-03-31 **900.00**, d2 2027-06-30 **893.25**, d3 2027-09-30 **886.45**, d4 2027-12-31 **879.60** (sum 3 559.30). Records: r0 terms Tm **monthly** (interval 1) `CREATED` 2027-01-04; r1 Tm `VOIDED` **2028-02-10T09:00Z**; r2 terms Tq, the same with **interval 3**, `CREATED` **2028-02-10T09:05Z**.

| Record | d1 before → after (P1 / P2) | d2–d4 | Year of d1–d4 | Part change |
|---|---|---|---|---|
| r0 (2027-01-04) | – | – | – | none (not after 2027's end) |
| r1 (void Tm) | period 2027-03-01 – 03-31 (Tm's first entry), S2: 450.00 / 450.00 → no schedule, §58L rule 8 by 2027-03-31's set S2: 450.00 / 450.00 | each period wholly S2 on both sides (446.63 / 446.62, 443.23 / 443.22, 439.80 / 439.80) | 2027 on both sides (d4: due 2027-12-31 before, no due date after, §58F; booked 2027) | **none**: no part moved |
| r2 (create Tq) | rule 8, S2: 450.00 / 450.00 → period **2027-01-01 – 03-31**, S1 59 days, S2 31 days, `w_P1` = 149/180: **745.00 / 155.00** | wholly S2 on both sides, unchanged | 2027 on both sides | **`LOAN_TERMS_PART_ADDED`** |

- **P1's 2027:** `PROPERTY_PART_CHANGED`, open, one entry `{ kind: "LOAN_TERMS_PART_ADDED", entityType: "LoanTerms", entityId: Tq, auditRecordId: r2, loanId: Q, termsId: Tq, validFrom: "2027-01-01", items: [{ sourceId: d1, taxYear: 2027, stateBefore: "ATTRIBUTED", partBefore: 450.00, stateAfter: "ATTRIBUTED", partAfter: 745.00 }] }`; d1 carries the item flag. **P2's 2027:** the same entry with d1 `ATTRIBUTED` 450.00 → `ATTRIBUTED` **155.00**.
- **The figures** (unchanged by this item; they are the view's as now): P1's `LOAN_INTEREST` 2027 is **2 074.66** (745.00 + 446.63 + 443.23 + 439.80; d1's 745.00 to A 372.50 and B 372.50, the owners per item as §58D step 4), P2's **1 484.64** (C); before r2 they were 1 779.66 and 1 779.64. **The sum 3 559.30** is the same on both sides: the record moved 295.00 from P2 to P1 and nothing into or out of the year.
- **No year change:** neither r1 nor r2 is an `ATTRIBUTION_INPUT_CHANGED` entry (no year moves), so no `CHANGE_AMBIGUOUS`.
- **Acknowledged in P1's 2027** (`kind` `LOAN_TERMS_PART_ADDED`, the entry's fingerprint): P1's flag informative; P2's 2027 still open (one acknowledgement per PropertyReference, year and change).
- **Each record alone:** the void and the re-entry are two records; only r2 moves a part, since rule 8 on r1's after side gives the same parts as Tm's monthly periods (all in S2).
- **Counter-check, S2 from 2027-04-01 instead:** d1's period lies wholly in S1 on every side (Tm's 2027-03-01 – 03-31, rule 8 by 2027-03-31, Tq's 2027-01-01 – 03-31): P1 900.00 throughout; d2's 2027-04-01 – 06-30 and 2027-06-01 – 06-30 both lie wholly in S2. Neither r1 nor r2 moves a part: **no flag**, although Tq changed every period.
- **2028:** no item of 2028 exists here; r1 and r2 are not after 2028's end anyway.

**2. A closing recorded after the year's end.** Loan C: `principalOriginal` 120 000.00, `debtFrom` 2027-01-01, one `INTEREST_ONLY` period from 2027-01-01 at `"3.000"`, `firstPaymentDate` 2027-01-31, monthly (interest 300.00 per entry). Sets `MANUAL` T1 from 2027-01-01 (P1 `"1/1"`), T2 from **2027-05-01** (P2 `"1/1"`). Interest splits: 2027-01-31, 02-28, 03-31, 04-30 each **300.00**; the final debit on **2027-05-20**: interest **190.00** (the lender's stub, synthetic) and principal 120 000.00. The Loan is closed with `closingDate` 2027-05-20, the `CLOSED` record r3 on **2028-01-20T08:00Z**.

- **Before r3** (no closing): the entries continue (2027-05-31, 06-30, …); the entry nearest to 2027-05-20 is 2027-05-31 (11 days, against 20 to 2027-04-30), the period **2027-05-01 – 05-31**, wholly T2: **P2 190.00**, P1 `NONE`.
- **After r3** (entries after 2027-05-20 omitted, §41.7): the nearest kept entry is 2027-04-30, the period **2027-04-01 – 04-30**, wholly T1: **P1 190.00**, P2 `NONE`.
- **The year:** 2027 on both sides (booked 2027-05-20, no window): no `LOAN_CLOSED` year change.
- **The change `LOAN_CLOSED_PART`** (keys `{ loanId: C, closingDate: "2027-05-20", closingReason }`): P1's 2027 item `NONE` → `ATTRIBUTED` 190.00, P2's `ATTRIBUTED` 190.00 → `NONE`; both 2027 views flagged, open.
- **The figures as now:** P1 **1 390.00** (4 × 300.00 + 190.00; A 695.00, B 695.00), P2 **0.00** (no `LOAN_INTEREST` line); before r3 P1 1 200.00, P2 190.00; sum **1 390.00** on both sides.
- **What the flag shows:** the closing's cut puts the May stub into April's set, which a person sees only through the flag. Recording the stub on the classification (`interestPeriod` 2027-05-01 – 05-20, the closing stub of §58O question 5) is meant to fix it, but today `interestPeriodOf` replaces such a stub by the schedule's period (above, "Found while specifying"), so the stub would still go to P1 (open question 10). Under open question 10's proposal the stub is used: wholly T2, P2 190.00, and that classification is no part change (a recorded period, §58G).

**3. One record, two changes.** §58O's 10-day case (a quarterly Loan due on the 5th of February, May, August and November; a debit booked 2028-01-03, by the monthly plan due 2028-01-05 and in 2027) with a second, ordinary debit of the same Loan in 2027 whose period gains a set boundary under the quarterly plan: the interval entered by a terms record in 2028 is in P's 2027 view a year change `LOAN_TERMS_ADDED` (the January debit leaves 2027) **and** a part change `LOAN_TERMS_PART_ADDED` (the other debit); acknowledging without `kind` answers `409 CHANGE_AMBIGUOUS` with both kinds. The January debit is no part item (its year moves, rule 5).

### Interaction with the other flags

- **`ATTRIBUTION_INPUT_CHANGED`** (§58E, §58H Part 1): unchanged; it keeps judging the window candidates' years. A record can raise both flags (Example 3).
- **§58G's set kinds:** unchanged; they keep reading the terms and the closing as now (`partOn` with each candidate's current period). **§58H Part 2, §58I Part 2:** unchanged; a correction that changes an interest split's booking date keeps its own kind.
- **§58L/§58O item flags:** `INTEREST_PERIOD_UNKNOWN` (rule 8) and `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE` appear and disappear with such records; neither is a change kind, neither is acknowledged.
- **§59E and §60** (open question 7): a part change of an attributed `CAPITALIZED` interest item makes its component's basis differ from P's part (`LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` with `BASIS_MISMATCH`, or `SEVERAL_ALLOCATION_SETS` where the new period spans two sets), as §58G "The effect on `final`" says for a set; a recorded schedule version compares its stored input fingerprint (§60, P's part in a Loan component), so it shows `DEPRECIATION_CHANGED_SINCE_RECORDED` independently. Acknowledging the part change clears neither. Recording stays disabled, so no productive version exists.

### The effect on `final`, ACC7 and ACC8

- **The rule for `final` stays §58C's.** A year with such a part change after its end is not final until each change is acknowledged; this can turn a `final: true` of today into `false` after the deployment, the intended correction (release note; no year is productively filed yet).
- **ACC7 and ACC8 expect no change** (open question 11): ACC7's Loans have no terms, so no terms record exists and no side has a schedule. ACC8's one interest split (booked 2026-09-20, the set from 2026-10-01) is not attributed on every side: its schedule period 2026-09-01 – 09-30 has no set, and without terms rule 8 finds none on the booking date, so whatever the order of its records, `NOT_ATTRIBUTED` ↔ `NOT_ATTRIBUTED` is never a part change. A flag appearing there is a finding to report and explain, not to suppress.

### The code that changes (pointers)

- **`domains/taxation/`:** a new pure file (e.g. `attribution-loan-schedule-parts.ts`; `attribution-parts.ts` has 341 lines, `attribution-history.ts` 314) with `termsPartChanges` and `closingPartChanges`, reusing `replay`/`walk`, the per-side payment dates (`datesOf`/`paymentDates`, `attribution-history.ts:253-267`, exported), `interestPeriodOf`, `partOn`, `partMoved`, `attributeTaxYear` and `partChangeFingerprint`; `PART_CHANGE_KINDS` gains the three kinds, `PartChangeEntityType` `LoanTerms` and `Loan`, `PartChange.keys` the two key shapes; `partChanges` calls the two functions; `PartChangeInput.loans` gains each Loan's terms histories, its `CLOSED` record, `debtFrom` and, per candidate, the recorded `interestPeriod`, `taxYearOverride` and category (for `attributeTaxYear`).
- **`infrastructure/postgres/part-reads.ts`:** for the Loans of `allocatedLoanInterest` (any set names P) the terms (`VALID` and `VOID`, in the Realm), their `CREATED`/`VOIDED` records and the Loan's `CLOSED` record by `audit_record_entity_idx` after the entities were selected in the Realm (as `loanTermsHistories`, `attribution-reads.ts:170-233`, which reads the same for the window candidates), in the view's and the command's snapshot.
- **`api/tax-statements.ts`:** nothing beyond the enum (it spreads `PART_CHANGE_KINDS`); **`tax-statement-repository.ts`:** the entity type of the new kinds. No route changes; `docs/development/api-inventory.md` unchanged.
- **The migration;** open question 10's fix in `domains/taxation/loan-interest-periods.ts` (`interestPeriodOf`) if decided so.

### The text that changes with the implementation

- §58G "The kinds" (three rows), "Not a part change" (the VC-X-54 clause removed), "In the database" (pointer to 0071); §58L "Interaction" (the bullet points here); §58O "Interaction with VC-X-54" and its release note's "(a part that moves by it is not yet flagged, VC-X-54)"; §58E Part 2's `kind` values;
- the invariant suite's "no silent move of a part" (`docs/development/invariant-suite.md`): "every set appended or voided" becomes "every set appended or voided, terms period added or voided, or Loan closed".

### Tests the implementation needs

- **Domain (pure), a new test file** (e.g. `attribution-loan-schedule-parts.test.ts`):
  - Examples 1–3 literally, both views, every figure (450.00 → 745.00 / 155.00, the 2027 lines 2 074.66 / 1 484.64, d1's owners A 372.50 and B 372.50, the sum 3 559.30 on both sides; Example 2's 190.00 both ways, 1 390.00 / 0.00, the sum unchanged; Example 3's two changes and `CHANGE_AMBIGUOUS`);
  - **edge cases:** each record alone (r1 none, r2 one); the variant with S2 from 2027-04-01 (none, every part equal); the first terms of a Loan without terms (rule 8 before) and the void of its only terms (rule 8 after); a new `firstPaymentDate` (the pinned case due on the 15th: P1 230.00 → 155.00, now flagged); a rate change ending an annuity earlier, moving the nearest entry of a late debit; a change of the period inside one set (none); a period on one side reaching a day without a set (`ATTRIBUTED` ↔ `NOT_ATTRIBUTED` flagged, `NOT_ATTRIBUTED` ↔ `NONE` not); a one-cent move (flagged); a recorded `interestPeriod` deviating on both sides (none) and equal to the after side's plan (the parts by the plan on both sides: none unless the plan moved); a `taxYear` override (the overridden year on both sides); an item whose year moves (no part item, the year kind's entry only); a record on 31 December (none) and on 1 January (flagged), Europe/Berlin at the day boundary; a closing on a Loan without terms (none); an inconsistent terms or closing history (`ATTRIBUTION_HISTORY_INCONSISTENT`, one entry, records unused);
  - **the rebase:** a confirmed split that re-anchors Financing's plan (§58O Loan F) changes no period and raises no part change;
  - **unchanged money sums:** a seeded property test over Loans, terms histories, closings and sets: for every split its parts on each side sum to its amount, per Loan and year attributed + not attributed is the Loan's interest on each side, and the view's figures with the new kinds are byte-identical to those without them (only `flags` and `review` differ);
  - the fingerprint (stable over order, different for another part, kind or record), the levels (open, informative once acknowledged, open again after a withdraw), `final` true exactly when nothing else is open.
- **The pin replaced** (open question 5): `tax-year-loan-periods.test.ts:428-451` becomes its inverse on the same fixtures with a terms history (due on the 15th and quarterly, each recorded after 2027's end: `PROPERTY_PART_CHANGED` with `LOAN_TERMS_PART_ADDED`, P1 230.00 → 155.00 and 230.00 → 282.44), plus a counter-check without any record after the year's end (no flag).
- **Repository (PostgreSQL):** Examples 1 and 2 through the real read (terms, records, closing, sets, splits), the view's flag equal to the command's; the order of checks with the new kinds (`kind` narrowing, `CHANGE_AMBIGUOUS` from real data, `CHANGE_NOT_FLAGGED` for a terms record of a year it does not touch); idempotency, withdrawal, one snapshot (a terms record written between two statements of the view is not seen); **history:** the terms' `CREATED`/`VOIDED` and the Loan's `CLOSED` AuditRecords read unchanged, `ACKNOWLEDGED`/`WITHDRAWN` with the part items, and reading the view writes no row and no AuditRecord ("no cash mutated" extended); **Realm isolation:** another Realm's Loan with the same dates, terms records and closing changes nothing here, its records are never read (the entities selected in the Realm first), its acknowledgements never seen, its ids `CHANGE_NOT_FLAGGED`.
- **Schema past the repository, each with a counter-check:** an acknowledgement of each new kind with its entity accepted (`LoanTerms` for the terms kinds, `Loan` for `LOAN_CLOSED_PART`), and refused with each other entity type (the elimination pinned: `LOAN_TERMS_PART_ADDED` with `Loan`, `Transaction`, `LoanAllocationSet`; `LOAN_CLOSED_PART` with `LoanTerms`); `LOAN_CLOSED` with `Loan` still accepted; an unknown kind refused; a part item (`TRANSACTION_SPLIT`) under each new kind accepted, a `DEPOSIT_CLOSING` part item and a year item under them refused; `up` on the patched function (0067's passage found once); `down` refused with an `ACTIVE` and with a `WITHDRAWN` acknowledgement of a new kind, passing without (0067's CHECKs and function back, compared with `pg_get_functiondef` before 0071).
- **API:** `kind` accepts the three values (`400 INVALID_FORMAT` for an unknown one, as today), the part DTO with `entityType` `LoanTerms`/`Loan`, `CHANGE_AMBIGUOUS` with a year and a part kind.
- **End to end:** a new `tax-year-loan-schedule-parts.e2e.test.ts` (synthetic values, a settable clock): Example 1 through the HTTP API (Loan Q, the sets, the four debits, r0, then r1 and r2 on 2028-02-10, both 2027 views at both levels, the acknowledgement in P1, P2 still open) and Example 2 (the closing on 2028-01-20); Realm isolation and no cash mutated around it. ACC7 and ACC8 unchanged.

### Mutations (each applied alone, restored byte for byte)

| Mutation | Must turn red |
|---|---|
| the terms as now on both sides (no "before" plan) | Example 1's r2, the inverted pin |
| the closing as now on both sides | Example 2 |
| the terms side read with the closing omitted (instead of as now) | a terms record on a closed Loan (the final debit's period) |
| the candidates restricted to the windows (the year kinds' candidates) | Example 1 (d1 is not in a window) |
| the candidates restricted to Loans with a `VALID` set naming P | a Loan whose only set naming P was voided |
| the 31-December rule dropped, or applied to the terms' `validFrom` | r0 flagged; the 31-December test |
| an item whose year moves taken as a part item | Example 3 (the January debit in the part entry) |
| the period per side from the rebased plan | the rebase test |
| the recorded `interestPeriod` ignored on one side | the deviating-on-both-sides test |
| `partMoved` replaced by a comparison of the periods (a moved period with equal parts flagged) | the inside-one-set and S2-from-April tests |
| `NOT_ATTRIBUTED` ↔ `NONE` flagged | the uncovered-day test |
| `VOIDED` judged as `CREATED` (the kind by action swapped) | Example 1's r1/r2 kinds, the void-only test |
| the new kinds' codes equal to the year kinds' (`LOAN_TERMS_ADDED` under both flags) | the API enum, `CHANGE_AMBIGUOUS` with `kind` |
| the migration's kind CHECK without `LOAN_CLOSED_PART` | the schema test of `LOAN_CLOSED_PART` |
| the `Loan` clause without `LOAN_CLOSED_PART` | the same schema test |
| the shape guard's list without the terms kinds | the part item under `LOAN_TERMS_PART_ADDED` |
| `down` without its refusal | the down test with an acknowledgement |
| the Realm filter dropped from the terms read in `part-reads.ts` | the Realm isolation test |

### Release note (proposal; final text under "As implemented (VC-X-54)")

*From VC-X-54 on, a Loan's terms period added or voided, or the Loan's closing, recorded after a tax year's end, raises `PROPERTY_PART_CHANGED` (kinds `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED`, `LOAN_CLOSED_PART`) in the views of every PropertyReference whose part of that year's Loan interest it moved, as an allocation set already does. Such a record changes the plan's payment dates, so an interest split's period (§58L) and, where an allocation set changes inside it, the PropertyReferences' parts; entering the payment interval on an existing non-monthly Loan (VC-X-53) is the expected case. No figure changes: the parts are those of the terms and the closing as now recorded; the flag says that they differ from what they were. A year previously shown as `final` can be open again where such a record exists after its end; acknowledging each change in each view clears it. A record that moves a split's year keeps raising `ATTRIBUTION_INPUT_CHANGED`; one that does both needs `kind` when acknowledged. No year is productively filed yet; productive AfA recording stays disabled.*

### As implemented (VC-X-54)

Implemented as specified and decided (Entscheidung des Projektinhabers, 2026-11-05, §58P Fragen 1–11, alle wie vorgeschlagen). Paths relative to `services/de-backend/src/`.

- **The rule:** `domains/taxation/attribution-loan-schedule-parts.ts` (`scheduleSteps`, `planFactsOf`): each `LoanTerms` `CREATED`/`VOIDED` record (walked with `replay`/`walk` as `termsChanges`) and the Loan's one `CLOSED` record (replayed as `closingChanges`), judged alone, after 31 December of `year` in Europe/Berlin (`recordedAfter`, also for records made before the deployment, Frage 6). Per side the contract plan of that side's `VALID` terms (`planFactsOf`: `loanSchedule`, cut at a closing; the terms side with the closing as now, the closing side with the terms as now), the split's year per side (`attributeTaxYear` with that side's due date, the `taxYear` override as now; a split whose year differs from `year` on either side is no part item, Frage 4), its period per side (`interestPeriodOf` with the recorded `interestPeriod` as stored), P's part per side (`partOn` over the sets as now), `partMoved`. Kinds by action (Frage 1, 2): `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED` on `LoanTerms` with `{ loanId, termsId, validFrom }`, `LOAN_CLOSED_PART` on `Loan` with `{ loanId, closingDate, closingReason }`; items in §58G's part shape, no period in them, §58G's fingerprint (Frage 8). An inconsistent terms or closing history is `ATTRIBUTION_HISTORY_INCONSISTENT` with `LoanTerms`/`Loan`, named once beside the year kinds' entry.
- **`attribution-parts.ts`:** `PART_CHANGE_KINDS` gains the three kinds, `PartChangeEntityType` `LoanTerms` and `Loan`; `PartCandidate` gains `recordedPeriod`, `financialCategoryCode`, `taxYearOverride` (optional), `LoanSetsHistory` an optional `schedule` (`LoanScheduleHistory`: the Loan, `debtFrom`, its terms with records, its `CLOSED` records); `partChanges` takes the rule registry in its context (the view and the command pass theirs; with schedule histories and no registry it throws rather than guess).
- **Reads:** `infrastructure/postgres/part-reads.ts` (`loanScheduleOf`): for each Loan of §58G's wide read, the Loan read in the Realm, its terms (`VALID` and `VOID`) in the Realm, their `CREATED`/`VOIDED` and the Loan's `CLOSED` AuditRecords by `audit_record_entity_idx`, in the view's and the command's snapshots. `tax-year-reads.ts` hands each split's recorded `interestPeriod` through (`LoanInterestSplit.recordedPeriod`, reads only). `loan-interest-periods.ts` (`loanPeriodFactsOf`) builds its facts with the same `planFactsOf`, so the view's period and both sides cannot drift.
- **Question 10:** `interestPeriodOf` returns the plan's period only for a recorded period **equal** to it; every other recorded period is used (`source` `CLASSIFICATION`), so a recorded closing stub, which `deviationOf` still counts as matching (not flagged), now goes to the stub's sets (Example 2: P2 190.00). No productive data holds such a stub.
- **Migration 0071** (`0071_tax_year_loan_schedule_part_kinds`, the next free number, verified: main d6f0095 ended at 0070): as "Migration" above; the shape guard patched by `pg_get_functiondef` (the passage found exactly once, else the migration fails), no `LoanTerms` clause (Frage 9). The hand-run `down` chains of 0060, 0063, 0064, 0065, 0067 and 0070's tests run 0071's `down` first (under `withMigrationLock`).
- **API:** no route change (the enum spreads `PART_CHANGE_KINDS`); `docs/development/api-inventory.md` unchanged.
- **The pin replaced** (Frage 5): `tax-year-loan-periods.test.ts` "VC-X-54 (§58P Frage 5, the former pin inverted) …" plus the counter-check (the same records made before the year's end: same figures, no record after the year's end, no flag).
- **ACC7, ACC8:** unchanged and green; no flag appeared.

**Deviations and interpretations:**

1. **The inverted pin's two cases** (the spec said "each … flagged with `LOAN_TERMS_PART_ADDED`, P1 230.00 → 155.00 and 230.00 → 282.44"): due on the 15th is entered as a follow-up terms period from 2027-03-01 (one `CREATED` record: `LOAN_TERMS_PART_ADDED` 230.00 → 155.00). The quarterly interval can only be entered by a void and a re-entry (P3-D2), and each record is judged alone (Frage 2): the void is `LOAN_TERMS_PART_VOIDED` 230.00 → 155.00 (rule 8 after), the re-entry `LOAN_TERMS_PART_ADDED` 155.00 → 282.44. 230.00 → 282.44 in one record is not possible.
2. **Example 3 made concrete** (the spec gives no figures): Loan monthly `INTEREST_ONLY` due on the 5th from 2027-02-05; a follow-up period quarterly from 2027-12-01 (first payment 2028-02-05) recorded 2028-02-10; sets P1 from 2027-01-01, P1/P2 half each from 2027-11-01; the January debit 2028-01-03 (300.00) moves 2027 → 2028 (`LOAN_TERMS_ADDED`), the ordinary debit 2027-12-20 (310.00) moves P1 155.00 → 285.00 (`LOAN_TERMS_PART_ADDED`, its period 2027-11-06 – 12-05 before, 2027-10-06 – 11-05 after); without `kind` `409 CHANGE_AMBIGUOUS` with both kinds, from real data too.
3. **Two mutations of the spec's table are equivalent here** (reported, not hidden): "the candidates restricted to Loans with a `VALID` set naming P" (the sets are read as now, so a P named by no `VALID` set has `NONE` on both sides of a terms record or closing: no item either way); "the period per side from the rebased plan" (every booked interest debit re-anchors Financing's plan at its matched contract entry, so around a booked split the rebased dates are the contract's; the rebase test pins exactly that, and Taxation reads the contract plan).
4. **`partChanges` takes the registry** in its context (optional in the type; required, with an error otherwise, once schedule histories are given) instead of reading it from the input.

**Tests:** `domains/taxation/attribution-loan-schedule-parts.test.ts` (Examples 1–3 with every item, the keys, each record alone, S2 from April, the void and the first terms by rule 8, Example 2 both ways, the 31-December boundary in Europe/Berlin for terms and closing, question 10's stub and its counter-check, a closing without terms, inconsistent histories, a terms record on a closed Loan, rule 5 with a year-moving split whose part also moves, rule 5 on the before side (a record of 2029 moving the January debit from 2027 into 2028: `LOAN_TERMS_ADDED` in 2028, no part item), the override with a moving part (the January debit overridden to 2027, its timing year 2028 after r5: P1 300.00 → 228.26, P2 none → 71.74 in 2027, none in 2028), the 15th, inside one set, a one-cent move, the uncovered day both ways, a recorded period deviating on both sides and equal to one side's plan, a rate change ending an annuity earlier, the override, no histories, no registry, the fingerprint, 40 seeded scenarios of the money sums); `attribution-loan-schedule-parts-view.test.ts` (both views at both levels, 2 074.66 / 1 484.64, A 372.50, B 372.50, before 1 779.66 / 1 779.64, the sum 3 559.30, the figures byte-identical with and without the kinds, the levels, acknowledgement, withdraw and another fingerprint, Example 2's 1 390.00 / 0.00 and 695.00 each, question 10 in the view); `tax-year-loan-periods.test.ts` (the inverted pin); `tax-statement-loan-schedule-repository.test.ts` (Examples 1–3 through the real reads, the order of checks, the stored part item and its `ACKNOWLEDGED` record, idempotency, withdrawal, question 10 through a real classification, the rebase, one snapshot, history, Realm isolation with another Realm's terms period built past the keys); `tax-statement-loan-schedule-schema.test.ts` (0071 past the repository, each guard with its counter-check, `up` refused without its passage, `down` refused with `ACTIVE` and `WITHDRAWN`, else 0067's state verbatim against a schema migrated to 0070); `api/tax-statements.test.ts` (the three kinds, the refused alternatives' codes, the DTO on `LoanTerms`/`Loan`); `tax-year-loan-schedule-parts.e2e.test.ts` (Examples 1 and 2 through the HTTP API at both levels, the acknowledgement, `400`/`409`, no cash mutated, reads writing nothing, Realm isolation).

**Mutations** (each applied alone, restored byte for byte):

| Mutation | Red |
|---|---|
| the terms as now on both sides | Example 1's r2, the inverted pin (14 tests) |
| the closing as now on both sides | Example 2, both levels (3) |
| the terms side read with the closing omitted | the terms record on the closed Loan (1) |
| the candidates restricted to the windows | Example 1 and more (21) |
| the candidates restricted to Loans with a `VALID` set naming P | **green: equivalent** (deviation 3) |
| the 31-December rule dropped | the boundary tests, the pin's counter-check (11) |
| the 31-December rule on `validFrom` | Example 1, the pin (14) |
| an item whose year moves taken as a part item | rule 5's test (2) |
| rule 5 on the after side only (`if (yearOn(after) !== year) return [];`, the before side's check dropped) | rule 5 on the before side: the record of 2029 moving the January debit from 2027 into 2028 (1) |
| the `taxYear` override ignored (`c.taxYearOverride ?? null` replaced by `null`) | the override with a moving part: the January debit overridden to 2027 (1) |
| the view's period from the rebased plan | **green: equivalent** (deviation 3) |
| the recorded `interestPeriod` ignored on the before side | deviating on both sides (1) |
| `partMoved` replaced by a comparison of the periods | inside one set, S2 from April (11) |
| `NOT_ATTRIBUTED` ↔ `NONE` flagged | the uncovered-day test (1) |
| `VOIDED` judged as `CREATED` | the void tests (8) |
| the new kinds coded as the year kinds | Example 1, the repository's order of checks (13) |
| the kind CHECK without `LOAN_CLOSED_PART` | the schema tests (3) |
| the `Loan` clause without `LOAN_CLOSED_PART` | the schema tests (4) |
| the shape guard's list without the terms kinds | the shape guard, `up`/`down` (2) |
| `down` without its refusal | the `down` test (1) |
| the Realm filter dropped from the terms read in `part-reads.ts` | Realm isolation (1) |
| question 10 reverted | Example 2's stub in the domain, the view and the repository (3) |
| the schedule histories not read | repository and e2e (8) |

**Release note:** *From VC-X-54 on, a Loan's terms period added or voided, or the Loan's closing, recorded after a tax year's end (also before this release), raises `PROPERTY_PART_CHANGED` (kinds `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED`, `LOAN_CLOSED_PART`) in the views of every PropertyReference whose part of that year's Loan interest it moved, as an allocation set already does; entering the payment interval on an existing non-monthly Loan is the expected case. No figure changes by the flag: the parts are those of the terms and the closing as now recorded. A year shown as `final` can be open again; acknowledging each change in each view clears it. A record that moves a split's year keeps raising `ATTRIBUTION_INPUT_CHANGED`; one that does both needs `kind`. A closing stub recorded on a classification (`interestPeriod` from the day after the last kept entry to the closing date) is now used for the allocation, unflagged (no productive data holds one). No year is productively filed yet; productive AfA recording stays disabled.*

### Open questions (decided)

**Decided by the owner on 2026-11-05 (chat), verbatim** (the §58P part of the answer; cited as „Entscheidung des Projektinhabers, 2026-11-05“):

> Beide Listen beantwortet. §58P durchgehend wie vorgeschlagen.
>
> **§58P, VC-X-54: alle elf wie vorgeschlagen.**
>
> - **1** drei Kinds je Datensatzaktion. **2** auch Voids zählen, jeder Datensatz für sich. **3** Jahres-Kinds bleiben neben den Anteils-Kinds, getrennt quittiert. **4** ein Posten, dessen Jahr wandert, ist kein Anteils-Posten. **5** Pin-Test durch sein Gegenteil plus Gegenprobe ersetzen. **6** 31.-Dezember-Regel, auch für Datensätze vor dem Deployment. **7** §59E und §60 unverändert. **8** keine Zeiträume im Posten, Fingerprint bleibt. **9** eine Migration ohne redundante `LoanTerms`-Klausel. **10** der Abschluss-Stub wird in VC-X-54 repariert, Beispiel 2 hängt daran, nichts Produktives ändert sich. **11** eigener PR nach VC-X-53, ACC7 und ACC8 unverändert.

So every proposal below is the decision and every alternative is not taken.

1. **The kinds' names and granularity.** **Decided (as proposed):** three kinds, by record: `LOAN_TERMS_PART_ADDED` and `LOAN_TERMS_PART_VOIDED` on `LoanTerms`, `LOAN_CLOSED_PART` on `Loan` (the names §58L open question 10's alternative used; one kind per record action, as the set kinds). **Alternatives (not taken):** (a) one `LOAN_TERMS_PART_CHANGED` for both terms actions (two kinds in all; the action only in the AuditRecord); (b) one `LOAN_SCHEDULE_PART_CHANGED` for terms and closing (one kind on two entity types; `kind_entity` then needs an `OR` per entity); (c) the year kinds' codes (`LOAN_TERMS_ADDED`, `LOAN_CLOSED`) reused under `PROPERTY_PART_CHANGED`: not possible without a second discriminator, since `kind` must name one change (§58G open question 4) and the API's enum holds both flags' kinds.
2. **Do voided terms count?** **Decided (as proposed):** yes (`LOAN_TERMS_PART_VOIDED`), as the year kinds and the set kinds count a void: a void without re-entry moves parts as much as an addition (rule 8 on the after side), and each record is judged alone (Example 1: the void r1 moved nothing, the re-entry r2 did). **Alternatives (not taken):** (a) only additions, a void never a part change (less noise for the void-and-re-enter correction, P3-D2's only way to fix a period; a void left alone then moves parts silently); (b) a void and the re-entry by the same person within one day judged as one change (a new pairing rule against §58E's "each change judged alone").
3. **The year kinds stay beside the part kinds.** **Decided (as proposed):** yes, unchanged: a terms record or closing can be a year change (window splits whose year moves) and a part change (other splits) of the same year, two entries of two flags, acknowledged separately with `kind` (`409 CHANGE_AMBIGUOUS` without it; Example 3). **Alternatives (not taken):** (a) a record that is a year change in P's year raises only the year flag there (part items suppressed): fewer entries, but a part moved by the same record goes silent; (b) one entry with both item shapes (refused by the owner's decision on §58E open question 4 and §58G open question 1: „brächten eine zweite Form in den Flag-Eintrag“).
4. **An item whose year moves.** **Decided (as proposed):** not a part item (rule 5): it is the year kind's in both years, and §58G's part item names one `taxYear` for both sides. **Alternative (not taken):** a part item as well, in the year it is in now, with `stateBefore` `NONE` (it was not in that year's view before): a second flag on the same move.
5. **The pin test (§58O open question 10).** **Decided (as proposed):** the implementation PR of VC-X-54 removes the test "pinned until VC-X-54 …" (`tax-year-loan-periods.test.ts:428-451`) and puts its inverse on the same fixtures (due on the 15th and quarterly, each recorded after the year's end, now flagged with `LOAN_TERMS_PART_ADDED`), keeping a counter-check that without any record after the year's end nothing is flagged; this is a test change, not a pinned rule (`frozen-rules.test.ts` and the stage-rules hash test are untouched). **Alternative (not taken):** keep the old test renamed as the counter-check only and add the positive cases elsewhere.
6. **The cut-off.** **Decided (as proposed):** §58E's 31-December rule (`occurred_at` after 31 December of the item's year, Europe/Berlin), for every record, also those made before the deployment (as VC-X-28 and VC-X-48 did; the release note says years can reopen; none is productively filed). **Alternatives (not taken):** (a) only records made after the deployment (no reopened year, but a past interval entered after a year's end stays silent); (b) a later cut-off such as the year's statutory filing date (DE does not know whether or when a return was filed; §58E open question 5's reasoning).
7. **§59E and recorded schedule versions (§60).** **Decided (as proposed):** no change: a part change of a `CAPITALIZED` interest item shows in §59E's flag (`BASIS_MISMATCH`, `SEVERAL_ALLOCATION_SETS`) and in a recorded version's comparison (`DEPRECIATION_CHANGED_SINCE_RECORDED`) as for a set; acknowledging it clears neither; recording stays disabled. **Alternatives (not taken):** (a) an acknowledged part change also marks the recorded version's comparison as seen (a statement clearing a flag of another kind, against §58E's "a statement clears exactly its own flag"); (b) a part change of a capitalised item refused as acknowledgeable until §59E's flag is resolved.
8. **The periods in the items.** **Decided (as proposed):** none: §58G's part item unchanged (stored table, fingerprint, `ACKNOWLEDGED` record), the current period shown on the item's `loanAllocation.interestPeriod`. **Alternatives (not taken):** (a) additive `interestPeriodBefore`/`interestPeriodAfter` per item in the DTO only, outside the fingerprint and not stored (the reader sees why the part moved; an acknowledgement's record lacks it); (b) the same stored and fingerprinted (two `daterange` columns on `tax_year_acknowledgement_part_item`, a larger migration).
9. **The migration's form.** **Decided (as proposed):** one migration (the next free number, 0071 at the time of writing): the kind CHECK widened, the `Loan` clause of `kind_entity` widened, **no** explicit `LoanTerms` clause (the binding by elimination is pinned by a schema test; an explicit clause would be redundant and no mutation of it could turn a test red), the shape guard patched by `pg_get_functiondef` as 0067, `down` refusing while an acknowledgement of a new kind exists. **Alternatives (not taken):** (a) an explicit `LoanTerms` clause for readability (documented as redundant, without its own mutation); (b) the shape guard replaced as a whole by `CREATE OR REPLACE` (0065's text plus 0067's patch written out; one more place to keep in step).
10. **The recorded closing stub (found while specifying).** `interestPeriodOf` returns the schedule's period for a recorded period that §58O question 5 counts as matching the plan (`loan-interest-periods.ts:59`, `:94`), so a recorded stub from the day after the last kept entry to `closingDate` is not flagged but also not used (Example 2: the May stub stays in April's set). **Decided (as proposed):** fix it in VC-X-54's implementation, since Example 2's remedy depends on it: such a stub is used for the allocation with `source` `CLASSIFICATION` and no flag (§58O question 5's intent; precedence case 3 covers only a period **equal** to the plan); it can change figures only for recorded closing stubs (none productive). **Alternatives (not taken):** (a) a separate bug-fix PR before VC-X-54 (its own release note); (b) keep the code (the stub then has no effect, and the documentation of §58O question 5 is narrowed to "not flagged").
11. **Order, tests, ACC7 and ACC8.** **Decided (as proposed):** a PR of its own after VC-X-53 (decided order), one migration, its own e2e test `tax-year-loan-schedule-parts.e2e.test.ts`, ACC7 and ACC8 unchanged. **Alternative (not taken):** a step in ACC8 entering an interval after the year's end (ACC8's figures and its `review` change).

**Still open (owner):** none of questions 1–11 (decided 2026-11-05, above). The questions the implementation raises are under "As implemented (VC-X-54)".

---

# 58V. A Loan Partly Used Outside Letting (VC-X-43, implemented: migration 0077)

**Status:** **implemented** (VC-X-43, PR #301; below, "As implemented (VC-X-43)"). **Amended 2026-12-22** (VC-X-115, specified, decided 2026-12-22, implemented with migration 0085): a Loan after the end of letting, a set wholly outside letting from then, and the sentence on when a new set is recorded (below, "Amendment of 2026-12-22"). **Amended 2026-12-23** (VC-X-121, a cockpit specification, decided 2026-12-23, implemented in #584): how the cockpit shows it (below, "Amendment of 2026-12-23"). All 13 open questions are **decided as proposed** (Entscheidung des Projektinhabers, 2026-11-07; verbatim below, "Open questions (decided)"), so every rule below that was a proposal is decided. Backlog VC-X-43 (report P1), created from the tax review of 2026-11-01, question 21 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). **Migration:** one, **0077** (verified free at implementation on main 9284f29, which ends at 0076, and on every remote branch). **Routes:** none new; the bodies and responses of §41.3 and §41.6 and the item DTO of §58D gain fields, additively. Productive AfA recording stays **disabled**; nothing here touches it, and no unconfirmed tax assumption reads as released by it: a part outside letting is the user's statement of the Loan's use, not a confirmation by the tax advisor, and every tax reading below that the review does not give is marked **VERIFY**.

**What it amends:** §41.3 (the set's body, response, checks and "In the database"; the sum of exactly `1/1` then runs over the PropertyReferences **and** the part outside letting), §41.6 (the per-property reads gain the part outside letting beside their items), §58D and §58L (the weights of a split include the part outside letting; its interest enters no figure and is listed on the item and in an informative year flag), §58G's `partOn` (unchanged in rule, fed by the same weights), §59E (P's part is already net of the part outside letting; no rule changes), §58S (the set's DTO in the JSON export gains the fields), ADR-038 and BR-FIN-008 (open question 10), data-model §23 with the implementation.

**Unchanged guarantees:** every figure of every **existing** set ("Effect on existing sets": no backfill, and the money sums are proven unchanged). A Loan is never duplicated per property (ADR-014, BR-FIN-002, AGENTS.md §13); sets are still appended, never edited, only the last voidable; a Loan without a set is still unallocated (BR-FIN-009, `409 LOAN_NOT_ALLOCATED`). DE writes no cash, no split and no classification. A part outside letting never becomes a figure of a view, an owner or an AfA basis, and nothing is estimated where no set covers a day (§58D decision 5). Realm isolation and §30.1's answers are unchanged. `docs/development/ui-guide.md` is not touched by this spec.

**Why a section of its own, after §58U:** VC-X-43 is a backlog item of its own with its own status, as §58L is to §58D; its number is the next free letter (verified on main 41f025b and on every remote branch: §58U is the last §58 letter, and no branch carries a §58V).

### The decided fact (verbatim)

The tax review, question 21, as `docs/germany/pruefbericht-2026-11-01.md` records it (Prüfbericht 2026-11-01, Frage 21; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01):

> „Darlehen für mehrere Objekte | Voraussetzungen: nach tatsächlicher Mittelverwendung; Bezeichnung/Sicherheit genügt nicht; Kaufpreisschlüssel bei einheitlicher Finanzierung ohne abweichenden Nachweis sachgerecht, nicht automatisch, wenn nur einzelne Objekte finanziert; nicht einkünfterelevante Mittel getrennt“

and the report's finding on DE in the same row: „Ein Satz summiert **genau 1/1 über PropertyReferences** (`allocation.ts:74–76`): ein privat oder anders verwendeter Teil ist nicht ausdrückbar | teilweise | VC-X-43 (neu, geplant)“. The backlog row (VC-X-43, as on main 41f025b) proposes „a part of a set attributed to no PropertyReference, whose interest enters no view and is listed as outside letting; evidence of the use per set. Spec first (§41.3, §58D)“.

This section reads „nicht einkünfterelevante Mittel getrennt“ as: the funds of one Loan that are not used for letting (private use, or another kind of income) are a part of the Loan's allocation of their own, and their interest is no Werbungskosten of any PropertyReference. „nach tatsächlicher Mittelverwendung; Bezeichnung/Sicherheit genügt nicht“ is read as: the part follows the recorded use of the funds, with evidence, not the Loan's name or its collateral. Whether the reading is right is open question 1. **What the review does not give:** how the part develops over the Loan's life (repayments, a later change of use), whether interest on funds used for another kind of income is that income's expense, and what evidence suffices; these are **VERIFY** (open questions 9 and 12, `docs/germany/beratungsfragen.md` §8, new).

### As the code stands (main 41f025b; paths relative to `services/de-backend/src/`)

- **The 1/1 check, three times:**
  - the API: `api/loan-allocations.ts:36-68` (`createBody`: `allocations` 1–50 of `{ propertyReferenceId, share?, acquisitionId? }`, `propertyReferenceId` a required uuid), `:64-67` (`SHARE_SUM_NOT_ONE` when the `MANUAL` shares do not sum to `1/1`, `sumsToOne`);
  - the domain: `domains/financing/allocation.ts:37-42` (`Allocation`: `propertyReferenceId: string`, never null), `:44-57` (`LoanAllocationSet`), `:66-72` (`sharesFromPrices`, a `PURCHASE_PRICE` set's shares sum to `1/1` by construction), `:75-77` (`sumsToOne`), `:80-82` (`setOn`);
  - the database: `infrastructure/postgres/migrations/0026_loan_allocation.ts:45-66` (`loan_allocation`: `property_reference_id uuid NOT NULL`, the composite foreign key to `property_reference (id, mre_realm_id)`, `UNIQUE (set_id, property_reference_id)`, `loan_allocation_share`: `0 < n ≤ d`, reduced), `:152-194` (`loan_allocation_complete`, **deferred**, on both tables: sums every row of the set exactly in integer arithmetic and refuses anything but `1/1`; refuses a row whose `acquisition_id` disagrees with the set's `basis`). No later migration redefines it (`grep loan_allocation` over 0027–0075: 0060's `loan_allocation_tax_confirmation`, 0063 and 0071 only name it).
- **The other CHECKs and triggers on the two tables** (0026): `loan_allocation_set` (`status`, `basis`, `notes` 1–2000, `void_reason` 1–500, `loan_allocation_set_status_fields`, the unique `(loan_id, valid_from) WHERE status = 'VALID'`); `loan_allocation_set_append` (`:69-103`: writes the Loan row, then `LOAN_NOT_ACTIVE`, `ALLOCATION_BEFORE_DEBT`, `ALLOCATION_NOT_APPENDED`; only `VALID` v1); `loan_allocation_set_frozen` (`:105-139`), which compares an **explicit column list** at `:113-115` (`id, mre_realm_id, loan_id, valid_from, basis, notes, created_at, created_by`): **a new column on the set is not frozen until the function lists it**; `loan_allocation_frozen` (`:141-150`: no update or delete of an entry, whatever the column). 0060's `loan_allocation_tax_confirmation_insert` counts the set's rows (`entries < 2` refused) and requires `PURCHASE_PRICE`.
- **The write and its AuditRecord:** `infrastructure/postgres/loan-allocation-repository.ts:231-265` (`resolve`: each PropertyReference checked in the Realm, `MANUAL` shares as given, `PURCHASE_PRICE` shares from the prices), `:96-109` (one row per entry), `:111-124` (`CREATED` on `LoanAllocationSet` with `loanId`, `validFrom`, `basis` and every entry `{ propertyReferenceId, share, acquisitionId }`); the read `:294-320` (`withEntries`, maps `property_reference_id` straight into `propertyReferenceId`); the DTO `api/loan-allocations.ts:189-200` (`toDto`). Sets are never amended, so they have no `AMENDED` record (§58U's scope never reaches them).
- **The distribution:** `domains/financing/debt.ts:129-139` (`distribute`: `largestRemainder` over the entries, ties by `propertyReferenceId`) over `domains/acquisition/owner-allocation.ts:89-110` (`largestRemainder`), which **assumes the weights sum to one**: the rest after the floors is handed out one cent per key, so weights below one would leave cents undistributed and the parts would not sum to the total, silently. Every reader below calls it with the set's entries only.
- **Financing's per-property reads:** `domains/financing/debt.ts:153-167` (`debtPerProperty`: `actual` and `planned` distributed, `difference` derived), `:219-222` (`remainingDebt`, the set on `asOf`), `:250-281` (`paymentsInYear`: each split by the set on its **booking date**, `distribute`, summed per property; "each column sums exactly to its total"); the reads in `infrastructure/postgres/loan-debt-repository.ts` (`setsOf`). `GET /property-references/{id}/loans` (`loan-allocation-repository.ts:197-228`, `propertyLoansOf` at `allocation.ts:140-160`) selects by `a.property_reference_id = P`.
- **The interest in the tax-year view (§58D, §58L):** the candidates `infrastructure/postgres/tax-year-reads.ts:262-277` (counting `LOAN_INTEREST` splits of Loans with a `VALID` set **row naming P**), the sets `:304-305` (`setsOfLoans`, `withValidUntil`); the weights `domains/taxation/loan-interest-periods.ts:178-221` (`distributeOverPeriod`: `sumsToOne` per segment at `:194`, `w_P = Σ (days_k / D) × share_k(P)` over every named PropertyReference, **one** `distribute` at `:215`; the weights of all named PropertyReferences sum to `1/1` because every set does); the cases `domains/taxation/tax-year-loan-interest.ts:141-187` (`loanInterestOf`: `NOT_ATTRIBUTED` with `candidates` from every `VALID` set's entries at `:166`, `ELSEWHERE` without P's weight at `:178`, else `ATTRIBUTED` with `propertyCents`); `deriveLoanItem` `:194-221` puts P's part into §58C's `deriveItem`, so the **Werbungskosten** line `LOAN_INTEREST`, the owners' parts and the result are sums of P's parts. Principal (`LOAN_PRINCIPAL`) enters no view.
- **The same weights elsewhere:** §58G's `partOn` (`domains/taxation/attribution-part-rule.ts:25-39`, P's part on each side of a part change, via `distributeOverPeriod`); §58E's `concerns` (`domains/taxation/attribution-history.ts:189-193`, `sumsToOne(set.allocations)`); the **AfA** reads Loan interest only as §59E's capitalised sources (`infrastructure/postgres/capitalized-loan-interest.ts:25-38` and `loanInterestOf`, so P's part), whose record carries `buildingFundsShare` (§59E, "the share of the Loan's funds used for the building's Herstellung, by the actual use of the funds (question 21)") and whose component stores P's set and share (0055 `:276-283`); `domains/taxation/capitalized-items.ts:146`.
- **The export (§58S):** `application/exports.ts:194-199` (each Loan with `allocationSets` from §41.3's `list`, the single-read DTO field for field), the scope `infrastructure/postgres/property-export-snapshot.ts:59-70` (`loanIds`: sets whose rows name P); `api/exports.ts:91` (`exportFormatVersion: 1`). The CSV has no allocation.
- **Where a part outside letting cannot be written today:** nowhere. A user who knows that a quarter of a Loan's funds bought a private car can only record the three quarters' PropertyReference at `1/1` (overstating its interest) or leave the Loan unallocated (all its interest `NOT_ATTRIBUTED`, every year open by `LOAN_INTEREST_NOT_ATTRIBUTED`).

### The rule (decided 2026-11-07)

1. **The part outside letting (open questions 1 and 2).** A set may carry **at most one** part that names no PropertyReference: `outsideLetting: { share }`, the share of the Loan's funds used neither for a PropertyReference of the set nor for any other letting DE records (private use, another kind of income). It is one part, not one per use: DE does not account for the other uses.
2. **The sum (§41.3, amended).** The PropertyReferences' shares **plus** the part outside letting sum to exactly `1/1`, else `400 SHARE_SUM_NOT_ONE` (unchanged code and field). `0 < outsideLetting.share < 1` in §26.1's format (`n/d`, `d ≤ 10000`, stored reduced); a set keeps **at least one** PropertyReference entry (open question 4). Without `outsideLetting` the set is exactly today's.
3. **Basis `MANUAL` only (open question 3).** With `basis = PURCHASE_PRICE`, `outsideLetting` is `400 NOT_ALLOWED_FOR_BASIS`: a price key is a key among the financed properties („bei einheitlicher Finanzierung“) and has no price for private use. A mixed Loan is recorded as a `MANUAL` set (the fractions may equal the prices' scaled down; DE does not derive them).
4. **Evidence of the use, per set (open question 5).** New optional body field `useEvidence` (1–10 strings of 1–500, trimmed as §26.1's `sourceReferences`): where the use of the funds is documented (e.g. „Auszahlungsbeleg der Bank, Verwendung laut Kaufvertrag (synthetisch)“), **required** (`400 REQUIRED` at `useEvidence`) when the set has `outsideLetting`, optional for any other set. Free text: the UI's hint says to name documents, not persons (no personal data in DE beyond §19.1's Party).
5. **The weights (§58L rule 4, amended).** For each split, `w_P = Σ (days_k / D) × share_k(P)` as today, and **`w_O = Σ (days_k / D) × outside_k`**, with `outside_k` the segment set's part outside letting (0 without one). `Σ_P w_P + w_O = 1/1` exactly. **One** `distribute` per split over the PropertyReferences' weights **and** `w_O` (§41.6's largest remainder), so the parts, the part outside letting included, sum exactly to the split. The part outside letting takes part in the distribution under a fixed key that sorts **before** every `propertyReferenceId`, so on a tie of remainders the cent goes to the part outside letting first (open question 7: never overstating a property's interest by a rounding cent).
6. **In the tax-year view (§58D, amended; open question 6).** The part outside letting is **no figure**: no item, no line, no owner part, no `NOT_OWNED`, no AfA source. A split's three cases stay (`ATTRIBUTED` with `w_P > 0`; `ELSEWHERE` with `w_P = 0`; `NOT_ATTRIBUTED` with a day without a usable set); a split whose weight is all outside letting is `ELSEWHERE` in every view, as interest of another PropertyReference is today. **Listed** in two places:
   - **on the item:** `loanAllocation.outsideLetting`: `null`, or `{ share, part }` with the split's weight `w_O` (reduced `n/d`) and its part (non-negative Money), the same in every view of the split; `loanAllocation.segments[]` gains `outsideLettingShare` (the segment set's, or `null`);
   - **as an informative year flag** `LOAN_INTEREST_OUTSIDE_LETTING` (new, **informative**: the interest is accounted for, nothing is missing) in each view that has at least one attributed split with a part outside letting, `details: { loanIds, interestTotal, splitIds }` over those splits, `interestTotal` the signed sum of their parts outside letting (as `LOAN_INTEREST_NOT_ATTRIBUTED`'s). Not summed into anything; it does not hold the year open.
   - **Usable set** (`sumsToOne`, defensive) reads the shares **with** the part outside letting; a set whose entries alone sum to `1/1` and carries a part outside letting would sum above one and is not usable (`ALLOCATION_SUM_NOT_ONE`), as 0077's trigger refuses it.
   - **Candidates** of a not attributed split stay the PropertyReferences named by `VALID` sets (the part outside letting names none).
7. **Financing's per-property reads (§41.6, amended; open question 8).** `remaining-debt?perProperty=true` and `payments?year=&perProperty=true` distribute over the entries **and** the part outside letting (rule 5's key), and answer it beside `items`, never as one: `outsideLetting: null` or `{ share, actual, planned, difference }` (debt; `difference` derived, F4b) and `{ interest, principal }` (payments, summed over the year's splits that had one). The identity becomes "the items **plus** `outsideLetting` sum exactly to each total". `items` keep their shape and stay PropertyReferences only. `GET /property-references/{id}/loans` is unchanged (it lists P's entry); its item gains `outsideLettingShare` of the set (`null` without).
8. **Principal and remaining debt** follow the same set (ADR-038's one basis for principal, interest and remaining debt): the part outside letting is a part of the whole Loan, not of its interest only (open question 10).
9. **A change of use** is a new set from the day of the change, with its evidence, as any change of allocation (§41.3: appended, never edited). DE never moves the part by itself: no repayment, no special repayment and no refinancing changes a set (open question 9, **VERIFY**). A backdated set or a void is a part change of §58G where P's part moves ("History").
10. **The response of a set (§41.3):** `outsideLetting: null | { share }` and `useEvidence: null | [..]` after `allocations`, on the single read, the list, `asOf` and the create's `201`; the idempotency fingerprint (`allocationFingerprint`) gains both, **appended only when present**, so an existing key replays as before.

### Example (synthetic)

PropertyReferences P1 and P2 (`propertyReferenceId` P1 < P2), P1 owned by A `"1/1"`, P2 by B `"1/1"`, from 2026-01-01. Loan L, `debtFrom` 2027-01-01, monthly schedule, interest due on the last day of each month. The funds (synthetic): 100,000.00 for P1's purchase, 60,000.00 for P2's roof, 40,000.00 for a private car. Set S1 from 2027-01-01, `MANUAL`: P1 `"1/2"`, P2 `"3/10"`, `outsideLetting: { share: "1/5" }`, `useEvidence: ["Auszahlungsbeleg der Bank vom 2027-01-04 (synthetisch)", "Kaufvertrag Pkw vom 2027-01-05 (synthetisch)"]`. The sum: 5/10 + 3/10 + 2/10 = 1/1.

- **Interest of 450.01 for March 2027** (paid 2027-03-31; period wholly in S1): 45,001 cents × 1/2 = 22,500.5, × 3/10 = 13,500.3, × 1/5 = 9,000.2. The floors 22,500 + 13,500 + 9,000 = 45,000 leave one cent; the largest remainder is P1's (0.5): **P1 225.01, P2 135.00, outside letting 90.00**, together 450.01. In P1's view the item has `lineAmount` 225.01 (A 225.01) and `loanAllocation.outsideLetting: { share: "1/5", part: "90.00" }`; in P2's view 135.00 (B), with the same `outsideLetting`. The 90.00 is in neither total.
- **A tie** (a synthetic split of 1.01 under a set P1 `"1/2"`, outside letting `"1/2"`): 50.5 cents each, one cent left, the remainders tie; it goes to the part outside letting (rule 5): **P1 0.50, outside letting 0.51**.
- **A change of use within a period** (§58L): S2 from 2027-04-16, after the car loan part was repaid from the sale of the car and the Loan's remaining funds are wholly let: P1 `"5/8"`, P2 `"3/8"`, no part outside letting, with its evidence. April's interest of 600.00 (30 days, 15 in S1, 15 in S2): `w_P1 = 15/30 × 1/2 + 15/30 × 5/8 = 9/16`, `w_P2 = 15/30 × 3/10 + 15/30 × 3/8 = 27/80`, `w_O = 15/30 × 1/5 = 1/10`; 9/16 + 27/80 + 1/10 = 45/80 + 27/80 + 8/80 = 1. Parts: 60,000 × 9/16 = 33,750, × 27/80 = 20,250, × 1/10 = 6,000, exactly: **P1 337.50, P2 202.50, outside letting 60.00**. Whether a repayment may be booked against the private part first, so that S2 is right, is the advisor's question (open question 9, **VERIFY**); DE records the user's set and its evidence.
- **2027 (March and April only, for the example):** P1's `LOAN_INTEREST` 225.01 + 337.50 = **562.51**, P2's 135.00 + 202.50 = **337.50**; outside letting 90.00 + 60.00 = **150.00**, in both views as `LOAN_INTEREST_OUTSIDE_LETTING` (informative, `interestTotal` 150.00, both splits); 562.51 + 337.50 + 150.00 = 1,050.01, the two splits.
- **Financing:** `GET /loans/L/remaining-debt?asOf=2027-03-31&perProperty=true` with `actual` 199,000.00 gives P1 99,500.00, P2 59,700.00 and `outsideLetting.actual` 39,800.00 (sum 199,000.00). `payments?year=2027&perProperty=true` puts March's 450.01 by its booking date's set (S1): P1 225.01, P2 135.00, outside 90.00; April's 600.00, booked 2027-04-30 (S2): P1 375.00, P2 225.00, outside 0.00 (Financing keeps the booking date, §58L open question 12).

### Migration 0077 (`0077_loan_allocation_outside_letting.ts`; open question 2)

- `loan_allocation`: `ALTER COLUMN property_reference_id DROP NOT NULL`; `ADD COLUMN use text NOT NULL DEFAULT 'LETTING'` with CHECK `loan_allocation_use` (`use IN ('LETTING', 'OUTSIDE_LETTING')`) and CHECK `loan_allocation_use_property` (`(use = 'LETTING') = (property_reference_id IS NOT NULL)`), and CHECK `loan_allocation_outside_letting_no_acquisition` (`use = 'LETTING' OR acquisition_id IS NULL`); a unique partial index `loan_allocation_outside_letting_once ON loan_allocation (set_id) WHERE use = 'OUTSIDE_LETTING'`. The composite foreign keys to `property_reference` and `acquisition` are `MATCH SIMPLE` (0026), so a row with `property_reference_id NULL` checks neither; `UNIQUE (set_id, property_reference_id)` treats NULLs as distinct, hence the partial index. `(set_id, mre_realm_id)` to the set is unchanged, so the row stays in the set's Realm.
- `loan_allocation_set`: `ADD COLUMN use_evidence text[]` (NULL, or 1–10 elements each of 1–500 after trimming, CHECK `loan_allocation_set_use_evidence`).
- `loan_allocation_set_frozen` replaced: the column list gains `use_evidence`, so it is frozen like the rest (the trap of `:113-115`).
- `loan_allocation_complete` replaced: the sum is unchanged (every row, the outside row included: one integer arithmetic, `1/1`); new, in the same deferred check: an `OUTSIDE_LETTING` row only on a `MANUAL` set (the existing basis/acquisition check already refuses it on `PURCHASE_PRICE`: the row has no Acquisition; kept as an explicit message `OUTSIDE_LETTING_NOT_ALLOWED_FOR_BASIS`), at least one `LETTING` row, and `use_evidence IS NOT NULL` when an `OUTSIDE_LETTING` row exists.
- **No backfill:** the default `'LETTING'` is a constant, so Postgres 16 adds the column without rewriting a row and without firing `loan_allocation_frozen` (a `BEFORE UPDATE` trigger; no row is updated). Every existing row reads `LETTING` with its PropertyReference, every existing set `use_evidence NULL`.
- `down`: refused while any `OUTSIDE_LETTING` row or any `use_evidence` exists (a statement is never dropped silently, as 0060's `down`); else drops the index, the CHECKs, the two columns, restores `NOT NULL` and the two functions of 0026.
- `schema.ts`: `LoanAllocationTable.property_reference_id: string | null`, `use`; `LoanAllocationSetTable.use_evidence`. The nullable type makes every SQL reader of `loan_allocation` visible to the typecheck.

### Effect on existing sets (no backfill; the money sums unchanged)

**Claim:** for every set without a part outside letting, which is every set on the day 0077 runs, every figure, flag, fingerprint and response body (but the two new `null` fields) is the same before and after. **Proof by the code path:**

1. **Rows:** 0077 updates no row; the sum trigger fires on insert only, and its sum over a set's rows is the same (all rows `LETTING`, the same shares).
2. **The domain:** the repository maps the `LETTING` rows to `allocations` exactly as today (same order by `position`, same shares) and the outside row, absent, to `outsideLetting: null`. Every reader builds the weights from `allocations` and adds the part outside letting **only when it is not `null`** (rule 5). So `distribute` and `largestRemainder` receive byte for byte today's input and return today's parts. (Even an added key of weight 0 would receive no cent: the rest after the floors is `Σ r_i/d_i` over the keys with a nonzero remainder, which is strictly less than their number, so a key with remainder 0 is never reached; the implementation still adds no such key.)
3. **`sumsToOne`** over `allocations` plus nothing is today's check; no set changes from usable to not usable.
4. **Fingerprints and acknowledgements:** §58E/§58G hash ids, dates, days and amounts (`attribution-parts.ts:233`, `attribution-changes.ts`); with the parts unchanged, no fingerprint moves, so no acknowledgement of §58E goes stale and no `PROPERTY_PART_CHANGED` appears. `allocationFingerprint` appends the new fields only when present, so a stored idempotency key replays as before.
5. **Financing:** `outsideLetting: null` beside unchanged `items`; each column still sums to its total.
6. **Responses:** §41.3's set and the export's `allocationSets` gain `outsideLetting: null`, `useEvidence: null`; §58D's `loanAllocation` gains `outsideLetting: null` and `segments[].outsideLettingShare: null`. No other byte changes.

**The test that holds it** (below): a fixture of every existing kind (single entry, three `MANUAL` entries with an odd cent, multi-entry `PURCHASE_PRICE`, a period over a set change, a `VOID` set) answers the tax-year views of 2027 and 2028 at both levels, §41.6's two per-property reads and the JSON export **identically** before and after 0077 (byte for byte after removing the new `null` keys), and the Kassenbuch CSV byte for byte; every table's row count and money sum unchanged.

### History, AuditRecords and Realm isolation

- **AuditRecord `CREATED`** on `LoanAllocationSet` (as today) gains `outsideLetting: { share }` and `useEvidence` **only when present**; records of existing sets are untouched (no record is written by 0077). A void writes `VOIDED` as today. Sets are never amended, so no `AMENDED` record carries the evidence text (§58U's scope, if implemented, is not reached).
- **Part changes (§58G):** a set appended with a `validFrom` in the past, or the last set voided, after 31 December of a year whose splits it covers, moves P's part when it adds, removes or changes a part outside letting: `partOn` reads the same weights (rule 5), so the existing `PROPERTY_PART_CHANGED` kind of `LoanAllocationSet` catches it, with no new kind and no new acknowledgement. A change of the part outside letting that leaves P's part unchanged (only the split between the part outside letting and another PropertyReference moves) is no change of P's view and raises nothing in it; it does in that other PropertyReference's.
- **One snapshot:** the outside row commits with its set (the deferred trigger checks it at that commit); every read takes it in the same `REPEATABLE READ` snapshot as the set.
- **Realm isolation:** the outside row's `(set_id, mre_realm_id)` key keeps it in its set's Realm; it names no PropertyReference, so no other Realm's property can be reached; every read filters by the caller's Realm as today. A test seeds a same-shaped set in another Realm and finds none of its parts in any view, Financing read or export.

### Tests the implementation needs

- **Domain (pure):** the example literally (March, the tie, April across S1/S2, the 2027 totals, Financing's figures); `distributeOverPeriod` with a part outside letting in one segment, in two, and in none; the key of the part outside letting on a tie (rule 5) and against a property test over random sets (1–50 entries, `d ≤ 10000`, a part outside letting in about half) and random signed amounts: the parts, outside included, sum exactly to the split; each property's part equals `distribute` over the set with the outside key; a split all outside is `ELSEWHERE` in every view; `sumsToOne` with the part (a set whose entries alone sum to one plus a part outside letting is not usable).
- **API:** `outsideLetting` and `useEvidence` parsed strictly; `SHARE_SUM_NOT_ONE` with the part; `NOT_ALLOWED_FOR_BASIS` on `PURCHASE_PRICE`; `REQUIRED` for `useEvidence` with the part; `0` and `1/1` refused (`OUT_OF_RANGE` as §26.1); the DTO with and without; the fingerprint of an old body unchanged (a fixed vector).
- **Schema past the repository** (each with a counter-check that the allowed shape passes): an outside row with a PropertyReference, a `LETTING` row without one, two outside rows in one set, an outside row with an Acquisition, an outside row on a `PURCHASE_PRICE` set, a set of only an outside row, an outside row without `use_evidence`, a sum of the entries plus the outside row other than `1/1` (below and above), an outside row added to a committed set, an outside row updated or deleted, `use_evidence` updated on a committed set (the frozen list), `use_evidence` with 0 or 11 elements or an empty element; `down` refused with an outside row and restoring 0076's schema without.
- **Repository:** create and read with the part (the CREATED record's metadata), the list and `asOf`, `loansOf` with `outsideLettingShare`, idempotency (replay with the part; an old key unchanged); the batched `setsOfLoans` with the outside row; Realm isolation.
- **Tax-year view (repository and e2e, `tax-year-loan-outside-letting.e2e.test.ts`):** the example through the HTTP API at both levels; `LOAN_INTEREST_OUTSIDE_LETTING` informative with its details and `final` not changed by it; §59E: a `CAPITALIZED` split with a part outside letting enters P's basis with P's part only; §58G: a backdated set adding a part outside letting after the year raises `PROPERTY_PART_CHANGED` with the moved part; "no cash mutated".
- **Financing:** both per-property reads with the part (identity items + `outsideLetting` = totals, `difference` derived), and without (unchanged).
- **Unchanged money sums** ("Effect on existing sets"): the before/after fixture over 0077, at both levels, the Financing reads, the export and the CSV.

### Mutations (each applied alone, restored byte for byte)

| # | Mutation | Must turn red |
|---|---|---|
| M1 | the part outside letting left out of `distribute` (weights below one) | domain property test, example |
| M2 | the outside key sorted after the PropertyReferences (ties to a property) | domain (the tie) |
| M3 | the part outside letting added to P's part (or to the line) | domain, e2e |
| M4 | `w_O` taken from the booking date's set instead of per day | domain (April) |
| M5 | `sumsToOne` without the part (a set with the part not usable) | domain, repository |
| M6 | an outside key of weight 0 added for every set | (equivalent by the proof; the "unchanged" fixture asserts the input of `distribute`) |
| M7 | the flag `LOAN_INTEREST_OUTSIDE_LETTING` made open | domain (`final`) |
| M8 | the flag not raised, or its `interestTotal` over the whole splits | domain |
| M9 | `loan_allocation_use_property` dropped | schema |
| M10 | the partial unique index dropped | schema |
| M11 | `use_evidence` missing from `loan_allocation_set_frozen`'s list | schema |
| M12 | the deferred check of evidence with the part dropped | schema |
| M13 | the "at least one `LETTING` row" check dropped | schema |
| M14 | `NOT_ALLOWED_FOR_BASIS` for `PURCHASE_PRICE` dropped at the API | API |
| M15 | Financing's `outsideLetting` folded into `items` | Financing |
| M16 | the fingerprint appending `null`s for an old body | API (fixed vector) |
| M17 | the Realm filter dropped from the batched set read | repository (plan assertion, as §58D's equivalent mutant) |
| M18 | `down` not refusing with an outside row | schema/down |

### As implemented (VC-X-43)

Implemented as decided (Entscheidung des Projektinhabers, 2026-11-07), PR #301, on main 9284f29; paths relative to `services/de-backend/src/`.

1. **Migration 0077** (`infrastructure/postgres/migrations/0077_loan_allocation_outside_letting.ts`) as "Migration 0077" above: `loan_allocation.use` (`LETTING` default, a constant: no rewrite, no backfill), `property_reference_id` nullable, CHECKs `loan_allocation_use`, `loan_allocation_use_property`, `loan_allocation_outside_letting_no_acquisition`, the partial unique index `loan_allocation_outside_letting_once`; `loan_allocation_set.use_evidence` with CHECK `loan_allocation_set_use_evidence` (by the new IMMUTABLE `loan_allocation_set_texts_valid`: each text 1–500 characters after trimming and at most 500 as stored, no `NULL` element); `loan_allocation_set_frozen` with `use_evidence` in both tuples; `loan_allocation_complete` with the sum over every row unchanged and, in the same deferred check, `OUTSIDE_LETTING_NOT_ALLOWED_FOR_BASIS`, `OUTSIDE_LETTING_ONLY` (no `LETTING` row) and `USE_EVIDENCE_REQUIRED`. The bodies of 0026's two functions are kept as constants and restored verbatim by `down` (the test compares the definitions with a schema migrated to 0076). `down` is refused (`check_violation`) while a part or any `use_evidence` exists. The seven hand-run down chains of the test suite roll back 0077 first.
2. **Domain:** `domains/financing/allocation.ts` (`OutsideLetting`, `setShares`, the request's `outsideLetting`/`useEvidence`, the fingerprint appending both only when present, `PropertyLoan.outsideLettingShare`); `domains/financing/debt.ts` (`OUTSIDE_LETTING_KEY = '#OUTSIDE_LETTING'`, which sorts before every lowercase uuid; `distributeSet` hands `largestRemainder` the entries and, only with a part, the part; `distribute` stays the entries-only form for sets without one; `debtOfSet` and `paymentsInYear` answer `outsideLetting` beside `items`); `domains/taxation/loan-interest-periods.ts` (`w_O` per day, `sumsToOne(setShares(set))`, one `distributeSet` per split); `domains/taxation/tax-year-loan-interest.ts` (`loanAllocation.outsideLetting`, `segments[].outsideLettingShare`, `outsideLettingDetails`); `domains/taxation/tax-year-view.ts` (the informative year flag `LOAN_INTEREST_OUTSIDE_LETTING`, not in `OPEN_YEAR_FLAGS`); `attribution-history.ts`'s `concerns` reads `setShares` as well. The set's domain type carries the two fields as optional (`?: … | null`), so the hand-built sets of the existing tests stay as they are; the repository always answers both (`null` without).
3. **API:** `api/loan-allocations.ts` (`outsideLetting: { share }` strict, `0/d`, `d/d` and `n > d` `OUT_OF_RANGE`; `useEvidence` 1–10 trimmed texts of 1–500; `NOT_ALLOWED_FOR_BASIS` at `outsideLetting` on `PURCHASE_PRICE`; `REQUIRED` at `useEvidence` with the part; `SHARE_SUM_NOT_ONE` over the entries and the part; the DTO with `outsideLetting` and `useEvidence` after `allocations`; `outsideLettingShare` on the property's Loans); `api/loan-debt.ts` (`outsideLetting` beside `items` on both per-property reads); `api/tax-years.ts` (the item's `outsideLetting` and the segments' `outsideLettingShare`). No route changes; `docs/development/api-inventory.md` unchanged (the generator's check passes). The export (§58S) uses the set's DTO, so it gains the two fields; `exportFormatVersion` stays `1`.
4. **Repository** (`infrastructure/postgres/loan-allocation-repository.ts`): the part written as one row after the entries (`position` = number of entries); the read maps `LETTING` rows to `allocations` and the `OUTSIDE_LETTING` row to `outsideLetting`; the CREATED AuditRecord gains `outsideLetting` and `useEvidence` only when present; a stored idempotency result without the two keys (written before 0077) replays with `null`.
5. **Docs:** ADR-038 "Addendum (2026-11-07)", BR-FIN-008 amended, data-model §23, `beratungsfragen.md` §8 (what the software does now) and §9 (new: nachträgliche Schuldzinsen, decision 4). `docs/development/ui-guide.md` is not touched.
6. **Tests:** `domains/financing/outside-letting.test.ts` (the example, the tie, negative totals, a property test over 2,000 seeded sets of 1–50 entries with `d ≤ 10000` and a part in about half against an independent reference, the input of `largestRemainder` for a set without a part, `setShares`, Financing's figures, the fingerprint's fixed vector); `domains/taxation/tax-year-loan-outside-letting.test.ts` (one, two and no segments with a part, April by day, the views at both levels, the item, the flag and its level, an `INFLOW` subtracted, a split all outside letting `ELSEWHERE`, the unusable set, the candidates, §58G's `partOn` and part change, §59E with P's part only); `api/loan-allocations-outside.test.ts`; `infrastructure/postgres/loan-outside-letting-schema.test.ts` (each rule with its counter-check, the frozen list, the down); `infrastructure/postgres/loan-outside-letting-repository.test.ts` (write and read, the AuditRecords, `loansOf`, idempotency with the part and an old key, the batch with its Realm filter on the statement, Financing, Realm isolation); `tax-year-loan-outside-letting.e2e.test.ts` (the example through the HTTP API at both levels, Financing, the sets, the export, the refusals, §58G by a set recorded after the year end, Realm isolation, no cash mutated); `loan-outside-letting-unchanged.e2e.test.ts` (below). ACC7 and ACC8 are unchanged and green.
7. **The unchanged fixture** (`loan-outside-letting-unchanged.e2e.test.ts`, `loan-outside-letting-golden/before-0077.json`): a fixture of every existing kind (one entry without a schedule, three thirds with the odd cent and a day before the first set, a period over a set change, a multi-entry `PURCHASE_PRICE` set, a `VOID` set, a set recorded after the year end so a part change and its fingerprint appear, an idempotent create) read through the HTTP API: the views of 2027 and 2028 of three PropertyReferences at both levels, `remaining-debt` and `payments` per property of four Loans, the sets, the property's Loans, the JSON export, the Kassenbuch CSV, the stored idempotency fingerprint, every table's row count and the sum of each numeric column. The record was written by the same file **on main 9284f29** (the code and schema before 0077) and is compared after 0077 once the new keys are removed where they are `null` (more than 50 of them are counted, so they are answered). Ids are replaced by names, instants and `computedOn` by markers; the §58E/§58G fingerprints hash the run's random ids (two runs on main differ), so they are named by first occurrence like the ids: their inputs (P, year, audit record, kind, items with states and parts) are compared, and `attribution-parts.ts` is unchanged.
8. **Deviations from "Tests the implementation needs":** §59E's case (a `CAPITALIZED` split with a part outside letting enters P's basis with P's part only) is tested in the domain test through `capitalizedSourcesOf` and the view, not through the HTTP API (the e2e would need a construction-period record and an AfA asset; the path is the same `loanInterestOf`). A split all outside letting cannot be written (rule 2, the API and 0077 refuse it), so its `ELSEWHERE` is shown on a hand-built set in the domain test. `"0/d"` is answered `OUT_OF_RANGE` as this section says, although §26.1's parser calls it `INVALID_FORMAT`. The fingerprints of the unchanged fixture are compared through their inputs (item 7).

**Mutations** (each applied alone to the committed code, the seven new test files run, the file restored with `git checkout` and its SHA-256 compared):

| # | Mutation | Result | Red in |
|---|---|---|---|
| M1 | the part left out of distribute (weights below one) | red (21 tests) | domain F, domain T, repository, e2e |
| M2 | the outside key sorted after the PropertyReferences | red (3 tests) | domain F, domain T |
| M3 | the part outside letting added to P part | red (7 tests) | domain T, e2e |
| M4 | w_O from the booking date set instead of per day | red (8 tests) | domain T, e2e |
| M5 | sumsToOne without the part | red (16 tests) | domain T, e2e |
| M6 | an outside key of weight 0 added for every set | red (1 test) | domain F |
| M7 | the flag made open | red (2 tests) | domain T, e2e |
| M8a | the flag not raised | red (6 tests) | domain T, e2e |
| M8b | interestTotal over the whole splits | red (4 tests) | domain T, e2e |
| M9 | loan_allocation_use_property dropped | red (2 tests) | schema |
| M10 | the partial unique index dropped | red (2 tests) | schema |
| M11 | use_evidence missing from the frozen column list | red (2 tests) | schema |
| M12 | the evidence check with the part dropped | red (1 test) | schema |
| M13 | the at-least-one-LETTING check dropped | red (1 test) | schema |
| M14 | NOT_ALLOWED_FOR_BASIS for PURCHASE_PRICE dropped at the API | red (2 tests) | API, e2e |
| M15 | Financing outsideLetting folded into items | red (2 tests) | domain F, e2e |
| M16 | the fingerprint appending nulls for an old body | red (3 tests) | domain F, repository, unchanged |
| M17 | the Realm filter dropped from the batched set read | red (3 tests) | repository, §58D plans |
| M18 | down not refusing with a part | red (1 test) | schema |
| M19 | loan_allocation_use dropped | red (2 tests) | schema |
| M20 | loan_allocation_outside_letting_no_acquisition dropped | red (2 tests) | schema |
| M21 | OUTSIDE_LETTING_NOT_ALLOWED_FOR_BASIS dropped in the deferred check | red (1 test) | schema |
| M22 | loan_allocation_set_use_evidence dropped | red (1 test) | schema |
| M23 | REQUIRED useEvidence with the part dropped at the API | red (2 tests) | API, e2e |
| M24 | the API sum without the part | red (4 tests) | API, e2e |
| M25 | 1/1 accepted as the part at the API | red (2 tests) | API, e2e |
| M26 | the CREATED record without the part | red (1 test) | repository |
| M27 | the item outsideLetting null in the view | red (9 tests) | domain T, e2e |

Test files: domain F = `domains/financing/outside-letting.test.ts`, domain T = `domains/taxation/tax-year-loan-outside-letting.test.ts`, API = `api/loan-allocations-outside.test.ts`, schema = `infrastructure/postgres/loan-outside-letting-schema.test.ts`, repository = `infrastructure/postgres/loan-outside-letting-repository.test.ts`, e2e = `tax-year-loan-outside-letting.e2e.test.ts`, unchanged = `loan-outside-letting-unchanged.e2e.test.ts`, §58D plans = `infrastructure/postgres/tax-year-loan-interest-repository.test.ts`. M1–M18 are the section's; M19–M27 cover the further guards (every new CHECK and rule of the deferred check, the API's evidence, sum and range, the AuditRecord, the item). **M6** is equivalent by behaviour (the proof in "Effect on existing sets", item 2) and is killed by the assertion on `largestRemainder`'s input. **M17** is equivalent by behaviour too (0026's composite keys keep another Realm's set from naming the Loan): only the assertions on the statement turn red, as §58D's equivalent mutant.

### Release note

*A Loan whose funds are partly used outside letting (privately, or for another kind of income) can now say so: an allocation set may carry one part outside letting, beside its properties, with evidence of the use. The properties' shares and that part sum to exactly 1/1. The interest of that part enters no tax-year view, no owner's figure and no AfA basis; it is shown on each interest item and as an informative note of the year. Remaining debt and payments per property show the part beside the properties. Existing sets and every figure computed from them are unchanged; productive AfA recording stays disabled, and the part is the user's statement, not a confirmation by the tax advisor.*

### Open questions (decided)

**All 13 decided as proposed.** Verbatim (Entscheidung des Projektinhabers, 2026-11-07):

> **§58V, VC-X-43: alle 13 wie vorgeschlagen.**
>
> 1. Der Anteil außerhalb der Vermietung je Set, mit Beleg; seine Zinsen sind keine Werbungskosten eines Objekts.
> 2. Eine Entry-Zeile mit `use = 'OUTSIDE_LETTING'` ohne PropertyReference; die Summe `1/1` bleibt eine Prüfung an einer Stelle.
> 3. `PURCHASE_PRICE` mit Anteil außerhalb abgelehnt; ein gemischtes Darlehen ist ein `MANUAL`-Set.
> 4. Mindestens eine PropertyReference, Anteil kleiner als `1/1`. Der Fall „Vermietung endet, Darlehen läuft weiter“ kommt als Frage zu nachträglichen Schuldzinsen in die Beratungsfragen, nicht als leichter Weg in die API.
> 5. `useEvidence` Pflicht mit Anteil außerhalb, sonst optional.
> 6. Auf dem Posten und als informatives Jahresflag `LOAN_INTEREST_OUTSIDE_LETTING`; der Zins ist erklärt, nichts fehlt, also nichts offen.
> 7. Bei Gleichstand der Reste zuerst der Anteil außerhalb; kein Objekt bekommt einen Cent zu viel.
> 8. `outsideLetting` neben `items`, `items` bleiben Objekte.
> 9. DE verändert kein Set von selbst; die Frage nach Tilgung und Anteilsänderung geht in `beratungsfragen.md` §8.
> 10. Nachtrag zu ADR-038, kein neuer ADR: die eine Basis bleibt und gilt einheitlich, die 100 % umfassen jetzt einen Anteil außerhalb. Das ist eine Ergänzung nach der Amendment-Regel, keine neue Basis.
> 11. `exportFormatVersion` bleibt `1`, additiv.
> 12. Ein Anteil, keine Arten; andere Einkunftsarten sind nicht DEs Sache.
> 13. Ein PR nach diesen Antworten, Migration 0077, eigener E2E-Test, ACC7 und ACC8 unverändert.

The questions as they were put (each answered by the proposal it names):

1. **The reading of question 21.** **Proposal:** „nicht einkünfterelevante Mittel getrennt“ means a part of the Loan's allocation outside letting, recorded by the user with evidence, whose interest is no Werbungskosten of any PropertyReference. **Alternatives:** (a) a share on the Loan itself (not per set), fixed for the Loan's life; (b) nothing in DE: such Loans are recorded only with their letting part (the user splits the cash by hand), which loses the identity of the Loan's payments.
2. **The storage.** **Proposal:** an entry row with `use = 'OUTSIDE_LETTING'` and no PropertyReference (0077 above): 0026's exact sum keeps counting every row, so the invariant `1/1` stays one check in one place. **Alternatives:** (a) two columns on `loan_allocation_set` (`outside_letting_numerator`, `_denominator`), with the sum trigger amended to add them (no nullable `property_reference_id`, but the sum then reads two tables); (b) two kinds of part, `PRIVATE` and `OTHER_INCOME` (DE accounts for neither; only worth it if a later export to another income needs the split).
3. **`PURCHASE_PRICE` with a part outside letting.** **Proposal:** refused (`400 NOT_ALLOWED_FOR_BASIS`); a mixed Loan is a `MANUAL` set. **Alternative:** the price key over the properties scaled by `1 − outsideLetting.share`, then still flagged `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` (more code, a key the review calls sachgerecht only „bei einheitlicher Finanzierung“).
4. **A set wholly outside letting.** **Proposal:** refused: at least one PropertyReference, `outsideLetting.share < 1`. **Alternative:** allowed (`1/1` outside letting), for a Loan whose letting use ended while the Loan runs on; its interest from then is in no view. Whether interest after the end of letting can still be Werbungskosten (nachträgliche Schuldzinsen) is **VERIFY** and would argue against making that easy.
5. **The evidence.** **Proposal:** `useEvidence` (1–10 references) required with a part outside letting, optional otherwise. **Alternatives:** (a) required on every new set (question 21: „Bezeichnung/Sicherheit genügt nicht“ applies to any allocation; but it would refuse sets that are complete today); (b) optional always, with an informative item flag when a set with more than one part has none.
6. **Where the part is listed.** **Proposal:** on each attributed item (`loanAllocation.outsideLetting`) and as the informative year flag `LOAN_INTEREST_OUTSIDE_LETTING` in each view naming the set. **Alternatives:** (a) on the item only; (b) the flag **open** until a confirmation (as `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`), so no year with such a Loan is final before the advisor confirmed the part; (c) a Realm-wide list of interest outside letting (a new read; not proposed).
7. **The rounding cent.** **Proposal:** on a tie of remainders, the part outside letting first (no property's interest overstated by a cent). **Alternative:** the part outside letting last (after every `propertyReferenceId`), or by its remainder like any key with an arbitrary fixed id.
8. **Financing's reads.** **Proposal:** `outsideLetting` beside `items`, `items` unchanged. **Alternative:** an item with `propertyReferenceId: null` (one list that sums, but a breaking shape for every client that reads `items` as properties).
9. **A change of the part over time (VERIFY).** **Proposal:** DE never changes a set by itself; the user appends a new set from the day the use changes, with evidence. **Question for the advisor** (`beratungsfragen.md` §8, new): do repayments of a mixed Loan reduce the parts in proportion, or may they be assigned to the part outside letting first, and what changes the shares (a repayment, a sale of what was bought, a refinancing)? **Alternative:** a derived share that follows repayments automatically (not proposed: DE would then invent the use).
10. **ADR-038 and BR-FIN-008.** ADR-038 says the allocations of a Loan „sum to 100%“ over `PropertyReference`s and that „a materially different basis requires a superseding ADR“. **Proposal:** an addendum to ADR-038 (the one basis stays, applied uniformly to principal, interest and remaining debt; 100 % now includes one part outside letting) and BR-FIN-008 amended, in the implementation PR. **Alternative:** a superseding ADR (the next free number) that names the part as a new basis.
11. **The export (§58S).** **Proposal:** `exportFormatVersion` stays `1`: the set's DTO gains two fields, additively, and the export is the single-read DTO field for field. **Alternative:** `2`, so a reader of version 1 notices the part outside letting.
12. **Interest on funds used for another kind of income (VERIFY).** **Proposal:** out of DE's scope; the part is listed, never attributed to that income, and the release note says so. **Alternative:** two kinds (question 2 (b)) so a later export can hand the other income's interest over. Whether that interest is that income's expense (e.g. Kapitalvermögen with its own deduction limits) is the advisor's, not DE's.
13. **Order and scope of the implementation.** **Proposal:** one PR after the owner's answers: migration 0077 (or the next free number), §41.3/§41.6/§58D/§58L changes, the before/after fixture, its own e2e test; ACC7 and ACC8 unchanged (no part outside letting in them); `docs/development/ui-guide.md` later, in its own change. **Alternative:** two PRs, Financing first (the set and §41.6), the tax-year view second (a window in which a set with the part is refused by the view as `ALLOCATION_SUM_NOT_ONE`, so nothing is silently attributed).

### Note of 2026-12-28: the price key confirmed in general; a new set from the day of a change (H7; no change)

The tax research of 2026-12-28 (S-H7, confirmed orally by the Kanzlei for the original version with checksum `946b0d5e…fb28`, laut Projektinhaber; `docs/germany/steuerrecherche-2026-12-28-abgleich.md`) confirms the allocation by purchase prices when the Loan demonstrably financed exactly those prices, and proportional repayment of a single fixed loan. Decided (Entscheidung des Projektinhabers, 2026-12-28, Punkt 11): no change; `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` becomes informative per set by its confirmation, as today. **On a sale, a refinancing (Umschuldung), a new disbursement or a change of use, the user records a new set from the day of the change** („bei Verkauf, Umschuldung, neuer Auszahlung oder Nutzungswechsel neuer Satz ab dem Tag der Änderung“); with unchanged financing no yearly repetition. The allocation after the sale of one property stays a case for the Kanzlei (S-H7c, Einzelfall).

---

## Amendment of 2026-12-22: a Loan after the end of letting (VC-X-115, implemented: migration 0085)

**Status:** **implemented** (VC-X-115; below, "As implemented (VC-X-115)"), specified and decided 2026-12-22. The basis and the eight open questions are the project owner's decisions of 2026-12-22 (below, "Open questions (decided)" and "Decided"); questions 4, 6 and 7 were decided with changes, worked into the rules. The code PR (migration, review, proposal read) needs its own go of the project owner. Productive AfA recording stays **disabled**, stage 3 stays locked, no rule version, pin or switch moves: Loan interest is no rule of `domains/taxation/rules/` or `domains/depreciation/rules/`.

**Why:** the tax research of 2026-12-22 (F2, F3), **mündlich bestätigt durch den Steuerberater zum Dokument mit Prüfsumme `36ed073f…05f4`, laut Projektinhaber am 22.12.2026** ([`steuerrecherche-2026-12-22-abgleich.md`](../../germany/steuerrecherche-2026-12-22-abgleich.md), S-F2 and S-F3). After a sale, interest on the part of the debt the proceeds could not repay can stay deductible (nachträgliche Schuldzinsen); a part the proceeds could have repaid ends the deduction at the former property; after the final move to self-use there is no further deduction (BFH IX R 45/13, IX R 40/14, IX R 4/17; BMF 27.07.2015, BStBl I S. 581, Abschnitt 1.1). The ratio is a single case. So DE must be able to show 0 %, a partial deduction and 100 % after the end of letting, and must not carry on silently with the set from before.

**What it amends:** §58V rule 2 and open question 4 (a set wholly outside letting, decided 2026-11-07 as refused, is lifted), rule 4 (the evidence, three levels), rule 9 (when a new set is recorded), migration 0077's deferred check `loan_allocation_complete` (a new migration), §41.1's single read of a Loan (the review), §58D and §58L (an open year flag in the sold property's views; who receives P's part of the days from the end of letting, rule 10), §41.3's reads (the self-use marking, rule 3). `beratungsfragen.md` § 9 points here.

**Unchanged guarantees:** every figure of every existing set until the end of letting; DE never writes a set by itself (§58V rule 9, decided 2026-11-07); a set is appended, never edited; the part outside letting is no figure of any view (§58V rule 6); Realm isolation; `docs/development/ui-guide.md` is not touched by this spec.

### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-22 (the whole text is in [`steuerrecherche-2026-12-22-abgleich.md`](../../germany/steuerrecherche-2026-12-22-abgleich.md), section 3):

> **2. F2 (§ 8, VC-X-43): Trifft zu für die unveränderte Quote**
>
> - Entscheidung: keine Rechenänderung, **kein Hinweis** auf eine mögliche vorrangige Privattilgung. §58V bekommt einen Satz: Ein neuer Satz ist nur bei geänderter Kreditstruktur (getrennte Teilkredite, Kontokorrent, Umschuldung) oder bei belegter neuer Mittelverwendung zu erfassen, mit Wirksamkeitsdatum und Beleg. Die Belegliste zu §58V nennt die drei Nachweisstufen aus F2c.
>
> **3. F3 (§ 9, VC-X-43): Einzelfall, DE muss 0 %, Teilabzug und 100 % darstellen können**
>
> 1. **Satz ganz außerhalb der Vermietung zulassen.** Die Entscheidung vom 07.11.2026 (§58V Frage 4) wird aufgehoben: Ein Satz darf 0 % Vermietung und 1/1 außerhalb tragen, **nur** ab einem Wirksamkeitsdatum nicht vor dem Ende der Vermietung des bisher zugeordneten Objekts (Verkauf: wirtschaftlicher Übergang; Selbstnutzung: Datum der Aufgabe), mit Belegverweis. Der bisherige Satz bleibt als Geschichte. Migration für den CHECK aus 0077.
> 2. **Vermietungsende als Prüfanlass.** Endet die Vermietung eines Objekts, dem ein Darlehenssatz Anteile zuordnet (Verkauf des gesamten Anteils nach §25/§26), setzt DE am Darlehen einen **offenen** Hinweis (Code-Name im Spec-PR vorschlagen, etwa `LOAN_LETTING_ENDED_REVIEW`): „Vermietung des finanzierten Objekts beendet; Satz ab dem Vermietungsende prüfen (Erlösverwendung, Ablösbarkeit).“ Offen, bis ein neuer Satz mit Wirksamkeitsdatum ab dem Vermietungsende erfasst ist. Kein stillschweigendes Weiterrechnen mit 100 %, kein Abbruch: die Jahre ab dem Vermietungsende am Darlehen `PROVISIONAL`, nicht `final`.
> 3. **Ein Vorschlag, keine Entscheidung.** Kennt DE Restschuld zum Vermietungsende (Konditionen und Zahlungen, §41–§44) und einsetzbaren Erlös (Eingabe am Hinweis oder aus dem Veräußerungsdatensatz, wenn er einen Preis trägt), zeigt der Hinweis: nicht ablösbare Schuld = max(0, Restschuld − einsetzbarer Erlös); Zinsquote = nicht ablösbare Schuld / tatsächlich weiter verzinste Schuld, höchstens 100 %; bei vollständiger Ablösung keine Quote. Der Nutzer erfasst den Satz, DE schreibt ihn nicht selbst. Fehlt eine Größe, nur der Hinweis ohne Zahl.
> 4. **Zinszeiträume** über das Vermietungsende hinweg: Tagesabgrenzung nach §58L, kein neuer Rechenweg.
> 5. **Selbstnutzung** als Vermietungsende: im Spec-PR als offene Frage (eigene Angabe „Selbstnutzung ab“ oder nur über den 0 %-Satz). Mein Vorschlag: zunächst nur über den Satz, eigene Angabe erst bei echtem Fall.
>
> **5. Reihenfolge** […] 2. **Spec-PR §58V** (F3 Punkte 1–5, F2-Satz), Entwurf mit offenen Fragen. Go zum Start hiermit, Merge nach Entscheidung der Fragen und „Gut zum Merge“. 3. **Code-PR §58V** mit Migration und offenem Hinweis. Eigenes Go nach dem Spec-Merge.

### As the code stands (main 3d087fb; paths relative to `services/de-backend/src/`)

- **A set wholly outside letting is refused three times:** the API (`api/loan-allocations.ts:34-48`, `outsideShare`: `0/d` and `d/d` are `OUT_OF_RANGE`; `allocations` `.min(1)` at `:59`); the domain type (`domains/financing/allocation.ts:35`, `0 < share < 1`); the database (`infrastructure/postgres/migrations/0077_loan_allocation_outside_letting.ts:144-145`, `loan_allocation_complete` raises `OUTSIDE_LETTING_ONLY` when a set has no `LETTING` row).
- **DE knows a sale, not "letting":** an owner's tenure of a PropertyReference ends by §26.2's ownership change (the Ownership closed on `effectiveDate − 1`), and the buyer's Acquisition (§27) carries the `economicTransferDate` and a price. DE has no fact "letting ended" and no fact "self-use from".
- **The Loan's borrowers** are Parties (§41.1 `borrowerPartyIds`); a set names PropertyReferences, not owners. Nothing compares a set with the borrowers' tenure.
- **After a sale, today:** the set before the sale still covers every later day (§41.3: a set holds until the next one). A split of interest after the sale is attributed to the sold PropertyReference P by that set (§58L) and goes to **P's owners on the booking date** (§58D decision 3), that is to the buyer or, where the buyer is not recorded, to `NOT_OWNED`; the seller who still pays the interest receives nothing of it in P's view. Nothing in the view says so, and the year can be final.

### The rule

1. **When a new set is recorded (rule 9, amended; decided 2026-12-22, F2).** A new set is recorded only on a changed credit structure (separate partial loans, a Kontokorrent, a refinancing) or a documented new use of the funds, with its effective date (`validFrom`) and its evidence (`useEvidence`). A repayment of a uniform fixed-rate loan reduces the parts in proportion (BFH IX R 21/91) and is no reason for a new set. DE shows **no** hint on a possible priority repayment of the part outside letting.
2. **The evidence, three levels (rule 4, amended; decided 2026-12-22, F2c).** The UI's help text for `useEvidence` names them; the API does not check them (free text, documents not persons, unchanged):
   - a direct payment by the bank: the contracts and the payout documents with amounts and recipients;
   - a payout to an own account: also the outgoing payments, any intermediate accounts and the purchase documents (a credit to an own account alone does not document the later use);
   - own funds on the same account: a forwarding on the same day and of the same amount is particularly good evidence (no general deadline); for a special repayment the Loan's account statement with its balance.
   After the end of letting, the evidence of F3d (the sale, the Loan, the remaining proceeds) applies; the help text of a set wholly or partly outside letting from the end of letting names it.
3. **A set wholly outside letting (rule 2 and open question 4 of 2026-11-07, amended; decided 2026-12-22, F3 point 1).** A `MANUAL` set may carry no PropertyReference and `outsideLetting: { share: "1/1" }`, **only** when:
   - its `validFrom` is not before the **end of letting** (rule 5) of every PropertyReference named by the set it follows (the `VALID` set covering `validFrom − 1`): else `422 LETTING_NOT_ENDED` with `details: { propertyReferenceId, lettingEndedOn }` (`lettingEndedOn` `null` where DE knows no end), **unless** the request states `lettingEnd: "SELF_USE"` (self-use, decided question 4): then no end of letting is derived or checked, the date of the self-use is the set's `validFrom`, and `useEvidence` is required as always;
   - `lettingEnd` (optional, only `"SELF_USE"`; any other text `400 INVALID_ENUM`, as every field with a fixed list since VC-X-117, api-design.md §90A; a value of another type `INVALID_FORMAT`) is accepted only on a set wholly outside letting (else `400 NOT_ALLOWED_FOR_SET`), is **stored on the set** (a new nullable column, the migration below) and **returned by every read of §41.3** (`lettingEnd: "SELF_USE"` or `null`; additive, `null` on every existing set), so the reason of a 0 % set stays visible beside its evidence (decided question 4: „Die Markierung wird am Satz gespeichert und in den Lesern von §41.3 zurückgegeben“). No review is derived for self-use;
   - the condition is checked in the appending transaction under the locks of rule 11;
   - it carries `useEvidence` (rule 4; `400 REQUIRED` as today);
   - a set wholly outside letting as the **first** set of a Loan is refused (`422 LETTING_NOT_ENDED`, `lettingEndedOn` `null`): a Loan never used for letting is not DE's (rule 1 of 2026-11-07).
   The earlier sets stay as history (§41.3: appended, never edited). Its interest is in no figure of any view (rule 6); a split wholly under it is `ELSEWHERE` in each view that reads it.
4. **A partial set from the end of letting** (F3 case B: e.g. P `"1/6"`, `outsideLetting` `"5/6"`) is today's rule 2, unchanged: it names P, the sold PropertyReference, so the letting-related part keeps being attributed to P (nachträgliche Schuldzinsen). Who receives that part in P's view after the sale is rule 10.
5. **The end of letting (decided questions 3 and 4).** For a Loan L and a PropertyReference P: `lettingEndedOn(L, P)` is the first day `E` on which **no borrower of L** holds a `VALID` Ownership of P, following a day on which at least one did, and on which a `VALID` set of L covering `E − 1` names P. It is a fact derived from §26's Ownerships, never stored. A borrower who keeps any share of P keeps P let (a partial sale is no end of letting; decided question 3). A Loan none of whose borrowers ever owned P has no end of letting for P (no review). Self-use is not derived; it is stated on the set (rule 3, decided question 4).
6. **The review `LOAN_LETTING_ENDED_REVIEW` (decided 2026-12-22, F3 point 2; the name decided question 1: a user's occasion to review, no open tax reading, so no `_TO_VERIFY`).** For each pair (L, P) with an end of letting `E`, DE derives an **open** review with the text „Vermietung des finanzierten Objekts beendet; Satz ab dem Vermietungsende prüfen (Erlösverwendung, Ablösbarkeit).“:
   - **resolved** when a `VALID` set of L has `validFrom = E` exactly (decided question 2), whatever it carries (0 %, partial, unchanged 100 %): the user has looked at the day and recorded what applies. Voiding that set reopens the review;
   - **on the Loan:** §41.1's single read `GET /loans/{loanId}` gains `reviews: [{ code, propertyReferenceId, lettingEndedOn, open, resolvedBySetId, proposal }]` (empty list without; `proposal` rule 7), ordered by `lettingEndedOn`, then `propertyReferenceId`;
   - **in the tax-year view of P** (§58C/§58D, both levels): an **open** year flag `LOAN_LETTING_ENDED_REVIEW` with `details: { loanId, lettingEndedOn, splitIds }` in each year with at least one counting split of L whose interest period has a day on or after `E`, while the review is open. An open flag holds the year open (`final` false): the years from the end of letting are provisional, as decided. The figures are still shown as the sets give them (no break, no 0.00 by assumption);
   - **not** in the views of the other PropertyReferences of the set (their part of the funds is unchanged by P's sale; decided question 2).
   - Nothing is stored: no table, no AuditRecord; the review appears and disappears with the Ownerships and sets it is derived from.
7. **The proposal of a ratio (decided 2026-12-22, F3 point 3; the inputs decided question 5).** On the review, read with the inputs: `GET /loans/{loanId}/reviews/letting-ended?propertyReferenceId=&usableProceeds=&asOf=` (new read, no write):
   - `remainingDebtAtEnd` = §41.6's `actual` remaining debt of L on `E − 1` (from terms and payments; `null` where §41.6 answers none);
   - `usableProceeds` = the user's input (Money ≥ 0); DE does not derive it from the buyer's price (net of costs, taxes, a prepayment fee and a direct payment by the buyer to the bank, which DE does not know; the price of the buyer's `CONFIRMED` Acquisition is shown beside it as `salePrice`, for information);
   - `notRepayableDebt` = max(0, `remainingDebtAtEnd` − `usableProceeds`);
   - `continuedDebt` = §41.6's `actual` remaining debt of L on `asOf`: the debt still bearing interest **right after the proceeds were used** (`asOf` ≥ `E`, default `E`; in Case A the user gives the day of the repayment from the proceeds). Never a later day by default: after F2a a regular repayment reduces both parts in the same proportion, so a denominator that falls with each regular rate while `notRepayableDebt` stays fixed on `E` would raise the ratio step by step up to the cap (Case B: 30,000 / 170,000 = 3/17 instead of 1/6). The ratio is a fraction of the debt on that one day and is not recomputed later;
   - `ratio` = `notRepayableDebt` / `continuedDebt`, at most `1/1`, as an exact reduced fraction; `null` when `notRepayableDebt` = 0 (fully repayable: no ratio) or `continuedDebt` = 0;
   - any input missing: `proposal: null` and the review without a number (decided).
   The ratio is shown, never applied: the user records the set (rule 3 or 4), DE writes nothing. The single read of the Loan (rule 6) carries `proposal: null` (it has no inputs).
8. **Interest periods across the end of letting (decided 2026-12-22, F3 point 4).** A set from `E` splits an interest period at `E` by §58L's day accrual (rule 5 of 2026-11-07): no new calculation.
9. **The informative flag `LOAN_INTEREST_OUTSIDE_LETTING`** (rule 6 of 2026-11-07) is also raised in P's view for a split wholly outside letting under a set from `E` that follows a set naming P: the interest is accounted for, and P's view says where it went.
10. **Who receives P's part of the days from the end of letting (decided question 6, differing from the proposal).** **Replaced (decided and implemented 2026-12-27, VC-X-146; the owner's decision of 2026-12-27 lifts the decision of 2026-12-22):** the days from `E` go to the borrowers among P's owners on `E − 1`, the days before `E` to the borrowers among the owners on the booking date (`taxation.md` §58D, „Amendment of 2026-12-27“, rule 5, "As implemented (VC-X-146)"). The text below is the rule as it was until then. For a split of L whose interest period has a day on or after `E`, P's part of the days from `E` (§58L's day accrual, rule 8) goes to **the owners of P on `E − 1`, by their shares on that day**: all of them, also co-owners without a Loan, not only the borrowers among them. P's part of the days before `E` is distributed as today (§58D decision 3: the owners on the booking date). Reason (the owner's words): §58D decision 3 distributes up to the sale to all owners on the booking date, also to co-owners without a Loan; a co-owner who keeps a share must lose nothing by the other's sale. What changes is only that the buyer, or `NOT_OWNED`, no longer receives anything of the seller's interest. Within the shares of `E − 1`, the cent rounding is §58D's largest remainder, ties by `partyId`. This applies only to a pair (L, P) with an end of letting `E` (rule 5): without one, and for self-use (no `E` is derived), §58D decision 3 is unchanged. It changes figures of existing sold PropertyReferences, intentionally (release note; "Effect on existing data").
11. **Where the end-of-letting condition is enforced (decided question 7, with the owner's condition).** In the API, in the transaction that appends the set: the Loan's row `FOR UPDATE` first (§41.3, as today); then the `VALID` Ownerships of every PropertyReference named by the set it follows, `FOR SHARE`, in a fixed order (by `propertyReferenceId`, then the Ownership's `id`), after the Loan's row and never before it; then the end of letting is derived from the rows so read. An ownership change (§26.2) or an Acquisition's alignment (§27) closes an Ownership with `FOR UPDATE`, which conflicts with `FOR SHARE`: either it commits first and the append sees the new end of letting, or it waits until the append commits. Neither writer takes the Loan's row, so the order Loan → Ownership cannot invert. The database's deferred trigger does not derive the tenure. **Addition (as implemented, Entscheidung des Projektinhabers, 2026-12-22):** between the Loan's row and the Ownerships, the rows of the named PropertyReferences are taken `FOR SHARE` (by id): a writer that only inserts a borrower's Ownership conflicts with no `FOR SHARE` on existing Ownership rows, but every Ownership writer, and 0019's `ownership_invariants` trigger, writes the PropertyReference row first, and none takes a Loan, so the order Loan → PropertyReference → Ownership cannot invert either.

### Example (synthetic, F3 of the research)

Loan L of borrower A, one PropertyReference P, set S1 `MANUAL` P `"1/1"`. A sells all of P; the buyer's transfer (Nutzen und Lasten) is 2028-04-01, so A's Ownership ends 2028-03-31 and `lettingEndedOn` = 2028-04-01. Remaining debt on 2028-03-31: 180,000.00. From 2028-04-01 the review is open on L and as a year flag in P's views of 2028 and later.

- **Case A** (proceeds 150,000.00 repaid on 2028-04-10; `continuedDebt` on that day 30,000.00): `notRepayableDebt` 30,000.00, `ratio` 30,000 / 30,000 = `1/1`. The user records S2 from 2028-04-01: P `"1/1"` (unchanged) with evidence; the review is resolved.
- **Case B** (proceeds 150,000.00 kept; `continuedDebt` 180,000.00): `notRepayableDebt` 30,000.00, `ratio` `1/6`. The user records S2 from 2028-04-01: P `"1/6"`, `outsideLetting` `"5/6"`. April's interest of 600.00 (30 days, all from `E`): P 100.00, outside letting 500.00.
- **Case C** (proceeds 200,000.00 kept): `notRepayableDebt` 0, `ratio` `null` („vollständig ablösbar“). The user records S2 from 2028-04-01 wholly outside letting (`outsideLetting` `"1/1"`); April's 600.00 is `ELSEWHERE` in P's view, listed by `LOAN_INTEREST_OUTSIDE_LETTING` (rule 9).
- **An interest period across `E`** (March 16 – April 15, 31 days, 450.00, Case B): 16 days under S1, 15 under S2: `w_P = 16/31 × 1 + 15/31 × 1/6 = 37/62`, `w_O = 15/31 × 5/6 = 25/62`. 45,000 cents × 37/62 = 26,854.84, × 25/62 = 18,145.16; the floors leave one cent, which goes to the larger remainder (P, 0.84): **P 268.55, outside letting 181.45**, together 450.00.

- **Rule 10, a co-owner without a Loan** (synthetic): P owned by A `1/2` (borrower of L) and B `1/2` (no Loan). A sells their half to C, transfer 2028-04-01; B keeps theirs. No borrower holds P from 2028-04-01, so `E` = 2028-04-01. In Case B, April's P part of 100.00 goes to the owners on 2028-03-31: A 50.00, B 50.00 (before this amendment: C 50.00, B 50.00). B's figure is unchanged; C receives nothing of A's interest.

### Migration (the next free number at implementation)

- `loan_allocation_complete` replaced: a set without a `LETTING` row is accepted when it has exactly one `OUTSIDE_LETTING` row of `1/1`, is `MANUAL` and carries `use_evidence`; every other check of 0077 unchanged (a set with no `LETTING` row and no `OUTSIDE_LETTING` row of `1/1` is still refused with `OUTSIDE_LETTING_ONLY`). The end-of-letting condition (rule 3) is checked by the API under the locks of rule 11; the database does not derive it (decided question 7).
- `loan_allocation_set.letting_end text NULL CHECK (letting_end IN ('SELF_USE'))` (rule 3, decided question 4), with a check that it is set only on a set wholly outside letting (in the replaced `loan_allocation_complete`, since the rows decide it); frozen like every other field of a set.
- `down`: refused while a set wholly outside letting exists; else the column dropped and 0077's function verbatim.
- No backfill, no new table.

### Effect on existing data

- **Sets:** none changes; none is wholly outside letting today.
- **Views:** a tax year of a sold PropertyReference that was final can become **not final**, by the new open year flag, where a Loan of the seller still names it after the transfer. This is the intended effect (decided: „Kein stillschweigendes Weiterrechnen mit 100 %“).
- **Figures (rule 10, intended):** in a sold PropertyReference's views, P's part of a seller's Loan interest for the days from `E` moves from the buyer (or `NOT_OWNED`) to the owners of P on `E − 1`. The release note says so.
- **Fingerprints:** §58E/§58G hash parts, not flags; a new flag changes no acknowledgement. The parts moved by rule 10 do change the fingerprints: those years show as changed since their acknowledgement (decided question 6).

### Tests the implementation needs

- **API, set wholly outside letting:** accepted from `E` and after; refused the day before `E` (`LETTING_NOT_ENDED` with the date), as a first set, without `useEvidence`, as `PURCHASE_PRICE`; refused when one of two named PropertyReferences is still let.
- **Self-use (rule 3):** `lettingEnd: "SELF_USE"` accepted without a derived end, stored, returned by each read of §41.3 (`null` on every other set, including the 0077 fixture's); refused on a set with a `LETTING` row (`NOT_ALLOWED_FOR_SET`), with another value (`INVALID_ENUM`); no review derived; the schema check refuses the column on a set that is not wholly outside letting, with a counter-check.
- **Locks (rule 11):** a concurrent ownership change closing the borrower's Ownership and a set append from `E`, both orders, under `READ COMMITTED` and `REPEATABLE READ`: the append either sees the end of letting or the change waits for the append (`pg_locks` shows the `FOR SHARE` on the Ownership rows while the append holds the Loan's row); never a set from `E` accepted on a tenure that ends only after it.
- **Schema past the repository:** the new `loan_allocation_complete` accepts a `1/1` outside row with evidence on `MANUAL`, refuses it without evidence, on `PURCHASE_PRICE`, with a second outside row, with a share below `1/1` and no `LETTING` row; counter-checks for each.
- **The review:** opens on the day after the borrowers' last tenure day; not on a partial sale; not when a non-borrower sells; resolved by a set from `E`, not by one from `E + 1`; reopened by voiding it; on §41.1's read and as the open year flag only in P's views, only in years with a split period from `E`; Realm isolation.
- **The proposal:** the three cases of the example; `ratio` capped at `1/1`; `null` on full repayment and on `continuedDebt` 0; missing input gives `proposal: null`; `asOf` before `E` is `400`; `asOf` defaults to `E`, and a regular repayment after the proceeds' repayment does not change the ratio of Case A or B (the 3/17 trap).
- **Day accrual:** the example's period across `E` to the cent.
- **Receivers (rule 10):** the co-owner example to the cent (A and B on `E − 1`, the buyer C and `NOT_OWNED` nothing for the days from `E`, the days before `E` to the owners on the booking date as today); a period across `E` split between the two distributions; no `E` (a borrower keeps a share) and self-use leave §58D decision 3 unchanged; the fingerprint of an acknowledged year moved by rule 10 shows as changed.
- **Unchanged:** the before/after fixture of 0077 answers identically (no sale in it); ACC7 and ACC8 unchanged.

### Mutations (each applied alone, each must turn a test red)

1. The end-of-letting check accepts `validFrom = E − 1`.
2. The review is resolved by a set from `E + 1`.
3. The year flag is informative instead of open.
4. `ratio` not capped at `1/1`.
5. `notRepayableDebt` without `max(0, …)`.
6. `asOf` defaults to the last booked payment instead of `E`.
7. The migration's function accepts an outside row of `1/1` without evidence.
8. Rule 10 distributes the days from `E` to the owners on the booking date (today's rule).
9. Rule 10 distributes the days from `E` only to the borrowers among the owners on `E − 1`.
10. The `FOR SHARE` on the Ownerships is left out (the lock test turns red).
11. `lettingEnd` is accepted but not stored, or not returned by a read of §41.3.

### Release note

„Endet die Vermietung eines finanzierten Objekts durch Verkauf, zeigt DE am Darlehen und im Steuerjahr des Objekts einen offenen Prüfhinweis; die Jahre ab dem Vermietungsende sind bis zur Prüfung vorläufig. Ein Darlehenssatz kann ab dem Vermietungsende oder ab einer Selbstnutzung ganz außerhalb der Vermietung liegen. DE schlägt eine Zinsquote vor, schreibt aber keinen Satz selbst. Geändert: Der Zinsanteil des verkauften Objekts ab dem Vermietungsende geht an die Eigentümer am Tag vor dem Übergang, nicht mehr an den Käufer; die Zahlen verkaufter Objekte ändern sich dadurch, die betroffenen Jahre erscheinen als geändert.“

### Open questions (decided)

1. **The name of the review.** **Proposal:** `LOAN_LETTING_ENDED_REVIEW` (the owner's suggestion), one code on the Loan's read and as the year flag. **Alternative:** two codes (`LOAN_LETTING_ENDED_REVIEW` on the Loan, `LOAN_INTEREST_AFTER_LETTING_TO_VERIFY` in the view), following the `…_TO_VERIFY` naming of open year flags.
2. **What resolves the review, and where it shows.** **Proposal:** a `VALID` set of L with `validFrom = E` exactly, whatever it carries; the year flag only in P's views. **Alternatives:** (a) any set from `E` on (`validFrom ≥ E`): the days between `E` and its `validFrom` would stay under the old set unreviewed; (b) the flag also in the views of the other PropertyReferences the split reaches.
3. **A partial sale.** **Proposal:** no end of letting while any borrower keeps a share of P (rule 5); a borrower who sells half of P records a new set if the use of the funds changes (rule 1). **Alternative:** a review also when the borrowers' summed share of P falls (more reviews, a ratio that DE cannot propose because the proceeds belong to part of P).
4. **Self-use as an end of letting** (the owner's open question 5). **Proposal** (the owner's suggestion „zunächst nur über den Satz“, with one addition of this spec): a set wholly outside letting is accepted without a derived end of letting when its `useEvidence` is given and the request states `lettingEnd: "SELF_USE"` (the addition: without it, rule 3 refuses as for a sale not yet recorded) (the date is the set's `validFrom`); no review is derived for self-use; an own statement „Selbstnutzung ab“ when a real case appears. **Alternative:** a statement „Selbstnutzung ab“ on the PropertyReference (a new field and route), from which the review is derived like a sale.
5. **The inputs of the proposal.** **Proposal:** `usableProceeds` only as the user's input on the read, nothing stored; the buyer's price shown, never used; `continuedDebt` on `asOf`, default `E` (the debt right after the proceeds were used, rule 7). **Alternatives:** (a) `usableProceeds` defaults to the buyer's price × the sold share (overstates the proceeds, so understates the deductible part, when costs, taxes or a direct payment to the bank apply); (b) the inputs stored on the review with an AuditRecord (a new table).
6. **Who receives P's part after the end of letting.** Today P's part goes to P's owners on the booking date (§58D decision 3), after the sale the buyer or `NOT_OWNED`; nachträgliche Schuldzinsen are the seller's. **Proposal:** for a split of L whose interest period has a day on or after `E`, P's part of the days from `E` goes to the borrowers among P's owners on `E − 1`, by their shares on that day (the part of the days before `E` as today); this changes figures of existing sold PropertyReferences and is stated in the release note. **Alternatives:** (a) unchanged (booking date), with the year flag saying so; (b) `NOT_OWNED` for the days from `E`, so no owner receives it until decided.
7. **Where the end-of-letting condition is enforced.** **Proposal:** the API, under the Loan's row lock in the appending transaction (the database cannot derive tenure cheaply in a deferred trigger). **Alternative:** a trigger that reads the Ownerships too (one more cross-table trigger; the lock order Loan before Ownership must be fixed for every writer).
8. **The backlog item.** **Proposal:** a new item VC-X-115 for this amendment (VC-X-43 is done); the code PR closes it. **Alternative:** reopen VC-X-43.

### Decided (Entscheidung des Projektinhabers, 2026-12-22)

> 1. Name: wie vorgeschlagen. Ein Code `LOAN_LETTING_ENDED_REVIEW` am Darlehen und als Jahres-Flag. Prüfanlass des Nutzers, keine offene Steuerlesart, deshalb kein `_TO_VERIFY`.
> 2. Auflösung und Ort: wie vorgeschlagen. Ein `VALID`-Satz mit `validFrom` genau `E`; das Jahres-Flag nur in den Ansichten von P.
> 3. Teilverkauf: wie vorgeschlagen. Kein Vermietungsende, solange ein Darlehensnehmer einen Anteil an P hält.
> 4. Selbstnutzung: wie vorgeschlagen, mit `lettingEnd: "SELF_USE"`. Ergänzung: Die Markierung wird am Satz gespeichert und in den Lesern von §41.3 zurückgegeben, nicht nur im Request entgegengenommen.
> 5. Eingaben des Vorschlags: wie vorgeschlagen. `usableProceeds` nur als Eingabe, nichts gespeichert; Kaufpreis nur angezeigt; `continuedDebt` am Tag `asOf`, Vorgabe `E`; der Quotient wird nicht später neu gerechnet.
> 6. Empfänger des Objektanteils nach dem Vermietungsende: **abweichend.** Der Anteil der Tage ab `E` geht an die Eigentümer von P am Tag `E − 1` nach ihren Anteilen an diesem Tag, nicht nur an die Darlehensnehmer darunter. Grund: §58D Entscheidung 3 verteilt bis zum Verkauf an alle Eigentümer am Buchungstag, auch an Miteigentümer ohne Darlehen. Ein Miteigentümer, der seinen Anteil behält, darf durch den Verkauf des anderen nichts verlieren. Korrigiert wird nur, dass Käufer oder `NOT_OWNED` nichts mehr vom Zins des Verkäufers bekommen. Zahlen verkaufter Objekte ändern sich gewollt, Release-Notiz; Fingerprints zeigen die Jahre als geändert.
> 7. Durchsetzung: wie vorgeschlagen in der API unter der Zeilensperre des Darlehens. Auflage: Die Spec benennt die Sperren auf den Ownerships der genannten PropertyReferences beim Anfügen (etwa `FOR SHARE` in fester Reihenfolge nach der Darlehenszeile), sonst ist der Test mit beiden Reihenfolgen nicht aussagekräftig.
> 8. Backlog: wie vorgeschlagen, neue Zeile VC-X-115; der Code-PR schließt sie.
>
> Merge nach Einarbeitung von 4, 6, 7 und „Gut zum Merge“ auf dem neuen Stand. Go für den Code-PR §58V gibt es danach einzeln.

Per question: 1, 2, 3, 5 and 8 **as proposed**. 4 **as proposed with the addition**: the marking is stored on the set and returned by §41.3's reads (rule 3, the migration, tests, mutation 11). 6 **differs**: the owners of P on `E − 1`, all of them (rule 10, the example of a co-owner, "Effect on existing data", release note, mutations 8 and 9). 7 **as proposed with the condition**: the locks are named (rule 11, the lock test, mutation 10).

### As implemented (VC-X-115)

1. **Migration 0085** (`0085_loan_allocation_letting_end.ts`; 0085 verified free on main and on every remote branch): `loan_allocation_set.letting_end text NULL` with CHECK `letting_end IN ('SELF_USE')`; 0077's `loan_allocation_set_frozen` and `loan_allocation_complete` replaced by exact text replacements of 0077's (the migration refuses to load when a passage is not found exactly once): `letting_end` frozen, a `MANUAL` set with exactly one `OUTSIDE_LETTING` row of `1/1` and `use_evidence` accepted, `letting_end` only on such a set. `down` refuses while any set wholly outside letting exists (also `VOID`), else restores 0077's functions verbatim and drops the column. No backfill.
2. **The set wholly outside letting (rule 3):** a separate body schema, read only for a body with `allocations: []` and a valid `d/d` part, so every other body answers byte for byte as before (checked by a request dump before and after). `lettingEnd` other than `"SELF_USE"` is `400 INVALID_ENUM` (a new code: `z.enum` answers `INVALID_FORMAT` elsewhere; the spec names `INVALID_ENUM`; since VC-X-117, api-design.md §90A, every field with a fixed list of texts answers so, and `lettingEnd` is no longer the only one), a value of another type `INVALID_FORMAT`; on a set naming a PropertyReference `400 NOT_ALLOWED_FOR_SET`. A first set wholly outside letting is `422 LETTING_NOT_ENDED` with both details `null`, also with `SELF_USE`. A set wholly outside letting may follow another one (it names nothing). A borrower who holds P again on `validFrom` is refused; `lettingEndedOn` is then the first end after `validFrom`, or `null`. `lettingEnd` is returned by every read of §41.3 (also the property-loans read, where it is always `null`).
3. **Locks (rule 11), with one addition** (accepted by the project owner on 2026-12-22 and added to rule 11): the Loan's row `FOR UPDATE`, then **the named PropertyReference rows `FOR SHARE`** (by id), then the `VALID` Ownerships `FOR SHARE` (by `propertyReferenceId`, then `id`). **Deviation (until 2026-12-22, now part of rule 11):** rule 11 as first specified did not name the PropertyReference lock. Without it a writer that only *inserts* a borrower's Ownership (nothing to close) does not conflict with the Ownerships' `FOR SHARE`, so a re-acquisition at the same moment could pass the check. Every Ownership writer (create, close, void, §26.2's change, §58Q's alignment, and 0019's `ownership_invariants` trigger on every insert or update) writes the PropertyReference row before locking an Ownership, and none of them locks a Loan, so the order Loan → PropertyReference → Ownership has no cycle. Lock tests (`loan-allocation-letting-end-locks.test.ts`): the closing writer in both orders under `READ COMMITTED` and `REPEATABLE READ` (`pg_locks` shows the row locks and the writer waiting on the append), and the insert-only writer in both orders; leaving out either lock turns them red.
4. **The review (rule 6)** is derived by `lettingEndedReviews` (`domains/financing/letting-ended-review.ts`) from the borrowers, the sets and P's Ownerships; nothing is stored. Only §41.1's single read carries `reviews` (the export compares without it); each from its own read-only snapshot. **Limit:** the review, the year flag and the proposal read know only the **first** end of letting of a pair (L, P) (`lettingEndedOn` takes the first of `lettingEndsOf`). A borrower who buys P back and sells it again gets no review for the second end; the append's check (rule 3, `checkLettingEnded`) does see every end. Documented as a limit (Entscheidung des Projektinhabers, 2026-12-22), not built.
5. **The proposal read (rule 7):** `GET /loans/{loanId}/reviews/letting-ended` (188 routes). `usableProceeds` a EUR decimal string (the money codes, `NEGATIVE_AMOUNT`); `asOf` before `E` is `400` with the new code `BEFORE_LETTING_END` (checked also without proceeds); a PropertyReference without an end of letting for the Loan, or a Loan of another Realm, `404 NOT_FOUND`. Answer: `{ loanId, code, propertyReferenceId, lettingEndedOn, open, resolvedBySetId, remainingDebtAtEnd, salePrice, proposal: { asOf, usableProceeds, notRepayableDebt, continuedDebt, ratio } | null }`; `proposal` `null` without `usableProceeds` or without a §41.6 figure; `ratio` also `null` when `continuedDebt` is below 0. `salePrice` is the summed price of the `CONFIRMED` Acquisitions of P whose `economicTransferDate` (else `contractDate`) is `E` and whose sellers include a borrower. §41.6's figures come from its own inputs (`inputsIn`), unchanged.
6. **The year flag (rule 6) and rule 9:** one open `LOAN_LETTING_ENDED_REVIEW` per Loan in P's views (ordered by `loanId`), in a year with a split whose period ends on or after `E` (without a period: booked on or after `E`), counting splits of every case (attributed, elsewhere, not attributed). Rule 9's flag where every segment's set is wholly outside letting and starts on or after `E`. Self-use derives no `E` and raises neither.
7. **Receivers (rule 10)** (`domains/taxation/loan-letting-end.ts`): P's cents of a split split before and from `E` by the day-accrual weights (largest remainder, a tie to the days before `E`), each part shared out over its own owners by §58D in full (largest remainder; on a tie the larger share first, then `partyId`, as P7-D7 decided; rule 10's „ties by `partyId`“ means this order). A side with 0 cents names nobody (no `NOT_OWNED` 0.00, no `OWNERSHIP_INCOMPLETE`). **Rule 10 applies to a split on a line only:** a `CAPITALIZED` split keeps the booking-date owners, consistent with §59E and its component's owner parts (a capitalisation after the end of letting is not a case of this amendment).
8. **Fingerprints (deviation in the means, not the result):** §58G's parts hash P's part, which rule 10 does not move, so the decided effect ("those years show as changed") needed an addition: a part item carries `receivers: { before, after }` (each owner's cents) only where rule 10 applies on a side, and it is hashed; never shown, never stored. Every other fingerprint stays byte for byte. The acknowledgement command reads the same input (P's Ownerships and each Loan's borrowers). A part whose total stays the same but whose receivers differ counts as moved (`partMoved`), both for a set change (§58G) and for a later terms record (§58P), so a shift between owners alone shows the year as changed (review of #572). The e2e test acknowledges a year, records the sale, and the year shows as changed.
9. **Tests:** `letting-end.test.ts`, `letting-ended-review.test.ts`, `tax-year-loan-letting-end.test.ts` (domain); `loan-allocation-letting-end-schema.test.ts`, `loan-allocation-letting-end-locks.test.ts` (database); `loan-letting-end.e2e.test.ts`, `loan-letting-ended-review.e2e.test.ts` (the three cases of the example, the 3/17 trap), `tax-year-loan-letting-end.e2e.test.ts` (year flag, rule 10, fingerprint). The 0077 fixture answers identically; no golden response changed except by the new field `lettingEnd` (`schema-fields-before-vc-x-66.json`, `before-vc-x-69.json`, `before-vc-x-61.json`, checked line by line). ACC7 and ACC8 unchanged; no rule version, pin or switch moved. The cockpit's backend pin moved to the slice's backend commit (188 routes); the cockpit does not show `reviews` yet.
10. **Mutations:** all 11 of the list, each applied alone and restored from a copy; each turned at least one test red (1: the domain and two e2e tests; 2: domain and two e2e; 3: 2 tests; 4, 5, 6: domain and e2e; 7: the schema test; 8: 5 tests; 9: 7 tests; 10: 6 of 8 lock tests, the raw-SQL pair is independent of the repository; 11: the `SELF_USE` e2e test, stored and returned separately).

**Note of 2027-01-01 (VC-X-149, decided 2027-01-02):** rule 5's end of letting, rule 3's check, rule 6's review and rule 7's `salePrice` read, once VC-X-149 is implemented, the borrowers of the period valid on each day scanned (`E − 1` for `salePrice`); until then, today's borrowers for every date (Entscheidung des Projektinhabers, 2026-12-27, Abend, Punkt 6). **Implemented** with VC-X-149 (migration 0101): the scan, the check, the review and `salePrice` read the period valid on each day. See [the Amendment of 2027-01-01](#amendment-of-2027-01-01-a-dated-history-of-a-loans-borrowers-vc-x-149-implemented-migration-0101), rule 7.

## Amendment of 2026-12-23: the cockpit for a Loan after the end of letting (VC-X-121, implemented: no migration)

**Status:** **implemented** (#584; below, "As implemented (VC-X-121)"). Decided: Entscheidung des Projektinhabers, 2026-12-23: all seven questions as proposed, the go for the ui-guide §6.8 passage in the version of de8b0d1 (verbatim below, "Decided"); the go for the code PR on 2026-12-23 („Code-PR VC-X-121, Darlehen nach dem Vermietungsende: Go.“). A cockpit specification: the backend of the amendment of 2026-12-22 (VC-X-115) is built and unchanged; this section says how the cockpit's area „Finanzierung“ shows and uses it. The passage for `docs/development/ui-guide.md` §6.8 is part of this pull request; the project owner gave his go for it on 2026-12-23 (below, question 6).

**What it adds:** in the cockpit only: (1) the open review `LOAN_LETTING_ENDED_REVIEW` at the Loan; (2) the read of the ratio proposal with the input of the usable proceeds; (3) recording a set wholly outside letting from the end of letting, with or without self-use; (4) `lettingEnd` on existing sets. **Unchanged guarantees:** every route, field, status and error answer of the backend (no backend behaviour changes; only the cockpit's type contract `client-contract.ts` gains the types of answers the backend already sends); the ratio is shown, never applied (rule 7 of 2026-12-22): the cockpit writes a set only on the user's own confirmation; no figure is computed in the cockpit; the tax-year view and its year flag are not in the cockpit today and are not added; the AfA surfaces stay open with the project owner and are not part of this; Realm isolation.

#### The decided basis (verbatim)

The project owner on 2026-12-23:

> **Danach als Nächstes:** das Cockpit zu den zwei fertigen Backend-Funktionen, die der Nutzer heute nicht sieht. Zuerst **Darlehen nach dem Vermietungsende im Bereich Finanzierung**: den offenen Prüfhinweis `LOAN_LETTING_ENDED_REVIEW` am Darlehen anzeigen, den Vorschlag der Zinsquote mit Eingabe des einsetzbaren Erlöses lesen, einen Satz ganz außerhalb der Vermietung ab dem Vermietungsende und mit Selbstnutzung erfassen, `lettingEnd` an bestehenden Sätzen zeigen. Spec-first als Cockpit-Spec mit offenen Fragen; der Abschnitt in `ui-guide.md` braucht wie bisher mein Go, das gebe ich auf den Spec-PR. Danach **die Kaufpreisaufteilung mit beweglichen Anteilen** im Erwerbsdialog. Die AfA-Oberflächen bleiben offen bei mir, das ist nicht Teil davon.

The second item (the movable parts in the acquisition dialog) gets its own specification after this one.

#### As the code stands (main df94fff)

Backend (`services/de-backend/src/`), as built by VC-X-115:

- `GET /loans/{loanId}` (`api/loans.ts`, the single read only) carries `reviews: [{ code, propertyReferenceId, lettingEndedOn, open, resolvedBySetId, proposal }]` (`api/loan-reviews.ts` `toReviewDto`; `proposal` always `null` there; `[]` without a review; by `lettingEndedOn`, then `propertyReferenceId`). `GET /loans` and the command answers carry no `reviews`.
- `GET /loans/{loanId}/reviews/letting-ended?propertyReferenceId=&usableProceeds=&asOf=` (`api/loans.ts`, `proposalQuery` in `api/loan-reviews.ts`): `{ loanId, code, propertyReferenceId, lettingEndedOn, open, resolvedBySetId, remainingDebtAtEnd, salePrice, proposal: { asOf, usableProceeds, notRepayableDebt, continuedDebt, ratio } | null }`; `ratio` a reduced `"n/d"` or `null`; `proposal` `null` without `usableProceeds`. Errors: the money codes and `NEGATIVE_AMOUNT` on `usableProceeds`, `400 BEFORE_LETTING_END` on `asOf`, `404` for a PropertyReference without an end of letting for this Loan.
- `POST /loans/{loanId}/allocations` (`api/loan-allocations.ts`): a set wholly outside letting is the body `{ validFrom, basis?: "MANUAL", allocations: [], outsideLetting: { share: "1/1" }, useEvidence, notes?, lettingEnd?: "SELF_USE" }` (`wholeOutsideBody`); `422 LETTING_NOT_ENDED` with `details: { propertyReferenceId, lettingEndedOn }`; optional `Idempotency-Key`. Every read of a set (`toDto`) carries `lettingEnd: "SELF_USE" | null`.

Cockpit (`webapps/cockpit/src/`):

- The area „Finanzierung“ (`ui/financing/`): list, „Darlehen anlegen“, the detail with the tabs Überblick (`LoanDetail.tsx`), Konditionen, Zuordnung (`AllocationTab.tsx`), Plan, Zahlungen, Bankbestätigungen; routes in `routing.ts`.
- `api/loans.ts` calls `getLoan`, `listLoanAllocations`, `createLoanAllocation`; the types come from `@vermieter-cockpit/de-backend/client-contract`: `LoanDto` is `toLoanDto`'s (no `reviews`), `CreateLoanAllocationInputDto` is `createBody`'s (not `wholeOutsideBody`); there is no type of the review or the proposal (and the name `toProposalDto` is taken there by the payment proposal).
- `gate/backend-pin.ts`: the pin names the reviews route as one "the cockpit does not call" and `reviews` as "not shown yet"; `USED_ROUTES` has no reviews route.
- The allocation form (`financing/loan-draft.ts` `checkAllocation`) always sends property rows and never `lettingEnd`; the set view shows no `lettingEnd`.
- German texts that already exist ahead of the UI: `NOT_ALLOWED_FOR_SET`, `INVALID_ENUM`, `BEFORE_LETTING_END` (`ui/error-text.ts`), `LETTING_NOT_ENDED` (`ui/financing/financing-labels.ts`).

#### The rule (decided)

1. **The review at the Loan (decided question 1).** The Überblick shows, above the remaining debt, one notice per review of `GET /loans/{loanId}`'s `reviews`:
   - **open:** a notice (role `status`, the hint colour, no error colour) with the text „Vermietung des finanzierten Objekts beendet; Satz ab dem Vermietungsende prüfen (Erlösverwendung, Ablösbarkeit).“ (§58V rule 6; the review's DTO carries no text, so the cockpit keeps it by the code `LOAN_LETTING_ENDED_REVIEW` in `financing-labels.ts`, as it does for other codes; a review with an unknown code shows the neutral „Prüfhinweis {code}“ instead), the object's name and „Vermietungsende: {lettingEndedOn}“ (German date), and two actions: „Vorschlag zur Zinsquote“ (rule 2) and „Satz ab {Datum} erfassen“ (rule 3, the Zuordnung tab with `validFrom` = `lettingEndedOn`);
   - **resolved:** one neutral line „Vermietungsende {Datum} ({Objekt}): geprüft, Satz ab {Datum}“ with a link to that set in the Zuordnung tab (`resolvedBySetId`);
   - none: nothing. The list of Loans shows nothing (its read carries no `reviews`; no request per Loan).
2. **The proposal of a ratio (decided questions 2 and 3).** „Vorschlag zur Zinsquote“ opens a panel in the notice with two inputs: „Einsetzbarer Erlös“ (EUR, ≥ 0, required for a number) and „Tag der Verwendung“ (`asOf`, default the end of letting, not before it). „Vorschlag lesen“ calls the proposal read. The panel shows `remainingDebtAtEnd` („Restschuld am Tag vor dem Vermietungsende“), `salePrice` („Kaufpreis laut Erwerb, nur zur Information“; „nicht erfasst“ when `null`), `notRepayableDebt` („Nicht ablösbar“), `continuedDebt` („Restschuld am Tag der Verwendung“) and `ratio` as a fraction with its percentage to two places („1/6 (16,67 %)“), or „vollständig ablösbar: kein vermietungsbezogener Anteil“ when `notRepayableDebt` is 0, or „keine Quote“ otherwise when `ratio` is `null`. Beside it the sentence „Der Vorschlag wird nicht übernommen. Erfassen Sie den Satz selbst; DE speichert nichts.“ The inputs are not stored and not put in the URL. Then „Als Satz ab {Datum} vorbereiten“ opens the form of rule 3 **prefilled** (decided question 3): ratio `1/1` → the object `1/1`; a ratio `r` < 1 → the object `r`, „Außerhalb der Vermietung“ `1 − r`; fully repayable → „Ganz außerhalb der Vermietung“; in every case only when the set before the end of letting names this object alone and nothing outside letting; otherwise no prefill, with the sentence „Die Quote betrifft den Anteil dieses Objekts; bitte den Satz von Hand aufteilen.“ Nothing is sent without the user's confirmation.
3. **A set wholly outside letting (decided question 4).** The Zuordnung tab's form „Satz anfügen“ gains a choice „Ganz außerhalb der Vermietung (keine Objekte)“. Chosen: no property rows, `outsideLetting` `1/1`, a checkbox „Selbstnutzung (Vermietungsende durch eigene Nutzung)“ that sends `lettingEnd: "SELF_USE"`, the evidence field required (as today for an outside part) with the help text of F3d („Verkauf, Darlehen, verbleibender Erlös; bei Selbstnutzung der Beginn der eigenen Nutzung“). The request is the `wholeOutsideBody` form; the Idempotency-Key per intent as every command of the area (`useIntentCommand`); a confirmation before sending as today. `422 LETTING_NOT_ENDED` shows the existing text with the object and its end of letting (or „DE kennt kein Vermietungsende“ when `lettingEndedOn` is `null`).
4. **`lettingEnd` on existing sets (decided question 5).** The set view shows, for a set without objects, „Ganz außerhalb der Vermietung“ instead of the empty shares, and, where `lettingEnd` is `"SELF_USE"`, the row „Grund: Selbstnutzung“; a set with `lettingEnd: null` shows nothing new.
5. **Contract and pin.** `client-contract.ts` gains, as types only: the single read's DTO with `reviews` (`LoanDetailDto`), the review (`LoanLettingEndedReviewDto`) and the proposal answer (`LoanLettingEndedProposalDto`, so no clash with the payment proposal), and the input of `wholeOutsideBody` (`CreateWhollyOutsideAllocationInputDto`). The cockpit's backend pin moves to the backend commit the code PR is built on; `USED_ROUTES` gains `GET /loans/{loanId}/reviews/letting-ended`; the pin's comment no longer says "not shown yet".
6. **Texts (decided question 6):** the German texts of rules 1–4 as written here; they go into `ui-guide.md` §6.8 (the passage of this pull request).

#### Edge cases (decided)

1. Two reviews on one Loan (two objects sold): two notices in the backend's order; each its own panel.
2. A review reopened by voiding its set (`open` again): the open notice again; the cockpit does not void sets (F4 not built), so this arises only from outside.
3. The proposal read answers `404` (the end of letting has gone, e.g. an Ownership corrected meanwhile): the panel says „Für dieses Objekt kennt DE kein Vermietungsende mehr. Bitte die Seite neu laden.“
4. `asOf` before the end of letting: refused in the form already; the backend's `400 BEFORE_LETTING_END` is shown at the field if it comes.
5. `remainingDebtAtEnd` `null` (no §41.6 figure): „nicht verfügbar“, `proposal` `null`, no prefill.
6. A Loan with `status` not `ACTIVE`: notices shown, actions that write hidden (as the other writing actions of the area).
7. A set wholly outside letting as the first set: the choice is not offered when the Loan has no set; the backend's `422` would refuse it anyway.
8. Self-use without a sale: no review exists; the choice in the Zuordnung tab is the only way (rule 3).

#### Effect on existing clients and tests

- No backend behaviour changes; the backend's tests stay as they are. `client-contract.ts` gains types; the contract test (`client-contract` type checks) runs on them.
- The cockpit: the Überblick and the Zuordnung tab gain the elements above; the fixtures gain `reviews: []`; the existing tests of the area stay green with them.

#### Tests the implementation needs

1. Überblick: an open review → the notice with its text (taken from the code `LOAN_LETTING_ENDED_REVIEW` by the cockpit's label, not from the answer), object, date and both actions; a review with another code → the neutral „Prüfhinweis {code}“, without the text and without the actions; a resolved one → the neutral line with the link; none → nothing (component tests with fixtures).
2. The proposal panel: the request carries exactly `propertyReferenceId`, `usableProceeds`, `asOf` (no other parameter); the three answers (Case A `1/1`, Case B `1/6`, Case C fully repayable) render as rule 2; `400` at the field; `404` as edge case 3; nothing is stored (no write request).
3. The prefill: Case B → object `1/6`, outside `5/6`; Case A → `1/1`; Case C → wholly outside; a previous set with two objects → no prefill and the sentence.
4. The set wholly outside letting: the body is exactly `wholeOutsideBody`'s (no `allocations` rows, `outsideLetting` `1/1`, `lettingEnd` only with the checkbox), with an Idempotency-Key, reused on „Erneut senden“; `422 LETTING_NOT_ENDED` with and without `lettingEndedOn`.
5. The set view: „Ganz außerhalb der Vermietung“ and „Grund: Selbstnutzung“.
6. The browser e2e (`browser-e2e`): a Loan whose object is sold → the notice, the proposal with an input, the set recorded from the prefill → the notice resolved.
7. The backend pin test with the new route in `USED_ROUTES`.

#### Mutations

Each applied alone must turn a test red:

1. the notice for a resolved review shown as open;
2. `usableProceeds` sent under another name, or `asOf` left out when given;
3. the prefill applied without the "this object alone" condition;
4. `lettingEnd: "SELF_USE"` sent without the checkbox;
5. a set wholly outside letting sent with an empty property row instead of `allocations: []`;
6. the ratio applied (a set written) without the user's confirmation.
7. the text of `LOAN_LETTING_ENDED_REVIEW` shown for a review with any other code;

#### Migration

None (cockpit only; no backend change).

#### Release note

One line under "Added" in `CHANGELOG.md` with the code: the cockpit shows the review after the end of letting at the Loan, reads the proposed ratio with the usable proceeds and records a set wholly outside letting, with self-use.

#### Open questions (decided below)

1. **Where the review is shown.**
   - **Proposal:** on the Loan's Überblick only, as rule 1 (open: a notice with two actions; resolved: one neutral line).
   - **Alternative A:** also a mark in the list of Loans. The list's read carries no `reviews`, so it would need one request per Loan or a backend change (not decided).
   - **Alternative B:** in the Zuordnung tab instead of the Überblick, where the set is recorded.
2. **The inputs of the proposal and what is kept.**
   - **Proposal:** „Einsetzbarer Erlös“ and „Tag der Verwendung“ (default the end of letting), kept only while the panel is open: not stored, not in the URL (a figure of the user's finances does not belong in a link or a browser history).
   - **Alternative:** in the URL (`?erloes=&stichtag=`), so the panel can be reloaded and shared; the figure then appears in the history.
3. **Prefill of the set from the proposal.**
   - **Proposal:** yes, as rule 2, only when the set before the end of letting names this object alone and nothing outside letting; nothing is sent without the user's confirmation.
   - **Alternative A:** no prefill; the ratio is only shown, and the user enters the set by hand (the strictest reading of „never applied“).
   - **Alternative B:** prefill also with several objects, scaling this object's share by the ratio. That is a reading DE does not specify (how the not-repayable part relates to the other objects), so not proposed.
4. **The form of a set wholly outside letting.**
   - **Proposal:** a choice in the existing form „Satz anfügen“ (rule 3), the checkbox „Selbstnutzung“ inside it.
   - **Alternative:** a separate action „Ganz außerhalb der Vermietung erfassen“ beside „Satz anfügen“, with its own small form. Clearer for the rare case, but a second way to add a set.
5. **`lettingEnd` and the set without objects in the set view.**
   - **Proposal:** as rule 4: „Ganz außerhalb der Vermietung“ and „Grund: Selbstnutzung“.
   - **Alternative:** a badge „Selbstnutzung“ in the set's heading instead of a row.
6. **Texts and the ui-guide passage.**
   - **Proposal:** the German texts as in rules 1–4 and in the passage of `ui-guide.md` §6.8 of this pull request („Darlehen nach dem Vermietungsende (VC-X-121)“), with the owner's go on this pull request.
   - **Alternative:** other wording, given by the owner; the passage changes to it.
7. **One code PR or two.**
   - **Proposal:** one code PR for rules 1–6 (one area, one pin move).
   - **Alternative:** two: first the display (rules 1, 4) and the set wholly outside letting (rule 3), then the proposal panel (rule 2).

#### Decided (Entscheidung des Projektinhabers, 2026-12-23)

> **#579 (VC-X-121), die sieben Fragen, alle wie vorgeschlagen:**
>
> 1. Prüfhinweis nur im Überblick, als Hinweis mit zwei Aktionen; erledigt als neutrale Zeile mit Link auf den Satz. Keine Markierung in der Liste.
> 2. Eingaben des Vorschlags nur im geöffneten Feld, nicht gespeichert, nicht in der URL. Ein Erlös gehört nicht in die Browser-Historie.
> 3. Vorbefüllen nur, wenn der Satz vor dem Vermietungsende allein dieses Objekt nennt; senden erst nach Rückfrage.
> 4. Auswahl „Ganz außerhalb der Vermietung“ im bestehenden Formular „Satz anfügen“ mit Kästchen „Selbstnutzung“; keine zweite Aktion.
> 5. „Ganz außerhalb der Vermietung“ und die Zeile „Grund: Selbstnutzung“; kein Badge.
> 6. Texte wie geschrieben. **Go für den Abschnitt in ui-guide §6.8** in der Fassung von de8b0d1.
> 7. Ein Code-PR.
>
> Merge von #579 nach „Gut zum Merge“; das Go für den Code-PR VC-X-121 gebe ich nach dem Merge einzeln.

Per question: 1–7 **as proposed**; every rule and edge case above that was a proposal is decided. The ui-guide §6.8 passage applies in the version of de8b0d1, unchanged. The code PR waits for its own go.

#### As implemented (VC-X-121)

Code PR #584 on main 5c0bbee, cockpit only (paths relative to `webapps/cockpit/src/`); no backend behaviour, route or migration changes.

1. **Contract and pin (rule 5).** `services/de-backend/src/api/client-contract.ts` gains four types only: `LoanLettingEndedReviewDto` (`toReviewDto`), `LoanDetailDto` (`LoanDto` with `reviews`), `LoanLettingEndedProposalDto` (`loan-reviews.ts` `toProposalDto`, so no clash with the payment proposal) and `CreateWhollyOutsideAllocationInputDto` (`wholeOutsideBody`). `gate/backend-pin.ts`: the pin moves to 5c0bbee, whose inventory is byte for byte the one of 5814835 (188 routes; the DTOs of `api/loans.ts`, `api/loan-reviews.ts` and `api/loan-allocations.ts` are unchanged since); `USED_ROUTES` gains `GET /loans/{loanId}/reviews/letting-ended`. `api/loans.ts` `getLoan` reads `LoanDetailDto` and refuses an answer without a `reviews` array (never shown as „none“); `createLoanAllocation` takes either body (`AllocationBody`). The new `api/loan-reviews.ts` `getLettingEndedProposal` sends exactly `propertyReferenceId`, `usableProceeds` and `asOf`, each only when given, and refuses an answer for another Loan or object.
2. **The review (rule 1).** `ui/financing/LettingEndedReviews.tsx`, shown on the Überblick between „Angaben zum Darlehen“ and the remaining debt (`FinancingArea.tsx` `ReviewsPart`, which reads the linked objects for the names only when there is a review). An open review is a `role="status"` notice in the hint colour with the text kept by its code in `financing-labels.ts` `reviewText` (another code: „Prüfhinweis {code}“, no actions), the object, „Vermietungsende: {Datum}“ and the two actions; „Satz ab {Datum} erfassen“ only while the Loan is `ACTIVE` (edge case 6). A resolved one is the neutral line with a link to `…/zuordnung#satz-{allocationSetId}` (the set's entry carries that id).
3. **The proposal (rule 2).** The panel's two inputs live in the component's state only (not stored, not in the URL; `parseAmountInput` for the amount, `asOf` refused before the end of letting in the form). The figures and the ratio as rule 2; the percentage and `1 − r` are integer arithmetic in `financing/letting-ended.ts` (`ratioPercent`, half up to two places; `complement`). `400` binds to its field, `404` says edge case 3. „Als Satz ab {Datum} vorbereiten“ is offered only for a ratio or fully repayable, and only while the Loan is `ACTIVE`.
4. **The prefill (decided question 3).** The intent is kept in `LoanPage`'s state (memory only) and opens the Zuordnung tab; `prefillFrom` takes "the set before the end of letting" as the last `VALID` set whose `validFrom` lies before it. Only when that set names this object alone and nothing outside letting (and the shares fit the form's `n/d` with at most nine digits each), the form is filled as rule 2; otherwise only „Gültig ab“, with the sentence of rule 2. Nothing is sent without the confirmation step.
5. **A set wholly outside letting (rule 3).** `financing/loan-draft.ts`: the form gains `mode` (`ROWS` | `WHOLLY_OUTSIDE`) and `selfUse`; `checkWhollyOutside` builds exactly `wholeOutsideBody` (`allocations: []`, `outsideLetting` `1/1`, the evidence required, `lettingEnd: "SELF_USE"` only with the box). The choice „Art der Zuordnung“ is offered only when the Loan has a `VALID` set (edge case 7). The Idempotency-Key per intent and the confirmation as every command of the area. `LETTING_NOT_ENDED` without `lettingEndedOn` now begins „DE kennt kein Vermietungsende für das bisher zugeordnete Objekt …“. After a set, the single read is read again, so a set from the end of letting shows its review resolved.
6. **The set view (rule 4).** A set without objects shows „Ganz außerhalb der Vermietung“ under „Anteile“; `lettingEnd: "SELF_USE"` adds the row „Grund: Selbstnutzung“; `null` shows nothing new.
7. **Tests.** `api/loan-reviews.test.ts` (tests 2 and 4 at the client: the three parameters, the refusals, the body), `financing/letting-ended.test.ts` (test 3 and the body of test 4 as pure functions), `ui/financing/financing-letting-ended.test.tsx` (tests 1–5 in the area), `api/loans.test.ts` and `gate/backend-pin.test.ts` (test 7: the route is used and in the pinned inventory), and the browser walk `e2e/vermietungsende.spec.ts` (test 6) on its own Realm L, seeded in `e2e/stack.ts` (`seedLettingEnded`: a sold object, Case B then Case C, the set from the prefill, the review resolved). The fixtures carry `reviews: []`; the jsdom Durchstich's fake answers the single read with `reviews: []`, as the backend does for a Loan without an end of letting.
8. **Mutations**, each applied alone on a copy, each turned a test red: (1) a resolved review shown as open; (2) `usableProceeds` sent under another name, and `asOf` left out; (3) the prefill without the "this object alone" condition; (4) `lettingEnd` sent without the box; (5) an empty property row instead of `allocations: []`; (6) the prefilled set sent without the confirmation; (7) the text of `LOAN_LETTING_ENDED_REVIEW` for any code.
9. **Deviation:** none from the rules. The ui-guide §6.8 passage is unchanged (the version of de8b0d1).
10. **No answer from the browser's HTTP cache.** The Loan's `ETag` is its version, but its `reviews` change with its sets (a set from the end of letting resolves one without a new version). The browser revalidated the single read with `If-None-Match`, Express answered `304`, and the Überblick kept the open review; the browser walk showed it. `api/transport.ts` therefore sends every request with `cache: 'no-store'` (the answers are personal data and stay in the page's memory anyway); `api/client.test.ts` pins it. The cause lies in the backend and is not fixed here: `GET /loans/{loanId}` sets `ETag: "<version>"` (`services/de-backend/src/api/loans.ts`), the answer's `reviews` change without a new version, so a conditional GET answers `304` with a stale state to every client and cache, not only to this browser. Recorded as [VC-X-126](../../development/backlog.md) (fixed in its own pull request).
11. **The prefill ends with the tab.** Leaving the Zuordnung tab drops the prefill (`LoanPage`), so coming back later opens an empty form, never the old prefill again (review of #584); `financing-letting-ended.test.tsx` pins it.
