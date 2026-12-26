# Implementation Backlog

**Project:** Vermieter Cockpit DE
**Version:** 0.1 (first draft)
**Status:** Living Document
**Document Type:** Implementation Backlog

---

# 1. Purpose & conventions

Concrete, agent-actionable work items, ordered to match `docs/roadmap.md`. This is a **living backlog**: items are added, split and closed as work proceeds.

One row per item, as decided by the project owner (Entscheidung des Projektinhabers, 2026-12-10, [`weiterfuehrung.md`](weiterfuehrung.md) §5 Etappe 1 and §6.1 E3): „eine Zeile = Kennung, Status, ein Satz, Link. Die Geschichte gehört in Spezifikation und PR.“

- **ID** `VC-<phase>-<n>` (e.g. `VC-1-03`); a follow-up or a part keeps its item's ID with a suffix (e.g. `VC-X-41 Part 2`).
- **Type:** `feature` · `infra` · `api` · `ui` · `docs` · `spec` · `decision` · `test`.
- **State:** short and exact, e.g. `todo`, `planned`, `specified, decided`, `in-progress`, `done (#PR, migration NNNN)`, `closed`. An open part, a condition or a gate (`after the go-live`, `not before enablement`, `built only when a real case needs it`) stays in the state until it is resolved.
- **Item:** one sentence saying what the item is.
- **Link:** the governing specification section, and the archive.

**History.** The full text of every row as it stood on 2026-12-21 (decisions, quotes, review notes, deviations, exits and blockers) is kept in the [archive](../archive/backlog-bis-2026-12-21.md); search it by ID. Later history lives in the specification ("As implemented") and in the pull request: a change of an item updates its row's state and pull request, and the sentence or the link only when they change.

Definition of done for every item: see `docs/development/coding-guidelines.md` §14 and `AGENTS.md` §37.

---

