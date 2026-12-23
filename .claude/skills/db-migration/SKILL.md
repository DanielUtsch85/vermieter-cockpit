---
name: db-migration
description: Write, renumber or test a PostgreSQL migration of the DE backend (services/de-backend/src/infrastructure/postgres/migrations) - numbering and registration, Realm scoping, money columns, invariants enforced by CHECKs and triggers, existing data, down, and the schema, concurrency, down/up and plan tests. Use for every new or changed table, column, constraint, trigger, function or index.
---

# Database migrations

The database is where this project's financial invariants are enforced last: a confirmed Transaction stays immutable,
splits sum exactly, shares never exceed one, a record never leaves its Realm. A migration that weakens that is a data
loss bug. This skill is the procedure; the rules come from `docs/development/coding-guidelines.md` §2, §8, §9 and
`AGENTS.md` §20, §24, §28, §29.

## 0. Before writing it

- The change is **specified and decided** (`.claude/skills/spec-first-change/SKILL.md`); the spec says what the database
  must enforce ("database-enforced") and whether existing rows are touched. No decision on a backfill, no backfill.
- Read the affected sections of `docs/architecture/data-model.md` and the aggregate boundaries
  (`docs/architecture/domain-model.md`). Do not add a column to avoid modelling, and no unstructured blob (`AGENTS.md` §28).
- Never edit or rename a migration that is on `main`: add a new one.

## 1. Name, number, registration

- File: `services/de-backend/src/infrastructure/postgres/migrations/NNNN_snake_case.ts`, exporting `up` and `down`.
- **The number is taken at implementation, never in a spec**: the next free number on `main`, checked against the open
  pull requests that add migrations. Kysely refuses to apply a migration whose name sorts before one already applied, so
  when another pull request with a higher number merges first, **renumber yours before merging** (file name, the key in
  `index.ts`, the references in docs and tests).
- Register it in `migrations/index.ts`: the import and the entry `'NNNN_name': mNNNN`, in order. `migrate.test.ts`
  checks that every file is registered and that numbers are ordered and unique; CI's `compose-smoke` checks that every
  file is applied in the real stack.
- Migrations run at backend start under `MIGRATION_ADVISORY_LOCK`, before the server listens; a failed migration aborts
  the start. So `up` must succeed on every database that exists, not only an empty one.

## 2. Writing `up`

- **Header comment:** the backlog id, the spec section, the owner's decision with date, what the migration adds and
  enforces, and what it deliberately leaves alone. Look at `0073`, `0076` or `0079` for the form.
- SQL through Kysely's `sql` template, one statement per `execute`. Name every constraint, trigger, function and index
  after its table and rule (`import_batch_continuity_or_missing`, `party_realm_name_idx`).
- **Realm scoping:** every business table carries `mre_realm_id text NOT NULL CHECK (mre_realm_id <> '')`. A reference to
  another Realm-scoped row is a **composite foreign key** `(id, mre_realm_id)`, so a row can never point into another
  Realm (see `0016_party.ts`: `UNIQUE (id, mre_realm_id)`).
- **Money:** a column pair `amount NUMERIC NOT NULL CHECK (scale(amount) <= 2 AND abs(amount) < 1e18)` and
  `currency TEXT NOT NULL CHECK (currency IN ('EUR'))`. Never `NUMERIC(p,s)`, which silently rounds (coding-guidelines §8).
  Exact fractions (shares) as numerator and denominator, never as a float.
- **Dates:** business dates as `date`, moments as `timestamptz`.
- **Invariants the spec calls database-enforced** go into the schema, not only into the repository:
  - `CHECK` for one row; triggers for rules across rows or over time;
  - **frozen fields** (a confirmed or closed row keeps its facts): a `BEFORE UPDATE` trigger refusing the write;
  - **status steps:** only the allowed transitions, `version = version + 1` exactly on each step, rows inserted only in
    their initial state;
  - **cross-row sums** (splits, shares, allocations): serialise on the parent row (`SELECT … FOR UPDATE` in the trigger
    or the repository), with **one fixed lock order** for every writer (e.g. Transaction before Loan), or two concurrent
    writers deadlock or both pass.
  - Error messages of triggers are stable and specific: the repository and the tests match on them.
- **Existing data:** state in the header what happens to existing rows. A new `NOT NULL` column needs a default or a
  decided backfill; a new CHECK or trigger checks only new writes unless the spec decides to check existing rows in `up`
  and abort on a violation. A backfill is deterministic and documented.

## 3. Writing `down`

- `down` restores the previous state **verbatim**: functions and triggers that `up` replaced are recreated exactly as the
  earlier migration defined them (copy them, do not rewrite them).
- When going down would lose or falsify data (a value with no place in the old schema, a marker that cannot be undone),
  `down` **refuses** with a clear message instead of dropping it silently (see `0073`, `0076`).

## 4. Tests (with `DE_TEST_DATABASE_URL`; CI always runs them)

- **Schema test past the repository** (`<feature>-schema.test.ts`): raw SQL proves each guard refuses what it must,
  **each with a counter-check** that the allowed write passes. Without the counter-check a guard that refuses everything
  looks correct.
- **Repository tests** for the use cases, including Realm isolation: another Realm's id is `404`, never read or changed.
- **Concurrency tests** for every rule across rows: two connections, the interleaving that would break the rule, under
  `READ COMMITTED` and `REPEATABLE READ`; the second writer must see the first or fail cleanly (see
  `rent-reconciliation-repository.test.ts`, `ledger-invariants.test.ts`).
- **`down` then `up`** on a schema with data: `down` restores or refuses as specified, existing rows untouched, `up` again
  works. Every hand-run `down` sits inside `withMigrationLock(…)`; `migration-lock-discipline.test.ts` fails otherwise.
- **Query plan test** for a new index or a new list query: `EXPLAIN` on a realistic data set shows the index is used
  (see the `*-repository.test.ts` files that run `EXPLAIN`).
- A test that migrates in its body or runs a `down` declares `{ timeout: 30_000 }`; a `down` test with a long down chain
  `{ timeout: 120_000 }` (coding-guidelines §9, VC-X-118). A test never drops its own schema; `vitest.global-setup.ts` does.
- Mutations: break the guard by hand once (drop the trigger, loosen the CHECK) and confirm a test turns red; say which.

## 5. Documents

- `docs/architecture/data-model.md` for the new structure; the spec section's "As implemented" names the migration and
  every deviation; `docs/development/invariant-suite.md` for a new invariant; the backlog row names the migration.
- Backup and restore need nothing for a new table (they dump the whole database); say so in the pull request if the
  migration changes restore order or triggers that fire on insert.

## 6. Before the merge

- Re-check the number against `main` and renumber if needed (section 1).
- State which database tests ran locally; never claim a run that did not happen (`AGENTS.md` §37).
- Commit only if the person you work for wants you to; the message form is e.g.
  `feat(ledger): Migration 0080 für <Regel> (VC-X-…)`.
