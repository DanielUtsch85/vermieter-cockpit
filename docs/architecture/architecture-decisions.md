# Architecture Decisions

**Project:** Vermieter Cockpit DE *(working title)*  
**Version:** 0.3  
**Status:** Living Document

**MRE Integration Revision:** Consolidated after inspection of the actual MRE domain model and aligned with `mre-integration.md`, `domain-model.md`, `data-model.md`, `glossary.md`, `api-design.md`, `data-flow.md`, and `technology.md`.

**Technology Revision:** v0.3 closes the initial technology decisions for DE persistence, process structure, runtime/toolchain, Money representation, authentication, document storage, and repository/upstream strategy.

---

# 1. Purpose

This document records the major architectural and domain decisions of Vermieter Cockpit DE.

The purpose is to preserve the reasoning behind decisions so that future contributors, including AI coding agents, do not unknowingly reverse or bypass them.

Each decision contains:

- status
- context
- decision
- rationale
- consequences
- rejected alternatives where relevant

This document should be updated whenever a decision materially changes system structure, domain ownership, or long-term maintainability.

---

# ADR-001 — MicroRealEstate as Operational Core

**Status:** Accepted

## Context

The project requires mature operational rental-management capabilities including:

- rentable Properties
- Tenant-centered rental relationships
- reusable Lease Definitions
- rent tracking and operational settlement state
- tenant communication
- documents
- authentication
- tenant-facing functionality

MicroRealEstate already provides these capabilities as an open-source, self-hosted application.

Reimplementing them would add significant development and maintenance effort without contributing to the project's differentiating value.

## Decision

MicroRealEstate (MRE) is the operational rental-management core of the platform.

The project builds on top of MRE rather than replacing it.

## Rationale

The project's primary innovation lies in:

- financial transparency
- financing
- German condominium logic
- taxation
- depreciation
- investment analytics

not in recreating generic rental-management functionality.

## Consequences

MRE remains authoritative for operational rental entities and state.

The inspected MRE core does not expose a separate canonical Unit entity. MRE `Property` is the rentable operational object, MRE `Tenant` centers the concrete rental relationship, and MRE `Lease` is primarily a reusable Lease Definition.

New domains reference MRE-owned entities through an explicit integration boundary rather than creating competing copies.

Upstream compatibility becomes an explicit architectural concern.

---

# ADR-002 — Extend MRE Before Modifying It

**Status:** Accepted

## Context

Direct changes to upstream application code increase:

- merge conflicts
- maintenance burden
- upgrade complexity
- long-term divergence

## Decision

The project follows:

> Prefer extension over modification.

New capabilities should be implemented using, in order of preference:

1. existing MRE interfaces
2. extension modules
3. adapter layers
4. new services
5. new UI modules
6. minimal core modifications where unavoidable

## Allowed Core Modifications

Direct changes to MRE are acceptable when:

- the required extension is technically impossible otherwise
- a defect requires fixing
- a missing generic extension point must be introduced
- the change can reasonably be contributed upstream

## Consequences

Convenience alone is not sufficient justification for changing MRE core behavior.

---

# ADR-002A — Explicit MRE Anti-Corruption Layer

**Status:** Accepted

## Context

The actual MRE domain model differs from the generic rental model originally assumed by the project.

Directly leaking MRE-specific identifiers and semantics into DE domains would tightly couple tax, financing and investment logic to upstream implementation details.

## Decision

The DE Investment Layer uses an explicit MRE integration / anti-corruption boundary.

Canonical DE integration concepts include:

- `PropertyReference`
- `RentalContractReference`
- Party external mappings
- `RentPaymentReconciliation`

MRE identifiers are Realm-scoped where applicable.

## Consequences

DE domains do not directly model MRE internals.

Raw MRE Property identity is stored inside PropertyReference as `mrePropertyId`; DE-owned entities use `propertyReferenceId`.

The integration boundary owns translation, validation and reconciliation semantics.

---

# ADR-002B — No Unit Entity in MVP

**Status:** Accepted

## Context

Earlier project drafts assumed a generic hierarchy:

```text
Property → Unit → Lease → Tenant
```

Inspection of MRE showed that its core does not expose a separate canonical Unit entity. MRE Property itself is the rentable operational object.

## Decision

The MVP does not introduce:

- `Unit`
- `UnitReference`
- `unitId`
- `unitIds`

merely to preserve the earlier abstract model.

## Consequences

For the initial condominium use case, MRE Property represents the rented apartment.

If future multi-asset or building hierarchy requirements emerge, they require a deliberate future `Asset` / `Building` design and ADR.

---

# ADR-002C — MRE Lease Is a Lease Definition

**Status:** Accepted

## Context

MRE `Lease` was initially interpreted as the concrete rental contract.

Inspection showed that MRE Lease is primarily a reusable rental-term / contractual configuration, while the concrete operational rental relationship is centered on MRE Tenant.

## Decision

The canonical project term for MRE `Lease` is `Lease Definition`.

DE domains that need to reference the concrete MRE rental relationship use `RentalContractReference`, centered on:

- MRE Realm
- MRE Tenant
- optional MRE Lease Definition
- relevant PropertyReference(s)
- relevant Party mapping(s)

## Consequences

New DE documentation and code must not use generic `Lease` or `leaseId` to represent the concrete rental relationship.

---

# ADR-003 — One Canonical Financial Ledger

**Status:** Accepted

## Context

Property management, taxation and investment analysis often represent the same monetary events independently.

This creates duplicate data and inconsistent results.

## Decision

The Financial Ledger is the sole canonical source of actual cash movements.

Every actual monetary movement is represented once.

Other domains interpret or derive information from the Ledger.

## Consequences

Taxation does not maintain an independent expense ledger.

Investment analytics does not maintain independent cashflow data.

Reports do not maintain independent totals.

---

# ADR-004 — Ledger Contains Cash Movements Only

**Status:** Accepted

## Context

A broader accounting model could represent both cash and non-cash economic events.

However, the initial product is intended for private real estate investors rather than full double-entry accounting.

## Decision

The canonical Financial Ledger records **actual cash movements only**.

Examples:

- rent received
- Hausgeld paid
- loan installment paid
- contractor invoice paid
- purchase price transferred
- security deposit transferred

Non-cash concepts remain in their owning domains.

Examples:

- depreciation
- unrealized property appreciation
- projected interest
- accrued but unpaid amounts

## Rationale

This keeps the ledger understandable, bank-reconcilable and operationally simple.

## Consequences

Taxation and Investment may calculate non-cash values independently from cash transactions.

The Ledger must not be expanded into a general accounting system without a future ADR.

---

# ADR-004A — MRE Operational Settlement and DE Cash Truth Are Reconciled, Not Merged

**Status:** Accepted

## Context

MRE stores operational rent obligations and payment/settlement state as part of rental management.

The DE Financial Ledger is the canonical source of actual cash movement.

Treating either model as a duplicate of the other would create competing truth.

## Decision

MRE operational rent-payment state and DE Ledger cash movements remain separate.

They are connected through explicit `RentPaymentReconciliation`.

Conceptually:

```text
MRE Rent Obligation / Settlement State
                │
                ▼
     RentPaymentReconciliation
                │
                ▼
DE Transaction / Transaction Split
```

## Consequences

An MRE payment record does not silently create a canonical DE Transaction.

A DE Transaction does not silently rewrite MRE operational settlement state.

Matching suggestions may be automated, but confirmation and MRE write-back are explicit, auditable actions.

Generated schedules, forecasts and other non-cash projections must never create Ledger Transactions.

---

# ADR-005 — Transaction Splits Are First-Class Domain Objects

**Status:** Accepted

## Context

One bank movement may represent several economically different components.

Examples include:

- loan installment = interest + principal
- Hausgeld = operating costs + administration + reserve
- combined rent transfer = base rent + operating-cost advance

## Decision

A Transaction may contain one or more Transaction Splits.

Transaction Splits are first-class canonical financial objects.

## Invariant

For a confirmed Transaction:

> Sum of Transaction Splits = Transaction Amount

## Consequences

Tax and Investment logic operate primarily on classified splits rather than forcing one meaning onto the entire transaction.

---

# ADR-006 — Taxation Interprets; It Does Not Create Financial Facts

**Status:** Accepted

## Context

Tax logic frequently requires a different interpretation of the same financial event.

Examples:

- loan principal is cash outflow but not a deductible financing expense
- depreciation is tax-relevant but not a cash movement
- reserve contributions may differ in economic and tax treatment

## Decision

The Taxation domain references and interprets canonical economic facts.

It does not create duplicate financial transactions.

## Consequences

A tax classification may reference:

- Transaction Split
- Acquisition Cost
- WEG Cost Line
- Maintenance Project
- Depreciation Asset

Tax calculations remain reproducible from source data and rule versions.

---

# ADR-007 — Investment Metrics Are Derived

**Status:** Accepted

## Context

Metrics such as NOI, IRR and Cash-on-Cash Return depend on underlying financial facts and assumptions.

Allowing manual metric values would create competing truth.

## Decision

Investment metrics are always derived from canonical source data.

Examples:

- NOI
- Cashflow
- Equity
- LTV
- DSCR
- IRR
- Cash-on-Cash Return

## Consequences

Metrics cannot be manually edited as source facts.

---

# ADR-008 — Persist Versioned Investment Metric Snapshots

**Status:** Accepted

## Context

Although investment metrics are derived, historical analysis may require understanding what the system calculated at a specific time using a specific valuation, formula version or data state.

## Decision

The platform may persist **versioned Investment Metric Snapshots**.

A snapshot is not a new source of financial truth.

It records a reproducible calculation result together with sufficient provenance.

## Snapshot Requirements

Where applicable, snapshots should contain references to:

- calculation date
- metric definition/version
- source-data version or relevant period
- valuation reference
- scenario reference
- assumptions

## Consequences

Current metrics can be recalculated while historical calculation states remain inspectable.

---

# ADR-009 — Shared Party Entity

**Status:** Accepted

## Context

A person or organization may appear in several business roles.

Examples:

- property owner
- borrower
- landlord
- tenant
- lender
- contractor
- tax advisor

Creating unrelated copies introduces identity duplication.

## Decision

The domain model contains a shared `Party` concept.

A Party may be:

- Person
- Organization

and may hold multiple roles.

## Consequences

Domain-specific roles reference Party.

MRE-specific identities are mapped to Party through stable external references scoped by MRE Realm where applicable.

An MRE Tenant record must not be assumed to be permanently identical to exactly one canonical Party.

---

# ADR-010 — Acquisition Is a First-Class Aggregate Root

**Status:** Accepted

## Context

Acquisition contains important information that is conceptually distinct from the Property itself.

It connects:

- purchase
- acquisition costs
- ownership transition
- financing
- land/building allocation
- depreciation basis

## Decision

`Acquisition` is modeled as its own Aggregate Root.

## Consequences

A real-world Property, identified in DE through `PropertyReference`, may theoretically have multiple acquisitions across its history.

Acquisition-related tax and financial interpretations reference the Acquisition aggregate.

---

# ADR-011 — One Canonical Ownership Share

**Status:** Accepted

## Context

Legal, economic and tax allocations can theoretically differ.

Supporting all theoretical possibilities from the beginning would significantly increase model complexity.

For the intended German private-investor use case, the legal ownership share recorded in the acquisition/legal structure is the default basis for all owner allocations.

## Decision

The MVP stores one canonical `Ownership Share`.

Examples:

- 50 / 50
- 80 / 20
- 100 / 0

This share represents the legal ownership structure.

All default owner-level allocations derive from this share.

Examples:

- rental income
- expenses
- financing views
- equity
- depreciation
- tax reports
- investment performance

## No Separate Default Fields

The MVP does not maintain independent:

- economic ownership share
- tax ownership share
- beneficial ownership share

## Future Exceptions

If a verified real-world use case later requires a different allocation, it may be introduced explicitly through a future override model and ADR.

## Guiding Principle

> Model common real-world practice first. Extend only when actual requirements demand it.

---

# ADR-012 — Ownership Is Temporal

**Status:** Accepted

## Context

Ownership may change through:

- sale
- transfer
- inheritance
- restructuring

Replacing the current ownership percentage would destroy historical correctness.

## Decision

Ownership relationships contain validity periods.

Conceptually:

```text
Party / Owner
PropertyReference
Ownership Share
Valid From
Valid Until
```

## Consequences

Historical reports use the ownership structure valid for the relevant period.

---

# ADR-013 — Security Deposit Is a Dedicated Domain Concept

**Status:** Accepted

## Context

A rental security deposit represents actual cash movement but is economically distinct from rental income.

The platform must track both:

- the deposit obligation
- the actual movement of funds

## Decision

A dedicated `SecurityDeposit` entity is introduced.

## Initial Scope

The model should pragmatically support:

- `RentalContractReference`
- required / expected deposit amount
- payer / source Party
- holding `FinancialAccount`
- IBAN / external account identifiers where available
- actual receipt Transaction reference(s)
- actual repayment Transaction reference(s)
- relevant dates
- outstanding amount
- repayment / reconciliation state

