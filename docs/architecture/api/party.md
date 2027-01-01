# Party API (§19–§20)

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§19](#19-party-api) | Party API |
| [§19.2](#192-the-person-page-which-party-is-used-where-vc-x-167-implemented-migration-0099) | The person page: which Party is used where (VC-X-167) |
| [§20](#20-party-external-references-vc-2-02) | Party External References (VC-2-02) |

---

# 19. Party API

## Purpose

Manage canonical shared Party identity (data-model §7, ADR-009; decisions P2-D1/P2-D2 of `docs/development/phase-2-plan.md`).

### Query

```text
GET /api/v1/parties
GET /api/v1/parties/{partyId}
```

### Commands

```text
POST /api/v1/parties
POST /api/v1/parties/{partyId}/amend
POST /api/v1/parties/{partyId}/deactivate
POST /api/v1/parties/{partyId}/external-references        (VC-2-02, §20)
POST /api/v1/parties/{partyId}/external-references/{externalReferenceId}/end
```

Avoid generic deletion where historical relationships exist.

## 19.1 Contract (VC-2-01, implemented: migration 0016)

- **Domain owner:** Shared Identity. **Authorization:** authenticated MRE identity; every Party belongs to the caller's Realm (`mreRealmId`); another Realm's Party is `404`, never visible.
- **Minimal identity (P2-D1):** DE stores what the user enters. Nothing is synchronised from MRE, and DE never merges or deduplicates Parties automatically: two Parties with the same name are allowed (avoiding duplicates is a review task, data-model §7.7).
- **Fields** (data-model §7.2–7.4, verbatim names), all strings trimmed; an empty optional string is stored as `null`:
  - `partyType`: `PERSON` | `ORGANIZATION` (required, fixed after creation; a wrong type is fixed by creating a new Party and deactivating the old one, deliberately; since VC-X-167 only while the old one is not in use, §19.2 rule 2).
  - `displayName`: required, 1–200 characters.
  - Person only: `firstName`, `lastName` (each ≤ 200).
  - Organization only: `legalName` (≤ 200), `registrationNumber` (≤ 100).
  - Not accepted yet, so unknown keys (`400`): `organizationType` (values undefined, data-model §7.4) and `dateOfBirth` (no Phase-2 use case; data minimization, technology.md §37; it comes with the use case that needs it).
  - Both: `email` (≤ 254, one `@` with text on both sides; no further validation), `phone` (≤ 50, free form).
  - A field of the other type is `400` with code `NOT_ALLOWED_FOR_TYPE` (e.g. `legalName` on a `PERSON`).
  - Unknown keys are `400`.
- **Response:** `partyId`, `mreRealmId`, `partyType`, `displayName`, the person or organization fields of its type (absent ones as `null`), `email`, `phone`, `status` (`ACTIVE` | `INACTIVE`), `deactivatedAt`, `deactivationReason`, `createdAt`, `version`; single-Party responses carry `ETag: "<version>"` (§16.1).

### `POST /api/v1/parties`

- `201` with the Party (`status = ACTIVE`, `version = 1`); AuditRecord `CREATED`.
- **Idempotency (§15):** `Idempotency-Key` with scope `party.create`, fingerprint of the normalized payload (trimmed, empty → `null`). A replay answers `201` with the recorded body and `Idempotent-Replayed: true`; the same key with another payload is `409`.

### `POST /api/v1/parties/{partyId}/amend`

- Changes the Party's data: the fields to change, at least one; `null` clears an optional field. `partyType` cannot change (`400`).
- Allowed for `INACTIVE` Parties too: correcting data creates no role (P2-D1), and a deceased owner's misspelt name must stay correctable in historical reports. `amend` never changes `status`.
- `200` with the Party (`version` + 1; AuditRecord `AMENDED` with each changed field's old and new value). Values equal to the current ones are a `200` no-op without a new version or AuditRecord.
- `If-Match` as §16.1 (`412 VERSION_CONFLICT`); a no-op answers regardless of the version.

### `POST /api/v1/parties/{partyId}/deactivate`

- Body `{ "reason": "..." }` (required, trimmed, 1–500). `200` with the Party (`status = INACTIVE`, `deactivatedAt`, `deactivationReason`, `version` + 1; AuditRecord `DEACTIVATED` with the reason).
- Deactivating an inactive Party is a `200` no-op, whatever the `reason`: the first reason and time stay, no new version or AuditRecord.
- `If-Match` as §16.1, with the same rule as `amend`: a no-op answers `200` regardless of the version (RFC 9110 §13.2.2, as §16.1 "Order").
- An inactive Party keeps every relationship (data-model §7.7). Later items refuse **new** roles for it (Ownership, buyer, external reference: P2-D1); ending or correcting existing ones stays allowed. Reactivation is not part of VC-2-01.
- **A Party in use is not deactivated** (VC-X-167, §19.2 rule 2; Entscheidung des Projektinhabers, 2027-01-01): an `ACTIVE` Party that any row of its Realm refers to answers `409 CONFLICT`, `reason = "PARTY_IN_USE"`, after the no-op and `If-Match` checks. Before VC-X-167 a Party in use could be deactivated; Parties deactivated then stay inactive with their relationships.

### `GET /api/v1/parties/{partyId}`, `GET /api/v1/parties`

- One Party with `ETag`; unknown, foreign or malformed id as §30.1 (`404` / `400`).
- The list: `{ items, page, pageSize, total }` (§11), ordered by `displayName` (case-insensitive), then `partyId`; count and page in one snapshot. Filters, combined with AND:
  - `partyType` (the field's name; §19 used to say `type`);
  - `status` (`ACTIVE` | `INACTIVE`);
  - `name`: substring of `displayName`, `legalName`, `firstName` or `lastName` (1–100 characters), matched **literally**: `%`, `_` and `\` in the input are escaped (`LIKE … ESCAPE '\'`), so `name=%` finds "100% Haus GmbH" and not every Party. Case-insensitive by `lower()` on both sides; no accent or `ß`/`ss` folding.
  - `externalSystem` / `externalId`: the Party holding an active external reference (§20.1, VC-2-02).
- `page` from 1, `pageSize` 1–200 (default 50); unknown parameters are `400`.

## 19.2 The person page: which Party is used where (VC-X-167, implemented: migration 0099)

**Status:** implemented (VC-X-167, under standing authorization: „Start-Go für den Code-PR nach Vollmacht (keine Beträge)“; "As implemented" at the end of this section). Decided by the Entscheidung des Projektinhabers, 2027-01-01 (below: questions 1 and 3–6 as proposed, question 2 as the alternative), written on the owner's decision of 2027-01-01, point 2. The cockpit's menu „Neu“ links „Person anlegen“ to this page (rule 4, with VC-X-166, `ui-guide.md` §3.4). The further texts of the page and the PR's open points: decided on the code PR ("Decided on the code PR" at the end of this section).

**What it amends.**
- §19.1: the Party's list and single read get one more field, `uses` (rule 1).
- §19.1 `deactivate`: a Party in use is refused with `409 CONFLICT`, `reason = "PARTY_IN_USE"` (rule 2).
- The cockpit: a menu entry „Personen“ with a list, „Person anlegen“ and „Umbenennen“ (rule 3).

**Unchanged guarantees.**
- No new command and no new route. Create and amend stay exactly as §19.1 specifies them; deactivate keeps its body, idempotency, `If-Match` and audit record, and gains only the refusal of rule 2.
- Nothing is deleted („Avoid generic deletion where historical relationships exist“, §19). An inactive Party keeps every relationship (data-model §7.7).
- „Person anlegen“ in the dialog „Darlehen anlegen“ stays.
- No data from MRE appears on this page: **Mieter aus MRE erscheinen auf dieser Seite nicht (§20.1); sie werden in MRE gepflegt.** A Party's external reference to an MRE Tenant (§20) is shown as a reference, not as a second list of tenants.
- No migration, no stored data changes, no rule version or switch.

### The decided basis (verbatim)

> „2. Personenseite (kleine Spec, dann Code): Liste der Personen mit Name, Art, Verwendung (Darlehensgeber, Darlehensnehmer, Verwalter, Eigentümer), Anlegen und Umbenennen; Löschen nicht, Ungültigsetzen nur, wenn die Person nirgends verwendet wird. Backend: bestehende Party-Routen prüfen; fehlt eine Liste oder das Umbenennen, in der Spec vorschlagen, Fragen an mich. Ort: eigener Menüpunkt „Personen“ unter Stammdaten oder neben Finanzierung, Vorschlag in der Spec. „Person anlegen“ im Darlehensdialog bleibt. Keine Mieter aus MRE auf dieser Seite (§20.1), das steht als Satz in der Spec.“ (Entscheidung des Projektinhabers, 2027-01-01, Wiederholung der Entscheidung vom 29.12.2026)

### As the code stands (main `91f6470a`)

1. **List: present.** `GET /api/v1/parties` (§19.1): `items`, `page`, `pageSize`, `total`, ordered by `displayName`. It filters by `partyType`, `status`, `name` and the external reference.
2. **Rename: present.** `POST /api/v1/parties/{partyId}/amend` changes `displayName` and the name fields of the type (`firstName`, `lastName` or `legalName`), with `If-Match`, and also for an inactive Party.
3. **Deactivate: present, without a use check.** `POST /api/v1/parties/{partyId}/deactivate` (reason required) sets `INACTIVE` whatever the Party is used for. Later commands refuse **new** roles for it, and existing ones stay.
4. **Use: missing.** No read says where a Party is used. The references to `party`:
   - lender `loan.lender_party_id` and borrowers `loan.borrower_party_ids` (migration 0024);
   - WEG administrator `weg.administrator_party_id` (0040);
   - owner `ownership.owner_party_id` (0019);
   - buyer and seller of an Acquisition (`acquisition_party`, 0020), counterparty of an acquisition cost (0021);
   - advisor on eight review records (0023, 0045, 0049, 0053, 0054, 0055, 0060);
   - owner on two AfA tables (0052, 0084);
   - external reference (0017) and audit retention hold (0091).
5. **Cockpit:** no Party list and no menu entry „Personen“ (ui-guide §3.1 names „Personen“ as a P1 area). A Party is created today inside „Darlehen anlegen“ and inside „Erwerb anlegen“ (`PartyCreatePanel`).

### The rule (proposal)

1. **`uses` on the Party's reads.** `GET /parties` items and `GET /parties/{partyId}` carry:
   ```json
   "uses": { "roles": ["LENDER", "BORROWER", "WEG_ADMINISTRATOR", "OWNER"], "inUse": true }
   ```
   - `roles` holds the four uses the decision names, each at most once, in this order:
     - `LENDER`: lender of a Loan of any status;
     - `BORROWER`: borrower of a Loan of any status;
     - `WEG_ADMINISTRATOR` („Verwalter“): administrator of a WEG of any status;
     - `OWNER`: owner in a `VALID` Ownership, past or current (only `VALID` Ownerships count anywhere, §26).
   - `inUse` is `true` when **any** row in the Realm refers to the Party: the four roles and every other reference of "As the code stands" 4, in any status (question 3).
   - Both are derived in the same snapshot as the list (`EXISTS` per reference); nothing is stored.
2. **Deactivate refuses a Party in use** (question 2, decided as the alternative). `POST /parties/{partyId}/deactivate` of an `ACTIVE` Party whose `uses.inUse` is `true` answers `409 CONFLICT`, `reason = "PARTY_IN_USE"`, and changes nothing (no version, no AuditRecord).
   - **Order:** `404` and `400` first, then the no-op for an already `INACTIVE` Party (`200`, as §19.1, whatever it is used for), then `If-Match` (`412`), then the use check.
   - **Under the lock:** the check runs in the write's transaction after the Party's row lock (`FOR UPDATE`), on committed rows. A writer that adds a reference reads the Party `FOR SHARE` and refuses an `INACTIVE` one (P2-D1; the Loan does so today, migration 0024). So a reference added concurrently is either seen by the check or refused by its own writer. The implementation checks every writer of "As the code stands" 4 and adds the `FOR SHARE` read where it is missing.
   - **A wrong `partyType`** (§19.1: create a new Party, deactivate the old) now works only for an unused Party; a used one keeps its type and stays active.
   - The cockpit offers „Ungültig setzen“ only for an active Party whose `uses.inUse` is `false`; a `409 PARTY_IN_USE` shows „Nicht ungültig gesetzt: die Person wird noch verwendet. Die Sicht wurde neu geladen.“ and reloads the view.
3. **The cockpit page „Personen“:**
   - **Menu entry** „Personen“ directly after „Finanzierung“ (question 5).
   - **List:** `displayName`, „Art“ (Person or Organisation), „Verwendung“ (the labels „Darlehensgeber“, „Darlehensnehmer“, „Verwalter“, „Eigentümer“, or „—“), and „ungültig“ for an inactive Party.
   - **Filters** in the URL: name, Art, status (default active).
   - **„Person anlegen“** as in the loan dialog, with the same form and fields.
   - **„Umbenennen“:** `displayName` and the name fields of its type, with `If-Match` (question 4).
   - **„Ungültig setzen“** as rule 2, with the reason.
   - The page's sentence: „Mieter aus MRE erscheinen hier nicht; sie werden in MRE gepflegt.“
4. **Menu „Neu“:** once this page is live, the entry „Person anlegen (über Darlehen)“ becomes „Person anlegen“, linked to the page's create (VC-X-166). „Person anlegen“ in the loan dialog stays.

### Edge cases (proposal)

1. **A Party used only as advisor or buyer:** `roles` is empty and `inUse` is `true`. The list shows „—“ under „Verwendung“, and „Ungültig setzen“ is not offered. The detail names „an anderer Stelle verwendet“ (question 3).
2. **A Party whose only use is a `VOID` Ownership:** `OWNER` is not in `roles`, but `inUse` is `true`, since the row still refers to it.
3. **An inactive Party:** it is shown with „ungültig“ and keeps its `uses`, and „Umbenennen“ stays possible (§19.1). It is not reactivated.
4. **Another Realm's references** never count; the reads are Realm-bound, as §19.1.
5. **A Party that was in use and no longer is** (its only Loan's borrower changed, say): a row that still names it counts, whatever its status (question 3). Only a Party no row refers to can be deactivated.

### Effect on existing clients and tests

- **Clients:** one new field `uses` on two reads, and one new refusal `409 PARTY_IN_USE` on `deactivate`. The cockpit's Party types gain `uses`, `client-contract.ts` exports it, and the cockpit's texts gain the reason.
- **Tests:** the Party read tests assert `uses`. `api:inventory` is unchanged (no new route). The goldens that pin Party answers (`express-behaviour-unchanged`, `error-answers-unchanged` for the 2xx bodies, if they hold any) are re-recorded for the one new field only.

### Tests the implementation needs

1. `uses.roles` for each of the four roles alone, and for all four together in the fixed order.
2. `inUse` `true` for each other reference of "As the code stands" 4: one test per table, with a Party that has no role.
3. The two goldens of "Effect", if they hold such answers: nothing else changes.
4. A `VOID` Ownership: no `OWNER`, but `inUse` (edge case 2).
5. Realm isolation: a reference in another Realm never counts.
6. A query plan test on the list with `uses` at 200 Parties: every `EXISTS` uses an index.
7. `deactivate`: `409 PARTY_IN_USE` for one Party per reference kind (the four roles and each other table); `200` for an unused Party; the `200` no-op for an `INACTIVE` Party in use; no version and no AuditRecord on the refusal.
8. Concurrency: `deactivate` and a writer adding a Loan with the Party, on two connections in both orders: either the deactivate answers `409` or the writer refuses the `INACTIVE` Party; never an inactive Party with a new role.
9. Cockpit:
   - the list with its texts;
   - the filters in the URL;
   - create;
   - rename with `412`;
   - „Ungültig setzen“ shown only when `inUse` is `false`;
   - the `409 PARTY_IN_USE` text and the reload;
   - the MRE sentence.

### Mutations (each alone must turn a test red)

1. One reference left out of `inUse`.
2. `OWNER` counted for a `VOID` Ownership.
3. The roles in another order.
4. „Ungültig setzen“ offered for a Party in use.
5. The MRE sentence removed from the page.
6. The use check in `deactivate` removed.
7. The use check before the row lock instead of after it.

### Migration

None. Indexes on the referencing columns are added only where the plan test of item 6 shows a sequential scan (the same `EXISTS` serve the check of rule 2). That is a migration with the next free number at implementation.

### Release note

„Neu im Cockpit: die Seite „Personen“ mit allen Personen und Organisationen, ihrer Verwendung, Anlegen und Umbenennen. Eine Person, die noch verwendet wird, kann nicht mehr ungültig gesetzt werden.“

### Open questions (decided below)

1. **Where the use comes from.**
   - **Proposal:** a field `uses` on the two existing reads (rule 1). It needs no new route and gives one snapshot with the list.
   - **Alternative:** a new route `GET /parties/{partyId}/uses` per Party, which would be one request per row of the list.
2. **„Ungültigsetzen nur, wenn die Person nirgends verwendet wird“: where it is enforced.**
   - **Proposal:** only in the cockpit. The backend keeps §19.1, which lets a Party in use be deactivated, with its roles kept (data-model §7.7). §19.1 also fixes a wrong `partyType` by creating a new Party and deactivating the old one.
   - **Alternative:** the backend refuses with `409 CONFLICT`, `reason = "PARTY_IN_USE"`. That changes §19.1's answer, and that way of fixing a wrong type then only works for an unused Party.
3. **What counts as „verwendet“.**
   - **Proposal:** every reference of any status, advisor, buyer, seller and audit hold included (rule 1, `inUse`). The page names only the four roles; any other use reads „an anderer Stelle verwendet“ in the detail.
   - **Alternative:** only the four named roles count, so a Party used only as advisor or buyer could be deactivated.
4. **What „Umbenennen“ changes.**
   - **Proposal:** `displayName` and the name fields of its type (`firstName` and `lastName`, or `legalName`), through `amend`.
   - **Alternative:** the whole `amend` with e-mail and phone too. That is more than „Umbenennen“ says, and the owner decides the fields.
5. **Menu place.**
   - **Proposal:** „Personen“ directly after „Finanzierung“. The cockpit has no group „Stammdaten“, and a group for one entry would be a new navigation level; a Party is most often a lender or borrower.
   - **Alternative:** a new group „Stammdaten“ with „Personen“ as its first entry.
6. **The texts** of rule 3 and edge case 1: „Art“, „Verwendung“, „Darlehensgeber“, „Darlehensnehmer“, „Verwalter“, „Eigentümer“, „ungültig“, „an anderer Stelle verwendet“, „Ungültig setzen“, „Umbenennen“ and the MRE sentence. They are proposals; the owner decides them and their lines in ui-guide.

### Decided (Entscheidung des Projektinhabers, 2027-01-01)

> „1. wie vorgeschlagen: Feld uses auf den beiden Lesepfaden.
> 2. Alternative: das Backend lehnt deactivate einer verwendeten Party mit 409 PARTY_IN_USE ab; §19.1 wird entsprechend geändert. Ein Schutz nur im Cockpit ist kein Schutz. Randfall 5 (Wettlauf) entfällt damit.
> 3. wie vorgeschlagen: jede Referenz zählt, Seite nennt die vier Rollen, sonst „an anderer Stelle verwendet“.
> 4. wie vorgeschlagen: displayName und die Namensfelder der Art.
> 5. wie vorgeschlagen: „Personen“ direkt nach „Finanzierung“.
> 6. Texte Go: „Art“, „Verwendung“, „Darlehensgeber“, „Darlehensnehmer“, „Verwalter“, „Eigentümer“, „ungültig“, „an anderer Stelle verwendet“, „Ungültig setzen“, „Umbenennen“, „Person anlegen“, „Mieter aus MRE erscheinen hier nicht; sie werden in MRE gepflegt.“ Dazu für 409 PARTY_IN_USE: „Nicht ungültig gesetzt: die Person wird noch verwendet. Die Sicht wurde neu geladen.“ Zeilen in ui-guide mit dem Code-PR. Mergen; Start-Go für den Code-PR nach Vollmacht (keine Beträge).“

1. As proposed (rule 1).
2. **As the alternative:** the backend refuses with `409 PARTY_IN_USE` (rule 2, written into it above). The race edge case is gone; edge case 5 now names a Party that was in use.
3. As proposed (rule 1, `inUse`; edge case 1).
4. As proposed (rule 3).
5. As proposed: „Personen“ directly after „Finanzierung“.
6. The texts of rule 3, edge case 1 and rule 2, with „Person anlegen“, as quoted. Their lines in `ui-guide.md` come with the code PR.

### As implemented (VC-X-167)

1. **`uses`** (rule 1): `GET /parties` items and `GET /parties/{partyId}` carry `uses: { roles, inUse }`, computed in the read's statement by one `EXISTS` per reference (`infrastructure/postgres/party-uses.ts`, `PARTY_REFERENCES`: 18 references, the 17 foreign keys to `party` and the borrower array `loan.borrower_party_ids`, which has no foreign key). Each `EXISTS` is bound to the Party's Realm as well as its id. `OWNER` counts only `VALID` Ownerships; `inUse` counts every row of any status. A test compares `PARTY_REFERENCES` with the catalog's foreign keys to `party`, so a new reference without an entry turns it red. The `deactivate`, `create` and `amend` answers and the JSON export (§58S) carry the Party without `uses`, as before.
2. **`409 PARTY_IN_USE`** (rule 2): `deactivate` runs the same `inUse` expression after the Party's row lock (`FOR UPDATE`), the no-op and `If-Match`; a refusal writes nothing (no version, no AuditRecord). Body `{ "error": { "code": "CONFLICT", "message": "The Party is in use and is not deactivated.", "details": { "reason": "PARTY_IN_USE", "partyId": "…" } } }`.
3. **Writers** (rule 2, "Under the lock"). The check is sound for every reference with a foreign key without any further read: the foreign-key check of an insert takes `FOR KEY SHARE` on the Party's row, which conflicts with `deactivate`'s `FOR UPDATE`, so either the insert commits first and the check sees it, or it waits and finds the Party already changed. The borrower array has no foreign key; trigger `loan_parties` (0024) reads the Party `FOR SHARE`. The writers, one by one:
   - already read the Party `FOR SHARE` and refuse an `INACTIVE` one: Loan (lender and borrowers, repository and trigger), WEG administrator, Ownership create, Ownership change, Acquisition buyers;
   - already lock the Party `FOR UPDATE`: external reference claim (refuses `INACTIVE`), audit retention hold (no refusal: a hold is not a role);
   - read the Party without a lock, now `FOR SHARE`, no answer changed: acquisition cost counterparty, the advisor of the land/building allocation, the tax classification (`ADVISOR_CONFIRM`), the acquisition cost classification, the construction period interest and the tax statement confirmation, and the AfA records' advisors (`depreciation-asset-store.ts`);
   - do not read the Party at all: Acquisition sellers (`acquisition_party`, inserted with the buyers), `align-ownerships` (Ownerships for the Acquisition's buyers) and the derived AfA owner tables (`depreciation_schedule_version_part`, `depreciation_asset_useful_life_release_value`); their foreign-key check serialises them as above.
   - **Not refused (decided on the code PR, item 2: stays so):** an `INACTIVE` Party can still be named as seller, counterparty, advisor or hold party, and `align-ownerships` creates Ownerships for an `INACTIVE` buyer. §27.3 and §58T allow any status there; a refusal would change those answers. Rule 2 holds regardless: an `ACTIVE` Party in use is never deactivated, and a reference added to an `INACTIVE` Party does not make an inactive Party active.
4. **Migration 0099** (`0099_party_reference_indexes`): the plan test showed a sequential scan for each reference without an index. Partial indexes `WHERE <column> IS NOT NULL` on the eleven nullable columns (the counterparty, the eight advisors, the two AfA owner columns), and a plain index on `audit_retention_hold.party_id` (its earlier index covered open holds only). Indexes only; `down` drops them.
5. **Cockpit** (rule 3; `ui-guide.md` §6.14): the area „Personen“ at `…/personen` directly after „Finanzierung“, one Party at `…/personen/<id>`, „Person anlegen“ at `…/personen/neu` with `PartyCreatePanel` of the loan dialog (without a role). The list reads `name`, `partyType` and `status` from the URL (`status` default `ACTIVE`; „Alle, auch ungültige“ asks without `status`). „Umbenennen“ sends only the changed fields of `displayName` and the type's name fields, with `If-Match`; a `412` keeps the draft. „Ungültig setzen“ is offered only for an `ACTIVE` Party with `inUse` `false`; a `409 PARTY_IN_USE` shows the decided text and reads the Party again. The menu „Neu“ is unchanged (rule 4 follows with VC-X-166).
6. **Tests:**
   - `party-uses.test.ts` covers tests 1, 2, 4, 5 and 7 and edge case 3;
   - `party-uses-plan.test.ts` covers test 6, with every `EXISTS` of the list and the check as index scans at 200 Parties and sequential scans off, a counter-check without one index, and 0099's down and up;
   - `party-repository.test.ts` covers test 8, on two connections under READ COMMITTED, in both orders;
   - `api/parties.test.ts` covers the answers;
   - `personen.test.tsx` and `parties.test.ts` cover test 9.
   Existing tests that deactivated a Party in use now set it `INACTIVE` past the API, as a Party deactivated before VC-X-167. Goldens (test 3): `query-parameters-golden/before-vc-x-61.json` was written again and only its two `/parties` answers taken over, which differ only by `uses`; `express-behaviour-unchanged`, `error-answers-unchanged`, `body-fields-unchanged`, `audit-history-unchanged` and `export-golden` pass unchanged (the export carries no `uses`; its element check compares without it).

---

### Decided on the code PR (Entscheidung des Projektinhabers, 2027-01-01)

On #774's open points (the owner's message was headed „2027-01-02“; the date in Europe/Berlin was 2027-01-01):

> „1. #774, Texte ui-guide §6.14: alle Zeilen Go wie aufgeführt; den Vermerk „nicht Teil der Entscheidung; zur Bestätigung“ durch „Go des Projektinhabers, 2027-01-02“ ersetzen.
> 2. #774, drei Vorschläge: bestätigt. Eine ungültige Person bleibt als Verkäufer, Gegenpartei, Berater und bei Aufbewahrungssperre eintragbar; jede Verwendung zählt dauerhaft, auch eine beendete; der Satz „Weitere Angaben folgen mit dem Bereich „Personen““ entfällt im Folge-PR ersatzlos, ohne neuen Text.
>    #774 mergen nach „Gut zum Merge“.“

1. The further texts of `ui-guide.md` §6.14: Go as listed; the note there reads „Go des Projektinhabers, 2027-01-01“ (the actual date).
2. An `INACTIVE` Party stays nameable as Acquisition seller, acquisition-cost counterparty, advisor and audit-hold party (§27.3, §58T unchanged); rule 2 holds regardless.
3. Every reference of any status counts for good, an ended one too (question 3 as decided): a Party once used is never set inactive.
4. The sentence „Weitere Angaben folgen mit dem Bereich „Personen““ of `PartyCreatePanel` is removed in a follow-up PR, with no new text (done: `webapps/cockpit/src/ui/financing/PartyCreate.tsx`, tested in `party-create.test.tsx`).

# 20. Party External References (VC-2-02)

Replaces the former "MRE Party Mapping API" (P2-D2): there is one external-reference command, no `mre-mappings` route. Data: data-model §8; MRE side: mre-integration §11, §20.1.

```text
POST /api/v1/parties/{partyId}/external-references
POST /api/v1/parties/{partyId}/external-references/{externalReferenceId}/end
GET  /api/v1/parties/{partyId}/external-references
```

## 20.1 Contract (VC-2-02, implemented: migration 0017)

- **Domain owner:** Shared Identity. **Authorization:** as §19.1; the Party and its references belong to the caller's Realm. An unknown, foreign or malformed `partyId` or `externalReferenceId` is answered as §30.1 (`404` / `400`); a reference of another Party is `404`.
- **Phase 2 scope:** `system = MRE`, `entityType = tenant` only; any other value is `400`. Owners and landlords have no MRE reference (P2-D2).
- **Response:** `externalReferenceId`, `partyId`, `system`, `mreRealmId`, `entityType`, `externalId`, `status` (`ACTIVE` | `ENDED`), `endedAt`, `createdAt`, `version`. Single-reference responses carry `ETag: "<version>"` (§16.1).
- **Active** means not ended (a status, not a period; data-model §8). `(system, mreRealmId, entityType, externalId)` is unique **among active references**, enforced by a partial unique index, so an MRE Tenant resolves to at most one Party. A Party may hold any number of references (one person, several MRE Tenant records over time).

### `POST …/external-references`

- **Body** (strict; unknown keys `400`): `system` (`"MRE"`), `entityType` (`"tenant"`), `mreRealmId` (required; another value than the verified Realm of the `organizationid` header is `403`, as §23.1), `externalId` (the MRE Tenant `_id`, `^[0-9a-f]{24}$`, else `400 INVALID_FORMAT` before MRE is called). `metadata` is not accepted yet.
- **Order of checks:**
  1. Party unknown or foreign → `404`.
  2. The same Party already holds an **active** reference with this key → `200` with that reference, without asking MRE (a documented success repeat, as §23.1; also for an `INACTIVE` Party, which keeps its references).
  3. Another Party holds it actively → `409 CONFLICT`, `reason = "REFERENCE_IN_USE"`, `details.partyId` (that Party; same Realm, so nothing leaks).
  4. Party `INACTIVE` → `409 CONFLICT`, `reason = "PARTY_INACTIVE"` (no new reference for an inactive Party, P2-D1).
  5. MRE: the Tenant is looked up in `GET /tenants` of the Realm, never `GET /tenants/:id` (mre-integration §20.1). Not listed → `404 NOT_FOUND` with `details.externalId`; MRE no longer grants the Realm → `403`; MRE unavailable → `503 EXTERNAL_SYSTEM_ERROR`. Nothing is written on any error (§77).
- **Success:** `201` with the reference (`status = ACTIVE`, `version = 1`); AuditRecord `CREATED` on entity `PartyExternalReference` with the key in its metadata. Nothing is copied from the MRE Tenant into the Party (P2-D1).
- **Exhausted retries:** if a claim loses to another Party three times and the winner is ended each time before it can be read, nothing is written and the answer is `503 CONCURRENT_UPDATE` with `Retry-After: 1` (review on #41), not a `500`.
- **Concurrency:** MRE is read outside any lock. The write then runs in one READ COMMITTED transaction that takes the Party's row lock (so it serialises with `deactivate` and with claims for the same Party) and re-checks steps 2–4 under it. A claim racing a `deactivate` either completes before it or sees `PARTY_INACTIVE`.
  - Claims for **different** Parties are not serialised by that lock; the partial unique index decides. The insert is `INSERT … ON CONFLICT (system, mre_realm_id, entity_type, external_id) WHERE status = 'ACTIVE' DO NOTHING RETURNING …`, its `WHERE` repeating the index predicate exactly so that the index is the arbiter. It never raises a unique violation (which would abort the transaction, `25P02`): under READ COMMITTED it waits for a concurrent inserter and then returns no row. A **new statement** in the same transaction then reads the now committed active reference and answers `200` (same Party) or `409 REFERENCE_IN_USE` (another Party).
  - Pinned by a two-connection test with two **different** Parties claiming one key: exactly one reference, the other claim `409`.
- **Idempotency:** by the natural key (step 2), as §23.1; no `Idempotency-Key`.
- **Upstream deletion:** a reference stays valid when the MRE Tenant is later deleted (DE records survive upstream deletion, §23.1). There is no refresh of references in Phase 2.

### `POST …/external-references/{externalReferenceId}/end`

- No body. `200` with the reference: `status = ENDED`, `endedAt` set, `version` + 1; AuditRecord `ENDED`. The row is kept.
- Ending an ended reference is a `200` no-op that keeps the first `endedAt`, without a new version or AuditRecord.
- `If-Match` as §16.1 (`412 VERSION_CONFLICT`); a no-op answers regardless of the version.
- Allowed for an `INACTIVE` Party: ending an existing relationship stays allowed (P2-D1).
- Once ended, the key is free again: the same or another Party may claim it with a new reference.

### `GET …/external-references`

- `{ items, page, pageSize, total }` (§11) of the Party's references, active and ended, ordered by `createdAt`, then `externalReferenceId`; count and page in one snapshot. Filter `status` (`ACTIVE` | `ENDED`); `page` from 1, `pageSize` 1–200 (default 50); unknown parameters are `400`.

### Party list by reference (§19.1)

- `GET /api/v1/parties?externalSystem=MRE&externalId=<MRE Tenant _id>` finds the Party holding that key **actively** in the caller's Realm (at most one, by the unique index); `entityType = tenant` is implied in Phase 2. The two parameters come together (one alone is `400`), and combine with the other filters by AND. Ended references do not match.
- Validated as the `POST`: `externalSystem` other than `MRE`, or `externalId` not matching `^[0-9a-f]{24}$`, is `400`, so a typo is an error, not an empty page.

### Schema (for the implementation)

- Composite foreign key `(party_id, mre_realm_id) → party (id, mre_realm_id)` (the key 0016 made for it): a reference is always in its Party's Realm.
- `status` in (`ACTIVE`, `ENDED`) and `CHECK ((status = 'ENDED') = (ended_at IS NOT NULL))`.
- Partial unique index on `(system, mre_realm_id, entity_type, external_id) WHERE status = 'ACTIVE'`.
- `ENDED` is final, by trigger: an ended reference never becomes active again, and its key, Party and `endedAt` do not change (claiming again creates a new row).
