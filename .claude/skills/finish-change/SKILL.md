---
name: finish-change
description: The checklist before calling any change in this repository done or opening its pull request - scoped diff, checks actually run, every document that must move with the change (STATUS, backlog, CHANGELOG, glossary, inventory, specs), no stale statements left, decisions recorded honestly, the pull request template and the change summary. Use at the end of every change, code or documents.
---

# Finish a change

Most drift in this repository came from changes that were correct but left a statement elsewhere behind: a status that
said "not built yet" after it was built, a backlog row that said "not merged" after the merge. This skill is the last
step of every change and turns `AGENTS.md` §37 (before finishing) and §38 (change summary) into a procedure. The
domain-specific skills (`spec-first-change`, `db-migration`, `tax-rule-change`, `add-ci-check`) end here.

## 1. The diff is the change, nothing else

- `git status` and `git diff --stat` against the branch's base: only files the change needs. No `.DS_Store`, no build
  output, no local `.env`, no unrelated reformatting or refactoring (`AGENTS.md` §36).
- No real personal or financial data anywhere: code, tests, fixtures, docs, screenshots (`CONTRIBUTING.md`).
- One coherent change per pull request; if the branch is stacked on another, say so.

## 2. Checks: run them, and report exactly what ran

| Change touches | Run |
|---|---|
| any TypeScript | `yarn build`, `yarn typecheck`, `yarn lint`, `yarn format:check`, `yarn size:check` |
| backend behaviour | `yarn test` with `DE_TEST_DATABASE_URL` (database tests are skipped without it) |
| a route | `yarn api:inventory`, then `yarn api:inventory:check` |
| the cockpit UI | `yarn workspace @vermieter-cockpit/cockpit test`; the browser run is CI's `browser-e2e` |
| Markdown | the link check (`python3 .github/scripts/markdown-links.py`, where the repository has it) |
| workflows or scripts | the steps of `.claude/skills/add-ci-check/SKILL.md` |

A check that could not run is named as **not run**, with the reason. Never write that a check passed that did not run
(`AGENTS.md` §37, §38).

## 3. Every document that moves with the change

The rule behind the table: each fact has **one** place; other documents link to it and do not repeat it.

| If the change … | update |
|---|---|
| moves the project's status (a feature usable, a phase or slice done, a limit gone) | `docs/STATUS.md`, including its "As of" date; `README.md` only links there, never copy status into it |
| changes the state of a backlog item | its row in `docs/development/backlog.md`: the state and the pull request, nothing else |
| is visible to users or operators | `CHANGELOG.md` under `[Unreleased]` (Added / Changed / Fixed / Security) |
| implements a specified behaviour | the section's "As implemented (<id>)" and its Status paragraph (`spec-first-change`) |
| introduces or renames a domain term | `docs/glossary.md` (`AGENTS.md` §27) |
| adds or changes a route | `docs/development/api-inventory.md` by `yarn api:inventory`, never by hand |
| adds or changes an invariant | `docs/development/invariant-suite.md` |
| changes operations, backup, proxy or secrets | `docs/development/betrieb.md` |
| adds a CI check | `docs/development/ci-checks.md` (where the repository has it) |
| adds a document | `docs/README.md`, the documentation index |
| prepares a version | `.claude/skills/release/SKILL.md` (only the owner tags) |
| changes the authority hierarchy or agent rules | `AGENTS.md` and the files that list the hierarchy (`docs/project-brief.md`, `architecture-decisions.md`) |

## 4. No stale statement left behind

Search for what the change makes untrue, and fix it in the same pull request:

- the item's id and topic across `docs/`, `README*.md`, `CONTRIBUTING.md`, `AGENTS.md`:
  `git grep -n "<VC-id>"`, `git grep -n -i "<feature word>"`;
- typical stale phrases: "not built yet", "not merged", "planned", "next:", "open", "TODO", a pull request number with
  "not merged" that is merged, a version or count that changed (routes, migrations, test files);
- a status claim is true only when the code shows it: check the code, not another document.

## 5. Decisions are recorded honestly

- Only the project owner decides open questions; quote the decision verbatim with its date
  („Entscheidung des Projektinhabers, YYYY-MM-DD“). Anything decided by a contributor or an agent is a proposal, and an
  ADR from them is `Proposed`.
- A question decided under the standing authorization (`AGENTS.md` §33A) is marked „nach Vollmacht des
  Projektinhabers, AGENTS.md §33A, YYYY-MM-DD“ and listed in the pull request under "Decided under standing
  authorization".
- Questions the change leaves for the owner are listed in the pull request under "Decision for the owner", each with a
  proposal; they are not answered silently in the code.

## 6. The pull request and the summary

- Branch name `<type>/<short-topic>` (`CONTRIBUTING.md`). Commit messages as the recent history writes them:
  `<type>(<scope>): <imperative summary>`, e.g. `docs(readme): …`, `feat(cockpit): …`, `ci(codeql): …`.
- Commit only if the person you work for wants you to; otherwise propose the message and the exact `git add` list.
- The description follows `.github/pull_request_template.md`: what and why, the references (backlog item, spec section,
  owner decision), the kind of change, the checklist, **the checks that ran**, decisions for the owner, AI assistance.
  A stacked pull request names the one it sits on and says which commit to review.
- The change summary to the person you work for (`AGENTS.md` §38): what changed, why, important decisions, checks run,
  documents updated, migrations, open points. Short; no recap of every step.
