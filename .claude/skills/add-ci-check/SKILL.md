---
name: add-ci-check
description: Add, change or switch off an automated check in this repository's GitHub Actions (CodeQL, Trivy, ShellCheck, link check, a new test job), and decide whether it reports or blocks (ADR-045). Use for every change under .github/workflows or .github/scripts and for every item of VC-X-84. Keeps the CI catalog docs/development/ci-checks.md, the pins and betrieb.md in step.
---

# Add a CI check

The catalog [`docs/development/ci-checks.md`](../../../docs/development/ci-checks.md) is the one list of every check.
This skill is the fixed procedure for changing it. Follow the steps in order; do not skip the catalog or the pins.

## 1. Before writing the workflow

- Find the check in `docs/development/ci-checks.md`. If it is not there, add a row with state `[ ]` and the note
  `planned` first, and say in which backlog item it belongs (e.g. VC-X-84 part 3).
- **Free only.** The tool and the action must be free for this public repository: GitHub-hosted runners, code scanning,
  open-source tools. No paid service, no licence key, no self-hosted runner, no account outside GitHub. If a tool needs a
  licence for organisations or commercial use, check that it is free for this repository before using it; if unsure, stop
  and ask the project owner.
- Prefer a step in an existing job when the check needs what that job already builds (e.g. Trivy in `compose-smoke`,
  where the images exist); otherwise a new workflow file with one purpose.

## 2. Write the workflow safely

- `permissions:` at the top `contents: read`; a job gets only what it needs (`security-events: write` only for a SARIF
  upload).
- `actions/checkout` with `persist-credentials: false` unless a later step must push (none should).
- Never `pull_request_target` and never a checkout of the pull request's code with write permissions: pull requests come
  from forks.
- Never put `${{ github.event.* }}` text (titles, branch names, bodies) directly into a `run:` script; pass it through
  `env:` if it is needed at all.
- Triggers like the existing workflows: `pull_request` and `push` to `main`; a `schedule` only where new findings can
  appear without a push (CodeQL, image scans), with a minute that is not `0`.
- A `concurrency` group that cancels outdated runs of the same pull request, as in `ci.yml`.
- The workflow lint (`.github/workflows/workflow-lint.yml`: actionlint and zizmor) must stay green for the new file.
  Run both locally if you can (`pip install actionlint-py zizmor`, then `actionlint` and `zizmor --offline .github/`).
  An exception goes into `.github/zizmor.yml` for one rule at one file, with the reason.

## 3. Pin every action and image

- Every action as `owner/action@<40-hex commit SHA> # vX.Y.Z`. Find the SHA of the release tag with
  `git ls-remote --tags https://github.com/<owner>/<action>.git`; for an annotated tag take the line ending in `^{}`.
- Every container image as `tag@sha256:<digest>` (`betrieb.md` §11.3).
- Run `.github/scripts/image-pin-check.sh` locally; it must print `OK`.
- Add the workflow file and its actions to the table in `docs/development/betrieb.md` §11.1.
- Dependabot keeps the pins current; nothing to configure for a new action of an existing ecosystem.

## 4. Report or block

- A check over **what a pull request itself changes** blocks from the start: code and configuration of this repository
  (linters, CodeQL, link check, tests) and a dependency the pull request adds or upgrades (Dependency Review). Every
  finding is the pull request's to fix.
- A check over **existing content we do not control** (container images, upstream MRE, the installed third-party
  packages as a whole) starts **report only**,
  as decided for the image scan in ADR-045 (`docs/architecture/architecture-decisions.md`): no finding fails the job,
  findings go to the job summary and, outside pull requests, to the Security tab. It becomes blocking only by a decision
  of the project owner after the first findings have been reviewed, recorded as an ADR or an amendment of ADR-045, with
  the severity and the images or packages it applies to.
- A report-only check says so in its catalog row ("report only" and the ADR). Its "green run" is a run that completed
  and delivered its findings; it is ticked like any other check.
- Never switch a blocking check to report only to get a pull request green: fix the finding or suppress it narrowly (below).

## 5. Findings and false positives

- A new check on existing code may find real problems. Fixing them is its own change; do not mix fixes into the
  workflow pull request unless they are trivial.
- Suppress a false positive narrowly (one rule at one place, with a comment saying why), never by switching off the
  whole check or a whole rule set.
- A blocking check fails the job on a finding; whether a check blocks at all is decided by section 4.

## 6. Prove it runs, then tick it

- Push the branch to the fork (`origin`); GitHub Actions must be enabled in the fork. Wait for the run.
- Only after a **green run on GitHub** set the row to `[x]` and fill "First green run" with the date (`YYYY-MM-DD`) and
  the run link or id. Creating the workflow file is not a green run, and a local run is not either.
- If the run is red, the row stays `[ ]` and the note says why.

## 7. Documents and handing over

- Update in the same change: `docs/development/ci-checks.md`, `docs/development/betrieb.md` §11.1 (pins), the backlog
  row of the item (state only; the list of checks stays in the catalog).
- Commit only if the person you work for wants you to; otherwise leave committing to them. Either way, use the
  repository's message form, e.g.
  `ci(trivy): Image-Scan im Job compose-smoke (VC-X-84 Teil 3)`, and the `git add` list.
- In the summary, say which checks were run locally and which only run on GitHub; never claim a run that did not happen.