## Relationship to Ledger

Actual deposit transfers are represented as canonical Ledger Transactions.

The SecurityDeposit entity references those Transactions.

MRE `Tenant.guaranty` and `guarantyPayback` may seed or reconcile expected operational deposit state, but they are not canonical evidence of actual cash receipt or repayment.

## Critical Rule

A security deposit must never be classified as ordinary rental income.

---

# ADR-014 — Loans May Finance Multiple Properties

**Status:** Accepted

## Context

Financing arrangements may use several properties as collateral or finance multiple assets.

Restricting a Loan to exactly one Property would create an unnecessary structural limitation.

## Decision

A Loan may finance or secure one or multiple real-world Properties.

DE-side relationships are expressed through `PropertyReference`.

An explicit `LoanAllocation` mechanism represents allocation of one canonical Loan across one or more PropertyReferences.

## Consequences

The Loan remains one canonical entity.

Property-level financing and analytics use LoanAllocation rather than duplicating the Loan or forcing a single Property foreign key.

The exact allocation basis and treatment of principal, interest and remaining debt remain a separate open decision.

---

# ADR-015 — Planned Loan Schedule and Actual Payments Are Separate

**Status:** Accepted

## Context

A financing contract predicts future payments.

Real bank transactions represent what actually occurred.

The two may differ because of:

- special repayments
- payment changes
- refinancing
- corrections
- timing differences

## Decision

The Financing domain owns expected Loan Schedules.

The Financial Ledger owns actual Loan-payment cash movements.

These may be reconciled but must remain distinct.

---

# ADR-016 — Remaining Debt Is Derived

**Status:** Accepted

## Context

Remaining debt can be calculated from financing terms and actual repayment activity.

Allowing it to become an arbitrary manually maintained number would create duplicate truth.

## Decision

Remaining Debt is a derived financing value.

External lender balances may be imported as reconciliation evidence.

They do not silently replace the calculated debt state.

---

# ADR-017 — WEG Is a Dedicated German Domain

**Status:** Accepted

## Context

German condominium ownership introduces concepts that are not generic rental-management concepts.

Examples:

- WEG
- Miteigentumsanteil
- Wirtschaftsplan
- Jahresabrechnung
- Erhaltungsrücklage
- Sonderumlage

## Decision

WEG logic is implemented in a dedicated German domain.

It is not embedded into MRE Property models; DE WEG entities reference `PropertyReference`.

## Consequences

Future country-specific property-ownership concepts can be implemented separately.

---

# ADR-018 — Ignore Incomplete WEG Reserve Edge Cases in MVP

**Status:** Accepted / Deferred Complexity

## Context

Some WEGs may provide incomplete information regarding maintenance reserve balances or historical development.

Supporting every incomplete-data scenario adds complexity.

## Decision

The MVP assumes sufficient WEG reserve information is available for the supported workflow.

Special handling of incomplete reserve datasets is deferred.

## Consequences

The first implementation does not need a sophisticated uncertainty model for WEG reserves.

The issue may be revisited if real-world use requires it.

---

# ADR-019 — Maintenance Projects Group Related Costs

**Status:** Accepted

## Context

One renovation or repair measure often creates multiple:

- invoices
- payments
- documents
- contractors

Treating each payment as an unrelated economic event makes tax and investment interpretation harder.

## Decision

Related expenditures may be grouped under a `MaintenanceProject`.

## Consequences

Transactions remain canonical cash facts.

The Project provides economic context.

Tax treatment may reference the entire Project where appropriate.

---

# ADR-020 — Actual, Plan, Forecast and Scenario Are Separate Concepts

**Status:** Accepted

## Context

Historical facts, management plans and hypothetical investment assumptions answer different questions.

Mixing them causes incorrect reporting.

## Decision

The platform explicitly distinguishes:

- Actual
- Plan
- Forecast
- Scenario

## Consequences

Scenario or forecast data may never overwrite Actual data.

Plan-vs-Actual comparison becomes possible without ambiguity.

---

# ADR-021 — Estimated Market Value Is Explicitly Non-Canonical

**Status:** Accepted

## Context

A Property valuation is not directly observed in the same way as a bank transaction.

It is an estimate based on a method and source.

## Decision

`MarketValuation` is stored as a dated estimate including provenance.

It does not become unquestioned financial truth.

## Minimum Provenance

Where available:

- valuation date
- estimated value
- method
- source
- notes
- confidence/review state

---

# ADR-022 — Country-Specific Rules Are Versioned

**Status:** Accepted

## Context

Tax and legal rules change over time.

Hardcoding current German rules into generic business code would make historical calculations unreliable.

## Decision

Country-specific rules must be explicitly versionable where material.

Conceptually a Rule should identify:

- jurisdiction
- validity period
- version
- rule category
- source reference

## Consequences

Historical calculations should continue using historically applicable rule versions.

---

# ADR-023 — Prefer Defaults Before Overrides

**Status:** Accepted

## Context

Highly configurable systems often become difficult to understand and maintain.

Many theoretically possible exceptions are irrelevant to the common use case.

## Decision

The product should implement sensible domain defaults first.

Overrides should only be introduced for demonstrated real-world needs.

## Examples

Ownership allocation defaults to legal ownership share.

Investment metrics use canonical definitions.

Country rules use documented defaults.

## Guiding Principle

> Start with the simplest model that correctly represents common real-world practice.

---

# ADR-024 — Domain Model Represents Common Practice, Not Every Theoretical Possibility

**Status:** Accepted

## Context

Attempting to model every legally or economically conceivable structure from the beginning would lead to premature complexity.

## Decision

The domain model prioritizes common use cases of private residential real-estate investors.

Edge cases are introduced only when:

- a verified use case exists
- the existing model cannot represent it correctly
- the added complexity remains justified

## Consequences

The system may intentionally reject unsupported edge cases in early versions.

This is preferred to silently modeling them incorrectly.

---

# ADR-025 — Self-Hosting Is a First-Class Architecture Requirement

**Status:** Accepted

## Context

The platform stores sensitive:

- financial
- tenant
- tax
- property
- personal

information.

Long-term ownership of data is a foundational product principle.

## Decision

The complete platform must remain deployable in a self-hosted environment.

Containerized deployment is preferred.

## Consequences

Core product functionality may not depend exclusively on proprietary hosted infrastructure.

Optional cloud integrations remain possible.

---

# ADR-026 — Modular Domain Boundaries Are Mandatory; Microservices Are Not

**Status:** Accepted

## Context

MRE uses several services, but blindly extending that pattern could introduce unnecessary operational complexity.

## Decision

Clear domain boundaries are mandatory.

The initial DE Investment Layer is implemented as a **modular monolith**.

Separate operating processes are not introduced merely because domain boundaries exist.

A module may be extracted into a separate deployable service later only when a demonstrated operational, scaling, security, or ownership requirement justifies the additional complexity.

Such extraction requires a future ADR.

## Principle

> Domain boundaries are mandatory. Process boundaries are optional.

For the initial implementation:

> Modular monolith first.

---

# ADR-027 — Reporting Contains No Authoritative Business Logic

**Status:** Accepted

## Context

Reports and dashboards are presentation layers.

Embedding financial formulas in reporting components creates hidden duplicated logic.

## Decision

Reports consume calculated domain outputs.

They do not own canonical financial calculations.

## Consequences

NOI is calculated by the Investment domain.

Remaining Debt is calculated by Financing.

Depreciation is calculated by Depreciation.

Reporting only presents these values.

---

# ADR-028 — AI Suggestions Require Human Confirmation

**Status:** Accepted

## Context

AI may assist with:

- transaction categorization
- document classification
- tax classification
- matching
- explanations

However, AI is probabilistic.

## Decision

AI-generated output is non-authoritative.

AI may suggest changes but must not silently modify canonical financial, tax or ownership records.

## Flow

```text
Source Data
    ↓
AI Suggestion
    ↓
Human Review
    ↓
Canonical Domain Action
```

---

# ADR-029 — Corrections Prefer Traceability Over Silent Mutation

**Status:** Accepted

## Context

Financial and tax history must remain explainable.

Silent editing of previously confirmed historical facts can destroy auditability.

## Decision

The platform should prefer explicit correction or supersession workflows for materially important historical data.

The exact immutability model remains an implementation detail.

---

# ADR-030 — Open Data Formats and Exportability

**Status:** Accepted

## Context

User ownership of data requires practical portability.

## Decision

Core data must remain exportable using documented and broadly accessible formats.

Preferred formats include:

- CSV
- JSON
- PDF for human-readable documents

## Consequences

Proprietary export-only formats are not acceptable as the sole portability mechanism.

---

# ADR-031 — Separate PostgreSQL Database for the DE Investment Layer

**Status:** Accepted

## Context

MRE uses MongoDB for its operational rental-management model.

The DE Investment Layer has materially different persistence needs, including:

- canonical Financial Ledger Transactions and Transaction Splits
- relational reconciliation relationships
- temporal Ownership
- LoanAllocation
- tax classifications
- depreciation schedules
- versioned Investment Metric Snapshots
- deterministic financial reporting

The DE layer must remain loosely coupled to MRE persistence internals.

## Decision

The DE Investment Layer uses **PostgreSQL as its separate canonical datastore**.

MRE continues to own and persist its operational data in its existing MongoDB datastore.

The two systems integrate through supported APIs and explicit integration references rather than shared database collections.

## Rationale

PostgreSQL provides a strong fit for the DE model through:

- transactional integrity
- foreign-key constraints
- precise `NUMERIC` values
- relational querying
- temporal/history-oriented modeling
- mature migration, backup and restore tooling
- straightforward self-hosting

The separation also protects MRE upgradeability. (Since 2026-12-10 there is no MRE upgrade: the base stays at `479d0ad`, VC-X-06; the separation keeps changes of the pinned MRE images and overlays manageable.)

## Consequences

A normal self-hosted deployment contains both:

```text
MRE MongoDB
+
DE PostgreSQL
```

No distributed transaction is created between the two datastores.

Cross-system consistency uses explicit reconciliation, synchronization status and retryable integration workflows.

DE domains must not directly mutate MRE MongoDB collections.

---

# ADR-032 — Node.js 24 LTS, TypeScript and Yarn 3.3-Compatible Tooling

**Status:** Accepted (amended 2026-10-18: runtime raised from Node.js 20 to Node.js 24 LTS, see "Amendment" below)

## Context

The inspected MRE baseline uses the Node.js ecosystem and Yarn workspaces, with TypeScript already present in shared/common components.

Introducing another runtime ecosystem would increase development, deployment and maintenance cost without a demonstrated architectural benefit.

## Decision

The DE Investment Layer uses:

- **Node.js 24 (LTS)** (originally Node.js 20 to match the MRE baseline; see "Amendment")
- **TypeScript**
- **Yarn 3.3-compatible workspace tooling**

New DE backend and domain code is TypeScript-first.

Where the DE frontend integrates with MRE, it should remain compatible with MRE's existing React/Next ecosystem rather than introducing an unrelated frontend stack.

## Type Safety

New DE code should use strict static typing.

Important domain concepts should be modeled explicitly rather than passed throughout the codebase as unstructured primitives.

Examples include:

- Money
- Percentage
- Entity IDs
- `PropertyReference` IDs
- Currency
- business dates
- status values

## Consequences

The DE layer remains within the same primary runtime ecosystem as MRE while allowing stronger typing for newly implemented domain logic.

The choice of HTTP controller library remains an implementation-level decision unless it materially changes the architecture.

## Amendment (2026-10-18) — Node.js 24 LTS instead of Node.js 20

Node.js 20 reached end-of-life on 2026-04-30, before the first line of DE code was written. Building a new financial system on an unsupported runtime (no security fixes) is not acceptable.

The candidates were judged on **end-of-life date** and **toolchain compatibility**, not on the current release phase (active vs. maintenance LTS), because the phase changes within weeks while EOL dates are fixed:

| Version | EOL | Decision |
|---|---|---|
| Node.js 22 | 2027-04-30 | Rejected: forced upgrade within ~6 months of the decision. |
| **Node.js 24** | **2028-04-30** | **Chosen.** LTS line (active LTS until 2026-10-20, maintenance thereafter); the pinned toolchain (Yarn 3.3.0, TypeScript 5.6, Vitest 2) is verified on it by CI. |
| Node.js 26 | 2029-04-30 | Not chosen: not yet LTS at decision time (LTS from ~2026-10-28), and the pinned toolchain is unverified on it. Re-evaluate once the toolchain is confirmed on 26. |

- The DE backend pins Node.js 24 (`.nvmrc`, `engines: "^24"`, CI, Docker base images).
- **MRE compatibility:** the pinned MRE baseline still runs on Node.js 20. This does not conflict: DE is a separately deployed service (ADR-026, ADR-036) that talks to MRE only over HTTP (ADR-034), so the runtimes are independent. Code shared with MRE packages (if ever needed) must not rely on Node-24-only APIs.
- The decision's intent (stay in MRE's Node/TypeScript/Yarn ecosystem) is unchanged; only the major version moves.
- Future runtime upgrades follow the Node.js LTS schedule and are recorded here as further amendments.

