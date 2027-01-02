# CI checks

The catalog of every automated check of this repository: what it proves, where it runs, and its state. It is the one
place for this list; the backlog item of a new check (e.g. VC-X-84) points here instead of repeating it. Adding a check
follows the skill [`.claude/skills/add-ci-check/SKILL.md`](../../.claude/skills/add-ci-check/SKILL.md).

**Cost rule:** every check must be free. For a public repository GitHub-hosted runners, code scanning (CodeQL, SARIF
uploads), Dependency Review and secret scanning cost nothing. Paid services, self-hosted runners and tools that need a
licence for this repository are not used. If the repository were made private, CodeQL and Dependency Review would need
GitHub Advanced Security, and the runner minutes would count against the free quota.

## How a check is ticked

- `[x]` **active:** the check is in a workflow **and has run green on GitHub at least once**. The column "First green
  run" names the date and the run (a link or the run id). Creating the file is not enough.
- `[ ]` **planned / waiting:** specified here, not yet in a workflow, or in a workflow without a green run yet.
- A check that is switched off again goes back to `[ ]` with the reason in its notes; it is never deleted from the list.

## Existing checks

Workflow [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml), on every pull request and every push to `main`. These checks ran on `main` before this catalog was written, so they carry no "first green run" entry.

### Job `build-test`

| State | Check | Command / script | Proves |
|---|---|---|---|
| [x] | Image and action pins | `.github/scripts/image-pin-check.sh` | every image by digest, every action by commit SHA with version comment (VC-X-09, `betrieb.md` §11) |
| [ ] | Pin check of the proxy's Caddy image | `.github/scripts/image-pin-check-fixtures.sh` | `image-pin-check.sh` passes on the checkout and fails on each copy with one broken pin of `deploy/caddy`: the builder without digest, the builder of another Caddy, the final stage not the Caddy of `webapps/cockpit/Dockerfile`, `go.mod` with another Caddy (api-design §93B test 2, VC-X-130); waiting for its first run |
| [x] | MRE overlay integrity | `.github/scripts/mre-overlay-check.sh` | the MRE overlays are the pinned originals plus the documented patches, nothing else (`betrieb.md` §11.7, §11.8) |
| [ ] | `update.sh` against stand-ins | `.github/scripts/update-sh-check.sh` | the real `scripts/ops/update.sh` with stand-ins for `docker` and `curl` in a throwaway repository: after a failed build the next run builds, starts and checks the checkout; the checked commit is written only after passed checks; a failed build stops nothing; a failed backup lifts the write stop; a failed start with `--ja` keeps the stop, names two backups and `--schreiben-freigeben`; Strg-C after the stop and before the start lifts it, during the start keeps it; a lock with a live PID aborts, an orphaned one is removed; no proxy, no update; the order build, stop, backup, start; with two backup runs on one day step 5 names the directory of this run from the run's output line even beside a second new directory, without the line the one new directory and with two new directories none, and the state line names the checked commit in short form only (#706) (`betrieb.md` §9.6.3 tests 1, 2 and 4, VC-X-135); waiting for its first run |
| [x] | Build | `yarn build` | every workspace compiles |
| [x] | Typecheck | `yarn typecheck` | strict TypeScript in backend and UI |
| [x] | Lint | `yarn lint` | ESLint rules incl. the project's own restrictions (`coding-guidelines.md`) |
| [x] | File-size limit | `yarn size:check` | 600 lines of production code, 900 of tests per file |
| [x] | Format | `yarn format:check` | Prettier |
| [x] | Route inventory | `yarn api:inventory:check` | `api-inventory.md` matches the registered routes |
| [x] | Unit, integration and database tests | `yarn test` with PostgreSQL | the Vitest suites of backend and UI, incl. the acceptance tests ACC to ACC8 and the invariant suite |

### Job `compose-smoke`

