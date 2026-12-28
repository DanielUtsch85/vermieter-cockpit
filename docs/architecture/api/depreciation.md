# Depreciation (AfA): assets, schedules, recorded versions, release stages

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§59](#59-depreciation-asset-api-vc-8-01-implemented-migration-0049) | Depreciation Asset API (VC-8-01, implemented: migration 0049) |
| [§59A](#59a-depreciation-schedule-of-the-purchase-vc-8-02-spec) | Depreciation Schedule of the Purchase (VC-8-02, spec) |
| [§59B](#59b-capitalised-items-and-separate-assets-vc-8-03-implemented-migration-0051) | Capitalised Items and Separate Assets (VC-8-03, implemented: migration 0051) |
| [§59C](#59c-the-method-status-of-a-purchase-vc-x-37-implemented) | The Method Status of a Purchase (VC-X-37, implemented) |
| [§59D](#59d-acquisition-costs-in-the-basis-only-when-classified-vc-x-42-implemented-migration-0054) | Acquisition Costs in the Basis Only When Classified (VC-X-42, implemented: migration 0054) |
| [§59E](#59e-capitalised-loan-interest-in-the-afa-basis-vc-x-36-implemented-migration-0055-excluded-for-this-portfolio-lock-implemented-no-migration) | Capitalised Loan interest in the AfA basis (VC-X-36, implemented: migration 0055; excluded for this portfolio, lock implemented: no migration) |
| [§59F](#59f-the-date-of-performance-for-the-anschaffungsnahe-check-and-capitalised-items-vc-x-38-implemented-migration-0058-vc-x-110-specified-and-decided) | The Date of Performance for the Anschaffungsnahe Check and Capitalised Items (VC-X-38, implemented: migration 0058; VC-X-110 specified and decided) |
| [§59G](#59g-the-shorter-useful-life-from-the-evidence-and-later-costs-over-the-remaining-useful-life-vc-x-41-part-1-implemented-migration-0056-part-2-migration-0061) | The Shorter Useful Life from the Evidence, and Later Costs over the Remaining Useful Life (VC-X-41, Part 1 implemented: migration 0056; Part 2: migration 0061) |
| [§59H](#59h-a-later-addition-to-an-einbauküche-residual-value-plus-addition-over-the-remaining-life-vc-x-101-implemented-migration-0081) | A Later Addition to an Einbauküche: Residual Value plus Addition over the Remaining Life (VC-X-101, implemented: migration 0081) |
| [§59I](#59i-the-switch-to-a-shorter-useful-life-at-the-stichtag-not-before-the-first-open-year-vc-x-102-implemented-migration-0080) | The Switch to a Shorter Useful Life at the Stichtag, Not Before the First Open Year (VC-X-102, implemented: migration 0080) |
| [§59J](#59j-a-purchase-price-share-for-a-movable-asset-at-acquisition-vc-x-114-implemented-migration-0086) | A Purchase-Price Share for a Movable Asset at Acquisition (VC-X-114, implemented: migration 0086) |
| [§60](#60-recorded-depreciation-schedule-versions-vc-8-04-implemented-migration-0052-recording-disabled-by-default) | Recorded Depreciation Schedule Versions (VC-8-04, implemented: migration 0052; recording disabled by default) |
| [§60A](#60a-release-stages-for-recording-vc-x-45-decided) | Release Stages for Recording (VC-X-45, decided) |
| [§60B](#60b-recorded-versions-with-a-purchase-part-vc-x-119-implemented-migration-0087) | Recorded Versions with a Purchase Part (VC-X-119, implemented: migration 0087) |

---

# 59. Depreciation Asset API (VC-8-01, implemented: migration 0049)

**Status:** implemented (VC-8-01, migration 0049). The deviations and interpretations are listed under "As implemented (VC-8-01)" below.

**Update (decided 2026-10-31; done, implemented by VC-8-02, §59A "Decided on 2026-10-31", "The rule versions" and "As implemented (VC-8-02)"):** the rule gets an earlier version for the years 2006–2022. Today's `DE_AFA_BUILDING_LINEAR@1` becomes `@2` (from 2023-01-01, unchanged otherwise, `degressiveHint` replaced by `methodUnknownFromCompletionYear`), and `@1` covers 2006-01-01 to 2023-01-01 with the lettering in force then (2 % / 2.5 %, thresholds 50 / 40, `verified: false`). The `rate` block of a year 2006–2022 then shows `@1`'s band instead of `NO_APPLICABLE_RULE`, which remains for the years before 2006. The statements below about "before 2023" describe VC-8-01 as implemented; VC-8-02 changes them, with its tests and counter-checks, and records the change under its own "As implemented". **A visible change of shipped routes** (review on #183): from VC-8-02 on, `GET /depreciation-assets/{id}?year=` (and the per-property list) answers `rate.rule.version: 2` for 2023 and later where it answers `1` today, and `1` with `@1`'s band for 2006–2022; `GET /tax-rules` and `GET /tax-rules/DE_AFA_BUILDING_LINEAR` list two versions, `@1` `SUPERSEDED` and `@2` `ACTIVE` (the registry's derived status, §58). No client depends on the number yet: nothing stores a reference to `DE_AFA_BUILDING_LINEAR@1` (the Depreciation start-check source returns `[]`, recorded versions are VC-8-04's), and the UI does not show the version.

Decisions P8-D1, P8-D4, P8-D11 and P8-D14 of `docs/development/phase-8-plan.md`, as decided on 2026-10-30 (AGENTS.md §17, ADR-010, ADR-041; `docs/germany/depreciation.md` v0.2 §3, §8, §9; `verification-checklist.md` B1–B3, B7). A `DepreciationAsset` records the facts of a depreciable asset that no other record holds: for the building, its **completion year** and its sources, the method, an optional **shorter useful life** per purchase, and who reviewed them. It **never** stores a basis, a rate, a start or an amount. Those are derived on every read from the Acquisition, its allocation and the rule (§59A, VC-8-02). VC-8-01 adds the asset, its commands and reads, and the rule `DE_AFA_BUILDING_LINEAR@1` with its rate bands. The schedule is VC-8-02's (§59A), capitalised costs and separate assets are VC-8-03's (§59A, §59B), recorded versions are VC-8-04's (§60), and the AfA in the tax-year view is VC-8-05's (§58C).

### Routes

```text
POST /api/v1/depreciation-assets                                              (VC-8-01, §59)
GET  /api/v1/depreciation-assets/{assetId}                                    (VC-8-01, §59; ?year=)
POST /api/v1/depreciation-assets/{assetId}/amend                              (VC-8-01, §59)
POST /api/v1/depreciation-assets/{assetId}/confirm                            (VC-8-01, §59)
POST /api/v1/depreciation-assets/{assetId}/void                               (VC-8-01, §59)
GET  /api/v1/property-references/{propertyReferenceId}/depreciation-assets    (VC-8-01, §59; ?status=&year=)
GET  /api/v1/depreciation-assets/{assetId}/schedule                           (VC-8-02, §59A)
POST /api/v1/depreciation-assets/{assetId}/schedule-versions                  (VC-8-04, §60)
GET  /api/v1/depreciation-assets/{assetId}/schedule-versions[/{versionId}]     (VC-8-04, §60)
GET  /api/v1/tax-rules, /api/v1/tax-rules/{ruleCode}                          (VC-7-01, §58; lists DE_AFA_BUILDING_LINEAR from VC-8-01)
```

- **Domain owner:** Depreciation (`domains/depreciation/`, P8-D11). It reads the PropertyReference, the Acquisitions and the Parties through their domains. **Authorization:** the caller's Realm, as every DE route. The asset, its PropertyReference, its advisor Party and the Acquisitions it names belong to that Realm (composite foreign keys). Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`).
- **The former placeholder** (`GET /depreciation-assets`, `…/recalculate`, `…/correct-basis`) is withdrawn. A basis is never corrected on the asset, only through its inputs (the Acquisition, its costs, its allocation, a classification; phase-8-plan §4). A Realm-wide list has no use while assets hang off a PropertyReference. Recording a version is §60's (VC-8-04).
- **No cash, no MRE:** no command of §59 writes a Transaction, a split or anything outside its own table and the AuditRecords (P8-D14). There is no MRE call.

### The asset

- **`assetType`:** `BUILDING` in VC-8-01. **One `ACTIVE` building per PropertyReference** (a partial unique index): the completion year is a fact of the building, shared by every Acquisition of a share of the unit (P8-D1). `SEPARATE_ASSET` (an Einbauküche over 10 years, B8) is decided for Phase 8 (P8-D7, option 1). Its fields (the items it names, `usefulLifeYears`) and the rule `DE_AFA_MOVABLE_LINEAR@1` are VC-8-03's (§59B, specified). Until VC-8-03 is implemented `SEPARATE_ASSET` is `400 NOT_SUPPORTED`.
- **Status:** `ACTIVE` → `VOID` (final). A wrongly recorded asset is voided, and a new one is created. A void frees the PropertyReference for a new building asset.
- **Stored fields** (the canonical inputs, P8-D1):
  - `buildingCompletionYear`: an integer, or `null` while unknown. **Never defaulted or guessed** (phase-8-plan §4: an older building in a WEG often has no known year). The year is enough for the rate, since every band boundary of § 7 Abs. 4 S. 1 Nr. 2 EStG is a year-end (P8-D4; depreciation.md §3).
  - `sourceReferences` (≤ 20, each 1–500): where the year comes from, e.g. "Teilungserklärung 1995, S. 2" or "Energieausweis, Baujahr Gebäude". DE does not judge them.
  - `depreciationMethod`: `LINEAR_7_4` (linear building AfA by § 7 Abs. 4 EStG), the only method of Phase 8. Degressive AfA by § 7 Abs. 5a and § 7h/§ 7i are out of scope (P8-D13).
  - `reviewState` (data-model §6.7, as the allocation's, §27.3): `UNREVIEWED`, `NEEDS_REVIEW`, `CONFIRMED`, `ADVISOR_CONFIRMED`. `SUGGESTED` is never stored. `advisorPartyId` is set only with `ADVISOR_CONFIRMED`.
  - `shorterUsefulLives` (P8-D4, decided 2026-10-30; § 7 Abs. 4 S. 2 EStG; B7): at most one entry per Acquisition of the PropertyReference, at most 20. Each entry has `acquisitionId`, `usefulLifeYears`, `evidence` and its **own** `reviewState` and `advisorPartyId`, as above. See "The shorter useful life" below.
  - `notes` (≤ 2000), `voidedAt`, `voidReason`, `createdAt`, `version`.
- **Derived, never stored** (AGENTS.md §17, data-model §82): the basis, the start, every year's amount and the residual value are §59A's. The **rate** of a year is derived on read (`rate`, below). The table has **no** column for any of them (a counter-check reads its columns).

### The shorter useful life (§ 7 Abs. 4 S. 2 EStG, B7)

- **Per Acquisition** (P8-D4 option (a): "per Acquisition component"). A remaining useful life is evidenced for a purchase, at its date. Two buyers of shares at different times may hold different evidence, or one may hold none. Each entry names an Acquisition of the asset's PropertyReference that is not `CANCELLED` when the entry is written. It may still be `DRAFT`: only a `CONFIRMED` one feeds the schedule (§27.4), and the entry waits for it.
- **`usefulLifeYears`:** an integer, 1–99. The claimed rate is the exact fraction `1/usefulLifeYears`, never a rounded percentage.
- **`evidence`** (required with every entry; depreciation.md §9 asks Phase 8 to fix these fields):
  - `source` (1–500): what the evidence is, e.g. "Gutachten zur Restnutzungsdauer";
  - `date` (a business date): the date of the evidence;
  - `documentReference` (≤ 500, optional): a reference in free text. A `documentId` waits for documents (`400 NOT_SUPPORTED`, as §33.2).
- **DE judges nothing** (B7). The BMF letter of 22.02.2023 was repealed on 01.12.2025, and its requirements (who may write the appraisal, which method it uses) are **not** checks. DE records the evidence, and the user or the advisor confirms it. The only check DE applies is whether the life is shorter than the statute's threshold for the band.
- **"Shorter" is a fixed number of years per band**, as § 7 Abs. 4 S. 2 EStG names them, never derived from the rate: fewer than **33** years in band `A` (S. 1 Nr. 2 Buchst. a), fewer than **50** in band `B` (Buchst. b), fewer than **40** in band `C` (Buchst. c). Each band of the rule carries its threshold as the parameter `shorterUsefulLife.shorterThanYears` (below). The check is `usefulLifeYears < shorterThanYears`, with no arithmetic on `ratePercent`. So 33 years in band `A` is **not** shorter, although `1/33` exceeds 3 %: the statute names the years. An entry that is not shorter gets the band's rate, and it is flagged `USEFUL_LIFE_NOT_SHORTER`. The entry is never refused, since the band can change with an amended completion year.
- **Verified (30.10.2026, VC-8-01):** the thresholds were taken from the statute text quoted in the review on #174 (recorded in `docs/germany/depreciation.md` §3, B7) and re-read in the official text (gesetze-im-internet.de, `estg/__7.html`) before VC-8-01 was implemented: „in den Fällen des Satzes 1 Nummer 1 und 2 Buchstabe a weniger als 33 Jahre, in den Fällen des Satzes 1 Nummer 2 Buchstabe b weniger als 50 Jahre, in den Fällen des Satzes 1 Nummer 2 Buchstabe c weniger als 40 Jahre“. The rule's parameters match; nothing was corrected.
- **Only a confirmed entry feeds a figure.** An entry in `UNREVIEWED` or `NEEDS_REVIEW` makes its Acquisition's component not computable (`USEFUL_LIFE_NOT_CONFIRMED`, §59A). DE then uses neither the claimed rate nor the band's rate, since either would be a guess: the user has claimed a shorter life, but nobody has confirmed it. A confirmed entry gives the rate `1/usefulLifeYears`, flagged `SHORTER_USEFUL_LIFE` (informative), as P8-D4 says.
- **Still VERIFY** (phase-8-plan §3, 6): whether a shorter life, once claimed, applies from the purchase or from the year it is evidenced. VC-8-02 decides how the schedule uses `evidence.date`. VC-8-01 stores the date and computes nothing with it. **Specified by §59G (VC-X-41, not implemented; decided by the owner on 2026-11-02):** the Stichtag of the remaining useful life is stored apart, as `evidence.valuationDate`, and `evidence.date` stays the document's date (existing entries are not reinterpreted); an evidence after the first year applies from its year, on the residual value (Part 2).

### `POST /api/v1/depreciation-assets`

`201` with the asset, `ETag: "<version>"` and `Location: /api/v1/depreciation-assets/{assetId}`. `Idempotency-Key` (scope `depreciation-asset.create`, §15).

```json
{
  "propertyReferenceId": "6f1c2a9e-0000-4000-8000-000000000001",
  "assetType": "BUILDING",
  "buildingCompletionYear": 1995,
  "sourceReferences": ["Teilungserklärung, Baujahr laut Anlage 1"],
  "depreciationMethod": "LINEAR_7_4",
  "reviewState": "UNREVIEWED",
  "shorterUsefulLives": [
    {
      "acquisitionId": "6f1c2a9e-0000-4000-8000-000000000002",
      "usefulLifeYears": 30,
      "evidence": { "source": "Gutachten zur Restnutzungsdauer", "date": "2026-06-15", "documentReference": "Gutachten Nr. 0000-SYN" },
      "reviewState": "NEEDS_REVIEW"
    }
  ],
  "notes": null
}
```

- **Body** (strict; unknown keys are `400`):
  - `propertyReferenceId` (UUID, required);
  - `assetType` (optional, default `BUILDING`; `SEPARATE_ASSET` → `400 NOT_SUPPORTED` until VC-8-03);
  - `buildingCompletionYear` (integer 1000–2100 or `null`, optional, default `null`; otherwise `OUT_OF_RANGE`, or `INVALID_FORMAT` for a non-integer);
  - `sourceReferences`, `notes`: trimmed, and empty means absent (as §49.1);
  - `depreciationMethod` (optional, default `LINEAR_7_4`; another value is `INVALID_FORMAT`);
  - `reviewState` (optional, default `UNREVIEWED`): `SUGGESTED` is `NOT_ALLOWED`. `CONFIRMED` or `ADVISOR_CONFIRMED` without a completion year is `COMPLETION_YEAR_REQUIRED` at `reviewState`: nobody can confirm a year that is not there;
  - `advisorPartyId` (UUID, optional): only with `ADVISOR_CONFIRMED`, else `NOT_ALLOWED`;
  - `shorterUsefulLives` (optional, default `[]`): each entry as above. An entry's `reviewState` defaults to `UNREVIEWED`, and `advisorPartyId` follows the same rule. A second entry for one `acquisitionId` is `DUPLICATE`, and a 21st is `OUT_OF_RANGE`.
  - **Not input:** data-model §38's former `basisAmount`, `startDate`, `depreciationRate`, `landBuildingAllocationId`, `acquisitionId`, `taxRuleVersionId`, `usefulLife` and `ownershipBasis` are unknown keys (`400`). They are derived (§59A), or replaced (P8-D1). `documentIds` is `400 NOT_SUPPORTED`. `jurisdiction` is `DE` and is not accepted (`400`, as §55).
- **Order of checks:**
  1. `400` (shape, enums, ranges, the fits above), all field errors at once;
  2. the PropertyReference: unknown or foreign → `404` (`details.propertyReferenceId`). Its `externalReferenceState` does not matter: DE history stays valid when MRE loses the Property (data-model §9);
     - then (§59G, VC-X-41; Entscheidung des Projektinhabers, 2026-11-02, 238-5) the first entry, in the order named, whose `evidence.valuationDate` lies after its `evidence.date` → `422 VALUATION_DATE_AFTER_EVIDENCE_DATE` (`details: { index, acquisitionId, valuationDate, evidenceDate }`; equal dates allowed). A structural error of the body; nothing written, an `Idempotency-Key` not kept;
  3. every advisor Party named (the asset's and the entries'): unknown or foreign → `404` (`details.partyId`). Any status is allowed, as §27.3;
  4. every entry's Acquisition: unknown or foreign → `404` (`details.acquisitionId`); of another PropertyReference → `422 ACQUISITION_NOT_OF_PROPERTY`; `CANCELLED` → `409 CONFLICT` with `reason = "ACQUISITION_CANCELLED"` (as §27.2);
  5. an `ACTIVE` building asset of the PropertyReference → `409 CONFLICT` with `reason = "BUILDING_ASSET_EXISTS"` and `details.assetId`.
- **Success:** `201` with the asset (`status = ACTIVE`, `version = 1`). AuditRecord `CREATED` on the asset, with every stored field and each entry.
- **Idempotency (§15):** the fingerprint is the normalized body. A replay answers `201` with the recorded body, its `ETag` and `Idempotent-Replayed: true`. The same key with another payload is `409 CONFLICT`. Without a key, a retried create is refused as `BUILDING_ASSET_EXISTS`, never a duplicate.

### `POST /api/v1/depreciation-assets/{assetId}/amend`

`If-Match` as §16.1.

```json
{ "buildingCompletionYear": 1994, "sourceReferences": ["Grundbuchauszug, Baujahr 1994"] }
```

- **Body:** the fields to change, at least one. `null` clears an optional field. Amendable fields: `buildingCompletionYear`, `sourceReferences`, `notes`, `shorterUsefulLives` (the **whole list**, as §58A's `rentDueDays`), and `reviewState` with the value `UNREVIEWED` or `NEEDS_REVIEW` only. Raising the state is `confirm`'s job (`CONFIRMED` or `ADVISOR_CONFIRMED` here → `400 NOT_ALLOWED`). `propertyReferenceId`, `assetType` and `depreciationMethod` → `400 NOT_AMENDABLE`.
- **A changed fact is never carried under an old confirmation.** A change of `buildingCompletionYear` sets the asset's `reviewState` to `UNREVIEWED` and clears `advisorPartyId`, unless the body itself names `NEEDS_REVIEW`. Lowering the state also clears the advisor. Within `shorterUsefulLives`, an entry is matched by `acquisitionId`. An entry whose `usefulLifeYears` or `evidence` changed takes the `reviewState` the body gives it (default `UNREVIEWED`). An unchanged entry keeps its state unless the body names another. An entry that is left out is removed.
- **The repository writes the difference, never the whole list** (matched by `acquisitionId`): it updates the rows of changed entries, deletes the rows of removed entries and inserts the rows of new entries. The rows of unchanged entries are not touched. A delete-and-reinsert of the list would be refused by the guard `depreciation_asset_useful_life_open` (below), which refuses every insert of an entry for a `CANCELLED` Acquisition: an unchanged entry whose `DRAFT` Acquisition was cancelled later would then block every amend of the asset.
- **The past changes on read.** A corrected completion year or a removed entry changes the derived rate of every year from the start. Nothing is stored per year. A recorded schedule version that differs shows it as `DEPRECIATION_CHANGED_SINCE_RECORDED` (P8-D10, VC-8-04).
- **Order of checks:**
  1. `400`;
  2. the asset: unknown or foreign → `404`;
  3. `VOID` → `409 CONFLICT` with `reason = "ASSET_NOT_ACTIVE"` and `details.status`; then `422 VALUATION_DATE_AFTER_EVIDENCE_DATE` over every entry of `shorterUsefulLives` the body names, as on create (§59G, 238-5);
  4. the advisor Parties named by new or changed entries: as on create;
  5. the Acquisitions of **new or changed** entries: as on create (`404`, `ACQUISITION_NOT_OF_PROPERTY`, `ACQUISITION_CANCELLED`). An unchanged entry is not checked again, so an entry whose `DRAFT` Acquisition was cancelled later does not block an amend. The read flags it instead (`ACQUISITION_CANCELLED`, below);
  6. values equal to the current ones → `200` no-op without a new version or AuditRecord, whatever `If-Match` says;
  7. `If-Match` → `412 VERSION_CONFLICT`.
- **Success:** `200` with the asset (`version` + 1). AuditRecord `AMENDED` with each changed field's old and new value. For `shorterUsefulLives` the record lists `details.changedEntries` (`{ acquisitionId, change: "ADDED" | "CHANGED" | "REMOVED", from, to }`), and a review state that the amend reset is recorded with its `from` and `to`.

### `POST /api/v1/depreciation-assets/{assetId}/confirm`

`If-Match` as §16.1.

```json
{ "reviewState": "ADVISOR_CONFIRMED", "advisorPartyId": "6f1c2a9e-0000-4000-8000-000000000003", "note": "Baujahr mit Teilungserklärung abgeglichen" }
```

- **Body:** `reviewState` (required, `CONFIRMED` or `ADVISOR_CONFIRMED`), `advisorPartyId` (only with `ADVISOR_CONFIRMED`, optional there, as §57), `note` (≤ 500, optional; it goes into the AuditRecord, not into a column).
- **What it confirms:** the asset's own facts, i.e. the completion year and its sources. The entries of `shorterUsefulLives` carry their own review state, which is set by amend. One confirmation does not cover the other (P8-D4: "its own reviewState").
- **Who may confirm:** as §57, the Realm only. There is no advisor role in the MVP, and the actor is recorded.
- **Order of checks:**
  1. `400`;
  2. `404`;
  3. `VOID` → `409 ASSET_NOT_ACTIVE`;
  4. `buildingCompletionYear` is `null` → `409 CONFLICT` with `reason = "COMPLETION_YEAR_MISSING"`;
  5. `CONFIRMED` on an `ADVISOR_CONFIRMED` asset → `409 CONFLICT` with `reason = "ADVISOR_CONFIRMED"`. A user does not lower an advisor's confirmation; amending the state to `NEEDS_REVIEW` first is the explicit way;
  6. the advisor Party: unknown or foreign → `404` (`details.partyId`);
  7. the same state with the same advisor → `200` no-op, whatever `If-Match` says;
  8. `If-Match` → `412`.
- **Success:** `200` (`version` + 1). AuditRecord `CONFIRMED`, with `from`, `to`, the advisor, the note and the actor.

### `POST /api/v1/depreciation-assets/{assetId}/void`

`If-Match` as §16.1.

- **Body:** `{ "reason": "..." }` (required, trimmed, 1–500): a recording error, such as the wrong PropertyReference.
- **Order of checks:** `400` → `404` → `VOID` → `200` no-op that keeps the first reason and time, whatever `If-Match` says → `If-Match` → `412`.
- **Success:** `200` (`status = VOID`, `voidedAt`, `voidReason`, `version` + 1). AuditRecord `VOIDED` with the reason. A `VOID` asset feeds nothing (§59A: `NO_ASSET`).
- **Recorded versions:** VC-8-04 **proposes** (§60, open question 8; not decided) that a recorded schedule version does **not** block the void. The asset's versions would stay as history, unchanged and readable; the view no longer reads the asset, and the void's effects show as open flags elsewhere (§60, "The tax-year view"). In VC-8-01 nothing holds the void.

### Reads

- **`GET /depreciation-assets/{assetId}[?year=]`:** one asset with `ETag`, and the derived `rate` block of `year`. `year` is an integer from 2000 to 2100, as §58C. The default is today's year in Europe/Berlin, from the server's clock (as §58C's `computedOn`). Unknown parameters are `400`.
- **`GET /property-references/{propertyReferenceId}/depreciation-assets[?status=&year=]`:** `{ items }`, each item as the single read with its `rate` of `year`. `VOID` assets are included unless `status` filters them (a comma-separated list). The order is `assetType`, then `createdAt`, then `assetId`. The list is unpaged: a PropertyReference has one building and, from VC-8-03, a handful of separate assets. An unknown or foreign PropertyReference is `404`.
- **Both reads** run in one `REPEATABLE READ READ ONLY` snapshot and write nothing (P8-D14). The command responses carry the asset **without** `rate`, because a derived figure is a read's job (§15). In a command response, `rate` is `null`.

### Response

```json
{
  "assetId": "6f1c2a9e-0000-4000-8000-000000000010",
  "mreRealmId": "realm-synthetic",
  "propertyReferenceId": "6f1c2a9e-0000-4000-8000-000000000001",
  "assetType": "BUILDING",
  "status": "ACTIVE",
  "buildingCompletionYear": 1995,
  "sourceReferences": ["Teilungserklärung, Baujahr laut Anlage 1"],
  "depreciationMethod": "LINEAR_7_4",
  "reviewState": "CONFIRMED",
  "advisorPartyId": null,
  "shorterUsefulLives": [
    {
      "acquisitionId": "6f1c2a9e-0000-4000-8000-000000000002",
      "usefulLifeYears": 30,
      "evidence": { "source": "Gutachten zur Restnutzungsdauer", "date": "2026-06-15", "documentReference": "Gutachten Nr. 0000-SYN" },
      "reviewState": "NEEDS_REVIEW",
      "advisorPartyId": null
    }
  ],
  "notes": null,
  "voidedAt": null,
  "voidReason": null,
  "createdAt": "2026-10-30T09:00:00.000Z",
  "version": 3,
  "rate": {
    "year": 2026,
    "rule": { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2 },
    "band": "B",
    "ratePercent": "2",
    "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG",
    "shorterThanYears": 50,
    "reasons": [],
    "shorterUsefulLives": [
      {
        "acquisitionId": "6f1c2a9e-0000-4000-8000-000000000002",
        "rate": "1/30",
        "ratePercent": "3.3333",
        "applies": false,
        "reasons": ["USEFUL_LIFE_NOT_CONFIRMED"]
      }
    ]
  }
}
```

- **`rate`** (derived for `year`, never stored) is the asset's part of the rate. Whether and from when it enters a figure is §59A's:
  - `rule`: the version of `DE_AFA_BUILDING_LINEAR` applicable in `year` (selected on 1 January of `year`, §58), or `null`;
  - `band`: `A` (completed ≥ 2023), `B` (1925–2022) or `C` (≤ 1924), from the rule's parameters; `null` without a completion year or a rule;
  - `ratePercent`: the band's rate as a §87 decimal string (`"3"`, `"2"`, `"2.5"`), exact; `legalBasis`: the band's;
  - `shorterThanYears`: the band's threshold of § 7 Abs. 4 S. 2 EStG (33, 50 or 40), from the rule; `null` with `band`;
  - `reasons`, in this order, empty when the band rate is usable:
    - `ASSET_VOID`;
    - `COMPLETION_YEAR_MISSING`;
    - `NO_APPLICABLE_RULE`: `year` < 2023. No version applies, and none is assumed until phase-8-plan §3, 4 is verified;
    - `ASSET_NOT_CONFIRMED`: `reviewState` is `UNREVIEWED` or `NEEDS_REVIEW`. As with the allocation (data-model §15), only a confirmed fact feeds a canonical figure. `band` and `ratePercent` are still shown, so the user sees what confirming would give.
  - `shorterUsefulLives`: one entry per stored entry, in `acquisitionId` order.
    - `rate` is the exact fraction `"1/n"`. `ratePercent` is that rate × 100, rounded half-even to four places, for display only.
    - `applies` is true only when the asset's `reasons` are empty, the entry is `CONFIRMED` or `ADVISOR_CONFIRMED`, `usefulLifeYears < shorterThanYears`, and its Acquisition is not `CANCELLED`.
    - Otherwise `reasons` gives why, in this order: `ACQUISITION_CANCELLED`, `USEFUL_LIFE_NOT_SHORTER`, `USEFUL_LIFE_NOT_CONFIRMED`. Without a band, shortness is not known, and the asset's reasons say why.
- **Flags and their levels** in the schedule and the view (`SHORTER_USEFUL_LIFE` informative, `USEFUL_LIFE_NOT_SHORTER` and the not-computable reasons open) are set by §59A and §58C (VC-8-02, VC-8-05). VC-8-01 only derives the reasons.

### The rule `DE_AFA_BUILDING_LINEAR@1` (P8-D4, P8-D11)

- **The module** is `domains/depreciation/rules/de-afa-building-linear.ts`, a `RuleVersion`, exported through `domains/depreciation/index.js`.
- **One registry, outside both domains** (P8-D11). The registry cannot stay in `domains/taxation/rules/registry.ts`:
  - `architecture.test.ts` (`violation`) allows an import between two `domains/` modules only through `<module>/index.js`, so the registry may not deep-import `../../depreciation/rules/…`;
  - through `depreciation/index.js`, Taxation would import Depreciation while Depreciation imports `TAX_RULES` from `taxation/index.js` as a value (to derive `rate`). That is a runtime cycle of two ES modules, and whichever is loaded first reads the other's bindings before they are initialised (TDZ). VC-8-05 adds the edge Taxation → Depreciation anyway (the tax-year view reads the schedule).
- **The path chosen:** the kernel moves to `shared/`, each domain keeps its own rule modules, and `TAX_RULES` is composed in a module above both domains.
  - `shared/rule-version.ts` (moved from `domains/taxation/rules/rule-version.ts`): `RuleVersion`, `RuleRef`, `RuleStatus`, `RULE_STATUSES`, `ruleKey`. It imports only `shared/business-date.ts`.
  - `shared/rule-registry.ts`: the class `RuleRegistry`, moved unchanged out of `domains/taxation/rules/registry.ts`, with the constructor and selection tests of `registry.test.ts` as `shared/rule-registry.test.ts`. Both are exported by `shared/index.ts`. `shared/` imports no other layer (`allowedLayers: []`), and every layer may import it.
  - `domains/taxation/index.ts` exports `TAXATION_RULE_VERSIONS` (the five Phase-7 versions; the rule modules stay in `domains/taxation/rules/`) and re-exports `RuleRegistry`, `ruleKey`, `RULE_STATUSES` and the types from `shared/`, so the Phase-7 imports of them through `taxation/index.js` keep working. `domains/taxation/rules/registry.ts` is deleted.
  - `domains/depreciation/index.ts` exports `DEPRECIATION_RULE_VERSIONS` (`DE_AFA_BUILDING_LINEAR@1`). Depreciation imports `shared/` only, never `taxation/` or `tax-rules/`.
  - `domains/tax-rules/index.ts` (new, the composition): `TAX_RULES = new RuleRegistry([...TAXATION_RULE_VERSIONS, ...DEPRECIATION_RULE_VERSIONS])`, importing both domains through their indexes. Nothing in `domains/taxation/` or `domains/depreciation/` imports it. The registry tests of the six rules (`registry.test.ts`'s `TAX_RULES` part) move to `domains/tax-rules/registry.test.ts`.
  - **The registry reaches the domains by injection:** every domain function that needs it takes a `registry: RuleRegistry` parameter, as Taxation's already do (`classification.ts`, `tax-year-view.ts`, `distribution-82b.ts`, `attribution-changes.ts`). The use cases and repositories pass `TAX_RULES` from `domains/tax-rules/index.js`. Taxation's own domain tests build `new RuleRegistry(TAXATION_RULE_VERSIONS)` instead of importing `TAX_RULES`.
- **Why this path:** `TAX_RULES` is read as a value by `infrastructure/` (the default registry of `PostgresTaxClassificationRepository` and of `checkStoredRuleReferences`, and their tests) as well as by `application/tax-classifications.ts` (`getTaxYearView`, `listTaxRules`, `getTaxRule`). `infrastructure/` may not import `application/` (architecture test), so a composition in `application/` or in `wiring.ts` would force those defaults out and a second composition into the infrastructure tests. A module in `domains/` is importable by every layer that needs it. A `domains/tax-rules` module that "depends on nothing" would have to hold the rule modules of both domains, so each domain's rules would leave their domain; here they stay.
- **Imports that change** (no behaviour changes): `TAX_RULES` is imported from `domains/tax-rules/index.js` in `application/tax-classifications.ts`, `infrastructure/postgres/tax-classification-repository.ts`, `infrastructure/postgres/tax-rule-check.ts` and the tests that use it (`tax-weg-repository.test.ts`, `tax-year-view-repository.test.ts`); the type-only imports of `./rules/registry.js` and `./rules/rule-version.js` inside `domains/taxation/` go to `shared/index.js`. `GET /tax-rules` (`listTaxRules`, `getTaxRule`), the start check in `main.ts` (`checkStoredRuleReferences`) and every Phase-7 use of the registry read the same `TAX_RULES`, now with six rules. The Phase-7 tests stay green unchanged apart from these imports.
- **Version 1:**

| Field | Value |
|---|---|
| `ruleCode`, `version` | `DE_AFA_BUILDING_LINEAR`, `1` |
| `title` | Lineare Gebäude-AfA im Privatvermögen (§ 7 Abs. 4 EStG) |
| `legalBasis` | § 7 Abs. 4 S. 1 Nr. 2 und S. 2 EStG |
| `effectiveFrom`, `effectiveTo` | `2023-01-01`, open: the first year the 3 % band applies (P8-D4) |
| `source` | `docs/germany/depreciation.md` §3 v0.2 (verified 29.10.2026); verification-checklist B1–B3, B7; phase-8-plan P8-D4, P8-D11 |
| `parameters.bands` | `[{ band: "A", completedFromYear: 2023, completedToYear: null, ratePercent: "3", legalBasis: "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. a EStG", shorterUsefulLife: { shorterThanYears: 33, legalBasis: "§ 7 Abs. 4 S. 2 EStG" } }, { band: "B", completedFromYear: 1925, completedToYear: 2022, ratePercent: "2", legalBasis: "… Buchst. b EStG", shorterUsefulLife: { shorterThanYears: 50, legalBasis: "§ 7 Abs. 4 S. 2 EStG" } }, { band: "C", completedFromYear: null, completedToYear: 1924, ratePercent: "2.5", legalBasis: "… Buchst. c EStG", shorterUsefulLife: { shorterThanYears: 40, legalBasis: "§ 7 Abs. 4 S. 2 EStG" } }]` |
| `parameters.shorterUsefulLife` | `{ legalBasis: "§ 7 Abs. 4 S. 2 EStG", rate: "RECIPROCAL_OF_YEARS" }`: the claimed rate is `1/usefulLifeYears`, and only when `usefulLifeYears < shorterThanYears` of the band |

- **The bands are parameters, never constants** (AGENTS.md §16): the code reads them from the rule, and so are the thresholds of the shorter useful life (33, 50, 40 years: § 7 Abs. 4 S. 2 EStG names them; verified against the official text, above). No code derives a threshold from `ratePercent`. A registry test checks that they cover every year from 1000 to 2100 exactly once, without a gap or an overlap. Both boundaries are year-ends (31.12.1924 and 31.12.2022), so the completion **year** decides the band (P8-D4). `ratePercent` is a decimal string, computed exactly.
- **Selection** by the **tax year computed**: the version with `effectiveFrom` ≤ `year`-01-01 < `effectiveTo` (§58). Before 2023 no version applies. The answer is then `NO_APPLICABLE_RULE`, never an assumed rate, until the bands of earlier years are verified (phase-8-plan §3, 4). A second version will then cover them, with `effectiveTo` and `effectiveFrom` adjacent as the registry requires.
- **Later parameters, and the freeze point.** VC-8-02 adds the first year (§ 7 Abs. 1 S. 4 EStG, B6) and the end of the AfA, including the year of disposal (P8-D9), to both versions after renumbering them (`@1` 2006–2022, `@2` from 2023; §59A "The rule versions"). VC-8-03 adds `subsequentCostStart` (P8-D6). They are added to `@1` and `@2` **additively**, because no stored record names `DE_AFA_BUILDING_LINEAR` before VC-8-04 records the first schedule version. `@1` and `@2` are **frozen with VC-8-04's implementation**, and from then on every change is a new version. This is the rule `DE_CATEGORY_DEFAULTS@1` followed (§58, review on #159).
- **The start check** (§58) gains a second source. `checkStoredRuleReferences` reads the distinct `ruleCode@version` stored by Taxation (`tax_classification`, both references) **and** by Depreciation (`DepreciationAssetRepository.storedRuleReferences()`). It refuses to start when one does not resolve. In VC-8-01 the Depreciation source returns nothing, since the asset stores no rule reference (P8-D1: the rate is derived). VC-8-04 makes the source read the recorded versions. The mechanism is tested now, with a stubbed source (Tests, below).
- **No database guard** repeats the bands. The asset stores no rate, so there is nothing to check (unlike `tax_classification_treatment`, §58).

### Error answers (`api/error-answers.ts`)

New domain errors, in the central table:

| Error | Answer | `details` |
|---|---|---|
| `DepreciationAssetNotFoundError` | `404 NOT_FOUND`, "Depreciation asset not found." | `{ assetId }` |
| `BuildingAssetExistsError` | `409 CONFLICT`, "The PropertyReference already has an active building asset." | `{ reason: "BUILDING_ASSET_EXISTS", assetId }` |
| `DepreciationAssetNotActiveError` | `409 CONFLICT`, "The depreciation asset is VOID." | `{ reason: "ASSET_NOT_ACTIVE", assetId, status }` |
| `CompletionYearMissingError` | `409 CONFLICT`, "The building's completion year is not recorded; nothing to confirm." | `{ reason: "COMPLETION_YEAR_MISSING", assetId }` |
| `AssetAdvisorConfirmedError` | `409 CONFLICT`, "A user cannot lower an advisor confirmation; amend the review state to NEEDS_REVIEW first." | `{ reason: "ADVISOR_CONFIRMED", assetId }` |
| `AcquisitionNotOfPropertyError` | `422 ACQUISITION_NOT_OF_PROPERTY`, "The Acquisition belongs to another PropertyReference." | `{ acquisitionId, propertyReferenceId }` |
| `ValuationDateAfterEvidenceDateError` (§59G, VC-X-41; Entscheidung des Projektinhabers, 2026-11-02, 238-5) | `422 VALUATION_DATE_AFTER_EVIDENCE_DATE`, "A shorter useful life's valuationDate must not lie after its evidence's date." | `{ index, acquisitionId, valuationDate, evidenceDate }` |
| `DeclaredAfaNotApplicableError` (§59G Part 2, VC-X-41 Part 2; Entscheidung des Projektinhabers, 2026-11-02, open question 11; widened to a late document by §59I, VC-X-102) | `422 DECLARED_AFA_NOT_APPLICABLE`, "A declared AfA belongs only to a shorter useful life whose valuationDate or document date lies after its Acquisition's contract year." | `{ index, acquisitionId, valuationDate, contractDate }` |
| `FirstOpenYearOutOfRangeError` (§59I, VC-X-102; Entscheidung des Projektinhabers, 2026-12-15) | `422 FIRST_OPEN_YEAR_OUT_OF_RANGE`, "A shorter useful life's firstOpenYear must lie between its Acquisition's contract year and the current year + 1." | `{ index, acquisitionId, firstOpenYear, min, max }` |

Existing answers reused as they are:
- `PropertyReferenceNotFoundError`, `PartyNotFoundError` and `AcquisitionNotFoundError` (`404`). `PartyNotFoundError` answers `404 NOT_FOUND`, "Party not found.", with `details: { partyId }`, the id of the Party not found (an advisor, as §57's advisor-confirm, or a declared AfA's owner, §59G "As implemented (VC-X-41 Part 2)" 9), never `advisorPartyId`;
- `AcquisitionCancelledError` (`409 CONFLICT`, `reason = "ACQUISITION_CANCELLED"`);
- `VersionConflictError` (`412 VERSION_CONFLICT`, `expectedVersions`, `currentVersion`);
- `IdempotencyKeyConflictError` (`409 CONFLICT`).

Field errors are `400 VALIDATION_ERROR` with the existing codes (`REQUIRED`, `INVALID_FORMAT`, `OUT_OF_RANGE`, `NOT_SUPPORTED`, `NOT_ALLOWED`, `NOT_AMENDABLE`, `DUPLICATE`) and one new code, `COMPLETION_YEAR_REQUIRED`. The `rate` reasons are data, not errors: a read never fails for want of a rate.

### Concurrency and locks (P8-D14)

- **One READ COMMITTED transaction per command,** in the lock order of every path that touches a PropertyReference (§26.1, §28.1):
  1. claim the key (create);
  2. write the **PropertyReference** row (the no-op write of every Ownership writer);
  3. read the advisor Parties without a lock (an inactive advisor is allowed, §27.3);
  4. read the Acquisitions of new or changed entries `FOR SHARE`, in `id` order;
  5. lock the asset `FOR UPDATE` (amend, confirm, void), or read the `ACTIVE` building of the PropertyReference (create);
  6. evaluate, write, write the AuditRecords, record the key.
- **Two creates for one PropertyReference:**
  - under RC the second waits on the PropertyReference row, then sees the first one's asset (`BUILDING_ASSET_EXISTS`);
  - under RR it fails to serialise (`40001`);
  - the partial unique index is the guarantee for any other writer, and the repository answers its `23505` as `BUILDING_ASSET_EXISTS`;
  - counter-check: without the PropertyReference write, two RC creates race to the index.
- **An entry against a cancel of its `DRAFT` Acquisition** (§27.1's cancel takes PropertyReference → Acquisition): whichever comes first wins, and the other sees it, either `ACQUISITION_CANCELLED` or a cancel that leaves an entry the read flags. Neither deadlocks.
- **Amend, confirm and void of one asset** serialise on its row. A stale `If-Match` is `412`, checked under the lock after a fresh read (§16.1).

### In the database (migration 0049)

- **`depreciation_asset`:**
  - `id`, `mre_realm_id`;
  - `property_reference_id`, a composite foreign key `(property_reference_id, mre_realm_id)` to `property_reference` (`property_reference_realm_key`);
  - `asset_type` (CHECK `IN ('BUILDING')`, which VC-8-03 widens), `status` (CHECK `ACTIVE`, `VOID`);
  - `building_completion_year` (`integer` NULL, CHECK 1000–2100);
  - `source_references` (`text[]`, ≤ 20, each 1–500), `depreciation_method` (CHECK `IN ('LINEAR_7_4')`);
  - `review_state` (CHECK the four states), `advisor_party_id`, a composite foreign key `(advisor_party_id, mre_realm_id)` to `party`. A CHECK sets it only with `ADVISOR_CONFIRMED`. Another CHECK: `CONFIRMED` or `ADVISOR_CONFIRMED` only with a completion year;
  - `notes`, `voided_at`, `void_reason` (set together, CHECK, only with `VOID`), `created_at`, `version`;
  - `UNIQUE (id, mre_realm_id, property_reference_id)` for the child table's key.
  - **No column** for a basis, rate, start, amount, allocation, Acquisition or rule.
- **`depreciation_asset_useful_life`** (the entries, as rows: AGENTS.md §28, no blob):
  - `asset_id`, `mre_realm_id`, `property_reference_id`, a composite foreign key to `depreciation_asset`;
  - `acquisition_id`, a composite foreign key `(acquisition_id, mre_realm_id, property_reference_id)` to `acquisition` (`acquisition_ownership_key` of 0020), so an entry can never name another property's Acquisition, past the repository too;
  - `useful_life_years` (CHECK 1–99), `evidence_source`, `evidence_date`, `evidence_document_reference`, `review_state`, `advisor_party_id` (the same CHECKs as the asset's);
  - `UNIQUE (asset_id, acquisition_id)`.
- **Indexes:** `depreciation_asset_building_active ON depreciation_asset (property_reference_id) WHERE asset_type = 'BUILDING' AND status = 'ACTIVE'` (unique); `depreciation_asset_property_reference_idx` for the list.
- **Guards** (triggers, as 0040's on the WEG):
  - `depreciation_asset_touch` (before insert or update, on both tables): writes the PropertyReference row (no-op) first, the lock order of every writer;
  - `depreciation_asset_frozen` (before update):
    - `property_reference_id`, `asset_type`, `depreciation_method`, `created_at` and `id` never change;
    - a `VOID` row never changes;
    - `version` + 1 on every change;
    - no delete;
  - `depreciation_asset_useful_life_open` (before insert, update, delete): only an `ACTIVE` asset's entries change, and an entry is inserted only for an Acquisition that is not `CANCELLED`. The amend writes the asset row first (its `version` rises), so entries change only under the asset's lock. It writes the entries as a difference, so an unchanged entry is never re-inserted (amend, above);
  - `depreciation_asset_initial` (before insert): `ACTIVE`, version 1, not voided.
- **0049's own text check** (`depreciation_asset_texts_valid()`, as 0045's).
- **`down`** drops both tables and their functions. Nothing else changes: no column on `acquisition`, `property_reference`, `land_building_allocation` or any ledger table.

### AuditRecords

Entity type `DepreciationAsset`, with these actions:
- `CREATED`: every stored field and each entry;
- `AMENDED`: the changed fields with their old and new values, `changedEntries`, and a review state reset with its `from` and `to`;
- `CONFIRMED`: `from`, `to`, the advisor and the `note`;
- `VOIDED`: the reason.

Each record carries the actor, and the version before and after (§17). No-ops write none.

### Tests the implementation must have (VC-8-01)

- **Domain (the rule):**
  - the bands at each boundary: 1924 → `C` 2.5 %, 1925 → `B` 2 %, 2022 → `B` 2 %, 2023 → `A` 3 %, and the outer ends 1000 and 2100;
  - the bands cover 1000–2100 once each (no gap, no overlap);
  - selection: 2022 → `NO_APPLICABLE_RULE`, 2023 and 2100 → version 1, 2000 → none;
  - `ratePercent` exact (no binary float: a property test multiplies by 100 and compares strings);
  - shortness at each threshold, read from the rule's `shorterThanYears`: band `A` 32 shorter, 33 not; band `B` 49 shorter, 50 not; band `C` 39 shorter, 40 not;
  - the thresholds are parameters: `shorterThanYears` is 33, 50 and 40 on bands `A`, `B` and `C`, each with the legal basis § 7 Abs. 4 S. 2 EStG; band `A` at 33 years is not shorter although `1/33` exceeds 3 % (no threshold derived from `ratePercent`);
  - the `rate` reasons in their order, each alone;
  - `1/n` as an exact fraction and its display rounding (half-even, four places: `1/30` → `3.3333`, `1/16` → `6.2500`).
- **Registry:**
  - `RuleRegistry`'s constructor and selection tests, moved with the class (`shared/rule-registry.test.ts`), unchanged;
  - six rules, none overlapping (`domains/tax-rules/registry.test.ts`);
  - Taxation's five versions and Depreciation's one, each exported by its own domain's index, together make up `TAX_RULES` (no rule registered twice or left out);
  - `DE_AFA_BUILDING_LINEAR@1` with its `effectiveFrom`, legal basis and `source` naming `depreciation.md` and B1–B3;
  - `GET /tax-rules` lists it with `status` `ACTIVE`, and `GET /tax-rules/DE_AFA_BUILDING_LINEAR` answers it.
- **Module boundary and load order:**
  - `architecture.test.ts` stays green, with the new modules `shared/rule-version.ts`, `shared/rule-registry.ts`, `domains/tax-rules/` and `domains/depreciation/` in its scan;
  - a new rule there, since `violation` allows any import that goes through an index: a list of forbidden module edges, checked over every file. No file under `domains/taxation/` or `domains/depreciation/` (tests included) imports `domains/tax-rules/`, and no file under `domains/depreciation/` imports `domains/taxation/` in VC-8-01. Fixtures: `'../tax-rules/index.js'` from `domains/depreciation/probe.ts` and from `domains/taxation/probe.ts` is rejected, `'../taxation/index.js'` from `domains/tax-rules/probe.ts` is allowed;
  - load order, without a TDZ: `domains/tax-rules/load-order-depreciation-first.test.ts` imports `../depreciation/index.js` as its **first** import, before anything else, and asserts that `TAX_RULES.find({ ruleCode: 'DE_AFA_BUILDING_LINEAR', version: 1 })` is defined and `TAX_RULES.codes()` has six codes; `load-order-taxation-first.test.ts` does the same with `../taxation/index.js` first. Vitest runs each test file in its own module graph (`isolate`, the default of `vitest.config.ts`), so each file is a fresh load. Within one file, a third case calls `vi.resetModules()` and imports `depreciation/index.js`, then `tax-rules/index.js` dynamically, with the same assertions. Counter-check: an import of `TAX_RULES` added to a Depreciation module makes the first file fail (and the architecture test);
- **Start check:**
  - a stubbed Depreciation source naming `DE_AFA_BUILDING_LINEAR@2` stops the start and names it;
  - `@1` starts;
  - Taxation's own references are still checked (the union, not a replacement);
  - the real Depreciation source returns `[]` against a database with assets.
- **Repository and schema (past the repository, raw SQL, each with a counter-check):**
  - a second `ACTIVE` building for one PropertyReference (`23505`), and a new one allowed after a void;
  - a foreign PropertyReference, advisor or Acquisition (composite keys);
  - an entry naming another property's Acquisition;
  - `CONFIRMED` without a year;
  - an advisor without `ADVISOR_CONFIRMED`;
  - a change of a fixed field;
  - a change of a `VOID` row;
  - a delete;
  - an entry on a `VOID` asset or for a `CANCELLED` Acquisition;
  - `version` not raised;
  - **the table has no basis, rate, start or amount column** (from `information_schema.columns`; the counter-check adds one and sees the test fail);
  - `up` and `down` under `MIGRATION_ADVISORY_LOCK` (`{ timeout: 30_000 }`).
- **Commands:**
  - create with each step of its order of checks, the replay, another payload under the same key, and a retry without a key (`BUILDING_ASSET_EXISTS`);
  - amend:
    - the year reset to `UNREVIEWED` (and kept at `NEEDS_REVIEW` when the body names it);
    - entries added, changed (its state reset) and removed, with `changedEntries`;
    - an unchanged entry of a later-cancelled Acquisition not blocking, against the real database and its trigger `depreciation_asset_useful_life_open` (no stubbed repository): the entry's row is untouched (its `xmin` unchanged), and its removal in a later amend is allowed. Counter-check: a repository that deletes and re-inserts the whole list fails this test on the trigger;
    - the no-op regardless of `If-Match`, and `412`;
  - confirm: `COMPLETION_YEAR_MISSING`, `ADVISOR_CONFIRMED`, the no-op, an advisor Party of another Realm;
  - void: the no-op keeping the first reason, and a new building after a void;
  - every AuditRecord with its details, and none for a no-op.
- **Concurrency**, RC and RR, each with a counter-check: two creates for one PropertyReference; an entry against a cancel of its `DRAFT` Acquisition, both orders; amend against void.
- **Reads:**
  - the `rate` block for 2022 (`NO_APPLICABLE_RULE`), 2023 and 2026;
  - without a year (`COMPLETION_YEAR_MISSING`, `band` `null`), unconfirmed (`ASSET_NOT_CONFIRMED` with the band shown), `VOID`;
  - each entry reason;
  - the default `year` from an injected clock;
  - the list with `status` filters and its order;
  - unknown parameters `400`.
- **No cash mutated:** every row and `version` of `ledger_transaction`, `transaction_split`, `acquisition`, `acquisition_cost`, `land_building_allocation`, `ownership`, `property_reference` (the no-op write changes no value) and `tax_classification`, and the count of `audit_record` minus the asset's own, are equal before and after every command of §59.
- **API:** every `400` with its field code; the error mapping of each row above; the DTOs; `ETag` and `Location`; `rate: null` on command responses.
- **Realm isolation:** every route of §59 called with another Realm's asset, PropertyReference, Party or Acquisition id is `404`, and the per-property list shows no foreign asset.

### Counter-checks and mutations

**Counter-checks** (each an assertion that the system refuses or leaves out the thing):
- **a basis, rate or schedule stored on the asset:** the table has no such column, and a body with `basisAmount` or `depreciationRate` is `400`;
- **a completion year guessed:** an asset without a year reads `COMPLETION_YEAR_MISSING` with `band: null` in every year. No default, no value from the Acquisition's or the MRE Property's dates;
- **a rate before 2023:** `NO_APPLICABLE_RULE` for 2000–2022, never 2 %;
- **a changed fact under an old confirmation:** an amended year is never `CONFIRMED` without a new `confirm`;
- **an unconfirmed shorter life used:** `applies: false` until confirmed, and neither rate is shown as usable;
- **"shorter" derived from the rate:** band `A` at 33 years is `USEFUL_LIFE_NOT_SHORTER`, although `100 / 3` is above 33;
- **two buildings for one unit:** refused at the API, the repository and the index;
- **a confirmation lowered silently:** `CONFIRMED` over `ADVISOR_CONFIRMED` is refused.

**Mutations** that must turn the tests red (each applied alone, the suite run, the code restored):
- the band boundary at 2023 made inclusive of 2022, or the 1925 boundary moved to 1924 or 1926;
- the rate of band `C` swapped with `B`;
- `effectiveFrom` moved to 2022-01-01, or the selection falling back to the latest version for an earlier year;
- the bands moved into a constant outside the rule (the parameter test reads them from `TAX_RULES`);
- the shortness check `usefulLifeYears < shorterThanYears` made `≤`;
- the threshold derived from the rate (`usefulLifeYears × ratePercent < 100`) instead of read from `shorterThanYears` (red at band `A`, 33 years);
- the amend's repository rewriting the whole list of entries (delete and re-insert; red on the trigger);
- `domains/depreciation/` importing `TAX_RULES` from `domains/tax-rules/` or `domains/taxation/` (the architecture test);
- the amend's reset of `reviewState` dropped;
- the Depreciation source left out of the start check;
- the Realm filter dropped from the single asset read (`readAsset` in `find`): red, a foreign asset's id answers `404`;
- **equivalent, stays green (kept as a record):** the Realm filter dropped from the asset query of the property's list (`listForPropertyReference`). The PropertyReference is checked in the caller's Realm first (unknown or foreign → `404`), and the composite foreign key `(property_reference_id, mre_realm_id)` (migration 0049, `depreciation_asset_property_reference_fk`) keeps every asset of a PropertyReference in that PropertyReference's Realm, so no data can make the filter matter. The filter stays as defence in depth; no test can turn red on its removal;
- the PropertyReference no-op write dropped from create (the RC concurrency test).

### As implemented (VC-8-01)

- **Code:** the rule `domains/depreciation/rules/de-afa-building-linear.ts` and `DEPRECIATION_RULE_VERSIONS` (`rules/versions.ts`); the asset, its amend and confirm plans, the entries' Acquisition checks and the create fingerprint (`domains/depreciation/asset.ts`); the `rate` block (`domains/depreciation/rate.ts`); the registry kernel `shared/rule-version.ts` and `shared/rule-registry.ts`; `TAXATION_RULE_VERSIONS` (`domains/taxation/rules/versions.ts`); `TAX_RULES` in `domains/tax-rules/index.ts`; migration `0049_depreciation_asset.ts`; `PostgresDepreciationAssetRepository`; the use cases `application/depreciation-assets.ts`; the routes `api/depreciation-assets.ts` and six rows in `api/error-answers.ts`; `main.ts` wires `depreciationAssets`, and the start check takes Depreciation's source by default.
- **Tests:** `domains/depreciation/rate.test.ts` and `asset.test.ts`; `shared/rule-registry.test.ts`; `domains/tax-rules/registry.test.ts`, `load-order-depreciation-first.test.ts`, `load-order-taxation-first.test.ts`; the forbidden module edges in `architecture.test.ts`; `infrastructure/postgres/depreciation-asset-repository.test.ts` (commands, schema past the repository, concurrency, reads, start check, no cash mutated, `up`/`down`); `api/depreciation-assets.test.ts`; `depreciation-asset.e2e.test.ts`. Each mutation listed above was applied alone and the code was restored byte for byte; every one turned the tests red except the one marked **equivalent** (the Realm filter of the per-property list's asset query), which stays green for the reason given there. Notes: the bands moved into a constant are caught by a domain test that passes a registry with other parameters (the band tests read the rule itself); the whole-list rewrite fails on `depreciation_asset_useful_life_open` (`ACQUISITION_CANCELLED`); an import of `TAX_RULES` into `domains/depreciation/` fails the architecture test and the Depreciation-first load-order file (`DEPRECIATION_RULE_VERSIONS is not iterable`, the cycle); the Realm filter of the per-property list is the PropertyReference's: dropping only the asset query's filter is an equivalent mutation (it stays green, since the PropertyReference is checked in the Realm first and the composite key keeps every asset of it in the same Realm; the filter stays as defence in depth), while dropping the single read's filter is red.
- **The legal check:** § 7 Abs. 4 S. 2 EStG was read in the official text on 30.10.2026; 33, 50 and 40 years match (above). The VERIFY marker is resolved here, in data-model §37, phase-8-plan P8-D4 and depreciation.md §3. The other VERIFY point (from when a shorter life applies, phase-8-plan §3, 6) stays VC-8-02's.
- **Decisions where §59 leaves room, and deviations:**
  - **Where the version lists live:** each domain's list of its versions is a module of its own (`domains/taxation/rules/versions.ts`, `domains/depreciation/rules/versions.ts`), exported through the domain's index. Taxation's domain tests build `new RuleRegistry(TAXATION_RULE_VERSIONS)` as a local constant still named `TAX_RULES`, so the rest of each test file is unchanged.
  - **Two Phase-7 tests that list every registered rule** (`api/tax-classifications.test.ts`, `tax-classification.e2e.test.ts`) list six rules now: `DE_AFA_BUILDING_LINEAR` between `DE_82B_DISTRIBUTION` and `DE_ANSCHAFFUNGSNAHE`, and the indexes of the API test shifted by one. No other Phase-7 assertion changed. `shared/rule-registry.test.ts` keeps the constructor, selection and status tests unchanged; its `isRegistered`/`unregistered` test runs on a local registry, and the parts that read `TAX_RULES` (six rules, `DE_CATEGORY_DEFAULTS@1` status, legal basis and source, `isRegistered` of the backend's rules) are in `domains/tax-rules/registry.test.ts`.
  - **The start check's signature:** `checkStoredRuleReferences(db, registry = TAX_RULES, depreciation = new PostgresDepreciationAssetRepository(db))`. It returns the union of both sources, each reference once, Taxation's first. `main.ts` calls it unchanged.
  - **"New or changed" entries (amend, order 4–5)** are those whose stored row would differ in any field (years, evidence, review state, advisor). So confirming an entry by amend re-checks its Acquisition and advisor: an entry of a since-cancelled Acquisition can be kept or removed, but not changed or confirmed (`ACQUISITION_CANCELLED`).
  - **An entry's review state by amend:** an entry whose facts are unchanged keeps its state and advisor when the body names no `reviewState`; when the body names one, the entry takes it with the body's `advisorPartyId` (default none), `CONFIRMED` and `ADVISOR_CONFIRMED` included (confirming an entry is amend's job, §59).
  - **The asset's reset** follows a changed `buildingCompletionYear` only; a change of `sourceReferences` or `notes` keeps the confirmation, as §59 says. A body naming the current state is no change.
  - **The order within step 4 of create:** each check over all entries in the order named: any unknown or foreign Acquisition first (`404`), then any of another PropertyReference (`422`), then any `CANCELLED` (`409`).
  - **`ACQUISITION_NOT_OF_PROPERTY.details.propertyReferenceId`** is the PropertyReference the Acquisition belongs to.
  - **The confirm's advisor** is read before the asset's lock (the lock order) and answered in the order of checks, after `ASSET_NOT_ACTIVE`, `COMPLETION_YEAR_MISSING` and `ADVISOR_CONFIRMED`.
  - **The amend's checks** plan from a read taken after the PropertyReference write (every writer of the asset writes it first, so the read holds); the asset is then locked `FOR UPDATE`, read afresh, planned again, and `If-Match` is checked on that read.
  - **Bodies:** `shorterUsefulLives: null` in an amend removes every entry, as `[]`. More than 20 `sourceReferences` is `INVALID_FORMAT` (as every list of texts), a text over 500 characters too. An unknown key is `400 VALIDATION_ERROR` named by its path (`zzz`, `shorterUsefulLives.0.zzz`; §58X, VC-X-69; until VC-X-69 at `(body)`, inside an entry at the entry), as on every body; an amend naming only an unknown key also reports `(body) REQUIRED`, before it. A `status` filter value that is not `ACTIVE` or `VOID` is `INVALID_FORMAT` at `status.0`. The idempotency fingerprint orders the entries by `acquisitionId`, so their order in the body does not matter.
  - **The `rate` block:** a `VOID` asset with a completion year still shows its band (`ASSET_VOID` says why it is not usable); `band` is `null` only without a year or a rule. An entry's `ACQUISITION_CANCELLED` and `USEFUL_LIFE_NOT_CONFIRMED` are given without a band too; only `USEFUL_LIFE_NOT_SHORTER` needs one.
  - **The table:** `depreciation_asset` keeps `created_by` (every DE table does; it is not in the DTO) and has no `updated_at`. `depreciation_asset_useful_life` has the key `(asset_id, acquisition_id)` and an index on `acquisition_id`.
  - **The guards, beyond §59's list:** `depreciation_asset_useful_life_open` also writes the PropertyReference first itself (BEFORE triggers fire in name order, and `…_touch` sorts after `…_open`), on a delete too; refuses moving an entry to another asset or Acquisition; and refuses a 21st entry. `depreciation_asset_frozen` also refuses a void that changes another field, and lets the no-op write pass. `depreciation_asset_initial` also requires `voided_at` and `void_reason` empty.
  - **AuditRecords:** `CREATED` holds every stored field and the entries; `AMENDED` holds `{ changes: { <field>: { from, to } }, changedEntries?, reviewStateReset? }`, with `reviewState` and `advisorPartyId` in `changes` whenever they changed; `CONFIRMED` holds `{ from, to, advisorPartyId, note }`; `VOIDED` holds `{ reason }`. The actor and both versions are the record's own columns.
  - **The REPEATABLE READ cases** are shown with raw SQL transactions beside the repository (which always runs READ COMMITTED): a snapshot taken before the competing write fails to serialise (`40001`) at its PropertyReference write. The READ COMMITTED test of two creates waits until the second create's own `update "property_reference"` is the blocked statement, so dropping that write turns it red.
  - **"No cash mutated"** is checked in the repository test around every command and both reads; `property_reference` is compared row by row (its no-op write changes no value).
- **The tax-year view's nit (review on #171):** a domain test in `tax-year-view.test.ts` pins the sign of `LOAN_INTEREST_NOT_ATTRIBUTED.interestTotal`: an `OUTFLOW` positive, an `INFLOW` (an interest refund) subtracted, as the code and §58C have it.

### Not in VC-8-01 (pointers)

- **The basis, the start, the first year, the owners, the end and the schedule:** §59A (VC-8-02), including the shared basis function with §58B, `TRANSFER_DATE_MISSING` (VC-X-33; `TRANSFER_DATE_ASSUMED` withdrawn), `DEPRECIATION_METHOD_UNKNOWN` (withdrawn by §59C (VC-X-37), decided by the owner on 2026-11-01; no longer raised since VC-X-37, migration 0053) and the disposal year (P8-D9).
- **Capitalised costs and `SEPARATE_ASSET`:** §59A extended and §59B (VC-8-03), with `DE_AFA_MOVABLE_LINEAR@1`, `subsequentCostStart` and the VAT point (P8-D2, P8-D6).
- **Recorded versions** and their rule references: §60 (VC-8-04).
- **The direction between Depreciation and Taxation:** VC-8-01 adds no import between them (the registry is composed in `domains/tax-rules/`). P8-D11 has Depreciation read the `capitalized` items through Taxation (VC-8-03) and the tax-year view read the schedule through Depreciation (VC-8-05). Both edges together would be a cycle, so VC-8-03's spec decides which one goes through a layer above both (as the registry does here). **Decided by §59B:** neither; the two domains meet only in `infrastructure/postgres/`, each owning the input type it reads, and Taxation → Depreciation is forbidden as well (§59B, "Depreciation, Taxation and infrastructure: no cycle").
- **The AfA in the tax-year view**, the flags' levels and `final`: §58C (VC-8-05).

### Open questions for review

1. **The shorter useful life per Acquisition, on the asset** (as rows of the asset, amended as a whole list). P8-D1 lists it among the asset's fields, and P8-D4 (a) says "per Acquisition component". This spec does both. The alternative, one life for the whole building, would let one buyer's appraisal set another buyer's rate.
2. **An unconfirmed asset or shorter life feeds no figure** (`ASSET_NOT_CONFIRMED`, `USEFUL_LIFE_NOT_CONFIRMED`), in the same way as the allocation (data-model §15). The alternative is to compute with an open flag. The year would then show a figure but could still not be final.
3. **`usefulLifeYears` in whole years (1–99).** An appraisal that states months would be entered rounded down by the user, which gives a higher rate. The alternative is years and months, i.e. a rate of `12/m`.

---

# 59A. Depreciation Schedule of the Purchase (VC-8-02, spec)

**Status:** implemented (VC-8-02). No migration: the schedule is a read and stores nothing. The deviations and interpretations are listed under "As implemented (VC-8-02)" below.

### Decided on 2026-10-31: historical cases and the disposal year (amends this section)

The project owner answered open questions 2 and 3 on 2026-10-31 (in the session, with a legal reading of § 7 Abs. 4, Abs. 5 EStG and R 7.4 Abs. 8 EStR). The principle: **DE prefers not to compute over a plausible but wrong figure.** A figure that cannot be derived is `null` with a machine-readable reason, **never 0.00** (0.00 would claim that the AfA was computed and is nil). The bullets of this section that the decisions change are amended in place below; this list is the summary.

- **The rule is chosen from the facts, never from the purchase date or the year computed.** For the linear building AfA the rate follows the building's **completion year** (§ 7 Abs. 4 S. 1 Nr. 2 EStG: 2.5 % before 1925, 2 % 1925–2022, 3 % from 2023), and the rule version is the one in force in the year computed (§58). The purchase date selects nothing; it only decides whether a historical method may have been applied (below). The building type is fixed by scope: a building of a private landlord's assets that is not a business building (S. 1 Nr. 2); business buildings (Nr. 1) are out of scope (P8-D13).
- **Years 2006–2022 are computed** with a new earlier version of the rule (below, "The rule versions"), carrying the same two rates and the thresholds of S. 2 under the lettering in force then. Each such year carries the open flag **`HISTORICAL_RULE_TO_VERIFY`** while that version's parameter `verified` is false: the figure is shown but provisional, and the year can never be final until the tax advisor confirms the earlier version (beratungsfragen.md §4).
- **A component whose start or contract date lies before 2006-01-01 is not computable in any year**, reason **`HISTORICAL_RULE_NOT_SUPPORTED`** (open) with `details: { contractDate, startDate, supportedFrom: "2006-01-01" }`. Before 2006 a degressive building AfA by § 7 Abs. 5 EStG (its historical scales by Bauantrag, obligatory purchase contract, completion and residential use; H 7.4 EStH) may have been applied and still runs, and for purchases in the Beitrittsgebiet before 1 July 1990 the basis has its own rules. DE knows neither the method applied so far nor these facts, and **never switches a running history to a method it supports**. The residual value of the later years depends on the earlier ones, so no year is computed.
- **A new building bought in its completion year** (the component's first year equals the completion year) from the completion year **2018** on is not computable, reason **`DEPRECIATION_METHOD_UNKNOWN`** (open) with `details: { completionYear, firstYear }`. Such a buyer may have claimed the degressive AfA of § 7 Abs. 5a EStG (completion from 2023) or the special AfA of § 7b EStG (from 2018), which change every later year (§ 7a Abs. 9 EStG). DE does not record the method applied per purchase; recording it with evidence was backlog **VC-X-32**, closed on 2026-11-01 as merged into VC-X-37 (§59C open question 1, decided by the owner on 2026-11-01). This replaces the informative `DEGRESSIVE_AFA_MAY_APPLY` of P8-D13: an unknown method now stops the figure instead of annotating it. **Withdrawn by §59C (VC-X-37), decided by the owner on 2026-11-01** (§59C open question 2): every purchase needs a confirmed `STANDARD` method entry, and this case reads `DEPRECIATION_METHOD_NOT_CONFIRMED` with `newBuildingInCompletionYear: true` until one is confirmed; since VC-X-37 (migration 0053) the code no longer raises `DEPRECIATION_METHOD_UNKNOWN`.
- **The disposal year (P8-D9; open question 3, decided: the proposal):** computed pro rata by months up to the **transfer of economic ownership** (Nutzen und Lasten, Gefahr; R 7.4 Abs. 8 EStR), never the notarial date. The month of the transfer counts in full for the seller (`endMonthCounts` true; e.g. a transfer on 15 November gives the seller 11/12). Until the tax advisor confirms the rule (`end.disposal.verified` false) the owner's year carries the open flag `DISPOSAL_YEAR_TO_VERIFY`: the figure is **provisional**.
- **Without the transfer date there is no disposal-year figure:** when no `CONFIRMED` Acquisition of a buyer with an `economicTransferDate` gives the cut-off, the owner's year in which the tenure ends (or the share falls) is **not computable**, reason **`DISPOSAL_DATE_MISSING`** (open) with `details: { validUntil, buyerAcquisitionId }`. The years before it are computed; nothing follows it. This replaces the computed fallback `END_DATE_ASSUMED`, which is withdrawn. The same holds for an inheritance or a gift, where DE has no buyer's date either (the successor's AfA stays out of scope, P8-D13).
- **The calculation status of every figure** (new field `calculationStatus` on each component year and each owner's year):
  - `NOT_CALCULABLE`: `amount`, `cumulative` and `residualValue` are `null`; `reasons` names why;
  - `PROVISIONAL`: computed, but an **open** flag rests on it (e.g. `HISTORICAL_RULE_TO_VERIFY`, `DISPOSAL_YEAR_TO_VERIFY`; the start without `economicTransferDate` is `NOT_CALCULABLE`, `TRANSFER_DATE_MISSING`, VC-X-33);
  - `CALCULATED`: computed, with informative flags at most.
  A component year is `NOT_CALCULABLE` when any of its owners' years is (the other owners' figures are still shown), else `PROVISIONAL` when any is, else `CALCULATED`. **Final** is not a status of the schedule: a year becomes final only in the tax-year view, once a version is recorded and no open flag rests on it (P8-D10, §58C, §60). Every view that sums these figures inherits the provisional or missing state (§58C's `final`).
- **The project owner's vocabulary** maps to the codes of this spec as follows: `MISSING_COMPLETION_DATE` is `COMPLETION_YEAR_MISSING` (§59); `HISTORICAL_RULE_NOT_SUPPORTED` and `UNKNOWN_DEPRECIATION_METHOD` are `HISTORICAL_RULE_NOT_SUPPORTED` and `DEPRECIATION_METHOD_UNKNOWN` (above); `MISSING_HISTORICAL_CONTRACT_DATE` cannot occur (`contractDate` is required on every Acquisition, §27.1); `MISSING_BUILDING_TYPE` cannot occur (the type is fixed by scope, above). The audit of an executed calculation (rule version, legal basis, method, rate, inputs, date) is §60's recorded version, which stores the inputs, each year's rule reference with its hash and the actor and time (VC-8-04).
- **Unchanged and still open:** the start without `economicTransferDate` stays the assumption from the contract date with the open flag `TRANSFER_DATE_ASSUMED` (P8-D5), so that year is provisional; whether the start should be not computable instead, as the disposal year now is, is open question 6. **Superseded (2026-10-31, second set; open question 6):** the start without `economicTransferDate` is not computable (`TRANSFER_DATE_MISSING`).

### The rule versions (decided 2026-10-31)

- **`DE_AFA_BUILDING_LINEAR@1` becomes the earlier version**, `effectiveFrom` 2006-01-01, `effectiveTo` 2023-01-01: the lettering of § 7 Abs. 4 S. 1 Nr. 2 EStG before the JStG 2022, band `A` 2 % (completed after 31.12.1924, Buchst. a, `shorterThanYears` 50) and band `B` 2.5 % (completed before 1.1.1925, Buchst. b, `shorterThanYears` 40), and `verified: false`. **Today's version** (3 % / 2 % / 2.5 %, bands `A`/`B`/`C`, thresholds 33/50/40) becomes **`@2`**, from 2023-01-01, unchanged otherwise.
- **Why renumber, not a version 0 or a second rule code:** the registry requires positive versions whose periods follow their numbers (`shared/rule-registry.ts`, §58), so an earlier period needs the lower number. Nothing stored refers to `DE_AFA_BUILDING_LINEAR@1` yet: VC-8-01 stores no rule reference (its start-check source returns `[]`), and recorded versions are VC-8-04's. The start check proves it at the first start after the change. A second rule code would split one statute over two codes.
- **A band letter names a different band in each version.** Each year's `rule` in the schedule therefore carries `band` and `legalBasis` beside `ruleCode` and `version`, and the component's `rate` shows the version of the last year of the range. The rates of a building do not change at 2023 (a building completed before 2023 is 2 % or 2.5 % in both), so the month cap and the remainder are the same as with one version.
- **Before implementing, VC-8-02 reads the text in force 2006–2022** in an official or citable source (the JStG 2022, BGBl. I S. 2294, Art. 1, which lettered the 3 % band in) and records the result here and in `depreciation.md` §3, as VC-8-01 did for today's text. The tax advisor's confirmation (`verified` true) is a new version, as every change after VC-8-04 freezes the rules (§60).
- **Read on 31.10.2026, before VC-8-02 was implemented:** the official consolidated text of gesetze-im-internet.de, read in its mirror `github.com/bundestag/gesetze` (`e/estg/index.md`) at the states of 02.07.2012 (commit `8e9e7a10`) and 13.02.2022 (commit `79bdc90d`), gives S. 1 Nr. 2 as „a) nach dem 31. Dezember 1924 fertiggestellt worden sind, jährlich 2 Prozent, b) vor dem 1. Januar 1925 fertiggestellt worden sind, jährlich 2,5 Prozent“ and S. 2 as „… in den Fällen des Satzes 1 Nummer 2 Buchstabe a weniger als 50 Jahre, in den Fällen des Satzes 1 Nummer 2 Buchstabe b weniger als 40 Jahre …“. BT-Drs. 20/3879 (S. 88: „Bisher … nach dem 31. Dezember 1924 … 2 Prozent; bei Fertigstellung vor dem 1. Januar 1925 mit 2,5 Prozent“), BT-Drs. 20/4729 (S. 32, the enacted wording of the JStG 2022) and BT-Drs. 20/8628 (Art. 3: S. 2 relettered with effect from 01.01.2023) agree. `@1` matches; nothing was corrected. **Not read directly:** a state from 2006–2011 itself (the mirror starts on 02.07.2012; buzer.de, the BMF's EStH and web.archive.org were not reachable). That Nr. 2 and S. 2 are unchanged from 2006 is inferred from the two states read and the explanatory memorandum, which is one more reason `verified` stays false (`depreciation.md` §3).
- **`degressiveHint` is dropped** from `@2`'s parameters; both versions carry `methodUnknownFromCompletionYear: 2018` (above) instead. `DEGRESSIVE_AFA_MAY_APPLY` is withdrawn.

### Resolved by the tax review (2026-11-01)

The tax review of 01.11.2026 (`docs/germany/pruefbericht-2026-11-01.md`), **mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01**, answers some of the VERIFY points of this section and of §59B. By §60 open question 11 (decided 2026-10-31, third set) the AfA rule versions take these answers **in the same version** before the first productive enablement; the pinned hashes in `infrastructure/hashing/frozen-rules.test.ts` were updated explicitly in the same commit. `DEPRECIATION_RECORDING_ENABLED` stays `false`: nothing here enables recording. Only what the report's section "Nach Bestätigung auflösbare VERIFY-Punkte" lists as resolvable now is resolved:

| Flag / note | Parameter | Change | Report |
|---|---|---|---|
| `HISTORICAL_RULE_TO_VERIFY` | `DE_AFA_BUILDING_LINEAR` `verified` | split from one boolean into `{ rates, shorterUsefulLifeThresholds }`. `@1` and `@2`: both `true` (`@1`'s thresholds since the owner's decision of 2026-11-01, below). The flag is raised on a year while `rates` is false, and on a year computed with a shorter useful life (`kind: SHORTER_USEFUL_LIFE`, a purchase's rate or an item part's) also while `shorterUsefulLifeThresholds` is false. So a 2006–2022 year, at a band rate or at `1/n`, is `CALCULATED` as far as this flag goes | Frage 1 confirms the rates by the completion year. Frage 8 confirms the thresholds < 33 / < 50 / < 40 in today's lettering; that < 50 / < 40 held in 2006–2022 it does not say expressly, and DE has not read the text of 2006–2011 directly (`depreciation.md` §3), hence the narrower parameter. **Decided by the owner on 2026-11-01:** Frage 8 covers `@1`, since `@1` has only the two bands of 50 and 40 years; `shorterUsefulLifeThresholds` is `true` in `@1`, with a new pinned hash (§60 open question 11). Frage 8 is itself only partly matched (VC-X-41). The delimitation of other methods (§ 7 Abs. 5, 5a, § 7b, §§ 7h/7i) was never part of `verified` (`@2` was `true` without it) and stays VC-X-37 |
| `DISPOSAL_YEAR_TO_VERIFY` | `end.disposal.verified` (also `DE_AFA_MOVABLE_LINEAR@1`, whose `end` is the building rule's) | `true`; `legalBasis` cites the review | Frage 4: the month of disposal counts in full for the seller |
| `SHARE_REDUCTION_SPLIT_TO_VERIFY` | new `shareReduction: { method: "PRO_RATA_ALL_COMPONENTS", verified, legalBasis }` in both versions (before, the flag was raised unconditionally) | `verified: true`; the flag is raised only while it is false | Frage 11: pro rata across all purchases (50 % of 100,000 and 160,000 sold → 130,000 remain). A schedule-level reference test mirrors that example (`schedule-tenure.test.ts`) |
| the gross amount (`basis.capitalizedItemAmount: GROSS_LINE_AMOUNT`, the purchase basis "Gross amounts" above) | none (a VERIFY note in the text, no flag) | the notes and the type's comment say confirmed | Frage 10: non-deductible input VAT belongs to AK/HK, within the scope without a VAT option |

The flag codes stay defined and open (a test registry with the parameter false raises each again; the tax-year view's lists of open codes are unchanged). **Not resolved here** (partial or contradicted by the report): `SUBSEQUENT_COST_START_TO_VERIFY`, `SUBSEQUENT_COST_END_TO_VERIFY`, `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`, `USEFUL_LIFE_START_TO_VERIFY`, `DUE_DATE_ASSUMED`, `DATE_IS_BOOKING_DATE`, `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`, `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`, `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`, `LATER_ITEM_TO_VERIFY`. ACC8's 2027 and 2028 therefore stay open by `SUBSEQUENT_COST_START_TO_VERIFY` alone.

Decisions P8-D2, P8-D3, P8-D5, P8-D8, P8-D9 and P8-D10 of `docs/development/phase-8-plan.md`, as decided on 2026-10-30 (AGENTS.md §17, ADR-010, ADR-041; `docs/germany/depreciation.md` v0.2 §1, §3, §5, §7, §8; `verification-checklist.md` B1–B3, B5–B7). The schedule is the AfA of the building asset of §59, **per purchase and per owner**, for every year: the basis of each `CONFIRMED` Acquisition, its start, its rate, its months, each year's amount, the residual value (Restbuchwert), and which owner each cent belongs to. It is **computed on every read** from the Acquisition, its costs, its allocation, its Ownerships, the asset and the rule (P8-D10, decided: computed on read, recorded as versions by VC-8-04). It writes nothing: no cash, no split, no schedule row, no AuditRecord (AGENTS.md §17, ADR-006). VC-8-02 covers the purchase only (P8-D2 (1)). Capitalised costs and separate assets are VC-8-03's (extension points below), recorded versions are VC-8-04's (§60), and the AfA in the tax-year view is VC-8-05's (§58C).

### Route

```text
GET /api/v1/depreciation-assets/{assetId}/schedule[?from=&to=&ownerPartyId=]      (VC-8-02, §59A)
```

- **Domain owner:** Depreciation (`domains/depreciation/`, P8-D11). It reads the asset itself, and the Acquisitions, their costs, payments and allocations, the Ownerships and the Parties through the Acquisition, Ownership and Party domains (never their tables from Depreciation code; the repository reads them in one snapshot, as §58C's `taxYearSnapshot`). **Authorization:** the caller's Realm, as every DE route. Every row read belongs to it (composite foreign keys); an Acquisition, Ownership or Party of another Realm never appears.
- **The route is the asset's**, as the plan names it (P8-D10, backlog VC-8-02) and §59's route list already shows. The property-level entry point for a year is the tax-year view (§58C, VC-8-05), which reads this derivation through the Depreciation domain's index; a second route `GET /property-references/{id}/depreciation-schedule` would duplicate it.
- **Path and query** (strict; an unknown query parameter is `400`):
  - `assetId`: the asset (UUID);
  - `from`, `to`: integers 2000–2100, as §58C's `year` (`400 INVALID_FORMAT` for anything but digits, `400 OUT_OF_RANGE` outside). `to` < `from` is `400 OUT_OF_RANGE` at `to`. **Defaults:** `from` is the earliest start year of the listed components (below), else today's year (Europe/Berlin, the server's clock, as §59's `year`); `to` is the last year in which a computable component has AfA, else today's year; both clamped to 2000–2100, and `to` is at least `from`. `range.truncated` is true when the default `to` was clamped to 2100 while a computable component has AfA after it;
  - `ownerPartyId` (UUID, optional): the owner level. Without it, the property level.
- **Order of checks:**
  1. `400` (the malformed `assetId`, `from`, `to`, `ownerPartyId`, an unknown parameter), all field errors at once;
  2. the asset unknown or of another Realm → `404` (`DepreciationAssetNotFoundError`, `details.assetId`);
  3. `ownerPartyId` names no Party of the caller's Realm → `404` with `details.ownerPartyId` (`OwnerPartyNotFoundError`, as §58C);
  4. the Party is **not an owner of the asset's PropertyReference** → `422 NOT_AN_OWNER` with `details: { ownerPartyId, propertyReferenceId }`. It is an owner when it holds, at any time, a `VALID` Ownership of the PropertyReference, or is a buyer of a listed component. An `INACTIVE` Party is an owner like any other;
  5. `200` with the schedule. A `VOID` asset, a missing completion year or an unconfirmed fact is **not** an error: the schedule answers with its reasons (a read never fails for want of a figure, §59).
- **One snapshot:** the read is one `REPEATABLE READ READ ONLY` transaction (P8-D14): the asset and its `shorterUsefulLives`, the PropertyReference, its Acquisitions that are not `CANCELLED` with their parties, `ACTIVE` costs, counting payments and current allocation, and every `VALID` Ownership of the PropertyReference. No MRE call.
- **No `ETag`:** a derived read carries no version `ETag` (as §55, §58C); Express's own weak `ETag` remains.
- **`computedOn`:** today in Europe/Berlin. The figures do not depend on it; only the default range does.

### The components (P8-D2 (1))

- **One component per purchase:** each Acquisition of the asset's PropertyReference that is
  - `CONFIRMED` (computable when nothing below stops it); or
  - `DRAFT` with at least one `VALID` Ownership carrying its id (listed, never computed: `ACQUISITION_NOT_CONFIRMED`). A purchase recorded this far is real but unconfirmed, and the user should see that it is missing from the AfA. A `DRAFT` without Ownerships is an alternative under negotiation (§27.1) and is not listed. A `CANCELLED` one never is.
- **`componentId`** is `ACQUISITION:{acquisitionId}`, and **`kind`** is `ACQUISITION`. VC-8-03 adds `kind` `CAPITALIZED_ITEM` with `componentId` `{sourceType}:{sourceId}:{sourcePosition}` (the extension point, below).
- **Order:** by start date, then `acquisitionId`.

### The basis of a component: one function with §58B (P8-D2, P8-D3; B5)

- **The building's acquisition cost exactly as the anschaffungsnahe check computes it** (§58B): `basisAmount` = (`purchasePrice` + the `ACTIVE` acquisition costs except the excluded categories) × `buildingAmount` / `totalAllocableAmount` of the **current** allocation (§27.3), **rounded half-up to the cent once**. Land never enters: only `buildingAmount` scales the basis (B5; depreciation.md §1). Expected cost amounts are used, not paid ones (§27.4: the economics of the acquisition, not its cash).
- **One function, extracted** (P8-D2): there is no such function on `main` today. `checkAnschaffungsnahe` (`domains/taxation/anschaffungsnahe.ts`) computes the basis **inline** (the block after the comment "The building's acquisition cost", lines 218–225 at the merge of #177, the `CheckBasis` built from it at 226–237, and the reasons `ACQUISITION_NOT_CONFIRMED` … `NO_BUILDING` at 239–249). VC-8-02 **extracts** that code, unchanged in its arithmetic, into a new function `buildingAcquisitionCost` in the Acquisition domain (`domains/acquisition/building-cost.ts`, exported through `acquisition/index.ts`), and `checkAnschaffungsnahe` then **calls** it. Depreciation may not import Taxation (VC-8-01's forbidden edge), and Taxation already imports the Acquisition domain (`largestRemainder`, `domains/taxation/tax-year-view.ts:2`), so the Acquisition domain is the one place both reach. The function takes the Acquisition's `status` and `purchasePrice`, its costs (`category`, `amount`), its current allocation (`id`, `reviewState`, `totalAllocableAmount`, `buildingAmount`) and the **excluded cost categories as a parameter** (AGENTS.md §16: no constant), as input types of its own in `building-cost.ts` (Taxation's `CheckAcquisition` and `CheckAllocation` stay where they are and satisfy them structurally), and returns `{ basisAmount, purchasePrice, acquisitionCosts, excludedCosts, allocation, reason }`. `checkAnschaffungsnahe` calls it with `DE_ANSCHAFFUNGSNAHE@1`'s `excludedCostCategories` (default `FINANCING_RELATED` without a rule, as now), builds its `CheckBasis` from the result and keeps `NO_APPLICABLE_RULE` in front of the function's reason; the schedule calls it with `DE_AFA_BUILDING_LINEAR@1`'s `basis.excludedCostCategories` (below). **The 15 % check's behaviour does not change, and its tests (the domain tests in `domains/taxation/weg-spending.test.ts`, `infrastructure/postgres/tax-weg-repository.test.ts`, `api/tax-classifications.test.ts`, `tax-weg.e2e.test.ts` and `phase-7-acceptance.e2e.test.ts`; there is no `anschaffungsnahe.test.ts`) stay as they are, unchanged and green.**
- **What the extraction needs, and where it goes** (each claim checked against `main` at the merge of #177; the move list is below, "Moves and module edges"):
  - **the cent helpers:** the basis uses `centsOf`, `moneyOfCents` and `divideHalfUp` from `domains/taxation/cents.ts`. They are not exported by `domains/taxation/index.ts` (the architecture test refuses a deep import from another domain), and importing them through it would make a cycle Acquisition ↔ Taxation. So `cents.ts` moves **as a whole** (also `divideHalfEven`, `decimalOf`) to the shared kernel, `shared/cents.ts`, next to `Money`, exported through `shared/index.ts`. It uses only `Money` (`import { Money } from '../../shared/index.js'` becomes `./money.js`), so `shared/`'s allowed imports (no layer, packages `decimal.js` and `zod` only, `architecture.test.ts`) are kept. Its four importers in Taxation change their import line only;
  - **the ownership periods:** `continuousOwners()` (below, "Per owner") takes `OwnershipPeriod[]` and returns `DistributionOwnership[]`, both declared in `domains/taxation/distribution-82b.ts`. They move with it to the Ownership domain;
  - **`largestRemainder`** is already in the Acquisition domain (`domains/acquisition/owner-allocation.ts:69`, exported at `acquisition/index.ts:73`): nothing moves. The Acquisition domain's own `toCents` and `fromCents` (`owner-allocation.ts:93`, `:98`) stay as they are; merging them with `shared/cents.ts` is not VC-8-02's.
- **The function's reasons**, in this order (the first that applies; the check keeps its own `NO_APPLICABLE_RULE` in front, as now):
  - `ACQUISITION_NOT_CONFIRMED`: a `DRAFT` (§27.4: only `CONFIRMED` feeds Phases 7 and 8);
  - `NO_ALLOCATION`: no current allocation;
  - `ALLOCATION_NOT_CONFIRMED`: the current allocation is `UNREVIEWED` or `NEEDS_REVIEW` (data-model §15: "only confirmed allocation should feed canonical depreciation calculations"). The basis is still shown, so the user sees what confirming would give;
  - `NO_BUILDING`: `buildingAmount` is 0.00 (undeveloped land, §27.3). Nothing to depreciate.
- **Gross amounts** (P8-D2): the costs and the price are entered as agreed and invoiced, so the basis is gross. For a private landlord without a VAT option, non-deductible input VAT belongs to the acquisition cost (§ 9b Abs. 1 EStG; reviewer input on #173; confirmed by the Prüfbericht 01.11.2026, Frage 10, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01: no longer VERIFY). A landlord who opted under § 9 UStG would need the net amounts; that case is out of scope (P8-D13), and DE records no such option.
- **`FINANCING_RELATED`** is excluded (taxation.md §6, A6: not acquisition cost), as in the check. `OTHER` counts, as in the check (the VERIFY point of P8-D2 stays the user's: DE records the category, it does not judge it). **To be superseded by §59D (VC-X-42, specified, not implemented):** a `NOTARY`, `LAND_REGISTRY` or `OTHER` cost enters only with a confirmed classification as a cost of the transfer of ownership; unclassified, the basis is not computable (tax review of 2026-11-01, questions 10 and 24).
- **The allocation as entered** (P8-D3, decided option 1): its `method` and sources are shown, never recomputed (A3, E2). A superseding allocation changes the basis of every year from the start; a recorded version that differs shows it (VC-8-04).
- **A test asserts** that for every Acquisition of the e2e scenarios the schedule's `basis.amount` equals the check's `basis.basisAmount` (§58B) for the same snapshot, and a registry test that both rules' excluded categories are equal.
- **`ACQUISITION_COST_UNPAID`** (informative, P8-D2): an `ACTIVE` cost whose `paymentStatus` (§27.2) is not `PAID`. It changes nothing: the basis uses the expected amount.

### Moves and module edges (P8-D11)

VC-8-02 adds the edges Depreciation → Acquisition, Depreciation → Ownership and Taxation → Ownership, and keeps every existing one. Today Acquisition and Ownership import `shared/` only, and Taxation imports Acquisition (`largestRemainder`). The architecture test does not forbid cycles in general, so the two edges that would close a cycle with Taxation are forbidden explicitly.

- **Moved** (the code unchanged, only its home and its imports):
  - `domains/taxation/cents.ts` → `shared/cents.ts` (`centsOf`, `moneyOfCents`, `divideHalfUp`, `divideHalfEven`, `decimalOf`), exported through `shared/index.ts`;
  - `continuousOwners`, `OwnershipPeriod` and `DistributionOwnership` from `domains/taxation/distribution-82b.ts` (lines 28–69) → `domains/ownership/tenure.ts`, exported through `domains/ownership/index.ts`. The returned type is named `ContinuousOwnership` there; `distribution-82b.ts` keeps `export type DistributionOwnership = ContinuousOwnership` for `distribute()` and `treatment-effects.ts`, so neither changes beyond that line.
- **New:** `domains/acquisition/building-cost.ts` and `building-cost.test.ts` (the extracted function, above), exported through `domains/acquisition/index.ts`; `domains/depreciation/schedule.ts` and its test; the repository read, the use case and the route of this section.
- **Changed, import lines only:**
  - `domains/taxation/anschaffungsnahe.ts:2`, `distribution-82b.ts:3`, `tax-year-view.ts:7`, `weg-sources.ts:3`: the cent helpers from `../../shared/index.js`;
  - `domains/taxation/tax-year-view.ts:10`: `continuousOwners` and `OwnershipPeriod` from `../ownership/index.js` (`distribute`, `partOf`, `Distribution` stay from `./distribution-82b.js`);
  - `domains/taxation/distribution-82b.ts`: imports `ContinuousOwnership` from `../ownership/index.js` for the alias;
  - `domains/taxation/index.ts:99–100`: no longer re-exports `continuousOwners` and `OwnershipPeriod` (`DistributionOwnership` stays, as the alias);
  - `infrastructure/postgres/tax-property-context.ts:20–21`: `continuousOwners` and `OwnershipPeriod` from `domains/ownership/index.js` (`OwnershipSpan` and `ownersOn` unchanged);
  - the tests `domains/taxation/tax-year-view.test.ts:8` and `weg-spending.test.ts:6`: `continuousOwners` from `../ownership/index.js`.
- **Changed, behaviour:** `domains/taxation/anschaffungsnahe.ts` only, where the inline basis becomes the call to `buildingAcquisitionCost` (above). Nothing else in Taxation changes; the check's results are byte for byte the same.
- **`architecture.test.ts`:** two entries added to `forbiddenEdges`, beside VC-8-01's Depreciation → Taxation:
  - `domains/acquisition` → `domains/taxation` ("Taxation imports Acquisition; the basis function is shared through Acquisition, §59A");
  - `domains/ownership` → `domains/taxation` ("Taxation imports Ownership; the tenure is shared through Ownership, §59A").
  The `it` that scans every domain file names them and asserts that a file of each module exists; the `it.each` of refused imports gains `['domains/acquisition/probe.ts', '../taxation/index.js']` and `['domains/ownership/probe.ts', '../taxation/index.js']`; the allowed list gains `['domains/taxation/probe.ts', '../acquisition/index.js']`, `['domains/taxation/probe.ts', '../ownership/index.js']`, `['domains/depreciation/probe.ts', '../acquisition/index.js']` and `['domains/acquisition/probe.ts', '../../shared/index.js']`. A deep import of `../taxation/cents.js` from Acquisition is already refused by the layer rule (`deep-imports`).

### The asset, the rate and the rule (§59, P8-D4)

- **The asset's reasons** (§59's `rate.reasons` without `NO_APPLICABLE_RULE`, which is per year here): `ASSET_VOID`, `COMPLETION_YEAR_MISSING`, `ASSET_NOT_CONFIRMED`. While one holds, **no component is computed**: the basis is shown, the amounts are `null`, and the schedule's `reasons` name it. Never a default completion year (§59's counter-check).
- **The rate of a year** is §59's `rate` for that year: the band's `ratePercent` of the rule version selected for the year, as an exact fraction (`"2"` → `1/50`), or for a component whose Acquisition has an entry in `shorterUsefulLives`:
  - the entry `applies` (§59): `1/usefulLifeYears`, flagged `SHORTER_USEFUL_LIFE` (informative);
  - the entry is not confirmed: the component is not computable (`USEFUL_LIFE_NOT_CONFIRMED`, §59: neither rate is a fact yet);
  - the entry is not shorter than the band's threshold: the band's rate, flagged `USEFUL_LIFE_NOT_SHORTER` (open: the user claimed a life the statute does not treat as shorter, §59).
- **From when a confirmed shorter life applies** is not covered by `depreciation.md` (phase-8-plan §3, 6, **VERIFY**; §59 leaves it to VC-8-02). **The schedule applies it from the component's start.** When `evidence.date` lies after 31 December of the component's first year, the component carries `USEFUL_LIFE_START_TO_VERIFY` (open) with `details: { evidenceDate, firstYear }`, so the year is never final on this choice. When the evidence is dated in the first year, both readings agree and nothing is flagged. **Specified by §59G (VC-X-41, not implemented):** the tax review (questions 8 and 9) rejects the retroactive `1/n`; §59G keeps the band's rate before the evidence year and spreads the residual value from it, withdrawing `USEFUL_LIFE_START_TO_VERIFY`.
- **`HISTORICAL_RULE_NOT_SUPPORTED`** (decided 2026-10-31, above): a component whose start or contract date lies before 2006-01-01 is **not computable in any year**. Years 2006–2022 are computed with `DE_AFA_BUILDING_LINEAR@1` and flagged `HISTORICAL_RULE_TO_VERIFY` (open) while it is unverified. **`NO_APPLICABLE_RULE`** remains for a year without any version (none from 2006 on), with `details: { yearsWithoutRule }`.
- **The rule version of a year** is selected on 1 January of that year (§58), and every year names it.
- **`DEPRECIATION_METHOD_UNKNOWN`** (open, decided 2026-10-31, above): the component's first year equals the completion year, and the completion year is at least the rule's `methodUnknownFromCompletionYear` (2018). The component is not computable: § 7 Abs. 5a or § 7b EStG may have been claimed (B4). Replaces the informative `DEGRESSIVE_AFA_MAY_APPLY`. **Withdrawn by §59C (VC-X-37), decided by the owner on 2026-11-01** (§59C open question 2; implemented by VC-X-37, migration 0053): every purchase needs a confirmed method entry that is `STANDARD` (`DEPRECIATION_METHOD_NOT_CONFIRMED`, `DEPRECIATION_METHOD_NOT_SUPPORTED`). Since VC-X-37 the code no longer raises this reason.

### The start and the first year (P8-D5; B6)

- **The start date** is the Acquisition's `transferDate` (§27.1, P2-D6): `economicTransferDate`, the transfer of economic ownership (Nutzen und Lasten, B6; depreciation.md §5).
- **Without `economicTransferDate`** the component has **no start** and is **not computable**, reason **`TRANSFER_DATE_MISSING`** (open) with `details: { contractDate }`, in every year: no substitute start from the contract date, the amounts `null`, never 0.00 (open question 6, decided 2026-10-31; VC-X-33). `TRANSFER_DATE_ASSUMED` is withdrawn. §27.1's `transferDate` (the `contractDate` while `economicTransferDate` is unset) stays the day the buyers' Ownerships begin; it is never the AfA's start.
- **The start month counts in full** (§ 7 Abs. 1 S. 4 EStG: less 1/12 for each **full** month before the month of acquisition; B6). The first year therefore has 13 − (start month) twelfths: a transfer on 1 January gives 12/12 of that year and nothing of the year before, one in April 9/12 (depreciation.md §5), one in July 6/12, one on 31 December 1/12.
- **The year of AfA** is the calendar year of the months it covers (P8-D5). § 11 EStG and the 10-day rule do not apply.

### The arithmetic: exact, one rounding per owner and year (P8-D8, P8-D9)

Every amount is computed in integer cents and exact fractions (`bigint`, never floating point; AGENTS.md §20), as §27.4 and §58C do.

- **The owners' bases.** The component's buyers are the `VALID` Ownerships carrying its id (§27.4). Each buyer's weight is `share / acquiredShare`, and the owner's basis `b_i` is `largestRemainder(basisCents, weights)` (`domains/acquisition/owner-allocation.ts`, ties by `ownerPartyId` ascending, as §27.4). So the owners' bases sum to the component's basis exactly, each within one cent of `basis × w_i`.
- **The months of an owner.** An owner's AfA runs month by month from the start month while the owner's **tenure** holds the bought share (below). Month `j` (1, 2, … from the start month) depreciates, of the owner's basis, the still-held fraction `f_j` times `min(rate_j / 12, max(0, 1 − Σ_{k<j} rate_k / 12))`. `rate_j` is the rate of month `j`'s year. The last month takes what is left, so the cumulative AfA of a part never exceeds its basis. With the rates of `DE_AFA_BUILDING_LINEAR@1` the number of months is whole (2 % → 600, 2.5 % → 480, 3 % → 400, `1/n` → 12·n), so the remainder falls into the last year, as depreciation.md §7 says ("bis Restbuchwert 0").
- **The exact cumulative AfA** of owner `i` to the end of year `Y`, `C_i(Y)`, is the sum of those monthly amounts up to December of `Y`, an exact fraction of cents.
- **Cumulative rounding** (P8-D8): the owner's amount of `Y` is `round(C_i(Y)) − round(C_i(Y − 1))`, with `round` **half-up to the cent**, as every Money rounding of the codebase (`divideHalfUp`, §58B's basis). The amounts are never negative (`C_i` does not decrease), no year drifts, and over the whole life they sum to `round(C_i(end))`, which is `b_i` when the part is held to the end (`b_i` is whole cents). Example (synthetic): a basis of 1,000.01 at 2 % from January: the exact annual amount is 20.0002. Year 1 is 20.00, year 25 is 20.01 (`round(500.005) − round(480.0048)` = 500.01 − 480.00), and the 50 years sum to exactly 1,000.01. Rounding each year separately would give 20.00 fifty times, 0.01 short.
- **The component and the property are summed, never distributed** (P8-D8, §27.4's F4b): the component's amount of a year is the sum of its owners' amounts, and the property's the sum of its components'. So the owners sum to the property to the cent by construction. `notOwned` is `null` in VC-8-02: a purchase component belongs to its buyers only. VC-8-03's capitalised items can have a `NOT_OWNED` part (P8-D8); the field is in the shape now so the shape does not change.
- **The residual value** (Restbuchwert) of a part at the end of `Y` is `b_i − round(C_i(Y))`; of a component and the property, the sum. Derived and shown, never stored (depreciation.md §7). It is the AfA's residual, not a gain computation (§ 23 EStG is out of scope).

### Per owner: the tenure, a reduced share, the end (P8-D8, P8-D9)

- **The tenure** is §58C's: the continuous run of `VALID` Ownerships of the Party on this PropertyReference that holds the component's start date (a share changed by §26.2 without a sale does not end it). `continuousOwners()` moves from `domains/taxation/distribution-82b.ts` to the Ownership domain (`domains/ownership/tenure.ts`, exported through its index) **with its types** `OwnershipPeriod` (its input) and `DistributionOwnership` (its result, `ContinuousOwnership` there), for the same reason as the basis function: Depreciation may not import Taxation. Taxation's and the tax read's imports change as listed in "Moves and module edges"; the function's code does not. A later tenure of the same Party (sold and bought again) is a later purchase, a component of its own, and never revives the earlier one.
- **The still-held fraction** of a month: the Party's share on a day of the month within the tenure (the sum of its `VALID` Ownerships covering the day, as §58C does for two on one day), divided by the share it bought in this component, at most 1. With `endMonthCounts` **true** the month takes the **largest** fraction held on any day of the month from the start date, with **false** the **smallest**. Within a component, the fraction never rises again once it fell (`f_j` is the running minimum): a share bought back without an Acquisition is not this purchase.
- **A share reduced within the tenure** (a buyer sells part): the owner keeps the fraction still held, flagged `OWNER_SHARE_CHANGED` (informative, P8-D8) with `details: { date, from, to }` on the year. The month of the reduction is a disposal month for the sold fraction (below).
- **The end of the tenure** (a sale, the end of an Ownership): the owner's months end with the **last day of economic ownership**:
  - **the cut-off** is the buyer's transfer of economic ownership (reviewer input on #173): the `economicTransferDate` of a `CONFIRMED` Acquisition of this PropertyReference that names the Party as a seller and whose `transferDate` is the day after the tenure's last `validUntil`; the last day is the day before it;
  - **without such an Acquisition, or without its `economicTransferDate`,** the owner's year in which the tenure ends is **not computable**, reason `DISPOSAL_DATE_MISSING` (open) with `details: { validUntil, buyerAcquisitionId }` (`null` when none is found); the earlier years are computed, nothing follows (decided 2026-10-31; `END_DATE_ASSUMED` withdrawn). A share reduced within the tenure follows the same rule for the sold fraction;
  - **whether the month of the last day counts** is the rule parameter `end.disposal.endMonthCounts`. Version 1 carries `true`: the months up to and including the month of the last day (P8-D9 option (a); the reviewer's "the month of the sale counts", R 7.4 Abs. 8 EStR, pro rata by months). With `false`, only the months before the month of the cut-off count (option (b)). Both agree when the change is effective on the 1st of a month: B's last day 2029-06-30 gives 6/12 either way;
  - **Decided 2026-10-31 (open question 3, the proposal):** computed pro rata with the open flag **`DISPOSAL_YEAR_TO_VERIFY`** on the owner's year in which the tenure ends or the fraction falls, with `details: { lastDay, months, endMonthCounts, legalBasis }`, as long as the rule's `end.disposal.verified` is false: the figure is `PROVISIONAL`, and the year is never final until the tax advisor confirms the rule (phase-8-plan §3, 2). Never 0.00 in place of a missing figure. **Resolved 2026-11-01** (§59A "Resolved by the tax review (2026-11-01)"): `end.disposal.verified` is true (Prüfbericht Frage 4), so the flag no longer appears and the year is `CALCULATED`.
- **The owner's AfA stops** at the end of the tenure; the residual value of the sold part stays as it was. The buyer depreciates their own acquisition cost in their own component (P8-D8): nothing passes from the seller's part to the buyer.
- **`OWNER_WITHOUT_ACQUISITION`** (open, P8-D8): on a day of the range, a Party holds more of the PropertyReference than its listed components cover (the sum of the shares it bought in components whose tenure holds the day, each × its running fraction). That is an inheritance, a gift, a share raised by §26.2 without an Acquisition, or a purchase never recorded. `details: { ownerPartyId, from, heldShare, coveredShare }` on each year concerned. The successor's continuation of the predecessor's AfA (§ 11d EStDV) is **not computed** (P8-D13; not covered by `depreciation.md`).
- **Example** (synthetic, ACC8): A `3/5` and B `2/5` of one Acquisition with basis 254,400.00 at 2 %, transfer 2026-07-01. The owners' bases are 152,640.00 and 101,760.00. 2026: A 1,526.40, B 1,017.60, together 2,544.00 (6/12 of 5,088.00); 2027: A 3,052.80, B 2,035.20. B sells to C effective 2029-07-01, and C's Acquisition has `economicTransferDate` 2029-07-01: B's 2029 is 6/12 = 1,017.60 under either setting, `PROVISIONAL` and flagged `DISPOSAL_YEAR_TO_VERIFY`, and C's own component starts in July 2029. Had the transfer to C been 2029-07-15, B's 2029 would be 7/12 = 1,187.20 with `endMonthCounts` true, and 1,017.60 with false.

### An existing owner who buys another share (phase-8-plan §4)

The plan asked this spec to check the case against the code before relying on it. **Finding: it cannot be recorded as a confirmable Acquisition today.** **Update: option (a) is specified in §28.1A (VC-X-30; its confirmation, guard and §27.4 part implemented with migration 0050, the schedule part below implemented with VC-8-02), which also narrows `BUYER_ALREADY_OWNER` to legacy confirmations and amends the share bought, the tenure across the row change and the still-held fraction below.**

- **The case:** A holds `1/2` (bought in Acquisition W) and buys B's `1/2` in Acquisition X (`acquiredShare` `1/2`, buyer A).
- **Recorded as §26.2 intends** (close A's `1/2` and B's `1/2`, create A's `1/1` with `acquisitionId` X): X cannot be confirmed. Requirement 5 of §28.1 sums the shares of the Ownerships carrying X (`1/1`) against `acquiredShare` (`1/2`) → `SHARE_SUM_MISMATCH`, in `structureViolations` (`domains/acquisition/acquisition.ts`) and again past the repository in `acquisition_confirmation_violation` (migration 0022, step 5).
- **Recorded as a second Ownership** (keep A's `1/2`, create A's `1/2` with X from the transfer date): refused as `OVERLAPPING_OWNERSHIP`, by `checkInvariants` (`domains/ownership/ownership.ts`) and by `ownership_invariants` (migration 0019), §26.1 (no overlap per owner, data-model §12.4).
- **The only confirmable way** is to enter X with `acquiredShare` `1/1`, which is false: A bought half. Its basis would be right (the price is the half's), but the share it bought would read `1/1`, so the still-held fraction of W and X together would be wrong (A holds `1/1` against `3/2` bought).
- **What VC-8-02 does** (no guess, no Phase-2 change):
  - a component whose buyer held a `VALID` Ownership of the PropertyReference on the day before its transfer date is **not computable**, with the reason `BUYER_ALREADY_OWNER` (open) and `details: { ownerPartyIds }`. This catches the false `1/1` workaround;
  - a `DRAFT` X with A's `1/1` carrying its id is listed with `ACQUISITION_NOT_CONFIRMED` and `BUYER_ALREADY_OWNER`, so the user sees why it cannot be confirmed;
  - A's earlier component W is computed as usual (A's tenure continues through the new Ownership; the fraction of W held stays 1).
- **The minimal Phase-2 change** that would make the case representable is **the user's decision** (open question 1), not VC-8-02's:
  - **(a) the bought part is the increase:** requirement 5 sums, per buyer, the Ownership's share **minus** the share the same Party held on the day before the transfer date, and §27.4's weight uses that increase. A change to `structureViolations`, migration 0022's function (a new migration replacing it) and §27.4; no new table. The schedule would then use the same increase as the share bought;
  - **(b) a weight per Ownership and Acquisition:** a link table naming which part of an Ownership comes from which Acquisition, for owners with several purchases. More general, more to build;
  - **(c) two Ownerships per owner allowed** when they come from different Acquisitions: it breaks §26.1's no-overlap invariant on which every read of the shares relies. Not recommended.
  - **Proposal:** (a), as its own backlog item before VC-8-06, so that ACC8 can show it. Until then the case reads `BUYER_ALREADY_OWNER`.

### Extension points (VC-8-03, P8-D6, P8-D7)

- **No behaviour in VC-8-02.** Later capitalised costs, anschaffungsnahe Herstellungskosten and separate assets are VC-8-03's, **specified in §59B** (the component, its start, rate, end and owners, the separate asset, and the path without a cycle).
- **Where they plug in:**
  - a component of `kind` `CAPITALIZED_ITEM`, with its own basis (the item's `lineAmount`, a refund negative), its owners on its date (P7-D7) and a `NOT_OWNED` part;
  - its start from the rule parameter **`subsequentCostStart`** (P8-D6; reviewer input on #173: `START_OF_YEAR`, R 7.4 Abs. 9 S. 3 EStR, to be confirmed). VC-8-03 adds the parameter to version 1 additively; VC-8-02 does not add it, so no unused parameter waits untested;
  - **the arithmetic is per component and owner part already:** a capitalised item depreciates by the building's rate and month rule (B11). How it lengthens the period ("the remainder of the whole basis", P8-D9) is VC-8-03's to specify against these months.
- **`SEPARATE_ASSET`** (§59B) gets a schedule of its own through the same route with `DE_AFA_MOVABLE_LINEAR@1`. The route answers a building asset only in VC-8-02 (no other `assetType` exists yet).

### The rule `DE_AFA_BUILDING_LINEAR@1`: parameters added (P8-D4, P8-D5, P8-D9, P8-D11)

Version 1 is not frozen before VC-8-04 is implemented (§59), so VC-8-02 adds its parameters **additively**: the bands and `shorterUsefulLife` are unchanged.

| Parameter | Value | Source |
|---|---|---|
| `basis` | `{ excludedCostCategories: ["FINANCING_RELATED"], allocationReviewStates: ["CONFIRMED", "ADVISOR_CONFIRMED"], rounding: "HALF_UP_CENT" }` | P8-D2, §58B; taxation.md §6 (A6); data-model §15 |
| `firstYear` | `{ startMonthCounts: true, legalBasis: "§ 7 Abs. 1 S. 4 EStG" }`: less 1/12 per full month before the start month | depreciation.md §5, B6; P8-D5 |
| `end` | `{ exhaustion: "REMAINDER_IN_LAST_MONTH", disposal: { method: "PRO_RATA_MONTHS", cutOff: "BUYER_ECONOMIC_TRANSFER_ELSE_VALID_UNTIL", endMonthCounts: true, verified: false, legalBasis: "R 7.4 Abs. 8 EStR (reviewer input on #173; VERIFY)" } }`; since 2026-11-01 `verified: true` with a `legalBasis` citing the Prüfbericht, Frage 4 ("Resolved by the tax review (2026-11-01)" above) | depreciation.md §7; P8-D9 |
| `rounding` | `{ unit: "CENT", mode: "HALF_UP", method: "CUMULATIVE_PER_OWNER_PART" }` | P8-D8 |
| `degressiveHint` | `{ fromCompletionYear: 2023, legalBasis: "§ 7 Abs. 5a EStG" }` (the hint only, nothing computed) | depreciation.md §4, B4; P8-D13 |

- `source` gains "depreciation.md §5, §7 v0.2; verification-checklist B5, B6; phase-8-plan P8-D2, P8-D5, P8-D8, P8-D9". `legalBasis` stays § 7 Abs. 4 S. 1 Nr. 2 und S. 2 EStG; the first-year rule's basis is the parameter's.
- **`end.disposal.verified`** drives `DISPOSAL_YEAR_TO_VERIFY` (proposed, open question 3); nothing in the code knows whether the point was verified. Once the tax advisor confirms it before VC-8-04, the parameters of version 1 change (and the flag disappears); after VC-8-04 a new version is needed, and its `effectiveFrom` decides which years it covers (§58), so the confirmation should come before VC-8-04 (open question 3). **Resolved 2026-11-01** (§59A "Resolved by the tax review (2026-11-01)"): confirmed before the first productive enablement and taken in place (§60, open question 11): `verified: true`.
- **A registry test** asserts `basis.excludedCostCategories` equals `DE_ANSCHAFFUNGSNAHE@1`'s `excludedCostCategories`, so the two rules never compute two bases.

### Response

```json
{
  "assetId": "6f1c2a9e-0000-4000-8000-000000000010",
  "propertyReferenceId": "6f1c2a9e-0000-4000-8000-000000000001",
  "assetType": "BUILDING",
  "level": "PROPERTY",
  "ownerPartyId": null,
  "computedOn": "2026-10-30",
  "range": { "from": 2026, "to": 2027, "truncated": false },
  "status": "AVAILABLE",
  "reasons": [],
  "asset": { "status": "ACTIVE", "buildingCompletionYear": 1995, "reviewState": "CONFIRMED" },
  "components": [
    {
      "componentId": "ACQUISITION:6f1c2a9e-0000-4000-8000-000000000002",
      "kind": "ACQUISITION",
      "acquisitionId": "6f1c2a9e-0000-4000-8000-000000000002",
      "acquisitionStatus": "CONFIRMED",
      "status": "COMPUTABLE",
      "reasons": [],
      "basis": {
        "amount": { "amount": "254400.00", "currency": "EUR" },
        "purchasePrice": { "amount": "300000.00", "currency": "EUR" },
        "acquisitionCosts": { "amount": "18000.00", "currency": "EUR" },
        "excludedCosts": [{ "category": "FINANCING_RELATED", "amount": { "amount": "1200.00", "currency": "EUR" } }],
        "allocationId": "6f1c2a9e-0000-4000-8000-000000000030",
        "allocationMethod": "PURCHASE_CONTRACT",
        "allocationReviewState": "CONFIRMED",
        "totalAllocableAmount": { "amount": "318000.00", "currency": "EUR" },
        "buildingAmount": { "amount": "254400.00", "currency": "EUR" }
      },
      "start": { "date": "2026-07-01", "dateSource": "ECONOMIC_TRANSFER_DATE", "month": "2026-07", "firstYearMonths": 6 },
      "rate": { "kind": "BAND", "band": "B", "ratePercent": "2", "rate": "1/50", "usefulLifeYears": null, "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
      "end": { "lastYear": 2076, "lastMonth": "2076-06" },
      "owners": [
        {
          "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021",
          "ownershipId": "6f1c2a9e-0000-4000-8000-000000000041",
          "share": "3/5",
          "weight": "3/5",
          "basis": { "amount": "152640.00", "currency": "EUR" },
          "tenure": { "from": "2026-07-01", "lastDay": null, "lastDaySource": null }
        },
        {
          "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022",
          "ownershipId": "6f1c2a9e-0000-4000-8000-000000000042",
          "share": "2/5",
          "weight": "2/5",
          "basis": { "amount": "101760.00", "currency": "EUR" },
          "tenure": { "from": "2026-07-01", "lastDay": null, "lastDaySource": null }
        }
      ],
      "years": [
        {
          "year": 2026,
          "rule": { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2, "band": "B", "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
          "months": 6,
          "amount": { "amount": "2544.00", "currency": "EUR" },
          "cumulative": { "amount": "2544.00", "currency": "EUR" },
          "residualValue": { "amount": "251856.00", "currency": "EUR" },
          "owners": [
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "months": 6, "fraction": "1/1", "amount": { "amount": "1526.40", "currency": "EUR" }, "residualValue": { "amount": "151113.60", "currency": "EUR" }, "flags": [] },
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "months": 6, "fraction": "1/1", "amount": { "amount": "1017.60", "currency": "EUR" }, "residualValue": { "amount": "100742.40", "currency": "EUR" }, "flags": [] }
          ],
          "flags": []
        },
        {
          "year": 2027,
          "rule": { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2, "band": "B", "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
          "months": 12,
          "amount": { "amount": "5088.00", "currency": "EUR" },
          "cumulative": { "amount": "7632.00", "currency": "EUR" },
          "residualValue": { "amount": "246768.00", "currency": "EUR" },
          "owners": [
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "months": 12, "fraction": "1/1", "amount": { "amount": "3052.80", "currency": "EUR" }, "residualValue": { "amount": "148060.80", "currency": "EUR" }, "flags": [] },
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "months": 12, "fraction": "1/1", "amount": { "amount": "2035.20", "currency": "EUR" }, "residualValue": { "amount": "98707.20", "currency": "EUR" }, "flags": [] }
          ],
          "flags": []
        }
      ],
      "flags": [{ "code": "ACQUISITION_COST_UNPAID", "details": { "costIds": ["6f1c2a9e-0000-4000-8000-000000000051"] } }]
    }
  ],
  "years": [
    {
      "year": 2026,
      "status": "AVAILABLE",
      "amount": { "amount": "2544.00", "currency": "EUR" },
      "residualValue": { "amount": "251856.00", "currency": "EUR" },
      "owners": [
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "amount": { "amount": "1526.40", "currency": "EUR" } },
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "amount": { "amount": "1017.60", "currency": "EUR" } }
      ],
      "notOwned": null,
      "flags": []
    },
    {
      "year": 2027,
      "status": "AVAILABLE",
      "amount": { "amount": "5088.00", "currency": "EUR" },
      "residualValue": { "amount": "246768.00", "currency": "EUR" },
      "owners": [
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "amount": { "amount": "3052.80", "currency": "EUR" } },
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "amount": { "amount": "2035.20", "currency": "EUR" } }
      ],
      "notOwned": null,
      "flags": []
    }
  ],
  "review": { "open": [], "info": [{ "code": "ACQUISITION_COST_UNPAID", "count": 1 }] },
  "ruleVersions": [
    { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2, "title": "Lineare Gebäude-AfA im Privatvermögen (§ 7 Abs. 4 EStG)", "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 und S. 2 EStG", "status": "ACTIVE", "years": [2026, 2027] }
  ]
}
```

- **The example** is ACC8's purchase (synthetic): price 300,000.00, Grunderwerbsteuer 15,000.00 and notary and land registry 3,000.00 (18,000.00 counted), `FINANCING_RELATED` 1,200.00 excluded; allocation total 318,000.00, land 63,600.00, building 254,400.00, so the basis is 318,000.00 × 254,400.00 / 318,000.00 = 254,400.00, not 318,000.00 (the land counter-check). The variants: a transfer on 2026-12-31 gives 2026 1/12 = 424.00; one on 2027-01-01 gives no component year in 2026 (2026 `AVAILABLE` with 0.00 when the range asks for it) and 5,088.00 in 2027.
- **`status`** of the schedule and of each year: `AVAILABLE` (every component active in the year is computable), `PARTIAL` (some are), `DEPRECIATION_NOT_AVAILABLE` (none, or the asset's reasons hold). A year before every start is `AVAILABLE` with 0.00 (P8-D12). A component is active in a year from its start year until its last year; a not-computable one until `to`.
- **A not-computable component** has `basis` as far as known (or `null` fields), `rate` as far as known, `end` `null`, `start` `null` without `economicTransferDate` (`TRANSFER_DATE_MISSING`; then `rate` is `null` too and each owner's `tenure.from`), `years` with `amount`, `cumulative` and `residualValue` `null`, and its `reasons`. Its owners are listed with their weights and `basis` `null` while the basis is unknown.
- **`fraction`** is the owner's still-held fraction of the year's last counted month (`"1/1"` while the whole bought share is held); `months` the counted months of the year.
- **`tenure.lastDay`** and **`lastDaySource`** (`BUYER_ECONOMIC_TRANSFER_DATE` or `VALID_UNTIL`), `null` while the tenure is open.
- **`start.dateSource`:** `ECONOMIC_TRANSFER_DATE`, the only value; without it `start` is `null` and the component carries the reason `TRANSFER_DATE_MISSING` (VC-X-33; `CONTRACT_DATE` and `TRANSFER_DATE_ASSUMED` withdrawn).
- **`rate.kind`:** `BAND` or `SHORTER_USEFUL_LIFE` (`usefulLifeYears` set, `rate` `"1/n"`, `ratePercent` §59's display value).
- **At the owner level** (`?ownerPartyId=`): `level` `OWNER`; `components` only those the Party bought, each with only that owner in `owners` and in each year's `owners`; the top-level `years[].amount` is the owner's, `owners` and `notOwned` are `null`. A Party with `OWNER_WITHOUT_ACQUISITION` only gets `components: []`, years of 0.00, and the flag.
- **Order:** components as above; years ascending; owners by `ownerPartyId`; flags by code; `ruleVersions` by `ruleCode`, then `version`, with the years each names.
- **Money** as §86, fractions as §26.1 (reduced `"n/d"`), months as `YYYY-MM`, dates as §88.

### Reasons and flags

Flags are `{ code, details }`. A **reason** means a figure is not computed; a **flag** marks a computed figure. Each has a level in `review` (P7-D8: open needs a person; informative does not).

| Code | Where | Level |
|---|---|---|
| `ASSET_VOID`, `COMPLETION_YEAR_MISSING`, `ASSET_NOT_CONFIRMED` | schedule `reasons` (no component computed) | open |
| `ACQUISITION_NOT_CONFIRMED`, `NO_ALLOCATION`, `ALLOCATION_NOT_CONFIRMED`, `NO_BUILDING`, `USEFUL_LIFE_NOT_CONFIRMED`, `TRANSFER_DATE_MISSING`, `HISTORICAL_RULE_NOT_SUPPORTED`, `DEPRECIATION_METHOD_UNKNOWN` (withdrawn by §59C (VC-X-37), decided by the owner on 2026-11-01; no longer raised since VC-X-37, migration 0053), `DEPRECIATION_METHOD_NOT_CONFIRMED`, `DEPRECIATION_METHOD_NOT_SUPPORTED` (§59C, VC-X-37), `NO_APPLICABLE_RULE`, `BUYER_ALREADY_OWNER` | component `reasons`, in this order: the basis function's first reason (it stops at the first), then each of the last six that holds (`TRANSFER_DATE_MISSING` with `details: { contractDate }`, VC-X-33) | open |
| `USEFUL_LIFE_NOT_SHORTER`, `USEFUL_LIFE_START_TO_VERIFY` | component `flags` | open |
| `DISPOSAL_DATE_MISSING` | the owner's year in a component (`reasons`: the year not computed) | open |
| `DISPOSAL_YEAR_TO_VERIFY`, `HISTORICAL_RULE_TO_VERIFY` | the owner's year in a component (`HISTORICAL_RULE_TO_VERIFY` on every year computed with an unverified version) | open |
| `OWNER_WITHOUT_ACQUISITION` | the schedule's year (and the owner's) | open |
| `SHORTER_USEFUL_LIFE`, `ACQUISITION_COST_UNPAID` | component `flags` | informative |
| `OWNER_SHARE_CHANGED` | the owner's year in a component | informative |

- **A year's `flags`** collect its components' and owners' flags of that year, each code once with the components named in `details.componentIds`; a component's own flags appear on each of its active years.
- **`review`:** `{ open: [{ code, count }], info: [{ code, count }] }` over the range, each code once, `count` the number of components (or owner-years) carrying it. The schedule has no `final`: a year becomes final only in the tax-year view, and only once a version is recorded (P8-D10, VC-8-04, VC-8-05).
- **`ruleVersions`:** each version a year names, once: `{ ruleCode, version, title, legalBasis, status, years }`, from the registry. A version `SUPERSEDED` today is shown, never replaced (P7-D1).

### Error answers (`api/error-answers.ts`)

| Error | Answer | `details` |
|---|---|---|
| `DepreciationAssetNotFoundError` (§59) | `404 NOT_FOUND` | `{ assetId }` |
| `OwnerPartyNotFoundError` (§58C) | `404 NOT_FOUND` | `{ ownerPartyId }` |
| `NotAnOwnerError` (new) | `422 NOT_AN_OWNER`, "The Party holds no share of the asset's PropertyReference and bought none." | `{ ownerPartyId, propertyReferenceId }` |

Field errors are `400 VALIDATION_ERROR` with `INVALID_FORMAT` and `OUT_OF_RANGE`, and an unknown parameter named by itself (`INVALID_FORMAT`; §58W, VC-X-61; until VC-X-61 at `(body)`). Reasons and flags are data, never errors.

### Concurrency and consistency (P8-D14)

- **One `REPEATABLE READ READ ONLY` transaction** for the whole read, no locks taken: every input comes from one snapshot. A concurrent confirm, allocation, cost, Ownership change or asset amend is either wholly visible or not at all, so a schedule never mixes a basis of one state with owners of another.
- **The read writes nothing.** A write inside its transaction fails (`25006`), and a test shows it.
- **No `If-Match`, no `Idempotency-Key`:** nothing is written. Recording what the read shows is VC-8-04's command, which re-derives in its own snapshot and stores that.
- **The schedule changes when its inputs change**, including earlier years (a superseding allocation, an amended completion year, a confirmed Acquisition): that is P8-D10's design, made visible by VC-8-04's `DEPRECIATION_CHANGED_SINCE_RECORDED`, never by a stored figure.

### Performance

- **Bounded and unpaged:** a PropertyReference has a handful of Acquisitions and Ownerships. The derivation walks at most 1,188 months (99 years) per owner part and component, in integer arithmetic; the response holds at most 101 years per component. No cap is needed (unlike §58C's 5,000 items).
- **Queries** (one per input, all on existing indexes): the asset by id and Realm; Acquisitions by `acquisition_property_reference_idx`; parties, costs (`acquisition_cost_acquisition_idx`), payments (`acquisition_payment_acquisition_idx`) and current allocations (`land_building_allocation_current`) by the Acquisition ids; Ownerships by `ownership_property_reference_idx`. **No migration.** A repository test reads the plan of the Ownership and Acquisition queries.

### Tests the implementation must have (VC-8-02)

- **Domain (pure, `domains/depreciation/schedule.ts`):**
  - the first year for every start month: January 12/12, April 9/12, July 6/12, December 1/12; a start on the 1st and on the last day of a month give the same months; `TRANSFER_DATE_MISSING` without `economicTransferDate` (`NOT_CALCULABLE` in every year, amounts `null`, `start` `null`, `details: { contractDate }`; VC-X-33);
  - the cap and the remainder: 600, 480 and 400 months for 2 %, 2.5 % and 3 %, `12·n` for `1/n`; the cumulative AfA equals the basis exactly at the end and never exceeds it; nothing after the last month;
  - cumulative rounding: the 1,000.01 example (year 25 is 20.01, the 50 years sum to 1,000.01); a property test over random bases (1 cent to 10¹² cents), rates and start months: every year ≥ 0, the years sum to the basis, each year within one cent of the exact amount, and no drift after 50 or 99 years;
  - per owner: §27.4's weights, a partial acquisition (weight `1/1` for `1/2`), largest remainder on an odd cent (three owners of `1/3` and a basis of 1,000.00), owners sum to the component and components to the property in every year (a property test over random shares, up to 20 owners, denominators up to 10,000);
  - the tenure: a share changed by §26.2 without a sale does not end it; a reduced share keeps the fraction (`OWNER_SHARE_CHANGED`) and never rises again; a sale with the buyer's `economicTransferDate` on the 1st and on the 15th, with `endMonthCounts` true and false (15 November: 11/12); `DISPOSAL_DATE_MISSING` without a buyer's Acquisition or its `economicTransferDate` (that year `NOT_CALCULABLE` with `amount` `null`, never 0.00, the years before computed, the other owners of the component shown); `DISPOSAL_YEAR_TO_VERIFY` while `verified` is false and not when a test registry sets it true;
  - `OWNER_WITHOUT_ACQUISITION`: an inherited share; a share raised by §26.2 without an Acquisition; an owner with no Acquisition at all;
  - `BUYER_ALREADY_OWNER`: the `1/1` workaround confirmed, and the `DRAFT` with both reasons; the earlier component W unaffected;
  - every reason alone and in its order; the asset's reasons stopping every component; `HISTORICAL_RULE_NOT_SUPPORTED` for a start on 2005-12-31 and for a start in 2006 with a contract dated 2005 (every year, 2023 included); a start in 2020 computed with `@1` for 2020–2022 (`HISTORICAL_RULE_TO_VERIFY`, `PROVISIONAL`) and `@2` from 2023 (`CALCULATED`), the same rate and no break in the cumulative AfA; a building completed in 1920 bought in 2010 at 2.5 % in both versions; the rate chosen by the completion year, never by the start (a 2023 purchase of a 1990 building is 2 %); a shorter life: applied (`SHORTER_USEFUL_LIFE`), not confirmed (not computable), not shorter (band rate, open flag), evidence after the first year (`USEFUL_LIFE_START_TO_VERIFY`);
  - `DEPRECIATION_METHOD_UNKNOWN` for completion year = first year ≥ 2018 only (2017 computed; a 2018 building bought in 2019 computed);
  - `calculationStatus` of every component year and owner year: each of the three values, and the component year's from its owners';
  - the rule's parameters read from the registry (a test registry with other parameters changes the figures).
  - **the renumbering** (review on #183): both versions registered with their periods (`@1` 2006-01-01 to 2023-01-01, `@2` from 2023-01-01) and selected by the year computed; the counter-checks of #177 that assume `@2` is **not** registered move to `@3`, never silently reinterpreted: `domains/tax-rules/registry.test.ts:43` (`isRegistered(AFA_BUILDING_LINEAR, 2)` → `false` becomes `…, 3`), and the start check in `depreciation-asset-repository.test.ts:1002–1006` (a source naming `DE_AFA_BUILDING_LINEAR@2` stops the start becomes `@3`; `@1` and `@2` start). §59's tests of the `rate` block (2022 `NO_APPLICABLE_RULE`, 2023 and 2026 `@1`) become 2005 `NO_APPLICABLE_RULE`, 2022 `@1`, 2023 and 2026 `@2`;
- **The shared basis function:** `domains/acquisition/building-cost.test.ts` tests the extracted function on its own (rounding half-up, the total equal to price + costs, `FINANCING_RELATED` and any other excluded category passed in, each reason in its order, `totalAllocableAmount` 0); the check's tests (listed above, "One function, extracted") are **not** moved or edited and stay green; the registry test of the two rules' excluded categories; for the e2e Acquisitions, the schedule's basis equals the check's.
- **The moves:** the whole suite green with only the import lines of "Moves and module edges" changed; `architecture.test.ts` with the two new forbidden edges and their probes.
- **Repository:** one snapshot (an allocation committed between two statements of the read is not seen); a `DRAFT` with and without Ownerships; `CANCELLED` Acquisitions absent; the query plans; no cash mutated: every row and `version` of `ledger_transaction`, `transaction_split`, `acquisition`, `acquisition_cost`, `acquisition_payment`, `land_building_allocation`, `ownership`, `property_reference`, `depreciation_asset`, `depreciation_asset_useful_life` and `tax_classification`, and the count of `audit_record`, equal before and after reads at both levels; a write inside the read's transaction refused (`25006`).
- **API:** every `400` (format, range, `to` < `from`, unknown parameter); `404` for the asset and the Party (another Realm's too); `NOT_AN_OWNER`; the defaults of `from` and `to` from an injected clock; `truncated`; the DTO at both levels; no `ETag`.
- **End to end** (synthetic, ACC8's purchase): the example above for 2026 and 2027 at both levels; the variants 2026-12-31 (424.00) and 2027-01-01 (0.00 in 2026); no confirmed allocation (`ALLOCATION_NOT_CONFIRMED`, `DEPRECIATION_NOT_AVAILABLE`); a second Acquisition of a share with an unconfirmed allocation (`PARTIAL`); B selling to C on 2029-07-01 (B 1,017.60 in 2029, `PROVISIONAL`, flagged `DISPOSAL_YEAR_TO_VERIFY`; C's component from July); C's Acquisition without `economicTransferDate` (B's 2029 `NOT_CALCULABLE`, `DISPOSAL_DATE_MISSING`); **Realm isolation:** the route with another Realm's asset or Party is `404`, and another Realm's Acquisition or Ownership on a same-named setup never appears.

### Counter-checks and mutations

**Counter-checks** (each an assertion that the system refuses or leaves out the thing):
- **land in the basis:** 254,400.00, not 318,000.00;
- **`FINANCING_RELATED` counted:** the basis without the 1,200.00;
- **an unconfirmed input feeding a figure:** a `DRAFT` Acquisition, an `UNREVIEWED` allocation, an unconfirmed asset or shorter life each leave `amount` `null`;
- **a guessed date:** no figure without a start; the contract date is never the start (`TRANSFER_DATE_MISSING`, no month, rate or end from it, VC-X-33); no disposal-year figure without the buyer's `economicTransferDate` (`DISPOSAL_DATE_MISSING`);
- **0.00 for a missing figure:** every `NOT_CALCULABLE` year has `amount` `null`, in the component, the owner and the property sums;
- **a modern rule on a historical case:** a contract before 2006 or a new building bought in its completion year from 2018 is never computed, and no year before 2006 takes a rate;
- **the rate from the purchase date:** the band follows the completion year in every version;
- **the owners floored:** A + B = the component in every year, to the cent;
- **more than the basis:** the cumulative AfA of every part ≤ its basis, over 99 years;
- **a write in the read:** the "no cash mutated" check above, and `25006`;
- **a cycle through Taxation:** no file of `domains/acquisition/` or `domains/ownership/` imports `domains/taxation/` (the architecture test).

**Mutations** that must turn the tests red (each applied alone, the suite run, the code restored):
- the first year off by one month either way (7/12 or 5/12 for July, 2/12 or 0/12 for 31 December);
- the start month not counted, or the month before counted;
- the cap removed (a short useful life past its end);
- the building ratio dropped (land in the basis);
- `FINANCING_RELATED` counted, or the excluded categories read from a constant;
- an unconfirmed allocation counted (`ALLOCATION_NOT_CONFIRMED` dropped);
- the owners' parts floored with the rest dropped, or split by the shares of the property instead of the purchase's buyers (the wrong owner: a buyer of a later share depreciating the seller's basis);
- each year rounded separately (drift over 50 years: the 1,000.01 example);
- `endMonthCounts` ignored (the 15 July sale), or `DISPOSAL_YEAR_TO_VERIFY` dropped;
- the disposal year computed from `validUntil` without the buyer's date (`DISPOSAL_DATE_MISSING` dropped), or a not computable year given 0.00;
- the start taken from the contract date without `economicTransferDate` (`TRANSFER_DATE_MISSING` dropped; VC-X-33);
- the 2006 boundary moved to 2005 or 2007, or tested on the start date only (the 2005 contract);
- `HISTORICAL_RULE_TO_VERIFY` dropped, or the version selected by the start year instead of the year computed;
- `methodUnknownFromCompletionYear` read as 2017 or 2019, or `DEPRECIATION_METHOD_UNKNOWN` made informative;
- `BUYER_ALREADY_OWNER` dropped (the workaround computed);
- the Realm filter dropped from the Acquisition or Ownership read;
- a write added to the read (refused by the `READ ONLY` transaction);
- `domains/acquisition/building-cost.ts` importing the cent helpers from `../taxation/index.js` (with `cents.ts` left in Taxation and re-exported there), or a file of `domains/ownership/` importing `../taxation/index.js`: the architecture test turns red;
- the extracted function rounding differently from the inline code it replaced (e.g. half-even): `building-cost.test.ts` turns red.

### As implemented (VC-8-02)

Implemented with this section and §28.1A "Effect on §59A". Code: `domains/depreciation/schedule.ts` (the derivation), `domains/acquisition/building-cost.ts` (the basis), `domains/ownership/tenure.ts` and `shared/cents.ts` (moved), `domains/depreciation/rules/de-afa-building-linear.ts` (`@1`, `@2`), `infrastructure/postgres/depreciation-schedule-source.ts` (the snapshot), `application/depreciation-assets.ts` (`getDepreciationSchedule`), `api/depreciation-assets.ts` (the route). Interpretations and deviations, each where this section left a choice or the code needed one:

1. **The text of 2006–2022** was read before the implementation (above, "The rule versions"): `@1` matches it. A state from 2006–2011 was not read directly; `verified` stays false.
2. **`verified` is a top-level parameter of both versions.** `@1` carries `false`; `@2` carries `true` (today's text, read in the official text on 30.10.2026 before VC-8-01), so `HISTORICAL_RULE_TO_VERIFY` is raised by `@1` only. The tax advisor's confirmation of `@1` is a new version (§60). **Resolved 2026-11-01** (§59A "Resolved by the tax review (2026-11-01)"): `verified` is now `{ rates, shorterUsefulLifeThresholds }`; `@1` carries `{ rates: true, shorterUsefulLifeThresholds: false }`, `@2` both true, taken in place by §60 open question 11; `@1`'s thresholds `true` too since the owner's decision of 2026-11-01 (Frage 8 covers its two bands), again in place.
3. **The bands of `@1`** are `A` 2 % (completed from 1925, threshold 50) and `B` 2.5 % (completed up to 1924, threshold 40). Their `legalBasis` reads `§ 7 Abs. 4 S. 1 Nr. 2 Buchst. a EStG a. F.` (and `b … a. F.`), so the two letterings are told apart in every year's `rule`.
4. **The parameters of the table above are added to both versions, identically** (a registry test asserts it): `basis`, `firstYear`, `end`, `rounding` and `methodUnknownFromCompletionYear: 2018`. `degressiveHint` was never added (VC-8-01 had not). `end.disposal.cutOff` is `BUYER_ECONOMIC_TRANSFER_DATE`, not the table's `BUYER_ECONOMIC_TRANSFER_ELSE_VALID_UNTIL`, since the `VALID_UNTIL` fallback was withdrawn with `END_DATE_ASSUMED` (decided 2026-10-31).
5. **The basis function** (`buildingAcquisitionCost`) takes the confirmed allocation review states as a second policy parameter beside the excluded categories. `checkAnschaffungsnahe` passes the two states it tested inline (`CONFIRMED`, `ADVISOR_CONFIRMED`), and the schedule passes the rule's `basis.allocationReviewStates`, so neither is a constant of the function. `basisAmount` is `null` without an allocation (the check maps that to its `basis: null`, as before). The check's results and its tests are unchanged; the full suite is green with them untouched. The schedule reads the basis parameters from the version of the start year, else the latest version (they are identical).
6. **`supportedFrom`** (`HISTORICAL_RULE_NOT_SUPPORTED`) is the `effectiveFrom` of the earliest registered version of the rule (2006-01-01), not a constant: the decision ties the supported period to the versions DE has.
7. **`NO_APPLICABLE_RULE`** lists only years from `supportedFrom` on (`details.yearsWithoutRule`), so a component before 2006 reads `HISTORICAL_RULE_NOT_SUPPORTED` alone. With the registry of the code it never occurs; a test registry ending `@2` shows it.
8. **`DEPRECIATION_METHOD_UNKNOWN`** compares the calendar year of the start date with the completion year and reads `methodUnknownFromCompletionYear` from the version of that year. Before 2006 there is none, and the component is `HISTORICAL_RULE_NOT_SUPPORTED` anyway.
9. **Reasons are `{ code, details }`**, as flags. Each component year and owner year carries `calculationStatus` and `reasons`; the schedule's years carry `calculationStatus` and `reasons` too (merged, `details.componentIds`). The response example above shows neither (it predates the decision of 2026-10-31); the API test asserts the whole DTO.
10. **A component's open flags (`TRANSFER_DATE_ASSUMED`, `USEFUL_LIFE_NOT_SHORTER`, `USEFUL_LIFE_START_TO_VERIFY`) make every year of the component `PROVISIONAL`**, not only the first: the assumed start month and a questioned rate move the cumulative AfA and the residual value of every year. (Open question 6 is untouched: the start without `economicTransferDate` is still computed.) **Superseded for `TRANSFER_DATE_ASSUMED` by VC-X-33** (below): the start without `economicTransferDate` is not computable.
11. **The schedule's year** has `amount` and `residualValue` `null` whenever a component year active in it is `NOT_CALCULABLE` (never a partial sum); its `status` is `PARTIAL` when at least one owner of an active component has a figure, else `DEPRECIATION_NOT_AVAILABLE`. Each owner's sum is `null` when one of that owner's years is. A schedule without any component is `AVAILABLE` with 0.00 years (every listed component is computable).
12. **The end of a tenure:** `tenure.lastDay` is the last `validUntil` of the continuous run in both cases; `lastDaySource` is `BUYER_ECONOMIC_TRANSFER_DATE` when the buyer's Acquisition gives the cut-off, else `VALID_UNTIL` with `DISPOSAL_DATE_MISSING` on that year. The owner is not listed in the component's later years. A share **reduced** within the tenure without the buyer's date makes that year **and every later year** of the owner `NOT_CALCULABLE` (the cumulative AfA of the part is unknown from then on).
13. **A component's `cumulative` and `residualValue`** are over every owner part, also a part already sold (its residual stays); they are `null` from the first year in which any part's cumulative is unknown. The component's `amount` is the sum of the owners listed in the year.
14. **`end`** is the last month in which an owner part depreciates (the nominal end when a part is held to it); **`rate`** is the rate of the last year of the range or of the component, whichever is earlier.
15. **The property's `residualValue`** of a year is the sum of the residual values of the components active in it.
16. **`OWNER_WITHOUT_ACQUISITION`** is on the schedule's years only (at the owner level, the owner's), one entry per owner with `details: { ownerPartyId, from, heldShare, coveredShare }`; `review` counts it per owner and year. It is not repeated on the component owner years.
17. **`OWNER_SHARE_CHANGED`** and **`SHARE_REDUCTION_SPLIT_TO_VERIFY`** (§28.1A, open, a proposal) carry the Party's held share before and after (`from`, `to`) and the date; the latter only when the owner holds more than one component that day, with `componentIds`. Both are on the owner's year of the reduction. §58C's review table gains the latter with VC-8-05. **Resolved 2026-11-01** (§59A "Resolved by the tax review (2026-11-01)"): the latter only while `shareReduction.verified` is false; it is true.
18. **The owner entry** carries `shareBefore` beside `acquiredShare` (as §27.4's response). The owner bases are split only when the weights are all positive and sum to 1; otherwise the basis per owner is `null` (the legacy and `DRAFT` cases, which are not computed).
19. **At the owner level** a component year's `amount`, `cumulative` and `residualValue` are that owner's part; the component's `basis` stays the Acquisition's.
20. **Flags merged on a year**: the schedule's year names components (`details.componentIds`), a component year names owners (`details.ownerPartyIds`). **`review`** counts a component's reasons and flags once per listed component, owner-year codes once per owner year in the range.
21. **A `DRAFT`** is evaluated for every reason but `BUYER_ALREADY_OWNER` (§28.1A: a `DRAFT` X is listed with `ACQUISITION_NOT_CONFIRMED`; the basis function stops at that reason first).
22. **`ACQUISITION_COST_UNPAID`** looks at every `ACTIVE` cost, excluded categories included, with `details.costIds`; the payment status is §27.2's (counting payments of a confirmed or reconciled, non-reversal Transaction).
23. **`NOT_AN_OWNER`** is decided on the `VALID` Ownerships of the PropertyReference: a buyer of a listed component always holds one carrying its id.
24. **The range:** the derivation walks at most a century from a component's start, past 2100, so `truncated` sees AfA after 2100. With only `from` given, the default `to` is at least `from`. With only `to` given and before the default `from` (e.g. `?to=2020` for a purchase of 2026), `to` is raised to `from`, so the answer covers the first year rather than an empty range (review on #185); `from` is never lowered to `to`, since a year before the first start has nothing to show.
25. **The snapshot read is its own port**, `DepreciationScheduleSource` (`PostgresDepreciationScheduleSource`), like §27.4's `OwnerAllocationSource`, not a method of the asset repository; it reuses the asset read (`readAsset`, `depreciationSnapshot`) and §27.2's counting condition (`COUNTING`, now exported).
26. **Tests:** the plan test reads the plans with `enable_seqscan = off` (the tables of a test are small; the test shows the index the query can use). The snapshot test holds `acquisition_payment` (read before the allocations) while an allocation is committed: holding `ownership` would block the allocation's own write. The Realm-filter test runs in a schema of its own whose composite foreign keys are dropped, since another Realm's rows on this PropertyReference cannot otherwise exist.
27. **Mutations** were run each alone against the test files of the schedule, the moves and the architecture (`domains/depreciation`, `domains/acquisition`, `domains/taxation`, `architecture.test.ts`, the API, repository and e2e tests of §59A), not the whole suite each time; each turned them red and the code was restored byte for byte.
28. **Existing tests changed by the renumbering** (none weakened): `domains/tax-rules/registry.test.ts` (`isRegistered(…, 2)` → `true`, the counter-check moved to `@3`; `@2` from 2023 open; `@1` 2006–2023; selection by year; `@1` `SUPERSEDED` on 2026-10-30), `infrastructure/postgres/depreciation-asset-repository.test.ts` (the start check: `@3` stops, `@1` and `@2` start), `domains/depreciation/rate.test.ts` (2005 `NO_APPLICABLE_RULE`, 2006 and 2022 `@1`, 2023 and 2100 `@2`; "no rate before 2023" became "before 2006"; `@1`'s bands added), `load-order-*.test.ts` (two versions), `api/depreciation-assets.test.ts` (the stubbed rate of 2026 names version 2), `depreciation-asset.e2e.test.ts` (2022 is `@1` band `A`, 2005 has no rule; `/tax-rules` lists `@1` `SUPERSEDED` and `@2` `ACTIVE`; the route list gains the schedule) and `tax-classification.e2e.test.ts` (`/tax-rules` lists both versions). The acceptance tests that build the whole app (`slice-1`, `phase-2`, `phase-3`) gain the schedule command; the moves change only import lines in `tax-year-view.test.ts` and `weg-spending.test.ts`.
29. **Review nit (#184):** the import alias of `0050_acquisition_increase` in `migrations/index.ts` is `m0050` (was `m0052`).

### As implemented (VC-X-33)

Open question 6, decided by the owner on 2026-10-31: the start without `economicTransferDate` is **not computable**. Code: `domains/depreciation/schedule.ts` and `schedule-items.ts`; no migration, the Acquisition domain unchanged (`contractDate` required, `economicTransferDate` optional, §27.1's `transferDate` as before).

1. **The component** carries the reason `TRANSFER_DATE_MISSING` (open) with `details: { contractDate }`, after the basis function's reason and `USEFUL_LIFE_NOT_CONFIRMED`, before `HISTORICAL_RULE_NOT_SUPPORTED`. It is `NOT_COMPUTABLE`; every year of it is `NOT_CALCULABLE` with `amount`, `cumulative`, `residualValue` and `months` `null`, the owner years with the reason; `start`, `rate`, `end`, each `years[].rule` and each owner's `tenure.from` are `null`. `basis` and the owners' bases are shown as far as known. `TRANSFER_DATE_ASSUMED` and `dateSource` `CONTRACT_DATE` are gone.
2. **Its years** run from the contract's year to `to` (a not-computable component's rule): `economicTransferDate` is never before `contractDate` (§27.1, `BEFORE_CONTRACT_DATE`), so no earlier year can hold AfA of it. The default `from` takes the same year. This bounds the years; it is never a start.
3. **Not evaluated without a start:** `DEPRECIATION_METHOD_UNKNOWN` (the start year against the completion year) and `NO_APPLICABLE_RULE` (no months are walked). `HISTORICAL_RULE_NOT_SUPPORTED` still holds on a contract before 2006 alone, with `startDate` `null`. Each follows once the date is entered.
4. **What stays on §27.1's `transferDate`** (the day the buyers' Ownerships carrying the Acquisition begin, P2-D6, set by the Acquisition domain): the order of the components, the tenure (`continuousOwners`), the share bought (§28.1A: the increase over the day before) and the coverage of `OWNER_WITHOUT_ACQUISITION`. These read Ownership facts, never the AfA's start; so an undated purchase still covers its share (no `OWNER_WITHOUT_ACQUISITION`) and a legacy `1/1` workaround is still `BUYER_ALREADY_OWNER`.
5. **The disposal cut-off is unchanged and consistent:** the buyer is found by its `transferDate` (the day after the seller's last `validUntil`, where §26.2 moved the share), and without the buyer's `economicTransferDate` the seller's year of the sale is `DISPOSAL_DATE_MISSING` with `buyerAcquisitionId` naming that buyer; the buyer's own component is `TRANSFER_DATE_MISSING`.
6. **Capitalised items (§59B):** an item part whose owner's tenure opens with an undated purchase is not computable, part reason `TRANSFER_DATE_MISSING` with `details: { acquisitionId, contractDate }`, under either end method, since "never before the owner's start" cannot be applied, and its owner's `firstMonth` is `null`. A later undated purchase of the pool has no nominal last month, so the pool stops from the first year, `POOL_PURCHASE_NOT_COMPUTABLE` with `nominalLastMonth` `null` and `reasons` `["TRANSFER_DATE_MISSING", "NOT_COMPUTABLE"]` (under `PER_ITEM_SERIES` computed and flagged `SUBSEQUENT_COST_END_TO_VERIFY`, as §59B's rule for a not-computable pool purchase).
7. **Aligned by VC-X-34 (§58K):** the anschaffungsnahe check (§58B) read §27.1's `transferDate` (`coalesce(economic_transfer_date, contract_date)`), so the contract date while `economicTransferDate` was unset, for its rule version and its three-year window, without a flag of its own; since VC-X-34 (migration 0066) it reads `economicTransferDate` alone and is `NOT_COMPUTABLE`, `TRANSFER_DATE_MISSING` without it.
8. **Tests:** the domain test of the old flag became `TRANSFER_DATE_MISSING` (status, reason details, `null` amounts in every year and in the property sums, `review`), with a counter-check that the contract date is never the start (three contract dates over 2000–2100, and the dated purchase computed from its `economicTransferDate`); the `PROVISIONAL` example of the `calculationStatus` test moved from the undated purchase to an unverified rule version; the item tests above; the end-to-end sale without the buyer's date asserts C's component. **Mutation:** the fallback `economicTransferDate ?? contractDate` re-introduced as the start turned the domain, item and end-to-end tests red; the file was restored byte for byte (`cmp`).

### Not in VC-8-02 (pointers)

- **Capitalised costs and `SEPARATE_ASSET`:** VC-8-03 (§59A extended, §59B), with `subsequentCostStart` and the VAT point.
- **Recorded versions:** §60 (VC-8-04), which stores what this read derives, with its inputs and rule versions, and adds to this read each year's `inputFingerprint`, its `recording` state and the `recordedVersion` (§60, "Reads").
- **The AfA in the tax-year view**, the flags in its review table and `final`: §58C (VC-8-05).
- **The Phase-2 change** for an existing owner's additional share (open question 1).

### Open questions for review

1. **An existing owner buying another share** (above): adopt option (a), the bought part as the increase over the day before, as a Phase-2 backlog item before VC-8-06? Until then such a purchase reads `BUYER_ALREADY_OWNER` and is not computed. **Reviewer agreed (review on #178); owner to confirm.** Recorded as backlog VC-X-30 (done: §28.1A, migration 0050).
2. **Purchases before 2023.** **Decided 2026-10-31** (above): the rate follows the completion year; years 2006–2022 are computed with `DE_AFA_BUILDING_LINEAR@1` (the old lettering) and flagged `HISTORICAL_RULE_TO_VERIFY` until the tax advisor confirms it; a contract or start before 2006 and a new building bought in its completion year from 2018 are not computable (`HISTORICAL_RULE_NOT_SUPPORTED`, `DEPRECIATION_METHOD_UNKNOWN`). The question to the tax advisor stays in beratungsfragen.md §4. `DEPRECIATION_METHOD_UNKNOWN` is withdrawn by §59C (VC-X-37), decided by the owner on 2026-11-01 (§59C open question 2), no longer raised since VC-X-37 (migration 0053); `HISTORICAL_RULE_NOT_SUPPORTED` stays (§59C open question 3).
3. **The disposal year** (P8-D9). **Decided 2026-10-31: the proposal** (above), with the cut-off at the transfer of economic ownership and `DISPOSAL_DATE_MISSING` without it. The confirmation of the rule by the tax advisor should still come before VC-8-04 freezes the versions (§60 open question 5).
4. **A confirmed shorter useful life applies from the start**, flagged open when its evidence is dated after the first year. The alternative is from the year of the evidence. **Reviewer agreed (review on #178); owner to confirm.**
5. **A `DRAFT` Acquisition with Ownerships** is listed as an open reason; one without is not listed. The alternative is to list every `DRAFT`. **Reviewer agreed (review on #178); owner to confirm.**
6. **The start without `economicTransferDate`** (new, 2026-10-31): it stays the assumption from the contract date with the open flag `TRANSFER_DATE_ASSUMED` (P8-D5), so the figure is provisional. Applying the disposal year's decision to the start would make the component not computable instead (`TRANSFER_DATE_MISSING`) until the date is entered. The owner's principle ("lieber bewusst nicht rechnen") points there; P8-D5 decided the assumption. **Proposal:** not computable, as the disposal year. Owner to decide. **Decided by the owner on 2026-10-31 (second set):** **not computable**, reason **`TRANSFER_DATE_MISSING`** (open): no substitute from the contract date, the amounts `null`, never 0.00. `TRANSFER_DATE_ASSUMED` is withdrawn; implemented by VC-X-33 ("As implemented (VC-X-33)" below).

### Amendment: a share reduction over several purchases (VC-X-108, implemented: no migration)

**Status:** specified and **decided** (Entscheidung des Projektinhabers, 2026-12-21: the open question as proposed; "Decided" at the end of this amendment); **implemented** (#548, pull request 6 of the order in `owner-decisions.md` §9; "As implemented (VC-X-108)" at the end). No calculation changes, and no rule version is affected. §28.1A's "Effect on §59A" points here.

**The decided basis (verbatim; Entscheidung des Projektinhabers, 2026-12-18, decision file on the tax research, S-A6):** „**A6 „Einzelfall“ (Frage 11, Teilverkauf nach mehreren Erwerben):** Die anteilige Kürzung gilt nur bei belegtem anteiligem Abgang aus allen Erwerben; Vertrag und Grundbuch können anders zuordnen; für § 23 EStG gelten die Erwerbe getrennt. **Entscheidung:** DE rechnet weiter anteilig (keine Rechenänderung). Neuer informativer Hinweis `SHARE_REDUCTION_SPLIT_BY_CONTRACT` an jedem betroffenen Erwerb im Jahr der Minderung, wenn der Eigentümer am Tag der Minderung mehr als einen Erwerb hält: „Anteilig über alle Erwerbe gerechnet. Zuordnung laut Kaufvertrag und Grundbuch prüfen.“ Backlog-Zeile, Spec in §28.1A/§59A, dann Code. Der frühere `SHARE_REDUCTION_SPLIT_TO_VERIFY` kommt nicht zurück; der neue Hinweis ist informativ, kein offener Zustand.“

**As the code stands (main `c8688bf`):** `walkTenures` (`domains/depreciation/purchase-tenure.ts`) multiplies the fraction of every active component of the owner by `held / attributed` when the owner's share falls below the attributed share, and records each change with `split: true` when more than one component is active that day. `componentOf` (`domains/depreciation/purchase-component.ts`) raises `OWNER_SHARE_CHANGED` on the owner's year of the change and, under `split`, `SHARE_REDUCTION_SPLIT_TO_VERIFY` only while the rule's `shareReduction.verified` is `false`. It is `true` in `DE_AFA_BUILDING_LINEAR@1` and `@2`, so that flag is never raised.

**The rule (proposal):**

1. **The hint.** On a reduction with `split` (the owner held more than one purchase component that day), each affected component carries `SHARE_REDUCTION_SPLIT_BY_CONTRACT` on the owner's year of the reduction, next to `OWNER_SHARE_CHANGED`: `details: { date, from, to, componentIds }`, the same details as `OWNER_SHARE_CHANGED`'s change, `componentIds` naming all of the owner's components reduced that day.
2. **Informative.** The code joins `INFORMATIVE_CODES` (`domains/depreciation/schedule-review.ts`); the year stays as computed and is not `PROVISIONAL` because of it. The year's `flags` and `review.info` list it once with its components, as every flag (table above).
   **Where it sits (decided):** the hint is on the acquisition, that is on the owner's part of each affected purchase component (as `OWNER_SHARE_CHANGED` is), not on an entry of the owner beside the components; so its place in `review.info` follows the components and is unambiguous ("As implemented (VC-X-108)" 1).
3. **Text:** „Anteilig über alle Erwerbe gerechnet. Zuordnung laut Kaufvertrag und Grundbuch prüfen.“
4. **Raised regardless of the rule parameter.** The hint does not read `shareReduction.verified`; it is raised whenever `split` is true. The parameter and the dormant `SHARE_REDUCTION_SPLIT_TO_VERIFY` branch stay as they are (open question 1).

**Edge cases (proposal):** one component held on the day gives `OWNER_SHARE_CHANGED` only; two reductions in one year give two entries, one per date.

**Effect on clients and tests:** additive (a new informative component flag). ACC8 has no owner with two purchases, so its figures and flags stay. Tests: A at `1/1` from W and X sells `1/2` → W and X each carry the hint in the year of the sale with both component ids, the figures unchanged; one purchase, the same sale → no hint; the year is not `PROVISIONAL` and lists the code in `review.info`. **Mutations:** raise it without `split`; leave it out of `INFORMATIVE_CODES`; raise it only on the first component. Each must turn a test red.

**Migration:** none.

**Open question (decided as proposed, below):**

1. **The dormant `SHARE_REDUCTION_SPLIT_TO_VERIFY`.** **Proposal:** leave the branch and the rule parameter `shareReduction.verified` as they are: the flag is never raised (`verified: true`), and removing the parameter would move the pins of `DE_AFA_BUILDING_LINEAR@1` and `@2`. **Alternative:** remove only the code branch (no pin moves); the parameter stays.

### Decided (Entscheidung des Projektinhabers, 2026-12-21)

**The decision (verbatim; Entscheidung des Projektinhabers, 2026-12-21, on #547):** „Alle fünf wie vorgeschlagen, mit einer Korrektur an meiner eigenen Vorgabe zur Antwortform.“ On this question: „**4. `SHARE_REDUCTION_SPLIT_TO_VERIFY`:** bleibt unverändert, Parameter und Zweig. Keine Pin-Bewegung für einen ruhenden Zweig.“ And, without a further question: „bei VC-X-108 festhalten, dass der Hinweis am Erwerb steht und nicht am Eigentümer, damit die Reihenfolge in `review.info` eindeutig ist.“

- **Question 1: as proposed.** The parameter `shareReduction.verified` and the dormant branch stay; no pin moves.
- **The hint's place:** on the acquisition (each affected purchase component), not on the owner (rule 2).

### As implemented (VC-X-108)

Code PR #548 (step 6 of the order in `owner-decisions.md` §9). No migration, no rule version, no calculation change; no pin moves.

1. **The hint:** `componentOf` (`domains/depreciation/purchase-component.ts`) pushes `SHARE_REDUCTION_SPLIT_BY_CONTRACT` next to `OWNER_SHARE_CHANGED` for each change with `split`, on the owner's part of each purchase component reduced that day (on the acquisition, not the owner), `details: { date, from, to, componentIds }` as `walkTenures` records them. It does not read `shareReduction.verified`; the dormant `SHARE_REDUCTION_SPLIT_TO_VERIFY` branch and the parameter stay (decided), so a test registry with `verified: false` shows both.
2. **Informative:** the code joins `INFORMATIVE_CODES` (`schedule-review.ts`); the year stays `CALCULATED`, and `review.info` counts it once per component carrying it.
3. **Not in the capitalised items:** a capitalised item's or separate asset's part (`item-component.ts`) records no `split`, so it carries `OWNER_SHARE_CHANGED` only, as before.
4. **Tests:** `schedule-tenure.test.ts`: A holding W and X reduced to `1/2` → both components carry the hint with both ids, `CALCULATED`, `review.info` with count 2 and not open, no hint in the year before; with the parameter `false` both flags; the review's reference case (130,000.00) with the hint on both purchases and the figures unchanged; one purchase only → `OWNER_SHARE_CHANGED` alone.
5. **Mutations, each turning a test red:** raise it without `split`; leave it out of `INFORMATIVE_CODES`; raise it only on the first component.

---

# 59B. Capitalised Items and Separate Assets (VC-8-03, implemented: migration 0051)

**Status:** implemented (VC-8-03, migration 0051). The deviations and interpretations are listed under "As implemented (VC-8-03)" below.

**Decided on 2026-10-31 (the owner: "Ja als vorläufig"):** open questions 1, 2 and 4 are decided as **proposed**, provisional until the tax advisor confirms them, as the disposal year (§59A). The start of a later cost is `START_OF_YEAR`, flagged `SUBSEQUENT_COST_START_TO_VERIFY`; its end is the pooled basis (`POOLED_BASIS`), flagged `SUBSEQUENT_COST_END_TO_VERIFY` in the years the readings differ; a separate asset acquired before 2023 stays not computable (`NO_APPLICABLE_RULE`) until a verified earlier version of `DE_AFA_MOVABLE_LINEAR` exists. Each open flag makes the figure `PROVISIONAL` (§59A `calculationStatus`), never final, and never 0.00 in place of a missing figure. Questions 3 and 5 keep the specified behaviour (reviewer agreed; owner to confirm).

**Update (2026-10-31):** §59A's decisions apply to the items of a building as written there: a purchase before 2006 is `HISTORICAL_RULE_NOT_SUPPORTED`, years 2006–2022 are computed with `DE_AFA_BUILDING_LINEAR@1` and flagged `HISTORICAL_RULE_TO_VERIFY` (since 2026-11-01 only an item part at a shorter useful life, §59A "Resolved by the tax review (2026-11-01)"), so the statements below about items dated before 2023 and the "nominal last month" read 2006 for 2023 at implementation; the disposal year is cut off at the buyer's `economicTransferDate` or not computable (`DISPOSAL_DATE_MISSING`; `END_DATE_ASSUMED` is withdrawn). **Separate assets** (`DE_AFA_MOVABLE_LINEAR`) acquired before 2023 stay `NO_APPLICABLE_RULE` until a verified earlier version of `DE_AFA_MOVABLE_LINEAR` exists (open question 4, decided 2026-10-31).

Decisions P8-D2 (2), P8-D6, P8-D7, P8-D8 and P8-D11 of `docs/development/phase-8-plan.md` (P8-D7 decided on 2026-10-30: option 1; P8-D6 still VERIFY; AGENTS.md §17, ADR-010, ADR-041; `docs/germany/depreciation.md` v0.2 §1, §5, §6, §7; `verification-checklist.md` B6, B8, B9, B11). VC-8-03 adds two things to the schedule of §59A:

1. **Capitalised items as components of the building:** every source that Taxation places in the tax-year view's `capitalized` (§58C), that is every counting source whose current classification has `treatment` `CAPITALIZED`, later Herstellungskosten and anschaffungsnahe Herstellungskosten alike, becomes a component of `kind` `CAPITALIZED_ITEM` (the extension point of §59A). It raises the building's basis at the building's rate (B11). A refund lowers it.
2. **Separate assets** (`assetType` `SEPARATE_ASSET`, lifting §59's `400 NOT_SUPPORTED`): a movable asset such as a complete Einbauküche over 10 years (B8; BFH IX R 14/15), recorded with its useful life, its acquisition date and the capitalised items it consists of. Those items leave the building's basis. Its own rule is `DE_AFA_MOVABLE_LINEAR@1`.

It also settles the open design problem of §59 ("Not in VC-8-01") and P8-D11: **how Depreciation reads the capitalised items, which are Taxation's derivation, and how the tax-year view (Taxation, VC-8-05) reads the schedule, without an import cycle.** The answer is below ("Depreciation, Taxation and infrastructure: no cycle").

The schedule is still **computed on every read** and stores nothing (P8-D10). The new commands store only the separate asset's facts and its item links. No cash, no split, no classification is written (AGENTS.md §7, §16, §17). Recorded versions are VC-8-04's (§60), and the AfA in the tax-year view is VC-8-05's (§58C).

### Routes

No new route. Changed:

```text
POST /api/v1/depreciation-assets                                              (§59; accepts SEPARATE_ASSET, §59B)
POST /api/v1/depreciation-assets/{assetId}/amend                              (§59; the separate asset's fields, §59B)
POST /api/v1/depreciation-assets/{assetId}/confirm                            (§59; a separate asset's facts, §59B)
POST /api/v1/depreciation-assets/{assetId}/void                               (§59; frees its items, §59B)
GET  /api/v1/depreciation-assets/{assetId}[?year=]                            (§59; the separate asset's fields and rate)
GET  /api/v1/property-references/{propertyReferenceId}/depreciation-assets    (§59; lists separate assets too)
GET  /api/v1/depreciation-assets/{assetId}/schedule                           (§59A; CAPITALIZED_ITEM components; a separate asset's schedule)
GET  /api/v1/tax-rules, /api/v1/tax-rules/{ruleCode}                          (§58; lists DE_AFA_MOVABLE_LINEAR from VC-8-03)
```

- **Domain owner:** Depreciation (P8-D11). It never reads a Taxation table or calls a Taxation function itself; the capitalised items arrive as Depreciation's own input type, filled in infrastructure from Taxation's derivation (below). **Authorization:** the caller's Realm, as every DE route; a linked item's source belongs to the asset's Realm and PropertyReference (the guard of 0051, below).
- **No cash, no MRE, no classification written** (P8-D14). Taxation's classifications stay the only place where "this is Herstellungskosten" is said; Depreciation reads them and never changes one.

### Which items count (P8-D2 (2), P8-D6)

- **Exactly the view's `capitalized` items, over every year:** a source of the asset's PropertyReference (a split, a reserve withdrawal, a Sonderumlage use; §55, §58B) that **counts** (`counts: true`) and whose **current classification** has `treatment` `CAPITALIZED`. Its placement is §58C's (`placementOf` → `CAPITALIZED`). A deposit closing is never one (its lines are income lines, §58A).
- **Only a classification moves the basis** (P8-D2, §58B: "DE changes nothing on its own"). No default of a registered rule has `treatment` `CAPITALIZED` (`DE_CATEGORY_DEFAULTS@1`, `DE_WEG_SPENDING@1`), so a source with `origin` `DEFAULT` is never a component. Should a later rule version give one, it is **not** taken: the adapter keeps `origin` `CLASSIFICATION` only (a registry test asserts that no registered default is `CAPITALIZED`, so the guard is visible when one is added).
- **A suggestion moves nothing.** The anschaffungsnahe check's `suggestion` (`treatment: "CAPITALIZED"`) and its flag `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` change no meaning (§58B). Above 15 % the sources stay `DEDUCTIBLE` (or `DISTRIBUTED_82B`) in the Werbungskosten until the user supersedes their classification with `CAPITALIZED` and `anschaffungsnaheAcquisitionId` (§58B). **Never automatically from the 15 % check.** From that classification on, the source is a component like any other, flagged `ANSCHAFFUNGSNAHE_CAPITALIZED` (informative) with `details: { acquisitionId }`. A source capitalised on the check that later falls below 15 % keeps its classification and stays a component; §58B's `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` is carried onto it (open, as in §58C). **VC-X-56 (implemented 2026-12-20, #535, migration 0083):** a WEG statement cost line classified `CAPITALIZED` on the check becomes a fourth item source type (`WEG_STATEMENT_COST_LINE`; §58M "Amendment: the Hausgeld maintenance share above 15 %", items 11–13).
- **Confirmed only feeds a figure.** A classification in `USER_CONFIRMED` or `ADVISOR_CONFIRMED` feeds the component. One in `NEEDS_REVIEW` makes the component **not computable** (`ITEM_CLASSIFICATION_NEEDS_REVIEW`, open): it is listed with its basis, and its amounts are `null`. It is in no Werbungskosten line either (§58C places it in `capitalized`), so the year shows `PARTIAL`, never a figure without it. The accepted states are the rule parameter `basis.capitalizedItemReviewStates` (below), never a constant.
- **Never twice:**
  - an item in `capitalized` is in no Werbungskosten line (§58C's placement), and the basis reads exactly that list;
  - each item is a component of **exactly one** asset: the `ACTIVE` separate asset that links it (below), else the `ACTIVE` building of its PropertyReference;
  - one component per source (`componentId`), whatever the number of years its classification has existed;
  - a reclassification (a new classification superseding the `CAPITALIZED` one) removes the component on the next read; a refund is its own source and its own component (below).
- **Without an `ACTIVE` building asset** the items have no schedule to be part of. The building route cannot be read, and VC-8-05's view names them with the reason `NO_ASSET` (pointer below).

### The component (`kind` `CAPITALIZED_ITEM`)

- **`componentId`** is `{sourceType}:{sourceId}:{sourcePosition}`, as §59A reserved it; for a split, which has no position, `TRANSACTION_SPLIT:{splitId}`.
- **`source`:** `{ sourceType, sourceId, sourcePosition, classificationId, reviewState, taxCategory, date, dateSource, taxYear, anschaffungsnaheAcquisitionId }`, as the item's tax-meaning read gives them (§55, §58B).
- **The basis** is the item's signed `lineAmount` in `capitalized` (§58C "Signs"): an `OUTFLOW`, a withdrawal and a use positive, a refund (`INFLOW`) negative. It is the source's **gross** amount: `netAmount` (§58B) serves the 15 % threshold only and never the basis (P8-D2). For a private landlord without a VAT option, non-deductible input VAT belongs to the production cost (§ 9b Abs. 1 EStG; reviewer input on #173). Confirmed by the Prüfbericht 01.11.2026, Frage 10 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01), within the scope without a VAT option; no longer VERIFY. A landlord who opted under § 9 UStG is out of scope (P8-D13), as in §59A.
- **Order:** the purchase components first (§59A), then the items by their start month, then `componentId`.
- **The date** that decides the start is the item's `date` as Phase 7 has it (booking date, withdrawal or use date; P8-D6), not its tax year by §58A (P8-D5: "a capitalised item keeps its own date"). Where the two differ (a `taxYear` override, the 10-day rule), the component carries `CAPITALIZED_YEAR_DIFFERS` (open) with `details: { date, taxYear }`: the view lists the item in `capitalized` of its tax year while the AfA starts by its date, and a person should see that. The item's own date flags are carried as they are: `DATE_IS_BOOKING_DATE` (informative, P8-D6) and `WITHDRAWAL_DATE_ASSUMED` (informative here: a confirmed classification stands for the item, §58C's level).

### The start (P8-D6; `subsequentCostStart`, a proposal)

From when a capitalised item counts is **not covered by `depreciation.md`** (phase-8-plan §3, 1). This spec **proposes** the reviewer's reading and marks it, as §59A does with the disposal year:

- **`START_OF_YEAR`** (P8-D6 option 1; reviewer input on #173: R 7.4 Abs. 9 S. 3 EStR treats later Herstellungskosten as incurred at the start of the year in which they arise): the item's first month is **January of the year of its date**, with no special case for anschaffungsnahe items (P8-D6 option 3 has no basis, per the reviewer). **VERIFY**, to be confirmed with the tax advisor.
- **Not before the owner's start** (this spec's reading, part of the same VERIFY point): an owner's part never starts before the first month of the owner's tenure that holds the item's date. An item dated in the year of the purchase therefore starts with the purchase, not in January: a repair on 2026-09-15 after a transfer on 2026-07-01 counts from July 2026 (6/12), as the building does. Treating it "as incurred at the start of the year" cannot give AfA for months before the owner held the building.
- **The rule parameter** `subsequentCostStart` (§59A reserved it) of `DE_AFA_BUILDING_LINEAR@1`: `{ method: "START_OF_YEAR", notBeforeOwnerStart: true, verified: false, legalBasis: "R 7.4 Abs. 9 S. 3 EStR (reviewer input on #173; VERIFY)" }`. The code also implements `method` `MONTH_OF_DATE` (P8-D6 option 2: the month of the date counts in full, prorated as P8-D5), so the choice is one line in the rule and ACC8's figures for both are tested (a test registry with `MONTH_OF_DATE`). P8-D6's option 3 is not implemented.
- **`SUBSEQUENT_COST_START_TO_VERIFY`** (open) while `verified` is false, with `details: { date, method, firstMonth, legalBasis }`. It is a flag of the **component** and so marks **every** year of the item `PROVISIONAL` (as implemented, review on #186/#187; "As implemented (VC-8-03)" 1): the start changes the first and last year's amounts and every later residual value, as a component flag of §59A does (§59A "As implemented (VC-8-02)" 10; `TRANSFER_DATE_ASSUMED` is withdrawn, the start without `economicTransferDate` is now the reason `TRANSFER_DATE_MISSING`, VC-X-33). **Alternative** (open question 1): the item's amounts left empty (`null`) until verified, as P8-D9's wording for the disposal year.
- **Once the tax advisor confirms** before VC-8-04 freezes version 1 (§59), the parameter's `verified` (and `method`, if the answer differs) changes in version 1 and the flag disappears. After VC-8-04 a new rule version is needed (§59A, "`end.disposal.verified`").

### The rate and the end (B11; P8-D6, P8-D9)

- **The building's rate, applied to the item** (B11: "Die weitere AfA folgt der für das Gebäude einschlägigen gesetzlichen Methode"; P8-D6: no mode of its own, no "Restwert-AfA"): the rate of each year is the band's `ratePercent` of the rule version selected for that year (§59), as an exact fraction, from the asset's completion year. The asset's reasons (`ASSET_VOID`, `COMPLETION_YEAR_MISSING`, `ASSET_NOT_CONFIRMED`) stop the item components as they stop the purchases (§59A).
- **An owner whose purchase uses a confirmed shorter useful life** (§59, P8-D4): the owner's part of the item takes the rate of that owner's purchase component whose tenure holds the item's date (B11 literally: the building's method is then § 7 Abs. 4 S. 2). It follows that component's state: `1/usefulLifeYears` when the entry applies, flagged **`SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`** (open; whether later costs then run over the building's remaining useful life is not covered by `depreciation.md`, **VERIFY**; **specified by §59G (VC-X-41, not implemented):** they run over the remaining useful life, and the flag is withdrawn); not computable with `USEFUL_LIFE_NOT_CONFIRMED` when the entry is not confirmed; the band's rate when it is not shorter. A part of an owner without a purchase component (an heir who bore the cost, `OWNER_WITHOUT_ACQUISITION` in §59A) and the `NOT_OWNED` part take the band's rate.
- **`NO_APPLICABLE_RULE`:** an item whose first month lies before 2023 (no version of `DE_AFA_BUILDING_LINEAR` before 2023-01-01, §59) is not computable in any year, as a purchase that starts before 2023 (§59A): its residual value in 2023 depends on the earlier years. An item dated 2023 or later on a building bought before 2023 is computable only where its figures do not depend on the purchase's earlier years (review on #180):
  - the purchase's **nominal last month** is its start month plus its run at its band (600, 480 or 400 months) or at `1/n` (`12·n`), i.e. its end **if** the rates before 2023 were those of `@1`. That is only the context of §59A open question 2 (**VERIFY**, not decided); the actual last month depends on the pre-2023 rates, which are not verified (`NO_APPLICABLE_RULE`);
  - **under `POOLED_BASIS`** (the proposal) the pool needs the purchase's exhaustion month and its residual value from the year in which it can end. So the owner's item parts of that pool are **not computable from the year of the purchase's nominal last month on** (`NO_APPLICABLE_RULE` with `details: { poolComponentId, nominalLastMonth }`), as the purchase's own years are; an item that starts in or after that year (a building bought long ago and nominally written off) is not computable in any year. The years before are computed: while the purchase runs, the pooled figures equal the item's own series (below), which holds as long as the pre-2023 rates were not above today's bands (the same VERIFY point). Once a version 0 of the rule is verified, the purchase becomes computable and the pool with it;
  - **under `PER_ITEM_SERIES`** the item part is computable in every year (its series is its own), and its years from the purchase's nominal last month on carry `SUBSEQUENT_COST_END_TO_VERIFY` (below).
- **The end: one pooled basis per ownership tenure** (a proposal; review on #179, made precise on #180). R 7.4 Abs. 9 EStR, as the reviewer quoted it from memory (**VERIFY**, the wording of the EStR to be read before it is relied on; AGENTS.md §30): **S. 1:** for a building depreciated under § 7 Abs. 4 S. 1 EStG, the further AfA is the previous percentage of the previous basis increased by the subsequent Herstellungskosten; **S. 2:** where the full depreciation is not reached within the actual useful life, the AfA may be based on the remaining useful life. The schedule therefore treats the parts of one **pool** as **one basis**: each month depreciates the rate × the whole basis started so far (with the still-held fractions), until the **whole** residual value is zero; the last month takes what is left (`end.exhaustion` `REMAINDER_IN_LAST_MONTH`, §59A's arithmetic: exact fractions, cumulative half-up rounding per owner part and year). Each point below that the EStR wording does not settle is part of the same **VERIFY** question (open question 2), with the stated proposal:
  - **The pools.** One pool per **ownership tenure** (§59A "Per owner"), not per owner: the owner's purchase part of that tenure and the owner's item parts whose date that tenure holds. An owner who sells and buys back has a new tenure, a new purchase component (§59A) and a new pool; the earlier pool ends with its tenure and keeps its residual. The item parts of a tenure without a purchase component (an heir, `OWNER_WITHOUT_ACQUISITION`) form a pool of their own at the band's rate, as do the building's `NOT_OWNED` item parts (no tenure, no end but exhaustion). A separate asset is never pooled with the building (its items are its own basis, above).
  - **The rate in a pool.** Every part of an owner's pool takes the rate of the owner's purchase component (B11, above), so a pool has one rate: a purchase at `1/n` and its items run at `1/n` (flagged `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`), while heir and `NOT_OWNED` parts, at the band's rate, are pools of their own and never mixed with it. Should two parts of one pool still have different rates in a month (a later rule version changing a rate from a year on), each part contributes its own rate (below).
  - **The arithmetic, replacing §59A's monthly cap.** Each positive part `p` of the pool keeps its consumed fraction `u_p` (0 at its start, 1 when exhausted). In a month, with `f_p` its still-held fraction (§59A; for an item part relative to the share on the item's date, above) and `b_p` its basis:
    - its **own step** is §59A's capped step, `own_p = min(rate_p / 12, 1 − u_p)`;
    - the pool's **allowance** is `A = Σ f_p · b_p · rate_p / 12` over every positive part already started, **exhausted ones included**: the rate × the whole basis, each part weighted by the fraction still held;
    - the **overflow** `O = A − Σ f_p · b_p · own_p` is zero while every part runs, and positive once a part is exhausted (or exhausts within the month). It goes to the parts still running **oldest first** (start month, then `componentId`): part `p` takes `extra_p = min(O_left / (f_p · b_p), 1 − u_p − own_p)`, and `O_left` falls by `f_p · b_p · extra_p`. Overflow that no part can take lapses: the pool has ended;
    - the part's amount of the month is `f_p · b_p · (own_p + extra_p)`, and `u_p` grows by `own_p + extra_p`. So no part ever exceeds its basis (`u_p ≤ 1`), as §59A's cap guaranteed, and the owners + `NOT_OWNED` still sum to the components and the property to the cent.
  - **Refunds** (negative parts, "A refund" below) take no part in the allowance or the overflow, and "oldest first" orders the positive parts only: a refund runs as a series of its own at the pool's rate, as under `PER_ITEM_SERIES`, so it neither takes overflow nor lengthens or shortens the pool. **Alternative:** a refund lowers the pooled basis and so the allowance from its start month (VERIFY, open question 2).
  - **A sale** ends the pool with its tenure, by §59A's end rules (the cut-off at the buyer's `economicTransferDate`, else the year not computable with `DISPOSAL_DATE_MISSING`; `endMonthCounts`; `DISPOSAL_YEAR_TO_VERIFY`) instead of by exhaustion: no part of it depreciates after the last month, no overflow passes beyond it, and each part's residual value stays (P8-D8). A share reduced within the tenure lowers each part's `f_p`, and with it both the part's own step and its share in the allowance.
  - **The components stay visible.** While every part of the pool runs, the overflow is zero and each part depreciates its own rate × its own basis, so the components' figures are those of §59A and the response above.
  - **Both readings give the same figures until the first part of the pool is exhausted** (in practice the purchase, 33 to 50 years after it at the band rate): up to then the rate × the whole basis is the sum of the rate × each part. Afterwards the per-item reading (each item part a linear series of its own, at the rate × the item only, ending with the item's own last month) gives less per year and ends later; the pooled reading goes on at the rate × the whole basis and ends earlier.
  - **The remaining useful life of S. 2** is an option of the taxpayer that needs an input DE does not hold (the building's remaining useful life when the cost arises, with its evidence, as §59's shorter useful life). It is **not computed** in VC-8-03; the parameter names it (`remainingUsefulLife`, below), and a later item adds the input once the tax advisor confirms the reading.
  - **`SUBSEQUENT_COST_END_TO_VERIFY`** (open) covers the difference, under either value of the parameter. The schedule computes each pool under both readings (the code implements both) and flags **every** owner's (and `NOT_OWNED`'s) year in which their item parts' amounts differ between the two: from the year of the first month after the first exhaustion of a part while another part of the pool still runs, **through the later of the two readings' last months**. Under `POOLED_BASIS` that is through the end of the **per-item** series, not only through the pool's end (review on #180): a year after the pool's end in which the per-item series still runs is listed in the schedule with the item part's amount 0.00 and the flag. (It is no active year for §60's recording, since the component's run ends with the selected reading; the open flag keeps it from being final.) `details: { exhaustedComponentId, exhaustedLastMonth, method, alternativeMethod, alternativeLastMonth, alternativeAmount }`, `alternativeAmount` being the owner's item amount of the year under the other reading. **ACC8** (synthetic): the purchase ends 2076-06; under `POOLED_BASIS` the repair ends 2076-07 and the use 2076-08, under `PER_ITEM_SERIES` 2076-12 and 2077-12; so A's and B's **2076 and 2077** carry the flag under either value, and under `POOLED_BASIS` their 2077 amount of the use is 0.00 with the per-item amount in `alternativeAmount`. Without a shorter useful life no flagged year lies before 2056 (a purchase from 2023 at 3 %), so no year a user files today carries it; with a short confirmed life, or on a purchase before 2023 (above), it can come much sooner.
  - **The alternative** `PER_ITEM_SERIES` is implemented as the second value of the parameter (as `MONTH_OF_DATE` for the start), so the advisor's answer is one line in the rule and the tests cover both.
- **The tenure ends** (a sale): the owner's part of the item ends with the owner's tenure, by §59A's end rules (the cut-off at the buyer's `economicTransferDate`, else the year not computable with `DISPOSAL_DATE_MISSING`; `end.disposal.endMonthCounts`; `DISPOSAL_YEAR_TO_VERIFY` while unverified). The residual value of the sold part stays; the buyer depreciates their own acquisition cost, which includes the improvement in the price (P8-D8). Nothing passes from the seller's item to the buyer.

### Per owner (P8-D8; §58C's parts)

- **The owners who bore the cost:** an item's owner parts are **§58C's per-item parts**: the participants on the item's share date (the `VALID` Ownerships covering the date, each with its exact share; `NOT_OWNED` for shares summing to less than 1), with the `lineAmount` in cents distributed by **largest remainder**, ties to the larger share, then `ownerPartyId`, `NOT_OWNED` last (§58C "Per owner", P7-D7 as decided on #168). This is P8-D8's "a capitalised item goes to the owners on its date, by the shares then (P7-D7)".
- **One function computes both:** the parts come from Taxation's pure `capitalizedItemsOf` (below), which uses the very functions of the view (`participantsOn`, `shareOut`, `domains/taxation/tax-year-view.ts`). So an owner's basis of an item equals, to the cent, the owner's part of that item in the view's `capitalized` at the owner level. A test compares them for every item of the e2e scenarios.
- **The owner's tenure** is §58C's (and §59A's): the continuous run of `VALID` Ownerships of the Party that holds the item's date. The **still-held fraction** of a month is the share the Party holds on a day of the month within the tenure divided by its share on the item's date, at most 1, as a running minimum (§59A, with "the share bought" read as "the share on the item's date"). An owner who later raises their share takes no more of an earlier item.
- **The arithmetic** is §59A's, per owner part: exact monthly fractions in `bigint`, cumulative half-up rounding per owner part and year, the component and the property **summed, never distributed**. Owners + `NOT_OWNED` = the component = its basis over its life, to the cent.
- **`NOT_OWNED` part** (shares summing to less than 1 on the item's date, §26.1): it depreciates at the asset's rate (the band's on the building, `1/usefulLifeYears` on a separate asset) from the item's start to exhaustion, with no tenure to end it. The component carries **`CAPITALIZED_ITEM_NOT_OWNED`** (open) with `details: { notOwnedBasis, date }`, and the schedule's year shows it in `notOwned` (no longer always `null`, as §59A foresaw). The owners' figures are complete only when the Ownerships are (as §58C's `OWNERSHIP_INCOMPLETE`).
- **`OWNER_WITHOUT_ACQUISITION`** (§59A) counts purchase components only: an item part never covers a share.
- **At the owner level** (`?ownerPartyId=`): the item components in which the Party has a part, each with that owner only, as §59A's purchase components.

### A refund of Herstellungskosten (§58C "Signs")

- **A refund is a component of its own:** a source classified `CAPITALIZED` with a negative `lineAmount` (a split `INFLOW`). DE does not link a refund to the item it refunds (no such field exists in Phase 7), so it is not netted; it lowers the basis from its own start by the same rules: the same start, rate and owners on its own date, with negative amounts.
- **Rounding of a negative part:** the cumulative rounding of §59A on the absolute value, the sign restored (as §58C distributes a negative item). Every year's amount of a refund part is ≤ 0, and its years sum to its basis.
- **Flags:** `CAPITALIZED_REFUND` (informative). **`REFUND_EXCEEDS_CAPITALIZED`** (open) when, for an owner (or `NOT_OWNED`), the sum of the bases of their item parts dated up to the refund's date is negative: a refund larger than what that owner capitalised, typically a refund dated after a sale or recorded against the wrong property. `details: { ownerPartyId, basisSum, refundComponentId }`. The owner's figures are computed all the same; the year is not final.

### Separate assets (P8-D7, decided option 1; B8, B9)

**The record.** A `DepreciationAsset` with `assetType` `SEPARATE_ASSET` (§59's record; data-model §38). Stored, beside §59's common fields (`propertyReferenceId`, `status`, `reviewState`, `advisorPartyId`, `sourceReferences`, `notes`, `voidedAt`, `voidReason`, `createdAt`, `version`):

- `depreciationMethod`: `LINEAR_7_1` (linear over the useful life, § 7 Abs. 1 EStG; depreciation.md §6). Default for a separate asset; `LINEAR_7_4` on a separate asset, or `LINEAR_7_1` on a building, is `400 NOT_ALLOWED`.
- `description` (required, 1–200): what the asset is, e.g. "Einbauküche, Wohnung 3 (synthetisch)".
- `usefulLifeYears` (required, integer 1–99): the useful life of § 7 Abs. 1 EStG. The rate is the exact fraction `1/usefulLifeYears`.
- `usefulLifeBasis` (required, 1–500): its legal or factual basis, e.g. "BFH IX R 14/15: Einbauküche als einheitliches Wirtschaftsgut, 10 Jahre (verification-checklist B8)". DE judges nothing: there is no table of useful lives in the project's documentation, and none is invented (AGENTS.md §30). A kitchen over 10 years is the one case `depreciation.md` §6 names.
- `acquiredOn` (required, a business date): the date of acquisition (Anschaffung), which sets the first month (§ 7 Abs. 1 S. 4 EStG, B6; depreciation.md §5). It is **never** taken from the items' dates: an invoice paid weeks after the delivery does not move the start.
- `items` (0–50): the capitalised items it consists of, each `{ sourceType, sourceId, sourcePosition }`. `sourceType` is `TRANSACTION_SPLIT`, `WEG_RESERVE_WITHDRAWAL` or `WEG_ASSESSMENT_USE` (`DEPOSIT_CLOSING` → `400 NOT_ALLOWED`); `sourcePosition` is required for the two WEG sources and not allowed for a split (as §58B). An empty list is allowed: the asset can be recorded before its invoice is classified, and its schedule says `NO_CAPITALIZED_ITEMS`.
- **Not on a separate asset:** `buildingCompletionYear` and `shorterUsefulLives` (`400 NOT_ALLOWED`). **Not on a building:** `description`, `usefulLifeYears`, `usefulLifeBasis`, `acquiredOn`, `items` (`400 NOT_ALLOWED`).
- **Derived, never stored:** its cost (the sum of its counting `CAPITALIZED` items), the start, every year's amount, the residual value, the owners' parts. No column holds any of them (the counter-check of §59 extended to the new columns).
- **Several separate assets** per PropertyReference are allowed (no unique index on the type).

**Its cost: capitalised items, linked.**

- **An item belongs to at most one `ACTIVE` asset.** The link removes it from the building's basis for as long as the separate asset is `ACTIVE`; the building's schedule lists it in `excludedItems` (`{ componentId, separateAssetId }`) so the user sees where it went. A partial unique index enforces it (0051, below).
- **At link time** (create, or an item new to the list in an amend), the item must exist in the Realm, belong to the asset's PropertyReference, **count**, and have a current classification with `treatment` `CAPITALIZED` **without** `anschaffungsnaheAcquisitionId` (order of checks below). A link is never a way to capitalise: classifying is Taxation's, by §56. An anschaffungsnahe item is Herstellungskosten of the **building** (§ 6 Abs. 1 Nr. 1a EStG, A2) and is summed in the building's 15 % check (§58B), so it cannot also be a separate movable asset (`409 ITEM_ANSCHAFFUNGSNAHE`).
- **Later, on read:** a linked item whose source no longer counts, or whose current classification is no longer `CAPITALIZED` (superseded by `DEDUCTIBLE`, for example) or has gained `anschaffungsnaheAcquisitionId`, is listed in the separate asset's schedule, **not computed**, with the reason `LINKED_ITEM_NOT_CAPITALIZED` (open) and `details: { counts, treatment, anschaffungsnaheAcquisitionId }`. It is in neither asset's basis: if it is now `DEDUCTIBLE`, it is in the Werbungskosten (§58C), and if it is anschaffungsnah, the user unlinks it (amend) to return it to the building. Nothing moves silently.
- **The GWG** (B9): a movable asset up to 800 € net is deducted at once (§ 9 Abs. 1 S. 3 Nr. 7 S. 2 EStG with § 6 Abs. 2 S. 1–3 EStG): that is Phase 7's `DEDUCTIBLE`, nothing to do here. A separate asset whose cost is at most the rule's `gwgHint.netThreshold` (800.00), either by its gross cost or by the sum of `netAmount` when every item has one, is flagged **`GWG_THRESHOLD_MAY_APPLY`** (informative): the user may prefer to classify it `DEDUCTIBLE`. DE does not decide it (the asset must be selbständig nutzbar, which DE cannot know). The **Sammelposten** of § 6 Abs. 2a EStG is not modelled (B9).

**Its schedule** (`GET /depreciation-assets/{id}/schedule` on a `SEPARATE_ASSET`, the shape of §59A):

- **One component per linked item** (`kind` `CAPITALIZED_ITEM`, the same `componentId`), with the item's basis and §58C's owner parts as above.
- **The start** is the **month of `acquiredOn`**, counted in full (§ 7 Abs. 1 S. 4 EStG; depreciation.md §5, B6: less 1/12 for each full month before the month of acquisition), for every item of the asset, and for an owner part not before the first month of the owner's tenure holding the item's date. `subsequentCostStart` does not apply: the items are the asset's acquisition cost, not later costs of it.
- **An item dated in a later calendar year than `acquiredOn`** may be a later cost of the movable asset, not its acquisition cost. How later costs of a movable asset are depreciated is not covered by `depreciation.md` (**VERIFY**, a new point). The schedule computes it from `acquiredOn` like the rest (the case of an invoice paid in January for a delivery in December is the common one) and flags it **`LATER_ITEM_TO_VERIFY`** (open) with `details: { date, acquiredOn }`.
- **The rate:** `1/usefulLifeYears`, exact, of the version of `DE_AFA_MOVABLE_LINEAR` selected for the year (below). **`NO_APPLICABLE_RULE`** for an asset whose `acquiredOn` lies before 2023, in every year (as §59A: the residual value of 2023 depends on the earlier years; open question 4).
- **The end:** exhaustion after `12 · usefulLifeYears` months, the remainder in the last month; the tenure's end by §59A's disposal rules and flags. The parameters are the movable rule's own (below), with the same values as the building's.
- **The asset's reasons** (no component computed while one holds): `ASSET_VOID`, `ASSET_NOT_CONFIRMED`, and `NO_CAPITALIZED_ITEMS` (no linked item counts as `CAPITALIZED`). `COMPLETION_YEAR_MISSING` does not apply.
- **Example** (synthetic; ACC8's owners A `3/5`, B `2/5`): an Einbauküche, `acquiredOn` 2027-04-20, 10 years, one split of 6,000.00 booked on 2027-04-28 and classified `taxCategory` `OTHER_EXPENSE`, `treatment` `CAPITALIZED`. A's part 3,600.00, B's 2,400.00. 2027: 9/12 of 600.00 = **450.00** (A 270.00, B 180.00); 2028–2036: 600.00 (A 360.00, B 240.00); 2037: 3/12 = 150.00 (A 90.00, B 60.00), the last month 2037-03; the 120 months sum to 6,000.00. The split is in the view's `capitalized` of 2027 and in **no** component of the building.

**Changes to §59's commands for a separate asset:**

- **Create** (`Idempotency-Key`, scope `depreciation-asset.create`): the body as above. **Order of checks:**
  1. `400`, all field errors at once: shape; the fields of the other type (`NOT_ALLOWED`); the separate asset's required fields (`REQUIRED`); `usefulLifeYears` (`INVALID_FORMAT`, `OUT_OF_RANGE`); `items` over 50 (`OUT_OF_RANGE`), an item twice (`DUPLICATE`), `sourcePosition` (`REQUIRED`, `NOT_ALLOWED`, `OUT_OF_RANGE` outside 1–1000);
  2. the PropertyReference: `404`;
  3. the advisor Party: `404`;
  4. the items, each check over all items in this order (as §59's step 4 as implemented): unknown or of another Realm → `404` with `details: { sourceType, sourceId, sourcePosition }` (a split, a statement or assessment, a position naming no withdrawal or use); of another PropertyReference → `422 ITEM_NOT_OF_PROPERTY`; not counting or not `CAPITALIZED` now → `409 CONFLICT` with `reason = "ITEM_NOT_CAPITALIZED"` and `details: { item, counts, treatment, reviewState }`; with `anschaffungsnaheAcquisitionId` → `409 CONFLICT` with `reason = "ITEM_ANSCHAFFUNGSNAHE"` and `details: { item, acquisitionId }`;
  5. an item linked to another `ACTIVE` asset → `409 CONFLICT` with `reason = "ITEM_IN_OTHER_ASSET"` and `details: { item, assetId }`.
  
  No `BUILDING_ASSET_EXISTS` for a separate asset. **Without a key,** a retried create makes a second asset only when its items list is empty; with items, the retry is refused as `ITEM_IN_OTHER_ASSET`. That is the same exposure as any create without a key (§15).
- **Amend** (`If-Match`): amendable are `description`, `usefulLifeYears`, `usefulLifeBasis`, `acquiredOn`, `items` (the **whole list**, as §59's `shorterUsefulLives`), `sourceReferences`, `notes`, and `reviewState` lowered. A change of `usefulLifeYears`, `acquiredOn` or `items` resets `reviewState` to `UNREVIEWED` (unless the body names `NEEDS_REVIEW`) and clears the advisor: a changed fact is never carried under an old confirmation (§59). The repository writes the item links **as a difference** (matched by `sourceType`, `sourceId`, `sourcePosition`), as §59's entries: an unchanged link is not touched, so an item whose classification changed since does not block the amend; only **new** items run step 4–5 of create. `AMENDED` lists `details.changedItems` (`{ item, change: "ADDED" | "REMOVED" }`).
- **Confirm:** confirms the separate asset's facts (`description`, `usefulLifeYears`, `usefulLifeBasis`, `acquiredOn`, the list of items). Its order of checks is §59's without `COMPLETION_YEAR_MISSING` (every fact is required, so there is always something to confirm).
- **Void:** as §59. The links stay as history, their `asset_status` follows to `VOID` (0051), and the items return to the building's basis on the next read. `VOIDED` lists the items.
- **Reads:** the single read and the list return the new fields (`null` on a building; `buildingCompletionYear` `null` and `shorterUsefulLives` `[]` on a separate asset). The `rate` block of a separate asset: `rule` `DE_AFA_MOVABLE_LINEAR@1` (or `null` before 2023), `band` `null`, `ratePercent` the display value of `1/usefulLifeYears` (§59's half-even rounding to four places, `"10.0000"` for 10 years), `legalBasis` `"§ 7 Abs. 1 EStG"`, `shorterThanYears` `null`, `shorterUsefulLives` `[]`, `reasons` from `ASSET_VOID`, `NO_APPLICABLE_RULE`, `ASSET_NOT_CONFIRMED`. The block gains `rate` (the exact fraction) on both types, additively: `"1/50"` for band `B`.

### Depreciation, Taxation and infrastructure: no cycle (P8-D11; the problem of §59 "Not in VC-8-01")

**The problem.** Depreciation must read the capitalised items, which are Taxation's derivation over cash (§55–§58C). The tax-year view, which is Taxation's (VC-8-05), must read the schedule, which is Depreciation's. `architecture.test.ts` refuses Depreciation → Taxation (§59), and both edges together would be a cycle. Its layer rules are: `domains/` may import `shared/` and another domain through its `index.js` only; `infrastructure/` may import `shared/` and `domains/`; `application/` may import `shared/` and `domains/`; `infrastructure/` never imports `application/`.

**Options weighed:**

1. **Ports owned by each consuming domain, implemented in `infrastructure/`** (chosen). Depreciation owns the input type of the capitalised items; Taxation owns the input type of the view's AfA block. `infrastructure/postgres/` imports both domains and fills each from the other's derivation, inside the one snapshot of the read.
2. **The derivation of capitalised items in a module both depend on.** Whether a source is `CAPITALIZED` is the whole of Taxation's meaning: the default rules, the classifications and their history, the tax year (§58A), the WEG sources and their counting rules (§58B), the § 82b parts and the anschaffungsnahe effects. A module below Taxation holding that would be most of Taxation; one holding only "the `CAPITALIZED` ones" would still need all of it. Rejected.
3. **Composition in `application/`**, which may import both domains. The schedule's capitalised input is derived **inside** the repository's transaction (the meanings are derived in `infrastructure/postgres/tax-classification-repository.ts`: `meaningsOf`, `effectsOf`), and VC-8-05 requires the view and the schedule to be read in **one** snapshot (phase-8-plan VC-8-05; P8-D14). Two repository calls from `application/` are two snapshots. One combined repository method would need a port type naming both domains' types, which only `application/` could declare, and `infrastructure/` may not import `application/`. Rejected.
4. **Lift the forbidden edge Depreciation → Taxation**, and let the view reach the schedule through infrastructure. It would tie the AfA domain to Taxation's internals (`TaxListItem`, its vocabulary) for a few fields of data, and Taxation already imports Acquisition and Ownership, which VC-8-02 keeps free of Taxation for the same reason. Rejected.

**The path chosen** (option 1). The domains never meet; they meet only in `infrastructure/postgres/`, which the layer rules allow to import both.

- **Taxation exports a pure function** `capitalizedItemsOf(sources, ownerships)` (new `domains/taxation/capitalized-items.ts`, exported through `domains/taxation/index.ts` with its result type `CapitalizedSource`): for each source whose meaning has `origin` `CLASSIFICATION` and placement `CAPITALIZED` (`placementOf`), its `lineAmount` (`signedCents`), its share date, its participants (`participantsOn`) and parts (`shareOut`), its classification's id, review state and `anschaffungsnaheAcquisitionId`, and its flags. The functions are the view's own, so the parts are the view's. Taxation does not know that Depreciation exists.
- **Depreciation owns its input type** `CapitalizedItem` (new `domains/depreciation/capitalized-item.ts`, exported through its index): `{ sourceType, sourceId, sourcePosition, propertyReferenceId, date, dateSource, taxYear, lineAmount, classificationId, reviewState, taxCategory, anschaffungsnaheAcquisitionId, counts, treatment, parts: [{ participant, ownershipIds, share, amount }], flags }`. It is plain data: no Taxation type in it. The schedule's read (§59A's snapshot read, the Depreciation port implemented by `PostgresDepreciationAssetRepository`) gains `capitalizedItems: readonly CapitalizedItem[]` and, for the building, the active links of the PropertyReference's separate assets. The commands' port gains the item check of a link (`items` → the refusals of steps 4–5), answered by the same adapter inside the command's transaction. The schedule (`domains/depreciation/schedule.ts`) receives them as input and never asks for them.
- **The adapter** `infrastructure/postgres/capitalized-items.ts` (new): `capitalizedItemsIn(trx, mreRealmId, propertyReferenceId, today, registry, capitalizedSources)`. It reads the capitalised sources of the PropertyReference through `capitalizedSources`, a reader the caller **passes in** (a function; the adapter does not import the repository, so `tax-classification-repository.ts` can reach this adapter through `tax-year-depreciation.ts` without a module cycle, §58C "VC-8-05"; review on #181). The reader is a new method of the tax repository, `capitalizedSources(trx, …)` (in `tax-classification-repository.ts`, beside `yearItems`; module-internal to `infrastructure/postgres/`, not on Taxation's port), which the repository passes as its own (`readTaxYear`) and the composition root (`main.ts`) passes to `depreciation-asset-repository.ts` (the schedule read, §60's record): the counting splits of the PropertyReference with a current `CAPITALIZED` classification (selected as `yearItems` selects § 82b sources, by `transaction_split_property_reference_idx` and the classification's current-per-source index) and the counting WEG sources of its memberships (`effectsOf`, as now), each derived by `meaningsOf` / `wegWithEffects` exactly as the list derives it, over **all** years. It reads the `VALID` Ownerships of the PropertyReference, calls `capitalizedItemsOf`, and maps each `CapitalizedSource` to a `CapitalizedItem` (a field-for-field copy). It runs in the caller's transaction, so the schedule's snapshot holds the items too.
- **For VC-8-05 (fixed here, shaped there):** Taxation owns the view's input type for the AfA block (`TaxYearRead.depreciation`, its shape written by VC-8-05's spec) and never imports Depreciation. A new adapter `infrastructure/postgres/tax-year-depreciation.ts` reads, in `readTaxYear`'s snapshot, the schedule inputs of the PropertyReference's `ACTIVE` assets (the snapshot read of §59A, factored to take a `trx`), runs Depreciation's pure schedule derivation for `year`, and maps the result to Taxation's type. So the view and the schedule come from one snapshot, and P8-D11's "the tax-year view reads the schedule through the Depreciation domain's index" becomes "through an infrastructure adapter that reads it through the Depreciation domain's index" (phase-8-plan P8-D11 amended).
- **The registry** reaches both derivations by injection, as now (`TAX_RULES` from `domains/tax-rules/`, the repository's default; §59).
- **The import graph** after VC-8-03, among the modules concerned: `infrastructure/postgres` → `domains/taxation`, `domains/depreciation`, `domains/tax-rules`; `domains/tax-rules` → `domains/taxation`, `domains/depreciation`; `domains/taxation` → `domains/acquisition`, `domains/ownership`, `domains/ledger`; `domains/depreciation` → `domains/acquisition`, `domains/ownership` (VC-8-02). Acyclic among the domains.

**Files** (VC-8-03 unless marked):

- **New:** `domains/taxation/capitalized-items.ts` and its test; `domains/depreciation/capitalized-item.ts`; `domains/depreciation/rules/de-afa-movable-linear.ts`; `infrastructure/postgres/capitalized-items.ts` and its tests; `infrastructure/postgres/migrations/0051_depreciation_separate_asset.ts`; `infrastructure/postgres/tax-year-depreciation.ts` (VC-8-05).
- **Changed:** `domains/taxation/index.ts` (the export); `domains/depreciation/asset.ts` (`SEPARATE_ASSET` supported, its fields, plans and fingerprint), `schedule.ts` (the item components, the separate asset's schedule), `rate.ts` (the movable rate), `rules/de-afa-building-linear.ts` (parameters added), `rules/versions.ts`, `index.ts`; `infrastructure/postgres/tax-classification-repository.ts` (`capitalizedSources`), `depreciation-asset-repository.ts` (the items in the schedule read, the links in the commands), `migrations/index.ts`; `application/depreciation-assets.ts` (the separate asset's inputs and refusals); `api/depreciation-assets.ts` (bodies, DTOs); `api/error-answers.ts` (four rows); `architecture.test.ts`.
- **Not changed:** `domains/taxation/tax-year-view.ts` (its `capitalized` stays as it is; a test proves the parts equal), every Taxation command, every Phase-7 test.

**`architecture.test.ts`:**

- `forbiddenEdges` gains `domains/taxation` → `domains/depreciation` ("Depreciation and Taxation meet only in infrastructure/, §59B"); the reason of the existing Depreciation → Taxation entry becomes the same text.
- The `it` that scans every domain file names both directions. The refused fixtures gain `['domains/taxation/probe.ts', '../depreciation/index.js']` and `['domains/taxation/rules/probe.test.ts', '../../depreciation/index.js']`; the allowed fixtures gain `['infrastructure/postgres/probe.ts', '../../domains/depreciation/index.js']` and `['infrastructure/postgres/probe.ts', '../../domains/taxation/index.js']`.
- **Counter-check:** an `import type { CapitalizedItem } from '../depreciation/index.js'` in a Taxation file, or of `TaxListItem` from Taxation in a Depreciation file, turns the test red (type-only imports are scanned, as `importSpecifiers` shows).

**Load order** (as #177's `domains/tax-rules/load-order-*.test.ts`):

- `infrastructure/postgres/capitalized-items-load-order-depreciation-first.test.ts` imports `../../domains/depreciation/index.js` as its **first** import, then `./capitalized-items.js`, and asserts that `DEPRECIATION_RULE_VERSIONS` holds both Depreciation rules, that `TAX_RULES.codes()` has **seven** codes with `DE_AFA_MOVABLE_LINEAR@1` resolvable, and that the adapter's mapping turns a synthetic `CapitalizedSource` into the expected `CapitalizedItem`. `…-taxation-first.test.ts` does the same with `../../domains/taxation/index.js` first. A third case calls `vi.resetModules()` and imports the adapter first, then both domain indexes dynamically, with the same assertions. Vitest isolates each file (`isolate`, the default), so each is a fresh load.
- The existing `domains/tax-rules/load-order-*.test.ts` expect seven codes.
- **Counter-check:** a Depreciation module importing Taxation's index (to reach `capitalizedItemsOf` directly) turns the architecture test red; a re-export of the adapter through `domains/depreciation/index.ts` is refused as a layer violation.

### The rules

**`DE_AFA_BUILDING_LINEAR@1`: parameters added** (additively: version 1 is not frozen before VC-8-04, §59). **After the renumbering** (§59A "The rule versions", decided 2026-10-31) the rule described here is `@2` (from 2023), and `@1` (2006–2022) carries the same added parameters:

| Parameter | Value | Source |
|---|---|---|
| `basis.capitalizedItemReviewStates` | `["USER_CONFIRMED", "ADVISOR_CONFIRMED"]`: the classification states that feed an item component | P8-D2; §57 |
| `basis.capitalizedItemAmount` | `"GROSS_LINE_AMOUNT"`: the item's signed `lineAmount` of §58C, never `netAmount` | P8-D2 (reviewer input on #173; § 9b Abs. 1 EStG, confirmed 2026-11-01: Prüfbericht Frage 10) |
| `subsequentCostStart` | `{ method: "START_OF_YEAR", notBeforeOwnerStart: true, verified: false, legalBasis: "R 7.4 Abs. 9 S. 3 EStR (reviewer input on #173; VERIFY)" }`; `method` may also be `MONTH_OF_DATE` | P8-D6; B11 |
| `subsequentCostRate` | `{ rate: "OWNER_PURCHASE_RATE", shorterLifeVerified: false }`: the owner's purchase component's rate (the band, or `1/n` with `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`) | B11; P8-D4, P8-D6 |
| `subsequentCostEnd` | `{ method: "POOLED_BASIS", remainingUsefulLife: { allowed: true, computed: false }, verified: false, legalBasis: "R 7.4 Abs. 9 S. 1–2 EStR (review on #179; VERIFY)" }`: one basis per ownership tenure (and one for the `NOT_OWNED` parts) at the rate until the whole residual is zero, the overflow to the running parts oldest first, refunds as their own series; `method` may also be `PER_ITEM_SERIES` (each item part to its own basis); `SUBSEQUENT_COST_END_TO_VERIFY` on every year in which the two differ, through the later end | depreciation.md §7; B11; P8-D9 |

- `source` gains "depreciation.md §6 v0.2; verification-checklist B11; phase-8-plan P8-D6".
- A registry test asserts that no registered default rule gives `treatment` `CAPITALIZED` (above, "Only a classification moves the basis").

**`DE_AFA_MOVABLE_LINEAR@1`** (new; `domains/depreciation/rules/de-afa-movable-linear.ts`, in `DEPRECIATION_RULE_VERSIONS`, registered in `TAX_RULES`):

| Field | Value |
|---|---|
| `ruleCode`, `version` | `DE_AFA_MOVABLE_LINEAR`, `1` |
| `title` | Lineare AfA beweglicher Wirtschaftsgüter (§ 7 Abs. 1 EStG) |
| `legalBasis` | § 7 Abs. 1 EStG (S. 4: the first year) |
| `effectiveFrom`, `effectiveTo` | `2023-01-01`, open: aligned with `DE_AFA_BUILDING_LINEAR@1`; earlier years are not computed until verified (open question 4) |
| `source` | `docs/germany/depreciation.md` §5, §6 v0.2 (verified 29.10.2026); verification-checklist B6, B8, B9; phase-8-plan P8-D7 |
| `parameters.usefulLife` | `{ from: "ASSET", minYears: 1, maxYears: 99, rate: "RECIPROCAL_OF_YEARS" }` |
| `parameters.firstYear` | `{ startMonthCounts: true, from: "ACQUIRED_ON", legalBasis: "§ 7 Abs. 1 S. 4 EStG" }` |
| `parameters.basis` | `{ itemReviewStates: ["USER_CONFIRMED", "ADVISOR_CONFIRMED"], amount: "GROSS_LINE_AMOUNT", laterItems: { verified: false } }` |
| `parameters.end` | the same object as `DE_AFA_BUILDING_LINEAR@1`'s `end` (§59A), including `disposal.verified` (`true` since 2026-11-01, Prüfbericht Frage 4) |
| `parameters.rounding` | `{ unit: "CENT", mode: "HALF_UP", method: "CUMULATIVE_PER_OWNER_PART" }` |
| `parameters.gwgHint` | `{ netThreshold: "800.00", legalBasis: "§ 9 Abs. 1 S. 3 Nr. 7 S. 2 i. V. m. § 6 Abs. 2 S. 1–3 EStG", sammelposten: false }`: the hint only (B9) |

- **Selection** by the tax year computed (§58), as the building rule. **Registry tests:** seven rules, none overlapping; the movable rule's `end`, `rounding` and `basis.amount` equal the building rule's (one end and one rounding for both); `GET /tax-rules` lists `DE_AFA_MOVABLE_LINEAR` with `status` `ACTIVE`. The two Phase-7 tests that list every rule (`api/tax-classifications.test.ts`, `tax-classification.e2e.test.ts`) list seven, `DE_AFA_MOVABLE_LINEAR` after `DE_AFA_BUILDING_LINEAR` (as VC-8-01 did).
- **Frozen with VC-8-04**, as the building rule (§59).

### Response

**The building's schedule** (ACC8, synthetic, property level, `?from=2027&to=2028`, after the user capitalised both sources on the anschaffungsnahe check, P8-D2 (2)): the repair of 2027-03-10, gross 35,700.00 (`netAmount` 30,000.00), and the Sonderumlage use of 2028-02-15, 9,000.00. The purchase component is §59A's, shortened here to its key fields; the Einbauküche is linked to a separate asset and therefore excluded.

```json
{
  "assetId": "6f1c2a9e-0000-4000-8000-000000000010",
  "propertyReferenceId": "6f1c2a9e-0000-4000-8000-000000000001",
  "assetType": "BUILDING",
  "level": "PROPERTY",
  "ownerPartyId": null,
  "computedOn": "2026-10-30",
  "range": { "from": 2027, "to": 2028, "truncated": false },
  "status": "AVAILABLE",
  "reasons": [],
  "asset": { "status": "ACTIVE", "buildingCompletionYear": 1995, "reviewState": "CONFIRMED" },
  "components": [
    {
      "componentId": "ACQUISITION:6f1c2a9e-0000-4000-8000-000000000002",
      "kind": "ACQUISITION",
      "status": "COMPUTABLE",
      "basis": { "amount": { "amount": "254400.00", "currency": "EUR" } },
      "years": [
        { "year": 2027, "months": 12, "amount": { "amount": "5088.00", "currency": "EUR" } },
        { "year": 2028, "months": 12, "amount": { "amount": "5088.00", "currency": "EUR" } }
      ]
    },
    {
      "componentId": "TRANSACTION_SPLIT:6f1c2a9e-0000-4000-8000-000000000071",
      "kind": "CAPITALIZED_ITEM",
      "source": {
        "sourceType": "TRANSACTION_SPLIT",
        "sourceId": "6f1c2a9e-0000-4000-8000-000000000071",
        "sourcePosition": null,
        "classificationId": "6f1c2a9e-0000-4000-8000-000000000081",
        "reviewState": "USER_CONFIRMED",
        "taxCategory": "MAINTENANCE",
        "date": "2027-03-10",
        "dateSource": "BOOKING",
        "taxYear": 2027,
        "anschaffungsnaheAcquisitionId": "6f1c2a9e-0000-4000-8000-000000000002"
      },
      "status": "COMPUTABLE",
      "reasons": [],
      "basis": { "amount": { "amount": "35700.00", "currency": "EUR" }, "netAmount": { "amount": "30000.00", "currency": "EUR" }, "amountUsed": "GROSS_LINE_AMOUNT" },
      "start": { "date": "2027-03-10", "dateSource": "ITEM_DATE", "method": "START_OF_YEAR", "month": "2027-01", "firstYearMonths": 12 },
      "rate": { "kind": "BAND", "band": "B", "ratePercent": "2", "rate": "1/50", "usefulLifeYears": null, "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
      "end": { "lastYear": 2076, "lastMonth": "2076-07" },
      "owners": [
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "ownershipIds": ["6f1c2a9e-0000-4000-8000-000000000041"], "share": "3/5", "basis": { "amount": "21420.00", "currency": "EUR" }, "firstMonth": "2027-01", "rate": "1/50", "tenure": { "from": "2026-07-01", "lastDay": null, "lastDaySource": null } },
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "ownershipIds": ["6f1c2a9e-0000-4000-8000-000000000042"], "share": "2/5", "basis": { "amount": "14280.00", "currency": "EUR" }, "firstMonth": "2027-01", "rate": "1/50", "tenure": { "from": "2026-07-01", "lastDay": null, "lastDaySource": null } }
      ],
      "notOwned": null,
      "years": [
        {
          "year": 2027,
          "rule": { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2, "band": "B", "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
          "months": 12,
          "amount": { "amount": "714.00", "currency": "EUR" },
          "cumulative": { "amount": "714.00", "currency": "EUR" },
          "residualValue": { "amount": "34986.00", "currency": "EUR" },
          "owners": [
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "months": 12, "fraction": "1/1", "amount": { "amount": "428.40", "currency": "EUR" }, "residualValue": { "amount": "20991.60", "currency": "EUR" }, "flags": [] },
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "months": 12, "fraction": "1/1", "amount": { "amount": "285.60", "currency": "EUR" }, "residualValue": { "amount": "13994.40", "currency": "EUR" }, "flags": [] }
          ],
          "notOwned": null,
          "flags": [{ "code": "SUBSEQUENT_COST_START_TO_VERIFY", "details": { "date": "2027-03-10", "method": "START_OF_YEAR", "firstMonth": "2027-01", "legalBasis": "R 7.4 Abs. 9 S. 3 EStR (reviewer input on #173; VERIFY)" } }]
        },
        {
          "year": 2028,
          "rule": { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2, "band": "B", "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
          "months": 12,
          "amount": { "amount": "714.00", "currency": "EUR" },
          "cumulative": { "amount": "1428.00", "currency": "EUR" },
          "residualValue": { "amount": "34272.00", "currency": "EUR" },
          "owners": [
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "months": 12, "fraction": "1/1", "amount": { "amount": "428.40", "currency": "EUR" }, "residualValue": { "amount": "20563.20", "currency": "EUR" }, "flags": [] },
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "months": 12, "fraction": "1/1", "amount": { "amount": "285.60", "currency": "EUR" }, "residualValue": { "amount": "13708.80", "currency": "EUR" }, "flags": [] }
          ],
          "notOwned": null,
          "flags": []
        }
      ],
      "flags": [{ "code": "ANSCHAFFUNGSNAHE_CAPITALIZED", "details": { "acquisitionId": "6f1c2a9e-0000-4000-8000-000000000002" } }]
    },
    {
      "componentId": "WEG_ASSESSMENT_USE:6f1c2a9e-0000-4000-8000-000000000091:1",
      "kind": "CAPITALIZED_ITEM",
      "source": {
        "sourceType": "WEG_ASSESSMENT_USE",
        "sourceId": "6f1c2a9e-0000-4000-8000-000000000091",
        "sourcePosition": 1,
        "classificationId": "6f1c2a9e-0000-4000-8000-000000000082",
        "reviewState": "USER_CONFIRMED",
        "taxCategory": "WEG_SPENDING",
        "date": "2028-02-15",
        "dateSource": "USE",
        "taxYear": 2028,
        "anschaffungsnaheAcquisitionId": "6f1c2a9e-0000-4000-8000-000000000002"
      },
      "status": "COMPUTABLE",
      "reasons": [],
      "basis": { "amount": { "amount": "9000.00", "currency": "EUR" }, "netAmount": null, "amountUsed": "GROSS_LINE_AMOUNT" },
      "start": { "date": "2028-02-15", "dateSource": "ITEM_DATE", "method": "START_OF_YEAR", "month": "2028-01", "firstYearMonths": 12 },
      "rate": { "kind": "BAND", "band": "B", "ratePercent": "2", "rate": "1/50", "usefulLifeYears": null, "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
      "end": { "lastYear": 2076, "lastMonth": "2076-08" },
      "owners": [
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "ownershipIds": ["6f1c2a9e-0000-4000-8000-000000000041"], "share": "3/5", "basis": { "amount": "5400.00", "currency": "EUR" }, "firstMonth": "2028-01", "rate": "1/50", "tenure": { "from": "2026-07-01", "lastDay": null, "lastDaySource": null } },
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "ownershipIds": ["6f1c2a9e-0000-4000-8000-000000000042"], "share": "2/5", "basis": { "amount": "3600.00", "currency": "EUR" }, "firstMonth": "2028-01", "rate": "1/50", "tenure": { "from": "2026-07-01", "lastDay": null, "lastDaySource": null } }
      ],
      "notOwned": null,
      "years": [
        {
          "year": 2028,
          "rule": { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2, "band": "B", "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG" },
          "months": 12,
          "amount": { "amount": "180.00", "currency": "EUR" },
          "cumulative": { "amount": "180.00", "currency": "EUR" },
          "residualValue": { "amount": "8820.00", "currency": "EUR" },
          "owners": [
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "months": 12, "fraction": "1/1", "amount": { "amount": "108.00", "currency": "EUR" }, "residualValue": { "amount": "5292.00", "currency": "EUR" }, "flags": [] },
            { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "months": 12, "fraction": "1/1", "amount": { "amount": "72.00", "currency": "EUR" }, "residualValue": { "amount": "3528.00", "currency": "EUR" }, "flags": [] }
          ],
          "notOwned": null,
          "flags": [{ "code": "SUBSEQUENT_COST_START_TO_VERIFY", "details": { "date": "2028-02-15", "method": "START_OF_YEAR", "firstMonth": "2028-01", "legalBasis": "R 7.4 Abs. 9 S. 3 EStR (reviewer input on #173; VERIFY)" } }]
        }
      ],
      "flags": [{ "code": "ANSCHAFFUNGSNAHE_CAPITALIZED", "details": { "acquisitionId": "6f1c2a9e-0000-4000-8000-000000000002" } }]
    }
  ],
  "excludedItems": [{ "componentId": "TRANSACTION_SPLIT:6f1c2a9e-0000-4000-8000-000000000061", "separateAssetId": "6f1c2a9e-0000-4000-8000-000000000011" }],
  "years": [
    {
      "year": 2027,
      "status": "AVAILABLE",
      "amount": { "amount": "5802.00", "currency": "EUR" },
      "residualValue": { "amount": "281754.00", "currency": "EUR" },
      "owners": [
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "amount": { "amount": "3481.20", "currency": "EUR" } },
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "amount": { "amount": "2320.80", "currency": "EUR" } }
      ],
      "notOwned": null,
      "flags": [{ "code": "SUBSEQUENT_COST_START_TO_VERIFY", "details": { "componentIds": ["TRANSACTION_SPLIT:6f1c2a9e-0000-4000-8000-000000000071"] } }]
    },
    {
      "year": 2028,
      "status": "AVAILABLE",
      "amount": { "amount": "5982.00", "currency": "EUR" },
      "residualValue": { "amount": "284772.00", "currency": "EUR" },
      "owners": [
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "amount": { "amount": "3589.20", "currency": "EUR" } },
        { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "amount": { "amount": "2392.80", "currency": "EUR" } }
      ],
      "notOwned": null,
      "flags": [{ "code": "SUBSEQUENT_COST_START_TO_VERIFY", "details": { "componentIds": ["WEG_ASSESSMENT_USE:6f1c2a9e-0000-4000-8000-000000000091:1"] } }]
    }
  ],
  "review": { "open": [{ "code": "SUBSEQUENT_COST_START_TO_VERIFY", "count": 2 }], "info": [{ "code": "ANSCHAFFUNGSNAHE_CAPITALIZED", "count": 2 }] },
  "ruleVersions": [
    { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 2, "title": "Lineare Gebäude-AfA im Privatvermögen (§ 7 Abs. 4 EStG)", "legalBasis": "§ 7 Abs. 4 S. 1 Nr. 2 und S. 2 EStG", "status": "ACTIVE", "years": [2027, 2028] }
  ]
}
```

- **The figures** (ACC8): 2 % of 35,700.00 is **714.00** a year, A `3/5` 428.40 and B `2/5` 285.60 (§58C's parts of 21,420.00 and 14,280.00); 2 % of 9,000.00 is **180.00**, A 108.00 and B 72.00. Under the proposal (`START_OF_YEAR`) the repair counts 12/12 in 2027 and the use 12/12 in 2028; under `MONTH_OF_DATE` they would be 595.00 (10/12) and 165.00 (11/12), as phase-8-plan's ACC8 shows. The year totals: 2027 5,088.00 + 714.00 = **5,802.00**; 2028 5,088.00 + 714.00 + 180.00 = **5,982.00**; the residual value at the end of 2028 is 241,680.00 + 34,272.00 + 8,820.00 = 284,772.00.
- **The extension** of ACC8 (a split of 2030-09-15, 12,000.00, `CAPITALIZED` without `anschaffungsnaheAcquisitionId`, outside the window): **240.00** a year from 2030 (A 144.00, B 96.00), so 2030 is 6,222.00; it carries `SUBSEQUENT_COST_START_TO_VERIFY` in 2030 and no `ANSCHAFFUNGSNAHE_CAPITALIZED`.
- **Before the user capitalises** (both sources `DEDUCTIBLE`, the check `ABOVE_THRESHOLD` with its suggestion): the schedule has the purchase component only, 5,088.00 in 2027 and 2028. The suggestion changes nothing.
- **New fields:** `components[].source`, `start.method`, `owners[].firstMonth`, `owners[].rate` and `owners[].ownershipIds` (on item components; a purchase component's `owners` stay as §59A's), `notOwned` on the component and its years (`{ share, basis }` resp. Money, else `null`), and `excludedItems` on the building (on a separate asset `null`). `start.dateSource` is `ITEM_DATE` for an item of the building and `ACQUIRED_ON` for an item of a separate asset; `start.date` is then `acquiredOn`.
- **Order:** components as above; `excludedItems` by `componentId`; the rest as §59A.

**A separate asset, create** (`POST /api/v1/depreciation-assets`):

```json
{
  "propertyReferenceId": "6f1c2a9e-0000-4000-8000-000000000001",
  "assetType": "SEPARATE_ASSET",
  "description": "Einbauküche, Wohnung 3 (synthetisch)",
  "usefulLifeYears": 10,
  "usefulLifeBasis": "BFH IX R 14/15: Einbauküche als einheitliches Wirtschaftsgut, 10 Jahre (verification-checklist B8)",
  "acquiredOn": "2027-04-20",
  "items": [{ "sourceType": "TRANSACTION_SPLIT", "sourceId": "6f1c2a9e-0000-4000-8000-000000000061", "sourcePosition": null }],
  "sourceReferences": ["Lieferschein 2027-04-20 (synthetisch)"],
  "reviewState": "UNREVIEWED",
  "notes": null
}
```

**Its schedule** (after `confirm`; property level, `?from=2027&to=2028`, abridged to the fields that differ from the building's):

```json
{
  "assetId": "6f1c2a9e-0000-4000-8000-000000000011",
  "assetType": "SEPARATE_ASSET",
  "status": "AVAILABLE",
  "asset": { "status": "ACTIVE", "description": "Einbauküche, Wohnung 3 (synthetisch)", "usefulLifeYears": 10, "acquiredOn": "2027-04-20", "reviewState": "CONFIRMED" },
  "components": [
    {
      "componentId": "TRANSACTION_SPLIT:6f1c2a9e-0000-4000-8000-000000000061",
      "kind": "CAPITALIZED_ITEM",
      "status": "COMPUTABLE",
      "basis": { "amount": { "amount": "6000.00", "currency": "EUR" }, "netAmount": null, "amountUsed": "GROSS_LINE_AMOUNT" },
      "start": { "date": "2027-04-20", "dateSource": "ACQUIRED_ON", "method": "MONTH_OF_ACQUISITION", "month": "2027-04", "firstYearMonths": 9 },
      "rate": { "kind": "USEFUL_LIFE", "band": null, "ratePercent": "10.0000", "rate": "1/10", "usefulLifeYears": 10, "legalBasis": "§ 7 Abs. 1 EStG" },
      "end": { "lastYear": 2037, "lastMonth": "2037-03" },
      "years": [
        { "year": 2027, "rule": { "ruleCode": "DE_AFA_MOVABLE_LINEAR", "version": 1 }, "months": 9, "amount": { "amount": "450.00", "currency": "EUR" }, "residualValue": { "amount": "5550.00", "currency": "EUR" } },
        { "year": 2028, "rule": { "ruleCode": "DE_AFA_MOVABLE_LINEAR", "version": 1 }, "months": 12, "amount": { "amount": "600.00", "currency": "EUR" }, "residualValue": { "amount": "4950.00", "currency": "EUR" } }
      ]
    }
  ],
  "excludedItems": null,
  "years": [
    { "year": 2027, "status": "AVAILABLE", "amount": { "amount": "450.00", "currency": "EUR" }, "owners": [{ "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "amount": { "amount": "270.00", "currency": "EUR" } }, { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "amount": { "amount": "180.00", "currency": "EUR" } }] },
    { "year": 2028, "status": "AVAILABLE", "amount": { "amount": "600.00", "currency": "EUR" }, "owners": [{ "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "amount": { "amount": "360.00", "currency": "EUR" } }, { "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "amount": { "amount": "240.00", "currency": "EUR" } }] }
  ],
  "ruleVersions": [{ "ruleCode": "DE_AFA_MOVABLE_LINEAR", "version": 1, "title": "Lineare AfA beweglicher Wirtschaftsgüter (§ 7 Abs. 1 EStG)", "legalBasis": "§ 7 Abs. 1 EStG (S. 4: the first year)", "status": "ACTIVE", "years": [2027, 2028] }]
}
```

- `rate.kind` gains `USEFUL_LIFE` (a separate asset's `1/usefulLifeYears`); `start.method` `MONTH_OF_ACQUISITION`. The separate asset's single read shows the new stored fields and `items`, and `rate` as described under "Changes to §59's commands".

### Reasons and flags

In addition to §59A's table (a **reason** means a figure is not computed, a **flag** marks a computed one):

| Code | Where | Level |
|---|---|---|
| `NO_CAPITALIZED_ITEMS` | schedule `reasons` of a separate asset | open |
| `ITEM_CLASSIFICATION_NEEDS_REVIEW`, `LINKED_ITEM_NOT_CAPITALIZED` | item component `reasons`, in this order, then §59A's `USEFUL_LIFE_NOT_CONFIRMED` and `NO_APPLICABLE_RULE` where they hold | open |
| `SUBSEQUENT_COST_START_TO_VERIFY` | the item component, so every year of it (building) | open |
| `SUBSEQUENT_COST_END_TO_VERIFY`, `DISPOSAL_YEAR_TO_VERIFY`, `HISTORICAL_RULE_TO_VERIFY`; the reason `DISPOSAL_DATE_MISSING` | the owner's year in an item component | open |
| `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`, `CAPITALIZED_YEAR_DIFFERS`, `CAPITALIZED_ITEM_NOT_OWNED`, `REFUND_EXCEEDS_CAPITALIZED`, `LATER_ITEM_TO_VERIFY`, `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` | item component `flags` | open |
| `ANSCHAFFUNGSNAHE_CAPITALIZED`, `CAPITALIZED_REFUND`, `DATE_IS_BOOKING_DATE`, `WITHDRAWAL_DATE_ASSUMED`, `GWG_THRESHOLD_MAY_APPLY` | item component `flags` (`GWG_THRESHOLD_MAY_APPLY` on the separate asset's schedule) | informative |

- A year's `flags`, `review` and `ruleVersions` collect them as §59A says. Every open flag keeps the year from being final in the view (VC-8-05).

### Error answers (`api/error-answers.ts`)

| Error | Answer | `details` |
|---|---|---|
| `CapitalizedItemNotFoundError` | `404 NOT_FOUND`, "The capitalised item's source does not exist." | `{ sourceType, sourceId, sourcePosition }` |
| `ItemNotOfPropertyError` | `422 ITEM_NOT_OF_PROPERTY`, "The item belongs to another PropertyReference." | `{ item, propertyReferenceId }` |
| `ItemNotCapitalizedError` | `409 CONFLICT`, "The item is not classified CAPITALIZED, or does not count." | `{ reason: "ITEM_NOT_CAPITALIZED", item, counts, treatment, reviewState }` |
| `ItemAnschaffungsnaheError` | `409 CONFLICT`, "The item is anschaffungsnahe Herstellungskosten of the building." | `{ reason: "ITEM_ANSCHAFFUNGSNAHE", item, acquisitionId }` |
| `ItemInOtherAssetError` | `409 CONFLICT`, "The item belongs to another active depreciation asset." | `{ reason: "ITEM_IN_OTHER_ASSET", item, assetId }` |

`item` is `{ sourceType, sourceId, sourcePosition }`. §59's answers are reused as they are. Field errors use the existing codes (`REQUIRED`, `INVALID_FORMAT`, `OUT_OF_RANGE`, `NOT_ALLOWED`, `NOT_AMENDABLE`, `DUPLICATE`); there is no new field code.

### Concurrency and locks (P8-D14)

- **A separate asset's command** follows §59's order, with one step added: (1) the key; (2) the **PropertyReference** written (no-op); (3) the advisor Parties; (4) the Acquisitions of §59 (none for a separate asset); (5) **the items new to the list**, read and derived through the adapter, without a lock; (6) the asset `FOR UPDATE` (amend, confirm, void); (7) evaluate, write the asset, write the links as a difference, the AuditRecords, the key.
- **Two assets linking one item:** both write the PropertyReference first, so under RC the second waits and then sees the first's link (`ITEM_IN_OTHER_ASSET`); under RR it fails to serialise (`40001`); the partial unique index is the guarantee for any other writer, and the repository answers its `23505` as `ITEM_IN_OTHER_ASSET`. Counter-check: without the PropertyReference write, two RC creates race to the index.
- **A link against a reclassification of its item** (§56 locks the split's Transaction or the statement or assessment row, not the PropertyReference): they do not serialise, by design. A reclassification may land just after the link was checked. The link stays, and the read shows `LINKED_ITEM_NOT_CAPITALIZED`; nothing is counted twice or lost silently. Taxation's commands take no Depreciation lock, so no lock order between the two domains arises.
- **The schedule read** stays one `REPEATABLE READ READ ONLY` transaction; the capitalised items, their classifications, the Ownerships and the links come from that snapshot (the adapter runs in it). A classification committed between two statements of the read is not seen.

### Performance

- **The capitalised sources** of a PropertyReference over all years are a handful. The split query uses `transaction_split_property_reference_idx` (0048) and the current classification per source; the WEG sources come from `effectsOf`, as the list reads them. A repository test reads the plan of the split query.
- **The links:** the building's read looks up the `ACTIVE` links of its PropertyReference by `depreciation_asset_item_property_reference_idx` (0051).
- **Bounded:** at most 50 items per separate asset; the derivation walks at most 1,188 months per owner part and component, as §59A.

### In the database (migration 0051)

- **`depreciation_asset`** (0049's table, widened; the existing rows stay valid):
  - `asset_type` CHECK `IN ('BUILDING', 'SEPARATE_ASSET')`; `depreciation_method` CHECK `IN ('LINEAR_7_4', 'LINEAR_7_1')`, and a CHECK pairing them (`BUILDING` ↔ `LINEAR_7_4`, `SEPARATE_ASSET` ↔ `LINEAR_7_1`);
  - new columns `description` (`text`, 1–200), `useful_life_years` (`integer`, CHECK 1–99), `useful_life_basis` (`text`, 1–500), `acquired_on` (`date`), all `NULL`; a CHECK sets all four exactly on `SEPARATE_ASSET` rows, and `building_completion_year` only on `BUILDING` rows;
  - 0049's CHECK "confirmed only with a completion year" now applies to `BUILDING` rows only;
  - `UNIQUE (id, mre_realm_id, property_reference_id, status)` for the link table's key;
  - still **no column** for a basis, a cost, a rate, a start, an amount, an Acquisition or a rule;
  - the partial unique index of the building (`depreciation_asset_building_active`) is unchanged.
- **`depreciation_asset_item`** (the links, as rows; AGENTS.md §28):
  - `asset_id`, `mre_realm_id`, `property_reference_id`, `asset_status` (CHECK `ACTIVE`, `VOID`): a composite foreign key `(asset_id, mre_realm_id, property_reference_id, asset_status)` to `depreciation_asset (id, mre_realm_id, property_reference_id, status)` **`ON UPDATE CASCADE`**, so a void carries `VOID` into every link of the asset without a second writer;
  - `source_type` (CHECK `IN ('TRANSACTION_SPLIT', 'WEG_RESERVE_WITHDRAWAL', 'WEG_ASSESSMENT_USE')`), `source_id` (`uuid`), `source_position` (`integer` NULL; a CHECK: `NULL` exactly for `TRANSACTION_SPLIT`, else 1–1000), `created_at`, `created_by`;
  - `UNIQUE (asset_id, source_type, source_id, coalesce(source_position, 0))` (an expression index): an item once per asset;
  - **`depreciation_asset_item_active`**, unique on `(mre_realm_id, source_type, source_id, coalesce(source_position, 0)) WHERE asset_status = 'ACTIVE'`: **an item in at most one `ACTIVE` asset** (P8-D7);
  - `depreciation_asset_item_property_reference_idx` on `(property_reference_id) WHERE asset_status = 'ACTIVE'`.
- **Guards** (triggers, as 0049's):
  - `depreciation_asset_item_guard` (before insert, update, delete): writes the PropertyReference row first (the lock order; it fires before the asset's own triggers, as 0049's `…_useful_life_open` does); an insert or a delete only while the asset is `ACTIVE` and of type `SEPARATE_ASSET`; an update only of `asset_status` from `ACTIVE` to `VOID` (the cascade of a void), every other change refused; on insert, the source exists in the Realm and belongs to the PropertyReference: a `transaction_split` with that `property_reference_id`, a `weg_annual_statement` or `weg_special_assessment` whose membership has it (its `position` naming a reserve line of kind `WITHDRAWAL` resp. a use); at most 50 rows per asset. Whether the item is `CAPITALIZED` is Taxation's derivation and is **not** checked in the database: the repository checks it, and the read flags a later change;
  - `depreciation_asset_useful_life_open` (0049) additionally refuses an entry on a `SEPARATE_ASSET`;
  - `depreciation_asset_frozen` (0049) unchanged: `asset_type` and `depreciation_method` never change, so a building never becomes a separate asset.
- **The text check** (`depreciation_asset_texts_valid()`) covers `description` and `useful_life_basis`.
- **`down`** drops `depreciation_asset_item`, its function and the new columns, and restores 0049's CHECKs. With a `SEPARATE_ASSET` row present the restored CHECK refuses it and `down` fails: a separate asset is never dropped silently.
- **No column** on `tax_classification`, `transaction_split`, a WEG table or any ledger table: a link is Depreciation's record, and Taxation does not see it.

### AuditRecords

Entity type `DepreciationAsset`, as §59: `CREATED` with the separate asset's fields and its items; `AMENDED` with the changed fields, `changedItems` and a review-state reset; `CONFIRMED`; `VOIDED` with the reason and the items freed. A link has no AuditRecord of its own: it is part of its asset.

### Recorded versions and the view (pointers to VC-8-04 and VC-8-05)

- **VC-8-04 (§60):** a recorded version stores each item component as an input row (`sourceType`, `sourceId`, `sourcePosition`, `classificationId`, the amount, the date, the start, the owners' parts) beside the purchase components, and the `ruleCode@version`s, `DE_AFA_MOVABLE_LINEAR@1` included. **`DEPRECIATION_CHANGED_SINCE_RECORDED`** then names the item components that differ, on each year whose derived amount differs: a source capitalised after recording (the anschaffungsnahe case of ACC8: the version of 2027 differs and names the repair), a classification superseded, a refund added, an item linked to or freed from a separate asset (the building's version and the separate asset's both differ), a changed `acquiredOn` or useful life. A separate asset has versions of its own, by the same route.
- **VC-8-05 (§58C):** the view reads the schedules through `infrastructure/postgres/tax-year-depreciation.ts` (above), in its own snapshot. The line `AFA_BUILDING` holds the building's components and `AFA_SEPARATE_ASSETS` the separate assets' (P8-D12); each item of `capitalized` names the component it became (`componentId`, the asset's id) or the reason it became none (`NO_ASSET`, `ITEM_CLASSIFICATION_NEEDS_REVIEW`, `LINKED_ITEM_NOT_CAPITALIZED`). Its open flags (above) enter the review table.

### Tests the implementation must have (VC-8-03)

- **Taxation (pure, `capitalized-items.test.ts`):** only `origin` `CLASSIFICATION` with `CAPITALIZED`; a default never (a test registry with a `CAPITALIZED` default yields nothing); signs (a refund negative); the parts equal the view's for the same item and Ownerships (the view's own `participantsOn` and `shareOut`), including ties, `NOT_OWNED` and a negative item; the flags carried.
- **Depreciation (pure, `schedule.ts`):**
  - an item from `START_OF_YEAR` (12/12 in its year, the March repair and the February use) and, with a test registry, `MONTH_OF_DATE` (10/12 and 11/12); not before the owner's start (an item of 2026-09-15 after a transfer of 2026-07-01 starts in July); `SUBSEQUENT_COST_START_TO_VERIFY` on the component, every year `PROVISIONAL`, and absent with `verified: true`;
  - the rate: the band; an owner whose purchase has an applying shorter life (`1/n`, `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`), an unconfirmed one (`USEFUL_LIFE_NOT_CONFIRMED`), one not shorter (the band); an heir's part and `NOT_OWNED` at the band;
  - `NO_APPLICABLE_RULE` for an item dated 2022; an item dated 2027 on a purchase of 2021 (2 %, nominal last month 2070-12 for a transfer in January 2021): under `PER_ITEM_SERIES` computable in every year, flagged from 2070; under `POOLED_BASIS` computable through 2069 and `NO_APPLICABLE_RULE` from 2070 (`details.nominalLastMonth`); an item dated 2027 on a purchase of 1975 at 2 % (nominally ended 2024) not computable in any year under `POOLED_BASIS`;
  - the end: the pooled basis (`POOLED_BASIS`): until the purchase is exhausted, every year equals the per-item reading exactly (a property test over random items and dates); afterwards the rate × the whole basis, the excess to the running parts oldest first, each part capped at its own basis, and the pool ending when the whole residual is zero (ACC8's repair ending 2076-07 and the use 2076-08); with a test registry `PER_ITEM_SERIES` (the repair ending 2076-12, the use 2077-12); `SUBSEQUENT_COST_END_TO_VERIFY` exactly on the years in which the two readings differ (a 3 % purchase of 2023 and an item of 2050), under both values, and **through the per-item end**: ACC8 under `POOLED_BASIS` flags A's and B's 2076 **and 2077** (2077 listed with the use's amount 0.00 and its per-item amount in `alternativeAmount`), counter-check: a schedule that flags only up to the pool's end (2076) fails; the pools per tenure (a buy-back after a sale starts a new pool, the earlier pool's residual kept), an heir's and the `NOT_OWNED` pool at the band's rate beside a `1/n` purchase pool; a reduced share lowering the allowance; a sale ending the pool with its parts unexhausted (no overflow after the last month); a refund taking no overflow and leaving the pool's end unchanged; the arithmetic: every part's `u_p ≤ 1`, the overflow assigned oldest first, owners + `NOT_OWNED` = the property (a property test over random pools, shares, sales and refunds); a sale ending the owner's item part with the purchase (`DISPOSAL_YEAR_TO_VERIFY`, `DISPOSAL_DATE_MISSING`); the buyer without a part;
  - per owner: §58C's parts as the owner bases; the running minimum against the share on the item's date; a share raised later taking nothing more; owners + `NOT_OWNED` = the component = the property (a property test over random shares, items, refunds and dates);
  - a refund: negative years summing to its basis, `CAPITALIZED_REFUND`; `REFUND_EXCEEDS_CAPITALIZED` for a refund after a sale;
  - `ITEM_CLASSIFICATION_NEEDS_REVIEW` (amounts `null`, `PARTIAL`); `CAPITALIZED_YEAR_DIFFERS` for a `taxYear` override; the carried flags;
  - the separate asset: the month of `acquiredOn` (April 9/12; December 1/12; January 12/12), `12·n` months and the remainder, an item booked after `acquiredOn` in the same year (no flag) and in the next year (`LATER_ITEM_TO_VERIFY`), `NO_CAPITALIZED_ITEMS`, `LINKED_ITEM_NOT_CAPITALIZED`, `GWG_THRESHOLD_MAY_APPLY` at 800.00 and not at 800.01 (gross and net), `NO_APPLICABLE_RULE` for `acquiredOn` in 2022;
  - the building excludes the items of `ACTIVE` separate assets and lists them in `excludedItems`; after a void it includes them again;
  - **the components equal the `capitalized` items:** for every year Y, the item components of the building and the separate assets, together, are exactly the view's `capitalized` items of all years up to Y (by source), each once; the components starting in Y are exactly those whose `date` lies in Y.
- **Rules and registry:** seven rules; `DE_AFA_MOVABLE_LINEAR@1`'s fields and parameters; its `end`, `rounding` and `basis.amount` equal the building rule's; the building rule's new parameters read from the registry (a test registry with other values changes the figures); no registered default is `CAPITALIZED`; `GET /tax-rules` and the two Phase-7 listing tests with seven rules.
- **Module boundary and load order:** `architecture.test.ts` with the new forbidden edge and its fixtures; the three load-order cases above; the existing load-order files with seven codes.
- **Repository and schema** (past the repository, raw SQL, each with a counter-check):
  - an item in two `ACTIVE` assets (`23505`), and allowed again after a void (the cascade sets `asset_status`);
  - a link to another PropertyReference's split, withdrawal or use; to another Realm's source; to a position naming no withdrawal or use;
  - a link inserted or deleted on a `VOID` asset or a building; a link updated other than by the cascade; a 51st link;
  - a separate asset without `useful_life_years` or `acquired_on`, a building with `description`, a `LINEAR_7_4` separate asset, a shorter-life entry on a separate asset;
  - the amend writing the links as a difference: an unchanged link of a since-reclassified item keeps its row (`xmin` unchanged); counter-check: a delete-and-reinsert repository fails the `xmin` assertion;
  - the columns: still no basis, cost, rate, start or amount (from `information_schema.columns`);
  - `up` and `down` under `MIGRATION_ADVISORY_LOCK` (`{ timeout: 30_000 }`), `down` refused with a `SEPARATE_ASSET` row;
  - one snapshot: a classification committed between two statements of the schedule read is not seen; the query plan of the capitalised split query.
- **Commands:** create with each step of the order of checks (each refusal alone and the order across items), the replay, another payload under the same key; amend (each field, the reset, `changedItems`, only new items checked); confirm; void (the items back in the building on the next read); every AuditRecord; no-ops without a record.
- **Concurrency**, RC and RR, each with a counter-check: two assets linking one item; a link against a reclassification of its item (the read flags it, nothing deadlocks).
- **No cash mutated:** every row and `version` of `ledger_transaction`, `transaction_split`, `tax_classification`, `weg_annual_statement`, `weg_special_assessment`, `acquisition`, `acquisition_cost`, `land_building_allocation`, `ownership`, `property_reference`, and the count of `audit_record` minus the asset's own, equal before and after every command of a separate asset and every schedule read.
- **API:** every `400` with its field code; the five error rows; the DTOs of both types; `rate` of a separate asset.
- **End to end** (synthetic, ACC8): the purchase; the repair and the use `DEDUCTIBLE`, the check above 15 %, the schedule unchanged; both capitalised on the check: 5,802.00 in 2027 and 5,982.00 in 2028 at both levels (A 3,481.20 / 3,589.20, B 2,320.80 / 2,392.80), each item in `capitalized` of its year and in no Werbungskosten line; the extension (240.00 from 2030); the Einbauküche as a separate asset (450.00 in 2027, 600.00 in 2028) and not in the building; a refund of 1,000.00 of the extension in 2031 (−20.00 a year from 2031); **Realm isolation:** another Realm's split, statement or assessment as an item is `404`, and another Realm's capitalised source never appears in a schedule.

### Counter-checks and mutations

**Counter-checks** (each an assertion that the system refuses or leaves out the thing):

- **an item counted twice:** a capitalised source is in no Werbungskosten line of any year and in exactly one component of one asset; the sum of the item components' bases equals the sum of `capitalized.total` over all years;
- **a suggestion counted:** above 15 % with the suggestion standing, the schedule equals the purchase alone;
- **anschaffungsnahe capitalised automatically:** no item component exists for a source whose classification is not `CAPITALIZED`, whatever the check says; a source the user capitalised is flagged `ANSCHAFFUNGSNAHE_CAPITALIZED` and nothing else marks it;
- **an item in the building and a separate asset:** a linked item is in the separate asset's components and in the building's `excludedItems`, never in both assets' components; the unique index refuses a second `ACTIVE` link;
- **an unconfirmed classification feeding a figure:** a `NEEDS_REVIEW` `CAPITALIZED` item has amounts `null`;
- **the net amount used:** the repair's basis is 35,700.00, not 30,000.00;
- **a useful life guessed:** a separate asset without `usefulLifeYears` is refused (`REQUIRED`); no default exists in the rule or the code;
- **a cycle between the domains:** no file of `domains/taxation/` imports `domains/depreciation/` and none of `domains/depreciation/` imports `domains/taxation/` (the architecture test).

**Mutations** that must turn the tests red (each applied alone, the suite run, the code restored):

- the adapter taking the suggestion (`suggestedTreatment`) instead of the meaning's treatment, or `origin` `DEFAULT` too;
- `NEEDS_REVIEW` accepted (`capitalizedItemReviewStates` read from a constant, or extended);
- `netAmount` used for the basis;
- the start rule as `MONTH_OF_DATE` while the rule says `START_OF_YEAR` (ACC8: 595.00 for 714.00), or `notBeforeOwnerStart` ignored (an item in the purchase year counting from January);
- `SUBSEQUENT_COST_START_TO_VERIFY` dropped;
- the owner parts taken by the property's shares on 1 January instead of the item's date, or by the purchase's buyers (the wrong owner: an owner change between the purchase and the item);
- a refund ignored, or its sign lost;
- an item linked to a separate asset left in the building as well (`excludedItems` not applied), or a voided asset's items not returned;
- the separate asset starting at the item's date instead of `acquiredOn`;
- the cascade dropped from the link's foreign key (a void leaving the index occupied: the item cannot be linked again);
- the PropertyReference write dropped from the separate asset's create (the RC concurrency test);
- `domains/taxation/` importing `domains/depreciation/` (or the reverse): the architecture test;
- the PropertyReference filter dropped from the capitalised split query: another property's capitalised split appears in the schedule (red).

### As implemented (VC-8-03)

Implemented with this section and §59A's conventions. Code: `domains/depreciation/capitalized-item.ts` (Depreciation's input type), `schedule-items.ts` (the item components, the pools, the separate asset), `exact.ts` (the exact arithmetic and the rate of a year, moved out of `schedule.ts` unchanged), `schedule.ts` (the item components and the separate asset in the schedule), `asset.ts`, `rate.ts`, `rules/de-afa-movable-linear.ts`; `domains/taxation/capitalized-items.ts` (`capitalizedItemsOf`); `infrastructure/postgres/capitalized-items.ts` (the adapter), `tax-classification-repository.ts` (`capitalizedSources`), `depreciation-asset-repository.ts`, `depreciation-schedule-source.ts`, `migrations/0051_depreciation_separate_asset.ts`; `application/depreciation-assets.ts`, `api/depreciation-assets.ts`, `api/error-answers.ts`; `main.ts`. Interpretations and deviations, each where this section left a choice or the code needed one:

1. **`SUBSEQUENT_COST_START_TO_VERIFY` marks every year of the item (review on #186).** It is an open flag of the **component**, not of its first and last year only (as "The start" and the reasons table said before the review on #187): the start moves every later residual value (12,000.00 at 2 % from September gives 80.00 or 240.00 in the first year, so every later residual differs by 160.00), and §59A "As implemented (VC-8-02)" item 10 makes a component's open flags mark all its years `PROVISIONAL`. One rule for both sections, the safer one. The flag appears on each active year (the schedule's year names the components), `review` counts it once per component, and the owners' years are `PROVISIONAL` with it. The response example above shows the flag on the component's year; the API test asserts the whole DTO.
2. **The historical reading (§59B "Update (2026-10-31)").** An item whose first month lies before 2006 (the first version of `DE_AFA_BUILDING_LINEAR`) is `NO_APPLICABLE_RULE` with `details: { firstMonth, supportedFrom }`; items in 2006–2022 are computed with `@1`, each owner's year flagged `HISTORICAL_RULE_TO_VERIFY` (since 2026-11-01 only a part at a shorter useful life: `rateVerified(year, shorter)`, §59A "Resolved by the tax review (2026-11-01)"). A purchase before 2006 (`HISTORICAL_RULE_NOT_SUPPORTED`) is the "purchase before 2023" of "The rate and the end": its `nominalLastMonth` is walked with the rates of the versions DE has and, for years before the first, the rate of the first version (2.5 % or 2 % by the completion year; `1/n` with a confirmed shorter life).
3. **A pool whose purchase is not computable for another reason** (a `DRAFT`, an allocation not confirmed, `BUYER_ALREADY_OWNER`, …): the spec names only the historical case. The safer reading is applied to every case: under `POOLED_BASIS` the owner's item parts are computed until the year before the purchase's nominal last month and not computable from that year on, with the new open reason **`POOL_PURCHASE_NOT_COMPUTABLE`** (`details: { poolComponentId, nominalLastMonth, reasons }`); `NO_APPLICABLE_RULE` stays the reason of the historical case. Under `PER_ITEM_SERIES` the part is computed and flagged `SUBSEQUENT_COST_END_TO_VERIFY` from that year (with `alternativeLastMonth` and `alternativeAmount` `null`, the pooled figure being unknown). While the purchase runs both readings agree, so no figure before the nominal end is affected.
4. **The purchase parts of a pool take no overflow:** their figures stay §59A's exactly, and the overflow goes to the running **item** parts, oldest first. The purchase is the pool's oldest part and is exhausted first at a common rate; only parts of one pool with different rates (two purchases of one tenure, one with a shorter life) could exhaust an item first, and that overflow lapses. A pool holds every purchase component of the owner's tenure (§28.1A's further share included); the items take the rate of the earliest of them whose tenure holds the item's date (start, then `componentId`).
5. **The still-held fraction of an item part** is 1 in the months before the item's date (the item counts from January under `START_OF_YEAR`), then the running minimum of the share held against the share on the item's date, at most 1, with `endMonthCounts` as §59A. A reduction or the tenure's end needs the buyer's `economicTransferDate` (`DISPOSAL_YEAR_TO_VERIFY`), else that year and the later ones are `DISPOSAL_DATE_MISSING`, as §59A. `OWNER_SHARE_CHANGED` (informative) is on the year of a reduction.
6. **Part-level reasons are on the owner's years, not the component's:** `USEFUL_LIFE_NOT_CONFIRMED` (the owner's purchase has an unconfirmed shorter life), `NO_APPLICABLE_RULE` / `POOL_PURCHASE_NOT_COMPUTABLE` from a year on, and `DISPOSAL_DATE_MISSING` make that owner's years `NOT_CALCULABLE`; the component stays `COMPUTABLE` (the other owners' figures are shown) and its year is `NOT_CALCULABLE` by §59A's aggregation. The component's own `reasons` are `ITEM_CLASSIFICATION_NEEDS_REVIEW`, `LINKED_ITEM_NOT_CAPITALIZED` and the `NO_APPLICABLE_RULE` of a start before 2006 (resp. an `acquiredOn` before 2023), in this order.
7. **`SUBSEQUENT_COST_END_TO_VERIFY`** is computed per owner part: from the year of the first month in which the two readings' monthly amounts differ through the year of the later of the two last months. `details` as specified; `exhaustedComponentId` is the first part of the pool to reach its basis (ACC8: the purchase, `2076-06`); `alternativeAmount` is Money. `NOT_OWNED`'s year flags are merged into the component year's `flags` with `ownerPartyIds` naming `NOT_OWNED`.
8. **`NOT_OWNED`:** the component carries `notOwned: { share, basis }`, each component year `notOwned` (Money, the part's amount), the schedule's year the sum over its components (`null` without a `NOT_OWNED` part, at the owner level and when the year is not calculable). The component's `owners` list the Parties only.
9. **New fields beyond the response examples:** the schedule's `flags` (`GWG_THRESHOLD_MAY_APPLY` with `details: { netThreshold, grossCost, netCost, legalBasis }`), `excludedItems` (`[]` on a building without links), `notOwned` on every component year (`null` on a purchase), and on the separate asset's `asset` block `description`, `usefulLifeYears`, `acquiredOn`.
10. **`CapitalizedItem` carries `netAmount`** (beside the specified fields): for the GWG hint and the component's `basis.netAmount` only; the basis is the gross `lineAmount`.
11. **The adapter** `capitalizedItemsIn(trx, mreRealmId, propertyReferenceId, today, capitalizedSources, also)` takes no `registry` (the reader is the tax repository's, bound to its registry) and an `also` list: the separate asset's links, whose sources the reader returns whatever their meaning, so a reclassified link is shown with `LINKED_ITEM_NOT_CAPITALIZED` and its `counts`, `treatment`, `anschaffungsnaheAcquisitionId`. Such an item has no parts. The capitalised split query selects the counting splits of the PropertyReference with a current `CAPITALIZED` classification over all years (`transaction_split_property_reference_idx`, `tax_classification_current`; a test reads the plan).
12. **The carried flags** are `DATE_IS_BOOKING_DATE`, `WITHDRAWAL_DATE_ASSUMED` and `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` where the item's meaning has them; Taxation's meaning of a split carries `DATE_IS_BOOKING_DATE` only on the check's entries, so in practice it does not reach an item. Other flags of the meaning (e.g. `RULE_SUPERSEDED`) are not carried.
13. **A separate asset is never pooled:** its items share one start and one rate, so each is its own series. `LATER_ITEM_TO_VERIFY` compares the calendar years of the item's date and `acquiredOn`. Its `NO_APPLICABLE_RULE` (acquired before 2023) is a component reason with `details: { acquiredOn, supportedFrom }`; the `rate` block shows `NO_APPLICABLE_RULE` for a year without a version and, in every year, for an asset acquired before the first version. `DE_AFA_MOVABLE_LINEAR` has no `verified` parameter, so no `HISTORICAL_RULE_TO_VERIFY`. `OWNER_WITHOUT_ACQUISITION` is not derived on a separate asset (it concerns the building's purchases).
14. **The GWG hint** compares the sum of the counting `CAPITALIZED`, not anschaffungsnahe, linked items' gross `lineAmount`, or the sum of their `netAmount` when every one has it, with `gwgHint.netThreshold` of the version of `acquiredOn`'s year (else the latest); none without such an item.
15. **API:** a text over its length (`description` over 200, `usefulLifeBasis` over 500) is `INVALID_FORMAT`, as every text of the API (`validation.ts`), not `OUT_OF_RANGE`. `depreciationMethod` defaults by type, and the other type's method is `NOT_ALLOWED` (on a building `LINEAR_7_1` too). On create, the other type's fields are `NOT_ALLOWED` whenever given (also `items: []` on a building); on amend, which cannot know the type, they are refused after the asset is read, as `400 VALIDATION_ERROR` with `NOT_ALLOWED` (`AssetFieldNotAllowedError`, after the `404`). A separate asset's fields are not nullable in an amend (`null` is `INVALID_FORMAT`). The asset DTO carries `description`, `usefulLifeYears`, `usefulLifeBasis`, `acquiredOn` (`null` on a building) and `items` (`null` on a building); the `rate` block carries `rate` on both types.
16. **Wiring:** `PostgresDepreciationAssetRepository(db, { capitalizedSources, now })`: the reader is optional so the existing callers that create buildings stay as they are; a command naming items without it fails with an error instead of linking unchecked. `PostgresDepreciationScheduleSource(db, capitalizedSources, now)` requires it. `main.ts` passes the tax repository's `capitalizedSources` to both. The link check derives the item's meaning with `now`'s day (only `RULE_SUPERSEDED` depends on it).
17. **The item checks** run after the entries' Acquisitions and before the asset's lock, in §59B's order; a split without a PropertyReference is `ITEM_NOT_OF_PROPERTY` with `propertyReferenceId: null`. A `NEEDS_REVIEW` `CAPITALIZED` item may be linked (the read shows `ITEM_CLASSIFICATION_NEEDS_REVIEW`). A `23505` of `depreciation_asset_item_active` on create or amend is answered as `ITEM_IN_OTHER_ASSET`.
18. **Migration 0051:** the texts are checked by column CHECKs (1–200, 1–500) and `depreciation_asset_texts_valid` (`depreciation_asset_texts`); an item once per asset by the unique index `depreciation_asset_item_once`; `depreciation_asset_frozen` also keeps the separate asset's four fields on a void; the item guard allows on `UPDATE` only the cascade `ACTIVE` → `VOID`. **`down` refuses up front** (SQLSTATE `23514`) while a `SEPARATE_ASSET` row exists, before dropping anything: a direct call of `down` is not one transaction.
19. **AuditRecords:** `CREATED` lists the separate asset's fields and `items` (a building's record is unchanged); `AMENDED` adds `changedItems` (`{ item, change }`) and the reset; `VOIDED` adds `items` when there are any.
20. **The amend's reset** follows a changed `usefulLifeYears`, `acquiredOn` or item list (the facts of the figure); a changed `description` or `usefulLifeBasis` does not reset the review state.
21. **Mutations** (§59B's list, and two counter-checks: the flag only up to the pool's end, a delete-and-reinsert amend) were run each alone against the test files of the item schedule, Taxation's `capitalizedItemsOf`, the repository and schema, the end-to-end test and the architecture test; each turned them red and the code was restored byte for byte. "`SUBSEQUENT_COST_START_TO_VERIFY` raised on every year" is no longer a mutation (item 1). One test was added after the first run (the owners on the item's date with an owner change between 1 January and the item's date), since the shares of 1 January survived without it.
22. **Existing tests changed** (none weakened): the fixtures of a `DepreciationAsset` gain the five new fields (`null`, `[]`), and `ScheduleRead` fixtures `capitalizedItems` and `links`; the `rate` blocks gain `rate` (`rate.test.ts`, `api/depreciation-assets.test.ts`, `depreciation-asset.e2e.test.ts`); the asset DTO gains the separate fields and the schedule DTO `flags`, `excludedItems` and `notOwned` (`api/depreciation-assets.test.ts`, `api/depreciation-schedule.test.ts`); `assetType: SEPARATE_ASSET` is no longer `NOT_SUPPORTED` but asks for its four facts; the registry and load-order tests count three Depreciation versions and seven codes, with §59B's parameters asserted equal in both building versions; the two Phase-7 listings of `/tax-rules` list `DE_AFA_MOVABLE_LINEAR` after `DE_AFA_BUILDING_LINEAR`; the columns test of 0049 lists the four new columns and excludes `useful_life_basis` (a text, not a basis amount) from the forbidden pattern, which gains `cost`; 0049's `down` test migrates up to 0050, since 0051's table references `depreciation_asset`; the call sites of `PostgresDepreciationScheduleSource` pass the reader; `schedule.test.ts` narrows a component to the purchase type.

### Not in VC-8-03 (pointers)

- **Recorded versions** of item components and separate assets: §60 (VC-8-04, specified).
- **The AfA in the tax-year view**, `AFA_SEPARATE_ASSETS`, `NO_ASSET` and the flags in its review table: §58C (VC-8-05), through the adapter fixed above.
- **A link from a refund to the item it refunds**, and a refund netted against it: not modelled (no Phase-7 field); a later item if the advisor asks for it.
- **The degressive AfA, § 7h/§ 7i, the Sammelposten** and every other point of P8-D13.

### Open questions for review

1. **The start of a later cost** (P8-D6). **Decided 2026-10-31: the proposal, provisional** (was: proposed): `START_OF_YEAR` per the reviewer input on #173 (R 7.4 Abs. 9 S. 3 EStR), never before the owner's start, computed with the open flag `SUBSEQUENT_COST_START_TO_VERIFY` on the component (every year `PROVISIONAL`, as implemented) until the tax advisor confirms it. **Alternative:** the item's amounts left empty until verified. The confirmation should come before VC-8-04 freezes version 1.
2. **The end of a later cost** (new VERIFY point). R 7.4 Abs. 9 EStR, quoted by the reviewer on #179 from memory (**VERIFY**: read the wording of the EStR; AGENTS.md §30): S. 1, for a building depreciated under § 7 Abs. 4 S. 1 EStG the further AfA is the previous percentage of the previous basis increased by the subsequent Herstellungskosten; S. 2, where the full depreciation is not reached within the actual useful life, the AfA may be based on the remaining useful life. **Decided 2026-10-31: the proposal, provisional** (review on #179, made precise on #180): one **pooled basis** per ownership tenure (and one for the `NOT_OWNED` parts), the rate × the whole basis until the whole residual value is zero (`POOLED_BASIS`), with the remaining useful life of S. 2 as an option the user may claim, not computed until confirmed (`remainingUsefulLife.computed: false`). Until the first part is exhausted both readings give the same figures; every year after, where they differ, carries `SUBSEQUENT_COST_END_TO_VERIFY` through the later of the two ends (not before 2056 without a shorter useful life). The points the EStR wording does not settle, each with this spec's proposal ("The end" above), are part of the same question: the still-held fraction weighting each part's share in the allowance; a sale ending the pool instead of exhaustion, with each part's residual kept; one pool per tenure, so a buy-back starts a new pool; heir and `NOT_OWNED` parts as pools of their own at the band's rate, never mixed with a `1/n` purchase; refunds as a series of their own outside the pool (alternative: lowering the pooled basis); the overflow to the running parts oldest first, each capped at its basis, in place of §59A's monthly cap. On a purchase before 2006 (read for "before 2023" since §59A's decision of 2026-10-31, "Decided on 2026-10-31: historical cases and the disposal year") the pooled years from the purchase's nominal last month on are not computable (`NO_APPLICABLE_RULE`) until a verified version for its earlier years exists. **Alternative:** each item as a linear series of its own (`PER_ITEM_SERIES`), which ends later. And with a shorter useful life: the owner's purchase rate, flagged `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`; the alternative is the band's rate. Both to the tax advisor (beratungsfragen §4).
3. **A separate asset's cost is its linked items only**, and an anschaffungsnahe item cannot be linked (`ITEM_ANSCHAFFUNGSNAHE`). The alternative is to let the user enter a cost on the asset, which would be a second source of truth beside the classified cash (AGENTS.md §16). **Decided by the owner on 2026-10-31 (second set):** confirmed: the cost comes only from linked capitalised items, no manually kept total; `ITEM_ANSCHAFFUNGSNAHE` stays refused.
4. **Separate assets acquired before 2023** are not computable (`NO_APPLICABLE_RULE`), as purchases before 2006 are (§59A's decision of 2026-10-31, "Decided on 2026-10-31: historical cases and the disposal year"). A kitchen bought in 2020 is in its seventh year of ten today. **Proposal:** put the earlier years of `DE_AFA_MOVABLE_LINEAR` to the tax advisor together with the confirmation of `DE_AFA_BUILDING_LINEAR@1` (§59A's decision of 2026-10-31), and add a version for them once verified. **Decided 2026-10-31:** not computable until verified; the question to the tax advisor stays in beratungsfragen §4.
5. **Later items on a separate asset** are computed from `acquiredOn`, flagged `LATER_ITEM_TO_VERIFY` (new VERIFY point). The alternative is to refuse an item dated after `acquiredOn`'s year, which would refuse the common case of an invoice paid in January for a December delivery. **Decided by the owner on 2026-10-31 (second set):** the proposal, provisionally: later items allowed, computed from `acquiredOn` with `LATER_ITEM_TO_VERIFY`; never refused for a later invoice date alone. The tax treatment stays open and is never shown as confirmed. *(One case, an addition that becomes part of the asset and is dated in January, is specified in §59H, VC-X-101; its implementation is blocked until a professional confirms the calculation.)*

---

# 59C. The Method Status of a Purchase (VC-X-37, implemented)

**Status:** implemented (migration 0053; VC-X-37; open questions 1–7 decided by the owner on 2026-11-01: each as proposed, below; deviations in "As implemented (VC-X-37)" at the end of this section). **Migration 0053** (planned as 0054): 0052 was the highest number on disk, and 0053 was planned by §58E (VC-X-28, specified); whichever of 0053, 0054 and §59D's 0055 is implemented first takes the lowest free number, and the others move up. VC-X-37 was first, so it took 0053; §58E moved to 0054 and, since VC-X-42 (§59D) took 0054, to 0055. It amends §59 (the building asset gains an entry per purchase), §59A (the component's reasons, `DEPRECIATION_METHOD_UNKNOWN`, the rule's parameters), §59B (an item part of such a purchase), §60 (the stored inputs, the fingerprint, the pinned hashes) and §58C (the gaps and the review table). The arithmetic, the rates, the start, the end and the owners of §59A are unchanged.

**Why:** the tax review of 2026-11-01 (`docs/germany/pruefbericht-2026-11-01.md`), question 2, "Berechnung muss geändert werden", **mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01**: a depreciation method that is not known must **never be assumed linear**; DE needs a method status per purchase (dates, paid / unpaid / partly paid acquisition, the method chosen, special depreciation, subsidies, conversions). The report's product principle (section F): „Ein steuerlich nicht unterstützter Fall darf nicht stillschweigend mit der Standardformel berechnet werden.“ The confirmation covers the legal statements, not DE's calculation (the report's own reservation).

**Why a section of its own, after §59B:** VC-X-37 is a backlog item of its own and touches §59, §59A, §59B and §60 at once; each keeps its statements and points here where they change. §59D (VC-X-42) is the other half of a clean stage-1 basis and follows directly.

### As the code stands (main, before VC-X-37)

- `purchaseWorkOf` (`domains/depreciation/purchase-work.ts`) stops a purchase component for two method reasons only: a contract or start before 2006 (`HISTORICAL_RULE_NOT_SUPPORTED`, line 159) and a new building bought in its completion year from 2018 (`DEPRECIATION_METHOD_UNKNOWN`, lines 160–165, the rule's `methodUnknownFromCompletionYear: 2018`). Every other confirmed purchase is `computable` (line 235) and depreciated linearly by § 7 Abs. 4 EStG: §§ 7h/7i, § 7 Abs. 5/5a outside those two cases, § 7b outside the completion year, a building newly created by conversion, a partly paid acquisition and subsidies are not recognised.
- The building asset's `depreciationMethod` (§59) is `LINEAR_7_4`, the only value, set by default on create. It names the method DE computes, not a fact about any purchase: no record says which method a buyer applied. VC-X-32 was to record it (closed on 2026-11-01, merged into VC-X-37: open question 1).
- An acquisition without consideration has no Acquisition at all (`purchasePrice` > 0, §27.1): its successor is `OWNER_WITHOUT_ACQUISITION` and not computed (§59A, § 11d EStDV out of scope). That stays.

### The model: one method entry per purchase (subsumes VC-X-32; open question 1, decided by the owner on 2026-11-01)

The building asset gains **`purchaseMethods`**, beside `shorterUsefulLives` and on the same pattern (§59 "The shorter useful life"): at most one entry per Acquisition of the asset's PropertyReference, at most 20, written with the asset's create and amend (as a difference by `acquisitionId`), an entry for a `DRAFT` Acquisition waiting for its confirmation. Building only: on a `SEPARATE_ASSET` the key is `NOT_ALLOWED`.

| Field | Values | The report's fact (question 2) |
|---|---|---|
| `acquisitionId` | UUID, required | the purchase |
| `consideration` | `PAID` (entgeltlich), `PARTLY_PAID` (teilentgeltlich), `UNPAID` (unentgeltlich), required | entgeltlich / unentgeltlich / teilentgeltlich |
| `method` | `LINEAR_7_4`, `DEGRESSIVE_7_5`, `DEGRESSIVE_7_5A`, `OTHER`, required | the method applied so far, or in the first year the method chosen (VC-X-32's record) |
| `specialDepreciation` | a list of `SPECIAL_7B`, `INCREASED_7H`, `INCREASED_7I`, `OTHER`, required; `[]` states that none was claimed | special or increased depreciation |
| `subsidiesReceived` | boolean, required | subsidies (Zuschüsse; question 7: by their character, not modelled) |
| `newBuildingByConversion` | boolean, required | a building newly created by conversion (Umbau, question 1) |
| `otherSpecialCase` | boolean, required; `otherSpecialCaseNote` (1–500) required exactly when true | any other known special case |
| `evidence` | `source` (1–500), `date`, `documentReference` (≤ 500, optional), required, as §59's shorter life | where the statement comes from (contract, an earlier return's Anlage V, the advisor) |
| `reviewState`, `advisorPartyId` | as the shorter life's entry (`SUGGESTED` `NOT_ALLOWED`, the advisor only with `ADVISOR_CONFIRMED`) | the review |
| `notes` | ≤ 2000, optional | |

- **The dates are not repeated:** the contract and the transfer of economic ownership are the Acquisition's (§27.1), the completion year is the asset's (§59). Further dates the excluded methods depend on (Bauantrag, Herstellungsbeginn) are not recorded: DE computes none of them, and an entry that names such a method is not supported anyway.
- **No value "unknown":** an entry is a statement. A person who does not know records no entry, and the purchase is not computed (open question 7).
- **Derived, never stored: `methodStatus`** `STANDARD` or `NOT_SUPPORTED`, with `causes`. `STANDARD` exactly when the facts match the rule's parameter `methodStatus.standard` (below): `consideration` `PAID`, `method` `LINEAR_7_4`, `specialDepreciation` empty, `subsidiesReceived`, `newBuildingByConversion` and `otherSpecialCase` false. Otherwise `NOT_SUPPORTED`, `causes` listing each fact that differs, in the table's order: `PARTLY_PAID`, `UNPAID`, `METHOD_DEGRESSIVE_7_5`, `METHOD_DEGRESSIVE_7_5A`, `METHOD_OTHER`, `SPECIAL_7B`, `INCREASED_7H`, `INCREASED_7I`, `SPECIAL_OTHER`, `SUBSIDIES_RECEIVED`, `NEW_BUILDING_BY_CONVERSION`, `OTHER_SPECIAL_CASE`. The judgement is the rule's, never a constant (AGENTS.md §16).
- **A changed fact resets the entry's review state** to `UNREVIEWED` (as §59's amend does for a shorter life); a changed `evidence`, `notes` or note does not. Confirming is amend's job, as for the shorter life.
- **The asset's `depreciationMethod`** stays `LINEAR_7_4`: the method DE computes. The entry's `method` is the purchase's fact; a purchase computes only when the two agree.

### The gate in the schedule (§59A)

- **No confirmed `STANDARD` entry, no figure.** A purchase component is computable only when its Acquisition has an entry that is `CONFIRMED` or `ADVISOR_CONFIRMED` (the rule's `methodStatus.confirmedReviewStates`) and `STANDARD`. Otherwise it is `NOT_COMPUTABLE` in every year, the amounts `null`, **never 0.00**, with one of two new open reasons:
  - **`DEPRECIATION_METHOD_NOT_CONFIRMED`**: no entry, or an entry `UNREVIEWED` or `NEEDS_REVIEW` (whatever its status), `details: { acquisitionId, reviewState, methodStatus, causes, newBuildingInCompletionYear }` (`null` where there is no entry; the last is true when the start year equals the completion year and the completion year is at least `methodUnknownFromCompletionYear`, the case of today's `DEPRECIATION_METHOD_UNKNOWN`). Text for the user: „Für diesen Erwerb ist das AfA-Verfahren nicht bestätigt; eine automatische Berechnung ist nicht möglich.“
  - **`DEPRECIATION_METHOD_NOT_SUPPORTED`**: a confirmed entry that is `NOT_SUPPORTED`, `details: { acquisitionId, reviewState, causes }`. Text: „Für diesen Erwerb liegt ein nicht unterstütztes AfA-Verfahren vor; eine automatische Berechnung ist nicht möglich.“
- **Evaluated for every listed component**, a `DRAFT` and one without `economicTransferDate` included (unlike `DEPRECIATION_METHOD_UNKNOWN`, it needs no start year), so the user sees every missing fact at once.
- **Order** of §59A's component reasons: the basis function's reason, `USEFUL_LIFE_NOT_CONFIRMED`, `TRANSFER_DATE_MISSING`, `HISTORICAL_RULE_NOT_SUPPORTED`, **the method reason**, `NO_APPLICABLE_RULE`, `BUYER_ALREADY_OWNER`.
- **`DEPRECIATION_METHOD_UNKNOWN` is withdrawn** (open question 2, decided by the owner on 2026-11-01; its decision of 2026-10-31 no longer applies): its case is a `DEPRECIATION_METHOD_NOT_CONFIRMED` with `newBuildingInCompletionYear: true` until an entry is confirmed, and computed once a confirmed entry says `STANDARD` (no § 7 Abs. 5a, no § 7b claimed). `methodUnknownFromCompletionYear` stays a parameter, now only for that detail.
- **`HISTORICAL_RULE_NOT_SUPPORTED` is unchanged**, with or without an entry: DE has no rule version before 2006, so a confirmed linear history before 2006 is still not computed (open question 3).
- **The shorter useful life is independent:** a `STANDARD` entry with a confirmed shorter life is computed as today (`SHORTER_USEFUL_LIFE`; its own open points are VC-X-41's).
- **The schedule's component** gains `method`: the entry as stored (without `evidence` texts) with `methodStatus` and `causes`, or `null` without an entry. `review` counts the two reasons as open; the schedule's `status` follows as for any not-computable component (`PARTIAL`, `DEPRECIATION_NOT_AVAILABLE`).

### Items of such a purchase (§59B)

A later cost is depreciated with the method and rate of the building it belongs to (§59B: `subsequentCostRate` `OWNER_PURCHASE_RATE`, and the pool of `POOLED_BASIS`). An owner's item part whose rate source is a purchase with a method reason is therefore **not computable**, part reason `DEPRECIATION_METHOD_NOT_CONFIRMED` or `DEPRECIATION_METHOD_NOT_SUPPORTED` with `details: { acquisitionId }`, in every year, on the owner's years as `USEFUL_LIFE_NOT_CONFIRMED` is (§59B "As implemented (VC-8-03)" 6): the component stays `COMPUTABLE` for the other owners. This replaces, for these two reasons, the reading "computed until the purchase's nominal last month" of `POOL_PURCHASE_NOT_COMPUTABLE` (§59B "As implemented (VC-8-03)" 3), which would compute an item linearly under a method nobody confirmed. Separate assets (`DE_AFA_MOVABLE_LINEAR`) are not affected.

### The rule: `DE_AFA_BUILDING_LINEAR@1` and `@2` gain `methodStatus`

| Parameter | Value |
|---|---|
| `methodStatus` | `{ required: true, standard: { consideration: ["PAID"], methods: ["LINEAR_7_4"], specialDepreciation: [], subsidiesReceived: false, newBuildingByConversion: false, otherSpecialCase: false }, confirmedReviewStates: ["CONFIRMED", "ADVISOR_CONFIRMED"], legalBasis: "§ 7 Abs. 4 EStG; abgegrenzt: § 7 Abs. 5, 5a, § 7b, §§ 7h, 7i EStG, § 11d EStDV", source: "Prüfbericht 2026-11-01, Frage 2 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)" }` |

- **Both versions, identically** (a registry test asserts it, as for `basis`); the schedule reads it from the version of the start year, else the latest (§59A "As implemented (VC-8-02)" 5).
- **In place, not a new version:** recording is off (`DEPRECIATION_RECORDING_ENABLED` unset = `false`), and §60 open question 11 (decided 2026-10-31, third set) lets both versions take the advisor's answers before the first productive enablement, **with the pinned hashes of `infrastructure/hashing/frozen-rules.test.ts` updated explicitly in the same commit**. A development database with versions recorded under the old hashes stops at the start check and is reset (§60 "The database and the start check").
- `source` gains the report; `legalBasis` of the rule is unchanged.

### API (§59)

- **`POST /depreciation-assets`, `POST …/amend`:** the body gains `purchaseMethods` (strict, optional, default `[]`; `null` in an amend removes every entry, as `shorterUsefulLives`). Field errors at once: a missing field `REQUIRED`, an unknown value `INVALID_FORMAT`, a duplicate in `specialDepreciation` or a second entry for one `acquisitionId` `DUPLICATE`, more than 20 `OUT_OF_RANGE`, `otherSpecialCaseNote` without `otherSpecialCase` `NOT_ALLOWED`, `SUGGESTED` `NOT_ALLOWED`, on a `SEPARATE_ASSET` `NOT_ALLOWED`. The checks of new or changed entries are the shorter life's (§59: the Acquisition `404`, `ACQUISITION_NOT_OF_PROPERTY`, `ACQUISITION_CANCELLED`, the advisor `404`), in the same step, shorter lives first. The idempotency fingerprint includes the entries ordered by `acquisitionId`.
- **Responses:** the asset gains `purchaseMethods` (each entry with the derived `methodStatus` and `causes`; the status needs the rule, so the read takes the version of the entry's start year, else the latest); the schedule's component gains `method` (above).
- **AuditRecords:** `CREATED` lists the entries; `AMENDED` adds `details.changedPurchaseMethods` (`{ acquisitionId, change: "ADDED" | "CHANGED" | "REMOVED", from, to }`) with a reset review state's `from` and `to`, as `changedEntries` of the shorter lives.
- **No new route, no new error class:** the answers are §59's.

### In the database (migration 0053)

- **`depreciation_asset_purchase_method`**, as `depreciation_asset_useful_life` (0049): key `(asset_id, acquisition_id)`; the Acquisition by the composite key `(acquisition_id, mre_realm_id, property_reference_id)`; `consideration`, `method` (CHECKs of the values), `special_depreciation` (`text[]`, CHECK: a subset of the four values, no duplicates), `subsidies_received`, `new_building_by_conversion`, `other_special_case` (`boolean NOT NULL`), `other_special_case_note` (set exactly when `other_special_case`), `evidence_source`, `evidence_date`, `evidence_document_reference`, `review_state`, `advisor_party_id` (the asset's CHECKs), `notes`; an index on `acquisition_id`.
- **Guards:** `depreciation_asset_purchase_method_open` as `depreciation_asset_useful_life_open` (the PropertyReference written first; only an `ACTIVE` `BUILDING` asset's entries change; an entry is inserted only for an Acquisition that is not `CANCELLED`; never moved to another asset or Acquisition; at most 20). No column on `depreciation_asset` or `acquisition`.
- **The recorded versions (0052's tables):** `depreciation_schedule_version_component` gains, set exactly for `kind` `ACQUISITION`, `method_consideration`, `method`, `method_special_depreciation`, `method_subsidies_received`, `method_new_building_by_conversion`, `method_other_special_case` and `method_review_state` (CHECK: the standard values and a confirmed state, since only a computable component is recorded). Nothing productive is recorded (the switch has never been on), so **`up` refuses while any `depreciation_schedule_version` row exists**, naming the reset of a non-production database.
- **No backfill** (open question 4): the migration creates no entry.
- **`down`** drops the table and the columns; with any entry present it refuses (a person's statement is never dropped silently, as 0051 and 0052).

### Recorded versions and the fingerprint (§60)

- **Stored inputs:** a purchase component's inputs gain its method entry's facts and review state (not the evidence texts), so `computeSchedule(storedInputs)` re-derives the same computability.
- **`inputFingerprint(Y)`** covers them from the component's first year: confirming, changing or removing the entry changes the fingerprint of every year of the component (it gates the whole component), and a recorded year shows `DEPRECIATION_CHANGED_SINCE_RECORDED`. `SCHEDULE_CALCULATION_VERSION` stays 1: the arithmetic does not change, and the rule-version hash already changes with the parameter.
- **The record command** (§60 step 4) refuses a run in which a component carries a method reason, as any not-computable component (`409 SCHEDULE_NOT_COMPLETE`, the reason in `details.components` and `details.years`; §60's list of step 4 gains both codes). Recording stays disabled; nothing here enables it.

### Effect on existing data, ACC8 and the tests

- **Every existing purchase becomes not computable** until a person records and confirms its entry: the schedule reads `DEPRECIATION_METHOD_NOT_CONFIRMED`, the tax-year view's AfA a gap (§58C: `PARTIAL` or `DEPRECIATION_NOT_AVAILABLE`, `result.basis` `BEFORE_DEPRECIATION` where nothing else is computed). That is the intended correction (report, question 2): today's figures were computed on an assumption. Productive figures are a provisional preview anyway (§60, VC-8-05).
- **§58C:** the gaps and the review table gain both reasons (open) and lose `DEPRECIATION_METHOD_UNKNOWN`. The anschaffungsnahe check (§58B) does not depend on the method and is unchanged.
- **ACC8** (`phase-8-acceptance.e2e.test.ts`): its purchases record a confirmed `STANDARD` entry with the asset; its figures do not change. **Decided** (open question 6, decided by the owner on 2026-11-01): one step before the entry shows the year `DEPRECIATION_NOT_AVAILABLE` with `DEPRECIATION_METHOD_NOT_CONFIRMED`, and C's purchase gets its entry with the others.
- **Existing tests** that build a computable purchase (the schedule, item, version, reproduction and tax-year AfA tests: `domains/depreciation/schedule*.test.ts`, `version-*.test.ts`, `depreciation-schedule.e2e.test.ts`, `depreciation-items.e2e.test.ts`, `tax-year-afa.e2e.test.ts`, `depreciation-schedule-version-*.test.ts`, the reproduction support) gain a confirmed `STANDARD` entry in their fixtures; none is weakened. The tests of `DEPRECIATION_METHOD_UNKNOWN` become those of the detail `newBuildingInCompletionYear`; `frozen-rules.test.ts` takes the new hashes explicitly.

### Tests the implementation must have

- **Domain (pure):** `methodStatus` for each fact alone (each cause), all together (every cause in order), and the standard case; the gate: no entry, `UNREVIEWED`, `NEEDS_REVIEW` (also with a `NOT_SUPPORTED` entry), `CONFIRMED` and `ADVISOR_CONFIRMED` × `STANDARD` / `NOT_SUPPORTED`; never 0.00 (`amount`, `cumulative`, `residualValue` `null` in the component, owner and property sums); the reason's place in the order, alone and with `TRANSFER_DATE_MISSING` and `HISTORICAL_RULE_NOT_SUPPORTED` (a pre-2006 purchase with a confirmed standard entry stays not computable); `newBuildingInCompletionYear` for completion = start year 2018 (true), 2017 and a 2018 building bought in 2019 (false); a 2018 new building with a confirmed standard entry computed; an item part of an owner whose purchase carries the reason not computable while the other owner's part is computed; the parameter read from the registry (a test registry with another `standard` changes the status).
- **Repository and schema:** create and amend with entries (the difference written, an unchanged entry of a later-cancelled `DRAFT` not blocking, the reset); past the repository, each with a counter-check: an entry for a `CANCELLED` Acquisition, on a `VOID` or `SEPARATE_ASSET` asset, a 21st entry, a moved entry, a note without the flag, an unknown special value, a duplicate; concurrency as §59's shorter life (an entry against a cancel of its `DRAFT`, both orders; amend against void); 0053 `up` refusing with a recorded version, `down` refusing with an entry. The recorded versions' CHECK `depreciation_schedule_version_component_method` past the repository (review on #230): a purchase component off the standard case in each value, unconfirmed or `NULL`, and an item component carrying method values, refused (`23514`); counter-checks the standard case as `CONFIRMED` and `ADVISOR_CONFIRMED`, and an item without method values.
- **API:** every `400` above; the DTOs of the asset and the schedule; the AuditRecord's `changedPurchaseMethods`.
- **End to end:** a purchase without an entry (`NOT_COMPUTABLE`, the view's gap), with an unconfirmed standard entry (still not computable), confirmed (the figures of §59A's example exactly), changed to `DEGRESSIVE_7_5` (reset, not confirmed), confirmed again (`DEPRECIATION_METHOD_NOT_SUPPORTED` with `causes: ["METHOD_DEGRESSIVE_7_5"]`); Realm isolation (another Realm's Acquisition in an entry `404`).

### Counter-checks and mutations

**Counter-checks:** no confirmed method, no figure (the report's "nie still linear"); a confirmed non-standard method never computed; an unconfirmed standard entry never computed; no 0.00 in place of a missing figure; no item computed under an unconfirmed purchase method.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte):
- the entry missing treated as `STANDARD` (linear assumed);
- the review state ignored (an `UNREVIEWED` standard entry computed);
- one fact dropped from the standard check (each of the six);
- `DEPRECIATION_METHOD_NOT_SUPPORTED` made informative, or the reason evaluated only with a start date;
- the item part computed under a purchase with a method reason;
- `methodStatus` read from a constant instead of the rule, or from one version only;
- the entry left out of the stored inputs or of `inputFingerprint` (a confirmed change not seen by a recorded version).

### Release stages (VC-X-45, the owner's decision): how §59C and §59D fit stage 1

The report (section F) recommends releasing **stage 1** first: a paid acquisition from 2006, linear building AfA, clear ownership, an evidenced transfer. VC-X-45 (§60A, decided by the owner on 2026-11-02; not implemented) limits recording by stage. §59C and §59D **do not wait for it and do not decide it**:

- **They are prerequisites of every stage, not stage gates.** They decide whether a purchase component is **computable** at all; VC-X-45 decides which computable components may be **recorded**. Whatever VC-X-45 decides (one switch, a refusal of stage 2/3 years, a switch per stage), nothing here changes.
- **They are stage 1's admission criteria on their side:** a confirmed `STANDARD` entry is "entgeltlicher Erwerb, lineare Gebäude-AfA" for one purchase (§59C); `HISTORICAL_RULE_NOT_SUPPORTED` is "ab 2006" (§59A); `TRANSFER_DATE_MISSING` is "belegter Übergang" (§59A, VC-X-33); `BUYER_ALREADY_OWNER` and `OWNER_WITHOUT_ACQUISITION` are the cases of unclear ownership DE knows (§59A, §28.1A); a basis whose every counted cost is classified is the clean basis of stage 1 (§59D).
- **No stage field here.** §60A derives a component's stage from these facts and its own criteria (`DE_RECORDING_STAGES@1`: stage 1 a purchase without any stage-2 or stage-3 criterion; decided 2026-11-02). A method reason stays blocking at every stage.

### Not in VC-X-37 (pointers)

- Rule versions before 2006 for a confirmed linear history (open question 3).
- Computing a non-standard method (degressive, special AfA, subsidies, partly paid, § 11d EStDV): out of scope (P8-D13); such a purchase stays not computed.
- A plausibility check of the statements (e.g. a completion year from 2023 with `DEGRESSIVE_7_5A` claimed): DE records, the person or the advisor confirms (as B7).
- The release stages: VC-X-45, §60A (above).

### Open questions for review

1. **VC-X-32 and VC-X-37.** **Proposal:** VC-X-37 subsumes VC-X-32: the entry's `method` is VC-X-32's record of the method applied so far, with the same evidence and review state, and one entry per purchase carries both the fact and the gate; VC-X-32 is closed as merged into VC-X-37 (§59C), which gives it the owner's go it was waiting for. **Alternative:** two items in order: VC-X-32 records the method only (no gate), VC-X-37 then adds the other facts and the gate; two migrations and two reviews of the same rows. **Decided by the owner on 2026-11-01: the proposal.** VC-X-37 subsumes VC-X-32; VC-X-32 is **closed**, merged into VC-X-37 (§59C) (backlog).
2. **`DEPRECIATION_METHOD_UNKNOWN` (decided 2026-10-31).** **Proposal:** withdrawn; a new building bought in its completion year from 2018 is computed once a confirmed entry says `STANDARD` (no § 7 Abs. 5a, no § 7b), which is what VC-X-32 was meant to allow, and until then reads `DEPRECIATION_METHOD_NOT_CONFIRMED` with `newBuildingInCompletionYear`. **Alternative:** keep the decision of 2026-10-31 for that case: not computable unless the entry is `ADVISOR_CONFIRMED`, since a buyer of a new building is the one most likely to have claimed § 7b or § 7 Abs. 5a. **Decided by the owner on 2026-11-01: the proposal.** `DEPRECIATION_METHOD_UNKNOWN` (decided 2026-10-31) is **withdrawn** by this section; every place that described it as current now says so (§58C, §59, §59A). Since VC-X-37 (migration 0053) the code no longer raises it.
3. **Purchases before 2006 with a confirmed linear history.** **Proposal:** stay `HISTORICAL_RULE_NOT_SUPPORTED`; the report assumes years from 2006, and DE has no rule version before. **Alternative:** a backlog item for earlier versions of `DE_AFA_BUILDING_LINEAR` (the lettering before 2006, read and verified as `@1` was), computing such a purchase once its entry is confirmed `STANDARD`. **Decided by the owner on 2026-11-01: the proposal.** A purchase before 2006 stays `HISTORICAL_RULE_NOT_SUPPORTED`; no backlog item for earlier versions.
4. **Existing purchases: no backfill.** **Proposal:** the migration creates no entry; every existing purchase is not computable until a person records and confirms one (the figures were computed on an assumption). **Alternatives:** (a) the migration creates an `UNREVIEWED` `STANDARD` entry per confirmed Acquisition, still not counted until confirmed, which saves typing but invites a confirmation without looking; (b) require an entry only where today's two exclusions apply (rejected by the report: "nicht automatisch linear unterstellen"). **Decided by the owner on 2026-11-01: the proposal.** No backfill: the migration creates no entry.
5. **Where the entry lives.** **Proposal:** on the building asset, as `shorterUsefulLives` (Depreciation's facts per purchase, one amend, one review pattern, no new route). **Alternative:** on the Acquisition, with a command of its own in the Acquisition domain (`consideration` is a fact of the contract); the Acquisition is frozen after confirmation (§27.1), so it would need a new table and route there, and the Depreciation domain would read it through Acquisition. **Decided by the owner on 2026-11-01: the proposal.** The entry lives on the building asset (`purchaseMethods`).
6. **Who confirms, and ACC8.** **Proposal:** a user's `CONFIRMED` suffices, as for the shorter life and the allocation; ACC8 gains the step without an entry (above). **Alternative:** stage 1 recording (VC-X-45) requires `ADVISOR_CONFIRMED` entries; ACC8 unchanged apart from the fixtures. **Decided by the owner on 2026-11-01: the proposal.** A user's `CONFIRMED` suffices; ACC8 gains the step without an entry.
7. **An explicit "unknown".** **Proposal:** no such value; no entry means unknown. **Alternative:** `method: UNKNOWN` and `consideration: UNKNOWN` as storable values (the person records what is known so far), always `NOT_SUPPORTED`-like until changed; more states for the same effect. **Decided by the owner on 2026-11-01: the proposal.** No `UNKNOWN` value; no entry means unknown.

### As implemented (VC-X-37)

Implemented as specified above, with these deviations and readings (the conservative one wherever the text left a choice; those needing the owner are listed in the PR as questions):

1. **Migration 0053, not 0054.** Kysely's Migrator refuses a migration whose name sorts before one already applied, so a later 0053 beside an applied 0054 would stop every start; the section's own rule (the first implemented takes the lowest free number) gives 0053. §58E (VC-X-28) moves to 0054; §59D's 0055, §59E's 0056 and §59F's 0057 stay. (Since VC-X-42: §59D took 0054 and §58E moves to 0055; §59E's 0056 and §59F's 0057 stay. Since VC-X-36: §59E took 0055 and §58E moves to 0056; §59F's 0057 stays.)
2. **The status in a command's answer.** `GET` of one asset and the per-property list judge each entry by the version of its Acquisition's start year (`economicTransferDate`), else the latest, as specified. The answers of create, amend, confirm and void do not read the start years and use the latest version; both versions carry the same `methodStatus` (a registry test asserts it), so the result is the same.
3. **Items under a purchase with a method reason (§59B).** An owner's item part is not computable when the purchase that gives its rate **or any other purchase of the owner's pool** (the purchases of the same tenure, whose months the pooled end reads) carries a method reason, with that purchase's reason and `details: { acquisitionId }`. §59C names only the rate's purchase; the wider reading keeps an unconfirmed method out of the pooled end too.
4. **The fingerprint covers the entry's review state.** The stored method inputs are the six facts and the review state (no evidence, notes or note); `inputFingerprint` covers them all ("its facts and review state"), so a change from `CONFIRMED` to `ADVISOR_CONFIRMED` is a `DEPRECIATION_CHANGED_SINCE_RECORDED`, unlike the other review states that §60 leaves out.
5. **`methodStatus.required`** is stored in both versions (`true`) and pinned by a registry test; the code does not read it (no meaning for `false` is specified).
6. **Without any rule version** to judge an entry (a test registry only), the component reads `DEPRECIATION_METHOD_NOT_CONFIRMED` with `methodStatus: null`: nothing is computed on an unjudged entry.
7. **The schedule component's `method`** is the entry without `evidence`; `notes` and `otherSpecialCaseNote` are included.
8. **0053's `down`** refuses also while a recorded version exists (its method columns would be dropped silently), besides an entry. The guard refuses an entry on a `SEPARATE_ASSET` as well as on a `VOID` asset; the API answers `400 NOT_ALLOWED` first.
9. **The AuditRecord `CREATED`** lists `purchaseMethods` for every asset (`[]` on a separate asset), beside `shorterUsefulLives`.
10. **ACC8** creates its building without an entry, shows 2026 `DEPRECIATION_NOT_AVAILABLE` with `DEPRECIATION_METHOD_NOT_CONFIRMED`, then records W's confirmed `STANDARD` entry by an amend; the variants and C's purchase get theirs with the others. Its figures are unchanged.

---

# 59D. Acquisition Costs in the Basis Only When Classified (VC-X-42, implemented: migration 0054)

**Status:** implemented (migration 0054; VC-X-42; open questions 1–7 decided by the owner on 2026-11-01: questions 1–5 and 7 as proposed, question 6 the alternative (no input VAT per classification), below; deviations in "As implemented (VC-X-42)" at the end of this section). **Migration 0054** (planned as 0055 after §59C's 0053 and §58E's 0054): the next free number at implementation, as §59C says; Kysely's Migrator refuses a name sorting before an applied one, so §58E moves to 0055; §59E's 0056 and §59F's 0057 stay. It amends §27.2 (a classification per cost), §59A (the basis function and its reasons; the bullet "`OTHER` counts" is withdrawn), §58B (the 15 % check's denominator), §60 (the stored inputs) and the parameters of `DE_AFA_BUILDING_LINEAR@1`/`@2` and `DE_ANSCHAFFUNGSNAHE@1`.

**Why:** the tax review of 2026-11-01, questions 10 and 24, **mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01**. Question 10: Grunderwerbsteuer, notary and land registry for the **transfer of ownership** and the broker are incidental acquisition costs, split between land and building; non-deductible VAT belongs to the acquisition cost, deductible input VAT does not; financing costs are not in the basis; "sonstige Erwerbskosten" **not without a classification**. Question 24: notary and land registry costs **of the land charge** (Grundschuld) are financing costs; disagio and commitment interest are financing costs; financing costs **never by default** in the AfA basis.

### As the code stands (main, before VC-X-42)

- `buildingAcquisitionCost` (`domains/acquisition/building-cost.ts`) sums every `ACTIVE` cost except the categories the rule excludes (`FINANCING_RELATED` in both `DE_AFA_BUILDING_LINEAR`'s `basis.excludedCostCategories` and `DE_ANSCHAFFUNGSNAHE@1`'s `excludedCostCategories`). So `OTHER` enters unreviewed (§59A: "`OTHER` counts, as in the check"), and `NOTARY` and `LAND_REGISTRY` enter whether they paid for the transfer or the land charge, unless the user filed them as `FINANCING_RELATED`.
- A cost is frozen once created (§27.2: only `ACTIVE` → `VOID`, and void is refused while payments are linked, `COST_HAS_PAYMENTS`). An existing cost cannot take a new field.
- The categories are `COST_CATEGORIES` of `domains/acquisition/cost.ts`; there is none for disagio or commitment interest, which are cash (`LOAN_INTEREST`, §58D), not acquisition costs.

### The model: a classification per cost (§27.2, amended)

An **AcquisitionCostClassification** states the purpose of one cost, as the land/building allocation states the split of a purchase (§27.3): recorded as entered, never changed, only superseded, with its own review state. A cost stays frozen.

- **`parts`** (1–5, required): `{ purpose, amount }`, the amounts > 0 and summing **exactly** to the cost's `amount`. One notary invoice for the purchase contract and the land charge is one cost with two parts.
- **`purpose`:**
  - `OWNERSHIP_TRANSFER`: incidental cost of acquiring the property (Eigentumserwerb); **enters the basis**, split by the allocation as today (question 17: the same ratio);
  - `FINANCING`: a financing cost, the land charge's notary and land registry costs included (question 24); **never in the basis**;
  - `NOT_ACQUISITION_COST`: anything else that is not part of the purchase; **never in the basis**. DE does not deduct it either: a deductible expense is cash, classified in the ledger (§55).
- **No input VAT per classification** (open question 6, decided by the owner on 2026-11-01: the alternative). The scope assumption stays **global**, as for capitalised items: a private landlord without a VAT option, so a cost is entered gross as invoiced and non-deductible input VAT is part of the acquisition cost (§59A "Gross amounts", P8-D2; question 10, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). As there, it is a note in the text, not a flag. A landlord who opted under § 9 UStG is out of scope (P8-D13), and DE records no such option, neither per cost nor per Acquisition.
- **`description`** (1–500, required): what the cost is ("Beschreibung", question 10). **`sourceReferences`** (≤ 10, each 1–500): the evidence. The amount is the cost's; the attribution to land and building is the allocation's (a cost of the land alone is not modelled, below).
- **`reviewState`** (`UNREVIEWED`, `NEEDS_REVIEW`, `CONFIRMED`, `ADVISOR_CONFIRMED`; `SUGGESTED` `NOT_ALLOWED`), `advisorPartyId` (only with `ADVISOR_CONFIRMED`), `notes`.
- **`supersedes`** (UUID or `null`): the current classification it replaces, the optimistic check (as §27.3).

**Which costs need one** (the rule's `basis.costClassification`, below; open question 1):

| Category | Without a classification | With a current classification |
|---|---|---|
| `REAL_ESTATE_TRANSFER_TAX`, `BROKER` | enters the basis by its category (question 10 names them) | the classification decides, once confirmed |
| `NOTARY`, `LAND_REGISTRY`, `OTHER` | **unclassified**: does not enter, the basis is not computable | the classification decides, once confirmed |
| `FINANCING_RELATED` | excluded, as today | excluded; a purpose other than `FINANCING` is refused (`PURPOSE_NOT_ALLOWED`; question 24: never in the basis) |

A current classification that is not confirmed (`UNREVIEWED`, `NEEDS_REVIEW`) holds the cost as **unclassified**, whatever its category: a person has said that its purpose is in question.

### The basis function (§59A, amended)

`buildingAcquisitionCost` takes each cost's current classification (its parts and `reviewState`) and the policy below, and classifies each `ACTIVE` cost:

- **in the basis:** the `OWNERSHIP_TRANSFER` parts of a confirmed classification, or the whole amount of `REAL_ESTATE_TRANSFER_TAX` and `BROKER` without one;
- **excluded:** an excluded category, and the `FINANCING` and `NOT_ACQUISITION_COST` parts of a confirmed classification;
- **unclassified:** a category of `requiredFor` without a current classification, and any cost whose current classification is not confirmed.

Then:

- **`basisAmount`** = (`purchasePrice` + the amounts in the basis) × `buildingAmount` / `totalAllocableAmount`, half-up once: the arithmetic is unchanged, only what enters.
- **New outputs:** `unclassifiedCosts: [{ costId, category, amount, classificationReviewState }]` (`null` without a classification), and **`basisAmountWithUnclassified`**: the same formula with the unclassified amounts added (the upper bound; equal to `basisAmount` when there are none). `excludedCosts` entries gain `purpose` (`null` for an excluded category).
- **One new reason**, after `NO_BUILDING` (the function still stops at the first): **`ACQUISITION_COST_UNCLASSIFIED`**, `details: { costIds }`.
- **The schedule (§59A):** the component is `NOT_COMPUTABLE` with that reason, in every year, never 0.00; `basis` shows `basisAmount` (without the unclassified costs) with `unclassifiedCosts` listed, so the person sees what is pending and what confirming would give. `ACQUISITION_COST_UNPAID` is unchanged (every `ACTIVE` cost).
- **§27.4 (the owner-level allocation of price and costs)** is an economic read, not a tax basis: unchanged.

### The 15 % check's denominator (§58B; open question 2)

The check calls the same function (§59A "One function, extracted"). With unclassified costs its threshold lies between 15 % of `basisAmount` and 15 % of `basisAmountWithUnclassified`. **Decided** (open question 2, decided by the owner on 2026-11-01: the proposal):

- the sum **above** 15 % of the upper bound → `ABOVE_THRESHOLD` (above whatever the classification);
- the sum **not above** 15 % of the lower bound → `NOT_ABOVE_THRESHOLD`;
- in between → `NOT_COMPUTABLE`, `notComputableReason` `ACQUISITION_COST_UNCLASSIFIED`;
- in the first two cases `final` is false with the new `NOT_FINAL` reason **`ACQUISITION_COSTS_UNCLASSIFIED`**: the outcome holds, but `threshold` and `percentOfBasis` are not final until the costs are classified;
- the response's `basis` gains `unclassifiedCosts` and `basisAmountWithUnclassified`, and the check `thresholdWithUnclassified` (`null` when equal).

So a clear case is still flagged (a check far above 15 % keeps its `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` suggestions), and an uncertain one is never decided on a guess. Unclassified costs neither silently raise the threshold nor lower it.

### The rules: `basis.costClassification`

| Parameter | Value |
|---|---|
| `DE_AFA_BUILDING_LINEAR@1`/`@2` `basis.costClassification`, `DE_ANSCHAFFUNGSNAHE@1` `costClassification` | `{ requiredFor: ["NOTARY", "LAND_REGISTRY", "OTHER"], basisPurposes: ["OWNERSHIP_TRANSFER"], confirmedReviewStates: ["CONFIRMED", "ADVISOR_CONFIRMED"], legalBasis: "§ 255 Abs. 1 HGB i. V. m. § 9b Abs. 1 EStG; Finanzierungskosten keine Anschaffungskosten", source: "Prüfbericht 2026-11-01, Fragen 10 und 24 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)" }` |

- `excludedCostCategories` stays `["FINANCING_RELATED"]`. The registry test of §59A ("both rules' excluded categories are equal") extends to `costClassification`, so the schedule and the check never compute two bases.
- **`DE_AFA_BUILDING_LINEAR@1`/`@2`:** in place, with the pinned hashes updated explicitly (§60 open question 11, as §59C).
- **`DE_ANSCHAFFUNGSNAHE@1`** is a Phase-7 rule: §60's decision does not cover it, and the report left in-place or a new version to the owner. **In place** (open question 3, decided by the owner on 2026-11-01: the proposal). This agrees with the owner's version decision of the same day: the Phase-7 rules (`DE_CASH_TIMING@1`, `DE_ANSCHAFFUNGSNAHE@1`) are corrected in the same version; their freeze point is the documented go-live of the first productive installation, while the AfA rules freeze at the first enablement of recording (§60 open question 11). It is selected by the Acquisition's `transferDate` from 2004-01-01, and two versions may not overlap (§58), so a second version could only cover purchases from a later date and would leave every earlier one unchanged. It is not pinned in `frozen-rules.test.ts` today; classifications store it as `treatmentRule` (§58B).

### API (§27.2, amended)

```text
POST /api/v1/acquisitions/{acquisitionId}/costs/{costId}/classifications     (VC-X-42, §59D)
GET  /api/v1/acquisitions/{acquisitionId}/costs/{costId}/classifications     (VC-X-42, §59D)
```

- **Domain owner:** Acquisition (the purpose is a fact of the cost; which purposes enter a basis is the rule's). **Authorization** as §27.2.
- **`POST`**, body (strict): `parts`, `description`, `sourceReferences`, `reviewState` (default `UNREVIEWED`), `advisorPartyId`, `notes`, `supersedes` (required, `null` for the first). `201` with the classification, `ETag`, `Location`. `Idempotency-Key` (scope `acquisition.cost.classification.create`, fingerprint the cost id and the normalized body); without a key a retry is `409 CURRENT_CLASSIFICATION_CHANGED`, as §27.3.
- **Order of checks:**
  1. `400`, all field errors at once (a part's amount `NOT_POSITIVE`, an unknown purpose `INVALID_FORMAT`, more than 5 parts `OUT_OF_RANGE`, `SUGGESTED` and an advisor without `ADVISOR_CONFIRMED` `NOT_ALLOWED`);
  2. the Acquisition unknown or foreign `404`; the cost unknown or of another Acquisition `404` (`details.costId`); the advisor `404` (`details.partyId`);
  3. the Acquisition `CANCELLED` → `409 ACQUISITION_CANCELLED`; the cost `VOID` → `409 COST_VOID` (as §27.2);
  4. `supersedes` not the current classification's id (or not `null` without one) → `409 CONFLICT` with `reason = "CURRENT_CLASSIFICATION_CHANGED"` and `details.currentClassificationId`;
  5. the parts not summing to the cost's amount → `422 PARTS_SUM_MISMATCH` with `details: { costAmount, partsSum }`; a `FINANCING_RELATED` cost with another purpose → `422 PURPOSE_NOT_ALLOWED` with `details: { category, purpose }`;
  6. `201`; the previous current one gets `supersededAt`. AuditRecords `CREATED` (parts, review state, `supersedes`) and `SUPERSEDED`.
- **Allowed on `DRAFT` and `CONFIRMED` Acquisitions**, as costs (invoices arrive after the transfer). A correction or a confirmation is a new classification that supersedes the current one (as §27.3).
- **`GET`:** `{ current, items }`, newest first, one `REPEATABLE READ READ ONLY` snapshot, unpaged; unknown parameters `400`.
- **The cost's response** (§27.2) gains `classification` (the current one, or `null`). It carries no "in the basis" verdict: that is the rule's, shown by the basis readers (§59A's `basis`, §58B's `basis`).
- **Error answers** (`api/error-answers.ts`): `AcquisitionCostClassificationNotFoundError` `404`; `CurrentClassificationChangedError` `409` (`CURRENT_CLASSIFICATION_CHANGED`); `ClassificationPartsSumMismatchError` `422 PARTS_SUM_MISMATCH`; `ClassificationPurposeNotAllowedError` `422 PURPOSE_NOT_ALLOWED`. Reused: §27.2's `404`s, `ACQUISITION_CANCELLED`, `COST_VOID`, the idempotency conflict.

### Concurrency and the database (migration 0054)

- **One READ COMMITTED transaction**, as §27.3: claim the key → write the Acquisition row (the no-op of §27.2, so it serialises with cancel, confirm, void and every cost write) → read the cost and its current classification → checks → set the old one's `superseded_at` → insert the new one and its parts → AuditRecords → record the key. Lock order Acquisition only.
- **`acquisition_cost_classification`:** `id`, `mre_realm_id`, `acquisition_id`, `cost_id` (a composite key `(cost_id, acquisition_id)` to `acquisition_cost`'s `UNIQUE (id, acquisition_id)`), `description`, `source_references`, `review_state`, `advisor_party_id` (composite key to `party`), `notes`, `supersedes_id` (a composite key `(supersedes_id, cost_id)`, unique), `superseded_at`, `created_at`, `created_by`, `created_txid`; at most one current per cost (a partial unique index); the chain checked at commit by a deferred trigger, as 0023's.
- **`acquisition_cost_classification_part`:** `classification_id`, `position` (1–5), `purpose` (CHECK), `amount` (> 0, scale 2); key `(classification_id, position)`; inserted only in its classification's transaction (`created_txid`); a deferred trigger checks at commit that the parts sum to the cost's amount and that a `FINANCING_RELATED` cost has `FINANCING` parts only.
- **Guards:** a classification is inserted only for an `ACTIVE` cost of an Acquisition that is not `CANCELLED` (the Acquisition's row written first, 0021's `acquisition_touch_open`); frozen (only `superseded_at`, once); no delete.
- **No column** on `acquisition_cost`. **No backfill** (open question 4).
- **The recorded versions:** `depreciation_schedule_version_component` gains, for `ACQUISITION`, `cost_classification_ids` (`uuid[]`, the classifications that decided a counted or excluded cost); `counted_costs_total` is the total in the basis. `up` refuses with any recorded version, as 0053 (§59C).
- **`down`** drops both tables; with any row it refuses.

### Recorded versions and the fingerprint (§60)

A purchase component's stored inputs gain the classification ids and, per cost, the amount in the basis and excluded; `inputFingerprint` covers them from the component's first year (a superseding classification changes it, as a superseding allocation does). The record command refuses a run with `ACQUISITION_COST_UNCLASSIFIED` (`409 SCHEDULE_NOT_COMPLETE`, §60 step 4, whose list gains the code). `SCHEDULE_CALCULATION_VERSION` stays 1.

### Effect on existing data, ACC7, ACC8 and the tests

- **Existing data:** every confirmed Acquisition with an `ACTIVE` `NOTARY`, `LAND_REGISTRY` or `OTHER` cost has a not-computable AfA basis until those costs are classified and confirmed; its 15 % check is decided by the bounds above. Acquisitions with only `REAL_ESTATE_TRANSFER_TAX`, `BROKER` and `FINANCING_RELATED` costs are unchanged.
- **ACC7** (`phase-7-acceptance.e2e.test.ts`) has only `REAL_ESTATE_TRANSFER_TAX` and `FINANCING_RELATED` costs: unchanged.
- **ACC8** (`phase-8-acceptance.e2e.test.ts`) has `NOTARY` 2,000.00 and `LAND_REGISTRY` 1,000.00: each gains a confirmed `OWNERSHIP_TRANSFER` classification; the figures (basis 254,400.00) do not change. **Decided** (with §59D, by the owner on 2026-11-01): one step shows the basis before the classification: `ACQUISITION_COST_UNCLASSIFIED`, `basisAmount` 252,000.00 (315,000.00 × 254,400.00 / 318,000.00, without the 3,000.00) and `basisAmountWithUnclassified` 254,400.00.
- **Existing tests** that count a `NOTARY`, `LAND_REGISTRY` or `OTHER` cost in a basis (`building-cost.test.ts`, `schedule-rules.test.ts`, `schedule.test-support.ts`, `version-fingerprint.test.ts`, `version-random.test-support.ts`, `depreciation-schedule-source.test.ts`, `depreciation-schedule-version.test-support.ts`, `depreciation-schedule.e2e.test.ts`, `depreciation-items.e2e.test.ts`, `tax-year-afa.e2e.test.ts`, `api/depreciation-schedule.test.ts`) gain confirmed classifications in their fixtures; none is weakened. §59A's test "the schedule's basis equals the check's" stays and covers the classified case.

### Tests the implementation must have

- **Domain (pure, `building-cost.test.ts`):** each category with and without a classification (the table above); a two-part notary cost (the transfer part in, the land-charge part out); an unconfirmed classification on a `BROKER` cost (unclassified); a `FINANCING` purpose on `OTHER` (excluded); both bounds, rounding half-up once each; the reasons' order; the policy read from the parameter (another `requiredFor` changes the result).
- **The 15 % check:** above the upper bound (`ABOVE_THRESHOLD`, not final), below the lower (`NOT_ABOVE_THRESHOLD`, not final), between (`NOT_COMPUTABLE`), all classified (as today, final when nothing else holds it); the registry test of the two rules' `costClassification`.
- **Repository and schema:** the order of checks, each answer; supersede; idempotency; past the repository, each with a counter-check: parts not summing (at commit), a second current classification, a supersede without a successor, a changed or deleted row, a part added later, a `FINANCING_RELATED` cost with an `OWNERSHIP_TRANSFER` part, an insert for a `VOID` cost or a `CANCELLED` Acquisition; concurrency (two classifications of one cost: the second `CURRENT_CLASSIFICATION_CHANGED`; against a cancel and a void, both orders); 0054 `up`/`down`.
- **End to end:** a purchase with an `OTHER` cost (schedule `NOT_COMPUTABLE`, check by the bounds), classified `UNREVIEWED` (still unclassified), confirmed `NOT_ACQUISITION_COST` (excluded, computed), superseded by `OWNERSHIP_TRANSFER` (in, the fingerprint changed); a land-charge notary cost classified `FINANCING` (excluded from both bases); Realm isolation.

### Counter-checks and mutations

**Counter-checks:** no unclassified `OTHER`, `NOTARY` or `LAND_REGISTRY` cost in a basis; no financing cost in a basis, whatever its category or classification; an unconfirmed classification never decides; the schedule and the check never compute two bases; no 15 % outcome on a guess.

**Mutations** (each alone, restored byte for byte):
- `OTHER` counted without a classification (today's behaviour), or `NOTARY`/`LAND_REGISTRY` counted by category;
- an `UNREVIEWED` classification counted;
- the `FINANCING` part of a two-part cost counted;
- the unclassified costs added to `basisAmount`, or dropped from the upper bound (the check decides on one bound);
- the policy read from a constant, or only one rule given the parameter (the registry test red);
- the classification ids left out of the stored inputs or the fingerprint.

### Not in VC-X-42 (pointers)

- **A cost of the land or the building alone** (e.g. a survey of the land): split by the allocation like every cost (question 17). A direct attribution is a later item if the advisor asks for it.
- **Disagio and commitment interest:** cash interest (§58D), not acquisition costs; a new cost category is not proposed. Entered as an acquisition cost by mistake, they are classified `FINANCING`.
- **The VAT option (§ 9 UStG):** out of scope (P8-D13); not recorded per cost (open question 6, decided by the owner on 2026-11-01: the alternative): the scope assumption stays global, as for capitalised items (§59A "Gross amounts").
- **Capitalised items** (§59B) keep `GROSS_LINE_AMOUNT` (question 10 answered it for the scope; the VERIFY point is the code PR's of the resolved flags).
- **Capitalised loan interest** in the basis: VC-X-36.

### Open questions for review

1. **Which categories need a classification.** **Proposal:** `NOTARY`, `LAND_REGISTRY` and `OTHER`; `REAL_ESTATE_TRANSFER_TAX` and `BROKER` enter by category, since question 10 names them as incidental costs and neither has a financing variant in practice. **Alternative:** every category but `FINANCING_RELATED` (a broker may have arranged the loan, not the purchase); stricter, and every existing Acquisition's basis waits. **Decided by the owner on 2026-11-01: the proposal.** `NOTARY`, `LAND_REGISTRY` and `OTHER` need a classification; `REAL_ESTATE_TRANSFER_TAX` and `BROKER` enter by category.
2. **The 15 % check with unclassified costs.** **Proposal:** decided by the two bounds, `NOT_COMPUTABLE` only in between, `NOT_FINAL` (`ACQUISITION_COSTS_UNCLASSIFIED`) otherwise (above). **Alternative:** `NOT_COMPUTABLE` whenever a cost is unclassified, exactly as the schedule: one rule, but a check far above 15 % then shows no suggestion until the notary invoice is classified. **Decided by the owner on 2026-11-01: the proposal.** Decided by the two bounds (above).
3. **`DE_ANSCHAFFUNGSNAHE@1` in place.** **Proposal:** the parameter in place in `@1` (selected by the transfer date from 2004, so a later version could not cover the existing purchases), recorded as a deliberate change of the rule's reading with the report as source; a pinned hash for it added to `frozen-rules.test.ts` from then on. **Alternative:** leave the rule unchanged and make the classification requirement a fact of the Acquisition domain (a cost of those categories without a confirmed classification has no known purpose, whatever the rule), so no tax rule changes; the categories are then a constant of the domain instead of a rule parameter (AGENTS.md §16 would need the owner's exception). **Decided by the owner on 2026-11-01: the proposal.** In place in `@1`, with a pinned hash. This agrees with the owner's version decision of the same day: the Phase-7 rules are corrected in the same version, and their freeze point is the documented go-live of the first productive installation, while the AfA rules freeze at the first enablement of recording (§60 open question 11).
4. **Existing costs: no backfill.** **Proposal:** none; every affected basis waits for a person (question 10: "nicht ohne Klassifizierung"). **Alternative:** the migration creates an `UNREVIEWED` `OWNERSHIP_TRANSFER` classification for each `NOTARY` and `LAND_REGISTRY` cost, not counted until confirmed; less typing, but a suggestion the person may confirm without reading the invoice. **Decided by the owner on 2026-11-01: the proposal.** No backfill.
5. **Parts or one purpose per cost.** **Proposal:** parts (1–5) summing to the amount, since a notary often bills the contract and the land charge on one invoice. **Alternative:** one purpose per cost, a mixed invoice entered as two costs; that needs a void and new entries, which `COST_HAS_PAYMENTS` blocks while payments are linked. **Decided by the owner on 2026-11-01: the proposal.** Parts (1–5) summing to the cost's amount.
6. **Input VAT per classification.** **Proposal:** recorded, `DEDUCTIBLE` stops the basis (the scope made explicit per cost, as question 10 asks). **Alternative:** not recorded; the scope assumption (no VAT option) stays global, as for capitalised items. **Decided by the owner on 2026-11-01: the alternative.** Input VAT is **not** recorded per classification; the scope assumption (no VAT option, non-deductible input VAT in the gross amount) stays global, as for capitalised items (§59A "Gross amounts"). The field `inputVat`, its values, its column and the reason `ACQUISITION_COST_VAT_DEDUCTIBLE` of the first proposal are withdrawn from this section.
7. **A `FINANCING_RELATED` cost with another purpose.** **Proposal:** refused (`PURPOSE_NOT_ALLOWED`): question 24, "nie pauschal" in the basis, and a wrong category is corrected by void and a new cost. **Alternative:** allowed, so a cost filed under the wrong category can be corrected by a classification when payments block its void. **Decided by the owner on 2026-11-01: the proposal.** Refused (`PURPOSE_NOT_ALLOWED`).

### As implemented (VC-X-42)

Implemented as specified above, with these deviations and readings (the conservative one wherever the text left a choice; those needing the owner are listed in the PR as questions):

1. **Migration 0054, not 0055.** The next free number at implementation (0053 is §59C's): Kysely's Migrator refuses a migration whose name sorts before one already applied. §58E (VC-X-28) moves to 0055; §59E's 0056 and §59F's 0057 stay. (Since VC-X-36: §59E took 0055 and §58E moves to 0056.)
2. **A `FINANCING_RELATED` cost is excluded whatever its classification**, an unconfirmed one included: the excluded category is decided first (the table's last row, question 24, and the counter-check "no financing cost in a basis, whatever its category or classification"). "A current classification that is not confirmed holds the cost as unclassified, whatever its category" is read for the categories that can enter; a financing cost never enters the upper bound either.
3. **`NOT_FINAL` `ACQUISITION_COSTS_UNCLASSIFIED`** is added whenever the basis has unclassified costs, in the `NOT_COMPUTABLE` case too (the specification names the two decided cases); a check is never final with an unclassified cost. `percentOfBasis` is `null` for a lower bound of 0.00 (no division by zero).
4. **Without a rule version** (a test registry only) every cost not excluded is unclassified (`NO_RULE_COST_CLASSIFICATION`: every category required, no purpose and no review state decides): nothing is counted on a guess.
5. **The stored inputs (§60):** `cost_classification_ids` holds the current classifications that decided a counted or excluded cost, sorted; the per-cost amounts are not stored separately, since the ids name frozen rows with their parts. A cost of two parts is in both `countedCostIds` and `excludedCostIds`; `countedCostsTotal` is the amount in the basis and `excludedCostsTotal` the excluded amount, excluded parts included. The column is set exactly for `ACQUISITION` (no NULL element) by a CHECK.
6. **The answers.** An unknown cost or one of another Acquisition reuses §27.2's `AcquisitionCostNotFoundError`, whose details name `acquisitionCostId` (not `costId`); `COST_VOID` is a new `AcquisitionCostVoidError` with §27.2's answer (`409 CONFLICT`, `reason: COST_VOID`). `AcquisitionCostClassificationNotFoundError` is not added: no route reads a single classification. `ETag` is `"1"` (a classification is never changed) and `Location` names the cost's history (`GET …/classifications`).
7. **Order 1, all field errors at once:** `advisorPartyId` without `ADVISOR_CONFIRMED` is read off the raw body, so it is reported with the other field errors (zod skips an object's refinement once a field failed). An empty `parts` is `OUT_OF_RANGE`, like more than 5.
8. **The database:** the frozen guard compares the whole row except `superseded_at`; `created_txid` (as 0052's) binds the parts to their classification's transaction, and a given one is refused; the advisor-state CHECK repeats order 1; the deferred parts trigger also refuses a classification without parts; a reference's length (1–500) is checked by the API only, as for the allocation (0023).
9. **The responses:** the schedule component's `basis` gains `basisAmountWithUnclassified`, `unclassifiedCosts` and a `purpose` per `excludedCosts` entry (summed by category and purpose); the check's `basis` gains `basisAmountWithUnclassified` and `unclassifiedCosts`, the check `thresholdWithUnclassified`; a recorded version's purchase inputs show `costClassificationIds`. The reason `ACQUISITION_COST_UNCLASSIFIED` names the costs sorted by id.
10. **The rules:** `DE_ANSCHAFFUNGSNAHE@1` changed in place with a change note in its `source` and pinned in `frozen-rules.test.ts` from now on; `DE_AFA_BUILDING_LINEAR@1`/`@2` gain `basis.costClassification` and Frage 24 in their sources, their pinned hashes updated explicitly. Recording stays disabled.
11. **ACC8** buys W without classifying the notary and land registry costs, shows the step of 2026 (`ACQUISITION_COST_UNCLASSIFIED` before `DEPRECIATION_METHOD_NOT_CONFIRMED`, `basis.amount` 252,000.00, `basisAmountWithUnclassified` 254,400.00), then classifies both as confirmed `OWNERSHIP_TRANSFER` through the API; the figures are unchanged. Every other fixture with a `NOTARY`, `LAND_REGISTRY` or `OTHER` cost in a basis gains a confirmed classification.

---

# 59E. Capitalised Loan interest in the AfA basis (VC-X-36, implemented: migration 0055; excluded for this portfolio, lock implemented: no migration)

**Amendment of 2026-12-28 (VC-X-148):** the owner parts of capitalised Loan interest follow the borrowers, decided on 2026-12-28, implemented without a migration (at the end of this section, "As implemented (VC-X-148)"). **Status:** **excluded for this portfolio** („ausgeschlossen für diesen Bestand“, Entscheidung des Projektinhabers, 2026-12-18, zu Frage 23): a new capitalisation of interest is refused, specified in "Amendment: capitalisation excluded for this portfolio" at the end of this section (open questions pending). Before that: implemented (migration 0055; VC-X-36; open questions 1–9 decided by the owner on 2026-11-01: each as proposed, below; deviations in "As implemented (VC-X-36)" at the end of this section). **Migration 0055** (planned as 0056 after §58E's 0055; 0053 is §59C's, 0054 §59D's): the next free number at implementation, as §59C says; Kysely's Migrator refuses a name sorting before an applied one, so §58E moves to 0056; §59F's 0057 stays. It amends §58D (the flag `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`: when it is raised and when it is dropped), §59B ("Which items count", the adapter `capitalizedSources`, the component's `source`), §56 (one new check on create) and §60 (the stored item component and its fingerprint). §58D's attribution, §58C's placement, signs and per-owner arithmetic, §59B's start, rate, pools and refunds, and the rule for `final` are unchanged.

**Why a section of its own, after §59B:** VC-X-36 is a backlog item of its own, decided by the owner on 2026-11-01 (§58D open question 4, fourth set) and informed by the tax review of the same day (`docs/germany/pruefbericht-2026-11-01.md`, question 23; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). §59B keeps its statements and points here where they change. (PR #224 adds §59C and §59D after §59B; this section is numbered §59E so the two do not collide.)

### The problem, and the owner's decision

- **Today:** a Loan interest split that the user classifies `CAPITALIZED` (for example Bauzeitzinsen as Herstellungskosten) is attributed to each PropertyReference P of its Loan's allocation set by §58D and placed by §58C in P's `capitalized` with P's part. §59B's reader `capitalizedSources` selects the splits of the PropertyReference only (`s.property_reference_id = P`, `infrastructure/postgres/tax-year-reads.ts`), and a split with a `loanId` never has a PropertyReference (0027's `CHECK (loan_id IS NULL OR property_reference_id IS NULL)`). So no AfA basis takes it, and the item carries the open flag `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` (`tax-year-loan-interest.ts`, `deriveLoanItem`), which keeps the year from being `final`.
- **The owner's decision (2026-11-01, fourth set):** the flag stays open until these amounts **provably enter the AfA basis correctly and exactly once**, or until their classification is corrected so they are no longer `CAPITALIZED`. User text: „Aktivierte Darlehenszinsen sind noch nicht in der AfA-Bemessungsgrundlage berücksichtigt.“ Removing the flag alone would hide a gap in the calculation.
- **The tax review, question 23** ("Nur unter folgenden Voraussetzungen"; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): Bauzeitzinsen are either vorab entstandene Werbungskosten (case A) or, under § 255 Abs. 3 S. 2 HGB (BFH IX R 2/12), Herstellungskosten (case B). There is **no free choice** to move deductible interest into the AfA. Interest that is lawfully capitalised as building cost enters the **building's** basis, and the share on land **never** does. The report asks for Bauzeitzinsen as a cost category of their own, for capitalisation only **after the conditions are checked**, and for the treatment of the earlier years to be documented.
- **What DE does today against question 23:** `CAPITALIZED` on interest is a free classification. §56 accepts every treatment on every category except the hard rules (`LOAN_PRINCIPAL` never `DEDUCTIBLE`, `ACQUISITION` never `CAPITALIZED`), nothing checks the conditions, there is no category of their own and no separation of building and land (the report's "Stand in DE": teilweise). **This applies to interest booked on a PropertyReference as well:** such a split classified `CAPITALIZED` enters §59B's basis today without any check (open question 3).

So VC-X-36 has two parts: (1) a capitalised Loan interest item enters P's building basis with P's part, exactly once; (2) only interest that meets question 23's conditions is a capitalised source at all.

### What becomes a capitalised source

A split S is a **capitalised interest source of P** (a §59B source of P, `kind` `CAPITALIZED_ITEM` on P's building) exactly when all of these hold, in the snapshot of the read:

1. **It counts** (`countingSplits`, §55: `CONFIRMED` or `RECONCILED`, not a reversal), and its **current classification** has `treatment` `CAPITALIZED` with `origin` `CLASSIFICATION` (§59B: a default never moves the basis; no registered default gives `CAPITALIZED`).
2. **It is interest** (below, "Which splits are interest"), and that classification names a **`VALID` construction-period interest record** (below) whose conditions hold: `advanceExpenseDeductible` is `false`, its `reviewState` is `CONFIRMED` or `ADVISOR_CONFIRMED`, it names P, and it names S's Loan (for a split with a `loanId`).
3. **It reaches P:**
   - **a split with a `loanId`:** §58D's case for P is `ATTRIBUTED` (`loanInterestOf`: the set covering S's booking date is usable and has an entry for P). The source's amount is **P's part** of S (`distribute` over the whole set, §41.6), never the split's whole amount. `ELSEWHERE` and `NOT_ATTRIBUTED` give no source of P (not attributed interest has no part to capitalise; it stays in `notAttributed` with `LOAN_INTEREST_NOT_ATTRIBUTED`, §58D);
   - **a split of the PropertyReference** (`s.property_reference_id = P`, no `loanId`): as §59B reads it today, the whole `lineAmount`, now with conditions 1 and 2.
4. **It is not linked to a separate asset.** A Loan split cannot be: `depreciation_asset_item_guard` (0051) refuses an item that is not on the asset's PropertyReference, and §59B's step 4 answers `422 ITEM_NOT_OF_PROPERTY` with `propertyReferenceId: null` ("As implemented (VC-8-03)" 17). This stays so: Bauzeitzinsen are Herstellungskosten of the building (question 23), never of a movable asset.

**Exactly once, by construction:**

- **Never through both reads.** The PropertyReference's own splits (`s.property_reference_id = P`) and the Loan's splits (`s.loan_id IS NOT NULL`) are disjoint by 0027's `CHECK`, so no split can come through both. The adapter reads them with two disjoint predicates and asserts the disjointness (a duplicate `componentId` in one asset's input is an internal error, never a second component).
- **One part per P.** At most one set covers a booking date (`setOn`, §41.3), and a set has at most one entry per PropertyReference (0026's unique `(set_id, property_reference_id)`), so S has at most one part for P, and P's building at most one component for S.
- **The parts sum to the split.** Over all PropertyReferences of the covering set, the parts sum exactly to S's signed amount (§58D "The arithmetic", step 5). Each part goes to the building of its own PropertyReference only, so S's capitalised amount over all buildings is S once, or less where a P's part is not a source (a record not naming P, no `ACTIVE` building), never more.
- **One function for the view and the basis.** The part comes from the same `loanInterestOf` and `distribute` as the view's item, and the owners' parts from the same `participantsOn` and `shareOut` on the booking date (§58C, §59B "One function computes both"). So the component's basis equals the item's `lineAmount` in P's `capitalized`, at both levels, to the cent. Should §58D's attribution change (VC-X-40: interest by periods of use instead of the booking date's set), §59E takes P's part from the changed function unchanged; it never computes a part of its own.

**The component** is §59B's, with these values:

- `componentId` `TRANSACTION_SPLIT:{splitId}`, as for every split. The same split has a component on P1's and on P2's building, each with its own part; a `componentId` is unique within an asset, which is all §59B and §60 require.
- `source` gains, additively, `loan: { loanId, allocationSetId, share, propertyPart } | null` (`null` for a PropertyReference's split; the values of the view's `Item.loanAllocation`) and `constructionPeriodInterestId`. `taxCategory` is the classification's.
- **The basis** is P's signed part (an `OUTFLOW` positive; a negative part only for an `INFLOW`, which 0027 does not allow for a counting Loan split, §58D open question 7).
- **The date** is S's **booking date**, as for every split in §59B. So the start is §59B's: `START_OF_YEAR` of the booking date's year, never before the owner's start, flagged `SUBSEQUENT_COST_START_TO_VERIFY` while unverified; the rate and the end are the building's (B11; the pool of the ownership tenure). `LOAN_INTEREST` is a recurring category of `DE_CASH_TIMING@1`, so interest due on 31 December and paid in January has its tax year in the old year and its start in the new one: the component carries `CAPITALIZED_YEAR_DIFFERS` (open), as §59B has it.
- **VC-X-38 (`performedOn`) is separate.** It moves the date of capitalised **work** to the date of performance. Interest has no performance; its economic period is its interest period (VC-X-40). This section keeps the booking date and does not anticipate either item (open question 6).

### Which splits are interest

Question 23's conditions apply to a split that is interest, whatever line the user puts it on (so the conditions cannot be avoided by classifying interest as `MAINTENANCE`):

- every split with a `loanId` whose category is `LOAN_INTEREST` (a Loan's principal reaches no view and no basis, §58D);
- every split of a PropertyReference whose **financial category code** is `LOAN_INTEREST`;
- every split whose classification names the `taxCategory` `LOAN_INTEREST` or `FINANCING_COSTS`.

The list is a parameter of the new rule (below), not a constant.

### Bauzeitzinsen: a category of their own, and the conditions (question 23)

**The record** (`ConstructionPeriodInterest`, Taxation's, stored; data-model with the implementation). One record states, once, the facts for the interest of one financing of one Herstellung measure; the monthly interest splits name it. Fields:

- `loanId` (optional): the Loan whose interest it covers. Required for interest booked against a Loan; `null` for interest booked on a PropertyReference (a loan DE does not model).
- `propertyReferenceIds` (1–50): the PropertyReferences whose building is being produced or extended by the measure. A Loan split's part for a PropertyReference that is not named is not a source of it (the Loan's set may name properties the measure does not concern).
- `measure` (1–200): what is being built, e.g. "Dachgeschossausbau, zwei neue Wohnungen (synthetisch)".
- `herstellungFrom` (required) and `herstellungUntil` (optional while the measure runs): the Herstellung period. A source whose booking date lies outside it carries the open item flag `CONSTRUCTION_PERIOD_DATE_OUTSIDE` (`details: { bookingDate, herstellungFrom, herstellungUntil }`). It is not refused: the last payment after completion may cover interest of the period, and DE has no interest periods until VC-X-40.
- `useIntent` (1–1000): the intended use at the time the interest arose, which decides case A or B.
- `advanceExpenseDeductible` (required boolean): whether the interest is deductible as vorab entstandene Werbungskosten (case A). **`true` makes `CAPITALIZED` impossible** (below): there is no free choice to move deductible interest into the AfA. The record may still exist with `true`, to name Bauzeitzinsen that are deducted (the category of their own also in case A).
- `buildingFundsShare` (required, a fraction `n/d`, 0 < share ≤ 1, denominator ≤ 10,000): the share of the Loan's funds used for the building's Herstellung, by the actual use of the funds (question 21). Interest on funds used for land (or for anything else) is never Herstellungskosten of the building (below, "Land").
- `earlierYearsTreatment` (1–2000, required): how the interest of this measure was treated in the years already filed (e.g. "2025: als Werbungskosten abgezogen, Bescheid bestandskräftig"), as question 23 requires before a capitalisation.
- `sourceReferences` (1–20, required: the evidence, e.g. the loan contract, the building contract, the planning permission), `notes`.
- `reviewState` (`UNREVIEWED`, `CONFIRMED`, `ADVISOR_CONFIRMED`, `NEEDS_REVIEW`; as §59's asset), `advisorPartyId`, `status` (`VALID`, `VOID`), `voidedAt`, `voidReason`, `createdAt`, `version`.

**Routes** (Taxation; Realm-scoped, `Idempotency-Key` on create, `If-Match` on the others, AuditRecords `CREATED`, `AMENDED`, `CONFIRMED`, `VOIDED`):

```text
POST /api/v1/construction-period-interest                         (create)
GET  /api/v1/construction-period-interest/{id}                    (read, with the classifications naming it)
GET  /api/v1/construction-period-interest?loanId=&propertyReferenceId=   (list)
POST /api/v1/construction-period-interest/{id}/amend              (facts; resets reviewState to UNREVIEWED, as §59)
POST /api/v1/construction-period-interest/{id}/confirm            (CONFIRMED, or ADVISOR_CONFIRMED with advisorPartyId)
POST /api/v1/construction-period-interest/{id}/void
```

A changed fact is never carried under an old confirmation (§59): an amend of `advanceExpenseDeductible`, `buildingFundsShare`, the period or the PropertyReferences resets the review state, and the sources stop being sources until the record is confirmed again.

**The classification** (§56) gains `constructionPeriodInterestId` (nullable; like `anschaffungsnaheAcquisitionId`, §58B), stored on `tax_classification`, allowed with `CAPITALIZED` and `DEDUCTIBLE`. **Order of checks on create**, after `422 TREATMENT_NOT_ALLOWED` and before `supersedes`:

1. `treatment` `CAPITALIZED` on an interest split without `constructionPeriodInterestId` → **`422 TREATMENT_NOT_ALLOWED`** with `details.reason = "CONSTRUCTION_PERIOD_INTEREST_REQUIRED"`. Interest is capitalised only as Bauzeitzinsen with their facts recorded.
2. The record unknown or of another Realm → `404`; `VOID` → `409 CONFLICT` `reason = "CONSTRUCTION_PERIOD_INTEREST_VOID"`.
3. The record does not match the split: another Loan, or for a PropertyReference's split a record that does not name its PropertyReference → `409 CONFLICT` `reason = "CONSTRUCTION_PERIOD_INTEREST_MISMATCH"` with `details: { loanId, propertyReferenceId, recordLoanId, recordPropertyReferenceIds }`.
4. `CAPITALIZED` with a record saying `advanceExpenseDeductible: true` → `409 CONFLICT` `reason = "CONSTRUCTION_PERIOD_INTEREST_DEDUCTIBLE"` (case A: no free choice).
5. `constructionPeriodInterestId` on a split that is not interest, or with a treatment other than `CAPITALIZED` or `DEDUCTIBLE` → `400` `NOT_ALLOWED`.

The record's `reviewState` is **not** a condition of the create (the user may classify before the advisor confirms the facts, as a `NEEDS_REVIEW` item may be linked in §59B); it is a condition of being a source. The existing classifications of `CAPITALIZED` interest (stored before 0055, without a record) are not changed (classifications are never edited, §57); they are simply no source (below), and the user supersedes them.

**The new rule `DE_CONSTRUCTION_PERIOD_INTEREST@1`** (Taxation, `domains/taxation/rules/`, registered in `TAX_RULES`; the classification's `treatmentRule`, as `DE_WEG_SPENDING@1` is for WEG sources, so the start check resolves it):

| Parameter | Value |
|---|---|
| `interestCategoryCodes` | `["LOAN_INTEREST"]` |
| `interestTaxCategories` | `["LOAN_INTEREST", "FINANCING_COSTS"]` |
| `capitalizedRequiresRecord` | `true` |
| `recordReviewStates` | `["CONFIRMED", "ADVISOR_CONFIRMED"]` |
| `deductibleBlocksCapitalization` | `true` |
| `legalBasis` | § 255 Abs. 3 S. 2 HGB; § 9 Abs. 1 S. 3 Nr. 1 EStG; BFH IX R 2/12 |
| `source` | `docs/germany/pruefbericht-2026-11-01.md`, question 23 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01) |

`effectiveFrom` `2000-01-01`, as `DE_CATEGORY_DEFAULTS@1`, so it applies to every year DE classifies. **`DE_CATEGORY_DEFAULTS@1` is not changed** (frozen since #159): the category of their own is the record and the classification's link to it, not a new `taxCategory` (open question 1). The view and the schedule show it: the item's and the component's `source.constructionPeriodInterestId`, and the label "Bauzeitzinsen" in the UI's translation.

**A source with mixed treatment:** when the interest splits naming one record are classified partly `DEDUCTIBLE` and partly `CAPITALIZED` (one measure, two treatments), each such item carries the open flag `CONSTRUCTION_PERIOD_TREATMENT_MIXED` with `details: { constructionPeriodInterestId, deductibleSplitIds, capitalizedSplitIds }`. The figures are computed as classified; the year is not final until the advisor confirms the record (`ADVISOR_CONFIRMED` makes the flag informative) or the classifications agree (open question 8).

### Land: never in the building's basis

- **Structurally:** DE depreciates no land. A capitalised source is a component of P's **building** asset (or of a separate asset, which a Loan split can never be); there is no asset it could reach on land.
- **By the amount:** the interest on funds used for land (the land's purchase, or anything other than the Herstellung) is not Bauzeitzinsen. With `buildingFundsShare` below `1/1`, a `CAPITALIZED` interest split is a source only if its amount does not exceed `buildingFundsShare` × the sum of the `LOAN_INTEREST` splits of its Loan in its Transaction (for a PropertyReference's split: of its Transaction's interest splits); else it is no source, with the reason `LAND_SHARE_NOT_SEPARATED`. The user separates the land share **in the cash**: the interest of the debit as two `LOAN_INTEREST` splits with the same `loanId` (§41.5 does not refuse two; **confirmed by VC-X-37's carried test** `loan-payment-repository.test.ts`: two `LOAN_INTEREST` splits with the same `loanId` in one Transaction are stored, confirmed and both count — 0027 has no unique key on Transaction, Loan and category), one `CAPITALIZED` naming the record, the other `DEDUCTIBLE` (financing costs of the land are Werbungskosten, question 24). A confirmed Transaction is changed only through the correction chain (VC-1-11, ADR-037).
- **Why not the purchase's land/building allocation** (§27.3): it divides a purchase price, not the use of a Loan's funds for a later measure, and land is not produced, so it has no Herstellungskosten to which interest could belong. The allocation ratio is therefore not used (open question 4 has it as the alternative).
- **A self-built building (Neubau)** is not computed by DE (phase-8-plan P8-D13: its start at completion, B6). Its Bauzeitzinsen have no building component to enter: the item keeps `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` with the reason `NO_COMPONENT`, for good until a self-built building is modelled (open question 7). §59E's scope is interest on a Herstellung measure of an existing building DE depreciates (an Ausbau or an Erweiterung, §59B's later Herstellungskosten). Interest is never part of the anschaffungsnahe 15 % check (§58B reads `MAINTENANCE` and `WEG_SPENDING` only).

### The flag's lifecycle

`LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` (open, item flag, both levels, unchanged code and level) is decided per attributed `CAPITALIZED` Loan item of P's view:

- **Dropped** only when the item **provably entered P's basis exactly once**: the view's AfA block (`componentOfItem`, VC-8-05) finds the component `TRANSACTION_SPLIT:{splitId}` on P's `ACTIVE` **building** asset, and that component's basis equals the item's `lineAmount` (P's part) at the property level and each owner's part at the owner level. Both are read in the view's one snapshot. The component's own reasons and flags (`ITEM_CLASSIFICATION_NEEDS_REVIEW`, `SUBSEQUENT_COST_START_TO_VERIFY`, `CAPITALIZED_YEAR_DIFFERS`, …) hold the year open by themselves, as for every capitalised item.
- **Kept**, with `details` gaining `reason` (additively; `loanId`, `allocationSetId` unchanged), when it did not:
  - `CONSTRUCTION_PERIOD_INTEREST_MISSING`: the classification names no record (every classification stored before 0055);
  - `RECORD_VOID`, `RECORD_NOT_CONFIRMED`, `RECORD_DEDUCTIBLE` (amended to case A after the classification), `PROPERTY_NOT_NAMED`, `LAND_SHARE_NOT_SEPARATED`: a condition of "What becomes a capitalised source" fails;
  - `NO_COMPONENT`: a source, but no component on an `ACTIVE` building (no building asset: the view's `NO_ASSET` gap as well; a self-built building);
  - `BASIS_MISMATCH` (defensive): a component exists but its basis differs from P's part. Never expected; a test constructs it, and it is logged as an internal inconsistency.
  - `SEVERAL_ALLOCATION_SETS` (**since VC-X-40**, §58L open question 9; Entscheidung des Projektinhabers, 2026-11-04, L9): a Loan item whose interest period spans more than one allocation set; a recorded component holds one set (0055, unchanged), so it is no source and enters no basis (checked after the record's reasons).
- **Gone with the classification:** a new classification that is not `CAPITALIZED` (for example `DEDUCTIBLE` naming the record: case A) moves the item out of `capitalized`, and the flag is not raised (§58D, unchanged).
- **Never dropped by** confirming the classification, confirming the Loan's set, displaying the item, or the record alone without a component.
- **Interest of a PropertyReference** (`CAPITALIZED`, no `loanId`) that fails the conditions is no longer a source either (open question 3). It carries the new open item flag **`INTEREST_CAPITALIZED_CONDITIONS_MISSING`** with `details: { reason }` (the reasons above except `NO_COMPONENT` and `BASIS_MISMATCH`, which §59B's `NO_ASSET` covers for such an item). User text proposal: „Aktivierte Zinsen erfüllen die Voraussetzungen für Bauzeitzinsen noch nicht und sind nicht in der AfA-Bemessungsgrundlage berücksichtigt.“
- **The review table** (§58C) lists `INTEREST_CAPITALIZED_CONDITIONS_MISSING` and `CONSTRUCTION_PERIOD_DATE_OUTSIDE`, `CONSTRUCTION_PERIOD_TREATMENT_MIXED` at level open. `OPEN_ITEM_FLAGS` (`tax-year-review.ts`) gains them.

### Recorded versions and fingerprints (§60)

- **The stored item component** (`depreciation_schedule_version_component`, 0052) gains `loanId`, `allocationSetId`, P's share (`share_numerator`, `share_denominator`) and `constructionPeriodInterestId`, all nullable; `lineAmount` is P's part.
- **The input fingerprint** includes, for a Loan component only, the keys `loan: { loanId, allocationSetId, share }` and `constructionPeriodInterestId`; for every other component the canonical JSON is unchanged (no key, not `null`), so **no existing fingerprint changes** and `calculationVersion` is not raised. A recorded version without interest sources stays `UNCHANGED`.
- **What counts as a change** (§60's list) gains: a Loan interest source added or removed (a record confirmed, voided, amended; a classification superseded), a set appended or voided that changes the covering set or P's share of a split already capitalised (§58D open question 3, §58E open question 4), and a changed P's part. Each changes `inputFingerprint` of the years from the component's first month on, and the comparison names the component (`ADDED`, `REMOVED`, `INPUTS_CHANGED`).
- **Effect in production: none today.** Recording is disabled (`DEPRECIATION_RECORDING_ENABLED`, §60 "The recording switch"); no productive version exists. Before the first enablement, the treatment of earlier interest is part of the answers worked in.
- **Frozen rules (§60 open question 11):** `DE_AFA_BUILDING_LINEAR@1`, `@2` and `DE_AFA_MOVABLE_LINEAR@1` are not changed: a Loan source uses their existing parameters (`basis.capitalizedItemReviewStates`, `capitalizedItemAmount`, `subsequentCostStart`, `subsequentCostEnd`). `frozen-rules.test.ts` keeps its literals. `DE_CONSTRUCTION_PERIOD_INTEREST@1` is new and is pinned there once merged (it is a classification's `treatmentRule`, so a later change is `@2`).

### The code that changes

- **`domains/taxation/`:** `capitalized-items.ts`: `CapitalizedSourceInput` gains `loan: { loanId, set, propertyCents } | null` and `constructionPeriod: ConstructionPeriodInterestView | null`; `capitalizedItemsOf` checks the conditions (a pure `sourceConditionOf`, returning the source or the reason), takes P's part as `lineCents` for a Loan split, and returns the reasons of the items that are not sources. `tax-year-loan-interest.ts`: `deriveLoanItem` no longer raises the flag by placement alone; `buildTaxYearView` raises or drops it after the AfA block is merged (`componentOfItem`), with the reason. New `construction-period-interest.ts` (the record, its plans, its checks), `rules/de-construction-period-interest.ts`; `classification-checks.ts` (the five checks); `tax-year-review.ts` (`OPEN_ITEM_FLAGS`).
- **`domains/depreciation/`:** `capitalized-item.ts`: `CapitalizedItem` gains `loan` and `constructionPeriodInterestId` (plain data, no Taxation type); `fingerprint.ts` (the Loan keys); the version's component rows.
- **`infrastructure/postgres/`:** `tax-year-reads.ts`: `capitalizedSources` gains a second, disjoint query: the counting `LOAN_INTEREST` splits with a `loanId` of a Loan whose `VALID` sets name P, with a current `CAPITALIZED` classification, over all years (`transaction_split_loan_idx`, `loan_allocation_property_reference_idx`, `tax_classification_current`), their Loans' sets (`setsOfLoans`, `withValidUntil`) and the records they name, all in the caller's transaction. `capitalized-items.ts` maps the new fields. New repository for the record; `tax-classification-repository.ts` (the link and its checks, locking record before classification, after Transaction).
- **`application/`, `api/`:** the record's use cases and routes; `constructionPeriodInterestId` on §56's body and DTO; `error-answers.ts` (the new reasons).
- **No change:** `domains/financing/` (Taxation reads `setOn`, `distribute`, `sumsToOne` as in §58D), `schedule.ts` and `schedule-items.ts` (a Loan source is a `CapitalizedItem` like any other), the frozen AfA rules.

### In the database (migration 0055)

- `construction_period_interest` (`id`, `mre_realm_id`, `loan_id` nullable with composite FK `(loan_id, mre_realm_id)` to `loan`, the fields above, `building_funds_share_numerator`/`_denominator` with `CHECK (0 < n ≤ d ≤ 10000)`, text-length CHECKs, `status`, `review_state`, `version`, timestamps; `UNIQUE (id, mre_realm_id)`), and `construction_period_interest_property` (`(record_id, property_reference_id)` primary key, composite FKs with the Realm). A frozen-on-void trigger, as `depreciation_asset_frozen`.
- `tax_classification.construction_period_interest_id` (nullable, composite FK `(construction_period_interest_id, mre_realm_id)`), `CHECK (construction_period_interest_id IS NULL OR treatment IN ('CAPITALIZED', 'DEDUCTIBLE'))`; the classification's frozen trigger covers the column.
- `depreciation_schedule_version_component` (0052) gains the nullable `loan_id`, `allocation_set_id`, `share_numerator`, `share_denominator`, `construction_period_interest_id`, with a CHECK that they are all null or `loan_id`, the set and the share all set.
- `down` refuses up front (SQLSTATE `23514`) while a record or a classification naming one exists, as 0051.

### ACC7, ACC8 and the invariant suite

- **ACC7** (`phase-7-acceptance.e2e.test.ts`): unchanged. Its Loan debit is `DEDUCTIBLE`; none of its splits is `CAPITALIZED` interest.
- **ACC8** (`phase-8-acceptance.e2e.test.ts`): unchanged in figures. Its capitalised sources are a repair and a Sonderumlage use, not interest. The new end-to-end test builds on its support module (`phase-8-acceptance.test-support.ts`) instead of extending it, so ACC8's recorded versions and its final 2026 stay as they are.
- **Invariant suite** (with the implementation): §50 gains the rows "a capitalised Loan interest source enters P's building basis with P's part, exactly once", "interest is capitalised only with a confirmed construction-period record (question 23)", "never land"; §44/§47 the row "`LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` dropped only with the component on P's building whose basis equals P's part"; §41 the new refusals; §46 the Loan keys of the fingerprint.

### Tests the implementation must have

- **Taxation, pure (`capitalized-items.test.ts`, `tax-year-loan-interest.test.ts`, new `construction-period-interest.test.ts`):**
  - **the example** below, literally: P1's and P2's sources and parts, the owners' parts, the components' bases equal to the view's `lineAmount` at both levels;
  - each condition alone fails the source with its reason (no record, `VOID`, `UNREVIEWED`, `NEEDS_REVIEW`, `advanceExpenseDeductible: true`, P not named, the land share exceeded, origin `DEFAULT` with a test registry giving `CAPITALIZED`), and `CONFIRMED` and `ADVISOR_CONFIRMED` both make it one;
  - `NOT_ATTRIBUTED` and `ELSEWHERE` give no source; a set from a later `validFrom` leaves the source's part unchanged;
  - `CONSTRUCTION_PERIOD_DATE_OUTSIDE` on the day before `herstellungFrom` and after `herstellungUntil`, not on the two edges; `CONSTRUCTION_PERIOD_TREATMENT_MIXED` open, informative under `ADVISOR_CONFIRMED`;
  - a **property test** over random sets (1–50 entries), random amounts and Ownerships: for each split, the sum over all the set's PropertyReferences of the sources' bases is the split's amount when every P is named and has a building, and never more otherwise.
- **The owner's counter-checks** (each in the pure view test and end to end):
  - **only a `CAPITALIZED` Loan interest ⇒ `final: false`**, isolated: a year that is `final: true` with `review.open: []` (the clean fixture of `tax-year-depreciation.test.ts`; end to end, a 2026 brought to `final` as ACC8 brings its 2026, with a version recorded through 2026 and the Loan item's tax year 2026), plus one attributed `CAPITALIZED` Loan item that is no source (a record `UNREVIEWED`): `review.open` is exactly `[LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS]` with `reason: "RECORD_NOT_CONFIRMED"`, and `final` is false at both levels. Pure: the same item as a source with its component (basis = P's part, no flags) makes `review.open` `[]` and `final` true again. End to end, after the record is confirmed, the flag is gone and the year is held open only by the component's own flags (`SUBSEQUENT_COST_START_TO_VERIFY`, `DEPRECIATION_CHANGED_SINCE_RECORDED`), which the test names;
  - **exactly once per P's part, never twice:** a split of one Loan with a set P1 `"3/5"`, P2 `"2/5"`: P1's building has exactly one component for it with P1's part, P2's one with P2's part, and their sum is the split; a PropertyReference split and a Loan split on one Transaction each appear once; the adapter fed a split through both predicates (a constructed row breaking 0027) throws instead of returning two components; a classification superseded twice still gives one component.
- **Refusals (`classification-checks.test.ts`, `tax-classification-repository.test.ts`, `api/tax-classifications.test.ts`):** the five checks in their order, each refused body leaving cash, classification and record unchanged (row and version); `MAINTENANCE` on an interest split classified `CAPITALIZED` without a record refused too; the existing classification without a record stays readable and flagged.
- **Repository (`capitalized-items-repository.test.ts`, PostgreSQL):** the two predicates disjoint; one snapshot (a set appended, a record confirmed between two statements is not seen; reading them in their own transaction turns it red); the plans of the new query; Realm isolation of record, set and split; "no cash mutated".
- **§60 (`depreciation-schedule-version-repository.test.ts`, `fingerprint.test.ts`):** a version without interest sources keeps its fingerprints byte for byte; a Loan source added, its set's share changed by a backdated set, its record voided each turn the year `CHANGED_SINCE_RECORDED` naming the component; the stored Loan columns reproduce the figures.
- **Migration 0055:** the CHECKs, FKs, the frozen triggers, `down` refusing with rows.
- **End to end (`loan-interest-capitalized.e2e.test.ts`, new):** the example through the HTTP API, both PropertyReferences, both levels, from the classification refused without a record to the source with its component, the flag's reasons on the way, and the two counter-checks above.

### Counter-checks and mutations

**Mutations** that must turn the tests red (each alone, the code restored):

- the Loan split's whole amount used as the basis instead of P's part;
- the `s.property_reference_id = P` predicate widened to `OR s.loan_id IN (…)` without the separate query's attribution (both reads see the split);
- the source taken for `ELSEWHERE` or `NOT_ATTRIBUTED` splits, or by the latest set instead of the booking date's;
- the record's `reviewState`, `status`, `advanceExpenseDeductible`, its PropertyReferences or the land-share check ignored;
- the `CONSTRUCTION_PERIOD_INTEREST_REQUIRED` refusal dropped, or applied by the classification's `taxCategory` only (interest classified `MAINTENANCE` slips through);
- `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` dropped whenever the item is a source (without the component check), dropped on a separate asset's component, kept although the component exists, or made informative;
- the owners' parts of the component taken from the split instead of P's part, or on the tax year's dates instead of the booking date;
- the Loan keys written into every component's canonical JSON (an existing version's fingerprint changes), or left out of the Loan component's (a backdated set goes unnoticed);
- the component's date taken as the tax year (the 10-day case) instead of the booking date.

### Example (synthetic)

ACC8's building on P1 (owners A `"3/5"`, B `"2/5"` from 2026-07-01, band B, 2 %), and a second PropertyReference P2 (owner C `"1/1"`, band B). A Loan L finances a Dachgeschossausbau of both, set S `MANUAL` from 2028-01-01: P1 `"3/5"`, P2 `"2/5"`. A record R names L, P1 and P2, `herstellungFrom` 2028-01-15, `herstellungUntil` 2028-10-31, `advanceExpenseDeductible: false`, `buildingFundsShare` `"1/1"`, `CONFIRMED`. Two confirmed interest splits with `loanId` L, classified `CAPITALIZED` naming R:

| Booking date | Interest | P1 | P2 | P1: A / B | P1's component 2028 (2 %, `START_OF_YEAR`) | P2's (C) |
|---|---|---|---|---|---|---|
| 2028-03-31 | 500.00 | 300.00 | 200.00 | 180.00 / 120.00 | 6.00 (A 3.60, B 2.40) | 4.00 |
| 2028-06-30 | 450.01 | 270.01 | 180.00 | 162.01 / 108.00 | 5.40 (A 3.24, B 2.16) | 3.60 |

- **The odd cent:** 45,001 × 3/5 = 27,000.6 → P1 270.01, P2 180.00 (§58D's example); P1's 27,001 over A and B: 16,200.6 and 10,800.4 → A 162.01, B 108.00.
- **P1, 2028:** bases 570.01 (A 342.01, B 228.00); AfA 6.00 + 5.40 = **11.40** (A 6.84, B 4.56; 270.01 × 2 % = 5.4002 rounds to 5.40). **P2, 2028:** basis 380.00, AfA **7.60**. Over both buildings 570.01 + 380.00 = 950.01 = the two splits, once.
- **The flags:** both items in P1's and P2's `capitalized` of 2028 without `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`; each component carries `SUBSEQUENT_COST_START_TO_VERIFY`, so 2028 is still not final, by that flag.
- **Variants:** R `UNREVIEWED`: no component, both items flagged with `RECORD_NOT_CONFIRMED`, the AfA without them (P1 2028: 0.00 from the interest). R naming P1 only: P1 as above; P2's items flagged `PROPERTY_NOT_NAMED`, P2's AfA without them. A third split booked 2029-01-03, due 2028-12-31: tax year 2028 (10-day rule), its component starts 2029-01 with `CAPITALIZED_YEAR_DIFFERS`.

### Open questions for the owner

1. **A category of their own: a record and a link, or a new `taxCategory`?** **Proposal:** the record (`ConstructionPeriodInterest`) and the classification's `constructionPeriodInterestId`, with `taxCategory` staying `LOAN_INTEREST`; a new rule `DE_CONSTRUCTION_PERIOD_INTEREST@1` holds the conditions. It applies to every year without touching the frozen `DE_CATEGORY_DEFAULTS@1`, and states the facts once per measure. **Alternative:** a `taxCategory` `CONSTRUCTION_PERIOD_INTEREST` (a line of its own in the view) through `DE_CATEGORY_DEFAULTS@2`, which needs `@1` closed by `effectiveTo` and so is unavailable for years before `@2`'s start, plus the record for the facts anyway. **Decided by the owner on 2026-11-01: the proposal.** The record and the link; `taxCategory` stays `LOAN_INTEREST`; `DE_CONSTRUCTION_PERIOD_INTEREST@1` holds the conditions.
2. **Without a record: refuse or flag?** **Proposal:** refuse new `CAPITALIZED` interest without a record (`422 … CONSTRUCTION_PERIOD_INTEREST_REQUIRED`); the classifications stored before stay readable, are no source and carry the open flag with `CONSTRUCTION_PERIOD_INTEREST_MISSING`. **Alternative:** accept and flag only (never refused), as §59B accepts a `NEEDS_REVIEW` item; simpler for the user, but it keeps "free choice" possible in the record. **Decided by the owner on 2026-11-01: the proposal.** New `CAPITALIZED` interest without a record is refused; earlier classifications are flagged (`CONSTRUCTION_PERIOD_INTEREST_MISSING`).
3. **Interest booked on a PropertyReference.** Today it enters §59B's basis when `CAPITALIZED`, without any check. **Proposal:** the same conditions; without them it leaves the basis and carries `INTEREST_CAPITALIZED_CONDITIONS_MISSING` (open). No productive version is recorded, so no filed figure moves. **Alternative:** leave it in the basis and flag it informative, which keeps today's figures but leaves question 23's "no free choice" unchecked for such interest. **Decided by the owner on 2026-11-01: the proposal.** The same conditions; without them `INTEREST_CAPITALIZED_CONDITIONS_MISSING` (open).
4. **The land share.** **Proposal:** separated in the cash by the use of funds (two splits), checked against the record's `buildingFundsShare`; land never has a component. **Alternative:** apply the purchase allocation's building ratio (§27.3, `buildingAmount / totalAllocableAmount`) to each interest source automatically, flagged for review; no cash change, but it divides a purchase price, not the use of the funds for a measure (question 21 says the use decides). **Decided by the owner on 2026-11-01: the proposal.** Separated in the cash, checked against `buildingFundsShare`.
5. **The flag without an `ACTIVE` building.** **Proposal:** it stays (`NO_COMPONENT`) beside the view's `NO_ASSET`: the amount is not in a basis, which is what the owner's decision asks to be proven. **Alternative:** drop it once the item is a source and let `NO_ASSET` alone hold the year, as for a PropertyReference's capitalised item. **Decided by the owner on 2026-11-01: the proposal.** The flag stays (`NO_COMPONENT`).
6. **The date of the source.** **Proposal:** the booking date, with §59B's `START_OF_YEAR` (and `CAPITALIZED_YEAR_DIFFERS` after the 10-day rule); VC-X-38's `performedOn` does not apply to interest, and VC-X-40's interest periods may later give the period's end. **Alternative:** the end of the interest period now (from the Loan's schedule), or `herstellungUntil` (the measure's completion) for every source of the record. **Decided by the owner on 2026-11-01: the proposal.** The booking date, with `START_OF_YEAR`.
7. **Bauzeitzinsen of a self-built building.** **Proposal:** out of scope; they keep the flag (`NO_COMPONENT`) until a self-built building with its start at completion is modelled (phase-8-plan P8-D13). **Alternative:** refuse a record whose PropertyReferences have no building asset from a purchase, so the user learns it at once. **Decided by the owner on 2026-11-01: the proposal.** Out of scope; the flag stays (`NO_COMPONENT`).
8. **Who confirms the record, and mixed treatment.** **Proposal:** the user's `CONFIRMED` (with evidence and the earlier years documented) makes the sources count; mixed `DEDUCTIBLE`/`CAPITALIZED` under one record is computed as classified and flagged `CONSTRUCTION_PERIOD_TREATMENT_MIXED` until `ADVISOR_CONFIRMED`. **Alternative:** only `ADVISOR_CONFIRMED` makes a source ("Aktivierung erst nach Prüfung" read strictly), and mixed treatment is refused. **Decided by the owner on 2026-11-01: the proposal.** The user's `CONFIRMED` makes the sources count; mixed treatment is flagged `CONSTRUCTION_PERIOD_TREATMENT_MIXED` until `ADVISOR_CONFIRMED`.
9. **Release stage (VC-X-45).** **Proposal:** capitalised interest is stage 2 (extended); a year with such a component is not recordable before stage 2 is released. **Alternative:** stage 3 (special), since it rests on a case distinction the user states. **Decided by the owner on 2026-11-01: the proposal.** Stage 2. **Refinement (A2), decided by the owner on 2026-11-01:** until §59E is implemented, a purchase with `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` is refused at every recording stage; the refusal itself is specified with VC-X-45 (backlog), not here.

### As implemented (VC-X-36)

Implemented as specified above, with these deviations and readings (the conservative one wherever the text left a choice; those needing the owner are listed in the PR as questions):

1. **Migration 0055, not 0056.** The next free number at implementation (0053 is §59C's, 0054 §59D's): Kysely's Migrator refuses a migration whose name sorts before one already applied. §58E (VC-X-28) moves to 0056; §59F's 0057 stays; §59G takes the next free number.
2. **The code.** The rule `domains/taxation/rules/de-construction-period-interest.ts` (registered in `TAXATION_RULE_VERSIONS`, pinned in `frozen-rules.test.ts`); the record, its amend plan, `isInterestSplit`, `interestReasonOf` and the record's flags in `construction-period-interest.ts`; the five checks in `construction-period-checks.ts` (called by `planClassification`); the view's flags in `tax-year-interest.ts` (`withInterestFlags`, `withLoanInterestFlags`, `inBuildingBasis`); `capitalizedSourcesOf` (`capitalized-items.ts`) returns the sources and, for the interest that is no source, the reasons. In `infrastructure/postgres/`: the record's repository (`construction-period-interest-repository.ts`), the conditions' facts in the caller's snapshot (`construction-period-reads.ts`), the second, disjoint read of the Loans' interest (`capitalized-loan-interest.ts`, called by `capitalizedSources`), the disjointness asserted in `capitalizedItemsIn` (a source read twice throws). `DE_CATEGORY_DEFAULTS@1` and the AfA rules are unchanged; recording stays disabled.
3. **`RECORD_MISMATCH`** is a defensive reason of the flags beside the listed ones: a record naming another Loan than the split's. It cannot arise (the create refuses it with `CONSTRUCTION_PERIOD_INTEREST_MISMATCH`, 0055's guard repeats it, and a record's Loan never changes), so it is tested only on the pure function.
4. **The record's Loan is never amended** (0055's frozen guard): it is the record's identity, not a fact; a wrong Loan is a void and a new record. **Every fact but `sourceReferences` and `notes` resets the review state** on an amend (also `measure`, `useIntent`, `earlierYearsTreatment`, which decide case A or B), and the advisor with it.
5. **A record is created `UNREVIEWED`**; the create body takes no review state, and `/confirm` takes `CONFIRMED` (without an advisor) or `ADVISOR_CONFIRMED` (with `advisorPartyId`, a Party of the Realm). Amend, confirm and void of a `VOID` record answer `409 CONFLICT` `CONSTRUCTION_PERIOD_INTEREST_VOID`; `If-Match` as everywhere (`412`). The read lists every classification naming the record (current and superseded, with `current`); the list is unpaged.
6. **The order of checks on create:** the five checks follow `TREATMENT_NOT_ALLOWED` directly (before §58B's election, net amount and Acquisition checks and the tax years). Check 5's treatment part, a WEG source or a deposit naming a record, and a record together with `anschaffungsnaheAcquisitionId` (one `treatmentRule`) are `400 NOT_ALLOWED` at the API with the other field errors; the "not interest" part comes from the checks in their order. A PropertyReference's split naming a record of a Loan is a `MISMATCH` (the Loan differs). A classification naming a record stores `DE_CONSTRUCTION_PERIOD_INTEREST@1` as its `treatmentRule` (0047's `tax_classification_treatment_rule` amended in 0055).
7. **The land share's sum** is the split itself plus the other splits of its Transaction with an interest category code (`interestCategoryCodes`) of the same Loan (for a PropertyReference's split: of the same PropertyReference without a Loan). A split that is interest only by its line (`interestTaxCategories`) adds only itself: the smaller sum, so a doubt refuses.
8. **`CONSTRUCTION_PERIOD_DATE_OUTSIDE`** is raised on every `CAPITALIZED` item naming a record outside its period, a source or not (the specification names the sources). **`CONSTRUCTION_PERIOD_TREATMENT_MIXED`** counts the current classifications of the counting splits naming the record, of every year; its `details` gain `recordReviewState`, which decides its level (`flagIsOpen` reads the flag's details). Both are item flags of the view only, not of the component.
9. **The basis comparison** reads P's `ACTIVE` building only (a separate asset never takes a Loan split): no component is `NO_COMPONENT`, two components or a basis or a participant's basis (owners and `NOT_OWNED`) differing from the item's is `BASIS_MISMATCH`. It compares every participant at both levels, so the flag is the same at the property and the owner level. `BASIS_MISMATCH` is shown in the flag's details; it is not logged (the view is pure, and no logger reaches it).
10. **Facts missing are never a source:** a Loan's split read without its facts, and a view read without them (a test's read), are held as without a record (`CONSTRUCTION_PERIOD_INTEREST_MISSING`); without a version of the rule on the booking date the strict policy of version 1 applies.
11. **The stored component** (0052's table) carries `loan_id`, `allocation_set_id`, P's share and `construction_period_interest_id` for a Loan component only, as the fingerprint; a PropertyReference's interest component stores no record id (its source removed or added already changes the fingerprint).
12. **Release stages (open question 9):** nothing here gates recording by stage (VC-X-45, not implemented); recording stays disabled (`DEPRECIATION_RECORDING_ENABLED`). Requirement on VC-X-45: a year with a Loan interest component is stage 2; the A2 refinement ('until §59E is implemented …') is settled by this PR.
13. **ACC7 and ACC8 are unchanged.** The end-to-end test (`loan-interest-capitalized.e2e.test.ts`) builds on ACC8's support module; its Loan's set starts 2026-07-01 (not 2028-01-01) so the same set also covers the counter-check's interest of 2026; the shares and every figure of the example are §59E's. It records P1's building through 2026 and later through 2028, so the stored Loan columns are read back (the year `UNCHANGED` and reproducible).
14. **Concurrency:** a classification's create writes the record's row first as a no-op (after the Transaction, before the classification), so it serialises with amend, confirm and void; the repository test runs both orders against a void.
15. **The plans (review on #234):** the second read of the Loans' interest uses `transaction_split_loan_idx` and, for the entries, `loan_allocation_property_reference_idx` or 0026's unique `loan_allocation_property` (whichever the planner prices lower, as §58D's plans); the conditions' reads use `tax_classification_current` (or `tax_classification_split_idx`) by split, the new partial index **`tax_classification_construction_period_current`** (`(construction_period_interest_id) WHERE construction_period_interest_id IS NOT NULL AND superseded_at IS NULL`, added to 0055 for the current classifications naming a record; `tax_classification_construction_period_idx` serves the record's read of every classification) and `transaction_split_position_key` for a Transaction's interest. `construction-period-repository.test.ts` asserts them on real statistics (3,000 classifications naming no record), with counter-checks that the plan no longer names an index dropped in a rolled-back transaction; the schema test asserts both partial indexes. The invariant suite gains the rows of "ACC7, ACC8 and the invariant suite" (§41, §44, §46, §47, §50).

### Amendment: capitalisation excluded for this portfolio (VC-X-36 follow-up, implemented: no migration)

**Status:** specified and **decided** (Entscheidung des Projektinhabers, 2026-12-21: open questions 1–3 as proposed, and the answer form corrected to `422 TREATMENT_NOT_ALLOWED`; "Decided" at the end of this amendment); **implemented** (#548, pull request 6 of the order in `owner-decisions.md` §9; "As implemented (VC-X-36 follow-up)" at the end). **Excluded for this portfolio:** what this section built stays in the code and readable, but a new capitalisation of interest is refused. No calculation changes and no rule version moves.

**The decided basis (verbatim; Entscheidung des Projektinhabers, 2026-12-18, decision file on the tax research, B5 and S-B5):** „**B5 (Frage 23):** Der Projektinhaber bestätigt am 18.12.2026: Alle Darlehen des Bestands finanzieren erworbene Bestandsobjekte ohne eigene Herstellung (keine Anbauten, Dachausbauten, größeren Umbauten). Frage 23 gilt für diesen Bestand als beantwortet: Aktivierung von Darlehenszinsen ausgeschlossen, Zinsen sind Werbungskosten, soweit die Valuta der Vermietung dient.“ and „**Entscheidung:** `CAPITALIZED` an `LOAN_INTEREST` wird in DE abgelehnt: `422 VALIDATION_ERROR`, Grund `LOAN_INTEREST_CAPITALIZATION_EXCLUDED`, deutsch „Darlehenszinsen werden in diesem Bestand nicht aktiviert (Entscheidung des Projektinhabers, 2026-12-18, zu Frage 23).“ Bestehende Klassifikationen `CAPITALIZED` an Zinsen (falls vorhanden; produktiv gibt es keine) bleiben lesbar und behalten `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS`. VC-X-36 schrumpft auf diese Sperre; Backlog-Zeile anpassen, §59E Status „ausgeschlossen für diesen Bestand“. Spec zuerst, dann Code.“

**As the code stands (main `c8688bf`):**

- `planClassification` (`domains/taxation/classification-checks.ts`) computes `isInterestSplit` (`domains/taxation/construction-period-interest.ts`; interest is a split whose financial category code is in `interestCategoryCodes` `['LOAN_INTEREST']` or whose `taxCategory` is in `interestTaxCategories` `['LOAN_INTEREST', 'FINANCING_COSTS']`, the parameters of `DE_CONSTRUCTION_PERIOD_INTEREST@1`).
- After `TREATMENT_NOT_ALLOWED`, `constructionPeriodCheck` (`construction-period-checks.ts`) refuses `CAPITALIZED` interest without a record with `422 TREATMENT_NOT_ALLOWED`, reason `CONSTRUCTION_PERIOD_INTEREST_REQUIRED`, and then checks the record (checks 2–5 above). With a `VALID` record the classification is accepted.
- The records have their own routes (`/construction-period-interest`: create, list, read, amend, confirm, void; `api/construction-period-interest.ts`).
- No existing answer is `422 VALIDATION_ERROR` with a `reason`; `VALIDATION_ERROR` is `400` with `fields` (`api/error-answers/answer.ts`). The closest form is the `422 TREATMENT_NOT_ALLOWED` above: `{ code, message, details: { categoryType, allowed, reason } }`. **Decided on 2026-12-21:** the lock uses that form (below).

**The rule (proposal):**

1. **The lock.** A create of a classification with `treatment` `CAPITALIZED` on an interest split (`isInterestSplit`, the list above, with or without a `loanId`) is refused with **`422 TREATMENT_NOT_ALLOWED`** (decided 2026-12-21, correcting the `422 VALIDATION_ERROR` of 2026-12-18; the existing form of `CONSTRUCTION_PERIOD_INTEREST_REQUIRED`), `details: { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED', categoryType, allowed }` (`allowed` without `CAPITALIZED`), `message` „Darlehenszinsen werden in diesem Bestand nicht aktiviert (Entscheidung des Projektinhabers, 2026-12-18, zu Frage 23).“ Nothing is written.
2. **Its place in the order.** Directly after `TREATMENT_NOT_ALLOWED` and before `constructionPeriodCheck`: so a named record, valid or not, does not change the answer, and `CONSTRUCTION_PERIOD_INTEREST_REQUIRED` is no longer reached for interest.
3. **Records.** A create of a construction-period interest record is refused with the same answer: **`422 TREATMENT_NOT_ALLOWED`**, `details: { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED' }` (a record has no `categoryType` and no `allowed`, so the details carry the reason alone, as the WEG refusal carries its own details beside the reason), the same German `message` as rule 1; nothing is written. Existing records stay readable and can be amended and voided; `/confirm` is refused with that same answer and leaves the record unchanged (status and `version`), so no record becomes a source's condition anew (open question 2).
4. **Existing classifications** stay readable and are read as today, with `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` and §59E's flags as this section defines them. A new classification superseding one may be `DEDUCTIBLE`, never `CAPITALIZED`. In production there are none (the owner's statement above).
5. **Where it lives.** The lock is the owner's decision for this portfolio, not a legal rule: a constant in Taxation with a comment quoting the decision, not a parameter of `DE_CONSTRUCTION_PERIOD_INTEREST@1`. The rule's pin, the AfA rules and `DE_CATEGORY_DEFAULTS@1` stay unchanged.

**Edge cases (proposal):** `DEDUCTIBLE`, `NOT_DEDUCTIBLE` and the other treatments on interest are unchanged; `CAPITALIZED` on a split that is not interest is unchanged (§59B); another Realm's split stays `404` first.

**Effect on clients and tests:** a client that sent `CAPITALIZED` on interest with a valid record now gets `422`; no other answer changes. `loan-interest-capitalized.e2e.test.ts` and the tests that create records or `CAPITALIZED` interest classifications through the API change to the refusal; the domain and read tests of existing classifications stay (they build the state past the API or in the database). Tests: `CAPITALIZED` on a Loan's interest split, on a PropertyReference's split with code `LOAN_INTEREST`, and on a split classified `FINANCING_COSTS` → each `422 TREATMENT_NOT_ALLOWED` with the reason and text, nothing written; with a `VALID` record → the same; `DEDUCTIBLE` on the same splits → accepted; a record create and a record `/confirm` → each `422 TREATMENT_NOT_ALLOWED` with `details` exactly `{ reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED' }` and the German `message`, no record written, the confirmed record unchanged; amend and void of an existing record → as before; an existing `CAPITALIZED` classification still reads with its flags. **Mutations:** drop the lock; put it after `constructionPeriodCheck` (a valid record passes); test only `taxCategory`; let record confirm pass. Each must turn a test red.

**Migration:** none (0055's guards stay; the lock is in the application, open question 3).

**Release note:** „Darlehenszinsen können in diesem Bestand nicht mehr als aktiviert (Herstellungskosten) eingeordnet werden (Entscheidung des Projektinhabers zu Frage 23).“

**Open questions (decided as proposed, below):**

1. **Which splits the lock covers.** **Proposal:** every interest split by §59E's list (`isInterestSplit`), so the lock cannot be avoided by the line (`FINANCING_COSTS`) or by booking the interest on a PropertyReference. **Alternative:** only `taxCategory` `LOAN_INTEREST`, as the decision's wording reads; then interest classified `FINANCING_COSTS` could still be capitalised with a record.
2. **The records.** **Proposal:** create and `/confirm` refused, amend, void and the reads unchanged. **Alternatives:** (a) records untouched (the classification lock alone already keeps every new interest out of the basis; a record would be a fact without use); (b) every write but void refused.
3. **The database.** **Proposal:** the lock in the application only, no migration; 0055's guard (a `CAPITALIZED` interest classification needs a record) stays. **Alternative:** a migration whose trigger refuses a new `CAPITALIZED` interest classification past the repository too; more code and a `down` for a decision that may be lifted for another portfolio.

### Decided (Entscheidung des Projektinhabers, 2026-12-21)

**The decision (verbatim; Entscheidung des Projektinhabers, 2026-12-21, on #547):** „Alle fünf wie vorgeschlagen, mit einer Korrektur an meiner eigenen Vorgabe zur Antwortform.“

„**Korrektur Antwortform (§59E, Regel 1):** Mein Text vom 18.12. sagte `422 VALIDATION_ERROR` mit Grund. Der Spec-PR stellt richtig fest, dass `VALIDATION_ERROR` in DE eine 400-Antwort mit `fields` ist und keine 422-Antwort mit `reason` existiert. Eine neue Form desselben Codes will ich nicht. Entscheidung: **`422 TREATMENT_NOT_ALLOWED`** mit `details: { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED', categoryType, allowed }` (ohne `CAPITALIZED`) und der festgelegten deutschen `message`. Das ist die bestehende Form, in der auch `CONSTRUCTION_PERIOD_INTEREST_REQUIRED` steht, und der Grund bleibt der entscheidende Code für Clients.“

„**1. Umfang der Sperre:** alle Zinsbuchungen nach `isInterestSplit` (Kategorie-Code `LOAN_INTEREST` oder Steuerkategorie `LOAN_INTEREST`/`FINANCING_COSTS`, mit oder ohne Darlehen). Keine Umgehung über die Zeile.“

„**2. Bauzeitzins-Nachweise:** Anlegen und `/confirm` abgelehnt mit derselben Antwort, Ändern, Stornieren und Lesen bleiben.“

„**3. Datenbank:** nur in der Anwendung, keine Migration. Der Guard aus 0055 bleibt. Die Entscheidung ist bestandsbezogen und kann für einen anderen Bestand aufgehoben werden, dafür gehört sie nicht in einen Trigger.“

- **The answer form:** `422 TREATMENT_NOT_ALLOWED` with `details: { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED', categoryType, allowed }` (`allowed` without `CAPITALIZED`) and the German `message` of rule 1; it replaces the `422 VALIDATION_ERROR` of 2026-12-18 („Antwortform korrigiert am 21.12.2026“, `owner-decisions.md` §9). Rule 1 and the tests above say so.
- **Question 1: as proposed.** Every interest split by `isInterestSplit`, with or without a Loan.
- **Question 2: as proposed.** Record create and `/confirm` refused with the same answer; amend, void and the reads stay.
- **Question 3: as proposed.** The application only, no migration; 0055's guard stays.

### As implemented (VC-X-36 follow-up)

Code PR #548 (step 6 of the order in `owner-decisions.md` §9). No migration (0055's guards stay); no rule version moves (`DE_CONSTRUCTION_PERIOD_INTEREST@1`, its pin and the AfA rules unchanged).

1. **The lock:** `domains/taxation/capitalization-lock.ts`, the constants `LOAN_INTEREST_CAPITALIZATION_EXCLUDED` and `LOAN_INTEREST_CAPITALIZATION_EXCLUDED_MESSAGE` with a comment quoting the decision, and `capitalizationLock`. `planClassification` calls it directly after `treatmentRefusal` and before `constructionPeriodCheck`, with the split's `isInterestSplit` (the category code or the requested line, with or without a Loan): `CAPITALIZED` on interest is a `TREATMENT_NOT_ALLOWED` refusal with the reason, the category type and the allowed treatments without `CAPITALIZED`. A named record, valid or not, no longer changes the answer, and `CONSTRUCTION_PERIOD_INTEREST_REQUIRED` is not reached for interest. A split that is not interest still takes the record checks.
2. **The answer:** `api/error-answers/taxation.ts` answers `422 TREATMENT_NOT_ALLOWED` with the German `message` and `details: { reason, categoryType, allowed }`.
3. **Records:** `createConstructionPeriodInterest` and `confirmConstructionPeriodInterest` (`application/construction-period-interest.ts`) reject with `InterestCapitalizationExcludedError` before the repository is called, answered `422 TREATMENT_NOT_ALLOWED`, `details: { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED' }`, the same message. A body error is still `400` first (the route validates before the command). An unknown or foreign id on `/confirm` gets the same `422` (nothing is read, so nothing is revealed). Amend, void, list and read are unchanged; the repository's create and confirm stay for the stored records and their tests. Because the refusal comes before the repository, a retry of a create that succeeded before the lock, with the same `Idempotency-Key`, gets this `422` instead of the stored answer. **Changed** (Entscheidung des Projektinhabers, 2026-12-21: „Die Wiederholung mit demselben Schlüssel soll die gespeicherte Antwort liefern, also die Idempotenz-Prüfung vor der Sperre stehen. Das fährt im nächsten Backend-PR mit, der diese Datei anfasst, kein eigener PR.“), **built with the code PR of VC-X-120:** with an `Idempotency-Key`, `createConstructionPeriodInterest` first looks the key up read-only (`peekCreate` of the repository, `peekIdempotencyKey`, nothing claimed). A key whose earlier create succeeded answers that stored record (`201`, `Idempotent-Replayed: true`); the same key with another payload answers `409 CONFLICT` as every create (the idempotency check before the lock, as decided); an unknown or expired key, or none, gets the lock's `422`. Nothing is written in any case. `/confirm` is unchanged (it has no key). Tests: `api/construction-period-interest.test.ts` (replay, conflict, and the lock reaching only the lookup) and `loan-interest-capitalized.e2e.test.ts` (R created before the lock with a key: the API's retry answers R, another payload `409`, a new key `422`, one record only); mutations: the lookup removed, the conflict ignored, each red.
4. **Existing classifications** are read as before (`LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` and §59E's flags); the tests build them past the repository (`stored` in `construction-period.test-support.ts`, a SQL insert in `loan-interest-capitalized.e2e.test.ts`), as stored before the lock.
5. **Tests:** `construction-period-repository.test.ts`: `CAPITALIZED` on a Loan's interest split with no record and with each kind of record (valid, unconfirmed, deductible, another Loan's, void, unknown, another Realm's), on the line `FINANCING_COSTS` or `MAINTENANCE`, and on a PropertyReference's `LOAN_INTEREST` split → each the lock, nothing written; a maintenance split naming a record still `CONSTRUCTION_PERIOD_INTEREST_MISMATCH`; `DEDUCTIBLE` accepted; the concurrency test now runs with `DEDUCTIBLE` naming the record (the record's lock order is unchanged). `api/construction-period-interest.test.ts`: the classification's answer and the record create and `/confirm` answers exactly, the repository never called. `loan-interest-capitalized.e2e.test.ts`: the create, three classification attempts and `/confirm` refused through the API with the exact answers, nothing written; R and its capitalised classifications then stored past the API, and the counter-check of 2026, the example of 2028, the variant, the amend through the API and Realm isolation as before (figures unchanged).
6. **Mutations, each turning a test red:** drop the lock; put it after `constructionPeriodCheck`; decide interest by the requested line `LOAN_INTEREST` only; let the record's `/confirm` pass.


### Amendment of 2026-12-28: the owner parts of capitalised Loan interest follow the borrowers (VC-X-148, decided, implemented: no migration)

**Status:** specified and **decided** (Entscheidung des Projektinhabers, 2026-12-28: questions 1–5 as proposed, with additions on 2, 3 and 4 and a required test of `BASIS_MISMATCH`; "Decided" at the end of this amendment). The code PR had its start go, before the go-live, after the G1 code PR (VC-X-146, #655, merged). **Implemented** (no migration; "As implemented (VC-X-148)" at the end of this amendment). It is the AfA side of VC-X-146 (`api/taxation.md` §58D, "Amendment of 2026-12-27", question 5 and "As implemented (VC-X-146)" items 6 and 9). Capitalisation of Loan interest stays **excluded for this portfolio** ("Amendment: capitalisation excluded for this portfolio" above), recording stays disabled (`DEPRECIATION_RECORDING_ENABLED`), and AfA stages 2 and 3 stay locked. None of that changes here.

**What it amends:** "What becomes a capitalised source" (the owners' parts of a Loan source) and "The flag's lifecycle" (`BASIS_MISMATCH` from a borrower difference). §58D's attribution to P (P's part of the split) and §59B's start, rate, pools, end and refunds stay unchanged, and so does the rule for `final`. The lock of 2026-12-18 stays as well, along with `DE_CONSTRUCTION_PERIOD_INTEREST@1`, `DE_AFA_BUILDING_LINEAR@1`, `@2` and `DE_AFA_MOVABLE_LINEAR@1`, and their pins.

**Unchanged guarantees:**
- **P's part:** the component's basis stays P's part, to the cent. The sum over all owners and `NOT_OWNED` stays P's part.
- **Exactly once:** the component exists exactly once.
- **Realm isolation** holds as before.
- **Other components:** an item that is not Loan interest is untouched.
- **All owners borrowers:** a Loan whose owners are all its borrowers keeps every figure and every fingerprint.

#### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-27, Abend, on #648 (`api/taxation.md` §58D, "Decided (Entscheidung des Projektinhabers, 2026-12-27, Abend)"):

„5. Aktivierte Zinsen: wie vorgeschlagen (Steuersicht folgt, AfA-Anteile bleiben, Backlog-Zeile).“

The proposal it accepts (`api/taxation.md` §58D Amendment, open question 5): „the same receivers in the tax-year view's `capitalized` item. The AfA component's owner parts (§59E, depreciation) stay as today in this step: the §59B boundary stays (owner, 2026-12-27, point 4), and the AfA stages stay locked. A backlog row is added for the AfA side, and the code PR names it under „Not in this PR“.“

Backlog row VC-X-148 (planned, Entscheidung des Projektinhabers, 2026-12-27, Abend, Punkt 1.5): „AfA side of VC-X-146: the owner parts of capitalised interest (§59E) follow the borrowers among the owners, as the tax-year view's `capitalized` item does. Not before the §59B boundary and the AfA stages allow it.“

#### As the code stands (main `357e63d`; paths relative to `services/de-backend/src/`)

1. **The source.** `infrastructure/postgres/capitalized-loan-interest.ts`, `capitalizedLoanInterestOf`, reads the counting `LOAN_INTEREST` splits with a `loanId` and a current `CAPITALIZED` classification, attributes each to P with Taxation's `loanInterestOf`, and returns `loan: { loanId, set, propertyCents }`. It reads **no borrowers**.
2. **The owners' parts.** `infrastructure/postgres/capitalized-items.ts`, `capitalizedItemsIn`, reads P's `VALID` Ownerships and calls Taxation's `capitalizedItemsOf` (`domains/taxation/capitalized-items.ts`). That function gives every source, a Loan's included, §58C's parts over the participants on the booking date (`participantsOn`, `shareOut`). So **every owner of P** on the booking date receives a part of a capitalised Loan interest component, in proportion to the Ownership share, borrower or not.
3. **The schedule.** `domains/depreciation/schedule-items.ts` takes the item's parts as they come, because the share date of a Loan source is its booking date. `itemPartsOn` (`domains/depreciation/item-shares.ts`) recomputes parts only for a §59H addition. A `NOT_OWNED` part raises the open component flag `CAPITALIZED_ITEM_NOT_OWNED`.
4. **The fingerprints.** `domains/depreciation/version-fingerprint.ts` hashes each component's `parts` (participant, share, basis). A change of the parts changes the input fingerprint of the years from the component's first month.
5. **The tax side** (VC-X-146, #655). `domains/taxation/loan-letting-end.ts`, `borrowerReceivers`, renormalises the owners' part over the owners who are among the Loan's `borrowerPartyIds`. If none of them is a borrower, the owners' part goes to `NOT_OWNED`. The view's `capitalized` item takes these receivers (`withReceivers`, `domains/taxation/tax-year-letting-end.ts`).
6. **The gap.** Where not every owner is a borrower, the view's item and the AfA component differ at the owner level. `inBuildingBasis` (`domains/taxation/tax-year-interest.ts`) then finds `BASIS_MISMATCH`, and the open `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` stands ("As implemented (VC-X-146)" item 6). The property level agrees.
7. **The §59B boundary.** Depreciation imports nothing of Taxation (`architecture.test.ts`). Items 1 and 2 already run in `infrastructure/`, where both meet. Depreciation receives the parts ready-made.
8. **In the portfolio:** no such component exists. A new capitalisation of interest is refused (`capitalization-lock.ts`), and stored `CAPITALIZED` interest classifications exist only in tests. `loan-interest-capitalized.e2e.test.ts` makes P2's owner a borrower too, so its figures did not move with VC-X-146.

#### The rule (proposal)

1. **The receivers.** The owners' parts of a capitalised Loan interest source of P are computed over the **same receivers** as the view's `capitalized` item:
   - the owners of P on the booking date who are among the Loan's `borrowerPartyIds`;
   - each with the Ownership share divided by the sum of the receivers' shares;
   - the cents by §58C's `shareOut`.
   This is exactly `borrowerReceivers`. An owner who is no borrower receives no part, not even 0.00.
2. **Where it is computed.** In `infrastructure/`:
   - `capitalizedLoanInterestOf` also reads the Loan's `borrowerPartyIds` and passes them with the source (`loan.borrowerPartyIds`);
   - `capitalizedItemsOf` applies `borrowerReceivers` to a Loan source's participants, the same function the view uses.
   Depreciation's code is unchanged and still receives the parts ready-made, so the §59B boundary holds (open question 2). **The place (decided):** the one computation stays where it is today:
   - `capitalizedSourcesOf` in `domains/taxation/capitalized-items.ts` applies `borrowerReceivers` from `domains/taxation/loan-letting-end.ts`;
   - `capitalizedItemsIn` in `infrastructure/postgres/capitalized-items.ts` calls it;
   - `capitalizedLoanInterestOf` in `infrastructure/postgres/capitalized-loan-interest.ts` reads the borrowers.

   Neither `domains/depreciation` nor `domains/taxation` imports anything of the other for it, and `architecture.test.ts` stays as it is. The code PR names these places.
3. **No borrower among the owners** on the booking date. The owners' part goes to `NOT_OWNED`, as on the tax side (VC-X-146 rule 7). The component carries `CAPITALIZED_ITEM_NOT_OWNED` (open) with the `NOT_OWNED` basis, and the year is not final (open question 3).
4. **A borrower who owns nothing of P** receives nothing here. `LOAN_BORROWER_NOT_OWNER` from VC-X-146 applies alongside, on the view's item, by its own rule (variant 1 of 2026-12-27: only for a borrower who owns none of the PropertyReferences the Loan's set names). So in rule 3's case both flags can stand: `CAPITALIZED_ITEM_NOT_OWNED` on the component and `LOAN_BORROWER_NOT_OWNER` on the item. The component gets no new flag (open question 3).
5. **The share date stays the booking date.** Today's borrowers apply to every date: there is no dated borrower history before VC-X-149, which is decided for after the go-live.
6. **The flag.** Where the view's item and the component now agree, `inBuildingBasis` finds `IN_BASIS`. `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` then falls only by §59E's existing lifecycle: the conditions, a component on an `ACTIVE` building, the same basis at both levels. `BASIS_MISMATCH` stays defensive and is never expected.
7. **Fingerprints.** A component's `parts` change where not every owner is a borrower. So its input fingerprint changes for the years from its first month, and `calculationVersion` is not raised (open question 4). A Loan whose owners are all borrowers keeps every fingerprint.
8. **No rule version moves.** No `RuleVersion` and no pinned hash change, as for VC-X-146 question 1 (open question 5).

#### Edge cases (proposal; synthetic figures)

The setting for 1–3: P has owners A 1/4, B 1/4 and C 1/2. A Loan L names P alone. Its interest split S of 1,000.00, booked on 2026-05-15, is classified `CAPITALIZED` with a `VALID`, confirmed record naming P and L, so P's part is 1,000.00.

1. **Borrowers A and B.** The receivers are A and B with 1/2 each: A 500.00, B 500.00, C receives no part. Today the parts are A 250.00, B 250.00 and C 500.00. The component's basis stays 1,000.00. The view's item and the component agree (`IN_BASIS`).
2. **Borrowers A, B and C.** The parts are A 250.00, B 250.00 and C 500.00, unchanged, and the fingerprint is unchanged.
3. **Borrower A alone.** A receives 1,000.00. B and C receive nothing.
4. **Cents.** Owners A 1/3 and B 1/3, C 1/3, borrowers A and B, P's part 100.01. A and B each get 1/2: A 50.01 and B 50.00 by largest remainder, the tie going to the larger share and then `ownerPartyId`, as §58C does. The sum is 100.01.
5. **No borrower among the owners.** The only borrower is a spouse D without an Ownership. `NOT_OWNED` receives 1,000.00, and the component carries `CAPITALIZED_ITEM_NOT_OWNED` with `notOwnedBasis` 1,000.00. The view's item carries `LOAN_BORROWER_NOT_OWNER`. The year is not final.
6. **Incomplete Ownerships.** A 1/4 and B 1/4, the rest not owned, borrower A. `NOT_OWNED` keeps 500.00 and A receives 500.00, as VC-X-146 "As implemented" item 2 reads rule 1.
7. **A Loan over P1 and P2.** Each PropertyReference's part follows the borrowers among its own owners. A borrower who owns only P2 receives nothing on P1's building.
8. **A borrower amend.** The receivers of every year move, as on the tax side (VC-X-146 question 6). A recorded version, which does not exist in production, would show the component as `INPUTS_CHANGED`.
9. **A PropertyReference's own interest split** (no `loanId`) has no borrowers and keeps its parts.

#### Effect on existing clients and tests

- **Answers:** no new field and no route. The parts of an AfA component change, at the owner level only, where not every owner is a Loan's borrower. P's figures do not change.
- **Tests:** the tests that build capitalised Loan interest with an owner who is no borrower change their owner figures explicitly, each with a comment line. The code PR names every changed figure.
  - Today no such test is known: `loan-interest-capitalized.e2e.test.ts` makes every owner a borrower.
  - The code PR checks `domains/taxation/capitalized-items.test.ts`, `domains/taxation/tax-year-interest.test.ts`, `infrastructure/postgres/capitalized-loan-interest*.test.ts`, `loan-interest-capitalized.e2e.test.ts` and ACC8 (`phase-8-acceptance`). ACC8 has no Loan with a non-borrower owner.

#### Tests the implementation needs

- **Domain** (`domains/taxation/capitalized-items.test.ts`): edge cases 1–6 and 9, to the cent, with the sum of the parts equal to P's part in every case.
- **View against component** (`domains/taxation/tax-year-interest.test.ts`): with borrowers A and B, `inBuildingBasis` is `IN_BASIS`. Without the change it would be `BASIS_MISMATCH`, which is the counter-check.
- **Postgres** (`infrastructure/postgres/`): `capitalizedLoanInterestOf` carries the Loan's borrowers, and edge case 7 against the database.
- **E2E** (`loan-interest-capitalized.e2e.test.ts`, a variant in which P2's owner is no borrower):
  - the schedule's owner level through the API;
  - the flag falling where the record and the component allow it;
  - a borrower amend moving the parts (edge case 8);
  - Realm B gets 404.
- **Fingerprint** (`domains/depreciation/version-fingerprint.test.ts`, decided on 4): parts moved by the borrowers change the input fingerprint, while `calculationVersion` stays the same value. All owners borrowers: the fingerprint is unchanged. The test touches neither the AfA stages nor `DEPRECIATION_RECORDING_ENABLED`.
- **`BASIS_MISMATCH` before and after** (decided): one Loan, two owners A and B with 1/2 each, borrower A alone, P's part 1,000.00. Before the change the view's item gives A 1,000.00 while the component gives A 500.00 and B 500.00, so `inBuildingBasis` is `BASIS_MISMATCH`. After it, both give A 1,000.00 and B nothing, equal to the cent, so the result is `IN_BASIS`. The test asserts both states: the "before" state through mutation 1 or a fixed read without borrowers.
- **Both flags** (decided on 3): edge case 5 shows `CAPITALIZED_ITEM_NOT_OWNED` on the component and `LOAN_BORROWER_NOT_OWNER` on the view's item together.

#### Mutations (each alone must turn a test red)

1. `capitalizedItemsOf` ignores the borrowers (today's parts).
2. The weights are not renormalised (a borrower receives the share times P's part).
3. No borrower among the owners gives the part to every owner instead of `NOT_OWNED`.
4. The parts are left out of the component fingerprint.
5. The borrowers are applied to a PropertyReference's own interest split as well.
6. `calculationVersion` is raised with the moved parts (decided on 4: it stays).
7. `LOAN_BORROWER_NOT_OWNER` is dropped where `CAPITALIZED_ITEM_NOT_OWNED` stands (decided on 3: both stand).

#### Migration

None. The borrowers are read from `loan` (§41.1) in the existing snapshot.

#### Release note

None for users of this portfolio, because capitalised Loan interest is refused here. For the record, in CHANGELOG under "Changed": „Aktivierte Darlehenszinsen: Die AfA-Anteile der Eigentümer folgen den Darlehensnehmern unter ihnen, wie in der Steuersicht.“

#### Open questions (decided as proposed, below)

1. **Build it now, or wait?**
   - **Proposal:** decide the spec now, and build the code PR before the go-live as a small PR without a migration. It closes the known `BASIS_MISMATCH` gap between view and AfA, and it changes no figure of the portfolio, where capitalisation is refused. The backlog row's condition „Not before the §59B boundary and the AfA stages allow it“ holds as follows:
     - the boundary is kept (rule 2: Depreciation's code is unchanged, and the parts come from `infrastructure/` as today);
     - no stage is released, because the schedule is a derived read and recording stays off.
   - **Alternative a:** leave the code until capitalisation is allowed again for some portfolio. The gap stays visible as the open `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` in tests only.
   - **Alternative b:** wait for the release of an AfA stage.
2. **Where the borrowers are applied** (the §59B boundary).
   - **Proposal:** in `infrastructure/`, with Taxation's `borrowerReceivers` in `capitalizedItemsOf`. It is one function for the view and the basis, as §59E "One function for the view and the basis" requires, and Depreciation is unchanged.
   - **Alternative:** Depreciation computes its own receivers from the borrowers passed with the source, with a copy of the method as `item-shares.ts` has for §59H. That is two implementations of one rule.
3. **No borrower among the owners, and the borrower without ownership.**
   - **Proposal:** the owners' part goes to `NOT_OWNED` with the existing `CAPITALIZED_ITEM_NOT_OWNED`, as on the tax side. No new flag on the component: the view's item carries `LOAN_BORROWER_NOT_OWNER`.
   - **Alternative:** a new component flag mirroring `LOAN_BORROWER_NOT_OWNER`. That needs a new code, an entry in the review table and its own ui-guide text.
4. **Fingerprints and recorded versions.**
   - **Proposal:** the moved parts change the input fingerprint (rule 7), and `calculationVersion` stays. No productive version exists, because recording is off.
   - **Alternative:** raise `calculationVersion`, so that every recorded version, of which there are none, would read as computed by an older calculation.
5. **Rule version.**
   - **Proposal:** none, in place, as VC-X-146 question 1. It is the attribution of an existing amount, not a parameter of an AfA rule.
   - **Alternative:** a new version of a rule that would carry the borrower rule. No AfA rule has a parameter for it today.

#### Decided (Entscheidung des Projektinhabers, 2026-12-28)

The owner's words (verbatim):

> Entscheidung des Projektinhabers, 2026-12-28, aktivierte Zinsen (Bauzeitzinsen, §59E) nach der Zurechnung von VC-X-146
>
> 1 bis 5 wie vorgeschlagen. Dazu:
> - Zu 2: Die §59B-Grenze bleibt. Die eine Rechnung liegt dort, wo sie heute liegt; weder domains/depreciation noch domains/taxation importiert dafür etwas vom jeweils anderen. Der PR nennt die Stelle.
> - Zu 3: Der Anteil geht an NOT_OWNED mit dem bestehenden Hinweis CAPITALIZED_ITEM_NOT_OWNED; der Hinweis LOAN_BORROWER_NOT_OWNER aus VC-X-146 gilt daneben nach seiner Regel (Variante 1 vom 27.12.).
> - Zu 4: Ein Test belegt, dass sich der Fingerabdruck der Eingangsdaten ändert und die Rechenversion gleich bleibt; die AfA-Stufen und DEPRECIATION_RECORDING_ENABLED bleiben unverändert.
> - BASIS_MISMATCH: Der PR zeigt im Test den Fall mit einem Darlehensnehmer von zwei Eigentümern, bei dem Steuersicht und AfA vorher auseinanderliefen und nachher zum Cent übereinstimmen.
>
> Start-Go für den Code-PR hiermit, vor dem Go-live, nach dem G1-Code-PR (VC-X-146), auf dem er aufbaut.

Per question:
1. **As proposed:** built before the go-live, after the G1 code PR (VC-X-146, merged in #655). The start go is given.
2. **As proposed:** the §59B boundary stays. The one computation stays where it is today (rule 2, "The place"), and neither `domains/depreciation` nor `domains/taxation` imports anything of the other for it. The PR names the place.
3. **As proposed:** the part goes to `NOT_OWNED` with the existing `CAPITALIZED_ITEM_NOT_OWNED`. `LOAN_BORROWER_NOT_OWNER` from VC-X-146 applies alongside by its own rule (variant 1 of 2026-12-27), as rule 4 says.
4. **As proposed:** a test shows that the input fingerprint changes while `calculationVersion` stays. The AfA stages and `DEPRECIATION_RECORDING_ENABLED` stay unchanged.
5. **As proposed:** no rule version moves.

**Added by the decision:** the test of `BASIS_MISMATCH` with one borrower of two owners, before and after ("Tests the implementation needs").

#### Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2026-12-28)

- **Place of the section:** an amendment at the end of §59E, with no section of its own; the alternative was a new §59K. It is editorial and reversible, and it touches no stored data (§33A.1). All questions of amounts and AfA above stay open for the owner (§33A.2).

#### As implemented (VC-X-148)

No migration, no rule version, no pinned hash moved; `calculationVersion` stays 1; recording (`DEPRECIATION_RECORDING_ENABLED`) and the AfA stages are untouched; Depreciation's code is unchanged and `architecture.test.ts` as it was. The rule as decided, with these notes (paths relative to `services/de-backend/src/`):

1. **The place of the calculation** (decided on 2): `capitalizedSourcesOf` in `domains/taxation/capitalized-items.ts` applies `borrowerReceivers` from `domains/taxation/loan-letting-end.ts` (an import inside Taxation) to the participants on the booking date of a Loan source, and nowhere else. `capitalizedItemsIn` in `infrastructure/postgres/capitalized-items.ts` calls it unchanged. `capitalizedLoanInterestOf` in `infrastructure/postgres/capitalized-loan-interest.ts` reads the Loans' borrowers with the existing `loanBorrowersOf` (`infrastructure/postgres/loan-review-reads.ts`) in the same snapshot and passes them as `loan.borrowerPartyIds`.
2. **`borrowerPartyIds` is optional** on `CapitalizedSourceInput.loan`. Absent, every owner receives a part, as before. The only productive producer of Loan sources, `capitalizedLoanInterestOf`, always passes it (a Loan has 1 to 20 borrowers, 0024). Absent is used only by tests, among them the "before" state of the `BASIS_MISMATCH` test.
3. **Domain tests** are in `domains/taxation/capitalized-interest.test.ts`, not `capitalized-items.test.ts`, because the Loan fixtures (`setOf`, `record`, `sourcesOf`) live there: edge cases 1–7 and 9, plus the read without borrowers, each to the cent with the sum of the parts equal to P's part. The booking date is 2028-05-15 instead of 2026-05-15, inside that file's construction-period record. Edge case 4 gives A 50.01 and B 50.00 as specified.
4. **View against component** (`domains/taxation/tax-year-interest.test.ts`): the component's owner bases are computed by `capitalizedSourcesOf` itself and put on the building's index. The view's owner level is read from the owners' and `NOT_OWNED`'s `capitalized` totals, because the view's item has no parts field. The required `BASIS_MISMATCH` test uses A and B with 1/2 each, borrower A alone, and P's part 1,000.00:
   - before (read without borrowers): view A 1,000.00, component A 500.00 and B 500.00, so `BASIS_MISMATCH`;
   - after: A 1,000.00 on both sides, so `IN_BASIS`, with no flag at either level.

   **Both flags** (decided on 3): with borrower D, who owns nothing, `NOT_OWNED` gets 1,000.00 on both sides, and the item carries `LOAN_BORROWER_NOT_OWNER` with D.
5. **Fingerprint** (`domains/depreciation/version-fingerprint.test.ts`, decided on 4): a Loan component with the parts moved (A 1/1 instead of A 3/5, B 2/5) changes the input fingerprint of 2027 onward and not of 2026. `calculationVersion` is 1 on both sides. With all owners borrowers (the same parts), no year changes.
6. **An existing test changed its figure** (the spec knew of none): `infrastructure/postgres/construction-period-repository.test.ts`, "the two reads are disjoint". The support module's Loan has one borrower who owns nothing, so P1's part of the second split goes to `NOT_OWNED` 270.01 (before: A 162.01, B 108.00), with a comment line. The support's `loan(...)` takes the borrowers as an optional fourth argument.
7. **Postgres** (same file, new test): the Loan read carries the borrowers. Edge case 7 against the database: borrowers B and C, so B 300.00 on P1 and C 200.00 on P2. A borrower change, written in SQL with the version raised (the trigger requires it), moves P1 back to A 180.00 and B 120.00. Another Realm reads nothing.
8. **E2E** (`loan-interest-capitalized.e2e.test.ts`, after the example of 2028, through `POST /loans/{id}/amend`):
   - borrowers A, B and D: P1 is unchanged. P2's component has no owner part and carries `CAPITALIZED_ITEM_NOT_OWNED` with `notOwnedBasis` 200.00. P2's view item carries `LOAN_BORROWER_NOT_OWNER` with D, and `LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS` does not stand.
   - borrower A alone: A gets 300.00 on P1, and the flag does not stand.
   - Realm B gets 404 on the schedule.
   - back to A, B and C: the example's figures.
   ACC8 (`phase-8-acceptance`) is unchanged: it has no Loan with a non-borrower owner.
9. **Mutations**, each alone red:
   - the seven of the spec, against the domain tests;
   - and an eighth, `capitalizedLoanInterestOf` not passing the borrowers, against the Postgres and e2e tests (3 red).

---

# 59F. The Date of Performance for the Anschaffungsnahe Check and Capitalised Items (VC-X-38, implemented: migration 0058; VC-X-110 specified and decided)

**Status:** specified and decided (the owner's decisions of 2026-11-02 on open questions 1–13, below; the points they left open are listed under "Still open (owner)" at the end, **all nine decided by the owner on 2026-11-02, third round** (239-1 … 239-9, there)), **implemented (VC-X-38, migration 0058, merged after #237's 0057; deviations in "As implemented (VC-X-38)" at the end of this section)**. **The third round's follow-ups** (239-6, 239-7, 239-8: VC-X-38 follow-up; 239-2: VC-X-38 Part 2, planned and separate) are listed in "Decided on 2026-11-02, third round: what follows" at the end of this section; the follow-up is implemented ("As implemented (VC-X-38)" 3, 4, 11, 13), and **VC-X-38 Part 2 is implemented (migration 0062, merged after #251's 0061; "As implemented (VC-X-38 Part 2)" at the end of this section)**. Productive AfA recording stays disabled. **Migration: the next free number at implementation** (0053–0055 are taken by §59C, §59D and §59E; 0058 if merged after VC-X-41 Part 1 (0056) and VC-X-39 (0057), a lower number if merged before either; Kysely's Migrator refuses a migration whose name sorts before one already applied, so the number is fixed only by the merge order). It amends §56/§58B (a classification gains the period of performance; the anschaffungsnahe check measures it instead of the booking date; the edge flags and the strip after the window are withdrawn), §59B (a building's capitalised item starts in the year its work was completed), §60 (the stored item component and its fingerprint) and the parameters of `DE_ANSCHAFFUNGSNAHE@1` and `DE_AFA_BUILDING_LINEAR@1`/`@2`, all in place. The window (§58B), the threshold, the exact comparison, the basis (§59A, §59D), the cash years of every source (§58A), § 82b and §59B's rate, pools, owners and refunds are unchanged. **VC-X-110 specified and decided on 2026-12-19:** work across a year end computed from the evidenced state at 31 December, and `notBeforeOwnerStart` confirmed ("Amendment: work across a year end, and the owner's start" at the end of this section; Entscheidung des Projektinhabers, 2026-12-18, E1 and E2); **implemented (migration 0082, "As implemented (VC-X-110)" there)**; its open question 8 (a partially treated item) **decided by the owner on 2026-12-20, as proposed, and implemented** (no migration; "As implemented (VC-X-110)" 10 there).

**Why:** the tax review of 2026-11-01 (`docs/germany/pruefbericht-2026-11-01.md`), questions 5, 14, 16 and 20 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). Question 14, "Berechnung muss geändert werden", falls Zahlungs-/Rechnungsdatum maßgeblich: „maßgeblich die Durchführung; Frist taggenau ab Übergang des wirtschaftlichen Eigentums; bei fristüberschreitenden Maßnahmen die bis Fristende erbrachten Leistungen (ggf. geschätzt). Datenfelder: Leistungsbeginn, Teilleistungen, Abnahme, anteilige Kosten bis Fristende“. Question 16: for maintenance paid from the Hausgeld „Zeitpunkt die erbrachte Bauleistung; ohne Leistungsdaten manuelle Prüfung“. Question 5, "Muss geändert werden", falls nur monatsanteilig: later Herstellungskosten count from the start of the year in which they arise (R 7.4 Abs. 9 S. 3 EStR), „auch umqualifizierte anschaffungsnahe Aufwendungen in ihren Entstehungsjahren; maßgeblich die Leistung, nicht automatisch Rechnungs-/Zahlungsdatum“. Question 20: after a re-qualification, the AfA of the years in which the costs arose („Entstehungsjahr → VC-X-38“ in the report's column). The report lists `DATE_IS_BOOKING_DATE` and `DATES_NEAR_WINDOW_EDGE` under „Nicht auflösbar, weil die Antwort DE widerspricht“, and the P0 items „15-%-Prüfung taggenau anhand tatsächlich erbrachter Bauleistungen“ (not met) and „Nachträgliche HK in den zutreffenden Entstehungsjahren“ (partly met). The confirmation covers the legal statements, not DE's calculation (the report's own reservation).

**Decided by the owner on 2026-11-01:** the Phase-7 rules `DE_ANSCHAFFUNGSNAHE@1` and `DE_CASH_TIMING@1` take the confirmed answers **in the same version**, not as `@2`, with their pinned hashes updated explicitly and a change note in the rule's `source` citing the report; there are **two freeze points**: the AfA rules (`DE_AFA_BUILDING_LINEAR@1`/`@2`, `DE_AFA_MOVABLE_LINEAR@1`) freeze at the first enablement of recording (§60 open question 11), the Phase-7 rules (`DE_ANSCHAFFUNGSNAHE@1`, `DE_CASH_TIMING@1`) at the documented go-live of the first productive installation; VC-X-39, VC-X-27 and VC-X-40 are prerequisites of that go-live, not of stage 1. So this section changes `@1` in place (`DE_CASH_TIMING@1` is VC-X-39's and is not touched here). The same decision answers §59D's open question 3 for its parameter.

**Decided by the owner on 2026-11-02** (verbatim; each mapped to the open questions below, and the body rewritten where it differs from the earlier proposal):
- „Leistungsangaben an der Klassifikation speichern: Zeitraum und belegte kumulierte Leistungsanteile; Korrektur durch neue Klassifikation.“ (questions 1, 2)
- „Fehlende Leistungsdaten niemals durch Buchungsdaten ersetzen. Die Schwellenprüfung arbeitet mit Unter-/Obergrenzen.“ (question 3)
- „Suchgrenzen von 90/365 Tagen dürfen keine Vollständigkeit oder abschließende Prüfung begründen. Keine relevante Quelle allein wegen ihres Zahlungsdatums still ausschließen.“ (question 4)
- „Vorauszahlungen und fristüberschreitende Maßnahmen anhand der tatsächlich erbrachten Leistungen beurteilen; keine automatische Verteilung nach Kalendertagen.“ (questions 5, 6)
- „Bei Fristüberschreitung nicht die ganze Rechnung zur Aktivierung vorschlagen. Betroffenen Anteil ausweisen und belegte Aufteilung verlangen.“ (question 8)
- „Mehrjährige Leistungen nicht pauschal ins Abschlussjahr legen. Ohne belastbare Jahreszuordnung bleibt der Posten nicht berechenbar.“ (question 9)
- „Aktivierte Posten ohne Leistungsangabe: `PERFORMANCE_DATE_MISSING`. Aktivierung über die Schwellenprüfung ohne ausreichende Angaben: `PERFORMANCE_REQUIRED`.“ (questions 10, 12)
- „Kein Backfill. Die bestätigte Regel ‚Jahresbeginn des Entstehungsjahres‘ getrennt von noch offenen Auslegungen dokumentieren.“ (questions 13, 11)
- „Eine abschließende Schwellenentscheidung anhand der Obergrenze setzt vollständige Quellen voraus und bestätigt nicht automatisch das gesamte Steuerjahr.“ (question 7)

**Why a section of its own, after §59E:** VC-X-38 is a backlog item of its own and touches §58B (Phase 7) and §59B (Phase 8) through one new fact; each keeps its statements and points here where they change. It was deferred as §58B open question 9 ("a VERIFY point for A2"), which the report now answers.

### As the code stands (main, before VC-X-38)

- **The check's date is the source's date.** `CheckSource.date` is "the booking date, the withdrawal's (or assumed) date, the use's date" (`domains/taxation/anschaffungsnahe.ts:34–35`); the window filter is `s.date >= window.from && s.date <= window.until` (`anschaffungsnahe.ts:198`). A split enters with `date: meaning.bookingDate` (`infrastructure/postgres/tax-treatment-effects.ts:89` and `:142`).
- **The edges are a constant, not a rule parameter.** `BOOKING_DATE_EDGE_DAYS = 90` (`anschaffungsnahe.ts:27`) drives `DATE_IS_BOOKING_DATE` (`edgeFlag`, `anschaffungsnahe.ts:210–218`), the strip after the window (`anschaffungsnahe.ts:221–226`) and `DATES_NEAR_WINDOW_EDGE` (`anschaffungsnahe.ts:269`). `DE_ANSCHAFFUNGSNAHE@1` (`domains/taxation/rules/de-anschaffungsnahe.ts:25–40`) has `thresholdPercent`, `windowYears`, `taxCategories`, `countedTreatments` and `excludedCostCategories` only.
- **The read is bounded by booking dates.** `checkRange` (`infrastructure/postgres/tax-property-context.ts:263–276`) spans each window and 90 days after it, and `effectsOf` reads the counting splits with `t.booking_date` in that range (`tax-treatment-effects.ts:80–84`), the WEG sources by their date (`:92`). A repair carried out in the third year and paid more than 90 days after the window, or paid before the transfer for work after it, is never read (the report: „Weiter vom Rand entfernte Fälle … bleiben unerkannt“).
- **The window's start** is `coalesce(economic_transfer_date, contract_date)` (`tax-property-context.ts:215`, and 0047's guard, `migrations/0047_tax_weg_spending.ts:255`): VC-X-34's, not changed here.
- **A capitalisation on the check** is refused unless the source's date lies in the window: `classification-checks.ts:141` (`OUTSIDE_WINDOW`) and 0047's `tax_classification_anschaffungsnahe` (booking date of the split, the withdrawal's date or the period's end, the use's date; `0047_tax_weg_spending.ts:260–280`, the 3 years literally).
- **A classification has no date of its own** besides `taxYear` and `refundOfYear` (`domains/taxation/tax-classification.ts:13–55`); the check-only facts `netAmount`, `annuallyRecurring` and `anschaffungsnaheAcquisitionId` already live there.
- **A capitalised item's date** is the share date of the view: `date = split ? meaning.bookingDate : meaning.date` (`domains/taxation/capitalized-items.ts:56`), `dateSource` `BOOKING`, `WITHDRAWAL` or `USE`; it decides both the owners (`participantsOn`, `:58`) and the start (`domains/depreciation/capitalized-item.ts:30`). On a building `startMonth = year * 12` for `START_OF_YEAR` (`domains/depreciation/schedule-items.ts:76–78`; the parameter `subsequentCostStart` at `domains/depreciation/rules/de-afa-building-linear.ts:144–149`, `verified: false`), `CAPITALIZED_YEAR_DIFFERS` when the item's tax year differs from that year (`schedule-items.ts:103`). The report cites `de-afa-building-linear.ts:119–124`; the parameter moved with the VERIFY PR of 2026-11-01.
- **`DATE_IS_BOOKING_DATE` never reaches an item.** §59B says the item carries it (informative), and `CARRIED_FLAGS` names it (`schedule-items.ts:192`), but `checkFlagsOf` passes only `VAT_NOT_SEPARATED`, `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` and `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE` to a meaning (`anschaffungsnahe.ts:359–361`), so no meaning, and no item, carries it. Dead today; withdrawn below.
- **Not pinned:** `infrastructure/hashing/frozen-rules.test.ts:16–25` pins `DE_CATEGORY_DEFAULTS@1` and the three AfA versions; `DE_ANSCHAFFUNGSNAHE@1` has no pinned hash.

### The fact: the period of performance on a classification (open questions 1 and 2, decided 2026-11-02)

A classification (§56, §58B) gains **`performance`** (optional, `null` by default): when the work it pays for was carried out. It is a fact of the classification as `netAmount` is: recorded as entered, never changed, corrected by a new classification that supersedes it (decided by the owner on 2026-11-02).

| Field | Values | The report (question 14) |
|---|---|---|
| `from` | business date, required | Leistungsbeginn |
| `until` | business date, required, ≥ `from` | Abnahme / completion; a one-day job has `from` = `until` |
| `progress` | 0–5 entries `{ through, amount }`: `through` a date with `from` ≤ `through` < `until`, strictly ascending; `amount` Money > 0, strictly ascending, each below the source's **amount used** (`netAmount`, else the gross amount, §58B) | Teilleistungen; anteilige Kosten bis Fristende: `amount` is the cumulative part of the amount used that was performed up to and including `through` |
| `progressEstimated` | boolean, required with `progress` not empty | „ggf. geschätzt“ |

- **Allowed on** a classification of a split, a withdrawal or a use with `taxCategory` `MAINTENANCE` or `WEG_SPENDING` (any treatment but `NOT_RELEVANT`), and with `treatment` `CAPITALIZED` of any other category (a later Herstellungskosten item of §59B). **Not on interest** (§59E: interest is never part of the 15 % check, §58B reads `MAINTENANCE` and `WEG_SPENDING` only, and its date is its booking date or later its interest period, §59E open question 6): a split that is interest by §59E's list ("Which splits are interest"), or a `taxCategory` `LOAN_INTEREST` or `FINANCING_COSTS`, refuses it. Not on a deposit closing.
- **Plausibility:** `from` and `until` lie within `plausibleYearsFromSourceDate` (3) years before or after the source's date (§58B's proposal of open question 9), else `422 PERFORMANCE_OUT_OF_RANGE`. Both directions: an invoice paid long after the work and an advance payment before it are both real.
- **Review:** the classification's `reviewState` covers it. The check reads it from the current classification whatever its review state, as it reads `netAmount` (§58B); a capitalised item needs a confirmed classification anyway (§59B, `capitalizedItemReviewStates`).
- **Evidence** (decided by the owner on 2026-11-02: „Zeitraum und belegte kumulierte Leistungsanteile“): the classification's `sourceReferences` (the invoice, the Abnahmeprotokoll, the WEG administrator's statement, a contractor's statement of progress).
  - A classification with `progress` needs at least one source reference, else `422 PERFORMANCE_EVIDENCE_REQUIRED`.
  - A classification with `progressEstimated: true` is recorded as entered, but its points are **not evidenced shares**: the check and the items read it as if it had no points (bounds from `from` and `until` only), and its entry carries `PERFORMANCE_PROGRESS_ESTIMATED` (informative). Whether an estimate may count („ggf. geschätzt“, question 14), for instance one the advisor accepts, is still open (below).
- **Never the booking date** (decided by the owner on 2026-11-02): a missing performance is never replaced by the booking, payment, invoice or statement date, neither in the check nor for an item's start.
- **One source, one period:** a split or a WEG source paying several measures is one period from the first start to the last completion, with `progress` for the parts; a more precise split is a cash correction (VC-1-11), not a classification.

### The check measures the performance (§58B, amended)

For an Acquisition with window [S, W] (§58B, both inclusive) and a summed source (the filter of §58B unchanged: `MAINTENANCE` / `WEG_SPENDING` with `DEDUCTIBLE`, `DISTRIBUTED_82B`, or `CAPITALIZED` on this check; not `annuallyRecurring`), DE derives the source's **part in the window** as two bounds in cents, `lower` ≤ `upper`, never estimated:

- **A source with `performance`:** let `cum(t)` be the amount performed up to and including day `t`: 0 before `from`, the amount used from `until` on, `amount` at each progress point. Where `cum` is not known exactly, `cumLow(t)` is the value at the latest known point on or before `t` and `cumHigh(t)` the value at the earliest known point on or after `t`. Then `lower = cumLow(W) − cumHigh(S − 1)` and `upper = cumHigh(W) − cumLow(S − 1)`, each at least 0.
  - performed wholly in the window (`S` ≤ `from`, `until` ≤ `W`): `lower` = `upper` = the amount used, exact;
  - performed wholly outside (`until` < `S` or `from` > `W`): 0 and 0; listed in `excluded` with the reason **`PERFORMED_OUTSIDE_WINDOW`**, whatever its booking date (a repair the seller ordered and the buyer paid after the transfer; work after the window paid inside it);
  - **across the window's end:** a progress point with `through` = `W` makes the part exact (the report's „anteilige Kosten bis Fristende“); without one the part lies between the evidenced points around `W` (0 and the whole amount without points). No part is ever spread by calendar days (decided by the owner on 2026-11-02). The entry carries **`PERFORMANCE_STRADDLES_WINDOW`** (`details: { edge: "END", lower, upper }`);
  - **across the transfer date** (begun before it): by the same formula only the evidenced part performed from `S` on counts, never a share by calendar days (decided by the owner on 2026-11-02, open question 6), flagged `PERFORMANCE_STRADDLES_WINDOW` with `edge: "START"`.
- **A source without `performance`** whose own date lies in the **search range** (below): its part is unknown, `lower` = 0 and `upper` = the amount used. It is listed in the new list **`undetermined`** with the flag **`PERFORMANCE_DATE_MISSING`** (`details: { date, dateSource }`). Its booking date is shown, never used as the date of the work (decided by the owner on 2026-11-02, open question 3).
- **A refund** (`INFLOW`, negative): the bounds swap (its negative amount in `lower`, 0 in `upper`, without performance), so a refund never pushes a check over the threshold on a guess.
- **The search range and the sources outside it** (decided by the owner on 2026-11-02, open question 4: „Suchgrenzen von 90/365 Tagen dürfen keine Vollständigkeit oder abschließende Prüfung begründen. Keine relevante Quelle allein wegen ihres Zahlungsdatums still ausschließen.“):
  - the sources with `performance` overlapping the window are read **whatever their booking date**;
  - the sources without `performance` whose own date lies from `undatedReadBeforeWindowDays` (90) before `S` to `undatedReadAfterWindowDays` (365) after `W`, the **search range**, are `undetermined` and in the upper bound;
  - a source without `performance` whose own date lies **outside the search range**, but within `plausibleYearsFromSourceDate` (3) years of the window, is **never dropped**. It is listed in the new list **`outsideSearchRange`**, with `PERFORMANCE_DATE_MISSING` on its meaning; it is not summed, and it keeps the check from being decided by the upper bound (below). A source further away could not take a performance in the window (the plausibility check above); the response names the search range and this outer bound, so it is visible what was searched (whether the outer bound stands is still open, below);
  - the search range therefore never makes the sources complete, and never alone makes a check final: it decides only which undated sources are summed in the upper bound.

**The outcome by the bounds** (as §59D decides by the basis's bounds): with `sumLower` and `sumUpper` the sums of the parts (× `acquiredShare` as today, compared exactly on fractions), and the threshold's bounds of §59D (equal while every cost is classified):

- `sumLower` above 15 % of the upper basis → **`ABOVE_THRESHOLD`** (above whatever the dates);
- `sumUpper` not above 15 % of the lower basis → **`NOT_ABOVE_THRESHOLD`** (not above whatever the dates), **only with complete sources**: `outsideSearchRange` is empty. Otherwise **`NOT_COMPUTABLE`**, `notComputableReason` **`SOURCES_OUTSIDE_SEARCH_RANGE`** (decided by the owner on 2026-11-02: a final decision by the upper bound requires complete sources);
- otherwise **`NOT_COMPUTABLE`**, `notComputableReason` **`PERFORMANCE_IN_WINDOW_UNKNOWN`** (after §58B's five reasons and §59D's two; where both §59D's basis and the dates leave it open, §59D's reason is given and the `NOT_FINAL` reasons below name both).
- **`final`** (decided by the owner on 2026-11-02, open question 7):
  - the new `NOT_FINAL` reason **`PERFORMANCE_IN_WINDOW_UNKNOWN`** when the outcome is `ABOVE_THRESHOLD` and `sumLower` ≠ `sumUpper`: the outcome holds, but whether each undetermined source is anschaffungsnah depends on its dates;
  - the new `NOT_FINAL` reason **`SOURCES_OUTSIDE_SEARCH_RANGE`** whenever `outsideSearchRange` is not empty, whatever the outcome;
  - a `NOT_ABOVE_THRESHOLD` decided by `sumUpper` is final **only with complete sources**: none outside the search range and none of §58B's reasons, which all stay (`GROSS_AMOUNTS`, `UNCLASSIFIED_SOURCES`, `WINDOW_OPEN`, `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`). Undated sources inside the search range are in its upper bound and do not hold it open;
  - `DATES_NEAR_WINDOW_EDGE` is withdrawn.
- **A final check confirms the check, not the tax year** (decided by the owner on 2026-11-02): it states the threshold outcome of one Acquisition's window. It never makes a tax year `final`, closes no other flag of any year, and confirms neither the cash years of its sources nor an AfA figure; each tax year stays judged by §58C's own conditions.
- **Above 15 %:** `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` and the suggestion `CAPITALIZED` go to every source in `sources` **performed wholly in the window**, as today.
  - **A source straddling an edge is never suggested as a whole** (decided by the owner on 2026-11-02, open question 8: „Bei Fristüberschreitung nicht die ganze Rechnung zur Aktivierung vorschlagen. Betroffenen Anteil ausweisen und belegte Aufteilung verlangen.“). Its entry shows the affected share (`inWindow`: exact with an evidenced point at the edge, else its bounds) with `PERFORMANCE_STRADDLES_WINDOW`. Its meaning carries `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` with `details: { acquisitionId, inWindow, splitRequired: true }` and no suggested treatment.
  - An evidenced split is required before the share in the window can be capitalised; a capitalisation of the whole source on the check is refused (below). How the split is recorded is still open (below).
  - An `undetermined` or `outsideSearchRange` source gets no suggestion; its meaning carries `PERFORMANCE_DATE_MISSING` (informative there, with `details.acquisitionId`), so the user sees on the source which date the check wants.
- **`affectedYears`:** the tax years (§58A, the cash years) of the suggested sources, as today. The performance moves no cash year: a deductible repair stays in the year it was paid (§ 11 EStG), and § 82b distributes from that year as today.

**Withdrawn:** `DATE_IS_BOOKING_DATE` (the check's entry flag and §59B's carried flag), `DATES_NEAR_WINDOW_EDGE`, the strip after the window and the excluded reason `AFTER_WINDOW_NEAR_EDGE` (the undetermined list and `PERFORMED_OUTSIDE_WINDOW` replace them), `BOOKING_DATE_EDGE_DAYS`. The owner's decision of #169 ("before the window's start nothing extra is read") is revised for sources with `performance`: an advance payment for work after the transfer counts by its performance (question 14: „maßgeblich die Durchführung“; decided by the owner on 2026-11-02, open question 5: „Vorauszahlungen … anhand der tatsächlich erbrachten Leistungen beurteilen; keine automatische Verteilung nach Kalendertagen“).

**Response** (§58B's, additively): each entry gains `performance` (as stored, or `null`) and `inWindow: { lower, upper }` (Money); the check gains `undetermined` and `outsideSearchRange` (entries as `unclassified`), `searchRange` and `outerBound` (`{ from, until }` each), `sumUpper`, `attributableAmountUpper` and `percentOfBasisUpper` (equal to `sum`, `attributableAmount`, `percentOfBasis` when nothing is open); `sum`, `attributableAmount` and `percentOfBasis` are the lower bound. `excluded[].reason` takes `ANNUALLY_RECURRING` or `PERFORMED_OUTSIDE_WINDOW`. The tax-year view's `acquisitions[].notFinalReasons` (§58C) shows the new reason; `ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL` (`tax-year-view.ts:200–201`) is raised as today, for a `NOT_COMPUTABLE` check too.

**A capitalisation on the check** (`anschaffungsnaheAcquisitionId`, §58B) needs sufficient performance data (decided by the owner on 2026-11-02, open question 12): a create is `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` with `details.reason` **`PERFORMANCE_REQUIRED`** and `details.cause` `MISSING` (no `performance`) or `STRADDLES_WINDOW` (`from` < `S` or `until` > `W`: only an evidenced split part performed in the window may be capitalised on the check). `OUTSIDE_WINDOW` is judged by the performance (`until` < `S` or `from` > `W`), no longer by the source's date. Existing classifications with the link and without `performance` are not changed (classifications are never edited, §57): they stay in the sum's upper bound, `undetermined`, until superseded.

### Capitalised items start in the year of completion (§59B, amended; open questions 9–11, decided 2026-11-02)

- **The start date of a building's item** is `performance.until` (completion, Abnahme), with `subsequentCostStart`'s method unchanged: `START_OF_YEAR` of that year, never before the owner's start (`notBeforeOwnerStart`, judged on the owner's tenure that holds the item's share date). R 7.4 Abs. 9 S. 3 EStR read with question 5: the costs arise when the work is done, not when the invoice is paid. An anschaffungsnahe item re-qualified later starts in the year its work was completed (question 20's „Entstehungsjahr“), so earlier years' AfA is derived anew on read, as every figure is (§59B; a recorded version shows `DEPRECIATION_CHANGED_SINCE_RECORDED`, §60).
- **Without `performance`:** the item part is **not computable**, new reason **`PERFORMANCE_DATE_MISSING`** (`details: { date, dateSource, classificationId }`), in every year, amounts `null`, never 0.00; order after `LINKED_ITEM_NOT_CAPITALIZED`, before `USEFUL_LIFE_NOT_CONFIRMED`. The booking year is not used in its place (decided by the owner on 2026-11-02, open question 10: „Aktivierte Posten ohne Leistungsangabe: `PERFORMANCE_DATE_MISSING`“).
- **A period across a year end** (`from` and `until` in different years; decided by the owner on 2026-11-02, open question 9: „Mehrjährige Leistungen nicht pauschal ins Abschlussjahr legen. Ohne belastbare Jahreszuordnung bleibt der Posten nicht berechenbar.“): the item part is **not computable**, reason **`PERFORMANCE_SPANS_YEAR_END`** (`details: { from, until, classificationId }`), in every year, amounts `null`, never 0.00; order directly after `PERFORMANCE_DATE_MISSING`. It is never put into the year of `until`. VC-X-38 models no yearly allocation: whether evidenced points at each 31 December the period spans give a reliable one, and how the item's yearly parts would then look, is still open (below). **Amended by VC-X-110 (implemented, migration 0082):** computable from an evidenced point at each 31 December, one part per year from its January ("Amendment: work across a year end, and the owner's start").
- **What stays:** the item's **share date** (`date`, booking/withdrawal/use) still decides its owners and parts (§58C's per-item parts, „one function computes both“, P8-D8: who bore the cost when it was paid). The view's `capitalized` still follows the tax year (§58A). `CAPITALIZED_YEAR_DIFFERS` keeps its code, compares the tax year with the start's year, and is **informative** when the start comes from `performance` (the difference is then the law's, not an assumption); `details` gain `startDate` and `dateSource`.
- **Not affected:** a separate asset's items (they start with `acquiredOn`, §59B; `performance` is ignored there, and `LATER_ITEM_TO_VERIFY` stays as it is); interest (`LOAN_INTEREST`, `FINANCING_COSTS`, §59E's sources) keeps its booking date and is exempt from `PERFORMANCE_DATE_MISSING`.
- **The component** gains `source.performance` (as stored) and `start.dateSource` `PERFORMANCE_UNTIL` (beside `ITEM_DATE` for an exempt item and `ACQUIRED_ON`).
- **The confirmed rule and the open reading, documented apart** (decided by the owner on 2026-11-02, open question 11: „Die bestätigte Regel ‚Jahresbeginn des Entstehungsjahres‘ getrennt von noch offenen Auslegungen dokumentieren.“):
  - **confirmed:** `START_OF_YEAR` of the year in which the costs arise, the year following the performance (question 5, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01; the report: „Methode ja; das Jahr folgt der Leistung → erst mit VC-X-38 vollständig“). `subsequentCostStart.verified` becomes `true` for this rule, and `SUBSEQUENT_COST_START_TO_VERIFY` is withdrawn;
  - **open reading of this spec, not confirmed:** `notBeforeOwnerStart` (an item whose year begins before the owner's start starts with the owner). It is a parameter of its own with `verified: false` (below). Where it changes an item's start, the component carries the open VERIFY flag **`SUBSEQUENT_COST_OWNER_START_TO_VERIFY`** (`details: { startYear, ownerStart }`). It does not block a record by itself (§60 open question 1), and it never reads as confirmed. **Amended by VC-X-110 (implemented, migration 0082):** confirmed by E2 of the tax research of 2026-12-18; `verified: true`, the flag withdrawn ("Amendment: work across a year end, and the owner's start").

### The rules, in place (the owner's decision of 2026-11-01; §60 open question 11)

| Rule | Parameter | Value |
|---|---|---|
| `DE_ANSCHAFFUNGSNAHE@1` | `performance` (new) | `{ dateMeasured: "PERFORMANCE", undatedReadBeforeWindowDays: 90, undatedReadAfterWindowDays: 365, outsideSearchRange: "LISTED_NOT_DECIDED", plausibleYearsFromSourceDate: 3, progressEvidenceRequired: true, estimatedProgress: "NOT_EVIDENCED", straddlingSource: "SHARE_SHOWN_SPLIT_REQUIRED", legalBasis: "§ 6 Abs. 1 Nr. 1a EStG (Durchführung der Maßnahme); BMF 26.01.2026, BStBl I S. 272, Rn. 54–68 (ersetzt BMF 20.10.2017)", source: "Prüfbericht 2026-11-01, Fragen 14 und 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)" }` (`legalBasis` since 2026-12-18, Entscheidung des Projektinhabers; before: „§ 6 Abs. 1 Nr. 1a EStG; BMF 20.10.2017, Rn. 1 ff. (Durchführung der Maßnahme)“) |
| `DE_AFA_BUILDING_LINEAR@1`, `@2` | `subsequentCostStart` | `{ method: "START_OF_YEAR", date: "PERFORMANCE_UNTIL", performanceRequired: true, spansYearEnd: "NOT_COMPUTABLE", exemptTaxCategories: ["LOAN_INTEREST", "FINANCING_COSTS"], verified: true, legalBasis: "R 7.4 Abs. 9 S. 3 EStR; Prüfbericht 2026-11-01, Frage 5 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)", notBeforeOwnerStart: { value: true, verified: false, source: "api-design §59F (reading of this spec, not confirmed)" } }` |

- **`DE_ANSCHAFFUNGSNAHE@1`** keeps `effectiveFrom` 2004-01-01, `windowYears`, the threshold, the lines and treatments; its `source` gains the change note "VC-X-38 in place: Prüfbericht 2026-11-01, Fragen 14, 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); owner decision 2026-11-01, api-design §59F". **A pinned hash is added** to `frozen-rules.test.ts` with the change (it has none today); from the documented go-live of the first productive installation a change is `@2` (the Phase-7 freeze point; the AfA rules below freeze earlier, at the first enablement of recording). If §59D lands first, its parameter brings the pin and this change updates it explicitly, and the other way round.
- **`DE_AFA_BUILDING_LINEAR@1`/`@2`:** identical in both (a registry test asserts it, as for `basis`); the pinned hashes updated explicitly in the same commit, the comment naming question 5. `DE_AFA_MOVABLE_LINEAR@1` is not changed (no `subsequentCostStart`).
- **`DE_CASH_TIMING@1`, `DE_CATEGORY_DEFAULTS@1`, `DE_WEG_SPENDING@1`, `DE_82B_DISTRIBUTION@1`:** not changed.

### API (§56, §58B, amended)

- **`POST /api/v1/tax-classifications`:** the body gains `performance` (strict, optional). Field errors (`400`, all at once): `from` or `until` missing `REQUIRED`; `until` before `from`, a `through` outside [`from`, `until`), more than 5 points, points or amounts not strictly ascending `OUT_OF_RANGE`; a duplicate `through` `DUPLICATE`; an amount ≤ 0 `NOT_POSITIVE`; `progressEstimated` without points `NOT_ALLOWED`; `performance` with `NOT_RELEVANT`, with a category other than `MAINTENANCE`/`WEG_SPENDING` and a treatment other than `CAPITALIZED`, or on `DEPOSIT_CLOSING` → `NOT_ALLOWED_WITH_TREATMENT` (as `anschaffungsnaheAcquisitionId`, §58B).
- **Order of checks** (§58B's, extended): after `422 NET_AMOUNT_EXCEEDS_GROSS`: a split that is interest (§59E) → `400` `NOT_ALLOWED` at `performance` (as §59E's check 5, source-dependent); a progress amount not below the amount used → `422 PERFORMANCE_PROGRESS_EXCEEDS_AMOUNT` (`details: { amountUsed, amount }`); `progress` without any source reference → `422 PERFORMANCE_EVIDENCE_REQUIRED` (decided 2026-11-02); a date outside the plausible years → `422 PERFORMANCE_OUT_OF_RANGE` (`details: { sourceDate, from, until, allowedFrom, allowedUntil }`); then the Acquisition `404` and `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE` (gaining `PERFORMANCE_REQUIRED` with `cause` `MISSING` or `STRADDLES_WINDOW`, `OUTSIDE_WINDOW` by the performance), as before.
- **Idempotency:** the fingerprint includes `performance` only when given (as VC-7-03's fields, `classificationFingerprint`), so a key stored before replays unchanged.
- **Responses:** the classification, both tax-meaning reads and the per-property list gain `performance`; the check as above; the schedule's item component as above.
- **AuditRecords:** `TAX_CLASSIFIED`'s metadata gains `performance`.
- **Error answers** (`api/error-answers/taxation.ts`): `PERFORMANCE_PROGRESS_EXCEEDS_AMOUNT`, `PERFORMANCE_EVIDENCE_REQUIRED` and `PERFORMANCE_OUT_OF_RANGE` (`422`); the new reason of `ANSCHAFFUNGSNAHE_NOT_APPLICABLE`. No new route. VC-X-38 Part 2 adds, on the same `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE`: `reason` `PERFORMANCE_REQUIRED` with `cause` `SPLIT_NOT_EVIDENCED` (and `details.inWindow`) or `STRADDLES_START` (a partial treatment of a source begun before the transfer date), and `reason` `PARTIAL_TREATMENT_NOT_APPLICABLE` with `cause` `NOT_STRADDLING` ("As implemented (VC-X-38 Part 2)", point 3).

### In the database (migration: the next free number at implementation)

- **`tax_classification`** gains `performed_from`, `performed_until` (`date`, both null or both set, `performed_from <= performed_until`) and `performance_progress_estimated` (`boolean`, set exactly when progress rows exist, checked at commit); a CHECK that they are null with `NOT_RELEVANT` and on a deposit closing. The classification's frozen trigger (0047's `tax_classification_weg_source_fixed` list) covers the new columns.
- **`tax_classification_performance_progress`:** `classification_id`, `position` (1–5), `through` (`date`), `amount` (`numeric(14, 2)`, > 0); key `(classification_id, position)`; inserted only in its classification's transaction (as §59D's parts); a deferred trigger checks at commit that the points lie in [`performed_from`, `performed_until`) and ascend strictly in date and amount. The amount against the amount used is the repository's check (it needs the source), as `NET_AMOUNT_EXCEEDS_GROSS` is.
- **0047's `tax_classification_anschaffungsnahe` is replaced:** with `anschaffungsnahe_acquisition_id` set, `performed_from`/`performed_until` are required and must lie within `transfer_date` to `transfer_date + interval '3 years'` (a straddling source is capitalised only by an evidenced split, decided 2026-11-02); the source's date is no longer compared. The transfer date stays `coalesce(…)` until VC-X-34.
- **The recorded versions (0052):** `depreciation_schedule_version_component` gains `item_performed_from`, `item_performed_until` (set together, only for `kind` `CAPITALIZED_ITEM`); `start_date_source` takes `PERFORMANCE_UNTIL`. Nothing productive is recorded, so **`up` refuses while any `depreciation_schedule_version` row exists**, naming the reset of a non-production database (as 0054).
- **No backfill** (decided by the owner on 2026-11-02, open question 13): the migration sets no performance. **`down`** drops the columns and the table; with any row of performance it refuses.

### Recorded versions and the fingerprint (§60)

- **Stored inputs:** an item component's inputs gain `performance` (from, until; not the progress, which the check alone reads), so `computeSchedule(storedInputs)` re-derives the same start.
- **`inputFingerprint(Y)`** covers it from the component's first year: a superseding classification with another completion year changes the fingerprint of every year from the earlier of the two starts, and the comparison names the component (`INPUTS_CHANGED`). `SCHEDULE_CALCULATION_VERSION` stays 1; the rule hash changes with `subsequentCostStart`.
- **The record command** (§60 step 4) refuses a run with `PERFORMANCE_DATE_MISSING` or `PERFORMANCE_SPANS_YEAR_END` (`409 SCHEDULE_NOT_COMPLETE`; its list gains the codes), at every release stage (§60A). Recording stays disabled; nothing here enables it.

### Effect on existing data, ACC7, ACC8 and the tests

- **Existing data:** every check with summed sources becomes `undetermined` for them until their performance is entered: a check whose sources are small stays `NOT_ABOVE_THRESHOLD` by the upper bound; one that was above becomes `NOT_COMPUTABLE` unless enough is dated. An undated source outside the search range now keeps a check from `NOT_ABOVE_THRESHOLD`. Every building item (except interest) is not computable until its classification is superseded with `performance`; an item whose work spans a year end stays not computable. No backfill (decided 2026-11-02). That is the intended correction (questions 14 and 5); the figures were computed on the booking date.
- **ACC7** (`phase-7-acceptance.e2e.test.ts:516–541`): the step "exactly 15 %" stays `NOT_ABOVE_THRESHOLD` (`sumUpper` 12,600.00 is not above 12,600.00); the step "above" (14,600.00) becomes `NOT_COMPUTABLE` with `PERFORMANCE_IN_WINDOW_UNKNOWN` (`sum` 0.00, `sumUpper` 14,600.00). **Proposal:** the four sources get `performance` in the month of their dates, and the test asserts both the step without (`NOT_COMPUTABLE`) and with (14,600.00, `ABOVE_THRESHOLD`, `percentOfBasis` "17.38", unchanged).
- **ACC8** (`phase-8-acceptance.e2e.test.ts:186–296`): the repair (2027-03-10) and the use (2028-02-15) get `performance` in the same months; the check (39,000.00 > 38,160.00) and the AfA (714.00 from 2027, 180.00 from 2028) do not change. **Proposal:** one step before the performance is entered shows the building's 2027 `PARTIAL` with `PERFORMANCE_DATE_MISSING` on the repair's component.
- **Existing tests** of the edge flags and the strip (the check's blocks of `domains/taxation/weg-spending.test.ts` and `tax-weg.e2e.test.ts`) are replaced by the tests below, and the fixtures that hand `DATE_IS_BOOKING_DATE` to an item (`schedule-items-owners.test.ts:255`, `domains/taxation/tax-year-depreciation.test.ts`, `infrastructure/postgres/tax-year-depreciation.test.ts`) drop it; the tests that build a capitalised building item (`schedule-items*.test.ts`, `depreciation-items.e2e.test.ts`, `tax-year-afa.e2e.test.ts`, the version tests and their support) gain `performance` in their fixtures; none is weakened. `frozen-rules.test.ts` takes the new hashes explicitly and the new pin.

### Tests the implementation must have

- **The check (pure):** the bounds for each case (inside, before, after, across the end with and without a point at `W`, across the start, a refund, a partial acquisition); the three outcomes by the bounds, each with the exact fraction (one cent below and above 15 %); combined with §59D's basis bounds; `final` with and without undetermined sources for each outcome; the parameters read from the rule (a test registry with other read days changes the search range and the result); `outsideSearchRange` (an undated source listed, not summed; the check `NOT_COMPUTABLE` with `SOURCES_OUTSIDE_SEARCH_RANGE` where it would otherwise be `NOT_ABOVE_THRESHOLD` by the upper bound, and not final when above); a straddling source above 15 % shown with its share and without a suggestion; an estimated progress point ignored for the bounds; a final check leaving a tax year's other flags open and its `final` unchanged.
- **The read (PostgreSQL):** a dated source booked 117 days after the window (and two years after) is read and summed; an advance payment 13 days before the transfer with performance in the window is read; an undated source 91 days before and 366 days after is listed in `outsideSearchRange` and not summed, 90 and 365 are summed; one beyond the outer bound is not read, and the response names the bound; one snapshot; Realm isolation.
- **The classification:** every `400`, `422` and the order; interest refused (a `LOAN_INTEREST` split and a split classified `MAINTENANCE` whose financial category is `LOAN_INTEREST`); the link without performance refused (`PERFORMANCE_REQUIRED`, `MISSING`), straddling the window refused (`STRADDLES_WINDOW`), by performance outside refused, wholly inside accepted although the booking date lies outside; progress without a source reference refused (`PERFORMANCE_EVIDENCE_REQUIRED`); past the repository each guard with a counter-check (one date only, `from` after `until`, a point outside, a point added later, a changed column, the link without performance); the migration's `up` refusing with a recorded version, `down` refusing with a performance.
- **The items (pure):** the start by `until` (`START_OF_YEAR`); `notBeforeOwnerStart` against the share date's tenure; `PERFORMANCE_DATE_MISSING` (amounts `null` in the component, owner and property sums); `PERFORMANCE_SPANS_YEAR_END` as a reason (amounts `null`, never in `until`'s year); `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` exactly where `notBeforeOwnerStart` moves a start; `CAPITALIZED_YEAR_DIFFERS` informative by performance, open otherwise; a separate asset's item and an interest item unaffected; the owners' parts unchanged by the performance.
- **End to end:** the example below literally.

### Counter-checks and mutations

**Counter-checks:** no check decided on a booking date; no undated source counted as certainly inside or outside; work performed in the window and paid late never lost; no item started in the payment year when its work was completed earlier; no 0.00 in place of a missing start; no cash year moved by a performance; no relevant source dropped silently by its payment date; no `NOT_ABOVE_THRESHOLD` with sources outside the search range; no straddling source suggested or capitalised as a whole; no item computed across a year end; no estimated point used as evidenced.

**Mutations** (each alone, restored byte for byte):
- the booking date used where `performance` is missing (in the lower bound, or as the item's start);
- an undated source dropped from the upper bound, or a refund's bounds not swapped;
- the read range by booking date only (the late payment lost);
- a straddling source counted whole, or the progress point at `W` ignored;
- `NOT_FINAL` (`PERFORMANCE_IN_WINDOW_UNKNOWN`) dropped for an `ABOVE_THRESHOLD` with undetermined sources;
- the item's start from `from` instead of `until`, or its owners taken on the performance date;
- the parameters read from constants, or `subsequentCostStart` differing between `@1` and `@2`;
- `performance` left out of the stored inputs or the fingerprint;
- an undated source outside the search range dropped instead of listed, or summed in the lower bound;
- a straddling source suggested `CAPITALIZED` as a whole, or its whole capitalisation on the check accepted;
- an item across a year end started in `until`'s year instead of not computable;
- an estimated progress point used as evidenced, or `progress` accepted without a source reference.

### Example (synthetic)

An Acquisition with economic transfer **2026-03-15**, basis 198,000.00 (§58B's example): window 2026-03-15–2029-03-15, threshold 29,700.00. One owner A (`"1/1"`), a building of completion year 1960 (2 %). Read on 2029-08-01 (the window closed); every source `MAINTENANCE`/`DEDUCTIBLE` with its `netAmount`:

| Source | Booked | Amount used | Performance | Part in the window | Today (booking date) |
|---|---|---|---|---|---|
| S1 roof | 2027-05-20 | 12,000.00 | 2027-04-01–2027-04-30 | 12,000.00 | summed |
| S2 windows | 2029-07-10 | 9,500.00 (gross 11,305.00) | 2028-11-02–2028-12-20 | 9,500.00 | not read (117 days after the window) |
| S3 heating | 2029-04-30 | 8,400.00 | 2029-02-01–2029-04-15, point 2029-03-15: 5,600.00 | 5,600.00 | excluded, strip after the window (46 days) |
| S4 painting | 2026-03-02 | 3,000.00 | 2026-04-10–2026-04-20 | 3,000.00 | not read (before the window) |
| S5 small repair | 2027-09-14 | 1,200.00 | none | 0.00 – 1,200.00 | summed |

- **§59F:** `sum` 12,000.00 + 9,500.00 + 5,600.00 + 3,000.00 = **30,100.00** > 29,700.00 → **`ABOVE_THRESHOLD`**, `sumUpper` 31,300.00, `percentOfBasis` "15.20" (30,100 / 198,000 = 15.2020…), `percentOfBasisUpper` "15.81" (15.8080…); `final` false, `NOT_FINAL` `PERFORMANCE_IN_WINDOW_UNKNOWN` (S5 in `undetermined`). S1, S2 and S4 are suggested `CAPITALIZED`, `affectedYears` [2026, 2027, 2029] (their cash years). **S3 is not suggested** (decided 2026-11-02): it carries `PERFORMANCE_STRADDLES_WINDOW` with `lower` = `upper` = 5,600.00 (its point at `W`, evidenced by the contractor's statement of progress, makes the share exact) and `splitRequired`. Its share counts in the sum, and only an evidenced split lets the 5,600.00 be capitalised; S3's cash year 2029 is already in `affectedYears` through S2.
- **Today:** S1 + S5 = 13,200.00 → `NOT_ABOVE_THRESHOLD` ("6.67"), not final only by `DATES_NEAR_WINDOW_EDGE` (S3 in the strip). The report's point: a check above 15 % shown below it.
- **Variants:** (a) S5 dated 2027-09-01–2027-09-05: 31,300.00, `ABOVE_THRESHOLD`, **`final` true**. (b) S4 and S5 undated: `sum` 27,100.00 ("13.69"), `sumUpper` 31,300.00 → **`NOT_COMPUTABLE`** (`PERFORMANCE_IN_WINDOW_UNKNOWN`). (c) as (a), but S3 with points 2029-03-10: 5,000.00 and 2029-03-31: 6,500.00: S3 in [5,000.00, 6,500.00], `sum` 30,700.00 > 29,700.00 → `ABOVE_THRESHOLD`, not final, S3 flagged with `lower` 5,000.00, `upper` 6,500.00, never spread by calendar days. (d) as (a), plus an undated S6 (`MAINTENANCE`, 2,000.00) booked 2025-10-01, 165 days before the transfer: outside the search range, within the outer bound. S6 is listed in `outsideSearchRange`, not summed; the check stays `ABOVE_THRESHOLD` (31,300.00 by the lower bound) but is not final (`SOURCES_OUTSIDE_SEARCH_RANGE`). Had the upper bound been below 15 %, S6 would make the check `NOT_COMPUTABLE` instead of `NOT_ABOVE_THRESHOLD`.
- **The capitalised item:** S2 reclassified `CAPITALIZED` on this check, `USER_CONFIRMED`, with its performance: basis 11,305.00 (gross, §59B), start `PERFORMANCE_UNTIL` 2028-12-20 → **2028-01**, AfA 11,305.00 × 2 % = **226.10** in 2028 and in 2029. Today it would start 2029-01, with nothing in 2028. Its tax year stays 2029 (in 2029's `capitalized`), so `CAPITALIZED_YEAR_DIFFERS` (`startDate` 2028-12-20, `taxYear` 2029) is informative. Without the performance: `PERFORMANCE_DATE_MISSING`, the AfA `null` in every year.

### Not in VC-X-38 (pointers)

- **The window's start without `economicTransferDate`:** not computable (§58K, VC-X-34, migration 0066): no window, so nothing is measured; with the date §59F measures from it.
- **Maintenance paid from the Hausgeld** (question 16): VC-X-27, §58M (implemented): each line takes a performance as here (question 16: „Zeitpunkt die erbrachte Bauleistung; ohne Leistungsdaten manuelle Prüfung“); `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` now names only the unjudged lines.
- **Interest:** never part of the check, dated by its booking date (§59E open question 6) or its periods (VC-X-40).
- **Re-qualification of earlier years** (question 20): the derivation on read and the version comparison already show changed years; a receipt for the cash years is VC-X-28.
- **Separate assets:** `acquiredOn` stays the start; whether a later item of a movable asset should take its performance is `LATER_ITEM_TO_VERIFY`'s open point.
- **Release stages:** decided with VC-X-45 (§60A; the owner's decision A1 of 2026-11-01): a purchase with an open `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` or a `NOT_COMPUTABLE` anschaffungsnahe check (`PERFORMANCE_IN_WINDOW_UNKNOWN` and `SOURCES_OUTSIDE_SEARCH_RANGE` included) is at least stage 2; a running window alone does not raise the stage. A check that is above but only not final raises it through its capitalised items (stage 2), not by itself. Missing performance stays blocking at every stage (§60A).

### Open questions for review

1. **Where the performance lives.** **Proposal:** on the classification (split, withdrawal, use), beside `netAmount` and `anschaffungsnaheAcquisitionId`: one fact serves the check and §59B's items (which are derived from classifications, not stored), and a correction supersedes. **Alternative:** on the split itself (cash; a confirmed split is frozen and ADR-006 keeps tax facts off it), or a "measure" record of its own (one period for several sources, as §59E's record), more rows for the common case of one invoice per job. **Decided by the owner on 2026-11-02: the proposal.** On the classification: the period and the evidenced cumulative shares; a correction is a new classification.
2. **A period with progress points, or one date.** **Proposal:** `from`, `until` and up to five cumulative points (question 14 names Leistungsbeginn, Teilleistungen, Abnahme and the part up to the window's end); a single-day job is `from` = `until`. **Alternative:** one `performedOn` date (§58B's earlier proposal); simpler, but a measure across the window's end cannot be split, and every such case stays undecided. **Decided by the owner on 2026-11-02: the proposal, with evidenced shares** („belegte kumulierte Leistungsanteile“): a classification with points needs a source reference, and an estimated point is not an evidenced share ("The fact").
3. **A source without performance in the check.** **Proposal:** never dated by its booking date: `lower` 0, `upper` its amount, decided only where both bounds agree („ohne Leistungsdaten manuelle Prüfung“). **Alternative:** the booking date stands for the work for sources more than N days from both edges, flagged open; fewer undecided checks, but the report rejects the booking date as the measure („nicht automatisch Rechnungs-/Zahlungsdatum“). **Decided by the owner on 2026-11-02: the proposal.** Missing performance data are never replaced by booking data; the check works with lower and upper bounds.
4. **The read range for undated sources.** **Proposal:** 90 days before the transfer and 365 days after the window's end, as rule parameters; a source outside is not read. **Alternative:** 0 days before (the owner's decision of #169 kept for undated sources) and 90 after (today's strip), or no bound at all (every undated maintenance source of the property is undetermined for every check). **Decided by the owner on 2026-11-02, replacing the proposal in part:** 90 and 365 days stay the search range of the upper bound, but they never establish completeness or a final check, and no relevant source is dropped silently by its payment date. An undated source outside the range is listed (`outsideSearchRange`) and keeps the check from being decided by the upper bound (`SOURCES_OUTSIDE_SEARCH_RANGE`, "The check").
5. **Advance payments before the transfer.** **Proposal:** counted by their performance (question 14), revising the decision of #169 for dated sources. **Alternative:** keep #169 (a payment before the transfer never counts), so the check never reads before the window. **Decided by the owner on 2026-11-02: the proposal, made precise.** Advance payments count by the work actually performed; no automatic spread by calendar days.
6. **A measure begun before the transfer.** **Proposal:** only the part performed from the transfer day counts, by the progress points (the window is „taggenau ab Übergang“). **Alternative:** the whole measure counts when it is completed in the window, or none of it when begun before; one rule each, the report does not say. **Decided by the owner on 2026-11-02: the proposal, made precise.** Only the evidenced part performed from the transfer day counts; no automatic spread by calendar days.
7. **`final` for a check decided `NOT_ABOVE_THRESHOLD` by the upper bound.** **Proposal:** final (no source's treatment depends on the missing dates). **Alternative:** not final while any summed source is undated (question 16's „manuelle Prüfung“ read strictly), so every window year stays open until each repair is dated. **Decided by the owner on 2026-11-02, replacing the proposal:** a final decision by the upper bound requires complete sources (none outside the search range, none of §58B's reasons), and a final check never confirms the whole tax year ("The check").
8. **A source straddling the window's end, above 15 %.** **Proposal:** suggested `CAPITALIZED` as a whole with `PERFORMANCE_STRADDLES_WINDOW`: the person or the advisor decides; DE cannot classify part of a source. **Alternative:** a classification with a split treatment (the part up to the window's end `CAPITALIZED`, the rest `DEDUCTIBLE`), a new concept for §56 and §58C. **Decided by the owner on 2026-11-02, replacing the proposal:** the whole invoice is never suggested for capitalisation; the affected share is shown and an evidenced split is required, and a whole capitalisation on the check is refused (`PERFORMANCE_REQUIRED`, `STRADDLES_WINDOW`). The alternative's split treatment is not adopted by the decision; how the split is recorded is still open.
9. **The start year of a period across a year end.** **Proposal:** the year of `until`, flagged `PERFORMANCE_SPANS_YEAR_END` (open). **Alternative:** split the item into yearly parts by the progress points (each part starting in its own year), more exact and more components. **Decided by the owner on 2026-11-02, replacing the proposal:** multi-year work is not put into the completion year; without a reliable yearly allocation the item is not computable (`PERFORMANCE_SPANS_YEAR_END` as a reason). Whether evidenced year-end points are such an allocation is still open.
10. **A capitalised building item without performance.** **Proposal:** not computable (`PERFORMANCE_DATE_MISSING`), as §59C and §59D: „lieber nicht rechnen als falsch rechnen“. **Alternative:** computed by the booking year with an open flag (`PROVISIONAL`), which keeps today's figures visible but rests on the date the report rejects. **Decided by the owner on 2026-11-02: the proposal** (`PERFORMANCE_DATE_MISSING`).
11. **`subsequentCostStart.verified`.** **Proposal:** `true` with VC-X-38 (question 5 confirms the method, and the year now follows the performance), resolving `SUBSEQUENT_COST_START_TO_VERIFY`; `notBeforeOwnerStart` is this spec's reading, which the report's „stimmt (Jahresbeginn)“ covers. **Alternative:** keep `verified: false` until the advisor confirms `notBeforeOwnerStart` separately. **Decided by the owner on 2026-11-02, replacing the proposal in part:** `verified: true` for the confirmed rule (the start of the year in which the costs arise), documented apart from the open reading `notBeforeOwnerStart`, which keeps `verified: false` and is flagged where it moves a start (`SUBSEQUENT_COST_OWNER_START_TO_VERIFY`).
12. **A capitalisation on the check without performance.** **Proposal:** refused (`PERFORMANCE_REQUIRED`): capitalising on the check asserts that the work fell in the window. **Alternative:** allowed, judged by the source's date as today, the source then `undetermined` in the check. **Decided by the owner on 2026-11-02: the proposal** (`PERFORMANCE_REQUIRED`), also for a source straddling the window without an evidenced split.
13. **Existing classifications: no backfill.** **Proposal:** none; the user supersedes each relevant classification with its performance. **Alternative:** the migration copies nothing but the read offers the booking date as a suggestion in the meaning (`suggestedPerformance`, never used by a figure), which saves typing and invites a confirmation without looking at the invoice. **Decided by the owner on 2026-11-02: the proposal.** No backfill.

**Still open (owner)**, not answered by the decisions of 2026-11-02 (VC-X-38 implements the conservative reading named for each); **all nine decided by the owner on 2026-11-02, third round** (below):
1. ~~**Estimated progress**~~ (`progressEstimated`, „ggf. geschätzt“ in question 14) **decided 2026-11-02, third round (239-1): no.** An estimated point stays ignored and flagged; an estimate the advisor accepts is written down, and that writing is a source reference: the point is then evidenced, not estimated (a new classification with the point and its source reference). No special path for estimates. As implemented, no change.
2. ~~**Recording the evidenced split**~~ of a source straddling the window **decided 2026-11-02, third round (239-2): a split treatment on one classification**, the amounts from the evidenced points, as the parts in §59D: the part in the window `CAPITALIZED`, the rest `DEDUCTIBLE`. No cash correction (the cash is the cash, and a WEG withdrawal has none). This is **VC-X-38 Part 2** (planned, separate); until then the refusal stays (no capitalisation of a straddling source on the check, `PERFORMANCE_REQUIRED`, `STRADDLES_WINDOW`). **Implemented (VC-X-38 Part 2, migration 0062):** "As implemented (VC-X-38 Part 2)" below.
3. ~~**A yearly allocation of multi-year work**~~ **decided 2026-11-02, third round (239-3): not computed; an advisor question.** Whether the Herstellungskosten of a multi-year measure are depreciated per year of origin or from completion is a question of tax law (R 7.4 Abs. 9 EStR against the notion of completion); added to `docs/germany/beratungsfragen.md` §4. Until answered: not computable (`PERFORMANCE_SPANS_YEAR_END`), as implemented. **Answered on 2026-12-18 (E1, VC-X-110):** per year of origin from its January, evidenced by the state at 31 December ("Amendment: work across a year end, and the owner's start").
4. ~~**The outer bound and completeness**~~ **decided 2026-11-02, third round (239-4): the 3-year outer bound stays**, as the parameter `plausibleYearsFromSourceDate`. No person's statement of completeness now; if one ever comes, it belongs to the family of acknowledgements of §58E, not to the check itself. As implemented, no change.
5. ~~**`notBeforeOwnerStart`**~~ (for the advisor) **decided 2026-11-02, third round (239-5): yes, it stays `verified: false`** and flagged where it moves a start (`SUBSEQUENT_COST_OWNER_START_TO_VERIFY`); added to `docs/germany/beratungsfragen.md` §4. As implemented, no change. **Answered on 2026-12-18 (E2, VC-X-110):** confirmed; `verified: true`, the flag withdrawn ("Amendment: work across a year end, and the owner's start").
6. ~~**The ACC7 and ACC8 steps**~~ **decided 2026-11-02, third round (239-6): accepted, both deviations** ("As implemented (VC-X-38)" 11: ACC7 as proposed; ACC8's undated step on the item of 2027-12-30; ACC8's 2027 and 2028 final after recording in test wiring), **provided ACC8 also shows the refusal with the switch off** (to implement: VC-X-38 follow-up, below).
7. ~~**`CAPITALIZED_YEAR_DIFFERS` informative where the start comes from the performance**~~ **decided 2026-11-02, third round (239-7): yes, informative** when its `dateSource` is `PERFORMANCE_UNTIL`: the same level by state the owner decided for §58E question 6; `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` already does it. Replaces "As implemented (VC-X-38)" 4 (to implement: VC-X-38 follow-up, below).
8. ~~**The scope of `excluded`, `unclassified` and `outsideSearchRange`**~~ **decided 2026-11-02, third round (239-8): "As implemented (VC-X-38)" 3 accepted, with one addition:** an unclassified source beyond the search range but within the outer bound keeps the check open: `NOT_FINAL` with `UNCLASSIFIED_SOURCES`, listed under `unclassified` with the marker `beyondSearchRange`. Not `NOT_COMPUTABLE`, which stays reserved for the dated sources (to implement: VC-X-38 follow-up, below).
9. ~~**The `created_txid` column**~~ on `tax_classification` as the guard for the points **decided 2026-11-02, third round (239-9): yes**, acceptable; 0054 already uses the pattern. As implemented, no change.

These are the questions 239-1 … 239-9 of PR #239 (1–6 as listed above, 7–9 from the implementation). Not answered by the second round of 2026-11-02 (which answered PR #236–#238 only); **decided by the owner on 2026-11-02, third round** (chat; verbatim; cited as „Entscheidung des Projektinhabers, 2026-11-02“):
- **239-1:** „nein. Ein geschätzter Punkt bleibt ignoriert und geflaggt. Wenn der Berater einen Wert akzeptiert, schreibt er ihn auf, und dieses Schreiben ist eine Quellenangabe; der Punkt ist dann belegt, nicht geschätzt. Kein Sonderweg für Schätzungen.“
- **239-2:** „Teilbehandlung an einer Klassifikation, Beträge aus den belegten Punkten, wie die Teile in §59D: der Teil im Fenster `CAPITALIZED`, der Rest `DEDUCTIBLE`. Keine Kasse-Korrektur, die Kasse ist Kasse, und WEG-Entnahmen haben keine. Das ist VC-X-38 Teil 2; bis dahin bleibt die Ablehnung.“
- **239-3:** „nicht rechnen, Beratungsfrage ergänzen. Ob die Herstellungskosten einer mehrjährigen Maßnahme je Entstehungsjahr oder ab Fertigstellung abgeschrieben werden, ist eine Fachfrage (R 7.4 Abs. 9 EStR gegen den Fertigstellungsbegriff). In §4 der Beratungsfragen aufnehmen; bis zur Antwort nicht berechenbar.“
- **239-4:** „die 3-Jahres-Außengrenze bleibt als Parameter. Keine Vollständigkeitserklärung einer Person jetzt. Wenn je eine kommt, gehört sie in die Familie der Quittierungen aus §58E, nicht in die Prüfung selbst.“
- **239-5:** „ja, bleibt `verified: false` und geflaggt, wo es einen Start verschiebt. In §4 der Beratungsfragen aufnehmen.“
- **239-6:** „angenommen, beide Abweichungen. Dass 2027 und 2028 in der Testverdrahtung nach der Erfassung final werden, ist richtig, solange ACC8 auch die Ablehnung bei ausgeschaltetem Schalter zeigt.“
- **239-7:** „ja, informativ, wenn `dateSource` `PERFORMANCE_UNTIL` ist. Das ist dieselbe Stufe-nach-Zustand, die ich für §58E Frage 6 entschieden habe; `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` tut es schon.“
- **239-8:** „Abweichung 3 angenommen, mit einer Ergänzung. Eine unklassifizierte Quelle jenseits des Suchbereichs, aber innerhalb der Außengrenze, hält die Prüfung offen: `NOT_FINAL` mit `UNCLASSIFIED_SOURCES`, gelistet unter `unclassified` mit Marker `beyondSearchRange`. Nicht `NOT_COMPUTABLE`, das bleibt den datierten Quellen vorbehalten.“
- **239-9:** „ja, `created_txid` ist als Wächter für die Punkte in Ordnung; 0054 nutzt das Muster schon.“


### As implemented (VC-X-38)

Implemented as specified and decided, with migration **0058** (#237's 0057, VC-X-39, was merged first; Kysely's Migrator refuses a name sorting before an applied one). Productive AfA recording stays disabled; nothing here enables it, and no unconfirmed tax assumption reads as released: `notBeforeOwnerStart` keeps `verified: false` and is flagged where it moves a start. Tax-review citations: questions 5, 14 and 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). The points that differ from the text above, or that the text left to the implementation:

1. **The points' own transaction** (**confirmed by the owner on 2026-11-02, third round, 239-9:** „ja, `created_txid` ist als Wächter für die Punkte in Ordnung“). `tax_classification` gains `created_txid` (the inserting transaction, by default; `NULL` on every row before 0058, no backfill; guarded on insert, frozen), so 0058's append-only guard can refuse a point inserted by any other transaction, as 0054's parts. The spec names no such column.
2. **The read.** The repository reads every counting split and WEG source of the PropertyReference whose own date lies within the outer bound of any of its Acquisitions (one range, `checkRange`), and the pure check sorts them; a source with a performance in the window has its own date within that bound by the plausibility check on create.
3. **`excluded` and `unclassified` by the search range** (**accepted by the owner on 2026-11-02, third round, 239-8, with one addition to implement:** an unclassified source beyond the search range but within the outer bound is listed in `unclassified` with `beyondSearchRange` and keeps the check `NOT_FINAL` (`UNCLASSIFIED_SOURCES`); VC-X-38 follow-up, below). A source performed wholly outside is listed `PERFORMED_OUTSIDE_WINDOW` when its own date lies in the search range (not for every source within the outer bound, so `excluded` keeps to the sources near the window); an annually recurring source when its performance overlaps the window or, undated, its date lies in the search range; an `UNCLASSIFIED` source when its date lies in the search range (before: in the window, and the strip). An unclassified source beyond the search range is not listed in `outsideSearchRange` (it is not known to be a source of the check). **Implemented (VC-X-38 follow-up, 239-8 (Entscheidung des Projektinhabers, 2026-11-02)):** an `UNCLASSIFIED` source whose own date lies beyond the search range but within the outer bound is listed in `unclassified` too; every `unclassified` entry carries `beyondSearchRange` (`true` for such a source, `false` within the search range), the other lists carry no such key. It is never summed, never makes the check `NOT_COMPUTABLE` (`SOURCES_OUTSIDE_SEARCH_RANGE` stays the classified undated sources' reason) and keeps it `NOT_FINAL` by the existing reason `UNCLASSIFIED_SOURCES` (`unclassified` not empty), whatever the outcome. A source beyond the outer bound is not listed. No new reason, no new parameter: `DE_ANSCHAFFUNGSNAHE@1` and its pinned hash are unchanged.
4. **`CAPITALIZED_YEAR_DIFFERS` stays open** (**superseded by the owner's decision 239-7 of 2026-11-02, third round: informative where `dateSource` is `PERFORMANCE_UNTIL`; to implement: VC-X-38 follow-up**, below). The level of a code is the code's (`INFORMATIVE_CODES`), not its details, so it is open also where the start comes from the performance (the conservative reading); its `details` gain `startDate` and `dateSource` as specified, and the tax year is compared with the start's year (the performance's on a building, the item's date otherwise, as before). **Implemented (VC-X-38 follow-up, 239-7 (Entscheidung des Projektinhabers, 2026-11-02)):** `CAPITALIZED_YEAR_DIFFERS` is informative when `details.dateSource` is `PERFORMANCE_UNTIL`, open otherwise (`ITEM_DATE`, e.g. an exempt interest item whose tax year differs from its booking year). Depreciation decides it in one place (`flagIsOpen`, `schedule-review.ts`, a level by details beside `INFORMATIVE_CODES`, as `flagIsOpen` in `tax-year-review.ts` does for `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` and `CONSTRUCTION_PERIOD_TREATMENT_MIXED`), read by the component's and the owners' `calculationStatus`, the schedule's `review` (a code counted once per carrier, open where any of its flags there is open, so one code can be both open and informative), the recorded version's flag levels and the tax-year view's carried `level`. The year flags of the schedule merge each code across components and drop the details, so a year's `calculationStatus` and a recorded year flag's level are judged on the flags as raised, before the merge. The `details` and every figure are unchanged.
5. **The not-final reasons of a `NOT_COMPUTABLE` check.** `PERFORMANCE_IN_WINDOW_UNKNOWN` is named whenever the dates leave the sum open and the outcome is not `NOT_ABOVE_THRESHOLD`, so a check open by both §59D's basis and the dates names both. Where both are open, `notComputableReason` is §59D's when the basis's bounds alone leave the sum's lower or upper bound undecided (or the dates are exact), else `PERFORMANCE_IN_WINDOW_UNKNOWN`.
6. **`PERFORMANCE_DATE_MISSING` on the meaning** is carried from every check that lists the source (`undetermined`, `outsideSearchRange`) unless the check has no applicable rule, also when it is `NOT_COMPUTABLE`, so the source shows which date the check wants. A source straddling both edges carries two `PERFORMANCE_STRADDLES_WINDOW` flags (`START`, `END`); `PERFORMANCE_PROGRESS_ESTIMATED` has empty `details`.
7. **The plausibility parameter** (`plausibleYearsFromSourceDate`) is read from `DE_ANSCHAFFUNGSNAHE` on the source's date, else from its first version (a performance on a source before 2004 is still checked).
8. **Interest exempt by the item's line.** A building item with `taxCategory` in `subsequentCostStart.exemptTaxCategories` keeps its booking date (`ITEM_DATE`); the create's refusal of a performance on an interest split (`400 NOT_ALLOWED`) follows §59E's list (financial category or line), and 0058's CHECK refuses the interest lines.
9. **An item without a start** (`PERFORMANCE_DATE_MISSING`, `PERFORMANCE_SPANS_YEAR_END`) has `start.date` and `start.month` `null`; its parts are still derived on the share date so the owners are listed, their months never read. The record command refuses it by the existing check of a component without a first year (`SCHEDULE_NOT_COMPLETE`, the component and its reason named); no list of codes is added. The rule version of a building item is selected by the year of its start (the completion), else of its date.
10. **The component and the stored inputs** carry the period (`from`, `until`) only, never the points (the check alone reads them); the stored item inputs gain `performedFrom`/`performedUntil` only where the performance decided the start, so every other item's canonical JSON is unchanged. 0058's CHECK requires them exactly with `start_date_source` `PERFORMANCE_UNTIL`, and then `start_date` is `item_performed_until`.
11. **ACC7** (**both deviations accepted by the owner on 2026-11-02, third round, 239-6**, provided ACC8 also shows the refusal with the switch off: VC-X-38 follow-up, below) implements the proposal: the step "exactly 15 %" without performances is `NOT_ABOVE_THRESHOLD` by the upper bound (`sum` 0.00, `sumUpper` 12,600.00); with the Sonderumlage use `NOT_COMPUTABLE` (`PERFORMANCE_IN_WINDOW_UNKNOWN`, `sumUpper` 14,600.00); the four sources superseded with performances in the months of their dates give 14,600.00, `ABOVE_THRESHOLD`, "17.38". **ACC8:** the repair and the use get performances in their months, figures unchanged; the undated step is shown on the item of 2027-12-30 (2027 `PARTIAL`, `PERFORMANCE_DATE_MISSING`), not on the repair, because the repair's capitalisation on the check is refused without a performance. With `SUBSEQUENT_COST_START_TO_VERIFY` withdrawn, ACC8's 2027 and 2028 are final after version 3 (test wiring; productive recording disabled). **ACC8 with the switch off (VC-X-38 follow-up, 239-6 (Entscheidung des Projektinhabers, 2026-11-02)):** before version 3, the shipped default refuses the record through 2028 (`409 RECORDING_NOT_ENABLED`), nothing written (no version, no AuditRecord, no `Idempotency-Key`), and its views of 2027 and 2028 equal the test wiring's and are not `final` (2027 `DEPRECIATION_CHANGED_SINCE_RECORDED` and `DEPRECIATION_SCHEDULE_NOT_RECORDED` for the kitchen, 2028 `DEPRECIATION_SCHEDULE_NOT_RECORDED`); after version 3 the shipped default's views of 2027 and 2028 equal the final ones of the test wiring (the outcome follows from the versions, never from the switch).
12. **Field errors.** An amount not above the previous point's is `OUT_OF_RANGE` at `progress.i.amount`; `progressEstimated` missing with points `REQUIRED`. `PERFORMANCE_EVIDENCE_REQUIRED` answers with empty `details`.
13. **The follow-up's reading of "`false` on every other entry"** (§59F, "what follows" 2): every other entry of `unclassified`; `sources`, `excluded`, `undetermined` and `outsideSearchRange` carry no `beyondSearchRange` (an `outsideSearchRange` entry is beyond the search range by its list, and a key `false` there would read wrong). 239-1, 239-4, 239-5 and 239-9 need no change: an estimated point stays ignored and flagged, the outer bound stays the parameter, `notBeforeOwnerStart` stays `verified: false` and flagged, and `created_txid` stays the points' guard, each already pinned by the tests of §52 of the invariant suite.

### Decided on 2026-11-02, third round: what follows (VC-X-38 follow-up, VC-X-38 Part 2)

The answers to 239-1 … 239-9 (Entscheidung des Projektinhabers, 2026-11-02) are recorded under "Still open (owner)" above. VC-X-38 as implemented stays in force until the follow-up lands; nothing here changes code. Productive AfA recording stays disabled, and no unconfirmed tax assumption reads as released.

**Confirmed, no change** (the existing tests stand): **239-1** (an estimated point ignored and flagged; an advisor's acceptance is a written source, so a new classification with that point and its source reference); **239-4** (the outer bound stays the parameter `plausibleYearsFromSourceDate`, 3 years; no person's completeness statement now, and any later one belongs to §58E's acknowledgements, not to the check); **239-5** (`notBeforeOwnerStart` stays `verified: false`, `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` where it moves a start); **239-9** (`created_txid`). **239-3:** not computed (`PERFORMANCE_SPANS_YEAR_END` as a reason, unchanged) until the advisor answers the question added to `docs/germany/beratungsfragen.md` §4.

**VC-X-38 follow-up** (planned; backlog "VC-X-38 follow-up"):
1. **239-7, `CAPITALIZED_YEAR_DIFFERS` informative by state** (replaces "As implemented" 4): the flag is informative when its `details.dateSource` is `PERFORMANCE_UNTIL` (the start comes from the performance, so the year differing from the tax year is the intended outcome), and open otherwise (`dateSource` `ITEM_DATE` or `ACQUIRED_ON`: a `taxYear` override, the 10-day rule, the item's own date): the level follows the flag's state, as §58E question 6 decides and as `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` already does, not the code alone (`INFORMATIVE_CODES`). It leaves `review.open` and no longer keeps a year from `final` by itself; its `details` are unchanged. **Tests:** an item started by `PERFORMANCE_UNTIL` in another year than its tax year → `CAPITALIZED_YEAR_DIFFERS` informative, not in `review.open`, the year `final` where nothing else is open; the same item with a `taxYear` override (no performance start) → open, as today; both at the property and the owner level; the figures and money sums unchanged. **Mutations:** the flag informative for every `dateSource`; the flag open for `PERFORMANCE_UNTIL` again.
2. **239-8, an unclassified source beyond the search range** (adds to "As implemented" 3): an `UNCLASSIFIED` source whose own date lies beyond the search range (90 days before the transfer, 365 days after the window's end) but within the outer bound (`plausibleYearsFromSourceDate`, 3 years) is listed under the check's `unclassified` with the marker `beyondSearchRange: true` (`false` on every other entry), and keeps the check open: `NOT_FINAL` with `UNCLASSIFIED_SOURCES`. It is **not** `NOT_COMPUTABLE` (that stays reserved for the dated sources, and for §58B's and §59D's reasons) and never added to `sum` or `sumUpper` (unclassified, it is not known to be a source of the check); the outcome by the bounds is otherwise unchanged. A source beyond the outer bound is not listed, as today. Where `DE_ANSCHAFFUNGSNAHE@1` gains a parameter for it, it changes in place (the Phase-7 freeze is the first productive go-live) with its pinned hash updated explicitly in `frozen-rules.test.ts` and a counter-check. Not raising the stage by itself: `NOT_FINAL` is not A1's `NOT_COMPUTABLE` (§60A). **Tests:** an unclassified source 2 years after the window's end → listed with `beyondSearchRange: true`, the check `NOT_FINAL` with `UNCLASSIFIED_SOURCES`, not `NOT_COMPUTABLE`, `sum`/`sumUpper` unchanged; the same source classified `DEDUCTIBLE` without performance → `outsideSearchRange` as today; an unclassified source inside the search range → `beyondSearchRange: false`, as today; one 4 years after → not listed; the tax-year view's money sums unchanged; Realm isolation (another Realm's unclassified source never listed). **Mutations:** the marker dropped; the source not listed; the check `NOT_COMPUTABLE` for it; the check final despite it.
3. **239-6, ACC8 with the switch off:** ACC8 already shows the refusal for 2026 (`409 RECORDING_NOT_ENABLED`, no version, `DEPRECIATION_SCHEDULE_NOT_RECORDED` open; `phase-8-acceptance.e2e.test.ts`). The follow-up adds it where 2027 and 2028 become final after recording in test wiring: behind the shipped default (recording off) a record through 2028 is refused with `409 RECORDING_NOT_ENABLED` before any data access, nothing written (no version, no AuditRecord, no `Idempotency-Key`), and the views of 2027 and 2028 behind the switch off are not `final` with `DEPRECIATION_SCHEDULE_NOT_RECORDED` open, while their figures equal the test wiring's. **Mutation:** the switch-off read reporting the test wiring's recorded state (2027 final) turns it red.

**VC-X-38 Part 2** (planned, separate; backlog "VC-X-38 Part 2"; 239-2): **a split treatment on one classification** of a source straddling the window's end, with the amounts from its evidenced points, as the parts in §59D: the part performed in the window `CAPITALIZED` (on the check, `anschaffungsnaheAcquisitionId`), the rest `DEDUCTIBLE`. **No cash correction:** the cash split stays as it is (a WEG withdrawal has no cash to correct). It is a new concept for §56 and §58C (the view's per-treatment sums take parts of one classification) and needs its own specification and migration (the next free number at implementation). **Until it is implemented the refusal stays:** a whole capitalisation of a straddling source on the check is refused (`PERFORMANCE_REQUIRED`, `STRADDLES_WINDOW`), and the affected share is shown.

### As implemented (VC-X-38 Part 2)

Implemented with migration **0062: merge after #251 (VC-X-41 Part 2, 0061)**; Kysely's Migrator refuses a name sorting before an applied one. Decision 239-2 (Entscheidung des Projektinhabers, 2026-11-02); the split itself is question 14 of the tax review („bei fristüberschreitenden Maßnahmen die bis Fristende erbrachten Leistungen“, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01). Productive AfA recording stays disabled; nothing here enables it, and no unconfirmed tax assumption reads as released. The points the decision left to the implementation:

1. **The request.** `POST /api/v1/tax-classifications` takes **`partialTreatment: true`** (optional boolean; absent or `false`: as before). It is allowed only with `treatment` `CAPITALIZED` on an Erhaltung line (`MAINTENANCE`, `WEG_SPENDING`) and `anschaffungsnaheAcquisitionId` (else `400 NOT_ALLOWED_WITH_TREATMENT` at `partialTreatment`), and needs `performance` (else `400 REQUIRED` at `performance`). The person does not enter amounts: DE derives both parts from the evidenced points at the create („Beträge aus den belegten Punkten“), so a part can never disagree with its evidence. The classification's `treatment` stays `CAPITALIZED` (the capitalisation on the check, `treatmentRule` `DE_ANSCHAFFUNGSNAHE@1`); its parts say how much of the source it is.
2. **The parts**, as §59D's: **`treatmentParts`** `[{ position: 1, treatment: "CAPITALIZED", amount }, { position: 2, treatment: "DEDUCTIBLE", amount }]`, amounts of the source's amount (the split's amount, the withdrawal's or the use's unit share), both > 0 and summing to it exactly. The window part is the part in the window of §59F's check (`partInWindow`) when its bounds are equal; an estimated point is ignored (239-1), and nothing is spread by calendar days.
   - **Rounding (deterministic):** the points are stated in the amount used (`netAmount`, else the gross amount, §58B). Without `netAmount` the window part is exact, no rounding. With `netAmount` the gross window part is `gross × window part / netAmount`, rounded half-up to the cent once; the deductible part is the gross amount less it. Example: gross 11,305.00, net 9,500.00, 3,333.33 net in the window → 3,966.66 `CAPITALIZED`, 7,338.34 `DEDUCTIBLE`; 1.01 gross, 1.00 net, 0.50 in the window → 0.51 and 0.50. Both parts stay > 0 because the window part lies strictly between 0 and the amount used and the net amount never exceeds the gross.
3. **When it is accepted, and the remaining refusal** (§59F "Order of checks", after `OUTSIDE_WINDOW`, judged by the performance as before): a source performed **wholly in the window** with `partialTreatment` → `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE`, `reason` **`PARTIAL_TREATMENT_NOT_APPLICABLE`**, `cause` **`NOT_STRADDLING`** (it is capitalised whole, without parts). **Only a source straddling the window's end** (begun on or after the transfer date `S`, completed after `W`) is accepted, and **only when the evidenced points determine the part exactly**: an evidenced point with `through` = the window's last day (`W`). **A source begun before the transfer date** (across the start, or across both edges) is refused with `partialTreatment` even with points on `S − 1` and `W`: `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE`, `reason` `PERFORMANCE_REQUIRED`, `cause` **`STRADDLES_START`** (no `inWindow`), nothing written; 0062's guard refuses such a row past the repository too (owner's review of #252, see point 4). **The other refusal cause:** otherwise `422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE`, `reason` `PERFORMANCE_REQUIRED`, `cause` **`SPLIT_NOT_EVIDENCED`**, `details.inWindow: { lower, upper }` (the evidenced bounds of the window part, in the amount used): no point at the edge (a point on `W + 1`), points only around it, no points, or estimated points. The order within the partial treatment: `NOT_STRADDLING`, then (a rule without the parameter) `STRADDLES_WINDOW`, then `STRADDLES_START`, then `SPLIT_NOT_EVIDENCED`. Without `partialTreatment` a straddling source is still refused as a whole (`PERFORMANCE_REQUIRED`, `STRADDLES_WINDOW`). The parameter decides: a rule version without `performance.partialTreatment` keeps refusing (`STRADDLES_WINDOW`).
4. **The edge: the window's end only.** Across the end the part up to and including `W` is `CAPITALIZED` and the work after it `DEDUCTIBLE`, as 239-2 and question 14 of the tax review („die bis Fristende erbrachten Leistungen“) say. **The start is pending the owner's and the advisor's decision** (owner's review of #252): treating the work before the transfer date as `DEDUCTIBLE` would assert that it is deductible for the buyer, which nobody has confirmed (it may be acquisition cost instead); 239-2 and question 14 cover the window's end only. Until decided, a source begun before `S` (across the start, or across both edges) is refused with `partialTreatment` (`STRADDLES_START`, point 3) and stays refused as a whole (`STRADDLES_WINDOW`); its share stays shown with `PERFORMANCE_STRADDLES_WINDOW` (`edge: "START"`) and `splitRequired: true`. The question is open in `docs/germany/beratungsfragen.md` §4 („Arbeiten vor dem Übergang: beim Käufer sofort abziehbar oder Anschaffungskosten?“). A decision for the start changes the rule's `straddledEdge` (point 10) and 0062's link guard in a new migration.
5. **The check (§58B, §59F)** counts the source by its part in the window exactly as before: `DEDUCTIBLE` or partially treated, `sum`, `sumUpper` and the percentages are equal (the test compares both). The `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` flag of a straddling source carries `splitRequired: false` once a partial treatment on this check stands (`true` otherwise, also for a partial treatment on another Acquisition); it is still never suggested as a whole, and `PERFORMANCE_STRADDLES_WINDOW` stays. In the view's review the flag is informative on both parts (the classification's `treatment` is `CAPITALIZED`: the suggestion is followed).
6. **The tax-year view (§58C):** a counting source with a partial treatment is **two items**, one per part, each placed by its part's treatment: the window part in `capitalized`, the rest on its line (`MAINTENANCE` or `WEG_SPENDING`, in `subtotals.immediate`). Each item's `lineAmount` is its part's amount; `amount`, `date`, `taxYear` and `treatment` (the classification's, `CAPITALIZED`) are the source's; the new **`treatmentPart`** `{ position, treatment, amount }` is present on such items only. Each part is shared out to the owners on its own (the largest remainder per item, as every item), so the owners and `NOT_OWNED` sum to the property per part and per line; an owner's two parts together may differ by a cent from a share of the whole (as for any two sources). The view's item count includes both.
7. **The capitalised item (§59B):** the window part only, gross, with the view's per-part shares; its start by §59F's rule on the classification's performance: `START_OF_YEAR` of `performance.until`, `PERFORMANCE_SPANS_YEAR_END` (not computable) when the period crosses a year end. This is the conservative reading (the whole period's completion, not the edge; whether the window part's work counts as completed at `W` is PR question 2, beside 239-3's advisor question). Example: S3 (8,400.00, performed 2029-02-01–2029-04-15, point 2029-03-15: 5,600.00) → 5,600.00 `CAPITALIZED` from 2029-01, 112.00 in 2029; 2,800.00 deductible in its cash year 2029.
8. **No cash correction** (239-2: „die Kasse ist Kasse, und WEG-Entnahmen haben keine“): no cash row changes, the source's cash year, date and owners stay; a WEG withdrawal or use takes the parts of its unit share as classified.
9. **The database (0062):** `tax_classification.partial_treatment` (boolean, `false` by default, no backfill), with `tax_classification_partial_treatment` (only `CAPITALIZED` with the anschaffungsnahe link and a performance, on `MAINTENANCE`/`WEG_SPENDING`, never on a deposit, never with an election), frozen (0047's frozen trigger extended). `tax_classification_treatment_part` (`position` 1 `CAPITALIZED`, 2 `DEDUCTIBLE`, `amount` > 0), inserted only by the classification's own transaction (`created_txid`, as 0058's points), never changed or deleted; a deferred trigger checks at commit that a partial treatment has exactly both parts summing to the source's amount (the split's amount, the withdrawal's or use's unit share as classified) and any other classification none. 0058's `tax_classification_anschaffungsnahe` is replaced: a partial treatment needs a performance straddling the window's end (`performed_from` from `S` to `W`, `performed_until` after `W`); one begun before `S` is refused; every other link keeps 0058's rule. Whether the parts equal the evidenced points is the repository's check (it needs the rule), as the points against the amount used are. `down` refuses while a partial treatment exists. `up` does not refuse with recorded versions: no column of them changes (a component's basis is its line amount, now the part).
10. **The rule, in place:** `DE_ANSCHAFFUNGSNAHE@1` gains `performance.partialTreatment` `{ straddledEdge: "END", windowPart: "CAPITALIZED", rest: "DEDUCTIBLE", amountsFrom: "EVIDENCED_POINTS", grossWindowPart: "PRO_RATA_HALF_UP", cashCorrection: false, source }` and a change note in its `source`; the pinned hash in `frozen-rules.test.ts` updated explicitly (before 6f14e4ac…1c57; dadb1895…6587 without `straddledEdge`; now d4e797c4…9f45), with counter-checks that recompute both earlier hashes and that a changed parameter (also `straddledEdge`) changes it. The Phase-7 freeze point (the first productive go-live) is not reached.
11. **Responses and history:** `treatmentParts` on the classification and on both tax-meaning reads and the per-property list, present only on a partial treatment (every other classification and meaning keeps its shape); `treatmentPart` on the view's items of such a source only; `TAX_CLASSIFIED`'s metadata gains `treatmentParts`. A withdrawal of the partial treatment is a new classification superseding it (`TAX_CLASSIFICATION_SUPERSEDED`), as every correction. The idempotency fingerprint includes `partialTreatment` only when `true`, so a key stored before replays. No new route; `api-inventory.md` is unchanged.


### Amendment: work across a year end, and the owner's start (VC-X-110, implemented: migration 0082)

**Status:** specified on 2026-12-19; **decided on 2026-12-19**, all seven questions as proposed ("Decided" at the end of this subsection). **Open question 8** (a partially treated item, added after the decision on the review of 2026-12-19) **decided by the owner on 2026-12-20, as proposed** ("Decided (Entscheidung des Projektinhabers, 2026-12-20): open question 8" below); item 13 states the rule. **Implemented** with migration 0082 ("As implemented (VC-X-110)" at the end of this subsection), items 1–12 as written; item 13 as decided on 2026-12-20 implemented after it, without a migration ("As implemented (VC-X-110)" 10). It is pull request 3 of the order the owner decided on 2026-12-18 (`docs/development/owner-decisions.md` §9; [`germany/steuerrecherche-2026-12-18.md`](../../germany/steuerrecherche-2026-12-18.md), S-E1 and S-E2). Productive recording stays disabled and no stage is released; nothing here enables either.

**What it amends:** in this section, "Capitalised items start in the year of completion" (the bullets "A period across a year end" and "The confirmed rule and the open reading"), "The rules, in place" (`subsequentCostStart` of `DE_AFA_BUILDING_LINEAR@1`/`@2`), "Recorded versions and the fingerprint" (the stored inputs), and the decisions 239-3 and 239-5 of "Still open (owner)". The two questions 239-3 and 239-5 of `docs/germany/beratungsfragen.md` §4 are answered by E1 and E2 and marked answered there (open question 7, decided as proposed).

**Unchanged guarantees:**
- The anschaffungsnahe check (§58B, this section's "The check measures the performance", VC-X-38 Part 2) and `DE_ANSCHAFFUNGSNAHE@1`: not changed, not re-hashed.
- `performance` as a fact: its fields, the limit of 0–5 points, the evidence rule (`PERFORMANCE_EVIDENCE_REQUIRED`), `progressEstimated`, „never the booking date“. No new request field, no new route, no new status, no new refusal.
- An item without `performance` stays `PERFORMANCE_DATE_MISSING`. An item performed within one calendar year is computed exactly as today.
- The share date (`date`) still decides an item's owners and parts (§58C's per-item parts, P8-D8).
- The items of a separate asset (§59B, §59H) and interest (`exemptTaxCategories`) are not affected. §59H's `ADDITION_OWNER_START_TO_VERIFY` (beratungsfragen.md §11) stays open; it is not this section's flag.
- Money: an item's yearly parts sum to its amount exactly, per owner part and in total; no figure is estimated by DE.
- The record command keeps refusing a run whose item is not computable (`409 SCHEDULE_NOT_COMPLETE`).
- An item of a partially treated classification (`partialTreatment`, VC-X-38 Part 2) within one calendar year is computed exactly as today (item 13).

#### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-18 (the owner's decision file on the tax research of 2026-12-18; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18, zum Dokument mit Prüfsumme `60add355…65fc5`):

> **E1 „Trifft zu“ (239-3):** Mehrjährige nachträgliche HK am bestehenden Gebäude je Entstehungsjahr ab Jahresbeginn, belegt durch Leistungsstand zum 31.12.; Abschlagszahlungen und Bestellungen zählen nicht; Abnahme entscheidet nicht allein. **Entscheidung:** §59F-Änderung (VC-X-38-Folge): `PERFORMANCE_SPANS_YEAR_END` wird berechenbar, wenn `performance.progress` einen belegten Stand zum 31.12. enthält (Anteil je Jahr ab Jahresbeginn des jeweiligen Jahres); ohne Stand bleibt die Sperre mit Text „Leistungsstand zum 31.12. fehlt“. Spec zuerst, dann Code. Keine Schätzung durch DE.

> **E2 „Trifft nicht zu“ (01.01. vor Erwerb):** Für den am 01.07. erworbenen Anteil 6/12 der Jahres-AfA auf die erhöhte Basis; kein Beginn vor Erwerb, kein eigener Beginn im Oktober. Das bestätigt `notBeforeOwnerStart`. **Entscheidung:** `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` entfällt, `verified: true` in `DE_AFA_BUILDING_LINEAR@1`/`@2` in derselben Version (vor der ersten Freischaltung, §60 Frage 11), gepinnte Hashes ausdrücklich aktualisiert; Prüfliste 239-5 bestätigt.

#### As the code stands (main 2b69597)

- `services/de-backend/src/domains/depreciation/schedule-items.ts` (`deriveItemWorks`): a building's item whose `performance.from` and `performance.until` lie in different years gets the reason `PERFORMANCE_SPANS_YEAR_END` (`details: { from, until, classificationId }`), `startDate` `null`, and is not computed in any year.
- `domains/depreciation/capitalized-item.ts`: `CapitalizedItem.performance` carries `from` and `until` only; the points (`progress`) reach the check (`domains/taxation/performance.ts`), not the items.
- `domains/depreciation/item-part.ts` (`partOf`): with `notBeforeOwnerStart` an owner part's first month is the later of the start month and the month of the owner's tenure start. `schedule-items.ts` adds the open flag `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` (`details: { startYear, ownerStart }`) where this moves a start.
- `domains/depreciation/rules/de-afa-building-linear.ts`, both versions: `subsequentCostStart.spansYearEnd: 'NOT_COMPUTABLE'` and `notBeforeOwnerStart: { value: true, verified: false, source: 'api-design §59F (reading of this spec, not confirmed)' }`.
- Recorded versions (migration 0058): `depreciation_schedule_version_component.item_performed_from`/`item_performed_until`, with the CHECK that `start_date = item_performed_until` when `start_date_source = 'PERFORMANCE_UNTIL'`.
- Stages (§60A): a building's capitalised item raises `CAPITALIZED_ITEM` (stage 2).

#### The rule (decided)

**E1: work across a year end, by the evidenced state at 31 December**

1. **When it is computable.** An item of a building whose performance runs from a year `Y₀` to a later year `Yₙ` (`n ≥ 1`) is computable when, for **every** 31 December `D₀ … Dₙ₋₁` the period spans, the performance has an **evidenced point** with `through` exactly that day. Evidenced means as today: the classification has a source reference (enforced on write) and `progressEstimated` is not `true` (an estimated point is ignored, 239-1). A point on another day is not a state at 31 December; DE never interpolates or estimates one („Keine Schätzung durch DE“).
2. **The cumulative shares.** The point at `Dₖ` gives the cumulative share `cₖ = amount(Dₖ) / amountUsed` (an exact fraction), where `amountUsed` is the classification's amount used, as the points are recorded on it (`netAmount`, else the gross amount; §58B and "The fact"). `c₋₁ = 0` and `cₙ = 1`.
3. **The yearly parts.** Each owner part of the item (its basis `b`, §58C, as today) is split into one part per year: the cumulative amounts `Bₖ = b × cₖ` are rounded half-up to the cent (`B₋₁ = 0`, `Bₙ = b`), and the part of year `Yₖ` is `Bₖ − Bₖ₋₁`. The parts of an owner sum to `b` exactly; a refund (negative `b`) is rounded on its absolute value with the sign restored, as §58C's per-item parts are (`itemPartsOn`), so the rounding is symmetric. A year whose part is 0.00 has no part.
4. **The start of each part.** The part of year `Yₖ` starts `START_OF_YEAR` of `Yₖ` (R 7.4 Abs. 9 S. 1 und 3 EStR: „je Entstehungsjahr ab Jahresbeginn“), never before the owner's start (`notBeforeOwnerStart`, item 8). From its start it is computed exactly as an item of that year is today: the owner's purchase rate (§59B, B11), the owner's pool (`POOLED_BASIS`) and its own series (`PER_ITEM_SERIES`), §59G's remaining useful life where it applies.
5. **Without the state at 31 December** (a year end without a point, or covered only by an estimated point): the item stays not computable with `PERFORMANCE_SPANS_YEAR_END`, in every year, amounts `null`, never 0.00. Its `details` gain `missingYearEnds` (the days `Dₖ` without an evidenced point, ascending) and `estimatedYearEnds` (those of them covered by an estimated point, else empty). Its text in German, where a client shows one, is the owner's: **„Leistungsstand zum 31.12. fehlt“**. Advance payments and orders give no point (E1: „Abschlagszahlungen und Bestellungen zählen nicht“); only the state of the work does.
6. **The component.** One component per item, as today (its identity and `componentId` unchanged). Its `start` is the start of the first part (`START_OF_YEAR` of `Y₀`) with the new `dateSource` **`PERFORMANCE_YEAR_END_PROGRESS`** and `date` `D₀`. It gains **`yearParts`**: `[{ year, through, share, amount }]`, one entry per year with a part (`through` the point's day, `Yₙ`'s entry with `performance.until`; `share` the year's fraction `cₖ − cₖ₋₁`; `amount` the item's part of that year, the sum of its owners' parts), present only on such an item. `years` and `owners` sum over the parts as for any item.
7. **`CAPITALIZED_YEAR_DIFFERS`** compares the tax year with the year of the first part and is informative for `PERFORMANCE_YEAR_END_PROGRESS` as for `PERFORMANCE_UNTIL` (239-7).

**E2: never before the owner's own start, confirmed**

8. **`notBeforeOwnerStart` is confirmed.** It becomes `{ value: true, verified: true, source: "Steuerrecherche 2026-12-18, E2 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers, 2026-12-18" }`, with `legalBasis` „§ 7 Abs. 1 Satz 4, Abs. 4 EStG; R 7.4 Abs. 1–2, Abs. 9 Satz 3 EStR; § 11c Abs. 1 EStDV“. The calculation does not change: E2's example (Übergang am 01.07., Abnahme am 15.10.: 6/12 der Jahres-AfA auf die erhöhte Basis) is what `partOf` computes today.
9. **`SUBSEQUENT_COST_OWNER_START_TO_VERIFY` is withdrawn**, as `SUBSEQUENT_COST_START_TO_VERIFY` was with VC-X-38: never raised, removed from the flag lists; a part whose start the owner's tenure moves carries no flag.

**The rules, in place**

10. `DE_AFA_BUILDING_LINEAR@1` and `@2`, identical in both (the registry test asserts it), changed **in place** before the freeze point (the first productive enablement of recording; §60 open question 11, as E2's decision says: „in derselben Version (vor der ersten Freischaltung, §60 Frage 11)“):
    - `subsequentCostStart.spansYearEnd`: from `"NOT_COMPUTABLE"` to `{ method: "YEAR_END_PROGRESS", pointDay: "12-31", estimatedPoints: "NOT_EVIDENCED", rounding: "CUMULATIVE_HALF_UP_PER_OWNER_PART", missing: "NOT_COMPUTABLE", legalBasis: "R 7.4 Abs. 9 Satz 1 und 3 EStR; § 255 Abs. 2 HGB", source: "Steuerrecherche 2026-12-18, E1 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers, 2026-12-18" }`;
    - `subsequentCostStart.notBeforeOwnerStart`: as item 8.
    - The pinned hashes in `frozen-rules.test.ts` are updated explicitly in the same commit, each with a comment naming E1 and E2 and the hash before; a counter-check per new parameter (each value of `spansYearEnd` moves the hash; `notBeforeOwnerStart.verified` moves it; `effectiveTo` does not). `registry.test.ts` and the `/tax-rules` golden entry follow.
    - No other rule changes (`DE_ANSCHAFFUNGSNAHE@1`, `DE_AFA_MOVABLE_LINEAR@1`, `DE_RECORDING_STAGES@1` unchanged).

**Recorded versions and stages**

11. **Stored inputs:** a component of `PERFORMANCE_YEAR_END_PROGRESS` stores its year parts (`year`, `through`, the share as numerator and denominator) and the amount used, so `computeSchedule(storedInputs)` re-derives the same parts; the input fingerprint covers them from the first part's year. A superseding classification with another point at 31 December changes the fingerprint from the earlier of the two first years (`INPUTS_CHANGED`). 0058's CHECK is widened to the new `start_date_source`, with `start_date` the first point's day.
12. **Stage:** such an item raises `CAPITALIZED_ITEM` (stage 2) as any building item; no new criterion (open question 5).

**A partially treated item (open question 8, decided as proposed on 2026-12-20)**

13. **Normalised to its capitalised part.** An item whose classification has `partialTreatment` (VC-X-38 Part 2) enters with only its `CAPITALIZED` part, the work up to the window's end `W` (`domains/taxation/capitalized-items.ts`: `partAmountOf(meaning.treatmentParts, 'CAPITALIZED')`), while its performance is the whole classification's, beyond `W`. Across a year end it is computed on that part: `cₖ = min(amount(Dₖ), amount(W)) / amount(W)`, where `amount(W)` is the evidenced amount at `W` that VC-X-38 Part 2 derives the part from; only the year ends before `W` are required (`Yₙ` is the year of `W`, and its part's `through` is `W`); everything else as items 2–7 and 11 (the share applied to the item's gross basis, the capitalised part). With no year end before `W` the capitalised work lies in one calendar year and is computed as an item of that year completed at `W` (one part, from January of that year). Within one calendar year a partially treated item is computed as today. *Until the decision* such an item stayed not computable (`PERFORMANCE_SPANS_YEAR_END` with `details: { from, until, classificationId }` only); item 2's share on the whole amount used would put a wrong amount into each year (the example in "Edge cases").

#### Edge cases (decided)

- A period from 2027-10-01 to 2028-03-31 with a point at 2027-12-31: two parts, 2027 and 2028, both from January of their year.
- A period over two year ends (2027-11 to 2029-02) with a point at 2027-12-31 only: not computable, `missingYearEnds: ["2028-12-31"]`.
- A point at 2027-12-30 instead of 2027-12-31: not a state at 31 December; `missingYearEnds: ["2027-12-31"]`.
- A point at 2027-12-31 with `progressEstimated: true`: `missingYearEnds` and `estimatedYearEnds` both `["2027-12-31"]`.
- An owner who acquires on 2027-07-01 for work 2027-10-01 to 2028-03-31: the 2027 part from July 2027 (6/12), the 2028 part from January 2028; no flag.
- An owner who sells on 2028-06-30: both parts belong to the owners on the share date (§58C, unchanged), each ending with that owner's pool.
- A period over more than five year ends cannot have the points (0–5): not computable, listed (open question 6).
- A partially treated item (item 13): work 2028-11-01 to 2029-04-30, amount used 9,000.00, evidenced points 3,000.00 at 2028-12-31 and 6,000.00 at the window's end `W` in March 2029; the capitalised part is 6,000.00. It is computed on the capitalised part (item 13, open question 8 decided): 1/2 and 1/2, so 3,000.00 for 2028 and 3,000.00 for 2029, the evidenced figures. Item 2 on the whole amount would give 2,000.00 for 2028 and 4,000.00 for 2029.

#### Effect on existing data, clients and tests

- No stored row changes; no backfill. An item whose classification already holds evidenced points at each 31 December becomes computable on read; its figures appear in years that showed `null`.
- `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` disappears from reads where it stood; its open entry in `review.open` goes with it.
- ACC7 is not affected (the check is unchanged). ACC8: the implementation states whether one of its items spans a year end; any changed figure or flag is updated explicitly in the pull request with the reason.
- The cockpit shows no AfA schedule today; no client change.

#### Tests the implementation needs

- Domain (`schedule-items-performance.test.ts` or a new file): the edge cases above, each with exact figures; the per-owner sums of the parts equal the owner's basis; a refund; a zero part dropped; `yearParts` and `start` as item 6; `CAPITALIZED_YEAR_DIFFERS` informative for the new `dateSource`; E2's example (6/12 in the year of the transfer) without any flag.
- `frozen-rules.test.ts`: the new pins and the counter-checks of item 10; `registry.test.ts`; the `/tax-rules` golden entry.
- Recorded versions (DB, with the switch on in test-only construction): a version of such an item stores and re-derives the parts; a superseding classification with another point at 31 December shows `INPUTS_CHANGED` from the right year; the widened CHECK refuses a mismatching start date and accepts the right one (counter-check); `down` of the migration refuses while a version stores a year part.
- The record command still refuses `PERFORMANCE_SPANS_YEAR_END` (`409 SCHEDULE_NOT_COMPLETE`).
- A partially treated item (item 13): the edge case above computed on its capitalised part (3,000.00 and 3,000.00), recorded and re-derived; a year end before `W` without a point keeps it not computable; within one year it is computed as today.
- The owner's two checks ("Decided"): an owner from 2027-07-01 with work 2027-10 to 2028-03 gets exactly 6/12 for the 2027 part; a superseding classification with another point at 31 December changes the fingerprint from the earlier of the two first years.

#### Mutations (each alone must turn a test red)

1. A point on 30 December accepted as the state at 31 December.
2. An estimated point accepted.
3. A missing year end ignored (the item computed from the points it has).
4. A part started in the year of `until` instead of its own year.
5. The parts rounded per year instead of cumulatively (the owner's sum off by a cent in a chosen case).
6. The ratio taken on the gross amount when the points are on `netAmount`.
7. `notBeforeOwnerStart` ignored for a later year part (the 2027 part from January for an owner from July).
8. `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` still raised.
9. `notBeforeOwnerStart.verified` left `false` (the frozen-rule pin).
10. `missingYearEnds` without the estimated year end, or `estimatedYearEnds` empty when one is estimated.
11. The year parts left out of the stored inputs or the fingerprint.
12. A partially treated item across a year end computed (item 13): the share taken on the whole performance instead of the capitalised part.

#### Migration

The next free number at implementation: the widened CHECK of 0058 and the stored year parts of a version component. `down` refuses while a recorded version stores a year part; else it restores 0058's CHECK verbatim.

#### Release note

With the code pull request (CHANGELOG, Changed): building items whose work spans a year end are computed from the evidenced state at 31 December; `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` no longer appears. Recording stays disabled.

#### Open questions (for the owner)

1. **The day of the point.** **Proposal:** exactly 31 December. A contractor's statement written later about the state at 31 December is entered with `through` 31 December (the day of the state, not of the document), and the document is the source reference. **Alternative:** accept points from a few days around the year end as the state at 31 December; DE would then decide which point stands for which year end, which is an estimate in disguise.
2. **The basis of the share.** The points are recorded on the amount used (`netAmount` if given), the item's basis is gross. **Proposal:** apply the share `cₖ` to the gross basis (item 2). **Alternative:** require points recorded on the gross amount for an item; a classification with `netAmount` would then need a second set of points.
3. **The rounding.** **Proposal:** cumulative half-up per owner part (item 3): each owner's parts sum to their basis, and the item's part of a year is the sum of its owners'. **Alternative:** split the item's amount per year first (cumulative half-up), then each year's part by §58C's largest remainder over the owners; the item's yearly parts are then exact, an owner's sum may differ from their basis by a cent.
4. **The shape of the component.** **Proposal:** one component per item with `yearParts` (item 6): identity, links and fingerprints keep their key. **Alternative:** one component per year part; a new identity per part, more change in the versions and the stage read.
5. **The stage.** **Proposal:** no new criterion; such an item is a building's capitalised item, stage 2, under the confirmed rule (E1). **Alternative:** a new criterion `CAPITALIZED_ITEM_YEAR_PARTS` at stage 3 until a real case has been walked through.
6. **More than five year ends.** **Proposal:** keep 0–5 points; a measure over more than five year ends stays not computable and is listed. **Alternative:** raise the limit (the check's points and the items' points are the same field, so the API and the check change too).
7. **beratungsfragen.md §4, 239-3 and 239-5.** **Proposal:** marked answered in this pull request („beantwortet durch die Steuerrecherche vom 18.12.2026, E1 und E2; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18“), with what the software will do and „umgesetzt mit VC-X-110“ added by the code pull request. **Alternative:** leave them as they are until the code is merged.
8. **A partially treated item across a year end** (added after the decision of 2026-12-19, on the review of 2026-12-19; item 13). Its capitalised part is the work up to the window's end `W`; its performance runs beyond `W`. **Proposal:** normalise to the capitalised part: `cₖ = min(amount(Dₖ), amount(W)) / amount(W)`, where `amount(W)` is the evidenced amount at `W` that VC-X-38 Part 2 already derives the part from; only the year ends before `W` are required (`Yₙ` is the year of `W`); everything else as items 2–7. In the example it gives 3,000.00 for 2028 and 3,000.00 for 2029, the evidenced figures. It is a pull request of its own after the code of VC-X-110 (spec amendment and code), so the code of items 1–12 is not held up. **Alternative:** keep such items not computable for good and list them; the person then splits the classification by hand. Until decided: item 13.

#### Decided (Entscheidung des Projektinhabers, 2026-12-19)

All seven questions **as proposed**. The owner's words (verbatim):

> Alle sieben wie vorgeschlagen. Kurz die Gründe, damit sie in den Abschnitt können:
>
> 1. **Tag des Leistungsstands: genau der 31. Dezember.** Ein später erstelltes Dokument über den Stand zum 31.12. wird mit `through` 31.12. erfasst, das Dokument ist der Beleg. Punkte „um den Jahreswechsel herum“ wären eine Schätzung durch DE, die E1 ausschließt.
> 2. **Anteil auf die Bruttobasis.** Der Leistungsstand ist ein Fortschrittsverhältnis; es gilt für Netto und Brutto gleich. Ein zweiter Satz Punkte für Brutto wäre dieselbe Zahl noch einmal.
> 3. **Rundung kumuliert halb-auf je Eigentümeranteil.** Die Summe je Eigentümer muss seiner Basis entsprechen; das ist die Größe, die in dessen Erklärung steht. Ein Cent Abweichung im Jahresanteil des Postens ist unschädlich, einer in der Eigentümersumme nicht.
> 4. **Eine Komponente je Posten mit `yearParts`.** Identität, Verknüpfungen und Fingerprint bleiben; eine Identität je Jahresanteil brächte Änderungen in Versionen und Stufenlesen ohne fachlichen Gewinn.
> 5. **Keine neue Stufe.** E1 ist bestätigt; der Posten ist ein aktivierter Posten des Gebäudes, Stufe 2. Stufe 2 verlangt ohnehin den Lauf der echten Jahresabrechnung, bevor sie freigegeben wird.
> 6. **0 bis 5 Punkte bleiben.** Eine Maßnahme über mehr als fünf Jahreswechsel kommt im Bestand nicht vor; wenn doch, wird sie gelistet und nicht gerechnet.
> 7. **239-3 und 239-5 in diesem PR als beantwortet markieren,** mit der Formel „beantwortet durch die Steuerrecherche vom 18.12.2026, E1 und E2; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18“ und dem Hinweis, was die Software tun wird; „umgesetzt mit VC-X-110“ ergänzt der Code-PR.
>
> Zwei Prüfpunkte für den Code-PR, keine Spec-Änderung: Der Randfall „Erwerb 01.07.2027, Arbeiten 10/2027 bis 03/2028“ muss für den Anteil 2027 genau 6/12 ergeben, das ist das E2-Beispiel. Und der Fingerprint muss sich ab dem früheren der beiden ersten Jahre ändern, wenn eine ersetzende Klassifikation einen anderen 31.12.-Punkt trägt (Punkt 11), mit Test.

So the rule items 1–12 stand as written. Question 8 came up after this decision (the review of 2026-12-19) and is open; until it is decided, item 13 keeps a partially treated item as today. Question 7 is done in this pull request (`docs/germany/beratungsfragen.md` §4, 239-3 and 239-5); the code pull request adds „umgesetzt mit VC-X-110“ there.

**Two checks for the code pull request** (the owner's, no change of this specification), added to "Tests the implementation needs":
- the edge case "an owner who acquires on 2027-07-01 for work 2027-10 to 2028-03": the 2027 part gives exactly 6/12 of its year's AfA (E2's example);
- a superseding classification with another point at 31 December changes the fingerprint from the earlier of the two first years (item 11), with a test.

#### Decided (Entscheidung des Projektinhabers, 2026-12-20): open question 8

Open question 8 **as proposed**. The owner's words (verbatim, chat of 2026-12-20):

> Frage 8 wie vorgeschlagen, Go für den Merge von #530

So item 13 states the proposal as the rule: a partially treated item across a year end is computed on its capitalised part, `cₖ = min(amount(Dₖ), amount(W)) / amount(W)`, only the year ends before `W` required. It is implemented in a pull request of its own after the code of items 1–12 (#530), as the proposal said; no migration (0082's columns and CHECKs hold it).

#### As implemented (VC-X-110)

Items 1–13 as written; migration **0082** (`0082_schedule_version_year_parts`). Productive recording stays disabled and no stage is released.

1. **The points reach the items.** `domains/taxation/capitalized-items.ts` (`performanceProgressOf`) hands each item its evidenced points, whether they are estimated, the amount used (`netAmount ?? amount`) and whether the classification has `partialTreatment`; `domains/depreciation/capitalized-item.ts` carries them as `performanceProgress` (Depreciation still imports nothing from Taxation).
2. **The year plan** (`domains/depreciation/year-parts.ts`, `yearPlanOf`): the year ends `Dₖ` of the period; a point with `through` exactly 31 December and `progressEstimated` false for each, else `missingYearEnds` and `estimatedYearEnds` (items 1, 5); `cₖ = amount(Dₖ) / amountUsed`, the last 1 (item 2). A partially treated item reaches it normalised to its capitalised part (item 10 below); only when its `W` is not identified does it return no plan and keep `details: { from, until, classificationId }`.
3. **The parts** (`splitBasis`, `schedule-items.ts`): each owner part of §58C split by the cumulative shares, half-up on the absolute value with the sign restored, the last part the remainder, a 0.00 part dropped (item 3); each part from January of its year and never before the owner's start (item 4, `notBeforeOwnerStart`). The component (`item-component.ts`) groups the parts per owner again: one owner entry with the owner's basis and the earliest first month; `yearParts` `[{ year, through, share, amount }]`, `amount` the sum of the item's parts of that year, so the parts sum to the item's amount; `start` with `PERFORMANCE_YEAR_END_PROGRESS` and `date` `D₀` (item 6). `CAPITALIZED_YEAR_DIFFERS` is informative for it (`schedule-review.ts`, item 7).
4. **The confirmed reading:** `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` is no longer raised (item 9); the tests that listed it as an open code or as a sample flag no longer do.
5. **The rules in place** (item 10): `DE_AFA_BUILDING_LINEAR@1`/`@2` with `spansYearEnd` and `notBeforeOwnerStart` as written; pinned hashes @1 `8415e76c…3514` (before `29152945…9ceb`) and @2 `982fab02…6728` (before `1e2d671e…19e1`), each with a comment; a counter-check that the former values reproduce the former hashes and that each new value moves the hash (`effectiveTo` does not); `registry.test.ts` and the `/tax-rules` golden entry (`query-parameters-golden/before-vc-x-61.json`) follow. No other rule's hash moves.
6. **Recorded versions** (item 11, migration 0082): `depreciation_schedule_version_component` gains `item_year_parts` (`jsonb`, `{ year, through, shareNumerator, shareDenominator }`) and `item_amount_used`; one stored part per owner (its whole basis, its earliest first month) and one entry per owner and year. `computeSchedule(storedInputs)` splits each stored owner part again by the stored shares. The input fingerprint covers the year parts and the amount used. The CHECK `depreciation_schedule_version_component_year_parts` (set together, exactly with the new source, only on an item, 2–6 entries, the amount positive with at most two decimals) and 0058's CHECK widened (`start_date` 31 December of `item_performed_from`'s year, the period across a year end). `down` refuses (`23514`) while a version stores year parts, else restores 0058's CHECK verbatim. The version read (`GET …/schedule-versions/{versionId}`) shows the stored inputs as it shows every stored input: `inputs.yearParts` and `inputs.amountUsed` (money) on such an item.
7. **Stage** (item 12): unchanged; such an item raises `CAPITALIZED_ITEM` (stage 2). The record command refuses an item without its state (`409 SCHEDULE_NOT_COMPLETE`).
8. **ACC8:** none of its items spans a year end; no figure or flag of ACC8 changes.
9. **Tests:** `domains/depreciation/schedule-year-parts.test.ts` (the edge cases with exact figures, the owner's two checks, the E2 case recorded and re-derived from its stored inputs, an item over two year ends with three parts and a not-owned half, the rounding, the stored inputs and the fingerprint), `schedule-items-performance.test.ts` (the spanning reason with its new details, the start moved without a flag), `infrastructure/postgres/schedule-version-year-parts-schema.test.ts` (0082's CHECKs with counter-checks, `down` refused and restored, `up` again), `performance-year-end.e2e.test.ts` (over HTTP: the two parts, recorded with the switch on in test wiring and re-derived, another point changes 2027 with `INPUTS_CHANGED`, no point and the record refused), `frozen-rules.test.ts`. Each of the twelve mutations turns a test red (listed in the pull request).
10. **Open question 8, decided 2026-12-20** (item 13; its own pull request after #530, no migration). Taxation hands Depreciation a partially treated source across a year end normalised to its capitalised part (`domains/taxation/capitalized-items.ts`, `capitalizedPerformanceOf`): the period `from … W`, the evidenced points up to `W`, and `amount(W)` as the amount used, so `yearPlanOf` gives `cₖ = amount(Dₖ) / amount(W)` and requires only the year ends before `W` (`Dₖ < W`, so the minimum is `amount(Dₖ)`). `W` and `amount(W)` are the evidenced point the stored capitalised part was derived from: the one point whose gross part (`grossPartOf`, the rule's `PRO_RATA_HALF_UP`, now shared with `partialTreatmentParts`) equals that part; the points ascend strictly and the amount used is at most the gross amount, so at most one point matches. Without a match (a part no point gives) the source keeps `partial` and stays not computable as before. With `W` in the first year the item is one of a calendar year, completed at `W` (`PERFORMANCE_UNTIL`, `start` `W`). The stored version keeps `item_performed_until` `W` and `item_amount_used` `amount(W)` (0082's CHECKs hold). A source within one calendar year, or without a partial treatment, is unchanged. No rule changes and no hash moves. Tests: `domains/taxation/capitalized-items-partial.test.ts` (§59F's example, a net amount, points after `W`, a missing year end before `W`, `W` in the first year, the unchanged cases), `partial-treatment-year-end.e2e.test.ts` (over HTTP: 3,000.00 and 3,000.00 from January 2028 and 2029, recorded with the switch on in test wiring and re-derived from the stored inputs). Mutations (each red): the amount used left the whole amount (mutation 12), the period not cut at `W`, the points after `W` kept, no normalisation, a partially treated source within one year normalised.

---

# 59G. The Shorter Useful Life from the Evidence, and Later Costs over the Remaining Useful Life (VC-X-41, Part 1 implemented: migration 0056; Part 2: migration 0061)

**Status:** specified and decided (the owner's decisions of 2026-11-02, both rounds, below). **Part 1 (the guard) implemented** (VC-X-41 Part 1, migration 0056; deviations in "As implemented (VC-X-41 Part 1)" at the end of this section); **the second round of 2026-11-02 (238-3, 238-5) is implemented** (VC-X-41 follow-up, #244, migration 0059; "As implemented (VC-X-41 Part 1)" 1, 6, 10, 13; the decisions in "Decided on 2026-11-02, second round: what follows" at the end of this section); **Part 2 implemented** (VC-X-41 Part 2, #251, migration 0061; "As implemented (VC-X-41 Part 2)" at the end of this section); recording stays disabled. **Part 1 first, as an implementation of its own.** Part 2 was blocked until the four points the owner named („vor Teil 2 fachlich klären“) were clarified; **the owner decided them, and open question 5, on 2026-11-02 (chat; "Decided by the owner on 2026-11-02 (chat): Part 2" below, open questions 2, 4, 5, 8 and 11, and "Decided on 2026-11-02 (chat): what follows for Part 2" at the end of this section)**, and Part 2 implements them (VC-X-41 Part 2, #251). **Part 2 lands before the first enablement of stage 1** (the owner's decision on the order, below): it changes `shorterUsefulLife.fromEvidenceYear` and `subsequentCostRate.shorterLife`, which freeze with the AfA rules at the first enablement. **Migration:** Part 1 is **0056** (0053–0055 are taken by §59C, §59D and §59E; it merges before VC-X-39's 0057, since Kysely's Migrator refuses a migration whose name sorts before one already applied). It amends:
- §59: what `evidence.date` and `usefulLifeYears` of a shorter-life entry mean, the Stichtag stored apart (`evidence.valuationDate`) and a release note (`releaseNote`), and when an entry is shorter;
- §59A: the rate of a year for a purchase with a confirmed shorter life, the residual value from the evidence year, and the withdrawal of `USEFUL_LIFE_START_TO_VERIFY`;
- §59B: the rate and the end of a later cost in the pool of such a purchase, and the withdrawal of `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`;
- §60: the stored inputs, the fingerprint and the pinned hashes;
- §58C: the gaps and the review table (codes withdrawn and added, below);
- the parameters of `DE_AFA_BUILDING_LINEAR@1` and `@2`, in place.

The bands and thresholds of S. 2, the start and the first year, the owners' bases, the cumulative rounding, the tenure, the disposal year, the share reduction, §59C's method gate, §59D's basis, §59F's start of a capitalised item and the separate assets are unchanged.

**Why:** the tax review of 2026-11-01 (`docs/germany/pruefbericht-2026-11-01.md`), questions 8 and 9 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01).
- **Question 8**, „Kürzere tatsächliche ND“, rated „Nur unter folgenden Voraussetzungen“: the thresholds < 33 / < 50 / < 40 are correct; „bisherige AfA ins Restvolumen, Gutachten-Stichtag nicht beliebig rückwirkend; eigene, dokumentationspflichtige Methode mit Freigabevermerk“. Its comparison column reads „teilweise / **abweichend** bei späterem Nachweis“.
- **Question 9**, „Nachträgliche HK bei kürzerer ND“, rated **„Berechnung muss geändert werden“**, „wenn der frühere Satz immer unverändert bleibt: Restwert + HK über die Restnutzungsdauer; R 7.4 Abs. 9 S. 2 erlaubt die Vereinfachung, zwingend ist sie nicht“. Its comparison column reads „**abweichend**“.
- **The reading** taken here: a shorter useful life is not applied arbitrarily retroactively. When the evidence is dated after the first year, the AfA so far stays at the band rate and goes into the residual value, and from the evidence's year the residual value is spread over the remaining useful life. With later costs on such a purchase, the residual value plus the costs run over the remaining useful life; keeping the old rate is an allowed simplification, not a must.
- The report lists `USEFUL_LIFE_START_TO_VERIFY` and `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY` under „Nicht auflösbar, weil die Antwort DE widerspricht“, and its P1 item „Kürzere ND mit Nachweisen und Restwertrechnung“ as „teilweise (Nachweis ja, Restwert nein; VC-X-41)“. Its section F puts the shorter useful life in **stage 3** („Spezial“). The confirmation covers the legal statements, not DE's calculation (the report's own reservation).

**The owner's decisions this section builds on:**
- **Decided by the owner on 2026-11-02** (verbatim; each mapped to the open questions below, and the body rewritten where it differs from the earlier proposal):
  - „Zuerst Teil 1 umsetzen: automatische Rückrechnung verhindern; spätere Nachweise bis zur unterstützten Restwertberechnung nicht berechenbar.“ (question 1)
  - „Dokumentdatum und Bewertungsstichtag getrennt speichern; Bestandsdaten nicht still umdeuten.“ (question 6)
  - „Teil 2 verwendet den nachvollziehbar fortgeschriebenen Restwert nach bisheriger AfA. Keine rückwirkenden Änderungen durch neue Rundungslogik.“ (question 3)
  - „Zunächst nur die bestätigte Restnutzungsdauer-Methode unterstützen; keine automatische Methodenwahl.“ (question 7)
  - „Kosten nach Ablauf der belegten Nutzungsdauer bleiben ohne neue Klärung nicht berechenbar.“ (question 9)
  - „Spätere Nachweise benötigen `ADVISOR_CONFIRMED`, Beleg und Freigabevermerk.“ (question 10)
  - „Vor Teil 2 fachlich klären: Januar-/Monatsbeginn der Umstellung, Schwellenprüfung bei spätem Nachweis, Einbeziehung vorhandener Kostenbestandteile und Abweichungen zwischen erklärter und errechneter AfA.“ (questions 2, 4, 8 and a new question 11: open, blocking Part 2; **all four decided by the owner on 2026-11-02, Part 2 round**, below)
- **Decided by the owner on 2026-11-02, second round** (chat; verbatim; the questions of PR #238, numbered 238-1 … 238-6; cited as „Entscheidung des Projektinhabers, 2026-11-02“; the body is rewritten to them, and "As implemented (VC-X-41 Part 1)" marks what they replace):
  - **238-1** (refuse a `releaseNote` unless `ADVISOR_CONFIRMED`?): „annehmen, wie heute. Der Vermerk darf vor der Beraterbestätigung erfasst werden und zählt erst mit `ADVISOR_CONFIRMED`; die Reihenfolge der Erfassung soll nicht vorgeschrieben sein.“
  - **238-2** (a named `advisorPartyId` for the release?): „nein. `ADVISOR_CONFIRMED` reicht, es gibt keine Beraterrolle im MVP (§57).“
  - **238-3** (the asset's `sourceReferences` as the release's evidence?): „nur der eigene Beleg des Eintrags. Ein kürzere Nutzungsdauer braucht ein konkretes Gutachten mit Datum; die allgemeinen Quellen des Assets haben keines, und 238-5 setzt das Belegdatum voraus. §59G entsprechend ändern.“
  - **238-4** (refuse a late evidence that is not released at create and amend?): „annehmen, wie heute. Fakten werden erfasst, die Berechnung lehnt ab; das Übergangsdatum kann sich noch ändern.“
  - **238-5** (a Stichtag after the document's date): „ablehnen, `422`. Ein Beleg kann keinen Stichtag nach seinem eigenen Datum bezeugen; das ist ein Strukturfehler an der Grenze, kein Steuerurteil.“
  - **238-6** (a late evidence that is not shorter: the band in every year, `USEFUL_LIFE_NOT_SHORTER` open, no release check): „ja, beabsichtigt. Bandsatz in jedem Jahr, `USEFUL_LIFE_NOT_SHORTER` offen, keine Freigabeprüfung. Der offene Hinweis zwingt zum Aufräumen des wirkungslosen Eintrags, und das ist richtig so.“
- **Decided by the owner on 2026-11-02 (chat): Part 2** (verbatim; the four points blocking Part 2, open questions 2, 4, 8 and 11, and the non-blocking open question 5; cited as „Entscheidung des Projektinhabers, 2026-11-02“; the body is rewritten to them, and "Open questions for review" marks the option each picks):
  - „Teil 2 hängt an vier blockierenden Fragen (2, 4, 8, 11) und einer nicht blockierenden (5). Hier meine Entscheidungen, dazu eine Reihenfolge-Warnung am Ende.“
  - **Question 2** (the proposal): „Frage 2, Umstellung ab Januar oder ab Stichtagsmonat: ab Januar von `YE`, ganze Jahre bis Dezember `YE + n − 1`. Die AfA ist eine Jahresgröße; eine Monatsanteiligkeit kennt das Gesetz nur für Anschaffungs- und Veräußerungsjahr. Der Bericht sagt „ab dem Jahr“. Der Code implementiert beide Werte des Parameters, wie bei `subsequentCostStart`, der Stichtagsmonat bleibt als Alternative testbar. Die schriftliche Bestätigung des Beraters ist Teil der Freigabe von Stufe 3, nicht Voraussetzung der Implementierung.“
  - **Question 4** (the proposal): „Frage 4, Schwelle bei spätem Nachweis: der Vorschlag, `(YE − Y1) + n` unter `shorterThanYears`. § 7 Abs. 4 S. 2 EStG vergleicht die tatsächliche Nutzungsdauer des Gebäudes, und die läuft für den Käufer ab Erwerb. 47 Restjahre drei Jahre nach dem Kauf sind 50 Jahre und damit nicht kürzer. Das ist Gesetzeswortlaut, kein Auslegungsspielraum; in der Checkliste als `Primärquelle` führen. `USEFUL_LIFE_NOT_SHORTER` mit `yearsFromFirstYear`, wie spezifiziert.“
  - **Question 8** (the proposal): „Frage 8, vor der Umstellung begonnene Kostenbestandteile: der Vorschlag, ihr Restwert läuft ab `S` mit dem Kauf bis `L`. Aktivierte nachträgliche Herstellungskosten sind Teil der Gebäude-Anschaffungs- und Herstellungskosten, also Teil des Restwerts, den Frage 9 des Berichts meint: „Restwert + HK über die Restnutzungsdauer“. Die Alternative mit zwei Sätzen und Überlauf widerspricht genau dieser Antwort. Nicht blockierend durch den Berater, weil Frage 9 es schon deckt.“
  - **Question 11** (no proposal had been stated; the owner's own rule): „Frage 11, erklärte gegen errechnete AfA: ein spätes Gutachten braucht die erfasste erklärte AfA. Für einen `FROM_EVIDENCE_YEAR`-Eintrag gehört zur Freigabe je Eigentümer die kumulierte AfA laut Steuerbescheiden bis `YE − 1`, mit Belegverweis, als neues Feld des Eintrags. Stimmt sie mit der errechneten überein, läuft die Umstellung auf dem fortgeschriebenen Restwert wie am 02.11. entschieden. Weicht sie ab, sind die Jahre ab `YE` nicht berechenbar, Grund `DECLARED_AFA_DIFFERS` (offen, beide Beträge in den Details), und der Fall geht an den Berater. Welcher Restwert bei zu viel oder zu wenig erklärter AfA gilt, ist eine Fachfrage (unterlassene AfA bei Gebäuden wird nicht nachgeholt, zu viel abgezogene mindert den Restwert) und kommt als neuer Punkt in §4 der Beratungsfragen. Ohne erfasste erklärte AfA keine Freigabe: `SHORTER_USEFUL_LIFE_RELEASE_MISSING` nennt `DECLARED_AFA`. Für `FROM_START`-Einträge ändert sich nichts.“
  - **Question 5** (the proposal): „Frage 5, Nachweis vor dem Vertragsjahr: bleibt nicht berechenbar. Der Käufer braucht einen Nachweis zum eigenen Erwerb oder danach. Die Alternative, `n` um die verstrichenen Jahre zu kürzen, ist eine Schätzung, und das Projekt schätzt nicht.“
  - **The order:** „Reihenfolge, wichtig: Teil 2 ändert `shorterUsefulLife.fromEvidenceYear` und `subsequentCostRate.shorterLife` in den AfA-Regeln. Nach der ersten Freischaltung von Stufe 1 sind diese Regeln eingefroren, und jede Änderung würde `@3` mit neuem Hash, obwohl Stufe 1 den Fall nie erfasst. Teil 2 muss deshalb vor der ersten Freischaltung landen, sonst kostet er eine Regelversion. Das ist mit dem Backlog-Status „vor Freischaltung“ vereinbar und sollte in `freigabe-afa-erfassung.md` als Voraussetzung von Stufe 1 stehen, nicht erst von Stufe 3.“
  - **What stays for the advisor in writing:** „Was für Stufe 3 schriftlich vom Berater bleibt: die Umstellung ab Januar (Frage 2) und die Restwertregel bei abweichend erklärter AfA (Frage 11). Fragen 4 und 8 sind durch Gesetz beziehungsweise Frage 9 des Berichts gedeckt.“
- **In place:** the AfA rules take the answers in the same version before the first enablement of recording (§60 open question 11, decided 2026-10-31, third set), with the pinned hashes of `infrastructure/hashing/frozen-rules.test.ts` updated explicitly in the same commit. `DEPRECIATION_RECORDING_ENABLED` stays `false`; nothing here enables recording.
- **Stage 3, not a prerequisite of stage 1** (the owner's decision in chat on 2026-11-01, with the release stages of VC-X-45: „VC-X-41 (kürzere Nutzungsdauer) ist Stufe 3 und VC-X-27 (Hausgeld-Instandsetzung) ist Stufe 2. Beide blockieren Stufe 1 nicht mehr.“. It departs from the report's list „Vor der Freischaltung zu ändern“ (`pruefbericht-2026-11-01.md`, line 116) on the report's own stages: a shorter useful life is stage 3 (report F), and a stage-3 case is not released with stage 1). **This holds only with VC-X-45's stage gate**, now specified and decided in §60A (the owner's decisions of 2026-11-02; not implemented). Provided VC-X-45 refuses a record of a year with a stage-3 component while only stage 1 is released, a stage-1 release keeps a purchase with a shorter useful life unrecordable whatever VC-X-41's state, and VC-X-41 gates only the release of stage 3. **Decided for VC-X-45 on 2026-11-02** („Kauf mit Eintrag zur kürzeren Nutzungsdauer: Stufe 3, auch unbestätigt.“): a purchase with a shorter-life entry is stage 3 in any review state (`kind: SHORTER_USEFUL_LIFE`, `FROM_START` included, which after Part 1 carries only the informative `SHORTER_USEFUL_LIFE`; §60A). Until that gate is implemented, §60 step 4 refuses only open reasons, so VC-X-41 (at least Part 1) stays **before enablement**. **Part 2 before the first enablement of stage 1** (Entscheidung des Projektinhabers, 2026-11-02, the order: „Teil 2 muss deshalb vor der ersten Freischaltung landen, sonst kostet er eine Regelversion.“): the case stays stage 3 and its release stays stage 3's, but Part 2 changes `shorterUsefulLife.fromEvidenceYear` and `subsequentCostRate.shorterLife` of `DE_AFA_BUILDING_LINEAR@1` and `@2`, which freeze at the first enablement (§60 open question 11); after it, any change would be an `@3` with a new hash although stage 1 never records the case. So VC-X-41 Part 2 is a prerequisite of stage 1 for the rule freeze, not for the release of the case (`docs/development/freigabe-afa-erfassung.md`, stage 1).
- **The thresholds are verified in both versions:** `@1`'s `verified.shorterUsefulLifeThresholds` is `true` (owner decision B1, #229; §59A "Resolved by the tax review (2026-11-01)"), so no year computed with a shorter life carries `HISTORICAL_RULE_TO_VERIFY` for its threshold. VC-X-41 does not touch `verified`.
- **„Lieber nicht rechnen als falsch rechnen“** (§59A "Decided on 2026-10-31"): a figure DE cannot derive is `null` with a reason, never 0.00 and never a plausible substitute. Until the residual-value computation exists (Part 2), the cases it covers are **not computed** (Part 1), instead of computed with `1/n` from the start and an open flag as today.

**Why a section of its own, after §59F:** VC-X-41 is a backlog item of its own and touches §59, §59A, §59B and §60 at once. Each keeps its statements and points here where they change. It reads §59F's start of a capitalised item (the year of `performance.until`) and so follows it.

### As the code stands (main, before VC-X-41)

- **The rate of a year ignores the evidence's date.** `rateOfYear` (`domains/depreciation/exact.ts:67–76`) returns `1/usefulLifeYears` for every year in which the entry is confirmed and shorter than the year's band threshold (`isShorter`, `domains/depreciation/rate.ts:76`). `nominalMonths` (`domains/depreciation/purchase-work.ts:256–288`) asks it once per year and steps `min(rate/12, 1 − done)` (`:282`), so a confirmed shorter life runs from the component's first month whatever `evidence.date` says.
- **A later evidence is only flagged.** `purchase-work.ts:194–199` adds `SHORTER_USEFUL_LIFE` (informative, `schedule-review.ts:11–13`) and, when `evidence.date` lies after 31 December of the first year, `USEFUL_LIFE_START_TO_VERIFY` (open, since it is not in `INFORMATIVE_CODES`). The year is `PROVISIONAL`, the figure is `1/n` from the start: what question 8 calls „beliebig rückwirkend“.
- **A later cost always takes the owner's purchase rate.** `item-part.ts:257` finds the purchase whose tenure holds the item's date; `:282–290` give the part `1/usefulLifeYears` for every year when that purchase's entry applies. `schedule-items.ts:118–127` flags `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY` while the rule's `subsequentCostRate.shorterLifeVerified` is `false` (`domains/depreciation/rules/de-afa-building-linear.ts:91`, value `:172`). The pool's allowance and the nominal last month ask `rateOfYear` again (`item-pools.ts:21–24`, `:191`), so the rate is derived in four places from the same entry.
- **The remaining useful life is a parameter that computes nothing:** `subsequentCostEnd.remainingUsefulLife: { allowed: true, computed: false }` (`de-afa-building-linear.ts:99`, `:175`).
- **The evidence date reaches no recorded version.** A recorded purchase component stores `rate_kind` and `useful_life_years` (`migrations/0052_depreciation_schedule_version.ts:102–103`) and `shorter_life_review_state` (`:114`), not the evidence date. `version-compute.ts:76–79` rebuilds the entry for the recomputation as `{ acquisitionId, usefulLifeYears, reviewState: 'CONFIRMED' }` with a type cast and no `evidence`, and the fingerprint covers `usefulLifeYears` only (`version-inputs.ts:129–131`, `:176`). Today that is consistent, since the date moves no figure; after VC-X-41 it moves the switch year, so it must be stored and fingerprinted.
- **The asset's `rate` read** (§59, `rate.ts:89–123`) shows `rate: "1/n"` and `applies` per entry, judged on the year's band. It has no start year and does not know the switch.
- **Tests that assert today's behaviour:** `schedule-rules.test.ts:188–209` (`USEFUL_LIFE_START_TO_VERIFY` with `evidenceDate: '2027-02-01', firstYear: 2026`), `schedule-items.test.ts:328–346` (`1/30` for the item, `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`), and the lists of open codes in `domains/taxation/tax-year-depreciation.test.ts:543–549` and `infrastructure/postgres/tax-year-depreciation.test.ts:122–129`. ACC8 (`phase-8-acceptance.e2e.test.ts`) records no shorter life.

### The reading: the evidence year decides from when

For a purchase component with a confirmed entry (§59), let `Y1` be the year of the component's first month (§59A), `YC` the year of the Acquisition's `contractDate`, `YE` the year of the Stichtag (`evidence.valuationDate`, below) and `n` the entry's `usefulLifeYears`.

- **What the entry states** (§59, made precise; decided by the owner on 2026-11-02, open question 6: „Dokumentdatum und Bewertungsstichtag getrennt speichern; Bestandsdaten nicht still umdeuten.“): `usefulLifeYears` is the building's **remaining** useful life as of the **Stichtag**, the new field `evidence.valuationDate` (the date as of which the evidence states that remaining life; „Gutachten-Stichtag“). `evidence.date` stays what it is, the date of the document, and is never read as the Stichtag.
- **An entry without a Stichtag** (every entry stored before Part 1; a create or amend from Part 1 on requires one, `400 REQUIRED`): **not computable** in every year, reason **`USEFUL_LIFE_VALUATION_DATE_MISSING`** (open, `details: { acquisitionId, evidenceDate }`, `evidenceDate` being only the document's date, shown so the person finds the entry). Taking its `evidence.date` as the Stichtag would reinterpret existing data silently, and without a Stichtag the case cannot be judged. The person amends the entry with its Stichtag, which resets its review state (§59 amend).
- **Three cases**, judged per component:
  1. **`FROM_START`** (`YC` ≤ `YE` ≤ `Y1`: the evidence lies in the first year, or between the contract year and the first year): `1/n` from the component's first month for `12·n` months. The figures of today; the review confirms that an evidence of the first year applies from the start.
  2. **`FROM_EVIDENCE_YEAR`** (`YE` > `Y1`): the years `Y1` … `YE − 1` at the band's rate of each year's version (§59A, the same months and amounts as without an entry); from the **switch month** `S` = January of `YE`, the residual value is spread evenly over `n` whole years, through the **last month** `L` = December of `YE + n − 1` (Part 2). The evidence year counts in full at the new rate, from January (**decided by the owner on 2026-11-02, open question 2, the proposal:** „ab Januar von `YE`, ganze Jahre bis Dezember `YE + n − 1`.“): the AfA is an annual amount, and the law knows a monthly share only for the years of acquisition and of sale. The code implements both values of the parameter, as for `subsequentCostStart`, and the Stichtag's month stays testable as the alternative. Part 1 computes neither.
  3. **Evidence before the purchase** (`YE` < `YC`): not computable in any year, reason **`USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE`** (open, `details: { acquisitionId, valuationDate, evidenceDate, contractDate }`: `valuationDate` the Stichtag that decides the case, `evidenceDate` the document's date, shown alongside). The remaining life the evidence states is not the buyer's remaining life at the purchase, and DE does not shorten it by the years elapsed (**decided by the owner on 2026-11-02, open question 5, the proposal:** „bleibt nicht berechenbar. … Die Alternative, `n` um die verstrichenen Jahre zu kürzen, ist eine Schätzung, und das Projekt schätzt nicht.“; Part 1 implements it, Part 2 keeps it).
- **Shorter, for a late evidence** (§59, amended; open question 4, **decided by the owner on 2026-11-02, the proposal:** „`(YE − Y1) + n` unter `shorterThanYears`. … Das ist Gesetzeswortlaut, kein Auslegungsspielraum“; its source is the law itself, **`Primärquelle` § 7 Abs. 4 S. 2 EStG**, noted in `docs/germany/verification-checklist.md` under B7). Part 1 needs no answer: a late evidence whose `n` is below the band's `shorterThanYears` is not computed from `YE` whichever reading applies (Part 1's guard), and one whose `n` is not below it is not shorter under either reading (the band's rate, `USEFUL_LIFE_NOT_SHORTER` open, as today). The reading Part 2 implements (decided 2026-11-02): the entry is shorter when the useful life it implies **from the component's first year**, `(max(YE, Y1) − Y1) + n` years, is below the band's `shorterThanYears` (§ 7 Abs. 4 S. 2 EStG compares the building's actual useful life, which for a buyer runs from the purchase). For `FROM_START` that is `n`, today's check. Otherwise the entry is not shorter: the band's rate in every year, flagged `USEFUL_LIFE_NOT_SHORTER` (open) as today, with `details` gaining `yearsFromFirstYear`. The threshold is read from the version selected for `max(YE, Y1)`; a registry test asserts that `@1` and `@2` give every completion year the same threshold, so the version cannot change the answer today.
- **`USEFUL_LIFE_NOT_CONFIRMED`** is unchanged: an unconfirmed entry stops the component in every year, whatever its date.

### Part 1: not computed until the residual value is (the guard)

Part 1 lands first, as an implementation of its own (decided by the owner on 2026-11-02, open question 1: „Zuerst Teil 1 umsetzen: automatische Rückrechnung verhindern; spätere Nachweise bis zur unterstützten Restwertberechnung nicht berechenbar.“). It also stores the Stichtag apart from the document date (above). Its rule values are `shorterUsefulLife.fromEvidenceYear: "NOT_COMPUTABLE"` and `subsequentCostRate.shorterLife: "NOT_COMPUTABLE"` (below).

- **`FROM_EVIDENCE_YEAR`:** the years `Y1` … `YE − 1` are computed at the band's rate (`rate.kind` `BAND`; the review says this AfA stays). From `YE` on, every owner's year is **not computable**, reason **`SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED`** (open, `details: { acquisitionId, valuationDate, evidenceDate, firstYear, fromYear }`: `fromYear` is the year of `valuationDate`; `evidenceDate`, the document's date, is shown alongside), the amounts, cumulative AfA and residual value `null`, never 0.00. It works as `DISPOSAL_DATE_MISSING` does (§59A, the owner's `missingFrom`): the earlier years stand, nothing follows.
- **`FROM_START`** (a Stichtag in or before the first year): computed as today (`1/n` from the start, `SHORTER_USEFUL_LIFE`); `USEFUL_LIFE_START_TO_VERIFY` cannot arise any more.
- **Later costs:** an owner's item part whose pool (§59B "The pools": the purchase parts of the owner's tenure) contains a purchase with an applying shorter life is **not computable**, part reason **`SUBSEQUENT_COST_SHORTER_LIFE_NOT_SUPPORTED`** (open, `details: { acquisitionId, usefulLifeYears }`):
  - for a `FROM_START` purchase, in every year of the part: today's `1/n` on the item is the simplification the review allows but does not require (question 9), and DE does not choose it for the taxpayer (decided by the owner on 2026-11-02, open question 7: no automatic choice of method);
  - for a `FROM_EVIDENCE_YEAR` purchase, from `YE` on (a part that starts in or after `YE`: in every year). Before `YE` the pool runs at the band's rate by §59B, unchanged.
  - Heir parts (`OWNER_WITHOUT_ACQUISITION`) and the `NOT_OWNED` part keep the band's rate in pools of their own (§59B), and are not affected.
- **Withdrawn by Part 1:** `USEFUL_LIFE_START_TO_VERIFY` and `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`, and the parameter `subsequentCostRate.shorterLifeVerified`. Their cases are not computed now, so no figure rests on them.

### Part 2: the residual value over the remaining useful life

**Part 2 was blocked** until the four points of "Still open" (end of this section) were clarified (decided by the owner on 2026-11-02); **the owner decided them on 2026-11-02 (chat; open questions 2, 4, 8 and 11)**, and what follows specifies Part 2 with those decisions (the tests and mutations they add in "Decided on 2026-11-02 (chat): what follows for Part 2" at the end of this section). Part 2 replaces Part 1's two reasons with the computation; its rule values are `shorterUsefulLife.fromEvidenceYear: "RESIDUAL_OVER_REMAINING_LIFE"` and `subsequentCostRate.shorterLife: "REMAINING_USEFUL_LIFE"`. The code implements both values of each parameter, so that moving between them is one line in the rule, and the tests cover both (as `subsequentCostStart` did with `MONTH_OF_DATE`).

**The purchase** (`FROM_EVIDENCE_YEAR`). Every amount is computed in integer cents and exact fractions, as §59A does (`bigint`, AGENTS.md §20):
- **Before `S`:** §59A's monthly steps at the band's rate of each year, `q_m = min(rate_m / 12, 1 − done)`. Let `U` be the consumed fraction of the basis at the end of month `S − 1`, the sum of those steps (exact).
- **From `S` through `L`, per owner, the carried-forward residual value** (decided by the owner on 2026-11-02, open question 3: „Teil 2 verwendet den nachvollziehbar fortgeschriebenen Restwert nach bisheriger AfA. Keine rückwirkenden Änderungen durch neue Rundungslogik.“). Owner `i`'s residual value `R_i = b_i − round(C_i(YE − 1))` is the Restbuchwert shown at the end of `YE − 1`: the owner's basis less the AfA so far, exactly as computed and shown for those years.
  - From `S`, `R_i` is spread evenly over the `12·n` months through `L`. Owner `i`'s exact cumulative spread after month `k` is **`Σ_{m = S}^{k} R_i · g_m / (12·n)`**, `g_m` the fraction of the part still held in month `m` relative to `S` (the running minimum, as §59A's `f_m`; it falls with a sale or a share reduction). Its year is the difference of that cumulative spread rounded half-up to the cent (one rounding per owner and year, P8-D8). Only while `g_m` is constant (`g`) is the sum `R_i · g · k' / (12·n)` for `k'` months; with `g` = 1 throughout, month `L` closes `R_i` exactly.
  - **No retroactive change by the new rounding:** every year before `YE` keeps the amounts and residual values computed under §59A. The spread starts from the rounded residual value shown, never from an exact fraction that would move a cent between the years before and after `S`. So each owner's series sums to `b_i` to the cent, and the component's year is the sum of its owners' (as §59A's figures are).
- **A share reduced or a tenure ended** in or after `YE`: the still-held fraction falls as §59A says; the sold fraction keeps its residual value, and nothing passes to the buyer (P8-D8). The month of the last day counts by `end.disposal.endMonthCounts` (verified, Prüfbericht Frage 4). A tenure that ends before `YE` never reaches the switch: the entry changes none of that owner's figures. A share reduction across several purchases stays `PRO_RATA_ALL_COMPONENTS` (Frage 11): each purchase keeps its own entry and switch.
- **The buyer** of a share depreciates their own Acquisition (§59A). Their component has its own entry or none: an evidence the seller obtained before the buyer's contract year is case 3 for the buyer.
- **Who releases a late evidence** (decided by the owner on 2026-11-02, open question 10: „Spätere Nachweise benötigen `ADVISOR_CONFIRMED`, Beleg und Freigabevermerk.“): a `FROM_EVIDENCE_YEAR` entry is computed from `S` only when it is `ADVISOR_CONFIRMED`, names its own evidence (`evidence.documentReference`) and carries a release note (`releaseNote`, the Freigabevermerk: which method was released, by which role and when; text 1–500). **Only the entry's own `evidence.documentReference` counts** (decided by the owner on 2026-11-02, second round, 238-3: „nur der eigene Beleg des Eintrags.“): a shorter useful life needs a concrete, dated evidence (Gutachten), and the asset's general `sourceReferences` have no date; they no longer count as the evidence of the release. The release note may be recorded in any review state and counts only once the entry is `ADVISOR_CONFIRMED` (238-1); `ADVISOR_CONFIRMED` suffices without a named advisor (`advisorPartyId` not required; there is no advisor role in the MVP, §57; 238-2). Otherwise its years from `YE` stay not computable, reason **`SHORTER_USEFUL_LIFE_RELEASE_MISSING`** (open, `details: { acquisitionId, missing: ["ADVISOR_CONFIRMED", "EVIDENCE", "RELEASE_NOTE", "DECLARED_AFA"] }`, the missing ones; `DECLARED_AFA` by open question 11, below). A `FROM_START` entry keeps §59's rule (a user's `CONFIRMED` suffices).
- **The declared AfA of a late evidence** (decided by the owner on 2026-11-02, open question 11: „ein spätes Gutachten braucht die erfasste erklärte AfA.“): the release of a `FROM_EVIDENCE_YEAR` entry also needs, **per owner**, the cumulative AfA declared per the tax assessments (Steuerbescheide) through `YE − 1`, with an evidence reference, as a new field of the entry (proposed: `declaredAfa`, one row per owner with `partyId`, `throughYear` = `YE − 1`, `amount` and `evidenceReference`; the names are the implementation's). Each owner's declared AfA is compared with the cumulative AfA DE computes and shows for that owner at the end of `YE − 1` (`round(C_i(YE − 1))`, the AfA so far behind `R_i`):
  - **matching** (proposed: equal to the cent): the switch runs on the carried-forward residual value `R_i`, as decided for open question 3;
  - **differing:** that owner's years from `YE` are not computable, owner's reason **`DECLARED_AFA_DIFFERS`** (open, `details: { acquisitionId, throughYear, declaredAfa, computedAfa }`, both amounts), and the case goes to the advisor: which residual value applies when too much or too little AfA was declared is a question of tax law, a new point in `docs/germany/beratungsfragen.md` §4. DE corrects neither amount and picks neither;
  - **missing** (no declared AfA recorded for that owner): no release, `SHORTER_USEFUL_LIFE_RELEASE_MISSING` names `DECLARED_AFA`.
  The years before `YE` stand in every case (the band's). A `FROM_START` entry needs no declared AfA, and nothing changes for it. The declared AfA is a fact of the entry: proposed, a change resets the entry's review state as a changed evidence or release note does (§59 amend), and it enters the stored inputs and the fingerprint from `YE` ("Recorded versions and the fingerprint" below).
- **The rule version of each year** is still the one selected for the year (§58) and named in each year with its band and `legalBasis`. A year without a version stays `NO_APPLICABLE_RULE`; a year before 2006 stays `HISTORICAL_RULE_NOT_SUPPORTED` (§59A, §59C open question 3).

**Later costs** (question 9; §59B, amended). In a pool whose governing purchase has an applying shorter life, from the purchase's `S` (for `FROM_START`, its first month), every positive part `p` with consumed fraction `u_p` spreads what is left of it evenly to the purchase's last month `L`:
- a part that **starts in or after `S`** (`firstMonth_p` ≥ `S`): `q_m = 1 / (L − firstMonth_p + 1)` for each month from its first month through `L`. Its first month is §59B's (`START_OF_YEAR` of the year of `performance.until` by §59F, never before the owner's start);
- a part that **started before `S`** (`FROM_EVIDENCE_YEAR` only): §59B's pooled arithmetic at the band's rate up to `S − 1`, then `q_m = (1 − u_p(S − 1)) / (L − S + 1)` through `L` (**decided by the owner on 2026-11-02, open question 8, the proposal:** „ihr Restwert läuft ab `S` mit dem Kauf bis `L`.“: capitalised later costs are part of the building's cost and so of the residual value the report's question 9 means, „Restwert + HK über die Restnutzungsdauer“);
- **a refund** (a negative part, §59B) spreads its own negative basis the same way, from its first month to `L`; it takes no overflow;
- **no overflow:** every part of the pool ends in `L`, so the pool's allowance equals the sum of its parts' steps in every month. `POOLED_BASIS` and `PER_ITEM_SERIES` give the same figures, and such a pool never carries `SUBSEQUENT_COST_END_TO_VERIFY`;
- **a part that starts after `L`** (the evidenced remaining life has ended): not computable, part reason **`REMAINING_USEFUL_LIFE_ENDED`** (open, `details: { acquisitionId, lastMonth }`). A new evidence and a new clarification are needed (decided by the owner on 2026-11-02, open question 9: „Kosten nach Ablauf der belegten Nutzungsdauer bleiben ohne neue Klärung nicht berechenbar.“);
- the owners, the still-held fractions, the tenure's end and the rounding are §59B's and §59A's, as for the purchase.

This is „Restwert + HK über die Restnutzungsdauer“: the purchase's own steps do not change when an item arrives (its residual already runs to `L`), and each item runs from its start to the same `L`. The simplification the review allows (the old rate on the item) is not offered (decided by the owner on 2026-11-02, open question 7: „Zunächst nur die bestätigte Restnutzungsdauer-Methode unterstützen; keine automatische Methodenwahl.“).

**Not affected by Part 2:** a purchase without an entry or with an entry that is not shorter (the band's rate; §59B's pool and `SUBSEQUENT_COST_END_TO_VERIFY` as today); heir and `NOT_OWNED` parts; separate assets (`DE_AFA_MOVABLE_LINEAR`, whose `1/n` is the asset's own life).

### Interplay with §59A, §59B, §59C, §59D, §59F

- **§59A's order of component reasons** gains `USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE` directly after `USEFUL_LIFE_NOT_CONFIRMED`: the basis function's reason, `USEFUL_LIFE_NOT_CONFIRMED`, `USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE`, `TRANSFER_DATE_MISSING`, `HISTORICAL_RULE_NOT_SUPPORTED`, the method reason, `NO_APPLICABLE_RULE`, `BUYER_ALREADY_OWNER`. `SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED` is an owner's reason from a year on, after `DISPOSAL_DATE_MISSING`.
- **§59A's start:** without `economicTransferDate` the component has no `Y1` (`TRANSFER_DATE_MISSING`), so the case is not judged and no case reason is added.
- **§59B's order of part reasons** gains `SUBSEQUENT_COST_SHORTER_LIFE_NOT_SUPPORTED` (Part 1) or `REMAINING_USEFUL_LIFE_ENDED` (Part 2) after `USEFUL_LIFE_NOT_CONFIRMED` and the method reason.
- **§59C:** the method gate is checked first, as today. A purchase with a method reason is not computed whatever its shorter life, and its items stop with it (§59C "Items of such a purchase"). §59C's "its own open points are VC-X-41's" now points here.
- **§59D:** the basis and its bounds are unchanged. A purchase not computable for its basis is not computed, and no case is judged.
- **§59F:** an item's start year (`performance.until`) decides whether it starts before or after `S`. Without `performance` it stays `PERFORMANCE_DATE_MISSING`, before any reason of this section. Until §59F is implemented, the item's start is today's (the share date's year).
- **`HISTORICAL_RULE_TO_VERIFY`:** `isRateVerified(parameters, shorter)` (`rate.ts:72–73`) is asked with `shorter` true for the years from `S`. Both versions carry `shorterUsefulLifeThresholds: true`, so the flag does not appear.

### The rule, in place (§60 open question 11)

| Parameter (`DE_AFA_BUILDING_LINEAR@1` and `@2`, identical) | Today | Part 1 | Part 2 |
|---|---|---|---|
| `shorterUsefulLife` | `{ legalBasis: "§ 7 Abs. 4 S. 2 EStG", rate: "RECIPROCAL_OF_YEARS" }` | adds `evidenceDate: "DOCUMENT_DATE"`, `valuationDate: { required: true, missing: "NOT_COMPUTABLE" }`, `fromStart: "STICHTAG_NOT_AFTER_FIRST_YEAR"`, `evidenceBeforeContractYear: "NOT_COMPUTABLE"`, `fromEvidenceYear: "NOT_COMPUTABLE"`, `source: "Prüfbericht 2026-11-01, Frage 8 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)"` | `fromEvidenceYear: "RESIDUAL_OVER_REMAINING_LIFE"`, `residualValue: "CARRIED_FORWARD_ROUNDED"`, `lateEvidenceRelease: { reviewState: "ADVISOR_CONFIRMED", evidence: "ENTRY_DOCUMENT_REFERENCE", releaseNote: true }` (the evidence being the entry's own `documentReference` only, 238-3, as #244 implemented); `evidenceYearCounts: "FROM_JANUARY"` (the other value, e.g. `"FROM_STICHTAG_MONTH"`, implemented and tested; open question 2) and `thresholdYears: "FROM_FIRST_YEAR"` (open question 4); `lateEvidenceRelease` gains the declared AfA (e.g. `declaredAfa: "PER_OWNER_THROUGH_YEAR_BEFORE"`, a difference `NOT_COMPUTABLE`; open question 11); all decided 2026-11-02, the names the implementation's |
| `subsequentCostRate` | `{ rate: "OWNER_PURCHASE_RATE", shorterLifeVerified: false }` | `{ rate: "OWNER_PURCHASE_RATE", shorterLife: "NOT_COMPUTABLE", legalBasis: "R 7.4 Abs. 9 S. 2 EStR; Prüfbericht 2026-11-01, Frage 9 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)" }` | `shorterLife: "REMAINING_USEFUL_LIFE"`, `afterRemainingLife: "NOT_COMPUTABLE"`; the parts begun before `S` spread from `S` to `L` with the purchase (e.g. `partsBeforeSwitch: "RESIDUAL_TO_LAST_MONTH"`; open question 8, decided 2026-11-02) |
| `subsequentCostEnd.remainingUsefulLife` | `{ allowed: true, computed: false }` | unchanged | unchanged: it is S. 2's option for a building **without** a shorter-life entry (question 6, „ggf. tatsächliche ND“), not this section's case |

- **The values are the rule's, never constants** (AGENTS.md §16): the code reads each value, and a test registry with the other value turns the corresponding tests.
- **Both versions identically** (a registry test asserts it, as for `basis` and `methodStatus`); the schedule reads them from the version of the component's first year, else the latest (§59A "As implemented (VC-8-02)" 5).
- **The pinned hashes** of both versions are updated explicitly in the commit of each part, the comment naming questions 8 and 9. `DE_AFA_MOVABLE_LINEAR@1` is not changed.

### Reasons, flags and the response

| Code | Where | Level | Part |
|---|---|---|---|
| `USEFUL_LIFE_START_TO_VERIFY` | component | **withdrawn** | 1 |
| `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY` | item component | **withdrawn** | 1 |
| `USEFUL_LIFE_VALUATION_DATE_MISSING` | component reason, every year | open | 1 and 2 |
| `USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE` | component reason, every year | open | 1 and 2 |
| `SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED` | owner's reason from `YE` on | open | 1 only |
| `SUBSEQUENT_COST_SHORTER_LIFE_NOT_SUPPORTED` | item part reason | open | 1 only |
| `REMAINING_USEFUL_LIFE_ENDED` | item part reason, every year | open | 2 |
| `SHORTER_USEFUL_LIFE_RELEASE_MISSING` | owner's reason from `YE` on | open | 2 (`missing` gains `DECLARED_AFA`, open question 11) |
| `DECLARED_AFA_DIFFERS` | owner's reason from `YE` on | open | 2 (open question 11, decided 2026-11-02; `details: { acquisitionId, throughYear, declaredAfa, computedAfa }`) |
| `SHORTER_USEFUL_LIFE` | component flag | informative (unchanged) | `details` gain `valuationDate` (the Stichtag, which decides `method` and `fromYear`), `evidenceDate` (the document's date, alongside), `method` (`FROM_START`, `FROM_EVIDENCE_YEAR`), `fromYear`, `lastMonth` |
| `USEFUL_LIFE_NOT_SHORTER` | component flag | open (unchanged) | `details` gain `yearsFromFirstYear` |

- **The schedule's component** (§59A's response, additively): `rate.shorterUsefulLife` `{ usefulLifeYears, valuationDate, evidenceDate, method, fromYear, lastMonth }` or `null` (`valuationDate` decides `method`, `fromYear` and `lastMonth`; `evidenceDate` is the document's date). Each year's `rate` names its `kind`: `BAND` before `S`, `SHORTER_USEFUL_LIFE` from `S`. From `S` on, the year's `annualFraction` is the exact share of the basis per full year (`12·q`, e.g. `"63/2200"` in the example below), not a percentage.
- **The asset's `rate` read** (§59): `rate` and `ratePercent` of an entry keep showing `1/n`, the claimed remaining life. They are not the year's effective rate, which only the schedule knows, since it alone knows the start. `applies` is unchanged. `USEFUL_LIFE_NOT_SHORTER` in the asset read is still judged on `n` alone, and the schedule's judgement (from the first year) governs the figures. The read states this in its documentation; it does not change shape.
- **§58C:** the tax-year view's gaps and review table gain the open codes of this table and lose the two withdrawn ones. A year with `SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED` is `PARTIAL` or `DEPRECIATION_NOT_AVAILABLE`, as for any not-computable component.
- **No new route:** the entry is §59's, written with create and amend; its `evidence` gains `valuationDate` (business date, required on every entry a create or amend sends, `400 REQUIRED`) and the entry gains `releaseNote` (optional, trimmed, 1–500).
- **A Stichtag after the document's date is refused** (decided by the owner on 2026-11-02, second round, 238-5: „ablehnen, `422`.“): a create or amend whose entry has `evidence.valuationDate` after `evidence.date` answers **`422`** (code `VALUATION_DATE_AFTER_EVIDENCE_DATE`, `details: { index, valuationDate, evidenceDate }`, `index` the entry's position in `usefulLife`; the name is this spec's, **confirmed by the owner on 2026-11-02, third round:** „Der Codename `VALUATION_DATE_AFTER_EVIDENCE_DATE` ist in Ordnung.“; as implemented the `details` also carry `acquisitionId`, "As implemented (VC-X-41 Part 1)" 13), after the `400` field checks and before any write. A document cannot attest a Stichtag after its own date; this is a structural error at the boundary, not a tax judgement. The same day, and any earlier Stichtag, is accepted. The refusal applies to what a create or amend sends; an entry Part 1 already stored with a later Stichtag is not reinterpreted or changed, and its next amend must correct it (no productive installation exists, so no such entry is productive data).
- **A late evidence that is not released is accepted** at create and amend (decided 2026-11-02, second round, 238-4: „annehmen, wie heute.“): the facts are recorded, and the schedule refuses the computation (`SHORTER_USEFUL_LIFE_RELEASE_MISSING`, Part 1's guard), since the transfer date and with it the case can still change.

### Texts for the user (German; proposals for the UI)

The UI texts live in `docs/development/ui-guide.md`, which this spec does not change. These are the proposals:

- `SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED`: „Die kürzere Nutzungsdauer ist erst zum Stichtag {valuationDate} nachgewiesen (Dokument vom {evidenceDate}). Bis {fromYear − 1} gilt der gesetzliche AfA-Satz. Die Verteilung des Restwerts auf die Restnutzungsdauer ab {fromYear} berechnet DE noch nicht.“
- `SUBSEQUENT_COST_SHORTER_LIFE_NOT_SUPPORTED`: „Für diesen Erwerb gilt eine kürzere Nutzungsdauer. Nachträgliche Herstellungskosten über die Restnutzungsdauer berechnet DE noch nicht.“
- `USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE`: „Der Nachweis der Nutzungsdauer (Dokument vom {evidenceDate}) hat den Stichtag {valuationDate} und liegt vor dem Kaufvertrag ({contractDate}). Bitte einen Nachweis zum Erwerb erfassen.“
- `REMAINING_USEFUL_LIFE_ENDED`: „Die nachgewiesene Restnutzungsdauer endete {lastMonth}. Für diese Kosten ist ein neuer Nachweis nötig.“
- `SHORTER_USEFUL_LIFE` with `FROM_EVIDENCE_YEAR`: „Kürzere Nutzungsdauer ab {fromYear}: Restwert zum 31.12.{fromYear − 1} verteilt auf {usefulLifeYears} Jahre (bis {lastMonth}).“
- The entry's two dates (decided 2026-11-02): „Datum des Dokuments“ (`evidence.date`) and „Stichtag des Nachweises“ (`evidence.valuationDate`), with the hint „Der Tag, zu dem der Nachweis die Restnutzungsdauer angibt“; the release note: „Freigabevermerk“.
- `USEFUL_LIFE_VALUATION_DATE_MISSING`: „Für diesen Nachweis ist kein Stichtag erfasst. Das Datum des Dokuments wird nicht als Stichtag verwendet. Bitte den Stichtag ergänzen.“

### In the database (Part 1: migration 0056)

- **On the asset** (decided 2026-11-02): `depreciation_asset_useful_life` keeps `evidence_date` (0049) as the document's date and gains `valuation_date` (`date`, nullable) and `release_note` (text 1–500, nullable). `valuation_date` is never filled from `evidence_date`: the rows stored before stay `NULL`, so their entries read `USEFUL_LIFE_VALUATION_DATE_MISSING`. An insert trigger refuses a new row without `valuation_date` (an amend writes the whole list anew, §59).
- **The recorded versions (0052's tables):** `depreciation_schedule_version_component` gains `shorter_life_valuation_date` (`date`, the Stichtag), set exactly when `kind` is `ACQUISITION` and `rate_kind` is `SHORTER_USEFUL_LIFE` (CHECK), as `shorter_life_review_state` is. Nothing productive is recorded (the switch has never been on), so **`up` refuses while any `depreciation_schedule_version` row exists**, naming the reset of a non-production database (as 0053 does).
- **The migration lands with Part 1** (decided: Part 1 first), since Part 1 already makes the years computed depend on the Stichtag. Part 2 needs no further migration for its arithmetic: the item parts' last month follows from their pool's purchase, which the version stores (`poolKey`). **Part 2 needs a migration for the declared AfA** (open question 11, decided 2026-11-02): the per-owner cumulative AfA declared through `YE − 1` with its evidence reference, as a field of the entry (on `depreciation_asset_useful_life` or a child table, the implementation's choice), with its guards and their schema tests; the next free number at implementation (VC-X-28 takes 0060).
- **No backfill;** `down` drops the columns and refuses while a recorded version exists or a row has a `valuation_date` or `release_note`.

### Recorded versions and the fingerprint (§60)

- **Stored inputs:** a purchase component's inputs gain the entry's Stichtag (`valuationDate`) when a shorter life is used (and, under Part 2, whether the release's three conditions hold), so `computeSchedule(storedInputs)` re-derives the case, `S` and `L`. `version-compute.ts` rebuilds the entry with its `valuationDate`, without the type cast.
- **`inputFingerprint(Y)`** covers the Stichtag from the component's first year. A changed Stichtag that moves the switch changes every year from the earlier of the two `S`, and a recorded year shows `DEPRECIATION_CHANGED_SINCE_RECORDED`. A changed entry resets its review state anyway (§59 amend), so the component stops until it is confirmed again.
- **`SCHEDULE_CALCULATION_VERSION`** stays 1: the migration refuses while any version row exists, so no version computed under the old arithmetic can exist, and the rule hash changes with the parameters.
- **The record command** (§60 step 4) refuses a run with any open reason of this section (`409 SCHEDULE_NOT_COMPLETE`; its list gains them), at every release stage (§60A). Recording stays disabled; nothing here enables it.

### Effect on existing data, ACC8, the tests and the stages

- **Existing entries have no Stichtag** and are not reinterpreted (decided 2026-11-02): with Part 1 each reads `USEFUL_LIFE_VALUATION_DATE_MISSING` in every year until amended with its Stichtag. Once amended:
- **Entries with a Stichtag in the first year** (`FROM_START`): the figures of today. `USEFUL_LIFE_START_TO_VERIFY` never applied to them.
- **Entries with a later Stichtag:** with Part 1 the years before `YE` change from `1/n` to the band's rate (lower amounts, higher residual values), and the years from `YE` on become `null`. That is the intended correction (question 8: „nicht beliebig rückwirkend“). With Part 2 the years from `YE` on are the residual spreading.
- **Entries whose Stichtag predates the contract year:** not computable (case 3).
- **Items in a shorter-life pool:** with Part 1 not computable, with Part 2 the remaining-life figures (lower or higher than `1/n` on the item, depending on how much of the life remains).
- **ACC7 and ACC8:** no shorter life, no change.
- **Existing tests:** `schedule-rules.test.ts:188–209` is rewritten for the three cases. `schedule-items.test.ts:328–346` asserts Part 1's reason and, with the Part 2 registry, the remaining-life figures. The open-code lists of both `tax-year-depreciation.test.ts` files swap the codes. `frozen-rules.test.ts` takes the new hashes explicitly. None is weakened.
- **Stages (VC-X-45):** a shorter useful life is stage 3 (report F). VC-X-41 is not a prerequisite of stage 1 (owner's decision in chat on 2026-11-01, a departure from the report's line 116, above), **provided VC-X-45 gates stage 3** (decided in §60A on 2026-11-02, also for an unconfirmed entry; not implemented). With that gate a stage-1 release keeps every purchase with a shorter-life entry unrecordable, whether Part 1, Part 2 or neither is implemented; without it, VC-X-41 (at least Part 1) stays before enablement. Part 1 is the backlog row's „or the cases kept not computable“: with it, no preview figure rests on a retroactive `1/n` even before stage 3 is released. **Part 2 lands before the first enablement of stage 1** (Entscheidung des Projektinhabers, 2026-11-02, the order): not for the case, which stays stage 3, but because the rule values it changes freeze at that enablement.

### Tests the implementation must have

- **The Stichtag:** an entry without `valuationDate` not computable in every year (`USEFUL_LIFE_VALUATION_DATE_MISSING`); `evidence.date` never read as the Stichtag (a document dated in the first year with a later Stichtag is `FROM_EVIDENCE_YEAR`, and the reverse is `FROM_START`); a create or amend without it `400 REQUIRED`; the insert trigger past the repository, with a counter-check.
- **The case (pure):** `FROM_START` for an evidence on the first month's day, on 31 December of `Y1`, and in the contract year before a transfer in the next year; `FROM_EVIDENCE_YEAR` for an evidence on 1 January of `Y1 + 1`; case 3 for an evidence on 31 December of `YC − 1`. Each case read from the rule (a test registry with other values changes it).
- **The threshold from the first year:** band 2 % (50 years), `Y1` 2024, `YE` 2027: `n` 46 is shorter (49), `n` 47 is not (50; `USEFUL_LIFE_NOT_SHORTER` with `yearsFromFirstYear: 50`, the band's rate in every year). The same `n` with `FROM_START` judged on `n`.
- **Part 1:** the band years before `YE` exactly as a component without an entry; `null` from `YE` (in the component, owner and property sums, never 0.00); the reason's `details`; an item part in every year (`FROM_START`) and from `YE` (`FROM_EVIDENCE_YEAR`); an heir part and `NOT_OWNED` computed at the band; the two withdrawn codes absent everywhere.
- **Part 2, the purchase:** the example below literally (both owners, every year 2024–2059, the sums 144,000.00 and 96,000.00); `U` exact across a band year of `@1` and of `@2` (a start in 2021, `YE` 2024); a share reduced in `YE`, a sale after it (the sold residual stays), a tenure ending before `YE` (band only); the last month `L` taking exactly the rest; `HISTORICAL_RULE_TO_VERIFY` absent with both `verified` flags true and present with a test registry setting `shorterUsefulLifeThresholds` false.
- **Part 2, the residual value and the release:** the years before `YE` byte-identical to Part 1's; a residual value with fractions of a cent in the exact consumption spread from the rounded `R_i`, the last year closing it; a `FROM_EVIDENCE_YEAR` entry only `CONFIRMED`, without evidence or without a release note: `SHORTER_USEFUL_LIFE_RELEASE_MISSING` naming what is missing; with all three computed.
- **Part 2, later costs:** an item starting after `S` (`1/(L − first + 1)`), one starting before `S` (band, then the spread), a refund, an item after `L` (`REMAINING_USEFUL_LIFE_ENDED`); the pool's figures equal under `POOLED_BASIS` and `PER_ITEM_SERIES` and without `SUBSEQUENT_COST_END_TO_VERIFY`; the owners and `NOT_OWNED` summing to the component and the property to the cent.
- **Recorded versions:** the round trip and the reproduction with a `FROM_EVIDENCE_YEAR` component (the `valuationDate` stored, the version recomputed equal); a changed `valuationDate` changing the fingerprint from the earlier `S`, a changed document date (`evidenceDate`) alone changing no year; the CHECK of `shorter_life_valuation_date` past the repository (set on an item, missing on a shorter-life purchase: refused `23514`; counter-check: set on a shorter-life purchase); the migration's `up` refusing with a version row.
- **End to end:** the example below through the API (create the asset with the entry, confirm, read the schedule), with the Part 1 registry and the Part 2 registry.

### Counter-checks and mutations

**Counter-checks:** no shorter life applied to a year before the evidence year; no `1/n` on the original basis after a late evidence; no year from `YE` computed under Part 1; no 0.00 in place of a missing figure; no item in a shorter-life pool at the purchase's rate under Part 2; no evidence before the contract year accepted as the buyer's.

**Mutations** that must turn the tests red (each applied alone, restored byte for byte):
- the Stichtag ignored (`1/n` from the start in every case), or `evidence.date` read as the Stichtag where `valuationDate` is missing;
- the switch at the Stichtag's month while the rule says January (open question 2), or in January while a test registry says the Stichtag's month;
- the residual spread over `n` years from the first year instead of from `YE` (`L` too early);
- the spread computed from the exact `b_i · (1 − U)` instead of the carried-forward residual value `R_i`, so that a year before `YE` or the closing year moves by a cent;
- a late evidence computed with `CONFIRMED` only, or without its evidence or release note;
- the threshold judged on `n` alone for a late evidence;
- case 3 computed from the start;
- Part 1's reason dropped for the years from `YE` (computed at the band's rate instead);
- an item part under Part 2 at `1/n` of its basis, or ending at its own `12·n` months instead of `L`;
- the overflow of §59B left on in a shorter-life pool;
- the Stichtag left out of the stored inputs or of `inputFingerprint`;
- a parameter read from a constant, or differing between `@1` and `@2`.

### Example (synthetic)

One Acquisition, buyers A `3/5` and B `2/5`, basis 240,000.00 (A 144,000.00, B 96,000.00), economic transfer **2024-04-01** (`Y1` 2024, 9/12), contract 2024-02-10 (`YC` 2024). A building completed 1965: band `B` of `@2`, 2 %, `shorterThanYears` 50. An entry: `usefulLifeYears` **33**, evidence „Gutachten zur Restnutzungsdauer“ with `evidence.date` 2027-06-15 (the document's date) and `evidence.valuationDate` **2027-05-20** (the Stichtag, so `YE` 2027); `ADVISOR_CONFIRMED` with a release note for Part 2 (Part 1 needs only a confirmation). The Part 2 column takes the switch in January (open question 2, decided 2026-11-02) and each owner's declared AfA through 2026 recorded and matching (A 7,920.00, B 5,280.00; open question 11). A confirmed `STANDARD` method entry (§59C). Shorter: (2027 − 2024) + 33 = 36 < 50.

| Year | Band only (no entry) | Today (`1/33` from the start, `USEFUL_LIFE_START_TO_VERIFY`) | Part 1 | Part 2 |
|---|---|---|---|---|
| 2024 | A 2,160.00 · B 1,440.00 | A 3,272.73 · B 2,181.82 | A 2,160.00 · B 1,440.00 | A 2,160.00 · B 1,440.00 |
| 2025 | A 2,880.00 · B 1,920.00 | A 4,363.63 · B 2,909.09 | A 2,880.00 · B 1,920.00 | A 2,880.00 · B 1,920.00 |
| 2026 | A 2,880.00 · B 1,920.00 | A 4,363.64 · B 2,909.09 | A 2,880.00 · B 1,920.00 | A 2,880.00 · B 1,920.00 |
| 2027 | A 2,880.00 · B 1,920.00 | A 4,363.64 · B 2,909.09 | `null` (`SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED`) | A 4,123.64 · B 2,749.09 |
| 2028 | A 2,880.00 · B 1,920.00 | A 4,363.63 · B 2,909.09 | `null` | A 4,123.64 · B 2,749.09 |
| last month | 2074-03 | 2057-03 | — | 2059-12 |

- **Part 2:** at the end of 2026 `U` = 13,200.00 / 240,000.00 = `11/200`; the residual values are A 136,080.00 and B 90,720.00 (here whole cents, so the carried-forward residual value decided on 2026-11-02 and the exact fraction agree). From 2027-01 each month consumes `(189/200) / 396` of the basis, a year `63/2200` (`annualFraction`), i.e. 6,872.7272… for the component: A 4,123.6363… (136,080.00 / 33), B 2,749.0909… (90,720.00 / 33). The fixed yearly amount of §59I's amendment (VC-X-150, decided 2026-12-28) gives A 4,123.64 each year 2027–2058 and the remainder 4,123.52 in 2059, B 2,749.09 each year and 2,749.12 in 2059 (before VC-X-150 the cumulative rounding gave A 4,123.64 and 4,123.63 alternating, B 2,749.10 in 2032, 2043 and 2054). A's series sums to 144,000.00 and B's to 96,000.00. `L` = 2059-12, A's residual value at the end of 2058 is 4,123.52, and it is 0.00 after 2059. `SHORTER_USEFUL_LIFE` `details: { usefulLifeYears: 33, valuationDate: "2027-05-20", evidenceDate: "2027-06-15", method: "FROM_EVIDENCE_YEAR", fromYear: 2027, lastMonth: "2059-12" }`.
- **A later cost:** a modernisation classified `CAPITALIZED`, `performance.until` 2030-10-15 (§59F: start 2030-01), gross 33,000.00, A 19,800.00 and B 13,200.00 by the shares on its date. **Part 2:** 2030-01 to 2059-12 is 360 months, so A 660.00 and B 440.00 a year, 2030–2059, ending with the purchase. **Today:** `1/33` of the item, A 600.00 and B 400.00, `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`, pooled past 2059. **Part 1:** `null` in every year (`SUBSEQUENT_COST_SHORTER_LIFE_NOT_SUPPORTED`).
- **A sale:** B sells the whole `2/5` to C, C's `economicTransferDate` 2032-07-01. Part 2: B's 2032 is 1,374.55 on the purchase (cumulative 19,025.45 → 20,400.00) and 220.00 on the item; B's residual values stay 75,600.00 and 12,100.00, and B has nothing after 2032. C's own Acquisition is a component of its own: with the same Gutachten (`valuationDate` 2027-05-20, `evidenceDate` 2027-06-15) it is case 3 (`USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE`), and without an entry it runs at the band's 2 %.
- **Variant `FROM_START`:** the same Gutachten with `valuationDate` 2024-11-30 (whatever its `evidenceDate`): `1/33` from 2024-04, A 3,272.73 and B 2,181.82 in 2024 (today's figures, now without any open flag), `L` = 2057-03. Under Part 2 the item then runs 2030-01 to 2057-03 (327 months) with the fixed yearly amount (§59I amendment rule 8): A 726.61 each year with 181.53 in 2057; B 484.40 each year with 121.20 in 2057; sums 19,800.00 and 13,200.00 (before VC-X-150, cumulative: A 726.61, 726.60, … with 181.65; B 484.40, 484.41, … with 121.10).
- **Variant threshold:** `n` 48 with `valuationDate` 2027-05-20 gives 51 years from the first year: not shorter, the band column in every year, `USEFUL_LIFE_NOT_SHORTER` with `yearsFromFirstYear: 51`. Judged on `n` alone (the alternative of open question 4) it would be shorter.

### Not in VC-X-41 (pointers)

- **A second evidence** (a later Gutachten that shortens or lengthens the remaining life again): one entry per purchase (§59). A changed entry replaces the earlier one and is judged afresh; a history of evidences is not modelled.
- **The remaining useful life of R 7.4 Abs. 9 S. 2 for a building at the band's rate** (question 6, „ggf. tatsächliche ND“, without a shorter-life entry): `subsequentCostEnd.remainingUsefulLife.computed` stays `false`; §59B open question 2.
- **Judging the evidence:** DE judges nothing (B7; the BMF letter of 22.02.2023 was repealed on 01.12.2025). It records and shows; the person or the advisor confirms.
- **The release stages:** VC-X-45, §60A (decided 2026-11-02). A purchase with a shorter-life entry is stage 3, also unconfirmed.
- **Separate assets:** their `1/n` is the asset's own useful life (§59B), not § 7 Abs. 4 S. 2.

### Open questions for review

1. **Part 1 first, or both parts together.** **Proposal:** Part 1 first, as its own small PR: it stops the retroactive `1/n` now, and Part 2 follows when stage 3 is approached. **Alternative:** one PR with both parts. That means one review, but the wrong figure stays until the larger change is done. **Decided by the owner on 2026-11-02: the proposal.** Part 1 first, as its own implementation: no automatic retroactive computation, a later evidence not computable until the residual computation is supported.
2. **The evidence year.** **Proposal:** from January of `YE`, `n` whole years to December of `YE + n − 1` (the review: „ab dem Jahr“). **Alternative:** from the month of the Stichtag, `12·n` months, with the evidence year split between the band's rate and the spread. **Decided by the owner on 2026-11-02 (chat, Part 2): the proposal.** From January of `YE`, whole years to December of `YE + n − 1`: the AfA is an annual amount, the law knows a monthly share only for the years of acquisition and of sale, and the report says „ab dem Jahr“. The code implements both values of the parameter, as for `subsequentCostStart`; the Stichtag's month stays testable as the alternative. The advisor's written confirmation is part of the release of stage 3, not a prerequisite of the implementation (was: still open, blocking Part 2, „Januar-/Monatsbeginn der Umstellung“). **Re-presented on 2026-12-15** (the owner: „§59G Frage 2: ja, neu vorlegen als Spec-PR: Umstellung zum Stichtag des Gutachtens, frühestens im ersten verfahrensrechtlich offenen Jahr; keine Januar-Regel.“): §59I (VC-X-102) proposes the switch at the Stichtag's month, not before the first open year; until it is decided and implemented, the code keeps January of `YE`.
3. **The residual value spread.** **Proposal:** the exact `b_i · (1 − U)`, with one rounding per owner and year (§59A): the owners sum to the component by construction, and the series closes at `b_i`. **Alternative:** the rounded residual value `b_i − round(C_i(YE − 1))` spread exactly from `YE`. Both agree whenever the band years end on whole cents, as in the example. **Decided by the owner on 2026-11-02: the alternative, made precise.** Part 2 spreads the traceably carried-forward residual value after the AfA so far (`R_i`, the Restbuchwert shown), and no year before the switch changes through a new rounding ("Part 2").
4. **The threshold for a late evidence.** **Proposal:** `(YE − Y1) + n` below `shorterThanYears`: the building's actual useful life from the purchase. **Alternative:** `n` alone, as today. That admits, for example, 47 remaining years found three years after the purchase, although the actual life from the purchase is 50. **Decided by the owner on 2026-11-02 (chat, Part 2): the proposal**, `(YE − Y1) + n` below `shorterThanYears`, and `USEFUL_LIFE_NOT_SHORTER` with `yearsFromFirstYear`, as specified. § 7 Abs. 4 S. 2 EStG compares the building's actual useful life, which for the buyer runs from the purchase: the law's wording, not a reading, so **`Primärquelle` § 7 Abs. 4 S. 2 EStG** (`docs/germany/verification-checklist.md`, B7), and no advisor confirmation is needed. Part 1 does not depend on it ("The reading") (was: still open, blocking Part 2, „Schwellenprüfung bei spätem Nachweis“).
5. **An evidence before the contract year.** **Proposal:** not computable (`USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE`): its remaining life is not the buyer's. **Alternatives:** (a) computed from the start as today, overstating the remaining life by the years elapsed; (b) `n` reduced by the whole years from `YE` to `Y1`. **Decided by the owner on 2026-11-02 (chat, Part 2): the proposal**, not computable: the buyer needs an evidence as of their own purchase or later, and alternative (b) is an estimate, which the project does not make. Part 1 implements it; Part 2 keeps it (was: still open, not blocking).
6. **What `evidence.date` is.** **Proposal:** the Stichtag of the remaining life, with no new field and a new label only. **Alternative:** a separate `evidence.valuationDate` beside the document date, which means a migration of 0049's table and one more required field. **Decided by the owner on 2026-11-02: the alternative.** The document date and the Stichtag are stored apart (`evidence.date`, `evidence.valuationDate`), with Part 1's migration; existing entries are not reinterpreted (`USEFUL_LIFE_VALUATION_DATE_MISSING` until amended).
7. **Later costs: the remaining life only, or the taxpayer's choice.** **Proposal:** only „Restwert + HK über die Restnutzungsdauer“ (Part 2), which the review states as the rule. **Alternative:** a recorded election per entry (`laterCosts: "REMAINING_USEFUL_LIFE" | "PREVIOUS_RATE"`, required once an item exists in the pool, not computable without it), so that a taxpayer who used the allowed simplification sees the figures filed. **Decided by the owner on 2026-11-02: the proposal.** For now only the confirmed remaining-useful-life method; no automatic choice of method, and no election.
8. **Items that started before the switch.** **Proposal:** from `S`, their residual value is spread to `L` with the purchase's, since the building's residual value includes them. **Alternative:** they keep §59B's band-rate pool, and only the purchase switches; the pool then has two rates and its overflow again. **Decided by the owner on 2026-11-02 (chat, Part 2): the proposal.** Their residual value runs from `S` with the purchase's to `L`: capitalised later costs are part of the building's cost and so of the residual value the report's question 9 means („Restwert + HK über die Restnutzungsdauer“); the alternative, with two rates and an overflow, contradicts that answer. Not blocked by the advisor, since question 9 covers it (was: still open, blocking Part 2, „Einbeziehung vorhandener Kostenbestandteile“).
9. **An item after the evidenced life.** **Proposal:** not computable (`REMAINING_USEFUL_LIFE_ENDED`), so that a new evidence is recorded. **Alternative:** the band's rate on the item (§59B), as if no shorter life existed. **Decided by the owner on 2026-11-02: the proposal.** Not computable without a new clarification.
10. **Who confirms a late evidence.** **Proposal:** a user's `CONFIRMED` suffices, as for every shorter life (§59); the report's „Freigabevermerk“ is the review state with its evidence. **Alternative:** `FROM_EVIDENCE_YEAR` entries need `ADVISOR_CONFIRMED`, since they change a running AfA. **Decided by the owner on 2026-11-02: the alternative, extended.** A later evidence needs `ADVISOR_CONFIRMED`, its evidence and a release note (Freigabevermerk); otherwise `SHORTER_USEFUL_LIFE_RELEASE_MISSING` (Part 2). A `FROM_START` entry keeps a user's `CONFIRMED`.
11. **Declared and computed AfA** (new, named by the owner on 2026-11-02). What does DE do when the AfA declared in the returns for the years before `YE` differs from the AfA it computes for them? The carried-forward residual value rests on the AfA so far: which one, and how is a difference shown? **Decided by the owner on 2026-11-02 (chat, Part 2)** (no proposal or alternative had been stated; the owner's own rule): a late evidence needs the declared AfA recorded. For a `FROM_EVIDENCE_YEAR` entry the release needs, per owner, the cumulative AfA per the tax assessments through `YE − 1`, with an evidence reference, as a new field of the entry. Matching the computed AfA: the switch runs on the carried-forward residual value (open question 3). Differing: the years from `YE` are not computable, `DECLARED_AFA_DIFFERS` (open, both amounts in the details), and the case goes to the advisor; which residual value applies is a new point in `docs/germany/beratungsfragen.md` §4. Without a recorded declared AfA no release (`SHORTER_USEFUL_LIFE_RELEASE_MISSING` names `DECLARED_AFA`). `FROM_START` entries are unchanged ("Part 2", "The declared AfA of a late evidence") (was: still open, blocking Part 2, „Abweichungen zwischen erklärter und errechneter AfA“).

**Still open:** nothing that blocks Part 2. The four points that blocked it („Vor Teil 2 fachlich klären“, decided by the owner on 2026-11-02) and open question 5 are **decided by the owner on 2026-11-02 (chat, Part 2)**: (1) the switch from January of `YE` (open question 2, the proposal); (2) the threshold `(YE − Y1) + n` from the first year (open question 4, the proposal); (3) the cost parts begun before the switch run with the purchase from `S` to `L` (open question 8, the proposal); (4) the declared AfA recorded per owner and compared (open question 11, the owner's own rule); and an evidence before the contract year stays not computable (open question 5, the proposal). **For the release of stage 3, in writing from the advisor** (`docs/development/freigabe-afa-erfassung.md`, stage 3): the switch from January (open question 2) and the residual value when the declared AfA differs (open question 11, `docs/germany/beratungsfragen.md` §4). Open questions 4 and 8 need no further confirmation: the law (§ 7 Abs. 4 S. 2 EStG) and the report's question 9 cover them.


### As implemented (VC-X-41 Part 1)

Part 1 as specified above, with the owner's decisions of 2026-11-02 (Part 1 first; the Stichtag stored apart from the document date, existing data not reinterpreted; costs after the evidenced useful life not computable without a new clarification; a later evidence needs `ADVISOR_CONFIRMED`, evidence and a release note) and these deviations and readings (the conservative one wherever the text left a choice; those needing the owner are listed in the PR as questions):

1. **The Stichtag apart from the document date** (open question 6, the alternative). The entry's `evidence` gains `valuationDate` (a business date, **required** on every entry a create or amend sends: `400 REQUIRED`); `evidence.date` stays the document's date and is never read as the Stichtag. The entry gains `releaseNote` (optional, trimmed, 1–500). Both are facts of the entry: a changed Stichtag or release note resets its review state as a changed evidence does (§59 amend), so setting the Stichtag on an entry stored before 0056 is an explicit change by a person, never a reading. The amend sends the whole entry, so an omitted `releaseNote` is none. **Decided by the owner on 2026-11-02, second round (238-5):** a `valuationDate` after `evidence.date` is refused with `422` at create and amend: **implemented**, item 13.
2. **Migration 0056:** `depreciation_asset_useful_life` gains `valuation_date` (`date`, nullable) and `release_note` (1–500); **no backfill**, the rows stored before keep `NULL`. The guard `depreciation_asset_useful_life_valuation_date` refuses **an insert or an update** without `valuation_date` (§59G names an insert trigger; every update path writes the whole entry, so the update is refused too, and `NULL` remains only on a row no write has touched since 0056). `depreciation_schedule_version_component` gains `shorter_life_valuation_date`, set exactly when `kind` is `ACQUISITION` and `rate_kind` is `SHORTER_USEFUL_LIFE` (CHECK `depreciation_schedule_version_component_shorter_life`). `up` refuses while a recorded version exists; `down` refuses while a row states a Stichtag or a release note, or a recorded version exists.
3. **An entry without a Stichtag** (every entry stored before 0056) is not computable in every year, component reason `USEFUL_LIFE_VALUATION_DATE_MISSING` (open, `details: { acquisitionId, evidenceDate }`), placed directly after `USEFUL_LIFE_NOT_CONFIRMED` with `USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE` (the two exclude each other). Its later costs stop with it (the part reason names the purchase). An unconfirmed entry keeps `USEFUL_LIFE_NOT_CONFIRMED` alone, whatever its Stichtag: the case is judged only for a confirmed entry with a start.
4. **The three cases** are judged on the Stichtag's year as specified (`FROM_START` for `YC` ≤ `YE` ≤ `Y1`, `FROM_EVIDENCE_YEAR` for `YE` > `Y1`, `USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE` for `YE` < `YC`). The `details` name both dates: `evidenceDate` (the document's) and `valuationDate` (the Stichtag). `SHORTER_USEFUL_LIFE`'s `details` are `{ usefulLifeYears, evidenceDate, valuationDate, method, fromYear, lastMonth }` (for `FROM_EVIDENCE_YEAR`, `lastMonth` is Part 2's `L`, informative).
5. **The threshold for a late evidence** (open question 4, then still open; **decided by the owner on 2026-11-02 (chat, Part 2): `(YE − Y1) + n`, to implement with Part 2**, which replaces this item's judgement for a late evidence) is judged on `n` alone,
 below the band's `shorterThanYears` of the version selected for `YE`: below it the years from `YE` are not computed, which is right under either reading; not below it the entry is not shorter under either reading (the band in every year, `USEFUL_LIFE_NOT_SHORTER` open, `details: { usefulLifeYears, shorterThanYears }`). `yearsFromFirstYear` is not added (it is Part 2's reading). A threshold that cannot be read is never taken as "not shorter". **Confirmed by the owner on 2026-11-02, second round (238-6):** a late evidence that is not shorter gets the band in every year, `USEFUL_LIFE_NOT_SHORTER` open and no release check, as intended; the open flag makes the person clean up the ineffective entry.
6. **The release of a late evidence in Part 1** (**the evidence part superseded by the owner's decision 238-3 of 2026-11-02, second round: only the entry's own `documentReference` counts, the asset's `sourceReferences` no longer; implemented**, below; 238-1 and 238-2 confirm the rest: a `releaseNote` accepted in any review state and counting only with `ADVISOR_CONFIRMED`, no `advisorPartyId` needed). §59G makes `SHORTER_USEFUL_LIFE_RELEASE_MISSING` Part 2's; Part 1 already shows it, as a second owner's reason beside `SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED` from `YE` on, while the rule's `lateEvidenceRelease` (`ADVISOR_CONFIRMED`, the entry's own `evidence.documentReference`, a release note) is not met (`details: { acquisitionId, missing }`, in the order `ADVISOR_CONFIRMED`, `EVIDENCE`, `RELEASE_NOTE`). The years before `YE` stand either way: they are the band's, with or without the entry. So `lateEvidenceRelease` is in both versions already in Part 1, and the person sees what the release lacks before Part 2 exists. `SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED`'s `details` are `{ acquisitionId, evidenceDate, valuationDate, firstYear, fromYear }`. **Only the entry's own evidence counts** (Entscheidung des Projektinhabers, 2026-11-02, 238-3: „nur der eigene Beleg des Eintrags“): `EVIDENCE` is missing while `evidence.documentReference` is `null`, whatever the asset's `sourceReferences` name; they have no date, and 238-5 presumes the evidence's date. Until then (PR #238) the asset's `sourceReferences` counted too. The rule says it: `lateEvidenceRelease.evidence` is `"ENTRY_DOCUMENT_REFERENCE"` (was `true`; the other value, `"NOT_REQUIRED"`, asks for none and serves the test registry). Only the reason's `missing` changes; no amount, no fingerprint (`sourceReferences` were never an input) and no other flag. **Unchanged by the decisions of 2026-11-02:** the release note may be recorded in any review state and counts only with `ADVISOR_CONFIRMED` (238-1); `ADVISOR_CONFIRMED` suffices without an advisor role (238-2, §57); a create or amend accepts a late evidence that is not released (238-4: the facts are recorded, the computation refuses; tests pin it); an entry not shorter keeps the band in every year with `USEFUL_LIFE_NOT_SHORTER` open and no release check (238-6).
7. **From `YE` on** the component works as `DISPOSAL_DATE_MISSING`: every owner's year `NOT_CALCULABLE`, the component's and the property's amount, cumulative and residual value `null` (never 0.00), the years listed as far as the band's own end; the component's `end` is `null` (not known), its `rate` the band's. The tax-year view reads the year `DEPRECIATION_NOT_AVAILABLE` (or `PARTIAL`) with the gap's reasons.
8. **The four places of the rate** (`nominalMonths` via `rateOfYear`, the item part's rate, the pool's allowance and `nominalLastMonth`) read the purchase's `rateEntry`, which is the entry only for `FROM_START` and otherwise `undefined` (the band); none reads the stored entry. `rateOfYear` takes only `usefulLifeYears` and `reviewState`, so `version-compute.ts` rebuilds the entry without the type cast.
9. **Later costs** (`subsequentCostRate.shorterLife: NOT_COMPUTABLE`): every purchase of the owner's pool is checked, not only the one that gives the rate (as §59C's "As implemented" 3). A part that starts after the evidenced life's last month gets `REMAINING_USEFUL_LIFE_ENDED` (`details: { acquisitionId, lastMonth }`) already in Part 1 (the owner's decision on open question 9; §59G lists the reason under Part 2): for `FROM_START` the purchase's own last month, for `FROM_EVIDENCE_YEAR` December of `YE + n − 1`. The rule records it as `subsequentCostRate.afterRemainingLife: NOT_COMPUTABLE`. An earlier stop of a part (a later evidence's year) is kept when the pool's purchase is also not computable; a year without a rule is still looked for before that stop.
10. **The rule, in place** (`DE_AFA_BUILDING_LINEAR@1` and `@2`, identical, a registry test): `shorterUsefulLife` gains `evidenceDate: "DOCUMENT_DATE"`, `valuationDate: { required: true, missing: "NOT_COMPUTABLE" }`, `fromStart: "STICHTAG_NOT_AFTER_FIRST_YEAR"`, `evidenceBeforeContractYear: "NOT_COMPUTABLE"`, `fromEvidenceYear: "NOT_COMPUTABLE"`, `lateEvidenceRelease: { reviewState: "ADVISOR_CONFIRMED", evidence: "ENTRY_DOCUMENT_REFERENCE", releaseNote: true }` (238-3; `evidence` was `true` until then) and `source`; `subsequentCostRate` is `{ rate, shorterLife: "NOT_COMPUTABLE", afterRemainingLife: "NOT_COMPUTABLE", legalBasis }` (`shorterLifeVerified` withdrawn). The code reads `lateEvidenceRelease` (a test registry turns its tests); the `NOT_COMPUTABLE` values have one value each in Part 1. The pinned hashes of both versions are updated explicitly in `frozen-rules.test.ts`, again for 238-3 (a counter-check recomputes the former hashes from the value `true`); `DE_AFA_MOVABLE_LINEAR@1` and `DE_CATEGORY_DEFAULTS@1` are unchanged. Recording stays disabled.
11. **Recorded versions:** a purchase component's inputs carry `shorterLifeValuationDate` only when a shorter life is used (`FROM_START`); no key on any other component, so no other fingerprint changes. A late evidence is recorded (if ever) as `BAND` years only, and its years from `YE` are not recordable (not computable). `SCHEDULE_CALCULATION_VERSION` stays 1.
12. **Not in Part 1:** the component's `rate.shorterUsefulLife` block and the years' `annualFraction` (Part 2's response); the asset's `rate` read is unchanged.
13. **A Stichtag after the evidence's date** (Entscheidung des Projektinhabers, 2026-11-02, 238-5: „ablehnen, `422`. Ein Beleg kann keinen Stichtag nach seinem eigenen Datum bezeugen; das ist ein Strukturfehler an der Grenze, kein Steuerurteil.“). Create and amend refuse the first entry, in the order named, whose `evidence.valuationDate` lies after its `evidence.date`: **`422 VALUATION_DATE_AFTER_EVIDENCE_DATE`**, "A shorter useful life's valuationDate must not lie after its evidence's date.", `details: { index, acquisitionId, valuationDate, evidenceDate }` (§59's error table; `index` the entry's position in `shorterUsefulLives` as #241 proposes, `acquisitionId` beside it as every entry refusal of §59 names it). Equal dates are allowed. The code follows the central table's `422`s for a date that must not lie after another (`STATEMENT_AFTER_CLOSING`, `REFUND_YEAR_OUT_OF_RANGE`); it is a `422`, not a field `400`, since it relates two fields, and not a tax reason, since it judges no law. It is judged on the body alone, but only once the Realm's record is found, so another Realm's asset or PropertyReference stays `404` first: on create right after the PropertyReference (before the advisors, the Acquisitions and `BUILDING_ASSET_EXISTS`), inside the transaction, so a claimed `Idempotency-Key` rolls back with it; on amend after `ASSET_NOT_ACTIVE`, over every entry of the list named (the whole list). Nothing is written (no row, no AuditRecord, no key). An amend that does not name `shorterUsefulLives` judges nothing, so an entry stored before 0056 (no Stichtag) is not touched. **Migration 0059** (`0059_shorter_life_valuation_not_after_evidence`) adds the CHECK `depreciation_asset_useful_life_valuation_not_after_evidence` (`valuation_date IS NULL OR valuation_date <= evidence_date`) for every other writer; its `up` refuses while a row already states a later Stichtag (`23514`; such a row is amended first, never changed silently), its `down` drops the CHECK. No backfill; no amount and no fingerprint changes.

### Decided on 2026-11-02, second round: what follows (VC-X-41 follow-up)

Part 1 as implemented stays in force until the follow-up lands; nothing here changes code. Recording stays disabled. **Implemented by the follow-up (#244, migration 0059):** "As implemented (VC-X-41 Part 1)" 1, 6, 10 and 13 record how; its deviations: the `422`'s `details` carry `acquisitionId` beside `index`, and a DB CHECK guards it too.
1. **238-3, only the entry's own evidence** (replaces "As implemented" 6's evidence): the release of a `FROM_EVIDENCE_YEAR` entry counts `EVIDENCE` as present only when the entry's `evidence.documentReference` is set; the asset's `sourceReferences` no longer count. `SHORTER_USEFUL_LIFE_RELEASE_MISSING` then names `EVIDENCE` for an entry without its own `documentReference`, whatever the asset's `sourceReferences` hold. Where `lateEvidenceRelease` changes shape, `DE_AFA_BUILDING_LINEAR@1` and `@2` change in place (§60 open question 11, before the first enablement) with their pinned hashes updated explicitly in `frozen-rules.test.ts` and a counter-check.
2. **238-5, a Stichtag after the document's date** (new): create and amend refuse an entry with `evidence.valuationDate` after `evidence.date`, `422` (proposed `VALUATION_DATE_AFTER_EVIDENCE_DATE`, "Reasons, flags and the response" above), mapped in `api/error-answers.ts`; nothing written (no row, no AuditRecord, no `Idempotency-Key`). Whether a DB CHECK also guards it is the follow-up's choice; if one is added, it needs its schema test past the repository with a counter-check and a mutation. A route's answers change, so `docs/development/api-inventory.md` is regenerated if it lists them.
3. **Confirmed, no change:** 238-1 (a `releaseNote` accepted in any review state, counting only with `ADVISOR_CONFIRMED`), 238-2 (no `advisorPartyId`), 238-4 (create and amend accept a late evidence that is not released; the schedule refuses), 238-6 (a late evidence that is not shorter: the band in every year, `USEFUL_LIFE_NOT_SHORTER` open, no release check). Their existing tests stand.

**Tests the follow-up must have:** a late evidence `ADVISOR_CONFIRMED` with a release note and the asset's `sourceReferences` but no `documentReference` → `SHORTER_USEFUL_LIFE_RELEASE_MISSING` with `missing: ["EVIDENCE"]`; with its `documentReference` → `EVIDENCE` not missing; a `releaseNote` on an `UNREVIEWED` entry accepted and not counted until `ADVISOR_CONFIRMED`; create and amend with `valuationDate` one day after `evidence.date` → `422` with the details, nothing written (row counts, `audit_record`, `idempotency_key`), the same day and the day before → accepted; the refusal in another Realm's asset still `404` first; unchanged money sums of the schedule for every case Part 1 computes. **Mutations** (each alone): the asset's `sourceReferences` counted again; the `422` dropped, or applied to `valuationDate` equal to `evidence.date`; the `releaseNote` refused without `ADVISOR_CONFIRMED`.

### Decided on 2026-11-02 (chat): what follows for Part 2 (VC-X-41 Part 2)

The answers to open questions 2, 4, 5, 8 and 11 (Entscheidung des Projektinhabers, 2026-11-02) are recorded under "Open questions for review" above and worked into the body. Part 1 as implemented stays in force until Part 2 lands; nothing here changes code. Productive AfA recording stays disabled, and no unconfirmed tax assumption reads as released: the switch from January (open question 2) and the residual value when the declared AfA differs (open question 11) need the advisor's written confirmation for the release of stage 3.

**The order** (Entscheidung des Projektinhabers, 2026-11-02): Part 2 changes `shorterUsefulLife.fromEvidenceYear` (`NOT_COMPUTABLE` → `RESIDUAL_OVER_REMAINING_LIFE`) and `subsequentCostRate.shorterLife` (`NOT_COMPUTABLE` → `REMAINING_USEFUL_LIFE`) of `DE_AFA_BUILDING_LINEAR@1` and `@2`, in place (§60 open question 11), with their pinned hashes updated explicitly in `frozen-rules.test.ts` and a counter-check. These rules freeze at the first enablement of stage 1, so **Part 2 lands before it** and is a prerequisite of stage 1 in `docs/development/freigabe-afa-erfassung.md`. The case itself stays stage 3 (§60A, `SHORTER_USEFUL_LIFE_ENTRY`), and `DE_RECORDING_STAGES@1` is unchanged.

**VC-X-41 Part 2** (**implemented by #251**, migration 0061; "As implemented (VC-X-41 Part 2)" below; backlog "VC-X-41 Part 2"): the body above ("Part 2: the residual value over the remaining useful life", "The rule, in place", "Reasons, flags and the response", "In the database", "Recorded versions and the fingerprint"), with:
1. **Open question 2, the switch:** `S` = January of `YE`, `L` = December of `YE + n − 1`. The parameter (`evidenceYearCounts`) has both values implemented; the Stichtag's month (`S` the Stichtag's month, `12·n` months, the evidence year split between the band and the spread) is tested with a test registry.
2. **Open question 4, the threshold:** `(max(YE, Y1) − Y1) + n` below the band's `shorterThanYears` of the version selected for `max(YE, Y1)`; not shorter → the band in every year, `USEFUL_LIFE_NOT_SHORTER` with `yearsFromFirstYear`, no release check (238-6). It replaces "As implemented (VC-X-41 Part 1)" 5's judgement on `n` alone. `FROM_START` stays judged on `n`.
3. **Open question 8, parts begun before `S`:** §59B's band-rate pool up to `S − 1`, then each part's rest `1 − u_p(S − 1)` spread evenly to `L`; no overflow, `POOLED_BASIS` and `PER_ITEM_SERIES` equal, no `SUBSEQUENT_COST_END_TO_VERIFY` in such a pool from `S`.
4. **Open question 11, the declared AfA:** the new field of the entry (per owner, cumulative through `YE − 1`, an evidence reference), stored with **a migration** (the next free number at implementation; VC-X-28 takes 0060); matching → `R_i`; differing → `DECLARED_AFA_DIFFERS` from `YE` for that owner; missing → `SHORTER_USEFUL_LIFE_RELEASE_MISSING` with `DECLARED_AFA`. The stored inputs and the fingerprint gain it from `YE` (a changed declared AfA changes the years from `YE`, none before). `FROM_START` entries neither need nor read it.
5. **Open question 5:** unchanged, `USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE` in every year; Part 1's tests stand.

**Tests Part 2 must have** (beside the Part 2 items of "Tests the implementation must have" above):
- **The switch:** the example literally with `S` 2027-01 (A 4,123.64 in 2027, `L` 2059-12, the sums 144,000.00 and 96,000.00); with a test registry for the Stichtag's month, 2027 split (January to April at the band, May to December spread; `L` 2060-04) and the sums unchanged; a Stichtag on 1 January and one on 31 December of `YE` giving the same years under the January value.
- **The threshold:** `Y1` 2024, `YE` 2027, band 50: `n` 46 shorter (49), `n` 47 not (50; `USEFUL_LIFE_NOT_SHORTER` with `yearsFromFirstYear: 50`, the band in every year, no release check); `FROM_START` with `n` 47 judged on `n` (shorter); the threshold read from the version selected for `max(YE, Y1)`.
- **Parts begun before `S`:** an item started in 2025 (the band to 2026-12, then its rest to 2059-12) beside one started in 2030 (`1/(L − first + 1)`), both ending in `L` to the cent; a refund begun before `S`; `POOLED_BASIS` and `PER_ITEM_SERIES` equal; no `SUBSEQUENT_COST_END_TO_VERIFY` from `S`; an heir part and `NOT_OWNED` at the band, unaffected; the owners and `NOT_OWNED` summing to the component and the property to the cent.
- **The declared AfA:** both owners matching (A 7,920.00, B 5,280.00 in the example) → computed from `R_i`; A matching and B one cent off → A computed, B not computable from `YE` with `DECLARED_AFA_DIFFERS` (both amounts, `throughYear` 2026), the component's and the property's figures `null` from `YE`, never 0.00, B's years before `YE` unchanged; none recorded for B → `SHORTER_USEFUL_LIFE_RELEASE_MISSING` naming `DECLARED_AFA` for B only; a declared AfA through another year than `YE − 1` → counted as missing (proposed); a `FROM_START` entry without declared AfA computed as before; the field's guards past the repository (schema test with a counter-check and a mutation); the AuditRecord of create and amend naming the change; another Realm's asset `404`.
- **Recorded versions:** the round trip and the reproduction with the declared AfA stored; a changed declared AfA changing the fingerprint from `YE` only.
- **Unchanged money sums:** every case Part 1 computes keeps its figures (`FROM_START`, the band years before `YE`), byte-identical; ACC7 and ACC8 unchanged.
- **Rules:** both versions identical (a registry test); the pinned hashes updated explicitly with a counter-check recomputing Part 1's; `DE_AFA_MOVABLE_LINEAR@1`, `DE_CATEGORY_DEFAULTS@1` and `DE_RECORDING_STAGES@1` unchanged.

**Mutations** (each applied alone, restored byte for byte; beside "Counter-checks and mutations" above):
- `S` at the Stichtag's month under the January value, or in January under the test registry's month value;
- the threshold judged on `n` alone for a late evidence (`n` 47 three years after the purchase computed as shorter);
- a part begun before `S` kept at the band's rate after `S` (two rates, the overflow back);
- the declared AfA ignored (a differing amount computed from `R_i`), or compared with a tolerance;
- a missing declared AfA released;
- `DECLARED_AFA_DIFFERS` raised for every owner when one owner differs;
- the declared AfA demanded of a `FROM_START` entry;
- the declared AfA left out of the stored inputs or of `inputFingerprint`;
- `fromEvidenceYear` or `shorterLife` left at `NOT_COMPUTABLE` in one of the two versions.

### As implemented (VC-X-41 Part 2)

Part 2 as specified above, with the owner's decisions of 2026-11-02 on open questions 2, 4, 5, 8 and 11 (Entscheidung des Projektinhabers, 2026-11-02; the verbatim text and its body are #250's, `docs/vc-x-41-part2-decisions`, whose proposed names this implementation takes) and these readings and deviations (the conservative one wherever the text left a choice; those needing the owner are listed in the PR as questions). Productive recording stays disabled; nothing here enables it, and no unconfirmed tax assumption reads as released (the switch from January and the residual value when the declared AfA differs stay to be confirmed in writing by the advisor for stage 3). **Migration 0061** (`0061_shorter_life_declared_afa`; after VC-X-28's 0060, #249, and the decisions of #250, both merged first).

1. **The rule, in place** (`DE_AFA_BUILDING_LINEAR@1` and `@2`, identical, a registry test; before the first enablement, §60 open question 11): `shorterUsefulLife` takes `fromEvidenceYear: "RESIDUAL_OVER_REMAINING_LIFE"` (the other value `NOT_COMPUTABLE` keeps Part 1's guard and serves the test registry `part1Registry`), `residualValue: "CARRIED_FORWARD_ROUNDED"`, `evidenceYearCounts: "FROM_JANUARY"` (the other value `FROM_VALUATION_MONTH` implemented and tested), `thresholdYears: "FROM_FIRST_YEAR"`, `lateEvidenceRelease.declaredAfa: "PER_OWNER_THROUGH_YEAR_BEFORE"` (the other value `NOT_REQUIRED` serves the test registry), `declaredAfaDiffers: "NOT_COMPUTABLE"` and the new `source`; `subsequentCostRate` takes `shorterLife: "REMAINING_USEFUL_LIFE"` (the other value `NOT_COMPUTABLE` implemented) and `partsBeforeSwitch: "RESIDUAL_TO_LAST_MONTH"`. The pinned hashes of both versions are updated explicitly in `frozen-rules.test.ts` (@1 `faf89a3f…5d87`, @2 `cae4d35f…36f8`); a counter-check rebuilds Part 1's parameters and recomputes the former pins (`e7cc8abb…5fce`, `b7cd96ab…33d8`), and each Part 2 value moves the hash. `DE_AFA_MOVABLE_LINEAR@1`, `DE_CATEGORY_DEFAULTS@1` and `DE_RECORDING_STAGES@1` are unchanged.
2. **The switch** (open question 2): `S` = January of `YE`, `L` = December of `YE + n − 1`; under `FROM_VALUATION_MONTH` `S` is the Stichtag's month and `L = S + 12·n − 1` (the evidence year split between the band and the spread). From `S` the component's nominal step is `(1 − U) / (L − S + 1)` (`nominalMonths`); each year's `rate` is `SHORTER_USEFUL_LIFE` with `annualFraction` `12·` that (`"63/2200"` in the example), `BAND` before.
3. **The residual value per owner** (open question 3): from `S` the owner's step is `R_i / (12·n)` weighted by the still-held fraction, `R_i = b_i − round(b_i · C_i(S − 1))` (`accumulateMonths` with a spread): the Restbuchwert shown at the end of `YE − 1` under `FROM_JANUARY`; under `FROM_VALUATION_MONTH` the amount at the end of `S − 1` rounded once (no year before `YE` changes either way). Every year before `YE` is byte-identical to the band only and to Part 1 (tests).
4. **The threshold** (open question 4): `(YE − Y1) + n` below the band's `shorterThanYears` of the version selected for `YE`; not below it, the band in every year with `USEFUL_LIFE_NOT_SHORTER` open, `details: { usefulLifeYears, shorterThanYears, yearsFromFirstYear }`, no release check (238-6). A `FROM_START` entry is judged on `n`, and its `USEFUL_LIFE_NOT_SHORTER` carries `yearsFromFirstYear: n` too. This replaces "As implemented (VC-X-41 Part 1)" 5.
5. **The release, per owner** (open questions 10 and 11): an owner's years from `YE` are computed only when the entry is `ADVISOR_CONFIRMED`, names its own `documentReference` and carries a release note, **and** the owner's declared AfA through `YE − 1` is recorded and equals, to the cent, the cumulative AfA DE shows for that owner at the end of `YE − 1`. Otherwise that owner's years from `YE` are not computable: `SHORTER_USEFUL_LIFE_RELEASE_MISSING` (`details: { acquisitionId, missing }`, in the order `ADVISOR_CONFIRMED`, `EVIDENCE`, `RELEASE_NOTE`, `DECLARED_AFA`) and/or `DECLARED_AFA_DIFFERS` (open, `details: { acquisitionId, throughYear, declaredAfa, computedAfa }`, both as money). Both are owner reasons (the other owners compute); the component's and the property's figures of such a year are `null`, never 0.00, and the component's `end` is `null`. A declared AfA through another year than `YE − 1` counts as none (#250's reading). An owner whose tenure ends before `S` is not affected (no declared AfA asked of them). `FROM_START` entries neither need nor read the declared AfA.
6. **Still not supported, `SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED` kept** (withdrawn wherever Part 2 computes): (a) under the rule value `fromEvidenceYear: NOT_COMPUTABLE` (Part 1's guard, component-wide); (b) **an owner whose share was reduced between the first year and `S`** (held only in part at `S`): the residual value shown includes the sold fraction's, which keeps it (P8-D8), so `R_i` is not the held part's; the owner's reason carries `cause: "SHARE_REDUCED_BEFORE_SWITCH"` (the conservative reading; §59G's text covers reductions in or after `YE` only). A reduction or sale in or after `YE` is computed as specified (the sold residual stays).
7. **Later costs** (open questions 8 and 9): in a pool whose **governing** purchase applies a shorter life (from the start, or a late evidence under Part 2), every item part steps `(1 − u_p) / (L − m + 1)` from `max(S, first month)` (`spreadRate`, `stepOf`), the band before `S` (a part begun before the switch), so it ends in `L` to the cent; refunds alike; no overflow, the pool is not walked pooled (`POOLED_BASIS` = `PER_ITEM_SERIES`, no `SUBSEQUENT_COST_END_TO_VERIFY`). A part after `L`: `REMAINING_USEFUL_LIFE_ENDED`. An owner of the purchase stopped from `YE` (item 5) stops that owner's item part from `YE` with the first of the owner's reasons. **Still `SUBSEQUENT_COST_SHORTER_LIFE_NOT_SUPPORTED`:** a pool in which a purchase with an applying shorter life is **not** the governing one (two rates in one pool), a governing such purchase that is not computable, and every case under `subsequentCostRate.shorterLife: NOT_COMPUTABLE`. Heir parts and `NOT_OWNED` keep the band, unaffected. The item part's `rate` shown is `12/(L − first + 1)` from `S`'s year (e.g. `1/30` for 2030-01 to 2059-12).
8. **`rateEntry` kept at the two sites of #238/#240** (`nominalLastMonth` and the pooled walk's allowance, `item-pools.ts`), and pinned: under Part 2 they differ from `w.entry` for a late evidence that is not shorter from the first year (`n` 48, three years after `Y1`: `1/48` with `w.entry`, the band with `rateEntry`); the survivor M6 of #238 now turns red (`schedule-residual-items.test.ts`).
9. **The declared AfA, a field of the entry**: `declaredAfa: [{ partyId, throughYear, amount, evidenceReference }]` on each entry of `shorterUsefulLives` (create and amend; omitted or `null` is none, the whole entry is named; in `partyId` order on read). A fact of the entry: a change resets its review state as a changed evidence or release note does, and the AuditRecords (`CREATED`'s `shorterUsefulLives`, `AMENDED`'s `changedEntries`) carry it. **Validation:** `partyId` a uuid, each owner once (`DUPLICATE`), at most 20 (`OUT_OF_RANGE`); `throughYear` 2000–2100 (`OUT_OF_RANGE`); `amount` EUR money, never negative (`NEGATIVE_AMOUNT`; another currency `NOT_ALLOWED`); `evidenceReference` trimmed 1–500; no other key; a Party unknown in the Realm `404 NOT_FOUND` (`PartyNotFoundError`, after the advisors); an entry whose Stichtag lies in or before its Acquisition's contract year with a declared AfA is **`422 DECLARED_AFA_NOT_APPLICABLE`** (`details: { index, acquisitionId, valuationDate, contractDate }`; the code is this implementation's, **to be confirmed by the owner**): such an entry is `FROM_START` (or case 3) whatever the transfer date, so its declared AfA could never be read; checked after the Acquisitions, nothing written. A Stichtag after the contract year but not after the first year (a transfer in a later year) is accepted and the declared AfA ignored (238-4: the transfer date can still change). **Why `jsonb` and not a child table** (§59G left it to the implementation; `data-model.md` says of `shorterUsefulLives` "rows of their own, never as a blob", and AGENTS.md §28 asks for a justification): the list is a closed, small, fixed-shape value of one entry, always written and read with the entry as a whole and never queried or referenced on its own; every rule a child table would enforce is enforced on the row by the trigger of item 10, the owner's Realm included (only a foreign key's protection against deleting the Party is missing: the API deletes no Party, a Party ends as `INACTIVE`, P2-D1, and a buyer's Party is also held by its Ownership's foreign key); and it follows the precedents `rental_contract_reference.rent_due_days` (0046) and the WEG special levy's `instalments` and `uses` (0044). A declared AfA of a Party without a part in the entry's purchase is accepted (owner question 4) and ignored by the schedule; `data-model.md` records the same.
10. **Migration 0061:** `depreciation_asset_useful_life.declared_afa` (`jsonb NOT NULL DEFAULT '[]'`, **no backfill**: every stored row reads `[]`), CHECK `depreciation_asset_useful_life_declared_afa_array` (an array of at most 20); the guard `depreciation_asset_useful_life_declared_afa` (before insert or update): the shape and the keys, the amount `^(0|[1-9][0-9]{0,12})[.][0-9]{2}$` and the year 2000–2100 (`23514`), the reference 1–500 (`23514`), the owner a Party of the entry's Realm (`23503`), each once (`23505`), and only with a Stichtag whose year lies after the Acquisition's contract year (`23514`); `depreciation_schedule_version_component.shorter_life_declared_afa` (`jsonb`) with CHECK `depreciation_schedule_version_component_declared_afa` (only beside a Stichtag, an array). `up` refuses while a recorded version exists; `down` refuses while an entry states a declared AfA or a recorded version exists. The column is `jsonb` on the entry's row by the justification of item 9, the trigger standing in for the foreign key to `party` (`23503` for a Party of another Realm or none).
11. **Recorded versions:** a late evidence's component records `rate.kind` `SHORTER_USEFUL_LIFE` with `usefulLifeYears`, its Stichtag and the owners' declared AfA through `YE − 1` in cents (`shorterLifeDeclaredAfa`); `computeSchedule(storedInputs)` re-derives `S` and `L` from the Stichtag and the registry's `evidenceYearCounts`, the owners' spread and the items' `spreadRate` (`version-compute.ts`). The declared AfA counts in `inputFingerprint(Y)` from `YE` only (truncated before it); the Stichtag from the first year, as for `FROM_START` (a superset of "from the earlier `S`", conservative). A recorded component is computable, so its declared AfA matched. `SCHEDULE_CALCULATION_VERSION` stays 1 (0061 refuses while a version exists). The case stays stage 3 (`SHORTER_USEFUL_LIFE_ENTRY`, §60A).
12. **The response** (additively): the component's `rate.shorterUsefulLife` `{ usefulLifeYears, valuationDate, evidenceDate, method, fromYear, lastMonth }` or `null` (also under Part 1's guard, where the `SHORTER_USEFUL_LIFE` flag is shown), `rate.ratePercent` the effective annual fraction ×100 half-even to four places (`3.0303` for `1/33`, unchanged for `FROM_START`); each purchase year's `rate: { kind, annualFraction }` (item years have none). The asset's `rate` read is unchanged (it shows `1/n` per entry, judged on `n`).
13. **Open question 5:** unchanged, `USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE` in every year, whatever the declared AfA.

### Note of 2026-12-28: later costs with a shorter useful life stay open (H2; no change)

The tax research of 2026-12-28 (S-H2, confirmed orally by the Kanzlei for the original version with checksum `946b0d5e…fb28`, laut Projektinhaber; `docs/germany/steuerrecherche-2026-12-28-abgleich.md`) does **not** confirm the assumption "unchanged end without a new estimate": R 7.4 Abs. 9 Satz 1 EStR asks in principle for a new estimate from the state at the end of the works, Satz 2 allows the previous percentage as a simplification, and a missing expert opinion alone justifies neither. **The new estimate is a case for the Kanzlei (Einzelfall)**; DE computes on as today (Part 2: the residual value plus the later costs over the remaining useful life up to the unchanged end) and keeps the years open with `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY` (Entscheidung des Projektinhabers, 2026-12-28, Punkt 6). An input for the new estimate (reason, identity of the asset, year of origin, Stichtag, method, new last month or rate, residual value, document) is backlog VC-X-152, built only for a real case. No rule, flag or pin changes.

---

# 59H. A Later Addition to an Einbauküche: Residual Value plus Addition over the Remaining Life (VC-X-101, implemented: migration 0081)

**Status:** **specified and decided (Entscheidung des Projektinhabers, 2026-12-15: open questions 1, 2 and 4–7 as proposed, 3 differs); amended on 2026-12-18 (Entscheidung des Projektinhabers, 2026-12-18: rule 1 (c) „Januar“ dropped, the code released; "Amended" at the end of this section); open question 8 decided (Entscheidung des Projektinhabers, 2026-12-19: as proposed, the flag open; "Decided … question 8" at the end of this section); implemented (VC-X-101, migration 0081; "As implemented" at the end of this section).** The tax advisor confirmed the calculation orally on 2026-12-18, to the research document with checksum `60add355…65fc5` (S-C1 „Trifft zu“; S-C2 „Trifft nicht zu“, corrected: an addition counts from the start of its year in whatever month it comes), as the owner reports (`docs/germany/steuerrecherche-2026-12-18.md`). The owner gave the code go on the same day: this spec pull request first, then the code pull request with the migration for `role`. The code changes `DE_AFA_MOVABLE_LINEAR@1` in place (its pinned hash moves, rule 6) and no switch and no release stage: recording stays disabled, and an asset with an addition stays at stage 3.

**What it amends:** §59B ("Its schedule", "An item dated in a later calendar year than `acquiredOn`", and open question 5 as decided on 2026-10-31), for one case only. **Unchanged guarantees:**
- an item in `acquiredOn`'s year, and every later item outside the case of rule 1, is computed exactly as §59B computes it today;
- the building's schedule, pools and items (§59A, §59B, §59G) do not change;
- the schedule stays computed on every read (P8-D10);
- recording stays disabled;
- `MOVABLE_ASSET_LATER_ADDITION` stays a stage-3 criterion (§60A);
- no amount is ever shown as confirmed while the tax treatment is open.

### The decided basis (verbatim)

The owner on 2026-12-15, on P8 of the tax research of 2026-12-15 (`docs/germany/steuerrecherche-2026-12-15.md` §3):

> 5. **P8: Spec-PR ja, Code nein.** Die Spezifikation für genau den einen Fall (Ergänzung wird Teil der Küche, Zugang zum Jahresbeginn, Restnutzungsdauer unverändert) darf geschrieben werden. Die Umsetzung bleibt gesperrt, bis eine Fachperson den Rechenweg bestätigt; C4 nennt ihn „plausibel“, nicht belegt. Alles andere bleibt `LATER_ITEM_TO_VERIFY`.

The research behind it is not a professional confirmation (the owner on 2026-12-15: „Recherche, keine Fachbestätigung“). Its R-C4 reads: if an addition must be capitalised, becomes part of the existing kitchen and leaves the remaining useful life unchanged, „ist die Verteilung von Restbuchwert und Zugang über die Restnutzungsdauer ein plausibler Ansatz“, with the example 4,000 € + 2,000 € over four remaining years = 1,500 € a year for an addition at the start of a year. Its own limit: „Bei einem unterjährigen Zugang ist die zeitliche Behandlung zusätzlich zu prüfen.“ The confirmed basis (Prüfbericht 2026-11-01, questions 12 and 13, `verification-checklist.md` B8) only covers the kitchen as one movable asset over ten years from the month of acquisition, and the rule that an essential addition is a subsequent acquisition cost. It does not cover how that cost is depreciated.

The owner's decision of 2026-12-18 on block C of the research document of 2026-12-18 (`docs/germany/steuerrecherche-2026-12-18.md` S-C1, S-C2; recorded in `docs/development/owner-decisions.md` §9):

> - **C1 „Trifft zu“:** Rechenweg (R + Z) / M ab Januar bestätigt, Ende unverändert.
> - **C2 „Trifft nicht zu“ (Zugang erst ab Zugangsmonat):** Nachträgliche AK/HK desselben Wirtschaftsguts zählen bei der Jahres-AfA ab Jahresbeginn (R 7.4 Abs. 9 S. 1 und 3 EStR), auch bei Zugang im Oktober: (4.000 + 2.000) / 48 = 125 €/Monat für das ganze Jahr. **Entscheidung:** §59H Regel 1 (c) („Januar“) entfällt. Im Geltungsbereich ist jeder Zugang mit `role: ADDITION`, dessen maßgebliches Datum in einem späteren Kalenderjahr `Y` als `acquiredOn` liegt, unabhängig vom Monat; Rechnung ab Januar `Y` wie Regel 2. Randfälle anpassen: „Installed 2031-02-01“ und „Invoiced in January, installed in February“ sind jetzt im Geltungsbereich. Mutation 3 wird zu „Zugang erst ab Zugangsmonat gerechnet“ (muss rot werden). `LATER_ITEM_TO_VERIFY` bleibt nur noch für Zugänge ohne `role: ADDITION`, nach Ablauf (C4) und bei nicht berechenbarem `R`. Flag `LATER_ADDITION_RESIDUAL_METHOD` mit `legalBasis` „R 7.4 Abs. 9 S. 1, 3 EStR; Bestätigung 18.12.2026“. **Umsetzung freigegeben:** Spec-PR zuerst, dann Code (Migration für `role`), Freigabe durch den Projektinhaber am 18.12.2026 („Code-Go“).
> - **C4 „Einzelfall“** (Zugang bei Restwert null): bleibt `ADDITION_AFTER_EXHAUSTION` + `LATER_ITEM_TO_VERIFY`, nicht gerechnet.

### As the code stands (main d0a0037; paths relative to `services/de-backend/src/`)

- `domains/depreciation/schedule-items.ts`: every item of a `SEPARATE_ASSET` starts at the month of `acquiredOn` (`startDateSource: 'ACQUIRED_ON'`, `method: 'MONTH_OF_ACQUISITION'`) and runs as its own series over `12 · usefulLifeYears` months (§59B "As implemented" 13: "a separate asset is never pooled"). An item dated in a later calendar year than `acquiredOn` is flagged `LATER_ITEM_TO_VERIFY` with `details: { date, acquiredOn }`.
  - So a later addition today is depreciated as if bought with the kitchen: its months before its own date are part of its series.
  - The figure is `PROVISIONAL`, never final.
- `domains/depreciation/rules/de-afa-movable-linear.ts`: `DE_AFA_MOVABLE_LINEAR@1` has `basis.laterItems: { verified: false }` and no parameter for a method of later items.
- `domains/depreciation/recording-stage.ts`: a later item (`isLater`: a later calendar year than `acquiredOn`, or an unknown date) raises every component of the asset by `MOVABLE_ASSET_LATER_ADDITION` (stage 3, §60A).
- The link between an asset and an item (`depreciation_asset_item`, migration 0051) carries no attribute that says what the item is for the asset.
- `domains/depreciation/item-part.ts`: an owner's part of an item starts no earlier than the owner's tenure (`notBeforeOwnerStart`, the month of `tenureFrom`); for a building's later cost the move is flagged `SUBSEQUENT_COST_OWNER_START_TO_VERIFY` (§59F open question 11). A separate asset's item starts at `acquiredOn`, before any later owner's tenure, so the case does not arise for it today.

### The rule (proposal)

1. **The case.** An item of a `SEPARATE_ASSET` is an **addition in scope** when all of these hold:
   - (a) the user has marked its link `role: ADDITION`, meaning „becomes part of the asset“ (question 1);
   - (b) its **decisive date** lies in a later calendar year `Y` than `acquiredOn`. The decisive date is the end of the performance (`performance.until`: delivery and installation) when it is recorded, else the item's date with the open flag **`ADDITION_PERFORMANCE_DATE_MISSING`** („Leistungsdatum nicht erfasst“, `details: { itemId, date }`) (question 3, decided 2026-12-15);
   - (c) *dropped on 2026-12-18* (S-C2): the month of the decisive date within `Y` does not matter. (Until then: January of `Y` only, question 2 as decided on 2026-12-15.) The letters (d) and (e) keep their names;
   - (d) the asset's `usefulLifeYears` is unchanged. DE has no input for a re-estimated remaining life (P6 as decided on 2026-12-15), so (d) always holds;
   - (e) the asset is not exhausted on 1 January of `Y` (rule 3).

   `LATER_ITEM_TO_VERIFY` stays only for a later item without `role: ADDITION`, for an addition after exhaustion (rule 3, S-C4) and for an owner part whose `R` is not computable (rule 3).

   Rule 1 is judged **on every read**, not only when the link is set. If `acquiredOn`, the item's date or its performance change after the link was set, so that an `ADDITION` falls in `acquiredOn`'s year, rule 1 does not apply: the item counts as acquisition cost (as any item of that year). If the decisive date moves to another later year, `Y` moves with it. The amend of the asset or the item is not refused (review of #499).
2. **The calculation, per owner part** (§59B's parts; the addition's owners are those on its date, as for every item). The quantities:
   - `R` = the residual book value on 1 January of `Y` of the owner's part of the asset's other items. These are the items computed before `Y`: their basis less the AfA of every month before `Y`, as §59B computes it today;
   - `Z` = the owner's part of the addition;
   - `M` = the asset's remaining months on 1 January of `Y`: `12 · usefulLifeYears` less the months from `acquiredOn`'s month through December of `Y − 1`.

   From January of `Y` on, **whatever the month of the decisive date**, the monthly amount of the owner's asset is `(R + Z) / M`, exact (R 7.4 Abs. 9 S. 1 und 3 EStR, S-C2: the subsequent cost counts in the year's AfA from the start of the year). An owner whose tenure begins within `Y` starts later (rule 2a). Years are summed and rounded as §59A does, with the remainder in the last month. The asset ends in the same month as before, `M` months after December of `Y − 1`. Together the asset and the addition run as **one series from `Y` on**: the addition does not get a series of its own, and the other items' remaining months do not change. Since all items of a separate asset run linearly to the same last month, this one series equals the old items' remaining series plus a series `Z / M` for the addition from `Y` to the same end; the two readings differ at most by cents of rounding, and in neither example. What rule 2 rules out is a series of the addition over its own `12 · usefulLifeYears` months, whose end would move.
2a. **An owner whose tenure begins within `Y`** (open question 8, decided 2026-12-19). The parts of the addition are the owners' on its decisive date, as for every item. For an owner whose tenure begins after 1 January of `Y` and on or before the decisive date:
   - `R` = 0: that owner's part of the older items lies in the owner's own purchase, not in this asset's series;
   - the owner's `Z` runs from the month the tenure begins (never before), over the months left from there to the unchanged last month `L`: `Z / (M − m)`, where `m` is the number of months of `Y` before that month;
   - that part carries the **open** flag **`ADDITION_OWNER_START_TO_VERIFY`** (`details: { year, ownerStart, ownerPartyId }`, text „Beginn mit dem Eigentumserwerb im Ergänzungsjahr (bestätigt 22.12.2026). Offen: eigene Anschaffungskosten dieses Eigentümers an der Küche und ihre Restnutzungsdauer sind in DE nicht erfasst; Gebäude-Basis prüfen.“ (Entscheidung des Projektinhabers, 2026-12-22; until 2026-12-22 „Beginn mit dem Eigentumserwerb im Ergänzungsjahr; für bewegliche Wirtschaftsgüter nicht bestätigt (vgl. E2 vom 18.12.2026 für Gebäude).“)), and only that owner's years from `Y` are `PROVISIONAL` for it. The parts of the other owners are untouched.

   An owner whose tenure began on or before 1 January of `Y` computes from January (rule 2). An owner who left before the decisive date has no part of `Z`; an owner whose tenure begins after the decisive date has none either. Several owners compute side by side: two owners since January and one from July give two parts from January and one from July, all with the same `L`.
3. **Not computable in scope:**
   - `M ≤ 0` (the asset was exhausted before `Y`): the addition is computed as today, with `LATER_ITEM_TO_VERIFY` and the new reason `ADDITION_AFTER_EXHAUSTION` (informative). Whether it starts a new asset is the advisor's question;
   - an owner part with `R` not computable in a year before `Y` (`NOT_CALCULABLE` by §59A's reasons): that owner's years from `Y` are `NOT_CALCULABLE` with `ADDITION_RESIDUAL_NOT_CALCULABLE`, and the addition keeps `LATER_ITEM_TO_VERIFY`.
4. **Two additions** in the same calendar year `Y` form one `Z`, whatever their months. An addition in a later year starts from that year's `R` (which then includes the earlier addition) and `M`.
5. **Flags:** an addition in scope carries `LATER_ADDITION_RESIDUAL_METHOD` (informative), with `details: { year, residual, addition, remainingMonths, legalBasis }` and `legalBasis` „R 7.4 Abs. 9 S. 1, 3 EStR; Bestätigung 18.12.2026“, instead of `LATER_ITEM_TO_VERIFY`. The confirmation is noted under `docs/germany/` (`steuerrecherche-2026-12-18.md` S-C1, S-C2: oral, to the document with checksum, as the owner reports), so the flag needs no open state of its own.
6. **The rule:** `DE_AFA_MOVABLE_LINEAR` gains `basis.laterItems.addition: { method: 'RESIDUAL_PLUS_ADDITION_OVER_REMAINING_LIFE', from: 'START_OF_ADDITION_YEAR', legalBasis }`, and `laterItems.verified` stays `false` for every other later item. In place in `@1` (question 5 as decided): its `ruleVersionHash` changes, and the pin in `frozen-rules.test.ts` moves in the same commit with the hash before in its comment (`tax-rule-change`), as in #525.
7. **The stage:** `MOVABLE_ASSET_LATER_ADDITION` (stage 3) applies to an addition in scope as to any later item (question 7).

### Edge cases (proposal)

- **Synthetic example 1** (the research's numbers): an Einbauküche, `acquiredOn` 2027-01-10, 10 years, one item of 10,000.00 → 1,000.00 a year. On 1 January 2033: `R` = 4,000.00, `M` = 48. An addition of 2,000.00 delivered and installed 2033-01-15 (`performance.until`), `role: ADDITION` → 2033–2036: (4,000.00 + 2,000.00) / 48 = 125.00 a month, **1,500.00 a year**. The last month is 2036-12, unchanged. Today's §59B instead gives the addition its own series from 2027-01: 200.00 a year, of which 1,200.00 falls in 2027–2032, before the addition existed.
- **Synthetic example 2** (§59B's kitchen): `acquiredOn` 2027-04-20, 10 years, 6,000.00; 2027 450.00, 2028–2030 600.00 each. On 1 January 2031: `R` = 3,750.00, `M` = 120 − 45 = 75. An addition of 1,500.00 delivered and installed 2031-01-08 → (3,750.00 + 1,500.00) / 75 = 70.00 a month:
  - 2031–2036: **840.00** a year;
  - 2037: 3 months, 210.00; the last month is 2037-03, unchanged;
  - total from 2031: 5,250.00 = `R` + `Z`.
- **Synthetic example 3** (S-C2, the research's numbers): example 1, but the addition of 2,000.00 is delivered and installed on **2033-10-15**. In scope: 2033–2036 (4,000.00 + 2,000.00) / 48 = 125.00 a month for **all of 2033**, 1,500.00 a year, the same figures as example 1. Counting only from October (mutation 3) would give 1,153.85 in 2033 instead: 750.00 for January to September, then (3,250.00 + 2,000.00) / 39 from October.
- **Installed 2031-02-01** (example 2's kitchen): in scope since 2026-12-18; the same figures as example 2 (840.00 a year from 2031, the last month 2037-03).
- **Invoiced in January, installed in February** (item date 2031-01-20, `performance.until` 2031-02-03): in scope, `Y` = 2031. **Invoiced in February for a January installation:** in scope as well.
- **Performance across a year end** (`performance.from` 2031-12-15, `performance.until` 2032-01-10): the decisive date is the end, `Y` = 2032.
- **No performance recorded, item dated 2031-01-08:** in scope on the item's date, with the open `ADDITION_PERFORMANCE_DATE_MISSING`.
- **Changed after linking** (example 2's addition of 2031-01-08): `acquiredOn` moved to 2031-01-02, or the performance moved back into `acquiredOn`'s year: rule 1 no longer applies on the next read, the item counts as acquisition cost. The performance moved to March 2031: still in scope, the same figures. Moved into 2032: in scope with `Y` = 2032 (rule 1, last paragraph).
- **`role: ADDITION` on an item in `acquiredOn`'s year:** refused on the link (`400 VALIDATION_ERROR`, `ADDITION_IN_ACQUISITION_YEAR`). That item is acquisition cost.
- **Owners:** A `3/5`, B `2/5` on both dates: each part as in the examples, A 3/5 and B 2/5 of each figure. An owner who joined between `acquiredOn` and 1 January of `Y` has `R` 0 for the asset and `Z` for the addition: `Z / M`.
- **An owner who joins within `Y`, before the addition** (rule 2a; open question 8, decided 2026-12-19): example 2, B sells the 2/5 to C on 2031-07-01, the addition is installed on 2031-10-08. A: `R` 2,250.00, `Z` 900.00, 3,150.00 / 75 = 42.00 a month from 2031-01. B: no part of `Z`; B's part of the old items runs as today until B's exit. C: `R` 0, `Z` 600.00, from 2031-07 over the 69 months to 2037-03, 600.00 / 69 a month, with the open `ADDITION_OWNER_START_TO_VERIFY`; only C's part is `PROVISIONAL`, A's is untouched.
- **An owner who joins after the addition:** as above, but C's tenure begins 2031-11-01: C has no part of `Z` (the parts are the owners' on the decisive date); A and B compute from January.
- **Two owners since January, one from July:** A `2/5` and D `1/5` since before `Y`, C `2/5` from 2031-07-01, the addition installed 2031-10-08: A and D from 2031-01, C from 2031-07, all three to 2037-03; only C's part carries the open flag.
- **A refund of an addition:** a series of its own, as §59B's refunds (not in scope).
- **Voided or reclassified addition:** `LINKED_ITEM_NOT_CAPITALIZED` as today. `R` and `M` of the other items do not change.

### Effect on existing clients and tests

- The link gains `role` (`ACQUISITION_COST` by default, `ADDITION`) in create, amend and the asset DTO.
- The schedule's figures change only for an item with `role: ADDITION` in scope. No such link exists before the implementation, so every existing schedule, recorded version (none, recording is disabled) and test stays as it is.

### Tests the implementation needs

- The three examples; February and October in scope with the full year `Y` (example 3); the performance deciding over the item's date (both directions); a performance across a year end; a missing performance with `ADDITION_PERFORMANCE_DATE_MISSING`; a change of `acquiredOn` or of the performance after linking (rule 1 judged on read, the amend not refused); two additions in one year in different months; additions in two years; `M ≤ 0`; `R` not calculable; owners on both dates, an owner who joined before `Y`, an owner who joins within `Y` before the addition (from the tenure's month, the open flag, only that part `PROVISIONAL`), one who joins after it (no part of `Z`), and two owners since January beside one from July; the role refused in `acquiredOn`'s year.
- The flag swapped for an addition in scope and kept for every other later item.
- The stage unchanged.
- Property test: for random assets and additions in scope, the sum of every month from `Y` equals `R + Z` per owner part, and the last month is unchanged.
- Amend and audit of `role`; migration up/down.

### Mutations (each alone must turn a test red)

1. `M` counted from January of `Y` instead of December of `Y − 1`.
2. `R` taken at 31 December of `Y` instead of 1 January.
3. The addition computed only from the month of its decisive date instead of January of `Y` („Zugang erst ab Zugangsmonat gerechnet“, S-C2).
4. The addition given a series of its own over `12 · usefulLifeYears` months from `Y` (its end moves).
5. `LATER_ITEM_TO_VERIFY` kept on an addition in scope.
6. The last month moved.
7. `role: ADDITION` accepted in `acquiredOn`'s year.
8. The item's date used although a performance is recorded.
9. `ADDITION_PERFORMANCE_DATE_MISSING` left out when no performance is recorded.
10. Rule 1 judged only when the link is set (a later change of `acquiredOn` into the addition's year keeps the addition in scope).
11. The `legalBasis` of `LATER_ADDITION_RESIDUAL_METHOD` left out or changed (the frozen rule's pin and the flag test).
12. The part of an owner whose tenure begins within `Y` computed from January of `Y` (rule 2a; open question 8).
13. `ADDITION_OWNER_START_TO_VERIFY` informative instead of open, or the other owners' parts made `PROVISIONAL` by it.

### Migration

The next free number at implementation: a column `role` on `depreciation_asset_item` (`ACQUISITION_COST` by default; CHECK of the two values; kept on a void as the other link fields).

### Release note

Only when implemented: „Eine spätere Ergänzung einer Einbauküche, die Teil der Küche wird, wird ab Januar ihres Jahres mit dem Restbuchwert über die verbleibende Nutzungsdauer verteilt.“ Nothing before.

### Open questions (for the owner)

1. **How DE knows the case:**
   - *Proposal:* the user marks the link `role: ADDITION` („wird Teil der Küche“). Whether an addition is part of the kitchen, an asset of its own or a repair is a judgement DE cannot make (R-C4: „zuerst zu bestimmen“).
   - *Alternative:* every later item dated in January counts as an addition. That is simpler, but silently treats an item of its own as part of the kitchen.
2. **„Zugang zum Jahresbeginn“:**
   - *Proposal:* a date in January. The movable AfA is monthly (§ 7 Abs. 1 S. 4 EStG), so January counts the full year as 1 January does.
   - *Alternative:* only 1 January. That is stricter, and hardly ever met by a real invoice.
3. **The date:**
   - *Proposal:* the item's date as §59B reads it for a separate asset (booking or withdrawal date, with its flags), because §59F does not apply to separate assets.
   - *Alternative:* require the performance (`performance.until`) for an addition, as for a building's later costs (§59F). That is stricter, and an addition without a performance would stay out of scope.
4. **After exhaustion** (`M ≤ 0`):
   - *Proposal:* out of scope, with the informative `ADDITION_AFTER_EXHAUSTION`, and a question to the advisor.
   - *Alternative:* the addition as a new asset over a useful life of its own, which DE cannot know.
5. **The rule version:**
   - *Proposal:* in place in `DE_AFA_MOVABLE_LINEAR@1`, as long as recording has never been enabled (the freeze point of §60 open question 11), with the old hash in the comment (`tax-rule-change`).
   - *Alternative:* `@2` from the implementation's date. A rule's version would then change without a change in the law.
6. **The release of the code:**
   - *Proposal:* the implementation starts only after a professional has confirmed the calculation in writing (scope: rule 2, the examples, questions 2 and 3), noted under `docs/germany/` with date, role and scope, and after the owner's go in chat. Until then the backlog row stays „specified, implementation blocked“.
   - *Alternative:* none. This is the owner's decision of 2026-12-15, restated here so the section carries it.
7. **The stage:**
   - *Proposal:* stays 3 (`MOVABLE_ASSET_LATER_ADDITION`).
   - *Alternative:* stage 2 for an addition in scope once confirmed. A confirmed calculation would then release with stage 2.

### Decided (Entscheidung des Projektinhabers, 2026-12-15)

The owner in chat on 2026-12-15:

> **#499 (§59H): alle wie vorgeschlagen, außer 3.**
>
> - **3, maßgebliches Datum:** Nicht das Datum des Postens, sondern das Leistungsdatum (Lieferung und Einbau), wenn es erfasst ist; die Küche selbst beginnt ihre AfA ja auch im Anschaffungsmonat, nicht im Zahlungsmonat, und beide Daten müssen derselben Logik folgen. Fehlt ein Leistungsdatum, gilt das Datum des Postens, und der Fall trägt den Hinweis „Leistungsdatum nicht erfasst“. Die Januar-Regel aus 2 bezieht sich dann auf dieses maßgebliche Datum.
> - Zu 2 ein Satz für die Spec: „Jahresbeginn“ heißt Januar des Ergänzungsjahres; jeder spätere Monat bleibt `LATER_ITEM_TO_VERIFY`, weil die Jahresbeginn-Fiktion für bewegliche Wirtschaftsgüter nicht belegt ist.
> - 6 und 7 bestätigt: Code erst nach schriftlicher Bestätigung einer Fachperson plus meinem Go, Freigabestufe 3.

Per question:
1. **As proposed:** the user marks the link `role: ADDITION`.
2. **As proposed, with the owner's sentence:** January of the year of the addition; every later month stays `LATER_ITEM_TO_VERIFY` (rule 1 (c)).
3. **Differs from the proposal:** the decisive date is the performance date (delivery and installation, `performance.until`) when recorded, else the item's date with the open `ADDITION_PERFORMANCE_DATE_MISSING` („Leistungsdatum nicht erfasst“); the January rule applies to this decisive date (rule 1 (b), (c); edge cases, tests and mutations 8 and 9 added).
4. **As proposed:** after exhaustion out of scope, `ADDITION_AFTER_EXHAUSTION`, a question to the advisor.
5. **As proposed:** in place in `DE_AFA_MOVABLE_LINEAR@1` while recording has never been enabled.
6. **As proposed, confirmed:** code only after a professional's written confirmation plus the owner's go in chat. The backlog row stays „implementation blocked“.
7. **As proposed, confirmed:** stage 3.

Also taken in from the review of #499: the equivalence of one series and a series `Z / M` to the same end (rule 2, mutation 4), and rule 1 judged on every read (rule 1, mutation 10).

### Amended (Entscheidung des Projektinhabers, 2026-12-18)

The owner's decision file of 2026-12-18 on the research document of 2026-12-18 (quoted under "The decided basis"; `docs/germany/steuerrecherche-2026-12-18.md` S-C1, S-C2, S-C4; `owner-decisions.md` §9). Taken into this section:

- **Question 2 superseded:** rule 1 (c) („Januar“) is dropped. Every addition with `role: ADDITION` whose decisive date lies in a later calendar year `Y` than `acquiredOn` is in scope, whatever its month, and is computed from January of `Y` (rules 1, 2 and 4).
- **Edge cases:** „Installed 2031-02-01“ and „Invoiced in January, installed in February“ are in scope; example 3 (October) added; a performance across a year end added.
- **Mutation 3** is now „the addition computed only from the month of its decisive date“; mutation 11 added for the flag's `legalBasis`.
- **`LATER_ITEM_TO_VERIFY`** stays only for later items without `role: ADDITION`, after exhaustion (S-C4: `ADDITION_AFTER_EXHAUSTION`, not computed) and where `R` is not computable.
- **The flag's `legalBasis`:** „R 7.4 Abs. 9 S. 1, 3 EStR; Bestätigung 18.12.2026“ (rule 5); the rule parameter reads `from: 'START_OF_ADDITION_YEAR'` instead of `month: 'JANUARY'` (rule 6).
- **Question 6 superseded:** the code is released (the owner's code go of 2026-12-18), on the tax advisor's oral confirmation of the calculation to the document with checksum `60add355…65fc5`, which the owner's decision of 2026-12-18 accepts in place of the confirmation in writing asked for on 2026-12-15. The code pull request follows this one and carries the migration for `role`.
- **Unchanged:** questions 1, 3, 4, 5 and 7 as decided on 2026-12-15; the stage stays 3 and stays locked; recording stays disabled.

### Open questions of 2026-12-18 (for the owner)

Dropping January opens one case that January had all but excluded: a change of owners between 1 January of `Y` and the addition.

8. **An owner whose tenure begins within `Y`, before the addition** (edge case "An owner who joins within `Y`"):
   - *Proposal:* that owner's `Z` runs from the month the tenure begins (never before), over the months left to the unchanged end, flagged `ADDITION_OWNER_START_TO_VERIFY` (informative, `details: { year, ownerStart }`). This is how DE already treats a building's later cost (`notBeforeOwnerStart`, §59F open question 11). The owners before 1 January of `Y` (A in the example) are unaffected: their part runs from January.
   - *Alternative 1:* from January of `Y` for every owner, as the plain reading of R 7.4 Abs. 9. That gives an owner AfA for months before the tenure began.
   - *Alternative 2:* such an addition out of scope for that owner: computed as today, `LATER_ITEM_TO_VERIFY`. The other owners' parts stay in scope.

### Decided (Entscheidung des Projektinhabers, 2026-12-19, question 8)

The owner in chat on 2026-12-19:

> **1. Frage 8: wie vorgeschlagen,** mit einer Korrektur am Hinweis. Cs Anteil `Z_C` läuft ab seinem Eintrittsmonat über die verbleibenden Monate bis zum unveränderten `L` (im Beispiel 600,00 / 69 ab 2031-07); `R_C` = 0, weil Cs Anteil an den älteren Teilen in seinem eigenen Erwerb steckt. Eigentümer seit dem 1. Januar rechnen ab Januar. Alternative 1 ist falsch (keine AfA vor dem eigenen Erwerb, E2 vom 18.12.), Alternative 2 sperrt mehr als nötig.
>
> Die Korrektur: `ADDITION_OWNER_START_TO_VERIFY` ist **offen, nicht informativ**, und nur Cs Anteil wird `PROVISIONAL`; die Anteile der übrigen Eigentümer bleiben unberührt. Grund: E2 ist für Gebäude bestätigt, die Übertragung auf ein bewegliches Wirtschaftsgut zusammen mit der Jahresbeginn-Regel ist eine Rechenannahme. Text: „Beginn mit dem Eigentumserwerb im Ergänzungsjahr; für bewegliche Wirtschaftsgüter nicht bestätigt (vgl. E2 vom 18.12.2026 für Gebäude).“ Die Frage kommt in den Fragenkatalog für die nächste Runde mit der Kanzlei.
>
> Dazu ins „Decided“ von Frage 8: B (Verkauf im Juli) hat keinen Anteil an `Z`; tritt C erst nach der Ergänzung ein, hat C keinen Anteil an `Z`; zwei Eigentümer seit Januar und einer ab Juli ergeben zwei Anteile ab Januar und einen ab Juli mit demselben `L`. Neue Mutation: Cs Anteil ab Januar gerechnet muss rot werden.

8. **As proposed, the flag open:** rule 2a. The joining owner's `Z` runs from the tenure's month to the unchanged `L`, with `R` 0. The flag `ADDITION_OWNER_START_TO_VERIFY` is **open**, with the owner's text, and only that owner's part is `PROVISIONAL`; the other owners' parts are untouched. The edge cases name B (no part of `Z`), C after the addition (no part of `Z`) and two owners since January beside one from July (same `L`); mutations 12 and 13 added. The question goes into the catalog for the next round with the advisor: `docs/germany/beratungsfragen.md` §11.

### As implemented (VC-X-101)

1. **The link's role (migration 0081).** `depreciation_asset_item.role` (`text NOT NULL DEFAULT 'ACQUISITION_COST'`, CHECK `depreciation_asset_item_role`: `ACQUISITION_COST` or `ADDITION`); every existing link is acquisition cost by the default. The guard of 0051 (`depreciation_asset_item_guard`) also lets an `ACTIVE` link of an `ACTIVE` separate asset change its `role` and nothing else; the void's cascade keeps the role. `down` refuses while a link is an `ADDITION`, else it restores 0051's guard verbatim and drops the column. Domain: `ItemLink` (`ItemRef` with `role`, `ITEM_ROLES`) in `domains/depreciation/capitalized-item.ts`.
2. **Create, amend, read.** The item of create and amend takes an optional `role` (`INVALID_FORMAT` for another value); the asset DTO returns it on every item. Left out on create, it is `ACQUISITION_COST`. Left out on an amend, the link keeps its stored role (a newly linked item is `ACQUISITION_COST`): leaving it out never changes it, and an addition goes back to acquisition cost only by an explicit `role: ACQUISITION_COST` (Entscheidung des Projektinhabers, 2026-12-19, #527 point 1). An amend writes a role change as a difference (`changedItems`: `ROLE_CHANGED` with `fromRole`), which resets the review state as any change of the list. The create fingerprint names an `ADDITION` with its role and acquisition cost as before, so a stored fingerprint keeps matching.
3. **The refusal** (`400 VALIDATION_ERROR`, `reason: ADDITION_IN_ACQUISITION_YEAR`, `fields: [{ field: 'items', code: 'ADDITION_IN_ACQUISITION_YEAR' }]`, `item`, `decisiveDate`, `acquiredOn`): on create and on an amend, only for a link written as `ADDITION` (added so or changed to it), after the item checks of §59B, against the `acquiredOn` the amend leaves (`additionYearRefusal` in `domains/depreciation/asset-items.ts`). A later change of `acquiredOn` or of the item is never refused (rule 1).
4. **The calculation** (`domains/depreciation/schedule-items.ts`, `item-part.ts`). An addition in scope is computed from January of `Y` (`method: START_OF_YEAR`, `startDateSource` `PERFORMANCE_UNTIL` or `ITEM_DATE`), each owner part month by month `(1 − used) / (L − m + 1)` to the asset's unchanged last month `L` (`additionRate`). Beside the unchanged series of the older items this is the one series `(R + Z) / M` of rule 2, by its equivalence; the figures of the three examples and the property test (`R + Z` per owner from `Y`, the last month unchanged) hold. The parts are the owners at the decisive date, shared by §58C's method (`itemPartsOn` in `domains/depreciation/item-shares.ts`, the same participants and largest remainder as Taxation's `participantsOn` and `shareOut`, which Depreciation may not import), not the owners at the invoice date: an owner who left between the invoice and the performance has no part, one who joined has (review of #527). Rule 2a by the existing `notBeforeOwnerStart`, with the open `ADDITION_OWNER_START_TO_VERIFY` on that part only; an owner whose tenure begins exactly on 1 January of `Y` counts from January without it. Rule 3: `M ≤ 0` (also exactly `M = 0`, `Y` right after the last month) keeps the old series with `LATER_ITEM_TO_VERIFY` and the informative `ADDITION_AFTER_EXHAUSTION`; an owner whose `R` is not computable has years from `Y` `NOT_CALCULABLE` with `ADDITION_RESIDUAL_NOT_CALCULABLE`, and `LATER_ITEM_TO_VERIFY` stays. Rule 5: `LATER_ADDITION_RESIDUAL_METHOD` (informative) with `{ year, residual, addition, remainingMonths, legalBasis }`.
5. **The rule** (rule 6): `DE_AFA_MOVABLE_LINEAR@1` gains `basis.laterItems.addition` in place; the pin in `frozen-rules.test.ts` moved from `85d92963…f06a` to `c7f30cb8…1cc`, with the hash before in its comment and a counter-check (without the addition the old hash; each of its values moves the hash; `effectiveTo` does not).
6. **The stage** (rule 7): an asset with a link marked `ADDITION` raises `MOVABLE_ASSET_LATER_ADDITION` (stage 3) whatever the link's date, so an addition invoiced in `acquiredOn`'s year for a performance in the next stays at stage 3 too (`domains/depreciation/recording-stage.ts`).
7. **Deviations:**
   - The refusal also covers a decisive date **before** `acquiredOn`'s year: such an item is no later addition either.
   - A role left out on an amend keeps the stored role (the owner's decision on #527, point 1).
   - The inputs of a recorded schedule version (§60) do not carry the role: no version can hold an addition while stage 3 is locked and recording is disabled. They are extended with the release of stage 3, a line of stage 3's checklist in `docs/development/freigabe-afa-erfassung.md` (#527 point 3).
   - No cockpit UI marks the role: the API only. Planned was a small UI pull request after the five pull requests of the series (#527 point 2). The cockpit has no AfA client and no AfA route, so the role has no screen to stand on, and marking it would start an AfA user interface, which the owner has not decided (ui-guide §6.1, „AfA-Oberflächen“). The marking **waits on the decision on the AfA user interface**; ui-guide §6.1 lists what that interface must show (Entscheidung des Projektinhabers, 2026-12-21: „Cockpit-PR zur Rolle: kein Go für Cockpit-Code, stattdessen ein kleiner Doku-PR.“).
8. **Decided on the code pull request** (Entscheidung des Projektinhabers, 2026-12-19, #527):

   > 1. **Rolle beim Ändern weggelassen: Alternative.** Ein Posten ohne `role` behält seine gespeicherte Rolle; zurück auf Anschaffungskosten nur mit ausdrücklichem `role: ACQUISITION_COST`. Grund: Das Cockpit kennt `role` noch nicht (Punkt 2). Mit dem Vorschlag würde jede Vertragsänderung aus dem Cockpit eine per API gesetzte `ADDITION` stillschweigend zurücksetzen, auditiert zwar, aber ungewollt. Weglassen darf nie eine Änderung bedeuten. Beim Anlegen bleibt der Default `ACQUISITION_COST`. Bitte Test: Amend ohne `role` auf einer `ADDITION` ergibt kein `ROLE_CHANGED`; Mutation „Default beim Amend“ muss rot werden.
   > 2. **Cockpit-Markierung: wie vorgeschlagen,** eigener kleiner PR nach den fünf PRs der Reihe, mit meinem Go, ui-guide §-Eintrag dazu. Bis dahin ist `role` nur per API setzbar; das ist für ein Stufe-3-Merkmal bei gesperrter Erfassung in Ordnung.
   > 3. **Gespeicherte Versionen: wie vorgeschlagen.** Rolle in die Versionseingaben erst mit Stufe 3. Dafür eine Zeile in der Stufe-3-Checkliste des Freigabeprotokolls („Versionseingaben tragen `role`“), damit es nicht vergessen wird.
   > 4. **Ablehnung auch vor dem Anschaffungsjahr: so lassen.** Ein Posten vor dem Erwerb ist keine spätere Ergänzung. §59H „As implemented“ nennt die Abweichung.

   Point 1 differs from the proposal and is built (item 2; tests in `asset.test.ts`, `depreciation-separate-asset.test.ts` and `depreciation-asset-item-role.test.ts`; the mutation "the default on amend", in the domain and in the API, turns them red). Points 2–4 as proposed.
9. **Tests:** `domains/depreciation/schedule-addition.test.ts` (the examples, the months, performance and year end, rule 1 on read, two additions, two years, `M ≤ 0` and exactly `M = 0`, `R` not computable, the owner cases of rule 2a including a tenure from exactly 1 January and a sale between invoice and performance, the property test), `asset.test.ts` (`ROLE_CHANGED`, `writtenAdditions`, the refusal, the fingerprint), `recording-stage.test.ts`, `infrastructure/postgres/depreciation-asset-item-role.test.ts` (refusal on create and amend, the audit, the guard of 0081 with counter-checks, `down`/`up`), `api/depreciation-separate-asset.test.ts` (the role in the body, `INVALID_FORMAT`, the 400 answer), `frozen-rules.test.ts`. Mutations 1–9, 12 and 13 were applied one at a time and each turned a test red; mutation 11 is the frozen rule's counter-check and the flag test. The review's three mutations (`>` → `>=` on the tenure start, `> 0` → `>= 0` on `M`, the parts back on the invoice date) each turned its test red. Mutation 10 has no line to break, since the read stores no judgement of rule 1: the rule-1-on-read test guards it.
10. **Confirmed on 2026-12-22, and a gap** (S-F1 of the tax research of 2026-12-22, mündlich bestätigt durch den Steuerberater zum Dokument mit Prüfsumme `36ed073f…05f4`, laut Projektinhaber am 22.12.2026; [`steuerrecherche-2026-12-22-abgleich.md`](../../germany/steuerrecherche-2026-12-22-abgleich.md)). The joining owner's start month of rule 2a is confirmed (§ 7 Abs. 1 S. 4 EStG; R 7.4 Abs. 9 S. 3 EStR); the rule and `DE_AFA_MOVABLE_LINEAR@1` stay, no pin moves. `R` = 0 holds only in the addition's record: the joining owner has an acquisition cost of their own for the share of the existing kitchen, which belongs exactly once in an AfA of that kitchen of their own, over its remaining useful life, and not in the building basis. DE does not record such a share today (§28 splits land and building only; P8-D8 passes nothing over from the seller): a gap, not an error of the addition's calculation (backlog VC-X-114; specified and implemented in [§59J](#59j-a-purchase-price-share-for-a-movable-asset-at-acquisition-vc-x-114-implemented-migration-0086)). `ADDITION_OWNER_START_TO_VERIFY` therefore stays **open**, with the text of rule 2a as decided on 2026-12-22; it becomes informative once VC-X-114 is built. **Since VC-X-114** ([§59J](#59j-a-purchase-price-share-for-a-movable-asset-at-acquisition-vc-x-114-implemented-migration-0086) rule 5, "As implemented" 7) it is informative for an owner and an asset where that owner's purchase in the addition's year carries a purchase part of the asset (`details.purchasePartAcquisitionId`), open otherwise. The code carries the flag as a code with `details` and no German text (`domains/depreciation/schedule-items.ts`, `item-part.ts`; no client prints it), so the text change of 2026-12-22 is this spec text alone and the code is unchanged; a client that shows the flag takes the wording of rule 2a (order point 4 of the decision of 2026-12-22, „Textänderung in Code und §59H“: nothing to change in code).

---

# 59I. The Switch to a Shorter Useful Life at the Stichtag, Not Before the First Open Year (VC-X-102, implemented: migration 0080)

**Amended by VC-X-150: specified and decided 2026-12-28** (the yearly amount of the residual spread fixed per year with the remainder in the last year; Entscheidung des Projektinhabers, 2026-12-28, Punkt 3; "Amendment: the yearly amount of the residual spread" at the end of this section). **Amended by VC-X-111: specified and decided 2026-12-20, implemented (migration 0084)** (open questions 1–6 decided by the owner, all as proposed; the release confirms the three values `S`, `R_i` and `L`; "Amendment: the release confirms the three values" at the end of this section, with its "As implemented (VC-X-111)"). **Status:** specified and decided (VC-X-102; Entscheidung des Projektinhabers, 2026-12-15: all seven open questions as proposed, with two additions to 1 and 6; "Decided" at the end of this section); **implemented (VC-X-102, migration 0080; deviations in "As implemented (VC-X-102)" at the end of this section)**. It re-presents §59G open question 2 as the owner asked on 2026-12-15 (below) and replaces the January rule of §59G "The reading" case 2 and of "As implemented (VC-X-41 Part 2)" 1 and 2. **Stage 3 stays locked** („Stufe 3 bleibt gesperrt“): a late evidence stays a stage-3 criterion (§60A), and nothing here enables recording (`DEPRECIATION_RECORDING_ENABLED` stays `false`, §60) or ticks the release protocol (`docs/development/freigabe-afa-erfassung.md`). **Migration 0080:** `first_open_year` on the shorter-life entry, `shorter_life_first_open_year` and `shorter_life_evidence_date` on the stored version component, and 0061's guard relaxed for a late document ("As implemented (VC-X-102)" 6, 8, 9).

**What it amends:** §59G "The reading" case 2 (the switch month `S` and the last month `L`), §59G "Part 2" (the residual value per owner, the declared AfA's year, the later costs' `S`), §59G "Reasons, flags and the response" (one release item, one reason), the parameter `shorterUsefulLife.evidenceYearCounts` and `lateEvidenceRelease` of `DE_AFA_BUILDING_LINEAR@1` and `@2`, and §59 (one field of the entry).

**Unchanged guarantees:** the three cases' borders by the Stichtag's year (`FROM_START`, `FROM_EVIDENCE_YEAR`, evidence before the purchase), the threshold `(YE − Y1) + n` (§59G open question 4), the carried-forward rounded residual value (open question 3), the release by `ADVISOR_CONFIRMED`, the entry's own evidence and a release note (open question 10, 238-3), the declared AfA per owner and `DECLARED_AFA_DIFFERS` (open question 11; P5 of 2026-12-15: „nicht bauen“), the later costs to the same `L` (open question 8), `REMAINING_USEFUL_LIFE_ENDED` (open question 9), the years before `S` at the band's rate, byte for byte; separate assets (§59B, §59H); the stages (§60A); every money sum in integer cents.

### The decided basis (verbatim)

The owner on 2026-12-15 (chat, decisions on the tax research of 2026-12-15, point 6; `docs/germany/steuerrecherche-2026-12-15.md` §3):

> 6. **§59G Frage 2: ja, neu vorlegen** als Spec-PR: Umstellung zum Stichtag des Gutachtens, frühestens im ersten verfahrensrechtlich offenen Jahr; keine Januar-Regel. Stufe 3 bleibt gesperrt.

and, in the same message, on P5:

> 2. **P5: ja, nicht bauen.** `DECLARED_AFA_DIFFERS` trennt errechnete und erklärte AfA, und C1 sagt, dass Bestandskraft und Berichtigung verfahrensrechtliche Fragen sind, keine der Software.

What it replaces: §59G open question 2, decided by the owner on 2026-11-02 („ab Januar von `YE`, ganze Jahre bis Dezember `YE + n − 1`“), which the advisor was to confirm in writing for stage 3. The research of 2026-12-13 (R-C1) and of 2026-12-15 (C1) do not support it: „Aus dem Erstellungsdatum folgt weder automatisch der Januar dieses Jahres als Umstellungszeitpunkt noch eine rückwirkende Änderung bestandskräftiger Bescheide“; „In offenen Jahren ab Anschaffung … Nach bestandskräftigen Jahren: tatsächlicher Restwert … ab dem ersten offenen Jahr“ (`docs/germany/recherche-2026-12-13.md`, R-C1). Research, not a professional confirmation (the owner, 2026-12-15: „Recherche, keine Fachbestätigung“).

### As the code stands (main `6c87753`)

- `shorterLifeCaseOf` (`services/de-backend/src/domains/depreciation/shorter-life.ts`): a confirmed entry with a Stichtag in or before the component's first year is `FROM_START` (`1/n` from the first month for `12·n` months); one with a Stichtag after it is `FROM_EVIDENCE_YEAR` with `switchMonth` = January of `YE` under `evidenceYearCounts: "FROM_JANUARY"`, or the Stichtag's month under `"FROM_VALUATION_MONTH"`, and `lastMonth = switchMonth + 12·n − 1` either way.
- The rule (`rules/de-afa-building-linear.ts`, `COMMON.shorterUsefulLife`, both versions): `evidenceYearCounts: "FROM_JANUARY"`; `FROM_VALUATION_MONTH` is implemented and tested with a test registry (§59G "As implemented (VC-X-41 Part 2)" 1 and 2).
- The residual value (`version-compute.ts`, `accumulateMonths` with a spread): owner `i`'s `R_i = b_i − round(b_i · C_i(S − 1))`, the Restbuchwert at the end of `YE − 1` under `FROM_JANUARY`, the amount at the end of `S − 1` rounded once under `FROM_VALUATION_MONTH`.
- The declared AfA (`declaredAfaOf`): one row per owner with `throughYear = YE − 1`; a row through another year counts as none.
- The document's date (`evidence.date`) is shown, never read for the case; a document dated years after the first year with a Stichtag in the first year is `FROM_START` and runs `1/n` from the first month, through every closed year.
- Nothing knows which years are still open: there is no status per assessment year (P5: not built), and no field of the entry names one.

### The rule (decided)

Let `Y1` be the year of the component's first month `F` (§59A), `M_E` the Stichtag's month (`evidence.valuationDate`), `YE` its year, `n` the entry's `usefulLifeYears` (the remaining useful life as of the Stichtag, §59G), and `O` the entry's **first open year** (new, below).

1. **The first open year** (new field of the shorter-life entry, proposed `firstOpenYear`, an integer year, `null` for none): the first assessment year that, by the release, is still open under procedural law, so that the shorter life may be applied in it. DE does not derive it, check it against assessments or record a status per year (P5); it is a statement of the release, like the release note, and the release note names who stated it. It is entered by the person, changes reset the entry's review state (§59 amend, as a changed evidence or release note does), and it enters the stored inputs and the fingerprint (§60) from the first year it can move, `Y1`.
2. **When it is needed** (the release of a late evidence, §59G open question 10, extended; **mandatory** in the release, decided 2026-12-15, with the release text saying that DE does not check it): an entry needs `firstOpenYear` when its Stichtag lies after the first year (`YE > Y1`, today's `FROM_EVIDENCE_YEAR`) **or** its document is dated after the first year (year of `evidence.date` > `Y1`; open question 3). Without it, the years from `YE` (a late Stichtag: every month before it is at the band's rate whatever `O`), or for a late document with an early Stichtag every year from `Y1` (whether `Y1` runs at the band or at `1/n` depends on `O`), are not computable, reason `SHORTER_USEFUL_LIFE_RELEASE_MISSING` with `missing` naming **`FIRST_OPEN_YEAR`** (after `ADVISOR_CONFIRMED`, `EVIDENCE`, `RELEASE_NOTE` and before `DECLARED_AFA`). An entry whose document and Stichtag both lie in or before the first year needs none: it is `FROM_START` as today.
3. **The base month and the switch month.** The base month `B` follows the cases' borders by the Stichtag's year, as today: `B = F` when `YE ≤ Y1` (a Stichtag in or before the first year, wherever in that year), else `B = M_E`. The switch month is `S = max(B, January of O)`: the Stichtag's month for a late evidence, the first month for an evidence of the first year, and never before the first open year. No January of `YE` (**„keine Januar-Regel“**). The Stichtag's month counts at the new rate (open question 2).
4. **The last month** `L = B + 12·n − 1`: the end of the remaining useful life the evidence states, counted from the Stichtag's month for a late evidence and from the first month for an evidence of the first year (today's `FROM_START` end). `L` does not move with `S`: a switch held back to the first open year shortens the spread, it does not extend the life.
5. **The cases:**
   - **`FROM_START`** exactly when `S = F` (`YE ≤ Y1`, and the first year open or no first open year needed): `1/n` from `F` for `12·n` months, as today, also for a Stichtag later in the first year than `F`.
   - **From the switch** (`FROM_EVIDENCE_YEAR`; the code's name stays) when `S > F`: the months `F … S − 1` at the band's rate of each year's version (§59A, unchanged); from `S` through `L` each owner's residual value `R_i = b_i − round(b_i · C_i(S − 1))` (§59G open question 3, at `S − 1`) spread evenly over the `L − S + 1` months, weighted by the still-held fraction as §59G says. The later costs of the pool run from `S` to `L` as §59G "Later costs" says, with this `S`.
   - **Evidence before the purchase** (`YE` < contract year): unchanged, not computable.
6. **The declared AfA** (§59G open question 11): per owner, the cumulative AfA declared through **`year(S) − 1`** (today `YE − 1`), compared with `round(C_i(year(S) − 1))`, the AfA DE shows through that year. Matching: the switch runs on `R_i`; differing: `DECLARED_AFA_DIFFERS` as today; missing: `SHORTER_USEFUL_LIFE_RELEASE_MISSING` naming `DECLARED_AFA`. When `S` lies after January, the months of `year(S)` before `S` are at the band's rate, behind `R_i`, and not part of the comparison: they are not declared yet in an open year (open question 4).
7. **The parameters, in place** (`DE_AFA_BUILDING_LINEAR@1` and `@2`, identical; before the first enablement, §60 open question 11; open question 5): `evidenceYearCounts: "FROM_VALUATION_MONTH"`; new `switchNotBefore: "FIRST_OPEN_YEAR"` (the other value `NONE` serves a test registry and gives today's `FROM_VALUATION_MONTH` figures); new `lastMonthFrom: "STICHTAG"`; `lateEvidenceRelease` gains `firstOpenYear: true` and `lateDocument: "FIRST_YEAR_BY_DOCUMENT_DATE"` (rule 2). `FROM_JANUARY` stays implemented for the test registry of §59G. `source` names the owner's decision of 2026-12-15. The pinned hashes of `frozen-rules.test.ts` change, explicitly.

### Edge cases (decided)

1. **`O` ≤ `YE`** (the Stichtag's year open): `S = M_E` (or `F`); the first open year changes nothing. This is the normal case of a recent evidence.
2. **`O` > `YE`** (the Stichtag lies in a closed year): `S` = January of `O`, `L` unchanged, so `R_i` runs over fewer than `12·n` months. The years `Y1 … O − 1` stay at the band's rate, as the assessments say; nothing is reopened. **Each year from the Stichtag's year (or, for a late document with an early Stichtag, from `Y1`) through `O − 1`** carries the informative flag **`SHORTER_LIFE_YEAR_CLOSED`** (`details: { acquisitionId, valuationDate, firstOpenYear }`; decided 2026-12-15): the AfA so far stays final in that year, and the residual value at `S` follows it. German text: „Dieses Jahr ist laut Freigabe bestandskräftig: Die bisherige AfA bleibt, der Restwert ab {firstOpenYear} folgt ihr.“
3. **`O` ≤ `Y1`**: all years open; `S = B` (`F` for a Stichtag in or before the first year, `M_E` for a later one). A Stichtag in the first year after `F` (e.g. `F` January 2020, Stichtag 2020-07-01) stays `FROM_START`: `1/n` from January 2020, last month December 2049 for `n` = 30, byte-identical to today.
4. **A late document with an early Stichtag** (year of `evidence.date` > `Y1`, `YE` ≤ `Y1`): with `O ≤ Y1`, `FROM_START` (the first year is open, the evidence applies from the start); with `O > Y1`, from the switch at January of `O`, `L = B + 12·n − 1 = F + 12·n − 1` (rules 3 and 4, `B = F`).
5. **`S` > `L`** (the remaining life the evidence states ended before the first open year): the years from `O` are not computable, new reason **`SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR`** (open, `details: { acquisitionId, valuationDate, firstOpenYear, lastMonth }`); DE neither depreciates the residual in one month nor falls back to the band. A new evidence and a new clarification are needed (as §59G open question 9).
6. **`O` later than the current year + 1**, or before the contract year: refused on write, `422 FIRST_OPEN_YEAR_OUT_OF_RANGE` (`details: { firstOpenYear, min, max }`); the bounds are the contract year and the current business year + 1.
7. **The threshold** stays `(max(YE, Y1) − Y1) + n` < `shorterThanYears` (§59G open question 4, the law's wording); `O` does not enter it. An entry that is not shorter keeps the band in every year, whatever `O`.
8. **A sale or share reduction before `S`**: the owner never reaches the switch, as today. **In `year(S)` before `S`**: the still-held fraction at `S` decides (`heldAtSwitch`), as today.
9. **The buyer** of a share: their own Acquisition, their own entry (§59A), their own `O`.
10. **Several owners with different open years** (co-owners assessed separately): one `O` per entry (open question 1); the entry's `O` is the latest of the owners' first open years, stated so in the release note. An owner whose years are open earlier is not computed earlier.

### Example (synthetic)

A purchase with its first month January 2020, one owner, basis 300,000.00 €, the band 2 % a year (50 years). A Gutachten states a remaining useful life of `n` = 30 years as of the Stichtag 2024-07-01: `(2024 − 2020) + 30 = 34 < 50`, shorter. `L` = June 2054 (July 2024 + 360 months − 1).

| | today (`FROM_JANUARY`) | `O` = 2023 (Stichtag year open) | `O` = 2026 (2024, 2025 closed) |
|---|---|---|---|
| `S` | January 2024 | July 2024 | January 2026 |
| `L` | December 2053 | June 2054 | June 2054 |
| AfA before `S` | 24,000.00 (2020–2023) | 27,000.00 (2020 to June 2024) | 36,000.00 (2020–2025) |
| `R` | 276,000.00 | 273,000.00 | 264,000.00 |
| months from `S` | 360 | 360 | 342 |
| 2024 | 9,200.00 | 7,550.00 (3,000.00 + 4,550.00) | 6,000.00 |
| 2025 | 9,200.00 | 9,100.00 | 6,000.00 |
| 2026, 2027, 2028 | 9,200.00 each | 9,100.00 each | 9,263.16 each (the fixed yearly amount, VC-X-150) |
| last year | 2053: 9,200.00 | 2054: 4,550.00 | 2054: 4,631.52 |
| declared AfA compared | through 2023: 24,000.00 | through 2023: 24,000.00 | through 2025: 36,000.00 |

Each series closes at 300,000.00 € to the cent (`O` = 2026: 36,000.00 + 259,368.48 through 2053 (28 × 9,263.16) + 4,631.52; before VC-X-150 the cumulative rounding gave 259,368.42 and 4,631.58). With `O` = 2025, `S` is January 2025 (the Stichtag's year 2024 closed), 2024 stays at 6,000.00.

### Effect on existing data and tests

- No recorded version exists (recording disabled, §60), so no stored figure changes.
- A stored late-evidence entry has no `firstOpenYear` (the column is new, **no backfill**: a value would be a statement nobody made): its years from the switch become `SHORTER_USEFUL_LIFE_RELEASE_MISSING` naming `FIRST_OPEN_YEAR` until the person enters it and the entry is confirmed again. The same holds for a stored `FROM_START` entry whose document is dated after the first year.
- The tests of §59G Part 2 that pin January of `YE` move to the test registry with `FROM_JANUARY`, or are rewritten to the Stichtag's month; the figures of ACC8 and the stage tests (§60A) change only where they hold a late evidence.

### Tests the implementation needs

1. The three columns of the example, per year, and the series sum.
2. `O` = 2025 in the example: `S` January 2025, 2024 at 6,000.00.
3. `O` ≤ `Y1` and `YE` = `Y1`: `FROM_START`, figures byte-identical to today, both for a Stichtag in `F`'s month and for one later in the first year (`F` January 2020, Stichtag 2020-07-01, `n` = 30: 10,000.00 € a year from 2020 on 300,000.00 €, last month December 2049).
4. A late document with a Stichtag in the first year: `O ≤ Y1` → `FROM_START`; `O > Y1` → switch at January of `O`, `L = F + 12·n − 1`.
5. `firstOpenYear` missing on a late evidence and on a late document: `SHORTER_USEFUL_LIFE_RELEASE_MISSING`, `missing` in the order of rule 2.
6. `S > L`: `SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR` from `O`, amounts `null`.
7. The declared AfA through `year(S) − 1`: a row through `YE − 1` with `year(S) > YE` counts as none; matching and differing.
8. A later cost in the pool: from `S` (mid-year) to `L`; a part begun before `S`.
9. A sale in `year(S)` before `S`, and one after.
10. Write: `firstOpenYear` out of range → `422 FIRST_OPEN_YEAR_OUT_OF_RANGE`; a change resets the review state; another Realm `404` first.
11. The fingerprint: `firstOpenYear` changes `inputFingerprint(Y)` for `Y ≥ Y1`.
12. The rule: both versions identical; the pinned hashes updated explicitly; `switchNotBefore: "NONE"` in a test registry gives today's `FROM_VALUATION_MONTH` figures.
13. The stage: a late evidence or a late document stays stage 3 (§60A).
14. `SHORTER_LIFE_YEAR_CLOSED` on 2024 and 2025 for `O` = 2026 in the example, not on 2026; none for `O` ≤ `YE`.

### Mutations (each alone must turn a test red)

1. `S` = January of `YE` (the January rule back).
2. `S = M_E` also when `YE = Y1` (a Stichtag later in the first year switched at its month, `L` moved).
3. `S` ignoring `O` (`B` only).
4. `S` = `O`'s January even when `M_E` is later.
5. `L` counted from `S` instead of `B`.
6. `R_i` taken at the end of `YE − 1` instead of `S − 1`.
7. The declared AfA compared through `YE − 1` instead of `year(S) − 1`.
8. A missing `firstOpenYear` read as "all open".
9. The document's date ignored (a late document with an early Stichtag run `FROM_START` with `O > Y1`).
10. `S > L` depreciating the residual in one month, or falling back to the band.
11. `firstOpenYear` left out of the fingerprint.
12. `SHORTER_LIFE_YEAR_CLOSED` missing on a year between the Stichtag and `O − 1`, or set on `O`.

### Release note

„Kürzere Nutzungsdauer mit spätem Gutachten: Die Umstellung beginnt jetzt im Monat des Gutachten-Stichtags, frühestens im ersten verfahrensrechtlich offenen Jahr, das bei der Freigabe angegeben werden muss (die Software prüft diese Angabe nicht); eine Januar-Regel gibt es nicht mehr. Bestehende Einträge mit spätem Gutachten brauchen diese Angabe und eine erneute Bestätigung. Stufe 3 bleibt gesperrt.“

### Open questions

1. **Where the first open year comes from.** **Proposal:** one field per entry (`firstOpenYear`), stated in the release and named in the release note; DE does not check it. This is not P5's status per assessment year: one year, no states, no assessments recorded. **Alternatives:** (a) per owner, next to the declared AfA (closer to separate assessments of co-owners, more input; edge case 10 disappears); (b) no field: from the Stichtag's month always, the release note saying the years are open (DE could then show figures for closed years that differ from the assessments); (c) not computable whenever the Stichtag lies before the current year (safe, but no late evidence is ever computed).
2. **The Stichtag's month.** **Proposal:** counts at the new rate (as the acquisition month counts in full, § 7 Abs. 1 S. 4 EStG). **Alternative:** from the month after the Stichtag (a Stichtag on the 1st then loses a month).
3. **A late document with an early Stichtag.** **Proposal:** treated as a late release (rule 2, edge case 4), since its first years may be closed. **Alternative:** `FROM_START` as today, whatever the document's date (simpler; closed years would be shown at `1/n`).
4. **The declared AfA's year.** **Proposal:** through `year(S) − 1`; the months of `year(S)` before `S` are not compared. **Alternative:** through `O − 1` only (the closed years), whatever `S` (the open years before `S` then rest on DE's figures without a comparison).
5. **In place or a new version.** **Proposal:** in place in `@1` and `@2` (before the first enablement, §60 open question 11, as §59G did). **Alternative:** `@3` from a year (only needed once stage 1 has been enabled).
6. **The Stichtag in a closed year** (edge case 2). **Proposal:** switch at January of `O` with `L` unchanged. **Alternative:** not computable (`SHORTER_USEFUL_LIFE_STICHTAG_IN_CLOSED_YEAR`) until the advisor states the switch; DE then computes only evidence whose Stichtag year is open.
7. **The advisor's confirmation.** **Proposal:** the switch at the Stichtag and the first open year are confirmed in writing as part of stage 3 (`docs/germany/beratungsfragen.md` §4, R-C1), as §59G's January rule was to be; the implementation does not wait for it, the release does. **Alternative:** the implementation waits for it (as §59H does).

### Decided (Entscheidung des Projektinhabers, 2026-12-15)

The owner in chat on 2026-12-15:

> **#500 (§59I): alle wie vorgeschlagen.** Ein Zusatz zu 1: Das Feld „erstes offenes Jahr“ ist bei der Freigabe Pflicht, nicht optional, und der Freigabetext nennt, dass die Software es nicht prüft. Zu 6: Der Hinweis an den Jahren zwischen Stichtag und erstem offenen Jahr sagt, dass dort die bisherige AfA bestandskräftig bleibt und der Restwert ihr folgt.

Per question:
1. **As proposed, with the addition:** one field `firstOpenYear` per entry, **mandatory** in the release of every entry rule 2 names (without it `SHORTER_USEFUL_LIFE_RELEASE_MISSING` naming `FIRST_OPEN_YEAR`); the release text (the UI's release dialog and the release note's help text) says that DE does not check it.
2. **As proposed:** the Stichtag's month counts at the new rate.
3. **As proposed:** a late document with an early Stichtag needs the release of a late evidence.
4. **As proposed:** the declared AfA through `year(S) − 1`.
5. **As proposed:** in place in `DE_AFA_BUILDING_LINEAR@1` and `@2`, before the first enablement.
6. **As proposed, with the addition:** a Stichtag in a closed year switches in January of `O` with `L` unchanged; each year from the Stichtag (or `Y1`) through `O − 1` carries the informative `SHORTER_LIFE_YEAR_CLOSED` (edge case 2, test 14, mutation 12).
7. **As proposed:** the advisor's written confirmation is part of the stage-3 release; the implementation does not wait for it. Stage 3 stays locked.

### As implemented (VC-X-102)

1. **The field** `firstOpenYear` on each entry of `shorterUsefulLives` (create and amend, `integer` 1900–2999 or `null`, omitted is `null`; on read always present). Stored in `depreciation_asset_useful_life.first_open_year` (migration **0080**, `CHECK` 1900–2999, no backfill). A change resets the entry's review state and is carried by the AuditRecords, as a changed evidence or release note is (§59 amend).
2. **The bounds** (edge case 6): `422 FIRST_OPEN_YEAR_OUT_OF_RANGE` when `firstOpenYear` lies before the Acquisition's contract year or after the current business year (Europe/Berlin) + 1; checked after the Acquisitions are found (another Realm's Acquisition stays `404` first), nothing written. **Deviation:** `details` carry `{ index, acquisitionId, firstOpenYear, min, max }`, not only `{ firstOpenYear, min, max }`: `index` and `acquisitionId` name the entry, as `DECLARED_AFA_NOT_APPLICABLE` does.
3. **The rule, in place** (`DE_AFA_BUILDING_LINEAR@1` and `@2`, identical): `evidenceYearCounts: "FROM_VALUATION_MONTH"`, `switchNotBefore: "FIRST_OPEN_YEAR"`, `lastMonthFrom: "STICHTAG"`, `lateEvidenceRelease.firstOpenYear: true`, `lateDocument: "FIRST_YEAR_BY_DOCUMENT_DATE"`; `source` names the owner's decision of 2026-12-15. **Deviation:** `lateDocument` sits on `shorterUsefulLife` beside `evidenceYearCounts`, not inside `lateEvidenceRelease` as rule 7 says: it decides the case (whether a late document is a late release at all), not an item of the release. The pinned hashes of `frozen-rules.test.ts` are updated explicitly, with a counter-check that recomputes the hashes before VC-X-102 from the old parameters and source.
4. **The derivation** (`domains/depreciation/shorter-life.ts`, `switchPlanOf`): `B = F` when `YE ≤ Y1`, else `M_E`; `S = max(B, January of O)`; `L = B + 12·n − 1`; `FROM_START` exactly when `S = F`. A late document is read from the year of `evidence.date`. `S > L` gives `SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR` (open, `details: { acquisitionId, valuationDate, firstOpenYear, lastMonth }`), the years from `S` `null`.
5. **The release:** `missing` names `FIRST_OPEN_YEAR` after `ADVISOR_CONFIRMED`, `EVIDENCE` and `RELEASE_NOTE` and before `DECLARED_AFA`, for a late Stichtag and for a late document. **Deviation (interpretation):** while `FIRST_OPEN_YEAR` is missing, `year(S) − 1` is not known, so a recorded declared AfA is not judged: `DECLARED_AFA` is named only when the owner has no row at all, and `DECLARED_AFA_DIFFERS` is never raised before `O` is entered.
6. **The declared AfA** is compared through `year(S) − 1` (rule 6). **Deviation:** the write check of §59G Part 2 (`DECLARED_AFA_NOT_APPLICABLE`) now also accepts a declared AfA on an entry with a Stichtag in or before the contract year when its document is dated after the contract year (a late document, rule 2 and edge case 4: its declared AfA is read once `O > Y1`). The guard of migration 0061 is relaxed in 0080 to the same condition; the message names the document date.
7. **`SHORTER_LIFE_YEAR_CLOSED`** (edge case 2): informative, on the component, `details: { acquisitionId, valuationDate, firstOpenYear }`, on each year from `floor(B / 12)` through `O − 1`, never on `O`; not a reason, so the year's figure stands. The German text of edge case 2 is the flag's meaning; no screen shows AfA flags yet, so no UI text was added.
8. **Recorded versions** (§60): the stored inputs gain `shorterLifeFirstOpenYear` (whenever it is set) and `shorterLifeEvidenceDate` (only for a late document, the one case the document's date moves a figure), both in `depreciation_schedule_version_component` (0080, with a `CHECK`) and in the fingerprint from the first year. **Deviation:** the document date enters the stored inputs only for a late document; an entry whose document lies in the first year keeps the inputs and fingerprint it had, byte for byte.
9. **Migration 0080** (`0080_shorter_life_first_open_year`): `up` refuses while any version is recorded (none can be, recording is disabled); `down` refuses while an entry states `firstOpenYear`, while a late-document entry carries a declared AfA, or while a version is recorded.
10. **Stage 3 unchanged:** any shorter-life entry is the stage-3 criterion `SHORTER_USEFUL_LIFE_ENTRY` (§60A), so a late evidence and a late document stay stage 3 without a new criterion. Recording stays disabled; the release protocol is untouched.
11. **Tests:** `domains/depreciation/schedule-switch-open-year.test.ts` (tests 1–9, 11, 14 of this section: the three columns of the example and `O` = 2025, `FROM_START` for a Stichtag later in the first year, the late document, `missing` in order, `S > L`, the declared AfA through `year(S) − 1`, later costs, a sale before and after `S`, the version and the fingerprint); `infrastructure/postgres/depreciation-first-open-year-schema.test.ts` (test 10, the column, 0080's guard, `up`/`down`, the round trip, the amend's reset and audit); `depreciation-shorter-life.e2e.test.ts` (over HTTP, `FIRST_OPEN_YEAR` in `missing`, the figures with `O`); `domains/tax-rules/registry.test.ts` and `infrastructure/hashing/frozen-rules.test.ts` (test 12). The tests of §59G Part 2 that pin the January rule or today's figures run under test registries built on the parameters before VC-X-102 (`before59I`, `registry59G` in the test supports); `switchNotBefore: "NONE"` there gives the former `FROM_VALUATION_MONTH` figures.
12. **Mutations run** (each alone, each turned a test red): 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12; and from the review of #501, item 5 judged without `O` (`switchKnown` always true) and edge case 7 judged from `YE` instead of `max(YE, Y1)`. Mutation 6 was not run on its own: `R` at the end of `YE − 1` changes the `O` = 2023 column (273,000.00 vs 276,000.00), which test 1 pins to the cent.

### Amendment: the release confirms the three values (VC-X-111, decided; implemented: migration 0084)

**Status:** specified on 2026-12-20; **open questions 1–6 decided by the owner on 2026-12-20, all as proposed** ("Decided (Entscheidung des Projektinhabers, 2026-12-20)" at the end of this amendment); **implemented (VC-X-111, migration 0084)** after the owner's go of 2026-12-20 („Go für den Code-PR zu VC-X-111. Beginne.“), with the deviations in "As implemented (VC-X-111)" below. It is pull request 5 of the order the owner decided on 2026-12-18 (`docs/development/owner-decisions.md` §9; [`germany/steuerrecherche-2026-12-18.md`](../../germany/steuerrecherche-2026-12-18.md), S-A1). **§59I stays the computation, unchanged:** nothing here moves `S`, `L`, `R_i` or a yearly figure; it adds what a release says and shows. **Stage 3 stays locked** („Stufe 3 bleibt gesperrt“); recording stays disabled (`DEPRECIATION_RECORDING_ENABLED` stays `false`); no box of the release protocol is ticked. **Migration 0084** (open question 2, decided). **Rule version:** `DE_AFA_BUILDING_LINEAR@1` and `@2` change in place and their pinned hashes move, with a counter-check (open question 3, decided).

**What it amends:** §59G "Who releases a late evidence" (open question 10: `ADVISOR_CONFIRMED`, the entry's own evidence and the release note), §59I rule 2 (`firstOpenYear` mandatory in the release), the schedule response of §59A (`GET /depreciation-assets/{assetId}/schedule`, one block per component), §59 amend (what a release sends), and the stage-3 line of `docs/development/freigabe-afa-erfassung.md`, which since the docs PR of 2026-12-18 already reads „je Eintrag in der Freigabe (A1 des Dokuments vom 18.12.2026: Einzelfall)“ and gains only the reference to this amendment.

**Unchanged guarantees:** §59I rules 1–7 and edge cases 1–10, byte for byte; `SHORTER_USEFUL_LIFE_RELEASE_MISSING` and the order of its `missing` (`ADVISOR_CONFIRMED`, `EVIDENCE`, `RELEASE_NOTE`, `FIRST_OPEN_YEAR`, `DECLARED_AFA`); the declared AfA and `DECLARED_AFA_DIFFERS` as a block (A3a, A3b, P5: „nicht bauen“); `firstOpenYear` a statement DE does not check (A2); 238-1 (a release note may be recorded before `ADVISOR_CONFIRMED` and counts only with it); a `FROM_START` entry needs no release (a user's `CONFIRMED` suffices, §59); every money sum in integer cents; Realm isolation (another Realm's asset `404` first).

#### The decided basis (verbatim)

The owner's decision file of 2026-12-18, section 1 (`owner-decisions.md` §9):

> **A1 „Trifft nicht zu“:** Die Formel von §59I (Umstellung im Stichtagsmonat, frühestens Januar des ersten offenen Jahres) ist keine Rechtsregel, sondern eine Rechenannahme, die je Fall zu bestätigen ist; beide Beispielrechnungen stimmen, wenn Beginn, Restwert und Ende bestätigt sind. **Entscheidung:** §59I bleibt als Rechenweg unverändert im Code. Spec-Ergänzung §59I: Die Freigabe eines Eintrags mit später Nutzungsdauer (§59G Frage 10, `ADVISOR_CONFIRMED` + Freigabenotiz + `firstOpenYear`) bestätigt ausdrücklich die drei Werte, wie DE sie rechnet: Umstellungsmonat `S`, Restwert je Eigentümer `R_i`, letzter Monat `L`. Der Freigabetext (API-Antwort und Cockpit) nennt die drei Werte; die Freigabenotiz muss sie enthalten (Prüfung: Notiz nicht leer, die drei Werte werden von DE angezeigt, nicht vom Nutzer eingegeben). Weicht die Aussage der Kanzlei von den drei Werten ab, ist der Eintrag in DE nicht freigebbar; kein Eingabefeld für abweichende Werte, bis ein echter Fall das verlangt (Backlog-Zeile). Protokoll Stufe 3: die Zeile „Bestätigung §59G Fragen 2 und 11“ wird zu „je Eintrag in der Freigabe (A1 des Dokuments vom 18.12.2026: Einzelfall)“.

The owner in chat on 2026-12-20, the go for this pull request:

> **1. Go für den Start des §59I-Spec-PRs (VC-X-111).** Inhalt wie in meiner Entscheidungsdatei vom 18.12., Abschnitt 1, A1:
> - §59I bleibt als Rechenweg unverändert. Die Ergänzung betrifft nur die Freigabe eines Eintrags mit später kürzerer Nutzungsdauer (§59G Frage 10).
> - Die Freigabe bestätigt ausdrücklich die drei Werte, wie DE sie rechnet: Umstellungsmonat S, Restwert je Eigentümer R_i, letzter Monat L. API-Antwort und Cockpit nennen die drei Werte. DE zeigt sie an, der Nutzer gibt sie nicht ein. Prüfung: Freigabenotiz nicht leer.
> - Weicht die Aussage der Kanzlei von den drei Werten ab, ist der Eintrag in DE nicht freigebbar. Kein Eingabefeld für abweichende Werte. Dafür eine Backlog-Zeile „bis ein echter Fall das verlangt“.
> - Freigabeprotokoll Stufe 3: die Zeile „Bestätigung §59G Fragen 2 und 11“ wird zu „je Eintrag in der Freigabe (A1 des Dokuments vom 18.12.2026: Einzelfall)“. Stufe 3 bleibt gesperrt.
> - Keine Hash-Bewegung erwartet, da nur Freigabeweg und Texte. Falls doch eine Regelversion betroffen ist, soll der PR es ausweisen.

The research behind it, S-A1 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18): „Die Formel ist keine Rechtsregel, sondern eine Rechenannahme, die je Fall zu bestätigen ist. Beide Beispielrechnungen stimmen, wenn Beginn, Restwert und Ende bestätigt sind.“ The input for deviating values is backlog VC-X-112 („built only when a real case needs it“), not part of this amendment.

#### As the code stands (main `e660bd3`)

Paths relative to `services/de-backend/src/`.

- **The release** is three facts of the entry and its review state: `releaseMissing` (`domains/depreciation/shorter-life.ts`) names `ADVISOR_CONFIRMED`, `EVIDENCE` and `RELEASE_NOTE`, `FIRST_OPEN_YEAR` is added by the switch plan, `DECLARED_AFA` per owner by `residual-value.ts`. A release is an amend of the asset (`POST /depreciation-assets/{assetId}/amend`) that sets `reviewState: "ADVISOR_CONFIRMED"` with a `releaseNote`.
- **The release note** is optional text, trimmed, 1–500 characters, an empty string read as `null` (`api/depreciation-asset-dto.ts`; `CHECK` of migration 0056). Nothing reads its content. A changed note resets the review state (`domains/depreciation/asset.ts`, `nextEntry`).
- **What the responses show of `S`, `R_i` and `L`:** the asset (`GET /depreciation-assets/{assetId}`) shows the entry's facts only, none of the three. The schedule (`GET /depreciation-assets/{assetId}/schedule`) shows per component `rate.shorterUsefulLife` with `method`, `fromYear` (the year of `S`, not its month) and `lastMonth` (`L`, as `YYYY-MM`), copied from the `SHORTER_USEFUL_LIFE` flag; per owner and year a year-end `residualValue`. **`S` as a month and `R_i` (the residual at the end of `S − 1`) are not shown anywhere;** for a switch in January, `R_i` equals the owner's `residualValue` of `year(S) − 1`, for a switch mid-year it does not appear. Recorded versions store the inputs that re-derive them (`version-model.ts`), not the values.
- **Nothing binds a release to values.** A change of a fact that is not the entry's (the purchase price allocation, the economic transfer date, a share reduction) changes `R_i` (or `S` and `L`) of a released entry without resetting its review state; §60's fingerprints catch it only for a recorded version, and none is recorded.
- **The cockpit** has no AfA screen (`webapps/cockpit/src`: no depreciation route, no release dialog); `docs/development/ui-guide.md` says „ob und wann AfA in die Oberfläche kommt, entscheidet der Projektinhaber (offen)“ (the table row „AfA-Oberflächen“: open).
- **The rule** (`domains/depreciation/rules/de-afa-building-linear.ts`, `COMMON`, `@1` and `@2`): `lateEvidenceRelease: { reviewState: "ADVISOR_CONFIRMED", evidence: "ENTRY_DOCUMENT_REFERENCE", releaseNote: true, declaredAfa: "PER_OWNER_THROUGH_YEAR_BEFORE", firstOpenYear: true }`. Pinned in `infrastructure/hashing/frozen-rules.test.ts`.

#### The rule (decided)

A **late entry** is an entry §59I rule 2 names (a Stichtag after the first year, or a document dated after it): the entry whose release needs `firstOpenYear`. Its **three values** are, as §59I computes them: the switch month `S` (`YYYY-MM`), each owner's residual value `R_i = b_i − round(b_i · C_i(S − 1))` (per part of §59A: `partKey`, `ownerPartyId`, the amount; `NOT_OWNED` as a part with `ownerPartyId` `null`), and the last month `L` (`YYYY-MM`).

1. **The schedule shows the three values.** Each purchase component with a late entry gains **`shorterUsefulLifeRelease`** in `GET /depreciation-assets/{assetId}/schedule`: `{ acquisitionId, switchMonth, lastMonth, firstOpenYear, residualValues: [{ partKey, ownerPartyId, amount }], text, state }`. It is shown **before** the release (it is what the advisor's statement is compared with) and after it. While `firstOpenYear` is missing, `S` is not known: `switchMonth` and `residualValues` are `null`, `lastMonth` is `L = B + 12·n − 1` (it does not depend on `O`), and `text` says what is missing. When `S > L` (`SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR`), `residualValues` is `null`. A `FROM_START` entry has no block (`null`).
2. **The release text** (`text`, German, fixed, with the values inserted; months as „Juli 2024“, amounts as „273.000,00 €“, one line per owner): „Freigabe der kürzeren Nutzungsdauer laut Gutachten zum Stichtag {Stichtag}: DE rechnet mit Umstellung ab {S}, Restwert zum Umstellungsmonat {je Eigentümer: Name oder ‚nicht zugeordnet‘: Betrag} und letztem Monat {L}; erstes offenes Jahr {O} (Angabe der Freigabe, von DE nicht geprüft). Freigeben nur, wenn die Kanzlei genau diese Werte bestätigt. Weicht ihre Aussage ab, kann der Eintrag in DE nicht freigegeben werden.“ The API returns the text with the values; the cockpit shows the same text (open question 5). Amounts and names in this text are the user's own data and never appear in examples, logs or the repository.
3. **The release confirms the values it was shown** (open question 2). The amend of §59 sends every entry and derives each one's review state by `nextEntry` (`domains/depreciation/asset.ts`): a changed fact takes the state the body names (default `UNREVIEWED`), and a named state is taken even without a changed fact. A late entry **needs `confirmedRelease` exactly when its resulting review state is `ADVISOR_CONFIRMED` and (a) its review state before the amend was not `ADVISOR_CONFIRMED`, or (b) a fact of the entry changed** (`usefulLifeYears`, `evidence`, `releaseNote`, `declaredAfa`, `firstOpenYear`). An entry that stays `ADVISOR_CONFIRMED` with unchanged facts (sent again unchanged, also with `reviewState: "ADVISOR_CONFIRMED"` named again, as every amend of another entry does) needs none and keeps its stored values; if it sends one, it is compared as below. The field is **`confirmedRelease: { switchMonth, lastMonth, residualValues: [{ partKey, amount }] }`**, the values of the schedule's block as DE showed them: the client copies them from the response, the person does not type them (in the cockpit no input field exists for them). DE recomputes the three values in the same transaction and refuses a difference: **`422 RELEASE_VALUES_DIFFER`** (`details: { index, acquisitionId, computed: { switchMonth, lastMonth, residualValues }, sent: {…} }`), nothing written. Equal: the three values are stored with the entry (one row per part for `R_i`; the names are the implementation's) together with the release. Where it is needed and missing, the amend is accepted (238-4) and the entry is not released: no values are stored, and `SHORTER_USEFUL_LIFE_RELEASE_MISSING` names **`CONFIRMED_VALUES`** (rule 4). An entry whose resulting review state is not `ADVISOR_CONFIRMED` holds no stored values.
4. **A released entry whose values move is no longer released.** On every computation, a late entry that is `ADVISOR_CONFIRMED` but whose stored values differ from the values §59I computes now (a fact outside the entry moved them: the purchase price allocation, the economic transfer date or a share reduction; the declared AfA is not one, since it is compared with `R_i` and does not enter it, and it is a fact of the entry, whose change ends the release by rule 3) is not computable from `S`, reason **`SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED`** (open, `details: { acquisitionId, released: {…}, computed: {…} }`), placed directly after `SHORTER_USEFUL_LIFE_RELEASE_MISSING`; the years before `S` stand. It clears when the entry is released again with the new values. An entry released before this amendment (no stored values) reads `SHORTER_USEFUL_LIFE_RELEASE_MISSING` naming **`CONFIRMED_VALUES`** (after `FIRST_OPEN_YEAR`, before `DECLARED_AFA`) until it is released again.
5. **The release note** stays required as today and must not be empty (`RELEASE_NOTE` in `missing`; the trimmed text 1–500). DE does not parse it: the values it confirms are the stored ones (rule 3), so a note that names them differently changes nothing. The release dialog's help text: „Der Vermerk nennt, wer die drei Werte bestätigt hat und wann; DE hat die Werte angezeigt und speichert sie mit der Freigabe.“
6. **Differing statement: not releasable.** DE offers no field for other values (VC-X-112, „bis ein echter Fall das verlangt“). An entry the advisor confirmed with other values stays `CONFIRMED` or `UNREVIEWED`, its years from `S` `SHORTER_USEFUL_LIFE_RELEASE_MISSING`, as today.
7. **The rule** (open question 3): `lateEvidenceRelease` of `DE_AFA_BUILDING_LINEAR@1` and `@2` gains `confirmedValues: "SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH"`, in place (before the first enablement, §60 open question 11, as §59G and §59I did). **The pinned hashes of `frozen-rules.test.ts` move** (both versions), with the comment naming this amendment and the hash before, and a counter-check that recomputes the hashes before VC-X-111. The computation (`S`, `L`, `R_i`, every yearly figure) does not change.
8. **Recorded versions** (§60): the stored inputs of a component with a late entry gain the released values; a version is recorded only from a released entry (§60 step 4 refuses any open reason, as today).
9. **Stage 3:** unchanged; a shorter-life entry stays stage 3 (§60A). The stage-3 line of `freigabe-afa-erfassung.md` gains „Umsetzung: api-design §59I "Amendment: the release confirms the three values" (VC-X-111)“; it stays unticked.

#### Edge cases (decided)

1. **Several owners:** one `R_i` per part; the release confirms all parts at once. A part with `R_i` 0.00 (an owner who sold before `S`, §59I edge case 8) is listed with 0.00.
2. **A part not owned** (`NOT_OWNED`): listed with `ownerPartyId` `null`, „nicht zugeordnet“ in the text.
3. **`DECLARED_AFA_DIFFERS`:** the block still shows DE's three values (what the advisor compares); a release is possible as today only once the declared AfA matches. `confirmedRelease` with `DECLARED_AFA_DIFFERS` open is accepted and stored; the years from `S` stay not computable by that reason.
4. **`firstOpenYear` missing:** the block has neither `S` nor `R_i`, so no values can be confirmed. An amend that sets `ADVISOR_CONFIRMED` without `confirmedRelease` is accepted (238-4: the facts are recorded, the computation refuses), and `missing` names `FIRST_OPEN_YEAR` and `CONFIRMED_VALUES`; one that sends `confirmedRelease` is refused with `422 RELEASE_VALUES_DIFFER` (`computed.switchMonth` `null`).
5. **An amend that changes nothing of a released entry** (another entry or the asset's other fields; the released entry sent again unchanged, with or without `reviewState: "ADVISOR_CONFIRMED"` named): it stays `ADVISOR_CONFIRMED` and keeps its stored values; no `confirmedRelease` needed (rule 3).
6. **A changed fact of the entry itself:** without a named state it resets to `UNREVIEWED` as today (§59 amend) and the stored values are dropped (they belong to the release); with `reviewState: "ADVISOR_CONFIRMED"` named it is a new release and needs `confirmedRelease` (rule 3 (b)), without it `CONFIRMED_VALUES`.
7. **`confirmedRelease` on a `FROM_START` entry or on an entry whose resulting review state is not `ADVISOR_CONFIRMED`:** `400 FIELD_NOT_ALLOWED` (`details: { field: "confirmedRelease", index }`).
8. **Cent rounding:** the values compared are exactly the shown ones (months as `YYYY-MM`, amounts in cents); no tolerance.

#### Example (synthetic)

§59I's example, `O` = 2023: one owner, basis 300,000.00 €, Stichtag 2024-07-01, `n` = 30. The block: `switchMonth` „2024-07“, `lastMonth` „2054-06“, `residualValues` `[{ partKey: "OWNER:…", amount: 273000.00 }]`, `firstOpenYear` 2023; the text: „… Umstellung ab Juli 2024, Restwert zum Umstellungsmonat Eigentümerin A (synthetisch): 273.000,00 €, letzter Monat Juni 2054; erstes offenes Jahr 2023 …“. With `O` = 2026: „2026-01“, „2054-06“, 264,000.00. A release sending 276,000.00 (the old January rule's residual) is refused with `RELEASE_VALUES_DIFFER`. After the release, an amended allocation that lowers the building's basis to 290,000.00 turns the years from July 2024 into `SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED` (released 273,000.00, computed 263,900.00); 2020 to June 2024 stand.

#### Effect on existing clients and tests

- No recorded version exists, so no stored figure changes. An entry released before this amendment loses its release (rule 4, `CONFIRMED_VALUES`); with recording disabled no productive entry is affected, and the release note stays stored.
- The schedule response gains a field; the asset's amend accepts one more field (the schema golden of §58X, `schema-fields-before-vc-x-66.json`, is re-recorded for the amend route).
- `frozen-rules.test.ts` and `registry.test.ts` change explicitly (rule 7). ACC8 and the stage tests (§60A) change only where they hold a released late entry.

#### Tests the implementation needs

1. The block for §59I's example with `O` = 2023, 2025, 2026 (values per column), with two owners `3/5` and `2/5` (`R_i` per part, summing to `R`), with `firstOpenYear` missing (`switchMonth` and `residualValues` `null`), with `S > L`, and `null` for `FROM_START`.
2. The text: the values inserted, months and amounts in German form, one line per owner, „nicht zugeordnet“ for `NOT_OWNED`.
3. A release with the shown values: stored; computed from `S`. With one value off by a cent, by a month in `S` or `L`, or a part missing: `422 RELEASE_VALUES_DIFFER`, nothing written. Without `confirmedRelease` on a late entry: accepted, `missing` names `CONFIRMED_VALUES`.
4. After the release, a changed allocation, transfer date or share reduction: `SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED` from `S`, the years before standing; a new release with the new values clears it.
5. The amend cases of rule 3 by `nextEntry`: a changed fact without a named state resets to `UNREVIEWED` and drops the values; a changed fact with `ADVISOR_CONFIRMED` named needs `confirmedRelease` (without it `CONFIRMED_VALUES`); the released entry sent again unchanged, with `ADVISOR_CONFIRMED` named and without `confirmedRelease` (an amend of another entry), keeps its values and stays released.
6. `confirmedRelease` on a `FROM_START` entry and without `ADVISOR_CONFIRMED`: `400 FIELD_NOT_ALLOWED`; another Realm's asset `404` first.
7. Migration: the columns and the per-part rows, `CHECK`s, Realm scoping (composite keys), `down` refusing while a value is stored, `up` after `down`.
8. The rule: both versions identical, the hashes moved explicitly with the counter-check.
9. Recorded versions: the stored inputs carry the released values and re-derive the same figures.

#### Mutations (each alone must turn a test red)

1. `confirmedRelease` accepted without comparing it to the computed values.
2. The comparison on the sum of `R_i` instead of per part.
3. The release stored without the values (rule 4 never fires).
4. `SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED` not raised when only `R_i` moved (`S` and `L` equal).
5. `CONFIRMED_VALUES` missing from `missing` for an entry released before the amendment.
6. The block's `switchMonth` taken as January of `year(S)`.
7. `lastMonth` taken from `S` instead of `B` (§59I rule 4).
8. A changed entry fact keeping the stored values.
9. `confirmedRelease` demanded from a released entry sent again unchanged (every amend of another entry then refuses or ends the release).

#### Release note

„Kürzere Nutzungsdauer: Die Freigabe eines Eintrags mit spätem Gutachten bestätigt jetzt ausdrücklich die drei Werte, die DE rechnet (Umstellungsmonat, Restwert je Eigentümer, letzter Monat). DE zeigt sie an und speichert sie mit der Freigabe; ändern sie sich später, ist die Freigabe zu wiederholen. Bestehende Freigaben müssen einmal neu erteilt werden. Stufe 3 bleibt gesperrt.“

#### Open questions

1. **Where the three values are shown.** **Proposal:** a block per component of the schedule response (rule 1), before and after the release; the asset's own response stays the facts. **Alternatives:** (a) in the asset's response per entry (the asset read would then compute the schedule); (b) only in the `SHORTER_USEFUL_LIFE` flag's details (no new field, but a flag is not where a release is read).
2. **Binding the release to the values.** **Proposal:** the release sends back the shown values, DE compares and stores them, and a later difference ends the release (rules 3 and 4; a migration). This is what makes the release a confirmation of „die drei Werte, wie DE sie rechnet“: without it a changed allocation would change `R_i` of a released entry silently. **Alternative:** no stored values; the release text names the values at the time of the release, and the release note is the only record (no migration, no hash; a later change of `R_i` goes unnoticed until §60's fingerprints of a recorded version).
3. **The rule parameter.** **Proposal:** `lateEvidenceRelease.confirmedValues` in place in `@1` and `@2`, the hashes moving (rule 7; „Falls doch eine Regelversion betroffen ist, soll der PR es ausweisen“: it is shown here). The release conditions are parameters of the rule since §59G, and a release that needs the values is a changed condition. **Alternative:** the condition in code only, no parameter, no hash moving (the rule's parameters then no longer list every release condition).
4. **Existing releases.** **Proposal:** an entry released before has to be released again (`CONFIRMED_VALUES`); none is productive (recording disabled). **Alternative:** the first computation after the migration stores the then computed values as released (a release nobody confirmed for these values).
5. **The cockpit.** **Proposal:** the API carries the text now; the cockpit shows it when AfA reaches the user interface, which the owner has not decided (`ui-guide.md`, „AfA-Oberflächen: offen“); the ui-guide entry for the release dialog comes with that decision. **Alternative:** a read-only cockpit view of the release block now (an AfA screen ahead of the AfA UI decision).
6. **The release note's content.** **Proposal:** not parsed (rule 5): the stored values are the record; the note names who confirmed and when. **Alternative:** DE checks that the note contains the three values as text (brittle: formats, abbreviations; the decision file says the note „muss sie enthalten“, the chat of 2026-12-20 says „Prüfung: Freigabenotiz nicht leer“).

#### Decided (Entscheidung des Projektinhabers, 2026-12-20)

The owner in chat on 2026-12-20:

> **#536 (VC-X-111): alle sechs Vorschläge angenommen.** Keine Alternative.
>
> 1. Block je Komponente in der Schedule-Antwort, vor und nach der Freigabe.
> 2. Freigabe schickt die angezeigten Werte zurück, DE vergleicht und speichert, spätere Abweichung beendet die Freigabe. Die Migration ist gerechtfertigt, denn ohne sie wäre „bestätigt die drei Werte“ nur ein Text.
> 3. `lateEvidenceRelease.confirmedValues` in place in @1 und @2, Hashes wandern mit Gegenprüfung. Mein Satz „keine Hash-Bewegung erwartet“ war eine Erwartung, der PR weist die Bewegung begründet aus. Damit bin ich einverstanden.
> 4. Bestehende Freigaben neu erteilen, `CONFIRMED_VALUES` in `missing`. Keine produktive Freigabe existiert.
> 5. API trägt den Text jetzt, Cockpit erst mit der AfA-Oberflächen-Entscheidung.
> 6. Notiz wird nicht geparst, die gespeicherten Werte sind der Nachweis. Das ersetzt den Satz „die Notiz muss sie enthalten“ aus meiner Datei vom 18.12.
>
> Die beiden Präzisierungen aus den Review-Threads (Werte nur bei Neufreigabe oder geänderter Angabe des Eintrags; erklärte AfA kein Auslöser) sind richtig und schon im Text (Regel 3 und 4, Randfall 5).

Per question, each **as proposed**: 1. the block per component of the schedule response (rule 1); 2. the release binds the values, compared and stored, a later difference ends the release (rules 3 and 4, a migration); 3. `lateEvidenceRelease.confirmedValues` in place in `@1` and `@2`, the pinned hashes moving with a counter-check (rule 7); 4. earlier releases are given again (`CONFIRMED_VALUES`); 5. the API carries the text now, the cockpit with the owner's decision on the AfA user interface; 6. the note is not parsed, the stored values are the record, which replaces „die Freigabenotiz muss sie enthalten“ of the decision file of 2026-12-18 (A1; `owner-decisions.md` §9).

#### As implemented (VC-X-111)

Code pull request after the owner's go of 2026-12-20 („Go für den Code-PR zu VC-X-111. Beginne. Der Umfang entspricht §59I „Amendment“ wie am 20.12. entschieden.“). Paths relative to `services/de-backend/src/`.

1. **Migration 0084** (`infrastructure/postgres/migrations/0084_shorter_life_released_values.ts`): `depreciation_asset_useful_life` gains `released_switch_month` and `released_last_month` (`YYYY-MM`, both or neither, `S <= L`; CHECK `…_released_months`), set only on an `ADVISOR_CONFIRMED` entry (CHECK `…_released_state`), and the key `(asset_id, acquisition_id, mre_realm_id)`. The values are rows of `depreciation_asset_useful_life_release_value`, one per part (`OWNER:{partyId}` or `NOT_OWNED`), referring to the entry by that composite key with the Realm and to the owner by `(owner_party_id, mre_realm_id)`, so a value never points into another Realm; money as `amount numeric` (scale ≤ 2, ≥ 0) and `currency` `EUR`; removed with the entry (`ON DELETE CASCADE`). Guards: no value of an asset not `ACTIVE` and no value of an entry without released months (`…_release_value_guard`); the released months change only once the old release's values are removed (`…_released_guard`). `depreciation_schedule_version_component` gains `shorter_life_released_values` (`jsonb`, an object, only beside a Stichtag). **No backfill** (open question 4). **`down` refuses** while a value, a released month or a recorded version's released values are stored ("Tests" 7).
2. **The block** (rule 1): `domains/depreciation/release-values.ts`, `releaseBlockOf`, computed from the same walked months as the schedule (`purchase-tenure.ts` sets it on the component's work before each part's residual stop), and shown as `shorterUsefulLifeRelease` on each purchase component of `GET /depreciation-assets/{assetId}/schedule` (`api/depreciation-schedule.ts`), `null` without a late entry. The owners' names for the text are read with the schedule, Realm-scoped (`depreciation-schedule-source.ts`).
3. **The text** (rule 2): `releaseText`, the wording of rule 2 with the values inserted, one line per owner. Where `S` or `R_i` is not known it names what is missing instead (deviation 3).
4. **The comparison** (rule 3, edge cases 4, 7 and 8): `domains/depreciation/release-check.ts`, `checkConfirmedReleases`, called by the store inside the amend's transaction after the asset's row lock (`infrastructure/postgres/depreciation-release-values.ts`), on the asset as the amend leaves it. A different value, `S` unknown, or a part missing or extra is **`422 RELEASE_VALUES_DIFFER`** (`details: { index, acquisitionId, computed, sent }`); a `confirmedRelease` on an entry without a block or whose resulting state is not `ADVISOR_CONFIRMED` is **`400 FIELD_NOT_ALLOWED`** (`details: { field: "confirmedRelease", index }`); both before anything is written. Another Realm's asset stays `404` first (the asset is read in the caller's Realm before the check). Equal values are stored with the entry, per part, in the same transaction. The body field is validated in `api/depreciation-asset-dto.ts` (months `YYYY-MM`, 1–20 parts, each `partKey` once, money in EUR): a part sent twice is **`400 VALIDATION_ERROR`** with `DUPLICATE` at `…confirmedRelease.residualValues.{i}.partKey`, since it would leave another part unconfirmed (review of #538); the comparison itself also refuses duplicates on either side. Create refuses the field (a new asset has no shown block).
5. **Which entries keep their values** (rule 3): `nextEntry` (`domains/depreciation/asset.ts`) keeps them only for an entry that stays `ADVISOR_CONFIRMED` from `ADVISOR_CONFIRMED` with unchanged facts; any other result drops them, and a compared release brings its own (`planAssetAmend`'s third argument).
6. **The reasons** (rule 4): `CONFIRMED_VALUES` in `missing` between `FIRST_OPEN_YEAR` and `DECLARED_AFA` while no values are stored (`shorter-life.ts`); `SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED` (`details: { acquisitionId, released, computed }`) directly after `SHORTER_USEFUL_LIFE_RELEASE_MISSING` when the stored values differ from the computed ones (`residual-value.ts`); the years before `S` stand.
7. **The rule** (rule 7): `lateEvidenceRelease.confirmedValues` `"SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH"` in place in `DE_AFA_BUILDING_LINEAR@1` and `@2`, the source naming this decision. **The pinned hashes moved:** `@1` `8415e76c…3514` → `b2bdf332…2da9`, `@2` `982fab02…6728` → `50f1f848…aa5b` (`infrastructure/hashing/frozen-rules.test.ts`, with the comment naming the amendment and the hashes before). A counter-check recomputes both hashes before VC-X-111 from the current rules and shows that the parameter moves the hash; `@1` and `@2` stay identical in `shorterUsefulLife` apart from their known differences. **The computation (`S`, `L`, `R_i`, every yearly figure) is unchanged.** `domains/tax-rules/registry.test.ts` and the `/tax-rules` golden (`before-vc-x-61.json`) carry the new parameter and source.
8. **Recorded versions** (rule 8): `shorterLifeReleasedValues` among a component's stored inputs (`version-inputs.ts`), stored as `shorter_life_released_values` (amounts as cent text), counted in the input fingerprint and truncated for the years before `year(S)` (`version-fingerprint.ts`); the stored inputs re-derive the same entries for every `throughYear`.
9. **Stage 3** (rule 9): `docs/development/freigabe-afa-erfassung.md`, the stage-3 line gains the reference to this amendment and stays unticked. Recording stays disabled; no stage is released. **The cockpit:** unchanged (open question 5).

**Deviations from the text above:**

1. **The values in `computed` and `released` carry `ownerPartyId` beside `partKey` and `amount`** (rule 3 names `{ partKey, amount }`): the same shape as the block's `residualValues`, so a client compares like with like. `sent` echoes the request as sent.
2. **The block also carries `valuationDate`** (the Stichtag the text names) and `state` (`NOT_RELEASED`, `RELEASED`, `VALUES_CHANGED`).
3. **Two more texts** beside rule 2's and the one for a missing `firstOpenYear`: for `S > L` („Es bleibt kein Restwert zu verteilen und kein Wert zu bestätigen.“) and for a residual value DE cannot compute yet (a reason of the component, e.g. a share short of the acquired one): „Den Restwert je Eigentümer kann DE noch nicht berechnen (siehe Gründe der Komponente); freigeben erst, wenn er angezeigt wird.“ The example's text above abbreviates („…, letzter Monat Juni 2054“); the code follows rule 2's wording („… und letztem Monat Juni 2054“).
4. **No `NOT_OWNED` part on a purchase** (edge case 2): a purchase whose owners do not cover the acquired share is not computable (`BUYER_ALREADY_OWNER`), so its block has no residual values; the text's „nicht zugeordnet“ and the part key `NOT_OWNED` of the schema are there for such a part and tested on their own.

**Tests:** `domains/depreciation/release-values.test.ts` (the block for `O` = 2023, 2025, 2026, two owners 3/5 and 2/5, `firstOpenYear` missing, `S > L`, `FROM_START`; the text; the comparison per part, by a cent, a month of `S` or `L`, a part missing or extra; edge cases 4 and 7; `nextEntry`; `CONFIRMED_VALUES` and `VALUES_CHANGED`; the version inputs and their fingerprint), `depreciation-release-values.e2e.test.ts` (through HTTP: the block before the release, `404` from another Realm first, `400` and `422` writing nothing, the values stored per part, kept by an unchanged amend and compared if sent, `VALUES_CHANGED` after a changed completion year, released again, dropped with a lower state), `infrastructure/postgres/shorter-life-released-values-schema.test.ts` (every CHECK, key and guard of 0084 with its counter-check, `down` refused, `up` after `down`), the frozen-rules counter-check, and the existing §59G/§59I tests extended by `CONFIRMED_VALUES` and by releases that send the shown values (`depreciation-shorter-life.e2e.test.ts`, `depreciation-schedule-version-repository.test.ts`). **Mutations 1–9** were each applied alone and each turned at least one of these tests red. The schema test also found a gap in the first draft of the months CHECK (a switch month without a last month passed, because a `NULL` comparison does not fail a CHECK); 0084 names both months explicitly.

### Amendment: the yearly amount of the residual spread, fixed per year with the remainder in the last year (VC-X-150, implemented; migration: none)

**Status:** **implemented** (VC-X-150, code PR #696; Entscheidung des Projektinhabers, 2026-12-28: open questions 1–3 as proposed, 4 and 5 differing; the two points of the code confirmed on 2026-12-29; "Decided", "Decided on the code" and "As implemented (VC-X-150)" at the end of this amendment). The start go for the code PR came with the merge of this spec (#683). Recording stays disabled; no stage moved. It changes how the yearly amounts from the switch month `S` are rounded, for the residual value and for the later costs over the remaining useful life, not `S`, `R_i` or `L`.

**What it amends:** §59G "Part 2" (the spread of `R_i` from `S` through `L`, the yearly amounts and the example), §59G open question 8 (the later costs over the remaining useful life to the same `L`), this section's yearly figures from `S`, and the parameter `shorterUsefulLife` of `DE_AFA_BUILDING_LINEAR@1` and `@2` (a new key, in place before the first enablement, with an explicit pin change).

**Unchanged guarantees:** `S`, `L`, `B` and the first open year (rules 1–4 of this section); each owner's carried-forward residual value `R_i = b_i − round(b_i · C_i(S − 1))` (§59G open question 3, „nachvollziehbar fortgeschriebener Restwert“); the years before `S` and their cumulative rounding; the release with its three confirmed values (VC-X-111, migration 0084) and their comparison; the declared AfA through `year(S) − 1` and `DECLARED_AFA_DIFFERS` (they compare the years before `S` only); the sum of an owner's spread, which stays exactly `R_i` for a part held in full through `L`; half-up to the cent; the band years of every purchase without a late evidence; recording disabled, no stage released.

#### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-28, zur Steuerrecherche AfA vom 28.12.2026 (H1–H8), Punkt 3:

> 3. H1a, Rundung: prüfen, ob DE den Jahresbetrag als round(R × 12 ÷ Monate) bildet und den Rest im letzten Jahr ausgleicht (23 × 12.382,98 + 6.191,46 = 291.000,00). Rundet DE je Monat (1.031,91 × 12 = 12.382,92), ist das eine Abweichung: Spec-Satz und Korrektur in place mit ausdrücklichem Pin-Wechsel, vor Stufe 1. Ergebnis mir melden.

From the same decision, „Freigabestufen“: „Stufe 1: Punkt 3 und 9 vor der ersten Einschaltung. Kein Pin wandert durch dieses Dokument; die Pins wandern mit den PRs zu 3 und 9.“ And „Reihenfolge“: „Start-Gos für die Code-PRs zu 3, 9 und 10 hiermit nach Merge der jeweiligen Spec“.

#### The check (the result reported to the owner on 2026-12-28)

DE forms neither the decided pattern nor a monthly rounding: it rounds **cumulatively**. For `R` = 291,000.00 over `L − S + 1` = 282 months from a January `S`, DE shows 20 years of 12,382.98, 3 years of 12,382.97 and 6,191.49 in the last year (sum 291,000.00); the decided pattern is 23 × 12,382.98 and 6,191.46. Three years are 0.01 lower, the last year 0.03 higher. By point 3 that is a deviation from the decided pattern, so the correction follows in place with an explicit pin change, before stage 1.

#### As the code stands (main `b41193f`; paths relative to `services/de-backend/src/domains/depreciation/`)

- `purchase-work.ts` (the component's months, about line 421): from `S` each month carries the exact fraction `(1 − U) / (L − S + 1)`; nothing is rounded.
- `purchase-tenure.ts` `accumulateMonths` (about lines 160–200): per owner part, from `S` the cumulative starts from the rounded amount shown at `S − 1` (`shown / b`) and adds `f(m) · (b − shown) / (b · (L − S + 1))` each month, `f` the held fraction.
- `purchase-component.ts` (about lines 104 and 174): a year's amount is `round(b · C(year)) − round(b · C(year − 1))`, half-up to the cent; the component sums its owners' parts.
- `rules/de-afa-building-linear.ts`: `rounding: { unit: 'CENT', mode: 'HALF_UP', method: 'CUMULATIVE_PER_OWNER_PART' }`; `shorterUsefulLife.residualValue: 'CARRIED_FORWARD_ROUNDED'`; both shared by `@1` and `@2`.
- Read the same way, and unaffected by this amendment because they look at the years before `S` or at `R_i` only: `residual-value.ts` `shownCumulativeCents` (lines 30–34, the declared-AfA comparison through `year(S) − 1`) and `release-values.ts` `residualOf` (about line 72, `R_i`). `year-parts.ts` `splitBasis` (line 72) splits a §59F year part's basis and is not the spread; it stays.
- The test support `schedule-residual.test-support.ts` (`spreadYears`, about line 86) recomputes the cumulative formula independently and is checked against the plan in `schedule-residual-owners.test.ts`.
- `infrastructure/hashing/frozen-rules.test.ts` lines 75–76: `DE_AFA_BUILDING_LINEAR@1` `b2bdf332…2da9`, `@2` `50f1f848…aa5b`.

#### The rule (decided)

Per owner part `i` with residual value `R_i` at `S` and `N = L − S + 1` months:

1. **The fixed yearly amount** (fixed by point 3): `A_i = round(R_i × 12 ÷ N)`, half-up to the cent. A full year between the switch year and the last year shows `A_i`.
2. **The remainder in the last year** (fixed by point 3): the year of `L` shows `R_i` less the sum of the amounts of the years from `year(S)` before it, so the series sums to `R_i` exactly. With the owner's figures: 23 × 12,382.98 + 6,191.46 = 291,000.00.
3. **A switch year with fewer than 12 months from `S`** (open question 1, as proposed): `round(R_i × k ÷ N)`, `k` the months of that year from `S`; the months of that year before `S` keep the band rate and their cumulative rounding as today.
4. **A switch year that is also the last year** (`year(S) = year(L)`): the year shows `R_i`, as rule 2 says.
5. **An owner part not held in full in a month from `S`** (a share reduced after `S`; open question 2, as proposed): the part's amounts follow rules 1–4 with each month weighted by its held fraction `f(m)`: a year shows `round(R_i × Σ f(m) ÷ N)` over its months, and the part's last year with months held takes the remainder to `round(R_i × Σ f(m) ÷ N)` over all months from `S` through `L`. A part held in full keeps `Σ f = N`, so rules 1–4 apply unchanged; the sold fraction's residual stays with the seller (P8-D8), as today.
6. **Per owner part, then summed** (open question 3, as proposed): the component's year is the sum of its owners' amounts, as today; DE never rounds the component and splits it afterwards.
7. **The parameter** (open question 4, differing): `shorterUsefulLife.spreadAmounts: 'FIXED_YEARLY_REMAINDER_IN_LAST_YEAR'` in both `@1` and `@2` (they share `shorterUsefulLife`). The type carries only this value: the old value `CUMULATIVE_HALF_UP` is removed, not kept for a test registry, and the tests that use the old figures are rewritten („Vor dem Einfrieren soll der Regeltyp nur Werte tragen, die produktiv gelten.“).
8. **The later costs over the remaining useful life** (open question 5, differing): rules 1–6 apply also to a later cost spread to the same `L` (§59G open question 8, `subsequentCostRate.shorterLife: 'REMAINING_USEFUL_LIFE'`; today `item-part.ts` `spreadRate`, about line 362), because it runs to the same `L`. Per owner part `K_i` of the cost from its start month `T`, with `N_K = L − T + 1`: the fixed yearly amount `round(K_i × 12 ÷ N_K)`, a first year with `k` months `round(K_i × k ÷ N_K)`, the remainder in the year of `L`. The year shows the sum of the residual's amount and each cost's amount; each spread is rounded on its own. The band years and every other cumulative rounding stay as they are.

#### Edge cases (decided with the rule)

1. `R_i` = 0.00: every year from `S` shows 0.00.
2. `S > L` (the remaining life ended before the first open year): no spread, `REMAINING_USEFUL_LIFE_ENDED` as today.
3. `N` a multiple of 12 and `R_i × 12 ÷ N` exact: the fixed and the cumulative pattern agree; the last year equals `A_i`.
4. `A_i × (years before the last)` larger than `R_i` (possible only when rule 3's first year rounds up and `N` is short): the last year shows the remainder, which can then be lower than `A_i`. A negative remainder is not computed silently: the code PR adds a guard that turns it into a failing invariant (a test names the case).
5. A part sold in full before `L`: its last year with a held month takes the remainder of rule 5; nothing after it.
6. Several owners with residual values that are not whole multiples: each part rounds on its own; the component's yearly sum may differ by a cent between years, as today.

#### Example (synthetic; the owner's figures)

- **January `S`**, `R` = 291,000.00, `N` = 282 (23.5 years): `A` = round(291,000.00 × 12 ÷ 282) = round(12,382.978…) = 12,382.98. Years 1–23: 12,382.98; year 24 (6 months): 291,000.00 − 284,808.54 = 6,191.46. Today: 20 × 12,382.98, 3 × 12,382.97, 6,191.49.
- **July `S`**, same `R` and `N`: the switch year has 6 months from `S`: round(291,000.00 × 6 ÷ 282) = 6,191.49 (rule 3); 22 full years of 12,382.98; the last year (12 months) 291,000.00 − 6,191.49 − 272,425.56 = 12,382.95.
- **Later cost (the Kanzlei's figures for H2, `docs/germany/steuerrecherche-2026-12-28.md` H2a):** the January example (`S` 2026-01, `L` 2049-06) with a cost of 33,000.00 held in full from 2030-01: `N_K` = 234, its fixed amount round(33,000.00 × 12 ÷ 234) = 1,692.31. Each full year 2030–2048 shows 12,382.98 + 1,692.31 = 14,075.29; 2049 shows 6,191.46 + 846.11 = 7,037.57 (= 274,468.08 − 19 × 14,075.29, the Kanzlei's remainder).
- **§59G's example** (A 136,080.00 and B 90,720.00 over 396 months from 2027-01): A shows 4,123.64 each year through 2058 and 4,123.52 in 2059 (today: 4,123.64 and 4,123.63 alternating); B 2,749.09 each year through 2058 and 2,749.12 in 2059 (today: 2,749.09 with 2,749.10 in 2032, 2043 and 2054). §59G's example text is updated with the code PR.

#### Effect on existing data, clients and tests

- **Stored data: none to convert.** The released values of 0084 store `S`, `R_i` and `L`, which do not move. Recording is disabled and no stage is released, so no productive schedule version exists; a version recorded in a test or trial database shows its years as changed since recorded (the rule's hash moved), as after every in-place change before the first enablement (VC-X-111, VC-X-101).
- **Migration: none.**
- **Responses:** the same fields; the amounts of years from `S` of a late-evidence purchase, and of its later costs to the same `L`, change by cents, and the last year takes the remainder.
- **Tests:** the §59G/§59I figures from `S` and of the later costs to `L` move and are rewritten explicitly in the code PR; no test keeps the old figures through a test registry (open question 4). `schedule-residual.test-support.ts` `spreadYears` gets the new formula, independently written.
- **Rule freeze:** the AfA rules freeze only at the first enablement of recording, so this is the in-place change point 3 decided, with the hash before and after in the comment above the pins; the Phase-7 freeze of §58F does not concern `DE_AFA_*`.

#### Tests the implementation needs

1. The owner's January example to the cent (rules 1, 2: 23 × 12,382.98 + 6,191.46), the July example (rule 3), and the Kanzlei's H2 example to the cent (rule 8: 1,692.31; 14,075.29 in each full year 2030–2048; 7,037.57 in 2049).
2. `year(S) = year(L)` (rule 4); `R_i` = 0.00; `S > L` unchanged.
3. Two owners 3/5 and 2/5 with residual values that are not multiples of the months: each part's series sums to its `R_i`, the component to the sum (rule 6).
4. A share reduced after `S` (rule 5), and a part sold in full before `L` (edge case 5).
5. The declared-AfA comparison and the released values unchanged (the existing `release-values.test.ts` and `DECLARED_AFA_DIFFERS` tests stay green unedited).
6. §59G's example with the new figures; the version recomputation (`version-compute.ts`) reproduces the new figures.
7. A later cost starting mid-year (rule 8 with rule 3), and a later cost of two owners.
8. `frozen-rules.test.ts`: the pins of `@1` and `@2` changed explicitly, the hash before and after in the comment above them, and a counter-check that changing `spreadAmounts` moves the hash.

#### Mutations (each alone must turn a test red)

1. The old cumulative difference instead of the fixed amount.
2. The remainder in the first year instead of the last.
3. A monthly rounding (`round(R_i ÷ N) × 12`).
4. Rounding half-down or truncating.
5. The component rounded once and split to the owners.
6. `spreadAmounts` left out of the hashed parameters.
7. The later costs kept on the cumulative rounding (rule 8).
8. A cost's amount rounded together with the residual's (one rounding of the sum) instead of each on its own.

#### Release note

The yearly AfA after a switch to a shorter useful life (§ 7 Abs. 4 S. 2 EStG, from the switch month) is now a fixed yearly amount with the rounding difference in the last year, as confirmed; the same holds for later costs spread over the remaining useful life; the amounts change by a few cents. Recording stays disabled.

#### Open questions (decided 2026-12-28)

1. **A switch year with fewer than 12 months from `S`.** *Proposal:* `round(R_i × k ÷ N)`. *Alternative:* `round(A_i × k ÷ 12)` (the fixed yearly amount pro rata); the two differ by at most a cent and the last year absorbs it either way.
2. **A share reduced after `S`.** *Proposal:* rule 5, each month weighted by the held fraction, the remainder in the part's last year with a held month. *Alternative:* keep the cumulative rounding for such a part only (a part not held in full stays as today); or, as at `S` (`SHARE_REDUCED_BEFORE_SWITCH`), `SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED` for the years after the reduction.
3. **Per owner part.** *Proposal:* round each owner's part, the component is the sum (as today). *Alternative:* round the component's `R` and split it to the owners by their shares, the last owner taking the cent difference.
4. **The old value in the type.** *Proposal:* keep `'CUMULATIVE_HALF_UP'` as a second value for a test registry only, the productive `@1` and `@2` take the new one. *Alternative:* remove it; tests that rely on the old figures are rewritten.
5. **Only the residual spread.** *Proposal:* only the spread of `R_i` from `S` (the case point 3 names). *Alternative:* the same fixed-yearly rule also for the later costs over the remaining useful life (§59G open question 8), which spread to the same `L`.

#### Decided (Entscheidung des Projektinhabers, 2026-12-28)

> == #683 (VC-X-150, Jahresbetrag der Restwertverteilung) ==
> 1. Wechseljahr mit k < 12 Monaten: wie vorgeschlagen, round(R_i × k ÷ N).
> 2. Anteil nach S gemindert: wie vorgeschlagen, Regel 5 mit gewichteten Monaten, Rest im letzten gehaltenen Jahr.
> 3. Je Eigentümeranteil runden, Komponente als Summe: wie vorgeschlagen.
> 4. Abweichung: den alten Wert CUMULATIVE_HALF_UP aus dem Typ entfernen; Tests mit alten Zahlen werden umgeschrieben. Vor dem Einfrieren soll der Regeltyp nur Werte tragen, die produktiv gelten.
> 5. Abweichung: die feste Jahresregel gilt auch für die nachträglichen Kosten über die Restnutzungsdauer (§59G Frage 8), weil sie zum selben L laufen. Das entspricht der Rechnung der Kanzlei zu H2 (33.000 € → 1.692,31 € je volles Jahr, Gesamtbetrag 14.075,29 €, Rest 7.037,57 € in 2049). Die anderen kumulativen Rundungen (Bandjahre) bleiben.
> Start-Go für den Code-PR mit dem Merge der Spec; Pins von @1 und @2 ausdrücklich, vorher und nachher im Kommentar, Beispiel des Projektinhabers als Test zum Cent.

- **1–3: as proposed** (rules 3, 5 and 6).
- **4: differing.** The old value `CUMULATIVE_HALF_UP` is removed from the type; the tests with the old figures are rewritten (rule 7).
- **5: differing.** The fixed yearly rule also covers the later costs over the remaining useful life (§59G open question 8), because they run to the same `L`; the band years' cumulative rounding stays (rule 8, with the Kanzlei's H2 example).
- **Code PR:** start go with the merge of this spec. The pins of `DE_AFA_BUILDING_LINEAR@1` and `@2` change explicitly, the hash before and after in the comment; the owner's example is a test to the cent.

#### Decided on the code (Entscheidung des Projektinhabers, 2026-12-29)

The two points "As implemented (VC-X-150)" 3 and 5 raised for review, decided by the owner on the code pull request #696:

> Entscheidung des Projektinhabers, 2026-12-29, #696 (VC-X-150, Code)
>
> 1. CUMULATIVE_HALF_UP: in Ordnung, nichts zu entfernen; ein Wert im Typ, wie gewünscht.
> 2. Kosten mit Beginn vor dem Wechselmonat: bestätigt. Die Verteilung beginnt im Wechselmonat S mit dem fortgeschriebenen, gerundeten Rest dieses Postens und läuft nach den Regeln 1–6 bis L; die Monate vor S behalten den Bandsatz und ihre bisherige Rundung, wie Regel 3 es für das Wechseljahr sagt. Das ist dieselbe Behandlung wie beim Restwert des Erwerbs und entspricht meinem Punkt 5 vom 28.12. Ein Test zum Cent: Posten mit Beginn 2028, Wechsel 01/2030, Rest im letzten Jahr; die Summe des Postens über alle Jahre ist sein Betrag genau.
> #696 nach „Gut zum Merge“ mergen.

Point 1 confirms "As implemented" 5 (no value `CUMULATIVE_HALF_UP` to remove; `spreadAmounts` carries one value). Point 2 confirms "As implemented" 3 for a later cost begun before `S`: the spread starts at `S` with the item's carried-forward, rounded remainder `K_i` and runs by rules 1–6 to `L`; the months before `S` keep the band and their earlier rounding. The owner's test to the cent is "As implemented" 10.

#### As implemented (VC-X-150)

Code PR #696 (paths relative to `services/de-backend/src/domains/depreciation/`). No migration; recording stays disabled (`DEPRECIATION_RECORDING_ENABLED` and `_STAGE` unchanged), no stage moved, the release checklist in `freigabe-afa-erfassung.md` unticked.

1. **One function for every fixed-yearly spread:** `fixed-yearly-spread.ts` `fixedYearlyAmounts(value, months, yearFractions)`, exact (`Frac`), half-up to the cent (`shared/cents.ts` `divideHalfUp`): a year before the last held year shows `round(V × Σf ÷ N)` (rules 1, 3, 5), the last year with `Σf > 0` the remainder to `round(V × Σ_all f ÷ N)` (rules 2, 4, 5). A part held in full therefore closes to `V` exactly.
2. **The residual value** (`purchase-tenure.ts` `accumulateMonths`): at the first month from `S` the part's plan is computed once from `R_i = b_i − round(b_i · C_i(S − 1))` and its held fractions from `S` through its last held month; each month's cumulative is the rounded amount shown before the year plus the year's amount times the month's share of the year's held fractions. The year ends land on whole cents, so `purchase-component.ts` (unchanged) shows the planned amounts; the months inside a year carry exact fractions only.
3. **The later costs** (rule 8; `item-part.ts` `spreadRate`, `item-pools.ts`): every item part spread to `L` (`spreadRate` with `spread: { from, lastMonth }`) is replaced, from `from = max(S, its first month)`, by the same function on `K_i`, its own value at `from`: `K_i = basis − round(basis · consumed before from)`, the same carried-forward rounding as `R_i`. This covers a cost begun after `S` (`K_i` its basis, `N_K = L − T + 1`) and a cost begun before `S` (the band until `S`, then its rest; the rule names `K_i` "from its start month `T`"; for a cost begun before `S` the implementation reads `T` as `S`, as §59G "Later costs" spreads "its rest to `L`"; confirmed by the owner on 2026-12-29, "Decided on the code" point 2). It applies to the walk of a single part (`perItem`) and to the pooled walk, and to `FROM_START` pools as well as to a late evidence's, because both spread with `spreadRate`. Each cost is rounded on its own; the year's total is the sum.
4. **Per owner part, then summed** (rule 6): unchanged in `purchase-component.ts` and `item-component.ts`.
5. **The parameter** (rule 7): `ShorterUsefulLifeParameters.spreadAmounts: 'FIXED_YEARLY_REMAINDER_IN_LAST_YEAR'` in `rules/de-afa-building-linear.ts`, a single-value type, shared by `@1` and `@2`; the source line of `shorterUsefulLife` names the decision of 2026-12-28. The value `CUMULATIVE_HALF_UP` the spec named never existed as a code value (the cumulative spread had no key); it is therefore not removed from the code, and no test registry keeps the old figures (confirmed by the owner on 2026-12-29, "Decided on the code" point 1). The band years' `rounding.method` `CUMULATIVE_PER_OWNER_PART` and `subsequentCostStart.spansYearEnd.rounding` `CUMULATIVE_HALF_UP_PER_OWNER_PART` stay, as decided („Die anderen kumulativen Rundungen (Bandjahre) bleiben.“).
6. **Edge case 4:** `fixedYearlyAmounts` throws (`VC-X-150: the remainder … opposite sign`) when the last year's remainder has the opposite sign to the value; a unit test names the case (0.05 over 36 months, the last year held at 1/20). A refund spreads with its own negative sign.
7. **Pins** (`infrastructure/hashing/frozen-rules.test.ts`, changed in place with the comment above them): `DE_AFA_BUILDING_LINEAR@1` `b2bdf332…2da9` → `1520932d…607e`, `@2` `50f1f848…aa5b` → `13258c9b…b1da`; the counter-check `before150Of` restores the hashes before, and a different value of `spreadAmounts` or its removal moves the hash. No other pin moved.
8. **Version recomputation:** `version-compute.ts` uses the same `accumulateMonths` and item walk, so a recorded version recomputes to the new figures (tested).
9. **Tests:** `schedule-residual-fixed-yearly.test.ts` (new: the owner's January and July examples, the Kanzlei's H2 example, rule 4, `R` = 0.00, edge case 4, two owners, a cost of two owners, a cost begun before `S`, a cost from a July `S`, a cost begun after `S`, a share reduced after `S`, a part sold before `L`, `S > L`, the recomputation, each spread rounded on its own). Rewritten explicitly with the old figures in a comment: `schedule-residual.test.ts` (§59G's example), `schedule-residual.test-support.ts` `spreadYears` (independently written), `schedule-residual-items.test.ts` (`FROM_START` item), `schedule-switch-open-year.test.ts` (`O` = 2026; the late document with `O` = 2023), `tax-rules/registry.test.ts`, `frozen-rules.test.ts`; the `/tax-rules` answer of `query-parameters-golden/before-vc-x-61.json` re-recorded (only `spreadAmounts` and the `source`). `release-values.test.ts` and the `DECLARED_AFA_DIFFERS` tests stay green unedited.
10. **The owner's case of 2026-12-29** ("Decided on the code" point 2), in `schedule-residual-fixed-yearly.test.ts`, synthetic: basis 300,000.00 from 2024-07 (band 2 %), a Gutachten of 20 years with the Stichtag 2029-07-01 and the first open year 2030, so `S` = 2030-01 and `L` = 2049-06 (`N` = 234); a later cost of 10,000.01 begun in 2028. The band shows 200.00 in 2028 and 2029; from `S` `K` = 9,600.01 at round(9,600.01 × 12 ÷ 234) = 492.31 a year 2030–2048 and the remainder 246.12 in 2049 (not the half year 246.15); the item sums to 10,000.01 exactly. The mutation "the last year shows its own share instead of the remainder" turns it red (246.15).

---

# 59J. A Purchase-Price Share for a Movable Asset at Acquisition (VC-X-114, implemented: migration 0086)

**Amendment of 2026-12-27 (VC-X-147, G4): implemented** (migration 0092; decided: Entscheidung des Projektinhabers, 2026-12-27, Abend; at the end of this section): incidental costs per kind shared or property-only, and `PURCHASE_PART_TO_VERIFY` ended per Acquisition by a confirmation. **Status:** **implemented** (VC-X-114; the project owner's go of 2026-12-22, „Go für den Code-PR VC-X-114“; below, "As implemented (VC-X-114)", with migration 0086). The eight open questions are the project owner's decisions of 2026-12-22 (below, "Decided"): 1 and 3–8 as proposed, 2 differing in its sub-question (the remaining useful life in **months**). Productive AfA recording stays **disabled** (`DEPRECIATION_RECORDING_ENABLED` `false`, §60), **stage 3 stays locked**, and a run with a purchase part is refused until a spec of its own (As implemented 9; decided on the code PR, 2026-12-22, below; backlog VC-X-119). The code PR moved the two pins the decision names (`DE_AFA_MOVABLE_LINEAR@1` in place, `DE_RECORDING_STAGES@2` new); no switch moved.

**Why:** S-F1 of the tax research of 2026-12-22, **mündlich bestätigt durch den Steuerberater zum Dokument mit Prüfsumme `36ed073f…05f4`, laut Projektinhaber am 22.12.2026** ([`steuerrecherche-2026-12-22-abgleich.md`](../../germany/steuerrecherche-2026-12-22-abgleich.md), S-F1): a buyer who acquires a share of a property with an existing movable asset (the case of the research: a fitted kitchen, an Einbauküche, B8) has an acquisition cost of their own for that share of the asset. It belongs **exactly once** in an AfA of the asset of their own, over its **remaining useful life**, and **not** in the building basis (§ 7 Abs. 1 EStG; R 7.4 Abs. 9 S. 3 EStR for the start month). DE records no such share today (§59H "As implemented (VC-X-101)" 10): the price goes wholly into land and building (§27.3), so the building basis is too high by that share and the asset is missing from the buyer's AfA. `ADDITION_OWNER_START_TO_VERIFY` stays open until this is built.

**What it amends:** §27.3 (the land/building allocation gains movable parts; the sum rule), §28.1 (nothing at confirmation; rule 2), §59B "Separate assets" (a part of a separate asset from a purchase, beside its items; its owner; its rate), §58T (with movable parts, its comparison takes land and building alone; rule 7), §59H rule 2a and "As implemented (VC-X-101)" 10 (`ADDITION_OWNER_START_TO_VERIFY` informative where the share is recorded), §60A (the stage of the new part, question 6: a new version `DE_RECORDING_STAGES@2`), `DE_AFA_MOVABLE_LINEAR@1` (the remaining useful life, question 7).

**Unchanged guarantees:** every figure of every existing Acquisition, allocation, asset and schedule (no allocation has a movable part today, so the building basis of §27.3 and §59A is unchanged byte for byte); land and building stay amounts that sum with the rest to the total exactly, no tolerance (§27.3, P2-D9); an allocation is superseded, never edited (§27.3); P8-D8 (each purchase's AfA goes to that purchase's own buyers while they hold the share); §58T's plausibility warning on every allocation without movable parts, byte for byte (with them, rule 7 changes its base); §59B's items, their owners on the item's date and their rate; §59H's addition and its rule 2a start month (confirmed 2026-12-22); Realm isolation; `docs/development/ui-guide.md` is not touched by this spec.

### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-22 (decision on the tax research, F1 point 2; the whole text is in [`steuerrecherche-2026-12-22-abgleich.md`](../../germany/steuerrecherche-2026-12-22-abgleich.md), section 3):

> 2. Neue Backlog-Zeile (nächste freie VC-X-Nummer): **Kaufpreisanteil für vorhandene bewegliche Wirtschaftsgüter beim Erwerb.** Der Käufer kann einen Kaufpreisanteil K einer vorhandenen eigenen Anlage zuordnen; K mindert die Gebäude-Basis des Erwerbs (§28) und wird als eigener Posten des Käufers an der Anlage mit Restnutzungsdauer ab seinem Erwerbsmonat abgeschrieben (§59B, P8-D8). Spec zuerst, mit offenen Fragen (Ort der Eingabe §28 oder §59B; Restnutzungsdauer als Angabe mit Beleg oder aus dem Enddatum der Anlage; Freigabestufe). Nicht vor Go-live nötig.

The go for this spec, with the owner's leaning on the three known questions, **to be treated as a proposal, not as a decision** (the project owner, chat, 2026-12-22):

> **Go für den Spec-PR VC-X-114** (Kaufpreisanteil für vorhandene bewegliche Wirtschaftsgüter). Entwurf mit offenen Fragen wie üblich. Damit die Runde kürzer wird, meine Neigung zu den drei bekannten Fragen, als Vorschlag zu behandeln, nicht als Entscheidung: Eingabe bei der Kaufpreisaufteilung in §28, weil die Aufteilung des Preises eine Entscheidung ist und Boden, Gebäude und bewegliche Anteile zusammen 1/1 ergeben müssen; Restnutzungsdauer als eigene Angabe mit Beleg, wie bei der kürzeren Nutzungsdauer, nicht aus dem Enddatum der Anlage des Verkäufers abgeleitet; Freigabestufe 3, weil es eine Anlage mit Posten mehrerer Eigentümer ist.

### As the code stands (main cf94f9a; paths relative to `services/de-backend/src/`)

- **The price is split into land and building only.** `POST /acquisitions/{id}/land-building-allocation` (`api/land-building-allocations.ts:93`, §27.3) takes `totalAllocableAmount`, `landAmount` and `buildingAmount`, which must sum exactly (`400 ALLOCATION_SUM_MISMATCH`, `:74`; CHECK `land_building_allocation_sum`, migration 0023). An allocation is allowed on a `DRAFT` and a `CONFIRMED` Acquisition and superseded, never edited (`supersedes`, `409 CURRENT_ALLOCATION_CHANGED`).
- **The building basis** is `buildingAcquisitionCost` (`domains/acquisition/building-cost.ts:165`): (price + the costs in the basis) × `buildingAmount` / `totalAllocableAmount`, rounded half-up once (`:181-185`). The land never enters. The same function feeds the 15 % check of § 6 Abs. 1 Nr. 1a EStG (`domains/taxation/anschaffungsnahe.ts`) and the AfA per owner (`domains/depreciation/purchase-work.ts:155`, weighted by `acquiredShare` since §28.1A, `:184`; split by largest remainder, `:348-360`).
- **A separate asset** (§59B, migration 0051) is a `depreciation_asset` of type `SEPARATE_ASSET` with `usefulLifeYears` (1–99), `usefulLifeBasis` and `acquiredOn`, one life for all its owners (`domains/depreciation/asset.ts:116-133`). Its cost is only its linked `CAPITALIZED` items (`depreciation_asset_item`: a split or a WEG source; `role` `ACQUISITION_COST` or `ADDITION`, 0081). **No item source is a share of a purchase price**, and an item's owners are the owners on the item's date (§58C), not the buyers of an Acquisition.
- **No remaining useful life of a movable asset** exists: no field, no parameter of `DE_AFA_MOVABLE_LINEAR@1` (`domains/depreciation/rules/de-afa-movable-linear.ts:41-75`: `usefulLife.from: 'ASSET'`). §59H derives an addition's remaining months from the asset's unchanged last month; that is a computation, not an input.
- **`ADDITION_OWNER_START_TO_VERIFY`** is raised in `domains/depreciation/schedule-items.ts:196-211` for an `ADDITION` part whose owner's tenure starts after 1 January of the addition's year, and holds that owner's years open (`item-component.ts:78`, `:97`).
- **The stages** (§60A; `domains/depreciation/rules/de-recording-stages.ts:45-53`, `DE_RECORDING_STAGES@1`): a separate asset is **stage 2** (`MOVABLE_ASSET`); stage 3's criteria are `SHORTER_USEFUL_LIFE_ENTRY`, `SEVERAL_PURCHASES_PARTIAL_SALE` and `MOVABLE_ASSET_LATER_ADDITION`. **No criterion names an asset with parts of several owners**, so the owner's leaning (stage 3, "eine Anlage mit Posten mehrerer Eigentümer") needs a criterion that does not exist yet (question 6). §60A (decided) fixes how the mapping changes: „A change of the mapping is a new version (`@2`), never an edit in place.“ The rule is not pinned in `frozen-rules.test.ts`; its pin is `infrastructure/hashing/recording-stages.test.ts:12`, and no freeze point applies to it.
- **§58T's plausibility warning** (`domains/acquisition/allocation-plausibility.ts:101-103`, `:120-121`, `:135-136`) compares the allocation's land share `landAmount / totalAllocableAmount` with the comparison's `landValue / (landValue + buildingValue)`. Today `totalAllocableAmount = landAmount + buildingAmount`, so both are a share of land and building; with a movable part they would not be (rule 7).

### The rule (proposal)

1. **Where the share is entered: the land/building allocation of §27.3** (question 1, the owner's leaning). The allocation gains an optional list `movableParts` (0–10), each:
   - `depreciationAssetId`: a `SEPARATE_ASSET` (§59B) of the Acquisition's PropertyReference, `ACTIVE`, in the same Realm (else `404`, `422 ASSET_NOT_SEPARATE`, `422 ASSET_OTHER_PROPERTY`); each asset at most once per allocation (`400 DUPLICATE`). The asset may be one that co-owners already depreciate (the S-F1 case) or one recorded for this purchase alone (a buyer of a whole flat with its kitchen, rule 3);
   - `amount` (Money > 0, EUR): the share K of the price assigned to the buyer's part of that asset (the buyer's acquired share of the asset, not the whole asset);
   - `remainingUsefulLifeMonths` and `remainingUsefulLifeBasis`: rule 4.
   The sum rule becomes **`landAmount + buildingAmount + Σ movableParts.amount = totalAllocableAmount`**, exactly (`400 ALLOCATION_SUM_MISMATCH` as today); this is the owner's "zusammen 1/1". An allocation without `movableParts` is today's allocation, byte for byte (the request's fingerprint unchanged when the list is absent or empty).
2. **The building basis falls by the movable parts' share, nothing else changes.** `buildingAcquisitionCost` already takes `buildingAmount / totalAllocableAmount`, so a movable part lowers the building's share of the price **and** of the costs in the basis (Anschaffungsnebenkosten are spread over every asset bought, in the same proportion). The 15 % check (§58B) reads the same basis and so moves with it. §28.1's confirmation requires nothing new; a movable part is valid on a `DRAFT` and a `CONFIRMED` Acquisition, as the allocation.
3. **The buyer's part of the asset (the "eigener Posten des Käufers").** A `CONFIRMED` Acquisition whose current allocation carries a movable part for asset A gives A a **purchase part**, derived, never stored as an item:
   - **basis** = (price + the costs in the basis) × `amount` / `totalAllocableAmount`, rounded half-up once, as the building basis (rule 2), so land + building + movable bases sum to the price plus those costs within the rounding of each;
   - **owners**: the Acquisition's buyers, by their acquired shares, as the building's purchase component (§59A, §28.1A: weight = increase / `acquiredShare`), each while they hold the share (P8-D8). Not the owners on a date (§58C), which is the rule of an item;
   - **start**: the month of the buyer's `economicTransferDate` (§58N; the month of acquisition, § 7 Abs. 1 S. 4 EStG, confirmed for the joining owner on 2026-12-22); without `economicTransferDate` the part is not computable with the reason of §59A's purchase component, `TRANSFER_DATE_MISSING`, none of its own (decided on the code PR, 2026-12-22, point 2);
   - **rate** (decided question 2): the monthly amount is the basis divided by the part's `remainingUsefulLifeMonths` (rule 4), not the asset's `usefulLifeYears`; a year's amount is the sum of its months of the part, rounded as §59B rounds a year's months (no new rounding rule), the last year taking the remaining basis;
   - **end**: exhaustion of the part, or the buyer's sale of the share (§59A's end rules, `DISPOSAL_DATE_MISSING`, `DISPOSAL_YEAR_TO_VERIFY`), the residual value staying;
   - shown in the asset's schedule as a component of its own (`componentType` `PURCHASE_PART`, with `acquisitionId`), beside the item components; the asset's and the property's totals sum it.
   The asset's own `acquiredOn` and `usefulLifeYears` stay the record of the first acquisition (the co-owners' items); the part does not change them.
4. **The remaining useful life: an own statement with evidence, in months** (decided question 2). `remainingUsefulLifeMonths` (integer 1–1188, required with a part; shown as years and months, e.g. 54 months = „4 Jahre 6 Monate“) and `remainingUsefulLifeBasis` (1–500, required): the estimate of how long the used asset will still be used, with where it comes from (an appraisal, the seller's records of its age and the asset's own life, the advisor). DE judges nothing (AGENTS.md §30), as §59's shorter useful life: it does **not** derive the remaining life from the asset's last month or the seller's schedule (a seller's figures are not the buyer's: P8-D8). Where the asset's own last month is known, DE shows it beside the statement for comparison, never in its place, and flags a statement longer than the asset's remaining months `PURCHASE_PART_LIFE_EXCEEDS_ASSET` (informative; months compared with months).
5. **`ADDITION_OWNER_START_TO_VERIFY` becomes informative** for an owner and an asset when that owner's Acquisition whose tenure starts in the addition's year carries a movable part for that asset (§59H rule 2a, decided 2026-12-22: „Wird informativ, sobald Punkt 2 gebaut ist“). Without such a part it stays open, unchanged.
6. **Flags.** `PURCHASE_PART_TO_VERIFY` (open, decided question 5) on every year of a purchase part, until the questions of the advisor's reading are confirmed (the remaining life is an estimate; the split of the costs in the basis, rule 2; `docs/germany/beratungsfragen.md` §12); like `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`, it holds the years `PROVISIONAL`.
7. **§58T with movable parts** (the review of 2026-12-22, K4). The plausibility check and its displayed deviation (`comparisonDeviation`, `relativeDeviation`, `direction`) compare `landAmount / (landAmount + buildingAmount)` with the comparison's land share, never `landAmount / totalAllocableAmount`: an appraisal values land and building, not the kitchen. Without movable parts both are the same number, so every existing allocation is judged byte for byte as before; `DE_LAND_BUILDING_PLAUSIBILITY@1` and its pin do not move (its parameters are unchanged; the base is the code's, and with no movable part recorded no judgement changes). The display fields `landShare` and `buildingShare` of §27.3 stay shares of the total.
8. **Audit.** The allocation's AuditRecord carries the movable parts (asset, amount, remaining life, its basis); a superseding allocation that changes or removes a part is an AuditRecord of the allocation as today. No AuditRecord of the asset: the asset itself is unchanged.

### Edge cases (proposal)

1. **A movable part on an asset of another PropertyReference** → `422 ASSET_OTHER_PROPERTY`. On a building asset → `422 ASSET_NOT_SEPARATE`. On a `VOID` asset → `422 ASSET_VOID`.
2. **The asset voided later:** the purchase part is not computable (`ASSET_VOID` on the component, as any component of a void asset); the allocation keeps the part as history, and the building basis keeps its reduction (the price split is a decision of its own; voiding the asset does not put K back into the building). The flag `PURCHASE_PART_ASSET_VOID` (open) says so.
3. **Two Acquisitions with a part on the same asset** (two joining owners): two purchase parts, each with its buyers; allowed.
4. **The seller's part:** unchanged. The seller's item parts end with their tenure (§59B "Per owner", P8-D8), the residual value staying.
5. **A sole buyer of a whole flat with its kitchen** records a separate asset for the kitchen (its `acquiredOn` the transfer date, its `usefulLifeYears` the statement in whole years rounded up, ⌈R/12⌉, no items), then the movable part on the allocation: the purchase part is the asset's whole cost.
6. **`totalAllocableAmount`** stays the price plus what the allocation covers (§27.3); `movableParts` never exceed it (the sum rule).

### Effect on existing clients and tests

- **API:** additive. `movableParts` is optional on `POST …/land-building-allocation` and returned as `[]` on every read of an allocation without parts; existing bodies and answers stay identical apart from the new `[]` (a client contract test and `schema-fields-before-vc-x-66.json` move with it).
- **Figures:** none moves until a user records a movable part.
- **The asset schedule** gains a component type; a client that lists components by type sees a new value.

### Tests the implementation needs

- **Allocation:** the sum rule with parts (exactly; one cent off `ALLOCATION_SUM_MISMATCH`); each refusal of edge case 1; `DUPLICATE`; parts absent and `[]` give today's answer and fingerprint; superseding with and without parts; Realm isolation.
- **Building basis:** reduced by the part's share of price and costs in the basis, to the cent; the 15 % check moves with it; without parts byte for byte unchanged (ACC7, ACC8).
- **§58T:** a regression with movable parts (synthetic: land 20,000, building 30,000, movable 50,000, an appraisal of land 40 %: no warning, deviation 0); without parts every existing case unchanged.
- **The purchase part:** basis, owners by acquired share (§28.1A), start month of the `economicTransferDate`, the monthly amount basis / `remainingUsefulLifeMonths` and a year as the sum of its months (the research's control case: 600 € × 6/54 for six months of a 54-month remaining life), a remaining life of 1 and of 1188 months, 0 and 1189 refused, exhaustion, a sale of the share; the S-F1 case (a joining owner in the addition's year: the addition from their month of acquisition, rule 2a, and their purchase part beside it) to the cent; `ADDITION_OWNER_START_TO_VERIFY` informative with the part, open without.
- **Flags:** `PURCHASE_PART_TO_VERIFY` open; `PURCHASE_PART_LIFE_EXCEEDS_ASSET` informative; `PURCHASE_PART_ASSET_VOID` open.
- **Stage** (decided question 6): `DE_RECORDING_STAGES@2` with `MOVABLE_ASSET_PURCHASE_PART` in stage 3; a component with a purchase part is stage 3; `@1` ends the day before `@2` starts; both pinned in `recording-stages.test.ts`.
- **Rule of the rate** (decided question 7): `DE_AFA_MOVABLE_LINEAR@1`'s new parameter `purchasePart` moves its pin (with a comment and the hash before) and has a counter-check; every existing schedule byte for byte unchanged (ACC8, §59H's examples).
- **Schema past the repository** for the new rows (the sum CHECK with parts, the asset's Realm by a composite key, frozen rows), each with a counter-check; `down`/`up`.

### Mutations (each applied alone, each must turn a test red)

1. The sum rule ignores the movable parts.
2. The building basis keeps the whole price (the part not subtracted).
3. The part's basis takes the price without the costs in the basis.
4. The part's owners are the owners on the transfer date (§58C) instead of the buyers by acquired share.
5. The part starts in the asset's `acquiredOn` month instead of the buyer's month of acquisition.
6. The part's rate is the asset's `usefulLifeYears` instead of the remaining life, or the remaining life read as years instead of months.
7. `ADDITION_OWNER_START_TO_VERIFY` stays open although the part exists.
8. The 15 % check keeps the building basis without the part's reduction.
9. §58T still compares against `totalAllocableAmount`.
10. `PURCHASE_PART_TO_VERIFY` informative instead of open.
11. The part leaves the component at stage 2.

### Migration (the next free number at implementation)

- A table `land_building_allocation_movable_part` (`allocation_id`, `mre_realm_id`, `position`, `depreciation_asset_id` by a composite key with the Realm, `amount` NUMERIC scale ≤ 2 > 0, `currency` EUR, `remaining_useful_life_months` 1–1188, `remaining_useful_life_basis` 1–500), frozen like its allocation; the sum rule over the allocation and its parts becomes a deferred constraint trigger (as 0077's `loan_allocation_complete`; a `CHECK` cannot be deferred in PostgreSQL), replacing the CHECK `land_building_allocation_sum`.
- `down`: refused while a movable part exists; else the trigger and the table dropped and 0023's CHECK restored verbatim. No backfill.

### Release note

„Beim Erwerb kann ein Teil des Kaufpreises einer vorhandenen beweglichen Anlage (etwa einer Einbauküche) zugeordnet werden. Dieser Teil mindert die Gebäude-Basis und wird als eigener Anteil des Käufers über die angegebene Restnutzungsdauer (in Monaten) ab dem Erwerbsmonat abgeschrieben. Bestehende Erwerbe und Zahlen ändern sich nicht.“

### Open questions (decided)

1. **Where the share is entered.** **Proposal** (the owner's leaning): on the land/building allocation of §27.3 (rule 1), because the split of the price is one decision and land, building and movable parts sum to the total together. **Alternative:** on the separate asset of §59B (a purchase part entered at the asset, naming the Acquisition): the asset's record holds its whole cost, but the price split is then spread over two records, and the building basis would have to read the assets to know its own share (a cross-domain read from Acquisition into Depreciation, which today runs the other way only).
2. **The remaining useful life.** **Proposal** (the owner's leaning): an own statement with its basis (rule 4), as the shorter useful life of §59, never derived from the asset's last month or the seller's figures; DE shows the asset's remaining months beside it and flags a longer statement informatively. **Alternative:** derived from the asset's last month (the remaining months of the co-owners' schedule): no input, but wrong where the asset has no record of its age in DE (a whole flat bought with its kitchen) and a seller's figure in the buyer's basis (P8-D8). Sub-question: whole years (1–99, as `usefulLifeYears`; **proposal**) or months (a remaining life of, say, 4 years and 6 months).
3. **The costs in the basis.** **Proposal:** the part takes its share of the Anschaffungsnebenkosten in the same proportion as the building (rule 2: one formula, `amount / totalAllocableAmount`). **Alternative:** the part's basis is `amount` alone and every cost stays with land and building (simpler, but the costs then sit in the building basis, which is too high by their share).
4. **Who owns the purchase part.** **Proposal:** the Acquisition's buyers by acquired share while they hold it (rule 3, P8-D8), as the building's purchase component. **Alternative:** the owners on the transfer date by §58C, as an item: wrong for a joining owner, whose co-owners would receive part of the buyer's own cost.
5. **The flag on the part.** **Proposal:** `PURCHASE_PART_TO_VERIFY` open on every year until the advisor confirms the reading (rule 6). **Alternative:** informative from the start (the reading of S-F1 is confirmed): the remaining life stays an estimate either way, so the proposal keeps it open; the alternative would let such years be final.
6. **The release stage.** The owner's leaning is stage 3, "weil es eine Anlage mit Posten mehrerer Eigentümer ist". `DE_RECORDING_STAGES@1` has no criterion for an asset of several owners (a separate asset is stage 2, `MOVABLE_ASSET`), so stage 3 needs a change of the mapping, and §60A (decided) allows that only as a new version: „A change of the mapping is a new version (`@2`), never an edit in place.“ **Proposal:** a new version **`DE_RECORDING_STAGES@2`**, the mapping of `@1` plus a criterion `MOVABLE_ASSET_PURCHASE_PART` in stage 3 (a purchase part on any asset, whatever its owners: its remaining life is an estimate, like stage 3's shorter useful life); `@1` gets an `effectiveTo` the day before `@2`'s `effectiveFrom`, its pin in `infrastructure/hashing/recording-stages.test.ts` stays, `@2` gets a pin of its own. **Alternatives:** (a) count the part under the existing `MOVABLE_ASSET_LATER_ADDITION` (stage 3 already, no new version; but a purchase part is no later item of §59H, and the criterion's meaning would stretch); (b) stage 2 like any separate asset (no new version; the owner's leaning is against it).
7. **The rule of the rate.** The part's rate `1/remainingUsefulLifeYears` is a new reading of `DE_AFA_MOVABLE_LINEAR@1` (`usefulLife.from: 'ASSET'`). **Proposal:** a new parameter `purchasePart: { usefulLife: { from: 'PURCHASE_PART_STATEMENT' }, start: 'BUYER_ECONOMIC_TRANSFER_MONTH' }`, changed **in place** before the freeze point by the owner's decision, the pin moved with a comment and a counter-check. **Alternative:** a new version `DE_AFA_MOVABLE_LINEAR@2`.
8. **The backlog item.** **Proposal:** VC-X-114 as it stands; the code PR closes it; `ADDITION_OWNER_START_TO_VERIFY` becomes informative in the same PR (rule 5). **Alternative:** two code PRs (the allocation and the basis first, the asset's part second): the building basis would then be reduced before the part is depreciated anywhere, so in between K would be in no AfA at all; the proposal keeps one PR.


### Decided (Entscheidung des Projektinhabers, 2026-12-22)

> 1. **Ort der Eingabe:** wie vorgeschlagen, bei der Kaufpreisaufteilung §27.3, Summenregel über Boden, Gebäude und bewegliche Anteile.
> 2. **Restnutzungsdauer:** eigene Angabe mit Beleg, wie vorgeschlagen. **Unterfrage abweichend: in Monaten**, ganzzahlig 1 bis 1188, angezeigt als Jahre und Monate. Eine gebrauchte Anlage hat selten eine Restnutzungsdauer in ganzen Jahren; die Kontrollrechnung der Steuerrecherche rechnet selbst mit 54 Monaten (600 € × 6/54). Der Monatsbetrag ist Basis geteilt durch Restmonate, der Jahresbetrag die Summe der Monate des Jahres; `PURCHASE_PART_LIFE_EXCEEDS_ASSET` vergleicht Monate mit Monaten.
> 3. **Nebenkosten:** wie vorgeschlagen, anteilig nach derselben Formel wie das Gebäude. Anschaffungsnebenkosten verteilen sich auf alle erworbenen Wirtschaftsgüter.
> 4. **Eigentümer des Anteils:** wie vorgeschlagen, die Käufer nach erworbenem Anteil, solange sie ihn halten.
> 5. **Flag:** wie vorgeschlagen offen, `PURCHASE_PART_TO_VERIFY`. Dazu in `beratungsfragen.md` einen neuen § 12 für die nächste Runde: Nebenkostenanteil auf die bewegliche Anlage, Restnutzungsdauer als Schätzung mit Beleg.
> 6. **Freigabestufe:** wie vorgeschlagen, neue Version `DE_RECORDING_STAGES@2` mit `MOVABLE_ASSET_PURCHASE_PART` in Stufe 3; `@1` bekommt `effectiveTo`, beide Pins.
> 7. **Satz-Regel:** wie vorgeschlagen, `DE_AFA_MOVABLE_LINEAR@1` vor dem Freeze-Point um den Parameter `purchasePart` erweitert, Pin mit Kommentar verschoben, Gegenprobe, dass jede bestehende Rechnung byte-gleich bleibt (ACC8, §59H-Beispiele). Mit Frage 2: `usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' }`.
> 8. **Backlog:** wie vorgeschlagen, ein Code-PR; `ADDITION_OWNER_START_TO_VERIFY` wird darin informativ, wo ein Anteil erfasst ist.
>
> Merge von #570 nach Einarbeitung von Frage 2 (Monate) und „Gut zum Merge“ auf dem neuen Stand. Der Code-PR zu VC-X-114 braucht danach ein eigenes Go; vorher kommt nichts, was mich blockiert.

Per question: 1, 3, 4, 5, 6, 7 and 8 **as proposed**. 2 **as proposed, the sub-question differing**: months, 1–1188 (rule 4, rule 3's rate, the migration's column, the tests, mutation 6). 5 adds `docs/germany/beratungsfragen.md` §12. 7 with question 2: the parameter is `purchasePart: { usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' }, start: 'BUYER_ECONOMIC_TRANSFER_MONTH' }`. Recording stays disabled and stage 3 locked; the decision moves no pin now, the code PR moves the two it names.


### As implemented (VC-X-114)

Paths relative to `services/de-backend/src/`. Productive AfA recording stays **disabled**, no stage is released, stage 3 stays locked; nothing of `DEPRECIATION_RECORDING_ENABLED` or `DEPRECIATION_RECORDING_STAGE` moved.

1. **Migration 0086** (`infrastructure/postgres/migrations/0086_land_building_allocation_movable_part.ts`), as "Migration" above: the table `land_building_allocation_movable_part` (0–10 parts, `position` 1–10, the asset by the composite key with its Realm, `amount` > 0 scale ≤ 2 EUR, `remaining_useful_life_months` 1–1188, `remaining_useful_life_basis` 1–500, each asset once); a part only with its allocation in the same transaction, on the Acquisition's PropertyReference, for an `ACTIVE` `SEPARATE_ASSET`; parts frozen; the sum rule a deferred constraint trigger `land_building_allocation_sum` replacing 0023's CHECK; `land_building_allocation_realm_key`. `down` refused while a part exists, else 0023's CHECK restored verbatim. No backfill. Tests past the repository with a counter-check each, and `down`/`up`: `infrastructure/postgres/land-building-allocation-movable-part.test.ts`.
2. **The allocation (rule 1, edge cases 1 and 6, rule 8):** `domains/acquisition/allocation.ts` (`MovablePart`, `allocatedSum`, the fingerprint unchanged for an absent or empty list, `checkMovableParts` in the order `404`, `ASSET_NOT_SEPARATE`, `ASSET_OTHER_PROPERTY`, `ASSET_VOID`, the first part in order), `api/land-building-allocations.ts` (the body: 0–10 parts, `DUPLICATE`, the sum over land, building and parts exactly), the repository (parts written with the allocation, read in order, in the AuditRecord's metadata, a superseded allocation's parts kept as history). Field paths use the dot form of the other fields: `movableParts.1.depreciationAssetId`. Every answer of an allocation carries `movableParts` (`[]` without parts).
3. **The building basis (rule 2):** unchanged code. `buildingAcquisitionCost` already takes `buildingAmount / totalAllocableAmount`, so a part lowers the building's share of the price and of the costs in the basis, in the schedule and in the 15 % check alike (one function; `infrastructure/postgres/depreciation-schedule-source.test.ts`: both 249,400.00 with a part of 5,000.00, not the 254,400.00 of before).
4. **§58T (rule 7):** `domains/acquisition/allocation-plausibility.ts` and `api/land-building-allocations.ts` compare against land + building; `landShare` and `buildingShare` stay shares of the total. `DE_LAND_BUILDING_PLAUSIBILITY@1` and its pin unchanged.
5. **The purchase part (rule 3):** `domains/depreciation/purchase-part.ts`, a component `kind: 'PURCHASE_PART'` (`componentId` `PURCHASE_PART:<acquisitionId>`) of the separate asset's schedule beside its items, derived on read and never stored as an item. Basis: the building's formula with the part's amount in the building's place, rounded half-up once (`basis.amountUsed` `SHARE_OF_PRICE_AND_COSTS_IN_BASIS`). Owners: the buyers by acquired share (§28.1A), each in a series of their own (never pooled with the asset's items), ending with their tenure (§59A's end rules, the residual value staying). Start: the month of `economicTransferDate` (`start.dateSource` `ECONOMIC_TRANSFER_DATE`). Rate: `12/R` a year (`rate.kind` `REMAINING_USEFUL_LIFE`, `ratePercent` `1200/R` to four places), the monthly amount basis ÷ R, a year the sum of its months, the last month taking the remaining basis. `remainingUsefulLife` shows the months, the display in years and months, the basis and the asset's own remaining months. The asset's year and owner totals sum the part. A separate asset with no items but a part (edge case 5) is computable, without `NO_CAPITALIZED_ITEMS`. Two Acquisitions with a part on the same asset give two components (edge case 3).
6. **Flags (rules 4 and 6, edge case 2):** `PURCHASE_PART_TO_VERIFY` (open, years `PROVISIONAL`), `PURCHASE_PART_LIFE_EXCEEDS_ASSET` (informative, `details.assetRemainingMonths` and `assetLastMonth`; a statement equal to the asset's remaining months raises nothing), `PURCHASE_PART_ASSET_VOID` (open; the part not computable through the asset's `ASSET_VOID`).
7. **`ADDITION_OWNER_START_TO_VERIFY` (rule 5):** `domains/depreciation/schedule-items.ts` adds `details.purchasePartAcquisitionId` when the owner's `CONFIRMED` Acquisition whose tenure starts in the addition's year carries a part of this asset; `domains/depreciation/schedule-review.ts` judges the flag informative with that key, open without it, as before (the tax-year view carries the same level).
8. **Rule versions (decided questions 6 and 7):** `DE_AFA_MOVABLE_LINEAR@1` changed in place with `purchasePart: { usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' }, start: 'BUYER_ECONOMIC_TRANSFER_MONTH' }` and its source; pin `c7f30cb8…` → `147f9dc5…` with a comment in `infrastructure/hashing/frozen-rules.test.ts`, a counter-check that the rule without the parameter hashes to the old pin and that each of its three values moves the hash; every existing schedule unchanged (ACC8, §59H's examples, the whole suite). `DE_RECORDING_STAGES@2` (`effectiveFrom` 2026-12-23): `@1`'s mapping plus `MOVABLE_ASSET_PURCHASE_PART` in stage 3; `@1` `effectiveTo` 2026-12-23 (the registry's `effectiveTo` is exclusive, so `@1`'s last day is 2026-12-22); `@1`'s pin `24fafc1e…` unchanged, `@2` pinned `8b4f8f10…` (`infrastructure/hashing/recording-stages.test.ts`). A purchase part's criteria are `MOVABLE_ASSET` and `MOVABLE_ASSET_PURCHASE_PART`: stage 3 under `@2`, and under `@1` also stage 3: `@1` does not map `MOVABLE_ASSET_PURCHASE_PART`, and an unmapped criterion counts as the highest stage (`recording-stage.ts`, `stageOf`).
9. **Recorded versions (§60):** the part's inputs (allocation, its review state, price, total, amount, months, basis text) are in the version's inputs and the input fingerprint; a schedule without parts has the fingerprint of before. **Deviation (c), decided by the project owner on the code PR (2026-12-22, point 1 below):** recording a run with a purchase part is refused `SCHEDULE_NOT_COMPLETE`, the part named in `details.components` with `PURCHASE_PART_NOT_RECORDABLE`, after the stage check (so with stage 3 locked the stage refuses first, as today). §60's rows (0052) have no place for a component without an item or a purchase, and the spec names none; storing it is a spec of its own (decided, point 1 below: backlog VC-X-119, a prerequisite of stage 3 in `docs/development/freigabe-afa-erfassung.md`).
10. **Other deviations from the text above:**
    - (a) without `economicTransferDate` the part is not computable (`TRANSFER_DATE_MISSING`, the reason of §59A's purchase component, none of its own); rule 3's former "else `transferDate`" is struck (decided, point 2 below);
    - (b) a new reason `PURCHASE_PART_OWNERS_UNKNOWN` (open, not informative; decided, point 3 below) when the buyers' increases do not sum to the acquired share: a part without clear owners is not computed. It disappears when the purchase's Ownership rows are entered (§26, the rows naming the Acquisition) so that the buyers' increases on the day of ownership start sum to `acquiredShare`;
    - (d) the dates of the two stage versions as in 8;
    - (e) a buyer who sells part of the share keeps the rest: the fraction of the part follows the held share on each date, as the building's purchase component (§59A);
    - (f) the field paths as in 2; rule 3's `componentType` is the schedule's existing `kind`;
    - (g) the allocation per owner (§27.4, `GET /acquisitions/{id}/owner-allocation`) does not know the movable parts: it derives `totalAllocableAmount` as land + building, per owner and in the totals, so with a part K it shows a total K lower than §27.3's and no owner's share of K. Nothing tax-relevant reads it: the part's AfA is computed in the separate asset's schedule (`purchase-part.ts`), and the cockpit does not read the route. Extending §27.4 with the movable parts is a spec change of its own (backlog VC-X-120);
    - (h) edge case 5 as built: `PURCHASE_PART_LIFE_EXCEEDS_ASSET` compares R with 12 × the asset's `usefulLifeYears`. The sole buyer therefore sets `usefulLifeYears` to ⌈R/12⌉ (54 months → 5 years); rounded down (4) the informative hint would appear without cause. No code change: the hint is informative and keeps no year open.
11. **Tests:** `domains/depreciation/schedule-purchase-part.test.ts` (the control case 600 € × 6/54 to the cent and to its end, the costs in the basis, two buyers by acquired share, R = 1 and R = 1188, a sale of the share, the three flags, edge cases 2, 3 and 5, only `CONFIRMED`, the building without a part, the asset's totals, the S-F1 case with the addition from C's month of acquisition and `ADDITION_OWNER_START_TO_VERIFY` informative with the part and open without, the stage under `@1` and `@2`), `domains/depreciation/version-purchase-part.test.ts` (fingerprint, inputs, the refusal), `domains/acquisition/building-cost.test.ts` (the reduced building basis and the part's share of the costs), `domains/acquisition/allocation-movable-parts.test.ts`, `api/land-building-allocations-movable-parts.test.ts` (0 and 1189 refused, 1 and 1188 accepted), `api/depreciation-schedule-purchase-part.test.ts` (the DTO), `infrastructure/postgres/tax-year-depreciation.test.ts` (the levels), the schema test of 1, `infrastructure/postgres/depreciation-schedule-source.test.ts` (both bases, the kitchen's read).
12. **Mutations** (each alone, the suite of the named files red, the file restored from a copy): all 13 variants of the spec's 11 mutations turned a test red: 1 the sum rule without the parts; 2 the schedule's building amount read as total − land; 3 the part's basis without the costs; 4 the owners by the share held on the date; 5 the start in the asset's `acquiredOn` month; 6 the rate from the asset's `usefulLifeYears`, and the months read as years; 7 `ADDITION_OWNER_START_TO_VERIFY` always open; 8 the 15 % check's building amount read as total − land (`infrastructure/postgres/tax-property-context.ts`); 9 §58T against the total, in the domain and in the displayed deviation; 10 `PURCHASE_PART_TO_VERIFY` informative; 11 the part without `MOVABLE_ASSET_PURCHASE_PART`.


### Decided on the code PR (Entscheidung des Projektinhabers, 2026-12-22)

> Alle drei wie vorgeschlagen:
>
> 1. **Erfassen mit Kaufpreisanteil abgelehnt (`PURCHASE_PART_NOT_RECORDABLE`), eigene Spezifikation vor der Freigabe von Stufe 3:** ja. Die Ablehnung steht hinter der Stufenprüfung, ist heute also nicht erreichbar, und genau so soll es bleiben, bis die Spec sagt, wie der Anteil in einer erfassten Version liegt. Dazu eine Backlog-Zeile und ein Eintrag in `freigabe-afa-erfassung.md` als Voraussetzung von Stufe 3, damit die Lücke beim Freigabeschritt nicht übersehen wird.
>
> 2. **Ohne `economicTransferDate` kein Anteil, wie beim Gebäude-Erwerb:** ja, so lassen. In der Spezifikation den Verweis auf `transferDate` streichen; der Anteil trägt denselben Nicht-berechenbar-Grund wie die Kaufkomponente des Gebäudes, kein eigener.
>
> 3. **`PURCHASE_PART_OWNERS_UNKNOWN` als offener Grund, wenn die Käuferanteile nicht zum erworbenen Anteil aufsummieren:** behalten, offen, nicht informativ. Ein Anteil ohne eindeutige Eigentümer rechnet nicht stillschweigend weiter. In „As implemented“ festhalten, wodurch er verschwindet: die fehlenden Eigentumszeilen zum Erwerb.

Worked in: 1 in "As implemented" 9, backlog VC-X-119 and the stage-3 checklist of `freigabe-afa-erfassung.md`; 2 in rule 3 and "As implemented" 10 (a); 3 in "As implemented" 10 (b).

### Amendment of 2026-12-27: incidental costs per kind, and the confirmation per Acquisition (VC-X-147, G4, decided; migration: the next free number at implementation)

**Status:** **implemented** (VC-X-147, migration **0092**; "As implemented (VC-X-147)" at the end of this section). Decided (Entscheidung des Projektinhabers, 2026-12-27, Abend; "Decided" below): questions 1–5 as proposed. The start go for the code PR is given and takes effect after the merge of this spec and after the code PRs of G1 and G7 (order: G1, then G7, then G4). Productive AfA recording stays **disabled**, **stage 3 stays locked**, and AfA stages 2 and 3 stay locked (the owner, 2026-12-27). Recording a run with a purchase part stays refused (`PURCHASE_PART_NOT_RECORDABLE`, VC-X-119). No cockpit code: AfA UI code needs the owner's go of its own, so this is API and backend only.

**What it amends:**
- **Rule 2 and rule 3 (basis).** Today every cost in the basis is spread over land, building and the movable parts by the price quota. Each Acquisition cost now says whether it is **shared** (spread as today) or **directly attributed** to land and building, which never reaches a movable part.
- **Rule 6 (`PURCHASE_PART_TO_VERIFY`).** It ends **per Acquisition** by a recorded confirmation of the user, instead of standing until an advisor's answer that has now been given (G4).
- **`DE_AFA_MOVABLE_LINEAR@1`:** its `purchasePart` parameter gains the cost rule (open question 4).

**Unchanged guarantees:**
- **Figures:** every figure of an Acquisition **without** movable parts, byte for byte. With no movable part, shared and direct costs both land wholly on land and building, so `buildingAcquisitionCost` gives the same number.
- **Default:** every existing cost classification reads as `SHARED`, which is today's rule, so every existing purchase part keeps its basis.
- **Rule 4 (remaining useful life):** an own statement in months with evidence (decided question 2 of 2026-12-22; G4b confirms it as a method).
- **Rule 3's start month:** the month of `economicTransferDate` (G4c confirms it).
- **Other guarantees:** §58T's comparison; the stages (`DE_RECORDING_STAGES@2`); Realm isolation; `ui-guide.md` untouched.

#### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-27 (Ergänzung): Fachbestätigung zur Steuerrecherche vom 27.12.2026:

> 7. G4, Spec §59J: Nebenkosten je Kostenart „gemeinsam“ oder „direkt zugeordnet“; nur gemeinsame nach der Quote auf den beweglichen Anteil; PURCHASE_PART_TO_VERIFY je Erwerb durch Bestätigung des Nutzers erledigt. Nach 5 und 6.

#### The legal basis (confirmed)

Tax research of 2026-12-27, S-G4 (`docs/germany/steuerrecherche-2026-12-27.md`). The tax advisor confirmed it orally to the document with checksum `e2fa3171…a32e95`, according to the project owner on 2026-12-27, without deviation (`beratungsfragen.md` §12).
- **G4a, Einzelfall:** directly attributable incidental costs follow their own asset; only genuinely shared costs are split, and the price quota is plausible for them. Financing costs are set aside beforehand.
  - Example (invented): 20,000 € of costs, of which 12,000 € concern only land and building and 8,000 € are shared, on a kitchen part of 6,000 € of 200,000 €. The kitchen bears 240 € (not 600 €), and land and building bear 194,000 + 12,000 + 7,760 = 213,760 €.
- **G4b, trifft zu:** a documented own estimate in months as the method; 54 months is an individual case.
- **G4c, trifft zu:** the start in the month of acquisition (§ 7 Abs. 1 Satz 4 EStG).
- **Consequence named by the research:** `PURCHASE_PART_TO_VERIFY` ends only after the price assignment, the cost split and the remaining life have been checked per Acquisition. The confirmed state carries into the following years, and a change re-opens the dependent years.

#### As the code stands (main 1d600ba; paths relative to `services/de-backend/src/`)

- **The basis formulas:** `domains/acquisition/building-cost.ts` (`buildingAcquisitionCost`). The building basis is (price + Σ costs in the basis) × `buildingAmount` / `totalAllocableAmount`, rounded half-up once. `domains/depreciation/purchase-part.ts` computes the part's basis the same way with the part's `amount`. A cost is in the basis by its classification's parts and their purposes (`treatCost`, `basisPurposes`). Financing costs are already outside twice: as the category `FINANCING_RELATED` (`excludedCostCategories`) and as the purpose `FINANCING` (only `OWNERSHIP_TRANSFER` is a `basisPurposes` entry).
- **The cost categories:** `domains/acquisition/cost.ts`, `COST_CATEGORIES`: `REAL_ESTATE_TRANSFER_TAX`, `NOTARY`, `LAND_REGISTRY`, `BROKER`, `FINANCING_RELATED`, `OTHER`. A cost's classification (§27.2, `cost-classification.ts`) is superseded, never edited, and carries parts with purposes and a review state.
- **The flag:** `PURCHASE_PART_TO_VERIFY` (open) stands on every year of a purchase part (`purchase-part.ts`). Nothing ends it.

#### The rule (proposal)

1. **Each cost classification says how the cost relates to movable parts.** The new field is `movablePartShare`:
   - `SHARED`: spread by the price quota over land, building and every movable part, as today.
   - `PROPERTY_ONLY`: attributed directly to land and building, so no movable part bears any of it.

   The field is required on a new classification and is stored and frozen with it (open question 1). Existing classifications read as `SHARED` (no backfill of a value: the column's default, documented). It concerns only the parts in the basis; a part outside the basis (financing, by purpose) is in no basis, as today.
2. **The bases.** For an allocation with total `T`, land `L`, building `B` and movable parts `Kᵢ` (`L + B + ΣKᵢ = T`), shared costs in the basis `S`, property-only costs in the basis `D`, and price `P`:
   - **movable part i:** `(P + S) × Kᵢ / T`, rounded half-up once;
   - **building:** `(P + S) × B / T + D × B / (L + B)`, the exact sum rounded half-up once.

   Without movable parts `L + B = T`, so the building is `(P + S + D) × B / T`, which is today's number byte for byte. The 15 % check (§58B) reads the same building basis and moves with it. Land is never computed (as today).
3. **A cost directly for the movable part** (for example a separate invoice for the kitchen's assessment): open question 2.
4. **The confirmation per Acquisition** (the owner's decision: „je Erwerb durch Bestätigung des Nutzers erledigt“).
   - **Route:** `POST /api/v1/acquisitions/{acquisitionId}/purchase-part-confirmations`, body `{ allocationId, reason? }`.
   - **What it records:** the user confirms, for that Acquisition, the three points G4 names: the price assignment of its movable parts, the cost split of rule 1, and each part's remaining useful life.
   - **Stored:** the allocation id and a **fingerprint** over what was confirmed. That is the allocation's movable parts (asset, amount, months, basis text) and the current classification id and `movablePartShare` of every cost of the Acquisition.
   - **Effect:** while an `ACTIVE` confirmation's fingerprint equals the current one, `PURCHASE_PART_TO_VERIFY` on that Acquisition's parts is informative, for every year (the research: „den bestätigten Stand in den Folgejahren übernehmen“).
   - **Lapse:** a superseded allocation or cost classification changes the fingerprint. The flag is open again and names the reason, `details.confirmation: "CHANGED"` (the research: „bei einer Änderung die abhängigen Jahre erneut prüfen“).
   - **Answers and audit:** `409 NO_MOVABLE_PARTS` without parts; `409 CURRENT_ALLOCATION_CHANGED` when `allocationId` is not the current one. Withdraw as §58E. AuditRecords `PURCHASE_PART_CONFIRMED` and `…_WITHDRAWN`. Idempotency and the Realm as in §58E.
5. **Who may confirm:** any user of the Realm (the owner's decision says „des Nutzers“). There is no advisor role and no review state of its own. This differs from an `ADVISOR_CONFIRMED` allocation (§27.3), which the confirmation neither needs nor changes.
6. **`DE_AFA_MOVABLE_LINEAR@1`:** the parameter `purchasePart` gains `costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED'` and `toVerify: 'CONFIRMED_PER_ACQUISITION'`, in place or as a new version (open question 4).
7. **The other flags** of §59J are unchanged: `PURCHASE_PART_LIFE_EXCEEDS_ASSET`, `PURCHASE_PART_ASSET_VOID`, `PURCHASE_PART_OWNERS_UNKNOWN`, and `ADDITION_OWNER_START_TO_VERIFY` informative with a part. A confirmation never clears an open flag other than `PURCHASE_PART_TO_VERIFY`.

#### Edge cases (proposal)

1. **G4a's second case to the cent:** price 200,000.00, a kitchen part of 6,000.00, costs of 12,000.00 `PROPERTY_ONLY` and 8,000.00 `SHARED`. The part's basis is 6,240.00. Land and building together are 213,760.00, and the building's share follows `B`. The AfA from July to December over 54 months is 693.33.
2. **All costs `SHARED`:** the part is 6,600.00 and the AfA 733.33, as the rule computes today.
3. **No movable part:** the building basis is byte for byte today's, whatever `movablePartShare` says.
4. **A cost split into parts by purpose** (some in the basis, some not): `movablePartShare` applies to its parts in the basis only.
5. **A confirmation, then a superseded allocation with another amount:** the flag is open again (`CHANGED`). A new confirmation is needed.
6. **A confirmation, then a cost classification superseded with the same `movablePartShare`:** the classification id is in the fingerprint, so the flag is open again, as every change re-opens (open question 3).
7. **Two Acquisitions with parts on one asset** (§59J edge case 3): each is confirmed on its own.
8. **A withdrawn confirmation:** the flag is open again.

#### Effect on existing clients and tests

- **Body:** additive. The cost classification gains a required field for new writes (open question 1). Today no client writes a cost classification: the cockpit calls `POST …/costs/{costId}/classifications` nowhere (its cost form sends category, amount, date, counterparty, sources and notes), and the Erwerbe area does not show a cost's classification (`acquisition.md`, VC-X-128, deviation h). So only API callers and tests send the field, and the cockpit needs no change. Showing or entering the classification in the cockpit is a later decision of its own (with a `ui-guide.md` go).
- **New route and answers:** the confirmation route, its two error codes, the inventory and `architecture.test.ts`.
- **Tests:** no figure of an existing test moves (all `SHARED`). ACC8 is checked in the code PR.

#### Tests the implementation needs

- **Domain:** the bases of rule 2 with edge cases 1–4, to the cent and with the sum against the price plus costs.
- **The purchase part:** edge cases 1 and 2 through the schedule.
- **The confirmation:**
  - the fingerprint is stable over order, and moves for every input of rule 4;
  - the flag is informative while it matches, open on `CHANGED`, open after a withdrawal (edge cases 5, 6 and 8);
  - per Acquisition (edge case 7).
- **Schema, past the repository:** the new column, its default and CHECK; the confirmation table's insert and frozen guards, with counter-checks; `down` and `up`.
- **API:** the body field, the confirmation route's answers, `404` in another Realm.
- **`frozen-rules.test.ts`:** the pin with a comment and a counter-check (or the new version's pin).

#### Mutations (each alone must turn a test red)

1. `PROPERTY_ONLY` costs spread onto the part.
2. `PROPERTY_ONLY` costs spread by `B / T` instead of `B / (L + B)`.
3. The building basis changed for an allocation without parts.
4. The confirmation not in the flag's level (always open).
5. The fingerprint without the cost classifications.
6. A confirmation of another Acquisition clearing the flag.
7. A withdrawn confirmation still counted.

#### Migration

The next free number at implementation:
- `acquisition_cost_classification.movable_part_share text NOT NULL DEFAULT 'SHARED' CHECK (IN ('SHARED','PROPERTY_ONLY'))`, frozen with the classification;
- the table `acquisition_purchase_part_confirmation` (Realm-scoped; composite keys to the Acquisition and the allocation; `fingerprint`; `status` `ACTIVE`/`WITHDRAWN`; insert and frozen guards as §58E's);
- `down` refuses while a classification is `PROPERTY_ONLY` or a confirmation exists.

#### Release note

„Erwerbsnebenkosten lassen sich je Kosten als „gemeinsam“ (auf Boden, Gebäude und bewegliche Anteile nach Kaufpreisquote) oder „direkt zugeordnet“ (nur Boden und Gebäude) einordnen. Der offene Punkt „Kaufpreisanteil zu prüfen“ endet je Erwerb mit einer Bestätigung und öffnet sich wieder, wenn sich Aufteilung oder Kosten ändern.“

#### Open questions (for the owner)

1. **Where „je Kostenart“ is set, and its default.**
   - **Proposal:** on each cost's classification (§27.2), required for new classifications, read as `SHARED` for existing ones. A cost is classified per Acquisition anyway, and two Acquisitions can differ (G4a: Grunderwerbsteuer is direct only where the kitchen was taken out of its base).
   - **Alternative (a):** a fixed rule per category, for example `REAL_ESTATE_TRANSFER_TAX` property-only and the rest shared, with no input. Simpler, but wrong where the facts differ.
   - **Alternative (b):** optional with `SHARED` as default. Nobody is asked for the kind, and a property-only cost entered without it would be spread onto the part unnoticed. (No client needs a change either way: today only the API writes a classification.)
2. **A cost directly for a movable part.**
   - **Proposal:** not in this step. The decision names two values, and such a cost is rare; a third value `MOVABLE_PART_ONLY` with an asset reference would follow with its own spec.
   - **Alternative:** a third value now, naming the asset (`depreciationAssetId` of a part of the same allocation).
3. **What a change re-opens.**
   - **Proposal:** every change of an input (rule 4's fingerprint, edge case 6). It is simple and cautious.
   - **Alternative:** only changes of amounts or `movablePartShare` (a fingerprint over values, not ids). Fewer re-confirmations, but a re-classification with other purposes would slip through unless the purposes are in it too.
4. **`DE_AFA_MOVABLE_LINEAR@1` in place or a new version.**
   - **Proposal:** in place, with the pin moved explicitly and the hash before in the comment, as VC-X-114 did. The AfA freeze point (the first productive enablement of recording) has not been reached, and no year has been recorded.
   - **Alternative:** `@2` from a date, with `@1` keeping all costs shared. Only useful if a recorded version existed, and none can (recording disabled; `PURCHASE_PART_NOT_RECORDABLE`).
5. **The confirmation's place in the cockpit.**
   - **Proposal:** none now. AfA UI code needs the owner's go, and the route is reachable by the API only, as other AfA commands are today.
   - **Alternative:** a button in the Erwerbe area. That is AfA UI code and needs the owner's go and a ui-guide line.

#### Decided (Entscheidung des Projektinhabers, 2026-12-27, Abend)

The owner's words (verbatim):

„== 3. #650, G4-Spec (VC-X-147): Merge frei ==
1 bis 5 wie vorgeschlagen: je Kostenposition, Pflicht bei neuen, bestehende „gemeinsam“; kein dritter Wert; jede Eingabeänderung öffnet wieder; DE_AFA_MOVABLE_LINEAR@1 in place mit ausdrücklich bewegter Prüfsumme; kein Knopf im Cockpit.“

„== Start-Gos für die Code-PRs, je nach Merge der Spec ==
G1 (VC-X-146), dann G7 (VC-X-24 Teil 2), dann G4 (VC-X-147). G1 und G7 vor dem Go-live. Der erste PR zu B7 hat sein Go und läuft dazwischen, wie es passt.“

Per question, each **as proposed:** 1. `movablePartShare` on each cost's classification, required for new ones, existing ones read as `SHARED`; 2. no third value; 3. every change of an input re-opens the confirmation; 4. `DE_AFA_MOVABLE_LINEAR@1` in place, the pin moved explicitly with the hash before in the comment; 5. no button in the cockpit (the route is reachable by the API only).

#### As implemented (VC-X-147)

Paths relative to `services/de-backend/src/`. Productive AfA recording stays **disabled**, stages 2 and 3 stay locked, `PURCHASE_PART_NOT_RECORDABLE` stands; no switch moved and no cockpit code changed (`ui-guide.md` untouched).

1. **Rule 1:** `movablePartShare` (`SHARED` | `PROPERTY_ONLY`) is a required field of `POST /api/v1/acquisitions/{acquisitionId}/costs/{costId}/classifications` and in its DTO (`api/acquisition-cost-classifications.ts`); stored as `acquisition_cost_classification.movable_part_share` (migration 0092, `NOT NULL DEFAULT 'SHARED'`, named CHECK), frozen by 0054's guard, which compares the whole row. Existing rows read `SHARED` by the default; the repository also reads a snapshot without the field as `SHARED`. The classification's fingerprint (idempotency, `cost-classification.ts`) includes it.
2. **Rule 2:** `domains/acquisition/building-cost.ts`, `buildingAcquisitionCost`: with `landAmount` on the allocation the building is `(P + S) × B / T + D × B / (L + B)`, the exact fraction rounded half-up once; the part (`target: 'MOVABLE_PART'`, called by `domains/depreciation/purchase-part.ts`) is `(P + S) × Kᵢ / T`. Without parts, or without `landAmount`, the formula of before (`(P + S + D) × B / T`). The cost lines of the part list only `SHARED` costs in the basis.
3. **Rule 4:** `POST /api/v1/acquisitions/{acquisitionId}/purchase-part-confirmations` (`{ allocationId, reason? }`, `Idempotency-Key`; `201` with `ETag` and `Location`, `200` for the no-op when an `ACTIVE` confirmation already has the current fingerprint), `GET` of the same path (`{ items }`, newest first), `POST …/{confirmationId}/withdraw` (`If-Match`, `{ reason }`; a second withdrawal answers the withdrawn one). Answers `409 CURRENT_ALLOCATION_CHANGED` (with `currentAllocationId`), `409 NO_MOVABLE_PARTS`, `404` for an Acquisition or confirmation of another Realm. Table `acquisition_purchase_part_confirmation` (migration 0092); repository `infrastructure/postgres/purchase-part-confirmation-repository.ts`; the fingerprint text `domains/acquisition/purchase-part-confirmation.ts` (`purchasePartConfirmationText`, SHA-256 over its canonical JSON).
4. **The flag:** the schedule source passes, per Acquisition with parts, the current fingerprint and its `ACTIVE` confirmations (`infrastructure/postgres/depreciation-schedule-source.ts`); `PURCHASE_PART_TO_VERIFY` carries `details.confirmation: "CONFIRMED"` with `confirmationId` (level informative, `schedule-review.ts` `LEVEL_BY_DETAILS`) or `"CHANGED"` (open); without any `ACTIVE` confirmation no `confirmation` key, open as before.
5. **Rule 6:** `DE_AFA_MOVABLE_LINEAR@1` in place: `purchasePart.costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED'`, `purchasePart.toVerify: 'CONFIRMED_PER_ACQUISITION'`, the source note extended. Pin in `infrastructure/hashing/frozen-rules.test.ts` moved `147f9dc5e35ede88bda82fdd61de3b602ad0c063402ae87bc85d290fb77b2e7a` → `3ac0a376a709185c2396b72032a824132f662f95101d58cdfb03e228b308b1f5`, with the hash before in the comment and a counter-check recomputing it.
6. **Migration 0092** (`0092_purchase_part_confirmation`): the column; the table with composite keys to `acquisition (id, mre_realm_id)` and `land_building_allocation (id, acquisition_id)`, `fingerprint` `^[0-9a-f]{64}$`, a partial unique index on `(acquisition_id, fingerprint)` for `ACTIVE`; an insert trigger (locks the Acquisition; only the current allocation with at least one part; only `ACTIVE` with version 1) and the frozen trigger of 0060 (`tax_statement_frozen()`: only `ACTIVE` → `WITHDRAWN` with its three fields and version + 1, never deleted). `down` refuses while a confirmation exists or a classification is `PROPERTY_ONLY`.
7. **Tests:** `domains/acquisition/building-cost.test.ts` (edge cases 1–4 to the cent, the sum against price plus costs, the bounds with an unclassified cost), `domains/depreciation/schedule-purchase-part-confirmation.test.ts` (edge cases 1, 2, 5–8 through the schedule; the fingerprint stable over order and moving for every input), `infrastructure/postgres/purchase-part-confirmation.test.ts` (column, default, CHECK and freeze; the repository's answers, no-op, key, audit, withdrawal, list, Realm; the source; the insert and frozen guards with counter-checks; `down` refusing, `down` and `up`), `api/purchase-part-confirmations.test.ts`, `api/acquisition-cost-classifications.test.ts` (the field required, a third value refused), `frozen-rules.test.ts`, and the lists of new routes (`architecture.test.ts`, `body-fields.test.ts`, `query-parameters.test.ts`, `error-answers-unchanged.test.ts`, `express-behaviour-unchanged.test.ts`, `phase-2-acceptance.e2e.test.ts` Realm B). Each of the seven mutations above, applied alone, turned a test red.

**Deviations and readings:**
- a. **The audit action of a withdrawal** is `PURCHASE_PART_WITHDRAWN` (the spec writes `…_WITHDRAWN`); entity type `AcquisitionPurchasePartConfirmation`.
- b. **A `GET` of the confirmations** of an Acquisition was added (rule 4 names only the `POST`; without it a client cannot learn a `confirmationId` to withdraw after losing the answer). There is no `GET` of one confirmation, so `Location` names the list, as for a cost's classifications.
- c. **"Every cost of the Acquisition"** in the fingerprint reads as every `ACTIVE` cost (sorted by id): a voided cost is in no basis. A cost without a classification enters with `null` for both.
- d. **Several `ACTIVE` confirmations** may stand for one Acquisition, one per fingerprint; the flag is informative when any of them matches. A changed input does not withdraw the old one.
- e. **The unclassified bounds** (§59D): an unclassified cost counts as `PROPERTY_ONLY` for the building's upper bound and as `SHARED` for a part's, so each upper bound is the largest the cost can make it.
- f. **`CURRENT_ALLOCATION_CHANGED`** has an error of its own (`PurchasePartAllocationChangedError`) so the answer names `allocationId` and the current one.
- g. **The error-answers record** of VC-X-65 (`error-answers-golden/before-vc-x-65.json`) was written again for the classification route only: its walk now ends with `400 movablePartShare REQUIRED`; the other routes are unchanged. `schema-fields-before-vc-x-66.json` and `express-behaviour-golden/before-vc-x-66.json` likewise for that route only. The `/tax-rules` answer of `query-parameters-golden/before-vc-x-61.json` carries the rule changed in place (its only change).

---

# 60. Recorded Depreciation Schedule Versions (VC-8-04, implemented: migration 0052; recording disabled by default)

**Status:** implemented (VC-8-04, migration **0052**; "As implemented (VC-8-04)" below), **with the recording switch off**: the record command ships disabled behind `DEPRECIATION_RECORDING_ENABLED` (unset = `false`) until the tax advisor's answers are worked in and the owner documents the decision to start recording (owner's decision of 2026-10-31, second set; its mechanics decided on 2026-10-31, third set: open questions 9–11; "The recording switch" below). No productive version is recorded before that.

Decision P8-D10 of `docs/development/phase-8-plan.md`, as decided on 2026-10-30 (option 3: **computed on read, recorded as versions**; `DEPRECIATION_SCHEDULE_NOT_RECORDED` and `DEPRECIATION_CHANGED_SINCE_RECORDED` both **open**, so a year is final only once its AfA is recorded), with P8-D11 and P8-D14 (AGENTS.md §17, §18, §22, §28; ADR-022, ADR-041; `docs/germany/depreciation.md` v0.2 §8: "jede AfA-Zeile referenziert die angewandte AfA-Regelversion"; domain-model §50–§51; data-model §39–§40). The schedule stays what §59A and §59B derive on every read: the truth of today. A **recorded version** is a person's statement "this is the AfA of these years, derived from these inputs under these rules", kept for good. It stores the **inputs** of the derivation and its **output**, so it can be recomputed and compared, and it never changes. The tax-year view (VC-8-05, §58C) reads whether each year's AfA is recorded and unchanged; that is the last condition of a final year (P8-D12).

The section replaces the placeholder `POST …/recalculate`, which §59 already withdrew: nothing is recalculated into a store. A version is recorded by a person, and the derived schedule is never replaced by it.

### Routes

```text
POST /api/v1/depreciation-assets/{assetId}/schedule-versions                  (VC-8-04, §60)
GET  /api/v1/depreciation-assets/{assetId}/schedule-versions                  (VC-8-04, §60; ?status=)
GET  /api/v1/depreciation-assets/{assetId}/schedule-versions/{versionId}      (VC-8-04, §60)
GET  /api/v1/depreciation-assets/{assetId}/schedule                           (§59A; gains the fingerprints and the recording state, below)
```

- **Domain owner:** Depreciation (P8-D11). A version is the Depreciation domain's own record (data-model §39), not an `InvestmentMetricSnapshot` (ADR-040, Phase 9; P8-D10). **Authorization:** the caller's Realm, as every DE route; any user of the Realm may record (as §57's confirm: there is no advisor role in the MVP, and the actor is recorded). Unknown, foreign or malformed ids are answered as §30.1 (`404` / `400`).
- **No cash, no MRE, no classification written** (P8-D14, AGENTS.md §7, §17): a record writes only its own tables and the AuditRecords. It does not write the asset, the Acquisition, a classification or anything Taxation owns.

### What a recorded version is: one asset, every year up to `throughYear`

- **The unit is the asset** (a building or a separate asset, §59, §59B), and a version covers **every year of the asset's schedule from its first year up to `throughYear`**, all owners and `NOT_OWNED` included. Its `fromYear` is the schedule's first year (§59A's default `from`: the earliest start year of the listed components); `throughYear` is chosen by the person.
- **Why the asset, and why the whole run of years** (rather than one version per asset and year):
  - **A year depends on every year before it.** The amount of year Y is `round(C(Y)) − round(C(Y − 1))` (§59A's cumulative rounding), and the residual value and the pooled end (§59B) carry the earlier years. A version of 2027 alone could not be recomputed or compared without the inputs of 2026; one version holding both is one derivation, from one snapshot.
  - **No mix of states.** Versions per year could record 2026 under one allocation and 2027 under a superseding one, a pair no single derivation produces. A whole-run version is one consistent state; a later version replaces it as a whole.
  - **The inputs are stored once.** The components, the owner parts and the rule references are the same for every year; per-year versions would repeat them.
  - **The view needs per year and per owner** (P8-D12: final per PropertyReference and year, at both levels). A version stores its output per year, component and owner part, so the view finds each year and each owner's figure in it without recomputing anything. A year is recorded for an asset when its current version covers it (`fromYear ≤ year ≤ throughYear`).
  - **Per asset, not per PropertyReference**, because the asset is the unit the schedule and its inputs have (§59A), and a separate asset can be recorded without touching the building. The view combines the assets of a PropertyReference (below).
- **Append-only:** a version is never changed or deleted. A newer version of the same asset **supersedes** it: its `status` moves from `CURRENT` to `SUPERSEDED`, its successor named, and that is the only change a version row ever takes. Both stay readable for good (domain-model §51, data-model §64 and §66).
- **Coverage never shrinks:** a new version's `throughYear` is at least the current version's (`THROUGH_YEAR_BEFORE_CURRENT`, below). A recorded year can be recorded again, never unrecorded.
- **What it is not:** a version does not feed a figure. The schedule and the view derive the AfA from today's inputs; the version is compared with them (below). A version never becomes the AfA of the view in place of the derivation (P8-D10, option 2 rejected).

### What a version stores (as rows; AGENTS.md §28, no blob)

The derivation is split into two pure stages in `domains/depreciation/schedule.ts` (VC-8-02 and VC-8-03 build one function; VC-8-04 separates it without changing a figure):

1. **`resolveScheduleInputs(snapshot, registry)`** turns the snapshot read of §59A and §59B (the asset, the Acquisitions with their costs and allocation, the Ownerships, the capitalised items with their parts, the links of separate assets) into the **derivation inputs**: the asset's facts, each component with its basis inputs, basis, start and rate source, each owner part with its basis, first month, still-held fractions and end, and the rule version of each year with its rule-version hash.
2. **`computeSchedule(inputs, registry)`** computes from them the months, the amounts, the cumulative AfA, the residual values and the flags (§59A's arithmetic, §59B's pooled end).

The schedule read is `computeSchedule(resolveScheduleInputs(snapshot))`, as before. A version stores the output of stage 1 (the **inputs**) and of stage 2 (the **output**) for `fromYear … throughYear`:

- **The header:** `versionId`, `versionNumber` (1, 2, … per asset), `status`, `supersedesVersionId`, `supersededByVersionId`, `supersededAt`, `fromYear`, `throughYear`, `reason`, `recordedAt`, `recordedBy`, `computedOn` (today in Europe/Berlin when recorded; the figures do not depend on it), `calculationVersion` (below), `inputFingerprint`, `outputFingerprint`.
- **The asset's facts:** `assetType`, `depreciationMethod`, `buildingCompletionYear` (building) or `description`, `usefulLifeYears`, `acquiredOn` (separate asset), the asset's `reviewState`, and the asset's row `version` at the time (for traceability; not part of the fingerprint).
- **The rule versions** (one row each): `ruleCode`, `version`, `ruleVersionHash` (below), and the first and last year the version computed. The start check resolves them (below).
- **The components** (one row each, `componentId` as §59A and §59B):
  - common: `kind` (`ACQUISITION`, `CAPITALIZED_ITEM`), its position, `basis`, the start (`date`, `dateSource`, `method`, first `month`), the rate source (`BAND`, `SHORTER_USEFUL_LIFE` with `usefulLifeYears`, `USEFUL_LIFE` on a separate asset);
  - a purchase (P8-D2 (1)): `acquisitionId`, `purchasePrice`, the counted cost ids and their total, the excluded cost ids and their total, `allocationId`, the allocation's `reviewState`, `totalAllocableAmount`, `buildingAmount`, the transfer date and its source, and the shorter-life entry used (`usefulLifeYears`, its review state) if any;
  - a capitalised item (P8-D2 (2)): `sourceType`, `sourceId`, `sourcePosition`, `classificationId` and its `reviewState`, `taxCategory`, the item's `date`, `dateSource` and `taxYear`, `lineAmount` (the basis, signed), `anschaffungsnaheAcquisitionId`.
- **The owner parts** (one row per component and part): the part key (`OWNER:{partyId}` or `NOT_OWNED`), `ownerPartyId`, the `ownershipIds`, the share and the weight (exact fractions), the part's `basis`, its first month, its rate source, the tenure's start, `lastDay` and `lastDaySource`; and **the still-held fractions** as rows of their own, one per month in which the running fraction changes (§59A: the running minimum).
- **The output:**
  - one row per **year** (`year`, `amount`, `residualValue`, the year's `inputFingerprint` and `outputFingerprint`);
  - one **entry** per year, component and owner part (data-model §40: `months`, `fraction`, `amount`, `cumulative`, `residualValue`). The owners' and `NOT_OWNED`'s year totals are their entries summed (summed, never distributed, as P8-D8);
  - the **flags** the derivation raised, one row per year, code, component and part (the code and its level only; the details are re-derived on read). Recording does not clear a flag (below).

**What is deliberately not stored:** the raw rows of other domains (the Acquisition, its costs, the Ownerships, the splits). The version names them by id and stores the values the derivation used, which is what it needs to be recomputed and compared. A later change to such a row does not change the version; it changes the current derivation, and the comparison shows it.

### Reproducible: recomputed from its own inputs (P8-D10; AGENTS.md §17, §18)

- **The check:** `computeSchedule(storedInputs, registry)`, with the stored rule versions, must give the stored entries **exactly** (every year, component and part, to the cent), and each stored `ruleVersionHash` must equal the registry's hash of that rule version.
- **`ruleVersionHash`** (review on #180: it covers exactly what the freeze covers): SHA-256 (hex) of the canonical JSON (below) of the rule version's `{ ruleCode, version, title, legalBasis, effectiveFrom, parameters, source }`, i.e. every field of the registry's rule version (§58) except two:
  - `effectiveTo` is **left out**: it is the one field a frozen version still takes, set once when a successor starts (below), and setting it must neither stop the start check nor mark a recorded version as not reproducible;
  - `status` is left out: it is derived from today's date (§58), not part of the version.
  So a change of `title`, `legalBasis`, `effectiveFrom`, `parameters` or `source` changes the hash, and the freeze (below) forbids exactly those changes. The name says "rule version", not "parameters", for that reason. `source` is hashed because it is the rule's provenance, exactly what a tax advisor checks later: a recorded version must show which source it relies on, and leaving it out would let a frozen rule silently change its justification; the price (a typo in `source` forces `@2`) is small, since after the freeze `source` changes practically only when the advisor confirms, and then the `verified` values change anyway (review on #180).
- **Hashing behind a port** (review on #180; `src/architecture.test.ts` allows `domains/` and `application/` the package `zod` only, and tests additionally `vitest`, `node:http` and `node:net`, so neither may import `node:crypto`): the Depreciation domain owns the port `Fingerprinter` (`domains/depreciation/fingerprint.ts`: `sha256Hex(text: string): string`, over the UTF-8 bytes of `text`, 64 lower-case hex characters). `canonicalJson`, `ruleVersionHash(ruleVersion, fingerprinter)`, the per-year fingerprints (below) and the reproduction take it as an argument; the domain imports no Node module. The implementation is `infrastructure/hashing/sha256-fingerprinter.ts` (`createHash('sha256')` of `node:crypto`; infrastructure may import any package), handed to the use case through its dependencies in `wiring.ts`, as every other port. The start check (`infrastructure/postgres/tax-rule-check.ts`) uses it directly.
- **`calculationVersion`:** an integer constant of `domains/depreciation/schedule.ts` (`SCHEDULE_CALCULATION_VERSION`, 1 at VC-8-04), raised by any deliberate change of the arithmetic (as data-model §39's `calculationMethodVersion`). A version recorded under another calculation version is compared, never recomputed as if it were current.
- **On read** (the single version, the schedule's `recording` block, the view): the version is recomputed and the result is `reproduction: { reproducible, causes, years }`. When it is not reproducible, the open flag **`RECORDED_VERSION_NOT_REPRODUCIBLE`** (a proposal, open question 7) names the cause (`RULE_HASH_CHANGED`: a stored hash differs from the registry's, **reachable with test registries only**: in production the start check refuses such a hash before any read runs, below; `CALCULATION_VERSION_CHANGED`; `ENTRIES_DIFFER`: same rule and calculation version, other figures, i.e. a defect) and the years and entries that differ. Recomputing is cheap (at most 1,188 months per part, §59A).
- **The guarantee is a test**, not only a flag (Tests, below): for every scenario of the e2e suite, a version recorded and read back from the database recomputes to its own entries.
- **The start check** also refuses a stored `ruleVersionHash` that differs from the registry's (below), so a frozen rule changed in place stops the backend before any read could show a figure under it.

### Changed since recorded: fingerprints, compared per year

- **The year's input fingerprint** `inputFingerprint(Y)`: SHA-256 (hex) of the canonical JSON of the derivation inputs **truncated to the end of `Y`**: the asset's facts that feed a figure, `calculationVersion`, the rule references with their rule-version hashes of the years up to `Y`, every component whose first month is not after December of `Y` with its inputs (above), each owner part with its still-held fractions of the months up to December of `Y`, and its `lastDay` only when it is not after 31 December of `Y`. Year `Y`'s amounts depend only on the months up to December of `Y` (§59A's cumulative rounding, §59B's pool), so a change after `Y` never changes the fingerprint of `Y`: a sale in 2029 does not touch 2026–2028, and a repair capitalised in 2027 does not touch 2026.
- **The version's `inputFingerprint`** is `inputFingerprint(throughYear)`, which covers every input of the recorded run. The record command takes it as the precondition (below).
- **The year's output fingerprint:** SHA-256 of the canonical JSON of the year's entries (`componentId`, part key, `months`, `fraction`, `amount`, `cumulative`, `residualValue`), ordered by `componentId` and part key. The version's `outputFingerprint` covers all its entries.
- **Canonical JSON:** keys sorted, no whitespace, Money as decimal strings with two places (`"600.00"`, never `"600"`), fractions reduced (`"3/5"`), dates as §88, months as `YYYY-MM`, lists in the orders of §59A and §59B, ids lower-case. One function (`canonicalJson`, `domains/depreciation/fingerprint.ts`) serves every hash; the SHA-256 comes through the `Fingerprinter` port (above), never from `node:crypto` in `domains/` or `application/`.
- **What counts as a change** (in the fingerprint, so it flags the years it reaches even when no amount moves):
  - a **capitalised item** added (a source classified `CAPITALIZED`, the anschaffungsnahe case of ACC8), removed (reclassified), its classification superseded (a new `classificationId`), its amount, date or tax year changed, or linked to or freed from a separate asset (§59B);
  - a **cost** of a purchase added, voided or changed, or moved in or out of the excluded categories;
  - an **allocation** superseded (a new `allocationId`, even with the same amounts: the figure now rests on another record), or its amounts changed;
  - an **Ownership** change that changes an owner part: a new owner, a share, a still-held fraction, a tenure's start or end;
  - an **asset amend** that changes a fact feeding a figure: the completion year (the band), a shorter useful life used (its years, its entry), for a separate asset `usefulLifeYears` or `acquiredOn`;
  - a **rule version** change: another version selected for a year, or a rule-version hash that differs; a raised `calculationVersion`.
- **What does not count:** the asset's `notes` and `sourceReferences`, a review state moving between `CONFIRMED` and `ADVISOR_CONFIRMED` (asset, allocation, shorter life, classification between `USER_CONFIRMED` and `ADVISOR_CONFIRMED`), a cost's payment status (`ACQUISITION_COST_UNPAID` is informative, P8-D2), row versions and timestamps, `computedOn`. None of them changes a figure or the record it rests on. A drop to `UNREVIEWED` or `NEEDS_REVIEW` makes a component not computable, which changes the output and is flagged.
- **The comparison of a year `Y`** of an asset with its `CURRENT` version, in the read's snapshot:
  - **`NOT_RECORDED`:** the asset has no `CURRENT` version, or `Y` > its `throughYear`, and some component of the asset is active in `Y` (§59A: from its start year to its last year; a not-computable one until `to`). A year with no active component needs no record and gets no flag (P8-D12: before the first start the AfA is 0.00, without a flag);
  - **`UNCHANGED`:** the version covers `Y`, and both the stored input fingerprint and the stored output fingerprint of `Y` equal the current ones;
  - **`CHANGED_SINCE_RECORDED`:** otherwise. The details name the **causes** (`INPUTS`: the input fingerprints differ; `RULE_VERSION`: a rule reference or rule-version hash of a year up to `Y` differs; `CALCULATION`: inputs equal, output differs, i.e. `RECORDED_VERSION_NOT_REPRODUCIBLE` as well), whether an **amount** moved (`amountChanged`), the recorded and the derived amount of the year (the derived one `null` when the year is now not computable), each owner's and `NOT_OWNED`'s recorded and derived amount, and the **components** that differ, each with `change` `ADDED`, `REMOVED`, `INPUTS_CHANGED` or `AMOUNT_CHANGED` (from comparing the stored component rows with today's inputs, which is only done when the fingerprints differ).
- **Cheap:** the schedule is derived anyway for the read; the comparison adds the `CURRENT` version's header and year rows (one indexed read each) and up to 101 SHA-256 hashes of a few kilobytes. The stored component, part and entry rows are read only for a year that differs or for the single version's read.

### Flags

| Code | Where | Level |
|---|---|---|
| `DEPRECIATION_SCHEDULE_NOT_RECORDED` | the schedule's year (§59A); the view's year per asset (VC-8-05) | open |
| `DEPRECIATION_CHANGED_SINCE_RECORDED` | the schedule's year; the view's year per asset | open |
| `RECORDED_VERSION_NOT_REPRODUCIBLE` (proposal, open question 7) | the version's `reproduction`; the schedule's year and the view's year it reaches | open |

- **Names:** P8-D10 and backlog VC-8-04 name the first flag `DEPRECIATION_SCHEDULE_NOT_RECORDED`; the name is kept. The first two flags are P8-D10's (decided); the third is new in this spec and a **proposal** (open question 7).
- **Details:** `DEPRECIATION_SCHEDULE_NOT_RECORDED`: `{ assetId, assetType, currentVersionId, currentThroughYear }` (both `null` without a version). `DEPRECIATION_CHANGED_SINCE_RECORDED`: `{ assetId, versionId, versionNumber, year, recorded, derived, amountChanged, causes, owners: [{ partKey, ownerPartyId, recorded, derived }], components: [{ componentId, change, recorded, derived }] }`. `RECORDED_VERSION_NOT_REPRODUCIBLE`: `{ assetId, versionId, causes, years }`.
- **At the owner level** (`?ownerPartyId=`): `NOT_RECORDED` as at the property level (the version is the asset's); `CHANGED_SINCE_RECORDED` only when the owner's own parts differ (their entries, or an input of a component in which they have a part), with that owner's figures in `details`.
- **Recording clears neither its own nor any other flag.** The other open flags of a computed figure (`DISPOSAL_YEAR_TO_VERIFY`, `SUBSEQUENT_COST_START_TO_VERIFY`, `SUBSEQUENT_COST_END_TO_VERIFY`, `HISTORICAL_RULE_TO_VERIFY`, `OWNER_WITHOUT_ACQUISITION`, …) stay open after recording, so such a year is still not final (proposal; open question 1). The version stores which flags stood when it was recorded.

### `POST /api/v1/depreciation-assets/{assetId}/schedule-versions`

`201` with the version, `ETag: "<row version>"` and `Location: /api/v1/depreciation-assets/{assetId}/schedule-versions/{versionId}`. `Idempotency-Key` (scope `depreciation-schedule-version.record`, §15).

```json
{
  "throughYear": 2027,
  "reason": "AfA laut Einkommensteuererklärung 2027 (synthetisch)",
  "expectedInputFingerprint": "15a8ea19273c3066d33130766b421a72c479b167e78cff49d8c5934c973fa7c9",
  "acceptChangedYears": []
}
```

- **Body** (strict; unknown keys are `400`):
  - `throughYear` (integer, required): 2000–2100 (`INVALID_FORMAT`, `OUT_OF_RANGE`), and **not after today's year** in Europe/Berlin (`OUT_OF_RANGE`, `details.max`): a future year has no figures anyone files. The current year may be recorded (e.g. for a prepayment), and is compared like any other;
  - `reason` (required, trimmed, 1–500): why it is recorded, e.g. the return it went into (P8-D10);
  - `expectedInputFingerprint` (required, 64 lower-case hex characters, `INVALID_FORMAT`): `years[].inputFingerprint` of `throughYear` from the schedule read the person saw (below). It is the precondition, as `If-Match` is for a version (§16): the person records the figures they saw, or nothing;
  - `acceptChangedYears` (optional, default `[]`, distinct integers, at most 101, `DUPLICATE`, `OUT_OF_RANGE`): the years of the current version whose figures the new version changes (below).
- **No `If-Match`:** a version is created, not changed; the asset's `ETag` does not cover the inputs that live in other domains (an allocation, a classification), and the fingerprint does.
- **Order of checks** (while the recording switch is off, `409 RECORDING_NOT_ENABLED` comes between steps 1 and 2: "The recording switch" below, decided 2026-10-31, third set):
  1. `400`, all field errors at once;
  2. the asset: unknown or of another Realm → `404` (`DepreciationAssetNotFoundError`);
  3. `VOID` → `409 CONFLICT` with `reason = "ASSET_NOT_ACTIVE"` (§59's answer);
  4. **the schedule of `fromYear … throughYear`, derived in the command's own snapshot** (below; §60A adds the release stage as the next check, decided by the owner on 2026-11-02, not implemented): the asset's reasons (`ASSET_NOT_CONFIRMED`, `COMPLETION_YEAR_MISSING`, `NO_CAPITALIZED_ITEMS`), or any year of the run whose `status` is not `AVAILABLE` (a not-computable component active in it: `ACQUISITION_NOT_CONFIRMED`, `NO_ALLOCATION`, `ALLOCATION_NOT_CONFIRMED`, `NO_BUILDING`, `USEFUL_LIFE_NOT_CONFIRMED`, `NO_APPLICABLE_RULE`, `BUYER_ALREADY_OWNER`, `ITEM_CLASSIFICATION_NEEDS_REVIEW`, `LINKED_ITEM_NOT_CAPITALIZED`) → `409 CONFLICT` with `reason = "SCHEDULE_NOT_COMPLETE"` and `details: { assetId, reasons, years: [{ year, status, components: [{ componentId, reasons }] }], components: [{ componentId, reasons }] }`. The top-level `components` names a not-computable component without a start (`TRANSFER_DATE_MISSING`): whether it started by `throughYear` is unknown, so it refuses the record even when every year of the run has a figure (it is never stored, "As implemented (VC-8-04)" 3; VC-X-35 finding); empty otherwise. A version records figures; a year without one cannot be recorded, and stays `NOT_RECORDED` and open (the reason is open anyway). An earlier `throughYear` can still be recorded when only later years are incomplete;
  5. no component active in any year up to `throughYear` → `409 CONFLICT` with `reason = "NOTHING_TO_RECORD"` and `details: { assetId, throughYear, firstYear }` (`firstYear` `null` without a component);
  6. a `CURRENT` version with a later `throughYear` → `409 CONFLICT` with `reason = "THROUGH_YEAR_BEFORE_CURRENT"` and `details: { assetId, currentVersionId, currentThroughYear }`;
  7. `inputFingerprint(throughYear)` of the snapshot ≠ `expectedInputFingerprint` → **`412 SCHEDULE_CHANGED`** with `details: { assetId, throughYear, expectedInputFingerprint, currentInputFingerprint }`. Nothing is written; the person reads the schedule again;
  8. **the no-op:** a `CURRENT` version with the same `throughYear` whose every year is `UNCHANGED` → `200` with that version, no new version, no AuditRecord, whatever `reason` says (as §59's no-ops). So a retry without a key, or two people recording the same thing, records it once;
  9. **the years it would change:** the years of the `CURRENT` version that compare `CHANGED_SINCE_RECORDED` must equal `acceptChangedYears` exactly; otherwise `409 CONFLICT` with `reason = "RECORDED_YEARS_WOULD_CHANGE"` and `details: { assetId, currentVersionId, changedYears: [{ year, recorded, derived, causes }], acceptChangedYears }`. A recorded year may have been filed; a new version never moves its figure without the person naming it. A year named that does not change is refused too, so the list says exactly what happened.
- **Success:** `201` with the version (`status` `CURRENT`, `versionNumber` the previous + 1, or 1). The previous `CURRENT` version, if any, becomes `SUPERSEDED` by it in the same transaction. AuditRecords below. The command response carries the stored version only: `reproduction` and `comparison` are a read's (as §59's `rate: null` on a command), so they are `null`.
- **Idempotency (§15):** the fingerprint is the normalized body. A replay answers with the recorded result (`201` or the no-op's `200`), its `ETag` and `Idempotent-Replayed: true`; the same key with another payload is `409 CONFLICT`.

### Reads

- **`GET …/schedule-versions[?status=]`:** `{ items }`, each a version's header, its rule versions and its year rows (`year`, `amount`, `residualValue`), without components, parts and entries, newest first (`versionNumber` descending). `status` filters by a comma-separated list of `CURRENT`, `SUPERSEDED` (a bad value at `status`; an unknown parameter named by itself, §58W, VC-X-61; until VC-X-61 it also read `field: "status"`). Unpaged: an asset gains a version when a person records one, a few a year. Stored data only, no derivation, one `REPEATABLE READ READ ONLY` snapshot. A `VOID` asset's versions are listed (history stays readable).
- **`GET …/schedule-versions/{versionId}`:** the whole version (header, asset facts, rule versions, components with their inputs and parts, years with their entries, owners' totals and flags), with `ETag: "<row version>"`, plus two derived blocks, both from one `REPEATABLE READ READ ONLY` snapshot:
  - `reproduction` (above);
  - `comparison`, for the `CURRENT` version of an `ACTIVE` asset only (else `null`): `{ computedOn, years: [{ year, state, … }], notRecordedYears }`, each year with its state and, when changed, the details of `DEPRECIATION_CHANGED_SINCE_RECORDED`; `notRecordedYears` lists the years after `throughYear` up to today's year with an active component.
  - A version of another asset, or of another Realm, is `404` (`ScheduleVersionNotFoundError`, `details.versionId`).
- **The schedule read (§59A) gains,** additively:
  - `years[].inputFingerprint` (at both levels the asset's fingerprint, which the record command takes);
  - `years[].recording`: `NOT_RECORDED`, `UNCHANGED` or `CHANGED_SINCE_RECORDED` (`null` for a year with no active component), and the flags of this section in `years[].flags` and `review`;
  - `recordedVersion`: `{ versionId, versionNumber, throughYear, recordedAt, reproducible }` of the `CURRENT` version, or `null`;
  - `recordingEnabled` (boolean, beside `recordedVersion`; decided 2026-10-31, third set, open question 10): whether this installation's recording switch is on ("The recording switch" below), so a client can offer the record action or explain why the preview cannot be recorded yet. It describes only the technical enablement: it confirms neither the tax correctness nor the completeness of the schedule, and it changes no figure, flag, reason or `final`.
  The read stays one `REPEATABLE READ READ ONLY` snapshot, which now includes the `CURRENT` version's rows.
- **Orders:** components and parts as §59A and §59B; years ascending; entries by `componentId`, then part key; rule versions by `ruleCode`, then `version`.

### Response

**Version 1, recorded on 2028-01-20** (synthetic clock; ACC8's purchase, before the anschaffungsnahe check crosses 15 %: the repair of 2027-03-10 is still `DEDUCTIBLE`). The fingerprints and the `ruleVersionHash` are synthetic values, not the hashes of the real inputs or rule.

```json
{
  "versionId": "6f1c2a9e-0000-4000-8000-000000000101",
  "assetId": "6f1c2a9e-0000-4000-8000-000000000010",
  "propertyReferenceId": "6f1c2a9e-0000-4000-8000-000000000001",
  "versionNumber": 1,
  "status": "CURRENT",
  "supersedesVersionId": null,
  "supersededByVersionId": null,
  "supersededAt": null,
  "fromYear": 2026,
  "throughYear": 2027,
  "reason": "AfA laut Einkommensteuererklärung 2027 (synthetisch)",
  "recordedAt": "2028-01-20T10:00:00.000Z",
  "recordedBy": "user-synthetic-1",
  "computedOn": "2028-01-20",
  "calculationVersion": 1,
  "inputFingerprint": "15a8ea19273c3066d33130766b421a72c479b167e78cff49d8c5934c973fa7c9",
  "outputFingerprint": "aff64162affbf530a879a323b3c05bde588f1c118e3fdd5ae18ab57847528872",
  "asset": { "assetType": "BUILDING", "assetVersion": 3, "depreciationMethod": "LINEAR_7_4", "buildingCompletionYear": 1995, "reviewState": "CONFIRMED" },
  "ruleVersions": [
    { "ruleCode": "DE_AFA_BUILDING_LINEAR", "version": 1, "ruleVersionHash": "71ce91647371f68fbe90187d54c74465d53bbaad2d59201c5df9f3602d7b0575", "firstYear": 2026, "lastYear": 2027 }
  ],
  "components": [
    {
      "componentId": "ACQUISITION:6f1c2a9e-0000-4000-8000-000000000002",
      "kind": "ACQUISITION",
      "inputs": {
        "acquisitionId": "6f1c2a9e-0000-4000-8000-000000000002",
        "purchasePrice": { "amount": "300000.00", "currency": "EUR" },
        "countedCosts": { "ids": ["6f1c2a9e-0000-4000-8000-000000000051", "6f1c2a9e-0000-4000-8000-000000000052"], "total": { "amount": "18000.00", "currency": "EUR" } },
        "excludedCosts": { "ids": ["6f1c2a9e-0000-4000-8000-000000000053"], "total": { "amount": "1200.00", "currency": "EUR" } },
        "allocationId": "6f1c2a9e-0000-4000-8000-000000000030",
        "allocationReviewState": "CONFIRMED",
        "totalAllocableAmount": { "amount": "318000.00", "currency": "EUR" },
        "buildingAmount": { "amount": "254400.00", "currency": "EUR" },
        "shorterUsefulLife": null
      },
      "basis": { "amount": "254400.00", "currency": "EUR" },
      "start": { "date": "2026-07-01", "dateSource": "ECONOMIC_TRANSFER_DATE", "method": "TRANSFER_DATE", "month": "2026-07" },
      "rate": { "kind": "BAND", "usefulLifeYears": null },
      "parts": [
        {
          "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000021",
          "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021",
          "ownershipIds": ["6f1c2a9e-0000-4000-8000-000000000041"],
          "share": "3/5",
          "weight": "3/5",
          "basis": { "amount": "152640.00", "currency": "EUR" },
          "firstMonth": "2026-07",
          "tenure": { "from": "2026-07-01", "lastDay": null, "lastDaySource": null },
          "fractions": [{ "month": "2026-07", "fraction": "1/1" }]
        },
        {
          "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000022",
          "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022",
          "ownershipIds": ["6f1c2a9e-0000-4000-8000-000000000042"],
          "share": "2/5",
          "weight": "2/5",
          "basis": { "amount": "101760.00", "currency": "EUR" },
          "firstMonth": "2026-07",
          "tenure": { "from": "2026-07-01", "lastDay": null, "lastDaySource": null },
          "fractions": [{ "month": "2026-07", "fraction": "1/1" }]
        }
      ]
    }
  ],
  "years": [
    {
      "year": 2026,
      "amount": { "amount": "2544.00", "currency": "EUR" },
      "residualValue": { "amount": "251856.00", "currency": "EUR" },
      "inputFingerprint": "4c3f8a25b96831688cc4ceb4c160503723804dd935089f45b2267774761a283c",
      "outputFingerprint": "8ce615b97fa38ff0d55d13b6efde5a0d720034ca54172e1076d625473ea526e3",
      "owners": [
        { "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000021", "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "amount": { "amount": "1526.40", "currency": "EUR" } },
        { "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000022", "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "amount": { "amount": "1017.60", "currency": "EUR" } }
      ],
      "notOwned": null,
      "entries": [
        { "componentId": "ACQUISITION:6f1c2a9e-0000-4000-8000-000000000002", "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000021", "months": 6, "fraction": "1/1", "amount": { "amount": "1526.40", "currency": "EUR" }, "cumulative": { "amount": "1526.40", "currency": "EUR" }, "residualValue": { "amount": "151113.60", "currency": "EUR" } },
        { "componentId": "ACQUISITION:6f1c2a9e-0000-4000-8000-000000000002", "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000022", "months": 6, "fraction": "1/1", "amount": { "amount": "1017.60", "currency": "EUR" }, "cumulative": { "amount": "1017.60", "currency": "EUR" }, "residualValue": { "amount": "100742.40", "currency": "EUR" } }
      ],
      "flags": []
    },
    {
      "year": 2027,
      "amount": { "amount": "5088.00", "currency": "EUR" },
      "residualValue": { "amount": "246768.00", "currency": "EUR" },
      "inputFingerprint": "15a8ea19273c3066d33130766b421a72c479b167e78cff49d8c5934c973fa7c9",
      "outputFingerprint": "e987ae7355b07d01f1a8e33e5e4867d5c9decd22efbee06d7ae5b148b9b0f6b5",
      "owners": [
        { "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000021", "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "amount": { "amount": "3052.80", "currency": "EUR" } },
        { "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000022", "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "amount": { "amount": "2035.20", "currency": "EUR" } }
      ],
      "notOwned": null,
      "entries": [
        { "componentId": "ACQUISITION:6f1c2a9e-0000-4000-8000-000000000002", "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000021", "months": 12, "fraction": "1/1", "amount": { "amount": "3052.80", "currency": "EUR" }, "cumulative": { "amount": "4579.20", "currency": "EUR" }, "residualValue": { "amount": "148060.80", "currency": "EUR" } },
        { "componentId": "ACQUISITION:6f1c2a9e-0000-4000-8000-000000000002", "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000022", "months": 12, "fraction": "1/1", "amount": { "amount": "2035.20", "currency": "EUR" }, "cumulative": { "amount": "3052.80", "currency": "EUR" }, "residualValue": { "amount": "98707.20", "currency": "EUR" } }
      ],
      "flags": []
    }
  ],
  "reproduction": { "reproducible": true, "causes": [], "years": [] },
  "comparison": null,
  "version": 1
}
```

- **The figures** are §59A's: basis 254,400.00 at 2 % (`1/50`), transfer 2026-07-01, A `3/5` and B `2/5`. **2026: 6/12 = 2,544.00 = 1,526.40 + 1,017.60; 2027: 5,088.00 = 3,052.80 + 2,035.20.** `comparison` is `null` here because the example shows the command's answer; `reproduction` is shown as the single read gives it on the same day.
- **`start.method`** is `TRANSFER_DATE` for a purchase (P8-D5), `START_OF_YEAR` or `MONTH_OF_DATE` for an item of the building (§59B), `MONTH_OF_ACQUISITION` for an item of a separate asset.

**Changed since recorded** (`GET …/schedule-versions/6f1c2a9e-0000-4000-8000-000000000101` on 2028-03-01, synthetic clock). After the Sonderumlage use of 2028-02-15 the check is above 15 %, and the user capitalised the repair (35,700.00 gross) on the check; under the `START_OF_YEAR` proposal (§59B) it counts 12/12 in 2027. The stored part of the version is unchanged and abridged here:

```json
{
  "versionId": "6f1c2a9e-0000-4000-8000-000000000101",
  "versionNumber": 1,
  "status": "CURRENT",
  "throughYear": 2027,
  "reproduction": { "reproducible": true, "causes": [], "years": [] },
  "comparison": {
    "computedOn": "2028-03-01",
    "years": [
      { "year": 2026, "state": "UNCHANGED" },
      {
        "year": 2027,
        "state": "CHANGED_SINCE_RECORDED",
        "recorded": { "amount": "5088.00", "currency": "EUR" },
        "derived": { "amount": "5802.00", "currency": "EUR" },
        "amountChanged": true,
        "causes": ["INPUTS"],
        "owners": [
          { "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000021", "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000021", "recorded": { "amount": "3052.80", "currency": "EUR" }, "derived": { "amount": "3481.20", "currency": "EUR" } },
          { "partKey": "OWNER:6f1c2a9e-0000-4000-8000-000000000022", "ownerPartyId": "6f1c2a9e-0000-4000-8000-000000000022", "recorded": { "amount": "2035.20", "currency": "EUR" }, "derived": { "amount": "2320.80", "currency": "EUR" } }
        ],
        "components": [
          { "componentId": "TRANSACTION_SPLIT:6f1c2a9e-0000-4000-8000-000000000071", "change": "ADDED", "recorded": null, "derived": { "amount": "714.00", "currency": "EUR" } }
        ]
      }
    ],
    "notRecordedYears": [2028]
  }
}
```

- **2026 is unchanged:** the repair's first month is 2027-01, after December 2026, so `inputFingerprint(2026)` is the stored one and 2026 can stay final. **2027 differs:** 5,088.00 recorded, 5,802.00 derived (5,088.00 + 714.00; A 3,481.20, B 2,320.80, §59B), the repair `ADDED`. The schedule read and the view show `DEPRECIATION_CHANGED_SINCE_RECORDED` on 2027 with these details, and `DEPRECIATION_SCHEDULE_NOT_RECORDED` on 2028.
- **Recording again:** a `POST` with `throughYear` 2028 (or 2027), the new fingerprint and `acceptChangedYears: []` is `409 RECORDED_YEARS_WOULD_CHANGE` naming 2027; with `acceptChangedYears: [2027]` it is `201`: version 2 `CURRENT`, 2027 recorded as 5,802.00, and version 1 `SUPERSEDED` and still readable with its 5,088.00. Under `MONTH_OF_DATE` the derived 2027 would be 5,683.00 (5,088.00 + 595.00).

### The recording switch (decided 2026-10-31, second set)

**Decided by the owner on 2026-10-31 (second set; open question 5):** the freeze gate **holds**. No productive AfA version is recorded before the tax advisor's answers (beratungsfragen §4), because the provisional flags of the years computed under a frozen version would stay for good. The data model, the implementation and the tests of VC-8-04 and VC-8-05 **may be prepared now**. The derived schedule (§59A, §59B) stays available as a **provisional preview**. Re-versioning historical versions (frozen years) is not part of VC-8-04 and needs its own explicit decision.

**Decided by the owner on 2026-10-31 (third set; open questions 9–11):** the mechanics below are **confirmed**: the switch is checked after authentication and request validation and before any data access (question 9), the schedule read reports it as `recordingEnabled` (question 10), and **the first productive enablement is the binding freeze point**, which switching off again does not lift (question 11). The record command ships **disabled** behind an installation-wide configuration switch. Everything else of this section ships as specified and stays active.

**Release stages (VC-X-45, decided by the owner on 2026-11-02):** §60A adds a second gate to the same command, after the completeness check: a run with a year above the released stage is refused (`409 STAGE_NOT_RELEASED`), and the schedule read reports `recordingStage`. It does not change this switch: recording stays disabled, and only stage 1 is prepared.

#### The switch

- **Name:** `DEPRECIATION_RECORDING_ENABLED`. The backend's own configuration (`services/de-backend/src/config.ts`) reads unprefixed names that start with their subject (`PORT`, `DATABASE_URL`, `MRE_API_URL`, `MRE_TIMEOUT_MS`). The `DE_` prefix is used only outside the container: the host-side variables of `docker-compose.yml` (`DE_DB_USER`, `DE_DB_NAME`, …) and the test variable `DE_TEST_DATABASE_URL`. So the switch follows the backend's convention, not `DE_DEPRECIATION_RECORDING_ENABLED`.
- **Values:** exactly `true` or `false`. **Unset means `false`** (off). Any other value, `""`, `TRUE`, `1` or `yes` included, fails the start with the existing message `Invalid configuration: DEPRECIATION_RECORDING_ENABLED`, without echoing the value (as `loadConfig` does today). Not `z.coerce.boolean()`, which reads the string `"false"` as `true`. Instead `z.enum(['true', 'false']).default('false')`, transformed to a boolean, in `configSchema`.
- **Read once at startup** through the existing mechanism: `loadConfig(process.env)` in `main.ts` validates it with the rest of the configuration, and `main.ts` hands `config.DEPRECIATION_RECORDING_ENABLED` to the record use case as a plain dependency (`recordingEnabled: boolean`), as it hands `MRE_TIMEOUT_MS` to the MRE client. The use case's dependency has **no default**: whoever builds the use case (the composition root, a test) states the value. Changing the switch needs a restart. Several instances of the backend must run with the same value (an operator's duty, as for `DATABASE_URL`).
- **Not settable through the API:** no route, header, query parameter or body field sets or overrides it, and it is not stored in the database or per Realm. It is a property of the installation, set by whoever operates it. `docker-compose.yml` and the `Dockerfile` do not set it, so a default installation runs with recording off.
- **Startup log** (proposal): `main.ts` logs one line beside "listening", `depreciation schedule recording: disabled` (or `enabled`), so an operator sees the state without reading the environment.

#### `POST …/schedule-versions` while the switch is off

- **Answer:** `409 CONFLICT`, message "Recording depreciation schedule versions is not enabled in this installation.", `details: { reason: "RECORDING_NOT_ENABLED" }`. Open question 5 writes this as `409 RECORDING_NOT_ENABLED`. Following the repository's convention, a `409` carries the code `CONFLICT` and names the case in `details.reason`, as `ASSET_NOT_ACTIVE` and `SCHEDULE_NOT_COMPLETE` do. The application error is `RecordingNotEnabledError` (`application/errors.ts`), mapped in `api/error-answers.ts` ("Error answers", below). `details` names no asset, because the answer does not depend on one (below).
- **Where in the order of checks** (decided 2026-10-31, third set, open question 9): **after authentication, permissions and `400`, and before every data access and every further business check**. So the order is:
  1. the access middleware, as on every route (`401`, `403`, `503 AUTH_UNAVAILABLE`);
  2. step 1 of "Order of checks" above: `400` for a malformed `assetId`, a malformed `Idempotency-Key` or an invalid body, all field errors at once;
  3. **the switch: off → `409 RECORDING_NOT_ENABLED`**;
  4. only then the data access and the further business checks: steps 2–9 of "Order of checks" above, unchanged.

  Why here:
  - **After `400`:** request validation stays in `api/`, as on every route, and §60's order keeps `400` first. The body's contract (each field code) can then be tested now, with the switch off, and does not change when it is turned on.
  - **Before the asset's `404`:** the use case checks the switch as its **first statement**, before any repository call. So while off the command opens no transaction, claims no `Idempotency-Key`, takes no lock, reads no asset and derives no schedule. The answer is the same for every well-formed request, whether the asset exists, belongs to another Realm or is `VOID`. It reveals nothing about the data and is trivially "nothing written".
- **Nothing written:** no row in any of 0052's eight tables, no `audit_record` (a refusal writes none, as every refusal of this repository), no `idempotency_key` row, and no no-op write on the PropertyReference. "No cash mutated" (Tests, above) holds around it.
- **Idempotency:** the key is not claimed (no reservation, no row, no lock). The same key stays usable: sent again after the switch is turned on, it is processed as a first request. A key recorded while the switch was on is not replayed while it is off: the switch check comes first, so the answer is `409 RECORDING_NOT_ENABLED`.
- **Only this command is refused.** No other route of DE reads the switch, except the schedule read's `recordingEnabled` (decided, open question 10), which only reports it.

#### What stays enabled while it is off

- **The reads of this section** run unchanged. With no version recorded:
  - `GET …/schedule-versions` answers `200` with `{ items: [] }`;
  - `GET …/schedule-versions/{versionId}` answers `404` (`ScheduleVersionNotFoundError`, `details.versionId`) for any id, as for an unknown one.

  Neither reads the switch: it answers from the stored data, so a version recorded while the switch was on stays readable after it is turned off (below).
- **The schedule read (§59A, §59B)** runs unchanged and gains everything "Reads" above gives it: `years[].inputFingerprint` (the precondition the record command will take), `years[].recording`, `recordedVersion`, `recordingEnabled`. While nothing is recorded:
  - `recordedVersion` is `null`, and `recordingEnabled` is `false` while the switch is off;
  - every year with an active component is `NOT_RECORDED` and carries **`DEPRECIATION_SCHEDULE_NOT_RECORDED`** (open, P8-D10), `details: { assetId, assetType, currentVersionId: null, currentThroughYear: null }`;
  - a year with no active component is `null` and has no flag;
  - `DEPRECIATION_CHANGED_SINCE_RECORDED` and `RECORDED_VERSION_NOT_REPRODUCIBLE` cannot arise (there is no version to compare or recompute).

  The figures are the live derivation, as always. **This is the provisional preview the decision keeps:** every figure is shown, and the open flag says that it is not recorded.
- **The tax-year view (§58C, VC-8-05)** runs as specified, and **does not read the switch**: its outcome follows from the absence of versions, not from the configuration. While nothing is recorded:
  - the AfA lines `AFA_BUILDING` and `AFA_SEPARATE_ASSETS`, `depreciation` and `result.basis` are the live derivation's, unchanged;
  - each `ACTIVE` asset with a component active in `year` has `recording.state` `NOT_RECORDED` and contributes one `DEPRECIATION_SCHEDULE_NOT_RECORDED` (open) to the year's `flags` and to `review.open`;
  - so **`final` is false for every year with AfA while the switch is off** (§58C, the `final` list, item 2). A year in which no asset has an active component needs no record (§60) and can still be final by §58C's other conditions;
  - the levels stay those of P8-D10 (open). The switch does not make `DEPRECIATION_SCHEDULE_NOT_RECORDED` informative: a provisional AfA is not presented as final.
- **The flag is the same while off and while on.** Its details do not name the switch. A client that needs to know whether recording is possible reads `recordingEnabled` (decided, open question 10).

#### The database and the start check

- **Migration 0052 ships with the implementation, whatever the switch says:**
  - the eight tables, their keys, indexes and guards exist and are empty;
  - `down` works while they are empty (it refuses only with a version present, above);
  - the start check reads `depreciation_schedule_version_rule`, which is empty in production while the switch is off, so it checks only Taxation's references, as today.
- **The freeze takes effect with the first productive enablement** (decided 2026-10-31, third set, open question 11; it makes "from the first productive version" precise):
  - the switch ships as `DEPRECIATION_RECORDING_ENABLED=false`, and unset means `false`;
  - **before the first productive enablement**, `DE_AFA_BUILDING_LINEAR@1`, `DE_AFA_BUILDING_LINEAR@2` and `DE_AFA_MOVABLE_LINEAR@1` may still take the tax advisor's answers **within the same version** (the `verified` values, a parameter, `source`), as before VC-8-04. They do not become `@3` or `@2`;
  - `infrastructure/hashing/frozen-rules.test.ts` ships with the implementation and pins their hashes all the same. Such a change updates the pinned literals **explicitly**, in the same commit, so it is visible and deliberate;
  - **the first productive enablement is the binding freeze point**, even if nobody records a version right away. From then on "Rule versions: frozen from VC-8-04 on" (below) applies as written: a change is a new version, the pinned literals of the frozen versions are no longer updated in place, and the start check refuses a changed hash of a recorded reference. Before any version is recorded, the start check has nothing to compare; the freeze then rests on the documented enablement decision ("Turning it on", below) and on the pinned hashes.
  - **Non-production databases:** a development or test database on which versions were recorded with the switch on starts only while those hashes still match. Such a database is reset when a frozen rule changes in place before the freeze. Test databases are recreated per run anyway.

#### Tests while it is off, and with it on

- **The recording path is tested with the switch on, in test-only construction:** the record use case is built with `recordingEnabled: true` in the repository, API and end-to-end tests, as those tests already build their use cases (`createApp` with `commandsWith(…)`, `depreciation-schedule.e2e.test.ts`). No environment variable is set in a test. So every test of "Tests the implementation must have (VC-8-04)" above runs against the real record path. VC-8-05's and ACC8's (VC-8-06) tests that need a recorded version build it the same way.
- **The off state, tested on its own:**
  - **config** (`config.test.ts`): unset → `false`; `true` → `true`; `false` → `false`; `""`, `TRUE`, `1`, `yes` → the start fails, naming `DEPRECIATION_RECORDING_ENABLED` without the value;
  - **use case** (unit, stub repository): with `recordingEnabled: false` the command throws `RecordingNotEnabledError` and the repository stub records **no call at all** (no transaction, no key claim, no read);
  - **API:** each `400` of the body still answers `400` while off, and a well-formed request answers `409` with `details.reason = "RECORDING_NOT_ENABLED"` for an existing asset, an unknown id, another Realm's asset and a `VOID` asset alike;
  - **against PostgreSQL**, with the switch off and an asset whose schedule is complete:
    - the `POST` answers `409`;
    - the row counts of 0052's eight tables, of `audit_record` and of `idempotency_key` are equal before and after;
    - "no cash mutated" holds;
    - the list is `{ items: [] }`, a version id is `404`;
    - the schedule read shows `recordedVersion: null`, `recordingEnabled: false`, `NOT_RECORDED` and `DEPRECIATION_SCHEDULE_NOT_RECORDED` on each year with an active component, and the same figures, flags and reasons as a read built with the switch on (which shows `recordingEnabled: true`);
    - the tax-year view has `final: false` with that flag, and the same AfA lines and `result.basis` as with the switch on and nothing recorded;
  - **the key after turning on:** a key refused while off, sent again to a use case built with the switch on, records the version (`201`, not a replay);
  - **reads after turning off:** a version recorded with the switch on stays listed and readable by a read built with the switch off;
  - **compose smoke** (proposal; `.github/scripts/compose-auth-smoke.sh`): against the default `docker-compose.yml`, a well-formed `POST …/schedule-versions` with any well-formed asset id answers `409 RECORDING_NOT_ENABLED`. The check comes before the asset read, so the smoke test needs no asset. It proves the shipped default is off.
- **Counter-check:** a test asserts that the stored data is unchanged while off. It covers the eight tables, `audit_record`, `idempotency_key` and every table of "no cash mutated". Then the same request against a use case built with the switch on writes exactly one version. This shows the off test watches the tables that recording writes.
- **Mutations** that must turn the tests red, each applied alone:
  - the default flipped to `true` (the config test, the compose smoke);
  - `z.coerce.boolean()` instead of the enum (`false` read as on: the config test);
  - the switch check removed (the PostgreSQL off test writes a version);
  - the check moved after the key claim or after the asset read (the `idempotency_key` count, the stub's recorded calls, the `404` for an unknown id instead of `409`);
  - the check added to the reads (the list or the single read answers `409`), or `recordingEnabled` fixed to a constant instead of the switch (the schedule read's off and on tests);
  - the check added to the view (the view refuses or changes).

#### Turning it on

- **A deliberate act, only after the tax advisor's answers are worked in and a documented owner decision** (decided 2026-10-31, third set):
  0. the open tests of backlog VC-X-35 ("As implemented (VC-8-04)" 13) are added and green;
  1. the answers are worked into the rule versions, in place while nothing is frozen (above), with the pinned hashes updated explicitly;
  2. the owner records the decision to start recording (in `docs/development/phase-8-plan.md` and in this section), which marks the freeze point;
  3. the operator sets `DEPRECIATION_RECORDING_ENABLED=true` and restarts the backend.

  Nothing turns it on automatically: no date, no rule version and no migration does.
- **Turning it on records nothing by itself:** there is no backfill, no batch record and no version created at start. From then on, each version is recorded by a person through `POST …/schedule-versions`, as specified above.
- **Nothing re-versions historical versions:**
  - VC-8-04 has no command that changes, replaces or re-derives a recorded version (append-only, above);
  - it has no registry rule that lets a successor replace a frozen rule version for the same years. That is open question 5's alternative (b), a decision of its own;
  - re-versioning frozen years needs the owner's explicit decision, as decided.
- **Turning it off again** (decided 2026-10-31, third set, open question 11): allowed, as an operational stop. It stops further recording only. Every recorded version stays as stored and readable, and the schedule and the view keep comparing with it. It **does not lift the freeze** and changes no stored version: the freeze point was the first productive enablement, whether or not a version was recorded since, and a recorded version still names the rule versions, which the start check keeps checking.

#### VC-8-05, prepared accordingly

- VC-8-05 is implemented and tested as §58C specifies, with no change for the switch. While it is off in production:
  - the view reads every `ACTIVE` asset's live schedule and its `CURRENT` version, of which there is none, through `infrastructure/postgres/tax-year-depreciation.ts`;
  - its comparison gives `NOT_RECORDED` for each asset with an active component;
  - its `final` is false for every year with AfA.
- The view's tests that need `UNCHANGED`, `CHANGED_SINCE_RECORDED` or a `final: true` year record versions through the use case built with the switch on (above). ACC8's (VC-8-06) step "2026 final after recording" is tested the same way. In production it becomes reachable only after the switch is turned on.

### Rule versions: frozen from VC-8-04 on (P8-D11; §58, §59)

- **`DE_AFA_BUILDING_LINEAR@1`, `DE_AFA_BUILDING_LINEAR@2` and `DE_AFA_MOVABLE_LINEAR@1` are frozen with VC-8-04's implementation** (in production from the recording switch's first productive enablement, decided 2026-10-31, third set: "The recording switch" above, open question 11), as §59, §59A ("The rule versions": the building rule's 2006–2022 version is `@1`, today's rule `@2`, decided 2026-10-31) and §59B fixed them, the rule of `DE_CATEGORY_DEFAULTS@1` (§58, review on #159). From then on a recorded version may name them, and a change of `parameters`, `effectiveFrom`, `legalBasis`, `title` or `source`, an additive one too, is a **new version** (`DE_AFA_BUILDING_LINEAR@3`, `DE_AFA_MOVABLE_LINEAR@2`) with its own `effectiveFrom`: exactly the fields the `ruleVersionHash` covers (above). The only change a frozen version still takes is `effectiveTo`, set once when a successor starts (the registry's non-overlap, §58), which the hash leaves out.
- **What it means for the open VERIFY points** (§59A open question 3, §59B open questions 1 and 2): a confirmation by the tax advisor after the freeze becomes a new version from a year on (`DE_AFA_BUILDING_LINEAR@3`, `DE_AFA_MOVABLE_LINEAR@2`); the years computed under the frozen versions keep `verified: false` and their open flags (open question 5). **The years 2006–2022 cannot be re-versioned at all:** `DE_AFA_BUILDING_LINEAR@1` is closed (`effectiveTo` 2023-01-01), and a later version may only start after it (§58's non-overlap), so a confirmation of the earlier text after the freeze can never lift `HISTORICAL_RULE_TO_VERIFY` from those years.
- **A test pins every frozen version** (`infrastructure/hashing/frozen-rules.test.ts`, new; in `infrastructure/` because it hashes with the real SHA-256 adapter, which a test under `domains/` may not import, review on #180): the `ruleVersionHash` of `DE_CATEGORY_DEFAULTS@1`, `DE_AFA_BUILDING_LINEAR@1`, `DE_AFA_BUILDING_LINEAR@2` and `DE_AFA_MOVABLE_LINEAR@1`, read from the registry (`domains/tax-rules`), as literals. Any edit of a covered field of a frozen version turns it red, an `effectiveTo` set on it does not; adding a version adds a line. Until now the freeze of `DE_CATEGORY_DEFAULTS@1` was a comment only.
- **The start check** (§58, `checkStoredRuleReferences`): `PostgresDepreciationAssetRepository.storedRuleReferences()` stops returning `[]` (§59: "returns nothing until VC-8-04") and reads the distinct `rule_code`, `rule_version`, `rule_version_hash` of `depreciation_schedule_version_rule`, across Realms, as Taxation's source reads `tax_classification`. The backend refuses to start when a reference is not registered (as now) **or** when its stored `rule_version_hash` differs from the registry's hash of that version (new; the error names the reference and both hashes; hashed with the `Fingerprinter` adapter, above). Taxation's references stay checked (the union, §59). Because the backend does not start with such a hash, `RULE_HASH_CHANGED` (above) is reachable with test registries only.
- **A version is never removed from the code while a recorded version names it** (P8-D11); the start check enforces it.

### The tax-year view (pointer to VC-8-05, §58C; P8-D12)

- The view reads, per `ACTIVE` asset of the PropertyReference, the derived schedule and its `CURRENT` version through `infrastructure/postgres/tax-year-depreciation.ts` (§59B), in the view's one snapshot, and takes this section's comparison for `year`.
- **A year is final** (with every other condition of §58C and P8-D12) only when, for **every** `ACTIVE` asset with a component active in the year, the year is `UNCHANGED`: recorded and neither changed nor unreproducible. `DEPRECIATION_SCHEDULE_NOT_RECORDED` and `DEPRECIATION_CHANGED_SINCE_RECORDED` are open flags of the view's year, one per asset, with the details above, at both levels (an owner's year by the owner's parts).
- **A `VOID` asset** is not read by the view. Its versions stay as history and are not superseded. The void's effects show through the other assets: a voided separate asset returns its items to the building, whose recorded years then differ; a voided building leaves the purchases without an asset, which VC-8-05 flags (`NO_ASSET` or `DEPRECIATION_NOT_AVAILABLE`, both open). So a void never leaves a year silently final. **Whether a recorded version blocks the void** is not decided: the proposal is that it does not (§59: a void corrects a recording error such as the wrong PropertyReference), open question 8.
- VC-8-05 writes the view's shape; this section fixes only what it reads.

### Error answers (`api/error-answers.ts`)

| Error | Answer | `details` |
|---|---|---|
| `ScheduleVersionNotFoundError` | `404 NOT_FOUND`, "Schedule version not found." | `{ versionId }` |
| `ScheduleNotCompleteError` | `409 CONFLICT`, "The schedule is not complete up to throughYear; it cannot be recorded." | `{ reason: "SCHEDULE_NOT_COMPLETE", assetId, reasons, years }` |
| `NothingToRecordError` | `409 CONFLICT`, "The schedule has no year with AfA up to throughYear." | `{ reason: "NOTHING_TO_RECORD", assetId, throughYear, firstYear }` |
| `ThroughYearBeforeCurrentError` | `409 CONFLICT`, "The current version already covers a later year." | `{ reason: "THROUGH_YEAR_BEFORE_CURRENT", assetId, currentVersionId, currentThroughYear }` |
| `RecordedYearsWouldChangeError` | `409 CONFLICT`, "Recording would change already recorded years; name them in acceptChangedYears." | `{ reason: "RECORDED_YEARS_WOULD_CHANGE", assetId, currentVersionId, changedYears, acceptChangedYears }` |
| `ScheduleChangedError` | `412 SCHEDULE_CHANGED`, "The schedule changed since it was read." | `{ assetId, throughYear, expectedInputFingerprint, currentInputFingerprint }` |
| `RecordingNotEnabledError` | `409 CONFLICT`, "Recording depreciation schedule versions is not enabled in this installation." | `{ reason: "RECORDING_NOT_ENABLED" }` ("The recording switch" above) |

Reused as they are: `DepreciationAssetNotFoundError` (`404`), `DepreciationAssetNotActiveError` (`409 ASSET_NOT_ACTIVE`), `IdempotencyKeyConflictError` (`409`). **Exhausted retries** reuse the repository's convention for a persistent concurrency conflict (review on #180): `ConcurrentUpdateError` (`application/errors.ts`) → `503 CONCURRENT_UPDATE` with `Retry-After: 1`, nothing written (`api/error-answers.ts`, as §20.1's claim of an external reference). Its message, today "The external reference kept changing concurrently; nothing was written. Retry.", becomes neutral ("The data kept changing concurrently; nothing was written. Retry."), since it now answers two commands; no `details`, as today. No new error class. Field errors are `400 VALIDATION_ERROR` with the existing codes (`REQUIRED`, `INVALID_FORMAT`, `OUT_OF_RANGE`, `DUPLICATE`); no new field code. Flags are data, never errors.

### Concurrency and consistency (P8-D14)

- **One `REPEATABLE READ` read-write transaction** per record: the derivation reads every input in the command's one snapshot and the version is written in the same transaction, so a version never mixes two states (P8-D14: "a version never mixes two snapshots"). READ COMMITTED would not do: the inputs live in other domains whose writers take no Depreciation lock (§56 locks a split's Transaction, §59B), so two statements of the derivation could see two states.
- **Lock order** (every writer of the asset's PropertyReference keeps it, §59):
  1. claim the key;
  2. write the **PropertyReference** row (the no-op write);
  3. lock the **asset** `FOR UPDATE`: a record serialises with amend, confirm and void of the asset (§59) and with another record of it;
  4. lock the `CURRENT` version `FOR UPDATE`, if any;
  5. derive (the snapshot read of §59A and §59B, factored to take the transaction, and the capitalised items through `infrastructure/postgres/capitalized-items.ts` in it), run the checks;
  6. supersede the previous version, insert the new one with its rows, write the AuditRecords, record the key.
- **Serialisation failures** (`40001`: a concurrent amend, confirm or void, another record, or a PropertyReference writer committed after the snapshot): the use case retries the whole transaction up to **three** times, each with a fresh snapshot. The retry then usually ends in the no-op (the same record won), `412 SCHEDULE_CHANGED` (the inputs moved) or `THROUGH_YEAR_BEFORE_CURRENT`. After the third failure: `503 CONCURRENT_UPDATE` with `Retry-After: 1` (`ConcurrentUpdateError`, above). A change in another domain that touches neither the PropertyReference nor the asset (a classification) does not conflict: the version is consistent with the snapshot, and the next read shows the year as changed. Nothing is lost silently.
- **Two records of one asset:** the second waits at step 2, on the **PropertyReference** row the first wrote (the first lock both take; it never reaches the asset row while the first runs), then fails to serialise (`40001`, the row changed after its snapshot) and retries; it then sees the first version (no-op when identical, else its own checks). The partial unique index of the `CURRENT` version (0052) is the guarantee for any other writer.
- **Reads** are `REPEATABLE READ READ ONLY` and write nothing (`25006` on a write, as §59A).

### Performance

- **Rows per version:** components × parts × years. A unit with two purchases, a handful of items and three owners recorded through year 10 holds a few hundred entries; 101 years at most (§59A). The record writes them with one multi-row insert per table.
- **Reads:** the `CURRENT` version by `depreciation_schedule_version_current` (unique, partial); the year rows by their key; entries by `(version_id, year)`. The comparison reads the component and part rows only for a year that differs. A repository test reads the plans of the `CURRENT` lookup and the entry query.
- **The start check** reads `SELECT DISTINCT` over `depreciation_schedule_version_rule` (a handful of rows per version) on start only.

### In the database (migration 0052)

All tables carry `mre_realm_id` and are bound to their version by the composite key `(version_id, mre_realm_id)`; amounts are `numeric` with scale 2 (Money, ADR-033), fractions as two `bigint`s, months as the `date` of their first day.

- **`depreciation_schedule_version`:**
  - `id`, `mre_realm_id`, `asset_id`, `property_reference_id`: a composite foreign key `(asset_id, mre_realm_id, property_reference_id)` to `depreciation_asset` (0049's `depreciation_asset_entry_key`);
  - `version_number` (`integer` ≥ 1), `UNIQUE (asset_id, version_number)`;
  - `status` (CHECK `CURRENT`, `SUPERSEDED`), `superseded_by_id`, `superseded_at`: set together exactly on `SUPERSEDED` (CHECK); `superseded_by_id` a composite key `(superseded_by_id, asset_id)` to `UNIQUE (id, asset_id)`, `DEFERRABLE INITIALLY DEFERRED` (the predecessor is superseded before its successor is inserted);
  - `from_year`, `through_year` (`integer` 2000–2100, `from_year ≤ through_year`), `computed_on` (`date`), `calculation_version` (`integer` ≥ 1);
  - the asset's facts: `asset_type`, `depreciation_method`, `building_completion_year`, `description`, `useful_life_years`, `acquired_on`, `asset_review_state` (CHECK `CONFIRMED`, `ADVISOR_CONFIRMED`: only a confirmed asset is recorded), `asset_version`;
  - `input_fingerprint`, `output_fingerprint` (`text`, CHECK 64 lower-case hex);
  - `reason` (1–500), `recorded_at`, `recorded_by`, `version` (the row's: 1, then 2 when superseded);
  - **`created_txid`** (`bigint NOT NULL DEFAULT txid_current()`): the id of the transaction that inserted the version, stored because the row's own `xmin` does not keep it (review on #180): the supersede `UPDATE` writes a new row version whose `xmin` is the **superseding** transaction, so a guard reading `xmin` would let that transaction append rows to the version it just superseded. `txid_current()` gives the top-level transaction's id (also inside a savepoint) as a 64-bit value that does not wrap;
  - `UNIQUE (id, mre_realm_id)` for the child keys, and `UNIQUE (id, mre_realm_id, property_reference_id)` for the component rows (below).
- **`depreciation_schedule_version_rule`:** `rule_code`, `rule_version`, `rule_version_hash` (64 hex), `first_year`, `last_year`; key `(version_id, rule_code, rule_version)`.
- **`depreciation_schedule_version_component`:** `property_reference_id`, bound to the header's by the composite key `(version_id, mre_realm_id, property_reference_id)` to the header's `UNIQUE (id, mre_realm_id, property_reference_id)` (review on #180: without the column bound to the header, the key to `acquisition_ownership_key` below would only check that the purchase belongs to **some** PropertyReference of the Realm); `component_id` (`text`), `kind` (CHECK `ACQUISITION`, `CAPITALIZED_ITEM`), `position`, `basis_amount`, `start_date`, `start_date_source`, `start_method`, `start_month`, `rate_kind` (CHECK `BAND`, `SHORTER_USEFUL_LIFE`, `USEFUL_LIFE`), `useful_life_years`; for `ACQUISITION` (CHECK: set exactly there): `acquisition_id` with a composite key `(acquisition_id, mre_realm_id, property_reference_id)` to `acquisition` (`acquisition_ownership_key`; with `property_reference_id` bound to the header's, which the header's own key binds to the asset's, a version never names another property's purchase), `purchase_price`, `counted_cost_ids` (`uuid[]`), `counted_costs_total`, `excluded_cost_ids` (`uuid[]`), `excluded_costs_total`, `allocation_id` with a composite key `(allocation_id, acquisition_id)` to `land_building_allocation` (`land_building_allocation_chain_key`), `allocation_review_state`, `total_allocable_amount`, `building_amount`, `shorter_life_review_state`; for `CAPITALIZED_ITEM` (CHECK: set exactly there): `source_type` (CHECK the three source types), `source_id`, `source_position` (as 0051's CHECK), `classification_id` with a composite key `(classification_id, mre_realm_id)` to `tax_classification` (`tax_classification_realm_key`), `classification_review_state`, `tax_category`, `item_date`, `item_date_source`, `item_tax_year`, `anschaffungsnahe_acquisition_id`. The item's source itself has no foreign key (it is one of three tables); its id and position are stored as values. Key `(version_id, component_id)`.
- **`depreciation_schedule_version_part`:** `component_id`, `part_key` (CHECK `NOT_OWNED` or `OWNER:` + the party id), `owner_party_id` (a composite key `(owner_party_id, mre_realm_id)` to `party`; `NULL` exactly for `NOT_OWNED`), `ownership_ids` (`uuid[]`), `share_numerator`, `share_denominator`, `weight_numerator`, `weight_denominator` (CHECKs: positive, reduced is the domain's job), `basis_amount`, `first_month`, `rate_kind`, `useful_life_years`, `tenure_from`, `last_day`, `last_day_source`; key `(version_id, component_id, part_key)`, a foreign key to the component row.
- **`depreciation_schedule_version_fraction`:** `component_id`, `part_key`, `month`, `fraction_numerator`, `fraction_denominator` (0 ≤ fraction ≤ 1); key `(version_id, component_id, part_key, month)`, a foreign key to the part.
- **`depreciation_schedule_version_year`:** `year`, `amount`, `residual_value`, `input_fingerprint`, `output_fingerprint`; key `(version_id, year)`; a CHECK keeps `year` within the version's run (a trigger, since it reads the header).
- **`depreciation_schedule_entry`** (data-model §40): `year`, `component_id`, `part_key`, `months` (0–12), `fraction_numerator`, `fraction_denominator`, `amount`, `cumulative`, `residual_value`; key `(version_id, year, component_id, part_key)`, foreign keys to the year and the part.
- **`depreciation_schedule_version_flag`:** `year` (`NULL` for a flag of the whole version), `component_id`, `part_key` (both nullable), `code`, `level` (CHECK `OPEN`, `INFORMATIVE`); unique on all of them (`coalesce` for the nullable ones).
- **Indexes:** `depreciation_schedule_version_current` **unique** on `(asset_id) WHERE status = 'CURRENT'` (one current version per asset); `depreciation_schedule_version_asset_idx` on `(asset_id, version_number DESC)` for the list; `depreciation_schedule_version_rule_ref_idx` on `(rule_code, rule_version)` for the start check.
- **Guards** (triggers, as 0049's and 0051's):
  - `depreciation_schedule_version_insert` (before insert): writes the PropertyReference row first (no-op; the lock order, as `depreciation_asset_touch`); the asset is `ACTIVE` and confirmed (read `FOR SHARE`); the row is `CURRENT`, `version` 1, not superseded; `version_number` is 1 + the asset's highest, or 1; `created_txid` = `txid_current()` (a value given by the client is refused, not overwritten);
  - `depreciation_schedule_version_frozen` (before update or delete): the only change is `CURRENT` → `SUPERSEDED` with `superseded_by_id` and `superseded_at` set and `version` + 1, nothing else (`created_txid` included); a `SUPERSEDED` row never changes; **no delete**;
  - `depreciation_schedule_version_chain` (a deferred constraint trigger, checked at commit, as 0023's allocation chain): a `SUPERSEDED` row's successor is a version of the same asset with `version_number` + 1; a version with `version_number` > 1 supersedes its predecessor in the same transaction;
  - `depreciation_schedule_version_rows_append_only` (before insert, update or delete, on each of the seven child tables): a row is inserted only in the transaction that inserted its version: the version row's `created_txid` equals `txid_current()` (never its `xmin`, which the supersede step changes, above), so a recorded version is complete at commit and never added to, neither later nor by the transaction that supersedes it; **no update, no delete**.
- **No column** on `depreciation_asset`, `acquisition`, `land_building_allocation`, `tax_classification`, `ownership`, `transaction_split` or any ledger table. Recording writes no row outside 0052's tables and `audit_record` (and the PropertyReference's no-op, which changes no value).
- **`down`** drops the eight tables and their functions; with any version present it **refuses** (a recorded version is never dropped silently, as 0051's `down` with a separate asset).

### AuditRecords

Entity type `DepreciationScheduleVersion`, entity id the version's id:
- `RECORDED`: `{ assetId, versionNumber, fromYear, throughYear, reason, inputFingerprint, outputFingerprint, calculationVersion, ruleVersions, supersedesVersionId, acceptedChangedYears, years: [{ year, amount }], openFlags: [codes] }`, version `null` → 1;
- `SUPERSEDED` (on the predecessor): `{ supersededByVersionId, changedYears: [{ year, recorded, derived }] }`, version 1 → 2.

Each carries the actor (§17). The no-op writes none. The asset gets no AuditRecord: recording does not change it.

### Tests the implementation must have (VC-8-04)

- **Domain (pure):**
  - the split into `resolveScheduleInputs` and `computeSchedule` changes no figure: every domain test of §59A and §59B green unchanged, and `computeSchedule(resolveScheduleInputs(s))` equals the former single function for each of their inputs;
  - **reproducibility, a property test:** random schedules (purchases, items, refunds, owners, sales, separate assets) serialised to the stored row shape and back, then recomputed, give the same entries to the cent;
  - `canonicalJson`: key order, `"600"` and `"600.00"` the same Money, reduced fractions, list orders; one input, one hash;
  - `inputFingerprint(Y)` is **truncated**: a sale in 2029 changes the fingerprints of 2029 onward and not of 2026–2028; an item dated 2027 changes 2027 onward and not 2026;
  - **each counting change** changes it: an item added, removed, reclassified (same treatment, new `classificationId`), its amount or date; a cost added or voided; an allocation superseded with the **same** amounts; an owner part's share, fraction or end; the completion year; a shorter life's years; a separate asset's `usefulLifeYears` or `acquiredOn`; a link to a separate asset; another rule version; a changed rule-version hash; a raised `calculationVersion`;
  - **each non-counting change** does not: `notes`, `sourceReferences`, `CONFIRMED` ↔ `ADVISOR_CONFIRMED` (asset, allocation, shorter life), `USER_CONFIRMED` ↔ `ADVISOR_CONFIRMED` (classification), a cost's payment status, row versions, `computedOn`;
  - the comparison: `NOT_RECORDED` (no version; a year after `throughYear`; none for a year without an active component), `UNCHANGED`, `CHANGED_SINCE_RECORDED` with each cause, `amountChanged` false for an allocation superseded with the same amounts, the components named (`ADDED`, `REMOVED`, `INPUTS_CHANGED`, `AMOUNT_CHANGED`), the owners' figures; at the owner level only the owner's parts;
  - `reproduction`: a test registry with another parameter under the same version (`RULE_HASH_CHANGED`), a raised calculation version (`CALCULATION_VERSION_CHANGED`), tampered stored entries in memory (`ENTRIES_DIFFER`);
  - `ruleVersionHash`, with a deterministic test `Fingerprinter` (the identity: the canonical JSON itself, so the domain tests compare the hashed text and need no `node:crypto`; it does not meet the port's 64-hex contract and is used in pure domain tests only, never against the database): stable for the registered versions and changed by any change of `parameters`, `effectiveFrom`, `legalBasis`, `title` or `source`, not by `effectiveTo` or `status`;
  - every fingerprint and hash in `domains/` computed through the injected `Fingerprinter` only (the architecture test keeps `node:crypto` out of `domains/` and `application/`, tests included).
- **Infrastructure, hashing:** the SHA-256 adapter against a published test vector (`sha256Hex("abc")` = `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`) and on non-ASCII text (UTF-8 bytes); `frozen-rules.test.ts` with the three pinned hashes (counter-checks: a changed `shorterThanYears`, `title` or `legalBasis` in a copy of the building rule changes its hash; an `effectiveTo` set on the copy does not).
- **Rules and registry:** the start check: the real Depreciation source returns the recorded references (VC-8-01's "returns `[]`" test changes accordingly), an unregistered reference stops the start, a stored hash unequal to the registry's stops the start and names both, a frozen version with `effectiveTo` set since the record starts, Taxation's references still checked.
- **Repository and schema** (past the repository, raw SQL, each with a counter-check):
  - an `UPDATE` of an entry, a year, a component, a part, a fraction, a rule row or a flag refused; a `DELETE` of any of them or of a version refused;
  - a version's fields changed other than by the supersede step; `SUPERSEDED` → `CURRENT`; a second `CURRENT` version of one asset (`23505`);
  - child rows inserted in a later transaction than their version;
  - **appending to a just-superseded version is refused:** in the transaction that supersedes version 1 and inserts version 2, an insert of an entry (and of each other child row) naming version 1 is refused, although version 1's row now carries that transaction's `xmin`; counter-check: version 2's rows in the same transaction are accepted, and the mutation "guard reads `xmin`" lets the append through;
  - a `created_txid` given on insert, or changed by an `UPDATE`, refused;
  - a version on a `VOID` or an unconfirmed asset; a gap in `version_number`; a supersede without a successor at commit;
  - the composite keys: another Realm's asset, party, Acquisition, allocation or classification; another PropertyReference's Acquisition (a component whose `property_reference_id` differs from the header's is refused, and one equal to the header's cannot name another property's purchase);
  - `up` and `down` under `MIGRATION_ADVISORY_LOCK` (`{ timeout: 30_000 }`), `down` refused with a version present.
- **Reproducible from the database:** for every e2e scenario of §59A and §59B, a version recorded, read back row by row and recomputed gives its stored entries exactly, and its entries equal the schedule read of the same state.
- **Commands** (with the use case built with the recording switch on; the off state as "The recording switch" above): each step of the order of checks alone; the replay and another payload under the same key; the no-op (no row, no AuditRecord); `acceptChangedYears` missing a year, naming an unchanged year, and exact; the supersede in the same transaction; every AuditRecord with its details.
- **Concurrency**, each with a counter-check:
  - two records of one asset (RC callers, the command's RR transaction): one version, the other the no-op after its retry;
  - a record against an amend of the completion year, both orders: the record either sees the old year and the amend waits, or fails, retries and answers `412 SCHEDULE_CHANGED`;
  - **one snapshot:** a classification capitalising a source committed between two statements of the record's derivation is not in the version, and the version equals a schedule read of the state before it (counter-check: the record run in READ COMMITTED mixes the two states and the test turns red);
  - three serialisation failures in a row (a stubbed transaction runner) answer `503 CONCURRENT_UPDATE` with `Retry-After: 1`, nothing written;
  - the waiting point: with the first record's transaction held open after step 2, the second blocks on the PropertyReference row (`pg_locks` shows it waiting on that row's transaction, not on the asset).
- **Reads:** the list (order, `status` filter, a `VOID` asset's versions); the single read with `reproduction` and `comparison`; `comparison` `null` on a `SUPERSEDED` version; the schedule read's `inputFingerprint`, `recording`, `recordedVersion` and `recordingEnabled` at both levels; the flags in `review`; the query plans.
- **No cash mutated:** every row and `version` of `ledger_transaction`, `transaction_split`, `tax_classification`, `weg_annual_statement`, `weg_special_assessment`, `acquisition`, `acquisition_cost`, `land_building_allocation`, `ownership`, `property_reference` (compared row by row: the no-op write changes no value), `depreciation_asset`, `depreciation_asset_useful_life`, `depreciation_asset_item`, and the count of `audit_record` minus the version's own, equal before and after every record (including the no-op and each refusal) and every read.
- **API:** every `400` with its field code; each error row above; the DTOs; `ETag` and `Location`; `reproduction` and `comparison` `null` on the command's answer.
- **End to end** (synthetic, ACC8): version 1 through 2027 on 2028-01-20 (2,544.00 and 5,088.00, A and B as above); the repair capitalised after the crossing: 2026 `UNCHANGED`, 2027 `CHANGED_SINCE_RECORDED` (5,088.00 → 5,802.00, the repair `ADDED`, A 3,052.80 → 3,481.20, B 2,035.20 → 2,320.80), 2028 `NOT_RECORDED`; a record without `acceptChangedYears` refused, with `[2027]` accepted; version 1 `SUPERSEDED` with its figures intact; the Einbauküche's separate asset recorded on its own; an allocation superseded with the same amounts (`amountChanged: false`); a stale `expectedInputFingerprint` (`412`); **Realm isolation:** every route with another Realm's asset or version id is `404`, the list shows no foreign version, and a version id of another asset of the same Realm under this asset's path is `404`.

### Counter-checks and mutations

**Counter-checks** (each an assertion that the system refuses or leaves out the thing):

- **a recorded version edited:** every `UPDATE` and `DELETE` of a version's rows is refused past the repository, the repository has no method that changes one except the supersede step, and a superseded version's figures are byte for byte the same after the next record (the `xmin` of its **child** rows unchanged; its header changes by the supersede step only);
- **a version recorded on unconfirmed inputs:** an unconfirmed asset, an `UNREVIEWED` allocation, a `DRAFT` purchase with Ownerships, an unconfirmed shorter life, a `NEEDS_REVIEW` classification, a purchase before 2006 (`HISTORICAL_RULE_NOT_SUPPORTED`) each answer `SCHEDULE_NOT_COMPLETE`, and no row is written;
- **a recompute mismatch undetected:** a registry whose `DE_AFA_BUILDING_LINEAR@1` carries another parameter makes the version `RECORDED_VERSION_NOT_REPRODUCIBLE` (`RULE_HASH_CHANGED`) and stops the start; the frozen-rules test turns red;
- **a cash row written:** the "no cash mutated" check above around every command and read;
- **a record replacing the previous version's entries:** the previous version's child rows are untouched (their `xmin`), none is added to it (its `created_txid`, above), and both versions are readable;
- **a version mixing two snapshots:** the snapshot test above;
- **a filed year changed silently:** a record that changes a recorded year without naming it is refused;
- **a year final without a record:** a schedule year with an active component and no version carries `DEPRECIATION_SCHEDULE_NOT_RECORDED` (open).

**Mutations** that must turn the tests red (each applied alone, the suite run, the code restored):

- the supersede step dropped (two `CURRENT` versions: the unique index), or the predecessor left `CURRENT`;
- the append-only trigger dropped from the entry table (the raw `UPDATE` succeeds), or reading the version row's `xmin` instead of `created_txid` (the append to the just-superseded version succeeds);
- the fingerprint ignoring `allocationId` (the same-amount supersede not flagged), or the rule-version hash left out of it;
- the truncation off by one year (a 2027 item flagging 2026, or not flagging 2027);
- the comparison by amounts only (`amountChanged: false` cases unflagged) or by fingerprints only (a calculation change unflagged);
- `acceptChangedYears` not checked;
- the record run in READ COMMITTED (the snapshot test);
- the reproduction comparing year totals only (a tampered owner entry with the same total unflagged);
- the start check ignoring Depreciation's source, or ignoring `rule_version_hash`;
- the `412` precondition skipped (a stale fingerprint recorded);
- the Realm filter dropped from the single version read (another Realm's version id answers).

### As implemented (VC-8-04)

Implemented as specified above, with the switch **off** in every shipped configuration (`config.ts`: `z.enum(['true', 'false']).default('false')`, transformed to a boolean; `docker-compose.yml` and the `Dockerfile` do not set it; `main.ts` logs `depreciation schedule recording: disabled` beside "listening" and hands `config.DEPRECIATION_RECORDING_ENABLED` to the record use case and to the schedule read as `recordingEnabled`, a required dependency without default). The recording path is tested with the use case built with `recordingEnabled: true` (test wiring `depreciation-commands.test-support.ts`, no environment variable; since VC-X-141, api-design §96A "As implemented (VC-X-141, clock in the wiring)", `testCommands` with `DEPRECIATION_RECORDING_ENABLED` as `config`). Points where the code is more precise than, or deviates from, the text above:

1. **The two stages.** `scheduleWorks` (`schedule.ts`) is the derivation up to its components (extracted from `deriveSchedule`, no figure changed); `resolveScheduleInputs` (`version-inputs.ts`) reads the inputs off those components as rows; `computeVersionEntries` (`version-compute.ts`) is stage 2 for **stored** inputs: it rebuilds the components from the rows and runs the very functions the derivation runs (`nominalMonths` of `purchase-work.ts`, `accumulateMonths` of `purchase-tenure.ts`, `walkPools` of `item-pools.ts`, and `entriesOf`). The schedule read itself still calls `deriveSchedule` (it needs the reasons and flags, which a version does not store with details); the equivalence is a test (`version-reproduce.test.ts`: six scenarios of §59A and §59B, three registries, seven `throughYear`s each up to 2080, past the pools' end, to the cent) instead of the literal `computeSchedule(resolveScheduleInputs(s))`.
2. **Two columns beyond the list of "In the database":** `depreciation_schedule_version.currency` (the Money currency of every amount of the version, AGENTS.md §20) and `depreciation_schedule_version_part.pool_key` (the pool a part's months run in, §59B; a purchase part's key is its owner's tenure at its own start, so a later item never changes an earlier year's inputs). Without the pool the pooled end could not be recomputed from the rows. A pool whose purchase is not computable (§59B: the per-item reading is used) is stored as `UNPOOLED:{componentId}|{party}`.
3. **What is stored is truncated to `throughYear`** exactly as `inputFingerprint(throughYear)` truncates: components started by then, each part's still-held fractions from its first month to December of `throughYear` (one row per change), `lastDay` only when not after 31 December of `throughYear`. A not-computable component is an input marker in the live fingerprint (so its appearance changes the fingerprint) and is never stored (step 4 refuses it; one without a start through any `throughYear`, since VC-X-35's finding).
4. **`supersedesVersionId`** is read from the predecessor (`version_number` − 1); there is no column for it. The supersede step writes the predecessor first with the successor's id (the successor key is deferred), then the new version.
5. **`throughYear` after today's year** is checked by the use case (it needs the clock), before the switch and before any repository call, as `400 VALIDATION_ERROR` with `fields: [{ field: "throughYear", code: "OUT_OF_RANGE" }]` and `details.max`. It is reported only when the body has no other field error (the other `400`s stay in `api/`).
6. **The recording flags** are added to `years[].flags` and `review.open` (open, P8-D10); a year's `status` and `calculationStatus` are left as §59A computes them (the recording state is `years[].recording`). The schedule read loads the whole `CURRENT` version in its snapshot (not only for a differing year).
7. **The owner level:** a year is `CHANGED_SINCE_RECORDED` for an owner when the property-level year changed and the owner's entries differ, a component in which the owner has a part changed, or the cause is `RULE_VERSION` or `CALCULATION`; `recorded`, `derived` and `owners` then carry that owner's figures only.
8. **`Idempotency-Key`:** the key stores `{ kind, versionId, status, version }`; a replay re-reads the (immutable) version and answers it with the status and row version recorded with the key. A refusal rolls the claim back (no row), and while the switch is off nothing is claimed.
9. **The start check:** `PostgresDepreciationAssetRepository.storedRuleReferences()` reads the distinct references of `depreciation_schedule_version_rule`; `checkStoredRuleReferences` additionally compares each stored `rule_version_hash` with the registry's (SHA-256 adapter `infrastructure/hashing/sha256-fingerprinter.ts`) and refuses to start naming the reference and both hashes. `infrastructure/hashing/frozen-rules.test.ts` pins `DE_CATEGORY_DEFAULTS@1`, `DE_AFA_BUILDING_LINEAR@1`, `@2` and `DE_AFA_MOVABLE_LINEAR@1`; until the first productive enablement the AfA literals may still be updated explicitly in place (decided, open question 11).
10. **`ConcurrentUpdateError`'s message** is now the neutral "The data kept changing concurrently; nothing was written. Retry." (both commands).
11. **Mutations run** (each alone, the suite red, restored): the default flipped, `z.coerce.boolean()`, the switch check removed, moved into the transaction (after the key claim and the asset read), added to the list or the single read, `recordingEnabled` fixed to `true` or `false`; `ruleAtStart` always the newest version (the gap of #204, closed by a test registry whose `@1` reads other start parameters: the registry's `@1` and `@2` read the same ones); the supersede step dropped; the entry table's append-only trigger dropped; the guard reading `xmin`; the fingerprint without `allocationId` or without the rule hash; the truncation off by one; the comparison by amounts only, or by the input fingerprint only; `acceptChangedYears` not checked; the reproduction by year totals; the start check without Depreciation's source or without the hash; the `412` skipped. **The Realm filter of the single version read survives** as an equivalent mutant: the read also reads the asset in the caller's Realm (`readScheduleIn`) and answers `404` without it.
12. **Concurrency, tested** (`infrastructure/postgres/depreciation-schedule-version-concurrency.test.ts`, review of #209), with a test seam of `PostgresScheduleVersionRepository` (an optional hook awaited between two statements of the derivation, after the asset's read; `main.ts` never sets it): **one snapshot** (an allocation superseded with another building amount, committed while the record holds its transaction there, is not in the version, which keeps the old allocation, its figures and its precondition); **two records of one asset** (the second waits on its no-op write of the PropertyReference, `pg_stat_activity` showing that statement, fails to serialise, and on retry is the no-op or supersedes correctly; one `CURRENT` version, no raw `23505`); **the asset `FOR UPDATE`** (a holder of the asset row stops the record before its derivation; the seam is not reached until the holder ends); **a record against an amend of the completion year**, both orders (the amend waits and the version keeps 1995; or the record fails to serialise and its retry answers `SCHEDULE_CHANGED`). Counter-checks run: the record in READ COMMITTED turns the one-snapshot, both two-record and the record-vs-amend tests red; the asset without `FOR UPDATE` turns the `FOR UPDATE` test red (the two-record tests stay green by design: every writer takes the PropertyReference row first, which already serialises them, §59); the PropertyReference write dropped turns the waiting-point tests red.
13. **Done, backlog VC-X-35** (a prerequisite for turning the switch on, "Turning it on" step 0): the query plans of the `CURRENT` lookup and of the entry query (`infrastructure/postgres/depreciation-schedule-version-plan.test.ts`: `EXPLAIN (ANALYZE)` of the statements the record sends, over 300 assets × 10 versions and 270 000 entries, sequential scans not disabled; the lock and the whole-version read one row of `depreciation_schedule_version_current`, the entry query exactly the version's entries from `depreciation_schedule_entry_key`; cost margins over the best plan without the index 2.7× to 38×, at least 2× required; counter-checks: the partial index dropped, the entry key's columns reordered, each red); the composite keys past the repository with another Realm's party, allocation and classification (`…-schema.test.ts`, beside another Realm's asset and another PropertyReference's purchase: an owner part, its entry, a purchase component's allocation and an item component's classification, each also in the other Realm's name, refused with `23503` and the named key; counter-checks: each of the six keys dropped, red); the reproduction from the database for every e2e scenario of §59A and §59B (each scenario's test in `depreciation-schedule.e2e.test.ts` and `depreciation-items.e2e.test.ts` ends with it, `depreciation-reproduction.test-support.ts`: recorded with the switch on in test-only wiring, read back, equal field by field to the domain's plan, recomputed to its own entries, equal to the schedule read per year, component and owner part; a scenario with a year without a figure refused `SCHEDULE_NOT_COMPLETE`, nothing stored), and a property test over seeded random schedules (purchases, owners, sales, items, refunds, a linked item, separate assets): 40 through 0052's rows and back (`depreciation-schedule-version-roundtrip.test.ts`), 12 × three registries × three `throughYear`s for stage 2 alone (`domains/depreciation/version-roundtrip.test.ts`). Mutations of the row mapping run (an entry amount rounded on read, `pool_key` not written, `last_day` not read, an entry's residual value written as its amount): each red. **Found and fixed:** a version through a year before a not-computable component's first year (§59A: C's Acquisition without `economicTransferDate`, through 2028) was not refused at step 4, yet `truncateInputs` kept the component (no start, so "started"), and its NULL `start_date` broke 0052's NOT NULL (a raw `23502`). Decided (owner's review of #215, alternative (a)): step 4 refuses it with `SCHEDULE_NOT_COMPLETE`, the component named in `details.components` (below); the `it.fails` test is now a plain test, with a domain test in `version-record.test.ts`. The compose smoke's new check (`.github/scripts/compose-auth-smoke.sh`) ran green in CI on #209's head, so it is no longer open (owner's review note on #209). The plan of the `CURRENT` lookup is also read inside the tax-year view's snapshot since VC-8-05 (`infrastructure/postgres/tax-year-depreciation.test.ts`, with sequential scans disabled). The record transaction is `REPEATABLE READ` with the lock order above and three attempts.

### Not in VC-8-04 (pointers)

- **The view's AfA block, the review table and `final`:** §58C (VC-8-05), reading this section's comparison.
- **An acknowledgement** that a changed year was refiled without recording a new version (as VC-X-28 for `ATTRIBUTION_INPUT_CHANGED`): not needed, recording again is the acknowledgement; named so it is not mistaken for a gap.
- **Snapshots of investment metrics:** Phase 9 (ADR-040).

### Open questions for review

1. **Recording while open VERIFY flags stand.** **Proposed:** allowed. A version needs figures, so a not-computable year (a **reason**) refuses the record (`SCHEDULE_NOT_COMPLETE`); an open **flag** on a computed figure (`DISPOSAL_YEAR_TO_VERIFY`, `SUBSEQUENT_COST_START_TO_VERIFY`, `SUBSEQUENT_COST_END_TO_VERIFY`, `OWNER_WITHOUT_ACQUISITION`, …) does not: the person records what they file, the version stores which flags stood, and the year stays not final until the flag is resolved. **Alternative:** refuse a record while any open flag stands in the run, so only a fully clean year can be recorded. Under §59A's alternative for the disposal year (the amount left empty until verified) that year is a reason and refused either way.
2. **The unit: one asset, every year up to `throughYear`.** The alternative is one version per asset and year, which is smaller per record but can combine years recorded under different inputs that no derivation produces, and stores the inputs again for each year.
3. **A changed input with unchanged amounts is open** (`DEPRECIATION_CHANGED_SINCE_RECORDED` with `amountChanged: false`, e.g. an allocation superseded by a new appraisal with the same figures). **Alternative:** an informative flag only, so a year whose figures did not move stays final. The proposal keeps the record's provenance true: a filed year's figure now rests on other records.
4. **`acceptChangedYears`:** a new version that changes a recorded year must name it. The alternative is that recording supersedes silently, with the change visible in the `SUPERSEDED` AuditRecord only.
5. **The freeze and the VERIFY points: a gate for the project owner** (review on #180; versions renumbered by §59A "The rule versions", review on #183). `DE_AFA_BUILDING_LINEAR@1` (2006–2022), `DE_AFA_BUILDING_LINEAR@2` (from 2023) and `DE_AFA_MOVABLE_LINEAR@1` freeze with VC-8-04's implementation, and with them every parameter that still says `verified: false`: the earlier text of 2006–2022 (`@1`'s `verified`, §59A question 2), which can **never** be re-versioned for its years once frozen, since `@1` is closed and any successor starts after it; the disposal year (`end.disposal`, §59A question 3), the start of later costs (`subsequentCostStart`, §59B question 1), their end and the remaining useful life of R 7.4 Abs. 9 S. 2 EStR (`subsequentCostEnd`, `remainingUsefulLife.computed: false`, §59B question 2), the rate of later costs under a shorter useful life (`subsequentCostRate.shorterLifeVerified`). A confirmation after the freeze can only be a new version from a year on (`DE_AFA_BUILDING_LINEAR@3`, `DE_AFA_MOVABLE_LINEAR@2`; §58's non-overlap): **every year computed under a frozen version until its successor starts keeps its open VERIFY flags for good**, so it can never become final (P8-D12), whatever the advisor answers. **Proposed:** the tax advisor's answers (beratungsfragen §4) come **before VC-8-04 is implemented**, as a hard gate the project owner decides on: a version recorded in production names the frozen versions, so recording cannot ship before the freeze, and the freeze should not come before the answers. **Alternatives:** (a) implement and freeze now and accept the permanent flags on the years before `@2`; (b) a registry rule that lets a successor replace a frozen version for the same years when only `verified` changes, a decision of its own (it touches §58's non-overlap), not proposed here. **Decided by the owner on 2026-10-31 (second set):** **the gate holds**: no productive AfA versions are recorded before the tax advisor's answers, since their provisional flags would stay for good. The data model, the implementation and the tests of VC-8-04 (and VC-8-05) **may be prepared now**; the derived schedule stays available as a provisional preview. **Proposal for the mechanics** (to confirm in the review of VC-8-04): the record command ships **disabled** (`POST …/schedule-versions` answers `409 RECORDING_NOT_ENABLED` until a configuration switch is set), so nothing is stored and `@1`/`@2` are not yet binding; the switch is set only after the answers. A later confirmation of historical versions (re-versioning frozen years) is **not** part of VC-8-04 and needs its own explicit decision if waiting becomes the bottleneck. **Specified in "The recording switch (decided 2026-10-31, second set)" above** (`DEPRECIATION_RECORDING_ENABLED`, default off; its details decided 2026-10-31, third set, open questions 9–11).
6. **`throughYear` up to today's year.** The current year may be recorded (e.g. for a prepayment), and is compared like any other. The alternative is past years only.
7. **`RECORDED_VERSION_NOT_REPRODUCIBLE`** (new open flag; review on #180: shown as decided, but it is a proposal). **Proposed:** a recorded version that does not recompute to its own entries is flagged open on the years it reaches, so they are not final, with the causes `CALCULATION_VERSION_CHANGED` and `ENTRIES_DIFFER` (and `RULE_HASH_CHANGED` with test registries only, since the start check refuses it in production). **Alternatives:** an informative flag only (the version stays what was filed, and the comparison already shows a changed figure as `DEPRECIATION_CHANGED_SINCE_RECORDED`); or no flag, the reproduction shown on the single version's read only.
8. **A recorded version and the void of its asset** (§59; review on #180: shown as decided, but it is a proposal). **Proposed:** a recorded version does **not** block the void. A void corrects a recording error (such as the wrong PropertyReference); the versions stay as history, unchanged and readable, the view stops reading the asset, and the void's effects show as open flags through the other assets ("The tax-year view", above). **Alternative:** refuse the void of an asset with a `CURRENT` version (`409`), so a recorded and possibly filed AfA cannot lose its asset without a separate step; the user would then need a way to retire a version, which this spec does not have.
9. **Where the switch is checked.** **Proposed:** after `400`, before the asset's `404` and every other check (above). **Alternatives:**
   - before `400`: a disabled command answers `409` even to a malformed request, so a client learns about the switch first. But request validation would then move out of `api/`, or the route would read the switch;
   - after the asset's `404`: an unknown id answers `404` while off. But the command must then read the asset, so it opens a transaction while disabled.

   **Decided by the owner on 2026-10-31 (third set):** the proposal is **confirmed**. The order is (1) authentication and permissions, (2) request validation, `400` for bad input, (3) the recording switch, off → `409 CONFLICT` with `details.reason: "RECORDING_NOT_ENABLED"`, (4) only then data access and the further business checks. While off: no transaction, no database query, no lock and no reservation of the `Idempotency-Key`; the same key stays usable after the switch is turned on ("The recording switch" above).
10. **Discovery.** **Proposed:** the schedule read gains `recordingEnabled` (boolean) beside `recordedVersion`, additively. A client can then offer recording only when it is possible, and show the provisional state otherwise. This is the one read besides the command that reads the switch, and it does not change a figure or a flag. **Alternative:** nothing. A client learns it from the `409`, and §94's capability endpoint, still optional, would carry it later. **Decided by the owner on 2026-10-31 (third set):** **confirmed**. The schedule read gains `recordingEnabled: boolean` beside `recordedVersion` ("Reads" above), so the UI can offer the action and explain why the preview cannot be recorded yet. The value describes only the technical enablement; it confirms neither tax correctness nor the completeness of the schedule. Calculations, flags and the existing reads stay unchanged.
11. **The freeze from the first productive version, and turning off again.** **Proposed:** while the switch is off in production, `DE_AFA_BUILDING_LINEAR@1`, `@2` and `DE_AFA_MOVABLE_LINEAR@1` take the advisor's answers in place, and the freeze applies from the switch's first setting. Turning the switch off again stops recording but does not lift the freeze. **Alternative:** freeze with the implementation, as "Rule versions" (above) first said. The answers would then become `@3` and `@2` from a year on, which is what the gate was meant to avoid. **Decided by the owner on 2026-10-31 (third set):** the proposal is **confirmed, with a precision**. Shipped with `DEPRECIATION_RECORDING_ENABLED=false`; unset also means `false`. Before the first productive enablement, `DE_AFA_BUILDING_LINEAR@1`, `@2` and `DE_AFA_MOVABLE_LINEAR@1` may still take the tax advisor's answers within the same version, with the pinned hash values of `frozen-rules.test.ts` updated explicitly. **The first productive enablement is the binding freeze point**, even if nobody records a version right away: "from the first productive version" means the first productive *enablement*. Enablement only after the answers are worked in and a documented owner decision. Switching off again stops further recording; it neither lifts the freeze nor changes a stored version ("The recording switch" above).

---

# 60A. Release Stages for Recording (VC-X-45, decided)

**Status:** specified and decided (VC-X-45: the owner's design and decisions A1–A6 in chat on 2026-11-01, and the owner's decisions of 2026-11-02, all three rounds, below); **stage 1 prepared (VC-X-45)**: "As implemented (VC-X-45, stage 1)" below; **the second round of 2026-11-02 (236-1, 236-2, 236-4) is implemented** (VC-X-45 follow-up, #243: "As implemented" 3, 4, 7 and 9; the decisions in "Superseded by the decisions of 2026-11-02, second round" below); **the third round** (decisions 1–3, below) confirms ACC8's 2027 at stage 2 and the reading of `DISTRIBUTED_82B`, and narrows the start of `SEVERAL_PURCHASES_PARTIAL_SALE` (implemented by #246, VC-X-45 follow-up 2: "As implemented" 10; the decisions in "Decided on 2026-11-02, third round: what follows" below). **No productive enablement:** `DEPRECIATION_RECORDING_ENABLED` stays `false` (§60), and nothing in this section releases a stage or turns recording on. **No migration:** a stage is derived on read, and the stage mapping is data in the registry. It amends §60 (the record command gains one check, the schedule read gains `recordingStage`, `years[].stage` and one open flag) and reads §58B, §59A–§59G only through the facts they already derive.

**Why §60A:** VC-X-45 gates §60's record command and nothing else, so it follows §60 as §58A–§58F follow §58 and §59A–§59G follow §59 (§61 is the market valuation API). §60 keeps its statements and points here.

**Why:** the tax review of 2026-11-01, section F (`docs/germany/pruefbericht-2026-11-01.md`, „Freigabestufen“; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): stage 1 standard, stage 2 extended, stage 3 special; release stage 1 first, and never compute an unsupported case silently with the standard formula. Today one switch releases every computed component, and open VERIFY flags do not block a record (§60, `POST …/schedule-versions` step 4).

### The owner's decisions

**The owner's design (chat, 2026-11-01):**
- `DEPRECIATION_RECORDING_STAGE` with the values `1`, `2`, `3`; unset means `1`; any other value aborts the start.
- A year's stage is the highest stage of its components.
- `POST …/schedule-versions` is refused for the whole run when a year is above the released stage: `409` `STAGE_NOT_RELEASED` with the stage, the year and the components in `details`.
- The schedule read reports `recordingStage` and marks the affected years with the open flag `DEPRECIATION_STAGE_NOT_RELEASED`.
- Open VERIFY flags still do not block a record by themselves (§60 open question 1).
- Stage 2: nachträgliche HK, anschaffungsnahe Aktivierung, bewegliche WG. Stage 3: kürzere ND, mehrere Erwerbe eines Eigentümers mit Teilverkauf, spätere Ergänzungen beweglicher WG.

**Decided by the owner on 2026-11-01 (chat; still valid):**
- **A1:** a purchase is at least stage 2 through its anschaffungsnahe check only with an open `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` or a `NOT_COMPUTABLE` check; a running window alone does not raise the stage.
- **A2:** capitalised Loan interest refused at every stage until §59E is implemented. **Superseded:** §59E is implemented (VC-X-36), and the decision of 2026-11-02 makes a year with a Loan interest component at least stage 2.
- **A3:** the stage mapping lives in its own registry entry, **`DE_RECORDING_STAGES@1`**, versioned as data. It is not one of the hashed calculation rules and not part of the freeze.
- **A4:** two freeze points: the AfA rules at the first enablement of recording, the Phase-7 rules at the documented go-live of the first productive installation (§60 open question 11, §58F, §59F).
- **A5:** the advisor's written confirmation stays outside the repository. Only a note is kept under `docs/germany/`: the date, the role without a name, the scope, the SHA-256 of the file and where it is stored.
- **A6:** `DEPRECIATION_RECORDING_STAGE` set while `DEPRECIATION_RECORDING_ENABLED` is off is allowed, has no effect and is visible in the read.

**Decided by the owner on 2026-11-02 (verbatim):**
- „Zunächst ausschließlich Stufe 1 vorbereiten; keine produktive Freischaltung in diesem Auftrag.“
- „Kauf mit Eintrag zur kürzeren Nutzungsdauer: Stufe 3, auch unbestätigt.“
- „Jahr mit Darlehenszins-Komponente: mindestens Stufe 2. Die höchste einschlägige Stufe gilt.“
- „Sämtliche angeforderten Jahre und Komponenten prüfen; ausgeschlossene Bestandteile nicht weglassen.“
- „Fehlende Fakten und nicht unterstützte Verfahren bleiben unabhängig von der Stufenfreigabe blockierend.“
- „§58E-Bestätigungen ersetzen weder fehlende Nachweise noch korrekte Berechnungen.“

**Decided by the owner on 2026-11-02, second round** (chat; verbatim; the questions of PR #236, numbered 236-1 … 236-5; cited as „Entscheidung des Projektinhabers, 2026-11-02“; the body below is rewritten to them):
- **236-1** (do a building's items held by a separate asset raise the building's stage?): „eigene Stufe des separaten Assets reicht. Was aus der Gebäude-AfA ausgeschlossen ist, kann deren Ergebnis nicht ändern; die Stufe gehört zum Asset, das die Version erfasst. ACC8 bleibt damit ab 2027 auf Stufe 1, was auch so sein soll.“
- **236-2** (the years of `SEVERAL_PURCHASES_PARTIAL_SALE`): „nur die Jahre ab der ersten Verringerung. Davor rechnet jeder Kauf für sich und ist Stufe 1 (236-3); die anteilige Aufteilung nach Frage 11 entsteht erst mit dem Teilverkauf.“
- **236-3** (several purchases of one owner without a share reduction stay stage 1): „ja, bestätigt.“
- **236-4** (a check at `ABOVE_THRESHOLD` whose suggestion is not yet followed): „anheben, auf Stufe 2. `ABOVE_THRESHOLD` mit einem noch nicht befolgten Aktivierungsvorschlag ist ein bekannt unvollständiger Stand, wie der Hausgeld-Hinweis in A1. Regel: Stufe 2 ab dem Jahr der ersten summierten Quelle, solange eine summierte Quelle noch `DEDUCTIBLE` ist; sobald alle Vorschläge befolgt sind, tragen die Posten die Stufe selbst.“
- **236-5** (the release decisions for stages 2 and 3): „je Stufe eine eigene Inhaberentscheidung im Freigabeprotokoll, kein Kalenderdatum. Stufe 2 erst, wenn VC-X-27, VC-X-36 und VC-X-38 umgesetzt sind, ein Stufe-1-Jahr produktiv erfasst wurde, deine echte Jahresabrechnung durch Phase 6 bis 8 gelaufen ist und die schriftliche Bestätigung zu den Fragen 14 bis 17 und 23 vorliegt. Stufe 3 erst, wenn VC-X-41 in beiden Teilen umgesetzt ist, die Fragen 8, 9, 11 und 12 schriftlich beantwortet sind und ein Musterfall mit Soll-Ergebnis grün ist, wie der Bericht unter G empfiehlt.“ Recorded as checklists in `docs/development/freigabe-afa-erfassung.md` ("Releasing stage 2 or 3" below).

**Decided by the owner on 2026-11-02, third round** (chat; verbatim; the questions of PR #241 and #243, numbered by the owner 1–3 and the two rest questions of #241; cited as „Entscheidung des Projektinhabers, 2026-11-02“):
- **1** (ACC8 from 2027, "Still open" 3 below): „ACC8 ab 2027: Lesart bestätigt. Mein Satz meinte nur die Wirkung des ausgeschlossenen Items. ACC8s Gebäude trägt ab 2027 eigene aktivierte Posten, und die sind Stufe 2. 2027 bleibt also Stufe 2, das Mapping bleibt unverändert.“
- **2** (a summed source `DISTRIBUTED_82B` under 236-4, "As implemented" 9's deviation): „`DISTRIBUTED_82B` zählt bei 236-4 wie `DEDUCTIBLE`. Verteilter Erhaltungsaufwand ist weiterhin nicht aktiviert; ein unbefolgter Aktivierungsvorschlag ist unbefolgt, egal über wie viele Jahre der Abzug läuft. So wie umgesetzt.“
- **3** (a share reduction before the owner's second purchase, under 236-2): „Verringerung vor dem zweiten Kauf startet das Kriterium nicht. Es greift ab dem Jahr der ersten Verringerung, bei der mehr als ein Kauf des Eigentümers aktiv ist. Mit nur einem Kauf gibt es nichts anteilig aufzuteilen; ein späterer Kauf ist eine neue Schicht.“
- **The two rest questions of #241:** „Stufe 3 setzt die Kriterien von Stufe 2 voraus, ja. Der Codename `VALUATION_DATE_AFTER_EVIDENCE_DATE` ist in Ordnung.“ (The first in "Releasing stage 2 or 3" below and in `docs/development/freigabe-afa-erfassung.md`; the second in §59G.)

### The switch `DEPRECIATION_RECORDING_STAGE`

- **Values:** exactly `1`, `2` or `3`. **Unset means `1`.** Any other value (`""`, `0`, `4`, `01`, ` 2`, `two`) fails the start with `Invalid configuration: DEPRECIATION_RECORDING_STAGE`, without echoing the value: `z.enum(['1', '2', '3']).default('1')`, transformed to a number, in `configSchema` (as §60's switch).
- **Read once at startup** by `loadConfig`. `main.ts` hands it to the record use case and to the schedule read as a plain dependency (`releasedStage: 1 | 2 | 3`) with **no default**: whoever builds them states the value. Not settable through the API, not stored, not per Realm. The startup log line of §60 names it: `depreciation schedule recording: disabled, released stage 1` (proposal).
- **Independent of `DEPRECIATION_RECORDING_ENABLED`** (A6): set while recording is off it is accepted, does nothing, and the schedule read shows it. Setting it releases nothing by itself. It says up to which stage the command may record once recording is on.
- **Stage 1 only, in this assignment** (decided 2026-11-02). VC-X-45 prepares the gate and its tests with stage 1 as the shipped default. No stage is released productively, and `docker-compose.yml` and the `Dockerfile` set neither switch. The values `2` and `3` are exercised in tests only, through test-only construction (as §60's switch). A productive setting above `1` needs, in this order: recording enabled by §60 "Turning it on"; a documented owner decision releasing that stage, in `docs/development/phase-8-plan.md` and in this section, with the note of A5 where the owner names an advisor's confirmation; then the operator's setting and a restart. **Decided 2026-11-02 (second round, 236-5):** that decision is one entry per stage in the release protocol `docs/development/freigabe-afa-erfassung.md`, taken only when the stage's criteria there are met, never by a calendar date ("Releasing stage 2 or 3" below).

### The stage of a component and of a year (`DE_RECORDING_STAGES@1`)

**The registry entry** (A3): `{ code: "DE_RECORDING_STAGES", version: 1, title, effectiveFrom, source: "Prüfbericht 2026-11-01, F (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); owner decisions 2026-11-01 (design, A1, A3, A6) and 2026-11-02; api-design §60A", criteria: [{ code, stage }] }`.
- It is registered beside the calculation rules, not among them: it is not pinned in `frozen-rules.test.ts`, not named in a recorded version's rule versions, not covered by `inputFingerprint` and not read by the start check. It moves no figure.
- A change of the mapping is a new version (`@2`), never an edit in place. A registry test asserts that every criterion is listed once with a stage of 1, 2 or 3.

| Criterion | Stage | What raises it | The years it applies to |
|---|---|---|---|
| `PURCHASE` | 1 | a purchase component (§59A) without any criterion below | the component's active years |
| `CAPITALIZED_ITEM` | 2 | a building's later Herstellungskosten item (§59B; „nachträgliche HK“) | the item's active years |
| `ANSCHAFFUNGSNAHE_CAPITALIZATION` | 2 | an item capitalised on the anschaffungsnahe check (`anschaffungsnaheAcquisitionId`, §58B) | the item's active years |
| `ANSCHAFFUNGSNAHE_CHECK_OPEN` | 2 | the purchase's check `NOT_COMPUTABLE`, or an open `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` (A1; a running window alone does not); **and** (decided 2026-11-02, second round, 236-4) the check `ABOVE_THRESHOLD` while a summed source is still `DEDUCTIBLE` (its suggestion `CAPITALIZED` not yet followed); **and** (decided 2026-11-05, §58M; Entscheidung des Projektinhabers, 2026-11-05) the check not final for `WEG_STATEMENT_MISSING` | the purchase's active years; for the `ABOVE_THRESHOLD` fact, the purchase's active years from the year of the first summed source on (the earliest of the check's `affectedYears`, §58B); for the `WEG_STATEMENT_MISSING` fact, the purchase's active years from the first year of the check's window on |
| `LOAN_INTEREST_COMPONENT` | 2 | a component whose source is Loan interest (§59E) | each year it is active in |
| `MOVABLE_ASSET` | 2 | a separate asset's component (`DE_AFA_MOVABLE_LINEAR`, §59B; „bewegliche WG“) | its active years |
| `SHORTER_USEFUL_LIFE_ENTRY` | 3 | a purchase with a shorter-life entry, in any review state (`UNREVIEWED` and `NEEDS_REVIEW` included, `FROM_START` included, §59G) | the purchase's active years |
| `SEVERAL_PURCHASES_PARTIAL_SALE` | 3 | an owner with more than one purchase component of the building and a share reduction (§59A, `PRO_RATA_ALL_COMPONENTS`) | the active years of that owner's purchase components **from the year of the owner's first share reduction on** (decided 2026-11-02, second round, 236-2; before it each purchase is judged on its own, and several purchases without a reduction stay stage 1, 236-3), **counting only a reduction at which more than one purchase of that owner is active** (decided 2026-11-02, third round, decision 3: a reduction before the second purchase does not start it; implemented by #246, VC-X-45 follow-up 2, "As implemented" 10) |
| `MOVABLE_ASSET_LATER_ADDITION` | 3 | a later item added to a separate asset (§59B, `LATER_ITEM_TO_VERIFY`; „spätere Ergänzungen beweglicher WG“) | the separate asset's active years |

- **The highest applicable stage wins** (decided 2026-11-02): a component's stage is the highest of its criteria, and a year's stage is the highest of every component active in it. A year with a Loan interest component is at least stage 2, and stage 3 when it also has a stage-3 component.
- **Every requested year and every component is checked** (decided 2026-11-02): every year of the run (`fromYear` … `throughYear`, §60) and every component of the asset are judged, computable or not. Nothing is left out because it has no figure, carries a reason, or is excluded from a sum: a not-computable component or part, an item without a usable start, a component whose start is unknown (`TRANSFER_DATE_MISSING`: it counts in every year of the run, as in §60 step 4's top-level `components`), and an entry not yet confirmed all raise the stage as their facts say.
- **A building's items held by a separate asset** (decided 2026-11-02, second round, 236-1): an item the building excludes because an `ACTIVE` separate asset holds it (§59B, `excludedItems`) does **not** raise the building's stage. It is judged as a component of the separate asset, whose own stage (`MOVABLE_ASSET`, and `MOVABLE_ASSET_LATER_ADDITION` where it applies) governs that asset's record: the stage belongs to the asset whose version is recorded. "Every requested year and every component is checked" (above) is about the asset being recorded and is unchanged.
- **A check above 15 % with a suggestion not yet followed** (decided 2026-11-02, second round, 236-4): `ABOVE_THRESHOLD` while a summed source still has `treatment` `DEDUCTIBLE` is a known incomplete state, like A1's Hausgeld flag. It raises the purchase to stage 2 (`ANSCHAFFUNGSNAHE_CHECK_OPEN`) from the year of the first summed source on. Once every summed source is classified `CAPITALIZED` on the check (§58B "the user follows the suggestion"), the fact ends, and the items carry their stage themselves (`ANSCHAFFUNGSNAHE_CAPITALIZATION`, `CAPITALIZED_ITEM`). The mapping's criteria and stages are unchanged, so `DE_RECORDING_STAGES@1` stays `@1` and its pinned hash stays as it is (the fact is one more way to meet an existing criterion; the years are derived in code, as for every criterion).
- **VC-X-27 (maintenance paid from the Hausgeld) is covered by A1:** until VC-X-27 is implemented, a purchase whose check carries an open `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` meets `ANSCHAFFUNGSNAHE_CHECK_OPEN` and is at least stage 2. After VC-X-27 (§58M) the flag names only unjudged lines; a cost line summed above 15 % keeps the purchase at stage 2 through 236-4 (the stage reads the flag and the summed sources unchanged). **A check not final for `WEG_STATEMENT_MISSING`** (decided 2026-11-05, question 2 of #269; Entscheidung des Projektinhabers, 2026-11-05; verbatim in §58M "As implemented (VC-X-27)", "Open questions of #269 (decided)"): „`WEG_STATEMENT_MISSING` erfüllt das bestehende Kriterium `ANSCHAFFUNGSNAHE_CHECK_OPEN`, also Stufe 2, ab dem ersten Jahr des Fensters, solange die Prüfung aus diesem Grund nicht final ist. Das ist dieselbe Logik wie in A1 für den Hausgeld-Hinweis: Die Summe ist bekannt unvollständig.“ So the check's `NOT_FINAL` reason `WEG_STATEMENT_MISSING` is a further way to meet `ANSCHAFFUNGSNAHE_CHECK_OPEN` (like 236-4): the purchase's active years from the first year of the check's window (the year of `economicTransferDate`) on, while the reason holds; once every statement of the read range is confirmed (the last year ended) the fact ends, and the purchase is stage 1 again if nothing else holds it. `PurchaseCheckFacts` gains `wegStatementMissingFrom` (that year, else `null`), read in the same snapshot (`depreciation-purchase-checks.ts`). **The mapping is unchanged:** `DE_RECORDING_STAGES@1`, its criteria and its pinned hash stay as they are (one more fact meeting an existing criterion, as 236-4).
- **Facts, never review states, decide:** an unconfirmed shorter-life entry is stage 3 („auch unbestätigt“). A `VOID` asset, entry or record raises nothing: it is not part of the schedule.

### What blocks at every stage (decided 2026-11-02)

- **Missing facts and unsupported methods stay blocking**, whatever stage is released. §60 step 4 is unchanged: every not-computable year refuses the record (`SCHEDULE_NOT_COMPLETE`). Releasing a stage never makes a component computable and never turns an unsupported method into a supported one: §59C's method reasons, `HISTORICAL_RULE_NOT_SUPPORTED` (§59A), §59D's `ACQUISITION_COST_UNCLASSIFIED`, §59F's `PERFORMANCE_DATE_MISSING` and `PERFORMANCE_SPANS_YEAR_END`, and §59G's reasons (Part 1's included) refuse at stage 3 as at stage 1.
- **§58E's statements replace neither evidence nor computation:** an acknowledgement or a confirmation clears exactly its own flag in the tax-year view (§58E). It never lowers a stage, never makes a component computable, never supplies a missing fact, and never stands in for a VERIFY point.
- **Open VERIFY flags** do not block a record by themselves (§60 open question 1, unchanged), and a released stage does not resolve them: a recorded version stores the flags that stood, and the year stays not final while they are open. An unconfirmed assumption never reads as released.

### `POST …/schedule-versions`: the stage check (§60, amended)

The order of checks of §60, with one step added:
1. `400`, all field errors at once; then, while recording is off, `409 RECORDING_NOT_ENABLED` before any data access (§60, unchanged: the stage is never derived while off);
2. the asset unknown or of another Realm → `404`;
3. `VOID` → `409 ASSET_NOT_ACTIVE`;
4. the schedule of the run, derived in the command's own snapshot: `409 SCHEDULE_NOT_COMPLETE` (unchanged);
5. **new: the stage**, in the same snapshot. Any year of the run whose stage is above `releasedStage` → **`409 CONFLICT`** with `reason = "STAGE_NOT_RELEASED"` and `details: { assetId, releasedStage, years: [{ year, stage, components: [{ componentId, kind, stage, criteria }] }] }`, listing every year above the released stage in ascending order, components by `componentId`;
6. §60's steps 5–9, unchanged.

- **The whole run is refused:** no version is recorded for the years of the run that would be at or below the released stage. An earlier `throughYear` whose years are all within the released stage can be recorded, as for step 4.
- **Why after step 4:** missing facts block at every stage (decided), so the person learns first what to supply, then what the installation has not released. Both are refusals, and neither writes anything.
- **Nothing written, idempotency:** as §60's refusals: no row, no AuditRecord, no `Idempotency-Key` stored, so the same key can be used again after a release.
- **Error:** `StageNotReleasedError` (`application/errors.ts`), mapped in `api/error-answers.ts`: `409 CONFLICT`, "The schedule contains years of a release stage that is not released in this installation.", `details` as above.

### The schedule read (§59A, §60, additively)

- **`recordingStage`:** `{ released: 1 | 2 | 3, rules: "DE_RECORDING_STAGES@1" }` beside `recordingEnabled`, shown whatever `recordingEnabled` says (A6). It describes the installation's setting only and confirms nothing about the figures.
- **`years[].stage`:** `{ stage, components: [{ componentId, stage, criteria }] }` for a year with a component, `null` otherwise.
- **`DEPRECIATION_STAGE_NOT_RELEASED`** (open year flag) on each year whose stage is above the released stage, `details: { stage, releasedStage, components: [{ componentId, kind, stage, criteria }] }`. It is raised beside the year's reasons and flags and replaces none of them, and it is shown while recording is off too. It adds no new state to `final`: the year cannot be recorded, so `DEPRECIATION_SCHEDULE_NOT_RECORDED` keeps it open anyway.
- **The tax-year view (§58C)** does not read the stage. Its `final` stays false for every year with AfA while nothing is recorded (§60).

### Recorded versions

- The `RECORDED` AuditRecord's metadata (§60) gains `{ releasedStage, stageRules: "DE_RECORDING_STAGES@1", years: [{ year, stage }] }`. No column, no migration, no part of `inputFingerprint` or of the reproduction (A3).
- A later lower setting, or a new version of the mapping, changes, flags or refuses no stored version.

### Tests the implementation must have (to be written with VC-X-45)

- **Config** (`config.test.ts`): unset → `1`; `1`, `2`, `3`; `""`, `0`, `4`, `01`, ` 1`, `two` → the start fails naming `DEPRECIATION_RECORDING_STAGE` without the value. Independent of the other switch: stage `3` with recording off starts, the read shows it, and `POST` answers `409 RECORDING_NOT_ENABLED`.
- **Registry:** `DE_RECORDING_STAGES@1`'s criteria and stages; not in `frozen-rules.test.ts`, not in a recorded version's rule versions; a test registry with another mapping changes no `inputFingerprint` and no figure.
- **The stage (pure):**
  - each criterion alone gives its stage;
  - combinations give the highest;
  - a purchase with an `UNREVIEWED`, a `NEEDS_REVIEW` or a `FROM_START` shorter-life entry is 3;
  - a year with a Loan interest component is 2, and 3 with a shorter-life entry as well;
  - A1: a running window alone gives 1, a `NOT_COMPUTABLE` check or an open `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED` gives 2;
  - a not-computable item still raises its years;
  - a component without a start raises every year of the run;
  - a `VOID` entry raises nothing.
- **The command** (PostgreSQL, the switch on in test-only construction):
  - released 1 and a run whose last year has an item → `409 STAGE_NOT_RELEASED` for the whole run, the item named; an earlier `throughYear` without it → `201`;
  - released 2 → `201`; released 2 with a shorter-life purchase → `409`;
  - a year both not computable and above the stage → `SCHEDULE_NOT_COMPLETE` first; with the fact supplied → `STAGE_NOT_RELEASED`;
  - nothing written on a refusal (the row counts of 0052's tables, `audit_record`, `idempotency_key`); the key reusable after the stage is raised;
  - an acknowledgement or a confirmation of §58E present changes no stage and no answer.
- **The read:** `recordingStage` with recording off and on; the flag on exactly the years above the released stage, none at released 3; `years[].stage`.
- **Compose smoke** (proposal): against the default `docker-compose.yml`, the read shows `released: 1`, and `POST` answers `409 RECORDING_NOT_ENABLED`.
- **Mutations** that must turn the tests red, each alone: the highest stage replaced by the first or the lowest; an unconfirmed entry skipped; years or components without a figure skipped; a refusal per year instead of for the whole run; the stage check before the recording switch (data read while off); the default changed from `1`; the stage put into `inputFingerprint`; `STAGE_NOT_RELEASED` raised before `SCHEDULE_NOT_COMPLETE`.

### As implemented (VC-X-45, stage 1)

The release stages above (VC-X-45), stage 1 prepared, with the owner's decisions 236-1, 236-2 and 236-4 of 2026-11-02 (second round; Entscheidung des Projektinhabers, 2026-11-02) applied in items 3, 4 and 9; **no productive enablement**: `DEPRECIATION_RECORDING_ENABLED` stays `false` by default and nothing here turns it on. No migration.

1. **The switch.** `DEPRECIATION_RECORDING_STAGE` (`config.ts`): exactly `1`, `2` or `3`, unset `1`, anything else fails the start naming the variable without its value. `main.ts` hands it to the record use case and the schedule read as `releasedStage` (no default); the start log reads `depreciation schedule recording: disabled, released stage 1`. Set while recording is off it is accepted and only shown (A6). Tests state both switches through `depreciationCommands(…, { recordingEnabled, releasedStage })` (stage `1` unless stated); since VC-X-141 (api-design §96A) through `testCommands` with `DEPRECIATION_RECORDING_ENABLED` and `DEPRECIATION_RECORDING_STAGE` as `config`.
2. **The mapping.** `DE_RECORDING_STAGES@1` (`domains/depreciation/rules/de-recording-stages.ts`), §60A's nine criteria with their stages, in a registry of its own (`RECORDING_STAGE_RULES`), not in `TAX_RULES`: not frozen (`frozen-rules.test.ts` unchanged), never in a version's rule versions or an `inputFingerprint`. Its hash is pinned in `infrastructure/hashing/recording-stages.test.ts` so that a change is `@2`. A criterion missing from a version, or no version on the day, counts as stage 3.
3. **The stage** (`recording-stage.ts`, pure): from the property-level schedule and its snapshot, over every component of every requested year, computable or not; a component without a start counts in every year of the run. A1's facts come from Taxation's check in the same snapshot (`infrastructure/postgres/depreciation-purchase-checks.ts`, `effectsOf`; `ScheduleRead.purchaseChecks`, read by the schedule source and the record command only, not by the tax-year view). A purchase whose check the snapshot does not give counts as `ANSCHAFFUNGSNAHE_CHECK_OPEN` (only a test read lacks it). A share reduction is a sale by the owner (`sellerPartyIds`) or a day on which the owner holds less than the day before; a row change keeping or raising the share is none. A component's criteria are judged per year: `SEVERAL_PURCHASES_PARTIAL_SALE` and the `ABOVE_THRESHOLD` fact of `ANSCHAFFUNGSNAHE_CHECK_OPEN` apply from a first year on (item 9), every other criterion in each year the component counts in. `MOVABLE_ASSET_LATER_ADDITION` is set on every component of the separate asset, so it covers the asset's active years.
4. **Excluded items (236-1).** An item the building excludes because an `ACTIVE` separate asset holds it (`excludedItems`) raises nothing on the building: no component of the building's years, no `kind: "EXCLUDED_ITEM"` (the kind is gone; components are `ACQUISITION` or `CAPITALIZED_ITEM`). It is judged on the separate asset, whose own components keep `MOVABLE_ASSET` (and `MOVABLE_ASSET_LATER_ADDITION`). Without an `ACTIVE` link the item is the building's again (`CAPITALIZED_ITEM`). The earlier cautious reading (the item counted in the building's years as `EXCLUDED_ITEM`) is withdrawn.
5. **The command.** Step 5 of §60A, after `SCHEDULE_NOT_COMPLETE` and before §60's steps 5–9 (so also before `412` and the no-op): `StageNotReleasedError` → `409 CONFLICT`, `reason: "STAGE_NOT_RELEASED"`, `details: { assetId, releasedStage, years: [{ year, stage, components: [{ componentId, kind, stage, criteria }] }] }` with every component of each year above the stage. The refusal rolls the record's transaction back: no row, no AuditRecord, no `Idempotency-Key`. The `RECORDED` AuditRecord's metadata gains `releasedStage`, `stageRules` and `stageYears: [{ year, stage }]` (named `stageYears`, since `years` already holds the amounts).
6. **The read.** `recordingStage: { released, rules: "DE_RECORDING_STAGES@1" }`; `years[].stage`: `{ stage, components: [{ componentId, stage, criteria }] }` or `null`; the open flag `DEPRECIATION_STAGE_NOT_RELEASED` with `details: { stage, releasedStage, components }` on each year above the released stage, counted in `review.open`, whether recording is on or off. At the owner level the stage is the asset's (from the property level). No figure, reason, status or other flag changes.
7. **ACC8.** The Einbauküche no longer raises ACC8's building (236-1; asserted in `phase-8-acceptance.e2e.test.ts`: no kitchen component in the building's 2027 stage, the kitchen's own read `MOVABLE_ASSET`, stage 2). Its acceptance test (`phase-8-acceptance.test-support.ts`) and `tax-year-afa.e2e.test.ts` still state `releasedStage: 2` (test-only), because stage 1 does not suffice for what they record: the building's own capitalised items (`CAPITALIZED_ITEM` from 2026 or 2027, Loan interest in `loan-interest-capitalized.e2e.test.ts`), the separate asset itself (`MOVABLE_ASSET`), and in `tax-year-afa.e2e.test.ts` the repair's check above 15 % before its suggestion is followed (236-4). Every figure is unchanged. The reproduction support (`depreciation-reproduction.test-support.ts`) and the record-path tests that are not about stages state `3`.
8. **Not done here:** the compose smoke (a proposal in the tests above) is not added; `docker-compose.yml` and the `Dockerfile` set neither switch, so the defaults apply (recording off, stage 1).
9. **The decisions 236-2 and 236-4** (`recording-stage.ts`; tests in `recording-stage-decisions.test.ts` and `infrastructure/postgres/depreciation-recording-stage-decisions.test.ts`). **236-2:** `SEVERAL_PURCHASES_PARTIAL_SALE` applies to the owner's purchase components only from the year of the owner's first share reduction on: a sale by the owner counts in the year of its `economicTransferDate`, else of its `contractDate` (no transfer precedes the contract); a reduced row counts in the year of the day after its `validUntil`. Before it the purchases are judged each for itself (236-3: several purchases without a reduction stay stage 1, unchanged). **236-4:** a purchase whose check is `ABOVE_THRESHOLD` while one of its summed sources (the check's `sources`, the lower bound's list of §59F, as VC-X-38 left `effectsOf`) is not yet `CAPITALIZED` meets `ANSCHAFFUNGSNAHE_CHECK_OPEN` from the earliest `taxYear` of the summed sources on (the earliest of `affectedYears`, or earlier where a straddling source, never suggested as a whole, comes first). `PurchaseCheckFacts` gains `summedSources: [{ taxYear, treatment }]`, read in the same snapshot. Once every summed source is `CAPITALIZED` the fact ends and the items carry their own stage (`CAPITALIZED_ITEM`, `ANSCHAFFUNGSNAHE_CAPITALIZATION`). **The mapping is unchanged:** `DE_RECORDING_STAGES@1`, its nine criteria and its pinned hash stay as they are (the fact meets an existing criterion; the years are derived in code). **Reading (cautious, confirmed by the owner on 2026-11-02, third round, decision 2:** „`DISTRIBUTED_82B` zählt bei 236-4 wie `DEDUCTIBLE`. … So wie umgesetzt.“**):** a summed source classified `DISTRIBUTED_82B` (also counted by the check, §58B) counts as not followed like `DEDUCTIBLE`; distributed maintenance is still not capitalised, and a suggestion not followed stays not followed however many years the deduction runs. **The year of the first reduction** (236-2 as implemented here) is narrowed by the owner's decision 3 of the third round: only a reduction at which more than one purchase of the owner is active starts the criterion (implemented by #246, VC-X-45 follow-up 2: item 10).
10. **The decisions of the third round** (Entscheidung des Projektinhabers, 2026-11-02; VC-X-45 follow-up 2; `recording-stage.ts`; tests in `recording-stage-decisions.test.ts` and `infrastructure/postgres/depreciation-recording-stage-layers.test.ts`). **Decision 3:** `SEVERAL_PURCHASES_PARTIAL_SALE` applies to the owner's purchase components from the year of the owner's first share reduction (as in 9: a sale by the owner, or the day after a reduced row) **at which more than one purchase of that owner is active**; a reduction while one purchase is active starts nothing, and a later purchase does not reach back to it. **"Active" as read here** (the reading of "VC-X-45 follow-up 2"), from the facts the derived schedule already gives per owner part of a purchase component (no new fact, no change to the schedule): an owner part of the Party with `acquiredShare` above 0 (it bought a share, §28.1A; a part whose share did not increase is no layer) whose `tenure.from` (the economic transfer) is on or before the reduction day and whose `tenure.lastDay`, if any, is not before the day before it (not wholly sold before the reduction; a part this very reduction ends still counts). The tenure is the schedule's (§28.1A, `PRO_RATA_ALL_COMPONENTS`): on the row model the database enforces (one row per owner and day) a purchase stays active while the owner's holding continues from its transfer, and ends only when the owner holds nothing. A reduction on the day of the second purchase's transfer counts it as active. A part whose start or last day the schedule does not know (`TRANSFER_DATE_MISSING`; a not-computable component has no `lastDay`) counts as active (the cautious reading). **Decision 2:** `DISTRIBUTED_82B` counts like `DEDUCTIBLE` (the reading of 9, confirmed; no change, pinned by a test). `openProposalFrom` returns `null` explicitly for a check `ABOVE_THRESHOLD` without a summed source (before, `every` on the empty list already gave `null`; the guard makes it explicit). **The mapping is unchanged:** `DE_RECORDING_STAGES@1`, its criteria and its pinned hash stay as they are; no migration, no route, no figure changes.

### Superseded by the decisions of 2026-11-02, second round (to implement: VC-X-45 follow-up)

Stage 1 as implemented above stays in force until the follow-up lands; nothing here changes code. Each point names what it replaces:
1. **236-1, excluded items** (replaces "As implemented" 4): the building no longer counts an item a separate asset holds (no `kind: "EXCLUDED_ITEM"` component in the building's years, no `MOVABLE_ASSET` from it); the separate asset's own components keep their criteria. ACC8's building is then judged on its own components only: the owner's decision expects stage 1 from 2027 („ACC8 bleibt damit ab 2027 auf Stufe 1“). The follow-up states ACC8's stage per year and asset from its facts, and names any year that another criterion of the building (a capitalised item, `CAPITALIZED_ITEM`) still raises, rather than forcing a stage.
2. **236-2, the years of `SEVERAL_PURCHASES_PARTIAL_SALE`** (replaces this spec's reading of every active year, which "As implemented" 3 follows): only the active years from the year of the owner's first share reduction (a sale by the owner or a day on which the owner holds less than the day before, as "As implemented" 3 defines it) on. The years before are judged per purchase (stage 1 unless another criterion applies).
3. **236-3, confirmed:** several purchases of one owner without a share reduction stay stage 1 (already so; the follow-up keeps its test).
4. **236-4, `ABOVE_THRESHOLD` with a suggestion not yet followed** (new; A1 as implemented does not raise it): `ANSCHAFFUNGSNAHE_CHECK_OPEN` on the purchase from the year of the first summed source on while a summed source is still `DEDUCTIBLE`, read from Taxation's check in the same snapshot (`depreciation-purchase-checks.ts`, `effectsOf`), as A1's facts are.
5. **236-5, the release criteria:** docs only (`freigabe-afa-erfassung.md`); no code.

**Tests the follow-up must have:** an excluded item leaves the building's stage as without it, and the separate asset's own read and record still carry `MOVABLE_ASSET`; ACC8's stages per year and asset (the e2e and the acceptance test state the released stage they need, with the reason in a comment); `SEVERAL_PURCHASES_PARTIAL_SALE` absent before the year of the first reduction and present from it, for a sale and for a reduced row; several purchases without a reduction stage 1; `ABOVE_THRESHOLD` with one summed source still `DEDUCTIBLE` → stage 2 from the year of the first summed source and not before; all followed → the purchase no longer raised by the fact, the items stage 2 by their own criteria; `NOT_ABOVE_THRESHOLD` and a running window alone → stage 1 (A1 unchanged); `DE_RECORDING_STAGES@1`'s pinned hash unchanged. **Mutations** (each alone): an excluded item counted again; `SEVERAL_PURCHASES_PARTIAL_SALE` in every active year; the `ABOVE_THRESHOLD` fact ignored, or applied to every active year of the purchase, or kept after every source is followed.

### Decided on 2026-11-02, third round: what follows (VC-X-45 follow-up 2)

**Implemented by #246** (VC-X-45 follow-up 2; "As implemented" 10); the decisions below are unchanged. Productive recording stays disabled, only stage 1 shipped. Decisions (Entscheidung des Projektinhabers, 2026-11-02):
1. **Decision 1, ACC8 from 2027: confirmed, no change.** „ACC8 bleibt ab 2027 auf Stufe 1“ (236-1) meant the effect of the excluded item only. ACC8's building carries its own capitalised items from 2027 (`CAPITALIZED_ITEM`, stage 2), so its 2027 stays stage 2, as "As implemented" 7 states and the acceptance tests assert (`releasedStage: 2`, test-only). `DE_RECORDING_STAGES@1` and its mapping stay unchanged.
2. **Decision 2, `DISTRIBUTED_82B` like `DEDUCTIBLE` under 236-4: confirmed, no change** ("As implemented" 9, the cautious reading, is the decision). Its existing test stands.
3. **Decision 3, the start of `SEVERAL_PURCHASES_PARTIAL_SALE`** (narrows 236-2 as implemented in "As implemented" 3 and 9): the criterion applies to the owner's purchase components from the year of the owner's **first share reduction at which more than one purchase of that owner is active**. A reduction while only one purchase of the owner is active does not start it (with one purchase there is nothing to split pro rata), nor does a later purchase reach back to it (a later purchase is a new layer). The reduction is defined as in "As implemented" 3 and 9 (a sale by the owner, in the year of its `economicTransferDate`, else its `contractDate`; a reduced row, in the year of the day after its `validUntil`). **The reading taken here** of "active": a purchase component of the owner that has begun on the day of the reduction (its economic transfer on or before that day) and has not ended (not wholly sold before it); the follow-up names it in the code and asks the owner where a case falls between. Several purchases without such a reduction stay stage 1 (236-3, unchanged). The mapping's criteria and stages are unchanged: `DE_RECORDING_STAGES@1` stays `@1`, its pinned hash too (the years are derived in code).

**Tests the follow-up must have** (in `recording-stage-decisions.test.ts` and its repository test): an owner with one purchase who sells a part in 2026 and buys a second share in 2027, with no later reduction → `SEVERAL_PURCHASES_PARTIAL_SALE` in no year (both purchases stage 1 unless another criterion applies); the same owner reducing again in 2028 → the criterion from 2028 on and not in 2026 or 2027; two purchases active at a reduction in 2027 → from 2027 on (236-2 unchanged); each for a sale and for a reduced row; a reduction on the day of the second purchase's transfer, by the reading above; several purchases without a reduction → stage 1 (236-3); `DE_RECORDING_STAGES@1`'s pinned hash unchanged; the record command's `409 STAGE_NOT_RELEASED` `details` naming the criterion only in its years; unchanged money sums of the schedule; no AuditRecord from a read; Realm isolation. **Mutations** (each alone): the first reduction counted whatever the number of active purchases (236-2 as implemented now); a later purchase reaching back to an earlier reduction; the criterion in every active year.

### Not in VC-X-45 (pointers)

- Releasing stage 2 or 3: each needs its own documented owner decision (above), one entry per stage in `docs/development/freigabe-afa-erfassung.md` once that stage's criteria are met (decided 2026-11-02, second round, 236-5; "Releasing stage 2 or 3" below). Enabling recording: §60 "Turning it on".
- A stage per Realm, a stage in the tax-year view, re-versioning recorded versions: not proposed.

### Releasing stage 2 or 3 (decided 2026-11-02, second round, 236-5)

- **One owner decision per stage, in the release protocol** `docs/development/freigabe-afa-erfassung.md`, **never a calendar date.** Each stage has its checklist there; the decision is taken only when every point of it is met, with the evidence of each point named, and the note of A5 for every written confirmation. Releasing stage 2 does not release stage 3.
- **Stage 1** is released by the first enablement of recording (§60 "Turning it on"). **VC-X-41 Part 2 lands before it** (Entscheidung des Projektinhabers, 2026-11-02, §59G "Decided on 2026-11-02 (chat): what follows for Part 2"): not for its cases, which stay stage 3, but because it changes `shorterUsefulLife.fromEvidenceYear` and `subsequentCostRate.shorterLife`, which freeze at that enablement.
- **Stage 2** needs: VC-X-27, VC-X-36 and VC-X-38 implemented; a stage-1 year recorded productively; the owner's real annual statement (Jahresabrechnung) run through phases 6 to 8; the written confirmation of questions 14 to 17 and 23 of the tax review.
- **Stage 3** needs: VC-X-41 implemented in both parts; questions 8, 9, 11 and 12 answered in writing; the advisor's written confirmation of §59G's open questions 2 (the switch from January) and 11 (the residual value when the declared AfA differs), decided by the owner on 2026-11-02;
 a sample case (Musterfall) with its expected result green, as the report recommends under G. **It presupposes stage 2's criteria** (decided by the owner on 2026-11-02, third round: „Stufe 3 setzt die Kriterien von Stufe 2 voraus, ja.“): a released stage 3 also records every stage-2 year, so stage 2's checklist is met first.
- Then, as above: the operator's setting of `DEPRECIATION_RECORDING_STAGE` and a restart. A stage released is recorded in this section and in `docs/development/phase-8-plan.md` too.

### Still open (owner)

1. ~~The release decisions for stages 2 and 3~~ **decided 2026-11-02, second round (236-5):** the criteria above; the decisions themselves are taken later, one per stage, in the release protocol.
2. ~~The years `SEVERAL_PURCHASES_PARTIAL_SALE` applies to~~ **decided 2026-11-02, second round (236-2):** from the year of the first share reduction on (to implement: VC-X-45 follow-up).
3. ~~**ACC8 from 2027**~~ **decided 2026-11-02, third round (decision 1): the reading taken here is confirmed**; 2027 stays stage 2 and the mapping is unchanged („Mein Satz meinte nur die Wirkung des ausgeschlossenen Items.“). The question was (raised by recording 236-1): the decision expects ACC8 to stay at stage 1 from 2027; ACC8's building also holds capitalised items (`CAPITALIZED_ITEM`, stage 2) from 2027. Does „ACC8 bleibt ab 2027 auf Stufe 1“ refer to the excluded item's effect only (the reading taken here), or should the building's 2027 be stage 1 as a whole?

---

# 60B. Recorded Versions with a Purchase Part (VC-X-119, implemented: migration 0087)

**Status:** implemented (VC-X-119, migration 0087; see "As implemented" below), as decided (Entscheidung des Projektinhabers, 2026-12-23: open questions 1–4 as proposed; see "Decided" below). The project owner decided on the code PR of §59J (#574) that recording a run with a purchase part stays refused until a spec says how the part lies in a recorded version, and that this is a prerequisite of stage 3 (`docs/development/freigabe-afa-erfassung.md`, „Versionen mit Kaufpreisanteil erfassbar“; backlog VC-X-119). This section is that spec. It releases nothing: recording stays off, stage 3 stays locked, and no switch moves.

**What it amends:** §60 ("What a version stores", "Reproducible", the start check of the stored rows, "In the database"), §59J "As implemented" 9 (the refusal `PURCHASE_PART_NOT_RECORDABLE` goes). **Unchanged guarantees:** every figure of the schedule and of the view; the fingerprints of every asset without a purchase part; every stored version (none can hold a part, because none could be recorded); the stage of a part (stage 3, §59J decided question 6 and "As implemented" 8); the flags of a part (`PURCHASE_PART_TO_VERIFY` stays open, so a year with a part is still not final after recording: recording clears no flag, §60 "Flags"); Realm isolation; append-only versions.

## The decided basis (verbatim)

> 1. **Erfassen mit Kaufpreisanteil abgelehnt (`PURCHASE_PART_NOT_RECORDABLE`), eigene Spezifikation vor der Freigabe von Stufe 3:** ja. Die Ablehnung steht hinter der Stufenprüfung, ist heute also nicht erreichbar, und genau so soll es bleiben, bis die Spec sagt, wie der Anteil in einer erfassten Version liegt. Dazu eine Backlog-Zeile und ein Eintrag in `freigabe-afa-erfassung.md` als Voraussetzung von Stufe 3, damit die Lücke beim Freigabeschritt nicht übersehen wird.

(Entscheidung des Projektinhabers, 2026-12-22, point 1 of the code PR of §59J.)

## As the code stands (main b873594)

- **The live derivation knows the part.** `domains/depreciation/version-inputs.ts` turns a purchase part into a `VersionComponent` of `kind: 'PURCHASE_PART'` with the item fields `null` and a `purchasePart` block: `acquisitionId`, `allocationId`, `allocationReviewState`, `purchasePrice`, `totalAllocableAmount`, `amount`, `remainingUsefulLifeMonths`, `remainingUsefulLifeBasis`. `version-fingerprint.ts` hashes that block (only on a part, so no other fingerprint moved). The comparison of a live schedule with a version therefore already sees a part.
- **Recording refuses it.** `version-record.ts` refuses a run whose years up to `throughYear` hold a part, `SCHEDULE_NOT_COMPLETE` with the component reason `PURCHASE_PART_NOT_RECORDABLE`, after the stage check (step 5 of §60A), so the refusal is not reached while stage 3 is locked.
- **The recomputation does not know it.** `version-compute.ts` (`computeVersionEntries`) recomputes `ACQUISITION` and `CAPITALIZED_ITEM` components only: a stored part would be dropped, and the version would read `RECORDED_VERSION_NOT_REPRODUCIBLE` (`ENTRIES_DIFFER`).
- **The rate is not in the version model.** `PartRateKind` (`version-model.ts`) is `BAND | SHORTER_USEFUL_LIFE | USEFUL_LIFE`; the part's rate is `REMAINING_USEFUL_LIFE` with `12/R` from the months (`purchase-part.ts`), and `useful_life_years` of migration 0052 holds 1–99 years, not months.
- **The rows cannot hold it.** `depreciation_schedule_version_component` (migration 0052) has `kind IN ('ACQUISITION', 'CAPITALIZED_ITEM')`, `rate_kind IN ('BAND', 'SHORTER_USEFUL_LIFE', 'USEFUL_LIFE')` and no column for the part's amount, its position on the allocation or the remaining life.
- **The part's basis follows the building rule.** `purchase-part.ts` takes the excluded cost categories, the allowed allocation review states and the cost classification from `buildingRuleOn(registry, startYear)` (`DE_AFA_BUILDING_LINEAR`), but a version of a separate asset names only the movable rule (`version-inputs.ts`: `SEPARATE_ASSET` → `movableRuleOn`). A change of the building rule would move a stored part's basis without any stored rule reference to show it.
- **Not in the inputs today:** the costs counted in the part's basis. The part's basis follows the building's formula with the costs (§59J rule 3), but the version inputs name the costs only on the `ACQUISITION` component, which lies in the building's schedule, another asset.

## The rule (proposal)

1. **A version may hold purchase parts.** The refusal `PURCHASE_PART_NOT_RECORDABLE` is removed. A run with a part passes the same steps as any other (§60, §60A): every component computable, the stage released (stage 3 for a part), something to record, coverage never shrinking.
2. **The component row** of a part, in `depreciation_schedule_version_component` (open question 1):
   - `kind` `PURCHASE_PART`; `component_id` `PURCHASE_PART:<acquisitionId>` (§59J "As implemented" 5); `start_method` `MONTH_OF_ACQUISITION`, `start_date` the buyer's `economicTransferDate`, `start_month` its month;
   - the purchase facts in the existing columns: `acquisition_id`, `purchase_price`, `allocation_id`, `allocation_review_state`, `total_allocable_amount`;
   - new columns, set exactly on a part (a CHECK: all set when `kind = 'PURCHASE_PART'`, all `NULL` otherwise): `movable_part_position` (1–10, the part's row on the allocation, migration 0086), `movable_part_amount` (money, > 0), `remaining_useful_life_months` (1–1188), `remaining_useful_life_basis` (text, 1–500);
   - `rate_kind` gains `REMAINING_USEFUL_LIFE`; `useful_life_years` stays `NULL` on a part (the rate comes from the months);
   - the counted costs of the part's basis in the existing `counted_cost_ids` and `counted_costs_total`, the excluded ones in `excluded_cost_ids` and `excluded_costs_total` (open question 2);
   - the item columns stay `NULL`.
3. **A foreign key** from (`allocation_id`, `movable_part_position`) to `land_building_allocation_movable_part` (its key, migration 0086), so a version names the very part it used; the part is frozen (0086), so the reference never moves.
4. **The owner parts, the entries, the years and the flags** are stored as for every other component (§60): one owner part per buyer (part key `OWNER:{partyId}`), its still-held fractions, its entries per year. No new row kind.
5. **The inputs and the fingerprint:** the `VersionComponent` of a part gains `positionOnAllocation` and, under open question 2, the counted and excluded cost ids and totals; the version's rules gain the building rule of rule 9. Its fingerprint covers them (they are inputs of the figure). This changes the input fingerprint of a separate asset with a part, and only of such an asset; no version holds one, so no stored version reads changed.
6. **The recomputation:** `computeVersionEntries` recomputes a stored part from its stored inputs alone, with §59J's arithmetic exactly as `purchase-part.ts` computes it: **1/R per month** (12/R a year) from `start_month` up to the last month `start + R − 1`; after a sale of part of the share the step of month m is `(1 − used)/(L − m + 1)` (used: the cumulative share so far, L: the last month), times the still-held fraction, as `stepOf`; cut at the owner's last day; cumulative rounding as §59A. The reproduction check (§60 "Reproducible") then holds for a version with a part, as for every other, edge case 3 included.
7. **`calculationVersion` stays 1** (open question 3): no figure of a stored version changes, and no stored version holds a part.
8. **The read** of a version (§60 "Response") shows a part's component with the same fields as the schedule read (§59J): `kind` `PURCHASE_PART`, the basis, the start, the rate `REMAINING_USEFUL_LIFE` with `remainingUsefulLife.months`, and the purchase facts. Additive: no existing field changes.
9. **The building rule of the part's start year is a rule of the version.** A version of a separate asset with a part stores, beside the movable rule's references, the building rule version of each part's start year (`DE_AFA_BUILDING_LINEAR@n`, its `ruleVersionHash`, first and last year the start year) in its rule rows (§60 "What a version stores"), because the part's basis takes its cost policy from it. The start check (`tax-rule-check.ts`) then checks it as every stored reference; the recomputation (rule 6) reads the cost policy from exactly that version; the live input fingerprint of such an asset covers it too (rule 5), so a change of the building rule reads `RULE_VERSION`. The other references are stored as before (`DE_AFA_MOVABLE_LINEAR@1`, `DE_RECORDING_STAGES@2`).
10. **`down`** of the migration is refused while a stored component of `kind` `PURCHASE_PART` exists; without one it restores 0052's CHECKs verbatim and drops the new columns and the foreign key.

## Edge cases (proposal)

1. **A part recorded, then the allocation superseded** (§28, a new allocation with or without the part): the version keeps its rows; the live schedule's component differs (another `allocationId`, or no part), so the years it reaches read `DEPRECIATION_CHANGED_SINCE_RECORDED`, change `INPUTS_CHANGED` or `REMOVED`.
2. **A cost of the purchase changed after recording:** under open question 2 (proposal) the counted costs are inputs, so the years from the part's start read changed even when the rounded basis stays; without them, only a change of the basis shows.
3. **A buyer's share sold after recording:** the still-held fractions change, so the years from the month of the sale read changed (§60 "What counts as a change"), as for a purchase.
4. **A version with a part and a later addition to the same asset** (§59H, the S-F1 case): both components are stored; the addition's inputs carry `details.purchasePartAcquisitionId` as today, and `ADDITION_OWNER_START_TO_VERIFY` stays informative.
5. **Two parts of two Acquisitions on one asset** (two buyers buying into the same kitchen at different times): two components, `PURCHASE_PART:<acq1>` and `PURCHASE_PART:<acq2>`, each with its own row and owner parts.
6. **A part whose asset became void after recording** (`PURCHASE_PART_ASSET_VOID`): the live component is not computable; the years read changed. The version keeps its rows.

## Effect on existing clients and tests

- No existing field changes. The version read gains a component kind and fields on it; a client that lists components shows one more.
- Tests that expect the refusal `PURCHASE_PART_NOT_RECORDABLE` (from #574) change to a recorded version; the test of the refusal behind the stage check becomes a test that a run with a part is refused `STAGE_NOT_RELEASED` while stage 3 is locked, and recorded when a test registry releases stage 3.
- The fingerprint of a separate asset with a part changes once (rule 5): tests pinning such a fingerprint change, with a comment.

## Tests the implementation needs

1. **Round trip:** a run with a part recorded under a test registry that releases stage 3 reads back with the same entries, and recomputes to them (`reproducible: true`).
2. **Every stored fact:** each new column and each reused one holds the value of the live inputs; a change of each (amount, months, basis text, position, allocation, a counted cost) makes the years from the start read changed.
3. **Schema past the repository:** the CHECK refuses a part without one of its columns, and an item or purchase with one of them; the counter-check that each allowed row passes. The foreign key refuses a position the allocation does not have.
4. **Stage:** while stage 3 is locked, a run with a part is refused `STAGE_NOT_RELEASED`; the refusal `PURCHASE_PART_NOT_RECORDABLE` is gone.
5. **Edge cases 1–6.**
6. **`down` then `up`:** refused with a stored part; without one, 0052's CHECKs back verbatim, existing rows untouched, `up` again.
7. **The building rule:** a version with a part names the building rule of the part's start year with its hash; a test registry with that rule's hash changed is refused by the start check, and the reproduction reads it as `RULE_HASH_CHANGED`.
8. **Unchanged:** every asset without a part keeps its fingerprints (the e2e suite's recorded versions compare `UNCHANGED`).

## Mutations

Each applied alone must turn a test red:

1. the recomputation drops the part (as today);
2. the part's monthly step as 1/(12 × years) instead of 1/R, and, separately, a fixed 1/R after a partial sale instead of `(1 − used)/(L − m + 1)`;
3. `movable_part_amount` not stored (the live amount used in the comparison);
4. the counted costs left out of the fingerprint (under open question 2);
5. the CHECK loosened to allow an item with `remaining_useful_life_months`;
6. the refusal `PURCHASE_PART_NOT_RECORDABLE` kept;
7. the building rule left out of the version's rules (test 7 turns red).

## Migration

The next free number at implementation: CHECKs of 0052 widened (`kind`, `rate_kind`), four columns, the CHECK of rule 2, the foreign key of rule 3; `down` as rule 10.

## Release note

None: recording stays off and stage 3 locked; nobody can record a part until the owner releases stage 3.

## Open questions

1. **Where the part's facts lie: columns on the component row, or a table of their own?**
   - **Proposal:** four columns on `depreciation_schedule_version_component`, with a CHECK that they are set exactly on a part, as the item's and the purchase's fields lie there today (§60, AGENTS.md §28: rows, no blob).
   - **Alternative:** a table `depreciation_schedule_version_purchase_part` keyed by (version, component). Cleaner row, one more join on every read of a version, and a second place to check for completeness.
2. **Do the costs counted in the part's basis become inputs of the part?**
   - **Proposal:** yes, the counted and excluded cost ids and totals, as on a purchase. A cost voided after recording then flags the part's years even when the rounded basis does not move, which is what §60 "What counts as a change" says for a purchase.
   - **Alternative:** no; only the basis amount is an input. Smaller, and the live fingerprint of a part does not change now; but a cost change that keeps the rounded amount goes unseen.
3. **`calculationVersion`:** stays 1 (proposal; no stored figure changes, given rule 9) or rises to 2 (alternative; marks every version recorded after the change, at the price that every stored version is then compared, never recomputed, §60).
4. **When the code is built:** now, before stage 3 is due (proposal: so the prerequisite in `freigabe-afa-erfassung.md` is met when the owner looks at stage 3), or only when stage 3 is next considered (alternative: nothing records a part until then).

### Decided (Entscheidung des Projektinhabers, 2026-12-23)

All four open questions as proposed. The owner's words, verbatim:

> Die §60B-Spezifikation habe ich gelesen. Alle vier wie vorgeschlagen:
>
> 1. **Spalten auf der Komponentenzeile mit CHECK**, keine eigene Tabelle. So liegen heute auch die Posten- und Erwerbsfelder; eine zweite Tabelle brächte einen Join und eine zweite Vollständigkeitsprüfung ohne Gewinn.
> 2. **Die gezählten Kosten werden Eingaben des Anteils**, mit Ids und Summen wie beim Erwerb. Eine Kostenänderung, die den gerundeten Betrag nicht bewegt, muss trotzdem sichtbar werden; das ist die Regel von §60 für den Erwerb, und der Anteil folgt derselben Formel.
> 3. **`calculationVersion` bleibt 1.** Keine gespeicherte Zahl ändert sich, keine Version trägt einen Anteil. Regel 9, die Gebäuderegel des Startjahres als Regelbezug der Version zu speichern, ist richtig und notwendig; ohne sie wäre die Kostenpolitik des Anteils in der Version unsichtbar.
> 4. **Jetzt bauen**, nicht erst bei Stufe 3. Die Live-Ableitung kennt den Anteil, die Nachrechnung lässt ihn fallen; dieser Zustand soll nicht liegen bleiben. Der Code-PR kommt nach dem Merge von #575 mit eigenem Go, wie üblich.

1. As proposed: four columns on `depreciation_schedule_version_component` with a CHECK, no table of their own.
2. As proposed: the counted and excluded cost ids and totals are inputs of the part, as on a purchase.
3. As proposed: `calculationVersion` stays 1; rule 9 (the building rule of the part's start year as a rule of the version) is confirmed as necessary.
4. As proposed: built now, not at stage 3. The code PR needs its own go after this spec is merged. Recording stays off and stage 3 stays locked; this decision releases nothing.

### As implemented (VC-X-119)

Paths relative to `services/de-backend/src/`. Productive AfA recording stays **disabled**, no stage is released, stage 3 stays locked; nothing of `DEPRECIATION_RECORDING_ENABLED` or `DEPRECIATION_RECORDING_STAGE` moved. No rule version changed (no pin moved).

1. **Rule 1:** the refusal `PURCHASE_PART_NOT_RECORDABLE` is removed from `domains/depreciation/version-record.ts`. A run with a part passes the steps of every other run; while stage 3 is locked it is refused `STAGE_NOT_RELEASED` (`domains/depreciation/version-purchase-part.test.ts`).
2. **Migration 0087** (`infrastructure/postgres/migrations/0087_schedule_version_purchase_part.ts`), rules 2, 3 and 10: 0052's `kind` CHECK gains `PURCHASE_PART`, the `rate_kind` CHECKs of the component and of the owner part gain `REMAINING_USEFUL_LIFE`; four columns `movable_part_position` (1–10), `movable_part_amount` (> 0, scale ≤ 2), `remaining_useful_life_months` (1–1188), `remaining_useful_life_basis` (1–500); the CHECK `depreciation_schedule_version_component_purchase_part_fields` (on a part all four set, `rate_kind` `REMAINING_USEFUL_LIFE` and `useful_life_years` `NULL`; on every other row all four `NULL` and never that rate); 0052's `acquisition_fields` CHECK widened so a part carries the purchase columns without `building_amount` and the shorter-life review state, and the item columns `NULL`; 0054's `cost_classifications` CHECK widened to a part; the foreign key `depreciation_schedule_version_component_movable_part_fk` (`allocation_id`, `movable_part_position`) → `land_building_allocation_movable_part`. `down` refused while a component of `kind` `PURCHASE_PART` exists; without one it restores the replaced CHECKs verbatim and drops the columns and the foreign key. No backfill (no stored version holds a part). Tests past the repository, each guard with its counter-check, and `down`/`up`: `infrastructure/postgres/schedule-version-purchase-part-schema.test.ts`.
3. **The rows** (`infrastructure/postgres/depreciation-schedule-version-rows.ts`): a part's purchase facts in the existing purchase columns, its own in the four new ones; read back into the same `purchasePart` block (round trip: `infrastructure/postgres/schedule-version-purchase-part-repository.test.ts`, every stored column equal to the live inputs).
4. **Rule 5 and decided question 2:** the `purchasePart` block of `VersionComponent` (`domains/depreciation/version-model.ts`) gains `positionOnAllocation` and the counted and excluded cost ids and totals and the cost classification ids, computed with the part's basis (`domains/depreciation/purchase-part.ts`); the fingerprint covers them, the totals in cents as text (`version-fingerprint.ts`). The component's and the owner parts' rate kind is `REMAINING_USEFUL_LIFE` (`version-inputs.ts`). A cost changed without moving the rounded basis reads the years from the part's start changed.
5. **Rule 6:** `computeVersionEntries` rebuilds a stored part as an item series of its own with `remainingLifeRate` (`version-compute.ts`), the very function the derivation uses: 1/R a month from `start_month` to `start + R − 1`, the step `(1 − used)/(L − m + 1)`. The stored inputs recompute to the derivation's entries to the cent for every `throughYear`, a partial sale included.
6. **Rule 9:** the building rule of each part's start year is a rule row of the version (`version-inputs.ts`, first and last year the start year, merged with an equal version). The start check (`infrastructure/postgres/tax-rule-check.ts`, unchanged) reads it as every stored reference; a registry with that rule changed in place is refused at start and reads `RULE_HASH_CHANGED` in the reproduction; the live fingerprint from the part's start year reads `RULE_VERSION`. The recomputation itself does not need the rule's cost policy, since the part's amount and its counted and excluded costs are stored in the version (rule 1): the rule acts through the start check, the reproduction and the fingerprint (the review of #577, note 1).
7. **Rule 8:** the version read (`api/depreciation-schedule-versions.ts`) shows a part's component with `kind` `PURCHASE_PART`, the basis, the start, the rate `REMAINING_USEFUL_LIFE`, `remainingUsefulLife` (`months`, `basis`) and the purchase facts (`acquisitionId`, `allocationId`, `allocationReviewState`, `positionOnAllocation`, `purchasePrice`, `totalAllocableAmount`, `allocatedAmount`, `countedCosts`, `excludedCosts`, `costClassificationIds`). Additive; no existing field changes.
8. **Rule 7:** `calculationVersion` stays 1. The fingerprints of every asset without a part are unchanged (the whole suite, the e2e recorded versions `UNCHANGED`).
9. **Edge cases 1–6:** `domains/depreciation/version-purchase-part.test.ts` against a version through 2035. Edge case 4 checks what this section says (both components stored, the addition naming the part's Acquisition). A version with a later addition (§59H) does not yet reproduce, with or without a part: the recomputation rebuilds an addition without its rate (`addition: null`). That is the open stage-3 prerequisite „Versionseingaben tragen `role`“ in `docs/development/freigabe-afa-erfassung.md` (VC-X-101), not a deviation of this section.
10. **Mutations** (each applied alone, the files restored from a copy): 1 (the recomputation drops the part), 2 (12 × years months instead of R), 3 (`movable_part_amount` not stored), 4 (the counted costs out of the fingerprint), 5 (the CHECK allowing an item with `remaining_useful_life_months`), 6 (the refusal kept) and 7 (the building rule out of the version's rules) each turn a test red. The second half of mutation 2 (a fixed 1/R after a partial sale instead of `(1 − used)/(L − m + 1)`) is an **equivalent mutant**: a part's pool holds the part alone and takes no overflow, so `used` after `k` months is exactly `k/R`, and `(1 − k/R)/(R − k)` equals `1/R`; a sale changes the held fraction, not the step. No test can tell the two apart; the recomputation keeps the derivation's function, so the two can never diverge.