---

# ADR-033 — Exact Decimal Money Representation

**Status:** Accepted

## Context

The DE Investment Layer performs financially sensitive calculations including:

- Transaction Split reconciliation
- Loan interest and principal allocation
- Ownership allocation
- WEG allocation
- depreciation
- tax calculations
- investment metrics

JavaScript binary floating-point arithmetic is unsuitable as the canonical representation for monetary calculations.

## Decision

The DE layer uses a dedicated **Money value abstraction backed by exact decimal arithmetic**.

PostgreSQL persists monetary decimal values using `NUMERIC`.

Canonical APIs serialize monetary amounts without binary floating-point loss, preferably as decimal strings together with currency.

Conceptually:

```json
{
  "amount": "1250.00",
  "currency": "EUR"
}
```

## Rounding

Rounding is explicit at the relevant domain boundary.

The system must not rely on implicit JavaScript floating-point rounding for canonical financial results.

## Consequences

Raw JavaScript `number` must not be used for canonical Money arithmetic.

A concrete decimal library may be selected during implementation if it satisfies this ADR and does not alter the domain model.

---

# ADR-034 — Reuse MRE Authentication and Realm Authorization

**Status:** Accepted

## Context

MRE already owns operational user Accounts, authentication and Realm membership.

Introducing an independent DE username/password identity system would create duplicate identities and additional credential/security handling.

## Decision

The integrated Vermieter Cockpit DE reuses **MRE authentication as the primary user identity and Realm-access authority**.

The DE layer does not introduce a separate username/password identity system for the integrated application.

Conceptually:

```text
MRE authenticated user
        │
        ▼
Verified identity
        │
        ▼
MRE Realm membership
        │
        ▼
DE authorization policy
```

## Authorization Boundary

The DE backend remains responsible for DE-specific authorization.

Possession of an MRE entity identifier or Realm identifier does not establish authorization.

Realm membership and relevant access rights must be verified server-side.

Owner-only DE data must not become accessible through tenant-facing MRE functionality merely because authentication is shared.

## Integration Detail

The precise token/session propagation mechanism is an implementation decision to be verified against the supported MRE baseline.

It must not require copying MRE user passwords into DE persistence.

---

# ADR-035 — Pluggable Document Storage with Local Filesystem Default

**Status:** Accepted

## Context

The platform handles supporting documents including:

- purchase agreements
- invoices
- Loan agreements
- WEG statements
- tax evidence
- maintenance documentation

Self-hosted installations should remain simple, while domain entities should not depend directly on filesystem paths.

## Decision

Document binary storage uses a **storage abstraction**.

The initial/default implementation stores binaries on a local persistent filesystem volume.

Canonical document metadata remains in PostgreSQL.

Conceptually:

```text
Domain Document Metadata
          │
          ▼
DocumentStorage Port
          │
          ├── LocalFilesystemStorage
          └── additional adapter (future)
```

An S3-compatible or other storage adapter may be introduced later without changing the owning domains.

## Metadata

Where relevant, document metadata includes:

- document ID
- content type
- original filename
- size
- checksum
- storage key
- provenance

Existing MRE documents may be referenced instead of copied where practical.

## Consequences

The default self-hosted deployment remains operationally simple while document storage remains replaceable.

---

# ADR-036 — Separate Vermieter Cockpit Repository and Pinned MRE Compatibility

**Status:** Accepted

## Context

The project must extend MRE while minimizing upstream divergence.

Deeply embedding DE functionality into an MRE fork would increase:

- merge conflicts
- upgrade difficulty
- ownership ambiguity
- temptation to modify MRE core for convenience

## Decision

`vermieter-cockpit` remains a **separate repository** containing the DE-specific:

- backend
- frontend/extensions
- integration adapters
- documentation
- migrations
- tests
- deployment additions

MRE remains an upstream dependency/system.

The project records an explicitly supported MRE baseline or compatible version/commit range.

## MRE Modifications

Where MRE core modifications are unavoidable, they should:

1. remain minimal
2. preferably be generic and upstream-worthy
3. be isolated and documented
4. be contributed upstream where appropriate
5. have explicit compatibility tests or patch documentation

## Consequences

Separate repositories do not imply a separate user experience.

Deployment may orchestrate MRE and DE components together.

MRE upgrades require integration/contract compatibility verification. (Since 2026-12-10 there is no MRE upgrade, VC-X-06; this applies to every change of the pinned MRE images and overlays.)

---

# ADR-037 — Confirmed Transactions Are Immutable; Corrections Use Reversals

**Status:** Accepted
**Resolves:** ADR-OPEN-004

## Context

Confirmed Ledger Transactions are canonical cash truth. Article II (Financial Truth) and Article III (Transparency) require that every value remain reconstructible, and ADR-029 already states that corrections prefer traceability over silent mutation. A confirmed transaction that can be edited in place destroys the audit trail.

## Decision

A Ledger Transaction is freely editable while in draft/unconfirmed state. Once **confirmed**, it becomes **append-only (immutable)**. A mistake in a confirmed transaction is corrected by:

1. an explicit **reversal record** that reverses the original, plus
2. a new corrected Transaction,

with both linked to the original for a complete, auditable chain. `POST /api/v1/transactions/{id}/correct` implements this reversal+replacement flow; it never mutates the confirmed record in place.

## Consequences

- The data model needs a correction/reversal linkage (original ↔ reversal ↔ replacement).
- The First Vertical Slice may implement `confirm` now; the `correct` flow is unblocked and follows this reversal model.
- Reporting must present net effect while preserving the full chain.

---

# ADR-038 — Shared Loan Allocation Uses One Overridable Percentage Basis

**Status:** Accepted (amended 2026-11-07: the 100 % include one part outside letting, see "Addendum" below)
**Resolves:** ADR-OPEN-005

## Context

ADR-014 accepts that one canonical `Loan` may finance or secure several `PropertyReference`s via `LoanAllocation`, but left the allocation *basis* open. Allowing a different basis per metric (principal vs interest vs remaining debt) multiplies complexity against ADR-024 (common practice, not every theoretical possibility) and ADR-023 (defaults before overrides).

## Decision

Shared-loan allocation uses **one explicit percentage allocation per `PropertyReference`**, where the allocations for a Loan **sum to 100%**. This single basis applies uniformly to **principal, interest, and remaining debt**. The percentages are **defaulted** from the financed purchase amount per property and are **user-overridable**. The Loan remains one canonical entity; it is never duplicated per property.

## Consequences

- The common single-property case is allocation = 100% to one `PropertyReference`.
- Property-level financing analytics derive from this one basis; no separate per-metric schemes in MVP.
- A future need for a materially different basis requires a superseding ADR (`AGENTS.md` §13).
- Unblocks roadmap Phase 3 (Financing).

## Addendum (2026-11-07) — The 100 % include one part outside letting (VC-X-43)

Decided by the project owner (Entscheidung des Projektinhabers, 2026-11-07, `api-design.md` §58V question 10): an addendum to this ADR under the Amendment Rule, **not a new basis and no superseding ADR**. The tax review of 2026-11-01, question 21, says a Loan's funds are allocated „nach tatsächlicher Mittelverwendung; … nicht einkünfterelevante Mittel getrennt“ (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). A set that sums to 100 % over `PropertyReference`s alone could not say that part of the funds was used privately or for another kind of income.

