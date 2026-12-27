---
name: spec-first-change
description: Change specified behaviour the way this repository does it - backlog item, spec PR with numbered open questions, the project owner's recorded decision, then the code PR with "As implemented". Use before any change to an API contract, the data or domain model, a business or German tax rule, a calculation, an MRE integration behaviour or an operations decision that affects data; not for typo fixes, CI changes (add-ci-check) or dependency bumps.
---

# Spec first, then code

The documents in `docs/` are the specification (`AGENTS.md` §2, §31). Behaviour changes in two pull requests: first the
specification with its open questions, then, after the project owner has decided them, the code. This skill is that
procedure. Follow it in order; do not write production code for a change that has no decided specification.

## 0. Does the change need a spec?

**Yes**, when it changes anything a document specifies: an API contract (route, field, status, error code, parameter),
the data or domain model, a business rule (`docs/product/business-rules.md`), a German tax, WEG, rent or depreciation
rule, a calculation or rounding, MRE integration behaviour, an idempotency, concurrency or audit guarantee, or an
operations decision about data (retention, backup, access).

**No**, for: a bug fix that restores what the specification already says (name the section in the pull request),
documentation fixes, refactoring without behaviour change, tests for specified behaviour, CI (`add-ci-check`), dependency
updates without contract change.

**Stop instead** (`AGENTS.md` §33) when two authoritative documents conflict, an accepted ADR would be violated, a German
rule is needed but unspecified, or financial provenance would be lost: describe the problem and the options, do not
choose.

## 1. The backlog item

- Find the item in `docs/development/backlog.md`. If there is none, add a row with the next free number of its section
  (cross-cutting: the next `VC-X-<n>`; check `main` and every open branch for the number), state `planned`, and who
  asked for it and when.
- The row carries the state only (`planned`, `specified, open questions pending`, `decided`, `done (#PR)`); the content
  lives in the specification it points to.

## 2. The spec pull request (documents only, no production code)

Where the section goes: for API behaviour `docs/architecture/api-design.md`, or, for a domain already split out of it,
that domain's file `docs/architecture/api/<domain>.md` (the table under the title of `api-design.md` lists them; a
section moved there is changed there, and its "As implemented" goes there too); `data-model.md` / `domain-model.md` for
the model, `docs/product/business-rules.md` for rules, `docs/germany/*` for German law, the phase plan for phase
decisions. A new section of the API design takes the **next free number or letter** across `api-design.md` and
`api/*.md` together (`grep -h '^# ' docs/architecture/api-design.md docs/architecture/api/*.md`), verified on `main` and
on every open branch (e.g. "§58W: the next free letter after §58V"). When a domain is split out, every numbered heading
moved (`§19`, `§19.1`, …) keeps its old anchor in `api-design.md` as an `<a id>`, so every old link and citation resolves. Write it in English; quotes of the owner stay verbatim in German.

Use the structure of the recent sections (§58W, §30.1A of the API design are good models):

1. **Title** with the backlog id and the migration state: `# 58W. <What> (VC-X-61, specified: no migration)`.
2. **Status:** one paragraph, kept current through the life of the section (specified → decided → implemented).
3. **What it amends** and **Unchanged guarantees:** which sections and rules change, and what explicitly does not
   (statuses, money sums, Realm isolation, existing answers).
4. **The decided basis (verbatim):** the owner's words that created the item, with date. Never paraphrase them.
5. **As the code stands (main `<sha>`):** what the code does today, read from the code, with paths. Not from memory.
6. **The rule (proposal)** and **Edge cases (proposal):** numbered, precise, testable.
7. **Effect on existing clients and tests**, **Tests the implementation needs**, and **Mutations** (each applied alone,
   each must turn a test red).
8. **Migration:** `none`, or "the next free number at implementation" - never a fixed number in a spec, numbers collide.
9. **Release note** when users or operators notice the change.
10. **Open questions:** numbered; each with a **Proposal** and its **Alternatives** and their consequences. Questions the
    owner must decide are never answered silently in the text.

Then: the backlog row to `specified, open questions pending (§<section>)`, and the pull request description lists the
open questions with their proposals.

## 3. The decision

- Only the **project owner** decides open questions. Record the answer in a subsection
  `### Decided (Entscheidung des Projektinhabers, YYYY-MM-DD)`, quoting the owner's words verbatim, and say per question
  "as proposed" or what differs. Update the Status paragraph and the backlog row.
- A decision taken by anyone else (a contributor, an agent, a reviewer) is a **proposal**: write it as such, never as
  "Entscheidung des Projektinhabers". The same holds for ADRs: status `Proposed` until the owner accepts them.
- If the change meets `AGENTS.md` §32, write or amend the ADR in `docs/architecture/architecture-decisions.md` (format:
  ADR-043 to ADR-045; English, with a German version where the owner wants one) before the code.
- **Standing authorization:** a question that meets `AGENTS.md` §33A.1 and is not reserved by §33A.2 is decided by the
  agent. Record it as `### Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A,
  YYYY-MM-DD)`, never as "Entscheidung des Projektinhabers", and list it in the pull request (§33A.3). Reserved
  questions are collected and asked together (§33A.4).
- No decision, no code: an open question blocks the implementation of what it decides.

## 4. The code pull request

- Implement the decided rule, nothing more (`AGENTS.md` §36). Take the migration number at implementation; re-check it
  before the merge, since another pull request may have taken it.
- Every test of "Tests the implementation needs" exists; every listed mutation turns a test red (say which ones were run).
- Add `### As implemented (<backlog id>)` at the end of the section: numbered, what was built, every deviation from the
  spec with its reason, the migration, the tests. Set the Status paragraph and the title to `implemented`.
- Update everything the change touches (`AGENTS.md` §31): the glossary for a new term, `docs/development/api-inventory.md`
  (`yarn api:inventory`) for a route, the invariant suite for an invariant, `docs/STATUS.md` and `CHANGELOG.md` where they
  exist and the status moves, the backlog row to `done (#PR)`.
- Run the checks of `CONTRIBUTING.md`; never claim a check that did not run (`AGENTS.md` §37, §38).

## 5. Handing over

- Commit only if the person you work for wants you to; otherwise leave committing to them and propose the message in the
  repository's form (`docs(api): §58W Unbekannte Query-Parameter, Spezifikation (VC-X-61)`,
  `feat(api): unbekannte Query-Parameter ablehnen (VC-X-61)`) and the `git add` list.
- Branch names follow `CONTRIBUTING.md` (`<type>/<short-topic>`): `docs/…` for the spec pull request, `feat/…`, `fix/…`
  or `api/…` for the code.
- The pull request uses the template; the spec pull request ticks "Spec PR (documents first, no implementation)".
