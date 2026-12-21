# Property Reference API (§21–§23)

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§21](#21-mre-discovery-api) | MRE Discovery API |
| [§22](#22-property-reference-api) | Property Reference API |
| [§23](#23-link-property-command) | Link Property Command |

---

# 21. MRE Discovery API

The DE layer may expose read-only convenience endpoints backed by the MRE adapter.

Examples:

```text
GET /api/v1/mre/realms
GET /api/v1/mre/properties
GET /api/v1/mre/properties/{mrePropertyId}
GET /api/v1/mre/tenants
GET /api/v1/mre/tenants/{mreTenantId}
GET /api/v1/mre/rents/{mreTenantId}
```

These endpoints should normalize integration data rather than leak raw MRE internals unnecessarily.

**`GET /api/v1/mre/properties`: not built, decided by the owner on 2026-11-16** (on #372, question 3; Entscheidung des Projektinhabers, 2026-11-16): „**Discovery-Route `GET /api/v1/mre/properties`:** nein. Der direkte Read gleicht `GET /api/v2/realms` und bleibt im Sitzungsvertrag. Erst bei einem dritten MRE-Read im Cockpit neu bewerten.“ The cockpit's „Objekte verknüpfen“ keeps reading MRE's `GET /api/v2/properties` directly with the session's token, as it reads `GET /api/v2/realms`; the examples above stay examples.

---

# 22. Property Reference API

Because MRE owns Property, the DE API should not provide full Property CRUD.

**Route convention:** the DE-side property resource is `property-references`. All property-scoped DE subresources use `/api/v1/property-references/{propertyReferenceId}/...` (e.g. ownerships, acquisitions, transactions, loans, weg, metrics). The generic `/api/v1/properties/...` form is not used for DE resources; only the explicit MRE integration passthrough under `/api/v1/mre/properties/...` refers to raw MRE Property identity.

Instead:

```text
GET  /api/v1/property-references
GET  /api/v1/property-references/{propertyReferenceId}
POST /api/v1/property-references/link
POST /api/v1/property-references/{propertyReferenceId}/refresh
```

The property's export as one JSON document, `GET /api/v1/property-references/{propertyReferenceId}/export.json`, is §58S (VC-X-04).

---

# 23. Link Property Command

```text
POST /api/v1/property-references/link
```

Request:

```json
{
  "mreRealmId": "...",
  "mrePropertyId": "..."
}
```

Behavior:

1. validate Realm access
2. fetch MRE Property
3. prevent duplicate link
4. create DE PropertyReference
5. preserve MRE identifiers
6. optionally cache display metadata

## 23.1 Contract

- **Domain owner:** MRE Integration.
- **Authorization:** MRE identity; the caller must have access to the given `mreRealmId`; the resulting PropertyReference is scoped to that Realm.
- **Inputs:** `mreRealmId` (required), `mrePropertyId` (required).
- **Outputs:** `201 Created` with the new PropertyReference on first link; `200 OK` with the existing PropertyReference on a repeat of the same natural key (documented success repeat).
- **Response fields:** `propertyReferenceId` (the domain `id`, like `financialAccountId` and `transactionId`), `mreRealmId`, `mrePropertyId`, `externalReferenceState`, `displayName`, `cachedAddress`, `cachedSurface`, `lastRefreshedAt`, `lastObservedAt`, `createdAt`, `version`. The same shape is returned by refresh (§23.2).
- **Error codes:** `401/403` missing identity or no access to the Realm; `404` MRE Property not found for `(mreRealmId, mrePropertyId)`. There is no `409`: a repeat of the same natural key is a success, not a conflict.
- **Idempotency:** natural key `(mreRealmId, mrePropertyId)`; a repeat returns the existing PropertyReference (`200`), never a duplicate and never `409`.
- **Side effects:** creates one PropertyReference; reads MRE via the anti-corruption client (`mre-integration.md`); writes an AuditRecord. DE records remain valid if the upstream MRE Property is later deleted.
- **Implementation (VC-1-01):**
  - The Realm is taken from the `organizationid` header and verified by the access guard (§47.1 of `mre-integration.md`). A body `mreRealmId` other than the header's Realm is `403`.
  - `mrePropertyId` must match `^[0-9a-f]{24}$` and `mreRealmId` must be non-empty; otherwise `400 VALIDATION_ERROR` with `details.fields[]` (`REQUIRED` / `INVALID_FORMAT`), before MRE is called.
  - An existing link for the natural key is returned (`200`) **without** asking MRE, so a repeat stays a success after the upstream Property was deleted.
  - A new link resolves the Property via `GET /properties` in the Realm, never `GET /properties/:id` (`mre-integration.md` §21.1); unknown in the Realm → `404 NOT_FOUND`; MRE no longer grants the Realm (upstream 404 from `checkOrganization`, e.g. membership revoked after the access guard) → `403`; MRE unreachable → `503 EXTERNAL_SYSTEM_ERROR` and nothing is written (§77).
  - Cached on create: `displayName` (MRE `name`), `cachedAddress` and `cachedSurface`, with `lastRefreshedAt`; MRE `price` is never cached.
  - Concurrent links of the same natural key yield one PropertyReference (unique constraint, insert-or-return in one transaction pinned to `READ COMMITTED`, independent of the session default), with exactly one AuditRecord (`LINKED`, actor = verified MRE account email). An empty MRE `name` is cached as `null`.

---

## 23.2 Refresh Property Reference (VC-1-02)

```text
POST /api/v1/property-references/{propertyReferenceId}/refresh
```

- **Domain owner:** MRE Integration. No request body.
- **Authorization:** as §23.1; the reference must belong to the verified Realm. A reference of another Realm is `404`, the same as an unknown id, so existence does not leak across Realms.
- **Behavior:** re-reads the Property via `GET /properties` in the Realm (never `GET /properties/:id`, `mre-integration.md` §21.1):
  - **found:** `displayName`, `cachedAddress` and `cachedSurface` are replaced by MRE's values, the state becomes `ACTIVE` (also from `MISSING`), `lastRefreshedAt` is set;
  - **not listed:** the state becomes `MISSING`; cached values and `lastRefreshedAt` are kept and nothing is deleted. MRE cannot tell deletion from invisibility, so DE never sets `DELETED_UPSTREAM` from a refresh.
- **Outputs:** `200 OK` with the PropertyReference (including `version`, `lastRefreshedAt` = values last read from MRE, `lastObservedAt` = latest applied MRE lookup).
- **Error codes:** `400 VALIDATION_ERROR` for an id that is not a UUID; `401/403` as §23.1 (also when MRE no longer grants the Realm); `404` unknown reference in this Realm; `503 EXTERNAL_SYSTEM_ERROR` when MRE is unavailable. On any error nothing is changed (§77).
- **Ordering:** MRE is read outside the row lock, so refreshes can finish out of order. Each observation is stamped with the **start** of its MRE lookup (`observedAt`, taken before the request; a slow response may show an older MRE state). `lastObservedAt` records the latest applied observation, FOUND or NOT_FOUND. An observation with `observedAt <= lastObservedAt` is **stale** and discarded: nothing is written, no version bump, no AuditRecord, and the response is the current state. So an older observation never brings back old values, never moves `lastRefreshedAt` backwards and never sets `ACTIVE` over a newer `MISSING`.
- **Idempotency:** a refresh without news changes only `lastRefreshedAt` and `lastObservedAt`. `version` increases, and an AuditRecord (`REFRESHED` or `MARKED_MISSING`, with `previousVersion`/`newVersion` and the changed fields) is written, only when cached values or the state change. Concurrent refreshes serialize on the row (`SELECT … FOR UPDATE` under READ COMMITTED).
- **Representation:** `cachedSurface` is a decimal string (e.g. `"64.5"`), never a JSON number. MRE stores surface as a JS number; DE takes its shortest decimal text exactly and leaves out negative, non-finite or exponent values.

---

## 23.3 Read and list PropertyReferences (VC-X-25, implemented; issue #160)

The reads of §22's route list, so a client finds its objects again after a reload.

```text
GET /api/v1/property-references[?externalReferenceState=&page=&pageSize=]
GET /api/v1/property-references/{propertyReferenceId}
```

- **Authorization:** as §23.1, the caller's Realm only. Another Realm's or an unknown id → `404` (existence is never revealed); an id that is not a UUID → `400`.
- **No MRE call:** both reads answer from DE's own row, the cached, non-authoritative display data with `lastRefreshedAt` and `lastObservedAt`. A client that wants current values calls `refresh` (§23.2). A test asserts that the fake MRE's call count is unchanged by either read.
- **Single read:** the response of §23.1 (`propertyReferenceId`, `mreRealmId`, `mrePropertyId`, `externalReferenceState`, `displayName`, `cachedAddress`, `cachedSurface`, `lastRefreshedAt`, `lastObservedAt`, `createdAt`, `version`), with `ETag: "<version>"` (§16.1).
- **List:** `{ items, page, pageSize, total }`, as §41.1.
  - `page` ≥ 1 (default 1), `pageSize` 1–200 (default 50);
  - optional filter `externalReferenceState` (comma-separated, data-model's states: `ACTIVE`, `MISSING`, `DELETED_UPSTREAM`, `UNRESOLVED`); unknown values → `400`;
  - order: `displayName` case-insensitive ascending (`lower(display_name)`, as the Party list §19) with `null` last, then `createdAt`, then id, so pages are stable. Beyond case, the database collation decides (accented letters such as `Ä`);
  - count and page in one snapshot;
  - unknown parameters, an unknown filter value or a `page`/`pageSize` out of range → `400 VALIDATION_ERROR` with `details.fields[]` (as §29.2);
  - items as the single read, without `ETag`.
- **Tests (implementation):** more than one page; an unknown parameter (`?externalReferenceStates=ACTIVE`) → `400`; mixed-case `displayName`s sort case-insensitively; another Realm's id → `404`; the fake MRE's call count is unchanged.