| State | Check | Command / script | Proves |
|---|---|---|---|
| [x] | Proxy configuration | `compose-proxy-check.sh` | the proxy override renders, Caddy binds no wildcard, sign-up off, restart policies, `caddy validate` (`betrieb.md` §9); since VC-X-130 (api-design §93B test 1) Caddy built from `deploy/caddy` with `http.handlers.rate_limit`, the sign-in limit `on` with 10 by default, `caddy validate` with `off` and refused with an unknown value, the key `{remote_host}` and no `trusted_proxies` (the VC-X-130 part waits for its first run) |
| [x] | Stack start and health | `docker compose up --wait`, health endpoints | DE, MRE and the databases start; migrations applied; unauthenticated calls refused |
| [ ] | Healthcheck of the `pdfgenerator` | `compose-pdf-health-gate.sh`, right after the stack start | the `pdfgenerator` is `healthy` with its browser process running; its checks write nothing into its two volumes; a second container with a `CHROMIUM_BIN` that does not exist turns `unhealthy`, never `healthy`, while its `/health` answers (api-design §93C, VC-X-95; ticked after the first green run) |
| [x] | Service role of the DE backend | `compose-db-role-gate.sh` | `de-migrate` exited 0; `de-backend` connects as `de_app` only; as the owner it refuses to start with the remedy; `de_app` cannot delete or truncate the audit, change its triggers or create a temporary table (api-design §58Z, gate cases 1 and 2) |
| [x] | DE against real MRE | `compose-auth-smoke.sh` | sign-up, sign-in, Realm, property link, account, transaction through the real MRE; the sending switch of the DE backend unset: `GET /mre-rent-notices/sending` false, `POST /mre-rent-notices/send` 409 `SENDING_DISABLED` (VC-X-100) |
| [x] | Backup and restore | `compose-backup-smoke.sh` | `backup.sh`, `restore-de.sh` and `mongorestore` into side databases, counts compared; after the restore `de_app` has no rights until one run of `de-migrate` (api-design §58Z, gate case 3) |
| [x] | MRE contract tests | `mre.contract.test.ts`, `mre-documents.contract.test.ts`, `mre-tenants.contract.test.ts` | the MRE API behaves as DE expects, against the pinned images (VC-0-09); the second file pins the PDF route (api-design §37.12, VC-X-100), the third `PATCH /tenants/:id` for the lease editor (api-design §37.13, VC-X-103) |
| [ ] | Sending switch and `POST /emails` | `mre-emails.contract.test.ts` with the SMTP catcher of `docker-compose.mail-test.yml`, run twice (emailer switch off, then on; afterwards the emailer is restarted with `'false'`) | with `ALLOW_SENDING_EMAILS: 'false'` no mail leaves even with a mail account (the `emailer` overlay, `betrieb.md` §11.10); with `'true'` one mail with the PDF reaches the catcher and DE reads the notice (api-design §37.12, VC-X-100); waiting for its first run |
| [x] | PDF Realm isolation | `compose-pdf-realm-gate.sh` | no PDF of another Realm through Caddy (issue 396) |
| [x] | MRE Realm isolation | `compose-mre-security-gate.sh` | the hardening of issue 398 and the PDF route input checks (VC-X-93) hold; every case red on the plain images |
| [x] | Cockpit gate | `compose-cockpit-gate.sh` | UI, sign-in, refresh cookie attributes, sign-up closed through Caddy; `X-Request-Id` on `/api/v1/health` through Caddy with its JSON request line in the `de-backend` log, and the client address read from the trusted proxy (api-design §93A test 11, VC-X-10; two clients with two keys not provable on the runner) |
| [x] | Automatic restart | `compose-restart-check.sh` | every service comes back after a Docker daemon restart (`betrieb.md` §9.9) |
| [x] | Status as the installation checks it | `scripts/ops/update.sh --status`, after the restart check, with both Compose files, the cockpit hostname on loopback and Caddy's local CA trusted by the runner | the eight checks the Mac mini runs (`betrieb.md` §9.6.2) pass through Caddy unchanged, and the data count is read as the owner `de`; red on any failure, an unreadable count included, which the script itself reports (VC-X-107, Entscheidungen des Projektinhabers, 2026-12-17 and 2026-12-18) |
| [ ] | Update gate | `compose-update-gate.sh`, after the `update.sh --status` step | part 1: with the stop file, every `POST`, `PUT`, `PATCH` and `DELETE` of DE and MRE through Caddy answers `503` with `Retry-After: 60` and `X-Schreibstopp`, `GET` and `HEAD` reach DE, the gateway and the cockpit UI, sign-in and session renewal reach the authenticator; without it the stop is over, Caddy not restarted. Part 2: `update.sh --ja` onto a commit with a migration broken on purpose ends with the stop held and two complete backups named; the way back from the first (`betrieb.md` §9.5, §6 steps 4 to 8) gives the same count as before, the checked commit stays, the broken migration is not applied (`betrieb.md` §9.6.3 test 3 and Frage 5, VC-X-135); waiting for its first run |
| [ ] | Sign-in limit of MRE in Caddy | `compose-signin-limit-gate.sh`, last; the job sets `MRE_SIGNIN_RATE_LIMIT_EVENTS=1000` for the other gates, this one re-creates Caddy with the default | 10 sign-ins with a wrong password `401`, the 11th with the correct one `429` without a body, with `Retry-After` ≥ 1 and `Cache-Control: no-store`, and not at the authenticator (its log has the 10 calls); during the block refresh and `/api/v1/health` `200`, a `GET` on the path not `429`; Caddy's log has the lines with `401` and `429` and no address, header, e-mail, password, cookie or token; with `off` 12 sign-ins, none `429` (api-design §93B tests 3 to 5, VC-X-130; two addresses with two counters not provable on the runner); waiting for its first run |