- **The one basis stays** and still applies uniformly to **principal, interest and remaining debt**: one explicit share per `PropertyReference`, defaulted from the financed purchase amounts, user-overridable.
- **The 100 % now include at most one part outside letting** per set (`outsideLetting`, the user's statement of the use of the funds, with evidence `useEvidence`; `MANUAL` sets only, at least one `PropertyReference`, the part below 100 %). Its share takes part in every distribution of the set (largest remainder, the part first on a tie), and its amounts are shown beside the properties' (Financing) or listed (Taxation), never attributed to a `PropertyReference`, an owner or an AfA basis.
- **Unchanged:** the Loan is one canonical entity, never duplicated; a set without the part is exactly the set of before (no backfill, the figures proven unchanged); `PURCHASE_PRICE` keeps its key among the financed properties and takes no part outside letting.
- **Migration consequence:** migration 0077 stores the part as an entry row without a PropertyReference, so the exact `1/1` stays one check over every row (`api-design.md` §58V "Migration 0077"). BR-FIN-008 reads the 100 % with the part.

---

# ADR-039 — Security Deposit Uses a Generic FinancialAccount with a Purpose Flag

**Status:** Accepted
**Resolves:** ADR-OPEN-006

## Context

Security Deposit is a dedicated domain (ADR-013). German law requires a deposit to be held separately from the landlord's assets and to bear interest (§ 551 BGB), but ADR-OPEN-006 asked to keep initial scope pragmatic and confirmed IBAN is an external identifier, not internal identity.

## Decision

`FinancialAccount` **remains generic**, carrying only an account **purpose/type flag** (e.g. `securityDeposit`). Deposit-specific facts — holder role, linkage to one or more rental relationships, and interest treatment — live in the **Security Deposit domain** (ADR-013), not as columns on `FinancialAccount`. Interest treatment is represented minimally (a flag) in the MVP; detailed interest accounting is deferred.

## Consequences

- The domain boundary between generic cash accounts and deposit semantics stays clean.
- Legal-separation and interest detail can grow in the Security Deposit domain without reshaping `FinancialAccount`.
- Unblocks roadmap Phase 5 (Security Deposit).

---

# ADR-040 — Investment Metric Snapshots Are Triggered On-Demand and at Year-End

**Status:** Accepted
**Resolves:** ADR-OPEN-007

## Context

Versioned `InvestmentMetricSnapshot`s are accepted (ADR-008); metrics are otherwise reproducible from source data (ADR-007). Aggressive automatic snapshotting (periodic, or on every material source change) adds moving parts against `AGENTS.md` §34 (avoid speculative architecture).

## Decision

Snapshots are created **on-demand** (explicit user action) and **automatically at tax-year end**. Periodic and change-triggered snapshotting are **deferred** and require a future ADR if a concrete need appears.

## Consequences

- MVP snapshot logic is minimal and predictable.
- Because live metrics are always derivable from source, the absence of frequent snapshots loses no truth.
- Unblocks the snapshot portion of roadmap Phase 9.

---

# ADR-041 — Country Rules Are Versioned Code Modules, Not a Generic Rule Engine

**Status:** Accepted
**Resolves:** ADR-OPEN-009

## Context

Article VII and ADR-022 require versioned, country-specific rules. ADR-OPEN-009 asked whether these are code-based, declarative, configuration-driven, or hybrid, and stated correctness and testability outrank configurability. `AGENTS.md` §34 explicitly lists "generic rule engines" as speculative architecture to avoid without concrete justification.

## Decision

German (and future country) rules are implemented as **versioned, unit-tested code modules (TypeScript)** — not a generic/declarative rule engine. Each RuleSet carries `legalBasis`, `effectiveFrom`, optional `effectiveTo`, `parameters`, `source/provenance`, and `version`, per the rule-representation schema in `docs/germany/taxation.md` §9. Rules are selected by applicability (date/jurisdiction) and every derived figure records the applied rule version.

## Consequences

- Rules are testable and explainable (constitution Art. III); each statutory change is a new versioned module, old versions preserved for reproducibility.
- No configuration language or engine to maintain.
- Unblocks roadmap Phase 7 (Taxation) and the German-rule parts of Phases 6/8.

---

# ADR-042 — Investment Formulas Are Versioned; Snapshots Pin Their Formula Version

**Status:** Accepted
**Resolves:** ADR-OPEN-010

## Context

Because snapshots are persisted (ADR-008), a later change to a metric formula must not silently alter or invalidate historical snapshots. This mirrors the rule-versioning approach in ADR-041.

## Decision

Each investment formula has an explicit **version id**. Every `InvestmentMetricSnapshot` **records the formula version(s)** used to produce it. Historical snapshots are **never silently recalculated**: a recalculation produces a **new snapshot** under the new formula version, and prior snapshots are preserved unchanged.

## Consequences

- Metric history stays comparable and reproducible (constitution Art. III).
- Formula evolution is deliberate and traceable, consistent with ADR-041.
- Unblocks the metric-formula portion of roadmap Phase 9.

---

# ADR-043 — Overlapping CSV Exports Dedupe by the Bank's Running Balance, with a Continuity Report

**Status:** Accepted
**Origin:** Real-data run #93, finding F1 (`docs/development/real-data-run.md`)

## Context

`data-model.md` §70 dedupes a re-imported row by a stable external transaction id or by its source-row identity (statement identity + row position). A real bank CSV export (BBBank, #93) has neither an id column nor a statement id: the file is its own statement identity (`contentHash`). Two monthly exports that overlap by a few days therefore share rows under **different** statement identities, and every shared row is an ambiguous cross-file match (§70.4) that a human resolves by hand. With real exports, overlap is the normal case, so the review queue fills with rows that are plainly the same booking.

The export does carry the account's **running balance after each booking** (`Saldo nach Buchung`). For one booking it is the same number in every export; two equal payments on the same day leave different balances. Four options were weighed: A (non-overlapping exports as a workflow rule), B (SEPA end-to-end reference as external id), C (balance-aware row identity), D (balance continuity check).

## Decision

1. **C — balance identity.** The `generic-csv` adapter gets an optional `balanceAfter` column (**version 2**). A row with a balance has the **balance identity** `(realm, financialAccountId, bookingDate, amount, direction, balanceAfter)`. It ranks between the stable external id and the fallback source-row identity (§70.1) and, like the external id, is **adapter-independent**. A balance-identity match is a duplicate **only with a matching content fingerprint** (§70.2); a match with other content is `needs_review`, never a duplicate.
2. **Never drop a payment.** A balance identity that occurs **more than once in one file** is not unique: none of those rows uses it, they keep the fallback identity (and still store their balance). A row whose identity matches **more than one** existing Transaction of the account is `needs_review`, never a duplicate. This is the risk case of C (below).
3. **D — continuity report.** Within a file, consecutive rows should chain: `balance before + signed amount = balance after`, in the file's own order (oldest-first or newest-first, detected). Across files, the oldest new row is checked against the account's known balances. A break, a gap or an overlap that does not chain is **reported on the batch**; it neither refuses the file nor changes how its rows are identified. Reason: a filtered export (only some categories, a search, rows left out) breaks the chain at every left-out booking — the second real export of #93 was one — and the chain does not guard the risk case below anyway; rules 1 and 2 do. *(Amended before merge, at the user's decision: the first draft dropped the balance identity for a whole file on a break.)*
4. **A and B are not adopted.** A stays a tip in the import guide, not a rule. B is left to a later adapter option: EREF covers direct debits only and is the external id's job anyway (§70.1).

## Risk analysis (C)

Two real bookings get the same balance identity only if they have the same day, amount, direction **and** balance after, i.e. the movements between them on that day sum to zero. Example: a direct debit, its return, the same debit again. Where both bookings can be seen:

- **Both in one file:** the identity repeats in the file → rule 2, both rows on the fallback, the cross-file match makes them `needs_review`. Nothing is dropped.
- **Only the first of them in an earlier file** (exported during that day): the next export that covers the day holds both, so its identity repeats in the file → first case; its first copy is not taken for the earlier one.
- **Only the second of them in a later file:** possible only for an export that starts inside that day instead of at a date boundary. Its chain closes on the balance before the first booking, so neither rule catches it; with the same description and counterparty, the second booking would be taken for the first.
- **Bank corrects a booking later** (other description, same balance): the content fingerprint differs → `needs_review`.
- **Filtered exports:** a filter by category or text keeps or drops both bookings alike (same text, same category), so the first case applies; a filter that keeps only the second booking is the residual case below.

Residual risk: the "only the second" case. It needs an export cut inside a day (or filtered to drop exactly the first booking), plus a debit, its return and the same debit again on that day with identical text. Bank exports are cut by booking date (BBBank: a date range), and the case was not observed. Accepted; the import guide says to export whole days, and a bank whose export cuts inside a day must not use the balance column.

## Consequences

- Overlapping exports of a bank with a balance column dedupe without review, filtered ones included; the batch says whether the exports chain.
- `data-model.md` §70.1 gets the balance identity as priority 2 and §70.6 its rules and test cases; `api-design.md` §32.4 gets `generic-csv` v2 when it is implemented (backlog VC-1-12).
- Transactions imported with a balance store it (`sourceBalanceAfter`, raw bank value, not a ledger balance; DE never derives account balances from it).
- Rows imported under `generic-csv` v1 carry no balance: the first v2 import that overlaps them gives `needs_review` for the shared rows once (§70.4), as any adapter change does.
- A bank export without a balance column keeps the v1 behaviour.

## Rejected Alternatives

- **Balance as a mapped external id** (the #93 experiment): deduped the overlap, but takes a balance for a unique id with no in-file uniqueness rule and no content condition beyond §70.1; the risk case above would silently drop a payment.
- **Only A (workflow):** period filters and late bookings make gaps and overlaps easy, and a gap would go unnoticed.
- **A chain break disables the balance identity for the file** (first draft): no safety gain (see rule 3), and every filtered export would fall back to manual review.

---

# ADR-044 — Buyers' Ownerships Begin on the Economic Transfer When an Acquisition Is Confirmed

**Status:** Accepted (Entscheidung des Projektinhabers, 2026-11-06: „**ADR-044: angenommen.** Käufer-Ownerships beginnen bei der Bestätigung am wirtschaftlichen Übergang, die Verkäuferzeile läuft bis `t − 1`. Grund: Seit Anforderung 0 ist das Datum bei jeder Bestätigung vorhanden, und § 39 AO rechnet Nutzen und Lasten dem wirtschaftlichen Eigentümer zu. VC-X-55 bleibt die Reparatur für Altbestand.“; with it §58R open questions 1–10, all as proposed)
**Amends:** P2-D6 of `docs/development/phase-2-plan.md` (the transfer date as the day the buyers' Ownerships begin)
**Origin:** Owner decision on api-design §58Q, 2026-11-05 (backlog VC-X-57); specified in `api-design.md` §58R; implemented by VC-X-57 (migration 0073, §58R "As implemented (VC-X-57)")

## Context

P2-D6 defines the **transfer date** of an Acquisition as `economicTransferDate`, or `contractDate` while that is unset, and P2-D8 requires the buyers' Ownerships carrying the Acquisition to start on it (`api-design.md` §28.1 requirement 2). When P2-D6 was written, an Acquisition could be confirmed without `economicTransferDate`, so its Ownerships began on the contract date.

Since VC-X-34 (§58K, requirement 0) `confirm` refuses an Acquisition without `economicTransferDate`, in the database too since VC-X-52 (§58N). VC-X-52 lets the date be recorded later and decided (§58N open question 1, option (b)) that the Ownerships stay where they are, with `ownershipStart` = `contractDate` for such an Acquisition, the same rule for a `DRAFT` (§58N open question 4). A `DRAFT` dated later is therefore still confirmed with its buyers from the contract date and its seller's row closed on `contractDate − 1`, so between contract and transfer the seller has no AfA and the buyers hold the rent (`OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER`). VC-X-55 (§58Q) repairs this after the fact. The owner decided (2026-11-05) that the case should stop arising: „Seit Anforderung 0 verlangt `confirm` das Übergangsdatum. Dann sollten die Käufer-Ownerships beim Bestätigen von vornherein ab `economicTransferDate` beginnen und die Verkäuferzeile bis `t − 1` laufen, statt ab Vertragsdatum mit späterer Reparatur. Das ändert P2-D6 und braucht einen ADR-Eintrag; VC-X-55 bleibt die Reparatur für Altbestand und für Entwürfe, die vor dem Datum angelegt wurden.“

## Decision (the details are §58R's decided open questions)

1. **An Acquisition is confirmed on its `economicTransferDate` `t`.** Its buyers' Ownerships begin on `t` (§28.1 requirement 2 on `t`), and every seller holds on `t − 1` what it held on `contractDate − 1`, so the seller's row runs to `t − 1` (a new requirement 7, `SELLER_SHARE_CHANGED_BEFORE_TRANSFER`). The contract date is no longer a start of Ownerships for any Acquisition confirmed from then on.
2. **Before the confirmation a recorded date is the ownership start** like a date entered on create: a `DRAFT` dated later by §58N has `ownershipStart` = `economicTransferDate` (this supersedes §58N open question 4 for the future).
3. **The confirmation stores the day** (`confirmed_ownership_start`, set by the database on the transition), so the start of an Acquisition confirmed under this rule is a fact of its row.
4. **Legacy data keeps its start:** every Acquisition confirmed before the change keeps `ownershipStart` and every figure (§58N option (b) stays its rule); VC-X-55's act remains the repair for it and for drafts whose Ownerships were written from the contract date before the date was recorded.
5. **An Acquisition still never writes Ownerships** (P2-D8): WF-002 writes them on `t` (one ownership change with `effectiveDate` = `t`); `confirm` checks.
6. Both requirements hold past the repository (migration 0073, `0073_ownership_start_on_confirm`).

## Consequences

- For new purchases the seller's AfA and the rent between contract and transfer belong to the seller from the outset; `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` no longer arises for them.
- A `DRAFT` whose Ownerships were written from the contract date before its date was recorded is no longer confirmable as it is: it is repaired with VC-X-55's act or, without a seller row, by rewriting the buyers' rows.
- A seller's row closed before `t − 1` beside buyers from `t` is refused at confirmation (today it is confirmed with an `INCOMPLETE` gap).
- P2-D6 keeps its text with a pointer to this ADR (Amendment Rule); data-model §13.3, `phase-8-plan.md` and WF-002 carry pointers to it (set with VC-X-57).
- Nothing changes for an Acquisition confirmed before the change, for the anschaffungsnahe check (§58K) or for the AfA's start (§59A).

## Rejected Alternatives (§58R open questions, decided 2026-11-06)

- **Keep P2-D6 and repair every case with VC-X-55:** the case keeps arising for every purchase dated later („damit der Fall aufhört zu entstehen“).
- **`confirm` moves the Ownerships itself:** an Acquisition would write Ownerships (against P2-D8) without evidence; the owner names VC-X-55 as the repair.
- **No seller check:** the buyers would start on `t` while a seller's row closed on `contractDate − 1` leaves the gap the change is meant to close.

---

# ADR-045 — Image Scans Report Only Until Their First Findings Are Reviewed

**Status:** Accepted (Entscheidung des Projektinhabers, 2026-12-10, chain A; confirmed on 2026-12-12: „ADR-045 bleibt nur berichtend, Trivy und die anderen Sicherheitsprüfungen blockieren keinen Merge“). Decided for VC-X-84 part 3 in the contributor's pull request on 2026-12-10 („beides zuerst nur berichtend“: own and pulled images report only at first).
**Origin:** VC-X-84 part 3 (`docs/development/backlog.md`); the check is row 3 of `docs/development/ci-checks.md`; implemented in `.github/workflows/image-scan.yml`.
**Language:** English below, German version („Deutsche Fassung“) after it. Both say the same; the English text is the reference when they differ.

## Context

The stack runs two kinds of images:

- **built in this repository:** `de-backend`, `cockpit-ui` and the three MRE overlays `api`, `tenantapi`, `pdfgenerator` (`deploy/mre-*`), which are the pinned MRE images with a few patched files;
- **pulled as they are, pinned by digest:** the MRE images of commit `479d0ad` (`gateway`, `authenticator`, `emailer`, `landlord-frontend`), and `mongo`, `redis`, `postgres`, `caddy`.

The MRE images stay on one commit and get no security updates from upstream (VC-X-06: `479d0ad` stays the base, MRE 1.x is excluded; fixes come as own overlays); the overlays inherit their base. A scan is therefore expected to report many HIGH and CRITICAL findings that cannot be fixed in this repository in the short term. Nobody has seen that list yet.

A check that fails on such findings stays red, blocks pull requests that have nothing to do with images, and is soon ignored, which is worse than no check. Dependency Review (VC-X-84 part 2) already blocks new vulnerable npm dependencies at pull-request time; it does not cover the operating-system packages of an image.

## Decision

1. **Scope.** Trivy scans every image of `docker-compose.yml` plus `docker-compose.proxy.yml` (the list is read from the compose files, so a new service is scanned without a workflow change), for known vulnerabilities of severity **HIGH** and **CRITICAL**.
2. **Report only.** No finding fails a job, for built and pulled images alike (Trivy `exit-code: 0`).
3. **Visible.** On a pull request the findings per image are in the job summary (counts by severity, with and without a fixed version, and the first 100 findings). On a push to `main`, weekly and by hand they are also uploaded to the Security tab (code scanning, category `image/<service>`). Pull requests from forks never upload.
4. **Review, then decide on blocking.** After the first run on `main`, the project owner reviews the list. A follow-up decision, recorded as an amendment of this ADR, sets whether the scan blocks and from which severity, separately for built and pulled images. The proposal on the table: built images block on HIGH and CRITICAL findings that have a fixed version; pulled MRE images keep reporting (there is no MRE upgrade, VC-X-06).
5. **Fixed tool version.** Trivy runs at a fixed version (`TRIVY_VERSION`, raised by hand); the action is pinned by commit SHA (VC-X-09). The vulnerability database is downloaded on every run.

## Consequences

- No pull request fails because of an image vulnerability until the follow-up decision. A newly introduced vulnerable operating-system package in our own images is seen, not stopped: accepted for this phase.
- The Security tab will show many alerts at first, most of them in the MRE images; they feed the own overlays of VC-X-06 (`betrieb.md` §11.7, backport path).
- A failure of Trivy itself (e.g. the database download) still fails the job: that is an operational fault, not a finding.
- `docs/development/ci-checks.md` row 3 is ticked after the first green run; it states "report only" in its notes.

## Rejected Alternatives

- **Blocking from the start:** red as long as the MRE images are old, blocking unrelated pull requests; the check would be ignored.
- **Built images blocking, pulled images reporting, from the start:** reasonable, but the thresholds would be chosen before anyone has seen a single finding. It is the proposal for the follow-up decision (rule 4).
- **Scanning only the built images:** the largest risk, the old MRE images, would stay invisible.

## Deutsche Fassung

**Titel:** Image-Scans berichten nur, bis ihre ersten Befunde gesichtet sind.

**Status:** Angenommen (Entscheidung des Projektinhabers, 2026-12-10, Kette A; bestätigt am 2026-12-12: „ADR-045 bleibt nur berichtend, Trivy und die anderen Sicherheitsprüfungen blockieren keinen Merge“). Für VC-X-84 Teil 3 im Pull Request des Beitragenden am 2026-12-10 entschieden („beides zuerst nur berichtend“).

**Kontext.** Der Stack besteht aus Images, die in diesem Repository gebaut werden (`de-backend`, `cockpit-ui` und die drei MRE-Overlays `api`, `tenantapi`, `pdfgenerator`, also die gepinnten MRE-Images mit wenigen gepatchten Dateien), und aus Images, die unverändert per Digest gepinnt gezogen werden (die MRE-Images von Commit `479d0ad` sowie `mongo`, `redis`, `postgres`, `caddy`). Die MRE-Images bleiben auf einem Stand und bekommen keine Sicherheitsupdates von upstream (VC-X-06: `479d0ad` bleibt die Basis, MRE 1.x ist ausgeschlossen; Fixes kommen als eigene Overlays); die Overlays erben ihre Basis. Ein Scan wird deshalb viele HIGH- und CRITICAL-Befunde melden, die sich in diesem Repository kurzfristig nicht beheben lassen. Diese Liste hat noch niemand gesehen. Ein Check, der daran scheitert, bleibt rot, blockiert Pull Requests ohne Bezug zu den Images und wird bald ignoriert; das ist schlechter als kein Check. Dependency Review (VC-X-84 Teil 2) blockiert neue verwundbare npm-Abhängigkeiten schon beim Pull Request, deckt aber nicht die Betriebssystempakete eines Images ab.

**Entscheidung.**

1. **Umfang.** Trivy prüft jedes Image aus `docker-compose.yml` und `docker-compose.proxy.yml` (die Liste wird aus den Compose-Dateien gelesen, ein neuer Dienst wird also ohne Änderung am Workflow geprüft) auf bekannte Schwachstellen der Schwere **HIGH** und **CRITICAL**.
2. **Nur berichten.** Kein Befund lässt einen Job scheitern, für gebaute und gezogene Images gleichermaßen (Trivy `exit-code: 0`).
3. **Sichtbar.** Bei einem Pull Request stehen die Befunde je Image in der Job-Zusammenfassung (Anzahl je Schwere, mit und ohne behobene Version, die ersten 100 Befunde). Bei einem Push auf `main`, wöchentlich und von Hand gestartet werden sie zusätzlich in den Security-Tab hochgeladen (Code Scanning, Kategorie `image/<service>`). Pull Requests aus Forks laden nie hoch.
4. **Erst sichten, dann über das Blockieren entscheiden.** Nach dem ersten Lauf auf `main` sichtet der Projektinhaber die Liste. Eine Folgeentscheidung, festgehalten als Ergänzung dieses ADR, legt fest, ob und ab welcher Schwere der Scan blockiert, getrennt für gebaute und gezogene Images. Der vorliegende Vorschlag: Gebaute Images blockieren bei HIGH- und CRITICAL-Befunden, für die es eine behobene Version gibt; die gezogenen MRE-Images berichten weiter (ein MRE-Upgrade gibt es nicht, VC-X-06).
5. **Feste Werkzeugversion.** Trivy läuft in fester Version (`TRIVY_VERSION`, von Hand anzuheben); die Action ist per Commit-SHA gepinnt (VC-X-09). Die Schwachstellendatenbank wird bei jedem Lauf geladen.

**Folgen.** Bis zur Folgeentscheidung scheitert kein Pull Request an einer Schwachstelle in einem Image; ein neu eingeführtes verwundbares Betriebssystempaket in den eigenen Images wird gesehen, aber nicht gestoppt, das wird für diese Phase in Kauf genommen. Der Security-Tab zeigt anfangs viele Meldungen, die meisten in den MRE-Images; sie fließen in die eigenen Overlays von VC-X-06 ein (`betrieb.md` §11.7, Backport-Pfad). Scheitert Trivy selbst (etwa beim Laden der Datenbank), scheitert der Job weiterhin: Das ist ein Betriebsfehler, kein Befund. Zeile 3 in `docs/development/ci-checks.md` wird nach dem ersten grünen Lauf abgehakt und nennt in ihren Notizen „nur berichtend“.

**Verworfene Alternativen.** Von Anfang an blockieren: rot, solange die MRE-Images alt sind, und blockiert Pull Requests ohne Bezug; der Check würde ignoriert. Von Anfang an gebaute Images blockierend, gezogene berichtend: vernünftig, aber die Schwellen würden gewählt, bevor jemand einen einzigen Befund gesehen hat; das ist der Vorschlag für die Folgeentscheidung (Regel 4). Nur die gebauten Images prüfen: Das größte Risiko, die alten MRE-Images, bliebe unsichtbar.

---

# ADR-046 — One User Interface: the Cockpit Rebuilds the MRE Screens Step by Step

**Status:** Accepted 2026-12-13, Entscheidung des Projektinhabers. Decided by the project owner on 2026-12-10 (decision E1 of `docs/development/weiterfuehrung.md` §6.1): way C, step by step, not way B. Until 2026-12-13 the status was Proposed, „accepted once Daniel has read this ADR“; the owner replaced that condition on 2026-12-13 (`docs/development/owner-decisions.md` §6). The notes "The status of this ADR stays Proposed" below record the state when they were written.
**Origin:** contributor proposal `docs/development/weiterfuehrung.md` (stage 3, #446).
**Language:** English below, German version („Deutsche Fassung“) after it. Both say the same; the English text is the reference when they differ.

## Context

For a landlord the project feels like two applications: properties, tenants, leases and rents live in the MRE landlord app (`/landlord`, opened in a new tab), bookings, finance and tax in the Cockpit (`webapps/cockpit`). The owner decided on 2026-10-30 (`docs/development/ui-guide.md` §7.1) that the Cockpit is an application of its own and that the MRE landlord app is not touched, so that MRE stays pinned and upgradable (the reason then; upgrades are excluded since 2026-12-10, VC-X-06) (ADR-036; `mre-integration.md` §56). MRE runs pinned at `479d0ad`; three images already carry security overlays (`deploy/mre-api`, `deploy/mre-tenantapi`, `deploy/mre-pdfgenerator`).

The proposal names three ways to one user interface:

- **A:** fork MRE completely and move the DE logic into it;
- **B:** take over the MRE landlord app (Next.js) into this repository and merge the Cockpit screens into it;
- **C:** the Cockpit is the one user interface and rebuilds the MRE screens a landlord needs.

The Cockpit is no longer an add-on: about 19,000 lines, about 1,100 tests, a browser test against the real stack, the session contract of `mre-integration.md` §47.2 and the style guide of `ui-guide.md` §4. It already reads MRE directly through the shared origin (`/api/v2/realms`, `/api/v2/properties`).

## Decision

1. **The Cockpit becomes the one user interface (way C).** It rebuilds, step by step, only the MRE screens a landlord uses weekly, in the order the trial stage (stage 0: the owner's live operation plus the five test scenarios) shows.
2. **The MRE landlord app stays reachable** for everything not yet rebuilt, until nobody opens it any more. This is the strangler pattern (principle 5 of the proposal) applied to the user interface.
3. **No MRE user-interface code in this repository.** The decision of 2026-10-30 (`ui-guide.md` §7.1) stays in force; a full fork of MRE stays excluded. MRE remains pinned; the Cockpit talks to it only through its HTTP API behind the shared origin.
4. **Feasibility check first, for way C (VC-X-88).** Before the first screen is rebuilt, a short check answers: which MRE screens does the landlord use weekly; which `/api/v2` calls do they need; how stable are those calls at the pinned commit `479d0ad`. Its result is recorded as an amendment of this ADR.
5. **Every MRE call the Cockpit makes is pinned and tested.** Each new call gets a contract test against the pinned version (`mre-integration.md` §49) and is reached through one adapter, not from individual components (`ui-guide.md` §7.1).

## Consequences

- Nothing of MRE's user interface is carried here, so maintaining the MRE base (VC-X-06) stays a question of the backend services and their API alone. There is no upgrade to MRE 1.x: upstream's MIT line ends at the pinned commit `479d0ad`, its 1.x releases are a new code base under the Sustainable Use License, and the owner excluded them on 2026-12-10 (VC-X-90 documents why).
- Security responsibility for MRE code does not grow: no MRE frontend code is carried here.
- The landlord keeps switching tabs for the screens not yet rebuilt; "one application" is reached last, screen by screen.
- The risk is MRE's API, which is no stable public contract. Pinning and contract tests (`mre-integration.md` §49) carry it; a call that breaks on a change of the MRE images (digest or overlay, VC-X-06) fails a test, not a landlord.
- Writing MRE data from the Cockpit (for example tenants or leases) is a change of the integration contract and follows the spec-first process each time; this ADR does not by itself allow any new MRE write.
- **Perspective (not a next step):** MRE 1.x is excluded (owner decision of 2026-12-10, licence; `weiterfuehrung.md` §6.1), so `479d0ad` is a base that receives no updates any more. Way C is therefore also the way out of that dependency: in the long run it means an own DE module for tenants and leases. Nothing of it is planned or specified by this ADR.

## Rejected Alternatives

- **A, full fork of MRE:** the project would own all MRE services and their vulnerabilities, and the DE finance architecture would be pulled into MRE's world. Excluded by the proposal itself.
- **B, take over the MRE landlord app and merge:** reverses the decision of 2026-10-30 and the reason for it; a taken-over MRE user interface is a fork, only a smaller one: taking over MRE code makes this repository responsible for it, and the three overlays already show what responsibility for MRE code costs. Moving the Cockpit into a Next.js app with MRE's conventions is the larger rebuild with the smaller benefit.
- **Staying with two applications:** leaves the main problem of the proposal unsolved.

## Amendment (VC-X-88): Feasibility of Way C at `479d0ad`

Feasibility check of point 4, 2026-12-11, by reading the code of MRE at `479d0ad` (MIT) and of this repository; no MRE instance was changed, no screen rebuilt. The status of this ADR stays Proposed.

- **Result: feasible.** The landlord app at `479d0ad` (`webapps/landlord/src/pages/[organization]/…`) runs every screen on about 25 REST routes of `/api/v2` (`services/api/src/routes.js`; `/documents` and `/templates` of the `pdfgenerator`, `/authenticator`, through the gateway).
- **Use, estimated from the code** (stage 0 decides the order):
  - *Weekly:* the rents month view with its paid and unpaid status, and the dashboard figures. Payment entry itself is already covered by the bank import and the write-back of the Cockpit.
  - *Monthly:* rent calls and reminders (`POST /emails`, the PDFs), tenant details read-only with the rent history, the lists of tenants and properties.
  - *Rarely:* editing properties, tenants and leases, templates, the Realm settings, the yearly accounting.
- **Calls already used and contract-tested by DE:** `GET /realms`, `GET /properties`, `GET /tenants`, `GET /rents/:year/:month`, `GET /rents/tenant/:id/:term`, `PATCH /rents/payment/:id/:term` (`mre.contract.test.ts`). They carry the weekly money workflow.
- **Calls without a contract test**, each needing one before first use (point 5): `PATCH /properties/:id`, `GET /rents/tenant/:id`, `GET /dashboard`, `GET /leases`, `PATCH /tenants/:id`, `POST /emails`, `GET /accounting/:year` and its CSV exports, and the `/documents/*` downloads.
- **Stability.** The base is frozen (VC-X-06), so a call's behaviour changes only with the image digest or an overlay. What the adapter has to carry:
  - Write targets come from `_id` in the body, not from the path (`PATCH /rents/payment`, `PATCH /properties`); both are always set to the same value.
  - `GET /properties/:id` and `GET /tenants/:id` answer `500` for an unknown id, not `404` (`GET /rents/tenant/:id/:term` answers `404`).
  - Dates are `DD/MM/YYYY` in both directions.
  - A rent PATCH replaces the whole settlement of its term and recomputes the later terms; `PATCH /tenants/:id` rebuilds the rent schedule.
  - A tenant holds a copy of its property that a property change does not update.
  - With the `api` overlay (`realm-398.patch`), `realmId` is removed from every body and a top-level `$` key is refused with `422`; the Cockpit sends plain bodies.
- **Write path for VC-X-91:** `PATCH /api/v2/properties/:id` with `{"_id": "<id>", "type": "<value>"}` is enough. The handler updates by `realmId` and `_id` with a body without operators, which Mongoose applies as `$set`, so fields not sent stay as they are; `type` is a free string. The MRE property form offers only its eight types: saving such a property there resets a type it does not know.
- **Order** (confirmed by the project owner on 2026-12-11: „Vorgeschlagene Reihenfolge ist gut“; stage 0 can still change it):
  1. the rents month view, read-only, on calls already tested;
  2. the lists of tenants and properties and their details read-only, with the rent history;
  3. the property editor with `PATCH /properties/:id`, contract-tested, which also carries VC-X-91;
  4. rent calls, reminders and PDFs;
  5. editing tenants and leases last, spec-first, because of the recomputed rent schedule.

**Addendum to the amendment (VC-X-88, step 3, 2026-12-13): the write path.** The owner's decision at the start of step 3 (Entscheidung des Projektinhabers, 2026-12-13, verbatim): „Jeder Schreibzugriff auf MRE läuft über das DE-Backend, nie aus dem Browser, nach dem Muster von Write-back und §58W: `Idempotency-Key`, `If-Match` gegen den gelesenen Stand, Realm-Prüfung, Vertragstest für `PATCH /properties` vorab. Das entscheidet zugleich die Machbarkeits-Frage aus VC-X-88, deshalb gehört das Ergebnis dort als Nachtrag hinein.“ The status of this ADR stays Proposed.

- **Rule.** The Cockpit reads MRE in the browser (steps 1 and 2) but never writes to it from there. Every MRE write is a DE command:
  - the DE backend makes the MRE call with the caller's token and Realm;
  - no database transaction is open during the call;
  - it reads before it writes and verifies after (as the rent write-back, api-design §37.4);
  - with `Idempotency-Key` (§15) and `If-Match` on the state read (§16.1);
  - each new MRE write call gets a contract test against the pinned images first, in a pull request of its own.
- **The first case:** `PATCH /api/v2/properties/:id` for the property editor and the type „Haus“ (VC-X-98, VC-X-91), specified in api-design §37.11. MRE keeps no version of a property, so `If-Match` rests on a hash of the fields DE reads (§37.11 rule 4).
- **What reading the code at `479d0ad` adds to the point "Write path for VC-X-91" above:**
  - a PATCH for an id that is not in the Realm finds no document and answers `500` without a change;
  - the answer carries `phone`, `digicode` and the Tenants' names of the occupancy, which DE drops unread;
  - what MRE does with a body **without** `_id` cannot be read from the code. The contract test decides it.
- **Result of the contract test** (code PR (1) of §37.11, #479; CI job `compose-smoke` against the pinned images with their overlays): **the write path can go on.** All eight cases of §37.11 rule 2 are pinned. A body **without** `_id` answers `500` and changes **no** property, neither in the Realm nor in another Realm of the same account. Read from the code, the reason is that Mongoose keeps `_id: undefined` in the filter and the driver sends it as `null`, which matches nothing. So neither branch of the rule decided for this case (Entscheidung des Projektinhabers, 2026-12-13, §37.11 question 10) applies; DE still always sends `_id`, pinned by a mutation in code PR (2). An id of another Realm or an unknown id answers `500` without a change; `address` is set as a whole; `realmId` in the body is dropped and a top-level `$set` refused (overlay).

**Second addendum to the amendment (VC-X-100, step 4, 2026-12-14): the PDF route and `POST /emails`.** The ten questions of step 4 were decided by the owner on 2026-12-14 (api-design §37.12, "The owner's decision (verbatim)"). Rule 1 (1) and (2) put the results of the contract tests of MRE's PDF route and of `POST /emails` here. The status of this ADR stays Accepted (2026-12-13).
- **Result of the contract test** (code PR (1) of §37.12, #487, `mre-documents.contract.test.ts`; CI job `compose-smoke` against the pinned images with their overlays): **reading the PDFs can go on.**
  - `GET /api/v2/documents/:document/:id/:term` answers `200` with a PDF for each of the four types (`invoice`, `rentcall`, `rentcall_reminder`, `rentcall_last_reminder`).
  - The text of each PDF, extracted in the test, holds the Tenant's name and the month, and not the name of a second Tenant of the same Realm.
  - The file name MRE sends is `<name>-<term>.pdf` in the overlay's character set (letters, digits, `.`, `_`, `-`, space).
  - Another Realm of the same account, an unknown type, a malformed id or term and an unknown Tenant answer `404`; no token answers `401`. None of them gives a PDF.
- **What follows for the code:** the cockpit fetches the PDF in the browser, directly from MRE, with the landlord's MRE session; DE never fetches or stores it (§37.12 rule 3). Sending stays in code PR (4), behind `DE_ALLOW_SENDING_EMAILS`, off by default.
- **Result of the contract test of `POST /emails`** (code PR (2) of §37.12, `mre-emails.contract.test.ts`; CI job `compose-smoke` against the pinned images with their overlays, now including `deploy/mre-emailer`, and a local SMTP catcher, `docker-compose.mail-test.yml`): **sending can be built in code PR (4).**
  - *Emailer switch off* (`ALLOW_SENDING_EMAILS: 'false'`, the stack's value), with a Realm whose mail account points at the catcher: one Tenant and one term answer `200` with one entry `{ name, tenantId, document, term, "0": { document, tenantId, term, email, status } }`: MRE spreads the emailer's answer, an array with one element per contact address, into the entry, so the result sits under `"0"`; with the switch off `"0".email` is `test@example.com` and `"0".status.id` is `<devid>`; no mail reaches the catcher, and the following reads of the term and the month show no sending. Two Tenants and two terms are answered in the order MRE finds the Tenants, each with the term of the same position in that order, not of the request (pinned as it is; §37.12 sends one Tenant per call). A Tenant of another Realm gives `200` and an empty answer. One Tenant that fails (no lease) makes the whole answer `500`, although the other entry was processed; the failed entry has no `"0"` but `error: { status: 500, message }`, and the message names the Tenant.
  - *Emailer switch on* (only in the test run): `"0".email` is the Tenant's address and `"0".status.id` a real message id; exactly one mail with the PDF attached reaches the catcher, MRE records the sending for the term, and the DE backend reads it as a notice `{ document, sentAt }` in the term and in the month. The switch is set back to `'false'` at the end of the job.
  - `POST /emails` is no longer a call without a contract test; the `/documents/*` downloads have had theirs since code PR (1).
- **What follows for the code:** the emailer's `ALLOW_SENDING_EMAILS` is the only switch of MRE's sending (`betrieb.md` §11.10). Code PR (4) calls `POST /emails` with one Tenant and one term only, reads only `"0".status.id` (`<devid>` = not sent) and whether `error` is there, and treats `500` as a failure of the one sending. `name`, `"0".email`, `"0".status.to`, `"0".status.message` and `error.message` carry the Tenant's name or address: DE never reads, keeps, logs or audits them (§37.12 rule 4, addition to question 10).

**Third addendum to the amendment (VC-X-103, step 5, 2026-12-16): `PATCH /tenants/:id`.** The eleven questions of step 5 were decided by the owner on 2026-12-16 (api-design §37.13). Rule 2 puts the result of the contract test of `PATCH /tenants/:id` here. The status of this ADR stays Accepted (2026-12-13).
- **Result of the contract test** (code PR (1) of §37.13, #504, `mre-tenants.contract.test.ts`; CI job `compose-smoke` against the pinned images with their overlays): **editing a lease can go on, with three changes.**
  - A body built from the list record, without the fields `toOccupantData` adds, is a no-op; a body without `reference` gets a new random one, so DE always sends it.
  - MRE carries two lines of one property: a line split on the first of a month leaves every earlier term and every payment as it was. The rent change from a month (`AMOUNTS_FROM`) stays.
  - A termination, an extension and new advance payments behave as §37.13 expected; a termination before a paid term answers `409` without a change.
  - **A termination cannot be withdrawn**: `null`, `''` and a missing `terminationDate` all keep the stored date, while the schedule is rebuilt to `endDate`. MRE's own form sends `''` and cannot withdraw it either. By the owner's decision of 2026-12-16 `WITHDRAW_TERMINATION` dropped out of step 5 (backlog VC-X-104 for later).
  - Another Realm's Tenant and an unknown id answer `404` without a change; a malformed id `500`; without `name` `422`; the overlay drops `realmId` and refuses a top-level `$set`.
- **What follows for the code:** code PR (2) builds the body exactly as the no-op case does, always with `reference`, and carries the Tenant's name, contacts and address in transit only (§37.13 rule 3).

## Deutsche Fassung

**Titel:** Eine Oberfläche: Das Cockpit baut die MRE-Bildschirme schrittweise nach.

**Status:** Accepted 2026-12-13, Entscheidung des Projektinhabers. Vom Projektinhaber am 2026-12-10 entschieden (Entscheidung E1 in `docs/development/weiterfuehrung.md` §6.1): Weg C, schrittweise, nicht Weg B. Bis 2026-12-13 war der Status „Vorgeschlagen“, „angenommen, wenn Daniel diesen ADR gelesen hat“; diese Bedingung hat der Projektinhaber am 2026-12-13 ersetzt (`docs/development/owner-decisions.md` §6). Die Sätze „Der Status bleibt Vorgeschlagen“ weiter unten geben den Stand beim Schreiben wieder.

**Kontext.** Für Vermieter fühlt sich das Projekt wie zwei Anwendungen an: Objekte, Mieter, Verträge und Mieten in der MRE-Vermieter-App (`/landlord`, im neuen Tab), Buchungen, Finanzen und Steuer im Cockpit (`webapps/cockpit`). Am 2026-10-30 hat der Projektinhaber entschieden (`docs/development/ui-guide.md` §7.1), dass das Cockpit eine eigene Anwendung ist und die MRE-Vermieter-App nicht angefasst wird, damit MRE gepinnt und upgradefähig bleibt (der Grund damals; Upgrades sind seit dem 2026-12-10 ausgeschlossen, VC-X-06) (ADR-036; `mre-integration.md` §56). MRE läuft gepinnt auf `479d0ad`; drei Images tragen schon Sicherheits-Overlays (`deploy/mre-api`, `deploy/mre-tenantapi`, `deploy/mre-pdfgenerator`). Der Vorschlag nennt drei Wege zu einer Oberfläche: A, MRE komplett forken und die DE-Logik hineinziehen; B, die MRE-Vermieter-App (Next.js) ins Repository übernehmen und die Cockpit-Bildschirme hineinführen; C, das Cockpit ist die eine Oberfläche und baut die MRE-Bildschirme nach, die ein Vermieter braucht. Das Cockpit ist kein Anhängsel mehr: rund 19.000 Zeilen, rund 1.100 Tests, ein Browsertest gegen den echten Stack, der Sitzungsvertrag aus `mre-integration.md` §47.2 und das Designsystem aus `ui-guide.md` §4. Es liest MRE schon heute direkt über die gemeinsame Origin (`/api/v2/realms`, `/api/v2/properties`).

**Entscheidung.**

1. **Das Cockpit wird die eine Oberfläche (Weg C).** Es baut schrittweise nur die MRE-Bildschirme nach, die ein Vermieter wöchentlich nutzt, in der Reihenfolge, die Etappe 0 zeigt (der Echtbetrieb des Projektinhabers und die fünf Szenarien in der Testumgebung).
2. **Die MRE-Vermieter-App bleibt erreichbar** für alles noch nicht Nachgebaute, bis sie niemand mehr öffnet. Das ist das Strangler-Muster (Prinzip 5 des Vorschlags), auf die Oberfläche angewandt.
3. **Kein MRE-Oberflächencode in diesem Repository.** Die Entscheidung vom 2026-10-30 (`ui-guide.md` §7.1) bleibt bestehen; ein Komplett-Fork von MRE bleibt ausgeschlossen. MRE bleibt gepinnt; das Cockpit spricht nur über seine HTTP-API hinter der gemeinsamen Origin mit ihm.
4. **Zuerst ein Machbarkeits-Check, für Weg C (VC-X-88).** Bevor der erste Bildschirm nachgebaut wird, klärt ein kurzer Check: Welche MRE-Bildschirme nutzt der Vermieter wöchentlich, welche `/api/v2`-Aufrufe brauchen sie, und wie stabil sind diese im gepinnten Stand `479d0ad`. Das Ergebnis wird als Ergänzung dieses ADR festgehalten.
5. **Jeder MRE-Aufruf des Cockpits ist gepinnt und getestet.** Jeder neue Aufruf bekommt einen Vertragstest gegen die gepinnte Version (`mre-integration.md` §49) und läuft über einen Adapter, nicht aus einzelnen Komponenten (`ui-guide.md` §7.1).

**Folgen.** Hier liegt nichts von MREs Oberfläche, die Pflege der MRE-Basis (VC-X-06) bleibt also allein eine Frage der Backend-Dienste und ihrer API. Ein Upgrade auf MRE 1.x gibt es nicht: Die MIT-Linie von upstream endet am gepinnten Commit `479d0ad`, die Releases 1.x sind eine neue Codebasis unter der Sustainable Use License, und der Projektinhaber hat sie am 2026-12-10 ausgeschlossen (VC-X-90 dokumentiert die Gründe). Die Sicherheitsverantwortung für MRE-Code wächst nicht, weil hier kein MRE-Oberflächencode liegt. Für noch nicht nachgebaute Bildschirme wechselt der Vermieter weiter den Tab; „eine Anwendung“ wird zuletzt erreicht, Bildschirm für Bildschirm. Das Risiko ist die MRE-API, die kein stabiler öffentlicher Vertrag ist; Pinning und Vertragstests (`mre-integration.md` §49) tragen es, ein Aufruf, der bei einer Änderung der MRE-Images (Digest oder Overlay, VC-X-06) bricht, lässt einen Test scheitern und nicht den Vermieter. MRE-Daten aus dem Cockpit zu schreiben (etwa Mieter oder Verträge) ändert den Integrationsvertrag und folgt jedes Mal dem Spec-first-Ablauf; dieser ADR erlaubt für sich keinen neuen Schreibzugriff auf MRE. **Perspektive (kein nächster Schritt):** MRE 1.x ist ausgeschlossen (Entscheidung des Projektinhabers vom 2026-12-10, Lizenz; `weiterfuehrung.md` §6.1), `479d0ad` bekommt also keine Updates mehr. Weg C ist damit zugleich der Weg aus dieser Abhängigkeit: Langfristig heißt das ein eigenes DE-Modul für Mieter und Verträge. Dieser ADR plant oder spezifiziert davon nichts.

**Verworfene Alternativen.** A, MRE komplett forken: Das Projekt trüge alle MRE-Dienste und ihre Schwachstellen, und die DE-Finanzarchitektur würde in MREs Welt gezogen; schon der Vorschlag schließt das aus. B, die MRE-Vermieter-App übernehmen und zusammenführen: kehrt die Entscheidung vom 2026-10-30 und ihren Grund um; eine übernommene MRE-Oberfläche ist ein Fork, nur kleiner: Mit übernommenem MRE-Code wird dieses Repository für ihn verantwortlich, und die drei Overlays zeigen schon heute, was Verantwortung für MRE-Code kostet. Das Cockpit in eine Next.js-App mit MREs Konventionen zu heben, ist der größere Umbau mit dem kleineren Nutzen. Bei zwei Anwendungen bleiben: lässt das Hauptproblem des Vorschlags ungelöst.

**Ergänzung (VC-X-88): Machbarkeit von Weg C am Stand `479d0ad`.** Machbarkeits-Check nach Punkt 4, 2026-12-11, durch Lesen des MRE-Codes am Stand `479d0ad` (MIT) und dieses Repositorys; keine MRE-Instanz geändert, kein Bildschirm nachgebaut. Der Status bleibt Vorgeschlagen.

- **Ergebnis: machbar.** Die Vermieter-App am Stand `479d0ad` stützt alle Bildschirme auf rund 25 REST-Routen von `/api/v2` (`services/api/src/routes.js`; `/documents` und `/templates` des `pdfgenerator`, `/authenticator`, über das Gateway).
- **Nutzung, aus dem Code geschätzt** (die Reihenfolge entscheidet Etappe 0):
  - *Wöchentlich:* die Monatsansicht der Mieten mit bezahlt und offen, dazu die Kennzahlen des Dashboards. Das Erfassen der Zahlungen deckt das Cockpit mit Bankimport und Rückschreiben schon ab.
  - *Monatlich:* Mietaufforderungen und Mahnungen (`POST /emails`, die PDFs), Mieterdetails nur lesend mit dem Mietverlauf, die Listen der Mieter und Objekte.
  - *Selten:* Objekte, Mieter und Verträge bearbeiten, Vorlagen, Einstellungen des Bestands, die Jahresbuchhaltung.
- **Schon von DE genutzt und per Vertragstest geprüft:** `GET /realms`, `GET /properties`, `GET /tenants`, `GET /rents/:year/:month`, `GET /rents/tenant/:id/:term`, `PATCH /rents/payment/:id/:term`. Sie tragen den wöchentlichen Geldablauf.
- **Ohne Vertragstest**, je einer vor der ersten Nutzung (Punkt 5): `PATCH /properties/:id`, `GET /rents/tenant/:id`, `GET /dashboard`, `GET /leases`, `PATCH /tenants/:id`, `POST /emails`, `GET /accounting/:year` mit den CSV-Exporten, die Downloads unter `/documents/*`.
- **Stabilität.** Die Basis ist eingefroren (VC-X-06); ein Aufruf ändert sein Verhalten nur mit dem Image-Digest oder einem Overlay. Der Adapter muss tragen:
  - Das Ziel eines Schreibaufrufs kommt aus `_id` im Body, nicht aus dem Pfad (`PATCH /rents/payment`, `PATCH /properties`); beide werden immer gleich gesetzt.
  - `GET /properties/:id` und `GET /tenants/:id` antworten für eine unbekannte ID mit `500`, nicht `404` (`GET /rents/tenant/:id/:term` antwortet mit `404`).
  - Datumsangaben sind `DD/MM/YYYY`, in beide Richtungen.
  - Ein Miet-PATCH ersetzt die ganze Abrechnung seines Termins und rechnet die späteren neu; `PATCH /tenants/:id` baut den Mietplan neu.
  - Ein Mieter hält eine Kopie seines Objekts, die eine Änderung am Objekt nicht nachzieht.
  - Mit dem `api`-Overlay (`realm-398.patch`) wird `realmId` aus jedem Body entfernt und ein `$`-Schlüssel auf oberster Ebene mit `422` abgewiesen; das Cockpit schickt einfache Bodies.
- **Schreibweg für VC-X-91:** `PATCH /api/v2/properties/:id` mit `{"_id": "<id>", "type": "<wert>"}` genügt. Der Handler ändert nach `realmId` und `_id` mit einem Body ohne Operatoren, den Mongoose als `$set` anwendet; nicht gesendete Felder bleiben, `type` ist freier Text. Das MRE-Objektformular bietet nur seine acht Arten: Wer das Objekt dort speichert, setzt eine ihm unbekannte Art zurück.
- **Reihenfolge** (vom Projektinhaber am 2026-12-11 bestätigt: „Vorgeschlagene Reihenfolge ist gut“; Etappe 0 kann sie noch ändern):
  1. die Monatsansicht der Mieten, nur lesend, auf schon geprüften Aufrufen;
  2. die Listen der Mieter und Objekte und ihre Details nur lesend, mit dem Mietverlauf;
  3. der Objekteditor mit `PATCH /properties/:id`, per Vertragstest geprüft, der zugleich VC-X-91 trägt;
  4. Mietaufforderungen, Mahnungen und PDFs;
  5. Mieter und Verträge bearbeiten zuletzt, spec-first, wegen des neu berechneten Mietplans.

**Nachtrag zur Ergänzung (VC-X-88, Schritt 3, 2026-12-13): der Schreibweg.** Die Entscheidung des Projektinhabers zum Start von Schritt 3 (Entscheidung des Projektinhabers, 2026-12-13, wörtlich): „Jeder Schreibzugriff auf MRE läuft über das DE-Backend, nie aus dem Browser, nach dem Muster von Write-back und §58W: `Idempotency-Key`, `If-Match` gegen den gelesenen Stand, Realm-Prüfung, Vertragstest für `PATCH /properties` vorab. Das entscheidet zugleich die Machbarkeits-Frage aus VC-X-88, deshalb gehört das Ergebnis dort als Nachtrag hinein.“ Der Status dieses ADR bleibt Vorgeschlagen.

- **Regel.** Das Cockpit liest MRE im Browser (Schritte 1 und 2), schreibt von dort aber nie. Jeder Schreibzugriff auf MRE ist ein DE-Befehl:
  - das DE-Backend ruft MRE mit Token und Realm des Aufrufers auf;
  - während des Aufrufs ist keine Datenbanktransaktion offen;
  - es liest vor dem Schreiben und prüft danach (wie das Rückschreiben der Miete, api-design §37.4);
  - mit `Idempotency-Key` (§15) und `If-Match` auf den gelesenen Stand (§16.1);
  - jeder neue schreibende MRE-Aufruf bekommt zuerst einen Vertragstest gegen die gepinnten Images, in einem eigenen Pull Request.
- **Der erste Fall:** `PATCH /api/v2/properties/:id` für den Objekteditor und die Art „Haus“ (VC-X-98, VC-X-91), spezifiziert in api-design §37.11. MRE führt keine Version eines Objekts, deshalb stützt sich `If-Match` auf einen Hash der Felder, die DE liest (§37.11 Regel 4).
- **Was das Lesen des Codes am Stand `479d0ad` zum Punkt „Schreibweg für VC-X-91“ oben ergänzt:**
  - ein PATCH für eine ID, die nicht im Realm liegt, findet kein Dokument und antwortet `500`, ohne etwas zu ändern;
  - die Antwort enthält `phone`, `digicode` und die Namen der Mieter aus der Belegung; DE verwirft sie ungelesen;
  - was MRE mit einem Body **ohne** `_id` macht, lässt sich aus dem Code nicht ablesen. Das entscheidet der Vertragstest.
- **Ergebnis des Vertragstests** (Code-PR (1) aus §37.11, #479; CI-Job `compose-smoke` gegen die gepinnten Images mit ihren Overlays): **Der Schreibweg kann weitergehen.** Alle acht Fälle aus §37.11 Regel 2 sind festgehalten. Ein Body **ohne** `_id` antwortet `500` und ändert **kein** Objekt, weder im Realm noch in einem anderen Realm desselben Kontos. Aus dem Code gelesen liegt das daran, dass Mongoose `_id: undefined` im Filter behält und der Treiber es als `null` sendet, das auf kein Dokument passt. Damit greift keiner der beiden Zweige der für diesen Fall entschiedenen Regel (Entscheidung des Projektinhabers, 2026-12-13, §37.11 Frage 10); DE sendet `_id` trotzdem immer, festgenagelt durch eine Mutation in Code-PR (2). Eine ID eines anderen Realms oder eine unbekannte ID antwortet `500` ohne Änderung; `address` wird als Ganzes gesetzt; `realmId` im Body wird verworfen und ein `$set` auf oberster Ebene abgelehnt (Overlay).

**Zweiter Nachtrag zur Ergänzung (VC-X-100, Schritt 4, 2026-12-14): die PDF-Route und `POST /emails`.** Die zehn Fragen zu Schritt 4 hat der Projektinhaber am 2026-12-14 entschieden (api-design §37.12, „The owner's decision (verbatim)“). Regel 1 (1) und (2) legen die Ergebnisse der Vertragstests der PDF-Route von MRE und von `POST /emails` hierher. Der Status dieses ADR bleibt Accepted (2026-12-13).
- **Ergebnis des Vertragstests** (Code-PR (1) aus §37.12, #487, `mre-documents.contract.test.ts`; CI-Job `compose-smoke` gegen die gepinnten Images mit ihren Overlays): **Das Lesen der PDFs kann weitergehen.**
  - `GET /api/v2/documents/:document/:id/:term` antwortet für jede der vier Arten (`invoice`, `rentcall`, `rentcall_reminder`, `rentcall_last_reminder`) mit `200` und einem PDF.
  - Der im Test ausgelesene Text jedes PDFs enthält den Namen des Mieters und den Monat, aber nicht den Namen eines zweiten Mieters desselben Realms.
  - Der Dateiname, den MRE sendet, ist `<name>-<term>.pdf` im Zeichenvorrat des Overlays (Buchstaben, Ziffern, `.`, `_`, `-`, Leerzeichen).
  - Ein anderer Realm desselben Kontos, eine unbekannte Art, eine fehlerhafte ID oder Periode und ein unbekannter Mieter antworten `404`; ohne Token antwortet die Route `401`. Keiner dieser Fälle liefert ein PDF.
- **Was daraus für den Code folgt:** Das Cockpit holt das PDF im Browser direkt bei MRE, mit der MRE-Sitzung des Vermieters; DE holt oder speichert es nie (§37.12 Regel 3). Das Senden bleibt in Code-PR (4), hinter `DE_ALLOW_SENDING_EMAILS`, standardmäßig aus.
- **Ergebnis des Vertragstests von `POST /emails`** (Code-PR (2) aus §37.12, `mre-emails.contract.test.ts`; CI-Job `compose-smoke` gegen die gepinnten Images mit ihren Overlays, jetzt auch `deploy/mre-emailer`, und einen lokalen SMTP-Fänger, `docker-compose.mail-test.yml`): **Das Senden kann in Code-PR (4) gebaut werden.**
  - *Schalter des Emailers aus* (`ALLOW_SENDING_EMAILS: 'false'`, der Wert des Stacks), mit einem Realm, dessen E-Mail-Konto auf den Fänger zeigt: Ein Mieter und eine Periode antworten `200` mit einem Eintrag `{ name, tenantId, document, term, "0": { document, tenantId, term, email, status } }`: MRE breitet die Antwort des Emailers, ein Array mit einem Element je Kontaktadresse, in den Eintrag aus, das Ergebnis steht also unter `"0"`; bei ausgeschaltetem Schalter ist `"0".email` `test@example.com` und `"0".status.id` `<devid>`; beim Fänger kommt keine E-Mail an, und die folgenden Lesungen der Periode und des Monats zeigen keine Sendung. Zwei Mieter und zwei Perioden werden in der Reihenfolge beantwortet, in der MRE die Mieter findet, jeder mit der Periode derselben Position in dieser Reihenfolge, nicht der Anfrage (so festgehalten, wie es ist; §37.12 sendet je Aufruf einen Mieter). Ein Mieter eines anderen Realms ergibt `200` und eine leere Antwort. Ein Mieter, der scheitert (ohne Vertrag), macht die ganze Antwort zu `500`, obwohl der andere Eintrag bearbeitet wurde; der gescheiterte Eintrag hat kein `"0"`, sondern `error: { status: 500, message }`, und die Meldung nennt den Mieter.
  - *Schalter an* (nur im Testlauf): `"0".email` ist die Adresse des Mieters und `"0".status.id` eine echte Nachrichten-ID; genau eine E-Mail mit dem PDF im Anhang erreicht den Fänger, MRE vermerkt die Sendung zur Periode, und das DE-Backend liest sie als Mitteilung `{ document, sentAt }` in der Periode und im Monat. Am Ende des Jobs steht der Schalter wieder auf `'false'`.
  - `POST /emails` ist kein Aufruf ohne Vertragstest mehr; die Downloads unter `/documents/*` haben ihren seit Code-PR (1).
- **Was daraus für den Code folgt:** `ALLOW_SENDING_EMAILS` des Emailers ist der einzige Schalter für das Senden in MRE (`betrieb.md` §11.10). Code-PR (4) ruft `POST /emails` nur mit einem Mieter und einer Periode auf, liest nur `"0".status.id` (`<devid>` = nicht gesendet) und ob `error` da ist, und wertet `500` als Fehlschlag dieser einen Sendung. `name`, `"0".email`, `"0".status.to`, `"0".status.message` und `error.message` tragen Namen oder Adresse des Mieters: DE liest, speichert, protokolliert und auditiert sie nie (§37.12 Regel 4, Zusatz zu Frage 10).

**Dritter Nachtrag zur Ergänzung (VC-X-103, Schritt 5, 2026-12-16): `PATCH /tenants/:id`.** Die elf Fragen zu Schritt 5 hat der Projektinhaber am 2026-12-16 entschieden (api-design §37.13). Regel 2 legt das Ergebnis des Vertragstests von `PATCH /tenants/:id` hierher. Der Status dieses ADR bleibt Accepted (2026-12-13).
- **Ergebnis des Vertragstests** (Code-PR (1) aus §37.13, #504, `mre-tenants.contract.test.ts`; CI-Job `compose-smoke` gegen die gepinnten Images mit ihren Overlays): **Das Bearbeiten eines Mietvertrags kann weitergehen, mit drei Änderungen.**
  - Ein Body aus dem Listeneintrag, ohne die Felder, die `toOccupantData` hinzufügt, ändert nichts; ein Body ohne `reference` bekommt eine neue zufällige, deshalb sendet DE sie immer.
  - MRE trägt zwei Zeilen desselben Objekts: Eine Zeile, die am Ersten eines Monats geteilt wird, lässt jeden früheren Termin und jede Zahlung unverändert. Die Mietänderung ab einem Monat (`AMOUNTS_FROM`) bleibt.
  - Kündigung, Verlängerung und neue Vorauszahlungen verhalten sich wie in §37.13 erwartet; eine Kündigung vor einem bezahlten Termin antwortet `409` ohne Änderung.
  - **Eine Kündigung lässt sich nicht zurücknehmen**: `null`, `''` und ein fehlendes `terminationDate` behalten alle das gespeicherte Datum, während der Mietplan bis `endDate` neu aufgebaut wird. Das Formular von MRE sendet `''` und kann sie ebenfalls nicht zurücknehmen. Nach der Entscheidung des Projektinhabers vom 2026-12-16 entfällt `WITHDRAW_TERMINATION` für Schritt 5 (Backlog VC-X-104 für später).
  - Ein Mieter eines anderen Realms und eine unbekannte ID antworten `404` ohne Änderung; eine fehlerhafte ID `500`; ohne `name` `422`; das Overlay verwirft `realmId` und lehnt ein `$set` auf oberster Ebene ab.
- **Was daraus für den Code folgt:** Code-PR (2) baut den Body genau wie im Fall ohne Änderung, immer mit `reference`, und trägt Name, Kontakte und Adresse des Mieters nur im Transit (§37.13 Regel 3).

---

# Open Decisions

All decisions originally recorded here have been resolved (see the "Resolved by" status on each). The entries are retained as a historical record of the open questions and their resolutions. Should new architectural questions arise, add them here as `ADR-OPEN-*` with status `Open` until a resolving ADR is accepted.

---

# ADR-OPEN-001 — Storage Technology for New Domains

**Status:** Resolved by ADR-031

The DE Investment Layer uses a separate PostgreSQL datastore.

MRE retains its existing MongoDB persistence.

The systems integrate through APIs and explicit references rather than shared persistence.

---

# ADR-OPEN-002 — Application Process Structure

**Status:** Resolved by ADR-026

The initial DE Investment Layer is implemented as a modular monolith.

Domain boundaries remain mandatory; separate deployment boundaries require a demonstrated need and a future ADR.

---

# ADR-OPEN-003 — Party-to-MRE Identity Mapping

**Status:** Resolved by ADR-002A and ADR-009

The MRE deep dive established that Party mappings use stable external references with Realm context where applicable.

MRE Tenant identity is not treated as synonymous with one canonical Party.

Detailed persistence schema remains an implementation concern rather than an unresolved architecture decision.

---

# ADR-OPEN-004 — Confirmed Transaction Mutability

**Status:** Resolved by ADR-037

**Resolution:** Confirmed transactions are immutable (append-only); corrections use a linked reversal record plus a new corrected Transaction. Draft transactions remain editable. The original open question is retained below for context.

Question:

Should confirmed Ledger Transactions become technically append-only?

Possible strategies include:

- strict immutability
- reversible correction records
- controlled audited editing

Auditability must remain guaranteed.

---

# ADR-OPEN-005 — Shared Loan Allocation Basis

**Status:** Resolved by ADR-038

**Resolution:** One explicit percentage allocation per PropertyReference (summing to 100%), defaulted from financed purchase amount, user-overridable, applied uniformly to principal, interest, and remaining debt. The original open question is retained below for context.

`LoanAllocation` itself is accepted by ADR-014.

The original open question was which allocation basis should be used when one Loan finances or secures several PropertyReferences, particularly for:

- principal
- interest
- remaining debt
- financing cashflow

between PropertyReferences for property-level analytics?

Possible allocation bases may include:

- explicit percentage
- financed purchase amount
- collateral value
- user-defined allocation

The Loan itself must remain a single canonical entity.

---

# ADR-OPEN-006 — Security Deposit FinancialAccount Metadata

**Status:** Resolved by ADR-039

**Resolution:** FinancialAccount stays generic with a purpose/type flag (`securityDeposit`); deposit-specific facts live in the Security Deposit domain (ADR-013). Interest treatment is a minimal flag in the MVP. The original open question is retained below for context.

Security Deposit accounts use the canonical `FinancialAccount` entity.

The original open question was whether FinancialAccount requires specialized Security Deposit metadata for:

- deposit-holder role
- legal separation
- interest treatment
- multiple rental relationships

IBAN remains an external account identifier, not internal entity identity.

Initial scope should remain pragmatic.

---

# ADR-OPEN-007 — Metric Snapshot Persistence Strategy

**Status:** Resolved by ADR-040

**Resolution:** Snapshots are triggered on-demand and automatically at tax-year end; periodic and change-triggered snapshotting are deferred. The original open question is retained below for context.

The decision to store versioned Investment Metric Snapshots is accepted.

The original open question was how snapshots are triggered:

- periodic
- on-demand
- after material source-data changes
- at year-end
- combination

---

# ADR-OPEN-008 — Document Storage

**Status:** Resolved by ADR-035

Document binaries use a storage abstraction.

The initial/default implementation uses a local persistent filesystem volume, while canonical metadata remains in PostgreSQL.

Additional storage adapters may be introduced later without changing the domain model.

---

# ADR-OPEN-009 — Rule Engine Implementation

**Status:** Resolved by ADR-041

**Resolution:** Country rules are versioned, unit-tested code modules (TypeScript), not a generic rule engine, consistent with `AGENTS.md` §34. The original open question is retained below for context.

The need for versioned country rules is accepted.

The original open question was:

- code-based rule packages
- declarative rules
- configuration-driven rules
- hybrid approach

Correctness and testability are more important than configurability.

---

# ADR-OPEN-010 — Investment Formula Versioning

**Status:** Resolved by ADR-042

**Resolution:** Each formula carries a version id; every snapshot pins the formula version(s) used; historical snapshots are never silently recalculated (recalculation creates a new snapshot). The original open question is retained below for context.

Because metric snapshots are persisted, calculation formula changes need explicit versioning.

The platform must define how:

- formula versions
- historical snapshots
- recalculation

interact.

---

# Normative Integration Terminology

The following terminology is architectural, not stylistic:

| Meaning | Required Term |
|---|---|
| MRE rentable operational object | `Property` |
| DE reference to MRE Property | `PropertyReference` |
| Separate rentable sub-unit | Deferred; no MVP `Unit` |
| MRE reusable rental-term model | `Lease Definition` |
| DE reference to concrete MRE rental relationship | `RentalContractReference` |
| DE bank/cash account | `FinancialAccount` |
| Authenticated MRE user | `MRE Account` |
| MRE rent-state ↔ DE cash matching | `RentPaymentReconciliation` |
| DE canonical datastore | PostgreSQL |
| MRE operational datastore | existing MRE MongoDB |
| DE runtime | Node.js 24 LTS + TypeScript |
| Canonical monetary arithmetic | exact Decimal / Money abstraction |
| DE binary document storage | `DocumentStorage` abstraction |

DE-owned entities use `propertyReferenceId` rather than generic `propertyId`.

This terminology must remain aligned with the Domain Model, Data Model, Glossary and API Design.

---

# Decision Hierarchy

In case of conflict, project decisions should be interpreted using the canonical authority hierarchy (identical across `docs/constitution.md` governance, `docs/project-brief.md` and `AGENTS.md`):

1. `docs/constitution.md` — Constitution
2. accepted decisions in `docs/architecture/architecture-decisions.md` — Accepted Architecture Decisions
3. `docs/architecture/domain-model.md` — Domain Model
4. `docs/architecture/data-model.md` — Data Model
5. `docs/glossary.md` — Glossary
6. `docs/architecture/api-design.md` — API Design (with the domains split out into `docs/architecture/api/`)
7. relevant domain- and product-specific specifications — including `docs/architecture/architecture-overview.md` and `docs/product/product-specification.md`
8. implementation documentation
9. existing code

For verified upstream MRE semantics, `docs/architecture/mre-integration.md` is the authoritative reference. This special authority never overrides the Constitution or any Accepted Architecture Decision; where a genuine conflict remains, do not silently choose an interpretation — `AGENTS.md` §33 (Stop Conditions) applies.

A lower-level entry must not silently violate a higher-level accepted decision.

---

# Amendment Rule

An Accepted ADR may be changed.

It must not simply be deleted or rewritten as though the previous decision never existed.

A replacement decision should:

- reference the superseded ADR
- explain why circumstances changed
- document migration consequences
- preserve historical reasoning

Suggested status progression:

```text
Proposed
    ↓
Accepted
    ↓
Deprecated
    ↓
Superseded
```

where appropriate.

---

# AI Contributor Instruction

AI coding agents working on this repository must treat all `Accepted` decisions as constraints.

They must not:

- redesign an accepted domain boundary without explicit instruction
- introduce duplicate financial state
- modify MRE core merely for implementation convenience
- convert derived metrics into manually editable state
- bypass human confirmation for AI suggestions
- add speculative complexity for unsupported edge cases
- reintroduce `Unit` into MVP domain logic
- treat MRE `Lease` as the concrete rental contract
- use generic DE `propertyId` instead of `propertyReferenceId`
- use `Account` for DE financial-account semantics
- merge MRE operational settlement state with DE canonical cash
- replace PostgreSQL with MRE MongoDB for DE canonical persistence without a superseding ADR
- introduce microservices merely to mirror domain boundaries
- use binary floating-point arithmetic for canonical Money calculations
- introduce a second independent username/password identity system for the integrated DE application
- make DE domain entities depend directly on local filesystem paths
- deeply modify MRE core when the capability can remain in the separate `vermieter-cockpit` repository

If an implementation appears to require violating an Accepted ADR, the agent should surface the conflict rather than silently implementing around it.

---

# Closing Principle

Architecture is not the collection of technologies used by the project.

Architecture is the collection of constraints that keep the system coherent as it evolves.

The purpose of these decisions is therefore not to prevent change.

It is to ensure that change remains deliberate.

> Extend before modifying.  
> Reference before duplicating.  
> Derive before storing.  
> Default before overriding.  
> Explain before automating.