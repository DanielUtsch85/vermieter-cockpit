# Taxation: classification, tax rules, the tax-year view

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§55](#55-tax-classification-api-vc-7-01-implemented-migration-0045) | Tax Classification API (VC-7-01, implemented: migration 0045) |
| [§56](#56-create-tax-classification-vc-7-01-implemented-migration-0045) | Create Tax Classification (VC-7-01, implemented: migration 0045) |
| [§57](#57-tax-confirmation-vc-7-01-implemented-migration-0045) | Tax Confirmation (VC-7-01, implemented: migration 0045) |
| [§58](#58-tax-rules-api-vc-7-01-implemented-migration-0045) | Tax Rules API (VC-7-01, implemented: migration 0045) |
| [§58A](#58a-tax-year-and-income-vc-7-02-implemented-migration-0046) | Tax Year and Income (VC-7-02, implemented: migration 0046) |
| [§58B](#58b-tax-weg-spending-erhaltungsaufwand-and--82b-vc-7-03-implemented-migration-0047) | Tax: WEG spending, Erhaltungsaufwand and § 82b (VC-7-03, implemented: migration 0047) |
| [§58C](#58c-tax-year-view-vc-7-04-implemented-migration-0048) | Tax-Year View (VC-7-04, implemented: migration 0048) |
| [§58D](#58d-loan-interest-in-the-tax-year-view-vc-x-29-implemented) | Loan Interest in the Tax-Year View (VC-X-29, implemented) |
| [§58E](#58e-acknowledgements-in-the-tax-year-view-vc-x-28-implemented-migration-0060) | Acknowledgements in the Tax-Year View (VC-X-28, implemented: migration 0060) |
| [§58F](#58f-no-10-day-shift-without-a-recorded-due-date-vc-x-39-implemented-migration-0057) | No 10-Day Shift Without a Recorded Due Date (VC-X-39, implemented: migration 0057) |
| [§58G](#58g-backdated-allocation-sets-in-the-tax-year-view-vc-x-48-spec) | Backdated Allocation Sets in the Tax-Year View (VC-X-48, spec) |
| [§58H](#58h-further-silent-inputs-of-the-tax-year-vc-x-49-spec) | Further Silent Inputs of the Tax Year (VC-X-49, spec) |
| [§58I](#58i-the-deposits-other-movers-reopen-and-new-closing-and-split-corrections-vc-x-50-spec) | The Deposit's Other Movers: Reopen and New Closing, and Split Corrections (VC-X-50, spec) |
| [§58J](#58j-an-unattributed-deposit-closed-anew-since-its-classification-vc-x-51-implemented-no-migration) | An Unattributed Deposit Closed Anew Since Its Classification (VC-X-51, implemented: no migration) |
| [§58K](#58k-the-anschaffungsnahe-check-without-economictransferdate-vc-x-34-implemented-migration-0066) | The Anschaffungsnahe Check Without `economicTransferDate` (VC-X-34, implemented: migration 0066) |
| [§58L](#58l-loan-interest-by-periods-of-use-not-by-the-booking-date-vc-x-40-implemented-migration-0069) | Loan Interest by Periods of Use, Not by the Booking Date (VC-X-40, implemented: migration 0069) |
| [§58M](#58m-maintenance-paid-from-the-hausgeld-in-the-anschaffungsnahe-check-vc-x-27-implemented-migration-0068-vc-x-56-implemented-migration-0083) | Maintenance Paid from the Hausgeld in the Anschaffungsnahe Check (VC-X-27, implemented: migration 0068; VC-X-56 implemented: migration 0083) |
| [§58Y](#58y-three-informative-hints-from-the-tax-research-of-2026-12-13-vc-x-99-p1-p4-p9-implemented-no-migration) | Three Informative Hints from the Tax Research of 2026-12-13 (VC-X-99 P1, P4, P9, implemented: no migration) |
| [§58C, amendment of 2026-12-25](#amendment-of-2026-12-25-the-cockpits-area-steuern-vc-x-131-specified-no-migration) | The cockpit's area „Steuern“ (VC-X-131, specified) |

---

# 55. Tax Classification API (VC-7-01, implemented: migration 0045)

Decisions P7-D1, P7-D2 and P7-D9 of `docs/development/phase-7-plan.md` (data-model §36–§37, ADR-006, ADR-041, `docs/germany/taxation.md` §5, §8, §9). Taxation interprets cash; it never writes it. Every split has a **tax meaning**, derived from its category by a versioned rule unless the user stored a **classification** for it. VC-7-01 classifies splits; later items add withdrawals, uses and deposit closings as sources (VC-7-02, §58A; VC-7-03, §58B) and the fields marked below.

### Routes

```text
GET  /api/v1/tax-rules                                        (VC-7-01, §58)
GET  /api/v1/tax-rules/{ruleCode}                             (VC-7-01, §58)
GET  /api/v1/transaction-splits/{splitId}/tax-meaning         (VC-7-01, §55)
GET  /api/v1/property-references/{id}/tax-meanings?year=      (VC-7-01, §55; replaces §55's former /tax-years/{year}/classifications)
POST /api/v1/tax-classifications                              (VC-7-01, §56)
GET  /api/v1/tax-classifications/{id}                         (VC-7-01, §55)
GET  /api/v1/tax-classifications?sourceType=&sourceId=        (VC-7-01, §55: the history of one source)
POST /api/v1/tax-classifications/{id}/confirm                 (VC-7-01, §57)
POST /api/v1/tax-classifications/{id}/advisor-confirm         (VC-7-01, §57)
POST /api/v1/tax-classifications/{id}/mark-needs-review       (VC-7-01, §57)
```

- **Domain owner:** Taxation. **Authorization:** the caller's Realm, as every DE route; a classification belongs to its source's Realm (composite foreign key).
- **`jurisdiction`** is `DE` everywhere and not accepted as input (no multi-country abstraction, AGENTS.md §34).

### The tax meaning of a split

A **split counts for tax** when its Transaction is current (`CONFIRMED` or `RECONCILED`, not a reversal; §35.3). An unconfirmed split has no tax meaning yet: its set can still be replaced (§33), and a confirmed one is frozen (ADR-037).

**The default** comes from the rule `DE_CATEGORY_DEFAULTS` (§58), version 1, derived on read and never stored:

| Category (`category_type`) | `taxCategory` | `treatment` | `reviewState` |
|---|---|---|---|
| `RENT_BASE` (INCOME) | `RENT` | `INCOME` | `SUGGESTED` |
| `RENT_OPERATING_COST_ADVANCE` (INCOME) | `OPERATING_COST_ADVANCES` | `INCOME` | `SUGGESTED` |
| `RENT_OPERATING_COST_SETTLEMENT` (INCOME) | `OPERATING_COST_SETTLEMENT` | `INCOME` | `SUGGESTED` |
| `OTHER_INCOME` (INCOME) | `OTHER_INCOME` | `INCOME` | `NEEDS_REVIEW` |
| `LOAN_INTEREST` (FINANCING) | `LOAN_INTEREST` | `DEDUCTIBLE` | `SUGGESTED` |
| `LOAN_PRINCIPAL` (FINANCING) | `NOT_RELEVANT` | `NOT_RELEVANT` | `SUGGESTED` |
| `WEG_RECOVERABLE`, `WEG_NON_RECOVERABLE` (OPERATING_EXPENSE) | `WEG_HAUSGELD` | `DEDUCTIBLE` | `SUGGESTED` |
| `WEG_RESERVE_CONTRIBUTION`, `WEG_SPECIAL_ASSESSMENT` (WEG_FUNDS) | `NOT_RELEVANT` | `NOT_RELEVANT` | `SUGGESTED` |
| `MAINTENANCE` (OPERATING_EXPENSE) | `MAINTENANCE` | `DEDUCTIBLE` | `SUGGESTED` |
| `ADMINISTRATION`, `INSURANCE`, `PROPERTY_TAX`, `BANK_FEES` (OPERATING_EXPENSE) | the code itself | `DEDUCTIBLE` | `SUGGESTED` |
| `OTHER_EXPENSE` (OPERATING_EXPENSE) | `UNCLASSIFIED` | — (`null`) | `NEEDS_REVIEW` |
| `SECURITY_DEPOSIT`, `SECURITY_DEPOSIT_INTEREST` (SECURITY_DEPOSIT) | `NOT_RELEVANT` | `NOT_RELEVANT` | `SUGGESTED` |
| `ACQUISITION` (CAPITAL_MOVEMENT) | `NOT_RELEVANT` | `NOT_RELEVANT` | `SUGGESTED` |
| `OWNER_CONTRIBUTION`, `OWNER_WITHDRAWAL` (CAPITAL_MOVEMENT), `TRANSFER` (TRANSFER) | `NOT_RELEVANT` | `NOT_RELEVANT` | `SUGGESTED` |
| `OTHER` (OTHER) | `UNCLASSIFIED` | — (`null`) | `NEEDS_REVIEW` |

- A category the rule does not list (a code added later) reads as `OTHER`: `UNCLASSIFIED`, `NEEDS_REVIEW`. A test checks that every seeded category is listed.
- **`OTHER_EXPENSE` and `OTHER` have no default meaning** (P7-D2): `UNCLASSIFIED` with no treatment, so the view sums them nowhere until a person classifies them (review on #157).
- **`ACQUISITION` is `NOT_RELEVANT`:** the AfA basis comes from the Acquisition aggregate (price, acquisition costs and the land/building allocation, P2-D7/D9), not from its payments. Capitalising the payment too would count the price twice in Phase 8 (review on #157).
- **`taxCategory`** is the line of the tax-year view (VC-7-04): `RENT`, `OPERATING_COST_ADVANCES`, `OPERATING_COST_SETTLEMENT`, `OTHER_INCOME`, `LOAN_INTEREST`, `FINANCING_COSTS`, `WEG_HAUSGELD`, `WEG_SPENDING` (VC-7-03, §58B: withdrawals and uses only), `MAINTENANCE`, `ADMINISTRATION`, `INSURANCE`, `PROPERTY_TAX`, `BANK_FEES`, `TAX_ADVICE`, `TRAVEL`, `OTHER_EXPENSE`, `NOT_RELEVANT`, `UNCLASSIFIED`. The list is a rule parameter, extended by a new rule version.
- **`treatment`:** `INCOME`, `DEDUCTIBLE` (when paid), `CAPITALIZED` (to the AfA basis, Phase 8), `DISTRIBUTED_82B` (VC-7-03, §58B), `NOT_RELEVANT`.
- **The direction does not change the default:** an `INFLOW` in an expense category is a refund, an `OUTFLOW` in an income category a repayment; both keep the line and are signed (P7-D4, VC-7-02).

**Response** of `GET /transaction-splits/{splitId}/tax-meaning`: `{ splitId, transactionId, bookingDate, direction, amount, financialCategoryCode, propertyReferenceId, counts, taxCategory, treatment, reviewState, origin, rule: { ruleCode, version }, classificationId, flags }`.
- `origin`: `DEFAULT` (from the rule) or `CLASSIFICATION` (the current one).
- `counts`: false for a split of a Transaction that is not current; its meaning is then shown with the flag `NOT_COUNTED`.
- `classificationId`: the current classification, else `null`.
- **Flags:** `NOT_COUNTED`; `CLASSIFICATION_ON_CORRECTED_SPLIT` (P7-D2: the split belongs to a replacement whose original had a classified split, and it has none of its own); `RULE_SUPERSEDED` (the classification names an older version of a rule than the one applicable today; informational, never changes it).
- `404` for a split of another Realm or unknown; no `ETag` (a derived read).

**`GET /property-references/{id}/tax-meanings?year=`** (the input of the view, VC-7-04): every counting split of the PropertyReference with a booking date in the calendar year (the tax year by booking date; P7-D3's 10-day rule is VC-7-02's), each with its meaning as above; paged (`pageSize` ≤ 200), by booking date, Transaction id, position; filters `reviewState`, `origin`, `taxCategory`. `year` is required (2000–2100). One `REPEATABLE READ READ ONLY` snapshot.

### The classification

- **Fields:** `classificationId`; `sourceType` (`TRANSACTION_SPLIT` in VC-7-01; `DEPOSIT_CLOSING` from VC-7-02, §58A; `WEG_RESERVE_WITHDRAWAL`, `WEG_ASSESSMENT_USE` from VC-7-03, §58B, with `sourcePosition`); `sourceId`; `taxCategory`; `treatment`; `reviewState`; `rule: { ruleCode, version }` (the rule applied when it was made: `DE_CATEGORY_DEFAULTS@1` in VC-7-01); `advisorPartyId` (a Party of Phase 2, with `ADVISOR_CONFIRMED`); `notes` (≤ 2000); `sourceReferences` (≤ 20, each 1–500); `supersedes`, `supersededBy`, `supersededAt`; `createdAt`, `createdBy`, `version`.
- **Fields for later items, `400 NOT_SUPPORTED` in VC-7-01:** `taxYear`, `refundOfYear` (VC-7-02, §58A), `netAmount`, `annuallyRecurring`, `distributionYears` (VC-7-03, §58B, with `mostlyResidentialConfirmed` and `anschaffungsnaheAcquisitionId`).
- **One current classification per source.** A change is a **new** classification that supersedes the current one in the same transaction (data-model §36: changes stay traceable). Content (category, treatment, notes) is never edited in place; only the review state moves (§57).
- **It never changes the split**, its amount, category or Transaction (ADR-006); a counter-check proves the split's row and version unchanged by every command of this section.

---

# 56. Create Tax Classification (VC-7-01, implemented: migration 0045)

`POST /api/v1/tax-classifications`, `201` with the classification and `ETag`, `Location`; `Idempotency-Key` (scope `tax-classification.create`, §15).

```json
{
  "sourceType": "TRANSACTION_SPLIT",
  "sourceId": "…",
  "taxCategory": "MAINTENANCE",
  "treatment": "DEDUCTIBLE",
  "reviewState": "USER_CONFIRMED",
  "supersedes": null,
  "notes": "Austausch Thermostatventile",
  "sourceReferences": ["Rechnung 2026-117"]
}
```

- **`reviewState`** on create: `USER_CONFIRMED` (default) or `NEEDS_REVIEW`; `ADVISOR_CONFIRMED` only through §57; `SUGGESTED` is never stored (`400`).
- **`supersedes`:** required when the source has a current classification and must name it (`409 CONFLICT`, `reason = "CLASSIFICATION_EXISTS"` with `details.currentClassificationId`, else `reason = "NOT_CURRENT_CLASSIFICATION"`). This is the create's optimistic concurrency: two users changing the same split cannot both win.
- **Order of checks:** `400` (shape, the enums, `NOT_SUPPORTED` fields) → source `404` (of the caller's Realm) → `409 CONFLICT` `reason = "SOURCE_NOT_COUNTED"` (the split's Transaction is not current; `details.transactionStatus`) → `422 TREATMENT_NOT_ALLOWED` → `supersedes` (`CLASSIFICATION_EXISTS`, `NOT_CURRENT_CLASSIFICATION`).
- **`422 TREATMENT_NOT_ALLOWED`** keeps the hard rules hard (P7-D2; `details.categoryType`, `details.allowed`): a split of category type `WEG_FUNDS`, `SECURITY_DEPOSIT` or `TRANSFER` may only be `NOT_RELEVANT` (BFH IX R 19/24; A11, E6). Their tax meaning arises elsewhere: WEG spending through withdrawals and uses (VC-7-03, §58B), a retained deposit through its closing (VC-7-02, §58A). `LOAN_PRINCIPAL` may not be `DEDUCTIBLE` (A1), and `ACQUISITION` may not be `CAPITALIZED` (its basis is the Acquisition's, review on #157). Every other category accepts every treatment of VC-7-01: the user may know better than the default, and the record says so.
- **`taxCategory` and `treatment` must fit:** an `INCOME` line (`RENT` … `OTHER_INCOME`) only with `INCOME`, `NOT_RELEVANT` and `UNCLASSIFIED` only with `NOT_RELEVANT` resp. `null`, the others not with `INCOME`; else `400` with `TAX_CATEGORY_TREATMENT_MISMATCH` at `treatment`.
- **AuditRecords:** `TAX_CLASSIFIED` on the new classification (with `sourceType`, `sourceId`, `taxCategory`, `treatment`, `reviewState`, `rule`), `TAX_CLASSIFICATION_SUPERSEDED` on the old one.
- **Replay** of the same key with the same body returns the stored `201`; another body `409 IDEMPOTENCY_CONFLICT` (§15).

---

# 57. Tax Confirmation (VC-7-01, implemented: migration 0045)

Review states (domain-model §45): stored `USER_CONFIRMED`, `ADVISOR_CONFIRMED`, `NEEDS_REVIEW`; `SUGGESTED` only derived. A complex position is never shown with false certainty, so the view (VC-7-04) flags every `NEEDS_REVIEW`.

- `POST …/{id}/confirm` (`If-Match`): `NEEDS_REVIEW` → `USER_CONFIRMED`; `USER_CONFIRMED` again → `200` no-op; from `ADVISOR_CONFIRMED` → `409 CONFLICT` `reason = "ADVISOR_CONFIRMED"` (a user cannot lower an advisor's confirmation; supersede it instead).
- `POST …/{id}/advisor-confirm` (`If-Match`, `{ advisorPartyId?, note? }`): any stored state → `ADVISOR_CONFIRMED`; the Party of the Realm, else `404`. Who may do this is not restricted beyond the Realm in the MVP: there is no advisor role yet, and deciding one is outside VC-7-01. The actor is recorded.
- `POST …/{id}/mark-needs-review` (`If-Match`, `{ reason }`, 1–500): any stored state → `NEEDS_REVIEW`.
- **Only the current classification moves:** a superseded one → `409 CONFLICT` `reason = "CLASSIFICATION_SUPERSEDED"` with `details.supersededBy`.
- **Confirmation validates** (as this section always asked): the source still counts (`SOURCE_NOT_COUNTED` otherwise) and the rule version still resolves (§58).
- `version` + 1 per step; AuditRecords `TAX_CLASSIFICATION_CONFIRMED`, `TAX_CLASSIFICATION_ADVISOR_CONFIRMED`, `TAX_CLASSIFICATION_MARKED_NEEDS_REVIEW` with the actor.

### Concurrency and locks (P7-D9)

- **Lock order Transaction → classification:** a create writes the split's Transaction row (no-op, `UPDATE ledger_transaction SET version = version … RETURNING status`), then reads the current classification `FOR UPDATE`. A correction or reversal of the Transaction (§35) serialises with it: under RC the later one sees the other (`SOURCE_NOT_COUNTED`, or the correction proceeds and the classification is on a `CORRECTED` Transaction's split, flagged on read); under RR it fails to serialise. Counter-check: the trigger reading the Transaction instead of writing it.
- **Two creates for one split:** the partial unique index on the current classification and the `supersedes` check; under RC the second sees `CLASSIFICATION_EXISTS`, never two current ones.
- §57's steps lock the classification row only.

### In the database (migration 0045)

- **`tax_classification`:** the fields above; `source_type` with a CHECK; `transaction_split_id` (composite foreign key with the Realm; the column for VC-7-01's source, further source columns added by later items, exactly one set by CHECK); `rule_code`, `rule_version` (text, integer); `superseded_by` (self reference); `version`.
- **Indexes:** `UNIQUE (transaction_split_id) WHERE superseded_at IS NULL` (one current per split); by Realm and creation.
- **Guards:**
  - `tax_classification_source_counts` (before insert): writes the split's Transaction (no-op), then requires it current (`SOURCE_NOT_COUNTED`);
  - `tax_classification_treatment` (before insert): the `TREATMENT_NOT_ALLOWED` rules by the split's category type and code;
  - `tax_classification_frozen` (before update): content, source, rule and creation never change; `superseded_*` set once; `review_state` only to the allowed targets; `version` + 1; no delete.
- **Nothing on `transaction_split` or `ledger_transaction` changes:** no column, no trigger. The one addition is the key `transaction_split_realm_key` (`UNIQUE (id, mre_realm_id)`), which the composite foreign key needs. `down` drops the table and the key.

### As implemented (VC-7-01)

Details the contract above left open, now binding:
- **More guards:**
  - `tax_classification_initial`: an insert is current, version 1, `USER_CONFIRMED` or `NEEDS_REVIEW`;
  - a deferred `tax_classification_chain`: `supersedes` and `supersededBy` agree in both directions;
  - CHECKs: the `taxCategory`/`treatment` fit, `advisorPartyId` only with `ADVISOR_CONFIRMED`, `superseded_at` and `superseded_by` set together;
  - the self references are `(id, transaction_split_id)` keys, so a chain never leaves its split; a supersede raises the old row's `version` by 1.
  
  0045 carries its own text check (`tax_classification_texts_valid()`).
- **The fit rule:** `null` treatment only with `UNCLASSIFIED`. `NOT_RELEVANT` is allowed on every non-income line.
- **Values of later items** answer `400 NOT_SUPPORTED`, on create and on the history query: `WEG_SPENDING`, `DISTRIBUTED_82B`, and every `sourceType` but `TRANSACTION_SPLIT`. `jurisdiction` in a body is `400 INVALID_FORMAT` (the body is strict).
- **`details.allowed`** of `TREATMENT_NOT_ALLOWED` lists the rule's treatments minus the forbidden ones.
- **A split before 2000-01-01** has no applicable rule version:
  - its meaning reads `UNCLASSIFIED`, `null`, `NEEDS_REVIEW`, with `rule: null`;
  - a create on it is `409 CONFLICT` with `reason = "NO_APPLICABLE_RULE"`, after `SOURCE_NOT_COUNTED` and before `TREATMENT_NOT_ALLOWED`.
- **§57's steps:**
  - **Order:** `404` → `CLASSIFICATION_SUPERSEDED` → `ADVISOR_CONFIRMED` (confirm only) → `SOURCE_NOT_COUNTED` → `409 RULE_NOT_REGISTERED` (with `ruleCode`, `version`) → advisor Party `404` → no-op `200` → `412` (If-Match) → write.
  - **`mark-needs-review` skips `SOURCE_NOT_COUNTED` and `RULE_NOT_REGISTERED`:** only a confirmation validates (as §57 says). A classification whose Transaction was later corrected or reversed is exactly what needs review (review on #158). The source is read without a lock: the steps lock the classification row only.
  - **No-ops:** advisor-confirm with the same Party, and mark-needs-review on `NEEDS_REVIEW`. An omitted `advisorPartyId` is `null`, and mark-needs-review clears the advisor.
  - **What is recorded:** the advisor's `note` and the `reason` go into the AuditRecord (with from and to), not into a column.
- **Rule `status`** also has `PENDING`, for a version whose `effectiveFrom` is still ahead (none today).
- **Flags** are `{ code, details }`:
  - `NOT_COUNTED` carries `transactionStatus`, `correctionRole`;
  - `CLASSIFICATION_ON_CORRECTED_SPLIT` carries `originalTransactionId`, `classificationIds`. It looks at the direct original only and holds for every unclassified split of a replacement whose original had a current classification;
  - `RULE_SUPERSEDED` carries `ruleCode`, `version`, `applicableVersion`.
- **The per-year list** filters on the split's own `propertyReferenceId`. The derived filters apply before paging; the response is `{ items, page, pageSize, total }`, with `pageSize` 50 by default.
- **The history** is `404` for an unknown or foreign split, not paged, oldest first, `{ items }`.
- **Responses:** derived reads carry no version `ETag`; Express's own weak `ETag` remains. AuditRecords use the entity type `TaxClassification`, and `TAX_CLASSIFIED` names `supersedes` too. `Location` is `/api/v1/tax-classifications/{id}`.
- **The start check** runs after the migrations in `main.ts`. A missing reference is logged and ends the process with exit code 1.

---

# 58. Tax Rules API (VC-7-01, implemented: migration 0045)

Decision P7-D1 (ADR-041, taxation.md §9). Rules are versioned TypeScript modules in `domains/taxation/rules/`; the database stores only `ruleCode@version`. There is no rule administration through the API: a rule changes by a code change, reviewed like any other.

```text
GET /api/v1/tax-rules
GET /api/v1/tax-rules/{ruleCode}
```

- **A rule version:** `{ ruleCode, version, title, legalBasis, effectiveFrom, effectiveTo, parameters, source, status }`, with `status` `ACTIVE` (applicable today), `SUPERSEDED` (a later version applies) or `RETIRED` (`effectiveTo` passed without a successor). `parameters` is the rule's own data (the default table above for `DE_CATEGORY_DEFAULTS`).
- `GET /tax-rules`: every rule with its versions, by `ruleCode`, versions ascending; `GET /tax-rules/{ruleCode}`: one rule, `404` if unknown. The former `…/versions` route is folded into these (each rule lists its versions). No Realm: the registry is the same for everyone; authentication as every route.
- **Selection:** the version whose `effectiveFrom` ≤ the date < `effectiveTo` (or open); for VC-7-01 the date is the split's booking date. Two versions of one rule never overlap (a registry test).
- **VC-7-01's rule:** `DE_CATEGORY_DEFAULTS` version 1, `effectiveFrom` 2000-01-01, legal basis § 8, § 9, § 11, § 21 EStG with taxation.md §4–§5 v0.2 and BFH IX R 19/24 for the `WEG_FUNDS`. The rules of VC-7-02 and VC-7-03 (P7-D1) join the registry with those items; VC-7-02 added `DE_CASH_TIMING@1` (§58A); VC-7-03 adds `DE_WEG_SPENDING@1`, `DE_82B_DISTRIBUTION@1` and `DE_ANSCHAFFUNGSNAHE@1` as separate rules, leaving `DE_CATEGORY_DEFAULTS@1` unchanged (§58B). VC-8-01 adds `DE_AFA_BUILDING_LINEAR@1` (§59), a module of the Depreciation domain (`domains/depreciation/rules/`) registered in this same registry, selected by the tax year computed (from 2023-01-01), and covered by the start check through a second source of stored references (P8-D11). **Freeze point:** `DE_CATEGORY_DEFAULTS@1` took VC-7-02's additive lines and its `DEPOSIT_CLOSING` default (§58A), and is frozen with VC-7-02's implementation. From then on every change, an additive one too, is a new version (review on #159). VC-8-04 freezes `DE_AFA_BUILDING_LINEAR@1` and `DE_AFA_MOVABLE_LINEAR@1` with its implementation (§60), and `infrastructure/hashing/frozen-rules.test.ts` pins the rule-version hash (every field but `effectiveTo` and `status`) of every frozen version, `DE_CATEGORY_DEFAULTS@1` included.
- **Every stored reference resolves** (review on #156):
  - **on write:** a classification may only name a registered `ruleCode@version`;
  - **on start:** the backend reads every distinct `rule_code`, `rule_version` of `tax_classification` and refuses to start if one is not registered, as the migration check does (logged with the missing references); from VC-8-04 also those of the recorded depreciation schedule versions, whose stored rule-version hash must equal the registry's (§60);
  - a test covers the mechanism with a stored reference to an unknown version.
- **The database guards encode version 1:** `tax_classification_treatment` repeats the hard rules of `DE_CATEGORY_DEFAULTS@1` literally, whatever `rule_version` a row names. A later version with other prohibitions therefore needs a migration that changes the guard too (review on #158).

### Tests (VC-7-01)

- **Domain:** the default table for every seeded category; an unknown code as `OTHER`; selection by date and non-overlap; the fit of `taxCategory` and `treatment`; `TREATMENT_NOT_ALLOWED`.
- **Repository and schema:** create with its order of checks, supersede, replay; the history; the review steps with their AuditRecords and no-ops; `CLASSIFICATION_SUPERSEDED`; every guard past the repository (raw SQL); the split and its Transaction unchanged by every command; `down` (under `MIGRATION_ADVISORY_LOCK`, `{ timeout: 30_000 }`).
- **Concurrency**, RC and RR, each with a counter-check: a create against a correction of the Transaction, both orders; two creates for one split.
- **Start check:** a stored unknown version stops the start.
- **API:** every `400`, the error mapping, the DTOs; `tax-meaning` with `DEFAULT`, `CLASSIFICATION`, `NOT_COUNTED`, `CLASSIFICATION_ON_CORRECTED_SPLIT`; the list per property and year with its filters.
- **End to end:** a year of imported and split cash; the defaults read; a `MAINTENANCE` split reclassified as `CAPITALIZED`, then advisor-confirmed; a `WEG_RESERVE_CONTRIBUTION` split refused as `DEDUCTIBLE`, an `ACQUISITION` split refused as `CAPITALIZED`; Realm isolation on every route of §55–§58.

---

# 58A. Tax Year and Income (VC-7-02, implemented: migration 0046)

Decisions P7-D3 and P7-D4 of `docs/development/phase-7-plan.md` (as revised in the review on #156; `docs/germany/taxation.md` §3–§4, checklist A4, A10, A11, E6). VC-7-01 counted a split in the calendar year of its booking date. VC-7-02 adds the exception of § 11 Abs. 1 S. 2, Abs. 2 S. 2 EStG, refunds, and the retained deposit as a second source of classification.

### Routes

```text
GET  /api/v1/property-references/{id}/tax-meanings?year=      (VC-7-02: by tax year, §58A; was by booking year)
GET  /api/v1/transaction-splits/{splitId}/tax-meaning         (VC-7-02: + taxYear, attribution, refund)
GET  /api/v1/security-deposits/{depositId}/tax-meaning        (VC-7-02, §58A: the retained amount at closing)
POST /api/v1/tax-classifications                              (VC-7-02: taxYear, refundOfYear; sourceType DEPOSIT_CLOSING)
POST /api/v1/weg-memberships/{id}/economic-plans              (VC-7-02: + advanceDueDay, §49.5)
POST /api/v1/rental-contract-references                       (VC-7-02, §58A: a minimal RentalContractReference)
GET  /api/v1/rental-contract-references/{id}                  (VC-7-02, §58A)
GET  /api/v1/rental-contract-references?mreTenantId=          (VC-7-02, §58A)
POST /api/v1/rental-contract-references/{id}/amend            (VC-7-02, §58A)
```

### The tax year of a split (P7-D3)

- **The rule** `DE_CASH_TIMING` version 1 (§58): legal basis § 11 Abs. 1 S. 2 and Abs. 2 S. 2 EStG; parameters `windowDays = 10` and the **regularly recurring categories**: `RENT_BASE`, `RENT_OPERATING_COST_ADVANCE`, `WEG_RECOVERABLE`, `WEG_NON_RECOVERABLE`, `LOAN_INTEREST`. Other categories always take the booking year.
- **The window** around the year-end Y/Y+1 is 22 December of Y to 10 January of Y+1, both inclusive (10 days on either side; A4).
- **The exception applies** when all three hold:
  1. the booking date is in the window;
  2. the **due date** is in the window too;
  3. the **economic year** (the year of the period the amount pays for) differs from the booking year.
  
  The split then counts in its economic year, with the flag `ATTRIBUTED_BY_10_DAY_RULE` (details: `bookingDate`, `dueDate`, `economicPeriod`, `dueDateSource`). Otherwise it counts in its booking year.
- **The economic period and the due date, per source** (a period is not a due date; review on #156):

| Category | Economic period | Due date | When it is assumed |
|---|---|---|---|
| `RENT_BASE`, `RENT_OPERATING_COST_ADVANCE` | the month of the MRE term of the Transaction's `CONFIRMED` `RentPaymentReconciliation` (§37.1, `mreRentTerm`) | the day of `rentDueDays` that applies to the term, from the `RentalContractReference` of the reconciliation's `mreTenantId` (below) | no reference, or no entry for the term: the term's first day, flagged `DUE_DATE_ASSUMED` |
| `WEG_RECOVERABLE`, `WEG_NON_RECOVERABLE` | **not known:** a debit names no month. The month whose due date is nearest to the booking date is only a guess (below) | day `advanceDueDay` of that month, by the plan used (P6-D4, §49.6) | the plan has no `advanceDueDay`: day 1, flagged `DUE_DATE_ASSUMED` |
| `LOAN_INTEREST` | the interest period of the schedule entry (§41.4) whose due date is nearest to the booking date, of the split's `loanId` | that entry's due date | never; without a `loanId` or a schedule the booking year applies |

  - A rent split of a Transaction without a `CONFIRMED` reconciliation, or with reconciliations of more than one term, has no economic period. It takes the booking year, flagged `NO_ECONOMIC_PERIOD`.
  - "Nearest" breaks ties towards the later month.
  - **Hausgeld is never moved on a guess** (review on #159). Its economic month is not known: a debit on 30 December with `advanceDueDay` 1 may be January's advance paid early, or December's paid late.
    - When the guessed month would move a Hausgeld split to another year, the split **keeps its booking year**. It is flagged `ECONOMIC_PERIOD_ASSUMED`, with `attribution.proposedYear` set to the year the guess points to.
    - The user decides with the classification's `taxYear`.
    - Interest is moved on the nearest entry: the schedule fixes its due date, and the bank debits on that day.
- **Override:** a classification may set `taxYear` (2000–2100). It wins over the rule, and the meaning keeps the rule's proposal visible: `attribution: { rule, proposedYear, overridden: true }`. `taxYear` must be the booking year or a neighbouring year (±1), else `422 TAX_YEAR_OUT_OF_RANGE`: § 11 never moves cash further.
- **The per-property list** `?year=Y` now holds the splits whose **tax year** is Y. That includes splits booked in late December of Y−1 or early January of Y+1 that are attributed to Y, and it excludes those of Y attributed elsewhere. The page item gains `taxYear` and `attribution`.

### Refunds and repayments (P7-D4, A10)

- **Two directions, two rules** (review on #159):
  - an `INFLOW` in an expense category is a **refund** of that line (P7-D4), as below;
  - an `OUTFLOW` in an income category, for example an operating-cost credit paid back to the tenant in the following year (`RENT_OPERATING_COST_SETTLEMENT`), is a **repayment**. Whatever year it relates to, it reduces that income line in the year it is paid (§ 11 Abs. 2 EStG): `presentation` is always `REDUCES_LINE`, never `REFUNDS_OF_EARLIER_YEARS`. `refundOfYear` may still record the year, for information.
- **The year a refund refunds** (`refund.ofYear`) is taken from, in this order:
  - the WEG statement the split names (`wegAnnualStatementId`, its `financialYear`);
  - the classification's `refundOfYear` (2000–2100, ≤ the tax year, else `422 REFUND_YEAR_OUT_OF_RANGE`);
  - else unknown, flagged `REFUND_YEAR_UNKNOWN`.
- **How it is shown** (`refund.presentation`):
  - `REDUCES_LINE` when `ofYear` equals the tax year, or is unknown;
  - `INCOME` when `ofYear` is earlier, on the line `REFUNDS_OF_EARLIER_YEARS` (a new `taxCategory`, see the next bullet).
  - The total is the same either way; only the line differs (P7-D4).
- **The new lines** `REFUNDS_OF_EARLIER_YEARS`, `RETAINED_DEPOSIT_RENT` and `RETAINED_DEPOSIT_DAMAGES`, and the default for the new source `DEPOSIT_CLOSING` (below), join `DE_CATEGORY_DEFAULTS@1`. Both changes are additive: no existing default changes.
- **v1 is frozen** with VC-7-02's implementation (§58). From then on, every change is a new version, an additive one too (review on #159).

### The retained deposit (P7-D4, A11)

- **The source:** a `CLOSED` security deposit whose `closing.retainedAmount` is > 0 (§47.4). Its tax year is the year of `closing.closingDate`. No cash moves: the deposit's cash was received earlier and stays as it is.
- **The default:** `taxCategory` `UNCLASSIFIED`, no treatment, `NEEDS_REVIEW`, rule `DE_CATEGORY_DEFAULTS@1`. A deposit is never income by default (A11).
- **The classification:** `sourceType` `DEPOSIT_CLOSING`, `sourceId` the deposit. The allowed `taxCategory` values are `RETAINED_DEPOSIT_RENT` (compensation for unpaid rent), `RETAINED_DEPOSIT_DAMAGES` (compensation for damage) or `NOT_RELEVANT`, both new lines (see the refunds above). The treatment is `INCOME` or `NOT_RELEVANT`; anything else is `422 TREATMENT_NOT_ALLOWED`.
- **When it stops counting:**
  - a deposit that is not `CLOSED`, or has `retainedAmount` = 0, answers `409 SOURCE_NOT_COUNTED`;
  - a `reopen` (§47.4) makes the classification stop counting (`NOT_COUNTED`). A new closing needs a new classification, which supersedes the old one.
- **Locks:** Deposit row (no-op write), then the current classification of the source.
- `GET /security-deposits/{id}/tax-meaning` mirrors the split's read (`counts`, `taxYear`, `amount` = `retainedAmount`, `origin`, flags). The per-property list includes it as an item with `sourceType: "DEPOSIT_CLOSING"`, for the deposit's PropertyReference.

### `advanceDueDay` on the Wirtschaftsplan (§49.5)

- **The field:** an optional integer 1–31 (`400 OUT_OF_RANGE`), the day of the month the advances fall due by the Vorschussbeschluss. In a shorter month it means the month's last day.
- **When it is set:** on create only, since a plan is never amended (§49.5). Existing plans read it as `null`.
- **What it is not:** it is not used by the Hausgeld proposal (§49.6), only by the tax year above.

### In the database (migration 0046)

- **`tax_classification`:**
  - new columns `tax_year`, `refund_of_year` (smallint, CHECKs as above) and `security_deposit_id`, the second source column (composite foreign key; exactly one source column set, by CHECK);
  - `source_type` gains `DEPOSIT_CLOSING`;
  - the `tax_category` CHECK gains the three new lines;
  - `tax_classification_source_counts` covers the deposit (closed and retained > 0, after its no-op write);
  - `tax_classification_treatment` covers the deposit's lines;
  - one current classification per deposit (partial unique index).
- **`rental_contract_reference`:** the fields above, `UNIQUE (mre_realm_id, mre_tenant_id)`, `rent_due_days` as `jsonb` (shape checked by the API, length by CHECK), and a frozen guard (Realm, Tenant and creation never change; `version` + 1; no delete).
- **`weg_economic_plan.advance_due_day`:** smallint, `CHECK (advance_due_day BETWEEN 1 AND 31)`, nullable. The plan's frozen guard keeps it fixed.
- `down` restores 0045, drops the column and the table.

### Tests (VC-7-02)

- **Domain:**
  - the window's edges (22.12., 10.01.; 21.12. and 11.01. outside);
  - each source's economic period and due date, including "nearest" and its tie;
  - the assumed due date;
  - the reviewer's example of #156: rent due on 15 January (`rentDueDays` with day 15), paid on 28 December → the due date is outside the window, so the year of payment;
  - `rentDueDays` over time: day 3 from 2025, day 15 from 2028; a January 2027 term takes 3, a January 2029 term takes 15;
  - a late December Hausgeld debit (30 December, `advanceDueDay` 1): it keeps its booking year, flagged `ECONOMIC_PERIOD_ASSUMED` with `proposedYear` Y+1;
  - an operating-cost credit paid back in Y+1 for Y (`RENT_OPERATING_COST_SETTLEMENT`, `OUTFLOW`, `refundOfYear` Y): it reduces Y+1's line, never `REFUNDS_OF_EARLIER_YEARS`;
  - refunds of the same, an earlier and an unknown year;
  - the retained deposit's lines and treatments.
- **Repository:**
  - the per-year list across the year-end in both directions;
  - an override, and `TAX_YEAR_OUT_OF_RANGE`;
  - deposit classifications, with `reopen` stopping them;
  - the `RentalContractReference`: create with its order of checks (MRE Tenant unknown, `RENTAL_CONTRACT_REFERENCE_EXISTS`), replay, amend with its no-op and `If-Match`, the reads;
  - every new guard past the repository;
  - `down`.
- **Concurrency:** a deposit classification against a `reopen`, RC and RR, both orders, with a counter-check.
- **End to end:**
  - a January rent paid on 29 December and matched to its January term: without a reference counted in January's year with `DUE_DATE_ASSUMED`; with `rentDueDays` day 3 the same, without the flag; with day 15 in December's year;
  - a Hausgeld debit on 30 December, from a plan with `advanceDueDay` 1: booking year, `ECONOMIC_PERIOD_ASSUMED`; then classified with `taxYear` Y+1;
  - interest due on 2 January and debited on 30 December;
  - a refund of an earlier year;
  - a retained deposit classified as rent compensation;
  - Realm isolation on the new routes, the four of `RentalContractReference` included.

### The minimal `RentalContractReference` (data-model §11; decided in the review on #159)

MRE's lease carries no due day (its `Lease` has `numberOfTerms` and `timeRange` only), so DE records the one fact it needs on the DE-side reference to the concrete rental relationship. VC-7-02 builds only what the due day needs; the other fields of data-model §11 follow when a need appears.

- **Fields:**
  - `rentalContractReferenceId`, `mreRealmId`, `mreTenantId` (24 hex characters, as §47.1);
  - `rentDueDays`: the day of the month the rent falls due under the lease, **over time** (review on #159). A list of `{ validFrom, day }`:
    - `day` is 1–31; in a shorter month it means the month's last day;
    - `validFrom` dates are unique and ascending, at most 20 entries;
    - a term takes the entry with the latest `validFrom` on or before the term's first day;
    - a term before the first entry, or an empty list, has no due day, so `DUE_DATE_ASSUMED` applies;
    - a supplement to the lease that moves the day is a new entry, so earlier years keep their attribution;
  - `notes` (≤ 2000), `sourceReferences` (≤ 10, each 1–500), `createdAt`, `version`.
- **One reference per MRE Tenant and Realm** (unique index). A second create for the same Tenant → `409 CONFLICT` with `reason = "RENTAL_CONTRACT_REFERENCE_EXISTS"` and `details.rentalContractReferenceId`.
- **Create** (`POST /rental-contract-references`, `201`, `Idempotency-Key` scope `rental-contract-reference.create`).
  - **Order of checks:** `400` → the MRE Tenant read live with the caller's token, as §47.1 does (unknown in the Realm → `422 MRE_TENANT_NOT_FOUND` with `details.mreTenantId`; MRE unavailable → `503`) → `RENTAL_CONTRACT_REFERENCE_EXISTS`.
  - The MRE call happens before the transaction, as §47.1's.
- **Amend** (`POST …/{id}/amend`, `If-Match`): `rentDueDays` (the whole list), `notes`, `sourceReferences`; the same values → `200` no-op. `mreTenantId` never changes.
  - **Changing or removing an existing entry** is a correction of the past. Nothing is stored per split: it moves the tax year of the rent it covers, derived on read.
  - So the AuditRecord `AMENDED` lists the entries changed (`details.changedEntries`), and the tax-year view of VC-7-04 flags each year whose attribution such a correction touched, `ATTRIBUTION_INPUT_CHANGED`. Adding an entry with a later `validFrom` changes no earlier term.
- **Reads:**
  - `GET /rental-contract-references/{id}` with `ETag`;
  - `GET /rental-contract-references?mreTenantId=`: the reference of one Tenant, or an empty list;
  - unknown or foreign ids → `404`.
- **AuditRecords:** `CREATED`, `AMENDED` (the changed fields).
- **No void, no MRE write, no Party link** in VC-7-02. A wrong `mreTenantId` cannot be corrected; the reference stays, and its `rentDueDays` can be emptied.
- **Elsewhere, `rentalContractReferenceId` stays `400 NOT_SUPPORTED`** (§30.2, §33.2). Lifting it on Transactions and splits is a later item.

### As implemented (VC-7-02)

Details the contract above left open, now binding:
- **The rules:** `DE_CASH_TIMING@1` joins the registry (`GET /tax-rules` lists it before `DE_CATEGORY_DEFAULTS`). **Both version 1s are frozen with this item:** `DE_CATEGORY_DEFAULTS@1` carries the three new lines and the `DEPOSIT_CLOSING` default (`depositClosing` in its parameters: the default, the lines `RETAINED_DEPOSIT_RENT`, `RETAINED_DEPOSIT_DAMAGES`, `NOT_RELEVANT` and the treatments `INCOME`, `NOT_RELEVANT`), and every later change of either rule, an additive one too, is a new version.
- **The 10-day rule:**
  - The due date must lie in the **same** window as the booking date, and the economic year must be one of that window's two years.
  - `DUE_DATE_ASSUMED`, `NO_ECONOMIC_PERIOD` and `ECONOMIC_PERIOD_ASSUMED` are raised only for a recurring category booked inside a window, where the rule could apply. A source is read only then. A rent in mid-year carries no flag.
  - **`details`:** `DUE_DATE_ASSUMED` `{ dueDate, economicPeriod }`; `NO_ECONOMIC_PERIOD` `{ reason }` with `NO_RECONCILIATION`, `SEVERAL_TERMS` (more than one Tenant and term pair among the `CONFIRMED` reconciliations), `NO_ECONOMIC_PLAN`, `NO_LOAN` (interest on a PropertyReference names no Loan, since a split with `loanId` has none) or `NO_SCHEDULE`. `dueDateSource` is `RENTAL_CONTRACT_REFERENCE`, `ECONOMIC_PLAN`, `LOAN_SCHEDULE` or `PERIOD_START` (the assumption).
  - **Why the period start is a fair assumption for rent** (§ 556b Abs. 1 BGB): rent is due in advance, at the latest by the 3rd working day of the period. For a January term that is at the latest 5 or 6 January, inside the window, as the 1st is. For a December term both lie before 22 December. The flag stays, since a lease may agree another day.
  - **The plan used for Hausgeld** is the `ACTIVE` plan with the latest `effectiveFrom` on or before the booking date, of the unit's `ACTIVE` membership on that date (§49.6's choice). The candidates for "nearest" are the booking month and its neighbours.
  - **The interest period of a schedule entry** runs from the day after the previous payment date (for the first entry, one month back) to its payment date, in arrears as §41.4 computes the interest. Its economic year is the year that holds most of its days, ties towards the later year. So interest due on 2 January and debited on 30 December is December's and stays in the booking year. Interest due on 30 December and debited on 4 January moves back to December's year.
  - **`attribution`** is `{ rule, bookingYear, proposedYear, overridden }`. `rule` is `null` before 2000. For Hausgeld `proposedYear` is the guessed year while `taxYear` stays the booking year.
- **The per-year list** reads every split booked from 22 December of Y−1 to 10 January of Y+1 (the widest window of any registered version), and those whose current classification sets `taxYear` = Y, and keeps the ones whose tax year is Y. Each item now carries `sourceType` and `sourceId`.
- **Refunds:**
  - "Expense" and "income" are judged on the meaning's `taxCategory` (the classification's, else the default's). An expense line is one that is neither income, nor `NOT_RELEVANT`, nor `UNCLASSIFIED`.
  - `refund` is `{ kind: REFUND | REPAYMENT, ofYear, ofYearSource: WEG_ANNUAL_STATEMENT | CLASSIFICATION | null, presentation, line }`, or `null`. It is derived only for a split that counts: a reversal's mirrored direction is not a refund.
  - `refundOfYear` may be given on any split; it only shows on a refund or a repayment.
- **The create's years:**
  - `taxYear` and `refundOfYear` are integers; outside 2000–2100 they are `400 OUT_OF_RANGE`. With `sourceType` `DEPOSIT_CLOSING` they are `400 NOT_SUPPORTED`: a deposit's tax year is its closing date's.
  - **Order of checks:** after `TREATMENT_NOT_ALLOWED` come `422 TAX_YEAR_OUT_OF_RANGE` (`details.taxYear`, `details.bookingYear`) and `422 REFUND_YEAR_OUT_OF_RANGE` (`details.refundOfYear`, `details.taxYear`), then the `supersedes` checks. Without `taxYear`, `refundOfYear` is checked against the rule's year.
  - Both appear in the classification's DTO and in `TAX_CLASSIFIED`'s metadata. VC-7-01's idempotency fingerprint is unchanged for a body without them.
- **The retained deposit:**
  - **The classification stores the closing it classified** (`depositClosing: { closingDate, retainedAmount }`; columns `deposit_closing_date`, `deposit_retained_amount`; an addition to the list in "In the database"). This is how "a new closing needs a new classification" is known: after a reopen and another closing with another date or amount, the old classification does not count, `reason` `CLOSING_CHANGED`. A closing with the same date and amount is the same closing.
  - **`409 SOURCE_NOT_COUNTED`** for a deposit carries `depositStatus`, `retainedAmount` and `notCountedReason` (`NOT_CLOSED`, `NOTHING_RETAINED`, `CLOSING_CHANGED`). The `NOT_COUNTED` flag of its meaning carries the same.
  - **`422 TREATMENT_NOT_ALLOWED`** for a deposit carries `sourceType: "DEPOSIT_CLOSING"`, `allowed` and `allowedTaxCategories` (no `categoryType`).
  - **§57's steps** work on deposit classifications as on splits: a confirmation validates that the deposit still counts.
  - **The deposit's PropertyReference.** A deposit has none of its own (§47.1). It is taken as the one PropertyReference on which the rent splits of its Tenant's `CONFIRMED` reconciliations are booked. With none, or with several, it is `null` and the deposit appears in no per-property list. It never disappears silently (review on #166): `GET /security-deposits/{id}/tax-meaning` flags it `NO_PROPERTY_REFERENCE`, with `details.reason`:
    - `NO_RECONCILED_RENT`: no confirmed rent of its Tenant is booked on a PropertyReference;
    - `SEVERAL_PROPERTY_REFERENCES`: it is booked on more than one, listed ascending in `details.candidates`.
    
    The tax-year view (VC-7-04) lists such a deposit as not attributed ("nicht zugeordnet"). A `propertyReferenceId` on the classification is a later option, not in VC-7-02.
  - **In the list:** only a deposit that counts by its closing (`CLOSED`, retained > 0, closed in Y). Items are ordered by date (booking date, closing date), splits first on a date. The history query takes `sourceType=DEPOSIT_CLOSING`.
- **RentalContractReference:**
  - **Create** takes `{ mreTenantId, rentDueDays?, notes?, sourceReferences? }`. MRE is asked before the key is claimed, so a replay asks again.
  - **Amend** takes any of the three fields; an omitted one keeps its value. `mreTenantId` is `400 NOT_AMENDABLE`.
  - **`400`s of `rentDueDays`:** a day outside 1–31 is `OUT_OF_RANGE` at its entry; an order that is not strictly ascending is `NOT_ASCENDING` at `rentDueDays.{i}.validFrom`; more than 20 entries is `OUT_OF_RANGE`.
  - **AuditRecords** (entity type `RentalContractReference`): `CREATED` carries `{ mreTenantId, rentDueDays }`. `AMENDED` carries `{ changedFields, changedEntries }`, where `changedEntries` lists each entry added, changed or removed as `{ validFrom, from, to }`.
  - **The DTO:** `rentalContractReferenceId`, `mreRealmId`, `mreTenantId`, `rentDueDays`, `notes`, `sourceReferences`, `createdAt`, `createdBy`, `version`.
- **In the database (0046):**
  - **Guards beside 0045's**, without replacing its functions:
    - `tax_classification_tax_year` keeps `tax_year` within the booking year ± 1, and `refund_of_year` at most `tax_year`, else the booking year + 1 (the rule's year is not known in the database);
    - `tax_classification_deposit_counts` writes the deposit row of the classification's Realm and requires it `CLOSED`, with the classified closing;
    - `tax_classification_deposit_treatment` keeps the deposit to its lines and treatments;
    - `tax_classification_source_fixed` keeps the new columns fixed.
  - CHECKs `tax_classification_deposit_fields` and `tax_classification_refund_year`; the chain stays within a deposit by `(id, security_deposit_id)` keys.
  - **`rent_due_days`** is checked whole by `rental_contract_reference_due_days_valid(jsonb)`: an array of at most 20 objects of exactly `validFrom` (a real date, `YYYY-MM-DD`) and `day` (an integer 1–31), with `validFrom` strictly ascending. One guard `rental_contract_reference_guard` covers insert (version 1), update (Realm, Tenant and creation fixed; `version` + 1; the no-op passes) and delete.
  - **`advance_due_day`** is kept fixed by its own trigger, `weg_economic_plan_advance_due_day_fixed`. The plan's fingerprint includes it.
  - **`down`** refuses while a deposit classification exists.
- **What changes for VC-7-01's reads:** a rent booked from 1 to 10 January without a reconciliation now carries `NO_ECONOMIC_PERIOD`.

---

# 58B. Tax: WEG spending, Erhaltungsaufwand and § 82b (VC-7-03, implemented: migration 0047)

Decisions P7-D5 and P7-D6 of `docs/development/phase-7-plan.md` (BFH IX R 19/24; § 6 Abs. 1 Nr. 1a EStG; § 82b EStDV; `docs/germany/taxation.md` §6, §8; checklist A2, A2a, A2b, A5, E1). Phase 6 keeps the reserve contribution and the Sonderumlage as `WEG_FUNDS`, never deductible when paid (§49.4, §51A). It records what the WEG spends: the reserve withdrawals of a statement (§51) and the uses of a Sonderumlage (§51A). VC-7-03 makes those two the third and fourth source of a classification, supports the line `WEG_SPENDING` and the treatment `DISTRIBUTED_82B`, and adds the anschaffungsnahe check per Acquisition. Nothing here writes cash, a split, a statement, an assessment or an Acquisition (ADR-006).

### Routes

```text
GET  /api/v1/weg-annual-statements/{statementId}/reserve-withdrawals/{position}/tax-meaning   (VC-7-03, §58B)
GET  /api/v1/weg-special-assessments/{assessmentId}/uses/{position}/tax-meaning              (VC-7-03, §58B)
GET  /api/v1/acquisitions/{acquisitionId}/anschaffungsnahe-herstellungskosten                 (VC-7-03, §58B: the check)
GET  /api/v1/property-references/{id}/tax-meanings?year=      (VC-7-03: + withdrawals, uses and § 82b parts; filter sourceType)
GET  /api/v1/transaction-splits/{splitId}/tax-meaning         (VC-7-03: + distribution, suggestion, check flags)
POST /api/v1/tax-classifications                              (VC-7-03: sourceType WEG_RESERVE_WITHDRAWAL, WEG_ASSESSMENT_USE;
                                                               sourcePosition, netAmount, annuallyRecurring, distributionYears,
                                                               mostlyResidentialConfirmed, anschaffungsnaheAcquisitionId)
GET  /api/v1/tax-classifications?sourceType=&sourceId=&sourcePosition=   (VC-7-03: the history of a WEG source)
POST /api/v1/weg-memberships/{id}/annual-statements           (VC-7-03: + date on a reserve line of kind WITHDRAWAL, §50)
PUT  /api/v1/weg-annual-statements/{statementId}              (VC-7-03: the same)
```

The route of the check follows §27's Acquisition subresources (`…/land-building-allocations`, `…/owner-allocation`) and is named after the flag it raises.

### The rule

- **What counts when paid** is unchanged (P7-D5): Hausgeld without the reserve (`WEG_HAUSGELD`, §55) and the settlements naming a statement (§51, refunds by §58A), each in its tax year.
- **What never counts:** the `WEG_FUNDS` splits (`WEG_RESERVE_CONTRIBUTION`, `WEG_SPECIAL_ASSESSMENT`). They stay `NOT_RELEVANT` only (§56's `TREATMENT_NOT_ALLOWED`, 0045's `tax_classification_treatment`, both unchanged).
- **What becomes deductible later:** each counting reserve withdrawal and each counting Sonderumlage use, once, in the tax year of its date, as the user classifies it: Erhaltungsaufwand (`DEDUCTIBLE` or `DISTRIBUTED_82B`), Herstellungskosten (`CAPITALIZED`), or `NOT_RELEVANT`. DE does not decide which (weg.md §8): the default is `NEEDS_REVIEW`.
- **Erhaltungsaufwand vs. Herstellungskosten** of any source (P7-D6): `DEDUCTIBLE` in the year paid or spent, `CAPITALIZED` to the AfA basis of Phase 8, `DISTRIBUTED_82B` over 2 to 5 years. The anschaffungsnahe check suggests `CAPITALIZED`; it never changes a classification.
- **The amounts are gross.** A private landlord pays VAT and cannot deduct it, so every deduction, part and capitalised amount is the gross amount. `netAmount` serves the 15 % threshold only (P7-D6).

### The new rules (P7-D1)

- **`DE_CATEGORY_DEFAULTS@1` stays as it is.** It is frozen (§58), and its parameters list neither `WEG_SPENDING` nor `DISTRIBUTED_82B`. A `DE_CATEGORY_DEFAULTS@2` would not work:
  - versions are selected by the source's date and never overlap (the registry refuses it);
  - so a version 2 from today would leave every earlier withdrawal, use and repair on version 1, without the new default or treatment;
  - and a version 2 from 2000-01-01 would need version 1 to end, which changes version 1.
  
  **Decision:** three separate rules, each with its own legal basis and `effectiveFrom`. No existing default changes, so no split's derived meaning moves.
- **`DE_WEG_SPENDING@1`:**
  - legal basis § 9 Abs. 1, § 11 Abs. 2 EStG with BFH IX R 19/24 (E1); `effectiveFrom` 2000-01-01, as `DE_CATEGORY_DEFAULTS@1`, since the judgment interprets the law in force; selected by the source's date (below);
  - parameters: the sources `WEG_RESERVE_WITHDRAWAL` and `WEG_ASSESSMENT_USE`; their default (`UNCLASSIFIED`, no treatment, `NEEDS_REVIEW`); their lines `WEG_SPENDING`, `NOT_RELEVANT`; their treatments `DEDUCTIBLE`, `DISTRIBUTED_82B`, `CAPITALIZED`, `NOT_RELEVANT`.
- **`DE_82B_DISTRIBUTION@1`:**
  - legal basis § 82b EStDV (A5); `effectiveFrom` 2004-01-01 (§ 84 Abs. 4a EStDV: Erhaltungsaufwand after 31.12.2003; open question 9); selected by the source's date;
  - parameters `minYears 2`, `maxYears 5`, the lines `MAINTENANCE` and `WEG_SPENDING`, and `requiresMostlyResidentialConfirmation true`.
  - It is a rule of its own because the years and the condition are law that can change, and a stored election must name the version it followed.
- **`DE_ANSCHAFFUNGSNAHE@1`:**
  - legal basis § 6 Abs. 1 Nr. 1a EStG (A2); `effectiveFrom` 2004-01-01 (the provision applies to measures begun after 31.12.2003; open question 9); selected by the Acquisition's `transferDate`;
  - parameters `thresholdPercent 15`, `windowYears 3`, the lines `MAINTENANCE` and `WEG_SPENDING`, the treatments counted (`DEDUCTIBLE`, `DISTRIBUTED_82B`) and the excluded acquisition-cost category `FINANCING_RELATED` (A6).
- **Where a classification names them:** `rule` is the rule of the source's default, `DE_CATEGORY_DEFAULTS@1` for a split (unchanged) and `DE_WEG_SPENDING@1` for the two WEG sources. A second reference, `treatmentRule`, names `DE_82B_DISTRIBUTION@1` for an election and `DE_ANSCHAFFUNGSNAHE@1` for a capitalisation that follows the check (below); otherwise it is `null`. Both are checked on write and by the start check (§58), and `RULE_SUPERSEDED` covers both.
- **A value is supported** when a rule applicable on the source's date names it: `WEG_SPENDING` through `DE_WEG_SPENDING@1`, `DISTRIBUTED_82B` through `DE_82B_DISTRIBUTION@1`. §55's lists stay as they are; VC-7-01's `400 NOT_SUPPORTED` for both values is lifted.
- **The database guards encode version 1 literally** (as §58 notes for 0045): the CHECKs and guards of 0047 below repeat the lines and treatments of `DE_WEG_SPENDING@1`, the 2–5 years and lines of `DE_82B_DISTRIBUTION@1` and the 3-year window of `DE_ANSCHAFFUNGSNAHE@1`. A later version with other values needs a migration that changes them too.
- `GET /tax-rules` lists five rules: `DE_82B_DISTRIBUTION`, `DE_ANSCHAFFUNGSNAHE`, `DE_CASH_TIMING`, `DE_CATEGORY_DEFAULTS`, `DE_WEG_SPENDING`.

### The source `WEG_RESERVE_WITHDRAWAL` (P7-D5, P6-D6 (3))

- **What it names:** a withdrawal is not a row. It is a line of the statement's `reserve` section (`jsonb`, §50). So the classification names it by two fields:
  - `sourceId`: the `weg_annual_statement` row;
  - `sourcePosition`: the `position` of a line of `reserve.lines` with `kind = WITHDRAWAL`.
  
  A statement's content is frozen once it is not `DRAFT` (0042), and the membership's MEA never changes (§49.2). So a withdrawal of a `CONFIRMED` statement stays the same withdrawal.
- **Its amount** is §51's `unitShare`: the WEG's printed `withdrawal` × the membership's MEA (`numerator / denominator`), rounded half-up to the cent. A line with `withdrawal` `null` or ≤ 0, or whose `unitShare` is `0.00`, is no source (`NOT_A_WITHDRAWAL`, below).
- **When it counts:**
  - the statement is `CONFIRMED`, that is current (BR-WEG-008);
  - a `SUPERSEDED` statement's withdrawals stop counting from the moment of the supersede, and the superseding statement's withdrawals count instead. These are sources of their own (another `sourceId`), with the default meaning until classified. Nothing is carried over: a corrected statement may print other withdrawals.
  - The superseding statement's withdrawals are flagged `PREDECESSOR_CLASSIFIED` while unclassified and the direct predecessor has a current classification of a withdrawal (`details.statementId`, `details.classificationIds`), as P7-D2's `CLASSIFICATION_ON_CORRECTED_SPLIT`. The user confirms again; nothing moves silently.
  - `notCountedReason`: `STATEMENT_NOT_CONFIRMED` (`DRAFT` or `VOID`, with `details.status`), `STATEMENT_SUPERSEDED` (with `details.supersededBy`), `NOT_A_WITHDRAWAL` (a line of another kind, or without a positive unit share).
- **Its date (P7-D5):**
  - **its own date:** a reserve line of kind `WITHDRAWAL` takes an optional `date` (§50, below);
  - **without one:** the statement's `periodUntil`, with the flag `WITHDRAWAL_DATE_ASSUMED`. The assumption is never silent (as P7-D3's `DUE_DATE_ASSUMED`);
  - **and where the WEG's financial year is not the calendar year** (`financialYearStartMonth` ≠ 1, §49.1), also `WEG_FINANCIAL_YEAR_NOT_CALENDAR` with `details: { financialYear, financialYearStartMonth, periodFrom, periodUntil }`: the withdrawal may lie in either calendar year the period touches. A period shorter than the year (a purchase, a sale) inside a calendar financial year is no reason for the flag: its end lies in the same calendar year.
  - `dateSource`: `WITHDRAWAL` or `PERIOD_END`.
- **Its tax year:** the calendar year of its date. No 10-day rule: § 11 Abs. 2 S. 2 EStG is about regularly recurring payments, and the owner pays nothing at the withdrawal.
  - **Override:** only for a withdrawal without its own date, the classification may set `taxYear`, a calendar year the statement's period touches (`periodFrom`'s or `periodUntil`'s). Else `422 TAX_YEAR_OUT_OF_RANGE` with `details.taxYear`, `details.allowedYears`. With its own date, `taxYear` is `400 NOT_SUPPORTED`. The meaning then shows `attribution: { rule: null, proposedYear, overridden: true }`.
- **Its PropertyReference:** the statement's membership's `propertyReferenceId` (§49.2). Always exactly one.

### The source `WEG_ASSESSMENT_USE` (P7-D5, P6-D7)

- **What it names:** a use is an element of the assessment's `uses` (`jsonb`, §51A), replaced as a whole by `PUT …/uses`. So:
  - `sourceId`: the `weg_special_assessment` row;
  - `sourcePosition`: the use's `position`.
- **The classification stores the use it classified** (`assessmentUse: { date, unitShare }`), as §58A's deposit stores its closing. A `PUT …/uses` may change or drop the use at that position. The classification then stops counting, and a new one, which supersedes it, is needed. A use with the same position, date and unit share is the same use; a changed `description` alone changes nothing.
- **Its amount:** the use's `unitShare` (Money > 0, §51A).
- **When it counts:**
  - the assessment is not `VOID`, and its use at `sourcePosition` exists;
  - for a stored classification also: with the classified date and unit share;
  - `notCountedReason`: `ASSESSMENT_VOID`, `USE_REMOVED` (no use at that position any more), `USE_CHANGED` (another date or unit share).
  - The assessment's `USES_EXCEED_PAID` (§51A) is carried onto each of its uses' meanings, informative: the use counts all the same, since the owner owes the Sonderumlage.
- **Its date and tax year:** the use's `date` and its calendar year (`dateSource` `USE`). Every use has a date, so `taxYear` is `400 NOT_SUPPORTED`.
- **Its PropertyReference:** the assessment's membership's `propertyReferenceId`.

### The default and the classification of a WEG source

- **The default** (`DE_WEG_SPENDING@1`, derived on read, never stored): `taxCategory` `UNCLASSIFIED`, `treatment` `null`, `reviewState` `NEEDS_REVIEW`. The view sums it nowhere until a person classifies it (as §55's `OTHER_EXPENSE`) and flags it (P7-D8).
- **The lines and treatments** (`422 TREATMENT_NOT_ALLOWED` otherwise, with `details.sourceType`, `details.allowed`, `details.allowedTaxCategories`, as §58A's deposit):
  - `WEG_SPENDING` with `DEDUCTIBLE` (Erhaltungsaufwand when spent), `DISTRIBUTED_82B` (Erhaltungsaufwand distributed) or `CAPITALIZED` (Herstellungskosten);
  - `NOT_RELEVANT` with `NOT_RELEVANT` (for example a withdrawal for the WEG's own liquidity).
- **`WEG_SPENDING` is the line of these two sources only:** on a split or a deposit closing it is `422 TREATMENT_NOT_ALLOWED` with `details.reason = "WEG_SPENDING_ONLY_FOR_WEG_SOURCES"`. The view keeps "WEG withdrawals and uses" a line of its own (P7-D8), so no repair paid by the owner lands in it.
- **`refundOfYear`** is `400 NOT_SUPPORTED` on both: a withdrawal or a use is never a refund.
- **The locks** (P7-D9): the statement row (resp. the assessment row) as a no-op write, then the current classification of the source (below).
- **§57's steps** work on WEG classifications as on splits: a confirmation validates that the source still counts (`SOURCE_NOT_COUNTED` with `notCountedReason`) and that both rule references resolve.

### "Never counted twice" (P7-D5)

- **A statement's cost lines are never added** to any meaning, list or view. They are already in the Hausgeld paid; §51's comparison only explains them. No route of this section reads `weg_statement_cost_line`, except the check's read of §58M (VC-X-27, implemented), which never adds a line to a meaning, list or view.
- **A withdrawal counts once:** only on the current statement of its year (one `CONFIRMED` per membership and year, 0042's index), and one current classification per withdrawal (unique index below).
- **A use counts once:** one current classification per assessment and position.
- **The payments into the funds** stay `NOT_RELEVANT` by the unchanged hard rule. So the money counts when spent, never also when paid.
- **The same spending as a withdrawal and as a use** (a Sonderumlage paid into the reserve and spent from it) is not detectable with certainty. A withdrawal and a use of the same membership with the same unit share whose dates fall in the same financial year are both flagged `WEG_SPENDING_POSSIBLY_TWICE` (`details.otherSource`), informative; the user classifies one of them `NOT_RELEVANT` (open question 4).

### The tax-meaning reads of a WEG source

`GET /weg-annual-statements/{statementId}/reserve-withdrawals/{position}/tax-meaning` and `GET /weg-special-assessments/{assessmentId}/uses/{position}/tax-meaning` mirror the deposit's read (§58A):

- **Response:** `{ sourceType, sourceId, sourcePosition, membershipId, propertyReferenceId, date, dateSource, description, amount, netAmount, counts, notCountedReason, taxYear, attribution, taxCategory, treatment, reviewState, origin, rule, treatmentRule, classificationId, distribution, suggestion, flags }`.
  - `amount` is the unit share (Money); `netAmount` the classification's, else `null`;
  - `distribution` as for a split (§ 82b below), else `null`; `suggestion` from the check (below), else `null`;
  - `origin`: `DEFAULT` or `CLASSIFICATION`, as §55.
- **Flags:** `NOT_COUNTED` (with `notCountedReason` and its details), `WITHDRAWAL_DATE_ASSUMED`, `WEG_FINANCIAL_YEAR_NOT_CALENDAR`, `PREDECESSOR_CLASSIFIED`, `USES_EXCEED_PAID`, `WEG_SPENDING_POSSIBLY_TWICE`, `RULE_SUPERSEDED`, and the check's `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` and `VAT_NOT_SEPARATED` (below). Flags are `{ code, details }`.
- **`404`:** an unknown statement or assessment, one of another Realm, or a `position` that names no reserve line (resp. no use; for a use dropped by `PUT …/uses` the read answers `404` too, and the classification's history stays readable by `sourcePosition`). A malformed id or position (not an integer 1–1000) is `400`. A reserve line of another kind answers `200` with `counts: false` and `NOT_A_WITHDRAWAL`.
- No `ETag` (a derived read); one `REPEATABLE READ READ ONLY` snapshot.

### The per-property list (`GET /property-references/{id}/tax-meanings?year=`)

- **It now holds**, for the PropertyReference and tax year Y:
  - the splits (VC-7-01, VC-7-02), the deposit closings (§58A);
  - the withdrawals of the `CONFIRMED` statements of every membership of the PropertyReference whose tax year is Y;
  - the uses of the assessments that are not `VOID` of every such membership whose tax year is Y;
  - **and every `DISTRIBUTED_82B` source of an earlier year with a part in Y** (§ 82b below).
  
  Withdrawals of a `SUPERSEDED` statement are not listed: they do not count. Their classifications stay readable through the history.
- **Each item** carries `sourceType`, `sourceId`, `sourcePosition` (`null` for a split or a deposit) and `yearAmount`: the part of Y for a `DISTRIBUTED_82B` source, else the `amount`.
- **Order:** by date (booking date, closing date, withdrawal or use date). On one date: splits, deposit closings, withdrawals, uses; then `sourceId`, `sourcePosition`. A distributed source of an earlier year therefore comes first, by its own date.
- **New filter** `sourceType` (comma-separated, the four types). The derived filters apply before paging, as before.

### `netAmount`, `annuallyRecurring`, `distributionYears`, `mostlyResidentialConfirmed`: now supported

The fields VC-7-01 answered `400 NOT_SUPPORTED` (§55) are accepted on every source type, with these rules (`400` at the field, in the order given):

- **`netAmount`** (Money as §31, optional, EUR): the amount without VAT, for the anschaffungsnahe check only (P7-D6; never required).
  - `≤ 0` → `NOT_POSITIVE`; more than two decimals → `INVALID_FORMAT`;
  - only with `taxCategory` `MAINTENANCE` or `WEG_SPENDING` → else `NOT_ALLOWED_WITH_TAX_CATEGORY`;
  - above the source's gross amount (the split's `amount`, the withdrawal's or use's unit share) → `422 NET_AMOUNT_EXCEEDS_GROSS` with `details.netAmount`, `details.grossAmount` (it needs the source, so it comes after the `404`). Equal is allowed (no VAT, for example a craftsman under § 19 UStG).
- **`annuallyRecurring`** (boolean, optional, default `false`): the work is an annually recurring maintenance (A2: left out of the check).
  - `true` only with `taxCategory` `MAINTENANCE` or `WEG_SPENDING` → else `NOT_ALLOWED_WITH_TAX_CATEGORY`.
- **`distributionYears`** (integer, required with `DISTRIBUTED_82B`, else not allowed):
  - not an integer → `INVALID_FORMAT`; outside 2–5 (`DE_82B_DISTRIBUTION@1`) → `OUT_OF_RANGE`;
  - missing with `DISTRIBUTED_82B` → `REQUIRED`; given with another treatment → `NOT_ALLOWED_WITH_TREATMENT`.
- **`mostlyResidentialConfirmed`** (boolean, required with `DISTRIBUTED_82B`, else not allowed): the user's confirmation that the building serves mostly (> 50 %) residential purposes (§ 82b Abs. 1 EStDV). DE does not know a building's use, so the confirmation is part of the election and stored with it.
  - missing with `DISTRIBUTED_82B` → `REQUIRED`; given with another treatment → `NOT_ALLOWED_WITH_TREATMENT`;
  - `false` → `422 DISTRIBUTION_NOT_ALLOWED` with `details.reason = "NOT_MOSTLY_RESIDENTIAL"`: without it there is no election.
- **`anschaffungsnaheAcquisitionId`** (UUID, optional; the check below): only with `treatment` `CAPITALIZED` and `taxCategory` `MAINTENANCE` or `WEG_SPENDING` → else `NOT_ALLOWED_WITH_TREATMENT`.
- **`DISTRIBUTED_82B` and the line** (the fit of §56, extended): only with `MAINTENANCE` or `WEG_SPENDING` → else `400 TAX_CATEGORY_TREATMENT_MISMATCH` at `treatment`. § 82b distributes Erhaltungsaufwand only.
- **`DISTRIBUTED_82B` and the source:**
  - a split on an `INFLOW` (a refund) → `422 DISTRIBUTION_NOT_ALLOWED` with `details.reason = "NOT_AN_OUTFLOW"`; a WEG source is always an expense;
  - a source dated before `DE_82B_DISTRIBUTION@1`'s `effectiveFrom` → `409 CONFLICT` with `reason = "NO_APPLICABLE_RULE"` and `details.ruleCode`, as VC-7-01's.
- **`sourcePosition`** (integer 1–1000): required with `WEG_RESERVE_WITHDRAWAL` and `WEG_ASSESSMENT_USE` (`REQUIRED`), not allowed with the other two (`NOT_ALLOWED`). The history query takes it the same way.

### The order of checks of a create (§56, extended)

`400` (shape, enums, the field rules above, the fit) → source `404` (statement, assessment, deposit or split of the caller's Realm; a position that names no reserve line or use) → `409 SOURCE_NOT_COUNTED` (with `notCountedReason`) → `409 NO_APPLICABLE_RULE` (the source's default rule, then `DE_82B_DISTRIBUTION` for an election) → `422 TREATMENT_NOT_ALLOWED` → `422 DISTRIBUTION_NOT_ALLOWED` → `422 NET_AMOUNT_EXCEEDS_GROSS` → the Acquisition `404` (`details.acquisitionId`) → `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` (below) → `422 TAX_YEAR_OUT_OF_RANGE` → `422 REFUND_YEAR_OUT_OF_RANGE` → `supersedes` (`CLASSIFICATION_EXISTS`, `NOT_CURRENT_CLASSIFICATION`).

- **Idempotency:** the fingerprint covers the new fields; for a body without them it is unchanged (as §58A).
- **AuditRecords:** `TAX_CLASSIFIED`'s metadata gains `sourcePosition`, `netAmount`, `annuallyRecurring`, `distributionYears`, `mostlyResidentialConfirmed`, `anschaffungsnaheAcquisitionId` and `treatmentRule`.
- **The DTO** gains the same, and `reserveWithdrawal: { unitShare }` resp. `assessmentUse: { date, unitShare }` (else `null`).

### § 82b EStDV: the election and its parts (P7-D6, A5)

**Amended (VC-X-113):** two § 82b elections of one object and first year with different periods carry the informative hint `DISTRIBUTION_82B_PERIOD_DIFFERS`; see "Amendment: one § 82b period per object and payment year" at the end of this section.

- **The election** is a classification with `treatment` `DISTRIBUTED_82B`, `distributionYears` n (2–5), `mostlyResidentialConfirmed: true` and `treatmentRule` `DE_82B_DISTRIBUTION@1`. It is made per source and changed only by a new classification that supersedes it.
- **The parts are derived**, never stored, from the gross amount A and the first year F, the source's tax year (P7-D3 for a split, its date for a WEG source, `taxYear` where overridden):
  - years F, F+1, …, F+n−1;
  - every part but the last is A / n **rounded down to the cent**; the last is A minus the others, so the parts sum to A exactly and the remainder (fewer than n cents) falls into the last year;
  - example (synthetic): 1,000.00 over 3 years → 333.33, 333.33, 333.34.
- **The end of ownership** (§ 82b Abs. 2 EStDV; P7-D6):
  - the owners concerned are the `VALID` Ownerships of the source's PropertyReference valid on the source's date (§26.1);
  - when the **tenure** (§58C, Per owner: the continuous run of `VALID` Ownerships of the same Party on the PropertyReference) of **every one** of them ends, and the latest end lies in a year E < F+n−1, the parts of the years after E fall into E. The meaning flags `DISTRIBUTION_ENDED` with `details: { endYear, ownershipIds, foldedYears }`;
  - **an Ownership closed and continued by a new one** of the same Party the next day (a share change by §26.2, e.g. `"1/2"` → `"1/1"`) does not end the tenure and folds nothing (review on #168);
  - example (synthetic): 1,000.00 over 3 years from F, ownership ended in F+1 → 333.33 in F, 666.67 in F+1;
  - when only **some** of their tenures end within the distribution (a co-owner sells), the property's parts stay as they are, flagged `OWNERSHIP_PARTLY_ENDED` with `details.ownershipIds`. The per-owner fold is VC-7-04's (P7-D7; open question 10);
  - derived on read: an Ownership closed later moves the parts at once, and no lock is needed;
  - **not recognised:** § 82b Abs. 2 EStDV also folds the rest into the year the building is contributed to business assets or stops being used to earn income (own use, vacancy without intent to let). DE knows neither. The parts then run on as derived, and the user reclassifies the source (a new classification with fewer `distributionYears`, or `DEDUCTIBLE` in that year). The distribution is shown as derived, never as complete (review on #167).
- **`distribution`** in a meaning: `{ years, firstYear, parts: [{ year, amount }], endYear, rule: { ruleCode, version } }`; `parts` are the effective parts after any fold; `endYear` is `null` without a fold.
- **The anschaffungsnahe check** counts a distributed source with its whole amount in its own date, never by parts.

### The anschaffungsnahe check (`GET /acquisitions/{acquisitionId}/anschaffungsnahe-herstellungskosten`; P7-D6, A2)

A derived read per Acquisition, never stored; one `REPEATABLE READ READ ONLY` snapshot; no `ETag`. It stores nothing and changes nothing: not a classification, not the Acquisition.

- **Order of checks:** `400` (malformed id; any query parameter, since there are none) → Acquisition `404` (unknown or of another Realm) → `CANCELLED` → `409 CONFLICT` with `reason = "ACQUISITION_CANCELLED"` (as §27.4) → `200`, with `status` `NOT_COMPUTABLE` where it applies (below).
- **The window** (`DE_ANSCHAFFUNGSNAHE@1`, `windowYears 3`): from the Acquisition's `economicTransferDate` (the transfer of economic ownership); without it the check is `NOT_COMPUTABLE`, `TRANSFER_DATE_MISSING` (§58K, VC-X-34), never from `contractDate`; to the same calendar day three years later, both inclusive (§ 108 AO with §§ 187 Abs. 1, 188 Abs. 2 BGB). A window starting on 29 February ends on 28 February (§ 188 Abs. 3 BGB).
  - Example (synthetic): transfer 15.03.2026 → window 15.03.2026–15.03.2029.
- **The sources**, each with its date in the window:
  - the counting splits whose `propertyReferenceId` is the Acquisition's, at their booking date;
  - the counting withdrawals and uses of every membership of that PropertyReference (§49.2), at their date (an assumed date included, with its flag).
- **Which of them are summed:** those whose current meaning (the classification, else the default) has `taxCategory` `MAINTENANCE` or `WEG_SPENDING` and either
  - `treatment` `DEDUCTIBLE` or `DISTRIBUTED_82B` (Erhaltungsaufwand), or
  - `treatment` `CAPITALIZED` with `anschaffungsnaheAcquisitionId` naming this Acquisition (a capitalisation that follows this check, below).
  
  A `CAPITALIZED` source without it is Herstellungskosten of its own (an extension, § 255 HGB) and is not summed (taxation.md §6). **Amended (specified 2026-12-26, decided 2026-12-27, implemented: migration 0090, VC-X-138):** without a person's decision it is listed and holds the check open; see „Amendment of 2026-12-26: a capitalised source in the window without a link“ below.
- **Counted when judged (§58M, VC-X-27, implemented: migration 0068).** Since VC-X-27 the judged maintenance lines of the `CONFIRMED` statements are a source of the check only (dated by their performance, §59F); `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` names only the unjudged `NON_RECOVERABLE` lines, and `WEG_STATEMENT_MISSING` a financial year of the read range without its statement. The paragraph below is the text before VC-X-27, kept for the record.
- **Not summed, and said so: maintenance paid from the Hausgeld (before VC-X-27).** A WEG often pays repairs to the common property from the running Hausgeld (a maintenance cost line of the plan and the statement, §50), not from the reserve. The owner's share is Erhaltungsaufwand and counts for § 6 Abs. 1 Nr. 1a EStG as much as a withdrawal does. This check does not read statement cost lines (§58B "Never counted twice"; Hausgeld splits are `WEG_HAUSGELD`, never `MAINTENANCE`), so such repairs are missing from the sum. Wherever the PropertyReference has a WEG membership (§49.2) with a `CONFIRMED`, current statement whose period overlaps the window, the result is `NOT_FINAL` with the reason `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` (`details.statementIds`), even when it is `NOT_ABOVE_THRESHOLD`. Counting them is open question 12 (review on #167).
- **The date measured is the booking date** (or the withdrawal's or use's date), while the law measures when the work was **carried out** (BMF 26.01.2026, BStBl I S. 272, Abschnitt III, Rn. 62–65 (ersetzt BMF 20.10.2017; Randnummern bestätigt 18.12.2026, `docs/germany/steuerrecherche-2026-12-18.md` S-B1)): a repair carried out in the third year but paid after it counts, one ordered before the transfer and paid after it does not. Near the edges this is where the 15 % can tip, so each source dated within 90 days of the window's start or end carries the flag `DATE_IS_BOOKING_DATE` (`details: { edge: "START" | "END", date }`), and the result is `NOT_FINAL` with the reason `DATES_NEAR_WINDOW_EDGE` while one does. An optional `performedOn` is open question 9 (review on #167). **Window end (confirmed 18.12.2026, S-B1a):** DE treats the transfer as happening during the day, so the window runs to the same calendar day three years later; a transfer agreed „zum 01.03., 0:00 Uhr“ ends the window on the last day of February three years later (§§ 187 Abs. 2, 188 Abs. 2 BGB, § 108 AO). An optional flag for that case is backlog VC-X-109, built only when a real case needs it.
- **The strip after the window's end** (owner's request on VC-7-03): the check also reads the sources dated from the day after the window's end up to and including 90 days after it: the PropertyReference's splits and the membership's withdrawals and uses, with the filter of the summed sources (`MAINTENANCE` / `WEG_SPENDING` with `DEDUCTIBLE`, `DISTRIBUTED_82B`, or `CAPITALIZED` on this check) plus the `UNCLASSIFIED` ones. They are **never summed**: they are listed in `excluded` with the reason `AFTER_WINDOW_NEAR_EDGE`, each with `DATE_IS_BOOKING_DATE` (`edge: "END"`), and while one exists the result is `NOT_FINAL` with `DATES_NEAR_WINDOW_EDGE`. Work carried out in the third year but booked or paid after the window counts by law (BMF 26.01.2026, BStBl I S. 272, Abschnitt III, Rn. 62–65 (ersetzt BMF 20.10.2017; Randnummern bestätigt 18.12.2026, `docs/germany/steuerrecherche-2026-12-18.md` S-B1)), so the result must never look final then. **Before the window's start nothing extra is read, deliberately (the owner's decision, review on #169):** work paid before the transfer for a measure carried out after it is a case of the advance payment, not of the window. Its source date lies before the window, so it never enters the sum. A source just after the start already carries `DATE_IS_BOOKING_DATE` (`edge: "START"`) and keeps the result `NOT_FINAL`. The asymmetry is therefore intended: the strip guards the end, where a booking date after the window can hide work carried out inside it.
- **Left out, and listed:**
  - `excluded`: sources with `annuallyRecurring: true` (reason `ANNUALLY_RECURRING`), and the strip after the window's end (reason `AFTER_WINDOW_NEAR_EDGE`, above);
  - `unclassified`: sources in the window with `taxCategory` `UNCLASSIFIED` (the WEG sources' default, `OTHER_EXPENSE`, `OTHER`): they may be repairs, so the result is not final while they exist.
- **The amount of a source:** `netAmount` when present; else the gross amount, with the flag `VAT_NOT_SEPARATED` on the source. Signed as §58A: a refund in `MAINTENANCE` (`INFLOW`) reduces the sum.
- **The building's acquisition cost** (the basis), from the current land/building allocation (§27.3):
  - `basisAmount` = (`purchasePrice` + the `ACTIVE` acquisition costs except `FINANCING_RELATED`) × `buildingAmount` / `totalAllocableAmount`, **rounded half-up to the cent**. This is the one rounding of the check. Where the allocation's total is exactly price + those costs, it is `buildingAmount` unchanged (open question 5);
  - expected cost amounts are used, not paid ones (as §27.4: the economics of the acquisition).
- **A partial acquisition** (`acquiredShare` < 1, §27.1): the price and costs are those of the acquired share, the sources those of the whole property. So the sum is taken × `acquiredShare` (`attributableAmount`), flagged `PARTIAL_ACQUISITION` (open question 6).
- **The comparison is exact:** `threshold` = `basisAmount` × 15 / 100, an exact decimal with up to four places, never rounded. **Above** means `attributableAmount` > `threshold`, compared exactly on the unrounded fraction (in cents: `sum × numerator × 100 > basisCents × 15 × denominator`).
  - **Exactly 15 % is not above:** the law says "15 Prozent … übersteigen".
  - Example (synthetic): basis 198,000.00 → threshold 29,700.00; a sum of 29,700.00 is `NOT_ABOVE_THRESHOLD`, 29,700.01 is `ABOVE_THRESHOLD`.
- **`status`**, the first that applies:
  - `NOT_COMPUTABLE`, with `notComputableReason`:
    - `NO_APPLICABLE_RULE`: `transferDate` before `DE_ANSCHAFFUNGSNAHE@1`'s `effectiveFrom`;
    - `ACQUISITION_NOT_CONFIRMED`: a `DRAFT` Acquisition (as §27.4: only `CONFIRMED` feeds Phase 7/8);
    - `NO_ALLOCATION`: no current land/building allocation;
    - `ALLOCATION_NOT_CONFIRMED`: its `reviewState` is `UNREVIEWED` or `NEEDS_REVIEW` (data-model §15: only a confirmed allocation feeds tax figures; `CONFIRMED` and `ADVISOR_CONFIRMED` do);
    - `NO_BUILDING`: `buildingAmount` = 0 (undeveloped land).
    
    It is never estimated. `threshold`, `percentOfBasis` and `affectedYears` are then `null`; the sources are listed all the same.
  - `ABOVE_THRESHOLD`;
  - `NOT_ABOVE_THRESHOLD`.
- **`final`** (boolean) and the flag `NOT_FINAL` with `details.reasons`, any of:
  - `GROSS_AMOUNTS`: a summed source has no `netAmount`. The note says that the gross amount reaches the threshold sooner than the net one would (P7-D6);
  - `UNCLASSIFIED_SOURCES`: `unclassified` is not empty;
  - `WINDOW_OPEN`: today (Europe/Berlin) is on or before the window's end, so the sum may still grow;
  - `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`: a WEG membership with a confirmed statement overlapping the window (above);
  - `DATES_NEAR_WINDOW_EDGE`: a summed, excluded or unclassified source carries `DATE_IS_BOOKING_DATE` (above), a source of the strip after the window's end included.
- **Above 15 %** (P7-D6): every summed source is flagged `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN`, in earlier years too, and its suggested treatment becomes `CAPITALIZED`:
  - in the check's `sources` (`suggestedTreatment`) and in each source's tax-meaning read: `suggestion: { treatment: "CAPITALIZED", reason: "ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN", acquisitionIds, final }` and the flag with `details: { acquisitionId, final, rule }`;
  - `affectedYears`: the distinct tax years of those sources, ascending. DE does not know which years were filed; it shows that each of them may be affected;
  - **DE changes nothing on its own.** `treatment`, `reviewState` and `origin` of each meaning stay as they are (a default stays `SUGGESTED`); the flag needs a person (P7-D8);
  - **the user follows the suggestion** with a classification that supersedes the current one: `treatment` `CAPITALIZED`, `anschaffungsnaheAcquisitionId` this Acquisition, `treatmentRule` `DE_ANSCHAFFUNGSNAHE@1`. Such a source stays in the sum, so the check does not drop below 15 % because its own suggestion was followed (open question 7);
  - **below 15 % again** (for example after net amounts were entered, or a classification changed), a source capitalised on this check is flagged `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE`. Again nothing moves.
- **`anschaffungsnaheAcquisitionId` on a create** must name an Acquisition of the source's PropertyReference that is `CONFIRMED` and whose window holds the source's date, else `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` with `details.reason` (`OTHER_PROPERTY_REFERENCE`, `ACQUISITION_NOT_CONFIRMED`, `OUTSIDE_WINDOW`). The check need not be above: an advisor may know better, and the record says so.
- **Several Acquisitions** of one PropertyReference (two halves bought at different times) each have their own check. A source in two windows carries each Acquisition's flag; `suggestion.acquisitionIds` lists them.
- **Response:** `{ acquisitionId, propertyReferenceId, acquisitionStatus, transferDate, window: { from, until }, acquiredShare, rule, status, notComputableReason, basis: { allocationId, allocationReviewState, purchasePrice, acquisitionCosts, totalAllocableAmount, buildingAmount, basisAmount } | null, thresholdPercent, threshold, sum, attributableAmount, percentOfBasis, sources, excluded, unclassified, affectedYears, final, flags }`:
  - `sum` is the exact sum of the amounts used; `attributableAmount` is `sum` × `acquiredShare`, shown rounded half-up to the cent (the comparison uses the unrounded value);
  - `percentOfBasis` is a §87 decimal string, `attributableAmount / basisAmount × 100` rounded half-even to two places, for display only;
  - each entry of `sources`, `excluded`, `unclassified` is `{ sourceType, sourceId, sourcePosition, date, taxYear, taxCategory, treatment, reviewState, origin, classificationId, grossAmount, netAmount, amountUsed, suggestedTreatment, flags }`, ordered as the per-property list. The lists are unpaged (three years of one property).

### `date` on a reserve withdrawal (§50)

- **The field:** a reserve line of kind `WITHDRAWAL` takes an optional `date` (business date) on create and on `PUT`, while `DRAFT`. It lies inside `periodFrom`–`periodUntil`, else `400 OUT_OF_RANGE` at `reserve.lines.<i>.date`. On a line of another kind it is `400 NOT_ALLOWED`.
- **Existing statements** read it as `null`. A confirmed statement is frozen. A date learnt later comes with a statement that supersedes it (§50), or, for the tax year only, with the classification's `taxYear` (above).
- **It is shape only:** §50's flags and §51's comparison ignore it. §51's `reserveWithdrawals` items gain `date`.

### Concurrency and locks (P7-D9)

- **Lock order source → classification**, as §57: a classification of a withdrawal writes the statement row first (no-op, `UPDATE weg_annual_statement SET version = version … RETURNING status, reserve, membership_id`), then reads the current classification of the withdrawal `FOR UPDATE`. A use writes the assessment row the same way (`RETURNING status, uses, membership_id`). Statement and assessment writers never lock a classification, so no cycle arises with §51's order Transaction → PropertyReference → statement → assessment.
- **A classification of a withdrawal against the confirm that supersedes its statement:** the confirm writes the superseded statement first (§50). They serialise on that row.
  - Under RC the later one sees the other: the classification after the supersede is `SOURCE_NOT_COUNTED` (`STATEMENT_SUPERSEDED`); a supersede after the classification proceeds, and the classification stops counting on read.
  - Under RR the later writer fails to serialise (`40001`).
  - **Counter-check:** the guard reading the statement instead of writing it lets an RR classification commit on a statement superseded in the meantime.
- **A classification of a use against `PUT …/uses` and against a void of the assessment:** they serialise on the assessment row. Under RC the later one sees the other (`USE_CHANGED`, `USE_REMOVED` or `ASSESSMENT_VOID`, or the replace proceeds and the classification stops counting on read); under RR it fails to serialise. Counter-check as above.
- **Two creates for one withdrawal, or one use:** the partial unique indexes and the `supersedes` check; under RC the second sees `CLASSIFICATION_EXISTS`, never two current ones.
- **A capitalisation following the check** (`anschaffungsnaheAcquisitionId`) reads the Acquisition without a lock: a `CONFIRMED` Acquisition is final and its dates never change (§27.1).
- **§57's steps** lock the classification row only and read the source without a lock, as for splits. A supersede committed just after a confirmation leaves a confirmed classification that stops counting on read.
- **The reads** (the meanings, the list, the check, the § 82b parts with their Ownerships) are one RR read-only snapshot each.

### In the database (migration 0047)

- **`tax_classification`, the source columns:**
  - `weg_annual_statement_id` (uuid) and `weg_reserve_position` (integer 1–1000), with `weg_withdrawal_unit_share` (Money, > 0): the third source. Composite foreign key `(weg_annual_statement_id, mre_realm_id)` to `weg_annual_statement (id, mre_realm_id)` (0042's realm key);
  - `weg_special_assessment_id` (uuid) and `weg_use_position` (integer 1–1000), with `weg_use_date` (date) and `weg_use_unit_share` (Money, > 0): the fourth source. Composite foreign key `(weg_special_assessment_id, mre_realm_id)` to `weg_special_assessment (id, mre_realm_id)` (0044's realm key);
  - `source_type` gains `WEG_RESERVE_WITHDRAWAL` and `WEG_ASSESSMENT_USE`.
- **The other new columns:** `net_amount` (Money, > 0), `annually_recurring` (boolean, not null, default `false`), `distribution_years` (smallint), `mostly_residential_confirmed` (boolean), `anschaffungsnahe_acquisition_id` (uuid; composite foreign key `(anschaffungsnahe_acquisition_id, mre_realm_id)` to `acquisition`), `treatment_rule_code` (text, the pattern of `rule_code`), `treatment_rule_version` (integer ≥ 1).
- **CHECKs:**
  - `tax_classification_one_source`: exactly one of the four source columns set, each with its `source_type`;
  - `tax_classification_weg_source_fields`: the position and the stored amount (and date) set exactly with their source; `refund_of_year` null on both WEG sources; `tax_year` null on a use;
  - `tax_classification_weg_lines` (`DE_WEG_SPENDING@1`): a WEG source only with `WEG_SPENDING` and `DEDUCTIBLE`, `DISTRIBUTED_82B` or `CAPITALIZED`, or `NOT_RELEVANT` with `NOT_RELEVANT`; `WEG_SPENDING` only on a WEG source;
  - `tax_classification_fit` (replaced): §56's fit, and `DISTRIBUTED_82B` only with `MAINTENANCE` or `WEG_SPENDING`;
  - `tax_classification_distribution` (`DE_82B_DISTRIBUTION@1`): `distribution_years` between 2 and 5 and `mostly_residential_confirmed` true, both exactly with `DISTRIBUTED_82B`;
  - `tax_classification_erhaltung_fields`: `net_amount`, and `annually_recurring` true, only with `MAINTENANCE` or `WEG_SPENDING`; `net_amount` ≤ the stored unit share on a WEG source;
  - `tax_classification_anschaffungsnahe_fields`: `anschaffungsnahe_acquisition_id` only with `CAPITALIZED` and `MAINTENANCE` or `WEG_SPENDING`;
  - `tax_classification_treatment_rule`: the code and version set together, exactly with `DISTRIBUTED_82B` (code `DE_82B_DISTRIBUTION`) or with `anschaffungsnahe_acquisition_id` (code `DE_ANSCHAFFUNGSNAHE`).
- **Indexes:**
  - `UNIQUE (weg_annual_statement_id, weg_reserve_position) WHERE superseded_at IS NULL` and `UNIQUE (weg_special_assessment_id, weg_use_position) WHERE superseded_at IS NULL`: one current classification per withdrawal and per use;
  - by source and creation, for the history;
  - the chain stays within its source: `(id, weg_annual_statement_id, weg_reserve_position)` and `(id, weg_special_assessment_id, weg_use_position)` keys, with the `supersedes` and (deferred) `superseded_by` foreign keys on them, as 0046's deposit keys.
- **Guards** (before insert, beside 0045's and 0046's, without replacing their functions; those return early for a source that is not theirs):
  - `tax_classification_withdrawal_counts`: writes the statement row of the classification's Realm (no-op; 0042's `weg_annual_statement_frozen` lets it pass, P3-D8), then requires it `CONFIRMED`, the line at the position of kind `WITHDRAWAL`, and `weg_withdrawal_unit_share` to be its unit share (`SOURCE_NOT_COUNTED`). The unit share is checked exactly, by cross-multiplication: s is the half-up rounding of w·n/d when (2s − 1)·d ≤ 2·w·n < (2s + 1)·d (in cents and thousandths, so no division rounds). It also checks `tax_year` against the period's years, and only for a line without a date (`TAX_YEAR_OUT_OF_RANGE`);
  - `tax_classification_use_counts`: writes the assessment row (no-op; 0044's frozen guard lets it pass), then requires it `ACTIVE` and the use at the position with the stored date and unit share (`SOURCE_NOT_COUNTED`);
  - `tax_classification_split_amounts`: for a split, `net_amount` at most its amount (`NET_AMOUNT_EXCEEDS_GROSS`) and `DISTRIBUTED_82B` only on an `OUTFLOW` (`DISTRIBUTION_NOT_ALLOWED`);
  - `tax_classification_anschaffungsnahe`: the Acquisition `CONFIRMED`, of the source's PropertyReference (the split's, or the membership's), and the source's date within `transfer_date` and three years later, literally 3 (`ANSCHAFFUNGSNAHE_NOT_APPLICABLE`);
  - `tax_classification_weg_source_fixed` (before update): the new columns never change (0045's frozen guard covers its own list, 0046's `tax_classification_source_fixed` its own).
- **The start check** (§58) reads the distinct `treatment_rule_code`, `treatment_rule_version` too.
- **VC-X-26, folded in** (backlog §5; §29.3's note): `property_reference_realm_name_idx ON property_reference (mre_realm_id, lower(display_name), created_at, id)` and `financial_account_realm_name_idx ON financial_account (mre_realm_id, lower(display_name), created_at, id)`. They serve the order of the two lists (§23.3 and §29.3: `lower(display_name)`, nulls last for the PropertyReference, then `createdAt`, then id), as `party_realm_name_idx` (0016) serves the Party list. A test reads the plan of each list's first page.
- **Nothing on `weg_annual_statement`, `weg_special_assessment`, `acquisition`, `land_building_allocation`, `ownership`, `transaction_split` or `ledger_transaction` changes:** no column, no trigger. The reserve line's `date` is `jsonb` content, shape-checked by the API (§50).
- **`down`** refuses while a classification of a WEG source exists, or one with a new field set (0046's CHECKs no longer hold for it). It then restores 0046's CHECKs and drops the columns, the guards and the two indexes.

### Tests (VC-7-03)

- **Domain:**
  - the default of both WEG sources; their lines and treatments, and `TREATMENT_NOT_ALLOWED` with its details; `WEG_SPENDING` refused on a split and on a deposit;
  - the withdrawal's unit share and its rounding; `NOT_A_WITHDRAWAL`;
  - the date: own date, `PERIOD_END` with `WITHDRAWAL_DATE_ASSUMED`; `WEG_FINANCIAL_YEAR_NOT_CALENDAR` for a WEG starting in July, and not for a short period in a calendar year; the `taxYear` override within the period's years and outside them;
  - a use: counts, `USE_CHANGED` (date, unit share), `USE_REMOVED`, `ASSESSMENT_VOID`; a changed description alone still counts;
  - the field rules of `netAmount`, `annuallyRecurring`, `distributionYears`, `mostlyResidentialConfirmed`, `anschaffungsnaheAcquisitionId`, each with its code;
  - § 82b: 1,000.00 over 3 → 333.33, 333.33, 333.34; 0.05 over 3 → 0.01, 0.01, 0.03; the fold on the end of ownership; `OWNERSHIP_PARTLY_ENDED`; `NOT_AN_OUTFLOW`; `NO_APPLICABLE_RULE` before 2004;
  - the check: the window's edges (the transfer day, the third anniversary, the day after; 29 February); exactly 15 % not above, one cent more above; net, else gross with `VAT_NOT_SEPARATED` and `NOT_FINAL`; annually recurring left out; a refund reducing the sum; a partial acquisition; the basis with and without costs, `FINANCING_RELATED` left out; every `NOT_COMPUTABLE` reason; `WINDOW_OPEN`; `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` with a confirmed statement overlapping the window and not without one; `DATE_IS_BOOKING_DATE` on day 89 and 90 inside each edge and not on day 91, with `DATES_NEAR_WINDOW_EDGE`; the strip after the window's end: a source 60 days after it listed in `excluded` with `AFTER_WINDOW_NEAR_EDGE` and the result `NOT_FINAL`, day 90 after the end in the strip and day 91 not, such a source never changing `sum`; a capitalisation on this check kept in the sum; `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE`; a § 82b distribution of an owner who stops letting runs on as derived (not recognised);
  - the registry: five rules, no overlap; `DE_CATEGORY_DEFAULTS@1` unchanged (its parameters compared to a fixed copy).
- **Repository and schema:**
  - create with its order of checks for each source; supersede; replay; the history by `sourcePosition`;
  - a superseded statement: its withdrawal's classification stops counting, the successor's withdrawal reads the default with `PREDECESSOR_CLASSIFIED`;
  - the per-property list with withdrawals, uses, a superseded statement left out, and a § 82b source of an earlier year with its `yearAmount`;
  - every new CHECK and guard past the repository (raw SQL), each with a counter-check: a WEG source with `DEDUCTIBLE` on `NOT_RELEVANT`; `WEG_SPENDING` on a split; `distribution_years` 1 and 6; `DISTRIBUTED_82B` without the confirmation; `net_amount` above gross on each source; a wrong stored unit share (one cent off either way, and the exact half); a classification on a `DRAFT` and on a `SUPERSEDED` statement; a use with another date; an `anschaffungsnahe_acquisition_id` outside the window; a change of a new column; a second current classification;
  - the WEG_FUNDS hard rule unchanged: a `WEG_SPECIAL_ASSESSMENT` split refused as `DEDUCTIBLE`;
  - nothing else written: the statement, the assessment, the Acquisition, the splits and their Transactions unchanged in row and version by every command (as VC-7-01's counter-check);
  - the VC-X-26 indexes used by the two lists (the plan);
  - `down` (under `MIGRATION_ADVISORY_LOCK`, `{ timeout: 30_000 }`), and its refusal.
- **Concurrency**, RC and RR, each with a counter-check:
  - a withdrawal classification against the confirm superseding its statement, both orders;
  - a use classification against `PUT …/uses` and against a void, both orders;
  - two creates for one withdrawal.
- **Start check:** a stored unknown `treatmentRule` stops the start.
- **API:** every new `400` with its field; the error mapping (`NET_AMOUNT_EXCEEDS_GROSS`, `DISTRIBUTION_NOT_ALLOWED`, `ANSCHAFFUNGSNAHE_NOT_APPLICABLE`, `NO_APPLICABLE_RULE`); the DTOs of both meaning reads, of the check and of the list items; `date` on a reserve line (`OUT_OF_RANGE`, `NOT_ALLOWED`).
- **End to end** (synthetic values only):
  - **the check above 15 %:** an Acquisition confirmed with transfer 15.03.2026, price 240,000.00, costs 24,000.00 (and a `FINANCING_RELATED` cost left out), an allocation (`CONFIRMED`) of 264,000.00 with 198,000.00 building → threshold 29,700.00. A `MAINTENANCE` repair of 18,000.00 gross, booked in May 2026 and classified `MAINTENANCE` / `DEDUCTIBLE` with `netAmount` 15,126.05 → `NOT_ABOVE_THRESHOLD`. A Sonderumlage with a use of 14,800.00 on 10.06.2027, classified `WEG_SPENDING` / `DEDUCTIBLE` → sum 29,926.05, `ABOVE_THRESHOLD`, `NOT_FINAL` (`GROSS_AMOUNTS`, `WINDOW_OPEN`). Both sources flagged in their meanings, `affectedYears` [2026, 2027], their treatments unchanged. Then the use reclassified `CAPITALIZED` on this check: still above;
  - **counter-check:** the same use dated 16.03.2029 (outside the window) → not above;
  - **a § 82b election:** a repair of 9,000.00 elected over 3 years; the per-property lists of the three years show 3,000.00 each; an Ownership closed in the second year → 3,000.00 and 6,000.00;
  - **a superseded statement:** a statement with a dated withdrawal and an undated one, classified; a corrected statement confirmed with `supersedes`; the old classifications stop counting, the new withdrawals read `NEEDS_REVIEW` with `PREDECESSOR_CLASSIFIED`, and the year's list holds only the new ones. **Counter-check:** the year's list never holds a cost line, and the `WEG_RESERVE_CONTRIBUTION` splits stay `NOT_RELEVANT`;
  - **Realm isolation** on the three new routes, on the list's new items, and on create with a statement, an assessment or an Acquisition of another Realm (`404`).

### As implemented (VC-7-03)

- **Code:** the rules `DE_WEG_SPENDING@1`, `DE_82B_DISTRIBUTION@1`, `DE_ANSCHAFFUNGSNAHE@1` (`domains/taxation/rules/`); the WEG sources (`weg-sources.ts`), the § 82b parts (`distribution-82b.ts`), the check (`anschaffungsnahe.ts`) and their effects on a meaning (`treatment-effects.ts`), all in integer cents (`cents.ts`); `PostgresTaxClassificationRepository` with `tax-property-context.ts` for what the reads load around a PropertyReference; migration `0047_tax_weg_spending`. Tests: `weg-spending.test.ts`, `tax-weg-repository.test.ts`, `tax-weg-guards.test.ts`, `tax-weg.e2e.test.ts`, and the §58B blocks of `api/tax-classifications.test.ts` and `api/weg-annual-statements.test.ts`.
- **Open questions:** the proposals of 1–8, 10 and 11 are implemented as written (5, 7 and 8 confirmed in review). **9:** no `performedOn` (deferred as a VERIFY point for A2, see open question 9); the edge flags stay as specified, and the strip after the window was added. **12:** maintenance paid from the Hausgeld stays excluded, flagged `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`.
- **The strip after the window's end was added on the owner's request:** sources dated from the day after the window's end to 90 days after it, with the summed sources' filter plus the unclassified ones, are listed in `excluded` (`reason: "AFTER_WINDOW_NEAR_EDGE"`, `DATE_IS_BOOKING_DATE` with `edge: "END"`), never summed, and keep the result `NOT_FINAL` (`DATES_NEAR_WINDOW_EDGE`). The reads load the sources of every window and its strip. Each `excluded` entry carries its `reason` (`ANNUALLY_RECURRING` or `AFTER_WINDOW_NEAR_EDGE`); in `sources` and `unclassified` it is `null`.
- **The end of ownership, clarified in the review of the VC-7-04 spec:** the fold follows the **tenure** of §58C/§58B (the continuous run of `VALID` Ownerships of the same Party on the PropertyReference, whatever the share): an ownership change such as 1/2 → 1/1 the next day folds nothing; `DISTRIBUTION_ENDED` only when every owner's tenure ends, `OWNERSHIP_PARTLY_ENDED` when only some do (`continuousOwners` in `distribution-82b.ts`).
- **Decisions where §58B leaves room:**
  - **The day count of the edges:** a source is within 90 days of an edge when it lies 0–90 days from it (the transfer day is day 0); day 90 is flagged, day 91 not. The strip after the window is day 1–90 after its end.
  - **Order of checks:** `taxYear` on a withdrawal with its own date is the `400 NOT_SUPPORTED` the spec names, but needs the source: it comes right after the source `404`, before `SOURCE_NOT_COUNTED`. For a split, `WEG_SPENDING_ONLY_FOR_WEG_SOURCES` comes before the category's hard rules (both `TREATMENT_NOT_ALLOWED`). For a reserve line `NOT_A_WITHDRAWAL` is decided before the statement's status.
  - **`anschaffungsnaheAcquisitionId` on an Acquisition whose transfer date precedes `DE_ANSCHAFFUNGSNAHE@1`:** `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` with `reason = "NO_APPLICABLE_RULE"` (a fourth reason; the guard of 0047 checks the window literally and not the rule's start).
  - **`NOT_COMPUTABLE` with `NO_APPLICABLE_RULE`:** without a rule there is no window, so `window` is `null` and the lists are empty; `basis` is shown where an allocation exists, `null` without one. `affectedYears` is `[]` for `NOT_ABOVE_THRESHOLD`.
  - **`threshold`** is shown as `{ amount, currency }` with up to four decimals (trailing zeros beyond the cents dropped), since Money has two; `amountUsed` is given for every entry, signed; `VAT_NOT_SEPARATED` only on a summed one. `NOT_FINAL.details` carries `reasons` and, with `GROSS_AMOUNTS`, the `note`; `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` is also a flag of its own with `details.statementIds`.
  - **The check's flags on a meaning:** a split's or WEG source's meaning carries, from every computable check (not `NOT_COMPUTABLE`, not `CANCELLED`) that sums it, `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN`, `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` and `VAT_NOT_SEPARATED` (each with `details.acquisitionId`); `DATE_IS_BOOKING_DATE` stays the check's own. `suggestion.final` is true only when every check above is final.
  - **The list:** a split keeps §55's order within a date (Transaction, position); deposits by closing date and id; withdrawals and uses by `sourceId`, `sourcePosition`. A use whose classification no longer matches (`USE_CHANGED`) is still listed (its source counts), with `counts: false`, as §58A lists a deposit closed again. A § 82b source of an earlier year is listed only while it counts.
  - **A use dropped by `PUT …/uses`:** its classification's §57 confirmation answers `SOURCE_NOT_COUNTED` with `notCountedReason: "USE_REMOVED"`.
  - **`WEG_SPENDING_POSSIBLY_TWICE`:** one flag per matching other source; only counting withdrawals and uses take part.
  - **`date` on a reserve line** is optional in the domain type and absent from the stored `jsonb` when `null`, so statements stored before keep their content key and replay fingerprint.
  - **The single split and deposit meanings** carry `sourcePosition: null` too, so they equal the list item but for `yearAmount`.
  - **The phase acceptance tests** of Phase 2 and Phase 6 leave out the two WEG tax-meaning routes and the check route: they belong to VC-7-03's tests.
  - **Earlier `down` tests** (0042, 0044, 0045, 0046, and the WEG ones) now run 0047's `down` first.

### Open questions for review

1. **The date of a withdrawal.** §50's reserve lines carry no date (0042 stores them as `jsonb` without one), though P7-D5 speaks of a withdrawal "without its own date". **Proposal:** an optional `date` on lines of kind `WITHDRAWAL`, entered while `DRAFT` (above). A confirmed statement keeps the assumed date. For an undated withdrawal, `taxYear` may choose another calendar year the period touches.
2. **Naming a jsonb element.** Withdrawals and uses are elements, not rows, so `sourceId` alone cannot name them. **Proposal:** `sourceId` + `sourcePosition`, with the use's date and unit share stored, as §58A's deposit stores its closing. The alternative, a table of uses (and of reserve lines), would rewrite VC-6-03 and VC-6-05 for no gain in the tax result.
3. **The successor's withdrawals.** **Proposal:** never carried over (a corrected statement may print other withdrawals); `PREDECESSOR_CLASSIFIED` asks the user to classify again. An automatic copy by position would be convenient, but silent.
4. **The same spending twice** (a Sonderumlage paid into the reserve and withdrawn from it, and also recorded as a use). **Proposal:** the informative flag `WEG_SPENDING_POSSIBLY_TWICE` on equal unit shares in one financial year; the user classifies one `NOT_RELEVANT`. DE never decides it.
5. **The building's acquisition cost.** §27.3 records the allocation "as entered" and does not say whether its total includes the acquisition costs. **Proposal:** the allocation gives the ratio, applied to price + `ACTIVE` costs without `FINANCING_RELATED` (A6), rounded once to the cent. The alternative is `buildingAmount` as entered, which understates the basis when the allocation split only the price. Phase 8's AfA basis should take the same answer.
6. **A partial acquisition.** **Proposal:** the sum × `acquiredShare`, since the price and costs are the share's. A buyer who already held another share keeps that share out of the measure.
7. **Following the suggestion without undoing it.** Once the user capitalises the summed sources, they would leave a sum of Erhaltungsaufwand, and the check would fall below 15 %. **Proposal:** `anschaffungsnaheAcquisitionId` (with `treatmentRule` `DE_ANSCHAFFUNGSNAHE@1`) marks a capitalisation on this check and keeps the source in the sum. The plan does not name this field.
8. **A default meaning above 15 %.** **Proposal:** it keeps its treatment (`DEDUCTIBLE`, `SUGGESTED`) with the flag and `suggestion`, so DE changes nothing; VC-7-04 sums the treatment shown and flags the year. The alternative, a derived `CAPITALIZED` for unconfirmed defaults, would change figures without a person.
9. **Dates and legal edges to verify** (`verification-checklist.md` A2, A5; the date measured is checklist [A2a](../../germany/verification-checklist.md#a-besteuerung-der-vermietung-taxationmd), open for the tax advisor in [`beratungsfragen.md`](../../germany/beratungsfragen.md) 1):
   - `effectiveFrom` 2004-01-01 for `DE_ANSCHAFFUNGSNAHE@1` (measures begun after 31.12.2003) and for `DE_82B_DISTRIBUTION@1` (§ 84 Abs. 4a EStDV);
   - the window by §§ 187, 188 BGB;
   - the date measured: the check takes the booking date, while the law measures the work carried out within the window (BMF 26.01.2026, BStBl I S. 272, Abschnitt III, Rn. 62–65 (ersetzt BMF 20.10.2017; Randnummern bestätigt 18.12.2026, `docs/germany/steuerrecherche-2026-12-18.md` S-B1)). The spec now flags sources near the edges (`DATE_IS_BOOKING_DATE`, `DATES_NEAR_WINDOW_EDGE`). **Proposal:** an optional `performedOn` on a classification of `MAINTENANCE` or `WEG_SPENDING` (within ±3 years of the source's date), which the check uses instead of the booking date and which clears the flag.
   - **Decision (owner, VC-7-03): `performedOn` is deferred**, a VERIFY point for A2: the semantics of measures begun in the window and finished after it, and how that relates to the start of the § 82b distribution, are for the tax advisor. Until then the edge flags and the strip after the window's end keep such results `NOT_FINAL`.
10. **§ 82b when only a co-owner sells.** **Proposal:** the property's parts stay; VC-7-04 folds that owner's rest into the year their Ownership ends, per owner (P7-D7). The flag `OWNERSHIP_PARTLY_ENDED` marks the case here. VC-7-04's rule: §58C "Per owner" (and its open question 6).
11. **`NOT_FINAL` beyond gross amounts.** The plan names the gross amounts only. **Proposal:** also `UNCLASSIFIED_SOURCES`, `WINDOW_OPEN`, `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` and `DATES_NEAR_WINDOW_EDGE`, since each can change the result just as well.
12. **Maintenance paid from the Hausgeld** — **answered by the tax review (question 16) and specified in §58M; dated by the performance, not the period; implemented by VC-X-27 (migration 0068).** (Review on #167; checklist [A2b](../../germany/verification-checklist.md#a-besteuerung-der-vermietung-taxationmd), open for the tax advisor in [`beratungsfragen.md`](../../germany/beratungsfragen.md) 1). VC-7-03 excludes it and says so (`WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`). **Proposal for later** (VC-7-04 or a follow-up): read the maintenance cost lines (§50's category) of each `CONFIRMED`, current statement whose period overlaps the window, times the unit's share, as a fifth source of the check only, dated at the end of the statement's period (or pro rata by days in the window). The view still never adds them (the Hausgeld paid already holds them), so this cannot count anything twice.

### Amendment: one § 82b period per object and payment year (VC-X-113, implemented: no migration)

**Status:** specified and **decided** (Entscheidung des Projektinhabers, 2026-12-21: the open question as proposed; "Decided" at the end of this amendment); **implemented** (#548, pull request 6 of the order in `owner-decisions.md` §9; "As implemented (VC-X-113)" at the end). No calculation changes, and no rule version is affected.

**The decided basis (verbatim; Entscheidung des Projektinhabers, 2026-12-18, decision file on the tax research, S-E4):** „**E4 „Trifft nicht zu“ (freie Wahl je Maßnahme):** ein Verteilungszeitraum je Objekt und Zahlungsjahr; Miteigentümer einheitlich; Wahl fortführen; bei Verkauf des gesamten Anteils dessen Rest im Verkaufsjahr. DE erlaubt `distributionYears` je Klassifikation. **Entscheidung:** kein Verbot; neuer informativer Hinweis `DISTRIBUTION_82B_PERIOD_DIFFERS` in der Steuerjahresansicht, wenn zwei § 82b-Wahlen desselben Objekts und Zahlungsjahrs verschiedene Zeiträume haben („Je Objekt und Zahlungsjahr ein Zeitraum; Wahl prüfen“). Backlog-Zeile, Spec §58B/§55, dann Code.“

**As the code stands (main `c8688bf`):** a classification of a source as § 82b Erhaltungsaufwand carries its own `distributionYears` (2–5, above). `distributionOf` (`domains/taxation/treatment-effects.ts`) computes the parts of each source separately, called once per source by `withEffects` (`infrastructure/postgres/tax-property-context.ts`), and `foldPerOwner` (defined in `domains/taxation/tax-year-shares.ts`, called by `deriveItem` in `domains/taxation/tax-year-items.ts`) places them in the view. Every source type that may elect § 82b (a TransactionSplit, a WEG reserve withdrawal, a Sonderumlage use; above, "made per source") is an item of the view with its key `sourceType`, `sourceId`, `sourcePosition` and its distribution (`distributionOfItem`, `tax-year-items.ts`); `countingSplits` (`infrastructure/postgres/tax-source-facts.ts`) selects transaction splits only. One view is one PropertyReference (`TaxYearRead.propertyReferenceId`), and a source's first year is its tax year (`meaning.taxYear`, §58A). Nothing compares two elections.

**The rule (proposal):**

1. **The hint.** The view of PropertyReference P for year Y carries the year flag `DISTRIBUTION_82B_PERIOD_DIFFERS` when the § 82b sources of P whose first year is the same year F have **more than one** `distributionYears` among their current classifications. F is any year whose parts reach Y (F ≤ Y < F + the longest period). `details: { firstYear: F, periods: [{ distributionYears, sources: [{ sourceType, sourceId, sourcePosition }] }] }`: `periods` sorted by `distributionYears`, the `sources` of a period sorted by `sourceType`, then `sourceId`, then `sourcePosition` (`null` first), as the view's items are keyed. One flag per first year; a view with two such years carries two entries of the code.
2. **Informative.** The level is informative (`flagIsOpen` gives `false`, §58C): the year can still be `final`. The election stays the user's, and nothing is refused or recomputed (decided: „kein Verbot“).
3. **Text:** „Je Objekt und Zahlungsjahr ein Zeitraum; Wahl prüfen.“ The text keeps „Zahlungsjahr“ although the code compares the first year (decided, below): it addresses the user, and the first year is the year of outflow in the tax sense.
4. **Which sources count:** every counting § 82b source of P the view reads, whatever its type: the counting splits (§55 `countingSplits`) **and** the WEG reserve withdrawals and Sonderumlage uses of P's memberships (the items above), each with a current classification that is a § 82b distribution on a line (`distributionOfItem` not `null`), including the earlier years' sources the view reads (`listed: false`). The owner's decision speaks of „zwei § 82b-Wahlen desselben Objekts und Zahlungsjahrs“ without limiting the source type (review on #547, criterion 4).

**Edge cases (proposal):** a single source never raises it; two sources with the same period do not raise it; the same period on two objects is two views and never compared; a superseded classification does not count, its current successor does.

**Effect on clients and tests:** additive (a new informative year flag). ACC7 has no two § 82b elections of one first year, so its figures and flags stay. Tests: two sources of P with first year F and periods 3 and 5 raise the flag in each year from F to F + 4 with both periods; the same period twice raises nothing; one source per first year raises nothing; the flag is informative (`review.info`, the year can be `final`); another PropertyReference's source with another period raises nothing; two WEG sources (a reserve withdrawal and a Sonderumlage use) of P with first year F and periods 2 and 4 raise it with both source keys; a WEG source against a split of P, the same first year, periods 3 and 5, raises it with both keys; the sources' order in `details` follows the stated sort. **Mutations:** compare all years instead of one first year; compare across PropertyReferences; make the flag open; count a superseded classification; count splits only (leave the WEG sources out). Each must turn a test red.

**Migration:** none.

**Open question (decided as proposed, below):**

1. **"Payment year".** **Proposal:** the source's first year as the view uses it (its tax year, `meaning.taxYear`, §58A: the booking year, the 10-day rule or the classification's `taxYear`), so the hint compares exactly the periods that start together in the view. **Alternative:** the calendar year of the booking date; with the 10-day rule two payments of one year could then start in different view years and still be compared.

### Decided (Entscheidung des Projektinhabers, 2026-12-21)

**The decision (verbatim; Entscheidung des Projektinhabers, 2026-12-21, on #547):** „Alle fünf wie vorgeschlagen, mit einer Korrektur an meiner eigenen Vorgabe zur Antwortform.“ On this question: „**5. „Zahlungsjahr“:** das erste Jahr der Buchung, wie die Steuerjahresansicht es nach §58A bestimmt, also mit 10-Tage-Regel. Das ist das Abflussjahr im steuerlichen Sinn.“ And, without a further question: „bei VC-X-113 in Regel 1 den Satz „Je Objekt und Zahlungsjahr“ im Hinweistext beibehalten, auch wenn der Code das erste Jahr vergleicht (der Text richtet sich an den Nutzer)“.

- **Question 1: as proposed.** The payment year is the source's first year (`meaning.taxYear`, §58A, with the 10-day rule). The hint's text stays as in rule 3.

### As implemented (VC-X-113)

Code PR #548 (step 6 of the order in `owner-decisions.md` §9), after the owner's go in advance of 2026-12-21. No migration, no rule version, no calculation change.

1. **The flag:** `domains/taxation/distribution-period-flag.ts`, `distributionPeriodFlags(read.sources, year, propertyReferenceId)`, called by `buildTaxYearView` beside the other year flags. It groups the counting § 82b sources (`counts` and a `distribution`, so a current `DISTRIBUTED_82B` classification) by `distribution.firstYear` (the source's `taxYear`, the 10-day rule included) and raises one flag per first year F with more than one `distributionYears` and F ≤ year < F + the longest period, sorted by F.
2. **Every source type** (review on #547, criterion 4): splits and WEG reserve withdrawals and Sonderumlage uses alike, from the view's read, the earlier years' sources (`listed: false`) included; a deposit closing never has a distribution. `details.periods[]` sorted by `distributionYears`, each with `sources: [{ sourceType, sourceId, sourcePosition }]` sorted by type, then id, then position (`null` first).
3. **One object:** a source of another PropertyReference is skipped even if a read carried it, so no two objects are compared (a guard beside the per-PropertyReference read).
4. **Informative:** the code is in neither `OPEN_YEAR_FLAGS` nor `OPEN_ITEM_FLAGS`, so `flagIsOpen` gives `false`; `review.info` lists it and the year's review and `final` are as without it. The text „Je Objekt und Zahlungsjahr ein Zeitraum; Wahl prüfen.“ is the clients' (the cockpit shows none of these codes yet; no ui-guide change).
5. **Tests:** `distribution-period-flag.test.ts`: periods 3 and 5 from F = 2027 flagged in 2027–2031 and not in 2026 or 2032; the same period twice, one source per first year, a source not counting, another PropertyReference's source: nothing; a payment of 28 December moved to the next year by the 10-day rule meets that year's election (and does not when left in its booking year); WEG against WEG and WEG against a split with their full keys and the order; two first years in one view; an earlier year's source not listed counts; in the view the flag is in `review.info`, never open, `final` unchanged.
6. **Mutations, each turning a test red:** compare all years instead of one first year; compare across PropertyReferences; make the flag open; count splits only. "Count a superseded classification" has no place to apply: the read carries only the current classification of each source (§55), so a superseded one never reaches the function.

---

### Amendment of 2026-12-26: a capitalised source in the window without a link (VC-X-138, #619, implemented: migration 0090)

**Status:** implemented (VC-X-138, migration 0090; „As implemented (VC-X-138)“ below). **Amended by VC-X-138 Part 2: implemented** (Entscheidung des Projektinhabers, 2026-12-28; migration 0093; „As implemented (VC-X-138 Teil 2)“ at the end of that amendment) (the Boolean `anschaffungsnaheExtension` replaced by `anschaffungsnaheTreatment`; „Amendment of 2026-12-27: the anschaffungsnahe treatment of a source“ below). Decided (Entscheidung des Projektinhabers, 2026-12-27, below): questions 1–5 as proposed, the course (upper bound, `NOT_COMPUTABLE` with `CAPITALIZED_NOT_LINKED`, `NOT_FINAL`) as described. `DE_ANSCHAFFUNGSNAHE@1` changes in place with a change note and a new pin (before the freeze point). The question to the tax advisor (Katalog G2, `beratungsfragen.md` §14) runs in parallel; its answer can change the two-way split, not the rebuild. Start go for the code PR after this spec is merged; Steuern code PR 3 (the 15 % check in the cockpit, §58C Amendment of 2026-12-25) follows it.

**What it amends:** the summed sources of the anschaffungsnahe check (above, „The anschaffungsnahe check“): the sentence „A `CAPITALIZED` source without it is Herstellungskosten of its own (an extension, § 255 HGB) and is not summed (taxation.md §6).“ no longer holds without a person's decision. Also the check's DTO (a new list), its `NOT_FINAL` reasons and its `NOT_COMPUTABLE` reasons, and the classification's fields (open question 3).

**Unchanged guarantees:**
- The check never changes a classification. It suggests, and a person decides (§58B, P7-D6).
- A source capitalised on this check (`anschaffungsnaheAcquisitionId` this Acquisition) is summed as today. A source capitalised on another Acquisition is that check's („only once“, §58B, VC-X-56) and stays skipped here.
- Annually recurring work, `UNCLASSIFIED` sources, the search range, the outer bound and the strip after the window (§59F, §58B) are as today.
- The threshold, the basis (§59A, §59D) and the bounds logic („only the bounds decide“, §59F) are unchanged.
- WEG statement cost lines are unchanged: a cost line `MAINTENANCE`/`CAPITALIZED` without `anschaffungsnaheAcquisitionId` is refused today (`REQUIRED`, VC-X-56), so it can never be such a source.
- No figure in the Werbungskosten or the AfA basis moves by this amendment. Only the check's lists, bounds, status and `final` change.

#### The decided basis (verbatim)

Anweisung des Projektinhabers, 2026-12-26, B4:

> B4. #619 15-%-Prüfung. Vorgaben: Eine CAPITALIZED-Ausgabe im Dreijahresfenster ohne Verknüpfung erscheint in der Prüfung als „unbestimmt“ und hält das Ergebnis offen (final false), bis der Nutzer sie als Erweiterung (zählt nicht) oder als zählend einordnet. Standardhebung zählt (BFH IX R 25/14; Recherche 2026-12-13). Frage an den Steuerberater in beratungsfragen.md. Steuern-Code-PR 3 wartet auf diese Spec.

#### As the code stands (main 8d930aa; paths relative to `services/de-backend/src/`)

- `domains/taxation/anschaffungsnahe.ts`, `checkAnschaffungsnahe`: `summedSource(s)` is true for an Erhaltung line (`taxCategories` of the rule: `MAINTENANCE`, `WEG_SPENDING`) that is not annually recurring and whose treatment is in `countedTreatments` (`DEDUCTIBLE`, `DISTRIBUTED_82B`) or is `CAPITALIZED` with `anschaffungsnaheAcquisitionId` this Acquisition. Every other classified source falls into `else if (!summedSource(s)) continue;`: it is in no list, no bound and no reason.
- The rule `DE_ANSCHAFFUNGSNAHE@1` (`domains/taxation/rules/de-anschaffungsnahe.ts`) has no parameter for such a source; the skip is in the code.
- **Reproduced on main** (`domains/taxation/anschaffungsnahe-capitalized-unlinked.test.ts`, the issue's invented figures): threshold 29,700.00; a Standardhebung of 24,000.00 `MAINTENANCE`/`CAPITALIZED` without a link and painting of 10,000.00 `MAINTENANCE`/`DEDUCTIBLE`, both performed in April 2027, the window closed. Today: sum 10,000.00, `NOT_ABOVE_THRESHOLD`, `final: true`, the raise in no list. Linked to the Acquisition: 34,000.00, `ABOVE_THRESHOLD`. The expected outcome is edge case 1 below (in `unlinkedCapitalized` with `CAPITALIZED_NOT_LINKED`, `sum` 10,000.00 and `sumUpper` 34,000.00, `NOT_COMPUTABLE` with `CAPITALIZED_NOT_LINKED`, `final: false`), an `it.fails` until the code PR. Result: 2 passed, 1 expected fail.

#### The legal basis (research, not confirmed by a professional)

- § 6 Abs. 1 Nr. 1a Satz 1 EStG counts the Aufwendungen für Instandsetzungs- und Modernisierungsmaßnahmen within three years. Satz 2 excludes „Aufwendungen für Erweiterungen im Sinne des § 255 Abs. 2 Satz 1 HGB“ and annually usual Erhaltungsarbeiten.
- BFH 14.06.2016, IX R 25/14: the sum includes Schönheitsreparaturen and the costs of a Standardhebung. The project's research of 2026-12-13 (`docs/germany/recherche-2026-12-13.md`, the anschaffungsnahe item) reads it the same way. „Bestätigt durch“: Recherche.
- So a source the user capitalised **because** it raises the standard counts, and only an extension does not. DE cannot tell the two apart from `CAPITALIZED` alone. The question for the advisor is `beratungsfragen.md` §14.

#### The rule (proposal)

1. **Which sources.** A classified source (`origin` `CLASSIFICATION`) with a `taxCategory` of the rule's `taxCategories` (`MAINTENANCE`, `WEG_SPENDING`), `treatment` `CAPITALIZED`, no `anschaffungsnaheAcquisitionId`, not annually recurring, and no extension marker (rule 4). It is placed by its dates as a summed source is (§59F): performed in the window, undated in the search range, or undated beyond it within the outer bound.
2. **Listed, „unbestimmt“.** The check lists it in a new list `unlinkedCapitalized` (DTO, additive), each entry as the other lists' entries with `reason: "CAPITALIZED_NOT_LINKED"`. It is a list of its own rather than `undetermined` with a new reason because the two are resolved differently: an undated source by a performance date (§59F), this one by a classification (rule 4). The cockpit shows the list under „Unbestimmt“; its texts are Steuern code PR 3's and need the owner's go on `ui-guide.md` there.
3. **In the upper bound only.** Its amount (net, else gross, as `used`) enters `sumUpper`, never `sum`. With §59F's bounds:
   - the lower bound above the threshold: `ABOVE_THRESHOLD`, as today;
   - the upper bound not above: `NOT_ABOVE_THRESHOLD`;
   - in between: `NOT_COMPUTABLE` with the new reason `CAPITALIZED_NOT_LINKED`, when no undated source or unclassified cost holds the gap open as well. Otherwise the existing reason keeps its place, and `CAPITALIZED_NOT_LINKED` follows it in the order.
4. **Classifying it.** The user either links it to the Acquisition (`anschaffungsnaheAcquisitionId`, as today; it then counts) or marks it as an extension (open question 3; it then counts nowhere in the check, as today's skip). Either is a new classification that supersedes the current one (§56).
5. **Holds the result open.** While one exists, the check is `NOT_FINAL` with the new reason `CAPITALIZED_NOT_LINKED`, **for every status**, including `NOT_ABOVE_THRESHOLD` by the upper bound. Through the check's `final`, the tax-year view's years in `affectedYears` are not final either (§58C, as for every other reason).
6. **The rule version.** A new parameter of `DE_ANSCHAFFUNGSNAHE@1`, `unlinkedCapitalized: "LISTED_UPPER_BOUND_NOT_FINAL"`, with a change note in `source`; the pinned hash in `frozen-rules.test.ts` is updated with a comment and the hash before (open question 4).

#### Edge cases (proposal)

1. **The issue's example:** 10,000.00 in `sum`, 34,000.00 in `sumUpper`; threshold 29,700.00, so in between: `NOT_COMPUTABLE`, `CAPITALIZED_NOT_LINKED`, `final: false`, the raise in `unlinkedCapitalized`.
2. **Small enough not to matter:** painting 10,000.00 and an unlinked raise of 5,000.00: `sumUpper` 15,000.00, `NOT_ABOVE_THRESHOLD`, but `final: false` with `CAPITALIZED_NOT_LINKED` (rule 5; the owner's „hält das Ergebnis offen“). Alternative in open question 2.
3. **Already above without it:** summed sources of 30,000.00 and an unlinked raise: `ABOVE_THRESHOLD`, `final: false`. The suggestion `CAPITALIZED` of §58B goes to the summed sources as today; the unlinked one is already `CAPITALIZED` and gets no suggestion.
4. **Linked afterwards:** it moves into `sources` and `sum`; `CAPITALIZED_NOT_LINKED` disappears if it was the last one.
5. **Marked as an extension afterwards:** in no list and no bound, as today's skip; the reason disappears if it was the last one.
6. **Capitalised on another Acquisition** of the same PropertyReference: skipped here as today („only once“).
7. **Outside the outer bound**, or performed wholly outside the window and dated outside the search range: not listed, as a summed source would not be.
8. **Another `taxCategory`** with `CAPITALIZED` (for example `OTHER_EXPENSE`): not read, as today (open question 1).
9. **The window still open** (`WINDOW_OPEN`): both reasons stand side by side.
10. **A refund** (`INFLOW`) of such a source: placed and signed as a summed source's refund is (`used`).

#### Effect on existing clients and tests

- The DTO gains `unlinkedCapitalized` (additive) and the reason values `CAPITALIZED_NOT_LINKED` in `NOT_FINAL.details.reasons` and in `notComputableReason`. A client that lists the reasons shows a new one.
- A check that was `final` with such a source becomes `NOT_FINAL` or `NOT_COMPUTABLE`. Existing tests with a `CAPITALIZED` source without a link in the window are reviewed and their expectations changed explicitly in the code PR (none of ACC7's figures is expected to move; the code PR states it).
- The cockpit shows the new list and reason only from Steuern code PR 3 on; before, the year is just „nicht final“.

#### Tests the implementation needs

- The reproduction turns from `it.fails` into `it`; the edge cases 1–10 each as a unit test of `checkAnschaffungsnahe`.
- Rule 4 through the API: a create with `anschaffungsnaheAcquisitionId` and one with the extension marker each clear the list, the reason, and (if last) `final: false`.
- The order of the `NOT_COMPUTABLE` reasons (rule 3) with an undated source and with an unclassified acquisition cost.
- `frozen-rules.test.ts`: the new pin with its comment and a counter-check that changing `unlinkedCapitalized` moves the hash.
- The extension marker (if a field): the schema test past the repository with its counter-check, and `down` then `up` (db-migration skill).

#### Mutations (each alone must turn a test red)

1. The source in `sum` instead of `sumUpper` only.
2. The source not listed in `unlinkedCapitalized`.
3. `CAPITALIZED_NOT_LINKED` left out of the reasons when the status is `NOT_ABOVE_THRESHOLD`.
4. The extension marker ignored (the source stays listed after it).
5. A source capitalised on another Acquisition listed here.

#### Migration

The extension marker needs a column of `tax_classification` and its guard (only with `CAPITALIZED`, `MAINTENANCE` or `WEG_SPENDING`, and never with `anschaffungsnaheAcquisitionId`): the next free number at implementation. None if open question 3 is decided as alternative (b).

#### Release note

„Die 15-%-Prüfung zeigt Herstellungskosten im Dreijahresfenster, die nicht mit dem Erwerb verknüpft sind, als unbestimmt. Das Ergebnis bleibt offen, bis jede davon mit dem Erwerb verknüpft oder als Erweiterung eingeordnet ist.“

#### Open questions (for the owner)

1. **Which categories.** **Proposal:** only the rule's `taxCategories` (`MAINTENANCE`, `WEG_SPENDING`), the only ones that can carry `anschaffungsnaheAcquisitionId` today. **Alternatives:** (a) every expense line with `CAPITALIZED` (`isExpenseLine`), so a raise filed under `OTHER_EXPENSE` is caught too; the link would then have to be allowed on those lines as well (a further change of §58B's field rules).
2. **A small unlinked source.** **Proposal:** it holds the result open even when the upper bound stays below the threshold (rule 5), as the instruction says. **Alternatives:** (a) only when the upper bound would be above (`NOT_FINAL` only then): fewer open years, but a person never looked at the source; (b) only listed, never `NOT_FINAL`.
3. **How the user says „Erweiterung“.** **Proposal:** a new optional field of the classification, `anschaffungsnaheExtension: true` (only with `CAPITALIZED`, `MAINTENANCE` or `WEG_SPENDING`, never with `anschaffungsnaheAcquisitionId`; `400 NOT_ALLOWED_WITH_TREATMENT` otherwise), stored, audited in `TAX_CLASSIFIED`, with a migration. **Alternatives:** (a) a value of a new field `anschaffungsnaheDecision` (`COUNTS` / `EXTENSION`), with `COUNTS` requiring the link; (b) no new field: an extension is classified with another `taxCategory` (for example `OTHER_EXPENSE`/`CAPITALIZED`), no migration, but the category is then used for a meaning it does not name, and alternative 1 (a) would catch it again.
4. **Rule version.** **Proposal:** in place on `DE_ANSCHAFFUNGSNAHE@1` with a change note and the pin updated (before the freeze point, as VC-X-27, VC-X-38 Part 2 and VC-X-56 did). **Alternative:** `@2` from a date; then checks of earlier transfers would keep today's skip, which the instruction does not want.
5. **Existing classifications.** **Proposal:** none is changed; a source already `CAPITALIZED` without a link is listed from the code PR on and waits for the user. **Alternative:** a one-time list in the release note of the affected checks (no data change).

#### Decided (Entscheidung des Projektinhabers, 2026-12-27)

„== #638 (B4, CAPITALIZED ohne Verknüpfung, VC-X-138): alle fünf wie vorgeschlagen ==
1. Nur MAINTENANCE und WEG_SPENDING.
2. Eine unverknüpfte Ausgabe im Fenster hält das Ergebnis offen, auch wenn sie die Grenze nicht erreichen kann.
3. Neues Feld anschaffungsnaheExtension: true mit Migration.
4. DE_ANSCHAFFUNGSNAHE@1 an Ort und Stelle mit Änderungsnotiz und neuem Pin (vor dem Einfrierpunkt).
5. Keine bestehende Einordnung wird geändert; Betroffene erscheinen ab dem Code-PR in der Liste.
Ablauf (obere Schranke, NOT_COMPUTABLE mit CAPITALIZED_NOT_LINKED, NOT_FINAL) wie beschrieben. Die Frage an die Kanzlei (Katalog G2) läuft parallel; ihre Antwort kann die Zweiteilung ändern, nicht den Umbau.“

Questions 1–5 as proposed, and rules 1–6 as specified above. „Steuern-Code-PR 3 nach B4.“ (same decision): the cockpit's 15 % check follows the code PR of this amendment. Nothing here is confirmed by a professional: the result stays `NOT_FINAL` and the question to the advisor stays open (`beratungsfragen.md` §14).

#### As implemented (VC-X-138)

1. **The rule.** `DE_ANSCHAFFUNGSNAHE@1` (`domains/taxation/rules/de-anschaffungsnahe.ts`) gains `unlinkedCapitalized: "LISTED_UPPER_BOUND_NOT_FINAL"` and the change note in `source`, in place (question 4). The pin in `infrastructure/hashing/frozen-rules.test.ts` moves from `0152f9a9…5c47` to `b59b3661…12c3`, with its comment; the counter-check recomputes the hash before (without the parameter and the note) and shows that another value, or none, moves it. Without the parameter the check skips such a source as before (a unit test with a copy of the rule).
2. **The check** (`domains/taxation/anschaffungsnahe.ts`): a source is unlinked when it is classified on an Erhaltung line of the rule, `CAPITALIZED`, not annually recurring, without `anschaffungsnaheAcquisitionId` and without the marker (rule 1, question 1). It is placed by its dates as a summed source: performed in the window, its part in the window; undated in the search range, the whole amount; undated beyond it within the outer bound, listed without a bound; performed outside the window and dated in the search range, `excluded` with `PERFORMED_OUTSIDE_WINDOW`, as a summed source. Its bounds are `lower` = min(0, lower) and `upper` = max(0, upper), so an outflow enters the upper bound only and a refund the lower bound only (rule 3, edge case 10).
3. **The list** `unlinkedCapitalized` (DTO in `api/tax-meanings.ts`, additive): each entry as the other lists' entries, `reason: "CAPITALIZED_NOT_LINKED"`, `suggestedTreatment: null`, no flag of the check (edge case 3).
4. **The reasons.** `notComputableReason` is taken from the bounds with the unlinked sources; when that is `PERFORMANCE_IN_WINDOW_UNKNOWN` and an unlinked source exists, the reason the summed sources alone would give is kept, and `CAPITALIZED_NOT_LINKED` only when they alone decide (rule 3). `datesOpen` reads the summed sources only. `CAPITALIZED_NOT_LINKED` is the last of the `NOT_COMPUTABLE` reasons and the last `NOT_FINAL` reason, pushed for every status while the list is not empty (rule 5).
5. **The marker** (question 3): `anschaffungsnaheExtension` (optional boolean) on the create of a classification. `400 NOT_ALLOWED_WITH_TREATMENT` at `anschaffungsnaheExtension` unless `treatment` is `CAPITALIZED` on `MAINTENANCE` or `WEG_SPENDING` without `anschaffungsnaheAcquisitionId`; on a WEG statement cost line always (its `CAPITALIZED` carries the link). Stored, in the `Idempotency-Key` fingerprint only when set, in `TAX_CLASSIFIED` only when set, and in the classification's DTO as `anschaffungsnaheExtension: true` only when set (so every other classification keeps its shape).
6. **Migration 0090** (`0090_anschaffungsnahe_extension`): `tax_classification.anschaffungsnahe_extension` (`boolean NOT NULL DEFAULT false`), the CHECK `tax_classification_anschaffungsnahe_extension_fit` (only with `CAPITALIZED`, `MAINTENANCE` or `WEG_SPENDING`, never with the link), and 0083's frozen guard `tax_classification_weg_source_fixed()` with the column added. No backfill (question 5). `down` refuses while a row carries the marker, else restores 0083's guard and drops the CHECK and the column. The number: 0089 is VC-X-137's (#645); it was free on `main` at implementation.
7. **No figure moves.** The Werbungskosten, the AfA basis and the figures of ACC7/ACC8 are unchanged. Changed explicitly: `weg-spending.test.ts` („which are summed“) now lists its `CAPITALIZED` source without the link in `unlinkedCapitalized` with `CAPITALIZED_NOT_LINKED`; **ACC8 updated explicitly**: its capitalised item of 2027-12-30 (Herstellungskosten of its own, not linked to the check) is classified with `anschaffungsnaheExtension: true`, since unmarked it would hold the check open; the records of `query-parameters-unchanged` (`/tax-rules`: the new parameter and note) and `error-answers-unchanged` (the new body field) were written again, each differing only there.
8. **Tests:** `domains/taxation/anschaffungsnahe-capitalized-unlinked.test.ts` (the reproduction turned into `it`, edge cases 1–10, the order of the reasons, the rule without the parameter); `anschaffungsnahe-unlinked.e2e.test.ts` (over HTTP: the issue's figures, the field rules, the marker and the link each clear the list, stored and audited); `infrastructure/postgres/anschaffungsnahe-extension-schema.test.ts` (through the repository; the CHECK past it with the counter-check; the frozen field both ways; `down` refused; `down` then `up`); `frozen-rules.test.ts`. Mutations 1–5 each turned a domain test red; the CHECK widened and the guard without the column each turned the schema test red.
9. **Not built here:** the cockpit's list and texts (Steuern code PR 3, with the owner's go on `ui-guide.md`). The question to the advisor (`beratungsfragen.md` §14) stays open; nothing here is confirmed by a professional.

### Amendment of 2026-12-27: the anschaffungsnahe treatment of a source (VC-X-138 Part 2, implemented: migration 0093)

**Status:** decided and **implemented** (migration 0093; „As implemented (VC-X-138 Teil 2)“ at the end of this amendment) (Entscheidung des Projektinhabers, 2026-12-28, below): questions 1, 3–8 and 10 as proposed; question 2 with a deviation (an immediately deductible expense may be `EXCLUDED` with `LATER_DAMAGE` or `NOT_BUILDING_WORK` and evidence); question 9 with the go for the texts of `ui-guide.md` §6.11. Spec go: Entscheidung des Projektinhabers, 2026-12-27, Abend, Punkt 7 (below). Start go for the code PR with the merge of this spec, after the code PRs of G1, G7 and G4. The rule, edge cases, tests and mutations below are as decided. Nothing here is confirmed by a professional beyond what `beratungsfragen.md` §14 records.

**What it amends:** the Amendment of 2026-12-26 above (VC-X-138): its rule 4 (how a person classes an unlinked `CAPITALIZED` source), its open question 3 as decided („Neues Feld anschaffungsnaheExtension: true mit Migration“) and its „As implemented“ items 5 and 6. The Boolean `anschaffungsnaheExtension` is replaced by `anschaffungsnaheTreatment` with three values, `EXCLUDED` with a required reason.

**Unchanged guarantees:**
- The check never changes a classification. It suggests, and a person decides (§58B, P7-D6). A new treatment is a new classification that supersedes the current one (§56).
- Rules 1–3 and 5 of the Amendment of 2026-12-26 (which sources, the list `unlinkedCapitalized`, the upper bound only, `NOT_FINAL` with `CAPITALIZED_NOT_LINKED` for every status) hold for a capitalised source whose treatment is `OPEN`.
- An immediately deductible source without the field is summed as today; only an `EXCLUDED` one with evidence leaves the sum (rule 2, decided question 2).
- „Only once“ (§58B, VC-X-56): a source capitalised on another Acquisition is that check's. WEG statement cost lines are unchanged (open question 2).
- The threshold, the basis (§59A, §59D), the bounds (§59F), the window and its edge flag (S-B1a of 2026-12-18) are unchanged. No figure in the Werbungskosten or the AfA basis moves; only the check's lists, bounds, status and `final`. The check's sums change only where a person sets `EXCLUDED` on a deductible source; that is the rule's purpose (decided question 2).
- No stored AuditRecord is rewritten (open question 6).

#### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-27 (Abend), Punkt 7:

> == 7. Folge aus #647 (VC-X-138, G2c) ==
> Mein Punkt 1 von heute Vormittag gilt als Folge-Spec „VC-X-138 Teil 2“: Ersatz des Booleans anschaffungsnaheExtension durch anschaffungsnaheTreatment mit COUNTS, EXCLUDED (Pflichtgrund EXTENSION, ANNUAL_MAINTENANCE, LATER_DAMAGE, NOT_BUILDING_WORK) und OPEN; Migration von 0090 (true → EXCLUDED/EXTENSION); Fensterende einschließlich, genau 15 % löst nichts aus, Erstattungen mindern die Summe (oder eigene Frage, falls DE sie nicht kennt). Spec-Go hiermit, nach den Code-PRs zu G1, G7 und G4. Der §6.11-Text zu CAPITALIZED_NOT_LINKED wird dort mit eigenem Go angepasst.

Its legal basis is the tax research of 2026-12-27, G2c (`docs/germany/steuerrecherche-2026-12-27.md`; orally confirmed by the tax advisor to the document with checksum `e2fa3171…a32e95`, according to the project owner on 2026-12-27; `beratungsfragen.md` §14): the states „zählt“, „zählt nicht“ and „offen“ suffice when the reason is recorded and, for a mixed invoice, the partial amounts (open question 8).

#### As the code stands (main 357e63d; paths relative to `services/de-backend/src/`)

- **The marker.** `api/tax-classifications.ts`: `anschaffungsnaheExtension` (optional boolean), `400 NOT_ALLOWED_WITH_TREATMENT` unless `treatment` `CAPITALIZED` on `MAINTENANCE` or `WEG_SPENDING` without `anschaffungsnaheAcquisitionId`, and on a WEG statement cost line always (`NOT_FOR_COST_LINES`). Stored in `tax_classification.anschaffungsnahe_extension` (`boolean NOT NULL DEFAULT false`, migration 0090, CHECK `tax_classification_anschaffungsnahe_extension_fit`, frozen by `tax_classification_weg_source_fixed()`), in `TAX_CLASSIFIED` and the DTO only when set, and in the `Idempotency-Key` fingerprint as `{ vcx138: true }` only when set (`domains/taxation/tax-classification.ts`, `classificationFingerprint`).
- **The check.** `domains/taxation/anschaffungsnahe.ts`: `summedSource` (an Erhaltung line of the rule, not annually recurring, `DEDUCTIBLE`/`DISTRIBUTED_82B`, or `CAPITALIZED` with the link to this Acquisition) and `unlinkedSource` (`CAPITALIZED`, no link, no marker). A marked source falls to `continue`: in no list, no bound, no reason.
- **The window end is inclusive already:** `anschaffungsnaheWindow` gives `until` = the transfer date plus `windowYears × 12` months (29 February → 28 February), and `within` compares with `<=`. A transfer „zum TT.MM., 0:00 Uhr“ is covered by the flag `PERFORMANCE_STRADDLES_WINDOW` at the edge, as decided after S-B1a (steuerrecherche-2026-12-18). This amendment does not move the window; it adds the tests below.
- **Exactly 15 % triggers nothing already:** `aboveOf` is `sum × n × 100 > basis × percent × d` (strict), so `sum` equal to the threshold is `NOT_ABOVE_THRESHOLD`. Tests below.
- **Refunds reduce the sum already:** `used` is negative for a source of direction `INFLOW` (a refund split with its own classification); a summed refund lowers `sum` and `sumUpper`, an unlinked one enters the lower bound only (Amendment of 2026-12-26, edge case 10). DE knows refunds as sources of their own but **does not pair a refund with its expense**: each carries its own classification. So the second half of the owner's sentence applies (open question 5).
- **Annually recurring work** has its own field already, `annuallyRecurring` (only on an Erhaltung line), listed in `excluded` with `ANNUALLY_RECURRING` (open question 3).

#### The rule (proposal)

1. **The field.** A classification takes `anschaffungsnaheTreatment`: `"COUNTS"`, `"EXCLUDED"` or `"OPEN"`, and with `EXCLUDED` the required `anschaffungsnaheExclusionReason`: `"EXTENSION"`, `"ANNUAL_MAINTENANCE"`, `"LATER_DAMAGE"` or `"NOT_BUILDING_WORK"` (`400 REQUIRED` without it; `400 NOT_ALLOWED_WITH_TREATMENT` with another value). `anschaffungsnaheExtension` is no longer accepted (`400 UNKNOWN_FIELD`, open question 7).
2. **Where it is allowed** (decided question 2, with the deviation):
   - on an Erhaltung line of the rule (`MAINTENANCE`, `WEG_SPENDING`) with `treatment` `CAPITALIZED` and without `anschaffungsnaheAcquisitionId`, as the marker today: all three values;
   - on such a line with `treatment` `DEDUCTIBLE`: **only** `EXCLUDED`, and **only** with `LATER_DAMAGE` or `NOT_BUILDING_WORK`. `COUNTS` or `OPEN` there is `400 NOT_ALLOWED_WITH_TREATMENT` at `anschaffungsnaheTreatment` (such an expense counts anyway); `EXTENSION` or `ANNUAL_MAINTENANCE` there is `400 NOT_ALLOWED_WITH_TREATMENT` at `anschaffungsnaheExclusionReason`. It needs at least one source reference (`sourceReferences`) as evidence, else `422 EXCLUSION_EVIDENCE_REQUIRED` („An exclusion of an immediately deductible expense needs a source reference as evidence.“, `details: {}`), after the pattern of `ITEMIZED_EVIDENCE_REQUIRED` (§58M Amendment, VC-X-56: an error of the domain, its answer in `api/error-answers/taxation.ts`, checked after the field rules and before §58B's checks with the Acquisition);
   - `DISTRIBUTED_82B` is not immediately deductible and takes the field nowhere (`400 NOT_ALLOWED_WITH_TREATMENT`); a WEG statement cost line never; elsewhere `400 NOT_ALLOWED_WITH_TREATMENT`;
   - the create does not check that the deductible source lies in a window: it names no Acquisition. Outside every window no check reads it, and the field changes nothing there (decided under standing authorization, below).
3. **What each value does in the check:**
   - `COUNTS` (decided question 4): it needs no link. A check holds the source when the source is placed in that check's window by its dates as a summed source is (§59F: performed in the window, or undated in the search range). When exactly one Acquisition's check of the same PropertyReference holds it, it is summed there as a linked one is (`sources`, `sum` and `sumUpper`). When the checks of several Acquisitions of the same PropertyReference hold it, it is summed in none of them („only once“): in each it stays open as an unlinked source is, listed in `unlinkedCapitalized` with `reason: "COUNTS_SEVERAL_ACQUISITIONS"`, in the upper bound only (never in `sum`), and holding the check `NOT_FINAL` with the reason `COUNTS_SEVERAL_ACQUISITIONS` for every status; between the bounds the check is `NOT_COMPUTABLE`, and `COUNTS_SEVERAL_ACQUISITIONS` follows `CAPITALIZED_NOT_LINKED` in the order of both reason lists. It is resolved by linking it to one Acquisition (`anschaffungsnaheAcquisitionId`, a new classification, §56); then that check sums it and the other checks skip it as capitalised on another Acquisition. The §6.11 text for `COUNTS_SEVERAL_ACQUISITIONS` is still missing and needs its own go of the owner with the cockpit PR for the field; until then the cockpit shows the reason not at all or only as its code. (Given since: Entscheidung des Projektinhabers, 2026-12-28, Punkt 2, in `ui-guide.md` §6.11; the cockpit shows it since the cockpit PR, „As implemented in the cockpit“ below.)
   - `EXCLUDED`: in no bound; listed in `excluded` with the reason `ANSCHAFFUNGSNAHE_EXCLUDED` and the stored `exclusionReason` (today a marked source is in no list). For a deductible source this takes it out of `sum` and `sumUpper`; its Werbungskosten are unchanged.
   - `OPEN`, or the field absent: as an unlinked source today (rules 1–3 and 5 of the Amendment of 2026-12-26).
4. **`ANNUAL_MAINTENANCE` and `annuallyRecurring`.** `ANNUAL_MAINTENANCE` is accepted only together with `annuallyRecurring: true` and only on a capitalised source (rule 2), so the two never say different things (decided question 3). The reverse holds too (decided under standing authorization, below): with `annuallyRecurring: true`, `COUNTS` and `OPEN` are `400 NOT_ALLOWED` at `anschaffungsnaheTreatment`, and `EXCLUDED` is accepted only with `ANNUAL_MAINTENANCE` (another reason `400 NOT_ALLOWED` at `anschaffungsnaheExclusionReason`). A recurring source stays excluded by §58B as documented (`excluded` with `ANNUALLY_RECURRING`); the field can never count it or hold it open. A recurring `DEDUCTIBLE` source takes the field not at all (rule 2 allows it only `LATER_DAMAGE` or `NOT_BUILDING_WORK`).
5. **Refunds.** A refund (`INFLOW`) is classified on its own and its treatment applies to it: `COUNTS` lowers `sum` and `sumUpper`, `EXCLUDED` is skipped, `OPEN` enters the lower bound only. DE does not check that a refund carries its expense's treatment (open question 5).
6. **The rule version** (open question 10): `DE_ANSCHAFFUNGSNAHE@1` in place: `unlinkedCapitalized` keeps its value, a new parameter `treatment: { values: ["COUNTS", "EXCLUDED", "OPEN"], exclusionReasons: ["EXTENSION", "ANNUAL_MAINTENANCE", "LATER_DAMAGE", "NOT_BUILDING_WORK"] }` and a change note in `source`; the pin in `frozen-rules.test.ts` moves with a comment and the hash before.
7. **The order of checks of a create:** the field rules (`400`, rules 1, 2 and 4); then `422 ITEMIZED_EVIDENCE_REQUIRED` and `422 EXCLUSION_EVIDENCE_REQUIRED`, in this order; then §58B's checks with the Acquisition as today; then `supersedes`.
8. **The DTO.** A classification shows `anschaffungsnaheTreatment` (and `anschaffungsnaheExclusionReason`) only when stored, so every other classification keeps its shape; `anschaffungsnaheExtension` disappears from it (open question 7). The check's entries are unchanged except the new `excluded` reason.

#### Edge cases (proposal)

Invented figures; threshold 29,700.00 (15 % of a building's acquisition cost of 198,000.00).

1. **Just below:** summed 29,698.50 (14.9992 %) and 29,680.20 (14.99 %): `NOT_ABOVE_THRESHOLD`, `final` by the other reasons.
2. **Exactly 15 %:** summed 29,700.00: `NOT_ABOVE_THRESHOLD` (strict „übersteigen“).
3. **Just above:** 29,700.01 (15.000005 %) and 29,719.80 (15.01 %): `ABOVE_THRESHOLD`.
4. **The window's last day:** transfer 2026-03-01, a source performed on 2029-03-01: in the window; performed on 2029-03-02: `PERFORMED_OUTSIDE_WINDOW`; performed 2029-02-20 to 2029-03-05: its part in the window and `PERFORMANCE_STRADDLES_WINDOW` with `edge: END`. A transfer on 2028-02-29: the window ends on 2031-02-28.
5. **`COUNTS` turns it:** the issue's figures (painting 10,000.00 summed, a raise of 24,000.00 unlinked): `OPEN` gives `NOT_COMPUTABLE` with `CAPITALIZED_NOT_LINKED`; `COUNTS` gives `ABOVE_THRESHOLD` at 34,000.00; `EXCLUDED`/`EXTENSION` gives `NOT_ABOVE_THRESHOLD` at 10,000.00 and the raise in `excluded`.
6. **A refund:** a counting expense of 31,000.00 and its counting refund of 2,000.00: `sum` 29,000.00, `NOT_ABOVE_THRESHOLD`. The refund `OPEN`: lower bound 29,000.00, upper bound 31,000.00, `NOT_COMPUTABLE` with `CAPITALIZED_NOT_LINKED`.
7. **`EXCLUDED` without a reason:** `400 REQUIRED` at `anschaffungsnaheExclusionReason`; a reason without `EXCLUDED`: `400 NOT_ALLOWED_WITH_TREATMENT`.
8. **`ANNUAL_MAINTENANCE` without `annuallyRecurring: true`:** `400 NOT_ALLOWED_WITH_TREATMENT` at `anschaffungsnaheExclusionReason`.
9. **The old field:** a body with `anschaffungsnaheExtension`: `400 UNKNOWN_FIELD` (open question 7).
10. **A replayed key** stored before the code PR with `anschaffungsnaheExtension: true`: replays with the same answer (open question 6).
11. **A migrated row:** a stored classification with the marker reads back as `EXCLUDED`/`EXTENSION`, and its check is unchanged except the source now listed in `excluded`.
12. **A storm damage booked `DEDUCTIBLE`:** summed 24,000.00 and a repair of later storm damage of 8,000.00 `MAINTENANCE`/`DEDUCTIBLE` in the window: without the field `sum` 32,000.00, `ABOVE_THRESHOLD`; `EXCLUDED`/`LATER_DAMAGE` with a source reference: `sum` 24,000.00, `NOT_ABOVE_THRESHOLD`, the repair in `excluded` with `ANSCHAFFUNGSNAHE_EXCLUDED`, its Werbungskosten unchanged.
13. **The same without evidence:** `422 EXCLUSION_EVIDENCE_REQUIRED`, nothing stored.
14. **`DEDUCTIBLE` with `COUNTS`, `OPEN`, `EXTENSION` or `ANNUAL_MAINTENANCE`:** `400 NOT_ALLOWED_WITH_TREATMENT` (at the treatment, or at the reason); `DISTRIBUTED_82B` with `EXCLUDED`: the same.
15. **A deductible source `EXCLUDED` outside every window:** stored; no check reads it; the tax-year view's figures are as without the field.
16. **`annuallyRecurring: true` with `COUNTS` or `OPEN`:** `400 NOT_ALLOWED` at `anschaffungsnaheTreatment`; with `EXCLUDED`/`EXTENSION` (or `LATER_DAMAGE`, `NOT_BUILDING_WORK`): `400 NOT_ALLOWED` at `anschaffungsnaheExclusionReason`; with `EXCLUDED`/`ANNUAL_MAINTENANCE` on a capitalised source: stored, and the check lists the source in `excluded` with `ANNUALLY_RECURRING` as today, its sums unchanged.
17. **`COUNTS` in two windows:** two Acquisitions of the same PropertyReference, transfers 2026-03-01 and 2027-06-01, and a source `COUNTS` without the link performed in 2028-05: both checks hold it; in each it is listed in `unlinkedCapitalized` with `COUNTS_SEVERAL_ACQUISITIONS`, in `sumUpper` only, not in `sum`, and the check is `NOT_FINAL` with `COUNTS_SEVERAL_ACQUISITIONS`. Linked to the first Acquisition: summed there, skipped in the second. **Counter-case:** one Acquisition only (transfer 2026-03-01): the same source is summed (`sources`, `sum`), no `COUNTS_SEVERAL_ACQUISITIONS`.

#### Migration (proposal; the next free number at implementation)

- `tax_classification` gains `anschaffungsnahe_treatment` (`text`, NULL or one of the three values) and `anschaffungsnahe_exclusion_reason` (`text`, NULL or one of the four reasons), with a CHECK: the reason exactly with `EXCLUDED`; the treatment only on `MAINTENANCE` or `WEG_SPENDING` without `anschaffungsnahe_acquisition_id`, with `CAPITALIZED` (any value) or with `DEDUCTIBLE` (only `EXCLUDED` with `LATER_DAMAGE` or `NOT_BUILDING_WORK`) (rule 2); `ANNUAL_MAINTENANCE` only with `CAPITALIZED` and `annually_recurring`; with `annually_recurring` only `EXCLUDED`/`ANNUAL_MAINTENANCE` (rule 4). The evidence of rule 2 is the command's, as `ITEMIZED_EVIDENCE_REQUIRED` is (no CHECK on `source_references`).
- The rows with `anschaffungsnahe_extension = true` get `EXCLUDED`/`EXTENSION` (the owner's „true → EXCLUDED/EXTENSION“), in the migration's transaction; then the CHECK `tax_classification_anschaffungsnahe_extension_fit` and the column are dropped and `tax_classification_weg_source_fixed()` freezes the two new columns instead. This converts stored rows; it is open question 6 with its alternatives.
- `down` refuses while a row carries another value than `EXCLUDED`/`EXTENSION`; otherwise it restores the column and its CHECK, sets it on those rows, restores 0090's guard and drops the two columns.

#### Tests the implementation needs

- `domains/taxation/anschaffungsnahe-treatment.test.ts`: edge cases 1–6, 11, 12, 15 and 17 (with its counter-case) on `checkAnschaffungsnahe`, each value of the field with the issue's figures, the reason in `excluded`.
- `anschaffungsnahe-treatment.e2e.test.ts` (over HTTP): the field rules (edge cases 7–9, 13, 14 and 16), each value stored, read back and audited, a superseding classification moving the source between the lists, the replay (edge case 10), the order of checks (rule 7).
- `infrastructure/postgres/anschaffungsnahe-treatment-schema.test.ts` (db-migration skill): the CHECK past the repository with its counter-checks, the backfill of a row with the marker, the frozen fields both ways, `down` refused, `down` then `up`.
- `frozen-rules.test.ts`: the new pin with its comment and the counter-check.
- The records of `query-parameters-unchanged` (`/tax-rules`) and `error-answers-unchanged` written again, each differing only there; the existing VC-X-138 tests and ACC8 changed explicitly from the marker to `EXCLUDED`/`EXTENSION`.

#### Mutations (each alone must turn a test red)

1. `>=` instead of `>` in `aboveOf` (edge case 2).
2. The window's `until` one day earlier, or `<` in `within` (edge case 4).
3. `COUNTS` placed in the upper bound only.
4. `EXCLUDED` left in the lower bound, or not listed in `excluded`.
5. A refund's sign ignored (edge case 6).
6. The backfill left out (edge case 11).
7. The reason not required with `EXCLUDED`.
8. `EXCLUDED` on a deductible source ignored by the check (edge case 12).
9. The evidence not required on a deductible source (edge case 13).
10. `COUNTS` or `OPEN` accepted on a deductible source, or `LATER_DAMAGE` refused there (edge case 14).
11. `COUNTS` or `OPEN` accepted with `annuallyRecurring: true` (edge case 16).
12. „`COUNTS` zählt in jedem Fenster, das die Quelle hält“ (`COUNTS` counts in every window that holds the source; alternative (b) of question 4, against „only once“): edge case 17 turns red.

#### Tests and fixtures that hold immediately deductible expenses in a window (decided question 2: named explicitly)

The decision on question 2 changes what a deductible Erhaltung source in a window can be. None of the files below sets the new field, and no stored row carries it, so **no expectation is expected to move**; the code PR runs each, states that its figures are unchanged, and changes an expectation only explicitly and with a comment. Each asserts the check's sums, bounds or status with a `DEDUCTIBLE` source (paths relative to `services/de-backend/src/` unless named otherwise):

- Domain: in `domains/taxation/`, `anschaffungsnahe-capitalized-unlinked.test.ts`, `anschaffungsnahe-costs.test.ts`, `anschaffungsnahe-performance.test.ts`, `anschaffungsnahe-pre-warning.test.ts`, `anschaffungsnahe-transfer-date.test.ts`, `anschaffungsnahe-unclassified.test.ts`, `hausgeld-capitalized.test.ts`, `partial-treatment.test.ts`, `weg-spending.test.ts` and the fixture `anschaffungsnahe-hausgeld.test-support.ts`; in Depreciation, `domains/depreciation/recording-stage-decisions.test.ts`.
- API: `api/tax-classifications.test.ts` and its fixture `api/tax-classifications.test-support.ts` (the field rules gain edge cases 13 and 14).
- Postgres: in `infrastructure/postgres/`, `anschaffungsnahe-performance-read.test.ts`, `anschaffungsnahe-transfer-date.test.ts`, `depreciation-recording-stage-decisions.test.ts`, `tax-weg-repository.test.ts`.
- End to end: `acquisition-transfer-date.e2e.test.ts`, `anschaffungsnahe-unlinked.e2e.test.ts`, `classification-partial-treatment.e2e.test.ts`, `classification-performance.e2e.test.ts`, `depreciation-items.e2e.test.ts`, `tax-anschaffungsnahe-hausgeld.e2e.test.ts`, `tax-anschaffungsnahe-reopen.e2e.test.ts`, `tax-hausgeld-capitalized.e2e.test.ts`, `tax-weg.e2e.test.ts`, `tax-year-afa.e2e.test.ts`, `tax-year-transfer-date.e2e.test.ts`, `tax-year-view.e2e.test.ts`, and the acceptance runs `phase-7-acceptance.e2e.test.ts` (ACC7) and `phase-8-acceptance.e2e.test.ts` (ACC8).
- Records: `error-answers-golden/` (the new `422 EXCLUSION_EVIDENCE_REQUIRED` and the body fields; written again, differing only there) and `query-parameters-golden/` (`/tax-rules`).
- Cockpit: the fixture `webapps/cockpit/src/taxes/check-fixtures.test-support.ts` (a check with a deductible source; it gains an `excluded` entry with `ANSCHAFFUNGSNAHE_EXCLUDED` in the cockpit PR that shows the field).

#### Release note

„Für Ausgaben im Dreijahresfenster halten Sie fest, ob sie zur 15-%-Grenze zählen, nicht zählen (mit Grund: Erweiterung (neue Fläche oder Substanz); jährlich übliche Erhaltungsarbeit; später entstandener Schaden, beim Erwerb nicht angelegt; keine Bauleistung am Gebäude) oder offen sind. Eine sofort abziehbare Ausgabe für einen später entstandenen Schaden oder für eine Leistung, die keine Bauleistung am Gebäude ist, können Sie mit Beleg als „zählt nicht“ einordnen. Bisher als Erweiterung markierte Ausgaben stehen nun als „zählt nicht, Erweiterung“ in der Prüfung.“

#### Open questions (decided on 2026-12-28, below; all were reserved under AGENTS.md §33A.2: tax rules, data conversion, idempotency, scope, texts)

1. **Is anything here to be asked of the advisor first?** **Proposal:** no; the four reasons and the three states are G2c's as confirmed orally. **Alternative:** the reasons `LATER_DAMAGE` and `NOT_BUILDING_WORK` to the advisor first (a new item (d) of `beratungsfragen.md` §14), the code PR with `EXTENSION` and `ANNUAL_MAINTENANCE` only.
2. **Where the field is allowed.** **Proposal:** only where today's marker is (rule 2): `CAPITALIZED` without the link. **Alternatives:** (a) on every Erhaltung source of the rule (`DEDUCTIBLE`, `DISTRIBUTED_82B` too), so a repair of later damage booked as `DEDUCTIBLE` can be `EXCLUDED`/`LATER_DAMAGE`; this changes the sums of deductible sources and is the research's main case for that reason; (b) as (a), and on a WEG statement cost line too (a change of §58M's field rules).
3. **`ANNUAL_MAINTENANCE` beside `annuallyRecurring`.** **Proposal:** the reason only with `annuallyRecurring: true` (rule 4). **Alternatives:** (a) the reason sets `annuallyRecurring` itself; (b) the reason is refused while `annuallyRecurring` exists, so the field stays the one way to say it; dropping the reason from the decided list would be your call.
4. **`COUNTS` without the link.** **Proposal:** `COUNTS` requires no link and counts in the check of the Acquisition whose window holds the source; when the windows of two Acquisitions of the same PropertyReference hold it, the source stays `OPEN` there with a new reason `COUNTS_SEVERAL_ACQUISITIONS` until it is linked. **Alternatives:** (a) `COUNTS` requires `anschaffungsnaheAcquisitionId` (then it says no more than the link, and the field is only `EXCLUDED` or `OPEN` on a capitalised source); (b) `COUNTS` counts in every such check (contradicts „only once“).
5. **Refunds.** DE knows refunds but not which expense one belongs to. **Proposal:** each refund carries its own treatment (rule 5); DE does not compare it with its expense's, and the release note says to class a refund as its expense. **Alternatives:** (a) a new link from a refund split to its expense, the treatment taken from the expense (a new field and migration); (b) a refund always `COUNTS` (lowers the sum) whatever is stored.
6. **The stored marker and the audit.** **Proposal:** the migration converts the rows (`true` → `EXCLUDED`/`EXTENSION`) and drops the column; earlier `TAX_CLASSIFIED` records keep `anschaffungsnaheExtension: true` as written; a key stored with the marker replays because the fingerprint of `EXCLUDED`/`EXTENSION` is kept as `{ vcx138: true }`, other values get `{ vcx138p2: [treatment, reason] }`. **Alternatives:** (a) keep the Boolean column, read as `EXCLUDED`/`EXTENSION`, and write only the new columns (no conversion, two columns for one meaning); (b) convert and give the converted rows a superseding classification each with its own `TAX_CLASSIFIED` record (an audit trail of the conversion, but rows a person never made).
7. **The old field in the API.** **Proposal:** removed (`400 UNKNOWN_FIELD`), and the DTO no longer carries it; the cockpit never sends or reads it (`webapps/cockpit/src`; only a comment of `gate/backend-pin.ts` names it), so the pin moves additively plus this removal. **Alternative:** accepted for one release as an alias of `EXCLUDED`/`EXTENSION`, and shown beside the new field.
8. **Mixed invoices.** G2c records partial amounts. **Proposal:** not in this amendment; a mixed invoice is split into splits (existing), each with its own treatment. **Alternative:** a classification takes parts with their own treatment (a new structure, like `partialTreatment` of VC-X-38 Part 2).
9. **The §6.11 text of `CAPITALIZED_NOT_LINKED`** (`ui-guide.md` §6.11; your own go). **Proposal:** „Diese aktivierte Ausgabe im Dreijahresfenster ist nicht eingeordnet; DE weiß nicht, ob sie zur 15 %-Grenze zählt, deshalb bleibt die Prüfung offen. Ordnen Sie sie ein: zählt, zählt nicht (mit Grund) oder offen; Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.“ The German words of the four reasons in the cockpit: „Erweiterung“, „jährlich übliche Erhaltung“, „später entstandener Schaden“, „keine Bauleistung am Gebäude“. **Alternative:** the text unchanged until the cockpit's form for the field (a later cockpit PR) and changed there.
10. **The rule version.** **Proposal:** `DE_ANSCHAFFUNGSNAHE@1` in place with a change note and a new pin (before its freeze point, the go-live of the first productive installation, as VC-X-138 did). **Alternative:** `@2` from a date (a check of an earlier transfer would keep the Boolean's meaning).

#### Decided (Entscheidung des Projektinhabers, 2026-12-28)

> Entscheidung des Projektinhabers, 2026-12-28, #664 (VC-X-138 Teil 2)
>
> 1, 3, 4, 5, 6, 7, 8, 10: wie vorgeschlagen.
>
> 2. Abweichung: Das Feld ist auch bei sofort abziehbaren Ausgaben im Fenster erlaubt, dort aber nur mit dem Wert EXCLUDED und den Gründen LATER_DAMAGE oder NOT_BUILDING_WORK, und nur mit Beleg (sourceReferences; ohne Beleg 422 nach dem Muster von ITEMIZED_EVIDENCE_REQUIRED). COUNTS und OPEN sind dort 400, weil solche Ausgaben ohnehin zählen. Grund: G2c („später entstandener Schaden: bei Nachweis ausgeschlossen“) betrifft vor allem diesen Fall; zählt DE den Sturmschaden mit, kann die Grenze zu Unrecht überschritten werden. Dass sich Summen ändern, ist der Zweck der Regel. Die Spec nennt die betroffenen Tests und Fixtures ausdrücklich.
>
> 9. ui-guide §6.11, Go für diese Texte (Änderungen nur im Wortlaut kannst du vornehmen; der Sinn bleibt):
> - Hinweis CAPITALIZED_NOT_LINKED: „Diese aktivierte Ausgabe im Dreijahresfenster ist noch nicht eingeordnet; DE weiß nicht, ob sie zur 15 %-Grenze zählt, deshalb bleibt die Prüfung offen. Ordnen Sie sie ein: zählt zur Grenze (mit dem Erwerb verknüpft oder in genau einem Fenster) oder zählt nicht, mit Grund; Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.“
> - Gründe: EXTENSION „Erweiterung (neue Fläche oder Substanz)“, ANNUAL_MAINTENANCE „Jährlich übliche Erhaltungsarbeit“, LATER_DAMAGE „Später entstandener Schaden, beim Erwerb nicht angelegt“, NOT_BUILDING_WORK „Keine Bauleistung am Gebäude“.
> - Zustände: COUNTS „Zählt“, EXCLUDED „Zählt nicht“, OPEN „Offen“.
>
> Start-Go für den Code-PR mit dem Merge der Spec, nach den Code-PRs zu G1, G7 und G4 (G4 läuft schon, der Reihenfolge nach also danach).

Per question:
1. As proposed: no advisor question first; the four reasons and the three states are G2c's.
2. **Deviation:** besides the capitalised source without the link, an immediately deductible (`DEDUCTIBLE`) source takes the field: only `EXCLUDED` with `LATER_DAMAGE` or `NOT_BUILDING_WORK`, only with a source reference (else `422 EXCLUSION_EVIDENCE_REQUIRED`); `COUNTS` and `OPEN` there are `400`. Rules 2, 3, 4 and 7, the migration's CHECK, edge cases 12–15, the tests, mutations 8–10 and the list of tests and fixtures above follow it.
3. As proposed: `ANNUAL_MAINTENANCE` only with `annuallyRecurring: true`.
4. As proposed: `COUNTS` without the link counts in the check whose window holds the source; in the windows of several Acquisitions it stays open with `COUNTS_SEVERAL_ACQUISITIONS` until linked (rule 3, edge case 17, mutation 12).
5. As proposed: each refund carries its own treatment.
6. As proposed: the rows converted (`true` → `EXCLUDED`/`EXTENSION`), the column dropped, earlier `TAX_CLASSIFIED` records kept as written, the fingerprint of `EXCLUDED`/`EXTENSION` kept as `{ vcx138: true }`.
7. As proposed: `anschaffungsnaheExtension` refused (`400 UNKNOWN_FIELD`) and gone from the DTO.
8. As proposed: mixed invoices are split into splits; no partial amounts in one classification.
9. The texts as given, in `ui-guide.md` §6.11 (Go des Projektinhabers, 2026-12-28, #664 Frage 9); the cockpit shows them from its PR for the field on.
10. As proposed: `DE_ANSCHAFFUNGSNAHE@1` in place with a change note and a new pin.

#### Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2026-12-28)

- **The code name `EXCLUSION_EVIDENCE_REQUIRED`** of the `422` the owner ordered „nach dem Muster von ITEMIZED_EVIDENCE_REQUIRED“, with a message and `details: {}` as that one. Alternatives: `ANSCHAFFUNGSNAHE_EVIDENCE_REQUIRED`; reusing `ITEMIZED_EVIDENCE_REQUIRED` (a wrong meaning). Reversible before the code PR's merge; only the name within the decided pattern.
- **`annuallyRecurring: true` with `COUNTS` or `OPEN` is `400`** (rule 4, edge case 16; Codex finding on #664): §58B excludes a recurring source, so `COUNTS` would contradict it, and `OPEN` is decided by that exclusion already; with `EXCLUDED` only `ANNUAL_MAINTENANCE`. It changes no sum: the recurring exclusion stays as documented. The code `NOT_ALLOWED` is an existing one of the field rules. Alternative: `COUNTS` overrides the exclusion (it would change a sum, so it is reserved and not taken). Reversible before the code PR's merge. It does not contradict decided question 3, which binds `ANNUAL_MAINTENANCE` to `annuallyRecurring: true`; this adds the other direction.
- **No window check at the create of a deductible source** (rule 2, last item): the field is stored, and only a check whose window holds the source reads it. Alternative: a `422` when no Acquisition's window holds the source (a read of every Acquisition at the create, and a refusal of a classification that becomes relevant once an Acquisition is entered). Reversible; no data is lost either way.

#### As implemented (VC-X-138 Teil 2)

Migration **0093** (`0093_anschaffungsnahe_treatment`): the columns `anschaffungsnahe_treatment` and `anschaffungsnahe_exclusion_reason` with the CHECK `tax_classification_anschaffungsnahe_treatment_fit` (the values; a reason exactly with `EXCLUDED`; no WEG cost line; `MAINTENANCE` or `WEG_SPENDING`; no link; `CAPITALIZED`, or `DEDUCTIBLE` with `EXCLUDED` and `LATER_DAMAGE` or `NOT_BUILDING_WORK`; `ANNUAL_MAINTENANCE` only with `CAPITALIZED` and `annuallyRecurring`, and `annuallyRecurring` only with `ANNUAL_MAINTENANCE`), both frozen by 0083's guard (`tax_classification_weg_source_fixed` replaced with the two columns). The backfill sets `EXCLUDED`/`EXTENSION` on every row with 0090's marker, with `tax_classification_frozen` off for that one statement (the pattern of 0091); version, `TAX_CLASSIFIED` records and Idempotency-Keys stay as written; then 0090's CHECK and column are dropped. `down` refuses while a row carries another value than `EXCLUDED`/`EXTENSION` and otherwise restores 0090's column, CHECK and guard. `DE_ANSCHAFFUNGSNAHE@1` gains the parameter `treatment` (the values and the reasons) and the change note, in place; its pin moved from `b59b3661…12c3` to `9f916261…6ad0` (`frozen-rules.test.ts`, with the counter-check of the pin before). The records `error-answers-golden/schema-fields-before-vc-x-66.json` (the body fields of `POST /tax-classifications`) and `query-parameters-golden/before-vc-x-61.json` (`/tax-rules`; the payments answer kept as recorded) were written again, each differing only there. The route inventory is unchanged (no route added). The cockpit is unchanged: it never sent or read `anschaffungsnaheExtension` (only a comment of `gate/backend-pin.ts` names it, as the history of the pin fd7136e); its pin stays and moves with the cockpit PR for the field.

The tests the spec names: `domains/taxation/anschaffungsnahe-treatment.test.ts`, `anschaffungsnahe-treatment.e2e.test.ts`, `infrastructure/postgres/anschaffungsnahe-treatment-schema.test.ts` (it replaces `anschaffungsnahe-extension-schema.test.ts`, whose 0090 down and up it runs in its third part), the field rules in `api/tax-classifications.test.ts`. After the review of #668 the schema test also refuses `EXCLUDED` on a WEG statement cost line past the API (the CHECK's source type, with its counter-check), the domain test holds that an explicit `OPEN` is its own fingerprint and that a `COUNTS` source held only by another Acquisition's window is skipped. Changed explicitly with a comment, from the marker to `EXCLUDED`/`EXTENSION`: `anschaffungsnahe-capitalized-unlinked.test.ts` edge case 5 (the source now listed in `excluded`), `anschaffungsnahe-unlinked.e2e.test.ts` and ACC8 (`phase-8-acceptance.e2e.test.ts`). Every other file of „Tests and fixtures that hold immediately deductible expenses in a window“ ran unchanged, with no expectation moved; the cockpit fixture `check-fixtures.test-support.ts` is unchanged until the cockpit PR. The down chains of `acquisition-transfer-date.test.ts`, `loan-terms-interval-repository.test.ts` and `acquisition-ownership-start-schema.test.ts` run 0093's `down` first.

Deviations and readings:

1. **The old field answers `400 INVALID_FORMAT`, not `UNKNOWN_FIELD`** (edge case 9, decided question 7): every command names an unknown body field with `INVALID_FORMAT` (`api-design.md` §58X, open question 2, decided; `UNKNOWN_FIELD` was its rejected alternative (a)). A code of its own for this one field would break that rule; the refusal and the field's name are as decided. Recorded below under §33A; reversible before the merge.
2. **Where `EXCLUSION_EVIDENCE_REQUIRED` is checked** (rule 7): in the domain's field checks, after `TREATMENT_NOT_ALLOWED` and §59E's construction check, first among the field checks (before `DISTRIBUTION_NOT_ALLOWED` and `NET_AMOUNT_EXCEEDS_GROSS`); so after every `400` and before the supersede and the checks of §58B. `ITEMIZED_EVIDENCE_REQUIRED` is the cost line's, so the two never meet.
3. **„A check holds a source“** is read literally: the source is performed (in part) in the check's window, or, undated, its date lies in the check's search range. Every Acquisition of the PropertyReference with a transfer date and a rule counts for edge case 17, confirmed or not (an unconfirmed Acquisition's check is computed too).
4. **`COUNTS` held by no check** is summed as any summed source of its check (it falls into the existing outside lists, e.g. `PERFORMED_OUTSIDE_WINDOW`); `COUNTS` held only by another Acquisition's check is skipped in this one.
5. **`EXCLUDED` performed outside the window but booked in the search range** is listed with `PERFORMED_OUTSIDE_WINDOW`, as before; `ANSCHAFFUNGSNAHE_EXCLUDED` (with `exclusionReason`) only where the check holds it. A recurring source stays `ANNUALLY_RECURRING`, its reason not repeated.
6. **The rule parameter decides**: a check under a version of the rule without `treatment` reads neither `COUNTS` nor `EXCLUDED` (a capitalised `COUNTS` source is skipped as before, a deductible `EXCLUDED` one summed). Today only `@1` exists, so this changes nothing now.
7. **The replay** (edge case 10): a snapshot written with 0090's marker and without the new field reads as `EXCLUDED`/`EXTENSION`; the fingerprint of `EXCLUDED`/`EXTENSION` stays `{ vcx138: true }`, the other values carry `{ vcx138p2: [value, reason] }`.
8. **Migration in one transaction:** the backfill's `UPDATE` queues the deferred checks of the changed rows (`tax_classification_chain`, 0045), and Kysely's Migrator runs the migrations in one transaction, where the following `ALTER TABLE` refuses a table with pending trigger events; 0093 runs them with `SET CONSTRAINTS ALL IMMEDIATE` right after each `UPDATE` and sets them back to `DEFERRED` (all deferrable constraints are `INITIALLY DEFERRED`). The schema test runs `down` and `up` each in one transaction.

Open point (reserved, AGENTS.md §33A.2, data conversion): **a row marked by 0090 that is also `annuallyRecurring`** (0090 allowed it; rule 4 now allows only `ANNUAL_MAINTENANCE` with it). Its conversion is not decided, so 0093's `up` refuses such a row with a message instead of choosing a reason; the schema test shows the refusal. No such row is expected (the cockpit never set the marker, and the API is the only writer).

#### Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2026-12-28; code PR)

- **`400 INVALID_FORMAT` for `anschaffungsnaheExtension`** (deviation 1 above): the answer of every unknown body field under §58X. Alternative: a new code `UNKNOWN_FIELD` for this field (against §58X's decided code) or for every body and query (a change of VC-X-61's and §58X's answers). Reversible before the merge; the refusal itself is as decided.
- **The order of the field checks** (deviation 2): the evidence check first among the domain's field checks. Alternative: after `DISTRIBUTION_NOT_ALLOWED` and `NET_AMOUNT_EXCEEDS_GROSS`. Only which `422` a request with two faults gets; reversible.
- **`SET CONSTRAINTS ALL IMMEDIATE` after the backfill** (deviation 8): needed for the migration to run in the Migrator's transaction; the deferred checks run on the same rows as at the commit. Alternative: the backfill in a migration of its own (the same pending events). Reversible.

#### As implemented in the cockpit (VC-X-138 Teil 2, cockpit PR)

The cockpit PR for the field (`webapps/cockpit/src/ui/taxes/`; the pin moves to 0a6c8b5, the `main` commit of #668, inventory unchanged):

- **„Neu einordnen“** (`ClassifyItem.tsx`) offers „Einordnung zur 15 %-Prüfung“ where rule 2 allows it: on `MAINTENANCE` or `WEG_SPENDING`, not on a WEG statement cost line; with `CAPITALIZED` „Keine Angabe“, „Zählt“, „Zählt nicht“ and „Offen“, with `DEDUCTIBLE` only „Keine Angabe“ and „Zählt nicht“. „Zählt nicht“ needs „Grund für „Zählt nicht““ (`CAPITALIZED`: `EXTENSION`, `LATER_DAMAGE`, `NOT_BUILDING_WORK`; `DEDUCTIBLE`: `LATER_DAMAGE`, `NOT_BUILDING_WORK`) and, on a deductible source, „Beleg (eine Angabe je Zeile)“ sent as `sourceReferences` (rule 2's evidence; the cockpit checks it before the Rückfrage, and `422 EXCLUSION_EVIDENCE_REQUIRED` has its own words). A value or reason the form no longer offers after a change of line or treatment is not sent. The Rückfrage, the current classification and the history name the state and the reason in the §6.11 words.
- A classification with `sourceReferences` stays API-only (question 5 of the amendment of 2026-12-25) except a deductible `EXCLUDED` one, whose references are the form's evidence field and are carried into „Neu einordnen“.
- **The 15 % check** (`AnschaffungsnaheCheck.tsx`): an `excluded` entry with `ANSCHAFFUNGSNAHE_EXCLUDED` shows the code and the §6.11 text with the word of its `exclusionReason` as {Grund} (without `exclusionReason` the code unworded); `COUNTS_SEVERAL_ACQUISITIONS` under „Unbestimmt“ and as a reason of „Vorläufig“ shows its §6.11 text; `CAPITALIZED_NOT_LINKED` now shows the text of #664 Frage 9 (it replaces the earlier text with this PR, as §6.11 says).
- Tests: `steuern-check.test.tsx` (the three texts, the four reasons, an entry without its reason) and `steuern-commands.test.tsx` (the values and reasons offered, the required reason and evidence, the body, the carried evidence, the dropped value, the `422`); the fixture `check-fixtures.test-support.ts` gains the `excluded` entry with `ANSCHAFFUNGSNAHE_EXCLUDED` (`LATER_DAMAGE`) named above.

##### Decided (Entscheidung des Projektinhabers, 2026-12-28, Punkt 2)

The owner's go for the two §6.11 texts, verbatim (point 2 of the decision of 2026-12-28):

> 2. ui-guide §6.11, Go für zwei Texte (Cockpit-PR zum Feld anschaffungsnaheTreatment; dieser PR braucht kein weiteres Start-Go):
> - COUNTS_SEVERAL_ACQUISITIONS (Grund eines Eintrags unter „Unbestimmt“ und Grund für „vorläufig“): „Diese Ausgabe soll zur 15 %-Grenze zählen, liegt aber im Dreijahresfenster mehrerer Erwerbe dieses Objekts; DE zählt sie nur einmal und weiß nicht, bei welchem Erwerb, deshalb bleibt die Prüfung offen. Verknüpfen Sie die Ausgabe mit dem Erwerb, zu dem sie gehört; Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.“
> - ANSCHAFFUNGSNAHE_EXCLUDED (Information, an einem Eintrag unter „Nicht gezählt“): „Diese Ausgabe zählt nach Ihrer Einordnung nicht zur 15 %-Grenze: {Grund}. Die Einordnung können Sie hier ansehen und ändern.“ {Grund} aus den vier Begriffen vom 28.12.

The two lines of `ui-guide.md` §6.11 carry these texts word for word; the cockpit shows them as given, with {Grund} from the four reason words of 28.12. No further start go was needed for this PR.

##### Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2026-12-28; cockpit PR)

- **`ANNUAL_MAINTENANCE` is not offered in the cockpit:** rule 4 allows it only with `annuallyRecurring: true`, which the cockpit does not offer (a classification with it is API-only, question 5). Alternative: offer `annuallyRecurring` in the form together with the reason (a new cockpit field beyond this PR). Reversible; no stored data.
- **The evidence of a deductible exclusion as a text field, one reference per line**, and the classification with it editable in the cockpit. Alternative: the deductible exclusion only through the API (the cockpit shows it but offers no „Neu einordnen“). Reversible; no stored data.
- **The cockpit words beyond §6.11:** the field labels „Einordnung zur 15 %-Prüfung“, „Grund für „Zählt nicht““, „Beleg (eine Angabe je Zeile)“, the option „Keine Angabe“, the line „15 %-Prüfung: {Zustand}[: {Grund}]“, the form's problems and the words of `422 EXCLUSION_EVIDENCE_REQUIRED` („„Zählt nicht“ bei einer sofort abziehbaren Ausgabe braucht mindestens einen Beleg.“). Alternatives: other wording within §6.11's states and reasons. Reversible.

# 58C. Tax-Year View (VC-7-04, implemented: migration 0048)

**Status:** implemented (VC-7-04, migration 0048; VC-7-05 review on #171). **Amended by VC-X-157: specified and decided 2026-12-29** (§ 82b, an owner reduces their share during a distribution, and the year of the fold at a full sale; "Amendment: § 82b, an owner reduces their share during a distribution" at the end of this section). **Amended by VC-8-05: implemented, no migration** (the AfA in the view, `result.basis`, `final`; section "VC-8-05: the AfA in the view" below and its "As implemented (VC-8-05)"; builds on §60 (VC-8-04, implemented with the recording switch off, so productive AfA figures stay a provisional preview and no productive year with AfA is final until recording is enabled)). **Amended by VC-X-29: implemented** (the interest of an allocated Loan in the figures, `LOAN_INTEREST_NOT_ATTRIBUTED` narrowed; §58D). **Amended by VC-X-28: specified, not implemented** (acknowledgements of `ATTRIBUTION_INPUT_CHANGED`, the flag widened to reconciliations and Loan terms, the confirmation of a multi-entry `PURCHASE_PRICE` set; §58E).

Decisions P7-D7 and P7-D8 of `docs/development/phase-7-plan.md` (`docs/product/reports.md` §2.2; `docs/germany/taxation.md` §3–§7, §10; domain-model §45, §47; checklist A1, A4, A5, A10–A12). VC-7-01 to VC-7-03 give every source a **tax meaning** and a tax year (§55, §58A, §58B). VC-7-04 adds the one read that turns them into Einkünfte aus Vermietung und Verpachtung: per PropertyReference and tax year, and per owner. It is derived on every read and never stored (P7-D8; snapshots are Phase 9's, ADR-040). It writes nothing: no cash, no split, no classification, no AuditRecord (ADR-006). The AfA block stayed empty in Phase 7; VC-8-05 fills it (below).

### Route

```text
GET /api/v1/property-references/{id}/tax-years/{year}[?ownerPartyId=]      (VC-7-04, §58C)
```

- **Domain owner:** Taxation. **Authorization:** the caller's Realm, as every DE route. Every row read belongs to it (composite foreign keys); a source of another Realm never appears.
- **Path and query** (strict; an unknown query parameter is `400`):
  - `id`: the PropertyReference (UUID);
  - `year`: an integer 2000–2100, as §55's list (`400 INVALID_FORMAT` for anything but digits, `400 OUT_OF_RANGE` outside);
  - `ownerPartyId` (UUID, optional): the owner level (P7-D7). Without it, the property level.
- **Order of checks:**
  1. `400` (the malformed id, `year`, `ownerPartyId`, an unknown parameter);
  2. the PropertyReference unknown or of another Realm → `404`;
  3. `ownerPartyId` names no Party of the caller's Realm → `404` with `details.ownerPartyId` (a foreign Party reads as unknown);
  4. the Party is **not an owner in the year** → `422 NOT_AN_OWNER_IN_YEAR` with `details: { ownerPartyId, year }`. It is an owner in the year when it holds a `VALID` Ownership of this PropertyReference (§26.1) whose period overlaps 1 January–31 December of `year`, **or** it takes part in at least one item of the year by the share date below (a rent of January paid on 29 December, attributed to the year by the 10-day rule, belongs to whoever held the share on 29 December). An `INACTIVE` Party (a deceased owner) is an owner like any other;
  5. more than 5,000 items in the view → `409 CONFLICT` with `reason = "TAX_YEAR_TOO_LARGE"` and `details: { itemCount, limit, pagedList }`, `pagedList` the path of §55's per-year list (`/api/v1/property-references/{id}/tax-meanings?year=`) (below);
  6. `200` with the view.
- **One snapshot:** every read of the view is one `REPEATABLE READ READ ONLY` transaction: the PropertyReference, its Ownerships, the sources of the year with their classifications and their inputs (reconciliations, rental contract references, plans, Loan schedules, statements, assessments, memberships, deposits), the Acquisitions with their costs and allocations, and the AuditRecords read for `ATTRIBUTION_INPUT_CHANGED`. VC-8-05 adds the depreciation assets, their schedule inputs and their `CURRENT` recorded versions (below). No MRE call (P7-D9).
- **No `ETag`:** a derived read carries no version `ETag`; Express's own weak `ETag` remains (§55, as implemented).
- **`computedOn`:** today in Europe/Berlin, from the server's clock. The view depends on it only through the anschaffungsnahe check's `WINDOW_OPEN` (§58B).

### What the view reads (its input)

- **The items** are exactly those of `GET /property-references/{id}/tax-meanings?year=` (§55, §58A, §58B), read unpaged and unfiltered, with their meanings as there:
  - the counting splits whose tax year is `year` (§58A, with the 10-day rule and the `taxYear` override);
  - the counting deposit closings of the PropertyReference closed in `year` (§58A);
  - the counting reserve withdrawals and Sonderumlage uses of its memberships whose tax year is `year` (§58B);
  - every `DISTRIBUTED_82B` source of an earlier year with a part in `year` (§58B).
- **And the deposits not attributed** ("nicht zugeordnet", below): the deposit closings of the Realm closed in `year` that count by the deposit and whose PropertyReference is `null` (§58A's `NO_PROPERTY_REFERENCE`), their classification fitting or not (since VC-X-51, §58J).
- **And the interest of an allocated Loan** (VC-7-05 review on #171): the counting `LOAN_INTEREST` splits with a `loanId` whose tax year is `year` (§58A, as the list derives it: the Loan's schedule for the 10-day rule, the `taxYear` override), of every Loan with a `VALID` LoanAllocation set naming the PropertyReference (§41.3). Such a split carries no PropertyReference (0027), so it is **not an item**: it is in no place and no figure, and it only raises `LOAN_INTEREST_NOT_ATTRIBUTED` (below). How it reaches its properties is an allocation decision (AGENTS.md §13), backlog VC-X-29. **Changed by §58D (VC-X-29, implemented):** such a split becomes an item of the view, with this PropertyReference's part, when the Loan's allocation set valid on its booking date is usable and names it. It is listed in `notAttributed` when no usable set covers that date. Only then does it raise the flag.
- **A source that does not count** (`counts: false`) is not in the view, as it is not in the list. The view adds nothing the list does not hold: a statement's cost lines, a `WEG_FUNDS` split as Werbungskosten, or an Acquisition's price never reach it (P7-D5, §58B "Never counted twice").
- **The view is the list, grouped and summed.** A test compares the view's items, per source, with the list's (`yearAmount` aside, see § 82b below).

### Which items count in which year

- **A split:** in its tax year by §58A (the booking year, or the economic year under `DE_CASH_TIMING@1`, or the classification's `taxYear`).
- **A deposit closing:** in the year of `closing.closingDate` (§58A).
- **A reserve withdrawal or a Sonderumlage use:** in the calendar year of its date (§58B: its own date, else the statement's `periodUntil`, or the classification's `taxYear` for an undated withdrawal).
- **A `DISTRIBUTED_82B` source:** in each year with a part, with that year's part only (§58B), as folded per owner below. The source's full amount is shown as context.
- Every other source counts in exactly one year, so the views of all years together hold each source once (a test over three years).

### How an item is placed

Each item goes to **exactly one** place of the view, by its meaning (`taxCategory`, `treatment`; the classification's, else the default's):

| `taxCategory` | Place | Summed when `treatment` is |
|---|---|---|
| `RENT` | Einnahmen: Mieteinnahmen | `INCOME` |
| `OPERATING_COST_ADVANCES` | Einnahmen: Umlagen (Vorauszahlungen) | `INCOME` |
| `OPERATING_COST_SETTLEMENT` | Einnahmen: Umlagen (Abrechnung) | `INCOME` |
| `OTHER_INCOME` | Einnahmen: sonstige Einnahmen | `INCOME` |
| `RETAINED_DEPOSIT_RENT` | Einnahmen: einbehaltene Kaution (Mietausfall) | `INCOME` |
| `RETAINED_DEPOSIT_DAMAGES` | Einnahmen: einbehaltene Kaution (Schadensersatz) | `INCOME` |
| `REFUNDS_OF_EARLIER_YEARS` | Einnahmen: Erstattungen früherer Jahre | `INCOME`; a refund placed here by `refund.line` when its own treatment is `DEDUCTIBLE` (Signs, below) |
| `LOAN_INTEREST` | Werbungskosten: Schuldzinsen | `DEDUCTIBLE` |
| `FINANCING_COSTS` | Werbungskosten: Finanzierungskosten | `DEDUCTIBLE` |
| `WEG_HAUSGELD` | Werbungskosten: Hausgeld ohne Rücklage | `DEDUCTIBLE` |
| `WEG_SPENDING` | Werbungskosten: WEG-Entnahmen und -Verwendungen | `DEDUCTIBLE`, `DISTRIBUTED_82B` (the year's part) |
| `MAINTENANCE` | Werbungskosten: Erhaltungsaufwand | `DEDUCTIBLE`, `DISTRIBUTED_82B` (the year's part) |
| `ADMINISTRATION` | Werbungskosten: Verwaltungskosten | `DEDUCTIBLE` |
| `INSURANCE` | Werbungskosten: Versicherungen | `DEDUCTIBLE` |
| `PROPERTY_TAX` | Werbungskosten: Grundsteuer | `DEDUCTIBLE` |
| `BANK_FEES` | Werbungskosten: Kontoführung | `DEDUCTIBLE` |
| `TAX_ADVICE` | Werbungskosten: Steuerberatung | `DEDUCTIBLE` |
| `TRAVEL` | Werbungskosten: Fahrtkosten | `DEDUCTIBLE` |
| `OTHER_EXPENSE` | Werbungskosten: sonstige Werbungskosten | `DEDUCTIBLE` |
| `NOT_RELEVANT` | `notInView` (listed, never summed) | — |
| `UNCLASSIFIED` | `unclassified` (listed, never summed, needs review) | — |

- **The treatment decides whether an item on a line is summed:**
  - `INCOME` on an Einnahmen line, `DEDUCTIBLE` on a Werbungskosten line: summed into the line.
  - `DISTRIBUTED_82B` (only on `MAINTENANCE` and `WEG_SPENDING`, §58B): summed into the line with the year's part. The line carries `subtotals: { immediate, distributed82b }`, the form's distinction between Erhaltungsaufwand deducted at once and the parts of a distribution (taxation.md §5).
  - `CAPITALIZED` (Herstellungskosten, anschaffungsnah or not): leaves the Werbungskosten. The item is listed in `capitalized`, with its line, for the AfA basis of Phase 8; it is never summed into the result (VC-8-05: each names the component it became, below).
  - `NOT_RELEVANT` on any line: listed in `notInView`. Principal, deposits and their interest, transfers, owner contributions and withdrawals, the `WEG_FUNDS` splits and the Acquisition's payments all appear there (A1, A11, E6, BFH IX R 19/24), so a reader sees that they were read and left out. **Decision:** they are listed, not hidden (open question 3).
  - `null` (`UNCLASSIFIED`: `OTHER_EXPENSE` and `OTHER` by default, every WEG source and deposit closing until classified): listed in `unclassified`, never summed, each flagged as needing review (P7-D8).
- **The lines are fixed:** every line of the table is present in its section in the order of the table, with `total` 0.00 and no items when the year has none. So two years compare line by line (VC-8-05 appends the AfA lines `AFA_BUILDING` and `AFA_SEPARATE_ASSETS`, decided 2026-10-31, below). The list of `taxCategory` values is a rule parameter (§55); a registry test fails when a registered rule names a line this table does not place.
- **No new rule:** the placement follows §56's fit of `taxCategory` and `treatment`, and the view applies no tax rule of its own. Its figures name the rules their items name (`ruleVersions`, below).

### Signs (§58A)

Every figure is Money, exact in cents, and signed where it can be negative (as §51's). An item has its source's `amount` (non-negative, with `direction` for a split) and a signed **`lineAmount`**, what it contributes to its place in `year`:
- **Einnahmen:** an `INFLOW` counts positive. An `OUTFLOW` on an income line is a **repayment** (§58A) and counts negative on its own line (`REDUCES_LINE`), whatever year it relates to. A deposit closing counts its `retainedAmount` positive.
- **Werbungskosten:** an `OUTFLOW`, a withdrawal and a use count positive (an expense). An `INFLOW` on an expense line is a **refund** (§58A):
  - `refund.presentation` `REDUCES_LINE` (same year, or `REFUND_YEAR_UNKNOWN`): negative on its own line;
  - `refund.presentation` `INCOME` (an earlier year): positive on the Einnahmen line `REFUNDS_OF_EARLIER_YEARS`. The item's `taxCategory` stays the expense line; the view places it by `refund.line`. It is summed when the refunded expense's treatment is `DEDUCTIBLE`; with `NOT_RELEVANT` it goes to `notInView`, with `CAPITALIZED` to `capitalized` (negative: a refund of Herstellungskosten reduces the basis, Phase 8).
  - The result is the same either way; only the line differs (P7-D4).
- **A line's `total`** is the sum of its items' `lineAmount`s, and may be negative (refunds above the year's costs). A section's `total` is the sum of its lines.
- **`result`** = Einnahmen `total` − Werbungskosten `total`: positive is a surplus (Überschuss), negative a loss (Verlust). Loss carry-back and carry-forward (§ 10d EStG) stay out (A12).

### § 82b parts in the view

- **The property level without an owner's end:** the item's `lineAmount` is §58B's `yearAmount`, the part of `year`.
- **When an owner's tenure ends within the distribution** (a co-owner sells; §58B's `OWNERSHIP_PARTLY_ENDED`): the parts are folded **per owner** (below), and the property's `lineAmount` is the sum of the owners' folded parts. It then differs from §58B's `yearAmount`; the item shows both and carries `DISTRIBUTION_FOLDED_PER_OWNER` with `details: { yearAmount, lineAmount, owners: [{ ownerPartyId, endYear }] }`. §58B's per-property list is unchanged: it shows the property's parts, the view the parts as the owners deduct them.
- **When every owner's tenure ends** (`DISTRIBUTION_ENDED`, §58B), the per-owner fold gives §58B's fold, except in the case of open question 6 (an owner whose Ownership is closed and continued by a new one).
- **`distribution`** on the item, as §58B: `{ years, firstYear, parts, endYear, rule }`, plus `yearAmount` (§58B's) and, at the owner level, `ownerParts: [{ year, amount }]`.

### Per owner (P7-D7)

Legal ownership shares are the only basis (AGENTS.md §12, data-model §12.5): no separate tax percentage, no `ownerAllocationBasis` (data-model §36).

- **The share date of an item:**
  - a split: its **booking date**, also when the 10-day rule or a `taxYear` override puts it into another year (P7-D7; open question 2);
  - a deposit closing: `closingDate`;
  - a reserve withdrawal or a use: its date (an assumed date included, with its flag);
  - a § 82b part: the **source's** date, for every part (the owners who bore the expense, §58B's "owners concerned"). A buyer of a share after that date takes no part of it.
- **The participants on a share date:** the `VALID` Ownerships of the PropertyReference covering that day (§26.1, `validFrom` ≤ day ≤ `validUntil`), each with its exact share `"n/d"`; and, when the shares sum to less than 1 (`INCOMPLETE` or `NONE`, §26.1), the remainder as the participant `NOT_OWNED`. `VOID` Ownerships count nowhere.
- **Exact first, then one rounding per item:** an item's `lineAmount` of A cents is distributed over its participants by their exact shares, by **largest remainder** (§27.4's method, P2-D10):
  - every participant first gets `floor(|A| × w)` cents; the rest (fewer cents than participants) goes one each to the largest fractional remainders;
  - **ties:** the larger share first (P7-D7: "the rest on the largest share"), then `ownerPartyId` ascending, `NOT_OWNED` last;
  - a negative A (a refund, a repayment) is distributed by its absolute value, and the sign is restored on each part (as §41.6);
  - all of it in integers and fractions, never floating point. Each part is within one cent of the exact `A × w`, and the parts sum to A exactly.
  
  **The rounding happens per item, and only there.** This deviates from the plan's wording "rounded half-up to the cent, with the rest on the largest share", which can give a part of the wrong sign (open question 1).
- **Everything above the item is summed, never distributed** (§27.4's F4b): an owner's line is the sum of the owner's item parts, an owner's section totals the sum of the owner's lines, the owner's result Einnahmen − Werbungskosten. So for every item, line, total and the result, **the owners' figures plus `NOT_OWNED` sum exactly to the property's.** A property test proves it.
- **Example** (synthetic): owners A and B with `"1/2"` each, `ownerPartyId` A < B. A rent of 750.01: A 375.01, B 375.00. A refund of 0.03 in `MAINTENANCE`: A −0.02, B −0.01.
- **An owner change during the year** (§26.2): each item takes the owners of its own share date. A sells to C on 1 July: the items of January to June are A's and B's, those from 1 July are B's and C's. A's view of the year holds A's items only, and A's result is that half-year's. Nothing is pro-rated by days: an item belongs to the owners of its date.
- **An owner's tenure** (for § 82b): the continuous run of `VALID` Ownerships of the same Party on this PropertyReference that holds the share date. It ends on the last `validUntil` of the run. A Party whose Ownership is closed and continued by a new one the next day (a share that changes from `"1/2"` to `"1/1"`, §26.2) has not ended its tenure.
- **§ 82b, the per-owner fold (§58B open question 10, P7-D6):**
  - each base part P_k of §58B (k = 0 … n−1, years F … F+n−1, before any fold) is distributed over the participants on the source's date as above;
  - an owner whose tenure ends in a year E < F+n−1 deducts, in E, their parts of E and of every later year; in the years after E they have none (§ 82b Abs. 2 EStDV: the rest in the year of the sale);
  - an owner whose tenure does not end within the distribution keeps their parts in their years;
  - the `NOT_OWNED` part stays in its year;
  - the property's part of a year is the sum (above).
  - Example (synthetic): a repair of 9,000.00 in F over 3 years; A and B `"1/2"` each on its date; B sells, `validUntil` 30.06. of F+1. Base parts 3,000.00 each, 1,500.00 to each owner. A: 1,500.00 in F, F+1 and F+2. B: 1,500.00 in F, 3,000.00 in F+1, none in F+2. The property: 3,000.00, 4,500.00, 1,500.00, flagged `DISTRIBUTION_FOLDED_PER_OWNER` in F+1 and F+2. The buyer has no part.
  - **To verify** (checklist A5): that a co-owner's rest is deducted in their sale year by that co-owner alone (open question 6).
- **`share` in an item** at the owner level: `{ ownershipId, share, amount }`, the Ownership on the share date, its reduced share and the owner's part. An item of the year in which the owner does not take part is not in the owner's view.
- **`OWNERSHIP_INCOMPLETE`** (a flag of the year): an item's share date has shares summing to less than 1. `details: { itemCount, notOwnedTotal, firstDate }`. The property's figures are complete; the owners' are not (§26.1 completeness).
- **`SHARE_DATE_OUTSIDE_TAX_YEAR`** (a flag of the item): its share date lies outside `year` and the Ownerships on that date differ from those on the nearest day of `year` (1 January or 31 December). `details: { shareDate, nearestDayOfYear }`. Informative: it marks the case of open question 2.

### Not attributed ("nicht zugeordnet")

- **What:** a deposit closing of `year` whose PropertyReference is `null` and that counts by the deposit (`CLOSED`, a retained amount > 0), its classification fitting or not (`NOT_COUNTED` with `CLOSING_CHANGED`, open) (§58A, flag `NO_PROPERTY_REFERENCE` with `details.reason`; since VC-X-51, §58J).
- **Where it is listed** (never dropped, never summed):
  - `SEVERAL_PROPERTY_REFERENCES`: in the view of each PropertyReference in `details.candidates`;
  - `NO_RECONCILED_RENT`: in the view of **every** PropertyReference of the Realm, since DE knows no link to any of them without MRE (open question 4).
- **Each entry** is an item as below, with `lineAmount` `null`, the reason and `href` (`/api/v1/security-deposits/{id}/tax-meaning`). Its classification (`RETAINED_DEPOSIT_*` or not) is shown but summed nowhere: the property it belongs to is not known.
- At the owner level it is listed the same way, with `share` `null`.
- A year with such an entry carries the flag `UNATTRIBUTED_ITEMS` (`details.count`).

### The anschaffungsnahe check in the view (§58B)

- **The view does not recompute the check.** Each item carries the check's flags exactly as its tax-meaning read does (`ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN`, `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE`, `VAT_NOT_SEPARATED`; `suggestion`), from the same derivation in the same snapshot.
- **DE changes nothing on its own** (§58B open question 8): an item above 15 % keeps its treatment and is summed as it is; the flag and the `suggestion` make the year not final until a person decides.
- **`acquisitions`:** one entry per Acquisition of the PropertyReference that is not `CANCELLED` and whose window (§58B) overlaps `year`: `{ acquisitionId, transferDate, window: { from, until }, status, final, notFinalReasons, href }`, with `href` `/api/v1/acquisitions/{acquisitionId}/anschaffungsnahe-herstellungskosten`. No sums, basis or threshold: those are the check's own read.
- **Maintenance paid from the Hausgeld (§58B open question 12) is not picked up here** (VC-X-56, §58M Amendment, amends this for a line a person classified `CAPITALIZED` on the check: its reversal and item are figures of the view). It is an input of the check, not of the view: the view never adds a statement's cost lines (they are in the Hausgeld paid), and counting them for the 15 % belongs in the check's own read, with its own dating, unit share and verification (A2). Doing it in the view would compute the check in two places. The view shows the check's `NOT_FINAL` with `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` through `acquisitions[].notFinalReasons`. **Proposal:** it stays a follow-up of VC-7-03 (open question 5). Counted by the check since VC-X-27 (§58M); the view still never adds a cost line. VC-X-56 (§58M "Amendment: the Hausgeld maintenance share above 15 %", implemented 2026-12-20, #535, migration 0083) adds a line classified `CAPITALIZED` on the check: a negative entry in `WEG_HAUSGELD` and the line in `capitalized`.

### `ATTRIBUTION_INPUT_CHANGED` (§58A)

A correction of a `RentalContractReference`'s `rentDueDays` moves the tax year of rent derived on read; nothing per split records it (§58A). The view flags each year whose items such a correction moved.

- **The data read:** the AuditRecords with `entity_type` `RentalContractReference` and `action` `AMENDED` whose `metadata.changedEntries` is not empty, of every reference whose `mreTenantId` is the Tenant of a candidate item (below), by `audit_record_entity_idx` (`entity_type`, `entity_id`). The references are read in the Realm, so an AuditRecord of another Realm is never read.
- **The lists before and after each amendment:** from the reference's current `rentDueDays`, going back through its `AMENDED` records, newest first (`new_version` descending): the list before an amendment is the list after it with each changed entry undone (`to` removed, `from` restored; `{ validFrom, from, to }`, §58A). The `CREATED` record's `rentDueDays` must equal the oldest list reached; otherwise the view flags `ATTRIBUTION_HISTORY_INCONSISTENT` (details: the reference) and does not use that reference's history.
- **The candidate items:** the counting rent splits (`RENT_BASE`, `RENT_OPERATING_COST_ADVANCE`) of the PropertyReference with a `CONFIRMED` reconciliation of that Tenant (§58A), booked in either window of `year`'s edges: 22 December of `year`−1 to 10 January of `year`, or 22 December of `year` to 10 January of `year`+1. Outside the windows `rentDueDays` decides nothing.
- **When a year is flagged:** for an amendment with the lists B (before) and A (after) and a candidate item, its effective tax year is computed twice by `DE_CASH_TIMING`, with B and with A, everything else as read now. The year `year` is flagged when the two differ, one of them is `year`, **and the amendment was recorded after 31 December of `year`** (its `amendedAt`, Europe/Berlin). An amendment recorded while `year` was still running cannot have changed a filed return of `year`, so it raises nothing for `year` (review on #168).
  - A classification's `taxYear` override wins under both lists, so it moves nothing and raises nothing.
  - Adding an entry with a later `validFrom` changes no earlier term, so it raises nothing (§58A). An amendment of `notes` or `sourceReferences` alone has no `changedEntries`.
- **The flag** (of the year): `ATTRIBUTION_INPUT_CHANGED` with `details: [{ rentalContractReferenceId, auditRecordId, amendedAt, changedEntries, items: [{ sourceId, yearBefore, yearAfter }] }]`. An item now in `year` carries the flag too; one moved out is named in the details only. Of the two years an item moved between, each year whose 31 December the amendment postdates is flagged: both when it was recorded after the later year's end, only the earlier one when it was recorded during the later year (§58E, review of #218).
- **It stays:** it is derived from the history, so it shows as long as the history does. DE does not know which years were filed; the flag says that a filed year may be affected, and `auditRecordId` with `amendedAt` lets the user judge whether their return predates the change. An acknowledgement is not part of VC-7-04 (open question 7; backlog VC-X-28). **Specified in §58E (VC-X-28, not implemented):** an acknowledgement per PropertyReference, year and change, matched by the change's fingerprint, makes the flag informative; a new or changed change is open again.
- **Other inputs of the attribution** (a reconciliation confirmed or removed, a Loan's schedule changed by a new or voided period) also move items silently. They are not flagged in VC-7-04 (open question 8). **Specified in §58E (VC-X-28, not implemented):** a reconciliation confirmed or released and a Loan terms period added or voided, by the same rule (before and after the AuditRecord, recorded after 31 December of `year`).

### Flags and the review section

- **`flags`** of the year: `DEPRECIATION_NOT_AVAILABLE` (always in Phase 7; from VC-8-05 only when no AfA is computable, below), `ATTRIBUTION_INPUT_CHANGED`, `ATTRIBUTION_HISTORY_INCONSISTENT`, `OWNERSHIP_INCOMPLETE`, `UNATTRIBUTED_ITEMS`, `LOAN_INTEREST_NOT_ATTRIBUTED`, `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` (an entry of `acquisitions` with `final: false` or `NOT_COMPUTABLE`). Flags are `{ code, details }`.
- **`LOAN_INTEREST_NOT_ATTRIBUTED`** (VC-7-05 review on #171): the year has interest of an allocated Loan (above, "What the view reads") that no line holds. `details: { loanIds, interestTotal, splitIds }`: the Loans (sorted), the sum of their interest splits of `year` (an `OUTFLOW` positive; 0027 allows no other but a reversal, which does not count) and the splits (sorted). `interestTotal` is the Loans' interest of the year as booked, not this property's share of it: the allocation's share and period are not applied, and VC-X-29 decides the share. The flag is shown at the owner level too, with the same details. It is open, so the year's figures are not presented as complete while it stands. **Narrowed by §58D (VC-X-29, implemented):** the same keys and level, but only for the interest splits that no usable set covers on their booking date. Attributed interest no longer raises it.
- **The items' flags** are their meanings' flags (§55, §58A, §58B) as they are, plus `NEEDS_REVIEW` (the meaning's `reviewState`), `UNCLASSIFIED` (no treatment), `DISTRIBUTION_FOLDED_PER_OWNER` and `SHARE_DATE_OUTSIDE_TAX_YEAR` (above).
- **`review`** summarises them: `{ final, open: [{ code, count }], info: [{ code, count }], reviewStates: { SUGGESTED, USER_CONFIRMED, ADVISOR_CONFIRMED, NEEDS_REVIEW } }`, with each code once and `count` the number of items (or 1 for a flag of the year). A flag is **open** (it needs a person, P7-D8) or **informative**:

| Flag | Level |
|---|---|
| `DEPRECIATION_NOT_AVAILABLE`, `ATTRIBUTION_INPUT_CHANGED`, `ATTRIBUTION_HISTORY_INCONSISTENT`, `OWNERSHIP_INCOMPLETE`, `UNATTRIBUTED_ITEMS`, `LOAN_INTEREST_NOT_ATTRIBUTED`, `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` | open |
| `NEEDS_REVIEW`, `UNCLASSIFIED`, `CLASSIFICATION_ON_CORRECTED_SPLIT`, `PREDECESSOR_CLASSIFIED`, `REFUND_YEAR_UNKNOWN`, `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` | open |
| `LOAN_BORROWER_NOT_OWNER` (§58D Amendment of 2026-12-27, VC-X-146, rule 6; implemented) | open |
| `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` (§58D, VC-X-29, decided 2026-10-31, third set; implemented), `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` (§58D, decided 2026-11-01; implemented as specified) | open (the first until its confirmation is recorded: §58E, VC-X-28, specified, not implemented) |
| `INTEREST_CAPITALIZED_CONDITIONS_MISSING`, `CONSTRUCTION_PERIOD_DATE_OUTSIDE` (§59E, VC-X-36; implemented) | open |
| `CONSTRUCTION_PERIOD_TREATMENT_MIXED` (§59E, VC-X-36; implemented) | open while the record is not `ADVISOR_CONFIRMED`; then informative (`details.recordReviewState`) |
| `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` | open while the item's treatment is not `CAPITALIZED`; then informative |
| `ATTRIBUTED_BY_10_DAY_RULE`, `DUE_DATE_ASSUMED`, `ECONOMIC_PERIOD_ASSUMED`, `NO_ECONOMIC_PERIOD`, `WITHDRAWAL_DATE_ASSUMED`, `WEG_FINANCIAL_YEAR_NOT_CALENDAR` | open while the item's `origin` is `DEFAULT`; informative once a classification in `USER_CONFIRMED` or `ADVISOR_CONFIRMED` stands for it (the person saw the attribution) |
| `NOT_COUNTED` (§58I open question 4, decided 2026-11-03; VC-X-50, implemented) | open with `details.reason` `CLOSING_CHANGED` (a deposit closed anew since its classification) or `details.notCountedReason` `USE_CHANGED` (a WEG use changed since its classification): the source is not summed until it is classified anew; informative for every other reason |
| `VAT_NOT_SEPARATED`, `RULE_SUPERSEDED`, `WEG_SPENDING_POSSIBLY_TWICE`, `USES_EXCEED_PAID`, `DISTRIBUTION_ENDED`, `OWNERSHIP_PARTLY_ENDED`, `DISTRIBUTION_FOLDED_PER_OWNER`, `SHARE_DATE_OUTSIDE_TAX_YEAR` | informative |

  - `VAT_NOT_SEPARATED` matters for the 15 % only; the check's `NOT_FINAL` (`GROSS_AMOUNTS`) carries it to the year as `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`.
  - `SUGGESTED` is not open by itself: a default is the rule's meaning, shown as such (`reviewStates` counts it).
- **`final`** is true only without an open flag. **In Phase 7 it is always false**, since `DEPRECIATION_NOT_AVAILABLE` is always open: a year is never presented as final before its AfA (P7-D8, domain-model §45). The view is shown all the same, with every open flag. VC-8-05 makes `final` reachable and lists every flag that blocks it (below).

### The AfA block

**Phase 7 (VC-7-04); replaced by VC-8-05** ("VC-8-05: the AfA in the view", below):

- `depreciation: { status: "DEPRECIATION_NOT_AVAILABLE", amount: null, note }` until Phase 8 derives the schedules (P7-D8; roadmap Phase 8 "feeds the tax-year view").
- `result.basis` is `BEFORE_DEPRECIATION` ("vor AfA"). Phase 8 fills `amount`, adds it to the Werbungskosten and changes the basis; ACC8 proves it.
- `capitalized` lists what this year adds to the AfA basis; Phase 8 decides how it is depreciated. It is not summed into the result.

### Response

```text
{
  propertyReferenceId, year, ownerPartyId, level: "PROPERTY" | "OWNER", computedOn,
  einnahmen:      { total, lines: [Line] },
  werbungskosten: { total, lines: [Line] },
  depreciation:   { status, amount, note },
  result:         { amount, kind: "SURPLUS" | "LOSS" | "ZERO", basis: "BEFORE_DEPRECIATION" },
  capitalized:    { total, items: [Item] },
  notInView:      { items: [Item] },
  unclassified:   { items: [Item] },
  notAttributed:  { items: [Item] },
  acquisitions:   [Acquisition],
  owners:         [{ ownerPartyId, ownershipIds, einnahmen, werbungskosten, result, capitalized }] | null,
  notOwned:       { einnahmen, werbungskosten, result, capitalized } | null,
  flags, review, ruleVersions
}
```

- **`Line`:** `{ taxCategory, total, itemCount, subtotals, items }`; `subtotals` is `{ immediate, distributed82b }` on `MAINTENANCE` and `WEG_SPENDING`, else `null`.
- **`Item`:** `{ sourceType, sourceId, sourcePosition, transactionId, date, dateSource, taxYear, direction, amount, lineAmount, taxCategory, treatment, reviewState, origin, classificationId, rule, treatmentRule, attribution, refund, distribution, suggestion, share, flags }`:
  - `date` is the booking date, closing date, withdrawal or use date; `dateSource` as §58B (`BOOKING`, `CLOSING` for the two of §58A);
  - `direction` is the split's, else `null`; `amount` is the source's amount (non-negative; for a § 82b part the whole source); `lineAmount` is signed, what counts in `year` at this level (at the owner level the owner's part). In `notInView`, `unclassified` and `notAttributed` it is `null`: nothing there counts;
  - `rule`, `treatmentRule`, `attribution`, `refund`, `distribution`, `suggestion` as the source's tax-meaning read (§55, §58A, §58B);
  - `share` is `null` at the property level; at the owner level `{ ownershipId, share, amount }`, with `amount` `null` where `lineAmount` is.
- **Order:** items in a place as the per-property list (§58B: by date, then splits, deposit closings, withdrawals, uses, then `sourceId`, `sourcePosition`). `owners` by `ownerPartyId`; `owners` and `notOwned` are `null` at the owner level, and `notOwned` is `null` when nothing is unowned.
- **`owners`** (property level): one entry per Party taking part in an item of the year, with their totals. With `notOwned` they sum exactly to the property's figures, so a reader checks the reconciliation without a second call.
- **`ruleVersions`:** every rule version an item or an `acquisitions` entry names (`rule`, `treatmentRule`, `attribution.rule`, `distribution.rule`, the check's `rule`), each once: `[{ ruleCode, version, title, legalBasis, status, itemCount }]`, by `ruleCode`, then `version`. `status` as §58; a version that is `SUPERSEDED` today is shown, never replaced (P7-D1).
- **Example** (synthetic, property level, abridged): rent 9,000.00, advances 1,800.00, interest 3,200.00, Hausgeld without reserve 1,500.00, a repair of 600.00 → Einnahmen 10,800.00, Werbungskosten 5,300.00, result 5,500.00 `SURPLUS`, basis `BEFORE_DEPRECIATION`; principal of 2,400.00 in `notInView`.
- **VC-8-05** changes `werbungskosten.lines` (two AfA lines, `line` on every line), `depreciation`, `result.basis`, `capitalized` (each item's `component`), the owners' totals, `flags`, `review` and `ruleVersions`: "Response (VC-8-05)" below.

### Limits and performance

- **Unpaged:** a year of one PropertyReference is bounded (12 rents and advances per Tenant, a few debits per Loan and WEG, a handful of other sources), and a figure must be checkable against all its items at once.
- **Cap:** at most 5,000 items over all places, `notInView` and `unattributed` included, since the response carries them (counted before the meanings are derived). Above it, `409 CONFLICT` with `reason = "TAX_YEAR_TOO_LARGE"`. VC-8-05 counts the AfA components too (decided 2026-10-31, below). §55's paged list remains the way to read such a year. The cap is far above a private landlord's year (a building of 30 units has about 1,000).
- **Indexes:** the list and the view select splits by `transaction_split.property_reference_id`, which has no index today (§55's list filters it in full). Migration **0048** adds `transaction_split_property_reference_idx ON transaction_split (property_reference_id, transaction_id) WHERE property_reference_id IS NOT NULL`, serving both. Everything else has its index: Ownerships (`ownership_property_reference_idx`), memberships, statements and assessments by membership, deposits by Realm, reconciliations by Transaction (0030's keys), AuditRecords (`audit_record_entity_idx`), classifications per source. A test reads the plan of the view's split query.
- **Migration 0048** has nothing else: no table, no column, no trigger. `down` drops the index.

### No cash mutated

- **The read writes nothing.** Its transaction is `READ ONLY`, so a write inside it fails (`25006`).
- **Counter-check** (extended by VC-8-05 to the Depreciation tables, below): a test records every row with its `version` of `ledger_transaction`, `transaction_split`, `tax_classification`, `security_deposit`, `weg_annual_statement`, `weg_special_assessment`, `acquisition`, `land_building_allocation`, `ownership`, `rental_contract_reference`, `loan`, `loan_terms`, `loan_allocation_set` and `loan_allocation` (the last four since the VC-7-05 review), and the count of `audit_record`, before and after views at both levels and of three years. All are equal. A second test proves the mechanism: a write issued inside the view's transaction is refused.

### Tests (VC-7-04)

- **Domain:**
  - the placement of every `taxCategory` and `treatment` of the table, and the registry test that no registered line is left unplaced;
  - signs: a repayment on an income line; a refund of the same year, of an earlier year (`REFUNDS_OF_EARLIER_YEARS`) and of an unknown year; a refund of a `CAPITALIZED` source;
  - `subtotals` with a § 82b part and an immediate repair on `MAINTENANCE`;
  - per owner: largest remainder with the ties (larger share, then `ownerPartyId`, `NOT_OWNED` last); a negative item; 7 owners of `"1/7"` and 0.05 (no part negative, open question 1); `NOT_OWNED`; the owners' figures plus `notOwned` equal the property's for every item, line, total and the result (a property test over random shares, up to 20 owners and denominators up to 10,000, and random signed amounts);
  - the per-owner § 82b fold: the example above; an owner whose tenure continues through a new Ownership (no fold); every owner ending (as §58B); a buyer with no part;
  - `ATTRIBUTION_INPUT_CHANGED`: the lists rebuilt from the AuditRecords; an amendment moving a January rent out of and into the year; a later `validFrom` added (no flag); a `taxYear` override (no flag); an amendment recorded on 31 December of `year` (no flag for `year`) and on 1 January of `year`+1 (flag); an inconsistent history;
  - the levels of the review table, and `final` always false in Phase 7.
- **Repository:**
  - the view's items equal §55's list for the same year, per source;
  - the deposits not attributed: both reasons, in the candidates' views and in every view;
  - the cap (5,001 items → `TAX_YEAR_TOO_LARGE`, 5,000 → `200`);
  - one snapshot: a classification committed between two reads of the view's transaction is not seen;
  - the plan of the split query uses `transaction_split_property_reference_idx`;
  - migration 0048 `up` and `down` (under `MIGRATION_ADVISORY_LOCK`, `{ timeout: 30_000 }`);
  - the counter-check "no cash mutated" above.
- **API:** every `400`; `404` for the PropertyReference and for `ownerPartyId`; `NOT_AN_OWNER_IN_YEAR`, and an owner by an item only (a rent attributed by the 10-day rule); the DTO of each place; no `ETag`.
- **End to end** (synthetic values only), one PropertyReference of a WEG unit:
  - **two owners and an owner change:** A and B `"1/2"` each from 2026-01-01; B sells to C effective 2027-07-01 (§26.2). Rent of 750.01 a month and advances in 2027: A's, B's and C's views of 2027, B's ending in June, C's starting in July, each figure × the share on its date, and A + B + C = the property's figures to the cent;
  - **a 10-day-rule item at the year boundary:** the January 2028 rent paid on 2027-12-29, with a `RentalContractReference` whose `rentDueDays` has day 3 from 2026-01-01: in the view of 2028, not of 2027, with `ATTRIBUTED_BY_10_DAY_RULE` (open), shared by A and C (the owners on 2027-12-29). In a variant where A sells to D effective 2028-01-01, it stays A's and C's, carries `SHARE_DATE_OUTSIDE_TAX_YEAR`, and A may open the view of 2028;
  - **a § 82b part:** a repair of 9,000.00 booked on 2027-09-15 (A and C), elected over 3 years: 3,000.00 in each property view of 2027–2029, in `subtotals.distributed82b`, 1,500.00 each to A and C. In a variant where C sells to D effective 2028-07-01: C's 1,500.00 of 2029 falls into 2028 (C 3,000.00), the property shows 4,500.00 in 2028 and 1,500.00 (A's) in 2029, flagged `DISTRIBUTION_FOLDED_PER_OWNER`, and D has no part;
  - **a capitalised item:** a repair classified `CAPITALIZED`: in `capitalized`, not in the Werbungskosten, the result unchanged by it;
  - **a refund:** a `MAINTENANCE` refund of 2026 received in 2027 with `refundOfYear` 2026: on `REFUNDS_OF_EARLIER_YEARS` in 2027; a refund of 2027 reducing `MAINTENANCE`;
  - **a retained deposit "nicht zugeordnet":** a deposit of a Tenant whose rent is booked on two PropertyReferences, closed in 2027 with a retained amount: in `notAttributed` of both views, in neither total, with `UNATTRIBUTED_ITEMS`; and one with no reconciled rent, in every view of the Realm;
  - **`ATTRIBUTION_INPUT_CHANGED`:** the January 2028 rent above; then `rentDueDays` amended from day 3 to day 15: the rent moves to 2027; both views are flagged, the 2027 view lists it, the 2028 view names it in the details. **Counter-check:** an amendment adding an entry from 2030 flags nothing;
  - **the anschaffungsnahe check:** §58B's scenario above 15 %: the summed items keep their treatment and are flagged, `acquisitions` names the check with `final: false`, and the year is `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`;
  - **counter-checks:** a `WEG_RESERVE_CONTRIBUTION` split, principal and a deposit are in `notInView`, never in a total; a statement's cost line is in no place; the per-property `result` equals the sum of the placed `lineAmount`s;
  - **no cash mutated:** the counter-check above around the whole scenario;
  - **Realm isolation:** a PropertyReference of another Realm `404`; an `ownerPartyId` of another Realm `404`; another Realm's deposit with `NO_RECONCILED_RENT` in none of this Realm's views; another Realm's `RentalContractReference` amendment raises nothing.

### As implemented (VC-7-04)

- **Code:** the view (`domains/taxation/tax-year-view.ts`: placement, signs, participants, the per-item rounding through `largestRemainder` of `domains/acquisition/owner-allocation.ts`, the per-owner § 82b fold on VC-7-03's `continuousOwners()`, flags, review, `ruleVersions`) and `ATTRIBUTION_INPUT_CHANGED` (`attribution-changes.ts`), both pure; `PostgresTaxClassificationRepository.readTaxYear` reads the input in one `REPEATABLE READ READ ONLY` snapshot (`taxYearSnapshot`), sharing `yearItems` with §55's list, so the view's items are the list's by construction; the use case `getTaxYearView` (`application/tax-classifications.ts`) runs the order of checks; the route in `api/tax-classifications.ts`; `OwnerPartyNotFoundError`, `NotAnOwnerInYearError` and `TaxYearTooLargeError` in the central table `api/error-answers.ts`; migration `0048_tax_year_view` (the index only). Tests: `tax-year-view.test.ts` (domain, with the property test), `tax-year-view-repository.test.ts` (list equality over three years, deposits, cap, snapshot, plan, 0048 `up`/`down`, no cash mutated), `api/tax-years.test.ts`, `tax-year-view.e2e.test.ts`.
- **The decisions on the open questions** 1–9 are applied as written above.
- **Decisions where §58C leaves room, and deviations:**
  - **The cap is counted after the derivation**, not before: whether a split booked in a window at the year's edges, or an earlier § 82b source, is an item of `year` is known only from its derived tax year (10-day rule) or the per-owner fold. The derivation reads in batches, so a too-large year costs one derivation; the count is exact (lines, `capitalized`, `notInView`, `unclassified` and the deposits not attributed). As specified, `NOT_AN_OWNER_IN_YEAR` (step 4) is decided before the cap (step 5).
  - **A list item that does not count** (`counts: false`: a deposit closed again since its classification, `CLOSING_CHANGED`; a use changed since its classification, `USE_CHANGED`) is in §55's list as implemented, so "not in the list" does not hold for these two. The view lists them in `unclassified` (never summed, with their `NOT_COUNTED` flag, which is **open** for these two reasons: the year is not final until the source is classified anew; §58I open question 4, decided as proposed, Entscheidung des Projektinhabers, 2026-11-03, implemented by VC-X-50) rather than dropping them silently; the list equality test holds per source. A deposit closed again since its classification **without a PropertyReference** is in no PropertyReference's list; the view lists it in `notAttributed` beside the other deposits not attributed, with the same open `NOT_COUNTED` (since VC-X-51, §58J; Entscheidung des Projektinhabers, 2026-11-03).
  - **An earlier § 82b source without a §58B part in `year`** whose per-owner fold still has one (the `NOT_OWNED` part keeps its year where §58B's fold moved it, when every owner's tenure ends) is read beside the list and shown; the list is unchanged. With every owner ending in the same year, the per-owner fold equals §58B's (tested); owners ending in different years give the per-owner figures, flagged `DISTRIBUTION_FOLDED_PER_OWNER`.
  - **`DISTRIBUTION_FOLDED_PER_OWNER`** is raised on an item whenever the property's folded `lineAmount` differs from §58B's `yearAmount` of `year`; `details.owners` lists every owner whose tenure ends within the distribution with the year their rest falls into.
  - **A Party with two `VALID` Ownerships on one day** takes part once with the shares summed; `share.ownershipId` is the lowest of them, `ownershipIds` lists all.
  - **`OWNERSHIP_INCOMPLETE.details.notOwnedTotal`** is `NOT_OWNED`'s result (its Einnahmen parts minus its Werbungskosten parts); `itemCount` counts every item with a `NOT_OWNED` part, listed ones included. `notOwned` is non-null as soon as any item of the year has a `NOT_OWNED` participant.
  - **`owners`** (property level) lists every Party with a part in an item of any place (listed items included); their lines carry `total`, `itemCount` and `subtotals` without items. `NOT_AN_OWNER_IN_YEAR` uses the same participation.
  - **`SHARE_DATE_OUTSIDE_TAX_YEAR`** compares the ids of the `VALID` Ownerships covering the share date and the nearest day of `year`; it applies to every item, so a § 82b part of a later year is flagged only when an owner change lies between the source's date and 1 January.
  - **`ATTRIBUTION_INPUT_CHANGED`:** one flag of the year with the array of §58C as `details` (`amendedAt` as an ISO timestamp, the AuditRecord's `occurred_at`); the item now in `year` carries a flag of the same code with its own entries (`yearBefore`, `yearAfter`). Candidates are the counting `RENT_BASE` and `RENT_OPERATING_COST_ADVANCE` splits with exactly one `CONFIRMED` reconciliation term (with none or several, `rentDueDays` decides nothing, §58A). An undo whose `to` does not match the list after the amendment, a missing `CREATED` record, or an oldest list unequal to `CREATED`'s, each make the reference `ATTRIBUTION_HISTORY_INCONSISTENT` (one flag per reference, `details.rentalContractReferenceId`). The year flag is shown at the owner level too, unfiltered.
  - **Review:** a flag the table does not name (`DATE_IS_BOOKING_DATE`, `NO_PROPERTY_REFERENCE`) is informative; a code may appear in both `open` and `info` when its level depends on the item; `open` lists the year's flags first, then the items' codes alphabetically. `reviewStates` and the counts cover every item of the level's view, the deposits not attributed included.
  - **`ruleVersions.itemCount`** counts the items naming the version (an item naming it twice counts once) and the `acquisitions` entries; `title`, `legalBasis` and `status` come from the registry.
  - **The item DTO** adds, on an entry of `notAttributed` only, `reason`, `candidates` and `href`; `attribution` of a split also carries `bookingYear`; `distribution.ownerParts` appears at the owner level only. `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL.details` is `{ acquisitionIds }`; `UNATTRIBUTED_ITEMS.details` `{ count }`; `DEPRECIATION_NOT_AVAILABLE.details` `{}`.
  - **`400`:** a malformed id and `year` are reported together with the query's errors; an unknown query parameter is named by itself (`field: "zzz"`, `code: "INVALID_FORMAT"`; §58W, VC-X-61; until VC-X-61 it read `field: "(body)"`). `ownerPartyId` of another Realm, and a malformed one that reaches the use case, is `404` with `details.ownerPartyId`.
  - **The end-to-end scenario of `ATTRIBUTION_INPUT_CHANGED`** lies in 2027/2028, after the test clock (2026): an amendment recorded "today" therefore raises nothing (the 31-December rule, shown in the test), and the test then moves the AuditRecord's `occurred_at` to 2029 to stand for a correction made after the returns. Principal booked against a Loan (`LOAN_PRINCIPAL` with a `loanId`) and deposit cash never carry a PropertyReference (0027, 0038), so the e2e counter-check shows them in no place of any view; the `WEG_RESERVE_CONTRIBUTION` split is in `notInView`. *(Corrected in the VC-7-05 review: a `LOAN_PRINCIPAL` split **without** a `loanId` may carry a PropertyReference, and then lands in `notInView` as `NOT_RELEVANT`, as ACC7's principal does; only one with a `loanId` cannot.)*
  - **No new rule, no stored field:** the view applies `DE_CASH_TIMING@1` only to recompute the candidates' years under the rebuilt lists.
- **Follow-up: the level on the item flags** (Entscheidung des Projektinhabers, 2026-11-09; §58T "Follow-up: the level on the money item flags"): every item flag of the view is now `{ code, level, details }`, `level` `OPEN` or `INFORMATIVE`, on every item kind: the cash items of `einnahmen.lines[].items[]` and `werbungskosten.lines[].items[]`, `capitalized.items[]`, `notInView.items[]`, `unclassified.items[]` and `notAttributed.items[]` (deposits and Loan interest), at the property and the owner level; the AfA items have carried it since §58T's follow-up of 2026-11-07. A money item's flag is judged per raised flag, its details included, by `flagIsOpen`, the rule `review.open` / `review.info` count by (`leveledFlag`, `domains/taxation/tax-year-review.ts`), so an item flag's level and the review never disagree. Totals, `final`, `review`, the codes and their details are unchanged; the year's `flags`, `depreciation.assets[].reasons`, `depreciation.gaps[]` and `capitalized.items[].component.reasons` are not item flags and keep their shape. The decision, verbatim: „**Ja, eigener kleiner PR.** Derselbe Grund wie bei den AfA-Posten: ein Client soll Flags an Posten in einer Form lesen, mit `level` überall. Wenn danach noch eine Postenart ohne `level` übrig ist, gehört sie in denselben PR, nicht in einen dritten.“

### As implemented (VC-7-05 review on #171)

- **`LOAN_INTEREST_NOT_ATTRIBUTED`:** `readTaxYear` reads `allocatedLoanInterest` in the same snapshot: the counting splits (`countingSplits`, §55) of category `LOAN_INTEREST` whose `loanId` names a Loan with a `VALID` `loan_allocation_set` holding an entry for the PropertyReference, selected by the same booking-date windows and `taxYear` override as `yearItems`, then derived by `meaningsOf` (the list's derivation, with the Loan's schedule) and kept when the tax year is `year`. `buildTaxYearView` raises the open year flag from them at both levels. They are not items: the cap, the places, `owners` and `review.reviewStates` do not count them.
- **Scope, deliberately coarse:** any `VALID` set naming the PropertyReference counts, whatever its `validFrom` or share, and the total is the Loan's whole interest of the year. Over-flagging only keeps a year open; which set and share apply, and how the interest is then placed per property and per owner, is VC-X-29's decision. The per-owner share of the total is not computed. **Decided in §58D and implemented (VC-X-29):** the set valid on the booking date, its share by largest remainder, then the owners on the booking date. The flag only for interest without a usable set.
- **Tests:** domain (`tax-year-view.test.ts`: the flag at both levels, open, summed nowhere); repository (`tax-year-view-repository.test.ts`: raised for the allocated Loan's counting interest of the year; not for interest of another year or overridden to another, an unconfirmed or corrected Transaction, principal, a Loan allocated elsewhere, without a set, or with a `VOID` set); ACC7 (a debit with `loanId`: the flag with its Loan, 450.00 and split, in `review.open`, in no place and no figure; not in 2028). Mutations run: the flag never raised, the year filter, the counting filter and the allocation filter dropped each turn the repository test red.

### Decisions on the open questions (project owner, review on #168)

All nine proposals were accepted; with these conditions, now written into the sections above:

1. **Rounding:** largest remainder, ties to the larger share, then `ownerPartyId`, `NOT_OWNED` last. P7-D7 in `phase-7-plan.md` is amended to match.
2. **Share date stays the booking date** (§ 11 EStG moves the year, not the person: the income is whoever's it flowed to). `NOT_AN_OWNER_IN_YEAR` is derived from the participants of the year's items as well as from the Ownerships of the year (order of checks, step 4), so a seller can open the view of a year in which they have an item.
3. **`NOT_RELEVANT` in `notInView`:** listed, never summed; these items count against the cap.
4. **A deposit without a PropertyReference:** `NO_RECONCILED_RENT` in every view of the Realm, `SEVERAL_PROPERTY_REFERENCES` in each candidate's, never summed, with `UNATTRIBUTED_ITEMS`. Once a classification may name a `propertyReferenceId` (§58A, later), it leaves the other views.
5. **Maintenance paid from the Hausgeld:** not in VC-7-04; the view shows the check's `NOT_FINAL`. Follow-up: backlog **VC-X-27**, with A2 as its VERIFY point. Counted by the check since VC-X-27 (§58M); the view still never adds a cost line.
6. **§ 82b per owner on the tenure:** a share change without a sale folds nothing; the seller of a share deducts their rest in the year of the sale; the buyer has no part. §58B now uses the same tenure. **Still a VERIFY point (checklist A5)** for the tax advisor; the spec does not present it as settled.
7. **`ATTRIBUTION_INPUT_CHANGED` without a reset** in Phase 7. `details` carries `auditRecordId` and `amendedAt`, and only an amendment recorded after 31 December of the year flags it. An acknowledgement per year comes before Phase 8 (backlog **VC-X-28**; specified in §58E).
8. **Other silent inputs** (a reconciliation confirmed or removed, a Loan terms period added or voided): a follow-up, together with the acknowledgement, in **VC-X-28**, since both read the AuditRecords the same way (specified in §58E).
9. **The cap of 5,000 items, unpaged:** `TAX_YEAR_TOO_LARGE` names the count and the paged list in `details`.

The proposals as written before the decisions:

1. **The rounding rule of P7-D7.** "Rounded half-up to the cent, with the rest on the largest share" can give a part of the wrong sign: 7 owners of `"1/7"` and an item of 0.05 → 0.0071… each, half-up 0.01 each, 0.07 in all, so the rest −0.02 falls on the largest share and gives it −0.01. **Proposal:** largest remainder, as §27.4 (P2-D10) and §41.6 already do, with the ties on the larger share first, so P7-D7's "the rest on the largest share" still decides ties. The sums reconcile exactly either way; this way every part is within one cent of the exact value and has the item's sign.
2. **The share date of an item attributed to another year.** P7-D7 takes the booking date. A January rent paid on 29 December belongs to the year after by the 10-day rule, but to whoever held the share on 29 December. **Proposal:** keep the booking date (the owners received the cash), flag `SHARE_DATE_OUTSIDE_TAX_YEAR` where the owners differ, and let such an owner open the year's view (`NOT_AN_OWNER_IN_YEAR` is not raised for them). The alternative, the owners of the economic period, would take the share date from the attribution.
3. **`NOT_RELEVANT` items listed.** **Proposal:** listed in `notInView`, never summed, so principal, deposits and `WEG_FUNDS` are visibly read and left out (the counter-checks of ACC7). The alternative is a count only, which makes the view shorter but not traceable.
4. **A deposit with `NO_RECONCILED_RENT`.** It has no link to any PropertyReference. **Proposal:** listed in every view of the Realm for its year, never summed, until the user links it (a `propertyReferenceId` on the deposit's classification is §58A's later option). The alternative, a Realm-level list, needs a route that does not exist yet.
5. **§58B open question 12 (maintenance paid from the Hausgeld) in VC-7-04.** **Proposal:** no. It is an input of the 15 % check, which the view does not recompute; the view only shows the check's `NOT_FINAL` with that reason. It stays a follow-up of VC-7-03 (a new backlog row), together with its legal check (A2).
6. **§ 82b when a co-owner sells (§58B open question 10), and an Ownership continued by another.** **Proposal:** the per-owner fold above, on each owner's tenure, with the property's part the sum of the owners'. A tenure ends only when the Party holds no further `VALID` Ownership of the PropertyReference the next day. §58B's fold looks at the `validUntil` of the Ownerships on the source's date; read literally, it also folds when every owner's Ownership is closed and continued by a new one (a share change by §26.2). **Proposal:** VC-7-03 applies the same tenure (its spec is not changed here). **To verify** (checklist A5): that the selling co-owner alone deducts their rest in the year of the sale.
7. **`ATTRIBUTION_INPUT_CHANGED` for ever.** It stays open as long as the history exists, so a corrected year never becomes final. **Proposal:** acceptable in Phase 7 (no year is final before its AfA anyway); an acknowledgement per year and amendment (`POST …/tax-years/{year}/acknowledgements`, stored, audited) is a later item, before Phase 8 makes a year final.
8. **Other inputs that move an attribution silently:** a reconciliation confirmed or removed after the year (the rent's economic period), a Loan's terms period added or voided (the interest's schedule), a classification superseded. **Proposal:** not in VC-7-04, which flags what the backlog names; a superseded classification is already traceable through its history (§55). Flagging the other two would need their AuditRecords read the same way, as a follow-up.
9. **The cap of 5,000 items.** **Proposal:** 5,000, with `TAX_YEAR_TOO_LARGE` above it and the paged list as the way out. Paging the view would make a total uncheckable against its items in one response.

### VC-8-05: the AfA in the view (implemented)

**Builds on §60 (VC-8-04, specified in #180).** This subsection uses §60's terms as specified there: the recorded versions (`depreciation_schedule_version` and its child tables, the version `CURRENT`, `acceptChangedYears`, `causes: ["INPUTS"]`), the flags `DEPRECIATION_SCHEDULE_NOT_RECORDED` and `DEPRECIATION_CHANGED_SINCE_RECORDED`, the flag `RECORDED_VERSION_NOT_REPRODUCIBLE` (a **proposal**, §60 open question 7, not decided), `resolveScheduleInputs` and `ruleVersionHash`, `start.method: "TRANSFER_DATE"` on a purchase component, and §59B's pooled basis per ownership tenure as #180 made it precise (`SUBSEQUENT_COST_END_TO_VERIFY` through the later of the two readings' last months). The shapes below name only what the view reads.

**Status:** implemented (VC-8-05; "As implemented (VC-8-05)" at the end of this subsection). **No migration:** the view stays a read that stores nothing (P7-D8, P8-D10); every index it uses exists (0048, 0049, 0051, 0052).

Decision P8-D12 of `docs/development/phase-8-plan.md`, with P8-D8, P8-D10, P8-D11 and P8-D14 as decided on 2026-10-30 (AGENTS.md §16, §17; ADR-006, ADR-041; `docs/germany/depreciation.md` v0.2 §8: every AfA figure names its rule version). VC-8-05 fills the AfA block that Phase 7 left empty: the view now reads every `ACTIVE` depreciation asset's schedule (§59A, §59B) and its `CURRENT` recorded version (§60) for `year`, places the AfA in two fixed Werbungskosten lines, derives `result.basis` from what could be computed, carries the schedule's reasons and flags into `review`, and makes `final` reachable for the first time. Everything above the AfA (the cash items, their placement, signs, per-owner rounding, § 82b, the deposits not attributed, `ATTRIBUTION_INPUT_CHANGED`, `LOAN_INTEREST_NOT_ATTRIBUTED`, the anschaffungsnahe check) is unchanged.

#### How the view gets the AfA without a cycle (P8-D11 as amended by §59B)

Depreciation and Taxation do not import each other. On main, `architecture.test.ts` forbids only Depreciation → Taxation (VC-8-01); the edge **Taxation → Depreciation is not yet forbidden on main**: §59B specifies it, and it is added to `forbiddenEdges` when VC-8-03 is implemented. VC-8-05 relies on both edges being forbidden by then. The view is Taxation's; the schedule is Depreciation's. The layer rules let `infrastructure/` and `application/` import both domains; VC-8-05 composes them in `infrastructure/postgres/` only, as §59B chose ("For VC-8-05"; `application/` is rejected there because two repository calls are two snapshots).

- **Taxation owns the input type** `TaxYearDepreciation` (new `domains/taxation/tax-year-depreciation.ts`, exported through `domains/taxation/index.ts`), plain data with no Depreciation type in it:

  ```text
  TaxYearDepreciation {
    year,
    assets: [{
      assetId, assetType: "BUILDING" | "SEPARATE_ASSET", description, reviewState,
      reasons: [Reason],                                  // the asset's reasons (§59A, §59B): no component computed
      components: [{                                      // every component active in `year` (§59A: from its start year to its last year), and one the schedule lists in `year` only for SUBSEQUENT_COST_END_TO_VERIFY (§59B)
        componentId, kind: "ACQUISITION" | "CAPITALIZED_ITEM",
        acquisitionId, source: { sourceType, sourceId, sourcePosition } | null,
        computable, reasons: [Reason],
        basis, rate: { kind, rate, ratePercent, usefulLifeYears, legalBasis } | null,
        start: { date, dateSource, method, month, firstYearMonths }, months, amount | null, rule: { ruleCode, version } | null,
        parts: [{ partKey, ownerPartyId | null, ownershipIds, months, fraction, amount | null, flags: [Flag] }],
        flags: [Flag]
      }],
      yearFlags: [Flag],                                  // the schedule year's own flags (OWNER_WITHOUT_ACQUISITION: the view makes it a gap, not a year flag)
      recording: { state: "NOT_RECORDED" | "UNCHANGED" | "CHANGED_SINCE_RECORDED" | null,
                   versionId, versionNumber, throughYear, reproducible, flags: [Flag] }
    }],
    withoutAsset: { acquisitionIds, items: [{ sourceType, sourceId, sourcePosition }], ownershipInYear } | null
  }
  Reason, Flag = { code, level: "OPEN" | "INFORMATIVE", details, ownerPartyIds }
  ```

  Each flag and reason carries its **level as the schedule raised it** (§59A, §59B, §60 tables). Taxation does not re-decide a Depreciation code's level; the review table below lists them, and a test holds the adapter's levels to it.
- **`TaxYearRead` gains `depreciation: TaxYearDepreciation`.** `buildTaxYearView` reads it and nothing else of Depreciation; the pure placement of the AfA (the lines, the block, the status, the flags) lives beside it in `domains/taxation/tax-year-depreciation.ts` (`afaLinesOf`, `depreciationBlockOf`), so the domain tests need no database.
- **The adapter** `infrastructure/postgres/tax-year-depreciation.ts` (new; reserved by §59B): `taxYearDepreciationIn(trx, { mreRealmId, propertyReferenceId, year, today, registry, capitalizedSources })`. In the caller's transaction it
  1. reads the `ACTIVE` depreciation assets of the PropertyReference in the Realm (a `VOID` one is not read, §60; whether a recorded version blocks the void is §60 open question 8, and either way the view reads `ACTIVE` assets only);
  2. for each, reads the schedule's snapshot inputs (§59A's read, factored by VC-8-03/VC-8-04 to take a `trx`), with the capitalised items through `capitalizedItemsIn` (§59B) in the same `trx`;
  3. runs Depreciation's pure derivation, `computeSchedule(resolveScheduleInputs(…), registry)` (§60), over the asset's whole run (a year depends on every year before it, §59A's cumulative rounding), and keeps `year`;
  4. reads the asset's `CURRENT` version (§60) and runs §60's comparison and reproduction for `year`;
  5. when there is no `ACTIVE` building, fills `withoutAsset` (below, `NO_ASSET`) from the listed purchases (§59A's components), the capitalised items not linked to an `ACTIVE` separate asset (§59B) and the `VALID` Ownerships overlapping `year`;
  6. maps everything field for field into `TaxYearDepreciation`. It imports `domains/depreciation/index.js` and `domains/taxation/index.js`, which the layer rules allow in `infrastructure/` (and in `application/`, which VC-8-05 does not use for this, above); no domain file imports the other domain.
- **One snapshot:** `readTaxYear` calls the adapter inside `taxYearSnapshot` (`REPEATABLE READ READ ONLY`), after its own reads. The view's cash items, its `capitalized`, the schedule's capitalised items, the Acquisitions, the Ownerships and the recorded versions therefore come from one state: a classification capitalising a source cannot be in `capitalized` and missing from the AfA, or the reverse (P8-D14; plan VC-8-05 "the view and the schedule read in one snapshot").
- **No module cycle inside `infrastructure/postgres/` either.** `tax-classification-repository.ts` imports `tax-year-depreciation.ts`, which imports the Depreciation reads and `capitalized-items.ts`. So `capitalized-items.ts` must **not** import `tax-classification-repository.ts`: `capitalizedItemsIn` takes the repository's `capitalizedSources` reader **as a parameter** (a function), and `readTaxYear` passes its own (`(trx, …) => this.capitalizedSources(trx, …)`). The schedule route passes the same reader from the composition root (`main.ts`, which builds both repositories). §59B's signature carries it as the sixth parameter, `capitalizedItemsIn(trx, mreRealmId, propertyReferenceId, today, registry, capitalizedSources)` (aligned on #181); the reading, derivation and mapping are as §59B describes them. If VC-8-03 is implemented with a direct call to the repository, VC-8-05 changes it to the parameter. A test scans the three files' relative imports and fails on a cycle.
- **The registry** reaches both derivations by injection, as now: the adapter receives `registry` from `readTaxYear`, whose default is `TAX_RULES` from `domains/tax-rules/` (imported in `infrastructure/postgres/tax-classification-repository.ts`, §59); neither domain imports `domains/tax-rules/`.
- **Files:**
  - **new:** `domains/taxation/tax-year-depreciation.ts` and its test; `infrastructure/postgres/tax-year-depreciation.ts` and its test;
  - **changed:** `domains/taxation/tax-year-view.ts` (`TaxYearRead.depreciation`; the two lines; `TaxYearResult.basis`; the year's flags, `review`, `ruleVersions`, the owners' totals; `DEPRECIATION_NOTE` replaced), `domains/taxation/index.ts` (the type's exports), `infrastructure/postgres/tax-classification-repository.ts` (`readTaxYear` calls the adapter), `infrastructure/postgres/capitalized-items.ts` (the reader as a parameter), `infrastructure/postgres/depreciation-asset-repository.ts` (the `trx`-taking reads exported for the adapter, if VC-8-03/VC-8-04 left them private), `api/tax-classifications.ts` (the DTO), `main.ts` (the reader passed);
  - **not changed:** `application/tax-classifications.ts` (`getTaxYearView` reads `readTaxYear` as before), every Depreciation file's behaviour, every route of §59–§60, `architecture.test.ts` beyond what VC-8-03 adds (§59B's edge Taxation → Depreciation and its fixtures, which refuse a Taxation file importing Depreciation and allow `infrastructure/postgres/` to import both; not on main until VC-8-03 is implemented).

#### Live figures, compared with the recorded version (P8-D10, §60)

- **The view shows the derived (live) AfA** of `year`, never a recorded version's figures. A recorded version is compared with it (§60's comparison), and the difference is an open flag. This is P8-D10's option 3 and §60's "compared, never applied": a version standing in for the derivation would hide a classification changed after recording (option 2, rejected).
- **The recorded figures appear only in the flags' details** (`DEPRECIATION_CHANGED_SINCE_RECORDED`: `recorded` and `derived`, per owner and per component, §60), so a person sees what they filed beside what DE derives today.
- **Recording is per asset** (§60). The view combines the assets of the PropertyReference: each asset with a component active in `year` contributes its own recording state, flags and details.

#### The lines `AFA_BUILDING` and `AFA_SEPARATE_ASSETS`

- **Two fixed lines, appended to `werbungskosten.lines` after `OTHER_EXPENSE`**, in this order, always present (`total` 0.00, no items, when the year has none), as every line of the table (§58C "The lines are fixed"):
  - `AFA_BUILDING`: the components of the `ACTIVE` `BUILDING` asset: the purchases (`ACQUISITION`, §59A) and the capitalised items of the building (`CAPITALIZED_ITEM`, §59B), § 7 Abs. 4 EStG (`DE_AFA_BUILDING_LINEAR`);
  - `AFA_SEPARATE_ASSETS`: the components of every `ACTIVE` `SEPARATE_ASSET` (§59B), § 7 Abs. 1 EStG (`DE_AFA_MOVABLE_LINEAR`).
- **Two lines, not one** (**proposal**, open question 4; not decided — the plan's P8-D12 and §59B name both, but whether the view shows one line or two is open): the two follow different provisions, rules, useful lives and ends, and a reader checking the figure needs to see which is which; two lines summed give one total trivially, while one line could not be split again without its items. Whether the return's form asks for them separately is **not** covered by `depreciation.md` and is not claimed here (the user transfers the figures; ELSTER is out of scope, P8-D13). The plan's name `AFA_SEPARATE_ASSETS` is kept rather than `AFA_MOVABLE`, so §59B's pointer and P8-D12 stay true.
- **A line code, not a `taxCategory`:** no classification can name them, and §55's vocabulary and §56's fit are unchanged. Every `Line` gains **`line`** (the line code: the `taxCategory` on the cash lines, `AFA_BUILDING` or `AFA_SEPARATE_ASSETS` on the two new ones), and `taxCategory` is `null` on the two AfA lines. A registry test asserts that no `taxCategory` value equals either code.
- **The items of an AfA line** are the components **computed** for `year` (`amount` not `null`), one per component, as `AfaItem`:

  ```text
  AfaItem {
    assetId, assetType, description, componentId, kind, acquisitionId,
    source: { sourceType, sourceId, sourcePosition } | null,
    basis, rate: { kind, rate, ratePercent, usefulLifeYears, legalBasis },
    start: { date, dateSource, method, month, firstYearMonths }, months, amount, rule: { ruleCode, version },
    share,                                    // null at the property level; at the owner level { ownershipId, share, amount, ownershipIds, partKey }
    href,                                     // /api/v1/depreciation-assets/{assetId}/schedule?from={year}&to={year}[&ownerPartyId=]
    flags
  }
  ```

  `start` is the schedule's start object as it stands: §59A's `{ date, dateSource, month, firstYearMonths }`, with `method` as §59B and §60 give it: `TRANSFER_DATE` on a purchase component (P8-D5), `START_OF_YEAR` or `MONTH_OF_DATE` on an item of the building, `MONTH_OF_ACQUISITION` on an item of a separate asset. `share` has the cash item's form (`{ ownershipId, share, amount }`, §58C "Per owner" and the item DTO): `ownershipId` the lowest of the part's Ownerships, `share` the part's `fraction` as `"n/d"`, `amount` the owner's part; plus `ownershipIds` (all of them, as a cash item with two Ownerships on one day) and `partKey` (the schedule's part). `amount` is the component's amount of `year` at the property level (owners + `NOT_OWNED`), the owner's part at the owner level. A refund component (§59B) has a negative amount. A component not computable in `year` is **not** an item: it has no figure, and it is named in the `depreciation` block's `gaps` (below). A year that §59B lists after a pool's end only for **`SUBSEQUENT_COST_END_TO_VERIFY`** (through the later of the two readings' last months, the item part's amount 0.00) gives an item with `amount` 0.00 and that flag, so the open flag reaches `review` and the year is not final; it is no active year for §60's recording, so no recording flag is raised for it. Order: by asset (the building first, then separate assets by `assetId`), then the schedule's component order (§59A, §59B).
- **A line's `total`** is the sum of its items' `amount`s; `itemCount` the number of items; `subtotals` `null`. The Werbungskosten `total` includes both lines, and `result` = Einnahmen `total` − Werbungskosten `total`, as before (§58C "Signs"). **The AfA is never an `Item` of the cash places**: no `transactionId`, no `direction`, no split (AGENTS.md §7, §17).
- **Traceable:** each item names its asset, component, basis, rate, start, months, amount and rule version (P8-D12, depreciation.md §8); `href` opens the schedule of that year, which shows the same component with its owners, cumulative AfA and residual value.

#### Per owner: the schedule's parts, never split again (P8-D8)

- **The owners' AfA comes from the schedule's owner parts**, which already are each owner's exact amount, rounded once per owner part and year by cumulative rounding (§59A). The view **does not** distribute an AfA figure by shares and does not apply `largestRemainder` to it: that would re-split a figure that the schedule computed per purchase and per buyer (P8-D8 option 1), and a buyer of a later share would take part of an earlier buyer's basis.
- **At the property level:** `owners[]` gains, in its `werbungskosten.lines`, the two AfA lines with each owner's sum of parts (without items), and `notOwned` the `NOT_OWNED` parts (a capitalised item's part of an unowned share, §59B). An owner's `result` includes them. `owners` lists every Party with a part in a cash item **or an AfA component** of the year.
- **At the owner level:** the AfA items are the components in which the owner has a part in `year`, with `amount` the owner's part and `share` set.
- **Owners + `NOT_OWNED` = the property, to the cent,** for each AfA item, each AfA line, the Werbungskosten and the result, because every figure above the parts is summed (§27.4's F4b, P8-D8). §58C's property test extends to the AfA lines.
- **`NOT_AN_OWNER_IN_YEAR`** is unchanged: an AfA part runs only within a tenure (§59A), so a Party with a part in `year` holds a `VALID` Ownership overlapping it.
- **Example** (synthetic, ACC8): 2026 `AFA_BUILDING` 2,544.00 = A 1,526.40 + B 1,017.60 (the purchase's parts at `3/5` and `2/5`, 6/12 of 5,088.00). 2027 with the repair capitalised: 5,802.00 = A 3,481.20 + B 2,320.80 (purchase 3,052.80 + 2,035.20, repair 428.40 + 285.60 on the repair's own parts 21,420.00 and 14,280.00); `AFA_SEPARATE_ASSETS` 450.00 = A 270.00 + B 180.00.

#### `capitalized`: still the year's additions, each naming its component

- **Unchanged in what it holds:** the items of `year` placed `CAPITALIZED` (§58C's placement), with their `lineAmount`, owner parts and flags, summed into `capitalized.total` and **never into the result**. They are the year's additions to an AfA basis, not AfA. The anschaffungsnahe handling is unchanged: an item above 15 % stays where its classification puts it until a person capitalises it (§58B), and only then appears here.
- **Each item gains `component`:**
  - `{ assetId, assetType, componentId, computable, reasons }` when the item is a component of an `ACTIVE` asset (the building, or the separate asset that links it, §59B). `reasons` are the component's (`ITEM_CLASSIFICATION_NEEDS_REVIEW`, `LINKED_ITEM_NOT_CAPITALIZED`, `NO_APPLICABLE_RULE`, …), empty when computable;
  - `{ assetId: null, assetType: null, componentId: null, computable: false, reasons: [{ code: "NO_ASSET" }] }` when the PropertyReference has no `ACTIVE` building and no `ACTIVE` separate asset links it;
  - `null` on any other item (only `CAPITALIZED` items have one).
- **Never twice:** the item's amount is in `capitalized.total` (not summed) and its **AfA** is in an AfA line (summed), from its start onward. The two are different figures: 35,700.00 capitalised in 2027, 714.00 of AfA in 2027 and in each later year.
- **An item's component may start in another year** (§59B: `START_OF_YEAR`, `CAPITALIZED_YEAR_DIFFERS`, a separate asset's `acquiredOn`). `capitalized` follows the item's tax year (§58A); the AfA line follows the component's months. The view does not move either.

#### The `depreciation` block and `result.basis`

The block of Phase 7 (`{ status: "DEPRECIATION_NOT_AVAILABLE", amount: null, note }`) is replaced:

```text
depreciation: {
  status: "AVAILABLE" | "PARTIAL" | "DEPRECIATION_NOT_AVAILABLE",
  amount,                         // the two AfA lines' total; null when DEPRECIATION_NOT_AVAILABLE
  assets: [{ assetId, assetType, description, reviewState, status, amount, itemCount, reasons,
             recording: { state, versionId, versionNumber, throughYear, reproducible }, href }],
  gaps:   [{ code, assetId, componentId, ownerPartyIds, details }],
  note
}
```

- **A gap** is something with AfA in `year` that the view could not compute. Each is listed with the reason the schedule gives, never estimated:
  - **an asset's reason** (no component of it computed): `ASSET_NOT_CONFIRMED`, `COMPLETION_YEAR_MISSING` (§59A), `NO_CAPITALIZED_ITEMS` (§59B); one gap with `componentId` `null`;
  - **a component's reason**, for each component active in `year` that is not computable: `ACQUISITION_NOT_CONFIRMED`, `NO_ALLOCATION`, `ALLOCATION_NOT_CONFIRMED`, `NO_BUILDING`, `USEFUL_LIFE_NOT_CONFIRMED`, `HISTORICAL_RULE_NOT_SUPPORTED`, `DEPRECIATION_METHOD_UNKNOWN` (withdrawn by §59C (VC-X-37), decided by the owner on 2026-11-01; no longer raised since VC-X-37, migration 0053), `DEPRECIATION_METHOD_NOT_CONFIRMED`, `DEPRECIATION_METHOD_NOT_SUPPORTED` (§59C, VC-X-37), `NO_APPLICABLE_RULE`, `BUYER_ALREADY_OWNER` (§59A), `ITEM_CLASSIFICATION_NEEDS_REVIEW`, `LINKED_ITEM_NOT_CAPITALIZED` (§59B), and an owner's `DISPOSAL_DATE_MISSING` (§59A) for the owner's year; `code` the first reason, `details.reasons` all of them;
  - **`OWNER_WITHOUT_ACQUISITION`** (§59A): a share held in `year` that no purchase covers (an inheritance, a gift). Its AfA is not computed (§ 11d EStDV, P8-D13), so the year is not complete for that owner; `ownerPartyIds` names them. **It appears once:** the schedule raises it as a year flag (`yearFlags`); the view turns it into **one gap per asset and year** (the owners concerned in `ownerPartyIds`, the schedule's details in `details`) and does **not** also list it in the year's `flags`. `review.open` therefore counts it once per gap (de-duplicated), never twice;
  - **`NO_ASSET`** (new code, reserved by §59B and §60): no `ACTIVE` `BUILDING` asset, while the PropertyReference has, up to the end of `year`, a listed purchase (§59A) with its transfer in or before `year`, a capitalised item dated in or before `year` that no `ACTIVE` separate asset links, **or** a `VALID` Ownership overlapping `year`. `details: { acquisitionIds, items, ownershipInYear }`. The Ownership condition matters: a property held without any purchase recorded has a building to depreciate all the same, and "no asset" must never read as "no AfA".
  - Under §59A's and §59B's **alternatives** for the VERIFY points (the disposal year or a later cost's start left empty until verified), that part is a reason too and becomes a gap. Under the proposals it is computed with an open flag.
- **`status`** of the year:
  - **`AVAILABLE`:** no gap. Every active asset's components with AfA in `year` are computed; the AfA may be 0.00 (a year before every start, or a property with nothing to depreciate yet, P8-D12: no flag);
  - **`PARTIAL`:** at least one gap, and at least one component computed for `year` (an AfA item exists);
  - **`DEPRECIATION_NOT_AVAILABLE`:** at least one gap, and nothing computed.
- **`result.basis`** follows it: `AFTER_DEPRECIATION` (`AVAILABLE`), `PARTIAL_DEPRECIATION` (`PARTIAL`), `BEFORE_DEPRECIATION` (`DEPRECIATION_NOT_AVAILABLE`). With `PARTIAL` the result includes the computed AfA only; the basis says so, and the gaps name what is missing.
- **At the owner level** the status is the owner's: a gap counts when it concerns the owner (`ownerPartyIds` names them: the buyers of a not-computable purchase, the parts of a not-computable item, an owner without acquisition) or the whole asset (an asset's reason, `NO_ASSET`). So C's view can be `DEPRECIATION_NOT_AVAILABLE` while A's is `AVAILABLE` and the property's `PARTIAL` (ACC8's variant of a second purchase with an unconfirmed allocation).
- **`assets[]`:** each `ACTIVE` asset with a component active in `year`, or with an asset reason: `status` `AVAILABLE`, `PARTIAL` or `DEPRECIATION_NOT_AVAILABLE` by the same rule for that asset alone, `amount` its items' sum (`null` when nothing computed), `itemCount`, `reasons` (the asset's), `recording` (§60's state of `year`, `null` when no component is active), `href` (the asset's schedule of `year`). An asset with nothing active in `year` and no reason is not listed.
- **`note`** (German, for the reader): `AVAILABLE` "Ergebnis nach AfA."; `PARTIAL` "Ergebnis nach teilweiser AfA; nicht berechnete Teile siehe gaps."; `DEPRECIATION_NOT_AVAILABLE` "Ergebnis vor AfA; die AfA ist nicht berechenbar, siehe gaps.".

#### Flags, the review table and `final`

**The year's flags** (`flags`) gain, beside §58C's:

- **`DEPRECIATION_NOT_AVAILABLE`** (open): now only when `depreciation.status` is `DEPRECIATION_NOT_AVAILABLE`, with `details: { gaps }`. No longer raised in every year.
- **`DEPRECIATION_INCOMPLETE`** (open, P8-D12): when the status is `PARTIAL`, with `details: { gaps }`.
- **The recording flags of §60, one per asset** with the details §60 gives (at the owner level as §60's owner level): `DEPRECIATION_SCHEDULE_NOT_RECORDED`, `DEPRECIATION_CHANGED_SINCE_RECORDED`, `RECORDED_VERSION_NOT_REPRODUCIBLE`, all open. None is raised for an asset with no component active in `year` (§60: such a year needs no record).
- **`GWG_THRESHOLD_MAY_APPLY`** (informative) of a separate asset, with `details.assetId` added. **`OWNER_WITHOUT_ACQUISITION`** is not a year flag of the view: it is a gap (above), counted once.

**The AfA items' flags** (`AfaItem.flags`) are the component's and its owner parts' flags of `year` as the schedule raised them (§59A, §59B), each with its carried level; at the owner level only the owner's part's flags and the component's. A component's reasons are not flags of an item (a not-computable component is a gap, not an item), but each reason code is counted in `review.open` (below).

**`review`** counts them as §58C does: a year flag 1 per entry, an item flag per item carrying it, and each gap's reason codes per gap. The table of §58C gains these rows (the levels are those of §59A, §59B and §60; the adapter carries them, a test asserts them against this table):

| Flag or reason (VC-8-05) | Level |
|---|---|
| `DEPRECIATION_NOT_AVAILABLE`, `DEPRECIATION_INCOMPLETE`, `NO_ASSET` | open |
| `DEPRECIATION_SCHEDULE_NOT_RECORDED`, `DEPRECIATION_CHANGED_SINCE_RECORDED`, `RECORDED_VERSION_NOT_REPRODUCIBLE` (§60; the last a proposal, §60 open question 7) | open |
| the reasons `ASSET_NOT_CONFIRMED`, `COMPLETION_YEAR_MISSING`, `ACQUISITION_NOT_CONFIRMED`, `NO_ALLOCATION`, `ALLOCATION_NOT_CONFIRMED`, `NO_BUILDING`, `USEFUL_LIFE_NOT_CONFIRMED`, `HISTORICAL_RULE_NOT_SUPPORTED`, `DEPRECIATION_METHOD_UNKNOWN` (withdrawn by §59C (VC-X-37), decided by the owner on 2026-11-01; no longer raised since VC-X-37, migration 0053), `DEPRECIATION_METHOD_NOT_CONFIRMED`, `DEPRECIATION_METHOD_NOT_SUPPORTED` (§59C, VC-X-37), `NO_APPLICABLE_RULE`, `BUYER_ALREADY_OWNER`, `DISPOSAL_DATE_MISSING`, `TRANSFER_DATE_MISSING` (§59A; on an item part too, §59B), `NO_CAPITALIZED_ITEMS`, `ITEM_CLASSIFICATION_NEEDS_REVIEW`, `LINKED_ITEM_NOT_CAPITALIZED` (§59B) | open |
| `USEFUL_LIFE_NOT_SHORTER`, `USEFUL_LIFE_START_TO_VERIFY`, `DISPOSAL_YEAR_TO_VERIFY`, `HISTORICAL_RULE_TO_VERIFY`, `SHARE_REDUCTION_SPLIT_TO_VERIFY` (§59A, §28.1A; `TRANSFER_DATE_ASSUMED` withdrawn, now the reason `TRANSFER_DATE_MISSING` above, VC-X-33) | open |
| `OWNER_WITHOUT_ACQUISITION` (§59A), as a gap only (one entry per gap, not also as a year flag) | open |
| `SUBSEQUENT_COST_START_TO_VERIFY`, `SUBSEQUENT_COST_END_TO_VERIFY`, `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`, `CAPITALIZED_YEAR_DIFFERS`, `CAPITALIZED_ITEM_NOT_OWNED`, `REFUND_EXCEEDS_CAPITALIZED`, `LATER_ITEM_TO_VERIFY` (§59B); `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` on an AfA item (§59B, already open on a cash item) | open |
| `SHORTER_USEFUL_LIFE`, `ACQUISITION_COST_UNPAID`, `OWNER_SHARE_CHANGED` (§59A), `ANSCHAFFUNGSNAHE_CAPITALIZED`, `CAPITALIZED_REFUND`, `GWG_THRESHOLD_MAY_APPLY` (§59B); `DATE_IS_BOOKING_DATE` and `WITHDRAWAL_DATE_ASSUMED` **on an AfA item** (§59B: a confirmed classification stands for it) | informative |

- **`DEPRECIATION_NOT_AVAILABLE`** leaves the first row of §58C's table as a flag of every year; it stays open where it is raised.
- **`ASSET_VOID`** never reaches the view: a `VOID` asset is not read (§60).

**`final`** is true only when `review.open` is empty: **no open flag of the year, no open flag of a cash item, no open flag of an AfA item and no gap**, at the level asked. Concretely, each of these keeps a year from being final while it stands:

1. the AfA: `DEPRECIATION_NOT_AVAILABLE`, `DEPRECIATION_INCOMPLETE` and every gap reason above, `NO_ASSET`;
2. the recording (§60; open there, `RECORDED_VERSION_NOT_REPRODUCIBLE` a **proposal**, §60 open question 7, not decided; open question 6 below): `DEPRECIATION_SCHEDULE_NOT_RECORDED`, `DEPRECIATION_CHANGED_SINCE_RECORDED`, `RECORDED_VERSION_NOT_REPRODUCIBLE`, for **any** asset with a component active in the year;
3. the AfA's open flags: `USEFUL_LIFE_NOT_SHORTER`, `USEFUL_LIFE_START_TO_VERIFY`, `DISPOSAL_YEAR_TO_VERIFY`, `HISTORICAL_RULE_TO_VERIFY`, `SHARE_REDUCTION_SPLIT_TO_VERIFY`, `OWNER_WITHOUT_ACQUISITION` (as its gap), `SUBSEQUENT_COST_START_TO_VERIFY`, `SUBSEQUENT_COST_END_TO_VERIFY`, `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`, `CAPITALIZED_YEAR_DIFFERS`, `CAPITALIZED_ITEM_NOT_OWNED`, `REFUND_EXCEEDS_CAPITALIZED`, `LATER_ITEM_TO_VERIFY`, `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE`. Recording a version clears none of them (§60, proposal, §60 open question 1);
4. Phase 7's year flags: `ATTRIBUTION_INPUT_CHANGED`, `ATTRIBUTION_HISTORY_INCONSISTENT`, `OWNERSHIP_INCOMPLETE`, `UNATTRIBUTED_ITEMS`, `LOAN_INTEREST_NOT_ATTRIBUTED`, `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` (no acknowledgement exists before VC-X-28, specified in §58E, and no attribution of an allocated Loan's interest before VC-X-29: a year they touch is not final, as decided for #173). With §58D (VC-X-29), `LOAN_INTEREST_NOT_ATTRIBUTED` stands only for interest without a usable allocation set on its booking date, §58D's `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` (decided 2026-10-31, third set) is an open item flag on interest attributed by a multi-entry `PURCHASE_PRICE` set until its confirmation is recorded, and §58D's `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` (decided 2026-11-01) is an open item flag;
5. Phase 7's item flags while open by §58C's table: `NEEDS_REVIEW`, `UNCLASSIFIED`, `CLASSIFICATION_ON_CORRECTED_SPLIT`, `PREDECESSOR_CLASSIFIED`, `REFUND_YEAR_UNKNOWN`, `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE`; `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` while the item is not `CAPITALIZED`; `ATTRIBUTED_BY_10_DAY_RULE`, `DUE_DATE_ASSUMED`, `ECONOMIC_PERIOD_ASSUMED`, `NO_ECONOMIC_PERIOD`, `WITHDRAWAL_DATE_ASSUMED`, `WEG_FINANCIAL_YEAR_NOT_CALENDAR` while the item's `origin` is `DEFAULT`.

Everything else is informative and does not block. **The view never sets `final` from anything but this rule**: there is no "mark as final" command, and nothing is stored (P7-D8). The owner level is final on the owner's flags; the property level only when every owner's and `NOT_OWNED`'s are clear too, since the property's review counts every item and flag.

#### Limits, performance, consistency

- **The cap (`TAX_YEAR_TOO_LARGE`) counts the AfA too** (**proposal**, open question 1; not decided): every component listed in the response for `year` (each AfA item and each gap with a `componentId`) counts toward the 5,000, because the cap bounds what the response carries (§58C "Limits"). A private landlord's property has a handful of components (purchases, capitalised items, separate assets), so it changes nothing in practice. `details.pagedList` still names §55's list for the cash items; the AfA of a large year is read through the schedule route (§59A). The alternative, not counting them, would let the response exceed the bound it promises.
- **Order of checks:** unchanged. The adapter runs inside `readTaxYear`, so step 4 (`NOT_AN_OWNER_IN_YEAR`) and step 5 (the cap) see the AfA already derived; a refused year costs one derivation, as §58C's "As implemented" already accepts.
- **Cost:** per asset, at most 1,188 months per owner part and component (§59A), the `CURRENT` version's header and year rows (§60, indexed), and the capitalised sources over all years (§59B, by `transaction_split_property_reference_idx`). A repository test reads the plans of the asset, capitalised-split and `CURRENT`-version queries inside the view's snapshot (plan risk "the view grows").
- **One snapshot**, as above; the read writes nothing (`READ ONLY`, `25006`).
- **No cash mutated** (extends §58C's counter-check): every row and `version` of `ledger_transaction`, `transaction_split`, `tax_classification`, `security_deposit`, `weg_annual_statement`, `weg_special_assessment`, `acquisition`, `acquisition_cost`, `land_building_allocation`, `ownership`, `property_reference`, `rental_contract_reference`, `loan`, `loan_terms`, `loan_allocation_set`, `loan_allocation`, `depreciation_asset`, `depreciation_asset_useful_life`, `depreciation_asset_item`, and §60's tables (migration 0052: `depreciation_schedule_version`, `depreciation_schedule_version_rule`, `depreciation_schedule_version_component`, `depreciation_schedule_version_part`, `depreciation_schedule_version_fraction`, `depreciation_schedule_version_year`, `depreciation_schedule_entry`, `depreciation_schedule_version_flag`), and the count of `audit_record`, are equal before and after views of three years at both levels. No AfA appears as a Transaction or a split anywhere.

#### Response (VC-8-05)

The response of §58C changes in these fields only (everything else as above):

```text
{
  …,
  werbungskosten: { total, lines: [Line] },                  // + AFA_BUILDING, AFA_SEPARATE_ASSETS after OTHER_EXPENSE
  depreciation:   { status, amount, assets, gaps, note },
  result:         { amount, kind, basis: "AFTER_DEPRECIATION" | "PARTIAL_DEPRECIATION" | "BEFORE_DEPRECIATION" },
  capitalized:    { total, items: [Item] },                   // Item + component
  owners:         [{ …, werbungskosten (with the two AfA lines), result }] | null,
  notOwned:       { …, werbungskosten (with the two AfA lines), result } | null,
  flags, review, ruleVersions                                 // + the AfA's flags, gaps and rule versions
}
Line = { line, taxCategory, total, itemCount, subtotals, items: [Item] | [AfaItem] }
```

- **`ruleVersions`** gains each AfA rule version an AfA item names (`DE_AFA_BUILDING_LINEAR@2` from 2023, `@1` for 2006–2022 after the renumbering of §59A "The rule versions"; `DE_AFA_MOVABLE_LINEAR@1`), with `itemCount` the AfA items naming it.

**Example 1: 2026, the property level, not yet recorded** (synthetic, ACC8: the purchase of §59A with transfer 2026-07-01, A `3/5` and B `2/5`; rent 1,100.00 and advances 250.00 a month from July, Hausgeld without reserve 210.00 a month; `computedOn` 2027-02-15). Unchanged parts and the cash items are abridged; the ids are §59A's. **The purchase's costs are all `PAID` by 2027-02-15** (unlike §59A's example, where cost …051 is unpaid), so `ACQUISITION_COST_UNPAID` is not raised; with an unpaid cost it would sit on the item's `flags` and in `review.info` (informative), changing no figure and not `final`. The same holds in Examples 2–4.

```json
{
  "propertyReferenceId": "6f1c2a9e-0000-4000-8000-000000000001",
  "year": 2026,
  "ownerPartyId": null,
  "level": "PROPERTY",
  "computedOn": "2027-02-15",
  "einnahmen": { "total": { "amount": "8100.00", "currency": "EUR" }, "lines": [] },
  "werbungskosten": {
    "total": { "amount": "3804.00", "currency": "EUR" },
    "lines": [
      { "line": "WEG_HAUSGELD", "taxCategory": "WEG_HAUSGELD", "total": { "amount": "1260.00", "currency": "EUR" }, "itemCount": 6, "subtotals": null, "items": [] },
      {
        "line": "AFA_BUILDING",
        "taxCategory": null,
        "total": { "amount": "2544.00", "currency": "EUR" },
        "itemCount": 1,
        "subtotals": null,
        "items": [
          {
            "assetId": "6f1c2a9e-0000-4000-8000-000000000010",
            "assetType": "BUILDING",
            "description": null,
            "componentId": "ACQUISITION:6f1c2a9e-0000-4000-8000-000000000002",
            "kind": "ACQUISITION",
            "acquisitionId": "6f1c2a9e-0000-4000-8000-000000000002",
            "source": null,
            "basis": { "amount": "254400.00", "currency": "EUR" },
            "rate": { "kind": "BAND", "rate": "1/50", "ratePercent": "2", "usefulLifeYears": null, "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
            "start": { "date": "2026-07-01", "dateSource": "ECONOMIC_TRANSFER_DATE", "method": "TRANSFER_DATE", "month": "2026-07", "firstYearMonths": 6 },
            "months": 6,
            "amount": { "amount": "2544.00", "currency": "EUR" },
            "rule": { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2 },
            "share": null,
            "href": "/api/v1/depreciation-assets/6f1c2a9e-0000-4000-8000-000000000010/schedule?from=2026&to=2026",
            "flags": []
          }
        ]
      },
      { "line": "AFA_SEPARATE_ASSETS", "taxCategory": null, "total": { "amount": "0.00", "currency": "EUR" }, "itemCount": 0, "subtotals": null, "items": [] }
    ]
  },
  "depreciation": {
    "status": "AVAILABLE",
    "amount": { "amount": "2544.00", "currency": "EUR" },
    "assets": [
      {
        "assetId": "6f1c2a9e-0000-4000-8000-000000000010",
        "assetType": "BUILDING",
        "description": null,
        "reviewState": "CONFIRMED",
        "status": "AVAILABLE",
        "amount": { "amount": "2544.00", "currency": "EUR" },
        "itemCount": 1,
        "reasons": [],
        "recording": { "state": "NOT_RECORDED", "versionId": null, "versionNumber": null, "throughYear": null, "reproducible": null },
        "href": "/api/v1/depreciation-assets/6f1c2a9e-0000-4000-8000-000000000010/schedule?from=2026&to=2026"
      }
    ],
    "gaps": [],
    "note": "Ergebnis nach AfA."
  },
  "result": { "amount": { "amount": "4296.00", "currency": "EUR" }, "kind": "SURPLUS", "basis": "AFTER_DEPRECIATION" },
  "capitalized": { "total": { "amount": "0.00", "currency": "EUR" }, "items": [] },
  "owners": [
    {
      "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021",
      "ownershipIds": ["6f1c2a9e-0000-4000-8000-000000000041"],
      "einnahmen": { "total": { "amount": "4860.00", "currency": "EUR" }, "lines": [] },
      "werbungskosten": {
        "total": { "amount": "2282.40", "currency": "EUR" },
        "lines": [
          { "line": "WEG_HAUSGELD", "taxCategory": "WEG_HAUSGELD", "total": { "amount": "756.00", "currency": "EUR" }, "itemCount": 6, "subtotals": null },
          { "line": "AFA_BUILDING", "taxCategory": null, "total": { "amount": "1526.40", "currency": "EUR" }, "itemCount": 1, "subtotals": null },
          { "line": "AFA_SEPARATE_ASSETS", "taxCategory": null, "total": { "amount": "0.00", "currency": "EUR" }, "itemCount": 0, "subtotals": null }
        ]
      },
      "result": { "amount": { "amount": "2577.60", "currency": "EUR" }, "kind": "SURPLUS", "basis": "AFTER_DEPRECIATION" },
      "capitalized": { "total": { "amount": "0.00", "currency": "EUR" } }
    },
    {
      "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022",
      "ownershipIds": ["6f1c2a9e-0000-4000-8000-000000000042"],
      "einnahmen": { "total": { "amount": "3240.00", "currency": "EUR" }, "lines": [] },
      "werbungskosten": {
        "total": { "amount": "1521.60", "currency": "EUR" },
        "lines": [
          { "line": "WEG_HAUSGELD", "taxCategory": "WEG_HAUSGELD", "total": { "amount": "504.00", "currency": "EUR" }, "itemCount": 6, "subtotals": null },
          { "line": "AFA_BUILDING", "taxCategory": null, "total": { "amount": "1017.60", "currency": "EUR" }, "itemCount": 1, "subtotals": null },
          { "line": "AFA_SEPARATE_ASSETS", "taxCategory": null, "total": { "amount": "0.00", "currency": "EUR" }, "itemCount": 0, "subtotals": null }
        ]
      },
      "result": { "amount": { "amount": "1718.40", "currency": "EUR" }, "kind": "SURPLUS", "basis": "AFTER_DEPRECIATION" },
      "capitalized": { "total": { "amount": "0.00", "currency": "EUR" } }
    }
  ],
  "notOwned": null,
  "flags": [
    {
      "code": "DEPRECIATION_SCHEDULE_NOT_RECORDED",
      "details": { "assetId": "6f1c2a9e-0000-4000-8000-000000000010", "assetType": "BUILDING", "currentVersionId": null, "currentThroughYear": null }
    },
    { "code": "ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL", "details": { "acquisitionIds": ["6f1c2a9e-0000-4000-8000-000000000002"] } }
  ],
  "review": {
    "final": false,
    "open": [
      { "code": "DEPRECIATION_SCHEDULE_NOT_RECORDED", "count": 1 },
      { "code": "ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL", "count": 1 }
    ],
    "info": [],
    "reviewStates": { "SUGGESTED": 0, "USER_CONFIRMED": 18, "ADVISOR_CONFIRMED": 0, "NEEDS_REVIEW": 0 }
  },
  "ruleVersions": [
    { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2, "title": "Lineare Gebäude-AfA im Privatvermögen (§ 7 Abs. 4 EStG)", "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 und S. 2 EStG", "status": "ACTIVE", "itemCount": 1 }
  ]
}
```

- **The figures:** Einnahmen 8,100.00 (rent 6 × 1,100.00, advances 6 × 250.00); Werbungskosten 3,804.00 = Hausgeld 1,260.00 + **AfA 2,544.00**; result **4,296.00** `SURPLUS`, `AFTER_DEPRECIATION`, lower by exactly 2,544.00 than Phase 7's 6,840.00. A: 4,860.00 − (756.00 + **1,526.40**) = 2,577.60; B: 3,240.00 − (504.00 + **1,017.60**) = 1,718.40; 2,577.60 + 1,718.40 = 4,296.00. The cash items' owner parts are §58C's largest remainder per item (1,100.00 → 660.00 / 440.00, 250.00 → 150.00 / 100.00, 210.00 → 126.00 / 84.00); the AfA parts are the schedule's.
- **Not final:** the AfA is not recorded, and the anschaffungsnahe check's window (2026-07-01 to 2029-06-30) is open (`WINDOW_OPEN`). Every cash item is classified and confirmed by the user (`USER_CONFIRMED`), so no attribution flag of §58C is open. The other cash lines, the items and the check's `acquisitions` entry are omitted; `reviewStates` counts the cash items.

**Example 2: 2027 with the repair capitalised and the Einbauküche, recorded before the repair** (synthetic, ACC8 and §60's example; `computedOn` 2028-03-01). Version 1 of the building was recorded through 2027 on 2028-01-20 with 5,088.00; the user then capitalised the repair of 2027-03-10 (35,700.00 gross) on the check. The Einbauküche (§59B's example, a separate asset confirmed, `acquiredOn` 2027-04-20, 6,000.00) is not recorded. Abridged to the AfA lines, `capitalized`, `depreciation`, `flags` and `review`; `"…"` marks omitted fields.

```text
"werbungskosten": { "total": "8772.00", "lines": [
  …, { "line": "WEG_HAUSGELD", "total": "2520.00" }, { "line": "MAINTENANCE", "total": "0.00" }, …,
  { "line": "AFA_BUILDING", "total": "5802.00", "itemCount": 2, "items": [
      { "componentId": "ACQUISITION:…002", "kind": "ACQUISITION", "basis": "254400.00", "rate": "1/50",
        "start": { "month": "2026-07", "method": "TRANSFER_DATE", … }, "months": 12, "amount": "5088.00",
        "rule": "DE_AFA_BUILDING_LINEAR@2", "flags": [] },
      { "componentId": "TRANSACTION_SPLIT:…071", "kind": "CAPITALIZED_ITEM",
        "source": { "sourceType": "TRANSACTION_SPLIT", "sourceId": "…071", "sourcePosition": null },
        "basis": "35700.00", "rate": "1/50", "start": { "month": "2027-01", "method": "START_OF_YEAR", … }, "months": 12,
        "amount": "714.00", "rule": "DE_AFA_BUILDING_LINEAR@2",
        "flags": [ { "code": "SUBSEQUENT_COST_START_TO_VERIFY" }, { "code": "ANSCHAFFUNGSNAHE_CAPITALIZED" } ] } ] },
  { "line": "AFA_SEPARATE_ASSETS", "total": "450.00", "itemCount": 1, "items": [
      { "assetId": "…011", "assetType": "SEPARATE_ASSET", "description": "Einbauküche, Wohnung 3 (synthetisch)",
        "componentId": "TRANSACTION_SPLIT:…072", "basis": "6000.00", "rate": "1/10",
        "start": { "month": "2027-04", "method": "MONTH_OF_ACQUISITION", … }, "months": 9, "amount": "450.00",
        "rule": "DE_AFA_MOVABLE_LINEAR@1", "flags": [] } ] } ] },
"capitalized": { "total": "41700.00", "items": [
  { "sourceId": "…071", "date": "2027-03-10", "taxCategory": "MAINTENANCE", "lineAmount": "35700.00",
    "component": { "assetId": "…010", "assetType": "BUILDING", "componentId": "TRANSACTION_SPLIT:…071", "computable": true, "reasons": [] },
    "flags": [ { "code": "ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN" } ] },
  { "sourceId": "…072", "date": "2027-04-28", "taxCategory": "OTHER_EXPENSE", "lineAmount": "6000.00",
    "component": { "assetId": "…011", "assetType": "SEPARATE_ASSET", "componentId": "TRANSACTION_SPLIT:…072", "computable": true, "reasons": [] },
    "flags": [] } ] },
"depreciation": { "status": "AVAILABLE", "amount": "6252.00", "gaps": [], "assets": [
  { "assetId": "…010", "assetType": "BUILDING", "status": "AVAILABLE", "amount": "5802.00", "itemCount": 2,
    "recording": { "state": "CHANGED_SINCE_RECORDED", "versionId": "…101", "versionNumber": 1, "throughYear": 2027, "reproducible": true } },
  { "assetId": "…011", "assetType": "SEPARATE_ASSET", "status": "AVAILABLE", "amount": "450.00", "itemCount": 1,
    "recording": { "state": "NOT_RECORDED", "versionId": null, "versionNumber": null, "throughYear": null, "reproducible": null } } ] },
"result": { "amount": "7428.00", "kind": "SURPLUS", "basis": "AFTER_DEPRECIATION" },
"owners": [ { "ownerPartyId": "…021", "werbungskosten": { "total": "5263.20", AFA_BUILDING "3481.20", AFA_SEPARATE_ASSETS "270.00" }, "result": "4456.80", "capitalized": "25020.00" },
            { "ownerPartyId": "…022", "werbungskosten": { "total": "3508.80", AFA_BUILDING "2320.80", AFA_SEPARATE_ASSETS "180.00" }, "result": "2971.20", "capitalized": "16680.00" } ],
"flags": [
  { "code": "DEPRECIATION_CHANGED_SINCE_RECORDED", "details": { "assetId": "…010", "versionId": "…101", "versionNumber": 1, "year": 2027,
      "recorded": "5088.00", "derived": "5802.00", "amountChanged": true, "causes": ["INPUTS"],
      "owners": [ { "partKey": "OWNER:…021", "ownerPartyId": "…021", "recorded": "3052.80", "derived": "3481.20" }, { "partKey": "OWNER:…022", "ownerPartyId": "…022", "recorded": "2035.20", "derived": "2320.80" } ],
      "components": [ { "componentId": "TRANSACTION_SPLIT:…071", "change": "ADDED", "recorded": null, "derived": "714.00" } ] } },
  { "code": "DEPRECIATION_SCHEDULE_NOT_RECORDED", "details": { "assetId": "…011", "assetType": "SEPARATE_ASSET", "currentVersionId": null, "currentThroughYear": null } },
  { "code": "ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL", "details": { "acquisitionIds": ["…002"] } } ],
"review": { "final": false,
  "open": [ DEPRECIATION_CHANGED_SINCE_RECORDED 1, DEPRECIATION_SCHEDULE_NOT_RECORDED 1, ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL 1, SUBSEQUENT_COST_START_TO_VERIFY 1 ],
  "info": [ ANSCHAFFUNGSNAHE_CAPITALIZED 1, ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN 1 ] }
```

- **The figures:** Einnahmen 16,200.00 (rent 12 × 1,100.00, advances 12 × 250.00); Werbungskosten 8,772.00 = Hausgeld 2,520.00 + `AFA_BUILDING` **5,802.00** (5,088.00 + 714.00) + `AFA_SEPARATE_ASSETS` **450.00**; result **7,428.00**. The repair is in `capitalized` (35,700.00) and in no Werbungskosten line; its AfA of 714.00 is in `AFA_BUILDING`. A: 9,720.00 − (1,512.00 + **3,481.20** + **270.00**) = 4,456.80; B: 6,480.00 − (1,008.00 + **2,320.80** + **180.00**) = 2,971.20; together 7,428.00. `capitalized`: A 25,020.00 + B 16,680.00 = 41,700.00 (the repair's parts 21,420.00 / 14,280.00, the kitchen's 3,600.00 / 2,400.00).
- **Not final, for four open reasons:** the building's recorded 2027 differs (5,088.00 recorded, 5,802.00 derived, the repair `ADDED`), the kitchen is not recorded, the repair's start is a proposal (`SUBSEQUENT_COST_START_TO_VERIFY`, a flag of the repair's component and so open on **every** year of it, not only its first: §59B "As implemented (VC-8-03)" 1), and the check's window is open. Recording version 2 with `acceptChangedYears: [2027]` (§60) and the kitchen's version 1 clears the first two; the third clears, in every year of the repair at once, only when the tax advisor confirms `subsequentCostStart`; the fourth when the window has closed and the check is final.

**Example 3: 2026 final** (synthetic, `computedOn` 2029-10-15). The same property after the building's version 2 was recorded through 2028 (2026 `UNCHANGED`: the repair's first month is 2027-01, §60), the check's window closed, every summed source with a `netAmount` (the Sonderumlage use's entered as 9,000.00), so the check is `final: true` (`ABOVE_THRESHOLD`). The 2026 view is Example 1 with:

```text
"depreciation": { "status": "AVAILABLE", "amount": "2544.00", "gaps": [],
  "assets": [ { "assetId": "…010", "recording": { "state": "UNCHANGED", "versionId": "…102", "versionNumber": 2, "throughYear": 2028, "reproducible": true } } ] },
"result": { "amount": "4296.00", "kind": "SURPLUS", "basis": "AFTER_DEPRECIATION" },
"flags": [],
"review": { "final": true, "open": [], "info": [] }
```

- **Final for the first time:** no open flag of the year, of an item or of the AfA. 2027 at the same date is still not final, by `SUBSEQUENT_COST_START_TO_VERIFY` alone (until the advisor confirms the start); so is 2028 and **every later year** in which the repair or the Sonderumlage use is active, since the flag is one of each item's component and marks all its years `PROVISIONAL` (§59B "As implemented (VC-8-03)" 1), not only the first.

**Example 4: an unconfirmed allocation** (synthetic variants of ACC8):

- **`BEFORE_DEPRECIATION`, 2026:** the allocation is still `UNREVIEWED`. The purchase is the building's only component, not computable:

  ```text
  "werbungskosten": { "total": "1260.00", … AFA_BUILDING "0.00" (itemCount 0), AFA_SEPARATE_ASSETS "0.00" },
  "depreciation": { "status": "DEPRECIATION_NOT_AVAILABLE", "amount": null,
    "gaps": [ { "code": "ALLOCATION_NOT_CONFIRMED", "assetId": "…010", "componentId": "ACQUISITION:…002",
                "ownerPartyIds": ["…021", "…022"], "details": { "reasons": ["ALLOCATION_NOT_CONFIRMED"] } } ],
    "assets": [ { "assetId": "…010", "status": "DEPRECIATION_NOT_AVAILABLE", "amount": null, "itemCount": 0,
                  "recording": { "state": "NOT_RECORDED", … } } ],
    "note": "Ergebnis vor AfA; die AfA ist nicht berechenbar, siehe gaps." },
  "result": { "amount": "6840.00", "kind": "SURPLUS", "basis": "BEFORE_DEPRECIATION" },
  "flags": [ DEPRECIATION_NOT_AVAILABLE { "gaps": [ … ] }, DEPRECIATION_SCHEDULE_NOT_RECORDED { "assetId": "…010", … }, ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL ],
  "review": { "final": false, "open": [ DEPRECIATION_NOT_AVAILABLE 1, DEPRECIATION_SCHEDULE_NOT_RECORDED 1, ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL 1, ALLOCATION_NOT_CONFIRMED 1 ] }
  ```

  Result 6,840.00 = 8,100.00 − 1,260.00 (A 4,104.00, B 2,736.00), as in Phase 7. The anschaffungsnahe check is `NOT_COMPUTABLE` (`ALLOCATION_NOT_CONFIRMED`) and keeps the year open as well.
- **`PARTIAL_DEPRECIATION`, 2027:** after Example 2, a superseding allocation is recorded and not yet confirmed (P2-D9). The purchase becomes not computable; the repair (an item part of the owner's pool, §59B "The end: one pooled basis per ownership tenure": while the purchase runs, the pooled figures equal the item's own series, so 2027 does not depend on the purchase's basis) and the kitchen stay computed: `AFA_BUILDING` 714.00 (A 428.40, B 285.60), `AFA_SEPARATE_ASSETS` 450.00 (A 270.00, B 180.00), `depreciation.amount` 1,164.00, one gap `ALLOCATION_NOT_CONFIRMED` on `ACQUISITION:…002`, `DEPRECIATION_INCOMPLETE` (open). Werbungskosten 2,520.00 + 1,164.00 = 3,684.00; result **12,516.00** (A 9,720.00 − 2,210.40 = 7,509.60; B 6,480.00 − 1,473.60 = 5,006.40). A recorded 2027 of the building, if any, now reads `DEPRECIATION_CHANGED_SINCE_RECORDED` as well (the allocation superseded, §60).

#### Deviations from the plan's sketch (P8-D12)

- **`depreciation: { status, amount, components, reasons }`** becomes `{ status, amount, assets, gaps, note }`: the computed components are the AfA lines' items (one place per figure, as every cash item has exactly one place), and the reasons are the gaps, each naming its asset, component and owners. The status values are the plan's.
- **`NO_ASSET`** and the `OWNER_WITHOUT_ACQUISITION` gap are added: neither "no asset" nor an inherited share may read as "no AfA".
- **Each line's code** is in the new field `line` (`taxCategory` `null` on the AfA lines), since the AfA is not a tax category.

#### Tests the implementation must have (VC-8-05)

- **Domain (pure, `tax-year-depreciation.test.ts` and `tax-year-view.test.ts`):**
  - the three statuses and three bases: no gap (`AVAILABLE`, `AFTER_DEPRECIATION`, also with 0.00 before every start and without a flag); a gap with an item (`PARTIAL`, `PARTIAL_DEPRECIATION`, `DEPRECIATION_INCOMPLETE`); gaps only (`DEPRECIATION_NOT_AVAILABLE`, `BEFORE_DEPRECIATION`, the flag); each gap reason alone; `NO_ASSET` with a purchase, with a capitalised item, with an Ownership only, and none before all of them; `OWNER_WITHOUT_ACQUISITION` as a gap at the property and the heir's level;
  - the lines: both present and empty in a year without AfA; the order after `OTHER_EXPENSE`; `line` and `taxCategory: null`; a line's total equals its items; a refund component negative;
  - **the result moved by exactly the AfA:** for random inputs, `result` with the AfA = `result` without it − the AfA lines' total, and the cash lines unchanged;
  - per owner: the parts taken as given (a fixture whose parts are deliberately not the shares' largest remainder, e.g. two purchases at different prices, keeps them); owners + `NOT_OWNED` = the property for each AfA item, line, the Werbungskosten and the result (§58C's property test extended with random AfA parts);
  - the owner level: only the owner's components, the owner's gaps, `DEPRECIATION_NOT_AVAILABLE` for C while A is `AVAILABLE`;
  - `capitalized.component` for each case (building, separate asset, not computable, `NO_ASSET`, `null` on other items);
  - the review table: every code of §59A, §59B and §60 at its level (table-driven against the adapter's mapping of each Depreciation code); `final` **true** for a year without any open flag and **false** with each open flag of the list above alone (one case per code, including `LOAN_INTEREST_NOT_ATTRIBUTED`, `ATTRIBUTION_INPUT_CHANGED`, `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`, each recording flag and each gap reason), and true again with each informative one alone;
  - `ruleVersions` with both AfA rules and their `itemCount`.
- **Adapter and repository (`tax-year-depreciation.test.ts`, `tax-year-view-repository.test.ts`, against PostgreSQL):**
  - **one snapshot:** a classification capitalising a source, an allocation confirm and a version record, each committed between two statements of the view's transaction, are not seen, and the view's `capitalized` and AfA agree (counter-check: the adapter run in its own transaction turns the test red);
  - the view's AfA items equal the schedule route's components of `year` for the same state, at both levels, field for field (amount, owners, rule);
  - the recording state equals §60's comparison for the year; a `VOID` asset not read; the items of a voided separate asset back in the building;
  - the cap with AfA components counted (5,000 including them → `200`, 5,001 → `TAX_YEAR_TOO_LARGE`);
  - the query plans; the import scan without a cycle among `tax-classification-repository.ts`, `tax-year-depreciation.ts` and `capitalized-items.ts`;
  - "no cash mutated" over the extended table list above; a write inside the view's transaction refused (`25006`).
- **API:** the DTO of `Line` (`line`), `AfaItem`, `depreciation`, `capitalized.component`, `result.basis` at both levels; the existing tests updated for the two new lines and the `depreciation` block (the Phase-7 assertions on `final: false` and `DEPRECIATION_NOT_AVAILABLE` change to the new rule).
- **End to end** (`tax-year-view.e2e.test.ts` extended; synthetic): Examples 1–4 literally, and ACC7's year with interest booked via a Loan: `LOAN_INTEREST_NOT_ATTRIBUTED` keeps it from being final after its AfA is recorded (with §58D, a debit without a set on its booking date: ACC7's own debit is then attributed). **Realm isolation:** another Realm's asset, version, capitalised source or Ownership on a same-named setup never reaches the AfA lines, the gaps or the flags.

#### Counter-checks and mutations

**Counter-checks** (each an assertion that the system refuses or leaves out the thing):

- **AfA written as cash:** no Transaction or split exists for any AfA figure; the "no cash mutated" check holds around every view; an AfA item has no `transactionId` or `direction`;
- **AfA counted twice:** a capitalised item's amount is in `capitalized.total` and in no line; its AfA is in exactly one AfA line; `capitalized.total` is never in the result; a component appears once across both lines; a linked item is in `AFA_SEPARATE_ASSETS` and not in `AFA_BUILDING`;
- **a result without the AfA when it is computable:** whenever `depreciation.status` is `AVAILABLE` or `PARTIAL`, the result equals Einnahmen − (cash Werbungskosten + AfA lines), and `result.basis` is not `BEFORE_DEPRECIATION`;
- **an AfA figure estimated:** a not-computable component contributes nothing to any line and is named in `gaps`; "no asset" is a gap, never 0.00 with `AVAILABLE`;
- **final while not recorded:** a year with a component active and no `CURRENT` version covering it, or a changed one, is `final: false`; so is a year with `LOAN_INTEREST_NOT_ATTRIBUTED`, `ATTRIBUTION_INPUT_CHANGED` or `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` and an otherwise recorded AfA;
- **a recorded figure shown as the AfA:** after a change, the line shows the derived figure and the recorded one only in the flag's details;
- **the owners re-split:** the owners' AfA equals the schedule's parts, not the shares × the property's AfA;
- **Realm:** as the end-to-end test above.

**Mutations** that must turn the tests red (each applied alone, the suite run, the code restored):

- the AfA lines left out of the Werbungskosten total, or added twice (once per owner and again at the property);
- `capitalized.total` added to the Werbungskosten;
- `result.basis` left at `BEFORE_DEPRECIATION`, or `AFTER_DEPRECIATION` with a gap;
- a not-computable component counted as 0.00 without a gap (`NO_ASSET` or a reason dropped);
- the owners' AfA re-split by the property's shares (`largestRemainder` on the AfA);
- the recorded version's amounts shown in place of the derived ones;
- any one recording flag, `LOAN_INTEREST_NOT_ATTRIBUTED` or a gap reason treated as informative (`final` true too early);
- an informative AfA flag treated as open (`final` never reachable: Example 3);
- the adapter called outside the view's transaction (the snapshot test);
- a `VOID` asset read;
- the AfA components not counted toward the cap;
- the Realm filter dropped from the adapter's asset read.

#### Pointers for VC-8-06 (ACC8)

- **ACC8's view steps** use the four examples above with their figures: 2026 `AFA_BUILDING` 2,544.00 (A 1,526.40, B 1,017.60), result 4,296.00 `AFTER_DEPRECIATION`, lower by exactly 2,544.00; 2027 `AFA_BUILDING` 5,802.00 (A 3,481.20, B 2,320.80) and `AFA_SEPARATE_ASSETS` 450.00 (A 270.00, B 180.00) once the repair is capitalised and the kitchen recorded as a separate asset; the variants `BEFORE_DEPRECIATION` and `PARTIAL_DEPRECIATION`.
- **"2027 after recording: final when nothing else is open"** (the plan's ACC8 sketch) holds only once `subsequentCostStart` is verified (§59B open question 1) before the rule is frozen (§60 open question 5: after the freeze a confirmation is a version `@3` from a year on, and the years computed under `@1` and `@2` keep the flag; the freeze point is the recording switch's first productive enablement, §60 open question 11, decided 2026-10-31, third set) and the check's window has closed: as implemented, `SUBSEQUENT_COST_START_TO_VERIFY` is a flag of the item's component (§59B "As implemented (VC-8-03)" 1), so 2027, 2028 and every later year in which the repair or the use is active stay not final by it, not only each item's first year. ACC8 should assert **2026 final** (Example 3, with an injected clock after the window), 2027 **not final with exactly that flag** after recording, and the flag on each later year of ACC8's range as well.
- **Interest via a Loan** (ACC7's debit): `LOAN_INTEREST_NOT_ATTRIBUTED` keeps its year from being final after the AfA is recorded. Since §58D (VC-X-29) is implemented, ACC7's debit is attributed (its Loan is allocated `MANUAL` `1/1` from 2026-03-15); this step uses ACC7's second Loan debit (120.00 on 2027-09-20, before its Loan's first set from 2027-10-01), which keeps the flag.
- **Mutations of ACC8** that this section serves: "`result.basis` left at `BEFORE_DEPRECIATION`, or the AfA not subtracted", "a capitalised item left in the Werbungskosten as well".
- **invariant-suite, VC-8-05's section** maps: the result moved by exactly the AfA; owners + `NOT_OWNED` = the property including the AfA; `final` only without an open flag; the view and the schedule from one snapshot; no AfA as cash.
- **As implemented (VC-8-06):** ACC8 is `phase-8-acceptance.e2e.test.ts` (invariant-suite §51) with these steps on its own fixture through the API, the Einbauküche included and an odd-cent item of 1,234.56 on 2027-12-30, so its 2027 is 5,826.69 + 450.00 (not 5,802.00); 2026 final after recording, 2027 and 2028 open by `SUBSEQUENT_COST_START_TO_VERIFY` alone; the Loan step a 120.00 debit before the Loan's first set (2026-09-20, set from 2026-10-01). Both mutations of this section turn it red.

#### Open questions for review

1. **The cap counts the AfA components** (proposal: the conservative reading of "the response carries them"; not decided). The alternative is to count cash items only, since the AfA is bounded by §59A on its own. **Decided by the owner on 2026-10-31 (second set):** the cap counts the AfA components; above it the answer is `TAX_YEAR_TOO_LARGE`, never a truncated view with incomplete sums.
2. **`OWNER_WITHOUT_ACQUISITION` as a gap** (the year `PARTIAL` or `DEPRECIATION_NOT_AVAILABLE` for an heir) rather than a flag on an `AVAILABLE` year. The proposal keeps `AFTER_DEPRECIATION` meaning "every owner's AfA computed". The alternative leaves the status to the components and relies on the open flag alone.
3. **`NO_ASSET` raised by a `VALID` Ownership alone**, without any purchase or item recorded. The alternative raises it only when a purchase or an item is recorded, so a property entered without its purchase reads `AVAILABLE` 0.00 with no flag, which this spec considers a silent error.
4. **Two lines** (`AFA_BUILDING`, `AFA_SEPARATE_ASSETS`) rather than one `AFA` line with the asset type on each item (proposal; not decided). **Decided by the owner on 2026-10-31 (second set):** two fixed lines, `AFA_BUILDING` and `AFA_SEPARATE_ASSETS`, both counting towards the Werbungskosten.
5. **The new `line` field** on every line (with `taxCategory` `null` on the AfA lines). The alternative puts the AfA codes into `taxCategory`, which would mix a line code into the tax vocabulary that §55 and §56 validate.
6. **`RECORDED_VERSION_NOT_REPRODUCIBLE` keeps a year from being final** (open). The flag itself is a **proposal** of §60 (open question 7 there), not decided; the view carries it at the level §60's review settles. If it is dropped or made informative, the view follows and item 2 of the `final` list changes accordingly. **Decided by the owner on 2026-10-31 (second set):** it keeps the year from being final; the recorded original stays as stored and the difference is shown.

#### As implemented (VC-8-05)

Implemented as specified above, with the owner's decisions of 2026-10-31 (second set: open question 1, the cap counts the AfA components, `TAX_YEAR_TOO_LARGE` above it; open question 4, two lines `AFA_BUILDING` and `AFA_SEPARATE_ASSETS`; open question 6, `RECORDED_VERSION_NOT_REPRODUCIBLE` open, the recorded original kept as stored and the difference shown) and the third set via #203 (the view does **not** read the recording switch; with nothing recorded each asset with a component active in the year adds the open `DEPRECIATION_SCHEDULE_NOT_RECORDED`, so no year with AfA is final). **While `DEPRECIATION_RECORDING_ENABLED` is off (the shipped default), every productive AfA figure of the view is the provisional preview of §60:** the lines, the block and `result.basis` are the live derivation's, and `final` is false for every year with AfA. Points where the code is more precise than, or deviates from, the text above:

1. **Code.** `domains/taxation/tax-year-depreciation.ts` (the input type `TaxYearDepreciation`, `afaOf`: the lines, the gaps, the status, the block, the year's AfA flags and what `review` counts; `componentOfItem`; `afaComponentCount`), wired into `buildTaxYearView`; `tax-year-sections.ts` (`withAfa`: the two lines appended, the Werbungskosten total and the result with the AfA, `result.basis` from the status); `tax-year-review.ts` (`reviewOf` takes the AfA's units, `ruleVersionsOf` the AfA's rule references; the open year flags gain `DEPRECIATION_INCOMPLETE` and §60's three recording flags). The adapter `infrastructure/postgres/tax-year-depreciation.ts` (`taxYearDepreciationIn`): the `ACTIVE` assets of the PropertyReference in the Realm (the building first, then by id), each through `readScheduleIn` (§59A/§59B's read, in the view's transaction) and `deriveSchedule(from = to = year)`; §60's comparison and reproduction through `withRecording` at the view's level (the asset's `CURRENT` version by `currentVersionOf`, same transaction); the levels carried by `levelOf` (`INFORMATIVE_CODES` of §59A, every other code open); `withoutAsset` from the Acquisitions, the capitalised items through `capitalizedItemsIn` and the `VALID` Ownerships. `readTaxYear` calls it after its own reads, inside `taxYearSnapshot`, with the repository's own `capitalizedSources` reader (`capitalizedItemsIn` already took it as a parameter since VC-8-03, so `main.ts` and `capitalized-items.ts` are unchanged). The SHA-256 adapter for the comparison is imported in `infrastructure/` (no new dependency of the use case). The edge Taxation → Depreciation was already forbidden in `architecture.test.ts` (VC-8-03); no domain file imports the other domain.
2. **The domain's shape.** `TaxYearSection.afaLines` (Werbungskosten only) holds the two AfA lines; the API answers them appended to `werbungskosten.lines` after `OTHER_EXPENSE`, as specified, so the domain's cash lines stay typed as cash lines. Every cash line gains `line` (= `taxCategory`). An owner's and `NOT_OWNED`'s totals carry the AfA lines the same way. `TaxYearItem.component` is set on the items of `capitalized` only; the API answers `component` there (`null` when no asset lists the item) and not on the other places.
3. **The input's extra fields.** Beside §58C's sketch, each asset carries `componentIndex` (every component of the asset whatever its years, for `capitalized[].component`: an item's component may start in another year) and each part `share` (the part's share of the component, `"3/5"`, shown as `AfaItem.share.share`) and `reasons`. A part's `fraction` is the schedule's year fraction.
4. **Gaps.** An asset's reasons give one gap with `componentId` `null`; a component's reasons (and its parts' reasons that are not the asset's) one gap per component, `ownerPartyIds` the owners of its parts not computed (all its parts when the component is not computable). **A component with some parts computed and some not** (an owner's `DISPOSAL_DATE_MISSING`) is both an AfA item with the computed parts' sum and a gap naming the other owners, so the property is `PARTIAL` and the owner without a figure `DEPRECIATION_NOT_AVAILABLE`. `OWNER_WITHOUT_ACQUISITION` is one gap per asset with `details: { owners: [the schedule's details] }`; `NO_ASSET` has `details: { acquisitionIds, items, ownershipInYear }`. A gap of the whole asset (an asset reason, `NO_ASSET`) has `ownerPartyIds: []` and concerns every owner.
5. **Which assets are listed.** An asset with a component active in `year`, with an asset reason (in every year, as the text reads: an unconfirmed asset keeps every year of the view open until confirmed; the spec does not bound it by the asset's first year), or with `OWNER_WITHOUT_ACQUISITION` in the year (so a building whose owners hold no purchase still shows its gap, never 0.00 silently).
6. **Flags.** The year's flags lead with the AfA's: the status flag (`DEPRECIATION_NOT_AVAILABLE` or `DEPRECIATION_INCOMPLETE`, `details: { gaps }`), then per asset in asset order §60's recording flags (only for an asset with a component active in `year`) and `GWG_THRESHOLD_MAY_APPLY` (informative, `details.assetId` added); then §58C's. At the property level an AfA item's flags are the component's and each part flag once (`details.ownerPartyIds`, as the schedule's component year); at the owner level the owner's part's. `review` counts each code once per AfA item and once per gap, with the level carried.
7. **The cap** counts, at every level, the property's AfA items and gaps with a component (`afaComponentCount`), after the derivation, as the cash items (§58C "As implemented (VC-7-04)").
8. **Phase 7's fixtures.** A PropertyReference without a depreciation asset but with a `VALID` Ownership in the year now shows `NO_ASSET` (`DEPRECIATION_NOT_AVAILABLE` and `NO_ASSET` in `review.open`); a year with neither an asset nor an Ownership, purchase or capitalised item has no AfA and can be final. ACC7 (no asset) keeps `DEPRECIATION_NOT_AVAILABLE` and `BEFORE_DEPRECIATION` by `NO_ASSET`.
9. **Tests.** `domains/taxation/tax-year-depreciation.test.ts` (statuses and bases, each gap reason, `NO_ASSET`'s three causes and none, `OWNER_WITHOUT_ACQUISITION`, the lines, the result moved by exactly the AfA over 200 random inputs, the parts taken as given and owners + `NOT_OWNED` = the property over 150 random inputs, the owner level, `capitalized.component`, `final` per open and informative code, Example 2's figures, `ruleVersions`, the cap at 5,000/5,001); `infrastructure/postgres/tax-year-depreciation.test.ts` (the levels of the review table through the adapter's `levelOf`, the AfA equal to the schedule's components of the year at both levels, `NOT_RECORDED` with nothing recorded, `UNCHANGED` and final after recording, `CHANGED_SINCE_RECORDED` after a superseded allocation, a `VOID` asset not read, one snapshot through a test seam of `readTaxYear` (`afterOwnReads`: a capitalisation, an allocation superseded and a version recorded meanwhile are not seen), the cap with the AfA counted, the query plans of the asset, capitalised-split and `CURRENT` queries, the import scan, no cash mutated over the extended table list and `25006`); `api/tax-years.test.ts` (the DTO); `tax-year-afa.e2e.test.ts` (ACC8: Example 1 with the switch off and on, Example 4's `BEFORE_DEPRECIATION`, Example 2, Example 4's `PARTIAL_DEPRECIATION`, Example 3 with 2026 final and 2027, 2028 not final by `SUBSEQUENT_COST_START_TO_VERIFY` alone, a Loan debit before the Loan's first set keeping 2026 open, no cash mutated, Realm isolation). The e2e's purchase costs are unpaid, so `ACQUISITION_COST_UNPAID` (informative) is on the purchase item and in `review.info`; no figure and no open flag differs from the examples. `tax-year-view.test-support.ts`'s "no cash mutated" list gains `acquisition_cost`, `property_reference`, the three depreciation asset tables and 0052's eight tables.
10. **Mutations run** (each alone, the suite red, restored): the AfA lines left out of the Werbungskosten total, or added twice; `capitalized.total` added to the Werbungskosten; `result.basis` left at `BEFORE_DEPRECIATION`, or `AFTER_DEPRECIATION` with a gap; a component reason dropped (no gap); `NO_ASSET` dropped; the owners' AfA re-split by the parts' shares of the property's figure; the recorded version's amounts shown in place of the derived ones; `DEPRECIATION_SCHEDULE_NOT_RECORDED`, `RECORDED_VERSION_NOT_REPRODUCIBLE`, `LOAN_INTEREST_NOT_ATTRIBUTED` or a gap reason treated as informative; every Depreciation code treated as open (`final` never reachable: Example 3); the adapter run in its own transaction (the snapshot test); a `VOID` asset read; the AfA components not counted toward the cap. **The Realm filter of the adapter's asset read survives** as an equivalent mutant: `depreciation_asset`'s composite key to `property_reference (id, mre_realm_id)` admits no asset of another Realm on the PropertyReference, which `readTaxYear` has already read in the caller's Realm (as §60's single version read, "As implemented (VC-8-04)" 11).
11. **Follow-up: the level on the AfA item flags** (Entscheidung des Projektinhabers, 2026-11-07; §58T "Follow-up: the level on the AfA item flags"): each flag of an AfA item (`werbungskosten.lines[]` `AFA_BUILDING` / `AFA_SEPARATE_ASSETS`, `items[].flags[]`) is now `{ code, level, details }`, the level as the schedule raised it; nothing else of the view changed.

### Amendment: § 82b, an owner reduces their share during a distribution (VC-X-157, decided: migration at implementation)

**Status:** **specified and decided** (questions 1–6 decided by the owner on 2026-12-29: 2–6 as proposed, **1 differently**: the year of the fold is the year of the first day with the smaller share, for a partial and a full sale alike; "Decided" at the end of this amendment; none decided under standing authorization). Spec go and the start go for the code PR after this spec's merge: Entscheidung des Projektinhabers, 2026-12-28, zur Steuerrecherche H1–H8, point 10 and "Reihenfolge" („Start-Gos für die Code-PRs zu 3, 9 und 10 hiermit nach Merge der jeweiligen Spec“). **Until the code is merged DE's behaviour stays** (point 10: „Bis zum Code bleibt DE's Verhalten“), and `docs/germany/beratungsfragen.md` §5 stays open (point 10: „§ 5 bleibt offen“). Backlog VC-X-157.

**What it amends:** this section's "Per owner (P7-D7)", the bullets "An owner's tenure (for § 82b)" and "§ 82b, the per-owner fold", and "§ 82b parts in the view" (`DISTRIBUTION_FOLDED_PER_OWNER`); §58B's open question 10 as VC-7-04 answered it; §58E Part 2 (a new acknowledgement kind, question 4). It closes the limit `beratungsfragen.md` §5 describes for DE today („eine bloße Anteilsänderung ohne Verkauf faltet nichts“) once implemented. **By the decision of 2026-12-29 (question 1) it also amends the existing fold at a full sale**: the year a tenure's fold goes to is the year of the day after its last `validUntil`, no longer the year of `validUntil` ("One year rule for both cases" below).

**Unchanged guarantees:**
- §58B's per-property list and its `yearAmount`: the property's parts are not changed; only the owners' parts in the view move between years.
- The participants of a § 82b source are the owners on the source's date (the share date), as today: **the buyer receives nothing** (point 10: „der Käufer erhält nichts“).
- A tenure that ends within the distribution (the whole share sold) folds as today (§ 82b Abs. 2 EStDV; Prüfbericht 2026-11-01, Frage 19), **except for the year the fold goes to** (decided 2026-12-29, question 1): the year of the day after the tenure's last `validUntil`. The amounts folded stay those of today.
- **No reduction by months** (point 10: „keine Monatskürzung“): the date within the year changes nothing.
- An owner whose share grows, or stays, during the distribution keeps their parts in their years, as today.
- For every item, year and owner, the owners' parts plus `NOT_OWNED` sum exactly to the property's; each owner's parts over all years sum to that owner's share of the source.
- No cash, no classification, no stored figure changes; the view stays a derived read (P7-D8).

#### The decided basis (verbatim)

> 10. H6: Spec nach dem Go-live (Go hiermit): Mindert ein Eigentümer seinen Anteil während einer §-82b-Verteilung, zieht er den veräußerten Bruchteil seines offenen Rests (einschließlich des laufenden Jahres) im Veräußerungsjahr ab, der übrige Rest läuft weiter (Beispiel: 8.000 € in 2027, dann 2.000 €); der Käufer erhält nichts; keine Monatskürzung. Das Jahr trägt einen offenen Hinweis bis zur Kenntnisnahme mit Bestätigung der Kanzlei, weil die Auslegung nicht höchstrichterlich belegt ist. Bis zum Code bleibt DE's Verhalten; § 5 bleibt offen.

(Entscheidung des Projektinhabers, 2026-12-28, zur Steuerrecherche AfA vom 28.12.2026, H1–H8, „Jetzt wirksam“ point 10.) The timing in „nach dem Go-live“ is lifted by the owner's decision of 2026-12-28, abends, point 1.

The research (`docs/germany/steuerrecherche-2026-12-28.md`, H6; mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 28.12.2026):
- H6a, „Einzelfall“: the proportional fold is „die überzeugendste Auslegung“; § 82b Abs. 2 EStDV has no formula for a mere reduction of a co-ownership share, and no directly fitting decision of the BFH was found.
- H6b, „Trifft nicht zu“ (simply deducting 4,000.00 a year on): „Die bisherige Logik sollte diese Konstellation erkennen und zur Entscheidung vorlegen. Dem Käufer würde ich aus der Reihe des Verkäufers keinen Betrag übertragen.“
- H6c, „Trifft zu“: 20,000.00 in 2025 over five years, half the share sold on 01.07.2027 → the seller deducts 4,000.00, 4,000.00, **8,000.00**, 2,000.00, 2,000.00 (2025–2029); „4.000 € + 6.000 € wären 2.000 € zu viel“; „Im vorgeschlagenen Modell führt der 1. Juli zu keiner weiteren Monatskürzung.“ And: „Für einen gleichmäßig zugeordneten Aufwand den veräußerten Bruchteil des bisherigen eigenen Anteils verwenden. Bei einer Reduktion von 60 % auf 30 % wären das 50 % des eigenen offenen Betrags.“

#### As the code stands (main 05e5eea; paths relative to `services/de-backend/src/`)

- `domains/taxation/tax-year-shares.ts`, `foldPerOwner`: each base part of `distribute` is shared out (`shareOut`, largest remainder) over `participantsOn(ownerships, source.date)`; an owner whose **tenure** (`continuousOwners`: the continuous run of `VALID` Ownerships of the same Party holding the share date) ends in a year E before the last year deducts, in E, their parts of E and of every later year. A share change by closing and continuing the Ownership the next day (§26.2) is not the end of the tenure, so **a reduction folds nothing**: the owner keeps the parts of the share they held on the source's date.
- `domains/taxation/tax-year-items.ts` (around line 93–112): the view's item takes the folded parts and, when any owner's tenure ends, carries `DISTRIBUTION_FOLDED_PER_OWNER` with `details: { yearAmount, lineAmount, owners: [{ ownerPartyId, endYear }] }`.
- `domains/taxation/rules/de-82b-distribution.ts`: `DE_82B_DISTRIBUTION@1` with `{ minYears: 2, maxYears: 5, taxCategories, requiresMostlyResidentialConfirmation }`; the fold is not a parameter. The rule is **not pinned** in `infrastructure/hashing/frozen-rules.test.ts` (question 5).
- §58E Part 2's acknowledgements: `tax_year_acknowledgement` and its kind CHECK (as of migration 0071, widened by later migrations).

#### The rule (proposal; the parts point 10 fixes are marked „decided“)

1. **When it applies.** An owner O holds share `a` of a PropertyReference on a § 82b source's date (a participant of the source). Within O's tenure, on a day D within the distribution's years F … F+n−1, O's share falls from `b` to `c` with `0 < c < b` (the Ownership with `b` is closed on D − 1 and continued with `c` from D; §26.2). The **reduction year** is **E = year(D)**, the year of the first day with the smaller share (`validUntil` + 1 day, the economic transfer) (**decided 2026-12-29, differs from the proposal year(D − 1)**; "Decided" below). A share of 0 is the end of the tenure: the existing fold, with the same year rule ("One year rule for both cases").
2. **The sold fraction (decided: „den veräußerten Bruchteil seines … Rests“).** f = (b − c) / b, exact as a fraction (H6c: 60 % → 30 % is 50 %). Proposal for several changes: f is taken against the share O held just before the reduction, and only the part below the share held on the source's date counts (question 2).
3. **The fold (decided: „einschließlich des laufenden Jahres … der übrige Rest läuft weiter“).** Let p_k be O's part of year k (O's share of base part P_k, as today). In E, O deducts p_E plus f × Σ_{k>E} p_k; in each year k > E, O deducts (1 − f) × p_k. This equals the decided wording f × (open rest including E) + (1 − f) × p_E, and gives the decided example: 4,000.00 + 50 % × 8,000.00 = **8,000.00** in 2027, then 2,000.00 in 2028 and 2029.
4. **No reduction by months (decided).** The day D within E does not change any amount.
5. **The buyer receives nothing (decided).** The participants stay those on the source's date; a Party that joins later never takes a part of the source.
6. **Rounding** (question 3; reserved). **Proposal:** per later year k, the folded cents `round_half_up(p_k × f)` move to E and the remaining `p_k − that` stay in k, so O's parts sum to O's share exactly and each stays ≥ 0.
7. **The open hint (decided: „Das Jahr trägt einen offenen Hinweis bis zur Kenntnisnahme mit Bestätigung der Kanzlei“).** **Proposal:** the reduction year E carries a new year flag **`DISTRIBUTION_82B_PARTIAL_SALE`** at the open level (not final) with `details: { sourceId, ownerPartyId, shareBefore, shareAfter, soldFraction, reductionDate, foldedAmount }`, acknowledged per year with a new §58E Part 2 kind (question 4); the item carries `DISTRIBUTION_FOLDED_PER_OWNER` with a new `reductions: [{ ownerPartyId, year, soldFraction }]` beside `owners` (additive).
8. **The rule version.** **Proposal:** `DE_82B_DISTRIBUTION@1` gains a parameter `shareReduction: 'SOLD_FRACTION_OF_OPEN_REST_IN_REDUCTION_YEAR'` and a change note in `source` citing point 10 and H6, in place (the Phase-7 freeze applies only from the owner's start-day entry, Entscheidung des Projektinhabers, 2026-12-28, abends, point 2), and is pinned in `frozen-rules.test.ts` with its first hash in the same commit (question 5).

#### Edge cases (proposal)

- **The reduction in the first year F:** E = F; O deducts p_F + f × Σ_{k>F} p_k in F.
- **The reduction in the last year:** nothing remains after E; no fold, no flag.
- **Two reductions** (60 % → 30 % in E1, 30 % → 15 % in E2): applied in order; the second takes f₂ = 15/30 of what is left after the first (question 2).
- **A reduction after an increase** (O bought more after the source's date, then sells some): only the part below the share held on the source's date counts (question 2).
- **A reduction to 0 later in the run:** the existing fold for the rest, after the partial fold.
- **Several co-owners reducing in the same year:** each owner on their own; `NOT_OWNED` keeps its parts.
- **A share that is first reduced and later raised again:** the fold of the reduction stands; the later increase brings nothing back (the buyer rule, applied to O's own later purchase).
- **A source whose share date lies outside its tax year** (`SHARE_DATE_OUTSIDE_TAX_YEAR`): unchanged; the participants are those on the share date.

#### Effect on existing data, clients and tests

- No stored data changes; the view is derived. An owner's figures in E and later years change only for a source with such a reduction; ACC7 has none (to be confirmed by its test).
- **The full sale (question 1, decided 2026-12-29):** for a § 82b source whose participant's tenure ends on a 31 December, the folded parts move one year later in the view (from the year of `validUntil` to the next). See "Effect on stored data" below.
- `DISTRIBUTION_FOLDED_PER_OWNER` gains `reductions` (additive); a new year flag and a new acknowledgement kind (additive).
- The test that asserts „a share change folds nothing“ changes explicitly (named in the code PR).

#### Tests the implementation needs

- Domain (`tax-year-shares.test.ts`): the decided example (sole owner, 20,000.00 in 2025 over 5 years, half sold on 01.07.2027 → 4,000.00, 4,000.00, 8,000.00, 2,000.00, 2,000.00; the buyer 0.00 in every year); 60 % → 30 % (50 % of the open amount); a reduction in F and in the last year; two reductions; a reduction after an increase; amounts in cents that need rounding (0.05 over 3, one third sold); the sum per owner and per year exact.
- The view: the flag in E only, `NOT_FINAL` until acknowledged; acknowledged → final as far as this flag goes; the item's `reductions`; owners plus `NOT_OWNED` equal the property per year.
- The acknowledgement: the new kind accepted, its fingerprint, the CHECK past the repository with a counter-check; `down` refuses while an acknowledgement of the kind exists.
- `frozen-rules.test.ts`: the new pin (and the counter-check that the new parameter moves it).

#### Mutations (each alone must turn a test red)

- The fold takes p_E plus f × (p_E + Σ_{k>E} p_k): in the example 4,000.00 + 6,000.00 = 10,000.00 in 2027 (the „4.000 € + 6.000 €“ error the research names: 2,000.00 too much).
- The fold takes f × p_E plus f × Σ_{k>E} p_k: in the example 2,000.00 + 4,000.00 = 6,000.00 in 2027 (2,000.00 too little).
- A reduction by months (D's day within the year counted).
- The buyer given a part.
- f taken against the share on the source's date instead of the share before the reduction.
- The flag dropped, or the year final without the acknowledgement.

#### Migration

The next free number at implementation, only for the new acknowledgement kind (widening the kind CHECK of `tax_year_acknowledgement`). No column, no backfill, no conversion. `down` refuses while an acknowledgement of the new kind exists. Without question 4's proposal (no acknowledgement kind) none.

#### Release note

„Verkauft ein Eigentümer während einer Verteilung nach § 82b EStDV einen Teil seines Anteils, zieht DE den verkauften Bruchteil seines offenen Rests im Verkaufsjahr ab; das Jahr bleibt offen, bis Sie den Hinweis mit Bestätigung Ihrer Kanzlei zur Kenntnis nehmen.“ (proposal; final with the code PR.)

#### Open questions (for the owner; all reserved by §33A.2)

1. **The reduction year.** **Proposal:** E = the year of the last day of the larger share (`validUntil` of the closed Ownership), as the existing fold uses the end of the tenure. **Alternative:** the year of the economic transfer of the Acquisition that records the sale (needs the Acquisition link; an ownership change without an Acquisition would then not fold).
2. **The base of the sold fraction with several changes.** **Proposal:** f = (b − c) / b against the share just before each reduction, counting only the part below the share held on the source's date (a share bought later never folds a part of a source O did not bear in that size). **Alternative:** f always against the share on the source's date, with all reductions of the run summed.
3. **Rounding** (how amounts are rounded). **Proposal:** per later year, `round_half_up(p_k × f)` moves to E and the remainder stays (rule item 6). **Alternative:** the folded total `round_half_up(f × Σ_{k>E} p_k)` once, the remaining parts of the later years by largest remainder.
4. **The open hint and its acknowledgement.** **Proposal:** a new year flag `DISTRIBUTION_82B_PARTIAL_SALE` at the open level and a new §58E Part 2 kind; the acknowledgement records that the Kanzlei confirmed (a required note naming the confirmation, no document stored). **Alternative:** an informative flag only (the year can become final without an acknowledgement), which point 10's „bis zur Kenntnisnahme mit Bestätigung der Kanzlei“ seems not to allow.
5. **The rule and its pin.** **Proposal:** a parameter `shareReduction` on `DE_82B_DISTRIBUTION@1` with a change note, in place, and the rule pinned from this commit on (it is a Phase-7 rule that the start-day freeze will cover; today it has no pin). **Alternative:** no parameter: the fold stays code only, and `DE_82B_DISTRIBUTION@1` is pinned unchanged (a later reading would then not show in the rule's hash).
6. **The cockpit text of the flag** (a ui-guide change, reserved). **Proposal:** „{Eigentümer} hat am {Datum} einen Teil seines Anteils verkauft ({vorher} → {nachher}). DE zieht den verkauften Bruchteil des offenen Rests der Verteilung nach § 82b EStDV ({Betrag}) in diesem Jahr ab; die Auslegung ist nicht höchstrichterlich belegt. Nehmen Sie den Hinweis zur Kenntnis, wenn Ihre Kanzlei sie bestätigt hat.“ **Alternative:** your own wording.

#### Decided (Entscheidung des Projektinhabers, 2026-12-29)

> == #690 (VC-X-157, §82b bei Teilverkauf) ==
> 1. Abweichung: Veräußerungsjahr ist das Jahr des ersten Tags mit dem verringerten Anteil (validUntil + 1 Tag, der wirtschaftliche Übergang), nicht das Jahr von validUntil. Beim Übergang am 01.01. fällt die Einkunftsquelle erst im neuen Jahr weg. Prüfen, ob die bestehende Faltung beim vollständigen Verkauf dieselbe Jahresgrenze über validUntil setzt; wenn ja, in dieser Spec als eine Regel für beide Fälle korrigieren und mir melden. Test: Übergang 01.01.2028, validUntil 31.12.2027 → Faltung 2028.
> 2–5 wie vorgeschlagen: f gegen den Anteil unmittelbar vor jeder Minderung, nur der Teil unter dem Anteil am Quellendatum; je Folgejahr round_half_up(p_k × f) ins Veräußerungsjahr, Rest bleibt; offenes Jahresflag DISTRIBUTION_82B_PARTIAL_SALE plus neue Kenntnisnahme-Art in §58E Teil 2 mit Pflichtvermerk zur Bestätigung der Kanzlei, Migration erweitert den CHECK; Parameter shareReduction auf DE_82B_DISTRIBUTION@1 in place, Pin ab diesem Commit.
> 6. ui-guide-Go für den Flag-Text wie vorgeschlagen. Release-Note-Text in Ordnung.
> Start-Go für den Code-PR nach Merge der Spec, wie am 28.12. gegeben.

Per question:
1. **Differs from the proposal.** The reduction year E is the year of D, the first day with the smaller share (`validUntil` + 1 day, the economic transfer), not the year of `validUntil`. Rule item 1 says so. The owner asked to check the full sale; the result is in "One year rule for both cases" below.
2. **As proposed.** f is taken against the share just before each reduction, counting only the part below the share on the source's date.
3. **As proposed.** For each later year, `round_half_up(p_k × f)` moves to E and the remainder stays.
4. **As proposed.** The open year flag is `DISTRIBUTION_82B_PARTIAL_SALE`, plus a new §58E Part 2 acknowledgement kind with a required note naming the Kanzlei's confirmation. The migration widens the kind CHECK.
5. **As proposed.** The parameter `shareReduction` goes on `DE_82B_DISTRIBUTION@1` in place, and the rule is pinned from that commit.
6. **As proposed; ui-guide go given** for the flag text. It goes into `docs/development/ui-guide.md` with the code PR. The release note is accepted.

**Start go for the code PR** after this spec's merge, as given on 2026-12-28.

#### One year rule for both cases (decided 2026-12-29, question 1)

**As the code stands (main 3183b2a; paths relative to `services/de-backend/src/`):** the full-sale fold sets its year from `validUntil`. In `domains/taxation/tax-year-shares.ts`, `foldPerOwner`, lines 106–114:
- it takes each participant's tenure from `continuousOwners(ownerships, source.date)` (`domains/ownership/tenure.ts` lines 29–50, the last `validUntil` of the continuous run);
- it records `endYears.set(party, Math.max(source.firstYear, yearOf(owner.validUntil)))` when `yearOf(owner.validUntil) < lastYear`, with `yearOf` = the first four characters of the date (`domains/taxation/cash-timing.ts` line 13);
- lines 116–121 then move every part of a later year into that end year.

So a tenure ending on 31.12.2027 (transfer 01.01.2028) folds into **2027** today. `domains/taxation/tax-year-items.ts` lines 104–112 report that year as `owners[].endYear` in `DISTRIBUTION_FOLDED_PER_OWNER`. The bullet "An owner's tenure (for § 82b)" of this section ("It ends on the last `validUntil` of the run") is the documented basis.

**The rule, for both cases:** the year a part folds into is **year(`validUntil` + 1 day)** of the share that ends: of the larger share for a partial sale (E above), of the tenure for a full sale. The rest of the full-sale fold stays as today:
- it applies only when that year is before the last year;
- it never folds before the first year (`Math.max(source.firstYear, …)`);
- the amounts and the participants stay unchanged.

A tenure ending on any day but 31 December gives the same year as today. **The full-sale code changes with the code PR of this item:** `foldPerOwner` takes `yearOf(addDays(validUntil, 1))`, and the bullet "An owner's tenure (for § 82b)" and the field `endYear` are described as the year of the day after the tenure's end.

**Tests (in addition to those above):**
- **partial sale:** share 1/1 → 1/2, `validUntil` 31.12.2027, new Ownership from 01.01.2028 → E = 2028, the fold of the sold fraction in 2028, 2027 unchanged;
- **full sale:** tenure `validUntil` 31.12.2027, transfer 01.01.2028 → the fold in 2028 (`endYear` 2028);
- **counter-check:** `validUntil` 30.06.2027 → 2027 for both, as today;
- **the last year:** a full sale with `validUntil` on 31 December of the second-to-last year folds nothing, because the day after lies in the last year.

**Mutation:** the year taken from `validUntil` instead of the day after; the two 01.01.2028 tests must turn red.

**Effect on stored data (checked against the code, main 3183b2a):**
- **No stored row changes.** The fold is computed in the view on each read: `foldPerOwner` is used only by `tax-year-items.ts` and `tax-year-view.ts`; P7-D8, the view is a derived read. No table stores folded parts or an `endYear`.
- **No acknowledgement is affected.** The acknowledgement kinds of `tax_year_acknowledgement` (migrations 0060 to 0089) include no § 82b kind, so no stored acknowledgement covers a fold year.
- **Flagged: what an owner sees can move for existing data.** For an existing § 82b source with a participant whose tenure ends on a 31 December within the distribution, the folded parts move in the view from that year to the next. That year's owner figures fall and the next year's rise by the same amount; the property's figures stay the same.
  - A year the owner has already declared from DE's earlier view would then show other figures.
  - The code PR names such cases in its description. It has no data of its own to search, so it states the condition.
  - Whether to report such a year to the Kanzlei is the owner's decision.


---

# 58D. Loan Interest in the Tax-Year View (VC-X-29, implemented)

**Status:** implemented (VC-X-29; "As implemented (VC-X-29)" below). **No migration** (below). `PURCHASE_PRICE` sets decided by the owner on 2026-10-31 (third set; open question 1): applied with ADR-038's one key, a multi-entry set flagged open for review. It amends §58C: "What the view reads", "Per owner", "Not attributed", the flag `LOAN_INTEREST_NOT_ATTRIBUTED`, the review table, the cap and the item DTO. Everything else of §58C (placement, signs, § 82b, `ATTRIBUTION_INPUT_CHANGED`, the anschaffungsnahe check, VC-8-05's AfA) is unchanged.

**Why a section of its own, after §58C:** VC-X-29 is a backlog item of its own with its own status, as §58A and §58B are to §58C and §59A to §59. §58C keeps its statements and points here where they change.

Backlog VC-X-29 (found by VC-7-05, invariant-suite §45). A split with a `loanId` carries no PropertyReference (0027, §41.5: `CHECK (loan_id IS NULL OR property_reference_id IS NULL)`), and §58C reads the splits of its PropertyReference only. So interest booked against a Loan reaches no figure of any view. Since the VC-7-05 review (#171), each view of a PropertyReference that the Loan is allocated to carries the open year flag `LOAN_INTEREST_NOT_ATTRIBUTED` with the Loan's whole interest of the year. Its scope is deliberately coarse: any `VALID` set naming the PropertyReference counts, whatever its period or share (§58C "As implemented (VC-7-05 review on #171)"). VC-X-29 attributes that interest to the PropertyReferences through the Loan's `LoanAllocation` (§41.3) and to their owners through the Ownerships (§58C, P7-D7). It keeps the flag, but only for the interest that cannot be attributed. The view still writes nothing and stores nothing (P7-D8, ADR-006).

### Decisions (project owner, 2026-10-31)

Product decisions, written here in their meaning (AGENTS.md §13: the basis for interest is decided, not invented):

1. **Amended by the owner on 2026-11-04** (§58L open question 1; Entscheidung des Projektinhabers, 2026-11-04; reason: Prüfbericht 2026-11-01, Frage 22, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): „The allocation follows the periods of use: each interest split over its interest period by the sets valid on each day (§58L); the payment decides the year (§58A).“ Implemented by VC-X-40 (§58L "As implemented (VC-X-40)"). *The decision of 2026-10-31, as amended:* „**The allocation that counts is the `LoanAllocation` set valid on the booking date** of the interest split. A later change never re-distributes earlier interest retroactively.“
2. **The allocation must reflect the Loan's actual use** (taxation.md §5, checklist A1: Schuldzinsen count "soweit sie wirtschaftlich der Vermietung zuzuordnen sind"). No automatic equal split, and no derivation from purchase prices. **Refined by the owner on 2026-10-31 (third set; open question 1):** a recorded `PURCHASE_PRICE` set is not a derivation by the view but the Loan's recorded key (ADR-038), so it is applied like any complete set. With more than one property it is flagged open for review (`LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`) until its economic use and tax attribution are confirmed. The view itself still derives nothing from purchase prices where no set covers the booking date.
3. **The distribution to owners follows the ownership shares on the booking date**: §58C's existing per-owner logic. **Amended (specified 2026-12-26, decided 2026-12-27, VC-X-139):** the distribution stays; when not every owner is a borrower, the item carries an open point (see „Amendment of 2026-12-26: interest when not every owner is a borrower“ below). **Replaced (decided 2026-12-27, implemented, VC-X-146):** the interest of a Loan goes to its borrowers among the owners, by their shares on the booking date; owners who are not borrowers receive nothing (see „Amendment of 2026-12-27: interest goes to the borrowers among the owners“ below, "As implemented (VC-X-146)").
4. **The tax year follows the existing tax-year logic** (§58A): the booking year, the 10-day rule where it applies (`LOAN_INTEREST` is a regularly recurring category of `DE_CASH_TIMING@1`, its due date taken from the Loan's schedule) and the classification's `taxYear` override.
5. **Without a valid allocation on the booking date, the interest stays visible as not attributed.** The view shows no estimated property amounts and never looks complete. `LOAN_INTEREST_NOT_ATTRIBUTED` stays, narrowed to exactly the unallocated interest, at its open level.
6. **Cents are distributed by the existing method**, largest remainder, as the codebase does. The property shares sum exactly to the original amount, and nothing is counted twice.
7. **The technical distribution alone does not confirm tax deductibility.** The classification and review semantics stay as they are: an attributed interest item has its usual meaning (by default `LOAN_INTEREST` / `DEDUCTIBLE` / `SUGGESTED`, else its classification's), its usual flags and its usual review state. Being attributed makes it neither `USER_CONFIRMED` nor deductible.

**How the code's reality shapes three of them** (each also an open question below; the second decided on 2026-10-31, third set):

- **Decision 1** holds in business dates. **Since VC-X-40 (§58L):** read "each day of the split's interest period" for "the booking date" in this paragraph; the period is pro-rated by calendar days over the sets valid on each day (§58L rules 1–7), the booking date decides only without a schedule (rule 8). *As of VC-X-29:* A set is valid from its `validFrom` to its derived `validUntil` (§41.3). So a set never reaches interest booked before its `validFrom`, and nothing is pro-rated. The view derives on every read (P7-D8) from the sets as recorded **now**. §41.3 lets a set be appended with a `validFrom` in the past (it only has to lie after the last `VALID` set's), and lets the last set be voided, which extends the previous one. Both corrections of the record re-attribute interest already booked in the period they cover. This is the "allocation valid on the booking date" as now recorded. It is not a re-distribution by a later change of use. It moves figures of a year that may have been filed, silently, like the inputs of §58C open question 8 (open question 3).
- **Decision 2** against `basis = PURCHASE_PRICE` (§41.3, ADR-038's default "from the financed purchase amount"). **Decided 2026-10-31 (third set; open question 1, alternative (b)):** the view applies **every complete set valid on the booking date, `PURCHASE_PRICE` included**, with the same distribution key that serves principal, interest and remaining debt (ADR-038 unchanged; no tax-specific key is introduced). A `PURCHASE_PRICE` set with more than one entry puts the open item flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` on each interest item it attributes: the economic use and the tax attribution of the price-based key must be confirmed, and until that confirmation is recorded the flag keeps the year from being final. A one-entry set is `1/1` whatever the price, so it carries no such flag. Rejecting multi-entry `PURCHASE_PRICE` sets, as this section first proposed, would contradict ADR-038's uniform distribution and force needless corrections.
- **Decision 6:** "the existing method" is two existing functions, one per step. The split goes to the PropertyReferences by Financing's `distribute` (§41.6: largest remainder, ties by `propertyReferenceId`). Each property's part goes to its owners by §58C's `shareOut` (ties to the larger share, then `ownerPartyId`, `NOT_OWNED` last). The first step's tie rule is §41.6's, not §58C's, so a property's part of a split equals what Financing's per-property read gives for it (open question 6).

### What the view reads (its input, in §58C's snapshot)

- **The candidate Loans:** every Loan of the Realm with a `VALID` `loan_allocation_set` holding an entry for the PropertyReference. This is today's selection, and it stays a superset: which set applies is decided per split below.
- **Their interest splits of `year`:** the counting splits (`countingSplits`, §55: `CONFIRMED` or `RECONCILED`, not a reversal) of category `LOAN_INTEREST` with a candidate `loanId`, selected by §58A's booking-date windows around `year` or by a current classification with `taxYear = year`, derived by `meaningsOf` (the list's derivation, with the Loan's schedule for the 10-day rule), and kept when the derived `taxYear` is `year`. This too is today's selection. The meaning is the split's own, as `GET /transaction-splits/{splitId}/tax-meaning` gives it (§55, §58A), with its classification if any. The PropertyReference's treatment effects (§58B: § 82b ownership, the anschaffungsnahe check) are not applied: the split is not a source of the check, which reads the PropertyReference's own splits.
- **New: every allocation set of each candidate Loan**, `VALID` and `VOID`, with all their entries (every PropertyReference of the set, not only this one) and `validUntil` derived over the `VALID` ones (`withValidUntil`, §41.3), read in the same snapshot.
- **New, per split:** **since VC-X-40 (§58L)** the sets covering each day of its **interest period** (the classification's recorded `interestPeriod`, else the schedule's period clipped at `debtFrom`; the Loan's `VALID` terms, schedule and `debtFrom` read in the same snapshot and Realm), the booking date only without a schedule (§58L rule 8, `INTEREST_PERIOD_UNKNOWN`). *As of VC-X-29:* the set covering its **booking date** (`setOn`, §41.3: `VALID`, `validFrom ≤ bookingDate ≤ validUntil`). `VOID` sets cover nothing (§41.3: "a `VOID` set counts nowhere"). The booking date decides even when the 10-day rule or a `taxYear` override puts the split into another year (decisions 1 and 4, like §58C's share date).

Each split then falls into exactly one of three cases for the PropertyReference P of the view:

| Case | Condition | In P's view |
|---|---|---|
| **Attributed** | a set covers the booking date, it is usable (below), and it has an entry for P | an **item** on its place (§58C's placement by its meaning), with P's part of the split; under a `PURCHASE_PRICE` set with more than one entry also the open item flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` |
| **Attributed elsewhere** | a usable set covers the booking date and has no entry for P | nothing: the interest belongs to other PropertyReferences, and P's view neither lists nor flags it |
| **Not attributed** | no set covers the booking date (`NO_LOAN_ALLOCATION`), or its shares do not sum to `1/1` (`ALLOCATION_SUM_NOT_ONE`, defensive, below) | listed in `notAttributed` (never summed), and the open year flag `LOAN_INTEREST_NOT_ATTRIBUTED` |

- **Usable set:** a complete set, that is, its shares sum to exactly `1/1`, whatever its `basis` (`MANUAL` or `PURCHASE_PRICE`; decided 2026-10-31, third set). The reason `ALLOCATION_BY_PURCHASE_PRICE` of the first proposal is withdrawn: a multi-entry `PURCHASE_PRICE` set attributes, with the open flag above, and is never a reason for not attributed interest.
- **The sum is always one in practice:** 0026's deferred constraint trigger `loan_allocation_complete` refuses any set whose fractions do not sum to exactly `1/1`, at commit. Rows are never updated or deleted (`loan_allocation_set_frozen`, no update path on `loan_allocation`), and every share is positive, so a committed set cannot take another row. A read in a snapshot sees only committed sets. The view still checks the sum (Financing's `sumsToOne`) and treats a failing set as not usable, so a broken invariant can never produce a figure.
- **Which views list a not attributed split:** the view of every PropertyReference named by any `VALID` set of its Loan, which is the candidate selection above, as today. DE knows no better link: the split carries no PropertyReference, and the set that would decide is missing or not usable. `candidates` names those PropertyReferences.
- **A Loan with no `VALID` set at all** (never allocated, or every set voided) is in no view's candidate selection, so its interest is in no view, as today (open question 2).
- **Cross-Realm is impossible:** the split's `(loan_id, mre_realm_id)`, the set's `(loan_id, mre_realm_id)`, the entry's `(set_id, mre_realm_id)` and `(property_reference_id, mre_realm_id)` are composite foreign keys (0026, 0027). A Loan cannot be allocated to a PropertyReference of another Realm, and every query filters by the caller's Realm as well.

### The arithmetic

All in integer cents and exact fractions, never floating point (§58C).

1. **The split's signed amount** A: as §58C "Signs" on its placement (an `OUTFLOW` on `LOAN_INTEREST` counts positive; an `INFLOW` would be a refund, negative, below).
2. **To the PropertyReferences:** **since VC-X-40 (§58L rules 4–5):** A over the exact weights `w_P = Σ (days_k / D) × share_k(P)` of the period's segments by **one** `distribute`; a period inside one set gives exactly the following. *As of VC-X-29:* A over the set's entries by `distribute` (§41.6): every entry first gets `floor(|A| × share)`, the rest (fewer cents than entries) one cent each to the largest fractional remainders, ties by `propertyReferenceId` ascending; a negative A by its absolute value, the sign restored on each part. **The parts sum exactly to A**, and every view of the set's PropertyReferences computes the same parts, because each view distributes over the whole set, not just its own entry.
3. **The item in P's view:** `amount` is the split's whole amount (the source, as a § 82b item shows the whole source), and `lineAmount` is P's part (step 2) where the place sums (§58C: `null` in `notInView` and `unclassified`). `loanAllocation.propertyPart` (below) shows P's part in every place.
4. **To P's owners:** P's part over the participants on the **booking date** by §58C's `shareOut` (decision 3): the `VALID` Ownerships of P covering that day, and `NOT_OWNED` for what they leave. The owners' parts plus `NOT_OWNED` sum exactly to P's part.
5. **Above the item, summed, never distributed** (§58C, §27.4's F4b): lines, sections, the result and `owners` are sums of the items' parts. So §58C's identity "the owners plus `NOT_OWNED` equal the property" holds unchanged, and so does a new one: **for every attributed split, the parts in the views of all its set's PropertyReferences sum to A.**
6. **Rounding happens per split, once per step.** The year's interest of a Loan is never distributed as a total: largest remainder is not additive, so a total distributed once would differ by cents from the sum of the per-split parts, and the per-split parts are what a split's own figure must show. An owner's part is a part of P's rounded part, within one cent of it × the owner's share. It may differ from the exact A × allocation share × ownership share by up to two cents, which is the cost of each property's figure being its owners' sum.

**Example** (synthetic). PropertyReferences P1 and P2, with `propertyReferenceId` of P1 < P2. P1 is owned by A and B, `"1/2"` each, and P2 by C, `"1/1"`, all from 2026-01-01, with `ownerPartyId` A < B. A Loan L has `debtFrom` 2027-01-01 and a schedule (§41.4) with monthly payments due on the last day of each month. Its allocation sets, all `MANUAL`:

- S1 from 2027-02-01: P1 `"3/5"`, P2 `"2/5"` (60/40);
- S2 from 2027-07-01, recorded on 2027-08-10: P1 `"1/2"`, P2 `"1/2"`;
- S3 from 2028-01-01: P1 `"7/10"`, P2 `"3/10"`.

Confirmed `OUTFLOW` debits with a `LOAN_INTEREST` split carrying L's `loanId` (principal splits left out):

| Booking date | Interest | Tax year (§58A) | Set on the booking date | P1 | P2 | P1's owners | P2's owner |
|---|---|---|---|---|---|---|---|
| 2027-01-29 | 451.20 | 2027 | none (before S1) | not attributed | not attributed | — | — |
| 2027-03-31 | 450.01 | 2027 | S1 | 270.01 | 180.00 | A 135.01, B 135.00 | C 180.00 |
| 2027-07-30 | 449.99 | 2027 | S2 | 225.00 | 224.99 | A 112.50, B 112.50 | C 224.99 |
| 2028-01-03 | 448.00 | **2027** (10-day rule: due 2027-12-31, paid within the window) | **S3** (the booking date decides, not the tax year) | 313.60 | 134.40 | A 156.80, B 156.80 | C 134.40 |

- **The odd cent (2027-03-31):** 45,001 cents × 3/5 = 27,000.6 and × 2/5 = 18,000.4. The floors 27,000 and 18,000 leave one cent, which goes to the larger remainder (0.6, P1): 270.01 and 180.00, summing to 450.01. P1's 27,001 cents over A and B at `"1/2"` each are 13,500.5 each. The one cent left is a tie on the remainder and on the share, so it goes to the lower `ownerPartyId`: A 135.01, B 135.00.
- **A tie between properties (2027-07-30):** 44,999 × 1/2 = 22,499.5 for each property. The one cent goes by `propertyReferenceId` to P1: 225.00 and 224.99. P1's 22,500 split exactly, 112.50 each.
- **The later allocation change:** S2 applies from 2027-07-01, although it was recorded only on 2027-08-10. It covers the debit of 2027-07-30 (decision 1, in business dates). The debit of 2027-03-31 keeps S1's 60/40. S2 never re-distributes it.
- **Under §58L (VC-X-40, rule 10):** the 2028-01-03 debit pays December 2027 (the schedule's period 2027-12-01 – 2027-12-31, wholly S2), so it is distributed by **S2: P1 224.00, P2 224.00** (A 112.00, B 112.00; C 224.00), no longer by S3; 2027 is then P1 **719.01** (A 359.51, B 359.50) and P2 **628.99** (C), together still 1,348.00. The other rows are unchanged (their periods lie in one set; January 2027 lies before S1). VC-X-29's e2e test `tax-year-loan-interest.e2e.test.ts` asserts these figures since VC-X-40. The two bullets below and the 2027 totals describe §58D's booking-date rule as of VC-X-29.
- **The booking date against the tax year (2028-01-03):** the 10-day rule puts the debit into 2027 with `ATTRIBUTED_BY_10_DAY_RULE` (open while its origin is `DEFAULT`, §58C). It is allocated by S3, the set of its booking date: 31,360 and 13,440 cents, exactly. Without S3 it would be S2's 224.00 each. Its owners are those of 2028-01-03 (§58C, decision 3); they are the same here.
- **2027, property level:** P1's `LOAN_INTEREST` line is 270.01 + 225.00 + 313.60 = **808.61** (A 404.31, B 404.30). P2's is 180.00 + 224.99 + 134.40 = **539.39** (C). P1 + P2 = 1,348.00, which is exactly the three attributed debits.
- **2027, not attributed:** the debit of 2027-01-29 has no set on its booking date. It is in **both** views' `notAttributed` with reason `NO_LOAN_ALLOCATION` and `candidates` [P1, P2], in neither total. Both views carry `LOAN_INTEREST_NOT_ATTRIBUTED` with `{ loanIds: [L], interestTotal: 451.20, splitIds: [that split] }` at both levels. The view never estimates a share of it (no 60/40 taken from S1, no 50/50).
- **2028:** the debit of 2028-01-03 is in neither 2028 view: its tax year is 2027. Neither 2028 view is flagged for it.
- **Variant, a `PURCHASE_PRICE` set** (decided 2026-10-31, third set): were S1 a `PURCHASE_PRICE` set with the same fractions, the 2027-03-31 debit would have exactly the same parts (270.01, 180.00) and owners' parts. Its item would carry the open flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` with `details: { loanId: L, allocationSetId: S1 }` in both views, so 2027 would not be final in either until that confirmation is recorded. The figures do not depend on the flag.
- **Cross-check with Financing:** **since VC-X-40 (§58L open question 12):** only for a split whose interest period lies in one set; Financing keeps the set of the booking date (`paymentsInYear`, §41.6 unchanged: a payments and debt read, not a tax figure), so the 2028-01-03 debit is 224.00/224.00 in the view of 2027 and 313.60/134.40 in Financing's payments of 2028. *As of VC-X-29:* each attributed split's parts equal `distribute(A, set.allocations)` of §41.6. `GET /loans/{L}/payments?year=2027&perProperty=true` answers `409 LOAN_NOT_ALLOCATED` (`bookingDate` 2027-01-29) for this Loan: the payments read refuses the year where the view lists the gap and shows the rest.

### Per owner

- **Unchanged rule** (§58C, P7-D7, decision 3): an attributed interest item is an item like any other. Its share date is the split's booking date, its participants are P's `VALID` Ownerships on that day, and `NOT_OWNED` takes the rest.
- **An owner change between booking date and tax year** (the 10-day rule at a year boundary): the booking date's owners, with `SHARE_DATE_OUTSIDE_TAX_YEAR` as §58C has it.
- **P without an Ownership on the booking date** (§26.1 `NONE`): P's whole part goes to `NOT_OWNED`, and the year carries `OWNERSHIP_INCOMPLETE`, as for any item. P's own figure is complete; the owners' are not. The interest is still attributed to P: the Loan's allocation and P's ownership are independent facts.
- **Participation:** an owner whose only part in `year` is a part of an attributed interest item takes part in the year. `NOT_AN_OWNER_IN_YEAR` (§58C, order of checks, step 4) and `owners` count it, as any item.
- **The owner level** (`?ownerPartyId=`): the owner's part of each attributed item, `share` as §58C has it (`{ ownershipId, share, amount }`, the Ownership's share, not the allocation's). Not attributed interest is listed as at the property level with `share: null`, as §58C lists a deposit not attributed. The flag carries the same details at both levels: unallocated interest has no property part and so no owner part.

### Flags and levels

- **`LOAN_INTEREST_NOT_ATTRIBUTED`** (a year flag, **open**, unchanged in level and in the keys of `details`): raised exactly when the view lists at least one not attributed interest split (above). `details: { loanIds, interestTotal, splitIds }` cover **only those splits**: their Loans (sorted), the signed sum of their amounts (an `OUTFLOW` positive, an `INFLOW` subtracted, as the code has it since the review on #171), and the splits (sorted). It is no longer raised for interest that is attributed, here or elsewhere. Each split's reason is on its entry in `notAttributed`.
- **`UNATTRIBUTED_ITEMS`** keeps counting the deposits not attributed only (§58C). Not attributed interest has its own flag, and raising both for one split would count it twice in `review.open`.
- **The items' flags** of an attributed interest item are its meaning's (§55, §58A) plus §58C's (`NEEDS_REVIEW`, `UNCLASSIFIED`, `SHARE_DATE_OUTSIDE_TAX_YEAR`), at §58C's levels. Typical ones:
  - `ATTRIBUTED_BY_10_DAY_RULE`: open while the origin is `DEFAULT`;
  - `CLASSIFICATION_ON_CORRECTED_SPLIT`: open;
  - `RULE_SUPERSEDED`: informative.

  Decision 7: no flag is added or removed because the item came through a Loan, except the two below, which say something about the Loan's allocation itself.
- **New item flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`** (**open**; decided 2026-10-31, third set, open question 1): on an attributed interest item whose covering set has `basis = PURCHASE_PRICE` and more than one entry, at both levels, in whichever place the item sits. `details: { loanId, allocationSetId }`. It says that the price-based key's economic use and tax attribution are not yet confirmed. It is named like the other review flags (`…_TO_VERIFY`, as `DISPOSAL_YEAR_TO_VERIFY`) and it is not raised for a `MANUAL` set or a one-entry `PURCHASE_PRICE` set. **Only a recorded confirmation clears it:** showing the key, applying it, or the item's classification (which confirms the split's tax meaning for all its properties, not the Loan's key) does not count. DE has no mechanism for such a confirmation yet: §58C's only one, a classification in `USER_CONFIRMED` or `ADVISOR_CONFIRMED` that makes a date flag informative, confirms a split, not an allocation set, and the acknowledgements of VC-X-28 are not implemented. So in VC-X-29 the flag simply **stays open**. A traceable confirmation (stored, audited, per Loan and set) is a follow-up, noted with VC-X-28 in the backlog; VC-X-29 does not invent one. **Specified in §58E (VC-X-28, not implemented):** a confirmation of the set as a whole, stored and audited, makes the flag informative on the items that set attributes; display, application and classification still do not count.
- **New item flag `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`** (**open**, decided by the owner on 2026-11-01, open question 4): on an attributed interest item whose treatment is `CAPITALIZED`, for example Bauzeitzinsen classified as Herstellungskosten. §58C places it in `capitalized` with P's part, but §59B's capitalised sources read the splits of the PropertyReference only (`capitalizedSources`: `s.property_reference_id = P`), so no AfA basis would take it. The flag keeps that year from looking complete. `details: { loanId, allocationSetId }`. **Since VC-X-36 (§59E, migration 0055):** `details` gains `reason`, and the flag is no longer raised by the placement alone: it is dropped only when the item provably entered P's building basis exactly once (the component `TRANSACTION_SPLIT:{splitId}` on P's `ACTIVE` building whose basis equals the item's `lineAmount` and whose owners' bases equal the item's parts, in the view's one snapshot), and otherwise kept with `CONSTRUCTION_PERIOD_INTEREST_MISSING`, `RECORD_VOID`, `RECORD_NOT_CONFIRMED`, `RECORD_DEDUCTIBLE`, `RECORD_MISMATCH`, `PROPERTY_NOT_NAMED`, `LAND_SHARE_NOT_SEPARATED`, `NO_COMPONENT` or `BASIS_MISMATCH` (§59E "The flag's lifecycle"). It disappears with the classification when the item is no longer `CAPITALIZED`.
- **The review table of §58C** gains the row `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`, `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` at level open (added there). `LOAN_INTEREST_NOT_ATTRIBUTED` stays in the first row.
- **Counts:** attributed items and not attributed entries are items of the view: they count in `review.reviewStates`, in the item flags' counts, in `ruleVersions` (`DE_CATEGORY_DEFAULTS`, `DE_CASH_TIMING` as their meanings name them) and against the cap of 5,000 (§58C "Limits": the response carries them). Today's `allocatedLoanInterest` counts in none of these.

### The effect on `final`

- **On main, `final` was always false** before VC-8-05, because `DEPRECIATION_NOT_AVAILABLE` was raised in every year (§58C; `buildTaxYearView`). VC-X-29 changes no figure of that. *(VC-8-05 is implemented: `final` follows the rule below.)*
- **The rule stays §58C's** (VC-8-05: "true only when `review.open` is empty"). What VC-X-29 changes is which interest holds a year open:
  - a year whose interest via a Loan is **all attributed** is no longer held by `LOAN_INTEREST_NOT_ATTRIBUTED`. Its interest items hold it only through their own open flags, exactly as interest booked on the PropertyReference does;
  - a year with **any** not attributed interest split stays not final, at both levels, whatever else is clear (decision 5);
  - a year with an interest item attributed by a multi-entry `PURCHASE_PRICE` set stays not final through `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` until its confirmation is recorded (decided 2026-10-31, third set; until the confirmation specified in §58E (VC-X-28) is implemented, it stays not final);
  - a year with an attributed `CAPITALIZED` interest item stays not final through `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` (decided 2026-11-01).
- **An attribution never confirms an item** (decision 7). A default interest item is `SUGGESTED`, which is not open by itself (§58C), the same as interest booked on the PropertyReference. The allocation adds no confirmation and requires none beyond the existing ones.
- VC-8-05's list of what blocks `final` (item 4, Phase 7's year flags) reads `LOAN_INTEREST_NOT_ATTRIBUTED` in this narrowed sense. ACC7's debit with a `loanId` is allocated `MANUAL` `1/1` from 2026-03-15, so it becomes attributed (below). ACC8's step "interest via a Loan keeps the year from being final" needs a debit without a set on its booking date.

### API shape (additive)

No route, parameter, status code or order of checks changes. The response of §58C gains:

- **`Item.loanAllocation`**, on every item: `null`, except on an item from a Loan's interest split:

  ```text
  loanAllocation: {
    loanId,
    allocationSetId,   // the set covering the booking date; null for NO_LOAN_ALLOCATION
    validFrom,         // that set's, else null
    validUntil,        // that set's derived end, else null
    basis,             // MANUAL | PURCHASE_PRICE, else null (a multi-entry PURCHASE_PRICE set also flags the item)
    share,             // P's reduced share "n/d" in that set; null when not attributed
    propertyPart       // P's part of the split, non-negative Money (like `amount`); null when not attributed
  }
  ```

  At the owner level `propertyPart` stays P's part, so the owner's `lineAmount` and `share.amount` can be checked against it.
- **Attributed items** sit in their place like any split item: `sourceType: "TRANSACTION_SPLIT"`, `transactionId`, `date` the booking date, `dateSource: "BOOKING"`, `direction`, `amount` the whole split, `lineAmount` P's (or the owner's) part. They are ordered within their place as §58C orders splits: by date, then Transaction id, then position. A line's `total` and `itemCount` include them.
- **`notAttributed.items`** may now hold split entries besides deposits. Such an entry has `sourceType: "TRANSACTION_SPLIT"`, `lineAmount: null` and `share: null`, its meaning's fields as they are, and the fields that §58C's DTO adds to every entry there:
  - `reason`: `NO_LOAN_ALLOCATION` or `ALLOCATION_SUM_NOT_ONE` (`ALLOCATION_BY_PURCHASE_PRICE` withdrawn, decided 2026-10-31, third set);
  - `candidates`: the PropertyReferences named by any `VALID` set of the Loan, sorted;
  - `href`: `/api/v1/loans/{loanId}/allocations?asOf={bookingDate}`.

  A client that read only deposits there must accept the new `sourceType`.
- **`LOAN_INTEREST_NOT_ATTRIBUTED.details`:** the same keys, narrowed content (above).
- **The new open item flags** `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` (decided) and `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` (decided 2026-11-01).
- **§55's per-year list does not change.** It lists the splits of the PropertyReference (`s.property_reference_id`) and so does not hold Loan interest (open question 5). §58C's "the view is the list, grouped and summed" becomes "the list, plus the deposits not attributed (§58C), plus the attributed and not attributed interest of the candidate Loans (§58D)". Its test compares the view's other items with the list per source, and the Loan items with this section's derivation.

### Concurrency

- **A read, no locks:** the view stays one `REPEATABLE READ READ ONLY` transaction (`taxYearSnapshot`). The sets, their entries, the splits, the classifications, the Loan schedules and the Ownerships come from the same snapshot. A set appended or voided, a classification created or a split corrected while the view runs is either wholly seen (committed before the snapshot) or not at all.
- **No half-written set:** a set and its rows commit together, and 0026's deferred trigger checks the sum at that commit. A snapshot never sees a set without its rows or with a partial sum.
- **The writers are unchanged:** set writes lock the Loan row (§41.3, P3-D8). Split writes lock Transaction, then Loan (§41.5). Classification writes lock Transaction, then classification (§57). The view takes none of these locks and blocks none of them.
- **Two views of one set** (P1's and P2's) are separate reads. Each is consistent in itself. Read at different moments, they may straddle a new set; neither view shows a mixed state.

### Performance

- **Candidate splits:** as today, one query: `transaction_split` by `loan_id IN (sets naming P)` through `loan_allocation_property_reference_idx` (0026) and `transaction_split_loan_idx` (0027), restricted to the windows around `year` or the overridden splits.
- **Sets:** one query for the sets of all candidate Loans by `loan_allocation_set_loan_idx` (0026: `(loan_id, valid_from, created_at)`) and one for their entries by the primary key `(set_id, position)`. This is a batched variant of `setsOf` over several Loans, not one round trip per Loan.
- **Meanings:** one `meaningsOf` batch over the candidate splits (classifications, corrected originals, the Loans' schedules for the 10-day rule), as today.
- **The size:** a private landlord's property has a few Loans with about 12 interest debits a year each, plus the windows. The distribution is O(entries) per split, with at most 50 entries per set (§41.3).
- **No new index.** A repository test reads the plan of the candidate-split query and of the batched set read inside the view's snapshot and finds the indexes above (§58C's plan risk).

### Migration

**None.** VC-X-29 is a read: no table, column, constraint, trigger or index is added or changed. The data it needs exists: `transaction_split.loan_id` (0027), the sets with `basis`, `valid_from` and `status`, and their entries (0026). The next migration number is not taken by this item.

### The code that changes

*(Pointers updated with the implementation to the files on main since the split of #191; see "As implemented (VC-X-29)" below.)*

- **`services/de-backend/src/infrastructure/postgres/tax-year-reads.ts`** (`readTaxYear` and its private `allocatedLoanInterest`; `PostgresTaxClassificationRepository.readTaxYear` in `tax-classification-repository.ts` delegates to it). `allocatedLoanInterest` keeps its candidate query. It returns, per kept split, the list item (`TaxMeaning` as a `TaxListItem` with `yearAmount = amount`) and its `loanId`, and adds the candidate Loans' sets with `validUntil`. `TaxYearRead.allocatedLoanInterest` changes shape (below).
- **`services/de-backend/src/infrastructure/postgres/loan-allocation-repository.ts`:** a batched `setsOfLoans(trx, mreRealmId, loanIds)` beside `setsOf` (same columns, same order), used by the view. `setsOf` stays as it is.
- **`services/de-backend/src/domains/taxation/`** (the tax-year view, split into `tax-year-*.ts`):
  - `tax-year-view.ts`: `TaxYearRead.allocatedLoanInterest` becomes `{ item: TaxListItem; loanId: string }[]`, and `TaxYearRead` gains `loanAllocationSets: ReadonlyMap<string, readonly LoanAllocationSetView[]>`; `buildTaxYearView` merges the attributed items into the placed items in list order, lists the not attributed entries in `notAttributed`, raises the narrowed flag, and counts both kinds against the cap;
  - the new `tax-year-loan-interest.ts`: a pure `loanInterestOf(propertyReferenceId, splits, sets)` returns, per split, `ATTRIBUTED` (the set, P's part from `distribute`, the item's `loanAllocation`), `ELSEWHERE` or `NOT_ATTRIBUTED` (reason `NO_LOAN_ALLOCATION` or `ALLOCATION_SUM_NOT_ONE`, set or `null`, candidates); `deriveLoanItem` adds the two new item flags, `notAttributedLoanItem` builds the entry of `notAttributed`, `notAttributedInterestDetails` the flag's details, `inListOrder` the merge;
  - `tax-year-items.ts`: `deriveItem` takes P's part for an attributed split instead of the split's whole amount, and shares that part out to the owners as today; `itemAt` maps `loanAllocation`;
  - `tax-year-response.ts`: `TaxYearItem` gains `loanAllocation` (`TaxYearLoanAllocation`); `tax-year-review.ts`: `OPEN_ITEM_FLAGS` gains `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` and `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`.
- **`services/de-backend/src/domains/financing/`:** no change. Taxation imports `setOn`, `distribute`, `sumsToOne` and the type `LoanAllocationSetView` through `domains/financing/index.ts`, which is a new edge Taxation → Financing. Financing imports neither Taxation nor Depreciation.
- **`services/de-backend/src/architecture.test.ts`:** `forbiddenEdges` gains Financing → Taxation ("Taxation reads the allocation; Financing never reads tax meanings, §58D"), so the new edge cannot become a cycle.
- **`services/de-backend/src/api/tax-years.ts`:** `taxYearItemDto` maps `loanAllocation`. The `notAttributed` spread (`reason`, `candidates`, `href`) already applies to any entry.
- **No change:** `infrastructure/postgres/tax-property-context.ts` (WEG, Ownerships and the check's Acquisitions; a Loan split takes none of their effects), `application/tax-classifications.ts` (the use case passes the read through), §55's list, the Financing reads of §41.6.
- **Docs, with the implementation:** this section's status and an "As implemented"; §58C's pointers; invariant-suite §44 and §45 (the rows "Interest of an allocated Loan is never silent" and ACC7's Loan debit); roadmap Phase 7's status line and backlog's Phase 7 exit line ("flagged … until VC-X-29").

### Tests the implementation must have

- **Domain (`tax-year-view.test.ts`, pure):**
  - the example above literally: both properties' lines, the owners' parts, the not attributed entry in both views, the flag's details, 2028 without the moved debit, the variant without S3;
  - the three cases: attributed, attributed elsewhere (a set that names only P2 is in P1's view neither as an item nor in the flag), not attributed for each reason (no set, before the first set, and a constructed set whose shares sum to `9/10`);
  - `PURCHASE_PRICE` sets (decided 2026-10-31, third set): a set with two entries attributes with exactly the parts a `MANUAL` set with the same fractions gives, and each of its items carries `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` (open, `details: { loanId, allocationSetId }`, at both levels, in every place including `notInView`), so the year is not final; a one-entry `PURCHASE_PRICE` set and a `MANUAL` set attribute without it; a `USER_CONFIRMED` classification of the split leaves the flag open; no entry of `notAttributed` has the reason `ALLOCATION_BY_PURCHASE_PRICE`;
  - the set by the booking date: a split on a set's `validFrom` (the new set), on the day before (the old one), a 10-day-rule split and a `taxYear` override across a set change (the booking date's set); a `VOID` set covers nothing, and the previous `VALID` set extends over its period;
  - rounding: ties by `propertyReferenceId`; a **property test** over random sets (1–50 entries, denominators up to 10,000 and a `PURCHASE_PRICE`-like large one), random signed amounts and random Ownerships. Per split, the parts over all the set's PropertyReferences sum to A. Each part equals Financing's `distribute`, and has A's sign. Per view, owners plus `NOT_OWNED` equal the property for every item, line, total and the result;
  - a negative A (a synthetic `INFLOW`, which 0027 forbids for a counting split but the domain must still sign): negative parts, `REDUCES_LINE`, and `interestTotal` subtracting it;
  - placement by meaning (decision 7): default `DEDUCTIBLE` on `LOAN_INTEREST`; classified `NOT_RELEVANT` in `notInView` with `loanAllocation.propertyPart` and `lineAmount: null`; `UNCLASSIFIED`; `CAPITALIZED` in `capitalized` with `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`; `NEEDS_REVIEW` and `ATTRIBUTED_BY_10_DAY_RULE` open as for any item;
  - an Ownership `NONE` on the booking date: P's part all `NOT_OWNED`, with `OWNERSHIP_INCOMPLETE`;
  - `NOT_AN_OWNER_IN_YEAR` not raised for an owner whose only part is attributed interest;
  - `review`: the narrowed flag open, `UNATTRIBUTED_ITEMS` not raised by interest alone, `reviewStates` and `ruleVersions` counting the Loan items, and the cap counting them (5,000 with Loan items → view, 5,001 → `TAX_YEAR_TOO_LARGE`).
- **Repository (`tax-year-view-repository.test.ts`, PostgreSQL):**
  - the existing test of #171 rewritten for the three cases: the same not counting splits (unconfirmed, corrected, reversal, principal, another year, overridden away, a Loan allocated elsewhere, a Loan without a set, a Loan whose only set is `VOID`) still reach nothing. The allocated Loan's interest on days with a set is now an item;
  - two PropertyReferences of one set: the sum of the two views' parts of each split equals the split, and the two views' `LOAN_INTEREST` lines sum to the Loan's attributed interest of the year; the same with a `PURCHASE_PRICE` set of two entries (as Financing creates it by default, §41.3), with the flag in both views;
  - the cross-check with Financing: for a year without unallocated splits and without 10-day moves, each property's attributed interest equals the `interest` column of `GET /loans/{id}/payments?year=&perProperty=true` (§41.6);
  - **one snapshot:** a set appended (and, separately, the last set voided) and committed between two statements of the view's transaction is not seen. Counter-check: reading the sets in their own transaction turns the test red;
  - the plans of the candidate-split query and the batched set read;
  - "no cash mutated" unchanged (its table list already holds `loan`, `loan_terms`, `loan_allocation_set`, `loan_allocation`);
  - **Realm isolation:** another Realm's Loan, set or split with a same-named setup reaches no view.
- **API (`api/tax-years.test.ts`):** the DTO of `loanAllocation` (`null` on other items, every field on a Loan item, `propertyPart` at the owner level), a split entry in `notAttributed` with `reason`, `candidates` and `href`, and `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` in the item's `flags` and in `review.open`.
- **End to end (`tax-year-view.e2e.test.ts`):** the example above through the HTTP API: L created, its sets appended through §41.3, the debits split with `loanId` through §41.5 and confirmed, the views of P1 and P2 for 2027 and 2028 at both levels.
- **ACC7 (`phase-7-acceptance.e2e.test.ts`, invariant-suite §45), changed:** the debit of 2027-07-20 is now attributed by its `MANUAL` `1/1` set from 2026-03-15. `LOAN_INTEREST` of 2027 becomes 2,899.48 (2,449.48 + 450.00), split by A `3/5` and B `2/5` (270.00, 180.00), and the flag is gone from 2027. A second debit booked against a Loan before its first set's `validFrom` keeps showing `LOAN_INTEREST_NOT_ATTRIBUTED` with exactly that split.

### Counter-checks and mutations

**Counter-checks** (each asserts that the thing is refused or left out):

- **No estimate:** a not attributed split contributes to no line, no total, no owner, no `NOT_OWNED`, and `lineAmount` and `share` are `null`. Neither the previous set's shares, nor an equal split, nor a price ratio derived by the view produce a figure for it. (A recorded `PURCHASE_PRICE` set covering the booking date is not an estimate: it attributes, flagged.)
- **No silent price key:** an item attributed by a multi-entry `PURCHASE_PRICE` set always carries `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`, open, and its year is not final; neither applying the set, nor showing it, nor confirming the split's classification clears the flag.
- **No double counting:** a split is an item in at most one place of a view. It is never both attributed and in the flag. Over all views of the set's PropertyReferences its parts sum to the split once. A `loanId` split never also appears as a list item (0027's CHECK), and principal with a `loanId` reaches no view.
- **No retroactive re-distribution by a later set:** appending a set from a later `validFrom` leaves every earlier split's parts unchanged (the example's 2027-03-31 debit after S2 and S3).
- **No silent gap:** with any not attributed split in `year`, the year flag is present and open at both levels, and `final` is false.
- **No confirmation by attribution:** an attributed default item stays `SUGGESTED`, `origin: DEFAULT`, and keeps `ATTRIBUTED_BY_10_DAY_RULE` open.
- **Nothing written:** "no cash mutated" holds around every view, with the allocation tables included.

**Mutations** that must turn the tests red (each applied alone, the suite run, the code restored):

- the set chosen by the tax year's 31 December, by today, or as the latest `VALID` set instead of by the booking date;
- a `VOID` set used;
- the year's interest distributed as one total instead of per split;
- ties between properties by the larger share instead of `propertyReferenceId` (the example's 2027-07-30 debit);
- the owners' parts taken from the split × allocation × ownership share in one step instead of from P's part;
- the owners taken on the tax year's first or last day instead of the booking date;
- a missing set replaced by the previous set, by the next set or by an equal split;
- a multi-entry `PURCHASE_PRICE` set left not attributed (the withdrawn `ALLOCATION_BY_PURCHASE_PRICE`), or applied without `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`;
- the flag raised on a `MANUAL` or a one-entry `PURCHASE_PRICE` set, made informative, or cleared by a `USER_CONFIRMED` classification;
- `LOAN_INTEREST_NOT_ATTRIBUTED` raised for attributed interest too (today's coarse scope), or not raised for a not attributed split;
- the flag made informative, or `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` dropped;
- not attributed entries counted in `UNATTRIBUTED_ITEMS`, or Loan items not counted toward the cap;
- the sets read outside the view's transaction;
- the Realm filter dropped from the set read.

### Open questions

1. **`PURCHASE_PRICE` sets against decision 2 and ADR-038.** ADR-038 defaults the allocation from the financed purchase amounts and applies it "uniformly to principal, interest, and remaining debt". Decision 2 excludes a derivation from purchase prices. **Proposal:** the tax view does not apply a `PURCHASE_PRICE` set with more than one entry (reason `ALLOCATION_BY_PURCHASE_PRICE`). The user records the actual use as a `MANUAL` set, possibly with the same fractions; since §41.3 appends only after the last set, that means voiding from the last set back, or a new set from a later date. Alternatives: (a) apply any `VALID` set, so the user's choice of a price-based set counts as the statement of use; (b) apply it, with an open item flag asking for confirmation. The owner should confirm. If (a) or (b) is chosen, the conflict with ADR-038 disappears. The proposal as written does not change ADR-038 (the set still serves Financing), but it reads less than ADR-038's "uniformly". **Decided by the owner on 2026-10-31 (third set): alternative (b).** Rejecting multi-entry `PURCHASE_PRICE` sets across the board contradicts the existing uniform distribution and causes needless correction work, so the proposal is withdrawn. Every complete set valid on the booking date is applied, `PURCHASE_PRICE` included, with the same key for principal, interest and remaining debt. A `PURCHASE_PRICE` set with more than one property raises the open item flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` (economic use and tax attribution to be confirmed), which keeps the year from being final until the confirmation is recorded traceably; showing or applying the key is no confirmation. Missing or invalid allocations stay not attributed, without estimated per-property amounts (`NO_LOAN_ALLOCATION`, `ALLOCATION_SUM_NOT_ONE`; `ALLOCATION_BY_PURCHASE_PRICE` withdrawn). No existing mechanism records such a confirmation, so the flag stays open for now; the confirmation is a follow-up noted with VC-X-28 in the backlog. **ADR-038 stays as it is**: no superseding ADR and no tax-specific distribution key.
2. **Interest of a Loan with no `VALID` set naming any PropertyReference** (never allocated, or all its sets voided) is in no view, as today: the candidate selection needs a set to name the property. **Proposal:** keep it so in VC-X-29. Alternative: list it in every view of the Realm, as §58C does for a deposit with `NO_RECONCILED_RENT`. That never hides it, but a Loan unrelated to letting would then hold every year of every property open, with no way to dismiss it before VC-X-28.
3. **Backdated sets and voids** re-attribute interest already booked (above, "How the code's reality shapes"). **Proposal:** add them to VC-X-28's silent inputs (beside a Loan terms period added or voided, §58C open question 8). Each set's `created_at` and `voided_at` give "recorded after 31 December of the year" without an AuditRecord. Alternatives: forbid a `validFrom` before the set's recording in §41.3 (a Financing change that would also forbid legitimate late first allocations), or flag now. Taken up as §58E open question 4. **Decided otherwise: VC-X-48 (§58E question 4, 2026-11-01); specified in §58G, its open questions decided by the owner on 2026-11-03 (each as proposed), and implemented (§58G "As implemented (VC-X-48)", migration 0063).**
4. **Capitalised interest via a Loan** (Bauzeitzinsen as Herstellungskosten, `CAPITALIZED`): §58C places it in `capitalized` with P's part, but §59B does not read it. **Proposal:** the open item flag `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` now, and a follow-up row (§59B's `capitalizedSources` reads attributed Loan interest with P's part). Alternative: no flag, accepting that the AfA basis misses it silently, which decision 5 argues against. **Decided by the owner on 2026-11-01 (fourth set): the flag stays**, at level **open**, so a year with such an item is never `final`. User text (for the UI's translation of the code): „Aktivierte Darlehenszinsen sind noch nicht in der AfA-Bemessungsgrundlage berücksichtigt.“ It is dropped only when these interest amounts provably enter the AfA basis correctly and exactly once (the follow-up, backlog **VC-X-36**), or when their classification is corrected so they are no longer `CAPITALIZED`. Removing the flag alone would hide an existing gap in the calculation. **Implemented by VC-X-36 (§59E, migration 0055):** the flag stays open and the year never final until the component on P's building with P's part exists (the check of `withLoanInterestFlags`, `domains/taxation/tax-year-interest.ts`), or the classification is corrected; confirming the classification, confirming the Loan's set, displaying the item or a record alone never drop it.
5. **§55's per-year list** keeps listing only the PropertyReference's own splits. Should it show the attributed Loan interest too, with P's part? **Proposal:** no in VC-X-29. The list is the classification worklist of the PropertyReference's cash, and a Loan's split is classified once for all its properties, through `GET /transaction-splits/{id}/tax-meaning` and §56.
6. **The tie rule between properties:** §41.6's `propertyReferenceId` (proposal: the view's parts equal Financing's per-split parts) or §58C's larger share first. Within one set the two differ only on exact ties of the remainder.
7. **An interest refund from the lender** (`INFLOW`) cannot carry a `loanId` (0027: only a reversal may, and it never counts). It is booked on a PropertyReference without a `loanId` and so is already in §58C's view as a refund (§58A). Allowing an `INFLOW` `LOAN_INTEREST` with a `loanId` would change §41.5 and 0027. Not in VC-X-29; the domain signs it correctly should it ever count.
8. **VERIFY (checklist A1):** the spec takes the user's `MANUAL` set as the statement of the Loan's actual use (decision 2), and a multi-entry `PURCHASE_PRICE` set as such a statement only once confirmed (open question 1, decided). Whether a share of a Loan financing several properties is deductible in that ratio is a question for the tax advisor, not a rule of DE. The view shows the set and its share on every item for that review.

### As implemented (VC-X-29)

- **Code:** the pure attribution in `domains/taxation/tax-year-loan-interest.ts` (`loanInterestOf`, `deriveLoanItem`, `notAttributedLoanItem`, `notAttributedInterestDetails`, `inListOrder`), wired into `buildTaxYearView` (`tax-year-view.ts`); `deriveItem` (`tax-year-items.ts`) takes the property's part in place of the split's amount; `TaxYearItem.loanAllocation` (`tax-year-response.ts`); the two open item flags in `OPEN_ITEM_FLAGS` (`tax-year-review.ts`); the read in `infrastructure/postgres/tax-year-reads.ts` (`allocatedLoanInterest`, now with the sets from the new batched `setsOfLoans` of `loan-allocation-repository.ts`, `withValidUntil` per Loan, in the view's snapshot); the DTO in `api/tax-years.ts`; the forbidden edge Financing → Taxation in `architecture.test.ts`. Taxation imports Financing only through `domains/financing/index.ts` (`setOn`, `distribute`, `sumsToOne`, `LoanAllocationSetView`, `AllocationBasis`). **No migration** (confirmed: no table, column, constraint, trigger or index changed).
- **Tests:** `domains/taxation/tax-year-loan-interest.test.ts` (the example literally with its `PURCHASE_PRICE` variant and without S3; the three cases with both reasons; the set by the booking date, `VOID`, the 10-day rule and an override across a set change; `PURCHASE_PRICE` sets; placement by meaning; a negative amount; owners on the booking date, `NONE`, participation; the cap; the merge order; the property test over 60 seeded random sets of 1–50 entries, denominators up to 10,000 and price-like ones, both directions and random Ownerships); `infrastructure/postgres/tax-year-loan-interest-repository.test.ts` (#171's selection rewritten for the three cases; two PropertyReferences of one `MANUAL` and one `PURCHASE_PRICE` set against Financing's `paymentsInYear`; one snapshot for an appended and a voided set; the plans; no cash mutated; Realm isolation); `api/tax-years.test.ts` (the DTO); `tax-year-loan-interest.e2e.test.ts` (the example through the HTTP API, with a Loan schedule for the 10-day rule and the `409 LOAN_NOT_ALLOCATED` of `GET /loans/{id}/payments`); ACC7 changed (below). The two tests of #171 in `tax-year-view.test.ts` and the one in `tax-year-view-repository.test.ts` moved to the new files in their new meaning.
- **Decisions 1–7** are applied as written above; open question 1 as decided (third set); open question 4's proposal (`LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`, open, `details: { loanId, allocationSetId }`; decided by the owner on 2026-11-01, follow-up VC-X-36) and open question 6's (`distribute`'s ties by `propertyReferenceId`) as specified. Open questions 2 (a Loan without a `VALID` set stays in no view), 3 (backdated sets and voids, VC-X-28), 5 (§55's list unchanged) and 7 (no `INFLOW` with a `loanId`) need no code and stay proposals for the owner.
- **Decisions where §58D leaves room, and deviations:**
  - **The sets read** are those of the Loans with a kept split, not of every candidate Loan: a candidate without a split of `year` decides nothing. `setsOfLoans` filters by the Realm too, although the composite keys of 0026 already keep another Realm's set from naming the Loan.
  - **Order of `notAttributed`:** the deposits first (as before), then the interest splits in the list's order (by booking date, Transaction, position).
  - **A not attributed entry** is an item of the view with its meaning as it is (`rule`, `treatmentRule`, `attribution`, `refund`), `lineAmount` and `share` `null` at both levels, the flags `NEEDS_REVIEW` and `UNCLASSIFIED` where they apply (as a deposit not attributed), no `SHARE_DATE_OUTSIDE_TAX_YEAR` (it has no owners), and `loanAllocation` with the covering set's `allocationSetId`, `validFrom`, `validUntil` and `basis` for `ALLOCATION_SUM_NOT_ONE`, all `null` for `NO_LOAN_ALLOCATION`.
  - **`loanAllocation.share`** is the stored reduced fraction (`n/d`, a `PURCHASE_PRICE` denominator may exceed 10,000); `propertyPart` is non-negative, the line's sign is the item's (`signedCents` of the part).
  - **A § 82b distribution on an attributed split**, should a Loan split ever carry one (§56's fit allows `DISTRIBUTED_82B` only on `MAINTENANCE`/`WEG_SPENDING`), would be folded over the property's part, and `DISTRIBUTED_FOLDED_PER_OWNER` would show that it differs from §58B's `yearAmount` of the whole split. §58D does not specify this case; it is not tested.
  - **The plans:** the candidate-split query uses `transaction_split_loan_idx` with real statistics (16,000 splits without a Loan). The allocation tables of a test are tiny, so the planner scans them; with `enable_seqscan` off, the batched set read uses `loan_allocation_set_loan_idx`, and the candidates' entries are read by `loan_allocation_property_reference_idx` or, from the set side, by the unique `(set_id, property_reference_id)` of 0026, whichever the planner prices lower; the test accepts either.
- **ACC7 (`phase-7-acceptance.e2e.test.ts`):** its debit of 2027-07-20 is attributed by its `MANUAL` `1/1` set from 2026-03-15: `LOAN_INTEREST` of 2027 is 2,449.48 + 450.00 = **2,899.48**, Werbungskosten 19,835.48 + 450.00 = **20,285.48**, the result −6,551.47 − 450.00 = **−7,001.47**. The 450.00 splits 3/5 and 2/5: 27,000 and 18,000 cents exactly, so A **270.00** and B **180.00**: A's `LOAN_INTEREST` 1,469.68 + 270.00 = 1,739.68, Werbungskosten 12,171.28, result −4,200.87; B's 979.80 + 180.00 = 1,159.80, 8,114.20, −2,800.60 (A + B = 7,001.47). A second Loan (first set `MANUAL` `1/1` from 2027-10-01) with a debit of 120.00 on 2027-09-20 keeps `LOAN_INTEREST_NOT_ATTRIBUTED` with exactly that split (`interestTotal` 120.00) at both levels, and is the one entry of `notAttributed`; its figures are unchanged by it. The comparison with §55's list leaves out the two Loan splits. The response types and figure helpers moved to `phase-7-acceptance.test-support.ts` (the file-size limit).
- **Mutations run** (each applied alone, the §58D tests, `tax-year-view.test.ts` and ACC7 run, the code restored), all red: the set chosen by the tax year's 31 December, by today, or as the latest `VALID` set; a `VOID` set used; the interest distributed as one total per set (red in the domain test's "rounding" and the repository test's two properties of one set); ties between properties by the larger share (the domain test's "rounding" and the example); the owners' parts from split × allocation × ownership in one step; the owners taken on the tax year's first or last day; a missing set replaced by the next set, the previous set or an equal split; a multi-entry `PURCHASE_PRICE` set left not attributed, or applied without its flag; the flag raised on a `MANUAL` or a one-entry set, made informative, or made confirmable by a `USER_CONFIRMED` classification; `LOAN_INTEREST_NOT_ATTRIBUTED` raised for all the Loans' interest (#171's scope), not raised, or made informative; `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` dropped; not attributed interest counted in `UNATTRIBUTED_ITEMS`; Loan items not counted toward the cap; the sets read in their own transaction (the repository test's "one snapshot"). **The Realm filter dropped from the set read** turns only the repository test's "the plans" red, which asserts the filter on the statement: 0026's composite keys keep another Realm's set from naming the Loan, so no data can tell the difference (an equivalent mutant by behaviour).

---

### Amendment of 2026-12-26: interest when not every owner is a borrower (VC-X-139, #620, decided: no migration)

**Status:** decided (Entscheidung des Projektinhabers, 2026-12-27, below): questions 1–4 as proposed. The flag ends only when every owner is a borrower; a confirmation by a person comes only after the tax advisor's answer (Katalog G1, `beratungsfragen.md` §15), with its own spec. **Its code PR lapses** (Entscheidung des Projektinhabers, 2026-12-27, Abend, Punkt 6: „Der B5-Code-PR entfällt. Der G1-Code-PR entfernt die it.fails und den Hinweis aus der Spec, wie #648 Regel 12 es sagt.“): the flag is never built; the Amendment of 2026-12-27 below replaces this one.

**What it amends:** §58D "Flags and levels" and "The effect on `final`": a new open item flag. **Decision 3 stays**: the distribution to the owners by their ownership shares on the booking date, also to co-owners without a Loan, is unchanged, and so is §58V's rule 10 for the days from the end of letting.

**Unchanged guarantees:**
- No figure moves. The property part, the owners' parts, the cents (largest remainder) and every total are as today.
- Neither a Loan nor an Ownership nor a classification is changed.
- Interest not attributed, interest attributed elsewhere, and the other flags of an interest item (§58D, §58L, §58V, §59E) are unchanged.
- Realm isolation: the borrowers are read from the same snapshot and Realm as the Loan's sets (`loanBorrowers`, §58V).

#### The decided basis (verbatim)

Anweisung des Projektinhabers, 2026-12-26, B5:

> B5. #620 Zinsen bei Miteigentum. §58D Entscheidung 3 bleibt vorerst. Vorgabe: offener Punkt auf Eigentümerebene „Zurechnung der Zinsen zu prüfen“, wenn nicht alle Eigentümer des Objekts Darlehensnehmer sind; das Jahr wird damit nicht final. Keine Änderung der Verteilung ohne Antwort der Kanzlei. Frage an den Steuerberater in beratungsfragen.md mit BFH IX R 2/24.

#### As the code stands (main 8d930aa; paths relative to `services/de-backend/src/`)

- `domains/taxation/tax-year-view.ts`: the read carries `loanBorrowers` (the borrowers of each Loan of `loanAllocationSets`, §58V). Only the end of letting (`tax-year-letting-end.ts`) reads it; the attributed interest items do not.
- An attributed interest item goes to P's `VALID` Ownerships on its booking date by `shareOut` (§58D "Per owner"), whoever the borrowers are.
- **Reproduced on main** (`domains/taxation/tax-year-loan-interest-borrowers.test.ts`, invented figures): P1 owned by A and B at 1/2 each; Loan L with borrower A only; a `MANUAL` set 1/1 on P1; 6,000.00 interest in June 2027. Today: A 3,000.00, B 3,000.00. The view's open points are the same as with A and B both borrowers, so nothing names the attribution. The expected outcome is in two `it.fails` until the code PR. **At the owner level** (decided by B5), in the views of A and of B, there is a new open point only when B is not a borrower, and each keeps 3,000.00. **At the property level**, the same point appears only if open question 1 is decided as proposed; otherwise that case is dropped. Result: 1 passed, 2 expected fail.

#### The legal basis (research, not confirmed by a professional)

- BFH 03.12.2024, IX R 2/24: interest on a Loan taken up by one co-owner is that co-owner's Werbungskosten; the court did not allow it as far as it falls on a co-ownership share given away. The judgment decides the case of a gift, not every case of a single borrower.
- Whether interest of a Loan taken up by one co-owner for the own share is that co-owner's alone, and what holds for spouses and for a jointly used Loan, is the question for the advisor (`beratungsfragen.md` §15). „Bestätigt durch“: Recherche.

#### The rule (proposal)

1. **When.** An attributed interest item of Loan L in P's view (§58D, the case „Attributed“) whose participants (P's `VALID` Ownerships on its share date, the date §58D and §58L use) include an owner who is **not** among L's `borrowerPartyIds`.
2. **The flag.** Not built: B5's code PR lapsed (Entscheidung des Projektinhabers, 2026-12-27, Abend, Punkt 6), and the VC-X-146 code PR removed the flag from this specification as rule 12 of the Amendment of 2026-12-27 says; that amendment's open item flag `LOAN_BORROWER_NOT_OWNER` takes the case of a borrower who is no owner. (The text decided here named a flag for owners who are not borrowers, its details and a cockpit text; none of it was built.)
3. **Levels.** At the owner level (`?ownerPartyId=`), the item carries it in **every** owner's view, the borrowers' and the others'. Both figures depend on the same open attribution. At the property level, it carries it too (open question 1).
4. **Not final.** As an open item flag, it enters `review.open` and keeps the year from being final at the levels where it stands (VC-8-05: `final` only when `review.open` is empty).
5. **No change of the distribution** and no confirmation in this step. The flag disappears only when its condition is gone: every owner is a borrower, by an amend of the Loan or of the Ownerships (open question 3).
6. **Without `loanBorrowers`** (a read that does not carry them): no flag, as §58V's end of letting. The view's read carries them since VC-X-115, so in practice always.

#### Edge cases (proposal)

1. **The issue's example:** A 3,000.00 and B 3,000.00 as today, each with the flag; the year not final at both levels.
2. **All owners are borrowers**, plus a borrower who is no owner (a spouse, for example): no flag (rule 1 asks only whether every owner is a borrower).
3. **One owner, and the Loan's borrower is someone else** (for example the spouse): the flag, `ownersNotBorrowers` = the owner.
4. **An owner change in the year:** each item is judged by its own participants (its share date), so a split before the change can carry the flag and one after it not.
5. **`NOT_OWNED`** (no Ownership on the share date) is no owner: it never puts the flag on its own. With `OWNERSHIP_INCOMPLETE` already open, both stand.
6. **The days from the end of letting** (§58V rule 10): the receivers on `E − 1` are judged the same way, by the participants of that part.
7. **Interest not attributed, or attributed elsewhere:** no flag. The first already holds the year open; the second is not in P's view.
8. **A `CAPITALIZED` interest item** (Bauzeitzinsen): the flag stands beside `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`.
9. **An acknowledgement of the year (§58E)** does not clear the flag. An open flag stays open, as for every other open flag.

#### Effect on existing clients and tests

- A new code in item flags, in `review.open` and in the review table of §58C (level open). Additive.
- Years with a Loan whose borrowers are not all owners become not final. Existing tests whose fixtures have such a Loan are reviewed in the code PR and their expectations changed explicitly. ACC7's and ACC8's Loans are checked there; the code PR states whether a figure or a `final` moves.

#### Tests the implementation needs

- The reproduction turns from `it.fails` into `it`; the edge cases 1–9 each as a test of `buildTaxYearView`, at both levels.
- The flag's `details` and its count in `review.open`; its row in the review table.
- The distribution unchanged to the cent in every case (the same figures with and without the flag).
- A read without `loanBorrowers`: no flag.

#### Mutations (each alone must turn a test red)

1. The flag raised when every owner is a borrower.
2. The flag only on the non-borrower's view (rule 3).
3. The flag informative instead of open (the year final).
4. The distribution changed to the borrowers only.
5. `NOT_OWNED` counted as an owner who is not a borrower.

#### Migration

None.

#### Release note

„Zinsen eines Darlehens, das nicht alle Eigentümer aufgenommen haben, tragen den offenen Punkt „Zurechnung der Zinsen zu prüfen“. Die Verteilung nach Eigentumsanteilen bleibt, bis die Kanzlei geantwortet hat; das Jahr ist bis dahin nicht abgeschlossen.“

#### Open questions (for the owner)

1. **Also at the property level?** **Proposal:** yes (rule 3). The property's figure itself is right, but its owners' lines rest on the same open attribution, and the property view shows them. **Alternative:** only at the owner level, as the instruction's words „auf Eigentümerebene“ can also be read; the property year could then be final while its owners' years are not.
2. **All owners' views or only the non-borrowers'?** **Proposal:** all (rule 3), since the borrower's figure is too low by the same amount if the attribution changes. **Alternative:** only the views of `ownersNotBorrowers`.
3. **How the flag ends.** **Proposal:** only when the condition is gone (rule 5), until the firm has answered; then a spec of its own (for example a recorded confirmation per Loan, as §58E). **Alternatives:** (a) a confirmation per Loan and year now (with a migration); (b) the year acknowledgement of §58E clears it.
4. **Spouses.** **Proposal:** no special case before the advisor's answer; spouses are owners and borrowers like anyone else. **Alternative:** none proposed, because DE does not record marriage.

#### Decided (Entscheidung des Projektinhabers, 2026-12-27)

„== #639 (B5, Zinsen bei Miteigentum, VC-X-139): alle vier wie vorgeschlagen ==
1. Hinweis auch auf Objektebene.
2. Bei allen Eigentümern.
3. Endet nur, wenn jeder Eigentümer Darlehensnehmer ist; eine Bestätigung erst nach Antwort der Kanzlei (Katalog G1) mit eigener Spec.
4. Keine Sonderregel für Ehegatten.“

Questions 1–4 as proposed. Question 1 makes the property-level `it.fails` of `tax-year-loan-interest-borrowers.test.ts` part of the code PR. (Lapsed: the VC-X-146 code PR removed both `it.fails` and rewrote the file to the Amendment of 2026-12-27.) Nothing here is confirmed by a professional: the distribution stays as it is and the flag keeps the year open.

### Amendment of 2026-12-27: interest goes to the borrowers among the owners (VC-X-146, G1, implemented: no migration)

**Status:** decided (Entscheidung des Projektinhabers, 2026-12-27, Abend; "Decided" at the end of this section): read by the project owner before the merge, as he asked; questions 1–6 as proposed, with the ui-guide go for the text of `LOAN_BORROWER_NOT_OWNER` (question 4). The B5 code PR (VC-X-139) lapses (point 6 of the decision). The start go for the code PR took effect with the merge of this spec (#648; order: G1, then G7, then G4). **Implemented** ("As implemented (VC-X-146)" at the end of this section).

**What it amends:**
- §58D decision 3 (the distribution to the owners by their shares on the booking date, also to co-owners without a Loan) is **replaced** for every interest item of a Loan.
- §58V rule 10 (`financing.md`, decided question 6 of 2026-12-22: the days from the end of letting go to all owners of P on `E − 1`) is **replaced** by the same attribution.
- The B5 amendment above (VC-X-139, the open flag `LOAN_INTEREST_ATTRIBUTION_TO_VERIFY`): its flag **lapses**. The B5 code PR lapses (Entscheidung des Projektinhabers, 2026-12-27, Abend, Punkt 6).

**Unchanged guarantees:**
- **Property level:** the property's part of a split is unchanged, to the cent. It comes from §58L's day accrual over the sets, §41.6's `distribute`, `NOT_ATTRIBUTED` and the flags of the Loan's sets. Every property figure and total stays as today.
- **Inputs:** no Loan, Ownership, allocation set, classification or acknowledgement is changed or written. The view still stores nothing.
- **All owners are borrowers:** then nothing changes at either level, to the cent.
- **Realm isolation:** the borrowers come from the same snapshot and Realm as the Loan's sets (`loanBorrowers`, §58V).
- **Other items:** they keep §58C's distribution. That covers rent, costs, WEG items, deposits, § 82b folds and interest of a split without a Loan.

#### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-27 (Ergänzung): Fachbestätigung zur Steuerrecherche vom 27.12.2026:

> 5. G1, Spec §58D (neu, ersetzt Entscheidung 3 vom 01.11.2026): Zinsen eines Darlehens gehen an seine Darlehensnehmer, soweit sie Eigentümer des Objekts sind, untereinander nach ihren Eigentumsanteilen am Buchungstag; Eigentümer ohne Darlehensnehmerstellung erhalten nichts; ein Darlehensnehmer ohne Eigentum ergibt einen offenen Punkt am Objekt. Sind alle Eigentümer Darlehensnehmer, ändert sich nichts. §58V Frage 6 (Empfänger nach Vermietungsende) folgt derselben Zurechnung, Entscheidung vom 22.12.2026 aufgehoben. Der Hinweis aus B5 (VC-X-139) entfällt mit dieser Umsetzung; der B5-Code-PR entfällt, wenn die neue Spec vorher fertig ist, sonst wird er klein gehalten. Offene Fragen in der Spec: in place oder neue Version mit Stichtag; wie betroffene frühere Jahre je Person ausgewiesen werden (Kenntnisnahme-Fingerprint ändert sich); Verhalten bei ACKNOWLEDGED Jahren.

The owner, in the same chat: „Die Specs zu G1 und G7 lese ich vor dem Merge selbst, weil beide Entscheidungen von mir aufheben.“

#### The legal basis (confirmed)

Tax research of 2026-12-27, S-G1 (`docs/germany/steuerrecherche-2026-12-27.md`). The tax advisor confirmed it orally to the document with checksum `e2fa3171…a32e95`, according to the project owner on 2026-12-27, without deviation (`steuerrecherche-2026-12-27-abgleich.md`; `beratungsfragen.md` §15).
- **G1a, trifft zu:** a co-owner who alone takes up a Loan for the own share and bears its interest deducts it alone.
- **G1b, trifft nicht zu:** the ownership quota alone does not settle it. Decisive are the financed acquisition, who owes the debt and who actually bears it.
- **G1c, Einzelfall:** spouses with a joint account.
- **G1d:** BFH 03.12.2024, IX R 2/24 states the general principle of personal attribution.

The research names cases the rule below does not decide:
- A finances B's share as well (G1b, third case).
- A spouse is jointly liable (G1c).

DE does not record these facts. They stay with the firm; see edge cases 6 and 7.

#### As the code stands (main 1d600ba; paths relative to `services/de-backend/src/`)

- **Booking-date owners:** `domains/taxation/tax-year-items.ts` (`deriveItem`). An attributed interest item's line cents go to P's `VALID` Ownerships on its share date: `participantsOn` and `shareOut` from `tax-year-shares.ts`, largest remainder, a tie to the larger share and then `ownerPartyId`. The Loan's borrowers are not read here.
- **End of letting:** `domains/taxation/loan-letting-end.ts` (`receiversOf`, §58V rule 10). The days from `E` go to all owners on `E − 1`; the days before `E` go to the owners on the booking date.
- **Fingerprints:** `domains/taxation/attribution-part-rule.ts` (`ownerCentsOf`, `receiversOfSides`). A §58G or §58P part item carries `receivers: { before, after }` only where rule 10 applies on a side, and they are hashed into the change fingerprint.
- **`loanBorrowers`:** `domains/taxation/tax-year-view.ts`. The read carries the borrowers of every Loan of `loanAllocationSets` (since VC-X-115).
- **B5 test:** `domains/taxation/tax-year-loan-interest-borrowers.test.ts` (B5, invented figures). P1 is owned by A and B at 1/2 each, Loan L has borrower A only, and 6,000.00 interest is booked in June 2027. Today A gets 3,000.00 and B 3,000.00. Two `it.fails` hold B5's flag, which lapses with this amendment.
- **No rule version:** no `RuleVersion` governs the owner distribution of interest. It is code (§58C, P7-D7). The tax rules of `domains/taxation/rules/` do not name it.

#### The rule (proposal)

1. **Who receives.** For an attributed interest item of Loan L in P's view, the receivers are the owners of P who are among L's `borrowerPartyIds` on its share date. The share date is the date §58D and §58L use: the booking date, or `E − 1` for the days from the end of letting (rule 5). Each receiver's weight is its Ownership share divided by the sum of the receivers' shares. Example: borrowers A at 1/4 and B at 1/4 among owners A, B and C at 1/4, 1/4 and 1/2 receive 1/2 each.
2. **Owners who are not borrowers** receive nothing of that item: no part, not even 0.00. They are not participants of it.
3. **Cents.** `shareOut` over the receivers with their renormalised weights: largest remainder, a tie to the larger share and then `ownerPartyId` (P7-D7's order). The receivers' parts sum exactly to P's part.
4. **All owners are borrowers:** the receivers are all participants, the weights are their shares (the sum is 1), and nothing changes.
5. **The days from the end of letting** (§58V rule 10, replaced). P's part of the days from `E` goes to the borrowers among P's owners on `E − 1`, by rule 1. P's part of the days before `E` goes to the borrowers among the owners on the booking date. `E` itself is unchanged: the first day no borrower holds P. So on `E − 1` at least one borrower is an owner, and the days from `E` always have a receiver. This is §58V question 6 as first proposed on 2026-12-22.
6. **A borrower who is no owner of P** on the share date, for example a spouse borrower, receives nothing in P's view. **Decided on the code PR (below):** the item carries the new **open** item flag `LOAN_BORROWER_NOT_OWNER` with `details: { loanId, borrowersNotOwners }` (Party ids, sorted) only for a borrower who on the share date owns **none** of the PropertyReferences the Loan's set of that day names; a borrower who owns another of them receives nothing in P's view and raises no flag there.
   - The flag stands at the property level and in the views of P's owners.
   - It keeps the year from being final at every level where it stands (VC-8-05: `final` only when `review.open` is empty).
   - The proposed cockpit text is „Darlehensnehmer ohne Eigentum am Objekt“. The code PR adds it with the owner's go on `ui-guide.md`.
   - The flag ends only when its condition is gone, by an amend of the Loan's borrowers or of the Ownerships.
7. **No borrower among the owners** on the share date. This happens, for example, when the Loan's only borrower is the owner's spouse; rule 5's days from `E` never fall here. Then there is no receiver, and open question 4 decides.
8. **The owner level** (`?ownerPartyId=`):
   - The item appears in a receiver's view with its part, `share` as today (the Ownership's share, `{ ownershipId, share, amount }`). The part is no longer `share × P's part` when not every owner is a borrower; this is stated in the release note and the DTO's description.
   - In a non-receiver's view the item is not listed. It still counts in P's property figure.
   - An owner whose only part in `year` was an interest item no longer takes part in the year by it (`NOT_AN_OWNER_IN_YEAR`, `owners`, §58C step 4).
9. **`CAPITALIZED` interest** (Bauzeitzinsen, §59E): open question 5.
10. **Without `loanBorrowers`** in a read (not the view's, which always carries them): today's distribution. The view and the part change (§58G, §58P) read them, so view and fingerprints agree.
11. **The fingerprints** (§58G, §58P). A part item carries `receivers` wherever this rule makes them differ from §58C's booking-date distribution, not only where rule 10 applies. The receivers are hashed, so a shift between owners alone shows a later change as moved (`partMoved`), as rule 10 does today. Open questions 2 and 3 decide what this does to the years acknowledged before.
12. **B5's flag** `LOAN_INTEREST_ATTRIBUTION_TO_VERIFY` is not built. If the B5 code PR was merged before, this code PR removes it: the flag, its review-table row, its tests and its ui-guide line.

#### Edge cases (proposal)

1. **G1's example** (invented): P1 is owned by A and B at 1/2 each, Loan L has borrower A only, and 6,000.00 interest falls in 2027. A gets 6,000.00 and B nothing. P1's figure is 6,000.00 as today. No flag. The year is final where nothing else is open.
2. **Both are borrowers:** 3,000.00 each, as today.
3. **Three owners** A 1/4, B 1/4 and C 1/2, borrowers A and B, 1,000.01 interest: A 500.01 and B 500.00. C receives nothing. The tie goes to the larger share, then by `ownerPartyId`, so A first.
4. **Two Loans on P:** A's own Loan goes to A, B's own Loan to B, and a joint Loan by A's and B's shares. Each Loan is judged alone (G1b, second case).
5. **An owner change in the year:** each item is judged on its own share date. A buyer C who becomes a borrower by an amend of L receives from the booking dates on which C is an owner. The Loan's borrowers are its current ones for every date (open question 6).
6. **A finances B's share as well** (G1b, third case): DE cannot see it. A's Loan goes wholly to A, by the recorded borrowers. The firm decides. The release note says that a Loan for another owner's share has to be recorded with its actual debtors.
7. **A spouse who is co-borrower but no owner:** rule 6, the open flag. The owner-spouse receives the whole item.
8. **The end of letting** (§58V rule 10's co-owner example, invented): P is owned by A 1/2 (borrower of L) and B 1/2 (no Loan). A sells to C, transfer 2028-04-01, so `E` = 2028-04-01. The days before `E` go to A only, and the days from `E` also to A only (the borrower among the owners on 2028-03-31). Today B receives half of both.
9. **Interest not attributed, or attributed elsewhere:** unchanged. They are not in P's owners' parts.
10. **`NOT_OWNED`** is never a receiver: a borrower without an Ownership is rule 6. A day without any Ownership of P keeps `OWNERSHIP_INCOMPLETE`, and its part goes to `NOT_OWNED` as today.

#### Effect on existing clients and tests

- **Figures that move:** owner-level figures where a Loan's borrowers are not all owners. Property-level figures never move.
- **New code:** `LOAN_BORROWER_NOT_OWNER` in item flags, `review.open` and §58C's review table (level open). Additive.
- **Tests:** existing tests with such Loans change their owner expectations explicitly in the code PR.
  - Fixtures named so far: `tax-year-loan-interest-borrowers.test.ts`, `tax-year-loan-letting-end.test.ts`, `letting-end.test.ts` and the e2e `loan-letting-end.e2e.test.ts`.
  - ACC7 and ACC8 are checked there, and the PR states whether a figure or a `final` moves.
- **Fingerprints:** where the receivers enter a part fingerprint (rule 11), changes acknowledged before can stop matching (open questions 2 and 3).

#### Tests the implementation needs

- **Edge cases:** 1–10, each as a test of `buildTaxYearView` at the property and owner levels. The property figure is the same to the cent with and without the rule.
- **Renormalised weights:** the three-owner case (edge case 3), with the cent and the tie.
- **End of letting:** rule 5 in `loan-letting-end.ts` and `tax-year-loan-letting-end.test.ts`, edge case 8 to the cent.
- **Rule 6's flag:** its `details`, its level and its count in `review.open`.
- **Rule 11:**
  - a part item with receivers when only the borrowers receive;
  - a shift of the borrowers alone counts as moved;
  - an acknowledgement as open question 3 decides.
- **e2e:** over HTTP, a Loan with one borrower of two owners. Both owners' views show the figures, and an amend of the Loan's borrowers to both moves them back.
- **B5's `it.fails`:** removed or rewritten to this rule. B5's flag is never raised (if B5 was merged: removed).

#### Mutations (each alone must turn a test red)

1. A non-borrower owner receives a part (today's distribution).
2. The weights not renormalised (the receivers sum to less than P's part).
3. Rule 5's days from `E` to all owners on `E − 1` (the decision of 2026-12-22).
4. A borrower without ownership raises no flag.
5. Rule 6's flag informative (the year final).
6. The property part changed by the rule.
7. The receivers left out of the part fingerprint (rule 11).

#### Migration

None proposed. The rule reads `loanBorrowers`, which the view and the part change already read. Open questions 2 and 3 would need one under some alternatives: a new acknowledgement kind widens 0071's CHECK.

#### Release note

„Zinsen eines Darlehens gehen jetzt an die Darlehensnehmer, soweit sie Eigentümer des Objekts sind, untereinander nach ihren Eigentumsanteilen. Miteigentümer ohne das Darlehen erhalten davon nichts. Ein Darlehen für den Anteil eines anderen Eigentümers ist mit seinen tatsächlichen Darlehensnehmern zu erfassen. Die Objektzahlen ändern sich nicht; die Zahlen je Eigentümer ändern sich für alle Jahre mit solchen Darlehen.“

#### Open questions (for the owner)

1. **In place or a new version with a cut-off date.**
   - **Proposal:** in place, for every year, as one rule of the view with no `RuleVersion` (none governs the distribution today). This is a correction of DE's reading, confirmed by the advisor for the law as it stands; it is not a change of the law. No year has been filed from DE before the go-live, which is the Phase-7 freeze point.
   - **Alternative:** a new rule `DE_LOAN_INTEREST_ATTRIBUTION`, with `@1` (all owners by their shares, `effectiveTo` the day before a cut-off date) and `@2` (the borrowers). Years before the cut-off keep today's figures. This only makes sense for years already filed with today's figures, and it keeps a reading the advisor called wrong (G1a) for those years.
2. **How earlier years show the change per person.**
   - **Proposal:** nothing beyond the new figures and the release note. The view derives on every read; before the go-live no year was filed from DE; after the go-live the rule no longer changes.
   - **Alternative (a):** an informative item flag `LOAN_INTEREST_RECEIVERS_CHANGED` on each interest item whose receivers differ from §58C's distribution, with `details: { loanId, before: [{ ownerPartyId, amount }], after: [...] }`, at both levels. The view would compute both distributions.
   - **Alternative (b):** the same flag at the open level, to be acknowledged per year with a new §58E kind (a migration widening 0071's CHECK).
3. **Years with acknowledged changes** (`ACTIVE` §58E/§58G acknowledgements). The fingerprint of a part acknowledged before can change, because rule 11 hashes receivers in more cases.
   - **Proposal:** accept it. Such a change shows as unacknowledged again and is acknowledged anew with the new receivers. This is the visibility the owner names („Kenntnisnahme-Fingerprint ändert sich“); a person sees the new distribution before the year is final again. Acknowledgements of the year-moving kinds (§58E Part 1) hash ids and years, not amounts, so they stay matched.
   - **Alternative:** hash the receivers only where rule 10 applies, as today. Acknowledged changes then stay matched although their owners' figures moved, and nothing names it unless alternative 2(a) or (b) is chosen.
4. **No borrower among the owners on the share date** (rule 7; for example the Loan's only borrower is the owner's spouse).
   - **Proposal:** P's part goes to `NOT_OWNED` and the item carries rule 6's flag. P's figure is complete, the owners' figures are not, and the year is not final.
   - **Alternative:** today's distribution to all owners on the share date, with the flag. Figures stay, but by the reading the advisor rejected.
5. **`CAPITALIZED` interest** (Bauzeitzinsen, §59E).
   - **Proposal:** the same receivers in the tax-year view's `capitalized` item. The AfA component's owner parts (§59E, depreciation) stay as today in this step: the §59B boundary stays (owner, 2026-12-27, point 4), and the AfA stages stay locked. A backlog row is added for the AfA side, and the code PR names it under „Not in this PR“.
   - **Alternative:** a `CAPITALIZED` item keeps the booking-date owners until the AfA side follows, as §58V rule 10 decided for it. View and AfA then agree, but by the reading the advisor rejected.
6. **A change of the borrowers over time** (G1, „Schuldnerwechsel“). §41.1's `borrowerPartyIds` has no validity period, and an amend applies to every date.
   - **Proposal:** so in this step. An amend of the borrowers moves the owners' figures of every year, like a correction of the record, and the release note says so. A dated borrower history is a backlog row of its own, after the go-live.
   - **Alternative:** a Loan's amend of `borrowerPartyIds` counts as an attribution input change (a new §58E kind, recorded after 31 December of the year), so a filed year shows it. This needs a migration widening 0071's CHECK.

#### Decided (Entscheidung des Projektinhabers, 2026-12-27, Abend)

The owner read this section himself before the merge. His words (verbatim):

„== 1. #648, G1-Spec (VC-X-146): gelesen, Merge frei ==
1. In place, ohne RuleVersion, wie vorgeschlagen.
2. Frühere Jahre: wie vorgeschlagen (neue Zahlen plus Release-Note). Kein eigener Hinweis.
3. Kenntnisnahmen: wie vorgeschlagen, die Änderung öffnet die Kenntnisnahme wieder.
4. Kein Eigentümer ist Darlehensnehmer: wie vorgeschlagen (Anteil nach NOT_OWNED, Hinweis, Jahr nicht final). ui-guide-Go für den Hinweis LOAN_BORROWER_NOT_OWNER mit Bezeichnung „Darlehensnehmer ohne Eigentum am Objekt“ und dem Text nach dem Muster von §6.11: „Ein Darlehensnehmer dieses Darlehens ist am maßgeblichen Tag nicht Eigentümer des Objekts; DE rechnet ihm keine Zinsen zu. Prüfen Sie die Darlehensnehmer des Darlehens und die Eigentumsanteile; wer die Zinsen tatsächlich trägt, klären Sie mit Ihrer Kanzlei.“
5. Aktivierte Zinsen: wie vorgeschlagen (Steuersicht folgt, AfA-Anteile bleiben, Backlog-Zeile).
6. Darlehensnehmer: die heutigen für alle Daten, wie vorgeschlagen; Verlauf mit Datum ins Backlog.“

„== 6. B5 (VC-X-139) ==
Der B5-Code-PR entfällt. Der G1-Code-PR entfernt die it.fails und den Hinweis aus der Spec, wie #648 Regel 12 es sagt.“

„== Start-Gos für die Code-PRs, je nach Merge der Spec ==
G1 (VC-X-146), dann G7 (VC-X-24 Teil 2), dann G4 (VC-X-147). G1 und G7 vor dem Go-live. Der erste PR zu B7 hat sein Go und läuft dazwischen, wie es passt.“

Per question:
1. **As proposed:** in place, for every year, no `RuleVersion`.
2. **As proposed:** the new figures and the release note; no flag of its own.
3. **As proposed:** a changed fingerprint shows the change as unacknowledged again.
4. **As proposed:** P's part goes to `NOT_OWNED`, the item carries `LOAN_BORROWER_NOT_OWNER`, the year is not final. The code PR adds the ui-guide line with the label „Darlehensnehmer ohne Eigentum am Objekt“ and the text above, word for word (the owner's go).
5. **As proposed:** the tax-year view's `capitalized` item follows; the AfA owner parts stay; the AfA side is backlog row VC-X-148.
6. **As proposed:** today's borrowers for every date; a dated borrower history is backlog row VC-X-149, after the go-live.

B5: its code PR lapses. Rule 12 applies: the code PR of this section does not build `LOAN_INTEREST_ATTRIBUTION_TO_VERIFY`, and it removes the `it.fails` and the flag's mention from the spec of the B5 amendment above.

#### Decided on the code PR (Entscheidung des Projektinhabers, 2026-12-27)

Asked on the code PR: rule 6 as first written flagged every Loan over several PropertyReferences whose borrowers own different ones (borrowers A, B and C; P1 owned by A and B, P2 by C: P1 flagged C, P2 flagged A and B, both years never final). The owner's decision, verbatim:

> LOAN_BORROWER_NOT_OWNER erscheint nur, wenn der Darlehensnehmer am maßgeblichen Tag keines der Objekte besitzt, auf die das Darlehen aufgeteilt ist (Variante 1). Ein Darlehensnehmer, der eines der anderen Objekte des Darlehens besitzt, löst in der Sicht dieses Objekts keinen Hinweis aus; er erhält dort nichts, wie Regel 6 es sagt. Der Ehegatte ohne Eigentum löst den Hinweis weiter aus. Der Hinweis bleibt offen (hält das Jahr), Variante 3 nicht.

Rule 6 above is adjusted to it; the receivers are unchanged.

#### As implemented (VC-X-146)

Paths relative to `services/de-backend/src/`. No migration, no route, no rule version, no pinned hash moved (question 1).

1. **The receivers** (`domains/taxation/loan-letting-end.ts`, `borrowerReceivers`): among the participants of a share date, the owners who are among the Loan's `borrowerPartyIds` share the owners' part by their Ownership shares divided by the sum of theirs (rule 1); owners who are not borrowers receive nothing (rule 2); the cents by §58C's `shareOut` in the participants' order (rule 3). Every owner a borrower: the participants unchanged (rule 4). No borrower among the owners: the owners' part to `NOT_OWNED` (rule 7, question 4).
2. **Reading of rule 1 with `NOT_OWNED`:** where the day's Ownerships cover less than the whole of P, `NOT_OWNED` keeps its own part and only the owners' part is renormalised over the borrowers among them (edge case 10: „its part goes to `NOT_OWNED` as today“; rule 4: nothing changes when every owner is a borrower). With complete Ownerships this is rule 1 word for word.
3. **The view** (`domains/taxation/tax-year-letting-end.ts`, `withReceivers`): every attributed Loan item on a line or in `capitalized` (question 5) takes the receivers; on a line with an end of letting rule 5's two sides (`receiversOf`, the days before `E` on the booking date, the days from `E` on `E − 1`), each to the borrowers among that day's owners. `participants` stay the owners with their Ownership shares, so an owner's item keeps `share` as today (rule 8); a non-receiver's view does not list the item, and `NOT_AN_OWNER_IN_YEAR` still asks for an Ownership in the year first. A read without `loanBorrowers` keeps §58C's distribution (rule 10).
4. **The flag** `LOAN_BORROWER_NOT_OWNER` (rule 6 as decided on the code PR): an open item flag `{ loanId, borrowersNotOwners }` (sorted) on the item when a borrower is no owner of P on a share date of the item **and** owns none of the other PropertyReferences that the Loan's set of that day names (`setOn`). The view's read carries for it `loanBorrowerHoldings`: the `VALID` Ownerships of each Loan's borrowers on the other PropertyReferences its sets name (`infrastructure/postgres/loan-review-reads.ts`, `loanBorrowerHoldingsOf`, in the view's snapshot); a read without them applies the rule as first written. In `OPEN_ITEM_FLAGS` (`tax-year-review.ts`) and the review table of §58C. It stands wherever the item is listed (the property level and the receivers' views); a non-receiver's view does not list the item. In rule 7's case `NOT_OWNED` receives, so the year flag `OWNERSHIP_INCOMPLETE` stands at every level as well. An item whose part for P is 0.00 has no receiver and so no flag.
5. **The fingerprints** (rule 11, question 3; `ownerCentsOf`): a part item carries `receivers` with rule 10's end of letting as before, and also wherever the borrowers make them differ from §58C's booking-date distribution. A Loan whose owners are all borrowers keeps its fingerprints; others change, and a matching acknowledgement made before shows as unacknowledged again (question 3 as decided). §58I's corrections (`attribution-corrections.ts`) read no borrowers and stay as they were.
6. **`CAPITALIZED`** (question 5): the view's item follows the borrowers; the AfA component's owner parts stay (§59B boundary: Depreciation imports nothing of Taxation). Where they differ, §59E's check of the basis (`tax-year-interest.ts`, `inBuildingBasis`, which now also reads a receiver that is no participant) finds `BASIS_MISMATCH` and the open `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` stands, until VC-X-148 (implemented since: `api/depreciation.md` §59E, "As implemented (VC-X-148)"). A new capitalisation of interest is refused for this portfolio (§59E), so no figure of the portfolio is concerned.
7. **B5** (rule 12): `LOAN_INTEREST_ATTRIBUTION_TO_VERIFY` was never built; the two `it.fails` of `domains/taxation/tax-year-loan-interest-borrowers.test.ts` are removed and the file tests this amendment; rule 2 of the B5 amendment above says the flag is not built.
8. **The cockpit:** `webapps/cockpit/src/ui/taxes/tax-labels.ts` gives the flag its label „Darlehensnehmer ohne Eigentum am Objekt“ and its sentence, shown under the label (`TaxItems.tsx`), word for word as `ui-guide.md` §6.13 has them (the owner's go, question 4).
9. **Readings and deviations** (reported on the code PR):
   - **`NOT_OWNED` keeps its share** (item 2): where the Ownerships cover less than the whole of P, only the owners' part is divided among the borrowers (rules 4 and 10).
   - **Days before `E` booked after a sale:** the owners on the booking date hold no borrower, so the part goes to `NOT_OWNED` with the open flag (rules 5 and 7 as written; the §58P case and the late March split of `tax-year-loan-letting-end.test.ts`).
   - **`CAPITALIZED`:** the AfA owner parts do not follow the borrowers (item 6); where they differ, `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` stays open until VC-X-148. **Since VC-X-148** they follow them too (`api/depreciation.md` §59E, "As implemented (VC-X-148)"), so view and component agree.
   - **Rule 10's end of letting stays on a line;** a capitalised item takes the borrowers on its booking date.
   - **Corrections (§58I)** read no borrowers and keep today's distribution (rule 10).
   - **The acknowledged part change** of 2025 in `tax-year-loan-letting-end.e2e.test.ts` still matches after the sale: its receivers were A alone before and after.
10. **Figures changed explicitly in existing tests** (owner level only; P's figures and every total unchanged): `domains/taxation/tax-year-loan-letting-end.test.ts` (the receivers of rule 10's examples: A alone, B nothing, edge case 8; a split of days before `E` booked after `E` goes to `NOT_OWNED` with the flag; the §58P case's receivers; the fingerprint without an end of letting now reopens unless every owner is a borrower) and `tax-year-loan-letting-end.e2e.test.ts` (A 375.00 alone; the acknowledged part change of 2025 now still matches after the sale, since its receivers were A alone before and after). Also, after the full DB run, each with a comment line: `tax-year-loan-outside-letting.e2e.test.ts` (OA, L's only borrower, receives P1's whole part: 562.51, before 281.26 and 281.25 for OA and OB; P2's owner OC is no borrower, so P2's part goes to `NOT_OWNED`), `loan-outside-letting-unchanged.e2e.test.ts` (its record before 0077 patched in exactly the moved values: O1 receives P1's whole part, O2 nothing, P3's L1 item carries the flag for O1), `infrastructure/postgres/tax-year-loan-interest-repository.test.ts` and `infrastructure/postgres/tax-year-loan-periods-repository.test.ts` (their Loans' borrower owns nothing: the owners' views list no item, and the flag); `loan-interest-capitalized.e2e.test.ts` makes P2's owner a borrower too, so its §59E figures stay as they were. ACC7 and ACC8 have no Loan with a non-borrower owner: no figure and no `final` of them moved.
11. **Tests:** `domains/taxation/tax-year-loan-interest-borrowers.test.ts` (edge cases 1–5, 7, 9 and 10, rules 4, 6, 7, 8 and 12, a refund, question 5; rule 6 as decided: a Loan over P1 and P2 whose borrowers each own one of them raises no flag on either, an Ownership of the other PropertyReference counts only on its days and while the set names it, and the spouse without any Ownership still raises the open flag; the property level the same to the cent with and without the borrowers), `domains/taxation/tax-year-loan-letting-end.test.ts` (rule 5, edge case 8, rule 11 with question 3), `tax-year-loan-interest-borrowers.e2e.test.ts` (over HTTP: A alone, an amend of the borrowers to A and B moves the figures back to half each, a non-owner borrower raises the open flag at the property level and in A's view, Realm B 404), `webapps/cockpit/src/ui/taxes/loan-borrower-flag.test.tsx` (the label, the code, „(offen)“ and the sentence).
12. **Mutations,** each applied alone from a backup copy, each turned a test red: (1) a non-borrower owner receives a part (`borrowerReceivers` returns the participants); (2) the weights not renormalised; (3) rule 5's days from `E` to all owners on `E − 1`; (4) no flag for a borrower without ownership; (5) the flag informative (removed from `OPEN_ITEM_FLAGS`); (6) the property part changed by the rule; (7) the receivers left out of the part fingerprint; (8) rule 6 back to its first wording (an Ownership of another PropertyReference of the Loan ignored).
13. **Not in this PR:** the AfA side of capitalised interest (VC-X-148); a dated borrower history (VC-X-149, after the go-live).

# 58E. Acknowledgements in the Tax-Year View (VC-X-28, implemented: migration 0060)

**Status:** implemented (VC-X-28; "As implemented (VC-X-28)" below; migration 0060). **Open questions 1–8 decided by the owner on 2026-11-01** (chat; "Decided by the owner on 2026-11-01 (chat)" under "Open questions for review" below): each as proposed, except 4 (backdated allocation sets and voids: a backlog row of their own, VC-X-48, the alternative); 8 adds a backlog row (VC-X-49). Two points are **decided by the owner on 2026-11-02** (open questions 9 and 10): a RentalContractReference's `CREATED` record counts as a possible later change (Part 1), and an acknowledgement or a confirmation of this section replaces neither missing evidence nor a correct computation ("The effect on `final`, ACC7 and ACC8"). **Migration: the next free number at implementation** (0053–0055 are taken by §59C, §59D and §59E; 0056 if VC-X-41 Part 1 is merged first, 0057 if VC-X-39 is; VC-X-28 takes the number free at its merge, after VC-X-41 Part 1, VC-X-39 and VC-X-38 if they are merged first). Kysely's Migrator refuses a migration whose name sorts before one already applied, so the number is fixed only by the merge order. It amends §58C (`ATTRIBUTION_INPUT_CHANGED`, `ATTRIBUTION_HISTORY_INCONSISTENT`, the review table, the snapshot, "no cash mutated") and §58D (`LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`, `Item.loanAllocation`). Placement, signs, the per-owner arithmetic, § 82b, the attribution of Loan interest, VC-8-05's AfA and the rule for `final` are unchanged.

**Why a section of its own, after §58D:** VC-X-28 is a backlog item of its own, as VC-X-29 is (§58D). §58C and §58D keep their statements and point here where they change.

Backlog VC-X-28: §58C decisions 7 and 8 (review on #168) and §58D open question 1 (decided 2026-10-31, third set). Three things, all about a person's statement that DE stores and audits and the view then reads:

1. **Acknowledging an attribution change:** `ATTRIBUTION_INPUT_CHANGED` is derived from the history and stays open for as long as the history exists (§58C "It stays"), so a corrected year can never be final. A person acknowledges each change per PropertyReference and year; the acknowledgement covers exactly what the person saw (a fingerprint), so anything the change moves later re-opens the flag.
2. **Widening the flag** to the other inputs that move an item's tax year silently: a reconciliation confirmed or released, a Loan terms period added or voided (§58C decision 8), read from their AuditRecords as the `rentDueDays` amendments are.
3. **Confirming a multi-entry `PURCHASE_PRICE` set** for the tax view (§58D decision 2 as refined, open question 1): a stored, audited confirmation that clears `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` for the interest that set attributes. Displaying or applying the key is no confirmation (owner's decision); missing or invalid allocations stay not attributed.

DE still writes no cash, no split, no classification and no allocation (ADR-006, P7-D8). The view stays a read that stores nothing; it reads the statements stored here in its snapshot. The commands write only their migration's tables and AuditRecords.

### As the code stands (main, before VC-X-28)

- **`ATTRIBUTION_INPUT_CHANGED`:** `attributionInputOf` (`infrastructure/postgres/tax-year-reads.ts`) reads, in the view's snapshot, the counting `RENT_BASE` and `RENT_OPERATING_COST_ADVANCE` splits of the PropertyReference booked in either window at an edge of `year` (`widestWindowDays` of the registry) with exactly one `CONFIRMED` reconciliation term, their classifications' `taxYear`, the Realm's RentalContractReferences of those Tenants, and those references' `CREATED` and `AMENDED` AuditRecords (`audit_record` has no Realm column: the references are selected in the Realm first, then their records by `audit_record_entity_idx`). The pure `attributionChanges` (`domains/taxation/attribution-changes.ts`) rebuilds the lists before and after each amendment, computes each candidate's year under both with `DE_CASH_TIMING`, and keeps an amendment when the years differ, one of them is `year` and its `occurred_at` (Europe/Berlin) lies after 31 December of `year`. `buildTaxYearView` raises one year flag with the array of `{ rentalContractReferenceId, auditRecordId, amendedAt, changedEntries, items }`; `deriveItem` (`tax-year-items.ts`) puts a flag of the same code on an item now in `year`. Both are open by their code alone (`OPEN_YEAR_FLAGS`, `OPEN_ITEM_FLAGS` in `tax-year-review.ts`). Nothing can clear them.
- **`LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`:** `deriveLoanItem` (`tax-year-loan-interest.ts`) adds it to an attributed interest item when the covering set has `basis = PURCHASE_PRICE` and more than one entry, with `details: { loanId, allocationSetId }`; open by its code (`OPEN_ITEM_FLAGS`). No table records a confirmation, and no classification clears it (§58D, tested).

### Routes

```text
POST /api/v1/property-references/{id}/tax-years/{year}/acknowledgements                                (VC-X-28, §58E)
GET  /api/v1/property-references/{id}/tax-years/{year}/acknowledgements[?status=]                      (VC-X-28, §58E)
POST /api/v1/property-references/{id}/tax-years/{year}/acknowledgements/{acknowledgementId}/withdraw   (VC-X-28, §58E; open question 2)
POST /api/v1/loans/{loanId}/allocations/{allocationSetId}/tax-confirmations                            (VC-X-28, §58E)
GET  /api/v1/loans/{loanId}/allocations/{allocationSetId}/tax-confirmations                            (VC-X-28, §58E)
POST /api/v1/loans/{loanId}/allocations/{allocationSetId}/tax-confirmations/{confirmationId}/withdraw  (VC-X-28, §58E; open question 2)
```

- **Domain owner:** Taxation, for all six. A confirmation is a tax statement about a Financing record: it lives in Taxation's table and references the set, and Financing never reads it (the forbidden edge Financing → Taxation of §58D stays). **Authorization:** the caller's Realm, as every DE route; any user of the Realm may acknowledge and confirm (as §57: there is no advisor role in the MVP, the actor is recorded). Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`).
- **`year`** as §58C (`400 INVALID_FORMAT`, `OUT_OF_RANGE`). No `ownerPartyId`: an acknowledgement is per PropertyReference and covers both levels, since the year flag is shown unfiltered at the owner level (§58C "As implemented"; open question 3).

### Part 1: the changes, widened (§58C decision 8)

**One rule for every kind.** A *change* is one AuditRecord of an input of the attribution. For each candidate item, the item's tax year is computed twice, with the input as it stood just **before** and just **after** that record, everything else as read now (§58C). The year `year` is flagged when the two years differ, one of them is `year`, and the record's `occurred_at` lies after 31 December of `year` (Europe/Berlin; review on #168). The state before and after is rebuilt from the entity's AuditRecords in `(occurred_at, id)` order, as the `rentDueDays` lists are; a history that does not end in the current rows makes that entity `ATTRIBUTION_HISTORY_INCONSISTENT` and its history unused (open, as today).

| `kind` | AuditRecords read | Candidate items (all counting, booked in either window of `year`'s edges, §58A) | The input before / after |
|---|---|---|---|
| `RENT_DUE_DAYS_AMENDED` (today's) | `RentalContractReference` `AMENDED` with `changedEntries` (`CREATED` is the base of the history) | rent splits with exactly one `CONFIRMED` term now (as today) | the reference's `rentDueDays` |
| `RENT_DUE_DAYS_CREATED` (decided by the owner on 2026-11-02) | `RentalContractReference` `CREATED` | as `RENT_DUE_DAYS_AMENDED` | before: no reference, so no due day for any term (`PERIOD_START`; under §58F the booking year, with `PROPOSED_BY_10_DAY_RULE`); after: the `rentDueDays` the reference was created with |
| `RECONCILIATION_CONFIRMED`, `RECONCILIATION_RELEASED` | `RentPaymentReconciliation` `CONFIRMED`, `RELEASED` of every reconciliation of the candidates' Transactions | `RENT_BASE`, `RENT_OPERATING_COST_ADVANCE` splits of the PropertyReference whose Transaction has at least one reconciliation that is or was `CONFIRMED` | the Transaction's set of `CONFIRMED` Tenant and term pairs (one pair: the term's month and the reference's current due day; none or several: the booking year, `NO_ECONOMIC_PERIOD`, §58A) |
| `LOAN_TERMS_ADDED`, `LOAN_TERMS_VOIDED` | `LoanTerms` `CREATED`, `VOIDED` of every Loan with a candidate split | `LOAN_INTEREST` splits with a `loanId` of §58D's candidate Loans that concern this PropertyReference: the set covering the booking date names it, or the split is not attributed and the PropertyReference is among `candidates` | the Loan's `VALID` periods, hence its schedule (§41.4) and the nearest entry's due date (§58A; no period: the booking year, `NO_SCHEDULE`) |

- **A classification's `taxYear` override** wins under both states, so it moves nothing and raises nothing (as today).
- **A reference's `CREATED` record is a change** (decided by the owner on 2026-11-02: „Auch `CREATED` eines Mietbezugs als mögliche nachträgliche Änderung in §58E berücksichtigen.“; §58F open question 7). The reference's history still starts with it, and it is judged like every other change, against the state without the reference. A reference created after a year's end with a due day 1–10 moves a January rent paid in December out of the closed year (§58F), so that year is flagged; a reference created with `[]`, or with a day that moves nothing, raises nothing. The kind's name is this spec's.
- **An amend that changes only an entry's evidence** (§58F's `evidenceReference`; its AuditRecord carries `changedEvidence` and no `changedEntries`) **is not a change of this table** (decided by the owner on 2026-11-02, second round, 237-4: „nein. Sie verschiebt kein Jahr; sie bleibt im AuditRecord der RentalContractReference sichtbar, nicht in der Attributionshistorie.“). It moves no year, so it never raises `ATTRIBUTION_INPUT_CHANGED`; it stays visible in the RentalContractReference's own AuditRecord only, and the attribution history passes over it (the days before and after are equal, and it never makes the reference `ATTRIBUTION_HISTORY_INCONSISTENT`).
- **Each change is judged alone** against everything else as it is now. Two changes that cancel out (a reconciliation released and the same term matched again) are each flagged when each moved the year. Over-flagging only keeps a year open until acknowledged; it never hides a move.
- **A reconciliation confirmed late in the normal course** (a rent paid on 29 December, matched on 5 January) is a change too: it moves the rent from the booking year (`NO_ECONOMIC_PERIOD`) to the year after. **Proposal:** flag it (open question 5).
- **A terms period** changes the due dates of every later entry; a split whose nearest entry keeps its due date is not moved.
- **What stays as it is:** the windows, the 31-December rule, `ATTRIBUTION_HISTORY_INCONSISTENT` (its `details` gain `{ entityType, entityId }`; for a reference `rentalContractReferenceId` stays). A superseded classification is not a silent mover: its history is readable (§55, §58C open question 8).
- **Backdated allocation sets and voids** (§58D open question 3) move a Loan split's **property part**, not its year. **Not in this table;** whether VC-X-28 takes them is open question 4.

**The flag, additively.** `ATTRIBUTION_INPUT_CHANGED.details` stays an array with one entry per change. Every entry keeps `auditRecordId`, `amendedAt` (the record's `occurred_at`, for every kind, so the key does not change) and `items: [{ sourceId, yearBefore, yearAfter }]`, and gains:

- `kind` (the table above), `entityType`, `entityId`;
- the kind's own keys: `rentalContractReferenceId`, `changedEntries` (rent, as today); `reconciliationId`, `transactionId`, `mreTenantId`, `mreRentTerm` (reconciliation); `loanId`, `termsId`, `validFrom` (terms);
- `changeFingerprint` (below), and `acknowledgement`: `{ acknowledgementId, acknowledgedAt, acknowledgedBy }` of the `ACTIVE` acknowledgement that matches it, or `null`.

The item flag of the same code (on an item now in `year`) carries the same keys per change that moved it. Entries are ordered by `amendedAt`, then `auditRecordId`.

### Part 2: acknowledging a change (§58C decision 7)

**The kinds acknowledged (as of migration 0071):** Part 1's `RENT_DUE_DAYS_AMENDED`, `RENT_DUE_DAYS_CREATED`, `RECONCILIATION_CONFIRMED`, `RECONCILIATION_RELEASED`, `LOAN_TERMS_ADDED`, `LOAN_TERMS_VOIDED`; §58G's `LOAN_ALLOCATION_SET_ADDED`, `LOAN_ALLOCATION_SET_VOIDED`; §58H's `LOAN_CLOSED`, `DEPOSIT_RECONCILIATION_CONFIRMED`, `DEPOSIT_RECONCILIATION_RELEASED`; §58I's `DEPOSIT_REOPENED`, `DEPOSIT_CLOSED`, `TRANSACTION_CORRECTED`, `TRANSACTION_REVERSED`; **§58P's `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED`** (on `LoanTerms`) and **`LOAN_CLOSED_PART`** (on `Loan`; VC-X-54, migration 0071, part shape; Entscheidung des Projektinhabers, 2026-11-05, §58P Fragen 1–11); and **§58N's `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER`** (VC-X-52, migration 0067; Entscheidung des Projektinhabers, 2026-11-04, §58N Frage 5) on the entity `Acquisition`: its change is the Acquisition's `ECONOMIC_TRANSFER_DATE_RECORDED` AuditRecord in every year the gap between `ownershipStart` and the recorded transfer touches; it moves no item (`items: []`, the fingerprint over the empty list; 0067's shape guard refuses an item of either shape), and it is `OPEN` only when a seller of the Acquisition holds an AfA component in the Realm (§58N).

**What is acknowledged:** one change, for one PropertyReference and one year, **as the person saw it**: the **change fingerprint** is the SHA-256 (hex) of the canonical JSON (§60's `canonicalJson`: keys sorted, ids lower-case) of `{ propertyReferenceId, year, auditRecordId, kind, items }`, with `items` sorted by `sourceId`. It is in the flag's entry, so the client takes it from the view it showed.

- **A change matches an acknowledgement** when an `ACTIVE` acknowledgement of the same PropertyReference, year and `auditRecordId` has the same fingerprint. So:
  - a **new** change (a further amendment, another reconciliation released, another terms period) has another `auditRecordId` and is not acknowledged;
  - an acknowledged change that now **moves something else** (a split corrected into a new one, a further rent split matched to the term, a classification's `taxYear` override removed) has another fingerprint and is open again;
  - the acknowledgement stays stored and readable either way. Nothing is overwritten.
- **The fingerprint covers ids and years, not amounts.** A correction of a split is a new split id (§35), so the fingerprint changes; a classification change that moves no year does not concern this flag.

#### `POST …/tax-years/{year}/acknowledgements`

`201` with the acknowledgement, `ETag: "<version>"`, `Location: …/acknowledgements/{acknowledgementId}`. `Idempotency-Key` (§15; scope `tax-year.acknowledgement.create`, fingerprint the PropertyReference id, `year` and the normalized body).

```json
{
  "auditRecordId": "6f1c2a9e-0000-4000-8000-000000000301",
  "expectedFingerprint": "9b2e6c1f0d8a4e7b3c5a2f1e0d9c8b7a6f5e4d3c2b1a09f8e7d6c5b4a3928170",
  "reason": "Erklärung 2027 war noch nicht abgegeben (synthetisch)"
}
```

- **Body** (strict; unknown keys `400`): `auditRecordId` (UUID, required), `expectedFingerprint` (64 lower-case hex, required, `INVALID_FORMAT`), `reason` (required, trimmed, 1–500): what the person did about it (the return not yet filed, amended, or not affected).
- **Order of checks:**
  1. `400`, all field errors at once;
  2. the PropertyReference unknown or of another Realm → `404`;
  3. **the year's changes, derived in the command's own snapshot** (Part 1, for this PropertyReference and `year`; the rest of the view is not derived, so the cap does not apply): `auditRecordId` is not among them → `409 CONFLICT` with `reason = "CHANGE_NOT_FLAGGED"` and `details: { auditRecordId, year }`. An AuditRecord of another Realm or of an unrelated entity answers the same: it is never among the derived changes;
  4. the change's fingerprint ≠ `expectedFingerprint` → **`412 ATTRIBUTION_CHANGE_DIFFERS`** with `details: { auditRecordId, expectedFingerprint, currentFingerprint }`. Nothing is written; the person reads the view again (as §60's `SCHEDULE_CHANGED`);
  5. **the no-op:** an `ACTIVE` acknowledgement with the same PropertyReference, year, `auditRecordId` and fingerprint exists → `200` with it, nothing written, whatever `reason` says;
  6. `201`: the acknowledgement (`status = ACTIVE`, `version = 1`) with its items (the change's `items` as derived), AuditRecord `ACKNOWLEDGED`.
- **No `If-Match`:** an acknowledgement is created, not changed; the fingerprint is the precondition.
- **One change per request.** A year with three changes takes three requests (open question 3).

#### `POST …/acknowledgements/{acknowledgementId}/withdraw` (open question 2)

- Body `{ "reason": "..." }` (1–500, trimmed). `200` with the acknowledgement (`status = WITHDRAWN`, `withdrawnAt`, `withdrawnBy`, `withdrawReason`, `version` + 1); AuditRecord `WITHDRAWN`. The change is open again in the view.
- **Order of checks:** `400` → PropertyReference, or the acknowledgement of this PropertyReference and year, unknown or foreign → `404` (`details.acknowledgementId`) → already `WITHDRAWN`: `200` no-op keeping the first reason, whatever the version → `If-Match` (§16.1) → `412`.
- A withdrawn acknowledgement is history. Acknowledging the same change again creates a new one.

#### `GET …/acknowledgements[?status=]`

`{ items }`, newest first (`acknowledgedAt` descending, then id), `ACTIVE` and `WITHDRAWN` (`?status=` a comma-separated list). Stored data only, no derivation; unpaged (a few changes per year); one `REPEATABLE READ READ ONLY` snapshot. Unknown parameters `400`, each named by itself; a bad `status` value at `status` (§58W, VC-X-61; until VC-X-61 an unknown parameter also read `field: "status"`).

**Response** (one acknowledgement):

```text
{
  acknowledgementId, propertyReferenceId, year, status: "ACTIVE" | "WITHDRAWN",
  change: { auditRecordId, kind, entityType, entityId, recordedAt, fingerprint, items: [{ sourceId, yearBefore, yearAfter }] },
  reason, acknowledgedAt, acknowledgedBy, withdrawnAt, withdrawnBy, withdrawReason, version
}
```

Whether it still matches a flagged change is the view's to show (the entry's `acknowledgement`), not this read's.

### Part 3: confirming a multi-entry `PURCHASE_PRICE` set (§58D, decided 2026-10-31, third set)

**What is confirmed:** one allocation set **as a whole**: that its price-based key reflects the Loan's economic use and the tax attribution of its interest to the set's PropertyReferences, for every booking date the set covers (open question 7). A set never changes (§41.3: `loan_allocation_set_frozen`, rows never updated), so its id is its fingerprint; no hash is needed.

- **The flag is cleared** on an item exactly when the set covering its booking date has an `ACTIVE` confirmation. It **re-opens**, or stays open, when:
  - the confirmation is withdrawn;
  - a split's booking date is covered by **another** multi-entry `PURCHASE_PRICE` set (a set appended from a later `validFrom`, or an earlier set extended by the void of the last one, §41.3): that set needs its own confirmation;
  - the confirmed set is voided: it covers nothing (§58D), so the confirmation clears nothing any more and stays as history.
- **Unchanged (owner's decision):** showing, applying or exporting the key is no confirmation; the split's classification (`USER_CONFIRMED`, `ADVISOR_CONFIRMED`) confirms the split, not the key, and still does not clear the flag; interest without a usable set stays not attributed (`NO_LOAN_ALLOCATION`, `ALLOCATION_SUM_NOT_ONE`), and nothing here estimates or attributes it. A `MANUAL` set and a one-entry set need no confirmation and cannot take one.
- **The figures do not depend on it:** the parts are those of §58D with or without a confirmation.
- **VERIFY (checklist A1) stays:** a confirmation is the user's statement of use, recorded with its actor and reason (optionally naming the advisor). It does not verify A1 for DE, as §58D open question 8 says.

#### `POST /api/v1/loans/{loanId}/allocations/{allocationSetId}/tax-confirmations`

`201` with the confirmation, `ETag`, `Location`. `Idempotency-Key` (scope `loan.allocation.tax-confirmation.create`, fingerprint the set id and the normalized body).

- **Body** (strict): `reason` (required, trimmed, 1–500: the basis of the statement, e.g. "Darlehen finanziert beide Käufe im Verhältnis der Kaufpreise (synthetisch)"), `advisorPartyId` (UUID, optional; as §57's advisor-confirm).
- **Order of checks:**
  1. `400`;
  2. the Loan unknown or foreign → `404` (`LoanNotFoundError`); the set unknown, foreign or of another Loan → `404` (`LoanAllocationSetNotFoundError`, `details.allocationSetId`);
  3. `advisorPartyId` names no Party of the Realm → `404` (`PartyNotFoundError`, `details.partyId`);
  4. **nothing to confirm** → `409 CONFLICT` with `reason = "NOTHING_TO_CONFIRM"` and `details: { allocationSetId, cause }`, `cause` one of `LOAN_VOID` (its sets count nowhere, §41.1), `SET_VOID`, `NOT_PURCHASE_PRICE`, `SINGLE_ENTRY`. A `CLOSED` Loan's set can be confirmed: its interest up to the closing stays in the views;
  5. **the no-op:** an `ACTIVE` confirmation of the set exists → `200` with it, nothing written, whatever the body says (to name an advisor afterwards, withdraw and confirm again);
  6. `201`: `status = ACTIVE`, `version = 1`; AuditRecord `CONFIRMED`.
- Steps 4 and 5 are repeated under the lock (below), so a void committed in between answers `SET_VOID`.

#### `POST …/tax-confirmations/{confirmationId}/withdraw` and `GET …/tax-confirmations`

- **Withdraw** (open question 2): as the acknowledgement's: `{ reason }`, `404` → already `WITHDRAWN` `200` no-op → `If-Match` `412` → `200`, `version` + 1, AuditRecord `WITHDRAWN`. Allowed on a `VOID` set's confirmation too (it changes nothing in the view, only the record).
- **List:** `{ items }`, newest first, both statuses, unpaged, one snapshot.
- **Response:** `{ confirmationId, loanId, allocationSetId, status, set: { validFrom, basis, allocations: [{ propertyReferenceId, share, acquisitionId }] }, reason, advisorPartyId, confirmedAt, confirmedBy, withdrawnAt, withdrawnBy, withdrawReason, version }`; `set` is read from the set, not stored again.

### In the view (additive)

- **The snapshot** (§58C "One snapshot") gains the `ACTIVE` acknowledgements of the PropertyReference and `year` and the `ACTIVE` confirmations of the sets the view's Loan items name, and the AuditRecords and rows of Part 1 (reconciliations of the candidate Transactions, terms of the candidate Loans).
- **`ATTRIBUTION_INPUT_CHANGED`** keeps its code and is raised exactly as Part 1 says, acknowledged or not, so the change stays visible. **Its level** (review table, §58C): **open** while at least one entry has `acknowledgement: null`; **informative** once every entry is acknowledged. The item flag the same way, over the changes that moved the item. A code may then appear in `review.open` and `review.info` in one view (§58C "As implemented").
- **`LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`** keeps its code; `details` gain `confirmation: { confirmationId, confirmedAt, confirmedBy, advisorPartyId } | null`. **Open** while `confirmation` is `null`, **informative** after. `Item.loanAllocation` gains `taxConfirmation` (the same object, or `null`; `null` on every non-`PURCHASE_PRICE` or one-entry set).
- **The rest of the review table, the cap, the figures and `owners`** are unchanged. Whether to keep the code with a level by state, or to switch to new informative codes, is open question 6.

### The effect on `final`, ACC7 and ACC8

- **The rule stays §58C's** (VC-8-05: `final` only when `review.open` is empty). VC-X-28 makes two flags clearable that could not be cleared before:
  - a year with `ATTRIBUTION_INPUT_CHANGED` can become final once each of its changes is acknowledged with its current fingerprint, and stops being final when a change is new, moves something else, or its acknowledgement is withdrawn;
  - a year with interest attributed by a multi-entry `PURCHASE_PRICE` set can become final once each such set is confirmed;
  - the widened kinds hold years open that were final before (a year with a late reconciliation or a terms period after its end). This is the intended correction of §58C decision 8, and it can turn a `final: true` of today into `false` after deployment.
- **`ATTRIBUTION_HISTORY_INCONSISTENT`** stays open and cannot be acknowledged: its history is not usable, so there is no change to acknowledge.
- **What a statement does not replace** (decided by the owner on 2026-11-02: „§58E-Bestätigungen ersetzen weder fehlende Nachweise noch korrekte Berechnungen.“). An acknowledgement or a confirmation clears exactly its own flag in the tax-year view, and nothing else:
  - it makes no figure computable and supplies no missing fact (a due day, a performance, an allocation, a Stichtag, an evidence);
  - it clears no other flag, never lowers a recording stage (§60A) and is no evidence for a VERIFY point;
  - a year with a figure that is not computable, or with another open flag, stays not `final` whatever is acknowledged or confirmed.
- **ACC7 and ACC8 expect no change:** neither records a change of a silent input after a year's end, and neither has a multi-entry `PURCHASE_PRICE` set (ACC7's Loans are `MANUAL` `1/1`; ACC8's Loan likewise), so their figures, flags and `final` stay as they are. The implementation runs both unchanged; **a flag appearing there is a finding to report and explain, not to suppress** (e.g. an ACC7 reconciliation confirmed after a year's end under the test clock). No acceptance step is added; the e2e test below shows the cycle (open question 8 asks whether ACC8 should).

### Concurrency and locks

- **Acknowledgements: one `REPEATABLE READ` read-write transaction**, as §60: the derivation of step 3 reads every input in one snapshot. Lock order: (1) claim the key; (2) write the **PropertyReference** row (the no-op of every PropertyReference writer, §59); (3) derive and check; (4) insert the acknowledgement and its items, the AuditRecord, record the key. Withdraw: (2), then the acknowledgement `FOR UPDATE`.
  - **No input is locked.** The writers of `rentDueDays`, reconciliations and terms take none of these locks and block none of them. A change committed after the snapshot is either a new `auditRecordId` (not acknowledged) or changes the fingerprint (no longer matching): the next read of the view shows it open. Nothing is acknowledged that the person did not see.
  - **Two acknowledgements of one change** meet on the PropertyReference row; the later fails to serialise (`40001`). The use case retries the whole transaction up to three times with a fresh snapshot (it then ends in the no-op), then `503 CONCURRENT_UPDATE` with `Retry-After: 1` (`ConcurrentUpdateError`, §60). The partial unique index (below) is the guarantee for any other writer.
- **Confirmations: one READ COMMITTED transaction.** Lock order: (1) claim the key; (2) write the **Loan** row (P3-D8's no-op, as `loan_allocation_set_append` and `_frozen` do), so a confirmation serialises with every set append and void of the Loan; (3) read the set and its rows, repeat steps 4–5; (4) insert, AuditRecord, key. Withdraw: (2), then the confirmation `FOR UPDATE`. A void of the set that commits first is seen (`SET_VOID`); one that waits sees the confirmation and voids anyway (allowed: the confirmation then covers nothing).
- **The view** takes no lock (§58D "Concurrency"): an acknowledgement or confirmation committed while it runs is wholly seen or not at all.

### In the database (migration: the next free number at implementation)

All tables carry `mre_realm_id`; ids are UUIDs; texts trimmed with 0045's text check.

- **`tax_year_acknowledgement`:** `id`, `mre_realm_id`, `property_reference_id` (composite foreign key `(property_reference_id, mre_realm_id)` to `property_reference`), `tax_year` (`integer`, CHECK 2000–2100), `audit_record_id` (`uuid`, no foreign key: `audit_record` has no Realm column and its retention is VC-X-24's), `change_kind` (CHECK the six kinds of Part 1), `change_entity_type`, `change_entity_id`, `change_recorded_at` (`timestamptz`), `change_fingerprint` (CHECK 64 lower-case hex), `reason` (1–500), `acknowledged_at`, `acknowledged_by`, `status` (CHECK `ACTIVE`, `WITHDRAWN`), `withdrawn_at`, `withdrawn_by`, `withdraw_reason` (set together exactly on `WITHDRAWN`, CHECK), `version`, `created_txid` (`bigint NOT NULL DEFAULT txid_current()`, as 0052); `UNIQUE (id, mre_realm_id)`.
- **`tax_year_acknowledgement_item`:** `acknowledgement_id`, `mre_realm_id` (composite foreign key to the acknowledgement), `source_id` (`uuid`; the split, as a value), `year_before`, `year_after` (CHECK 2000–2100, different); key `(acknowledgement_id, source_id)`. Rows, not a JSON blob (AGENTS.md §28).
- **`loan_allocation_tax_confirmation`:** `id`, `mre_realm_id`, `allocation_set_id` (composite foreign key `(allocation_set_id, mre_realm_id)` to `loan_allocation_set`'s `UNIQUE (id, mre_realm_id)`; the Loan is the set's), `reason`, `advisor_party_id` (composite foreign key to `party (id, mre_realm_id)`, nullable), `confirmed_at`, `confirmed_by`, the same status and withdrawal columns, `version`; `UNIQUE (id, mre_realm_id)`.
- **Indexes:** `tax_year_acknowledgement_active` **unique** on `(property_reference_id, tax_year, audit_record_id, change_fingerprint) WHERE status = 'ACTIVE'`; `tax_year_acknowledgement_year_idx` on `(property_reference_id, tax_year, acknowledged_at DESC)` (the view and the list); `loan_allocation_tax_confirmation_active` **unique** on `(allocation_set_id) WHERE status = 'ACTIVE'`; `loan_allocation_tax_confirmation_set_idx` on `(allocation_set_id, confirmed_at DESC)`.
- **Guards** (triggers, as 0045's and 0052's):
  - `tax_year_acknowledgement_insert`: writes the PropertyReference row first (no-op); only `ACTIVE`, `version` 1, no withdrawal fields; `created_txid` = `txid_current()`;
  - `tax_year_acknowledgement_frozen`: the only change is `ACTIVE` → `WITHDRAWN` with the three fields and `version` + 1; nothing else, ever; **no delete**;
  - `tax_year_acknowledgement_item_append_only`: an item is inserted only in its acknowledgement's transaction (`created_txid`); no update, no delete;
  - `loan_allocation_tax_confirmation_insert`: writes the Loan row first (no-op), then requires the set `VALID`, `basis = PURCHASE_PRICE` and more than one `loan_allocation` row (the deferred sum trigger of 0026 has committed them); only `ACTIVE`, `version` 1;
  - `loan_allocation_tax_confirmation_frozen`: as the acknowledgement's.
- **Not in the database:** whether a change is flagged and its fingerprint (a derivation over several domains, checked by the command in its snapshot and re-checked by every read); the Realm of `audit_record_id` (the derivation selects only the Realm's entities).
- **No column** on `loan_allocation_set`, `loan_allocation`, `rent_payment_reconciliation`, `loan_terms`, `rental_contract_reference`, `tax_classification` or any ledger table.
- **`down`** drops the three tables and their functions; with any row present it **refuses** (a person's statement is never dropped silently, as 0051 and 0052).

### AuditRecords

- Entity `TaxYearAcknowledgement`: `ACKNOWLEDGED` `{ propertyReferenceId, year, auditRecordId, kind, entityType, entityId, changeFingerprint, items, reason }`, version `null` → 1; `WITHDRAWN` `{ reason }`, 1 → 2.
- Entity `LoanAllocationTaxConfirmation`: `CONFIRMED` `{ loanId, allocationSetId, basis, validFrom, allocations: [{ propertyReferenceId, share, acquisitionId }], reason, advisorPartyId }`, `null` → 1; `WITHDRAWN` `{ reason }`, 1 → 2.
- Each carries the actor (§17). No-ops write none. The set, the Loan, the PropertyReference and the changed entity get no AuditRecord (their no-op writes change no value). These AuditRecords are not inputs of Part 1.

### Error answers (`api/error-answers.ts`)

| Error | Answer | `details` |
|---|---|---|
| `TaxYearAcknowledgementNotFoundError` | `404 NOT_FOUND`, "Acknowledgement not found." | `{ acknowledgementId }` |
| `AttributionChangeNotFlaggedError` | `409 CONFLICT`, "The year shows no such attribution change." | `{ reason: "CHANGE_NOT_FLAGGED", auditRecordId, year }` |
| `AttributionChangeDiffersError` | `412 ATTRIBUTION_CHANGE_DIFFERS`, "The change moves other items than when it was read." | `{ auditRecordId, expectedFingerprint, currentFingerprint }` |
| `LoanAllocationTaxConfirmationNotFoundError` | `404 NOT_FOUND`, "Confirmation not found." | `{ confirmationId }` |
| `NothingToConfirmError` | `409 CONFLICT`, "This allocation set needs no tax confirmation." | `{ reason: "NOTHING_TO_CONFIRM", allocationSetId, cause }` |

Reused: `PropertyReferenceNotFoundError`, `LoanNotFoundError`, `LoanAllocationSetNotFoundError`, `PartyNotFoundError` (advisor, `details: { partyId }`, see "As implemented" 5), `IdempotencyKeyConflictError` (`409`), `ConcurrentUpdateError` (`503`). Field errors with the existing codes; flags are data, never errors.

### Performance

- **Part 1:** the candidates are bounded by the windows (about 20 days at each edge). One query for the reconciliations of the candidate Transactions (0030's `transaction_id` key), one for the terms of the candidate Loans (`loan_terms_loan_idx`), and one AuditRecord query per entity type by `audit_record_entity_idx` (`entity_type`, `entity_id IN …`). The schedule is derived per terms state of a Loan: a handful of periods, so a handful of derivations.
- **Acknowledgements and confirmations:** by the two `…_year_idx` / `…_active` indexes. A repository test reads the plans of the AuditRecord query and the acknowledgement read inside the view's snapshot.
- **The command** derives Part 1 only, not the view.

### The code that changes (pointers)

- **`domains/taxation/attribution-changes.ts`:** `AttributionInput` gains the reconciliation and terms histories; `attributionChanges` judges every kind by the one rule above and returns entries with `kind`, the kind's keys and `changeFingerprint` (through the `Fingerprinter` port); a pure `matchAcknowledgements`. The candidates and timing reuse `attributeTaxYear` and `rentTiming` (rent), and the Loan's schedule derivation that `meaningsOf` uses (terms).
- **`Fingerprinter` and `canonicalJson`** move from `domains/depreciation` to `shared/` (Depreciation re-exports them), since Taxation may not import Depreciation (`architecture.test.ts`). **Done ahead of the implementation:** `shared/canonical-json.ts` (with `centsText` and `FINGERPRINT`), re-exported by `domains/depreciation/fingerprint.ts`; the SHA-256 adapter imports the port from `shared/`.
- **`domains/taxation/tax-year-review.ts`:** `flagIsOpen` decides `ATTRIBUTION_INPUT_CHANGED` and `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` by their `details` (every entry acknowledged; `confirmation` set) instead of the code alone. `tax-year-loan-interest.ts`: `deriveLoanItem` adds `confirmation` to the flag's `details` and `taxConfirmation` to `loanAllocation`.
- **`infrastructure/postgres/tax-year-reads.ts`:** `attributionInputOf` widened, plus the acknowledgements and confirmations in the snapshot; new repositories for the two tables; `application/` use cases with the orders of checks; `api/` routes and DTOs; migration `<n>_tax_year_acknowledgements` (the next free number).

### Tests the implementation must have

- **Domain (pure):**
  - each kind moving a rent or interest split into and out of `year`, flagging each year whose 31 December the record postdates: both years when recorded after the later year's end, only the earlier year when recorded during the later year; recorded on 31 December (no flag) and on 1 January (flag); a `taxYear` override (no flag);
  - reconciliations: none → one (`NO_ECONOMIC_PERIOD` to the term's year), one → two (`SEVERAL_TERMS`, the booking year), released, released and matched again (two entries); terms: a period added with another payment day moving the nearest due date across the year; voided; a period after the window (no flag);
  - an inconsistent history of each entity (`ATTRIBUTION_HISTORY_INCONSISTENT` with `entityType`, `entityId`, history unused);
  - a reference **created** after a year's end (`RENT_DUE_DAYS_CREATED`, decided 2026-11-02): created on 2029-02-01 with day 1, for a January 2028 rent paid on 2027-12-29, it flags 2027 and 2028 (`yearBefore` 2027, `yearAfter` 2028); created with `[]` or with day 15 it raises nothing; created on 2027-12-30 it raises nothing (31-December rule);
  - what a statement does not replace: an acknowledged or confirmed year with another open flag, or with a figure not computable, is not `final`; an acknowledgement changes no stage of §60A;
  - the fingerprint: stable over key order and item order; different for another item, another year, another `auditRecordId`; equal at both levels;
  - the levels: open with one unacknowledged entry, informative with all acknowledged; a withdrawn acknowledgement or another fingerprint open again; the item flag likewise; the price flag open without and informative with a confirmation, open under another set; `final` true exactly when nothing else is open;
  - counter-checks: a `USER_CONFIRMED` classification clears neither flag; a confirmation of set S leaves set S2's items open.
- **Repository (PostgreSQL):** the order of checks of both commands, each answer; the no-ops; idempotency (replay, other payload `409`); withdraw and its no-op; the view reading the stored statements in its snapshot (one committed between two statements is not seen); concurrency (two acknowledgements of one change: RR `40001`, retried to the no-op; a confirmation against a set void and an append: RC sees it or is seen); **schema past the repository**, each with a counter-check: an insert as `WITHDRAWN`, a changed field, a second `ACTIVE` row, a delete, an item inserted after its acknowledgement's transaction, a confirmation of a `MANUAL`, one-entry or `VOID` set; Realm isolation (another Realm's PropertyReference, set, Party and AuditRecord ids `404` or `CHANGE_NOT_FLAGGED`, and its acknowledgements never read); "no cash mutated" extended by `rent_payment_reconciliation` and the migration's tables (rows and versions unchanged by views); the plans; the migration's `up`, `down`, and `down` refusing with a row.
- **API:** every `400`; the DTOs; the error mapping; `ETag`, `Location`.
- **End to end** (`tax-year-acknowledgements.e2e.test.ts`, synthetic values only, a settable clock): a Tenant with `rentDueDays` day 3; the January 2028 rent of 800.00 paid on 2027-12-29 and matched to its January term on 2028-01-05: only 2027 flagged (`RECONCILIATION_CONFIRMED`, yearBefore 2027, yearAfter 2028; recorded after 31 December 2027, not after 31 December 2028), 2027 not final, 2028 unaffected by it; an acknowledgement in 2028 refused (`409 CHANGE_NOT_FLAGGED`), in 2027 accepted: 2027's flag informative. The reconciliation released on 2029-02-01 (the rent moves back from 2028 to 2027, recorded after both years' ends): a new change, both 2027 and 2028 flagged and not final; acknowledged in 2028 only: 2028's flag informative, 2027's still open; acknowledged in 2027 too: both informative. A Loan with monthly payments due on the last day, an interest debit on 2028-01-03 attributed to 2027 by the 10-day rule, then, on 2028-03-01, its period voided and a corrected one appended with payments due on the 20th: the nearest entry is due 2027-12-20, outside the window, so the debit takes its booking year 2028 (the void alone moves it, since without a period the booking year applies: `LOAN_TERMS_VOIDED` flags 2027 only, recorded during 2028; the append, judged alone, keeps 2028 and raises nothing), acknowledged in 2027; an acknowledgement in 2028 refused (`409 CHANGE_NOT_FLAGGED`). A Loan with a `PURCHASE_PRICE` set over P1 and P2 (prices 300,000.00 and 200,000.00, `3/5` and `2/5`): its items flagged open in both views; confirmed: informative in both, figures unchanged; withdrawn: open; a later `PURCHASE_PRICE` set: its items open, the earlier ones still confirmed. **Realm isolation** and **no cash mutated** around the whole scenario.

### Counter-checks and mutations

**Counter-checks:** no change hidden (every kind's move flags each year whose 31 December the record postdates, until acknowledged); no acknowledgement without the person's fingerprint; no confirmation by display, application or classification; no figure changed by an acknowledgement or a confirmation; nothing written by a view.

**Mutations** that must turn the tests red (each applied alone):
- the 31-December rule dropped, or applied to the booking date instead of the record's `occurred_at`;
- an acknowledgement matched by `auditRecordId` alone (the fingerprint ignored), or by PropertyReference and `auditRecordId` across years;
- a `WITHDRAWN` acknowledgement or confirmation counted;
- the reconciliation history rebuilt from the current rows only (the release before the year's end unnoticed);
- the terms state taken as the current periods for both sides (no move found);
- `ATTRIBUTION_INPUT_CHANGED` no longer raised once acknowledged (instead of informative), or still open when every entry is acknowledged;
- the price flag cleared by a confirmation of another set of the Loan, or by a `USER_CONFIRMED` classification;
- the Loan row not written by the confirmation (the void race), or the PropertyReference row not written by the acknowledgement (the duplicate race), each with its concurrency test;
- the Realm filter dropped from the reconciliation or terms read.

### Invariant suite (with the implementation)

§44's table gains, with their tests: **no silent move of a year** (every kind of Part 1 flags each year whose 31 December the record postdates, both years when recorded after the later year's end, inconsistent histories flagged); **an acknowledgement covers what was seen** (fingerprint match; a new or changed change open again; withdrawn not counted); **only a recorded confirmation clears the price key** (the set as a whole, per set; display, application and classification never clear it); **the statements never move a figure**; the schema guards of the migration. The row "`ATTRIBUTION_INPUT_CHANGED`" and the row "No silent price key" are rewritten accordingly.

### Not in VC-X-28 (pointers)

- Backdated allocation sets and voids (§58D open question 3): open question 4; **specified in §58G (VC-X-48)**: a flag of its own, `PROPERTY_PART_CHANGED`, acknowledged through this section's routes (not implemented).
- Further silent inputs: a WEG economic plan added or voided (the Hausgeld's due day, §58A), a Loan closed (§41.7: schedule entries after the closing omitted), a deposit's PropertyReference moving with a reconciliation (§58A; a move between views, not years): open question 8; **specified in §58H (VC-X-49)**: a Loan closed as the kind `LOAN_CLOSED` of Part 1, the deposit under §58G's part flag, the WEG plan as moving nothing (implemented: §58H "As implemented (VC-X-49)", migration 0064).
- An advisor role: as §57, not in the MVP.
- Acknowledging `ATTRIBUTION_HISTORY_INCONSISTENT`, or any other open flag: not proposed.

### As implemented (VC-X-28)

Implemented as specified, with the owner's decisions of 2026-11-01 (questions 1–8; „Entscheidung des Projektinhabers, 2026-11-01") and 2026-11-02 (questions 9 and 10; „Entscheidung des Projektinhabers, 2026-11-02"). Productive AfA recording stays disabled; nothing here touches it.

1. **Migration 0060** (`0060_tax_year_acknowledgements`, the next free number on main after 0059): `tax_year_acknowledgement`, `tax_year_acknowledgement_item`, `loan_allocation_tax_confirmation` with the indexes and guards of "In the database"; the frozen guard is one function for both statement tables (`tax_statement_frozen`); a CHECK binds `change_kind` to `change_entity_type`; texts trimmed, 1–500 (checked inline, as 0045's `tax_classification_texts_valid` does); `down` refuses with a statement present.
2. **Part 1:** `domains/taxation/attribution-changes.ts` (the rent kinds, the fingerprint, the assembly), `attribution-history.ts` (reconciliations and terms: each entity's records replayed in `(occurred_at, id)` order, every record judged alone with the input just before and after it, everything else as read now; an entity whose records do not end in its current row is `ATTRIBUTION_HISTORY_INCONSISTENT` with `{ entityType, entityId }`, its records unused and its current state held), `attribution-rule.ts` (the kinds, the 31-December rule). `RENT_DUE_DAYS_CREATED` is judged against no reference (question 9); its `changedEntries` list the created entries with `from: null`. An evidence-only amend stays out (237-4). Backdated allocation sets are not a kind (question 4, VC-X-48); WEG plan, Loan closing and deposit object are VC-X-49. The reads (`infrastructure/postgres/attribution-reads.ts`) select every entity in the Realm first, then its AuditRecords; the terms are filtered by the Realm as well.
3. **Part 2 and 3:** the six routes of "Routes" (`api/tax-statements.ts`, `application/tax-statements.ts`, `infrastructure/postgres/tax-statement-repository.ts`) with the orders of checks, locks and AuditRecords as specified; one acknowledgement per request, idempotent (`Idempotency-Key` scopes `tax-year.acknowledgement.create`, `loan.allocation.tax-confirmation.create`), no atomic list (question 3).
4. **In the view:** the codes are kept, the level by state (question 6): `ATTRIBUTION_INPUT_CHANGED` (year and item flag) open while one entry has `acknowledgement: null`, informative once every entry has one; `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` open while `details.confirmation` is `null`; `Item.loanAllocation.taxConfirmation` added. The view's snapshot reads the `ACTIVE` statements; no figure depends on them. `getTaxYearView` takes the `Fingerprinter` (SHA-256 in `main.ts`).
5. **Deviations, small:** the advisor Party not found answers `PartyNotFoundError` with `details.partyId` (as §57's advisor-confirm), not `details.advisorPartyId`; the withdrawal of an acknowledgement answers `404 TaxYearAcknowledgementNotFoundError` also for an unknown PropertyReference, and the withdrawal of a confirmation `404 LoanAllocationTaxConfirmationNotFoundError` also for an unknown Loan or set (§58E lumps them as "unknown or foreign → 404").
6. **ACC7 and ACC8 unchanged** (question 8): both run unchanged and green; neither shows a flag of the widened kinds. The step "a year leaves and reaches `final` again" is in `tax-year-acknowledgements-final.e2e.test.ts` on ACC8's test wiring (the record command with the switch on, test-only), not in ACC8; ACC8's support only gained the two commands it wires.
7. **Tests:** `attribution-history.test.ts`, `tax-statements.test.ts` (pure), `tax-statement-repository.test.ts` (orders of checks, idempotency, withdrawals, one snapshot, both concurrency cases, Realm isolation past the composite keys, the schema guards with counter-checks, `up`/`down`), `api/tax-statements.test.ts`, `tax-year-acknowledgements.e2e.test.ts` (the scenario of "Tests the implementation must have") and `tax-year-acknowledgements-final.e2e.test.ts`; invariant-suite §44 rows.
8. **What a statement does not replace** (question 10): an acknowledgement or confirmation clears only its own flag; another open flag keeps the year not `final` (tested), no stage of §60A reads them.
9. **Release note** (#249, owner question 1): VC-X-28's widened kinds of `ATTRIBUTION_INPUT_CHANGED` (`RENT_DUE_DAYS_AMENDED`, `RENT_DUE_DAYS_CREATED`, `RECONCILIATION_CONFIRMED`, `RECONCILIATION_RELEASED`, `LOAN_TERMS_ADDED`, `LOAN_TERMS_VOIDED`) can reopen tax years previously shown as `final` on existing data, where such a change was recorded after the year's end; acknowledging each change with its current fingerprint makes such a year `final` again, unless another flag stays open (item 8).

### Open questions for review

1. **One table per statement, or one generic table.** **Proposal:** two tables (`tax_year_acknowledgement`, `loan_allocation_tax_confirmation`): their subjects (a change of a year of a PropertyReference, an allocation set), keys, foreign keys and re-opening rules differ, and each guard stays simple. **Alternative:** one `tax_review_statement` with `subject_type` (`ATTRIBUTION_CHANGE`, `ALLOCATION_SET`) and nullable subject columns, so a later statement (e.g. of open question 8) needs no new table; its foreign keys and uniqueness then depend on the type (CHECKs and partial indexes per type). **Decided by the owner on 2026-11-01: the proposal** (two tables).
2. **Can a statement be withdrawn?** **Proposal:** yes, with a reason (`ACTIVE` → `WITHDRAWN`, audited), so a mistaken acknowledgement or confirmation does not hide a review need for good; withdrawing only re-opens a flag. **Alternative:** final once stored; a mistake stays, and the only way to re-open is a new change (acknowledgements) or a new set (confirmations), which for a past period means voiding sets back (§41.3). **Decided by the owner on 2026-11-01: the proposal** (withdrawable, with a reason, audited).
3. **Granularity of an acknowledgement.** **Proposal:** per PropertyReference, year and change, one per request, covering both levels (the year flag is the property's, shown unfiltered to owners). **Alternatives:** (a) per owner as well (each co-owner states it for their own return; the owner level then needs its own matching); (b) per PropertyReference and year for every change shown at once (one request, but a later change of the same year is still new); (c) a list of changes in one request, atomically. **Decided by the owner on 2026-11-01: the proposal** (per PropertyReference, year and change, one per request); not (a), since there is no advisor role and the co-owner's return lies outside DE; not (c), which complicates idempotency without benefit (the client repeats).
4. **Backdated allocation sets and voids** (§58D open question 3). They move a split's property part (and so figures between views), not its year. **Proposal:** take them into VC-X-28 as two more kinds, `LOAN_ALLOCATION_SET_ADDED`, `LOAN_ALLOCATION_SET_VOIDED` (from `LoanAllocationSet` `CREATED`, `VOIDED`), flagged in the year of the split in the views of the PropertyReferences of both sets, the entry's items carrying `partBefore` and `partAfter` (Money, `null` where not attributed to it) with `yearBefore = yearAfter`, and acknowledged the same way. **Alternative:** a backlog row of its own, the flag unchanged for now (§58D's statement that it moves figures silently then stays true). **Decided by the owner on 2026-11-01: the alternative.** A backlog row of its own (VC-X-48), not in VC-X-28: such sets move the part, not the year, and would bring a second form into the flag's entry; VC-X-28 stays "what moves the year".
5. **A reconciliation confirmed after the year's end in the normal course** (Part 1). **Proposal:** flag it like any change: it moved the year of a rent after the year ended, and DE does not know whether the return was filed; one acknowledgement per year clears it. The 31-December rule already narrows it: a reconciliation made in January flags only the year before, never the year it is made in (review of #218). **Alternative:** do not flag a change whose "before" state left the item with an open attribution flag of its own (`NO_ECONOMIC_PERIOD`, `DUE_DATE_ASSUMED` while its origin is `DEFAULT`), since that year could not have been final through this item. Less noise, but it rests on the classification as it is now, not as it was. **Decided by the owner on 2026-11-01: the proposal** (flagged like any change).
6. **Keep the codes with a level by state, or new codes.** **Proposal:** keep `ATTRIBUTION_INPUT_CHANGED` and `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`, informative once acknowledged or confirmed, with the statement in `details`, as `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` already changes level by state (§58C). A client filtering by code sees both states. **Alternative:** new informative codes (`ATTRIBUTION_INPUT_CHANGED_ACKNOWLEDGED`, `LOAN_ALLOCATION_BY_PURCHASE_PRICE_CONFIRMED`) replacing the open one, so a code has one level. **Decided by the owner on 2026-11-01: the proposal** (the codes kept, the level by state; clients filter by level, not by code).
7. **Scope of a confirmation.** **Proposal:** per set as a whole, for every booking date it covers: a set is the Loan's recorded key from a date, and a changed use is a new set (§41.3), which then needs its own confirmation. **Alternatives:** (a) per set and tax year, so a long-running set is re-confirmed each year (more work, but a change of use not recorded as a new set would be asked about yearly); (b) per set and PropertyReference. **Decided by the owner on 2026-11-01: the proposal** (per set as a whole; a changed use is a new set with its own confirmation).
8. **Further silent inputs and the acceptance tests.** **Proposal:** VC-X-28 takes only the kinds the backlog names (and those of question 4 if decided); a WEG economic plan added or voided, a Loan closed and a deposit's PropertyReference become one new backlog row; ACC7 and ACC8 stay unchanged and VC-X-28 has its own e2e test. **Alternatives:** take the WEG plan into VC-X-28 now (the same rule, `WegEconomicPlan` AuditRecords); add a step to ACC8 that shows a year leaving and re-entering `final` through an acknowledgement. **Decided by the owner on 2026-11-01: the proposal.** Only the named kinds (question 4's not, since it is decided as the alternative); a WEG economic plan added or voided, a Loan closed and a deposit's PropertyReference become a new backlog row (VC-X-49); VC-X-28 has its own e2e test, which also shows a year leaving and re-entering `final`; ACC7 and ACC8 stay unchanged, so the phase exit stays stable.
9. **A reference's `CREATED` record as a change** (§58F open question 7). **Decided by the owner on 2026-11-02:** „Auch `CREATED` eines Mietbezugs als mögliche nachträgliche Änderung in §58E berücksichtigen.“ It counts, as the kind `RENT_DUE_DAYS_CREATED` of Part 1.
10. **What an acknowledgement or a confirmation replaces.** **Decided by the owner on 2026-11-02:** „§58E-Bestätigungen ersetzen weder fehlende Nachweise noch korrekte Berechnungen.“ Recorded in "The effect on `final`, ACC7 and ACC8" and in §60A.

**Decided by the owner on 2026-11-01 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-01“; mapped to open questions 1–8 above):
1. „Zwei Tabellen. Die Subjekte, Schlüssel und Wiederöffnungsregeln unterscheiden sich; eine generische Tabelle kauft sich Partial-Indizes und typabhängige Checks für einen dritten Fall, den es noch nicht gibt.“ (the proposal)
2. „Zurückziehen ja, mit Grund und Audit. Ein Irrtum darf keinen Prüfbedarf dauerhaft verstecken, und das Rückabwickeln über Allocation-Sets wäre unverhältnismäßig.“ (the proposal)
3. „Pro Objekt, Jahr und Änderung, eine pro Request. Nicht pro Eigentümer, weil es keine Beraterrolle gibt und die Erklärung des Miteigentümers außerhalb liegt. Keine atomare Liste, das verkompliziert Idempotenz ohne Nutzen; der Client wiederholt.“ (the proposal; alternatives (a) and (c) rejected)
4. „Rückdatierte Allocation-Sets: eigene Backlog-Zeile, nicht in VC-X-28. Sie verschieben den Anteil, nicht das Jahr, und brächten eine zweite Form in den Flag-Eintrag. VC-X-28 bleibt „was das Jahr verschiebt“.“ (the alternative, differing from the proposal: the kinds `LOAN_ALLOCATION_SET_ADDED` and `LOAN_ALLOCATION_SET_VOIDED` are not part of VC-X-28; backlog VC-X-48)
5. „Die normal verspätete Reconciliation wird geflaggt. DE weiß nicht, ob die Erklärung abgegeben war; die 31.-Dezember-Regel begrenzt den Lärm bereits. Die Alternative stützt sich auf den heutigen Klassifikationsstand, nicht auf den damaligen.“ (the proposal)
6. „Codes behalten, Stufe nach Zustand. Wie `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` schon. Clients filtern nach Stufe, nicht nach Code.“ (the proposal; §59F's 239-7 refers to it)
7. „Bestätigung pro Set als Ganzes. Ein geänderter Verwendungszweck ist ein neues Set, das seine eigene Bestätigung braucht. Jährliche Wiederholung wäre Arbeit ohne neue Information.“ (the proposal)
8. „Nur die benannten Arten; WEG-Plan, Darlehensschließung und Kautionsobjekt als neue Backlog-Zeile; eigener E2E-Test; ACC7 und ACC8 unverändert. Der Schritt „Jahr verlässt und erreicht `final` wieder“ gehört in den E2E-Test von VC-X-28, nicht in ACC8, damit der Phasen-Exit stabil bleibt.“ (the proposal; backlog VC-X-49)

**Still open (owner):** none. Open questions 1–8 are decided (2026-11-01, above), 9 and 10 on 2026-11-02. **Follow-up backlog rows the decisions create:** VC-X-48 (backdated allocation sets and voids, question 4) and VC-X-49 (a WEG economic plan added or voided, a Loan closed, a deposit's PropertyReference, question 8), **specified in §58G and §58H**, their open questions decided by the owner on 2026-11-03 (each as proposed); VC-X-48 is implemented (§58G "As implemented (VC-X-48)", migration 0063), VC-X-49 too (§58H "As implemented (VC-X-49)", migration 0064). Where the body above still names the kinds of question 4 as part of VC-X-28, the decision takes them out; VC-X-28's implementation follows the decisions.

---

# 58F. No 10-Day Shift Without a Recorded Due Date (VC-X-39, implemented: migration 0057)

**Implemented (VC-X-39, migration 0057; merge after #238 (VC-X-41 Part 1, 0056)), with the owner's decisions of 2026-11-02.** The deviations and readings are listed under "As implemented (VC-X-39)" at the end of this section; the status below is the specification's. **Second round of 2026-11-02 (237-1 … 237-4, below):** the readings of "As implemented" 4, 5 (year flag) and 7 are confirmed; the item flag's owner level is to test (VC-X-39 follow-up, at the end of this section). **Third round of 2026-11-02 (decision 4, below):** the year flag's whole amount is confirmed; the item flag in an owner's view also carries that owner's share, as every item there carries `share.amount`; to test (VC-X-39 follow-up 2, at the end of this section).

**Status:** specified and decided (the owner's decisions of 2026-11-02 on open questions 1–9, below), not implemented (VC-X-39). **Migration: the next free number at implementation** (0057 if merged after VC-X-41 Part 1, 0056 if merged before it; Kysely's Migrator refuses a migration whose name sorts before one already applied, so the number is fixed only by the merge order), only for the optional evidence reference of a `rentDueDays` entry, which is the only new stored fact ("The rule"); the tax year and the flags stay derived on read (§58A). It amends:
- §58A: the exception gains a fourth condition, and the freeze statement for `DE_CASH_TIMING@1` changes;
- §58C: the review table gains one flag, on the item in its booking year and on the year it is proposed for (decided 2026-11-02);
- §58E: Part 1 now computes before and after under the amended rule, and a reference's `CREATED` record counts as a change (decided 2026-11-02, open question 7);
- the RentalContractReference (§58A): a `rentDueDays` entry gains an optional evidence reference (decided 2026-11-02, open question 3);
- the parameters of `DE_CASH_TIMING@1`, in place.

The window, the recurring categories, each source's economic period, Hausgeld (never moved on a guess), Loan interest, the `taxYear` override and its ±1 range, refunds and the per-year list's read range are unchanged.

**Why:** the tax review of 2026-11-01 (`docs/germany/pruefbericht-2026-11-01.md`), question 18, „Zehntagesregel ohne Fälligkeit“ (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). The report rates it **„Muss geändert werden, wenn die Fälligkeit nur angenommen wird“**:
- „Zahlung **und** Fälligkeit im Zehntageszeitraum; nur regelmäßig wiederkehrend“;
- „**ohne nachgewiesene Fälligkeit keine automatische Verschiebung**“.

Its comparison column reads „**abweichend** (Miete)“. `beratungsfragen.md` §3 records the answer „Nein … dann bleibt der Zu- bzw. Abfluss maßgeblich“ and points here. The report lists `DUE_DATE_ASSUMED` under „Nicht auflösbar, weil die Antwort DE widerspricht“, and its P1 item „Zehntagesregel nur bei nachgewiesener Fälligkeit“ as not met. The confirmation covers the legal statements, not DE's calculation (the report's own reservation).

**Decided by the owner on 2026-11-01** (recorded in §59F and in the report, „Regelversionen“):
- **In place:** `DE_CASH_TIMING@1` takes the answer **in the same version**, not as `@2`. Its pinned hash is set explicitly, and a change note in the rule's `source` cites the report.
- **Freeze point:** the Phase-7 rules freeze at the **documented go-live of the first productive installation**. The AfA rules freeze earlier, at the first enablement of recording (§60 open question 11).
- **Prerequisites:** VC-X-39, VC-X-27 and VC-X-40 must be done before that go-live. They are not prerequisites of stage 1.
- **The principle** „lieber nicht rechnen als falsch rechnen“: DE never moves a rent into another year silently. It shows the proposed year and flags it. The person decides, either with the classification's `taxYear` or by recording `rentDueDays`.

**Decided by the owner on 2026-11-02** (verbatim; each mapped to the open questions below, where the body is rewritten to it):
- „Ohne erfasste Fälligkeit keine automatische Jahresverschiebung; Vorschlag separat als `PROPOSED_BY_10_DAY_RULE` anzeigen.“ (questions 1, 2)
- „Nur ausdrückliche bestätigte Steuerjahresentscheidung oder erfasste Fälligkeit schließt den Vorschlag. Allgemeine Klassifikationsbestätigung genügt nicht.“ (question 2)
- „`rentDueDays` genügt technisch als Nutzerangabe; Belegreferenz ermöglichen und empfehlen.“ (question 3)
- „Dezembermiete ohne Fälligkeit nicht aufgrund einer angenommenen Fälligkeit zurückverschieben.“ (question 4)
- „Regelparameter und Hash ausdrücklich aktualisieren; kein Backfill.“ (questions 5, 6)
- „Auch `CREATED` eines Mietbezugs als mögliche nachträgliche Änderung in §58E berücksichtigen.“ (question 7)
- „Offene Zuordnung in beiden potenziell betroffenen Jahren sichtbar machen, ohne Doppelzählung; uneingeschränktes `final` verhindern.“ (question 9)
- „ACC7 um einen Fall ohne Fälligkeit und dessen ausdrückliche Auflösung ergänzen.“ (question 8)

**Decided by the owner on 2026-11-02, second round** (chat; verbatim; the questions of PR #237, numbered 237-1 … 237-4; cited as „Entscheidung des Projektinhabers, 2026-11-02“; mapped to "As implemented (VC-X-39)" below):
- **237-1** (narrow the year flag to owners with a part in the split?): „Posten-Hinweis nur bei beteiligten Eigentümern; der Jahres-Hinweis bleibt wie alle Jahresflags ungefiltert. Das ist die Trennung aus §58C.“ The item flag `PROPOSED_BY_10_DAY_RULE` appears at the owner level only on items in which the owner has a part (as every item flag: §58C "Per owner", an item in which the owner takes no part is not in the owner's view); the year flag `PROPOSED_BY_10_DAY_RULE` is shown at the property level and to every owner alike, unfiltered, as every year flag of §58C ("As implemented" 5 confirmed for the year flag; to implement: VC-X-39 follow-up, below).
- **237-2** (the year flag after a confirmed `taxYear`): „bleibt, informativ. Er erklärt, warum der Posten nicht in diesem Jahr steht; ohne ihn fehlt die Spur.“ ("As implemented" 4 confirmed.)
- **237-3** (amounts in the year flag): „ja, mit Betrag. „Ohne Betrag" im Auftrag meinte „nie summiert"; ohne Betrag ist der Hinweis nicht handhabbar.“ The year flag names each split's `amount`, never summed into any figure ("As implemented" 4 confirmed.)
- **237-4** (an evidence-only amend as §58E history?): „nein. Sie verschiebt kein Jahr; sie bleibt im AuditRecord der RentalContractReference sichtbar, nicht in der Attributionshistorie.“ ("As implemented" 7 confirmed; recorded in §58E Part 1.)

**Decided by the owner on 2026-11-02, third round** (chat; verbatim; decision 4 of the third round, on the amounts of #242's year and item flags; cited as „Entscheidung des Projektinhabers, 2026-11-02“):
- **Decision 4** (the year flag's whole amount at the owner level): „Jahres-Hinweis mit ganzem Betrag: bestätigt, weil der Jahres-Hinweis auf Objektebene liegt. Der Posten-Hinweis in der Eigentümersicht trägt zusätzlich den Anteil des Eigentümers, wie jeder Posten dort `share.amount` trägt. Das gehört in den Folge-Test zu 237-1.“ ("As implemented" 13's 237-3 reading confirmed for the year flag; the item flag's share is a test of the VC-X-39 follow-up 2, at the end of this section.)

This revises §58A's "v1 is frozen with VC-7-02's implementation … every later change … is a new version" for `DE_CASH_TIMING@1` only. `DE_CATEGORY_DEFAULTS@1` stays frozen as it is.

**Why a section of its own, after §58E:** VC-X-39 is a backlog item of its own and changes a Phase-7 rule (§58A) that §58C and §58E read. It belongs with the Phase-7 sections, so it is §58F and comes after §58E, not as a §59 letter: §59 to §59F are Phase 8. §58A, §58C and §58E keep their statements, and this section names where each one changes.

### As the code stands (main, before VC-X-39)

- **The assumption is made in `rentTiming`.** Without a due day for the term, the term's first day is the due date, with `dueDateSource: 'PERIOD_START'` and `periodGuessed: false` (`domains/taxation/cash-timing.ts:68–79`). The comment there (`:73–77`) justifies it with § 556b Abs. 1 BGB: rent is due "at the latest by the 3rd working day".
  - A term has no due day in three cases: no RentalContractReference for the Tenant, an empty list, or a term before the first entry (`dueDayOn`, `domains/rental-contract-reference/reference.ts:51–59`).
  - The rent's timing is read in `infrastructure/postgres/tax-source-facts.ts:186–214` (`dueDays.get(…) ?? null`, `:213`).
- **The assumption moves the year.** `attributeTaxYear` (`cash-timing.ts:217–263`) works in four steps:
  - it pushes `DUE_DATE_ASSUMED` for any `PERIOD_START` (`:233–234`);
  - it moves the year when the economic year lies across the year-end and the due date lies in the same window (`:235–236`);
  - only a guessed period stops the move. That is Hausgeld's `ECONOMIC_PERIOD_ASSUMED` (`:238–242`);
  - every other timing sets `moves = true` with `ATTRIBUTED_BY_10_DAY_RULE` (`:244–248`), and `taxYear` becomes the economic year (`:254`).

  So a rent's `PERIOD_START` moves the year exactly as a recorded day does.
- **The assumption can only move rent forward.** The first day of a December term (1 December) never lies in the window, which starts on 22 December. The first day of a January term does. So the assumption moves exactly one case: a January rent (or advance) paid from 22 to 31 December, which goes to the following year. It never moves a December rent paid late back into December's year. That move needs a recorded day from 22 to 31.
- **Hausgeld is already as the report wants.** `hausgeldTiming` sets `periodGuessed: true` always (`cash-timing.ts:94–113`), and `PERIOD_START` when the plan has no `advanceDueDay` (`:110`). It never moves, and the user decides with `taxYear`.
- **Loan interest moves on its schedule's payment date** (`LOAN_SCHEDULE`, `:121–139`). That is a recorded fact (§41.4), not an assumption. *(Since VC-X-53, §58O rule 8: the schedule pays every `paymentIntervalMonths` months, and the plan's first entry's period runs over its interval; the due date is the nearest entry of the contract plan, never the rebased one; `DE_CASH_TIMING@1` unchanged; whether intervals above 1 are „regelmäßig wiederkehrend“ is open with the Steuerberater, `beratungsfragen.md` §3, unconfirmed until answered.)*
- **The review closes the flags with any confirmed classification.** `DUE_DATE_ASSUMED` and `ATTRIBUTED_BY_10_DAY_RULE` are in `CONFIRMABLE` (`domains/taxation/tax-year-review.ts:13–20`). Each is open until a classification in `USER_CONFIRMED` or `ADVISOR_CONFIRMED` stands for the item (`:54`).
  - A create defaults to `USER_CONFIRMED` (§56).
  - So a classification of the rent's treatment, made for any reason and without `taxYear`, closes both and accepts the moved year.
- **The rule has no parameter for it.** `DE_CASH_TIMING@1` has `windowDays` and `recurringCategories` only (`domains/taxation/rules/de-cash-timing.ts:18–30`). Which due-date sources may move a year is code (`cash-timing.ts:238–244`), not the rule's (AGENTS.md §16).
- **`DE_CASH_TIMING@1` is not pinned, and nothing stores it.**
  - Pins: `infrastructure/hashing/frozen-rules.test.ts:16–28` pins `DE_CATEGORY_DEFAULTS@1` and the three AfA versions only, although §58A calls `@1` frozen.
  - Classifications: they store `rule` (`DE_CATEGORY_DEFAULTS`) and `treatmentRule` (§56, `domains/taxation/classification-checks.ts:157–200`), never the cash rule.
  - The derived attribution: it names `DE_CASH_TIMING@1` only on read (`tax-year-review.ts:110–113`).
  - Recorded versions: they store AfA rules only (§60).

  So no stored hash and no start check (`infrastructure/postgres/tax-rule-check.ts:27–53`) depends on it. Its hash today (`ruleVersionHash`, on main 92e2d22) is `b7fa5cf1648fb12179487933fd305f895983853021362877ff6c4c38a74487f8`.
- **The derived year feeds two further places.** The first is §58E's history: `attributionChanges` computes each candidate's year under the list before and after each amendment with `attributeTaxYear(…, rentTiming(term, list), override, registry)` (`domains/taxation/attribution-changes.ts:106–137`, `:121`). A reference's `CREATED` record is only the base of that history and is never a change (`:87–100`). The second is the classification create's `refundOfYear` bound without `taxYear` (`infrastructure/postgres/tax-classification-store.ts:207–208`, `domains/taxation/classification-checks.ts:194–195`).
- **Tests that assert the move under the assumption:**
  - `cash-timing.test.ts:51–60`;
  - `infrastructure/postgres/tax-year-repository.test.ts:63–72`;
  - `tax-year.e2e.test.ts:228–231`.

  The flag levels are asserted in `tax-year-view.test.ts:772–785`.

### The rule (§58A, amended)

The exception of §58A applies when **all four** hold. The fourth condition is new:
1. the booking date is in the window;
2. the due date is in the same window;
3. the economic year differs from the booking year;
4. **the due date is recorded:** its `dueDateSource` is one of the rule's `dueDate.recordedSources`, and the period is not guessed.

Conditions 1–3 decide the **proposal**. Condition 4 decides whether the proposal is **applied**:

| Case (1–3 hold) | `taxYear` | `attribution.proposedYear` | Flags |
|---|---|---|---|
| recorded due date (`RENTAL_CONTRACT_REFERENCE`, `LOAN_SCHEDULE`), period known | economic year | economic year | `ATTRIBUTED_BY_10_DAY_RULE` (unchanged) |
| period guessed (Hausgeld; any due-date source) | booking year | guessed year | `ECONOMIC_PERIOD_ASSUMED` (unchanged), and `DUE_DATE_ASSUMED` before it when `PERIOD_START` |
| **due date not recorded (`PERIOD_START`), period known (rent)** | **booking year** | economic year | `DUE_DATE_ASSUMED`, then the new **`PROPOSED_BY_10_DAY_RULE`** |
| any of the above with a classification's `taxYear` | `taxYear` | as above | as above; `overridden: true` |

- **When 1–3 do not hold**, nothing changes. A rent in the window whose term starts its own year (paid 2 January for January) carries `DUE_DATE_ASSUMED` alone, informative as today. So does a December rent paid late without a due day: its assumed due date, 1 December, lies outside the window, so there is no proposal, and it is never moved back on an assumed due date (decided by the owner on 2026-11-02, open question 4).
- **`PROPOSED_BY_10_DAY_RULE`** is the rent's counterpart of `ECONOMIC_PERIOD_ASSUMED`: "the rule would move this split if its due date were the one assumed". Its `details` are `{ bookingDate, dueDate, economicPeriod, dueDateSource, proposedYear }`: the keys of `ATTRIBUTED_BY_10_DAY_RULE` plus `proposedYear`. A new code, not a new meaning for an existing one (decided by the owner on 2026-11-02, open question 1).
- **What the person can do:** two ways decide the year. A third way does not.
  - **Record the due day** (`rentDueDays` on the Tenant's RentalContractReference, §58A). Day 1–10 then applies the proposal for every term the entry covers, flagged `ATTRIBUTED_BY_10_DAY_RULE`. Day 11–31 keeps the booking year without a flag. Both of the Transaction's rent splits follow (`RENT_BASE` and `RENT_OPERATING_COST_ADVANCE`).
    - **The entry suffices technically** (decided by the owner on 2026-11-02, open question 3): it is the person's statement from the lease. It may carry an optional **`evidenceReference`** (trimmed, 1–500: the lease or its clause, e.g. „Mietvertrag § 4 Abs. 1 (synthetisch)“), which the UI offers and recommends. An entry without one is not refused and moves the year all the same.
    - The item's `ATTRIBUTED_BY_10_DAY_RULE.details` gain `dueDateEvidence` (the entry's `evidenceReference`, or `null`), so a reviewer sees which due dates rest on a named document. The reference's `sourceReferences` stay as they are.
  - **Set `taxYear`** on the split's classification, either the booking year or the proposed year. This decides one split. The advance split needs its own classification.
  - **Confirming a classification without `taxYear` decides nothing** (decided by the owner on 2026-11-02, open question 2): only an explicit, confirmed tax-year decision or a recorded due date closes the proposal; a general confirmation of the classification does not.
- **Unchanged for Hausgeld:** a recorded `advanceDueDay` still never moves it (the period is guessed). The table's second row decides before condition 4 is read.
- **Unchanged for Loan interest:** `LOAN_SCHEDULE` is a recorded source. VC-X-40 changes how interest is allocated, not its year.

### The parameter, in place (the owner's decision of 2026-11-01)

| Rule | Parameter | Value |
|---|---|---|
| `DE_CASH_TIMING@1` | `dueDate` (new) | `{ recordedSources: ["RENTAL_CONTRACT_REFERENCE", "ECONOMIC_PLAN", "LOAN_SCHEDULE"], legalBasis: "§ 11 Abs. 1 S. 2, Abs. 2 S. 2 EStG", source: "Prüfbericht 2026-11-01, Frage 18 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)" }` |

- **What stays and what changes:** `windowDays` 10, `recurringCategories`, `title`, `legalBasis` and `effectiveFrom` 2000-01-01 are unchanged. The rule's `source` gains the change note "VC-X-39 in place: Prüfbericht 2026-11-01, Frage 18 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); owner decision 2026-11-01, api-design §58F".
- **Code:** `attributeTaxYear` reads `rule.parameters.dueDate.recordedSources`, never a constant.
  - `ECONOMIC_PLAN` is listed because a recorded `advanceDueDay` is a recorded due date. Hausgeld still does not move, because its period is guessed.
  - The type is `readonly string[]`, as `recurringCategories` is. `rules/` does not import `DueDateSource` from `cash-timing.ts`, which imports the rule.
  - A registry test asserts that every listed value is a `DueDateSource` and that `PERIOD_START` is not among them.
- **`GET /tax-rules`** shows the new parameter. That is the only visible change to a route besides the flag.
- **Pinned hash:** `frozen-rules.test.ts` gains `['DE_CASH_TIMING', 1, <the hash after the change>]`, with a comment naming question 18, the owner's decision and the hash before (`b7fa5cf1…87f8`, never pinned).
  - If §59D or §59F lands first, its pin of `DE_ANSCHAFFUNGSNAHE@1` sits beside this one. Neither change touches the other's rule.
  - From the documented go-live of the first productive installation on, a change of `DE_CASH_TIMING` is `@2`, and this literal is never updated again.
- **`DE_CATEGORY_DEFAULTS@1`, `DE_WEG_SPENDING@1`, `DE_82B_DISTRIBUTION@1`, `DE_ANSCHAFFUNGSNAHE@1`** and the AfA rules are not changed.

### The review (§58C, amended)

| Flag | Level |
|---|---|
| `PROPOSED_BY_10_DAY_RULE` (new; an item flag in the booking year and a year flag in the proposed year, decided 2026-11-02) | **open** until a current classification in `USER_CONFIRMED` or `ADVISOR_CONFIRMED` sets `taxYear` (`attribution.overridden: true`), whichever of the two years it names; then informative, at both places. A recorded due day removes the flag at both places, because the split is then attributed or stays in its booking year by a recorded date. Nothing else closes it. |
| `DUE_DATE_ASSUMED` | unchanged (open while no confirmed classification stands for the item). The flag now says only that the due date is not recorded: it no longer moves anything. |
| `ATTRIBUTED_BY_10_DAY_RULE`, `ECONOMIC_PERIOD_ASSUMED`, `NO_ECONOMIC_PERIOD` | unchanged |

- **`flagIsOpen`** (`tax-year-review.ts:51–56`) takes the item's `attribution.overridden` for the new code. A `NEEDS_REVIEW` classification with `taxYear` leaves it open, as for every confirmable flag.
- **Both years** (decided by the owner on 2026-11-02, open question 9): the open attribution is visible in both years it may belong to, and counted in one.
  - **The booking year** shows the split as an item, in its figures, with the open item flag. `review.open` counts it per item, as every item flag.
  - **The proposed year** does not list the split and does not count it (§58A's per-year list holds the splits whose tax year is Y). It carries the **year flag `PROPOSED_BY_10_DAY_RULE`**, open, `details: { items: [{ sourceId, bookingDate, bookingYear, proposedYear, amount }] }` sorted by `sourceId`. Its splits are those booked in the window at the proposed year's start whose proposal names that year; the view reads them in its snapshot with the windows it already reads for §58E's Part 1, so no second read range is added.
  - **No double counting:** the amount is in exactly one year's figures, the booking year's or the year a confirmed `taxYear` names. The other year shows it in the flag only.
  - **No unrestricted `final`:** while the proposal is open, neither year is `final`. Once a `taxYear` is confirmed or a due day recorded, the item counts in the decided year, the flag is informative (with `taxYear`) or gone (with a due day) at both places, and each year is judged by §58C's other conditions.
- **Owners:** the per-owner parts are unchanged, since the share date is the booking date (§58C). An assumed January rent now stays in its booking year, so it no longer carries `SHARE_DATE_OUTSIDE_TAX_YEAR` (informative).

### Texts for the user (German; proposals for the UI)

The UI texts live in `docs/development/ui-guide.md`, which this spec does not change. These are the proposals:

- `PROPOSED_BY_10_DAY_RULE`: „Für diese Miete ist keine Fälligkeit erfasst. Ohne nachgewiesene Fälligkeit bleibt das Zahlungsjahr {bookingYear} maßgeblich. Nach der Zehntageregel gehörte die Zahlung in {proposedYear}, wenn sie am {dueDate} fällig war. Bitte die Fälligkeit im Mietverhältnis erfassen oder das Steuerjahr festlegen.“
- `DUE_DATE_ASSUMED` (revised): „Keine Fälligkeit erfasst. Der {dueDate} dient nur als Vorschlag; das Steuerjahr folgt der Zahlung.“
- `PROPOSED_BY_10_DAY_RULE` as the proposed year's year flag: „{count} Mietzahlung(en) aus {bookingYear} könnten nach der Zehntageregel zu {proposedYear} gehören. Ohne nachgewiesene Fälligkeit zählen sie in {bookingYear}. Das Jahr ist nicht abschließend, bis die Fälligkeit erfasst oder das Steuerjahr festgelegt ist.“
- The due-day entry's evidence field: „Beleg der Fälligkeit (empfohlen)“, with the hint „z. B. Mietvertrag mit der Klausel zur Fälligkeit“.

### Effect on existing data, §58E, ACC7 and the stages

- **Existing data, no backfill** (decided by the owner on 2026-11-02, open question 6). Nothing is stored per split, so every assumed January rent paid in late December returns to its booking year on the first read after the deployment, flagged `PROPOSED_BY_10_DAY_RULE`.
  - **Classifications with `taxYear`** are unchanged: the override wins, and the flag is informative once confirmed.
  - **Confirmed classifications without `taxYear`** do not change the year. Under the old rule they closed `ATTRIBUTED_BY_10_DAY_RULE` on the moved year. Now they leave `PROPOSED_BY_10_DAY_RULE` open: the person confirmed a year that the rule no longer proposes as the tax year, so the year is shown again for a decision, never kept silently.
  - **No AuditRecord marks the deployment.** It is a change of the rule, not of an input, so §58E does not flag it. That is acceptable only because no productive installation exists: the Phase-7 freeze point is its documented go-live. After it, a change is `@2`, and the item names it as `RULE_SUPERSEDED` does today.
- **The `refundOfYear` bound** without `taxYear` follows the derived year (`classification-checks.ts:194–195`). For an assumed January rent paid in December that is now the booking year, so a `refundOfYear` of the following year is `422 REFUND_YEAR_OUT_OF_RANGE` without `taxYear`. The database guard (booking year + 1) is unchanged.
- **§58E (VC-X-28, specified, not implemented):** Part 1 computes "before" and "after" with the rule as it now stands. This changes which amendments flag a year:
  - **An amendment from no due day to a day 1–10** for a January term paid in late December now moves the rent from the booking year to January's year. Recorded after the end of a year it touches, it raises `ATTRIBUTION_INPUT_CHANGED` in that year, and in both years when it is recorded after both have ended. Under the old rule it moved nothing, because the assumption gave the same year. The reverse amendment moves the rent back and is flagged the same way.
  - **An amendment from a day 11–31 to no due day** no longer moves anything (booking year under both). Today it moves the rent forward and is flagged.
  - **A reconciliation confirmed late without a due day** (§58E open question 5) now moves nothing: `NO_ECONOMIC_PERIOD` before and `PROPOSED_BY_10_DAY_RULE` after both give the booking year. With a recorded day it moves and is flagged, as proposed there.
  - **The `CREATED` record of a reference.** From VC-X-39 on, creating a reference after the year end with a day 1–10 moves such a rent out of a closed year. **Decided by the owner on 2026-11-02 (open question 7):** §58E counts that record as a change (kind `RENT_DUE_DAYS_CREATED`, §58E Part 1), so the move is flagged like an amendment. Until VC-X-28 is implemented, the moved item carries `ATTRIBUTED_BY_10_DAY_RULE` (open until confirmed) and the closed year gets no year flag; VC-X-28 closes that gap.
  - **Fingerprints:** an acknowledgement covers `items` with `yearBefore`/`yearAfter`. If §58E is implemented before VC-X-39, a change whose years VC-X-39 alters gets another fingerprint and opens again, as §58E intends.
- **ACC7** (`phase-7-acceptance.e2e.test.ts`) has **no figure change**.
  - Its one rent in a window is December's, paid 2028-01-04 (`:327–336`), and its RentalContractReference records day 31 from the start of the tenancy (`:337–338`). The due date 2027-12-31 is recorded, so the rent still moves to 2027 with `ATTRIBUTED_BY_10_DAY_RULE` (`:580–585`).
  - The totals stay as they are, for example `einnahmen` 13,284.01 with `RENT` 10,800.00.
  - Its Hausgeld (the 15th) and interest (the 20th) lie outside every window.
  - **ACC8** books its rents on the 15th and is not touched either (`phase-8-acceptance.e2e.test.ts:93`). It stays unchanged: the decision on open question 8 names ACC7 only.
- **ACC7 gains a case without a due date and its explicit resolution** (decided by the owner on 2026-11-02, open question 8). It runs on a PropertyReference and Tenant of its own, without a RentalContractReference, so the figures ACC7 asserts today stay as they are; the step's amounts are asserted on their own, and a changed existing figure is a finding to explain, not to adjust:
  - a January rent paid on 29 December of a year Y stays in Y with `DUE_DATE_ASSUMED` and `PROPOSED_BY_10_DAY_RULE` open, Y + 1 carries the year flag, and neither year is `final` through it;
  - a general confirmation of the classification without `taxYear` leaves both open;
  - the explicit resolution, a confirmed classification with `taxYear` (or, in a variant, the Tenant's `rentDueDays` recorded with its `evidenceReference`), closes it, and the amount counts in exactly one year.
- **VC-X-45 and the AfA:** the tax-year view is not the AfA recording. No AfA component reads a rent's tax year. The only cash years §59B reads are those of capitalised sources (§58A), and §59E's interest keeps its schedule's year. So VC-X-39 changes no AfA figure, no `inputFingerprint`, no recorded version and no stage of VC-X-45. `DEPRECIATION_RECORDING_ENABLED` is not read. VC-X-39 is a prerequisite of the Phase-7 go-live, not of recording stage 1.

### Tests the implementation must have

- **Domain** (`cash-timing.test.ts`, replacing `:51–60`). Synthetic figures, window 2026/27:
  - **A January rent paid on 2026-12-29 without a due day** stays in 2026. Its flags are exactly `DUE_DATE_ASSUMED` and `PROPOSED_BY_10_DAY_RULE` (`dueDate` 2027-01-01, `dueDateSource` `PERIOD_START`, `proposedYear` 2027). Its `attribution` is `{ bookingYear: 2026, proposedYear: 2027, overridden: false }`.
  - **With `rentDueDays` day 1** it moves to 2027, `ATTRIBUTED_BY_10_DAY_RULE` alone with `dueDateSource` `RENTAL_CONTRACT_REFERENCE`. Day 3 does the same. Day 15 keeps 2026 without a flag.
  - **A term before the first entry** behaves as with no due day.
  - **The same split with `taxYear` 2027** goes to 2027 with `overridden: true`, and `PROPOSED_BY_10_DAY_RULE` stays in its flags. With `taxYear` 2026: 2026, `overridden: true`.
  - **A December rent paid on 2027-01-05, due on 1 December** (recorded day 1) stays in 2027 without a flag. Its due date lies outside the window. **Without a due day:** 2027, `DUE_DATE_ASSUMED` alone, no proposal.
  - **`RENT_OPERATING_COST_ADVANCE`** behaves as `RENT_BASE` in each case above.
  - **Non-recurring categories never move:** `MAINTENANCE` and `OTHER_INCOME` booked 2026-12-29 stay in 2026 without a flag, whatever the timing passed.
  - **Unchanged:** Hausgeld (`advanceDueDay` 1 and `null`) and interest, as today (`:105–180`).
  - **The parameter is read:**
    - a test registry whose copy of `@1` adds `PERIOD_START` to `recordedSources` moves the assumed rent again (`ATTRIBUTED_BY_10_DAY_RULE`);
    - a copy without `RENTAL_CONTRACT_REFERENCE` leaves the day-3 rent in 2026 with `PROPOSED_BY_10_DAY_RULE`;
    - a copy with `ECONOMIC_PLAN` removed changes nothing for Hausgeld.
- **Review** (`tax-year-view.test.ts`, beside `:772–785`): `PROPOSED_BY_10_DAY_RULE` is open on a `DEFAULT` item, open with a `USER_CONFIRMED` classification without `taxYear`, informative with `USER_CONFIRMED` or `ADVISOR_CONFIRMED` and `taxYear` (either year), and open with `NEEDS_REVIEW` and `taxYear`. A year with it open is not `final`, and `review.open` counts it per item.
- **Both years** (`tax-year-view.test.ts`, decided 2026-11-02): the January rent paid on 2026-12-29 without a due day counts in 2026's figures only; 2027 carries the year flag with the split's id and amount, does not count it, and is not `final`; with a confirmed `taxYear` 2027 the split counts in 2027 only and the flag is informative in both years; with day 3 recorded the flag is gone in both. Counter-check: the two years' `RENT` sum to the splits' sum (no double counting).
- **The evidence reference:** a `rentDueDays` entry with and without `evidenceReference` moves the year alike; `dueDateEvidence` names it or is `null`; its field errors (`400`: empty after trimming, over 500 characters); the reference's create and amend round-trip it.
- **ACC7:** the new step ("Effect on existing data").
- **§58E's history** (`tax-year-view.test.ts`, `ATTRIBUTION_INPUT_CHANGED`):
  - an amendment from `[]` to day 1, recorded 2029-02-01, of a January 2028 rent paid 2027-12-29 is flagged with `yearBefore` 2027 and `yearAfter` 2028 in both views;
  - the same recorded on 2027-12-30 raises nothing (31-December rule);
  - a reference **created** on 2029-02-01 with day 1 flags both years (`RENT_DUE_DAYS_CREATED`; with VC-X-28);
  - day 15 → `[]` raises nothing;
  - the existing day 3 → 15 tests stay unchanged.
- **Rule and pin:**
  - the registry test of the parameter;
  - `frozen-rules.test.ts` with the new pin. Its counter-check on a copy of the cash rule: `recordedSources` with `PERIOD_START` added changes the hash, and `effectiveTo` does not;
  - `GET /tax-rules` lists `dueDate`.
- **Repository** (`tax-year-repository.test.ts:63–80`): the assumed January rent is in 2026's list, not in 2027's, with both flags. After the reference with day 3 it is in 2027's list with `ATTRIBUTED_BY_10_DAY_RULE`.
- **End to end** (`tax-year.e2e.test.ts:222–261`): the example below, steps 1–3, through the routes. Step 2b goes through `POST /tax-classifications` with `taxYear` and is then read back. Realm isolation is unchanged.
- **Existing tests** that assert the move under the assumption (listed above) are rewritten to the new outcome. None is deleted, and none is weakened. The Hausgeld, interest and day-3/15/28 tests stay literally as they are.

### Counter-checks and mutations

**Counter-checks:**
- no year is moved on `PERIOD_START`;
- no proposal is lost: `attribution.proposedYear` and the flag are always present when 1–3 hold;
- no recorded due day is ignored;
- no Hausgeld is moved;
- no interest year changes;
- no non-recurring category is touched;
- no confirmation without `taxYear` closes the proposal;
- no year is `final` while a proposal into it or out of it is open, and no amount counts in two years;
- no ACC7 figure changes.

**Mutations** (each alone, restored byte for byte):
- `moves = true` for `PERIOD_START` again (condition 4 dropped): the domain test, the repository test and the e2e test turn red;
- condition 4 hard-coded (`dueDateSource !== 'PERIOD_START'`) instead of read from `recordedSources`: the parameter counter-check turns red;
- `PROPOSED_BY_10_DAY_RULE` not raised, or `proposedYear` set to the booking year: the domain test turns red;
- `PROPOSED_BY_10_DAY_RULE` put into `CONFIRMABLE` (closed by any confirmed classification): the review test turns red;
- the proposed year's year flag dropped, or the split's amount added to the proposed year's figures: the both-years test turns red;
- `periodGuessed` checked after condition 4, so Hausgeld with `ECONOMIC_PLAN` would move: the Hausgeld test turns red;
- `RENT_OPERATING_COST_ADVANCE` left on the old path: the advance case turns red;
- `attributionChanges` computing "before" with a fixed `PERIOD_START` move: the §58E case turns red;
- the pinned literal not updated, or the parameter left out of the rule: `frozen-rules.test.ts` turns red.

### Example (synthetic)

One flat P, one owner A (`"1/1"`), one Tenant T. Rent 850.00 (`RENT_BASE`) and advance 150.00 (`RENT_OPERATING_COST_ADVANCE`), one Transaction per month, each matched to its term (`CONFIRMED` reconciliation). The rents of January to November 2026 are paid on the 15th. Window 2026-12-22 to 2027-01-10. Read on 2027-02-01.

| Transaction | Booked | Term | Before VC-X-39 (no reference) | §58F (no reference) |
|---|---|---|---|---|
| R-Jan…R-Nov | the 15th of each month 2026 | January–November 2026 | 2026, no flag (outside the windows) | the same |
| R1 | 2026-12-29 | January 2027 | **2027**, `DUE_DATE_ASSUMED`, `ATTRIBUTED_BY_10_DAY_RULE` | **2026**, `DUE_DATE_ASSUMED`, `PROPOSED_BY_10_DAY_RULE` (`proposedYear` 2027) |
| R2 | 2027-01-04 | December 2026 | 2027, `DUE_DATE_ASSUMED` (1 December is outside the window) | the same |
| M | 2026-12-30, `MAINTENANCE` 300.00 | – | 2026, no flag | the same |

**1. Without a reference.**

| 2026 view | Before VC-X-39 | §58F |
|---|---|---|
| `RENT` | 11 × 850.00 = **9,350.00** | 9,350.00 + 850.00 = **10,200.00** |
| `OPERATING_COST_ADVANCES` | 11 × 150.00 = **1,650.00** | **1,800.00** |
| `review.open`, 10-day flags | none | `DUE_DATE_ASSUMED` 2, `PROPOSED_BY_10_DAY_RULE` 2 (R1's two splits) |

- **The 2027 view** holds R1 and R2 before VC-X-39 (`RENT` 1,700.00, advances 300.00), and R2 alone under §58F (850.00 and 150.00). 2027 counts `DUE_DATE_ASSUMED` 4 and `ATTRIBUTED_BY_10_DAY_RULE` 2 before VC-X-39, and `DUE_DATE_ASSUMED` 2 (R2's splits) under §58F. Under §58F 2027 also carries the year flag `PROPOSED_BY_10_DAY_RULE` naming R1's two splits (850.00 and 150.00, not in its figures), so neither 2026 nor 2027 is `final` (decided 2026-11-02).
- **The 10-day items of 2026 under §58F:** R1 counts in 2026, the year it was paid, as the report requires without a proven due date. Before VC-X-39, 2026 showed no open 10-day flag at all.

**2. The person decides.**
- **(a) Records `rentDueDays` `[{ validFrom: 2026-01-01, day: 3 }]`** (created on 2026-12-30, before the year end):
  - R1 is due on 2027-01-03, in the window, so it goes to **2027** with `ATTRIBUTED_BY_10_DAY_RULE` (`dueDateSource` `RENTAL_CONTRACT_REFERENCE`).
  - R2 is due on 2026-12-03, outside the window, so it stays in 2027 with no flag.
  - 2026: `RENT` 9,350.00, advances 1,650.00, the same totals as before VC-X-39, now on a recorded date. 2027: `RENT` 1,700.00, advances 300.00.
- **(b) Without a reference, classifies R1's `RENT_BASE` split** as `RENT`/`INCOME` with `taxYear` 2027 (`USER_CONFIRMED`):
  - that split goes to 2027 (`overridden: true`), and its `PROPOSED_BY_10_DAY_RULE` becomes informative;
  - R1's advance split stays in 2026 with the flag open;
  - 2026: `RENT` 9,350.00, advances 1,800.00. 2027: `RENT` 1,700.00, advances 150.00.

**3. Day 28 instead** (`[{ validFrom: 2026-01-01, day: 28 }]`):
- R2 is due on 2026-12-28, in the window, and paid on 2027-01-04. It moves back to **2026** with `ATTRIBUTED_BY_10_DAY_RULE`.
- R1 is due on 2027-01-28, outside the window. It stays in **2026** with no flag.
- 2026: `RENT` 9,350.00 + 850.00 (R1) + 850.00 (R2) = **11,050.00**, advances 1,650.00 + 150.00 + 150.00 = **1,950.00**. 2027: `RENT` 0.00 from these Transactions.
- That is the law's outcome for a lease due on the 28th. The assumption (1st) could never reach it.

**4. §58E, with the amendment recorded after the year end.** The reference was created on 2026-12-30 with `[]` and amended to day 3 on 2027-03-01:
- under §58F, before `[]` gives R1 2026, and after day 3 gives 2027;
- `ATTRIBUTION_INPUT_CHANGED` appears in 2026's view with `items: [{ R1 rent, 2026 → 2027 }, { R1 advance, 2026 → 2027 }]`. 2027's view does not: the amendment was recorded on 2027-03-01, within 2027, so the 31-December rule keeps it out of that year;
- under the old rule both lists gave 2027, so nothing was flagged;
- **created instead of amended** (decided 2026-11-02): with the reference created only on 2027-03-01, directly with day 3, `RENT_DUE_DAYS_CREATED` flags 2026 with the same items, and 2027 again not.

M stays in 2026 in every step.

### Not in VC-X-39 (pointers)

- **Loan interest by periods of use:** VC-X-40 (question 22). The interest's tax year by its schedule's payment date is unchanged here.
- **Hausgeld:** already never moved on a guess (§58A). Maintenance paid from the Hausgeld in the 15 % check is VC-X-27, a separate matter.
- **Acknowledging a change:** VC-X-28 (§58E). This section only says what its Part 1 computes under the amended rule, and that a reference's `CREATED` counts (decided 2026-11-02, open question 7).
- **The due day from MRE:** MRE's lease has no due day (§58A). An import or a link of `rentalContractReferenceId` on splits is a later item.
- **A rent split of several terms** (`SEVERAL_TERMS`) or without a reconciliation (`NO_ECONOMIC_PERIOD`): unchanged, booking year.
- **The AfA, recording and VC-X-45's stages:** not affected (above).
- **Docs to align at implementation:**
  - `invariant-suite.md` (the cash-timing rows, `:815`);
  - `phase-7-plan.md` P7-D3 ("the start of the period serves as the due date");
  - `beratungsfragen.md` §3 ("Was die Software tut");
  - the report's gap row 18 (as a Nachtrag);
  - `ui-guide.md` for the texts.

### Open questions for review

1. **A new flag, or a new meaning for an existing one.** **Proposal:** a new item flag `PROPOSED_BY_10_DAY_RULE` (with `proposedYear`) beside `DUE_DATE_ASSUMED`, parallel to `ATTRIBUTED_BY_10_DAY_RULE`. A client then sees "proposed, not applied" by its code, and `DUE_DATE_ASSUMED` keeps one meaning for rent and Hausgeld. **Alternative:** no new code. `DUE_DATE_ASSUMED.details` would gain `proposedYear` (`null` where nothing would move), with fewer codes but one code at two levels of urgency. Reusing `ECONOMIC_PERIOD_ASSUMED` is not proposed: the rent's period is known. **Decided by the owner on 2026-11-02: the proposal.** Without a recorded due date no automatic shift of the year; the proposal is shown separately as `PROPOSED_BY_10_DAY_RULE`.
2. **What closes the proposal.** **Proposal:** only a confirmed classification that sets `taxYear` (either year), or a recorded due day. The owner's words name exactly these two, and a create defaults to `USER_CONFIRMED`, so "any confirmed classification" would close it as a side effect of classifying the treatment. **Alternative:** as `ECONOMIC_PERIOD_ASSUMED`, any confirmed classification closes it (the booking year is then the accepted year). Fewer open items, but a classification made for another reason would decide the year. **Decided by the owner on 2026-11-02: the proposal.** Only an explicit, confirmed tax-year decision (`taxYear` on a confirmed classification) or a recorded due date closes the proposal; a general confirmation of the classification does not.
3. **What counts as a proven due date.** **Proposal:** a recorded `rentDueDays` entry covering the term. The person states it from the lease, and the reference's `sourceReferences` can name the lease. **Alternative:** the reference must carry at least one `sourceReference` (or a review state) before its due day moves a year, which needs a new field or rule for the reference and leaves existing references without evidence unproven. **Decided by the owner on 2026-11-02: the proposal, with an evidence reference made possible and recommended.** A recorded `rentDueDays` entry suffices technically as the person's statement; the entry gains the optional `evidenceReference`, which the UI recommends and the attribution names (`dueDateEvidence`). It is not required.
4. **A December rent paid late without a due day.** **Proposal:** no proposal. Its assumed due date (the 1st) lies outside the window, so the rule has nothing to propose. `DUE_DATE_ASSUMED` alone shows that a recorded day 22–31 could move it back. **Alternative:** propose the economic year whenever the term and the payment straddle the year end (`PROPOSED_BY_10_DAY_RULE` with `dueDate: null`), so both directions are shown alike. This would hold more years open on a guess about the lease. **Decided by the owner on 2026-11-02: the proposal.** A December rent without a due date is never moved back on an assumed due date.
5. **The rule's shape.** **Proposal:** the parameter `dueDate.recordedSources` in place in `@1`, the hash pinned for the first time, the change note in `source`. The judgement is the rule's (AGENTS.md §16), and the hash changes visibly. **Alternative:** a code change only, with the note in `source`. The hash still changes, but the parameter list shows nothing of the condition, and a test registry cannot restore the old reading. **Decided by the owner on 2026-11-02: the proposal.** The parameter and the pinned hash are updated explicitly.
6. **Existing data: no backfill.** **Proposal:** none. Assumed rents return to their booking year on read, and confirmed classifications without `taxYear` show the open proposal again. This is acceptable because no productive installation exists (the Phase-7 freeze point is its go-live), and DE writes no classification (ADR-006, P7-D8). **Alternative:** a one-off migration writing `taxYear` = the previously moved year into confirmed classifications without one. DE would then write tax statements on the person's behalf, which the principle forbids. **Decided by the owner on 2026-11-02: the proposal.** No backfill.
7. **§58E: a reference's `CREATED` record as a change.** **Proposal:** in VC-X-28 (an amendment of §58E's Part 1, not done here), the `CREATED` record counts as a change against the empty list, as kind `RENT_DUE_DAYS_AMENDED` or a new `RENT_DUE_DAYS_CREATED`. From VC-X-39 on, recording a day 1–10 after the year end moves a January rent paid in December out of a closed year, whether by a create or an amend. **Alternative:** leave `CREATED` out as today. The moved item still carries `ATTRIBUTED_BY_10_DAY_RULE` (open until confirmed), but the closed year gets no year flag. **Decided by the owner on 2026-11-02: the proposal.** `CREATED` counts as a change in §58E, as the kind `RENT_DUE_DAYS_CREATED` (§58E Part 1 and its open question 9); it is implemented with VC-X-28.
8. **ACC7 and ACC8.** **Proposal:** unchanged. Their window rent has a recorded due day, so no figure moves, and `tax-year.e2e.test.ts` carries the example above. **Alternative:** ACC7 gains a step for a January rent paid in December without a reference (on a second Tenant, so the existing totals stay), showing the proposal and its decision in the phase's acceptance test. **Decided by the owner on 2026-11-02: the alternative for ACC7.** ACC7 gains a case without a due date and its explicit resolution ("Effect on existing data"). ACC8 is not named by the decision and stays unchanged as proposed.
9. **The proposed year's view.** **Proposal:** the proposal is shown on the item in its booking year only. The proposed year neither lists it nor is held open by it, as for Hausgeld's `ECONOMIC_PERIOD_ASSUMED` today. **Alternative:** the proposed year carries a year flag `PROPOSED_ITEMS_ELSEWHERE` naming the splits that may belong to it, so a person reviewing only that year sees them too. This would be a new year flag and a second read range. **Decided by the owner on 2026-11-02, replacing the proposal:** the open attribution is visible in both potentially affected years, without double counting, and neither year is unrestrictedly `final`. The proposed year carries `PROPOSED_BY_10_DAY_RULE` as a year flag (one code at both places, not the alternative's `PROPOSED_ITEMS_ELSEWHERE`), read from the windows the view already reads, so no second read range is added ("The review").

**Still open (owner):** whether ACC8 should gain a step as well (it stays unchanged, as proposed; the decision names ACC7 only). The UI texts above are proposals for `ui-guide.md`, which this section does not change (VC-X-47).

### As implemented (VC-X-39)

Implemented with the owner's decisions of 2026-11-02 (recorded above, PR #235), with these deviations and readings (the conservative one wherever the text left a choice; those needing the owner are listed in the PR as questions):

1. **Migration 0057** (the number for a merge after VC-X-41 Part 1's 0056, as the status above says; the order is fixed (owner review on #237): VC-X-41 Part 1 is PR #238 with 0056 and merges first, so this PR merges after #238 (VC-X-41 Part 1, 0056) and keeps 0057): only the optional `evidenceReference` of a `rentDueDays` entry. `rental_contract_reference_due_days_valid` (0046) is replaced in place: an entry may carry a third key `evidenceReference`, a JSON string of 1–500 characters without leading or trailing space, tab or line break; every other rule of 0046 is unchanged, so every stored list stays valid. `down` refuses while an entry names its evidence and restores 0046's function otherwise. Kysely's Migrator refuses a name sorting before an applied one, so this PR merges after #238 (VC-X-41 Part 1, 0056) (no productive installation exists).
2. **The code.** The rule (`rules/de-cash-timing.ts`): the parameter `dueDate` `{ recordedSources: ["RENTAL_CONTRACT_REFERENCE", "ECONOMIC_PLAN", "LOAN_SCHEDULE"], legalBasis, source }` as specified, and the change note in `source` citing question 18 („mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01“) and the owner's decisions of 2026-11-01 and 2026-11-02. Condition 4 in `attributeTaxYear` (`cash-timing.ts`), read from `recordedSources`, after the guessed period (so Hausgeld never moves). The proposal's levels and the year flag's splits in `ten-day-proposal.ts` (`proposalIsOpen`, `proposedSplits`, `yearProposalIsOpen`), used by `flagIsOpen`/`reviewOf` (`tax-year-review.ts`) and `buildTaxYearView`; the splits are taken from `yearItems`' own read (the windows around the year it already reads), so no second read range is added. `DE_CATEGORY_DEFAULTS@1`, the other Phase-7 rules and the AfA rules are unchanged; recording stays disabled.
3. **Pinned hash.** `DE_CASH_TIMING@1` is pinned in `frozen-rules.test.ts` for the first time: `dab6ce4e53383d47c0505dee9988316075c9c25cc2bb28abfb2ff75b292241cf`. The counter-check rebuilds the rule as it was before (no `dueDate`, the old `source`) and asserts the never pinned `b7fa5cf1…87f8`; `recordedSources` with `PERIOD_START` added changes the hash, `effectiveTo` does not. No backfill: nothing is stored per split, and no AuditRecord marks the deployment.
4. **The year flag** has the item flag's code, `PROPOSED_BY_10_DAY_RULE`, as #235 decides. Its `details` are `{ count, items: [{ sourceId, bookingDate, bookingYear, proposedYear, amount, countedInYear, open }] }`, sorted by `sourceId`: `count`, `countedInYear` and `open` are additions (`amount` is the split's, for information; it counts only in `countedInYear`). Reading of "the proposed year": the flag is shown in whichever of the two years (booking year, proposed year) the split is **not** counted in. Without a decision that is the proposed year; with a `taxYear` naming the proposed year it is the booking year; with an unconfirmed (`NEEDS_REVIEW`) `taxYear` either. Its level: open while one of its splits is open (`open` per split, by `proposalIsOpen`), informative once each is decided by a confirmed `taxYear` ("informative at both places"); with a recorded due day the split leaves it ("gone at both places"). `review.open` counts the year flag once and the item flags per item, under the same code. **Confirmed by the owner on 2026-11-02, second round** (237-2: informative after a confirmed `taxYear`, it stays; 237-3: with the amount, never summed).
5. **Both levels.** The year flag is shown in the property's and in each owner's view alike, not narrowed to the owner's part in the split (the conservative reading: it holds every owner's year open while the split's year is undecided). **Decided by the owner on 2026-11-02, second round (237-1):** the year flag stays unfiltered, as every year flag (§58C); the item flag only for owners with a part in the split. The item flag already follows the item, which the owner's view lists only where the owner has a part; the owner level of the item flag is not yet tested on its own (to implement: VC-X-39 follow-up, below). The §55 list (`GET …/tax-meanings?year=`) is unchanged: it carries item flags only.
6. **`dueDateEvidence`** is a key of every `ATTRIBUTED_BY_10_DAY_RULE.details`: the entry's `evidenceReference` for `RENTAL_CONTRACT_REFERENCE`, else `null` (also for `LOAN_SCHEDULE`). `PROPOSED_BY_10_DAY_RULE.details` are exactly the specified keys.
7. **The evidence reference on the API.** `rentDueDays[].evidenceReference` on create and amend is trimmed, 1–500 characters (`400` at `rentDueDays.<i>.evidenceReference`); `null` is the same as omitted, and the read answers `null` for an entry without one. An amend changing only an evidence is a change of `rentDueDays` (`changedFields: ["rentDueDays"]`, version + 1) whose AuditRecord carries `changedEvidence` (`[{ validFrom, from, to }]`) and no `changedEntries`, so it is history but no attribution input (§58C reads `changedEntries`; only a day moves a year). The idempotency fingerprint of a create includes the evidence. **Confirmed by the owner on 2026-11-02, second round (237-4):** it stays visible in the RentalContractReference's AuditRecord only, not in the attribution history, and VC-X-28 (§58E) does not count it.
8. **`evidenceRecommended`** (an addition): the RentalContractReference's read answers `evidenceRecommended: true` while one of its entries names no `evidenceReference` (`false` for an empty list), so a client can recommend the evidence ("ermöglichen und empfehlen"). It never refuses anything and changes no year.
9. **§58E is not implemented here.** `attributionChanges` computes before and after under the amended rule (tested: `[]` → day 1 recorded after both years flags both, 2027 → 2028; recorded on 30 December nothing; day 15 → `[]` nothing). The `CREATED` record stays the base of the history as before; the decided kind `RENT_DUE_DAYS_CREATED` is VC-X-28's. Nothing forecloses it: the view already reads each reference's `CREATED` record and its list, so VC-X-28 compares that list against "no reference" (`PERIOD_START`) with the same `attributeTaxYear`.
10. **ACC7's step** (`phase-7-acceptance-ten-day.test-support.ts`, called from `phase-7-acceptance.e2e.test.ts` after its own figures and before Realm isolation) runs on a PropertyReference and Tenant of its own, as #235 decides, so every figure ACC7 asserted before is unchanged: a January 2028 rent of 700.00 and its advance of 100.00 paid on 2027-12-29 without a due date count in 2027 with the open item flags, 2028 carries the year flag (both splits, amounts unsummed); a confirmation without `taxYear` leaves both open; then both resolutions in turn: the base rent's confirmed `taxYear` 2028, and the Tenant's `rentDueDays` day 3 with its `evidenceReference` (created without, then amended; the AuditRecords checked) for the advance. At every step the two years together hold exactly 800.00, and afterwards both splits count in 2028 with `ATTRIBUTED_BY_10_DAY_RULE` and no proposal is left in either year.
11. **Existing tests rewritten to the new outcome** (none deleted or weakened): `cash-timing.test.ts` (the January rent), `tax-year-repository.test.ts` (the January rent and the lists across the year-end; the interest flag's `dueDateEvidence`), `tax-year.e2e.test.ts` (step 1), and `tax-year-view-repository.test.ts`, which the list above did not name: its fixture's January rent without a reference now counts in 2026, so 2027's figures are `einnahmen` 940.00 and result −2,060.00 (rule counts 6), and 2027 carries the year flag with it; the 2026 view lists it with both item flags.
12. **The docs aligned here** (the alignment list above, owner review on #237): `invariant-suite.md` §42 (the due-date row no longer shifts on `PERIOD_START`; new rows for condition 4, the closing of the proposal, both years counted once, the evidence, the pinned hash and the history, each with this PR's test names), `phase-7-plan.md` P7-D3 (no recorded due day: only proposed, never moved; the flag list), `beratungsfragen.md` §3 („Was die Software tut“, and „Umgesetzt“ after the answer) and the report's Nachtrag to row 18 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). **Not changed:** `ui-guide.md` has no section of the tax-year view and no flag texts, so it describes no old behaviour; the texts above go into it with that section, as backlog item VC-X-47.
13. **The owner's decisions of 2026-11-02 on #237's questions** (Entscheidung des Projektinhabers, 2026-11-02), each already the behaviour of the code, pinned by tests (the VC-X-39 follow-up below; no production code changed, since the test found no item flag shown to an owner without a part): **237-1** („Posten-Hinweis nur bei beteiligten Eigentümern; der Jahres-Hinweis bleibt wie alle Jahresflags ungefiltert.“): the item flag is in an owner's view only on the items that owner has a part in, since an owner's view lists only those (§58C, a part on the item's share date); the year flag stays as in 5, unfiltered, with each split's whole `amount`. Tested in `tax-year-ten-day-owner.test.ts` on two January rents paid on 2026-12-23 and 2026-12-29 around an owner change on 2026-12-28 (Anna 3/4 throughout, Ben 1/4 until 2026-12-27, Clara 1/4 from 2026-12-28): in 2026 each owner's view lists the item flag only on the splits that owner has a part in, with that owner's share (Anna both, Ben the early one, Clara the late one); in 2027 the year flag is the same at the property and at every owner, naming the split an owner has no part in; Ben, without a part or an Ownership in 2027, is `NOT_AN_OWNER_IN_YEAR` as before. **237-2** („bleibt, informativ“): after a confirmed `taxYear` the split stays in the other year's flag, informative, at every level (tested there too). **237-3** („ja, mit Betrag“; „ohne Betrag“ meant „nie summiert“): the year flag keeps each split's `amount` and never sums it, at the owner level the split's whole amount, not the owner's part (**confirmed by the owner on 2026-11-02, third round, decision 4:** „Jahres-Hinweis mit ganzem Betrag: bestätigt, weil der Jahres-Hinweis auf Objektebene liegt.“; the item flag's owner share: VC-X-39 follow-up 2, below). **237-4** („nein“): an amend of an `evidenceReference` alone moves no year and is not in the attribution history (`ATTRIBUTION_INPUT_CHANGED`); it stays visible in the RentalContractReference's AuditRecord (`changedEvidence`, 7; tested in ACC7's step and in `ten-day-proposal.test.ts`).
14. **Decision 4 of the third round** (Entscheidung des Projektinhabers, 2026-11-02: „Jahres-Hinweis mit ganzem Betrag: bestätigt, weil der Jahres-Hinweis auf Objektebene liegt. Der Posten-Hinweis in der Eigentümersicht trägt zusätzlich den Anteil des Eigentümers, wie jeder Posten dort `share.amount` trägt.“), already the behaviour of the code, pinned by tests (VC-X-39 follow-up 2, "Decision of 2026-11-02, third round: what follows" below; no production code changed, since the test found the item's `share.amount` already there): in an owner's view the item that carries the item flag `PROPOSED_BY_10_DAY_RULE` keeps the split's whole `amount` and carries the owner's `share` (`ownershipId`, `share`, `amount`; `lineAmount` equal to `share.amount`), as every item there; the flag's own `details` are the specified keys of 6 and the same at every level (the share sits on the item, not in the flag). The year flag names each split's whole `amount` at the property and at every owner, never the owner's share. Tested in `tax-year-ten-day-owner.test.ts` with the fixture of 13: in 2026 Anna 675.00 of 900.00 on both splits, Ben 225.00 on the early one only, Clara 225.00 on the late one only (the owner change), the owners' shares of each split summing to 900.00; in 2027 the year flag 900.00 per split at the property, Anna and Clara; after a confirmed `taxYear` 2027 for the late split its item in 2027 carries Anna's 675.00 and Clara's 225.00, and the year flag of 2026 its 900.00 at the property, Anna and Ben. No AuditRecord is written by the reads; another Realm's read sees no PropertyReference (`404`). Mutations (each alone, red): the item's `share.amount` replaced by the split's whole amount; the item's `share` dropped at the owner level; the year flag's `amount` replaced by the owner's part at the owner level; the owner's share folded into the flag's `details`; the share date moved to the year's end (the owner change); the item flag copied to an owner without a part (237-1's mutation, kept).

### Decisions of 2026-11-02, second round: what follows (VC-X-39 follow-up)

The four answers confirm "As implemented (VC-X-39)" 4, 5 (for the year flag) and 7 (above). What remains to implement is a test, not a change of behaviour, unless the test finds one:
- **237-1, the item flag at the owner level:** a test of the owner's view with two owners, one of them without a part in the split (an owner change before the booking date): the owner with a part sees the item with `PROPOSED_BY_10_DAY_RULE` (and `DUE_DATE_ASSUMED`); the other neither the item nor its item flag; both see the year flag in the proposed year, unfiltered, with the same `details`; `review.open` of each owner counts accordingly. Where the code shows an item flag to an owner without a part, the follow-up narrows it. **Mutation:** the item flag copied to every owner's view turns the test red.
- **237-2, 237-3, 237-4:** no change; the existing tests stand (the informative year flag after a confirmed `taxYear`; `amount` in the year flag never summed; an evidence-only amend with `changedEvidence` and no `changedEntries`, not an attribution input).
- **§58E (VC-X-28):** an evidence-only amend is not a change of Part 1 (recorded there); VC-X-28's tests include it.

### Decision of 2026-11-02, third round: what follows (VC-X-39 follow-up 2)

Decision 4 (Entscheidung des Projektinhabers, 2026-11-02) confirms "As implemented (VC-X-39)" 13 for the year flag and adds one statement for the item flag. What follows is a test, not a change of behaviour, unless the test finds one; nothing here changes code:
- **The year flag, whole amount:** `PROPOSED_BY_10_DAY_RULE` as a year flag lies at the property level; at the property and in every owner's view its `details.items[].amount` is the split's whole amount, the same `details` at every level, never the owner's part and never summed (unchanged; 237-3).
- **The item flag, with the owner's share:** in an owner's view the item that carries `PROPOSED_BY_10_DAY_RULE` also carries that owner's part as `share.amount`, as every item of the owner's view does (§58C's per-item parts on the item's share date). The reading taken here: the share is the item's `share`, not a new key of the flag's `details`, which stay exactly the specified keys ("As implemented" 6). Where the test finds the item without its `share.amount`, the follow-up adds it.

**Tests the follow-up must have** (extending `tax-year-ten-day-owner.test.ts`, the fixture of "As implemented" 13: Anna 3/4 throughout, Ben 1/4 until 2026-12-27, Clara 1/4 from 2026-12-28): in 2026 each owner's item with `PROPOSED_BY_10_DAY_RULE` carries `share.amount` equal to that owner's part of the split (Anna 3/4 of each, Ben 1/4 of the early one, Clara 1/4 of the late one), and the owners' `share.amount`s of a split sum to its amount; in 2027 the year flag's `items[].amount` is the split's whole amount at the property and at Anna and Clara, equal `details` at every level; the property's and each owner's money sums unchanged; no AuditRecord written by the reads; another Realm's owner view `404`. **Mutations** (each alone): the year flag's `amount` replaced by the owner's part at the owner level; the item's `share.amount` replaced by the split's whole amount; the item flag copied to an owner without a part (237-1's mutation, kept).

---

# 58G. Backdated Allocation Sets in the Tax-Year View (VC-X-48, spec)

**Status:** implemented (VC-X-48, migration 0063; "As implemented (VC-X-48)" at the end of this section). **Open questions 1–6 decided by the owner on 2026-11-03** (chat; "Decided by the owner on 2026-11-03 (chat)" under "Open questions (decided)" at the end of this section): each as proposed (the code `PROPERTY_PART_CHANGED`; §58E's routes and `tax_year_acknowledgement` row with a second item table and a shape guard; every step that changes P's summed part flagged, `NOT_ATTRIBUTED` ↔ `NONE` not; the optional `kind` with `409 CHANGE_AMBIGUOUS`; VC-X-48 first with its own migration, VC-X-49 after it with its own; VC-X-48's own e2e test, ACC7 and ACC8 unchanged). Backlog VC-X-48, created by the owner's decision on §58E open question 4 („Rückdatierte Allocation-Sets: eigene Backlog-Zeile, nicht in VC-X-28. Sie verschieben den Anteil, nicht das Jahr, und brächten eine zweite Form in den Flag-Eintrag. VC-X-28 bleibt „was das Jahr verschiebt“.“; Entscheidung des Projektinhabers, 2026-11-01). **Migration: the next free number at implementation** (0060 is VC-X-28's, 0061 VC-X-41 Part 2's; Kysely's Migrator refuses a migration whose name sorts before one already applied, so the number is fixed only by the merge order). Productive AfA recording stays disabled; nothing here touches it. It amends §58D (open question 3, "How the code's reality shapes", decision 1) and §58E (the acknowledgement's routes, tables and item shape, additively). `ATTRIBUTION_INPUT_CHANGED`, its kinds and its item shape are **unchanged**: VC-X-28 stays "what moves the year". Placement, signs, the per-owner arithmetic, the attribution of Loan interest (§58D decisions 1–7), § 82b, VC-8-05's AfA and the rule for `final` are unchanged.

**Why a section of its own, after §58F:** VC-X-48 is a backlog item of its own (the owner's decision above). §58D and §58E keep their statements and point here.

**What it is about.** §41.3 lets a Loan's allocation set be appended with a `validFrom` in the past (it only has to lie after the last `VALID` set's) and lets the last set be voided, which extends the previous one, or leaves the Loan unallocated from the voided set's `validFrom` when there is none. Both corrections re-attribute interest already booked in the period they cover (§58D "How the code's reality shapes", decision 1: the set **as now recorded** on the booking date). They move a split's **property part** between the views of the PropertyReferences of the two sets, never its tax year (§58D decision 4: the year follows §58A, whatever the allocation). Today this happens silently: a year that was `final` and possibly filed shows other Loan interest figures afterwards, with no flag. VC-X-48 makes such a change visible as a flag of its own shape, `partBefore`/`partAfter` with the year unchanged, and lets a person acknowledge it with §58E's mechanism.

DE still writes no cash, no split, no classification and no allocation (ADR-006, P7-D8). The view stays a read that stores nothing. The acknowledgement command writes only its migration's tables and AuditRecords.

### As the code stands (main, after VC-X-28)

- **The sets in the view:** `allocatedLoanInterest` (`infrastructure/postgres/tax-year-reads.ts`) reads the candidate Loans (a `VALID` set names the PropertyReference), their counting `LOAN_INTEREST` splits of `year` and, by `setsOfLoans`, every set of those Loans (`VALID` and `VOID`) with `validUntil` over the `VALID` ones. `loanInterestOf` (`domains/taxation/tax-year-loan-interest.ts`) takes the set covering each booking date (`setOn`) as recorded now and distributes the split by `distribute`. Nothing reads the sets' AuditRecords.
- **The AuditRecords exist:** `loan-allocation-repository.ts` writes `CREATED` (basis, `validFrom`, every entry) and `VOIDED` (the reason) on the entity `LoanAllocationSet`, in the transaction that writes the set.
- **VC-X-28's history** (`attribution-history.ts`, `attribution-reads.ts`) replays `LoanTerms`, `RentPaymentReconciliation` and `RentalContractReference` records only, and its candidates are the splits in the windows at `year`'s edges, since only there can a year move. `ChangeItem` is `{ sourceId, yearBefore, yearAfter }`; migration 0060's `tax_year_acknowledgement_item` has `CHECK (year_before <> year_after)` and `change_kind` / `change_entity_type` CHECKs listing exactly VC-X-28's six kinds and three entity types (`tax_year_acknowledgement_kind_entity` binds them).
- **The flag of the price key** (`LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`, §58E Part 3) is per set and is not a change flag: a backdated multi-entry `PURCHASE_PRICE` set raises it on its items (open until confirmed), a backdated `MANUAL` set raises nothing.

### Routes

**No new route.** The acknowledgement routes of §58E serve both flags:

```text
POST /api/v1/property-references/{id}/tax-years/{year}/acknowledgements                                (§58E; VC-X-48: the part kinds, the optional `kind`)
GET  /api/v1/property-references/{id}/tax-years/{year}/acknowledgements[?status=]                      (§58E; VC-X-48: `change.items` of the part shape)
POST /api/v1/property-references/{id}/tax-years/{year}/acknowledgements/{acknowledgementId}/withdraw   (§58E, unchanged)
```

`GET /api/v1/property-references/{id}/tax-years/{year}` (§58C) gains the year and item flag `PROPERTY_PART_CHANGED` (below), additively. Whether a part change takes these routes and the existing table, or its own, is open question 2.

### The model: a part change

**One rule, the year rule's sibling.** A *part change* is one AuditRecord of an input of the attribution to PropertyReferences. For each candidate item, P's **part** of it is computed twice, with the input as it stood just **before** and just **after** that record, everything else as read now (§58E Part 1, "each change is judged alone"). The year `year` of P is flagged when

1. the item's tax year (§58A, derived now; it is the same on both sides) is `year`;
2. P's part differs between the two sides (below: the state or the amount);
3. the record's `occurred_at` lies after 31 December of `year` (Europe/Berlin; §58E's 31-December rule, `recordedAfter`).

**P's part of an item** is one of three states, with an amount:

| State | When (§58D's three cases, seen from P) | `part` |
|---|---|---|
| `ATTRIBUTED` | a usable set covers the booking date and has an entry for P (**since VC-X-40, §58L:** usable sets cover every day of the split's interest period and P has a weight) | P's part by `distribute` (non-negative Money, as `loanAllocation.propertyPart`; since VC-X-40 one `distribute` over the period's weights, the view's own function) |
| `NOT_ATTRIBUTED` | no usable set covers the booking date, and P is among the `VALID` sets' PropertyReferences of that side (`candidates`) | `null` (listed in `notAttributed`, never summed) |
| `NONE` | a usable set covers the booking date without an entry for P, or no `VALID` set of that side names P | `null` (nothing in P's view) |

- **"Differs"** means: the states differ, or both are `ATTRIBUTED` and the amounts differ. **Proposal:** a step between `NOT_ATTRIBUTED` and `NONE` is not a part change (no figure of P moves; the not attributed side held the year open with `LOAN_INTEREST_NOT_ATTRIBUTED` anyway), and a step between `NOT_ATTRIBUTED` and `ATTRIBUTED` is one (open question 3).
- **A set with the same share for P** can still change P's part by a cent (`distribute`'s remainder goes over the whole set). That is a part change: the figure moved.
- **The owners' parts** follow P's part (§58D step 4); they are not compared separately. The flag is the property's, shown unfiltered at the owner level, as `ATTRIBUTION_INPUT_CHANGED` is (§58E open question 3, decided).

**The kinds** (open question 1 for the code's name):

| `kind` | AuditRecords read | Candidate items | The input before / after |
|---|---|---|---|
| `LOAN_ALLOCATION_SET_ADDED` | `LoanAllocationSet` `CREATED` | the counting `LOAN_INTEREST` splits with a `loanId` of a Loan **any** of whose sets (`VALID` or `VOID`) names P, whose tax year is `year` (the whole year and the windows, as §58D's selection; not only the windows, since a part can move anywhere in the year) | the Loan's `VALID` sets, with `validUntil` derived over them (§41.3), replayed from the sets' records in `(occurred_at, id)` order |
| `LOAN_ALLOCATION_SET_VOIDED` | `LoanAllocationSet` `VOIDED` | as above | as above |
| `LOAN_TERMS_PART_ADDED` (§58P, VC-X-54) | `LoanTerms` `CREATED` | as above | the Loan's `VALID` terms just before and after the record (the closing as now), each side's contract plan giving the split's interest period (§58L rule 1, §58O); the sets as now; only splits whose year is `year` on both sides |
| `LOAN_TERMS_PART_VOIDED` (§58P) | `LoanTerms` `VOIDED` | as above | as above |
| `LOAN_CLOSED_PART` (§58P) | `Loan` `CLOSED` | as above | the terms as now, the Loan without and with the closing (§41.7) |

- **Why `VOID` sets count for the candidates:** after a void, P may no longer be named by any `VALID` set, so §58D's selection would not read the Loan, while the void is exactly what took the interest out of P's view.
- **The history** is §58E's: a set's records replayed from "not there" (`CREATED` on, `VOIDED` off); a history that does not end in the set's current status makes the set `ATTRIBUTION_HISTORY_INCONSISTENT` with `{ entityType: "LoanAllocationSet", entityId }`, its records unused and its current status held (open, as today). The sets of one Loan are walked together (as the terms of one Loan are), so "before" and "after" are the Loan's `VALID` sets just around the record.
- **What the record time is:** the AuditRecord's `occurred_at`, as for every §58E kind, so the change has an `auditRecordId` to acknowledge (§58D open question 3 had named the set's `created_at` and `voided_at`; they are written in the same transaction and agree with it).
- **Not a part change:** a set appended with a `validFrom` after every booked split (it covers no booked interest; **since VC-X-40, §58L:** after the end of every booked split's interest period); a recorded `interestPeriod` (§58L open question 4, a person's statement on the split, like a `taxYear` override); a set appended or voided before 31 December of the item's year (the 31-December rule); a `taxYear` override (it moves the year, not the part, and no set changes it); a Loan voided (§41.1: only without splits). A Loan's closing changes no set (§41.7: the last set stays open-ended) and is §58H's.
- **Confirmation and acknowledgement are independent.** A backdated multi-entry `PURCHASE_PRICE` set carries `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` on its items (§58E Part 3) **and** raises a part change. Confirming the set clears only the price flag; acknowledging the part change clears only the part flag (§58E, decided 2026-11-02: a statement clears exactly its own flag).

### The flag `PROPERTY_PART_CHANGED`

A **new code**, not a new form of `ATTRIBUTION_INPUT_CHANGED` (the owner's decision: a second form in the flag's entry is what VC-X-28 does not take). Year flag, plus an item flag of the same code on an item now in P's view of `year` (attributed, or listed in `notAttributed`) that a change moved. Its `details` mirror `ATTRIBUTION_INPUT_CHANGED`'s array, one entry per change, ordered by `amendedAt`, then `auditRecordId`:

```text
{
  kind, entityType, entityId, auditRecordId, amendedAt,
  loanId, allocationSetId, validFrom,                     // the kind's own keys (the set's)
  items: [{ sourceType: "TRANSACTION_SPLIT", sourceId, taxYear,
            stateBefore, partBefore, stateAfter, partAfter }],
  changeFingerprint,
  acknowledgement: { acknowledgementId, acknowledgedAt, acknowledgedBy } | null
}
```

- **`items` are sorted by `sourceType`, then `sourceId`.** `taxYear` is the item's (always `year`; it is there so the entry reads alone). `partBefore`/`partAfter` are Money or `null` as the table above.
- **The level by state** (§58E open question 6, decided: the code kept, the level by state): **open** while at least one entry has `acknowledgement: null`; **informative** once every entry is acknowledged. The item flag the same way over the changes that moved the item. Clients filter by level, not by code.
- **The figures do not depend on it:** the view's parts are those of the sets as now recorded (§58D decision 1, unchanged). The flag only says that they differ from what they were before a record made after the year's end.
- **`ATTRIBUTION_HISTORY_INCONSISTENT`** stays the one inconsistency flag; it gains the entity type `LoanAllocationSet`. It cannot be acknowledged (§58E).
- **The review table of §58C** gains `PROPERTY_PART_CHANGED` with the rule "open while an entry is not acknowledged; then informative".

### The fingerprint

As §58E Part 2: SHA-256 (hex) of the canonical JSON (`shared/canonical-json.ts`) of `{ propertyReferenceId, year, auditRecordId, kind, items }`, `items` sorted as above. **It covers the parts as well as the ids**, unlike `ATTRIBUTION_INPUT_CHANGED`'s (ids and years): the part is what moved, so what is acknowledged is exactly what the person saw. For one split and one set history the parts cannot change without a new id or a new record, so in practice the fingerprint changes when an item joins or leaves the year (a `taxYear` override set or removed, a split corrected into a new one), and the change is then open again. Money as `centsText` (exact cents, no float).

### Acknowledging a part change (§58E Part 2, reused)

`POST …/tax-years/{year}/acknowledgements` with §58E's body, gaining **`kind`** (optional; one of the kinds of §58E Part 1, of this section and of §58H; open question 4):

```json
{
  "auditRecordId": "6f1c2a9e-0000-4000-8000-000000000481",
  "kind": "LOAN_ALLOCATION_SET_ADDED",
  "expectedFingerprint": "3c0e9a7b5d1f2e4c6a8b0d9f7e5c3a1b2d4f6e8a0c9b7d5f3e1a2c4b6d8f0e9a",
  "reason": "Erklärung 2027 noch nicht abgegeben; Aufteilung ab Juli 50/50 nachgetragen (synthetisch)"
}
```

**Order of checks** (§58E's, with step 3 widened; nothing else changes):

1. `400`, all field errors at once (`kind` an unknown value: `INVALID_FORMAT`);
2. the PropertyReference unknown or of another Realm → `404`;
3. **the year's changes of both flags, derived in the command's own snapshot** (§58E Part 1 and this section, for this PropertyReference and `year`), taken with `auditRecordId` and, when given, `kind`:
   - none → `409 CONFLICT` with `reason = "CHANGE_NOT_FLAGGED"` (`details: { auditRecordId, year }`, plus `kind` when given);
   - more than one and no `kind` → `409 CONFLICT` with `reason = "CHANGE_AMBIGUOUS"` and `details: { auditRecordId, year, kinds }` (one AuditRecord can be two changes: §58H's reconciliation moving a rent's year and a deposit's PropertyReference);
4. the change's fingerprint ≠ `expectedFingerprint` → `412 ATTRIBUTION_CHANGE_DIFFERS` (§58E; the message "moves other items than when it was read" fits a part change too);
5. the no-op: an `ACTIVE` acknowledgement with the same PropertyReference, year, `auditRecordId` and fingerprint → `200` with it;
6. `201`: the acknowledgement with its items in the part shape, AuditRecord `ACKNOWLEDGED` (`items` in the part shape).

- **Idempotency, `If-Match`, one change per request, withdraw** (with a reason, audited; §58E open question 2, decided): unchanged. A withdrawn acknowledgement re-opens the part change.
- **The response** (`GET` and the commands): `change.items` is `[{ sourceType, sourceId, taxYear, stateBefore, partBefore, stateAfter, partAfter }]` for a part kind and `[{ sourceId, yearBefore, yearAfter }]` for a year kind; `change.kind` tells which. A client that read only the year shape must accept the part shape.
- **Locks and concurrency:** §58E's (one `REPEATABLE READ` read-write transaction; the PropertyReference row written first; no input locked). A set appended or voided after the snapshot is a new `auditRecordId` (not acknowledged) or changes the fingerprint: the next read shows it open.

### In the database (migration: the next free number at implementation)

**Proposal** (open question 2): the acknowledgement stays one row of `tax_year_acknowledgement` (its subject, key and re-opening rule are a year change's: PropertyReference, year, AuditRecord, fingerprint; §58E open question 1's reason for two tables does not divide them), and the part items get a table of their own, since `tax_year_acknowledgement_item` holds years and refuses equal ones.

- **`tax_year_acknowledgement`:** `change_kind`'s CHECK gains `LOAN_ALLOCATION_SET_ADDED`, `LOAN_ALLOCATION_SET_VOIDED`; `change_entity_type`'s gains `LoanAllocationSet`; `tax_year_acknowledgement_kind_entity` gains `(change_entity_type = 'LoanAllocationSet') = (change_kind IN ('LOAN_ALLOCATION_SET_ADDED', 'LOAN_ALLOCATION_SET_VOIDED'))`. The `ACTIVE` unique index, the frozen guard (`tax_statement_frozen`), the insert guard and `down`'s refusal are unchanged.
- **`tax_year_acknowledgement_part_item`** (new): `acknowledgement_id`, `mre_realm_id` (composite foreign key to the acknowledgement), `source_type` (CHECK `TRANSACTION_SPLIT`; §58H adds `DEPOSIT_CLOSING`), `source_id` (`uuid`, as a value), `tax_year` (CHECK 2000–2100), `state_before`, `state_after` (CHECK `ATTRIBUTED`, `NOT_ATTRIBUTED`, `NONE`), `part_before`, `part_after` (`numeric`, scale ≤ 2, ≥ 0); key `(acknowledgement_id, source_type, source_id)`. CHECKs: a part is set exactly on `ATTRIBUTED` (`(state_x = 'ATTRIBUTED') = (part_x IS NOT NULL)`, both sides); **the part moved**: `(state_before, part_before) IS DISTINCT FROM (state_after, part_after)`; the step `NOT_ATTRIBUTED` ↔ `NONE` refused (open question 3's proposal; dropped if decided otherwise).
- **Guards** (triggers, as 0060's):
  - `tax_year_acknowledgement_part_item_append_only`: inserted only in its acknowledgement's transaction (`created_txid`), never updated or deleted (as `tax_year_acknowledgement_item_append_only`);
  - **the shape matches the kind** (both item tables, one function): a part item only under a part kind, a year item only under a year kind (`change_kind` read from the acknowledgement); refused otherwise.
- **`down`:** drops the new table and restores the CHECKs; with an acknowledgement of a new kind or a part item present it **refuses** (a person's statement is never dropped silently, as 0060).
- **Not in the database:** whether a change is flagged, its parts and its fingerprint (derived over Financing and Taxation, checked by the command and re-checked by every read).
- **No column** on `loan_allocation_set`, `loan_allocation`, `loan` or any ledger table.
- **Since VC-X-54 (§58P, migration 0071):** `change_kind` gains `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED`, `LOAN_CLOSED_PART`; the `Loan` clause of `tax_year_acknowledgement_kind_entity` binds `Loan` to `LOAN_CLOSED` and `LOAN_CLOSED_PART`, the terms kinds are bound to `LoanTerms` by elimination; the shape guard admits `TRANSACTION_SPLIT` part items under the three kinds.

### AuditRecords

`TaxYearAcknowledgement` `ACKNOWLEDGED` as §58E, with `items` in the part shape for a part kind; `WITHDRAWN` unchanged. No AuditRecord on the set, the Loan or the PropertyReference. These records are not inputs of any kind.

### Error answers (`api/error-answers.ts`)

| Error | Answer | `details` |
|---|---|---|
| `AttributionChangeAmbiguousError` (new) | `409 CONFLICT`, "The record is more than one change of this year; name its kind." | `{ reason: "CHANGE_AMBIGUOUS", auditRecordId, year, kinds }` |

Reused: `AttributionChangeNotFlaggedError` (`details` gain `kind` when given), `AttributionChangeDiffersError`, `TaxYearAcknowledgementNotFoundError`, `PropertyReferenceNotFoundError`, `IdempotencyKeyConflictError`, `ConcurrentUpdateError`.

### Example (synthetic)

§58D's setup: P1 < P2; P1 owned by A and B `"1/2"` each, P2 by C; Loan L, `debtFrom` 2027-01-01, monthly payments due on the last day of each month. One set at first: **S1** `MANUAL` from 2027-02-01 (P1 `"3/5"`, P2 `"2/5"`), recorded on 2027-02-01. Confirmed interest debits with L's `loanId`:

| Debit | Booking date | Interest | Tax year (§58A) |
|---|---|---|---|
| d1 | 2027-03-31 | 450.01 | 2027 |
| d2 | 2027-07-30 | 449.99 | 2027 |
| d3 | 2028-01-03 | 448.00 | 2027 (10-day rule: due 2027-12-31) |
| d4 | 2028-06-30 | 446.00 | 2028 |

**Step 1, a backdated set.** On **2028-03-01** **S2** `MANUAL` from 2027-07-01 (P1 `"1/2"`, P2 `"1/2"`) is appended (allowed: after S1's `validFrom`). It covers d2, d3 and d4.

| Debit | Under S1 (before): P1 / P2 | Under S2 (after): P1 / P2 |
|---|---|---|
| d1 | 270.01 / 180.00 | unchanged (S1) |
| d2 | 269.99 / 180.00 (44,999 × 3/5 = 26,999.4, × 2/5 = 17,999.6: the cent to P2) | 225.00 / 224.99 (the tie by `propertyReferenceId`) |
| d3 | 268.80 / 179.20 | 224.00 / 224.00 |
| d4 | 267.60 / 178.40 | 223.00 / 223.00 |

- **2027** (recorded after 31 December 2027): P1's `LOAN_INTEREST` line moves from 808.80 to **719.01**, P2's from 539.20 to **628.99** (both sum to 1,348.00, the three debits). Both views carry `PROPERTY_PART_CHANGED`, open, with one entry `LOAN_ALLOCATION_SET_ADDED` (S2): P1's items d2 `ATTRIBUTED` 269.99 → `ATTRIBUTED` 225.00 and d3 268.80 → 224.00; P2's d2 180.00 → 224.99 and d3 179.20 → 224.00. d1 is in neither entry. Each of d2 and d3 carries the item flag. 2027 is not `final` in either view.
- **2028:** the record is not after 31 December 2028: no flag for d4 in 2028.
- **No year moved:** d3 stays in 2027 under both sides; `ATTRIBUTION_INPUT_CHANGED` is not raised by S2.
- **Acknowledged in P1's 2027** (`kind` `LOAN_ALLOCATION_SET_ADDED`, the entry's fingerprint): P1's flag informative; P2's 2027 still open (one acknowledgement per PropertyReference, year and change; §58E open question 3, decided).

**Step 2, the set voided.** On **2029-02-01** S2 is voided; S1 covers everything again. A new change `LOAN_ALLOCATION_SET_VOIDED`, recorded after both years' ends:

- **2027:** both views gain a second entry (P1: d2 225.00 → 269.99, d3 224.00 → 268.80; P2 the reverse), open. The `ADDED` entry stays (each change judged alone, §58E) and keeps P1's acknowledgement, since its fingerprint is unchanged. P1's line is 808.80 again.
- **2028:** d4 223.00 → 267.60 (P1) and 223.00 → 178.40 (P2): both 2028 views flagged, open.
- **Over-flagging only keeps a year open until acknowledged; it never hides a move** (§58E).

**Variant, a first set backdated.** Were S1 itself appended only on 2028-03-01, d1–d3 would go from `NONE` (before S1 no `VALID` set names P1 or P2, so neither view reads L and nothing is listed; the state table above) to `ATTRIBUTED`: under open question 3 (decided as proposed) both 2027 views carry a part change for them, since a step to `ATTRIBUTED` changes P's summed part. (Corrected with VC-X-49 on the owner's answer to the VC-X-48 PR, 2026-11-03: the text read `NOT_ATTRIBUTED` → `ATTRIBUTED`, which neither the state table nor the code gives; "As implemented (VC-X-48)" 6.)

### The effect on `final`, ACC7 and ACC8

- **The rule stays §58C's** (`final` only when `review.open` is empty). A year with a part change after its end is not final until each change is acknowledged with its current fingerprint; it stops being final when a change is new, moves another part, or its acknowledgement is withdrawn. This can turn a `final: true` of today into `false` after deployment: the intended correction.
- **What an acknowledgement does not replace** (§58E, decided 2026-11-02): it clears only its own flag; it confirms no set (the price flag stays open until its own confirmation), supplies no allocation (`LOAN_INTEREST_NOT_ATTRIBUTED` stays), changes no figure and no stage of §60A, and is no evidence for a VERIFY point (checklist A1).
- **§59E:** a part change of an attributed `CAPITALIZED` interest item makes its component's basis differ from P's part; `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` then shows `BASIS_MISMATCH` (§59E, unchanged). Acknowledging the part change does not drop it.
- **ACC7 and ACC8 expect no change:** their Loans' sets are `MANUAL` `1/1` and recorded before the end of the years they cover (as the tests' clock runs), so no set record lies after 31 December of a year whose part it moves. Both run unchanged; **a flag appearing there is a finding to report and explain, not to suppress.** No acceptance step is added (open question 6).

### Performance

- **Candidates:** the view already reads the candidate Loans' interest splits of `year` and all their sets (`setsOfLoans`); the selection of Loans widens from "a `VALID` set names P" to "any set names P" (`loan_allocation_property_reference_idx`, 0026). One AuditRecord query for the sets' records by `audit_record_entity_idx` (`entity_type = 'LoanAllocationSet'`, `entity_id IN …`), after the sets are selected in the Realm.
- **The derivation:** per record, `distribute` over two sets for the Loan's splits of `year` (about 12 a year per Loan, at most 50 entries per set). A handful of records per Loan.
- **The command** derives both flags' changes for the PropertyReference and year, not the view. A repository test reads the plan of the set-record query inside the view's snapshot.

### The code that changes (pointers)

- **`domains/taxation/`:** a pure `partChanges` (new file, e.g. `attribution-parts.ts`) replays the sets' records per Loan with `walk`/`replay` of `attribution-history.ts`, computes P's part per side with `loanInterestOf`'s case logic (`setOn`, `sumsToOne`, `distribute`), and returns entries with the part items and `changeFingerprint`; `attribution-rule.ts` gains the part kinds (or a sibling `PART_CHANGE_KINDS`, keeping `CHANGE_KINDS` the year kinds) and the entity type `LoanAllocationSet`; `tax-statements.ts` matches acknowledgements to both flags; `tax-year-review.ts`'s `flagIsOpen` decides `PROPERTY_PART_CHANGED` by its `details`, as `ATTRIBUTION_INPUT_CHANGED`.
- **`infrastructure/postgres/`:** `attribution-reads.ts` reads the sets' records and the widened Loan selection in the view's snapshot; `tax-statement-repository.ts` writes and reads the part items; migration `<n>_tax_year_part_acknowledgements`.
- **`application/tax-statements.ts`, `api/tax-statements.ts`:** the optional `kind`, `CHANGE_AMBIGUOUS`, the part shape in the DTO. `docs/development/api-inventory.md` is unchanged (no route changes); `yarn api:inventory:check` stays green.
- **`architecture.test.ts`:** no new edge (Taxation → Financing exists; Financing never reads Taxation).

### Tests the implementation needs

- **Domain (pure):** the example literally (both steps, both views, both years, the 31-December rule for d4); each state step (`ATTRIBUTED` ↔ `ATTRIBUTED` with another amount, `ATTRIBUTED` ↔ `NONE`, `ATTRIBUTED` ↔ `NOT_ATTRIBUTED`, `NOT_ATTRIBUTED` ↔ `NONE` not flagged under the proposal); the same share for P with a one-cent move (flagged) and an identical part (not flagged); a set appended after every booked split (nothing); recorded on 31 December (nothing) and on 1 January (flagged); a 10-day-rule item whose booking date lies in the next year (the set by the booking date, the flag in the tax year); a `taxYear` override on a moved split (flagged in the overridden year); a Loan whose only set naming P was voided (still a candidate); an inconsistent set history (`ATTRIBUTION_HISTORY_INCONSISTENT` with `LoanAllocationSet`, history unused); the fingerprint stable over key and item order, different for another part, another state, another year, another `auditRecordId`; the levels (open with one unacknowledged entry, informative with all, open again after a withdraw or another fingerprint); the price flag and the part flag independent (each statement clears only its own); `final` true exactly when nothing else is open; owners' parts unchanged in their derivation (owners plus `NOT_OWNED` equal P's part, both sides).
- **Repository (PostgreSQL):** the order of checks with the new steps (`CHANGE_AMBIGUOUS`, `kind` narrowing, `CHANGE_NOT_FLAGGED` for a set record of a year it does not touch); idempotency; withdraw; one snapshot (a set appended between two statements of the view is not seen); **schema past the repository**, each with a counter-check: a part item with `NOT_ATTRIBUTED` and a part, `ATTRIBUTED` without one, an unmoved item, a `NOT_ATTRIBUTED` ↔ `NONE` item, a part item under a year kind and a year item under a part kind, a part item inserted after its acknowledgement's transaction, an update and a delete, a negative part, a part kind with another entity type; Realm isolation (another Realm's set records never read, its acknowledgements never seen, its Loan's ids `CHANGE_NOT_FLAGGED`); "no cash mutated" extended by the new table (rows and versions unchanged by views); the plans; the migration's `up`, `down`, and `down` refusing with a part item or a new kind present.
- **API:** every `400` (`kind`), the part DTO, `CHANGE_AMBIGUOUS`'s mapping.
- **End to end** (`tax-year-part-changes.e2e.test.ts`, synthetic values only, a settable clock): the example through the HTTP API (L, S1, the four debits, S2 appended on 2028-03-01, both views of 2027 and 2028 at both levels, the acknowledgement in P1, P2 still open, S2 voided on 2029-02-01, the second entries, 2028 flagged); **Realm isolation** and **no cash mutated** around it. ACC7 and ACC8 unchanged.

### Counter-checks and mutations

**Counter-checks:** no part moved after a year's end without the flag, in every view whose part moved; no year flag of `ATTRIBUTION_INPUT_CHANGED` raised by a set; no figure changed by an acknowledgement; no confirmation of a set by an acknowledgement, nor the reverse; nothing written by a view.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte):

- the 31-December rule dropped, or applied to the booking date or to the set's `validFrom` instead of the record's `occurred_at`;
- the part compared as P's share instead of P's part (the one-cent case missed);
- the candidates restricted to Loans with a `VALID` set naming P (the void out of P's view missed);
- the candidates restricted to the windows (d2 missed);
- the sets taken as now for both sides (no change found);
- `NOT_ATTRIBUTED` ↔ `NONE` flagged, or `NOT_ATTRIBUTED` → `ATTRIBUTED` not flagged (under the decided variant of open question 3);
- an acknowledgement matched without the amounts in the fingerprint, or by `auditRecordId` alone across kinds (the `CHANGE_AMBIGUOUS` case);
- `PROPERTY_PART_CHANGED` no longer raised once acknowledged (instead of informative), or still open when every entry is acknowledged;
- a part kind accepted into `tax_year_acknowledgement_item` (the shape guard dropped), each with its schema test;
- the Realm filter dropped from the set-record read.

### Invariant suite (with the implementation)

§44's table gains **no silent move of a part** (every set appended or voided after a year's end that moves P's part of an item of that year flags P's view of it, at both levels, until acknowledged; the parts always those of the sets as now recorded); the row "an acknowledgement covers what was seen" covers the part shape; the migration's guards.

### Open questions (decided)

1. **The flag's code.** **Decided (as proposed):** `PROPERTY_PART_CHANGED`, one code for every input that moves a part between views without moving the year (here the sets; §58H proposes the deposit's PropertyReference under it). **Alternative (not taken):** `LOAN_ALLOCATION_CHANGED`, a Loan-only code, so each source has its own code (§58H's deposit would then need a third code).
2. **Where the acknowledgement lives.** **Decided (as proposed):** the same routes and the same `tax_year_acknowledgement` row, with a second item table for the part shape and a guard that the item shape matches the kind: the subject (PropertyReference, year, AuditRecord), the key, the fingerprint and the re-opening rule are a year change's, which is what §58E open question 1 (decided: two tables) divided by. **Alternative (not taken):** a table and routes of their own (`…/tax-years/{year}/part-acknowledgements`): no `kind` in the body and no shape guard, but a second set of routes, use cases and withdrawals doing the same thing.
3. **Steps from and to "not attributed".** **Decided (as proposed):** flag every step that changes P's part as summed in P's view, so `NOT_ATTRIBUTED` → `ATTRIBUTED` (a first set backdated) and `ATTRIBUTED` → `NOT_ATTRIBUTED` (the only set voided) are flagged, and `NOT_ATTRIBUTED` ↔ `NONE` is not (no figure of P moves). This follows §58E open question 5 (decided: flagged although the "before" state held the year open, since DE does not know whether the return was filed). **Alternative (not taken):** do not flag a step whose "before" side was `NOT_ATTRIBUTED` (that year could not have been `final` through this item); less noise, but it rests on the year's state as derived now.
4. **Two changes of one AuditRecord.** **Decided (as proposed):** the body gains an optional `kind`; without it, a record that is more than one change of the year answers `409 CHANGE_AMBIGUOUS` naming the kinds, so the client sends the one it showed. **Alternative (not taken):** no `kind`: the command takes the change whose fingerprint equals `expectedFingerprint` among those of the record (the fingerprints differ, since `kind` is in them); a mismatch then answers `412` with every current fingerprint. Simpler for the client, but the `412` loses its one `currentFingerprint`. (Within this section a set record is only ever one change; the case arises with §58H's deposit kinds.)
5. **One implementation with VC-X-49, or two.** **Decided (as proposed):** VC-X-48 first, with its own migration (the part flag, the part item table, the `kind`), then VC-X-49 widening the kinds with its own migration. **Alternative (not taken):** one implementation and one migration for both.
6. **The acceptance tests.** **Decided (as proposed):** as the owner decided for VC-X-28 and VC-X-49 (§58E open question 8): VC-X-48's own e2e test, ACC7 and ACC8 unchanged, so the phase exit stays stable. **Alternative (not taken):** a step in ACC8 showing a backdated set holding a year open.

**Decided by the owner on 2026-11-03 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-03“; mapped to open questions 1–6 above; the owner's preamble for §58G and §58H: „Alle zehn: wie vorgeschlagen.“):
1. „wie vorgeschlagen. `PROPERTY_PART_CHANGED` als ein Code für alles, was den Anteil statt des Jahres verschiebt; die Quelle steht im `kind`.“ (the proposal)
2. „wie vorgeschlagen. Dieselben Routen und dieselbe Quittierungszeile mit zweiter Item-Tabelle und Form-Wächter. §58E Frage 1 hat nach Subjekt getrennt, und das Subjekt ist hier dasselbe.“ (the proposal)
3. „wie vorgeschlagen. Jeder Schritt, der den summierten Anteil von P ändert, wird geflaggt; `NOT_ATTRIBUTED` ↔ `NONE` nicht. Konsistent mit §58E Frage 5.“ (the proposal)
4. „wie vorgeschlagen. Optionales `kind`, bei Mehrdeutigkeit `409 CHANGE_AMBIGUOUS`. Das `412` behält seinen einen `currentFingerprint`.“ (the proposal)
5. „wie vorgeschlagen. VC-X-48 zuerst mit eigener Migration, VC-X-49 danach mit eigener.“ (the proposal)
6. „wie vorgeschlagen. Eigener E2E-Test, ACC7 und ACC8 unverändert.“ (the proposal)

**Still open (owner):** none. Open questions 1–6 are decided (2026-11-03, above), each as proposed, so the body's proposals are the decisions and the alternatives are not taken. VC-X-48 is implemented first, with its own migration; VC-X-49 follows with its own (§58H open question 4).

### As implemented (VC-X-48)

Implemented as specified, with the owner's decisions of 2026-11-03 (questions 1–6, each as proposed; „Entscheidung des Projektinhabers, 2026-11-03“). Productive AfA recording stays disabled; nothing here touches it. `ATTRIBUTION_INPUT_CHANGED`, its kinds and its year items are unchanged.

1. **Migration 0063** (`0063_tax_year_part_acknowledgements`, the next free number on main after 0062): `tax_year_acknowledgement`'s CHECKs `change_kind`, `change_entity_type` and `_kind_entity` widened by `LOAN_ALLOCATION_SET_ADDED`, `LOAN_ALLOCATION_SET_VOIDED` and `LoanAllocationSet` (dropped and re-added under their names); the table `tax_year_acknowledgement_part_item` as "In the database" (key `(acknowledgement_id, source_type, source_id)`, `_part_on_attributed`, `_moved`, `_not_unattributed_step`, the parts `numeric` ≥ 0 with scale ≤ 2); the guards `tax_year_acknowledgement_part_item_append_only` (its own function, as 0060's for the year items) and `tax_year_acknowledgement_item_shape` (one function, a trigger on each item table). `down` refuses while a part item or an acknowledgement of a part kind exists, else drops the table and both functions and restores 0060's CHECKs. 0060's `down` test rolls 0063 back first (its table references 0060's).
2. **The currency of a part item** is not stored: the view's figures are EUR only (`buildTaxYearView`, data-model.md §17.4), so a part is read back as EUR. A second currency would need a column. **Confirmed by the owner on 2026-11-03** (answer to the VC-X-48 PR; Entscheidung des Projektinhabers, 2026-11-03): EUR without a column suffices while the view knows only EUR; the same holds for §58H's deposit items.
3. **Domain** (`domains/taxation/attribution-parts.ts`): `partChanges` replays each Loan's sets with `replay`/`walk` of `attribution-history.ts` (now exported), `partOn` computes P's state and part per side (`withValidUntil` over that side's `VALID` sets, `setOn`, `sumsToOne`, `distribute` over the whole set, as `loanInterestOf`), `partMoved` is question 3's rule, `partChangeFingerprint` covers the parts (Money as exact cents by `canonicalJson`); `tax-year-view.ts` raises the year flag and the item flag (on attributed items and on items in `notAttributed`), `tax-year-review.ts` gives `PROPERTY_PART_CHANGED` the level by state of `ATTRIBUTION_INPUT_CHANGED`; an inconsistent set history is `ATTRIBUTION_HISTORY_INCONSISTENT` with `LoanAllocationSet`. `planAcknowledgement` takes both flags' changes, narrows by the optional `kind` and answers `AMBIGUOUS` for a record that is more than one change without `kind`.
4. **Reads** (`infrastructure/postgres/part-reads.ts`, `tax-year-reads.ts`): `allocatedLoanInterest` reads, with `anySet`, the Loans any of whose sets (`VALID` or `VOID`) names P, once per view; §58D's figures take the Loans with a `VALID` set naming P out of that read (`ofValidSets`), so the figures are unchanged. The sets' `CREATED`/`VOIDED` records by `audit_record_entity_idx` after the sets were selected in the Realm. The command (`tax-statement-repository.ts`) reads both flags' inputs in its own snapshot and writes a part kind's items into the part table, a year kind's into 0060's; the `ACKNOWLEDGED` AuditRecord carries the items in the part shape (parts as `{ amount, currency }`).
5. **API:** `kind` optional in the body (any kind of both flags, else `400 INVALID_FORMAT`), part of the idempotency payload; `CHANGE_NOT_FLAGGED` names `kind` when given; `409 CHANGE_AMBIGUOUS` with `{ reason, auditRecordId, year, kinds }`; the DTO's `change.items` in the part shape for a part kind. No route changed; `docs/development/api-inventory.md` unchanged.
6. **What a set record can reach** (found at implementation): §41.3 appends a set only after the last `VALID` one and voids only the last, so one set record never changes whether a booking date lies before the first `VALID` set. `NOT_ATTRIBUTED` → `ATTRIBUTED` and `ATTRIBUTED` → `NOT_ATTRIBUTED` therefore arise only in record orders §41.3 does not write (or with a set held at its status by an inconsistent history); the rule flags them (question 3), tested on synthetic histories. The example's variant "a first set backdated" is `NONE` → `ATTRIBUTED` by the table (before it no `VALID` set names P, and the view does not read the Loan), flagged all the same. **`CHANGE_AMBIGUOUS` cannot arise from VC-X-48's data** (a set record is only ever a part change): it is tested on the pure plan, the use case with a stubbed snapshot and the API mapping; §58H's reconciliation will be the first real case.
7. **ACC7 and ACC8 unchanged** (question 6): both run unchanged and green; no `PROPERTY_PART_CHANGED` appears there. The example runs end to end in `tax-year-part-changes.e2e.test.ts`.
8. **Tests:** `attribution-parts.test.ts` and `attribution-parts-view.test.ts` (pure: the example with its numbers, each state step, the one-cent move, the 31-December rule, the 10-day item, a `taxYear` override, a Loan whose only set naming P was voided, an inconsistent history, the fingerprint, the order of checks with `kind`, the levels, `final`, the owners, the price flag independent), `tax-statement-kinds.test.ts` (the use case with both flags), `tax-statement-part-repository.test.ts` (the order of checks, idempotency with `kind`, withdrawal, step 2, one snapshot, Realm isolation past the composite keys, "no cash mutated", the plans), `tax-statement-part-schema.test.ts` (0063's CHECKs and guards with counter-checks, `up`/`down`), `api/tax-statements.test.ts` (the `kind` `400`s, the part DTO, `CHANGE_AMBIGUOUS`), `tax-year-part-changes.e2e.test.ts`. The mutations of "Counter-checks and mutations" each turn them red (the PR's table).
9. **Release note:** like VC-X-28's kinds, `PROPERTY_PART_CHANGED` can reopen tax years previously shown as `final` on existing data, where a set was appended or voided after the year's end and moved a part of its interest; acknowledging each change in each view clears it.

---

# 58H. Further Silent Inputs of the Tax Year (VC-X-49, spec)

**Status:** implemented (VC-X-49, migration 0064; "As implemented (VC-X-49)" at the end of this section). **Open questions 1–4 decided by the owner on 2026-11-03** (chat; "Decided by the owner on 2026-11-03 (chat)" under "Open questions (decided)" at the end of this section): each as proposed (no kind for the WEG economic plan, a test pins that it moves nothing today; the deposit under §58G's `PROPERTY_PART_CHANGED`; a reopen with a new closing and split corrections not in VC-X-49 but a new backlog row, **VC-X-50**; VC-X-49 implemented after VC-X-48, as a whole, with one migration, Part 1 not pulled forward). Backlog VC-X-49, created by the owner's decision on §58E open question 8 („Nur die benannten Arten; WEG-Plan, Darlehensschließung und Kautionsobjekt als neue Backlog-Zeile; eigener E2E-Test; ACC7 und ACC8 unverändert.“; Entscheidung des Projektinhabers, 2026-11-01). **Migration: the next free number at implementation** (after VC-X-48's, §58G open question 5 and open question 4 below, decided; Kysely's Migrator refuses a migration whose name sorts before one already applied, so the number is fixed only by the merge order). Productive AfA recording stays disabled; nothing here touches it. It amends §58E (Part 1's kinds; the acknowledgement table's CHECKs) and §58G (the part kinds), additively. Placement, signs, the per-owner arithmetic, § 82b, VC-8-05's AfA and the rule for `final` are unchanged. **ACC7 and ACC8 stay unchanged; VC-X-49 has its own e2e test** (decided, above).

**Why a section of its own, after §58G:** VC-X-49 is a backlog item of its own; one of its three inputs takes §58G's flag.

The three inputs §58E named under "Not in VC-X-28" and what each turns out to move, read against the code:

| Input | What it moves | Fits | Proposal |
|---|---|---|---|
| A **Loan closed** (§41.7) | the **year** of a Loan's interest split: the schedule's entries after `closingDate` are omitted, so the nearest entry (§58A) of a split booked on or before the closing can change | §58E Part 1 as it is (the year shape) | a kind `LOAN_CLOSED` of `ATTRIBUTION_INPUT_CHANGED` |
| A **deposit's PropertyReference** (§58A) moving with a reconciliation | the **view** a retained deposit counts in, not its year (its year is its closing date's) | §58G's part shape, not §58E's | kinds `DEPOSIT_RECONCILIATION_CONFIRMED`, `DEPOSIT_RECONCILIATION_RELEASED` of `PROPERTY_PART_CHANGED` (open question 2) |
| A **WEG economic plan** added or voided (§49.5) | **neither year nor part**: Hausgeld is never moved on a guess (§58A, review on #159); the plan changes only `attribution.proposedYear` and the date flags of a Hausgeld item | neither shape: there is nothing to acknowledge | no kind; a test pins that nothing moves (open question 1) |

### As the code stands (main, after VC-X-28)

- **Loan closing:** `loan-repository.ts` writes `CLOSED` on the entity `Loan` (with the values and `settledAmount`). The schedule (`loanSchedule`, `domains/financing/`) omits the entries after `closingDate`; the view's timing (`interestTiming`, `domains/taxation/cash-timing.ts`) takes the nearest of the remaining entries. VC-X-28's `termsChanges` (`attribution-history.ts`) passes the Loan's **current** `closingDate` to both sides of a terms change ("everything else as now"); no code reads the `CLOSED` record.
- **The deposit's PropertyReference:** `tax-source-facts.ts` derives it now from every `CONFIRMED` reconciliation of the deposit's Tenant (the PropertyReferences of the reconciled rent splits; `propertyCandidates`), whatever their dates: one PropertyReference, or `null` with `NO_PROPERTY_REFERENCE` (`NO_RECONCILED_RENT`, `SEVERAL_PROPERTY_REFERENCES`). `buildTaxYearView` lists a `null` deposit as not attributed, in every view of the Realm (`NO_RECONCILED_RENT`) or in each candidate's (`SEVERAL_PROPERTY_REFERENCES`), with `UNATTRIBUTED_ITEMS` (open). VC-X-28 reads the reconciliations' `CONFIRMED`/`RELEASED` records only for the rent splits in the windows at `year`'s edges, and only for their year.
- **The WEG plan:** `hausgeldTiming` (`cash-timing.ts`) guesses the month nearest to the booking date by the plan's `advanceDueDay` (day 1 assumed without it); `attributeTaxYear` never moves Hausgeld (`periodGuessed`): it keeps its booking year, with `ECONOMIC_PERIOD_ASSUMED` and `proposedYear` where the guess points elsewhere, `DUE_DATE_ASSUMED` without `advanceDueDay`, `NO_ECONOMIC_PERIOD` (`NO_ECONOMIC_PLAN`) without a plan. These flags are open while the item's `origin` is `DEFAULT` and informative once a confirmed classification stands for it (§58C's table). `weg-economic-plan-repository.ts` writes `CREATED`/`VOIDED` on `WegEconomicPlan` and `ECONOMIC_PLAN_ADDED` on `WegMembership`.

### Routes

**No new route.** The acknowledgement routes of §58E serve the new kinds, with §58G's optional `kind` (§58G open question 4): a reconciliation's record can be a year change of a rent split (`RECONCILIATION_CONFIRMED`, §58E) **and** a part change of a deposit (`DEPOSIT_RECONCILIATION_CONFIRMED`) in one year of one PropertyReference.

### Part 1: a Loan closed (`ATTRIBUTION_INPUT_CHANGED`)

| `kind` | AuditRecords read | Candidate items | The input before / after |
|---|---|---|---|
| `LOAN_CLOSED` | `Loan` `CLOSED` | as `LOAN_TERMS_ADDED` (§58E Part 1): the `LOAN_INTEREST` splits with a `loanId` of the candidate Loans that concern P, booked in either window of `year` | the Loan's schedule over its `VALID` terms as now, without (`closingDate` `null`) and with the closing |

- **One rule** (§58E Part 1): flagged when the two years differ, one of them is `year`, and the record lies after 31 December of `year`. The entry's keys: `loanId`, `closingDate`, `closingReason`. `items: [{ sourceId, yearBefore, yearAfter }]`, the year shape unchanged.
- **The history:** a Loan has at most one `CLOSED` record (`CLOSED` is final, §41.7). The Loan's history is consistent when its status now is `CLOSED` exactly with one such record; otherwise `ATTRIBUTION_HISTORY_INCONSISTENT` with `{ entityType: "Loan", entityId }`, the record unused (open, as today).
- **Only the backward move can happen in practice:** the closing omits entries **after** `closingDate`, and every counting split of the Loan lies on or before it (§41.7, `SPLITS_AFTER_CLOSING`). A split loses its nearest entry only when that entry was due after the closing; then an earlier entry, possibly outside the window, decides.
- **Not a change:** a closing whose omitted entries were nobody's nearest entry; a `REFINANCED` successor (its own terms decide its splits); the Loan's sets (unchanged by a closing, §41.7).
- **Terms changes keep reading the closing as now** (§58E, "everything else as now"); the closing is judged alone against the terms as now.

### Part 2: a deposit's PropertyReference (`PROPERTY_PART_CHANGED`)

| `kind` | AuditRecords read | Candidate items | The input before / after |
|---|---|---|---|
| `DEPOSIT_RECONCILIATION_CONFIRMED`, `DEPOSIT_RECONCILIATION_RELEASED` | `RentPaymentReconciliation` `CONFIRMED`, `RELEASED` of every reconciliation, at any date, of the Tenant of a candidate deposit | the counting deposit closings of the Realm (`CLOSED`, `retainedAmount` > 0) closed in `year`: their tax year is `year` (§58A) | the Tenant's set of `CONFIRMED` reconciliations, replayed from their records in `(occurred_at, id)` order as §58E's reconciliation kinds; the deposit's PropertyReference derived from it as §58A does (the reconciled rent splits' PropertyReferences as now) |

- **P's part of a deposit** (§58G's states): `ATTRIBUTED` with `part` = `retainedAmount` when the deposit's PropertyReference is P; `NOT_ATTRIBUTED` when it is `null` and P is among the views that list it (each candidate's for `SEVERAL_PROPERTY_REFERENCES`, every PropertyReference of the Realm for `NO_RECONCILED_RENT`); `NONE` otherwise. The part is the deposit's amount attributed to P whatever its placement (an unclassified deposit has it too), as `loanAllocation.propertyPart` is for interest.
- **The one rule of §58G:** flagged in P's view of `year` when P's part differs and the record lies after 31 December of `year`. Under §58G open question 3's proposal a step between `NOT_ATTRIBUTED` and `NONE` is not flagged. This matters most here: a deposit with `NO_RECONCILED_RENT` is listed in every view of the Realm, and its first reconciliation would otherwise flag every one of them.
- **The entry's keys:** `reconciliationId`, `transactionId`, `mreTenantId`, `mreRentTerm` (as §58E's reconciliation kinds), plus `securityDepositId`. `items: [{ sourceType: "DEPOSIT_CLOSING", sourceId, taxYear, stateBefore, partBefore, stateAfter, partAfter }]`.
- **Two flags from one record:** the record that confirms a Tenant's rent split in a window may move that rent's year (`RECONCILIATION_CONFIRMED`, §58E) and the Tenant's deposit (`DEPOSIT_RECONCILIATION_CONFIRMED`) in the same year. They are two changes with two fingerprints and two acknowledgements; the body's `kind` tells them apart (§58G open question 4).
- **The history:** §58E's per reconciliation (`CONFIRMED` on, `RELEASED` off, ending in the status now); an inconsistent one is already `ATTRIBUTION_HISTORY_INCONSISTENT` (`RentPaymentReconciliation`), its records unused here too.
- **Not a change here** (open question 3, decided: backlog VC-X-50): a reopen and a new closing (it moves the deposit's **year**, not its view; the old classification stops counting, `CLOSING_CHANGED`, §58A); a split correction that moves a Tenant's rent split to another PropertyReference (a ledger correction, recorded on the Transaction); an amend of the deposit (`mreTenantId` is fixed, §47.1).
- **The classification is untouched:** it belongs to the deposit, not to a PropertyReference (§58A); it moves with the deposit between views.

### Part 3: a WEG economic plan (no kind)

- **Why nothing moves:** the plan is the due-date source of a Hausgeld split (`advanceDueDay`), but a Hausgeld split always keeps its booking year (or its classification's `taxYear`), whatever the guess (§58A; §58F "period guessed": unchanged). A plan added or voided changes, for an item booked in a window:
  - `attribution.proposedYear` and with it whether `ECONOMIC_PERIOD_ASSUMED` is raised;
  - `DUE_DATE_ASSUMED` (a plan without `advanceDueDay`) and `NO_ECONOMIC_PERIOD` (`NO_ECONOMIC_PLAN`, no plan).
- **None of this moves a figure or a year.** On an item with `origin` `DEFAULT` the flags are open, so a newly raised one is visible and holds the year open; on a confirmed item they are informative, and the person's year decision (the booking year, or the classification's `taxYear`) stands.
- **So §58E's mechanism does not fit:** there is no year change and no part change to acknowledge. **Proposal:** no kind; the e2e test pins that a plan added and voided after a year's end leaves that year's figures, flags of both shapes and `final` unchanged. If a later `DE_CASH_TIMING` version moves Hausgeld on a recorded due day (as §58F does for rent), the plan's records become a kind of `ATTRIBUTION_INPUT_CHANGED` with that version (open question 1).

### In the view (additive)

- **`ATTRIBUTION_INPUT_CHANGED`** gains the kind `LOAN_CLOSED` (year shape); **`PROPERTY_PART_CHANGED`** (§58G) gains the kinds `DEPOSIT_RECONCILIATION_CONFIRMED`, `DEPOSIT_RECONCILIATION_RELEASED` (part shape) and the item flag on a deposit item now in P's view. Levels by state, fingerprints, acknowledgements and withdrawals exactly as §58E and §58G.
- **The snapshot** (§58C "One snapshot") gains the candidate Loans' `CLOSED` records and the candidate deposits' Tenants' reconciliations with their records (all dates).
- **`ATTRIBUTION_HISTORY_INCONSISTENT`** gains the entity type `Loan`.

### In the database (migration: the next free number at implementation)

On the tables of 0060 and §58G's migration:

- **`tax_year_acknowledgement`:** `change_kind`'s CHECK gains `LOAN_CLOSED`, `DEPOSIT_RECONCILIATION_CONFIRMED`, `DEPOSIT_RECONCILIATION_RELEASED`; `change_entity_type`'s gains `Loan`; `tax_year_acknowledgement_kind_entity` binds `Loan` to `LOAN_CLOSED` and `RentPaymentReconciliation` to its four kinds.
- **`tax_year_acknowledgement_part_item`:** `source_type`'s CHECK gains `DEPOSIT_CLOSING`.
- **The shape guard** (§58G): `LOAN_CLOSED` takes year items only, the two deposit kinds part items only.
- **`down`** restores the CHECKs; with an acknowledgement of a new kind or a `DEPOSIT_CLOSING` part item present it **refuses**.
- **No column** on `loan`, `security_deposit`, `rent_payment_reconciliation`, `weg_economic_plan` or any ledger table.

### Order of checks of an acknowledgement

§58G's, unchanged; step 3 derives the new kinds too. `CHANGE_AMBIGUOUS` arises for a reconciliation record that is a change of both flags.

### Examples (synthetic)

**A Loan closed.** P3 owned by D `"1/1"`. Loan M, allocated `MANUAL` `"1/1"` to P3 from 2026-01-01, with monthly payments due on the **6th**. Its last interest debit, 61.20, is booked on **2028-01-03**, with the rest of the principal (repaid in full).

- **Before the closing:** the nearest entry is due 2028-01-06 (3 days; 2027-12-06 is 28 days away). Its interest period, 2027-12-07 to 2028-01-06, has 25 days in 2027 and 6 in 2028, so its economic year is 2027; booking date and due date lie in the window: the debit counts in **2027** (`ATTRIBUTED_BY_10_DAY_RULE`).
- **On 2028-02-15** M is closed `REPAID` with `closingDate` 2028-01-03. The entry of 2028-01-06 is omitted; the nearest entry is now 2027-12-06, outside the window: the debit counts in **2028**, its booking year.
- **2027:** `ATTRIBUTION_INPUT_CHANGED`, open, with one entry `LOAN_CLOSED` (`items: [{ sourceId: the split, yearBefore: 2027, yearAfter: 2028 }]`); P3's 2027 `LOAN_INTEREST` line is 61.20 lower than before the closing. **2028** is not flagged: the closing was recorded during 2028. Recorded on 2029-01-10 instead, it would flag both years.
- **Acknowledged** in 2027 (`kind` `LOAN_CLOSED`, the entry's fingerprint): informative; an acknowledgement in 2028 answers `409 CHANGE_NOT_FLAGGED`.

**A deposit's PropertyReference.** Tenant T's rent is booked on P1 and reconciled (`CONFIRMED`) during 2027. T's deposit D is closed on 2027-06-30 with 300.00 retained, classified `RETAINED_DEPOSIT_RENT` / `INCOME` (`USER_CONFIRMED`): P1's 2027 view has the line `RETAINED_DEPOSIT_RENT` 300.00.

- **On 2028-02-10** a payment of 80.00 booked on P2 on 2027-05-03 is matched to one of T's 2027 terms (`CONFIRMED`). D's PropertyReference becomes `null` (`SEVERAL_PROPERTY_REFERENCES`, [P1, P2]): D is listed not attributed in both 2027 views, never summed, with `UNATTRIBUTED_ITEMS`. P1's 2027 income falls by 300.00.
- **P1's 2027:** `PROPERTY_PART_CHANGED`, open, one entry `DEPOSIT_RECONCILIATION_CONFIRMED` with `items: [{ sourceType: "DEPOSIT_CLOSING", sourceId: D, taxYear: 2027, stateBefore: "ATTRIBUTED", partBefore: "300.00", stateAfter: "NOT_ATTRIBUTED", partAfter: null }]`. **P2's 2027:** `NONE` → `NOT_ATTRIBUTED`, not a part change (no figure of P2 moved; `UNATTRIBUTED_ITEMS` shows D). The 80.00 is booked mid-year, so no year moves and `ATTRIBUTION_INPUT_CHANGED` is not raised.
- **On 2028-02-20** the match is released (the payment was another Tenant's): D is P1's again, 300.00 back in P1's line, `UNATTRIBUTED_ITEMS` gone. A second entry `DEPOSIT_RECONCILIATION_RELEASED` (`NOT_ATTRIBUTED` → `ATTRIBUTED` 300.00), flagged under §58G open question 3's proposal. P1's 2027 stays not `final` until both entries are acknowledged.

**A WEG economic plan.** P4 is a unit of a WEG; its plan E1 for 2027 from 2027-01-01 has `advanceDueDay` 1 and Hausgeld 250.00. A Hausgeld debit of 250.00 on P4 is booked on 2027-12-30: the nearest due date is 2028-01-01, so it keeps 2027 with `ECONOMIC_PERIOD_ASSUMED` (`proposedYear` 2028); classified `USER_CONFIRMED` without `taxYear`, the flag is informative.

- **On 2028-02-01** E1 is voided and E2 from 2027-01-01 with `advanceDueDay` 28 is added: the nearest due date is 2027-12-28, and the proposal disappears. **On 2028-02-02** E2 is voided too: `NO_ECONOMIC_PERIOD` (`NO_ECONOMIC_PLAN`), informative (the classification is confirmed).
- **2027 throughout:** the item in 2027, 250.00 in its line, neither `ATTRIBUTION_INPUT_CHANGED` nor `PROPERTY_PART_CHANGED`, `review.open` and `final` as before E1 was voided.

### The effect on `final`, ACC7 and ACC8

- **The rule stays §58C's.** A year with a Loan closing or a deposit move after its end that changed it is not final until each change is acknowledged; this can turn a `final: true` of today into `false` after deployment (the intended correction). A WEG plan never does.
- **What an acknowledgement does not replace** (§58E, decided 2026-11-02): it attributes no deposit (`UNATTRIBUTED_ITEMS` stays while D is `null`), classifies nothing, changes no figure and no stage of §60A.
- **ACC7 and ACC8 unchanged** (decided): neither records a Loan closing, nor a reconciliation of a deposit's Tenant, after the end of a year it would change (as the tests' clock runs). Both run unchanged; **a flag appearing there is a finding to report and explain, not to suppress.**

### Performance

- **Loan closing:** the candidate Loans and their window splits are VC-X-28's; one more AuditRecord query (`entity_type = 'Loan'`, `action = 'CLOSED'`) by `audit_record_entity_idx`, and one schedule derivation more per closed Loan.
- **Deposits:** the counting deposit closings of the Realm in `year` (a handful; the view reads them already for the not attributed ones), their Tenants' reconciliations (0030's `rent_payment_reconciliation_term_idx` on Realm, Tenant and term; about twelve a year per Tenant) and their records by `audit_record_entity_idx`. A repository test reads the plans inside the view's snapshot.

### The code that changes (pointers)

- **`domains/taxation/attribution-history.ts`:** `closingChanges` beside `termsChanges` (the schedule with and without `closingDate`); `attribution-rule.ts`: `LOAN_CLOSED`, entity type `Loan`.
- **§58G's part module:** `depositPartChanges` (the Tenant's reconciliations replayed with `walk`, the PropertyReference per side as `tax-source-facts.ts` derives it, P's state and part); the part kinds gain the two deposit kinds.
- **`infrastructure/postgres/attribution-reads.ts`:** the `CLOSED` records of the candidate Loans; the candidate deposits, their Tenants' reconciliations and records, in the view's snapshot, every entity selected in the Realm first.
- **Migration** `<n>_tax_year_further_inputs` (the CHECKs above).
- **No change:** `cash-timing.ts` (Hausgeld stays unmoved), `weg-economic-plan-repository.ts`, `deposit-closing.ts`, `api-inventory.md` (no route changes).

### Tests the implementation needs

- **Domain (pure):** `LOAN_CLOSED` in the example, recorded during and after the later year (one year, both years), on 31 December (nothing) and 1 January; a closing whose omitted entries were nobody's nearest (nothing); a `taxYear` override (nothing); a `CLOSED` Loan without a record and a record on an `ACTIVE` Loan (`ATTRIBUTION_HISTORY_INCONSISTENT` with `Loan`); the deposit example (both records, P1 flagged, P2 not); `NO_RECONCILED_RENT` → P1 (only P1 flagged, none of the Realm's other views); a deposit closed in another year (nothing in `year`); a deposit with 0 retained (no candidate); one record as two changes (`RECONCILIATION_CONFIRMED` and `DEPOSIT_RECONCILIATION_CONFIRMED`, two fingerprints); the WEG example (no change of any kind, figures and `final` unchanged); levels and fingerprints as §58E and §58G.
- **Repository (PostgreSQL):** the order of checks with the new kinds, `CHANGE_AMBIGUOUS` for the double record and both acknowledged with `kind`; idempotency; withdraw; one snapshot; **schema past the repository**, each with a counter-check: `LOAN_CLOSED` with another entity type or with a part item, a deposit kind with a year item, a `DEPOSIT_CLOSING` part item under a Loan kind; Realm isolation (another Realm's Loan, deposit and reconciliation records never read; its ids `CHANGE_NOT_FLAGGED`); "no cash mutated" around every view; the plans; `up`, `down`, `down` refusing with a row of a new kind.
- **API:** the DTO of both shapes for the new kinds.
- **End to end** (`tax-year-further-inputs.e2e.test.ts`, its own; synthetic values only, a settable clock): the three examples through the HTTP API (M closed on 2028-02-15, 2027 flagged and acknowledged, 2028 refused with `CHANGE_NOT_FLAGGED`; D moved and back, P1's two entries acknowledged, P2 never flagged; E1 voided, E2 added and voided, nothing raised), **Realm isolation** and **no cash mutated** around them. ACC7 and ACC8 unchanged (decided).

### Counter-checks and mutations

**Counter-checks:** no year moved by a closing without the flag; no deposit moved between views without the flag in the view it left or reached with a figure; no flag in a view whose part did not change; nothing raised by a WEG plan; no figure changed by an acknowledgement; nothing written by a view.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte):

- the closing ignored for the "after" side (the schedule as before), or applied to both sides;
- the 31-December rule dropped for `LOAN_CLOSED` or for the deposit kinds;
- the Tenant's reconciliations restricted to the windows or to `year` (D's move in the example missed);
- the deposit's PropertyReference taken as now for both sides;
- `NOT_ATTRIBUTED` ↔ `NONE` flagged (every view of the Realm flagged for a `NO_RECONCILED_RENT` deposit);
- the double record matched by `auditRecordId` alone (one acknowledgement clearing both flags);
- a WEG plan record made a change (a flag raised in the WEG example);
- the Realm filter dropped from the closing or the deposit reads.

### Invariant suite (with the implementation)

§44's row **no silent move of a year** gains the Loan closing; §58G's row **no silent move of a part** gains the deposit's PropertyReference; a row **a WEG plan moves nothing in a closed year** (while `DE_CASH_TIMING@1` never moves Hausgeld).

### Open questions (decided)

1. **The WEG economic plan.** **Decided (as proposed):** no kind, since under `DE_CASH_TIMING@1` a plan added or voided moves neither a year nor a part (Hausgeld keeps its booking year); its effects (the proposal and the date flags) are visible at the open level on unconfirmed items and change nothing on confirmed ones. A test pins it; a later rule version that moves Hausgeld brings the kind with it. **Alternatives (not taken):** (a) a kind `WEG_ECONOMIC_PLAN_ADDED`, `WEG_ECONOMIC_PLAN_VOIDED` of `ATTRIBUTION_INPUT_CHANGED` judged by the year rule now (it raises nothing today, but is ready); (b) a new flag that re-opens a confirmed Hausgeld item whose `proposedYear` changed after the year's end, so the person sees that the guess they confirmed against has changed.
2. **The deposit's flag.** **Decided (as proposed):** §58G's `PROPERTY_PART_CHANGED`, since the deposit moves between views exactly as interest does under a backdated set (depends on §58G open question 1). **Alternative (not taken):** a code of its own, `DEPOSIT_PROPERTY_CHANGED`, with the same part shape.
3. **The deposit's other movers.** **Decided (as proposed):** not in VC-X-49, which takes the deposit's PropertyReference by reconciliation as named; a new backlog row (**VC-X-50**, created) for (a) a reopen and a new closing with another date or amount, which moves the deposit's **year** (the old year loses the item silently; the new year shows it `NEEDS_REVIEW`, open) and would be a year kind (`DEPOSIT_REOPENED`, `DEPOSIT_CLOSED`) of `ATTRIBUTION_INPUT_CHANGED`, and (b) a split correction moving a rent split to another PropertyReference, which moves every item of the split, not only a deposit. **Alternative (not taken):** take (a) into VC-X-49 now.
4. **The order with VC-X-48.** **Decided (as proposed):** after VC-X-48 (its part flag and table are needed by Part 2; §58G open question 5), with its own migration; Part 1 (`LOAN_CLOSED`) alone would not need VC-X-48. **Alternative (not taken):** Part 1 first, on its own, and Part 2 after VC-X-48.

**Decided by the owner on 2026-11-03 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-03“; mapped to open questions 1–4 above; the owner's preamble for §58G and §58H: „Alle zehn: wie vorgeschlagen.“):
1. „wie vorgeschlagen. Kein `kind` für den Wirtschaftsplan, ein Test pinnt, dass er heute nichts verschiebt; eine spätere Regelversion bringt das `kind` mit.“ (the proposal)
2. „wie vorgeschlagen. Die Kaution nutzt `PROPERTY_PART_CHANGED`, folgt aus §58G Frage 1.“ (the proposal)
3. „wie vorgeschlagen. Wiedereröffnung mit neuem Abschluss und Split-Korrekturen als neue Backlog-Zeile, jetzt anlegen, nicht in VC-X-49.“ (the proposal; the row is **VC-X-50**, created with this recording: the year kinds `DEPOSIT_REOPENED`/`DEPOSIT_CLOSED` of `ATTRIBUTION_INPUT_CHANGED` and a split correction moving a rent split to another PropertyReference, not specified)
4. „wie vorgeschlagen. Nach VC-X-48 als Ganzes, eine Migration, kein Vorziehen von Teil 1.“ (the proposal: VC-X-49 is implemented after VC-X-48, as a whole, with one migration; Part 1, `LOAN_CLOSED`, is not pulled forward)

**Still open (owner):** none. Open questions 1–4 are decided (2026-11-03, above), each as proposed, so the body's proposals are the decisions and the alternatives are not taken. **Follow-up backlog row the decisions create:** VC-X-50 (the deposit's other movers, open question 3), specified in §58I and implemented (§58I "As implemented (VC-X-50)", migration 0065).

### As implemented (VC-X-49)

Implemented as specified, with the owner's decisions of 2026-11-03 (questions 1–4, each as proposed; „Entscheidung des Projektinhabers, 2026-11-03“): Part 1 and Part 2 together, after VC-X-48, with one migration; the WEG economic plan has no kind; the deposit's other movers stay VC-X-50. Productive AfA recording stays disabled; nothing here touches it. No route changed; `docs/development/api-inventory.md` is unchanged.

1. **Migration 0064** (`0064_tax_year_further_inputs`, the next free number on main after 0063): `tax_year_acknowledgement`'s `change_kind` gains `LOAN_CLOSED`, `DEPOSIT_RECONCILIATION_CONFIRMED`, `DEPOSIT_RECONCILIATION_RELEASED`, `change_entity_type` gains `Loan`, and `_kind_entity` binds `(change_entity_type = 'Loan') = (change_kind = 'LOAN_CLOSED')` and `RentPaymentReconciliation` to its four kinds (dropped and re-added under their names, as 0063); `tax_year_acknowledgement_part_item.source_type` gains `DEPOSIT_CLOSING`. 0063's shape guard (`tax_year_acknowledgement_item_shape`, one function on both item tables) is replaced: `LOAN_CLOSED` takes year items only, the two deposit kinds part items only, and **a part item's `source_type` is its kind's** (`DEPOSIT_CLOSING` exactly under a deposit kind, `TRANSACTION_SPLIT` under a set kind; the schema test "a `DEPOSIT_CLOSING` part item under a Loan kind" of "Tests the implementation needs" needs it, since the `source_type` CHECK alone would accept it). `down` refuses while an acknowledgement of one of the three kinds or a `DEPOSIT_CLOSING` item exists, else restores 0063's CHECKs and guard. No column on `loan`, `security_deposit`, `rent_payment_reconciliation`, `weg_economic_plan` or any ledger table. The `down` tests of 0060 and 0063 roll 0064 back first, as the Migrator would.
2. **The currency** of a deposit item is not stored, as for §58G's items: EUR without a column suffices while the view knows only EUR (the owner's answer to the VC-X-48 PR, 2026-11-03; Entscheidung des Projektinhabers, 2026-11-03).
3. **Part 1** (`domains/taxation/attribution-history.ts`, `closingChanges`): the Loan's `CLOSED` records replayed with `replay` (`CLOSED` is final, so nothing turns it off: a second record or one on a Loan not `CLOSED` now does not fit and makes the Loan `ATTRIBUTION_HISTORY_INCONSISTENT` with `Loan`, the record unused; a `CLOSED` Loan without a record too); the one record judged by §58E's rule with the schedule over the Loan's `VALID` terms as now, without the closing (`status` `ACTIVE`, `closingDate` `null`) and with it; the candidates `LOAN_TERMS_ADDED`'s (the Loan's window splits concerning P). The entry's keys `loanId`, `closingDate`, `closingReason`; the year items unchanged. `termsChanges` keeps reading the closing as now. The reads (`attribution-reads.ts`) take the `CLOSED` record by `audit_record_entity_idx` after the Loan was read in the Realm.
4. **Part 2** (`domains/taxation/attribution-deposits.ts`, `depositSteps`, `depositPartOn`): the candidates are the counting closings of `year` (`CLOSED`, a retained amount, the closing date in `year`); per Tenant, every reconciliation that is or was `CONFIRMED`, at any date, walked with `replay`/`walk` as §58E's reconciliation kinds; per record P's state and part of each of the Tenant's candidate deposits on both sides, the PropertyReference derived from that side's `CONFIRMED` reconciliations' rent splits as `depositFactsOf` derives it now (one: that one; none: every view lists it; several: each candidate's). `partChanges` (`attribution-parts.ts`) applies §58G's `partMoved` (so `NOT_ATTRIBUTED` ↔ `NONE` is no change) and its fingerprint; items `sourceType: "DEPOSIT_CLOSING"`. **One change per record**, its items every moved deposit of the Tenant; the keys `reconciliationId`, `transactionId`, `mreTenantId`, `mreRentTerm` and **`securityDepositIds`** (sorted; see "Deviations" 1). An inconsistent reconciliation is named where the Tenant's deposit concerns P (P among its reconciliations' PropertyReferences, or D listed in P's view now), and once per entity together with §58E's (`ATTRIBUTION_HISTORY_INCONSISTENT`). The reads (`part-reads.ts`, `depositPartsOf`): the deposits, the Tenants' reconciliations and the rent splits' PropertyReferences in the Realm (the rent categories from the one constant `DEPOSIT_RENT_CODES` of `tax-source-facts.ts`, shared with `depositFactsOf`, so a reconciled Transaction's non-rent split on another PropertyReference counts in neither; owner review on #258), then the reconciliations' records by `audit_record_entity_idx`, in the view's and the command's snapshot.
5. **In the view:** the year flag `PROPERTY_PART_CHANGED` with the deposit kinds; the item flag on a deposit now in P's view (in a line, or in `notAttributed`). Levels by state, fingerprints, acknowledgements and withdrawals exactly as §58E and §58G. The figures are the deposit's as now derived.
6. **`CHANGE_AMBIGUOUS` now arises from real data** (§58G "As implemented" 6 named this as the first real case): a Tenant's first reconciliation, a January rent paid on 30 December matched after the year's end, is both `RECONCILIATION_CONFIRMED` (the rent 2027 → 2028) and `DEPOSIT_RECONCILIATION_CONFIRMED` (the deposit `NOT_ATTRIBUTED` → `ATTRIBUTED`) in one year of one PropertyReference: without `kind` `409 CHANGE_AMBIGUOUS` with both kinds; each acknowledged with its `kind` and its own fingerprint, each clearing only its own flag (tested on PostgreSQL data, `tax-statement-further-repository.test.ts`).
7. **The WEG economic plan** (question 1): no kind, and the plan's records are not read. Pinned: §58H's example (E1 `advanceDueDay` 1: due 2028-01-01, `proposedYear` 2028; E2 day 28: due 2027-12-28, no proposal; both voided: `NO_ECONOMIC_PERIOD`) keeps the debit in 2027 with its 250.00, raises neither `ATTRIBUTION_INPUT_CHANGED` nor `PROPERTY_PART_CHANGED`, and leaves `review.open` and `final` as before (pure under `DE_CASH_TIMING@1`, on PostgreSQL and through the HTTP API). A later `DE_CASH_TIMING` version that moves Hausgeld brings the kind with it.
8. **The examples' numbers** are tested: M's debit of 61.20 on 2028-01-03 (its period 2027-12-07 to 2028-01-06, 25 days in 2027) counts in 2027 before the closing and in 2028 after it (the nearest entry 2027-12-06, outside the window); 2027 flagged when recorded on 2028-02-15, both years when recorded on 2029-01-10, 2028 not on 31 December, flagged on 1 January; D's 300.00 out of P1's 2027 income by the match on 2028-02-10 and back by its release on 2028-02-20, P1 two entries, P2 none.
9. **ACC7 and ACC8 unchanged** (decided): both run unchanged and green; neither shows a flag of the new kinds. The examples run end to end in `tax-year-further-inputs.e2e.test.ts`.
10. **Tests:** `attribution-closing.test.ts` and `attribution-deposits.test.ts` (pure: the examples, the 31-December rule, a closing whose omitted entries were nobody's nearest, a `taxYear` override, the histories, `NO_RECONCILED_RENT` → P1 with no other view flagged, a deposit of another year, one with nothing retained, two deposits of one Tenant, the double record with its two fingerprints and `planAcknowledgement`), `attribution-further-view.test.ts` (the view: item and year flags, levels, `final`, figures, the inconsistency named once, the WEG plan's timing), `tax-statement-further-repository.test.ts` (both parts on PostgreSQL, the order of checks with the new kinds, `CHANGE_AMBIGUOUS`, idempotency, withdrawal, the items stored and audited, Realm isolation past the Tenant id, "no cash mutated", the WEG pin, the plans), `tax-statement-further-schema.test.ts` (0064's CHECKs and guard with counter-checks, `up`/`down`), `api/tax-statements.test.ts` (the new kinds, both DTO shapes), `tax-year-further-inputs.e2e.test.ts`. The mutations of "Counter-checks and mutations" each turn them red (the PR's table).
11. **Release note:** like VC-X-28's and VC-X-48's kinds, `LOAN_CLOSED` and the deposit kinds can reopen tax years previously shown as `final` on existing data, where a Loan was closed or a deposit's Tenant reconciled after the year's end and that moved an item's year or a deposit's view; acknowledging each change in each view clears it.

**Deviations from the body:**

1. The entry names **`securityDepositIds`** (a sorted list) instead of `securityDepositId`: one reconciliation record moves every deposit of its Tenant closed in the year, and one change per record keeps a record's change of one kind unique (two changes of one kind and one `auditRecordId` could not be told apart by `kind`). With one deposit, as in the example, the list has one entry.
2. The shape guard also binds a part item's `source_type` to its kind (item 1), which the body's guard ("the deposit kinds part items only") did not name but its schema test requires.

---

# 58I. The Deposit's Other Movers: Reopen and New Closing, and Split Corrections (VC-X-50, spec)

**Status:** implemented (VC-X-50, migration 0065; "As implemented (VC-X-50)" at the end of this section). **Open questions 1–7 decided by the owner on 2026-11-03** (chat; "Decided by the owner on 2026-11-03 (chat)" under "Open questions (decided)" at the end of this section): each as proposed (a reopen and the next closing each judged alone, "in no year" as a year `null`; a first closing recorded after the year's end flagged; no `sourceType` in the year item, the kind tells; `NOT_COUNTED` with `CLOSING_CHANGED` or `USE_CHANGED` an open item flag; the corrections under `PROPERTY_PART_CHANGED`; every correction or reversal after the year's end that changes P's sums of the year flagged; VC-X-50 after VC-X-49 as a whole, one migration, its own e2e test, ACC7 and ACC8 unchanged). Backlog VC-X-50, created by the owner's decision on §58H open question 3 („wie vorgeschlagen. Wiedereröffnung mit neuem Abschluss und Split-Korrekturen als neue Backlog-Zeile, jetzt anlegen, nicht in VC-X-49.“; Entscheidung des Projektinhabers, 2026-11-03). **Migration: 0065** (`0065_tax_year_deposit_and_correction_movers`, the next free number on main after VC-X-49's 0064; 0063 is VC-X-48's; Kysely's Migrator refuses a migration whose name sorts before one already applied, so the number is fixed only by the merge order). Productive AfA recording stays disabled; nothing here touches it. It amends §58E (Part 1's kinds; the year item may name no year; the acknowledgement table's CHECKs) and §58G (the part kinds), additively, and builds on VC-X-49 (§58H), whose text it does not change. Placement, signs, the per-owner arithmetic, the attribution of Loan interest (§58D), § 82b, VC-8-05's AfA, the 31-December rule and the rule for `final` are unchanged. **ACC7 and ACC8 stay unchanged; VC-X-50 has its own e2e test** (open question 7, decided as proposed, as for VC-X-48 and VC-X-49).

**Why a section of its own, after §58H:** VC-X-50 is a backlog item of its own; §58H names both movers under "Not a change here" and points to it.

The two movers, read against the code (paths below are relative to `services/de-backend/src/`):

| Input | What it moves | Fits | Proposal |
|---|---|---|---|
| (a) A deposit **reopened** and **closed anew** (§47.4) | the deposit's **year**: its tax year is its closing date's (§58A), and between a reopen and the next closing it is in no year | §58E Part 1 (the year shape), with a side that names no year (open question 1) | kinds `DEPOSIT_REOPENED`, `DEPOSIT_CLOSED` of `ATTRIBUTION_INPUT_CHANGED` |
| (b) A **split correction** (§35) moving a split to another PropertyReference | every split of the corrected Transaction between views: the original's splits stop counting, the replacement's start | §58G's part shape | kinds `TRANSACTION_CORRECTED`, `TRANSACTION_REVERSED` of `PROPERTY_PART_CHANGED` (open questions 5 and 6) |
| (b) for the **deposit** of the moved rent's Tenant | the deposit's view | already §58H's kinds: a reconciled rent split is released before it can be corrected, and matched again after | nothing new; a test pins it |

**The kind names follow the AuditRecord actions** they read (as `RECONCILIATION_CONFIRMED` and `LOAN_TERMS_ADDED` do) and are kept as they are; they live in the namespace of the flags' `kind` and of `change_kind`, separate from error reasons and other enums. `DEPOSIT_CLOSED` is also a `409` reason (`api/error-answers/security-deposit.ts:27`; `planVoid`, `domains/security-deposit/deposit.ts:153`; a split on a closed deposit, `domains/ledger/transaction-split.ts:185`), and `TRANSACTION_CORRECTED` is also a `NotCountingReason` of an acquisition cost (`domains/acquisition/cost.ts:21`). A client tells them apart by the field (`kind` in a flag entry or an acknowledgement, `reason` in an error), never by the value alone.

### As the code stands (main 15a695d, after VC-X-48; the file:line references re-read against main ff60600, after VC-X-49, #258)

**The deposit's closing and reopen.**

- **Close** (`infrastructure/postgres/security-deposit-closing.ts:21-72`) writes `CLOSED` on the entity `SecurityDeposit` (`security-deposit-rows.ts:23`) with `metadata` `{ closingDate, reason, closingNote, heldAtClosing }` (`security-deposit-closing.ts:65-69`, `closingJson` at `:141-146`). `planClose` (`domains/security-deposit/deposit.ts:180-202`) refuses a deposit that is not `ACTIVE` (`:191`, `409 DEPOSIT_NOT_ACTIVE`), so a closed deposit takes another closing **only through a reopen**; it refuses cash booked after `closingDate` (`:192-195`). Repeating the same closing is `UNCHANGED`, no record (`:182-190`).
- **Reopen** (`security-deposit-closing.ts:74-122`; `planReopen`, `deposit.ts:211-215`) sets `ACTIVE` and clears `closing_date`, `closing_reason`, `closing_note`, `held_at_closing` (`security-deposit-closing.ts:100-112`), and writes `REOPENED` with `metadata.cleared` = the closing it cleared (`:114-119`). The deposit's other records are `CREATED`, `AMENDED`, `VOIDED` (`security-deposit-store.ts:117`, `:241`, `:292`).
- **The retained amount** is computed from the **stored** `held_at_closing` (`retainedAmountOf`, `deposit.ts:218-221`; read in `tax-source-facts.ts:302-310`), never from the cash as now; no split may name a `CLOSED` deposit except a reversal (`domains/ledger/transaction-split.ts:182-185`). So a closed deposit's year and amount change only by a reopen and a new closing.
- **In the view:** `closedDepositsOf` (`infrastructure/postgres/tax-year-reads.ts:371-401`) reads the Realm's deposits with `status = 'CLOSED'` and `closing_date` in `year` (`:380-387`) that count by the deposit (`depositNotCounted(f, null)`, `:395`); `yearItems` lists one in P's view when its PropertyReference is P (`:349`); `buildTaxYearView` lists a `null` one not attributed (`domains/taxation/tax-year-view.ts:177-179`). A reopened deposit is in no year's view; reclosed, it is in its new closing date's year.
- **The old classification** stores the closing it classified; another date or amount makes it not count (`depositNotCounted`, `domains/taxation/deposit-closing.ts:70-84`, `CLOSING_CHANGED` at `:79-82`). The meaning then keeps the classification's `reviewState` and `treatment` (`:117-135`), the view places the item `UNCLASSIFIED` (`tax-year-items.ts:85`) with the meaning's flag `NOT_COUNTED` (`:202`), and adds `NEEDS_REVIEW`/`UNCLASSIFIED` only from the review state and treatment (`:137-138`). **`NOT_COUNTED` is informative in the review** (it is in none of `CONFIRMABLE`, `OPEN_ITEM_FLAGS`, `OPEN_YEAR_FLAGS`, `tax-year-review.ts:14-46`; `flagIsOpen`, `:68-84`). So the new year shows the deposit open (`NEEDS_REVIEW`, `UNCLASSIFIED`) only when it had no classification; with a confirmed classification of the old closing it is listed in `unclassified`, never summed, and **nothing holds the year open** (open question 4). §58C "As implemented" said "needing review with their `NOT_COUNTED` flag"; the review table did not name the flag. **Decided (open question 4):** `NOT_COUNTED` with `CLOSING_CHANGED` or `USE_CHANGED` is now an open item flag (§58C's review table and "As implemented" corrected; "As implemented (VC-X-50)" 6).
- **No code reads** the `CLOSED` or `REOPENED` records for tax.

**The split correction.**

- **A confirmed Transaction's splits are frozen**: `PUT …/splits` works only while `IMPORTED`, `UNREVIEWED`, `CLASSIFIED` (`SPLITTABLE_STATUSES`, `domains/ledger/transaction-split.ts:44`; `planSplits`, `:58-61`; `SPLITS_REPLACED`, `infrastructure/postgres/transaction-split-repository.ts:167`), and those Transactions never count for tax (`COUNTED = ['CONFIRMED', 'RECONCILED']`, `tax-source-facts.ts:36`; `countingSplits`, `:133-134`). A counting split moves to another PropertyReference only by a **correction**.
- **The correction** (`infrastructure/postgres/correction-repository.ts`) writes a reversal and, for `correct`, a replacement with new splits (new split ids), sets the original `CORRECTED` (`:138-162`) and writes **one** AuditRecord `CORRECTED` (or `REVERSED` without a replacement) on the original `Transaction` (`:175-184`), with `reversalTransactionId`, `replacementTransactionId` and `changes` (`:399-422`: `splits.from`/`splits.to` with each split's `propertyReferenceId`). The original and the reversal stop counting; the replacement counts.
- **A rent split with a `CONFIRMED` reconciliation cannot be corrected:** `planCorrection` answers `TRANSACTION_RENT_RECONCILED` (`domains/ledger/correct-transaction.ts:125-126`; the reconciliations read under the original's lock, `correction-repository.ts:105-120`). A reconciliation is made only on a counting, non-reversal Transaction (`domains/rent-reconciliation/reconciliation.ts:115`). So the sequence is always: release (`RentPaymentReconciliation` `RELEASED`), correct (`Transaction` `CORRECTED`), match the replacement (`CONFIRMED`).
- **The view reads a split by its own PropertyReference** (`tax-year-reads.ts:317`), not the Transaction's. A replacement whose original's split was classified and which has none of its own carries `CLASSIFICATION_ON_CORRECTED_SPLIT`, open (`tax-year-review.ts:25`) — in the view it **reaches**. The view it **leaves** loses the split's figure with no flag.

**What VC-X-28, VC-X-48 and VC-X-49 already give.**

- `ATTRIBUTION_INPUT_CHANGED`'s kinds and year item (`domains/taxation/attribution-rule.ts:5-21`): `yearBefore`, `yearAfter` are numbers; `movedItems` (`:44-54`) compares them; `recordedAfter` is the 31-December rule (`:42`). The item flag is put only on a `TRANSACTION_SPLIT` (`tax-year-items.ts:131-136`).
- `replay` (`attribution-history.ts:86-95`) replays an on/off history; `walk` (`:101-122`) the records of a group of entities. A deposit's history has a value (the closing), not only on/off.
- `PROPERTY_PART_CHANGED` (`attribution-parts.ts:22-27`; `partOn`, `:111-123`; `partMoved`, `:126-129`, a step between `NOT_ATTRIBUTED` and `NONE` not flagged, §58G open question 3, decided).
- The tables: 0060's `tax_year_acknowledgement` (`change_kind`, `change_entity_type`, `_kind_entity`, `migrations/0060_tax_year_acknowledgements.ts:35-54`) and `tax_year_acknowledgement_item` (`year_before`, `year_after` `NOT NULL`, `_moved` `year_before <> year_after`, `:68-75`); 0063's widened CHECKs (`0063_tax_year_part_acknowledgements.ts:35`), `tax_year_acknowledgement_part_item` (`source_type` `TRANSACTION_SPLIT`, `:52`) and the shape guard (`:90-105`). VC-X-49 (§58H) adds `LOAN_CLOSED`, the two deposit reconciliation kinds and `DEPOSIT_CLOSING` part items.

### Routes

**No new route.** §58E's acknowledgement routes serve the new kinds, with §58G's optional `kind`. `docs/development/api-inventory.md` is unchanged.

### Part 1: a deposit reopened and closed anew (`ATTRIBUTION_INPUT_CHANGED`)

| `kind` | AuditRecords read | Candidate items | The input before / after |
|---|---|---|---|
| `DEPOSIT_REOPENED` | `SecurityDeposit` `REOPENED` | the deposits of the Realm **attributed to P now** (their PropertyReference derived as §58A does, as now, is P) with at least one `CLOSED` record | the deposit's closing, replayed from its records in `(occurred_at, id)` order; its year on a side is the year of `closingDate` when closed with `retainedAmountOf` > 0, else **none** (`null`) |
| `DEPOSIT_CLOSED` | `SecurityDeposit` `CLOSED` | as above | as above |

- **One rule** (§58E Part 1): flagged in P's view of `year` when the two years differ (`null` counts as a value: `2027` and `null` differ), one of them is `year`, and the record lies after 31 December of `year` (`recordedAfter`). Each record is judged alone (open question 1).
- **The closing per side** comes from the records: `CLOSED` sets it from `metadata` (`closingDate`, `reason`, `heldAtClosing`; the retained amount by `retainedAmountOf`), `REOPENED` clears it, `CREATED` starts without one, `VOIDED` keeps none, `AMENDED` leaves it (only `ACTIVE` fields and `notes` change, §47.1).
- **The history:** consistent when the replay ends in the deposit's status and closing now (`closing_date`, `closing_reason`, `held_at_closing`), and each `REOPENED`'s `metadata.cleared` equals the closing it follows. Otherwise `ATTRIBUTION_HISTORY_INCONSISTENT` with `{ entityType: "SecurityDeposit", entityId }`, its records unused, its year as now (open, as today).
- **Only deposits attributed to P are candidates.** A deposit listed not attributed (`NO_RECONCILED_RENT` in every view, `SEVERAL_PROPERTY_REFERENCES` in each candidate's) is never summed, so its year moving moves no figure of any view; while it is in a year, `UNATTRIBUTED_ITEMS` holds that year open (since VC-X-51 also with a classification of an earlier closing, §58J). This follows §58G open question 3 (decided: `NOT_ATTRIBUTED` ↔ `NONE` is no part change).
- **The entry's keys:** `securityDepositId`, `mreTenantId`, `closingDate` (the record's: the new one for `DEPOSIT_CLOSED`, the cleared one for `DEPOSIT_REOPENED`), `reason`. `items: [{ sourceId, yearBefore, yearAfter }]`, with `sourceId` the deposit's id and a year `null` for "in no year" (open questions 1 and 3).
- **The item flag** of the same code goes on the deposit item now in `year` (attributed); `deriveItem`'s filter on `TRANSACTION_SPLIT` (`tax-year-items.ts:133`) is widened by the kind (a deposit kind's item is a `DEPOSIT_CLOSING`).
- **What it covers:**
  - a reopen after the year's end of a deposit closed in it (the year loses the item: `yearBefore` = `year`, `yearAfter` = `null`);
  - a closing after the year's end with a date in it, the first closing included (`null` → `year`; open question 2);
  - a reopen and a new closing in the same year with another amount: both records move the year to `null` and back, so both are flagged, although the year is the same at the end (the figure moved);
  - a reopen and a new closing with the same date and amount (a reopen by mistake): both flagged, the old classification counts again (`deposit-closing.ts:79-82`); two acknowledgements (open question 1).
- **Not a change:** a closing or reopen recorded before 31 December of the years it touches; a deposit with `RETURNED` or nothing retained on both sides (`null` to `null`); an amend (`notes`); a correction of the cash after the closing (`HELD_CHANGED_AFTER_CLOSING`, §47.4: the stored `held_at_closing` decides, `tax-source-facts.ts:302-310`); a deposit's PropertyReference moving (§58H's part kinds).
- **The classification is untouched:** a new closing still needs a new classification (§58A). Whether the new year holds a deposit with a confirmed classification of the old closing open was open question 4 (decided: it does, `NOT_COUNTED` with `CLOSING_CHANGED` is an open item flag); this section does not need it to flag the old year.

### Part 2: a split correction (`PROPERTY_PART_CHANGED`)

| `kind` | AuditRecords read | Candidate items | The input before / after |
|---|---|---|---|
| `TRANSACTION_CORRECTED` | `Transaction` `CORRECTED` | the splits of the corrected Transaction and of its replacement that P's view attributes or lists on either side (the split's PropertyReference is P; a `LOAN_INTEREST` split by §58D's sets) and whose tax year is `year` (§58A, derived now, as if counting) | before: the original's splits count, the replacement does not exist; after: the replacement's splits count, the original's do not |
| `TRANSACTION_REVERSED` | `Transaction` `REVERSED` | the original's splits, as above | before: the original's splits count; after: none |

- **P's part of a split** (§58G's states): `ATTRIBUTED` with `part` = its amount when its PropertyReference is P (a `LOAN_INTEREST` split: P's part by §58D, `partOn`), `NOT_ATTRIBUTED` where P's view lists it not attributed (§58D's `candidates`), `NONE` otherwise or when it does not count on that side. An original's split goes `ATTRIBUTED` → `NONE`, a replacement's `NONE` → `ATTRIBUTED`.
- **The rule (open question 6's proposal):** flagged in P's view of `year` when the record lies after 31 December of `year` and, for some financial category and direction, the sum of P's parts of the splits with tax year `year` differs between the two sides. The items are then every candidate split whose state or part moved (`partMoved`). So a correction that only fixes a description or the Transaction's own `propertyReferenceId` (the view reads the split's, `tax-year-reads.ts:317`) raises nothing, and one that moves a split from P1 to P2 raises the flag in both views.
- **A booking date corrected across the year's edge** is covered by the same sums: the original's split leaves `year`, the replacement's counts in another year. It is a part change in the year it leaves (and in the year it reaches, if that year has ended too), not a year kind: the item is a new split, so §58E's "the same item, another year" does not hold.
- **The entry's keys:** `transactionId` (the original), `reversalTransactionId`, `replacementTransactionId` (`null` for `TRANSACTION_REVERSED`), `reason` (the correction's). `items: [{ sourceType: "TRANSACTION_SPLIT", sourceId, taxYear, stateBefore, partBefore, stateAfter, partAfter }]` (§58G's shape, unchanged).
- **A chain:** a replacement corrected again is its own record; each step is judged alone (the original of the step against its replacement).
- **The history:** a Transaction has at most one `CORRECTED` or `REVERSED` record (`CORRECTED` is final, `ALREADY_CORRECTED`, `correct-transaction.ts:106-114`). It is consistent when the status now is `CORRECTED` with exactly one such record and the record's `reversalTransactionId`/`replacementTransactionId` equal the Transaction's links; otherwise `ATTRIBUTION_HISTORY_INCONSISTENT` with `{ entityType: "Transaction", entityId }`, the record unused.
- **The deposit of the moved rent's Tenant** needs no kind here. The reconciliation is released before the correction and the replacement matched after it (above), and §58H's `DEPOSIT_RECONCILIATION_RELEASED`/`_CONFIRMED` judge exactly those records (the PropertyReference of the released reconciliation's split read from the original, whose splits stay stored). A test pins that a correction moving a Tenant's only reconciled rent from P1 to P2 flags the deposit in P1 (release) and P2 (match) by §58H and raises no deposit item under the correction's kind.
- **The rent's year** is §58E's: release and match are `RECONCILIATION_RELEASED`/`_CONFIRMED`, flagged only when they move the year (a split in a window at the year's edge).
- **The classification is untouched:** the replacement's split keeps P7-D2's `CLASSIFICATION_ON_CORRECTED_SPLIT` (open) where its original was classified. The fingerprint and the sums read the ledger (financial category, direction, amount), not the classification.
- **Not a change:** a correction recorded before 31 December of the years it touches; `SPLITS_REPLACED` (never on a counting Transaction); a reconciliation's records (§58E, §58H).

### In the view (additive)

- **`ATTRIBUTION_INPUT_CHANGED`** gains the kinds `DEPOSIT_REOPENED`, `DEPOSIT_CLOSED` (year shape; a year may be `null`) and the item flag on a deposit item now in `year`.
- **`PROPERTY_PART_CHANGED`** gains the kinds `TRANSACTION_CORRECTED`, `TRANSACTION_REVERSED` (part shape) and the item flag on a split item now in P's view of `year` (attributed, or in `notAttributed`).
- **Levels by state, fingerprints, acknowledgements and withdrawals** exactly as §58E and §58G.
- **The snapshot** (§58C "One snapshot") gains the Realm's deposits with a `CLOSED` record and their `SecurityDeposit` records, and the Realm's `CORRECTED` Transactions with a split (of the original or of the replacement) that can count in `year` for P, with their records.
- **`ATTRIBUTION_HISTORY_INCONSISTENT`** gains the entity types `SecurityDeposit` and `Transaction`.

### The fingerprint

As §58E Part 2 for the year kinds (`{ propertyReferenceId, year, auditRecordId, kind, items }`, items sorted by `sourceId`; a `null` year is `null` in the canonical JSON) and as §58G for the part kinds (the parts as exact cents). **No change to an existing kind's fingerprint:** the year item gains no key (open question 3), so no acknowledgement stored today re-opens.

### Acknowledging a change (§58E Part 2, §58G, reused)

`POST …/tax-years/{year}/acknowledgements` with §58G's body; `kind` one of the new kinds too.

```json
{
  "auditRecordId": "6f1c2a9e-0000-4000-8000-000000000501",
  "kind": "DEPOSIT_REOPENED",
  "expectedFingerprint": "5d2b8f0e4a6c1e3b7d9f0a2c4e6b8d1f3a5c7e9b0d2f4a6c8e1b3d5f7a9c0e2b",
  "reason": "Erklärung 2027 noch nicht abgegeben; Kaution nach Teilverzicht neu abgerechnet (synthetisch)"
}
```

- **Order of checks:** §58G's, unchanged; step 3 derives the new kinds too. `CHANGE_AMBIGUOUS` does not arise from the new kinds' own records (a `SecurityDeposit` record is only a year change, a `Transaction` record only a part change); it stays possible for §58H's reconciliation record.
- **Idempotency, `If-Match`, one change per request, withdraw:** unchanged. The `ACKNOWLEDGED` AuditRecord carries the items in their shape (a `null` year as `null`).

### In the database (migration: the next free number at implementation)

On the tables of 0060, 0063 and VC-X-49's migration:

- **`tax_year_acknowledgement`:** `change_kind`'s CHECK gains `DEPOSIT_REOPENED`, `DEPOSIT_CLOSED`, `TRANSACTION_CORRECTED`, `TRANSACTION_REVERSED`; `change_entity_type`'s gains `SecurityDeposit`, `Transaction`; `tax_year_acknowledgement_kind_entity` binds `SecurityDeposit` to the two deposit kinds and `Transaction` to the two correction kinds (dropped and re-added under their names, as 0063).
- **`tax_year_acknowledgement_item`:** `year_before` and `year_after` become nullable (the range CHECKs stay for a value); `_moved` becomes `year_before IS DISTINCT FROM year_after`; a new CHECK `tax_year_acknowledgement_item_some_year`: `num_nonnulls(year_before, year_after) >= 1`.
- **The shape guard** (`tax_year_acknowledgement_item_shape`, 0063): the deposit kinds take year items only, the correction kinds part items only; **a `null` year only under a deposit kind** (read from the acknowledgement's `change_kind`); refused otherwise.
- **`tax_year_acknowledgement_part_item`:** unchanged (`TRANSACTION_SPLIT` is there; `DEPOSIT_CLOSING` comes with VC-X-49).
- **`down`** restores the CHECKs and `NOT NULL`; with an acknowledgement of a new kind or a year item with a `null` year present it **refuses** (a person's statement is never dropped silently, as 0060).
- **No column** on `security_deposit`, `ledger_transaction`, `transaction_split`, `rent_payment_reconciliation` or `tax_classification`.

### Error answers

None new. `CHANGE_NOT_FLAGGED`, `CHANGE_AMBIGUOUS`, `ATTRIBUTION_CHANGE_DIFFERS` as §58E and §58G.

### Examples (synthetic)

**(a) A deposit reopened and closed anew in another year.** P1 owned by A `"1/1"`. Tenant T's rent is booked on P1 and reconciled during 2027, so T's deposit D is attributed to P1. D held 900.00; 600.00 is repaid on 2027-12-15, and D is closed on **2027-12-20** `RETAINED`, `heldAtClosing` 300.00, retained **300.00**, classified `RETAINED_DEPOSIT_DAMAGES` / `INCOME` (`USER_CONFIRMED`). P1's 2027 view has the line `RETAINED_DEPOSIT_DAMAGES` 300.00.

- **On 2028-02-12** D is reopened (part of the claim is waived). D is `ACTIVE`, in no year: P1's 2027 income falls by 300.00, and D is in no list of 2027.
- **On 2028-02-14** a repayment of 50.00 booked on 2028-01-10 is linked to D, and D is closed again with `closingDate` **2028-01-10**, `RETAINED`, `heldAtClosing` 250.00: retained **250.00**, tax year **2028**.
- **P1's 2027:** `ATTRIBUTION_INPUT_CHANGED`, open, one entry `DEPOSIT_REOPENED` with `items: [{ sourceId: D, yearBefore: 2027, yearAfter: null }]`. The `CLOSED` record (`null` → 2028) touches neither side's 2027 and is not an entry of 2027.
- **P1's 2028:** the `CLOSED` record was made during 2028: not flagged. D is in P1's 2028 view, `counts: false`, in `unclassified` with `NOT_COUNTED` (`CLOSING_CHANGED`; the classification is of 2027-12-20 and 300.00), its review state `USER_CONFIRMED`: before VC-X-50 nothing held 2028 open through D; decided (open question 4): `NOT_COUNTED` is open, so 2028 is not final until D is classified anew. A new classification superseding the old one puts 250.00 in 2028's line.
- **Acknowledged** in 2027 (`kind` `DEPOSIT_REOPENED`, the entry's fingerprint): informative, 2027 final again if nothing else is open. Acknowledging the `CLOSED` record in 2027 answers `409 CHANGE_NOT_FLAGGED`.
- **Variant, a reopen by mistake:** closed again on 2028-02-14 with 2027-12-20 and 300.00 (no further cash). A second entry in 2027, `DEPOSIT_CLOSED` with `items: [{ sourceId: D, yearBefore: null, yearAfter: 2027 }]`; the old classification counts again (same closing), 300.00 is back in P1's 2027 line. Two acknowledgements; under open question 1's alternative, none.
- **Variant, the same year and another amount:** the 50.00 repayment booked on 2027-12-18, D closed again on 2028-02-14 with 2027-12-20 and 250.00. Both records are entries of 2027 (2027 → `null`, `null` → 2027); D's old classification no longer counts, D is in 2027's `unclassified`, 2027's income is 300.00 lower until D is classified anew.

**(b) A rent split corrected to another PropertyReference.** P1 owned by A `"1/1"`, P2 owned by B `"1/1"`. Tenant U rents a flat in P2. An inflow X of 950.00, booked on **2027-11-03**, has one split S1 `RENT_BASE` 950.00 on **P1** (a booking error), reconciled (`CONFIRMED` on 2027-11-05) to U's term 2027-11. S1 is classified `RENT` / `INCOME` (`USER_CONFIRMED`). P1's 2027 `RENT` line includes the 950.00.

- **On 2028-03-02** the reconciliation is released, X is corrected (replacement Y, booked 2027-11-03, one split S2 `RENT_BASE` 950.00 on **P2**), and Y is matched to U's term 2027-11. Release and match move no year (a booking in November; §58E raises nothing).
- **P1's 2027:** the `RENT` line falls by 950.00; `PROPERTY_PART_CHANGED`, open, one entry `TRANSACTION_CORRECTED` (`transactionId` X, `replacementTransactionId` Y) with `items: [{ sourceType: "TRANSACTION_SPLIT", sourceId: S1, taxYear: 2027, stateBefore: "ATTRIBUTED", partBefore: "950.00", stateAfter: "NONE", partAfter: null }]`.
- **P2's 2027:** the `RENT` line grows by 950.00; one entry `TRANSACTION_CORRECTED` with `items: [{ sourceType: "TRANSACTION_SPLIT", sourceId: S2, taxYear: 2027, stateBefore: "NONE", partBefore: null, stateAfter: "ATTRIBUTED", partAfter: "950.00" }]`, the item flag on S2; S2 also carries `CLASSIFICATION_ON_CORRECTED_SPLIT` (open) until classified.
- **With a deposit:** had U a deposit E closed on 2027-12-20 (after the November rent) with 200.00 retained, and S1 been U's only reconciled rent, the release makes E `NO_RECONCILED_RENT` (P1: `ATTRIBUTED` 200.00 → `NOT_ATTRIBUTED`, §58H's `DEPOSIT_RECONCILIATION_RELEASED`, flagged), and the match attributes it to P2 (P2: `NOT_ATTRIBUTED` → `ATTRIBUTED` 200.00, `DEPOSIT_RECONCILIATION_CONFIRMED`, flagged; P1 `NOT_ATTRIBUTED` → `NONE`, not). The correction's entry has no deposit item.
- **Variant, an amount only:** X corrected to 905.00 on P1. Under open question 6's proposal P1's 2027 is flagged (the `RENT_BASE` inflow sum 950.00 → 905.00; items S1 and S2); under its alternative, not. A description-only correction raises nothing under both.

### The effect on `final`, ACC7 and ACC8

- **The rule stays §58C's.** A year with a reopen, a late closing or a correction after its end that changed it is not final until each change is acknowledged; this can turn a `final: true` of today into `false` after deployment (the intended correction; a release note as VC-X-28's and VC-X-48's).
- **What an acknowledgement does not replace** (§58E, decided 2026-11-02): it classifies no deposit and no replacement split, changes no figure and no stage of §60A.
- **ACC7 and ACC8 unchanged** (open question 7's proposal): neither reopens a deposit or corrects a Transaction after the end of a year it would change (as the tests' clock runs). Both run unchanged; **a flag appearing there is a finding to report and explain, not to suppress.**

### Performance

- **Deposits:** the Realm's deposits with a `CLOSED` record that are attributed to P (a handful; the attribution as `depositFactsOf` reads it, `tax-source-facts.ts:263-322`) and their `SecurityDeposit` records by `audit_record_entity_idx`, after the deposits were selected in the Realm.
- **Corrections:** the Realm's `CORRECTED` Transactions whose own split **or whose replacement's split** is on P (or of a candidate Loan) and can count in `year` (booked in it, in its windows, or overridden to it), with the splits of both; one AuditRecord each by `audit_record_entity_idx`. A plan test reads them inside the view's snapshot.

### The code that changes (pointers)

- **`domains/taxation/attribution-rule.ts`:** the kinds `DEPOSIT_REOPENED`, `DEPOSIT_CLOSED`, entity type `SecurityDeposit`; `ChangeItem`'s years `number | null` for the deposit kinds; `movedItems` compares with `null` as a value.
- **`domains/taxation/attribution-history.ts`:** `depositClosingChanges` (a replay with the closing as the state, not `replay`'s on/off).
- **`domains/taxation/attribution-parts.ts`:** `correctionPartChanges` (the per-category, per-direction sums and the items), the part kinds gain `TRANSACTION_CORRECTED`, `TRANSACTION_REVERSED`, entity type `Transaction`.
- **`domains/taxation/tax-year-items.ts`:** the item flag of `ATTRIBUTION_INPUT_CHANGED` on a deposit item (`:131-136`).
- **`infrastructure/postgres/attribution-reads.ts`, `part-reads.ts`:** the deposits and their records, the corrections and their records, in the view's snapshot, every entity selected in the Realm first; the command (`tax-statement-repository.ts`) the same in its own.
- **Migration** `<n>_tax_year_deposit_and_correction_movers` (above).
- **No change:** `security-deposit-closing.ts`, `correction-repository.ts`, `deposit-closing.ts`, `rent-reconciliation-repository.ts`, `api-inventory.md`.

### Tests the implementation needs

- **Domain (pure):** example (a) with its numbers (2027 flagged by the reopen only, 2028 not; the record on 31 December and on 1 January); both variants (two entries; the same year with another amount); a first closing recorded after the year's end (open question 2); `RETURNED` on both sides (nothing); a deposit not attributed (no candidate); an inconsistent history (`ATTRIBUTION_HISTORY_INCONSISTENT` with `SecurityDeposit`: a `CLOSED` deposit without a record, a `REOPENED` whose `cleared` differs); example (b) (P1 and P2 flagged, items and parts); a reversal; a chain of two corrections; a description-only and a Transaction-`propertyReferenceId`-only correction (nothing); a booking date corrected across the year's edge (the year left flagged, the year reached flagged only if ended); a `LOAN_INTEREST` split corrected (P's part by §58D); a `taxYear` override; the fingerprints (a `null` year; existing kinds' fingerprints byte for byte unchanged); levels and `final`.
- **Repository (PostgreSQL):** the order of checks with the new kinds; idempotency; withdraw; one snapshot; **schema past the repository**, each with a counter-check: a deposit kind with another entity type or with a part item, a correction kind with a year item, a `null` year under a non-deposit kind, both years `null`, equal years; Realm isolation (another Realm's deposits, Transactions and records never read; their ids `CHANGE_NOT_FLAGGED`); "no cash mutated" around every view; the plans; `up`, `down`, `down` refusing with a row of a new kind or a `null` year.
- **Only the replacement on P, or only it in `year`** (repository and plan test): example (b) read from P2's view (only Y's split S2 is on P2; X must be selected through its replacement, else P2 is not flagged), and an original booked on 2026-06-15 on P corrected after the end of 2027 to 2027-06-15 (only the replacement counts in 2027; P's 2027 is flagged, the original found through its replacement); each with a counter-check that a correction with neither split on P is not read.
- **The deposit under a correction:** example (b)'s variant with E: §58H's two kinds flag P1 and P2, the correction's entry has no deposit item.
- **API:** the DTO of both shapes for the new kinds, a `null` year in the year shape.
- **End to end** (`tax-year-deposit-movers.e2e.test.ts`, its own; synthetic values only, a settable clock): examples (a) and (b) through the HTTP API (D reopened and closed again, 2027 acknowledged, the `CLOSED` record refused in 2027 with `CHANGE_NOT_FLAGGED`; X corrected from P1 to P2, both views acknowledged), **Realm isolation** and **no cash mutated** around them. ACC7 and ACC8 unchanged.

### Counter-checks and mutations

**Counter-checks:** no deposit leaving or reaching a closed year without the flag; no split leaving or reaching a closed year's view by a correction without the flag; no flag where the sums did not change; no figure changed by an acknowledgement; nothing written by a view.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte):

- the reopen's side taken as the closing before it (no `null`), or the `REOPENED` records ignored;
- the 31-December rule dropped for the deposit kinds or the correction kinds;
- `null` compared as equal to every year (or `movedItems` left on `!==` of numbers only, the reopen missed);
- the deposit's closing taken as now for both sides;
- the deposit candidates widened to deposits not attributed (every view of the Realm flagged for a `NO_RECONCILED_RENT` deposit);
- the correction's "after" side keeping the original's splits (nothing flagged), or the sums taken per Transaction instead of per financial category and direction (a category or direction change missed);
- the correction's items without the replacement's splits (P2 not flagged);
- the shape guard's `null` check dropped (a `null` year accepted under `RECONCILIATION_CONFIRMED`);
- the Realm filter dropped from the deposit or the correction reads.

### Invariant suite (with the implementation)

§44's row **no silent move of a year** gains the deposit's reopen and closing; §58G's row **no silent move of a part** gains the correction.

### Open questions (decided)

1. **A reopen and the next closing: each alone, or as a pair.** **Decided (as proposed):** each record alone (§58E's rule, "each change is judged alone"), with "in no year" as a year `null` between them: a reopen after the year's end flags the year it leaves at once, even if the deposit is never closed again; a reopen by mistake and the same closing again are two entries (over-flagging only keeps a year open until acknowledged; §58E open question 5's reasoning, decided). **Alternative (not taken):** a pair: once closed again, the reopen and the next closing are one change keyed by the `CLOSED` record (the year before the reopen against the year after the closing, so the same closing again raises nothing and the year item never names `null` then); a reopen not followed by a closing stays a change with `yearAfter: null` until it is. Less noise, but an acknowledged reopen disappears when the deposit is closed again, and a same-year closing with another amount raises nothing.
2. **A first closing recorded after the year's end.** **Decided (as proposed):** flag it (`null` → `year`): DE does not know whether the return was filed without the retained amount, as for a reconciliation confirmed late in the normal course (§58E open question 5, decided). **Alternative (not taken):** a `CLOSED` record that is the deposit's first is not a change (only a closing after a reopen moves a year); less noise for the common case of a tenancy ending in December and settled in January.
3. **The year item names no source type.** **Decided (as proposed):** none: the kind tells (a deposit kind's items are deposits, every other year kind's are splits), so the year shape, its table and every stored acknowledgement's fingerprint stay as they are. **Alternative (not taken):** `sourceType` in every year item (`TRANSACTION_SPLIT`, `DEPOSIT_CLOSING`) and a `source_type` column in `tax_year_acknowledgement_item`, as the part shape has; clearer for a client, but the fingerprint of every year kind changes, so every stored acknowledgement re-opens once.
4. **The new year with a confirmed classification of the old closing.** Before VC-X-50 `NOT_COUNTED` (`CLOSING_CHANGED`) was informative (`tax-year-review.ts:14-46`, `:68-84`), so a deposit closed anew with another date or amount and an old `USER_CONFIRMED` classification is listed in `unclassified`, never summed, and holds nothing open. **Decided (as proposed):** make `NOT_COUNTED` with `CLOSING_CHANGED` (and §58C's `USE_CHANGED`, the same case for a use) an open item flag in §58C's review table, so the new year cannot be final until the deposit is classified anew; a schema-free change of `tax-year-review.ts` in this item. **Alternative (not taken):** leave it informative and only correct §58C's "As implemented" wording ("needing review"); the year's figures do not include the deposit either way, and the person sees it in `unclassified`.
5. **The flag for a correction.** **Decided (as proposed):** §58G's `PROPERTY_PART_CHANGED` with the kinds `TRANSACTION_CORRECTED`, `TRANSACTION_REVERSED`: a correction moves figures between views (and out of a view), which is what the part shape records. **Alternative (not taken):** a code of its own, `LEDGER_CORRECTED_AFTER_YEAR_END`, with the part shape: a correction is a ledger act with its own reason and AuditRecord, not an attribution input, and a client could tell it apart by code.
6. **Which corrections are flagged.** **Decided (as proposed):** every correction or reversal recorded after the year's end that changes, for some financial category and direction, P's sum of the splits with tax year `year` (a split moved to another PropertyReference, the backlog's case, and equally an amount, category, direction or booking date across the year's edge; a description-only correction raises nothing). **Alternative (not taken):** only a correction that moves a split to another PropertyReference (the sets of PropertyReferences of the original's and the replacement's splits differ); the other corrections keep changing a closed year silently, to be taken by a later row.
7. **Order, migration and tests.** **Decided (as proposed):** after VC-X-49 (it widens the same CHECKs, and the deposit side of (b) relies on §58H's kinds), as a whole, with one migration; its own e2e test `tax-year-deposit-movers.e2e.test.ts`; ACC7 and ACC8 unchanged (as decided for VC-X-48 and VC-X-49). **Alternative (not taken):** Part 1 (the deposit's year) first, on its own (it needs only 0060's tables and 0063's shape guard), Part 2 after VC-X-49.

**Decided by the owner on 2026-11-03 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-03“; for open questions 1–7 above at once):
„Alle 7 wie vorgeschlagen umsetzen“ (each proposal: (1) each record alone, "in no year" as a year `null`; (2) a first closing recorded after the year's end flagged; (3) no `sourceType` in the year item, the kind tells; (4) `NOT_COUNTED` with `CLOSING_CHANGED` and `USE_CHANGED` an open item flag, so the new year is not final until reclassified; (5) the corrections under `PROPERTY_PART_CHANGED`; (6) every correction or reversal after the year's end that changes the property's sums in the year flagged; (7) after VC-X-49 as a whole, one migration, its own e2e test `tax-year-deposit-movers.e2e.test.ts`, ACC7 and ACC8 unchanged)

**Still open (owner):** none. Open questions 1–7 are decided (2026-11-03, above), each as proposed, so the body's proposals are the decisions and the alternatives are not taken.

### As implemented (VC-X-50)

Implemented as specified, with the owner's decisions of 2026-11-03 (questions 1–7, each as proposed; „Entscheidung des Projektinhabers, 2026-11-03“): Part 1 and Part 2 together, after VC-X-49, with one migration. Productive AfA recording stays disabled; nothing here touches it. No route changed; `docs/development/api-inventory.md` is unchanged.

1. **Migration 0065** (`0065_tax_year_deposit_and_correction_movers`, the next free number on main after 0064): `tax_year_acknowledgement`'s `change_kind` gains `DEPOSIT_REOPENED`, `DEPOSIT_CLOSED`, `TRANSACTION_CORRECTED`, `TRANSACTION_REVERSED`, `change_entity_type` gains `SecurityDeposit`, `Transaction`, and `_kind_entity` binds `SecurityDeposit` to the two deposit kinds and `Transaction` to the two correction kinds (dropped and re-added under their names, as 0063 and 0064). `tax_year_acknowledgement_item.year_before`/`year_after` become nullable (0060's range CHECKs hold for a value), `_moved` becomes `year_before IS DISTINCT FROM year_after`, and `_some_year` (`num_nonnulls(year_before, year_after) >= 1`) is new. The shape guard (`tax_year_acknowledgement_item_shape`, replaced as in 0064): the deposit kinds take year items only, the correction kinds `TRANSACTION_SPLIT` part items only, and **a year item with a `null` year only under a deposit kind** (read from the acknowledgement's `change_kind`; the field of `NEW` read in a nested branch per table, as 0064). `tax_year_acknowledgement_part_item` is unchanged. `down` refuses while an acknowledgement of one of the four kinds or a year item with a `null` year exists, else restores `NOT NULL`, 0060's `_moved`, and 0064's CHECKs and guard (by running 0064's `up`, which drops and re-adds them by name). No column on `security_deposit`, `ledger_transaction`, `transaction_split`, `rent_payment_reconciliation` or `tax_classification`. The `down` tests of 0060, 0063 and 0064 roll 0065 back first, as the Migrator would.
2. **Part 1** (`domains/taxation/attribution-reopen.ts`, `depositClosingChanges`, `replayClosing`, `closingYear`): the deposit's closing replayed from its `SecurityDeposit` records in `(occurred_at, id)` order (`CLOSED` from its metadata, `REOPENED` clears it and must clear the closing it follows, `CREATED` only first, `VOIDED` with no closing, `AMENDED` leaves it); the end must be the row's status and closing now (`closing_date`, `closing_reason`, `held_at_closing`). A side's year is the closing date's year when the closing retains an amount (`RETAINED`, held > 0, as `retainedAmountOf`), else `null`. Each `CLOSED`/`REOPENED` record judged alone by §58E's rule with `movedItems`, which now compares `null` as a value of its own. The entry's keys `securityDepositId`, `mreTenantId`, `closingDate`, `reason` (the record's closing: the new one for `DEPOSIT_CLOSED`, the cleared one for `DEPOSIT_REOPENED`); items `{ sourceId, yearBefore, yearAfter }` with a year `null`. `ChangeItem`'s years are `number | null`; the fingerprint is §58E's, unchanged for every existing kind (tested byte for byte).
3. **Part 2** (`domains/taxation/attribution-corrections.ts`, `correctionSteps`, `splitPartOn`, `correctionRecordOf`): per corrected Transaction, its one record judged by the 31-December rule; P's part of each split whose tax year is `year` on the side it counts (the original's before, the replacement's after; `ATTRIBUTED` with its amount on P, a `LOAN_INTEREST` split by its Loan's `VALID` sets now with `partOn`, else `NONE`); flagged when, for some financial category and direction, the sum of P's attributed parts differs between the sides; the items every split whose part moved (`partMoved`). `partChanges` (`attribution-parts.ts`) adds the fingerprint (§58G's, unchanged). The entry's keys `transactionId`, `reversalTransactionId`, `replacementTransactionId` (`null` for `TRANSACTION_REVERSED`), `reason`. `partOn`, `partMoved` and the part states moved into `attribution-part-rule.ts` (re-exported unchanged from `attribution-parts.ts`), so the new module imports no value from `attribution-parts.ts` (the architecture test forbids a value-import cycle).
4. **The reads** (`infrastructure/postgres/mover-reads.ts`, in the view's and the command's snapshot): `depositClosingHistoriesOf` selects the Realm's deposits whose Tenant's `CONFIRMED` rent is booked on P, keeps those attributed to P now (`depositFactsOf`'s derivation: one PropertyReference, P's), and of those every one with a `CLOSED` record or `CLOSED` now, then their records by `audit_record_entity_idx` (`attributionInputOf` adds them as `deposits`). `correctionHistoriesOf` selects the Transactions with a split on P or of a Loan with a `VALID` set naming P, booked in `year`'s window or overridden to it, that are `CORRECTED` (the original) or a `REPLACEMENT` (its original found through it), then the originals, their reversal and replacement links, both Transactions' splits with their tax year by `meaningsOf` (§58A as the list derives it now), the Loans' sets, and the originals' `CORRECTED`/`REVERSED` records by `audit_record_entity_idx` (`partChangeInputOf` adds them as `corrections`; it takes the PropertyReference, the registry and `today` for it). `recordsOf` and `history` moved into `audit-history-reads.ts` (re-exported from `attribution-reads.ts`) for the same reason as item 3.
5. **In the view:** the item flag `ATTRIBUTION_INPUT_CHANGED` goes on a deposit item now in `year` for a deposit kind and on a split for every other kind (`isDepositYearKind`; the kind tells, question 3); `PROPERTY_PART_CHANGED`'s item flag now also goes on a listed split a correction moved. `ATTRIBUTION_HISTORY_INCONSISTENT` names `SecurityDeposit` and `Transaction`.
6. **`NOT_COUNTED`** (question 4): open in the review when `details.reason` is `CLOSING_CHANGED` (a deposit closed anew since its classification) or `details.notCountedReason` is `USE_CHANGED` (a WEG use changed since its classification), `notCountedIsOpen` in `tax-year-review.ts`; every other reason (a source that does not count: `NOT_CLOSED`, `NOTHING_RETAINED`, `USE_REMOVED`, `ASSESSMENT_VOID`, a split's Transaction status) stays informative. Schema-free. The full suite (ACC7 and ACC8 included) ran unchanged and green with it.
7. **The deposit under a correction** is §58H's, as the body says: a test on PostgreSQL pins that the release flags E in P1 (`DEPOSIT_RECONCILIATION_RELEASED`), the match of the replacement flags it in P2 (`DEPOSIT_RECONCILIATION_CONFIRMED`), and the correction's entry has split items only.
8. **The examples' numbers** are tested: (a) D 900.00, 600.00 repaid, closed 2027-12-20 with 300.00, reopened on 2028-02-12 (2027 → `null`, flagged in 2027), the 50.00 of 2028-01-10, closed again on 2028-02-14 with 2028-01-10 and 250.00 (not flagged in 2028; `null` → 2028 touches no side of 2027, acknowledging it in 2027 answers `409 CHANGE_NOT_FLAGGED`); 2028 open through `NOT_COUNTED` until D is classified anew, then 250.00 in its line; both variants; (b) S1 950.00 on P1 corrected to S2 on P2 on 2028-03-02 (P1 `ATTRIBUTED` 950.00 → `NONE`, P2 `NONE` → `ATTRIBUTED` 950.00, P2 found through the replacement), the amount-only variant (S1 and S2), a description-only correction (nothing), a booking date 2026-06-15 → 2027-06-15 (2027 found through the replacement), a reversal, a chain, a Loan's interest split (3/5 of 100.00 → 3/5 of 120.00), a `taxYear` override.
9. **ACC7 and ACC8 unchanged** (decided): both run unchanged and green; neither shows a flag of the new kinds, and `NOT_COUNTED`'s new level changes neither. The examples run end to end in `tax-year-deposit-movers.e2e.test.ts`.
10. **Tests:** `attribution-reopen.test.ts`, `attribution-corrections.test.ts` (pure: the examples, the 31-December rule, the histories, the fingerprints), `attribution-movers-view.test.ts` (the view: item and year flags, levels, `final`, figures, `NOT_COUNTED`'s levels), `tax-statement-movers-repository.test.ts` (both parts on PostgreSQL, the order of checks, idempotency, withdrawal, the items stored and audited with `null`, a deposit not attributed, the inconsistent histories, the deposit under a correction, Realm isolation past the Tenant id, "no cash mutated", the plans), `tax-statement-movers-schema.test.ts` (0065's CHECKs and guard with counter-checks, `up`/`down`), `api/tax-statements.test.ts` (the new kinds, a `null` year in the DTO), `tax-year-deposit-movers.e2e.test.ts`. The mutations of "Counter-checks and mutations" each turn them red (the PR's table), except the Realm filter of a read that a second filter covers: the deposit select's (masked by `depositFactsOf`'s own Realm filter; both dropped turn the Realm isolation test red) and the correction select's (the splits on P are of P's Realm by the composite foreign key of 0008, so no other Realm's split can be selected).
11. **Release note:** like VC-X-28's, VC-X-48's and VC-X-49's kinds, the new kinds can reopen tax years previously shown as `final` on existing data, where a deposit was reopened or closed, or a Transaction corrected or reversed, after the year's end in a way that moved it; and `NOT_COUNTED` with `CLOSING_CHANGED` or `USE_CHANGED` now keeps a year from being final until the source is classified anew. Acknowledging each change in each view clears the former; a new classification clears the latter.

**Deviations from the body:**

1. **A deposit `CLOSED` now without a `CLOSED` record** is read too (the body's candidates have "at least one `CLOSED` record"), so the body's own test case "a `CLOSED` deposit without a record" is `ATTRIBUTION_HISTORY_INCONSISTENT` rather than unseen.
2. **Where an inconsistent history is named:** a deposit where its year now, or the year of a closing one of its records names, is `year`; a corrected Transaction where one of its splits is P's (`ATTRIBUTED` or `NOT_ATTRIBUTED`) in `year` on the side it counts. The body does not say where; naming it in every year of P would hold every year open for one broken record.
3. **The history of a correction** also requires the record's `reversalTransactionId` to equal the Transaction's reversal link, and a `REVERSED` record to have no replacement link (the body names the links in general).

---

# 58J. An Unattributed Deposit Closed Anew Since Its Classification (VC-X-51, implemented: no migration)

**Status:** implemented (VC-X-51, no migration; "As implemented (VC-X-51)" at the end of this section). **Open questions 1–4 decided by the owner on 2026-11-03** (chat; "Decided by the owner on 2026-11-03 (chat)" under "Open questions (decided)" at the end of this section): each as proposed (§58C's views unchanged; `UNATTRIBUTED_ITEMS` counts it; the filter without `d.counts`, pinned by a repository test; a small PR of its own, no migration, its own e2e test, ACC7 and ACC8 unchanged). Backlog VC-X-51, created from the review of #259 (Claude Code, posted under the owner's account), 2026-11-03 (VC-X-50). **Migration: none** (a read-side change of the view; no table, CHECK or guard changes). Productive AfA recording stays disabled; nothing here touches it. It amends §58C "Not attributed" (which deposits it lists) and the claim of §58I Part 1 that `UNATTRIBUTED_ITEMS` holds the year of a deposit not attributed open; it builds on §58I open question 4 (decided 2026-11-03: `NOT_COUNTED` with `CLOSING_CHANGED` or `USE_CHANGED` is an open item flag), whose decision it does not change. Placement, signs, sums, the per-owner arithmetic, §58E's and §58G's flags and acknowledgements, the fingerprints, the 31-December rule and the rule for `final` are unchanged. **ACC7 and ACC8 stay unchanged; VC-X-51 has its own tests** (open question 4).

**The source** (the review of #259 (Claude Code, posted under the owner's account), 2026-11-03, on the PR's question 1; verbatim; a review, not an owner decision):

> **Nicht zugeordnete Kaution mit `CLOSING_CHANGED`:** Hier sehe ich eine echte Lücke.
> - `tax-year-view.ts` nimmt in `notAttributed` nur `d.counts`.
> - Eine neu abgeschlossene, nicht zugeordnete Kaution mit alter Klassifikation steht deshalb in keiner Liste. Frage 4 hält ihr Jahr nicht offen, `UNATTRIBUTED_ITEMS` ebenfalls nicht.
> - Ich würde sie wie die zugeordnete behandeln: in `notAttributed`, mit offenem `NOT_COUNTED`.
> - Das ist aber eine Erweiterung über die Spec hinaus. Ich würde dafür eine eigene Backlog-Zeile anlegen, statt sie in diesen PR zu ziehen. Nicht blockierend.

**Why a section of its own, after §58I:** VC-X-51 is a backlog item of its own (the review above: „eine eigene Backlog-Zeile … statt sie in diesen PR zu ziehen“). §58C and §58I kept their text until the implementation corrected it (below, "The text that changes"; applied by VC-X-51).

### As the code stands (main f4434b6, after VC-X-50, #259; paths relative to `services/de-backend/src/`)

- **The read** passes every deposit of the Realm closed in `year` that counts **by the deposit** (`CLOSED`, a retained amount > 0): `closedDepositsOf` (`infrastructure/postgres/tax-year-reads.ts:372-401`) selects the Realm's deposits (`:382`) with `status = 'CLOSED'` (`:383`) and `closing_date` in `year` (`:384-385`), keeps those with `depositNotCounted(f, null) === null` (`:395`, so `NOT_CLOSED` and `NOTHING_RETAINED` never reach the view), and derives each meaning **with its current classification** (`:396-400`). The view's read takes those without a PropertyReference as `unattributedDeposits` (`tax-year-reads.ts:149`).
- **The classification's closing:** with a classification of another closing date or amount the meaning has `counts: false` and `NOT_COUNTED` with `reason: 'CLOSING_CHANGED'` (`domains/taxation/deposit-closing.ts:79-82`, `:96-103`, `counts` at `:113`), and keeps the classification's `reviewState` and `treatment` (`:125-134`). So in `unattributedDeposits` a `counts: false` can only be `CLOSING_CHANGED`. `USE_CHANGED` is a WEG use's reason (`domains/taxation/weg-sources.ts:248-256`); a WEG source is read per PropertyReference (`tax-year-reads.ts:339`) and never reaches `notAttributed`, so for this section only `CLOSING_CHANGED` matters.
- **The view's filter:** `buildTaxYearView` lists a deposit not attributed only when `d.counts` (`domains/taxation/tax-year-view.ts:181-183`):

  ```ts
  const unattributed = read.unattributedDeposits.filter(
    (d) => d.counts && (d.propertyCandidates.length === 0 || d.propertyCandidates.includes(read.propertyReferenceId)),
  );
  ```

  The listed ones become `notAttributedDeposits` (`:198-201`, with §58H's part item flags), go into `notAttributed` (`:202-208`), into the cap (`:191`), into `UNATTRIBUTED_ITEMS` (`:246`, `details.count` = their number) and into the review's items (`placed`, `:300-307`; `reviewOf`, `:328`).
- **The attributed case** has no such filter: a deposit with P's PropertyReference is an entry of P's list whatever `counts` says (`tax-year-reads.ts:349`), and the view places it in `unclassified` with its `NOT_COUNTED` (§58C "As implemented", decisions and deviations; §58I open question 4). `NOT_COUNTED` with `CLOSING_CHANGED` is open there (`notCountedIsOpen`, `domains/taxation/tax-year-review.ts:67-70`; `flagIsOpen`, `:90`).
- **The gap:** a deposit **not attributed** (`NO_RECONCILED_RENT` or `SEVERAL_PROPERTY_REFERENCES`) closed anew since its confirmed classification is in **no list of any view** of its year: not in `notAttributed` (the filter), not in `unclassified` (it is no entry of any PropertyReference's list, `tax-year-reads.ts:349`). So neither §58I's decision 4 (its `NOT_COUNTED` is on no item) nor `UNATTRIBUTED_ITEMS` (not counted in `:246`) holds the year open, and the year can be `final` with a retained amount nobody looked at. §58I Part 1's sentence "while it is in a year, `UNATTRIBUTED_ITEMS` holds that year open" (§58I, "Only deposits attributed to P are candidates") does not hold for this deposit.
- **The same deposit without any classification** counts (`depositNotCounted(facts, null)`, `deposit-closing.ts:96`, `counts` at `:113`) and **is** listed, with `NEEDS_REVIEW` and `UNCLASSIFIED` (`domains/taxation/tax-year-items.ts:237-241`) and `UNATTRIBUTED_ITEMS`. A stale classification hides what no classification shows.
- **The item builder is ready:** `notAttributedItem` (`tax-year-items.ts:211-245`) copies the meaning's flags (`:238`, so `NOT_COUNTED` with its `reason` comes along), adds `NEEDS_REVIEW`/`UNCLASSIFIED` from the review state and treatment (`:239-240`), sets `lineAmount: null` and `share: null` (`:224`, `:236`) and the reason, candidates and `href` (`:242`).
- **§58H's part changes already see the deposit:** `depositPartsOf` (`infrastructure/postgres/part-reads.ts:59-75`) filters by the deposit only (`:75`), so a reconciliation record after the year's end that moves such a deposit `ATTRIBUTED` → `NOT_ATTRIBUTED` (`depositPartOn`, `domains/taxation/attribution-deposits.ts:54-57`) raises `PROPERTY_PART_CHANGED` in the year flag today, while its item flag (`partItemFlags`, `domains/taxation/attribution-parts.ts:325-337`) finds no item to go on.
- **No test pins the gap:** no test of the view passes a `counts: false` deposit in `unattributedDeposits` (the cases at `domains/taxation/tax-year-view.test.ts:743`, `:761` all count).

### The rule

**A deposit closing of `year` without a PropertyReference that counts by the deposit is listed in `notAttributed`, whether or not its classification still fits its closing.** In code: the filter at `tax-year-view.ts:181-183` drops `d.counts &&` (open question 3), and nothing else changes:

- **Where it is listed** is §58C's rule, unchanged (open question 1): `SEVERAL_PROPERTY_REFERENCES` in the view of each candidate, `NO_RECONCILED_RENT` in the view of every PropertyReference of the Realm; at the owner level the same way, with `share` `null`. These are exactly the views that list it with no classification at all, and that list it again once it is classified anew; a stale classification only stops hiding it.
- **The item:** `notAttributedItem`'s, unchanged: `lineAmount` `null`, `counts`-independent; its flags `NO_PROPERTY_REFERENCE` (with `reason`, `candidates`), **`NOT_COUNTED` with `reason: 'CLOSING_CHANGED'` (open, §58I decision 4)**, and `NEEDS_REVIEW`/`UNCLASSIFIED` only from the stale classification's review state and treatment, as for the attributed case. Its `taxCategory`, `treatment`, `reviewState`, `origin` and `classificationId` are the stale classification's (shown, never summed).
- **`UNATTRIBUTED_ITEMS`** counts it (open question 2): `details.count` is the number of entries of `notAttributed` that are deposits (`tax-year-view.ts:246`), unchanged as code.
- **Never summed:** a deposit in `notAttributed` is in no line, no section and no owner's figure (§58C); `lineAmount` stays `null`. **No figure of any view moves.**
- **The cap** (`tax-year-view.ts:191`) counts it, as every entry of `notAttributed` (§58C "As implemented": the count includes "the deposits not attributed").
- **`NOT_AN_OWNER_IN_YEAR`** is unchanged: it reads `derived` only (`tax-year-view.ts:189`), never `notAttributed`.
- **§58H's item flag** now lands on it: `notAttributedDeposits` adds `partItemFlags` to every listed deposit (`tax-year-view.ts:198-201`), so the case above (year flag without an item) gets its item.
- **Not a change here:** a deposit reopened and not closed again (`ACTIVE`, in no year; `closedDepositsOf` reads `CLOSED` only, `tax-year-reads.ts:383`); a deposit `RETURNED` or with nothing retained (filtered by the read, `:395`); the year a not-attributed deposit **leaves** by a reopen (no figure moved, §58I Part 1 "Only deposits attributed to P are candidates", decided; that year was not final through it, since `UNATTRIBUTED_ITEMS` held it open while the deposit was in it); §55's per-property list and the deposit's `tax-meaning` read (unchanged; the meaning already says `counts: false` with `CLOSING_CHANGED`, `infrastructure/postgres/tax-year-deposit.test.ts:128-133`).
- **Why "listing" is not "flagging every view":** VC-X-49 names an inconsistent reconciliation only where the Tenant's deposit concerns P (§58H "As implemented" 4; `attribution-deposits.ts:80-89`) and §58G open question 3 keeps `NOT_ATTRIBUTED` ↔ `NONE` silent, so a deposit not attributed raises no **change** flag in every view of the Realm. §58J adds no change flag and no history read: it lists a deposit in the views §58C already lists it in when it has no classification. A `NO_RECONCILED_RENT` deposit holds every view of the Realm open today too, as long as it has no classification or a fitting one; §58J only removes the exception for a stale one.

### Example (synthetic)

P1 owned by A `"1/1"`, P2 owned by B `"1/1"`, P3 owned by C `"1/1"`, one Realm. Tenant T's rent is booked and reconciled on P1 and on P2 (a booking error never corrected), so T's deposit D is `SEVERAL_PROPERTY_REFERENCES` with `candidates` [P1, P2]. D held 900.00; 600.00 is repaid on 2027-12-15, D is closed on **2027-12-20** `RETAINED`, `heldAtClosing` 300.00, retained **300.00**, classified `RETAINED_DEPOSIT_DAMAGES` / `INCOME` (`USER_CONFIRMED`).

- **2027, before anything else:** D is in `notAttributed` of P1's and P2's 2027 views (not P3's), never summed; `UNATTRIBUTED_ITEMS` `{ count: 1 }` holds both years open.
- **On 2028-02-12** D is reopened; **on 2028-02-14** a repayment of 50.00 booked on 2028-01-10 is linked and D is closed again with `closingDate` **2028-01-10**, `heldAtClosing` 250.00: retained **250.00**, tax year **2028**. The classification still names 2027-12-20 and 300.00.
- **2027 after the reopen:** D is in no list of 2027 (`ACTIVE`, then closed in 2028). No flag of §58I Part 1 (not attributed, decided). P1's and P2's 2027 lose `UNATTRIBUTED_ITEMS` through D; no figure moved (D was never summed).
- **2028, today (main f4434b6):** D has `counts: false` (`CLOSING_CHANGED`), so the filter drops it: **D is in no list of P1's, P2's or P3's 2028 view**, no `NOT_COUNTED` and no `UNATTRIBUTED_ITEMS` through D; with nothing else open, P1's and P2's 2028 are `final: true`.
- **2028 under §58J:** D is in `notAttributed` of P1's and P2's 2028 views (not P3's) with `amount` 250.00, `lineAmount` `null`, `taxCategory` `RETAINED_DEPOSIT_DAMAGES`, `reviewState` `USER_CONFIRMED`, `classificationId` the old one, flags `NO_PROPERTY_REFERENCE` (`SEVERAL_PROPERTY_REFERENCES`, [P1, P2]) and `NOT_COUNTED` (`depositStatus` `CLOSED`, `retainedAmount` 250.00, `reason` `CLOSING_CHANGED`), both views with `UNATTRIBUTED_ITEMS` `{ count: 1 }`. `review.open` names `NOT_COUNTED` 1 and `UNATTRIBUTED_ITEMS` 1; **2028 is not final** in both. Every figure of both views (lines, sections, result, owners) is the same as today.
- **Classified anew** (superseding the old one, 2028-01-10 and 250.00, `USER_CONFIRMED`): `counts: true`; D stays in both `notAttributed` lists, `NOT_COUNTED` goes, `UNATTRIBUTED_ITEMS` stays (the deposit still has no PropertyReference, §58C); figures unchanged.
- **Variant, `NO_RECONCILED_RENT`:** had T no reconciled rent, D would be listed in P1's, P2's and P3's 2028 views (every view of the Realm, §58C open question 4), as it is today with no classification at all.
- **Variant, the same closing again** (a reopen by mistake, closed again with 2027-12-20 and 300.00): the classification fits again, `counts: true`, D is listed as today; nothing of §58J applies.

### The effect on `final`, ACC7 and ACC8

- **The rule for `final` stays §58C's.** A year with such a deposit is no longer final: `NOT_COUNTED` (`CLOSING_CHANGED`) is open until it is classified anew, and `UNATTRIBUTED_ITEMS` stays open as for every deposit not attributed. This can turn a `final: true` of today into `false` after deployment on existing data where a deposit not attributed was closed anew after its classification (the intended correction; a release note as VC-X-50's "As implemented" 11).
- **No acknowledgement** clears it: neither flag is a change flag of §58E; the person classifies the deposit anew (`NOT_COUNTED`) and links it to one PropertyReference (`UNATTRIBUTED_ITEMS`, §58A's later option).
- **ACC7 and ACC8 unchanged** (open question 4's proposal): neither has a deposit not attributed closed anew after its classification. Both run unchanged; **a new `NOT_COUNTED` or `UNATTRIBUTED_ITEMS` there is a finding to report and explain, not to suppress.**

### Routes, database, errors

- **No route changes;** `docs/development/api-inventory.md` is unchanged. The item DTO is §58C's for an entry of `notAttributed` (`reason`, `candidates`, `href`), unchanged.
- **No migration:** nothing is stored; the view is derived on every read (§58C). No CHECK, guard or column changes.
- **No new error answer.**

### The code that changes (pointers)

- **`domains/taxation/tax-year-view.ts:181-183`:** the filter without `d.counts` (open question 3), and the comment at `:180` naming the stale case.
- **No change:** `tax-year-reads.ts` (it already passes the deposit), `deposit-closing.ts`, `tax-year-items.ts`, `tax-year-review.ts`, `attribution-*.ts`, the migrations, `api-inventory.md`.

### Tests the implementation needs

- **Domain (pure), in a new file** `domains/taxation/tax-year-unattributed-stale.test.ts` (`tax-year-view.test.ts` has 863 lines of the 900 allowed): the example's 2028 at the property level for P1, P2 and P3 (listed in P1 and P2 with `NOT_COUNTED` `CLOSING_CHANGED` open, `UNATTRIBUTED_ITEMS` `{ count: 1 }`, `final: false`; not in P3) and at the owner level (`share` `null`, the owner's figures unchanged); the `NO_RECONCILED_RENT` variant (every view); classified anew (`NOT_COUNTED` gone, `UNATTRIBUTED_ITEMS` stays); **unchanged money sums**: every line, section, `result`, `owners` and `notOwned` equal to the view without D (the deposit only in `notAttributed`); the cap counting D (a read at the limit with D answers `TAX_YEAR_TOO_LARGE`, without D a view); `NOT_AN_OWNER_IN_YEAR` unchanged with D; a §58H part change of D after the year's end with its item flag on D's `notAttributed` entry; counter-check: an attributed deposit with `CLOSING_CHANGED` stays in `unclassified`, not in `notAttributed`.
- **Repository (PostgreSQL),** in `infrastructure/postgres/tax-year-deposit.test.ts` (344 lines) or a new file: D of the example through the real read (`closedDepositsOf` passes it, the view lists it in P1's and P2's 2028, not P3's); D reopened and not closed again (in no view); a deposit closed with nothing retained (in no view, the read's filter); **Realm isolation**: another Realm's deposit not attributed and closed anew is in none of this Realm's views; **history**: the reopen, the closing and the classification leave their AuditRecords as today (`REOPENED`, `CLOSED`, the classification's `CREATED`/`SUPERSEDED`), and reading the view writes no AuditRecord; "no cash mutated" around every view.
- **End to end:** a case in a new `tax-year-unattributed-deposit.e2e.test.ts` (or in `tax-year-deposit-movers.e2e.test.ts`, 408 lines; open question 4): the example through the HTTP API, 2028 not final in P1 and P2 until D is classified anew, P3 unaffected. ACC7 and ACC8 unchanged.

### Counter-checks and mutations

**Counter-checks:** no deposit of `year` that counts by the deposit in no list of any view; no figure changed by listing it; no view outside §58C's set (P3 above) lists it; nothing written by a view.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte):

- `d.counts &&` restored in the filter (`tax-year-view.ts:182`; D in no view);
- the candidate condition dropped (D listed in P3's view);
- `UNATTRIBUTED_ITEMS` counting only the deposits with `counts` (under open question 2's proposal);
- `notCountedIsOpen` returning `false` for `CLOSING_CHANGED` (2028 final again; §58I's mutation, now also caught here);
- `lineAmount` of the entry taken as `amount` or D summed into `RETAINED_DEPOSIT_DAMAGES` (the money sums change);
- the Realm filter dropped from `closedDepositsOf` (`tax-year-reads.ts:382`; another Realm's D listed).

### The text that changes with the implementation

- **§58C "Not attributed":** "What" becomes "a deposit closing of `year` whose PropertyReference is `null` and that counts by the deposit (`CLOSED`, a retained amount > 0), its classification fitting or not (`NOT_COUNTED` with `CLOSING_CHANGED`, open)"; §58C "As implemented"'s deviation on "a list item that does not count" names `notAttributed` beside `unclassified`.
- **§58I Part 1, "Only deposits attributed to P are candidates":** "while it is in a year, `UNATTRIBUTED_ITEMS` holds that year open" gains "(since VC-X-51 also with a classification of an earlier closing)".
- **The invariant suite** (`docs/development/invariant-suite.md:866`, the row **"Nicht zugeordnet"**): "a retained deposit without one PropertyReference listed" gains "also with a classification of an earlier closing (`NOT_COUNTED`, `CLOSING_CHANGED`, open)".

### Open questions (decided)

1. **Which views list it.** **Decided (as proposed):** §58C's rule, unchanged: each candidate's view for `SEVERAL_PROPERTY_REFERENCES`, every view of the Realm for `NO_RECONCILED_RENT`, exactly as with no classification and after a new one; no new rule, and the stale classification no longer decides where it appears. **Alternative (not taken):** narrow a `NO_RECONCILED_RENT` deposit to the views that concern it (the PropertyReferences of its Tenant's released reconciliations' rent splits, as VC-X-49 names an inconsistency only where the deposit concerns P), every view only when there are none; less noise in a large Realm, but a new rule that differs from the unclassified and the newly classified deposit's, and needs a read of the released reconciliations in the view.
2. **`UNATTRIBUTED_ITEMS` counts it.** **Decided (as proposed):** yes; it is an entry of `notAttributed` like any other, and the flag's count stays "the deposits in `notAttributed`" (`tax-year-view.ts:246`, no code change). **Alternative (not taken):** count only the deposits with `counts: true` and let the open `NOT_COUNTED` alone hold the year open; then `UNATTRIBUTED_ITEMS` appears only after the new classification, which reads as a new finding although the deposit did not change.
3. **How the filter is written.** **Decided (as proposed):** drop `d.counts &&` (the read passes only closings that count by the deposit, `tax-year-reads.ts:395`, so a `counts: false` there can only be `CLOSING_CHANGED`), and pin that in a repository test (a reopened and a nothing-retained deposit never reach `unattributedDeposits`). **Alternative (not taken):** keep a guard in the view, `d.counts || notCountedIsOpen(…)` on the meaning's `NOT_COUNTED` details, so that a future read passing other non-counting deposits does not list them silently; one more condition to keep in step with §58I decision 4.
4. **Order and tests.** **Decided (as proposed):** a small PR of its own after VC-X-50 (now on main), no migration; the pure tests in a new file, the PostgreSQL case beside `tax-year-deposit.test.ts`, its own e2e file `tax-year-unattributed-deposit.e2e.test.ts`; ACC7 and ACC8 unchanged. **Alternative (not taken):** the e2e case added to `tax-year-deposit-movers.e2e.test.ts` (VC-X-50's, 408 lines), which already builds a deposit closed anew; one file fewer, but it mixes VC-X-50's change flags with a listing rule.

**Decided by the owner on 2026-11-03 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-03“; for open questions 1–4 above at once):
„Alle vier: wie vorgeschlagen, hiermit bestätigt.“ (each proposal: (1) the views per §58C's rule unchanged, as with no classification: each candidate's view for `SEVERAL_PROPERTY_REFERENCES`, every view of the Realm for `NO_RECONCILED_RENT`; (2) `UNATTRIBUTED_ITEMS` counts it, like any entry of `notAttributed`; (3) `d.counts &&` dropped, a repository test pinning that the read passes only `CLOSING_CHANGED` as `counts: false`; (4) a small PR of its own, no migration, its own e2e test `tax-year-unattributed-deposit.e2e.test.ts`, ACC7 and ACC8 unchanged)

**Still open (owner):** none. Open questions 1–4 are decided (2026-11-03, above), each as proposed, so the body's proposals are the decisions and the alternatives are not taken.

### As implemented (VC-X-51)

Implemented as specified, with the owner's decisions of 2026-11-03 (questions 1–4, each as proposed; „Entscheidung des Projektinhabers, 2026-11-03“). **No migration**; no table, CHECK, guard or route changed; `docs/development/api-inventory.md` is unchanged. Productive AfA recording stays disabled; nothing here touches it.

1. **The filter** (`domains/taxation/tax-year-view.ts`, `buildTaxYearView`): `d.counts &&` dropped (question 3); a deposit of `unattributedDeposits` is listed by §58C's candidate condition alone (question 1). The comment there and the doc comment of `TaxYearRead.unattributedDeposits` name the stale case. Nothing else changed: `tax-year-reads.ts`, `deposit-closing.ts`, `tax-year-items.ts`, `tax-year-review.ts` and `attribution-*.ts` are as before.
2. **The item** is `notAttributedItem`'s, unchanged: `lineAmount` `null`, `share` `null`, the stale classification's `taxCategory`, `treatment`, `reviewState`, `origin` and `classificationId` shown, the meaning's flags with `NOT_COUNTED` (`CLOSING_CHANGED`, open by `notCountedIsOpen`) and `NO_PROPERTY_REFERENCE`. `UNATTRIBUTED_ITEMS` counts it (question 2, no code change), the cap counts it, `NOT_AN_OWNER_IN_YEAR` does not read it, and §58H's item flag `PROPERTY_PART_CHANGED` now lands on its entry (the case of "As the code stands" with a year flag and no item).
3. **The read's pin** (question 3): a test on PostgreSQL shows that every `counts: false` deposit in `unattributedDeposits` carries `NOT_COUNTED` with `CLOSING_CHANGED`, and that a deposit reopened and not closed again and a deposit closed with nothing retained never reach it (and are in no view).
4. **The example's numbers** are tested at both levels: D (900.00, 600.00 repaid, closed 2027-12-20 with 300.00, classified, reopened, the 50.00 of 2028-01-10, closed anew with 2028-01-10 and 250.00) in `notAttributed` of P1's and P2's 2028 (not P3's) with `amount` 250.00, `lineAmount` `null`, the old `classificationId`, `NOT_COUNTED` and `UNATTRIBUTED_ITEMS` `{ count: 1 }` open, 2028 not final; every figure equal to the view without D; in no list of 2027 after the reopen; classified anew, `NOT_COUNTED` goes and `UNATTRIBUTED_ITEMS` stays (so 2028 stays not final until D is linked to one PropertyReference, as the body's example says); the `NO_RECONCILED_RENT` variant in every view of the Realm; an attributed deposit with `CLOSING_CHANGED` still in `unclassified` (counter-check).
5. **ACC7 and ACC8 unchanged** (question 4): both ran unchanged and green in the full suite; neither has a deposit not attributed closed anew after its classification, so neither shows a new `NOT_COUNTED` or `UNATTRIBUTED_ITEMS`.
6. **Tests:** `domains/taxation/tax-year-unattributed-stale.test.ts` (pure: the example at both levels, the variants, classified anew, the money sums, `UNATTRIBUTED_ITEMS`, the cap, `NOT_AN_OWNER_IN_YEAR`, §58H's item flag, the attributed counter-check), `tax-year-unattributed-repository.test.ts` (PostgreSQL: the example through the real read and view, the read's pin, Realm isolation with another Realm's deposit closed anew and each deposit query of the read scoped to the Realm, the AuditRecords of the reopen, the closings and the classifications, no AuditRecord and no row written by a view), `tax-year-unattributed-deposit.e2e.test.ts` (the example through the HTTP API, P3 unaffected, Realm isolation, "no cash mutated"). Each mutation of the body's list turns them red (the PR lists them).
7. **Release note:** a tax year previously shown as `final` can show `final: false` after deployment where a deposit without a PropertyReference was closed anew after its classification (`NOT_COUNTED` open until it is classified anew, `UNATTRIBUTED_ITEMS` open while it has no PropertyReference); no figure moves.

**Deviations from the body:**

1. **The classification's AuditRecords** are named `TAX_CLASSIFIED` and `TAX_CLASSIFICATION_SUPERSEDED` in the code (the body says "the classification's `CREATED`/`SUPERSEDED`"); the test pins the real names.
2. **The Realm filter of `closedDepositsOf` alone** is not the only one: `depositFactsOf` (`infrastructure/postgres/tax-source-facts.ts`) filters the same ids by the Realm again, so the body's mutation "the Realm filter dropped from `closedDepositsOf`" changes no result. The repository test therefore also pins that each of the read's deposit queries carries the Realm (that mutation alone turns it red); dropping both filters turns the Realm isolation test and the e2e test red.
3. **The PostgreSQL case** is in a new file `tax-year-unattributed-repository.test.ts` (beside `tax-statement-movers-repository.test.ts`, with the view's application use case and `rowsSnapshot`), not in `infrastructure/postgres/tax-year-deposit.test.ts` (open question 4's "beside"; the body's test list allows a new file).

---

# 58K. The Anschaffungsnahe Check Without `economicTransferDate` (VC-X-34, implemented: migration 0066)

**Status:** implemented (VC-X-34, migration 0066; below, "As implemented (VC-X-34)"). Open questions 1–6 decided by the owner on 2026-11-04 (below, "Open questions (decided)"; Entscheidung des Projektinhabers, 2026-11-04): 1–3, 5 and 6 as proposed, 4 both (the proposal's backlog row, now VC-X-52, and the alternative's refusal on `confirm`). VC-X-52 (recording the date later, requirement 0 in the database) is **implemented in §58N** (migration 0067; open questions 1–8 decided by the owner on 2026-11-04). Backlog VC-X-34 (follow-up of VC-X-33, review of #193; §59A "As implemented (VC-X-33)" 7: "the anschaffungsnahe check (§58B) still reads §27.1's `transferDate` … without a flag of its own; aligning it would be a separate item"). **Answered by the tax review of 2026-11-01** (`docs/germany/pruefbericht-2026-11-01.md`, questions 3 and 14; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): the three-year window starts on the day of the transfer of economic ownership, and without that date the record is incomplete. So the check must not rest on the contract date; the report lists VC-X-34 **before enablement**. **Migration 0066** (the owner's order of 2026-11-04: „Reihenfolge: §58K zuerst, damit bekommt VC-X-34 die 0066; dann §58M, dann §58L.“), needed only for the guard of open question 3. Productive AfA recording stays disabled; nothing here touches it.

**What it amends:** §58B "The anschaffungsnahe check" (the window: "from the Acquisition's `transferDate` (§27.1: `economicTransferDate`, else `contractDate`)"), §58B's capitalisation on the check (`anschaffungsnaheAcquisitionId`, `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE`), §59F (the window's start, which §59F measures from "whatever start the check has", §59F "Not changed"), §58C's `acquisitions` and `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`, and §59A "As implemented (VC-X-33)" 7 (the sentence above is closed by this section).

**Unchanged guarantees:** §27.1's `transferDate` (`economicTransferDate`, else `contractDate`, P2-D6) stays the day the buyers' Ownerships begin (§28.1's confirm, migration 0022's check 2, 0050), the default `effectiveDate` of a land/building allocation (`land-building-allocation-repository.ts:97`) and the listing of a purchase in a year (`tax-year-depreciation.ts:250-252`); none of these is the check's window. A check with `economicTransferDate` set is unchanged in every field, figure, flag and suggestion. `DE_ANSCHAFFUNGSNAHE@1`'s parameters and pinned hash are unchanged (the window's start is code, not a parameter; open question 6). §59A's `TRANSFER_DATE_MISSING` on the AfA (VC-X-33) is unchanged. The check stores nothing and changes no classification (§58B). Realm isolation and the order of checks of `GET /acquisitions/{id}/anschaffungsnahe-herstellungskosten` (`400` → `404` → `409 ACQUISITION_CANCELLED` → `200`) are unchanged.

**Why a section of its own, after §58J:** VC-X-34 is a backlog item of its own. §58B, §59A and §59F were corrected by the implementation (below, "The text that changes"); §28.1 gained requirement 0 (open question 4).

### As the code stands (main 1c03873, after VC-X-51, #262; paths relative to `services/de-backend/src/`)

- **The check's date:** `acquisitionsOf` reads the Acquisition with `to_char(coalesce(economic_transfer_date, contract_date), 'YYYY-MM-DD')` as `transfer_date` (`infrastructure/postgres/tax-property-context.ts:216`) and passes it as `transferDate` (`:247`). Nothing tells the check whether that is the transfer of economic ownership or the contract date. (The tax review cites `:215`; the line moved by one since.)
- **The rule and the window from it:** `checkAnschaffungsnahe` (`domains/taxation/anschaffungsnahe.ts:245`) selects the rule version on that date (`anschaffungsnaheRuleOn`, `:207-209`, called at `:257`) and builds the window from it (`anschaffungsnaheWindow`, `:215-217`, called at `:262`): from the date to the same calendar day three years later. Without a rule the window is `null` and the check `NOT_COMPUTABLE` with `NO_APPLICABLE_RULE` (`:349`); that is the only way to a `null` window today. The response names the date as `transferDate` (`:450`); `CheckAcquisition.transferDate` and `AnschaffungsnaheCheck.transferDate` are non-null (`:62`, `:169`).
- **The read range:** `checkRange` (`tax-property-context.ts:277-292`) takes each check's outer bound from the same date, so the sources read for the check are chosen around the contract date too.
- **The capitalisation on the check:** `acquisitionFactsOf` (`infrastructure/postgres/tax-source-facts.ts:136-148`) reads the same `coalesce` (`:142`), and the create check of a classification with `anschaffungsnaheAcquisitionId` selects the rule and the window from it (`domains/taxation/classification-checks.ts:202-205`). The database repeats it literally: 0062's `tax_classification_anschaffungsnahe()` (`infrastructure/postgres/migrations/0062_classification_partial_treatment.ts:110-148`) reads `coalesce(economic_transfer_date, contract_date) AS transfer_date` (`:119`), `window_until := acq.transfer_date + interval '3 years'` (`:133`), and refuses work outside it (`:136-143`). 0062 is the latest definition of that function (0047 and 0058 defined it before).
- **In the tax-year view:** `buildTaxYearView` lists a check in `acquisitions` only when `c.window !== null` and the window overlaps `year` (`domains/taxation/tax-year-view.ts:255-268`, the filter at `:256`), and raises `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` over the listed ones (`:269-270`). `TaxYearAcquisition.transferDate` and `.window` are non-null (`domains/taxation/tax-year-response.ts:200-208`).
- **The AfA beside it:** the purchase component without `economicTransferDate` has no start and is `TRANSFER_DATE_MISSING` with `{ contractDate }` (`domains/depreciation/purchase-work.ts:87`, `:225`; VC-X-33); the recording stage treats a `NOT_COMPUTABLE` check as `ANSCHAFFUNGSNAHE_CHECK_OPEN` (`domains/depreciation/recording-stage.ts:75`).
- **No route sets the date later:** an Acquisition's dates are set on create (§27.1 `POST /acquisitions`); there is no amend, and `CONFIRMED` is final (§27, §28.1). A confirmed Acquisition without `economicTransferDate` keeps it unset for good (open question 4).
- **The silent case:** an Acquisition with `contractDate` 2026-02-01 and no `economicTransferDate` gets the window 2026-02-01 – 2029-02-01, is `ABOVE_THRESHOLD` or `NOT_ABOVE_THRESHOLD` by it, may be `final`, and a capitalisation on it is accepted for work in that window, with no flag naming the assumption. No test pins it as a gap (the check's tests always set a date, e.g. `infrastructure/postgres/tax-weg.test-support.ts:325`).

### The rule

**Without `economicTransferDate` the check has no window: it is `NOT_COMPUTABLE` with the reason `TRANSFER_DATE_MISSING`, and nothing of the check is derived from the contract date** (open question 1). In detail:

- **The check's input:** `acquisitionsOf` reads `economic_transfer_date` and `contract_date` separately (no `coalesce`); `CheckAcquisition` gains `contractDate` and its `transferDate` becomes `economicTransferDate` (`BusinessDate | null`).
- **The order of the reasons:** `TRANSFER_DATE_MISSING` first, before `NO_APPLICABLE_RULE` (the rule version is chosen on the transfer date, so without it no version is chosen), then the basis function's reasons as today. `NOT_COMPUTABLE_REASONS` gains it (`anschaffungsnahe.ts:74`).
- **The check's fields** (as for `NO_APPLICABLE_RULE` today, open question 2): `transferDate` `null`, `window`, `searchRange`, `outerBound` and `rule` `null`, `status` `NOT_COMPUTABLE`, `notComputableReason` `TRANSFER_DATE_MISSING`, no source read or listed (`sources`, `excluded`, `unclassified`, `undetermined`, `outsideSearchRange` empty), `sum` and `sumUpper` 0.00, `attributableAmount`s 0.00, `threshold`, `thresholdWithUnclassified`, `percentOfBasis`s and `affectedYears` `null`, `basis` as far as known (the building's cost does not depend on the date). **`final: false`**, with the `NOT_FINAL` reason `TRANSFER_DATE_MISSING` (`NotFinalReason` gains it), and the check flag `{ code: "TRANSFER_DATE_MISSING", details: { contractDate } }` (open; the same code and details as §59A's component reason). No source carries `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` or a suggestion from it.
- **`checkRange`** skips such an Acquisition (no outer bound), as it skips one without a rule today.
- **In the tax-year view** (open question 2): the check is listed in `acquisitions` of **every year from the contract's year on** (the window cannot start before `contractDate`, 0020's `acquisition_transfer_dates`, so no earlier year can hold it; its end is unknown), with `transferDate` `null`, `window` `null`, `status` `NOT_COMPUTABLE`, `final` `false`, `notFinalReasons` `["TRANSFER_DATE_MISSING"]`; `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` names it. `TaxYearAcquisition.transferDate` and `.window` become nullable (additive for a client that reads them only when set; a client must accept `null`). A `CANCELLED` Acquisition stays out (`:256`).
- **A capitalisation on the check** (`anschaffungsnaheAcquisitionId`) naming an Acquisition without `economicTransferDate` is refused (open question 3): `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` with `reason = "TRANSFER_DATE_MISSING"` (a new reason of `AnschaffungsnaheNotApplicableReason`), checked after `ACQUISITION_NOT_CONFIRMED` and before `NO_APPLICABLE_RULE` (`classification-checks.ts:202-205`); `acquisitionFactsOf` reads the two dates separately. The database guard refuses the same row (below, "Database"). **Classifications stored before** keep their link (classifications are never updated); their source is not summed by a check that is not computable, and the year is held open by `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`.
- **Nothing else changes:** an Acquisition with `economicTransferDate` (whatever its `contractDate`) gets exactly today's check; the 90-day strip, §59F's performance, §59D's cost classification, the bounds and 236-4 are unchanged.

### Example (synthetic)

PropertyReference P, owned by A `"1/1"`. Acquisition Q: `contractDate` **2026-02-01**, no `economicTransferDate`, price 300,000.00, a confirmed land/building allocation with building 240,000.00 of 300,000.00 (basis 240,000.00, 15 % = 36,000.00), `CONFIRMED`. A repair of 40,000.00 net, `MAINTENANCE` / `DEDUCTIBLE`, performed 2026-05-04 – 2026-06-30, booked 2026-07-10.

- **Today (main 1c03873):** window 2026-02-01 – 2029-02-01 from the contract date; 40,000.00 > 36,000.00: `ABOVE_THRESHOLD`, the repair flagged `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` with a suggested `CAPITALIZED`; nothing says the window rests on the contract date. A capitalisation of the repair on Q is accepted.
- **Under §58K:** `NOT_COMPUTABLE`, `TRANSFER_DATE_MISSING` (`details: { contractDate: "2026-02-01" }`), `final: false`, no source listed, no suggestion; P's views of 2026, 2027, 2028, 2029 and every later year list Q in `acquisitions` and carry `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` `{ acquisitionIds: [Q] }`; 2025 does not. A capitalisation of the repair on Q answers `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` (`TRANSFER_DATE_MISSING`). The repair stays `DEDUCTIBLE` on `MAINTENANCE` 40,000.00 in 2026; **no figure of any view moves** (the check never changes a figure, §58B).
- **Why the date matters here:** were the transfer 2026-06-01, the repair (performed from 2026-05-04) would straddle the window's start (`PERFORMANCE_STRADDLES_WINDOW`, `START`; a capitalisation refused `STRADDLES_START`, §59F); the contract date would have hidden that.
- **Counter-example:** Acquisition Q′ with `contractDate` 2026-02-01 and `economicTransferDate` 2026-03-15: window 2026-03-15 – 2029-03-15, `ABOVE_THRESHOLD`, exactly as today.

### Flags, reasons and the effect on `final`

| Code | Where | Level | Since |
|---|---|---|---|
| `TRANSFER_DATE_MISSING` (`notComputableReason`) | the check | — (a reason) | §58K |
| `TRANSFER_DATE_MISSING` (`details: { contractDate }`) | the check's `flags` | open | §58K |
| `NOT_FINAL` with reason `TRANSFER_DATE_MISSING` | the check's `flags` | open (as today's `NOT_FINAL`) | §58K |
| `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` | the year, every year from the contract's year | open (unchanged code) | §58C |

- **The rule for `final` stays §58C's.** A year of P from the contract's year on is not final while one of its Acquisitions (not `CANCELLED`) lacks `economicTransferDate`. This can turn a `final: true` of today into `false` after deployment (a release note, as VC-X-51's "As implemented" 7). In practice the AfA already holds those years open (§59A's `TRANSFER_DATE_MISSING`, VC-X-33).
- **Nothing clears it but the date** (open question 4): no acknowledgement (it is no change flag of §58E), no classification.
- **No interaction with VC-X-28/48/49/50/51's flags** (§58E, §58G–§58J): the check is not an input of a year or a part change; `ATTRIBUTION_INPUT_CHANGED` and `PROPERTY_PART_CHANGED` are unchanged. An `economicTransferDate` entered later (open question 4) would change the check, not a year or a part.

### Database (migration: the next free number at implementation)

- **`tax_classification_anschaffungsnahe()`** replaced (open question 3): it reads `economic_transfer_date` (no `coalesce`) and raises `ANSCHAFFUNGSNAHE_NOT_APPLICABLE` when it is `NULL`, before the window check; `window_until` from `economic_transfer_date`. Everything else of 0062's function is unchanged. The trigger is `BEFORE INSERT`, so stored rows are not re-checked. `down` restores 0062's function.
- **No table, column or CHECK changes;** no backfill. `docs/development/api-inventory.md` is unchanged (no route changes); the check's and the view's DTOs change as above.

### The code that changes (pointers)

- `infrastructure/postgres/tax-property-context.ts:216`, `:247` (both dates), `checkRange` (`:277-292`);
- `domains/taxation/anschaffungsnahe.ts`: `CheckAcquisition` (`:58-65`), the reasons (`:74`, `:89`), `checkAnschaffungsnahe` (`:257-262`, `:349`, `:378`, `:380`, `:450`), the check flag (at 540 lines, a split into a second file if it passes 600);
- `infrastructure/postgres/tax-source-facts.ts:142`, `domains/taxation/classification-checks.ts:202-205`, the error answer of the new reason (`api/error-answers/taxation.ts`);
- `domains/taxation/tax-year-view.ts:255-270` and `tax-year-response.ts:200-208`;
- the new migration (the guard).

### Tests the implementation needs

- **Domain (pure):** the example (Q `NOT_COMPUTABLE`, `TRANSFER_DATE_MISSING` with `contractDate`, `final: false`, the fields `null` and empty as listed, no suggestion on the repair); Q′ unchanged field by field; the order of the reasons (`TRANSFER_DATE_MISSING` before `NO_APPLICABLE_RULE`, before the basis reasons; a `DRAFT` Acquisition without the date names `TRANSFER_DATE_MISSING`); **the contract date never used:** three contract dates over 2004–2100, each without `economicTransferDate`, give the same check apart from `details.contractDate`; the view lists Q in the contract's year and every later year asked (up to 2100), not in the year before; `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` names it; the money sums of the view unchanged (every line, section, `result`, `owners`).
- **Repository (PostgreSQL):** the check through the real read; the capitalisation refused `422 TRANSFER_DATE_MISSING` by the create check and, **past the repository**, by the guard (a raw insert of a classification naming Q raises `ANSCHAFFUNGSNAHE_NOT_APPLICABLE`; **counter-check:** the same insert naming Q′ succeeds); a classification stored before the migration keeps its link; **Realm isolation:** another Realm's undated Acquisition is in no check or view of this Realm; **history:** reading the check or the view writes no AuditRecord and no row ("no cash mutated").
- **End to end:** a new `tax-year-transfer-date.e2e.test.ts`: the example through the HTTP API (the check, the views of 2025–2029, the refused capitalisation), Q′ unchanged. ACC7 and ACC8 unchanged (open question 5): every Acquisition of both has `economicTransferDate`.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte): the `coalesce` restored in `acquisitionsOf` (`tax-property-context.ts:216`); `?? contractDate` re-introduced in the check's window; `TRANSFER_DATE_MISSING` ordered after `NO_APPLICABLE_RULE`; the view's year filter keeping `c.window !== null` (Q in no year); the view's years starting at the contract's year + 1 (the contract's year missed); the create check without the new reason (the capitalisation accepted); the guard without the `NULL` test (the raw insert accepted); `final` left `true` for the not-computable check.

### The text that changes with the implementation

- **§58B "The window":** "from the Acquisition's `economicTransferDate` (the transfer of economic ownership); without it the check is `NOT_COMPUTABLE`, `TRANSFER_DATE_MISSING` (§58K), never from `contractDate`".
- **§59A "As implemented (VC-X-33)" 7:** "Not changed" becomes "Aligned by VC-X-34 (§58K)".
- **§59F "Not changed":** "The window's start without `economicTransferDate`: VC-X-34 (question 3)" becomes "not computable (§58K)".
- **The invariant suite** (`docs/development/invariant-suite.md:845`, "The anschaffungsnahe check"): "the window from the transfer date" gains "(`economicTransferDate`; without it `NOT_COMPUTABLE`, `TRANSFER_DATE_MISSING`, never the contract date)".

### Open questions (decided)

1. **How the check reads without the date.** **Proposal:** not computable, `TRANSFER_DATE_MISSING` (with `contractDate` in the flag), `final: false`, no window, rule, source list or suggestion; as §59A decided for the AfA's start (2026-10-31, second set) and as the tax review answers (questions 3 and 14). **Alternative:** computed from the contract date with an open flag `TRANSFER_DATE_ASSUMED` on the check (the backlog row's first option): the outcome stays visible, but the check would rest on the contract date, which questions 3 and 14 exclude. **Decided (as proposed; Entscheidung des Projektinhabers, 2026-11-04, K1):** not computable, `TRANSFER_DATE_MISSING`. The alternative is not taken.
2. **Where and how it shows.** **Proposal:** in every tax year of P from the contract's year on (the window can lie anywhere from `contractDate` on), with the fields as for `NO_APPLICABLE_RULE` today (sums 0.00 with no source listed, percentages and threshold `null`). **Alternative:** only in the contract's year up to the contract's year + 3 (a bounded guess at the window, wrong when the transfer comes later), and the sums `null` instead of 0.00 (a change of the check's DTO for one reason). **Decided (as proposed; K2):** in every year from the contract's year on, the fields as for `NO_APPLICABLE_RULE`. The alternative is not taken.
3. **A capitalisation on such an Acquisition.** **Proposal:** refused, `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` with `TRANSFER_DATE_MISSING`, in the create check and in the guard (the migration); stored ones keep their link. **Alternative:** accepted without a window check, and judged once the date exists; then the database no longer guarantees "only work performed in the window is capitalised on the check". **Decided (as proposed; K3):** refused in the create check and by 0066's guard; stored ones keep their link. The alternative is not taken.
4. **Entering the date later.** No route sets `economicTransferDate` on an Acquisition, and `CONFIRMED` is final (§27, §28.1); a confirmed Acquisition without it stays not computable for good. **Proposal:** not in VC-X-34; a new backlog row for recording the transfer of economic ownership on a confirmed Acquisition with its evidence (§27.1's `sourceReferences`, the tax review's „Eingabe mit Belegquelle“), which must also say what happens to Ownerships that began on the contract date (P2-D6). **Alternative:** in VC-X-34, `POST /acquisitions/{id}/confirm` refuses an Acquisition without `economicTransferDate` (`422`), so no new confirmed Acquisition lacks it; existing ones stay as above, and §28.1 and the Phase-2 acceptance tests change. **Decided: both (K4, a deviation from the proposal):** the alternative is implemented in VC-X-34 (`confirm` refuses an Acquisition without `economicTransferDate`, `422 CONFIRMATION_BLOCKED` with the violation `TRANSFER_DATE_MISSING`, §28.1 requirement 0; §28.1 and the Phase-2 fixtures carry a date), and the proposal's backlog row is created as **VC-X-52** (recording the transfer of economic ownership on a confirmed Acquisition with its evidence, including the rule for Ownerships that began on the contract date; specified there, not implemented).
5. **Order and tests.** **Proposal:** a small PR of its own, independent of VC-X-40, with the migration of the guard (the next free number), its own e2e test `tax-year-transfer-date.e2e.test.ts`; ACC7 and ACC8 unchanged (both date every Acquisition). **Alternative:** without the guard (open question 3's alternative), no migration. **Decided (as proposed; K5):** a PR of its own with migration 0066 and its own e2e test; ACC7 and ACC8 unchanged. The alternative is not taken.
6. **The rule version.** **Proposal:** `DE_ANSCHAFFUNGSNAHE@1` unchanged, its pinned hash too: the start is not a parameter, and the rule's text already says "from the transfer date". **Alternative:** a note in `@1`'s `source` naming questions 3 and 14 (corrected in the same version, as decided for the Phase-7 rules on 2026-11-01), with the pin in `frozen-rules.test.ts` updated explicitly and a counter-check. **Decided (as proposed; K6):** `DE_ANSCHAFFUNGSNAHE@1` and its pinned hash unchanged; the rule already said "from the transfer", the code was wrong ("As implemented (VC-X-34)" 8). The alternative is not taken.

**Decided by the owner on 2026-11-04 (chat)** (verbatim, the §58K part and the order; cited as „Entscheidung des Projektinhabers, 2026-11-04“):

„Reihenfolge: §58K zuerst, damit bekommt VC-X-34 die 0066; dann §58M, dann §58L.“

„**§58K, VC-X-34: wie vorgeschlagen, außer K4**

- **K1 bis K3, K5, K6: wie vorgeschlagen.** Nicht berechenbar ohne Übergangsdatum, in jedem Jahr ab Vertragsjahr, Aktivierung abgelehnt mit Wächter, eigener PR. K6 bleibt unverändert mit stabilem Hash: die Regel sagte schon „ab Übergang“, falsch war der Code, und das gehört in „As implemented“, nicht in die Regel.
- **K4: beides.** In VC-X-34 lehnt `confirm` eine Anschaffung ohne `economicTransferDate` mit `422` ab; der Bericht nennt den Datensatz ohne das Datum unvollständig, und einen unvollständigen Datensatz bestätigt man nicht. §28.1 und die Phase-2-Fixtures bekommen ein Datum. Dazu die neue Backlog-Zeile für das Nachtragen an einer bestätigten Anschaffung mit Beleg, inklusive der Regel für Ownerships, die am Vertragsdatum begannen. Ohne die Zeile bliebe jeder Altbestand dauerhaft nicht final.“

**Still open (owner):** none. Open questions 1–6 are decided (2026-11-04, above): 1–3, 5 and 6 as proposed (the alternatives not taken), 4 both.

### As implemented (VC-X-34)

Implemented as specified, with the owner's decisions of 2026-11-04 (K1–K6; „Entscheidung des Projektinhabers, 2026-11-04“). **Migration 0066** (`0066_anschaffungsnahe_transfer_date`). No route added or removed; `docs/development/api-inventory.md` is unchanged (`yarn api:inventory:check` green). Productive AfA recording stays disabled; nothing here touches it. Paths relative to `services/de-backend/src/`.

1. **The check** (`domains/taxation/anschaffungsnahe.ts`): `CheckAcquisition.transferDate` is `economicTransferDate` (`BusinessDate | null`) and `CheckAcquisition.contractDate` is new; `checkAnschaffungsnahe` chooses no rule version, window, search range or source without it (`:273`), `TRANSFER_DATE_MISSING` is the first entry of `NOT_COMPUTABLE_REASONS` and is chosen before `NO_APPLICABLE_RULE` (`:366`), the `NOT_FINAL` reason `TRANSFER_DATE_MISSING` comes first (`:386`), and the check flag `{ code: "TRANSFER_DATE_MISSING", details: { contractDate } }` follows `NOT_FINAL` (`:460`). Every field as "The rule" lists; `basis` as far as known. `checkFlagsOf` gives no source a flag or a suggestion from it (unchanged code: the lists are empty).
2. **The read** (`infrastructure/postgres/tax-property-context.ts`): `acquisitionsOf` reads `economic_transfer_date` and `contract_date` apart (no `coalesce`); `checkRange` skips an Acquisition without the date (`:286`), so no source is read for its check.
3. **The view** (`domains/taxation/tax-year-view.ts:255-262`): a check with a window is listed as before; one without a window is listed in every year from its contract's year on when its `transferDate` is `null` (a check of `NO_APPLICABLE_RULE` stays out, as before); `CANCELLED` stays out. `TaxYearAcquisition.transferDate` and `.window` are nullable (`tax-year-response.ts`).
4. **The capitalisation** (`domains/taxation/classification-checks.ts:206-207`, `infrastructure/postgres/tax-source-facts.ts:142`): `AcquisitionFacts.transferDate` is `economicTransferDate` or `null`; the create check answers `ANSCHAFFUNGSNAHE_NOT_APPLICABLE` with the new reason `TRANSFER_DATE_MISSING` after `OTHER_PROPERTY_REFERENCE` and `ACQUISITION_NOT_CONFIRMED`, before `NO_APPLICABLE_RULE`. The error answer (`api/error-answers/taxation.ts`) passes the reason through, unchanged code.
5. **The guard** (migration 0066): `tax_classification_anschaffungsnahe()` replaced as "Database" says; the refusal's message names `TRANSFER_DATE_MISSING (ANSCHAFFUNGSNAHE_NOT_APPLICABLE)`, SQLSTATE `23000` as before. `down` restores 0062's function literally and refuses nothing (deviation 2).
6. **`confirm`** (open question 4, K4; `domains/acquisition/acquisition.ts:212`): `planConfirm` adds the violation `{ code: "TRANSFER_DATE_MISSING", contractDate }` before requirements 1–6, all reported together as `422 CONFIRMATION_BLOCKED` (§28.1 requirement 0); the status still answers first (`CONFIRMED` a `200` no-op, `CANCELLED` `409`). `violationDto` passes it through. `structureViolations` (the `DRAFT` preview of §27.4) does not check it.
7. **Not in the database:** 0022's `acquisition_frozen` still checks requirements 1–6 only on `DRAFT` → `CONFIRMED`; requirement 0 is the repository's (deviation 3). **Decided by the owner on 2026-11-04** (Entscheidung des Projektinhabers, 2026-11-04): „DB-Wächter für Anforderung 0: ja, aber erst mit VC-X-52 und in dessen Migration, nicht als eigene spätere.“ With VC-X-52's migration (0067) `acquisition_frozen` requires `economic_transfer_date IS NOT NULL` on the transition to `CONFIRMED`; rows already `CONFIRMED` stay untouched, no backfill; legacy test data is then inserted directly as `CONFIRMED`, not through the transition; `down` restores 0022's trigger verbatim (backlog VC-X-52; specified in §58N "Migration 0067", open question 6 on where the rule sits). **Implemented (VC-X-52, §58N "As implemented (VC-X-52)", migration 0067):** requirement 0 sits in 0022's `acquisition_step` (open question 6, decided 2026-11-04: „der Übergangs-Trigger ist der richtige Ort.“), the date's guard in 0020's `acquisition_frozen`.
8. **The rule (K6):** `DE_ANSCHAFFUNGSNAHE@1`, its parameters and its pinned hash in `frozen-rules.test.ts` are unchanged. The rule already said "within 3 years of the transfer" (`domains/taxation/rules/de-anschaffungsnahe.ts`); the code was wrong: the read (`tax-property-context.ts:216`), the capitalisation's facts (`tax-source-facts.ts:142`) and the database (0062's guard, `:119`) read `coalesce(economic_transfer_date, contract_date)`, so the window silently started at the contract date while the date was unset. This is a correction of the code, not of the rule.
9. **ACC7 and ACC8 unchanged:** every Acquisition of both has `economicTransferDate`; both ran unchanged and green in the full suite. Two existing tests needed an undated **confirmed** Acquisition (legacy data) and now confirm it past the repository as before VC-X-34 (`infrastructure/postgres/legacy-acquisition.test-support.ts`, `confirmAsBeforeVcX34`): the VC-X-33 cases of `depreciation-schedule.e2e.test.ts` (C's purchase without the date). One Phase-2 test (`acquisition-cost-repository.test.ts`, a confirm against a payment link) now carries the date (the contract date); every other Phase-2 fixture already did.
10. **Tests:** `domains/taxation/anschaffungsnahe-transfer-date.test.ts` (pure: the example field by field, Q′ and contract dates that change nothing, the transfer on the contract date, the order of the reasons, a `DRAFT`, three contract dates 2004–2100, the create check's order, the view from the contract's year up to 2100 and not before, `final`, the money of every section as without the check, `CANCELLED`), `domains/acquisition/acquisition.test.ts` (`planConfirm` with requirement 0, alone and with requirement 1, the transfer on the contract date, the status first), `infrastructure/postgres/anschaffungsnahe-transfer-date.test.ts` (PostgreSQL: the check through the real read, the create check, the guard past the repository with its counter-check, a classification stored before 0066 keeping its link with `down` and `up`, the view of 2025–2035 and the money as for Q′, Realm isolation, the confirm refused with nothing written and its counter-check with the `CONFIRMED` AuditRecord, no AuditRecord and no row written by a read), and the new e2e test `tax-year-transfer-date.e2e.test.ts` (the example over HTTP: confirm refused, the check, the views 2025–2029 and 2035, the capitalisation `422`, Q′ `201`, the AuditRecords, the cash rows, Realm B `404`; the transfer on the contract date; a legacy confirm a `200` no-op).
11. **Mutations** (each applied alone, the file restored byte for byte, `sha256sum -c`): the `coalesce` restored in `acquisitionsOf` (4 tests red); `?? contractDate` in the check's window (9); `TRANSFER_DATE_MISSING` after `NO_APPLICABLE_RULE` (5); the view's filter keeping `c.window !== null` (6); the view's years from the contract's year + 1 (4); the create check without the new reason (3); the guard without the `NULL` test (2); `final` left `true` (7); `confirm` without requirement 0 (3); the `coalesce` restored in `acquisitionFactsOf` (2); the check flag dropped (4).
12. **Release note:** an Acquisition confirmed without `economicTransferDate` (legacy data) now has a check `NOT_COMPUTABLE` (`TRANSFER_DATE_MISSING`), and every tax year of its PropertyReference from the contract's year on shows `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` and can turn from `final: true` to `false`; a capitalisation on it is refused; a new Acquisition without the date can no longer be confirmed. No figure moves. VC-X-52 (§58N) records the date.

**Deviations from the body:**

1. **`AnschaffungsnaheCheck.contractDate`:** the domain check carries the contract date (the view needs it for the years from the contract's year on); it is not part of the check's DTO (`api/tax-meanings.ts` lists the fields), which shows it only in the flag's `details`, as specified.
2. **`down` refuses nothing:** no stored row depends on 0066, since every row its guard accepts 0062's guard accepts too (with the date set both windows are the same). The test runs `down` and `up` and shows that after `down` the undated capitalisation is accepted again and after `up` refused.
3. **The confirm's requirement 0 is not in the database:** extending `acquisition_frozen` would also be possible in 0066; it is left out because the decision names the route, and the legacy data the tests (and §59A's `TRANSFER_DATE_MISSING`) need is exactly a confirmed Acquisition without the date. Owner to decide whether a later migration adds it.
4. **No central error table exists** for the violation codes: requirement 0 is specified in §28.1's list (the place every violation code is), with §58K's table of flags and reasons.

**Questions for the owner (decided 2026-11-04):** (1) requirement 0 also in the database (deviation 3)? Yes, in VC-X-52's migration: „DB-Wächter für Anforderung 0: ja, aber erst mit VC-X-52 und in dessen Migration, nicht als eigene spätere.“ (2) VC-X-52's order relative to §58M and §58L: „Reihenfolge: VC-X-52 direkt nach #266, vor §58M und §58L. Es bekommt die 0067.“ VC-X-52 is a prerequisite of stage 1 (`docs/development/freigabe-afa-erfassung.md`). (Also decided by the owner on 2026-11-04: VC-X-52 also covers a `DRAFT` Acquisition, with the same command and the same rules as for `CONFIRMED`: „Ja, VC-X-52 sollte auch DRAFT abdecken, und zwar mit demselben Befehl und denselben Regeln wie für CONFIRMED.“)

---

# 58L. Loan Interest by Periods of Use, Not by the Booking Date (VC-X-40, implemented: migration 0069)

**Status:** **implemented** (VC-X-40, migration 0069, PR #270, not merged; below, "As implemented (VC-X-40)"); specified and decided 2026-11-04. **Open questions 1–12 decided by the owner on 2026-11-04** (chat; "Decided by the owner on 2026-11-04 (chat)" under "Open questions (decided)" at the end of this section; Entscheidung des Projektinhabers, 2026-11-04): each as proposed, open question 4 with an addition (§58D decision 1 amended; no flag for the deployment; the whole split not attributed where a day of its period lacks a set; the recorded `interestPeriod` on the classification, **plus the new backlog row VC-X-53**, `paymentIntervalMonths` on the Loan's terms; calendar days; the owners on the booking date; one `distribute` per split; `INTEREST_PERIOD_UNKNOWN` as proposed; §59E's case outside the basis with `SEVERAL_ALLOCATION_SETS`; terms and closings as part changes not here but **the new backlog row VC-X-54**; its own PR and e2e test, ACC7 and ACC8 unchanged; Financing unchanged). **Order (decided):** §58K (VC-X-34) first, which takes 0066; then §58M (VC-X-27); then §58L (VC-X-40); each migration takes the next free number at implementation. Backlog VC-X-40, created from the tax review of 2026-11-01 (`docs/germany/pruefbericht-2026-11-01.md`, question 22, „Muss geändert werden“; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): the allocation follows the actual change of the economic connection; interest period, change of use and payment date are separate; an annual interest paid in December is not allocated by December's use; recommended: interest over periods of use, the payment decides the year. The report lists VC-X-40 **before enablement** (tax-year view, Phase 7; a prerequisite of the go-live of the first productive installation, „Was das für die Freischaltung bedeutet“). **It changes §58D decision 1, which is the owner's (2026-10-31): amended by the owner's decision on open question 1 (2026-11-04), with the tax review as the reason; §58D's text is corrected with the implementation.** **Migration:** none for the rule itself (the view derives on read); one for the recorded interest period (open question 4, decided); none for open questions 9 and 10 as decided. Its number is the next free one at implementation (by the decided order after §58K's 0066 and §58M's; Kysely's Migrator refuses a migration whose name sorts before one already applied). Productive AfA recording stays disabled; nothing here touches it.

**What it amends:** §58D decision 1 ("the `LoanAllocation` set valid on the booking date … nothing is pro-rated"), "How the code's reality shapes" (decision 1), "What the view reads" ("per split: the set covering its booking date"), "The arithmetic" step 2, the example, the item's `loanAllocation`, the flag details and "Cross-check with Financing"; §58G's `partOn` (P's part on one side of a part change) and its "Not a part change" list; §59E's Loan of a capitalised interest source (open question 9).

**Unchanged guarantees:** the tax year (§58A, §58D decision 4): the booking year, the 10-day rule with the schedule's due date (`DE_CASH_TIMING@1` and its pinned hash unchanged), the classification's `taxYear`; the interest period never moves a split between years. Decisions 2, 5, 6 (largest remainder, `distribute`), 7 and, under open question 6's proposal, 3 (the owners on the booking date). Placement, signs, § 82b, the cap, `LOAN_INTEREST_NOT_ATTRIBUTED`'s keys, `UNATTRIBUTED_ITEMS`, the rule for `final`, §58E's year changes and acknowledgements, VC-8-05's AfA. **For every split the parts over all views sum exactly to its amount** (§58D "The arithmetic" 5), and per Loan and year the attributed plus the not attributed interest is the Loan's interest of the year, as today: the change moves interest between PropertyReferences (and, where a period reaches days without a set, from attributed to not attributed), never in or out of the year. The view writes nothing and stores nothing (P7-D8).

**Why a section of its own, after §58K:** VC-X-40 is a backlog item of its own, and its first step is an owner decision on §58D's decision 1. §58D keeps its text until the implementation corrects it (the amendment decided by the owner on 2026-11-04, open question 1).

### As the code stands (main 1c03873; paths relative to `services/de-backend/src/`)

- **The view's set per split:** `loanInterestOf` (`domains/taxation/tax-year-loan-interest.ts:74-109`) takes `setOn(loanSets, bookingDateOf(split.item))` (`:81`; `setOn`, `domains/financing/allocation.ts:80-82`: `VALID`, `validFrom ≤ day ≤ validUntil`), and P's part is `distribute(centsOf(amount), set.allocations)[index]` (`:95`; `distribute`, `domains/financing/debt.ts:92-102`, largest remainder over the whole set). Without a set or with a sum ≠ `1/1` the split is `NOT_ATTRIBUTED` (`:82-91`). Called once per view (`domains/taxation/tax-year-view.ts:171`). (The tax review cites `:76`; the lines moved since.)
- **The item's allocation** is one set: `TaxYearLoanAllocation` (`domains/taxation/tax-year-response.ts:153-163`: `allocationSetId`, `validFrom`, `validUntil`, `basis`, `share`, `propertyPart`, `taxConfirmation`); `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` names that one set (`tax-year-loan-interest.ts:127-131`).
- **The interest period exists, but only for the 10-day rule:** `interestTiming` (`domains/taxation/cash-timing.ts:123-141`) takes the schedule entry nearest to the booking date and gives `economicPeriod` from the day after the previous entry (or one month before the first) to its payment date. `timingOf` computes it only for splits the rule could move (`needsTiming`: a recurring category booked in a window, `infrastructure/postgres/tax-source-facts.ts:183`), reading the Loan's `VALID` terms and `loanSchedule` (`:243-258`). Outside the windows no period is read.
- **The schedule is monthly only:** §41.4's schedule has monthly payments from `firstPaymentDate` (`domains/financing/terms.ts:5-9`, `:129`). An interest the lender debits quarterly or yearly has no schedule entry of its own; `interestTiming` gives it the one month before the nearest monthly entry. *(Since VC-X-53, §58O: the terms state `paymentIntervalMonths`, the plan pays every 1, 3, 6 or 12 months, and the first entry's period is its interval; the interval on the terms is the lasting source of a quarterly or yearly period, Example 2 with interval 12 needs no recorded period.)*
- **The read:** `allocatedLoanInterest` (`infrastructure/postgres/tax-year-reads.ts:243-281`) reads the candidate splits, their meanings (`meaningsOf`, with `timingOf` inside) and every set of their Loans with `validUntil` (`:278-279`). It does not read the Loan's terms or `debtFrom` for the view.
- **The part change (§58G) uses the same rule twice:** `partOn` (`domains/taxation/attribution-part-rule.ts:23-39`) takes the set on the candidate's booking date (`:29`) and `distribute` (`:33`); called by the set history (`domains/taxation/attribution-parts.ts:169`) and by the split corrections (`domains/taxation/attribution-corrections.ts:67`, §58I Part 2).
- **§59E's capitalised interest** carries one set: `CapitalizedSourceInput.loan` `{ loanId, set, propertyCents }` and `CapitalizedSourceLoan` `{ loanId, allocationSetId, share, propertyPart }` (`domains/taxation/capitalized-items.ts:25`, `:31-37`), stored in a recorded version's component as `loan_id`, `allocation_set_id`, `share_numerator`, `share_denominator`, all set or all null (0055, `infrastructure/postgres/migrations/0055_construction_period_interest.ts:274-286`).
- **Financing's per-property payments** use the booking date too: `paymentsInYear` (`domains/financing/debt.ts:211-242`) takes `setOn(sets, s.bookingDate)` (`:228`) and refuses the year with `LOAN_NOT_ALLOCATED` where none covers it (`:229`). §58D decision 6 makes the view's part of a split equal to Financing's.

### The rule (decided 2026-11-04, open question 1)

**Each attributed interest split is distributed over its interest period, by the allocation sets valid on each day of it; the payment still decides the year.**

1. **The interest period** of a split with a `loanId`: the recorded `interestPeriod` of its current classification where one is given (open question 4, decided; for the allocation only, never for the 10-day rule), else the schedule's `economicPeriod` of `interestTiming` (§58A; the nearest entry, the day after the previous one to its payment date), computed for **every** candidate interest split, not only in the windows, and **clipped at the Loan's `debtFrom`** (§41.1, `domains/financing/loan.ts:67`: no interest accrues before the debt). The 10-day rule keeps reading its own timing as today (`timingOf`); the period here is a second use of the same function, not a change of §58A.
2. **The days:** every calendar day of the period, both ends inclusive (open question 5). For each day d, the set covering d (`setOn(sets, d)`, as recorded now, §58D "How the code's reality shapes"). Consecutive days with the same set form a **segment** `(set, days)`.
3. **Covered:** every day has a usable set (a complete `VALID` set, `sumsToOne`). Otherwise the split is **not attributed** (open question 3), reason `NO_LOAN_ALLOCATION` (some day without a set) or `ALLOCATION_SUM_NOT_ONE` (defensive, as today), with the uncovered days in the entry.
4. **P's weight** in a covered split: `w_P = Σ over segments (days_k / D) × share_k(P)`, with D the period's days and `share_k(P)` P's share in the segment's set (0 without an entry): an exact fraction, reduced. The weights of all PropertyReferences named by the segments' sets sum to exactly `1/1`.
5. **The parts:** one call of the existing `distribute` over those weights (`distribute(A, [{ propertyReferenceId, share: w_P }])`, §41.6: largest remainder, ties by `propertyReferenceId`), **once per split** (open question 7). The parts sum exactly to A; every view computes the same parts, since each distributes over the whole union.
6. **Case per view:** `ATTRIBUTED` when `w_P > 0`; `ELSEWHERE` when the split is covered and `w_P = 0`; `NOT_ATTRIBUTED` as in 3, listed in the views of every PropertyReference named by a `VALID` set of the Loan (today's `candidates`, unchanged).
7. **A period in one set** (the common case: no set boundary inside it) gives `w_P` = P's share in that set, so the part is exactly today's `distribute` over that set. **Only a split whose period contains a set boundary, or a day before the first set, changes.**
8. **Without a period** (no `VALID` terms, `NO_SCHEDULE`; open question 8): the split is distributed by the set on its **booking date** (today's rule) and carries the item flag `INTEREST_PERIOD_UNKNOWN`.
9. **The owners** of P's part: the participants on the **booking date** by §58C's `shareOut` (decision 3 unchanged; open question 6).
10. **The tax year** is untouched: an interest period reaching into the previous year (December's interest paid in January) is distributed by that December's sets, and the split stays in the year §58A gives it.

### Examples (synthetic)

PropertyReferences P1 and P2 (`propertyReferenceId` P1 < P2). P1 owned by A and B `"1/2"` each (A < B), P2 by C `"1/1"`, all from 2026-01-01. Confirmed `OUTFLOW` debits with a `LOAN_INTEREST` split carrying the Loan's `loanId`.

**1. A set change within an interest period.** Loan L: `debtFrom` 2027-01-01, terms with `firstPaymentDate` 2027-01-31 (monthly, due on the last day). Sets, `MANUAL`: S1 from 2027-01-01, P1 `"1/1"`; S2 from **2027-03-16**, P1 `"1/2"`, P2 `"1/2"`.

| Booking date | Interest | Period (schedule) | Segments | Today (set on the booking date) | §58L |
|---|---|---|---|---|---|
| 2027-03-31 | 310.00 | 2027-03-01 – 2027-03-31, 31 days | S1 15 days, S2 16 days | S2: P1 155.00, P2 155.00 | `w_P1` = 15/31 + 16/31 × 1/2 = **23/31**, `w_P2` = **8/31**: P1 **230.00**, P2 **80.00** |
| 2027-04-30 | 300.00 | 2027-04-01 – 2027-04-30 | S2 30 days | S2: 150.00, 150.00 | S2 alone: 150.00, 150.00 (unchanged) |

- **The owners:** P1's 230.00 → A 115.00, B 115.00; 150.00 → 75.00 each; P2's parts → C.
- **2027, sum across views unchanged:** today P1 305.00 + P2 305.00; under §58L P1 380.00 + P2 230.00; both **610.00**, exactly the two debits. Each split's parts sum to its amount in both.
- **Cent rounding via `distribute`** (had the 2027-03-31 interest been **100.00**): 10,000 cents × 23/31 = 7,419.35… and × 8/31 = 2,580.64…; the floors 7,419 and 2,580 leave one cent, which goes to the larger remainder (0.64…, P2): **P1 74.19, P2 25.81**, summing to 100.00. P1's 7,419 over A and B are 3,709.5 each: the cent by the lower `ownerPartyId`, **A 37.10, B 37.09**. (Rounded in two steps, open question 7's alternative: the segments 48.39 and 51.61 by days, then each by its set, P1 48.39 + 25.81 = 74.20 and P2 25.80; one cent apart.)

**2. Annual interest paid in December across a change of use.** Loan M: `debtFrom` 2026-01-01, `INTEREST_ONLY` terms with `firstPaymentDate` 2026-01-31 (DE's schedule is monthly); the lender debits the year's interest once, on **2027-12-30**: **3,650.00** for 2027-01-01 – 2027-12-31. Sets, `MANUAL`: T1 from 2026-01-01, P1 `"1/1"`; T2 from **2027-10-01**, P2 `"1/1"` (the funds' use changed on that day).

- **Today:** the set on 2027-12-30 is T2: **P2 3,650.00**, P1 nothing. This is the case question 22 names („Jahreszins im Dezember nicht nach Dezember-Verwendung aufteilen“).
- **§58L with the schedule's period alone:** the nearest entry is 2027-12-31, the period 2027-12-01 – 2027-12-31, wholly T2: **still P2 3,650.00**. The monthly schedule cannot say the interest is annual (open question 4; the payment interval on the terms is backlog VC-X-53).
- **§58L with the year as the interest period** (open question 4, decided: a recorded period 2027-01-01 – 2027-12-31): T1 273 days (January–September), T2 92 days, D = 365: P1 3,650.00 × 273/365 = **2,730.00** (A 1,365.00, B 1,365.00), P2 × 92/365 = **920.00** (C). Sum 3,650.00.
- **The year:** 2027 in every variant (booked in 2027; the schedule's due date 2027-12-31 lies in 2027). **Variant, paid 2028-01-05:** the 10-day rule (the schedule's due date 2027-12-31, in the window) puts it into 2027 with `ATTRIBUTED_BY_10_DAY_RULE`, exactly as today; its parts are those above, and no set of 2028-01-05 is read for it.

**3. The first period and a day before the first set.** Loan N: `debtFrom` 2027-03-16, `firstPaymentDate` 2027-03-31; set U1 from 2027-03-16, P1 `"1/1"`; interest 81.00 booked 2027-03-31.

- The schedule's period would be 2027-03-01 – 2027-03-31 (one month before the first entry); **clipped at `debtFrom`** it is 2027-03-16 – 2027-03-31, wholly U1: P1 81.00, as today.
- **Variant, U1 from 2027-03-20:** the days 2027-03-16 – 2027-03-19 have no set. Today the booking date is covered: P1 81.00. Under §58L (open question 3, decided) the split is **not attributed**, `NO_LOAN_ALLOCATION` with `uncovered: [{ from: "2027-03-16", until: "2027-03-19" }]`, listed in P1's `notAttributed`, and P1's 2027 carries `LOAN_INTEREST_NOT_ATTRIBUTED` (`interestTotal` 81.00). Under the alternative (not taken): P1 60.75 (12 of 16 days) attributed, 20.25 not attributed.

### In the view (additive DTO changes)

- **`loanAllocation`** of an item gains `interestPeriod: { from, until, source }` (`source`: `LOAN_SCHEDULE`, or the recorded period (open question 4, decided); `null` under rule 8) and `segments: [{ from, until, allocationSetId, basis, share }]` (P's share in the segment's set, `null` where P has no entry), sorted by `from`. `share` is P's weight `w_P` (`"23/31"`); `allocationSetId`, `validFrom`, `validUntil` and `basis` name the set when one set covers the whole period, else `null`. `propertyPart` is P's part, as today.
- **A not attributed entry** gains the same `interestPeriod` and `uncovered: [{ from, until }]`; its `href` stays `/loans/{id}/allocations?asOf=<bookingDate>`.
- **`LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`:** one entry per multi-entry `PURCHASE_PRICE` set among the item's segments, each `{ loanId, allocationSetId, confirmation }` (§58E Part 3: confirming a set clears only its own entry; the item flag is informative once every one is confirmed).
- **New item flag `INTEREST_PERIOD_UNKNOWN`** (rule 8): `details: { loanId, reason: "NO_SCHEDULE" }`; **open** when the Loan has more than one `VALID` set, **informative** with exactly one (open question 8).
- **No other code** is added or removed; `LOAN_INTEREST_NOT_ATTRIBUTED`'s keys (`loanIds`, `interestTotal`, `splitIds`) are unchanged.

### The effect on `final`

- **The rule for `final` stays §58C's.** A year can become not final (a period reaching a day before the Loan's first set, Example 3's variant; an `INTEREST_PERIOD_UNKNOWN` open) or final (interest booked before a set's `validFrom` whose whole period the set covers, e.g. paid early); figures of P1 and P2 move between them as in Example 1. **A release note** names both after deployment. No year is productively filed yet (the go-live of the first productive installation waits for VC-X-40, among others), so no flag is raised by the deployment itself (open question 2).
- **ACC7 and ACC8** (open question 11): ACC8's Loan (terms from 2026-07-31, set from 2026-10-01, interest booked 2026-09-20) has the period 2026-09-01 – 2026-09-30 without a set: not attributed, `NO_LOAN_ALLOCATION`, the year's flags exactly `["LOAN_INTEREST_NOT_ATTRIBUTED"]` as today. **ACC7's two Loans have no terms** (no schedule): both fall under rule 8, by the booking date as today (450.00 attributed `"1/1"`, 120.00 not attributed); the first carries `INTEREST_PERIOD_UNKNOWN` **informative** (one `VALID` set), which ACC7 does not assert against, and the second is listed as today. **So both run unchanged under the decisions** (open questions 8 and 11, as proposed).

### Interaction with VC-X-28/48/49/50/51 (§58E, §58G–§58J)

- **`ATTRIBUTION_INPUT_CHANGED` (§58E, VC-X-28; §58H Part 1's `LOAN_CLOSED`):** unchanged. The interest period moves no year (rule 10), so no year kind gains or loses a change.
- **`PROPERTY_PART_CHANGED` (§58G, VC-X-48) — does a changed distribution count?** **Yes, when a record moved it, by §58G's one rule unchanged:** `partOn` becomes the period distribution (the same function as the view), so a set added or voided after 31 December of the item's year is a part change whenever it changes P's part, now also when it covers only days inside a period. Example 1 with S2 recorded on **2028-02-10**: the debit of 2027-03-31 moves P1 310.00 → 230.00 (`ATTRIBUTED` → `ATTRIBUTED`) and P2 `NONE` → `ATTRIBUTED` 80.00 (today 310.00 → 155.00 and → 155.00): both 2027 views flagged, with the new parts in `items` and in the fingerprint. **§58G's "Not a part change: a set appended with a `validFrom` after every booked split"** narrows to "after the end of every booked split's interest period" (a debit booked 2027-03-28 for a period to 2027-03-31 and a set from 2027-03-30 is a part change under §58L, none today).
- **The deployment itself is no part change:** it is no AuditRecord, and §58G's rule compares two sides of one record with the code as it is. Figures that move by the new rule move without a flag (open question 2).
- **Terms and a closing move the period, not only the year:** a `LoanTerms` record (`LOAN_TERMS_ADDED`/`_VOIDED`) or a Loan's `CLOSED` record after the year's end changes the schedule's entries, so a split's period and with it P's part, also outside the windows and without a year change. Today those records are only year kinds (0065's `tax_year_acknowledgement_kind_entity` binds `LoanTerms` and `Loan` to the year shape, and the part-item trigger admits only the set, deposit and correction kinds, `0065_tax_year_deposit_and_correction_movers.ts:21-33`, `:59`). Open question 10, decided: not in VC-X-40 but backlog **VC-X-54**; until then a test pins that such a record after the year's end can move a part without a flag. **Done (VC-X-54, §58P, migration 0071):** such a record is a part change of kind `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED` or `LOAN_CLOSED_PART`; the pin is replaced by its inverse with a counter-check.
- **A recorded interest period** (open question 4, decided) is a person's statement on the split, like a `taxYear` override (§58G "Not a part change"): no part change.
- **§58H Part 2 (VC-X-49), §58I Part 1 (VC-X-50), §58J (VC-X-51):** deposits only; unaffected. **§58I Part 2's split corrections** compare P's parts with `partOn` (`attribution-corrections.ts:67`) and follow the new rule; a correction that changes an interest split's booking date can now move its period and so its part, which that rule already flags.
- **§58E Part 3's set confirmations:** per set, unchanged; an item spanning two multi-entry `PURCHASE_PRICE` sets needs both confirmed (above).

### Database

- **The rule itself: no migration.** Nothing is stored; the view, the part changes and §59E's matching derive on read.
- **Decided (2026-11-04): one migration,** for the recorded interest period (open question 4: `tax_classification.interest_period_from`/`_until`, both or neither, from ≤ until, only on a `LOAN_INTEREST` split with a `loanId`, guarded past the repository like §59F's performance), the next free number at implementation (after §58K's 0066 and §58M's, the decided order).
- **Not in VC-X-40:** the part kinds of terms and closings (open question 10: backlog VC-X-54, there `change_kind`, `kind_entity` and the part-item trigger of 0065 widened); a recorded §59E component without a single set (open question 9: not taken; `SEVERAL_ALLOCATION_SETS` instead, 0055 unchanged).
- **No route changes;** `docs/development/api-inventory.md` unchanged.

### The code that changes (pointers)

- `domains/taxation/tax-year-loan-interest.ts` (`loanInterestOf`: the period, the segments, the weights, one `distribute`; the DTO, the price flag per set, `INTEREST_PERIOD_UNKNOWN`), `tax-year-response.ts:153-163`;
- one shared function for the view and `partOn` (`attribution-part-rule.ts:23-39`), so the part change and the view cannot drift;
- `infrastructure/postgres/tax-year-reads.ts:243-281` (each candidate Loan's `VALID` terms, schedule and `debtFrom`, in the same snapshot; the candidates of §58G and §58I gain their period);
- the classification path for the recorded `interestPeriod` (open question 4) and the migration;
- §59E's `capitalized-items.ts` (open question 9: `SEVERAL_ALLOCATION_SETS`); `domains/financing/debt.ts` unchanged (open question 12).

### Tests and mutations

- **Domain (pure), a new file** `domains/taxation/tax-year-loan-periods.test.ts` (`tax-year-loan-interest.test.ts` has 628 lines): Examples 1–3 at both levels with every figure above (the parts, the owners, 2027's lines, the cent case and its tie at the owner level); the period in one set equal to today's `distribute` (rule 7) for a property-based sample over seeded sets and periods; **unchanged money sums:** for every split the parts over all views sum to its amount, per Loan and year attributed + not attributed = the Loan's interest, and every non-interest line, section and `result` is the same as without the change; the year unchanged in every case, including the 10-day variant of Example 2 (`ATTRIBUTED_BY_10_DAY_RULE` as today); the clip at `debtFrom`; a period across 31 December allocated by December's sets and kept in its §58A year; `INTEREST_PERIOD_UNKNOWN` open and informative; `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` per segment set; §58G's part change for Example 1 recorded after the year's end, and a set within the period after the booking date (a part change now); the recorded `interestPeriod` (open question 4): Example 2 with the recorded year (P1 2,730.00, P2 920.00), the 10-day rule ignoring it; a `LoanTerms` record after the year's end moving a part without a flag, pinned until VC-X-54.
- **Repository (PostgreSQL):** Example 1 through the real read (terms, sets, splits), the view's and `partOn`'s parts equal; **Realm isolation:** another Realm's Loan with the same dates and sets changes nothing here, every new query (terms, `debtFrom`) carries the Realm; the recorded period's guard past the repository with a counter-check (a raw insert with `from` > `until`, with one end only, on a split without `loanId`; each accepted for a valid row); **history:** the sets' and terms' AuditRecords as today, and reading the view writes no AuditRecord and no row ("no cash mutated").
- **End to end:** a new `tax-year-loan-periods.e2e.test.ts`: Example 1 and 3 through the HTTP API at both levels, the part change of S2 recorded after the year's end, Realm isolation. ACC7 and ACC8 unchanged (above; open question 11).

**Mutations** that must turn the tests red (each applied alone, restored byte for byte): the set taken on the booking date again (`setOn(…, bookingDate)` in the new function); the period's last day dropped (exclusive end); the clip at `debtFrom` removed; the weights distributed per segment and summed (two roundings, the cent case moves); an uncovered day ignored (Example 3's variant attributed); the view's function and `partOn` diverging (one of them on the booking date); the 10-day rule fed with the allocation period (a year moves); `INTEREST_PERIOD_UNKNOWN` always informative (as decided); the recorded `interestPeriod` ignored (Example 2 by December's use again) or fed to the 10-day rule (a year moves); the guard on the recorded period without its `from ≤ until` test.

### The text that changes with the implementation

- **§58D decision 1** (amended by the owner's decision of 2026-11-04, open question 1): „The allocation follows the periods of use: each interest split over its interest period by the sets valid on each day (§58L); the payment decides the year (§58A).“ The original wording stays quoted as the decision of 2026-10-31, amended on the owner's date. "How the code's reality shapes" (decision 1), "What the view reads" (per split), "The arithmetic" step 2, the example's set column and "Cross-check with Financing" point to §58L.
- **§58G** "P's part of an item" and "Not a part change" as above; **§59E**: the reason `SEVERAL_ALLOCATION_SETS` (open question 9, decided).
- **The invariant suite** (`docs/development/invariant-suite.md:867`, "Interest of an allocated Loan is never silent"): "where a usable set covers their booking date" becomes "where usable sets cover every day of their interest period".

### As implemented (VC-X-40)

Implemented as specified and decided (L1–L12, Entscheidung des Projektinhabers, 2026-11-04), with **migration 0069** (the next free number after §58M's 0068; verified: 0068 was the last on main e7cb10e). Paths relative to `services/de-backend/src/`.

**What was built:**

1. **One function for every reader** (`domains/taxation/loan-interest-periods.ts`): `interestPeriodOf` (rule 1: the classification's recorded period, else `interestTiming`'s schedule period clipped at `debtFrom`; `null` without payment dates) and `distributeOverPeriod` (rules 2–8: the `VALID` sets' segments over the period, calendar days both inclusive, `uncovered` days, `ALLOCATION_SUM_NOT_ONE` defensively, the exact weights `w_P` reduced, **one** `distribute` over them; without a period the booking date's set). `loanInterestOf` (the view), `partOn` (§58G, and through it §58I Part 2's `splitPartOn`) and §59E's `capitalizedLoanInterestOf` all call it, so they cannot drift.
2. **The read** (`infrastructure/postgres/loan-interest-periods.ts`, `loanPeriodFactsOf`): each candidate Loan's `debtFrom` and the payment dates of its `VALID` terms' schedule (`loanSchedule`, cut at a closing as Financing's), in the view's snapshot and **in the Realm** (`readLoanIn`; `periodsOf` gained an optional Realm filter). Used by `allocatedLoanInterest` (view, §58G's candidates), `capitalizedLoanInterestOf` (§59E) and `correctionHistoriesOf` (§58I Part 2: each split's period by its own booking date and classification). The 10-day rule's `timingOf` is unchanged and never sees the recorded period.
3. **The DTO** (additive): `loanAllocation.interestPeriod` (`{ from, until, source }`, `source` `LOAN_SCHEDULE` or `CLASSIFICATION`; `null` under rule 8) and `loanAllocation.segments` (`[{ from, until, allocationSetId, basis, share }]`, P's share in each set or `null`; `[]` under rule 8); `share` is `w_P`; `allocationSetId`, `validFrom`, `validUntil`, `basis` and `taxConfirmation` name the set only when one set covers the whole period (or, under rule 8, the booking date). A not attributed Loan entry gains `interestPeriod` and `uncovered` (in the API flattened beside `reason`, `candidates`, `href`).
4. **Flags:** `INTEREST_PERIOD_UNKNOWN` (item, rule 8) with `details: { loanId, reason: "NO_SCHEDULE", validAllocationSets }`, open with more than one `VALID` set, informative with one (`flagIsOpen`); `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` once per multi-entry `PURCHASE_PRICE` set among the segments, each with its own `confirmation`; §59E's `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` and `capitalizedSourcesOf`'s `notSources` gain the reason `SEVERAL_ALLOCATION_SETS` (after the record's reasons, before the basis check).
5. **The recorded period (L4):** `POST /tax-classifications` takes `interestPeriod: { from, until }` (`until` not before `from`, else `400 OUT_OF_RANGE`; a source other than `TRANSACTION_SPLIT`: `400 NOT_SUPPORTED`); on a split without a `loanId` or not of category `LOAN_INTEREST` the create refuses with `400 NOT_SUPPORTED` at `interestPeriod` (the existing `FIELD_NOT_SUPPORTED`). Stored, in the response and in the `TAX_CLASSIFIED` AuditRecord's metadata only when given; the idempotency fingerprint gains it only when given (keys stored before replay). No route changes; `docs/development/api-inventory.md` unchanged (`yarn api:inventory:check` green).
6. **Migration 0069** (`0069_loan_interest_period.ts`): `tax_classification.interest_period_from`/`_until` (`date`); CHECK `tax_classification_interest_period` (both or neither, `from ≤ until`, only with `source_type` `TRANSACTION_SPLIT`); the before-insert guard `tax_classification_interest_period_split` (the split of the Realm has a `loan_id` and the category `LOAN_INTEREST`, else `INTEREST_PERIOD_NOT_ALLOWED`); 0068's frozen guard `tax_classification_weg_source_fixed` covers the two columns. No backfill; `down` refuses while a period is stated.

**Deviations and interpretations** (none changes a decided rule):

- (a) The recorded period's `source` is named `CLASSIFICATION` (the section left the value open; as `ofYearSource`).
- (b) `INTEREST_PERIOD_UNKNOWN`'s `details` carry a third key, `validAllocationSets`, besides `loanId` and `reason`: the review decides open or informative from the flag itself (L8), as `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` reads its `confirmation`.
- (c) The clip at `debtFrom` applies to the schedule's period only (rule 1 places it there); a recorded period is the lender's statement and is taken as recorded. No further bound (length, nearness to the booking date) is checked: none is specified.
- (d) A not attributed entry carries no `INTEREST_PERIOD_UNKNOWN` (its `interestPeriod` is `null`; the year is open by `LOAN_INTEREST_NOT_ATTRIBUTED` anyway).
- (e) Under rule 8 `segments` is `[]` (no period, no runs of days); the set fields name the booking date's set as before.
- (f) **Figures of existing tests that change by the decided rule** (rule 10, as §58D's example now notes): VC-X-29's e2e test `tax-year-loan-interest.e2e.test.ts`, the 2028-01-03 debit paying December 2027: P1 313.60 → **224.00**, P2 134.40 → **224.00**; 2027 P1 808.61 → **719.01** (A 404.31 → 359.51, B 404.30 → 359.50), P2 539.39 → **628.99**; the sum 1,348.00 unchanged. No other amount, sum or threshold of an existing test changed. Additive only: the new DTO keys in `api/tax-years.test.ts` and `tax-year-loan-interest.test.ts`; the informative `INTEREST_PERIOD_UNKNOWN` on Loans without terms in `tax-year-loan-interest-repository.test.ts` and `loan-interest-capitalized.e2e.test.ts` (figures unchanged). The pure fixtures of VC-X-29, VC-X-48 and §59E (`tax-year-loan-interest.test.ts`, `attribution-parts.test(-support).ts`, `capitalized-interest.test.ts`, `tax-year-interest.test.ts`, `api/tax-years.test.ts`) state a one-day period on the booking date, which is rule 7's case, so their booking-date examples keep every figure. The down tests of 0045, 0046, 0047 and 0067 run 0069's `down` first.
- (g) **ACC7 and ACC8 unchanged** (no line of `phase-7-acceptance*` or `phase-8-acceptance*` touched) and green, as open question 11 foresaw; ACC7's Loans have no terms, so their interest is by the booking date with an informative `INTEREST_PERIOD_UNKNOWN`, which ACC7 does not assert against.
- (h) No pinned rule hash changes (`DE_CASH_TIMING@1` untouched; `frozen-rules.test.ts` unchanged). Financing (`paymentsInYear`, §41.6) unchanged (L12).

**Tests:** `domains/taxation/tax-year-loan-periods.test.ts` (Examples 1–3 with every figure at both levels, the cent case and its owner tie, the two-step alternative 74.20 refuted, rule 7 over 200 seeded cases, the money sums over 60 seeded scenarios (per split, per Loan, never in or out of the year), every non-interest line, section and `capitalized` unchanged, the period across 31 December, the 10-day variant of Example 2, both levels of `INTEREST_PERIOD_UNKNOWN`, the price flag per segment set, `partOn` equal to the view, §58G's part change of Example 1 and of a set inside a period, the terms pin until VC-X-54, §59E's `SEVERAL_ALLOCATION_SETS`, a `VOID` set); `infrastructure/postgres/tax-year-loan-periods-repository.test.ts` (Examples 1 and 3 through the real read, `partOn` over the read equal to the view, rule 8, Example 2 with the recorded period, its AuditRecord and the 10-day rule ignoring it, a `VOID` later terms period (due on the 15th) never read with the same terms `VALID` as counter-check (review round 1 on #270), the refusals, 0069 past the repository with each counter-check, the frozen columns, reads writing nothing, Realm isolation); `tax-year-loan-periods.e2e.test.ts` (Examples 1 and 3 through the HTTP API at both levels, S2 recorded on 2028-02-10 as a part change of 2027 in both views, Example 2's recorded period through `POST /tax-classifications` with its refusals, Realm isolation).

**Mutations** (each applied alone, restored byte for byte with `sha256sum -c`; red tests in the three new files):

| Mutation | Red |
|---|---|
| the set taken on the booking date again (`distributeOverPeriod`) | 21 |
| the period's last day dropped (exclusive end) | 17 |
| the clip at `debtFrom` removed | 6 |
| the weights distributed per segment and summed (two roundings) | 1 |
| an uncovered day ignored | 3 |
| `partOn` on the booking date (view and part change diverge) | 5 |
| the 10-day rule fed with the recorded period | 1 |
| `INTEREST_PERIOD_UNKNOWN` always informative | 1 |
| the recorded `interestPeriod` ignored | 4 |
| 0069's CHECK without `from ≤ until` | 1 |
| 0069's CHECK without the split-only clause | 1 |
| 0069's guard without the Loan and category test | 1 |
| 0069's frozen guard without the two columns | 1 |
| the create's check removed (the guard then refuses unmapped) | 2 |
| `SEVERAL_ALLOCATION_SETS` dropped in the view | 1 |
| the price flag for the first segment set only | 1 |
| rule 8 without `INTEREST_PERIOD_UNKNOWN` | 2 |
| `loanPeriodFactsOf` without its `VALID` filter on the terms (a `VOID` period read into the schedule; review round 1 on #270) | 1 |

**Release note** (open question 2, decided: no flag for the deployment): *From VC-X-40 on, the tax-year view distributes each Loan interest split over the days of its interest period by the allocation sets valid on each day, instead of by the set on its booking date (§58D decision 1 as amended by the owner on 2026-11-04). Figures move between PropertyReferences only where an interest period contains a set change (or a day before the first set, then the whole split is shown as not attributed); a year can become not final (a period reaching before the Loan's first set; `INTEREST_PERIOD_UNKNOWN` open for a Loan without terms and with several sets) or final (interest booked before a set's `validFrom` whose period the set covers). The tax year of every split, the totals per Loan and year, and Financing's payments read are unchanged. December's interest paid in January is distributed by December's sets. A period differing from the monthly schedule (annual or quarterly interest) can be recorded on the classification (`interestPeriod`); the payment interval on the terms follows with VC-X-53, terms and closings as part changes with VC-X-54. No year is productively filed yet, so no change flag is raised by the deployment.*

### Open questions (decided)

1. **Amend §58D decision 1** (the owner's, 2026-10-31), with the tax review's question 22 as the reason. **Decided (as proposed):** amend it to the rule above: each interest split over its interest period by the sets valid on each day, the payment still deciding the year, nothing else of §58D changed. **Alternative (not taken):** keep decision 1 (the booking date) and raise an open item flag on each interest item whose interest period contains a set boundary, figures unchanged and the year not final, until a person states the split; this stays „abweichend“ against question 22.
2. **No flag for the deployment.** **Decided (as proposed):** the figures that move by the new rule move without a change flag (a code change is no record, and no year is productively filed before the go-live this item is a prerequisite of), with a release note. **Alternative (not taken):** a one-time informative year flag `ALLOCATION_RULE_CHANGED` on each year whose interest parts differ from the booking-date rule, which needs the old rule kept beside the new one.
3. **A period with days without a set.** **Decided (as proposed):** the whole split not attributed (`NO_LOAN_ALLOCATION` with `uncovered`), never estimated, as decision 5 says for a booking date without a set. **Alternative (not taken):** the covered days' part attributed and the rest listed as not attributed, one split in two places (`lineAmount` and a not attributed remainder), more precise but a new shape of `notAttributed`.
4. **Where the interest period comes from.** DE's schedule is monthly only, so the schedule alone never gives an annual or quarterly period, and Example 2 stays allocated by December's use. **Decided (as proposed, with an addition):** an optional recorded interest period on the split's classification (`interestPeriod: { from, until }`, evidence from the lender's statement, as §59F's performance; migration), which wins over the schedule's for the allocation only, never for the 10-day rule. **Addition (the owner's):** a new backlog row, **VC-X-53**: `paymentIntervalMonths` on the Loan's terms, the lasting place of the fact (an annually paying Loan has a wrong schedule and a wrong remaining debt today too); once it exists, a recorded `interestPeriod` that deviates from the schedule is flagged. **Alternative (not taken in VC-X-40; it becomes VC-X-53):** a payment interval on the Loan's terms (§41.2, `paymentIntervalMonths` 1/3/6/12), which changes §41.4's schedule, the remaining debt and the payments read too.
5. **Counting the days.** **Decided (as proposed):** calendar days, both ends inclusive (taggenau, as the use changes on a day). **Alternative (not taken):** 30/360, as the schedule computes interest (`terms.ts:8`): a February day weighs more, a 31st nothing.
6. **The owners of P's part.** **Decided (as proposed):** unchanged, the owners on the booking date (decision 3, §58C's one share date for every item; question 22 speaks of the Loan's use, not of the owners). **Alternative (not taken):** the owners per day of the interest period as well, a second distribution with its own rounding and a second share date only for interest.
7. **Rounding.** **Decided (as proposed):** one `distribute` per split over the exact weights (one rounding, the parts sum exactly, §58D decision 6's "once per step"). **Alternative (not taken):** two steps, the split by days over the segments, then each segment over its set (each segment reads like a split of its own; one cent apart in Example 1's cent case).
8. **No schedule.** **Decided (as proposed):** by the booking date's set, with `INTEREST_PERIOD_UNKNOWN`, open when the Loan has more than one `VALID` set and informative with one (ACC7 unchanged). **Alternative (a, not taken):** always open: ACC7's 2027 gains an open `INTEREST_PERIOD_UNKNOWN` (count 1; ACC7's assertions still pass, 2027 is not final anyway, but `review.open` changes). **Alternative (b, not taken):** not attributed: ACC7's 450.00 leaves `LOAN_INTEREST` (2,899.48 → 2,449.48) and ACC7 must change.
9. **§59E's capitalised interest across a set change.** A recorded component stores one `allocation_set_id` and share (0055). **Decided (as proposed):** a capitalised interest split whose period spans more than one set keeps `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` open with a new reason `SEVERAL_ALLOCATION_SETS` and enters no basis (Bauzeitzinsen with a change of use in the period are rare); recording stays disabled anyway. **Alternative (not taken):** the component stores the weight with `allocation_set_id` `NULL` (0055's CHECK relaxed, migration).
10. **Terms and closings as part changes.** **Decided (as proposed):** not in VC-X-40; a new backlog row (**VC-X-54**, created) for `PROPERTY_PART_CHANGED` kinds of `LoanTerms` and `Loan` `CLOSED` records (migration), as VC-X-49 left VC-X-50; until then a test pins that such a record after the year's end can move a part without a flag. **Alternative (not taken):** in VC-X-40, new part kinds (e.g. `LOAN_TERMS_PART_ADDED`, `LOAN_TERMS_PART_VOIDED`, `LOAN_CLOSED_PART`) with 0065's CHECKs and trigger widened; one AuditRecord can then be a year and a part change (`CHANGE_AMBIGUOUS`, §58G open question 4).
11. **Order, tests, ACC7 and ACC8.** **Decided (as proposed):** after the owner's decision on 1, a PR of its own (no migration unless 4, 9 or 10 need one; as decided, 4 needs one, 9 and 10 none), its own e2e test `tax-year-loan-periods.e2e.test.ts`; ACC7 and ACC8 unchanged (above). **Alternative (not taken):** Example 1 added to ACC7 (a second set in 2027), which changes ACC7's 2027 figures.
12. **Financing's per-property payments.** **Decided (as proposed):** unchanged (`paymentsInYear` by the booking date's set: a payments and debt read by ADR-038's one key on the day, not a tax figure); §58D's cross-check narrowed to splits whose period lies in one set, and the difference documented. **Alternative (not taken):** Financing distributes interest by periods too, so the two reads agree again; a change of §41.6 and its tests.

**Decided by the owner on 2026-11-04 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-04“; the owner's preamble for §58K, §58L and §58M, then the part on §58L; L1–L12 are open questions 1–12 above; the part on §58K is recorded with VC-X-34, the part on §58M in §58M):

> Ich lese die drei Abschnitte §58K, §58L und §58M auf `main` mit ihren offenen Fragen.
>
> Hier die 29 Entscheidungen. Abweichungen vom Vorschlag: K4 (beides), L4 (Vorschlag plus Backlog-Zeile), M3 (Alternative). Reihenfolge: §58K zuerst, damit bekommt VC-X-34 die 0066; dann §58M, dann §58L.
>
> **§58L, VC-X-40: wie vorgeschlagen, L4 mit Zusatz**
>
> - **L1: §58D Entscheidung 1 wird geändert**, wie vorgeschlagen. Frage 22 sagt „muss geändert werden“; die Alternative bliebe abweichend und würde das Go-live blockieren. Nur die Zuordnung des Zinses über den Zinszeitraum, die Zahlung entscheidet weiter das Jahr.
> - **L2, L3, L5 bis L12: wie vorgeschlagen.** Kein Deployment-Flag, ganzer Split nicht zugeordnet bei Lücken, Kalendertage, Eigentümer am Buchungstag, eine Verteilung je Split, `INTEREST_PERIOD_UNKNOWN` wie vorgeschlagen, §59E-Fall bleibt mit `SEVERAL_ALLOCATION_SETS` außerhalb der Basis, Konditionen und Schließungen als neue Zeile, eigener E2E-Test, Financing bleibt operativ.
> - **L4: wie vorgeschlagen, plus eine Backlog-Zeile.** Der erfasste `interestPeriod` an der Klassifikation macht das Dezember-Beispiel abbildbar und ist verhältnismäßig, weil deutsche Annuitätendarlehen fast immer monatlich zahlen. Der dauerhaft richtige Ort des Fakts ist aber das Zahlungsintervall in den Konditionen, denn ein jährlich zahlendes Darlehen hat heute auch einen falschen Plan und eine falsche Restschuld. Also neue Zeile `paymentIntervalMonths` an den Terms; sobald sie da ist, wird ein erfasster Zeitraum, der vom Plan abweicht, geflaggt.

**Still open (owner):** none. Open questions 1–12 are decided (2026-11-04, above), each as proposed and open question 4 with the addition of a backlog row, so the body's proposals are the decisions and the alternatives are not taken. **Follow-up backlog rows the decisions create:** VC-X-53 (`paymentIntervalMonths` on the Loan's terms; then a recorded `interestPeriod` deviating from the schedule is flagged; open question 4) and VC-X-54 (Loan terms changes and Loan closings as `PROPERTY_PART_CHANGED` kinds under the period distribution; open question 10). **Order (decided):** §58K (VC-X-34) first, which takes 0066; then §58M (VC-X-27); then §58L (VC-X-40); each migration takes the next free number at implementation.

---

# 58M. Maintenance Paid from the Hausgeld in the Anschaffungsnahe Check (VC-X-27, implemented: migration 0068; VC-X-56 implemented: migration 0083)

**Status:** **implemented** (VC-X-27, migration 0068, PR #269, not merged; below, "As implemented (VC-X-27)"); specified and decided 2026-11-04. **Amended by VC-X-56: implemented** (migration 0083, PR #535; open questions 1–14 decided by the owner on 2026-12-20, all as proposed with two additions; capitalising the Hausgeld share above 15 %; "Amendment: the Hausgeld maintenance share above 15 %" and its "As implemented (VC-X-56)" at the end of this section). **Open questions 1–11 decided by the owner on 2026-11-04** (chat; "Decided by the owner on 2026-11-04 (chat)" under "Open questions (decided)" at the end of this section; Entscheidung des Projektinhabers, 2026-11-04): each as proposed except open question 3, where the **alternative** is taken (the statements read up to the search range's end, W + 365 days; a later-recorded line with performance in the window lands in `SOURCES_OUTSIDE_SEARCH_RANGE`), and open question 7, decided symmetric but over question 3's range (`WEG_STATEMENT_MISSING` for every financial year overlapping S to W + 365 days, so the check becomes final about five years after the transfer, not seven). The rule, the examples, the tests and the mutations below are rewritten to these decisions. **Order (decided):** §58K (VC-X-34) first, which takes 0066; then §58M (VC-X-27); then §58L (VC-X-40); each migration takes the next free number at implementation. Backlog VC-X-27 (§58B open question 12, review on #167; §58C decision 5: „not in VC-7-04; the view shows the check's `NOT_FINAL`. Follow-up: backlog VC-X-27“). **Answered by the tax review of 2026-11-01** (`docs/germany/pruefbericht-2026-11-01.md`, question 16; checklist A2b; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): „anteilige Maßnahmen am Gemeinschaftseigentum zählen mit; Rücklagenzuführung kein Aufwand (BFH IX R 19/24); Zeitpunkt die erbrachte Bauleistung; ohne Leistungsdaten manuelle Prüfung“. The date follows VC-X-38 (§59F). The report recommends VC-X-27 **before enablement** („Empfohlen vor der Freischaltung“); the owner placed it in **stage 2** (§59G "Stage 3, not a prerequisite of stage 1", the decision of 2026-11-01) and named it a prerequisite of the release of stage 2 (236-5, §60A) and of the go-live of the first productive installation (the Phase-7 freeze point, §59F). **Migration: the next free number at implementation** (by the decided order after §58K's 0066 and before §58L's; Kysely's Migrator refuses a migration whose name sorts before one already applied). Productive AfA recording stays disabled; nothing here touches it.

**What it amends:**
- §58B "The anschaffungsnahe check" ("Not summed, and said so: maintenance paid from the Hausgeld", `final`'s reason `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`), §58B "Never counted twice" („No route of this section reads `weg_statement_cost_line`“) and §58B open question 12 (its proposal "dated at the end of the statement's period (or pro rata by days in the window)" is replaced: the tax review dates by the work performed);
- §58C decision 5 and §58C "Maintenance paid from the Hausgeld (§58B open question 12) is not picked up here": unchanged in substance (the view never adds a cost line), the check now counts them;
- §59F "Not in VC-X-38" ("Maintenance paid from the Hausgeld (question 16): VC-X-27 … until then `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` stays"): a cost line takes §59F's performance;
- the WEG statement model, §50 (VC-6-03, migration 0042; data-model §31): a cost line becomes a source of the check through a classification of its own; the statement, its lines and §51's ledger effects are unchanged;
- §60A "VC-X-27 (maintenance paid from the Hausgeld) is covered by A1": the flag narrows (below), A1 is unchanged.

**Unchanged guarantees:**
- **Never a source of the view.** A cost line is never added to any figure, line, subtotal, `result`, owner part or item of the tax-year view, nor to the per-property list (§58B "Never counted twice": the Hausgeld paid, `WEG_HAUSGELD`, already holds it). Every money sum of every view is unchanged.
- The check stores nothing and changes no classification (§58B); its window, threshold, exact comparison, basis (§59A, §59D), the order of checks of `GET /acquisitions/{id}/anschaffungsnahe-herstellungskosten` (`400` → `404` → `409 ACQUISITION_CANCELLED` → `200`) and Realm isolation are unchanged.
- §59F's rules are unchanged and apply to a cost line as to any source: never the booking, payment, statement or period date as the date of the work; bounds, never estimated; no spread by calendar days; estimated points ignored (239-1); the search range never establishes completeness.
- VC-X-38 Part 2's partial treatment stays across the window's end only and refused across the start (`STRADDLES_START`, §59F "As implemented (VC-X-38 Part 2)" 3, 4); a cost line is never capitalised on the check (below), so neither applies to it.
- The reserve stays as §58B decides: a contribution is never Aufwand (question 16, BFH IX R 19/24), a withdrawal or use counts when spent (`WEG_RESERVE_WITHDRAWAL`, `WEG_ASSESSMENT_USE`), once.
- `DE_CATEGORY_DEFAULTS@1`, `DE_WEG_SPENDING@1`, `DE_82B_DISTRIBUTION@1`, `DE_CASH_TIMING@1` and the AfA rules are not changed.

**Why a section of its own, after §58L:** VC-X-27 is a backlog item of its own and a Phase-7 change (the check of §58B); §58B, §58C and §59F keep their text until the implementation corrects it (below, "The text that changes").

### As the code stands (main 59bfa6d, after #263; paths relative to `services/de-backend/src/`)

- **Where the flag is raised:** `checkAnschaffungsnahe` takes `statements` as `{ id, periodFrom, periodUntil }[]` (`domains/taxation/anschaffungsnahe.ts:251`), keeps those whose period overlaps the window (`:361-367`), pushes the `NOT_FINAL` reason `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` (`:372`) and the check flag `{ code, details: { statementIds } }` (`:441`); the types at `:93` and `:145`. Without a window (no rule) no statement is named (`:362`). No line, amount or date of a statement reaches the check.
- **Which statements:** `wegContextOf` reads every statement of the PropertyReference's memberships with its period and reserve (`infrastructure/postgres/tax-property-context.ts:75-91`) and hands the check those with `status = 'CONFIRMED'` (`:160-162`, `confirmedStatements`, typed at `:43-44`). `CONFIRMED` is the current one (a corrected statement is `SUPERSEDED`, at most one `CONFIRMED` per membership and year, 0042's partial unique index). The file's header says it reads "never a statement's cost lines" (`:36`). `effectsOf` passes them to `checksOf` (`infrastructure/postgres/tax-treatment-effects.ts:75`, `:109-113`; `tax-property-context.ts:320-328`).
- **How cost lines are stored:** `weg_statement_cost_line` (`infrastructure/postgres/migrations/0042_weg_annual_statement.ts:116-134`): `position` (unique per statement, `:131`), `account`, `cost_group` (`RECOVERABLE` | `NON_RECOVERABLE`, `:122`), `allocation_key`, `allocation_total`/`allocation_share` (`numeric(15,3)`, `:124-125`), `total_amount` and **`unit_share`** (signed Money, `:126-127`), `classification` (`RECOVERABLE` | `NON_RECOVERABLE` | `RESERVE`, `:129`) with `classification_source` (`:130`). **There is no maintenance category and no date of the work on a line:** nothing tells a repair of the common property from the administrator's fee, and the statement's period is the WEG's accounting period, not the performance. Lines change only while the statement is `DRAFT` (`weg_statement_cost_line_frozen`, `:50-51` of the header). The repository reads them only for the statement's own reads (`infrastructure/postgres/weg-statement-rows.ts:143`).
- **The unit's share:** the printed `unit_share` per line; `LINE_SHARE_DIFFERS` flags a printed share that differs from `totalAmount × allocationShare / allocationTotal` by more than a cent, informative (§50; the printed statement wins, BR-WEG-006). The membership's MEA (`m.mea_numerator`/`m.mea_denominator`, `tax-property-context.ts:63-64`) is used for the reserve's unit share, not for cost lines.
- **How the check sums its sources:** the sources (splits, withdrawals, uses) are sorted into `summed` (with performance overlapping the window, by `partInWindow`), `undetermined` (undated, own date in the search range: `lower` 0, `upper` the amount), `outsideSearchRange`, `excluded` and `unclassified` (`anschaffungsnahe.ts:277-306`); `sum` and `sumUpper` are the bounds' sums (`:307-309`); the outcome by the bounds (`:345-359`); `final` is "no `NOT_FINAL` reason" (`:368-378`). A source's amount is `netAmount`, else the gross amount, signed (`:272-275`).
- **How VC-X-38's performance works:** a classification carries `performance` (`from`, `until`, up to five evidenced cumulative points, `progressEstimated`); `partInWindow` (`domains/taxation/performance.ts:85-104`) derives the part in the window as bounds, ignoring estimated points; the plausibility (`:61-70`) bounds the period to `plausibleYearsFromSourceDate` around the source's own date; `PERFORMANCE_STRADDLES_WINDOW` with `edge` `START`/`END` (`anschaffungsnahe.ts:394-399`). The parameters are `DE_ANSCHAFFUNGSNAHE@1`'s `performance` (`domains/taxation/rules/de-anschaffungsnahe.ts:105-126`), pinned in `infrastructure/hashing/frozen-rules.test.ts:70` (`d4e797c4…9f45`).
- **What can be classified:** `SOURCE_TYPES` = `TRANSACTION_SPLIT`, `WEG_RESERVE_WITHDRAWAL`, `WEG_ASSESSMENT_USE`, `DEPOSIT_CLOSING` (`domains/taxation/vocabulary.ts:73`); a withdrawal is `weg_annual_statement_id` + `weg_reserve_position`, the two set together (`migrations/0047_tax_weg_spending.ts:31`, `:56`). A cost line has no classification.
- **The release stage:** `purchaseChecksIn` reads the flag as `wegHausgeldMaintenanceNotCounted` and the summed sources' treatments (`infrastructure/postgres/depreciation-purchase-checks.ts:26`, `:28`); `ANSCHAFFUNGSNAHE_CHECK_OPEN` follows (`domains/depreciation/recording-stage.ts:75`; 236-4 for an `ABOVE_THRESHOLD` with a `DEDUCTIBLE` summed source).
- **In the view:** `buildTaxYearView` lists the check and its `notFinalReasons` and raises `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` (`domains/taxation/tax-year-view.ts:255-270`); the view never reads a statement's lines.
- **Tests that pin today's behaviour:** `domains/taxation/weg-spending.test.ts:566-576` (the flag with a statement overlapping the window, not with one of 2025 before it); ACC7 (`phase-7-acceptance.e2e.test.ts:422-455`: the statement of 2027 with `Hausmeister` `RECOVERABLE` 1,800.00 and `Verwaltervergütung` `NON_RECOVERABLE` 1,200.00; `:586-588`: `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` among the reasons). ACC8 files no annual statement (`phase-8-acceptance.e2e.test.ts`: a special assessment only).
- **Size:** `anschaffungsnahe.ts` has 540 lines (limit 600): the cost-line part goes into a file of its own (`anschaffungsnahe-hausgeld.ts`), as §58K notes for its own change.

### The rule

**A maintenance cost line of a `CONFIRMED` statement is a source of the check, and only of the check, once a person has classified it as maintenance; it is dated by its performance (§59F), never by the statement; a line not yet judged keeps `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` open.** In detail:

- **The judgement of a line (open question 1):** a new source type **`WEG_STATEMENT_COST_LINE`** of `POST /api/v1/tax-classifications` (`sourceId` the statement, `sourcePosition` the line's `position`). It is a check-only fact, as `netAmount` and `performance` are: the line's `taxCategory` is
  - **`MAINTENANCE`** with `treatment` **`DEDUCTIBLE`**: Erhaltungsaufwand on the common property paid from the Hausgeld (question 16). It may carry `netAmount`, `annuallyRecurring` and `performance` (§59F, with its evidence rules: points need a source reference, e.g. the administrator's statement of the work);
  - **`NOT_RELEVANT`** with `NOT_RELEVANT`: **not maintenance for the 15 % check** (the administrator's fee, bank charges, insurance). It says nothing about the deductibility of the Hausgeld, which `WEG_HAUSGELD` decides as before.
  - Refused (`400 NOT_ALLOWED_WITH_TREATMENT`): every other category or treatment, `CAPITALIZED` and `anschaffungsnaheAcquisitionId` (open question 6), `partialTreatment`, `distributionYears`/`DISTRIBUTED_82B` (the Hausgeld is deducted when paid), `taxYear`, `refundOfYear`.
  - **Which lines (open question 2):** only lines whose stored `classification` is `NON_RECOVERABLE` and whose `unitShare` ≠ 0.00. A `RECOVERABLE` line is a Betriebskosten line, and Betriebskosten exclude Instandhaltung and Instandsetzung by law (§ 1 Abs. 2 Nr. 2 BetrKV); a `RESERVE` line is a contribution, never Aufwand (question 16). Another line → `422 SOURCE_NOT_COUNTED` with `notCountedReason` `COST_LINE_NOT_NON_RECOVERABLE`.
  - **Which statements:** a `CONFIRMED` statement of a membership of the source's PropertyReference (`DRAFT`, `VOID` → `422 SOURCE_NOT_COUNTED`, `STATEMENT_NOT_CONFIRMED`). A `SUPERSEDED` statement's classifications stay readable but are never read by the check; the successor's lines start unjudged (open question 11).
  - The classification stores the line's `unitShare` as classified (as a withdrawal stores its unit share), and the guard requires it equal to the line's (below, "Database").
  - The default of a line without a current classification is **none**: it is not a source and not `UNCLASSIFIED`; it is an **unjudged line** (below). DE never guesses from the account's name.
- **The statements the check reads (open question 3, decided: the alternative):** the `CONFIRMED` statements of the PropertyReference's memberships whose period overlaps **[S, W + 365 days]** (S the window's start, W its end; the end of §59F's search range), the **read range**. WEG statements are periodic and complete per financial year, and the line's performance decides the window anyway; §59F's outer bound of three years is meant for cash sources whose payment can be delayed, and an administrator pays tradespeople within weeks. The statement's period is never the work's date. A statement whose period ends before S is not read: the Hausgeld of the time before the transfer was not the buyer's.
- **A later statement** (`CONFIRMED`, its period wholly after W + 365 days, overlapping the outer bound, `plausibleYearsFromSourceDate` after W): its lines are not read for the sum, for unjudged lines or for missing years; but a line of it classified `MAINTENANCE`/`DEDUCTIBLE` whose performance overlaps the window is **listed in `outsideSearchRange`**, not summed, with the `NOT_FINAL` reason **`SOURCES_OUTSIDE_SEARCH_RANGE`** (§59F: the check is then never `NOT_ABOVE_THRESHOLD` by the upper bound, but `NOT_COMPUTABLE` with that reason). So a later-recorded line with performance in the window lands in `SOURCES_OUTSIDE_SEARCH_RANGE`, not in nothing (the owner's decision on question 3; example (a″)). Its other lines (undated, `NOT_RELEVANT`, unjudged, performed outside the window) are not listed; a statement beyond the outer bound is not read.
- **A line as a source** (the five lists of §59F, unchanged):
  - **amount:** the printed `unitShare` (open question 4), signed (a credit line is negative and swaps the bounds as a refund does); `amountUsed` its `netAmount` when given, else the gross with `VAT_NOT_SEPARATED` and `GROSS_AMOUNTS` as for every source; × `acquiredShare` as every source (§58B);
  - **with `performance`:** its part in the window by `partInWindow`, exactly as a split; performed wholly outside → `excluded`, `PERFORMED_OUTSIDE_WINDOW`; across the window's end without a point at W → bounds, `PERFORMANCE_STRADDLES_WINDOW` `END`; across the transfer date → only the evidenced part from S counts, `PERFORMANCE_STRADDLES_WINDOW` `START` (the check's sum, §59F; there is no capitalisation, so VC-X-38 Part 2's refusal is not reached);
  - **without `performance` ("ohne Leistungsdaten manuelle Prüfung", open question 5):** `undetermined` (`lower` 0, `upper` the amount, `PERFORMANCE_DATE_MISSING`); every statement read overlaps the search range (above), so an undated line of it is never in `outsideSearchRange`, and an undated line of a later statement is not read. So an undated line can never decide the check: above by the lower bound needs no undated line, not above by the upper bound counts it whole, and in between the check is `NOT_COMPUTABLE` (`PERFORMANCE_IN_WINDOW_UNKNOWN`), the manual review the answer asks for;
  - **`annuallyRecurring`** (e.g. a maintenance contract booked as a cost line) → `excluded`, `ANNUALLY_RECURRING`;
  - **plausibility:** the performance's period lies within `plausibleYearsFromSourceDate` of the statement's `periodUntil` (the line's own date, `dateSource` **`STATEMENT_PERIOD_END`**, shown, never the work's date); a point's amount is below the amount used (`PERFORMANCE_PROGRESS_EXCEEDS_AMOUNT`), as §59F.
  - **The entry** (§58B's shape): `sourceType` `WEG_STATEMENT_COST_LINE`, `sourceId` the statement, `sourcePosition` the line, `date` the period's end, `taxYear` the year of `periodFrom` (where the Hausgeld holding it began to be paid; shown and used only for 236-4's "from" year, never for `affectedYears`), plus **`statementPeriod: { from, until }`** and **`account`** (as printed), present on such entries only.
- **`WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` narrows** to what it now means: **an unjudged line** (`NON_RECOVERABLE`, `unitShare` ≠ 0.00, no current classification) of a statement read by the check. Details gain `lines: [{ statementId, position, account, unitShare }]` (`statementIds` stays: the statements holding them, sorted). It stays a `NOT_FINAL` reason; it holds the check open whatever its outcome, never makes it `NOT_COMPUTABLE`, and adds nothing to `sum` or `sumUpper` (as 239-8's unclassified source beyond the search range). Once every such line is judged, it is cleared.
- **Above 15 % with a cost line among the summed** (open question 6; amended by VC-X-56, "Amendment: the Hausgeld maintenance share above 15 %" below): the outcome stands (`ABOVE_THRESHOLD`); the cost-line entry carries `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` with `details: { acquisitionId, final, rule, paidFromHausgeld: true }` and **no suggestion** (`suggestedTreatment` `null`): the share is in the Hausgeld the view deducts as `WEG_HAUSGELD`, and DE has no classification that would take it out. The check gains the `NOT_FINAL` reason **`HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD`** (details on the flag `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH`: `{ lines: [{ statementId, position, inWindow }] }`, open): a manual review (the advisor) of the Hausgeld deducted. `affectedYears` lists only the suggested sources, as today. The other summed sources are suggested `CAPITALIZED` as today. **VC-X-56 (implemented 2026-12-20, #535, migration 0083):** the line can be capitalised on the check and its share reversed in the Hausgeld deducted ("Amendment: the Hausgeld maintenance share above 15 %", below).
- **A statement not yet confirmed** (open question 7, decided: symmetric, over question 3's range): the check gains the `NOT_FINAL` reason **`WEG_STATEMENT_MISSING`** (flag details `{ missing: [{ membershipId, financialYear }] }`) for each financial year of a membership of the PropertyReference that overlaps **the read range, S to W + 365 days** (question 3), and the membership's period, but has no `CONFIRMED` statement: the year's Hausgeld may hold repairs no one has judged yet, among them work performed in the window and paid by the WEG after it. The two ranges are one parameter (`statementsUntil`), so a statement that would be read never goes missing silently. A year that has not ended yet counts as missing too (its statement cannot exist), so the check can be final only once every year of the range has its `CONFIRMED` statement and every line is judged: about five years after the transfer (the window's three years, the year W + 365 days falls in, and its statement), not seven. The asymmetric variant (only the years of [S, W] required) is not taken: a „final“ that the next statement reopens is no final for the AfA basis. A later statement (above) is not required; only a line of it judged as performed in the window reopens the check, visibly, through `SOURCES_OUTSIDE_SEARCH_RANGE` (question 3).
- **No change outside the check:** the view's figures, items and lists; `WEG_HAUSGELD` and its § 11 EStG year; §51's comparison and settlement; the reserve's sources.

### Examples (synthetic)

PropertyReference P (a unit), owned by A `"1/1"`, member of a WEG from 2026-03-15 (MEA 50/1000). Acquisition Q: `economicTransferDate` **2026-03-15**, basis 198,000.00 (§58B's example): window 2026-03-15 – 2029-03-15, threshold **29,700.00**, search range 2025-12-15 – 2030-03-15, so the statements' read range is 2026-03-15 – 2030-03-15 (the financial years 2026–2030), the outer bound 2032-03-15. Read on **2030-08-01** (the window closed). A split repair R1, `MAINTENANCE`/`DEDUCTIBLE`, net 26,000.00, performed 2027-04-01 – 2027-04-30. `CONFIRMED` statements for 2026 to 2029 (their periods from 2026-03-15 resp. 1 January to 31 December); in 2026 and 2028 every `NON_RECOVERABLE` line is classified `NOT_RELEVANT` (administrator's fee, bank charges). `RECOVERABLE` lines (`Hausmeister`, `Gebäudeversicherung`) are never read.

| Line | Statement | `unitShare` (gross) | Classification | Performance | Part in the window |
|---|---|---|---|---|---|
| L1 „Instandsetzung Fassade“ | 2027, pos. 3 | 2,000.00 | `MAINTENANCE`/`DEDUCTIBLE`, net 1,680.67 | 2027-06-01 – 2027-07-15 | 1,680.67 (wholly inside) |
| L2 „Verwaltervergütung“ | 2027, pos. 4 | 600.00 | `NOT_RELEVANT` | — | not a source |
| L3 „Dachrinnen“ | 2029, pos. 2 | 3,000.00 | `MAINTENANCE`/`DEDUCTIBLE`, net 2,521.01 | 2029-02-15 – 2029-04-14, point 2029-03-15: 1,500.00 (the administrator's statement of the work) | 1,500.00 (across the end, exact) |
| L4 „Instandsetzung Tiefgarage“ | 2029, pos. 3 | 2,400.00 | `MAINTENANCE`/`DEDUCTIBLE`, net 2,016.81 | none | 0.00 – 2,016.81 (`undetermined`) |

- **Today (main 59bfa6d):** `sum` 26,000.00 (R1 only) → `NOT_ABOVE_THRESHOLD` ("13.13"), `final` false only by `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` (`statementIds` of 2026–2029, every statement overlapping the window). Nothing says how much maintenance the Hausgeld held.
- **Under §58M:** `sum` 26,000.00 + 1,680.67 + 1,500.00 = **29,180.67**, `sumUpper` 29,180.67 + 2,016.81 = **31,197.48**. The lower bound is not above 29,700.00, the upper bound is: **`NOT_COMPUTABLE`, `PERFORMANCE_IN_WINDOW_UNKNOWN`** (`final` false). L3 carries `PERFORMANCE_STRADDLES_WINDOW` (`edge: "END"`, `lower` = `upper` = 1,500.00); L4 is `undetermined` with `PERFORMANCE_DATE_MISSING` (`dateSource` `STATEMENT_PERIOD_END`, `date` 2029-12-31). **This is the manual review of question 16:** the undated line decides, and DE does not guess its date. P's views of 2026–2029 carry `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` as today; **no figure of any view moves**.
- **(a) L4 performed 2029-05-02 – 2029-05-20** (after the window): L4 in `excluded`, `PERFORMED_OUTSIDE_WINDOW`; 29,180.67 → **`NOT_ABOVE_THRESHOLD`** ("14.74"). **On 2030-08-01 `final` is false:** `WEG_STATEMENT_MISSING` names only the missing financial year **2030** (the read range ends on the search range's end, 2030-03-15; questions 3 and 7, decided). The statement of 2030 may hold a repair performed in the window and paid by the WEG after it; it is confirmed in 2031 at the earliest. **(a′) Read on 2031-08-01** with the statement of 2030 confirmed and each of its `NON_RECOVERABLE` lines judged (here `NOT_RELEVANT`, or `MAINTENANCE` performed outside the window): `NOT_ABOVE_THRESHOLD` ("14.74"), **`final` true** (every line judged, every statement of 2026–2030 confirmed, net amounts given), about five years after the transfer. No statement of 2031 or later is required, and an unjudged line of one does not hold the check open. Under today's code the same data stays not final for good. **(a″) As (a′), plus the statement of 2031** (confirmed in 2032) with a line L5 „Instandsetzung Balkone“, `unitShare` 1,000.00, `MAINTENANCE`/`DEDUCTIBLE`, net 840.34, performed 2029-01-05 – 2029-01-25 (in the window, paid late by the WEG): the statement lies beyond the read range and within the outer bound, so L5 is listed in `outsideSearchRange`, not summed; the check is **`NOT_COMPUTABLE`, `SOURCES_OUTSIDE_SEARCH_RANGE`** (the upper bound 29,180.67 no longer decides, §59F), `final` false. The later-recorded line lands in `SOURCES_OUTSIDE_SEARCH_RANGE`, not in nothing.
- **(b) L4 performed 2029-01-10 – 2029-01-20** (inside): `sum` = `sumUpper` = **31,197.48** > 29,700.00 → **`ABOVE_THRESHOLD`** ("15.76"). R1 suggested `CAPITALIZED`, `affectedYears` [2027]; L1, L3, L4 carry `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` with `paidFromHausgeld: true` and no suggestion; `final` false, `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH` open (`NOT_FINAL` `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD`). The Hausgeld of 2027–2029 stays `WEG_HAUSGELD`, deducted as paid; the release stage is 2 (236-4: a summed source still `DEDUCTIBLE`).
- **(c) L2 not classified:** as above, plus `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` with `lines: [{ statementId: <2027>, position: 4, account: "Verwaltervergütung", unitShare: 600.00 }]`; in (a) the check is then not final.
- **(d) No statement of 2029 yet** (read on 2029-08-01): L3 and L4 unknown; `WEG_STATEMENT_MISSING` (`{ membershipId, financialYear: 2029 }`, and 2030, not yet ended) keeps (a)'s outcome not final (open question 7).

### Flags, reasons and the effect on `final`

| Code | Where | Level | Since |
|---|---|---|---|
| `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` (`details: { statementIds, lines }`) | the check's `flags`, and a `NOT_FINAL` reason | open; now only for unjudged lines | §58B, narrowed by §58M |
| `PERFORMANCE_DATE_MISSING`, `PERFORMANCE_STRADDLES_WINDOW`, `VAT_NOT_SEPARATED`, `PERFORMANCE_PROGRESS_ESTIMATED` | a cost-line entry | as §59F | §59F |
| `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` with `paidFromHausgeld: true` | a summed cost-line entry, above 15 % | open (no suggestion to follow) | §58M |
| `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH`, `NOT_FINAL` reason `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` | the check | open | §58M (open question 6) |
| `WEG_STATEMENT_MISSING` (`NOT_FINAL` reason and flag) | the check, for each financial year overlapping S to W + 365 days without a `CONFIRMED` statement | open | §58M (open question 7) |
| `SOURCES_OUTSIDE_SEARCH_RANGE` (`NOT_FINAL` reason; `notComputableReason` where the upper bound would decide) | the check, for a judged line of a later statement performed in the window (`outsideSearchRange`) | open | §59F, reached by §58M (open question 3) |
| `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` | the year (unchanged code) | open | §58C |

- **The rule for `final` stays §58C's and §59F's:** a check is final only without any `NOT_FINAL` reason; a final check never makes a tax year final (§59F). A year that is `final: true` today never becomes final by §58M alone where a line is unjudged; a year can become final where every line is judged and dated and every statement of the read range is confirmed (example (a′); on 2030-08-01, example (a), it is not); a later statement's line performed in the window reopens it visibly (example (a″)).
- **The meanings of other sources:** unchanged, except that a source's `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` and suggestion can now appear (or disappear) because a cost line moved the outcome; `checkFlagsOf` (`anschaffungsnahe.ts:500-540`) never hands a flag to a cost line's meaning (it has none in any list or view).

### Interaction with VC-X-34 (§58K) and the change flags (§58E, §58G–§58J)

- **Without `economicTransferDate` (§58K):** the check has no window, reads no source and no statement, so no cost line is listed and `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` is not raised (as for `NO_APPLICABLE_RULE` today, `anschaffungsnahe.ts:362`); `TRANSFER_DATE_MISSING` holds the check and its years open. A cost line can still be classified (the classification names no Acquisition). On main before §58K the window starts at `contractDate` (`tax-property-context.ts:216`), and §58M reads from that start; nothing here depends on the order of the two (decided: §58K first).
- **A statement confirmed, or a line judged, after a year's end** moves the check (its outcome, its `final`, the suggestions and `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` on other sources), never a figure: the check never changes a figure (§58B). The move is visible, not silent: the year's `acquisitions[].status`, `notFinalReasons` and `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` show it on the next read, and a year that was final shows the reopened check. **Decided (as proposed):** no new kind of `ATTRIBUTION_INPUT_CHANGED` (§58E) or `PROPERTY_PART_CHANGED` (§58G), as §58K decides for its own change and as §58J leaves the check alone (open question 9). The existing kinds are unchanged.
- **A recorded version (§60)** is unaffected: the check is not in `inputFingerprint`; a capitalisation that follows a changed suggestion is a new classification and moves the item as §59B/§59F say.

### Database (migration: the next free number at implementation)

- **`tax_classification`** gains `weg_cost_line_position` (`integer`, 1–1000) and `weg_cost_line_unit_share` (Money, scale ≤ 2, as `weg_withdrawal_unit_share`); `tax_classification_source_type_check` gains `WEG_STATEMENT_COST_LINE`; `tax_classification_one_source` and 0047's `weg_source_fields` change so that `weg_annual_statement_id` is set with exactly one of `weg_reserve_position` and `weg_cost_line_position`; a foreign key `(weg_annual_statement_id, weg_cost_line_position)` → `weg_statement_cost_line (statement_id, position)` (0042's unique key, `:131`; the Realm through the statement's composite key); chain keys and supersede foreign keys as 0047's for withdrawals; `tax_classification_current_cost_line` (unique, `WHERE superseded_at IS NULL`).
- **A CHECK for the fit:** with `WEG_STATEMENT_COST_LINE`, `(tax_category, treatment)` is `('MAINTENANCE', 'DEDUCTIBLE')` or `('NOT_RELEVANT', 'NOT_RELEVANT')`; `anschaffungsnahe_acquisition_id`, `partial_treatment`, the § 82b fields, `tax_year` and `refund_of_year` are null/false; `net_amount`, `annually_recurring` and the performance columns (0058) only with `MAINTENANCE`.
- **A guard `tax_classification_cost_line_counts`** (before insert; writes the statement row first, a no-op, P7-D9, as 0047's `withdrawal_counts`): the statement `CONFIRMED`, the line's stored `classification` `NON_RECOVERABLE`, its `unit_share` ≠ 0 and equal to `weg_cost_line_unit_share`, else `SOURCE_NOT_COUNTED`. The frozen trigger (0047's `tax_classification_weg_source_fixed`) covers the new columns.
- **No change** to `weg_annual_statement`, `weg_statement_cost_line` or their guards; no backfill. **`down`** refuses while any `WEG_STATEMENT_COST_LINE` classification exists (a person's statement is never dropped silently, as 0051/0052), else restores 0047's/0062's constraints. `up` does not refuse with recorded versions (no column of them changes).
- **API inventory:** no new route (`POST /tax-classifications` and `GET /tax-classifications?sourceType=&sourceId=&sourcePosition=` take the new source type); `docs/development/api-inventory.md` is unchanged, regenerated to prove it.

### The rule version (open question 8, decided as proposed)

`DE_ANSCHAFFUNGSNAHE@1` gains, **in place** (the Phase-7 freeze is the go-live of the first productive installation, decided 2026-11-01), the parameter `hausgeldMaintenance: { sourceType: "WEG_STATEMENT_COST_LINE", judgedLines: ["NON_RECOVERABLE"], lines: [{ taxCategory: "MAINTENANCE", treatment: "DEDUCTIBLE" }, { taxCategory: "NOT_RELEVANT", treatment: "NOT_RELEVANT" }], amount: "UNIT_SHARE_AS_PRINTED", statementsFrom: "WINDOW_START", statementsUntil: "SEARCH_RANGE_END", laterStatementLinesInWindow: "OUTSIDE_SEARCH_RANGE", dateMeasured: "PERFORMANCE", aboveThreshold: "NO_SUGGESTION_MANUAL_REVIEW", source: "Prüfbericht 2026-11-01, Frage 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); api-design §58M" }` and a change note in `source`. The classification of a cost line names it as `rule` (selected on the statement's `periodUntil`; before 2004-01-01 `422 NO_APPLICABLE_RULE`). The pin `frozen-rules.test.ts:70` is updated explicitly, with counter-checks that recompute the current hash `d4e797c4…9f45` and that a changed `hausgeldMaintenance` changes it. A rule version without the parameter keeps today's behaviour (every overlapping statement flagged, no line read), so the parameter decides, as `performance.partialTreatment` does.

### The code that changes (pointers)

- `domains/taxation/vocabulary.ts:73` (the source type, kept out of the view's source lists; a test pins that the view never reads it);
- `domains/taxation/anschaffungsnahe.ts` (`:251`, `:361-372`, `:441`, the types `:93`, `:145`) and a new `anschaffungsnahe-hausgeld.ts` (the cost-line sources, the unjudged lines, the new reasons; the file stays under 600 lines);
- `infrastructure/postgres/tax-property-context.ts:36`, `:43-44`, `:75-91`, `:160-162` (the lines and their current classifications of the `CONFIRMED` statements within [S, W + 365 days], and the `MAINTENANCE` lines with performance in the window of the later ones within the outer bound, one snapshot) and `tax-treatment-effects.ts:75-113` (the cost-line sources in list order, after the reserve and the uses of the same date);
- the classification path: `api/tax-classifications.ts:76` (the source type's branch), `infrastructure/postgres/tax-source-facts.ts` (the line's facts), `domains/taxation/classification-checks.ts` (the fit, `SOURCE_NOT_COUNTED` reasons, the rule on `periodUntil`), `api/error-answers/taxation.ts`;
- `infrastructure/postgres/depreciation-purchase-checks.ts:26-28` (unchanged code; the narrowed flag and the cost lines in `summedSources` flow through);
- `domains/taxation/rules/de-anschaffungsnahe.ts`, `infrastructure/hashing/frozen-rules.test.ts:70`;
- the new migration.

### Tests the implementation needs

- **Domain (pure):** the examples literally (the base `NOT_COMPUTABLE` with 29,180.67/31,197.48; (a) `NOT_ABOVE_THRESHOLD` "14.74" and **not** final on 2030-08-01 with `WEG_STATEMENT_MISSING` for 2030 alone, (a′) final on 2031-08-01 with that statement confirmed and judged; `WEG_STATEMENT_MISSING` for a year after W within the read range (2030), not for a year beyond it (2031), and the read range and the missing years one parameter (a test registry with another `statementsUntil` moves both); (a″) the later statement's L5 in `outsideSearchRange`, not summed, the check `NOT_COMPUTABLE` with `SOURCES_OUTSIDE_SEARCH_RANGE`, and an unjudged or undated line of that statement neither flagged nor listed; (b) `ABOVE_THRESHOLD` "15.76" with no suggestion on L1/L3/L4 and R1 suggested; (c) the narrowed flag with its line; (d) `WEG_STATEMENT_MISSING`); a credit line swapping the bounds; `annuallyRecurring` excluded; an estimated point ignored; a line performed across S (only the evidenced part from S) and across W without a point (bounds); a statement wholly before S not read, one ending on S read; a statement beyond the read range within the outer bound: only its `MAINTENANCE` lines performed in the window are listed (`outsideSearchRange`, `SOURCES_OUTSIDE_SEARCH_RANGE`), its undated line is not; a statement beyond the outer bound not read; a `RECOVERABLE` and a `RESERVE` line never read; `unitShare` 0.00 never unjudged; a partial acquisition (× `acquiredShare`); a test registry without `hausgeldMaintenance` gives today's flag; `weg-spending.test.ts:566-576` updated explicitly (statements with lines), its counter-check (the statement of 2025 not flagged) kept.
- **The view:** every money sum of every view unchanged with cost-line classifications present (each line, section, `result`, `owners`, items, the per-property list); a cost line never an item; `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` as the check says.
- **Repository and schema (PostgreSQL):** the classification's order of checks and every refusal (`DRAFT` statement, `RECOVERABLE`/`RESERVE` line, a unit share not the line's, `CAPITALIZED`, the link, the § 82b fields, `taxYear`); supersede and the history read; **past the repository**, each guard with a counter-check (a raw insert on a `DRAFT` statement, on a `RECOVERABLE` line, with another unit share, with `CAPITALIZED`, with `anschaffungsnahe_acquisition_id`, two current classifications of one line; each accepted for a valid row); `down` refusing with a row; **history:** `TAX_CLASSIFIED` and `TAX_CLASSIFICATION_SUPERSEDED` AuditRecords for a cost line, reading the check or the view writes no row and no AuditRecord; **Realm isolation:** another Realm's statement, line and classification are in no check of this Realm, a classification naming another Realm's statement is `404`; one snapshot (a classification committed between two reads of one check is not seen).
- **End to end:** a new `tax-anschaffungsnahe-hausgeld.e2e.test.ts`: the base example, (a)–(c) and (a″) through the HTTP API, the views of 2026–2029 with unchanged figures, the release stage of the purchase in (b) (stage 2). **ACC7 and ACC8 unchanged** (open question 10): ACC7's `Verwaltervergütung` (`NON_RECOVERABLE`, 1,200.00) stays unjudged, so `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` stays among the reasons (`:586-588` holds; no figure, sum or percentage of ACC7 changes: 12,600.00, 14,600.00, "17.38"); ACC8 files no annual statement.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte): a cost line summed in the view (`WEG_HAUSGELD` or `MAINTENANCE` total moves); the statement's period end used as the date of the work (L4 summed in the lower bound); an undated line dropped from the upper bound; `RECOVERABLE` lines read as judged-required (ACC7 unchanged would not catch it, the domain test does); the flag raised for a judged statement, or not raised for an unjudged line; the statements' range ending at the outer bound instead of W + 365 days (example (a) names 2031 and 2032 missing); `WEG_STATEMENT_MISSING` limited to the years of [S, W] (example (a) final on 2030-08-01); the missing years taken from a range other than the read range; a year not yet ended not counted as missing; a later statement's line performed in the window dropped (example (a″) final) or summed (example (a″) `ABOVE_THRESHOLD`); a statement before S read; a cost line suggested `CAPITALIZED`; `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` dropped (the check final in (b)); the printed `unitShare` replaced by `totalAmount × MEA`; the guard without the `NON_RECOVERABLE` test; the guard without the `CONFIRMED` test; the rule's parameter read from a constant.

### The text that changes with the implementation

- **§58B "Not summed, and said so: maintenance paid from the Hausgeld"** becomes "Counted when judged (§58M)": the judged maintenance lines are a source of the check only; `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` names the unjudged lines. **§58B "Never counted twice":** "No route of this section reads `weg_statement_cost_line`" gains "except the check's read of §58M, which never adds a line to a meaning, list or view". **§58B open question 12:** "Answered by the tax review (question 16) and specified in §58M; dated by the performance, not the period".
- **§58C decision 5** gains "Counted by the check since VC-X-27 (§58M); the view still never adds a cost line".
- **§59F "Not in VC-X-38"**, the Hausgeld bullet: "VC-X-27, §58M: each line takes a performance".
- **§60A** "VC-X-27 … is covered by A1": "after VC-X-27 the flag names only unjudged lines; a cost line summed above 15 % keeps the purchase at stage 2 through 236-4".
- **The invariant suite** (`docs/development/invariant-suite.md:845`, "The anschaffungsnahe check"): "the sum of Erhaltungsaufwand of every source (splits, withdrawals, uses)" gains "and the judged maintenance lines of the confirmed WEG statements (§58M), never in the view"; a new row for "a cost line is never a figure of the view".
- **`docs/germany/verification-checklist.md` A2b** and **`beratungsfragen.md` §1**: the „Folge für DE“ points to §58M.

### Open questions (decided)

1. **How a line becomes a source.** **Decided (as proposed):** a classification of the cost line (new source type `WEG_STATEMENT_COST_LINE`, `MAINTENANCE`/`DEDUCTIBLE` or `NOT_RELEVANT`), check-only, carrying §59F's performance and evidence (one fact, one mechanism, corrections by supersede, as decided for §59F question 1). **Alternative (not taken):** a check-only table of its own (`weg_cost_line_maintenance` with the period), outside `tax_classification`, so no classification ever exists that the view must ignore; the performance machinery (points, evidence, `created_txid`) would be duplicated.
2. **Which lines must be judged.** **Decided (as proposed):** the lines stored `NON_RECOVERABLE` with `unitShare` ≠ 0.00; `RECOVERABLE` lines are Betriebskosten, which exclude maintenance by § 1 Abs. 2 Nr. 2 BetrKV, and `RESERVE` lines are contributions. The shortcut rests on the line's stored `classification` being right: it can be `USER`-set (or taken from the previous statement) and wrong, and a repair stored as `RECOVERABLE` then escapes the check silently; that gap is carried by the review of the classification in §50 (`CLASSIFIED_AGAINST_GROUP` shows a deviation from the printed group, nothing shows a wrong printed group). **Alternative (not taken):** every line except `RESERVE` (a repair misfiled among the recoverable lines is caught too), at the price of judging every Hausmeister, cleaning and insurance line each year.
3. **Which statements are read.** **Decided: the alternative** (not the proposal): only the `CONFIRMED` statements whose period overlaps the search range, S to W + 365 days (never one ending before S). WEG statements are periodic and complete per financial year, the line's performance decides the window anyway, the outer bound of three years is meant for cash sources whose payment can be delayed, and an administrator pays tradespeople within weeks. A later-recorded line with performance in the window lands in `SOURCES_OUTSIDE_SEARCH_RANGE` (listed in `outsideSearchRange`, example (a″)), not in nothing. **Proposal (not taken):** the `CONFIRMED` statements whose period overlaps S to the outer bound's end (3 years after W), reasoning that the WEG pays late and that the owner decided no relevant source is dropped by its payment date alone (2026-11-02).
4. **The amount.** **Decided (as proposed):** the printed `unitShare` (the printed statement wins, BR-WEG-006; `LINE_SHARE_DIFFERS` already shows a deviation), net by the classification's `netAmount`. **Alternative (not taken):** `totalAmount × allocationShare / allocationTotal` (the backlog's "× the unit's share"), or × the membership's MEA, which is wrong for lines on another key (`Einheit`, consumption).
5. **A line without performance data.** **Decided (as proposed):** like any undated source (§59F, decided 2026-11-02 question 3): `undetermined` in the upper bound when its statement period overlaps the search range, listed in `outsideSearchRange` beyond it (under question 3 as decided every statement read overlaps the search range, so an undated line of it is always `undetermined`); it decides nothing, so a check that depends on it is `NOT_COMPUTABLE` (the "manuelle Prüfung"). **Alternative (not taken):** a stricter reading of "manuelle Prüfung": any undated maintenance line keeps the check `NOT_FINAL` (a new reason) even when the outcome holds by both bounds.
6. **Above 15 % with Hausgeld maintenance in the sum.** **Decided (as proposed):** the outcome stands, no suggestion on the cost line, the check `NOT_FINAL` with `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` (manual review by the advisor), the view's `WEG_HAUSGELD` unchanged; capitalising that share (out of the Hausgeld deducted, into a §59B item) is a new backlog row and an advisor question in `beratungsfragen.md` §4. **Alternative (not taken):** in VC-X-27, a partial treatment of the Hausgeld split (the share `CAPITALIZED`, as VC-X-38 Part 2's parts), which changes the view's figures and needs to pick the Hausgeld payment that held the share.
7. **A statement not yet confirmed.** **Decided (as proposed: symmetric, but over question 3's range as decided):** `WEG_STATEMENT_MISSING` as a `NOT_FINAL` reason for each financial year of a membership that overlaps S to W + 365 days without a `CONFIRMED` statement (examples (a), (d)); the same parameter as the statements read, so no statement that would be read is missing silently, and a check is final at the earliest after the statement of the read range's last year is confirmed: about five years after the transfer instead of seven. **Alternative (asymmetric, not taken):** only the years overlapping [S, W]: the window's own statements are required, later ones are read when they exist but their absence does not hold the check open; then example (a) would be final on 2030-08-01 and a repair in the 2030 statement could reopen a check that read final (the owner: a „final“ that the next statement reopens is no final for the AfA basis). **Alternative (none, not taken):** as today, no reason.
8. **The rule.** **Decided (as proposed):** `DE_ANSCHAFFUNGSNAHE@1` in place with the parameter `hausgeldMaintenance` and its pin updated explicitly (the Phase-7 freeze point is not reached, as for VC-X-38). **Alternative (not taken):** a rule of its own, `DE_HAUSGELD_MAINTENANCE@1` (as §58B gave each legal basis its own rule), pinned on its own; `DE_ANSCHAFFUNGSNAHE@1` unchanged.
9. **Change flags.** **Decided (as proposed):** none: a later statement or judgement moves the check visibly (status, `notFinalReasons`, `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`), never a figure. **Alternative (not taken):** a §58H kind (`WEG_COST_LINE_JUDGED` from the classification's AuditRecord after the year's end), acknowledgeable by §58E, for a year whose check changed after it was final.
10. **Order, tests, ACC7 and ACC8.** **Decided (as proposed):** a PR of its own with the migration (the next free number), its own e2e test `tax-anschaffungsnahe-hausgeld.e2e.test.ts`; ACC7 and ACC8 unchanged (ACC7's `Verwaltervergütung` stays unjudged, ACC8 has no statement; no figure changes). **Alternative (not taken):** ACC7 classifies its `Verwaltervergütung` `NOT_RELEVANT`, so `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` leaves ACC7's reasons (`phase-7-acceptance.e2e.test.ts:586-588` changes to `['GROSS_AMOUNTS']` among others; every figure, sum and "17.38" unchanged). **Decided by the owner on 2026-11-05 (chat), on the conflict of M7 with „ACC8 unchanged“ found in the implementation (#269, question 1)** (verbatim; Entscheidung des Projektinhabers, 2026-11-05):

> **(a).** ACC8 bleibt so angepasst, M7 gilt ohne Ausnahme.
>
> Begründung: Eine Mitgliedschaft ohne jede Abrechnung ist der Fall, in dem über die Ausgaben der WEG am wenigsten bekannt ist. Eine Ausnahme dafür würde „keine Daten“ besser aussehen lassen als „einige Daten“, und genau das verbietet das Prinzip, nichts still als vollständig zu behandeln. ACC8 hat eine WEG-Mitgliedschaft; dass seine Prüfung dann nicht final ist, bildet die Regel korrekt ab, statt sie zu umgehen.
>
> Eine Bedingung: Die Anpassung an ACC8 darf nur `final`, die `notFinalReasons` und das Flag betreffen. Kein Betrag, keine Summe und kein Schwellenwert in ACC8 ändert sich.

So ACC8 is adapted (below, "As implemented (VC-X-27)", deviation 1), and the condition is asserted in ACC8 itself.
11. **A superseding statement.** **Decided (as proposed):** its lines start unjudged, as a successor's withdrawals are never carried over (§58B open question 3); the flag reopens until they are judged. **Alternative (not taken):** a judgement copied by `position` and `account` when the line's `unitShare` is unchanged, which saves work but carries a judgement to a line no one looked at.

**Decided by the owner on 2026-11-04 (chat)** (verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-04“; the owner's preamble for §58K, §58L and §58M, then the part on §58M with the owner's closing paragraph on M3 and M7; M1–M11 are open questions 1–11 above; the part on §58K is recorded with VC-X-34, the part on §58L in §58L):

> Ich lese die drei Abschnitte §58K, §58L und §58M auf `main` mit ihren offenen Fragen.
>
> Hier die 29 Entscheidungen. Abweichungen vom Vorschlag: K4 (beides), L4 (Vorschlag plus Backlog-Zeile), M3 (Alternative). Reihenfolge: §58K zuerst, damit bekommt VC-X-34 die 0066; dann §58M, dann §58L.
>
> **§58M, VC-X-27: wie vorgeschlagen, außer M3**
>
> - **M1, M2, M4 bis M6, M8 bis M11: wie vorgeschlagen.** Klassifikation der Kostenzeile als Quelle, nur `NON_RECOVERABLE`-Zeilen, gedruckter `unitShare` netto, undatierte Zeile wie jede undatierte Quelle, über 15 % nur `NOT_FINAL` mit Beraterfrage, Regel in `@1` mit Parameter, keine Änderungsflags, eigener PR, Nachfolgeabrechnung startet ungeprüft.
> - **M3: Alternative, der Suchbereich bis W + 365 Tage.** WEG-Abrechnungen sind periodisch und vollständig je Geschäftsjahr, und das Leistungsdatum der Zeile entscheidet ohnehin über das Fenster. Die Außengrenze von drei Jahren ist für Kassenquellen gedacht, deren Zahlung sich verzögern kann; eine Verwaltung zahlt Handwerker innerhalb von Wochen. Eine später erfasste Zeile mit Leistung im Fenster landet in `SOURCES_OUTSIDE_SEARCH_RANGE`, nicht im Nichts.
> - **M7: wie vorgeschlagen, symmetrisch, aber auf den Bereich aus M3.** `WEG_STATEMENT_MISSING` für jedes Geschäftsjahr, das S bis W + 365 Tage überlappt. Damit wird die Prüfung etwa fünf Jahre nach dem Übergang final statt sieben. Die asymmetrische Variante nehme ich nicht: ein „final“, das die nächste Abrechnung wieder öffnet, ist für die AfA-Basis kein final.
>
> Zur Einordnung von M3 und M7: Für einen WEG-Eigentümer im Dreijahresfenster ist die Prüfung nach A1 ohnehin Stufe 2. Fünf Jahre bis final sind der Preis dafür, dass die Abrechnungen der WEG wirklich gelesen werden; kürzer ginge nur, indem man etwas nicht liest.

**Still open (owner):** none. Open questions 1–11 are decided (2026-11-04, above): each as proposed except 3, where the alternative is taken, and 7, decided symmetric over 3's range; the body is rewritten to these decisions (the read range S to W + 365 days, a later statement's line performed in the window in `SOURCES_OUTSIDE_SEARCH_RANGE`, `WEG_STATEMENT_MISSING` over the read range, examples (a), (a′), (a″) and (d), the rule's `statementsUntil`, the tests and the mutations). **Order (decided):** §58K (VC-X-34) first, which takes 0066; then §58M (VC-X-27); then §58L (VC-X-40); each migration takes the next free number at implementation.

### As implemented (VC-X-27)

Implemented as specified, with the owner's decisions of 2026-11-04 (M1–M11, M3 the alternative, M7 symmetric over M3's range; „Entscheidung des Projektinhabers, 2026-11-04“). **Migration 0068** (`0068_hausgeld_cost_line_classification`, the next free number after VC-X-52's 0067). No route added or removed; `docs/development/api-inventory.md` is unchanged (`yarn api:inventory:check` green). Productive AfA recording stays disabled.

1. **The classification** (`domains/taxation/cost-line-classification.ts`, `infrastructure/postgres/tax-cost-line-store.ts`, `api/tax-classifications.ts`): `SOURCE_TYPES` gains `WEG_STATEMENT_COST_LINE`; the lists of meanings take `MEANING_SOURCE_TYPES` (the four sources of a meaning), so `GET …/tax-meanings?sourceType=WEG_STATEMENT_COST_LINE` is `400`. The create writes the statement row first (a no-op, P7-D9), reads the line, takes the line's current classification `FOR UPDATE`; checks in §58B's order: source `404` → the line (`COST_LINE_NOT_NON_RECOVERABLE` for a `RECOVERABLE`/`RESERVE` line or one of 0.00) → the statement (`STATEMENT_SUPERSEDED`, `STATEMENT_NOT_CONFIRMED`) → `NO_APPLICABLE_RULE` (`DE_ANSCHAFFUNGSNAHE` with `hausgeldMaintenance` on `periodUntil`) → `TREATMENT_NOT_ALLOWED` (the rule's `lines`) → `NET_AMOUNT_EXCEEDS_GROSS` (against |unit share|) → §59F's performance checks (plausible around `periodUntil`, evidence for points) → `supersedes`. It stores `weg_cost_line_unit_share` (the printed share, signed) and `rule` `DE_ANSCHAFFUNGSNAHE@1`; the DTO and the AuditRecord carry `costLine.unitShare` / `costLineUnitShare` only for this source. §57's confirm validates the line and the statement. History by `sourcePosition`.
2. **The check** (`domains/taxation/anschaffungsnahe.ts`, new `anschaffungsnahe-hausgeld.ts`; `checkFlagsOf` moved to `anschaffungsnahe-flags.ts` for the size limit and re-exported): with the rule's `hausgeldMaintenance` the check reads `hausgeld` (the `CONFIRMED` statements with lines and their current classifications, the `ACTIVE` memberships): the statements overlapping the read range `statementsFrom`–`statementsUntil` (S to W + 365 days); their judged `MAINTENANCE` lines are sources, merged into the list order after the sources of the same date; a read statement's undated line is `undetermined`, a dated one by `partInWindow`, performed outside `excluded`, `annuallyRecurring` `excluded`; a later statement (beyond the read range, starting within the outer bound) contributes only its judged `MAINTENANCE` lines performed in the window, listed in `outsideSearchRange` (M3). Unjudged lines raise `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` (`statementIds`, `lines`); each financial year of an `ACTIVE` membership within the read range without a `CONFIRMED` statement, or not ended on `today` (clipped to the membership's end), raises `WEG_STATEMENT_MISSING` (`missing`) (M7); above 15 % with a summed cost line `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` with the flag `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH` (`lines` with `inWindow`), the cost-line entries carry `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` with `paidFromHausgeld: true` and no suggestion (M6). Entries of a cost line carry `statementPeriod` and `account`; `dateSource` `STATEMENT_PERIOD_END`. A rule without the parameter keeps the flag of every confirmed statement overlapping the window (the input `statements`).
3. **The read** (`infrastructure/postgres/tax-hausgeld-context.ts`, `tax-treatment-effects.ts`): in the caller's snapshot, only when a check has a rule; the view never reads it. `wegContextOf` is unchanged.
4. **The rule** (M8): `DE_ANSCHAFFUNGSNAHE@1` gains `hausgeldMaintenance` in place with a change note in `source`; the pin in `frozen-rules.test.ts` moves from `d4e797c4…9f45` to `7cbb166d…5eae`, with counter-checks (each parameter moves the hash; without it the former pin; the earlier counter-checks recompute their pins without it).
5. **Migration 0068** as "Database" says: the two columns, `source_type`, `one_source`, `weg_source_fields` (exactly one position with a statement), `erhaltung_fields` (`net_amount ≤ abs(unit share)`), `tax_classification_cost_line_fit`, the foreign key to the line, chain keys and supersede keys, `tax_classification_current_cost_line`, the guard `tax_classification_cost_line_counts`; 0047's withdrawal guard now returns early without a reserve position, 0062's frozen guard covers the new columns. `down` refuses with a cost-line classification, else restores 0047's/0062's functions and constraints. The down chains of the 0045, 0046, 0047 and 0067 tests run 0068's `down` first.
6. **Release stage:** `depreciation-purchase-checks.ts` unchanged: the narrowed flag and the summed cost lines flow through; (b) is stage 2 by 236-4 (e2e). **Follow-up (VC-X-27 Nachtrag, question 2 of #269, decided 2026-11-05):** a check not final for `WEG_STATEMENT_MISSING` meets `ANSCHAFFUNGSNAHE_CHECK_OPEN` (stage 2) from the first year of its window on (`PurchaseCheckFacts.wegStatementMissingFrom`, `recording-stage.ts`; §60A); `DE_RECORDING_STAGES@1` and its pin unchanged.
7. **Tests:** `domains/taxation/anschaffungsnahe-hausgeld.test.ts` (the examples literally, edges, ranges, the parameter), `cost-line-classification.test.ts`, `infrastructure/postgres/tax-hausgeld-cost-line.test.ts` (the repository, the snapshot, reads writing nothing, Realm isolation, each guard with its counter-check, `down`), `tax-anschaffungsnahe-hausgeld.e2e.test.ts`, `api/tax-classifications.test.ts` (the 400s, the mapping); updated explicitly: `weg-spending.test.ts` (the flag with lines; the 2025 counter-check kept), `anschaffungsnahe-transfer-date.test.ts`, `tax-weg.e2e.test.ts`, `tax-year-afa.e2e.test.ts` and ACC8 (deviation 1).
8. **Mutations:** see the PR (each applied alone, restored byte for byte with `sha256sum -c`); every one turned tests red. Added in review round 1 (#269): the `ACTIVE` filter of the memberships removed in `tax-hausgeld-context.ts` (a `VOID` membership next to the active one then names missing years; 1 red), a year ending with the financial year instead of the membership's end (1 red), an `annuallyRecurring` line of a later statement listed in `outsideSearchRange` (1 red).
9. **Release note:** the anschaffungsnahe check now reads the judged maintenance lines of the confirmed WEG statements; a check of a WEG member is final only when every financial year from the transfer to W + 365 days has its confirmed statement (the last one ended) and every `NON_RECOVERABLE` line is judged, so a year that was `final: true` can turn `false` (`ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL`, reason `WEG_STATEMENT_MISSING`) until those statements are filed; `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` now names the unjudged lines. No figure of any view moves.

**Deviations from the body:**

1. **ACC8 is not unchanged (M10 against M7):** ACC8's unit is a WEG member that files no annual statement; under M7 its check is not final before the statements 2026–2030 exist and 2030 has ended. ACC8 now asserts on 2029-10-15 that the check is open by `WEG_STATEMENT_MISSING` alone, files the five statements (one `RECOVERABLE` line each) and reads its final claims on 2031-01-15; the extension is entered on 2031-01-20 instead of 2030-10-01 (booking date unchanged). Every figure of ACC8 is unchanged. **Decided by the owner on 2026-11-05** (Entscheidung des Projektinhabers, 2026-11-05; open question 10 below): (a), ACC8 stays adapted and M7 holds without exception, on the condition that the adaptation touches only `final`, the `notFinalReasons` and the flag. Verified: against main, ACC8 only gains lines and moves the clock of the extension's entry (2030-10-01 → 2031-01-20; its booking date, 2030-09-15, and every asserted amount unchanged); no amount, sum, threshold or percentage assertion is changed or removed. ACC8 now asserts that the check's figures (status, threshold 38,160.00, basis, sums, percentages, affected years, sources) and the views' figures of 2026–2028 on 2031-01-15 equal those on 2029-10-15. `tax-year-afa.e2e.test.ts` (ACC8's examples) likewise reads Example 3 on 2031-01-15; `tax-weg.e2e.test.ts` expects `WEG_STATEMENT_MISSING` beside `WINDOW_OPEN`. ACC7 is unchanged and green.
2. **`409`, not `422`, for `SOURCE_NOT_COUNTED` and `NO_APPLICABLE_RULE`:** as every WEG source (§58B's order of checks); a `SUPERSEDED` statement answers `STATEMENT_SUPERSEDED` (as a withdrawal) besides `STATEMENT_NOT_CONFIRMED`.
3. **400s:** another line or treatment at `treatment`, each field a cost line never takes at its own name, all `NOT_ALLOWED_WITH_TREATMENT`; `constructionPeriodInterestId` keeps its `NOT_ALLOWED`.
4. **A cost line's `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN`** carries no `inWindow`/`splitRequired` (no split exists for a cost line); a dated line in `outsideSearchRange` carries no `PERFORMANCE_DATE_MISSING`; an `annuallyRecurring` line of a statement read is excluded whatever its performance.
5. **Missing years:** of `ACTIVE` memberships only; a year with a `CONFIRMED` statement that has not ended counts as missing.
6. **The mutation "a cost line summed in the view"** has no code path to mutate (the view never reads a cost line); it is covered by the e2e's unchanged views and by the mutation admitting the source type to the lists of meanings.
7. **M6's follow-up:** the backlog row VC-X-56 and the advisor question in `beratungsfragen.md` §4 are added here.

**Open questions of #269 (decided):** PR #269 listed three questions for the owner. Question 1 (M7 against M10, ACC8) is decision (a) under open question 10 above. Questions 2 and 3 are **decided by the owner on 2026-11-05** (chat; Entscheidung des Projektinhabers, 2026-11-05) and implemented by the VC-X-27 follow-up (branch `feat/vc-x-27-stage-reopen`; no migration, no route changed):

- **Question 2 (stage):** „Soll `WEG_STATEMENT_MISSING` ebenfalls `ANSCHAFFUNGSNAHE_CHECK_OPEN` erfüllen?“ **Decided: yes.** Implemented: `PurchaseCheckFacts.wegStatementMissingFrom` (the first year of the check's window while its `NOT_FINAL` reasons contain `WEG_STATEMENT_MISSING`, else `null`; `depreciation-purchase-checks.ts`), read by `recording-stage.ts` as a dated fact of `ANSCHAFFUNGSNAHE_CHECK_OPEN` (§60A); `DE_RECORDING_STAGES@1` and its pinned hash unchanged. Tests: `recording-stage-decisions.test.ts` (stage 2 from the window's first year, the dated year, final and another purchase as counter-checks, the stage read from the mapping) and `tax-anschaffungsnahe-reopen.e2e.test.ts` (a WEG member's purchase not final only for `WEG_STATEMENT_MISSING` is stage 2 in 2026–2029; with the statement of 2030 confirmed and the check final it is stage 1; a purchase without a WEG stays stage 1).
- **Question 3 ((a″), reopening):** „bitte bestätigen, dass das Wiederöffnen gewollt ist.“ **Decided: yes, (a″) confirmed, on two conditions:** the reopening is visible (`ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` appears on the year again), and M9 holds (no change kind of its own in §58E). **Verified against the code, no change needed:** the view derives `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` from each check of the year in the same read (`tax-year-view.ts`, `effectsOf` with the Hausgeld read), so a reopened check flags every year of its window again; no kind of `CHANGE_KINDS` or `PART_CHANGE_KINDS` (§58E, §58H, §58I) is raised by a cost-line classification or a check's status. Test: `tax-anschaffungsnahe-reopen.e2e.test.ts`, (a″) after (a′): with the statement of 2031 (beyond the read range) and its line judged `MAINTENANCE`/`DEDUCTIBLE`, performed 2029-01-05 – 2029-01-25, the final check turns `NOT_COMPUTABLE` (`SOURCES_OUTSIDE_SEARCH_RANGE`); each view of 2026–2029 carries `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` naming the check again, no other flag comes or goes (no `ATTRIBUTION_INPUT_CHANGED`), and every money section of the views is equal before and after.

Verbatim (cited as „Entscheidung des Projektinhabers, 2026-11-05“; its points 1 and 2 answer #269's questions 2 and 3):

> **1. Ja.** `WEG_STATEMENT_MISSING` erfüllt das bestehende Kriterium `ANSCHAFFUNGSNAHE_CHECK_OPEN`, also Stufe 2, ab dem ersten Jahr des Fensters, solange die Prüfung aus diesem Grund nicht final ist. Das ist dieselbe Logik wie in A1 für den Hausgeld-Hinweis: Die Summe ist bekannt unvollständig. Und es passt zum Bericht, der WEG ausdrücklich in Stufe 2 führt; eine WEG-Einheit im Dreijahresfenster war nie ein Stufe-1-Fall. `DE_RECORDING_STAGES@1` bleibt unverändert, weil nur ein weiterer Weg zu einem vorhandenen Kriterium hinzukommt, wie bei 236-4.
>
> **2. Ja, a″ bestätigt.** Eine später erfasste Abrechnung außerhalb des Lesebereichs, deren Zeile eine Leistung im Fenster trägt, darf eine finale Prüfung wieder öffnen. „Final“ heißt: final nach allen Abrechnungen, die gelesen werden mussten. Neue Belege öffnen auch sonst Festgeschriebenes wieder, etwa eine erfasste AfA-Version über `DEPRECIATION_CHANGED_SINCE_RECORDED`. Mein Einwand gegen die asymmetrische M7-Variante war ein anderer: Dort wäre die Pflichtmenge kleiner gewesen als die Lesemenge, und das Wiederöffnen der Normalfall. Hier bleibt es die Ausnahme für Belege, die niemand hätte erwarten müssen.
>
> Zwei Bedingungen: Das Wiederöffnen ist sichtbar, `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` erscheint wieder am Jahr, und es bleibt bei M9, also kein eigener Änderungs-Kind in §58E. Die Prüfung verschiebt sichtbar ihren Status, nie still eine Zahl.

### Amendment: the Hausgeld maintenance share above 15 % (VC-X-56, implemented: migration 0083)

**Status:** specified on 2026-12-19; **open questions 1–14 decided on 2026-12-20**, all as proposed, with two additions to questions 6 and 11 ("Decided (Entscheidung des Projektinhabers, 2026-12-20)" at the end of this amendment). **Implemented** (migration 0083, PR #535; "As implemented (VC-X-56)" at the end of this amendment). It is pull request 4 of the order the owner decided on 2026-12-18 (`docs/development/owner-decisions.md` §9; [`germany/steuerrecherche-2026-12-18.md`](../../germany/steuerrecherche-2026-12-18.md), S-D1 to S-D4). It specifies what open question 6 of this section (decided 2026-11-04: „über 15 % nur `NOT_FINAL` mit Beraterfrage“) left to a backlog row: taking the anschaffungsnah share paid from the Hausgeld out of the Werbungskosten and into the building's AfA. The legal statements D1 to D4 are those of the tax research of 2026-12-18, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18, zum Dokument mit Prüfsumme `60add355…65fc5`; the software's mechanism below is this specification's proposal, not a professional's statement. Productive recording stays disabled and no stage is released; nothing here enables either. **Migration:** 0083 (`0083_hausgeld_cost_line_capitalized`, #535).

**What it amends:**
- in this section: "Unchanged guarantees" ("Never a source of the view": a line classified `CAPITALIZED` on the check becomes one, below), "The rule" (the judgement of a line: `CAPITALIZED` and a new fact `itemized`; "Above 15 % with a cost line among the summed"), "Flags, reasons and the effect on `final`" (`HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` narrowed, `HAUSGELD_LINE_NOT_ITEMIZED` new), "Database" (`tax_classification_cost_line_fit`) and "The rule version" (`hausgeldMaintenance.aboveThreshold`), and the answer to open question 6;
- §58B "The anschaffungsnahe check" (the suggestion `CAPITALIZED` and `affectedYears` now reach a cost line) and its classification order of checks (`422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` gains a reason);
- §58C "Placement" and the line `WEG_HAUSGELD` (a negative entry for a capitalised share; the share in `capitalized`), §58C decision 5 and "Maintenance paid from the Hausgeld … is not picked up here" (the view now reads a capitalised cost line, and only that);
- §59B "Which items count" (a fourth source type of an item) and "The component" (its `componentId`);
- §58Y Part B (the pre-warning's `note`, D4: „Text angleichen“);
- §60 (a recorded version's component may name a cost line) and §60A (the stage of such an item, open question 14);
- `docs/germany/beratungsfragen.md` §4, „Anschaffungsnaher Anteil im Hausgeld“ (open question 13).

**Unchanged guarantees:**
- **The check's outcome:** window, threshold, the exact comparison „mehr als“ on net amounts (D3: „15-%-Vergleich netto“), the bounds, the lists, `final`'s other reasons, the read range and the missing years (M3, M7), the order of checks of `GET /acquisitions/{id}/anschaffungsnahe-herstellungskosten`. A cost line stays in the sum as today, also once it is capitalised on the check: the cost-line source carries the classification's `anschaffungsnaheAcquisitionId` (and its `treatmentParts`), so a line classified `CAPITALIZED` for this Acquisition keeps counting exactly as a split capitalised on the check does (rule item 1, "The source carries the link"). So nothing here changes `sum`, `sumUpper`, `status` or `percentOfBasis`.
- **Only a classification moves a figure** (§58B, §59B "Never automatically from the 15 % check"): the check suggests, a person classifies (open question 1). No default of any rule is `CAPITALIZED`.
- **Unrelated Hausgeld stays as it is** (D4: „unbeteiligte Hausgeldpositionen unverändert“): the line `WEG_HAUSGELD` keeps every payment as today; only the gross share of a line classified `CAPITALIZED` on the check leaves it, in one year, once.
- **Once** (D1: „bereits aktivierte Beträge nur einmal“): one current classification per source, one item per source (§59B "Never twice"), one reversal per capitalised line; a source already capitalised for another reason (no `anschaffungsnaheAcquisitionId`) is not summed by the check (§58B) and never reversed again.
- **§59F and its amendment of VC-X-110** (spec pull request #528, decided 2026-12-19, not merged): the start of a building item, never before the owner's start (`notBeforeOwnerStart`, E2), work across a year end; they apply to a cost-line item as to a split.
- `RECOVERABLE` and `RESERVE` lines are never read (M2); a reserve contribution is never Aufwand (question 16). The statement, its lines and §51's comparison and settlement are unchanged. Realm isolation, the snapshot of one read, idempotency.
- `DE_AFA_BUILDING_LINEAR@1`/`@2`, `DE_CASH_TIMING@1`, `DE_WEG_SPENDING@1`, `DE_CATEGORY_DEFAULTS@1`, `DE_RECORDING_STAGES@1` and their pins are not changed. `DEPRECIATION_RECORDING_ENABLED` and `DEPRECIATION_RECORDING_STAGE` are not touched.

#### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-18 (the owner's decision file on the tax research of 2026-12-18, part 4; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18, zum Dokument mit Prüfsumme `60add355…65fc5`):

> **4. Block D: Hausgeld-Anteil über 15 % (VC-X-56): Spezifikation freigegeben**
>
> Spec-PR §58M/neuer Abschnitt, dann Code; Erfassung bleibt ausgeschaltet.

> **D1 „Trifft zu“:** Bei Überschreitung werden **alle** einbezogenen Aufwendungen des Fensters Herstellungskosten, auch die früherer Jahre, nicht nur der übersteigende Betrag oder der letzte Posten. Der aus dem Hausgeld sofort abgezogene Anteil wird aus den Werbungskosten herausgenommen und der Gebäude-AfA zugeordnet; bereits aktivierte Beträge nur einmal.

> **D2 „Einzelfall“, Umsetzung so:** Storno des Sofortabzugs in dem Jahr, in dem er angesetzt wurde (Zahlungsjahr des Hausgelds, § 11 Abs. 2 EStG); AfA darauf ab Jahresbeginn des Entstehungsjahres der Kosten (R 7.4 Abs. 9 S. 3), nie vor dem eigenen Erwerb (E2). Nachweis: Jahresabrechnung mit Kostenverteilung, Leistungsstand.

> **D3 „Trifft nicht zu“ (nur netto):** 15-%-Vergleich netto; AfA-Basis **brutto** (nicht abziehbare USt, § 9b Abs. 1 EStG), nach gültigem Verteilungsschlüssel (§ 16 Abs. 2 WEG), abzüglich zugehöriger Erstattungen. Eine Sammelzeile „Instandhaltung“ ohne Einzelmaßnahmen wird nicht aktiviert: bleibt `NOT_FINAL` mit `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` und neuem Grund `HAUSGELD_LINE_NOT_ITEMIZED`.

> **D4 „Trifft nicht zu“ (nur ein Jahr):** Über-/Unterschreiten ist rückwirkendes Ereignis (BMF Rn. 68; § 175 Abs. 1 S. 1 Nr. 2 AO). Betroffene frühere Jahre erhalten den Hinweis `ASSESSMENT_CHANGE_175_AO` („Bescheid nach § 175 Abs. 1 S. 1 Nr. 2 AO zu ändern“); der AfA-Verlauf der Folgejahre wird neu gebildet; unbeteiligte Hausgeldpositionen unverändert. Die bestehende Vorwarnung (`anschaffungsnahe-pre-warning.ts`) sagt das schon; Text angleichen.

> **Testfall aus dem Dokument (synthetisch):** Erwerb Januar, 2 %, 19 % USt, kein Vorsteuerabzug, Gebäude 200.000 €. Jahr 1: 28.000 € netto Reparaturen; Jahr 2: 2.500 € netto anteilige WEG-Arbeiten → 30.500 € > 30.000 €. Basis +33.320 € (Jahr 1) und +2.975 € (Jahr 2); zusätzliche AfA 666,40 € in Jahr 1, 725,90 € ab Jahr 2. Mit 500 € zugehöriger Nettoerstattung in Jahr 3 genau 30.000 € → keine Umqualifizierung, Rückabwicklung als rückwirkendes Ereignis. Beide Richtungen als Test.

#### As the code stands (main 2b69597; paths relative to `services/de-backend/src/`)

- **Above 15 % with a cost line summed:** `checkAnschaffungsnahe` collects `hausgeldAbove`, the summed sources with a `costLine`, when the status is `ABOVE_THRESHOLD` (`domains/taxation/anschaffungsnahe.ts:443`), pushes the `NOT_FINAL` reason `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` (`:450`; the type at `:119`), gives the cost-line entry `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` with `paidFromHausgeld: true` and no suggestion (`:487`, `suggestedTreatment` `null` for a cost line at `:516`), and adds the check flag `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH` with `lines: [{ statementId, position, inWindow }]` (`:529-535`). `affectedYears` lists the years of the suggested sources only (`:575-579`), so never a cost line's year. The file has 594 lines (limit 600).
- **A cost line as a source:** `costLineSource` (`domains/taxation/anschaffungsnahe-hausgeld.ts:89-114`) takes the printed `unitShare` as the gross amount (signed; a credit line is an `INFLOW`), `netAmount` from the classification, `date` the statement's `periodUntil` (`STATEMENT_PERIOD_END`) and `taxYear` the year of `periodFrom` (`:98`, „the year the Hausgeld holding it began to be paid“).
- **The judgement of a line:** `planCostLineClassification` (`domains/taxation/cost-line-classification.ts`) accepts only the rule's `lines` (`MAINTENANCE`/`DEDUCTIBLE`, `NOT_RELEVANT`/`NOT_RELEVANT`; `TREATMENT_NOT_ALLOWED` otherwise, `:72`); the rule's `hausgeldMaintenance` (`domains/taxation/rules/de-anschaffungsnahe.ts:40-52`, values `:153-167`) has `aboveThreshold: "NO_SUGGESTION_MANUAL_REVIEW"`. Migration 0068's CHECK `tax_classification_cost_line_fit` (`infrastructure/postgres/migrations/0068_hausgeld_cost_line_classification.ts:160-168`) refuses every other pair, `anschaffungsnahe_acquisition_id`, `partial_treatment` and `treatment_rule_code`. The pin of `DE_ANSCHAFFUNGSNAHE@1` is `cc6c1494…f2c2` (`infrastructure/hashing/frozen-rules.test.ts:94`).
- **The view and the Hausgeld:** a WEG payment split of the ledger categories `WEG_RECOVERABLE`/`WEG_NON_RECOVERABLE` defaults to `WEG_HAUSGELD`/`DEDUCTIBLE` (`domains/taxation/rules/de-category-defaults.ts:87-88`) and is summed on the Werbungskosten line `WEG_HAUSGELD` (`domains/taxation/tax-year-placement.ts:26`) in its payment year (`DE_CASH_TIMING@1`). A settlement payment's split names its statement (`transaction_split.weg_annual_statement_id`, migration 0043; §51); the advances name none. The view never reads a cost line (`domains/taxation/vocabulary.ts:73-80`; §58M "As implemented" 3).
- **Capitalised items:** `capitalizedItemsOf` (`domains/taxation/capitalized-items.ts`) takes sources of the types `TRANSACTION_SPLIT`, `WEG_RESERVE_WITHDRAWAL`, `WEG_ASSESSMENT_USE` (`:42`); Depreciation's `ITEM_SOURCE_TYPES` are the same three (`domains/depreciation/capitalized-item.ts:9`), as are the CHECKs of a separate asset's link (`migrations/0051_depreciation_separate_asset.ts:144`) and of a recorded version's component (`migrations/0052_depreciation_schedule_version.ts:115`).
- **The start of a building item:** `deriveItemWorks` (`domains/depreciation/schedule-items.ts:101-122`): `START_OF_YEAR` of the year of `performance.until` (`PERFORMANCE_DATE_MISSING` without it, `PERFORMANCE_SPANS_YEAR_END` across a year end), never before the owner's tenure start (`notBeforeOwnerStart`, `:121`, `:188-189`); the owner's purchase rate (§59B, B11); `DE_AFA_BUILDING_LINEAR@1`/`@2` `subsequentCostStart` (`domains/depreciation/rules/de-afa-building-linear.ts:312-321`).
- **Open flags of an item in the view:** `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` stays open while the item is not `CAPITALIZED` (`domains/taxation/tax-year-review.ts:101`); `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` is open (`:30`). A cost line is no item of the view, so nothing of the view holds open a suggestion on it; only the check's `NOT_FINAL` does.
- **The pre-warning** (§58Y Part B): `PRE_WARNING_NOTE` (`domains/taxation/anschaffungsnahe-pre-warning.ts:13-14`): „Above 15 % within the window, the maintenance costs of the years already assessed become acquisition-related production costs; those assessments are changed under § 175 Abs. 1 Satz 1 Nr. 2 AO (rückwirkendes Ereignis).“ A constant, no rule parameter, no pin. No code `ASSESSMENT_CHANGE_175_AO` or `HAUSGELD_LINE_NOT_ITEMIZED` exists.
- **Tests that pin today's behaviour:** `domains/taxation/anschaffungsnahe-hausgeld.test.ts` (example (b): no suggestion on L1, L3, L4, `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD`), `tax-anschaffungsnahe-hausgeld.e2e.test.ts` (the same through the API, the views unchanged).

#### The rule (decided)

**The judgement: a cost line can be capitalised on the check**

1. **`CAPITALIZED` on a cost line** (open question 1): a cost-line classification (`WEG_STATEMENT_COST_LINE`) may be `MAINTENANCE` with `treatment` `CAPITALIZED`, only with `anschaffungsnaheAcquisitionId` (the Acquisition whose check sums the line) and `treatmentRule` `DE_ANSCHAFFUNGSNAHE@1`, exactly as a split follows the suggestion (§58B). It keeps `netAmount`, `performance` and `itemized` (item 2) and supersedes the line's current classification. Without `anschaffungsnaheAcquisitionId` it is refused `400` at that field; the share of the Hausgeld is never capitalised for another reason here. **The source carries the link.** Today the cost-line source sets `anschaffungsnaheAcquisitionId: null` and `treatmentParts: null` (`domains/taxation/anschaffungsnahe-hausgeld.ts`, `costLineSource`); it takes both from the classification instead. Otherwise the check would stop summing the line the moment the person follows the suggestion (it sums `CAPITALIZED` only with the matching link, `domains/taxation/anschaffungsnahe.ts`, `summedSource`): in the test case the sum would fall from 30,500.00 to 28,000.00, below the threshold, and the capitalisation would undo its own ground. With a partial treatment (open question 5) the source carries the parts, and the check sums the line as it sums a partially treated split.
2. **Itemised** (D3; open question 4): a `MAINTENANCE` cost-line classification gains the fact **`itemized`** (boolean, default `false`): the person states that the line's measures are evidenced one by one (list of measures, invoices, VAT rates, performance; D3: „Maßnahmenliste, Rechnungen, Steuersätze und Leistungsstände“). `itemized: true` needs at least one source reference, else `422 ITEMIZED_EVIDENCE_REQUIRED` (as `PERFORMANCE_EVIDENCE_REQUIRED`). DE never derives it from the account's name.
3. **Order of checks of a `CAPITALIZED` cost line:** §58M's order up to `TREATMENT_NOT_ALLOWED` (the rule's `lines` now include `MAINTENANCE`/`CAPITALIZED`), then the Acquisition `404`, then `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` as for a split (§58B, §59F: `PERFORMANCE_REQUIRED` with `cause` `MISSING`, `OUTSIDE_WINDOW`, `STRADDLES_WINDOW`), plus the new `reason` **`HAUSGELD_LINE_NOT_ITEMIZED`** when `itemized` is not `true`. A line across the window's end is open question 5.

**The check**

4. **The suggestion reaches a cost line.** Above 15 %, a summed cost line wholly in the window with `itemized: true` gets `suggestedTreatment` `CAPITALIZED` and `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` (`paidFromHausgeld: true` stays, without `inWindow`/`splitRequired`), and its `taxYear` (item 7) enters `affectedYears`. D1: every summed source of the window is suggested, of every year, not the exceeding amount or the last item.
5. **`HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` narrows** to what still holds the Hausgeld open: a summed cost line, with the status `ABOVE_THRESHOLD`, whose current classification is not `CAPITALIZED` on this Acquisition. It stays a `NOT_FINAL` reason, so the check (and through `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` each year of its window) is not final until each such line is capitalised or cannot be. The flag `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH` keeps `lines: [{ statementId, position, inWindow }]` and each line gains `cause`: `NOT_CLASSIFIED` (suggested, not yet followed), `NOT_ITEMIZED`, `STRADDLES_WINDOW` (open question 5).
6. **`HAUSGELD_LINE_NOT_ITEMIZED`** (D3): a new `NOT_FINAL` reason, raised beside `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` when one of its lines has `cause` `NOT_ITEMIZED`. Such a line gets no suggestion and is never capitalised (item 3); the Hausgeld holding it stays deducted until the person records the measures (`itemized: true`) or the advisor's answer is entered.

**The view: the reversal in the payment year (D2)**

7. **The reversal year** (open question 2): the share of a line classified `CAPITALIZED` on the check is taken out of the Werbungskosten in the tax year of its entry, the year of the statement's `periodFrom` (`taxYear` of §58M's entry: the year whose Hausgeld advances paid the WEG's costs, § 11 Abs. 2 EStG).
8. **What the view shows in that year** (open question 3 for the owners): the line `WEG_HAUSGELD` gains a **negative entry** `{ sourceType: "WEG_STATEMENT_COST_LINE", sourceId, sourcePosition, date, amount: −unitShare }` with the informative flag **`HAUSGELD_SHARE_CAPITALIZED`** (`details: { acquisitionId, statementId, position, account }`), and `capitalized` gains the line as an item with `lineAmount` = `unitShare` (gross, as printed; D3: „AfA-Basis brutto“). Both carry the same per-owner parts (§58C's parts on the line's `date`, open question 3), so per owner and in total the Werbungskosten fall by exactly what `capitalized` gains. A credit line (negative `unitShare`) reverses with the signs swapped. The year's other `WEG_HAUSGELD` entries are unchanged (D4).
9. **Confirmed only feeds a figure** (§59B): a `CAPITALIZED` cost line in `NEEDS_REVIEW` is listed in `capitalized` and not computable as an item (`ITEM_CLASSIFICATION_NEEDS_REVIEW`); its reversal is shown and the year is `PARTIAL`, as for a split.
10. **A reversal larger than the Hausgeld deducted** in that year (the sum of the PropertyReference's `WEG_HAUSGELD` entries before the reversals, per owner): open question 8.

**The AfA (D1, D2, D3)**

11. **A fourth item source type.** `WEG_STATEMENT_COST_LINE` joins `ITEM_SOURCE_TYPES` and `capitalizedItemsOf`: a line classified `CAPITALIZED` (and counted: its statement `CONFIRMED`, open question 9) is an item of the building, `componentId` `WEG_STATEMENT_COST_LINE:{statementId}:{position}`. It is never linked to a separate asset (the common property is no asset of the unit; 0051's CHECK keeps refusing it).
12. **The basis** is the gross `unitShare` as printed (D3: brutto, nach Verteilungsschlüssel; open question 6), never `netAmount`. Where the line carries `LINE_SHARE_DIFFERS` (§50), the capitalised item carries it as an **open** flag: the year is not final for as long as the printed share and the key disagree (open question 6, decided 2026-12-20). A related refund lowers the basis as its own source (a credit line, or an `INFLOW` split classified `CAPITALIZED` on the check), a negative item from its own start (§59B "A refund of Herstellungskosten"); DE links no refund to the item it refunds.
13. **The start** is §59F's for a building item: `START_OF_YEAR` of the year of `performance.until` (D2: „ab Jahresbeginn des Entstehungsjahres der Kosten“), never before the owner's start (`notBeforeOwnerStart`, E2), across a year end by VC-X-110 once implemented (until then `PERFORMANCE_SPANS_YEAR_END`). When the reversal year (item 7) and the start year differ, the item carries `CAPITALIZED_YEAR_DIFFERS` (informative for `PERFORMANCE_UNTIL`, §59F, 239-7). The rate is the owner's purchase rate (§59B, B11), in the owner's pool.
14. **The later years are rebuilt on read** (D4: „der AfA-Verlauf der Folgejahre wird neu gebildet“): the schedule is derived on every read; a recorded version (§60) whose inputs change shows `DEPRECIATION_CHANGED_SINCE_RECORDED` as for any item. Nothing is stored by the reversal.

**The years already assessed (D4)**

15. **`ASSESSMENT_CHANGE_175_AO`** (open question 7): a year flag of the view, informative, on a tax year `Y` of the PropertyReference that has ended on the read date (`Y`-12-31 < `today`), when
    - the check is `ABOVE_THRESHOLD` and `Y` is in its `affectedYears` (suggested sources, cost lines included), or
    - the check is not above (`NOT_ABOVE_THRESHOLD`) and `Y` is the `taxYear` of a source still classified `CAPITALIZED` on it (the sources that carry `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE`).
    `details: { acquisitionId, direction: "ABOVE" | "NO_LONGER_ABOVE", sources: [{ sourceType, sourceId, sourcePosition }] }`. German text, as the owner wrote it: „Bescheid nach § 175 Abs. 1 S. 1 Nr. 2 AO zu ändern“. The cockpit's heading is „Bescheidänderung nach § 175 Abs. 1 S. 1 Nr. 2 AO möglich“ (Entscheidung des Projektinhabers, 2026-12-20: „Alternative nehmen: „Bescheidänderung … möglich““; `ui-guide.md` §6.11), since the flag is information, not a duty. It changes no figure and no `final`; it says that a return already filed for that year can be changed (§ 175 AO; the Kanzlei's matter). A year not yet ended is computed as it stands and gets no flag.
16. **The pre-warning's text is aligned** (§58Y Part B; open question 12): `note` becomes „Above 15 % within the window, all maintenance costs of the window, including the share paid from the Hausgeld, become acquisition-related production costs: the deductions of the years already assessed are reversed under § 175 Abs. 1 Satz 1 Nr. 2 AO (rückwirkendes Ereignis), and the AfA of the following years is rebuilt.“ The 12 %, the conditions and the details are unchanged.

**The rule, in place**

17. `DE_ANSCHAFFUNGSNAHE@1` changes **in place** (the Phase-7 freeze point, the go-live of the first productive installation, is not reached: its entry in `freigabe-afa-erfassung.md` is a template with an empty date; open question 11): `hausgeldMaintenance.lines` gains `{ taxCategory: "MAINTENANCE", treatment: "CAPITALIZED" }`; `aboveThreshold` changes from `"NO_SUGGESTION_MANUAL_REVIEW"` to `{ suggestion: "CAPITALIZED_ITEMIZED_ONLY", notItemized: "NOT_FINAL", reversal: "STATEMENT_PERIOD_FROM_YEAR", basis: "UNIT_SHARE_GROSS_AS_PRINTED", legalBasis: "§ 6 Abs. 1 Nr. 1a EStG; § 9b Abs. 1 EStG; § 11 Abs. 2 EStG; § 16 Abs. 2 WEG; R 7.4 Abs. 9 Satz 3 EStR; BMF 26.01.2026, BStBl I S. 272, Rn. 66–68; § 175 Abs. 1 Satz 1 Nr. 2 AO", source: "Steuerrecherche 2026-12-18, D1–D4 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers, 2026-12-18; api-design §58M Amendment VC-X-56" }`; a change note in `source`. The pin `cc6c1494…f2c2` in `frozen-rules.test.ts` is updated explicitly in the same commit, with a comment naming VC-X-56 and the hash before; counter-checks: each value of `aboveThreshold` moves the hash, the new line moves it, the earlier counter-checks recompute their pins without them. A rule version whose `aboveThreshold` is `"NO_SUGGESTION_MANUAL_REVIEW"` keeps today's behaviour (a test registry).

#### Edge cases (decided)

- **The test case, both directions:** below, "The test case".
- **A line billed a year late:** work performed 2028-11-03 – 2028-11-20, printed in the statement of 2029: the reversal in 2029 (item 7), the AfA from January 2028 (item 13), `CAPITALIZED_YEAR_DIFFERS` (informative).
- **An owner from 2027-07-01** (transfer on that day), a line of the statement 2027 (period 2027-07-01 – 2027-12-31), performed 2027-09-06 – 2027-09-24, `unitShare` 1,190.00: the reversal in 2027; the item's 2027 part runs from July 2027, 6/12 × 2 % × 1,190.00 = 11.90, never from January (E2); 23.80 from 2028.
- **A collective line** „Instandhaltung lt. Wirtschaftsplan“, `MAINTENANCE`/`DEDUCTIBLE`, `itemized: false`, summed above 15 %: no suggestion; `NOT_FINAL` with `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` and `HAUSGELD_LINE_NOT_ITEMIZED`; a `CAPITALIZED` classification of it is refused `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE`, `reason` `HAUSGELD_LINE_NOT_ITEMIZED`; the view unchanged.
- **A credit line** (`unitShare` −119.00, net −100.00, performed in the window) classified `CAPITALIZED` on the check: `WEG_HAUSGELD` gains +119.00 in its year, `capitalized` −119.00, a negative item (§59B, `CAPITALIZED_REFUND`).
- **A line across the window's end:** open question 5; until decided it gets no suggestion and holds `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` with `cause` `STRADDLES_WINDOW`.
- **The statement superseded after the capitalisation:** open question 9.
- **A line of a later statement** (`outsideSearchRange`, M3): never summed, so never suggested and never reversed; the check is `NOT_COMPUTABLE` with `SOURCES_OUTSIDE_SEARCH_RANGE` as today.
- **The same work as a reserve withdrawal and as a cost line:** open question 10.
- **A check without `economicTransferDate`** (§58K): no window, no sum, no suggestion, no reversal.

#### The test case (synthetic; every figure recomputed exactly)

PropertyReference P, owned by A `"1/1"`, member of a WEG from 2027-01-01 (financial year = calendar year). Acquisition Q: `economicTransferDate` **2027-01-01** („Erwerb Januar“), the building's share of the acquisition costs with their incidental costs (§59A, §59D) **200,000.00**, a band rate of **2 %**, no input-tax deduction, VAT 19 %. Window 2027-01-01 – 2030-01-01, threshold 200,000.00 × 15 / 100 = **30,000.00**.

| Source | Kind | Net | Gross (× 1.19) | Performance | Tax year |
|---|---|---|---|---|---|
| R1 „Reparaturen“ | split, `OUTFLOW`, booked 2027-06-10 | 28,000.00 | 33,320.00 | 2027-05-03 – 2027-05-28 | 2027 |
| L1 „Instandsetzung Treppenhaus“ | cost line, statement 2028 (`CONFIRMED`, period 2028-01-01 – 2028-12-31), pos. 3, `NON_RECOVERABLE`, `itemized: true` | 2,500.00 | 2,975.00 (`unitShare`) | 2028-09-04 – 2028-09-22 | 2028 |

The other `NON_RECOVERABLE` lines of the statements 2027 and 2028 are judged `NOT_RELEVANT`. A's Hausgeld paid in 2028, `WEG_HAUSGELD`, is 4,800.00 (synthetic).

**Direction 1, above** (read on 2029-03-01): `sum` 28,000.00 + 2,500.00 = **30,500.00** > 30,000.00 → `ABOVE_THRESHOLD`, `percentOfBasis` **"15.25"** (30,500 / 200,000). R1 and L1 suggested `CAPITALIZED`, `affectedYears` **[2027, 2028]**; not final by `WINDOW_OPEN` and `WEG_STATEMENT_MISSING` (2029, 2030) as today, and by `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` (L1, `cause` `NOT_CLASSIFIED`). `ASSESSMENT_CHANGE_175_AO` (`direction` `ABOVE`) on 2027 and 2028 (both ended). After A classifies R1 and L1 `CAPITALIZED` on Q (`USER_CONFIRMED`):

| | 2027 | 2028 | 2029 and later |
|---|---|---|---|
| Werbungskosten moved | `MAINTENANCE` −33,320.00 | `WEG_HAUSGELD` 4,800.00 − 2,975.00 = 1,825.00 | — |
| `capitalized` | R1 33,320.00 | L1 2,975.00 | — |
| Basis increase (cumulative) | 33,320.00 | 36,295.00 | 36,295.00 |
| Additional AfA | 33,320.00 × 2 % × 12/12 = **666.40** | 666.40 + 2,975.00 × 2 % = 666.40 + 59.50 = **725.90** | **725.90** |

The figures of the document reproduce exactly: 28,000 × 1.19 = 33,320; 2,500 × 1.19 = 2,975; 33,320 × 0.02 = 666.40; (33,320 + 2,975) × 0.02 = 36,295 × 0.02 = 725.90. L1's AfA starts in January 2028 (the year of its performance), R1's in January 2027 (A's tenure starts in January, so 12/12). `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` is cleared.

**Direction 2, back below** (read on 2030-03-01): a refund X1 of the contractor for R1's work, an `INFLOW` split booked 2029-04-15 (year 3), gross 595.00, net **500.00**, `MAINTENANCE`/`DEDUCTIBLE`, performance as R1's: `sum` 30,500.00 − 500.00 = **30,000.00**, not above („mehr als“) → `NOT_ABOVE_THRESHOLD`, `percentOfBasis` **"15.00"**; no suggestion, `affectedYears` []. R1 and L1 still classified `CAPITALIZED` on Q carry `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` (open, as today for a split); `ASSESSMENT_CHANGE_175_AO` (`direction` `NO_LONGER_ABOVE`) on 2027 and 2028. Nothing moves until A supersedes the two classifications with `DEDUCTIBLE` (the „Rückabwicklung“): then 2027 shows `MAINTENANCE` 33,320.00 again, 2028 `WEG_HAUSGELD` 4,800.00 without reversal, the additional AfA is 0.00 in every year, and X1 reduces `MAINTENANCE` of 2029 by 595.00 (gross, deducted as received).

#### Effect on existing data, clients and tests

- **No stored row changes; no backfill.** Existing cost-line classifications are `MAINTENANCE`/`DEDUCTIBLE` (with `itemized` `false` after the migration) or `NOT_RELEVANT`. A check above 15 % with a summed cost line keeps `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` and gains `HAUSGELD_LINE_NOT_ITEMIZED` until a person records `itemized: true`; no figure of any view moves until a person classifies a line `CAPITALIZED`.
- **Clients:** additive fields (`itemized`, `cause`, the flags `HAUSGELD_SHARE_CAPITALIZED`, `ASSESSMENT_CHANGE_175_AO`); one new `422` code (`ITEMIZED_EVIDENCE_REQUIRED`) and one new reason of `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE`. No new route; `docs/development/api-inventory.md` unchanged (regenerated to prove it). The cockpit shows no anschaffungsnahe check today; the German texts of the new flags go to `docs/development/ui-guide.md` with the code pull request.
- **Tests updated explicitly:** `anschaffungsnahe-hausgeld.test.ts` example (b) (the lines are not itemised: `HAUSGELD_LINE_NOT_ITEMIZED` added, still no suggestion) and its e2e; `anschaffungsnahe-pre-warning.test.ts` (the `note`); `frozen-rules.test.ts` (the pin). ACC7 and ACC8 are expected unchanged (ACC7's `Verwaltervergütung` stays unjudged; ACC8's statements hold `RECOVERABLE` lines only); the implementation states it.

#### Tests the implementation needs

- **Domain (check):** the test case, direction 1 (30,500.00, "15.25", R1 and L1 suggested, `affectedYears` [2027, 2028]) and direction 2 (30,000.00, "15.00", not above, `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` on both); exactly 30,000.01 above, 30,000.00 not (the boundary on both sides); a collective line (`HAUSGELD_LINE_NOT_ITEMIZED`, no suggestion); `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` cleared only when every summed cost line is capitalised on the check, with each `cause`; a test registry with `"NO_SUGGESTION_MANUAL_REVIEW"` gives today's result.
- **Domain (view):** the table of direction 1 to the cent, per owner and in total (the reversal and the item have equal parts; the year's Werbungskosten fall by exactly what `capitalized` gains); unrelated `WEG_HAUSGELD` entries unchanged; a credit line; `NEEDS_REVIEW` (`PARTIAL`); `ASSESSMENT_CHANGE_175_AO` on ended years only (2028 read on 2028-12-31 gets none, on 2029-01-01 it does), with both directions; a two-owner case (`"1/2"`, `"1/2"`) whose parts of reversal and item are equal per owner.
- **Domain (AfA):** 666.40 in 2027, 725.90 in 2028 and 2029 for the test case; the July owner (11.90, then 23.80); the late-billed line (start 2028, reversal 2029, `CAPITALIZED_YEAR_DIFFERS`); the item never a separate asset's link.
- **The line keeps counting** (rule item 1, "The source carries the link"): after L1 is classified `CAPITALIZED` with the link, the check still sums it (30,500.00, `ABOVE_THRESHOLD`, "15.25"); a partially treated cost line (open question 5) counts as a partially treated split does.
- **Classification:** the order of checks of item 3 with each refusal (`CAPITALIZED` without the link, not itemised, outside or across the window, without performance); `itemized: true` without a source reference (`422 ITEMIZED_EVIDENCE_REQUIRED`); supersede from `DEDUCTIBLE` to `CAPITALIZED` and back.
- **Repository and schema (PostgreSQL):** a partially treated cost-line classification through the commit (the deferred parts trigger accepts the parts summing to the line's `unit_share` and refuses a wrong sum: the counter-check); the widened `tax_classification_cost_line_fit` and the new column, each with a counter-check past the repository (a raw `CAPITALIZED` row without the link refused, with it accepted; `itemized` on `NOT_RELEVANT` refused); 0052's widened CHECK; `down` refusing with a capitalised or itemised cost-line row, or a recorded component naming a cost line; reads writing nothing; Realm isolation.
- **Pins:** `frozen-rules.test.ts` (item 17), `registry.test.ts`, the `/tax-rules` golden entry.
- **End to end** (`tax-anschaffungsnahe-hausgeld.e2e.test.ts` or a new file): the test case through the HTTP API in both directions, the views of 2027–2029 and the AfA read; ACC7 and ACC8 green unchanged.

#### Mutations (each alone must turn a test red)

1. The basis taken net (`netAmount`) instead of the gross `unitShare` (725.90 becomes 716.40 = 666.40 + 50.00).
2. The 15 % comparison taken gross (L1 as 2,975.00: the boundary case 30,000.00 net turns above).
3. The reversal placed in the year of `performance.until` instead of the statement's `periodFrom` year (the late-billed edge case).
4. The AfA of a capitalised line started in the reversal year instead of the year of its performance.
5. `notBeforeOwnerStart` ignored for a cost-line item (the July owner from January: 23.80 instead of 11.90).
6. Only the exceeding amount, or only the last source, suggested (D1).
7. A collective line suggested or accepted as `CAPITALIZED` (`itemized` ignored).
8. `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` cleared by the suggestion alone (the check final with L1 still `DEDUCTIBLE`).
9. The reversal without the item, or the item without the reversal (the share deducted twice or lost).
10. A second reversal of the same line in another year (D1: once).
11. `ASSESSMENT_CHANGE_175_AO` on a year not ended, or missing in direction 2.
12. The threshold compared with `>=` (30,000.00 above).
13. The rule's `aboveThreshold` read from a constant.
14. The cost-line source's `anschaffungsnaheAcquisitionId` set back to `null` (L1 drops out of the sum once capitalised: 28,000.00, not above).
15. The parts trigger without the cost line's amount (a partially treated cost line refused at commit).

#### Migration

Migration 0083 (`0083_hausgeld_cost_line_capitalized`, the next free number at implementation, #535): `tax_classification` gains `cost_line_itemized` (`boolean NOT NULL DEFAULT false`); `tax_classification_cost_line_fit` admits `('MAINTENANCE', 'CAPITALIZED')` with `anschaffungsnahe_acquisition_id` and `treatment_rule_code` `DE_ANSCHAFFUNGSNAHE` set and `cost_line_itemized` true, and `cost_line_itemized` only with `MAINTENANCE`; it no longer demands `NOT partial_treatment` for that pair (open question 5; 0062's `tax_classification_partial_treatment` keeps its conditions: only `CAPITALIZED`, with the link), while `DEDUCTIBLE` and `NOT_RELEVANT` cost lines stay without a partial treatment; 0062's deferred trigger `tax_classification_treatment_parts()` takes the source amount of a cost line from `abs(weg_cost_line_unit_share)`, beside the split, the withdrawal and the use, so the parts of a partially treated cost line must sum to the printed share as for any other source (VC-X-38 Part 2's rules); 0052's `source_type` CHECK of a recorded component gains `WEG_STATEMENT_COST_LINE` (0051's link CHECK unchanged). `down` refuses while a cost-line classification is `CAPITALIZED`, itemised or partially treated, or a recorded component names a cost line; else it restores 0068's and 0052's constraints and 0062's trigger function verbatim.

#### Release note

With the code pull request (CHANGELOG, Changed): above 15 %, a judged and itemised maintenance line of a WEG statement can be capitalised on the anschaffungsnahe check; its gross share then leaves the Hausgeld deducted in the statement's year and enters the building's AfA from the year of the work. Years already ended show `ASSESSMENT_CHANGE_175_AO`. Recording stays disabled.

#### Open questions (decided 2026-12-20; the proposals as written)

1. **Who moves the figures.** **Proposal:** a person's classification `CAPITALIZED` of the line on the check (items 1–3), as for every other source (§59B "Never automatically from the 15 % check"); the check suggests and holds itself not final until it is followed (item 5). **Alternative:** the reversal and the item derived on read from the check's outcome alone, without a classification; the figures then move by themselves when a statement or a source arrives, which breaks §58B's „the check stores nothing and changes no figure“ and needs a change flag of its own (§58E).
2. **The reversal year** (D2: „Zahlungsjahr des Hausgelds“). DE knows the payments of the Hausgeld (advances, and the settlement payment that names its statement, §51), not which payment paid which line. **Proposal:** the year of the statement's `periodFrom` (item 7): the advances of the financial year paid the WEG's costs; a WEG whose financial year is not the calendar year takes the year of `periodFrom` too. **Alternatives:** (a) the share split between the advances' year and the year of the settlement payment, in the ratio of §51's comparison (closer to the payments, needs the comparison per line and a rounding rule; a year without the settlement payment booked is then not computable); (b) the year of the settlement payment (wrong whenever the advances covered the costs).
3. **The owners of the reversal and the item.** **Proposal:** §58C's per-item parts on the line's `date` (the statement period's end, as the check's entry shows it), the same parts for the reversal and the item. **Alternative:** the owners on `performance.until`; with an owner change within the financial year the reversal could then fall on an owner who paid no Hausgeld for it.
4. **How DE knows a line is itemised** (D3). **Proposal:** the explicit fact `itemized` with a source reference (item 2), default `false`, so a line judged before VC-X-56 is not itemised. **Alternatives:** (a) a line with `performance` and a source reference counts as itemised (no new field; a collective line with a period would pass); (b) no fact: a person's `CAPITALIZED` implies it (D3's `HAUSGELD_LINE_NOT_ITEMIZED` could then never be raised).
5. **A line across the window's end.** **Proposal:** allow `partialTreatment` on a cost line with VC-X-38 Part 2's rules (the evidenced part up to W `CAPITALIZED` on the check, the rest `DEDUCTIBLE`; the reversal and the item take the gross part, half-up as there); without the point at W it stays `cause` `STRADDLES_WINDOW`. **Alternative:** never capitalised; such a line holds `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` for good and the advisor decides outside DE.
6. **The distribution key** (D3: „nach gültigem Verteilungsschlüssel (§ 16 Abs. 2 WEG)“). **Proposal:** the printed `unitShare` (M4, BR-WEG-006); where the line carries `LINE_SHARE_DIFFERS` (§50), the capitalised item carries it as an **open** flag (the year not final), since D3 asks for the valid key and the printed share and the key then disagree. **Alternative:** informative, as on the statement today; the printed share stands without a further look.
7. **`ASSESSMENT_CHANGE_175_AO`: which years, which level.** **Proposal:** informative, on the ended years of item 15, both directions. **Alternatives:** (a) open, counted in `review.open` (the year not final) until acknowledged through §58E; (b) on every affected year, ended or not.
8. **A reversal larger than the Hausgeld deducted in its year** (no payments recorded, or the share paid later). **Proposal:** the reversal stands, and the year carries the open flag `HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED` (`details: { ownerPartyId, deducted, reversed }`), so `WEG_HAUSGELD` is never silently negative. **Alternative:** no flag; the line may turn negative.
9. **A statement superseded after a line was capitalised.** **Proposal:** as §58B for withdrawals: the superseded statement's line stops counting (its reversal and item drop out on the next read), the successor's line starts unjudged (M11, `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`) and is flagged `PREDECESSOR_CLASSIFIED` while the predecessor's line had a current classification; nothing moves silently. **Alternative:** the capitalisation is carried to the successor's line with the same `position`, `account` and `unitShare`.
10. **The same work twice** (a reserve withdrawal or a split and a cost line for one measure). **Proposal:** no new detection; „only once“ holds per source, and the person judges the duplicate `NOT_RELEVANT`; a sentence in the classification help. **Alternative:** `WEG_SPENDING_POSSIBLY_TWICE` extended to a cost line and a withdrawal of the same statement with the same amount and overlapping performance (informative).
11. **The rule version.** **Proposal:** `DE_ANSCHAFFUNGSNAHE@1` in place, pin updated explicitly (item 17); the Phase-7 freeze point is not reached. **Alternative:** `DE_ANSCHAFFUNGSNAHE@2` from a date; checks before that date keep today's manual review.
12. **The pre-warning's text** (D4: „Text angleichen“). **Proposal:** the `note` of item 16; the cockpit's German text in `ui-guide.md` follows with the code. **Alternative:** keep the `note` and add only „including the share paid from the Hausgeld“.
13. **`beratungsfragen.md` §4, „Anschaffungsnaher Anteil im Hausgeld“.** **Proposal:** marked answered in the pull request that records the owner's decision on this amendment („beantwortet durch die Steuerrecherche vom 18.12.2026, D1–D4; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18“); „umgesetzt mit VC-X-56“ added by the code pull request. **Alternative:** left as it is until the code is merged.
14. **The release stage** (§60A). **Proposal:** no new criterion: such an item is a building's capitalised item (`CAPITALIZED_ITEM`, stage 2), and a WEG member in the window is stage 2 anyway (A1). **Alternative:** a criterion of its own at stage 3 until a real statement has been walked through.

---


#### Decided (Entscheidung des Projektinhabers, 2026-12-20): open questions 1–14

The owner's words, verbatim (chat, 2026-12-20):

> „#529: Alle 14 wie vorgeschlagen. Zwei Zusätze zum Eintragen:
> * Zu 11: Der Fundstellen-PR (BMF 26.01.2026 in `DE_ANSCHAFFUNGSNAHE@1`) bewegt denselben Hash. Wer zuerst merged, der andere rebased und setzt den Pin erneut; beide Pins mit Kommentar „Hash davor“.
> * Zu 6: Der offene Hinweis am Posten macht das Jahr nicht final, solange gedruckter Anteil und Schlüssel auseinandergehen. Das soll im Text so stehen.
>
> Go zum Merge von #529 nach „Gut zum Merge“ der Review-Session auf dem Stand mit den Antworten und grüner CI; der Code-PR darf parallel beginnen.“

So every question is decided **as proposed**:

1. **Who moves the figures:** a person's classification `CAPITALIZED` of the line on the check; the check only suggests and stays not final until the suggestion is followed.
2. **The reversal year:** the year of the statement's `periodFrom`, also when the financial year is not the calendar year.
3. **The owners of the reversal and the item:** §58C's per-item parts on the line's `date`, the same parts for both.
4. **Itemised:** the explicit fact `itemized` with a source reference, default `false`.
5. **A line across the window's end:** `partialTreatment` allowed on a cost line, with VC-X-38 Part 2's rules.
6. **The distribution key:** the printed `unitShare`; `LINE_SHARE_DIFFERS` becomes an **open** flag on the capitalised item. **Addition (the owner's wording above):** the open flag keeps the year **not final** for as long as the printed share and the key disagree; it goes once they agree (a corrected statement, or a line without `LINE_SHARE_DIFFERS`), never by a note alone.
7. **`ASSESSMENT_CHANGE_175_AO`:** informative, on ended years only, in both directions.
8. **A reversal larger than the Hausgeld deducted in that year:** the reversal stands, with the open year flag `HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED`.
9. **A statement superseded after the capitalisation:** as §58B for withdrawals; the successor's line starts unjudged with `PREDECESSOR_CLASSIFIED`.
10. **The same work twice:** no new detection; the person judges the duplicate `NOT_RELEVANT`; a sentence in the classification help.
11. **The rule version:** `DE_ANSCHAFFUNGSNAHE@1` changed in place, the pin updated explicitly in the code pull request (item 17). **Addition (the owner's wording above):** the Fundstellen change (BMF 26.01.2026 in `DE_ANSCHAFFUNGSNAHE@1`) moves the same hash. Whichever of the two merges first, the other takes `main` and sets the pin again; each pin change carries the comment with the hash before it („Hash davor“). As it stands, the Fundstellen change is merged (#525, 2026-12-18; pin `cc6c1494…f2c2`), so the VC-X-56 code pull request sets the pin from `cc6c1494…f2c2`, with that hash in its comment.
12. **The pre-warning text:** the aligned `note` of item 16.
13. **`beratungsfragen.md` §4:** marked answered in this pull request; „umgesetzt mit VC-X-56“ is added by the code pull request.
14. **The release stage:** no new criterion; the item counts as `CAPITALIZED_ITEM`, stage 2.

The code pull request may start in parallel with this one (the owner's go above); the migration takes the next free number at implementation.

### As implemented (VC-X-56)

1. **Migration `0083_hausgeld_cost_line_capitalized`** as specified under "Migration": `tax_classification.cost_line_itemized` (`boolean NOT NULL DEFAULT false`, frozen by 0069's `tax_classification_weg_source_fixed`, extended); `tax_classification_cost_line_fit` replaced by three allowed pairs (`MAINTENANCE`/`DEDUCTIBLE` and `NOT_RELEVANT` without link, partial treatment or second rule; `MAINTENANCE`/`CAPITALIZED` only itemised, with `anschaffungsnahe_acquisition_id` and `treatment_rule_code` `DE_ANSCHAFFUNGSNAHE`), `cost_line_itemized` only on a `MAINTENANCE` cost line; 0062's `tax_classification_treatment_parts()` takes `abs(weg_cost_line_unit_share)`; 0052's component `source_type` CHECK gains `WEG_STATEMENT_COST_LINE`. `down` refuses while a cost line is `CAPITALIZED`, itemised or partially treated, or a recorded component names a cost line; else it restores 0068's fit, 0062's function, 0069's guard and 0052's CHECK verbatim and drops the column. No stored row changes; no backfill.
2. **The rule** (item 17): `DE_ANSCHAFFUNGSNAHE@1` changed in place as specified; the pin in `frozen-rules.test.ts` moves from `cc6c1494…f2c2` (the comment names it, „Hash davor“) to `0152f9a9…5c47`; a counter-check moves the hash with each value of `aboveThreshold` and with the new line, and recomputes `cc6c1494…f2c2` without them; the earlier counter-checks recompute their pins through the same layer. `registry.test.ts` and the `/tax-rules` entry of `before-vc-x-61.json` follow (that entry alone rewritten).
3. **API** (item 2, item 3): the body field `itemized` (boolean, optional; only `true` is passed on). `400`: `itemized` `NOT_ALLOWED` on any other source type, `NOT_ALLOWED_WITH_TAX_CATEGORY` on a cost line not `MAINTENANCE`; `MAINTENANCE`/`CAPITALIZED` on a cost line without `anschaffungsnaheAcquisitionId` is `REQUIRED` (before: `NOT_ALLOWED_WITH_TREATMENT` at `treatment`); `anschaffungsnaheAcquisitionId` and `partialTreatment` follow the general rules of §58B and §59F instead of the cost line's list. The DTO's `costLine` is `{ unitShare, itemized }`. New `422 ITEMIZED_EVIDENCE_REQUIRED` (`itemized: true` without a source reference). `schema-fields-before-vc-x-66.json` rewritten the whole-file way; it differs only in `POST /tax-classifications` (`itemized` among `paths`, its request count and hash).
4. **The create's order** (item 3): the line and treatment of the rule (`TREATMENT_NOT_ALLOWED`, also for `CAPITALIZED` without the link past the API), then `ITEMIZED_EVIDENCE_REQUIRED`, then §58B's checks with the Acquisition only for `CAPITALIZED` (net amount, `ACQUISITION_NOT_FOUND`, `ANSCHAFFUNGSNAHE_NOT_APPLICABLE` with its reasons, `PERFORMANCE_REQUIRED` among them), then `HAUSGELD_LINE_NOT_ITEMIZED` (after every reason a split has), then `supersedes`. A `DEDUCTIBLE` line may be stated itemised as well (the fact, no treatment). The audit's metadata carries `costLineItemized: true` only when itemised.
5. **The check** (items 4–6): `costLineSuggested` (rule capitalises, line itemised, performed wholly in the window); `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH` lists the summed lines not capitalised on this Acquisition, each with `cause` in the order `NOT_ITEMIZED`, `STRADDLES_WINDOW`, `NOT_CLASSIFIED`; the reason `HAUSGELD_LINE_NOT_ITEMIZED` follows `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD`. A cost line `CAPITALIZED` on another Acquisition is that check's and is skipped here (§58B „only once“). A suggested line's year (its statement's `periodFrom`) is among `affectedYears`. A rule version with `"NO_SUGGESTION_MANUAL_REVIEW"` keeps VC-X-27's result (no suggestion, no `cause`, no new reason).
6. **`PREDECESSOR_CLASSIFIED`** (open question 9): on the check's unjudged line (`WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED.details.lines[].flags`) while the line at the same `position` of the statement it supersedes has a current classification. **Detail chosen here:** the specification says the line is „flagged“ without naming the place; the unjudged line's entry is the only place a successor's unjudged line appears. The owner agreed to this place on 2026-12-20 („Punkt 3 … einverstanden“, Entscheidung des Projektinhabers, 2026-12-20); the same decision keeps ACC8's informative `ASSESSMENT_CHANGE_175_AO` (item 10) without a change of the specification.
7. **The view** (items 7–10, 15): `costLineItems` derives per line, in the year of its statement's `periodFrom`, a reversal on `WERBUNGSKOSTEN`/`WEG_HAUSGELD` (flag `HAUSGELD_SHARE_CAPITALIZED`, informative) and the item in `capitalized`, with equal and opposite parts on the line's `date` (`periodUntil`); a partially treated line reverses and itemises only its `CAPITALIZED` part. `HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED` is an open year flag, one per owner key (`ownerPartyId` `null` for `NOT_OWNED`); `LINE_SHARE_DIFFERS` an open item flag; `ASSESSMENT_CHANGE_175_AO` one informative year flag per Acquisition on an ended year. Derived on read from `tax-cost-line-capitalized.ts`; nothing is stored. A cost-line item names its `sourcePosition`.
8. **AfA** (items 11–14): the capitalised line is a fourth source type of Depreciation's items (`CapitalizedSource`, `ITEM_SOURCE_TYPES`); never a separate asset's link (`LINKABLE_SOURCE_TYPES`; `POST /depreciation-assets` answers `400 NOT_ALLOWED` at `items.N.sourceType`). The start, the owner's start and `CAPITALIZED_YEAR_DIFFERS` are §59F's, unchanged.
9. **The pre-warning's `note`** (item 16) as specified.
10. **Deviation — ACC8 updated explicitly:** the specification expected ACC8 unchanged, but item 15 applies to ACC8's example 2: its check is above with the repair suggested `CAPITALIZED`, and 2027 has ended on the read date, so the 2027 view gains the informative `ASSESSMENT_CHANGE_175_AO` (`tax-year-afa.e2e.test.ts`, updated with a comment). No figure, no `final` and no open count moves. ACC7 is unchanged.
11. **Tests:** `anschaffungsnahe-hausgeld-capitalized.test.ts` (the check), `hausgeld-capitalized.test.ts` (the view's pair, the two year flags, two owners, the July owner, a credit line, a partial treatment), `cost-line-classification.test.ts` (the order), `infrastructure/postgres/tax-hausgeld-capitalized.test.ts` (repository, the fit with counter-checks, the parts trigger, `down` and `up`), `tax-hausgeld-capitalized.e2e.test.ts` (the test case through the API in both directions with the „Rückabwicklung“; the July owner 11.90/23.80; the line billed a year late with `CAPITALIZED_YEAR_DIFFERS`; a statement superseded over HTTP after a capitalisation, open question 9, for which the ACC8 harness gains the statements' create and confirm), `hausgeld-capitalized-review.test.ts` (open question 6's addition: `LINE_SHARE_DIFFERS` keeps the built year not final, with its counter-check; open question 5: a partially treated line reaches Depreciation with its capitalised part, its period and points up to W, with its counter-check); updated explicitly: `anschaffungsnahe-hausgeld.test.ts` (b) and its e2e, `anschaffungsnahe-pre-warning.test.ts`, `frozen-rules.test.ts`, `registry.test.ts`, the down chains of 0067's and 0070's tests. **Mutations 1–15** each applied alone turned a test red (7, 11 in two variants); after the review of 5cb3886 also removing `LINE_SHARE_DIFFERS` from the open item flags, dropping the statement's `CONFIRMED` filter of the capitalised lines' read, and dropping the parts from the line's meaning.
12. **The German texts** of the new flags, of `LINE_SHARE_DIFFERS`, `PREDECESSOR_CLASSIFIED` and of the aligned pre-warning are in `docs/development/ui-guide.md` §6.11, with the owner's go of 2026-12-20, in a separate docs pull request; the cockpit shows no anschaffungsnahe check today.

---

# 58Y. Three Informative Hints from the Tax Research of 2026-12-13 (VC-X-99 P1, P4, P9, implemented: no migration)

**Status:** **implemented** ("As implemented (VC-X-99)" at the end of this section): open questions 1–9 decided by the owner on 2026-12-14, all as proposed, with notes on 4 and 9 and the go for ui-guide §6.8 (question 8) (Entscheidung des Projektinhabers, 2026-12-14; "Decided" at the end of this section). Question 9's note is worked into Part C rules 2 and 4 (an exact tie is never matched silently). Backlog VC-X-99, the part „P1-Anzeige, P4 und P9“ of the owner's decision of 2026-12-13 (Entscheidung des Projektinhabers, 2026-12-13; quoted below). **No figure changes**, no rule version, no pinned hash, no migration: three hints, each informative, each derived on read. Productive AfA recording stays disabled; nothing here touches it.

**What it amends:**

- **Part A (P1):** §58T "Where the warning appears" (the allocation's response): the `comparison` object gains three derived display fields, and `ALLOCATION_DEVIATES_FROM_COMPARISON`'s `details` gain one.
- **Part B (P4):** §58B's check DTO (`flags` of an `AnschaffungsnaheCheck`): one new informative check flag.
- **Part C (P9):** §41.6's `GET /loans/{loanId}/payments?year=`: one new response object `instalments`, and the cockpit's tab „Zahlungen“ (`docs/development/ui-guide.md` §6.8) one hint line, **only with the owner's go for the ui-guide text** (question 8).

**Unchanged guarantees:**

- **Every figure:** the AfA basis, the anschaffungsnahe check's `status`, `final`, `threshold`, `percentOfBasis`, suggestions and affected years; the payments' `interest`, `principal`, `payments` and `items`; the tax-year view's sums, `review.open`, `review.info` and `final`.
- **Every rule version and pinned hash:** `DE_LAND_BUILDING_PLAUSIBILITY@1` stays at 10 percentage points (`landShareDeviation: "0.10"`) and decides conspicuousness exactly as today; `DE_ANSCHAFFUNGSNAHE@1` keeps its 15 % and its hash; `DE_CASH_TIMING@1` and the plan's rules are untouched. `infrastructure/hashing/frozen-rules.test.ts` does not change.
- **No new warning level:** no hint of this section is `OPEN`, none counts in `review.open`, none makes a year or a check not final, none is a year flag of §58C.
- Realm isolation, idempotency, the refusal orders of §27.3, §58B and §41.6, and every existing field of the three responses (additive only).

**Why one section, after §58X:** the owner decided the three as „ein gemeinsamer kleiner Spec-PR“. Its number is the next free letter: verified on main 284bc12 and on every remote branch, §58X is the last §58 letter, and no branch carries a §58Y; no pull request is open.

### The decided basis (verbatim)

`docs/germany/recherche-2026-12-13.md` §3a, the owner in chat (Entscheidung des Projektinhabers, 2026-12-13), the three parts this section specifies:

> • P1 Warnschwelle: @1 bleibt bei 10 Prozentpunkten, bis die Kanzlei auf §2 antwortet. Jetzt schon: die relative Abweichung des Bodenwerts informativ daneben anzeigen, ohne neue Warnung, dazu die Richtung („Bodenanteil niedriger/höher als Vergleich“). Die Umstellung der Kennzahl selbst kommt mit der Antwort, in @1, solange Stufe 1 nicht freigeschaltet ist. Hinweis für den Spec-Punkt: Der Befund ruht auf der FG-Düsseldorf-Zahl (19,3 % oder 21,2 %, Abschnitt 5); die relative Anzeige ist davon unabhängig, die Schwelle nicht.

> • P4 Vorwarnstufe: ja, informativ ab 12 % der Vergleichsbasis, mit einem Satz zu § 175 AO; keine Zahl ändert sich, eigener kleiner Spec-Punkt.

> • P9 Zinsraten: ja, informative Plausibilitätsprüfung der Ratenzahl je Jahr plus die genannten Prüffälle, als Spec-Punkt bei den Darlehen.

> Reihenfolge: P1-Anzeige, P4 und P9 als ein gemeinsamer kleiner Spec-PR nach Schritt 4; alles andere wartet auf die Kanzlei. Die produktive AfA-Erfassung bleibt deaktiviert.

The research behind them (no professional confirmation; research stays research): P1 R-A1, P4 R-B2, P9 R-D1 of the same document, §2. "Step 4" is way C's step 4 (VC-X-100, §37.12), merged with #493.

### As the code stands (main 284bc12; paths relative to `services/de-backend/src/`)

- **P1:** `domains/acquisition/allocation-plausibility.ts` (`plausibilityFlags`): with `land`/`total` the allocation's and `cLand`/`cSum` the comparison's values in cents, conspicuous iff `|cLand·total − land·cSum|·t.d ≥ t.n·total·cSum`; `difference = cLand·total − land·cSum`; `direction` `LAND_SHARE_LOWER` when `difference > 0`, else `LAND_SHARE_HIGHER`; `details.deviation = fourPlaces(difference, total·cSum)` (half-even, four places) is the deviation in **share points**, `cL − aL`. No flag and no figure when the split is within the threshold: the response then shows `landShare` and `comparison.landShare`, and nothing says by how much, or in which direction, they differ. Nothing computes a relative deviation.
- **P4:** `domains/taxation/anschaffungsnahe.ts`: above iff `sum·n·100 > basis·percent·d` (`aboveOf`, `thresholdPercent` 15 from `DE_ANSCHAFFUNGSNAHE@1`, `domains/taxation/rules/de-anschaffungsnahe.ts`); the check's `flags` (`CheckFlag`: `NOT_FINAL`, `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`, `WEG_STATEMENT_MISSING`, `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH`, `PARTIAL_ACQUISITION`, `TRANSFER_DATE_MISSING`); `percentOfBasis` and `percentOfBasisUpper` for display. A check at 14.9 % reads `NOT_ABOVE_THRESHOLD` like one at 2 %, and nothing says that a later cost inside the window can still move it above, nor that a year already assessed then changes (§ 175 Abs. 1 Satz 1 Nr. 2 AO). Check flags never enter `review` (only the year flag `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` and the sources' item flags do, `domains/taxation/tax-year-review.ts`).
- **P9:** `domains/financing/debt.ts` (`paymentsInYear`): the counted `LOAN_INTEREST`/`LOAN_PRINCIPAL` splits by **booking date** in the year; `payments` = the number of distinct Transactions. The plan (`domains/financing/terms.ts`, `walkSchedule`; §58O: `paymentIntervalMonths` ∈ {1, 3, 6, 12}) is not compared with it. `nearestEntry` (`domains/financing/payment-proposal.ts`: the entry nearest to a day, the earlier on a tie) already matches one booking to one plan entry for the payment proposal. A quarterly Loan with three or five interest debits in a calendar year (one missed, or one debited on 2 January for 31 December) reads like any other year.

### Part A (P1): the relative deviation of the land value, shown beside the percentage points

1. **Where:** every `comparison` object of the allocation's response (§27.3, `POST` and both lists, and the export of §58S, which renders the same DTO) gains, derived on read:
   - `deviation`: `cL − aL` in share points, four places half-even, signed, as the flag's `details.deviation` (now shown also when the split is within the threshold);
   - `relativeDeviation`: `(cL − aL) / cL` = `difference / (cLand · total)`, four places half-even, signed like `deviation` (positive: the allocation's land share is lower than the comparison's); `null` when `cLand = 0` (no comparison land value to be relative to);
   - `direction`: `LAND_SHARE_LOWER` | `LAND_SHARE_HIGHER` | `null` (exactly equal, `difference = 0`). **Unlike the flag**, which never needs `null` because it is raised only for a non-zero deviation.
2. **The flag:** `ALLOCATION_DEVIATES_FROM_COMPARISON`'s `details` gain `relativeDeviation` (the same value). Its raising, its level and every other field stay as §58T rule 4 says: **the decision still reads only the share points against `landShareDeviation` 0.10.**
3. **What it is relative to:** the comparison's land share at the allocation's total, i.e. „the land value the contract would carry at the comparison's ratio“. That is the measure the courts read (the research's R-A1: the relative deviation of the contractual land value from the comparison land value), and it needs no new input: the comparison's values never need to sum to the price (§58T rule 1).
4. **Display text (for the cockpit, once a screen shows allocations; none does today):** „Bodenanteil 10,00 % laut Vertrag, 30,00 % laut Vergleich: 20,00 Prozentpunkte, relativ 66,67 % niedriger als Vergleich.“ The direction words are the owner's („Bodenanteil niedriger/höher als Vergleich“). No screen exists yet, so this PR's code part changes only the API (question 6).
5. **Edge cases:** `landAmount = 0` (Erbbaurecht): `relativeDeviation = 1.0000`, `LAND_SHARE_LOWER`. `cLand = 0` and `land > 0`: `relativeDeviation` `null`, `direction` `LAND_SHARE_HIGHER`, `deviation` negative. Both zero: `deviation` `0.0000`, `relativeDeviation` `null`, `direction` `null`. A deviation above 100 % relative (`aL > 2·cL`): shown as it is (e.g. `-1.5000`), never capped. A superseded allocation in the history shows its own figures, as its flags.
6. **Examples:**
   - total 300,000.00, land 30,000.00 (aL 0.1000); comparison land 90,000.00, building 210,000.00 (cL 0.3000): `deviation 0.2000`, `relativeDeviation 0.6667`, `LAND_SHARE_LOWER`; the flag is raised (20 points ≥ 10).
   - The FG Düsseldorf case as the research recomputes it (aL 0.3270, cL 0.4050, same total): `deviation 0.0780`, `relativeDeviation 0.1926`, `LAND_SHARE_LOWER`; **no flag** (7.8 points < 10). The relative figure is shown; whether 19.3 % or 21.2 % is the court's own reference figure does not touch the display (the owner's note: „die relative Anzeige ist davon unabhängig, die Schwelle nicht“). Only the future switch of the metric waits on it (§2 of `beratungsfragen.md`).
   - aL 0.1000, cL 0.1900: `deviation 0.0900`, `relativeDeviation 0.4737`; no flag.

### Part B (P4): a pre-warning from 12 % and the sentence on § 175 AO

1. **The flag:** a new check flag **`ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD`** in the check's `flags` (§58B's DTO; the tax-year view lists the check with its flags as today). Informative by construction: check flags never enter `review` and never make the year or the check not final (above). It is never an item flag and never a year flag.
2. **When:** the check has a basis (`basisAmount` not `null`; so never with `NO_ALLOCATION`, `ALLOCATION_NOT_CONFIRMED`, `NO_BUILDING` or `ACQUISITION_NOT_CONFIRMED`, where the code takes the basis as 0 and the comparison would always hold), its upper bound does **not** lie above 15 % of the lower basis, i.e. `status` is `NOT_ABOVE_THRESHOLD`, or `NOT_COMPUTABLE` **only** with `SOURCES_OUTSIDE_SEARCH_RANGE` (the one reason reached with the upper bound not above, `anschaffungsnahe.ts`); **every other reason is left out**: `TRANSFER_DATE_MISSING`, `NO_APPLICABLE_RULE`, the cost reasons without a basis, and `PERFORMANCE_IN_WINDOW_UNKNOWN` and `ACQUISITION_COST_UNCLASSIFIED`, where the upper bound already lies above 15 % of the lower basis, so the threshold may be crossed already and „approaching“ with a remainder would mislead (the check's own `NOT_COMPUTABLE` says it); and the **upper** bound of the attributable sum reaches the pre-warning share of the **lower** bound of the basis: `sumUpper · n · 100 ≥ basis · 12 · d` (in cents, without a division, as `aboveOf`; `basis` = `basisAmount`, the lower bound of §59D). So a check whose sum is unclear by its dates (§59F) warns as soon as it may lie at 12 % or more. Exactly 12 % warns („ab 12 %“); exactly 15 % does not exceed the threshold and therefore warns too.
3. **Details:** `{ acquisitionId, preWarningPercent: 12, thresholdPercent, percentOfBasis, percentOfBasisUpper, remainingToThreshold, windowUntil, note }`:
   - `remainingToThreshold`: `floor(threshold) − attributableAmountUpper`, never below 0.00 (Money): the exact `threshold` (up to four places) **rounded down** to the cent, so the remainder is never too large, minus the **upper** bound of the attributable sum (the cautious figure, the same the flag is raised by): what may still be spent net in the window before the costs become Herstellungskosten. Example: basis 200,000.03, threshold 30,000.0045 → 30,000.00;
   - `percentOfBasis`, `percentOfBasisUpper`: as the check's own (`null` while the check is not computable);
   - `windowUntil`: the window's last day (`window.until`; always present, since rule 2 leaves out `TRANSFER_DATE_MISSING`);
   - `note` (English, fixed text; the cockpit's German text is question 8): „Above 15 % within the window, the maintenance costs of the years already assessed become acquisition-related production costs; those assessments are changed under § 175 Abs. 1 Satz 1 Nr. 2 AO (rückwirkendes Ereignis).“ **VC-X-56 (implemented 2026-12-20, #535, migration 0083):** the text is aligned to D4 of the tax research of 2026-12-18 (§58M "Amendment: the Hausgeld maintenance share above 15 %", item 16, open question 12).
4. **Where the 12 comes from:** a constant of the taxation domain (`ANSCHAFFUNGSNAHE_PRE_WARNING_PERCENT = 12`), not a parameter of `DE_ANSCHAFFUNGSNAHE@1`: it decides no figure, and the rule's hash stays (question 4).
5. **Edge cases:** a partial acquisition (`n/d < 1`) compares the attributable part, as the check does. With unclassified acquisition costs (§59D) the lower basis bound is used, so the pre-warning comes at the earliest. A check without a basis, or `NOT_COMPUTABLE` for a reason other than `SOURCES_OUTSIDE_SEARCH_RANGE`, never shows the flag (rule 2). A check `NOT_ABOVE_THRESHOLD` and `final` (window closed) at 13 % still shows the flag, with `remainingToThreshold` and the note; whether a closed window still needs it is question 5. A cost that brings the check above replaces the pre-warning by the existing `ABOVE_THRESHOLD` outcome, its suggestions and flags; a later void that brings it back below shows the pre-warning again beside `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` on the sources.
6. **Examples** (basis 200,000.00, threshold 30,000.00): sum 23,999.99 (11.99 %): no flag. 24,000.00 (12.00 %): flag, `remainingToThreshold` 6,000.00. 30,000.00 (15.00 %, `NOT_ABOVE_THRESHOLD`): flag, `remainingToThreshold` 0.00. 30,000.01: `ABOVE_THRESHOLD`, no pre-warning. Lower bound 20,000.00 and upper bound 25,000.00 (an undated invoice in the search range, the check `NOT_ABOVE_THRESHOLD` by its upper bound): flag, `percentOfBasis` 10.00, `percentOfBasisUpper` 12.50, `remainingToThreshold` **5,000.00** (from the upper bound, not 10,000.00). The same lower bound with an upper bound of 31,000.00: `NOT_COMPUTABLE` (`PERFORMANCE_IN_WINDOW_UNKNOWN`), no pre-warning. No confirmed allocation (`ALLOCATION_NOT_CONFIRMED`) and a sum of 0.00: no pre-warning.

### Part C (P9): the number of interest instalments per year, at the Loans

1. **Where:** `GET /loans/{loanId}/payments?year=` (§41.6) gains `instalments`, at the Loan level and with `perProperty=true` alike (the count is the Loan's). The tax-year view does not change: the plausibility belongs to the Loan's bookings, and §58L/§58O already flag a recorded interest period that deviates from the plan (question 7).
2. **The match:** every counted `LOAN_INTEREST` split of the Loan is matched to **one plan entry**: the entry nearest to its booking date (as `nearestEntry` of the payment proposal), over the whole plan (every terms period, cut at a closing). **An exact tie** (the booking date at the same number of days from two entries) **is not matched to either** (question 9 as decided: „darf nicht stillschweigend einer zugeschlagen werden“; unlike `nearestEntry`, which takes the earlier): the Transaction is listed in `ambiguous` with both dates and counts in the year of each of them (rule 4). A Transaction with several interest splits counts once. The Transaction counts in the year of **its entry's** `paymentDate`, not of its booking date: a debit on 2 January for the instalment due 31 December counts in the old year, one on 30 December for 1 January in the new. That is the „Fälligkeiten nahe 22.12./10.01.“ case: the 10-day window of `DE_CASH_TIMING@1` lies inside every match of a monthly or longer interval, so the count agrees with the tax year's view of the same debit without reading the rule.
3. **The count:** the year's entries are the plan entries whose `paymentDate` lies in the year **and** either on or before `asOf` (today) or with at least one matched Transaction: a running year compares what is due so far, and an instalment booked ahead of its date (debited 30 December for 31 December, read on 30 December) counts as soon as it is booked. `expected` = the number of the year's entries; `booked` = the year's entries with a match; `missing` = the year's entries without a match (each due on or before `asOf` by construction); `extra` = the Transactions beyond the first on any of the year's entries (two debits for one instalment). A Transaction matched to an entry of another year never counts in this year (rule 2).
4. **The outcome:** `instalments: { status, paymentIntervalMonths, expected, booked, missing: [paymentDate], extra: [{ paymentDate, transactionIds }], ambiguous: [{ transactionId, bookingDate, paymentDates: [earlier, later] }], asOf }` (`ambiguous` lists the ties of rule 2 whose `paymentDates` include one of the year's dates):
   - `AS_PLANNED`: `missing` and `extra` empty;
   - `FEWER_THAN_PLANNED`: `missing` not empty (three quarterly instalments for four);
   - `MORE_THAN_PLANNED`: `extra` not empty (five for four);
   - `FEWER_AND_MORE`: both (one instalment missed and another booked twice), **or `ambiguous` not empty** (the doubt case, question 9 as decided: the user sees both dates and decides; an entry the tie did not match is `missing` once it is due);
   - `NO_SCHEDULE`: the Loan has no plan for the year (no `VALID` terms, or the plan ended before the year); `expected`, `booked` 0, lists empty;
   - `paymentIntervalMonths`: the interval of the terms period of the year's last expected entry (`null` with `NO_SCHEDULE`); `asOf`: the day the count was taken (today, the backend's business date).
   Informative: no `409`, no flag that blocks, no change to `interest`, `principal`, `payments`. A principal-only Transaction counts nowhere (the plausibility is about interest).
5. **Edge cases (the test cases the owner named):**
   - **A period across the year change:** quarterly from 2027-01-31: entries 2027-01-31, 04-30, 07-31, 10-31, 2028-01-31. A debit of 2028-01-31 belongs to 2028; the entry of 2027-10-31 debited 2027-11-02 to 2027; 2027 has four entries → `AS_PLANNED` with four debits.
   - **Due 31 December, debited 2 January:** monthly; the 2027-12-31 instalment booked 2028-01-02 counts in 2027 (nearest entry 2027-12-31, two days, against 2028-01-31). 2027: 12 of 12; 2028 not one too many.
   - **Due 1 January, debited 30 December:** counts in the new year. **Due 22 December, debited 21 December or 10 January**: matched by distance; a debit on 10 January for 22 December (19 days) against an entry of 22 January (12 days) is matched to January; then December is `missing` and January `extra`. As specified this read `FEWER_AND_MORE`; **as implemented** each year counts its own entries, so the old year reads `FEWER_THAN_PLANNED` and the new `MORE_THAN_PLANNED` ("As implemented (VC-X-99)" point 5), the honest reading of an ambiguous booking in two halves. Monthly Loans debited later than half an interval are rare; the hint says „bitte prüfen“, not „falsch“.
   - **Yearly** (12): one entry per year. In a year Y without an entry (the first payment falls in Y+1) `expected` is 0 and the status `AS_PLANNED`, with or without a debit in Y: by rule 2 a debit in Y is matched to the nearest entry, which lies in Y+1, and counts there (with a second debit for that entry it reads `MORE_THAN_PLANNED` in Y+1).
   - **Booked ahead of `asOf`:** monthly, read on 2027-12-30; the 2027-12-31 instalment debited 2027-12-30: 12 expected, 12 booked, `AS_PLANNED`; not debited yet: 11 expected (the entry after `asOf` without a match is not one of the year's entries yet), `AS_PLANNED`.
   - **The first year:** entries before `debtFrom` do not exist (the plan starts at `firstPaymentDate`); a payout year with one quarterly entry expects one.
   - **A terms change in the year** (monthly to quarterly): each entry follows its own period; `expected` sums both; `paymentIntervalMonths` the last one's.
   - **A closing** (§41.7): entries after `closingDate` do not exist; a final debit after the closing is matched to the last entry before it and may read `extra`.
   - **A voided or uncounted split** does not count (as `paymentsInYear`); a Loan `VOID` is still `409 LOAN_NOT_ACTIVE`.
   - **A future year:** `expected 0` (nothing due yet); a past year compares the whole year.
6. **The cockpit (question 8, only with the owner's go for ui-guide §6.8):** under „Zahlungen {Jahr}“, one line when the status is not `AS_PLANNED`/`NO_SCHEDULE`, e.g. „Zinsraten: 3 von 4 laut Plan gebucht (fehlt: 31.10.2027). Bitte prüfen.“ or „Zinsraten: 5 für 4 laut Plan gebucht (doppelt: 31.07.2027). Bitte prüfen.“; no colour of an error, no counter on the overview.

### Effect on existing clients and tests

Additive fields only: `comparison.deviation`, `.relativeDeviation`, `.direction`; the flag detail `relativeDeviation`; one new check flag code; `instalments` on the payments read. Existing tests that compare whole DTOs change: the allocation's response tests (`api/land-building-allocations.test.ts`, the export snapshot of §58S), the check's DTO tests where a fixture lies between 12 % and 15 % (`domains/taxation/anschaffungsnahe-*.test.ts`, the view's), the payments read (`api/loan-debt.test.ts`, the e2e of §41.6), and the cockpit's `LoanPaymentsDto` type and its test fixtures. No golden record of §58X changes (bodies and refusals stay). `yarn api:inventory:check` unchanged (no route).

### Tests the implementation needs

- **A:** a unit test of the three fields per example of Part A rule 6 and each edge case of rule 5; the flag's `relativeDeviation`; a property test (seeded, 500 cases) that the flag's raising is unchanged against today's `plausibilityFlags` for random values (the decision never reads the new field); the response through the API; the export carries the fields.
- **B:** unit tests at 11.99 %, 12.00 %, 15.00 %, 15.00 % + 1 cent; the bounds case of rule 6 with `remainingToThreshold` 5,000.00; the threshold rounded down (30,000.0045 → 30,000.00); no flag for each excluded reason of rule 2 (`NO_ALLOCATION`, `ALLOCATION_NOT_CONFIRMED`, `NO_BUILDING`, `ACQUISITION_NOT_CONFIRMED`, `PERFORMANCE_IN_WINDOW_UNKNOWN`, `ACQUISITION_COST_UNCLASSIFIED`) and the flag with `SOURCES_OUTSIDE_SEARCH_RANGE`; a partial acquisition; `TRANSFER_DATE_MISSING` and `NO_APPLICABLE_RULE` without the flag; a check above whose void brings it back; that the year's `review.open`, `review.info` and `final` are the same with and without the flag (the view test).
- **C:** unit tests of every edge case of Part C rule 5, each with the plan built by `walkSchedule`; the tie rule as decided (a booking exactly between two entries, e.g. monthly 2027-03-31 and 2027-04-30, booked 2027-04-15: matched to neither, listed in `ambiguous` with both dates, `FEWER_AND_MORE`, never `AS_PLANNED`); a Transaction with two interest splits counts once; principal-only counts nowhere; `asOf` cuts a running year, and an instalment booked ahead of `asOf` counts; a yearly Loan's debit in the year before its first entry counts in the next year; through the API at the Loan level and per property (same `instalments`); the cockpit line for each status (with question 8).

### Mutations (each alone must turn a test red)

1. P1: `relativeDeviation` divided by `cSum` instead of `cLand·total` (relative to the comparison's sum). 2. P1: the sign of `relativeDeviation` flipped. 3. P1: `direction` taken from the rounded `deviation` (a tiny difference reads `null`). 4. P1: the flag raised by `relativeDeviation ≥ 0.10` (the decision must not change). 5. P4: `≥ 12` replaced by `> 12`. 6. P4: the lower bound of the sum instead of the upper. 7. P4: the flag raised also when `ABOVE_THRESHOLD`. 8. P4: the flag counted in `review.info` or `review.open`. 9. P9: the booking date's year instead of the entry's. 10. P9: one count per split instead of per Transaction. 11. P9: `asOf` ignored (a running year reads `FEWER_THAN_PLANNED`). 12. P9: a tie matched silently to the earlier entry (as `nearestEntry`), or to the later. 13. P4: the flag raised without a basis (`basisAmount` `null`, taken as 0). 14. P4: the flag raised with `PERFORMANCE_IN_WINDOW_UNKNOWN` or `ACQUISITION_COST_UNCLASSIFIED`. 15. P4: `remainingToThreshold` from the lower bound (`attributableAmount`). 16. P4: the threshold rounded half-up instead of down. 17. P9: an instalment booked ahead of `asOf` left out of the count.

### Migration

None: every value is derived on read.

### Release note

*The land/building allocation now shows, beside the difference in percentage points, the relative deviation of the contractual land value from the comparison's and its direction (informative; the warning still uses 10 percentage points). The anschaffungsnahe check shows an informative pre-warning from 12 % of the building's acquisition cost, with what remains to 15 % and a note on § 175 AO. A Loan's payments of a year show whether the number of interest instalments booked matches the plan (informative). No figure changes.*

### Open questions (for the owner)

1. **P1, the reference of the relative figure.** *Proposal:* relative to the comparison's land share at the allocation's total, `(cL − aL)/cL` (rule 3; the research's measure). *Alternative:* relative to the allocation's own land share, `(cL − aL)/aL`; it reads larger for small land shares (10 % against 19 %: 90 % instead of 47 %) and is undefined for an Erbbaurecht.
2. **P1, the sign.** *Proposal:* signed like the existing `deviation` (positive = land share lower than the comparison), with `direction` beside it; the text shows the amount and the direction word. *Alternative:* unsigned amount and `direction` only; simpler to read, but `deviation` and `relativeDeviation` would then differ in kind.
3. **P1, where.** *Proposal:* on every comparison (also within the threshold) and on the flag. *Alternative:* only on the flag; then nothing shows the relative figure for the FG Düsseldorf case, which is the reason for P1.
4. **P4, where the 12 lives.** *Proposal:* a constant of the domain, not a parameter of `DE_ANSCHAFFUNGSNAHE@1` (no hash moves; it decides nothing). *Alternative:* a parameter `preWarningPercent: 12` in `@1` in place before go-live with the old hash in the comment (tax-rule-change §2), so the number is versioned with the rule; this could be done together with P2's citation change, which moves the same hash anyway.
5. **P4, after the window.** *Proposal:* the flag stays on a check whose window has closed (the user still sees how close it was and that later corrections, e.g. a credit note, can move it). *Alternative:* only while the window is open (`WINDOW_OPEN` among the reasons); after it nothing can be added any more.
6. **P1 and P4, the cockpit.** *Proposal:* API only in the code PR: the cockpit has no screen for the allocation or the anschaffungsnahe check yet; the texts above are noted for that screen. *Alternative:* none sensible before those screens exist.
7. **P9, where.** *Proposal:* the payments read of the Loan (§41.6) only, as decided „bei den Darlehen“. *Alternative:* also as an informative item flag in the tax-year view; it would repeat §58O's `INTEREST_PERIOD_DEVIATES_FROM_SCHEDULE` in part and widen this PR.
8. **P9 (and the P4 note), the German texts in the cockpit; ui-guide §6.8.** *Proposal:* one line under „Zahlungen {Jahr}“ as in Part C rule 6 („Zinsraten: 3 von 4 laut Plan gebucht (fehlt: 31.10.2027). Bitte prüfen.“), neutral, no error colour, nothing on the overview; ui-guide §6.8 gains this one line with the code PR. *Alternative:* a counter on the overview's open tasks (it is informative, so it would be the first informative counter there).
9. **P9, an ambiguous booking near the middle of two entries.** *Proposal:* the nearest entry decides (as the payment proposal), and an ambiguous case reads `FEWER_AND_MORE` with both dates, so the user sees it. *Alternative:* match in order (the n-th debit to the n-th entry of the year); robust against one late debit, but a missed instalment then shifts every later match and reads as the wrong month.

### Decided (Entscheidung des Projektinhabers, 2026-12-14)

The owner in chat, verbatim:

> **Die neun Fragen zu #494: alle wie vorgeschlagen**, mit zwei Anmerkungen:
>
> - **4, wo die 12 steht:** Konstante im Code, kein Parameter von `@1`. Der Wert entscheidet nichts, und die Hash-Bewegung aus P2 hängt an der Prüfung der Randnummern am Original; die beiden Dinge sollen nicht aneinander gekoppelt sein. Wird `@1` wegen P2 ohnehin angefasst, kann die Konstante bei der Gelegenheit als Parameter mitwandern, muss aber nicht.
> - **9, mehrdeutige Buchung:** nächste Rate entscheidet, `FEWER_AND_MORE` mit beiden Daten im Zweifel. Ein Test dafür: eine Buchung genau in der Mitte zweier Raten (gleicher Abstand) darf nicht stillschweigend einer zugeschlagen werden, sondern zeigt den Zweifelsfall.
>
> Zu 8 der Text wie vorgeschlagen, neutral, ohne Fehlerfarbe, nichts auf der Übersicht; ui-guide §6.8 bekommt die eine Zeile mit dem Code-PR, Go dafür erteilt.
>
> Damit: §58Y auf „specified, decided“, Datum 14.12., #494 mergen, sobald die CI grün ist, dann der Code-PR.

Per question: 1, 2, 3, 5, 6 and 7 **as proposed**. 4 **as proposed** (a constant in the code); it may move into `@1` as a parameter if P2 changes `@1` anyway, but need not. 8 **as proposed**, with the go for the one line in ui-guide §6.8 in the code PR. 9 **as proposed, with the owner's addition**: an exact tie is matched to neither entry and shows the doubt case (Part C rules 2 and 4, the test in "Tests the implementation needs", mutation 12).

### As implemented (VC-X-99)

1. **Part A (P1):** `comparisonDeviation(totalAllocableAmount, landAmount, comparison)` in `domains/acquisition/allocation-plausibility.ts` gives `deviation` (cL − aL, 4 places, half-even, as the flag's), `relativeDeviation` (the exact difference over `cLand·total`, 4 places, half-even; `null` when the comparison's land value is 0) and `direction` (from the exact difference, never from the rounded one; `null` when equal). `api/land-building-allocations.ts` spreads it into every `comparison` of the DTO, so the export (§58S) carries it as well. `ALLOCATION_DEVIATES_FROM_COMPARISON`'s `details` gain `relativeDeviation`; whether the flag is raised still reads the share points alone (10).
2. **Part B (P4):** `domains/taxation/anschaffungsnahe-pre-warning.ts` holds `ANSCHAFFUNGSNAHE_PRE_WARNING_PERCENT = 12` as a constant (question 4), `preWarningOf` (rule 2 to rule 5 on plain cents) and `withPreWarning`, which reads the finished check and appends `ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD`. `checkAnschaffungsnahe` returns `withPreWarning({ … })`, so the check's own derivation and `anschaffungsnahe.ts` stay unchanged otherwise (and below the 600-line limit). The condition is `sumUpper·n·100 ≥ basis·12·d` on exact cents, `remainingToThreshold` = ⌊basis·threshold/100⌋ − round-half-up(`sumUpper·n/d`), at least 0. No rule version, no pinned hash moves; the tax-year view does not read check flags, so `review` and `final` are untouched.
3. **Part C (P9):** `domains/financing/instalments.ts`, `instalmentsInYear(entries, periods, splits, year, asOf)`, on the plan of `loanSchedule` (the same as `GET …/schedule`). Each counted `LOAN_INTEREST` Transaction is taken once, at its earliest booking date, and matched to the nearest entry over the whole plan; an exact tie goes to `ambiguous` and is matched to neither. `paymentIntervalMonths` is the terms period of the year's last entry, or of the next entry after the year when the year has none yet. `application/loan-debt.ts` computes it with `asOf` = `businessDayOf(now())`, at the Loan level and per property alike, and `api/loan-debt.ts` answers it after `payments`.
4. **The cockpit:** `webapps/cockpit/src/ui/financing/InstalmentHint.tsx` shows one line in a `text-label` paragraph under „Zahlungen {Jahr}“ (`PaymentsTab.tsx`), only when the status is neither `AS_PLANNED` nor `NO_SCHEDULE`: „Zinsraten: 3 von 4 laut Plan gebucht (fehlt: 31.10.2027). Bitte prüfen.“, with „doppelt: …“ for `extra` and „unklar: <Buchung> zwischen <Rate> und <Rate>“ for `ambiguous`; with an extra or an ambiguous booking it reads „<gebucht> für <erwartet>“. No error colour, no `role="alert"`, nothing on the overview. `BACKEND_PIN` moves to the backend commit of this PR. ui-guide §6.8 gains the one line (question 8, go given).
5. **Deviation from rule 5 (22 December, debited 10 January):** the count is per year, so the case reads `FEWER_THAN_PLANNED` in the old year (December `missing`) and `MORE_THAN_PLANNED` in the new (January `extra`), not one `FEWER_AND_MORE`. Reason: rule 3 counts each year's entries alone, and the December entry belongs to the old year, the January entry to the new; each year's line names its date, so the user sees both halves. The test `instalments.test.ts` pins both years.
6. **Tests:** `domains/acquisition/allocation-deviation.test.ts` (the examples of Part A rule 6, the edge cases of rule 5, the direction from the exact difference, the flag's `relativeDeviation`, a seeded property test of 500 cases that the flag is raised as before), `domains/taxation/anschaffungsnahe-pre-warning.test.ts` (11.99 %, 12.00 %, 15.00 %, 15.00 % + 1 cent, the bounds case through the check with the remainder from the upper bound, the threshold rounded down, each excluded reason, `SOURCES_OUTSIDE_SEARCH_RANGE`, a partial acquisition, no basis, and the tax-year view's `review`, `flags` and acquisitions equal with and without the flag), `domains/financing/instalments.test.ts` (every edge case of rule 5 on `loanSchedule`, the tie, a Transaction with two interest splits, principal only, `asOf` and a booking ahead of it, the yearly Loan), the API and application tests of both reads, the cockpit's `InstalmentHint.test.ts` and `financing-figures.test.tsx` (the line, neutral). Existing whole-DTO tests gained the additive fields; the record tests `query-parameters-unchanged.e2e.test.ts` and `loan-outside-letting-unchanged.e2e.test.ts` remove `instalments` from the payments reads before comparing (and require it there), so their records stay as recorded.
7. **Mutations** (each applied alone, each turned a test red): 1 to 17 of the list above (6 is the same change as 15 and was run once).
8. **Migration:** none.

---

## Amendment of 2026-12-25: the cockpit's area „Steuern“ (VC-X-131, specified: no migration)

**Status:** specified; **decided on 2026-12-26** ("Decided (Entscheidung des Projektinhabers, 2026-12-26)" at the end of this section): questions 1, 2 and 4–12 as proposed, questions 3 and 7 with the owner's deviations, which the rule, the edge cases, the tests and the mutations below follow; the ui-guide passage §6.13 is in `ui-guide.md`. A cockpit specification: the backend of §55–§58C, §58D, §58E and §58M is built; this section says how the cockpit offers it as the area „Steuern“ (ui-guide §3, row „Steuern | Steuerjahressicht pro Objekt und Eigentümer, Klassifikationen, 15 %-Prüfung (Phase 7) | P2, nach den P1-Bereichen; AfA (Phase 8, Routen vorhanden): Einordnung offen, Entscheidung des Projektinhabers“; §6.1 matrix row „Steuerjahressicht, Klassifikationen, 15 %-Prüfung (Phase 7)“; §6.11), **without the AfA parts** (the owner's decision of 2026-12-25, below). Code PR 1 (the choice of a property and a year, the view at both levels read only, the AfA as rule 5, the type export; the menu entry hidden) is implemented (#612; the owner's start go of 2026-12-26, after the merge of #604; below, "As implemented (VC-X-131, code PR 1)"); code PR 2 (classifying and acknowledgements, rules 7 and 8; the menu entry hidden) is implemented (#614; the owner's go of 2026-12-26; below, "As implemented (VC-X-131, code PR 2)"); code PR 3 (the 15 % check, rule 9, with the §6.11 texts, the German words for the kinds of a change, the narrowed Erwerbe test and the menu entry) is implemented (#651; the owner's start go of 2026-12-27, effective with the merge of #647; below, "As implemented (VC-X-131, code PR 3)"). The heading keeps „specified“ so its links stay valid.

**What it adds:** in the cockpit only: the area „Steuern“ with the choice of a property and a year; the tax-year view of §58C at the property level and at the owner level (Einnahmen and Werbungskosten by line with their items, the result with its basis, `capitalized`, `notInView`, `unclassified`, `notAttributed`, the owners' totals with `notOwned`, the year's flags and `review` with `final`, `ruleVersions`); an item's tax meaning with its history of classifications; confirming, advisor-confirming and marking a classification for review, and creating a classification for an item (question 5 bounds its fields); acknowledging an `ATTRIBUTION_INPUT_CHANGED` entry (§58E Part 2) and withdrawing an acknowledgement; the 15 % check of an Acquisition (§58B, §58M) with the texts of ui-guide §6.11. **Unchanged guarantees:** every route, field, status, flag, rule and error answer of §55–§58Y and §59–§60 stays as it is; no route, no field, no migration, no rule version, no change to `DEPRECIATION_RECORDING_ENABLED` or its stage; the browser never computes a tax figure, a `final`, a threshold or a percentage (ui-guide §6.1, „Browserberechnung einer steuerlichen Wahrheit“ under „Nicht als Workaround verwenden“); no AfA route is called (`/depreciation…`, `/building-value…`, `/acquisitions/{id}/costs/{costId}/classifications` of §59D); the tax confirmation of an allocation set stays in „Finanzierung“ (VC-X-124; question 6).

#### The decided basis (verbatim)

The project owner on 2026-12-25 (the decision document on #596 and #597, point 2 of the next works):

> 2. „Steuerjahr“: noch kein Go. Kommt nach „Erwerbe“; AfA-Teile bleiben zurückgestellt.

The project owner in the chat on 2026-12-25, about 21:30 UTC, on the list „1 Erwerbe-Code-PR 3 nach Merge von #601; 2 Spec-PR „Steuerjahr“ im Cockpit ohne AfA-Teile; mit nummerierten offenen Fragen an dich; 3 Spec-PR VC-X-95 …; 4 Spec-PR VC-X-130 …“:

> Go für alle vier

The AfA UI, the project owner on 2026-12-24 (weg.md, „Gos vom 2026-12-24“): „AfA-Oberfläche: kein Spec-PR, zurückgestellt.“

ui-guide §3, „Entscheidung (30.10.2026)“: „Menüpunkte für P1 erscheinen erst, wenn ihr Bereich fertig ist.“ ui-guide §10: „Die Steuerjahressicht (Phase 7) als letztes Modul nach WEG; der AfA-Block erst nach Entscheidung des Projektinhabers (Phase 8 implementiert, Erfassen ausgeschaltet).“

ui-guide §6.11, opening sentence: „Die Texte gelten, sobald das Cockpit die Steuerjahressicht und die 15 %-Prüfung zeigt; heute zeigt es beide noch nicht (Go des Projektinhabers für diese Texte, 2026-12-20).“

#### As the code stands (main 591cf23)

Backend (`services/de-backend/src/api/`): 21 routes in four files are this area's candidates, each as specified in the sections named.

| File | Routes | Commands with `Idempotency-Key` | Commands with `If-Match` |
|---|---|---|---|
| `tax-years.ts` | `GET /property-references/{id}/tax-years/{year}[?ownerPartyId=]` (§58C) | – | – |
| `tax-meanings.ts` | `GET /tax-rules`, `GET /tax-rules/{ruleCode}` (§58); the four single meanings `GET /transaction-splits/{splitId}/tax-meaning`, `GET /security-deposits/{depositId}/tax-meaning`, `GET /weg-annual-statements/{statementId}/reserve-withdrawals/{position}/tax-meaning`, `GET /weg-special-assessments/{assessmentId}/uses/{position}/tax-meaning`; `GET /acquisitions/{acquisitionId}/anschaffungsnahe-herstellungskosten` (§58B, the 15 % check); `GET /property-references/{id}/tax-meanings?year=…` (§55, paged, with filters `reviewState`, `origin`, `taxCategory`, `sourceType`) | – | – |
| `tax-classifications.ts` | `POST /tax-classifications`, `GET /tax-classifications` (the history of a source), `GET /tax-classifications/{classificationId}`; `POST …/{classificationId}/confirm`, `…/advisor-confirm`, `…/mark-needs-review` (§57) | create | confirm, advisor-confirm, mark-needs-review |
| `tax-statements.ts` | acknowledgements: `POST` and `GET /property-references/{id}/tax-years/{year}/acknowledgements`, `POST …/acknowledgements/{acknowledgementId}/withdraw` (§58E Part 2); the three `…/tax-confirmations` routes of a Loan's allocation set (§58E Part 3, already used by „Finanzierung“) | acknowledgement create | acknowledgement withdraw |

- **The view** (`tax-years.ts:238` `taxYearDto`, module-private, as `taxYearItemDto` `:84` and `totalsDto` `:225`): no `ETag` of its own, `Cache-Control: no-store` (VC-X-126); order of checks `400` → `404` → `404` with `details.ownerPartyId` → `422 NOT_AN_OWNER_IN_YEAR` → `409 CONFLICT` with `reason: "TAX_YEAR_TOO_LARGE"` and `details.pagedList` (above 5,000 items) → `200`. `level` is `PROPERTY` or `OWNER`; `review.final` is true only without an open flag (§58C, VC-8-05 "Flags, the review table and `final`").
- **The AfA in today's answer:** since VC-8-05 the view carries `werbungskosten.lines` `AFA_BUILDING` and `AFA_SEPARATE_ASSETS`, the block `depreciation { status, amount, assets, gaps, note }`, `result.basis` (`AFTER_DEPRECIATION`, `PARTIAL_DEPRECIATION`, `BEFORE_DEPRECIATION`), the AfA flags and gap reasons in `review.open`, and `capitalized.items[].component`. **`werbungskosten.total` and `result.amount` include the two AfA lines** whenever any AfA is computed. Recording is off (`DEPRECIATION_RECORDING_ENABLED` unset), so every computed AfA figure is a live preview and its year carries `DEPRECIATION_SCHEDULE_NOT_RECORDED` (open): no productive year with AfA is final today.
- **Exported for types today:** `confirmBody`, `acknowledgementDto` and `confirmationDto` of `tax-statements.ts`. Module-private: `taxYearDto`, the meaning DTOs and `checkDto` (`tax-meanings.ts:274`), `createBody` (`tax-classifications.ts:54`), `classificationDto`, `emptyBody`, `markBody` and the advisor body.
- **The open flags the area shows as they come** (examples, none decided here): `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` (§58D), the `…_TO_VERIFY` codes of §59A and §59B on AfA items (left out with the AfA, question 3), `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` with the check's `NOT_FINAL` reasons (`GROSS_AMOUNTS` and others, §58B, §58M).
- **The inventory:** all 21 routes are in the pinned inventory (`docs/development/api-inventory.md`, `Routes: 188.`) and unchanged since the cockpit's pin b04aa8e.

Cockpit (`webapps/cockpit/src/`):

- No area „Steuern“ (`routing.ts` `AREAS` ends with „Erwerbe“, `:116`); `ui/shell.test.tsx:54` asserts that „Steuern“ is not in the menu.
- `USED_ROUTES` (`gate/backend-pin.ts`) has the three `tax-confirmations` routes of step F4 (`:147-149`) and no other tax route; its comments for „Kautionen“ and „WEG“ say they never call a `tax-meaning` read. `api/acquisitions.test.ts:169` asserts that **no** route of `USED_ROUTES` matches `depreciation|afa|anschaffungsnahe|building-value|cost-classif` (VC-X-128 rule 13).
- To reuse: the property list (`GET /property-references`), the Party names (`GET /parties`, `api/parties.ts`), the Acquisitions of „Erwerbe“ (`api/acquisitions.ts`), `ConfirmStep` and `useIntentCommand` (step F4), `format.tsx` for Money and dates, `error-text.ts` for field codes.

#### The rule (decided)

1. **Area and menu.** The area „Steuern“ after „Erwerbe“ in `AREAS`, with `menu: false` until the last code PR (ui-guide §3). Paths (question 1): `/steuern` (the choice of a property and a year), `/steuern/{propertyReferenceId}/{year}` (the property level), `?eigentuemer={partyId}` (the owner level), `/steuern/erwerbe/{acquisitionId}` (the 15 % check). A path with a malformed id or a year outside 2000–2100 shows „Seite nicht gefunden“ without a request.
2. **One read per view.** The page reads `GET …/tax-years/{year}` once, with `ownerPartyId` at the owner level; nothing is summed, filtered into a total, or rounded in the browser. Every amount shown is a field of the answer; an empty list is shown as „keine“, never as 0,00 €. The owner choice lists the entries of `owners` of the property-level answer by name (`GET /parties`); an owner without a name shows their id (`IdText`).
3. **The page's structure** (top to bottom): the header (property, year, level, „Stand {computedOn}“); the year's state (rule 4); the result (rule 5); Einnahmen and Werbungskosten as tables of lines (`taxCategory` translated, `total`, `itemCount`, the § 82b `subtotals` on `MAINTENANCE` and `WEG_SPENDING`), each line opening to its items; „Nicht zugeordnet“ (`notAttributed`), „Nicht eingeordnet“ (`unclassified`), „Aktiviert, nicht im Ergebnis“ (`capitalized`, without `component`, question 3); the result and the Werbungskosten total by rule 5, „Nicht steuerlich“ (`notInView`); at the property level „Je Eigentümer“ (`owners`, `notOwned`) with a link to each owner's level; „Regeln“ (`ruleVersions`, a `SUPERSEDED` version marked as such, never replaced).
4. **The year's state.** „Vorläufig“ while `review.final` is false, with the count of open points by code (`review.open`, translated) and each year flag with its details; „Keine offenen Punkte nach den Regeln von DE“ with the sentence „Das ist keine steuerliche Prüfung.“ when it is true (question 7, the owner's deviation). Never „endgültig“, „geprüft“ or „bestätigt“ for the year: `final` says no open flag stands, nothing more. The `reviewStates` counts are shown as „Vorschlag“, „Bestätigt“, „Vom Steuerberater bestätigt (laut Eingabe)“ and „Zu prüfen“.
5. **The result and the AfA** (question 3, the owner's deviation, variant C extended). The AfA lines `AFA_BUILDING` and `AFA_SEPARATE_ASSETS` and the `depreciation` block are not shown. The result (`result.amount`) and the Werbungskosten total (`werbungskosten.total`) are shown only when `result.basis` is `BEFORE_DEPRECIATION`, each with the sentence „Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.“. When `result.basis` is `AFTER_DEPRECIATION` or `PARTIAL_DEPRECIATION`, neither place shows an amount; both show the sentence „Ergebnis und Summe der Werbungskosten enthalten eine vorläufige AfA, die das Cockpit noch nicht zeigt; beide erscheinen erst mit der AfA-Oberfläche.“ A `result.basis` the cockpit does not know is treated like these two (no amount) and shows its code. The lines without AfA with their totals, the open points and the rest of the view stay as proposed; the open AfA points are counted under one entry „AfA: offene Punkte ({n})“ without their details. Reason, the owner: „Kein Betrag ohne sichtbare Herleitung (ui-guide §5.2).“
6. **An item.** Date (`dateSource` translated), source (booking, deposit closing, reserve withdrawal, Sonderumlage use, with a link to its area), amount and `lineAmount`, `treatment`, `reviewState`, `origin` („Standardregel“, „Eingeordnet“), the rule with version, `attribution` (the year and its rule, „überschrieben“ when `overridden`), the § 82b part (`distribution.yearAmount`), the owner's `share` at the owner level, and the item's flags. Each flag shows its code's German text and its `details` as given; the §6.11 texts where they apply; a code without a text shows the code and „Hinweis von DE“, never an invented explanation.
7. **Classifying** (question 5). From an item: „Einordnung bestätigen“ (`confirm`), „Als vom Steuerberater bestätigt erfassen“ (`advisor-confirm`, with the optional adviser Party and note), „Zur Prüfung markieren“ (`mark-needs-review`, a required reason), and „Neu einordnen“ (`POST /tax-classifications` with `supersedes` set to the item's `classificationId` when it has one). Commands as step F4: a confirmation step that names what changes, `If-Match` with the classification's `ETag` read by `GET /tax-classifications/{id}`, an `Idempotency-Key` per intent on create, `412` keeps the draft and reloads, `409`/`422` show the code's text. After a command the view is read again; the cockpit never patches the figures it shows.
8. **Acknowledging a change** (question 6). An `ATTRIBUTION_INPUT_CHANGED` entry shows its kind and the items it moves; „Zur Kenntnis nehmen“ sends `auditRecordId`, `kind` and `expectedFingerprint` exactly as the entry gives them, with a required reason; the acknowledgements of the year are listed with „Zurücknehmen“ (withdraw, `If-Match`, required reason).
9. **The 15 % check** (question 8). Per Acquisition of the property (the view's `acquisitions`, each `href`): status, window (`transferDate` to its end), `percentOfBasis` and `percentOfBasisUpper` as given, `threshold`, `sum`, the sources, the unclassified and undetermined entries, `affectedYears`, `final` with its reasons, and the §6.11 texts for the codes they cover. The percentage and the remaining amount are never computed in the browser.
10. **No advice.** Every text says what DE found and what the user can do in DE; questions on the case go to the adviser („Fragen zum Einzelfall gehen an die Kanzlei“, ui-guide §6.11). No text says „schriftlich“; „Steuerberater“ appears only where the backend records an adviser's confirmation, and then „laut Eingabe“.

#### Edge cases (decided)

- **`409 TAX_YEAR_TOO_LARGE`:** „Dieses Jahr hat mehr als {limit} Posten ({itemCount}); die Gesamtsicht ist nicht verfügbar.“ with a link to the paged list (question 9), never a partial sum.
- **`422 NOT_AN_OWNER_IN_YEAR`:** „{Name} ist {year} nicht Eigentümer dieses Objekts.“ with the link to the property level.
- **`404` with `details.ownerPartyId`:** „Diese Person ist nicht bekannt.“; the plain `404`: „Objekt nicht gefunden.“
- **A year without items:** the view is shown with its lines empty and its flags; the result as given (`ZERO`) when `result.basis` is `BEFORE_DEPRECIATION`, else rule 5's sentence.
- **`result.basis` other than `BEFORE_DEPRECIATION`:** no amount at the result and at the Werbungskosten total, the sentence of rule 5 at both places; the Werbungskosten lines without AfA keep their totals.
- **`OWNERSHIP_INCOMPLETE` and `notOwned`:** „Nicht zugeordneter Anteil“ in „Je Eigentümer“, with the flag's text; never folded into an owner.
- **`LOAN_INTEREST_NOT_ATTRIBUTED`:** the flag's `interestTotal` is shown as „gebuchte Zinsen der Darlehen“, never as this property's share (§58C).
- **Answers of another Realm, property or year:** refused as in the other areas (the answer's `propertyReferenceId`, `year` and `ownerPartyId` are compared with the request; a mismatch shows a technical error, never the figures).
- **An item whose source is gone** (a reversed booking): shown as the view gives it; the link to the source may answer `404`, shown as „Quelle nicht mehr vorhanden“.
- **Concurrent change:** a `412` on a classification command reloads the classification and the view, keeps the draft and says „Die Einordnung wurde inzwischen geändert.“

#### Effect on existing clients and tests

- **Backend:** none at runtime. Types only: the code PRs export the DTO builders the cockpit types against (`taxYearDto`, `checkDto`, `classificationDto`, the meaning DTOs, `createBody`) and add their types to `client-contract.ts`, as „Erwerbe“ and „WEG“ did. The inventory and its hash do not move, so **the pin stays at b04aa8e** unless a later backend change lands first (question 10).
- **Cockpit:** `ui/shell.test.tsx:54` keeps „Steuern“ out of the menu until the last code PR, which turns that assertion around. `api/acquisitions.test.ts:169` must be narrowed to the routes „Erwerbe“ reaches, since `USED_ROUTES` will contain `…/anschaffungsnahe-herstellungskosten`; the part that forbids `depreciation`, `afa`, `building-value` and `cost-classif` stays global, and a new test of „Steuern“ asserts the same for its own routes. The comments in `backend-pin.ts` that the deposit and WEG areas never call a `tax-meaning` read stay true.
- **Other clients:** none.

#### Tests the implementation needs

1. Each page renders from a synthetic answer of the real DTO shape (fixtures built from the backend's DTO builders, not hand-written), at both levels.
2. Every amount shown equals a field of the answer; a mutation that sums the lines in the browser turns a test red.
3. `final` false shows „Vorläufig“ with every open code; `final` true shows „Keine offenen Punkte nach den Regeln von DE“ with „Das ist keine steuerliche Prüfung.“ and never „Vollständig“ or „endgültig“; no rendered text contains „schriftlich“.
4. The AfA as rule 5: with an answer carrying `AFA_BUILDING` and `AFA_SEPARATE_ASSETS`, neither line, no AfA amount and no `depreciation` field is rendered. With `BEFORE_DEPRECIATION` the result and the Werbungskosten total are shown with „Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.“; with `AFTER_DEPRECIATION` and with `PARTIAL_DEPRECIATION` (one test each) neither `result.amount` nor `werbungskosten.total` appears anywhere on the page and both places show „Ergebnis und Summe der Werbungskosten enthalten eine vorläufige AfA, die das Cockpit noch nicht zeigt; beide erscheinen erst mit der AfA-Oberfläche.“
5. The errors: `400`-free navigation (bad path → not found without a request), `404`, `404` with `ownerPartyId`, `422 NOT_AN_OWNER_IN_YEAR`, `409 TAX_YEAR_TOO_LARGE`, each with its text.
6. Commands: `If-Match` and `Idempotency-Key` as rule 7 and 8, `412` keeps the draft, the view is read again after success, a double click sends one request.
7. The acknowledgement sends `auditRecordId`, `kind` and `expectedFingerprint` byte for byte as the entry gives them.
8. The 15 % check renders the §6.11 texts for `HAUSGELD_SHARE_CAPITALIZED`, `HAUSGELD_LINE_NOT_ITEMIZED`, `ASSESSMENT_CHANGE_175_AO`, `LINE_SHARE_DIFFERS`, `PREDECESSOR_CLASSIFIED` and `ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD` with the values from `details`.
9. The integration gate: every request reaches a route of `USED_ROUTES`, every route of „Steuern“ there is used, and none matches the AfA pattern.
10. Answers of another Realm, property, year or owner are refused.
11. Mobile at 390 px: the line tables do not scroll sideways (amount under the label), as the other areas.

#### Mutations

Each applied alone must turn a test red: the result computed from the lines in the browser; an AfA line rendered; `result.basis` ignored; the result or the Werbungskosten total shown with `AFTER_DEPRECIATION` or `PARTIAL_DEPRECIATION`; the Werbungskosten total hidden with `BEFORE_DEPRECIATION`; „endgültig“ or „Vollständig“ for `final`; „Das ist keine steuerliche Prüfung.“ left out; the owner's `share` dropped at the owner level; `notOwned` folded into an owner; `expectedFingerprint` re-computed in the browser; `If-Match` left out of a review command; the `Idempotency-Key` reused across two intents; the menu entry visible before the last code PR; an AfA route added to `USED_ROUTES`.

#### Migration

None.

#### Release note

„Neu im Cockpit: der Bereich „Steuern“ mit der Steuerjahressicht je Objekt und Eigentümer, dem Einordnen von Posten und der 15 %-Prüfung je Erwerb. Die AfA zeigt das Cockpit noch nicht. Die Sicht ist eine Hilfe zur Vorbereitung, keine Steuerberatung.“ (wording as decided on 2026-12-26).

#### Code-PR split, pin and menu (decided, question 2)

1. **Code PR 1:** the area with the property and year choice, the view at both levels, read-only (rules 1–6, the edge cases), the AfA as rule 5, the type exports; the menu entry hidden.
2. **Code PR 2:** classifying (rule 7, with question 5's fields), the history of a source, the acknowledgements (rule 8).
3. **Code PR 3:** the 15 % check (rule 9) with the §6.11 texts, the narrowed Erwerbe test, the menu entry visible.

The pin stays at b04aa8e in all three unless question 10 applies. Each code PR needs its own go.

#### Open questions (decided, below)

1. **Name, place and paths.** Proposal: „Steuern“ after „Erwerbe“ (as ui-guide §3 names it); paths as rule 1, with „eigentuemer“ as the query. Alternatives: „Steuerjahr“ as the menu name; the year as a query (`/steuern/{propertyReferenceId}?jahr=`).
2. **Code-PR split.** Proposal: three PRs as above (view read-only; classifying and acknowledgements; 15 % check and menu). Alternatives: two PRs (view; everything else); or one PR for the view and the menu, leaving classifying for later.
3. **How the missing AfA shows.** The backend's `werbungskosten.total` and `result.amount` already include any computed AfA (a live preview while recording is off). Proposal: the AfA lines and the `depreciation` block are not shown; the result is shown as the backend gives it, with the fixed sentence by `result.basis`: `BEFORE_DEPRECIATION` „Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.“; `AFTER_DEPRECIATION` and `PARTIAL_DEPRECIATION` „Ergebnis einschließlich einer vorläufigen AfA, die das Cockpit noch nicht im Einzelnen zeigt.“; the Werbungskosten total is shown with the same note. The year stays „vorläufig“ by its open AfA flags, which are counted under one entry „AfA: offene Punkte ({n})“ without their details. Alternatives: (A) show the two AfA lines read-only with their totals and the basis, no AfA details or commands; (B) show neither the AfA nor the result and Werbungskosten totals, only the lines without AfA (no browser sum, so no total at all); (C) show the result only when `result.basis` is `BEFORE_DEPRECIATION`.
4. **Property level and owner level.** Proposal: the property level first, the owner level by the choice of an owner from `owners`, both from the same route; `notOwned` shown as „Nicht zugeordneter Anteil“. Alternative: the owner level as the default when the property has exactly one owner.
5. **What classifying offers.** Proposal: confirm, advisor-confirm, mark for review, and „Neu einordnen“ with `taxCategory`, `treatment`, `taxYear`, `refundOfYear`, `notes` and the § 82b election (`distributionYears`, `mostlyResidentialConfirmed`); the other fields of `createBody` (`netAmount`, `annuallyRecurring`, `anschaffungsnaheAcquisitionId`, `performance`, `partialTreatment`, `constructionPeriodInterestId`, `itemized`, `interestPeriod`, `sourceReferences`) stay with the API. A new classification replaces the old one whole (§56: a change is a new classification, content is never edited in place; whether a field is carried over is not read here), so „Neu einordnen“ is not offered for an item whose classification uses one of those fields; the item says „Einordnung mit Feldern, die das Cockpit nicht anbietet; Änderung über die API“. Alternatives: read-only first (no command in this area); or every field of `createBody`.
6. **Acknowledgements and the tax confirmation.** Proposal: acknowledgements of `ATTRIBUTION_INPUT_CHANGED` here (they belong to the year); the tax confirmation of an allocation set stays in „Finanzierung“ (VC-X-124), and the view links the flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` there. Alternative: both here; or acknowledgements later, read-only first.
7. **The year's state in words.** Proposal: „Vorläufig“ while `final` is false; „Vollständig nach den Regeln von DE“ when true, with the sentence „Keine offenen Punkte nach den Regeln von DE. Das ist keine steuerliche Prüfung.“ Alternatives: „Ohne offene Punkte“; or never a positive word, only the count „0 offene Punkte“.
8. **Where the 15 % check sits.** Proposal: in „Steuern“ (`/steuern/erwerbe/{acquisitionId}`), reached from the view's `acquisitions`; „Erwerbe“ links to it only after the owner's go (its rule 13 forbids the route there today). Alternatives: as a tab of an Acquisition in „Erwerbe“ (changes VC-X-128's decided question 6); or only inside the view, without its own page.
9. **The paged list.** Proposal: not in this area; above 5,000 items the page shows the edge-case text only. Alternative: a paged list of the year's meanings (`GET …/tax-meanings?year=`) with its filters, as a fourth code PR.
10. **The pin.** Proposal: no move (every route and DTO is unchanged since b04aa8e; only type exports are added); should the backend move first, the code PR that needs it moves the pin. Alternative: move the pin to the then current main in code PR 1 in any case.
11. **The default year.** Proposal: the previous calendar year (Europe/Berlin), with buttons for the year before and after and a field for 2000–2100. Alternative: the current year.
12. **The ui-guide passage §6.13.** Proposal: the text below goes into `docs/development/ui-guide.md` as §6.13 with the owner's go on this PR, and the opening sentence of §6.11 is changed with the last code PR (to „Die Texte gelten im Bereich „Steuern“ …“). Alternatives: changes to the text; or no ui-guide passage, this section alone.

**The ui-guide passage, §6.13 (as proposed in 006176b; `ui-guide.md` carries it with the two bullets changed by questions 3 and 7, see "Decided"):**

> ### 6.13 Steuern: Steuerjahressicht, Einordnung, 15 %-Prüfung
>
> Ergänzt §6.11 für den Bereich „Steuern“ (P2, nach den P1-Bereichen; api-design §58C, Ergänzung vom 2026-12-25, VC-X-131). Ohne AfA: die AfA-Oberfläche ist zurückgestellt (Entscheidung des Projektinhabers, 2026-12-24 und 2026-12-25).
>
> - Auswahl von Objekt und Jahr; Sicht je Objekt und je Eigentümer aus einer Route. Jeder Betrag ist ein Feld der Antwort; das Cockpit summiert, rundet und rechnet keine steuerlichen Werte.
> - „Vorläufig“, solange offene Punkte stehen, mit ihrer Zahl je Art. Ohne offene Punkte: „Vollständig nach den Regeln von DE“ mit dem Satz „Das ist keine steuerliche Prüfung.“ Nie „endgültig“, „geprüft“ oder „bestätigt“ für ein Jahr.
> - Keine AfA-Zeilen und kein AfA-Block. Das Ergebnis trägt einen festen Satz nach seiner Grundlage („Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.“ oder „Ergebnis einschließlich einer vorläufigen AfA, die das Cockpit noch nicht im Einzelnen zeigt.“).
> - Einordnen mit Rückfrage wie in Schritt F4 der Finanzierung (If-Match, Idempotency-Key, 412 behält den Entwurf); „Vom Steuerberater bestätigt“ nur als Erfassung „laut Eingabe“.
> - Hinweise: ein Satz, was DE festgestellt hat, ein Satz, was der Nutzer in DE tun kann; Fragen zum Einzelfall gehen an die Kanzlei.
> - Die Steuerbestätigung einer Darlehenszuordnung bleibt in „Finanzierung“.

#### Decided (Entscheidung des Projektinhabers, 2026-12-26)

Questions 1, 2 and 4–12 as proposed; questions 3 and 7 with deviations; the go for the ui-guide §6.13 passage with the two bullets of questions 3 and 7 changed. The project owner, verbatim:

> Entscheidung des Projektinhabers, 2026-12-26
>
> == #604 (VC-X-131, Bereich „Steuern“ ohne AfA): wie vorgeschlagen, Abweichungen bei Frage 3 und Frage 7 ==
> 1. Name „Steuern“ nach „Erwerbe“; Pfade wie Regel 1, „eigentuemer“ als Query.
> 2. Drei Code-PRs wie vorgeschlagen.
> 3. ABWEICHUNG, Variante C erweitert: Ergebnis und Summe der Werbungskosten werden nur gezeigt, wenn result.basis = BEFORE_DEPRECIATION ist, mit dem Satz „Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.“ Bei AFTER_DEPRECIATION und PARTIAL_DEPRECIATION stehen an beiden Stellen kein Betrag, sondern der Satz „Ergebnis und Summe der Werbungskosten enthalten eine vorläufige AfA, die das Cockpit noch nicht zeigt; beide erscheinen erst mit der AfA-Oberfläche.“ Die Einzelzeilen ohne AfA, die offenen Punkte und der Rest der Sicht bleiben wie vorgeschlagen; die AfA-Punkte zählen unter einem Eintrag. Begründung: Kein Betrag ohne sichtbare Herleitung (ui-guide §5.2).
> 4. Objektebene zuerst, Eigentümerebene durch Auswahl; notOwned als „Nicht zugeordneter Anteil“.
> 5. Einordnen: bestätigen, vom Steuerberater bestätigt erfassen, zur Prüfung markieren, „Neu einordnen“ mit den genannten Feldern; übrige Felder bei der API.
> 6. Kenntnisnahmen hier; Steuerbestätigung der Zuordnung bleibt in „Finanzierung“, verlinkt.
> 7. ABWEICHUNG: Zustandswort „Keine offenen Punkte nach den Regeln von DE“ statt „Vollständig nach den Regeln von DE“, dazu der Satz „Das ist keine steuerliche Prüfung.“ „Vorläufig“ wie vorgeschlagen. Begründung: „Vollständig“ liest sich als Vollständigkeit der Daten, die DE nicht beurteilen kann.
> 8. 15 %-Prüfung in „Steuern“; „Erwerbe“ verlinkt erst nach eigenem Go.
> 9. Keine seitenweise Liste in diesem Bereich.
> 10. Pin bleibt.
> 11. Vorjahr als Standardjahr.
> 12. ui-guide §6.13: Go für den Text in der Fassung von 006176b mit den zwei Änderungen aus Frage 3 und Frage 7 (dritter und zweiter Spiegelstrich). Keine weitere Freigabe nötig, wenn nur diese Sätze geändert werden. §6.11-Eingangssatz mit dem letzten Code-PR.
> Start-Go für Code-PR 1 (Sicht nur lesend, Menüpunkt verborgen) nach Merge von #604.
>
> Merge aller drei nach Einarbeitung und „Gut zum Merge“ der Review-Session.
> Reihenfolge der Code-PRs, wenn frei: VC-X-130, VC-X-95, dann Steuern Code-PR 1.

What this fixes for the code PRs:

1. **Question 1:** as proposed: „Steuern“ after „Erwerbe“; the paths of rule 1, „eigentuemer“ as the query.
2. **Question 2:** as proposed: three code PRs. Code PR 1 (the view read-only, the menu entry hidden) has its go to start after the merge of this pull request; code PRs 2 and 3 each need their own go. By the owner's order of the code PRs, it follows VC-X-130 and VC-X-95.
3. **Question 3:** the owner's deviation, variant C extended, now rule 5: the result and the Werbungskosten total only with `result.basis` = `BEFORE_DEPRECIATION`, with „Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.“; with `AFTER_DEPRECIATION` and `PARTIAL_DEPRECIATION` no amount at either place, but „Ergebnis und Summe der Werbungskosten enthalten eine vorläufige AfA, die das Cockpit noch nicht zeigt; beide erscheinen erst mit der AfA-Oberfläche.“ The lines without AfA, the open points and the rest of the view as proposed; the AfA points counted under one entry. The three values are the backend's own (`domains/taxation/tax-year-response.ts:222`, `BASIS_OF` in `domains/taxation/tax-year-depreciation.ts:145`), unchanged.
4. **Question 4:** as proposed: the property level first, the owner level by choice; `notOwned` as „Nicht zugeordneter Anteil“.
5. **Question 5:** as proposed: confirm, advisor-confirm, mark for review, „Neu einordnen“ with the fields named; the other fields of `createBody` stay with the API.
6. **Question 6:** as proposed: acknowledgements here; the tax confirmation of an allocation set stays in „Finanzierung“, linked.
7. **Question 7:** the owner's deviation, now rule 4: „Keine offenen Punkte nach den Regeln von DE“ instead of „Vollständig nach den Regeln von DE“, with the sentence „Das ist keine steuerliche Prüfung.“; „Vorläufig“ as proposed. Reason, the owner: „„Vollständig“ liest sich als Vollständigkeit der Daten, die DE nicht beurteilen kann.“
8. **Question 8:** as proposed: the 15 % check in „Steuern“; „Erwerbe“ links to it only after its own go.
9. **Question 9:** as proposed: no paged list in this area.
10. **Question 10:** as proposed: the pin stays.
11. **Question 11:** as proposed: the previous year as the default year.
12. **Question 12:** the go for §6.13 in the wording of 006176b with the changes of questions 3 and 7 (the third and the second bullet); `ui-guide.md` carries it, marked „entschieden“. The opening sentence of §6.11 changes with the last code PR.

Two points the decision above did not name explicitly were put to the owner after it was recorded (the guard of rule 5 for a `result.basis` the cockpit does not know, and the status line above ui-guide §6.13). The owner's words, verbatim:

> #604: Ja, beides bleibt. Dass eine unbekannte `basis` keinen Betrag zeigt, ist die sichere Richtung und entspricht meiner Entscheidung zu Frage 3. Die Statuszeile „Wie zu bauen (entschieden …, Go des Projektinhabers vom 2026-12-26 auf dem Spec-PR)“ ist richtig. #604 hat „Gut zum Merge“ auf b4a311c und kann gemergt werden; danach gilt das Start-Go für Code-PR 1 „Steuern“.

Both stay as written: an unknown `result.basis` shows no amount at either place and names its code (rule 5), and §6.13 keeps its status line.

#### As implemented (VC-X-131, code PR 1)

The project owner's start go, 2026-12-26: „Start-Go für Code-PR 1 (Sicht nur lesend, Menüpunkt verborgen) nach Merge von #604.“ Rules 1–6 and 10 and the edge cases for this scope, with questions 1–4 and 9–11; nothing of code PRs 2 and 3 (no command, no acknowledgement, no 15 % check, no history of a source) and no AfA UI.

1. **Area (rule 1).** `routing.ts`: „Steuern“ after „Erwerbe“ in `AREAS` with `menu: false` (segment `steuern`, its `available` text „Steuerjahressicht je Objekt und Eigentümer lesen, ohne AfA“); `MENU_AREAS` leaves it out, so the area answers `/steuern` and `/steuern/{propertyReferenceId}/{year}` (with `?eigentuemer={partyId}` the owner level) but no link of the UI leads there yet. `taxYearPath` builds the paths and `OWNER_PARAM` names the query. A malformed id, a year that is not four digits from 2000 to 2100, a missing year, a further segment, `/steuern/erwerbe/…` (code PR 3) and a malformed `eigentuemer` are „Seite nicht gefunden“ without a request; the property id is lower-cased.
2. **The choice (rule 1, question 11).** `/steuern`: the Realm's properties (`GET /property-references`) and a year field preset to the previous calendar year in Europe/Berlin; „Steuerjahr anzeigen“ opens the property level, a missing property or a year outside 2000–2100 is said in words and nothing is sent. On the view, „Vorjahr“ and „Folgejahr“ (within 2000–2100) and a year field keep the level.
3. **One read per view (rule 2).** `api/tax-years.ts` `getTaxYear`: `GET /property-references/{id}/tax-years/{year}`, with `ownerPartyId` at the owner level only. An answer whose `propertyReferenceId`, `year`, `ownerPartyId` or `level` is not the one asked for is refused as `CLIENT_UNEXPECTED_RESPONSE` and never shown (the view names no Realm). The names come from `GET /parties` and `GET /property-references`, read as in „Erwerbe“; an owner without a name shows the id (`IdText`). Nothing is summed, filtered into a total or rounded; every amount shown is a field of the answer; an empty item list says „keine“.
4. **The page (rule 3, `ui/taxes/TaxYearView.tsx`).** Top to bottom: the header (property, „Steuerjahr {year} · Objekt“ or „· Eigentümer {name}“, „Stand {computedOn}“); „Stand des Jahres“ (rule 4); „Ergebnis“ (rule 5); „Einnahmen“ with its lines and `einnahmen.total` as „Summe der Einnahmen“; „Werbungskosten“ with its lines without the AfA and the total by rule 5; „Nicht zugeordnet“, „Nicht eingeordnet“, „Aktiviert, nicht im Ergebnis“ (the items without `component`, and `capitalized.total` as „Summe aktiviert“ when there are items), „Nicht steuerlich“; at the property level „Je Eigentümer“ (each owner by name with Einnahmen, Werbungskosten and Ergebnis by rule 5 of the owner's own `result.basis`, and „Sicht dieses Eigentümers“; `notOwned` as „Nicht zugeordneter Anteil“ with the details of `OWNERSHIP_INCOMPLETE`, never in an owner's card); „Regeln“ (each `ruleVersions` entry with title, legal basis, status and item count, a `SUPERSEDED` version marked „(ersetzt)“ beside its successor). A line shows its place in the words of §58C's line table, `total`, `itemCount` („{n} Posten“) and, where sent, the `subtotals` („davon sofort abziehbar“, „davon verteilt nach § 82b EStDV“), and opens (`<details>`) to its items. Below `sm` every line and item is a card with the amount under its label; no table scrolls at 390 px.
5. **The year's state (rule 4, question 7 as decided).** `review.final` false: „Vorläufig“ with the `review.open` entries by code and count; `final` true: „Keine offenen Punkte nach den Regeln von DE“ and „Das ist keine steuerliche Prüfung.“. The year's flags are listed with their details in either case; the four `reviewStates` counts as „Vorschlag“, „Bestätigt“, „Vom Steuerberater bestätigt (laut Eingabe)“ and „Zu prüfen“; „Fragen zum Einzelfall gehen an die Kanzlei.“. No text says „endgültig“, „geprüft“ or „Vollständig“, nor the word rule 10 rules out.
6. **The result and the AfA (rule 5, question 3 as decided).** The lines `AFA_BUILDING` and `AFA_SEPARATE_ASSETS` and the block `depreciation` are never rendered. `result.amount` and `werbungskosten.total` (and an owner's or `notOwned`'s) are shown only with `BEFORE_DEPRECIATION`, each with „Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.“; with `AFTER_DEPRECIATION`, `PARTIAL_DEPRECIATION` or a basis the cockpit does not know, neither place shows an amount but „Ergebnis und Summe der Werbungskosten enthalten eine vorläufige AfA, die das Cockpit noch nicht zeigt; beide erscheinen erst mit der AfA-Oberfläche.“, an unknown basis also its code. The open AfA points are one entry „AfA: offene Punkte ({n})“.
7. **An item (rule 6, `ui/taxes/TaxItems.tsx`).** Datum with `dateSource` in words; Quelle (a booking links its Transaction, a deposit closing its deposit, a WEG source the area „WEG“); Betrag (with the direction's sign of a booking) and „Betrag in der Zeile“ (`lineAmount`, „keiner“ when `null`); Behandlung; Stand (`reviewState`); Herkunft („Standardregel“, „Eingeordnet“); Regel with version; „Zuordnung zum Jahr“ (`attribution.proposedYear` and its rule, „überschrieben“ when `overridden`); „Anteil dieses Jahres (§ 82b EStDV)“ (`distribution.yearAmount`); at the owner level „Anteil des Eigentümers“ (`share.share` and `share.amount`); the item's flags with their level („offen“, „Information“) and `details` as given (Money formatted, any other value as sent).
8. **The refusals (edge cases).** `404`: „Objekt nicht gefunden.“; `404` with `details.ownerPartyId`: „Diese Person ist nicht bekannt.“ with „Zur Sicht des Objekts“; `422 NOT_AN_OWNER_IN_YEAR`: „{Name} ist {year} nicht Eigentümer dieses Objekts.“ with the same link; `409` with `reason` `TAX_YEAR_TOO_LARGE`: „Dieses Jahr hat mehr als {limit} Posten ({itemCount}); die Gesamtsicht ist nicht verfügbar.“, no figure; any other refusal as every area (`ReadProblem`).
9. **Contract and pin (question 10).** The backend exports `taxYearDto` (`api/tax-years.ts`) for types only, with the same output (`api/tax-years.test.ts` unchanged); `client-contract.ts` gains `TaxYearDto`. `USED_ROUTES` gains `GET /api/v1/property-references/:propertyReferenceId/tax-years/:year`, in the pinned inventory and unchanged since b04aa8e (`git log b04aa8e..` over `api/tax-years.ts` and `domains/taxation` is empty): the pin stays. No AfA route, no §58B route.
10. **Deviations.** (a) A German text exists only for the flag codes the amendment names in words: `UNCLASSIFIED` „Nicht eingeordnet“, `NEEDS_REVIEW` „Zu prüfen“, `UNATTRIBUTED_ITEMS` „Nicht zugeordnet“, `OWNERSHIP_INCOMPLETE` „Nicht zugeordneter Anteil“; every other code, in `review.open` as on a flag, shows its code with „Hinweis von DE“ (rule 6's fallback), so no explanation is invented; `LOAN_INTEREST_NOT_ATTRIBUTED` shows `interestTotal` as „gebuchte Zinsen der Darlehen“ (edge case). Texts for further codes need the owner's wording; the §6.11 texts come with code PR 3. (b) Which codes are AfA points: the AfA year flags of VC-8-05 (`DEPRECIATION_NOT_AVAILABLE`, `DEPRECIATION_INCOMPLETE`, `DEPRECIATION_SCHEDULE_NOT_RECORDED`, `DEPRECIATION_CHANGED_SINCE_RECORDED`, `RECORDED_VERSION_NOT_REPRODUCIBLE`, `GWG_THRESHOLD_MAY_APPLY`) and the codes the answer's AfA parts carry (the flags of the AfA lines' items and the codes of `depreciation.gaps`, read for this only); `{n}` is the sum of their `count`s in `review.open` (a count of points, no tax figure); only these six year flags are left out of „Hinweise zum Jahr“, never a code of an item or a gap. A code the cash side carries too (a flag of an item outside the AfA lines, of `notAttributed`, `unclassified`, `capitalized` or `notInView`, or a year flag outside the six) is not an AfA point: it stays among „Offene Punkte“ with its whole `count`, which may then include AfA points, so no point of the cash side disappears (`PERFORMANCE_DATE_MISSING` and `TRANSFER_DATE_MISSING` are raised on both sides; review of aacd081, K1). (c) `409 TAX_YEAR_TOO_LARGE` shows its text without a link: question 9 decided no paged list in this area. (d) „Quelle nicht mehr vorhanden“ is not shown by this area: the source link opens the source's own area, which answers a gone source with its own „nicht gefunden“; the view sends no request to the source. (e) A WEG source links the area „WEG“, not its statement or assessment: the item names no WEG. (f) The words of `treatment` („Einnahme“, „Sofort abziehbar“, „Aktiviert“, „Verteilt nach § 82b EStDV“, „Nicht steuerlich“, `null` „Nicht eingeordnet“), of `dateSource` („Buchungstag“, „Abschluss der Kaution“, „Tag der Entnahme“, „Ende des Abrechnungszeitraums“, „Tag der Verwendung“) and of `sourceType` are the cockpit's translations of the codes; an unknown code is shown as sent. (g) `einnahmen.total` and `capitalized.total` are shown as fields of the answer (no AfA in either). (h) The link of `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` to „Finanzierung“ (question 6) is not built: the flag shows its code and details; it belongs with the acknowledgements of code PR 2.
11. **Tests** (27 new). `api/tax-years.test.ts` (3: the path and query at both levels, the refusals of another property, year, owner and level, the gate of test 9: every request a route of `USED_ROUTES`, the one route of „Steuern“ used, no AfA route there or anywhere in `USED_ROUTES`); `ui/taxes/steuern-view.test.tsx` (15: tests 1–4 and 11 at both levels, every amount on the page a Money of the answer, the totals as sent and not their lines' sums, a line with its subtotals and an item with every field, „Je Eigentümer“ with `notOwned` apart, the owner's `share`, „Regeln“ with a `SUPERSEDED` version, `final` false and true, the AfA with `AFTER_DEPRECIATION`, `PARTIAL_DEPRECIATION`, `BEFORE_DEPRECIATION` and an unknown basis, no table at 390 px); `ui/taxes/steuern-errors.test.tsx` (9: the hidden area and its paths, a malformed `eigentuemer` without a request, `404`, `404` with `ownerPartyId`, `422`, `409`, foreign answers, the choice and the year links). The answers are built by the backend's own `taxYearDto` over a synthetic view of the domain's shape (`taxes/fixtures.test-support.ts`, loaded by path in the test only, as the Durchstich's real mappings). `routing.test.ts` and `api/transactions.test.ts` follow the hidden area and leave its route to its gate; `ui/shell.test.tsx` keeps „Steuern“ out of the menu, unchanged. No e2e test: the split gives code PR 1 none. Mutations, each alone, every one red: the result computed from the lines (the property-level test and the `BEFORE_DEPRECIATION` test); an AfA line rendered (the AfA test); `result.basis` ignored (the `AFTER_DEPRECIATION`, `PARTIAL_DEPRECIATION` and unknown-basis tests); the result shown with `AFTER_`/`PARTIAL_DEPRECIATION`, and apart the Werbungskosten total (the same three tests each); the Werbungskosten total hidden with `BEFORE_DEPRECIATION` (the `BEFORE_DEPRECIATION` and property-level tests); „Vollständig“ and „endgültig“ for `final` (the `final` true test each); „Das ist keine steuerliche Prüfung.“ left out (the same); the owner's `share` dropped (the owner-level test); `notOwned` folded into an owner (the „Je Eigentümer“ test); the menu entry visible (`ui/shell.test.tsx`, `routing.test.ts` and the paths test); an AfA route added to `USED_ROUTES` (both gates). The mutations of code PR 2 (`expectedFingerprint`, `If-Match`, `Idempotency-Key`) wait for it.
12. **No migration, no backend behaviour change, no change of `DEPRECIATION_RECORDING_ENABLED` or its stage; `ui-guide.md` unchanged** (the opening sentence of §6.11 changes with the last code PR).

#### As implemented (VC-X-131, code PR 2)

The project owner's go, 2026-12-26, verbatim: „Steuern-Code-PR 2: Go, im entschiedenen Umfang. Frage 2 zu #604 war dreiteilig: Code-PR 2 ist Einordnen und Kenntnisnahmen (Regeln 7 und 8). Die 15-%-Prüfung und der Menüpunkt bleiben Code-PR 3 mit eigenem Go. Bitte nicht zusammenlegen; die Aufteilung war wegen der Größe so entschieden.“ Rules 7 and 8 with questions 5 and 6, the edge case „Concurrent change“, and 10 (h) of code PR 1; nothing of code PR 3 (no 15 % check, no §6.11 texts, no menu entry: „Steuern“ stays `menu: false`) and no AfA UI.

1. **Classifying (rule 7, `ui/taxes/ClassifyItem.tsx`, `ReviewSteps.tsx`).** Every item of the view (in a line, „Nicht zugeordnet“, „Nicht eingeordnet“, „Aktiviert, nicht im Ergebnis“, „Nicht steuerlich“; at both levels) has „Einordnen“, which opens a panel in place; nothing is read before. The panel reads the current classification by `GET /tax-classifications/{classificationId}` when the item has one (its `ETag`, as received, is the `If-Match` of every review step) and the history of the source by `GET /tax-classifications?sourceType=&sourceId=[&sourcePosition=]`, each entry with its day, line, treatment, state and „aktuell“ or „ersetzt am …“. The steps: „Einordnung bestätigen“ (`confirm`, body `{}`; offered only on `NEEDS_REVIEW`), „Als vom Steuerberater bestätigt erfassen“ (`advisor-confirm`, the adviser chosen from the Realm's active Parties and a note, both optional; the Rückfrage says „(laut Eingabe). DE prüft diese Angabe nicht.“), „Zur Prüfung markieren“ (`mark-needs-review`, a required reason of 1–500 characters; not offered on `NEEDS_REVIEW`). No step is offered on a superseded classification. „Neu einordnen“ sends `POST /tax-classifications` with the item's `sourceType`, `sourceId` and `sourcePosition`, `supersedes` = the item's `classificationId` when it has one, `taxCategory`, `treatment` (`null` as „Nicht eingeordnet“), and, when filled, `taxYear`, `refundOfYear`, `notes`, and with `DISTRIBUTED_82B` `distributionYears` (2–5, required) and `mostlyResidentialConfirmed` (a checkbox); `reviewState` is left to the backend's default `USER_CONFIRMED`, which the Rückfrage says. With a current classification the draft starts with its values (`taxCategory`, `treatment`, `taxYear`, `refundOfYear`, `notes`, `distributionYears`, `mostlyResidentialConfirmed`), so a change of one field carries the others on: §56 replaces a classification whole, and a field left out would be lost silently; without one it starts with the item's line and treatment. The item's `sourcePosition`, when it has one, is in the body. A superseded classification shows no review step. A classification that uses a field of §56 the cockpit does not offer (`netAmount`, `annuallyRecurring`, `anschaffungsnaheAcquisitionId`, `constructionPeriodInterestId`, `performance`, `sourceReferences`, a partial treatment, `interestPeriod`, a cost line's fields) shows „Einordnung mit Feldern, die das Cockpit nicht anbietet; Änderung über die API“ and no „Neu einordnen“ (question 5).
2. **Acknowledging (rule 8, `ui/taxes/Acknowledgements.tsx`).** The year flag `ATTRIBUTION_INPUT_CHANGED` lists each entry of its `details` with its `kind` (as sent), the day of `amendedAt` and the items it moves („Posten … von {yearBefore} nach {yearAfter}“), and „Noch nicht zur Kenntnis genommen“ with „Zur Kenntnis nehmen“ while `acknowledgement` is `null`, else „Zur Kenntnis genommen am …“. „Zur Kenntnis nehmen“ sends `auditRecordId`, `kind` and `expectedFingerprint` (the entry's `changeFingerprint`) exactly as the entry gives them, with a required reason. „Kenntnisnahmen des Jahres“ reads `GET …/tax-years/{year}/acknowledgements` on „Kenntnisnahmen anzeigen“ and lists each with its kind, day and reason; an `ACTIVE` one has „Zurücknehmen“ (`POST …/withdraw`, its `version` as `If-Match`, a required reason), a withdrawn one its day and reason.
3. **The command pattern (as step F4).** Each command opens in place, „Weiter“ opens the Rückfrage (`ConfirmStep`) naming what changes, only „Ja, …“ sends, one request at a time. The review steps and the withdraw send `If-Match`, never an `Idempotency-Key`; the two creates send an `Idempotency-Key` per intent (`useIntentCommand`: the same body keeps its key for „Erneut senden“ after no answer, a changed body or a new intent gets a new one) and no `If-Match`. After every answer the area's reads are read again (the view, the classification, the history, the acknowledgements; `invalidateQueries` on the area's key); nothing shown is patched. A `412` keeps the draft and says „Die Einordnung wurde inzwischen geändert.“ (on a withdraw „Die Kenntnisnahme wurde inzwischen geändert.“), on the acknowledgement's `412 ATTRIBUTION_CHANGE_DIFFERS` „Die Änderung sieht inzwischen anders aus als angezeigt.“, each with „Es wurde nichts gesendet; die Sicht wurde neu geladen, Ihre Angaben sind erhalten. Bitte prüfen und erneut senden.“ A `200` no-op of a review step or a withdraw says „Bereits so erfasst.“
4. **10 (h) of code PR 1.** The item flag `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY` links „Zur steuerlichen Bestätigung der Zuordnung in „Finanzierung““ to the tab „Zuordnung“ of its `details.loanId` (question 6); the confirmation stays there.
5. **Contract and pin (question 10).** The backend exports, for types only and with unchanged output, `createBody`, `advisorBody`, `markBody` and `classificationDto` of `api/tax-classifications.ts` and `acknowledgeBody` of `api/tax-statements.ts`; `client-contract.ts` gains `TaxClassificationDto`, `CreateTaxClassificationInputDto`, `AdvisorConfirmInputDto`, `MarkNeedsReviewInputDto`, `TaxYearAcknowledgementDto` and `CreateAcknowledgementInputDto`. `USED_ROUTES` gains the six routes of §56–§57 and the three acknowledgement routes of §58E Part 2, all in the pinned inventory and unchanged since b04aa8e (`git log b04aa8e..` over `api/tax-classifications.ts`, `api/tax-statements.ts`, `application` and `domains/taxation` is empty): the pin stays. No AfA route, no §58B route. The client refuses an answer that names another classification, source, property or year (`CLIENT_UNEXPECTED_RESPONSE`).
6. **Deviations.** (a) The list of acknowledgements is read on request („Kenntnisnahmen anzeigen“), not with the view, so a view stays one read (rule 2). (b) All four year flags whose entries the route acknowledges take „Zur Kenntnis nehmen“: `ATTRIBUTION_INPUT_CHANGED` (rule 8), `PROPERTY_PART_CHANGED` of §58G, `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` of §58N and `OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER` of §58Q (Entscheidung des Projektinhabers, 2026-12-26, on #614: „Ja, alle vier Hinweise bekommen „Zur Kenntnis nehmen“. … Vorgabe: Das Cockpit sendet je Eintrag genau `auditRecordId`, `kind` und `expectedFingerprint`, wie der Eintrag sie liefert, auch bei der Teil-Form von §58G; nichts wird umgeformt.“). Each entry is sent as it comes: §58G's with its `kind`, §58N's and §58Q's without one (their entries carry none); a moved item of §58G's part shape is shown with its two parts, §58N's and §58Q's entries move none. The refusal text of `SOURCE_NOT_COUNTED` names „die Quelle“, not „die Buchung“ (same decision, point 2). The item flag `ATTRIBUTION_INPUT_CHANGED` is shown as every item flag; the year flag carries every change. (c) A change's `kind`, the line (`taxCategory`) and the treatment are shown by their code or the cockpit's translation of code PR 1; no kind has German words yet. (d) The refusal texts by code (`CLASSIFICATION_SUPERSEDED`, `ADVISOR_CONFIRMED`, `SOURCE_NOT_COUNTED`, `RULE_NOT_REGISTERED`, `NO_APPLICABLE_RULE`, `CLASSIFICATION_EXISTS`, `NOT_CURRENT_CLASSIFICATION`, `CHANGE_NOT_FLAGGED`, `CHANGE_AMBIGUOUS`, `422 TREATMENT_NOT_ALLOWED`) are the cockpit's wording of what DE found and what the user can do in DE (ui-guide §6.13); any other code is named as sent. (e) The form hides the fields §56 refuses for the source (no `taxYear` and `refundOfYear` on a deposit closing, no `refundOfYear` on a WEG source, no `taxYear` on a Sonderumlage use); whether a line and a treatment fit is the backend's (`400 TAX_CATEGORY_TREATMENT_MISMATCH`, shown with its field). (f) The single tax-meaning reads of §55 and §58B are not used: the view's item already carries the meaning. (g) Commands are offered at the owner level too: a classification is the source's and an acknowledgement covers both levels (§58E).
7. **Tests** (12 new). `api/tax-years.test.ts` (3 new: the single read with its `ETag`, the history's query, `If-Match` and body of each review step and no key; „Neu einordnen“ with its key and without `If-Match`, another classification or source refused; the acknowledgements: the list, the create's body byte for byte with its key, the `200` no-op, the withdraw with `If-Match`, another year refused; the gate of test 9 now with the ten routes of „Steuern“, still none an AfA route). `ui/taxes/steuern-commands.test.tsx` (9: „Zur Prüfung markieren“ with the Rückfrage, `If-Match` from the `ETag`, one request for a second click and the view read again; a `412` keeping the reason, reading the classification and the view again and sending the new `ETag` next; confirm and advisor-confirm with their bodies and „Bereits so erfasst.“; „Neu einordnen“ with `supersedes` and the § 82b election, the same key for „Erneut senden“ and a new one for the next intent; the question-5 text; „Zur Kenntnis nehmen“ byte for byte with its key and the view read again; `412 ATTRIBUTION_CHANGE_DIFFERS` keeping the reason, an acknowledged entry without the command; the list on request with „Zurücknehmen“; the link to „Finanzierung“). Fixtures by the backend's own `classificationDto` and `acknowledgementDto` (`taxes/fixtures.test-support.ts`, loaded by path in the test only). `api/transactions.test.ts` leaves the classification routes to their gate. Mutations, each alone, every one red: `expectedFingerprint` re-computed in the browser (the byte-for-byte test); `If-Match` left out of the review steps (the review-step client test, the three review-step UI tests, and the gate, whose requests that test records) and of the withdraw (the acknowledgement client test, the list test and the gate); the `Idempotency-Key` reused across two intents of „Neu einordnen“ (the „Neu einordnen“ test); the view not read again after a command (six command tests); a `412` without the reload (the `412` test). The menu-entry and AfA-route mutations stay with code PR 1's tests, unchanged.
8. **No migration, no backend behaviour change, no change of `DEPRECIATION_RECORDING_ENABLED` or its stage; `ui-guide.md` unchanged.**

#### As implemented (VC-X-131, code PR 3)

The project owner's go, 2026-12-27, verbatim (point 1): „Steuern-Code-PR 3 (VC-X-131; 15-%-Prüfung, §6.11-Texte, Menüpunkt, deutsche Wörter für die Änderungsarten): Start-Go hiermit, wirksam mit dem Merge des B4-Code-PRs (VC-X-138). Kein weiteres Go nötig.“ With the owner's note of 2026-12-26 on #614: „Zwei Dinge für Code-PR 3, kein Grund für Änderungen jetzt: die Arten der Änderungen (`kind`) bekommen deutsche Wörter statt des Codes, und die §6.11-Texte kommen wie geplant mit.“ Rule 9 with question 8, rule 1's last path and the menu entry, question 12's sentence of §6.11, and the list of the amendment of 2026-12-26 of §58B (VC-X-138, rule 2); no AfA UI.

1. **The 15 % check (rule 9, `ui/taxes/AnschaffungsnaheCheck.tsx`).** `/steuern/erwerbe/{acquisitionId}` (a malformed id, a missing one or a further segment is not found without a request) reads `GET /acquisitions/{acquisitionId}/anschaffungsnahe-herstellungskosten` once and shows, as sent: the status („Über 15 %“, „Nicht über 15 %“, „Nicht berechenbar“; an unknown one by its code), `notComputableReason` by its code with „Hinweis von DE“, `transferDate`, the window („{from} bis {until}“), `percentOfBasis` and, when set and different, „bis {percentOfBasisUpper}“ (German decimal comma, the string as sent), `thresholdPercent` and `threshold` (and `thresholdWithUnclassified` when set), `sum` (and „bis {sumUpper}“ when it differs), the attributable amounts when `acquiredShare` is not `1/1`, `affectedYears` as links to the property's tax-year views, and `final`: „Vorläufig“ with each reason of `NOT_FINAL` (by its code with „Hinweis von DE“, `HAUSGELD_LINE_NOT_ITEMIZED` with its §6.11 text) or „Keine offenen Punkte nach den Regeln von DE“ with „Das ist keine steuerliche Prüfung.“. The lists, each entry with its date and tax year, source, `amountUsed`, the part in the window, line, treatment, state, `reason` (by its code with „Hinweis von DE“) and flags: „Gezählte Quellen“ (`sources`), „Nicht eingeordnet“ (`unclassified`), „Unbestimmt“ (`undetermined` and `unlinkedCapitalized`), „Nicht gezählt“ (`excluded`), „Außerhalb des Suchzeitraums“ (`outsideSearchRange`, when not empty), „Vergleichsbasis“ (`basis` as given). The check's flags other than `NOT_FINAL` are under „Hinweise“, each unjudged line's `PREDECESSOR_CLASSIFIED` below its `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`. Nothing is computed: no percentage, no remaining amount, no sum (string comparison only decides whether an upper bound is shown).
2. **The view's Acquisitions.** The tax-year view gains the section „15 %-Prüfung je Erwerb“ (before „Je Eigentümer“; „keine“ when empty): each entry of `acquisitions` with its id, status, window, „Vorläufig“ with `notFinalReasons` by their codes or „Keine offenen Punkte nach den Regeln von DE“, and the link „Zur 15 %-Prüfung“ to `/steuern/erwerbe/{acquisitionId}` (the entry's `href` names the route that page reads). „Erwerbe“ does not link to the check (question 8: only after its own go).
3. **The §6.11 texts (`ui/taxes/Hinweise.tsx`).** The six codes of test 8 show their text of ui-guide §6.11 word for word, with the values from `details` (Money and dates formatted, never computed), the code next to it and the `details` below as before (rule 6): `HAUSGELD_SHARE_CAPITALIZED` with the links „Zur 15 %-Prüfung des Erwerbs“ (`details.acquisitionId`) and to the position; `HAUSGELD_LINE_NOT_ITEMIZED` with one link per position of `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH` whose `cause` is `NOT_ITEMIZED`; `ASSESSMENT_CHANGE_175_AO` with its heading, the sentence of its `direction`, the closing sentence and its sources as links without amounts, never in error colour; `LINE_SHARE_DIFFERS` with the statement's second sentence when the flag is `INFORMATIVE`, else (an open flag on the capitalised item, and on the check's entry, which has no level) the item's; `PREDECESSOR_CLASSIFIED` with the link to the earlier version; `ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD` with „{percentOfBasis} bis {percentOfBasisUpper} %“ when the upper bound is set and different. A flag whose `details` lack a value its text needs (a `direction` other than the two, a `LINE_SHARE_DIFFERS` without its amounts, a pre-warning without its values) keeps the code with „Hinweis von DE“. The texts appear wherever the flag is: the view's items and year flags, the check's entries and flags.
4. **The unlinked `CAPITALIZED` sources (VC-X-138, rule 2).** `unlinkedCapitalized` is listed under „Unbestimmt“ after `undetermined`, each entry with its `reason` `CAPITALIZED_NOT_LINKED` by its code and the §6.11 text the owner gave his go for on this pull request (below); the same text stands with the reason of „Vorläufig“. (Entscheidung des Projektinhabers, 2026-12-27 (Abend), Punkt 4: „1. Text für CAPITALIZED_NOT_LINKED in §6.11: Go wie vorgeschlagen. Er passt zum heutigen API-Stand (#647, Boolean). Die Folge-Spec aus Punkt 7 ändert ihn mit eigenem Go. 2. Die 20 deutschen Wörter: Go, alle wie im PR. 3. Beschriftungen der Prüfseite (Statuswörter, Überschriften, Linktexte): Go wie im PR.“ The 20 words of item 6 and the check page's labels are as built.)
5. **Classifying on the check.** Each entry of the check has code PR 2's „Einordnen“ (rule 7), so „Die Einordnung können Sie in der 15 %-Prüfung des Erwerbs ansehen und ändern“ holds; `ClassifyItem` takes the fields it reads of an item (`ClassifiableItem`). The link to the Acquisition (`anschaffungsnaheAcquisitionId`) and the extension marker (`anschaffungsnaheExtension`) stay with the API (question 5).
6. **The kinds of a change in German words (`tax-labels.ts`, `Acknowledgements.tsx`).** Every kind the acknowledgement route takes (§58E Part 1's `CHANGE_KINDS`, §58G/§58I/§58P's `PART_CHANGE_KINDS`, and §58N's and §58Q's flag codes) has words, shown with the code in brackets, in the entries of a flag and in „Kenntnisnahmen des Jahres“; a kind without words shows its code. „Zur Kenntnis nehmen“ still sends the code as the entry gives it. The words are listed in the pull request for the owner.
7. **Menu and paths (rule 1).** „Steuern“ is in the menu after „Erwerbe“ (no `menu: false`); its `available` text names the 15 % check. `routing.ts` gains `taxAcquisitionId` and `taxCheckPath`.
8. **Contract, gate and pin.** The backend exports `checkDto` of `api/tax-meanings.ts` for types only, with unchanged output; `client-contract.ts` gains `AnschaffungsnaheCheckDto`. `USED_ROUTES` gains `GET /acquisitions/:acquisitionId/anschaffungsnahe-herstellungskosten`. **The pin moves from 24f8dd7 to fd7136e** (the merge of #647): the inventory is byte for byte the same (189 routes), but the check's DTO the cockpit now reads gained `unlinkedCapitalized` (VC-X-138), a classification gained `anschaffungsnaheExtension` (present only when marked) and a rent reconciliation `suggestionHint` and `olderOpenTerm` (VC-X-136, shown since its own PR), all additively. The client refuses a check that names another Acquisition (`CLIENT_UNEXPECTED_RESPONSE`). The Erwerbe gates are narrowed (`api/acquisitions.test.ts`, `api/acquisition-costs.test.ts`): „Erwerbe“ never reaches the check, and `depreciation`, `afa`, `building-value` and `cost-classif` stay forbidden in all of `USED_ROUTES`; the gate of „Steuern“ (`api/tax-years.test.ts`, test 9) now lists eleven routes and forbids the same AfA pattern.
9. **ui-guide §6.11.** The opening sentence changes (question 12), and the line for `CAPITALIZED_NOT_LINKED` is added (the owner's go on this pull request, item 4): „Die Texte gelten im Bereich „Steuern“, in der Steuerjahressicht und in der 15 %-Prüfung (Go des Projektinhabers für diese Texte, 2026-12-20; Satz geändert nach der Entscheidung des Projektinhabers vom 2026-12-26, Frage 12).“ No other ui-guide line.
10. **Deviations.** (a) The WEG area's paths need the WEG's id, which no flag names, so a link to a statement or a position goes to the area „WEG“ and names the statement (and position) by id. (b) A source of `ASSESSMENT_CHANGE_175_AO` that is not a statement line is named by its type and id: a split's id is not a booking's. (c) `ASSESSMENT_CHANGE_175_AO` and `HAUSGELD_SHARE_CAPITALIZED` are flags of the view, not of the check: test 8 shows them on the view, the other four on the check. (d) The check page's labels (section headings, field names, the status words, the link labels „Zur 15 %-Prüfung“, „Zur 15 %-Prüfung des Erwerbs“, „Frühere Fassung:“) are the cockpit's, as in code PRs 1 and 2; the pull request lists them. (e) A refusal of the check's read is shown as in every area (`ReadProblem`); the spec names no text of its own.
11. **Tests** (14 new). `ui/taxes/steuern-check.test.tsx` (13: the view's Acquisitions with status, window, reasons and the link; „keine“; the check's one read with every value as sent and every amount a field of the answer; `final`; `unlinkedCapitalized` under „Unbestimmt“; another Acquisition refused; a malformed id not found without a request; „Einordnen“ on an entry; the four §6.11 texts of the check with their values; the pre-warning with one percentage; the two view texts and `LINE_SHARE_DIFFERS` at the statement, `ASSESSMENT_CHANGE_175_AO` in both directions, not in error colour and without amounts; the fallback without values; every kind of the backend with words). `api/tax-years.test.ts` (1 new: the path, the answer as sent, another Acquisition refused; the gate with eleven routes). `ui/taxes/steuern-errors.test.tsx` and `routing.test.ts` (the path, the menu, the `available` text), `ui/shell.test.tsx` (the menu entry visible, after „Erwerbe“; the old assertion turned around). Fixtures by the backend's own `checkDto` (`taxes/check-fixtures.test-support.ts`, loaded by path in the test only). Mutations, each alone, every one red: the menu entry hidden again (`menu: false`; the shell, routing and paths tests); an AfA route added to `USED_ROUTES` (both gates); the percentage computed in the browser; `unlinkedCapitalized` dropped; the level of `LINE_SHARE_DIFFERS` ignored; another Acquisition accepted; the kinds' words dropped; the pre-warning's upper bound ignored; the check counted as a route of „Erwerbe“ (the narrowed gate); the not itemised positions without links; the two directions of § 175 AO swapped; the view's Acquisitions without the link; the §6.11 texts replaced by „Hinweis von DE“.
12. **No migration, no backend behaviour change, no change of `DEPRECIATION_RECORDING_ENABLED` or its stage.**