### Job `browser-e2e`

| State | Check | Command / script | Proves |
|---|---|---|---|
| [x] | Browser run | `compose-browser-e2e.sh` (Playwright, Chromium) | the cockpit's flows in a real browser through Caddy (VC-X-70); the job sets `MRE_SIGNIN_RATE_LIMIT_EVENTS=1000` (VC-X-130) and `DE_RATE_LIMIT_REQUESTS_PER_MINUTE=3000` (VC-X-149, Entscheidung des Projektinhabers, 2027-01-02, #788: the suite is one client of the DE backend's request limit; the Mac mini and the Compose default stay at 600) |

## Security checks (VC-X-84)

| State | # | Check | Where | Proves | First green run | Notes |
|---|---|---|---|---|---|---|
| [ ] | 1 | CodeQL, `javascript-typescript` and `actions`, `security-extended` | `.github/workflows/codeql.yml` | no known vulnerability patterns in our code and workflows | — | workflow added; waiting for its first run |
| [x] | 2 | Dependency Review, `fail-on-severity: moderate`, licence policy, runtime and development scopes | `.github/workflows/dependency-review.yml` (pull requests only) | a pull request adds or upgrades to no dependency with a known vulnerability | 2026-12-26, #609 (run 51939762720) | proved on #609 (typescript-eslint 8.76.0 → 8.77.0, a change of `yarn.lock`, merged 2026-12-26): the run shows `yarn.lock` under „Dependency Changes“ with the changed npm packages, no vulnerable package and no licence finding, so GitHub's dependency graph reads the Yarn 3 lockfile. Licence check on since VC-X-84 part 2's licence policy (Entscheidung des Projektinhabers, 2026-12-22; [owner-decisions §10](owner-decisions.md)): `deny-licenses` with GPL, AGPL, LGPL (each as bare, `-only` and `-or-later` identifier), SSPL-1.0, EUPL-1.2, CC-BY-NC-4.0, CC-BY-SA-4.0; no allow-list; unknown licences (`LicenseRef-clearlydefined-OTHER`) only in the job summary; exceptions per package by `allow-dependencies-licenses` (purl) with a backlog row. `deny-licenses` is deprecated in the action; when a major update removes it, switch to `allow-licenses` (VC-X-116). **Named advisory exception** since VC-X-130 (Entscheidung des Projektinhabers, 2026-12-26): `allow-ghsas` in `.github/workflows/dependency-review.yml` with exactly GHSA-mgcc-cww5-fp2q, GHSA-4w3g-jfj2-cw2q and GHSA-vvm8-gf78-28g4 (`github.com/go-jose/go-jose/v3`, pulled in by Caddy through `deploy/caddy/go.mod`; no fixed v3 exists); the reasons are in the workflow's comment; removed with VC-X-133; every other advisory still blocks |
| [ ] | 3 | Trivy v0.77.0 image scan, HIGH and CRITICAL, **report only** (ADR-045) | `.github/workflows/image-scan.yml`, `.github/scripts/image-scan-ref.sh` | known vulnerabilities in every image of the stack (built here and pulled), one job per service, the list read from the compose files | — | workflow added; waiting for its first run. Never fails on a finding (ADR-045): findings in the job summary, on `main`/weekly/by hand also in the Security tab (`image/<service>`). After the first run on `main` the owner reviews the list and decides on blocking (ADR-045 rule 4). Tested locally: the service list (13 services) and the references of pulled and built images; the scan itself only runs on GitHub. `TRIVY_VERSION` is raised by hand |
| [ ] | 4 | actionlint 1.7.12 (with ShellCheck over every `run:` script) and zizmor 1.33.1 (offline audits), from PyPI at fixed versions | `.github/workflows/workflow-lint.yml`, exceptions in `.github/zizmor.yml` | the workflows and `dependabot.yml` have valid syntax, no script injection, no excessive permissions, no persisted credentials | — | workflow added; waiting for its first run. Run locally on 2026-12-10: actionlint found `ls \| grep` in `ci.yml` (replaced by a glob, same 79 migrations), zizmor found three checkouts in `ci.yml` without `persist-credentials: false` (set) and no Dependabot cooldown (four ecosystems). Dependabot cooldown: 4 days for every entry of `dependabot.yml` (Entscheidung des Projektinhabers, 2026-12-12; security updates have none); zizmor's `dependabot-cooldown` is configured with `days: 4` in `.github/zizmor.yml` instead of being ignored, so an entry without a cooldown or with fewer days is a finding. Online audits of zizmor (e.g. that a pinned SHA belongs to the action's repository) are not enabled yet |
| [ ] | 5 | ShellCheck 0.11.0 (`shellcheck-py` from PyPI, fixed version), severity `warning` and above | `.github/workflows/shellcheck.yml` | every tracked `*.sh` (the CI gates in `.github/scripts/`, backup, restore, erasure and update in `scripts/ops/`) has no quoting, variable or error-handling faults | — | workflow added; waiting for its first run. Run locally on 2026-12-10 over all 14 scripts: `scripts/ops/` without findings; the two Realm gates had 12 false positives (SC2154, variables set by `printf -v`), suppressed per file with the reason; 23 style notes (SC2116, SC2086, SC2015) remain visible, not failing. The version is raised by hand (`SHELLCHECK_PY`), Dependabot does not cover it |
| [ ] | 6 | Markdown links (own checker, Python standard library) | `.github/workflows/markdown-links.yml`, `.github/scripts/markdown-links.py` | every relative link and anchor in the tracked Markdown files resolves (anchors derived as GitHub derives them); external links are not fetched | — | workflow added; waiting for its first run. Run locally on 2026-12-10: no broken link on this branch (52 files) nor on `docs/readme-and-contributing` (58 files); counter-check with a test file: a missing file, a missing anchor in another file, a missing anchor in the same file and a reference definition reported, umlauts, duplicate headings, folders, `<a id>`, code blocks and external links handled |
| [ ] | 7 | hadolint (optional) | workflow | Dockerfile best practices | — | optional |
| [ ] | 8 | OpenSSF Scorecard (optional) | workflow | public rating of the repository's security practice | — | optional |

