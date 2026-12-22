# Security Policy

Vermieter Cockpit DE handles personal and financial data: tenants, bank accounts, loans, tax figures. Please help keep that data safe.

## Reporting a vulnerability

**Do not open a public issue, pull request or discussion for a security problem.** This repository is public; a public report shows every installation how to attack it before a fix exists.

Report it privately instead:

1. Open the repository's **Security** tab and choose **Report a vulnerability** (GitHub private vulnerability reporting).
2. Describe what is affected, how to reproduce it, and what an attacker could do with it. A minimal reproduction against the development stack (`docker compose up`) helps most.
3. Use synthetic data only. Never include real tenant names, IBANs, tax figures or other personal data, not even your own.

You can write in English or German.

## What happens next

- We confirm receipt and give a first assessment as soon as we can. This is a small project without an on-call team, so please allow a few working days.
- We work on the fix in a private advisory draft. You are welcome to take part there.
- When the fix is released, the advisory is published and credits you, unless you prefer to stay anonymous.
- Please give us reasonable time to release a fix before you disclose anything publicly.

## Scope

In scope:

- the DE backend (`services/de-backend`) and the cockpit UI (`webapps/cockpit`)
- the operations setup in this repository: `docker-compose*.yml`, `deploy/` (Caddy and the MRE overlays), `scripts/ops/`, `.env.example`
- the documented installation in [`docs/development/betrieb.md`](docs/development/betrieb.md)

Out of scope, please report upstream:

- vulnerabilities in [MicroRealEstate](https://github.com/microrealestate/microrealestate) itself that our overlays do not touch; report those to the MicroRealEstate project. If our deployment makes such a problem exploitable, report it here as well.
- vulnerabilities in third-party dependencies, unless our use of them makes them exploitable.

## Supported versions

The latest release is supported: `v0.1.0`, a pre-release, not for real data. Fixes go to `main` and come with the next version; older versions get no fixes. See [`CHANGELOG.md`](CHANGELOG.md) and the release process in [`docs/development/release.md`](docs/development/release.md).

## Hardening notes for operators

The project's own security decisions and open hardening items are documented in [`docs/development/betrieb.md`](docs/development/betrieb.md) (German) and in the cross-cutting backlog ([`docs/development/backlog.md`](docs/development/backlog.md), section 5). Run an installation only as described there, never with the development defaults of `docker-compose.yml`.
