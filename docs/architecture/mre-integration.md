# MicroRealEstate Integration

**Project:** Vermieter Cockpit DE *(working title)*  
**Version:** 0.1  
**Status:** Living Document  
**Document Type:** Integration Architecture Specification  
**MRE Repository:** `microrealestate/microrealestate`  
**MRE Reference Branch:** `master`  
**MRE Reference Commit:** `479d0ad703436071b64dfdf4e48321c121d8efb5`  
**Inspection Date:** 2026-08-13

---

# 1. Purpose

This document defines how Vermieter Cockpit DE integrates with MicroRealEstate (MRE).

Its primary purpose is to ensure that the project builds on the **actual MRE data model and API behavior**, rather than on assumptions about what a generic property-management system might look like.

This document defines which MRE entities are authoritative, which project entities reference MRE, where reconciliation is required, where new DE Investment Layer entities are required, and which similar-looking MRE concepts must explicitly not be reused.

---

# 2. Governing Principle

> Reuse MRE where the meaning matches.  
> Reference MRE where MRE owns the entity.  
> Reconcile where MRE and the DE layer represent different views of the same event.  
> Extend only where necessary.  
> Never reuse an MRE concept for a different domain meaning.

---

# 3. Integration Strategies

## REUSE

The MRE entity or capability already represents the required concept sufficiently well.

## REFERENCE

MRE remains canonical. The DE layer stores a stable reference plus domain-specific extension data.

## RECONCILE

MRE and the DE layer each represent a different aspect of the same real-world event. Neither replaces the other.

## EXTEND

A small adapter or generic extension is required.

## NEW

The concept does not exist in MRE with the required semantics and belongs in the DE layer.

## AVOID

An MRE concept has a similar name but incompatible semantics and must not be reused.

---

# 4. MRE Architecture Observed

The inspected MRE repository contains separate landlord and tenant applications plus backend services including:

- gateway
- authenticator
- API
- tenant API
- emailer
- PDF generator

The landlord API is exposed under `/api/v2` and provides routes for:

- realms
- properties
- tenants
- leases
- rents
- accounting
- CSV exports
- emails

Supported API boundaries should be preferred over direct database access wherever practical.

---

# 5. Persisted MRE Core Entities

The inspected shared collection model contains the relevant persisted concepts:

- `Account`
- `Realm`
- `Property`
- `Tenant`
- `Lease`
- `Document`
- `Template`
- `Email`

MRE does not currently provide canonical equivalents for our planned:

- Financial Transaction
- Transaction Split
- Financial Account
- Ownership
- Acquisition
- Loan
- WEG
- Tax Classification
- Depreciation Asset
- Market Valuation
- Investment Scenario
- Investment Metric Snapshot

Those remain DE-layer responsibilities.

---

# 6. Critical Modeling Correction

Our earlier abstract model assumed roughly:

```text
Property
  └── Unit
       └── Lease
            └── Tenant
```

The inspected MRE model is materially different:

```text
Realm
│
├── Property
├── Lease Definition
└── Tenant / Occupant
     ├── leaseId
     ├── beginDate / endDate / terminationDate
     ├── properties[]
     │    ├── propertyId
     │    ├── embedded property snapshot
     │    ├── rent
     │    ├── expenses[]
     │    ├── entryDate
     │    └── exitDate
     ├── rents[]
     │    ├── contractual amounts
     │    ├── charges
     │    ├── debts
     │    ├── discounts
     │    ├── VAT
     │    ├── payments[]
     │    └── totals
     ├── guaranty
     └── guarantyPayback
```

This is the integration baseline.

---

# 7. MRE Property

**Strategy:** REFERENCE  
**Canonical Owner:** MRE

MRE `Property` contains operational rental information including:

- type
- name
- description
- surface
- address
- price

MRE assigns Properties directly to Tenant records and derives occupancy by examining Tenant property assignments.

Therefore MRE Property behaves as the **rentable operational object**.

For the initial condominium use case, one MRE Property should normally represent the apartment itself.

---

# 8. Unit Decision

**Strategy:** DEFER / REMOVE FROM MVP

The inspected MRE core has no separate canonical Unit entity.

The DE layer must not introduce a `UnitReference` merely to preserve our earlier abstract hierarchy.

If future use cases require a building containing several apartments, the project should introduce a deliberate higher-level Asset/Building model through a future ADR.

---

# 9. PropertyReference

Recommended logical reference:

```text
PropertyReference
├── id
├── mreRealmId
├── mrePropertyId
└── optional cached display metadata
```

Cached MRE fields are non-authoritative.

---

# 10. MRE Tenant

**Strategy:** REFERENCE  
**Canonical Owner:** MRE

MRE Tenant is not merely a person record. It combines substantial concrete rental-contract state, including:

- person/company information
- contacts
- contract reference
- lease definition reference
- contract dates
- assigned Properties
- rent per Property
- contractual expenses
- entry/exit dates
- generated rent terms
- operational payment records
- guaranty and guaranty payback

The Mongoose model is named `Occupant`, while shared types and API use Tenant terminology.

---

# 11. Shared Party Mapping

**Strategy:** EXTEND THROUGH ADAPTER  
**Canonical DE Entity:** `Party`

The accepted DE architecture still requires a shared Party abstraction.

Recommended mapping:

```text
Party
└── PartyExternalReference
     ├── system = MRE
     ├── mreRealmId
     ├── entityType = tenant
     └── externalId = MRE Tenant _id
```

The Party does not replace MRE Tenant.

A Party may additionally act as Owner, Borrower, Lender, Contractor or Tax Advisor.

Because MRE Tenant also contains rental-contract state, one real person may potentially map to multiple MRE Tenant records over time. The mapping layer must permit that.

---

# 12. MRE Lease

**Strategy:** REFERENCE WITH CORRECTED SEMANTICS

MRE Lease stores primarily:

- name
- description
- number of terms
- time range
- active state

When a Lease is used by a Tenant, MRE restricts structural modification.

Therefore MRE Lease should be interpreted as a **reusable lease definition / term model**, not the complete concrete tenant contract.

---

# 13. RentalContractReference

The concrete rental relationship is primarily represented by MRE Tenant plus its Lease definition.

Replace the earlier `LeaseReference` concept with:

```text
RentalContractReference
├── id
├── mreRealmId
├── mreTenantId
├── mreLeaseDefinitionId
└── contractReference
```

MRE remains authoritative for the rental relationship.

---

# 14. Rent Schedule

**Strategy:** REUSE

MRE generates contractual rent terms when Tenant/property contract data is created or changed.

Rent terms include contractual amounts, charges, discounts, VAT, debts, payments and totals.

MRE therefore already provides the operational equivalent of our expected `Rent Obligation` / rent schedule.

Do not duplicate it in the DE layer.

---

# 15. MRE Payment Records

**Strategy:** RECONCILE

MRE embeds payment records inside Tenant rent terms.

A payment contains operational fields such as:

- date
- method
- reference
- amount

Updating payment status through the MRE API modifies Tenant rents and triggers MRE contract/balance recomputation.

---

# 16. MRE Payment Is Not a DE Transaction

MRE rent payments are **operational settlement records**.

The DE Financial Ledger requires richer semantics:

- FinancialAccount provenance
- booking date
- value date
- bank import identity
- counterparty
- canonical transaction identity
- Transaction Splits
- status and reconciliation
- links to financing, WEG, tax and investment

Therefore:

> MRE Payment = operational rent settlement record.  
> DE Transaction = canonical actual cash movement.

Neither replaces the other.

---

# 17. RentPaymentReconciliation

Introduce a new DE integration entity:

```text
RentPaymentReconciliation
├── id
├── mreRealmId
├── mreTenantId
├── mreRentTerm
├── mrePaymentFingerprint
├── transactionId
├── transactionSplitId
├── matchedAmount
├── status
├── matchedAt
├── matchedBy
├── confidence
└── notes
```

Suggested states:

- UNMATCHED
- SUGGESTED
- MATCHED
- PARTIALLY_MATCHED
- CONFLICT
- IGNORED

---

# 18. Reconciliation Flow

```text
MRE Rent Term
      │
      ├── amount due
      └── operational payment status
                ▲
                │ reconciliation
                ▼
DE Financial Transaction
      │
      └── Transaction Split → Rental Income
```

A future workflow may update MRE payment state after a confirmed bank match, but the Ledger must never depend on MRE settlement state as its source of cash truth.

---

# 19. Relevant MRE Rent API

Observed routes:

```text
PATCH /api/v2/rents/payment/:id/:term
GET   /api/v2/rents/tenant/:id
GET   /api/v2/rents/tenant/:id/:term
GET   /api/v2/rents/:year/:month
```

Use these interfaces rather than directly mutating `Tenant.rents`.

---

# 20. Relevant MRE Tenant API

```text
GET    /api/v2/tenants
GET    /api/v2/tenants/:id
POST   /api/v2/tenants
PATCH  /api/v2/tenants/:id
DELETE /api/v2/tenants/:ids
```

MRE remains canonical for tenant rental operations.

## 20.1 Tenant existence (VC-2-02, baseline `479d0ad`)

