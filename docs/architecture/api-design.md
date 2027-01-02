# API Design

**Project:** Vermieter Cockpit DE *(working title)*  
**Version:** 0.1  
**Status:** Living Document  
**Document Type:** Business API Specification

---

**Split by domain (Etappe 1, VC-X-89).** The sections move, one domain per pull request, into files under
[`api/`](api/) (Entscheidung des Projektinhabers, 2026-12-10, [`weiterfuehrung.md`](../development/weiterfuehrung.md)
§6.1 E3: „Jede alte Abschnittsnummer bleibt als Anker erreichbar“). A moved section keeps its number and its heading; here
it leaves an entry with its old anchor and a link, so `api-design §19` and every old link still lead to it. Moved so far:

| Domain | File | Sections |
|---|---|---|
| Parties | [`api/party.md`](api/party.md) | §19–§20 |
| Property references (and MRE discovery) | [`api/property-reference.md`](api/property-reference.md) | §21–§23 |
| Rental contract references | [`api/rental-contract-reference.md`](api/rental-contract-reference.md) | §24 |
| Ownership | [`api/ownership.md`](api/ownership.md) | §25–§26 (with §26.2A), §58Q–§58R |
| Acquisition | [`api/acquisition.md`](api/acquisition.md) | §27–§28, §58N, §58T |
| Ledger: financial accounts, transactions, bank import, categories | [`api/ledger.md`](api/ledger.md) | §29–§36 |
| Rent reconciliation and MRE write-back | [`api/rent-reconciliation.md`](api/rent-reconciliation.md) | §37–§40 |
| Financing: loans, plans, remaining debt | [`api/financing.md`](api/financing.md) | §41–§46, §58O–§58P, §58V |
| Security deposits | [`api/security-deposit.md`](api/security-deposit.md) | §47 |
| WEG: owners' associations, annual statements, special assessments | [`api/weg.md`](api/weg.md) | §49–§51A |
| Taxation: classification, tax rules, the tax-year view | [`api/taxation.md`](api/taxation.md) | §55–§58M, §58Y, §58ZA |
| Depreciation (AfA): assets, schedules, recorded versions, release stages | [`api/depreciation.md`](api/depreciation.md) | §59–§60B |
| Audit: audit context, retention and pseudonymisation of AuditRecords | [`api/audit.md`](api/audit.md) | §17, §58U |

---

# 1. Purpose

This document defines the API design principles and high-level business capabilities of Vermieter Cockpit DE.

The API is the primary contract between:

- frontend applications
- domain services
- MicroRealEstate integration
- automation
- AI assistance
- future external applications

This document intentionally focuses on **business capabilities**, not on raw persistence operations.

It defines:

- API design principles
- domain boundaries
- resource naming
- business commands
- query patterns
- integration contracts
- MRE adapter responsibilities
- reconciliation APIs
- idempotency
- concurrency
- validation
- authorization
- error semantics
- versioning
- auditability

This document does **not** define:

- final OpenAPI syntax
- concrete DTO schemas for every endpoint
- generated client code
- database implementation
- frontend component structure

Those may be derived later from this specification.

---

# 2. Governing Principles

The API must obey the project Constitution, Architecture Decisions, Domain Model, Data Model and MRE Integration specification.

The most important API principles are:

1. expose business capabilities, not database structure
2. preserve domain ownership
3. never duplicate financial truth
4. use explicit commands for state changes
5. make derived data read-only
6. prefer idempotent operations where possible
7. preserve auditability
8. make uncertainty and review state explicit
9. isolate MRE behind an integration boundary
10. prevent AI from silently writing canonical data

---

# 3. API Style

The API may use HTTP/JSON initially.

The exact implementation framework is not prescribed.

The recommended style is:

> REST-like resources for reads and simple lifecycle operations, combined with explicit domain actions for business state transitions.

Examples:

Preferred:

```text
POST /transactions/{id}/confirm
POST /transactions/{id}/split
POST /rent-reconciliations/{id}/confirm
POST /tax-classifications/{id}/confirm
POST /loans/{id}/terms/{termsId}/void
```

Discouraged:

```text
PATCH /transactions/{id}
{
  "status": "confirmed"
}
```

when `confirm` has business semantics, validation and audit behavior.

---

# 4. API Boundary Model

Conceptually:

```text
Frontend / External Client
          │
          ▼
      Public API
          │
          ├── Identity / Party
          ├── Ownership
          ├── Acquisition
          ├── Financial Ledger
          ├── Financing
          ├── Security Deposit
          ├── WEG
          ├── Taxation
          ├── Depreciation
          ├── Investment
          ├── Documents
          └── Reporting
                  │
                  ▼
          Domain Services
                  │
          ┌───────┴────────┐
          │                │
       DE Storage       MRE Adapter
                           │
                           ▼
                        MRE API
```

The public API must not expose raw MRE database structures directly.

---

# 5. API Versioning

Initial API namespace:

```text
/api/v1
```

Versioning is required for externally consumed contracts.

Internal service APIs may use separate versioning if needed.

Breaking API changes require:

- explicit version change or compatibility strategy
- migration notes
- updated integration tests

---

# 6. Resource Naming

Use plural nouns for collections.

Examples:

```text
/parties
/ownerships
/acquisitions
/transactions
/loans
/financial-accounts
/weg-associations
/tax-classifications
/depreciation-assets
/market-valuations
/investment-scenarios
```

Use explicit action subresources or verbs for business commands.

Examples:

```text
/transactions/{id}/confirm
/transactions/{id}/correct
/loans/{id}/terms/{termsId}/void
```

---

# 7. Identifier Rules

Every canonical DE entity uses its internal immutable ID.

MRE references must use explicit fields such as:

- `mreRealmId`
- `mrePropertyId`
- `mreTenantId`
- `mreLeaseDefinitionId`

Do not overload DE IDs with MRE IDs.

---

# 8. Authentication

The preferred architecture is to reuse MRE authentication and Realm authorization.

The DE API should accept an authenticated identity that can be mapped to:

- MRE Account
- MRE Realm membership
- DE access roles

Exact token format remains an implementation decision.

---

# 9. Realm Context

Any endpoint operating on MRE-linked data must execute inside an explicit authorized Realm context.

Realm context may be provided through:

- authenticated claims
- organization header
- route scope
- service context

The API must not allow cross-Realm data leakage.

---

# 10. Authorization

Authorization should be role- and domain-aware.

Potential roles include:

- Owner
- Co-Owner
- Administrator
- Tax Advisor
- Read-Only Advisor

Tenant-facing access remains within MRE tenant APIs and is outside the initial DE investor API.

---

# 11. API Response Envelope

The API should avoid unnecessary nesting.

Recommended normal response:

```json
{
  "id": "...",
  "..."
}
```

For paginated results:

```json
{
  "items": [],
  "page": 1,
  "pageSize": 50,
  "total": 125
}
```

Metadata should only be added when useful.

---

# 12. Error Model

All domain errors should use a consistent machine-readable structure.

Example:

```json
{
  "error": {
    "code": "TRANSACTION_SPLIT_MISMATCH",
    "message": "Transaction splits do not equal the transaction amount.",
    "details": {
      "transactionId": "...",
      "difference": "25.00"
    },
    "traceId": "..."
  }
}
```

---

# 13. Error Categories

Recommended categories:

- `VALIDATION_ERROR`
- `NOT_FOUND`
- `CONFLICT`
- `UNAUTHORIZED`
- `FORBIDDEN`
- `EXTERNAL_SYSTEM_ERROR`
- `REVIEW_REQUIRED`
- `INVARIANT_VIOLATION`
- `VERSION_CONFLICT`
- `PRECONDITION_REQUIRED`: a command that requires `If-Match` was sent without it (`428`, RFC 6585 §3). Today only §37.11's amend of an MRE property, which writes to MRE (§16.1's last point; VC-X-98, Entscheidung des Projektinhabers, 2026-12-13, question 2).
- `IMPORT_ERROR`
- `RATE_LIMITED`: too many requests from one client address (`429`, RFC 6585 §4); [§93A](#93a-request-logging-and-a-rate-limit-for-apiv1-vc-x-10-implemented-no-migration) (VC-X-10).

---

# 14. HTTP Status Guidance

Recommended mapping:

| Situation | Status |
|---|---:|
| Success | 200 |
| Created | 201 |
| Accepted async-like processing if ever needed | 202 |
| No content | 204 |
| Invalid input | 400 |
| Unauthorized | 401 |
| Forbidden | 403 |
| Not found | 404 |
| Domain conflict | 409 |
| Stale `If-Match` (§16.1) | 412 |
| Required `If-Match` missing (§16.1, §37.11) | 428 |
| Validation/review issue | 422 |
| Too many requests (§93A) | 429 |
| External dependency unavailable | 502/503 |

---

# 15. Idempotency

Commands that may be retried must support idempotency where duplicate execution would be harmful.

Important examples:

- bank import
- transaction creation from external source
- rent reconciliation confirmation
- payment write-back to MRE
- document import
- metric snapshot generation

Recommended mechanism:

```text
Idempotency-Key: <client-generated-key>
```

Implementation: one store for all commands (`idempotency_key`: Realm, command scope, key → fingerprint of the normalized payload, the created resource and its **result snapshot**), claimed and recorded in the same transaction as the resource. Same key and payload → the original result exactly as recorded then, **not** the resource's current state (a retried create after the resource changed still gets the original answer; the current state is a query's job). Same key, different payload → `409`.

**Retention (VC-X-12, implemented: migration 0074; Entscheidung des Projektinhabers, 2026-11-06).** The owner's decision (verbatim): „Sieben Tage ab Anlage des Keys, der gespeicherte Antwort-Snapshot geht mit ihm. Ein abgelaufener Key gilt als neue Anfrage; das steht in `api-design.md` §15 und in der Release-Note. Der Cleanup-Job braucht keinen externen Scheduler: ein Durchlauf beim Start und einmal täglich per Intervall in `main.ts`, mit Log-Zeile der gelöschten Anzahl. Kleiner Code-PR mit Migration für den Index auf dem Anlagedatum.“

- **Seven days from the key's creation** (`idempotency_key.created_at`, set when the key is first claimed). A key is expired once `created_at <= now − 7 days`, counted in milliseconds (exactly seven days after its creation it is expired; one millisecond before, it still replays; a daylight-saving change does not move it). The stored result snapshot is deleted with the key; the resource the key created is not touched, and no AuditRecord is written for the deletion (a key is not an entity).
- **An expired key is a new request.** A request with an expired key is treated as if the key had never been used: the command **executes again** (a create creates a second resource, with its own AuditRecord), also with a payload different from the first (no `409`). A client that retries after more than seven days must therefore check the state first (a read) instead of relying on the key. This holds at request time even before the cleanup has removed the row: the claim deletes the key's expired row before claiming it, on the database's transaction clock (`now()`, the clock that stamped `created_at`); the read-only prechecks that answer a replay before an MRE call (`POST /security-deposits`, rent reconciliation) do not see an expired key either.
- **Concurrency.** The claim's `DELETE` of the expired row takes its row lock. Concurrent requests with the same expired key wait on that lock; once the first commits, the others find the row gone and meet the first request's fresh row at the claim's `INSERT`, exactly as with a new key: they replay **its** result. If the first rolls back, the next one deletes the expired row itself and executes. So exactly one request executes; none can delete a fresh row (it is neither expired nor visible to the waiting `DELETE`'s snapshot). The two commands whose transaction runs under REPEATABLE READ (§58E acknowledgement, §60 schedule version) answer the waiting request with their existing serialization failure instead, never with a second execution. The cleanup racing a claim on the same row waits the same way; whichever deletes first, the request is new.
- **Cleanup without an external scheduler.** `main.ts` runs it once on start (after the migrations, before the server listens; its first run is awaited) and then once a day by an interval that is `unref()`'d, so it never keeps the process alive, and cleared on shutdown before the server closes. Each run logs one line, `idempotency key cleanup: <n> expired key(s) deleted (retention 7 days)`; a failed run logs the error, does not stop the start, and the next run tries again. It deletes by the index `idempotency_key_created_at_idx` on `created_at` (migration 0074). The cleanup reads the process clock; a few seconds' skew against the database's clock only moves the instant at which an expired key's row disappears, never the answer to a request.
- **Not part of this decision:** versioning the stored snapshots before an entity's shape changes (second review note on #11, backlog VC-X-12 "was").

**Release note (VC-X-12).** *An `Idempotency-Key` is now kept for seven days from its first use; its stored answer is deleted with it. Within the seven days a retry with the same key and payload still answers the original result and a different payload is still `409`. After seven days the key counts as new: a request with it executes again — a create creates a second record — and a different payload is no longer a conflict. Clients that retry later than seven days must read the current state first. Expired keys are deleted once at the start of the service and once a day; the log shows the count. Nothing else changes; productive AfA recording stays disabled.*

---

# 16. Optimistic Concurrency

Mutable canonical entities should support version-based concurrency where appropriate.

Example:

```text
version = 12
```

Update command may require:

```text
If-Match: 12
```

or equivalent request field.

Conflict should return `VERSION_CONFLICT`: `412 Precondition Failed` when the version comes in `If-Match` (RFC 9110 §13.2.2, so generic HTTP clients and proxies read it right), `409` when it comes in a request field.

## 16.1 Implementation for Transactions (VC-X-20)

- **Where:** every command that changes a Transaction takes an optional `If-Match` header: `amend`, `PUT …/splits`, `confirm`, `ignore`, `restore` and `correct` (for `correct`, the original's version). The same rules apply to the Party commands `amend` and `deactivate` (§19.1), to ending an external reference (§20.1), and to every later resource whose spec says "`If-Match` as §16.1".
- **Format (RFC 9110 §13.1.1):** a list of entity tags, `If-Match: "3"` or `If-Match: "3", "4"`.
  - `*` or no header means no check.
  - `If-Match` compares strongly: a weak tag (`W/"3"`), or a tag that is not a version, never matches. A header with only such tags therefore fails the check.
  - A header that is not a list of quoted entity tags (`3`, `"3`) is `400 VALIDATION_ERROR` with `field = "If-Match"`.
- **Check:**
  - **Where:** under the Transaction's row lock, after reading it in a new statement, so a command that waited sees the version the other one wrote.
  - **Refusal:** if no tag of the list is the current version, the answer is **`412 Precondition Failed`** with `code = "VERSION_CONFLICT"`, `details.expectedVersions` (the versions of the list) and `details.currentVersion`. Nothing is written. For `correct` the `Idempotency-Key` claim is rolled back too.
- **Order:**
  - Domain refusals come first. A stale version on a confirmed Transaction still answers `NOT_AMENDABLE`.
  - A command that would change nothing is answered as before, whatever the version: an amend with the current values, the same split set, a repeated `confirm` or `ignore`. This is the 2xx exception of RFC 9110 §13.2.2 (the desired state is already there). It cannot lose an update, and a retry after a lost answer stays a retry.
  - An idempotent replay of `correct` (§15) answers before the lock.
- **`ETag`:**
  - The responses of create, `amend`, `PUT …/splits`, `confirm`, `ignore` and `restore` carry `ETag: "<version>"`, the value for the next `If-Match`; so does every single-Party response (create, read, `amend`, `deactivate`; §19.1).
  - `correct` returns three Transactions, each with its `version` in the body.
  - A **replayed** create (`Idempotency-Key`, §15) answers with the snapshot recorded then, its `ETag` included. That version is stale if the Transaction changed since; it is the original answer, not the current state.
- **In the database (VC-X-22, migration 0013):** on a confirmed Transaction (`CONFIRMED`, `RECONCILED`, `CORRECTED`), `version` and `updated_at` change only with a status step, and the step raises `version` by exactly one. A direct SQL write therefore can neither fake a conflict (a raised `version` without a change) nor hide one (a status step without a new `version`). A no-op write passes.
  - Phase 4 (reconciliation): matching data a reconciliation keeps without a status step (e.g. a match reference) belongs in its own table, not on the Transaction row, since the row of a confirmed Transaction cannot change without one (review note on #28).
- **Reading the current version:** `GET /transactions/{id}` (§30.1) answers with the current `ETag`. After a `412` a client must not simply retry with `details.currentVersion`, because that would defeat the check. It reads the Transaction again, shows what changed, and only then retries.
- **Parsing (RFC 9110 §5.6.1, §8.8.3):** the list is read tag by tag, so a tag may contain a comma, and empty list elements are allowed (`"3", , "4"`). A header without any tag (`,`) is `400`.
- **Optional for now:** there is no UI yet. A client that lets people edit should always send `If-Match`. Making it required (`428 Precondition Required`) is a later decision, and it applies to **all** changing commands at once, not per endpoint.
- **A command that writes to MRE requires `If-Match` from the start**, because MRE keeps no version of its own and a write without it would overwrite blindly; the decision for DE's own commands stays as it is (Entscheidung des Projektinhabers, 2026-12-13, §37.11 question 2). Its tag is not a version but a hash of the state read (`"mp-…"`); a missing header or `*` is `428 PRECONDITION_REQUIRED`. Today this is §37.11's amend (VC-X-98).

## 16.2 Caching and Conditional Reads (VC-X-126)

**Status:** **implemented** (VC-X-126; no migration; "As implemented (VC-X-126)" at the end of this section). The direction is the owner's decision of 2026-12-23 (below, verbatim); questions 1–3 were decided **as proposed** (Entscheidung des Projektinhabers, 2026-12-24; "Decided" at the end of this section), with the go for the code pull request. Every rule marked **Proposal** below is the rule as the decision words it.

**What it amends:** the answers of the whole DE API (every route of `docs/development/api-inventory.md`): a header on every answer, and no `304 Not Modified` on any `GET` or `HEAD` under `/api/v1` (question 1). §16.1's `ETag` and `If-Match` stay as they are.

**Unchanged guarantees:**
- The `ETag` of a single resource stays its **version** (`"<version>"`, §16.1), the value for the next `If-Match`. Every route that sends one today keeps sending it, with the same value.
- `If-Match`, `VERSION_CONFLICT`, `428 PRECONDITION_REQUIRED` (§16.1, §37.11) are untouched.
- Every status, body, error code, money sum and figure of every answer stays as it is. Only the header `Cache-Control` is added, and a request with `If-None-Match` gets `200` with the body where it got `304` before.
- The two exports ([§58S](#58s-data-export-the-kassenbuch-as-csv-and-a-property-as-json-vc-x-04-implemented)) keep `Cache-Control: no-store` and no `ETag`.

### The decided basis (verbatim)

The owner's decision on #584 (chat; Entscheidung des Projektinhabers, 2026-12-23):

> VC-X-126 (ETag deckt `reviews` nicht ab): Spec-Entscheidung hiermit. Der ETag behält seine Bedeutung als Versionsstempel für If-Match; die Clients hängen daran. Ein ETag über die Darstellung scheidet deshalb aus. Stattdessen: `Cache-Control: no-store` auf jeder API-Antwort (es sind durchweg personenbezogene Daten, kein Zwischenspeicher darf sie halten), und kein `304` mehr auf Lesepfaden, deren Antwort abgeleitete Felder trägt, die sich ohne neue Version ändern. Wie das Backend das `304` unterdrückt, ohne den ETag-Header zu verlieren, schlägt der Spec-PR vor; dazu die verlangte Prüfung der anderen Lesepfade mit abgeleiteten Feldern (Darlehen mit Restschuld, Kautionen mit Beträgen). Go für diesen Spec-PR, ohne Eile, nach den drei Cockpit-PRs.

The finding behind it: [financing §41, "As implemented (VC-X-121)" item 10](api/financing.md) (the cockpit's Überblick kept an open review after a `304`); backlog [VC-X-126](../development/backlog.md).

### As the code stands (main `0e53ce2`; paths relative to `services/de-backend/src/`)

- **Where a `304` comes from.** No route sends one itself. Express 5 (`express` `^5.3`) answers it in `res.send`/`res.json`: `node_modules/express/lib/response.js` sets status `304` and drops the body whenever `req.fresh` is true, that is, for a `GET` or `HEAD` with a `2xx` answer whose `ETag` matches the request's `If-None-Match` (weak comparison, `*` matches any). That holds for the explicit version tags of §16.1 as well as for Express's own tags.
- **Express's own `ETag`.** `api/app.ts` only disables `x-powered-by`; the setting `etag` keeps its default (weak). Every answer sent with `send`/`json` without an explicit `ETag` (lists, derived reads, errors) gets `W/"<length>-<hash of the body>"`. A `304` on such a tag is correct: the tag is computed from the body sent.
- **`Cache-Control`.** Only the two exports set it (`api/exports.ts`, `no-store`); they answer with `res.end`, so no `ETag` and no `304`. No other answer carries a `Cache-Control`.
- **The proxy.** Caddy (`deploy/caddy/Caddyfile`) caches nothing and adds no cache header to `/api/v1`. The cockpit sends every request with `cache: 'no-store'` (`webapps/cockpit/src/api/transport.ts`, VC-X-121), so it sends no `If-None-Match` today; another client, or a browser without that option, does.
- **The tests.** `express-behaviour-unchanged.test.ts` records the conditional GET on `/health/live` and `/api/v1/health` (golden file `express-behaviour-golden/before-vc-x-66.json`: `304` for the own tag, for `*` and for its strong form, `200` for `W/"x"`, `304` for the `HEAD`) and that `HEAD /api/v1/health` carries `etag: W/…`. No test sends `If-None-Match` to a route with a version tag.

**The reads with a version `ETag` and fields that change without a new version** (read from the code; each with the trigger that changes the body but not the version):

| # | Read | Fields that change without a new version | Trigger (examples) |
|---|---|---|---|
| R1 | `GET /loans/{loanId}` ([§41.1](api/financing.md)) | `reviews` (`application/loan-reviews.ts`, from allocation sets and Ownership tenures) | an allocation set created or voided; an Ownership of a named property created, closed or voided |
| R2 | `GET /security-deposits/{id}` ([§47](api/security-deposit.md)) | `received`, `interestCredited`, `returned`, `outstanding`, `held`, `state`, `flags`, `cash` (`security-deposit-store.ts`, from the splits naming the deposit and their Transactions' status); with `?checkMre=true` also `mre` and its flags | a split naming the deposit written, its Transaction confirmed, corrected or reversed (the split write locks the deposit row without raising its version); a change in MRE |
| R3 | `GET /property-references/{id}` ([§23.3](api/property-reference.md)) | `lastObservedAt`, `lastRefreshedAt` | a refresh that finds no changed content (`domains/property-reference/property-reference.ts`, `planRefresh`, keeps the version) |
| R4 | `GET /acquisitions/{id}` ([§27](api/acquisition.md)) | `flags[].level` (`OPEN` or `INFORMATIVE`, from the seller's Ownerships out of another Acquisition) | that other Acquisition cancelled; the seller's Ownership created or voided |
| R5 | `GET /depreciation-assets/{id}` ([§59](api/depreciation.md)) | `rate`, `purchaseMethods[].methodStatus` and `causes`; without `?year`, the current year (Europe/Berlin) | the year turns; a referenced Acquisition cancelled or its economic transfer date recorded; a new rule version |
| R6 | `GET /depreciation-assets/{id}/schedule-versions/{versionId}` ([§60](api/depreciation.md)) | `comparison` (live schedule against the stored one, `computedOn` = today, `notRecordedYears`), `reproduction` | any input of the schedule changes; the day changes; a new rule version |
| R7 | `GET /construction-period-interest/{id}` ([§59E](api/depreciation.md)) | `classifications` (from the tax classifications naming the record) | a classification created or superseded (the store locks the record with `version = version`) |
| R8 | `GET /weg-special-assessments/{id}` ([§51A](api/weg.md)) | `paid`, `outstanding`, `payments`, `instalments[].covered` and `overdue`, `status`, `flags`; `asOf` defaults to today | a split naming the assessment written, its Transaction confirmed or reversed; the day changes |
| R9 | `GET /rent-reconciliations/{id}` ([§37.1](api/rent-reconciliation.md)) | `mrePresence` (a live MRE read with `?checkMre=true`, otherwise `null`) | the payment added or removed in MRE; MRE unavailable |

Four of them also send the **same** `ETag` for different bodies of different query variants: R2 and R9 (`checkMre`), R5 (`year`), R8 (`asOf`). A tag taken from one variant gets a `304` on another.

**The reads with a version `ETag` and no such field** (checked the same way): `GET /financial-accounts/{id}`, `/parties/{id}`, `/rental-contract-references/{id}` (`evidenceRecommended` is a pure function of its own row), `/ownerships/{id}`, `/wegs/{id}`, `/weg-memberships/{id}`, `/weg-annual-statements/{id}`, `/weg-economic-plans/{id}`, `/tax-classifications/{id}`, `/transactions/{id}` (every change of its splits or its correction raises its version; migration 0013 freezes it otherwise). `GET /mre-properties/{id}` and `GET /mre-tenants/{id}/lease` carry a hash of exactly the fields they answer (`"mp-…"`, `"ml-…"`), not a version.

**Loans with their remaining debt** (asked for in the decision): `GET /loans/{loanId}` carries no debt figure beyond its own terms (`debtFrom` is computed from the Loan alone); the debt statements, payments and remaining debt (`GET …/remaining-debt`, `…/payments`, `…/balance-statements`, [§41.6](api/financing.md)) are lists or derived reads **without** a version tag, so Express's body hash covers them. Their command answers (`sendStatement`, `loan-debt.ts`) carry a version and a derived `comparison`; they are never `304`, which only `GET` and `HEAD` can get.

### The rule (proposal)

1. **`Cache-Control: no-store` on every answer** of the DE backend: every status, success and error, every route including `OPTIONS`, `HEAD`, the routing answers (`404`, `405`), `/health/live` and `/health/ready`. One middleware, registered first in `createApp` (`api/app.ts`), sets it before any route runs, so an answer that fails early carries it too. The exports keep setting it themselves; the value is the same.
2. **No `304` on any `GET` or `HEAD` under `/api/v1`** (question 1): every such read answers `200` with the full body and its `ETag` (the version tag of §16.1, or Express's tag over the body), whatever `If-None-Match` or `If-Modified-Since` the request sends. One middleware before the routes sets the request's `fresh` to `false` (`Object.defineProperty(req, 'fresh', { value: false })`, question 2), so `res.send` never turns a `200` into a `304`; no route changes. The table R1–R9 stays as the finding that made the rule. The health routes outside `/api/v1` (`/health/live`, `/health/ready`) keep Express's `304`; `GET /api/v1/health` is under `/api/v1` and gives it up.
3. **The `ETag` stays.** No route loses or changes its `ETag` header; `If-Match` reads it as today (§16.1).
4. **A new read** under `/api/v1` needs no entry anywhere: rule 2 covers it, whatever its `ETag` and its fields.

### Edge cases (proposal)

1. **`HEAD`** answers like `GET` without a body: `200`, never `304`, on the reads of rule 2.
2. **`If-None-Match: *`** on such a read: `200` (today `304`).
3. **An error answer** (`4xx`, `5xx`) is never `304` today either (Express checks freshness only for `2xx`); it gains `Cache-Control: no-store`.
4. **A replayed command answer** (`Idempotency-Key`, §15) gains `no-store` too; it is never `304` (only `GET`/`HEAD`).
5. **The cockpit's UI files** (`/cockpit`, served by `cockpit-ui`) are not DE API answers: their own cache rule (`no-store` on `index.html`, `webapps/cockpit/Caddyfile`) stays.

### Effect on existing clients and tests

- **The cockpit:** none. It already sends `cache: 'no-store'` and so no conditional request; its `If-Match` reads the same `ETag`.
- **Other clients:** a client that sent `If-None-Match` now gets `200` with the body where it got `304`; a browser or proxy no longer keeps API answers.
- **`express-behaviour-unchanged.test.ts`:** its golden file gains `cache-control: no-store` on every recorded answer; the conditional GETs on `/health/live` keep their `304`, the four on `/api/v1/health` (under `/api/v1`) that answer `304` today (own tag, `*`, strong form, `HEAD`) change to `200`. That file records the behaviour Express 4 had (VC-X-66) and changes only explicitly: the code PR re-records it and names every changed line.

### Tests the implementation needs

1. Every answer carries `Cache-Control: no-store`, and no `GET` or `HEAD` under `/api/v1` answers `304`: one test over the routes of the api inventory (each route once, with commands rejecting as in `app.test-support.ts`; each `GET` route also with `If-None-Match: *` and with an answering stub that sets an `ETag`), plus a `401`, a `404` of an unknown path, an `OPTIONS` and both health routes (`/health/live` with its own tag still `304`).
2. For each of R1–R9: a `GET` with `If-None-Match` equal to the `ETag` of the previous answer answers `200` with the body and the same `ETag`; the same with `*` and with `HEAD`.
3. The end-to-end case of R1 against the database: read the Loan, create an allocation set that resolves its review, read again with the old `ETag` in `If-None-Match`: `200`, the review gone, the `ETag` unchanged.
4. The same for R2: read the deposit, write a split naming it, read again with the old tag: `200` with the new figures.
5. `If-Match` unchanged: a command with the `ETag` of a read succeeds; with an older one it answers `412 VERSION_CONFLICT` (an existing test, run again).
6. The exports still carry `no-store` and no `ETag`.

### Mutations (each applied alone, each must turn a test red)

1. The `no-store` middleware registered after the routes, or only on `/api/v1` (test 1, the health routes and the early `401`).
2. The `fresh` middleware put on one route only (test 1 over the inventory; tests 2–4 for R1–R9).
3. The `ETag` header removed from a read of the table to "fix" the `304` (test 2 expects the same `ETag`).

### Migration

None.

### Release note

Changed: every answer of the DE API carries `Cache-Control: no-store`, so no browser or proxy keeps personal data from it; reads whose figures change without a new version (Loans with their reviews, deposits with their figures and others, api-design §16.2) never answer `304 Not Modified` any more. The `ETag` stays the version for `If-Match`.

### Open questions (decided below)

1. **Which reads give up `304`?**
   - **Proposal: every `GET` and `HEAD` of `/api/v1`.** With `no-store` no browser or proxy keeps an answer it could revalidate, so a `304` saves nothing in practice. One rule for all leaves nothing to forget: a later read that gains a derived field cannot bring the bug back, and nobody has to keep the table above current. The weak tags Express computes over the body stay (rule 3); only the `304` goes.
   - **Alternative A: only R1–R9** (the decision's minimum). Every other read keeps its `304`. Each new derived field then needs its read added to the list, and a forgotten one brings the bug back unseen; a test can check the list only against the routes it knows.
   - **Alternative B: every read with a version `ETag`** (R1–R9 and the ten without a derived field today). Lists keep their `304` on Express's body hash. A version tag that gains a derived field later is covered, a list is not affected.
2. **How is the `304` suppressed while the `ETag` stays?**
   - **Proposal: the conditional request headers are not read.** A middleware (with rule 1's, before the routes) makes the request unconditional for Express: it sets the request's `fresh` to `false` (`Object.defineProperty(req, 'fresh', { value: false })`), so `res.send` never turns a `200` into a `304`. The `ETag` is set and sent as today; no route changes. Under question 1's alternatives the middleware does this only for the listed routes (A) or only when the route sets a version tag (B: it checks the `ETag` when the answer is sent, before `send`).
   - **Alternative C: drop `If-None-Match` and `If-Modified-Since` from the request headers** in the same middleware. Same effect; but the headers then disappear for every later reader of the request (logs, tests), and it relies on Express reading the headers only at send.
   - **Alternative D: each listed route answers with `res.end` like the exports** (no freshness check, no automatic tag). The version `ETag` is set by hand as today, but every route of the list changes, and a new read must remember it; with question 1's proposal it would be every read.
   - Ruled out by the decision: a tag over the representation; a route without `ETag`.
3. **Where is `no-store` set?**
   - **Proposal: in the backend** (rule 1), for every answer including the health routes. The backend is the only place that sees every answer, also without the proxy (local development, the loopback port of the health routes).
   - **Alternative: in Caddy** (`header /api/v1* Cache-Control no-store`). One line, but a stack without the proxy answers without it, and the backend's tests cannot check it.

### Decided (Entscheidung des Projektinhabers, 2026-12-24)

Questions 1–3 as proposed. The project owner (chat, verbatim):

> **Entscheidung des Projektinhabers, 2026-12-24, zu #587 (VC-X-126, §16.2):**
>
> 1. **Welche Lesepfade geben das `304` auf:** wie vorgeschlagen, **jeder `GET` und `HEAD` unter `/api/v1`**. Begründung: Mit `no-store` hält niemand eine Antwort, die er revalidieren könnte; eine Liste zu pflegen schafft nur eine Stelle zum Vergessen. Die Tabelle R1–R9 bleibt als Befund im Abschnitt stehen, Regel 4 wird damit gegenstandslos und sagt nur noch, dass ein neuer Lesepfad nichts eintragen muss. Die Health-Routen außerhalb von `/api/v1` behalten ihr `304`; die goldene Datei ändert sich dort nur um `cache-control: no-store`.
> 2. **Wie das `304` unterdrückt wird:** wie vorgeschlagen, **eine Middleware vor den Routen setzt `req.fresh` auf `false`** per `Object.defineProperty`. Keine Route ändert sich, der `ETag` bleibt. Alternative C scheidet aus, weil sie die Anfrage für spätere Leser verfälscht; D, weil sie jede Route anfasst. Test dazu: die Middleware wird im selben Test wie Regel 1 über das Inventar geprüft (Mutation 2 dann: die Middleware nur auf eine Route gelegt).
> 3. **Wo `no-store` gesetzt wird:** wie vorgeschlagen, **im Backend**, als erste Middleware in `createApp`, auf jeder Antwort einschließlich Fehlern, `OPTIONS` und beiden Health-Routen. Caddy setzt nichts; ein Stack ohne Proxy antwortet gleich.
>
> Der Caddy-Satz in `betrieb.md` §9.1 ist wie gewünscht. Merge von #587 nach Einarbeitung der drei Antworten und „Gut zum Merge“ der Review-Session; mein Lese-Go dafür gebe ich jetzt mit, sofern sich außer den drei Antworten nichts ändert.
>
> **Code-PR VC-X-126: Go.** Backend-only, klein; er kann zwischen oder parallel zu den Cockpit-PRs laufen. Die goldene Datei `before-vc-x-66.json` wird neu aufgezeichnet, und der PR-Text nennt jede geänderte Zeile.

Recorded in the rules above: rule 2 (every `GET` and `HEAD` under `/api/v1`, the `fresh` middleware; `/health/live` and `/health/ready` outside `/api/v1` keep their `304`), rule 4 (a new read needs no entry), test 1 and mutation 2 (the middleware checked over the inventory), and the golden file (only `cache-control: no-store` on the routes outside `/api/v1`). `GET /api/v1/health` lies under `/api/v1` and so gives up its `304` by question 1; its four conditional lines in the golden file that answer `304` today (`If-None-Match` with its own tag, with `*` and with the strong form of the tag, and `HEAD` with its own tag) change to `200`, and the code pull request names them; the fifth (`If-None-Match: W/"x"`) answers `200` already.

### As implemented (VC-X-126)

1. `services/de-backend/src/api/caching.ts`: `noStore` sets `Cache-Control: no-store`; `createApp` registers it as the app's first layer, before the parsers, the routers and every refusal (question 3). `unconditionalReads` shadows `req.fresh` with `false` (`Object.defineProperty`); it is the first layer of the API router mounted on `/api/v1` (`api.use`), so every `GET` and `HEAD` under `/api/v1` answers `200` with its `ETag`, and no route changed (questions 1 and 2). The request's headers stay as they came.
2. `/health/live` and `/health/ready` keep Express's `304`; `GET /api/v1/health` gives it up.
3. The golden file `express-behaviour-golden/before-vc-x-66.json` was re-recorded (label `4.22.3` kept): every recorded answer gains `cache-control: no-store` (the 450 lines of the sections `paths`, `bodies` and `upload`, and the hashed lines of all 148 route paths, whose hashes therefore all change), and the four conditional requests on `/api/v1/health` that matched its `ETag` (`If-None-Match` with the weak tag, `*`, the strong form, and `HEAD`) answer `200` with the body instead of `304`. Nothing else changed. The route section was compared line by line, with and without the two middlewares, and differs only by the header.
4. Tests: `api/caching.test.ts` (test 1). It walks every route of the inventory with `If-None-Match: *` and checks `no-store` on each, and that no `GET` under `/api/v1` answers `304`. It checks the early answers (a `401` of a refusing verifier, two `404`s, an `OPTIONS`, both health routes, `HEAD`). It checks that the `fresh` middleware is the API router's first layer, mounted on the whole router. A stub with a version `ETag` answers `200` behind the middleware and `304` without it, as a counter-check. And `/api/v1/health` against `/health/live`. Test 2 is one case per read in its route's test file (R1–R5, R7–R9, through `api/conditional-read.test-support.ts`); R6 is in `depreciation-schedule-versions.e2e.test.ts`, against the database, because no route test builds a schedule-version view. Test 3 is in `loan-letting-ended-review.e2e.test.ts`, and test 4 extends test VC-5-03 of `security-deposit.e2e.test.ts`. One deviation: in test 3 the review is not gone after the set but marked resolved (`open: false`, `resolvedBySetId`), as §58V rule 6 keeps it; the answer is `200` with that state and the old `ETag`. Test 5 is the existing `If-Match` tests, run unchanged; test 6 is the existing header test of `api/exports.test.ts`.
5. Mutations, each applied alone from a backup copy:
   - `noStore` after the routes: four tests of `api/caching.test.ts` red.
   - `noStore` only on `/api/v1`: four tests of `api/caching.test.ts` red.
   - `unconditionalReads` only on `GET /api/v1/health`: the layer test red.
   - `unconditionalReads` left out: test 2 red for R1–R9, and tests 3–4 red.
   - Mutation 3 (the `ETag` removed) was not run separately; every case of test 2 asserts the exact `ETag`.

---

<a id="17-audit-context"></a>

**§17. Audit Context** – moved to [`api/audit.md`](api/audit.md#17-audit-context).

---

# 18. Query vs Command Separation

Reads should not change domain state.

Commands should make state changes explicit.

Example:

```text
GET /transactions/{id}
```

must not automatically confirm or classify a Transaction.

---

<a id="19-party-api"></a>
<a id="191-contract-vc-2-01-implemented-migration-0016"></a>

**§19. Party API** – moved to [`api/party.md`](api/party.md#19-party-api).
Also: [§19.1](api/party.md#191-contract-vc-2-01-implemented-migration-0016).

---

<a id="20-party-external-references-vc-2-02"></a>
<a id="201-contract-vc-2-02-implemented-migration-0017"></a>

**§20. Party External References (VC-2-02)** – moved to [`api/party.md`](api/party.md#20-party-external-references-vc-2-02).
Also: [§20.1](api/party.md#201-contract-vc-2-02-implemented-migration-0017).

---

<a id="21-mre-discovery-api"></a>

**§21. MRE Discovery API** – moved to [`api/property-reference.md`](api/property-reference.md#21-mre-discovery-api).

---

<a id="22-property-reference-api"></a>

**§22. Property Reference API** – moved to [`api/property-reference.md`](api/property-reference.md#22-property-reference-api).

---

<a id="23-link-property-command"></a>
<a id="231-contract"></a>
<a id="232-refresh-property-reference-vc-1-02"></a>
<a id="233-read-and-list-propertyreferences-vc-x-25-implemented-issue-160"></a>

**§23. Link Property Command** – moved to [`api/property-reference.md`](api/property-reference.md#23-link-property-command).
Also: [§23.1](api/property-reference.md#231-contract), [§23.2](api/property-reference.md#232-refresh-property-reference-vc-1-02), [§23.3](api/property-reference.md#233-read-and-list-propertyreferences-vc-x-25-implemented-issue-160).

<a id="24-rental-contract-reference-api"></a>

**§24. Rental Contract Reference API** – moved to [`api/rental-contract-reference.md`](api/rental-contract-reference.md#24-rental-contract-reference-api).

---

<a id="25-ownership-api"></a>

**§25. Ownership API** – moved to [`api/ownership.md`](api/ownership.md#25-ownership-api).

---

<a id="26-ownership"></a>
<a id="261-contract-vc-2-03-implemented-migrations-0018-0019"></a>
<a id="262-ownership-change-vc-2-04-implemented"></a>

**§26. Ownership** – moved to [`api/ownership.md`](api/ownership.md#26-ownership).
Also: [§26.1](api/ownership.md#261-contract-vc-2-03-implemented-migrations-0018-0019), [§26.2](api/ownership.md#262-ownership-change-vc-2-04-implemented), [§26.2A](api/ownership.md#262a-a-per-row-acquisition-in-the-ownership-change-vc-x-31-implemented-no-migration) (VC-X-31, implemented).

---

<a id="27-acquisition-api"></a>
<a id="271-contract-vc-2-05-implemented-migration-0020"></a>
<a id="272-costs-and-payments-vc-2-06-implemented-migration-0021"></a>
<a id="273-landbuilding-allocation-vc-2-08-implemented-migration-0023"></a>
<a id="274-owner-level-allocation-vc-2-09-implemented-a-read-no-migration"></a>

**§27. Acquisition API** – moved to [`api/acquisition.md`](api/acquisition.md#27-acquisition-api).
Also: [§27.1](api/acquisition.md#271-contract-vc-2-05-implemented-migration-0020), [§27.2](api/acquisition.md#272-costs-and-payments-vc-2-06-implemented-migration-0021), [§27.3](api/acquisition.md#273-landbuilding-allocation-vc-2-08-implemented-migration-0023), [§27.4](api/acquisition.md#274-owner-level-allocation-vc-2-09-implemented-a-read-no-migration).

<a id="28-acquisition-confirmation"></a>
<a id="281-post-apiv1acquisitionsacquisitionidconfirm-vc-2-07-implemented-migration-0022"></a>
<a id="281a-an-existing-owner-buying-a-further-share-vc-x-30-implemented-migration-0050"></a>

**§28. Acquisition Confirmation** – moved to [`api/acquisition.md`](api/acquisition.md#28-acquisition-confirmation).
Also: [§28.1](api/acquisition.md#281-post-apiv1acquisitionsacquisitionidconfirm-vc-2-07-implemented-migration-0022), [§28.1A](api/acquisition.md#281a-an-existing-owner-buying-a-further-share-vc-x-30-implemented-migration-0050).

---

<a id="29-financialaccount-api"></a>
<a id="291-post-apiv1financial-accounts--contract"></a>
<a id="292-implementation-vc-1-03"></a>
<a id="293-read-and-list-financialaccounts-vc-x-25-implemented-issue-160"></a>

**§29. FinancialAccount API** – moved to [`api/ledger.md`](api/ledger.md#29-financialaccount-api).
Also: [§29.1](api/ledger.md#291-post-apiv1financial-accounts--contract), [§29.2](api/ledger.md#292-implementation-vc-1-03), [§29.3](api/ledger.md#293-read-and-list-financialaccounts-vc-x-25-implemented-issue-160).

---

<a id="30-transaction-api"></a>
<a id="301-implementation-vc-x-21"></a>
<a id="301a-rent-allocation-in-the-list-381-part-2-vc-x-81-implemented-no-migration"></a>

**§30. Transaction API** – moved to [`api/ledger.md`](api/ledger.md#30-transaction-api).
Also: [§30.1](api/ledger.md#301-implementation-vc-x-21), [§30.1A](api/ledger.md#301a-rent-allocation-in-the-list-381-part-2-vc-x-81-implemented-no-migration).

---

<a id="31-create-manual-transaction"></a>
<a id="311-contract"></a>
<a id="312-implementation-vc-1-04"></a>
<a id="313-amend-an-unconfirmed-transaction-vc-x-16"></a>
<a id="314-ignore-and-restore-vc-x-16"></a>

**§31. Create Manual Transaction** – moved to [`api/ledger.md`](api/ledger.md#31-create-manual-transaction).
Also: [§31.1](api/ledger.md#311-contract), [§31.2](api/ledger.md#312-implementation-vc-1-04), [§31.3](api/ledger.md#313-amend-an-unconfirmed-transaction-vc-x-16), [§31.4](api/ledger.md#314-ignore-and-restore-vc-x-16).

---

<a id="32-bank-import-api"></a>
<a id="321-contract"></a>
<a id="321a-implementation-vc-1-05--vc-1-06"></a>
<a id="322-resolve-an-ambiguous-review-item"></a>
<a id="323-list-review-items"></a>
<a id="323a-implementation-vc-1-06a"></a>
<a id="324-adapter-generic-csv-version-1-vc-1-10"></a>
<a id="325-adapter-generic-csv-version-2-vc-1-12-adr-043"></a>
<a id="326-list-the-imports-of-a-realm-369-vc-x-74-implemented"></a>

**§32. Bank Import API** – moved to [`api/ledger.md`](api/ledger.md#32-bank-import-api).
Also: [§32.1](api/ledger.md#321-contract), [§32.1a](api/ledger.md#321a-implementation-vc-1-05--vc-1-06), [§32.2](api/ledger.md#322-resolve-an-ambiguous-review-item), [§32.3](api/ledger.md#323-list-review-items), [§32.3a](api/ledger.md#323a-implementation-vc-1-06a), [§32.4](api/ledger.md#324-adapter-generic-csv-version-1-vc-1-10), [§32.5](api/ledger.md#325-adapter-generic-csv-version-2-vc-1-12-adr-043), [§32.6](api/ledger.md#326-list-the-imports-of-a-realm-369-vc-x-74-implemented).

---

<a id="33-transaction-split-command"></a>
<a id="331-contract"></a>
<a id="332-implementation-vc-1-07"></a>

**§33. Transaction Split Command** – moved to [`api/ledger.md`](api/ledger.md#33-transaction-split-command).
Also: [§33.1](api/ledger.md#331-contract), [§33.2](api/ledger.md#332-implementation-vc-1-07).

---

<a id="34-confirm-transaction"></a>
<a id="341-contract"></a>
<a id="342-implementation-vc-1-08"></a>

**§34. Confirm Transaction** – moved to [`api/ledger.md`](api/ledger.md#34-confirm-transaction).
Also: [§34.1](api/ledger.md#341-contract), [§34.2](api/ledger.md#342-implementation-vc-1-08).

---

<a id="35-correct-transaction"></a>
<a id="351-contract"></a>
<a id="352-request"></a>
<a id="353-the-records"></a>
<a id="354-response-and-errors"></a>
<a id="355-idempotency-and-concurrency"></a>
<a id="356-enforced-by-the-database"></a>
<a id="357-out-of-scope-for-vc-1-11"></a>
<a id="358-implementation-vc-1-11"></a>
<a id="359-reverse-without-a-replacement-vc-x-15"></a>

**§35. Correct Transaction** – moved to [`api/ledger.md`](api/ledger.md#35-correct-transaction).
Also: [§35.1](api/ledger.md#351-contract), [§35.2](api/ledger.md#352-request), [§35.3](api/ledger.md#353-the-records), [§35.4](api/ledger.md#354-response-and-errors), [§35.5](api/ledger.md#355-idempotency-and-concurrency), [§35.6](api/ledger.md#356-enforced-by-the-database), [§35.7](api/ledger.md#357-out-of-scope-for-vc-1-11), [§35.8](api/ledger.md#358-implementation-vc-1-11), [§35.9](api/ledger.md#359-reverse-without-a-replacement-vc-x-15).

---

<a id="36-financial-categories-api"></a>

**§36. Financial Categories API** – moved to [`api/ledger.md`](api/ledger.md#36-financial-categories-api).

---

<a id="37-rent-reconciliation-api"></a>
<a id="371-manual-match-read-list-release-vc-4-01-implemented-migration-0030"></a>
<a id="372-coverage-reads-per-term-and-per-transaction-vc-4-02-implemented"></a>
<a id="373-suggestions-suggest-confirm-reject-vc-4-03-implemented-migration-0031"></a>
<a id="374-write-back-to-mre-vc-4-04-implemented-migration-0032"></a>
<a id="375-removal-from-mre-after-release-vc-4-05-implemented-migration-0033"></a>
<a id="376-rent-split-proposal-and-the-suggest-hint-126-real-data-run-f11-implemented"></a>
<a id="377-choosing-the-tenant-and-the-term-the-realms-tenants-and-a-tenants-terms-364-vc-x-72-implemented"></a>
<a id="378-the-month-overview-every-rent-term-of-a-month-with-its-open-amount-440-vc-x-86-implemented-no-migration"></a>
<a id="379-the-rents-month-view-of-the-cockpit-step-1-of-way-c-read-only-vc-x-94-implemented-no-migration"></a>
<a id="3710-tenants-and-properties-in-the-cockpit-step-2-of-way-c-read-only-with-the-rent-history-vc-x-97-specified-decided-no-migration"></a>
<a id="3711-editing-properties-in-the-cockpit-and-the-property-type-haus-step-3-of-way-c-the-first-write-path-vc-x-98-vc-x-91-specified-decided-no-migration"></a>
<a id="3712-rent-calls-reminders-and-their-pdfs-in-the-cockpit-step-4-of-way-c-read-mostly-sending-behind-a-switch-vc-x-100-specified-decided-no-migration"></a>
<a id="3713-editing-a-tenants-lease-in-the-cockpit-step-5-of-way-c-vc-x-103-implemented-no-migration"></a>

**§37. Rent Reconciliation API** – moved to [`api/rent-reconciliation.md`](api/rent-reconciliation.md#37-rent-reconciliation-api).
Also: [§37.1](api/rent-reconciliation.md#371-manual-match-read-list-release-vc-4-01-implemented-migration-0030), [§37.2](api/rent-reconciliation.md#372-coverage-reads-per-term-and-per-transaction-vc-4-02-implemented), [§37.3](api/rent-reconciliation.md#373-suggestions-suggest-confirm-reject-vc-4-03-implemented-migration-0031), [§37.4](api/rent-reconciliation.md#374-write-back-to-mre-vc-4-04-implemented-migration-0032), [§37.5](api/rent-reconciliation.md#375-removal-from-mre-after-release-vc-4-05-implemented-migration-0033), [§37.6](api/rent-reconciliation.md#376-rent-split-proposal-and-the-suggest-hint-126-real-data-run-f11-implemented), [§37.7](api/rent-reconciliation.md#377-choosing-the-tenant-and-the-term-the-realms-tenants-and-a-tenants-terms-364-vc-x-72-implemented), [§37.8](api/rent-reconciliation.md#378-the-month-overview-every-rent-term-of-a-month-with-its-open-amount-440-vc-x-86-implemented-no-migration), [§37.9](api/rent-reconciliation.md#379-the-rents-month-view-of-the-cockpit-step-1-of-way-c-read-only-vc-x-94-implemented-no-migration), [§37.10](api/rent-reconciliation.md#3710-tenants-and-properties-in-the-cockpit-step-2-of-way-c-read-only-with-the-rent-history-vc-x-97-specified-decided-no-migration), [§37.11](api/rent-reconciliation.md#3711-editing-properties-in-the-cockpit-and-the-property-type-haus-step-3-of-way-c-the-first-write-path-vc-x-98-vc-x-91-specified-decided-no-migration), [§37.12](api/rent-reconciliation.md#3712-rent-calls-reminders-and-their-pdfs-in-the-cockpit-step-4-of-way-c-read-mostly-sending-behind-a-switch-vc-x-100-specified-decided-no-migration), [§37.13](api/rent-reconciliation.md#3713-editing-a-tenants-lease-in-the-cockpit-step-5-of-way-c-vc-x-103-implemented-no-migration), [§37.14](api/rent-reconciliation.md#3714-a-late-rent-and-the-month-in-the-purpose-text-vc-x-136-implemented-migration-0088), [§37.15](api/rent-reconciliation.md#3715-a-returned-rent-the-hint-miete-zurückgebucht-zuordnung-prüfen-vc-x-137-implemented-migration-0089).

---

<a id="38-rent-match-suggestion"></a>

**§38. Rent Match Suggestion** – moved to [`api/rent-reconciliation.md`](api/rent-reconciliation.md#38-rent-match-suggestion).

---

<a id="39-confirm-rent-reconciliation"></a>

**§39. Confirm Rent Reconciliation** – moved to [`api/rent-reconciliation.md`](api/rent-reconciliation.md#39-confirm-rent-reconciliation).

---

<a id="40-mre-rent-write-back"></a>

**§40. MRE Rent Write-Back** – moved to [`api/rent-reconciliation.md`](api/rent-reconciliation.md#40-mre-rent-write-back).

---

<a id="41-loan-api"></a>
<a id="411-contract-vc-3-01-implemented-migration-0024"></a>
<a id="412-loan-terms-vc-3-02-implemented-migration-0025"></a>
<a id="413-loan-allocation-vc-3-03-implemented-migration-0026"></a>
<a id="414-loan-schedule-vc-3-04-implemented"></a>
<a id="415-loan-payments-vc-3-05-implemented-migration-0027"></a>
<a id="416-remaining-debt-payments-and-lender-statements-vc-3-06-implemented-migration-0028"></a>
<a id="417-closing-a-loan-and-refinancing-vc-3-07-implemented-migration-0029"></a>

**§41. Loan API** – moved to [`api/financing.md`](api/financing.md#41-loan-api).
Also: [§41.1](api/financing.md#411-contract-vc-3-01-implemented-migration-0024), [§41.2](api/financing.md#412-loan-terms-vc-3-02-implemented-migration-0025), [§41.3](api/financing.md#413-loan-allocation-vc-3-03-implemented-migration-0026), [§41.4](api/financing.md#414-loan-schedule-vc-3-04-implemented), [§41.5](api/financing.md#415-loan-payments-vc-3-05-implemented-migration-0027), [§41.6](api/financing.md#416-remaining-debt-payments-and-lender-statements-vc-3-06-implemented-migration-0028), [§41.7](api/financing.md#417-closing-a-loan-and-refinancing-vc-3-07-implemented-migration-0029).

<a id="42-create-loan"></a>

**§42. Create Loan** – moved to [`api/financing.md`](api/financing.md#42-create-loan).

---

<a id="43-loan-terms"></a>

**§43. Loan Terms** – moved to [`api/financing.md`](api/financing.md#43-loan-terms).

---

<a id="44-loan-allocation"></a>

**§44. Loan Allocation** – moved to [`api/financing.md`](api/financing.md#44-loan-allocation).

---

<a id="45-loan-schedule-query"></a>

**§45. Loan Schedule Query** – moved to [`api/financing.md`](api/financing.md#45-loan-schedule-query).

---

<a id="46-loan-payment-reconciliation"></a>

**§46. Loan Payment Reconciliation** – moved to [`api/financing.md`](api/financing.md#46-loan-payment-reconciliation).

---

<a id="47-security-deposit-api"></a>
<a id="471-create-read-list-amend-void-vc-5-01-implemented-migration-0037"></a>
<a id="472-securitydepositid-on-splits-vc-5-02-implemented-migration-0038"></a>
<a id="473-derived-amounts-state-and-flags-vc-5-03-implemented"></a>
<a id="474-closing-reopening-and-the-mre-comparison-vc-5-04-implemented"></a>

**§47. Security Deposit API** – moved to [`api/security-deposit.md`](api/security-deposit.md#47-security-deposit-api).
Also: [§47.1](api/security-deposit.md#471-create-read-list-amend-void-vc-5-01-implemented-migration-0037), [§47.2](api/security-deposit.md#472-securitydepositid-on-splits-vc-5-02-implemented-migration-0038), [§47.3](api/security-deposit.md#473-derived-amounts-state-and-flags-vc-5-03-implemented), [§47.4](api/security-deposit.md#474-closing-reopening-and-the-mre-comparison-vc-5-04-implemented).

---

<a id="49-weg-api"></a>
<a id="491-weg-create-read-list-amend-void-vc-6-01-implemented-migration-0040"></a>
<a id="492-weg-membership-vc-6-01-implemented-migration-0040"></a>
<a id="493-weg-splits-name-their-unit-vc-6-02-implemented-migration-0041"></a>
<a id="494-the-category-type-weg_funds-vc-6-02-implemented-migration-0041"></a>
<a id="495-the-wirtschaftsplan-vc-6-02-implemented-migration-0041"></a>
<a id="496-the-hausgeld-split-proposal-vc-6-02-implemented-migration-0041"></a>

**§49. WEG API** – moved to [`api/weg.md`](api/weg.md#49-weg-api).
Also: [§49.1](api/weg.md#491-weg-create-read-list-amend-void-vc-6-01-implemented-migration-0040), [§49.2](api/weg.md#492-weg-membership-vc-6-01-implemented-migration-0040), [§49.3](api/weg.md#493-weg-splits-name-their-unit-vc-6-02-implemented-migration-0041), [§49.4](api/weg.md#494-the-category-type-weg_funds-vc-6-02-implemented-migration-0041), [§49.5](api/weg.md#495-the-wirtschaftsplan-vc-6-02-implemented-migration-0041), [§49.6](api/weg.md#496-the-hausgeld-split-proposal-vc-6-02-implemented-migration-0041).

---

<a id="50-weg-annual-statement-jahresabrechnung-vc-6-03-implemented-migration-0042"></a>

**§50. WEG Annual Statement (Jahresabrechnung) (VC-6-03, implemented: migration 0042)** – moved to [`api/weg.md`](api/weg.md#50-weg-annual-statement-jahresabrechnung-vc-6-03-implemented-migration-0042).

---

<a id="51-weg-statement-ledger-effects-vc-6-04-implemented-migration-0043"></a>

**§51. WEG Statement Ledger Effects (VC-6-04, implemented: migration 0043)** – moved to [`api/weg.md`](api/weg.md#51-weg-statement-ledger-effects-vc-6-04-implemented-migration-0043).

---

<a id="51a-weg-special-assessment-sonderumlage-vc-6-05-implemented-migration-0044"></a>

**§51A. WEG Special Assessment (Sonderumlage) (VC-6-05, implemented: migration 0044)** – moved to [`api/weg.md`](api/weg.md#51a-weg-special-assessment-sonderumlage-vc-6-05-implemented-migration-0044).

---

# 52. Maintenance Project API

### Queries

```text
GET /api/v1/maintenance-projects
GET /api/v1/maintenance-projects/{id}
```

### Commands

```text
POST /api/v1/maintenance-projects
POST /api/v1/maintenance-projects/{id}/link-transaction
POST /api/v1/maintenance-projects/{id}/link-document
POST /api/v1/maintenance-projects/{id}/complete
```

---

# 53. Document API

### Queries

```text
GET /api/v1/documents
GET /api/v1/documents/{id}
```

### Commands

```text
POST /api/v1/documents
POST /api/v1/documents/{id}/links
POST /api/v1/documents/import-mre-reference
```

---

# 54. MRE Document Reference

```text
POST /api/v1/documents/import-mre-reference
```

Request:

```json
{
  "mreRealmId": "...",
  "mreDocumentId": "..."
}
```

Should create metadata reference without duplicating binary content unnecessarily.

---

<a id="55-tax-classification-api-vc-7-01-implemented-migration-0045"></a>

**§55. Tax Classification API (VC-7-01, implemented: migration 0045)** – moved to [`api/taxation.md`](api/taxation.md#55-tax-classification-api-vc-7-01-implemented-migration-0045).

---

<a id="56-create-tax-classification-vc-7-01-implemented-migration-0045"></a>

**§56. Create Tax Classification (VC-7-01, implemented: migration 0045)** – moved to [`api/taxation.md`](api/taxation.md#56-create-tax-classification-vc-7-01-implemented-migration-0045).

---

<a id="57-tax-confirmation-vc-7-01-implemented-migration-0045"></a>

**§57. Tax Confirmation (VC-7-01, implemented: migration 0045)** – moved to [`api/taxation.md`](api/taxation.md#57-tax-confirmation-vc-7-01-implemented-migration-0045).

---

<a id="58-tax-rules-api-vc-7-01-implemented-migration-0045"></a>

**§58. Tax Rules API (VC-7-01, implemented: migration 0045)** – moved to [`api/taxation.md`](api/taxation.md#58-tax-rules-api-vc-7-01-implemented-migration-0045).

---

<a id="58a-tax-year-and-income-vc-7-02-implemented-migration-0046"></a>

**§58A. Tax Year and Income (VC-7-02, implemented: migration 0046)** – moved to [`api/taxation.md`](api/taxation.md#58a-tax-year-and-income-vc-7-02-implemented-migration-0046).

---

<a id="58b-tax-weg-spending-erhaltungsaufwand-and--82b-vc-7-03-implemented-migration-0047"></a>

**§58B. Tax: WEG spending, Erhaltungsaufwand and § 82b (VC-7-03, implemented: migration 0047)** – moved to [`api/taxation.md`](api/taxation.md#58b-tax-weg-spending-erhaltungsaufwand-and--82b-vc-7-03-implemented-migration-0047).

---

<a id="58c-tax-year-view-vc-7-04-implemented-migration-0048"></a>

**§58C. Tax-Year View (VC-7-04, implemented: migration 0048)** – moved to [`api/taxation.md`](api/taxation.md#58c-tax-year-view-vc-7-04-implemented-migration-0048).

---

<a id="58d-loan-interest-in-the-tax-year-view-vc-x-29-implemented"></a>

**§58D. Loan Interest in the Tax-Year View (VC-X-29, implemented)** – moved to [`api/taxation.md`](api/taxation.md#58d-loan-interest-in-the-tax-year-view-vc-x-29-implemented).

---

<a id="58e-acknowledgements-in-the-tax-year-view-vc-x-28-implemented-migration-0060"></a>

**§58E. Acknowledgements in the Tax-Year View (VC-X-28, implemented: migration 0060)** – moved to [`api/taxation.md`](api/taxation.md#58e-acknowledgements-in-the-tax-year-view-vc-x-28-implemented-migration-0060).

---

<a id="58f-no-10-day-shift-without-a-recorded-due-date-vc-x-39-implemented-migration-0057"></a>

**§58F. No 10-Day Shift Without a Recorded Due Date (VC-X-39, implemented: migration 0057)** – moved to [`api/taxation.md`](api/taxation.md#58f-no-10-day-shift-without-a-recorded-due-date-vc-x-39-implemented-migration-0057).

---

<a id="58g-backdated-allocation-sets-in-the-tax-year-view-vc-x-48-spec"></a>

**§58G. Backdated Allocation Sets in the Tax-Year View (VC-X-48, spec)** – moved to [`api/taxation.md`](api/taxation.md#58g-backdated-allocation-sets-in-the-tax-year-view-vc-x-48-spec).

---

<a id="58h-further-silent-inputs-of-the-tax-year-vc-x-49-spec"></a>

**§58H. Further Silent Inputs of the Tax Year (VC-X-49, spec)** – moved to [`api/taxation.md`](api/taxation.md#58h-further-silent-inputs-of-the-tax-year-vc-x-49-spec).

---

<a id="58i-the-deposits-other-movers-reopen-and-new-closing-and-split-corrections-vc-x-50-spec"></a>

**§58I. The Deposit's Other Movers: Reopen and New Closing, and Split Corrections (VC-X-50, spec)** – moved to [`api/taxation.md`](api/taxation.md#58i-the-deposits-other-movers-reopen-and-new-closing-and-split-corrections-vc-x-50-spec).

---

<a id="58j-an-unattributed-deposit-closed-anew-since-its-classification-vc-x-51-implemented-no-migration"></a>

**§58J. An Unattributed Deposit Closed Anew Since Its Classification (VC-X-51, implemented: no migration)** – moved to [`api/taxation.md`](api/taxation.md#58j-an-unattributed-deposit-closed-anew-since-its-classification-vc-x-51-implemented-no-migration).

---

<a id="58k-the-anschaffungsnahe-check-without-economictransferdate-vc-x-34-implemented-migration-0066"></a>

**§58K. The Anschaffungsnahe Check Without `economicTransferDate` (VC-X-34, implemented: migration 0066)** – moved to [`api/taxation.md`](api/taxation.md#58k-the-anschaffungsnahe-check-without-economictransferdate-vc-x-34-implemented-migration-0066).

---

<a id="58l-loan-interest-by-periods-of-use-not-by-the-booking-date-vc-x-40-implemented-migration-0069"></a>

**§58L. Loan Interest by Periods of Use, Not by the Booking Date (VC-X-40, implemented: migration 0069)** – moved to [`api/taxation.md`](api/taxation.md#58l-loan-interest-by-periods-of-use-not-by-the-booking-date-vc-x-40-implemented-migration-0069).

---

<a id="58m-maintenance-paid-from-the-hausgeld-in-the-anschaffungsnahe-check-vc-x-27-implemented-migration-0068-vc-x-56-implemented-migration-0083"></a>

**§58M. Maintenance Paid from the Hausgeld in the Anschaffungsnahe Check (VC-X-27, implemented: migration 0068; VC-X-56 implemented: migration 0083)** – moved to [`api/taxation.md`](api/taxation.md#58m-maintenance-paid-from-the-hausgeld-in-the-anschaffungsnahe-check-vc-x-27-implemented-migration-0068-vc-x-56-implemented-migration-0083).


<a id="58n-recording-the-transfer-of-economic-ownership-vc-x-52-implemented-migration-0067"></a>

**§58N. Recording the Transfer of Economic Ownership (VC-X-52, implemented: migration 0067)** – moved to [`api/acquisition.md`](api/acquisition.md#58n-recording-the-transfer-of-economic-ownership-vc-x-52-implemented-migration-0067).

---

<a id="58o-payment-interval-on-the-loans-terms-vc-x-53-implemented-migration-0070"></a>

**§58O. Payment Interval on the Loan's Terms (VC-X-53, implemented: migration 0070)** – moved to [`api/financing.md`](api/financing.md#58o-payment-interval-on-the-loans-terms-vc-x-53-implemented-migration-0070).

---

<a id="58p-loan-terms-changes-and-closings-as-part-changes-vc-x-54-implemented-migration-0071"></a>

**§58P. Loan Terms Changes and Closings as Part Changes (VC-X-54, implemented: migration 0071)** – moved to [`api/financing.md`](api/financing.md#58p-loan-terms-changes-and-closings-as-part-changes-vc-x-54-implemented-migration-0071).


---

<a id="58q-extending-a-sellers-ownership-up-to-the-economic-transfer-vc-x-55-implemented-migration-0072"></a>

**§58Q. Extending a Seller's Ownership up to the Economic Transfer (VC-X-55, implemented: migration 0072)** – moved to [`api/ownership.md`](api/ownership.md#58q-extending-a-sellers-ownership-up-to-the-economic-transfer-vc-x-55-implemented-migration-0072).

---

<a id="58r-ownerships-from-the-economic-transfer-on-confirm-vc-x-57-implemented-migration-0073"></a>

**§58R. Ownerships from the Economic Transfer on Confirm (VC-X-57, implemented: migration 0073)** – moved to [`api/ownership.md`](api/ownership.md#58r-ownerships-from-the-economic-transfer-on-confirm-vc-x-57-implemented-migration-0073).

---

# 58S. Data Export: the Kassenbuch as CSV and a Property as JSON (VC-X-04, implemented)

**Status:** **implemented** (VC-X-04, no migration, PR #290, not merged; below, "As implemented (VC-X-04)"); specified and decided 2026-11-06. **Open questions 1–13 decided by the owner on 2026-11-06** (chat; "Decided by the owner on 2026-11-06 (chat)" under "Open questions (decided)" at the end of this section): 1 and 4–13 as proposed; 2 and 3, which belong together, differing: the default CSV stays RFC 4180 with `,`, decimal point and no BOM and is written character for character, **without** a formula guard; a second dialect `dialect=excel-de` (`;`, decimal comma, BOM, the same columns) carries the formula guard ("`dialect`" below). The body below is amended accordingly. Implementation after VC-X-12, without a migration (the owner's order: „VC-X-57 zu Ende, VC-X-12 mit 0074, dann VC-X-04 ohne Migration.“). Backlog VC-X-04 (constitution Art. I "Data must always remain exportable"; ADR-030 "Open Data Formats and Exportability"; `technology.md` §35 "Exportability": JSON for structured complete exports, CSV for tabular financial data, stable identifiers kept). Go-live checklist issue #281, item 2. **Migration:** none. **Routes:** two new `GET` routes, nothing else changes. Productive AfA recording stays disabled; nothing here touches it, and no unconfirmed tax assumption reads as released by it (no tax figure is exported).

**What it adds:** `GET /api/v1/exports/transactions.csv` (the Realm's Kassenbuch, §30.1's filters) and `GET /api/v1/property-references/{propertyReferenceId}/export.json` (one PropertyReference with its Ownerships, Acquisitions, Loans, WEG memberships and deposits). The UI guide (`docs/development/ui-guide.md` §3.1 and §6.1) lists both as a P1 function (Entscheidung des Projektinhabers, 2026-11-06).

**Unchanged guarantees:** every existing route, response, filter and error code is unchanged; §30.1's list, its order, its paging and its query plan (VC-X-19) are unchanged. Both exports only read: no write, no AuditRecord, no MRE call, no `Idempotency-Key`. Money is never a float (§86, §31.2; in `dialect=excel-de` the decimal point becomes a comma as a string operation, the digits unchanged), shares stay exact fractions (§87), dates stay `YYYY-MM-DD` and timestamps RFC 3339 (§88), in both CSV dialects. Realm isolation is that of the reads (§9, §30.1, §23.3). No figure, sum or rule is computed anew: every value comes from an existing DTO or from a column the DTO already shows.

**Why a section of its own, after §58R:** VC-X-04 is a cross-cutting backlog item of its own; §58S is the next free letter (verified on main ddeb373 and on every remote branch: §58R is the last §58 letter, no branch adds §58S; §58R itself stays untouched).

### The decided facts (verbatim)

Issue #281, item 2: „`GET /api/v1/exports/transactions.csv` (Kassenbuch, Realm, Filter wie §30.1) und `GET /api/v1/property-references/{id}/export.json` (Objekt mit Ownerships, Anschaffung, Darlehen, Mitgliedschaften, Kaution); Spec-PR, dann Implementierung.“

Entscheidung des Projektinhabers, 2026-11-06: „**P1-Ergänzung im UI-Leitfaden: freigegeben.** In §3.1 eine Zeile „Export | CSV des Kassenbuchs, JSON je Objekt | P1“ und in §6.1 die Zeile „Export | Direkt, sobald VC-X-04 umgesetzt ist | Routen aus der Spec“. Das kann mit dem Spec-PR zum Export gehen.“ … „**Reihenfolge wie von dir genannt:** VC-X-57 zu Ende, parallel der Spec-PR zum Export, danach Backup und Proxy.“

### As the code stands (main ddeb373; paths relative to `services/de-backend/src/`)

- **The list:** `api/transactions.ts:40` (`GET /transactions`) parses `listQuery` (`api/transaction-dto.ts`, `listFields` and `listFilter`) and calls `PostgresTransactionQueryRepository.list` (`infrastructure/postgres/transaction-query-repository.ts:66`), which builds the filter in `filtered`, counts and pages in one `REPEATABLE READ READ ONLY` snapshot, newest booking first. A foreign `financialAccountId` / `propertyReferenceId` filter is an empty page there (the Realm condition in `filtered`). A malformed one never reaches it: `listFields` refuses it first with `400 VALIDATION_ERROR` (`RESOURCE_ID`, `api/validation.ts:7`); the repository's own UUID checks (`:69–70`) only guard other callers.
- **The DTOs:** `toDto` and `toSplitDto` (`api/transaction-dto.ts`) carry every Transaction and split field below; `counterpartyNameRaw` and `counterpartyIbanRaw` are in the DTO (§30.1's "no counterparty fields yet" refers to a filter only). Money is `Money.amount`, a fixed-scale string (`shared/money.ts:160`, `"1250.00"`), at most 18 integer digits (`MAX_INTEGER_DIGITS`).
- **The property reads:** §23.3 (`api/property-references.ts:143`), §26.1 without `asOf` (the full history, `VOID` included), §27.1/§27.2/§27.3, §41.1–§41.3 and §41.6 (`GET /property-references/{id}/loans` leaves `VOID` Loans out), §49.1/§49.2 (`GET /property-references/{id}/weg-memberships`), §47.1/§47.3 (the single read with `cash`), §19.1 (Parties). A deposit has no PropertyReference of its own; §58A's rule derives it ("The deposit's PropertyReference", `infrastructure/postgres/mover-reads.ts:32`).
- **Nothing exports yet:** no route answers anything but JSON; no route streams.

### The rule (decided 2026-11-06)

**Both exports are reads of the caller's Realm in one `REPEATABLE READ READ ONLY` snapshot, built from the existing DTOs and filters, never from new figures. The CSV is by default RFC 4180 in UTF-8, written character for character; on request (`dialect=excel-de`) it is the same columns for a German spreadsheet, with `;`, decimal comma, BOM and the formula guard. The JSON is one document with a format name and version. Neither includes AuditRecords; both include every status, `VOID`, `CANCELLED`, `CORRECTED`, `IGNORED` and reversals marked as such, unless a filter says otherwise.**

### Access, Realm and the 404 rule (both routes)

- **Auth:** behind `requireDeAccess` like every business route (`Authorization: Bearer <MRE token>`, `organizationid: <mreRealmId>`; `mre-integration.md` §47.2). Its answers (`401`, `403`, `503 AUTH_UNAVAILABLE`) are unchanged and JSON (§12). Every role with DE access may export: the exports show nothing the reads do not already show to it (open question 12 for the contact data).
- **Realm:** every row is selected by `mre_realm_id` first; a child row is only reached through a parent of the Realm (composite foreign keys). Another Realm's rows are never read, also not to count them.
- **404 rule:** a **path** id that is unknown or foreign is `404 NOT_FOUND` with `details.propertyReferenceId` (the JSON route; existence is never revealed, §23.3). A **filter** id that is unknown or foreign matches nothing, as in §30.1: the CSV is the header line only, not a `404`. A malformed id is `400 VALIDATION_ERROR` in both places.
- **No MRE call:** both answer from DE's rows (`displayName` and `cachedAddress` are the cached, non-authoritative values of §23.3). A test asserts the fake MRE's call count is unchanged.
- **Headers on success:** `Cache-Control: no-store` (personal data: counterparty names, IBANs, contact data); `Content-Disposition: attachment; filename="…"` (below); `X-Export-Generated-At` (RFC 3339, UTC, milliseconds: the snapshot's start as the server clock reads it); `X-Export-Format` (below). No `ETag`.

### `GET /api/v1/exports/transactions.csv`

- **Query:** exactly §30.1's filters, parsed by the same schema (`listFields` without `page` and `pageSize`): `financialAccountId`, `status`, `provenance`, `reviewable`, `current`, `propertyReferenceId`, `financialCategoryCode`, `bookingDateFrom`, `bookingDateTo` and, since VC-X-81, `rentAllocation` (§30.1A; it filters the rows, the columns are unchanged), with §30.1's meanings, combinations and refusals (`400 INVALID_RANGE` when inverted, `400` for an unknown value). Two parameters of its own: `rows` = `transactions` (default) or `splits` (open question 1, decided as proposed); `dialect` = `rfc4180` (default) or `excel-de` (open questions 2 and 3, decided; "`dialect`" below). `page` and `pageSize` are unknown parameters here (`400`): the export is the whole filtered set. The filter is built by the **same function** as §30.1's list (`filtered`, moved to a module both read), so the two never diverge.
- **What history:** without `status` or `current`, every Transaction of the filter, as §30.1's raw list: `CORRECTED` originals, reversals, replacements and `IGNORED` ones included, each with its `status` and `correctionRole` (open question 5). `current=true` gives the current Transactions of §35.3; summing their `signedAmount` gives the net effect per account and period. Transactions are never deleted, so nothing "voided" is missing. **No AuditRecords** (open question 8): the amendments of an unconfirmed Transaction are not in the file, only its current values; a confirmed one is never changed, only corrected, and the correction chain is in the rows. `include` is an unknown parameter in version 1 (`400`); `?include=audit` is later work ("Later work" below).
- **Rows:** `rows=transactions`: one row per Transaction. `rows=splits`: one row per split, the Transaction's columns repeated on each; a Transaction without splits is one row with empty split columns. Split rows of one Transaction are consecutive, in `position` order.
- **Columns, in this order** (the header names are the DTO's field names, open question 6):

  | # | Column | Value |
  |---|---|---|
  | 1 | `transactionId` | UUID, lower case |
  | 2 | `bookingDate` | `YYYY-MM-DD` |
  | 3 | `valueDate` | `YYYY-MM-DD` or empty |
  | 4 | `financialAccountId` | UUID |
  | 5 | `direction` | `INFLOW` / `OUTFLOW` |
  | 6 | `amount` | the non-negative amount, e.g. `1250.00` |
  | 7 | `signedAmount` | `amount`, with `-` for `OUTFLOW` (`-312.40`); `0.00` never signed |
  | 8 | `currency` | `EUR` |
  | 9 | `status` | as the DTO |
  | 10 | `provenance` | as the DTO |
  | 11 | `description` | text or empty |
  | 12 | `counterpartyNameRaw` | text or empty |
  | 13 | `counterpartyIbanRaw` | text or empty |
  | 14 | `propertyReferenceId` | the Transaction's own, or empty |
  | 15 | `splitCount` | integer ≥ 0 |
  | 16 | `correctionOfTransactionId` | UUID or empty |
  | 17 | `correctionRole` | `REVERSAL` / `REPLACEMENT` or empty |
  | 18 | `reversalTransactionId` | UUID or empty |
  | 19 | `replacementTransactionId` | UUID or empty |
  | 20 | `confirmedAt` | RFC 3339 or empty |
  | 21 | `confirmedBy` | as the DTO (the confirming MRE user's email, §34.2), or empty |
  | 22 | `createdAt` | RFC 3339 |
  | 23 | `version` | integer |

  With `rows=splits` ten more follow: 24 `splitPosition`, 25 `splitAmount`, 26 `signedSplitAmount` (signed by the Transaction's `direction`), 27 `financialCategoryCode`, 28 `splitPropertyReferenceId`, 29 `loanId`, 30 `securityDepositId`, 31 `wegAnnualStatementId`, 32 `wegSpecialAssessmentId`, 33 `splitDescription`; all empty on the row of an unsplit Transaction. `mreRealmId` is not a column (one Realm per file; it is in `X-Export-Realm`). Columns are only ever **added at the end** in a later format version; none is renamed or reordered.
- **Values** (the default dialect `rfc4180`; `excel-de` changes only what "`dialect`" below lists):
  - **Money:** the exact decimal string of `Money.amount`: decimal point, exactly two decimals for EUR, no thousands separator, no currency sign, never rounded, never through a float; up to 18 integer digits as stored. `signedAmount` is a string operation (a `-` prefix), not arithmetic.
  - **Dates and timestamps:** as the DTO (§88): `YYYY-MM-DD`; RFC 3339 in UTC with milliseconds (`2026-10-02T08:15:00.000Z`), never a locale format.
  - **`null`:** an empty field. DE stores no empty strings in these columns (trimmed, empty = `null`, §31.2), so empty is unambiguous.
- **Encoding and escaping, default `dialect=rfc4180` (open questions 2 and 3, decided):**
  - UTF-8, **no BOM**; the first byte is the `t` of `transactionId`.
  - RFC 4180: delimiter `,`, record separator CRLF (also after the last record), a header line always (also for an empty result).
  - A field is enclosed in double quotes exactly when it contains `,`, `"`, CR or LF; a `"` inside is doubled. Other fields are written bare. Line breaks inside a description are kept, inside the quotes.
  - **No formula guard, no other change of any value:** the file is the exact portability file, for machines and for moving the data („Die RFC-Datei bleibt zeichengenau, denn sie ist für Maschinen und für den Umzug der Daten.“; Entscheidung des Projektinhabers, 2026-11-06). Parsed back with an RFC 4180 parser, every field equals its DTO value character for character, also a description starting with `=`, `+`, `-`, `@`, TAB or CR. The spreadsheet risk of such a value (CWE-1236; bank texts and counterparty names come from third parties, `technology.md`: no trust in CSV content) is covered where it arises, in `dialect=excel-de`.
- **`dialect=excel-de`** (open questions 2 (b) and 3 (b), decided): the same file for a person opening it by double-click in a German Excel („Der eine echte Nutzer öffnet die Datei per Doppelklick in einem deutschen Excel“). Everything not listed here is as in the default: the same columns in the same order and with the same header names, the same rows, order, filters, `rows`, streaming, counts, limits and errors.
  - **Encoding:** UTF-8 **with BOM**: the first three bytes are `EF BB BF` (U+FEFF), then the `t` of `transactionId`. The BOM is sent once, before the header line, also for an empty result.
  - **Delimiter `;`**; record separator **CRLF** (also after the last record); a header line always.
  - **Quoting:** a field is enclosed in double quotes exactly when it contains `;`, `"`, CR or LF; a `"` inside is doubled. A `,` alone does not quote a field here (it is no delimiter); other fields are written bare.
  - **Money** (`amount`, `signedAmount`, `splitAmount`, `signedSplitAmount`): the default's exact string with its one `.` replaced by `,` (`1250,00`, `312,40`): exactly two decimals for EUR, **no thousands separator**, no currency sign, never rounded, never through a float or a locale formatter; up to 18 integer digits as stored. A string operation on `Money.amount`, like the sign.
  - **Negative amounts keep the `-`** (`signedAmount` `-312,40`, `signedSplitAmount` likewise), `0,00` never signed: German Excel reads `-312,40` as a negative number, and the sign is the same string prefix as in the default. No parentheses, no trailing minus.
  - **Dates and timestamps stay ISO**, exactly as in the default: `YYYY-MM-DD` (`2026-10-01`) and RFC 3339 in UTC with milliseconds (`2026-10-02T08:15:00.000Z`), never `01.10.2026`. Reason: they stay exact and sortable as text and identical to the JSON and the API; a German Excel recognises `YYYY-MM-DD` as a date on opening; a local `TT.MM.JJJJ` would add a second date format and, for the timestamps, a time zone conversion (Europe/Berlin) that would change the values. The timestamps open as text.
  - **Integers** (`splitCount`, `version`, `splitPosition`) and ids, codes and enum values unchanged.
  - **Formula guard** (CWE-1236, OWASP's CSV injection advice), **only in this dialect** and **only in the four free-text columns** `description`, `counterpartyNameRaw`, `counterpartyIbanRaw` and `splitDescription`: a value whose first character is `=`, `+`, `-`, `@`, TAB or CR gets a leading `'`, then the quoting rule above applies to the guarded value. Ids, codes, dates, amounts and integers are never guarded (a negative `signedAmount` stays `-312,40`). A value already starting with `'` is not changed; the guarded `=x` and a stored `'=x` therefore look the same in this dialect, which is why it is not the portability file (the release note says so).
  - **Headers:** `Content-Type: text/csv; charset=utf-8; header=present` (as the default; the BOM does not change it); `Content-Disposition: attachment; filename="kassenbuch-<YYYY-MM-DD>-excel-de.csv"` (so both files can lie side by side); `X-Export-Format: vermieter-cockpit.transactions-csv; version=1; rows=transactions; dialect=excel-de` (or `rows=splits`). The default's `X-Export-Format` names `dialect=rfc4180`.
  - **An invalid value** (`dialect=excel`, `dialect=EXCEL-DE`, `dialect=` empty, `dialect` given twice) is `400 VALIDATION_ERROR` with `details.fields: [{ "field": "dialect", "code": "INVALID_FORMAT" }]`, as every other enum filter of `listFields` (`z.enum`, `fieldErrors` in `api/validation.ts`), before the count and before the first byte. The values are case-sensitive, as `rows` and §30.1's enums. Since VC-X-117 (§90A) a text outside the list (`excel`, `EXCEL-DE`, empty) is `INVALID_ENUM`, as every other enum filter; `dialect` given twice stays `INVALID_FORMAT` (§58W rule 4).
- **Order (open question 4):** oldest booking first: `bookingDate` ascending, then `createdAt`, then `transactionId`, then split `position`, i.e. §30.1's order reversed, read backwards from the same index `(mre_realm_id, booking_date DESC, created_at DESC, id DESC)`.
- **Streaming and size (open question 11):**
  - The response is **streamed** (`Transfer-Encoding: chunked`), read in keyset batches of 500 Transactions (with their splits, one query each) inside the one snapshot, so memory stays bounded and the file is consistent.
  - **Before the first byte**, the filtered Transactions are counted in the snapshot. Above **100,000**: `409 CONFLICT` with `reason = "EXPORT_TOO_LARGE"`, `details.total` and `details.limit`, as JSON; narrow the filter (e.g. by year). The count goes out as `X-Export-Transaction-Count` (and, with `rows=splits`, `X-Export-Row-Count`), so a client can check it has every row.
  - An error **after** the first byte cannot change the status any more: the server destroys the connection without the closing chunk, so the client sees a broken transfer, never a complete-looking file. Logged as the error line of §93A rule 4, with the request id (VC-X-10; Entscheidung des Projektinhabers, 2026-11-06).
  - A client that disconnects ends the read and the snapshot.
- **Headers:** `Content-Type: text/csv; charset=utf-8; header=present`; `Content-Disposition: attachment; filename="kassenbuch-<YYYY-MM-DD>.csv"` (the UTC date of `X-Export-Generated-At`); `X-Export-Format: vermieter-cockpit.transactions-csv; version=1; rows=transactions; dialect=rfc4180` (or `rows=splits`); `X-Export-Realm: <mreRealmId>`. For `dialect=excel-de` the filename and `X-Export-Format` as "`dialect`" above.

### `GET /api/v1/property-references/{propertyReferenceId}/export.json`

- **Query:** none; any parameter is `400`. Path id as above (`400` malformed, `404` unknown or foreign).
- **Response `200`**, `Content-Type: application/json; charset=utf-8`, `Content-Disposition: attachment; filename="objekt-<propertyReferenceId>-<YYYY-MM-DD>.json"`, `X-Export-Format: vermieter-cockpit.property-export; version=1`. Not streamed: a property's records are few, the document is built in the snapshot and sent whole.
- **Schema (format version 1).** Every element is the **existing single-read DTO** named, field for field, so the export never has a second shape of an entity; `ETag`s are not part of it:

  | Key | Content | Which, and in what order |
  |---|---|---|
  | `exportFormat` | `"vermieter-cockpit.property-export"` | |
  | `exportFormatVersion` | `1` (a JSON integer; it is not an amount) | |
  | `generatedAt` | RFC 3339, as `X-Export-Generated-At` | |
  | `mreRealmId` | the caller's Realm | |
  | `propertyReference` | §23.3's single read | |
  | `ownerships` | §26.1's DTO | every Ownership of P, `VOID` included (as §26.1's history read): `validFrom`, `createdAt`, `ownershipId` |
  | `acquisitions` | §27.1's DTO, plus `costs` (§27.2, `VOID` included), `payments` (§27.2's links, unlinked ones included) and `landBuildingAllocations` (§27.3's history) | every Acquisition of P, `DRAFT`, `CONFIRMED` and `CANCELLED`: `contractDate`, `createdAt`, `acquisitionId` (ascending; §27.1's list is newest first) |
  | `loans` | `{ loan, terms, allocationSets, balanceStatements }`: §41.1's DTO; §41.2's terms history, `VOID` included; §41.3's sets of the Loan, `VOID` included, each with all its entries (other PropertyReferences of the Realm included, since the set is the Loan's fact); §41.6's lender statements, `VOID` included | every Loan any of whose sets, in any status, names P, the Loan in any status (unlike §41.3's per-property list, which leaves `VOID` Loans out): `loanId` |
  | `wegMemberships` | `{ membership, weg }`: §49.2's DTO and §49.1's DTO of its WEG | every membership of P, `VOID` included: `validFrom`, `createdAt`, `membershipId` |
  | `securityDeposits` | §47.1/§47.3's single read with `cash` | every deposit, in any status, whose PropertyReference by §58A's rule is P: `securityDepositId` |
  | `securityDepositsNotAttributed` | `{ securityDepositId, reason, candidates }` | every deposit whose §58A PropertyReference is `null` with `SEVERAL_PROPERTY_REFERENCES` and P among `candidates`; it is listed, not exported, in every candidate's file (open question 9, decided as proposed). A deposit whose §58A PropertyReference is `null` with `NO_RECONCILED_RENT` is in **no** property's file, neither here nor in `securityDeposits`: it appears **only** in the Realm-wide export of VC-X-04 Part 2 (open question 10) |
  | `useStatements` | §58ZA's statement DTO (`GET …/use-statements`), added by VC-X-134 (Entscheidung des Projektinhabers, 2026-12-31; additive, format version 1) | every use statement of P, every year, `VOID` included: `year`, `createdAt`, `statementId` |
  | `parties` | §19.1's DTO, current values | every Party named by a `…PartyId` / `…PartyIds` field above (owners, buyers, sellers, lenders), `INACTIVE` included: `partyId` (open question 12) |

- **Values:** Money as §31 (`{ "amount": "1250.00", "currency": "EUR" }`, a string, never a number); Ownership shares and `acquiredShare` as reduced fractions `"n/d"`; the MEA as printed (§49.2); `cachedSurface` a decimal string (§23.3); dates and timestamps as §88; `null` as `null`. Arrays are always present (empty `[]`). Keys in the order of the table and of each DTO.
- **What history:** every status, as the table says. Derived values only where the named DTO already carries them (§47.3's deposit figures, §27.1's `transferDate`); no other derived read (no schedule, remaining debt, owner allocation, tax-year view, AfA; open question 13). **No AuditRecords** (open question 8; `?include=audit` is later work, below). **Not in format version 1** (open question 10): the Transactions (they are the CSV, `?propertyReferenceId=P`), WEG plans, statements and assessments, RentalContractReferences, rent reconciliations, tax classifications, depreciation assets, Party external references, deposits with `NO_RECONCILED_RENT`; the Realm-wide complete export of VC-X-04 Part 2 carries them.
- **Size:** the records over all collections are counted in the snapshot; above **10,000**: `409 CONFLICT` with `reason = "EXPORT_TOO_LARGE"`, `details.total`, `details.limit`. Far above a private landlord's property.

### Error codes and the api inventory

| Status | Code / reason | When |
|---|---|---|
| `400` | `VALIDATION_ERROR` (`details.fields[]`: `INVALID_FORMAT`, `INVALID_ENUM`, `INVALID_RANGE`, unknown parameter) | as §30.1; `page`, `pageSize` on the CSV; any parameter on the JSON; a bad `rows` or `dialect` value (`INVALID_ENUM` on `rows` / `dialect` since VC-X-117, §90A; given twice `INVALID_FORMAT`); `include` on either route; a malformed path id |
| `401` / `403` / `503` | as `requireDeAccess` | unchanged |
| `404` | `NOT_FOUND`, `details.propertyReferenceId` | JSON route only: unknown or foreign PropertyReference |
| `409` | `CONFLICT`, `reason = "EXPORT_TOO_LARGE"`, `details.total`, `details.limit` | above 100,000 Transactions (CSV) or 10,000 records (JSON); before the first byte |

Every error is JSON (§12), also on the CSV route. **api-inventory** (`docs/development/api-inventory.md`, regenerated by `yarn api:inventory` in the implementation PR, not in this docs-only PR): two lines, `GET /api/v1/exports/transactions.csv` (a new module `exports`) and `GET /api/v1/property-references/:propertyReferenceId/export.json` (module `property-references`); "Routes: 172" becomes 174. Express 4 matches the `.` in both paths literally. The route list of §30 and §22 get a pointer to §58S at implementation. `dialect` adds no route and no inventory line (a query parameter).

### Later work (not version 1)

- **`?include=audit` only with VC-X-24** (open question 8, decided as proposed: „Keine AuditRecords in Version 1; `?include=audit` erst mit VC-X-24.“; Entscheidung des Projektinhabers, 2026-11-06). Until VC-X-24's retention and pseudonymisation are implemented, `include` is an unknown parameter on both routes (`400`). Its shape (e.g. the pseudonymised history as an `auditRecords` array per entity in the JSON) is specified together with VC-X-24, not here.
- **VC-X-04 Part 2: the Realm-wide complete export** (open question 10, decided as proposed; its own backlog row): every entity of the Realm, including what format version 1 leaves out ("What history" of the JSON route) and the deposits with `NO_RECONCILED_RENT`, which no property's file carries (open question 9). Not specified here.

### Example (synthetic)

Realm `6a1b2c3d4e5f60718293a4b5`; account A `0b1c2d3e-0000-4000-8000-000000000001`; PropertyReference P `7e000000-0000-4000-8000-0000000000aa`. Three Transactions, all booked on A:

- **T1** `5d2c0f1e-0000-4000-8000-000000000101`: 2026-10-01, `INFLOW` 1250.00, `BANK_CSV`, `CONFIRMED`, description `Miete Oktober, Whg. 3 "EG links"`, counterparty `Erika Mustermann` / `DE02120300000000202051`; splits 1 `RENT_BASE` 1000.00 on P, 2 `RENT_OPERATING_COST_ADVANCE` 250.00 on P.
- **T2** `…0102`: 2026-10-05, `OUTFLOW` 312.40, `MANUAL`, `CONFIRMED`, description `Hausgeld 10/2026`; split 1 `WEG_NON_RECOVERABLE` 312.40 on P (Hausgeld; P is a unit of WEG W `0e000000-0000-4000-8000-000000000001` with membership `0e000000-0000-4000-8000-000000000011` since 2026-01-01, which a `WEG_*` split needs; Entscheidung des Projektinhabers, 2026-11-06).
- **T3** `…0103`: 2026-10-07, `INFLOW` 50.00, `BANK_CSV`, `UNREVIEWED`, description `=HYPERLINK("http://x.example")`, counterparty `+Test` / `DE89370400440532013000`; no splits.

`GET /api/v1/exports/transactions.csv?financialAccountId=0b1c2d3e-0000-4000-8000-000000000001&bookingDateFrom=2026-10-01&bookingDateTo=2026-10-31` (default `dialect=rfc4180`) answers `200` with `X-Export-Transaction-Count: 3` and (CRLF line ends, no BOM, 1,098 bytes; T3's texts unchanged, no formula guard):

```text
transactionId,bookingDate,valueDate,financialAccountId,direction,amount,signedAmount,currency,status,provenance,description,counterpartyNameRaw,counterpartyIbanRaw,propertyReferenceId,splitCount,correctionOfTransactionId,correctionRole,reversalTransactionId,replacementTransactionId,confirmedAt,confirmedBy,createdAt,version
5d2c0f1e-0000-4000-8000-000000000101,2026-10-01,2026-10-01,0b1c2d3e-0000-4000-8000-000000000001,INFLOW,1250.00,1250.00,EUR,CONFIRMED,BANK_CSV,"Miete Oktober, Whg. 3 ""EG links""",Erika Mustermann,DE02120300000000202051,,2,,,,,2026-10-03T09:00:00.000Z,vermieter@example.org,2026-10-02T08:15:00.000Z,2
5d2c0f1e-0000-4000-8000-000000000102,2026-10-05,,0b1c2d3e-0000-4000-8000-000000000001,OUTFLOW,312.40,-312.40,EUR,CONFIRMED,MANUAL,Hausgeld 10/2026,,,,1,,,,,2026-10-05T10:00:00.000Z,vermieter@example.org,2026-10-05T09:58:00.000Z,2
5d2c0f1e-0000-4000-8000-000000000103,2026-10-07,2026-10-07,0b1c2d3e-0000-4000-8000-000000000001,INFLOW,50.00,50.00,EUR,UNREVIEWED,BANK_CSV,"=HYPERLINK(""http://x.example"")",+Test,DE89370400440532013000,,0,,,,,,,2026-10-08T07:30:00.000Z,1
```

- Σ `signedAmount` = 1250.00 − 312.40 + 50.00 = **987.60**; with `&current=true` T3 drops out (`UNREVIEWED`): **937.60**.
- With `&rows=splits`: `X-Export-Row-Count: 4` (T1 two rows, T2 one, T3 one with empty split columns); T1's rows end `…,1,1000.00,1000.00,RENT_BASE,7e000000-0000-4000-8000-0000000000aa,,,,,` and `…,2,250.00,250.00,RENT_OPERATING_COST_ADVANCE,7e000000-0000-4000-8000-0000000000aa,,,,,`, T2's `…,1,312.40,-312.40,WEG_NON_RECOVERABLE,7e000000-0000-4000-8000-0000000000aa,,,,,`. Σ `signedSplitAmount` = **937.60**, equal to the confirmed Transactions' sum (a confirmed Transaction's splits sum exactly to its amount, §34.2).
- With `&page=2`: `400 VALIDATION_ERROR`, `details.fields: [{ "field": "page", … }]`. With another Realm's account as `financialAccountId`: `200`, the header line only, `X-Export-Transaction-Count: 0`.

The same request with `&dialect=excel-de` answers `200` with the same counts, `Content-Disposition: attachment; filename="kassenbuch-2026-11-06-excel-de.csv"` (for `X-Export-Generated-At` on 2026-11-06), `X-Export-Format: vermieter-cockpit.transactions-csv; version=1; rows=transactions; dialect=excel-de` and these bytes (1,103: the BOM's 3 more and T3's two `'`). The BOM is not printable; it is written here as the escape `\xEF\xBB\xBF`, standing for the three bytes `EF BB BF` (the file begins `EF BB BF 74 72 61`, i.e. BOM, `tra`). Everything else is literal; every line ends with CRLF, also the last; no backslash occurs in the file:

```text
\xEF\xBB\xBFtransactionId;bookingDate;valueDate;financialAccountId;direction;amount;signedAmount;currency;status;provenance;description;counterpartyNameRaw;counterpartyIbanRaw;propertyReferenceId;splitCount;correctionOfTransactionId;correctionRole;reversalTransactionId;replacementTransactionId;confirmedAt;confirmedBy;createdAt;version
5d2c0f1e-0000-4000-8000-000000000101;2026-10-01;2026-10-01;0b1c2d3e-0000-4000-8000-000000000001;INFLOW;1250,00;1250,00;EUR;CONFIRMED;BANK_CSV;"Miete Oktober, Whg. 3 ""EG links""";Erika Mustermann;DE02120300000000202051;;2;;;;;2026-10-03T09:00:00.000Z;vermieter@example.org;2026-10-02T08:15:00.000Z;2
5d2c0f1e-0000-4000-8000-000000000102;2026-10-05;;0b1c2d3e-0000-4000-8000-000000000001;OUTFLOW;312,40;-312,40;EUR;CONFIRMED;MANUAL;Hausgeld 10/2026;;;;1;;;;;2026-10-05T10:00:00.000Z;vermieter@example.org;2026-10-05T09:58:00.000Z;2
5d2c0f1e-0000-4000-8000-000000000103;2026-10-07;2026-10-07;0b1c2d3e-0000-4000-8000-000000000001;INFLOW;50,00;50,00;EUR;UNREVIEWED;BANK_CSV;"'=HYPERLINK(""http://x.example"")";'+Test;DE89370400440532013000;;0;;;;;;;2026-10-08T07:30:00.000Z;1
```

- **What differs from the default, field for field:** `;` for `,`; the decimal comma in `amount` and `signedAmount` (`-312,40` keeps its `-`); T1's description is still quoted, for its `"` (its `,` alone would not quote it here); T3's `description` and `counterpartyNameRaw` carry the guard `'` (`=…`, `+…`); dates, timestamps, ids, `splitCount` and `version` are byte-equal to the default.
- With `&rows=splits&dialect=excel-de`, T1's rows end `…;1;1000,00;1000,00;RENT_BASE;7e000000-0000-4000-8000-0000000000aa;;;;;` and `…;2;250,00;250,00;RENT_OPERATING_COST_ADVANCE;7e000000-0000-4000-8000-0000000000aa;;;;;`, T2's `…;1;312,40;-312,40;WEG_NON_RECOVERABLE;7e000000-0000-4000-8000-0000000000aa;;;;;`.
- With `&dialect=excel`: `400 VALIDATION_ERROR`, `details.fields: [{ "field": "dialect", "code": "INVALID_FORMAT" }]`, as JSON, no BOM.

`GET /api/v1/property-references/7e000000-0000-4000-8000-0000000000aa/export.json` for P with one Ownership recorded as `1/2` by mistake, voided and recorded again as `1/1`, no Acquisition or Loan, the one WEG membership of the CSV example (MEA `125.5/1000`, no administrator), and one deposit of a Tenant whose rent is booked on P and on Q `7e000000-0000-4000-8000-0000000000bb`:

```json
{
  "exportFormat": "vermieter-cockpit.property-export",
  "exportFormatVersion": 1,
  "generatedAt": "2026-11-06T12:00:00.000Z",
  "mreRealmId": "6a1b2c3d4e5f60718293a4b5",
  "propertyReference": {
    "propertyReferenceId": "7e000000-0000-4000-8000-0000000000aa",
    "mreRealmId": "6a1b2c3d4e5f60718293a4b5",
    "mrePropertyId": "6b0000000000000000000001",
    "externalReferenceState": "ACTIVE",
    "displayName": "Musterstraße 1, Whg. 3",
    "cachedAddress": { "street1": "Musterstraße 1", "city": "Berlin" },
    "cachedSurface": "72.5",
    "lastRefreshedAt": "2026-10-01T06:00:00.000Z",
    "lastObservedAt": "2026-10-01T06:00:00.000Z",
    "createdAt": "2026-09-30T18:00:00.000Z",
    "version": 1
  },
  "ownerships": [
    {
      "ownershipId": "0a000000-0000-4000-8000-000000000001",
      "mreRealmId": "6a1b2c3d4e5f60718293a4b5",
      "propertyReferenceId": "7e000000-0000-4000-8000-0000000000aa",
      "ownerPartyId": "0c000000-0000-4000-8000-000000000001",
      "share": "1/2",
      "validFrom": "2026-01-01",
      "validUntil": null,
      "status": "VOID",
      "voidedAt": "2026-09-30T18:05:00.000Z",
      "voidReason": "1/2 statt 1/1 erfasst",
      "acquisitionId": null,
      "sourceReferences": [],
      "notes": null,
      "createdAt": "2026-09-30T18:01:00.000Z",
      "version": 2
    },
    {
      "ownershipId": "0a000000-0000-4000-8000-000000000002",
      "mreRealmId": "6a1b2c3d4e5f60718293a4b5",
      "propertyReferenceId": "7e000000-0000-4000-8000-0000000000aa",
      "ownerPartyId": "0c000000-0000-4000-8000-000000000001",
      "share": "1/1",
      "validFrom": "2026-01-01",
      "validUntil": null,
      "status": "VALID",
      "voidedAt": null,
      "voidReason": null,
      "acquisitionId": null,
      "sourceReferences": ["Grundbuch von Mitte Blatt 1234, Abt. I Nr. 2"],
      "notes": null,
      "createdAt": "2026-09-30T18:06:00.000Z",
      "version": 1
    }
  ],
  "acquisitions": [],
  "loans": [],
  "wegMemberships": [
    {
      "membership": {
        "membershipId": "0e000000-0000-4000-8000-000000000011",
        "mreRealmId": "6a1b2c3d4e5f60718293a4b5",
        "wegId": "0e000000-0000-4000-8000-000000000001",
        "propertyReferenceId": "7e000000-0000-4000-8000-0000000000aa",
        "miteigentumsanteil": "125.5/1000",
        "validFrom": "2026-01-01",
        "validUntil": null,
        "status": "ACTIVE",
        "voidedAt": null,
        "voidReason": null,
        "sourceReferences": [],
        "notes": null,
        "createdAt": "2026-09-30T18:10:00.000Z",
        "version": 1
      },
      "weg": {
        "wegId": "0e000000-0000-4000-8000-000000000001",
        "mreRealmId": "6a1b2c3d4e5f60718293a4b5",
        "status": "ACTIVE",
        "displayName": "WEG Musterstraße 1",
        "administratorPartyId": null,
        "financialYearStartMonth": 1,
        "notes": null,
        "voidedAt": null,
        "voidReason": null,
        "createdAt": "2026-09-30T18:08:00.000Z",
        "version": 1
      }
    }
  ],
  "securityDeposits": [],
  "securityDepositsNotAttributed": [
    {
      "securityDepositId": "0d000000-0000-4000-8000-000000000001",
      "reason": "SEVERAL_PROPERTY_REFERENCES",
      "candidates": ["7e000000-0000-4000-8000-0000000000aa", "7e000000-0000-4000-8000-0000000000bb"]
    }
  ],
  "parties": [
    {
      "partyId": "0c000000-0000-4000-8000-000000000001",
      "mreRealmId": "6a1b2c3d4e5f60718293a4b5",
      "partyType": "PERSON",
      "displayName": "Max Mustermann",
      "firstName": "Max",
      "lastName": "Mustermann",
      "email": null,
      "phone": null,
      "status": "ACTIVE",
      "deactivatedAt": null,
      "deactivationReason": null,
      "createdAt": "2026-09-30T17:55:00.000Z",
      "version": 1
    }
  ]
}
```

The same request with `?asOf=2026-10-01` is `400`; for Realm B's caller it is `404 NOT_FOUND` with `details.propertyReferenceId`. Q's export lists the same deposit in its `securityDepositsNotAttributed`.

### Tests the implementation needs

- **Route tests** (`api/exports.test.ts`): every §30.1 filter on the CSV, alone and combined (the same cases as §30.1's list tests, one table), `rows=splits`, `page`/`pageSize`/an unknown parameter/`rows=all` → `400`, `INVALID_RANGE`, the headers (`Content-Type`, `Content-Disposition`, `Cache-Control`, `X-Export-*`), an empty result (header line, CRLF, count 0); the JSON route's `400`/`404`; `EXPORT_TOO_LARGE` with the limits injected small.
- **The CSV's bytes, default `rfc4180`** (a golden file of the example above, compared byte for byte, 1,098 bytes): no BOM; CRLF after every record; quoting of `,`, `"`, CR, LF; **no formula guard**: T3's `=HYPERLINK(…)` and `+Test` written unchanged, and a value starting with each of `=`, `+`, `-`, `@`, TAB, CR in each of the four text columns parsed back unchanged; umlauts as UTF-8; `0.00` unsigned; the largest amount §31.2 accepts (18 integer digits) exact; a parse back with an RFC 4180 parser gives every DTO value character for character.
- **The CSV's bytes, `dialect=excel-de`** (a second golden file, the excel-de example above, 1,103 bytes): the first three bytes `EF BB BF`, then `transactionId`, the BOM exactly once (also on an empty result: BOM, header, CRLF); `;` between fields and `,` nowhere as a delimiter; CRLF after every record; quoting on `;`, `"`, CR, LF, and **not** on a lone `,`; decimal comma in all four money columns, no `.` in any of them, no thousands separator (`1250,00`, the 18-digit amount exact with its `,`); `-312,40` with its `-`, `0,00` unsigned; the same column count, header names and order as the default (header split on `;` equals the default's split on `,`); dates and timestamps byte-equal to the default's; the formula guard on each of `=`, `+`, `-`, `@`, TAB, CR in each of the four text columns, on none of the other columns (a negative `signedAmount`, an id, a code untouched), and not on a value starting with `'`; a guarded value containing `;` or `"` quoted after guarding (`"'=A;B"`); a parse back with `;` as delimiter, the guard `'` stripped and the `,` read as the decimal point gives every DTO value. `dialect=rfc4180` given explicitly equals the default byte for byte.
- **`dialect` refused:** `excel`, `EXCEL-DE`, empty, twice → `400 VALIDATION_ERROR` with `field: "dialect"`, `code: "INVALID_FORMAT"`, as JSON without BOM, before any count; `include=audit` → `400` on both routes. (Since VC-X-117, §90A: `excel`, `EXCEL-DE` and empty are `INVALID_ENUM`, twice stays `INVALID_FORMAT`; `api/exports.test.ts`.)
- **Headers per dialect:** `Content-Disposition` `kassenbuch-<date>.csv` / `kassenbuch-<date>-excel-de.csv`; `X-Export-Format` with `dialect=rfc4180` / `dialect=excel-de`; `Content-Type` the same.
- **History and sums:** a corrected Transaction (original `CORRECTED`, reversal, replacement) and an `IGNORED` one are rows of the raw export and not of `current=true`; Σ `signedAmount` of `current=true` equals §35.3's net effect from the list API for the same filter; Σ `signedSplitAmount` per `financialCategoryCode` equals the splits' sums read through `GET /transactions/{id}`; the money sums of the Realm are unchanged by the export (it writes nothing: row counts and `version`s of every table before and after).
- **Order and streaming:** more than one batch (e.g. 1,201 Transactions with batch size 500): the order is complete and stable across batch edges with equal `bookingDate` and `createdAt`; a write committed during the stream is not in the file (snapshot); `X-Export-Transaction-Count` equals the rows; a failure injected after the first batch ends the response without the closing chunk. The same batch test with `dialect=excel-de`: the BOM exactly once, at the start, no `;`/`,` mix at a batch edge.
- **JSON:** the example above as a golden document; each collection with a `VOID` / `CANCELLED` member; a Loan whose only set naming P is `VOID`, and a `VOID` Loan; a set with P and another PropertyReference; an Acquisition with a voided cost and an unlinked payment; a membership and its WEG; a deposit attributed to P (with `cash`), one with `SEVERAL_PROPERTY_REFERENCES` (in both candidates' files), one with `NO_RECONCILED_RENT` (in no property's file, neither in `securityDeposits` nor in `securityDepositsNotAttributed`; it is Part 2's); `parties` once each, `INACTIVE` included; every element deep-equal to the single-read route's body.
- **Realm isolation** (both routes): Realm B's Transactions, Ownerships, Acquisitions, Loans, memberships, deposits and Parties never appear in A's files; B's PropertyReference id → `404`; B's account as filter → header only; a Realm-A Loan set cannot name a Realm-B property (existing foreign keys) — asserted via the export, not assumed.
- **No MRE call** for either route (fake MRE call count unchanged). **No AuditRecord** written (count before and after).
- **Inventory:** `route-inventory.test.ts` with the two lines; `yarn api:inventory:check`.

### Mutations (each applied alone, restored byte for byte)

| Mutation | Turns red |
|---|---|
| the Realm condition dropped from the CSV's `filtered` | the Realm isolation test (B's Transactions in A's file) |
| the CSV builds its own filter instead of `filtered` and drops `current` | the filter table, `current=true` |
| `page`/`pageSize` accepted on the CSV | the `400` test |
| order `DESC` (as §30.1) | the golden file, the batch-edge test |
| keyset without `transactionId` as the last key | the batch-edge test with equal dates and timestamps |
| a BOM written in `rfc4180` | the default golden file's first bytes |
| `\n` instead of CRLF | both golden files |
| `"` not doubled inside a quoted field | both golden files, the parse-back tests |
| the formula guard applied in `rfc4180` | the default golden file (T3), the default's no-guard tests (parse back unchanged) |
| the formula guard missing in `excel-de` | the excel-de golden file (T3), the excel-de guard tests |
| the formula guard applied to `signedAmount` (or any non-text column) in `excel-de` | the negative-amount test (`'-312,40`) |
| the formula guard in `excel-de` on only some of the four text columns (e.g. not `splitDescription`) | the guard test per column |
| the BOM missing in `excel-de` | the excel-de golden file's first bytes, the empty-result test |
| the BOM written once per batch in `excel-de` | the more-than-one-batch test in `excel-de` (BOM exactly once) |
| the decimal point kept in `excel-de` | the excel-de golden file (`1250.00`), the money-column test |
| the decimal comma through `Number(…).toLocaleString('de-DE')` | the 18-digit test, `1250,00` (`1.250`), the no-thousands-separator test |
| `,` as delimiter in `excel-de` | the excel-de golden file, the header-split test |
| `;` as delimiter in `rfc4180` (the dialect ignored) | the default golden file |
| quoting on `,` instead of `;` in `excel-de` | the excel-de golden file (a lone `,` quoted), the `"'=A;B"` test |
| dates formatted `TT.MM.JJJJ` in `excel-de` | the excel-de golden file, the dates-byte-equal test |
| an unknown `dialect` value falls back to the default | the `dialect` refused test (`200` instead of `400`) |
| `signedAmount` computed as `Number(amount) * -1` | the 18-digit test, `0.00` unsigned, `312.40` (`-312.4`) |
| the count check removed or after the first byte | `EXPORT_TOO_LARGE` (status `200` instead of `409`) |
| two snapshots instead of one (count outside the stream's transaction) | the write-during-stream test |
| `VOID` Ownerships filtered out | the JSON golden document |
| Loans by `VALID` sets only (§41.3's rule) | the Loan with only a `VOID` set naming P |
| `VOID` Loans left out | the `VOID` Loan test |
| deposits by a `CONFIRMED` reconciliation on P without §58A's "exactly one" | the `SEVERAL_PROPERTY_REFERENCES` deposit in `securityDeposits` |
| `securityDepositsNotAttributed` dropped | the two candidates' files |
| `parties` missing the lender | the Loan test |
| the PropertyReference read without the Realm | B's id → `404` |
| a refresh (MRE call) instead of the cached row | the fake MRE call count |

### Release note

*New: two exports in open formats (constitution Art. I, ADR-030). `GET /api/v1/exports/transactions.csv` returns the Kassenbuch of the Realm as CSV (RFC 4180, UTF-8 without BOM, comma, decimal point, `YYYY-MM-DD`), with the filters of `GET /transactions` and one row per Transaction or, with `rows=splits`, per split; corrected, reversed and ignored Transactions are included unless `current=true` is given. By default every value is written exactly as stored, character for character, so the file can be read back without loss; it is meant for programs and for moving the data. For opening by double-click in a German Excel, `dialect=excel-de` gives the same columns with semicolons, decimal comma (`1250,00`, no thousands separator), a UTF-8 BOM and ISO dates; there, text in the four free-text columns starting with `=`, `+`, `-`, `@`, a tab or a line break is prefixed with `'` so that a spreadsheet does not run it as a formula (such a value then reads the same as one stored with a leading `'`). `GET /api/v1/property-references/{id}/export.json` returns one property with its Ownerships, Acquisitions, Loans, WEG memberships, deposits and the Parties they name, voided records included and marked. Neither contains the change history (AuditRecords). Exports above 100,000 Transactions or 10,000 records answer `409 EXPORT_TOO_LARGE`; narrow the filter. An export broken off after its first byte is logged without a request ID until structured logging (VC-X-10) adds one.* (Since VC-X-10 it is logged with its request id, §93A rule 4.)

### Open questions (decided)

1. **One row per Transaction or per split.** **Proposal:** `rows=transactions` by default (Σ `signedAmount` is the cash, no double counting), `rows=splits` on request (Σ `signedSplitAmount` per category and property; the Transaction columns repeated). **Alternatives:** (a) only per split (one format, but summing `signedAmount` counts a split Transaction several times); (b) only per Transaction with the categories joined in one column (`RENT_BASE:1000.00;…`), not summable in a spreadsheet; (c) two files in a ZIP (not an open plain format any more). **Decided (as proposed; Frage 1):** `rows=transactions` by default, `rows=splits` on request.
2. **Delimiter, decimal mark, BOM.** **Proposal:** RFC 4180 with `,` and decimal point, UTF-8 **without** BOM: exact, machine-readable, the same digits as the API; German Excel opens it through "Daten → Aus Text/CSV" (LibreOffice asks anyway). **Alternatives:** (a) the same with a BOM (Excel recognises UTF-8 on double-click, but still splits on `;` in a German locale, and some tools read the BOM as part of the first header); (b) a second dialect `dialect=excel-de`: `;`, decimal comma (`1250,00`, still exact, no thousands separator), BOM, same columns; (c) `;` and decimal comma as the only format (convenient in German Excel, not RFC 4180). **Decided, the proposal plus alternative (b) (Frage 2):** the default stays RFC 4180 with `,`, decimal point and no BOM, as the exact portability file; in addition `dialect=excel-de` with `;`, decimal comma without thousands separator, BOM and the same columns ("`dialect`" in the CSV route above). Alternatives (a) and (c) not taken.
3. **The formula guard.** **Proposal:** a leading `'` in the four free-text columns when the value starts with `=`, `+`, `-`, `@`, TAB or CR (OWASP's CSV injection advice; counterparty names are chosen by whoever sends money). Documented, so a re-import strips it; the value `'=x` and the guarded `=x` then look the same, which the release note says. **Alternatives:** (a) no change of any value (exact round trip, the risk left to the spreadsheet's warnings); (b) the guard only in `dialect=excel-de` (question 2 (b)). **Decided, alternative (b) (Frage 3):** the formula guard only in `dialect=excel-de`; the default (`rfc4180`) changes no value (alternative (a)'s exact round trip for the default). The proposal, a guard in every file, is not taken.
4. **Order.** **Proposal:** oldest first (a Kassenbuch reads forward; a running balance can be added in the spreadsheet). **Alternative:** §30.1's newest first (one order everywhere). **Decided (as proposed; Frage 4):** oldest first.
5. **Default scope of the CSV.** **Proposal:** the raw set, as §30.1 without filters (nothing is dropped from an export by default; `status` and `correctionRole` say what each row is); `current=true` for the net Kassenbuch. **Alternative:** `current=true` by default and `current=false` for the raw set (the file sums to the cash, but deviates from §30.1's meaning of an absent filter). **Decided (as proposed; Frage 5):** the raw set as §30.1 without filters; `current=true` for the net Kassenbuch.
6. **Column names.** **Proposal:** the DTO's English field names (stable, the same as the API and the JSON). **Alternatives:** German headers (`Buchungsdatum`, `Betrag`, …) for the reader in a spreadsheet; or English names with readable extra columns (`financialAccountName`, `financialCategoryName`, property `displayName`), which are values of other records, cached or translated, and change over time. **Decided (as proposed; Frage 6):** the DTO's English field names; no resolved names.
7. **Voided and cancelled records in the JSON.** **Proposal:** included, marked by `status` (a recording error and its correction are part of the record, as §26.1's history read shows them). **Alternative:** only the records that count (`VALID`/`ACTIVE`/not `CANCELLED`), smaller but not complete. **Decided (as proposed; Frage 7):** voided and cancelled records included, marked by `status`.
8. **AuditRecords.** **Proposal:** in neither export in version 1: their retention and pseudonymisation (VC-X-24, decided 2026-11-06, not implemented) must hold in an export too, and no audit read exists yet (ui-guide §6.1, decision of 30.10.2026). **Alternatives:** (a) `?include=audit` once VC-X-24 is implemented, the pseudonymised history in an `auditRecords` array per entity; (b) a Realm-wide audit export of its own (`GET /exports/audit-records.jsonl`) with VC-X-24. **Decided (as proposed; Frage 8):** no AuditRecords in version 1; `?include=audit` only with VC-X-24 ("Later work" above).
9. **Deposits of the property.** **Proposal:** §58A's rule (the one PropertyReference on which the Tenant's confirmed rent is booked); a deposit with several candidates is listed by id in `securityDepositsNotAttributed` of each candidate; one without reconciled rent is in no property's file and comes with the Realm-wide export (question 10). **Alternatives:** (a) the deposit exported in full in every candidate's file (duplicated, reads as attributed); (b) a `propertyReferenceId` on the deposit (a migration and a decision of its own; §58A names it as a later option); (c) asking MRE for the Tenant's property (an MRE call, not reproducible from DE's data). **Decided (as proposed; Frage 9):** §58A's rule; several candidates as an id list; a deposit without reconciled rent only in the Realm-wide export of question 10 (VC-X-04 Part 2).
10. **Scope of version 1.** **Proposal:** what issue #281 names, nothing more; a Realm-wide complete export (all entities as JSON Lines, Transactions as this CSV) as **VC-X-04 Part 2**, a backlog line of its own, to meet Art. I's "migrate away" in full. **Alternatives:** (a) the property file grows now (WEG plans, statements and assessments of each membership; RentalContractReferences and reconciliations of the Tenants; tax classifications and depreciation assets of P); (b) no Part 2 until a migration target exists. **Decided (as proposed; Frage 10):** the scope of issue #281; the Realm-wide complete export as VC-X-04 Part 2, its own backlog row created now.
11. **Limits and streaming.** **Proposal:** CSV streamed in one snapshot with a cap of 100,000 Transactions (a private landlord books a few thousand a year), JSON whole with a cap of 10,000 records, both `409 EXPORT_TOO_LARGE` before the first byte. **Alternatives:** (a) no cap (an export of everything may hold a snapshot for long); (b) an asynchronous export job with a download link (API-OPEN-005, more machinery than needed now); (c) the CSV built in memory with `Content-Length` (simpler, but memory grows with the file). **Decided (as proposed; Frage 11):** CSV streamed in one snapshot up to 100,000 Transactions, JSON up to 10,000 records, `409 EXPORT_TOO_LARGE` before the first byte.
12. **Parties and contact data in the JSON.** **Proposal:** the Parties named by the exported records, with §19.1's fields (names, `email`, `phone`): the file is then readable without the API, and it is the caller's own Realm data, shown by `GET /parties/{id}` to the same roles. **Alternatives:** (a) ids only (smaller, no contact data in a file that may be passed on); (b) names only, without `email` and `phone`. **Decided (as proposed; Frage 12):** the Parties with §19.1's fields.
13. **Derived values.** **Proposal:** only those the single-read DTOs already carry (deposit figures and state, `transferDate`), so every element equals its single read; no schedule, remaining debt, owner allocation, tax or AfA figure. **Alternatives:** (a) stored facts only, the deposit's derived figures removed (the element then differs from its read); (b) the derived reads added (`schedule`, `remainingDebt`), which are computed by rules and versions that would have to be named in the file (`docs/product/reports.md` §3). **Decided (as proposed; Frage 13):** only the derived values the single reads already carry; no schedule, remaining debt, tax or AfA figure.

**Decided by the owner on 2026-11-06 (chat)** (verbatim, without the owner's first line about where the questions came from; cited as „Entscheidung des Projektinhabers, 2026-11-06“; the bullets 1–13 answer open questions 1–13 above):

„Alle 13 beantwortet. Abweichungen bei 2 und 3, die zusammengehören.

- **1: wie vorgeschlagen.** `rows=transactions` als Standard, `rows=splits` auf Anfrage.
- **2: wie vorgeschlagen, plus Alternative (b).** Standard RFC 4180 mit `,`, Dezimalpunkt, ohne BOM, als exakte Portabilitätsdatei. Zusätzlich `dialect=excel-de` mit `;`, Dezimalkomma ohne Tausendertrenner, BOM, gleiche Spalten. Grund: Der eine echte Nutzer öffnet die Datei per Doppelklick in einem deutschen Excel; das sind wenige Zeilen Code, und die exakte Datei bleibt der Standard.
- **3: Alternative (b), Formel-Schutz nur in `dialect=excel-de`.** Die RFC-Datei bleibt zeichengenau, denn sie ist für Maschinen und für den Umzug der Daten. Der Excel-Dialekt ist für Menschen am Tabellenprogramm, dort gehört der Schutz hin. So bleibt der Round-Trip exakt, und das Risiko ist da abgedeckt, wo es entsteht.
- **4: wie vorgeschlagen.** Älteste zuerst.
- **5: wie vorgeschlagen.** Rohmenge wie §30.1 ohne Filter, `current=true` für das Netto-Kassenbuch.
- **6: wie vorgeschlagen.** Englische DTO-Feldnamen, stabil wie API und JSON. Keine aufgelösten Namen, die sich ändern.
- **7: wie vorgeschlagen.** Voided und Cancelled enthalten, über `status` erkennbar.
- **8: wie vorgeschlagen.** Keine AuditRecords in Version 1; `?include=audit` erst mit VC-X-24.
- **9: wie vorgeschlagen.** Kautionen nach §58A; mehrere Kandidaten als ID-Liste, ohne abgeglichene Miete nur im Realm-Export aus Frage 10.
- **10: wie vorgeschlagen.** Umfang wie #281; Realm-weiter Vollexport als VC-X-04 Teil 2, eigene Backlog-Zeile jetzt anlegen.
- **11: wie vorgeschlagen.** CSV gestreamt in einem Snapshot bis 100.000 Transaktionen, JSON bis 10.000 Datensätze, `409 EXPORT_TOO_LARGE` vor dem ersten Byte.
- **12: wie vorgeschlagen.** Parteien mit §19.1-Feldern; es sind die eigenen Realm-Daten, die dieselben Rollen auch einzeln lesen.
- **13: wie vorgeschlagen.** Nur die abgeleiteten Werte, die die Einzel-Reads schon tragen; kein Plan, keine Restschuld, keine Steuer- oder AfA-Zahl.

Reihenfolge bleibt: VC-X-57 zu Ende, VC-X-12 mit 0074, dann VC-X-04 ohne Migration.“

**Still open (owner):** none. Questions 1–13 are decided (2026-11-06, above): 1 and 4–13 as proposed; 2 the proposal plus alternative (b) (`dialect=excel-de`), 3 alternative (b) (the formula guard only in `dialect=excel-de`), amended in the body above. The details of `dialect=excel-de` the decision does not name (ISO dates and timestamps, the `-` of negative amounts, CRLF, the quoting set, `INVALID_FORMAT` for a bad value, the filename) are this section's reading, stated in "`dialect`" above. **Follow-up backlog row the decisions create:** **VC-X-04 Part 2** (the Realm-wide complete export, including the deposits without reconciled rent). Implemented after VC-X-12, without a migration ("As implemented (VC-X-04)" below).

### As implemented (VC-X-04)

Implemented as specified and decided (open questions 1–13, Entscheidung des Projektinhabers, 2026-11-06), **without a migration** (main c8ddbe0, after VC-X-12's 0074). Paths relative to `services/de-backend/src/`.

**What was built:**

1. **One filter for list and export** (`infrastructure/postgres/transaction-reads.ts`): `filtered` (moved out of `transaction-query-repository.ts`, unchanged; the Realm condition first), `matchesNothing` (no status left, a malformed id filter) and `splitsOf` (the splits of many Transactions in `position` order, also used by `GET /transactions/{id}`). §30.1's list, order, paging and query plan are unchanged (`transaction-query-plan.test.ts` green).
2. **The Kassenbuch read** (`infrastructure/postgres/transaction-export-repository.ts`, `PostgresTransactionExport`, port `TransactionExportQueries` in `domains/ledger/transaction-query.ts`): one `REPEATABLE READ READ ONLY` transaction; the clock read right after its first statement (`X-Export-Generated-At`); the count (and with `rows=splits` the row count, one per split or one for an unsplit Transaction) first; then keyset batches of 500 ids, oldest first (`booking_date`, `created_at`, `id` ascending; the cursor is the row comparison against the last id's own key, read back in SQL, so it is exact to the microsecond), each batch's DTO rows and splits by one query each. A throw of the sink ends the read and rolls the snapshot back.
3. **The use cases** (`application/exports.ts`): `exportTransactions` (the limit 100,000 checked on the head, before the sink's head: `ExportTooLargeError`), `exportProperty` (below); `PROPERTY_EXPORT_LIMIT`, `TRANSACTION_EXPORT_LIMIT` and the batch size injectable for tests.
4. **The CSV** (`api/transaction-csv.ts`): the 23 (+ 10) columns of the table above, every value from `toDto` / `toSplitDto`; `signedAmount` / `signedSplitAmount` a `-` prefix (zero never signed); the two dialects as decided: `rfc4180` (`,`, no BOM, quoted exactly on `,` `"` CR LF, no guard) and `excel-de` (BOM once, `;`, quoted exactly on `;` `"` CR LF, `.` → `,` in the four money columns as a string operation, the formula guard `'` before `=` `+` `-` `@` TAB CR in `description`, `counterpartyNameRaw`, `counterpartyIbanRaw` and `splitDescription` only, then quoting; a value already starting with `'` unchanged; dates, timestamps, ids, codes and integers as the default). CRLF after every record.
5. **The routes** (`api/exports.ts`, module `exports`, mounted after the other routers; `ExportCommands` in `AppCommands`): `GET /api/v1/exports/transactions.csv` parses §30.1's `listFields` without `page`/`pageSize` (exported as `filterFields`, with the same date-range check) plus `rows` and `dialect` (`z.enum`, case-sensitive), strict; the filter through `listFilter`, as the list. The sink sets the headers and writes the header line on the head, each batch as one chunk, waiting for `drain`; a client that disconnects rejects the next write (`ClientGoneError`), which ends the read. `GET /api/v1/property-references/{propertyReferenceId}/export.json` takes no parameter and answers with `res.end` (no `ETag`; Express's `send` would add one). Headers as specified. `ExportTooLargeError` is in the central error table (`api/error-answers/exports.ts`): `409 CONFLICT`, `details: { reason: "EXPORT_TOO_LARGE", total, limit }`.
6. **The property read** (`infrastructure/postgres/property-export-snapshot.ts`): `PostgresPropertyExportSnapshots` opens one `REPEATABLE READ READ ONLY` transaction and builds the single reads' own repositories on it (`joiningSnapshot`: a `Kysely` whose `transaction()` joins the open one, so a repository read that opens its own snapshot runs in this one; read only, a write fails in PostgreSQL). `PropertyExportScope` gives P's id lists in the export's order and in the Realm: Acquisitions (contract date, creation, id), Loans with a set naming P in any status (by id), memberships (valid from, creation, id), and the deposits by §58A (`depositFactsOf`: attributed to P; `SEVERAL_PROPERTY_REFERENCES` with P among the candidates). `exportProperty` reads each element through the single read's repository method (`findById`, §26.1's `history`, `listCosts` and `listPayments` without filter, §27.3's `list`, §41.2's terms, §41.3's sets, §41.6's statements via `debtInputs` and `statementViews`, also for a `VOID` Loan), then the Parties named by `ownerPartyId`, `buyerPartyIds`, `sellerPartyIds`, `counterpartyPartyId`, the classification's and the land/building allocation's `advisorPartyId`, `lenderPartyId`, `borrowerPartyIds` and `administratorPartyId`, once each by id. The API maps each with the single read's DTO function (now exported from its route file).
7. **Wiring:** `main.ts` and the three acceptance harnesses that build the whole app (`phase-2-acceptance.test-support.ts`, `phase-3-acceptance.e2e.test.ts`, `slice-1-acceptance.e2e.test.ts`) get `exports`. api-inventory regenerated: 172 → 174 routes, the new module `exports` (the JSON route is listed under `property-references`, by its path, as `route-inventory.ts` groups).

**Deviations and interpretations** (none changes a decided rule):

- (a) **The example's T2 is Hausgeld, so `WEG_NON_RECOVERABLE`** (the spec first named `WEG_HAUSGELD`, which is no financial category; decided on #290: „Wenn das Beispiel eine Hausgeldzahlung zeigt, soll es `WEG_NON_RECOVERABLE` nutzen“; Entscheidung des Projektinhabers, 2026-11-06). A `WEG_*` split needs a WEG membership of P on its booking date, so the example now has the minimal WEG W and membership (MEA `125.5/1000`, from 2026-01-01, no administrator, so no further Party); the JSON example shows it in `wegMemberships`. The two golden CSV files are unchanged byte for byte (no split column); the `rows=splits` lines of T2 name `WEG_NON_RECOVERABLE`.
- (b) **`cachedSurface` is `"72.5"`:** §23.3's single read writes the cached surface in ExactDecimal's plain notation; the example is corrected to `"72.5"`, the API answer is unchanged („Lassen wie es ist. `"72.5"` bleibt, nur das Beispiel wird angepasst.“; Entscheidung des Projektinhabers, 2026-11-06). The JSON golden test compares the spec's document without any replacement.
- (c) **`cachedAddress` key order:** the column is `jsonb`, which stores `city` before `street1`; the JSON test compares deep and the top-level and DTO key orders separately. The bytes of the JSON document are not compared (the spec's example is pretty-printed; the response is compact).
- (d) **An unknown parameter is named by itself** (`field: "page"`, `"include"`, `"asOf"`, `code: "INVALID_FORMAT"`), as §58S's example demands; the other routes answered `field: "(body)"` for an unknown parameter until VC-X-61, which gives every route this answer (§58W "As implemented (VC-X-61)"). Decided on #290: export only for now, the other routes with backlog VC-X-61 („Vorerst nur beim Export, mit Backlog-Zeile für alle Routen.“; Entscheidung des Projektinhabers, 2026-11-06).
- (e) **The request id (VC-X-10):** until VC-X-10 an error after the first byte was logged as `export aborted after the first byte: GET /api/v1/exports/transactions.csv (<error name>)`; since VC-X-10 it is the error line of §93A rule 4 with the request id (name, code and stack frames only), after the request line with status `200`, without data; the connection is destroyed without the closing chunk. A client that went away is not logged. Decided on #290: the request id is part of VC-X-10 (structured logging), the release note says so in one sentence („Ja, als Teil von VC-X-10.“; Entscheidung des Projektinhabers, 2026-11-06).
- (f) **Record count of the JSON limit:** the PropertyReference, each Ownership, each Acquisition with each cost, payment and land/building allocation, each Loan with each terms version, set and statement, each membership and its WEG (two), each deposit, each not attributed entry and each Party. The Ownership history is read with one page past the limit and refused on its total before anything else.
- (g) **`X-Export-Row-Count`** is sent only with `rows=splits` (as specified); `X-Export-Transaction-Count` always.
- (h) ui-guide §6.1 ("Direkt, sobald VC-X-04 umgesetzt ist") left as it is.

**Tests** (60 new): `export-csv.test.ts` (12: both dialects field by field, parse-back with csv-parse, the guard per start character and column, quoting, the 18-digit amount, `0.00`/`0,00` unsigned, umlauts); `api/exports.test.ts` (21: the filter table against `GET /transactions`, every `400` incl. the four `dialect` refusals before any count, headers per dialect and rows, empty result, BOM once over several batches, `409` with the limit injected small, a failure after the first batch without the closing chunk, a disconnecting client, the JSON route's `400`/`404`/`409`); `application/exports.test.ts` (4: the limits at 100,000/100,001 and over all collections, the Parties named); `infrastructure/postgres/transaction-export-repository.test.ts` (7: every §30.1 filter alone and combined equal to the list, history (a correction chain and an ignored Transaction in the raw set, not in `current=true`), Realm, row count, 1,201 Transactions with one `created_at` in batches of 500, a write committed after the count and after the first batch not in the file, a throwing sink); `infrastructure/postgres/property-export-snapshot.test.ts` (3: one snapshot across repository reads, read only, the scope in the Realm); `export-golden.e2e.test.ts` (9: the example seeded with its ids and times, both golden CSV files byte for byte (1,098 and 1,103 bytes, `src/export-golden/`), parse-back equal to `GET /transactions/{id}`, `rows=splits`, the sums 987.60 / 937.60 (exact, `Money`) equal to the list API's net effect, the JSON document, Q's file, `400`/`404`, Realm isolation, no MRE call and every table's row count and version sum unchanged); `export.e2e.test.ts` (4, through the API wired as `main.ts`: every collection with a `VOID`/`CANCELLED` member, a Loan whose only set naming P is `VOID`, a `VOID` Loan, a set on P and Q, a voided cost and an unlinked payment, a membership and its WEG, the three deposits, the Parties with an `INACTIVE` one, every element deep-equal to its single-read route, Realm isolation, no write, no MRE call).

**Mutations** (each applied alone, restored byte for byte with a SHA-256 check; red tests over the seven new test files):

| Mutation | Red |
|---|---|
| the Realm condition dropped from the CSV's `filtered` | 9 |
| the CSV builds its own filter instead of `filtered` and drops `current` | 3 |
| `page`/`pageSize` accepted on the CSV | 3 |
| order `DESC` (as §30.1) | 9 |
| keyset without `transactionId` as the last key | 3 |
| a BOM written in `rfc4180` | 6 |
| `\n` instead of CRLF | 18 |
| `"` not doubled inside a quoted field | 8 |
| the formula guard applied in `rfc4180` | 3 |
| the formula guard missing in `excel-de` | 4 |
| the formula guard applied to `signedAmount` (any non-text column) in `excel-de` | 5 |
| the formula guard in `excel-de` not on `splitDescription` | 1 |
| the BOM missing in `excel-de` | 4 |
| the BOM written once per batch in `excel-de` | 3 |
| the decimal point kept in `excel-de` | 4 |
| the decimal comma through `Number(…).toLocaleString('de-DE')` | 5 |
| `,` as delimiter in `excel-de` | 12 |
| `;` as delimiter in `rfc4180` (the dialect ignored) | 12 |
| quoting on `,` instead of `;` in `excel-de` | 4 |
| dates formatted `TT.MM.JJJJ` in `excel-de` | 3 |
| an unknown `dialect` value falls back to the default | 4 |
| `signedAmount` computed as `Number(amount) * -1` | 7 |
| the count check removed | 2 |
| two snapshots instead of one (count outside the stream's transaction) | 2 |
| `VOID` Ownerships filtered out | 2 |
| Loans by `VALID` sets only (§41.3's rule) | 1 |
| `VOID` Loans left out | 3 |
| deposits by a `CONFIRMED` reconciliation on P without §58A's "exactly one" | 3 |
| `securityDepositsNotAttributed` dropped | 5 |
| `parties` missing the lender | 3 |
| the PropertyReference read without the Realm | 3 |
| a refresh (MRE call) instead of the cached row (in the e2e app's wiring) | 1 |

After #290's decisions (the example's WEG membership in the fixture), mutations 25–30 (the property file's collections) were applied again, each alone: red as before (2, 1, 3, 3, 5, 3).

**Release note:** as above ("Release note"), with the sentence on the request id added after #290.

**Decided on #290 (owner, 2026-11-06, verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-06“):**

1. **Ja, eine existierende Kategorie, aber nicht `OTHER_EXPENSE`.** Wenn das Beispiel eine Hausgeldzahlung zeigt, soll es `WEG_NON_RECOVERABLE` nutzen; das ist die Kategorie, auf die Hausgeld-Splits tatsächlich laufen. `OTHER_EXPENSE` würde das Beispiel beliebig machen, und ein Export-Beispiel soll zeigen, wie ein echtes Kassenbuch aussieht. Ist der Posten im Beispiel kein Hausgeld, dann `OTHER_EXPENSE`.
2. **Lassen wie es ist.** `"72.5"` bleibt, nur das Beispiel wird angepasst. Eine bestehende API-Antwort ändert sich nicht für ein Doku-Beispiel.
3. **Vorerst nur beim Export**, mit Backlog-Zeile für alle Routen. Der Export ist die erste Route, bei der ein ignorierter Parameter still eine andere Datei liefert; dort ist die Ablehnung Pflicht. Für die übrigen Routen ist es eine Konsistenzfrage, die mit der UI-Arbeit ohnehin aufkommt.
4. **Ja, als Teil von VC-X-10.** Eine Request-ID gehört zum strukturierten Logging und nicht in den Export; der Abbruch nach dem ersten Byte steht bis dahin ohne ID im Log, und die Release-Note sagt das in einem Satz.

---

<a id="58t-a-plausibility-warning-on-the-landbuilding-allocation-vc-x-44-implemented-migration-0075"></a>

**§58T. A Plausibility Warning on the Land/Building Allocation (VC-X-44, implemented: migration 0075)** – moved to [`api/acquisition.md`](api/acquisition.md#58t-a-plausibility-warning-on-the-landbuilding-allocation-vc-x-44-implemented-migration-0075).

<a id="58u-retention-and-pseudonymisation-of-personal-data-in-auditrecords-vc-x-24-implemented-migration-0076"></a>

**§58U. Retention and Pseudonymisation of Personal Data in AuditRecords (VC-X-24, implemented: migration 0076)** – moved to [`api/audit.md`](api/audit.md#58u-retention-and-pseudonymisation-of-personal-data-in-auditrecords-vc-x-24-implemented-migration-0076).


<a id="58v-a-loan-partly-used-outside-letting-vc-x-43-implemented-migration-0077"></a>

**§58V. A Loan Partly Used Outside Letting (VC-X-43, implemented: migration 0077)** – moved to [`api/financing.md`](api/financing.md#58v-a-loan-partly-used-outside-letting-vc-x-43-implemented-migration-0077).

# 58W. Unknown Query Parameters Named and Refused on Every Route (VC-X-61, implemented: no migration)

**Status:** **implemented** (VC-X-61; no migration; "As implemented (VC-X-61)" at the end of this section). The ten open questions were decided **as proposed** (Entscheidung des Projektinhabers, 2026-11-09; "Decided" at the end of this section), so every rule marked **Proposal** below is the rule. Backlog VC-X-61 was created by the owner's decision on #290, question 3, and is now the next work package by the owner's prioritisation of 2026-11-09 ("The decided basis (verbatim)" below).

**What it amends:** the query handling of every route the app registers (`docs/development/api-inventory.md`, 174 routes on main e4c1f95): one shared mechanism in `services/de-backend/src/api/validation.ts` reads and checks the query of every route, and an unknown parameter is answered as §58S's exports answer it today ("As implemented (VC-X-04)" (d)): `400 VALIDATION_ERROR`, one entry per unknown parameter, `field` = the parameter's name, `code: "INVALID_FORMAT"`. It amends the sentences that name `(body)` for an unknown query parameter (§58C "Errors" (`400`), §59A "Errors") and the `field: "status"` the two status lists of §58E and §60 give an unknown parameter today (below, "As the code stands" (c)); the implementation rewrites those sentences. §90's shape is unchanged.

**Unchanged guarantees:** the **status** of every refusal that exists today (`400 VALIDATION_ERROR`); every supported parameter, its values, its defaults, its meaning and its own refusal (`INVALID_FORMAT`, `OUT_OF_RANGE`, `INVALID_RANGE`, `BEFORE_FROM`, `NOT_SUPPORTED`, `NOT_ALLOWED`, `REQUIRED`); every response body of a request that sends only supported parameters; every money sum, every figure and every query plan; Realm isolation (a query check runs after the access check, before any read, as today). Request bodies are **not** in scope (open question 9). No migration, no new route, no new error code (open question 3). `docs/development/ui-guide.md` is not touched by this spec.

**Why a section of its own, after §58V:** VC-X-61 is a backlog item of its own; its number is the next free letter (verified on main e4c1f95 and on every remote branch: §58V is the last §58 letter, and no branch carries a §58W).

### The decided basis (verbatim)

The owner's decision on #290, question 3 (Entscheidung des Projektinhabers, 2026-11-06):

> 3. **Vorerst nur beim Export**, mit Backlog-Zeile für alle Routen. Der Export ist die erste Route, bei der ein ignorierter Parameter still eine andere Datei liefert; dort ist die Ablehnung Pflicht. Für die übrigen Routen ist es eine Konsistenzfrage, die mit der UI-Arbeit ohnehin aufkommt.

The owner's prioritisation of the next work packages (Entscheidung des Projektinhabers, 2026-11-09):

> **2. Nächstes Arbeitspaket: VC-X-61, dann die vier Hauptversionen in fester Reihenfolge. Nicht Export Teil 2, nicht VC-X-62 bis 64.**
>
> - **VC-X-61 zuerst.** Es ist klein und dient direkt dem UI-Vertrag: Der Leitfaden verlangt in §6.3, dass nur unterstützte Parameter gesendet werden und unbekannte abgelehnt werden. Solange nur der Export das tut, lernt ein Frontend-Team auf den anderen Routen falsch. Ein Tag, keine Migration.

The owner revised this order with the answers on this section's open questions (chat; Entscheidung des Projektinhabers, 2026-11-09, verbatim):

> Reihenfolge: **VC-X-61 → VC-X-69 → webapps/cockpit (Version 1) → die vier Hauptversionen.** Das ändert meine Reihenfolge vom 2026-11-09, aus drei Gründen:
>
> - **Du willst die Software bald nutzen.** Ohne UI nützt dir keine Hauptversion. Die Majors ändern keinen Vertrag, den die UI sieht, und Dependabot ignoriert sie bis dahin.
> - **VC-X-61 entkoppelt Express 5.** Das einzige Major mit API-Berührung, die `req.query`-Typen, ist nach VC-X-61 egal, weil nur `validation.ts` die Query liest.
> - **Die Majors füllen Wartezeiten.** Wenn die UI auf eine Entscheidung von dir oder mir wartet, kann die Sitzung ein Major dazwischenschieben, in der festen Reihenfolge Zod 4, Express 5, Vitest 5, ESLint 10.

The UI contract it serves, `docs/development/ui-guide.md` §6.3 (Buchungen), as written there: „Keine erfundenen q, sort, counterparty oder unreconciled-Parameter. Nur tatsächlich unterstützte Parameter senden; unbekannte werden abgelehnt.“ The sentence stands in the section on the Buchungen; the owner's reading above makes it the rule of every route.

### As the code stands (main e4c1f95; paths relative to `services/de-backend/src/api/`)

Read from the code and checked by a probe against the app as `createApp` builds it, with every command rejecting (`app.test-support.ts`'s `commandsWith()`): each of the 174 routes once without a query, once with `?zzz=1`, and the GET routes with further variants (repeated, empty, upper case, `[]`, `[a]`, `page`, `pageSize`, `limit`, `cursor`, `asOf`, `include`). A route that ignores the query reaches its rejecting command (`500`); a route that checks it answers `400` before. The probe is not committed; the implementation's generic test ("Tests the implementation needs" (1)) is the same walk.

**(a) The export (§58S).** `exports.ts`: `csvQuery` (§30.1's `filterFields` plus `rows`, `dialect`; `.strict()`) and `jsonQuery` (`z.object({}).strict()`); a failed parse is answered through the file's own `queryErrors`: a zod `unrecognized_keys` issue becomes one field error per key (`{ field: key, code: "INVALID_FORMAT" }`), every other issue goes through `fieldErrors` (`validation.ts`). `?zzz=1&yyy=2` answers `400` with `fields: [{ "field": "zzz", … }, { "field": "yyy", … }]`; `?page=1` on the CSV `[{ "field": "page", "code": "INVALID_FORMAT" }]`.

**(b) Every other route that checks its query** parses `req.query` with its own zod schema, `.strict()`, and answers through `fieldErrors`, which writes an issue without a path, so also `unrecognized_keys`, as `field: "(body)"`. The unknown parameter's name is lost: `GET /transactions?zzz=1&yyy=2` answers one entry, `{ "field": "(body)", "code": "INVALID_FORMAT" }`. 50 GET routes.

**(c) Two routes name the wrong field.** `GET /depreciation-assets/{assetId}/schedule-versions` (`depreciation-schedule-versions.ts`) and `GET /property-references/{id}/tax-years/{year}/acknowledgements` (`tax-statements.ts`) rename every `(body)` to `status`, because their `status` list reports a bad value without a path; an unknown parameter therefore reads `{ "field": "status", "code": "INVALID_FORMAT" }`, as if `status` were wrong.

**(d) One route reads its query without `.strict()`:** `GET /imports/{importBatchId}/review-items` (`imports.ts`, `listQuery = z.object({ status: … })`, zod's default strips unknown keys): an unknown parameter is silently dropped.

**(e) 119 routes never read the query**, so an unknown parameter is silently ignored: 27 GET routes (the single reads by id, the two catalogues, the comparison and tax-meaning reads, the three health routes) and all 92 POST/PUT routes (no command takes a query parameter).

**Totals:** of 174 routes, **54 refuse** an unknown query parameter (2 naming it, 50 as `(body)`, 2 as `status`) and **120 silently ignore** it (119 never read the query, 1 strips it).

**The api-inventory** (`docs/development/api-inventory.md`, `route-inventory.ts`, `yarn api:inventory:check`) lists method and path only, no parameter. It is the route list the generic test walks ("Tests the implementation needs" (1)); whether it should also list each route's parameters is open question 8.

**The query parser:** Express 4's default (`qs`, "extended"): `a[b]=1` becomes an object, `a[]=1` and a repeated key an array, `__proto__` is dropped, and pairs after the 1,000th are dropped (`parameterLimit`). Express 5 (VC-X-66) changes the default to Node's `querystring` ("simple"), which keeps every key flat.

**Pagination today:** 19 routes are paged, all with `page` (integer 1–1,000,000, default 1) and `pageSize` (integer 1–200, default 50) and the response `{ items, page, pageSize, total }` (§11); on two of them (`…/ownerships`, `…/weg-memberships` of a PropertyReference) both are optional and refused beside `asOf` (`NOT_SUPPORTED` on `page`; a day's answer is not paged). No route knows `limit`, `offset`, `cursor`, `after` or `sort`; on the routes that check their query they are unknown (`400`), on the others ignored.

**The routes and their parameters.** Today's answer to `?zzz=1`: **N** named (`field: "zzz"`), **B** `field: "(body)"`, **S** `field: "status"`, **I** ignored. A parameter in *italics* is required; "paging" is `page`, `pageSize`. Paths relative to `/api/v1` unless they start with `/health`.

| GET route | Supported query parameters | `?zzz=1` today |
|---|---|---|
| `/acquisitions` | `status`, `propertyReferenceId`, `partyId`, paging | B |
| `/acquisitions/:acquisitionId` | none | I |
| `/acquisitions/:acquisitionId/anschaffungsnahe-herstellungskosten` | none | B |
| `/acquisitions/:acquisitionId/costs` | `status` | B |
| `/acquisitions/:acquisitionId/costs/:costId/classifications` | none | B |
| `/acquisitions/:acquisitionId/land-building-allocations` | none | B |
| `/acquisitions/:acquisitionId/owner-allocation` | none | B |
| `/acquisitions/:acquisitionId/payments` | `acquisitionCostId` (a UUID or the literal `null`), `counting` (`true`/`false`) | B |
| `/construction-period-interest` | `loanId`, `propertyReferenceId` | B |
| `/construction-period-interest/:recordId` | none | B |
| `/depreciation-assets/:assetId` | `year` | B |
| `/depreciation-assets/:assetId/schedule` | `from`, `to`, `ownerPartyId` | B |
| `/depreciation-assets/:assetId/schedule-versions` | `status` (comma list) | S |
| `/depreciation-assets/:assetId/schedule-versions/:versionId` | none | I |
| `/exports/transactions.csv` | §30.1's filters (below, `/transactions`, without paging; `rentAllocation` included, VC-X-81), `rows`, `dialect` | N |
| `/financial-accounts` | `status`, `accountType` (comma lists), paging | B |
| `/financial-accounts/:financialAccountId` | none | I |
| `/financial-categories` | none | I |
| `/financial-categories/:code` | none | I |
| `/health` | none | I |
| `/imports/:importBatchId` | none | I |
| `/imports/:importBatchId/review-items` | `status` | I (stripped) |
| `/loans` | `status`, `partyId`, `acquisitionId`, paging | B |
| `/loans/:loanId` | none | I |
| `/loans/:loanId/allocations` | `status` or `asOf` (not both: `NOT_SUPPORTED` on `status`) | B |
| `/loans/:loanId/allocations/:allocationSetId/tax-confirmations` | none | B |
| `/loans/:loanId/balance-statements` | `status` | B |
| `/loans/:loanId/payment-proposal` | *`transactionId`* | B |
| `/loans/:loanId/payments` | *`year`*, `perProperty` | B |
| `/loans/:loanId/remaining-debt` | `asOf`, `perProperty` | B |
| `/loans/:loanId/schedule` | `from`, `to` | B |
| `/loans/:loanId/terms` | `status` | B |
| `/ownerships/:ownershipId` | none | I |
| `/parties` | `partyType`, `status`, `name`, `externalSystem` with `externalId` (both or neither), paging | B |
| `/parties/:partyId` | none | I |
| `/parties/:partyId/external-references` | `status`, paging | B |
| `/property-references` | `externalReferenceState` (comma list), paging | B |
| `/property-references/:propertyReferenceId` | none | I |
| `/property-references/:propertyReferenceId/acquisitions` | `status`, paging | B |
| `/property-references/:propertyReferenceId/depreciation-assets` | `status` (comma list), `year` | B |
| `/property-references/:propertyReferenceId/export.json` | none | N |
| `/property-references/:propertyReferenceId/loans` | `asOf` | B |
| `/property-references/:propertyReferenceId/ownerships` | `asOf` or paging (not both: `NOT_SUPPORTED` on `page`) | B |
| `/property-references/:propertyReferenceId/tax-meanings` | *`year`*, `reviewState`, `origin`, `taxCategory`, `sourceType` (comma lists), paging | B |
| `/property-references/:propertyReferenceId/tax-years/:year` | `ownerPartyId` | B |
| `/property-references/:propertyReferenceId/tax-years/:year/acknowledgements` | `status` (comma list) | S |
| `/property-references/:propertyReferenceId/transactions` | as `/transactions` without `propertyReferenceId` (`rentAllocation` included, VC-X-81) | B |
| `/property-references/:propertyReferenceId/weg-memberships` | `asOf` or paging (not both: `NOT_SUPPORTED` on `page`) | B |
| `/rent-reconciliations` | `status` (list), `mreWriteBackState` (list, since VC-X-87, §37.1), `transactionId`, `mreTenantId`, `mreRentTerm`, paging | B |
| `/rent-reconciliations/:reconciliationId` | `checkMre` (`true`/`false`) | B |
| `/rent-reconciliations/split-proposal` | *`transactionId`*, *`mreTenantId`*, *`mreRentTerm`* | B |
| `/rent-reconciliations/terms/:mreTenantId/:mreRentTerm` | none | B |
| `/rental-contract-references` | *`mreTenantId`* | B |
| `/rental-contract-references/:rentalContractReferenceId` | none | I |
| `/security-deposits` | `status`, `state` (comma lists), `mreTenantId`, `holdingFinancialAccountId`, paging | B |
| `/security-deposits/:depositId/tax-meaning` | none | I |
| `/security-deposits/:securityDepositId` | `checkMre` (`true`/`false`, default `false`) | B |
| `/tax-classifications` | *`sourceType`*, *`sourceId`*, `sourcePosition` (required for a positioned source type, `NOT_ALLOWED` otherwise) | B |
| `/tax-classifications/:classificationId` | none | I |
| `/tax-rules` | none | I |
| `/tax-rules/:ruleCode` | none | I |
| `/transaction-splits/:splitId/tax-meaning` | none | I |
| `/transactions` | `financialAccountId`, `status`, `provenance`, `rentAllocation` (comma lists; `rentAllocation` since VC-X-81, §30.1A), `reviewable` (`true`), `current` (`true`), `propertyReferenceId`, `financialCategoryCode`, `bookingDateFrom`, `bookingDateTo`, paging | B |
| `/transactions/:transactionId` | none | I |
| `/transactions/:transactionId/hausgeld-proposal` | `propertyReferenceId` | B |
| `/transactions/:transactionId/rent-reconciliations` | none | B |
| `/transactions/:transactionId/settlement-proposal` | *`statementId`* | B |
| `/weg-annual-statements/:statementId` | none | I |
| `/weg-annual-statements/:statementId/comparison` | none | I |
| `/weg-annual-statements/:statementId/reserve-withdrawals/:position/tax-meaning` | none | I |
| `/weg-economic-plans/:planId` | none | I |
| `/weg-memberships/:membershipId` | none | I |
| `/weg-memberships/:membershipId/annual-statements` | `status` (comma list), `financialYear`, paging | B |
| `/weg-memberships/:membershipId/economic-plans` | `status` (comma list), `financialYear`, paging | B |
| `/weg-memberships/:membershipId/special-assessments` | `status`, `purpose` (comma lists), `asOf`, paging | B |
| `/weg-special-assessments/:assessmentId` | `asOf` | B |
| `/weg-special-assessments/:assessmentId/uses/:position/tax-meaning` | none | I |
| `/wegs` | `status` (comma list), `administratorPartyId`, `propertyReferenceId`, paging | B |
| `/wegs/:wegId` | none | I |
| `/wegs/:wegId/memberships` | `status` (comma list), `propertyReferenceId`, paging | B |
| `/health/live` | none | I |
| `/health/ready` | none | I |

**POST and PUT (92 routes):** none takes a query parameter, none reads `req.query`; every one ignores an unknown parameter (**I**). By module: `acquisitions` 11, `construction-period-interest` 4, `depreciation-assets` 5, `financial-accounts` 2, `imports` 2, `loans` 12, `ownerships` 3, `parties` 5, `property-references` 5, `rent-reconciliations` 7, `rental-contract-references` 2, `security-deposits` 5, `tax-classifications` 4, `transactions` 8, `weg-annual-statements` 3 (1 of them `PUT`), `weg-economic-plans` 1, `weg-memberships` 6, `weg-special-assessments` 3 (2 of them `PUT`), `wegs` 4.

**Further findings of the probe** (each an edge case below):

- A repeated **known** parameter (`?page=1&page=1`, `?status=A&status=B`) is `INVALID_FORMAT` on that parameter, also when both values are equal (`qs` makes an array, the schema expects a string). A repeated **unknown** one is one unknown key.
- `?page[]=2` is **accepted** as `page=2` on every paged route (`z.coerce.number` turns the one-element array `['2']` into `2`); `?status[]=X` is `INVALID_FORMAT`.
- `?__proto__=1` is dropped by `qs` before any schema sees it, so it is ignored even on the export.
- More than 1,000 pairs: `qs` drops the rest silently, so an unknown 1,001st parameter is ignored even on the export.
- An empty value (`?page=`, `?status=`, `?reviewable=`) and a bare key (`?page`) are the empty string and refused by the parameter's own schema (`INVALID_FORMAT`); none is read as absent. (Since VC-X-117, §90A: the empty value of a parameter with a fixed list of texts, `?status=`, is `INVALID_ENUM`; `?page=` and the flag `?reviewable=` stay `INVALID_FORMAT`.)
- Keys are case-sensitive (`?Page=1` is unknown); enum values too (`?reviewable=TRUE` is `INVALID_FORMAT`, and stays so after VC-X-117: the flags `true`/`false` are no list of meanings, §90A decided question 4; another case of a listed text, `?status=active`, is `INVALID_ENUM` since VC-X-117); ids are matched case-insensitively and lowercased.
- A bad value in a comma list is named with the value's index on the 11 routes whose list is parsed into an array (`status.0` on `/financial-accounts`, `/security-deposits`, `/wegs`, `/wegs/:wegId/memberships`, `/rent-reconciliations`, the three WEG lists, `…/depreciation-assets`; `accountType.0`, `state.0`, `purpose.0`, `externalReferenceState.0`, `reviewState.0`, `origin.0`, `taxCategory.0`, `sourceType.0`), with the plain name on the others (`/transactions`, the export, the two status lists of (c)).

### The rule (proposal)

1. **Every route checks its query, through one mechanism.** `validation.ts` gains `readQuery(schema, req)`, the only reader of the query in `src/api/`: it returns the parsed parameters or the field errors. A route without parameters passes the shared `NO_QUERY` (`z.object({})`). Every schema is made strict by `readQuery` itself, so a route cannot forget it. §58S's `queryErrors` moves from `exports.ts` into `validation.ts` and is the only translation of query issues; the export then uses `readQuery` like every other route, with the same answers as today. **Proposal for the source** (open question 4): `readQuery` reads the query string itself (`new URLSearchParams` of the part of `req.originalUrl` after `?`), not `req.query`, so the answer does not depend on Express's parser (the same under Express 4 and 5, VC-X-66), every key is seen as sent, and nothing is dropped or turned into an object.
2. **The answer to an unknown parameter is the export's:** `400 VALIDATION_ERROR`, `details.fields[]` with one `{ "field": "<name as sent>", "code": "INVALID_FORMAT" }` per unknown key, in the order of first appearance in the query string. No new error code (open question 3).
3. **On every route**, GET, POST and PUT: a command takes no query parameter, so any parameter on a POST or PUT is unknown (open question 2). The two server-root probes `/health/live` and `/health/ready` are the one exception (open question 2): they serve the container's health checks, outside the API and the UI contract, and keep ignoring the query.
4. **A repeated key is refused** (open question 5): a key that occurs more than once, known or unknown, with equal values or not, is one field error `{ "field": "<name>", "code": "INVALID_FORMAT" }`, given once. A list is a comma list in one parameter, as today (`status=A,B`); the repetition `status=A&status=B` stays refused, now named and documented as such.
5. **Order and combination of errors** (open question 6): the malformed path ids and the query's errors are reported together, in one answer (path first, then query in the order above), as §58C and §59A already do; a route's body is read only after its path and query are valid (its errors unchanged). A route that today reports only a malformed id answers the same id error with the query's errors beside it.
6. **The check comes first among the reads:** after the access check (`requireDeAccess`), before any read or MRE call; an unknown parameter never reaches a use case.

### Edge cases (proposal)

- **Empty value, bare key:** `?zzz=` and `?zzz` are unknown parameters (named `zzz`). For a known parameter the empty string is a value, refused by its schema as today (`INVALID_FORMAT`; since VC-X-117 `INVALID_ENUM` for a parameter with a fixed list of texts, §90A edge case 1); it is never read as absent (ui-guide §6.3: send only what is meant).
- **Case:** keys are case-sensitive: `?Page=1` is the unknown parameter `Page`; `page` and `pageSize` are the names. Values keep their rules (enums case-sensitive, ids case-insensitive).
- **Array and object syntax:** with rule 1's source, `page[]=2` and `a[b]=1` are keys as sent (`page[]`, `a[b]`), unknown, and named so; `page[]=2` is no longer accepted as `page=2`. `__proto__` and `constructor` are unknown keys like any other.
- **Encoding:** a key is named decoded (`%7A%7A%7A=1` is `zzz`), `+` is a space, as `URLSearchParams` reads it; an undecodable sequence is kept as sent (`URLSearchParams` does not throw).
- **Count:** no limit of 1,000 pairs: every pair is read and every unknown one named. The URL itself is bounded by Node's header limit (16 KiB by default; `431` before Express).
- **A parameter a route reads only conditionally** is known: `asOf` with paging on the two day-or-history reads (`NOT_SUPPORTED` on `page`), `status` with `asOf` on `/loans/:loanId/allocations` (`NOT_SUPPORTED` on `status`), `sourcePosition` for a source type without a position (`NOT_ALLOWED`), `externalId` without `externalSystem`: each keeps its own refusal and code. A parameter known on one route and unknown on another (`asOf` on the export, `page` on the CSV, `year` on `/depreciation-assets/:assetId/schedule`) is unknown there, `INVALID_FORMAT`.
- **Pagination consistent across routes:** one shared `PAGING` fragment in `validation.ts` (`page` 1–1,000,000 default 1, `pageSize` 1–200 default 50, the bounds and codes of today) replaces the 19 copies, and the optional variant of the two day-or-history reads is derived from it. `limit`, `offset`, `cursor`, `after` and `sort` are unknown on every route (`400`, named); a later cursor (§82's "cursor-based pagination later if needed") is a parameter of its own route when it comes.
- **A comma-list value** is named by the parameter alone (`status`, not `status.0`) (open question 7).
- **Required parameters** stay `REQUIRED` on their name; an unknown parameter beside a missing required one gives both entries.
- **`HEAD`:** Express answers `HEAD` through the GET route, so the same check applies; no body.

### Effect on existing clients and tests

- **Clients:** no UI exists yet (`webapps/cockpit` is not built); the clients are the acceptance tests and manual calls. A client that sends only supported parameters sees no change. **What changes:** on 120 routes, a request with an unknown parameter answered `200`/`201` (or its command's answer) is now `400`; on 50 routes the field of an unknown parameter changes from `(body)` to its name; on the two status lists from `status` to its name; on every paged route `page[]=N` is refused; the comma lists of 11 routes name the parameter without the index. The status of every existing refusal is unchanged.
- **Existing tests that change** (to be confirmed by the implementation's full run): the assertions of `(body)` for an unknown query parameter, `depreciation-assets.test.ts` (2), `depreciation-schedule.test.ts` (1), `tax-classifications.test.ts` (1, the anschaffungsnahe read), `tax-classification-reads.test.ts` (1, plus the `….0` fields of its list assertions), `tax-years.test.ts` (1), and any test that sends a parameter a route does not know (the full suite finds them: each is either a test bug, now visible, or a parameter the spec forgot, which the implementation reports and does not add silently). `exports.test.ts` stays green unchanged (the export's answers are the reference).
- **The api-inventory** stays as it is unless open question 8 decides otherwise; no route is added or removed, so `yarn api:inventory:check` is unchanged.

### Tests the implementation needs

1. **The generic test over the route inventory** (`src/api/query-parameters.test.ts`, no database): builds the app with `createApp` and `commandsWith()` (every command rejects) and an administrator verifier, walks `listRoutes(appForInventory())`, fills each path parameter from one table of synthetic values by name (a UUID for `…Id`, `2027` for `year`, a 24-hex MRE id, `2027-01` for `mreRentTerm`, `1` for `position`, a valid code for `code` and `ruleCode`); a path parameter missing from the table fails the test, so a new route cannot slip through by an unknown name. For **every** route but the two exempted probes: `?zzz=1&yyy=2` (with an empty JSON object as the body of a POST/PUT) answers `400 VALIDATION_ERROR` whose fields contain exactly `zzz` and `yyy` with `INVALID_FORMAT`, and no command was called. The exempted list is a literal of two paths, compared with the inventory, so a third exemption fails. A new route without `readQuery` fails this test: it reaches its rejecting command (`500`).
2. **Per kind of answer, against today's export answers:** a table over a paged list (`/transactions`), a single read (`/transactions/:transactionId`), a command (`POST /transactions/:transactionId/confirm`) and the export: `?zzz=1`, `?zzz=1&zzz=2` (one entry), `?zzz=`, `?zzz`, `?Page=1`, `?page[]=2`, `?a[b]=1`, `?__proto__=1`, `?%7A%7A%7A=1`, `?page=1&page=1`, `?status=A&status=B`, 1,001 unknown pairs (1,001 entries), `?limit=10`, `?cursor=x`, `?after=x`, `?sort=x`; each with its exact fields.
3. **Known parameters unchanged:** for each route of the table above with parameters, one request with every supported parameter at a valid value answers as before (the command receives the same arguments: a spy compares them with today's parsing, a table per route); the conditional refusals (`NOT_SUPPORTED`, `NOT_ALLOWED`, the `externalSystem`/`externalId` pair, `REQUIRED`) unchanged.
4. **Paging consistent:** for each of the 19 paged routes, `pageSize=200` accepted, `pageSize=201`, `page=0`, `page=1000001` refused with today's codes, and the defaults `1`/`50`; the test finds the paged routes from the shared `PAGING` (a route that pages without it fails).
5. **Order:** a malformed path id with an unknown parameter gives both, path first; a POST with an unknown parameter and an invalid body gives the query's errors only (body not read).
6. **The two status lists:** an unknown parameter is named, a bad `status` is still `status`.
7. **No read, no write:** for one route of each module, a refused request leaves every table's row count unchanged and calls no MRE (the existing fake MRE's call count), in one E2E test through the wired app (`main.ts`), which also proves Realm isolation is untouched (the same request for another Realm gets the same `400` before any read).
8. **A guard against raw reads:** an ESLint `no-restricted-syntax` rule (or an architecture test in `architecture.test.ts`) refuses `req.query` and `.query` on a request anywhere in `src/api/` but `validation.ts`.

### Mutations (each applied alone, restored byte for byte)

| Mutation | Expected red |
|---|---|
| one route's `readQuery` call removed (e.g. `GET /transactions/:transactionId`) | test 1 (that route `500`) |
| a new GET route added without `readQuery` | test 1 |
| `readQuery` no longer makes the schema strict | tests 1, 2 |
| `queryErrors` back to `fieldErrors` (unknown as `(body)`) | tests 1, 2, 6 |
| the repetition check removed | test 2 (`zzz=1&zzz=2`, `page=1&page=1`) |
| `readQuery` reads `req.query` instead of the query string | test 2 (`page[]`, `a[b]`, `__proto__`, 1,001 pairs) |
| a third path exempted | test 1 (the exemption literal) |
| a path parameter name added to a route but not to the test's table | test 1 |
| `pageSize` maximum 500 on one route | test 4 |
| the query checked after the use case is called | tests 1, 7 |
| `req.query` read in one route file | test 8 |

### Release note

*Every route now refuses a query parameter it does not know, as the two exports already do: `400 VALIDATION_ERROR` with one entry per unknown parameter, named (`{ "field": "sort", "code": "INVALID_FORMAT" }`). Until now most single reads and all commands ignored an unknown parameter, and the list routes refused it without naming it (`"(body)"`). A repeated parameter is refused (lists are comma-separated in one parameter), and `page[]=2` is no longer read as `page=2`. A client that sends only the documented parameters sees no change.*

### Open questions

1. **One mechanism: a function or a middleware.** **Proposal:** a function `readQuery(schema, req)` called in each handler (as the routes check their path ids today), enforced by the generic test and the lint rule. **Alternatives:** (a) a per-route middleware `query(schema)` in the route's registration, which the inventory test can also find in Express's layer stack; it runs before the handler, so path and query errors cannot be combined (rule 5) without moving the path checks into it too; (b) one router-level middleware with a map from route to schema, kept beside the routes (one more list to keep in step).
2. **Scope: POST/PUT and the health probes.** **Proposal:** every route, POST and PUT included (a command takes no parameter, so a client's `?_=…` or a misplaced filter on a command is a mistake to report), except `/health/live` and `/health/ready` (infrastructure probes outside `/api/v1`, which a load balancer may call with its own parameters). `/api/v1/health` is in scope. **Alternatives:** (a) GET only, commands keep ignoring the query; (b) no exception, the probes too.
3. **The code of an unknown parameter.** **Proposal:** `INVALID_FORMAT`, as the export answers since #290 and §58S's example shows; no new code, so the export does not change. **Alternative:** a new code `UNKNOWN_PARAMETER` on every route, the export included (a visible change of a shipped answer; the UI could tell "unknown" from "malformed" without a second look).
4. **The source of the query.** **Proposal:** `readQuery` reads the raw query string with `URLSearchParams` (rule 1): no `qs` objects or arrays, no dropped `__proto__`, no 1,000-pair cut, and the same under Express 5. **Alternatives:** (a) `app.set('query parser', 'simple')` now (Node's `querystring`, Express 5's default), the schemas keep reading `req.query`; repeated keys still arrive as arrays, `maxKeys` still 1,000; (b) keep `qs` and check `req.query` for arrays and objects before the schema (the 1,000 cut and `__proto__` stay).
5. **Repeated keys.** **Proposal:** refused, also with equal values, one entry per key, `INVALID_FORMAT`; lists stay comma lists. **Alternatives:** (a) equal repeats accepted as one; (b) the last value wins (common in frameworks, silent, which ui-guide §6.3 argues against).
6. **Path, query and body errors together.** **Proposal:** path and query in one answer, the body only after both pass (rule 5). **Alternatives:** (a) all three in one answer (the body read even when the query is wrong); (b) each route keeps its order today, the query errors only added where it already checks.
7. **Comma lists named with an index (`status.0`).** **Proposal:** the parameter's name alone, on every route (the fields of 11 routes change; a client cannot use the index of a value it sent inside one string). **Alternative:** unchanged, outside VC-X-61.
8. **Parameters in the api-inventory.** **Proposal:** not now: the inventory stays method and path; the parameters stay in api-design per route, and the generic test proves every route checks its query. **Alternative:** `route-inventory.ts` lists each route's parameter names, read from the schema `readQuery` registers (needs the registration of alternative 1(a) or (b)); `api:inventory:check` then fails on a parameter change, and the UI team reads one list.
9. **Unknown body fields (a separate question, not in VC-X-61's scope unless decided otherwise).** Today 82 of the 92 POST/PUT routes refuse an unknown body field, as `field: "(body)"` (the name lost, as the query before this section); 10 do not: four bodies are not strict (`POST /financial-accounts`, `POST /property-references/link`, `POST /transactions`, `POST /imports/{importBatchId}/review-items/{reviewItemId}/resolve`), five commands read no body at all (`…/financial-accounts/{id}/close`, `…/property-references/{id}/refresh`, `…/transactions/{id}/confirm`, `…/transactions/{id}/restore`, `…/external-references/{id}/end`), and the bank import's multipart metadata keeps unknown keys by design (§32.1, adapter options). **Proposal:** a backlog row of its own (name the unknown body field, make the four bodies strict, decide whether a body on the five commands is refused), after VC-X-61 and before the UI consumes the commands; VC-X-61 changes no body handling. **Alternatives:** (a) within VC-X-61 (one day becomes two; same mechanism for body keys); (b) leave bodies as they are.
10. **Order of the implementation.** **Proposal:** one PR, no migration: `readQuery`, `NO_QUERY`, `PAGING` and `queryErrors` in `validation.ts`; every route file switched; the generic test and the lint rule; the sentences of §58C, §59A, §58E and §60 that name `(body)` or `status` rewritten; the release note. Before VC-X-65 (Zod 4), as the owner's order says, so the Zod upgrade then changes one translation function instead of 55 schemas' answers. **Alternative:** two PRs (the mechanism with the 54 routes that check today, then the 120 that ignore).

### Decided (Entscheidung des Projektinhabers, 2026-11-09)

All ten open questions **as proposed**, with two additions (questions 8 and 9). The owner's answers, verbatim:

> 1. **Mechanismus:** Funktion `readQuery(schema, req)` im Handler, abgesichert durch den generischen Test und die Lint-Regel. Nur so lassen sich Pfad- und Query-Fehler in einer Antwort melden (Regel 5).
> 2. **Geltungsbereich:** alle Routen einschließlich POST und PUT. Einzige Ausnahme `/health/live` und `/health/ready`; `/api/v1/health` ist im Geltungsbereich.
> 3. **Code:** `INVALID_FORMAT`, kein neuer Code. Der Export bleibt unverändert, und die UI erkennt „unbekannt“ daran, dass sie den Feldnamen selbst nicht kennt.
> 4. **Quelle:** der rohe Query-String über `URLSearchParams`. Damit ist die Antwort unter Express 4 und 5 gleich, nichts wird verschluckt oder zu Objekten.
> 5. **Wiederholte Schlüssel:** abgelehnt, auch bei gleichen Werten, ein Eintrag je Schlüssel. Listen bleiben Komma-Listen.
> 6. **Reihenfolge der Fehler:** Pfad und Query in einer Antwort, Body erst wenn beide gültig sind.
> 7. **Komma-Listen:** nur der Parametername, kein Index. Die Felder der 11 Routen ändern sich; ein Client kann mit `status.0` nichts anfangen.
> 8. **Inventar:** nicht jetzt, Methode und Pfad bleiben. **Ergänzung:** die Routentabelle in §58W ist der Parameterkatalog für das UI-Team; sie wird unter „As implemented“ fortgeschrieben, wenn sich ein Parameter ändert.
> 9. **Unbekannte Body-Felder:** eigene Backlog-Zeile, **VC-X-69**, direkt nach VC-X-61 und vor VC-X-65 (Zod 4). Begründung: Version 1 der UI nutzt `POST /transactions` und das Auflösen der Klärfälle, zwei der vier nicht-strikten Bodies, und das Zod-4-Argument gilt für die Body-Übersetzung genauso. Meine Tendenz für die Spec: unbekannte Felder benannt ablehnen, die vier Bodies strikt machen, ein nicht-leerer Body auf den fünf bodylosen Kommandos als unbekannte Felder ablehnen, ein leeres Objekt oder kein Body bleibt erlaubt. VC-X-61 ändert kein Body-Handling.
> 10. **Umsetzung:** ein PR, keine Migration, vor VC-X-65.

Every **Proposal** above is therefore the rule; the implementation follows it with the readings and deviations below.

### As implemented (VC-X-61)

No migration, no new route, no new error code; `yarn api:inventory:check` unchanged (174 routes, method and path only, decision 8).

1. **`readQuery(schema, req)`** (`services/de-backend/src/api/validation.ts`) is the first statement of every handler of the 172 routes in scope (decisions 1, 2); `/health/live` and `/health/ready` keep ignoring the query. It reads the part of `req.originalUrl` after the first `?` with `URLSearchParams` into a `Map` (decision 4; a key is decoded, `+` is a space, an undecodable sequence stays as sent, no pair is dropped, no array or object is built, and `__proto__`, `constructor`, `toString`, `hasOwnProperty` are keys like any other, never looked up on an object). Only the keys the schema's object declares reach the schema, in an object without a prototype, so every schema is strict by construction: the query schemas lost their own `.strict()`. It returns `{ ok: true, data }` or `{ ok: false, errors }`; the handler answers a refusal with `refuseQuery(res, query)` after its path checks and before any header-free read, body or command (rule 6: after `requireDeAccess`, before any read or MRE call).
2. **The answer** (decisions 3, 5, 7): the schema's own errors on the known parameters first, each named by the parameter alone (a comma list without an index: `status`, never `status.0`, on the 11 routes of "As the code stands" and every other list), then one `{ "field": "<key as sent, decoded>", "code": "INVALID_FORMAT" }` per unknown key and per repeated key (known or not, equal values or not), in the order of first appearance. A repeated known key is named once: its value is not checked a second time. An issue without a path would read `(query)`; no query schema has one. The export's `queryErrors` is gone: unknown keys never reach zod, so the export answers as before through the same function (its tests unchanged).
3. **Path and query in one answer** (decision 6, rule 5), **reading:** `readQuery` remembers a refused query per request, and `sendValidationError` appends its errors after the fields it is given. So every route's existing path checks (`readId`, `RESOURCE_ID`, `pathOf`, …) answer `[path errors…, query errors…]` without being rewritten, and a malformed `Idempotency-Key` or `If-Match` header checked before the path (as on `POST /transactions/{id}/correct`) also carries the query's errors in its one answer.
4. **Deviation (body order, five commands):** the two acknowledgement commands of §58E, the two tax-confirmation commands and `POST /depreciation-assets/{assetId}/schedule-versions` report path and body errors in one answer today. With a refused query they now answer the path's and the query's errors and do not read the body (decision 6); with a valid query their path-and-body answer is unchanged, because VC-X-61 changes no body handling (decision 9). Every other command reads its body only after path and query passed, as before.
5. **A JSON body is parsed before the handler** (`express.json` in the route's registration): a malformed or oversized body reached the error handler first. The error handler now answers such a body error with the query's errors when the query is refused (`readQuery(NO_QUERY, req)`: only commands take a JSON body, and no command takes a parameter), so the body never displaces the query's errors (review hint (b)); without a query the answers are unchanged (`400` "not valid JSON", `413`). Such a request never reaches the handler, so a malformed path id is not reported beside them (path checks run in the handler). The bank import (multipart) answers a refused query before reading the upload, with `Connection: close`, as its `413` does.
6. **Shared paging:** `PAGING` (`page` 1–1,000,000 default 1, `pageSize` 1–200 default 50) and `OPTIONAL_PAGING` (the same bounds without defaults, the two day-or-history reads) in `validation.ts` replace the 19 copies; the codes are today's (`INVALID_FORMAT`).
7. **The lint rule:** `no-restricted-syntax` in `eslint.config.mjs` refuses `.query` and `['query']` on any object and a destructured `query` in the production files of `services/de-backend/src/api/` but `validation.ts` (tests are not covered; they read no request's query). `architecture.test.ts` checks that the rule stands and scans the same files' source as a second guard.
8. **No import cycle:** `sendError` moved into `api/error-envelope.ts` (re-exported by `errors.ts`), since `errors.ts`'s handler now calls `validation.ts`, which answers with `sendError` (`architecture.test.ts`'s cycle check).
9. **Edge cases as answered:** `?zzz=` and `?zzz` are `zzz`; `?=1` is the empty key, `field: ""`; `?`, `?&` and `?&&` are no parameter; `?Page=1`, `?page[]=2`, `?a[b]=1` are named as sent; 1,001 unknown pairs are 1,001 entries; `HEAD` goes through the GET route's check; an unknown parameter beside a missing required one gives both (`REQUIRED` first).
10. **Tests:** `api/query-parameters.test.ts` (the generic walk over `listRoutes(appForInventory())`: 174 routes, the two exempted by a literal, every path parameter from one table so an unknown name fails; `?zzz=1&yyy=2` with valid ids answers exactly `zzz`, `yyy` with no command called on all 172; the same with no body, `{}`, an unknown body field, malformed JSON, a JSON array, a body over every limit and a text body on all 92 POST/PUT; a malformed path value with the query on every route that checks one, path first; the 19 paged routes found by the walk with the same bounds, codes and defaults), `api/query-parameters-rules.test.ts` (each rule exact on a paged list, a single read, a command and the export; prototype names; the raw-string edge cases; repeated keys; the 22 comma lists without index; the two status lists; path, query and body order; the bank import), and `query-parameters-unchanged.e2e.test.ts` (44 reads with every supported parameter and with refusals of known parameters answer byte for byte as recorded on main f84b443 before the change, `query-parameters-golden/before-vc-x-61.json`; and 23 refused requests of every module, reads and commands, answered identically for Realm A and for Realm B, which owns none of the rows, with every table's row count and numeric sums, `audit_record` included, and the fake MRE's data calls unchanged). **Deviation:** §58W test 3's per-route spy of the command arguments is the byte-for-byte record of the answers instead (the route tests' existing spies keep the arguments), and test 7 runs on the Phase-2 wiring of the e2e tests, not `main.ts`.
11. **Existing tests changed** (the full run confirms the spec's list): `depreciation-assets.test.ts` (2 `(body)`, 1 `status.0`), `depreciation-schedule.test.ts` (1), `tax-classifications.test.ts` (1 `(body)`, 1 `sourceType.0`), `tax-classification-reads.test.ts` (1 `(body)`, 3 `….0`), `tax-years.test.ts` (1). No test sent a parameter a route does not know, and no supported parameter was missing from the spec's table.
12. **The parameter catalogue** (decision 8): the table "The routes and their parameters" above is the UI team's catalogue. Its column "Supported query parameters" is current at VC-X-61 (no parameter added, removed or renamed); its column "`?zzz=1` today" is the state before VC-X-61, after which every row reads **N** but the two probes (**I**). POST and PUT take no parameter. A later change of a parameter updates the table here.
13. **Body cross-check for VC-X-69** (review hint (c)): a probe of every POST and PUT with the body `{"zzzUnknown":1}` confirms §58W's list of open question 9: 82 strict bodies (an unknown field at `(body)`), four non-strict (`POST /financial-accounts`, `POST /property-references/link`, `POST /transactions`, `POST /imports/{importBatchId}/review-items/{reviewItemId}/resolve`), five commands that read no body (`…/financial-accounts/{id}/close`, `…/property-references/{id}/refresh`, `…/transactions/{id}/confirm`, `…/transactions/{id}/restore`, `…/parties/{partyId}/external-references/{externalReferenceId}/end`) and the bank import's multipart metadata (`passthrough`, by design): ten routes, not twelve.

# 58X. Unknown Body Fields Named and Refused (VC-X-69, implemented: no migration)

**Status:** **implemented** (VC-X-69; no migration; "As implemented (VC-X-69)" at the end of this section). The nine open questions were decided **as proposed** (Entscheidung des Projektinhabers, 2026-11-10; "Decided" at the end of this section), so every rule marked **Proposal** below is the rule. Backlog VC-X-69 was created by the owner's decision on §58W open question 9 (Entscheidung des Projektinhabers, 2026-11-09; "The decided basis (verbatim)" below) and comes directly after VC-X-61 and before `webapps/cockpit` (Version 1) by the owner's order of the same day.

**What it amends:** the body handling of the JSON commands, the 92 `POST` and `PUT` routes of `docs/development/api-inventory.md` but the bank import (multipart, open question 5). An unknown body field is answered as an unknown query parameter is since VC-X-61 (§58W rule 2): `400 VALIDATION_ERROR`, one entry per unknown field, `field` = the field's name, `code: "INVALID_FORMAT"` (open questions 1 and 2), instead of today's one `field: "(body)"` for every unknown field of the top level and the container's path (`splits.0`) for every unknown field of a nested object. The four bodies that silently drop an unknown field today and the shared amount objects that do the same inside every body become strict; the five commands that read no body refuse a non-empty one. §90's shape is unchanged.

**Unchanged guarantees:** the **status** of every refusal that exists today (`400 VALIDATION_ERROR`, `422 VALIDATION_ERROR` on the resolve of a review item, §32.2, §32.3a); every known field, its values, its rules and its own refusal (`REQUIRED`, `INVALID_FORMAT`, `NOT_ALLOWED`, `NOT_SUPPORTED`, `OUT_OF_RANGE`, the money codes, the route codes), including the fields a body knows only to refuse them (`documentId` `NOT_SUPPORTED`, the fixed fields of an amend `NOT_ALLOWED`, `splits.0.direction` `NOT_ALLOWED`); `(body)` for an error of the whole body (an array, an empty amend: `REQUIRED`); the answers to malformed JSON (`400`, "not valid JSON") and to an oversized body (`413`); every response body of a request that sends only known fields; every money sum, every figure, every AuditRecord; Realm isolation (the body check runs after the access check, before any read, as today). No migration, no new route, no new error code (open question 2). VC-X-61's query handling (§58W) is unchanged. `docs/development/ui-guide.md` is not touched by this spec.

**Why a section of its own, after §58W:** VC-X-69 is a backlog item of its own; its number is the next free letter (verified on main 20e8f13 and on every remote branch: §58W is the last §58 letter, and no branch carries a §58X).

### The decided basis (verbatim)

The owner's answer to §58W open question 9 (Entscheidung des Projektinhabers, 2026-11-09):

> 9. **Unbekannte Body-Felder:** eigene Backlog-Zeile, **VC-X-69**, direkt nach VC-X-61 und vor VC-X-65 (Zod 4). Begründung: Version 1 der UI nutzt `POST /transactions` und das Auflösen der Klärfälle, zwei der vier nicht-strikten Bodies, und das Zod-4-Argument gilt für die Body-Übersetzung genauso. Meine Tendenz für die Spec: unbekannte Felder benannt ablehnen, die vier Bodies strikt machen, ein nicht-leerer Body auf den fünf bodylosen Kommandos als unbekannte Felder ablehnen, ein leeres Objekt oder kein Body bleibt erlaubt. VC-X-61 ändert kein Body-Handling.

And on the order of the error kinds (the same day, question 6):

> 6. **Reihenfolge der Fehler:** Pfad und Query in einer Antwort, Body erst wenn beide gültig sind.

The owner's order of the work (the same day): „Reihenfolge: **VC-X-61 → VC-X-69 → webapps/cockpit (Version 1) → die vier Hauptversionen.**“ The tendency is the proposal of this section; the open questions below are the points it leaves open.

### As the code stands (main 20e8f13; paths relative to `services/de-backend/src/api/`)

Read from the code and checked by a probe against the app as `createApp` builds it, with every command rejecting and counted (`app.test-support.ts`'s `unusedCommands`, the harness of `query-parameters.test.ts`): each of the 92 `POST`/`PUT` routes with valid path ids, once with `{"zzzUnknown":1,"yyyUnknown":2}` and once with `{}`; each with malformed path ids and an unknown field; the five bodyless commands and five commands with an optional body with thirteen body variants each; unknown fields inside nested objects and arrays; the bank import's adapter options. A route that does not refuse reaches its rejecting command (`500`); one that refuses answers `400` (or `422`) before. The probe is not committed; the implementation's generic test ("Tests the implementation needs" (1)) is the same walk.

**(a) 82 of 92 refuse an unknown top-level field, as `(body)`.** Each parses `req.body` with its own strict zod schema and answers through `fieldErrors` (`validation.ts`), which writes an issue without a path, and so zod's `unrecognized_keys` at the top level, as `field: "(body)"`. The names are lost and several unknown fields are **one** entry: `{"zzzUnknown":1,"yyyUnknown":2}` answers `[{ "field": "(body)", "code": "INVALID_FORMAT" }]`, after the schema's own errors (`POST /parties` with `{"zzz":1,"partyType":"X","yyy":2}`: `partyType` `INVALID_FORMAT`, `displayName` `REQUIRED`, then `(body)`). `__proto__`, `constructor` and a key that differs only in case (`Reason` beside `reason`) are unknown fields like any other (JSON parsing makes `__proto__` an own key).

**(b) Four bodies are not strict** and silently drop an unknown field (zod's default strips): `POST /financial-accounts` (`financial-accounts.ts`, `createBody`), `POST /property-references/link` (`property-references.ts`, `linkBody`), `POST /transactions` (`transaction-dto.ts`, `createBody`) and `POST /imports/{importBatchId}/review-items/{reviewItemId}/resolve` (`imports.ts`, `resolveBody`). With valid known fields and `"zzz":1` each reaches its command without `zzz`; with only `{"zzz":1}` each answers its `REQUIRED` fields and nothing about `zzz` (the resolve with `422`, §32.2).

**(c) Five commands read no body.** `POST /financial-accounts/{financialAccountId}/close`, `POST /property-references/{propertyReferenceId}/refresh`, `POST /transactions/{transactionId}/confirm`, `POST /transactions/{transactionId}/restore` and `POST /parties/{partyId}/external-references/{externalReferenceId}/end` register no JSON parser, so the body is never read: no body, `{}`, `{"zzz":1}`, `[]`, `null`, `"x"`, `1`, whitespace, malformed JSON (`{"a":`), a `text/plain` and a form body all reach the command alike.

**(d) Unknown fields inside nested objects are named by their container, not by themselves.** zod reports an unknown key of a nested strict object at the object's path, so `fieldErrors` writes the container: `PUT /transactions/{id}/splits` with an unknown `zzz` in the first split answers `{ "field": "splits.0", "code": "INVALID_FORMAT" }`; two unknown fields in the second split are one entry `splits.1`; the same on `instalments.0` (`POST /weg-memberships/{id}/special-assessments`), `rentDueDays.0` (`POST /rental-contract-references`), `replacement` and `replacement.splits.0` (`POST /transactions/{id}/correct`). Every other error of a nested field already carries the full dotted path with the array index (`splits.0.direction` `NOT_ALLOWED`, `splits.0.amount` `REQUIRED`, `instalments.0.position`, `rentDueDays.0.day`, `replacement.splits.0.amount.currency`): the index is the existing convention for body fields, unlike the query's comma lists (§58W decision 7).

**(e) The amount objects are not strict anywhere.** `money` and `signedMoney` (`validation.ts`) and `positiveEur` (`tax-classification-performance.ts`), the `{ amount, currency }` of every body with an amount, strip an unknown key: `{"amount":{"amount":"1.00","currency":"EUR","zzz":1}}` reaches the command as `{ amount: "1.00", currency: "EUR" }`, in the splits, in `POST /transactions`, in `correct`'s replacement and in every other body with an amount. A scan of every `z.object` in the production files of `src/api/` finds no other non-strict object in a body (the query schemas are strict by `readQuery` since VC-X-61; the bank import's metadata is (g)).

**(f) Path and body errors.** 76 of the 92 routes have a path id whose format is checked. With a malformed id and an unknown body field, 71 answer the path's errors only (the body is read after the path), **five answer both in one answer**: `POST /property-references/{propertyReferenceId}/tax-years/{year}/acknowledgements`, `POST …/acknowledgements/{acknowledgementId}/withdraw` (§58E), `POST /loans/{loanId}/allocations/{allocationSetId}/tax-confirmations`, `POST …/tax-confirmations/{confirmationId}/withdraw` (also §58E) and `POST /depreciation-assets/{assetId}/schedule-versions` (§60), the routes of §58W "As implemented (VC-X-61)" 4: e.g. `[assetId, throughYear REQUIRED, reason REQUIRED, expectedInputFingerprint REQUIRED, (body)]`. With a refused query they already answer path and query only (VC-X-61).

**(g) The bank import's metadata** (`POST /imports/bank-transactions`, multipart, §32.1a): the route checks `financialAccountId`, `adapterId`, `adapterVersion` and passes every other key on as the adapter's options (`.passthrough()`, by design: the options belong to the adapter, §32.1, §32.4). The adapter `generic-csv` (versions 1 and 2) checks its options strictly: an unknown key is refused as a file-level error, `400 IMPORT_ERROR` with `reason: "INVALID_OPTIONS"`, before anything is stored, with the message `Invalid adapter options: (options)` for an unknown top-level key (the name lost) and `…: columnMapping` for an unknown key of the mapping (the container). So an unknown metadata key is not kept; it is refused, under another code and without its name.

**(h) Body variants on the commands with a body.** Ten of the 82 strict commands accept an empty body (all fields optional): `…/acquisitions/{id}/confirm`, `…/construction-period-interest/{id}/amend`, `…/rent-reconciliations/{id}/confirm`, `…/remove-from-mre`, `…/write-back-to-mre`, `…/rental-contract-references/{id}/amend`, `…/security-deposits/{id}/reopen`, `…/tax-classifications/{id}/advisor-confirm`, `…/tax-classifications/{id}/confirm`, `…/weg-annual-statements/{id}/confirm`. On them, as on every JSON command (`express.json`, strict mode): no body, an empty body with `Content-Type: application/json` and `{}` are the empty object; `null`, `"x"`, `1`, a whitespace-only body and malformed JSON are `400` "not valid JSON" (no fields); `[]` is `(body)` `INVALID_FORMAT`; a body with another content type (`text/plain`, a form) is not read and counts as no body.

**(i) JSON's own edge cases.** A key given twice (`{"reason":"x","reason":"y"}`) is not seen: `JSON.parse` keeps the last value, and the command receives `reason: "y"`. Keys that look like array indices come first in a parsed object (`{"zzz":1,"aaa":2,"1":3}` is iterated `1`, `zzz`, `aaa`).

**Totals:** of the 92 `POST`/`PUT` routes, **82 refuse** an unknown top-level field without naming it (`(body)`), **4 drop it**, **5 never read the body**, and the bank import refuses an unknown metadata key as `IMPORT_ERROR`; inside a body, an unknown field of a nested object is named by its container, and one of an amount object is dropped on every route with an amount.

**Existing tests:** `(body)` stands as a field value (`'(body)'`) in 17 lines of 12 test files on main 20e8f13 (a plain search for `(body)` also matches request helpers such as `JSON.stringify(body)`, 128 lines in 70 files, which are not assertions); some are unknown fields (they change to the name), some are errors of the whole body (they stay). The implementation's full run sorts them and lists the changed files.

### The rule (proposal)

1. **An unknown body field is named**, as an unknown query parameter is (§58W rule 2): `400 VALIDATION_ERROR` (on the resolve of a review item `422`, the route's body status, §32.2, §32.3a), one `{ "field": "<path>", "code": "INVALID_FORMAT" }` per unknown field. `<path>` is the field's dotted path as sent: `zzz` at the top level, `replacement.zzz` in a nested object, `splits.0.zzz` in the first item of an array, `splits.0.amount.zzz` in an amount (open question 1). No new error code (open question 2).
2. **Every object of every JSON body is strict**: the four bodies of (b) and the amount objects of (e) become strict; a body schema without an unknown-key check fails the generic test (open question 6).
3. **The five bodyless commands** check their body against the empty object: no body, an empty body and `{}` stay allowed; any field in it is an unknown field and named (`{"zzz":1}` answers `field: "zzz"`); the other variants answer as on every JSON command today ((h); open question 4).
4. **Path, query and body:** a body is read only after its path and query are valid, on every command (§58W decision 6); the five routes of (f) change to that order (open question 3).
5. **Order of the entries:** the schema's own errors on known fields first, in the order zod reports them today, then one entry per unknown field in the order of the parsed document, depth first (open question 7).
6. **One mechanism**: `readBody(schema, req)` in `validation.ts`, the only reader of `req.body` in `src/api/`, beside `readQuery` (open question 6).

### Edge cases (proposal)

- **Several unknown fields in one object** are several entries (`splits.1.zzz`, `splits.1.yyy`), not one.
- **An unknown field inside an unknown field** is not descended into: `{"zzz":{"a":1}}` is `zzz` alone.
- **An unknown field beside a refused known one:** both, the known one with its own code first (`splits.0.direction` `NOT_ALLOWED`, then `splits.0.zzz`).
- **Known names with their own refusal** (`documentId` `NOT_SUPPORTED`, the fixed fields of an amend `NOT_ALLOWED`, `rentalContractReferenceId` on `POST /transactions`) are not unknown and keep their code.
- **Prototype names and case:** `__proto__`, `constructor`, `toString` and `Reason` beside `reason` are unknown fields, named as sent.
- **A key with a dot or the empty key:** named as sent inside the path (`{"a.b":1}` is `a.b`, `{"":1}` is `""`); the dotted path is not escaped (no body schema has a key with a dot, so a known path is never ambiguous).
- **A key given twice** stays as JSON parsing reads it (last value wins; open question 9).
- **The whole body:** `[]` and a scalar where an object is expected stay `(body)` `INVALID_FORMAT`; malformed JSON, `null` and a whitespace-only body stay `400` "not valid JSON", without fields; an oversized body stays `413`.
- **Another content type** (`text/plain`, a form) is not read and counts as no body, on every command as today (open question 4).
- **Realm and history:** a refused body reaches no use case, writes no row and no AuditRecord, calls no MRE.

### Effect on existing clients and tests

- **Clients:** no UI exists yet; the clients are the acceptance tests and manual calls. A client that sends only known fields sees no change. **What changes:** on 82 routes the field of an unknown top-level field changes from `(body)` to its name (one entry per field); on every route with a nested object the field of an unknown nested field changes from the container (`splits.0`) to its path (`splits.0.zzz`); on the four routes of (b) and on every amount an unknown field answered `200`/`201` is now refused; on the five routes of (c) a body with a field, `[]`, `null`, a scalar or malformed JSON, ignored until now, is now refused; on the five routes of (f) a malformed path id is answered without the body's errors.
- **Existing tests that change:** the `(body)` assertions of unknown fields (the full run lists them), and any test that sends a field a body does not know (each is a test bug, now visible, or a field the spec forgot, which the implementation reports and does not add silently).
- **The api-inventory** is unchanged: no route is added or removed.

### Tests the implementation needs

1. **The generic test over the route inventory** (`src/api/body-fields.test.ts`, no database, the harness of `query-parameters.test.ts`): for **every** `POST` and `PUT` but the bank import, with valid path ids, `{"zzz":1,"yyy":2}` answers `400` (`422` on the resolve) whose fields end with exactly `zzz` and `yyy`, `INVALID_FORMAT`, and no command was called. A new command without `readBody` fails it. The bank import is exempted by a literal of one path, compared with the inventory.
2. **Every schema strict:** `readBody` (or the test, open question 6) walks each registered body schema and fails on a non-strict object anywhere in it, the amounts included; a schema not registered fails test 1.
3. **Nested naming:** `splits.0.zzz`, `splits.1.zzz` and `splits.1.yyy`, `splits.0.amount.zzz`, `replacement.zzz`, `replacement.splits.0.zzz`, `instalments.0.zzz`, `rentDueDays.0.zzz`, `amount.zzz` on `POST /transactions`, each exact, beside the known errors in rule 5's order.
4. **The four bodies of (b):** valid known fields plus `zzz` are refused, and without `zzz` they reach the command with today's arguments (a spy).
5. **The five bodyless commands:** a table of body variants (none, empty with a JSON content type, `{}`, `{"zzz":1}`, `{"zzz":1,"yyy":2}`, `[]`, `null`, `"x"`, `1`, whitespace, malformed JSON, `text/plain`, a form) with the answer of question 4 each, and the allowed ones reaching the command with today's arguments.
6. **Order:** a malformed path id with an unknown body field on each of the five routes of (f) gives the path's errors only; a refused query with an unknown body field gives the query's errors only (VC-X-61 unchanged); the schema's own errors before the unknown fields; several unknown fields in document order.
7. **Edge cases:** `__proto__`, `constructor`, `Reason`, `a.b`, the empty key, an unknown field inside an unknown field, a key given twice.
8. **No read, no write:** in one E2E test through the wired app, for one command per module, a refused body leaves every table's row count and numeric sums, `audit_record` included, unchanged and calls no MRE, the same for Realm A and Realm B.
9. **A guard against raw reads:** VC-X-61's `no-restricted-syntax` rule extended to `.body` on a request in the production files of `src/api/` but `validation.ts`; `architecture.test.ts` checks that it stands.

### Mutations (each applied alone, restored byte for byte)

| Mutation | Expected red |
|---|---|
| one command's `readBody` call replaced by `schema.safeParse(req.body)` | tests 1, 9 |
| `POST /transactions`' body back to non-strict | tests 1, 2, 4 |
| `money` back to non-strict | tests 2, 3 |
| the translation back to `fieldErrors` (`(body)`, `splits.0`) | tests 1, 3 |
| the index dropped from a nested path (`splits.zzz`) | test 3 |
| one bodyless command without `readBody` | tests 1, 5 |
| the body of a §58E acknowledgement read before its path check | test 6 |
| unknown fields before the schema's own errors | test 6 |
| the bank import's exemption widened to a second path | test 1 |

### Release note

*Every command now names a body field it does not know: `400 VALIDATION_ERROR` with one entry per unknown field (`{ "field": "zzz", "code": "INVALID_FORMAT" }`, inside a list with the item's index: `splits.0.zzz`), as unknown query parameters are named since VC-X-61. Until now most commands answered `"(body)"` for any number of unknown fields, an unknown field inside a split was answered as `splits.0`, and `POST /transactions`, `POST /financial-accounts`, `POST /property-references/link`, the resolve of a review item and every amount object silently dropped it. The five commands without a body (`…/close` of a financial account, `…/refresh`, `…/confirm` and `…/restore` of a transaction, `…/end` of an external reference) now refuse a body with fields; no body or `{}` stays allowed. A client that sends only the documented fields sees no change.*

### Open questions (decided)

1. **The name of an unknown field.** **Proposal:** the dotted path as sent, with the array index: `zzz`, `replacement.zzz`, `splits.0.zzz`, `splits.0.amount.zzz`. Every other error of a nested body field already reads so ((d): `splits.0.direction`, `instalments.0.position`), and a body array holds objects the client built one by one: the index says which split, instalment or cost line is wrong, which a UI needs to mark the row. The query's comma lists (§58W decision 7) are different: one string, whose index the client never sees. **Alternatives:** (a) without the index (`splits.zzz`), consistent with the query's lists but losing the item; (b) the container with the key in a further detail (`{ "field": "splits.0", "code": "INVALID_FORMAT", "key": "zzz" }`), a change of §90's shape.
2. **The code.** **Proposal:** `INVALID_FORMAT`, as the query since VC-X-61 (§58W decision 3) and as the body today; the UI recognises "unknown" because it does not know the field's name itself. The status stays the route's own (`400`, the resolve `422`). **Alternatives:** (a) a new code `UNKNOWN_FIELD` for bodies (then also for the query, for consistency: a change of VC-X-61's answer); (b) the resolve of a review item answers an unknown field with `400` (unknown fields are malformed requests, not content), its known fields keep `422`.
3. **The five routes that answer path and body errors together** ((f): the two acknowledgement commands, the two tax-confirmation commands, `POST /depreciation-assets/{assetId}/schedule-versions`; asked on #316 and deferred to VC-X-69). **Proposal:** yes, as part of VC-X-69: the body is read only after a valid path, as on the other 71 routes with a path id and as §58W decision 6 says („Body erst wenn beide gültig sind“); a malformed id and a bad body then answer the id alone. **Alternatives:** (a) these five keep their combined answer (documented as an exception); (b) the reverse: every command reports path and body together (against decision 6).
4. **What counts as an empty body on the five bodyless commands.** **Proposal:** as on the ten commands with an optional body today ((h)): allowed are no body, an empty body with a JSON content type and `{}`; refused are a body with fields (each named, `INVALID_FORMAT`), `[]` and a scalar as `(body)` `INVALID_FORMAT`, `null`, a whitespace-only body and malformed JSON as `400` "not valid JSON", a body over 16 KiB (the limit of the other commands without much to carry) as `413`; a body with another content type is not read, as on every command. The five commands get the same `express.json` as every other command. **Alternatives:** (a) `null` and a whitespace-only body also allowed as empty (they carry no field; needs a parser setting of its own for these five); (b) a body with a non-JSON content type refused (`415 Unsupported Media Type`) on every command, not only these five (a change of every command, beyond the owner's tendency).
5. **The bank import's metadata.** **Proposal:** the route stays as it is, by design (§32.1, §32.4): it knows only `financialAccountId`, `adapterId` and `adapterVersion` and passes every other key to the adapter, which owns its options and already refuses an unknown one before anything is stored ((g), `400 IMPORT_ERROR`, `INVALID_OPTIONS`). Within VC-X-69 only the adapter's message names the key instead of its container (`Invalid adapter options: zzz`, `…: columnMapping.zzz`), a text change, not a contract change. **Alternatives:** (a) unchanged entirely, the message too; (b) the route checks the options against the selected adapter's schema itself and answers `400 VALIDATION_ERROR` with `metadata.zzz` (a second place that knows the adapter's options, and a changed code for an existing refusal).
6. **The mechanism.** **Proposal:** `readBody(schema, req)` in `validation.ts`, the twin of `readQuery`: the only reader of `req.body` in `src/api/` (the lint rule extended), it parses with the route's schema and translates the issues in one place, an `unrecognized_keys` issue into one entry per key with its full path, everything else as `fieldErrors` does today. It checks once per schema (cached, like `readQuery`'s known keys) that every object in the schema is strict and throws otherwise, so a non-strict body cannot be registered; `EMPTY_BODY` (`z.object({}).strict()`) serves the five bodyless commands. The generic test over the inventory (test 1) proves every command calls it. With VC-X-65 (Zod 4) the issue shape changes in this one function. **Alternatives:** (a) only strict zod objects everywhere (`.strict()` written per schema, the amounts too) and a `bodyErrors` translation, enforced by the generic test alone: no shared reader, but the strictness of a nested object is only found by a test that sends it; (b) a per-route middleware `body(schema)` (runs before the handler, so the path could not be checked first: against rule 4).
7. **The order of the entries.** **Proposal:** the schema's own errors first, in zod's order as today, then the unknown fields in the order of the parsed document, depth first (as §58W: own errors, then the unknown keys in order of appearance). A key that looks like an array index comes first in a parsed object ((i)); the order is the parser's, not the bytes'. **Alternatives:** (a) zod's own order (the unknown keys of a nested object before the known errors of its parent, as zod reports them); (b) the unknown fields first.
8. **Scope and order of the work.** **Proposal:** one PR, no migration, before `webapps/cockpit` (Version 1) and before VC-X-65 (Zod 4), as the owner's order says: `readBody`, `EMPTY_BODY` and the translation in `validation.ts`; the four bodies, the three amount objects and the five bodyless commands; the five routes of (f); every command switched to `readBody`; the generic test and the lint rule; the bank adapter's message; the sentences of api-design that name `(body)` for an unknown field rewritten. **Alternatives:** (a) two PRs (first the naming and the four bodies, which Version 1 of the UI uses; then the bodyless commands, the amounts and the five routes of (f)); (b) the bodyless commands and the five routes of (f) left for later.
9. **A key given twice in a JSON body.** **Proposal:** unchanged: JSON parsing keeps the last value, as RFC 8259 permits ("names … SHOULD be unique"); detecting it needs a parser of its own, which is more than VC-X-69 (the query's repeated keys, §58W decision 5, are a different case: there the parser shows them). **Alternative:** refuse it like a repeated query key (`INVALID_FORMAT` on the name), with a JSON parser that reports duplicates.

### What does not change

The query handling of VC-X-61 (§58W) and its answers; the status of every existing refusal; the answers to malformed JSON, `null`, a whitespace-only body and an oversized body on the commands that read a body; `(body)` for an error of the whole body; every known field's rules and codes; the bank import's route and its answer `IMPORT_ERROR` to an unknown option; the body limits of each route (1, 16, 32, 64 or 256 KiB); the api-inventory; every response of a request with only known fields; money sums, AuditRecords and Realm isolation; `docs/development/ui-guide.md`.

### Decided (Entscheidung des Projektinhabers, 2026-11-10)

All nine open questions **as proposed**, and the empty query key of #316 as implemented. The owner's answers, verbatim:

> Alle neun **wie vorgeschlagen**.
>
> 1. **Name:** gepunkteter Pfad mit Array-Index (`splits.0.zzz`, `splits.0.amount.zzz`). Der Index ist die bestehende Konvention aller Body-Fehler und sagt der UI, welche Zeile zu markieren ist. Die Komma-Listen der Query sind ein anderer Fall.
> 2. **Code:** `INVALID_FORMAT`, kein neuer Code. Der Status bleibt der der Route, also `422` auf dem Resolve eines Klärfalls. Ein gespaltener Status auf derselben Route wäre für die UI schlechter als ein einheitlicher.
> 3. **Die fünf Kommandos mit gemeinsamer Pfad-Body-Antwort:** ja, in VC-X-69 auf die allgemeine Reihenfolge bringen, Body erst nach gültigem Pfad. Das ist zugleich die Antwort auf Frage 1 aus #316.
> 4. **Leerer Body auf den fünf bodylosen Kommandos:** wie die zehn Kommandos mit optionalem Body heute. Erlaubt: kein Body, leerer JSON-Body, `{}`. Abgelehnt: Felder benannt, `[]` und Skalare als `(body)`, `null`, Whitespace und kaputtes JSON als „not valid JSON“, über 16 KiB `413`. Keine `415`-Änderung an allen Kommandos.
> 5. **Bank-Import:** Route bleibt, der Adapter besitzt seine Optionen. Nur die Meldung nennt den Schlüssel statt des Containers.
> 6. **Mechanismus:** `readBody(schema, req)` als Zwilling von `readQuery`, einzige Leserin von `req.body`, Striktheitsprüfung je Schema beim ersten Aufruf, `EMPTY_BODY` für die fünf Kommandos, Lint-Regel erweitert.
> 7. **Reihenfolge der Einträge:** eigene Fehler des Schemas zuerst, dann die unbekannten Felder in Dokumentreihenfolge, tiefe zuerst.
> 8. **Umfang:** ein PR, keine Migration, vor `webapps/cockpit` und vor VC-X-65.
> 9. **Doppelter Schlüssel im JSON:** unverändert, der letzte Wert gewinnt. Ein eigener Parser ist mehr als VC-X-69 wert; `JSON.stringify` einer UI erzeugt nie doppelte Schlüssel.

And on the empty query key (`?=1`, asked on #316), verbatim:

> **Bleibt `field: ""`, wie umgesetzt.** Begründung: §58W Regel 2 sagt „der Name, wie gesendet“, und der leere Schlüssel ist genau das. Ein Marker wie `(empty)` könnte mit einem tatsächlich so benannten Parameter kollidieren und wäre ein zweiter Sonderwert neben `(body)`. §58X behandelt den leeren Body-Schlüssel `{"":1}` bereits gleich als `""`; Query und Body bleiben so konsistent. Bitte den Satz in §58W „As implemented“ so stehen lassen und in §58X als Entscheidung eintragen.

So the empty key is `field: ""` in the query (§58W "As implemented (VC-X-61)" 9, unchanged) and in the body (`{"":1}` answers `field: ""`; nested `splits.0.`), and the order of the work stays „VC-X-69 → Integrations-Gate als erster Schritt von `webapps/cockpit` → Durchstich 1 bis 7“ (the same answer). Every **Proposal** above is therefore the rule; the implementation follows it with the readings and deviations below.

### As implemented (VC-X-69)

No migration, no new route, no new error code; `yarn api:inventory:check` unchanged (174 routes, method and path only).

1. **`readBody(schema, req, also?)`** (`services/de-backend/src/api/validation.ts`) is the only reader of a request's body in `src/api/` (decision 6): 86 calls in 29 route files cover the 91 JSON commands (a helper registers several routes: §57's three review steps, §59E's three record changes, §37.4's write-back and removal). It parses `req.body`, which the route's `express.json` has filled (no body and an empty body are `{}`; malformed JSON, `null`, a scalar, whitespace and an oversized body never reach the handler), and returns `{ ok: true, data }` or `{ ok: false, errors }`; the handler answers a refusal with its route's status (`sendValidationError`, `400`; the resolve of a review item `sendError(…, 422, …)`, decision 2). A route without a JSON parser (`req.body` undefined) throws instead of reading an empty body.
2. **The strictness check** (decision 6, review hint of #317): at the first request with a schema, `assertStrictBody` walks it and throws (`500` on that request; the generic test finds it on every route) unless every object anywhere in it is `.strict()` without a catch-all. It descends through `ZodEffects` (transform, refine, superRefine, preprocess), `ZodOptional`, `ZodNullable`, `ZodDefault`, `ZodCatch`, `ZodReadonly`, `ZodBranded`, `ZodPipeline`, `ZodArray`, `ZodSet`, `ZodUnion`, `ZodDiscriminatedUnion`, `ZodIntersection`, `ZodRecord`, `ZodMap`, `ZodTuple` (items and rest), `ZodPromise` and `ZodLazy` (each schema once, so a recursive one terminates); the primitive types are leaves, and **any other type throws** (`cannot check a … for strictness`), so a wrapper zod adds later (VC-X-65, Zod 4) cannot hide an object. A schema found strict is remembered (a `WeakSet`), one that is not is checked again on every request. The four bodies of (b) and the three amount objects of (e) (`money`, `signedMoney`, `positiveEur`) are `.strict()`; no other body schema needed a change (the probe of "As the code stands" was right).
3. **The answer** (decisions 1, 2, 7): zod's issues but `unrecognized_keys`, in zod's order, as before (`fieldErrors`' rules: a missing field `REQUIRED`, a route's own code, else `INVALID_FORMAT`; an issue without a path `(body)`); then the errors of `also` (below); then one `{ "field": "<path>", "code": "INVALID_FORMAT" }` per unknown key, the path the key's own (`zzz`, `replacement.zzz`, `splits.0.zzz`, `splits.0.amount.zzz`), in the order of the parsed document, depth first: the body is walked with `Object.keys` (an index-like key first, as the parser iterates it), an unknown key is named and not descended into. Paths are compared as key lists, so a key with a dot (`{"a.b":1}`) is named `a.b` without ambiguity; the empty key is `""` (the decision on `?=1`). `fieldErrors` stays for what is not a JSON body (the path of `GET /rent-reconciliations/terms/…`, the bank import's multipart metadata).
4. **`also`, reading:** `POST /acquisitions/{id}/costs/{costId}/classifications` checks an advisor without `ADVISOR_CONFIRMED` on the raw body beside the schema (§59D: reported with every other field error, which a zod refinement would skip once a field failed). It read `req.body` itself; it now passes the check to `readBody` as `also`, whose errors come after the schema's own and before the unknown fields (rule 5). Its answers with known fields are unchanged.
5. **The five commands without a body** (decision 4, rule 3): `POST …/financial-accounts/{id}/close`, `…/property-references/{id}/refresh`, `…/transactions/{id}/confirm`, `…/transactions/{id}/restore` and `…/parties/{partyId}/external-references/{externalReferenceId}/end` register `express.json({ limit: '16kb' })` and read `EMPTY_BODY` (`z.object({}).strict()`) after their path, `If-Match` and query checks. No body, an empty body with a JSON content type and `{}` reach the command with the arguments of no body; a field is named (`zzz`); `[]` is `(body)` `INVALID_FORMAT`; `null`, `"x"`, `1`, whitespace and malformed JSON are `400` "not valid JSON"; more than 16 KiB is `413`; a `text/plain` or form body is not read, as on every command (no `415`). As on every JSON command (§58W "As implemented (VC-X-61)" 5), a malformed or oversized body is answered before the handler, so on these five it now comes before a malformed path id. `POST /weg-annual-statements/{id}/confirm`, which read an inline `z.object({}).strict().optional()`, reads `EMPTY_BODY` too (same answers).
6. **Path before body on the five routes of (f)** (decision 3, rule 4): the two acknowledgement commands, the two tax-confirmation commands and `POST /depreciation-assets/{assetId}/schedule-versions` answer a malformed path id (with a refused query's errors, §58W rule 5) before they read the body; a valid path and a bad body answer the body's errors alone. Every JSON command now reads its body after its path and query (the generic test: a malformed id and an unknown field answer the path only on all 76 routes with a checked path id).
7. **Reading (split codes):** `PUT /transactions/{id}/splits` and `correct` map a split's known field to its own code by the field's last key (`direction` `NOT_ALLOWED`, `wegId` … `NOT_SUPPORTED`). That mapping now applies only to a field directly in a split (`…splits.<n>.<key>`), so an unknown field of the same name elsewhere keeps `INVALID_FORMAT` (`direction` beside `splits`, `splits.0.amount.direction`). No answer with known fields changes.
8. **Reading (an amount with an unknown key):** zod does not run an object's transform while the object has an unknown key, so `{"amount":"1.234","currency":"EUR","zzz":1}` answers `amount.zzz` alone, without `SCALE_EXCEEDED`; the amount's own codes come once the unknown key is gone. The same holds for every object with a transform.
9. **The lint rule** (decision 6, test 9): VC-X-61's `no-restricted-syntax` block in `eslint.config.mjs` also refuses `.body`, `['body']` and a destructured `body` in the production files of `src/api/` but `validation.ts`; `architecture.test.ts` checks the six selectors and scans the same files' source for both members. A destructured `body` is refused whatever it destructures, so `construction-period-interest.ts`'s record-change helper names its parsed fields `fields`.
10. **The bank import** (decision 5): the route and its answers are unchanged; `generic-csv` (versions 1 and 2) names an unknown option by its key: `Invalid adapter options: zzz, yyy`, `…: columnMapping.iban2` (until VC-X-69 `(options)` and `columnMapping`). A text change of `400 IMPORT_ERROR` `INVALID_OPTIONS`, not a contract change.
11. **Edge cases as answered:** `__proto__` (also inside a split), `constructor`, `toString`, `hasOwnProperty` and `Reason` beside `reason` are named as sent; `{"a.b":1}` is `a.b`, `{"":1}` is `""`; `{"zzz":{"a":1}}` is `zzz` alone; 1,001 unknown fields are 1,001 entries; `{"zzz":1,"aaa":2,"1":3}` is `1`, `zzz`, `aaa`; a key given twice reaches the command with its last value (decision 9); a known field with its own refusal keeps its code and comes first (`rentalContractReferenceId` `NOT_SUPPORTED`, `splits.0.direction` `NOT_ALLOWED`, then the unknown field); an empty amend with an unknown field is `(body)` `REQUIRED`, then the field; `[]` and `[{"zzz":1}]` stay `(body)`.
12. **Tests:** `api/body-fields.test.ts` (the walk over `listRoutes(appForInventory())`: 92 POST and PUT, the bank import exempted by a literal of one path; `{"zzz":1,"yyy":2}` with valid ids ends with exactly `zzz`, `yyy` on all 91, with the route's status, no command called, never an unknown field at `(body)`; the five bodyless exact; with `{}` no route names `zzz` and exactly 15 commands reach their command; a malformed path id with an unknown field answers the path only on all 76 routes with a checked id), `api/body-fields-rules.test.ts` (the names with index on every nesting the spec lists, the amounts of `money`, `signedMoney`, `positiveEur` and a performance's progress point; the codes and statuses; the order at the top and nested; the edge cases; the four bodies of (b) with a spy of the arguments; the thirteen body variants on each of the five bodyless commands, the allowed ones with the arguments of no body; 16 KiB exact (413 one byte over, the unknown field named at the limit); the five routes of (f) path first and body after; query before body), `api/body-strictness.test.ts` (one deliberately non-strict schema per wrapper type, 26 rows, each found, its strict twin passing; passthrough, strip and a catch-all; a recursive lazy schema; an unknown type; the three amounts and `EMPTY_BODY`; `readBody` refusing a non-strict schema on every request, a route without a parser, the order own–`also`–unknown), `integrations/bank-import/generic-csv.test.ts` (the message), and `body-fields-unchanged.e2e.test.ts` (42 commands of every kind with known fields, recorded on main ff680ba before the change, `body-fields-golden/before-vc-x-69.json`, answer byte for byte: status, content type, `Location`, `ETag` and body once ids are names and instants a marker; among them `POST /transactions`, `PUT …/splits` with two splits, `correct` with a replacement and its splits, the resolve of a review item (`SKIP`, `CREATE`, its `422`s), the four bodies of (b), the five commands of (f), the five bodyless commands with no body and with `{}`, and refusals of known fields; then 25 commands of every module with an unknown field, nested ones included, answered identically for Realm A and for Realm B, which owns none of the rows, with every table's row count and numeric sums, the AuditRecords row by row and the fake MRE's data calls unchanged). The shared walk (`api/route-walk.test-support.ts`: one table of path values, the counted app) is used by VC-X-61's `query-parameters.test.ts` too.
13. **Deviation (the record):** the golden record was taken on main ff680ba's production code with this PR's test file and one test-support option (`usePhase2App(name, { taxStatements: true })` wires §58E's statements into the Phase-2 harness, test only), the branch's first commit. No sample reads a list ordered by a name (the collation differs between CI and local databases), and the year of the §60 sample is a past one, so the record does not move with the date. The §58E and §60 samples answer their use case's refusal (`409 CHANGE_NOT_FLAGGED`, `404`, `409 NOTHING_TO_CONFIRM`, `409 RECORDING_NOT_ENABLED`, productive AfA recording staying disabled), not a success: the fixture has no flagged change and no set to confirm; they pass the body check and reach the use case, which is what the record compares. **Fix of VC-X-61's record:** the full run on 2026-11-10 found `query-parameters-unchanged.e2e.test.ts` red on a day other than its record day: the property export's file name (`objekt-P1-2026-11-09.json`) carries today's date and was not normalized. It is now marked like `kassenbuch-<today>` (one line in the test, one value in `before-vc-x-61.json`); no answer changed.
14. **Existing tests changed** (the full run confirms the spec's list): of the 17 `'(body)'` lines in 12 test files, 10 were unknown fields: 9 now name the field (`acquisition-cost-classifications`, `acquisition-costs` (2), `depreciation-assets`, `land-building-allocations`, `loan-debt`, `rental-contract-references`, `tax-classifications` (2)), and `transaction-lifecycle`'s amend with only `status` answers `(body)` `REQUIRED`, then `status`; the other 7 are errors of the whole body and stay. Seven container paths became the field's path (`depreciation-assets` `shorterUsefulLives.0.extra`, `depreciation-purchase-methods` `purchaseMethods.0.unknown`, `depreciation-separate-asset` `items.0.cost`, `land-building-allocations` `comparison.landShare`, `rental-contract-references` `rentDueDays.0.note`, `tax-classification-performance` `performance.extra`, `transaction-splits` `splits.0.colour`). `depreciation-schedule-versions.test.ts` asserted the combined path-and-body answer of (f); it now asserts the path alone and, with a valid id, the body's errors (`extra` named). One test sent a field a body does not know: `property-references.test.ts` linked with `extra: 'ignored'`, which the route dropped; it now asserts the refusal by name and links without it (a test bug made visible, not a field the spec forgot).
15. **Mutations** (each applied alone to a clean tree, restored byte for byte, checked by hash; the test files of item 12, the e2e one where named):

| # | Mutation | Red |
|---|---|---|
| M1 | one command reads req.body itself (POST /parties: schema.safeParse + fieldErrors) | `api/body-fields-rules.test.ts`, `api/body-fields.test.ts`, `architecture.test.ts` (4 tests; ESLint red) |
| M2 | POST /transactions body back to non-strict | `api/body-fields-rules.test.ts`, `api/body-fields.test.ts` (4 tests) |
| M3 | money back to non-strict | `api/body-fields-rules.test.ts`, `api/body-fields.test.ts`, `api/body-strictness.test.ts` (17 tests) |
| M4 | translation back to the container (unknown keys at the object path, (body) at the top) | `api/body-fields-rules.test.ts`, `api/body-fields.test.ts`, `api/body-strictness.test.ts` (52 tests) |
| M5 | the index dropped from a nested path (splits.zzz) | `api/body-fields-rules.test.ts` (11 tests) |
| M6 | one bodyless command without readBody (close of a financial account) | `api/body-fields-rules.test.ts`, `api/body-fields.test.ts` (4 tests) |
| M7 | the body of a §58E acknowledgement read before its path check | `api/body-fields-rules.test.ts`, `api/body-fields.test.ts` (2 tests) |
| M8 | unknown fields before the schema own errors | `api/body-fields-rules.test.ts`, `api/body-strictness.test.ts` (12 tests) |
| M9 | the bank import exemption widened to a second path | `api/body-fields.test.ts` (1 test) |
| M10 | ZodOptional removed from the recursion (treated as a leaf) | `api/body-strictness.test.ts` (3 tests) |
| M11 | ZodEffects removed from the recursion (treated as a leaf) | `api/body-strictness.test.ts` (6 tests) |
| M12 | ZodLazy removed from the recursion (treated as a leaf) | `api/body-strictness.test.ts` (2 tests) |
| M13 | ZodArray removed from the recursion (treated as a leaf) | `api/body-strictness.test.ts` (3 tests) |
| M14 | ZodUnion and ZodDiscriminatedUnion removed from the recursion | `api/body-strictness.test.ts` (3 tests) |
| M15 | the catch-all ignored in the strictness check | `api/body-strictness.test.ts` (1 test) |
| M16 | an unknown zod type passes instead of throwing | `api/body-strictness.test.ts` (1 test) |
| M17 | the strictness cached before the check (a non-strict schema passes its second request) | `api/body-strictness.test.ts` (1 test) |
| M18 | a missing JSON parser read as an empty body | `api/body-strictness.test.ts` (1 test) |
| M19 | the raw check after the unknown fields | `api/body-strictness.test.ts` (1 test) |
| M20 | splitFieldCode for any field again (an unknown direction becomes NOT_ALLOWED) | `api/body-fields-rules.test.ts` (1 test) |
| M21 | the bodyless commands without the 16 KiB limit (express.json default 100 KiB) | `api/body-fields-rules.test.ts` (1 test) |
| M22 | the adapter message names the container again | `integrations/bank-import/generic-csv.test.ts` (3 tests) |
| M23 | the body lint rule removed | `architecture.test.ts` (1 test) |
| M24 | the schema own errors in reverse order (a known-field answer changes) | `api/body-fields-rules.test.ts`, `api/body-strictness.test.ts`, `body-fields-unchanged.e2e.test.ts` (3 tests) |

All 24 red. M1's lint red is ESLint's `no-restricted-syntax` on `req.body`; M23 leaves ESLint green by construction and is caught by `architecture.test.ts`.

16. **Release note** (the spec's, with the bodyless commands' parser named, review of #317):

*Every command now names a body field it does not know: `400 VALIDATION_ERROR` with one entry per unknown field (`{ "field": "zzz", "code": "INVALID_FORMAT" }`, inside a list with the item's index: `splits.0.zzz`, inside an amount `splits.0.amount.zzz`), after the errors of the known fields, as unknown query parameters are named since VC-X-61; the resolve of a review item answers it with its `422`. Until now most commands answered `"(body)"` for any number of unknown fields, an unknown field inside a split was answered as `splits.0`, and `POST /transactions`, `POST /financial-accounts`, `POST /property-references/link`, the resolve of a review item and every amount object silently dropped it. The five commands without a body (`…/close` of a financial account, `…/refresh`, `…/confirm` and `…/restore` of a transaction, `…/end` of an external reference) now parse a JSON body like every other command, with a 16 KiB limit: a body with fields is refused by name, `[]` as `(body)`, `null`, a scalar, whitespace or malformed JSON as "not valid JSON", more than 16 KiB with `413`; no body, an empty body or `{}` stays allowed, and a non-JSON content type is still not read. The acknowledgement and tax-confirmation commands and `POST /depreciation-assets/{id}/schedule-versions` answer a malformed path id alone, without the body's errors. The bank import's message for an unknown adapter option names the option. A client that sends only the documented fields sees no change.*

**As implemented (VC-X-65, Zod 4):** no rule of this section changes, and no answer: every refusal and every accepted body answers byte for byte as under Zod 3 (`error-answers-unchanged.test.ts`, backlog VC-X-65). What changed is how item 2 above walks a schema: Zod 4 names its types by `def.type`, so `assertStrictBody` descends through `pipe` (a transform, `zod3.transform` and preprocessing are pipes), `optional`, `nullable`, `default`, `prefault`, `catch`, `readonly`, `nonoptional`, `promise`, `array`, `set`, `union` (discriminated ones too), `intersection`, `record`, `map`, `tuple` (items and rest) and `lazy`; a refinement is a check of the object itself and a brand a type only, so neither wraps anything; `transform` and `custom` (`zod3.number`) are leaves, and any other type still throws (`cannot check a file at (body) for strictness`). The translation of item 1 reads the code of an issue from `parse`'s error map (Zod 4 drops the input from a finished issue and reports a missing enumeration value as `invalid_value`), and `shared/zod3.ts` keeps Zod 3's parsing rules where Zod 4 would change an answer (backlog VC-X-65).

<a id="58y-three-informative-hints-from-the-tax-research-of-2026-12-13-vc-x-99-p1-p4-p9-implemented-no-migration"></a>

**§58Y. Three Informative Hints from the Tax Research of 2026-12-13 (VC-X-99 P1, P4, P9, implemented: no migration)** – moved to [`api/taxation.md`](api/taxation.md#58y-three-informative-hints-from-the-tax-research-of-2026-12-13-vc-x-99-p1-p4-p9-implemented-no-migration).

<a id="58za-the-use-of-a-property-per-year-reduced-rent-own-use-and-vacancy--21-abs-2-estg-vc-x-134-decided-a-migration-at-implementation"></a>

**§58ZA. The Use of a Property per Year: Reduced Rent, Own Use and Vacancy (§ 21 Abs. 2 EStG; VC-X-134, decided: a migration at implementation)** – in [`api/taxation.md`](api/taxation.md#58za-the-use-of-a-property-per-year-reduced-rent-own-use-and-vacancy--21-abs-2-estg-vc-x-134-decided-a-migration-at-implementation).

<a id="59-depreciation-asset-api-vc-8-01-implemented-migration-0049"></a>

**§59. Depreciation Asset API (VC-8-01, implemented: migration 0049)** – moved to [`api/depreciation.md`](api/depreciation.md#59-depreciation-asset-api-vc-8-01-implemented-migration-0049).

---

# 58Z. A Database Role of Its Own for the DE Backend (VC-X-63, implemented: no migration)

**Status:** **implemented** (VC-X-63, code PR #516). The project owner asked for this spec on 2026-12-16 (below, "The decided basis") and decided the eight open questions on 2026-12-17, all as proposed, with four additions ("Decided"); the rules below carry the additions. What was built and where it deviates: "As implemented (VC-X-63)", at the end of the section. Next: the changeover on the Mac mini (`betrieb.md` §9.5), which only the owner runs. This is ops hardening: the backend gets a role of its own with only the rights it needs, separate from the role that owns the schema and runs the migrations.

**What it amends:** `docker-compose.yml` (a one-shot service `de-migrate`; `de-backend`'s `DATABASE_URL`), `services/de-backend/src/main.ts` (no migration at start; a check of its own role), a new entry point `dist/migrate.js`, `.env.example`, `scripts/ops/backup.sh` and `scripts/ops/restore-de.sh` (comments and one hint, see question 2), `betrieb.md` §6, §7, §9.5, §9.6, §12, and CI's compose job. It completes what §58U decision 8 left open: 0076's guard protects `audit_record` against a bug in the service's own role, not against the role that owns the table, which can disable the trigger.

**Why §58Z:** the next free letter after §58Y, verified on main `886bc7f` and on every remote branch; the section sits next to §58U, whose decision 8 created the backlog row.

**Unchanged guarantees:** every route, DTO, status and error code; every table, trigger and CHECK (there is **no migration**: the rights are granted by a step that runs after the migrations, question 1); 0076's guard and ADR-037's immutability triggers stay as they are and now also bind the backend, which can no longer disable them; the backup's content and format (`pg_dump -Fc --no-owner --no-privileges` as today); Realm isolation; the pseudonymisation (§58U) and the erasure on request (§58U rule 8) keep working under the new role.

## The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-11-06, on §58U open question 8 (the origin of VC-X-63):

> „Die getrennte Datenbankrolle ohne `UPDATE`/`DELETE` wird eine eigene Backlog-Zeile für die Betriebshärtung, nicht jetzt.“

The owner's request for this spec, in the chat on 2026-12-16:

> „Nächster Spec-PR: ja, VC-X-63, die eigene Datenbankrolle. Seit dem 15.12. sind echte Mieterdaten freigegeben; eine Rolle für das DE-Backend mit den minimal nötigen Rechten, getrennt von der Migrationsrolle, ist die Härtung, die jetzt den größten Schutz für die geringste Änderung bringt, und sie hängt an keiner Steuerantwort. Offene Fragen im Spec-PR bitte mit Vorschlag, insbesondere: Migrationen weiter mit der Eigentümerrolle beim Start oder als eigener Schritt; wie die Rolle in .env.example, backup.sh und restore-de.sh auftaucht; Umstellungsweg für die laufende Installation auf dem Mac mini.“

## As the code stands (main `886bc7f`)

1. **One role for everything, and it is a superuser.** `docker-compose.yml` gives `de-postgres` `POSTGRES_USER: ${DE_DB_USER:-de}`; the official `postgres:16` image creates that user as a **superuser** and owner of the database. `de-backend`'s `DATABASE_URL` uses the same user and password. So the running backend can do anything in the cluster: disable or drop any trigger (0076's guard, ADR-037's immutability), `DELETE` or `TRUNCATE` `audit_record`, drop tables, read files through `COPY … FROM`/`pg_read_file`, create roles.
2. **Migrations at start.** `main.ts` calls `migrateToLatest(pool)` (`infrastructure/postgres/migrate.ts`, under `pg_advisory_lock(71340017)`, Kysely's `kysely_migration` table) before it serves; a failure aborts the start. 80 migrations (`0001`–`0080`; `index.ts` registers them), every one run by that superuser.
3. **What the backend writes at run time** (read from `infrastructure/postgres/*.ts`, tests and migrations excluded):
   - `INSERT`, `UPDATE` and `SELECT … FOR UPDATE` on most tables; triggers of their own (134 `CREATE TRIGGER` in 47 migrations) run as the calling role and touch parent rows (`UPDATE loan SET version = version …` and the like), so the role needs `UPDATE` on those parents as well;
   - `DELETE` on `transaction_split`, `weg_statement_cost_line`, `construction_period_interest_property`, `depreciation_asset_useful_life`, `depreciation_asset_purchase_method`, `depreciation_asset_item` (replace-on-write of child rows) and `idempotency_key` (the claim of §37.12 rule 4, the daily retention of VC-X-12);
   - on `audit_record` only `INSERT`, and the erasure's `UPDATE … SET metadata, contact_erased_at` or `identity_erased_at` (since migration 0091, VC-X-24 Part 2; before it `pseudonymised_at`) (`audit-retention.ts`, daily, and the erasure CLI `dist/audit-erasure.js`, run by `scripts/ops/audit-erasure.sh` **inside the `de-backend` container with its `DATABASE_URL`**); never `DELETE` or `TRUNCATE`;
   - **there is no sequence**: every id is a `uuid` and no migration creates a `serial` or identity column; on a freshly migrated database `pg_class` has no row with `relkind = 'S'` in `public` (review on #515);
   - `pg_advisory_xact_lock` (rent notices) and `pg_advisory_lock` (migrations) need no grant;
   - no `CREATE`, `ALTER`, `DROP`, `COPY`, `SET ROLE`, `session_replication_role` or `DISABLE TRIGGER` outside the migrations and test support (`audit-stage.test-support.ts` disables the guard in tests only).
4. **Backup and restore.** `backup.sh` runs `pg_dump -U "$DE_DB_USER" … -Fc --no-owner --no-privileges` inside `de-postgres` over the local socket; `restore-de.sh` runs `pg_restore -U "$DE_DB_USER" … --no-owner --no-privileges --single-transaction` into an **empty** database. Neither dump carries roles (they are cluster objects) or grants (`--no-privileges`). `betrieb.md` §6 step 4 starts only `de-postgres` and `mongo` before the restore so that `de-backend` "nicht vorab migriert".
5. **CI.** `ci.yml`'s compose job starts the stack with the defaults of `docker-compose.yml` and reads `kysely_migration` with `psql -U de`. The database tests use `DE_TEST_DATABASE_URL` (a role that can create schemas) and are not touched by this section.

## The rule (proposal)

1. **Two roles.**
   - The **owner** (`DE_DB_USER`, today's `de`, superuser of the image) owns the schema and every object, runs the migrations and the grants, and is used by `backup.sh`, `restore-de.sh` and an operator's `psql`. It is no longer in `de-backend`'s environment.
   - The **service role** (`DE_DB_APP_USER`, default `de_app`, password `DE_DB_APP_PASSWORD`) is the only role in `de-backend`'s `DATABASE_URL`. It is `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`, owns nothing, and is a member of no role.
2. **The migration step** (question 1): a one-shot service `de-migrate` in `docker-compose.yml`, the same image as `de-backend`, command `node dist/migrate.js`, with the owner's URL (`DATABASE_OWNER_URL`) and the service role's name and password. It runs, in order:
   1. `migrateToLatest` as today (same advisory lock, same `kysely_migration`);
   2. the **role**: `CREATE ROLE` if it does not exist, then `ALTER ROLE … LOGIN PASSWORD '<verifier>'` with the attributes of rule 1 on every run, so a changed `DE_DB_APP_PASSWORD` takes effect at the next start. **The cleartext never appears in a statement:** neither a `DO` block nor `ALTER ROLE … PASSWORD` takes a bind parameter, and PostgreSQL writes a failed statement to the server log (`log_min_error_statement`, default `error`). So the step computes the SCRAM-SHA-256 verifier itself (`SCRAM-SHA-256$4096:<salt>$<StoredKey>:<ServerKey>`, RFC 7677 and PostgreSQL's format, with Node's `crypto`: PBKDF2-HMAC-SHA-256, 4096 iterations, a random 16-byte salt per run) and sends only that, quoted with the client's `escapeLiteral`. PostgreSQL stores a verifier it is given as it is. A failed statement can thus put the verifier in the server log, never the password; the verifier does not let anyone log in, and with a 32-byte random password it cannot be guessed back. The step's own log prints neither (review on #515);
   3. the **grants** (rule 3), idempotently, on every run, in one transaction;
   4. a **self-check** of the result (rule 4); any failure exits non-zero, and `de-backend` does not start (`depends_on: de-migrate: condition: service_completed_successfully`).
   In compose, `de-migrate` has `restart: "no"`. The owner's password (`DE_DB_PASSWORD`, in `DATABASE_OWNER_URL`) is in `de-migrate`'s environment only, nowhere in `de-backend`'s (decided 2026-12-17, addition to question 1).
   It prints one line per stage (`database migrations applied: …`, `service role de_app: created|updated`, `grants applied: <n> tables, <m> sequences`) and no secret.
3. **The grants** (`public` schema), applied in this order:
   - `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM <role>` and the same for sequences and functions, so a right removed from this list is also removed from an installation (the step converges, it does not only add);
   - `GRANT USAGE ON SCHEMA public`; no `CREATE` on the schema or the database (PostgreSQL 16 grants none to `PUBLIC` either; the step checks it, rule 4);
   - `REVOKE TEMPORARY ON DATABASE <db> FROM PUBLIC` and from the role: PostgreSQL grants `TEMPORARY` to `PUBLIC` by default, so without it `CREATE TEMP TABLE` works as `de_app` (review on #515). The backend creates no temporary table (none outside the migrations and tests), and the owner, a superuser, is not affected; `CONNECT` stays;
   - `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public` (no `TRUNCATE`, `REFERENCES` or `TRIGGER`), then for `audit_record` `REVOKE UPDATE, DELETE` and `GRANT UPDATE (metadata, contact_erased_at, identity_erased_at)` only (since migration 0091; before it `pseudonymised_at`): the erasure's columns (§58U); the guard still decides which rows, classes and values;
   - `kysely_migration` and `kysely_migration_lock`: `SELECT` only (the backend checks the state, rule 5; it never writes them);
   - `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public` (no `UPDATE`: `setval` stays with the owner): **a precaution only**; main has no sequence today, so it grants nothing until a later migration adds a `serial` or identity column;
   - `GRANT EXECUTE` on the functions in `public` stays as PostgreSQL's default for `PUBLIC`; the trigger functions are not `SECURITY DEFINER` (none is today, and the step refuses to finish if one appears: rule 4).
   Tables created by a later migration are covered because the step runs after every migration run; no `ALTER DEFAULT PRIVILEGES` is needed, and none is used, so the list above stays the single place where rights are written.
4. **The step's self-check** (fails the step, so the backend does not start): the role exists, can log in, is not a superuser and has none of the attributes of rule 1; it owns no object in the database; it has no `TRUNCATE`, `REFERENCES` or `TRIGGER` on any table; `has_table_privilege(role, 'audit_record', 'DELETE')` and `'UPDATE'` on the table level are false, and `has_column_privilege` for `metadata`, `contact_erased_at` and `identity_erased_at` is true (since migration 0091; before it `pseudonymised_at`); it has no `CREATE` on the schema or the database and no `TEMPORARY` on the database (`has_database_privilege(role, <db>, 'TEMP')` false, also through `PUBLIC`); no function in `public` is `SECURITY DEFINER`.
5. **`de-backend` at start** (`main.ts`): no `migrateToLatest` any more. Instead, before it serves:
   - its own role: `SELECT rolsuper, … FROM pg_roles WHERE rolname = current_user`, and whether it owns any table of `public`; a superuser or an owner is refused with the line `database role <name> must not be a superuser or own the schema (api-design §58Z); start refused` followed by the remedy in one sentence, `DE_DB_APP_USER setzen, siehe betrieb.md §9.5`, and exit code 1 (question 4; the remedy decided 2026-12-17, so nobody stands at night before a container that does not come up without knowing why);
   - the migration state: the newest name in `kysely_migration` must equal the newest of the registered migrations; otherwise `database not migrated (expected <name>, found <name>); run de-migrate` and exit 1. The backend never applies a migration.
   The rest of the start is unchanged (the rule references check, the idempotency cleanup, the pseudonymisation's first run).
6. **The erasure on request** (`scripts/ops/audit-erasure.sh`) keeps running inside `de-backend` with its `DATABASE_URL`, so under the service role: it needs exactly the pseudonymisation's column grant and `INSERT` (rule 3). No change to the script.
7. **Variables** (question 2): `.env.example` gains `DE_DB_APP_USER=de_app` and `DE_DB_APP_PASSWORD=CHANGE_ME_hex_32_bytes`, explained next to `DE_DB_USER`/`DE_DB_PASSWORD` (which become "Eigentümer der DE-Datenbank: Migrationen, Backup, Restore; nicht im laufenden Backend"). `docker-compose.yml` uses `${DE_DB_APP_PASSWORD:-de_app_dev_password}` as the development default, like every other secret (§9.5); `DE_DB_APP_PASSWORD` is made with `openssl rand -hex 32` like the other eight; `betrieb.md` §9.5's list of values that must be overridden in production gains it, and its control (`… config | grep …`) then checks nine values and catches the default (decided 2026-12-17, addition to question 2).
8. **Backup and restore** (question 2):
   - `backup.sh`: unchanged in what it runs: it dumps as the owner, the dump has no roles and no grants, so the service role and its password are **not** in the backup. The comment of `DE_DB_USER` says "the owner (not the service role)". The `.env` copy in the backup (`betrieb.md` §1) carries `DE_DB_APP_PASSWORD` like every other secret.
   - `restore-de.sh`: unchanged in what it runs (as the owner, `--no-owner --no-privileges`, into an empty database). After a restore the service role has **no** rights in the restored database until `de-migrate` runs; the script's last line says so: `Rechte der Dienstrolle fehlen noch: docker compose up -d --wait (de-migrate setzt sie)`. `betrieb.md` §6 step 8 already starts everything; its text names `de-migrate` instead of `de-backend` for the migration line, and §6 step 4 keeps `de-migrate` stopped, as it keeps `de-backend` today.
   - Backup and restore run as the owner; after a restore `docker compose up` is enough, because `de-migrate` restores the rights. Exactly this stands as a hint at the end of `betrieb.md` §8 (decided 2026-12-17, addition to question 2).
   - `betrieb.md` §7 gains a check: `docker compose exec -T de-postgres psql -U <owner> -d <db> -tAc "SELECT has_table_privilege('de_app','audit_record','DELETE')"` answers `f`.
9. **CI**: the compose job runs with the defaults (the role `de_app` with its development password); its `psql -U de` read of `kysely_migration` stays (owner). A new step asserts the self-check from outside: `de-backend`'s role is `de_app`, `DELETE` on `audit_record` is refused for it (`ERROR: permission denied for table audit_record`), and `ALTER TABLE audit_record DISABLE TRIGGER audit_record_delete_guard` as `de_app` is refused (`must be owner of table`). **Three gate cases in `compose-smoke`** (decided 2026-12-17, addition to question 8), each red if it does not hold:
   1. `de-backend` with the owner as its user does not start (exit 1, the line and the remedy of rule 5);
   2. `de_app` cannot delete from `audit_record` and cannot change a trigger (`DISABLE TRIGGER`, `DROP TRIGGER`);
   3. after a restore with `--no-privileges` and one run of `de-migrate` against the restored database, the rights of rule 3 are there again (before the run, `de_app` cannot read it).

## Edge cases (proposal)

1. **First start of a fresh installation:** `de-postgres` initialises the volume with the owner; `de-migrate` applies all migrations, creates `de_app`, grants, checks, exits 0; then `de-backend` starts as `de_app`.
2. **A restored database** (`--no-privileges`): no grants until `de-migrate` runs; `de-backend` cannot start before it (compose order), and if started by hand it fails its first read with `permission denied`, not with wrong data.
3. **The restore probes of `betrieb.md` §8** run in a second Compose project `restore-probe` (`docker compose -p restore-probe -f docker-compose.yml`), so with a container and a cluster of their own. There `de-migrate` runs at section 6 step 8 like in the installation and creates `de_app` in the probe's cluster from the `.env` the probe uses; the probe's checks (§7, including the new privilege check) run against that. A second database in the installation's own cluster does not occur in operation; CI's backup smoke restores into a side database of the same container (`de_restore_check`), where the role already exists and `de-migrate` sets only the grants (gate case 3 of rule 9).
4. **`DE_DB_APP_PASSWORD` changed in `.env`:** the next `docker compose up` runs `de-migrate`, which sets the new password, then `de-backend` connects with it. Rotation needs no other step.
5. **`DE_DB_APP_USER` changed** (renaming the role): the new role is created and granted; the old one keeps its rights. Proposal: not supported; `betrieb.md` says to keep `de_app`, and the step logs a warning if a role other than the configured one has rights on `audit_record` beyond `SELECT`.
6. **`DE_DB_APP_USER` equal to `DE_DB_USER`:** refused by `de-migrate` (`service role must differ from the owner`), exit 1.
7. **A new migration adds a table:** covered by the grants of the same run (rule 3); a migration that needs a right outside rule 3's list (e.g. `TRUNCATE` for the service) is a spec change of this section, not a migration's own `GRANT`.
8. **Down of a migration** (`kysely` `down`, run by hand as the owner): unchanged; the next `de-migrate` converges the grants.
9. **`de-migrate` fails** (a migration error, the role step, the self-check): exit non-zero, `de-backend` stays down, `docker compose ps` shows `de-migrate` `exited (1)`; the log names the stage. The operator fixes and runs `docker compose up -d` again.
10. **The Colima service on the Mac mini** (`betrieb.md` §9.9): the launchd job runs `docker compose up -d`; `de-migrate` runs on every such start (seconds when nothing is pending) and `de-backend` follows. `restart: unless-stopped` applies to `de-backend` only; `de-migrate` has `restart: "no"`.

## The changeover of the running installation on the Mac mini (question 3, proposal)

On a day without imports, in this order; each step can stop and go back:

1. **Backup first:** `scripts/ops/backup.sh` by hand, then the check of `betrieb.md` §5 on the new run.
2. **`.env`:** add `DE_DB_APP_USER=de_app` and `DE_DB_APP_PASSWORD=$(openssl rand -hex 32)`; `chmod 600` stays. The `.env` copy at the second site is renewed with the next backup.
3. **Code:** `git pull` to the merged commit (the code PR of this section).
4. **Start:** `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait`. Expected log of `de-migrate`: `database migrations applied: none pending`, `service role de_app: created`, `grants applied: …`, and exit 0; `de-backend` then starts as `de_app`.
5. **Check** (decided 2026-12-17, addition to question 3: three checks in this order: `betrieb.md` §9.6, then `scripts/ops/backup-check.sh`, then one booking confirmed in the Cockpit so the write path under the new role is shown):
   - `betrieb.md` §9.6 in full;
   - `scripts/ops/backup-check.sh` (silent on the backup of step 1);
   - one booking confirmed („Buchung bestätigen“), for `INSERT` and `UPDATE` under `de_app`;
   - in addition, `docker compose ps`: `de-migrate` `exited (0)`, `de-backend` `healthy`;
   - `docker compose exec -T de-postgres psql -U de -d de -tAc "SELECT usename FROM pg_stat_activity WHERE application_name <> 'psql' AND datname = 'de' GROUP BY usename"` shows `de_app` only;
   - the privilege check of §7 (`f`);
   - `betrieb.md` §7's read per area through the Cockpit; the start's line `idempotency key cleanup: <n> expired key(s) deleted (retention 7 days)` without `failed` (a `DELETE` under the role);
   - the next day's log line of the pseudonymisation (`audit pseudonymisation: …`) without `failed`.
6. **Record** the changeover with its date in `betrieb.md` §9.5.

**Going back** (if step 4 or 5 fails; decided 2026-12-17: the way back is the previous commit): check out the previous commit and `docker compose up -d --build`; that version's `de-backend` connects as the owner and migrates at start as before. The role `de_app` stays and does no harm; `DROP ROLE de_app` after `REVOKE ALL … FROM de_app` removes it if wanted. No data is changed by the changeover itself: no migration, only roles and grants.

## Effect on existing clients and tests

- No API change; the Cockpit and the API inventory are untouched (`yarn api:inventory:check` unchanged).
- The database tests (`DE_TEST_DATABASE_URL`) keep running as a role that can create schemas. New tests run the step's role and grant part against a schema of their own with a role created for the test and dropped after it.
- `ci.yml`'s compose job: as rule 9.

## Tests the implementation needs

1. The step against PostgreSQL: a fresh database → the role exists with rule 1's attributes, the grants of rule 3, the self-check passes; a second run changes nothing and passes (idempotent); a run with another password → the role logs in with the new one only.
2. Converging: a right granted by hand beyond rule 3 (`TRUNCATE` on a table, table-level `UPDATE` on `audit_record`) is gone after the next run.
3. As the service role, against the migrated schema: `INSERT` into `audit_record` works; `UPDATE audit_record SET action = …` is refused by the grant (`permission denied`), not only by the trigger; `UPDATE … SET metadata, contact_erased_at` and `identity_erased_at` on an `AMENDED` record past retention works (the erasure's own test, run as the role; `pseudonymised_at` before migration 0091); `DELETE FROM audit_record` and `TRUNCATE audit_record` are refused; `ALTER TABLE audit_record DISABLE TRIGGER …` is refused; `DELETE` on `transaction_split` and `idempotency_key` works; `SELECT … FOR UPDATE SKIP LOCKED` on `audit_record` works (the pseudonymisation's read). The grant step finishes with zero sequences (main has none).
4. A restored dump (`pg_dump --no-owner --no-privileges` → empty database → `pg_restore` as the owner): the role has no rights until the step runs, all of rule 3 afterwards.
5. The backend's start check: as a superuser → exit 1 with the line of rule 5; as the owner of a table → exit 1; with a missing migration → exit 1 naming both names; as the service role on a migrated database → it starts.
6. The self-check: a `SECURITY DEFINER` function in `public`, the role made owner of a table, `CREATE` on the schema, `TEMPORARY` granted back to `PUBLIC` → each fails the step; as the role after the step, `CREATE TEMP TABLE` is refused.
7. `DE_DB_APP_USER` equal to `DE_DB_USER` → the step exits 1.
8. The secret: with a password that appears nowhere else, the step's log, the backend's log and the server log after a forced failure of the role statement (e.g. a role name PostgreSQL refuses) contain no cleartext; `pg_authid.rolpassword` holds a `SCRAM-SHA-256$4096:` verifier; the role logs in with the cleartext. A unit test of the verifier against a known vector (the RFC 7677 example's salt and password give its StoredKey and ServerKey).
9. CI's compose job: rule 9's three assertions.

## Mutations (each applied alone, each must turn a test red)

- `audit_record`'s table-level `UPDATE` not revoked;
- `DELETE` on `audit_record` granted;
- `TRUNCATE` in the table grant;
- the `REVOKE ALL` at the start of the grants removed (test 2);
- `NOINHERIT`/`NOSUPERUSER` left out of the role step;
- the backend's start check skipped;
- the migration-state check skipped;
- `de-migrate`'s self-check skipped (test 6);
- the password logged;
- the cleartext sent in `ALTER ROLE` instead of the verifier (test 8's server-log check);
- `REVOKE TEMPORARY` left out (test 6).

## Migration

**None.** Roles are cluster objects and grants do not survive `--no-privileges`; both are set by the step of rule 2 on every run, not by a Kysely migration.

## Release note (German, for `CHANGELOG.md`)

> **Sicherheit:** Das DE-Backend verbindet sich mit einer eigenen Datenbankrolle (`DE_DB_APP_USER`, Standard `de_app`) mit nur den nötigen Rechten; das Audit-Protokoll kann es weder löschen noch ändern (außer der Pseudonymisierung nach Ablauf der Aufbewahrung), und Trigger kann es nicht abschalten. Migrationen laufen in einem eigenen Schritt `de-migrate` mit der Eigentümerrolle vor dem Start des Backends. **Vor dem Update** `DE_DB_APP_PASSWORD` in `.env` setzen (`openssl rand -hex 32`); Ablauf in `betrieb.md` §9.5.

## Open questions

1. **Migrations: with the owner at the start of `de-backend`, or as a step of their own?**
   - *Proposal:* a step of its own, `de-migrate` (rule 2). Only then is the owner's password out of the long-running container: whoever takes over `de-backend` (a bug in a dependency, a request path) gets the service role, which cannot disable a trigger or delete the audit. With migrations at start, the backend would hold both URLs and the gain would be mostly on paper.
   - *Alternative A:* migrations stay at the start of `de-backend`, which gets both URLs (owner for the migration, service role for the pool). One container less, but the owner's password stays in the process that answers requests.
   - *Alternative B:* a step of its own run by hand (`docker compose run --rm de-migrate`) before each update. The same protection, but a forgotten run leaves `de-backend` refusing to start (rule 5) until someone runs it; the Colima restart (§9.9) could not apply an update by itself.
2. **How the role appears in `.env.example`, `backup.sh` and `restore-de.sh`.**
   - *Proposal:* rules 7 and 8. Two new variables in `.env.example` with a development default in compose; `backup.sh` and `restore-de.sh` keep working as the owner and change only in comments and one closing hint; the role and its password are not in the dump but in `.env`, and `de-migrate` recreates the role and grants after every restore.
   - *Alternative:* `backup.sh` also dumps the cluster's roles (`pg_dumpall --roles-only`) and `restore-de.sh` replays them. It would put a password hash into the backup and gains nothing, since the step recreates the role from `.env`.
3. **The changeover on the Mac mini.**
   - *Proposal:* the six steps above, with the backup first and the way back by checking out the previous commit; done by Daniel on site or remotely, at a time without imports; recorded in `betrieb.md` §9.5 with the date.
   - *Alternative:* a script `scripts/ops/switch-db-role.sh` that does steps 2 to 5. Less typing, but one more script to test for a one-off step.
4. **What the backend does when it starts as a superuser or an owner.**
   - *Proposal:* it refuses to start (rule 5), as it refuses on an unknown tax rule. A forgotten `.env` line would otherwise silently keep the old exposure.
   - *Alternative:* a warning in the log and start anyway; development setups would not need the role, but compose sets it everywhere anyway.
5. **`UPDATE` on `audit_record`: column grant or the trigger alone?**
   - *Proposal:* the column grant `UPDATE (metadata, pseudonymised_at)` in addition to 0076's guard (rule 3): two independent locks, and a bug that touches another column fails at the grant before the trigger.
   - *Alternative:* table-level `UPDATE` and the guard alone. Simpler grants; the guard already refuses everything but the pseudonymisation, and the role can no longer disable it.
6. **Other tables: restrict `DELETE` further?**
   - *Proposal:* not now. Only the tables of "As the code stands" point 3 are deleted from; the others are protected by their triggers (ADR-037), which the service role can no longer disable. A per-table `DELETE` list would have to follow every migration and is a later step if wanted (a backlog row; decided 2026-12-17: VC-X-106).
   - *Alternative:* `DELETE` only on the seven tables the backend deletes from, revoked everywhere else, with a test that the list matches the code.
7. **The role's name and the variables' names.**
   - *Proposal:* role `de_app`, variables `DE_DB_APP_USER`/`DE_DB_APP_PASSWORD`; the owner keeps `DE_DB_USER`/`DE_DB_PASSWORD`, so the running installation's `.env` needs only two new lines.
   - *Alternative:* rename the owner's variables to `DE_DB_OWNER_USER`/`…_PASSWORD`. Clearer, but every existing `.env`, `backup.sh` and `restore-de.sh` would have to change with it.
8. **The order of the pull requests.**
   - *Proposal:* one code PR: the step, `main.ts`, compose, `.env.example`, the scripts' comments, `betrieb.md`, the tests and CI, because none of the parts works alone (a backend without migration at start needs `de-migrate` in the same commit). Then the changeover on the Mac mini (question 3) by Daniel.
   - *Alternative:* two PRs: (1) the step and the grants, run in addition while the backend still connects as the owner; (2) the switch of `DATABASE_URL` and the start checks. Each smaller, but (1) protects nothing until (2).

## Decided (Entscheidung des Projektinhabers, 2026-12-17)

> **#515, die acht Fragen zu §58Z: alle wie vorgeschlagen**, mit vier Zusätzen:
>
> 1. **`de-migrate` als eigener Schritt: ja.** In Compose mit `restart: "no"` und `de-backend` mit `depends_on: condition: service_completed_successfully`; das Eigentümer-Passwort steht nur in der Umgebung von `de-migrate`, nirgends in der von `de-backend`.
> 2. **Zwei neue Variablen: ja.** `DE_DB_APP_PASSWORD` wird wie die anderen acht mit `openssl rand -hex 32` erzeugt und kommt in die Kontrolle aus §9.5, die dann neun Werte prüft. Backup und Restore laufen als Eigentümer; nach dem Restore reicht `docker compose up`, weil `de-migrate` die Rechte wiederherstellt, und genau das steht als Hinweis am Ende von §8.
> 3. **Umstellung auf dem Mac mini: ja**, mit Backup zuerst. Danach die drei Prüfungen in dieser Reihenfolge: §9.6, `backup-check.sh`, und einmal eine Buchung bestätigen, damit der Schreibpfad unter der neuen Rolle belegt ist. Weg zurück ist der vorige Commit.
> 4. **Start als Superuser oder Eigentümer verweigern: ja.** Die Fehlermeldung nennt die Abhilfe in einem Satz („`DE_DB_APP_USER` setzen, siehe betrieb.md §9.5“), sonst steht jemand nachts vor einem Container, der nicht hochkommt.
> 5. **Spaltenrecht für `UPDATE` auf `audit_record`: ja**, zusätzlich zum Trigger.
> 6. **`DELETE` auf anderen Tabellen nicht weiter einschränken: ja**, mit einer Backlog-Zeile „nach Version 1 prüfen, welche Tabellen `DELETE` wirklich brauchen“.
> 7. **Name `de_app`: ja.**
> 8. **Ein Code-PR: ja.** Drei Gate-Fälle in `compose-smoke` gehören hinein: `de-backend` mit dem Eigentümer als Benutzer startet nicht; `de_app` kann `audit_record` nicht löschen und keine Trigger ändern; nach Restore mit `--no-privileges` und einem Lauf von `de-migrate` sind die Rechte wieder da.

Per question, and where the text above carries it:

1. As proposed (rule 2), plus `restart: "no"` and the owner's password in `de-migrate`'s environment only (rule 2).
2. As proposed (rules 7 and 8), plus `openssl rand -hex 32`, §9.5's control of nine values (rule 7) and the hint at the end of `betrieb.md` §8 (rule 8).
3. As proposed, with the three checks in the owner's order (the changeover, step 5); the way back is the previous commit.
4. As proposed (rule 5), plus the remedy in one sentence in the refusal.
5. As proposed (rule 3): the column grant in addition to 0076's guard.
6. As proposed: no further restriction now; backlog row VC-X-106 („nach Version 1 prüfen, welche Tabellen `DELETE` wirklich brauchen“).
7. As proposed: `de_app`, `DE_DB_APP_USER`/`DE_DB_APP_PASSWORD`.
8. As proposed: one code PR, plus the three gate cases in `compose-smoke` (rule 9).

## As implemented (VC-X-63)

1. **Modules.** `services/de-backend/src/infrastructure/postgres/service-role.ts` (the SCRAM-SHA-256 verifier, the role name check, the role step, the converging grants, the self-check and `setUpServiceRole`, which runs them in one transaction under the migration's advisory lock), `infrastructure/postgres/start-checks.ts` (the role check and the migration-state check of rule 5, `exitUnlessFitToStart`) and the entry point `src/migrate.ts` (`dist/migrate.js`, compose service `de-migrate`). `main.ts` no longer migrates; it calls `exitUnlessFitToStart(pool)` before the first job and before `listen`.
2. **Test 8, server log.** Instead of reading the server's log after a forced failure, the test records every statement and every parameter the step sends on its connection and asserts that the password appears in none of them: the server can only log what it receives. `pg_authid.rolpassword` holds `SCRAM-SHA-256$4096:…`, and the role logs in with the cleartext. The verifier is checked against RFC 7677's example through its `ClientProof` and `ServerSignature`, which depend on StoredKey and ServerKey.
3. **Test 4.** In the unit suite a restore is simulated by a freshly migrated schema without grants; the real `pg_dump --no-owner --no-privileges` → `pg_restore` → `de-migrate` runs in CI as gate case 3 of `compose-backup-smoke.sh`.
4. **Test 5.** "Owner of a table" is tested with `SET LOCAL ROLE` to the owner inside a transaction; superuser and unmigrated database as specified; the service role on a migrated database passes. `exitUnlessFitToStart` has its own test (logs the lines, ends the pool, exit 1).
5. **Beyond the spec, same direction.** The role step also revokes every role membership of the service role, and the grants begin with `REVOKE ALL ON DATABASE` followed by `GRANT CONNECT`; `TEMPORARY` is revoked from `PUBLIC` on the database the step runs in.
6. **CI.** New script `.github/scripts/compose-db-role-gate.sh` (gate cases 1 and 2, the connection and environment checks, `de-migrate`'s exit code and log lines); gate case 3 in `compose-backup-smoke.sh`. `compose-restart-check.sh`, `compose-proxy-check.sh` and `image-scan-ref.sh` treat `de-migrate` as the one-shot service it is (`restart: "no"`, exit 0, no healthcheck, the same image as `de-backend`).
7. **Mutations run,** each alone, each red: table `UPDATE` on `audit_record` not revoked; `DELETE` granted; `TRUNCATE` granted; `REVOKE ALL` removed; `NOINHERIT` removed; `NOSUPERUSER` removed; the self-check skipped; the cleartext sent instead of the verifier; `REVOKE TEMPORARY` removed; each start check removed from `exitUnlessFitToStart`; `exit(0)` instead of `exit(1)`. "The password logged" has no test of its own: `migrate.ts` prints fixed lines only (role name, "created"/"updated", counts).
8. **Not run locally:** the compose gates (no Docker daemon in the development container); they run in CI's compose job.

<a id="59a-depreciation-schedule-of-the-purchase-vc-8-02-spec"></a>

**§59A. Depreciation Schedule of the Purchase (VC-8-02, spec)** – moved to [`api/depreciation.md`](api/depreciation.md#59a-depreciation-schedule-of-the-purchase-vc-8-02-spec).

---

<a id="59b-capitalised-items-and-separate-assets-vc-8-03-implemented-migration-0051"></a>

**§59B. Capitalised Items and Separate Assets (VC-8-03, implemented: migration 0051)** – moved to [`api/depreciation.md`](api/depreciation.md#59b-capitalised-items-and-separate-assets-vc-8-03-implemented-migration-0051).

---

<a id="59c-the-method-status-of-a-purchase-vc-x-37-implemented"></a>

**§59C. The Method Status of a Purchase (VC-X-37, implemented)** – moved to [`api/depreciation.md`](api/depreciation.md#59c-the-method-status-of-a-purchase-vc-x-37-implemented).

---

<a id="59d-acquisition-costs-in-the-basis-only-when-classified-vc-x-42-implemented-migration-0054"></a>

**§59D. Acquisition Costs in the Basis Only When Classified (VC-X-42, implemented: migration 0054)** – moved to [`api/depreciation.md`](api/depreciation.md#59d-acquisition-costs-in-the-basis-only-when-classified-vc-x-42-implemented-migration-0054).

---

<a id="59e-capitalised-loan-interest-in-the-afa-basis-vc-x-36-implemented-migration-0055-excluded-for-this-portfolio-lock-implemented-no-migration"></a>

**§59E. Capitalised Loan interest in the AfA basis (VC-X-36, implemented: migration 0055; excluded for this portfolio, lock implemented: no migration)** – moved to [`api/depreciation.md`](api/depreciation.md#59e-capitalised-loan-interest-in-the-afa-basis-vc-x-36-implemented-migration-0055-excluded-for-this-portfolio-lock-implemented-no-migration).

---

<a id="59f-the-date-of-performance-for-the-anschaffungsnahe-check-and-capitalised-items-vc-x-38-implemented-migration-0058-vc-x-110-specified-and-decided"></a>

**§59F. The Date of Performance for the Anschaffungsnahe Check and Capitalised Items (VC-X-38, implemented: migration 0058; VC-X-110 specified and decided)** – moved to [`api/depreciation.md`](api/depreciation.md#59f-the-date-of-performance-for-the-anschaffungsnahe-check-and-capitalised-items-vc-x-38-implemented-migration-0058-vc-x-110-specified-and-decided).

---

<a id="59g-the-shorter-useful-life-from-the-evidence-and-later-costs-over-the-remaining-useful-life-vc-x-41-part-1-implemented-migration-0056-part-2-migration-0061"></a>

**§59G. The Shorter Useful Life from the Evidence, and Later Costs over the Remaining Useful Life (VC-X-41, Part 1 implemented: migration 0056; Part 2: migration 0061)** – moved to [`api/depreciation.md`](api/depreciation.md#59g-the-shorter-useful-life-from-the-evidence-and-later-costs-over-the-remaining-useful-life-vc-x-41-part-1-implemented-migration-0056-part-2-migration-0061).

---

<a id="59h-a-later-addition-to-an-einbauküche-residual-value-plus-addition-over-the-remaining-life-vc-x-101-implemented-migration-0081"></a>

**§59H. A Later Addition to an Einbauküche: Residual Value plus Addition over the Remaining Life (VC-X-101, implemented: migration 0081)** – moved to [`api/depreciation.md`](api/depreciation.md#59h-a-later-addition-to-an-einbauküche-residual-value-plus-addition-over-the-remaining-life-vc-x-101-implemented-migration-0081).

---

<a id="59i-the-switch-to-a-shorter-useful-life-at-the-stichtag-not-before-the-first-open-year-vc-x-102-implemented-migration-0080"></a>

**§59I. The Switch to a Shorter Useful Life at the Stichtag, Not Before the First Open Year (VC-X-102, implemented: migration 0080)** – moved to [`api/depreciation.md`](api/depreciation.md#59i-the-switch-to-a-shorter-useful-life-at-the-stichtag-not-before-the-first-open-year-vc-x-102-implemented-migration-0080).

**§59J. A Purchase-Price Share for a Movable Asset at Acquisition (VC-X-114, implemented: migration 0086)** – moved to [`api/depreciation.md`](api/depreciation.md#59j-a-purchase-price-share-for-a-movable-asset-at-acquisition-vc-x-114-implemented-migration-0086).

**§59K. An Entry with Evidence from the Start, Entered after Earlier Years Are Closed (VC-X-160, implemented: migration 0097)** – moved to [`api/depreciation.md`](api/depreciation.md#59k-an-entry-with-evidence-from-the-start-entered-after-earlier-years-are-closed-vc-x-160-implemented-migration-0097).

---

<a id="60-recorded-depreciation-schedule-versions-vc-8-04-implemented-migration-0052-recording-disabled-by-default"></a>

**§60. Recorded Depreciation Schedule Versions (VC-8-04, implemented: migration 0052; recording disabled by default)** – moved to [`api/depreciation.md`](api/depreciation.md#60-recorded-depreciation-schedule-versions-vc-8-04-implemented-migration-0052-recording-disabled-by-default).

---

<a id="60a-release-stages-for-recording-vc-x-45-decided"></a>

**§60A. Release Stages for Recording (VC-X-45, decided)** – moved to [`api/depreciation.md`](api/depreciation.md#60a-release-stages-for-recording-vc-x-45-decided).

---

<a id="60b-recorded-versions-with-a-purchase-part-vc-x-119-specified-a-migration"></a>

**§60B. Recorded Versions with a Purchase Part (VC-X-119, implemented: migration 0087)** – moved to [`api/depreciation.md`](api/depreciation.md#60b-recorded-versions-with-a-purchase-part-vc-x-119-implemented-migration-0087).

---

# 61. Market Valuation API

### Queries

```text
GET /api/v1/property-references/{propertyReferenceId}/market-valuations
GET /api/v1/market-valuations/{id}
```

### Commands

```text
POST /api/v1/market-valuations
POST /api/v1/market-valuations/{id}/confirm
```

Never expose:

```text
PATCH Property.currentMarketValue
```

---

# 62. Investment Metric API

### Queries

```text
GET /api/v1/property-references/{propertyReferenceId}/metrics
GET /api/v1/property-references/{propertyReferenceId}/metrics/{metricCode}
GET /api/v1/portfolios/{id}/metrics
```

Metrics are read-only derived outputs.

---

# 63. Metric Calculation

```text
POST /api/v1/investment/calculations
```

Request:

```json
{
  "scopeType": "PROPERTY",
  "propertyReferenceId": "...",
  "asOfDate": "2028-12-31",
  "metricCodes": ["NOI", "LTV", "CCR"]
}
```

Response should include:

- value
- formula version
- important input references
- warnings
- calculation timestamp

---

# 64. Investment Metric Snapshot API

### Queries

```text
GET /api/v1/investment-metric-snapshots
GET /api/v1/investment-metric-snapshots/{id}
```

### Commands

```text
POST /api/v1/investment-metric-snapshots
POST /api/v1/property-references/{propertyReferenceId}/snapshot-metrics
```

Snapshot generation is explicit.

Trigger policy may evolve later.

---

# 65. Investment Scenario API

Post-MVP or later MVP phase.

### Queries

```text
GET /api/v1/investment-scenarios
GET /api/v1/investment-scenarios/{id}
```

### Commands

```text
POST /api/v1/investment-scenarios
PUT  /api/v1/investment-scenarios/{id}/assumptions
POST /api/v1/investment-scenarios/{id}/calculate
```

---

# 66. Scenario Isolation

Scenario calculation endpoints must never update:

- actual rent
- actual Transactions
- actual Loan terms
- current Market Valuation

---

# 67. Reporting API

### Queries / Generation

```text
POST /api/v1/reports/property-summary
POST /api/v1/reports/tax-package
POST /api/v1/reports/annual-summary
POST /api/v1/reports/portfolio-summary
```

Report creation must call domain calculations.

It must not implement hidden formulas.

---

# 68. Tax Package

Example:

```text
POST /api/v1/reports/tax-package
```

Request:

```json
{
  "propertyReferenceId": "...",
  "taxYear": 2027,
  "ownerPartyIds": ["..."]
}
```

Output may provide:

- downloadable archive
- report manifest
- missing-review warnings

---

# 69. Dashboard Query API

Dashboards should use dedicated read models where performance requires.

Example:

```text
GET /api/v1/dashboard/properties/{id}
```

Response may aggregate:

- rent status from MRE
- cashflow from Ledger
- remaining debt from Financing
- tax status
- current valuation
- metrics

This is a read model only.

---

# 70. Composite Read Models

Composite API responses are allowed for UI efficiency.

They must not become canonical owners of data.

Example:

```text
PropertyDashboardView
```

may include copies of:

- Property name
- rent due
- cashflow
- debt
- valuation

but these fields remain derived/read-only.

---

# 71. Search API

A future cross-domain search may exist:

```text
GET /api/v1/search?q=...
```

Search results should return references, not independent domain state.

---

# 72. Automation API

### Queries

```text
GET /api/v1/automation-rules
```

### Commands

```text
POST /api/v1/automation-rules
POST /api/v1/automation-rules/{id}/enable
POST /api/v1/automation-rules/{id}/disable
POST /api/v1/automation-rules/{id}/test
```

Automation must invoke existing business commands.

---

# 73. AI Suggestion API

### Queries

```text
GET /api/v1/ai-suggestions
GET /api/v1/ai-suggestions/{id}
```

### Commands

```text
POST /api/v1/ai-suggestions/{id}/accept
POST /api/v1/ai-suggestions/{id}/reject
```

Acceptance must translate into a normal domain command.

---

# 74. AI Transaction Classification Flow

```text
Transaction
    ↓
POST /ai/classification-suggestions
    ↓
AISuggestion
    ↓
User accepts
    ↓
PUT /transactions/{id}/splits
    ↓
POST /transactions/{id}/confirm
```

AI never skips the canonical command path.

---

# 75. MRE Adapter API Responsibilities

The internal MRE adapter should expose capabilities such as:

```text
listRealms()
getProperty()
listProperties()
getTenant()
listTenants()
getTenantRents()
getRentTerm()
recordRentPayment()
getLeaseDefinition()
getDocument()
```

The rest of the DE system should not call arbitrary MRE endpoints directly.

---

# 76. MRE Adapter Anti-Corruption Layer

MRE-specific field names should be translated at the adapter boundary.

Example:

MRE:

```text
Occupant
guaranty
leaseId
properties[]
```

DE integration model:

```text
RentalContractReference
expectedSecurityDeposit
propertyReferences
```

The DE domain must not become polluted with MRE implementation naming.

---

# 77. External System Error Handling

If MRE is unavailable:

- DE canonical data remains accessible
- MRE-dependent operations fail visibly
- errors are marked external
- no partial canonical state should be silently written

Example:

`MRE_UNAVAILABLE`

---

# 78. MRE Write-Back Safety

Any DE command that writes to MRE should:

1. validate DE state
2. verify Realm
3. use idempotency
4. call MRE supported API
5. record result
6. create audit event
7. avoid direct DB write

---

# 79. Bank Adapter Boundary

Future bank APIs should also sit behind an adapter.

The Financial Ledger must not depend on one bank vendor.

Conceptual interface:

```text
listAccounts()
listTransactions()
getTransaction()
```

Initial implementation may be CSV-only.

---

# 80. Import API Semantics

Imported records begin as non-confirmed unless explicitly trusted.

Recommended flow:

```text
Imported
→ Unreviewed
→ Classified
→ Confirmed
→ Reconciled
```

---

# 81. Batch Commands

Batch endpoints are acceptable when they preserve individual validation results.

Example:

```text
POST /api/v1/transactions/batch-confirm
```

Response should report per-item success/failure.

Do not make partial failures invisible.

---

# 82. Pagination

Collection endpoints should support pagination.

Recommended query:

```text
?page=1&pageSize=50
```

Large transaction datasets should additionally support cursor-based pagination later if needed.

---

# 83. Sorting

Use explicit fields:

```text
?sort=bookingDate:desc
```

Only allow approved sortable fields.

---

# 84. Filtering

Prefer semantic query fields over arbitrary database query syntax.

Good:

```text
?status=CONFIRMED&propertyReferenceId=...
```

Avoid exposing raw Mongo operators or SQL fragments.

---

# 85. Date Range Filtering

Use:

```text
?from=2026-01-01&to=2026-12-31
```

Date semantics must be documented per endpoint.

---

# 86. Money Representation

JSON Money should not use binary floating values.

Preferred conceptual shape:

```json
{
  "amount": "1250.00",
  "currency": "EUR"
}
```

Exact serialization may be standardized later.

---

# 87. Percentage Representation

Use one consistent convention.

Recommended API representation:

```json
{
  "share": "0.50"
}
```

for 50%.

Documentation must state this globally.

**Exception: ownership shares** are exact fractions `"n/d"` (P2-D3, §26.1), never decimal strings: `1/3` has no exact decimal.

---

# 88. Dates and Timestamps

Business dates:

```text
YYYY-MM-DD
```

A business date must be a real calendar date with a year from **1900 to 2100**. Other years are refused as `OUT_OF_RANGE` (a typo such as `0202` would otherwise book into the year 202); malformed or impossible dates are `INVALID_FORMAT`.

System timestamps:

```text
RFC 3339 / ISO 8601
```

Avoid locale-formatted dates in DE API contracts.

MRE adapter is responsible for translating MRE-specific date formatting where necessary.

---

# 89. Review Warnings

Responses may include non-blocking warnings.

Example:

```json
{
  "warnings": [
    {
      "code": "TAX_CLASSIFICATION_NEEDS_REVIEW",
      "sourceEntityId": "..."
    }
  ]
}
```

Warnings must not be confused with errors.

---

# 90. Validation Error Detail

Example:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed.",
    "details": {
      "fields": [
        {
          "field": "share",
          "code": "OUT_OF_RANGE"
        }
      ]
    }
  }
}
```

A rule over existing data is not a field error: a share that would raise a day's sum above 1 is `422 OWNERSHIP_TOTAL_EXCEEDS_ONE` with the day and its sum (§26.1).

A text outside a field's fixed list of texts is `INVALID_ENUM`, in a body, a query parameter and the metadata of a multipart body; a value of another type stays `INVALID_FORMAT` (§90A, VC-X-117). The field codes the backend sends are the union `FieldErrorCode` of `api/client-contract.ts`.

---

# 90A. One Field Code for a Value Outside a Fixed List (VC-X-117, implemented: no migration)

**Status:** **implemented** (VC-X-117; below, "As implemented (VC-X-117)"), decided (Entscheidung des Projektinhabers, 2027-01-01, below: questions 1–7 as proposed). Written on the owner's order of 2027-01-01 („VC-X-117: Spec-PR mit Fragen (Änderung von Antworten), danach bereichsweise Code nach der Spec.“). One backend PR for every area (question 2), without a migration; the known but refused states keep their codes (question 5, backlog VC-X-169).

**What it amends.**
- §90 (Validation Error Detail): it names the field code of a value outside a field's fixed list of values.
- `api/financing.md` §58V amendment, rule 3 and "As implemented (VC-X-115)" 2: `lettingEnd` stops being the only field with `INVALID_ENUM`.
- The statements that an enum value answers `INVALID_FORMAT`: §58S ("Error codes and the api inventory"), §58W (the empty value and `?reviewable=TRUE`), `api/depreciation.md` (`depreciationMethod`, `role`), `api/ledger.md` (`rentAllocation`, the imports' `status`), `api/rent-reconciliation.md` (the MRE property's `type`), `api/taxation.md` (`kind`). The code PR changes each of these lines where the rule reaches it.

**Unchanged guarantees.**
- Status `400 VALIDATION_ERROR` and the envelope of §90. Only `details.fields[].code` changes, and only for a value outside a fixed list.
- `REQUIRED` for a missing field, and `INVALID_FORMAT` for a value of another type (a number where a text is expected). An unknown key and a repeated query key also stay `INVALID_FORMAT` (§58W, §58X: „kein neuer Code“).
- A route's own codes stay: `NOT_ALLOWED` for a known but refused value, `NOT_ALLOWED_FOR_SET`, `NOT_ALLOWED_FOR_CHANGE`, `INVALID_TERM`, `UNKNOWN_CATEGORY`, `OUT_OF_RANGE` for `paymentIntervalMonths`, and the order in which fields are reported.
- No status, no 2xx answer, no route, no stored data and no rule version change. There is no migration.

### The decided basis (verbatim)

> „VC-X-117: Spec-PR mit Fragen (Änderung von Antworten), danach bereichsweise Code nach der Spec.“ (Entscheidung des Projektinhabers, 2027-01-01; his header said 2027-01-02)

Earlier: the item is „planned, no hurry“ (Entscheidung des Projektinhabers, 2026-12-22). The way is #623 step 2 (Anweisung des Projektinhabers, 2026-12-26, C1: „#623 Schritt 2 wird der Weg für VC-X-117: Codelisten je Bereich als Typ über client-contract.ts, bereichsweise bei ohnehin anstehender Arbeit.“).

### As the code stands (main `91f6470a`)

1. **One place decides the code.** `services/de-backend/src/api/validation.ts`:
   - `ISSUE_CODES` (the error map of `parse`) makes any present but wrong value `INVALID_FORMAT`, an unknown `z.enum` value included. A missing value is `REQUIRED`.
   - `codeOf` passes a `custom` issue's own `params.code` through; that is the only way another code gets out.
   - `bodyErrors`, `fieldErrors` and `readQuery` all use it.
2. **The one exception:** `api/loan-allocations.ts` (`lettingEnd` on `POST /loans/:loanId/allocations`). A hand-written check answers `INVALID_ENUM` for another text and `INVALID_FORMAT` for another type (§58V amendment, rule 3).
3. **Fields with a fixed list.**
   - In bodies, about 50 fields in 24 route files are checked through `z.enum` and answer `INVALID_FORMAT` centrally. Examples: `accountType`, `direction`, `taxCategory`, `reviewState`, `reason`, `purpose`, the WEG groups, the use statements' `use`.
   - Eight hand-written checks set `INVALID_FORMAT` themselves, so a change of the central map does not reach them:
     - `acquisition-cost-classifications.ts` `reviewState`;
     - `depreciation-asset-dto.ts`: `reviewStateOf`, `assetType`, `items.<i>.sourceType`, `items.<i>.role`;
     - the comma lists of `transaction-dto.ts` (`anyOf`, also used by `GET /imports`), `tax-statements.ts` and `depreciation-schedule-versions.ts`.
   - String literals answer `INVALID_FORMAT` even when missing: `provenance` `MANUAL`, `system` `MRE`, `entityType` `tenant`, `externalSystem` `MRE`.
4. **Query parameters with a fixed list.**
   - Single values, for example `status` on `GET /loans`, and `rows` and `dialect` of the CSV export.
   - Comma lists: 26 pairs of route and parameter, pinned in `query-parameters-rules.test.ts` for `param=NOPE` and `param=`.
   - The flags `true`/`false`: `counting`, `perProperty`, `checkMre`, `reviewable`, `current`.
   - All of them answer `INVALID_FORMAT` today.
5. **Numeric set:** `paymentIntervalMonths` (1, 3, 6, 12) is `OUT_OF_RANGE` for another integer. It stays out of this rule.
6. **Known but refused states** answer differently by area:
   - `NOT_ALLOWED`: the cost classifications' and the depreciation asset's `SUGGESTED`;
   - `INVALID_FORMAT`: `SUGGESTED` in `land-building-allocations.ts`, `UNREVIEWED` in `construction-period-interest.ts`, and `SUGGESTED` and `ADVISOR_CONFIRMED` in `tax-classifications.ts`.
7. **Cockpit.**
   - `webapps/cockpit/src/ui/error-text.ts` `FIELD_CODE_TEXTS` already has both texts: `INVALID_FORMAT` „ungültig oder nicht vorgesehen“ and `INVALID_ENUM` „kein vorgesehener Wert“. The table is a plain `Record<string, string>`, not bound to a backend list.
   - `api/client-contract.ts` exports the reason codes of the area „Erwerbe“ (#691) but no union of field codes.
   - The cockpit sends only values from its own lists, so a user sees either code only through a defect.
8. **Pinned answers.** The goldens pin these answers byte for byte:
   - `error-answers-unchanged.test.ts` (`before-vc-x-65.json`: 164 × `INVALID_FORMAT` among its first and last answers, and the hashes of 91 bodies and 80 GETs; its walk sends upper-case candidates to every enum field);
   - `express-behaviour-unchanged.test.ts`;
   - `query-parameters-unchanged.e2e.test.ts`;
   - `body-fields-unchanged.e2e.test.ts`.

   About 60 unit and e2e cases assert `INVALID_FORMAT` for an unknown value.

### The rule (proposal)

1. **A text outside a field's fixed list of texts is `INVALID_ENUM`.** This holds in a body, in a query parameter and in the metadata of a multipart body, for every `z.enum` and every hand-written check of a fixed list of texts (item 3 above). It is decided centrally in `ISSUE_CODES`: an `invalid_value` issue of a `z.enum` whose input is a string is `INVALID_ENUM`. The eight hand-written checks set `INVALID_ENUM` in place of `INVALID_FORMAT` for the same case.
2. **Comma lists** (question 3): one text of the list outside the fixed list makes the parameter `INVALID_ENUM`, named by the parameter as today.
3. **What stays `INVALID_FORMAT`:**
   - a value of another type (the `lettingEnd` precedent);
   - a missing string literal (question 4);
   - an unknown key, a repeated key, and `?status[]=`;
   - the flags `true`/`false` (question 4).
4. **What stays as it is:** `REQUIRED`, `NOT_ALLOWED` and every other route code of "Unchanged guarantees". A known but refused state keeps today's code per area (question 5).
5. **Client contract** (question 6): `api/client-contract.ts` exports `FieldErrorCode`, the union of the §90 field codes the backend sends. The cockpit types `FIELD_CODE_TEXTS` with it, so a code without a text, or a text without a code, fails the typecheck (#623 step 2).

### Edge cases (proposal)

1. **Empty text** (`"reason": ""` in a body, `status=` in a query) is a text outside the list, so it is `INVALID_ENUM` (question 3).
2. **Case:** `"inflow"` for `INFLOW` is outside the list, so it is `INVALID_ENUM`. No value is folded to upper case.
3. **Several wrong fields** are each reported with their own code, in today's order.
4. **A nullable enum** (`treatment`): `null` stays allowed where it is today; another text is `INVALID_ENUM`.
5. **An array of enums** (`specialDepreciation`): the wrong element is named by its path, as today, with `INVALID_ENUM`.
6. **A default** (`basis` `MANUAL`, `reviewState` of the tax classifications): a missing value still takes the default; a wrong text is `INVALID_ENUM`.
7. **`paymentIntervalMonths`** stays `OUT_OF_RANGE` for another integer and `INVALID_FORMAT` for a non-integer.

### Effect on existing clients and tests

- **Clients:** the cockpit shows „kein vorgesehener Wert“ in place of „ungültig oder nicht vorgesehen“ for such a value. Both texts exist; the cockpit itself never sends such a value. No other client is known.
- **Tests:**
  - about 60 unit and e2e assertions change `INVALID_FORMAT` to `INVALID_ENUM` for the case of rule 1;
  - `validation-codes.test.ts` pins the new map (a text outside the list, another type, a missing literal);
  - `query-parameters-rules.test.ts` asserts `INVALID_ENUM` for `param=NOPE` and `param=`.
- **Goldens:** the four goldens of "As the code stands" 8 are re-recorded only for the entries whose code changes. The header of each gets a line naming VC-X-117 and the count of changed entries, as VC-X-147 did. A test checks that every changed entry differs only in `INVALID_FORMAT` → `INVALID_ENUM` (question 7).

### Tests the implementation needs

1. `validation-codes.test.ts`:
   - `kind: 'C'` is `INVALID_ENUM`;
   - `kind: 5` is `INVALID_FORMAT`;
   - a missing `kind` is `REQUIRED`;
   - a missing literal is `INVALID_FORMAT`;
   - a wrong string literal is `INVALID_ENUM` (question 4).
2. Each of the eight hand-written checks: a text outside the list is `INVALID_ENUM`; a known but refused value keeps its code.
3. One query parameter per form (single value, comma list, hand-written comma list): `NOPE` and the empty value are `INVALID_ENUM`, a repeated key is `INVALID_FORMAT`.
4. `lettingEnd` unchanged: `INVALID_ENUM` and `INVALID_FORMAT` as in `loan-letting-end.e2e.test.ts`.
5. The golden check of question 7: apart from the changed code, every answer is byte for byte unchanged.
6. Cockpit: `FIELD_CODE_TEXTS` typed with `FieldErrorCode` (question 6); a missing text fails the typecheck.
7. The whole `yarn test` with the database; `api:inventory:check` unchanged.

### Mutations (each alone must turn a test red)

1. The central map without the `typeof input === 'string'` condition (another type becomes `INVALID_ENUM`).
2. One of the eight hand-written checks left on `INVALID_FORMAT`.
3. The comma lists of `readQuery` left on `INVALID_FORMAT`.
4. `INVALID_ENUM` removed from `FieldErrorCode` (the cockpit's text stays without a code).
5. A golden entry re-recorded with a second difference besides the code.

### Migration

None.

### Release note

`CHANGELOG.md` under „Changed“: „Ein Wert außerhalb der festen Werteliste eines Feldes wird jetzt einheitlich mit `INVALID_ENUM` abgelehnt (bisher `INVALID_FORMAT`, außer bei `lettingEnd`).“

### Open questions

1. **Direction.**
   - **Proposal:** every field answers `INVALID_ENUM` (rule 1). The code says more than „ungültig“, the cockpit already has its text, and §58V named it on purpose.
   - **Alternative:** `lettingEnd` goes back to `INVALID_FORMAT`, and nothing else changes. This is one answer instead of about 60, but the client learns less.
2. **Rollout.**
   - **Proposal:** one code PR changes the backend's answers for every area at once. The map is central, and a per-area switch in `ISSUE_CODES` would be a transition state of its own. The typed code lists of #623 step 2 then follow area by area, as work is due there anyway (question 6).
   - **Alternative:** area by area, as the order „bereichsweise“ reads literally. Each area's `z.enum` is replaced by a helper `enumOf(…)` that sets `INVALID_ENUM`, and an area not yet switched answers `INVALID_FORMAT` until its PR. This gives more PRs and different answers between areas for a while.
3. **Empty value and comma lists.**
   - **Proposal:** an empty text (`status=`, `""`) and a wrong element of a comma list are `INVALID_ENUM` (rule 2, edge case 1).
   - **Alternative:** the empty value stays `INVALID_FORMAT` as a malformed parameter. This needs one more branch in `readQuery` and in the body check.
4. **Literals and flags.**
   - **Proposal:** a wrong string literal (`provenance: "BANK_CSV"`, `system: "X"`) counts as a one-value list and is `INVALID_ENUM`, while a missing one stays `INVALID_FORMAT` as today. The flags `true`/`false` stay `INVALID_FORMAT`: they are yes/no values, not a list of meanings.
   - **Alternative:** literals stay `INVALID_FORMAT` too (fewer changed answers), or the flags also become `INVALID_ENUM`.
5. **Known but refused states** (`SUGGESTED` and others, "As the code stands" 6).
   - **Proposal:** out of this item. They keep today's code per area, and the difference is recorded here as a known inconsistency. A separate item needs a new backlog number (the owner's call).
   - **Alternative:** in this PR, every known but refused state becomes `NOT_ALLOWED`, which changes further answers in three areas.
6. **A union of field codes.**
   - **Proposal:** `FieldErrorCode` in `client-contract.ts`, with `FIELD_CODE_TEXTS` typed by it, in the same code PR. It is one list across the areas, since §90's field codes are not per area.
   - **Alternative:** per-area lists as #623 step 2 names them. A field code belongs to no area, so the list would repeat in each.
7. **Goldens.**
   - **Proposal:** re-record only the changed entries, with a test that they differ in nothing but the code.
   - **Alternative:** re-record the four goldens whole. This is simpler, but a second difference would go unseen.

### Decided (Entscheidung des Projektinhabers, 2027-01-01)

> „Fragen 1–7 wie in meiner Entscheidung vom 01.01. (alle wie vorgeschlagen; zu 5 Backlog-Zeile P3 für NOT_ALLOWED). Mergen.“

1. As proposed: every field answers `INVALID_ENUM` for a text outside its fixed list (rule 1).
2. As proposed: one code PR changes the backend's answers for every area at once.
3. As proposed: an empty text and a wrong element of a comma list are `INVALID_ENUM`.
4. As proposed: a wrong string literal is `INVALID_ENUM`; the flags `true`/`false` stay `INVALID_FORMAT`.
5. As proposed: known but refused states are out of this item and keep today's code per area. The separate item is backlog VC-X-169, P3: those states answer `NOT_ALLOWED`.
6. As proposed: `FieldErrorCode` in `client-contract.ts`, with `FIELD_CODE_TEXTS` typed by it, in the same code PR.
7. As proposed: only the changed golden entries are re-recorded, with a test that they differ in nothing but the code.

### As implemented (VC-X-117)

1. **The central rule** (rule 1). `services/de-backend/src/api/validation.ts`: the error map `ISSUE_CODES` of `parse` first asks `isTextOutsideList`: an `invalid_value` issue of a `z.enum` or a `z.literal` whose input is a string and whose values are all strings is `INVALID_ENUM` (carried as the mark `vc:INVALID_ENUM`, read by `codeOf`), unless every value is `true` or `false` (a flag, question 4) or the text is one of the field's known but refused states (item 3). Everything else is decided as before (`REQUIRED`, `INVALID_FORMAT`, a route's own `params.code`). `bodyErrors`, `fieldErrors` and `readQuery` all read it, so bodies, query parameters, the comma lists built from `z.enum` (`financial-accounts.ts`, `security-deposits.ts`, the WEG lists, `tax-meanings.ts`, …) and the bank import's multipart metadata follow without a change of their own. A wrong string literal (`provenance: "BANK_CSV"`, `system: "X"`, `entityType`, `externalSystem`) is `INVALID_ENUM`; a missing literal and `switchYearForecast` (`z.literal(true)`) other than `true` stay `INVALID_FORMAT`. The empty text and another case are `INVALID_ENUM` (edge cases 1, 2); a nullable, a defaulted and an array enumeration answer as edge cases 4–6 say.
2. **The eight hand-written checks** set `INVALID_ENUM` for a text outside their list: `acquisition-cost-classifications.ts` `reviewState`; `depreciation-asset-dto.ts` `reviewStateOf`, `assetType`, `items.<i>.sourceType`, `items.<i>.role`; the comma lists `anyOf` (`transaction-dto.ts`, also `GET /imports` and the export), `tax-statements.ts` `status` and `depreciation-schedule-versions.ts` `status`. Their known but refused values keep `NOT_ALLOWED` (`SUGGESTED`, a known asset review state, `DEPOSIT_CLOSING`, `WEG_STATEMENT_COST_LINE`).
3. **Known but refused states keep today's code** (question 5). Three fields refused them through a `z.enum` of the allowed subset, which the central rule would have made `INVALID_ENUM`; `refusedAsFormat(schema, states)` in `validation.ts` names them, and the error map answers them `INVALID_FORMAT` as before: `land-building-allocations.ts` `reviewState` (`SUGGESTED`), `tax-classifications.ts` `reviewState` (`SUGGESTED`, `ADVISOR_CONFIRMED`) and `construction-period-interest.ts` `reviewState` of the confirm (`UNREVIEWED` and **`NEEDS_REVIEW`**). **Deviation:** "As the code stands" 6 names only `UNREVIEWED` for the construction-period interest; `NEEDS_REVIEW` is the other known state of `CONSTRUCTION_PERIOD_REVIEW_STATES` the confirm refuses, so it is a known but refused state in the sense of question 5 and keeps `INVALID_FORMAT` too. Backlog VC-X-169 makes all of them `NOT_ALLOWED`.
4. **Unchanged** (rule 3, 4): a value of another type and `null` where none is allowed; an unknown key and a repeated query key (`readQuery`, `bodyErrors`: `INVALID_FORMAT`); `?status[]=`; the flags `counting`, `perProperty`, `checkMre`, `reviewable`, `current` (`z.enum(['true', 'false'])`, `z.enum(['true'])`); `paymentIntervalMonths` (`OUT_OF_RANGE`, a non-integer `INVALID_FORMAT`); `acquisitionCostId` (`z.union` of `"null"` and an id: `INVALID_FORMAT`); `REQUIRED`; every route code and the order of the field errors; `lettingEnd` (`INVALID_ENUM`, another type `INVALID_FORMAT`). No status, no 2xx answer, no route, no stored data and no rule version changed; `api:inventory:check` is unchanged.
5. **Answers that changed**, by the goldens' walks (item 7): 52 of the 171 routes they record, by module acquisitions 5, construction-period-interest 1, depreciation-assets 4, exports 1, financial-accounts 2, imports 2, loans 7, parties 4, property-references 7, rent-reconciliations 1, security-deposits 2, tax-classifications 2, transactions 4, weg-annual-statements 1, weg-memberships 6, weg-special-assessments 1, wegs 2; besides, among the routes added after those records, `GET /imports`, the use statements' create and the MRE property's amend (their own tests). 97 assertions of 37 test files changed from `INVALID_FORMAT` to `INVALID_ENUM`, each for a text outside a list.
6. **Client contract** (rule 5, question 6). `api/field-error-codes.ts` (a file of its own, so `validation.ts` stays under the size limit) exports `FIELD_ERROR_CODES` and its union `FieldErrorCode` (47 codes: the field codes of §90 the backend sends, read from every place that writes one); `client-contract.ts` re-exports the type. `FieldError.code` stays `string` (a client reads any code). The cockpit's `FIELD_CODE_TEXTS` (`webapps/cockpit/src/ui/error-text.ts`) is a `Record<FieldErrorCode, string | null>`: a code without an entry, or an entry without a code, fails the typecheck. **Deviation:** 20 codes the backend sends had no German text before this PR (`NOT_ALLOWED`, `NOT_AMENDABLE`, `INVALID_TERM`, `UNKNOWN_CATEGORY`, `RANGE_TOO_LONG`, the `NOT_ALLOWED_WITH_…` and `NOT_ALLOWED_FOR_REASON`/`_CHANGE` codes, among others); they are listed with `null` and shown as `Code …`, as before, because new cockpit texts are no part of this item. Giving them texts is VC-X-170 (P3, Entscheidung des Projektinhabers, 2027-01-01: area by area under standing authorization, following `ui-guide.md` §7; see the subsection "Decided under standing authorization" below, one numbered item per area). `vc-x-117-goldens.test.ts` checks the list against every field code the goldens hold; a code the backend starts to send without adding it there is not caught by the typecheck (the backend writes codes as strings).
7. **Goldens** (question 7). Only the entries whose codes moved were written again (`VC_X117_RERECORD=1`, then Prettier): `error-answers-golden/before-vc-x-65.json` 18 bodies and 27 queries, `schema-fields-before-vc-x-66.json` 14 bodies and 4 queries, `query-parameters-golden/before-vc-x-61.json` 1 entry, `body-fields-golden/before-vc-x-69.json` 2 entries, `express-behaviour-golden/before-vc-x-66.json` none (no probe sends such a value). Each changed entry carries `vcX117Before`, the hash of its earlier record. `vc-x-117-goldens.test-support.ts` maps an answer back (`asBeforeVcX117`: every field error `INVALID_ENUM` read as `INVALID_FORMAT`, `lettingEnd` excepted); `error-answers-unchanged.test.ts` checks on every run that each route's answers, mapped back, hash to its earlier record, and `vc-x-117-goldens.test.ts` checks the text goldens' entries on the files. **Deviation:** a recorded weak ETag (`W/"89-<hash>"`, body-fields golden) names the body's length, which the shorter code changed (`89` → `87`); the mapping back reads it with the length of the mapped body, so it is not counted as a second difference. The four tests' headers name VC-X-117 and their counts.
8. **Tests.** `validation-codes.test.ts` (test 1: `kind: 'C'`, the empty text and another case `INVALID_ENUM`, `kind: 5` and `null` `INVALID_FORMAT`, missing `REQUIRED`, a missing literal `INVALID_FORMAT`, a wrong literal `INVALID_ENUM`; a nullable, defaulted and array enumeration and several fields in order; the flags and `z.literal(true)`; `refusedAsFormat`); each hand-written check and each refused state in its route test (test 2: `acquisition-cost-classifications.test.ts`, `depreciation-assets.test.ts`, `depreciation-separate-asset.test.ts`, `depreciation-purchase-methods.test.ts`, `land-building-allocations.test.ts`, `construction-period-interest.test.ts`, `tax-classifications.test.ts`); `query-parameters-rules.test.ts` for all 26 comma lists (`NOPE` and the empty value `INVALID_ENUM`, the key repeated `INVALID_FORMAT`), `exports.test.ts` for the single values `rows` and `dialect`, `import-batches.test.ts`, `tax-statements.test.ts` and `depreciation-schedule-versions-preamble-order.test.ts` for the hand-written lists (test 3); `loan-letting-end.e2e.test.ts` gains `lettingEnd: 5` (`INVALID_FORMAT`) and `""` (`INVALID_ENUM`) (test 4); the golden checks of item 7 (test 5); the cockpit's typecheck (test 6).
9. **Mutations** (each applied alone, restored from a copy; each turned a test red):
   1. the central rule without the string condition: `validation-codes.test.ts` (another type and `null` became `INVALID_ENUM`; 4 cases) and `tax-statements.test.ts` (`kind: null`);
   2. `assetType` left on `INVALID_FORMAT`: `depreciation-assets.test.ts` ("every 400 with its field code");
   3. `readQuery` mapping `INVALID_ENUM` back to `INVALID_FORMAT` (every query list left as before): `query-parameters-rules.test.ts` (27 cases);
   4. `INVALID_ENUM` removed from `FIELD_ERROR_CODES`: the cockpit's typecheck (`error-text.ts`, TS2561, a text without a code); and, the other way round, `INVALID_ENUM` removed from `FIELD_CODE_TEXTS`: TS2741 (a code without an entry);
   5. a changed golden entry with a second difference (a byte of the body-fields entry's text): `vc-x-117-goldens.test.ts`; and `assetType` answering another code, re-recorded: `rerecordVcX117` refuses it and `error-answers-unchanged.test.ts` (the VC-X-66 schema walk) is red;
   6. beyond the list: `refusedAsFormat` of `land-building-allocations.ts` emptied: `land-building-allocations.test.ts`; the flag exception removed: `validation-codes.test.ts` and `query-parameters-rules.test.ts`.
10. **Migration:** none.

### Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2027-01-01): the cockpit texts of VC-X-170

The owner released VC-X-170 on #773 („Erledigung bereichsweise nach Vollmacht, die Texte folgen den Mustern von ui-guide §7; abweichende Texte zu mir.“) and started it on 2027-01-01 („VC-X-170 jetzt beginnen, bereichsweise nach Vollmacht; es füllt die Lücke und braucht keine Entscheidung.“). Each area's pull request gives the codes of its area a text in `FIELD_CODE_TEXTS`, in the pattern of the texts already there (ui-guide §4.4, §7.4): a short phrase after the field name as the server sent it, lower case, no full stop, no value inserted, at most one short reason in brackets. Where an area already has its own sentence for a code (a form binding the refusal to its input), that sentence stays; the entry here is what the summary of a refusal shows. No backend change, no route, no migration. A text that departs from the pattern goes to the owner and stays `null` until he decides.

1. **Buchungen** (split editor and correction; `PUT /transactions/{id}/splits`, `POST /transactions/{id}/correct`):
   - `UNKNOWN_CATEGORY` (`splits.i.financialCategoryCode`, unknown or inactive category): „unbekannte oder nicht mehr aktive Kategorie“;
   - `NOT_ALLOWED_WITH_SECURITY_DEPOSIT` (an object or a Loan beside a deposit, §58A): „neben einer Kaution nicht vorgesehen (eine Kaution gehört zu keinem Objekt und keinem Darlehen)“, as `NOT_ALLOWED_WITH_LOAN` names its reason;
   - `NOT_ALLOWED_WITH_WEG_STATEMENT` (a Loan or a deposit beside an annual statement): „neben einer Jahresabrechnung nicht vorgesehen“;
   - `NOT_ALLOWED_WITH_WEG_ASSESSMENT` (a Loan, a deposit or a statement beside a special assessment): „neben einer Sonderumlage nicht vorgesehen“.

   The split editor's own sentences (`transactions/references.ts`, `weg/proposal-texts.ts`) are unchanged. Test: `shell.test.tsx` („the split codes of the area „Buchungen“…“); mutation: `UNKNOWN_CATEGORY` back to `null` turns it red.

   Confirmed by the owner afterwards (Entscheidung des Projektinhabers, 2027-01-01): „Die vier Texte für den Bereich Buchungen: Go.“
2. **Darlehen** (`POST /loans/{id}/close`, `GET /loans/{id}/schedule`, and every amendment that names a fixed field):
   - `NOT_ALLOWED_FOR_REASON` (`refinancedByLoanId` with a reason other than `REFINANCED`, §41): „nur beim Grund „Umgeschuldet“ vorgesehen“, the reason's label in the cockpit;
   - `SELF_REFERENCE` (`refinancedByLoanId` is the Loan itself): „das Darlehen kann nicht sein eigenes Nachfolgedarlehen sein“;
   - `BEFORE_FROM` (the schedule's `to` before `from`): „liegt vor dem Beginn des Zeitraums“;
   - `NOT_AMENDABLE` (a fixed field named in the amendment of a Loan, a membership, a deposit, a rental contract reference or an AfA asset): „nach dem Anlegen nicht mehr änderbar“, fitting every place it is sent. The cockpit's forms never send a fixed field; their sentences („Nicht änderbar: Darlehen ungültig setzen und neu erfassen.“, the membership's) stay.

   Test: `shell.test.tsx` („the codes of the area „Darlehen“…“); mutation: `SELF_REFERENCE` back to `null` turns it red.
3. **Steuern und AfA** (`POST /tax-classifications`, the AfA assets, the cost classifications, the construction-period interest, the annual statement's reserve lines and a split's `direction`):
   - `NOT_ALLOWED` (about 30 places: a field this record, state or type does not take, e.g. `advisorPartyId` without an advisor's confirmation, `sourcePosition` on a split, a currency other than EUR): „in diesem Zusammenhang nicht vorgesehen“, neutral, so it reads right after each field;
   - `NOT_ALLOWED_WITH_TREATMENT` (a field the chosen treatment does not take, e.g. `distributionYears` without §82b): „bei dieser steuerlichen Behandlung nicht vorgesehen“;
   - `NOT_ALLOWED_WITH_TAX_CATEGORY` (`itemized`, `netAmount`, `annuallyRecurring` on a line that is no maintenance): „bei dieser Steuerkategorie nicht vorgesehen“;
   - `TAX_CATEGORY_TREATMENT_MISMATCH` (`treatment` that does not fit the tax category, §56): „passt nicht zur Steuerkategorie“;
   - `COMPLETION_YEAR_REQUIRED` (a building confirmed without `buildingCompletionYear`): „ohne Jahr der Fertigstellung nicht zu bestätigen“.

   The texts name the refused field and its context only; none states a tax classification (that is why `ADDITION_IN_ACQUISITION_YEAR` stayed with VC-X-158; since VC-X-158 it stands in this block with its decided text, below). Test: `shell.test.tsx` („the codes of the area „Steuern und AfA“…“); mutation: `NOT_ALLOWED` back to `null` turns it red.
4. **WEG** (`POST /weg-memberships/{id}/special-assessments`, `POST /weg-special-assessments/{id}/amend`, field `instalments`):
   - `INSTALMENTS_DO_NOT_SUM` (the instalments do not add up to the unit's share): „die Raten ergeben zusammen nicht den Anteil der Wohnung“;
   - `DUE_DATES_NOT_INCREASING` (the due dates do not rise strictly with the position): „die Fälligkeiten steigen nicht in der Reihenfolge der Positionen“.

   The form's own sentences (`weg-statement-labels.ts`: „Die Raten ergeben nicht den Anteil der Wohnung.“, „Die Fälligkeiten müssen in der Reihenfolge der Positionen aufsteigen.“) stay. Test: `shell.test.tsx` („the codes of the area „WEG“…“); mutation: `INSTALMENTS_DO_NOT_SUM` back to `null` turns it red.
5. **Miete und MRE** (rent notices and reconciliation, `POST /mre-tenants/{id}/lease/amend`, the rental contract references):
   - `INVALID_TERM` (`term`, `mreRentTerm`: not MRE's `YYYYMMDDHH` with a real date and hour): „kein gültiger Terminschlüssel aus MRE (JJJJMMTTHH)“;
   - `RANGE_TOO_LONG` (`to`: a window of 13 months or more, §37.3): „Zeitraum länger als 12 Monate“, the fixed limit, no value of the request;
   - `NOT_ALLOWED_FOR_CHANGE` (a field the chosen kind of lease change does not take): „bei dieser Art der Änderung nicht vorgesehen“;
   - `NOT_ASCENDING` (`rentDueDays.i.validFrom` not after the entry before it): „liegt nicht nach dem vorigen Eintrag“.

   The forms' own sentences (`ManualMatch.tsx`, `SuggestForm.tsx`, the lease editor's) stay; MRE's behaviour is not touched. Test: `shell.test.tsx` („the codes of the area „Miete und MRE“…“; until VC-X-158 it also checked that `ADDITION_IN_ACQUISITION_YEAR` still showed its code); mutation: `INVALID_TERM` back to `null` turns it red.

With item 5, every field code the backend sends had a German text except `ADDITION_IN_ACQUISITION_YEAR`, which came with VC-X-158 as the owner decided. Since VC-X-158 every field code the backend sends has one, and the block „Codes the backend sends without a German text yet“ of `FIELD_CODE_TEXTS` is gone.

`ADDITION_IN_ACQUISITION_YEAR` departs from the pattern (the wording of a tax classification), so it stayed `null` until VC-X-158. The owner decided (Entscheidung des Projektinhabers, 2027-01-01): „einverstanden, der Text kommt mit VC-X-158; bis dahin „Code …“. Vorgabe für dann: „Zugang im Erwerbsjahr oder davor: gehört zur Gebäudebasis des Erwerbs, nicht zu den nachträglichen Kosten; Einordnung prüfen.“ Änderungen daran kommen mit dem VC-X-158-PR zu mir.“ With the VC-X-158 spec he replaced the prescribed text by the proposal (Entscheidung des Projektinhabers, 2027-01-02, on #783, question 2: „der vorgeschlagene Text: „Zugang im Erwerbsjahr oder davor: gehört zu den Anschaffungskosten des Wirtschaftsguts, nicht zu den nachträglichen Kosten; Einordnung prüfen.“ Er ist richtiger als meine Vorgabe.“; `api/depreciation.md` §59H "Amendment of 2027-01-01", rule 9). **Implemented (VC-X-158):** `FIELD_CODE_TEXTS` (`webapps/cockpit/src/ui/error-text.ts`) carries that text verbatim, full stop included, in the block of the area „Steuern und AfA“ (item 3); after the field name it reads `items: Zugang im Erwerbsjahr oder davor: gehört …; Einordnung prüfen.` Test: `shell.test.tsx` („the codes of the area „Steuern und AfA“…“, character for character); mutations: the entry back to `null`, or the text without its full stop, each turns it red.

---

# 91. Derived Data Traceability

Derived endpoints should expose enough metadata to explain results.

Example metric response:

```json
{
  "metricCode": "LTV",
  "value": "0.68",
  "formulaVersion": "1",
  "inputs": {
    "marketValuationId": "...",
    "loanIds": ["..."]
  }
}
```

---

# 92. Audit API

Read-only audit queries:

```text
GET /api/v1/audit-records
GET /api/v1/entities/{entityType}/{entityId}/audit-records
```

Audit history should not be editable through normal user APIs.

---

# 93. Health APIs

Operational endpoints:

```text
GET /health
GET /ready
```

May expose dependency status such as:

- database
- MRE
- document storage

Do not leak secrets.

---

# 93A. Request Logging and a Rate Limit for `/api/v1` (VC-X-10, implemented: no migration)

**Status:** **implemented** (VC-X-10, code PR #599; no migration; "As implemented (VC-X-10)" at the end of this section). The project owner decided on 2026-12-25 that VC-X-10 comes before the go-live, first as this spec, with the requirements quoted below ("The decided basis"), and on the same day decided questions 1–8 (section "Decided" at the end): as proposed, with deviations in question 2 (a `403` for a foreign Realm counts as a failed sign-in) and question 4 (with one shared address, limit (b) is switched on at 1 800 a minute and limit (a) stays log-only). The rules below are written in their decided form. Migration: none.

**What it amends:** every answer of the DE backend (one header, `X-Request-Id`, question 3), the backend's output on stdout (one JSON line per request, start and background lines as JSON too), the error handler of `api/errors.ts` (a `500` is logged), and a new middleware in front of the access guard of `/api/v1` (`429` when a limit is exceeded). It replaces the open line of [mre-integration §47.1](mre-integration.md#471-resolved-mechanism-spike-vc-0-06-pinned-baseline-479d0ad) ("rate limiting remains open (VC-X-10)") and of `betrieb.md` §9.8 ("VC-X-10 (Logging, Rate-Limit): offen"), and it gives the request id that the owner tied to VC-X-10 on 2026-11-06 (§58S, #290 question 4).

**Unchanged guarantees:**
- Every status, body, error code and figure of every answer that is not a `429` stays as it is. The error bodies of `error-answers-golden/` stay byte for byte; only a header is added.
- §16.2 (`Cache-Control: no-store`, no `304` under `/api/v1`) and §47.1 (delegated verification, the bounded cache) stay as they are.
- DE writes no file: no log file, no limiter state on disk, nothing in the database. No migration.
- No personal value reaches the log: no body, no query string, no name, address, email, IBAN, no `Authorization` or cookie header, no token, no token hash.
- The MRE authenticator's sign-in (`/api/v2/authenticator/landlord/signin`) is not touched by DE: it runs through Caddy to the MRE gateway (§47.2 point 1) and never reaches the DE backend (question 2).

### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-25, nächste Arbeiten, Punkt 4:

> „4. VC-X-10, Logging und Ratenbegrenzung: ja, vor dem Go-live. Zuerst ein Spec-PR mit diesen Vorgaben: • Logging strukturiert als JSON auf stdout, je Anfrage: Zeitstempel, Request-ID, Methode, Pfad ohne Query-String, Status, Dauer, Realm-ID. Nie: Body, Query-Parameter, Namen, Adressen, Header mit Anmeldedaten. Fehler mit Stack nur ohne Anfrageinhalt. Die Request-ID geht als Header an den Client zurück. • Ratenbegrenzung an einer Stelle, bevorzugt im Backend als Middleware vor der Authentifizierung, damit sie auch ohne Proxy wirkt: ein Limit je Client-Adresse für fehlgeschlagene Anmeldungen (streng) und eines für alle Anfragen unter /api/v1 (großzügig). Antwort 429 mit Retry-After, ohne Body-Details. Die Zahlen schlägt die Spec vor; die Adresse kommt aus dem Proxy-Header nur, wenn der Proxy sie setzt (trust proxy nur für die Caddy-Adresse). • Keine Protokolldatei auf Platte durch das Backend; Aufbewahrung regelt der Betrieb (betrieb.md).“

Earlier, on the request id (Entscheidung des Projektinhabers, 2026-11-06, #290 question 4, §58S): „Ja, als Teil von VC-X-10.“

### As the code stands (main `ecea3df`; paths relative to `services/de-backend/src/`)

- **Server:** Express 5 (`package.json`: `express ^5.3`; runtime dependencies are only `busboy`, `csv-parse`, `decimal.js`, `express`, `kysely`, `pg`, `zod`). `api/app.ts` `createApp`: `x-powered-by` off, `noStore` (§16.2), `/health/live` and `/health/ready` without access check, then the router under `/api/v1`: `unconditionalReads`, `slashAfterMountAsExpress4`, `requireDeAccess(verifyPrincipal)`, `optionsAsExpress4`, `/api/v1/health`, the domain routers; at the end a JSON `404` and `errorHandler`. No `trust proxy` setting (Express default: `req.ip` is the socket address).
- **Logging today:** plain `console.log` / `console.error` lines: start lines in `main.ts` (tax rule references, `de-backend listening on port …`, the switches), the daily jobs (idempotency cleanup, audit pseudonymisation, `log`/`logError` injected), shutdown, and one line in `api/exports.ts` for an export broken off after its first byte (§58S edge case (e), without request id). **No line per request, and a `500` is not logged at all**: `errorHandler` answers `INTERNAL_ERROR` and drops the error.
- **Authentication:** there is **no sign-in route in DE**. `requireDeAccess` (`api/access-middleware.ts`) reads `Authorization` and the `organizationid` header and calls the verifier (§47.1: MRE `GET /api/v2/realms`, cached per token and Realm for at most 30 s). Its outcomes are `AccessError` codes `UNAUTHENTICATED` (`401`), `FORBIDDEN` (`403`), `AUTH_UNAVAILABLE` (`503`), answered by `sendAccessError` through the central table `api/error-answers.ts`. **One code `FORBIDDEN` for several causes:** `verifyMrePrincipal` (`integrations/mre/mre-auth.ts`) throws `MreAuthError` `NOT_A_REALM_MEMBER` when no Realm is given, when MRE answers `403`, when the token is not a landlord user token, and when the caller is not a member of the given Realm (`Caller is not a member of the Realm`: the Realm is not among the caller's, or the caller is not among its members); `mrePrincipalVerifier` (`wiring.ts`) maps all of them to `FORBIDDEN`; and `assertDeAccess` (`application/access.ts`) throws `FORBIDDEN` for a member whose role has no DE access (`renter`). The answer's body is the same for all (`403 FORBIDDEN`, "No access to this Realm."). A token that is not a formally valid JWT is refused before any MRE call; every formally valid one costs one MRE call unless cached.
- **The cockpit's session** (`webapps/cockpit/src/session/session.ts`) renews the 30-s token 5 s before `exp` and retries once after a `401`. A working cockpit therefore produces a `401` only rarely (a renewal that lost the race, a sleeping device).
- **The proxy:** `deploy/caddy/Caddyfile` sends `/api/v1` and `/api/v1/*` to `de-backend:8090` with `reverse_proxy`, which sets `X-Forwarded-For` to the address the request came from (Caddy trusts no incoming `X-Forwarded-For`: no `trusted_proxies` is configured). Caddy runs in `docker-compose.proxy.yml` on the network `net`, which has no fixed subnet and no fixed address (`docker-compose.yml`, `networks: net:`). `de-backend` also publishes `127.0.0.1:8090` on the host; such a request arrives without Caddy, from the bridge's address.
- **Error envelope:** `api/error-envelope.ts` `sendError`: `{ "error": { "code", "message", "details"? } }`. §13 has no category for a rate limit; §14 has no row for `429`.

### The rule (proposal)

1. **One JSON line per request on stdout.** When the answer is finished (`res` `finish`, or `close` for a connection that ended first), the backend writes exactly one line, `JSON.stringify` of an object with these keys, in this order:
   - `ts`: the time the request arrived, ISO 8601 in UTC with milliseconds (`2026-12-25T10:15:30.123Z`);
   - `level`: `"info"` for a status below 500, `"error"` for 500 and above;
   - `msg`: `"request"`;
   - `requestId`: the id of rule 3;
   - `method`: the HTTP method;
   - `path`: the path as received, **without** the query string (everything from the first `?` cut off) and without the fragment, at most 200 characters (longer ones cut, ending in `…`);
   - `status`: the status sent, or `0` when the connection closed before an answer;
   - `durationMs`: whole milliseconds from arrival to finish;
   - `realmId`: the `mreRealmId` of the **verified** principal (`res.locals.principal`), or `null` when the request was not verified (health routes, `401`, `403`, `429`, `404` outside `/api/v1`). The raw `organizationid` header is never logged;
   - `clientKey`: the tag of the client address of rule 10 (8 hex digits, never the address).
2. **Never logged, by any line:** a request or response body; the query string or any query parameter; any header (in particular `Authorization`, `Cookie`, `organizationid`); a token, its claims or its hash; an email, name, address or IBAN; the client address (question 6). The client address is used by the limiter in memory only; the log carries only the tag `clientKey` of rule 10, never the address.
3. **Request id:** for every request the backend generates a new id (`crypto.randomUUID()`), keeps it in `res.locals`, writes it into the line of rule 1 and sends it back as the response header **`X-Request-Id`** on every answer, including the health routes, `404`, `429` and `500`. An incoming `X-Request-Id` is ignored, never echoed (question 3, decided). No `traceparent` header is read or sent, and the request id is not put into any body, not even of a `500` (its body stays as in `error-answers-golden/`).
4. **Errors:** a `500` from `errorHandler` (and an error after the first byte of an export, §58S edge case (e)) writes one more line with `level: "error"`, `msg: "unhandled error"`, `requestId`, `name` (the error's constructor name), `code` (a PostgreSQL `SQLSTATE` or Node error code if present, else `null`) and `stack`: the stack **frames only** (the lines starting with `at `), never the first line with the message, never the error's `message`, never `detail`, `where`, `hint` or any other field of a `pg` error (question 5, decided). The answer to the client stays `500 INTERNAL_ERROR` as today. §58S's export line moves to this form and gets the request id.
5. **Process lines as JSON too:** the start lines, the daily jobs and shutdown write `{ "ts", "level", "msg" }` with the same text as today in `msg` (e.g. `"de-backend listening on port 8090"`), so stdout is JSON line by line. Their content does not change.
6. **The limiter sits in one place:** a middleware on `/api/v1`, **before** `requireDeAccess`, so it works with or without a proxy and protects the MRE call of §47.1. `/health/live` and `/health/ready` are not limited (question 7). Two limits per client address (rule 8), both in memory of the one process:
   - **(a) failed sign-ins, strict:** one failure for the address is counted for every answer of `requireDeAccess` that is `401 UNAUTHENTICATED` (missing, malformed, invalid or expired token) **or** `403 FORBIDDEN` **because the caller is not a member of the given Realm** (a foreign Realm; question 2, decided). No other `403` counts (no Realm given, MRE's own `403`, a token that is not a landlord user token, a member whose role has no DE access), nor `503`. Because the answer code is the same, the code PR tells them apart by an internal reason: `AccessError` gains an optional field `reason`, set to `FOREIGN_REALM` only where `verifyMrePrincipal` finds no membership for the given Realm (carried through `mrePrincipalVerifier` from a matching `MreAuthError` reason), and `requireDeAccess` reports the outcome (`UNAUTHENTICATED`, `FOREIGN_REALM` or none) to the limiter through `res.locals`. The reason is never sent to the client, never logged with the Realm id, and the answer body stays byte for byte as today. With **10 failures within 5 minutes** the address is blocked: every request under `/api/v1` from it is answered `429` until the 5-minute window that holds the tenth failure has passed since that failure (fixed window per address, started by the first failure).
   - **(b) all requests, generous:** **600 requests per minute** per address under `/api/v1` by default (fixed window of 60 s per address, started by its first request), set by `DE_RATE_LIMIT_REQUESTS_PER_MINUTE` (rule 10; 1 800 in the shared-address case of question 4). Requests above the number in that window get `429`. A request answered `429` does not count.
   The numbers are question 1 (decided as proposed).
7. **The `429` answer:** status `429`, header `Retry-After` with the whole seconds until the window ends (at least `1`), `X-Request-Id`, `Cache-Control: no-store` (§16.2), and the body of the error envelope without details: `{ "error": { "code": "RATE_LIMITED", "message": "Too many requests." } }`. Neither the limit, the count nor which of (a)/(b) applied is told. §13 gains the category `RATE_LIMITED` and §14 the row "Too many requests (§93A) | 429". The access guard and the MRE call are not reached.
8. **The client address:** with **`DE_TRUSTED_PROXY`** unset, the address is the socket address (`req.socket.remoteAddress`) and every `X-Forwarded-For` is ignored. With `DE_TRUSTED_PROXY` set to one IP address, a request **whose socket address equals it** is keyed by the **last** entry of its `X-Forwarded-For` (the one Caddy appended); a request from any other address is keyed by its socket address and its `X-Forwarded-For` is ignored. Express's `trust proxy` is set to exactly that one address, nothing else (no `true`, no hop count, no subnet). An IPv4-mapped IPv6 address (`::ffff:10.0.0.5`) counts as the IPv4 address. A missing or unparsable `X-Forwarded-For` from the proxy falls back to the socket address. `DE_TRUSTED_PROXY` is read once at start by `config.ts`; a value that is not one IPv4 or IPv6 address stops the start with `Invalid configuration: DE_TRUSTED_PROXY`. The start writes one line `rate limit: client address from …` (`socket address` or `X-Forwarded-For of the trusted proxy`), without the address itself.
9. **Caddy gets a fixed address** so that rule 8 can name it: `docker-compose.yml` gives `net` a fixed private subnet and `docker-compose.proxy.yml` gives `caddy` a fixed address in it and sets `DE_TRUSTED_PROXY` for `de-backend` to that address (question 4). The base stack without the proxy leaves `DE_TRUSTED_PROXY` unset. The chosen subnet must not overlap the home network, the VPN (e.g. WireGuard `10.8.0.0/24`, `betrieb.md` §9.2.1) or another Docker network on the host; giving an existing `net` a subnet means recreating it once (`docker compose down`, then `up`; the volumes stay).
10. **Two settings, one per limit, and the check on the installation:** Docker Desktop, Colima/Lima and other VM setups forward the published ports from the host into the VM (`betrieb.md` §9.6.1: Colima with `vmType vz`), and Docker's `docker-proxy` can answer for the published port. Then Caddy may see **one address for every device** (the VM's gateway or the proxy's), not the device's own. The code PR therefore ships each limit with its own setting, read once at start by `config.ts`:
   - **`DE_RATE_LIMIT_SIGNIN`** for limit (a) and **`DE_RATE_LIMIT_REQUESTS`** for limit (b), each `on` (default in CI and the base stack) or `log-only`;
   - **`DE_RATE_LIMIT_REQUESTS_PER_MINUTE`** for the number of limit (b): a whole number from 1 to 100 000, default `600`.
   Nothing else is configurable (window lengths, the 10 failures in 5 minutes of limit (a) and the bounds of rule 11 stay fixed in the code); an invalid value of any of the three stops the start with `Invalid configuration: <name>`. The start line of rule 8 also names the two modes and the number (no address). In `log-only` a limit counts and decides as in rule 6, but answers nothing with `429`; it writes the line `rate limit: would block` (with `requestId` and which limit, `signin` or `requests`, without the address) instead. The two limits are independent: a request blocked by a limit that is `on` gets `429`, whatever the other's mode.
   **The check:** two devices (e.g. a laptop and a phone in the VPN) each open the cockpit; the operator compares the field `clientKey` of their request lines: a short, non-reversible tag of the address used as key (the first 8 hex digits of an HMAC-SHA-256 of the address with a key drawn at each start, so it is never the address and cannot be compared across restarts). `clientKey` is the only addition to rule 1's keys (after `realmId`); it is written in every mode.
   - **Two different tags:** the address is per device; both limits are `on`, limit (b) at 600.
   - **One tag for both** (all devices share one address): `DE_RATE_LIMIT_REQUESTS=on` with `DE_RATE_LIMIT_REQUESTS_PER_MINUTE=1800`, and `DE_RATE_LIMIT_SIGNIN=log-only` (question 4, decided). This is not a go-live blocker. `betrieb.md` §9.8 records this state and the ways to a per-device address; when one of them works, the check is repeated and both limits go to `on`, (b) back to 600.
   The project owner runs the check with two devices himself on the go-live day (question 4, decided); the proxy stack ships `on`/`on`/`600` until then.
11. **Memory bounds:** at most 10 000 addresses per limit; an entry whose window has passed is removed when next read and by a sweep once a minute (`unref()`'d, cleared on shutdown). When the table is full, the oldest entry is dropped first. A restart empties both limits (the state is per process, like §47.1's cache; with more than one instance each counts alone, VC-X-11).
12. **No file on disk:** the backend writes only to stdout and stderr (stderr only for a crash before the logger exists). Keeping, rotating and deleting the lines is the operator's job through Docker's log driver. The code PR sets, in `docker-compose.yml` for the service `de-backend` only, `logging: { driver: json-file, options: { max-size: 10m, max-file: "5" } }` (about 50 MB, rotated by Docker; question 8, decided), and `betrieb.md` §9.8 says where the lines are (`docker compose logs de-backend`), that they carry no personal values by rule 2, and how they are rotated.
13. **No new dependency:** the logger and the limiter are plain TypeScript in `api/` (`request-log.ts`, `rate-limit.ts`) and `config.ts`; no `pino`, no `express-rate-limit` (question 5, decided).
14. **Out of scope:** MRE's own paths behind Caddy (sign-in, refresh, the landlord API) are not limited by this change (question 6, decided); a rate limit for the MRE sign-in in Caddy is the backlog row VC-X-130.

### Edge cases (proposal)

1. **Behind Caddy without `DE_TRUSTED_PROXY`:** every request has Caddy's address, so all clients share one bucket; ten failed sign-ins of anyone block everyone for 5 minutes. That is why rule 9 sets it in the proxy stack, and the start line of rule 8 says which way is used. The same holds for a shared address under a VM (rule 10): there limit (a) runs `log-only`.
2. **A forged `X-Forwarded-For`** from a client: Caddy replaces it (no `trusted_proxies`), and the backend reads only the last entry and only from the trusted address. A request on the host port `127.0.0.1:8090` comes from the bridge, not from Caddy, so its header is ignored.
3. **A `401` because MRE was slow:** MRE down gives `503 AUTH_UNAVAILABLE`, which does not count; only `401` and the foreign-Realm `403` count.
4. **`403`:** a foreign Realm (a valid landlord token whose holder is not a member of the Realm in `organizationid`) counts as a failed sign-in (question 2, decided). A renter in his own Realm, a request without `organizationid`, MRE's own `403` and a token that is not a landlord user token do not count in (a). Every `403` counts in (b).
4a. **A cockpit after a Realm change:** the cockpit sends only Realms that MRE listed for the session, so a working cockpit produces a foreign-Realm `403` only if a membership was removed during the session; each such request counts once in (a), far below 10.
4b. **Both limits in `log-only`:** nothing is answered `429`; the lines `rate limit: would block` still show what would have been blocked.
5. **A blocked address that sends a valid token** stays blocked until the window ends (the limiter runs before the guard; rule 6).
6. **Parallel first requests** of one address: the counter of (b) is updated synchronously in one process, so no request slips past limit (b). Limit (a) counts a failure only when the answer `401` or foreign-Realm `403` is known, that is after the MRE check of §47.1, which is asynchronous: requests already waiting for MRE when the tenth failure is counted still get their `401` (and count), so an address can get a few more than ten such answers in the window before the block takes effect. The block itself is checked before the guard and holds for every request that starts afterwards. This is accepted; a stricter count (reserving a failure before the MRE call) would block correct requests too.
7. **A connection closed before the answer** is logged with `status: 0`; it counts in (b).
8. **A path with personal-looking text** (a client calls `/api/v1/<anything>`): logged as received, cut at 200 characters; the routes of `api-inventory.md` carry only ids in their paths.
9. **`OPTIONS` and `HEAD`** under `/api/v1` are counted in (b) and logged like any request.
10. **An error after the first byte** (§58S): the request line has the status already sent (`200`) and the error line of rule 4 follows with the same `requestId`.

### Effect on existing clients and tests

- **Clients:** every answer gains `X-Request-Id`; the cockpit ignores it (it may show it in a later error text, not in this change). A client above the limits gets `429`; the cockpit treats an unknown status as an error today. Nothing else changes.
- **`express-behaviour-unchanged.test.ts`** records response headers (all but `date`); it must leave out `x-request-id` as it leaves out `date`, and the golden file stays unchanged. **`error-answers-unchanged.test.ts`** compares bodies only: unchanged.
- **`main-listen.test.ts`** finds the source line `console.log(`de-backend listening on port ${config.PORT}`);` in `main.ts`; it follows the line to its new form (the order "throw before listening is logged" stays what it checks).
- **`api-inventory.md`:** no route is added or removed; the inventory and its hash stay. `client-contract.ts` gains nothing (no route, no DTO).
- **CI's `compose-smoke` and the cockpit's browser run** make far fewer than 600 requests a minute per address and few `401`s; the scripts send two deliberate `401`s (`compose-auth-smoke.sh`, `compose-cockpit-gate.sh`: no token), far below 10.

### Tests the implementation needs

1. One request writes exactly one line that `JSON.parse` reads, with the keys of rule 1 in that order; `path` without the query (`/api/v1/transactions?status=OPEN&x=1` → `/api/v1/transactions`); `realmId` set for a verified request and `null` for `401`, health and `404`.
2. A request with a body, a query string, `Authorization`, `Cookie` and `organizationid` (synthetic values, e.g. the marker `SECRET-MARKER-93A`): no line contains the marker, the token or the header names' values.
3. `X-Request-Id` is a fresh UUID on `200`, `404`, `401`, `429`, `500` and `/health/live`; an incoming `X-Request-Id: abc` is not echoed; two requests get two ids; the logged id equals the header.
4. A `500` (a stubbed command throwing an error with a message holding the marker and a `pg`-like `detail`): the answer stays `500 INTERNAL_ERROR`; one error line with `name`, `code`, frames only; the marker and `detail` are not in any line.
5. Limit (a): nine `401`s pass, the tenth `401` is answered `401`, the eleventh request (with a valid token) gets `429` with `Retry-After` and the body of rule 7; after the window (fake clock) the address is free again. Ten foreign-Realm `403`s (a stub verifier throwing `FORBIDDEN` with reason `FOREIGN_REALM`) block the same way, and a mix of five `401`s and five foreign-Realm `403`s does too. `503`, a renter's `403`, a `403` without `organizationid` and a `403` for a token that is not a landlord user token do not count (ten of each pass). The `403` body is byte for byte the one of `error-answers-golden/` with and without the reason.
5a. `verifyMrePrincipal` and `mrePrincipalVerifier`: the reason `FOREIGN_REALM` is set only for "not a member of the given Realm" (Realm absent from the caller's Realms, caller absent from its members) and for none of the other `NOT_A_REALM_MEMBER` causes.
6. Limit (b): 600 requests pass, the 601st gets `429`; with `DE_RATE_LIMIT_REQUESTS_PER_MINUTE=1800`, 1 800 pass and the 1 801st gets `429`; a second address is not affected; after 60 s (fake clock) it passes again; a `429` does not count.
7. Address: without `DE_TRUSTED_PROXY` a forged `X-Forwarded-For` does not change the key; with it, a request from the trusted address is keyed by the last entry, one from another address by its socket address; `::ffff:` mapping; an invalid value stops the start.
8. The limiter runs before the guard: a blocked address never reaches the verifier (a counting stub stays at zero).
9. Memory: 10 001 addresses keep at most 10 000 entries; expired entries are swept.
9a. The two settings: with `DE_RATE_LIMIT_SIGNIN=log-only` and `DE_RATE_LIMIT_REQUESTS=on` (the shared-address case), the eleventh request after ten failures passes with its normal answer and writes `rate limit: would block` with `signin`, while the request above the number of (b) gets `429`; the reverse setting gives the reverse result; both `log-only` answer nothing with `429`. `clientKey` differs for two addresses, is equal for one address within a process, and never contains the address (IPv4 and IPv6). An invalid value of `DE_RATE_LIMIT_SIGNIN`, `DE_RATE_LIMIT_REQUESTS` or `DE_RATE_LIMIT_REQUESTS_PER_MINUTE` (e.g. `off`, `0`, `1.5`, `abc`) stops the start.
9b. No `traceparent` is sent, and no body (`200`, `404`, `429`, `500`) contains the request id.
9c. `docker-compose.yml` sets the `json-file` driver with `max-size: 10m` and `max-file: "5"` for `de-backend` (a check in `compose-proxy-check.sh` or a test reading the file).
10. No file: the logger writes through an injected `write` (stdout in `main.ts`); a test asserts nothing opens a file (no `fs` import in the two modules, as an architecture test).
11. In CI's `compose-smoke`, over Caddy: `X-Request-Id` on `/api/v1/health`, and the limiter keyed by the client, not by Caddy (two clients with different addresses are not blocked together), as far as the CI network allows; otherwise stated as not proven there.

### Mutations (each applied alone, each must turn a test red)

1. Log the full `originalUrl` instead of the path without query (test 1).
2. Add `req.headers` or the body to the line (test 2).
3. Echo an incoming `X-Request-Id` (test 3).
4. Log `error.message` or the whole `stack` (test 4).
5. Count every `403` as a failed sign-in, e.g. a renter's (test 5).
5a. Do not count the foreign-Realm `403` (test 5).
5b. Set the reason `FOREIGN_REALM` for "no Realm given" too (test 5a).
5c. Send the reason in the `403` body (test 5).
6. Move the limiter after `requireDeAccess` (test 8).
7. Set `trust proxy` to `true` (test 7).
8. Take the first instead of the last `X-Forwarded-For` entry (test 7).
9. Send the count or the limit in the `429` body (test 5).
10. Answer `429` in `log-only` (test 9a).
10a. Let `DE_RATE_LIMIT_SIGNIN` switch limit (b) too, or one setting switch both (test 9a).
10b. Ignore `DE_RATE_LIMIT_REQUESTS_PER_MINUTE` and keep 600 (test 6).
12. Put the request id into the `500` body (test 9b).
11. Write the raw address instead of the tag into `clientKey` (test 9a).

### Migration

None.

### Release note

„Das DE-Backend schreibt je Anfrage eine JSON-Zeile auf stdout (Zeit, Request-ID, Methode, Pfad ohne Query, Status, Dauer, Realm) und nie Inhalte, Header oder Anmeldedaten. Jede Antwort trägt `X-Request-Id`. Zu viele fehlgeschlagene Anmeldungen oder Anfragen von einer Adresse werden mit `429` und `Retry-After` beantwortet. Als fehlgeschlagene Anmeldung zählen ein ungültiger oder abgelaufener Zugang (`401`) und der Zugriff auf einen fremden Bestand (`403`). Hinter Caddy setzt der Proxy-Stack `DE_TRUSTED_PROXY`. Am Go-live-Tag prüft der Projektinhaber mit zwei Geräten, ob jedes Gerät seine eigene Adresse hat; teilen sie sich eine, läuft das Anfrage-Limit mit 1 800 je Minute und das Anmelde-Limit nur protokollierend (`DE_RATE_LIMIT_SIGNIN`, `DE_RATE_LIMIT_REQUESTS`, `DE_RATE_LIMIT_REQUESTS_PER_MINUTE`, `betrieb.md` §9.8).“

### Open questions (decided 2026-12-25, see below)

1. **The numbers.** **Proposal:** (a) 10 failed sign-ins (`401`) per address within 5 minutes, then blocked for the rest of that window; (b) 600 requests per address per minute. A cockpit page sends a handful to a few dozen reads; 600 a minute is ten a second, far above one person, far below a loop. **Alternatives:** (a) 5 per 15 minutes (stricter; a sleeping laptop with several tabs could hit it); (b) 300 per minute or 3 000 per 5 minutes (smoother for bursts).
2. **What counts as a failed sign-in.** DE has no sign-in route; the sign-in with password runs at the MRE authenticator, which DE never sees (§47.2). **Proposal:** in DE, every `401 UNAUTHENTICATED` from the access guard counts (missing, malformed, invalid or expired token); `403` and `503` do not. Password guessing at `/api/v2/authenticator/landlord/signin` is then **not** limited by this change (question 6 of the alternatives below). **Alternatives:** count `401` and `403` (also catches probing of foreign Realms); or count nothing in DE and limit only MRE's sign-in in Caddy (question 6).
3. **The header name.** **Proposal:** `X-Request-Id`, always generated, an incoming one ignored. **Alternatives:** accept an incoming id when it is a UUID (useful only with a proxy that generates one; Caddy does not); the W3C `traceparent` (more than needed); also put `requestId` into the body of a `500` (§12 shows a `traceId`; this changes the golden bodies, so not proposed).
4. **The trusted proxy address.** **Proposal:** `DE_TRUSTED_PROXY` with one IP address; the proxy stack fixes Caddy's address in a fixed private subnet of `net` (rule 9). **Alternatives:** trust a subnet (`net` as a whole; simpler, but then any container on `net`, e.g. the MRE gateway, could set `X-Forwarded-For`); resolve the name `caddy` at start (the address can change on a container restart, so not proposed).
   **If the check of rule 10 shows one shared address for all devices** (likely under Colima/Lima with `docker-proxy`): **Proposal:** stay in `DE_RATE_LIMIT=log-only` in the installation until the address is per device, and keep it a go-live condition that the check passes; meanwhile `betrieb.md` §9.8 says that the limits only log there. The ways to get per-device addresses, to be tried in the installation and recorded in `betrieb.md`: publish Caddy's ports so that the source address survives (Colima's own port forwarding instead of `docker-proxy`, `userland-proxy: false` in the Docker daemon), or run Caddy with host networking in the VM. **Alternatives:** switch on with the shared address and raise (a) to e.g. 30 failures per 5 minutes and (b) to 1 800 per minute (one bucket for the household; ten `401`s of one sleeping device would otherwise lock everyone out for 5 minutes); or switch on only limit (b) with the shared address and keep (a) in `log-only`.
5. **Dependencies and the error line.** **Proposal:** no new dependency (rule 13), and the error line with name, code and stack frames only, without the message (a `pg` message can quote input, e.g. an invalid id). **Alternatives:** `pino` and `express-rate-limit` (well known, but two dependencies for about 150 lines); log the message too (easier to read, risks request content in the log).
6. **MRE's own paths behind Caddy** (sign-in, refresh, the landlord API). **Proposal:** out of scope here; DE limits only `/api/v1`, as the decision says „an einer Stelle“. A limit for the MRE sign-in would need a Caddy rate-limit module (not in the pinned `caddy:2.11.9` image, so a custom build) or MRE itself (excluded: no MRE code changes), and becomes a backlog row of its own. **Alternatives:** take it into this change with a Caddy build that has a rate-limit module (the limit would then sit at two places); or accept the gap while the installation is reachable only in the home network (`betrieb.md` §9.2.1).
7. **Health routes.** **Proposal:** `/health/live` and `/health/ready` are logged (one line each, as every request) but not limited; `/api/v1/health` is under `/api/v1` and limited like every route there. **Alternatives:** do not log health calls with status `200` (less noise if a monitor polls often); limit them too.
8. **Retention in `betrieb.md`.** **Proposal:** recommend Docker's `json-file` driver with `max-size: 10m` and `max-file: 5` for `de-backend` in `docker-compose.yml` (about 50 MB, rotated by Docker), and say that the lines hold no personal values. **Alternatives:** leave the driver as it is and only document it; set it for every service of the stack, not only `de-backend`.


### Decided (Entscheidung des Projektinhabers, 2026-12-25)

Entscheidung des Projektinhabers, 2026-12-25 (verbatim):

> == #597 (VC-X-10, §93A Request-Logging und Ratenbegrenzung): wie vorgeschlagen, mit Abweichungen bei Frage 2 und Frage 4 ==
>
> 1. Zahlen: (a) 10 Fehlversuche je Adresse innerhalb von 5 Minuten, dann gesperrt bis zum Ende des Fensters; (b) 600 Anfragen je Adresse und Minute.
> 2. ABWEICHUNG: Als Fehlversuch zählen 401 UNAUTHENTICATED der Zugangsprüfung UND das 403 der Zugangsprüfung bei fremdem Realm. Andere 403 und 503 zählen nicht. Begründung: Das Abtasten fremder Realms soll gebremst werden.
> 3. Header X-Request-Id, immer vom Backend erzeugt; ein eingehender Wert wird ignoriert, nie zurückgegeben. Kein traceparent, keine Request-ID im 500-Body.
> 4. DE_TRUSTED_PROXY mit genau einer IP-Adresse; Caddy bekommt eine feste Adresse in einem festen privaten Subnetz von `net` (Regel 9). ABWEICHUNG für den Fall, dass die Prüfung nach Regel 10 eine gemeinsame Adresse aller Geräte zeigt: Limit (b) geht mit 1 800 Anfragen je Minute auf `on`, Limit (a) bleibt in `log-only`. Kein Go-live-Blocker. betrieb.md §9.8 hält diesen Zustand und die Wege zur Geräteadresse fest. Die Prüfung mit zwei Geräten führt der Projektinhaber am Go-live-Tag selbst durch.
> 5. Keine neue Abhängigkeit (kein pino, kein express-rate-limit). Fehlerzeile mit name, code und Stack-Frames; nie die Fehlernachricht, nie detail/where/hint eines pg-Fehlers.
> 6. MRE-Pfade hinter Caddy (Sign-in, Refresh, Landlord-API) außerhalb dieses Vorhabens. Neue Backlog-Zeile: Ratenbegrenzung für den MRE-Sign-in in Caddy (eigenes Image mit Rate-Limit-Modul), Priorität vor jeder Freigabe der Installation außerhalb des Heimnetzes.
> 7. /health/live und /health/ready werden protokolliert, nicht begrenzt; /api/v1/health wie jede Route unter /api/v1.
> 8. betrieb.md: json-file-Treiber mit max-size 10m und max-file 5 für de-backend in docker-compose.yml; Satz, dass die Zeilen nach Regel 2 keine personenbezogenen Werte tragen.
>
> Merge von #597 nach Einarbeitung und „Gut zum Merge“ der Review-Session. Start-Go für den Code-PR VC-X-10 nach Merge von #597; Backend-only, darf parallel zu den Cockpit-PRs laufen.

Per question:

1. **As proposed:** (a) 10 failures per address within 5 minutes, then blocked to the end of the window; (b) 600 requests per address per minute (rule 6).
2. **Deviation:** a failure is the access check's `401 UNAUTHENTICATED` **and** its `403` for a foreign Realm; other `403`s and `503` do not count, so that probing foreign Realms is slowed (rule 6 (a), the internal reason `FOREIGN_REALM`, edge case 4, tests 5 and 5a, mutations 5–5c).
3. **As proposed:** `X-Request-Id`, always generated by the backend, an incoming one ignored and never returned; no `traceparent`, no request id in the `500` body (rule 3, test 9b).
4. **As proposed, with a deviation for the shared address:** `DE_TRUSTED_PROXY` with exactly one IP address, Caddy with a fixed address in a fixed private subnet of `net` (rules 8 and 9). If the check of rule 10 shows one shared address, limit (b) is switched on with 1 800 requests per minute and limit (a) stays `log-only`; not a go-live blocker; `betrieb.md` §9.8 records the state and the ways to a per-device address; the project owner runs the two-device check himself on the go-live day (rule 10 with its three settings, test 9a, mutations 10a and 10b).
5. **As proposed:** no new dependency; the error line with name, code and stack frames, never the message, never `detail`/`where`/`hint` of a `pg` error (rules 4 and 13).
6. **As proposed:** MRE's paths behind Caddy (sign-in, refresh, landlord API) are out of scope (rule 14). New backlog row **VC-X-130**: a rate limit for the MRE sign-in in Caddy (own image with a rate-limit module), with priority before any release of the installation outside the home network.
7. **As proposed:** `/health/live` and `/health/ready` are logged, not limited; `/api/v1/health` like every route under `/api/v1`.
8. **As proposed:** the `json-file` driver with `max-size 10m` and `max-file 5` for `de-backend` in `docker-compose.yml` (rule 12, test 9c), and the sentence in `betrieb.md` that the lines of rule 2 carry no personal values.

### As implemented (VC-X-10)

Code PR #599, backend only, no migration, no new dependency. Paths relative to `services/de-backend/src/`.

- **The request line and the request id (rules 1–3):** `api/request-log.ts`, the second middleware of `createApp`, right after `noStore` (which stays the first layer, §16.2, `caching.test.ts`) and before the health routes: a fresh `crypto.randomUUID()` per request (`globalThis.crypto`, no import), the header `X-Request-Id`, and one line on `finish` (or `close` with status `0`, or the status already sent when an export breaks off) with the keys of rule 1 in that order. `path` is `originalUrl` cut at the first `?` or `#`, at most 200 characters (199 and `…`). `realmId` comes from `res.locals.principal`. An incoming `X-Request-Id` and `traceparent` are never read.
- **The error line (rule 4):** `logUnhandled` in `api/request-log.ts`, called by `errorHandler` (`api/errors.ts`) before its `500` and by the CSV export after its first byte (`api/exports.ts`; a `ClientGoneError` stays unlogged, as before). `name` is the constructor name, `code` a string `code` property or `null`, `stack` the trimmed lines starting with `at `. The export's own `logError` command and its plain-text line are gone; `exports.test.ts` now checks the JSON line.
- **Process lines (rule 5):** `observability.ts` (outside the layers, like `wiring.ts`, because it imports `node:crypto`): `processLog.info`/`.error` write `{ ts, level, msg }` to stdout through `processLine` of `api/request-log.ts`; every `console.log`/`console.error` of `main.ts` is replaced, including the lines of the start checks (`exitUnlessFitToStart(pool, processLog.error)`), of the two daily jobs and of shutdown. The texts are unchanged. A start line `rate limit: client address from socket address|X-Forwarded-For of the trusted proxy, sign-in <mode>, requests <mode> at <n> a minute` follows the sending line.
- **The limiter (rules 6, 7, 10, 11):** `api/rate-limit.ts`, `createRateLimiter` with two tables of fixed windows (`Map`, insertion order, the oldest dropped at 10 000; expired entries dropped on read and by a sweep every 60 s, `unref()`'d, stopped in `shutdown`). It is mounted on the `/api/v1` router before `requireDeAccess`. Limit (b) is counted synchronously when a request passes; limit (a) on `finish` when `requireDeAccess` left `res.locals.signInFailure` (`UNAUTHENTICATED` or `FOREIGN_REALM`, `api/access-middleware.ts`). A request blocked by a limit that is `on` gets `429` with `Retry-After` (the larger of the two windows left, at least 1 s) and the body of rule 7 through `sendError`; it is not counted. In `log-only` the limiter writes `{ ts, level: "warn", msg: "rate limit: would block", requestId, limit: "signin"|"requests" }`.
- **The reason (rule 6 (a)):** `AccessError` (`application/access.ts`) and `MreAuthError` (`integrations/mre/mre-auth.ts`) gained an optional `reason`; `verifyMrePrincipal` sets `FOREIGN_REALM` only for "Caller is not a member of the Realm"; `mrePrincipalVerifier` (`wiring.ts`) carries it only onto a `FORBIDDEN`. The `403` body is unchanged.
- **The client address (rule 8):** `clientAddressOf` in `api/request-log.ts`; `DE_TRUSTED_PROXY` in `config.ts` is checked with `isIP` of `node:net`. `createApp` sets `trust proxy` to that one address when it is set; the limiter keys by `clientAddressOf`, not by `req.ip`. `clientKey` is `clientTagger()` of `observability.ts`: the first 8 hex digits of `HMAC-SHA-256(key, address)` with 32 random bytes drawn at start.
- **Configuration (rule 10):** `DE_RATE_LIMIT_SIGNIN` and `DE_RATE_LIMIT_REQUESTS` (`on`|`log-only`, default `on`) and `DE_RATE_LIMIT_REQUESTS_PER_MINUTE` (`coercedInteger(1, 100000)`, default 600) in `config.ts`.
- **Compose (rules 9 and 12):** `docker-compose.yml` gives `net` the subnet `10.203.0.0/24`, with Docker's own addresses limited to `ip_range` `10.203.0.0/25`, so no container that starts first takes Caddy's address (the first CI run of #599 failed with „Address already in use“ for `.10`), and `de-backend` the `json-file` driver with `max-size: 10m` and `max-file: '5'`; `docker-compose.proxy.yml` gives `caddy` the address `10.203.0.250` and sets `DE_TRUSTED_PROXY: 10.203.0.250` and the three `DE_RATE_LIMIT_*` values (from `.env`, defaults `on`, `on`, `600`) for `de-backend`. The base stack sets none of them.
- **Tests:** `api/request-log.test.ts` (tests 1–4, 7, 9b; status `0` of edge cases 7 and 10 and `ts` as the arrival, on an injected clock), `main-rate-limit-wiring.test.ts` (replaced by the call test `composition-rate-limit.test.ts`, VC-X-141, §96A rule 4) (the limiter with its three settings in `createApp`, `DE_TRUSTED_PROXY` in the request log; pinned on the source of `main.ts`), `api/rate-limit.test.ts` (tests 5, 6, 8, 9, 9a; health not limited), `observability.test.ts` (`clientKey` of test 9a, test 9c on the compose files, `ip_range` and Caddy's address outside it included, test 10 on the two modules' imports), the reason in `integrations/mre/mre-auth.test.ts` and `wiring.test.ts` (test 5a), the settings in `config.test.ts` (tests 7 and 9a). Test 11: `compose-cockpit-gate.sh` checks `X-Request-Id` on `/api/v1/health` through Caddy, its JSON request line in `docker compose logs de-backend` without a header value, and the start line naming the trusted proxy; that two clients get two keys is **not proven** in CI (every request of the runner reaches Caddy from one address). `express-behaviour-unchanged.test.ts` leaves out `x-request-id` like `date`; `main-listen.test.ts` and the three other `main-*.test.ts` follow the new lines of `main.ts`.
- **Deviations and additions:**
  1. The limiter and the log options are optional dependencies of `createApp` (`rateLimiter`, `requestLog`): without them a test app writes no lines and has no limit, but still sends `X-Request-Id`. `main.ts` always passes both. Without this, the existing test files, which send hundreds of requests from `127.0.0.1`, would hit limit (b).
  2. `crypto.randomUUID` and the HMAC: `api/` may not import Node built-ins (`architecture.test.ts`), so the id uses the global `crypto.randomUUID()` and the HMAC lives in `observability.ts`, handed to the app by `main.ts`.
  3. The `log-only` line has `level: "warn"` and the key `limit`; the spec named the content, not these two names.
  4. The process lines go to stdout, the error ones too (`level: "error"`); before, `console.error` wrote them to stderr. Rule 12 allows stderr only for a crash before the logger exists.
---

# 93B. A Rate Limit for the MRE Sign-in in Caddy (VC-X-130, implemented: no migration)

**Status:** implemented (VC-X-130, code PR #606; Entscheidung des Projektinhabers, 2026-12-26: all nine questions as proposed, see "Decided" and "As implemented" at the end). The start go for this spec PR came with the owner's chat of 2026-12-25 („Go für alle vier“, point 4 of the list put to him); the start go for the code PR came with the decision („Start-Go für den Code-PR VC-X-130 nach Merge von #603.“).

**What it amends:** the reverse proxy of the productive installation (`deploy/caddy/Caddyfile`, `docker-compose.proxy.yml`): Caddy is built as an image of its own with a rate-limit module, and the MRE landlord sign-in behind it gets a limit per client address. It closes the gap that §93A rule 14 and `betrieb.md` §9.8 („Nicht abgedeckt: die MRE-Anmeldung hinter Caddy“) leave open, and the last line of [mre-integration §47.1](mre-integration.md#471-resolved-mechanism-spike-vc-0-06-pinned-baseline-479d0ad) („MRE's own sign-in behind Caddy stays unlimited until VC-X-130“).

**Unchanged guarantees:**
- MRE stays on `479d0ad` with its pinned images and the overlays of `betrieb.md` §11.8; no MRE code changes, nothing of MRE 1.x (VC-X-06, Entscheidung des Projektinhabers, 2026-12-10).
- The DE backend and its limits of §93A stay as they are; nothing under `/api/v1` changes, no migration.
- Every route of the Caddyfile keeps its target, the `404` of the tenant paths (issue #398) and the headers it sets today; the cockpit UI's own Caddy (`webapps/cockpit/Caddyfile`) is not touched.
- Access stays VPN-only (`betrieb.md` §9.2); Caddy publishes no new port.
- No file on disk beyond Caddy's existing volumes: the limiter state is in memory of the one Caddy process; a restart empties it.

### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-25, zu #597 (§93A) Frage 6:

> „6. MRE-Pfade hinter Caddy (Sign-in, Refresh, Landlord-API) außerhalb dieses Vorhabens. Neue Backlog-Zeile: Ratenbegrenzung für den MRE-Sign-in in Caddy (eigenes Image mit Rate-Limit-Modul), Priorität vor jeder Freigabe der Installation außerhalb des Heimnetzes.“

And the start go for this spec (chat, 2026-12-25): „Go für alle vier“.

### As the code stands (main `591cf23`)

- **The proxy:** `docker-compose.proxy.yml` runs `caddy:2.11.9@sha256:ba5419d5…` with `deploy/caddy/Caddyfile` mounted read-only, on `net` at the fixed address of §93A rule 9, published only on `PROXY_BIND_ADDRESS:443`. The image has no rate-limit module; Caddy's standard build has none.
- **The routes of the Caddyfile:** `/api/v1` and `/api/v1/*` to `de-backend:8090`; `/cockpit` and `/cockpit/*` to `cockpit-ui:80`; the tenant paths (`/tenantapi`, `/api/v2/authenticator/tenant` and below) answer `404`; everything else to `gateway:8080`, which routes `/api/v2/authenticator` to the MRE authenticator and serves the MRE landlord UI under `/landlord`.
- **The MRE sign-in paths, all through the last `handle`** (mre-integration §47.2, the pinned authenticator `services/authenticator/src/routes/landlord.js`):
  - `POST /api/v2/authenticator/landlord/signin`: email and password; the cockpit (`webapps/cockpit/src/session/mre-authenticator.ts`) and the MRE landlord UI (`/landlord/…/signin`) both call it;
  - `POST /api/v2/authenticator/landlord/refreshtoken`: renews the 30-s access token with the `httpOnly` cookie; an open cockpit calls it about every 25 s;
  - `DELETE /api/v2/authenticator/landlord/signout` (as the cockpit calls it, `webapps/cockpit/src/session/mre-authenticator.ts`);
  - `POST /api/v2/authenticator/landlord/signup`: closed by default (`SIGNUP=false`, `betrieb.md` §9.4), checked by `compose-proxy-check.sh`;
  - the password-reset requests of the authenticator, as far as the pinned image has them (the code PR lists them from the image, question 1).
- **Logging:** the Caddyfile has no `log` directive, so Caddy writes no access log; only its own process lines go to stderr.
- **CI:** `compose-proxy-check.sh` validates the Caddyfile in the image the override names (`caddy validate`); `compose-cockpit-gate.sh`, `compose-mre-security-gate.sh`, `compose-pdf-realm-gate.sh` and `compose-browser-e2e.sh` sign in through Caddy from the one runner address, together well over ten times per run. `image-pin-check.sh` requires that the proxy's Caddy and the base of `webapps/cockpit/Dockerfile` are the same image. Dependabot proposes the proxy's Caddy through its `docker-compose` entry.

### The rule (proposal)

1. **An own Caddy image.** A new `deploy/caddy/Dockerfile` builds Caddy with one extra module, the rate limiter `github.com/mholt/caddy-ratelimit` (Apache-2.0, by Caddy's author; question 4):
   - a build stage from the official `caddy:2.11.9-builder` image, pinned by `tag@sha256:…` like every image (VC-X-09), compiles a small `main.go` that imports Caddy's standard modules and the rate limiter, with a `go.mod` and `go.sum` in `deploy/caddy/` that pin both by version and checksum;
   - the final stage is the same `caddy:2.11.9@sha256:…` as today, with only `/usr/bin/caddy` replaced;
   - `docker-compose.proxy.yml` gets `build: deploy/caddy` for the service `caddy` instead of `image:`; the image is built by Compose and never pushed to a registry, like the MRE overlays.
2. **Pins and checks follow the image:** `image-pin-check.sh` reads the proxy's Caddy from the final `FROM` of `deploy/caddy/Dockerfile` (still equal to the base of `webapps/cockpit/Dockerfile`) and requires the builder stage to carry the same Caddy version; Dependabot gets a `docker` entry for `deploy/caddy` and a `gomod` entry for its `go.mod` (weekly, cooldown 4 days, as all entries); Dependency Review sees the `go.mod` like every manifest, so a module under a denied licence fails it (licence policy of #569); the image scan of CI covers the built image like the other own images (`ci-checks.md`).
3. **One limit, on the sign-in:** a named matcher for `POST /api/v2/authenticator/landlord/signin` (and the paths question 1 adds) runs `rate_limit` before the `reverse_proxy` to the gateway, in its own `handle` above the catch-all, with one zone:
   - **key:** the client address as Caddy sees it (`{remote_host}`); Caddy trusts no incoming `X-Forwarded-For` (no `trusted_proxies`), so a client cannot choose its key;
   - **events and window:** 10 requests per key within 5 minutes (a sliding window), counted **whether the sign-in succeeds or not**: the module decides before the request reaches MRE and does not see the answer (question 2);
   - the state is in memory only (no `distributed`, no storage), at most the module's own bound per zone.
4. **Not limited:** `refreshtoken` and `signout` (question 3), the rest of `/api/v2`, `/landlord`, `/cockpit` and `/api/v1` (which §93A limits in the backend).
5. **The answer:** a request over the limit never reaches MRE. Caddy answers `429` with `Retry-After` in whole seconds (from the module) and `Cache-Control: no-store`, without a body (question 6). The cockpit shows its existing text for a failed sign-in with an error status; the MRE landlord UI shows its own generic error (pinned, not ours).
6. **Settings:** two values from `.env`, read by the Caddyfile through `{$…}` with defaults (`.env.example`):
   - `MRE_SIGNIN_RATE_LIMIT_EVENTS`, default `10` (question 8: CI raises it for the gates that sign in often);
   - `MRE_SIGNIN_RATE_LIMIT`, `on` (default) or `off`; `off` removes the matcher's `rate_limit` so the route behaves as today (question 5). Only the project owner sets `off` on the installation.
   A change takes effect after `docker compose … up -d caddy` (the container is re-created); a restart empties the counters.
7. **Logging without personal values:** one log line per request on the limited route, on stdout of Caddy, JSON, through Caddy's `log` with a `filter` encoder that **deletes** the client address, every request and response header (including `Cookie`, `Set-Cookie`, `Authorization`), the query and the TLS details, and keeps time, method, path, status and duration (question 7). The body is never logged (Caddy does not log bodies). A blocked request shows as `status: 429`. Retention as for `de-backend`: the `json-file` driver with `max-size 10m` and `max-file 5` for `caddy`.
8. **The shared address:** Caddy sees the same address as the backend behind it, so the check of §93A rule 10 on the go-live day shows the case for both. With one address for all devices the 10 sign-ins in 5 minutes hold for the whole household together; the proposal keeps the limit `on` in that case too (question 5), because a person signs in rarely and the refresh is not counted.

### Edge cases (proposal)

1. **A correct password after 10 attempts** in the window is refused with `429` too, until the window lets a slot go; `Retry-After` says when (rule 3: the module does not see the answer).
2. **Two tabs, one device:** the refresh is not limited, so open tabs never count; only a new sign-in counts.
3. **The landlord UI's sign-in page** (`GET /landlord/…/signin`) is a page, not the sign-in call, and is not limited; only its `POST` to the authenticator is.
4. **A request on the host port of the gateway** (if one is published for development) bypasses Caddy and the limit; the proxy stack publishes none (`compose-proxy-check.sh`), which stays checked.
5. **`HEAD`, `GET` or `OPTIONS` on the sign-in path** are not matched (the matcher is `POST` only) and go to MRE as today.
6. **Path spelling:** Caddy's `path` matcher compares case-insensitively and with merged slashes, as the gateway (Express) routes; `/API/v2//authenticator/landlord/signin` is limited like the plain path (the same reason as the tenant block of issue #398). A **trailing slash** is limited too: Express 4 routes without `strict`, so the pinned authenticator serves `…/signin/` like `…/signin` (added in the code PR after its review, #606 K1; the same routing the owner's rule already names).
7. **A restart of Caddy** (an update, `restart: unless-stopped`) empties the counters; that is accepted.
8. **`MRE_SIGNIN_RATE_LIMIT=off`** with an invalid other value: an unknown value of either setting stops Caddy's start (`caddy validate` fails), never a silent default.

### Effect on existing clients and tests

- **Cockpit:** none in normal use. A `429` on sign-in shows the existing error text; no code change is needed (the code PR checks that `session/` treats `429` as a failed sign-in and does not retry it; if it does retry, the code PR fixes that and says so).
- **CI gates:** the stack in `compose-smoke` and `browser-e2e` sets `MRE_SIGNIN_RATE_LIMIT_EVENTS` high (e.g. `1000`) so the gates keep signing in; the new gate (test 3) runs with the default `10`.
- **The installation:** the next `update.sh` builds the Caddy image once (Go build, a few minutes); afterwards it is cached.

### Tests the implementation needs

1. `compose-proxy-check.sh`: the override renders with `build: deploy/caddy`; `caddy validate` passes in the built image with both settings' defaults and with `off`; `caddy list-modules` of the image lists `http.handlers.rate_limit`.
2. `image-pin-check.sh`: both stages of `deploy/caddy/Dockerfile` pinned by digest, the builder of the same Caddy version, the final stage equal to the base of `webapps/cockpit/Dockerfile`; a fixture with a mismatch fails.
3. **A new gate** (`.github/scripts/compose-signin-limit-gate.sh`, in `compose-smoke` after the other gates, with `caddy` re-created at the default `10`): through Caddy, 10 sign-ins with a wrong password answer `401`; the 11th with the correct password answers `429` with a whole-number `Retry-After` ≥ 1 and `Cache-Control: no-store` and did not reach the authenticator (its log has no 11th call); a `refreshtoken` call with a valid cookie still answers `200` during the block; `/api/v1/health` with a valid token answers `200`; a `GET` on the sign-in path is not answered `429`; during the block a `POST` on the sign-in path with a trailing slash answers `429` and does not reach the authenticator either (edge case 6, added after the review of #606).
4. **The log:** after test 3, Caddy's log has lines for the sign-in path with status `401` and `429` and none of: the runner's address, `Cookie`, `Set-Cookie`, `Authorization`, the email used, the password.
5. **`off`:** with `MRE_SIGNIN_RATE_LIMIT=off`, 12 sign-ins in a row are not answered `429`.
6. **ShellCheck** on the new script; the CI catalogue `ci-checks.md` gets the gate's row.

### Mutations (each applied alone, each must turn a test red)

1. The image without the module (the plain `caddy:2.11.9` again) → test 1.
2. The matcher on `/api/v2/authenticator/landlord/signIn2` (a wrong path) → test 3.
3. The matcher without `POST` (all methods) → test 3 (the `GET` is answered `429`).
4. `events` to 11 → test 3.
5. `refreshtoken` added to the limited paths → test 3.
6. The key a constant instead of `{remote_host}` → no change in CI (one runner address); stated as not testable in CI and checked by reading the Caddyfile in test 1 (a `grep` for `{remote_host}` as the key).
7. The log filter without `delete` of the client address → test 4.
8. The log filter without `delete` of the request headers → test 4.
9. `off` that still limits → test 5.
10. The builder stage unpinned (`caddy:2.11.9-builder` without digest) → test 2.
11. The matcher without the trailing-slash forms of the three paths → test 3 (the `POST` on `…/signin/` reaches the authenticator and is not `429`; added after the review of #606).

### Migration

None.

### Release note

„Die Anmeldung bei MRE hinter dem Proxy ist begrenzt: höchstens 10 Anmeldeversuche je Gerät in 5 Minuten, danach antwortet der Proxy 429 mit `Retry-After`. Das Erneuern der Sitzung und das Abmelden sind nicht begrenzt. Caddy wird dafür als eigenes Image gebaut; das erste `update.sh` danach dauert einige Minuten länger.“

### Open questions (for the project owner)

1. **Which paths are limited.** **Proposal:** the sign-in (`POST …/landlord/signin`) and the password-reset requests of the authenticator, as far as the pinned image has them (both can be used to try passwords or to send mails in bulk). **Alternatives:** (a) the sign-in only, as the backlog row says; (b) also the sign-up (closed by default; a limit there matters only while `MRE_SIGNUP=true` for the first account).
2. **The numbers.** **Proposal:** 10 requests per address in 5 minutes, every attempt counted (the module cannot tell a failed from a successful sign-in). **Alternatives:** (a) 5 in 5 minutes (stricter; a person who mistypes twice and signs in on three devices reaches it); (b) 20 in 15 minutes (looser, a longer lock).
3. **Refresh and sign-out.** **Proposal:** not limited; the refresh runs about every 25 s per open cockpit and carries no password. **Alternatives:** a generous limit on the refresh too (e.g. 120 a minute per address), as protection against a stolen cookie used in a loop; it would need its own zone and a test that two open tabs stay under it.
4. **Module and build.** **Proposal:** `mholt/caddy-ratelimit`, built from a `main.go` with `go.mod`/`go.sum` in `deploy/caddy/` on the pinned official builder image, so the module's version, checksum and licence are visible to Dependabot and Dependency Review. **Alternatives:** (a) `xcaddy build --with …@<commit>` in the Dockerfile (shorter, but the module is outside every manifest, and its licence is checked by hand); (b) a ready-made third-party Caddy image with the module (not pinnable to our review, not proposed).
5. **The shared address and the switch.** **Proposal:** the limit stays `on` even when the go-live check of §93A rule 10 shows one address for all devices (then 10 sign-ins in 5 minutes for the household together), with the switch `MRE_SIGNIN_RATE_LIMIT=off` only for an emergency, set by the project owner. **Alternatives:** (a) in the shared case a higher number (e.g. 30 in 5 minutes), like the 1 800 of §93A question 4; (b) no switch at all (an emergency means rolling back the image).
6. **The `429` body.** **Proposal:** no body, only `Retry-After` and `Cache-Control: no-store`. **Alternatives:** a small JSON body like DE's `{ "error": { "code": "RATE_LIMITED", "message": "Too many requests." } }` (consistent with §93A, but MRE's UI does not read it).
7. **The log.** **Proposal:** a line per request on the limited route only, with the address, headers, query and TLS details deleted by Caddy's log filter. **Alternatives:** (a) no log at all (a block stays invisible to the operator); (b) Caddy's full access log for every route with the same filter (more insight, more lines, and more to keep free of personal values).
8. **CI.** **Proposal:** the number is a setting (`MRE_SIGNIN_RATE_LIMIT_EVENTS`); the stack of the existing gates sets it high, and the new gate re-creates Caddy with the default. **Alternatives:** the existing gates share one sign-in token where they can (fewer sign-ins, but a larger change of several scripts), with the default number everywhere.
9. **When.** **Proposal:** not a go-live blocker (the installation starts in the home network over the VPN, `betrieb.md` §9.2.1); the code PR follows the decision of these questions with its own start go, and in any case before any release of the installation outside the home network, as decided. **Alternatives:** make it part of the go-live checklist (issue #281).

### Decided (Entscheidung des Projektinhabers, 2026-12-26)

The owner's words, verbatim:

> Entscheidung des Projektinhabers, 2026-12-26
>
> == #603 (VC-X-130, §93B Anmeldelimit in Caddy): alle neun wie vorgeschlagen ==
> 1. Sign-in und Passwort-Zurücksetzen des Authenticators, soweit im gepinnten Image vorhanden.
> 2. 10 Anfragen je Adresse in 5 Minuten; jeder Versuch zählt.
> 3. Refresh und Sign-out unbegrenzt.
> 4. mholt/caddy-ratelimit, gebaut aus main.go mit go.mod/go.sum in deploy/caddy/ auf dem per Digest gepinnten Builder-Image.
> 5. Limit bleibt bei gemeinsamer Adresse `on`; MRE_SIGNIN_RATE_LIMIT=off nur als Notschalter des Projektinhabers.
> 6. 429 ohne Body, mit Retry-After und Cache-Control: no-store.
> 7. Eine JSON-Zeile je Anfrage auf der begrenzten Route; Adresse, Header, Query und TLS-Details gelöscht.
> 8. MRE_SIGNIN_RATE_LIMIT_EVENTS als Einstellung; bestehende Gates hoch, neues Gate mit Standard.
> 9. Kein Go-live-Blocker; vor jeder Freigabe außerhalb des Heimnetzes.
> Start-Go für den Code-PR VC-X-130 nach Merge von #603.
>
> Merge aller drei nach Einarbeitung und „Gut zum Merge“ der Review-Session.
> Reihenfolge der Code-PRs, wenn frei: VC-X-130, VC-X-95, dann Steuern Code-PR 1.

Per question:

1. **Which paths are limited:** as proposed (the sign-in and the password-reset requests of the authenticator, as far as the pinned image has them).
2. **The numbers:** as proposed (10 requests per address in 5 minutes, every attempt counted).
3. **Refresh and sign-out:** as proposed (not limited).
4. **Module and build:** as proposed (`mholt/caddy-ratelimit`, built from `main.go` with `go.mod`/`go.sum` in `deploy/caddy/` on the builder image pinned by digest).
5. **The shared address and the switch:** as proposed (the limit stays `on`; `MRE_SIGNIN_RATE_LIMIT=off` only as the project owner's emergency switch).
6. **The `429` body:** as proposed (no body, `Retry-After` and `Cache-Control: no-store`).
7. **The log:** as proposed (one JSON line per request on the limited route; address, headers, query and TLS details deleted).
8. **CI:** as proposed (`MRE_SIGNIN_RATE_LIMIT_EVENTS` as a setting; the existing gates set it high, a new gate tests the default).
9. **When:** as proposed (not a go-live blocker; before any release of the installation outside the home network).

The rule, the edge cases, the tests and the mutations above stand as written; the code PR is the first of the three in the owner's order (VC-X-130, then VC-X-95, then Steuern code PR 1) and starts after this section is merged.

### As implemented (VC-X-130)

1. **The image** (rule 1): `deploy/caddy/Dockerfile` builds `main.go` (Caddy's standard modules plus `github.com/mholt/caddy-ratelimit`) on `caddy:2.11.9-builder@sha256:409a9e51…` (Go 1.27.5, `GOTOOLCHAIN=local`, so no toolchain download), with `go mod download`, `go mod verify` and `CGO_ENABLED=0 go build -trimpath`; the build itself fails when `caddy list-modules` lacks `http.handlers.rate_limit`. The final stage is the unchanged `caddy:2.11.9@sha256:ba5419d5…` with only `/usr/bin/caddy` replaced. `go.mod` pins Caddy `v2.11.9` and the module at `v0.1.0`, its latest release (2024-08-28, Apache-2.0); `go.sum` holds every checksum. `docker-compose.proxy.yml` has `build: deploy/caddy` instead of `image:`. The official binary carries the file capability `cap_net_bind_service`, the built one does not; the container runs as root as before (the official image sets no user), so binding 443 is unchanged.
2. **The limited paths** (rule 3, question 1): the pinned authenticator (`479d0ad`, `services/authenticator/src/routes/landlord.js`) has three: `POST …/landlord/signin`, `POST …/landlord/forgotpassword` (sends the reset mail) and `PATCH …/landlord/resetpassword` (sets the password with the mailed token). The password reset is a `PATCH`, so the matcher is one CEL `expression` of method-path pairs (`method('POST') && path(…signin, …forgotpassword) || method('PATCH') && path(…resetpassword)`) instead of a `path` matcher with `POST`; `path()` keeps the case-insensitive, slash-merging comparison of edge case 6 (`/API/v2//authenticator/landlord/SignIn` is limited, checked locally). **Addition after the review (#606, K1):** each of the three paths is listed a second time with a trailing slash, since Express 4 in the pinned authenticator (no `strict` routing) serves `…/signin/` like `…/signin` and the slash would otherwise go unlimited through the catch-all; with the merged slashes of `path()` this also covers `…/SIGNIN//`. `refreshtoken/` and `signout/` stay unlimited. All three share the one zone, so the 10 count for the three together per address.
3. **The switch** (rule 6, edge case 8): the Caddyfile imports the snippet `mre_signin_limit_{$MRE_SIGNIN_RATE_LIMIT:on}`; `mre_signin_limit_on` holds the `rate_limit` block, `mre_signin_limit_off` is empty. Any other value (also `OFF`) names no snippet and no file, and `caddy validate` fails with „File to import not found“. `MRE_SIGNIN_RATE_LIMIT_EVENTS` that is not a whole number, or `0`, fails when the Caddyfile is adapted; a negative number fails when the module is provisioned. Either way Caddy does not start.
4. **The `429`** (rule 5): the module returns the error `429` after setting `Retry-After` (whole seconds, rounded up; `300` right after the tenth request); `handle_errors 429` answers it with `respond 429` (no body) and `Cache-Control: no-store`. The site's three headers (`X-Content-Type-Options`, `Referrer-Policy`, no `Server`) are not inherited by `handle_errors`, so the block moved into a snippet `site_headers` that the site and the error route both import; every other answer keeps exactly its headers.
5. **The log** (rule 7): `log mre_signin` writes JSON to stdout with a `filter` encoder that deletes `request>remote_ip`, `request>remote_port`, `request>client_ip`, `request>host`, `request>headers`, `request>tls`, `resp_headers` and `user_id`, and removes the query from `request>uri` with a `regexp` filter (Caddy logs no separate path field); time, method, path, status, duration and the two sizes stay. Every other route has `log_skip`. **Addition:** on each refused request the module writes its own process line „rate limit exceeded“ with `remote_ip`; a global `log default { exclude http.handlers.rate_limit }` keeps that line out, so the address appears nowhere. `docker-compose.proxy.yml` gives `caddy` the `json-file` driver with `max-size 10m` and `max-file 5`.
6. **Pins and checks** (rule 2): `image-pin-check.sh` reads the proxy's Caddy from the final `FROM` of `deploy/caddy/Dockerfile`, requires it equal to the Caddy of `webapps/cockpit/Dockerfile` and the builder `caddy:<same version>-builder`, and (**addition**) requires `github.com/caddyserver/caddy/v2` in `go.mod` at that same version, since the binary is built from `go.mod`, not from the tag. `.github/dependabot.yml` has a `docker` and a `gomod` entry for `/deploy/caddy` (weekly, cooldown 4 days); the `docker-compose` entry no longer names Caddy. The image scan picks the built `caddy` up from the compose files as it does every built service (`image-scan-ref.sh`, unchanged code).
7. **CI** (question 8): `compose-smoke` and `browser-e2e` set `MRE_SIGNIN_RATE_LIMIT_EVENTS=1000` for the job; `browser-e2e` builds `caddy` with the other images. The new gate `compose-signin-limit-gate.sh` runs last in `compose-smoke` (after the status check of `update.sh --status`), re-creates only Caddy with the defaults (empty counters), then with `off`, and at its end once more with the job's setting; it opens sign-up for its one synthetic account and closes it again.
8. **The cockpit** (effect on existing clients): no code change. A `429` on sign-in is `SignInError('UNAVAILABLE')` („Die Anmeldung von MicroRealEstate ist nicht erreichbar. Bitte später erneut versuchen.“), sent once and not retried; a test in `webapps/cockpit/src/session/session.test.ts` pins that.
9. **Tests:** test 1 in `compose-proxy-check.sh` (the build from `deploy/caddy`, the defaults `on` and `10`, `caddy list-modules`, `caddy validate` with the defaults, with `off` and with `1000`, refused with `maybe`, `OFF`, `ten` and `0`; the key `{remote_host}` and no `trusted_proxies`); test 2 in `image-pin-check-fixtures.sh` (the checkout passes; copies with the builder unpinned, the builder of another Caddy, a final stage unlike `webapps/cockpit/Dockerfile` and `go.mod` with another Caddy each fail with their message); tests 3 to 5 in `compose-signin-limit-gate.sh`. „Did not reach the authenticator“ is proven by its request log (express-winston, one line `POST <status> <ms> /landlord/signin` per call): exactly 10 lines after the 11th request. „None of the runner's address“ is checked for the gateway address of the compose network, from which the runner's requests to the published port reach Caddy, and for the keys `remote_ip` and `client_ip`. Test 6: ShellCheck (`shellcheck.yml`) covers the two new scripts; `ci-checks.md` has their rows.
10. **Mutations**, each applied alone to a copy of the Caddyfile and run locally against the built binary and a stand-in for the gateway (the same requests as the gate): 1 (no module) → `caddy validate` fails („unrecognized directive: rate_limit“) and `list-modules` lacks the module (test 1); 2 (`signIn2`) → the 11th answers `200` (test 3); 3 (any method) → the `GET` during the block is `429` (test 3); 4 (`events 11`) → the 11th answers `200` (test 3); 5 (`refreshtoken` limited) → the refresh during the block is `429` (test 3); 6 (a constant key) → the `grep` of test 1 fails; 7 (`remote_ip` kept) → the log holds `remote_ip` and the address (test 4); 8 (headers kept) → the log holds `headers` and `Cookie` (test 4); 9 (`off` still limiting) → the 11th and 12th answer `429` (test 5); 10 (builder unpinned) → `image-pin-check-fixtures.sh` case `builder-unpinned`; 11 (no trailing-slash forms) → the `POST` on `…/signin/` during the block reaches the stand-in and answers `200` (test 3). The gate itself, `compose-proxy-check.sh` with Docker and the Dockerfile build run only in CI (no Docker daemon locally).
11. **Dependency Review** (Entscheidung des Projektinhabers, 2026-12-26, K2 of the review of #606): `deploy/caddy/go.mod` makes Caddy's Go modules visible to the check, among them `github.com/go-jose/go-jose/v3`, which Caddy v2.11.9 requires itself. `go list -m -versions github.com/go-jose/go-jose/v3` ends at `v3.0.5`, and the Go vulnerability database lists fixes for v4 only, so no bump removes it. `.github/workflows/dependency-review.yml` therefore carries `allow-ghsas` with exactly GHSA-mgcc-cww5-fp2q, GHSA-4w3g-jfj2-cw2q and GHSA-vvm8-gf78-28g4, with the reasons in its comment; every other advisory still blocks. Removing it is backlog VC-X-133. An advisory with a fixed version is bumped, not excepted: `github.com/klauspost/compress` is raised from v1.20.1 to v1.20.5 (`go get` and `go mod tidy` change only that line of `go.mod`), since GHSA-fpmh-frq8-7rj8 is fixed from v1.20.2. After `govulncheck -show verbose` over `deploy/caddy`, every other module with a known fix is raised in one step (chi, the OpenTelemetry modules, `golang.org/x/net` and `golang.org/x/crypto`, with the modules `go mod tidy` pulls along); only `go-jose/v3` remains reported.

---

# 93C. A Healthcheck of the `pdfgenerator` that Covers Chromium (VC-X-95, implemented: no migration)

**Status:** **decided.** The project owner deferred VC-X-95 on 2026-12-25 until after „Erwerbe“ and VC-X-10, and on the same day gave the go for this spec (chat, „Go für alle vier“, point 3 of the list put to him). He decided the open questions on 2026-12-26 (section „Decided“): all as proposed except question 5, and gave the start go for the code pull request after this spec is merged. **Implemented** in #607 (section „As implemented (VC-X-95)“ at the end); the manual log check of `betrieb.md` §9.6.1 stays until the follow-up VC-X-132.

**What it amends:** the compose definition of the `pdfgenerator` (`docker-compose.yml`) gets a healthcheck, which the service does not have today. Through it, `docker compose up --wait` (CI and `scripts/ops/update.sh`) and the service check of `update.sh` (step 6) also see whether Chromium runs in the `pdfgenerator`. `betrieb.md` §9.6.1 keeps the manual log check after every update until the first update on the Mac mini with the healthcheck has run, and loses it then (question 5, decided); §9.6.2 says what the script now sees. The CI job `compose-smoke` gets a test for it.

**Unchanged guarantees:**
- The `pdfgenerator` image stays as it is: the overlay `deploy/mre-pdfgenerator` (FROM the pinned image of 479d0ad, only patched files) is not changed by the proposal. An overlay change is only an alternative in question 1 and would need the owner's decision. MRE stays on 479d0ad (VC-X-06).
- No route, status or body of the DE backend or of MRE changes; no PDF is generated by the check in the proposal; no file is written in the volumes of the `pdfgenerator`; the backup (`scripts/ops/backup.sh`) is unchanged.
- The other services keep their `depends_on` (question 4): a `pdfgenerator` without Chromium does not stop the sign-in, the cockpit or the DE backend.
- No migration.

### The decided basis (verbatim)

- Backlog VC-X-95 (found at the rollout of VC-X-93 on 2026-12-11; archive row): „Healthcheck des `pdfgenerator`, der Chromium erfasst. Today the service has no compose healthcheck, and `running` says nothing about PDF generation. Way open (spec first): a check in the overlay, or an outside probe in the update script; until then the log check of §9.6.1 after every update“.
- The owner's decision of 2026-12-25 (A): VC-X-95 „deferred until after ‚Erwerbe‘ and VC-X-10“; the go for this spec in the chat of 2026-12-25: „Go für alle vier“.

### As the code stands (main `591cf23`)

- **Compose:** `pdfgenerator` (`docker-compose.yml`) has `restart: unless-stopped`, its build context `deploy/mre-pdfgenerator`, `PORT: 8300`, two volumes and `depends_on: [mongo]`, and **no healthcheck**. The gateway waits for it only with `condition: service_started`; `api` (`depends_on: [mongo, emailer, pdfgenerator]`) and `emailer` (`depends_on: [mongo, pdfgenerator]`) list it without a condition, i.e. started. The node services with a check (`gateway`, `landlord-frontend`, `emailer`) share the anchor `x-node-healthcheck` (interval 5 s, timeout 3 s, 30 retries, start period 10 s) and ask their `/health` with `fetch` from node.
- **The image:** the base of the overlay is the pinned MRE image (`node:20.17-alpine`, so node and a shell are on the `PATH`, unlike the distroless images of the gateway and the emailer). The overlay replaces only the patched files; `.github/scripts/mre-overlay-check.sh` pins its `Dockerfile` as a whole (only the `FROM`, the checksum line and one `COPY` per patched file).
- **How Chromium is started (pinned code, `src/engine/chromeheadless.js`):** at the start of the service, `start()` launches one Chromium through puppeteer (`executablePath` from `CHROMIUM_BIN`, headless) and keeps it for every PDF. If the launch fails, it only logs „something went wrong when starting chromium“ and the service runs on; every PDF request then fails with „chromium has not been started“. If Chromium ends later, it logs „chromium has been disconnected“, and nothing starts it again. MRE's `Service` answers `/health` on the service's port whatever Chromium does.
- **What is checked today:** nothing automatic. `docker compose up --wait` waits for the `pdfgenerator` only until it runs. `update.sh` step 6 (`zustand_pruefen`) accepts `running` with no health; §9.6.2 says the check of §9.6.1 is not made by the script. §9.6.1 asks for a manual `logs pdfgenerator | grep -i chromium` after every update. In CI, `compose-smoke` does generate PDFs: the control cases of `compose-pdf-realm-gate.sh` and `compose-mre-security-gate.sh` expect `200` with a PDF, so a Chromium that does not start turns CI red there, but only through those gates and only after the stack is up; on the production machine nothing generates a PDF after an update.
- **What failed (2026-12-11, §9.6.1):** under QEMU Chromium did not start; the `pdfgenerator` looked ready, and every PDF failed. Under Rosetta (since 2026-12-11) Chromium starts.

### The rule (proposal)

1. **A compose healthcheck on the `pdfgenerator`** in `docker-compose.yml`, with the anchor `x-node-healthcheck` (interval 5 s, timeout 3 s, 30 retries, start period 10 s; question 2). It is healthy only when both hold:
   - (a) `/health` on port 8300 answers `200` (as the other node services);
   - (b) a Chromium process launched by the service runs in the container: node reads `/proc/*/cmdline` and finds a process whose command line names `chromium` and `--headless`, other than the check itself.
   The test is one `node -e` line, like those of the gateway and the emailer, with no shell and no file written. It proves that Chromium started and still runs, not that it renders (question 1).
2. **No overlay change**, no new route and no PDF in the check (question 1).
3. **`depends_on` stays:** the gateway keeps `service_started` for the `pdfgenerator`, `api` and `emailer` keep their plain lists (question 4).
4. **Update and status:** `update.sh` needs no new line: `compose up -d --build --wait` fails when the `pdfgenerator` turns unhealthy, and step 6 already reports every service that is not `running` with health `healthy` or empty. An update after which Chromium does not start therefore ends as „Start nach dem Update fehlgeschlagen“ and prints the way back of §9.6.2 (question 3). `update.sh --status` shows the service as „nicht in Ordnung“ while it is unhealthy.
5. **Backup and restore stay:** `backup.sh` reads the volumes through `docker compose exec`, which works on an unhealthy container; restore step 7 of §6 starts the service alone with `--no-deps` and does not wait for its health. A backup must run even when PDFs do not.
6. **No restart on unhealthy:** Docker Compose does not restart an unhealthy container; the check is a signal for `--wait`, `update.sh` and `docker compose ps`, not a repair (question 7). The remedy stays the owner's: read the log, then `docker compose restart pdfgenerator`; under the Mac mini's VM see §9.6.1 (Rosetta).
7. **Documents:** §9.6.1 keeps the bullet „Nach jedem Update prüfen …“ and adds a sentence on the healthcheck and what it proves; once the first update on the Mac mini with the healthcheck has run, the bullet is replaced by the sentence on what to read in the log when the service is unhealthy (question 5, decided 2026-12-26; the code pull request adds that step as a follow-up row in the backlog); §9.6.2 replaces „Die Prüfung aus Abschnitt 9.6.1 … macht das Skript nicht“ by what `--wait` and step 6 now see; the compose comment above the service names VC-X-95 and this section.

### Edge cases (proposal)

1. **Chromium does not start** (the QEMU case, or a missing binary): no process → after the start period and 30 failed checks (at most about 160 s) `unhealthy`; `up --wait` fails.
2. **Chromium ends later** („chromium has been disconnected“): the process is gone → `unhealthy` after 30 failed checks; nothing restarts it (rule 6).
3. **Chromium runs but cannot render** (e.g. a broken font or a full temporary directory): the proposal does not see it (question 1, alternative b or c would).
4. **Slow start under Rosetta:** start period 10 s plus 30 retries of 5 s gives the service about 160 s before `unhealthy`; the first stack start on the Mac mini took a minute (§9.6.1).
5. **A Chromium helper process** (renderer, utility) also names `chromium` in its command line; matching on `--headless`, which only the browser process the service launched carries, keeps the check to that process. The check must not count itself (its own command line contains both words as text): it skips its own pid.
6. **The `/health` route does not answer** (the service hangs): `unhealthy` as in every other node service.

### Cost on the production machine (proposal)

- The check starts one node process every 5 s, reads the command lines of the container's processes and asks `/health` once: a few dozen MB of memory for well under a second, no second Chromium. Under Rosetta node starts more slowly; the timeout of 3 s applies (question 2).
- Alternative b of question 1 (rendering a tiny page in its own Chromium) would start a second Chromium for each check: around 100–300 MB and several seconds under Rosetta, in a VM of 5 GB; it would need a far longer interval.

### Effect on existing clients and tests

- No client changes. `compose-smoke`, `browser-e2e` and the gates start the stack with `up --wait`: they now also wait until Chromium runs (on the CI runners natively amd64, where it starts in seconds). A missing Chromium then fails at `up --wait` with the service named, before the PDF gates.
- `update.sh --status` in `compose-smoke` (VC-X-107) sees `pdfgenerator running healthy 0`.

### Tests the implementation needs

1. **Positive (compose-smoke):** after `up --wait` the health of the `pdfgenerator` is `healthy` (`docker inspect`), and a Chromium process with `--headless` runs in it.
2. **Negative (compose-smoke, question 6):** a second container of the service, started with `docker compose run -d --no-deps -e CHROMIUM_BIN=<a path that does not exist>` (the pinned start reads `CHROMIUM_BIN`), reaches health `unhealthy` within the start period plus the retries; then it is removed. Its log names the failed start.
3. **No file:** after the positive test the two volumes hold the same files as before (the check writes nothing).
4. ShellCheck on any script that changes; `docker compose config -q`.

### Mutations (each applied alone, each must turn a test red)

1. The healthcheck removed → test 1 (health empty, not `healthy`).
2. Part (b) dropped (only `/health`) → test 2 (the container without Chromium turns healthy).
3. The process match on `chromium` without `--headless` and without skipping the check's own pid → test 2 (the check finds its own command line).
4. The test line exits 0 whatever it finds → test 2.

### Migration

None.

### Release note

„Der `pdfgenerator` meldet jetzt `unhealthy`, wenn sein Chromium nicht läuft. `docker compose up --wait` und `scripts/ops/update.sh` sehen das: Ein Update, nach dem Chromium nicht startet, gilt als fehlgeschlagen und zeigt den Weg zurück. Die Prüfung von Hand im Log nach jedem Update bleibt, bis das erste Update auf dem Mac mini mit dem Healthcheck durchgelaufen ist.“ (wording of the last sentence by question 5, decided 2026-12-26)

### Open questions

1. **What the check proves.**
   - **Proposal:** (a) the browser process the service launched runs (rule 1 b), plus `/health`. Cheap, no image change; catches the known failure (no start) and a later end; does not catch a Chromium that runs but cannot render.
   - **Alternatives:** (b) the check renders a tiny page with its own puppeteer and Chromium: proves rendering, but costs a second Chromium per check (100–300 MB, seconds under Rosetta) and would need an interval of minutes; it also tests a second browser, not the one the service uses. (c) An overlay change: a new patched route of the service that answers only when its own browser is connected (or renders a blank page with it); proves the service's browser, but changes the overlay (a new patch file, `mre-overlay-check.sh`, betrieb.md §11.7) and moves the image away from „only patched files of security fixes“. (d) An outside probe in `update.sh` only (a PDF through the gateway): needs a Realm and a document, so test data in the production installation; rejected in the proposal for that reason.
2. **Timing.**
   - **Proposal:** the shared anchor (5 s, 3 s, 30 retries, 10 s start period), like the other node services.
   - **Alternatives:** a slower interval (e.g. 30 s) with fewer retries, for less load under Rosetta; `unhealthy` then comes later, and `--wait` waits longer for the first healthy answer.
3. **An unhealthy `pdfgenerator` after an update.**
   - **Proposal:** the update counts as failed, `update.sh` prints the way back (rule 4). PDFs (rent calls, reminders, invoices) are part of the installation.
   - **Alternative:** only a warning in step 6, the update counts as successful; then `update.sh` needs a rule that lets `pdfgenerator unhealthy` pass, and `--wait` must exclude the service.
4. **`depends_on`.**
   - **Proposal:** unchanged (`service_started`): without Chromium the sign-in, the cockpit and the DE backend still start; only PDFs fail.
   - **Alternative:** `service_healthy` for `api` and `emailer`, which ask the `pdfgenerator` for PDFs: then a missing Chromium also stops MRE's api and so the landlord UI and rent writes.
5. **The manual log check of §9.6.1.**
   - **Proposal:** replaced by the healthcheck; §9.6.1 keeps one sentence on what to read in the log when the service is unhealthy.
   - **Alternative:** keep it after every update as a second line until the first update on the Mac mini with the healthcheck has passed, then remove it.
6. **The negative test.**
   - **Proposal:** in `compose-smoke`, a second container with a `CHROMIUM_BIN` that does not exist (test 2); it adds up to about three minutes to the job.
   - **Alternatives:** shorter retries only for the test container (a `docker run` with its own `--health-*` values instead of `compose run`; faster, but the test then does not use the compose values); or only the positive test, with the negative proven once by hand in the pull request.
7. **Restart when unhealthy.**
   - **Proposal:** none (rule 6); Compose has no such function, and an automatic restart would hide a cause such as the VM's emulation.
   - **Alternative:** a small watcher service that restarts an unhealthy `pdfgenerator` (one more container with access to the Docker socket, which the project has avoided so far).

### Decided (Entscheidung des Projektinhabers, 2026-12-26)

The project owner's words (chat, 2026-12-26), verbatim:

> Entscheidung des Projektinhabers, 2026-12-26
>
> == #602 (VC-X-95, §93C Healthcheck pdfgenerator): wie vorgeschlagen, Abweichung bei Frage 5 ==
> 1. Prüfung: Browserprozess läuft plus /health antwortet 200 (Vorschlag a).
> 2. Zeiten: gemeinsamer Anker (5 s, 3 s, 30 Versuche, Startphase 10 s).
> 3. Unhealthy nach Update: das Update gilt als fehlgeschlagen, update.sh nennt den Rückweg.
> 4. depends_on unverändert.
> 5. ABWEICHUNG: Die manuelle Log-Prüfung in betrieb.md §9.6.1 bleibt, bis das erste Update auf dem Mac mini mit dem Healthcheck durchgelaufen ist; danach wird sie durch den Satz ersetzt, was im Log zu lesen ist. Der Code-PR trägt das als Folgeaufgabe im Backlog ein.
> 6. Negativtest in compose-smoke mit nicht vorhandenem CHROMIUM_BIN, wie vorgeschlagen.
> 7. Kein automatischer Neustart.
> Start-Go für den Code-PR VC-X-95 nach Merge von #602.
>
> […]
>
> Merge aller drei nach Einarbeitung und „Gut zum Merge“ der Review-Session.
> Reihenfolge der Code-PRs, wenn frei: VC-X-130, VC-X-95, dann Steuern Code-PR 1.

Per question:

1. **As proposed:** (a), the browser process the service launched runs, plus `/health` answers `200` (rule 1).
2. **As proposed:** the shared anchor, 5 s interval, 3 s timeout, 30 retries, 10 s start period (rule 2).
3. **As proposed:** an unhealthy `pdfgenerator` after an update makes the update fail; `update.sh` prints the way back (rule 4).
4. **As proposed:** `depends_on` unchanged (`service_started`).
5. **Differs from the proposal** (it is the alternative): the manual log check of `betrieb.md` §9.6.1 stays after every update until the first update on the Mac mini with the healthcheck has run; then it is replaced by the sentence on what to read in the log. The code pull request adds that replacement as a follow-up row in the backlog. Rule 7, the paragraph „What it amends“ and the release note are changed to match.
6. **As proposed:** the negative test in `compose-smoke` with a `CHROMIUM_BIN` that does not exist.
7. **As proposed:** no automatic restart (rule 6).

Start go for the code pull request of VC-X-95 after this spec is merged; of the three code pull requests decided on that day it comes second, after VC-X-130 (§93B), when free.


### As implemented (VC-X-95)

1. **The healthcheck** (`docker-compose.yml`, service `pdfgenerator`): the anchor `x-node-healthcheck` (5 s, 3 s, 30 retries, 10 s start period) and one `node -e` line run with `CMD` (no shell, nothing written; `node` is on the `PATH` of the pinned image). It reads `/proc/*/cmdline`, skips its own pid, and finds a process whose command line names `chromium` and has an argument starting with `--headless`; only then it asks `http://127.0.0.1:8300/health` and exits 0 on `200`. A comment above the healthcheck names VC-X-95 and this section.
2. **Deviation (edge case 5):** the match also requires that the command line has **no** argument starting with `--type=`. Chromium's helper processes (renderer, GPU, utility) carry `--type=`, and whether they also inherit `--headless` was not verifiable without a Docker daemon here; the extra condition keeps the check to the browser process the service launched, which is what edge case 5 asks. It changes nothing for the decided behaviour: without the browser process there is no helper either.
3. **No overlay change**, no new route, no PDF in the check (rule 2); `depends_on` unchanged (rule 3); no restart on `unhealthy` (rule 6).
4. **`update.sh`: no change** (rule 4). Read from the script: step 5 runs `up -d --build --wait`, which fails when the `pdfgenerator` turns `unhealthy`, and then prints the way back (`weg_zurueck`) and ends with „Start nach dem Update fehlgeschlagen“; step 6 and `--status` accept only `running` with health `healthy` or empty, so `running unhealthy` is reported. Backup and restore are unchanged (rule 5).
5. **Documents (rule 7, question 5 as decided):** `betrieb.md` §9.6.1 keeps the bullet „Nach jedem Update prüfen …“, now until the first update on the Mac mini with the healthcheck, and adds what the healthcheck proves; §9.6.2 replaces „Die Prüfung aus Abschnitt 9.6.1 … macht das Skript nicht“ by what `--wait`, step 6 and `--status` now see. The follow-up row **VC-X-132** in the backlog replaces the bullet once the owner reports that first update. `ci-checks.md`, `STATUS.md` and `CHANGELOG.md` name the check.
6. **Tests:** `.github/scripts/compose-pdf-health-gate.sh`, a step of `compose-smoke` right after the stack start, before any gate generates a PDF:
   - test 1: the health of the `pdfgenerator` is `healthy` and a process with `chromium` and `--headless` runs in it;
   - test 3: the listings of the two volumes are the same before and after 16 s of checks (at least three);
   - test 2 (question 6): `docker compose run -d --no-deps -e CHROMIUM_BIN=<a path that does not exist> pdfgenerator` turns `unhealthy` within 300 s and is never seen `healthy`; its `/health` still answers (so the browser part of the check is what fails), and its log names the failed start. The container is removed at the end, also on failure.
   - test 4: ShellCheck on the new script; `docker compose config -q`.
7. **Mutations:** 2, 3 and 4 were run locally on the check's `node -e` line against a stand-in `/health` with no browser process (the situation of test 2): each made the line exit 0, so test 2 would see `healthy` and turn red; the original line exits 1 there, and exits 0 only with a stand-in browser process (`chromium` and `--headless`, no `--type=`). Mutation 1 (healthcheck removed: health empty) and the gate itself run only in CI: there is no Docker daemon in the environment the pull request was built in.

---

# 94. Capability Discovery

Optional future endpoint:

```text
GET /api/v1/capabilities
```

May indicate:

- MRE connected
- banking import enabled
- OCR enabled
- AI enabled
- tax rules available

Useful for modular deployments.

---

# 95. API Documentation

The implementation should eventually provide machine-readable OpenAPI documentation.

Every public endpoint should document:

- authorization
- inputs
- outputs
- error codes
- idempotency
- side effects
- domain owner

---

# 96. API Test Strategy

Each business command requires tests for:

- success path
- validation
- authorization
- duplicate/idempotency
- concurrency
- audit creation
- domain invariants

Integration endpoints additionally require MRE contract tests.

---

# 96A. One Wiring for the Server and the Acceptance Tests (VC-X-141, implemented: no migration)

**Status:** decided (Entscheidung des Projektinhabers, 2026-12-27, below): questions 1–6 as proposed. **The first code PR is implemented** (the whole wiring and the tests of the rent area; below, "As implemented (VC-X-141, first PR)"). The follow-up for taxation and accounts is implemented (below, "As implemented (VC-X-141, follow-up: taxation and accounts)"). The follow-up for depreciation is implemented (below, "As implemented (VC-X-141, follow-up: depreciation)"). The clock in the wiring is implemented, and with it the ACC8 harness and the reproduction support run on `createCommands` (below, "As implemented (VC-X-141, clock in the wiring)"; Entscheidung des Projektinhabers, 2026-12-27, Testuhr in der Verdrahtung); the classification store takes the WEG business day from that clock too (item 8 there; Entscheidung des Projektinhabers, 2026-12-27, Uhr für den WEG-Geschäftstag). The follow-up for WEG, the MRE edits, the export, phases 2 and 3 and slice 1 is implemented (below, "As implemented (VC-X-141, follow-up: WEG, MRE edits, export, phases 2 and 3, slice 1)"). The follow-up for the deposits is implemented (below, "As implemented (VC-X-141, follow-up: deposits)"). **VC-X-141 is complete** (below, "As implemented (VC-X-141, close)"): every `*.e2e.test.ts` file that calls a command goes through `createCommands`, and rule 5 covers every pair of the same signature on main `91f6470a`.

**What it amends.**
- §96 (API Test Strategy): the end-to-end and acceptance tests run the commands as the server wires them, not a copy of that wiring.
- `services/de-backend/src/main.ts`: it keeps configuration, start checks, start and shutdown. The wiring of the commands moves out.

**Unchanged guarantees.**
- No route, answer, status, header or error code changes. `docs/development/api-inventory.md` stays as it is (`yarn api:inventory:check`).
- No migration, no rule version, no switch.
- The start order stays: config, the start checks, the two background jobs with their first run awaited, then `listen`; the shutdown stops them in the same order.
- No container framework for dependencies: plain functions (Anweisung, see below).

### The decided basis (verbatim)

„B7. #622 Verdrahtung. Vorgabe: eine Funktion, die alle Befehle verdrahtet (Name und Schnittstelle schlägt die Spec vor); main.ts behält Konfiguration, Startprüfungen, Start und Herunterfahren; die Abnahmetests rufen dieselbe Funktion auf und bauen nichts mehr nach; Tests, die main.ts als Text lesen, entfallen, wo ein Aufruf dasselbe prüft. Ein Test, der Ablehnen und Lösen einer Mietzuordnung unterscheidet. Kein Container-Framework. Vor dem Go-live, nach B1–B6.“ (Anweisung des Projektinhabers, 2026-12-26)

### As the code stands (main `c8b7d51`)

1. **`main.ts` (599 lines) is the composition root and runs on import.**
   - It builds 27 repositories directly (more inside `wiring.ts`) on one Kysely instance and one `HttpMreClient`.
   - It passes them to `createApp` (`api/app.ts`, `AppDependencies extends AppCommands`): 32 groups of commands, about 170 commands wired one by one.
   - `wiring.ts` already holds the MRE adapters and two groups (`loanCommands(db)`, `rentNoticeCommands(…)`).
2. **No test runs `main.ts`.** Five tests read it as text and look for strings:
   - `main-start-checks.test.ts` (VC-X-63): no migration in `main.ts`; `exitUnlessFitToStart` awaited before the first job and before `listen`.
   - `main-idempotency-cleanup.test.ts` (VC-X-12): the cleanup starts after the start checks, its first run is awaited, it stops on shutdown.
   - `main-audit-pseudonymisation.test.ts` (VC-X-24): the same for the pseudonymisation.
   - `main-listen.test.ts` (VC-X-66): the `listen` callback throws a listen error.
   - `main-rate-limit-wiring.test.ts` (VC-X-10): the limiter takes the three settings from the config and goes into `createApp`.
3. **The tests build the wiring again.** 47 `*.e2e.test.ts` files and two support files (`phase-2-acceptance.test-support.ts`, `phase-8-acceptance.test-support.ts`) call `createApp` with their own wiring:
   - each against a real test database;
   - MRE is a fake HTTP server (`startFakeMre`) behind a real `HttpMreClient`;
   - groups a test does not need come from `unusedCommands` (`api/app.test-support.ts`).
4. **Reproduced.** In `main.ts` the two lines `release: releaseReconciliation(…)` and `reject: rejectReconciliation(…)` of `rentReconciliations` were swapped, from a backup copy and restored from it afterwards. The result:
   - `yarn typecheck` stays green: both have the same signature.
   - `rent-reconciliation.e2e.test.ts`, `phase-3-acceptance`, `phase-4-acceptance`, `slice-1-acceptance`, `main-start-checks.test.ts` and `wiring.test.ts` all stay green: 6 files, 32 tests.
   - In production „Aufheben“ would then reject and „Ablehnen“ would release.

   **No `it.fails` here:** a test that fails today would have to call the function this section proposes, and that function does not exist yet. The reproduction is this mutation. In the code PR it must turn a test red (mutation 1).

### The rule (proposal)

1. **One function wires every command.** `services/de-backend/src/composition.ts`:
   ```ts
   export interface BackendInputs {
     readonly db: Kysely<Database>;
     /** `HttpMreClient` in production; in tests the same client against the fake MRE server. */
     readonly mre: MreClient;
     /** The settings the commands read (`DE_ALLOW_SENDING_EMAILS`, `DEPRECIATION_RECORDING_*`, …), typed as a `Pick` of `Config`. */
     readonly config: CommandConfig;
     /** The clock; production passes none, so `() => new Date()`. */
     readonly now?: () => Date;
     /** Tests only (edge case 3): a named repository replaced, e.g. one with an injected failure. Production passes none. */
     readonly overrides?: Partial<BackendRepositories>;
   }
   export function createCommands(inputs: BackendInputs): AppCommands;
   ```
   - It builds every repository and every command group of `AppCommands` from these inputs, and nothing else.
   - `wiring.ts` keeps the MRE adapters and the existing groups; `createCommands` calls them.
   - `BackendRepositories` names each repository `createCommands` builds (one field per repository); `overrides` replaces exactly the named ones, everything else is built as in production.
   - `verifyPrincipal` is **not** part of it: it belongs to `AppDependencies`, not to `AppCommands` (`api/app.ts`). `main.ts` builds it with its cache (rule 2, question 3); a test passes `mrePrincipalVerifier(mre)` with the same client, as today.
2. **`main.ts` keeps configuration, start checks, start and shutdown.** It reads the config, opens the pool, runs `exitUnlessFitToStart`, and calls `createCommands({ db, mre: new HttpMreClient(…), config })`. It then calls `createApp` with the commands and with what only the running server has:
   - `isReady` (the pool);
   - `verifyPrincipal` with its cache (`cachingPrincipalVerifier`; question 3);
   - `requestLog` (stdout);
   - `rateLimiter` (from the config).

   The two background jobs, `listen` and the shutdown stay in `main.ts` as today.
3. **The acceptance tests call the same function.**
   - Every `*.e2e.test.ts` and acceptance support file that wires commands calls `createCommands({ db, mre, config, now })` with:
     - its test database;
     - an `HttpMreClient` against `startFakeMre`;
     - a test config;
     - and, where it needs one, a fixed clock.
   - They replace only MRE and the clock (and, in edge case 3, the one injected part), nothing of the wiring. `unusedCommands` is no longer used by these tests.
   - Unit tests of a single route (`api/*.test.ts`) keep their stubs: they test the route, not the wiring. The same holds for `api/route-walk.test-support.ts`, which walks every route with stubs from `unusedCommands`.
4. **Text tests go where a call checks the same.**
   - `main-rate-limit-wiring.test.ts` is replaced by a call: `createApp` with the limiter `main.ts` builds answers `429` after the configured number of sign-ins. The limiter is built by a small exported `rateLimiterFrom(config)`, which `main.ts` calls.
   - The other four check the order of start and shutdown in a module that runs on import. No call can check that without starting the process, so they stay (question 4).
5. **The test that tells declining from releasing.**
   - `rent-reconciliation-commands.e2e.test.ts` creates one reconciliation per command over the API, on the wiring of rule 3.
   - It checks that `POST …/release` ends in `RELEASED` and `POST …/reject` in `REJECTED`, each with its own audit event.
   - The same pattern covers every other pair of commands with the same signature in one group (question 5). The code PR finds them by reading the command types and lists each pair with its test.

### Edge cases (proposal)

1. **A command that needs a setting** (`rentNotices` reads `DE_ALLOW_SENDING_EMAILS`; depreciation reads `DEPRECIATION_RECORDING_ENABLED` and `_STAGE`). The test config sets these explicitly; no test changes them in the production config. Agents never change the real switches.
2. **A test that needs a second Realm or a broken MRE:** the fake MRE server already serves that. The wiring stays the same.
3. **A test that today passes a different repository or command group** (for example one with an injected failure): it calls `createCommands` as well and replaces exactly that one part, never the rest of the wiring:
   - a repository through `overrides` (`createCommands({ db, mre, config, overrides: { rentReconciliations: failing } })`);
   - a command group by spreading (`{ ...createCommands(inputs), rentNotices: failingNotices }`).

   The code PR names each such case with its reason. None may differ in more than MRE, the clock and that one injected part.
4. **The background jobs** (idempotency cleanup, pseudonymisation) are not commands. They stay in `main.ts` with their own tests.
5. **`createCommands` called twice on one database** (two apps in one test): allowed; nothing in it holds state across calls apart from the database.

### Effect on existing clients and tests

- **Clients:** none.
- **Tests:**
  - 47 e2e files and two support files lose their own wiring. Each keeps its assertions unchanged.
  - One text test is replaced (rule 4); one new test file is added (rule 5).
- **Size:** `main.ts` shrinks by roughly 300 lines, and `composition.ts` takes them. `yarn size:check` applies to both. If `composition.ts` exceeds the limit, it is split by area (`composition/rent.ts`, …), each with a plain function.
- **Splitting:** if the code PR grows too large, it is split by area, in the issue's words „Wird der PR zu groß, teile ihn nach Bereichen auf“. The first PR moves the wiring and switches the acceptance tests of the rent area; later PRs switch the other areas.

### Tests the implementation needs

1. Rule 5, with each pair of the same signature in a group as its own case.
2. Every wired group of `AppCommands` is reached once through the HTTP app built from `createCommands`. A route-inventory style test checks that no group is `unusedCommands` in the composition.
3. Rule 4: the limiter as built from the config answers `429` at the configured limit.
4. The four remaining `main-*.test.ts` stay green on the new `main.ts`.
5. The whole `yarn test` with the database, `api:inventory:check` unchanged.
6. `overrides` (edge case 3): a test replaces one repository and sees its failure; every other repository is the production one.

### Mutations (each alone must turn a test red)

1. `release` and `reject` of `rentReconciliations` swapped in `composition.ts` (the issue's experiment).
2. One more same-signature pair swapped per area named in rule 5.
3. One group left out of `createCommands` (TypeScript catches it; still listed so the type stays exact).
4. The limiter built with `requests` and `signin` swapped.
5. `overrides` ignored, or applied to a different repository than named.

### Migration

None.

### Release note

None; nothing changes for users or operators. `CHANGELOG.md` gets a line under „Changed“ only if the owner wants internal changes listed.

### Open questions

1. **Name and shape.**
   - **Proposal:** `createCommands(inputs): AppCommands` in `composition.ts`; `main.ts` calls `createApp` itself.
   - **Alternative:** `createBackend(inputs): Express`, which also builds the app. The tests would then get the app directly, but `main.ts` would have to pass `requestLog`, `rateLimiter` and `isReady` through it.
2. **The config the commands see.**
   - **Proposal:** a `Pick` of `Config` with exactly the settings the commands read.
   - **Alternative:** the whole `Config`: simpler, but a test must then fill in database and port settings it does not use.
3. **The principal cache.**
   - **Proposal:** it stays in `main.ts`; the tests use `mrePrincipalVerifier` without a cache, as today.
   - **Alternative:** `createCommands` returns the cached verifier too, so the tests also run the cache. Then each test must wait for or clear the cache when it changes a membership in the fake MRE.
4. **The four text tests on start order.**
   - **Proposal:** they stay; only the rate-limit test is replaced.
   - **Alternative:** move start and shutdown into an exported `start(deps)` that tests can call with fakes. That widens this item beyond the instruction („main.ts behält … Start und Herunterfahren“).
5. **Which pairs rule 5 covers.**
   - **Proposal:** every pair of commands with the same signature in one group, found by reading the types in the code PR.
   - **Alternative:** only `release`/`reject`, as the instruction names it. The other pairs would stay unguarded.
6. **One PR or one per area.**
   - **Proposal:** the first PR moves all the wiring and switches the rent area's tests. One further PR per area switches its tests.
   - **Alternative:** one PR for everything (about 50 test files).

### Decided (Entscheidung des Projektinhabers, 2026-12-27)

„== #642 (B7, eine Verdrahtung, VC-X-141): alle sechs wie vorgeschlagen ==
1. createCommands(inputs): AppCommands; main.ts ruft createApp selbst.
2. Nur die Einstellungen, die die Befehle lesen.
3. Zwischenspeicher der Anmeldeprüfung bleibt in main.ts.
4. Die vier Texttests zur Startreihenfolge bleiben.
5. Jedes Paar mit gleicher Signatur in einer Gruppe, im Code-PR einzeln aufgelistet.
6. Erster PR: ganze Verdrahtung plus Tests des Mietbereichs; danach ein PR je Bereich.“

and, from the same decision: „Die Folge-PRs je Bereich zu B7 brauchen kein eigenes Go, solange sie nur Tests umstellen.“

Questions 1–6 as proposed. Two clarifications from the review of the spec PR, inside the decided questions 1 and 3: `createCommands` keeps the signature `(inputs): AppCommands` and does not build `verifyPrincipal` (rule 1; `main.ts` builds it with its cache); and a test with an injected failure replaces its one part through the optional input `overrides` or by spreading the result, never with its own wiring (edge case 3).


### As implemented (VC-X-141, first PR)

1. **`services/de-backend/src/composition.ts`:** `createCommands(inputs: BackendInputs): AppCommands` (rule 1, question 1) with `BackendInputs { db, mre, config, now?, overrides? }` and `CommandConfig = Pick<Config, 'DE_ALLOW_SENDING_EMAILS' | 'DEPRECIATION_RECORDING_ENABLED' | 'DEPRECIATION_RECORDING_STAGE' | 'MRE_TIMEOUT_MS'>`, exactly the settings the commands read (question 2). It builds every group of `AppCommands` and nothing else; `verifyPrincipal` is not part of it. `wiring.ts` keeps the MRE adapters and its groups (`mreEditCommands`, `rentNoticeCommands`, `loanCommands`, `rentTermReads`), which `createCommands` calls.
2. **`main.ts` (588 → 92 lines)** keeps configuration, the start checks, the two background jobs, `listen` and the shutdown in their order (rule 2). It calls `createApp` itself with `createCommands({ db, mre: new HttpMreClient(…), config })`, `isReady`, the cached `verifyPrincipal` (question 3), `requestLogFrom(config)` and `rateLimiterFrom(config)`.
3. **The rent area's acceptance tests call the same function** (rule 3, question 6) through `composition.test-support.ts` (`testCommands`, the test config `TEST_COMMAND_CONFIG` of edge case 1): `rent-reconciliation`, `rent-chargeback`, `rent-month-terms`, `rent-tenant-history`, `rent-tenant-terms`, `mre-rent-notice-send` (`DE_ALLOW_SENDING_EMAILS` per app, as before) and `phase-4-acceptance`. They replace only MRE (the fake MRE server; for the „MRE down“ apps a client against a closed port, edge case 2); each keeps its assertions. The 41 other `*.e2e.test.ts` files and the two support files of phases 2 and 8 still wire their own commands; the follow-up PRs per area switch them. `api/*.test.ts` and `route-walk.test-support.ts` keep their stubs (rule 3).
4. **Rule 4:** `main-rate-limit-wiring.test.ts` is replaced by `composition-rate-limit.test.ts`: the limiter of `rateLimiterFrom(config)` in `createApp` answers `429` after `SIGNIN_FAILURES` failed sign-ins with `DE_RATE_LIMIT_SIGNIN=on` and never with `log-only`, and past `DE_RATE_LIMIT_REQUESTS_PER_MINUTE` with `DE_RATE_LIMIT_REQUESTS=on` and never with `log-only`. The other four `main-*.test.ts` stay and are green on the new `main.ts` (question 4).
5. **Rule 5 (question 5):** the pairs of commands with the same signature in one group, found with the TypeScript checker (each command assignable to the other's type): `rentReconciliations`: `release`/`reject`, `confirm`/`writeBack`, `confirm`/`removeFromMre`, `writeBack`/`removeFromMre`; `taxation`: `withdrawalTaxMeaning`/`useTaxMeaning`; `financialAccounts`: `close`/`get`. No other group has one (`rentNotices` none). `rent-reconciliation-commands.e2e.test.ts` covers the four pairs of the rent area over the API on `createCommands`: `reject` ends in `REJECTED` with the audit event `REJECTED`, `release` in `RELEASED` with `RELEASED`, `confirm` in `CONFIRMED` with no PATCH, `writeBack` in `WRITTEN` with one PATCH and `WRITE_BACK_WRITTEN`, `removeFromMre` in `REMOVED` with `REMOVED`. The pairs of `taxation` and `financialAccounts` get their test with the follow-up PR of their area.
6. **Tests 2, 6 and edge case 5** (`composition.e2e.test.ts`): the groups and command names of `createCommands` are exactly those of `AppCommands`, and none is a stub of `unusedCommands`; every group is reached once through the HTTP app built from `createCommands` (for each group the first GET route of the inventory whose command belongs to it, found on the stubbed app; then each such route on the real wiring, every command passed through and its group recorded); `overrides` replaces exactly the named repository (the injected failure answers `500` on its route, the other routes answer from the database, every other repository is the production class); two calls on one database give separate commands.
7. **Deviations.**
   - (a) **File size:** `composition.ts` came to 606 lines after Prettier, over the limit of 600. The repositories went to `composition-repositories.ts` (`BackendRepositories`, `createRepositories(db, overrides)`), not split by area: the groups share repositories across areas (`propertyReferences`, `transactionQueries`, `taxClassifications`).
   - (b) **`requestLogFrom(config)`** is exported next to `rateLimiterFrom`, so the trusted-proxy check of the replaced text test is a call as well. Whether `main.ts` passes the two to `createApp` cannot be called (it runs on import, question 4); `composition-rate-limit.test.ts` pins those three lines of its text.
   - (c) **The clock** `now` reaches every command factory that takes one; `loanCommands` and `mreEditCommands` in `wiring.ts` take it as an optional last argument. Production passes none. `acquisitionCosts.unlinkPayment` and `depreciationAssets.schedule` were first wired without it (review K8 on #653); both take it now, and `composition-clock.test.ts` checks `unlinkedAt` and `computedOn` against a fixed clock (mutation: either `...clock` dropped, red).
   - (d) **The lease and the margin** of the rent tests come from the test config: `MRE_TIMEOUT_MS` 150 gives the lease of 300 ms they had and a removal margin of 150 ms, where their own wiring had 0. Two waits before a removal are longer (`rent-reconciliation`: 350 → 500 ms; `phase-4-acceptance`: `LEASE_MS + 50` → `LEASE_MS + MARGIN_MS + 50`). No assertion changed.
   - (e) **One instance per repository:** `main.ts` built the classification, allocation, correction and transaction-query repositories several times; `createCommands` builds each once. They hold no state, so nothing changes.
   - (f) **Direct calls with an injected failure** stay in `rent-reconciliation.e2e.test.ts`: the two crash cases call `writeBackToMre`/`removeFromMre` directly with a crashing repository and a short lease. They test the command, not the app, as the unit tests of a single route do.
8. **Mutations,** each applied alone from a backup copy, each red: 1 (`release` and `reject` swapped in `composition.ts`: `rent-reconciliation-commands`; both lines swapped, which TypeScript accepts: red), 2 (`confirm` and `writeBack` swapped, type-correct: red; `writeBack` and `removeFromMre` swapped: red), 3 (`loanTerms` left out: `tsc` refuses), 4 (`signin` and `requests` swapped in `rateLimiterFrom`: 2 tests of `composition-rate-limit`), 5 (`overrides` ignored: `composition.e2e`; applied to `transactions` in place of `rentReconciliations`: `composition.e2e`).
9. **No route, answer, migration, rule version or switch changes;** `yarn api:inventory:check` unchanged.

### As implemented (VC-X-141, follow-up: taxation and accounts)

1. **24 more `*.e2e.test.ts` files call `createCommands`** through `testCommands` (rule 3): every file whose own wiring held the group `taxation` or `financialAccounts`, apart from the depreciation area and the deposits test below. Taxation: `tax-classification`, `tax-weg`, `tax-year`, `tax-year-acknowledgements`, `tax-year-deposit-movers`, `tax-year-further-inputs`, `tax-year-loan-interest`, `tax-year-loan-periods`, `tax-year-loan-schedule-parts`, `tax-year-part-changes`, `tax-year-unattributed-deposit`, `tax-year-view`, `phase-5-acceptance`, `phase-6-acceptance`, `phase-7-acceptance`. Accounts: `financial-account`, `reads`, `bank-import`, `transaction`, `transaction-split`, `loan-payment-interval`, `weg-assessment`, `weg-plan`, `weg-settlement`. Each replaces only MRE (the fake MRE server behind the same `HttpMreClient`) and keeps its assertions; none needs `overrides`, a setting of its own or a clock. Their own wiring had the production factories with the production adapters (`sha256Fingerprinter`, `findBankStatementAdapter`, the MRE lookups on the same client), so nothing else differs.
2. **Not switched here, for their area's PR:** the depreciation tests (`depreciation-asset`, `depreciation-items`, `depreciation-schedule`, `tax-year-afa`) set the recording switch, the released stage and a clock per app; `security-deposit` counts the MRE Tenant reads through a wrapped reader, which `createCommands` does not take. With them, 17 `*.e2e.test.ts` files and the two support files of phases 2 and 8 still wire their own commands.
3. **Rule 5 for the two remaining pairs:** `taxation-accounts-commands.e2e.test.ts`, over the API on `createCommands`. `withdrawalTaxMeaning` answers the reserve withdrawal of the statement (`WEG_RESERVE_WITHDRAWAL`, its statement and position, `dateSource` `WITHDRAWAL`, the unit's share), `useTaxMeaning` the use of the Sonderumlage (`WEG_ASSESSMENT_USE`, its assessment and position); both are reads and write no audit event. `close` ends in `CLOSED`, version 2, with its own audit event `CLOSED`; `get` answers the account as it is (`OPEN`, then `CLOSED`) and writes none.
4. **Mutation 2 for these areas,** each applied alone in `composition.ts` from a backup copy and restored from it, each red in `taxation-accounts-commands`: `withdrawalTaxMeaning` and `useTaxMeaning` swapped (also red in `tax-weg` and `phase-7-acceptance`, which now run on the same wiring); `close` and `get` swapped.
5. **No production file changes;** no route, answer, migration, rule version or switch.

### As implemented (VC-X-141, follow-up: depreciation)

1. **Switched to `createCommands`** through `testCommands` (rule 3): `depreciation-asset`, `depreciation-items`, `depreciation-schedule`, `depreciation-schedule-versions`, `depreciation-recording-stage` and `tax-year-afa`. The recording switch and the released stage each test states go in as `config` (`DEPRECIATION_RECORDING_ENABLED`, `DEPRECIATION_RECORDING_STAGE`), its clock as `now`; every value is the one the test set before. No assertion changes; no production file changes.
2. **Not switched, and why:** the ACC8 harness `phase-8-acceptance.test-support.ts` (used by 32 e2e files, among them `depreciation-method`, `depreciation-release-values` and `depreciation-shorter-life`) and `depreciation-reproduction.test-support.ts`. Switched on trial, 4 tests of 3 files turned red: `createCommands` passes `now` to the command factories but not to the repositories that read the clock themselves (`PostgresDepreciationAssetRepository`, `PostgresDepreciationScheduleSource`, `PostgresScheduleVersionRepository`; `createRepositories(db, overrides)` takes no clock), so on the harness's fixed clock the asset repository's "current year + 1" bound and the stage of the window years follow the real date. Production passes no clock, so nothing differs there; the tests on a fixed clock need the clock to reach these repositories, which is a change of `composition-repositories.ts` and therefore not part of a PR that only switches tests.
3. **Mutations,** each alone in `composition.ts` from a backup copy: `recordVersion` with the released stage fixed at 3 (`depreciation-recording-stage`: 2 red); `depreciationAssets.get` without the clock (`depreciation-asset`: 1 red). `depreciationAssets.schedule` without the clock stays green in these six files: the schedule's own source reads no injected clock (item 2).

### As implemented (VC-X-141, follow-up: WEG, MRE edits, export, phases 2 and 3, slice 1)

1. **Switched to `createCommands`** through `testCommands` (rule 3), each with its assertions unchanged: `weg`, `weg-statement`, `property-reference`, `mre-property-edit`, `mre-tenant-lease-edit`, `mre-lease-drift`, `export-golden`, `phase-3-acceptance`, `slice-1-acceptance`, and the phase-2 support `phase-2-acceptance.test-support.ts` with the ten e2e files that use it. Each replaces only MRE (the fake MRE server behind the same `HttpMreClient`). `mre-lease-drift` calls no MRE; it gets a client that points nowhere. `export-golden` keeps its fixed generation time through `overrides` (edge case 3): only `propertyExportSnapshots` is replaced, by the same repository on the golden's clock. The acceptances of phases 2 and 3 and slice 1 no longer keep the modules they do not call rejecting; the phase-2 support's `taxStatements` option is gone, since §58E's statements are now always wired (its two callers drop it). `mre-property-edit.test-support.ts` had no caller left and is removed.
2. **Not switched, and why:** `access.e2e` runs without a database (it checks only `/health` and the principal); `createCommands` needs one, so it keeps `commandsWith()`. `security-deposit` counts the MRE Tenant reads through a wrapped reader, which `createCommands` does not take. The depreciation area is its own follow-up; the ACC8 harness and `depreciation-reproduction.test-support.ts` wait on the clock reaching the repositories. The unit tests under `api/` keep their in-memory commands: they test the HTTP layer, not the wiring.
3. **Mutations,** each alone in `composition.ts` from a backup copy and restored from it: the Jahresabrechnung's `confirm` and `void` swapped (`weg-statement`: red); the membership's `amendMembership` and `endMembership` swapped (`weg`: red).
4. **No production file changes;** no route, answer, migration, rule version or switch.

### As implemented (VC-X-141, clock in the wiring)

The decision, verbatim:

> Entscheidung des Projektinhabers, 2026-12-27, B7 (VC-X-141, §96A), Testuhr in der Verdrahtung
>
> Die Verdrahtung in composition-repositories.ts darf die Uhr an die Datenbankzugriffe weitergeben, die selbst die Uhr lesen. Bedingungen:
> 1. Die Uhr ist ein Parameter der Verdrahtung mit der Systemuhr als Vorgabe. Der Einstiegspunkt des Servers übergibt keine; nichts in Umgebung oder Konfiguration kann eine feste Uhr setzen.
> 2. Die Zugriffe bekommen die Uhr übergeben und lesen keine globale Uhr mehr; die Datenbankfunktion now() wird nicht ersetzt. Wo ein Zugriff heute SQL-now() nutzt, bleibt das, und der PR nennt diese Stellen.
> 3. Ein Test belegt, dass die Verdrahtung ohne Parameter die Systemuhr liefert.
> 4. Kein Verhalten am Server ändert sich; die 32 Testdateien ändern nur, woher die Uhr kommt, nicht ihre Erwartungen.
> 5. §96A erhält einen Absatz „As implemented“ zu diesem Schritt; kein Spec-PR, kein Go für den Merge.

1. **The parameter (condition 1).** `createRepositories(db, overrides, now)` takes the clock as its third parameter, by default `systemClock` (`() => new Date()`, exported from `composition-repositories.ts`). `createCommands` hands it its own `now`; `main.ts` passes none, so the server runs on the system clock as before. No environment variable and no setting of `Config` reaches it.
2. **The repositories that read the clock themselves (condition 2)** each already took a clock with the system clock as their own default; the wiring now hands them its clock: `PostgresDepreciationAssetRepository` (the "current year + 1" bound, the first open year of a shorter useful life, the business day of the capitalised items and the release values), `PostgresDepreciationScheduleSource` (the business day of the schedule's read), `PostgresScheduleVersionRepository` (the business day of the record and of a version's read, `superseded_at` of the predecessor), `PostgresTransactionExport` and `PostgresPropertyExportSnapshots` (the generation time). None of them reads a global clock other than that default. The other repositories take no clock and are unchanged (they stamp `updated_at` and similar columns with the server time, as before).
3. **SQL `now()` stays (condition 2).** Where these repositories' writes take the database's time, nothing changes: the column defaults `depreciation_asset.created_at` (migration 0049), `depreciation_asset_item.created_at` (0051), `depreciation_schedule_version.recorded_at` (0052), and `audit_event.occurred_at` (0002) of the audit events they write. The two export repositories only read.
4. **The test (condition 3):** `composition-clock.test.ts`, without a database: `createRepositories(db)` without the parameter gives each of the five repositories `systemClock`, and each reads the current time; with a clock passed, each reads that clock.
5. **Switched to `createCommands` (condition 4):** the ACC8 harness `phase-8-acceptance.test-support.ts`, with the 33 e2e files that import it (among them `phase-8-acceptance`, `depreciation-method`, `depreciation-release-values` and `depreciation-shorter-life`; the decision counted 32), and `depreciation-reproduction.test-support.ts` (used by `depreciation-items` and `depreciation-schedule`). The harness's two servers get `testCommands` with its settable clock and the recording switch and stage 2 as `config`; the reproduction support gets the switch on and stage 3 as `config`, its repositories from `createRepositories` on its clock, and an MRE client that points nowhere (the depreciation commands call no MRE). `depreciation-items` and `depreciation-schedule` again have their clock reach the schedule's source (item 2 of the depreciation follow-up). `depreciation-commands.test-support.ts` has no caller left and is removed. No assertion changes.
6. **Mutations,** each alone from a backup copy and restored from it: the clock not handed to `PostgresDepreciationAssetRepository` in `composition-repositories.ts` (`composition-clock`: 2 red; `depreciation-release-values`: 1 red; `depreciation-shorter-life`: 2 red); `systemClock` a fixed time (`composition-clock`: 1 red); `createCommands` not handing its `now` to `createRepositories` (`depreciation-release-values`: 1 red; `depreciation-shorter-life`: 2 red).
7. **Production:** `composition-repositories.ts` and `composition.ts` change; the server behaves as before, since it passes no clock. No route, answer, migration, rule version or switch.
8. **The WEG business day of the classification store.** The decision, verbatim:

   > Entscheidung des Projektinhabers, 2026-12-27, B7 (VC-X-141), Uhr für den WEG-Geschäftstag
   >
   > Die Ablage der Steuer-Zuordnungen bekommt die Uhr übergeben, als kleiner B7-Folge-PR ohne Spec-PR. Es gelten die fünf Bedingungen der Entscheidung zur Testuhr in der Verdrahtung: Systemuhr als Vorgabe, keine feste Uhr aus Umgebung oder Konfiguration, kein Ersatz von SQL-now(), kein Verhalten am Server geändert, Absatz in §96A. Zusätzlich: Ein Test belegt den WEG-Geschäftstag an einer Jahresgrenze in Europe/Berlin mit fester Uhr (31.12. 23:30 UTC ist der 1.1.), damit der Zweck der Übergabe sichtbar ist.

   - **What changed:** `PostgresTaxClassificationRepository` takes a clock as its third constructor parameter (by default the system clock); `createRepositories` hands it its `now`, `main.ts` passes none. `tax-classification-store.ts` no longer reads a global clock: `createClassification` and `reviewClassification` take the clock, and the three places that computed the WEG business day as `businessDayOf(new Date())` (the plans of a reserve withdrawal and of a Sonderumlage use, and the source state of a review) now take `businessDayOf(now())`, the day in Europe/Berlin. The moment a superseded classification leaves "current" (`superseded_at`) comes from the same clock.
   - **SQL `now()` stays:** `tax_classification.created_at` (column default of migration 0045) and the audit events' `occurred_at`.
   - **Tests:** `composition-clock.test.ts` lists `taxClassifications` among the repositories that get `systemClock` by default and a passed clock otherwise. `tax-classification-weg-day.test.ts` (with the database) records the business day the store hands `wegContextOf`: with a fixed clock at 2026-12-31T23:30:00Z the create and the review of a reserve withdrawal use 2027-01-01; the counter-check at 22:59:59 UTC uses 2026-12-31. No existing expectation changes.
   - **Mutations,** each alone from a backup copy and restored from it: the clock not handed to `PostgresTaxClassificationRepository` in `composition-repositories.ts` (`composition-clock`: 2 red); the business day taken in UTC instead of Europe/Berlin in `tax-classification-store.ts` (`tax-classification-weg-day`: 1 red, the year boundary; the counter-check stays green, as it must). No route, answer, migration, rule version or switch.

### As implemented (VC-X-141, follow-up: deposits)

1. **Switched to `createCommands`** through `testCommands` (rule 3): `security-deposit.e2e.test.ts`, its assertions unchanged. It counted the MRE Tenant reads through a wrapped `MreTenantDepositReader`, which `createCommands` does not take. It now counts them on the MRE client: a client that delegates to the same `HttpMreClient` and counts `readTenantDeposit`, the only call of the deposit reader (`mreTenantDepositReader` in `wiring.ts`, used only by `securityDeposits.create` and `.get`). So the count is the same, and no production file changes; the clock was not the obstacle here (the deposit commands take none).
2. **Not switched, and why:** `access.e2e.test.ts` runs without a database and calls no command (it checks `/health` and the principal through the fake MRE server); it keeps `commandsWith()`, since `createCommands` needs a database handle the test would never use. The unit tests under `api/` keep their in-memory commands (rule 3). With this, every `*.e2e.test.ts` file that calls a command goes through `createCommands`.
3. **Mutations,** each alone from a backup copy and restored from it: the counting client not counting (`security-deposit`: 1 red); `securityDeposits.create` in `composition.ts` given a reader that never asks MRE (`security-deposit`: 6 red).
4. **Production:** none. No route, answer, migration, rule version or switch.

#### Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2026-12-28)

- **How the deposits test counts the MRE reads:** on the MRE client passed to `createCommands`, not through a new parameter of `createCommands` for the deposit reader. Alternative: an injectable reader in `BackendInputs` (a production change for a test's sake), or leaving the file on its own wiring. §33A.1 holds: it is how a test is cut inside the decided item VC-X-141, it is not reserved, it changes no stored data and can be undone by a later pull request, and no document says otherwise.
- **`access.e2e` stays on `commandsWith()`** (item 2). Alternative: `createCommands` with a database handle it never uses. Same reasons.

### As implemented (VC-X-141, close)

Checked on main `91f6470a` (Entscheidung des Projektinhabers, 2027-01-01: „VC-X-141: die restlichen Scheiben der Testverdrahtung, nach Vollmacht, ohne weitere Fragen, sofern die Bedingungen vom 27.12. gelten (Systemuhr als Vorgabe, kein SQL-now()-Ersatz, keine Umgebungsvariable).“):

1. **Rule 3, no slice left.** Every `*.e2e.test.ts` and `*.test-support.ts` file that builds an app with `createApp` calls `createCommands` (through `testCommands`), apart from the two named exceptions: `access.e2e.test.ts` (no database, no command; item 2 of the deposits follow-up) and `api/route-walk.test-support.ts` (stubs from `unusedCommands`, rule 3). The two e2e files added since the last follow-up (`depreciation-entry-sheet`, `depreciation-from-start-closed-years`) use the ACC8 harness, which runs on `createCommands`.
2. **Rule 5, no new pair.** The pairs of commands with the same signature in one group of `AppCommands`, found again with the TypeScript checker (each command assignable to the other's type, both ways), are exactly the six of the first PR: `rentReconciliations` `release`/`reject`, `confirm`/`writeBack`, `confirm`/`removeFromMre`, `writeBack`/`removeFromMre`; `taxation` `withdrawalTaxMeaning`/`useTaxMeaning`; `financialAccounts` `close`/`get`. Each has its test (`rent-reconciliation-commands.e2e.test.ts`, `taxation-accounts-commands.e2e.test.ts`). No group added since (among them `useStatements` and `purchasePartConfirmations`) has one.
3. **The conditions of 2026-12-27 hold:** the clock of the wiring is a parameter with the system clock as its default, `main.ts` passes none, no environment variable or setting sets it, and SQL `now()` is not replaced.
4. **No code changes;** no route, answer, migration, rule version or switch.
---

# 97. Contract Tests Against MRE

At minimum:

- Property retrieval
- Tenant retrieval
- rent retrieval
- payment write-back
- Lease retrieval
- Realm access isolation

MRE version upgrades must run these tests.

---

# 98. API Anti-Patterns

## Anti-Pattern 1 — Generic CRUD Everywhere

Avoid:

```text
PATCH /entity/{id}
```

for domain transitions with important meaning.

---

## Anti-Pattern 2 — Raw Database API

Never expose:

```text
/query?filter={$and:[...]}
```

---

## Anti-Pattern 3 — UI-Owned Business Logic

The API must expose calculated business results rather than require the frontend to reproduce formulas.

---

## Anti-Pattern 4 — Derived Value Update

Never expose:

```text
PATCH /metrics/LTV
```

---

## Anti-Pattern 5 — Direct AI Write

Never expose an AI path that bypasses canonical commands.

---

## Anti-Pattern 6 — Direct MRE DB Write

All MRE mutations use supported adapter/API paths.

---

## Anti-Pattern 7 — Hidden Cross-Domain Mutation

A Tax command must not silently rewrite Financial Ledger data.

---

# 99. Initial MVP API Surface

The MVP should prioritize:

### Integration

- MRE Realm
- PropertyReference
- Party mapping
- RentalContractReference
- rent reads

### Financial

- FinancialAccount
- Bank import
- Transaction
- TransactionSplit
- confirmation
- correction
- rent reconciliation

### Acquisition

- Acquisition
- Acquisition Costs
- Ownership
- Land/Building Allocation

### Financing

- Loan
- Loan Terms
- Loan Allocation
- Loan Schedule
- payment reconciliation

### German Property

- WEG
- WEG Membership
- Economic Plan
- Annual Statement
- Cost Lines

### Tax

- Tax Classification
- Tax Rule reads
- Depreciation

### Investment

- Market Valuation
- metrics
- metric snapshots

### Reporting

- Property Dashboard
- annual tax package

---

# 100. Deferred API Surface

Initially defer:

- Portfolio APIs
- Open Banking
- OCR
- advanced Utility Settlement
- automated Scenario engine
- AI endpoints beyond basic suggestion architecture
- mobile-specific APIs
- external third-party developer API

---

# 101. Recommended API Module Layout

Conceptually:

```text
api/
├── integration/
│   └── mre/
├── parties/
├── properties/
├── ownership/
├── acquisitions/
├── ledger/
├── financing/
├── deposits/
├── weg/
├── maintenance/
├── documents/
├── taxation/
├── depreciation/
├── investment/
├── reporting/
├── automation/
└── ai/
```

This is logical module structure, not necessarily separate services.

---

# 102. Command Naming Rule

Commands should use domain language.

Preferred:

```text
confirmTransaction()
reconcileRentPayment()
closeOwnership()
recalculateDepreciation()
```

Avoid:

```text
updateRecord()
setStatus()
saveData()
```

---

# 103. Query Naming Rule

Queries should describe user intent.

Preferred:

```text
getPropertyDashboard()
getOutstandingRentReconciliations()
getTaxYearSummary()
```

Avoid exposing persistence terminology.

---

# 104. Internal vs External APIs

Not every internal capability must be publicly exposed.

Example:

`recalculateAllDerivedMetrics()` may remain an internal service operation.

Public API should remain intentionally small.

---

# 105. API Evolution Rule

When adding a new endpoint, contributors must verify:

- Which domain owns the operation?
- Is this a query or command?
- Does it duplicate an existing capability?
- Does it expose implementation details?
- Can it violate accepted ADRs?
- Is it idempotent where necessary?
- Is audit behavior defined?
- Are MRE dependencies isolated?

---

# 106. AI Coding Agent Guidance

AI coding agents implementing APIs must:

- follow business command semantics
- avoid generic CRUD shortcuts
- preserve domain ownership
- use FinancialAccount naming
- use RentalContractReference rather than assuming MRE Lease is the full contract
- use MRE adapter interfaces
- implement reconciliation explicitly
- never create Ledger Transactions from MRE payments without provenance
- never expose editable derived metrics
- include tests for invariants
- surface ADR conflicts instead of bypassing them

---

# 107. Open API Decisions

## API-OPEN-001 — Authentication Token Sharing

How exactly should the DE API validate or reuse MRE authentication tokens?

**Direction accepted (ADR-034):** reuse MRE authentication + Realm authority. The exact token validation/propagation mechanism is an implementation spike (per TECH-ADR-005), not a new architecture decision.

---

## API-OPEN-002 — Organization Context Transport

Should Realm context be encoded primarily in:

- token claims
- header
- route
- combination

Implementation-level under ADR-034 (Realm authority reused); Realm membership must be verified server-side regardless of transport.

**Resolved at implementation level (VC-0-08):** the Realm is sent in the `organizationid` request header — the same header the MRE landlord API uses — and verified server-side against MRE on every `/api/v1` request (`mre-integration.md` §47.1). Route scoping may be added later where a resource path naturally carries the Realm.

---

## API-OPEN-003 — MRE Payment ID Limitation

How should reconciliation fingerprints be represented until MRE has stable payment IDs?

---

## API-OPEN-004 — Correction Endpoint Semantics

Should correction create:

- replacement record
- reversal + replacement
- versioned mutation

**Resolved by ADR-037:** reversal + replacement (confirmed transactions are immutable).

---

## API-OPEN-005 — Async Jobs

Large reports, imports and OCR may eventually require job APIs.

The initial MVP should avoid asynchronous infrastructure unless necessary.

---

## API-OPEN-006 — GraphQL

No need exists currently.

REST-like business APIs are preferred for the MVP.

GraphQL may be reconsidered only if composite query requirements justify it.

---

# 108. Final API Principle

The API should expose the business model the user understands.

It should not expose the database model the developer happens to use.

The correct abstraction chain is:

```text
User Intent
   ↓
Business Capability
   ↓
Domain Command / Query
   ↓
Domain Model
   ↓
Persistence / MRE Adapter
```

Never reverse this chain.

---

# Closing Statement

The API of Vermieter Cockpit DE is not intended to be a thin CRUD layer over storage.

It is the executable contract of the domain model.

Its role is to protect:

- financial truth
- domain boundaries
- historical traceability
- MRE compatibility
- human review
- reproducible calculations

The best API endpoint is not the one that exposes the most flexibility.

It is the one that makes the correct business action explicit and the incorrect state difficult or impossible to create.

> Commands express intent.  
> Queries explain state.  
> Adapters isolate external systems.  
> Reconciliation connects realities without merging them.
