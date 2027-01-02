# Ledger invariant suite (VC-1-09)

Where each Phase-1 ledger invariant is tested. A rule counts as covered only
when a test exercises it against the real behaviour: domain rules in pure
unit tests, persistence rules against PostgreSQL, and the important ones also
in the schema itself (so that no code path, present or future, can break
them) and end to end through the HTTP API.

Paths are relative to `services/de-backend/src/`. Abbreviations:

| Abbreviation | File |
|---|---|
| **INV** | `infrastructure/postgres/ledger-invariants.test.ts` (schema-level guarantees, VC-1-09) |
| **ACC** | `slice-1-acceptance.e2e.test.ts` (Slice-1 definition of done through the API, VC-1-09) |
| **IR** | `infrastructure/postgres/import-repository.test.ts` |
| **TR** | `infrastructure/postgres/transaction-repository.test.ts` |
| **SR** | `infrastructure/postgres/transaction-split-repository.test.ts` |
| **BI** | `domains/ledger/bank-import.test.ts` |
| **TS** | `domains/ledger/transaction-split.test.ts` |
| **CT** | `domains/ledger/confirm-transaction.test.ts` |
| **CR** | `infrastructure/postgres/correction-repository.test.ts` (VC-1-11) |
| **CC** | `domains/ledger/correct-transaction.test.ts` (VC-1-11) |
| **ACC2** | `phase-2-acceptance.e2e.test.ts` (Phase-2 exit through the API, VC-2-10) and `phase-2-ownership-change.e2e.test.ts` (its second case, VC-X-30, §28.1A, and its third, a seller keeping a part in one change, VC-X-31, §26.2A); setup in `phase-2-acceptance.test-support.ts` |
| **ACC3** | `phase-3-acceptance.e2e.test.ts` (Phase-3 exit through the API, VC-3-08) |
| **ACC4** | `phase-4-acceptance.e2e.test.ts` (Phase-4 exit through the API, VC-4-06) |
| **ACC5** | `phase-5-acceptance.e2e.test.ts` (Phase-5 exit through the API, VC-5-05) |
| **ACC6** | `phase-6-acceptance.e2e.test.ts` (Phase-6 exit through the API, VC-6-06) |
| **ACC7** | `phase-7-acceptance.e2e.test.ts` (Phase-7 exit through the API, VC-7-05) |
| **ACC8** | `phase-8-acceptance.e2e.test.ts` (Phase-8 exit through the API, VC-8-06); setup in `phase-8-acceptance.test-support.ts` |
| **LN / LR / LA** | the Loan's domain, repository and API tests (VC-3-01, §16) |
| **TM / TR2 / TA** | the Loan terms' domain, repository and API tests (VC-3-02, §17) |

Database tests run against `DE_TEST_DATABASE_URL` (CI: a PostgreSQL 16
service; also run locally with `default_transaction_isolation = repeatable read`).

## 1. Split totals are exact (data-model §18, domain-model §24)

| Level | Tests |
|---|---|
| Domain | TS "a set that adds up exactly classifies the Transaction", "one cent off is a mismatch, in both directions — no rounding tolerance"; CT "needs splits, an exact sum (re-checked) and active categories, in that order" |
| Repository | SR "refuses a sum one cent off and keeps the previous set"; TR confirm "refuses without splits, with a sum off, …" (sum re-checked at confirmation) |
| **Schema** | INV "no confirmation without splits, or with a sum one cent off in either direction", "an exact split set can be confirmed, and stays exact: its splits are frozen", "no Transaction is inserted already confirmed" (migration 0010 + 0009) |
| **Schema, two writers** | INV "two writers: a confirmation waits for an uncommitted split and is refused (no 150 on 100)", "two writers: a split waits for an uncommitted confirmation and is then refused as frozen": the split trigger writes its Transaction row (0010), so a split change and a confirmation in different sessions serialize, under READ COMMITTED and REPEATABLE READ alike; both fail without it |
| API / end to end | `api/transaction-splits.test.ts` (409 `SPLIT_SUM_MISMATCH` with `difference`); `transaction-split.e2e.test.ts`; ACC (cent off refused, exact set classifies and confirms) |

## 2. Non-negative amount, sign only in `direction` (data-model §17.4)

| Level | Tests |
|---|---|
| API | `api/transactions.test.ts` "400 VALIDATION_ERROR: %s" (`NEGATIVE_AMOUNT`, missing/unknown direction); `api/transaction-splits.test.ts` (negative split, a split `direction` → `NOT_ALLOWED`) |
| Import | `integrations/bank-import/generic-csv.test.ts` (signed CSV amount → non-negative amount + direction); `normalize.test.ts` |
| **Schema** | INV "refuses a negative amount", "refuses a direction other than INFLOW/OUTFLOW"; TR and SR schema tests (negative amounts) |
| End to end | ACC (`-1.00` refused; stored amount and direction) |

## 3. Monetary precision: rejected, never rounded (data-model §17.4, ADR-033)

| Level | Tests |
|---|---|
| Money | `shared/money.test.ts` (more decimals than EUR allows, non-string amounts, unsupported currency, numeric JSON) |
| API | `api/transactions.test.ts` (`SCALE_EXCEEDED`, JSON number, `UNSUPPORTED_CURRENCY`, out of range); `api/transaction-splits.test.ts` |
| Import | `generic-csv.test.ts` "reports bad rows per row …" (`SCALE_EXCEEDED`, `CURRENCY_MISMATCH`) |
| **Schema** | INV "refuses more decimals than EUR allows", "refuses an unsupported currency"; `money-column.test.ts` (why never `NUMERIC(p,s)`); TR/SR schema tests |
| End to end | ACC (`1.005` and a JSON number refused; stored `1250.00` exactly) |

## 4. Realm isolation

