---
name: release
description: Prepare a version of Vermieter Cockpit DE for tagging - choose the version number, write the release pull request (CHANGELOG section, SECURITY supported versions, STATUS, project site), check what must be green, and draft the release notes; the tag itself is only ever created by the project owner. Use when someone asks for a release, a version, a tag or release notes.
---

# Prepare a release

The process is `docs/development/release.md`. While its status line says "proposal", say so to the person you work for
and follow it as a proposal. This skill is the agent's part of it: everything up to the tag. **Creating, pushing, moving
or deleting a tag, and publishing a GitHub release, is only the project owner's**, even when asked, and even if your
tools could do it.

## 1. Choose the version

- Read `CHANGELOG.md` `[Unreleased]` and the merged pull requests since the last tag (`git log <last-tag>..main`, or the
  whole history before the first tag).
- MAJOR, MINOR or PATCH by `release.md` section 2. Any breaking change for an installation or a client of `/api/v1` is
  MAJOR from `1.0.0` on; before it, a `0.x` minor that says so in the changelog.
- `v1.0.0` only together with the documented go-live (`docs/development/freigabe-afa-erfassung.md`); never propose it
  earlier.
- Name the version and the reason in one line to the person you work for before writing anything.

## 2. The release pull request

Branch `docs/release-vX.Y.Z`, title `release: vX.Y.Z`. It changes only:

1. `CHANGELOG.md`: move the `[Unreleased]` entries into `## [X.Y.Z] - YYYY-MM-DD`; keep an empty `[Unreleased]`.
   Breaking changes first, each with what an operator must do; a `0.x` section starts with "Pre-release: not for real
   data". Every entry is true for the merged code; nothing planned goes in.
2. `SECURITY.md` "Supported versions".
3. `docs/STATUS.md`: "As of" and any status that moves.
4. The project site, where `site/` exists: `.claude/skills/update-project-site/SKILL.md`.
5. For `v1.0.0`: the go-live entry of `freigabe-afa-erfassung.md` is prepared with the owner; its commit is filled in by
   the owner after the merge.

No code changes in a release pull request; a fix found while preparing it is its own pull request first.

## 3. What must hold before the merge

- Every CI check of the pull request is green, the security checks included (`docs/development/ci-checks.md` where it
  exists). Report which ran; never claim one that did not.
- No open issue blocks the release; the owner has read the changelog section.

## 4. Hand over

- Commit only if the person you work for wants you to; otherwise propose the message
  (`docs(release): vX.Y.Z vorbereiten`) and the `git add` list.
- Give the owner the release notes (the changelog section) ready to paste, and point to `release.md` section 6 for the
  clicks: tag `vX.Y.Z` on the merge commit of `main`, "Set as a pre-release" for `0.x`.
- Afterwards, never edit a released changelog section except to fix a plain error, and say so in the pull request.
