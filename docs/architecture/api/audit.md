# Audit: audit context, retention and pseudonymisation of AuditRecords

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§17](#17-audit-context) | Audit Context |
| [§58U](#58u-retention-and-pseudonymisation-of-personal-data-in-auditrecords-vc-x-24-implemented-migration-0076) | Retention and Pseudonymisation of Personal Data in AuditRecords (VC-X-24, implemented: migration 0076) |

---

# 17. Audit Context

Commands changing canonical state should preserve:

- actor
- timestamp
- source
- reason where applicable
- prior version
- resulting version

---

# 58U. Retention and Pseudonymisation of Personal Data in AuditRecords (VC-X-24, implemented: migration 0076)

**Status:** **implemented** (VC-X-24, migration 0076, PR #297; below, "As implemented (VC-X-24)"). **Amendment of 2026-12-27 (VC-X-24 Part 2, G7): decided** (Entscheidung des Projektinhabers, 2026-12-27, Abend; at the end of this section): e-mail and phone two years after the change and on request at once, holds per Party and year, the marker counts as deletion; **implemented** with migration 0091 ("As implemented (VC-X-24 Part 2)" at the end of this section), which amends the rules below where they differ. **Open questions 1–11 decided by the owner on 2026-11-06** (verbatim under "Open questions (decided)" at the end of this section; Entscheidung des Projektinhabers, 2026-11-06): 1–3 and 5–11 as proposed; **4 by alternative (a)**: no key and no keyed token; each personal value due is replaced by the fixed marker `[entfernt:v1]`. With it `AUDIT_PSEUDONYM_KEY` and its `betrieb.md` §9.5 section do not exist, the guard (rule 6) checks the marker pattern, and rule 9 reduces to the owner's sentence. This document keeps the term „pseudonymisiert“; **no key exists**, nothing can be recovered from the marker, and the personal reference ends. The body below is amended accordingly (rules 1–9, the example, the tests, the mutations, the release note). Backlog VC-X-24 (review note on #38; `technology.md` §37 "retention/deletion policy"); go-live checklist issue #281, item 3. **Migration:** **0076** (`0076_audit_record_pseudonymisation`; verified at implementation: main 2448278 ends at 0075 and no remote branch carries a 0076). **Routes:** none (`?include=audit` is backlog VC-X-64, decision 11). Productive AfA recording stays **disabled**; nothing here touches it, and no unconfirmed tax assumption reads as released by it: the ten years are the owner's decision, not a confirmation by the tax advisor (decision 5 and advisor question 6 in `docs/germany/beratungsfragen.md`).

**What it adds:** a rule for **which** values in the history of `AMENDED` AuditRecords are personal, **what** pseudonymising them means, **when** it happens (the ten years of § 147 Abs. 4 AO counted from the end of the record's creation year), the **database guard** that makes `audit_record` immutable except for that one write, the AuditRecord that documents the write, an **operations procedure** for a deletion request (`docs/development/betrieb.md`, new section at implementation), the effect on **backups**, and the shape of `?include=audit` of §58S (deferred, backlog VC-X-64).

**Unchanged guarantees:** every figure, every route, every response and every error code. The current values of a Party (§19.1), active or `INACTIVE`, are not touched (the owner's decision). Every history read of §58E, §58G, §58H, §58I, §58N and §58R reads the same records with the same `id`, `action`, `occurred_at`, `new_version` and the same metadata keys it reads today (none of them reads a personal value; "As the code stands"), so no flag, fingerprint, acknowledgement or recorded version moves. An AuditRecord is never deleted by the service. Realm isolation is unchanged. `docs/development/ui-guide.md` is not touched (no audit read in version 1, decision of 30.10.2026).

**Why a section of its own, after §58T:** VC-X-24 is a cross-cutting backlog item of its own; §58U is the next free letter (verified on main 4543d30 and on every remote branch: §58T is the last §58 letter, and no branch carries a §58U).

### The decided fact (verbatim)

Issue #281, item 3, the proposal the owner answered: „**VC-X-24** Personenbezogene Daten im Audit: Aufbewahrung und Pseudonymisierung festlegen (Vorschlag: Namen, E-Mail, Telefon in `AMENDED`-Records nach 10 Jahren pseudonymisieren, Löschung auf Antrag als Betriebsablauf).“

Entscheidung des Projektinhabers, 2026-11-06: „**1. VC-X-24: einverstanden.** Pseudonymisieren, nicht löschen, und die zehn Jahre laufen ab dem Ende des Jahres, in dem der AuditRecord entstand, wie § 147 Abs. 4 AO zählt. Löschung auf Antrag als Betriebsablauf, der die Aufbewahrungspflicht prüft, bevor er löscht. Die aktuellen Werte einer deaktivierten Partei bleiben außerhalb; es geht nur um die Historie in `AMENDED`.“

This section reads the two together: **after** the ten years the personal values in the history of `AMENDED` records are pseudonymised and the records stay (not deleted); **within** the ten years they stay as written. A deletion request is handled by the operator, who checks the retention duty first. The owner confirmed this reading (decision 1: „Zehn Jahre bleiben die Werte lesbar, danach werden sie ersetzt; gelöscht wird nie.“).

### As the code stands (main 4543d30; paths relative to `services/de-backend/src/`)

- **The table** (`infrastructure/postgres/migrations/0002_property_reference.ts:32`, `0003` adds the versions): `audit_record (id uuid, entity_type text, entity_id text, action text, occurred_at timestamptz DEFAULT now(), actor_type text CHECK USER/SYSTEM, actor_id text, metadata jsonb, previous_version integer, new_version integer)`, one index `audit_record_entity_idx (entity_type, entity_id)`. **No Realm column** (0060 notes it: `tax_year_acknowledgement.audit_record_id` has no foreign key for that reason). **No trigger of any kind:** unlike `ledger_transaction` (0009, ADR-037) and the frozen tables of later migrations, `audit_record` is not guarded at all today; the service only ever inserts (`writeAudit`, `infrastructure/postgres/audit.ts`, the one `insertInto('audit_record')`, from 37 repositories and stores, 100 call sites), but nothing in the database refuses an `UPDATE`, `DELETE` or `TRUNCATE`.
- **Tests write to it directly:** 14 test files update `audit_record` (20 statements, e.g. `tax-year-view.e2e.test.ts:413`, `tax-statement-movers-repository.test.ts:46/252/458`: `occurred_at` moved back, `metadata` edited by `jsonb_set`) to stage histories. A guard breaks them; the implementation needs a test helper for it ("Migration 0076", rule 6).
- **Which `AMENDED` records carry values** (the history in scope). Every writer stores the changed fields; most of them also store the old and new value:

  | Entity (`entity_type`) | Writer | Metadata of `AMENDED` | Values in it that may be personal |
  |---|---|---|---|
  | `Party` | `party-repository.ts:166` | `changes.<field>.{from,to}` for `displayName`, `firstName`, `lastName`, `legalName`, `registrationNumber`, `email`, `phone` (`domains/party/party.ts:21`, `PARTY_FIELDS`) | **all seven** (a Party has no address and no IBAN; §19.1) |
  | `Transaction` (unconfirmed) | `unconfirmed-transaction-repository.ts:132` | `changes.<field>.{from,to}` for `financialAccountId`, `amount`, `direction`, `bookingDate`, `valueDate`, `description`, `propertyReferenceId`; `splitsDropped` | `description` (free text, often the bank's booking text with names); `counterpartyNameRaw` and `counterpartyIbanRaw` are **not** amendable and never in an `AMENDED` record |
  | `Loan` | `loan-repository.ts:254` | `changes.<field>.{from,to}` for `lenderPartyId`, `borrowerPartyIds`, `maturityDate`, `contractNumber`, `sourceReferences`, `notes` (`domains/financing/loan.ts:62`) | `contractNumber`, `sourceReferences`, `notes` (free text); the Party ids are references, not personal values |
  | `SecurityDeposit` | `security-deposit-store.ts:236` | `changes.<field>.{from,to}` for `expectedAmount`, `holdingFinancialAccountId`, `interestBearing`, `notes` | `notes` |
  | `Weg` | `weg-store.ts:172` | `changes.<field>.{from,to}` for `displayName`, `administratorPartyId`, `financialYearStartMonth`, `notes` | `notes`; `displayName` names a community (usually its address), rarely a person |
  | `WegMembership` | `weg-membership-store.ts:240` | `changes.<field>.{from,to}` for `sourceReferences`, `notes` | both |
  | `DepreciationAsset` | `depreciation-asset-store.ts:263` | `changes.<field>.{from,to}` (`domains/depreciation/asset.ts:237`: `description`, `sourceReferences`, `notes` and figures), `changedEntries`, `changedItems`, … | `description`, `sourceReferences`, `notes` |
  | `ConstructionPeriodInterest` | `construction-period-interest-repository.ts:275` | `changedFields`, `from`, `to` (the changed facts, among them `notes`, `sourceReferences`) | `from.notes`, `to.notes`, `from.sourceReferences`, `to.sourceReferences` |
  | `RentalContractReference` | `rental-contract-reference-repository.ts:142` | `changedFields`, `changedEntries` (days and dates), `changedEvidence[].{from,to}` (`evidenceReference`, 1–500 free text) | `changedEvidence[].from`, `.to` |
  | `WegSpecialAssessment` | `weg-special-assessment-repository.ts:198` | `changedFields` (names only) | none |

  `PropertyReference` `REFRESHED` records keep field **names** only (`property-reference-repository.ts:154`), and `FinancialAccount` has no amend (its `iban` is never in a history). Records of other actions carry free text too (`reason` of `VOIDED`, `DEACTIVATED`, `CORRECTED`; `notes` of a `LoanBalanceStatement` `CREATED`; `mreTenantId` of rent suggestions; `actor_id`, the MRE user id, on every record): **outside** the owner's scope („es geht nur um die Historie in `AMENDED`“; open question 3).
- **Who reads the history:** `audit-history-reads.ts` (`recordsOf`, by `entity_type`, `entity_id` and an action list), `attribution-reads.ts` (RentalContractReference `CREATED`/`AMENDED`: `changedEntries`, `metadata.rentDueDays`), `mover-reads.ts` (SecurityDeposit actions and their closings; Transaction `CORRECTED`/`REVERSED`: the linked ids and `reason`), `part-reads.ts`, `ownership-start-reads.ts` (Acquisition actions, no metadata). **None reads a value of the table's last column**; the change fingerprints (`domains/taxation/attribution-changes.ts:170`, `attribution-parts.ts:138`) hash ids, dates, days and amounts, never free text or contact data.
- **The precedent for a job:** VC-X-12's cleanup (`idempotency-retention.ts`, `startIdempotencyKeyCleanup` in `main.ts:533`; §15 "Retention"): once on start before the server listens, then daily by an `unref()`'d interval, one log line per run. `main.ts` has 557 lines (limit 600).
- **Backups** (`docs/development/betrieb.md` §4): 14 daily, 8 weekly, 12 monthly copies, about one year; the second location deletes after 365 days. §4 already says VC-X-24 concerns the live data.

### The rule (decided 2026-11-06)

1. **Scope (decisions 2 and 3).** Only records with `action = 'AMENDED'`, and in them only the values named by an allow-list per `entity_type`, fixed in code (`domains/audit/personal-fields.ts`, new) and in the guard (rule 6). The list (decision 2, following the issue's „Namen, E-Mail, Telefon“): **`Party`: `changes.{displayName,firstName,lastName,legalName,registrationNumber,email,phone}.{from,to}`**. The free-text fields of the table above (`description`, `notes`, `sourceReferences`, `contractNumber`, `evidenceReference`) stay outside („Freitexte bleiben außerhalb; wer dort Namen schreibt, tut es gegen die Anleitung.“); they and the other actions are backlog VC-X-62 (decision 3). A value that is `null` stays `null` (it is no personal value); the key and the field name stay, so the record still says *which* field changed.
2. **What "pseudonymise" means (decision 4, alternative (a)).** Each personal value due is replaced by the **fixed marker** `[entfernt:v1]`, the same string in every field, entity and Realm. There is **no key**, no token and no secret: nothing is kept that could recover the value, and the personal reference ends, which is the aim once retention has ended (the owner: „Mit Schlüssel bleiben die Daten personenbezogen, weil der Schlüsselinhaber zurückrechnen kann; der Marker beendet den Personenbezug.“). The record still says *which* field changed and *when*; whether a value changed back is no longer visible, which after ten years nobody needs. `v1` lets the guard's pattern carry a version (`[entfernt:v<n>]`); a later marker would be `v2`, markers already written stay. This document keeps the term „pseudonymisiert“ for it, with this sentence: no key exists. The job needs no Realm for the marker; the Realm of a record is still its entity's (`party.mre_realm_id`, since `audit_record` has none), and the erasure procedure (rule 8) finds a Party only in its own Realm.
3. **The ten years (decided; decision 5, computed as proposed).** The record's **creation year** `Y` is the calendar year of `occurred_at` in `Europe/Berlin` (a record at `2026-12-31T23:30:00Z` is from 2027). Retention ends at the end of `31.12.(Y + 10)`; the record is **due** from `01.01.(Y + 11) 00:00` Europe/Berlin. In SQL: due iff `occurred_at < make_timestamptz(N − 10, 1, 1, 0, 0, 0, 'Europe/Berlin')`, with `N` the current year in Europe/Berlin. Examples: created `2026-03-05` → retention ends `31.12.2036` → pseudonymised from `01.01.2037`; created `2027-01-01T00:30+01:00` → from `01.01.2038`. No record written today is due before 2037.
4. **When (decision 6).** A job in the style of VC-X-12: `startAuditPseudonymisation` (new module `audit-retention.ts`, so `main.ts` gains only its start and its stop), **once on start** after the migrations and before the server listens, then **once a day** by an `unref()`'d interval, cleared on shutdown. It pseudonymises every due, not yet pseudonymised `AMENDED` record in batches of 500, each batch in one transaction, and logs one line: `audit pseudonymisation: <n> record(s) pseudonymised (retention 10 years, created before <date>)`. A failed run logs the error and does not stop the start; the next run tries again. The run on start also covers a restore of an older backup (rule 9). No external scheduler, no route.
5. **The write and its own AuditRecord (decision 7).** In the same transaction as the update: the record gets `pseudonymised_at = now()` and its metadata with the markers; **one new AuditRecord** per pseudonymised record, `entity_type` and `entity_id` those of the original, `action = 'AUDIT_PSEUDONYMISED'`, `actor_type = 'SYSTEM'`, `actor_id = 'audit-retention'`, no versions, `metadata = { auditRecordId, paths: ["changes.email.from", …], marker: "[entfernt:v1]", basis: "RETENTION_EXPIRED", retentionEndedOn: "2036-12-31" }`. It carries no personal value, so it never needs pseudonymising itself. The history reads filter by action lists and never see it.
6. **The guard (migration 0076; decision 8).** New column `audit_record.pseudonymised_at timestamptz NULL`. Trigger function `audit_record_guard()`:
   - `BEFORE DELETE` (row) and `BEFORE TRUNCATE` (statement): refused, `integrity_constraint_violation`, „AuditRecord % cannot be deleted (VC-X-24)“.
   - `BEFORE UPDATE` (row): refused unless **all** hold: `OLD.action = 'AMENDED'`; `OLD.pseudonymised_at IS NULL` and `NEW.pseudonymised_at IS NOT NULL`; every other column `IS NOT DISTINCT FROM` its old value; and `audit_metadata_pseudonymised(OLD.entity_type, OLD.metadata, NEW.metadata)` holds: the two documents have the same keys and array lengths at every level, and every leaf that differs lies on a path of the allow-list for that `entity_type` (the function holds the same list as rule 1, written out in the migration) was a non-null value and is a string of the marker pattern `^\[entfernt:v[1-9][0-9]*\]$`, and at least one listed leaf differs. A second pseudonymisation, a change of `occurred_at`, of `action`, of a figure, of a non-listed path, a plain value instead of the marker, or a marker for a `null` is refused.
   - `INSERT` stays free (and `pseudonymised_at` must be `NULL` on insert, CHECK by the trigger: no record is born pseudonymised).
   The guard protects against a bug or a careless statement in the service's own role, not against the database owner, who can disable a trigger (the service runs as that owner today, `docker-compose.yml` `DE_DB_USER`); a separate role without `UPDATE`/`DELETE` on `audit_record` is backlog VC-X-63, ops hardening (decision 8: „nicht jetzt“). **Tests:** the 20 direct updates of today's tests move to a helper `stageAudit(pool, statement, params)` (`audit-stage.test-support.ts`) that, inside one transaction, runs `ALTER TABLE audit_record DISABLE TRIGGER audit_record_guard`, the update and `ENABLE TRIGGER` (the pattern of `depreciation-schedule-version-plan.test.ts:56`, and serialised by the table lock, so parallel tests never see it disabled), and an index `audit_record_retention_idx ON audit_record (occurred_at) WHERE action = 'AMENDED' AND pseudonymised_at IS NULL` serves the job. `down` drops the trigger, the function, the index and the column (refused while a record has `pseudonymised_at` set, since the markers cannot be undone).
7. **After the ten years: pseudonymise, not delete (decided).** The record and its non-personal metadata stay for good; no rule deletes an AuditRecord by age.
8. **A deletion request (decided as an operations procedure; decisions 9 and 10).** `docs/development/betrieb.md` §12.2 „Löschung auf Antrag (Art. 17 DSGVO)“ and the script `scripts/ops/audit-erasure.sh <mreRealmId> <partyId> [--dry-run|--apply]` (read-only by default):
   1. **Identify** the Party in DE (`partyId`) with the requester; the request itself (who, when, what) is filed **outside** the repository and outside the DE database, in the operator's records (no personal data in the repository).
   2. **List** (`--dry-run`, the default): every `AMENDED` record of that Party, with `id`, `occurred_at`, its creation year, the end of its retention, `pseudonymised_at`, and the paths that would change; nothing is written.
   3. **Check the retention duty:** a record whose retention has **not** ended (rule 3) is **not** changed; the operator answers the requester that the history is kept until `31.12.(Y + 10)` under § 147 AO (Art. 17 Abs. 3 lit. b DSGVO) and restricts it (Art. 18): no audit read exists in version 1, so nothing shows it. Whether the history of e-mail and phone falls under § 147 AO at all, or may be removed earlier on request, is advisor question 7 in `docs/germany/beratungsfragen.md` (decision 9); until the answer the cautious reading holds.
   4. **Apply** (`--apply`): the records whose retention has ended and that are not yet pseudonymised are pseudonymised by the same code path as the job (rule 5, `basis: "ERASURE_REQUEST"`); with the job in place this is normally nothing. The Party's **current** values are out of scope (owner); the operator amends or deactivates the Party through the API if the request covers them.
   5. **Log** the request's outcome (ids and dates only) in the operator's records, so it can be repeated after a restore (rule 9).
9. **Backups (decided; reduced by decision 4).** A restore of an older copy brings readable due values back, and the run at start replaces them before the first response (the owner: „Ein Restore einer älteren Kopie bringt lesbare fällige Werte zurück, der Lauf beim Start ersetzt sie vor der ersten Antwort.“). A dump holds the values as they were on its day; the oldest copy is about one year old (`betrieb.md` §4), so a replaced value has left every copy at most about one year after the job (365 days at the second location). `betrieb.md` §7 checks the `audit pseudonymisation:` line in the log of the first start after a restore; the operator repeats every logged erasure request younger than the copy. No secret is involved.

### `?include=audit` (§58S "Later work"; decided: deferred, backlog VC-X-64)

**Decided (11):** not part of VC-X-24's implementation; `include` stays an unknown parameter (`400`) on both export routes until its own backlog row (or VC-X-04 Part 2) takes it, since the owner's order puts the read of the audit after version 1 (ui-guide §6.1). The shape it would have, so the later row starts from it: on `GET /property-references/{id}/export.json` only (the CSV has no place for it), `include=audit` adds to every element an array `auditRecords` of `{ auditRecordId, action, occurredAt, actorType, actorId, previousVersion, newVersion, metadata, pseudonymisedAt }`, in `(occurredAt, auditRecordId)` order, the metadata **as stored** (markers where pseudonymised), `exportFormatVersion` 2.

### Example (synthetic)

Realm `6a1b2c3d4e5f60718293a4b5`, Party `0c000000-0000-4000-8000-000000000001`. On `2026-03-05T09:00:00Z` its e-mail changes; the record (id `0a000000-0000-4000-8000-000000000001`) is

```json
{ "changes": { "email": { "from": "erika.alt@example.org", "to": "erika.neu@example.org" } } }
```

It stays exactly so until `31.12.2036`. The first run on or after `01.01.2037` (Europe/Berlin) writes

```json
{ "changes": { "email": { "from": "[entfernt:v1]", "to": "[entfernt:v1]" } } }
```

sets `pseudonymised_at`, and inserts one `AUDIT_PSEUDONYMISED` record for the Party with `metadata = { "auditRecordId": "0a000000-0000-4000-8000-000000000001", "paths": ["changes.email.from", "changes.email.to"], "marker": "[entfernt:v1]", "basis": "RETENTION_EXPIRED", "retentionEndedOn": "2036-12-31" }`. The Party's current `email` (`erika.neu@example.org`) is unchanged. A second change on `2026-12-31T23:30:00Z` (creation year 2027 in Berlin) is due from `01.01.2038`; were it back to `erika.alt@example.org`, its record would show only that `email` changed again (decision 4).

### Tests the implementation needs

- **Domain** (`domains/audit/`): the creation year in Europe/Berlin at both sides of midnight UTC and of a DST change, and on 29 February; due exactly at `01.01.(Y + 11) 00:00` Berlin and not one millisecond before; the marker replaces every listed non-null value, `null` stays `null`, only allow-listed paths change, the input is not changed; a record without a personal value is left unchanged and not marked; the code list equals the Party's amendable fields.
- **Schema** (past the repository, each with a counter-check): `UPDATE` of a pseudonymisable record by the allowed shape passes, for each of the fourteen paths alone; refused: a second pseudonymisation, `occurred_at`/`action`/`entity_id`/`actor_id`/versions changed, a non-listed path changed, a key added or removed, a plain value or JSON `null` instead of the marker, a marker for a `null`, a non-`AMENDED` record, `pseudonymised_at` set without a change or on insert; `DELETE` and `TRUNCATE` refused; `down` restores 0075's schema and refuses with a pseudonymised record.
- **Repository / job:** a due batch pseudonymised in one transaction with its `AUDIT_PSEUDONYMISED` records; a record not due untouched; the code boundary equals the database's `make_timestamptz(Y, 1, 1, 0, 0, 0, 'Europe/Berlin')`; 1,201 due records in batches of 500; idempotent (a second run writes nothing); two runs at once; Realm isolation (each record's Realm from its Party row); the log line; the interval `unref()`'d and cleared on shutdown (as `main-idempotency-cleanup.test.ts`); the restore of an older copy.
- **History unchanged:** the tax-year view, its flags and fingerprints, §58E acknowledgements and §58S's exports answer byte for byte the same before and after a run; every table's rows unchanged except `audit_record`; money sums unchanged.
- **Procedure:** `audit-erasure.sh --dry-run` writes nothing (row counts and a checksum of `audit_record` equal); `--apply` changes only records past retention; a record within retention is listed and kept; a Party of another Realm is not found.

### Mutations (each applied alone, restored byte for byte)

| # | Mutation | Must turn red |
|---|---|---|
| M1 | creation year in UTC instead of Europe/Berlin | domain |
| M2 | `Y + 10` instead of `Y + 11` (due one year early) | domain, job |
| M3 | `<=` instead of `<` at the due instant | domain, job |
| M4 | one path dropped from the allow-list (code) | domain, job |
| M5 | one path dropped from the guard's list (migration) | schema |
| M6 | the guard allowing a second pseudonymisation | schema |
| M7 | the guard not comparing `occurred_at` | schema |
| M8 | the marker pattern not checked (plain value accepted) | schema |
| M9 | the `DELETE` refusal dropped | schema |
| M10 | the `TRUNCATE` trigger dropped | schema |
| M11 | the erasure procedure without the Realm (was: the Realm left out of the key derivation; no key exists) | procedure (Realm test) |
| M12 | no `AUDIT_PSEUDONYMISED` record written | job |
| M13 | `null` replaced by the marker | domain |
| M14 | the run on start not awaited | main |
| M15 | the batch committed per record (not per batch) | job |
| M16 | `--dry-run` writing | procedure |
| M17 | `down` not refusing with a pseudonymised record | down |

### Release note

*AuditRecords keep the history of a change for ten years from the end of the year in which they were written (§ 147 Abs. 4 AO, counted in Europe/Berlin). After that, the personal values in the history of an amendment (a Party's names, registration number, e-mail and phone) are replaced by the fixed marker `[entfernt:v1]`; the record itself stays and still shows which field changed when, nothing is deleted. No key exists: the replaced values cannot be recovered. The service does this itself, once at start before it answers requests and once a day, and logs the count; it needs no new setting and no secret. AuditRecords can no longer be changed or deleted in the database, except by this replacement, which writes an AuditRecord of its own. A deletion request is handled by the operator with `scripts/ops/audit-erasure.sh` as described in `betrieb.md` §12; within the ten years nothing changes, and the operator answers with the end of retention and restricts processing. The current values of a Party, every figure and every route are unchanged; productive AfA recording stays disabled.*

### Open questions (decided)

The owner's answers (verbatim; Entscheidung des Projektinhabers, 2026-11-06):

> Alle elf beantwortet. Abweichung nur bei Frage 4; sie vereinfacht 6, 8 und 9 gleich mit.
>
> 1. **wie vorgeschlagen.** Zehn Jahre bleiben die Werte lesbar, danach werden sie ersetzt; gelöscht wird nie.
> 2. **wie vorgeschlagen.** Die sieben Felder der Partei. Freitexte bleiben außerhalb; wer dort Namen schreibt, tut es gegen die Anleitung.
> 3. **wie vorgeschlagen.** Andere Aktionen außerhalb, als Backlog-Notiz.
> 4. **Alternative (a), der feste Marker, kein Schlüssel.** Nach zehn Jahren braucht niemand mehr zu wissen, ob eine E-Mail-Adresse zurückgewechselt hat; der Datensatz sagt weiter, welches Feld wann geändert wurde. Ein Schlüssel bringt dagegen Pflichten: Verwahrung in `.env`, Rotation, `v1`/`v2`, ein Job, der ohne Schlüssel steht, ein Restore, der am Schlüssel hängt. Und rechtlich: Mit Schlüssel bleiben die Daten personenbezogen, weil der Schlüsselinhaber zurückrechnen kann; der Marker beendet den Personenbezug. Das ist nach Ablauf der Aufbewahrung genau das Ziel. Der Marker lautet `[entfernt:v1]`, damit das Wächter-Muster eine Version trägt; im Dokument bleibt der Begriff „pseudonymisiert“ mit dem Satz, dass kein Schlüssel existiert.
> 5. **wie vorgeschlagen**, Erstellungsjahr in Europe/Berlin, fällig ab 1. Januar von `Y + 11`. Dazu die Frage an den Berater in `beratungsfragen.md`, ob eine offene Festsetzungsfrist die Frist verlängert; bis zur Antwort keine Sperrflagge.
> 6. **wie vorgeschlagen.** Beim Start und täglich, wie VC-X-12.
> 7. **wie vorgeschlagen.** Ein `AUDIT_PSEUDONYMISED`-Datensatz je ersetztem Datensatz, damit die Historie der Entität es zeigt.
> 8. **wie vorgeschlagen.** Der Trigger, mit dem Marker-Muster statt des Token-Musters. Die getrennte Datenbankrolle ohne `UPDATE`/`DELETE` wird eine eigene Backlog-Zeile für die Betriebshärtung, nicht jetzt.
> 9. **wie vorgeschlagen.** Innerhalb der zehn Jahre wird nichts geändert; der Betreiber antwortet mit dem Fristende und schränkt ein. Dazu die zweite Frage an den Berater: ob die Historie von E-Mail und Telefon überhaupt unter § 147 AO fällt oder auf Antrag früher entfernt werden darf. Bis zur Antwort gilt die vorsichtige Lesart.
> 10. **wie vorgeschlagen.** Abschnitt in `betrieb.md`, Skript mit `--dry-run` als Standard, der Antrag außerhalb des Repos.
> 11. **wie vorgeschlagen.** `?include=audit` als eigene Zeile nach Version 1.
>
> Mit Frage 4 entfällt `AUDIT_PSEUDONYM_KEY` samt Abschnitt in `betrieb.md` §9.5, und Regel 9 reduziert sich auf: Ein Restore einer älteren Kopie bringt lesbare fällige Werte zurück, der Lauf beim Start ersetzt sie vor dem ersten Antwort.

Where they went: 1 → rule 7; 2 → rule 1; 3 → backlog VC-X-62; 4 → rules 2, 5, 6, 9, the example and the release note; 5 → rule 3 and advisor question 6 (`beratungsfragen.md`), no hold flag; 6 → rule 4; 7 → rule 5; 8 → rule 6 and backlog VC-X-63; 9 → rule 8 and advisor question 7; 10 → rule 8, `betrieb.md` §12; 11 → backlog VC-X-64.

The questions as they were asked:


1. **The reading of the decision.** **Proposal:** the values stay as written for ten years and are pseudonymised after them (the issue's „nach 10 Jahren pseudonymisieren“); the record is never deleted. **Alternatives:** (a) pseudonymise at once on a deletion request or on deactivation, the ten years then only bounding the key's life; (b) store tokens from the start (`AMENDED` without readable personal history; loses the traceability the record exists for).
2. **Which fields.** **Proposal:** the Party's seven fields only (names, registration number, e-mail, phone), as the issue names them. **Alternatives:** (a) also the free text in `AMENDED` (`Transaction.description`, `notes`, `sourceReferences`, `Loan.contractNumber`, `evidenceReference`), which can hold names but mostly holds none; (b) only `email` and `phone` (names identify less once the Party's current name is kept anyway).
3. **Records other than `AMENDED`.** **Proposal:** out of scope, as decided („nur um die Historie in `AMENDED`“), noted in the backlog: `reason` texts of `VOIDED`/`DEACTIVATED`/`CORRECTED`, notes of `CREATED` records, `actor_id`. **Alternative:** a follow-up row to treat them by the same rule.
4. **What a pseudonym is.** **Proposal:** a keyed token `pseud:v1:<32 hex>` (HMAC-SHA256, a key per Realm derived from one secret in `.env`), stable within a field and Realm. **Alternatives:** (a) a fixed marker `"[pseudonymisiert]"` without key (simplest, nothing to keep secret, but no longer shows whether a value changed back: effectively anonymisation); (b) a per-Realm key stored in a DE table (in every dump next to the tokens; not proposed).
5. **The count of ten years.** **Proposal:** as decided, creation year in Europe/Berlin, due from 1 January of `Y + 11`, no extension. **Note for the tax advisor (VERIFY, not decided here):** § 147 Abs. 3 S. 5 AO keeps records beyond the period while a Festsetzungsfrist is open, and since 2025 Buchungsbelege are kept eight years; neither changes the owner's ten years unless the owner decides otherwise. **Alternatives:** a hold flag per Realm that suspends the job; a question in `beratungsfragen.md`.
6. **When the job runs.** **Proposal:** on start and daily in `main.ts`, as VC-X-12. **Alternatives:** (a) on start only (nothing is due before 2037, and a yearly boundary needs no daily run); (b) a script the operator runs once a year (forgettable).
7. **Auditing the pseudonymisation.** **Proposal:** one `AUDIT_PSEUDONYMISED` record per pseudonymised record on the same entity. **Alternative:** one summary record per run (`entity_type = 'AuditRetention'`, the count and the ids), fewer rows, but the entity's own history no longer shows it.
8. **The guard.** **Proposal:** a trigger on `audit_record` that refuses `DELETE`/`TRUNCATE` and every `UPDATE` but the pseudonymisation's (migration 0076), the 14 test files moved to a helper. **Alternatives:** (a) additionally a database role for the service without `UPDATE`/`DELETE` on `audit_record` (a change of `docker-compose.yml` and `betrieb.md`); (b) no guard, the rule in code only (as today; not proposed).
9. **A request within the ten years.** **Proposal:** nothing is changed; the operator answers with the end of retention and restricts (no audit read exists). **Alternative:** e-mail and phone, which are no tax figures, are pseudonymised on request at once (then the ten years apply to the names only).
10. **The procedure's form.** **Proposal:** a section in `betrieb.md` and a script with `--dry-run` (default) and `--apply`, the request filed outside the repository. **Alternatives:** a section only, the steps as `psql` statements; an internal route (not proposed: no audit route in version 1).
11. **`?include=audit`.** **Proposal:** deferred to its own backlog row after version 1, with the shape above (JSON route only, `auditRecords` per element, metadata as stored, format version 2). **Alternatives:** (a) implemented with VC-X-24; (b) a Realm-wide audit export of its own in VC-X-04 Part 2.

### As implemented (VC-X-24)

Paths relative to `services/de-backend/src/`.

1. **Domain** (`domains/audit/personal-fields.ts`, new): the allow-list (`AUDIT_PERSONAL_FIELDS`, `Party` only, a test pins it to the Party's amendable fields), the marker `[entfernt:v1]` and its pattern, `berlinYear` and `berlinStartOfYear` (the zone's offset read from `Intl`, not assumed; a test compares 2000–2100 with PostgreSQL's `make_timestamptz(Y, 1, 1, 0, 0, 0, 'Europe/Berlin')`), `auditRetentionCutoff(now)` = `01.01.(N − 10)` Berlin, `isAuditRecordDue`, `auditRetentionEndsOn`, `auditDueFrom`, and `pseudonymiseAuditMetadata`.
2. **Migration 0076** (`0076_audit_record_pseudonymisation`): column `pseudonymised_at`; function `audit_metadata_pseudonymised(entity_type, old, new)`: every listed leaf of `new` that differs must have been non-null and be a string of `^[[]entfernt:v[1-9][0-9]*[]]$` (bracket expressions, no backslash to escape), at least one must differ, and `new` with those leaves set back must equal `old` (covers keys added or removed and array lengths at every level); trigger function `audit_record_guard()` on four triggers (`audit_record_update_guard`, `…_delete_guard`, `…_insert_guard` for rows, `…_truncate_guard` for the statement), SQLSTATE `23000`; index `audit_record_retention_idx`. `down` refuses with `23514` while a record is pseudonymised, then drops index, triggers, functions and column (tested: 0075's columns, triggers and indexes exactly, no `audit_*` function left; `up` again).
3. **The job** (`infrastructure/postgres/audit-retention.ts`): `pseudonymiseDueAuditRecords(db, now, { batchSize = 500 })` selects `AMENDED`, not pseudonymised, listed entity types, `occurred_at < cutoff`, in `id` order with a keyset cursor, `FOR UPDATE SKIP LOCKED`, one transaction per batch; `pseudonymiseAuditRecord` (shared with the procedure) updates with `pseudonymised_at IS NULL` in the `WHERE` and writes the `AUDIT_PSEUDONYMISED` record directly (`actor_type` `SYSTEM`, `actor_id` `audit-retention`, both versions `NULL`; `writeAudit` requires a `newVersion`). `startAuditPseudonymisation` in the shape of VC-X-12's starter (its `CleanupTimers` type reused). `pseudonymised_at` is the job's clock, the documenting record's `occurred_at` the database's.
4. **`main.ts`**: started after the migrations and the rule check, right after VC-X-12's cleanup, its first run awaited before `app.listen`, stopped on shutdown before `server.close` (pinned by `main-audit-pseudonymisation.test.ts`); 568 lines.
5. **The procedure**: `infrastructure/postgres/audit-erasure.ts` (`auditErasure`, `runAuditErasureCli`), the entry point `audit-erasure.ts` (compiled to `dist/audit-erasure.js`, needs only `DATABASE_URL`, runs no migration) and `scripts/ops/audit-erasure.sh`, which runs it in the `de-backend` container by `docker compose exec -T`. **Deviation:** the script lives in `scripts/ops/` next to `backup.sh` and `restore-de.sh`, not in `scripts/` as rule 8 wrote. The Realm is checked against `party.mre_realm_id`; the output carries ids, dates, states and paths only; `--apply` locks the Party's records `FOR UPDATE`.
6. **Realm:** the job needs none (the marker is the same everywhere); each record keeps its entity, so its `AUDIT_PSEUDONYMISED` record belongs to the Party's Realm as the original does (tested by joining `party` on `entity_id`). Rule 2's "a missing Party row stops the record with an error line" fell with the key: without a key the job does not read the Party row, and a record of a missing Party is replaced like any other (the API deletes no Party, P2-D1).
7. **Tests that staged histories:** the 20 statements in 14 files go through `stageAudit(pool, statement, params)` (`infrastructure/postgres/audit-stage.test-support.ts`), which accepts `UPDATE audit_record` only and disables only the update guard, in one transaction (`ALTER TABLE` holds the table lock until the commit). The seven tests that run a chain of downs by hand now down 0076 first, under `withMigrationLock`.
8. **Restore:** checked with `pg_restore -l` that `pg_dump` places triggers in "post-data", after the table data; a restore therefore does not run the insert guard on pseudonymised rows. The restore test replays an older copy into a fresh schema and shows that the run on start replaces the readable due values with the same markers as before.
9. **Not done here:** `ui-guide.md` (no audit read in version 1); a hold flag (decision 5); VC-X-62, VC-X-63, VC-X-64.

**Mutations** (each applied alone in a scratch run, the tests named run, the file restored byte for byte, checked by SHA-256):

| # | Mutation | File | Tests run | Result |
|---|---|---|---|---|
| M1 | creation year by `getUTCFullYear()` | `domains/audit/personal-fields.ts` | domain, job | red (15 failed) |
| M2 | cutoff `N − 9` (due one year early) | `domains/audit/personal-fields.ts` | domain, job | red (11) |
| M3 | `<=` in `isAuditRecordDue` | `domains/audit/personal-fields.ts` | domain | red (1) |
| M3b | `<=` in the job's query | `audit-retention.ts` | job | red (1) |
| M4 | `phone` dropped from the code list | `domains/audit/personal-fields.ts` | domain, job | red (4) |
| M5 | `phone` dropped from the guard's list | migration 0076 | schema | red (1) |
| M6 | `OLD.pseudonymised_at IS NULL` dropped | migration 0076 | schema | red (1) |
| M7 | `occurred_at` not compared | migration 0076 | schema | red (1) |
| M8 | marker pattern not checked | migration 0076 | schema | red (1) |
| M9 | `DELETE` trigger not created | migration 0076 | schema | red (2) |
| M10 | `TRUNCATE` trigger not created | migration 0076 | schema | red (2) |
| M11 | erasure without the Realm filter | `audit-erasure.ts` | procedure | red (2) |
| M12 | no `AUDIT_PSEUDONYMISED` record | `audit-retention.ts` | job | red (6) |
| M13 | `null` replaced by the marker | `domains/audit/personal-fields.ts` | domain | red (3) |
| M14 | first run not awaited in `main.ts` | `main.ts` | main | red (3) |
| M15 | statements outside a batch transaction (committed per record) | `audit-retention.ts` | job | red (1) |
| M16 | `--dry-run` applying | `audit-erasure.ts` | procedure | red (2) |
| M17 | `down` not refusing | migration 0076 | schema/down | red (1) |
| M18 | guard accepting a pseudonymisation without any change | migration 0076 | schema | red (1) |
| M19 | insert with `pseudonymised_at` accepted | migration 0076 | schema | red (1) |
| M20 | `stageAudit` not disabling the guard | `audit-stage.test-support.ts` | `tax-year-view.e2e` | red (1) |
| M21 | `stageAudit` not re-enabling the guard (review on #297) | `audit-stage.test-support.ts` | schema | red (1) |
| M22 | `retentionEndedOn` fixed to `2036-12-31` (review on #297) | `audit-retention.ts` | job | red (1) |

### Amendment of 2026-12-27: contact values two years, holds per Party and year, the marker as deletion (VC-X-24 Part 2, G7, implemented: migration 0091)

**Status:** **implemented** (VC-X-24 Part 2, migration 0091, PR #G7PR; "As implemented (VC-X-24 Part 2)" at the end of this section). Decided by the project owner on 2026-12-27, Abend ("Decided" below): read by the project owner before the merge, as he asked; questions 1–6 as proposed. To be built **before the go-live** (the owner's decision).

**What it amends:** rules 1–9 above, decided on 2026-11-06.
- **Rule 3 (when a value is due) splits in two.**
  - E-mail and phone (`changes.{email,phone}.{from,to}` of a `Party` `AMENDED` record) are due **two years after the change**.
  - Names and the registration number (`displayName`, `firstName`, `lastName`, `legalName`, `registrationNumber`) keep the ten years after the end of the creation year.
- **Rule 8 (a deletion request):** e-mail and phone are replaced **on request at once**, whatever their age. Names and the registration number keep the retention check.
- **New: holds per Party and year**, set by the project owner. While a hold covers a record, the ten-year replacement of that Party's names and registration number in it waits. This answers the earlier proposal of a hold per Realm (advisor question 6).
- **Rules 2, 7 and the wording:** the replacement by the marker counts as a **deletion** of the replaced content and is documented as one. „Pseudonymisiert“ no longer describes it.
- **`betrieb.md`:** a sentence on the eight years for vouchers.

**Unchanged guarantees:**
- Every figure, route, response and error code.
- The current values of a Party, active or `INACTIVE`.
- The history reads of §58E, §58G, §58H, §58I, §58N and §58R. They read no personal value, so no flag, fingerprint, acknowledgement or recorded version moves.
- No AuditRecord is ever deleted as a row.
- Realm isolation.
- The scope: `AMENDED` records of `Party` only. Free texts and other actions stay VC-X-62.
- The marker `[entfernt:v1]` and the guard's principle: one kind of write only, to the marker, on listed paths.
- `ui-guide.md` is not touched.

#### The decided basis (verbatim)

Entscheidung des Projektinhabers, 2026-12-27 (Ergänzung): Fachbestätigung zur Steuerrecherche vom 27.12.2026:

> 6. G7, Spec VC-X-24: Historie von E-Mail und Telefon zwei Jahre ab Änderung, auf Antrag sofort; Namen und Registernummer zehn Jahre; Sperren je Partei und Jahr statt je Realm, vom Projektinhaber gesetzt; Buchungsbelege acht Jahre als Satz in betrieb.md; Marker-Ersetzung gilt als Löschung und wird so dokumentiert. Vor dem Go-live.

The owner, in the same chat: „Die Specs zu G1 und G7 lese ich vor dem Merge selbst, weil beide Entscheidungen von mir aufheben.“

#### The legal basis (confirmed)

Tax research of 2026-12-27, S-G7 (`docs/germany/steuerrecherche-2026-12-27.md`). The tax advisor confirmed it orally to the document with checksum `e2fa3171…a32e95`, according to the project owner on 2026-12-27, without deviation (`beratungsfragen.md` §§ 6 and 7).
- **G7a, trifft zu:** an open assessment period extends the retention of a document that must be kept and matters for it (§ 147 Abs. 3 Satz 5 AO). A hold covers only the data still relevant; research recommends holds per taxable person or community, year, tax and document.
- **G7b, Einzelfall:** former contact values without a function as evidence typically fall under no retention duty of their own and may have to be deleted earlier once their purpose has ended. Values that assign tax bookings (names, register numbers) must stay reconstructible. A marker can stay personal through a Party id. An irreversible replacement is to be treated like a deletion of the replaced content.
- **G7c, trifft zu:** vouchers (Buchungsbelege) eight years since 2025 (§ 147 Abs. 1 Nr. 4, Abs. 3 Satz 1 AO). Books and records ten years; other documents six years.

#### As the code stands (main 1d600ba; paths relative to `services/de-backend/src/`)

- **The list and the dates:** `domains/audit/personal-fields.ts`. `AUDIT_PERSONAL_FIELDS` lists the seven `Party` fields. `auditRetentionCutoff(now)` is `01.01.(N − 10)` in Berlin, and `isAuditRecordDue` and `auditRetentionEndsOn` are one rule for all seven fields.
- **The job:** `infrastructure/postgres/audit-retention.ts` (`pseudonymiseDueAuditRecords`, `pseudonymiseAuditRecord`, `startAuditPseudonymisation`). It selects `AMENDED`, `pseudonymised_at IS NULL`, `occurred_at < cutoff`, replaces every listed path at once, sets `pseudonymised_at`, and writes one `AUDIT_PSEUDONYMISED` record (`basis: "RETENTION_EXPIRED"`).
- **The guard:** migration 0076's `audit_record_guard()` with `audit_metadata_pseudonymised`. An `UPDATE` needs `OLD.pseudonymised_at IS NULL` and `NEW.pseudonymised_at IS NOT NULL`, so **a record can be written only once**. A record with a name and an e-mail change could not get its e-mail replaced at two years and its name at ten.
- **The procedure:** `infrastructure/postgres/audit-erasure.ts` and `scripts/ops/audit-erasure.sh`. It replaces only records whose ten years have ended (`basis: "ERASURE_REQUEST"`).
- **No hold exists.** `betrieb.md` §12 and `beratungsfragen.md` §6 record that holds were not built („keine Sperrflagge“).

#### The rule (proposal)

1. **Two classes of paths in the list.**
   - `CONTACT`: `changes.email.{from,to}` and `changes.phone.{from,to}` of `Party`.
   - `IDENTITY`: `changes.{displayName,firstName,lastName,legalName,registrationNumber}.{from,to}` of `Party`.

   Code and guard hold the same list with its class (as rule 1 and rule 6 do today).
2. **When a `CONTACT` value is due.** From the moment two calendar years after the record's `occurred_at`, in Europe/Berlin (open question 1). For example, a change at `2027-03-05T09:00` Berlin is due from `2029-03-05T09:00` Berlin. A 29 February counts as 28 February in a year without one. Holds do not delay it (rule 5, open question 3).
3. **When an `IDENTITY` value is due.** As rule 3 says today: from `01.01.(Y + 11)` in Berlin, `Y` the creation year. Unless a hold covers the record (rule 5).
4. **Two writes per record.** The column `pseudonymised_at` gives way to two columns, `contact_erased_at` and `identity_erased_at`, each set once by the write of its class (open question 2).
   - The guard allows an `UPDATE` that sets exactly one of them from `NULL`.
   - That `UPDATE` changes only paths of that class, each from a non-null value to the marker; everything else stays as it was.
   - A record with no non-null value of a class never gets that class's column set.
   - The migration moves the existing `pseudonymised_at` into `identity_erased_at` and, for records that had a contact value, into `contact_erased_at`. Before the go-live none exist productively.
5. **Holds per Party and year** (the owner's decision; G7a).
   - **The table:** `audit_retention_hold`, with `id`, `mre_realm_id`, `party_id` (composite foreign key to `party`), `year` (the creation year `Y` it holds, 2000–2100), `reason` (1–500 characters, no personal value by instruction), `created_at`, `released_at` (null until released).
   - **Effect:** while an unreleased hold exists for (Party, `Y`), the `IDENTITY` paths of that Party's `AMENDED` records created in `Y` are not replaced, by the job or by the procedure.
   - **Who sets it:** only the project owner, by the operations script `scripts/ops/audit-hold.sh <mreRealmId> <partyId> <year> --set "<reason>" | --release`. There is no route and no cockpit (ui-guide unchanged).
   - **Audit:** each hold writes an AuditRecord `AUDIT_HOLD_SET` or `AUDIT_HOLD_RELEASED` on the Party (ids, year, reason), and its own row stays: holds are never deleted.
   - **After release:** the next daily run replaces what became due.
6. **On request at once** (rule 8, amended).
   - `audit-erasure.sh … --apply` replaces the `CONTACT` paths of every `AMENDED` record of the Party at once, whatever their age (`basis: "ERASURE_REQUEST"`).
   - `IDENTITY` paths keep the retention check: within the ten years, or under a hold, nothing changes, and the operator answers with the end of the period (Art. 17 Abs. 3 lit. b, Art. 18 DSGVO).
   - The dry run lists both classes with their own due date and any hold.
7. **The documenting record.** `AUDIT_PSEUDONYMISED` becomes `AUDIT_VALUES_ERASED` for new writes, with `metadata` `{ auditRecordId, class, paths, marker, basis, dueSince }`. Records written before keep their action (open question 4). The history reads filter by action lists and see neither.
8. **The marker counts as deletion** (the owner's decision; G7b).
   - The documents (§58U, `betrieb.md` §12, the log line, the release note) say „gelöscht (durch einen Marker ersetzt)“, not „pseudonymisiert“.
   - `betrieb.md` §12 says what remains: the record, its ids, dates, field names and the Party id. The Party id stays a personal reference while the Party exists (G7b).
   - The log line becomes `audit erasure: <n> value set(s) erased (contact 2 years, identity 10 years, <h> hold(s))`.
9. **Vouchers** (`betrieb.md`, new sentence in §4 or §12, open question 5): „Buchungsbelege (Kontoauszüge, Rechnungen, Bescheide) bewahrt der Projektinhaber acht Jahre auf, gezählt ab dem Ende des Kalenderjahres ihrer Entstehung (§ 147 Abs. 1 Nr. 4, Abs. 3 Satz 1 AO seit 2025); Bücher und Aufzeichnungen zehn Jahre. DE selbst löscht keine Buchung.“
10. **Backups.** As rule 9: a restore of an older copy brings due values back, and the run at start replaces them before the first response. A `CONTACT` value lives in the copies at most about one year after its two years end. Holds are in the database and come back with it. Holds set after the copy are noted in the operator's records and set again, like erasure requests.

#### Edge cases (proposal)

1. **A record with an e-mail and a name change in 2027:** e-mail replaced in 2029 (`contact_erased_at`), name in 2038 (`identity_erased_at`). Two documenting records.
2. **A hold for (Party, 2027), set in 2037:** the 2027 name values stay in 2038. Released in 2040, they are replaced by the next run. The e-mail of 2027 was replaced in 2029 regardless.
3. **A request in 2028 for a change of 2027:** e-mail and phone are replaced at once. The name stays until 2038 or the end of a hold.
4. **A change of e-mail to `null`** (`from` a value, `to` `null`): the `from` is replaced, the `null` stays `null` (rule 1 today).
5. **A record with only `displayName`:** no contact value, so `contact_erased_at` stays `NULL` for good.
6. **A hold for a year without records of the Party:** allowed and harmless. The dry run shows it with zero records.
7. **A hold in another Realm's Party:** refused (the composite foreign key, and the script checks the Realm).
8. **Year boundary:** a change at `2026-12-31T23:30:00Z` (2027 in Berlin) has `IDENTITY` due from `01.01.2038` and `CONTACT` due from `2029-01-01T00:30` Berlin.

#### Effect on existing clients and tests

- No route or response changes.
- The job and the procedure change their selection.
- Migration 0076's guard is replaced (the new migration's `down` restores it verbatim and refuses while a record has `contact_erased_at` without `identity_erased_at`, or a hold exists).
- The tests of 0076, the job and the procedure change their expectations explicitly. `stageAudit` keeps its shape.

#### Tests the implementation needs

- **Domain:** the two classes; the due dates of rules 2 and 3 with Berlin, the year boundary and 29 February; holds as an input.
- **Schema, past the repository, each with a counter-check:**
  - the guard allows one write per class and refuses a second write of a class;
  - it refuses a write that mixes the classes, a non-listed path, a plain value, and a marker for `null`;
  - the hold table's CHECKs and the composite key;
  - `down` and `up`, with the refusal.
- **Job:** edge cases 1, 2, 5 and 8; a hold blocks only `IDENTITY`; release lets the next run replace.
- **Procedure:** edge case 3 (contact at once, identity kept); the dry run lists both classes and holds; another Realm refused.
- **Hold script:** set and release, its AuditRecords, the Realm check.
- **Restore:** an older copy, then the run at start replaces both classes as due.

#### Mutations (each alone must turn a test red)

1. `CONTACT` due after ten years (the old rule).
2. `CONTACT` due after two years from the end of the year instead of the change.
3. A hold that blocks `CONTACT`.
4. A hold ignored for `IDENTITY`.
5. The guard allowing a second write of the same class.
6. The guard allowing `IDENTITY` paths in a contact write.
7. The procedure replacing `IDENTITY` within the ten years.
8. A hold of another Realm accepted.
9. `down` not refusing.

#### Migration

The next free number at implementation:
- `contact_erased_at` and `identity_erased_at`, with existing values moved (rule 4);
- `audit_metadata_erased(entity_type, class, old, new)` and the replaced `audit_record_guard()`;
- the table `audit_retention_hold` with its CHECKs, composite key and an append-and-release guard (only `released_at` from `NULL` to a value; no delete);
- the index for the job;
- `down`, as above.

#### Release note

„Alte E-Mail-Adressen und Telefonnummern in der Änderungshistorie einer Partei werden zwei Jahre nach der Änderung gelöscht (durch einen Marker ersetzt), auf Antrag sofort. Namen und Registernummern bleiben zehn Jahre ab Ende des Entstehungsjahres; der Projektinhaber kann sie je Partei und Jahr sperren, solange eine Festsetzungsfrist offen ist.“

#### Open questions (for the owner)

1. **„Zwei Jahre ab Änderung“: from the moment or from the end of the year.**
   - **Proposal:** from the moment of the change (rule 2), which is the words of the decision.
   - **Alternative:** from the end of the calendar year of the change, as the ten years count. Then a change on 05.03.2027 is due from 01.01.2030, nearly three years later.
2. **Two columns or one column per path.**
   - **Proposal:** two columns, one per class (rule 4). It is the smallest change of the guard.
   - **Alternative:** a record of the erased paths in the metadata only, with the guard comparing paths. That is more general, but the guard reads a list it is also guarding.
3. **Holds and contact values.**
   - **Proposal:** a hold delays only names and the registration number. G7b: contact values without a function as evidence fall under no retention duty of their own, and the decision names the holds next to the ten years.
   - **Alternative:** a hold delays both classes. That is more cautious, but it keeps contact values for years without a tax reason.
4. **The documenting action.**
   - **Proposal:** a new action `AUDIT_VALUES_ERASED` for new writes; old `AUDIT_PSEUDONYMISED` records stay.
   - **Alternative:** keep `AUDIT_PSEUDONYMISED` and change only the wording of the documents. Fewer changes, but the record's name contradicts the decided meaning.
5. **Where the vouchers sentence goes.**
   - **Proposal:** `betrieb.md` §12, next to the audit retention, with a link from §4 (backups).
   - **Alternative:** §4 only.

   In both cases the sentence says that DE deletes no booking. DE holds bank data as bookings; whether a booking in DE is itself a „Buchungsbeleg“ is a question for the firm, not answered here.
6. **Hold by creation year or by tax year.**
   - **Proposal:** by the record's creation year `Y` (rule 5). It is the year the ten years count from, and it is what the job can decide.
   - **Alternative:** by the tax year whose assessment is open, which DE cannot map to an audit record of a Party without a rule of its own (G7a: „Unterlagenbezug“).

#### Decided (Entscheidung des Projektinhabers, 2026-12-27, Abend)

The owner read this section himself before the merge. His words (verbatim):

„== 2. #649, G7-Spec (VC-X-24 Teil 2): gelesen, Merge frei ==
1 bis 6 wie vorgeschlagen: ab dem Zeitpunkt der Änderung; zwei Spalten; Sperre nur für Namen und Registernummer; AUDIT_VALUES_ERASED neu, alte Einträge bleiben; Satz in betrieb.md §12 mit Verweis aus §4; Sperre nach Entstehungsjahr.“

„== Start-Gos für die Code-PRs, je nach Merge der Spec ==
G1 (VC-X-146), dann G7 (VC-X-24 Teil 2), dann G4 (VC-X-147). G1 und G7 vor dem Go-live. Der erste PR zu B7 hat sein Go und läuft dazwischen, wie es passt.“

Per question, each **as proposed:** 1. two years from the moment of the change; 2. two columns, one per class; 3. a hold delays only names and the registration number; 4. the new action `AUDIT_VALUES_ERASED` for new writes, old `AUDIT_PSEUDONYMISED` records stay; 5. the vouchers sentence in `betrieb.md` §12 with a link from §4; 6. the hold by the record's creation year.

#### As implemented (VC-X-24 Part 2)

Migration **0091** (`0091_audit_value_classes_and_holds`; verified at implementation: main 3b046df ends at 0090), PR #G7PR. Paths relative to `services/de-backend/src/`.

- **The classes and dates:** `domains/audit/personal-fields.ts`: `AUDIT_FIELD_CLASSES` (`CONTACT`: `email`, `phone`; `IDENTITY`: the five names), `auditContactDueFrom` (the same Berlin wall clock two calendar years later, 29 February as 28 February), `isAuditContactDue`, `isAuditClassDue(class, occurredAt, now, held)` (a hold delays only `IDENTITY`), `eraseAuditMetadata(entityType, class, metadata)`; `AUDIT_PERSONAL_FIELDS` stays their union. The identity dates are the existing `auditDueFrom` and `auditRetentionCutoff`.
- **Migration 0091:** `contact_erased_at` and `identity_erased_at` replace `pseudonymised_at` (values moved, see deviation 3); `audit_metadata_erased(entity_type, value_class, old, new)` replaces `audit_metadata_pseudonymised`; `audit_record_guard()` is replaced (rule 4); the indexes `audit_record_contact_due_idx` and `audit_record_identity_due_idx` replace `audit_record_retention_idx`; the table `audit_retention_hold` with its CHECKs, the composite foreign key to `party (id, mre_realm_id)` and the guard `audit_retention_hold_guard()` on insert, update, delete and truncate. `down` refuses while a record has `contact_erased_at` without `identity_erased_at` or a hold exists, then moves `identity_erased_at` back and restores 0076's function, guard and index verbatim (the test compares `pg_get_functiondef` and the index definitions with a schema migrated to 0090). The down chains of three schema tests and the record-exclusion list of `loan-outside-letting-unchanged.e2e.test.ts` (the new table) are extended.
- **The job:** `infrastructure/postgres/audit-retention.ts`, `pseudonymiseDueAuditRecords(db, now)`: first the `CONTACT` pass, then the `IDENTITY` pass (created before `auditRetentionCutoff(now)` and no unreleased hold on the record's Party and Berlin creation year), each in batches of 500 with `FOR UPDATE SKIP LOCKED`; `eraseAuditRecordClass` writes one class and one `AUDIT_VALUES_ERASED` record with `{ auditRecordId, class, paths, marker, basis, dueSince }`. It answers `{ erased, contact, identity, holds }`; the log line is rule 8's.
- **The procedure:** `infrastructure/postgres/audit-erasure.ts`: per record and class the paths, the due date (`CONTACT` the instant, `IDENTITY` the last day of retention), the erasure time and the state (`DUE`, `WITHIN_RETENTION`, `HELD`, `ERASED_NOW`, `ALREADY_ERASED`, `NO_PERSONAL_VALUE`); the Party's holds with the number of records of their year (also 0, edge case 6). `--apply` erases `CONTACT` at once and `IDENTITY` only when due and not held.
- **The holds:** `infrastructure/postgres/audit-hold.ts` (`auditHold`, `runAuditHoldCli`), the entry point `audit-hold.ts` (`dist/audit-hold.js`) and `scripts/ops/audit-hold.sh`. No route, no command in `composition.ts` (an operations script like `audit-erasure.sh`), no cockpit; `ui-guide.md` is not touched.
- **The service role:** `UPDATE (metadata, contact_erased_at, identity_erased_at)` on `audit_record`; the hold table has the role's ordinary table rights, its guard refuses removal.
- **Documents:** `betrieb.md` §12 (rule 8's wording, what remains, the vouchers sentence in §12.1 with a link from §4, the holds in the new §12.3); `beratungsfragen.md` §§ 6 and 7; the column grants in `api-design.md` §58Z; the release note in `CHANGELOG.md`.

**Deviations and decisions within the rule:**
1. **Names kept.** The job keeps its names (`pseudonymiseDueAuditRecords`, `startAuditPseudonymisation`, `AUDIT_PSEUDONYMISATION_BATCH`, the file `audit-retention.ts`), so `main.ts` and its wiring test stay as they are; only the documents, the log line and the new action say „gelöscht“/„erased“.
2. **`dueSince`.** The instant the class became due (`CONTACT`: two years after the change; `IDENTITY`: `01.01.(Y + 11)` Berlin); for a request that erases earlier, the request's time. The spec names the field, not its value.
3. **The move of `pseudonymised_at`.** Every value goes into `identity_erased_at`; into `contact_erased_at` only where an `email` or `phone` path holds a marker (0076 replaced every non-null value, so a marker there means the record had a contact value). The guard is off for the move only.
4. **One unreleased hold per (Party, year)** (a partial unique index); a second `--set` answers „schon gesperrt“ (status 1), a `--release` without a hold „nicht gesperrt“ (status 1). A released hold stays, and the year can be held again. Beyond the spec's CHECKs: `reason` not blank, `released_at` not before `created_at`, and an insert already released is refused.
5. **The hold records.** `AUDIT_HOLD_SET` carries `{ holdId, year, reason }`, `AUDIT_HOLD_RELEASED` `{ holdId, year }`; the Party id is the record's `entity_id`, the actor `SYSTEM`/`audit-hold`. The CLI prints ids and the year, never the reason.
6. **Order of the classes.** In a run and in `--apply`, `CONTACT` is written before `IDENTITY`, so a record never has its names erased before its contact values; both in one run give two records.
7. **The job's hold check** compares `audit_retention_hold.party_id` with the record's `entity_id` and the Berlin year `EXTRACT(YEAR FROM occurred_at AT TIME ZONE 'Europe/Berlin')`; it needs no Realm, as the Party id is unique and the hold's Realm is the Party's. The procedure lists only holds of the requested Realm.
8. **Daylight saving.** A wall clock that does not exist two years later (the spring change) is due one hour later; one that occurs twice (the autumn change) at its later instant. The spec does not name these cases; both delay by at most an hour.
9. **The contact selection** uses a coarse SQL bound (two years less two days) for the index and decides each record by `isAuditContactDue`.

**Tests:** `domains/audit/personal-fields.test.ts` (classes, dates, Berlin, year boundary, 29 February, daylight saving, holds as input); `infrastructure/postgres/audit-record-guard-schema.test.ts` (the guard per class with counter-checks, the hold table, up and down of 0091 with both refusals, down of 0076 below it); `audit-retention-repository.test.ts` (edge cases 1, 2, 4, 5 and 8, a hold blocks only `IDENTITY`, release, the Berlin hold year, Realm isolation, batches, restore); `audit-erasure.test.ts` (edge cases 3 and 6, the dry run with both classes and holds, another Realm); `audit-hold.test.ts` (set, release, records, edge case 7, the CLI and the script); `audit-retention.test.ts`, `service-role.test.ts`, `audit-history-unchanged.e2e.test.ts` adjusted.

**Mutations** (each alone, restored from a copy; all red):

| # | Mutation | Where | Red tests |
|---|---|---|---|
| 1 | `CONTACT` due after ten years | `isAuditContactDue` | domain, job (7) |
| 2 | `CONTACT` due two years from the end of the year | `auditContactDueFrom` | domain, job (11) |
| 3 | a hold blocks `CONTACT` | job selection | job (1) |
| 4 | a hold ignored for `IDENTITY` | job selection | job (4) |
| 5 | the guard allows a second write of the same class | migration 0091 | schema (1) |
| 6 | the guard allows `IDENTITY` paths in a contact write | migration 0091 | schema (2) |
| 7 | the procedure replaces `IDENTITY` within the ten years | `audit-erasure.ts` | procedure (3) |
| 8 | a hold on another Realm's Party accepted | `audit-hold.ts` | hold (2) |
| 9 | `down` not refusing | migration 0091 | schema (1) |