## Project site (VC-X-85)

Workflow [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml); guide `docs/development/projektseite.md`.

| State | Check | Where | Proves | First green run | Notes |
|---|---|---|---|---|---|
| [ ] | Site check | job `check`, `.github/scripts/site-check.py` | the site's numbers match the repository (routes, migrations, test files, acceptance tests), no resource from another server, every local link and anchor resolves | — | on every pull request and push to `main`; blocks. Run locally on 2026-12-10: 0 problems; counter-check with a wrong number, an external stylesheet, an external CSS `url()`, a missing file and a missing anchor: all five reported, `--write` repairs the number |
| [ ] | Release check and deploy | jobs `build`, `deploy` | no placeholder left in Impressum and Datenschutz; the site published to GitHub Pages | — | only on `main` and only with the repository variable `SITE_PUBLISH = true`, set by the owner (guide section 3); today 8 placeholders, so not publishable yet |

## Repository settings (not code)

These are switched on by the owner in the repository settings; they are ticked here with the date they were switched on.

| State | Setting | Where | Why |
|---|---|---|---|
| [ ] | Secret scanning with push protection | Settings → Code security | blocks pushes that contain a token, password or key |
| [ ] | Private vulnerability reporting | Settings → Code security | the reporting path of `SECURITY.md` |
| [ ] | Dependabot alerts | Settings → Code security | alerts on known vulnerabilities in dependencies (the updates themselves are configured in `.github/dependabot.yml`) |
| [ ] | Approval of workflows from outside contributors | Settings → Actions → General | code from a fork runs only after a maintainer has looked at it |
| [ ] | Branch protection on `main` | Settings → Branches | pull request required; the jobs above as required checks |
| [ ] | GitHub Pages: source "GitHub Actions", environment `github-pages` limited to `main`, variable `SITE_PUBLISH` | Settings → Pages, Environments, Variables | the project site is published from `main` only, by the workflow only (`docs/development/projektseite.md` section 3) |
