# Releases and version tags

**Status:** proposal (2026-12-10), not yet decided by the project owner. No version is tagged yet. Until the owner
decides, this document describes how releases would work; the decision is recorded here as „Entscheidung des
Projektinhabers, YYYY-MM-DD“ and this status line changes.

## 1. Why tags

A tag names one commit as a version. For this project it does three things:

- **A fixed reference:** installations, the test environment, the project site and bug reports name a version instead of
  a moving `main`.
- **The record of a rule state:** the documented go-live is the freeze point of the Phase-7 tax rules
  (api-design §58F; `docs/development/freigabe-afa-erfassung.md`). The tag on that commit makes it verifiable which code
  and which rule versions applied from then on.
- **Support:** `SECURITY.md` supports the latest release once one is tagged.

## 2. Version scheme

Versions follow [Semantic Versioning](https://semver.org/): `vMAJOR.MINOR.PATCH`, the tag with a leading `v`.

| Part | Raised when a release … |
|---|---|
| MAJOR | breaks an existing installation or client: a removed or changed route or field of `/api/v1`, a migration that needs a manual step, a changed or removed setting in `.env` or the compose files, a removed feature |
| MINOR | adds something without breaking: a feature, a route, a field, a UI area, a new rule version (with its note in the changelog) |
| PATCH | only fixes: a bug, a security fix, documentation, dependencies without behaviour change |

`0.x` versions are **pre-releases**: not for real data, and a minor step may still break things (the changelog says so).

## 3. The planned stages

| Version | When | Meaning |
|---|---|---|
| `v0.1.0`, pre-release | once the open pull requests on documentation, contribution and CI (VC-X-84) are merged | backend phases 0–8 with their acceptance tests, the cockpit's first usable slice and financing; productive AfA recording off; **not for real data** |
| further `v0.x` | as features land (UI areas, go-live preparations) | pre-releases |
| `v1.0.0` | on the day of the documented go-live (`docs/development/freigabe-afa-erfassung.md`, go-live entry) | the first productive release; its commit is the Phase-7 freeze point named in the go-live entry |

## 4. Who tags

**Only the project owner** creates tags and GitHub releases, or an agent on the project owner's explicit instruction in
the chat. Contributors and agents prepare the release pull request (section 5) and never create, move or delete a tag
without that instruction. A published tag is never moved or deleted; a mistake is fixed by the
next version.

## 5. Preparing a release (pull request `release: vX.Y.Z`)

Branch `docs/release-vX.Y.Z`. The pull request changes only:

1. **`CHANGELOG.md`:** the entries under `[Unreleased]` move into a new section `## [X.Y.Z] - YYYY-MM-DD` (the planned
   date, corrected on the day if it slips); `[Unreleased]` stays, empty. Breaking changes first, with what an operator
   must do. A pre-release says "Pre-release: not for real data".
2. **`SECURITY.md`**, "Supported versions": the new version (for `v1.0.0`: "the latest `1.x` release").
3. **`docs/STATUS.md`:** the "As of" date and, where it moves, the status.
4. **The project site** (`site/`, where it exists): numbers and status by `.claude/skills/update-project-site/SKILL.md`.
5. For `v1.0.0` only: the go-live entry in `docs/development/freigabe-afa-erfassung.md` is prepared with the owner; it
   names the commit only after the merge, by the owner.

Before it is merged:

- every CI check on the pull request is green, including the security checks (`docs/development/ci-checks.md`);
- no open issue is labelled as blocking the release;
- the owner has read the changelog section.

## 6. Tagging (the owner)

The owner tags, or an agent on the owner's explicit instruction in the chat. After the release pull request is merged,
on GitHub:

1. **Releases → Draft a new release.**
2. **Choose a tag:** type `vX.Y.Z`, "Create new tag on publish", **Target: `main`** (the merge commit of the release
   pull request; check it under "Recent commits").
3. **Release title:** `vX.Y.Z`; **description:** the version's section from `CHANGELOG.md`.
4. For a `0.x` version: tick **"Set as a pre-release"**. For `v1.0.0` and later: "Set as the latest release".
5. **Publish release.**

Optional, for verifiable tags: create a **signed** tag locally and push it, then draft the release on that tag:

```bash
git switch main && git pull
git tag -s vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z
```

## 7. After the tag

- Installations and the test environment can pin the version: `git checkout vX.Y.Z`.
- Backlog rows and issues name the release they shipped in.
- Fixes for a released `1.x` go to `main` and ship as the next patch or minor version; there are no maintenance branches
  until the owner decides otherwise.