- DE reads Tenants only to check that an MRE Tenant exists in the Realm before referencing it from a Party (api-design §20.1). Field read: `_id` (24-hex ObjectId). Nothing else is copied (P2-D1).
- **Quirk, as for properties (§21.1):** `GET /tenants/:id` answers **500**, not 404, for an id that does not exist in the Realm (`toOccupantData(null)` fails on the missing document), and for a non-ObjectId (`ObjectId(...)` throws). DE therefore decides existence via `GET /tenants` of the Realm and validates `externalId` against `^[0-9a-f]{24}$` at its API boundary.
- `GET /tenants` has **no filter** and no paging: `all()` → `_fetchTenants(realmId)` ignores any query parameter (`?_id=` included) and returns every Tenant of the Realm. DE loads the full list and checks **client-side** for an entry with `_id === externalId`; taking any first element would accept every id in a Realm with Tenants. The response holds personal data (and per-Tenant lookups, so it can be large): DE keeps only the `_id`s and never logs the body (technology.md §37).
- The headers are the same as for properties (`Authorization: Bearer <landlord token>`, `organizationid`). VC-2-02 pins this in the contract suite (`mre.contract.test.ts`, CI job `compose-smoke`): a created Tenant is listed in its Realm and not in another; `GET /tenants/:id` with an unknown id is not a 404; and in DE, a valid but unknown `externalId` in a Realm **with** Tenants is `404`.
- **`PATCH /tenants/:id`** (pinned for the lease editor, api-design §37.13 rule 2, VC-X-103, `mre-tenants.contract.test.ts` in `compose-smoke`; no DE code calls it yet):
  - the target is the path's `:id`, filtered by the Realm: another Realm's Tenant and an unknown id answer **404** without a change, a malformed id **500**;
  - the body is the whole Tenant: without `name` **422**; without `reference` MRE stores a **new random reference** (12 characters); DE always sends it;
  - sent back as read from `GET /tenants`, without `realmId`, `rents`, `documents`, `stepperMode`, `__v`, `frequency` and the fields `toOccupantData` adds, and each line with `propertyId`, `rent`, `entryDate`, `exitDate` and `expenses` only, the body changes nothing: not the Tenant, not a term's amounts, not a payment;
  - the schedule is rebuilt from the lines and payments are kept: **two lines of one property** (the first ending the day before the first of a month, the second beginning on it) leave every term before the month as it was and give the terms from it the new rent; new advance payments from a month (an expense closed, a new one opened) behave the same; a line split inside a month gives that month both rents;
  - a termination drops the terms after it; before a paid term it answers **409** without a change; a later `endDate` adds terms at the end;
  - **quirk: a termination cannot be withdrawn.** `terminationDate` as `null`, as `''` (what MRE's own form sends) or left out answers **200**, keeps the stored date and still rebuilds the schedule up to `endDate`: `_formatTenant` maps all three to `undefined`, which Mongoose leaves out of the `$set`. The record is then terminated with a full schedule (api-design §37.13 "Contract case 8"; backlog VC-X-104). So a client must send the stored `terminationDate` with **every** change of a terminated Tenant, or the terms after the termination come back (api-design §37.13 rule 6);
  - `realmId` in the body is dropped and a top-level `$` key refused with **422** (the `api` overlay);
  - the answer is the saved Tenant through `toOccupantData`, with names, contacts, address and `contactEmails` and without `rents`.

---

# 21. Relevant MRE Property API

```text
GET    /api/v2/properties
GET    /api/v2/properties/:id
POST   /api/v2/properties
PATCH  /api/v2/properties/:id
DELETE /api/v2/properties/:ids
```

The DE layer should consume these entities rather than maintain a competing Property master.

## 21.1 Pinned contract (VC-0-09, baseline `479d0ad`)

Verified against the real MRE images by `services/de-backend/src/integrations/mre/mre.contract.test.ts` and, for the PDF route and `POST /emails`, `mre-documents.contract.test.ts` and `mre-emails.contract.test.ts` (CI job `compose-smoke`); any change of the MRE images (a new digest of the same commit, a new overlay) must keep this suite green (§55; MRE 1.x is excluded). The suite writes accounts, Realms and properties — never point `MRE_CONTRACT_API_URL` at a shared or production MRE.

- All property calls need `Authorization: Bearer <landlord token>` and `organizationid: <realmId>`; a missing `organizationid` is answered with **404**.
- Fields DE reads for `PropertyReference` (data-model §9): `_id` (24-hex ObjectId), `name`, optional `surface` (number) and `address { street1, zipCode, city, country, … }`. `price` is a JS number and is **not** used as Money (§32).
- `GET /properties` returns only the Realm's properties (Realm isolation holds upstream).
- **Quirk:** `GET /properties/:id` for an id that does not exist in the given Realm does **not** return 404 — the handler fails on the missing document and answers **500**. DE must therefore decide existence (link → `404` in api-design §23.1) via `GET /properties` filtered by id, and must not map a 5xx of the single-item endpoint to "not found". A non-ObjectId id also ends in 500 upstream (`CastError`), so DE validates `mrePropertyId` against `^[0-9a-f]{24}$` at its API boundary (400). Implemented in VC-1-01 as `MreClient.listProperties` (pinned by the contract suite).
- **`PATCH /properties/:id`** (pinned for the property editor, api-design §37.11 rule 2, VC-X-98; used by `HttpMreClient.amendProperty` since code PR (2), which always sends `_id`):
  - the target is the body's `_id`, filtered by the Realm; the path's `:id` is not read. A body without `_id` answers **500** and changes nothing, in any Realm. The contract test shows this for two Realms of one account (no property of either changes); that it holds for every Realm rests on reading the code (Mongoose keeps `_id: undefined` in the filter and the driver sends it as `null`, which matches no document);
  - an id of another Realm, or an unknown id, also answers **500** without a change. DE decides existence by `GET /properties` first, as for the read above;
  - fields not sent stay; `address` is set as a whole, so a partial `address` drops the keys not sent;
  - `realmId` in the body is dropped and a top-level `$` key is refused with **422** (the `api` overlay, `deploy/mre-api/realm-398.patch`);
  - the answer has the property's fields plus `phone`, `digicode`, `occupantLabel` and `occupancyHistory[]` with Tenants' names; DE drops these unread (§37.11 rule 3).
- **`GET /documents/:document/:id/:term`** (through the gateway, served by the `pdfgenerator` overlay; pinned for the Cockpit's PDFs, api-design §37.12 rule 6, VC-X-100; the Cockpit calls it from the browser since code PR (3) of §37.12, never through the DE backend):
  - for `rentcall`, `rentcall_reminder`, `rentcall_last_reminder` and `invoice` and a Tenant and term of the Realm: **200**, `application/pdf`, a body starting with `%PDF-`, and `Content-Disposition: attachment; filename="<name>-<term>.pdf"`, the Tenant's name reduced to letters, digits, `.`, `_`, `-` and space, every other character (umlauts too) as `_` (the overlay of #458);
  - the text of the PDF holds the Tenant's name and the month in the Realm's locale, and not the name of another Tenant of the Realm;
  - a Tenant of another Realm, an unknown Tenant, an unknown type, a malformed id and a term other than 4 to 10 digits answer **404**; without a token **401**.
- **`POST /emails`** with `{ document, tenantIds, terms, year, month }` (served by the `api`, which calls the `emailer` overlay; pinned for sending, api-design §37.12 rule 6, VC-X-100; since code PR (4) the DE backend calls it for one Tenant and one term, `HttpMreClient.sendNotice`, and reads only the numbered keys' `status.id` and whether `error` is there):
  - the emailer's switch is `ALLOW_SENDING_EMAILS` alone (`deploy/mre-emailer`, `betrieb.md` §11.10). **Off** (`'false'`, the stack's value), even with a working mail account in the Realm: **200**, one entry per Tenant with `status.id` `<devid>`, no mail leaves, and MRE records no sending (the term's `emailStatus` stays as it was). **On**: one mail per Tenant through the Realm's mail account, with the PDF of `document` attached, and the sending recorded in the term's `emailStatus` (`sentTo`, `sentDate`), which DE reads as a notice `{ document, sentAt }` and nothing else (§37.12 rule 2);
  - each entry is `{ name, tenantId, document, term, "0": { document, tenantId, term, email, status }, "1": … }`: the api spreads the emailer's answer, an array with one element per distinct contact address, into the entry, so the results sit under numbered keys (with the switch off always just `"0"`, `email` `test@example.com`). `term` is a number. A failed Tenant has no numbered key but `error: { status: 500, message }`. `name`, `email`, `status.to`, `status.message` and `error.message` carry the Tenant's name or address; DE reads only `"0".status.id` and whether `error` is there (§37.12 rule 4);
  - **quirk:** the Tenants are answered in the order MRE finds them, and the n-th of them gets the n-th term of the request, not the term sent with its id. DE therefore sends one Tenant and one term per call;
  - a Tenant of another Realm is skipped: **200** with an empty answer;
  - **quirk:** one failing Tenant (for example one without a lease) makes the whole answer **500**, although the other entries were processed (and, with the switch on, sent);
  - **quirk:** the emailer passes `config.ports` instead of `config.port` to nodemailer, so the Realm's SMTP port is never used and nodemailer takes 587.

---

# 22. Relevant MRE Lease API

```text
GET    /api/v2/leases
GET    /api/v2/leases/:id
POST   /api/v2/leases
PATCH  /api/v2/leases/:id
DELETE /api/v2/leases/:ids
```

Structural fields of used Lease definitions are protected by MRE and must not be bypassed.

---

# 23. MRE Accounting Manager

**Strategy:** REUSE FOR OPERATIONAL REPORTING / RECONCILIATION

MRE exposes yearly accounting-oriented information including:

- incoming tenants
- outgoing tenants
- guaranty
- guaranty payback
- monthly settlement/payment information
- tenant balances

It also exposes CSV exports.

This capability is useful for migration and reconciliation, but it is **not German tax accounting** and must not replace the DE Taxation domain.

Observed routes:

```text
GET /api/v2/accounting/:year
GET /api/v2/csv/tenants/incoming/:year
GET /api/v2/csv/tenants/outgoing/:year
GET /api/v2/csv/settlements/:year
```

---

# 24. MRE Realm

**Strategy:** REUSE / REFERENCE

Realm functions as MRE's landlord/organization workspace and contains:

- members
- addresses
- contacts
- company information
- locale
- currency
- integrations
- simple bank information

Every MRE external reference in the DE layer should preserve `realmId`.

An MRE entity ID must not be assumed globally meaningful without Realm context.

---

# 25. MRE Account vs FinancialAccount

MRE `Account` represents an authenticated user account.

Our earlier `Account` entity represented a bank/cash account.

This naming collision is unacceptable.

**Required change:** rename the DE entity to:

> `FinancialAccount`

MRE `Account` remains an authentication/user concept.

---

# 26. FinancialAccount

MRE Realm contains simple bank metadata (`name`, `iban`), but this is insufficient for the DE Ledger.

FinancialAccount remains a NEW DE entity because it must support:

- account lifecycle
- canonical Transactions
- account holder
- institution
- reconciliation
- optional IBAN
- future bank import/API metadata

Do not reuse Realm.bankInfo as the Ledger account entity.

---

# 27. User vs Party

Do not equate:

```text
MRE Account == Party
```

Not every Party is a user, and not every real-world Party needs authentication.

Use explicit mappings where required.

---

# 28. MRE Documents

**Strategy:** REFERENCE / REUSE FOR RENTAL DOCUMENTS

MRE Document is strongly rental-oriented and references:

- Realm
- Tenant
- Lease
- Template

It stores either text or file metadata, including URL/version information.

This works well for rental documents but cannot represent all DE Investment Layer relationships without invasive MRE changes.

---

# 29. Generic DE Document Metadata

Keep a generic DE `Document` abstraction capable of relating one file to:

- Acquisition
- Loan
- WEG
- Transaction
- MaintenanceProject
- Tax year
- Depreciation Asset
- Market Valuation

A DE Document may point to an external MRE Document rather than copy the binary.

Conceptually:

```text
DocumentSource
├── sourceSystem = MRE
├── realmId
├── mreDocumentId
├── mreVersionId
└── source reference
```

---

# 30. MRE Template / PDF Generator

**Strategy:** REUSE WHERE PRACTICAL

MRE Template and PDF-generation capabilities should continue to handle rental contracts, notices and other rental-specific documents.

The PDF generation infrastructure may potentially also serve DE reports.

Do not force Tax, WEG or Investment reporting semantics into MRE Lease templates merely to reuse the infrastructure.

---

# 31. Security Deposit / Guaranty

**Strategy:** RECONCILE

MRE Tenant already contains:

- `guaranty`
- `guarantyPayback`

These represent useful operational deposit amounts.

Our DE `SecurityDeposit` remains necessary because it owns the actual financial lifecycle (phase-5-plan P5-D1…D8,
api-design §47):

- `mreTenantId`: the Tenant by id only; its name and contact data are not stored (P5-D1);
- `expectedAmount`: given on create, or copied **once** from `guaranty` (rounded half-up to the cent, `0` = not set),
  never followed afterwards;
- the holding account (a `SECURITY_DEPOSIT` FinancialAccount, P5-D4);
- the linked cash: receipt, interest and repayment splits (P5-D3); payer and IBANs stay on those Transactions, not on
  the deposit.

DE reads the two fields from the Realm's Tenant list `GET /api/v2/tenants` and picks the Tenant by `_id`, as for the
Party references (§20.1): at the baseline `GET /api/v2/tenants/:id` answers `500` for an unknown or malformed id.
`guarantyPayback` is read only for the comparison of P5-D7 (`checkMre`, VC-5-04); a missing value reads as `null`.
DE never writes either field.

Mapping:

```text
MRE Tenant.guaranty
        │
        └── expected / operational deposit amount

DE SecurityDeposit
        │
        ├── financial lifecycle
        └── Ledger Transactions
```

Security Deposit cash must never become Rental Income.

---

# 32. MRE Property.price

MRE Property `price` acts as rental pricing metadata and is used as a default rent amount in Tenant/property assignment logic.

It must **not** be interpreted as:

- acquisition purchase price
- market value
- tax value

Acquisition purchase price belongs in DE `Acquisition`.

Market value belongs in DE `MarketValuation`.

---

# 33. MRE Tenant Property Expenses

Expenses embedded under `Tenant.properties[]` are contractual rental charges/expenses for the tenant relationship.

Do not confuse them with:

- actual owner cash expenses
- WEG cost lines
- tax deductions

These concepts may later be reconciled during utility settlement, but they remain semantically distinct.

---

# 34. Occupancy

MRE derives Property occupancy and occupancy history from Tenant assignments.

**Strategy:** REUSE

Investment analytics should consume this operational occupancy information where practical rather than maintain a competing tenancy calendar.

Vacancy metrics remain derived Investment metrics.

---

# 35. Expected vs Actual Rental Revenue

Expected rental revenue should derive from MRE rental contract/rent-term data.

Actual rental revenue should derive from confirmed DE Ledger Transactions.

This enables a first-class comparison:

```text
Expected Rent
vs
Actual Cash Collected
```

---

# 36. Integration Mapping Matrix

| Project Concept | MRE Equivalent | Strategy | Canonical Owner | Notes |
|---|---|---|---|---|
| Property | Property | REFERENCE | MRE | Rentable operational object |
| Unit | None | DEFER | — | Do not invent for MVP |
| Party | Tenant partly | MAP/EXTEND | DE Party | Shared identity across roles |
| Rental Contract | Tenant + Lease | REFERENCE | MRE | Concrete relationship centered on Tenant |
| Lease Definition | Lease | REUSE | MRE | Reusable term definition |
| Rent Obligation | Tenant.rents | REUSE | MRE | Operational schedule |
| Rent Payment | Tenant.rents.payments | RECONCILE | MRE operational | Not bank truth |
| Financial Transaction | None | NEW | DE Ledger | Canonical cash |
| Transaction Split | None | NEW | DE Ledger | First-class |
| FinancialAccount | Realm.bankInfo partly | NEW | DE Ledger | Rename from Account |
| User Account | Account | REUSE | MRE | Authentication |
| Workspace | Realm | REUSE | MRE | Realm context required |
| Ownership | None | NEW | DE | Temporal legal ownership |
| Acquisition | None | NEW | DE | Aggregate Root |
| Loan | None | NEW | DE | Multi-property capable |
| WEG | None | NEW | DE | German domain |
| Security Deposit | guaranty/payback | RECONCILE | DE financial | MRE stores operational amounts |
| Rental Document | Document | REUSE/REFERENCE | MRE | |
| Generic Investment Document | None sufficient | NEW/REFERENCE | DE | Can reference MRE binary |
| Maintenance Project | None | NEW | DE | |
| Tax Classification | None | NEW | DE | |
| Depreciation | None | NEW | DE | |
| Market Valuation | None | NEW | DE | Never use Property.price |
| Investment Metrics | None | NEW | DE | Derived |
| Portfolio | None | NEW | DE | Post-MVP |
| AI Suggestion | None | NEW | DE | Non-authoritative |

---

# 37. Required Documentation Amendments

The MRE inspection requires the following refinements to earlier project documents.

## `data-model.md`

1. Rename `Account` → `FinancialAccount`.
2. Replace `LeaseReference` → `RentalContractReference`.
3. Move `UnitReference` out of required MVP entities.
4. Add `RentPaymentReconciliation`.
5. Add `mreRealmId` to MRE reference structures.
6. Explicitly state that MRE Property.price is rental pricing metadata.
7. Clarify SecurityDeposit reconciliation with MRE guaranty/payback.

## `domain-model.md`

1. Correct the assumed Property/Unit hierarchy.
2. Correct Lease semantics.
3. Add reconciliation between MRE operational payment state and DE cash.

## `glossary.md`

1. Introduce `FinancialAccount`.
2. Introduce `RentalContractReference`.
3. Clarify MRE Property semantics.

## `architecture-decisions.md`

Add formal decisions for:

- FinancialAccount naming
- MRE Property as rentable object
- RentalContractReference
- RentPaymentReconciliation

---

# 38. Direct Database Access Policy

The DE layer should avoid direct writes to MRE MongoDB collections.

Especially avoid direct mutation of:

- `Tenant.rents`
- Property records
- Tenant contract state

MRE's domain code recomputes rent schedules and protects paid history. Direct writes could bypass these invariants.

Use MRE APIs/domain operations wherever practical.

---

# 39. Sync Direction

## Rental Operations

```text
MRE → DE references and analytics
```

## Bank Data

```text
Bank → DE Ledger
```

## Rent Settlement

```text
DE Transaction
→ confirmed reconciliation
→ optional MRE payment update
```

## Tax / Investment

```text
DE only
```

Tax and investment state must not contaminate generic MRE entities.

---

# 40. MVP Integration Approach

Recommended first implementation:

1. Deploy a pinned MRE version without invasive changes.
2. Build the DE backend separately.
3. Implement an authenticated MRE API client.
4. Reference Realm and Property IDs.
5. Map MRE Tenant identities to Party.
6. Create RentalContractReference.
7. Implement FinancialAccount and Ledger.
8. Import bank Transactions.
9. Reconcile bank Transactions against MRE rent terms.
10. Reconcile SecurityDeposit against MRE guaranty information.
11. Add Financing, WEG, Tax and Investment domains afterward.

No event bus is required for MVP.

---

# 41. MRE Payment Identity Limitation

Embedded MRE payments do not appear to have a dedicated stable payment ID in the inspected model.

Reconciliation may therefore require a fingerprint from:

- realmId
- tenantId
- rent term
- date
- amount
- payment method
- reference

This is less robust than a stable identifier.

---

# 42. Potential Upstream Contribution: Payment ID

A generic stable ID on each MRE rent payment would improve:

- external reconciliation
- auditability
- payment updates
- integrations

This is a good candidate for a generic upstream contribution rather than a private DE-specific patch.

---

# 43. Potential Upstream Contribution: Webhooks

Generic events such as:

- PropertyUpdated
- TenantUpdated
- RentPaymentUpdated

could improve future synchronization.

They are not required for MVP.

---

# 44. Potential Upstream Contribution: External References

Optional generic external-reference metadata on key MRE entities may be useful to integrations broadly.

This should only be proposed if the design remains generic and upstream-compatible.

---

# 45. MRE Deletion Behavior

MRE prevents deletion of Tenants with paid rents/settlement history, which aligns with our auditability principles.

Properties can be deleted more freely in the inspected implementation.

Therefore external references should support missing/deleted upstream states without deleting DE financial history.

Suggested state:

- ACTIVE
- MISSING
- DELETED_UPSTREAM
- UNRESOLVED

---

# 46. Realm Isolation

Every MRE integration operation must preserve Realm authorization context.

The DE layer must not allow accidental cross-Realm reads or writes.

This becomes a formal security and integration-test requirement.

---

# 47. Authentication Direction

Strong architectural preference:

> Reuse MRE authentication and Realm authorization rather than create separate user credentials for DE modules.

The authentication direction is accepted (ADR-034 / TECH-ADR-005: reuse MRE authentication and Realm authority). The exact token/session propagation mechanism is an **implementation spike** to be resolved against the pinned MRE authenticator/gateway during scaffolding — it is not a new architecture decision.

## 47.1 Resolved mechanism (spike VC-0-06, pinned baseline `479d0ad`)

Observed in MRE:

- The authenticator issues landlord **access tokens** as HS256 JWTs signed with `ACCESS_TOKEN_SECRET`, payload `{ account: { email, … } }` (no role), valid **30 s**, refreshed via a refresh token. Tenant **session tokens** use the same secret with `{ account: { email, role: 'tenant' } }`; application credentials use `{ application: { clientId } }`, internal services `{ service: { … } }`.
- The landlord API (`/api/v2`, behind the gateway) runs `needAccessToken` → `checkOrganization` → `notRoles(['tenant'])`. `GET /api/v2/realms` returns the Realms whose `members[].email` equals the token's account email (secrets stripped), `401` for a missing/invalid/expired token and `403` for a tenant token. Members carry `role: 'administrator' | 'renter'`.

Mechanism used by DE (**delegated verification**):

1. The landlord UI sends the MRE access token as `Authorization: Bearer …` and the Realm as an explicit parameter.
2. DE forwards the token to MRE `GET /api/v2/realms` (`integrations/mre/http-mre-client.ts`). MRE verifies signature and expiry; DE does **not** hold `ACCESS_TOKEN_SECRET`, stores no credentials and does not read MRE MongoDB (§38).
3. Only after MRE accepted the token, DE reads its claims and accepts **landlord user tokens only** (`account.email`, role not `tenant`); tenant, application and service tokens are rejected (§48).
4. DE checks server-side that the requested Realm is in the returned list and that the caller is a member; the result is a `VerifiedMrePrincipal { email, mreRealmId, mreRole }` (`integrations/mre/mre-auth.ts`). A known Realm ID alone grants nothing.
5. If MRE is unreachable or answers unexpectedly, the request fails (`MRE_UNAVAILABLE`), it is never treated as authenticated.

Details: the `Bearer` scheme is matched case-insensitively (RFC 7235); the MRE call never follows redirects (a redirect means a misconfigured gateway → `MRE_UNAVAILABLE`); a structurally invalid realms response is rejected as a whole, while a single member with an unknown role or shape is dropped (it gets no access, other Realms stay usable). Application and service tokens are answered by MRE with `200` and their realm — only DE's landlord-account check refuses them, which the end-to-end test covers.

Consequences: one MRE call per verification; emails are compared exactly, as MRE does. **Verification cache (issue #161, `cachingPrincipalVerifier` in `wiring.ts`):** a successful verification is kept per (token, Realm), keyed by the token's SHA-256, until the token's `exp` and at most 30 s; a token without `exp` is not cached; rejections (401/403/503) are never cached; at most 1,000 entries, least recently used dropped first; concurrent requests for one key share one MRE call; per process only, no shared cache. The cache measures expiry with DE's own clock, so under clock skew between DE and the authenticator an entry may outlive the token's `exp` by that skew, at most 30 s. The role check (`assertDeAccess`) still runs on every request. A role change in MRE therefore reaches DE within 30 s at most. **DE access policy (VC-0-08, decided 2026-10-18 by the project owner — record: [PR #6 decision comment](https://github.com/DanielUtsch85/vermieter-cockpit/pull/6#issuecomment-6250297469)):** the MRE Realm role `administrator` has full access to all DE data; `renter` has **no** DE access until a narrower policy is specified; unknown roles are denied (`application/access.ts`). The Realm is passed in the `organizationid` header, as for the MRE landlord API (API-OPEN-002); every route under `/api/v1` is guarded (401 no/invalid token, 403 not a member or no DE role, 503 MRE unavailable). The CI `compose-smoke` job proves this against the real pinned MRE images (signup → signin → Realm → `/api/v1/health`: administrator 200, foreign Realm 403, renter 403, no token 401). Follow-ups: log unexpected guard errors once a logger exists; each request with a formally valid JWT costs one MRE call — the bounded cache above is in place (issue #161); the rate limit for `/api/v1` is in place in front of this guard (VC-X-10, [api-design §93A](api-design.md#93a-request-logging-and-a-rate-limit-for-apiv1-vc-x-10-implemented-no-migration): 10 failed sign-ins, `401` or the foreign-Realm `403`, per address in 5 minutes, and 600 requests per address and minute); MRE's own sign-in behind Caddy is limited in Caddy since VC-X-130 ([api-design §93B](api-design.md#93b-a-rate-limit-for-the-mre-sign-in-in-caddy-vc-x-130-implemented-no-migration): 10 requests per address in 5 minutes on the sign-in and the password reset, refresh and sign-out not limited).

## 47.2 Session contract for clients (issue #161)

What a DE client (the cockpit interface) must do with the MRE session, from the pinned baseline's authenticator (`services/authenticator/src/routes/landlord.js`, `index.js`):

1. **No DE login.** Sign-in runs through the MRE authenticator (`POST /api/v2/authenticator/landlord/signin`). MRE access tokens live 30 s; the client renews them with `POST /api/v2/authenticator/landlord/refreshtoken` and keeps the access token in memory only, never in `localStorage` or a cookie of its own.
2. **One origin is a prerequisite.** The refresh token is a cookie with `httpOnly` and `sameSite: strict`, so only a page on the same origin can renew. Recommended reverse-proxy layout: `/` and `/api/v2` to the MRE gateway, `/api/v1` to the DE backend, `/cockpit` to the interface. CORS is therefore not needed, and DE does not provide it.
3. **Realm choice** comes from `GET /api/v2/realms`. The chosen Realm id is sent as the `organizationid` header on every `/api/v1` call and belongs in the interface's URL, not in `localStorage`.
4. **Answers:** `401` means renew the token and retry once (a second `401` means sign in again); `403` means the caller has no DE role in this Realm. The client must not switch to another Realm on its own. `503` means MRE cannot be reached; show it, do not retry in a loop.
5. **What DE never does:** hold MRE secrets, issue tokens, or read refresh tokens. DE sees only the access token in the `Authorization` header and verifies it per §47.1.

## 47.3 The cockpit: an open draft across a page change and an expired session (VC-X-140, implemented: no migration)

**Status:** **implemented** (VC-X-140, no migration; „As implemented (VC-X-140)“ at the end of this section). Decided by the owner on 2026-12-27 (below): questions 1–5 as proposed, question 6 go for the ui-guide.md edits, which the code PR makes (#625 step 1 was done in #640, step 2 goes with this PR).

**What it amends.**
- §47.2: the client's behaviour when the session ends without a sign-out.
- `docs/development/ui-guide.md` §7.2: the sentence that accepts the loss („Ein ungespeicherter Entwurf … übersteht den Ablauf nicht: Nach der erneuten Anmeldung ist das Formular leer.“). The guide is changed only with the owner's go (question 6).

**Unchanged guarantees.**
- Nothing is sent without a click: no draft is sent by itself after a sign-in, and a refused request is not repeated.
- The access token stays in memory only (§47.2 point 1).
- A Realm change is still a page load (`routing.ts`, RealmLock).
- The cache key keeps the session's epoch (ui-guide §7.3): after a new sign-in every area reads again.
- A `412` keeps the draft as before (ui-guide §7.3).
- No route, no API answer and no migration changes.

### The decided basis (verbatim)

„B6. #621 Formularverlust, zusammen mit #625 Schritt 1. Vorgaben: gemeinsame Rückfrage bei offenem Entwurf für Menü, Zurück und Neuladen; bei Sitzungsablauf Anmeldung über der Seite statt Ersatz der Seite; anderes Konto verwirft die Seite; Entwürfe nur im Speicher, nie in localStorage oder URL. #625 Schritt 1 (gemeinsame Formularteile nach ui/forms/, ohne Verhaltensänderung) als eigener kleiner PR davor.“ and „C3. #625 Schritt 2 mit B6.“ (Anweisung des Projektinhabers, 2026-12-26)

### As the code stands (main `c8b7d51`)

1. **Drafts live in the components.** Every form holds its inputs in React state (`useState`), for example `ui/financing/LoanCreate.tsx` (`form`, `tried`) and the split editor `ui/transactions/SplitRows.tsx`. 38 files with a form hold such state. A draft ends when its component unmounts.
2. **No guard on a page change.**
   - `navigation.ts` `navigate` pushes the new URL at once.
   - Every internal link calls it: `Link` (`ui/Link.tsx`), the main menu (`ui/AppShell.tsx`, `onLinkClick`) and the breadcrumbs.
   - Links with `reload`, „Bestand wechseln“ (`leaveRealm`) and „Abmelden“ (`signOutAndReload`) load the page.
   - The browser's Back and Forward fire `popstate`, and the App renders the other page.
   - There is no `beforeunload`.
3. **The sign-in replaces the page.** `ui/App.tsx` renders `<LoginPage expired>` in place of everything when the session state is `signedOut`. `RealmPage` and every form under it unmount. After the sign-in (`Session.signIn`, a new epoch) the same URL renders an empty page.
4. **A hidden tab does not renew.** `session/keep-alive.ts` renews only while the tab is visible (#366), so a tab hidden for more than the refresh token's 600 s returns expired.
5. **Reproduced** in `webapps/cockpit/src/durchstich/durchstich-entwurf.test.tsx`:
   - two `it` show today's behaviour: the menu click leaves without a Rückfrage, and after the expiry and a new sign-in the split editor is empty;
   - two `it.fails` hold the proposed outcome: a Rückfrage that keeps the draft, and the split draft kept across the sign-in.

### The rule (proposal)

1. **One registry of open drafts.**
   - `ui/forms/draft-guard.ts` holds the open drafts of the page.
   - A form reports its draft with `useDraft(open: boolean)`. It reports `open` while one of its inputs differs from the value it opened with and the form has not been answered (saved, or „Bereits so erfasst.“).
   - A form that unmounts removes its entry.
   - The registry lives in memory only (rule 7).
2. **One Rückfrage for every page change inside the cockpit.** `navigate` asks the registry first. With an open draft it shows the Rückfrage and does not change the URL:
   - a `role="dialog"` titled „Entwurf verwerfen?“;
   - the text „Auf dieser Seite sind Eingaben nicht gespeichert. Sie gehen verloren, wenn Sie die Seite verlassen.“;
   - the buttons „Weiter bearbeiten“ (the default, with the focus; it closes the dialog and the focus returns to where it was) and „Verwerfen“ (the page changes; the drafts end with their components).

   This covers `Link`, the main menu, the breadcrumbs and every caller of `navigate`. Links with `reload`, „Bestand wechseln“ and „Abmelden“ ask the same Rückfrage before they load the page.
3. **Zurück and Vor.**
   - The browser cannot stop a `popstate`. With an open draft the cockpit therefore puts the URL back at once, so the page with the draft stays, and shows the Rückfrage of rule 2.
   - The step is known from an index: `navigate` and `replacePath` write a running number into `history.state` (`{ index }`), and the page keeps the index it shows. On `popstate` the difference between the new entry's index and the shown one is the step; `history.go(-step)` puts the URL back. An entry without an index (one the cockpit did not write) is treated as one step back.
   - „Verwerfen“ then takes the step again.
   - Without an open draft nothing changes.
4. **Neuladen, closing the tab, leaving the cockpit.** While a draft is open, a `beforeunload` listener asks the browser's own question. Browsers show their own text, not the cockpit's. Without an open draft no listener is registered, so the browser's back-forward cache keeps working.
5. **The session ends without a sign-out (`signedOut`, `expired: true`).**
   - The sign-in lies over the page as a modal `role="dialog"`, with the text of today's `LoginPage`. The page under it stays mounted, so its drafts stay, but **nothing of it is visible** while no one is signed in: it is `hidden` (not rendered to the screen), `inert` and `aria-hidden`. A session that ran out without input (30 minutes, ui-guide §7.2) thus shows no amount, tenant or draft to whoever steps up to the screen, as today.
   - **The same account signs in again:** the dialog closes and the page becomes visible again as it was, drafts included.
   - **What counts as the same account:** the token's `email` is present in both the token before and the new one, and the two are equal (question 4). A missing or unreadable e-mail in either token (`readTokenClaims` returns `email: undefined`) counts as another account. The code PR changes the note in `session.ts` that the e-mail is „for display only“, since it now also decides this. Every area reads again with the new epoch (ui-guide §7.3). Nothing is sent by itself; the request that met the expiry is not repeated.
   - **Another account signs in:** the page is discarded, as today. The same URL renders afresh for the new account, with no draft.
   - **A renewal that returns another account.** `Session.renew` today takes the new token without a comparison and keeps the epoch. Under this rule a renewed token whose account is not the same (as defined above) ends the page: the session starts a new epoch, the cache is cleared as on any new session (ui-guide §7.3), and the page is discarded and rendered afresh for the new account, with no draft. No Rückfrage: the drafts belong to the earlier account.
   - **„Abmelden“, or a sign-out in another tab** (`expired: false`): the page is discarded as today, after the Rückfrage of rule 2 where it applies.
   - A page that never was signed in (the first start) shows the sign-in as today.
6. **A draft read again.** A form keeps what the user typed when its data is read again after the sign-in; it does not reset to the new answer. A save then sends the If-Match of the version the draft started from. If the record changed meanwhile, the existing `412` path applies: the draft stays, with „Aktuellen Stand laden“.
7. **Memory only.** Drafts are never written to `localStorage`, `sessionStorage`, IndexedDB, a cookie or the URL. A reload, a closed tab and a page restored from the back-forward cache (`reloadWhenRestoredFromCache`) lose them, after the question of rule 4 where the browser asks.

### Edge cases (proposal)

1. **Two drafts on one page** (a split and a correction): one Rückfrage; „Verwerfen“ ends both.
2. **An open confirmation step** (`ConfirmStep`) of a form with a draft counts as that form's draft. A confirmation step without inputs (for example „Buchung bestätigen“) is no draft.
3. **A request on its way** (`sending`) when the user clicks the menu: the Rückfrage as for a draft. „Verwerfen“ leaves, and the late answer is ignored, as `useCommand` already does (`ui/rent/use-command.ts` on main, `ui/forms/use-command.ts` after #640).
4. **A changed input changed back** to its opening value is no draft any more.
5. **A form answered with a refusal** keeps its draft (`400`, `409`, `412`, `422`).
6. **The session expires while the Rückfrage of rule 2 is open:** the sign-in lies over both. After the same account signs in, the Rückfrage is still open.
7. **The expiry while a request is on its way:** the request fails with the session error as today. The sign-in lies over the page; the draft stays; nothing is repeated.
8. **A Realm in the URL that the new account may not open** (`403` after the sign-in of the same e-mail with fewer rights): the areas show their `403` as today; the drafts stay until the user leaves.
9. **A sign-in of another account in another tab** of the same browser: MRE's refresh cookie changes; this page's next renewal gets a token of the other account. Rule 5 („A renewal that returns another account“) discards the page and starts a new epoch.
10. **Zurück to a page outside the cockpit** (the history entry before the cockpit): rule 4's browser question, not rule 3's.

### #625 step 2: a field list per form (proposal, on `LoanCreate.tsx`)

**Today** a new field of „Darlehen anlegen“ needs five places in `LoanCreate.tsx`:
- the `Control` union;
- the id in `IDS`;
- the server names in `SERVER_FIELDS`;
- the problems in `PROBLEM_CONTROL`;
- the input itself.

Forgetting the server names leaves a server error unmarked.

**Proposal.** One list per form in `ui/forms/fields.ts`. Each entry gives the control, its id, its label, the server names (`principalOriginal`, `principalOriginal.*`), the problems and the kind of input. From it:
- the ids;
- the binding of `details.fields` (`boundFieldErrors`);
- the problem texts;
- the draft state of rule 1, which compares each field's value with its opening value.

The form still renders its own layout. The list replaces the four maps, not the JSX. A test checks that every server field name of the route's schema maps to a control.

**Scope:** `LoanCreate.tsx` first, in the same code PR as this section. Other forms move only when they are touched anyway.

### Effect on existing clients and tests

- **No API change:** no route, answer or header changes.
- **Tests that expect the sign-in to replace the page change:**
  - `durchstich-sitzung.test.tsx` checks that „nothing of the booking is shown“. Under rule 5 the booking stays mounted but `hidden`. `queryByRole` skips hidden content anyway, so that check alone no longer proves the statement: the test changes to check visibility directly (the page's container is `hidden`, and no element with the booking's amount or heading is visible, `toBeVisible` from `@testing-library/jest-dom` or a check of `hidden` up the tree). Tests that query by id change to look into the dialog.
  - `durchstich-sitzung-erneuerung.test.tsx` checks that after an expiry the form is empty. That check turns into its opposite.
- **The two `it.fails` of `durchstich-entwurf.test.tsx` become `it`.**

### Tests the implementation needs

1. Each case of rules 2 to 5 at the whole App, as in `durchstich-entwurf.test.tsx`:
   - the menu, a `Link`, the breadcrumbs, „Bestand wechseln“ and „Abmelden“ with an open draft: the Rückfrage, then „Weiter bearbeiten“ and „Verwerfen“;
   - Zurück and Vor with and without a draft;
   - `beforeunload` registered only while a draft is open;
   - the expiry with the same account (draft kept, nothing sent) and with another account (page discarded);
   - while the sign-in is shown, nothing of the page is visible (rule 5): the page's container is `hidden`, and the booking's heading and amounts are not visible;
   - a missing e-mail in the old or the new token counts as another account (the page is discarded);
   - a renewal that returns another account: a new epoch, the cache cleared, the page discarded, no Rückfrage;
   - Zurück by two entries at once (`history.go(-2)`) with a draft: the URL goes back by two, as the index says.
2. Edge cases 1 to 7, each as its own test.
3. Rule 7: after a draft is typed, `localStorage`, `sessionStorage` and the URL are unchanged.
4. Rule 1: a draft changed back is no draft (edge case 4), and an unmounted form leaves no entry.
5. #625 step 2: every server field name of `POST /api/v1/loans` maps to a control of the list.
6. The keyboard: in the Rückfrage, Escape is „Weiter bearbeiten“; the focus stays inside the dialog and returns afterwards.

### Mutations (each alone must turn a test red)

1. `navigate` without asking the registry.
2. No `history.go` back on `popstate` with a draft.
3. `beforeunload` registered always, or never.
4. `LoginPage` in place of the page again.
5. The email comparison removed, so another account keeps the page.
6. A form that does not remove its entry on unmount.
7. A draft written to `sessionStorage`.
8. A missing e-mail counted as the same account (`undefined === undefined`).
9. The page under the sign-in left visible (only `inert` and `aria-hidden`, not `hidden`).
10. A renewal that returns another account taken over without a comparison (no new epoch, the page kept).
11. The index left out of `history.state`, so `popstate` puts the URL back by one step only.

### Migration

None.

### Release note

„Ungespeicherte Eingaben gehen nicht mehr ohne Rückfrage verloren: Vor dem Verlassen der Seite fragt das Cockpit nach. Läuft die Sitzung ab, erscheint die Anmeldung über der Seite; nach der Anmeldung mit demselben Konto sind die Eingaben noch da.“

### Open questions

1. **What counts as a draft (rule 1, edge cases 2 to 4)?**
   - **Proposal:** an input that differs from its opening value, an open confirmation step of a form with a draft, and a request on its way.
   - **Alternatives:** (a) every opened form, even an untouched one: more Rückfragen without anything to lose. (b) Only typed inputs, no sending state: a click in the menu during a save leaves without a question; the answer is ignored, so the user does not see whether it was saved.
2. **The texts of the Rückfrage (rule 2).**
   - **Proposal:** „Entwurf verwerfen?“, „Auf dieser Seite sind Eingaben nicht gespeichert. Sie gehen verloren, wenn Sie die Seite verlassen.“, „Weiter bearbeiten“, „Verwerfen“.
   - **Alternative:** „Seite verlassen?“ with „Bleiben“ and „Verlassen“.
3. **Zurück (rule 3).**
   - **Proposal:** put the URL back and ask.
   - **Alternative:** no guard on Zurück, only rule 4's browser question on a reload. Simpler, but the instruction names Zurück.
4. **The same account (rule 5).**
   - **Proposal:** compare the token's e-mail; a missing e-mail on either side counts as another account.
   - **Alternative:** compare MRE's user id from the token's claims. The id stays the same if an account's e-mail changes in MRE. Today the cockpit reads only the e-mail (`readTokenClaims`).
5. **The field list of #625 step 2.**
   - **Proposal:** as above, on `LoanCreate.tsx` in the same code PR; other forms only when touched.
   - **Alternative:** a separate small PR after this one; or no field list at all, if the two maps stay manageable.
6. **ui-guide.md (needs the owner's go).** Proposal for §7.2, replacing the sentence quoted under „What it amends“: „Ein ungespeicherter Entwurf (Aufteilung, Korrektur, jedes Formular) lebt nur im Speicher der Seite. Vor dem Verlassen der Seite fragt das Cockpit nach (mre-integration.md §47.3); läuft die Sitzung ab, liegt die Anmeldung über der Seite, und nach der Anmeldung mit demselben Konto ist der Entwurf noch da. Meldet sich ein anderes Konto an, wird die Seite verworfen.“ A new line in §7.4 names the Rückfrage's texts (question 2). The edit is made in the code PR, only with the go.

### Decided (Entscheidung des Projektinhabers, 2026-12-27)

„== #641 (B6, offener Entwurf, VC-X-140): 1–5 wie vorgeschlagen, Frage 6 Go ==
1. Entwurf: geänderte Eingabe, offene Rückfrage mit Entwurf, laufende Anfrage.
2. Texte „Entwurf verwerfen?“, „Auf dieser Seite sind Eingaben nicht gespeichert. Sie gehen verloren, wenn Sie die Seite verlassen.“, „Weiter bearbeiten“, „Verwerfen“.
3. Zurück: Adresse zurücksetzen und fragen.
4. Dasselbe Konto: E-Mail im Token; fehlende oder abweichende E-Mail gilt als anderes Konto (sichere Richtung).
5. Feldliste an LoanCreate.tsx im selben Code-PR; andere Formulare, wenn sie ohnehin angefasst werden.
6. Go für den Ersatzsatz in ui-guide §7.2 wie in §47.3 Frage 6 vorgeschlagen und für die Zeile mit den Texten aus Frage 2 in §7.4.“

Questions 1–5 as proposed (question 4 with rule 5's definition: a missing or differing e-mail is another account). Question 6: the code PR replaces the sentence in ui-guide.md §7.2 by the text of question 6 and adds the line with the texts of question 2 to §7.4.

### As implemented (VC-X-140)

1. **The registry** (rule 1): `webapps/cockpit/src/ui/forms/draft-guard.ts`, a set of entries in the module's memory. `useDraft(open)` adds an entry while `open` and removes it when the form reports no draft or unmounts. `useDraftOf(value, { answered, active })` compares the form's inputs (as JSON; a chosen file by name, size and date) with the value the form opened with: a changed input changed back is no draft (edge case 4); a new `answered` (a saved result, the count of successful answers of `useIntentCommand`, the `done` stage of `useCommand`) makes the inputs as they then are the new opening value (a form answered and still shown is no draft); `active: false` (a closed panel) is no draft. A request on its way counts through `useCommand` and `useIntentCommand` themselves (edge case 3), and the split editor reports `unsaved || sending`.
2. **The forms:** every form with inputs reports its draft: the split editor, the correction and the reversal, „Manuell zuordnen“, the decision and MRE actions of a match, the suggest window, the CSV import, the account set-up, the property and lease editors, and the create, amend, close and void panels of financing, deposits, WEG and acquisitions. Not drafts: the filter bars, the search fields, the date and year choices of the figures, and the proposal pickers (Mietvorschlag, Hausgeld, Abrechnungsausgleich, Darlehensrate, Zinsquote), which only read a proposal into the split editor's draft. Since #651 is merged (review K9 on #652), the forms of `ui/taxes/` report theirs too: „Neu einordnen“ (`ClassifyItem.tsx`), the three review steps (`ReviewSteps.tsx`: Einordnung bestätigen, Als vom Steuerberater bestätigt erfassen, Zur Prüfung markieren) and „Zur Kenntnis nehmen“ and „Zurücknehmen“ (`Acknowledgements.tsx`), each with `useDraftOf` while open. Not a draft: the choice of the property and the year in `TaxesArea.tsx`, a filter like the others.
3. **The Rückfrage** (rule 2): `ui/forms/DraftQuestion.tsx`, a modal `role="dialog"` with the texts of question 2, rendered once with the page (`ui/App.tsx`). „Weiter bearbeiten“ has the focus and is the default; Escape is „Weiter bearbeiten“; Tab and Shift+Tab stay between its two buttons; on closing the focus returns to where it was. `navigate` asks first; `leaveRealm`, `signOutAndReload` and a `Link` with `reload` ask before the page load (`guardedPageLoad`), and after „Verwerfen“ the browser's own question is not asked a second time. A save that leads to the created entry's page (`DepositsArea`, `WegArea`, `ImportArea`, `AcquisitionsArea`) uses `navigateAfterSave`: the form that was saved is answered, so it asks nothing.
4. **Zurück and Vor** (rule 3): `navigation.ts` writes `{ index }` into `history.state` on `navigate`, `replacePath` and `replaceSearch`, and into the entry the cockpit was loaded on. A capturing `popstate` listener, registered before the page's own, computes the step from the index (an entry without one is one step back), puts the URL back with `history.go(-step)`, keeps showing the path the page showed until then, and asks; „Verwerfen“ takes the step again.
5. **`beforeunload`** (rule 4) is registered only while an entry is open.
6. **The expiry** (rule 5): `ui/App.tsx` keeps the page of the last signed-in state; on `signedOut` with `expired: true` it renders that page in a container with `hidden`, `inert` and `aria-hidden`, and `LoginPage` with `dialog` (a modal `role="dialog"`, the same texts, the focus on the e-mail field) over it. The container is keyed by `SessionState.account`. `session/session.ts`: `sameAccount(before, after)` is true only for two present, equal e-mails; `account` moves when a sign-in or a renewal brings another account, and a renewal with another account also starts a new epoch. The comment on `email` no longer says „for display only“.
7. **The cache across the expiry** (rules 5 and 6): `session/cache-binding.ts` no longer clears the cache on an expiry; it cancels the running requests, so the hidden page keeps its data, and a read started under the sign-in (a refusal that reads again, an invalidation) waits, tried again every second without a token and so without a request (`holdReads` in `query.ts`), instead of turning its area into an error that would unmount the forms. The next sign-in clears the cache as every new session does. With the same account, `query.ts` keeps an area's previous answer while it reads again under the new epoch (a default `placeholderData` for the queries of the carried epoch only), so the forms below stay mounted with their drafts. Another account, a sign-out and every other change of a key carry nothing.
   - **The If-Match base of every draft** (rule 6, review K6 on #652): one place, `ui/forms/draft-base.tsx`. `useDraftBase(record, ifMatch)` (or `<WithDraftBase>` where the record comes from a read in the same component) returns the current read while no draft below it is open, and while one is, the record and the If-Match of the moment it opened, whatever is read in between; every draft below it is counted there through `useDraft` (a `DraftScopeContext` in `draft-guard.ts`). A save therefore compares the draft with the record it started from and sends that version; a change by someone else meanwhile is a `412`, never overwritten. „Aktuellen Stand laden“ (`useFollowCurrent` in `CommandAnswer`, or the base's `follow` where a form has its own button) takes the version read next.
   - **The forms on it:** financing (`LoanActions`: Korrigieren, abschließen, ungültig setzen), deposits (`DepositActions`: Korrigieren, abschließen, wiedereröffnen, ungültig setzen), WEG (`WegDetail` actions: Korrigieren, ungültig setzen; `WegMembershipActions`: Korrigieren, beenden, ungültig setzen; `WegPlans`: ungültig setzen; `WegAssessments`: Korrigieren, Verwendungen erfassen, ungültig setzen; `WegStatementDetail`: ersetzen, bestätigen, ungültig setzen), acquisitions (`AcquisitionActions` in `AcquisitionsArea`: Übergang erfassen, angleichen, bestätigen, stornieren; `RowActions` of `OwnershipParts`: beenden, ungültig setzen; `CostsTab`: Kosten ungültig setzen, Zahlung lösen), transactions (`CorrectionForm`, `ReverseForm` in `TransactionsArea`) the rent match (`DecisionActions`, `MreActions` in `RentArea`) and „Steuern“ (the review steps and „Neu einordnen“ on the classification read in `ClassifyItem.tsx`'s panel, `<WithDraftBase>`; „Zur Kenntnis nehmen“ on the entry and its `changeFingerprint`, „Zurücknehmen“ on the acknowledgement and its `version`; after a `412` the base takes the version read next, `useTaxCommand` and the form's `onRefused`, so a second send uses it as before).
   - **Their own base already:** the split editor (`base`, set again on a save and on „Aktuellen Stand laden“), the property editor (`against`) and the lease editor (`base`).
   - **No If-Match from a read:** the create forms (a loan, a deposit, a WEG and its parts, an acquisition, a cost, a payment, an allocation: `Idempotency-Key`, no version), „Buchung bestätigen“ (`ConfirmAction`, one click and its Rückfrage, no input).
   - After „Aktuellen Stand laden“ the inputs keep the draft and are compared with the record read then; that is the existing `412` path (ui-guide §7.3), unchanged.
   - **A `403` of the access check after the sign-in** (edge case 8, review K7 on #652): `ui/RealmPage.tsx` keeps the area of this Realm mounted with the last successful access check, in a container with `hidden`, `inert` and `aria-hidden` as in rule 5, and shows `AccessProblem` („Kein Zugriff“, „Anderen Bestand wählen“) through `AppShell`'s `access`; the title is the area's (`areaHidden`), not the hidden sub page's. A later successful check shows the page again with its drafts. Without an earlier success in this Realm nothing of the area is mounted, as before.
8. **#625 step 2:** `ui/forms/fields.ts` with `LOAN_CREATE_FIELDS` (control, id, label, server names, problems, kind of input, form key) and `fieldMaps`/`draftValues`; `LoanCreate.tsx` takes its ids, server names, problems, labels and draft from it. `ui/forms/fields.test.ts` walks the backend's own schema of `POST /api/v1/loans` and checks that every field name maps to a control and every name in the list exists in the schema; `documentIds` is excluded with its reason (the route refuses it, the form never sends it).
9. **Tests:** `ui/taxes/steuern-commands.test.tsx` „the drafts of „Steuern““ (review K9: a changed „Neu einordnen“, a menu link, „Entwurf verwerfen?“, „Weiter bearbeiten“ keeps it), `durchstich/durchstich-entwurf.test.tsx` (rules 2 to 5 at the whole App: menu, breadcrumbs, „Bestand wechseln“, „Abmelden“, Zurück, Vor, `history.go(-2)`, `beforeunload`, the expiry with the same and with another account, a missing e-mail in the old, the new or both tokens, a renewal with another account, a sign-out; edge cases 2, 3, 4, 5, 6 and 7; a read again under the sign-in; rule 7 for a split and a correction draft; the keyboard), `ui/forms/draft-guard.test.tsx` (rule 1, edge cases 1 and 4, unmount, a `reload` link), `session/cache-binding.test.ts` (expiry keeps the data until the sign-in; a read under the sign-in waits; renewals with another account or without e-mail), `ui/forms/fields.test.ts`, `durchstich/durchstich-entwurf-stand.test.tsx` (rule 6 at the whole App: a draft in „Darlehen ändern“, the expiry, a change in another session, the sign-in of the same account, „Ja, korrigieren“ sends the If-Match of the start version and gets the `412`, the draft and „Aktuellen Stand laden“ stay, the other change stands, the next save sends the version read then; the counter-check without a change elsewhere; edge case 8: a `403` of the access check after the sign-in shows „Kein Zugriff“ with the page hidden, `inert` and `aria-hidden` and the draft mounted, a later successful check shows the page with it). The fake backend answers `POST /api/v1/loans/{id}/amend` with the backend's own schema and `412 VERSION_CONFLICT` on another version (`fake-financing.test-support.ts`). The two `it.fails` of `durchstich-entwurf.test.tsx` are `it`; `durchstich-sitzung.test.tsx`, `durchstich-sitzung-erneuerung.test.tsx` and `ui/return-url.test.tsx` check the hidden page directly and the kept draft; tests that leave a refused or open form answer the Rückfrage (`discardDraft`).
10. **Mutations,** each applied alone from a backup copy, each red: 1 (`navigate` without the registry: 10 tests), 2 (no `history.go` back: 4), 3 (`beforeunload` always: 6; never: 3), 4 (`LoginPage` in place of the page: 4), 5 (no e-mail comparison: 6), 6 (no removal on unmount: 18), 7 (a draft written to `sessionStorage`: 1), 8 (`undefined === undefined` as the same account: 2), 9 (only `inert` and `aria-hidden`: 3), 10 (a renewal without comparison: 3), 11 (no index in `history.state`: 2), 12 (no waiting reads under the sign-in: 2), 13 (no carry-over for the same account: 6), 14 (the base always the current read, so the current ETag is sent: 1), 15 (`LoanActions` sends the current ETag with the base's record: 1 in `durchstich-entwurf-stand.test.tsx`), 16 (the area unmounted on an error of the access check: 1), 17 (the kept area visible: 1), 18 („Aktuellen Stand laden“ does not follow the read: 2, among them the rent match's `412` in `durchstich-fehler.test.tsx`), 19 („Neu einordnen“ without `useDraftOf`: 1 in `ui/taxes/steuern-commands.test.tsx`), 20 (no `follow` after a `412` of a review step: 1, the existing „the next send takes the new ETag“ test).
11. **ui-guide.md:** the sentence of §7.2 replaced by the text of question 6, and the line with the texts of question 2 in §7.4 (the owner's go, question 6). The following sentence of §7.2 („Die Erneuerung verhindert genau das …“) changed on the code PR to the owner's wording: Entscheidung des Projektinhabers, 2026-12-27 (Abend), Punkt 5: „1. B6 darf vor B5 gemergt werden; Merge nach „Gut zum Merge“ der Review. 2. ui-guide §7.2, Go für die Änderung des Folgesatzes in: „Die Erneuerung im Hintergrund vermeidet den Ablauf, solange gearbeitet wird; läuft die Sitzung dennoch ab, bleibt der Entwurf nach mre-integration.md §47.3 erhalten (Tests in webapps/cockpit/src/durchstich/durchstich-sitzung-erneuerung.test.tsx).““

---

# 48. Tenant-Facing Boundary

The MRE tenant-facing API should remain isolated from owner-only DE information.

The following must not become tenant-visible by accident:

- owner financing
- tax classifications
- AfA
- owner WEG financial information
- Investment metrics
- acquisition economics

---

# 49. Integration Testing Requirements

Minimum test coverage should include:

- Realm-aware Property reference
- Tenant → Party mapping
- RentalContractReference mapping
- rent-term retrieval
- exact rent payment match
- partial payment match
- multiple Transactions against one rent term
- overpayment/conflict
- Tenant termination
- Tenant contract update preserving paid history
- SecurityDeposit mapping
- deleted upstream reference handling
- Realm isolation

---

# 50. Reconciliation Examples

## Exact Match

```text
Expected rent: 1,250 EUR
Bank inflow:   1,250 EUR

→ MATCHED
```

## Partial Payment

```text
Expected rent: 1,250 EUR
Bank inflow:     800 EUR

→ PARTIALLY_MATCHED
```

## Multiple Payments

```text
Expected rent: 1,250 EUR
Bank inflows:    700 EUR + 550 EUR

→ multiple Transactions reconcile to one rent term
```

## Combined Transfer

One bank movement may contain more than one economic meaning.

Use Transaction Splits before reconciling the rental component.

---

# 51. Migration Principle

Existing MRE operational payment data must not automatically become authoritative historical bank Transactions.

Preferred migration:

1. reference MRE Properties and Tenants
2. import historical bank records where available
3. reconcile against MRE payment history

If Transactions must ever be synthesized from MRE records, provenance must explicitly indicate that they are migration-derived rather than bank-verified.

---

# 52. Source-of-Truth Matrix

| Information | Source of Truth |
|---|---|
| Operational Property | MRE Property |
| Tenant operational data | MRE Tenant |
| Concrete rental relationship | MRE Tenant + Lease definition |
| Expected rent | MRE rents |
| Operational rent payment status | MRE rent payment records |
| Actual cash movement | DE Financial Ledger |
| Financial split | DE TransactionSplit |
| Ownership | DE Ownership |
| Acquisition | DE Acquisition |
| Loan | DE Financing |
| Security deposit financial lifecycle | DE SecurityDeposit |
| WEG | DE WEG |
| Tax interpretation | DE Taxation |
| AfA | DE Depreciation |
| Market value | DE MarketValuation |
| Investment metrics | DE Investment |
| User authentication | MRE Account / Authenticator |
| Workspace / organization context | MRE Realm |

---

# 53. Integration Anti-Patterns

Do not:

- rebuild a full Tenant model in the DE layer
- treat MRE payment records as bank truth
- use MRE Property.price as market or acquisition value
- use MRE Account as a financial account
- mutate MRE internal MongoDB structures from DE code where an API exists
- invent a Unit hierarchy for MVP
- put German tax logic into MRE
- put WEG fields onto generic MRE Property
- copy MRE embedded Property snapshots as canonical data

---

# 54. Recommended Technical Boundary

```text
                     Browser
                        │
               Integrated Landlord UI
                        │
          ┌─────────────┴─────────────┐
          │                           │
       MRE API                    DE Backend
          │                           │
          │                     Financial Ledger
          │                     Financing
          │                     WEG
          │                     Tax
          │                     Investment
          │                           │
          └──── references/reconcile ─┘
```

The user may experience one application even if persistence and business-domain ownership remain separated.

---

# 55. Version Compatibility

Production must pin a known-compatible MRE commit or release.

**Permanent baseline (project owner decision, 2026-12-10; VC-X-06):** the pinned commit `479d0ad` (2025-12-09) is the last MRE commit under the MIT licence. From commit `a95d44d` (2026-02-11), i.e. for every 1.x release, upstream is under the "Sustainable Use License v2.0" (private and non-commercial use only, at most five rental units, no hosting or management for third parties). MRE 1.x is therefore excluded in principle, and `479d0ad` stays the base for good. Security fixes are written in this repository as own overlays against `479d0ad` (`docs/development/betrieb.md` §11.7, "Backport-Pfad"), never taken from 1.x. The checks below apply to any change of the MRE images within that base (a new digest of the same commit, a new overlay).

Do not automatically deploy upstream `master`.

Each change of the MRE images (digest or overlay) should run:

- API compatibility tests
- schema/reference tests
- rent reconciliation regression tests
- authentication tests
- UI integration tests

Maintain a compatibility record containing MRE version and compatible DE version.

**Deviation from the pinned baseline (issues #396 and #398):** three MRE services do not run as the plain pinned images but as small overlays built in this repository: `pdfgenerator` (realm fix of the PDF route, PR #397, written independently of upstream since VC-X-92; plus the Realm checks for templates, documents and uploads, PR #398, and the input checks of the PDF route, VC-X-93), `api` (no `realmId` from request bodies) and `tenantapi` (exact e-mail match), each `FROM` the pinned image of commit `479d0ad` by digest with only the patched files on top (`deploy/mre-*`, checked by `mre-overlay-check.sh` and `image-pin-check.sh`). No fork, no foreign registry. The overlays are own changes against the MIT base, with no code of MRE 1.x; they stay as long as `479d0ad` is the base (VC-X-06, VC-X-92; `docs/development/betrieb.md` §11.7 and §11.8), and the gates `compose-pdf-realm-gate.sh` and `compose-mre-security-gate.sh` stay green.

---

# 56. Fork Policy

A project fork may be maintained for controlled integration and release purposes.

However:

- the fork must remain close to upstream
- DE domain logic should remain outside MRE core files
- generic improvements should be proposed upstream where practical
- convenience is not sufficient reason to diverge

The fork uses the following branch policy:

- `master` tracks `microrealestate/microrealestate` as closely as possible
- `feature/...` or `mre-patch/...` branches are reserved for small, isolated MRE changes
- patches should remain minimal and upstream-worthy where practical
- synchronization should preserve fast-forward/rebase-friendly history and avoid unnecessary merge commits
- DE product development belongs in the separate `vermieter-cockpit` repository

For example, an isolated rent-payment API patch would use `mre-patch/rent-payment-api`.

---

# 57. Open Integration Decisions

## MRE-OPEN-001 — Party Mastering

How much shared person/organization data should Party own versus leaving operational contact data in MRE?

Initial bias: minimal shared identity plus external references.

## MRE-OPEN-002 — Rent Write-Back

After a bank Transaction is confirmed as rent, should the system automatically call the MRE payment API after human confirmation?

Likely yes; exact workflow belongs in MVP design.

## MRE-OPEN-003 — Payment Identity

Use fingerprinting only, add private IDs, or propose stable payment IDs upstream?

Preference: upstream generic ID if feasible.

## MRE-OPEN-004 — UI Packaging

Should DE screens live in the MRE landlord app or in a separate frontend with integrated navigation?

Requires dedicated frontend inspection.

## MRE-OPEN-005 — Shared Authentication

**Direction resolved (ADR-034 / TECH-ADR-005):** reuse MRE authentication and Realm authority; no separate DE credential store. The exact token/session propagation method against the pinned MRE authenticator/gateway is a Phase-0 implementation spike, not a new architecture decision (see §47).

## MRE-OPEN-006 — Document Storage

**Resolved (ADR-035):** non-rental documents use a separate pluggable `DocumentStorage` abstraction with a local-filesystem default; canonical metadata stays in PostgreSQL. Existing MRE rental documents may be referenced rather than copied where practical.

---

# 58. Key Findings

The MRE deep dive produced six high-confidence findings.

## Finding 1

MRE Property is already the rentable operational object. A separate Unit is not part of the inspected core.

## Finding 2

MRE Tenant carries most of the concrete rental relationship. MRE Lease is a reusable term/definition model.

## Finding 3

MRE already has useful rent scheduling, balance and operational payment-status logic and should retain it.

## Finding 4

MRE payment records are not bank-grounded cash Transactions, so explicit reconciliation is required.

## Finding 5

MRE Account collides semantically with our financial Account name, requiring `FinancialAccount`.

## Finding 6

The DE financial, WEG, tax and Investment layers can be implemented largely outside MRE core. This validates the project's central extension-over-modification strategy.

---

# 59. Architectural Conclusion

MRE should remain responsible for:

```text
Property
Tenant
Rental relationship
Rent schedule
Operational payment status
Rental documents
Authentication
Tenant communication
```

The DE Investment Layer should remain responsible for:

```text
Party identity across domains
Ownership
Acquisition
FinancialAccount
Bank Transactions
Transaction Splits
Loans
SecurityDeposit financial lifecycle
WEG
Tax
Depreciation
Market valuation
Investment analytics
Reporting
```

The two layers should connect through:

```text
stable references
+
explicit reconciliation
+
supported MRE APIs
```

rather than shared ownership of the same data.

---

# 60. Final Integration Principle

The project must not force MicroRealEstate to become something it is not.

MRE is a rental-management system.

Vermieter Cockpit DE adds the economic lifecycle around it.

> Let MRE own rental operations.  
> Let the DE layer own financial truth.  
> Reconcile where the worlds meet.
