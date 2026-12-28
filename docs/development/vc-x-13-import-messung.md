# VC-X-13: measuring the bank import (2026-12-28)

Backlog item VC-X-13 said: large bank imports hold one transaction and the account lock; measure first, then chunk the
write or move it to a job. This note records the measurement. It changes no behaviour: chunking or a job would change
how an import commits and would need its own specification first ([`spec-first-change`](../../.claude/skills/spec-first-change/SKILL.md)).

## How the import holds the lock (main `3ea893f`)

- `importBankStatement` (`application/bank-import.ts`) parses the file **before** any transaction: the adapter, the
  account check and the row errors run without a lock.
- `PostgresImportRepository.importStatement` (`infrastructure/postgres/import-repository.ts`) then runs **one**
  `READ COMMITTED` transaction: `SELECT … FROM financial_account … FOR UPDATE`, the batch row, a few set-based prefetch
  queries, the decisions in memory, inserts in chunks of 500 rows, the review items, the AuditRecord, commit.
- The lock is the account row only. Imports into the same account serialize, a resolve of a review item into that
  account waits (same lock order), and a manual booking into that account waits too: `createManual` reads the account
  `FOR SHARE` (`transaction-repository.ts`). Writes to **other** accounts are not blocked.

## What caps an import first

| Cap | Where | Value |
|---|---|---|
| Data rows per file | every `generic-csv` version, `MAX_ROWS` (`integrations/bank-import/generic-csv.ts`) | **10,000**; one more row is `400 TOO_MANY_ROWS`, refused before any lock |
| File size | `MAX_IMPORT_FILE_BYTES` (`api/imports.ts`) | 5 MiB (`413`); a 10,000-row synthetic file is about 0.6 MB, so the row cap comes first |
| Request time | Node's HTTP server default `requestTimeout` (main.ts sets none) | 300 s; no database `statement_timeout` or `lock_timeout` is set; Caddy sets no timeout |

So the largest import that exists is 10,000 rows, and the questions are how long that holds the lock and what waits.

## Method

`services/de-backend/src/bank-import-measure.e2e.test.ts`, **opt-in** and skipped by default and in CI
(`VC_X13_MEASURE=1`, with `DE_TEST_DATABASE_URL`; `VC_X13_SIZES` and `VC_X13_OUT` optional). Decided under standing
authorization (AGENTS.md §33A, 2026-12-28):

- The app is wired as in `main.ts` (the e2e composition with a fake MRE); a synthetic `generic-csv` v1 file is uploaded
  over HTTP. Every row is distinct, so every row is created (the worst case for writing); synthetic data only.
- A probe connection polls the account row with `FOR SHARE NOWAIT` every 2 ms. The first refusal marks the moment the
  import holds `FOR UPDATE`. A manual booking into the same account is then sent over HTTP, and a blocking `FOR SHARE`
  on the probe returns when the import has committed. "Lock held" is that span (± one poll interval).
- After each import the same file is uploaded again (every row a duplicate).
- Scenarios: 1,000, 2,500, 5,000 and 10,000 rows into an empty account, and four yearly 10,000-row files into one
  account (0 to 30,000 rows already stored), since the prefetch reads the account's existing rows.
- One row above `MAX_ROWS` is checked to be refused.

## Results

Three runs, local machine: a 4-core container, PostgreSQL 16 on the same host, Node 22. The Mac mini will differ; the
order of magnitude is what counts. Median of the three runs, in milliseconds:

| Scenario | Rows | File | Total | Before the lock | Lock held | Manual booking waited | Rows/s | Re-upload (all duplicates) |
|---|---|---|---|---|---|---|---|---|
| empty account | 1,000 | 58 KB | 329 | 53 | 274 | 281 | 3,000 | 232 |
| empty account | 2,500 | 149 KB | 219 | 53 | 166 | 171 | 11,400 | 81 |
| empty account | 5,000 | 299 KB | 370 | 59 | 311 | 316 | 13,500 | 137 |
| empty account | 10,000 | 600 KB | 757 | 115 | 642 | 651 | 13,200 | 271 |
| 10,000 stored | 10,000 | 600 KB | 774 | 105 | 669 | 675 | 12,900 | 272 |
| 20,000 stored | 10,000 | 600 KB | 816 | 110 | 705 | 710 | 12,300 | 280 |
| 30,000 stored | 10,000 | 600 KB | 831 | 113 | 717 | 723 | 12,000 | 287 |

- The first import of a run (1,000 rows) is slower than 2,500 rows: it is the first call after start (cold JIT and
  connections), not the size.
- The manual booking into the same account waited exactly as long as the lock was held and then succeeded (`201`).
- The growth with the stored history is small: about +12 % lock time from 0 to 30,000 stored rows.
- Heap growth during a 10,000-row import: about 25 to 35 MB.

## Conclusion

**Chunking or a job is not needed before the go-live.** A private landlord's yearly export (a few hundred to a few
thousand rows) holds the account lock for well under half a second here; the largest file the adapter accepts
(10,000 rows) holds it for about 0.7 s, even with three years already stored. Only bookings into the **same** account
wait, and only for that time; nothing times out.

Revisit when one of these changes: `MAX_ROWS` is raised above 10,000; an adapter without a row cap is added (a bank API
or CAMT with full history); several DE backend instances run (VC-X-11); or the measurement on the Mac mini shows a lock
time above about 5 s for a 10,000-row file. Then chunking needs a specification first: it would end the rule "one
file, one transaction" (a half-imported batch, the duplicate rules of data-model §70 across chunks).
