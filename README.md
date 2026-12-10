# Vermieter Cockpit DE

**English** · [Deutsch](README.de.md)

A Germany-focused investment, finance, tax and condominium-management extension for [MicroRealEstate](https://github.com/microrealestate/microrealestate) (MRE), self-hosted, for private residential landlords in Germany.

> **Status:** Phases 0–8 of the backend are implemented, each shown end to end by an acceptance test. The cockpit UI covers transactions, import, rent reconciliation and financing. Productive AfA recording stays disabled until the tax advisor's answers are worked in and the owner releases it. The project is **not yet in production use**. Details: [`docs/STATUS.md`](docs/STATUS.md).

## What it does

MRE stays the core for rental operations: properties, tenants, leases, rent obligations. Vermieter Cockpit DE adds what German landlords need beyond that:

- a canonical, cash-only ledger with bank import and bank reconciliation
- ownership over time, acquisitions with costs and the land/building allocation
- loans with schedules, allocation across properties and remaining debt
- rent reconciliation between MRE's rent terms and the actual cash, with write-back to MRE
- security deposits and WEG (Wirtschaftsplan, Jahresabrechnung, Sonderumlage)
- tax classification, the tax year per property and owner, and AfA schedules

It supports tax preparation and analysis. It is not accounting software, not tax advice and not a replacement for MRE.

## Architecture at a glance

```text
┌─────────────────────────────────────────────┐
│           Vermieter Cockpit DE              │
│                                             │
│  Acquisition │ Finance │ WEG │ Tax │ Invest │
│                                             │
│        Canonical DE Cash Ledger             │
│                                             │
│          MRE Integration Layer              │
└──────────────────────┬──────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────┐
│              MicroRealEstate                │
│                                             │
│ Property │ Tenant │ Lease Definitions       │
│ Rent Obligations │ Operational Rent State   │
│ Documents │ Rental Operations               │
└─────────────────────────────────────────────┘
```

The guiding principle: **use MRE as the operational core, extend it where German landlord and investment requirements begin, and modify upstream MRE only where necessary.** MRE answers whether rent is settled; the DE ledger answers whether cash actually moved. The two are linked explicitly, never merged.

| Part | Where | Technology |
|---|---|---|
| DE backend | [`services/de-backend`](services/de-backend) | Node.js 24, TypeScript, Express, Kysely, PostgreSQL |
| Cockpit UI | [`webapps/cockpit`](webapps/cockpit) | React, Vite, Tailwind, TanStack Query |
| MRE | pinned upstream images, small overlays in [`deploy/`](deploy) | Node.js, MongoDB, Redis |
| Operations | [`docker-compose.yml`](docker-compose.yml), [`docker-compose.proxy.yml`](docker-compose.proxy.yml), [`scripts/ops`](scripts/ops) | Docker Compose, Caddy |

## Quick start

Requires Node.js 24 (see `.nvmrc`) and Docker. Yarn is pinned in the repository.

```bash
yarn install
yarn build && yarn test                       # all workspaces
docker compose up -d --build --wait           # DE backend + PostgreSQL + MRE
yarn workspace @vermieter-cockpit/cockpit dev # http://localhost:5173/cockpit/
```

Further commands, database and contract tests, the cockpit's dev setup and CI: [`CONTRIBUTING.md`](CONTRIBUTING.md). A productive installation (reverse proxy, access, backups, secrets): [`docs/development/betrieb.md`](docs/development/betrieb.md) (German).

## Where to read on

| I want to … | Read |
|---|---|
| know what is done and what is next | [`docs/STATUS.md`](docs/STATUS.md) |
| understand the product and its terms | [`docs/vision.md`](docs/vision.md), [`docs/glossary.md`](docs/glossary.md), [`docs/product/product-specification.md`](docs/product/product-specification.md) |
| understand the architecture | [`docs/architecture/architecture-overview.md`](docs/architecture/architecture-overview.md), [`docs/architecture/architecture-decisions.md`](docs/architecture/architecture-decisions.md) |
| use or extend the API | [`docs/architecture/api-design.md`](docs/architecture/api-design.md), [`docs/development/api-inventory.md`](docs/development/api-inventory.md) |
| contribute (anyone with a GitHub account) | [`docs/project-brief.md`](docs/project-brief.md), [`AGENTS.md`](AGENTS.md), [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| see every document | [`docs/README.md`](docs/README.md) |
| report a security problem | [`SECURITY.md`](SECURITY.md), never as a public issue |

When documents overlap, the authority hierarchy in [`AGENTS.md`](AGENTS.md) applies. The documents under `docs/germany/` are versioned domain knowledge, not legal or tax advice.

## License

MIT, see [`LICENSE`](LICENSE).
