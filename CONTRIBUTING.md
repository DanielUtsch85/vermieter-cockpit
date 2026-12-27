# Contributing

Thank you for your interest in Vermieter Cockpit DE. Contributions from anyone with a GitHub account are welcome: bug reports, questions, documentation, tests and code. Issues and pull requests may be written in English or German.

Please read [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) first. **Security problems are never reported publicly**; see [`SECURITY.md`](SECURITY.md).

## How this project is built

To be transparent about where the code comes from and who decides:

- **Most code is written by coding agents** (Claude), working from the specifications in `docs/` and the operating rules in [`AGENTS.md`](AGENTS.md). Their commits carry the agent as author or co-author.
- **The project owner decides** scope and domain questions; a pull request is merged after the critical review's „Gut zum Merge“ (see [Review and merge](#review-and-merge)). Decisions are recorded in the documents they affect, marked „Entscheidung des Projektinhabers“ with a date. Questions the owner has handed to the agents are listed in [`AGENTS.md` §33A](AGENTS.md#33a-standing-authorization-vollmacht); such a decision is marked „nach Vollmacht des Projektinhabers“ and the owner can overrule it.
- **CI is the gate, for agents and people alike.** No change is merged unless build, typecheck, lint, format, file-size limit, the test suites (including database, contract and browser tests) and the pin checks are green; see [Continuous integration](#continuous-integration).
- **German tax and WEG rules** are researched and, where noted, confirmed by a tax advisor. Who confirmed each point is listed in [`docs/germany/verification-checklist.md`](docs/germany/verification-checklist.md). The software does not give tax advice.

## Ways to contribute

| You want to … | Do this |
|---|---|
| report a bug | open an issue with the **Bug report** form |
| propose a feature or change | open an issue with the **Feature proposal** form, before writing code |
| question a German tax, WEG or rent rule as modelled | open an issue with the **Domain question** form, with a source (law, BMF letter, ruling, commentary) |
| fix documentation, typos, broken links | open a pull request directly |
| report a vulnerability | follow [`SECURITY.md`](SECURITY.md), never an issue |

The current state and what is planned next are in [`docs/STATUS.md`](docs/STATUS.md) and [`docs/development/backlog.md`](docs/development/backlog.md). Items without an owner decision yet are good candidates for discussion, not for an unannounced pull request.

## Workflow for a pull request

1. **Discuss first for anything beyond a small fix.** Open or comment on an issue, so we can agree on the approach and on the backlog item it belongs to. This avoids work that cannot be merged.
2. **Spec before code for API, data-model or domain changes.** The project changes its documents first (`docs/architecture/api-design.md`, the domain and data model, the business rules) in a spec PR, and implements in a second PR once the open questions are decided. See [`AGENTS.md`](AGENTS.md) §3 for what to read per change type and §31 for the documents a change must update.
3. **Fork, branch, implement.** Name the branch `<type>/<short-topic>` in lowercase with hyphens, the type one of `feat`, `fix`, `docs`, `test`, `chore`, `ops`, `api`, optionally with the backlog item or issue, e.g. `feat/vc-x-10-rate-limit`, `fix/import-balance-gap`, `docs/readme-and-contributing`. One coherent change per pull request, no unrelated refactoring (`AGENTS.md` §36). Commit messages are one line `<type>(<scope>): <summary>`, e.g. `fix(ledger): enforce split sum invariant`; the commit types are listed in [`coding-guidelines.md`](docs/development/coding-guidelines.md) §14 and differ on purpose from the branch types above (a branch names the kind of pull request, a commit the kind of change).
4. **Run the checks locally** as far as you can (see [Local development](#local-development)). If you cannot run one, say so in the pull request; never claim a check passed that you did not run.
5. **Update the documents** the change affects, including [`docs/STATUS.md`](docs/STATUS.md) when the change moves the project's status, and the backlog row of the item.
6. **Open the pull request** and fill in the template. CI runs on every pull request; a pull request from a fork runs with read-only permissions.

## Rules every contribution follows

- **Synthetic data only.** No real names, addresses, IBANs, tax figures or documents in code, tests, fixtures, screenshots, issues or pull requests.
- **Terminology from [`docs/glossary.md`](docs/glossary.md) is mandatory.** A new domain term updates the glossary in the same change.
- **Money is exact.** No floating point for amounts or shares; use the `Money` and exact-decimal types (`AGENTS.md` §20).
- **Versioned rules stay versioned.** Tax and depreciation rules are versioned code modules whose hashes are pinned in tests. A change to a rule's behaviour is a new rule version or an explicit, owner-approved change of the pin, never a silent edit.
- **German rule changes need a source.** A change to how a tax, WEG or rent rule is modelled names its legal source and updates `docs/germany/` and the verification checklist.
- **Upstream MRE stays upstream.** Changes to MicroRealEstate itself are a last resort and need a justification (`AGENTS.md` §6); fixes that belong upstream are proposed to the MicroRealEstate project as well.
- **Dependencies** are updated by Dependabot. Major versions are separate backlog items, not part of a feature pull request.

## AI-assisted contributions

Contributions written with the help of an AI coding agent are welcome under the same rules as any other. In addition:

- say so in the pull request template, and name the tool;
- you, the person opening the pull request, are responsible for the change: you have read the diff, it does what the description says, and the checks were run;
- point your agent at [`AGENTS.md`](AGENTS.md); it is written for exactly this purpose.

## Review and merge

- The project owner reviews every pull request ([`.github/CODEOWNERS`](.github/CODEOWNERS)). A pull request is merged after the critical review's „Gut zum Merge“ on its current head, once CI is green and the open questions are decided; the review checks every decision listed under "Decided under standing authorization" against [`AGENTS.md` §33A](AGENTS.md#33a-standing-authorization-vollmacht), and a reserved question among them blocks the merge.
- Questions the owner has to decide are asked in the pull request; the answer is recorded in the affected document as „Entscheidung des Projektinhabers“ with its date.
- Notable changes are listed in [`CHANGELOG.md`](CHANGELOG.md).
- Versions and tags follow [`docs/development/release.md`](docs/development/release.md). Only the project owner creates tags and releases; a contributor prepares the release pull request.

## License of contributions

The project is licensed under the [MIT License](LICENSE). By submitting a contribution, you agree that it is licensed under the same terms, and you confirm that you have the right to submit it.

## Rules for domain work

At minimum, do not implement significant domain behavior without consulting:

1. `docs/constitution.md`
2. `docs/architecture/architecture-decisions.md`
3. `docs/glossary.md`
4. the relevant domain/architecture document
5. `docs/architecture/mre-integration.md` for anything involving MRE

Do not infer upstream MRE semantics from generic property-management terminology.

Do not introduce speculative abstractions merely because they are common in other property-management systems.

## Local development

Requires Node.js 24 LTS (see `.nvmrc`). Yarn is pinned in the repository (`.yarn/releases`), as in MRE.

```bash
yarn install
yarn build         # compile all workspaces
yarn typecheck     # strict TypeScript check
yarn lint          # ESLint
yarn format:check  # Prettier (yarn format rewrites)
yarn size:check    # file-size limit
yarn api:inventory # regenerate docs/development/api-inventory.md
yarn test          # Vitest suites
```

Full local stack (DE backend + PostgreSQL, and MRE from the images of the pinned baseline commit; needs Docker):

```bash
docker compose up -d --build --wait
curl http://localhost:8090/health/ready   # DE backend
curl http://localhost:8080/health         # MRE gateway
```

The secrets in `docker-compose.yml` are development defaults; override them via `.env` (template: `.env.example`) and never use them in production. CI starts the same stack (`compose-smoke` job); the `browser-e2e` job adds `docker-compose.proxy.yml` and drives the cockpit in Chromium through Caddy (Playwright, `webapps/cockpit/e2e`, backlog VC-X-70; `.github/scripts/compose-browser-e2e.sh`). For a productive installation (reverse proxy as the one origin, VPN, backups) see [`docs/development/betrieb.md`](docs/development/betrieb.md) and `docker-compose.proxy.yml`.

Database tests (e.g. the Money ↔ `NUMERIC` round-trip) run when `DE_TEST_DATABASE_URL` points to a PostgreSQL database, e.g. `DE_TEST_DATABASE_URL=postgres://de_test:de_test@localhost:5432/de_test yarn test`; otherwise they are skipped locally. CI always runs them.

MRE contract tests require a running MRE API. With the Compose stack above:

```bash
MRE_CONTRACT_API_URL=http://localhost:8080/api/v2 REQUIRE_MRE_CONTRACT=1 \
  yarn workspace @vermieter-cockpit/de-backend vitest run src/integrations/mre/mre.contract.test.ts
```

They run separately in CI's Compose job; the regular test job skips them.

The DE backend lives in `services/de-backend` (modular monolith, see `docs/development/coding-guidelines.md` §2–3).

### Cockpit UI (`webapps/cockpit`)

The cockpit is a Vite app served under `/cockpit` ([ui-guide](docs/development/ui-guide.md) §7.1). It has no login of its own: sign-in, token refresh and the Realm list come from the MRE authenticator, the business data from the DE backend, all on one origin (`docs/architecture/mre-integration.md` §47.2). With the Compose stack above running:

```bash
yarn workspace @vermieter-cockpit/cockpit dev    # http://localhost:5173/cockpit/
```

The dev server is the one origin: it forwards `/api/v1` to the DE backend (`127.0.0.1:8090`) and `/api/v2` to the MRE gateway (`127.0.0.1:8080`); override with `COCKPIT_DE_URL` and `COCKPIT_MRE_URL`. Open it as `localhost`, the cookie domain of the refresh token in `docker-compose.yml`. A landlord account comes from MRE's sign-up (`POST /api/v2/authenticator/landlord/signup`, as in `.github/scripts/compose-auth-smoke.sh`), a Realm from MRE (`POST /api/v2/realms`); only an `administrator` of a Realm has DE access. `yarn workspace @vermieter-cockpit/cockpit build` writes `webapps/cockpit/dist` (base path `/cockpit/`), `… test` runs its Vitest suite (no database needed). Behind Caddy (`docker-compose.proxy.yml`) the UI is the service `cockpit-ui` (image from `webapps/cockpit/Dockerfile`: the build served by the pinned Caddy, SPA fallback for deep links, `Cache-Control: no-store` on `index.html`; upstream `COCKPIT_UI_UPSTREAM`, default `cockpit-ui:80`; `docs/development/betrieb.md` §9.1.1).

The design tokens come from `docs/development/design-tokens.css` (imported by `src/index.css`, named in `tailwind.config.ts`); the DTO types come from the backend as type-only exports (`@vermieter-cockpit/de-backend/client-contract`). `src/gate/backend-pin.ts` pins the backend state the UI is written against; its test fails when `docs/development/api-inventory.md` changes, so routes and DTOs are re-checked before the pin moves.

## Continuous integration

[CI](https://github.com/DanielUtsch85/vermieter-cockpit/actions/workflows/ci.yml) runs build, typecheck and Vitest tests with PostgreSQL. A separate Compose job starts the DE/MRE stack, exercises the integration flow and runs the MRE contract tests against the pinned baseline. The cockpit UI (`webapps/cockpit`) runs in the same steps as the backend: build, typecheck, lint, format, file-size limit and its Vitest suite. On every change CI also runs ESLint and Prettier (`yarn lint`, `yarn format:check`), the file-size limit (`yarn size:check`, 600 lines of production code, 900 of tests), the route inventory check (`yarn api:inventory:check`) and the image and action pin check (`.github/scripts/image-pin-check.sh`). The Compose job additionally renders the proxy override, validates the Caddyfile in the Caddy image, and runs the backup and restore scripts against the real stack. The [invariant suite](docs/development/invariant-suite.md) maps business rules to tests, including Realm isolation and concurrent writes. Further migration checks remain open under VC-X-03.