# 2. Phase 0 — Scaffold & compatibility baseline

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-0-01 | infra | done | Put the DE repository under version control with `.gitignore` and a commit convention. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-02 | decision | done | Choose the PostgreSQL access layer and the migration tool. | [coding-guidelines §2](coding-guidelines.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-03 | decision | done | Choose the decimal library, the validation library and the test runner. | [coding-guidelines §2](coding-guidelines.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-04 | infra | done | Yarn workspace, strict TypeScript configuration and the module skeleton (domains, integrations, api, shared). | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-05 | feature | done | `Money` value object over `NUMERIC` with the rounding policy. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-06 | feature | done | `MreClient` interface and auth adapter against the pinned MRE baseline `479d0ad`. | [mre-integration](../architecture/mre-integration.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-07 | infra | done | Docker Compose running MRE (MongoDB) and DE (PostgreSQL) together, with health endpoints for orchestration. | [betrieb.md](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-08 | feature | done | Realm-isolation middleware for every DE endpoint (`administrator` full access, `renter` none). | [mre-integration §47.1](../architecture/mre-integration.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-09 | test | done | Contract test against MRE's landlord `/api/v2` for the endpoints Phase 1 needs. | [mre-integration](../architecture/mre-integration.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-0-10 | infra | done | Migrations run at backend start with Kysely's `Migrator` and the baseline `0001_baseline`. | [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 0 exit:** DE health endpoint responds only for a valid MRE-authenticated identity within a Realm; migrations run; `Money` exact; both DBs orchestrated.

---

# 3. Phase 1 — MRE anchor + minimal cash ledger *(First Vertical Slice)*

Reference: `docs/project-brief.md` §7, `api-design.md`.

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-1-01 | feature | done | `PropertyReference` linking a DE reference to an MRE `Property` without duplicating it. | [api-design §21–§23](../architecture/api-design.md), [mre-integration §21.1](../architecture/mre-integration.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-02 | feature | done | Refresh the cached, non-authoritative MRE display data of a PropertyReference. | [api-design §23.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-03 | feature | done | `FinancialAccount` create and close, with IBAN check and the shared `Idempotency-Key` store. | [api-design §29.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-04 | feature | done | Create a manual cash-only `Transaction`. | [api-design §31.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-05 | feature | done | Bank-CSV import into normalized records, an `ImportBatch` and Transactions. | [api-design §32](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-06 | feature | done | Idempotent import by a versioned dedup identity; ambiguous matches become `needs_review`. | [data-model §70](../architecture/data-model.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-06a | feature | done | Review path for ambiguous import matches (`ImportReviewItem`, resolve `CREATE` or `SKIP`). | [data-model §20A](../architecture/data-model.md), [api-design §32](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-07 | feature | done | `TransactionSplit` set with the exact sum invariant. | [data-model §17.4/§18](../architecture/data-model.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-08 | feature | done | Confirm a transaction; immutable once `CONFIRMED`. | [domain-model §21](../architecture/domain-model.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-09 | test | done | Phase-1 invariant suite. | [invariant-suite](invariant-suite.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-10 | infra | done | Bank CSV adapter interface and the first format `generic-csv` v1. | [api-design §32.4](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-12 | feature | done (migration 0034) | `generic-csv` v2 with balance identity and a continuity report. | [api-design §32.5](../architecture/api-design.md), [data-model §70.6](../architecture/data-model.md), [ADR-043](../architecture/architecture-decisions.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-13 | feature | done (#107) | The import checks the file's own account IBAN (`422 ACCOUNT_IBAN_MISMATCH`). | [api-design §32.1a, §32.5](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-1-14 | feature | done (#108) | Column-mapping presets per bank, the first being `vr-banking`. | [api-design §32.5](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 1 exit:** see `docs/project-brief.md` §7 "Definition of done."

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-1-11 | feature | done (migration 0011) | Correct a confirmed transaction via a linked reversal and replacement (ADR-037). | [api-design §35](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Note:** VC-1-11 is a gated fast-follow and not part of the Phase-1 exit; its behaviour is fixed by ADR-037 and its contract by `api-design.md` §35 (implemented, §35.8, migration 0011).

---

# 3a. Phase 2 — Party, Ownership & Acquisition

Reference: `docs/roadmap.md` Phase 2, `docs/development/phase-2-plan.md` (decisions P2-D1…D11). Each item starts with a spec PR for its API section (as §35 for VC-1-11) unless the item says otherwise.

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-2-01 | feature | done (migration 0016) | `Party` create, read, list, amend and deactivate. | [api-design §19.1](../architecture/api-design.md), [phase-2-plan](phase-2-plan.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-02 | feature | done (migration 0017) | MRE tenant reference on a Party. | [api-design §20.1](../architecture/api-design.md), [mre-integration §20.1](../architecture/mre-integration.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-03 | feature | done (migrations 0018, 0019) | `Ownership` create, close, void, history and `asOf` read. | [api-design §26.1](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-04 | feature | done | Atomic ownership change (close and create in one transaction). | [api-design §26.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-05 | feature | done (migration 0020) | `Acquisition` create, read, list and cancel a draft. | [api-design §27.1](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-06 | feature | done (migration 0021) | `AcquisitionCost` and payment links of an Acquisition. | [api-design §27.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-07 | feature | done (migration 0022) | Acquisition confirmation creating the buyers' Ownerships. | [api-design §28.1](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-08 | feature | done (migration 0023) | Versioned land/building allocation as entered. | [api-design §27.3](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-09 | feature | done | Owner-level allocation read of an Acquisition, exact to the cent. | [api-design §27.4](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-2-10 | test | done | Phase-2 invariant suite and acceptance test ACC2. | [invariant-suite §15](invariant-suite.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 2 exit:** `docs/roadmap.md` Phase 2 — VC-2-07 + VC-2-09 + VC-2-04 together; shown end to end by ACC2 (`phase-2-acceptance.e2e.test.ts`, invariant-suite §15).

---

# 3b. Phase 3 — Financing

Reference: `docs/roadmap.md` Phase 3, `docs/development/phase-3-plan.md` (decisions P3-D1…D8). Each item starts with a spec PR for its API section, as in Phase 2.

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-3-01 | feature | done (migration 0024) | `Loan` create, read, list, amend and void. | [api-design §41.1](../architecture/api-design.md), [phase-3-plan](phase-3-plan.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-3-02 | feature | done (migration 0025) | `LoanTerms` periods (annuity and interest-only). | [api-design §41.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-3-03 | feature | done (migration 0026) | `LoanAllocation` sets of exact fractions over properties (ADR-038). | [api-design §41.3](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-3-04 | feature | done | Derived monthly loan schedule read, never stored. | [api-design §41.4](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-3-05 | feature | done (migration 0027) | Loan splits with `loanId` on `TransactionSplit` and a payment proposal. | [api-design §41.5](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-3-06 | feature | done (migration 0028) | Remaining debt (actual and planned) and lender statements. | [api-design §41.6](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-3-07 | feature | done (migration 0029) | Close a Loan, including refinancing. | [api-design §41.7](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-3-08 | test | done | Phase-3 invariant suite and acceptance test ACC3. | [invariant-suite §23](invariant-suite.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-3-09 | feature | done (#119) | Balance at the end of the fixed-rate period in the schedule and remaining-debt reads. | [api-design §41.4, §41.6](../architecture/api-design.md), [real-data-run F8](real-data-run.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 3 exit:** `docs/roadmap.md` Phase 3 — VC-3-03 + VC-3-05 + VC-3-06 together, shown end to end by ACC3 (`phase-3-acceptance.e2e.test.ts`, invariant-suite §23; VC-3-08).

---

# 3c. Phase 4 — Rent reconciliation write-back

Reference: `docs/roadmap.md` Phase 4, `docs/development/phase-4-plan.md` (decisions P4-D1…D8). Each item starts with a spec PR for its API section, as in Phases 2 and 3.

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-4-01 | feature | done (migration 0030) | `RentPaymentReconciliation`: manual match, read, list and release. | [api-design §37.1](../architecture/api-design.md), [phase-4-plan](phase-4-plan.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-4-02 | feature | done | Derived coverage reads per rent term and per Transaction. | [api-design §37.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-4-03 | feature | done (migration 0031) | Rent match suggestions: suggest, confirm and reject. | [api-design §37.3](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-4-04 | feature | done (migration 0032) | Write-back of a confirmed match to MRE as one marked payment, exactly once. | [api-design §37.4](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-4-05 | feature | done (migration 0033) | Removal of DE's payment from MRE after a release. | [api-design §37.5](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-4-06 | test | done | Phase-4 invariant suite and acceptance test ACC4. | [invariant-suite §29](invariant-suite.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-4-07 | feature | done (#125, migration 0036) | Rent suggestions for tenants who pay before the month. | [api-design §37.3](../architecture/api-design.md), [real-data-run F10](real-data-run.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 4 exit:** `docs/roadmap.md` Phase 4 — VC-4-01 + VC-4-03 + VC-4-04 together, shown end to end by ACC4 (`phase-4-acceptance.e2e.test.ts`, invariant-suite §29; VC-4-06).

---

# 3d. Phase 5 — Security Deposit

Reference: `docs/roadmap.md` Phase 5, `docs/development/phase-5-plan.md` (decisions P5-D1…D9). Each item starts with a spec PR for its API section, as in Phases 2–4.

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-5-01 | feature | done (migration 0037) | `SecurityDeposit` create, read, list, amend and void. | [api-design §47.1](../architecture/api-design.md), [phase-5-plan](phase-5-plan.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-5-02 | feature | done (migration 0038) | `securityDepositId` on splits. | [api-design §47.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-5-03 | feature | done | Derived deposit amounts and state from counted cash. | [api-design §47.3](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-5-04 | feature | done (migration 0039) | Closing a deposit and the comparison with MRE. | [api-design §47.4](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-5-05 | test | done | Phase-5 invariant suite and acceptance test ACC5. | [invariant-suite §30–§34](invariant-suite.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 5 exit:** `docs/roadmap.md` Phase 5 — VC-5-02 + VC-5-03 together, shown end to end by ACC5 (VC-5-05).

---

# 3e. Phase 6 — WEG

Reference: `docs/roadmap.md` Phase 6, `docs/development/phase-6-plan.md` (decisions P6-D1…D9). Each item starts with a spec PR for its API section, as in Phases 2–5.

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-6-01 | feature | done (migration 0040) | `Weg` and `WegMembership` with the Miteigentumsanteil. | [api-design §49](../architecture/api-design.md), [phase-6-plan](phase-6-plan.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-6-02 | feature | done (migration 0041) | WEG splits naming their unit, the `WEG_FUNDS` category type, the Wirtschaftsplan and the Hausgeld split proposal. | [api-design §49.3–§49.6](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-6-03 | feature | done (migration 0042) | The Jahresabrechnung with its cost lines and checks. | [api-design §50](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-6-04 | feature | done (migration 0043) | Ledger effects of a Jahresabrechnung: comparison and settlement proposal. | [api-design §51](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-6-05 | feature | done (migration 0044) | The Sonderumlage with paid and outstanding amounts derived from cash. | [api-design §51A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-6-06 | test | done | Phase-6 invariant suite and acceptance test ACC6. | [invariant-suite §35–§40](invariant-suite.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 6 exit:** `docs/roadmap.md` Phase 6 — VC-6-03 + VC-6-04 together, shown end to end by ACC6 (VC-6-06).

---

# 3f. Phase 7 — Taxation

Reference: `docs/roadmap.md` Phase 7, `docs/development/phase-7-plan.md` (decisions P7-D1…D9). Each item starts with a spec PR for its API section, as in Phases 2–6.

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-7-01 | feature | done (migration 0045) | Tax rule registry, category defaults and `TaxClassification` on splits. | [api-design §55–§58](../architecture/api-design.md), [phase-7-plan](phase-7-plan.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-7-02 | feature | done (migration 0046) | The tax year and the income side by § 11 EStG (`DE_CASH_TIMING@1`). | [api-design §58A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-7-03 | feature | done (migration 0047) | WEG money when spent, Erhaltungsaufwand vs. Herstellungskosten, the anschaffungsnahe check and § 82b distributions. | [api-design §58B](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-7-04 | feature | done (migration 0048) | The tax-year view per property and per owner: Einnahmen, Werbungskosten and the result. | [api-design §58C](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-7-05 | test | done | Phase-7 invariant suite and acceptance test ACC7. | [invariant-suite §41–§45](invariant-suite.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 7 exit:** `docs/roadmap.md` Phase 7 — VC-7-04 on the inputs of VC-7-01…03, shown end to end by ACC7 (`phase-7-acceptance.e2e.test.ts`, invariant-suite §45; VC-7-05): met for the classified cash on the PropertyReference; loan interest booked via a Loan is attributed through the Loan's allocation set valid on its booking date since VC-X-29 (api-design §58D), and flagged as not attributed (`LOAN_INTEREST_NOT_ATTRIBUTED`) only where no usable set covers that date; the AfA figure is delivered by Phase 8 (P7-D8; ACC8, invariant-suite §51), a provisional preview while productive recording is disabled.

---

# 3g. Phase 8 — Depreciation (AfA)

Reference: `docs/roadmap.md` Phase 8, `docs/development/phase-8-plan.md` (decisions P8-D1…D14). Each item starts with a spec PR for its API section, as in Phases 2–7. The VERIFY points of the plan's §3 gate the rule parameters of VC-8-02 and VC-8-03.

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-8-01 | feature | done (migration 0049) | The building as a `DepreciationAsset` with its rule `DE_AFA_BUILDING_LINEAR@1`. | [api-design §59](../architecture/api-design.md), [phase-8-plan](phase-8-plan.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-8-02 | feature | done (no migration) | The AfA schedule of a purchase, derived on read and never stored. | [api-design §59A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-8-03 | feature | done (migration 0051) | Capitalised costs as components of the building, and separate assets such as an Einbauküche. | [api-design §59B](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-8-04 | feature | done (migration 0052), recording disabled by default; productive enablement waits for the tax advisor's answers and a documented owner decision | Recorded, append-only AfA schedule versions behind the switch `DEPRECIATION_RECORDING_ENABLED`. | [api-design §60](../architecture/api-design.md), [freigabe-afa-erfassung](freigabe-afa-erfassung.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-8-05 | feature | done (no migration); productive figures stay a provisional preview until recording is enabled | The AfA in the tax-year view (`AFA_BUILDING`, `AFA_SEPARATE_ASSETS`, `final`). | [api-design §58C](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-8-06 | test | done (no migration); Phase 8 not marked done while productive recording is disabled (VC-X-35 + owner decision) | Phase-8 invariant suite and acceptance test ACC8. | [invariant-suite §48–§51](invariant-suite.md), [api-design §60](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |

**Phase 8 exit:** `docs/roadmap.md` Phase 8 — VC-8-02…04 feeding VC-8-05, shown end to end by ACC8 (VC-8-06; `phase-8-acceptance.e2e.test.ts`, invariant-suite §51); with it the AfA figure of Phase 7's exit (P7-D8). **Status:** Phase 8 implemented; productive recording disabled: the recording switch ships off, and until its productive enablement (api-design §60 "Turning it on": the advisor's answers, VC-X-35 green, a documented owner decision) the productive AfA is a provisional preview and no year with AfA is final.

---

# 4. Later-phase epics (blocked or spec-gated)

Listed for visibility; expand into items when their blocker clears.

| Epic | Phase | Gate |
|---|---|---|
| Party, Ownership, Acquisition | 2 | **expanded** into §3a (VC-2-01…10) |
| Loans + planned vs actual + `LoanAllocation` + remaining debt | 3 | **expanded** into §3b (VC-3-01…08, `phase-3-plan.md`) |
| Rent reconciliation suggest/confirm/write-back | 4 | **expanded** into §3c (VC-4-01…06, `phase-4-plan.md`) |
| Security Deposit domain | 5 | **expanded** into §3d (VC-5-01…05, `phase-5-plan.md`) |
| WEG (Wirtschaftsplan, Jahresabrechnung, Rücklage, Sonderumlage) | 6 | **expanded** into §3e (VC-6-01…06, `phase-6-plan.md`); `germany/weg.md` verified 29.10.2026 |
| Taxation (Werbungskosten, classification, versioned rules) | 7 | **expanded** into §3f (VC-7-01…05, `phase-7-plan.md`); `germany/taxation.md` + `germany/rent-and-operating-costs.md` verified 29.10.2026 (rules: ADR-041) |
| Depreciation (AfA schedules) | 8 | **expanded** into §3g (VC-8-01…06, `phase-8-plan.md`; all implemented, ACC8 in VC-8-06; productive recording disabled pending the tax advisor's answers, VC-X-35 and an owner decision); `germany/depreciation.md` verified 29.10.2026 |
| Investment metrics + snapshots + scenarios | 9 | ready (ADR-040 triggers, ADR-042 versioning) |
| Reports + dashboards | 9 | after 7–8; `product/reports.md`, `product/dashboards.md` |

---

# 5. Cross-cutting backlog (any phase)

| ID | Type | State | Item | Link |
|---|---|---|---|---|
| VC-X-01 | spec | done (29.10.2026) | Verify the four drafted `docs/germany/*` specs against current law with the verification checklist. | [germany/verification-checklist](../germany/verification-checklist.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-02 | decision | done (ADR-037–042) | Resolve the open ADRs 004/005/006/007/009/010. | [architecture-decisions](../architecture/architecture-decisions.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-03 | infra | in-progress; open: splitting the listed files (#191 Part B) and further migration checks | CI runs typecheck, lint, tests and the migration check on every change. | [ci-checks](ci-checks.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-04 | infra | done (#290, no migration) | Export of the Kassenbuch as CSV and of a property as JSON; in the cockpit the Kassenbuch download (#441) and „Daten exportieren (JSON)“ on the property detail (owner's decision of 2026-12-25). | [api-design §58S](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-05 | decision | done (MIT) | Finalize `LICENSE`. | [LICENSE](../../LICENSE), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-06 | test | ongoing | MRE-Baseline pflegen: MRE stays on `479d0ad`, security fixes as own minimal overlays, never code of 1.x. | [betrieb.md §11.7](betrieb.md), [mre-integration §55](../architecture/mre-integration.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-07 | infra | todo; TypeScript 7 is its own step | Upgrade TypeScript from 5.6 and raise `target`/`lib` from `ES2022` to `ES2024`. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-08 | infra | todo; once Yarn 3.3.0, TypeScript and Vitest are verified on Node 26 | Re-evaluate Node.js 26 LTS (ADR-032 Amendment). | [ADR-032](../architecture/technology-adrs.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-09 | infra | done (#291) | Every image and GitHub Action pinned by digest or commit SHA, updated by Dependabot. | [betrieb.md §11](betrieb.md), [ci-checks](ci-checks.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-10 | infra | done (#599; token cache issue #161; spec #597, Entscheidung des Projektinhabers, 2026-12-25); open (owner): the two-device check of `betrieb.md` §9.8 on the go-live day | Structured logging (JSON on stdout, request id) and a rate limit for `/api/v1`. | [api-design §93A](../architecture/api-design.md#93a-request-logging-and-a-rate-limit-for-apiv1-vc-x-10-implemented-no-migration), [mre-integration §47.1](../architecture/mre-integration.md), [betrieb.md §9.8](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-11 | infra | todo; before running more than one DE backend instance | Order MRE observations by a database clock instead of the DE process clock. | [api-design §23.2](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-12 | infra | done (#289, migration 0074) | Retention of `Idempotency-Key` records for 7 days, cleaned on start and daily. | [api-design §15](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-13 | infra | todo; measure first | Large bank imports hold one transaction and the account lock: measure, then chunk the write or move it to a job. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-14 | api | done | PropertyReference responses use `propertyReferenceId` instead of `id`. | [api-design §22–§23](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-15 | feature | done (migration 0012) | Reverse a confirmed Transaction without a replacement. | [api-design §35.9](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-16 | feature | done | Change or ignore an unconfirmed Transaction by explicit commands. | [api-design §31.3–§31.4](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-17 | test | done (migration 0014) | Database check that a reversal mirrors its original's splits. | [api-design §35.6](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-18 | api | done | Precise field path of a currency mismatch in `correct`. | [api-design §33, §35](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-19 | infra | done (migration 0015) | Cheaper reversal and replacement ids on the Transaction DTO, checked with `EXPLAIN`. | [api-design §30.1](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-20 | api | done | Optimistic concurrency with `If-Match` and `409 VERSION_CONFLICT`. | [api-design §16.1](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-21 | api | done; still open: the filters counterparty, unreconciled, needs review | Read a Transaction and the Transaction list with `ETag`. | [api-design §30.1](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-22 | infra | done (migration 0013) | Freeze `updated_at` and `version` of a confirmed Transaction. | [api-design §16.1](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-23 | infra | closed 2026-11-06 (issue #281) | Whether migrations adding invariant triggers check existing rows: not needed, production starts with an empty database. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-24 | infra | done (#297, migration 0076) | Pseudonymise the Party fields in AuditRecords ten years after the end of the creation year. | [api-design §58U](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-62 | infra | planned, not specified | Personal values in AuditRecords outside the Party history. | [api-design §58U](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-63 | infra | done (#516); the changeover on the Mac mini is the owner's | A database role for the service without `UPDATE`/`DELETE` on `audit_record`. | [api-design §58Z](../architecture/api-design.md), [betrieb.md §9.5](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-64 | infra | planned, not specified; after version 1 | `?include=audit` on the property export. | [api-design §58S, §58U](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-65 | infra | done (#324) | Zod 3 → 4. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-66 | infra | done (#325) | Express 4 → 5. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-67 | infra | done (#326) | Vitest 2 → 5. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-68 | infra | done (#328) | ESLint 9 → 10. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-25 | api | done (issue #160) | List and single reads of PropertyReferences and FinancialAccounts for the UI. | [api-design §23.3, §29.3](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-26 | infra | done (migration 0047) | Realm and name index for the PropertyReference and FinancialAccount lists. | [api-design §29.3](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-27 | feature | done (#269, migration 0068) | Maintenance paid from the Hausgeld in the anschaffungsnahe check. | [api-design §58M](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-28 | feature | done (migration 0060) | Acknowledging and widening attribution changes in the tax-year view. | [api-design §58E](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-29 | feature | done (no migration); open questions 2, 3, 5 and 7 stay proposals without a code change | Loan interest attributed in the tax-year view through the allocation set valid on the booking date. | [api-design §58D](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-30 | feature | done (migration 0050) | An existing owner's additional share as a confirmable Acquisition. | [api-design §28.1A, §59A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-31 | api | planned | Per-row `acquisitionId` in the §26.2 ownership change. | [api-design §26.2, §28.1A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-32 | feature | closed (merged into VC-X-37) | Record per purchase the depreciation method applied so far. | [api-design §59C](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-33 | feature | done (no migration) | The AfA start without `economicTransferDate` is not computable (`TRANSFER_DATE_MISSING`). | [api-design §59A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-34 | feature | done (migration 0066) | The anschaffungsnahe check without `economicTransferDate` is not computable. | [api-design §58K](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-35 | test | done (all four parts) | The open tests of VC-8-04, a prerequisite for enabling recording. | [api-design §60](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-36 | feature | done (migration 0055); follow-up of 2026-12-18: lock done (#548); the idempotency check before the lock done (with the code PR of VC-X-120) | Capitalised Loan interest (Bauzeitzinsen) and the AfA basis; for this portfolio capitalisation of Loan interest is excluded. | [api-design §59E](../architecture/api-design.md), [germany/steuerrecherche-2026-12-18](../germany/steuerrecherche-2026-12-18.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-37 | feature | done (migration 0053) | Never linear by default: a purchase is computed only in the standard case, with the method recorded. | [api-design §59C](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-38 | feature | done (migration 0058) | The date of performance (`performedOn`) for the anschaffungsnahe check and for capitalised items. | [api-design §59F](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-39 | feature | done (migration 0057) | No 10-day shift without a recorded due date. | [api-design §58F](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-40 | feature | done (#270, migration 0069) | Loan interest by periods of use, not by the booking date. | [api-design §58L](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-41 | feature | Part 1 done (migration 0056); Part 2 done (#251, migration 0061) | Shorter useful life from the evidence, and later costs over the remaining useful life. | [api-design §59G](../architecture/api-design.md), [freigabe-afa-erfassung](freigabe-afa-erfassung.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-42 | feature | done (migration 0054) | Acquisition costs enter the AfA basis only when classified. | [api-design §59D](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-43 | feature | done (#301, migration 0077); follow-up decided 2026-12-22 (S-F3): a set wholly outside letting from the end of letting, an open hint at the end of letting: VC-X-115 | A Loan partly used outside letting. | [api-design §58V](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-44 | feature | done (#294, migration 0075) | A plausibility warning on the land/building allocation. | [api-design §58T](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-45 | feature | specified and decided; stage 1 prepared; no productive enablement; open (owner): the release decisions for stages 2 and 3 | Release stages 1 to 3 for AfA recording (`DEPRECIATION_RECORDING_STAGE`). | [api-design §60A](../architecture/api-design.md), [freigabe-afa-erfassung](freigabe-afa-erfassung.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-46 | feature | planned (not before enablement) | Movable assets acquired 2006–2022 by `DE_AFA_MOVABLE_LINEAR@1`. | [api-design §59B](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-47 | docs | planned (with the first UI section of the tax-year view; not before enablement of the UI) | The German user texts of §58F's flags in `ui-guide.md`. | [api-design §58F](../architecture/api-design.md), [ui-guide](ui-guide.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-48 | feature | done (migration 0063) | Backdated allocation sets and voids as part changes of the tax year. | [api-design §58G](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-49 | feature | done (migration 0064) | Further silent inputs of the tax year: Loan closings and a deposit's reconciliations. | [api-design §58H](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-50 | feature | done (migration 0065) | A deposit's reopen and new closing, and split corrections, as attribution changes. | [api-design §58I](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-51 | feature | done (no migration) | An unattributed deposit closed anew since its classification is listed as not attributed. | [api-design §58J](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-52 | feature | done (migration 0067) | Recording the transfer of economic ownership on a `DRAFT` or `CONFIRMED` Acquisition. | [api-design §58N](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-53 | feature | done (#273, migration 0070) | `paymentIntervalMonths` on the Loan's terms. | [api-design §58O](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-54 | feature | done (#277, migration 0071) | Loan terms changes and Loan closings as part changes. | [api-design §58P](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-55 | feature | done (#279, migration 0072) | Extending a seller's Ownership closed on `contractDate − 1` up to the economic transfer. | [api-design §58Q](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-56 | feature | done (#535, migration 0083) | The anschaffungsnah maintenance share paid from the Hausgeld above 15 %. | [api-design §58M](../architecture/api-design.md), [ui-guide §6.11](ui-guide.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-57 | feature | done (#284, migration 0073) | The buyers' Ownerships begin at `economicTransferDate` on `confirm` (ADR-044). | [api-design §58R](../architecture/api-design.md), [ADR-044](../architecture/architecture-decisions.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-58 | infra | planned (not now) | Tailscale-Zertifikat statt `tls internal`. | [betrieb.md §9.3](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-59 | infra | planned; not a go-live prerequisite while the network is internal and reachable only over the VPN | MongoDB ohne Authentifizierung: give the pinned MRE MongoDB a user. | [betrieb.md §9.5](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-60 | infra | done (#286) | Persistent volumes for the MRE `pdfgenerator` uploads and PDFs. | [betrieb.md §1](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-61 | api | done (#316) | Unknown or repeated query parameters refused and named on every route. | [api-design §58W](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-69 | api | done (#318) | Unknown body fields named and refused. | [api-design §58X](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-70 | test | done (#347) | The cockpit's browser run with Playwright as its own CI job. | [ci-checks](ci-checks.md), [ui-guide §10](ui-guide.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-71 | api | planned, specified (in this row's archive text), not built; build only after the owner's Praxistest | `Retry-After` until the lease ends on `409 WRITE_BACK_IN_PROGRESS`. | [api-design §37.4, §37.5](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-72 | api | done (#375) | Choosing the Tenant and the term instead of typing them. | [api-design §37.7](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-73 | api | done (#374) | The lease's property in the rent split proposal. | [api-design §37.6](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-74 | api | done (#377, migration 0078) | `GET /imports`, the Realm's import batches. | [api-design §32.6](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-75 | api | done („Import und Vorschlag, Nachträge“) | The booking range (`firstBookingDate`, `lastBookingDate`) per import. | [api-design §32.6, §32.1a](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-76 | ui | done („Import und Vorschlag, Nachträge“) | Filters of „Bisherige Importe“ by account and open review cases. | [api-design §32.6](../architecture/api-design.md), [ui-guide](ui-guide.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-77 | api | done („Import und Vorschlag, Nachträge“; migration 0079) | Why a batch has no continuity report (`continuityMissing`). | [api-design §32.1a](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-78 | api | done („Import und Vorschlag, Nachträge“) | `skipped.decidedBefore` of a rent suggest run. | [api-design §37.6](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-79 | feature | planned, after the go-live, not now | Entwürfe über die Anmeldung retten, Anmeldung als Dialog über der Seite. | [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-80 | infra | done (#390) | MRE's landlord interface in the stack under `/landlord` (go-live prerequisite). | [betrieb.md §9.1.2](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-81 | api | done | Mietzuordnung in der Buchungsliste: rent matching state on each Transaction list item. | [api-design §30.1A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-82 | infra | done (#397) | MRE `pdfgenerator` as an overlay with the realm fix backported (go-live blocker of #396). | [betrieb.md §11.7](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-83 | infra | done (#398) | MRE hardening and automatic restart (go-live blocker). | [betrieb.md §9.9, §11.8](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-84 | infra | in-progress; parts 1–6 added, waiting for their first green runs; part 2's licence policy decided 2026-12-22 and added (ci/dependency-review-licenses) | Free security checks in CI for a public repository. | [ci-checks](ci-checks.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-85 | docs | prepared, not published; open (owner): Impressum and Datenschutz, Pages switched on, `SITE_PUBLISH` set, whether the number check blocks | Project site on GitHub Pages. | [projektseite](projektseite.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-86 | api | done (#447) | Mietabgleich-Monatsübersicht: every rent term of a month in one read. | [api-design §37.8](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-87 | api | done (#445); open: question 1 of the amendment (an expired `PENDING`, VC-X-96) | Offene Aufgaben auf der Übersicht, with the filter `mreWriteBackState`. | [api-design §37.1](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-88 | docs | done (#461) | Machbarkeits-Check für Weg C (one user interface, ADR-046). | [ADR-046](../architecture/architecture-decisions.md), [weiterfuehrung §6.1](weiterfuehrung.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-89 | docs | Landkarte done (#550); backlog cut done (#551); split of `api-design.md` by domain done, one domain per PR: parties (#552), property references (#553), rental contract references (#554), ownership (#555), acquisition (#556), ledger (#557), rent reconciliation (#558), financing (#559), security deposits (#560), WEG (#561), taxation (#562), depreciation (#563), audit (#565) | Etappe 1: the Landkarte, the shortened backlog, then `api-design.md` split by domain. | [weiterfuehrung §6.1](weiterfuehrung.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-90 | docs | done (#459) | Kein Upgrade auf MRE 1.x: Begründung und Sicherheitslage. | [betrieb.md §11.9](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-91 | feature | done (#482) | Objektart „Haus“ for renting out a whole house. | [api-design §37.11](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-92 | infra | done (#452) | Overlays als eigene Änderungen gegen die MIT-Basis. | [betrieb.md §11.7, §11.8](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-93 | infra | done (#458); gate case for the file-name cleanup: in a follow-up PR after rollout and publication of advisory GHSA-654p-4qvr-24w4 | pdfgenerator-Overlay: PDF-Route prüft Dokumentart, Term und Dateinamen. | [betrieb.md §11.8](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-94 | feature | done (#466) | Mieten-Monatsansicht im Cockpit, nur lesend (Weg C, step 1). | [api-design §37.9](../architecture/api-design.md), [ui-guide §6.6](ui-guide.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-95 | infra | done (#607; [api-design §93C](../architecture/api-design.md#93c-a-healthcheck-of-the-pdfgenerator-that-covers-chromium-vc-x-95-implemented-no-migration); go for the spec: Entscheidung des Projektinhabers, 2026-12-25; decision and start go for the code: Entscheidung des Projektinhabers, 2026-12-26; the manual log check stays until VC-X-132) | Healthcheck des `pdfgenerator`, der Chromium erfasst. | [betrieb.md §9.6.1](betrieb.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-96 | feature | planned, after the go-live | Show a write-back or removal whose `PENDING` lease has expired as open. | [api-design §37.4](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-97 | feature | done (#473, #474, #475) | Mieter und Objekte im Cockpit, nur lesend, mit Mietgeschichte (Weg C, step 2). | [api-design §37.10](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-98 | feature | done (#479, #481, #482) | Objekte bearbeiten im Cockpit, the first write path of Weg C (step 3). | [api-design §37.11](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-99 | docs | P1 display, P4 and P9 done (#495); P2 done in code; P3 specified as VC-X-123 (§ 6f EStG, promulgated 22.12.2026); P5 not built; P7 no; the stage-2 written-confirmation tick waits for the advisor | Follow-ups P1–P9 of the owner's tax research of 2026-12-13 and 2026-12-15. | [api-design §58Y](../architecture/api-design.md), [germany/recherche-2026-12-13](../germany/recherche-2026-12-13.md), [germany/steuerrecherche-2026-12-15](../germany/steuerrecherche-2026-12-15.md), [germany/beratungsfragen](../germany/beratungsfragen.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-100 | feature | done (#487, #488, #489, #493) | Zahlungsaufforderungen, Mahnungen und ihre PDFs im Cockpit, sending behind `DE_ALLOW_SENDING_EMAILS` (off). | [api-design §37.12](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-101 | feature | done (#527, migration 0081); the cockpit marking of the role waits on the decision on the AfA user interface | A later addition to a separate asset (`role: ADDITION`): residual value plus addition over the remaining months. | [api-design §59H](../architecture/api-design.md), [ui-guide §6.1](ui-guide.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-102 | feature | done (#501, migration 0080) | Switch to a shorter useful life at the Stichtag's month, not before the first open year. | [api-design §59I](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-103 | feature | done (#504, #505, #507, #508; browser tests #509) | Mietverträge bearbeiten im Cockpit (Weg C, step 5). | [api-design §37.13](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-104 | feature | planned; decided when the case first occurs in real operation | Kündigung zurücknehmen, which MRE at `479d0ad` cannot do. | [api-design §37.13](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-105 | test | done (#509) | Vertragseditor im Browser prüfen: the two browser tests §37.13 requires. | [api-design §37.13](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-106 | infra | planned, after version 1 | `DELETE` der Dienstrolle je Tabelle: keep `DELETE` only where the backend needs it. | [api-design §58Z](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-107 | infra | done (#520, #521) | `update.sh --status` in `compose-smoke`. | [owner-decisions §8](owner-decisions.md), [ci-checks](ci-checks.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-108 | feature | done (#548) | Hint `SHARE_REDUCTION_SPLIT_BY_CONTRACT` on a share reduction split over several purchases. | [api-design §59A](../architecture/api-design.md), [germany/steuerrecherche-2026-12-18](../germany/steuerrecherche-2026-12-18.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-109 | feature | planned, built only when a real case needs it | Optional flag „Übergang zu Tagesbeginn“ for the anschaffungsnahe window. | [germany/steuerrecherche-2026-12-18](../germany/steuerrecherche-2026-12-18.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-110 | feature | done (#530, migration 0082; question 8 in #531) | §59F: progress at 31.12. and `verified: true` for the owner's start. | [api-design §59F](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-111 | feature | done (#538, migration 0084) | §59I release text with the three values. | [api-design §59I](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-112 | feature | planned, built only when a real case needs it | Input for values deviating from DE's computation in the §59I release. | [api-design §59I](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-113 | feature | done (#548) | Hint `DISTRIBUTION_82B_PERIOD_DIFFERS` on § 82b distributions with different periods. | [api-design §58B](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-114 | feature | done (#574; [api-design §59J](../architecture/api/depreciation.md#59j-a-purchase-price-share-for-a-movable-asset-at-acquisition-vc-x-114-implemented-migration-0086), migration 0086; recording a purchase part refused until a spec of its own) | Purchase-price share for an existing movable asset at acquisition: the buyer assigns a share K of the price to an existing asset; K reduces the building basis of the acquisition (§28) and is depreciated as the buyer's own item of that asset over the remaining useful life from the buyer's month of acquisition (§59B, P8-D8). Open questions for the spec: where it is entered (§28 or §59B), the remaining useful life as a statement with evidence or from the asset's end date, the release stage. Closes the gap of S-F1; then `ADDITION_OWNER_START_TO_VERIFY` becomes informative. | [Abgleich 22.12.2026](../germany/steuerrecherche-2026-12-22-abgleich.md), [api-design §59H](../architecture/api/depreciation.md) |
| VC-X-115 | feature | done (code PR, migration 0085; [§58V amendment of 2026-12-22](../architecture/api/financing.md), "As implemented (VC-X-115)") | A Loan after the end of letting: a set wholly outside letting from the end of letting, the open review `LOAN_LETTING_ENDED_REVIEW` with a proposed ratio, the sentence on when a new set is recorded (Entscheidung des Projektinhabers, 2026-12-22, F2 and F3). Built with migration 0085 and the read `GET /loans/{loanId}/reviews/letting-ended`. | [Abgleich 22.12.2026](../germany/steuerrecherche-2026-12-22-abgleich.md) |
| VC-X-116 | infra | planned, only when needed (Entscheidung des Projektinhabers, 2026-12-22) | Dependency Review's licence policy from `deny-licenses` to `allow-licenses`, with the licences then in `yarn.lock`, once a major update of `actions/dependency-review-action` removes the deprecated `deny-licenses` (the check then fails visibly on that pin pull request). | [ci-checks](ci-checks.md) row 2, [owner-decisions §10](owner-decisions.md) |
| VC-X-117 | api | planned, no hurry (Entscheidung des Projektinhabers, 2026-12-22); the way: #623 step 2 (Anweisung des Projektinhabers, 2026-12-26, C1: „#623 Schritt 2 wird der Weg für VC-X-117: Codelisten je Bereich als Typ über client-contract.ts, bereichsweise bei ohnehin anstehender Arbeit.“) | Error codes for enum values made uniform: `lettingEnd` answers `INVALID_ENUM` (§58V amendment of 2026-12-22, as specified), every `z.enum` elsewhere `INVALID_FORMAT`. Needs a spec PR (it changes answers). The way (#623 step 2): per area a list of the backend's error codes, exported as a type through `api/client-contract.ts`, and the cockpit's texts bound to it, so that a missing text or a code the backend does not send fails the typecheck; area by area, when work is due there anyway. Step 1 (`ASSET_VOID`) is #630. | [§58V amendment, As implemented 2](../architecture/api/financing.md), [#623](https://github.com/DanielUtsch85/vermieter-cockpit/issues/623) |
| VC-X-118 | test | done (#576; Entscheidung des Projektinhabers, 2026-12-23: the higher timeout first) | The migration down tests (0047, 0049, 0052, 0081 and others with a long down chain) time out at 30 s under the full parallel run, repeatedly: a test set-up problem. Fix e.g. by a separate run or a higher timeout only for these files; no test skipped. | #572 |
| VC-X-119 | feature | done (#577; Entscheidung des Projektinhabers, 2026-12-23; [api-design §60B](../architecture/api/depreciation.md#60b-recorded-versions-with-a-purchase-part-vc-x-119-implemented-migration-0087); a prerequisite of stage 3) | A recorded schedule version (§60) with a purchase part (§59J): how the part, its inputs and its entries are stored in a version, so that a run with one records instead of being refused `SCHEDULE_NOT_COMPLETE` with `PURCHASE_PART_NOT_RECORDABLE`. | [api-design §59J](../architecture/api/depreciation.md), [freigabe-afa-erfassung.md](freigabe-afa-erfassung.md) |
| VC-X-120 | feature | done (code PR; Entscheidung des Projektinhabers, 2026-12-23: questions 1 and 3 as proposed, question 2 always `[]`; [api-design §27.4 amendment](../architecture/api/acquisition.md#amendment-the-movable-parts-of-59j-vc-x-120-implemented-no-migration)) | The allocation per owner (§27.4, `GET /acquisitions/{id}/owner-allocation`) with the movable parts of §59J: today it derives the total as land + building, so with a part K the total is K lower than §27.3's and the owners' shares of K are missing. Nothing tax-relevant reads it (the part's AfA is in the separate asset's schedule), and the cockpit does not read the route. | [api-design §59J](../architecture/api/depreciation.md) "As implemented" 10 (g) |
| VC-X-121 | feature | done (#584; Entscheidung des Projektinhabers, 2026-12-23: questions 1–7 as proposed, go for the code PR 2026-12-23; [§58V amendment of 2026-12-23](../architecture/api/financing.md#amendment-of-2026-12-23-the-cockpit-for-a-loan-after-the-end-of-letting-vc-x-121-implemented-no-migration)) | The cockpit for a Loan after the end of letting (VC-X-115): the review at the Loan, the ratio proposal with the usable proceeds, a set wholly outside letting with self-use, `lettingEnd` on sets. Cockpit only; the ui-guide passage with the owner's go on the spec PR (Entscheidung des Projektinhabers, 2026-12-23: the order). | [api-design §58V](../architecture/api/financing.md) |
| VC-X-122 | feature | decided (Entscheidung des Projektinhabers, 2026-12-25: „VC-X-122, bewegliche Anteile: Variante B … VC-X-122 ist damit entschieden.“; in VC-X-128, question 1: the parts read only, carried over unchanged by a new allocation, no depreciation route; variant A is VC-X-129; before: an open question of VC-X-128, deferred on 2026-12-23: „Variante C, zurückstellen“) | The cockpit for the purchase-price allocation with movable parts (§59J, VC-X-114) and the choice of a depreciation asset (`SEPARATE_ASSET`) for each part. Question 1 of the area „Erwerbe“ presents variants A to C anew on the state of §59J (migration 0086). | [api-design §58T, amendment of 2026-12-25](../architecture/api/acquisition.md#amendment-of-2026-12-25-the-cockpits-area-erwerbe-vc-x-128-decided-no-migration), [api-design §59J](../architecture/api/depreciation.md), [ui-guide §3.1](ui-guide.md) |
| VC-X-123 | feature | done (#590; the owner's go of 2026-12-24; no migration) · decided (Entscheidung des Projektinhabers, 2026-12-23: questions 1–6 as proposed; [§58T amendment of 2026-12-23](../architecture/api/acquisition.md#amendment-of-2026-12-23--6f-estg-the-allocation-regime-by-the-contract-date-vc-x-123-decided-no-migration)) | § 6f EStG (JStG 2026, BGBl. 2026 I Nr. 408, in force 2026-12-23): the allocation regime of an Acquisition derived from its contract date (`BFH_CASE_LAW` to 2026-12-22, `ESTG_6F` from 2026-12-23, § 52 Abs. 14b), as a small pinned rule; two informative hints; no figure changes. VC-X-99 P3 (Entscheidung des Projektinhabers, 2026-12-23: go for the spec PR). | [api-design §58T](../architecture/api/acquisition.md), [germany/estg-6f-jstg-2026](../germany/estg-6f-jstg-2026.md) |
| VC-X-124 | feature | done (#585, #591; go to start of code PR 1 on 2026-12-23, of code PR 2 on 2026-12-24) (Entscheidung des Projektinhabers, 2026-12-23: questions 1–6 as proposed; [§41 amendment of 2026-12-23](../architecture/api/financing.md#amendment-of-2026-12-23-the-cockpits-step-f4-correction-and-closing-vc-x-124-decided-no-migration)) | The cockpit's step F4 of Issue #409: correct, close and void a Loan; void the last terms period, the last allocation set and a bank confirmation, each with a confirmation and a required reason; read, record and withdraw the tax confirmation of an allocation set. Not the construction-period interest. Cockpit only; the ui-guide §6.8 passage with the owner's go on the spec PR (Entscheidung des Projektinhabers, 2026-12-23: F4 first, then Kautionen). | [api-design §41](../architecture/api/financing.md), [ui-guide §6.8](ui-guide.md) |
| VC-X-125 | feature | done: code PR 1 (#586, the area with its commands) and code PR 2 (#589, the split editor, the menu entry and the links from „Mieter“) (Entscheidung des Projektinhabers, 2026-12-23: questions 1–6 as proposed; [§47 amendment of 2026-12-23](../architecture/api/security-deposit.md#amendment-of-2026-12-23-the-cockpits-area-kautionen-vc-x-125-decided-no-migration)) | The cockpit's P1 area „Kautionen“: list, detail, create, correct, close, reopen and void a deposit, the MRE comparison on request, and the deposit choosable in a booking's split editor. Cockpit only; the ui-guide §6.9 passage with the owner's go on the spec PR (Entscheidung des Projektinhabers, 2026-12-23: F4 first, then Kautionen). | [api-design §47](../architecture/api/security-deposit.md), [ui-guide §6.9](ui-guide.md) |
| VC-X-126 | bug | done (#588; Entscheidung des Projektinhabers, 2026-12-24, [api-design §16.2](../architecture/api-design.md#162-caching-and-conditional-reads-vc-x-126); found by #584, review of 2026-12-23; spec decision of the owner, 2026-12-23: `Cache-Control: no-store` on every answer, no `304` on reads with derived fields, the `ETag` stays the version) | `GET /loans/{loanId}`: the `ETag` is the Loan's version only, but the answer's `reviews` change with its allocation sets without a new version; a conditional GET (`If-None-Match`) is answered `304` with a stale state, to every client and cache. Check whether other reads with derived fields (e.g. deposits with their figures, Loans with their debt) are affected the same way. The cockpit already sends `cache: 'no-store'` (VC-X-121, As implemented 10). The rule and its open questions: §16.2. | [api-design §16.2](../architecture/api-design.md#162-caching-and-conditional-reads-vc-x-126), [financing §41.1](../architecture/api/financing.md) |
| VC-X-127 | feature | done (#593, #594, #595): code PR 1 in #593 (WEGs, memberships, Wirtschaftspläne, the menu entry hidden); code PR 2 in #594 (Jahresabrechnung with the comparison, Sonderumlagen; go to start on 2026-12-24: „Go für WEG-Code-PR 2, Code-PR 3 später“); code PR 3 in #595 (the split editor with Jahresabrechnung and Sonderumlage, the Hausgeld and settlement proposals, the menu entry visible; go to start on 2026-12-24: „In 4 Stunden kannst du mit Code-PR 3 beginnen“) (Entscheidung des Projektinhabers, 2026-12-24: questions 1–8 as proposed, with three additions; go to start of code PR 1 on 2026-12-24; [§51A amendment of 2026-12-24](../architecture/api/weg.md#amendment-of-2026-12-24-the-cockpits-area-weg-vc-x-127-decided-no-migration); go for the spec PR: Entscheidung des Projektinhabers, 2026-12-24, „Spec-PR WEG als nächster P1-Bereich: Go, Beginn nach Merge von F4 Teil 2.“) | The cockpit's P1 area „WEG“: WEGs, memberships, Wirtschaftspläne, Jahresabrechnungen with the comparison, Sonderumlagen with their uses, and in a booking's split editor the choice of a statement or assessment and the Hausgeld and settlement proposals. Cockpit only; the backend of §49–§51A is built. Not the tax meanings (taxation.md §58B). The ui-guide §6.10 passage with the owner's go on the spec PR. | [weg.md §49–§51A](../architecture/api/weg.md), [ui-guide §6.10](ui-guide.md) |
| VC-X-128 | feature | done (Entscheidung des Projektinhabers, 2026-12-25: questions 1–9 as proposed, the go for ui-guide §6.12 in the version of ac4cf39; [api-design §58T, amendment of 2026-12-25](../architecture/api/acquisition.md#amendment-of-2026-12-25-the-cockpits-area-erwerbe-vc-x-128-decided-no-migration)); code PR 1 (the list, create, the Überblick with its commands, the tab „Eigentum“, the ownership page, the pin move; the menu entry hidden) done (go to start on 2026-12-25: „Start-Go für Code-PR 1 … Beginn nach Merge von #596“; [As implemented (VC-X-128, code PR 1)](../architecture/api/acquisition.md#as-implemented-vc-x-128-code-pr-1)); code PR 2 (the tabs „Kosten und Zahlungen“ and „Aufteilung“, question 1 as variant B; the menu entry hidden) done (the owner's go on 2026-12-25: „Go 🚀“; [As implemented (VC-X-128, code PR 2)](../architecture/api/acquisition.md#as-implemented-vc-x-128-code-pr-2)); code PR 3 (the tab „Verteilung je Eigentümer“, the loan's link to its Acquisition, the browser walk, the menu entry) done (the owner's go on 2026-12-25: „Go für alle vier“; [As implemented (VC-X-128, code PR 3)](../architecture/api/acquisition.md#as-implemented-vc-x-128-code-pr-3)); **done** | The cockpit's P1 area „Erwerbe“: Acquisitions with confirmation, cancel, economic transfer and alignment, the ownership change of a purchase and the ownership of a property, costs and payment links, the land/building allocation with its flags and § 6f hints, the split per owner; VC-X-122 as question 1. Cockpit only; no AfA; the ui-guide §6.12 passage with the owner's go on the spec PR. | [api-design §27–§28](../architecture/api/acquisition.md), [ownership §25–§26](../architecture/api/ownership.md), [ui-guide §6.12](ui-guide.md) |
| VC-X-129 | feature | planned, waits on the AfA-UI decision (Entscheidung des Projektinhabers, 2026-12-25: „Neue Backlog-Zeile für Variante A, gekoppelt an die Entscheidung zur AfA-Oberfläche.“) | Variant A of VC-X-122 in the area „Erwerbe“: the form of a new land/building allocation also takes movable parts, the depreciation asset chosen from the property's existing `SEPARATE_ASSET` assets, never created in the cockpit. Not before the owner decides on the AfA UI (deferred, 2026-12-24). | [api-design §58T, amendment of 2026-12-25](../architecture/api/acquisition.md#amendment-of-2026-12-25-the-cockpits-area-erwerbe-vc-x-128-decided-no-migration), [api-design §59J](../architecture/api/depreciation.md) |
| VC-X-130 | infra | **done (#606)**: decided in #603 (Entscheidung des Projektinhabers, 2026-12-26: all nine questions as proposed), built in #606 ([api-design §93B](../architecture/api-design.md#93b-a-rate-limit-for-the-mre-sign-in-in-caddy-vc-x-130-implemented-no-migration)); priority before any release of the installation outside the home network (Entscheidung des Projektinhabers, 2026-12-25, [api-design §93A](../architecture/api-design.md#93a-request-logging-and-a-rate-limit-for-apiv1-vc-x-10-implemented-no-migration) question 6: „Neue Backlog-Zeile: Ratenbegrenzung für den MRE-Sign-in in Caddy (eigenes Image mit Rate-Limit-Modul), Priorität vor jeder Freigabe der Installation außerhalb des Heimnetzes.“) | A rate limit for the MRE sign-in (`/api/v2/authenticator/landlord/signin`) in Caddy, with its own Caddy image that carries a rate-limit module; outside VC-X-10, which limits only `/api/v1`. | [api-design §93A](../architecture/api-design.md#93a-request-logging-and-a-rate-limit-for-apiv1-vc-x-10-implemented-no-migration) rule 14, [betrieb.md §9.8](betrieb.md) |
| VC-X-131 | feature | decided (#604); code PR 1 done (#612), code PR 2 next (needs its own go) (go for the spec PR: the project owner in the chat, 2026-12-25: „Go für alle vier“, point 2 „Spec-PR „Steuerjahr“ im Cockpit ohne AfA-Teile“; decided by the project owner on 2026-12-26, questions 3 and 7 with deviations, the go for ui-guide §6.13 and the start go for code PR 1 after the merge; [§58C, amendment of 2026-12-25](../architecture/api/taxation.md#amendment-of-2026-12-25-the-cockpits-area-steuern-vc-x-131-specified-no-migration)) | The cockpit's area „Steuern“ (P2, after „Erwerbe“): the tax-year view per property and owner, classifying, acknowledgements and the 15 % check per Acquisition, without the AfA parts (deferred, Entscheidung des Projektinhabers, 2026-12-24 and 2026-12-25); twelve questions decided: the result and the Werbungskosten total only before AfA, otherwise a sentence without an amount; „Keine offenen Punkte nach den Regeln von DE“; ui-guide §6.13 in place. No backend change, no migration. | [taxation.md, §58C amendment of 2026-12-25](../architecture/api/taxation.md#amendment-of-2026-12-25-the-cockpits-area-steuern-vc-x-131-specified-no-migration) |
| VC-X-132 | docs | planned, after the first update on the Mac mini with the healthcheck of VC-X-95 (Entscheidung des Projektinhabers, 2026-12-26, question 5 of [api-design §93C](../architecture/api-design.md#93c-a-healthcheck-of-the-pdfgenerator-that-covers-chromium-vc-x-95-implemented-no-migration): „Die manuelle Log-Prüfung in betrieb.md §9.6.1 bleibt, bis das erste Update auf dem Mac mini mit dem Healthcheck durchgelaufen ist; danach wird sie durch den Satz ersetzt, was im Log zu lesen ist.“) | In `betrieb.md` §9.6.1 the bullet „Nach jedem Update prüfen …“ (the manual check of the `pdfgenerator` log for a failed Chromium start) is replaced by one sentence on what to read in the log when the `pdfgenerator` is `unhealthy`, and the matching sentence of §9.6.2 goes; the project owner reports the first update on the Mac mini with the healthcheck. | [betrieb.md §9.6.1](betrieb.md) |
| VC-X-133 | infra | planned, waits on an upstream release (Entscheidung des Projektinhabers, 2026-12-26, K2 of #606: „Backlog-Zeile: Ausnahme entfernen beim ersten Release von Caddy oder `caddy-ratelimit`, das ohne verwundbares go-jose v3 auskommt; Dependabot schlägt die Anhebungen weiter vor, 4-Tage-Regel gilt.“) | Remove the named advisory exception `allow-ghsas` (GHSA-mgcc-cww5-fp2q, GHSA-4w3g-jfj2-cw2q, GHSA-vvm8-gf78-28g4) from Dependency Review with the first release of Caddy or `caddy-ratelimit` whose module set no longer needs a vulnerable `github.com/go-jose/go-jose/v3`. Dependabot keeps proposing the bumps of `deploy/caddy` (`docker` and `gomod`); each round needs the owner's OK, cooldown 4 days. | [ci-checks.md row 2](ci-checks.md), [api-design §93B](../architecture/api-design.md#93b-a-rate-limit-for-the-mre-sign-in-in-caddy-vc-x-130-implemented-no-migration), `.github/workflows/dependency-review.yml` |
| VC-X-136 | feature | planned, spec PR (B2) after VC-X-135 (Anweisung des Projektinhabers, 2026-12-26, B2 zu #615) | Rent reconciliation: a payment's text that names exactly one open month wins, also outside the booking window; a text that contradicts all matches gives no suggestion; a text naming no month while an older month of the same tenant is open gives at most `MEDIUM` with a hint. Open questions for the spec: which spellings of a month are read, and two months named. | [#615](https://github.com/DanielUtsch85/vermieter-cockpit/issues/615) |
| VC-X-137 | feature | planned, spec PR (B3) after VC-X-136 (Anweisung des Projektinhabers, 2026-12-26, B3 zu #616) | Returned direct debit, first stage: confirming an outflow with a rent category opens a hint at the rent reconciliation „Miete zurückgebucht, Zuordnung prüfen“, with links to the matches of the same IBAN and amount. No automatic release, no change to MRE. Open question for the spec: when the hint ends. | [#616](https://github.com/DanielUtsch85/vermieter-cockpit/issues/616) |
| VC-X-138 | feature | planned, spec PR (B4) after VC-X-137; Steuern code PR 3 waits on it (Anweisung des Projektinhabers, 2026-12-26, B4 zu #619) | 15 % check: a `CAPITALIZED` expense in the three-year window without a link to the acquisition shows as „unbestimmt“ and keeps the result open (`final` false) until the user classes it as an extension (does not count) or as counting. A standard raise counts (BFH IX R 25/14; Recherche 2026-12-13). The question to the tax advisor comes with the spec into beratungsfragen.md. | [#619](https://github.com/DanielUtsch85/vermieter-cockpit/issues/619) |
| VC-X-139 | feature | planned, spec PR (B5) after VC-X-138 (Anweisung des Projektinhabers, 2026-12-26, B5 zu #620) | Interest under co-ownership: §58D decision 3 stays for now. An open point at owner level „Zurechnung der Zinsen zu prüfen“ when not every owner of the property is a borrower; the year is then not final. No change to the distribution without the firm's answer; the question with BFH IX R 2/24 comes with the spec into beratungsfragen.md. | [#620](https://github.com/DanielUtsch85/vermieter-cockpit/issues/620) |
| VC-X-140 | ui | planned, spec PR (B6) after VC-X-139, with #625 step 1 as a small PR before it; #625 step 2 goes with it (Anweisung des Projektinhabers, 2026-12-26, B6 zu #621, C3 zu #625) | Cockpit forms: one shared Rückfrage on an open draft for the menu, Zurück and reload; on an expired session the sign-in over the page instead of replacing it; another account discards the page; drafts only in memory, never in localStorage or the URL. Before it, #625 step 1: the shared form parts to `ui/forms/`, no change of behaviour. | [#621](https://github.com/DanielUtsch85/vermieter-cockpit/issues/621) |
| VC-X-141 | test | planned, spec PR (B7) after B1–B6, before the go-live (Anweisung des Projektinhabers, 2026-12-26, B7 zu #622) | Wiring: one function that wires every command (name and interface proposed by the spec); `main.ts` keeps configuration, start checks, start and shutdown; the acceptance tests call the same function and rebuild nothing; tests that read `main.ts` as text go where a call checks the same. A test that tells declining from releasing a rent match apart. No container framework. | [#622](https://github.com/DanielUtsch85/vermieter-cockpit/issues/622) |
| VC-X-142 | api | planned, after the go-live; decision then (Anweisung des Projektinhabers, 2026-12-26, C2 zu #624) | Refusals passed on as a value instead of about 250 error classes. | [#624](https://github.com/DanielUtsch85/vermieter-cockpit/issues/624) |
| VC-X-143 | infra | planned, after the go-live (Anweisung des Projektinhabers, 2026-12-26, C4 zu #626; step 1 is A3) | The remaining rules of the tax year out of the Postgres adapter (`tax-year-depreciation.ts`, `tax-year-reads.ts`) into a pure module; needs a decision on §59B (taxation and depreciation meet only in `infrastructure/`) and `architecture.test.ts`. Step 1, the one place of §59A's listed purchase, is A3. | [#626](https://github.com/DanielUtsch85/vermieter-cockpit/issues/626) |
| VC-X-144 | api | planned, after the go-live, low (Anweisung des Projektinhabers, 2026-12-26, C5 zu #627) | The same preamble of the routes (query, id, version, body, error, command) written once. | [#627](https://github.com/DanielUtsch85/vermieter-cockpit/issues/627) |
| VC-X-145 | infra | planned, after the go-live, low (Anweisung des Projektinhabers, 2026-12-26, C6 zu #629) | Columns per table described once in the Postgres repositories. Before the go-live only the alternative: per table a test that writes and reads a record with every field. | [#629](https://github.com/DanielUtsch85/vermieter-cockpit/issues/629) |
| VC-X-45 follow-up | feature | done (#243) | Release stages: the second round of decisions. | [api-design §60A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-41 follow-up | feature | done (#244, migration 0059) | The release evidence and the Stichtag's bound. | [api-design §59G](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-39 follow-up | test | done | The 10-day proposal at the owner level (tests only). | [api-design §58F](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-45 follow-up 2 | feature | done (#246) | The start of `SEVERAL_PURCHASES_PARTIAL_SALE`. | [api-design §60A](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-38 follow-up | feature | done | The performance check's open points. | [api-design §59F](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-39 follow-up 2 | test | done | The 10-day proposal's amounts at the owner level (tests only). | [api-design §58F](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-38 Part 2 | feature | done (migration 0062); a source begun before the transfer stays refused, pending the owner's and the advisor's decision | A split treatment on one classification for a source straddling the anschaffungsnahe window's end. | [api-design §59F](../architecture/api-design.md), [germany/beratungsfragen](../germany/beratungsfragen.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-41 Part 2 | feature | done (#251, migration 0061) | The residual value over the remaining useful life. | [api-design §59G](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |
| VC-X-04 Part 2 | infra | planned, not specified | The Realm-wide complete export. | [api-design §58S](../architecture/api-design.md), [archive](../archive/backlog-bis-2026-12-21.md) |

---

# 6. Notes

- Do not pull a blocked item forward by inventing the missing ADR or German rule; open the decision first (`AGENTS.md` §32–33).