| Resource | Tests (Realm B never sees or changes Realm A's data) |
|---|---|
| PropertyReference | `property-reference-repository.test.ts`; `application/refresh-property-reference.test.ts`; `property-reference.e2e.test.ts`; `reads.e2e.test.ts` (VC-X-25: Realm B's list holds only its own reference; Realm A's id read in Realm B is `404`) |
| FinancialAccount | `financial-account-repository.test.ts`; `financial-account.e2e.test.ts`; `reads.e2e.test.ts` (VC-X-25: the same for the account list and single read) |
| Manual Transaction | TR "rejects a Transaction on %s"; `transaction.e2e.test.ts` |
| Splits, confirm | SR "PropertyReferences must be in the Realm; …"; TR confirm "another Realm’s Transaction is not found"; `transaction-split.e2e.test.ts` |
| Import, batch, review items | IR "another Realm's or an unknown account is not found …", "lists only the items the batch owns …", "only the owning batch path resolves an item …"; `bank-import.e2e.test.ts` |
| **All endpoints at once** | ACC: every endpoint, given Realm A's ids, answers Realm B with `404` and writes no AuditRecord |
| **Schema** | INV "a Transaction cannot point at another Realm’s PropertyReference", "a split cannot point at another Realm’s PropertyReference", "import batches, imported Transactions and review items stay in their Realm"; TR and SR schema tests (account, split → Transaction) |

## 5. Import identity and ambiguity (data-model §70.5)

| Case | Tests |
|---|---|
| Identical file retry → zero new Transactions | IR "re-importing the identical file creates nothing …", "two concurrent uploads of one file create each row once"; `bank-import.e2e.test.ts`; ACC |
| Overlap / partial overlap of the same statement identity | IR "an overlapping export of the same statement creates only the new rows and dedupes the shared ones" (VC-1-09) |
| Row reordering | IR "a reordered file is a different statement: … review items, never Transactions" (no ids); IR "a reordered export is deduped by its row ids, not sent to review" (VC-1-09); IR "a stable external id with the same content is a duplicate …" |
| Row ids only within their statement | IR "row ids only count within their statement …" (VC-1-09) |
| Two identical real payments in one source → two Transactions | IR "two identical payments in one file are two Transactions"; `generic-csv.test.ts` |
| Stable external id preferred over fallback | IR "a stable external id with the same content is a duplicate across files and adapter versions"; BI external-id branch tests |
| Ambiguous cross-file match → `needs_review`, no Transaction, owning counter | IR "a reordered file is a different statement …"; BI "the same content in another statement is ambiguous …" |
| Resolve `CREATE` → exactly one Transaction | IR "CREATE makes exactly one IMPORTED Transaction …", "two concurrent CREATE resolutions create one Transaction" |
| Resolve `SKIP` → none | IR "CREATE makes exactly one …" (SKIP part); `bank-import.e2e.test.ts` |
| Re-import with a still-`PENDING` row | IR "re-presenting a PENDING item references it in its owning batch …", "lists only the items the batch owns …", "only the owning batch path resolves an item …"; BI |
| Re-import after `CREATE` / `SKIP` | IR "re-importing after the decision reports the stored decision …", "a RESOLVED item makes the re-presented row a duplicate …" |
| Same row under another adapter version | IR "the same statement under another adapter version is a conflict for review, never automatic"; BI |
| Same row, new adapter version, stable external id | IR "a stable external id with the same content is a duplicate across files and adapter versions" |
| Same external id, other content (also within one file) | IR "the same external id with other content is a review item, never a swallowed payment …"; BI |
| First without, then with external id | IR "a row imported first without, then with its external id is a review item …" |
| Never auto-merged nor auto-duplicated | all of the above: an ambiguous row is always `needs_review`, never `created` or `duplicate` |

## 5a. Balance identity and continuity (VC-1-12, data-model §70.6, ADR-043)

`IL` = `infrastructure/postgres/import-lookup.test.ts`, `BL` = `domains/ledger/balance-identity.test.ts`, `GC` = `integrations/bank-import/generic-csv.test.ts`; `BI`, `IR` as §5.

| Case | Tests |
|---|---|
| Overlapping exports with balance → shared rows `duplicate`, new rows created, no review item | IL "overlapping exports with balance …"; `bank-import.e2e.test.ts` "generic-csv v2 (ADR-043) …" |
| Same balance identity, other content → `BALANCE_IDENTITY_CONTENT_CONFLICT` | IL "the same balance identity with other content …"; BI "one with other content …" |
| Identity repeated in one file → fallback; against an earlier file → review, never a duplicate | IL "a repeated identity in one file uses the fallback …"; BL "only an identity unique in its file is used …" |
| Several existing matches → `AMBIGUOUS_CROSS_FILE_MATCH` naming all | IL "several existing matches …"; BI "several: …" |
| Broken chain (filtered export) and gap → reported, outcomes unchanged | IL "a broken chain (filtered export) is reported …"; BL "continuity …" |
| Only a possible predecessor chains: a balance recurring from before a gap is a gap (review on #114) | IL "a balance that only recurs from further back is no chain …" |
| v1 rows, then an overlapping v2 file → review once, not dropped | IL "v1 rows, then an overlapping v2 file …" |
| The balance is stored, kept by `CREATE`, fixed after creation (0034) | IL "a CREATE resolution keeps the balance …", "several existing matches …" |
| Adapter v2: signed balance, empty cell none, row errors; fingerprint unchanged; v1 refuses the key | GC "generic-csv v2 …" |

Counter-checked (8 mutants, each red): several matches taken as a duplicate; the content check dropped; the in-file uniqueness dropped; the balance not stored on import or on `CREATE`; `OVERLAPS` reported as `CHAINS`; the cross-file check not limited to earlier days; chain breaks never reported.

## 6. Confirmed Transactions are immutable (ADR-037)

TR confirm "the database keeps a confirmed Transaction and its splits immutable (ADR-037)", "the status of a confirmed Transaction only moves forward; CORRECTED is terminal"; SR "a replacement waiting on a confirm in progress finds the Transaction frozen"; ACC (splits refused after confirm).

`version` (the `ETag`, API §16.1) and `updated_at` change only with a status step, which raises `version` by exactly one (VC-X-22, migration 0013): INV "without a status step, version and updated_at stay; a no-op write is fine", "a status step raises version by exactly one …".

## 7. Correction chain (VC-1-11)

Specified in API §35.6 and data-model §17.8.

| Invariant | Tests |
|---|---|
| Link and role set together, exactly with `provenance = CORRECTION` | INV "link and role go together, exactly with provenance CORRECTION" |
| The link stays within the Realm | INV "a correction links only within its Realm" |
| At most one reversal and one replacement per original | INV "at most one reversal and one replacement per original" |
| A reversal matches its original (amount, account, dates; opposite direction), both records confirmed | INV "a reversal matches its original …"; CR "writes a confirmed reversal and replacement …" |
| A reversal mirrors its original's splits: category, PropertyReference, amount as a multiset, checked at commit (VC-X-17, migration 0014) | INV "a reversal mirrors the splits of its original …", "the mirror is checked at commit …" |
| `CORRECTED` exactly when its reversal exists (replacement optional, VC-X-15), checked at commit | INV "CORRECTED exactly when its reversal exists …", "a complete chain commits; the reversal may come before or after …" |
| A replacement only while its original is not yet `CORRECTED`, so a reversed Transaction never gets one later (VC-X-15), also after a touched `updated_at`, also against a concurrent reversal | INV "a reversed Transaction never gets a replacement later …", "a replacement racing a reversal waits for it and is then refused" |
| A correction inside a savepoint commits like any other | INV "a correction inside a savepoint commits like any other" |
| Reverse without a replacement: net effect zero, ends a chain, final | CR "reverse without a replacement …" |
| `CORRECTED` only from `CONFIRMED`/`RECONCILED` (review counterexample on #21) | INV "CORRECTED only from CONFIRMED/RECONCILED …"; TR "the status of a confirmed Transaction only moves forward" |
| No correction links to a reversal | INV "no correction links to a reversal"; CC, CR (`NOT_CORRECTABLE` with `correctionRole`) |
| `propertyReferenceId`, `description` and the link of a confirmed Transaction are frozen (review counterexample on #21) | INV "PropertyReference, description and the link …"; TR "the database keeps a confirmed Transaction … immutable" |
| Net effect per account, period, split category and split PropertyReference, over a chain T1 → T2 → T3 | CR "net effect …"; ACC "corrects a confirmed import …" |
| Two concurrent corrections: one chain, the waiter gets `ALREADY_CORRECTED` with its ids (deterministic: both wait on a held lock) | CR "two concurrent corrections …" |
| A re-import of a corrected original's row stays a duplicate | ACC "corrects a confirmed import …" |
| Reversal and replacement keep the original's counterparty, along the chain and on `reverse`; their import identity stays empty; earlier corrections backfilled (#111, migration 0035) | CR "reversal and replacement keep the original's counterparty …", "writes a confirmed reversal and replacement …" (manual: none); `correction-counterparty-migration.test.ts` |
| Must change something; closed account of the original; idempotency | CC "NO_CHANGE only when …"; CR "a correction must change something …", "the original’s closed account …", "Idempotency-Key …" |

## 8. Party (VC-2-01, api-design §19.1)

| Invariant | Tests |
|---|---|
| Type-specific fields only on their type, in the API and the schema | PR "the schema refuses fields of the other type …"; API "400 for … fields of the other type"; Party "fields of the other type are not allowed" |
| `INACTIVE` exactly with `deactivatedAt` and its reason; deactivation once, a repeat keeps the first reason | PR "deactivate: once, with its reason …", "the schema refuses … inconsistent deactivation" |
| Realm isolation | PR "creates an ACTIVE Party in the Realm …"; ACC (Realm B gets `404` on read, amend and deactivate, and an empty list) |
| No automatic deduplication | PR "two Parties with one name are allowed" |
| Literal name filter (`%`, `_`, `\` match themselves) | PR "list: … a literal name substring" |
| `If-Match` prevents a lost update: two amends of one version, one wins, the other `412` (review on #39) | PR "two people amend the same version at once …" |

## 8a. Party external references (VC-2-02, api-design §20.1)

`PER` = `party-external-reference-repository.test.ts`.

| Invariant | Tests |
|---|---|
| Among active references a key resolves to at most one Party (partial unique index) | PER "claim: … another Party is IN_USE", "the schema: … one active holder per key" |
| Concurrent claims by different Parties: one reference, the other `IN_USE`, never an aborted transaction (`ON CONFLICT … WHERE status = 'ACTIVE' DO NOTHING` + re-read); the winner rolling back lets the waiter insert | PER "two different Parties claim one key at once …" |
| No new reference for an inactive Party, also when racing `deactivate`; its own references repeat and can be ended | PER "claim: an inactive Party gets no new reference …", "a claim racing deactivate …", "end: … the key is free again" |
| A reference stays in its Party's Realm (composite FK); `ENDED` exactly with `endedAt`; `ENDED` final; key, Party and creation never change | PER "the schema: …" |
| End once; a repeat keeps the first `endedAt` whatever `If-Match` says; an ended key can be claimed again as a new row | PER "end: once, with an AuditRecord …" |
| MRE existence decided from the Realm's `GET /tenants` list, client-side; a valid unknown id in a Realm with Tenants is `404` | Contract "tenants (…)"; ACC (unknown Tenant `404`, nothing written) |
| Realm isolation | PER "end: another Party, another Realm …", "list: … undefined for an unknown or foreign Party"; ACC (Realm B gets `404` on claim, end and list; the Tenant resolves to nothing in Realm B) |

## 9. Ownership (VC-2-03, api-design §26.1)

`OR` = `ownership-repository.test.ts`, `OD` = `ownership.test.ts`, `SH` = `share.test.ts`.

| Invariant | Tests |
|---|---|
| A share is an exact fraction `1 ≤ n ≤ d ≤ 10000`, stored reduced; sums exact (three thirds are 1; coprime denominators beyond 64 bits) | SH "parses …", "sums exactly …"; OR "the schema: … reduced shares" |
| No overlap per owner over `VALID` Ownerships (inclusive dates, adjacent is fine) | OD "no overlap per owner …"; OR "invariants: …"; OR "the schema: … the invariant trigger past the repository" |
| No day above 1, checked where a period starts; `VOID` counts nowhere | OD "no day above 1 …"; OR "invariants: …", "the schema: …" |
| Two writers of one PropertyReference serialise: RC waits and refuses, RR fails to serialise (the trigger touches the PropertyReference first) | OR "two writers … under READ COMMITTED …", "… under REPEATABLE READ …" |
| **The one move of a period** (VC-X-55, api-design §58Q, migration 0072): a `validUntil` is never extended and a `validFrom` never moves, except by §58Q's act on an aligned Acquisition X of the row's Realm and PropertyReference: `validFrom` `contractDate` → `economicTransferDate` on a row carrying X, `validUntil` `contractDate − 1` → `economicTransferDate − 1` on a row of a seller of X or a buyer predecessor (0020's `ownership_frozen` reading X's state, past the repository too; no other day, no other row, no unaligned X); neither half of the act commits alone (`ownership_alignment_complete`, deferred); the buyers' starts move before the ends (else `OWNERSHIP_TOTAL_EXCEEDS_ONE`); Σ ≤ 1 and no overlap unchanged | `infrastructure/postgres/acquisition-align-ownerships-schema.test.ts` (each guard with its counter-check); `domains/acquisition/align-ownerships.test.ts` |
| `close` and `void` serialise too, in one lock order (PropertyReference, Party, Ownership): close waits for a concurrent create before locking its row; void and close of one Ownership serialise (`If-Match` conflicts); a void past the repository serialises with a create (review on #43) | OR "close waits for a concurrent writer …", "void and close of one Ownership serialise …", "a void serialises with a create too …" |
| A new owner is active, also when racing `deactivate` (`FOR SHARE`); an inactive owner's Ownership can be closed | OR "create: the order of checks …", "a new owner racing deactivate …", "close: … inactive owner" |
| Close only sets or shortens `validUntil`; void is final; share, owner, PropertyReference, `validFrom` never change (also past the repository) | OD "close sets or shortens …", "void once …"; OR "close: …", "void: …", "the schema: … frozen fields" |
| Completeness derived per day: `COMPLETE` exactly 1, `INCOMPLETE` below, `NONE` without | OD "a day: …"; OR "reads: …"; ACC (two halves `COMPLETE`) |
| A refusal writes nothing, not even the `Idempotency-Key` claim; a replay answers the recorded Ownership | OR "create: the order of checks …", "create: Idempotency-Key …"; ACC |
| Party guards: `party_type` fixed, `INACTIVE` final with its time and reason (0018) | OR "the Party guards (0018) …" |
| Realm isolation | OR (other Realm `NOT_FOUND` / `undefined`); ACC (Realm B gets `404` on create, read, close, void and both reads) |

## 9a. Ownership change (VC-2-04, api-design §26.2)

`OC` = `ownership-change-repository.test.ts`, `CH` = `change.test.ts`.

| Invariant | Tests |
|---|---|
| Atomic: closes on `effectiveDate − 1` and creates from `effectiveDate` in one transaction; a refusal writes nothing (no AuditRecord, no key claim) | OC "a sale to a third party …", "refusals in the order of §26.2 …" |
| Closes are written before creates, so a correct change never trips the immediate invariant trigger (sale to a third party at complete ownership; share change of the same owner) | OC "a sale to a third party …", "a share change of the same owner …"; counter-check: creates first are refused by the trigger |
| Listed Ownerships: `NOT_FOUND` (also another PropertyReference), `VOID`, `STARTS_ON_OR_AFTER_EFFECTIVE_DATE`, `ALREADY_ENDED`, in the order given, before the new owners | CH "the listed Ownerships …"; OC "refusals …", "a VOID or already ended …" |
| Complete before means complete after (`OWNERSHIP_INCOMPLETE`); an incomplete ownership may stay so | CH "complete before means complete after …"; OC "refusals …" |
| Inactive owners may be closed (inheritance); new owners must be active | OC "an inheritance …", "refusals …" |
| A close-only change of nothing is a `200` no-op without AuditRecords; a keyed retry replays, a keyless one never applies twice | CH "a later planned end …"; OC "a close-only change …", "Idempotency-Key …" |
| One lock order with every Ownership writer (PropertyReference, Parties, Ownerships): a concurrent close is waited for and seen | OC "serialises with a concurrent close …" |
| Realm isolation | OC (another Realm's PropertyReference `PROPERTY_REFERENCE_NOT_FOUND`); ACC (Realm B gets `404`) |

## 10. Acquisition (VC-2-05, api-design §27.1)

`AR` = `acquisition-repository.test.ts`.

| Invariant | Tests |
|---|---|
| A draft with price > 0 (EUR, ≤ 2 decimals), a reduced share, transfer dates not before the contract, buyers active, parties in their order; a refusal writes nothing | AR "create: …", "create: the order of checks …", "the schema: …" |
| Data fixed after creation; status only `DRAFT` → `CANCELLED`/`CONFIRMED`, then final; parties never change (also past the repository) | AR "the schema: …" |
| Cancel once; a repeat keeps the first reason; confirmed is final; refused while `VALID` Ownerships carry it (review on #46), also past the repository by `acquisition_frozen` (review on #47) | AR "cancel: …", "the database keeps both directions past the repository …" |
| An Ownership links only an Acquisition of its own Realm and PropertyReference (composite FK) that is a `DRAFT` (repository, and past it by `ownership_acquisition_draft`, review on #47), fixed afterwards; also via `ownership-changes` | AR "the Ownership link: …", "the database keeps both directions past the repository …" |
| Cancel and an Ownership create for the draft serialise (PropertyReference, then Acquisition): the cancel sees the new Ownership | AR "a cancel racing an Ownership create …" |
| Realm isolation | AR (`findById`, `cancel` other Realm); ACC (Realm B gets `404` on create, read, cancel and the PropertyReference list; its list is empty) |
| **The Ownerships aligned to the transfer** (VC-X-55, api-design §58Q, migration 0072): once, on a `DRAFT` or `CONFIRMED` Acquisition whose `economicTransferDate` was recorded later and lies after the contract date, with new evidence (≥ 1 entry), every seller row and buyer predecessor ending on `contractDate − 1` extended to `t − 1` and every buyer row moved to `t` in one act, all or nothing; refused while a later fact rests on the old dates (`SELLER_KEEPS_PART`, `SELLER_ROW_IN_GAP`, `BUYER_ROW_ENDS_BEFORE_TRANSFER`, `BUYER_PREDECESSOR_NOT_ADJACENT`, the invariants, requirements 2–6 on `t`); the marker never changes afterwards (0020's `acquisition_frozen` as patched by 0067 and 0072); `ownershipStart` = `t` once aligned (0050's functions, §27.4, §59A, the allocation's default); every money figure of the buyers byte-identical, the property's figures unchanged but the seller's AfA; three AuditRecord kinds, none on a refusal or a read; the year flag `OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER` open after the year's 31 December until acknowledged; Realm isolation; `down` refused with an aligned row or an acknowledgement, else verbatim | `domains/acquisition/align-ownerships.test.ts`; `domains/depreciation/schedule-align.test.ts` (seeded money sums); `domains/taxation/ownership-alignment-changes.test.ts`; `infrastructure/postgres/acquisition-align-ownerships.test.ts`, `acquisition-align-ownerships-schema.test.ts`; `api/acquisitions-align.test.ts`; `acquisition-align-ownerships.e2e.test.ts` |
| **The transfer date recorded later** (VC-X-52, api-design §58N, migration 0067): once, from `NULL`, on a `DRAFT` or `CONFIRMED` Acquisition, with its time and evidence (≥ 1 entry), never changed (also not to `NULL`), never with a status step, `version` + 1, nothing else (0020's `acquisition_frozen`, past the repository too); a `CANCELLED` one takes none; the transition to `CONFIRMED` requires the date (0022's `acquisition_step`, requirement 0); the Ownerships stay and `ownershipStart` is the contract date (0050's functions, §27.4, §59A's tenure and cut-off, the allocation's default `effectiveDate`); `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` `OPEN` with an in-Realm seller having an AfA component, closed by an acknowledgement of the kind `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` (no items, 0067's shape guard), else informative; one AuditRecord `ECONOMIC_TRANSFER_DATE_RECORDED`, none on a refusal or a read; `down` refused with a recorded date, else verbatim | `domains/acquisition/transfer-date.test.ts`; `domains/taxation/ownership-start-changes.test.ts`; `infrastructure/postgres/acquisition-transfer-date.test.ts` (guards past the repository with counter-checks, `down`); `acquisition-transfer-date.e2e.test.ts` |
| **Confirmed on the economic transfer** (VC-X-57, api-design §58R, migration 0073, ADR-044): `ownershipStart` is the day the confirmation stored, else the transfer once aligned (§58Q), else for a non-`CONFIRMED` Acquisition `economicTransferDate ?? contractDate`, else §58N's rule for legacy data; the transition checks requirement 2 on `economicTransferDate` and requirement 7 (`SELLER_SHARE_CHANGED_BEFORE_TRANSFER`: every seller holds on `t − 1` what it held on `contractDate − 1`) and stores `confirmed_ownership_start` (0022's `acquisition_step`; 0050's functions, past the repository too); no writer sets, changes or clears it (0020's `acquisition_frozen`), CHECK `acquisition_confirmed_ownership_start` (a `CONFIRMED` row, the date); no alignment after it (`CONFIRMED_FROM_TRANSFER`, trigger, not 0072's CHECK); every row confirmed before reads as before | AR "the Ownerships from the economic transfer on confirm through the repository (§58R)"; AR "the schema of 0073 past the repository (§58R)"; domain `ownership-start-on-confirm.test.ts`; ACC `acquisition-ownership-start.e2e.test.ts` |

## 11. Acquisition costs and payments (VC-2-06, api-design §27.2)

`CR` = `acquisition-cost-repository.test.ts`, `CD` = `domains/acquisition/cost.test.ts`.

| Invariant | Tests |
|---|---|
| A cost is > 0, of a category of P2-D7 (no `PURCHASE_PRICE`), with a counterparty of the Realm; data fixed, `ACTIVE` → `VOID` final, never deleted (also past the repository) | CR "create: …", "void: …", "keeps data fixed and rows undeleted …"; API "400 for a bad body …" |
| A payment links a current `OUTFLOW` Transaction of the Realm, in its currency, to the price or a cost of the same Acquisition (composite keys); data fixed, the unlink final | CR "link: the order of checks …", "keeps the links in the Realm …", "refuses what the repository refuses …"; CD "checkLink" |
| Per Transaction the live payments ≤ its amount; per cost and price the counting ones ≤ the amount; the paid state is derived | CR "installments: …", "link: …", "refuses what the repository refuses …"; CD "the derived paid state" |
| A corrected Transaction stops counting, the payment names the direct replacement, re-linking is explicit; the ledger is never written | CR "a ledger correction: …" |
| A `CANCELLED` Acquisition takes no cost or payment write and counts nowhere; its payments free the Transaction | CR "cancel: …", "refuses what the repository refuses …" |
| A cost is voided only without linked payments | CR "void: …", "refuses what the repository refuses …" |
| Every cost and payment write serialises on the Acquisition row (with each other and with cancel), a link also on the Transaction row (with other links and with `correct`); RC sees the other's commit, RR fails to serialise (review on #37, #48) | CR "concurrency (READ COMMITTED …)", "concurrency (REPEATABLE READ …)" |
| Realm isolation | CR (foreign Acquisition, Transaction and counterparty are not found; reads `undefined`) |

## 12. Acquisition confirmation (VC-2-07, api-design §28.1)

`CF` = `acquisition-confirm-repository.test.ts`, `AD` = `domains/acquisition/acquisition.test.ts`, `CR` as §11.

| Invariant | Tests |
|---|---|
| Confirm only a `DRAFT`: buyers active; its `VALID` Ownerships start on the transfer date, are held by exactly the buyers and sum to `acquiredShare`; the PropertyReference is `COMPLETE` that day; every failure reported, in order | CF "reports every failed requirement at once …", "a partial acquisition …"; AD "planConfirm (§28.1)" |
| A repeat is a no-op, `CANCELLED` answers before `If-Match`, `If-Match` before the requirements | CF "confirms: …", "the order of checks …" |
| The same six requirements hold past the repository; an Acquisition is only inserted `DRAFT` | CF "refuses a raw confirmation for each requirement 1–6 …"; AR "the schema: …" |
| After confirmation its Ownerships close but do not void (also past the repository); cancel is refused; costs and payments stay writable | CF "after confirmation: …", "a status step raises version …"; CR "a confirm waits for a payment link …" |
| Every status step raises `version` by exactly one (Acquisition, cost, payment); a cost is only inserted `ACTIVE`, a payment only not unlinked (review on #49) | CF "a status step raises version …"; CR "refuses a void or unlink that does not raise version by one …" |
| Confirm serialises with Ownership create, close and void, `deactivate`, cancel and payment writes (RC); a raw confirm fails to serialise against a void of its Ownership, an insert carrying its id and a `deactivate`, and commits beside a close of another owner (RR, review on #50) | CF "concurrency through the repository …", "concurrency past the repository …" |
| Realm isolation | CF ("the order of checks": another Realm is `NOT_FOUND`) |

## 13. Land/building allocation (VC-2-08, api-design §27.3)

`LA` = `land-building-allocation-repository.test.ts`, `LD` = `domains/acquisition/allocation.test.ts`.

| Invariant | Tests |
|---|---|
| As entered: total > 0, land and building ≥ 0, `land + building = total` exactly (also past the repository); the shares are derived display values | LA "the first allocation: …", "refuses a wrong sum …"; LD "shares are display values …"; API "400: the exact sum …" |
| A correction supersedes the current one, which keeps its data; the history is readable; at most one current per Acquisition | LA "a correction supersedes …", "refuses … a second current row …" |
| The optimistic check: `supersedes` names the current allocation (`null` only while there is none); a retry without a key is refused | LA "the optimistic check …", "with an Idempotency-Key …"; LD "checkAllocation …" |
| The chain is consistent and in one Acquisition: no supersede without a successor (at commit), no successor elsewhere or of a current row, one successor at most | LA "keeps the chain consistent …" |
| Data fixed, rows undeleted, superseded final; inserted only current and never on a `CANCELLED` Acquisition | LA "keeps data fixed …", "refuses … an insert already superseded, an insert on a CANCELLED Acquisition" |
| Allocations serialise on the Acquisition row with each other and with cancel (RC: the waiter sees the other; RR: `40001`) | LA "concurrency …" |
| Realm isolation | LA ("the order of checks": foreign Acquisition and advisor not found; "list": foreign is `undefined`) |

## 14. Owner-level allocation (VC-2-09, api-design §27.4)

`OA` = `domains/acquisition/owner-allocation.test.ts`, `OS` = `owner-allocation-source.test.ts`.

| Invariant | Tests |
|---|---|
| Split among the Acquisition's own buyers by weight = share / `acquiredShare` (a partial acquisition's buyer carries everything); a closed Ownership still counts | OA "a partial acquisition …"; OS "reads one snapshot …" |
| Cents by largest remainder per amount, ties by `ownerPartyId`; parts ≥ 0, every column exact, every part within a cent of `A·w` | OA "largestRemainder", "property: …" (400 random cases, up to 20 owners, denominators up to 10 000) |
| Totals derived from the parts, never distributed (F4b; the review counterexample 3/7, 3/7, 1/7 → 5/4/2) | OA "the review counterexample …", "property: …" |
| Price, each cost category over `ACTIVE` costs, and the current allocation's land and building, from one snapshot | OS "reads one snapshot …" |
| `CONFIRMED` answers; a `DRAFT` only as `PROVISIONAL` with requirements 2–5 of §28.1 (the confirmation's own `structureViolations`), else `409` with the violations; `CANCELLED` is `409` | OA "status: …"; OS "the status answers …" |
| Realm isolation | OS (another Realm is not found) |

## 15. Phase 2 exit (VC-2-10, roadmap Phase 2; implemented)

The exit of `docs/roadmap.md` Phase 2, claim by claim, each shown **end to end through the HTTP API** by **ACC2** (one
scenario against PostgreSQL and the fake MRE, as ACC does for Slice 1), and backed by the sections above.

| Exit claim | ACC2 step | Backed by |
|---|---|---|
| An acquisition with **purchase price** + **transaction costs** + **land/building split** exists | A draft (price 300,000.00, buyers Anna and Ben, seller Sven, transfer date 2026-08-01); costs (transfer tax, notary, broker; a wrong one voided); a confirmed bank Transaction linked to the price and the tax; the allocation entered, then corrected (supersede) | §10, §11, §13 |
| It **drives owner-level allocation** | The confirmed Acquisition's `owner-allocation`: Anna and Ben 1/2 each, every column exact to the cent (an odd cost amount, e.g. notary 1,234.57, so a column has an odd cent, which goes by `ownerPartyId`), per-owner totals equal to their parts; the corrected allocation is the one used; a `DRAFT` without its structure is `409` | §12, §14 |
| **Ownership changes over time are queryable** | Sven 1/1 since 2020; the atomic change on the transfer date (Sven closed, Anna and Ben created with the `acquisitionId`); `asOf` before (`NONE` before 2020, Sven 1/1 on the eve), on and after the date (Anna and Ben 1/2, `COMPLETE`), and the history (three periods) | §9, §9a |
| **Ownership shares validated** | An extra 1/2 for Carl from the transfer date is `422 OWNERSHIP_TOTAL_EXCEEDS_ONE` with `details.date = 2026-08-01` and `details.shareSum = 3/2` (§26.1); a confirm before the change is `422 CONFIRMATION_BLOCKED` with the violations; after confirmation Anna's Ownership cannot be voided (`409 ACQUISITION_CONFIRMED`) but closes | §9, §12 |
| **Realm isolation** across Phase 2 | Realm B gets `404` on **every route of api-design §19–§28** called with an id of Realm A (reads and commands, each a row of one table in ACC2 that the test iterates) and empty lists of its own; nothing is written. The table is compared with the routes the app serves (Express' router stack, filtered to the Phase-2 paths), so a new route without a row turns ACC2 red. `POST /parties` takes no id: what it creates belongs to Realm B and is `404` for Realm A | §4, §8–§14 |

ACC2 also checks the traceability that every write promises: AuditRecords for the acquisition's steps (`CREATED`,
`CONFIRMED`), the costs (`CREATED`, `VOIDED`), the payments (`LINKED`) and the allocations (`CREATED`, `SUPERSEDED`),
exactly these and with their entity ids. Counter-checked: the tie-break reversed, an extra route, the Realm filter
dropped from the Acquisition read, and a missing `VOIDED` record each turn ACC2 red.

## 16. Loan (VC-3-01, api-design §41.1)

`LN` = `domains/financing/loan.test.ts`, `LR` = `infrastructure/postgres/loan-repository.test.ts`, `LA` = `api/loans.test.ts`.

| Invariant | Tests |
|---|---|
| One canonical Loan: lender and borrowers active Parties of the Realm, checked lender first, then borrowers in order, then the Acquisition, then inactive | LR "order of checks …", "links an Acquisition …"; LA "400 with the field codes" |
| Principal, contract dates and Acquisition fixed (`NOT_AMENDABLE`); every other change is `version` + 1 out of `ACTIVE`; `VOID`/`CLOSED` final; inserted only `ACTIVE` with version 1; never deleted; P3-D8's no-op write passes | LR "fixed fields never change …", "a Loan is only inserted ACTIVE …"; LA "400: fixed fields NOT_AMENDABLE …" |
| Borrowers a column of the Loan (review on #59): 1–20, no duplicate, no `NULL` element (the CHECK alone), the lender never one in both directions, a swap passes, Realm and existence by trigger, a named Party never deleted | LR "borrowers: the lender never one …", "a newly named Party must be ACTIVE …"; LN "fieldErrors" |
| Amend: `409 LOAN_NOT_ACTIVE` before anything about Parties, a no-op included; merged rules (`LENDER_IS_BORROWER`, `NOT_AFTER_DISBURSEMENT`); only newly named Parties must be active; no-op `200` whatever the version | LN "planAmend"; LR "amend …" |
| Void: once, a repeat keeps the first reason; `CLOSED` final; refused while splits reference the Loan (from VC-3-05) | LN "planVoid"; LR "void …" |
| Lock order Parties → Loan: `deactivate` racing create (RC) and past the repository (RR, `40001`); amend racing void | LR "concurrency" |
| Realm isolation of every read and command | LR "reads: …", "void …" (another Realm is not found) |

Counter-checked: each trigger branch and CHECK above, the repository's Party lock and the amend order were neutralised in turn, and a test went red each time.

### 16a. A Loan's borrowers with a date (VC-X-149, migration 0101)

`BP` = `domains/financing/borrower-periods.test.ts`, `BS` = `infrastructure/postgres/loan-borrower-period-schema.test.ts`, `BR` = `infrastructure/postgres/loan-borrower-period-repository.test.ts`, `BE` = `loan-borrower-history.e2e.test.ts`, `BT` = `domains/taxation/tax-year-loan-borrower-history.test.ts`.

| Invariant | Tests |
|---|---|
| Periods appended only after the latest `VALID` one, Parties of the Realm, frozen, the first never `VOID`; the mirror equals the latest `VALID` period at commit; backfill one period per Loan from `startDate`; `down` refused with a dated change | BS (all) |
| Order of refusals of the change and the void, replay by `Idempotency-Key`, If-Match (Loan, period), the amend corrects the latest period only | BP "planBorrowerChange …", "planVoidBorrowerChange …"; BR (all); BE "rule 3 …", "rule 4 …" |
| Each reader of a day takes the period valid on that day: attribution per share date, the end-of-letting scan, `salePrice` on `E − 1`, the capitalised component; a one-period history equals today's list | BT (all); BP "edge case 3 …"; `construction-period-repository.test.ts` "VC-X-149 (rule 8) …"; BE "rule 6, the example …", "question 4 …" |
| Change, amend and void of one Loan serialise (RC waits, RR `40001`) | BR "concurrency …" |

Counter-checked (7 mutants, each red): the latest period for every date, the side from `E` on the booking date, the scan on one list, the component on the latest period, the mirror not reset by a void, the backfill from `debtFrom`, `?partyId=` on the mirror only.

## 17. Loan terms (VC-3-02, api-design §41.2)

`TM` = `domains/financing/terms.test.ts`, `TR2` = `infrastructure/postgres/loan-terms-repository.test.ts`, `TA` = `api/loan-terms.test.ts`.

| Invariant | Tests |
|---|---|
| Rate exact: a decimal string with at most three decimals in `[0, 100)`, never a JSON number; stored with scale ≤ 3 | TM "rates"; TA "400 with the field codes"; TR2 "the payment matches the model …" |
| Interest `round_half_up(balance × rate / 100 / 12)` in cents, exactly half a cent rounds up; monthly payments from `firstPaymentDate`, clamped to the month end | TM "monthlyInterest", "addMonths", "deriveSchedule" |
| Periods only appended: not before the debt, after the last start and after its first payment (review on #61); only the last one voidable; `validUntil` derived over `VALID` periods | TM "checkAppend …", "planVoidTerms and withValidUntil"; TR2 "order of checks …", "void: …"; TR2 schema "inserts: …", "updates: …" |
| `principalAtStart` not on the first period, never above `principalOriginal`; restarts the carried-over balance | TM "plannedBalanceOn", "checkAppend …" |
| An annuity must exceed the first interest on the balance it starts from (equal refused, one cent above passes; review on #58) | TM "an annuity must exceed …"; TR2 "order of checks …" (carried-over 99 499.38 → 248.75) |
| `scheduledPayment` exactly for `ANNUITY`; data never edited; `VALID` → `VOID` with `version` + 1 only; never deleted | TR2 schema; TA "400 with the field codes" |
| Lock order: the Loan row first, in the repository and in both triggers (review on #61): two appends (RC sees the first, RR `40001`), append against a void of the Loan, a raw void of the last period against a raw append behind it (RC refused, RR `40001`) | TR2 "concurrency …" |
| Realm isolation | TR2 "order of checks …", "void: …" |

Counter-checked: each trigger branch and CHECK, both Loan writes in the triggers, the repository's Loan lock, and in the domain the strict annuity bound, `round_half_up`, the carry-over boundary and the first-payment rule were neutralised in turn; a test went red each time.

## 18. Loan allocation sets (VC-3-03, api-design §41.3)

`AL` = `domains/financing/allocation.test.ts`, `AR` = `infrastructure/postgres/loan-allocation-repository.test.ts`, `AA` = `api/loan-allocations.test.ts`.

| Invariant | Tests |
|---|---|
| Shares exact: `PURCHASE_PRICE` derives `price_i / Σ price` in cents, reduced (300 000.00 / 175 000.00 → `12/19`, `7/19`), a denominator above 10 000 stored exactly; `MANUAL` is §26.1's `"n/d"` (`d ≤ 10000`), reduced | AL "allocation shares"; AR "appends a manual and a purchase-price set …", "stores a purchase-price denominator above 10 000 exactly"; AA "400 with the field codes" |
| A set sums to exactly `1/1` (`1/3 + 1/3 + 1/3` passes, `1/3 + 2/3 + 1/10000` not), checked at the API and **at commit** by the deferred trigger; a set without rows and a row added to a committed set are refused | AL "sums manual shares exactly"; AA "400 …" (`SHARE_SUM_NOT_ONE`); AR schema "the sum is exactly one at commit …", "a committed set takes no further row …" |
| One entry per property; an Acquisition only of the entry's property (0020's key); the basis and `acquisition_id` agree; `CANCELLED` Acquisitions refused when the set is written | AR "order of checks …"; AR schema "a share is a reduced fraction …", "an Acquisition only of the entry's property …"; AA "400 …" (`DUPLICATE`, `NOT_ALLOWED_FOR_BASIS`) |
| Sets only appended: not before the debt, after the last `VALID` start; only the last one voidable; `validUntil` derived over `VALID` sets; data never edited, rows never updated or deleted, sets never deleted | AL "sets over time"; AR "order of checks …", "void: …"; AR schema "inserts: …", "updates: …", "a committed set takes no further row …" |
| Order of checks: Loan → not `ACTIVE` → before the debt → not appended → the PropertyReferences in the order given → the Acquisitions in the order given | AR "order of checks …" |
| Reads: the set on a day (`null` before the first), the history with `?status`, the Loans of a property with `asOf` before, on and after a change of set, `VOID` sets and `VOID` Loans left out; `asOf` with `status` is `400` | AL "finds the set covering a day …", "lists a property per set …"; AR "reads: …"; AA "GET …" |
| Lock order: the Loan row first, in the repository and in both triggers: two appends (RC sees the first, RR `40001`), an append against a void of the Loan, a raw void of the last set against a raw append behind it (RC refused, RR `40001`) | AR "concurrency …" |
| Realm isolation | AR "order of checks …", "void: …", "reads: …" |

Counter-checked: each refusal of the four triggers of 0026 and the share CHECK's parts (the deferred trigger set to `INITIALLY IMMEDIATE` makes a valid multi-row set fail; the sum and the basis/`acquisition_id` checks each neutralised on their own; both Loan writes), the composite key to the Acquisition, `UNIQUE (set_id, property_reference_id)`, the repository's Loan lock, its Realm and property filters, `CANCELLED`, the order PropertyReferences → Acquisitions and the `VOID` Loan filter, in the domain the reduction, the day boundaries, the append boundary, the last-set rule, the `VOID` set filter and the order, and at the API the sum, both `DUPLICATE`s, `NOT_ALLOWED_FOR_BASIS` and `asOf` with `status` were neutralised in turn; a test went red each time.

## 19. Loan schedule (VC-3-04, api-design §41.4)

`SC` = `domains/financing/schedule.test.ts`, `TR2` = `infrastructure/postgres/loan-terms-repository.test.ts`, `TA` = `api/loan-terms.test.ts`.

| Invariant | Tests |
|---|---|
| The hand-computed example of §41.4 row for row (3.525 rounds up; the last payment 111.12; Σ interest 11.12) | SC "the hand-computed example …" |
| A full annuity repays exactly its principal; every payment but the last is the scheduled one, the last at most it | SC property "over 400 seeded random full annuities …" |
| Against an independent oracle (dates with their own month-end clamp, `round_half_up` as its own formula): balances chain and carry over, `principalAtStart` restarts, a period stops at the next one, at `maturityDate` and at 600 payments and nowhere earlier, the summary and `endReason` | SC property "over 400 seeded random plans …"; SC "carries the balance …", "interest-only …", "an annuity cut by maturity …", "clamps …" |
| `endReason` on ties: `PAID_OFF` before `MATURITY` before `PAYMENT_CAP`; a follow-up period after 0 without `principalAtStart` has no payments (review on #65); `NO_TERMS` | SC "ties …", "a follow-up period after the plan reached 0 …", "NO_TERMS …" |
| A window keeps the numbers and the summary; `to` before `from` is `400 BEFORE_FROM` | SC "a window …"; TA "GET …/schedule" |
| Only `VALID` periods, the Loan and its periods in one snapshot; Realm isolation | TR2 "schedule inputs …" |
| Never stored: no table, no command | §41.4 (no migration) |
| **The payment interval** (VC-X-53, api-design §58O, migration 0070): a terms period's plan pays every `paymentIntervalMonths` months from `firstPaymentDate` (the k-th on `addMonths(firstPaymentDate, k × n)`, never counted from the previous clamped date), each entry's interest over its full interval in one rounding, the cap 600 months of intervals; with 1 (every period stored before it) every entry, summary, planned balance, `fixedRateEnd` and closing cut the same as before, cent for cent, against today's derivation as an oracle; the value only 1, 3, 6, 12 (CHECK), frozen with the period, `down` refused while one is not 1 | PI = `domains/financing/payment-interval.test.ts` (all); LTI = `infrastructure/postgres/loan-terms-interval-repository.test.ts` (all); TA "paymentIntervalMonths (§58O) …"; LPI = `loan-payment-interval.e2e.test.ts` |
| **The plan reconciled with the bookings** (VC-X-53, §58O question 12 (b), (c)): every booked payment re-anchors the plan on the actual remaining debt on its booking date (a regular debit counts as its nearest entry paid, a special repayment matches no entry), the matched entry never planned twice; without a booked payment the plan is the contract plan byte for byte; `BOOKED_SPLIT_DIFFERS_FROM_PLAN` once, on the deviating entry; Taxation reads the contract plan only (due dates, §58L periods) | RB = `domains/financing/rebase.test.ts` (all); LTI "Taxation reads the contract plan …", "the schedule, remaining debt and proposal through the real tables …"; LPI "Loan F …" |

Counter-checked: in the domain `round_half_up` replaced by truncation, the cap on the last principal, the carry-over, `principalAtStart`, the stop at the next period and at `maturityDate` (also made exclusive), the clamping, the 600 cap (as 601) and the tie between the cap and maturity each turned the oracle property test red. The ties `MATURITY` before `PAID_OFF`, the window bounds, the `VALID` filter and the Realm of the read, `BEFORE_FROM`, the Money of the response and the LoanTerms audit's `notes` (#64 nit) each turned their own tests red.

## 20. Loan payments (VC-3-05, api-design §41.5)

`LP` = `infrastructure/postgres/loan-payment-repository.test.ts`, `TS` = `domains/ledger/transaction-split.test.ts`, `PP` = `domains/financing/payment-proposal.test.ts`, `PA` = `application/payment-proposal.test.ts`, `SA` = `api/transaction-splits.test.ts`, `TA` = `api/loan-terms.test.ts`, `XA` = `api/transactions.test.ts`, `XL` = `api/transaction-lifecycle.test.ts`.

| Invariant | Tests |
|---|---|
| A split with `loanId`: a Loan of the Realm, not `VOID`, `LOAN_INTEREST`/`LOAN_PRINCIPAL`, an `OUTFLOW` unless a reversal, never with a PropertyReference; in the repository and past it | TS "checkLoanSplits …"; LP "order of checks …"; LP schema "a Loan of the Realm and not VOID …"; SA "400 …" (`NOT_ALLOWED_WITH_LOAN`) |
| Order of checks: the existing ones, then an unknown Loan, the category, the direction, a `VOID` Loan, each first by position; nothing written on a refusal | TS "in the order of §41.5 …"; LP "order of checks …" |
| `loanId` is part of the split set: the same set is a no-op, a changed `loanId` a change; reads and the AuditRecord carry it | LP "stores loanId …"; SA "200 …" |
| Corrections: copied splits keep `loanId`; a replacement's own splits name another Loan or none, and must be `OUTFLOW`; the `INFLOW` reversal mirrors `loanId` (0014 compares it); what counts before and after | LP "correct: …", "reverse: …"; LP schema "a reversal mirrors loan_id …"; XL "maps the refusals of §35.4" |
| A Loan with splits, a reversal's included, cannot be voided, in the repository and past it; the guard's no-op write and an amend pass | LP "LOAN_HAS_SPLITS …", "reverse: …" |
| Lock order Transaction → Loan, the guard writing the Loan row: void against a split write in both orders (RC sees the other's result, RR `40001`); two writers naming two Loans in opposite order do not deadlock (id order); the trigger order in `pg_trigger` | LP "concurrency …"; LP schema "trigger order …" |
| The correction path too (review on #68): `correct` and `reverse` lock every Loan they write, the original's (mirrored by the reversal) and the replacement's, in id order before any split; two reverses, and two corrects with a replacement without a Loan, of payments naming two Loans in opposite order both end `CORRECTED` | LP "concurrency of corrections …" |
| The proposal: the nearest entry (the earlier on a tie), interest `min(entry.interest, amount)`, principal the rest, `INTEREST_ONLY` leaving it unallocated, the flags, the refusals in order; a read only | PP "proposePayment …"; PA "getPaymentProposal …"; TA "GET …/payment-proposal"; LP "the proposal's inputs …" |

Counter-checked (32 mutants, each red): in 0027 the guard's Loan write replaced by `FOR SHARE` (the RR test), each refusal of the guard, the reversal exemption, the trigger renamed to sort before `transaction_split_frozen`, the CHECK, the foreign key without the Realm, `loan_void_unreferenced` removed or firing on every update, the mirror without `loan_id`; in the repositories the Loan lock removed or taken in position order (the deadlock test), `checkLoanSplits` skipped in the splits command and in `correct`, `correct` locking only the replacement's Loans (both correction deadlock tests `40P01`), the reversal dropping `loan_id`, the void ignoring splits, the read without `loan_id`; in the domain `sameSplits` without `loanId`, the order of checks, the reversal exemption, and the proposal's tie, interest cap, `INTEREST_ONLY` principal, `ALREADY_SPLIT` and statuses; at the API `NOT_ALLOWED_WITH_LOAN`, the lower-cased `loanId`, the zero split and the signed difference; in the application the `VOID` refusal.

## 21. Remaining debt and lender statements (VC-3-06, api-design §41.6)

`DB` = `domains/financing/debt.test.ts`, `LD` = `infrastructure/postgres/loan-debt-repository.test.ts`, `AD` = `application/loan-debt.test.ts`, `PD` = `api/loan-debt.test.ts`.

| Invariant | Tests |
|---|---|
| Actual = `principalOriginal` − counted `LOAN_PRINCIPAL` up to and including the day; 0 before `debtFrom`; negative when more was paid; interest never counts | DB "debtOn …"; LD "booking dates up to and including asOf" |
| Only the splits that count (§41.5): not unconfirmed, not a reversed original or its reversal, the replacement's, not another Loan's | LD "only the splits that count …" |
| Planned = the plan's balance after its last payment on or before the day (a later period's `principalAtStart` from its `validFrom`); `null` with `NO_TERMS`; with `MATURITY` 0 from `maturityDate` inclusive, `PAYMENT_CAP` keeping `balanceDue` (review on #69) | DB "debtOn …", "MATURITY (review on #69)" |
| Per property: `actual` and `planned` by largest remainder (ties by `propertyReferenceId`, a negative total by its absolute value), the difference derived (F4b); columns sum exactly, each part within a cent, `difference_i = actual_i − planned_i` (seeded property test, a negative `actual` included) | DB "per property …" (the 3/7, 3/7, 1/7 counterexample, the property test) |
| The set covering `asOf`; `409 LOAN_NOT_ALLOCATED` per property only; a `VOID` Loan counts nowhere | DB "remainingDebt …"; LD "per property: the set covering asOf …"; AD; PD |
| Payments of a year: per category and Transaction count; per property each split by the set of its booking date, then summed; `LOAN_NOT_ALLOCATED` with the first booking date without a set | DB "paymentsInYear …"; LD "the payments of a year per property …"; PD |
| **`planned` is the forecast from the last booked payment** (VC-X-53, §58O question 12 (b); Entscheidung des Projektinhabers, 2026-11-05, question 12, condition 2): `planned` reads the plan rebased on the actual remaining debt after the last payment booked on or before the day, so `difference` shows only what happened since; `plannedAsContracted` and `differenceAsContracted` are the former values (the contract plan, the difference cumulative), equal to `planned` and `difference` for a Loan booked exactly as planned | RB (all); DB "a special repayment shows as actual below the contract plan …"; ACC3 (the special repayment); LPI |
| One `REPEATABLE READ READ ONLY` snapshot: a statement committed while the read waits is not seen | LD "one snapshot …" |
| Statements: the order of checks (404 → `VOID` Loan → before `debtFrom`), idempotency (the comparison derived again on replay), void as a no-op, `If-Match`, the audit; the comparison derived at each read and following a later correction; the latest `VALID` one on or before `asOf` | DB "statements …"; LD "statements"; AD; PD |
| P3-D8: a statement (insert and void) writes the Loan row; against a void of the Loan RC sees it, RR past the repository `40001` in both orders | LD "concurrency of a statement and a void of the Loan" |
| The schema past the repository: a Loan of the Realm, not `VOID`, not before the debt, only inserted `VALID` v1, `balance` ≥ 0 with two decimals, `source` trimmed; never edited or deleted, the only step `VALID` → `VOID` with `version` + 1 | LD "the schema past the repository …" |

Counter-checked (38 mutants, each red): in 0028 the append trigger's Loan write replaced by `FOR SHARE` (the RR test, statement first) or a plain read (the RC test), each refusal of the append trigger, the frozen trigger allowing an edit, a delete or any step, or without its Loan write, the `balance` and `source` CHECKs, the foreign key without the Realm; in the repository the counted splits without the status or the reversal filter, the create without the Loan lock, the inputs read in READ COMMITTED, the void without the version check, the replay with a stale comparison; in the domain the old maturity rule, `maturityDate` exclusive, the difference distributed directly, a negative total not by its absolute value, interest counted, the booking date exclusive, no `debtFrom` guard, the plan read before the day's payment, the latest statement ignoring `VOID` or the creation order on a tie, a year attributed by its last day's set, splits counted as payments, the statement checks swapped, the void's no-op after the Loan check, a `VOID` Loan read; in the application the `VOID` list and `asOf` in UTC; at the API an unsigned `actual`, `perProperty` defaulting to true and the year's range.

## 22. Closing a Loan and refinancing (VC-3-07, api-design §41.7)

`LC` = `infrastructure/postgres/loan-close-repository.test.ts`, `CL` = `domains/financing/close.test.ts`, `TS` = `domains/ledger/transaction-split.test.ts`, `PA` = `application/payment-proposal.test.ts`, `LA` = `api/loans.test.ts`.

| Invariant | Tests |
|---|---|
| Close's order of checks: `404`, `VOID`/`CLOSED` with other values `LOAN_NOT_ACTIVE`, before the debt, the refinancing Loan (unknown, foreign, `VOID`, `CLOSED`), `SPLITS_AFTER_CLOSING`, `REPAID` only at 0 (a rest and an overpayment signed); a repeat a no-op; `If-Match`; the AuditRecord with `settledAmount` | CL "planClose …"; LC "close: the order of checks"; LA "POST …/close" |
| `SPLITS_AFTER_CLOSING` counts current, open and `IGNORED` splits (`ignore` → `close` → `restore` cannot carry one past the date), not a `CORRECTED` original and its reversal: the refinancing scenario passes after the correction (review on #71) | LC "SPLITS_AFTER_CLOSING …", "the refinancing scenario …" |
| After the close no split names the Loan on a later booking date, through the splits command, `correct` and an amend of the booking date, in the repository and past it; on the date allowed; a reversal exempt | TS "a CLOSED Loan …"; LC "after closing", schema "the split guard …" |
| The reads: remaining debt 0 after the date (`principalPaid` kept, `NO_TERMS` `null`, per property zeros), `closing` with `actualOnClosingDate` following a later correction; the schedule cut with `endReason = CLOSED`, a plan ended before keeping its reason; the proposal `LOAN_CLOSED` after the date | CL "effects of CLOSED"; LC "the remaining debt …"; PA "a CLOSED Loan …", "getLoanSchedule …" |
| Statements up to the date, later `STATEMENT_AFTER_CLOSING`; terms and allocations refused | CL "statements …"; LC "statements up to the date …"; LC schema "the split guard …" |
| A successor is never voided: `LOAN_REFINANCES` after the close, in the repository and past it; allowed before it, and a close naming it then `REFINANCING_LOAN_NOT_ACTIVE` (review on #71) | CL "void of a successor …"; LC "a successor is never voided …"; LA "void of a successor …" |
| P3-D8: close against a split write and against a booking-date amend (RC sees the other's result, RR `40001`, both orders); `REFINANCED` against a void of the named Loan (RC both orders, RR `40001`); two booking-date amends naming two Loans in opposite order do not deadlock (id order) | LC "concurrency (P3-D8)" |
| The schema: the closing fields only with `CLOSED`, `REFINANCED` ↔ its Loan, `OTHER` with a note, not itself, not before the debt, the Realm, the note trimmed, final after the close; `loan_close_guard`'s three refusals, an `IGNORED` split after the date included | LC "the schema past the repository …" |

Counter-checked (39 mutants, each red):
- **in 0029:**
  - `loan_close_guard` counting every status or leaving out `IGNORED` (the raw schema test, review on #72), without its split check, its `REPAID` check or its successor check, and with its successor write replaced by `FOR SHARE` (the RR void test);
  - the split guard's Loan write replaced by `FOR SHARE` (the RR test, split first), without its closing rule or its reversal exemption;
  - the booking-date trigger in position order (the deadlock test, `40P01`), without its rule, or reading instead of writing (the RR test);
  - `loan_void_unreferenced` without `LOAN_REFINANCES`; the statement rule;
  - the CHECKs for `OTHER`, `REFINANCED`, the self reference and the debt; the foreign key without the Realm;
- **in the repositories:** close counting every status or not locking the successor; void ignoring the successors; amend without its closing check; `lockLoansOf` without the closing date;
- **in the domain:** `REPAID` checked before the splits; the no-op; the successor's status; the split rule without the reversal exemption, refusing on the date, or removed; the remaining debt without the closing rule; the schedule keeping its end reason or not cut; `planVoid` ignoring successors; statements after the date;
- **in the application:** the proposal without `LOAN_CLOSED`;
- **at the API:** the self reference, `refinancedByLoanId` and the note for `OTHER` not required.

## 23. Phase 3 exit (VC-3-08, roadmap Phase 3; implemented)

The exit of `docs/roadmap.md` Phase 3, claim by claim. Each claim is shown **end to end through the HTTP API** by
**ACC3**, one scenario against PostgreSQL and the fake MRE as ACC2 does for Phase 2, and is backed by the sections
above. The scenario's figures are hand-computed and stated here, so the test checks them literally.

**The scenario (Realm A):**
- Two PropertyReferences P1 and P2, each with a `DRAFT` Acquisition: prices 200,000.00 and 100,000.00.
- Loan L1 from Bank to Anna:
  - principal 240,000.00, start date 2027-01-01;
  - terms from 2027-01-01: `ANNUITY` at 3.000 % with a payment of 1,200.00 from 2027-01-31.
- The plan (§41.4), hand-computed:

  | Payment | Interest | Principal | Balance after |
  |---|---|---|---|
  | 2027-01-31 | 600.00 | 600.00 | 239,400.00 |
  | 2027-02-28 | 598.50 | 601.50 | 238,798.50 |
  | 2027-03-31 | 597.00 (596.99625 rounds up) | 603.00 | 238,195.50 |

| Exit claim | ACC3 step | Backed by |
|---|---|---|
| **A shared loan allocates to properties without duplication** | <ul><li>A `PURCHASE_PRICE` set from 2027-01-01 gives P1 2/3 and P2 1/3.</li><li>A `MANUAL` override from 2027-04-01 gives 1/2 and 1/2.</li><li>`GET /property-references/{id}/loans` lists L1 once per set for each property, with its share. There is one Loan, never one per property.</li><li>An override set not summing to 1/1 is `400 SHARE_SUM_NOT_ONE`. Before the first set, a per-property read is `409 LOAN_NOT_ALLOCATED`.</li></ul> | §16, §18 |
| **Interest/principal split flows into the ledger via `TransactionSplit`** | <ul><li>A bank CSV import brings four `OUTFLOW` rows: 1,200.00 on 2027-01-31, 2027-02-28 and 2027-03-31, and a special repayment of 5,000.00 on 2027-03-15.</li><li>For each regular row the payment proposal (§41.5) gives the plan's interest and principal. They are applied through `PUT …/splits` with `loanId`, and the Transaction is confirmed. The special repayment is split as all principal.</li><li>**A correction is re-counted.** February is first confirmed with interest and principal swapped (601.50 / 598.50). The remaining debt then shows 3.00 more owed. A `correct` with the right splits brings it back to the plan.</li><li>A split with `loanId` on an `INFLOW` is `422 INVALID_LOAN_SPLIT`.</li></ul> | §20 |
| **Remaining debt is derived, never stored as truth** | <ul><li>`remaining-debt?asOf=2027-03-31`: `principalPaid` 6,804.50, `actual` 233,195.50, `planned` 238,195.50, `difference` −5,000.00 (the special repayment).</li><li>With `perProperty=true` (the 2/3 : 1/3 set):<ul><li>`actual` 155,463.67 and 77,731.83 (the odd cent goes by largest remainder);</li><li>`planned` 158,797.00 and 79,398.50;</li><li>each `difference` derived: −3,333.33 and −1,666.67.</li></ul>Every column sums exactly to its total.</li><li>`payments?year=2027&perProperty=true`: interest 1,795.50 and principal 6,804.50 from 4 payments. P1 gets 1,197.00 and 4,536.33, P2 598.50 and 2,268.17 (the special repayment's odd cent goes to the larger remainder, ⅓). Each split goes by the set of its booking date, so the figures stay the same after the override from 2027-04-01.</li><li>A lender statement of 233,195.49 on 2027-03-31 compares at −0.01. It is shown and never replaces the derived value: after it the read still answers 233,195.50.</li><li>No table stores a remaining debt: `information_schema.columns` holds no column named like `remaining`, `outstanding` or `debt`. `loan_balance_statement.balance` is evidence (ADR-016), not a stored remaining debt. The value follows the ledger: the February correction moves it.</li></ul> | §19, §21 |
| **Refinancing and closing** (P3-D7; the end of the Loan's life in Phase 3) | <ul><li>Loan L2 from Bank2, principal 233,195.50 from 2027-04-01.</li><li>L1 is closed on 2027-03-31 as `REFINANCED` by L2. The AuditRecord's `settledAmount` is 233,195.50.</li><li>Afterwards:<ul><li>L1's remaining debt on 2027-04-01 is 0, and its `closing` names L2;</li><li>a split naming L1 on 2027-04-30 is `409 LOAN_CLOSED`;</li><li>a void of L2 is `409 LOAN_REFINANCES`;</li><li>L1's schedule ends with `endReason = CLOSED`.</li></ul></li></ul> | §22 |
| **Realm isolation** across Phase 3 | <ul><li>Realm B gets `404` on **every route of api-design §41** called with an id of Realm A, reads and commands. Each route is a row of one table that ACC3 iterates. Realm B's own lists are empty, and nothing is written.</li><li>The table is compared with the routes the app serves (Express' router stack, filtered to `/loans` and `/property-references/{id}/loans`). A new route without a row turns ACC3 red.</li><li>`POST /loans` from Realm B naming Realm A's Parties is `404`.</li></ul> | §16–§22 |

**Order of the steps:** the `MANUAL` override from 2027-04-01 is recorded before L1 is closed on 2027-03-31, since a `CLOSED` Loan takes no new set (§41.7).

ACC3 also checks the traceability every write promises. On the Loan aggregates (`Loan`, `LoanTerms`, `LoanAllocationSet`, `LoanBalanceStatement`) it expects exactly these AuditRecords, each with its entity id, and on the February Transaction its correction:
- L1 and L2: `CREATED`; L1: `CLOSED` with `settledAmount`;
- the terms: `CREATED`;
- the two allocation sets: `CREATED`;
- the statement: `CREATED`;
- the February Transaction: its correction.

**Counter-checks**, each of which turns ACC3 red:
- the year's payments attributed by the set of the year's last day instead of each booking date. This replaces the counter-check planned in #73, the derived difference distributed directly: ACC3's planned parts are exact (238,195.50 is divisible by 3), so there the direct and the derived difference coincide. F4b stays counter-checked by §21's 3/7, 3/7, 1/7 counterexample;
- reversals counted as payments;
- the closing rule of `checkLoanSplits` removed (the database guard is counter-checked in §22, LC);
- the Realm filter dropped from the remaining-debt read;
- an extra Phase-3 route without a row;
- a missing `CLOSED` AuditRecord.

## 24. Rent reconciliation: manual match and release (VC-4-01, api-design §37.1)

`RR` = `infrastructure/postgres/rent-reconciliation-repository.test.ts`, `RD` = `domains/rent-reconciliation/reconciliation.test.ts`, `RU` = `application/rent-reconciliations.test.ts`, `RA` = `api/rent-reconciliations.test.ts`, `RE` = `rent-reconciliation.e2e.test.ts`, `MC` = `integrations/mre/http-mre-client.test.ts`.

| Invariant | Tests |
|---|---|
| Only counted `INFLOW` rent cash is matched, in §37.1's order: unknown or foreign, not counted (unconfirmed, a reversal, a `CORRECTED` original), `OUTFLOW`, no rent split, the same term twice, beyond the available amount; rent cash is the `RENT_*` splits only | RD "checkMatch …"; RR "create: the cash rules in their order" |
| Cash is never consumed twice (BR-RENT-005): available = rent cash − `CONFIRMED`; a release makes it available again; one Transaction over several terms or Tenants, several Transactions per term | RD "available …"; RR "rent cash is …", "several Transactions per term …" |
| MRE is read between the two DE checks, with the caller's token and Realm: a refusal or a replay never asks MRE; a term MRE does not return (`422`) or an MRE outage (`503`) writes nothing; the term read is parsed to existence only | RU "create: …"; RE "a manual match …", "a term MRE does not return …"; MC "rentTermExists …" |
| A matched Transaction is not corrected or reversed until released (P4-D7), in the repository and past it; the Transaction itself is never changed | RR "correct and reverse are refused …", "writes AuditRecords …"; RE "a reversal of a matched Transaction …" |
| Release: DE-only; a repeat a no-op keeping the first reason; `If-Match`; `SUGGESTED`/`REJECTED` not releasable; AuditRecords `CONFIRMED` (manual) and `RELEASED` | RD "planRelease …"; RR "release and reads", "writes AuditRecords …"; RA "POST …/release" |
| Realm isolation: get, release, list and create from another Realm see nothing of Realm A | RR "findById and list in the Realm …"; RE "Realm isolation …" |
| P4-D8: two creates on one Transaction (RC: the second sees the first; RR `40001`); the same match twice (`ALREADY_MATCHED`); a create against a reversal, both orders (RC), and against the step to `CORRECTED` (RR `40001`); a release lets a waiting create use the cash | RR "concurrency (P4-D8)" |
| The schema: born only `SUGGESTED` or `CONFIRMED` with version 1 (review on #77), the cash guard's four refusals (a reversal included), the partial unique index, the CHECKs (term and Tenant form, amount > 0, status fields, EUR, `NOT_WRITTEN` only), the fixed fields, the status steps with `version` + 1, no `DELETE` | RR "schema past the repository (migration 0030)" |

Counter-checked (17 mutants, each red):
- **in 0030:** the insert guard (any status and version at the insert); the cash guard's Transaction write replaced by `FOR SHARE` (the RR tests), without its sum check or its reversal rule; `ledger_transaction_rent_reconciled` without its refusal; the unique index not unique; the frozen fields free;
- **in the repositories:** create without the Transaction lock; the correction path not reading the reconciliations; rent cash over every category; `findById` without the Realm; no `RELEASED` AuditRecord;
- **in the domain:** the same term not checked; release without `version` + 1;
- **in the application:** MRE asked before the precheck;
- **in the MRE client and the fake MRE:** a `404` read as found; the fake without the `rents.term` filter (review on #76).

## 25. Rent reconciliation: coverage reads (VC-4-02, api-design §37.2)

`RR`, `RD`, `RU`, `RA`, `RE`, `MC` as §24.

| Invariant | Tests |
|---|---|
| MRE settlement and DE cash stay two records: the per-term read shows MRE's amount due and payments next to DE's matches; MRE's payments never enter `matchedTotal` or the coverage (BR-RENT-001, the Phase-4 exit) | RU "AVAILABLE …"; RE "coverage of a term …" |
| Coverage from DE cash against MRE's amount due: `UNMATCHED`, `PARTIALLY_MATCHED`, `MATCHED` (also 0 of 0), `OVERPAID`, with a signed `openAmount`; `matchedTotal` over `CONFIRMED` only | RD "coverageOf …", "matchedTotalOf …"; RE "coverage of a term …" |
| An MRE outage never hides DE's side (`UNAVAILABLE`), an unknown term is `NOT_RETURNED`, a refused caller stays `403` | RU "NOT_RETURNED and UNAVAILABLE …"; RA "UNAVAILABLE answers nulls …"; RE "coverage of a term …" |
| MRE floats exactly from their decimal text, exponent notation included, rounded half-up to the cent, never `-0.00`; the term parsed to the amount due and payments only (no name, contacts or description); a payment date `DD/MM/YYYY` or `null` | MC "readRentTerm …", "decimalText …" |
| Per Transaction: counted, rent cash, matched, available (`null` unless counted); never asks MRE; Realm-scoped DE sides | RU "per Transaction …"; RR "coverage reads, DE side"; RE "coverage of a term …" |

Counter-checked (9 mutants, each red): MRE's payments summed into `matchedTotal`; `RELEASED` summed; the coverage boundary off by a cent; the MRE amount truncated; exponent notation refused (the `e-15` case); an outage turned into a `503`; `available` although not counted; `termSide` without the Realm; the payment date's day and month swapped.

## 26. Rent reconciliation: suggestions (VC-4-03, api-design §37.3)

`RR`, `RD`, `RU`, `RA`, `RE`, `MC` as §24; `RS` = `domains/rent-reconciliation/suggestion.test.ts`, `RSS` = `infrastructure/postgres/rent-suggestion-store.test.ts`.

| Invariant | Tests |
|---|---|
| A suggestion only for an exact amount (available rent cash = the term's open amount, MRE's amount due − DE's `CONFIRMED`, never MRE's payments) booked from the 15th of the month before to the end of the term's month | RS "one Transaction and one term …", "the booking window …", "an amount a cent off …"; RU "suggest: MRE months …" |
| Only unique pairs: an ambiguity is left alone or decided by the IBAN history of the same Tenant (`HIGH`); never by input order | RS "two Transactions for one term …", "the IBAN history decides …", "two separate unique pairs …" |
| Open suggestions stay in the graph as competition, in both steps, and are never written again; the months before `from` and after `to` are read and block, never suggested (review on #80) | RS "an open suggestion T1–A blocks …", "a Transaction booked on the 20th of `to` …"; RU "suggest: MRE months …"; RE "suggestions (§37.3) …" |
| A rejected, released or confirmed pair is never suggested again; a repeat writes nothing; a pair changed between the snapshot and the write is skipped | RS "a handled pair …"; RSS "writeSuggestions …", "reject …"; RE "suggestions (§37.3) …" |
| A suggestion never counts or consumes cash until confirmed | RSS "writeSuggestions …", "suggestionSnapshot …"; RE "suggestions (§37.3) …" |
| Confirm: DE's checks, then MRE live (no MRE call on a refusal or a no-op), then the checks again under the locks; may lower, never raise the amount (`422 ABOVE_SUGGESTION`); `409 SUGGESTION_STALE` when the term was matched in between; `If-Match`; AuditRecord `CONFIRMED` with `manual = false` | RD "planConfirm …", "staleBy …"; RU "confirm: …"; RSS "confirm: …"; RA "confirm: …"; RE "suggestions (§37.3) …" |
| Reject: final, a repeat a no-op keeping the first reason; `CONFIRMED`/`RELEASED` not rejectable; AuditRecord `REJECTED` | RD "planReject …"; RSS "reject: …"; RA "reject: …" |
| MRE month read with the caller's token and Realm, parsed to Tenant, term and amount due only; MRE down or refusing writes nothing | MC "listRentTerms …"; RU "suggest: a year boundary …"; RA "suggest: 400 …"; RE "suggestions (§37.3) …"; `mre.contract.test.ts` |
| P4-D8: a run waiting on another run's pair skips it (the index); a confirm waiting on a manual match of the same cash is `RENT_CASH_EXCEEDED` (RC), RR `40001`; a confirm against a reversal of its Transaction (RC: `TRANSACTION_NOT_COUNTED`; RR, the step to `CORRECTED` after a confirm, `40001`) | RSS "concurrency: …" |
| The schema (0031): the suggestion and rejected fields, the `SUGGESTED` index, `matched_amount` only lowered in the step to `CONFIRMED`, a `SUGGESTED` insert only on counted `INFLOW` rent cash | RSS "schema (0031) …" |

Counter-checked (30 mutants, each red):
- **in the rule:** a handled pair suggested again; open suggestions left out of the uniqueness check, in either step; ambiguity broken by input order; the history ignored; the booking window a day early at either end; the neighbours' terms suggested;
- **in the application:** the confirmed matches not subtracted from the open amount; the neighbouring months not read; the candidate dates only the window's; confirm without the live MRE read;
- **in the domain:** confirm raising the amount; the stale check dropped; a `CONFIRMED` reconciliation rejectable;
- **in the repository:** a rejected pair not handled in the snapshot; an existing pair not skipped on the write; the available cash not re-checked on the write; the snapshot without the Realm; a suggestion counted as consumed cash in the snapshot; confirm without the Transaction lock;
- **in 0031:** a suggestion counted as consumed cash by the cash guard; a `SUGGESTED` insert past the cash guard's checks; `matched_amount` raised on confirm, or the rule dropped; the `SUGGESTED` index not unique; the rejected-fields and suggestion-fields CHECKs;
- **in the MRE client:** the month's amount truncated; the month not zero-padded.

## 27. Rent reconciliation: write-back to MRE (VC-4-04, api-design §37.4)

`RR`, `RD`, `RA`, `RE`, `MC` as §24; `RW` = `domains/rent-reconciliation/write-back.test.ts`, `RWS` = `infrastructure/postgres/rent-write-back-store.test.ts`, `RB` = `application/rent-write-back.test.ts`, `CT` = `integrations/mre/mre.contract.test.ts` (the real MRE baseline, CI job `compose-smoke`).

| Invariant | Tests |
|---|---|
| One MRE payment per reconciliation: the marker `DE-RPR-<id>`, the booking date `DD/MM/YYYY`, `transfer`, the amount written from its decimal text | RW "the DE payment …"; RE "write-back (§37.4) …" |
| MRE's PATCH replaces the whole settlement, so the term goes back as read: every payment (normalised as MRE stores it, review on #82), the promo, the extra charge, the description, the notes without their trailing `\n`; `_id` in the body | RW "writeBody …", "storedPayments …"; MC "readRentTermForWriteBack … writeRentTermPayments …"; CT "PATCH /rents/payment/:id/:term …"; RE "write-back (§37.4) …" |
| Exactly once (BR-MRE-006): `WRITTEN` is a no-op without an MRE call; every attempt reads before it writes; a crash between the PATCH and the record, retried after the lease, adds no second payment; a lost answer is `WRITTEN` by the second read | RB "the marker already there once …", "a lost answer …"; RE "exactly once …", "write-back (§37.4) …" |
| Verified after the write: the marker once, every other payment and the settlement as read; otherwise `MRE_TERM_CHANGED`; a marker edited in MRE is `MRE_PAYMENT_CHANGED`; DE never repairs MRE | RW "verifyWritten …", "markerIn …"; RB "an answer without DE's payment …" |
| Under a VAT ratio with a promo or an extra charge nothing is written (`MRE_TERM_NOT_ROUND_TRIPPABLE`, back to `NOT_WRITTEN`) | RW "isRoundTrippable …"; RB "under VAT …" |
| Failure keeps the match (BR-RENT-010): `FAILED` with its code, the cash still matched, retried by the same command; each code and its answer | RB "the read …", "the PATCH refused …"; RA "write-back to MRE (§37.4) …"; RE "write-back (§37.4) …" |
| One write-back per MRE Tenant at a time: the lease, the Tenant index, the takeover of an expired lease by the same reconciliation and by another one (the old row `FAILED`, `LEASE_EXPIRED`), a record only under its own attempt | RD "planRelease and planWriteBack …"; RWS "takeover after an expired lease …", "claim → PENDING …", "concurrency (RC) …", "concurrency (RR …)" |
| Release (P4-D7) stays DE-only: `NOT_WRITTEN` stays, `WRITTEN`, `FAILED` and an expired `PENDING` become `REMOVAL_REQUIRED`, a live lease refuses | RD "planRelease and planWriteBack …"; RWS "release (P4-D7) …", "schema (0032) …"; RA "release under a live lease …"; RE "write-back (§37.4) …" |
| The presence check is a read only: `PRESENT`, `MISSING`, `UNAVAILABLE`, `null` without an MRE call when nothing was written | RB "getReconciliationWithPresence …"; RA "GET ?checkMre=true …"; RE "write-back (§37.4) …" |
| The schema (0032): the field sets per state, the states per status, born `NOT_WRITTEN`, each allowed and refused step, the release rule, the Tenant index | RWS "schema (0032) …"; RR "schema past the repository (migration 0030) …" |
| Realm isolation: another Realm can neither write back nor check a reconciliation; MRE's own Realm check | RE "write-back (§37.4) …"; MC "readRentTermForWriteBack …" |

Counter-checked (25 mutants, each red):
- **in the MRE client:** the PATCH without `_id`;
- **in the domain:** the description, the promo or an existing payment not sent back; the amount by float arithmetic from cents; the round-trip rule dropped; payments compared raw (review on #82); release keeping `WRITTEN`, or a `FAILED` released without `REMOVAL_REQUIRED`; another or its own live lease ignored;
- **in the application:** no read before the write (the crash test then adds a second payment); the verification skipped; no second read after a lost answer; a refused caller not recorded; the presence check always `PRESENT`;
- **in the repository:** the record without the attempt check; the takeover without failing the expired row (the claim is then refused by the index);
- **in 0032:** the Tenant index not unique; the trigger's release rule dropped; a release under a live lease allowed; `PENDING` → `PENDING` under a live lease; a row born with a write-back state; the write-back fields CHECK and the state-per-status CHECK dropped.

## 28. Rent reconciliation: removal from MRE after release (VC-4-05, api-design §37.5)

`RR`, `RD`, `RW`, `RWS`, `RB`, `RA`, `RE`, `CT` as §24 and §27; `RM` = `infrastructure/postgres/rent-reconciliation-migration.test.ts`.

| Invariant | Tests |
|---|---|
| Only DE's payment is removed: the marker with DE's date and amount; every other payment, the promo, the extra charge and the description stay; a marker edited in MRE is `MRE_PAYMENT_CHANGED` | RW "removalBody …", "verifyRemoved …"; RB "the marker absent …"; RE "removal (§37.5) …"; CT "the removal PATCH removes only DE's payment …" |
| Exactly once: `REMOVED` is a no-op without an MRE call; the marker absent → `REMOVED` without a PATCH; a crash between PATCH and record, retried after the lease, sends no second PATCH; a lost answer is decided by the second read | RB "the marker absent …", "a missing term …"; RE "removal exactly once …", "removal (§37.5) …" |
| A missing term is no proof the payment is gone (MRE's 404 on its own errors) → `REMOVAL_FAILED`; under VAT with a promo or extra charge nothing is written (back to `REMOVAL_REQUIRED`) | RB "a missing term …", "the marker absent …" |
| The lease assumption (review on #82): the latest lease end is kept for good and only grows; a removal before it plus one MRE timeout is `REMOVAL_TOO_EARLY`; the database refuses a removal claim before it | RD "removal: only RELEASED …"; RWS "refusals: …", "schema (0033) …"; RE "removal (§37.5) …"; RA "removal from MRE (§37.5) …" |
| One MRE write per Tenant: the index over `PENDING` and `REMOVING`; an expired `REMOVING` is taken over by a removal and by a write-back of the Tenant (`REMOVAL_FAILED`, `LEASE_EXPIRED`, review on #84); a live one blocks both | RD "removal: only RELEASED …"; RWS "takeovers: …", "concurrency: a removal waiting …", "schema (0033) …" |
| The backfill (review on #84): a `REMOVAL_REQUIRED` from a failed write-back gets `released_at + 2 minutes`, a `WRITTEN` its written time + 2 minutes, `NOT_WRITTEN` stays `NULL`; the CHECK keeps every claimed state's last lease end not null | RM "a REMOVAL_REQUIRED from FAILED …", "a removal of the released failed write-back …"; RWS "schema (0033) …" |
| Release on the database's clock (review on #83): an application clock running ahead gets `WRITE_BACK_IN_PROGRESS`, never a `500`; one running behind does not keep a lease the database has ended (review on #85: the expired `PENDING` is released as `REMOVAL_REQUIRED`) | RWS "release on the database clock …" (both) |
| The presence check also reads `REMOVAL_FAILED` and `REMOVED`: `PRESENT` on `REMOVED` reports a payment that reappeared | RB "getReconciliationWithPresence …"; RE "removal (§37.5) …" |
| Realm isolation: another Realm cannot remove a reconciliation | RE "removal (§37.5) …" |

Counter-checked (19 mutants, each red):
- **in the domain:** a payment without DE's marker removed; the lease margin dropped; `REMOVED` not a no-op; a removal from `NOT_WRITTEN` allowed;
- **in the application:** the read before the removal skipped (the crash test then sends a second PATCH); the removal verification skipped; the presence check not on `REMOVED`;
- **in the repository:** the last lease end cleared on record, or set instead of raised; the record without the attempt check; the claim's holders only `PENDING` (review on #84); an expired `REMOVING` failed as `FAILED`; the release on the application's clock without the trigger's mapping, and the release on the application's clock alone (review on #85: the clock running behind then refuses a lease the database has ended);
- **in 0033:** the index without `REMOVING`; the trigger letting the last lease end change outside a claim, or allowing a removal claim before it; the last-lease CHECK dropped; the removed-fields CHECK dropped; the backfill without `released_at` (review on #84; the migration then fails its own CHECK).

## 29. Phase 4 exit (VC-4-06, roadmap Phase 4; implemented)

The exit of `docs/roadmap.md` Phase 4, claim by claim: *a bank transaction can be matched to an MRE rent obligation, confirmed by a human, and written back to MRE exactly once; MRE settlement and DE cash remain distinct records.* Each claim is shown **end to end through the HTTP API** by **ACC4** (`phase-4-acceptance.e2e.test.ts`), one scenario against PostgreSQL and the fake MRE, as ACC3 does for Phase 3. It is backed by §24–§28. The figures are hand-computed and stated here, so the test checks them literally.

**The scenario (Realm A, the fake MRE's Realm A):**
- Two MRE Tenants: T1 (Tina) with the terms `2027030100` and `2027040100`, each 800.00 due; T2 (Tom) with the same terms, each 650.00 due. T1's March term already holds **MRE's own payment** of 100.00 (`cash`, recorded in MRE by hand). T2's April term is 660.00 rent less a settlement discount (`promo` 10.00, note "Rabatt", no VAT), so 650.00 due as MRE answers it (`totalWithoutBalanceAmount`), and carries the description "April".
- A bank CSV import (`generic-csv`, as ACC3) into one `BANK` FinancialAccount brings four `INFLOW` rows:

  | Row | Booking date | Amount | Counterparty IBAN | Meaning |
  |---|---|---|---|---|
  | R1 | 2027-03-02 | 800.00 | DE…01 (Tina) | T1's March rent |
  | R2 | 2027-03-05 | 400.00 | DE…02 (Tom) | part of T2's March rent |
  | R3 | 2027-03-20 | 250.00 | DE…02 (Tom) | the rest of T2's March rent |
  | R4 | 2027-04-03 | 1,450.00 | DE…02 (Tom) | T1's and T2's April rent in one transfer (800.00 + 650.00) |

- Each row is split as `RENT_BASE` (its whole amount) and confirmed. Leases in the ACC4 wiring are short (a few hundred ms) so the removal can follow without waiting a real MRE timeout.

| Exit claim | ACC4 step | Backed by |
|---|---|---|
| **A bank transaction can be matched to an MRE rent obligation** (suggested) | <ul><li>`POST /rent-reconciliations/suggest { from: 2027-03, to: 2027-04 }` answers exactly **one** suggestion: R1 → T1 `2027030100`, 800.00, `MEDIUM`, `EXACT_AMOUNT`.</li><li>Nothing else fits: R2, R3 and R4 match no open amount exactly (400.00, 250.00 and 1,450.00 against 800.00 and 650.00), and R1 is outside the April window (from 2027-03-15).</li><li>A suggestion is not cash: before the confirm, R1's `available` is 800.00 and T1's March `matchedTotal` is 0.00.</li><li>A repeat of the run writes nothing (`items: []`).</li></ul> | §26 |
| **… confirmed by a human** | <ul><li>`POST …/{id}/confirm` with `If-Match: "1"` → `CONFIRMED`, `version` 2. The live MRE read happens with the caller's token.</li><li>T1's March coverage: `matchedTotal` 800.00, `coverage` `MATCHED`, `openAmount` 0.00.</li></ul> | §24, §26 |
| **A partial and a combined payment matched by hand** | <ul><li>Partial: R2 → T2 March 400.00 and R3 → T2 March 250.00 (two manual creates). T2's March coverage goes `PARTIALLY_MATCHED` (`openAmount` 250.00), then `MATCHED`.</li><li>Combined: R4 → T1 April 800.00 and R4 → T2 April 650.00. R4's `available` goes 1,450.00 → 650.00 → 0.00.</li></ul> | §24, §25 |
| **Cash is never consumed twice** | <ul><li>R4 → T1 March 0.01 more is `409 RENT_CASH_EXCEEDED` with `available` 0.00.</li><li>R1 → T1 April 800.00 is `409 RENT_CASH_EXCEEDED` (R1 is fully matched by the confirmed suggestion).</li><li>The same match twice (R2 → T2 March) is `409 ALREADY_MATCHED`.</li></ul> | §24 |
| **… written back to MRE exactly once** | <ul><li>`POST …/{R1's id}/write-back-to-mre` → `WRITTEN`. T1's March term in MRE now holds MRE's own 100.00 **and** DE's 800.00 with the marker `DE-RPR-<id>`, booking date 02/03/2027, `transfer`. The fake MRE counts one PATCH.</li><li>A **repeat** answers `200` without an MRE call and adds nothing.</li><li>A **crashed** earlier attempt: before writing back R4 → T2 April, the fake MRE's term already holds DE's payment with that reconciliation's marker, as if an earlier attempt's PATCH had reached MRE and its record had not. The write-back reads it, records `WRITTEN` **without a PATCH**, and the term holds the marker once. T2 April's promo 10.00 and description "April" are untouched.</li><li>A **lost answer**: the fake MRE applies the PATCH for R4 → T1 April but drops the answer; the second read records `WRITTEN`, and the term holds the marker once.</li></ul> | §27 |
| **MRE settlement and DE cash remain distinct records** | <ul><li>T1's March coverage (§37.2) shows MRE's two payments (100.00 `cash`, 800.00 with the marker) **next to** DE's one match. `matchedTotal` stays 800.00 and `coverage` `MATCHED`: MRE's payments are never added.</li><li>R1 is still one Transaction of 800.00 with one split; the write-back changed no Transaction (its `version` is unchanged).</li><li>`?checkMre=true` on R1's reconciliation reports `PRESENT`.</li></ul> | §25, §27 |
| **A correction is refused until release, and a release is DE-only** | <ul><li>A reversal of R2 is `409 TRANSACTION_RENT_RECONCILED` with R2's reconciliation id.</li><li>Release of R2 → T2 March → `RELEASED`, `NOT_WRITTEN` stays. T2's March coverage drops to `PARTIALLY_MATCHED`, `openAmount` 400.00. The reversal of R2 then succeeds.</li><li>Release of R1's written match → `REMOVAL_REQUIRED`; it asks MRE nothing. After the lease, `remove-from-mre` → `REMOVED`: T1's March term holds only MRE's own 100.00 again.</li></ul> | §24, §28 |
| **Realm isolation** across Phase 4 | <ul><li>Realm B calls **every route of api-design §37** with Realm A's ids. Each route is a row of one table that ACC4 iterates, and each row carries the answer it expects:<ul><li>`404` for the routes named by a reconciliation or Transaction id: `GET /rent-reconciliations/{id}` (also with `?checkMre=true`), `confirm`, `reject`, `release`, `write-back-to-mre`, `remove-from-mre`, `GET /transactions/{id}/rent-reconciliations`, and `POST /rent-reconciliations` with Realm A's `transactionId`;</li><li>`200` with an empty DE side (`reconciliations: []`, `matchedTotal` 0.00), `mreStatus` `NOT_RETURNED` and `mre` `null` for the term read `GET /rent-reconciliations/terms/{T1}/2027030100` (§37.2: MRE's read carries Realm B's `organizationid`);</li><li>`200` with an empty page for the list `GET /rent-reconciliations` with Realm A's `transactionId`, `mreTenantId` or `mreRentTerm` as filter (§37.1: a foreign filter is a read filter, not `404`);</li><li>`200` with `items: []` for a suggestion run in Realm B over the same months.</li></ul></li><li>After every row, nothing is written in Realm A: its reconciliations, versions and AuditRecords are unchanged, and the fake MRE counts no PATCH.</li><li>The table is compared with the routes the app serves (Express' router stack, filtered to `/rent-reconciliations` and `/transactions/{id}/rent-reconciliations`). A new route without a row turns ACC4 red.</li></ul> | §24–§28 |

ACC4 also checks the traceability every write promises. On the reconciliations it expects exactly these AuditRecords, each with its entity id:
- R1 → T1 March: `SUGGESTED`, `CONFIRMED` (`manual = false`), `WRITE_BACK_STARTED`, `WRITE_BACK_WRITTEN` (`patched = true`), `RELEASED`, `REMOVAL_STARTED`, `REMOVED`;
- R2 → T2 March: `CONFIRMED` (manual), `RELEASED`;
- R3 → T2 March: `CONFIRMED` (manual);
- R4 → T1 April: `CONFIRMED` (manual), `WRITE_BACK_STARTED`, `WRITE_BACK_WRITTEN` (`patched = true`);
- R4 → T2 April: `CONFIRMED` (manual), `WRITE_BACK_STARTED`, `WRITE_BACK_WRITTEN` (`patched = false`);
- R2: its reversal.

**Counter-checks**, each of which turns ACC4 red:
- MRE's payments summed into a term's `matchedTotal` (the distinct-records claim);
- a suggestion counted as consumed cash (R1's `available` before the confirm);
- the write-back without the read before the write (the crashed attempt then gets a second payment);
- the correction guard dropped (the reversal of R2 passes while matched);
- the Realm filter dropped from the coverage read of a term;
- an extra Phase-4 route without a row;
- a missing `WRITE_BACK_WRITTEN` AuditRecord.

## 30. Security deposit: the record (VC-5-01, api-design §47.1)

`DD` = `domains/security-deposit/deposit.test.ts`, `DR` = `infrastructure/postgres/security-deposit-repository.test.ts`, `DA` = `api/security-deposits.test.ts`, `DE` = `security-deposit.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| One deposit per MRE Tenant that is not `VOID` (P5-D1), by the partial unique index alone: concurrent creates give one `CREATED`, the rest `DEPOSIT_EXISTS`; a create waiting on a void of the Tenant's deposit succeeds once it commits | DR "one deposit per Tenant …", "concurrent creates …", "a void and a new create …" |
| `expectedAmount` from MRE's `guaranty` when not given (half-up to the cent once; `0` is no value → `422 EXPECTED_AMOUNT_REQUIRED`); MRE is never asked for a replay or a refusal DE decides itself | DD "resolveNew …"; DE "creates from MRE's guaranty …" |
| The holding account is the Realm's and of type `SECURITY_DEPOSIT` (P5-D4), and keeps that type while a deposit names it | DR "precheck and create refuse …", "database guards (migration 0037)"; DE |
| Amend only while `ACTIVE`; a no-op answers whatever the version; `VOID` is final and changes nothing else; the Tenant, Realm and creation never change; `version` + 1 per change; never deleted | DD "planAmend …", "planVoid …"; DR "amend", "void", "database guards (migration 0037)" |
| RC and RR: void against amend and two voids serialise on the deposit row | DR "concurrency (§47.1, RC and RR)" |

## 31. Security deposit: splits (VC-5-02, api-design §47.2)

`DS` = `infrastructure/postgres/deposit-split-repository.test.ts`, `TS` as above.

| Invariant | Tests |
|---|---|
| A split with `securityDepositId` is `SECURITY_DEPOSIT` (receipt on `INFLOW`, repayment on `OUTFLOW`) or `SECURITY_DEPOSIT_INTEREST` on an `INFLOW` (a reversal exempt); never with a PropertyReference or a Loan; the order of checks: unknown, category, direction, `VOID` | TS "checkDepositSplits …"; DS "the splits command", "the schema past the repository …" |
| The categories have `category_type = SECURITY_DEPOSIT`, never `INCOME` (P5-D6) | DS "the category SECURITY_DEPOSIT_INTEREST is seeded …" |
| Corrections: copied splits keep the id, a reversal mirrors it, a replacement may name another deposit | DS "corrections of deposit cash" |
| A deposit with splits (reversals included) is never voided (`DEPOSIT_HAS_SPLITS`) | DS "void of a deposit with splits" |
| P5-D9: Transaction → Loan → SecurityDeposit, the split trigger writing the deposit row; RC sees the other writer, RR `40001`; no deadlock in opposite orders | DS "concurrency (Transaction → Loan → SecurityDeposit …)" |

## 32. Security deposit: derived amounts, state and flags (VC-5-03, api-design §47.3)

`DF` = `domains/security-deposit/figures.test.ts`, `DFR` = `infrastructure/postgres/deposit-figures-repository.test.ts`.

| Invariant | Tests |
|---|---|
| Only current cash counts: splits on `CONFIRMED`/`RECONCILED` Transactions, not a reversal; a correction moves the amounts at once, nothing is stored | DFR "only current Transactions count …"; DF "deriveFigures …" |
| `outstanding` = max(expected − received, 0); interest never reduces it; `held` signed; the `state` in §47.3's order (`RETURNED` at `held` ≤ 0) | DF "three instalments …", "repayments …", "a repayment before any receipt …" |
| The flags `RECEIVED_EXCEEDS_EXPECTED`, `RETURNED_EXCEEDS_HELD` (`excess`) and `RECEIVED_OUTSIDE_HOLDING_ACCOUNT` (receipts only) in their order | DF "flags in order …"; DFR "RECEIVED_OUTSIDE_HOLDING_ACCOUNT …" |
| The figures and `cash` read in one snapshot with the record; the list's `state` filter before paging | DFR; DA "derived figures (§47.3) …" |

## 33. Security deposit: closing, reopening, the MRE comparison (VC-5-04, api-design §47.4)

`DC` = `infrastructure/postgres/deposit-close-repository.test.ts`, `DAP` = `application/security-deposits.test.ts`.

| Invariant | Tests |
|---|---|
| Close in §47.4's order: no-op, `DEPOSIT_NOT_ACTIVE`, `CASH_AFTER_CLOSING_DATE`, `UNCONFIRMED_CASH`, then `held` by reason (`RETURNED` = 0, `RETAINED` > 0); `heldAtClosing` stored, `retainedAmount` derived | DD "planClose …"; DC "close" |
| A `CLOSED` deposit takes no new split, whatever the date; a reversal and a replacement whose original names it pass; a later correction shows as `HELD_CHANGED_AFTER_CLOSING`; amend only `notes`; never voided | TS "CLOSED (§47.4) …"; DC "effects of CLOSED" |
| Reopen clears the closing and keeps it in the AuditRecord `REOPENED` | DC "reopen" |
| `checkMre` reads MRE after the snapshot; MRE down or the Tenant gone is a flag, never an error; MRE refusing the caller is | DF "HELD_CHANGED_AFTER_CLOSING and the MRE comparison …"; DAP; DE "VC-5-04 …" |
| 0039 past the repository: the closing CHECKs, the frozen rule's steps, the close guard's three reasons, the split guard's `CLOSED` rule with both exemptions, and `down` | DC "migration 0039 past the repository …" |
| Close against a split write, RC and RR; a correction waiting on a close is allowed | DC "concurrency (the deposit row, P5-D9)" |

## 34. Phase 5 exit (VC-5-05, roadmap Phase 5; implemented)

The exit of `docs/roadmap.md` Phase 5, claim by claim: *a deposit's expected vs actual cash is tracked without being mistaken for rental income.* Each claim is shown **end to end through the HTTP API** by **ACC5** (`phase-5-acceptance.e2e.test.ts`). It is one scenario against PostgreSQL and the fake MRE, as ACC4 does for Phase 4, and is backed by §30–§33. The figures are hand-computed and stated here, so the test checks them literally.

**The scenario (Realm A, the fake MRE's Realm A):**
- One MRE Tenant T1 with `guaranty` 2400 (three net rents of 800, as MRE stores it). Its lease is rent 650.00 and charges 150.00, and its terms `2027010100`, `2027020100` and `2027030100` are each 800.00 due. After the move-out, `guarantyPayback` 2254.20.
- Two FinancialAccounts: a `BANK` Girokonto and a `SECURITY_DEPOSIT` Kautionskonto.
- Transactions, each split, confirmed. R0–R2 come from a bank CSV import into the Girokonto (`generic-csv`, as ACC4) with the tenant's IBAN, which the in-order rule of #125 needs, and purposes that name no month (`Miete`, `Miete und Kaution`), so that no purpose month decides first (§37.3); R3–R6 are entered by hand. The order matters: import R0–R2, split and confirm R0, match R0 → January by hand, split and confirm R1 and R2, then `suggest`:

  | Row | Account | Booking date | Direction | Amount | Splits | Meaning |
  |---|---|---|---|---|---|---|
  | R0 | Giro | 2027-01-04 | INFLOW | 800.00 | `RENT_BASE` 650.00, `RENT_OPERATING_COST_ADVANCE` 150.00 | January rent, on time |
  | R1 | Giro | 2027-01-28 | INFLOW | 1,600.00 | `RENT_BASE` 650.00, `RENT_OPERATING_COST_ADVANCE` 150.00, `SECURITY_DEPOSIT` 800.00 (the deposit) | February rent, paid before the month, and the first instalment in one transfer |
  | R2 | Giro | 2027-02-26 | INFLOW | 800.00 | `RENT_BASE` 650.00, `RENT_OPERATING_COST_ADVANCE` 150.00 | March rent, paid before the month (F10, #125) |
  | R3 | Kaution | 2027-03-01 | INFLOW | 800.00 | `SECURITY_DEPOSIT` 800.00 | the second instalment: the same amount as a rent, never rent |
  | R4 | Kaution | 2027-04-01 | INFLOW | 880.00 | `SECURITY_DEPOSIT` 880.00 | the third instalment, entered by hand with a typo; corrected to 800.00 |
  | R5 | Kaution | 2027-12-31 | INFLOW | 4.20 | `SECURITY_DEPOSIT_INTEREST` 4.20 | interest credited |
  | R6 | Kaution | 2028-01-15 | OUTFLOW | 2,254.20 | `SECURITY_DEPOSIT` 2,254.20 | the repayment after the move-out; 150.00 kept for the utility bill |

| Exit claim | ACC5 step | Backed by |
|---|---|---|
| **A deposit's expected cash is tracked** | <ul><li>`POST /security-deposits { mreTenantId: T1, holdingFinancialAccountId: Kaution }` → `201`, `expectedAmount` 2400.00 from MRE, `expectedAmountSource` `MRE_GUARANTY`, `state` `EXPECTED`, `outstanding` 2400.00.</li><li>A second create for T1 → `409 DEPOSIT_EXISTS`.</li></ul> | §30 |
| **… against its actual cash, in instalments** | <ul><li>After R1: `received` 800.00, `outstanding` 1,600.00, `PARTIALLY_RECEIVED`, flag `RECEIVED_OUTSIDE_HOLDING_ACCOUNT` with R1.</li><li>After R3: `received` 1,600.00.</li><li>After R4 (880.00): `received` 2,480.00, `outstanding` 0.00, `RECEIVED`, flag `RECEIVED_EXCEEDS_EXPECTED` with `excess` 80.00.</li><li>`cash` lists R1, R3, R4 in booking-date order.</li></ul> | §31, §32 |
| **A correction of a receipt** | <ul><li>`correct` R4 with a replacement of 800.00 (the deposit kept): `received` 2,400.00, `RECEIVED`, no flag but the outside one.</li><li>`cash` lists R1, R3 and the replacement; neither R4 nor its reversal counts.</li></ul> | §31, §32 |
| **Interest credited** | After R5: `interestCredited` 4.20, `held` 2,404.20; `received` stays 2,400.00 and `outstanding` 0.00. | §32 |
| **… without being mistaken for rental income** (P5-D6) | <ul><li>R1's rent cash is 800.00, not 1,600.00 (`GET /transactions/{R1}/rent-reconciliations`: `available` 800.00).</li><li>R0 → T1 January is matched by hand (`POST /rent-reconciliations`).</li><li>`suggest { from: 2027-02, to: 2027-03 }` answers exactly two suggestions, both `EXACT_AMOUNT_IN_ORDER` with `confidence` `HIGH` (the IBAN history of the January match): R1 → T1 `2027020100` 800.00 and R2 → T1 `2027030100` 800.00. Each early payment falls into two months' windows, so only the in-order rule of #125 decides them; it starts after January, the matched month before. R3, the same amount as a rent in March's window, is no candidate.</li><li>A manual match of R3 to T1 March → `422 NO_RENT_CASH`.</li><li>After both confirms, T1's February and March are `MATCHED` at 800.00 each; the deposit's figures are unchanged.</li><li>The categories `SECURITY_DEPOSIT` and `SECURITY_DEPOSIT_INTEREST` have `categoryType` `SECURITY_DEPOSIT`.</li></ul> | §26, §31 |
| **A partial repayment, a retained part and the closing** | <ul><li>After R6: `returned` 2,254.20, `held` 150.00, `PARTIALLY_RETURNED`.</li><li>`close { closingDate: 2028-01-31, reason: RETURNED }` → `409 DEPOSIT_STILL_HELD`, `held` 150.00.</li><li>`close { …, reason: RETAINED, closingNote: "Nebenkosten 2027" }` with `If-Match` → `CLOSED`; `closing.heldAtClosing` and `retainedAmount` 150.00.</li><li>`?checkMre=true` → `mre` `{ guaranty 2400.00, guarantyPayback 2254.20 }` and no MRE flag.</li><li>A late split naming the deposit → `409 DEPOSIT_CLOSED`; a void → `409 DEPOSIT_CLOSED`.</li></ul> | §33 |
| **Realm isolation** across Phase 5 | <ul><li>Realm B calls **every route of api-design §47** with Realm A's ids, one row each in a table ACC5 iterates:<ul><li>`404` for `GET /security-deposits/{id}` (also with `?checkMre=true`), `amend`, `void`, `close` and `reopen`;</li><li>`404` for a create naming Realm A's Kautionskonto;</li><li>`200` with an empty page for the list with Realm A's Tenant or account as a filter;</li><li>`404 NOT_FOUND` with `details.securityDepositId` for a split in Realm B naming Realm A's deposit.</li></ul></li><li>After every row Realm A's deposit, its version and its AuditRecords are unchanged.</li><li>The table is compared with the routes the app serves (filtered to `/security-deposits`): a new route without a row turns ACC5 red.</li></ul> | §30–§33 |

ACC5 also checks the deposit's AuditRecords: exactly `CREATED` and `CLOSED`, with `heldAtClosing` 150.00.

**Counter-checks**, each of which turns ACC5 red:
- `SECURITY_DEPOSIT` added to the rent categories (R1's `available` is then 1,600.00, R3 a candidate, and the suggestions change; P5-D6);
- unconfirmed or reversed cash counted (the correction's figures);
- interest counted in `received`;
- the closing without the `held` check by reason;
- a split allowed on a `CLOSED` deposit;
- the Realm filter dropped from the deposit read;
- an extra `/security-deposits` route without a row.

## 35. WEG and membership (VC-6-01, api-design §49.1–§49.2)

`WR` = `infrastructure/postgres/weg-repository.test.ts`, `WD` = `domains/weg/weg.test.ts` and `domains/weg/mea.test.ts`, `WA` = `api/wegs.test.ts`, `WE` = `weg.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| One `ACTIVE` membership per unit on any day, across WEGs (`OVERLAPPING_WEG_MEMBERSHIP`); writers of one unit serialise on the PropertyReference row (RC sees the other, RR `40001`) | WR "schema past the repository", "concurrency" |
| The MEA as printed (three decimals, `0 < n ≤ d`), never reduced | WD "parseMea …"; WR |
| A WEG with an `ACTIVE` membership is never voided (`WEG_HAS_MEMBERSHIPS`); `VOID` is final; the frozen fields never change | WD; WR "schema past the repository" |

## 36. WEG splits, `WEG_FUNDS`, Wirtschaftsplan, Hausgeld proposal (VC-6-02, api-design §49.3–§49.6)

`WP` = `infrastructure/postgres/weg-plan-repository.test.ts`, `EP` = `domains/weg/economic-plan.test.ts`, `PA` = `api/weg-economic-plans.test.ts`, `PE` = `weg-plan.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| A WEG split names its unit (`NO_UNIT`) and needs an `ACTIVE` membership on its booking date (`NO_MEMBERSHIP`), also on amend of the date; a reversal is exempt | TS "checkWegSplits …"; WP "the WEG split rule (§49.3)", "schema past the repository" |
| The reserve contribution (and from VC-6-05 the Sonderumlage) is `WEG_FUNDS`, never an operating expense | WP "WEG_FUNDS (§49.4)"; ACC6 |
| End and void of a membership never leave a WEG split, a plan, a statement or a Sonderumlage outside the remaining period; the guard writes the unit first (RC) | WP "membership end and void …", "concurrency on the unit"; WR |
| The plan's components sum to the Hausgeld exactly; the proposal's cases in their order, `AMBIGUOUS` only for different splits | EP "derivePlan …", "proposeHausgeld …" |

## 37. The Jahresabrechnung (VC-6-03, api-design §50)

`ST` = `infrastructure/postgres/weg-statement-repository.test.ts`, `AS` = `domains/weg/annual-statement.test.ts`, `SA` = `api/weg-annual-statements.test.ts`, `SE` = `weg-statement.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| At most one `CONFIRMED` statement per membership and year (partial unique index; RC `STATEMENT_EXISTS`, RR `23505`) | ST "concurrency" |
| The content changes only while `DRAFT`; `SUPERSEDED` only by a `CONFIRMED` successor, checked at commit (deferred, review on #150); never deleted | ST "schema past the repository" |
| The statement's own check as flags, never refusals; the classification resolved on write and stored with its source | AS; ST "the classification …" |
| Writers serialise on unit → WEG → membership → statement; lines write their statement first | ST "concurrency" |

## 38. The ledger effects of a statement (VC-6-04, api-design §51)

`SR6` = `infrastructure/postgres/weg-settlement-repository.test.ts`, `SF` = `domains/weg/statement-effects.test.ts`, `SAE` = `weg-settlement.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| `Σ difference = settlementPeak + unpaidAdvances`, exact; only current WEG splits of the unit in the period count, settlements and Sonderumlage payments never as advances | SF "deriveComparison …"; SR6 "the comparison snapshot"; ACC6 |
| A settlement names a `CONFIRMED` statement of its unit, in a Hausgeld or reserve category; checked against the statement's membership, not the booking date, and it does not hold the membership (review on #152) | TS "wegAnnualStatementId …"; SR6 "wegAnnualStatementId on a split", "a settlement booked after the sale …" |
| A reversal mirrors the statement (0014) and is exempt from `STATEMENT_NOT_CURRENT`; a copied replacement must name the current one | SR6 "corrections …", "0014 mirror …" |
| A settlement write and the confirm superseding its statement serialise on the statement row (RC, RR `40001`) | SR6 "concurrency on the statement row" |

## 39. The Sonderumlage (VC-6-05, api-design §51A)

`SAR` = `infrastructure/postgres/weg-assessment-repository.test.ts`, `SAD` = `domains/weg/special-assessment.test.ts`, `SAA` = `api/weg-special-assessments.test.ts`, `SAX` = `weg-assessment.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| Paid, outstanding, the instalments covered in due order, overdue at `asOf` and `SETTLED` derived from current cash only; nothing stored | SAD "deriveAssessment …"; SAR "payments" |
| A payment names an `ACTIVE` assessment of its unit in `WEG_SPECIAL_ASSESSMENT`; checked against the assessment's membership; a reversal mirrors it | TS "wegSpecialAssessmentId …"; SAR "payments", "0014 mirror …" |
| Never voided while a split names it, a reversal's included; void and a payment serialise on the assessment row (RC, RR `40001`) | SAR "void …", "concurrency on the assessment row" |
| No `WEG_HAS_YEARS`: a Sonderumlage is filed by its resolution date | SAR "rules elsewhere" |

## 40. Phase 6 exit (VC-6-06, roadmap Phase 6; implemented)

The exit of `docs/roadmap.md` Phase 6: *a Jahresabrechnung is represented with preserved statement structure and split into ledger effects without losing provenance.* (Provenance: every effect names its statement, every split its unit, and confirmed cash is never re-split.) Each claim is shown **end to end through the HTTP API** by **ACC6** (`phase-6-acceptance.e2e.test.ts`), one scenario against PostgreSQL and the fake MRE, backed by §35–§39. The figures are invented and hand-computed here.

**The scenario (Realm A):** a unit linked from MRE; a WEG with the unit's membership from 2026-01-01 (MEA 250/10000); the plan 2026: Hausgeld 150.00 a month (100.00 recoverable, 50.00 not, from the groups 1,200.00 and 600.00) and the reserve 50.00; a Girokonto.

| Exit claim | ACC6 step | Backed by |
|---|---|---|
| **The cash is booked by plan** | <ul><li>24 debits imported from a bank CSV (`generic-csv`): each month 150.00 Hausgeld and 50.00 Rücklage on the 3rd.</li><li>Each split by `GET /transactions/{id}/hausgeld-proposal?propertyReferenceId=`: `HAUSGELD_ONLY` (100.00 + 50.00) and `RESERVE_ONLY` (50.00) alternately, applied and confirmed.</li></ul> | §36 |
| **A WEG split names its unit and needs a membership** | A split on 2025-12-03: without a unit `422 NO_WEG_MEMBERSHIP NO_UNIT`, with it `NO_MEMBERSHIP`. | §36 |
| **The reserve is no operating expense** | `WEG_RESERVE_CONTRIBUTION` and `WEG_SPECIAL_ASSESSMENT` read `WEG_FUNDS`, `WEG_RECOVERABLE` `OPERATING_EXPENSE`. | §36 |
| **A Sonderumlage in instalments** | 600.00 in 300.00 on 2026-06-01 and 2026-09-01: after the first payment `ACTIVE`, 300.00 outstanding, the second instalment overdue at 2026-09-15; after the second `SETTLED`. | §39 |
| **A Jahresabrechnung with its structure** | Four lines (Hausmeister 1,000.00 and Versicherung 300.00 recoverable by MEA; Verwaltervergütung 400.00 per unit and Instandhaltung 200.00 not recoverable); costs 1,900.00, Hausgeld 1,800.00 and reserve 600.00 requested and paid, Abrechnungsspitze 100.00; no flags; confirmed. | §37 |
| **… split into its ledger effects** | The comparison: `RECOVERABLE` paid 1,200.00 actual 1,300.00 difference 100.00; `NON_RECOVERABLE` 600.00/600.00/0.00; `RESERVE` 600.00/600.00/0.00; unpaid 0.00; the differences sum to the Abrechnungsspitze. The Sonderumlage's payments are no advance. | §38 |
| **… without re-splitting cash** | January's debit keeps its splits (100.00 + 50.00) after the statement; a new split set on it is `409`. | §1, §38 |
| **The settlement names its statement** | The back-payment of 100.00 on 2027-05-03 split by the settlement proposal: `WEG_RECOVERABLE` 100.00 naming the statement; confirmed: settled 100.00, open 0.00. | §38 |
| **A correction keeps the old statement** | A corrected statement (Verwaltervergütung 420.00, Abrechnungsspitze 120.00) supersedes it: the old one `SUPERSEDED` with its successor; the new comparison: `NON_RECOVERABLE` difference 20.00, settled 100.00, open 20.00, flag `SETTLED_AGAINST_SUPERSEDED` with the back-payment; a new settlement against the old one `409 STATEMENT_NOT_CURRENT`; the old one's AuditRecords exactly `CREATED`, `CONFIRMED`, `SUPERSEDED`. | §37, §38 |
| **Realm isolation** across Phase 6 | Realm B calls every §49–§51A route with Realm A's ids (a table ACC6 iterates and compares with the routes the app serves): `404 NOT_FOUND` everywhere, except `POST /wegs` (a WEG of Realm B) and the list (never Realm A's WEG); Realm A's rows, versions and AuditRecords unchanged after each. | §35–§39 |

**Counter-checks**, each of which turns ACC6 red:
- a confirmed split re-split (the frozen check dropped);
- the reserve contribution read as an operating expense (0041's type change dropped);
- a WEG split without a membership (the membership check dropped);
- a Sonderumlage payment counted as an advance;
- no chain of superseded statements in the settlement;
- the Realm filter dropped from the comparison read;
- an extra Phase-6 route without a row;
- `SETTLED` never derived.

A settlement counted as an advance does not turn ACC6 red (its back-payment is booked after the period); SR6 "the comparison snapshot" covers it with a settlement inside the period.

## 41. Rules, category defaults and classifications of splits (VC-7-01, api-design §55–§58)

`CL` = `domains/taxation/classification.test.ts`, `RG` = `domains/taxation/rules/registry.test.ts`, `TCR` = `infrastructure/postgres/tax-classification-repository.test.ts`, `TMR` = `infrastructure/postgres/tax-meaning-reads.test.ts`, `TCA` = `api/tax-classifications.test.ts`, `TCE` = `tax-classification.e2e.test.ts`. `CPI` = `domains/taxation/construction-period-interest.test.ts`, `CIT` = `domains/taxation/capitalized-interest.test.ts`, `TYI` = `domains/taxation/tax-year-interest.test.ts`, `CPR` = `infrastructure/postgres/construction-period-repository.test.ts`, `CPS` = `infrastructure/postgres/construction-period-schema.test.ts`, `CPA` = `api/construction-period-interest.test.ts`, `LICE` = `loan-interest-capitalized.e2e.test.ts`, `VL` = `domains/depreciation/version-loan.test.ts` (VC-X-36, api-design §59E).

| Invariant | Tests |
|---|---|
| Every split's default meaning comes from `DE_CATEGORY_DEFAULTS@1`, derived on read and never stored; every seeded category is listed, an unknown code reads as `OTHER`; the direction never changes the default | CL "the default table …" (all four); TMR "every category seeded by the migrations is listed in the default table"; TCE; ACC7 |
| Only a counting split (its Transaction current) has a meaning and can be classified (`SOURCE_NOT_COUNTED`, `NOT_COUNTED`); a classification on a corrected split's replacement is flagged, never moved | CL "NOT_COUNTED …", "CLASSIFICATION_ON_CORRECTED_SPLIT …"; TCR "the order of checks …", "source_counts and treatment …"; TMR "tax meaning (§55)"; concurrency "RC: a correction waiting on a create …" |
| **The hard rules:** `WEG_FUNDS`, `SECURITY_DEPOSIT` and `TRANSFER` only `NOT_RELEVANT`; `LOAN_PRINCIPAL` never `DEDUCTIBLE`; `ACQUISITION` never `CAPITALIZED` (`422 TREATMENT_NOT_ALLOWED`, and 0045's `tax_classification_treatment` past the repository) | CL "WEG_FUNDS, SECURITY_DEPOSIT and TRANSFER only NOT_RELEVANT", "LOAN_PRINCIPAL never DEDUCTIBLE, ACQUISITION never CAPITALIZED …"; TCR "source_counts and treatment: … the hard rules are refused"; TWR (§43) "the lines (DE_WEG_SPENDING@1) … the split guard" (a `WEG_SPECIAL_ASSESSMENT` split); TCE; ACC7 (a reserve contribution, a Sonderumlage payment, principal, a deposit receipt) |
| `taxCategory` and `treatment` fit (income lines only `INCOME`, `UNCLASSIFIED` only `null`, …) | CL "the fit of taxCategory and treatment"; TCR "the CHECKs and initial …"; TCA "every 400 …" |
| **One current classification per source**: a change is a new classification superseding the current one (`CLASSIFICATION_EXISTS`, `NOT_CURRENT_CLASSIFICATION`); the chain agrees both ways; content never edited, only the review state moves; never deleted | TCR "supersede …", "the CHECKs and initial: … one current per split", "frozen …", "chain (deferred) …", "two creates for one split: …"; CL "planClassification …"; ACC7 (the repair: a second create refused, superseded, the history) |
| §57's review steps: targets, no-ops, `ADVISOR_CONFIRMED` not lowered, only the current one moves; a confirmation validates the source and the rule | CL "planReview (§57)" (all three); TCR "review steps (§57)" (both); TCA "§57 steps" |
| **Classifications never change cash:** the split, its amount, category and Transaction unchanged in row and version by every command, refused ones included | TCR "no command changes the split or its Transaction (rows and versions)"; ACC7 (every split and Transaction of the scenario, by every Phase-7 command) |
| A create serialises on the split's Transaction row (P7-D9): RC sees the other, RR fails to serialise | TCR "concurrency on the Transaction row (P7-D9)" (all four) |
| **Every stored rule reference resolves:** only a registered `ruleCode@version` is written or confirmed (`RULE_NOT_REGISTERED`); the start check refuses to start on an unknown one; two versions of a rule never overlap | RG "isRegistered and unregistered …", "refuses overlapping …", "the registered versions of the backend never overlap"; CL "a superseded one is refused first; then the source must count and the rule resolve"; TCR "start check (§58) …"; TWR (§43) "the start check resolves the treatmentRule too …"; ACC7 (`checkStoredRuleReferences` after the scenario) |
| `RULE_SUPERSEDED` is informative and never changes a meaning; before 2000 no rule applies (`NO_APPLICABLE_RULE`) | CL "RULE_SUPERSEDED …", "before every version of the rule …"; RG "status: …" |
| `down` of 0045 | TCR "down drops the table, its functions and the split key …" |
| **Interest is capitalised only as Bauzeitzinsen with a record** (VC-X-36, §59E): `CAPITALIZED` on an interest split (by its category or its line, `MAINTENANCE` included) without a record is `422 TREATMENT_NOT_ALLOWED` / `CONSTRUCTION_PERIOD_INTEREST_REQUIRED`; a record not of the Realm `404`, `VOID` `409 CONSTRUCTION_PERIOD_INTEREST_VOID`, of another Loan or not naming the split's PropertyReference `409 …_MISMATCH`, deductible under `CAPITALIZED` `409 …_DEDUCTIBLE` (no free choice), on a split that is no interest or with another treatment `400 NOT_ALLOWED`, in this order; each refusal leaves cash, classification and record unchanged; 0055's guards repeat them past the repository | CPI "1. CAPITALIZED interest without a record: TREATMENT_NOT_ALLOWED, CONSTRUCTION_PERIOD_INTEREST_REQUIRED, also on MAINTENANCE", "2.–5. not of the Realm, VOID, MISMATCH, DEDUCTIBLE, NOT_ALLOWED; a match stores DE_CONSTRUCTION_PERIOD_INTEREST@1"; CPR "a classification’s five checks in order through the repository; each refusal leaves cash, classification and record unchanged", "concurrency: a classification’s create waits on a void of its record in progress and is then refused (VOID); a create first holds the void back"; CPS "DE_CONSTRUCTION_PERIOD_INTEREST@1 literally: …", "the link: VALID, the split’s Loan, …"; CPA "a classification naming a record (§59E …)" (all); LICE |

## 42. Tax year and income (VC-7-02, api-design §58A)

`CT` = `domains/taxation/cash-timing.test.ts`, `TYR` = `infrastructure/postgres/tax-year-repository.test.ts` and `tax-year-deposit.test.ts` (the retained deposit, the RentalContractReference and the locks on the deposit row; setup in `tax-year.test-support.ts`), `RCA` = `api/rental-contract-references.test.ts`, `TYE` = `tax-year.e2e.test.ts`. For VC-X-39 (§58F): `TDP` = `domains/taxation/ten-day-proposal.test.ts`, `RCD` = `domains/rental-contract-reference/reference.test.ts`, `FRZ` = `infrastructure/hashing/frozen-rules.test.ts`, `RDE` = `infrastructure/postgres/rent-due-day-evidence-schema.test.ts`; `TYVR` as §44.

| Invariant | Tests |
|---|---|
| The tax year is the booking year, except by `DE_CASH_TIMING@1`: a recurring category whose booking date **and** due date lie in the same window (22 December–10 January, both inclusive) and whose economic year differs counts in its economic year, flagged `ATTRIBUTED_BY_10_DAY_RULE` | CT "its edges, on both sides of the year-end", "only recurring categories …", "a January rent paid on 29 December …", "the reviewer’s example of #156 …", "a December rent paid on 2 January moves back …"; TYR "the tax year of rent (§58A)"; TYE; ACC7 (December's rent due 31.12., paid 04.01., in 2027) |
| The due date per source, explicitly (`rentDueDays` over time, the plan's `advanceDueDay`, the schedule entry); without one the period start serves only as an assumed due date, flagged `DUE_DATE_ASSUMED`, and **never moves the year** (§58F, below); no economic period → booking year, `NO_ECONOMIC_PERIOD` | CT "rentDueDays over time …", "a quarterly schedule …", "\"nearest\" ties …"; TYR "several terms on one Transaction, or none …"; TYE |
| **No 10-day shift without a recorded due date** (VC-X-39, §58F, condition 4; Prüfbericht 2026-11-01, Frage 18, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): the year moves only when the due date's source is listed in `DE_CASH_TIMING@1`'s `dueDate.recordedSources` (read from the rule, `PERIOD_START` never listed); a rent without one keeps the booking year, flagged `PROPOSED_BY_10_DAY_RULE` with `proposedYear`; a December rent paid late without a due day is never moved back nor proposed; Hausgeld and loan interest unchanged | TDP "the parameter lists recorded sources only …", "a January rent paid in the window without a due day stays in the year paid …", "an empty list and a term before the first entry behave as no due day", "a recorded day 1–10 moves the January rent …", "a December rent paid late without a due day is never moved back nor proposed …", "the advance split behaves as the base rent …", "non-recurring categories never move or propose …", "Hausgeld unchanged …", "loan interest unchanged …", "the parameter is read: PERIOD_START listed moves again …"; CT "a January rent paid on 29 December: without a reference the year paid, proposed for January’s (§58F) …"; TYR "a January rent paid on 29 December: the year paid while assumed (§58F) …"; TYE (step 1); ACC7 (§58F's step) |
| **The proposal is closed only by a confirmed `taxYear` or a recorded due date** (§58F): open on a default and with a confirmed classification without `taxYear` (and with an unconfirmed `taxYear`); informative with a `USER_CONFIRMED`/`ADVISOR_CONFIRMED` `taxYear`; gone with a recorded due day | TDP "open on a default, open with a confirmed classification without taxYear, informative with a confirmed taxYear", "a recorded due day removes the flag", "a taxYear decides: 2027 or 2026, overridden, and the proposal stays visible on the item"; ACC7 (a confirmation without `taxYear` leaves both years open) |
| **Both years, counted once** (§58F, owner decision 2026-11-02): the item flag in the year the split counts in, the year flag `PROPOSED_BY_10_DAY_RULE` (same code) in the **other** year, its amounts never summed; neither year `final` while open; the year flag's splits from the view's own read (no second read range) | TDP "proposedSplits names the proposal in the year it is not counted in …", "no due date: the year paid counts both splits with the open item flag; the proposed year names them, unsummed", "a confirmed taxYear decides: counted in that year only, informative at both places", "a recorded due day decides: the flag gone at both places"; TYVR "the view’s items equal §55’s list for the same year …" (2027's year flag); ACC7 (800.00 over both years at every step) |
| **The evidence of a due day** (§58F, migration 0057): `rentDueDays[].evidenceReference` optional, trimmed, 1–500 characters, `null` as none; named in `ATTRIBUTED_BY_10_DAY_RULE.details.dueDateEvidence`; `evidenceRecommended` while an entry names none; an evidence-only amend is history (`changedEvidence`) but no attribution input; with and without it the year moves alike | RCD "optional, trimmed, 1–500 characters; dueEntryOn carries it", "recommended while an entry names none …", "an evidence-only amend changes rentDueDays without a changed entry …"; RCA "the evidence of an entry (§58F) …"; TDP "the evidence of a recorded day: named in dueDateEvidence, or null …"; RDE (all four, `down` included); ACC7 |
| **`DE_CASH_TIMING@1` changed in place and pinned** (§58F): `dab6ce4e…41cf`; the rule as it was before rebuilds to the never pinned `b7fa5cf1…87f8`; `recordedSources` with `PERIOD_START` changes the hash, `effectiveTo` does not | FRZ "%s@%i keeps its pinned hash", "counter-checks on a copy of the cash rule (§58F) …" |
| **Attribution history under the amended rule** (§58C `ATTRIBUTION_INPUT_CHANGED`): a change of `rentDueDays` is still an attribution input | TDP "from no due day to day 1, recorded after both years: flagged in both, 2027 → 2028 …", "recorded on 2027-12-30, nothing …" |
| Hausgeld is never moved on a guess (`ECONOMIC_PERIOD_ASSUMED` with `proposedYear`); interest moves on its nearest schedule entry | CT "Hausgeld (§58A): never moved on a guess" (both), "loan interest (§58A) …"; TYR "Hausgeld and interest (§58A)" (both); TYE |
| The `taxYear` override: the booking year ± 1 only (`TAX_YEAR_OUT_OF_RANGE`), in the API and in 0046's guard; the rule's proposal stays visible | CT "taxYear the booking year ± 1 …"; TYR "taxYear ± 1 only …", "tax_year: the booking year ± 1 …"; TYE |
| **Refunds and repayments:** an `INFLOW` on an expense line refunds it (same or unknown year: reduces the line, `REFUND_YEAR_UNKNOWN`; an earlier year: `REFUNDS_OF_EARLIER_YEARS`); the year from the WEG statement, else `refundOfYear` (≤ the tax year); an `OUTFLOW` on an income line always reduces it | CT "refunds and repayments (§58A, P7-D4, A10)" (all three); TYR "a credit of a WEG annual statement …", "taxYear ± 1 only …; a refund of an earlier year"; TV (§44) "signs (§58C, §58A)"; TYE; ACC7 (an insurance refund of 2026 in 2027) |
| **The retained deposit:** a `CLOSED` deposit with `retainedAmount` > 0, in the year of its closing date; default `UNCLASSIFIED`/`NEEDS_REVIEW`, never income by default; only its lines and treatments; a reopen or another closing stops the classification (`CLOSING_CHANGED`); one current per deposit | CT "the retained deposit (§58A, A11)" (all three); TYR "its meaning and classification; … reopen stops it …", "not CLOSED, or nothing retained …", "the deposit: counted and its own closing only, …, one current, the Realm"; concurrency "on the deposit row (P7-D9)" (all three); TYE; ACC7 (300.00 retained, 2028) |
| A deposit classification never changes the deposit or its cash (row and version), refused commands included | TYR "nothing else written (VC-7-05) …" **(added by VC-7-05)**; ACC7 |
| A deposit without exactly one PropertyReference is flagged `NO_PROPERTY_REFERENCE`, never silent | CT "no PropertyReference is flagged, never silent …"; TYR "no derivable PropertyReference is flagged …" |
| The `RentalContractReference`: one per MRE Tenant and Realm; `rentDueDays` checked whole (day 1–31, `validFrom` real, unique, ascending, ≤ 20); the frozen guard; `AMENDED` lists `changedEntries` | TYR "RentalContractReference (§58A)", "rental_contract_reference: the due days checked …"; RCA (all five) |
| `advanceDueDay` 1–31, fixed with its plan | TYR "weg_economic_plan.advance_due_day: 1–31, and fixed" |
| `down` of 0046 | TYR "down restores 0045 …" |

## 43. WEG spending, Erhaltungsaufwand, § 82b and the anschaffungsnahe check (VC-7-03, api-design §58B)

`WS` = `domains/taxation/weg-spending.test.ts`, `TWR` = `infrastructure/postgres/tax-weg-repository.test.ts` and `tax-weg-guards.test.ts` (the guards past the repository, the indexes, the start check, `down` and the locks; setup in `tax-weg.test-support.ts`), `TWE` = `tax-weg.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| A reserve withdrawal and a Sonderumlage use default to `UNCLASSIFIED`/`NEEDS_REVIEW` (`DE_WEG_SPENDING@1`); only `WEG_SPENDING` (`DEDUCTIBLE`, `DISTRIBUTED_82B`, `CAPITALIZED`) or `NOT_RELEVANT`; `WEG_SPENDING` only on these two sources | WS "the default of both sources …", "their lines and treatments …"; TWR "the lines (DE_WEG_SPENDING@1) …" |
| **WEG money counts when spent, never when paid:** the `WEG_FUNDS` splits stay `NOT_RELEVANT` | §41's hard rules; TWE "a superseded statement: … the reserve contribution NOT_RELEVANT"; TYVE; ACC7 |
| **WEG sources count only when current:** a withdrawal only on a `CONFIRMED` statement (a superseded one's stop counting, the successor's read the default with `PREDECESSOR_CLASSIFIED`); a use only while the assessment is not `VOID` and the use unchanged (`USE_CHANGED`, `USE_REMOVED`, `ASSESSMENT_VOID`) | WS "a use: counts; USE_CHANGED …", "USES_EXCEED_PAID carried …; PREDECESSOR_CLASSIFIED"; TWR "a superseded statement: …", "counts; a replace changing it stops the classification …", "the withdrawal guard: confirmed only …"; concurrency "RC: a withdrawal classification waiting on the confirm …", "RR: …", "a use classification against PUT …/uses and against a void …"; TWE |
| The withdrawal's unit share is `withdrawal × MEA`, half-up to the cent, checked exactly in the guard; its date its own, else the period end (`WITHDRAWAL_DATE_ASSUMED`, `WEG_FINANCIAL_YEAR_NOT_CALENDAR`) | WS "the unit share …", "the date: …", "the taxYear override …"; TWR "its meaning: unit share, own date or the period end assumed …", "the withdrawal guard: … the exact unit share (one cent off either way, the half) …" |
| **Never counted twice:** a statement's cost lines are read by no list, meaning or view; one current classification per withdrawal and per use; `WEG_SPENDING_POSSIBLY_TWICE` where a withdrawal and a use may be the same money | WS "USES_EXCEED_PAID carried, informative; WEG_SPENDING_POSSIBLY_TWICE …"; TWR "the per-property list: … never a cost line", "two creates for one withdrawal …"; TWE; TYVE (§44) "… no statement cost line …"; ACC7 |
| Nothing else written: the statement, the assessment, the Acquisition and its allocation unchanged in row and version by every WEG-source command | TWR "create: … nothing else written" (the statement), "nothing else written (VC-7-05) …" (the assessment, the Acquisition, the allocation) **(added by VC-7-05)**; ACC7 |
| **The anschaffungsnahe check:** the window from the transfer date (`economicTransferDate`; without it `NOT_COMPUTABLE`, `TRANSFER_DATE_MISSING`, never the contract date; listed in every year from the contract's year on, a capitalisation on it refused by the create check and 0066's guard; **added by VC-X-34, §58K**) to the third anniversary, both inclusive; the sum of Erhaltungsaufwand of every source (splits, withdrawals, uses, and the judged maintenance lines of the confirmed WEG statements, §58M, VC-X-27; never in the view), net where known, else gross with `VAT_NOT_SEPARATED` and `NOT_FINAL`; annually recurring work left out; the basis from the confirmed allocation without `FINANCING_RELATED` | WS "the basis: …", "net, else gross …", "which are summed …", "the window: …", "a partial acquisition …", "every NOT_COMPUTABLE reason; never estimated", "WINDOW_OPEN; WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED …"; TWR "a split and a use in the window, above 15 % …"; TWE; ACC7 (basis 84,000.00, threshold 12,600.00); VC-X-34: `domains/taxation/anschaffungsnahe-transfer-date.test.ts`, `infrastructure/postgres/anschaffungsnahe-transfer-date.test.ts`, `tax-year-transfer-date.e2e.test.ts` |
| **Maintenance paid from the Hausgeld** (VC-X-27, §58M, migration 0068; Prüfbericht 2026-11-01, Frage 16, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01; Entscheidung des Projektinhabers, 2026-11-04): a `NON_RECOVERABLE` cost line of a `CONFIRMED` statement is a source of the check only once judged (`WEG_STATEMENT_COST_LINE`, `MAINTENANCE`/`DEDUCTIBLE` or `NOT_RELEVANT`), its amount the printed `unitShare`, dated by its performance, never by the statement; the statements read overlap S to W + 365 days, a later statement's judged line performed in the window is listed (`SOURCES_OUTSIDE_SEARCH_RANGE`); `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` names the unjudged lines, `WEG_STATEMENT_MISSING` each financial year of the same range without its confirmed statement or not ended; above 15 % no suggestion on a cost line and `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` (**VC-X-56, §58M Amendment, migration 0083:** an itemised line performed wholly in the window is suggested `CAPITALIZED`; the flag holds the lines not capitalised on this Acquisition, each with its `cause`; a line not itemised adds `HAUSGELD_LINE_NOT_ITEMIZED`; a rule version with `"NO_SUGGESTION_MANUAL_REVIEW"` keeps the earlier result); a rule without `hausgeldMaintenance` keeps the flag of every statement overlapping the window | HG (`domains/taxation/anschaffungsnahe-hausgeld.test.ts`) "the base example …", "(a) …", "(a′) …", "(a″) …", "(b) …", "(c) …", "(d) …", "the window edges …", "across S …", "M7 over the range of M3 …", "the read range and the missing years are one parameter …", "a rule without hausgeldMaintenance …"; CL (`cost-line-classification.test.ts`); THC (`infrastructure/postgres/tax-hausgeld-cost-line.test.ts`); TAH (`tax-anschaffungsnahe-hausgeld.e2e.test.ts`) |
| **A cost line is never a figure of the view** (VC-X-27, §58M), **except one capitalised on the check** (VC-X-56): no line, subtotal, `result`, owner part or item of any tax-year view and no tax-meanings list carries a cost line classified `DEDUCTIBLE` or `NOT_RELEVANT`; every money sum of every view is the same with such classifications present | TAH "the examples of §58M through the API …" (the views of 2026–2029 before and after, the 2027 view without a cost line, the list refusing the source type); API "the history query takes the position …" |
| **A capitalised Hausgeld share moves once, by a person, without loss** (VC-X-56, §58M Amendment, migration 0083; Steuerrecherche 2026-12-18, D1–D4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-20): only a cost line classified `MAINTENANCE`/`CAPITALIZED` on the check (itemised, with a source reference, with the link and `DE_ANSCHAFFUNGSNAHE`, database-enforced by `tax_classification_cost_line_fit`) moves a figure; in the year of its statement's `periodFrom` and in no other year, `WEG_HAUSGELD` gains the reversal and `capitalized` the item, with equal and opposite parts per owner, so the Werbungskosten fall by exactly what `capitalized` gains; the item's AfA starts in the year of the performance (§59F) and never before the owner's start; a partially treated line moves only its `CAPITALIZED` part, whose two parts sum to the printed share (0062's trigger, widened); a reversal larger than the Hausgeld deducted stands with the open `HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED` | HC (`domains/taxation/hausgeld-capitalized.test.ts`); HCC (`domains/taxation/anschaffungsnahe-hausgeld-capitalized.test.ts`); CL; THK (`infrastructure/postgres/tax-hausgeld-capitalized.test.ts`); THE (`tax-hausgeld-capitalized.e2e.test.ts`) "the test case in both directions …", "an owner from July and a line billed a year late …" |
| **A capitalised source without the link holds the 15 % check open** (VC-X-138, api/taxation.md §58B Amendment of 2026-12-26, migration 0090; Entscheidung des Projektinhabers, 2026-12-27; research, not confirmed by a professional, `beratungsfragen.md` §14): a `CAPITALIZED` source of `MAINTENANCE` or `WEG_SPENDING` without `anschaffungsnaheAcquisitionId`, not annually recurring and not marked as an extension, is listed in `unlinkedCapitalized`, enters `sumUpper` only (never `sum`), and keeps the check `NOT_FINAL` with `CAPITALIZED_NOT_LINKED` for every status; linked it is summed, marked it is skipped, capitalised on another Acquisition it is that check's. The marker only on such a source (CHECK `tax_classification_anschaffungsnahe_extension_fit`) and frozen (`tax_classification_weg_source_fixed()`). | `domains/taxation/anschaffungsnahe-capitalized-unlinked.test.ts`, `anschaffungsnahe-unlinked.e2e.test.ts`, `infrastructure/postgres/anschaffungsnahe-extension-schema.test.ts` |
| **Exactly 15 % is not above;** one cent more is; compared exactly on the unrounded fraction | WS "the basis: … exactly 15 % is not above, one cent more is", "a partial acquisition: … above compared on the exact fraction"; ACC7 (12,600.00 `NOT_ABOVE_THRESHOLD`, then 14,600.00 `ABOVE_THRESHOLD`) |
| ~~The edges: `DATE_IS_BOOKING_DATE` within 90 days; the strip of 90 days after the window~~ **withdrawn by VC-X-38 (§59F):** the check measures the performance (§52); a source performed after the window is `PERFORMED_OUTSIDE_WINDOW`, never summed | WS "§59F: the edge flags and the strip after the window are withdrawn; a source performed after the window is PERFORMED_OUTSIDE_WINDOW, never summed"; TWE "… the counter-check outside the window" |
| Above 15 %: every summed source flagged with a suggested `CAPITALIZED`, in earlier years too; DE changes no classification; a capitalisation on the check stays in the sum; `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` | WS "above 15 %: …"; TWR "a split and a use in the window, above 15 % …", "the anschaffungsnahe guard …"; TWE; TYVE (§44); ACC7 |
| **§ 82b:** 2–5 years, `mostlyResidentialConfirmed`, only on `MAINTENANCE`/`WEG_SPENDING` and an `OUTFLOW`; the parts rounded down, the rest in the last year, summing exactly | WS "DISTRIBUTION_NOT_ALLOWED …", "1,000.00 over 3 → …"; TWR "the lines …, the distribution, the fields …"; TWE; ACC7 (3,570.00 → 1,190.00 in 2027, 2028, 2029) |
| **The tenure fold:** the rest in the year every owner's tenure ends, the year of the day after the last `validUntil` (`DISTRIBUTION_ENDED`; VC-X-161: an end on 31 December folds into the next year); a share change continued the next day folds nothing; a co-owner's sale only `OWNERSHIP_PARTLY_ENDED` | WS "the end of ownership …", "a mere ownership change is no end …", "an owner who stops letting is not recognised …"; TWE "a § 82b election: …"; TV (§44) "§ 82b per owner (§58C)"; `distribution-82b-year-boundary.test.ts` (VC-X-161) |
| The registry: five rules, no overlap, `DE_CATEGORY_DEFAULTS@1` unchanged | WS "five rules, no overlap; …" |
| `down` of 0047 and its refusal; the VC-X-26 indexes | TWR (the `down` test), "the VC-X-26 indexes serve the first page …" |

## 44. The tax-year view (VC-7-04, api-design §58C)

`TV` = `domains/taxation/tax-year-view.test.ts`, `TYVR` = `infrastructure/postgres/tax-year-view-repository.test.ts`, `TYA` = `api/tax-years.test.ts`, `TYVE` = `tax-year-view.e2e.test.ts`; for VC-X-157 `TYS` = `domains/taxation/tax-year-shares.test.ts`, `SRV` = `domains/taxation/share-reduction-view.test.ts`, `PSAS` = `infrastructure/postgres/partial-sale-acknowledgement-schema.test.ts`, `FR` = `infrastructure/hashing/frozen-rules.test.ts`; for VC-X-28 (§58E) `TAH` = `domains/taxation/attribution-history.test.ts`, `TST` = `domains/taxation/tax-statements.test.ts`, `TSR` = `infrastructure/postgres/tax-statement-repository.test.ts`, `TSA` = `api/tax-statements.test.ts`, `TAE` = `tax-year-acknowledgements.e2e.test.ts`, `TAF` = `tax-year-acknowledgements-final.e2e.test.ts`; for VC-X-48 (§58G) `TAP` = `domains/taxation/attribution-parts.test.ts`, `TAPV` = `domains/taxation/attribution-parts-view.test.ts`, `TSK` = `tax-statement-kinds.test.ts`, `TSPR` = `tax-statement-part-repository.test.ts`, `TSPS` = `tax-statement-part-schema.test.ts`, `TPE` = `tax-year-part-changes.e2e.test.ts`; for VC-X-49 (§58H) `TAC` = `domains/taxation/attribution-closing.test.ts`, `TAD` = `domains/taxation/attribution-deposits.test.ts`, `TAFV` = `domains/taxation/attribution-further-view.test.ts`, `TSFR` = `tax-statement-further-repository.test.ts`, `TSFS` = `tax-statement-further-schema.test.ts`, `TFE` = `tax-year-further-inputs.e2e.test.ts`; for VC-X-50 (§58I) `TAR` = `domains/taxation/attribution-reopen.test.ts`, `TACO` = `domains/taxation/attribution-corrections.test.ts`, `TAMV` = `domains/taxation/attribution-movers-view.test.ts`, `TSMR` = `tax-statement-movers-repository.test.ts`, `TSMS` = `tax-statement-movers-schema.test.ts`, `TDME` = `tax-year-deposit-movers.e2e.test.ts`; for VC-X-51 (§58J) `TUS` = `domains/taxation/tax-year-unattributed-stale.test.ts`, `TUR` = `tax-year-unattributed-repository.test.ts`, `TUE` = `tax-year-unattributed-deposit.e2e.test.ts`; for VC-X-29 (§58D) `TL` = `domains/taxation/tax-year-loan-interest.test.ts`, `TLR` = `infrastructure/postgres/tax-year-loan-interest-repository.test.ts`, `TLE` = `tax-year-loan-interest.e2e.test.ts`; for VC-X-40 (§58L) `TLP` = `domains/taxation/tax-year-loan-periods.test.ts`, `TLPR` = `infrastructure/postgres/tax-year-loan-periods-repository.test.ts`, `TLPE` = `tax-year-loan-periods.e2e.test.ts`; for VC-X-54 (§58P) `TLSP` = `domains/taxation/attribution-loan-schedule-parts.test.ts`, `TLSV` = `domains/taxation/attribution-loan-schedule-parts-view.test.ts`, `TLSR` = `tax-statement-loan-schedule-repository.test.ts`, `TLSS` = `tax-statement-loan-schedule-schema.test.ts`, `TLSE` = `tax-year-loan-schedule-parts.e2e.test.ts`. VC-X-36's abbreviations (`CPI`, `CIT`, `TYI`, `CPR`, `CPS`, `LICE`, `VL`) as in §41.

| Invariant | Tests |
|---|---|
| **Placement:** every `taxCategory` and fitting treatment goes to exactly one place (a line, `capitalized`, `notInView`, `unclassified`); the lines are fixed; no line a registered rule names is left unplaced | TV "the placement table (§58C)" (all five); ACC7 |
| **The view is the list:** its items are exactly §55's list of the year, per source, plus the interest of the allocated Loans (§58D); over three years every source once, a § 82b source in each year with its part | TYVR "the view’s items equal §55’s list …"; ACC7 (the list of 2027 against the view's places without the Loan's splits) |
| **Every figure traceable:** a line is the sum of its items' signed `lineAmount`s, a section of its lines, the result Einnahmen − Werbungskosten; every item names its source and its rule, listed in `ruleVersions` | TV "the example …", "signs (§58C, §58A)"; TYVE "… result = Σ lineAmounts"; ACC7 (`traceable`, at both levels and in 2028) |
| `CAPITALIZED` leaves the Werbungskosten; `NOT_RELEVANT` (principal, deposits, `WEG_FUNDS`) listed in `notInView`, never summed; `UNCLASSIFIED` listed and flagged | TV "CAPITALIZED leaves the Werbungskosten …"; TYVE "a capitalised repair, … WEG_FUNDS in notInView …", "retained deposits …; principal and deposit cash in no view"; ACC7 |
| **Per owner:** each item × the share on its share date by largest remainder (ties: the larger share, then `ownerPartyId`, `NOT_OWNED` last); no part of the wrong sign; **owners + `NOT_OWNED` = the property**, item, line, total and result, to the cent | TV "per owner (§58C, P7-D7)" (all seven, the property test included); TYA; TYVE "two owners and an owner change …"; ACC7 (3/5 and 2/5: 612.37 → 367.42 / 244.95, 84.01 → 50.41 / 33.60) |
| § 82b per owner: a co-owner's rest in the year of the day after their tenure ends (VC-X-157: `validUntil` 31.12.2027 → 2028; 30.06.2027 → 2027; the day after in the last year folds nothing); a tenure continued at the same or a larger share folds nothing; the buyer has no part | TV "§ 82b per owner (§58C)" (all three); TYS "one year rule for both cases …" (all four); TYVE "a § 82b part: …" |
| **§ 82b, a reduced share** (VC-X-157, §58C Amendment): the sold fraction f = (b′ − c′) / b′ against the share just before each reduction, capped at the share still borne of the source; per later year `round_half_up(p_k × f)` into E = max(F, year(D)), the rest stays; no reduction by months; the buyer nothing; each owner's parts sum to their share of the source; E in the last year folds nothing. The year E carries the open `DISTRIBUTION_82B_PARTIAL_SALE` until an acknowledgement of the kind (entity `Ownership`, the closed Ownership's latest record) matches; migration 0094's CHECKs and `down` | TYS "§ 82b, an owner reduces their share (VC-X-157)" (all eleven); SRV (all five); PSAS (all three); TYVE "VC-X-157: …"; FR "counter-checks on a copy of the § 82b rule …" |
| **"Nicht zugeordnet":** a retained deposit without one PropertyReference listed, also with a classification of an earlier closing (`NOT_COUNTED`, `CLOSING_CHANGED`, open; VC-X-51, §58J) (`SEVERAL_PROPERTY_REFERENCES` in each candidate's view, `NO_RECONCILED_RENT` in every view of the Realm), never summed, `UNATTRIBUTED_ITEMS` | TV "\"nicht zugeordnet\": …"; TYVR "the deposits not attributed: …"; TYVE "retained deposits \"nicht zugeordnet\" …"; TUS (all); TUR (all); TUE "the example of §58J …" |
| **Interest of an allocated Loan is never silent** (VC-7-05 review on #171; narrowed by VC-X-29, §58D): the counting `LOAN_INTEREST` splits with a `loanId` of a Loan with a `VALID` allocation set naming the PropertyReference, in `year` by §58A, are items where usable sets cover every day of their interest period (§58L, VC-X-40; the booking date only without a schedule, `INTEREST_PERIOD_UNKNOWN`); the rest raise the open year flag `LOAN_INTEREST_NOT_ATTRIBUTED` (`loanIds`, `interestTotal`, `splitIds` of exactly those splits) at both levels and are listed in `notAttributed`, summed nowhere; nothing for another year (or a `taxYear` override away), an unconfirmed or corrected Transaction, principal, a Loan allocated elsewhere, without a set or with a `VOID` one | TL "the three cases", "the synthetic example"; TLR "the three cases over #171’s selection …"; TYA "§58D: …"; TLE; ACC7 |
| **The sets over the interest period** (VC-X-40, §58L; §58D decision 1 as amended by the owner on 2026-11-04): each split over the `VALID` sets of every day of its interest period (the recorded one, else the schedule's, clipped at `debtFrom`), one `distribute` per split over the exact weights; a day without a usable set leaves the whole split not attributed (`uncovered`); a period in one set is exactly VC-X-29's rule; the year never moves (§58A); `partOn` the same function; without a schedule by the booking date with `INTEREST_PERIOD_UNKNOWN`; the recorded period (0069) only on a Loan's `LOAN_INTEREST` split, both ends, `from ≤ until`, frozen | TLP (all); TLPR (all); TLPE (all); TLE; TPE; ACC7; ACC8 |
| **The plan's interval and the recorded period** (VC-X-53, §58O rule 8, questions 6, 7, 11): the first entry's interest period runs over its period's interval (clipped at `debtFrom`); a recorded `interestPeriod` equal to the plan's is redundant (`source` `LOAN_SCHEDULE`), one without a schedule is the only source (no flag), one that deviates in either end is used and carries `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE`, open where the two distributions differ for some PropertyReference (the same level in every view), informative where every part is equal and on a not attributed entry; the closing stub matches the plan; the year never moves by it; the money sums unchanged | LII = `domains/taxation/loan-interest-interval.test.ts` (all); TLP "pinned until VC-X-54 …"; LPI "the deviation flag …", "a monthly Loan: … byte for byte" |
| **The set on the booking date** (VC-X-29, decision 1; since VC-X-40 only without a schedule, §58L rule 8): the `VALID` set covering the booking date, also for a 10-day-rule split or a `taxYear` override across a set change; a `VOID` set covers nothing and the previous one extends; a later set never re-distributes an earlier split; no estimate (no previous, next or equal split) without one | TL "the set by the booking date …", "no retroactive re-distribution …", "not attributed: …"; TLR "one snapshot: a set appended, or the last set voided, …"; TLE |
| **The parts sum to the split** (decision 6): per split, Financing's `distribute` over the whole set (ties by `propertyReferenceId`), the parts over all the set's PropertyReferences sum to it and equal Financing's per-property interest; each property's part to its owners on the booking date by `shareOut`; owners + `NOT_OWNED` = the property | TL "the property test", "the synthetic example"; TLR "two PropertyReferences of one set: …"; TLE |
| **No silent price key** (decided 2026-10-31, third set): an item attributed by a multi-entry `PURCHASE_PRICE` set carries the open item flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` (`loanId`, `allocationSetId`) in every place and at both levels, with the same parts as a `MANUAL` set; not on a `MANUAL` or a one-entry set; a confirmed classification does not clear it; **VC-X-28 (§58E Part 3):** only a recorded `ACTIVE` confirmation of the set as a whole makes it informative (`details.confirmation`, `loanAllocation.taxConfirmation`), per set (a later set's items open, a confirmation of another set clears nothing), withdrawn open again, the parts unchanged; attributed `CAPITALIZED` interest carries `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`, open | TL "§58D: PURCHASE_PRICE sets …", "placement by meaning …"; TLR "two PropertyReferences of one set: …"; TYA "§58D: …"; TST "the price flag: …"; TSR "the price flag in the view: …"; TAE "a PURCHASE_PRICE set: …" |
| **No confirmation by attribution** (decision 7): an attributed item keeps its meaning, review state and flags; it counts in `reviewStates`, `ruleVersions` and the cap; `UNATTRIBUTED_ITEMS` counts deposits only | TL "placement by meaning …", "the cap counts the Loan items …"; TLE |
| **`ATTRIBUTION_INPUT_CHANGED`** (widened by VC-X-28, §58E Part 1): every kind (`rentDueDays` created or amended, a reconciliation confirmed or released, a Loan terms period added or voided) recorded after 31 December of the year (Europe/Berlin) flags each year an item moved into or out of, both years when recorded after the later year's end; each change judged alone; a later `validFrom`, an evidence-only amend (237-4) or a `taxYear` override raises nothing; an inconsistent history is flagged with its entity and unused; the code kept, open while one entry is unacknowledged, informative once each is | TV "ATTRIBUTION_INPUT_CHANGED (§58C)" (all five); TDP "the history …"; TAH (all); TST "the levels in the view and final …"; TYVE "a 10-day-rule rent at the year boundary; … ATTRIBUTION_INPUT_CHANGED …"; TAE (all three); TAF |
| **No silent move of a year** (VC-X-28, §58E): every kind of Part 1 flags each year whose 31 December the record postdates; the histories rebuilt from the AuditRecords, never from the current rows; another Realm's reconciliation or terms never read, even past the composite keys | TAH "none to one …", "the 31-December rule …", "the history rebuilt from the records …", "voided on 2028-03-01 …", "created on 2029-02-01 …"; TSR "Realm isolation past the composite keys …"; TAE |
| **An acknowledgement covers what was seen** (VC-X-28, §58E Part 2): matched by PropertyReference, year, `auditRecordId` and the change fingerprint (SHA-256 of the canonical `{ propertyReferenceId, year, auditRecordId, kind, items }`); a new or changed change open again; a withdrawn one not counted; the command derives the year's changes in its own snapshot (`CHANGE_NOT_FLAGGED` `409`, `ATTRIBUTION_CHANGE_DIFFERS` `412`), idempotent, one per request; two of one change meet on the PropertyReference row and end in the no-op | TST "the change fingerprint …", "matching and the order of checks …"; TSR "the acknowledgement in its order of checks …", "idempotency …", "withdraw …", "two acknowledgements of one change …", "the view reads the statements in its one snapshot …"; TAE |
| **The statements never move a figure, nor replace a review** (VC-X-28; decided by the owner on 2026-11-02, question 10): lines, totals, results and owners equal before and after an acknowledgement or a confirmation; another open flag keeps the year not `final`; a year leaves `final` on a change after its end and reaches it again once the change is acknowledged; productive AfA recording stays off (the e2e uses ACC8's test wiring) | TST "the levels in the view and final …", "a statement replaces no other review …"; TAE; TAF "2026 final; the terms voided after its end …" |
| **0060's guards** (VC-X-28): an acknowledgement only `ACTIVE` v1 with its kind's entity and its own `created_txid`; frozen except `ACTIVE` → `WITHDRAWN` with reason and `version` + 1, never deleted; one `ACTIVE` per change and fingerprint, one per set; items only in their acknowledgement's transaction; a confirmation only of a `VALID` multi-entry `PURCHASE_PRICE` set, the Loan row written first; `down` refused with a statement present | TSR "the schema past the repository (0060)" (all five), "a confirmation against a void of its set …" |
| **No silent move of a part** (VC-X-48, §58G; widened by VC-X-54, §58P): every `LoanAllocationSet` appended or voided, `LoanTerms` period added or voided, or Loan closed after a year's 31 December (Europe/Berlin) that moves P's part of an interest split of that year flags P's view of it (year flag `PROPERTY_PART_CHANGED`, item flag on an item now attributed or in `notAttributed`), at both levels, open until acknowledged, informative once every entry is; each record judged alone (P's part with the Loan's `VALID` sets just before and after); every step that changes P's summed part, not `NOT_ATTRIBUTED` ↔ `NONE` (Entscheidung des Projektinhabers, 2026-11-03, Frage 3); the candidates the Loans any of whose sets names P (a void out of P's view seen); the figures always those of the sets as now recorded, the sum over the views unchanged; no `ATTRIBUTION_INPUT_CHANGED` from a set; another Realm's set and record never read | TAP (all); TAPV "the example of §58G in the views" (all four), "an item now not attributed …", "an inconsistent set history …"; TSPR "the example: …", "a Loan whose only set naming P was voided …", "Realm isolation: …", "no cash mutated: …"; TPE |
| **An acknowledgement covers what was seen, in the part shape too** (VC-X-48, §58G): the part change's fingerprint covers P's states and parts (exact cents); matched by `auditRecordId` and fingerprint; the optional `kind` narrows, a record that is more than one change without `kind` is `409 CHANGE_AMBIGUOUS`, `CHANGE_NOT_FLAGGED` names the kind given, the `412` keeps its one `currentFingerprint`; the price flag and the part flag each cleared only by their own statement | TAP "the fingerprint (§58G)", "the order of checks with the optional kind …"; TSK (both); TSPR "the order of checks: …", "idempotency: …"; TSA "the part shape and the optional kind (§58G, VC-X-48)" (all three); TAPV "the price flag and the part flag are independent …"; TPE |
| **No silent move of a year by a Loan closing** (VC-X-49, §58H Part 1; extends the row above): a Loan's `CLOSED` record after a year's 31 December that changes an interest split's nearest schedule entry, and so its year, flags each year the split leaves or reaches (`LOAN_CLOSED` of `ATTRIBUTION_INPUT_CHANGED`), judged with the terms as now without and with the closing; `CLOSED` is final, a history that does not fit is `ATTRIBUTION_HISTORY_INCONSISTENT` with `Loan`; the record read only after the Loan was read in the Realm | TAC (all); TSFR "a Loan closed on 2028-02-15 …", "a Loan closed on 2029-01-10 …"; TFE "the Loan closed (§58H) …" |
| **No silent move of a part by a deposit's PropertyReference** (VC-X-49, §58H Part 2; extends §58G's row): every record of a deposit's Tenant's reconciliations, at any date, made after 31 December of the deposit's closing year that changes P's part of the deposit flags P's view (`DEPOSIT_RECONCILIATION_CONFIRMED`, `DEPOSIT_RECONCILIATION_RELEASED` of `PROPERTY_PART_CHANGED`, item flag on the deposit now in P's view), not `NOT_ATTRIBUTED` ↔ `NONE` (a deposit listed in every view never flags them all); one record that is a year change and a part change answers `409 CHANGE_AMBIGUOUS` without `kind`, each acknowledged by its own kind and fingerprint; another Realm's reconciliation of the same Tenant id never read | TAD (all); TAFV "the deposit of §58H in the views of 2027" (all four); TSFR "the deposit moved by a match on P2 …", "a reconciled Transaction with a rent split on P1 and a non-rent split on P2 …", "CHANGE_AMBIGUOUS on real data …", "Realm isolation: …", "no cash mutated: …"; TFE "the deposit (§58H) …" |
| **A WEG economic plan moves nothing in a closed year** (VC-X-49, §58H Frage 1; while `DE_CASH_TIMING@1` never moves Hausgeld): a plan voided, added or voided again after a year's end changes only `proposedYear` and the date flags of a Hausgeld item; the item's year, its line, `review.open` and `final` stay, and neither `ATTRIBUTION_INPUT_CHANGED` nor `PROPERTY_PART_CHANGED` is raised (no kind exists) | TAFV "the WEG economic plan of §58H …"; TAD "the deposit kinds are part kinds; no kind of a WEG economic plan …"; TSFR "a WEG economic plan voided and replaced …"; TFE "the WEG economic plan (§58H Frage 1) …" |
| **No silent move of a year by a deposit's reopen or closing** (VC-X-50, §58I Part 1; extends §44's row "no silent move of a year"): every `REOPENED` or `CLOSED` record of a deposit attributed to P made after a year's 31 December that moves the deposit into or out of that year flags it (`DEPOSIT_REOPENED`, `DEPOSIT_CLOSED` of `ATTRIBUTION_INPUT_CHANGED`, "in no year" as a year `null`), each record alone, the first closing included (Entscheidung des Projektinhabers, 2026-11-03, §58I Fragen 1–3); the closing replayed from the records, never taken as now; a deposit not attributed is no candidate; an unusable history is `ATTRIBUTION_HISTORY_INCONSISTENT` with `SecurityDeposit`; the stored fingerprints of the existing kinds unchanged; another Realm's deposit of the same Tenant id never read | TAR (all); TAMV "§58I Part 1 in the view …"; TSMR "example (a) …", "variant, a reopen by mistake …", "a deposit not attributed …", "an inconsistent deposit history …", "Realm isolation: …"; TDME "example (a) …" |
| **No silent move of a part by a correction** (VC-X-50, §58I Part 2; extends §58G's row "no silent move of a part"): every correction or reversal recorded after a year's 31 December that changes, for some financial category and direction, P's sum of the splits of that year flags P's view (`TRANSACTION_CORRECTED`, `TRANSACTION_REVERSED` of `PROPERTY_PART_CHANGED`, items every split whose part moved; Fragen 5 und 6), the original found through its replacement; a description-only correction raises nothing; the deposit of a corrected rent judged by §58H's kinds, never the correction's | TACO (all); TAMV "§58I Part 2 in the view …"; TSMR "example (b) …", "a description-only correction …", "only the replacement in the year …", "the deposit under a correction …", "an inconsistent correction history …"; TDME "example (b) …" |
| **A source whose classification no longer fits holds its year open** (VC-X-50, §58I Frage 4): `NOT_COUNTED` with `CLOSING_CHANGED` or `USE_CHANGED` is open, every other reason informative; the source is never summed until classified anew | TAMV "example (a), 2028 …", "NOT_COUNTED open only for …"; TSMR "example (a) …"; TDME "example (a) …" |
| **0065's guards** (VC-X-50): the deposit kinds only on `SecurityDeposit` and it only with them; the correction kinds only on `Transaction` and it only with them; a year item never in no year on both sides, never equal, in range for a value; the deposit kinds year items only, the correction kinds `TRANSACTION_SPLIT` part items only, a `null` year only under a deposit kind; `down` refused with an acknowledgement of a new kind or a `null` year, else restoring 0064's CHECKs, guard and `NOT NULL` | TSMS (all five) |
| **A terms record or closing moves no part silently** (VC-X-54, §58P; Entscheidung des Projektinhabers, 2026-11-05, §58P Fragen 1–11): each `LoanTerms` `CREATED`/`VOIDED` and the Loan's `CLOSED` record after the year's 31 December (also before the deployment) judged alone, P's part over each side's **contract** plan (never the rebased one), the sets, `debtFrom`, the recorded `interestPeriod` and `taxYear` override as now; a split whose year moves is the year kind's, no part item; kinds `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED`, `LOAN_CLOSED_PART` beside the year kinds (one record both: `CHANGE_AMBIGUOUS` without `kind`); no period in the items, §58G's fingerprint; every figure byte-identical with and without the kinds; a recorded closing stub used (`CLASSIFICATION`, no flag, §58P Frage 10) | TLSP (all); TLSV (all); TLP "VC-X-54 (§58P Frage 5, the former pin inverted) …"; TLSR (all); TLSE (all) |
| **0071's guards** (VC-X-54): the three kinds accepted on their entities and refused on every other (the terms kinds bound to `LoanTerms` by elimination, pinned); `LOAN_CLOSED` still on `Loan`; `TRANSACTION_SPLIT` part items only under them (a `DEPOSIT_CLOSING` part item or a year item refused); `up` refused when its passage is missing; `down` refused with an `ACTIVE` or `WITHDRAWN` acknowledgement of a new kind, else 0067's CHECKs and function verbatim | TLSS (all four) |
| **0064's guards** (VC-X-49): `LOAN_CLOSED` only on `Loan` and `Loan` only with it; the deposit kinds only on `RentPaymentReconciliation`; no WEG plan kind or entity; `DEPOSIT_CLOSING` as a part item's `source_type`; `LOAN_CLOSED` year items only, the deposit kinds part items only, a part item's `source_type` its kind's; 0063's item CHECKs for deposit items; `down` refused with a `DEPOSIT_CLOSING` item or an acknowledgement of a new kind, else restoring 0063's CHECKs and guard | TSFS (all six) |
| **0063's guards** (VC-X-48): the part kinds only on `LoanAllocationSet`, `LoanAllocationSet` only with a part kind; a part item's part exactly on `ATTRIBUTED`, ≥ 0 with two places, moved, never `NOT_ATTRIBUTED` ↔ `NONE`; part items only in their acknowledgement's transaction, never changed or deleted (not even in it); a part item only under a part kind and a year item only under a year kind (the shape guard on both tables); `down` refused with a part item or an acknowledgement of a part kind present | TSPS (all five) |
| The anschaffungsnahe check is shown, never recomputed: the items keep their treatment and carry the check's flags; `acquisitions`; `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` | TYVE "the anschaffungsnahe check above 15 % …"; ACC7 |
| `final` was always false in Phase 7 (`DEPRECIATION_NOT_AVAILABLE` open); since VC-8-05 a PropertyReference without a depreciation asset but with an Ownership, purchase or capitalised item in the year keeps it by `NO_ASSET` (§47), and the result is "before AfA" | TV "the levels of the review table; …"; TYVE; ACC7 |
| **Read-only:** one `REPEATABLE READ READ ONLY` snapshot, the Loans' allocation sets included (§58D); a write inside it is refused; every row and version unchanged and no AuditRecord written by views at both levels and of three years | TYVR "one snapshot: …", "no cash mutated: …"; TLR "one snapshot: …", "no cash mutated …"; TYVE "no cash mutated …"; TLE; ACC7 (the SQL of the view: one `start transaction … read only`, no write; the rows around the views) |
| The cap of 5,000 items (`TAX_YEAR_TOO_LARGE`); the plan of the split query; `down` of 0048; the plans of §58D's candidate splits and set read | TV "the cap …"; TYVR "the cap …", "the plan of the split query …", "0048: …"; TLR "the plans: …" |
| The order of checks (`400`, `404` for the PropertyReference and the Party, `NOT_AN_OWNER_IN_YEAR`, an owner by an item only) | TYA (all three); TV "SHARE_DATE_OUTSIDE_TAX_YEAR …; NOT_AN_OWNER_IN_YEAR via an item" |
| **`LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` removed only with a component of equal basis** (VC-X-36, §59E; the owner's decision of 2026-11-01): an attributed `CAPITALIZED` Loan item keeps the open flag, with its `reason`, until the component `TRANSACTION_SPLIT:{splitId}` on P's `ACTIVE` building has the item's `lineAmount` as basis and each owner's (and `NOT_OWNED`'s) part as its bases, in the view's snapshot; a separate asset's component, two components, a differing basis or no record never remove it; only this flag keeps an otherwise final year from `final`, at both levels; `INTEREST_CAPITALIZED_CONDITIONS_MISSING`, `CONSTRUCTION_PERIOD_DATE_OUTSIDE` open, `CONSTRUCTION_PERIOD_TREATMENT_MIXED` open until `ADVISOR_CONFIRMED` | TYI "the clean year is final; one attributed CAPITALIZED item that is no source (record UNREVIEWED) holds it open at both levels, alone", "the same item as a source with its component (basis = P’s part, the owners’ bases its parts) makes the year final again, at both levels", "§59E: the flag kept with its reason …" (all twelve), "gone with the classification: …", "mixed treatment under one record: …", "CAPITALIZED interest failing the conditions carries INTEREST_CAPITALIZED_CONDITIONS_MISSING …"; CPI "CONSTRUCTION_PERIOD_DATE_OUTSIDE on the day before herstellungFrom …", "CONSTRUCTION_PERIOD_TREATMENT_MIXED on every item …"; CPR "one snapshot: a record confirmed between the view’s own reads and the AfA’s is seen by neither", "a classification stored before 0055 (no record) stays readable and flagged …"; LICE |

## 44A. The use of a property per year (VC-X-134, api/taxation.md §58ZA, code PR 1; migration 0098)

`US` = `domains/taxation/use-statement.test.ts`, `TYU` = `domains/taxation/tax-year-use.test.ts`, `USC` = `domains/taxation/use-statement-changes.test.ts`, `USA` = `api/use-statements.test.ts`, `USS` = `infrastructure/postgres/use-statement-schema.test.ts`, `USR` = `use-statement-repository.test.ts`, `FR` = `infrastructure/hashing/frozen-rules.test.ts`.

| Invariant | Tests |
|---|---|
| The ratio compared as an exact fraction, never rounded before the threshold; `q < 1/2` `PARTIAL`, `1/2 ≤ q < 66/100` `FULL` only with a `POSITIVE` forecast, `q ≥ 66/100` `FULL` (the edges exactly) | US (the tiers at the edges, with and without a forecast) |
| Periods inside the year, ordered, without overlap, the reduced-rent inputs exactly on `REDUCED_RENT`, rents `> 0`; refused in that order, nothing written; and past the repository | US; USA; USR (the order of the checks); USS (each guard with its counter-check) |
| One `VALID` statement per PropertyReference and year, also against a concurrent create; frozen after insert except `VALID` → `VOID` with `version + 1`; Realm-bound | USS; USR |
| `USE_STATUS_MISSING` open with no statement or an uncovered owned day (a gap, a purchase or a sale in the year: days without an Ownership need none); `USE_REDUCTION_NOT_APPLIED` open while a share below 1 is not applied; a `FULL_RENT` year over all owned days with nothing else open is final | TYU; USR (from the database) |
| Before the release no figure of the view changes, at both levels; a released `DE_REDUCED_RENT` version makes the view refuse | TYU |
| A statement created or voided after its year raises `ATTRIBUTION_INPUT_CHANGED` there, acknowledged by its kind | USC; USR |
| `DE_REDUCED_RENT@1` pinned, a counter-check per parameter | FR |
| The property export lists every use statement of P (every year, `VOID` included, the statement DTO), of the Realm only, additively (decided 2026-12-31) | `application/exports.test.ts`; `api/exports.test.ts`; `export.e2e.test.ts`; `infrastructure/postgres/property-export-snapshot.test.ts` |

## 45. Phase 7 exit (VC-7-05, roadmap Phase 7; implemented)

The exit of `docs/roadmap.md` Phase 7: *a tax-year view derives Einkünfte aus Vermietung und Verpachtung from classified cash + AfA, every figure traceable, no cash mutated.* By P7-D8 the exit is met in two steps: Phase 7 delivers the view and its classified cash, Phase 8 fills the AfA block (ACC8). Each claim but the AfA figure is shown **end to end through the HTTP API** by **ACC7** (`phase-7-acceptance.e2e.test.ts`), one scenario against PostgreSQL and the fake MRE, backed by §41–§44. The figures are invented and hand-computed here, so the test checks them literally.

**The scenario (Realm A):** a unit linked from MRE (`Wohnung Beispielweg 7`); an Acquisition (price 100,000.00, transfer tax 5,000.00, a `FINANCING_RELATED` cost of 800.00, transfer 2026-03-15, confirmed allocation 105,000.00 with 84,000.00 building) bought by two owners, A `3/5` and B `2/5`, from 2026-03-15; a WEG membership (MEA 100/1000) from the same day; a Girokonto; a Tenant with `rentDueDays` day 31 (rent paid in arrears). Every Transaction is entered, split and confirmed:

| Source | Date(s) | Amount | Splits / record | Meaning |
|---|---|---|---|---|
| Rent, January–November | the 28th of each month 2027 | 1,100.00 | `RENT_BASE` 900.00, `RENT_OPERATING_COST_ADVANCE` 200.00 | income of 2027 |
| Rent, December | 2028-01-04 | 1,100.00 | as above; reconciled with MRE term `2027120100` | due 2027-12-31, paid within the 10 days: 2027 |
| Hausgeld, two debits a month | the 15th of each month 2027 | 250.00 and 50.00 | `WEG_RECOVERABLE` 150.00 + `WEG_NON_RECOVERABLE` 100.00; `WEG_RESERVE_CONTRIBUTION` 50.00 | 3,000.00 Hausgeld; the reserve never |
| Loan debit, quarterly | 2027-03-20, -06-20, -09-20, -12-20 | 1,500.00 | `LOAN_INTEREST` 612.37, `LOAN_PRINCIPAL` 887.63 (on the PropertyReference, without a `loanId`: see below) | interest 2,449.48; principal never |
| Loan debit of a Loan (allocated `MANUAL` 1/1 to the unit from 2026-03-15) | 2027-07-20 | 1,000.00 | `LOAN_INTEREST` 450.00, `LOAN_PRINCIPAL` 550.00, both with the `loanId` (no PropertyReference, 0027) | interest 450.00 attributed by the set (VC-X-29, §58D); principal never |
| Loan debit of a second Loan (its first set `MANUAL` 1/1 to the unit from 2027-10-01) | 2027-09-20 | 120.00 | `LOAN_INTEREST` 120.00 with its `loanId` | no set on the booking date: not attributed, in no figure; 2027 flagged `LOAN_INTEREST_NOT_ATTRIBUTED` |
| Repair R | 2027-05-12 | 9,996.00 | `MAINTENANCE`; classified `DEDUCTIBLE`, then superseded with `netAmount` 8,400.00 | Erhaltungsaufwand |
| Repair E | 2027-08-20 | 3,570.00 | `MAINTENANCE`; § 82b over 3 years, `netAmount` 3,000.00 | 1,190.00 in 2027, 2028, 2029 |
| Insurance refund | 2027-04-10 | 84.01 (`INFLOW`) | `INSURANCE`, `refundOfYear` 2026 | `REFUNDS_OF_EARLIER_YEARS` |
| Sonderumlage | resolution 2027-06-10, paid 2027-09-01, use 2027-10-15 | 2,000.00 | `WEG_SPECIAL_ASSESSMENT` naming it; the use classified `WEG_SPENDING`/`DEDUCTIBLE` | the payment never; the use 2,000.00 in 2027 |
| Jahresabrechnung 2027 | withdrawal dated 2027-07-01 | cost lines 1,800.00 + 1,200.00; withdrawal 12,000.00 × 100/1000 = 1,200.00 | confirmed; the withdrawal classified `WEG_SPENDING`/`DEDUCTIBLE` | the cost lines never; the withdrawal 1,200.00 in 2027 |
| Deposit | received 2026-12-15, repaid 2028-01-20, closed 2028-01-31 `RETAINED` | 2,700.00 received, 2,400.00 repaid | `SECURITY_DEPOSIT` (no PropertyReference); the closing classified `RETAINED_DEPOSIT_DAMAGES`/`INCOME` | the cash never; 300.00 income of 2028 |

| Exit claim | ACC7 step | Backed by |
|---|---|---|
| **Classified cash, by default and by the user** | The defaults stand for rent, advances, Hausgeld, interest; the user classifies the repairs, the refund, the withdrawal, the use and the deposit closing. The repair: a second create `409 CLASSIFICATION_EXISTS` with the current id, then a superseding one; the history lists both, the first superseded by the second. | §41 |
| **The hard rules hold** | `422 TREATMENT_NOT_ALLOWED` for a reserve contribution as `WEG_HAUSGELD`/`DEDUCTIBLE` and a Sonderumlage payment as `MAINTENANCE` (`WEG_FUNDS`), principal as `LOAN_INTEREST`/`DEDUCTIBLE` (`FINANCING`), a deposit receipt as `RENT`/`INCOME` (`SECURITY_DEPOSIT`). | §41 |
| **The tax year by § 11 EStG** | December's rent (paid 2028-01-04, due 2027-12-31, both in the window) is the twelfth `RENT` item of 2027, `taxYear` 2027, flagged `ATTRIBUTED_BY_10_DAY_RULE`, its advance with it; it is in no place of 2028. | §42 |
| **A refund of an earlier year** | The 84.01 of 2026 is on `REFUNDS_OF_EARLIER_YEARS` in 2027 (its `taxCategory` stays `INSURANCE`); the `INSURANCE` line is 0.00. | §42 |
| **WEG money when spent** | The withdrawal (1,200.00, `amount` from the MEA, `date` 2027-07-01) and the use (2,000.00) on `WEG_SPENDING`; `WEG_HAUSGELD` holds the 24 Hausgeld splits only. | §43 |
| **The anschaffungsnahe check** | Basis 84,000.00, threshold 12,600.00. R (8,400.00 net), E (3,000.00 net) and the withdrawal (1,200.00 gross) sum to **12,600.00: `NOT_ABOVE_THRESHOLD`** (exactly 15 % is not above), the unclassified use listed. The use classified: 14,600.00, `ABOVE_THRESHOLD`, `percentOfBasis` 17.38, `affectedYears` [2027], `final` false (`GROSS_AMOUNTS`, `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`); the four sources in date order with `CAPITALIZED` suggested. In the view all four keep their treatment and carry `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN`; `acquisitions` shows `ABOVE_THRESHOLD`, `final: false`; the year is `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`. | §43, §44 |
| **§ 82b** | E's parts 1,190.00 in 2027, 2028 and 2029, in `subtotals.distributed82b`; R in `immediate` (9,996.00). | §43, §44 |
| **The retained deposit** | Its meaning: `counts`, `taxYear` 2028, `amount` 300.00, the PropertyReference of its Tenant's reconciled rent, `UNCLASSIFIED`/`NEEDS_REVIEW` by default; classified, it is the one item of `RETAINED_DEPOSIT_DAMAGES` in 2028, dated 2028-01-31. | §42, §44 |
| **The tax-year view per property** | **2027:** Einnahmen 13,284.01 (`RENT` 10,800.00, `OPERATING_COST_ADVANCES` 2,400.00, `REFUNDS_OF_EARLIER_YEARS` 84.01); Werbungskosten 20,285.48 (`LOAN_INTEREST` 2,899.48 = the four debits on the PropertyReference, 2,449.48, + the Loan's 450.00; `WEG_HAUSGELD` 3,000.00, `WEG_SPENDING` 3,200.00, `MAINTENANCE` 11,186.00); result −7,001.47 `LOSS`, `BEFORE_DEPRECIATION`, AfA `DEPRECIATION_NOT_AVAILABLE`, `final` false; every other line 0.00; nothing capitalised or unclassified; the second Loan's 120.00 the one entry of `notAttributed` (`NO_LOAN_ALLOCATION`, candidates [the unit]). *(Before VC-X-29: Werbungskosten 19,835.48, `LOAN_INTEREST` 2,449.48, result −6,551.47.)* **2028:** Einnahmen 300.00 (`RETAINED_DEPOSIT_DAMAGES`), Werbungskosten 1,190.00 (`MAINTENANCE`), result −890.00. **2029:** Werbungskosten 1,190.00, result −1,190.00. | §44 |
| **… and per owner** | **2027:** A Einnahmen 7,970.41 (6,480.00, 1,440.00, 50.41), Werbungskosten 12,171.28 (1,739.68, 1,800.00, 1,920.00, 6,711.60), result −4,200.87; B 5,313.60 (4,320.00, 960.00, 33.60), 8,114.20 (1,159.80, 1,200.00, 1,280.00, 4,474.40), result −2,800.60. Each interest debit 367.42 for A and 244.95 for B, the Loan's 450.00 270.00 and 180.00 (`3/5`, `2/5` of the property's part 450.00, the `MANUAL` `1/1` share); the refund 50.41 (share `3/5`) and 33.60. A's and B's own views (`?ownerPartyId=`) equal their entries in `owners`. **2028:** A 180.00 − 714.00 = −534.00, B 120.00 − 476.00 = −356.00. A + B = the property for every line, total and the result, to the cent; `notOwned` null. | §44 |
| **Interest booked via a Loan: attributed, else not silent** (P7-D8; VC-X-29, §58D) | **2027:** the first Loan's interest split is an item of `LOAN_INTEREST` with `lineAmount` 450.00 and `loanAllocation.share` `1/1`, its principal in no place. Both levels: the year flag `LOAN_INTEREST_NOT_ATTRIBUTED` with `loanIds` [the second Loan], `interestTotal` 120.00 and only its split, in `review.open`; that split in `notAttributed` and in no figure. **2028:** no such flag. | §44 |
| **Every figure traceable** | In the views of 2027 (both levels) and 2028: each line equals the sum of its items' `lineAmount`s and its `itemCount` their number, each section the sum of its lines, the result Einnahmen − Werbungskosten; every item names its source and a rule listed in `ruleVersions`; the items of 2027 in all places but the two Loan splits (§58D's, not the list's) are exactly §55's list of 2027. | §44 |
| **No cash mutated** | The view runs one `start transaction isolation level repeatable read read only` and no `INSERT`, `UPDATE` or `DELETE` (the pool's SQL recorded during the call); every row and version of the tables of §58C and the AuditRecord count are unchanged by the views. | §44 |
| **Every stored rule reference resolves** | The start check (`checkStoredRuleReferences`) passes after the scenario, with `DE_82B_DISTRIBUTION@1`, `DE_CATEGORY_DEFAULTS@1`, `DE_WEG_SPENDING@1`. | §41 |
| **Realm isolation** across Phase 7 | Realm B calls **every route of §55–§58C** with Realm A's ids, one or more rows each in a table ACC7 iterates and compares with the routes the app serves (a new route without a row turns ACC7 red): `404 NOT_FOUND` for every meaning read, the per-year list, the view (with and without `ownerPartyId`), the check, a classification create naming each of the four source types, the history of each source type, a classification read and its three steps, a `RentalContractReference` read and amend; `200` with the same registry for `GET /tax-rules` and `GET /tax-rules/{ruleCode}` (not Realm-scoped, §58); `200` with an empty list for `GET /rental-contract-references?mreTenantId=`; `422 MRE_TENANT_NOT_FOUND` for a `RentalContractReference` create naming Realm A's Tenant (a create names an MRE id, which Realm B's MRE does not know). After every row Realm A's classifications, references and all the rows of the scenario are unchanged, and the AuditRecord count too. | §41–§44 |

**Counter-checks** within ACC7 (phase-7-plan §2 item 5), each an assertion that the system refuses or excludes the thing:
- **a reserve contribution counted when paid:** the twelve reserve splits and the Sonderumlage payment are in `notInView` (`NOT_RELEVANT`, `lineAmount` null), `WEG_HAUSGELD` is 3,000.00, and a classification as Werbungskosten is `422`;
- **principal or a deposit counted:** the four principal splits are in `notInView`, never summed; the deposit's cash, whose splits name the deposit and so carry no PropertyReference (0038), is in no place of any view; classifying either is `422`;
- **a WEG cost line counted on top of the Hausgeld:** the statement appears in the view once, as its withdrawal (`WEG_RESERVE_WITHDRAWAL`, position 1); its cost lines (3,000.00) are in no place, and `WEG_HAUSGELD` is the Hausgeld paid;
- **a classification that changes a split:** every row (with its `version`) of `ledger_transaction`, `transaction_split`, `security_deposit`, `weg_annual_statement`, `weg_special_assessment`, `acquisition`, `land_building_allocation`, `ownership` and `rental_contract_reference` is the same after all of ACC7's Phase-7 commands as before them; the repair's Transaction still has its one `MAINTENANCE` split of 9,996.00;
- **a figure without its items:** the traceability check above.

**Mutations** that turn ACC7 red (each applied alone, ACC7 run, the code restored):
- the 15 % comparison `>` made `>=` (the step at exactly 12,600.00 reads `ABOVE_THRESHOLD`);
- the per-owner parts floored with the rest dropped (A + B ≠ the property: 84.00 against 84.01), and the parts handed to the wrong owner;
- `WEG_RESERVE_CONTRIBUTION` defaulting to `WEG_HAUSGELD`/`DEDUCTIBLE` (the `WEG_FUNDS` rule); `LOAN_PRINCIPAL` defaulting to `LOAN_INTEREST`/`DEDUCTIBLE`;
- the 10-day rule never moving a year, and its window shortened to 3 days in January (December's rent then counts in 2028);
- the deposit's retained amount doubled in its meaning;
- `.setAccessMode('read only')` dropped from the view's snapshot;
- a classification bumping its Transaction's `version` (refused by the frozen guard: `500`), and one bumping the deposit's `version` (the facts snapshot);
- a line's first item dropped from the response (`itemCount` and the sum against `total`);
- the Realm filter dropped from the view's PropertyReference read (Realm B's view `200`).

**Gaps found by VC-7-05 and filled:**
- a deposit classification, its supersede and its §57 steps never changing the deposit or its cash: TYR "nothing else written (VC-7-05) …" (repository level; the deposit's no-op lock write made `version + 1` passed every other test of §42 and §44, only ACC7 and this test turn red);
- a use classification, a capitalisation on the check and their §57 steps never changing the assessment, the Acquisition or the allocation: TWR "nothing else written (VC-7-05) …" (§58B's test list names all three, but VC-7-03's test checked the statement only; the assessment was covered only indirectly, through the version checks of `PUT …/uses`, the Acquisition and its allocation not at all);
- end to end: exactly 15 % not above, the start check after a scenario, the view's read-only transaction observed on the wire, and Realm isolation on every Phase-7 route in one table (ACC7).

**Not expressible through the API, and how ACC7 stands in:**
- **Interest of a `Loan` in the figures.** A split with a `loanId` carries no PropertyReference (0027: a Loan reaches its properties through its allocation, §41.3). Since VC-X-29 (api-design §58D) the view attributes it through the Loan's set valid on its booking date, and ACC7 shows it with a debit of a Loan allocated `MANUAL` `1/1`; the debit of a second Loan before its first set shows the narrowed flag `LOAN_INTEREST_NOT_ATTRIBUTED`. Two properties of one set, `PURCHASE_PRICE` sets and the example of §58D are shown below the API in `TLR` and end to end in `TLE` (§44); ACC7 has one unit.
- **The AfA figure** is Phase 8's (P7-D8, ACC8): ACC7 asserts the block `DEPRECIATION_NOT_AVAILABLE` and the result `BEFORE_DEPRECIATION`; ACC8 (§51) shows the AfA in the view.
- **A deposit received on the PropertyReference.** A split naming a deposit carries no PropertyReference (0038), so "principal or a deposit counted" is shown by the deposit's absence from every view and the refusal of its classification, not by a `notInView` entry.

## 46. Recorded depreciation schedule versions (VC-8-04, api-design §60; recording disabled by default)

`VR` = `domains/depreciation/version-record.test.ts`, `VF` = `domains/depreciation/version-fingerprint.test.ts`, `VP` = `domains/depreciation/version-reproduce.test.ts`, `SR` = `domains/depreciation/schedule-rules.test.ts`, `FR` = `infrastructure/hashing/frozen-rules.test.ts`, `VRR` = `infrastructure/postgres/depreciation-schedule-version-repository.test.ts`, `VS` = `infrastructure/postgres/depreciation-schedule-version-schema.test.ts`, `UC` = `application/depreciation-schedule-versions.test.ts`, `VA` = `api/depreciation-schedule-versions.test.ts`, `VE` = `depreciation-schedule-versions.e2e.test.ts`, `CF` = `config.test.ts`. VC-X-36's abbreviations (`CPI`, `CIT`, `TYI`, `CPR`, `CPS`, `LICE`, `VL`) as in §41.

| Invariant | Tests |
|---|---|
| The recording switch is off unless set to exactly `true`; any other value fails the start naming it, never echoing the value | CF "DEPRECIATION_RECORDING_ENABLED …" |
| While off, the record command touches no data: no transaction, key, lock, read or write, the same answer for every well-formed request; `400`s come first; the reads never look at the switch | UC "the recording switch in the use case …"; VA "POST …/schedule-versions: 400 first, then the switch …"; VE "off: 409 RECORDING_NOT_ENABLED …" (0052's tables, `audit_record`, `idempotency_key` and no cash compared row by row) |
| `recordingEnabled` reports the switch and changes no figure, flag or reason; every year with AfA and no version is `NOT_RECORDED` with the open `DEPRECIATION_SCHEDULE_NOT_RECORDED` | VE "the schedule read off and on …"; `api/depreciation-schedule.test.ts` "the response example …" |
| A version recomputes from its stored inputs alone to its own entries, to the cent, per owner part (not only the year totals) | VP; VRR "records ACC8 through 2027 …" |
| The input fingerprint of a year is truncated at its end, moves with every counting change and with none of the others | VF |
| A recorded year never changes silently: a changed year must be named (`acceptChangedYears`); a same-amount change of inputs is still `CHANGED_SINCE_RECORDED` | VR "9. acceptChangedYears …", "an allocation superseded with the same amounts …" |
| A version is append-only: child rows only from its own transaction (never `xmin`), only `CURRENT` → `SUPERSEDED` with its successor, never deleted; one `CURRENT` per asset | VS; VRR "the no-op writes nothing …" (the superseded version's child rows keep their `xmin`) |
| A frozen rule version is never changed in place: its hash is pinned, and a recorded hash unequal to the registry's stops the start | FR; VRR "the start check over the recorded references …" |
| The start's rule parameters come from the version of the start year | SR "the start’s parameters come from the version of the start year …" |
| A version is one snapshot: an input committed during the record is not in it; two records of one asset serialise on the PropertyReference row (never two `CURRENT`, no raw `23505`); the asset is locked before the derivation; a record and an amend serialise | `infrastructure/postgres/depreciation-schedule-version-concurrency.test.ts` |
| **The Loan keys in the fingerprint** (VC-X-36, §59E): a Loan interest component stores its Loan, its covering set, P's share and its record, and its canonical JSON carries them; every other component's JSON is unchanged (no key, not `null`), so no existing fingerprint moves; a Loan source added, a backdated set, another share or record each change the years from the component's first year; the stored Loan columns reproduce the figures; 0055's CHECK keeps them all or none, on an item only | VL "a component without a Loan keeps its canonical JSON: no loan key, not null (no existing fingerprint changes)", "a Loan source: stored with its Loan, set, share and record; …"; `infrastructure/postgres/depreciation-schedule-version-schema.test.ts` "§59E (0055): a recorded component’s Loan columns all or none, …"; LICE (recorded through 2028, `UNCHANGED` and reproducible) |

## 47. The AfA in the tax-year view (VC-8-05, api-design §58C "VC-8-05")

`TD` = `domains/taxation/tax-year-depreciation.test.ts`, `TDR` = `infrastructure/postgres/tax-year-depreciation.test.ts`, `TYA` = `api/tax-years.test.ts`, `TDE` = `tax-year-afa.e2e.test.ts`. While `DEPRECIATION_RECORDING_ENABLED` is off (the shipped default) the AfA is the provisional preview: shown, never final. VC-X-36's abbreviations (`CPI`, `CIT`, `TYI`, `CPR`, `CPS`, `LICE`, `VL`) as in §41.

| Invariant | Tests |
|---|---|
| **The result moved by exactly the AfA:** with the AfA, the result is the result without it minus the two AfA lines; the cash lines and the Einnahmen are unchanged; `result.basis` is `AFTER_DEPRECIATION` / `PARTIAL_DEPRECIATION` / `BEFORE_DEPRECIATION` by the status, never `BEFORE_DEPRECIATION` with an AfA computed | TD "the result moved by exactly the AfA (random inputs) …", "AVAILABLE …", "PARTIAL …", "DEPRECIATION_NOT_AVAILABLE …"; TDE Examples 1–4 |
| **Owners + `NOT_OWNED` = the property including the AfA**, for each AfA item, line, the Werbungskosten and the result; the owners' AfA is the schedule's parts, never re-split by shares | TD "the parts taken as given …" (150 random inputs), "the owner level …"; TDR "the view’s AfA equals the schedule’s components …"; TDE Examples 1, 2 and 4 |
| **Nothing estimated:** a not-computable component contributes nothing and is a gap; each asset's status in `depreciation.assets` follows its own gaps only (a computed building stays `AVAILABLE` beside an unconfirmed separate asset, the year `PARTIAL`); "no asset" is `NO_ASSET`, never 0.00 with `AVAILABLE`; `OWNER_WITHOUT_ACQUISITION` is one gap per asset, counted once | TD "each gap reason alone …", "two assets in different states: each asset’s status from its own gaps …", "NO_ASSET: …", "OWNER_WITHOUT_ACQUISITION: …"; TDR "a VOID asset is not read …"; TDE Example 4 |
| **`final` only without an open flag or gap:** each recording flag (one per asset with a component active in the year; `DEPRECIATION_SCHEDULE_NOT_RECORDED` while nothing is recorded, whatever the switch), each gap reason, each open AfA flag, and Phase 7's year flags keep a year open; the informative AfA flags do not | TD "final true without an open flag; false with each …"; TDR "nothing recorded (the shipped default) …", "recorded: 2026 UNCHANGED and final …"; TDE Example 3 (2026 final; 2027, 2028 open by `SUBSEQUENT_COST_START_TO_VERIFY` alone; a Loan debit keeps 2026 open) |
| **The live figure, never a recorded one:** after a change the line shows the derived AfA; the recorded figure appears only in `DEPRECIATION_CHANGED_SINCE_RECORDED`'s details | TD "§58C Example 2 …"; TDR "a superseded allocation makes it CHANGED_SINCE_RECORDED …"; TDE Example 2 |
| **The view and the schedule from one snapshot:** a capitalisation, an allocation superseded and a version recorded during the view's read are not in it, and `capitalized` and the AfA agree | TDR "one snapshot: …" |
| **No AfA as cash:** an AfA item has no Transaction, split or direction; a capitalised item's amount is in `capitalized` (never summed) and its AfA in exactly one AfA line; "no cash mutated" holds over the cash tables, the depreciation tables and 0052's; a write inside the view's transaction is refused (`25006`) | TD "both present and empty …", "capitalized names its component …"; TDR "no cash mutated …"; TDE "no cash mutated …" |
| **The cap counts the AfA components** (5,000 → the view, 5,001 → `TAX_YEAR_TOO_LARGE`) | TD "the cap counts the AfA components …"; TDR "the cap counts the AfA components …" |
| **Realm isolation:** another Realm's asset, version, capitalised source or Ownership never reaches the AfA lines, the gaps or the flags | TDR "Realm: …"; TDE "… Realm isolation of the AfA" |
| **The Loan interest flag follows the AfA of the same snapshot** (VC-X-36, §59E): `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` reads the building's component index (basis and participants' bases) of the view's own AfA read; dropped only with a component of equal basis, `NO_COMPONENT` without a building (a self-built one), `BASIS_MISMATCH` on any difference | TYI "§59E: the flag kept with its reason …" ("a source without a component on the building", "no building at all", "the component only on a separate asset", "the whole split as the basis", "an owner’s basis off by a cent", "the component twice"); LICE (2026: the flag gone after the record's confirmation, the year held only by `SUBSEQUENT_COST_START_TO_VERIFY` and `DEPRECIATION_CHANGED_SINCE_RECORDED`) |

## 48. The building as a `DepreciationAsset` and its rule (VC-8-01, api-design §59)

`AS` = `domains/depreciation/asset.test.ts`, `RT` = `domains/depreciation/rate.test.ts`, `DAR` = `infrastructure/postgres/depreciation-asset-repository.test.ts`, `DAS` = `infrastructure/postgres/depreciation-asset-schema.test.ts`, `DAA` = `api/depreciation-assets.test.ts`, `DAE` = `depreciation-asset.e2e.test.ts`. (Numbered after §46–§47: VC-8-04 and VC-8-05 took their sections first; phase-8-plan's "§46–§50" is §46–§51.)

| Invariant | Tests |
|---|---|
| **Facts, never figures:** the asset stores its completion year and sources, never a basis, rate, start or amount; such fields are unknown keys | DAS "the table has no basis, rate, start or amount column …"; DAA "not input: a basis, a rate, a start …" |
| One `ACTIVE` building per PropertyReference (a new one after a void); two creates serialise on the PropertyReference row | DAS "a second ACTIVE building …"; DAR "two creates for one PropertyReference, RC …", "… RR …" |
| The band by completion year at each boundary (1924/1925, 2022/2023), from the rule passed in, never a constant; the rate version by the tax year (2006–2022 `@1`, from 2023 `@2`, none before 2006) | RT "at each boundary and at the outer ends …", "the bands cover 1000–2100 once each …", "selection by the tax year computed …", "the bands and thresholds come from the rule passed in …"; ACC8 (1995 → 2 %, mutation "band boundary moved": RT red, ACC8 green as the plan expects) |
| A completion year is never guessed (`COMPLETION_YEAR_MISSING`, band `null`); an amended fact resets the review state; a shorter useful life only below the band's threshold, used only once confirmed | RT "a completion year is never guessed …", "shortness at each threshold …", "an unconfirmed shorter life is never used …"; AS "a changed completion year resets the asset to UNREVIEWED …" |
| The order of checks and Realm isolation on every §59 route (another Realm's asset, PropertyReference, Party or Acquisition is `404`) | DAR "order of checks …"; DAS "a foreign PropertyReference, advisor or Acquisition (composite keys) is 23503 …"; DAE "Realm isolation: …"; ACC8 (every Phase-8 route) |
| No cash mutated by any asset command | DAR "no cash mutated: …"; ACC8 (the cash rows around every Phase-8 command) |

## 49. The schedule of the purchase (VC-8-02, api-design §59A)

`SC` = `domains/depreciation/schedule.test.ts`, `ST` = `domains/depreciation/schedule-tenure.test.ts`, `SRU` = `domains/depreciation/schedule-rules.test.ts`, `BC` = `domains/acquisition/building-cost.test.ts`, `DSS` = `infrastructure/postgres/depreciation-schedule-source.test.ts`, `DSA` = `api/depreciation-schedule.test.ts`, `DSE` = `depreciation-schedule.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| **The basis from acquisition truth, one function:** (price + counted costs) × building / total allocable, half-up once; land and `FINANCING_RELATED` never in it; only a confirmed allocation feeds it; it equals the anschaffungsnahe check's basis | BC "ACC8: (300,000.00 + 18,000.00) × 254,400.00 / 318,000.00 …"; SC "counter-check: land is never in the basis …"; DSS "the schedule’s basis equals the anschaffungsnahe check’s basis …", "only the current allocation feeds the basis …"; DSE "the response example …"; ACC8 (mutations "building ratio dropped", "`FINANCING_RELATED` counted") |
| **The first year by the transfer month:** 6/12 from July, 1/12 for 31 December, nothing in 2026 for 1 January; never from the contract date (`TRANSFER_DATE_MISSING`) | SC "January 12/12, April 9/12, July 6/12, December 1/12 …", "a transfer on 2027-01-01 …", "counter-check: the contract date is never the start …"; DSE "the variants …"; ACC8 (mutations "first year 5/12 or 7/12") |
| **Never more than the basis:** the cumulative AfA reaches the basis exactly at the end and nothing after; a shorter life past its end takes nothing | SC "600, 480 and 400 months …", "a shorter life past its end takes nothing …", "property: random bases …" (mutation "cap removed": SC red; ACC8 green, its building runs to 2076) |
| **Per Acquisition among its buyers, owners = the property to the cent:** the basis split by largest remainder, each part's year rounded once, cumulatively, half-up | SC "largest remainder on an odd cent …", "property: random shares …", "mutation guard: a buyer of a later purchase never depreciates the seller’s basis …"; ACC8 (the odd-cent item, A + B = the property every year) |
| **Nothing estimated:** a missing figure is `null` with its reason, never 0.00 (`ALLOCATION_NOT_CONFIRMED`, `DISPOSAL_DATE_MISSING`, a second Acquisition not confirmed → `PARTIAL`) | SRU "counter-check: every NOT_CALCULABLE year has amount null …", "a second Acquisition with an unconfirmed allocation makes the years PARTIAL …"; ST "DISPOSAL_DATE_MISSING …"; DSE; ACC8 variants |
| **The disposal year as decided (2026-10-31):** pro rata up to the buyer's economic transfer, `CALCULATED` since the tax review of 2026-11-01 confirmed it (`end.disposal.verified` true; `DISPOSAL_YEAR_TO_VERIFY` only while it is false); the buyer's own component from their Acquisition | ST "B sells to C on 2029-07-01 …", "DISPOSAL_YEAR_TO_VERIFY only while the rule says unverified …"; DSE "B sells to C …"; ACC8 variant (B 1,017.60, C 880.00) |
| **A partial sale after several purchases is pro rata over all of them** (tax review 2026-11-01, Frage 11, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): the review's reference case, 50 % of 100,000.00 and 160,000.00 sold, leaves 130,000.00 (2,600.00 a year at 2 %, never FIFO 1,600.00 or LIFO 1,000.00); `SHARE_REDUCTION_SPLIT_TO_VERIFY` only while `shareReduction.verified` is false | ST "the review’s reference case …", "a later reduction across both components is pro rata …" |
| **`@1`'s rates confirmed, its thresholds not** (tax review 2026-11-01, Frage 1): a 2006–2022 year at a band rate is `CALCULATED`; one at a shorter useful life keeps `HISTORICAL_RULE_TO_VERIFY` (purchase and item part) | SRU "a start in 2020 …", "a shorter useful life under @1 keeps HISTORICAL_RULE_TO_VERIFY …"; SI "an item on a purchase with a shorter useful life under @1 …" |
| Derived on read in one snapshot, read-only, Realm-scoped | DSS "one snapshot …", "no cash mutated …", "Realm isolation …", "another Realm’s Acquisition, cost, allocation and Ownership …"; DSA "the asset unknown or of another Realm → 404 …" |

## 50. Capitalised costs and separate assets (VC-8-03, api-design §59B)

`SI` = `domains/depreciation/schedule-items.test.ts`, `SIO` = `domains/depreciation/schedule-items-owners.test.ts`, `SSA` = `domains/depreciation/schedule-separate-asset.test.ts`, `DSP` = `infrastructure/postgres/depreciation-separate-asset.test.ts`, `CI` = `infrastructure/postgres/capitalized-items.test.ts`, `DIE` = `depreciation-items.e2e.test.ts`. VC-X-36's abbreviations (`CPI`, `CIT`, `TYI`, `CPR`, `CPS`, `LICE`, `VL`) as in §41.

| Invariant | Tests |
|---|---|
| **Only the user's `CAPITALIZED` moves the basis:** the check's suggestion moves nothing; `NEEDS_REVIEW` is listed, not computed | SI "before the user capitalises (the sources DEDUCTIBLE): no item component …"; SIO "ITEM_CLASSIFICATION_NEEDS_REVIEW …"; DSP "a NEEDS_REVIEW capitalised item is listed, not computed …"; DIE; ACC8 (mutation "a suggested `CAPITALIZED` counted") |
| **Gross, never the net amount; at the owner's purchase rate (B11); `START_OF_YEAR` of the year the work was completed** (VC-X-38, §59F: confirmed, Prüfbericht 2026-11-01, Frage 5; `SUBSEQUENT_COST_START_TO_VERIFY` withdrawn) | SI "START_OF_YEAR: 714.00 …", "the net amount is never the basis …", "SUBSEQUENT_COST_START_TO_VERIFY withdrawn (§59F, Prüfbericht Frage 5 confirmed): no such flag, every year CALCULATED"; §52; ACC8 (35,700.00 gross; 2027 and 2028 final after recording) |
| **Never counted twice:** a capitalised source is in `capitalized`, in no Werbungskosten line, and in exactly one asset (the building or one separate asset) | SSA "every capitalised item is a component of exactly one asset …", "a linked item leaves the building’s basis …"; DSP "an item in two ACTIVE assets is refused (23505) …"; DIE; ACC8 (every year 2026–2031 at both levels; mutation "a capitalised item left in the Werbungskosten as well") |
| Owners + `NOT_OWNED` = the component = the property; a refund lowers the basis, never below zero | SIO "owners + NOT_OWNED = the component = the property …" (random), "REFUND_EXCEEDS_CAPITALIZED …"; SI "a refund takes no overflow …" |
| A separate asset runs from the month of `acquiredOn` under its own rule (`DE_AFA_MOVABLE_LINEAR@1`), not computable before 2023 | SSA "ACC8’s Einbauküche: 2027 450.00 …", "the month of acquiredOn, never the item’s date …", "NO_APPLICABLE_RULE for acquiredOn in 2022 …"; ACC8 (450.00, 600.00) |
| Realm isolation of the sources | CI "another Realm’s Ownership on the same PropertyReference takes no part"; DSP "a link to … another Realm’s source … is refused"; DIE "… Realm isolation …"; ACC8 (a separate asset naming Realm A's split from Realm B is `404`) |
| **A capitalised Loan interest source with P's part, exactly once** (VC-X-36, §59E): only through §58D's attribution (the set on the booking date, `distribute` over the whole set; `ELSEWHERE` and `NOT_ATTRIBUTED` no source; a later set changes nothing), with P's part never the split's whole amount, the owners' parts of P's part on the booking date, dated by the booking date (`START_OF_YEAR`); the PropertyReference's and the Loans' splits are two disjoint reads, a source read twice throws; over all PropertyReferences of the set the sources sum to the split, never more; the reads use their indexes | CIT "P1 300.00 and 270.01 (A 180.00/162.01, B 120.00/108.00), P2 200.00 and 180.00 (C), …", "an owner change after the booking date …", "NOT_ATTRIBUTED (before the set) and ELSEWHERE (not in the set) give no source; …", "property test: …", "a third split booked 2029-01-03 …"; CPR "the two reads are disjoint: …", "the plans of the second read of Loan interest and of the construction-period conditions inside the view snapshot use their indexes"; LICE (the example of 2028, 950.01 once) |
| **Only with a confirmed record** (question 23): a capitalised interest split (a Loan's or a PropertyReference's) is a source only with a `VALID` record in `CONFIRMED` or `ADVISOR_CONFIRMED`, not deductible, naming P (and the split's Loan); each condition alone fails it with its reason; a default never; without the rule's version the strict policy; a Loan source read without its facts never | CPI "§59E: each condition alone fails the source with its reason" (all), "the parameters decide: …"; CIT "variants: R UNREVIEWED gives no source …", "a Loan source read without its facts is never a source …", "a default (origin DEFAULT) and a DEDUCTIBLE classification are never a source"; CPS (the record's CHECKs, frozen, PropertyReferences, `down`) |
| **Never land:** a source only up to `buildingFundsShare` × the interest of its Loan (or PropertyReference) in its Transaction, exactly to the cent, the land share separated in the cash; a source is a component of P's building only, never of a separate asset | CPI "the land share: the split at most buildingFundsShare × its Transaction’s interest, exactly, to the cent"; TYI "the land share" (`LAND_SHARE_NOT_SEPARATED`), "the component only on a separate asset" |

## 51. Phase 8 exit (VC-8-06, roadmap Phase 8; implemented, productive recording disabled)

The exit of `docs/roadmap.md` Phase 8: *an AfA schedule is reproducible from acquisition truth, stored as derivation (not cash), and feeds the tax-year view.* With it the AfA figure of Phase 7's exit (P7-D8, §45). Each claim is shown **end to end through the HTTP API** by **ACC8** (`phase-8-acceptance.e2e.test.ts`, setup in `phase-8-acceptance.test-support.ts`), one scenario against PostgreSQL and the fake MRE, backed by §46–§50. The figures are invented and hand-computed here, so the test checks them literally. Every write goes through the API; a settable clock stands in for today.

**The switch.** Two servers share the database: one built as shipped (`DEPRECIATION_RECORDING_ENABLED` off) and one whose record use case is built with the switch on, as api-design §60 "Tests while it is off, and with it on" prescribes (no environment variable is set). Every version of ACC8 is recorded through the second; productively, nothing can be recorded until the switch is turned on (§60 "Turning it on"), so in production the AfA is a provisional preview and no year with AfA is final.

**The scenario (Realm A):** a unit linked from MRE; an Acquisition W (price 300,000.00; transfer tax 15,000.00, notary 2,000.00, land registry 1,000.00, `FINANCING_RELATED` 1,200.00; contract 2026-05-20, transfer **2026-07-01**; confirmed allocation 318,000.00 = land 63,600.00 + building 254,400.00) bought by A `3/5` and B `2/5` from 2026-07-01; a WEG membership (MEA 125/1000); the building, completed 1995, confirmed. Cash July–December 2026: rent 1,100.00 and advances 250.00 on the 15th, Hausgeld 210.00 on the 5th, classified by the user.

| Source | Date | Amount | Classification | AfA |
|---|---|---|---|---|
| Repair R | 2027-03-10 | 35,700.00 (net 30,000.00) | `MAINTENANCE`/`DEDUCTIBLE`, then `CAPITALIZED` on the check | 2 % of 35,700.00 = 714.00 a year from 2027 (A 428.40, B 285.60) |
| Einbauküche K | 2027-04-28 (acquired 2027-04-20) | 6,000.00 | `OTHER_EXPENSE`/`CAPITALIZED`, linked to a separate asset (10 years) | 600.00 a year; 2027 9/12 = 450.00 (A 270.00, B 180.00) |
| Item O | 2027-12-30 | 1,234.56 | `MAINTENANCE`/`CAPITALIZED` (not on the check) | see the odd cent below |
| Sonderumlage use U | 2028-02-15 | 9,000.00 | `WEG_SPENDING`/`DEDUCTIBLE`, then `CAPITALIZED` on the check | 180.00 a year from 2028 (A 108.00, B 72.00) |
| Extension E | 2030-09-15 | 12,000.00 | `MAINTENANCE`/`CAPITALIZED` (after the window) | 240.00 a year from 2030 (A 144.00, B 96.00) |

**The odd cent (O):** the parts by largest remainder: 1,234.56 × 3/5 = 740.736 and × 2/5 = 493.824, floors 740.73 + 493.82 = 1,234.55, the cent to the larger remainder: A 740.74, B 493.82. At 2 % a year, each part rounded cumulatively half-up: A 14.81484 → cumulative 14.81, 29.63, 44.44, 59.26, 74.07 → 14.81, 14.82, 14.81, 14.82, 14.81 (2027–2031); B 9.8764 → 9.88, 19.75, 29.63, 39.51, 49.38 → 9.88, 9.87, 9.88, 9.88, 9.87; the property the sum of its parts: 24.69, 24.69, 24.69, 24.70, 24.68.

**The building's AfA per year** (purchase 5,088.00 = A 3,052.80 + B 2,035.20; 2026 6/12):

| Year | Property | A | B | Arithmetic |
|---|---|---|---|---|
| 2026 | 2,544.00 | 1,526.40 | 1,017.60 | 254,400.00 × 2 % × 6/12 |
| 2027 | 5,826.69 | 3,496.01 | 2,330.68 | 5,088.00 + 714.00 + 24.69 (A 3,052.80 + 428.40 + 14.81) |
| 2028 | 6,006.69 | 3,604.02 | 2,402.67 | + 180.00, O 24.69 (A + 108.00, O 14.82) |
| 2029 | 6,006.69 | 3,604.01 | 2,402.68 | O 14.81 / 9.88 |
| 2030 | 6,246.70 | 3,748.02 | 2,498.68 | + 240.00, O 24.70 |
| 2031 | 6,246.68 | 3,748.01 | 2,498.67 | O 24.68 |

Before R and U are capitalised, 2027 and 2028 are 5,112.69 (5,088.00 + 24.69; A 3,067.61 / 3,067.62, B 2,045.08 / 2,045.07).

| Exit claim | ACC8 step | Backed by |
|---|---|---|
| **Reproducible from acquisition truth** | The schedule of W: basis 254,400.00 = (300,000.00 + 18,000.00) × 254,400.00 / 318,000.00, `excludedCosts` `FINANCING_RELATED` 1,200.00, the land in no component, rate `1/50`, start 2026-07 (6 months), owners' bases 152,640.00 and 101,760.00; 2026 2,544.00 (1,526.40, 1,017.60), 2027 5,088.00 (3,052.80, 2,035.20); the check's basis is the same 254,400.00; the shipped default reads the same years (`recordingEnabled` false vs true) | §49 |
| **… with later costs and a separate asset** | R and U capitalised: components R 35,700.00 from 2027-01 (714.00), O 1,234.56 from 2027-01 (24.69), U 9,000.00 from 2028-01 (180.00); E 12,000.00 from 2030-01 (240.00); the figures of the table; K under `DE_AFA_MOVABLE_LINEAR@1` (`1/10`, 2027-04, 450.00 / 600.00) and in the building's `excludedItems` | §50 |
| **Stored as derivation (not cash)** | Version 1 through 2026 (2027-02-15), version 2 through 2027 (2028-01-20: 2,544.00, 5,112.69); after R and U, 2027 `DEPRECIATION_CHANGED_SINCE_RECORDED` (recorded 5,112.69, derived 5,826.69, R `ADDED` 714.00), the line showing the derived figure; a record not naming 2027 `409 RECORDED_YEARS_WOULD_CHANGE`; version 3 through 2028 naming 2027 (2029-10-15), K's version 1 through 2028; version 3 read back through the shipped default `reproducible: true`, every year `UNCHANGED`, its years equal to the schedule's at both levels; the list 3 `CURRENT`, 2 and 1 `SUPERSEDED`; the start check resolves `DE_AFA_BUILDING_LINEAR@2` and `DE_AFA_MOVABLE_LINEAR@1` with their hashes | §46 |
| **The shipped default** | With the switch off the record is `409 RECORDING_NOT_ENABLED`, the version list stays empty, and 2026 is not final (`DEPRECIATION_SCHEDULE_NOT_RECORDED`, `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`); the view is the same through both servers | §46, §47 |
| **Feeds the tax-year view** | **2026:** Einnahmen 8,100.00 (6 × 1,100.00 + 6 × 250.00), Werbungskosten 3,804.00 (`WEG_HAUSGELD` 1,260.00 + `AFA_BUILDING` 2,544.00), result 4,296.00 `SURPLUS` `AFTER_DEPRECIATION` = 6,840.00 − 2,544.00; A 4,860.00 − 2,282.40 (756.00 + 1,526.40) = 2,577.60, B 3,240.00 − 1,521.60 = 1,718.40. After version 1: only `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` open. After the window (and version 3): **2026 final** (no flag, nothing open) at both levels. **2027** after capitalising: `MAINTENANCE` 0.00, `AFA_BUILDING` 5,826.69, `AFA_SEPARATE_ASSETS` 450.00, `capitalized` 42,934.56 (35,700.00 + 6,000.00 + 1,234.56), result −6,276.69 `LOSS`; **2028:** `WEG_SPENDING` 0.00, 6,006.69 and 600.00, `capitalized` 9,000.00; 2027 and 2028 stay open by `SUBSEQUENT_COST_START_TO_VERIFY` alone (counts 2 and 3: R, O, and U), as the VERIFY proposal intends (§58C "Pointers for VC-8-06") | §47 |
| **Every figure traceable** | Every year 2026–2031 at both levels: each AfA line the sum of its items and `itemCount` their number, each item naming asset, component, basis, rate, start, months and a rule listed in `ruleVersions`, no `sourceId` or direction; `AFA_BUILDING` and `AFA_SEPARATE_ASSETS` equal the schedules' year, per owner the schedules' owner parts | §47 |
| **Per owner** | Every year 2026–2031: A + B = the property for every Einnahmen and Werbungskosten line (both AfA lines included), both totals, `capitalized` and the result, to the cent; `notOwned` null; the owner views' result and AfA equal their `owners` entries | §47, §49 |
| **The anschaffungsnahe check crossing 15 %** | Threshold 38,160.00 (15 % of 254,400.00); R `DEDUCTIBLE` 30,000.00 net: `NOT_ABOVE_THRESHOLD` (O, `CAPITALIZED` not on the check, is not summed); U `DEDUCTIBLE` 9,000.00: 39,000.00 `ABOVE_THRESHOLD`, `affectedYears` [2027, 2028], both sources `suggestedTreatment` `CAPITALIZED`; the check `final` after 2029-07-01 and its strip | §43, §50 |
| **A year with interest via a Loan** | A Loan (allocated `MANUAL` `1/1` from 2026-10-01) with a 120.00 interest debit on 2026-09-20: 2026 not final again, `LOAN_INTEREST_NOT_ATTRIBUTED` its only flag, the AfA still 2,544.00 `UNCHANGED` | §44, §47 |
| **Variants** | Transfer 2026-12-31: 1/12 = 424.00 (254.40, 169.60), one month in the view; transfer 2027-01-01: 2026 0.00, 2027 5,088.00 from 2027-01; no confirmed allocation: `DEPRECIATION_NOT_AVAILABLE`, `AFA_BUILDING` 0.00 with no item, amount `null`, `BEFORE_DEPRECIATION`, gap `ALLOCATION_NOT_CONFIRMED`; two Acquisitions of 3/5 (building 144,000.00) and 2/5 (allocation unreviewed): 2027 `PARTIAL_DEPRECIATION`, `AFA_BUILDING` 2,880.00 (A 2,880.00, B 0.00), the gap naming X and B; B sells to C effective 2029-07-01 (§26.2): B's 2029 1,017.60 `CALCULATED` (the disposal year confirmed 2026-11-01, no `DISPOSAL_YEAR_TO_VERIFY`), C's own component (building 88,000.00) from 2029-07: 880.00, then 1,760.00; 2029 4,950.40 (3,052.80 + 1,017.60 + 880.00), 2030 4,812.80 | §49 |
| **Realm isolation** across Phase 8 | Realm B calls **every route of §59–§60** with Realm A's ids, one or more rows each in a table ACC8 compares with the routes the app serves (a new route without a row turns ACC8 red): the creates (a building on A's PropertyReference, a separate asset naming A's split), the read (with and without `?year`), the per-property list, amend, confirm, void, the schedule (with `ownerPartyId`), the record (through the server with the switch on), the version list and read: each `404 NOT_FOUND`; every row of §58C's tables (the depreciation tables and 0052's included) and the AuditRecord count unchanged after each | §46, §48 |

**Counter-checks** within ACC8 (phase-8-plan §2 "ACC8"):
- **AfA as cash:** every row and version of `ledger_transaction` and `transaction_split` is the same after every Phase-8 command (the asset creates and confirm, the records, the schedule reads); no AfA item names a split or a direction;
- **land in the basis:** the basis is 254,400.00, not 318,000.00 (the schedule and the check);
- **a source counted twice:** R, O, K, U and E are in no Werbungskosten line of any year 2026–2031 at either level;
- **a suggestion moving money:** above 15 % and before the user capitalises, the schedule of 2027–2028 is unchanged (5,112.69), R stays on `MAINTENANCE` (35,700.00, `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN`) and U on `WEG_SPENDING` (9,000.00), neither year final;
- **a recorded version changed:** a direct `UPDATE` and a `DELETE` of version 3's entries are refused by the schema (`23000`);
- **a figure without its components:** the traceability step above.

**Mutations** that turn ACC8 red (each applied alone, ACC8 run, the code restored; run on VC-8-06's branch):

| Mutation | Result |
|---|---|
| the first-year rule off by one month: the start month not counted (5/12; 0/12 for 31 December), or one month early (7/12; 2/12) | ACC8 red (the schedule of W) |
| the band boundary at 2023 made inclusive of 2022; the 1925 boundary moved to 1926 | RT red; ACC8 green, as the plan expects (1995 keeps 2 %) |
| the building ratio dropped (land in the basis) | ACC8 red |
| `FINANCING_RELATED` counted | ACC8 red |
| a suggested `CAPITALIZED` counted in the basis (a `DEDUCTIBLE` `MAINTENANCE` source read and computed as capitalised) | ACC8 red (version 2 of 2027) |
| a capitalised item left in the Werbungskosten as well | ACC8 red (`MAINTENANCE` of 2027) |
| the owners' parts floored with the rest dropped (`largestRemainder` keeps the floors) | ACC8 red (A + B ≠ the property in 2027: 42,934.55 against 42,934.56) |
| the cap at the basis removed (the walk past full depreciation) | SC red; ACC8 green, as the plan expects (the building runs to 2076) |
| `result.basis` left at `BEFORE_DEPRECIATION`; the AfA not subtracted from the result | ACC8 red, each |
| a recorded version overwritten in place (0052's append-only guard letting an `UPDATE` through) | ACC8 red (the counter-check) |
| the Realm filter dropped from the asset read | ACC8 red (Realm B reads Realm A's asset) |

**Not shown by ACC8, and where it is:**
- **The productive enablement.** Turning the switch on is an operator's act after the tax advisor's answers, the open tests of VC-X-35 and a documented owner decision (api-design §60 "Turning it on"); ACC8 records through test wiring only. Until then "stored as derivation" holds in tests, not in production: the productive AfA is a provisional preview and no year with AfA is final.
- **2027 final after recording** (the plan's sketch) needed `SUBSEQUENT_COST_START_TO_VERIFY` verified before the freeze (§59B open question 1, §60 open question 5). **Since VC-X-38 (§59F):** the flag is withdrawn (Prüfbericht 2026-11-01, Frage 5, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01), every item states its performance, and ACC8 asserts 2026, 2027 and 2028 final after version 3 (test wiring only; recording stays disabled productively).
- **The start `MONTH_OF_DATE`** (595.00 and 165.00) and the pooled end are shown in SI with test registries, not in ACC8, which runs the decided `START_OF_YEAR`.
- **An existing owner's additional share** (VC-X-30, §28.1A) is shown in DSE and `phase-2-ownership-change.e2e.test.ts`, the cap counting the AfA components in TD and TDR (§47).

## 52. The period of performance (VC-X-38, api-design §59F)

Tax review of 2026-11-01, questions 5, 14 and 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); the owner's decisions of 2026-11-02. `APF` = `domains/taxation/anschaffungsnahe-performance.test.ts`, `CPF` = `domains/taxation/classification-performance.test.ts`, `SIP` = `domains/depreciation/schedule-items-performance.test.ts`, `CPS0058` = `infrastructure/postgres/classification-performance-schema.test.ts`, `APR` = `infrastructure/postgres/anschaffungsnahe-performance-read.test.ts`, `TCP` = `api/tax-classification-performance.test.ts`, `CPE` = `classification-performance.e2e.test.ts`; `FRZ` = `infrastructure/hashing/frozen-rules.test.ts`.

| Invariant | Tests |
|---|---|
| **Never the booking date:** the check's part in the window comes from the performance alone, as bounds (`lower` ≤ `upper`), never estimated and never spread by calendar days; an undated source counts `0` in the lower bound | APF "inside exact; before and after 0; across the end with and without a point at W; across the start; never by calendar days", "all five undated: each is undetermined in the search range, the lower bound 0.00, never dated by its booking date"; CPE |
| **Decided only by the bounds:** above by the lower bound against 15 % of the basis's upper bound; not above by the upper bound only with complete sources; in between `NOT_COMPUTABLE` (`PERFORMANCE_IN_WINDOW_UNKNOWN`); combined with §59D's basis bounds | APF "one cent below and above 15 % by the lower and by the upper bound; final with undated sources only when not above", "combined with the basis bounds of §59D: the basis gives the reason where both are open"; ACC7 (§59F steps) |
| **No relevant source dropped by its payment date:** dated sources read whatever their booking date; undated ones in the search range (90 / 365 days, the rule's parameters) in the upper bound, beyond it within the outer bound listed in `outsideSearchRange` and never summed; no `NOT_ABOVE_THRESHOLD` with such a source (`SOURCES_OUTSIDE_SEARCH_RANGE`) | APF "variants: (a) S5 dated final; (b) S4 and S5 undated NOT_COMPUTABLE; (c) S3 between two points; (d) S6 outside the search range", "a refund never pushes over on a guess; a partial acquisition by the exact fraction; undated sources in the search range edges", "the parameters are read from the rule: a test registry with other read days changes the search range and the result"; APR "a source booked 117 days and two years after the window, and an advance 13 days before it, all performed in it: read and summed", "undated: 90 days before and 365 after summed in the upper bound; 91 and 366 listed outside; beyond the outer bound not read" |
| **A straddling source is never suggested or capitalised as a whole** (only by an evidenced partial treatment since VC-X-38 Part 2, §52A): its share shown (exact with an evidenced point at the edge), `PERFORMANCE_STRADDLES_WINDOW`, `splitRequired`; a capitalisation on the check needs the work wholly in the window (`PERFORMANCE_REQUIRED`, `MISSING` / `STRADDLES_WINDOW`; `OUTSIDE_WINDOW` by the performance), in the domain and in 0058's guard | APF "30,100.00 > 29,700.00: ABOVE_THRESHOLD, upper 31,300.00, not final by S5; S1, S2, S4 suggested, S3 shown with its share and split required"; CPF "MISSING without; STRADDLES_WINDOW at either edge; OUTSIDE_WINDOW by the performance; wholly inside accepted, the booking date outside"; CPS0058 "the anschaffungsnahe link needs the performance wholly in the window; the booking date is never compared"; CPE |
| **Evidenced shares only:** points need a source reference (`PERFORMANCE_EVIDENCE_REQUIRED`); an estimated point is read as none (`PERFORMANCE_PROGRESS_ESTIMATED`); a point below the amount used; the dates within three years of the source's date | APF "a refund swaps the bounds; an estimated point is ignored (not an evidenced share)", "a source performed wholly outside is PERFORMED_OUTSIDE_WINDOW whatever its booking date; estimated points read as none, flagged"; CPF "points without a source reference refused (PERFORMANCE_EVIDENCE_REQUIRED); a period alone needs none", "a point not below the amount used refused (the net amount, else the gross); one cent below accepted", "PERFORMANCE_OUT_OF_RANGE beyond three years of the source date, both directions; the edges accepted"; CPE |
| **Never on interest or `NOT_RELEVANT`;** the field errors all at once; the order after `NET_AMOUNT_EXCEEDS_GROSS`; the fingerprint only when given | CPF "interest refused: a LOAN_INTEREST split classified MAINTENANCE; counter-check: a MAINTENANCE split accepted", "the order: NET_AMOUNT_EXCEEDS_GROSS before the performance, the performance before the Acquisition (404)", "includes the performance only when given: a body without it keeps its fingerprint; two performances differ"; TCP "every field error at once; the lines that take it; accepted and passed on, absent when not given", "the error answers: 400 NOT_ALLOWED on interest, the three 422s and PERFORMANCE_REQUIRED with its cause"; CPS0058 "allowed only on MAINTENANCE/WEG_SPENDING or CAPITALIZED, never NOT_RELEVANT, interest or a deposit; counter-checks accepted" |
| **The schema past the repository (0058):** period both set and ordered; points checked at commit, inserted only by their classification's transaction, never changed; the new columns frozen; `up` refused with a recorded version, `down` with a stated performance; **no backfill** | CPS0058 "the period: both set or both null, from not after until (23514); counter-check: a one-day period and none are accepted", "the points at commit: inside [from, until), ascending in date and amount, the estimate flag exactly with points; counter-check accepted", "a point added later, changed or deleted is refused; the new columns never change; created_txid never given; counter-check: a review step still writes", "up refused with a recorded version; down refused with a stated performance; counter-checks: both pass without" |
| **A building item starts at the completion of its work** (`START_OF_YEAR` of `performance.until`); without a performance `PERFORMANCE_DATE_MISSING`, across a year end `PERFORMANCE_SPANS_YEAR_END`, in every year, amounts `null`, never 0.00, never the booking year; the record command refuses either; interest and a separate asset unaffected; the owners from the share date | SIP "booked 2028-02-01 (tax year 2028), performed 2027-01-10 to 2027-02-28: from 2027-01, 714.00 in 2027; CAPITALIZED_YEAR_DIFFERS with the start", "MONTH_OF_DATE (a test registry) reads the month of the completion", "§59F example: S2 booked 2029-07-10, performed until 2028-12-20, 11,305.00 gross: 226.10 in 2028 and 2029, never nothing in 2028", "PERFORMANCE_DATE_MISSING: every year, the component and owner amounts null, never 0.00 and never by the booking year", "PERFORMANCE_SPANS_YEAR_END: across 31 December not computed in any year, never put into the completion year", "the record command refuses a run with either reason (SCHEDULE_NOT_COMPLETE names the component)", "the owners and their parts follow the share date, not the performance; interest keeps its booking date"; CPE; ACC8 (the undated step) |
| **The confirmed rule:** `subsequentCostStart.verified` true; `notBeforeOwnerStart` confirmed with VC-X-110 (E2, `verified: true`), so a start it moves carries no flag (`SUBSEQUENT_COST_OWNER_START_TO_VERIFY` withdrawn, §52B); `@1` and `@2` identical; the pinned hashes updated explicitly | SIP "notBeforeOwnerStart moves a start to the owner’s start without a flag: SUBSEQUENT_COST_OWNER_START_TO_VERIFY is withdrawn (mutation 8)"; `registry.test.ts` "DE_AFA_BUILDING_LINEAR: the parameters of §59B in both versions, read from the registry"; FRZ "%s@%i keeps its pinned hash", "counter-checks on a copy of the building rule: …", "counter-checks on a copy of the check rule (§59F): …" |
| **Stored inputs and the fingerprint:** the performance stored where it decides the start; the stored inputs recompute the same entries; a changed completion year changes every year's fingerprint from the earlier start | SIP "the performance is stored where it decides the start, recomputes the same entries, and moves the fingerprint from the earlier start" |
| **An unclassified source beyond the search range keeps the check open** (decision 239-8, (Entscheidung des Projektinhabers, 2026-11-02)): within the outer bound listed in `unclassified` with `beyondSearchRange: true` (`false` within the search range; no key in the other lists), never summed, never `NOT_COMPUTABLE`, the check `NOT_FINAL` (`UNCLASSIFIED_SOURCES`); beyond the outer bound not listed; classified, it moves to `outsideSearchRange` (`NOT_COMPUTABLE`) | `domains/taxation/anschaffungsnahe-unclassified.test.ts` "at the search-range edge listed with beyondSearchRange false; one day beyond, and at the outer bound, true; beyond the outer bound not listed", "never summed and never NOT_COMPUTABLE: the sums unchanged; a classified undated source just beyond is NOT_COMPUTABLE instead (counter-check)", "above the threshold: the outcome holds, the suggestion stays and is not final; the other lists keep no marker"; APR "decision 239-8: unclassified splits at the search-range edge, one day beyond and at the outer bound listed and marked; beyond it not read; NOT_FINAL, never NOT_COMPUTABLE"; CPE "decision 239-8 over HTTP: an unclassified split beyond the search range keeps the check NOT_FINAL, marked; the sums and the view unchanged; Realm isolation" |
| **`CAPITALIZED_YEAR_DIFFERS` at a level by state** (decision 239-7, (Entscheidung des Projektinhabers, 2026-11-02)): informative where the start comes from the performance (`PERFORMANCE_UNTIL`), open otherwise; at the property and the owner level, in the schedule's review, the years' `calculationStatus`, the recorded flag levels and the tax-year view; the figures unchanged | SIP "informative where dateSource is PERFORMANCE_UNTIL: in the review, the component years and the recorded flags; the figures unchanged", "open otherwise: an item starting on its own date (ITEM_DATE) keeps the flag open, the years provisional and the recorded level OPEN"; `infrastructure/postgres/tax-year-depreciation.test.ts` "carries each Depreciation code at the level of §58C’s review table (§59A, §59B, §60)"; `domains/taxation/tax-year-depreciation.test.ts` (the review table: informative alone final, open not); CPE "the example of §59F: …" (schedule and view of 2029, both levels) |
| **ACC8 with the switch off** (decision 239-6, (Entscheidung des Projektinhabers, 2026-11-02)): where 2027 and 2028 become final in test wiring, the shipped default refuses the record (`409 RECORDING_NOT_ENABLED`), writes nothing and shows both years not final, equal to the test wiring's views | ACC8 "the Phase-8 exit, claim by claim (ACC8)" |
| **A final check confirms the check, not the tax year;** the performance moves no cash year | APF "a final check confirms the check, not the tax year: it closes no other flag and moves no cash year" |
| **History, money, Realm isolation:** `TAX_CLASSIFIED` carries the performance; no cash or Acquisition row changes; another Realm reads and writes nothing | APR "Realm isolation: another Realm reads no check and no meaning; the classification with its points reads back as stored"; CPE "the example of §59F: ABOVE_THRESHOLD by the performance, S3 shown with its share, S2 capitalised from 2028; history, money, Realm isolation" |

## 52A. The partial treatment of a straddling source (VC-X-38 Part 2, api-design §59F "As implemented (VC-X-38 Part 2)")

Decision 239-2 (Entscheidung des Projektinhabers, 2026-11-02); Prüfbericht 2026-11-01, Frage 14 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). `PT` = `domains/taxation/partial-treatment.test.ts`, `CPT` = `infrastructure/postgres/classification-partial-treatment.test.ts`, `CPTE` = `classification-partial-treatment.e2e.test.ts`; `TCP` and `FRZ` as in §52.

| Invariant | Tests |
|---|---|
| **The parts come from the evidenced points only:** the window part `CAPITALIZED`, the rest `DEDUCTIBLE`, summing to the source's amount; across the end a point on `W`; never estimated, never by calendar days | PT "across the window end with a point on W: 5,600.00 CAPITALIZED, 2,800.00 DEDUCTIBLE, summing to the source"; CPTE |
| **Only across the window's end** (until VC-X-156, below; the owner's review of #252; 239-2 and Frage 14 cover the end only): a source begun before the transfer date, across the start or across both edges, is refused with `partialTreatment` (`PERFORMANCE_REQUIRED` / `STRADDLES_START`), even with points on `S − 1` and `W`; nothing written (classifications, parts, AuditRecords, cash unchanged); refused past the repository too (0062's link guard); whole it stays `STRADDLES_WINDOW` | PT "across the window start, even with a point on S - 1: STRADDLES_START, no parts (work before the transfer is not decided)", "across both edges, even with points on S - 1 and W: STRADDLES_START, no parts; counter-check: the end alone with W exact", "a source begun before the transfer date (the start, or both edges) is refused STRADDLES_START with points on each edge; whole still STRADDLES_WINDOW", "a WEG withdrawal (no cash to correct): …"; CPT "a split across the transfer date or across both edges: refused STRADDLES_START with points on each edge; nothing written", "a WEG withdrawal across the transfer date: refused STRADDLES_START, nothing written; counter-check: across the end the parts of its unit share", "the link of a partial treatment: the work straddling the window end only; counter-check: an end straddle accepted only as partial"; TCP "the error answers: …"; CPTE (S6 refused, nothing written) |
| **The remaining refusal:** points that leave the edge open (a point on `W + 1`, points only around the edge, none) and an estimated point → `PERFORMANCE_REQUIRED` / `SPLIT_NOT_EVIDENCED` with the evidenced bounds; without `partialTreatment` a straddling source is still refused whole (`STRADDLES_WINDOW`); wholly in the window `NOT_STRADDLING`; nothing written on a refusal | PT "points exactly at the edge decide: …", "points missing at the edge: refused with the evidenced bounds, never spread by calendar days; no points: 0 to the whole amount", "an estimated point is ignored (239-1): the same point estimated leaves the part open", "the remaining refusals: …", "the order: OUTSIDE_WINDOW before the partial treatment; …", "accepted with the parts from the evidenced points; without the partial treatment the whole capitalisation is still refused"; CPT "refused where the evidenced points leave the part open, an estimated point included; nothing written"; TCP "the error answers: …"; CPTE |
| **Money to the cent, deterministic:** with a net amount the gross window part pro rata, half-up once, the rest the gross less it | PT "with a net amount: the gross window part pro rata, half-up to the cent, the rest the gross amount less it (the sum exact)" |
| **Read from the rule:** `DE_ANSCHAFFUNGSNAHE@1`'s `performance.partialTreatment` (`straddledEdge` `END`); without it the refusal of VC-X-38; the pinned hash updated explicitly | PT "read from the rule: without performance.partialTreatment the partial treatment is refused as before (STRADDLES_WINDOW)"; FRZ "counter-checks on a copy of the check rule (VC-X-38 Part 2): the partial treatment changes the hash; the version before it had the pinned 6f14e4ac…1c57", "counter-checks on a copy of the check rule (review of #252): the straddled edge changes the hash; without it the pinned dadb1895…6587" |
| **The check counts exactly the window part:** its sums equal before (`DEDUCTIBLE`) and after (partial); `splitRequired` false only for a partial treatment on this check | PT "before (DEDUCTIBLE) and after (partial, CAPITALIZED on the check): sum, upper bound and percent equal; the split no longer required", "counter-check: a partial treatment on another Acquisition does not mark the split done here"; CPTE |
| **The view and the item:** one item per part, placed by its part, the parts shared out per owner on their own (owners = property per part); the capitalised item the window part only, started by §59F's rule (`START_OF_YEAR` of the completion); the suggestion followed (informative) | PT "the window part in capitalized, the rest on MAINTENANCE (immediate), …", "two owners 1/3 and 2/3: each part shared out on its own; …", "the capitalised item takes the window part only, …", "the review: ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN on both parts informative …"; CPTE (5,600.00 from 2029-01, 112.00 in 2029; owners 1,866.67 / 3,733.33) |
| **No cash correction; WEG sources take the parts of their unit share** | CPT "created with its parts …; cash unchanged", "a WEG withdrawal across the transfer date: refused STRADDLES_START, nothing written; counter-check: across the end the parts of its unit share"; PT "a WEG withdrawal (no cash to correct): …"; CPTE (every cash row unchanged) |
| **The schema past the repository (0062):** the flag only with `CAPITALIZED`, the link and a performance; exactly both parts summing to the source at commit, none without the flag; the parts inserted only by their classification's transaction, never changed; the flag frozen; the link of a partial treatment only for work straddling the window's end (begun within the window, completed after it); `down` refused with a partial treatment | CPT "tax_classification_partial_treatment: …", "the parts at commit: …", "the link of a partial treatment: …", "a part added later, changed or deleted is refused; partial_treatment never changes; …", "down refused with a partial treatment; counter-check: passes without, the column and the table gone" |
| **History, re-classification, Realm isolation:** `TAX_CLASSIFIED` with `treatmentParts`; withdrawn by a superseding classification, re-classified again; another Realm cannot classify or read | CPT "created with its parts …; history: create, withdraw by a DEDUCTIBLE classification, partial again; cash unchanged", "Realm isolation: another Realm cannot classify the split, nor read the classification"; PT "the fingerprint takes the partial treatment only when asked for, …"; CPTE |


### 52A.1 The split at the window's start (VC-X-156, api/depreciation.md §59F "As implemented (VC-X-156)")

Entscheidung des Projektinhabers, 2026-12-28 (H1–H8, Punkt 8) and 2026-12-29 (questions 1–7 as proposed, the advance rule, C1, C2). `PTB` = `domains/taxation/partial-treatment-before-transfer.test.ts`, `PTBS` = `infrastructure/postgres/partial-treatment-before-transfer-schema.test.ts`; `PT`, `CPT`, `CPTE` and `FRZ` as above. This replaces the row "Only across the window's end" for the start.

| Invariant | Tests |
|---|---|
| **Begun before the transfer date and split:** part 0 `BEFORE_TRANSFER` (no treatment) from the evidenced point on `S − 1`, never by calendar days, never estimated; the window part, and across both edges the part after `W`; each > 0, the sum exact; part 0 half-up, then the window part half-up, the rest the remainder | PTB "parts …" (H4, both edges, net rounding, the bounds, the estimated point, S − 1 = 0, all before S); PT "a source begun before the transfer date …"; CPT "a split across the transfer date or across both edges: written with part 0 …"; CPTE |
| **`DEDUCTIBLE` without the link (C1, C2):** the transfer date of the property's one confirmed Acquisition; none `ACQUISITION_MISSING`, several `ACQUISITION_AMBIGUOUS` (`acquisitionId: null`); parts 0 and 1 only; the end alone `NOT_STRADDLING`; never a WEG cost line | PTB "create …"; PTBS "through the repository …" |
| **Part 0 never counts and is never placed:** not in the 15 % sum, a line, a capitalised item or a basis; the view reason `BEFORE_TRANSFER_PART_OPEN` (not final) or, with a category, `BEFORE_TRANSFER_PART_CLASSIFIED` (informative); a later sum above 15 % changes nothing by itself | PTB "the check …" (with the counter-check at the threshold), "the view …" |
| **Read from the rule:** `straddledEdge` `START_AND_END`, `beforeTransferPart`, `beforeTransferCategories`; without them `STRADDLES_START` as before; the pin changed explicitly | PT "endOnly …"; PTB "the default mode …"; FRZ "counter-checks on a copy of the check rule (VC-X-156) …" |
| **The schema past the repository (0096):** the part kinds and the category; `DEDUCTIBLE` partial only without the link and an anschaffungsnahe treatment; the guard (one confirmed Acquisition, the work across its transfer date; a linked split may cross the start); at commit the parts the dates call for, the window part's treatment, the exact sum; `down` refused with a part 0, else 0062's, 0066's and 0083's objects back, up again | PTBS "the guards past the repository …", "down refused …"; CPT "tax_classification_partial_treatment: …", "the link of a partial treatment …" |
## 52B. Work across a year end (VC-X-110, api-design §59F "Amendment: work across a year end, and the owner's start")

Steuerrecherche 2026-12-18, E1 and E2 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); the spec decided by the owner on 2026-12-19; migration 0082. `SYP` = `domains/depreciation/schedule-year-parts.test.ts`, `SVYP` = `infrastructure/postgres/schedule-version-year-parts-schema.test.ts`, `PYE` = `performance-year-end.e2e.test.ts`, `CPP` = `domains/taxation/capitalized-items-partial.test.ts`, `PTY` = `partial-treatment-year-end.e2e.test.ts`, `CBT` = `domains/taxation/capitalized-items-before-transfer.test.ts`, `PBY` = `partial-treatment-before-transfer-year-end.e2e.test.ts` (VC-X-163); `SIP` and `FRZ` as in §52.

| Invariant | Tests |
|---|---|
| **One part per year of origin from the evidenced state at 31 December:** the share `cₖ` of the amount used (`netAmount` if given) applied to the gross basis; each part from January of its year, never before the owner's start; `yearParts` and `start` (`PERFORMANCE_YEAR_END_PROGRESS`, `date` the first point's day) on the one component | SYP "2027-10 to 2028-03 with 2/5 at 2027-12-31: …", "the owner’s check (E2): an owner from 2027-07-01 …"; PYE |
| **No state, no figure:** a year end without an evidenced point (a point on 30 December, an estimated point) keeps the item not computable with `missingYearEnds` and `estimatedYearEnds`; the record refuses it (`SCHEDULE_NOT_COMPLETE`) | SYP "a year end without a point is listed; …", "an estimated point is no evidence: …", "the record command still refuses …"; PYE |
| **A partially treated item across a year end on its capitalised part** (item 13, open question 8 decided 2026-12-20): the period to `W`, the points to `W`, `amount(W)` as the amount used, only the year ends before `W` required; within one year, without a partial treatment, or without an identified `W` unchanged (then `PERFORMANCE_SPANS_YEAR_END` with `from`, `until` and the classification only) | CPP; PTY; SYP "a partially treated item whose W Taxation did not identify stays as before: …" |
| **A split at the transfer date across a year end on its stretch from `S`** (VC-X-163, decided 2027-01-01): `S − 1` the one point whose gross part is part 0, `W` (across both edges) the one later point whose gross part of `amount(W) − amount(S − 1)` is part 1; the period `S … E`, the points after `S − 1` with `amount(S − 1)` subtracted, `amount(E) − amount(S − 1)` as the amount used, so `cₖ = (amount(Dₖ) − amount(S − 1)) / (amount(E) − amount(S − 1))`; only the year ends `S ≤ Dₖ < E` required; part 0 never in the AfA; within one year, without a match or without a part 0 unchanged | CBT; SYP "a split at the transfer date across a year end, on its stretch from S" (3,000.00 and 5,000.00 per owner); PBY; `domains/taxation/partial-treatment-before-transfer.test.ts` "the capitalised item of a split at S across a year end is normalised …" |
| **The money adds up:** cumulative half-up per owner part on the absolute value, the sign restored; an owner's parts sum to their basis; a 0.00 year has no part | SYP "cumulative half-up per owner part: …" |
| **Stored inputs and the fingerprint:** the year parts and the amount used stored (0082) and re-derived from the stored inputs alone; another point at 31 December changes the fingerprint from the earlier of the two first years (`INPUTS_CHANGED`) | SYP "the year parts and the amount used are stored, …", "the owner’s check recorded …", "two year ends …", "the owner’s check: a superseding classification …"; PYE |
| **The schema past the repository (0082):** year parts and amount used together, exactly with the new source, only on an item, 2–6 entries, the amount positive with two decimals; 0058's CHECK widened (start on 31 December of the first year); `down` refused while a version stores year parts, then 0058's CHECK restored; `up` again | SVYP |
| **Only the building rule moves:** `DE_AFA_BUILDING_LINEAR@1`/`@2` re-pinned with the hash before; each new value moves the hash; the other rules keep theirs | FRZ "counter-check of VC-X-110 (§59F amendment): …", "%s@%i keeps its pinned hash" |

## 53. The residual value over the remaining useful life (VC-X-41 Part 2, api-design §59G)

Tax review of 2026-11-01, questions 8 and 9 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); the owner's decisions of 2026-11-02 on §59G open questions 2, 3, 4, 5, 8, 10 and 11 (Entscheidung des Projektinhabers, 2026-11-02). `SR2` = `domains/depreciation/schedule-residual.test.ts`, `SRO` = `domains/depreciation/schedule-residual-owners.test.ts`, `SRI` = `domains/depreciation/schedule-residual-items.test.ts`, `SRV` = `domains/depreciation/schedule-residual-version.test.ts`, `SSL` = `domains/depreciation/schedule-shorter-life.test.ts` (Part 1 under its test registry), `DAS0061` = `infrastructure/postgres/depreciation-declared-afa-schema.test.ts`, `SVS` = `infrastructure/postgres/depreciation-schedule-version-schema.test.ts`, `SVR` = `infrastructure/postgres/depreciation-schedule-version-repository.test.ts`, `SLE` = `depreciation-shorter-life.e2e.test.ts`; `FRZ` = `infrastructure/hashing/frozen-rules.test.ts`.

| Invariant | Tests |
|---|---|
| **Never retroactive:** every year before `YE` byte-identical to the band only and to Part 1 (amounts, cumulative, residual value); `FROM_START` keeps its figures, with or without a declared AfA | SR2 "no retroactive change: the years before YE byte-identical to the band only and to Part 1; FROM_START keeps today’s figures"; SLE "a Stichtag in the first year, moved after it …" |
| **The example to the cent:** from 2027-01 each owner's `R_i` over 33 years to 2059-12, every year re-derived independently, the sums 144,000.00 and 96,000.00, `annualFraction` `63/2200` | SR2 "the example literally: …" |
| **The carried-forward residual value:** `R_i` from the amount shown, never the exact `b_i(1 − U)`; the declared AfA compared with that same amount, rounded half-up (never truncated); the last year closes the basis | SRO "a residual value with fractions of a cent in the exact consumption: …", "the declared AfA is compared with the amount shown, rounded half-up: …" (truncation red), "U exact across a band year of @1 and of @2 …" |
| **The switch from January** (both values of `evidenceYearCounts`): a Stichtag on 1 January or 31 December gives the same years; the Stichtag's month splits `YE` and moves `L`, the sums unchanged | SR2 "from January: …", "the Stichtag’s month (test registry): …"; SRV (both registries) |
| **The threshold from the first year:** `(YE − Y1) + n` below `shorterThanYears`; exactly the threshold is not shorter (band, `USEFUL_LIFE_NOT_SHORTER` with `yearsFromFirstYear`, no release check); `FROM_START` judged on `n`; `YE = Y1 + 1` | SR2 "the threshold from the first year: …", "YE = Y1 + 1: …" |
| **The release per owner:** `ADVISOR_CONFIRMED`, the entry's own evidence, a release note and the owner's declared AfA through `YE − 1`, equal to the cent (never a tolerance), else that owner's years from `YE` `null` with `SHORTER_USEFUL_LIFE_RELEASE_MISSING` / `DECLARED_AFA_DIFFERS`; the other owners computed; the component and the property `null`, never 0.00; another `throughYear` counts as none; the rule's parameter, not a constant | SR2 "A matching and B one cent off: …", "none recorded for B: …", "a late evidence only CONFIRMED, …"; SLE (over HTTP, the tax-year view) |
| **Owners at the switch:** a sale after `YE` keeps the sold residual (B 1,374.55 in 2032, 75,600.00 stays); a tenure ended before `YE` is not affected; a share reduced before the switch still not supported (`cause: SHARE_REDUCED_BEFORE_SWITCH`); `HISTORICAL_RULE_TO_VERIFY` only from the switch while the thresholds are open | SRO "B sells the whole 2/5 …", "a tenure ended before YE …", "a share reduced between the first year and the switch …", "HISTORICAL_RULE_TO_VERIFY: …" |
| **Later costs to `L`:** a part after `S` at `1/(L − first + 1)`, one begun before at the band then its rest, a refund alike, all ending in `L` to the cent; `POOLED_BASIS` = `PER_ITEM_SERIES`, no `SUBSEQUENT_COST_END_TO_VERIFY`; after `L` `REMAINING_USEFUL_LIFE_ENDED`; an owner stopped from `YE` stops their item part; heirs and `NOT_OWNED` at the band; the owners and `NOT_OWNED` summing to the component and the property | SRI "later costs over the remaining useful life (…)" (all) |
| **`rateEntry`, never the stored entry** (#238 M6, #240) at the pooled walk and the nominal last month | SRI "the purchase’s rateEntry, never its stored entry (#238 M6, #240)" |
| **An evidence before the contract year stays not computable** | SR2 "a Stichtag before the contract year stays not computable …"; SSL |
| **Recorded versions:** the Stichtag and the declared AfA stored; the stored inputs recompute the entries under every registry, also read back from the database; the declared AfA in the fingerprint from `YE` only, the Stichtag from the first year, the document date never | SRV (all); SVR "§59G Part 2: a late evidence recorded through 2027 …" |
| **The schema past the repository (0061):** owner of the Realm, once; amount ≥ 0 with two places; year; reference 1–500; no other key; at most 20; only after the contract year; on insert and update; the version CHECK; `up` / `down` refused as stated; **no backfill** | DAS0061 (all); SVS "§59G (0056, 0061): …" |
| **The field at the boundary:** 400 per field, `422 DECLARED_AFA_NOT_APPLICABLE`, another Realm's owner `404`, nothing written; a change resets the review state; the AuditRecords carry it; another Realm's asset `404` | SLE "§59G Part 2: the declared AfA at the boundary: …"; DAS0061 "create stores the declared AfA …", "refusals: …" |
| **The rule in place:** `@1` and `@2` identical; the pinned hashes updated explicitly, a counter-check recomputing Part 1's; each Part 2 value moves the hash | `domains/tax-rules/registry.test.ts` "DE_AFA_BUILDING_LINEAR: §59G Parts 1 and 2 (VC-X-41) …"; FRZ "counter-check of VC-X-41 Part 2 (§59G): …", "%s@%i keeps its pinned hash" |
| **History, money, Realm isolation:** no cash, split, classification, purchase or Ownership row changed; one AuditRecord per amend with the declared AfA | SLE "a Stichtag in the first year, moved after it …" |

## 53A. The switch at the Stichtag, not before the first open year (VC-X-102, api-design §59I)

The owner's decisions of 2026-12-15 on §59I (Entscheidung des Projektinhabers, 2026-12-15). `SOY` = `domains/depreciation/schedule-switch-open-year.test.ts`, `FOY` = `infrastructure/postgres/depreciation-first-open-year-schema.test.ts`; `SLE`, `SVR`, `FRZ` as in §53.

| Invariant | Tests |
|---|---|
| **The switch month:** `S = max(B, January of O)`, `B = F` for a Stichtag in or before the first year, else the Stichtag's month; `L = B + 12·n − 1`, not moved by `O`; `FROM_START` exactly when `S = F`; no January rule; the residual value at the end of `S − 1` | SOY (the example's columns, `O` = 2025, `FROM_START` for a Stichtag later in the first year) |
| **The first open year is part of the release:** missing on a late Stichtag or a late document → `SHORTER_USEFUL_LIFE_RELEASE_MISSING` naming `FIRST_OPEN_YEAR` before `DECLARED_AFA`; never read as "all open"; `S > L` → `SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR`, amounts `null` | SOY; SLE |
| **The declared AfA through `year(S) − 1`**; `SHORTER_LIFE_YEAR_CLOSED` informative on the years from the Stichtag (or `Y1`) through `O − 1`, never on `O` | SOY |
| **The field at the boundary and in the database (0080):** 1900–2999; `422 FIRST_OPEN_YEAR_OUT_OF_RANGE` outside the contract year … current year + 1, nothing written; a change resets the review state; `up` / `down` refused as stated; no backfill | FOY; SLE |
| **Recorded versions:** `firstOpenYear` and a late document's date in the stored inputs and the fingerprint from the first year; read back, they recompute the entries | SOY; SVR; FRZ (the pinned hashes, explicitly updated) |

## 53A1. The release confirms the three values (VC-X-111, api-design §59I Amendment)

Entscheidung des Projektinhabers, 2026-12-20 (open questions 1–6 as proposed; the code go of 2026-12-20). `RV` = `domains/depreciation/release-values.test.ts`, `RVE` = `depreciation-release-values.e2e.test.ts`, `RVS` = `infrastructure/postgres/shorter-life-released-values-schema.test.ts`; `SLE`, `SVR`, `FRZ` as in §53.

| Invariant | Tests |
|---|---|
| **The block shows what is confirmed:** each purchase component with a late entry shows `S`, `L`, `R_i` per part and the text, before and after the release; `S` unknown → `switchMonth` and `residualValues` `null`; `S > L` → no residual values; `FROM_START` → no block | RV; RVE |
| **A release confirms exactly the computed values:** `confirmedRelease` compared per part, to the cent, with `S` and `L`, in the amend's transaction; any difference `422 RELEASE_VALUES_DIFFER`, on an entry not `ADVISOR_CONFIRMED` or without a block `400 FIELD_NOT_ALLOWED`, another Realm `404` first; nothing written on a refusal | RV; RVE |
| **No value nobody confirmed:** values only from a compared release, kept only by an unchanged entry staying `ADVISOR_CONFIRMED`, dropped otherwise; no backfill; without values `CONFIRMED_VALUES` in `missing`; stored values that differ from the computed ones → `SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED` from `S`, the years before stand | RV; RVE; SLE; SVR |
| **The database (0084):** months both or neither, `YYYY-MM`, `S <= L`, only on `ADVISOR_CONFIRMED`; one row per part by the composite key with the Realm, the owner a Party of the same Realm, two decimals, `EUR`; no value without released months or on an asset not `ACTIVE`; the months fixed while values are stored; `down` refused while anything released is stored | RVS |
| **The rule pins moved explicitly:** `DE_AFA_BUILDING_LINEAR@1` and `@2` with `confirmedValues`; the hashes before VC-X-111 recomputed by the counter-check; the computation unchanged | FRZ |

## 53A2. The release also confirms the forecast for the switch year (VC-X-154, api-design §59I Amendment)

Entscheidung des Projektinhabers, 2026-12-29 (#687 questions 1–6 as proposed). `RV`, `RVE` as in 53A1; `SYF` = `infrastructure/postgres/shorter-life-switch-year-forecast-schema.test.ts`; `FRZ` = `infrastructure/hashing/frozen-rules.test.ts`.

| Invariant | Tests |
|---|---|
| **The block names the switch year:** `switchYear` = `year(S)`, `null` without `S`, shown with `S > L`; the main text carries the forecast and the closing sentence names it; the other variants unchanged byte for byte | RV; RVE |
| **The forecast is confirmed explicitly:** `confirmedRelease.switchYearForecast` required, only `true`; absent or any other value `400 VALIDATION_ERROR` naming the field, nothing written; stored with the released months | RV; RVE |
| **No statement nobody made:** a release stored without the forecast (before the amendment) reads `CONFIRMED_VALUES` and `NOT_RELEASED`, is not recorded in a version, and is kept as it is by an unchanged amend; no backfill | RV; RVE |
| **The database (0095):** `released_switch_year_forecast` `NULL` or `true`, `true` only with both released months; released months without it allowed (a release from before); `down` refused while a forecast is stored | SYF |
| **The rule pins moved explicitly:** `DE_AFA_BUILDING_LINEAR@1` and `@2` with `confirmedValues` `SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH_SWITCH_YEAR_FORECAST`; the hashes before VC-X-154 recomputed by the counter-check; the computation unchanged | FRZ |

## 53B. Two rule pins changed in place on 2026-12-18 (Fundstelle and threshold; owner-decisions §9)

Entscheidung des Projektinhabers, 2026-12-18 (`docs/development/owner-decisions.md` §9, „The open points of #524“); the tax research of 2026-12-18, S-B1c and S-B4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18 (`docs/germany/steuerrecherche-2026-12-18.md`). Both before their freeze point, so in place; no figure changes. `FRZ` = `infrastructure/hashing/frozen-rules.test.ts`, `TCR` = `api/tax-classification-reads.test.ts`, `QPU` = `query-parameters-unchanged.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| **`DE_ANSCHAFFUNGSNAHE@1` pinned at `cc6c1494…f2c2`** (geändert am 18.12.2026, Grund: Fundstelle): `performance.legalBasis` „§ 6 Abs. 1 Nr. 1a EStG (Durchführung der Maßnahme); BMF 26.01.2026, BStBl I S. 272, Rn. 54–68 (ersetzt BMF 20.10.2017)“; with the old Fundstelle the copy rebuilds to the former pin `7cbb166d…5eae`; every earlier counter-check rebuilds its pin with the old Fundstelle | FRZ "counter-checks on a copy of the check rule (2026-12-18) …" and the four earlier counter-checks of the rule |
| **`DE_LAND_BUILDING_PLAUSIBILITY@1` pinned at `eec408d2…3a2c`** (geändert am 18.12.2026, Grund: Schwelle als Prüfanlass bestätigt): `landShareDeviationVerified: true`, the threshold `0.10` and `≥` unchanged, the change note in `source`; with `false` and without the note the copy rebuilds to the former pin `7d8049fd…cef5`; `false` on a copy moves the hash. „Verified“ means confirmed as a reason to review, never a legal tolerance | FRZ "counter-checks on a copy of the plausibility rule (2026-12-18) …", "counter-checks on a copy of the plausibility rule (§58T) …"; TCR (the rules read shows `true`) |
| **The rules read answers the new content, nothing else changes:** the record of VC-X-61 differs only in `/tax-rules` by the two strings and the note (edited explicitly); every other answer byte for byte as before | QPU |

## 53C. A later addition to an Einbauküche (VC-X-101, api-design §59H)

The owner's decisions of 2026-12-15, 2026-12-18 and 2026-12-19 on §59H (Entscheidung des Projektinhabers). `SAD` = `domains/depreciation/schedule-addition.test.ts`, `AST` = `domains/depreciation/asset.test.ts`, `ROL` = `infrastructure/postgres/depreciation-asset-item-role.test.ts`, `RST` = `domains/depreciation/recording-stage.test.ts`, `DSA` = `api/depreciation-separate-asset.test.ts`, `FRZ` = `infrastructure/hashing/frozen-rules.test.ts`.

| Invariant | Tests |
|---|---|
| **From January of `Y`:** an addition in scope (`role: ADDITION`, its decisive date `performance.until`, else its date with the open `ADDITION_PERFORMANCE_DATE_MISSING`, in a later year than `acquiredOn`) counts from January of `Y` whatever its month; per owner the months from `Y` sum to `R + Z`, and the asset's last month does not move; the other items' series are unchanged | SAD (the examples, the property test) |
| **Rule 1 on every read:** a later change of `acquiredOn` or of the performance moves the item in or out of scope; it is never refused | SAD; ROL |
| **Owners:** the parts are the owners at the decisive date, not at the invoice date; an owner whose tenure begins exactly on 1 January of `Y` counts from January without a flag; an owner whose tenure begins later within `Y` before the addition has `R` 0 and `Z` from the tenure's month to the same last month, with the open `ADDITION_OWNER_START_TO_VERIFY` on that part only; the other parts are untouched | SAD; `domains/depreciation/item-shares.test.ts` |
| **Not computable:** `M ≤ 0` (exactly `M = 0` included) keeps the old series with `LATER_ITEM_TO_VERIFY` and `ADDITION_AFTER_EXHAUSTION`; an owner's `R` not computable makes that owner's years from `Y` `NOT_CALCULABLE` | SAD |
| **The link's role (0081):** `ACQUISITION_COST` or `ADDITION`; only the role of an `ACTIVE` link of an `ACTIVE` separate asset changes, and nothing else with it; the void keeps it; `down` refused while a link is an `ADDITION` | ROL |
| **The refusal:** `400 ADDITION_IN_ACQUISITION_YEAR` for a link written as `ADDITION` whose decisive date is not after `acquiredOn`'s year, on create and amend; a role change is an audited difference (`ROLE_CHANGED`, `fromRole`) and resets the review state; the create fingerprint names an `ADDITION` | AST; ROL; DSA |
| **Stage 3:** an asset with a link marked `ADDITION` raises `MOVABLE_ASSET_LATER_ADDITION` whatever the link's date | RST |
| **The rule in place:** `DE_AFA_MOVABLE_LINEAR@1` with `basis.laterItems.addition`; the pin moved explicitly, the counter-check rebuilds the old hash | FRZ |

## 53D. The documented classification of a later item (VC-X-158, api/depreciation.md §59H "Amendment of 2027-01-01")

The owner's decisions of 2026-12-28 (point 7) and 2027-01-02 (#783). `SLC` = `domains/depreciation/schedule-later-item-classification.test.ts`, `LIC` = `infrastructure/postgres/later-item-classification.test.ts`, `API` = `api/later-item-classifications.test.ts`, `RST` = `domains/depreciation/recording-stage.test.ts`, `FRZ` = `infrastructure/hashing/frozen-rules.test.ts`.

| Invariant | Tests |
|---|---|
| **No figure moves:** every amount, start and last month of a schedule is byte for byte the same with and without a record | SLC; LIC |
| **Only case (a):** a matching `ACTIVE` record swaps `LATER_ITEM_TO_VERIFY` for the informative `LATER_ITEM_CLASSIFIED` only on a later item computed from `acquiredOn`; after exhaustion and with `R` not computable the flag stays | SLC |
| **The fingerprint:** over the link with its role, the item's date, date source, performance, line amount and tax classification, and `acquiredOn`; stable over the order of keys; a change of any input makes the flag open again with `classification: 'CHANGED'` naming the newest record | SLC; LIC |
| **Which records count:** only `ACTIVE` records of this asset for this item; a withdrawn one, one of another item or one of another asset does not | SLC; LIC |
| **The record (0100):** only for an `ACTIVE` link of an `ACTIVE` separate asset in the same Realm, never an `ADDITION`, only a later item; inserted `ACTIVE` with version 1; never edited, only `ACTIVE` → `WITHDRAWN` with version + 1, never deleted; one `ACTIVE` per item and fingerprint; `down` refused while a record exists | LIC; API |
| **Lock order:** the PropertyReference row, then the asset; two records of one item give one row | LIC |
| **Stage and rule unchanged:** `MOVABLE_ASSET_LATER_ADDITION` with and without a record; `DE_AFA_MOVABLE_LINEAR@1` and its pin unchanged | RST; FRZ |

## 54. Rent reconciliation: a returned rent (VC-X-137, api/rent-reconciliation.md §37.15)

`RH` = `domains/rent-reconciliation/return-hint.test.ts`; `RHS` = `infrastructure/postgres/rent-return-hint-store.test.ts`; `RCB` = `rent-chargeback.e2e.test.ts`.

| Invariant | Tests |
|---|---|
| The hint is derived on read, never stored: same IBAN on both sides (not null), same total, the inflow at most 60 days before, the newest only; only `CONFIRMED` reconciliations carry it | RH; RHS "the return of the newest …", "no IBAN …", "the mixed inflow …", "a released match …" |
| The hint changes nothing else: status, `matchedAmount`, coverage and MRE stay | RHS "acknowledged: … the reconciliation is unchanged"; RCB "after the return, May stays MATCHED …" |
| An acknowledgement only for the hint the reconciliation carries now; one per pair, audited once; never changed or removed (database-enforced, 0089) | RHS "acknowledged …", "only the hint it carries now …", "append-only …" |
| Realm isolation: a return of another Realm gives no hint; the acknowledgement's keys carry the Realm | RHS "a return in Realm B …", "append-only: … composite keys …" |

Counter-checked (13 mutants, each red; listed in §37.15 „As implemented (VC-X-137)“ item 10).

## 55. Every column written and read (VC-X-145, pre-go-live alternative)

Anweisung des Projektinhabers, 2026-12-26, C6 zu #629: „#629 nach dem Go-live; vorher nur die Alternative: je Tabelle ein Test, der einen Datensatz mit allen Feldern schreibt und liest, niedrig.“ Per table, records are written and read back through the table's repository; `infrastructure/postgres/round-trip.test-support.ts` then checks them against the stored rows with five guards:

- every column of the table, read from `information_schema`, has a reader in the test's map or names why the domain object does not carry it (e.g. `updated_at`), so a new column without a test fails;
- every column holds a value in at least one of the records, so a column the repository does not write fails;
- every column with a reader equals what the repository read, so a column read wrongly or not at all fails;
- every `jsonb` column equals the stored value the test writes out for it (`StoredRecord.jsonb`, independent of the repository), and these expected values give every field inside the JSON a value other than `null` at least once (an expected `null` states that a row stores NULL in a nullable `jsonb` column and gives no field a value; another record must still expect a value), so a field inside the JSON that the repository drops when it writes fails (the third guard alone does not see it: missing on both sides is equal). Every later slice gives each `jsonb` column of its tables such an expected value.
- every other column equals the value the test wrote for it (`StoredRecord.expected`, taken from the test's input, independent of the repository), so a column the repository writes wrongly but reads back consistently fails (the third guard alone does not see it: a wrong value stored and read is equal on both sides). Only a column the repository or the database sets itself (an id, a timestamp of the write, a version, a transaction id, a fingerprint the repository computes, the write-back lease of the rent reconciliation) is exempt, and only with a stated reason in the test's `repositorySet`; a column a fixture inserts by SQL is exempt per row (`notWrittenHere`, with its reason). The guard itself checks that every non-`jsonb` column is either expected or exempt, so a new column without an expected value fails. A value the repository derives from the input (a cost line's classification from its printed group, an allocation's date from the Acquisition's transfer date, a share by purchase price) is expected, with the derivation in a comment.

| Slice | Tables | Test |
|---|---|---|
| 1 (master data, financing) | `party`, `party_external_reference`, `property_reference`, `rental_contract_reference`, `financial_account`, `financial_category` (read only: written by its migration), `loan`, `loan_terms`, `loan_balance_statement`, `loan_allocation_set`, `loan_allocation` | `infrastructure/postgres/round-trip-master-data.test.ts` |
| 2 (WEG, security deposit) | `weg`, `weg_membership`, `weg_economic_plan`, `weg_annual_statement`, `weg_statement_cost_line` (keyed by statement and position: the domain line carries no id), `weg_special_assessment`, `security_deposit` | `infrastructure/postgres/round-trip-weg-deposits.test.ts` |
| 3 (ownership, acquisitions, rent reconciliation) | `acquisition`, `acquisition_party` (keyed by Acquisition, Party and role), `ownership`, `acquisition_cost`, `acquisition_cost_classification`, `acquisition_cost_classification_part` (keyed by classification and position), `land_building_allocation` | `infrastructure/postgres/round-trip-acquisitions.test.ts` |
| 3 (continued) | `acquisition_payment`, `land_building_allocation_movable_part` (keyed by allocation and position), `acquisition_purchase_part_confirmation`, `rent_payment_reconciliation` (`mre_payment` with an expected stored value) | `infrastructure/postgres/round-trip-acquisition-links-rent.test.ts` |
| 4 (ledger, bank import) | `ledger_transaction` (the import identity read where a read exists: `import_batch_id` and `external_transaction_id` through the review view's conflicting Transactions; the importer's lookup columns name why they are not read), `transaction_split` (one split per link: property, Loan, security deposit, WEG statement, special assessment), `import_batch` (`rows` and `continuity` with expected stored values, `continuity` also as an expected NULL), `import_review_item` (`normalized_row` with expected stored values; an item naming a prior one) | `infrastructure/postgres/round-trip-ledger-import.test.ts` |
| 5 (tax classifications, construction-period interest) | `tax_classification` (one classification per kind of source and treatment: a split partially treated and superseded, a refund with its tax year, an annually recurring source excluded from the anschaffungsnahe check, a Loan's interest split naming a construction-period record with its interest period, a retained deposit, a reserve withdrawal under § 82b, a special assessment's use, an itemised cost line; `partial_treatment` read as whether parts exist), `tax_classification_performance_progress` (keyed by classification and position), `tax_classification_treatment_part` (keyed by classification and position), `construction_period_interest`, `construction_period_interest_property` (keyed by record and PropertyReference); `created_txid` names why it is not read | `infrastructure/postgres/round-trip-tax-classification.test.ts` |
| 6 (depreciation assets) | `depreciation_asset` (a building, a separate asset, a voided separate asset), `depreciation_asset_useful_life` (keyed by asset and Acquisition: a late entry with its Stichtag, declared AfA (`declared_afa` with an expected stored value), first open year, release note and released months), `depreciation_asset_useful_life_release_value` (keyed by asset, Acquisition and part: one owner's part and the part not owned; the release's comparison is stubbed, it has its own tests), `depreciation_asset_purchase_method` (keyed by asset and Acquisition, every fact set), `depreciation_asset_item` (keyed by asset and source: a split, a special assessment's use with its position, an `ADDITION`, a voided asset's item), `depreciation_later_item_classification` (VC-X-158, migration 0100: a withdrawn record with a reference, an `ACTIVE` one with a position) | `infrastructure/postgres/round-trip-depreciation.test.ts` |
| 7 (the statements of the tax-year view) | `tax_year_acknowledgement` (a year-shape change, `ACTIVE`; a part-shape change, withdrawn), `tax_year_acknowledgement_item` (keyed by acknowledgement and source), `tax_year_acknowledgement_part_item` (keyed by acknowledgement, source type and source: a split newly attributed, one no longer), `loan_allocation_tax_confirmation` (of a `PURCHASE_PRICE` set: one naming the advisor, withdrawn, one without); the acknowledgement's derivation is given to the repository (it has its own tests), `created_txid` names why it is not read | `infrastructure/postgres/round-trip-tax-statements.test.ts` |
| 8 (the use statements, VC-X-134) | `use_statement` (a statement with notes, voided; a second, `VALID`, without), `use_statement_period` (keyed by statement and position: own use; a reduced rent with every input and a forecast; a full rent) | `infrastructure/postgres/round-trip-use-statements.test.ts` |

With slice 7 every table of the schema was covered; slice 8 (VC-X-134, migration 0098) adds `use_statement` and `use_statement_period` (`infrastructure/postgres/round-trip-use-statements.test.ts`); slice 6 gains `depreciation_later_item_classification` (VC-X-158, migration 0100). Every table is covered, apart from these, each with its reason: `rent_return_acknowledgement` (no repository read returns the stored row: the hint reads only whether the pair is acknowledged; its own test is `rent-return-hint-store.test.ts`). Outside the scope (no domain record read back through a repository): `audit_record`, `audit_retention_hold`, `idempotency_key` (append-only or technical stores with their own tests). The pre-go-live alternative of #629 is complete; #629 itself (the columns described once per table) stays planned for after the go-live.

## Keeping this current

A new invariant gets a schema-level test when the schema can express it, a
repository or domain test otherwise, and a line here. Removing or weakening a
test listed here needs the same review as changing the invariant itself.
