# WEG: owners' associations, annual statements, special assessments

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§49](#49-weg-api) | WEG API |
| [§50](#50-weg-annual-statement-jahresabrechnung-vc-6-03-implemented-migration-0042) | WEG Annual Statement (Jahresabrechnung) (VC-6-03, implemented: migration 0042) |
| [§51](#51-weg-statement-ledger-effects-vc-6-04-implemented-migration-0043) | WEG Statement Ledger Effects (VC-6-04, implemented: migration 0043) |
| [§51A](#51a-weg-special-assessment-sonderumlage-vc-6-05-implemented-migration-0044) | WEG Special Assessment (Sonderumlage) (VC-6-05, implemented: migration 0044) |
| [§51A, amendment of 2026-12-24](#amendment-of-2026-12-24-the-cockpits-area-weg-vc-x-127-decided-no-migration) | The cockpit's area „WEG“ (VC-X-127, decided) |

---

# 49. WEG API

Decisions P6-D1…D9 of `docs/development/phase-6-plan.md` (ADR-017, ADR-018, BR-WEG-001…010, `docs/germany/weg.md` v0.2). A `Weg` is the landlord-side record of one Wohnungseigentümergemeinschaft (GdWE). A `WegMembership` places one unit (a PropertyReference) in a WEG for a period, with its Miteigentumsanteil. DE records what the owner receives from the Verwalter; it never runs a WEG's books (§0 of the plan). There is no MRE counterpart and no MRE call anywhere in §49 (BR-WEG-001, P6-D9).

### Routes (Phase 6)

```text
POST /api/v1/wegs                                                  (VC-6-01, §49.1)
GET  /api/v1/wegs                                                  (VC-6-01, §49.1)
GET  /api/v1/wegs/{wegId}                                          (VC-6-01, §49.1)
POST /api/v1/wegs/{wegId}/amend                                    (VC-6-01, §49.1)
POST /api/v1/wegs/{wegId}/void                                     (VC-6-01, §49.1)
POST /api/v1/wegs/{wegId}/memberships                              (VC-6-01, §49.2)
GET  /api/v1/wegs/{wegId}/memberships                              (VC-6-01, §49.2)
GET  /api/v1/weg-memberships/{membershipId}                        (VC-6-01, §49.2)
POST /api/v1/weg-memberships/{membershipId}/amend                  (VC-6-01, §49.2)
POST /api/v1/weg-memberships/{membershipId}/end                    (VC-6-01, §49.2; MEMBERSHIP_HAS_SPLITS VC-6-02)
POST /api/v1/weg-memberships/{membershipId}/void                   (VC-6-01, §49.2; MEMBERSHIP_HAS_SPLITS VC-6-02)
GET  /api/v1/property-references/{propertyReferenceId}/weg-memberships   (VC-6-01, §49.2)
PUT  /api/v1/transactions/{id}/splits                              (WEG split rule: VC-6-02, §49.3; also correct)
POST /api/v1/weg-memberships/{membershipId}/economic-plans         (VC-6-02, §49.5)
GET  /api/v1/weg-memberships/{membershipId}/economic-plans         (VC-6-02, §49.5)
GET  /api/v1/weg-economic-plans/{planId}                           (VC-6-02, §49.5)
POST /api/v1/weg-economic-plans/{planId}/void                      (VC-6-02, §49.5)
GET  /api/v1/transactions/{transactionId}/hausgeld-proposal        (VC-6-02, §49.6)
```

The Jahresabrechnung gets its routes with VC-6-03 (§50), its ledger effects with VC-6-04 (§51), the Sonderumlage with VC-6-05 (§51A). The earlier route list (`/weg-associations`, `GET /property-references/{id}/weg`) is superseded: the resource is `wegs`, as backlog §3e names it, and a unit's WEG is read through its memberships, because it can change over time.

## 49.1 WEG: create, read, list, amend, void (VC-6-01, implemented: migration 0040)

- **Domain owner:** WEG. **Authorization:** as §19.1. The WEG and its administrator Party belong to the caller's Realm. Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`).
- **Status (P6-D1):** `ACTIVE` → `VOID` (final).
- **Response:**
  - `wegId`, `mreRealmId`, `status`;
  - `displayName`;
  - `administratorPartyId` (the Verwalter as a Party of Phase 2, or `null`);
  - `financialYearStartMonth` (1–12);
  - `notes`;
  - `voidedAt`, `voidReason` (`null` unless `VOID`);
  - `createdAt`, `version`.
  - Single-WEG responses carry `ETag: "<version>"` (§16.1).

### `POST /api/v1/wegs`

- **Body** (strict; unknown keys `400`):
  - `displayName` (required, trimmed, 1–200), e.g. the WEG's street address as the Verwalter names it;
  - `administratorPartyId` (UUID, optional);
  - `financialYearStartMonth` (integer 1–12, optional, default `1`). The real statements of #93's owner run on the calendar year; a different Wirtschaftsjahr is allowed (data-model §27);
  - `notes` (optional, trimmed, ≤ 2000).
  - Data-model §27's `address`, `administratorContractDocumentId` and `externalReferences` are not accepted. The unit's address lives in MRE behind the PropertyReference; documents do not exist yet (`documentId`-like keys are `400 NOT_SUPPORTED`, as §33.2); a WEG has no external system id.
- **Order of checks:**
  1. `400`;
  2. the administrator: unknown or foreign → `404` (`details.partyId`); `INACTIVE` → `409 CONFLICT` with `reason = "PARTY_INACTIVE"` (as §20.1: no new reference to an inactive Party, P2-D1). The Party is read `FOR SHARE`, so a concurrent `deactivate` comes first or waits.
- **Success:** `201` with the WEG (`status = ACTIVE`, `version = 1`); AuditRecord `CREATED` with the fields.
- **No uniqueness on `displayName`:** two WEGs may share a name (two owners' records of buildings with the same name are rare, but a uniqueness rule on free text would refuse a legitimate record). The idempotency key prevents a retried duplicate.
- **Idempotency (§15):** `Idempotency-Key` with scope `weg.create`, fingerprint of the normalized body. A replay answers `201` with the recorded body and `Idempotent-Replayed: true`; the same key with another payload is `409`. Clients should always send one: without a key a retry creates a second WEG.

### `POST /api/v1/wegs/{wegId}/amend`

- **Body:** the fields to change, at least one; `null` clears an optional field. Amendable: `displayName` (not `null`), `administratorPartyId`, `financialYearStartMonth` (not `null`), `notes`.
- **`financialYearStartMonth`** is amendable only while the WEG has no Wirtschaftsplan or Jahresabrechnung (they are filed by financial year). Those come with VC-6-02 and VC-6-03, which add the refusal `409 CONFLICT` with `reason = "WEG_HAS_YEARS"`; in VC-6-01 it is always amendable. A Sonderumlage is filed by its resolution date and does not hold it (§51A, refined with VC-6-05's spec).
- **Order of checks:**
  1. `400`;
  2. unknown or foreign → `404`;
  3. `VOID` → `409 CONFLICT` with `reason = "WEG_NOT_ACTIVE"` and `details.status`;
  4. a newly named administrator: as on create (`404`, `PARTY_INACTIVE`). Keeping an administrator who became inactive later is allowed (as Ownerships keep an inactive owner);
  5. values equal to the current ones → `200` no-op without a new version or AuditRecord, answered regardless of `If-Match`;
  6. `If-Match` → `412`.
- **Success:** `200` with the WEG (`version` + 1); AuditRecord `AMENDED` with each changed field's old and new value.

### `POST /api/v1/wegs/{wegId}/void`

- **Body:** `{ "reason": "..." }` (required, trimmed, 1–500): a recording error.
- **Order of checks:** `400` → `404` → `VOID` → `200` no-op keeping the first reason and time, answered regardless of `If-Match` → a membership that is not `VOID` → `409 CONFLICT` with `reason = "WEG_HAS_MEMBERSHIPS"` and `details.membershipIds` (P6-D1; VC-6-02, VC-6-03 and VC-6-05 add plans, statements and assessments to the same rule, which all hang off a membership) → `If-Match` → `412`.
- **Success:** `200` with the WEG (`status = VOID`, `voidedAt`, `voidReason`, `version` + 1); AuditRecord `VOIDED` with the reason. An ended WEG relationship (the unit was sold) is an ended membership, not a void.

### Reads

- `GET /wegs/{wegId}`: one WEG with `ETag`.
- `GET /wegs`: `{ items, page, pageSize, total }` (§11), ordered by `displayName`, then `wegId`; count and page in one snapshot.
  - Filters, optional and combined with AND: `status` (a comma-separated list), `administratorPartyId`, `propertyReferenceId` (WEGs with a membership of that unit, any status and period).
  - `page` from 1, `pageSize` 1–200 (default 50); unknown parameters are `400`. An unknown or foreign filter id is an empty page, not `404` (§30.1).

## 49.2 WEG membership (VC-6-01, implemented: migration 0040)

- **Domain owner:** WEG. **Authorization:** as §49.1; the membership, its WEG and its PropertyReference belong to the caller's Realm (composite foreign keys).
- **A membership is a period** (as an Ownership, §26.1): `validFrom` and an optional `validUntil`, both **inclusive** business dates (`YYYY-MM-DD`). `wegId`, `propertyReferenceId`, `miteigentumsanteil` and `validFrom` never change. A wrongly recorded membership is voided and recorded again.
- **Status:** `ACTIVE` | `VOID` (final). Only `ACTIVE` memberships count anywhere (the overlap rule, `asOf`, and from VC-6-02 the split rule of P6-D2).
- **Miteigentumsanteil (P6-D1):** a string `"n/d"`, numerator and denominator each a decimal with up to **3 decimal places** and at most 9 integer digits (`^\d{1,9}(\.\d{1,3})?$`), with `0 < n ≤ d`.
  - The real statements of #93's owner print the MEA with three decimals over a base of `10.000,000`, so an integer fraction (as Ownership's `"n/d"` with `d ≤ 10000`, P2-D3) cannot hold it. Input uses a decimal point, never a thousands separator (`"125.5/10000"`, not `"125,500/10.000,000"`).
  - It is stored and returned as printed, **not reduced**: the statements compute each unit's share from the printed MEA and base, so they stay comparable line by line. Trailing zeros are dropped (`"125.500/10000.000"` → `"125.5/10000"`); fingerprints compare that form. Where a share is computed (VC-6-03), it is the exact rational `n/d`, never a rounded percentage.
  - It is distinct from the Ownership share (data-model §28): the MEA divides the WEG's costs among units; the Ownership share divides one unit among owners.
  - There is no Σ rule: DE knows only the owner's own units, never the whole WEG.
- **One WEG per unit at a time (P6-D1):** a PropertyReference has at most one `ACTIVE` membership valid on any day, in any WEG of the Realm. Otherwise `409 CONFLICT` with `reason = "OVERLAPPING_WEG_MEMBERSHIP"` and `details.membershipId` (the membership it overlaps) and `details.wegId`.
- **Response:** `membershipId`, `mreRealmId`, `wegId`, `propertyReferenceId`, `miteigentumsanteil`, `validFrom`, `validUntil` (or `null`), `status`, `voidedAt`, `voidReason`, `sourceReferences`, `notes`, `createdAt`, `version`. Single-membership responses carry `ETag: "<version>"`.

### `POST /api/v1/wegs/{wegId}/memberships`

- **Body** (strict; unknown keys `400`):
  - `propertyReferenceId` (UUID, required);
  - `miteigentumsanteil` (required; not of the form → `INVALID_FORMAT`, `n = 0` → `NOT_POSITIVE`, `n > d` → `OUT_OF_RANGE`);
  - `validFrom` (required), `validUntil` (optional, `≥ validFrom`, else `400` `field = validUntil`, `BEFORE_VALID_FROM`);
  - `sourceReferences` (optional; up to 10 strings of 1–500, e.g. "Teilungserklärung, Einheit Nr. 4"), `notes` (optional, ≤ 2000). Both trimmed, empty → absent.
  - Data-model §28's `allocationUnit` and `sourceDocumentId` are not accepted: the allocation key is printed per cost line and stored there (P6-D5); documents do not exist yet (`400 NOT_SUPPORTED`).
- **Order of checks:**
  1. `400`;
  2. the WEG: unknown or foreign → `404`; `VOID` → `409 CONFLICT` with `reason = "WEG_NOT_ACTIVE"`;
  3. the PropertyReference: unknown or foreign → `404` (`details.propertyReferenceId`);
  4. the overlap → `409 OVERLAPPING_WEG_MEMBERSHIP`.
- **Success:** `201` with the membership (`status = ACTIVE`, `version = 1`); AuditRecord `CREATED` on the membership with the MEA and dates, and `MEMBERSHIP_ADDED` on the WEG with the membership id.
- **Idempotency (§15):** `Idempotency-Key` with scope `weg-membership.create`, fingerprint of the normalized body including `wegId`. Replay `201` with `Idempotent-Replayed: true`; the same key with another payload is `409`. Without a key a repeated create is refused as `OVERLAPPING_WEG_MEMBERSHIP`, never a duplicate.

### `POST /api/v1/weg-memberships/{membershipId}/amend`

- **Body:** at least one of `sourceReferences`, `notes`; `null` clears. Any other field is `400` with code `NOT_AMENDABLE`: the MEA, the unit, the WEG and `validFrom` are fixed; `validUntil` changes only through `end`.
- **Order of checks:** `400` → `404` → `VOID` → `409 CONFLICT` with `reason = "MEMBERSHIP_NOT_ACTIVE"` → no-op (`200`, regardless of `If-Match`) → `If-Match` → `412`.
- **Success:** `200` (`version` + 1); AuditRecord `AMENDED`.

### `POST /api/v1/weg-memberships/{membershipId}/end`

- **Body:** `{ "validUntil": "YYYY-MM-DD" }`: the unit leaves the WEG (sale, a change of the Teilungserklärung). History before it stays as it was.
- **Refusals**, as §26.1's close: `VOID` → `409 MEMBERSHIP_NOT_ACTIVE`; `validUntil < validFrom` → `422 INVALID_MEMBERSHIP` with `details.reason = "STARTS_AFTER_END"`; the membership already ends **before** the given day → `422 INVALID_MEMBERSHIP` with `details.reason = "ALREADY_ENDED"` (an end never extends a period).
- A planned later end is shortened; the same `validUntil` again is a `200` no-op. Shortening never creates an overlap.
- From VC-6-02, an end that would leave a WEG split of the unit after the new `validUntil` is `409 CONFLICT` with `reason = "MEMBERSHIP_HAS_SPLITS"` and `details.transactionIds` (P6-D2).
- **Success:** `200` (`version` + 1); AuditRecord `ENDED` with the old and new `validUntil`. `If-Match` as §16.1; a no-op answers regardless of the version.

### `POST /api/v1/weg-memberships/{membershipId}/void`

- **Body:** `{ "reason": "..." }` (required, trimmed, 1–500).
- Voiding a `VOID` membership is a `200` no-op keeping the first reason and time. From VC-6-02, a membership covering a WEG split is `409 MEMBERSHIP_HAS_SPLITS`; VC-6-02, VC-6-03 and VC-6-05 add its plans, statements and assessments to that rule.
- **Success:** `200` (`status = VOID`, `voidedAt`, `voidReason`, `version` + 1); AuditRecord `VOIDED`. The correct membership is then created with the original dates.

### Reads

- `GET /weg-memberships/{membershipId}`: one membership with `ETag`.
- `GET /wegs/{wegId}/memberships`: the WEG's memberships, `VOID` included (marked by `status`), `{ items, page, pageSize, total }`, ordered by `validFrom`, then `createdAt`, then `membershipId`. Filters: `status`, `propertyReferenceId`. An unknown or foreign WEG is `404`.
- `GET /property-references/{propertyReferenceId}/weg-memberships`:
  - with `?asOf=YYYY-MM-DD`: `{ propertyReferenceId, asOf, membership }`, the one `ACTIVE` membership valid that day, or `membership: null`. Not paged; this is the lookup VC-6-02 uses for a split's booking date;
  - without `asOf`: the unit's history across WEGs, paged and ordered as above.
  - An unknown or foreign PropertyReference is `404`; unknown parameters and a malformed `asOf` are `400`.

### In the database (VC-6-01, migration 0040)

- **`weg`:**
  - `id uuid`, `mre_realm_id text`, `status text` in (`ACTIVE`, `VOID`);
  - `display_name text` (1–200), `administrator_party_id uuid` with a composite foreign key `(administrator_party_id, mre_realm_id)` to `party`;
  - `financial_year_start_month smallint` (1–12), `notes text` (≤ 2000);
  - `voided_at`, `voided_by`, `void_reason` (1–500): set exactly with `VOID` (CHECK);
  - `created_at`, `created_by`, `version`.
- **`weg_membership`:**
  - `id uuid`, `mre_realm_id text`, `weg_id uuid` and `property_reference_id uuid`, each with a composite foreign key with `mre_realm_id`;
  - `mea_numerator numeric(12,3)` and `mea_denominator numeric(12,3)` with `0 < mea_numerator ≤ mea_denominator` and `mea_denominator < 1e9` (CHECK);
  - `valid_from date`, `valid_until date` (`≥ valid_from`);
  - `status text` in (`ACTIVE`, `VOID`); `voided_at`, `voided_by`, `void_reason` exactly with `VOID`;
  - `source_references text[]` (≤ 10, each 1–500), `notes`, `created_at`, `created_by`, `version`.
- **`weg_membership_invariants`** (after insert or update, as `ownership_invariants` of 0019; no exclusion constraint, which would need the `btree_gist` extension the schema does not have):
  - it first writes the PropertyReference row (`UPDATE property_reference SET version = version`). Under READ COMMITTED a second writer of the same unit waits there and then sees the first writer's row; under REPEATABLE READ it fails to serialise (`40001`);
  - an `ACTIVE` row overlapping another `ACTIVE` row of the same `property_reference_id` (`daterange(valid_from, valid_until, '[]') && …`, any WEG) raises `OVERLAPPING_WEG_MEMBERSHIP`;
  - a new or changed `ACTIVE` row writes its WEG (a no-op, `UPDATE weg SET version = version`), which must be `ACTIVE` (`WEG_NOT_ACTIVE`). A write, not `FOR SHARE`: a row that a committed transaction only locked lets a REPEATABLE READ void through, whose guard would then read its old snapshot and miss the membership.
- **`weg_membership_frozen`** (before update): Realm, WEG, unit, MEA, `valid_from` and the creation fields are fixed; `valid_until` is only set or moved **earlier**; `VOID` is final; a change of a `VOID` row other than P3-D8's no-op is refused; every change sets `version` + 1. Only inserted `ACTIVE` with `version = 1`; never deleted.
- **`weg_frozen`** (before update): Realm and creation fields are fixed; P3-D8's no-op write (`NEW IS NOT DISTINCT FROM OLD`, the membership writers' `UPDATE weg SET version = version`) passes on any row, before the status check, as in 0037's `security_deposit_frozen`, so a membership create on a `VOID` WEG answers `WEG_NOT_ACTIVE`, not the frozen guard's error; every other change only while `ACTIVE`, each with `version` + 1; `ACTIVE` → `VOID` with an `ACTIVE` membership left → `WEG_HAS_MEMBERSHIPS`. Never deleted. Schema test: the no-op on a `VOID` WEG passes, and a raw membership insert into it fails with `WEG_NOT_ACTIVE`.
- **Lock order (P6-D9):** a membership write locks the PropertyReference (the no-op write), then the WEG (the no-op write), then its own row. A WEG void locks the WEG `FOR UPDATE` and then reads its memberships. A void and a membership create of one WEG therefore serialise on the WEG row: under RC the create that waited sees `VOID` and the void that waited sees the new membership; under RR the later one fails to serialise (`40001`).
- Not in the database: the order of checks, the no-ops, the reads.

### Concurrency (RC and RR, each with a counter-check)

- **Two memberships of one unit in two WEGs, overlapping:** they serialise on the PropertyReference; the second answers `OVERLAPPING_WEG_MEMBERSHIP` under RC and fails with `40001` under RR. Counter-check: the PropertyReference write removed from the trigger lets both commit.
- **WEG void against a membership create:** in both orders, either the create sees `WEG_NOT_ACTIVE` or the void sees `WEG_HAS_MEMBERSHIPS` (RC), or the later one fails to serialise (RR); never a `VOID` WEG with an `ACTIVE` membership. Counter-check: the WEG write replaced by `FOR SHARE` lets an RR void through.
- **End against void of one membership:** they serialise on the membership row; the one that waited sees the other's result (`412` with `If-Match`, or `MEMBERSHIP_NOT_ACTIVE`).

### Tests (VC-6-01)

- **Domain:** the MEA format (three decimals, trailing zeros dropped, `0`, `n > d`, more than three decimals, a comma); the period rules; the amend, end and void no-ops.
- **Repository:** Realm isolation (a foreign WEG, unit or administrator is `404`); `PARTY_INACTIVE`; `WEG_NOT_ACTIVE`; the overlap within one WEG and across two, and a new membership the day after an end; `WEG_HAS_MEMBERSHIPS`, and void after the membership is voided; `412`; every AuditRecord.
- **Schema past the repository**, each with a counter-check: every CHECK; the frozen fields; `valid_until` moved later or cleared; `VOID` final; `DELETE`; the overlap trigger; the WEG void guard; `down`.
- **Concurrency** as above, under RC and RR.
- **API:** every `400` code above; the error mapping; idempotent replays; the no-ops; the list filters and order; the `asOf` lookup with and without a membership; Realm isolation end to end on every §49 route.


## 49.3 WEG splits name their unit (VC-6-02, implemented: migration 0041)

Decision P6-D2. A Hausgeld or Rücklage debit is split as any Transaction (§33.2); a WEG split additionally names its unit, and the unit's membership on the booking date names the WEG. There is no `wegId` on a split (§33.2 keeps its `NOT_SUPPORTED` for good).

- **The WEG categories:** `WEG_RECOVERABLE`, `WEG_NON_RECOVERABLE`, `WEG_RESERVE_CONTRIBUTION` (0008), and `WEG_SPECIAL_ASSESSMENT` from VC-6-05.
- **Rule for a split in a WEG category** (`PUT …/splits` and `correct`'s replacement, §35.2):
  - it needs a `propertyReferenceId`, else `422 NO_WEG_MEMBERSHIP` with `details.position` and `details.reason = "NO_UNIT"`;
  - the unit has an `ACTIVE` membership valid on the Transaction's `bookingDate`, else `422 NO_WEG_MEMBERSHIP` with `details.position`, `details.propertyReferenceId`, `details.bookingDate` and `details.reason = "NO_MEMBERSHIP"`;
  - the first such split in position order answers.
  - A WEG split with `securityDepositId` is already `400 NOT_ALLOWED_WITH_SECURITY_DEPOSIT` (§47.2); with `loanId` it is refused by §41.5's category rule. Nothing changes there.
- **Order of checks:** after §47.2's, as step 5: `NO_UNIT`, then `NO_MEMBERSHIP`, each for the first split in position order.
- **A reversal is exempt** (§35.3): it mirrors its original's splits, which may predate Phase 6 and name no unit, and it never counts. A **replacement** follows the rule, whether its splits are copied from the original or given in the request: a copied pre-Phase-6 split without a unit is refused, and the client sends the replacement's splits.
- **Splits written before VC-6-02** stay as they are (confirmed splits are frozen, ADR-037). The migration does not touch them. The PR of VC-6-02 gives the query that counts them (WEG categories, `property_reference_id IS NULL`, not a reversal), so the user can see how many of their own there are; they count for no membership.
- **Membership end and void (lifting §49.2's note):**
  - an end whose new `validUntil` leaves a WEG split of the unit with a later booking date inside the old period → `409 CONFLICT` with `reason = "MEMBERSHIP_HAS_SPLITS"` and `details.transactionIds`;
  - a void of a membership whose period holds a WEG split of the unit → the same;
  - every split counts here, on a Transaction of any status, a reversal included: each one was written under this membership.
- **Lock order (P6-D9, revised):** Transaction → PropertyReference. A split write with a WEG category writes the unit's PropertyReference row after the Transaction's lock (a no-op, as the membership writers do, §49.2), then reads the memberships. Membership end and void already write it first. So a split write and an end or void of the unit's membership serialise on the unit: under RC the later one sees the other (`NO_WEG_MEMBERSHIP` or `MEMBERSHIP_HAS_SPLITS`), under RR it fails to serialise. Plan P6-D2 named `FOR SHARE` on the membership rows; a share lock lets a REPEATABLE READ end through once the split's transaction committed (the lesson of §49.2), so the write replaces it. No path locks a PropertyReference before a Transaction.
- **In the database (migration 0041):**
  - `transaction_split_weg` (before insert on `transaction_split`, after the existing split guards): for a WEG category on a Transaction that is not a reversal, the unit is set, the PropertyReference row is written (no-op), and an `ACTIVE` membership covers the booking date (`(NO_WEG_MEMBERSHIP)`);
  - `ledger_transaction_weg_booking_date` (before update of `booking_date` on `ledger_transaction`, as 0029's Loan guard): the WEG splits a Transaction keeps (an `amend` of an unconfirmed Transaction keeps them unless its amount changes) need their unit's `ACTIVE` membership on the new date (`(NO_WEG_MEMBERSHIP)`); each unit is written first, in id order. The repository's `amend` answers the same `422 NO_WEG_MEMBERSHIP` (review on #147);
  - `weg_membership_splits` (before update of `valid_until` or `status` on `weg_membership`): **first** writes the unit's PropertyReference row (a no-op, `UPDATE property_reference SET version = version WHERE id = NEW.property_reference_id`), **then** checks that the end or void leaves no WEG split of the unit outside the remaining period (`(MEMBERSHIP_HAS_SPLITS)`). The write must come first: 0040's PropertyReference write runs in the AFTER trigger, so a BEFORE check without it would read before waiting on a concurrent split writer and, under READ COMMITTED, miss its split (review on #146). Schema test under RC with raw SQL (a split in flight, then the end), counter-check: this write removed;
  - the same write also precedes `transaction_split_weg`'s membership check (above), so both sides serialise on the unit before they read.

## 49.4 The category type `WEG_FUNDS` (VC-6-02, implemented: migration 0041)

Decision P6-D3 (BFH IX R 19/24, `docs/germany/weg.md` §5.2–§5.3).

- **Migration 0041:**
  - `WEG_FUNDS` joins the `category_type` CHECK of `financial_category` (0008) and `CATEGORY_TYPES` (`domains/ledger/financial-category.ts`);
  - `WEG_RESERVE_CONTRIBUTION` moves from `OPERATING_EXPENSE` to `WEG_FUNDS`. VC-6-05 seeds `WEG_SPECIAL_ASSESSMENT` with the same type;
  - `down` moves it back and restores the CHECK.
- **Retroactive on purpose:** the type belongs to the category, so every split of `WEG_RESERVE_CONTRIBUTION`, confirmed ones included, reads as `WEG_FUNDS` from the migration on. Today only `GET /financial-categories` (§36) returns `categoryType`, and no read filters by it, so no figure changes. The count of affected splits is part of the query above.
- `GET /financial-categories` lists the new type like any other.

## 49.5 The Wirtschaftsplan (VC-6-02, implemented: migration 0041)

Decision P6-D4, shaped by the real Einzelwirtschaftsplan of #93's owner (structure only):
- the plan's cost lines come in two groups as the Verwalter prints them, "Betriebskosten (auf Mieter umlegbar nach BetrKV)" and "Sonstige Kosten (nicht auf Mieter umlegbar)", each line with an allocation key as printed (`Miteigentumsanteile`, `Einheit`, a consumption key such as cold water), the WEG total and the unit's share;
- an income line ("Einnahmen Voranschlag") and a separate section for the reserve advance;
- the resolution sets the **monthly** Hausgeld and Rücklage **from a date within the year** ("ab 1.3."), with the previous amounts until then.

So a plan is filed per membership and financial year, carries the monthly amounts and the date they apply from, and derives the recoverable part of the Hausgeld from the two groups.

- **Domain owner:** WEG. **Authorization:** as §49.2.
- **Status:** `ACTIVE` → `VOID` (final). A wrong plan is voided and entered again; a later resolution with new amounts is a new plan with a later `effectiveFrom`. There is no amend.
- **Fields:**
  - `membershipId`; `financialYear` (integer, the Wirtschaftsjahr that starts in that calendar year at the WEG's `financialYearStartMonth`);
  - `effectiveFrom` (business date): the first day the monthly amounts apply; inside the financial year and inside the membership's period;
  - `resolutionDate` (business date, optional): the date of the Vorschussbeschluss, which makes the advances owed (§ 28 Abs. 1 WEG);
  - `monthlyHausgeld` and `monthlyReserveContribution` (Money ≥ 0, EUR, at least one > 0): the amounts of the resolution;
  - `recoverableCosts` and `nonRecoverableCosts` (Money ≥ 0): the unit's annual share of each group's subtotal, as printed; `income` (Money ≥ 0, optional): the unit's share of the income line; `annualReserveContribution` (Money ≥ 0, optional): the unit's share of the reserve section;
  - `costLines` (optional, up to 100): `{ position, description (1–200), allocationKey (1–100, as printed), totalAmount, unitShare (Money ≥ 0), group: RECOVERABLE | NON_RECOVERABLE }`, kept as the source structure (BR-WEG-006);
  - `sourceReferences`, `notes` as §49.2.
- **Derived monthly components** (in every response):
  - `recoverable` = `monthlyHausgeld` × `recoverableCosts` / (`recoverableCosts` + `nonRecoverableCosts`), rounded half-up to the cent; `nonRecoverable` = `monthlyHausgeld` − `recoverable`; `reserve` = `monthlyReserveContribution`;
  - both group totals 0 with a Hausgeld > 0: everything is `nonRecoverable` and the flag `NO_COST_GROUPS` is set (nothing is claimed recoverable that the plan does not show);
  - the income line does not enter the ratio: the Verwalter's statements net it against the total, not against a group.
- **Flags** (a list, never a refusal; the printed plan wins, BR-WEG-006):
  - `LINES_DIFFER_FROM_GROUPS` with `details.group`, `details.lines` and `details.printed`: the cost lines of a group do not sum to its subtotal;
  - `HAUSGELD_DIFFERS_FROM_PLAN` with `details.annual` and `details.planned`: 12 × `monthlyHausgeld` differs from `recoverableCosts` + `nonRecoverableCosts` − `income` by more than 12 cents (the Verwalter rounds the monthly amount);
  - `RESERVE_DIFFERS_FROM_PLAN`: the same for the reserve, when `annualReserveContribution` is given;
  - `NO_COST_GROUPS` (above).

### Routes

```text
POST /api/v1/weg-memberships/{membershipId}/economic-plans
GET  /api/v1/weg-memberships/{membershipId}/economic-plans
GET  /api/v1/weg-economic-plans/{planId}
POST /api/v1/weg-economic-plans/{planId}/void
GET  /api/v1/transactions/{transactionId}/hausgeld-proposal        (§49.6)
```

### `POST /api/v1/weg-memberships/{membershipId}/economic-plans`

- **Body** (strict): the fields above; Money as §31 with at most two decimals; `costLines[].position` unique (`400 DUPLICATE`).
- **Order of checks:**
  1. `400`, `effectiveFrom` outside the financial year among them (`OUT_OF_RANGE` at `effectiveFrom`);
  2. the membership: unknown or foreign → `404`; `VOID` → `409 MEMBERSHIP_NOT_ACTIVE`;
  3. `effectiveFrom` outside the membership's period → `422 PLAN_OUTSIDE_MEMBERSHIP` with `details.validFrom`, `details.validUntil`;
  4. an `ACTIVE` plan of the membership with the same `effectiveFrom` → `409 CONFLICT` with `reason = "PLAN_EXISTS"` and `details.economicPlanId`.
- **Success:** `201` with the plan (`version = 1`) and its derived components and flags; AuditRecord `CREATED`, and `ECONOMIC_PLAN_ADDED` on the membership.
- **Idempotency:** scope `weg-economic-plan.create`, as §49.2.
- **Locks:** the PropertyReference (no-op write), then the WEG (no-op write, reading the start month under that lock), then the membership `FOR UPDATE`, then the insert. The WEG write serialises a plan create with an amend of `financialYearStartMonth` (`WEG_HAS_YEARS`): under RC the later one sees the other (`OUT_OF_RANGE` at `effectiveFrom`, or `WEG_HAS_YEARS`), under RR it fails to serialise (review on #147). A membership end or void writes the same rows first, so it either sees the plan (`MEMBERSHIP_HAS_PLANS`, below) or the create sees the end (`PLAN_OUTSIDE_MEMBERSHIP`) or the void (`MEMBERSHIP_NOT_ACTIVE`).

### Void and reads

- `POST /weg-economic-plans/{planId}/void` with `{ "reason" }`: as §49.2's void; a no-op once `VOID`. A plan is never referenced by a write (the proposal is a read), so there is no further guard.
- `GET /weg-economic-plans/{planId}` with `ETag`; `GET /weg-memberships/{id}/economic-plans` (paged, `VOID` included, ordered by `effectiveFrom`, then `createdAt`, then id; filter `status`, `financialYear`).

### Rules this adds elsewhere

- **Membership end and void (§49.2):** an end before an `ACTIVE` plan's `effectiveFrom`, or a void with an `ACTIVE` plan → `409 CONFLICT` with `reason = "MEMBERSHIP_HAS_PLANS"` and `details.economicPlanIds`. Checked after `MEMBERSHIP_HAS_SPLITS`.
- **WEG amend (§49.1):** `financialYearStartMonth` while a membership of the WEG has an `ACTIVE` plan → `409 CONFLICT` with `reason = "WEG_HAS_YEARS"`.

### In the database (migration 0041)

- `weg_economic_plan`: the fields above (Money as `numeric` with scale ≤ 2 and `currency = 'EUR'`), the membership by composite foreign key, `status`, the void fields, `version`; `cost_lines jsonb` (an array; its shape is the API's, checked there); CHECKs for amounts ≥ 0 and at least one monthly amount > 0; a partial unique index `(membership_id, effective_from) WHERE status = 'ACTIVE'`.
- `weg_economic_plan_frozen`: nothing changes but `ACTIVE` → `VOID` with its fields and `version` + 1; no delete; only inserted `ACTIVE` with `version` 1.
- `weg_membership_plans` (one function with `weg_membership_splits`, after the same first PropertyReference write): an end or void leaves no `ACTIVE` plan outside the remaining period. A plan insert writes the PropertyReference first too (its own BEFORE trigger, `weg_economic_plan_membership`, which then checks the membership's status and period), so a raw plan insert and a raw end serialise under RC as well; RC schema test and counter-check as above.
- `weg_frozen` gains `WEG_HAS_YEARS`.

## 49.6 The Hausgeld split proposal (VC-6-02, implemented: migration 0041)

### `GET /api/v1/transactions/{transactionId}/hausgeld-proposal?propertyReferenceId=`

A read, never a write (as §41.5's payment proposal). The client applies it through `PUT …/splits`.

- **Query** (strict): `propertyReferenceId` (optional): the unit; without it, the Transaction's own `propertyReferenceId`.
- **Refusals**, in this order:
  1. `400`;
  2. Transaction unknown or foreign → `404`; a given PropertyReference unknown or foreign → `404`;
  3. the Transaction is not an unconfirmed `OUTFLOW` (`IMPORTED`, `UNREVIEWED`, `CLASSIFIED`) → `409 CONFLICT` with `reason = "NOT_PROPOSABLE"`, `details.direction`, `details.status`;
  4. no unit (neither given nor on the Transaction) → `422 NO_WEG_MEMBERSHIP` with `details.reason = "NO_UNIT"`;
  5. no `ACTIVE` membership on the booking date → `422 NO_WEG_MEMBERSHIP` with `details.reason = "NO_MEMBERSHIP"`;
  6. no `ACTIVE` plan of that membership with `effectiveFrom` ≤ the booking date → `422 NO_ECONOMIC_PLAN`.
- **The plan:** of the unit's membership on the booking date, the `ACTIVE` plan with the latest `effectiveFrom` ≤ the booking date. If its financial year does not contain the booking date, the flag `PLAN_OF_EARLIER_YEAR` with `details.financialYear` is set (`docs/germany/weg.md` v0.2 does not decide whether a resolution keeps the advances owed; DE shows which plan it used).
- **The proposal**, with H = `monthlyHausgeld`, R = `monthlyReserveContribution`, A = the Transaction's amount:
  - **A = H + R** (`FULL`): `WEG_RECOVERABLE` (the derived `recoverable`), `WEG_NON_RECOVERABLE` (`nonRecoverable`), `WEG_RESERVE_CONTRIBUTION` (R);
  - **A = R** (`RESERVE_ONLY`, the second debit of F5): `WEG_RESERVE_CONTRIBUTION` (A);
  - **A = H** (`HAUSGELD_ONLY`): `WEG_RECOVERABLE` and `WEG_NON_RECOVERABLE` as derived;
  - **several of these at once:** if they give the **same splits** (a split of 0 is left out), the first in the order `FULL`, `HAUSGELD_ONLY`, `RESERVE_ONLY` is the case. With R = 0, A = H matches `FULL` and `HAUSGELD_ONLY` with the same two splits: `FULL`. With H = 0, A = R matches `FULL` and `RESERVE_ONLY` with the same one split: `FULL`. Only if they give **different splits** (H = R > 0 and A = H: `HAUSGELD_ONLY` or `RESERVE_ONLY`) is it `AMBIGUOUS`: no splits, the flag `AMBIGUOUS_AMOUNT` with `details.cases`; the user decides (review on #146);
  - **otherwise** (`PROPORTIONAL`): A divided in the proportions recoverable : nonRecoverable : reserve, each rounded half-up to the cent, the rest on the largest part; the flag `AMOUNT_DIFFERS_FROM_PLAN` with `details.difference` (A − (H + R), signed).
  - Every split carries the unit's `propertyReferenceId`; a split of 0 is left out. `ALREADY_SPLIT` is set when the Transaction has splits already.
- **Response `200`:** `transactionId`, `bookingDate`, `amount`, `propertyReferenceId`, `membershipId`, `economicPlanId`, `case`, `splits: [{ financialCategoryCode, propertyReferenceId, amount }]`, `flags`. One `REPEATABLE READ READ ONLY` snapshot.
- **Not proposed:** a suggestion from the WEG's IBAN history (out of scope, plan §2).

### Concurrency (RC and RR, each with a counter-check)

- **Split write against membership end or void:** serialise on the PropertyReference (§49.3).
- **Plan create against membership end or void:** serialise on the PropertyReference and the membership row.
- **Plan create against plan create with the same `effectiveFrom`:** the partial unique index; the loser answers `PLAN_EXISTS`.

### Tests (VC-6-02)

- **Domain:** the derived components and their rounding; each flag; every proposal case, ambiguous ones included, and a plan with R = 0 (A = H is `FULL`) and one with H = 0 (A = R is `FULL`); the plan chosen for a date and `PLAN_OF_EARLIER_YEAR`.
- **Repository and schema:** the split rule with and without unit, membership and reversal; the replacement; `MEMBERSHIP_HAS_SPLITS` and `MEMBERSHIP_HAS_PLANS` on end and void; `WEG_HAS_YEARS`; the type change and its `down`; every CHECK and guard of `weg_economic_plan` past the repository; concurrency as above.
- **API:** every `400`; the error mapping; the proposal's response for each case.
- **End to end:** a plan with a change of the amounts within the year (two plans, the second from a later month), the two debits of F5 imported and split by proposal, the Hausgeld debit after the change, Realm isolation on every new route.

---

# 50. WEG Annual Statement (Jahresabrechnung) (VC-6-03, implemented: migration 0042)

Decision P6-D5, shaped by the real Einzelabrechnungen of #93's owner (three years; structure only, no amounts):
- **Cost lines** in the two groups the Verwalter prints, "Betriebskosten (auf Mieter umlegbar nach BetrKV)" and "Sonstige Kosten (nicht auf Mieter umlegbar)", each line with its account name, the allocation key as printed (`Miteigentumsanteile`, `Einheit`, a consumption key), the **allocation quantities** (total and the unit's share, e.g. the MEA base and the unit's MEA), and the **amounts** (WEG total and the unit's share); a subtotal per group and a total of the unit's costs;
- **the advances** in two blocks, Hausgeld and Erhaltungsrücklage, each with *requested*, *paid* and *balance*;
- **the result**: the unit's costs minus the Hausgeld requested is the **Abrechnungsspitze** (back-payment or credit); the **Abrechnungsergebnis** also takes in what was requested but not paid; the reserve's balance is printed apart;
- **the development of the reserve**: lines such as the opening balance, contributions, interest and withdrawals, each with *opening*, *addition*, *withdrawal*, *closing* for the WEG, and the unit's share computed by MEA;
- printed apart and **not** stored here: the WEG's bank accounts (the WEG's books, out of scope, plan §0) and the annex on household-related services (§ 35a EStG; Phase 7/9 with the tenant's statement).

The statement never creates cash and never re-splits a confirmed split (BR-WEG-007, ADR-037); its ledger effects are VC-6-04's (§51).

### Routes

```text
POST /api/v1/weg-memberships/{membershipId}/annual-statements      (VC-6-03, §50)
GET  /api/v1/weg-memberships/{membershipId}/annual-statements      (VC-6-03, §50)
GET  /api/v1/weg-annual-statements/{statementId}                   (VC-6-03, §50)
PUT  /api/v1/weg-annual-statements/{statementId}                   (VC-6-03, §50; DRAFT only)
POST /api/v1/weg-annual-statements/{statementId}/confirm           (VC-6-03, §50)
POST /api/v1/weg-annual-statements/{statementId}/void              (VC-6-03, §50; DRAFT only)
```

The earlier stubs (`POST /weg-associations/{id}/annual-statements`, `POST /weg-cost-lines/{id}/classify`) are superseded: a statement hangs off a membership (P6-D5), and a line's classification is part of the statement's content while `DRAFT`. A CSV import and OCR stay out of scope (WF-OPEN-005).

### The statement

- **Domain owner:** WEG. **Authorization:** as §49.2.
- **Lifecycle (P6-D5, BR-WEG-008):**
  - `DRAFT`: entered and editable (`PUT` replaces the content as a whole);
  - `CONFIRMED`: frozen; at most one per membership and financial year;
  - `SUPERSEDED`: a corrected statement confirmed with `supersedes` naming it; it stays readable;
  - `VOID`: from `DRAFT` only (a wrong draft). A `CONFIRMED` statement is never voided; a correction supersedes it.
- **Header fields:** `membershipId`; `financialYear` (the Wirtschaftsjahr, as §49.5); `periodFrom` and `periodUntil` (the "Nutzungszeitraum": inside the financial year and the membership's period, e.g. part of the year after a purchase); `documentDate` (optional); `resolutionDate` and `dueDate` (optional, § 28 Abs. 2–3 WEG); `supersedes` (optional, a `CONFIRMED` statement of the same membership and year); `sourceReferences`, `notes` as §49.2.
- **Cost lines** (1–200; data-model §31), each:
  - `position` (unique), `account` (1–200, as printed), `group`: `RECOVERABLE` | `NON_RECOVERABLE` (the printed group);
  - `allocationKey` (1–100, as printed); `allocationTotal` and `allocationShare` (optional decimals with up to 3 places, `0 ≤ share ≤ total`, as the MEA, §49.2);
  - `totalAmount` and `unitShare` (Money, signed: a credit line such as an income is negative);
  - `classification`: `RECOVERABLE` | `NON_RECOVERABLE` | `RESERVE` (P6-D5), optional on input. Without it, DE takes the classification of the line with the same `account` in the membership's last `CONFIRMED` statement of an earlier year (P6-D8), else the printed `group`. The default is **resolved on create and replace and stored with its source** (`classificationSource`: `USER`, `PREVIOUS_STATEMENT` or `PRINTED_GROUP`), and frozen with the statement: a statement of an earlier year confirmed later never changes it, so §51's `byClassification` stays what was confirmed (review on #148).
- **Totals as printed** (Money): `recoverableSubtotal`, `nonRecoverableSubtotal`, `totalCosts` (the unit's); `hausgeldRequested`, `hausgeldPaid`; `reserveRequested`, `reservePaid` (optional: some statements print no reserve block); `settlementPeak` (the Abrechnungsspitze, signed: > 0 a back-payment, < 0 a credit); `settlementResult` (the Abrechnungsergebnis, signed, optional).
- **Reserve section** (optional, BR-WEG-009, ADR-018): `source`: `ANNUAL_STATEMENT` | `ASSET_REPORT` (§ 28 Abs. 4 WEG); `lines` (up to 20), each `{ position, description (1–200), kind: OPENING | CONTRIBUTION | INTEREST | WITHDRAWAL | OTHER, opening, addition, withdrawal, closing }` for the WEG (Money, any of them `null` where not printed); `unitShareOpening`, `unitShareClosing` (Money or `null`). Nothing is estimated: what is not printed stays `null`. From VC-7-03 a line of kind `WITHDRAWAL` takes an optional `date` inside the period (§58B), the date of the withdrawal for its tax year.

### The statement's own check (flags, never refusals; the printed statement wins, BR-WEG-006)

- `LINES_DIFFER_FROM_SUBTOTAL` with `details.group`, `details.lines`, `details.printed`: the `unitShare` of a group's lines does not sum to its subtotal;
- `SUBTOTALS_DIFFER_FROM_TOTAL` with `details.subtotals`, `details.printed`: `recoverableSubtotal` + `nonRecoverableSubtotal` ≠ `totalCosts`;
- `SETTLEMENT_DIFFERS` with `details.derived`, `details.printed`: `totalCosts` − `hausgeldRequested` ≠ `settlementPeak`;
- `RESULT_DIFFERS` with `details.derived`, `details.printed`: `totalCosts` − `hausgeldPaid` ≠ `settlementResult` (when printed);
- `LINE_SHARE_DIFFERS` with `details.position`, `details.derived`, `details.printed`: with both quantities given and `allocationTotal` > 0, `totalAmount` × `allocationShare` / `allocationTotal`, rounded half-up (for a negative line half away from zero), differs from `unitShare` by more than one cent;
- `RESERVE_DIFFERS` with `details.position`, `details.derived`, `details.printed`: a reserve line's `opening` + `addition` − `withdrawal` ≠ `closing`; only where `opening` and `closing` are printed (an unprinted `addition` or `withdrawal` counts as 0, nothing else is estimated);
- `CLASSIFIED_AGAINST_GROUP` with `details.positions`: lines whose `classification` is not their printed `group` (e.g. a reserve contribution printed among the costs); informative.
- All amounts compare exactly in cents; the flags are derived on read, never stored.

### Commands

- **Create** (`POST …/annual-statements`, `201`, `Idempotency-Key` scope `weg-annual-statement.create`): a `DRAFT` with the content above.
  - **Order of checks:** `400` (the body; positions unique, `DUPLICATE`; `periodUntil` before `periodFrom`, `INVALID_RANGE`; quantities as decimals with at most 12 integer digits and 3 places, `allocationShare` above `allocationTotal` `OUT_OF_RANGE`) → membership `404` → `400 OUT_OF_RANGE` at `periodFrom`/`periodUntil` outside the financial year (it needs the WEG's start month) → `409 MEMBERSHIP_NOT_ACTIVE` → `422 STATEMENT_OUTSIDE_MEMBERSHIP` (the period not inside the membership's) → `supersedes` unknown, of another membership or year, or not `CONFIRMED` → `422 INVALID_SUPERSEDES` with `details.reason` (`NOT_FOUND`, `OTHER_MEMBERSHIP`, `OTHER_YEAR`, `NOT_CONFIRMED`) and `details.supersedes`.
  - Several `DRAFT`s of one year are allowed (e.g. a draft and its correction).
- **Replace** (`PUT /weg-annual-statements/{id}`, `If-Match`): the whole content again, as on create; only while `DRAFT`, else `409 CONFLICT` with `reason = "STATEMENT_NOT_DRAFT"`; the same content is a `200` no-op.
- **Confirm** (`POST …/confirm`, `If-Match`, empty body):
  - `DRAFT` → `CONFIRMED`; a `CONFIRMED` statement is a `200` no-op; `SUPERSEDED` or `VOID` → `409 STATEMENT_NOT_DRAFT`;
  - with `supersedes`: the named statement becomes `SUPERSEDED` in the same transaction (it must still be `CONFIRMED`, else `422 INVALID_SUPERSEDES`);
  - without it, another `CONFIRMED` statement of the membership and year → `409 CONFLICT` with `reason = "STATEMENT_EXISTS"` and `details.statementId` (supersede it instead);
  - the flags do not block a confirm.
- **Void** (`POST …/void`, `{ reason }`): `DRAFT` → `VOID`; a no-op once `VOID`; `CONFIRMED` or `SUPERSEDED` → `409 STATEMENT_NOT_DRAFT`.
- **AuditRecords:** `CREATED`, `REPLACED` (with the changed header fields and the line count), `CONFIRMED` (with `supersedes`), `SUPERSEDED` (on the old one, with the new id), `VOIDED`; on the membership `ANNUAL_STATEMENT_ADDED`.

### Reads

- `GET /weg-annual-statements/{id}` with `ETag`: the statement, its lines, its reserve section, `flags`, and the derived sums per classification (`byClassification: { RECOVERABLE, NON_RECOVERABLE, RESERVE }`, the lines' `unitShare` summed), which §51 builds on.
- `GET /weg-memberships/{id}/annual-statements`: paged, ordered by `financialYear`, then `createdAt`, then id; filters `status`, `financialYear`; lines left out of the list (the single read carries them).

### Rules this adds elsewhere

- **Membership end and void (§49.2):** a statement that is not `VOID` whose period lies outside what would remain → `409 CONFLICT` with `reason = "MEMBERSHIP_HAS_STATEMENTS"` and `details.statementIds`, after `MEMBERSHIP_HAS_PLANS`; `weg_membership_guard` (0041) gains the check.
- **WEG amend (§49.1):** `WEG_HAS_YEARS` also for a statement that is not `VOID`.

### In the database (migration 0042)

- `weg_annual_statement`: the header and totals (Money `numeric`, scale ≤ 2, `EUR`), the membership by composite foreign key, `status`, `supersedes_id` (self-reference, same membership), `superseded_by_id`, the void fields, `reserve` (`jsonb`, nullable, shape checked by the API), `version`; a partial unique index `(membership_id, financial_year) WHERE status = 'CONFIRMED'`.
- `weg_statement_cost_line`: one row per line (`statement_id`, `position` unique per statement, the fields above, quantities `numeric(15,3)`), so §51's per-class sums are SQL; Realm by composite foreign key.
- **Guards:**
  - `weg_annual_statement_membership` (before insert): writes the PropertyReference first, then the WEG (a no-op, reading `financial_year_start_month` under that lock; as §49.5's plan, review on #147/#148), then needs the membership `ACTIVE` and the period inside it and inside the financial year. The repository's create takes the same locks in the same order (unit → WEG → membership `FOR UPDATE`);
  - `weg_annual_statement_frozen`: content changes only while `DRAFT`; the steps `DRAFT` → `CONFIRMED` | `VOID`, `CONFIRMED` → `SUPERSEDED` (only with `superseded_by_id` set); `version` + 1; P3-D8's no-op passes; no delete;
  - `weg_annual_statement_successor` (a constraint trigger, deferred to commit; review on #150): a `SUPERSEDED` statement's successor is `CONFIRMED` (or superseded itself since), so neither a void of the successor nor a commit without its confirm leaves the year without a valid statement;
  - `weg_statement_cost_line_frozen`: lines are inserted, changed or deleted only while their statement is `DRAFT`;
  - the confirm writes the superseded statement first, then the new one (id order is not used: the old one is always locked first), so a second confirm superseding the same statement waits and is refused.

### Concurrency (RC and RR, each with a counter-check)

- **Two confirms for one membership and year:** the partial unique index; the loser answers `STATEMENT_EXISTS` (RC, the repository maps the index's violation) or fails on the index (RR: `23505`, a unique violation rather than a serialisation failure; never two `CONFIRMED`).
- **Two confirms superseding the same statement:** they serialise on it; the second sees `SUPERSEDED` (`INVALID_SUPERSEDES`).
- **Statement create against membership end or void:** serialise on the unit, as §49.5.
- **Statement create against a WEG amend of `financialYearStartMonth`:** serialise on the WEG row; under RC the later one sees the other (`OUT_OF_RANGE` at `periodFrom`, or `WEG_HAS_YEARS`), under RR it fails to serialise. Counter-check: the WEG read instead of written lets an amend and a create commit side by side (review on #148).
- **Replace against confirm:** they serialise on the statement row; the one that waited sees the other (`412` or `STATEMENT_NOT_DRAFT`).

### Tests (VC-6-03)

- **Domain:** every flag with its details, exact in cents and with signed lines; the classification fallback (user, previous statement, printed group); the lifecycle steps.
- **Repository and schema:** the order of checks; replace, confirm, supersede, void, with their AuditRecords; every guard past the repository; `down` (under `MIGRATION_ADVISORY_LOCK`); concurrency as above.
- **API:** every `400`; the error mapping; the DTOs with Money and flags.
- **End to end:** a statement entered from the structure of the real Einzelabrechnung (two groups, MEA and unit keys, Hausgeld and reserve blocks, a credit as Abrechnungsspitze, the reserve development), confirmed; a corrected one superseding it; the classification proposed from the previous year; Realm isolation on every §50 route.

---

# 51. WEG Statement Ledger Effects (VC-6-04, implemented: migration 0043)

Decision P6-D6 (DF-013). A statement never creates cash and never re-splits a confirmed split (BR-WEG-007, ADR-037). Its ledger effects are three reads and one link:
1. **the comparison** of the year's counted advances with the statement's actual costs, per class (a read);
2. **the settlement payment**: its split names the statement (`wegAnnualStatementId`), and a proposal computes those splits (a link and a read);
3. **the reserve withdrawals** with the unit's share, for Phase 7 (part of the comparison read; nothing is booked, as the owner paid no cash for them).

### Routes

```text
GET /api/v1/weg-annual-statements/{statementId}/comparison                     (VC-6-04, §51)
GET /api/v1/transactions/{transactionId}/settlement-proposal?statementId=…      (VC-6-04, §51)
PUT /api/v1/transactions/{id}/splits                     (wegAnnualStatementId: VC-6-04, §51; also correct and reverse)
```

### The classes and their signs

- **The three classes** are §50's: `RECOVERABLE`, `NON_RECOVERABLE`, `RESERVE`. The split categories map to them one to one: `WEG_RECOVERABLE` → `RECOVERABLE`, `WEG_NON_RECOVERABLE` → `NON_RECOVERABLE`, `WEG_RESERVE_CONTRIBUTION` → `RESERVE`.
- **Signs:** a split on an `OUTFLOW` counts positive (the owner paid), on an `INFLOW` negative (the owner got money back). Every derived amount is signed Money and exact in cents.

### The comparison (`GET /weg-annual-statements/{id}/comparison`)

- **Which statements:** a `CONFIRMED` or `SUPERSEDED` one. A `DRAFT` or `VOID` one → `409 CONFLICT` with `reason = "STATEMENT_NOT_CONFIRMED"` and `details.status`. Unknown or of another Realm → `404`.
- **paid, per class:** the counted WEG splits of the statement's unit (the membership's PropertyReference). They count as cash counts everywhere (§47.2): splits on **current** Transactions (`CONFIRMED` or `RECONCILED`, not a reversal), with a booking date inside the statement's period (`periodFrom`–`periodUntil`), **not** naming a statement (a settlement is not an advance) and, from VC-6-05, not naming a Sonderumlage. A correction of a counted split moves them on read.
- **actual, per class:** the statement's `byClassification` (§50, the lines' `unitShare` by stored classification). For `RESERVE`, plus the printed `reserveRequested` (`0.00` when not printed): the reserve advance owed for the year is the owner's reserve cost of the year (P6-D3). **But only when no line is classified `RESERVE`** (review on #151): a reserve contribution printed among the costs and in the reserve block would count twice; then the lines are the reserve's actual, and the flag `RESERVE_COUNTED_TWICE` with `details.lines` and `details.printed` shows the choice.
- **difference, per class:** `actual − paid`.
- **The advances:**
  - `requested`: `hausgeldRequested` + the reserve advance added to `RESERVE`'s actual above (`reserveRequested`, or `0.00` when not printed or when lines are classified `RESERVE`);
  - `counted`: the sum of paid over the three classes;
  - `unpaidAdvances`: `requested − counted` (signed: < 0 when more was counted than requested).
- **The identity (P6-D6):** `Σ difference = settlementPeak + unpaidAdvances`, exactly, whenever the lines sum to `totalCosts` (§50's `LINES_DIFFER_FROM_SUBTOTAL` and `SUBTOTALS_DIFFER_FROM_TOTAL` absent). Derivation: Σ actual = totalCosts + the reserve advance added, Σ paid = counted, settlementPeak = totalCosts − hausgeldRequested. When it does not hold, the flag `PEAK_IDENTITY_DIFFERS` with `details.derived` (Σ difference − unpaidAdvances) and `details.printed` (settlementPeak). The printed statement wins (BR-WEG-006): nothing is refused.
- **The settlement:**
  - `settledBy`: the current splits naming this statement **or a statement it supersedes, transitively** (a superseding statement takes over, P6-D6), one entry per Transaction and statement `{ transactionId, statementId, bookingDate, amount }` (its splits summed, signed as above), by booking date, then transaction id;
  - `settled`: their sum; `open`: `settlementPeak − settled`;
  - flag `SETTLED_AGAINST_SUPERSEDED` with `details.transactionIds` when one of them names an older statement of the chain.
  - On a `SUPERSEDED` statement the comparison shows its own figures and only the splits naming it or its predecessors, with the flag `SUPERSEDED` and `details.supersededBy`.
- **The reserve withdrawals:** the reserve section's lines of kind `WITHDRAWAL` with a printed `withdrawal`, each `{ position, description, withdrawal, unitShare }`. `unitShare` is the WEG's withdrawal × the membership's MEA (`numerator / denominator`), rounded half-up to the cent. They are not booked: Phase 7 classifies each one (Erhaltungsaufwand or Herstellungskosten, BFH IX R 19/24), as the source `WEG_RESERVE_WITHDRAWAL` named by the statement and the line's `position` (VC-7-03, §58B); from VC-7-03 each item also carries the line's `date` (or `null`). A section of source `ASSET_REPORT` gives them too.
- **More flags** (informative, never refusals):
  - `PAID_DIFFERS_FROM_PRINTED` with `details.block` (`HAUSGELD`: paid of `RECOVERABLE` + `NON_RECOVERABLE` against `hausgeldPaid`; `RESERVE`: paid of `RESERVE` against `reservePaid`, when printed), `details.counted` and `details.printed`: a missing import or a split in the wrong year shows here;
  - `UNCOUNTED_WEG_SPLITS` with `details.transactionIds`: WEG splits of the unit in the period on Transactions that are not counted yet (`IMPORTED`, `UNREVIEWED`, `CLASSIFIED`), so the user sees what confirming would add.
- **Response:** `{ statementId, membershipId, propertyReferenceId, financialYear, periodFrom, periodUntil, status, classes: { RECOVERABLE | NON_RECOVERABLE | RESERVE: { paid, actual, difference } }, advances: { requested, counted, unpaidAdvances }, settlementPeak, settlement: { settledBy, settled, open }, reserveWithdrawals, flags }`. One `REPEATABLE READ READ ONLY` snapshot; no `ETag` (a derived read, as §47.3).

### `wegAnnualStatementId` on a split

`PUT /api/v1/transactions/{id}/splits` (§33.2) accepts `wegAnnualStatementId`, `correct` accepts it in `replacement.splits` (§35.2), and a reversal mirrors it. Every split in a response carries it (`null` without one), as do the Transaction reads (§30).

- **Rules for a split with `wegAnnualStatementId`:**
  - **Not with a Loan or a deposit:** with `loanId` or `securityDepositId` it is `400`, code `NOT_ALLOWED_WITH_WEG_STATEMENT` at `splits.<i>.loanId` or `splits.<i>.securityDepositId`.
  - **The unit:** it needs a `propertyReferenceId` (else §49.3's `422 NO_WEG_MEMBERSHIP` with `reason = "NO_UNIT"`, unchanged).
  - **The statement:** of the caller's Realm, else `404 NOT_FOUND` with `details.wegAnnualStatementId`, for the first such split in position order.
  - **Category and unit:** the category is one of the three WEG categories above, else `422 INVALID_WEG_STATEMENT_SPLIT` with `details.position` and `details.reason = "CATEGORY"`; the `propertyReferenceId` is the statement's membership's unit, else the same with `details.reason = "UNIT"`.
  - **Current:** the statement is `CONFIRMED`, else `409 CONFLICT` with `reason = "STATEMENT_NOT_CURRENT"`, `details.wegAnnualStatementId`, `details.status` and, for a `SUPERSEDED` one, `details.supersededBy`. A settlement is booked against the statement in force; one booked earlier keeps naming its statement (P6-D6, and the comparison's flag above).
  - **Either direction:** a back-payment is an `OUTFLOW`, a refund an `INFLOW`, in the same categories (P6-D6 (2)); its tax effect is Phase 7's (checklist A10).
  - **No date rule of its own, and an exemption from §49.3's:** a statement arrives after its year, often after a sale. A split naming a statement is checked against the statement's membership (above), **not** against a membership on the booking date. §49.3's `NO_MEMBERSHIP` therefore does not apply to it, and neither does 0041's booking-date guard on amend (`ledger_transaction_weg_booking_date`). On the other side, such a split does not hold the membership either (review on #152): an end or void of the membership leaves settlement splits out of `MEMBERSHIP_HAS_SPLITS` (repository and `weg_membership_guard`); the statement holds its period through `MEMBERSHIP_HAS_STATEMENTS`, and the settlement hangs off it.
- **Order of checks** (§49.3's, extended): steps 1–4 unchanged (with `NOT_ALLOWED_WITH_WEG_STATEMENT` among the `400`s); step 5: `NO_UNIT` for any WEG split, then `NO_MEMBERSHIP` for a WEG split **without** a statement; step 6: statement `404` → `INVALID_WEG_STATEMENT_SPLIT` (`CATEGORY`, then `UNIT`) → `STATEMENT_NOT_CURRENT`, each for the first split in position order.
- **A reversal is exempt** from step 6's `STATEMENT_NOT_CURRENT` (it mirrors its original's splits, whose statement may have been superseded since); 0014's mirror compares `weg_annual_statement_id` too, so a reversal cannot drop or change it. A **replacement** follows the rules: a copied split naming a since superseded statement is refused, and the client names the current one.
- **Same set again** (§33.2's no-op): `wegAnnualStatementId` is part of the comparison; changing it is a change (`SPLITS_REPLACED`), refused once the Transaction is frozen. A confirmed settlement is corrected with `correct`.
- **The statement's lifecycle:** a statement that splits name is `CONFIRMED` or `SUPERSEDED`; neither is ever voided (§50), so no new refusal is needed there. Superseding it is allowed; the splits keep naming it.

### The settlement proposal (`GET /transactions/{id}/settlement-proposal?statementId=`)

A read, never a write; the client applies it through `PUT …/splits`, as §49.6.

- **Order of checks:** `400` (`statementId` missing or malformed) → Transaction `404` → statement `404` → the Transaction is an unconfirmed one (`IMPORTED`, `UNREVIEWED`, `CLASSIFIED`), else `409 CONFLICT` with `reason = "NOT_PROPOSABLE"` (as §49.6) → the statement is `CONFIRMED`, else `409 STATEMENT_NOT_CURRENT` (as above) → `settlementPeak` ≠ 0, else `409 CONFLICT` with `reason = "NOTHING_TO_SETTLE"` → the direction fits the sign (`OUTFLOW` for a back-payment, `INFLOW` for a refund), else `422 SETTLEMENT_DIRECTION_MISMATCH` with `details.expected`.
- **The splits:** the amount A of the Transaction is split over the two Hausgeld classes, `RECOVERABLE` and `NON_RECOVERABLE` (the Abrechnungsspitze settles the Hausgeld; the reserve is printed apart, §50), by the comparison's differences:
  - the classes whose difference has the payment's sign (> 0 for an `OUTFLOW`, < 0 for an `INFLOW`) take A in proportion to their differences' magnitudes, each rounded half-up, the rest on the larger part (the first of equals); a share of 0 is left out;
  - when neither has the payment's sign, A goes to `NON_RECOVERABLE` with the flag `NO_MATCHING_DIFFERENCE` (never claimed recoverable without a reason, as §49.5's `NO_COST_GROUPS`);
  - each split names the statement and the statement's unit.
- **Flags:** `AMOUNT_DIFFERS_FROM_PEAK` with `details.difference` (A − |settlementPeak|) when A is not the Abrechnungsspitze; `MIXED_DIFFERENCES` when the two Hausgeld classes' differences have opposite signs (the proposal then puts A on the classes of the payment's sign only); `ALREADY_SPLIT` (the Transaction has splits); `ALREADY_SETTLED` with `details.transactionIds` (current splits already name this statement or a predecessor).
- **Response:** `{ transactionId, statementId, amount, direction, settlementPeak, splits: [{ financialCategoryCode, propertyReferenceId, wegAnnualStatementId, amount }], flags }`. One `REPEATABLE READ READ ONLY` snapshot.

### Concurrency and locks (P6-D9)

- **Lock order Transaction → PropertyReference → statement.** A split write with a statement locks the Transaction (§34.2), writes the unit (§49.3's no-op), then **writes** the statement row (P3-D8's no-op, `RETURNING status`), statements in id order, and checks. A REPEATABLE READ writer that read a stale `CONFIRMED` therefore fails to serialise instead of passing a share lock.
- **Statement writers:** create and replace lock unit → WEG → membership → statement (§50); confirm locks the superseded statement, then its successor, and never a unit or a Transaction. No path locks a statement before a Transaction or a unit, so no cycle arises.
- **A settlement write against the confirm that supersedes its statement:** they serialise on the old statement row. Under RC the later one sees the other (`STATEMENT_NOT_CURRENT`, or the successor confirmed after the split, which then counts in its `settledBy` with `SETTLED_AGAINST_SUPERSEDED`); under RR the later writer fails to serialise.
- **The reads** are one RR read-only snapshot each.

### In the database (migration 0043)

- **`transaction_split.weg_annual_statement_id`:** `uuid`, composite foreign key `(weg_annual_statement_id, mre_realm_id)` to `weg_annual_statement (id, mre_realm_id)` (0042's realm key), an index, and `CHECK (weg_annual_statement_id IS NULL OR (property_reference_id IS NOT NULL AND loan_id IS NULL AND security_deposit_id IS NULL))`.
- **`transaction_split_weg`** (0041) is replaced: a split naming a statement skips the booking-date membership check (it still writes the unit first). `down` restores 0041's body. **`ledger_transaction_weg_booking_date`** and **`weg_membership_guard`** (0041) likewise skip splits naming a statement (the latter: review on #152).
- **`transaction_split_weg_statement`** (before insert or update, only with `weg_annual_statement_id`; fires after `transaction_split_weg` by name): writes the unit (no-op), then the statement (no-op `RETURNING status, membership_id`); refuses a category outside the three, a unit other than the membership's (`(INVALID_WEG_STATEMENT_SPLIT)`), and a statement that is not `CONFIRMED` unless the Transaction is a reversal (`(STATEMENT_NOT_CURRENT)`). 0042's `weg_annual_statement_frozen` lets the no-op pass (P3-D8). A test checks the trigger order in `pg_trigger`.
- **0014's mirror** compares `(category, PropertyReference, loan_id, security_deposit_id, weg_annual_statement_id, amount, currency)`.
- Not in the database: the order of checks (the API), the comparison and the proposal (reads).

### Tests (VC-6-04)

- **Domain:** the comparison's classes, signs and identity (exact, with a refund, with reserve not printed, with more counted than requested); `PEAK_IDENTITY_DIFFERS`; the withdrawals' unit share and its rounding; every proposal case (both classes of the sign, one, none, mixed, an amount off the peak).
- **Repository and schema:** what counts (status, reversal, period, settlement and other units excluded); the chain of superseded statements in `settledBy`; every split rule and its order; the exemption from §49.3's date rules; the reversal's mirror and exemption; every guard past the repository and its trigger order; `down` (under `MIGRATION_ADVISORY_LOCK`).
- **Concurrency**, RC and RR, each with a counter-check: a settlement write against the confirm superseding its statement, both orders; RR with the statement read instead of written.
- **API:** every `400`; the error mapping; the comparison and proposal DTOs.
- **End to end:** a year of the two debits of F5 split by proposal and confirmed (§49.6), a confirmed statement with a credit as Abrechnungsspitze, the comparison whose differences sum to it plus the unpaid advances, the refund split by proposal and confirmed, naming the statement; a corrected statement superseding it, whose comparison counts the refund with `SETTLED_AGAINST_SUPERSEDED`; Realm isolation on both reads and on the split.

---

# 51A. WEG Special Assessment (Sonderumlage) (VC-6-05, implemented: migration 0044)

Decision P6-D7 (data-model §32, `docs/germany/weg.md` §5.3, checklist C6). A Sonderumlage is a resolution of the WEG that the owner pays on top of the Hausgeld, in one sum or in instalments. Like the reserve contribution it is money given to the WEG, not yet the owner's expense: what counts for tax is when and for what the WEG uses it (BFH IX R 19/24). So DE records the resolution, the payments (counted cash, never stored amounts) and, later, the use.

### Routes

```text
POST /api/v1/weg-memberships/{membershipId}/special-assessments          (VC-6-05, §51A)
GET  /api/v1/weg-memberships/{membershipId}/special-assessments          (VC-6-05, §51A)
GET  /api/v1/weg-special-assessments/{assessmentId}?asOf=                (VC-6-05, §51A)
POST /api/v1/weg-special-assessments/{assessmentId}/amend                (VC-6-05, §51A)
PUT  /api/v1/weg-special-assessments/{assessmentId}/uses                 (VC-6-05, §51A)
POST /api/v1/weg-special-assessments/{assessmentId}/void                 (VC-6-05, §51A; unreferenced only)
PUT  /api/v1/transactions/{id}/splits                     (wegSpecialAssessmentId: VC-6-05, §51A; also correct and reverse)
```

### The assessment

- **Domain owner:** WEG. **Authorization:** as §49.2. One membership (the unit's), Realm by composite foreign key.
- **Fields:** `description` (1–200, as resolved); `resolutionDate` (inside the membership's period); `purpose`: `MAINTENANCE` | `MODERNISATION` | `LIQUIDITY` | `OTHER` (as resolved; not the tax meaning); `totalAmount` (the WEG's total, Money ≥ 0, optional); `unitShare` (the unit's share, Money > 0); `instalments` (1–24, each `{ position, dueDate, amount }`, amounts > 0, due dates strictly increasing, the amounts summing to `unitShare` exactly, else `400` with `INSTALMENTS_DO_NOT_SUM` at `instalments`); `sourceReferences`, `notes` as §49.2.
- **Lifecycle:** stored `ACTIVE` → `VOID`. `SETTLED` is derived on read (below), never stored, so a correction of a payment moves it at once (as P5-D2).
- **Uses** (P6-D7: what the WEG actually spent the money on; optional, added later): up to 50, each `{ position, date, description (1–200), unitShare (Money > 0) }`, replaced as a whole by `PUT …/uses` while not `VOID`. They are Phase 7's input and never booked. From VC-7-03 each use is a source of a classification, named by the assessment and its `position` (§58B); a replace that changes a classified use's date or unit share makes that classification stop counting.

### Commands

- **Create** (`POST …/special-assessments`, `201`, `Idempotency-Key` scope `weg-special-assessment.create`). **Order of checks:** `400` → membership `404` → `409 MEMBERSHIP_NOT_ACTIVE` → `422 ASSESSMENT_OUTSIDE_MEMBERSHIP` (`resolutionDate` outside the membership's period, with `details.validFrom`, `details.validUntil`). The locks of every membership writer (unit, then the membership `FOR UPDATE`, §50).
- **Amend** (`POST …/amend`, `If-Match`): `description`, `purpose`, `totalAmount`, `unitShare`, `instalments`, `notes`, `sourceReferences`; the same `400`s as create, judged on the result; `VOID` → `409 CONFLICT` with `reason = "ASSESSMENT_NOT_ACTIVE"`; the same values → `200` no-op. `resolutionDate` and the membership never change (void and create anew). A new `unitShare` below what was already paid is allowed: the read shows the overpayment (`outstanding` < 0, flag below).
- **Uses** (`PUT …/uses`, `If-Match`): the whole list again; `VOID` → `409 ASSESSMENT_NOT_ACTIVE`; the same list → `200` no-op.
- **Void** (`POST …/void`, `{ reason }`): a no-op once `VOID`; refused while any split names the assessment, a reversal's included and on a Transaction of any status → `409 CONFLICT` with `reason = "ASSESSMENT_HAS_SPLITS"` and `details.transactionIds` (as §47.2's `DEPOSIT_HAS_SPLITS`).
- **AuditRecords:** `CREATED`, `AMENDED` (changed fields), `USES_REPLACED` (count), `VOIDED`; on the membership `SPECIAL_ASSESSMENT_ADDED`.

### `wegSpecialAssessmentId` on a split

`PUT …/splits` accepts `wegSpecialAssessmentId`, `correct` accepts it in `replacement.splits`, a reversal mirrors it (0014), and every split in a response carries it (`null` without one).

- **The category `WEG_SPECIAL_ASSESSMENT`** (seeded by the migration, `category_type = WEG_FUNDS`, P6-D3) joins the WEG categories of §49.3: its splits name their unit (`NO_UNIT`) and, without an assessment, need a membership on the booking date (`NO_MEMBERSHIP`). It maps to none of §51's classes: a Sonderumlage is neither an advance nor a cost of the statement.
- **Rules for a split with `wegSpecialAssessmentId`:**
  - **Alone:** with `loanId`, `securityDepositId` or `wegAnnualStatementId` it is `400`, code `NOT_ALLOWED_WITH_WEG_ASSESSMENT` at that field.
  - **The assessment:** of the caller's Realm, else `404 NOT_FOUND` with `details.wegSpecialAssessmentId`.
  - **Category and unit:** the category is `WEG_SPECIAL_ASSESSMENT`, else `422 INVALID_WEG_ASSESSMENT_SPLIT` with `details.position` and `details.reason = "CATEGORY"`; the `propertyReferenceId` is the assessment's unit, else the same with `details.reason = "UNIT"`.
  - **Not `VOID`:** else `409 CONFLICT` with `reason = "ASSESSMENT_NOT_ACTIVE"` (a reversal is exempt).
  - **Either direction:** a payment is an `OUTFLOW`, a refund by the WEG an `INFLOW`.
  - **No date rule of its own:** as §51's settlements, a split naming an assessment is checked against the assessment's membership, not against a membership on the booking date (an instalment can fall due after a sale).
  - A `WEG_SPECIAL_ASSESSMENT` split **without** an assessment stays allowed; it counts for none.
- **Order of checks:** §51's, then step 7: assessment `404` → `INVALID_WEG_ASSESSMENT_SPLIT` (`CATEGORY`, then `UNIT`) → `ASSESSMENT_NOT_ACTIVE`, each for the first split in position order. Reversal and replacement as §51.
- **Same set again:** `wegSpecialAssessmentId` is part of the comparison.

### Reads (derived, as P5-D2)

- **The cash that counts:** splits naming the assessment on current Transactions (`CONFIRMED` or `RECONCILED`, not a reversal), signed (`OUTFLOW` +, `INFLOW` −), by booking date.
- `GET /weg-special-assessments/{id}?asOf=` (default: today, Europe/Berlin) with `ETag`: the assessment, its instalments and uses, and
  - `paid` (the sum of the cash that counts), `outstanding` (`unitShare − paid`, signed), `payments` (`{ transactionId, bookingDate, amount }`);
  - per instalment `covered` (Money): the paid amount allocated to the instalments in due order (first due, first covered), and `overdue` (true when `dueDate < asOf` and not fully covered);
  - `status`: `VOID` as stored; otherwise `SETTLED` when `outstanding ≤ 0`, else `ACTIVE`;
  - flags: `OVERPAID` with `details.amount` (`outstanding` < 0), `USES_EXCEED_PAID` with `details.uses`, `details.paid` (the uses' sum above `paid`), `UNCOUNTED_PAYMENTS` with `details.transactionIds` (splits naming it on Transactions not yet counted).
- `GET /weg-memberships/{id}/special-assessments`: paged, by `resolutionDate`, then `createdAt`, then id; filter `status` (the derived one) and `purpose`; the same figures per item, uses and payments left out.

### Rules this adds elsewhere

- **Membership end and void (§49.2):** an assessment that is not `VOID` whose `resolutionDate` lies outside what would remain → `409 CONFLICT` with `reason = "MEMBERSHIP_HAS_ASSESSMENTS"` and `details.assessmentIds`, after `MEMBERSHIP_HAS_STATEMENTS`. Its splits are not checked by booking date (they follow the assessment), so they do not hold the membership on their own.
- **WEG amend (§49.1), refined:** a Sonderumlage is filed by its resolution date, not by financial year, so it does **not** hold `financialYearStartMonth` (`WEG_HAS_YEARS` stays with plans and statements). §49.1's note is corrected accordingly.
- **§51's comparison:** unchanged in effect; the Sonderumlage's category maps to no class, so its splits are never advances (the "not naming a Sonderumlage" of §51 holds by the category).

### Concurrency and locks (P6-D9)

- **Lock order Transaction → PropertyReference → assessment**, as §51's statement: a split write with an assessment writes the unit (no-op), then the assessment row (no-op `RETURNING status`), assessments in id order after statements.
- **Assessment writers:** create locks unit → membership; amend, uses and void lock the assessment row only and read splits after the lock. No path locks an assessment before a Transaction or a unit.
- **Void against a split write:** they serialise on the assessment row; under RC the later one sees the other (`ASSESSMENT_HAS_SPLITS` or `ASSESSMENT_NOT_ACTIVE`), under RR it fails to serialise. Counter-check: the split trigger reading the assessment instead of writing it.

### In the database (migration 0044)

- **The category** `WEG_SPECIAL_ASSESSMENT` (`Sonderumlage`, `WEG_FUNDS`); `down` removes it only while no split uses it.
- **`weg_special_assessment`:** the fields above, Money `numeric` with scale ≤ 2, `instalments` and `uses` as `jsonb` arrays (shape checked by the API, lengths by CHECK), `status` `ACTIVE`/`VOID` with the void fields, `version`; the membership by composite foreign key; guards: `weg_special_assessment_membership` (before insert: unit, then membership `ACTIVE`, the resolution date inside), `weg_special_assessment_frozen` (membership, resolution date and creation never change; `VOID` final; `version` + 1; the no-op passes; no delete), `weg_special_assessment_void_unreferenced`.
- **`transaction_split.weg_special_assessment_id`:** composite foreign key, an index, `CHECK (weg_special_assessment_id IS NULL OR (property_reference_id IS NOT NULL AND loan_id IS NULL AND security_deposit_id IS NULL AND weg_annual_statement_id IS NULL))`.
- **The WEG category lists** of `transaction_split_weg`, `ledger_transaction_weg_booking_date` and `weg_membership_guard` gain `WEG_SPECIAL_ASSESSMENT`; splits naming an assessment take the exemption of §51's settlements. `down` restores 0043's and 0041's bodies.
- **`transaction_split_weg_assessment`** (after `transaction_split_weg_statement` by name): unit, then the assessment (no-op), then category, unit and status as above (reversal exempt).
- **`weg_membership_assessments`** (after `weg_membership_statements` by name): `MEMBERSHIP_HAS_ASSESSMENTS`.
- **0014's mirror** compares `weg_special_assessment_id` too.

### Tests (VC-6-05)

- **Domain:** the instalments' sum and order; the allocation of paid to instalments (partial, exact, over), `overdue` at `asOf`; the derived status; every flag.
- **Repository and schema:** create's order of checks; amend, uses, void with their AuditRecords and no-ops; `ASSESSMENT_HAS_SPLITS`; the split rules and the exemption from the booking-date membership; corrections (mirror, replacement); what counts; `MEMBERSHIP_HAS_ASSESSMENTS`; `WEG_HAS_YEARS` not raised by an assessment; every guard past the repository; `down` (under `MIGRATION_ADVISORY_LOCK`).
- **Concurrency**, RC and RR, each with a counter-check: a split write against a void of the assessment, both orders.
- **API:** every `400` (`INSTALMENTS_DO_NOT_SUM`, `NOT_ALLOWED_WITH_WEG_ASSESSMENT` …); the error mapping; the DTOs.
- **End to end:** a Sonderumlage in three instalments, two paid by imported debits split with the assessment, the third overdue at `asOf`, then paid: `SETTLED`; a use added later; the §51 comparison of the year unchanged by the payments; Realm isolation on every route.

---

## Amendment of 2026-12-24: the cockpit's area „WEG“ (VC-X-127, decided: no migration)

**Status:** decided (Entscheidung des Projektinhabers, 2026-12-24: questions 1–8 as proposed, with three additions to questions 4, 5 and 6, and the go for the ui-guide §6.10 passage in the version of 27a4cac; below). Three code PRs as question 2, each starting with the owner's go: **code PR 1 (WEGs, memberships, Wirtschaftspläne, the menu entry hidden) implemented in #593** (go to start on 2026-12-24: „Start-Go für Code-PR 1 (WEGs, Mitgliedschaften, Wirtschaftspläne, Menüpunkt verborgen) hiermit“; below, "As implemented (VC-X-127, code PR 1)"); **code PR 2 (Jahresabrechnung with the comparison, Sonderumlagen, the menu entry still hidden) implemented in #594** (go to start on 2026-12-24: „Go für WEG-Code-PR 2, Code-PR 3 später“; below, "As implemented (VC-X-127, code PR 2)"); **code PR 3 (the split editor with Jahresabrechnung and Sonderumlage, the two proposals, the menu entry visible) implemented in #595** (go to start on 2026-12-24: „In 4 Stunden kannst du mit Code-PR 3 beginnen“; below, "As implemented (VC-X-127, code PR 3)"). **VC-X-127 is implemented.** A cockpit specification: the backend of §49 to §51A is built and unchanged; this section says how the cockpit offers it as the P1 area „WEG“ (ui-guide §3, row „WEG | WEG, Mitgliedschaften, Wirtschaftsplan, Jahresabrechnung, Sonderumlagen | P1“; §6.10). The passage for `docs/development/ui-guide.md` §6.10 („Wie gebaut“) is part of this pull request and needs the project owner's go here (question 8).

**What it adds:** in the cockpit only: the area „WEG“ with the list of WEGs, a WEG's detail with the tabs Mitgliedschaften, Wirtschaftsplan, Jahresabrechnung and Sonderumlagen; creating, correcting and voiding a WEG; adding, correcting, ending and voiding a membership; entering and voiding a Wirtschaftsplan; entering, replacing, confirming, superseding and voiding a Jahresabrechnung and reading its comparison; entering, correcting, voiding a Sonderumlage and recording its uses; in a booking's split editor, choosing a Jahresabrechnung or Sonderumlage and applying the Hausgeld and settlement proposals. **Unchanged guarantees:** every route, field, status, flag and error answer of §49–§51A (only the type contract `client-contract.ts` gains the WEG types by exporting the existing schemas and DTO functions, which Issue #409 allows: „Keine Backend-Änderung außer `export` für Typen“); no figure is computed in the cockpit (the derived plan components, the statement's sums and flags, the comparison, the proposals, `paid`, `outstanding`, `covered` and `overdue` come from the backend, ui-guide §12); a Wirtschaftsplan never creates a booking and a use never creates one (ui-guide §6.10); nothing is deleted (void and append; a confirmed statement is superseded, never voided); the tax meaning of reserve withdrawals and of uses (`GET …/tax-meaning`, taxation.md §58B) and the texts of ui-guide §6.11 stay with the tax year and are **not** part of this area (question 3); Realm isolation.

#### The decided basis (verbatim)

The project owner on 2026-12-24:

> **Gos vom 2026-12-24:** F4 Teil 2 (Steuerbestätigung, Regel 6 von #582): Go. Spec-PR WEG als nächster P1-Bereich: Go, Beginn nach Merge von F4 Teil 2. AfA-Oberfläche: kein Spec-PR, zurückgestellt.

ui-guide §3, „Entscheidung (30.10.2026)“: „Die P1-Zeilen folgen danach in der Reihenfolge Finanzierung, Kautionen, WEG, Erwerbe, Personen, Objekte. Menüpunkte für P1 erscheinen erst, wenn ihr Bereich fertig ist.“

#### As the code stands (main b4d4067)

Backend (`services/de-backend/src/api/`, unchanged since Phase 6 and VC-7-03; within the cockpit's pin 5c0bbee): 31 routes in four files, each of §49–§51A as specified above.

| File | Routes | Commands with `Idempotency-Key` | Commands with `If-Match` |
|---|---|---|---|
| `wegs.ts` | WEGs (create, list, read, amend, void), memberships (create, list per WEG, read, amend, end, void), `GET /property-references/{id}/weg-memberships` (`asOf` or history) | WEG create, membership create | WEG amend and void, membership amend, end, void |
| `weg-economic-plans.ts` | plans per membership (create, list), read, void; `GET /transactions/{id}/hausgeld-proposal` | plan create | plan void |
| `weg-annual-statements.ts` | statements per membership (create, list), read, `PUT` (replace while `DRAFT`), confirm (`supersedes`), void (`DRAFT` only), comparison; `GET /transactions/{id}/settlement-proposal?statementId=` | statement create | replace, confirm, void |
| `weg-special-assessments.ts` | assessments per membership (create, list), read (`?asOf=`), amend, `PUT …/uses`, void | assessment create | amend, uses, void |

- `wegDto` and `membershipDto` are exported; `planDto`, `proposalDto`, `statementDto`, `comparisonDto`, `settlementDto`, `assessmentDto` and every body schema (`wegBody`, `wegAmendBody`, `membershipBody`, `membershipAmendBody`, `endBody`, `voidBody`, `planBody`, `statementBody`, `createBody`, `amendBody`, `usesBody`) are module-private.
- The split write (`PUT /transactions/{id}/splits`, §49.3, §51, §51A) already takes `wegAnnualStatementId` and `wegSpecialAssessmentId`; its refusals (`NO_WEG_MEMBERSHIP` with `NO_UNIT`/`NO_MEMBERSHIP`, `INVALID_WEG_STATEMENT_SPLIT`, `STATEMENT_NOT_CURRENT`, `INVALID_WEG_ASSESSMENT_SPLIT`, `ASSESSMENT_NOT_ACTIVE`, `NOT_ALLOWED_WITH_WEG_STATEMENT`, `NOT_ALLOWED_WITH_WEG_ASSESSMENT`) are built.
- The two `tax-meaning` reads (`…/reserve-withdrawals/{position}/tax-meaning`, `…/uses/{position}/tax-meaning`) belong to taxation.md §58B.

Cockpit (`webapps/cockpit/src/`):

- No area „WEG“ (`routing.ts` `AREAS` ends with „Kautionen“); no WEG route in `USED_ROUTES` (`gate/backend-pin.ts`); no WEG type in `client-contract.ts`.
- The split editor keeps a stored statement or assessment reference but offers none (`transactions/split-draft.ts:45-46`, „WEG references are kept and can be removed, but not chosen anew: their lists belong to the WEG area (§10)“; the kinds `wegAnnualStatement` and `wegSpecialAssessment` :32-33, written back :270-273); `ui/transactions/SplitRows.tsx:67-68` labels them „WEG-Jahresabrechnung (bestehender Bezug)“ and „Sonderumlage (bestehender Bezug)“ and shows the raw id (:305-321); `TransactionDetail.tsx:214-215` shows the raw id.
- The WEG categories (`WEG_RECOVERABLE`, `WEG_NON_RECOVERABLE`, `WEG_RESERVE_CONTRIBUTION`, `WEG_SPECIAL_ASSESSMENT`) are choosable in the split editor today, with the unit; a Hausgeld proposal is not offered.
- „Kein WEG-Objekt“ for a property of MRE type `house` (`rent/properties.ts` `isNoWegProperty`, VC-X-91; shown in `ui/properties/PropertiesArea.tsx`).
- `GET /parties` is used by „Finanzierung“ (`api/loans.ts`), `GET /property-references` by several areas.
- The structure to follow is the area „Kautionen“ (`ui/deposits/*`: list, detail, create, commands in the pattern of step F4) and „Finanzierung“ for tabs (`ui/financing/*`, routes per tab in `routing.ts`).

#### The rule (proposal)

1. **The area and its menu entry (question 2).** „WEG“ after „Kautionen“ in `AREAS`, paths `/weg`, `/weg/neu`, `/weg/{wegId}` with the tabs `/weg/{wegId}/mitgliedschaften` (default), `…/wirtschaftsplan`, `…/jahresabrechnung`, `…/sonderumlagen`, and the detail pages `/weg/{wegId}/jahresabrechnung/{statementId}` and `/weg/{wegId}/sonderumlagen/{assessmentId}`; the menu entry appears with the code PR that completes the area (ui-guide §3), its `available` text naming what it offers.
2. **List of WEGs.** Columns: Name, Verwalter (the Party's name, „–“ without one), Wirtschaftsjahr ab (month), Status („Aktiv“, „Ungültig“). Filters in the URL: Status (default „Aktiv“, `VOID` only on request), Verwalter, Objekt (`propertyReferenceId`); 50 per page. „WEG anlegen“: Name (required, 1–200), Verwalter (from `GET /parties`, only `ACTIVE` ones choosable, optional), Wirtschaftsjahr beginnt im Monat (default Januar), Notizen; one Idempotency-Key per intent (`useIntentCommand`).
3. **WEG detail, header.** Name, Verwalter, Wirtschaftsjahr („Januar bis Dezember“ or „{Monat} bis {Vormonat}“), Notizen, Status; „Korrigieren“ (Name, Verwalter, Wirtschaftsjahr, Notizen; `WEG_HAS_YEARS` „Der Beginn des Wirtschaftsjahrs ist fest, sobald ein Wirtschaftsplan oder eine Jahresabrechnung erfasst ist.“; `PARTY_INACTIVE` at the field) and „Ungültig setzen“ (Grund 1–500; `WEG_HAS_MEMBERSHIPS` names the memberships with links: „Zuerst die Mitgliedschaften ungültig setzen.“).
4. **Tab „Mitgliedschaften“.** Rows: Wohnung (the PropertyReference's name from MRE, with a link to „Objekte“; „Kein WEG-Objekt“ beside a house, as VC-X-91, nothing hidden), Miteigentumsanteil as printed („125,5/10.000“ in German notation of the stored `"n/d"`), von, bis („offen“), Status. „Mitgliedschaft hinzufügen“: Wohnung (from `GET /property-references`), Miteigentumsanteil (question 5), von, bis (optional), Quellen (up to 10), Notizen; `OVERLAPPING_WEG_MEMBERSHIP` names the other membership and its WEG with a link and the dates. Per row: „Korrigieren“ (Quellen and Notizen only; the rest read-only with „Nicht änderbar: Mitgliedschaft ungültig setzen und neu anlegen.“), „Mitgliedschaft beenden“ (bis), „Ungültig setzen“ (Grund). `MEMBERSHIP_HAS_SPLITS`, `…_HAS_PLANS`, `…_HAS_STATEMENTS`, `…_HAS_ASSESSMENTS` name what holds the membership, with links; `INVALID_MEMBERSHIP` `STARTS_AFTER_END` and `ALREADY_ENDED` their texts.
5. **The membership chooser.** Plans, statements and assessments hang off a membership. The tabs 2–4 show them for one membership at a time; with more than one membership a chooser „Wohnung“ above the tab (default: the one valid today, else the latest), kept in the URL (`?mitgliedschaft=`).
6. **Tab „Wirtschaftsplan“.** The membership's plans by `effectiveFrom`: Wirtschaftsjahr (with its period, ui-guide §6.10 „Perioden ausdrücklich anzeigen“), gilt ab, Beschluss vom, Hausgeld monatlich, Rücklage monatlich, and the derived components „davon umlagefähig“, „davon nicht umlagefähig“ with the source „aus dem Wirtschaftsplan abgeleitet“; every flag with its details. „Wirtschaftsplan erfassen“: the fields of §49.5 with the two cost groups, income and reserve section, and the cost lines (optional, up to 100: Position, Bezeichnung, Verteilerschlüssel as printed, Gesamtbetrag, Anteil der Wohnung, Gruppe); one Idempotency-Key per intent; `PLAN_OUTSIDE_MEMBERSHIP` and `PLAN_EXISTS` (link) with their texts. A plan has no correction: „Ungültig setzen“ (Grund) and enter it again, said in the form („Ein Wirtschaftsplan wird nicht geändert: ungültig setzen und neu erfassen. Ein späterer Beschluss ist ein neuer Plan mit späterem Beginn.“). Nothing in this tab creates a booking.
7. **Tab „Jahresabrechnung“.** The membership's statements by financial year: Wirtschaftsjahr, Zeitraum, Status („Entwurf“, „Bestätigt“, „Ersetzt“, „Ungültig“), Abrechnungsspitze (signed: „Nachzahlung“ / „Guthaben“), Hinweise (number of flags). The detail shows the header fields, the cost lines grouped as printed with their classification and its source („von Ihnen“, „wie im Vorjahr“, „wie gedruckt“), the totals as printed beside the flags (ui-guide §6.10 „Gedruckte Werte und Prüfhinweise nebeneinander“), the reserve section, and for `CONFIRMED` and `SUPERSEDED` the comparison (rule 8).
   - **„Jahresabrechnung erfassen“** and, while `DRAFT`, **„Entwurf bearbeiten“**: the whole content of §50 (header, 1–200 cost lines, totals, optional reserve section); create with one Idempotency-Key per intent; the edit sends the whole content with `PUT` and If-Match (ui-guide §6.10 „DRAFT editierbar über vollständigen PUT“); question 6 on prefilling lines.
   - **„Bestätigen“** (`DRAFT`): the Rückfrage names the flags still present („Die Hinweise verhindern das Bestätigen nicht.“); with a `CONFIRMED` statement of the same year, the choice „ersetzt die bestätigte Abrechnung vom {Datum}“ (`supersedes`); `STATEMENT_EXISTS` links the other statement and offers the choice; `INVALID_SUPERSEDES` its text.
   - **„Ungültig setzen“** only on a `DRAFT` (Grund); a `CONFIRMED` one offers „Korrektur erfassen“ instead (a new draft whose confirm supersedes it, ui-guide §6.10).
   - A `SUPERSEDED` statement stays readable with „Ersetzt durch {Link}“.
8. **The comparison** (`GET …/comparison`, on the statement's detail): per class Umlagefähig, Nicht umlagefähig, Rücklage the columns „bezahlt (aus bestätigten Buchungen)“, „tatsächlich (laut Abrechnung)“, „Differenz“; the advances (angefordert, gezählt, „nicht bezahlte Vorschüsse“); the Abrechnungsspitze and its settlement (`settledBy` with links, „ausgeglichen“, „offen“); the reserve withdrawals as printed with the unit's share; every flag with its details and links (`UNCOUNTED_WEG_SPLITS`, `PAID_DIFFERS_FROM_PRINTED`, `SETTLED_AGAINST_SUPERSEDED`, `SUPERSEDED`). The texts keep Abrechnungsspitze, unpaid advances and payments on a predecessor apart (ui-guide §6.10).
9. **Tab „Sonderumlagen“.** The membership's assessments: Beschluss vom, Bezeichnung, Zweck („Erhaltung“, „Modernisierung“, „Liquidität“, „Sonstiges“, as resolved, with „Zweck laut Beschluss, keine steuerliche Einordnung.“), Anteil der Wohnung, bezahlt, offen (signed), Status („Laufend“, „Beglichen“, „Ungültig“), Hinweise. The detail: the instalments with Fälligkeit, Betrag, „gedeckt“ and „überfällig“ (from the backend at today's date in Europe/Berlin), the payments with links, the uses, every flag. „Sonderumlage erfassen“ (one Idempotency-Key per intent; `ASSESSMENT_OUTSIDE_MEMBERSHIP`, `INSTALMENTS_DO_NOT_SUM` at the instalments), „Korrigieren“ (Bezeichnung, Zweck, Gesamtbetrag, Anteil, Raten, Quellen, Notizen; Beschlussdatum and Wohnung read-only), „Verwendungen erfassen“ (the whole list, `PUT …/uses`; „Verwendungen sind Angaben zur Verwendung durch die WEG und erzeugen keine Buchung.“), „Ungültig setzen“ (Grund; `ASSESSMENT_HAS_SPLITS` names the bookings with links).
10. **Commands** in the pattern of F4 (financing.md, amendment of 2026-12-23, rule 1) and Kautionen: the form in place, the Rückfrage (`ConfirmStep`) quoting what is sent, If-Match from the resource's ETag on every command that takes one (rules 3–9), 412 keeps the draft with „Aktuellen Stand laden“, `200` no-op „Bereits so erfasst.“, every other refusal read again with its text; „Erneut senden“ reuses the Idempotency-Key; a void always with a required reason (1–500). Never „Löschen“.
11. **The split editor and the proposals (questions 1 and 4).** In a booking's split editor:
    - for a split in `WEG_RECOVERABLE`, `WEG_NON_RECOVERABLE` or `WEG_RESERVE_CONTRIBUTION` with a unit, „Jahresabrechnung“ becomes choosable: the `CONFIRMED` statements of the unit's memberships (`GET /property-references/{id}/weg-memberships`, then each membership's statements), shown as „Jahresabrechnung {Jahr} ({WEG})“; for `WEG_SPECIAL_ASSESSMENT` with a unit, „Sonderumlage“ with the unit's assessments that are not `VOID`; the label „(bestehender Bezug)“ goes, and `TransactionDetail` shows the statement or assessment by name with a link instead of the id;
    - on an unconfirmed `OUTFLOW` with a unit, „Hausgeld-Vorschlag“ reads `GET …/hausgeld-proposal` and, after the Rückfrage showing `case`, the splits and the flags (`AMOUNT_DIFFERS_FROM_PLAN`, `PLAN_OF_EARLIER_YEAR`, `ALREADY_SPLIT`), fills the editor's draft; the user still saves with the normal split write. With `case` `AMBIGUOUS` (§49.6: H = R > 0 and the amount equals one of them; no splits, flag `AMBIGUOUS_AMOUNT` with `details.cases`) the cockpit fills **nothing**: it says „Der Betrag passt zu mehreren Fällen ({Fälle}). Bitte von Hand aufteilen.“ with each case named in words („nur Hausgeld“, „nur Rücklage“, …), and the user splits by hand; it offers no choice of case, because §49.6 leaves the decision to the user and the route returns no splits for it. The refusals of the route get their texts: `NOT_PROPOSABLE` („Nur eine unbestätigte Ausgabe bekommt einen Hausgeld-Vorschlag.“, with `direction` and `status` in words), `NO_WEG_MEMBERSHIP` with `NO_UNIT` („Zuerst die Wohnung angeben.“) and `NO_MEMBERSHIP` („Die Wohnung gehört am {Buchungstag} zu keiner WEG.“, with a link to „WEG“), `NO_ECONOMIC_PLAN` („Am {Buchungstag} gilt kein Wirtschaftsplan dieser Mitgliedschaft.“, with a link to the tab „Wirtschaftsplan“);
    - on an unconfirmed Transaction, „Abrechnung ausgleichen“ with a chosen `CONFIRMED` statement reads `GET …/settlement-proposal` and fills the draft the same way (flags `AMOUNT_DIFFERS_FROM_PEAK`, `MIXED_DIFFERENCES`, `NO_MATCHING_DIFFERENCE`, `ALREADY_SPLIT`, and `ALREADY_SETTLED` with `details.transactionIds`: „Diese Abrechnung ist schon mit {n} Buchung(en) ausgeglichen.“ with links; the Rückfrage names it, filling stays possible); a confirmed booking is never re-split (ui-guide §6.10). The refusals of the route get their texts: `NOT_PROPOSABLE` („Nur eine unbestätigte Buchung bekommt einen Abrechnungsausgleich.“, with `status`), `STATEMENT_NOT_CURRENT` („Nur eine bestätigte, nicht ersetzte Abrechnung lässt sich ausgleichen.“), `NOTHING_TO_SETTLE` („Diese Abrechnung hat keine Abrechnungsspitze.“), `SETTLEMENT_DIRECTION_MISMATCH` with `details.expected` („Eine Nachzahlung ist eine Ausgabe, ein Guthaben eine Einnahme.“, naming the expected direction);
    - the refusals of the split write named above get their texts.
12. **Contract and pin.** `client-contract.ts` gains the DTO and input types of the 31 routes (`WegDto`, `WegMembershipDto`, `WegEconomicPlanDto`, `HausgeldProposalDto`, `WegAnnualStatementDto`, `WegStatementComparisonDto`, `SettlementProposalDto`, `WegSpecialAssessmentDto` and the create, amend, replace, end, uses and void inputs); the backend exports the existing schemas and DTO functions, nothing else. The pin stays (no backend change since 5c0bbee); `USED_ROUTES` gains the routes each code PR calls (never the two `tax-meaning` reads).
13. **Words** (ui-guide §4.4): „WEG anlegen“, „Mitgliedschaft hinzufügen“, „Mitgliedschaft beenden“, „Wirtschaftsplan erfassen“, „Jahresabrechnung erfassen“, „Entwurf bearbeiten“, „Bestätigen“, „Korrektur erfassen“, „Sonderumlage erfassen“, „Verwendungen erfassen“, „Korrigieren“, „Ungültig setzen“, „Hausgeld-Vorschlag“, „Abrechnung ausgleichen“; „Wohnung“ for the unit in the user's language, the technical reference stays `propertyReferenceId` (ui-guide §6.10).

#### Edge cases (proposal)

1. A WEG without memberships: the tabs 2–4 say „Zuerst eine Mitgliedschaft hinzufügen.“ and offer nothing else.
2. A unit that left the WEG (ended membership): its plans, statements and assessments stay readable; new ones are refused by the backend where the period does not fit, and the cockpit shows the dates.
3. A Wirtschaftsjahr that is not the calendar year: every period is written out („01.07.2026–30.06.2027“), never only the year.
4. A statement with a credit line (negative `unitShare`) and a negative Abrechnungsspitze: shown signed with „Guthaben“; nothing is turned positive.
5. A statement confirmed while flags remain: allowed, the flags stay visible.
6. A superseded statement with settlements booked against it: the comparison of its successor shows `SETTLED_AGAINST_SUPERSEDED` with the bookings.
7. An assessment paid more than its share: `outstanding` negative with `OVERPAID`; the status from the backend.
8. A split in a WEG category on a booking date without membership: the split write's `NO_MEMBERSHIP` names the unit and date with a link to the WEG's memberships.
9. 390 px: lists as cards, forms in one column, the cost-line table of a statement scrolls inside its own box, the page never scrolls sideways.

#### Effect on existing clients and tests

- Backend: only `export` of schemas and DTO functions; no behaviour, no golden moves.
- Cockpit: the split editor's tests that pin the kept-only WEG references and „(bestehender Bezug)“ change with rule 11; the overview lists the new area when its menu entry appears.

#### Tests the implementation needs

1. List of WEGs: the filters in the URL and the request; `VOID` only on request; the Verwalter's name, „–“ without one.
2. WEG create, amend, void: the Idempotency-Key reused on „Erneut senden“; only changed fields sent on amend; `WEG_HAS_YEARS`, `PARTY_INACTIVE`, `WEG_HAS_MEMBERSHIPS` with their texts and links.
3. Memberships: the MEA shown in German notation and sent as `"n/d"` with a decimal point (question 5); `OVERLAPPING_WEG_MEMBERSHIP` with its link; end and void with each `MEMBERSHIP_HAS_*` refusal and its links; „Kein WEG-Objekt“ beside a house.
4. The membership chooser: the default, the URL parameter, the tabs reading the chosen membership only.
5. Wirtschaftsplan: the derived components shown as the backend sends them; every flag; create with its refusals; no correction offered.
6. Jahresabrechnung: create and replace send the whole content, replace with If-Match; confirm with and without `supersedes`; `STATEMENT_EXISTS` offers superseding; void only on a `DRAFT`; a `SUPERSEDED` one links its successor; each line's classification source.
7. Comparison: every figure as sent, signed; every flag with its links; not read for a `DRAFT`.
8. Sonderumlagen: instalments with `covered` and `overdue` as sent; uses replaced as a whole; `ASSESSMENT_HAS_SPLITS` with links; `INSTALMENTS_DO_NOT_SUM` at the instalments.
9. Every command: the exact request with If-Match where the route takes one, nothing sent before „Ja“, the void's reason required, the `200` no-op text, 412 keeps the draft.
10. Split editor: „Jahresabrechnung“ choosable only for the three Hausgeld categories with a unit and only `CONFIRMED` statements of the unit; „Sonderumlage“ only for `WEG_SPECIAL_ASSESSMENT` and only assessments not `VOID`; the Hausgeld and settlement proposals fill the draft only after „Ja“ and are not offered on a confirmed booking; `AMBIGUOUS` fills nothing and names the cases; `ALREADY_SETTLED` is named in the Rückfrage with links; each refusal of the two proposal routes (`NOT_PROPOSABLE`, `NO_UNIT`, `NO_MEMBERSHIP`, `NO_ECONOMIC_PLAN`, `STATEMENT_NOT_CURRENT`, `NOTHING_TO_SETTLE`, `SETTLEMENT_DIRECTION_MISMATCH`) shows its text and leaves the draft unchanged; the detail shows names with links.
11. The browser walk (`browser-e2e`, a new file): create a WEG, add a membership, enter a plan, split an imported Hausgeld debit by proposal and confirm it, enter and confirm a statement, read the comparison, settle the Abrechnungsspitze by proposal.

#### Mutations

Each applied alone must turn a test red:

1. a command sent without If-Match where the route takes one;
2. a `VOID` WEG listed by default;
3. the MEA sent with a comma or reduced;
4. a negative Abrechnungsspitze shown positive;
5. the comparison read for a `DRAFT`;
6. a `SUPERSEDED` statement offered in the split editor;
7. „Sonderumlage“ offered for a split in `WEG_RECOVERABLE`;
8. a proposal applied without the Rückfrage, or offered on a confirmed booking;
9. a void sent with an empty reason;
10. a flag dropped from a plan, statement or assessment;
11. an `AMBIGUOUS` Hausgeld proposal filling the draft (with the first case, or with nothing but clearing the draft);
12. a refusal of a proposal route changing the draft.

#### Migration

None (cockpit only; the backend exports types).

#### Release note

With the code, one line under "Added" in `CHANGELOG.md`: Das Cockpit hat den Bereich „WEG“: WEGs, Mitgliedschaften, Wirtschaftspläne, Jahresabrechnungen mit Abgleich und Sonderumlagen erfassen und lesen, Hausgeld und Abrechnungen in Buchungen zuordnen.

#### Open questions

1. **The split editor.**
   - **Proposal:** „Jahresabrechnung“ and „Sonderumlage“ become choosable in the split editor (rule 11), part of this area, as decided for the deposit in VC-X-125 question 2.
   - **Alternative:** keep the kept-only rule of #333 and #409 („Kaution und WEG bleiben, wie sie sind“) and link statements and assessments only through the API.
2. **Scope and code PRs.**
   - **Proposal:** three code PRs, since the area is larger than „Kautionen“ (31 routes): (1) WEGs, memberships and Wirtschaftspläne (rules 1–6, 10, 12, 13), the menu entry not yet shown; (2) Jahresabrechnung with the comparison and Sonderumlagen (rules 7–9); (3) the split editor with the proposals (rule 11), after which the menu entry appears.
   - **Alternative A:** two code PRs, as Kautionen: (1) the whole area, (2) the split editor and the menu entry; the first would be very large.
   - **Alternative B:** one code PR for all.
3. **Tax meanings.**
   - **Proposal:** the two `tax-meaning` reads (§58B) and the texts of ui-guide §6.11 are not part of this area; they come with the cockpit's tax year (as the deposit's `tax-meaning` in VC-X-125). The area shows `purpose` with „Zweck laut Beschluss, keine steuerliche Einordnung.“
   - **Alternative:** show the tax meaning of withdrawals and uses read-only in this area now.
4. **The proposals.**
   - **Proposal:** the Hausgeld and settlement proposals are offered in the booking's split editor (rule 11) and fill the draft after a Rückfrage; the user saves as usual.
   - **Alternative A:** offer them from the WEG area (choose a booking there).
   - **Alternative B:** leave them out; the user splits by hand.
5. **Entering the Miteigentumsanteil.**
   - **Proposal:** two fields „Anteil“ and „Gesamt“ in German notation with a decimal comma and optional thousands points („125,5“ / „10.000“), sent as `"125.5/10000"`; shown as printed in German notation. The cockpit converts the notation only and computes no figure.
   - **Alternative:** one field in the backend's form (`125.5/10000`, decimal point, no thousands separator), with that hint.
6. **Entering a Jahresabrechnung.**
   - **Proposal:** the full form of §50 by hand; „Zeilen aus dem Vorjahr übernehmen“ copies the previous year's confirmed statement's accounts, allocation keys, groups and classifications (no amounts) into a new draft, which the user completes. A CSV import and OCR stay out of scope (WF-OPEN-005).
   - **Alternative:** the full form without the copy.
7. **Words.**
   - **Proposal:** the words of rule 13 and the status words of rules 2, 7 and 9; „Wohnung“ for the unit.
   - **Alternative:** other wording given by the owner.
8. **Texts and the ui-guide passage.**
   - **Proposal:** the texts as written and the passage „Wie gebaut“ in ui-guide §6.10 of this pull request, with the owner's go here.
   - **Alternative:** other wording given by the owner.

#### Decided (Entscheidung des Projektinhabers, 2026-12-24)

Questions 1–8 as proposed, with three additions (questions 4, 5 and 6). The project owner, verbatim:

> Gelesen: die 13 Regeln, 9 Randfälle, Tests, Mutationen, die 8 Fragen und den §6.10-Abschnitt.
>
> **Entscheidung des Projektinhabers, 2026-12-24, zu #592 (VC-X-127, WEG): alle acht Fragen wie vorgeschlagen**, mit drei Ergänzungen.
>
> 1. **Aufteilungs-Editor:** wie vorgeschlagen, Jahresabrechnung und Sonderumlage wählbar; die Nur-Behalten-Regel aus #333/#409 endet mit Code-PR 3.
> 2. **Code-PRs:** drei wie vorgeschlagen. **Start-Go für Code-PR 1 (WEGs, Mitgliedschaften, Wirtschaftspläne, Menüpunkt verborgen) hiermit**, Beginn nach Merge von #592. Code-PRs 2 und 3 mit eigenem Go.
> 3. **Steuerliche Bedeutung:** wie vorgeschlagen, nicht in diesem Bereich; `purpose` mit „Zweck laut Beschluss, keine steuerliche Einordnung.“
> 4. **Vorschläge:** wie vorgeschlagen im Aufteilungs-Editor. Ergänzung: Die Rückfrage zeigt die Zahlen des Backends und die Herkunft („aus dem Wirtschaftsplan vom …“ bzw. „aus der Jahresabrechnung …“); nichts aus dem Vorschlag steht in der URL; bei `AMBIGUOUS` wird nichts gefüllt, wie in Regel 11.
> 5. **Miteigentumsanteil:** wie vorgeschlagen, zwei Felder in deutscher Schreibweise. Ergänzung: Die Rückfrage zeigt zusätzlich die gesendete Form („gesendet als 125.5/10000“), damit die Umrechnung sichtbar bleibt; Test dafür.
> 6. **Jahresabrechnung erfassen:** wie vorgeschlagen, mit „Zeilen aus dem Vorjahr übernehmen“ ohne Beträge. Ergänzung: Der Entwurf nennt die Quelle der übernommenen Einordnung als „wie im Vorjahr“, wie Regel 7 es vorsieht; CSV und OCR bleiben WF-OPEN-005.
> 7. **Wörter:** wie in Regel 13; „Wohnung“ für die Einheit.
> 8. **Texte und ui-guide §6.10:** Go für den Abschnitt in der Fassung von 27a4cac. „vorgeschlagen“ im Kopf wird mit dem Merge zu „entschieden“.
>
> Zu meinem Punkt „Namen“ aus der Vorabnachricht: erledigt, da der PR nur das Cockpit betrifft und der Verwaltername allein im Browser aus den Parties erscheint; Hinweise, Prüfprotokolle und Exporte des Backends ändern sich nicht.
>
> Merge von #592 nach Einarbeitung und „Gut zum Merge“ der Review-Session.

What this fixes for the code PRs:

1. **Question 1:** rule 11 as written; the kept-only rule of #333 and #409 („Kaution und WEG bleiben, wie sie sind“) ends with code PR 3.
2. **Question 2:** three code PRs as proposed. Code PR 1 (rules 1–6, 10, 12, 13; the menu entry not yet shown) has its go to start, beginning after the merge of this pull request; code PRs 2 and 3 each need their own go.
3. **Question 3:** as proposed (rule 9's text for `purpose`).
4. **Question 4, addition:** the Rückfrage of both proposals shows the figures exactly as the backend sends them and their origin: for the Hausgeld proposal „aus dem Wirtschaftsplan vom {Beschluss vom}“ (the plan named by the answer), for the settlement proposal „aus der Jahresabrechnung {Jahr} ({WEG})“. Nothing of a proposal is put in the URL, neither its figures nor its case. With `AMBIGUOUS` nothing is filled, as in rule 11. Test 10 covers the origin text and that the URL does not change by a proposal.
5. **Question 5, addition:** the Rückfrage of „Mitgliedschaft hinzufügen“ shows beside the German notation the form sent: „gesendet als 125.5/10000“. Test 3 covers it.
6. **Question 6, addition:** each line taken over by „Zeilen aus dem Vorjahr übernehmen“ shows its classification's source as „wie im Vorjahr“ (rule 7's source words). CSV import and OCR stay WF-OPEN-005. Test 6 covers it.
7. **Question 7:** as proposed.
8. **Question 8:** the ui-guide §6.10 passage in the version of 27a4cac, unchanged; its head reads „entschieden“ instead of „vorgeschlagen“ with this pull request.
9. **The owner's point „Namen“:** settled, no rule changes: the pull request touches the cockpit only, and the Verwalter's name appears only in the browser, read from the Parties; the backend's flags, audit records and exports do not change.

#### As implemented (VC-X-127, code PR 1)

The project owner's go to start, 2026-12-24: „Start-Go für Code-PR 1 (WEGs, Mitgliedschaften, Wirtschaftspläne, Menüpunkt verborgen) hiermit“, beginning after the merge of #592. Rules 1–6, 10, 12 and 13 for this scope, with the addition to question 5.

1. **Area (rule 1).** `routing.ts`: „WEG“ after „Kautionen“ in `AREAS` with `menu: false` (segment `weg`, its `available` text „WEGs, Mitgliedschaften und Wirtschaftspläne erfassen, lesen, korrigieren und ungültig setzen“); `MENU_AREAS` leaves it out of the navigation and the overview, so the area answers `/weg`, `/weg/neu`, `/weg/{wegId}`, `/weg/{wegId}/mitgliedschaften` and `/weg/{wegId}/wirtschaftsplan` but no link of the UI leads there yet. `wegPath` and `newWegPath` build the paths.
2. **List and create (rule 2).** `ui/weg/WegList.tsx` with `weg/weg-list-params.ts`: Name, Verwalter (the Party's name from `GET /parties`, „–“ without one), Wirtschaftsjahr ab (the month), Status; the filters Status, Verwalter and Objekt in the URL under the API's names, `status` defaulted to `ACTIVE` in the request (never in the URL), `VOID` and „Alle, auch ungültige“ on request; 50 per page; cards below `sm`. `ui/weg/WegCreate.tsx` with `weg/weg-draft.ts`: Name (1–200), Verwalter (only `ACTIVE` Parties), Wirtschaftsjahr beginnt im Monat (default Januar), Notizen; `useIntentCommand` with one key per intent and „Erneut senden“ with the same key; `PARTY_INACTIVE` at „Verwalter“. After the create the page opens the new WEG.
3. **Header (rule 3).** `ui/weg/WegDetail.tsx`: Name, Verwalter, Wirtschaftsjahr in words („Januar bis Dezember“, „Juli bis Juni“), Notizen, Status (a `VOID` WEG with its reason and no command). „Korrigieren“ sends only the changed fields (a cleared Verwalter or Notizen as `null`), lists „vorher → nachher“, says „Nichts geändert.“ without a change; `WEG_HAS_YEARS` and `PARTY_INACTIVE` with their texts, the latter at the field. „Ungültig setzen“ with the reason; `WEG_HAS_MEMBERSHIPS` names each membership with a link to its row („Zuerst die Mitgliedschaften ungültig setzen.“).
4. **Tab „Mitgliedschaften“ (rule 4, question 5).** `ui/weg/WegMemberships.tsx` and `WegMembershipActions.tsx`: Wohnung (the PropertyReference's name with a link to „Objekte“, „Kein WEG-Objekt“ beside a house, nothing hidden), Miteigentumsanteil in German notation of the stored `"n/d"` (`weg/mea.ts`), von, bis („offen“), Status. „Mitgliedschaft hinzufügen“: Wohnung, Anteil and Gesamt in German notation (decimal comma, optional thousands points, at most three decimals), sent as `"n/d"` with a decimal point and never reduced; the Rückfrage shows „Miteigentumsanteil: 125,5/10.000 (gesendet als 125.5/10000)“ (question 5's addition); von, bis, Quellen (one per line, up to 10), Notizen; `OVERLAPPING_WEG_MEMBERSHIP` reads the other membership and its WEG and names both with the dates and a link. Per row „Korrigieren“ (Quellen and Notizen only; the rest listed read-only with „Nicht änderbar: Mitgliedschaft ungültig setzen und neu anlegen.“), „Mitgliedschaft beenden“ (bis) and „Ungültig setzen“ (Grund), each with the membership's version as `If-Match`; `MEMBERSHIP_HAS_SPLITS` links the bookings, `MEMBERSHIP_HAS_PLANS` the plans; `INVALID_MEMBERSHIP` `STARTS_AFTER_END` and `ALREADY_ENDED` their texts.
5. **Chooser (rule 5).** `weg/membership-choice.ts`: the membership of `?mitgliedschaft=`, else the one valid today (Europe/Berlin), else the latest (`ACTIVE` first, then the latest `validFrom`); the chooser „Wohnung“ above the tab „Wirtschaftsplan“ with more than one membership, kept in the URL and in the tabs' links; the tab reads the plans of the chosen membership only. Without a membership the tab says „Zuerst eine Mitgliedschaft hinzufügen.“ (edge case 1).
6. **Tab „Wirtschaftsplan“ (rule 6).** `ui/weg/WegPlans.tsx` and `WegPlanCreate.tsx`: the plans by `effectiveFrom`, each with its period written out („2026: 01.07.2026–30.06.2027“, edge case 3), gilt ab, Beschluss vom, Hausgeld and Rücklage monatlich, „davon umlagefähig“ and „davon nicht umlagefähig“ as the backend sends them with „aus dem Wirtschaftsplan abgeleitet“, the printed annual figures, the cost lines, and every flag with its details (an unknown one as „Hinweis {code}“). No „Korrigieren“; „Ungültig setzen“ with the plan's version as `If-Match`. „Wirtschaftsplan erfassen“ (only for an `ACTIVE` WEG and membership) with the fields of §49.5 and up to 100 cost lines, the form's text that a plan is not changed, one key per intent, „Es wird keine Buchung erzeugt.“ in the Rückfrage; `PLAN_OUTSIDE_MEMBERSHIP` with the membership's dates, `PLAN_EXISTS` with a link, an `effectiveFrom` outside the year at „gilt ab“.
7. **Commands (rule 10)** in the pattern of F4 and Kautionen (`useF4Command`, `CommandAnswer`, `VoidAction`, `ConfirmStep`, `useIntentCommand`): nothing sent before „Ja“, `If-Match` from the ETag (the WEG) or the version (memberships and plans, read from lists), 412 keeps the draft with „Aktuellen Stand laden“, the `200` no-op „Bereits so erfasst.“, a void with a required reason 1–500; the refusal texts in `ui/weg/weg-labels.ts` (`wegRefusalText`).
8. **Contract and pin (rule 12).** The backend exports `wegBody`, `wegAmendBody`, `membershipBody`, `membershipAmendBody`, `endBody`, `voidBody` (`api/wegs.ts`), `planBody` and `planDto` (`api/weg-economic-plans.ts`); `client-contract.ts` gains `WegDto`, `WegMembershipDto`, `WegEconomicPlanDto` and the create, amend, end and void inputs of these routes. `USED_ROUTES` gains the 14 routes of this PR; the pin stays (5c0bbee). `api/wegs.ts` checks the Realm of every answer and refuses one for another WEG, membership or plan; `api/wegs.test.ts` is the gate for the WEG routes (every request is a route of `USED_ROUTES`, every WEG route is used).
9. **Words (rule 13)** as written; „Wohnung“ for the unit; no „Löschen“.
10. **Deviations.** (a) The tabs „Jahresabrechnung“ and „Sonderumlagen“ are not shown (code PR 2), not shown as empty tabs; their paths answer „nicht gefunden“ until then. (b) `MEMBERSHIP_HAS_STATEMENTS` and `MEMBERSHIP_HAS_ASSESSMENTS` name the statements and assessments by count without links, since their pages come with code PR 2. (c) `/weg/{wegId}` and `/weg/{wegId}/mitgliedschaften` both show the default tab. (d) A plan's period is the financial year's first and last day by calendar arithmetic (no money figure, ui-guide §12). (e) „Wirtschaftsplan erfassen“ is not offered for a `VOID` WEG or membership (the backend would refuse). (f) The MEA's `OUT_OF_RANGE` from the server is shown at „Anteil“. (g) `client-contract.ts` gains only the types of this PR's routes; the others come with code PRs 2 and 3.
11. **Tests.** `weg/weg-draft.test.ts` (the MEA notation, the amend body, the periods, the list query, the chooser), `api/wegs.test.ts` (paths, query, `If-Match`, `Idempotency-Key`, Realm and id checks, the gate), `ui/weg/weg-list.test.tsx` (tests 1, 2 and 9 for the list and the create), `ui/weg/weg-detail.test.tsx` (tests 2 and 9), `ui/weg/weg-memberships.test.tsx` (tests 3, 4 and 9, question 5's „gesendet als“), `ui/weg/weg-plans.test.tsx` (tests 5 and 9); `routing.test.ts` for the hidden area; `api/transactions.test.ts` leaves the WEG routes to their own gate. Mutations 1, 2, 3 (a comma, and a reduced fraction), 9 and 10, each applied alone, turned a test red; 4–8, 11 and 12 belong to code PRs 2 and 3.
12. **No migration, no backend behaviour change.**

#### As implemented (VC-X-127, code PR 2)

The project owner's go to start, 2026-12-24: „Go für WEG-Code-PR 2, Code-PR 3 später“. Rules 7, 8 and 9 for this scope, with the addition to question 6; deviations (a) and (b) of code PR 1 lifted.

1. **Area (rule 1).** `routing.ts`: the tabs `/weg/{wegId}/jahresabrechnung` and `…/sonderumlagen` and the detail pages `/weg/{wegId}/jahresabrechnung/{statementId}` and `/weg/{wegId}/sonderumlagen/{assessmentId}` (`wegEntryPath`; the id lower-cased, any other segment „nicht gefunden“); the menu entry stays hidden (`menu: false`), its `available` text now „WEGs, Mitgliedschaften, Wirtschaftspläne, Jahresabrechnungen mit Abgleich und Sonderumlagen erfassen, lesen, korrigieren und ungültig setzen“. `ui/weg/WegDetail.tsx` shows the four tabs (deviation (a) of code PR 1 lifted); the chooser „Wohnung“ stands above the tabs 2–4 and is kept in every link of a statement or assessment (`?mitgliedschaft=`).
2. **Tab „Jahresabrechnung“ (rule 7).** `ui/weg/WegStatements.tsx`: the membership's statements (all four statuses, `pageSize` 200) with Wirtschaftsjahr (linked, with its period written out), Zeitraum, Status („Entwurf“, „Bestätigt“, „Ersetzt“, „Ungültig“), Abrechnungsspitze signed with „Nachzahlung“ / „Guthaben“ / „ausgeglichen“ (edge case 4: nothing turned positive) and the number of flags. `ui/weg/WegStatementDetail.tsx`: the header fields, the cost lines grouped as printed (one table per printed group, scrolling in its own box at 390 px) with Einordnung and Quelle („von Ihnen“, „wie im Vorjahr“, „wie gedruckt“), the totals as printed beside every flag, the sum per Einordnung as DE sends it, the reserve section; a `SUPERSEDED` one names „Ersetzt durch {Link}“ and offers nothing.
3. **Commands of a statement (rule 7).** „Jahresabrechnung erfassen“ (`ui/weg/WegStatementForm.tsx`, `WegStatementLines.tsx`, `weg/statement-draft.ts`): the whole content of §50 (header, 1–200 cost lines with signed amounts, the nine totals, the optional reserve section, Quellen, Notizen); one key per intent; the draft's page opens after the create. „Entwurf bearbeiten“ (`DRAFT`): the whole content with `PUT` and the statement's ETag as `If-Match`. „Bestätigen“ (`DRAFT`): the Rückfrage lists the flags with „Die Hinweise verhindern das Bestätigen nicht.“; with a `CONFIRMED` statement of the same year the choice „ersetzt die bestätigte Abrechnung vom {Datum}“; `STATEMENT_EXISTS` links „Bestätigte Jahresabrechnung {Jahr} ansehen“ and offers the choice. „Ungültig setzen“ only on a `DRAFT`. A `CONFIRMED` one offers „Korrektur erfassen“: a new draft with its content and `supersedes` naming it. `STATEMENT_OUTSIDE_MEMBERSHIP`, `INVALID_SUPERSEDES`, `STATEMENT_NOT_DRAFT` and a period outside the year (`OUT_OF_RANGE`) with their texts.
4. **Question 6, with its addition.** „Zeilen aus dem Vorjahr übernehmen“ (create only) reads the membership's `CONFIRMED` statement of the financial year before and copies each line's position, account, allocation key, printed group and classification, no amounts and no quantities; each taken-over line shows „Quelle: wie im Vorjahr“ while its account is unchanged and is sent without a classification, so DE resolves it from that statement (P6-D8) and stores the source `PREVIOUS_STATEMENT`; a choice in „Einordnung“ makes it „von Ihnen“. Without a year, or without such a statement, a status text says so and nothing changes. CSV import and OCR stay WF-OPEN-005.
5. **The comparison (rule 8).** `ui/weg/WegComparison.tsx` on the page of a `CONFIRMED` or `SUPERSEDED` statement only (never read for `DRAFT` or `VOID`): per class Umlagefähig, Nicht umlagefähig, Rücklage „bezahlt (aus bestätigten Buchungen)“, „tatsächlich (laut Abrechnung)“, „Differenz“; Vorschüsse angefordert, gezählt, „nicht bezahlte Vorschüsse“; Abrechnungsspitze, „ausgeglichen“, „offen“; the settling bookings with links, a payment on a superseded predecessor named apart („Zahlung auf die ersetzte Abrechnung {Link}“); the reserve withdrawals as printed with the unit's share; every flag with its links (`ui/weg/WegFlags.tsx`: the bookings of `transactionIds`, the successor of `supersededBy`). Every figure as sent.
6. **Tab „Sonderumlagen“ (rule 9).** `ui/weg/WegAssessments.tsx`: Beschluss vom, Bezeichnung (linked), Zweck („Erhaltung“, „Modernisierung“, „Liquidität“, „Sonstiges“) with „Zweck laut Beschluss, keine steuerliche Einordnung.“, Anteil der Wohnung, bezahlt, offen (signed), Status („Laufend“, „Beglichen“, „Ungültig“), Hinweise. The page: the instalments with Fälligkeit, Betrag, „gedeckt“ and „überfällig“ as the backend derives them (no `asOf`: today in Europe/Berlin by the backend), the payments with links, the uses, every flag. „Sonderumlage erfassen“ (`ui/weg/WegAssessmentForm.tsx`, `weg/assessment-draft.ts`; one key per intent), „Korrigieren“ (Beschluss vom and Wohnung read-only; `POST …/amend` with `If-Match`), „Verwendungen erfassen“ (the whole list with `PUT …/uses` and `If-Match`; „Verwendungen sind Angaben zur Verwendung durch die WEG und erzeugen keine Buchung.“), „Ungültig setzen“ (Grund; `ASSESSMENT_HAS_SPLITS` names the bookings with links). `INSTALMENTS_DO_NOT_SUM` and `DUE_DATES_NOT_INCREASING` are shown at „Raten“; `ASSESSMENT_OUTSIDE_MEMBERSHIP` with the membership's dates.
7. **Memberships (deviation (b) of code PR 1 lifted).** `MEMBERSHIP_HAS_STATEMENTS` and `MEMBERSHIP_HAS_ASSESSMENTS` link each statement and assessment to its page (`ui/weg/WegLinks.tsx`).
8. **Contract and pin (rule 12).** The backend exports `statementBody`, `statementDto`, `comparisonDto` (`api/weg-annual-statements.ts`), `createBody`, `amendBody`, `usesBody` and `assessmentDto` (`api/weg-special-assessments.ts`); `client-contract.ts` gains `WegAnnualStatementDto`, its list item and input, `WegStatementComparisonDto`, `WegSpecialAssessmentDto`, its list item and the create, amend and uses inputs. `USED_ROUTES` gains the 13 routes of this PR; the pin stays. `api/weg-statements.ts` checks the Realm of every answer and refuses one for another statement, assessment or membership; the gate in `api/wegs.test.ts` covers all 27 WEG routes used so far.
9. **Deviations.** (a) The confirm takes an empty body, so the choice „ersetzt die bestätigte Abrechnung vom {Datum}“ first writes `supersedes` with the whole stored content (`PUT`, `If-Match`), then confirms with the new version; a draft that already names `supersedes` (a correction) confirms directly. (b) „Korrektur erfassen“ sets `supersedes` at the create. (c) The „Vorjahr“ is the financial year before, `CONFIRMED` only; quantities are not copied. (d) A classification DE resolved („wie im Vorjahr“, „wie gedruckt“) is sent without one on „Entwurf bearbeiten“, so its source stays; only a „von Ihnen“ one is sent. (e) The cockpit does not add the instalments; their sum is the backend's check. (f) The statement and assessment pages stand below the WEG's header and tabs, the tab of their kind marked.
10. **Tests.** `weg/statement-draft.test.ts` (signed amounts, the check, the take-over, the round trip, the assessment and uses checks), `api/wegs.test.ts` (the 13 requests, Realm and id checks, the gate over all WEG routes), `ui/weg/weg-statements.test.tsx` (tests 6 and 9 and question 6's addition), `ui/weg/weg-comparison.test.tsx` (test 7), `ui/weg/weg-assessments.test.tsx` (tests 4, 8 and 9), `ui/weg/weg-memberships.test.tsx` (the links of `MEMBERSHIP_HAS_STATEMENTS` and `_ASSESSMENTS`), `ui/weg/weg-detail.test.tsx` (the four tabs), `routing.test.ts` (the paths). Mutations 1 (confirm, uses and the draft's `PUT` without `If-Match`, each alone), 4, 5, 9 (for a statement and an assessment) and 10, and a take-over copying the amounts, each applied alone, turned a test red; 6–8, 11 and 12 belong to code PR 3.
11. **No migration, no backend behaviour change.**

#### As implemented (VC-X-127, code PR 3)

The project owner's go to start, 2026-12-24: „In 4 Stunden kannst du mit Code-PR 3 beginnen“ (begun on 2026-12-25 after the merge of #593 and #594). Rule 11 with the addition to question 4; the menu entry visible.

1. **Area (rule 1).** `routing.ts`: „WEG“ loses `menu: false`; it stands in the navigation and the overview after „Kautionen“, its `available` text „WEGs, Mitgliedschaften, Wirtschaftspläne, Jahresabrechnungen mit Abgleich und Sonderumlagen erfassen, lesen, korrigieren, ungültig setzen und in Buchungen zuordnen“.
2. **The split editor (rule 11).** `transactions/split-draft.ts` and `ui/transactions/SplitRows.tsx`: „Jahresabrechnung“ is a reference kind of a row in `WEG_RECOVERABLE`, `WEG_NON_RECOVERABLE` or `WEG_RESERVE_CONTRIBUTION` with a Wohnung, „Sonderumlage“ of a row in `WEG_SPECIAL_ASSESSMENT` with a Wohnung (mutation 7). The row keeps its „Wohnung“ beside the choice and sends both (`wegAnnualStatementId` or `wegSpecialAssessmentId` with `propertyReferenceId`). The choices come from the Wohnung's WEG (`weg/unit-weg.ts`, `ui/transactions/weg-units.tsx`): `GET /property-references/{id}/weg-memberships`, the WEG of each membership, then each membership's statements and assessments, read once per Wohnung. Offered are the `CONFIRMED` statements as „Jahresabrechnung {Jahr} ({WEG})“ (mutation 6) and the assessments that are not `VOID` as „Sonderumlage {Bezeichnung} ({WEG})“ („· beglichen“ for a `SETTLED` one). A stored entry that is no longer offered stays the row's choice with its status („· ersetzt“, „· Entwurf“, „· ungültig“) and can be changed. A category that no longer fits is named at the row and blocks the save. „(bestehender Bezug)“ is gone for both kinds: the kept-only rule of code PRs 1 and 2 ends. Without a Wohnung, or without such an entry, a note says where they come from (the area „WEG“).
3. **Split-write refusals (rule 11).** `wegSplitRefusalText` (`weg/proposal-texts.ts`), shown by `SplitEditor.tsx`: `NO_WEG_MEMBERSHIP` (`NO_UNIT`, and `NO_MEMBERSHIP` with the booking day and a link „WEG“), `INVALID_WEG_STATEMENT_SPLIT` (`CATEGORY`, `UNIT`), `STATEMENT_NOT_CURRENT`, `INVALID_WEG_ASSESSMENT_SPLIT` (`CATEGORY`, `UNIT`), `ASSESSMENT_NOT_ACTIVE`, `404` with `wegAnnualStatementId` or `wegSpecialAssessmentId`, and the field codes `NOT_ALLOWED_WITH_WEG_STATEMENT` and `NOT_ALLOWED_WITH_WEG_ASSESSMENT`, each with its text and the position where the backend names one.
4. **The detail (rule 11).** `TransactionDetail.tsx`: a split's statement or assessment by its name with a link to its page in „WEG“ (`?mitgliedschaft=` kept), the id in the title; without the Wohnung's WEG „Jahresabrechnung {id}“ or „Sonderumlage {id}“.
5. **„Hausgeld-Vorschlag“ (rule 11, question 4).** `ui/transactions/WegProposals.tsx`, on an unconfirmed outflow whose splits can still be edited: „Wohnung“ (default „Wohnung der Buchung“, then `propertyReferenceId` is not sent) and the button. The Rückfrage „Hausgeld-Vorschlag übernehmen?“ shows the figures exactly as sent: „Vorschlag aus dem Wirtschaftsplan vom {Beschluss vom}.“ (the plan the answer names, read from the membership's plans), Fall in words, Betrag, the proposed splits and every flag (`AMOUNT_DIFFERS_FROM_PLAN`, `PLAN_OF_EARLIER_YEAR`, `ALREADY_SPLIT`; an unknown one as „Hinweis {code}“). Only „Ja, in den Entwurf übernehmen“ fills the draft (mutation 8); „Nein“ leaves it; nothing is sent until „Aufteilung speichern“. `AMBIGUOUS` fills nothing and says „Der Betrag passt zu mehreren Fällen ({Fälle}). Bitte von Hand aufteilen.“ with the cases in words and no choice of case (mutation 11). Refusals, each leaving the draft as it is (mutation 12): `NOT_PROPOSABLE` with direction and status in words, `NO_UNIT` „Zuerst die Wohnung angeben.“, `NO_MEMBERSHIP` „Die Wohnung gehört am {Buchungstag} zu keiner WEG.“ with a link „WEG“, `NO_ECONOMIC_PLAN` „Am {Buchungstag} gilt kein Wirtschaftsplan dieser Mitgliedschaft.“ with a link to the tab „Wirtschaftsplan“ of that membership.
6. **„Abrechnung ausgleichen“ (rule 11, question 4).** On an unconfirmed booking whose splits can still be edited, of either direction: „Jahresabrechnung wählen“ opens „Wohnung“ and „Jahresabrechnung“ (the Wohnung's `CONFIRMED` statements only), then „Abrechnung ausgleichen“. The Rückfrage „Abrechnungsausgleich übernehmen?“ shows „Vorschlag aus der Jahresabrechnung {Jahr} ({WEG}).“, the Abrechnungsspitze with „Nachzahlung“ or „Guthaben“, Betrag, the splits and the flags (`AMOUNT_DIFFERS_FROM_PEAK`, `MIXED_DIFFERENCES`, `NO_MATCHING_DIFFERENCE`, `ALREADY_SPLIT`, `ALREADY_SETTLED` „Diese Abrechnung ist schon mit {n} Buchung(en) ausgeglichen.“ with links; filling stays possible). Refusals with their texts, the draft unchanged: `NOT_PROPOSABLE` (status), `STATEMENT_NOT_CURRENT`, `NOTHING_TO_SETTLE`, `SETTLEMENT_DIRECTION_MISMATCH` („Eine Nachzahlung ist eine Ausgabe, ein Guthaben eine Einnahme.“ naming `expected`).
7. **Never on a confirmed booking.** Neither card is shown when the splits are frozen (`CONFIRMED`, `RECONCILED`, `CORRECTED`, `IGNORED`; mutation 8); a confirmed split is never re-split. Nothing of a proposal goes into the URL.
8. **Contract and pin (rule 12).** The backend exports `proposalDto` (`api/weg-economic-plans.ts`) and `settlementDto` (`api/weg-annual-statements.ts`); `client-contract.ts` gains `HausgeldProposalDto` and `SettlementProposalDto`. `USED_ROUTES` gains `GET /property-references/:propertyReferenceId/weg-memberships`, `GET /transactions/:transactionId/hausgeld-proposal` and `GET /transactions/:transactionId/settlement-proposal`; the pin stays. `api/weg-proposals.ts` checks the Realm of the memberships and refuses an answer for another Wohnung, booking or statement; the gate in `api/wegs.test.ts` covers all 30 WEG routes, `api/transactions.test.ts` leaves them to it.
9. **Deviations.** (a) The settlement card opens with „Jahresabrechnung wählen“ before „Abrechnung ausgleichen“, so the Wohnung's statements are read only when wanted. (b) A plan without „Beschluss vom“ is named „aus dem Wirtschaftsplan {Jahr} (gültig ab {Datum}, ohne Beschlussdatum)“. (c) The Hausgeld card stands on every unconfirmed outflow with its „Wohnung“; without one and without the booking's the backend's `NO_UNIT` text is shown. (d) The WEG choices are also offered in the split rows of a correction's replacement on the same page. (e) The settlement card stands on inflows too (a Guthaben). (f) The browser walk (test 11) was not run locally (no container runtime here); CI's browser-e2e runs it.
10. **Tests.** `ui/transactions/weg-references.test.tsx` (test 10, first half: the kinds per category, the `CONFIRMED` statements and the assessments not `VOID`, the stored entry, the detail's links, every split-write refusal; mutations 6 and 7), `ui/transactions/weg-proposals.test.tsx` (test 10, second half: the Rückfrage with its origin, fill only after „Ja“, „Nein“, `AMBIGUOUS`, every refusal of both proposals, `ALREADY_SETTLED`'s links, the URL unchanged, never on a frozen booking; mutations 8, 11 and 12), `api/wegs.test.ts` (the three requests, the id checks, the gate), `routing.test.ts` and `ui/shell.test.tsx` (the menu entry), `e2e/weg.spec.ts` (test 11: a WEG, a membership and a plan made in the browser, the imported Hausgeld debit of Realm E split by proposal and confirmed, a statement entered, confirmed and its comparison read, the Abrechnungsspitze settled by proposal and confirmed). Mutations 6, 7, 8 (applied without the Rückfrage, and offered on a confirmed booking, each alone), 11 and 12, each applied alone, turned tests red.
11. **No migration, no backend behaviour change.**
