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

**Status:** **implemented** (VC-X-24, migration 0076, PR #297; below, "As implemented (VC-X-24)"). **Open questions 1–11 decided by the owner on 2026-11-06** (verbatim under "Open questions (decided)" at the end of this section; Entscheidung des Projektinhabers, 2026-11-06): 1–3 and 5–11 as proposed; **4 by alternative (a)**: no key and no keyed token; each personal value due is replaced by the fixed marker `[entfernt:v1]`. With it `AUDIT_PSEUDONYM_KEY` and its `betrieb.md` §9.5 section do not exist, the guard (rule 6) checks the marker pattern, and rule 9 reduces to the owner's sentence. This document keeps the term „pseudonymisiert“; **no key exists**, nothing can be recovered from the marker, and the personal reference ends. The body below is amended accordingly (rules 1–9, the example, the tests, the mutations, the release note). Backlog VC-X-24 (review note on #38; `technology.md` §37 "retention/deletion policy"); go-live checklist issue #281, item 3. **Migration:** **0076** (`0076_audit_record_pseudonymisation`; verified at implementation: main 2448278 ends at 0075 and no remote branch carries a 0076). **Routes:** none (`?include=audit` is backlog VC-X-64, decision 11). Productive AfA recording stays **disabled**; nothing here touches it, and no unconfirmed tax assumption reads as released by it: the ten years are the owner's decision, not a confirmation by the tax advisor (decision 5 and advisor question 6 in `docs/germany/beratungsfragen.md`).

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
