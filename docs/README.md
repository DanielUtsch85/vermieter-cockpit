# Documentation

The repository documentation is part of the product specification and architecture. Before implementing significant functionality, read the relevant documents rather than inferring domain behavior from names alone. When documents overlap, the canonical authority hierarchy in [`AGENTS.md`](../AGENTS.md) applies; for verified upstream MRE semantics, [`architecture/mre-integration.md`](architecture/mre-integration.md) is the authoritative reference.

Where to start: [`development/landkarte.md`](development/landkarte.md), the project on one page (German), and [`project-brief.md`](project-brief.md) for orientation, [`STATUS.md`](STATUS.md) for the current state, [`CONTRIBUTING.md`](../CONTRIBUTING.md) for local development.

## Foundation

| Document | Purpose |
|---|---|
| [`project-brief.md`](project-brief.md) | Implementation kickoff: what's decided, what's open, what to build first — read this first |
| [`constitution.md`](constitution.md) | Non-negotiable project principles and governance |
| [`vision.md`](vision.md) | Product vision and long-term direction |
| [`glossary.md`](glossary.md) | Canonical terminology |
| [`roadmap.md`](roadmap.md) | Product and implementation roadmap |
| [`STATUS.md`](STATUS.md) | Current project status: implemented, next work, current limits |

## Product

| Document | Purpose |
|---|---|
| [`product/product-specification.md`](product/product-specification.md) | Product scope and requirements |
| [`product/business-rules.md`](product/business-rules.md) | Business rules by domain (BR-…), referenced by the specifications and the invariant suite |
| [`product/use-cases.md`](product/use-cases.md) | User-oriented use cases |
| [`product/workflows.md`](product/workflows.md) | End-to-end product workflows |
| [`product/dashboards.md`](product/dashboards.md) | Dashboard definitions |
| [`product/reports.md`](product/reports.md) | Reporting requirements |

## Architecture

| Document | Purpose |
|---|---|
| [`architecture/architecture-overview.md`](architecture/architecture-overview.md) | System-level architecture |
| [`architecture/architecture-decisions.md`](architecture/architecture-decisions.md) | Accepted and open architecture decisions |
| [`architecture/domain-model.md`](architecture/domain-model.md) | Canonical domain concepts and invariants |
| [`architecture/data-model.md`](architecture/data-model.md) | Logical persistence-oriented data model |
| [`architecture/api-design.md`](architecture/api-design.md) | Business API design and contracts; the sections move domain by domain into [`architecture/api/`](architecture/api/), each old section number keeps its anchor here |
| [`architecture/mre-integration.md`](architecture/mre-integration.md) | MRE integration boundary and verified upstream semantics |
| [`architecture/data-flow.md`](architecture/data-flow.md) | Cross-domain and integration data flows |
| [`architecture/technology.md`](architecture/technology.md) | Technology choices and technical constraints |
| [`architecture/technology-adrs.md`](architecture/technology-adrs.md) | Detailed rationale for the accepted technology ADRs (merged into `architecture-decisions.md`) |

## Germany-specific domains

| Document | Purpose |
|---|---|
| [`germany/taxation.md`](germany/taxation.md) | German rental-tax domain |
| [`germany/depreciation.md`](germany/depreciation.md) | AfA and depreciation rules |
| [`germany/weg.md`](germany/weg.md) | WEG-specific concepts and processing |
| [`germany/rent-and-operating-costs.md`](germany/rent-and-operating-costs.md) | Rent, operating costs, settlement, and related financial treatment |
| [`germany/estg-6f-jstg-2026.md`](germany/estg-6f-jstg-2026.md) | § 6f, § 9 Abs. 5 and § 52 Abs. 14b EStG (Jahressteuergesetz 2026, BGBl. 2026 I Nr. 408) verbatim, with the source and the checksum of the official PDF |
| [`germany/verification-checklist.md`](germany/verification-checklist.md) | Consolidated `VERIFY` points with their research result and, per point, who confirmed it ("Bestätigt durch": research, primary source or a professional) |
| [`germany/beratungsfragen.md`](germany/beratungsfragen.md) | The questions for the tax advisor, where money and uncertainty meet, with the spec's current state and the answers of the tax review of 2026-11-01 |
| [`germany/recherche-2026-12-13.md`](germany/recherche-2026-12-13.md) | The owner's tax research of 2026-12-13 (eleven questions, R-A1 to R-D1) compared with what DE does: what it confirms, where DE differs, the questions for the advisor and the owner (P1 to P9); research, no professional confirmation |
| [`germany/steuerrecherche-2026-12-15.md`](germany/steuerrecherche-2026-12-15.md) | The tax research of 2026-12-15 answering the same eleven questions (R-A1 to R-D1), logged at the owner's request with its full text and compared with DE: it supports the purchase-price split and the 15 % test, leaves the switch year and residual value of a late shorter useful life open; research, no professional confirmation |
| [`germany/beratungsfragen-2026-12-18.md`](germany/beratungsfragen-2026-12-18.md) | The owner's question catalog for the tax advisor of 2026-12-18 (27 questions in five blocks), verbatim; answered by the tax research of the same day |
| [`germany/steuerrecherche-2026-12-18.md`](germany/steuerrecherche-2026-12-18.md) | The tax research of 2026-12-18 (27 questions, A1 to E7), confirmed orally by the tax advisor to the document identified by its checksum, compared with DE per question, with the consequences, the fixed Fundstellen and the full text |
| [`germany/beratungsfragen-2026-12-21.md`](germany/beratungsfragen-2026-12-21.md) | The question catalog for the next round with the tax advisor, prepared on 2026-12-21: the open questions §§ 8, 9, 11 of `beratungsfragen.md` and the flag `ADDITION_OWNER_START_TO_VERIFY`, with a proposal to close § 10; answered by the tax research of 2026-12-22 |
| [`germany/steuerrecherche-2026-12-22-abgleich.md`](germany/steuerrecherche-2026-12-22-abgleich.md) | The tax research of 2026-12-22 (F1–F4), confirmed orally by the tax advisor to the document identified by its checksum, compared with DE per question, with the owner's decision of 2026-12-22 verbatim |
| [`germany/steuerrecherche-2026-12-22.md`](germany/steuerrecherche-2026-12-22.md) | The document of the tax research of 2026-12-22 itself, unchanged, with its checksum file [`steuerrecherche-2026-12-22.md.sha256`](germany/steuerrecherche-2026-12-22.md.sha256) |
| [`germany/beratungsfragen-2026-12-26.md`](germany/beratungsfragen-2026-12-26.md) | The owner's question catalog for the tax advisor of 2026-12-26 (G1–G7: §§ 2, 3, 6, 7, 12 of `beratungsfragen.md` and three new questions from #618–#620), verbatim; answered by the tax research of 2026-12-27 |
| [`germany/steuerrecherche-2026-12-27-abgleich.md`](germany/steuerrecherche-2026-12-27-abgleich.md) | The tax research of 2026-12-27 (G1–G7), confirmed orally by the tax advisor to the document identified by its checksum, compared with DE per question, with the owner's decision of 2026-12-27 verbatim |
| [`germany/steuerrecherche-2026-12-27.md`](germany/steuerrecherche-2026-12-27.md) | The document of the tax research of 2026-12-27 itself, unchanged, with its checksum file [`steuerrecherche-2026-12-27.md.sha256`](germany/steuerrecherche-2026-12-27.md.sha256) |
| [`germany/beratungsfragen-afa-2026-12-28.md`](germany/beratungsfragen-afa-2026-12-28.md) | The owner's question catalog for the tax advisor of 2026-12-28 on depreciation (H1–H8: the open AfA points of §§ 4 and 5 of `beratungsfragen.md`, the loan price key of §58V and § 11d EStDV), verbatim; answered by the tax research of 2026-12-28 |
| [`germany/steuerrecherche-2026-12-28-abgleich.md`](germany/steuerrecherche-2026-12-28-abgleich.md) | The tax research of 2026-12-28 (H1–H8, AfA), confirmed orally by the Kanzlei to its original version identified by its checksum, filed as the version with a confirmation note; compared with DE per question, with the owner's decision of 2026-12-28 verbatim and the result of the rounding check |
| [`germany/steuerrecherche-2026-12-28.md`](germany/steuerrecherche-2026-12-28.md) | The document of the tax research of 2026-12-28 itself (version with the confirmation note), unchanged, with its checksum file [`steuerrecherche-2026-12-28.md.sha256`](germany/steuerrecherche-2026-12-28.md.sha256) |
| [`germany/pruefbericht-2026-11-01.md`](germany/pruefbericht-2026-11-01.md) | The tax review of 2026-11-01 (24 questions) compared with what DE does: what matched, what had to change (the VC-X-27 to VC-X-44 items), the release stages it recommends |

## Development

| Document | Purpose |
|---|---|
| [`development/coding-guidelines.md`](development/coding-guidelines.md) | Implementation conventions and coding rules |
| [`development/backlog.md`](development/backlog.md) | Implementation backlog and item status, one row per item; the full history until 2026-12-21 is in [`archive/backlog-bis-2026-12-21.md`](archive/backlog-bis-2026-12-21.md) |
| [`development/release.md`](development/release.md) | Releases and version tags: version scheme, the planned stages `v0.1.0` and `v1.0.0`, the release pull request, tagging by the owner (proposal) |
| [`development/owner-decisions.md`](development/owner-decisions.md) | Working list for the project owner: merge order of the open pull requests, open decisions with proposals, repository settings (temporary) |
| [`development/landkarte.md`](development/landkarte.md) | The project on one page (German): the parts, the domains with their api-design sections and documents, how DE works with MRE, where to start, which document governs what (VC-X-89) |
| [`development/weiterfuehrung.md`](development/weiterfuehrung.md) | Proposal for continuing the project (German): try out, tidy up, one user interface, then extend; decisions E1–E7 taken by the owner on 2026-12-10 (§6.1) |
| [`development/phase-2-plan.md`](development/phase-2-plan.md) | Party, Ownership and Acquisition implementation plan |
| [`development/phase-3-plan.md`](development/phase-3-plan.md) | Financing (Loans) implementation plan |
| [`development/phase-4-plan.md`](development/phase-4-plan.md) | Rent reconciliation and MRE write-back implementation plan |
| [`development/phase-5-plan.md`](development/phase-5-plan.md) | Security Deposit implementation plan (decisions P5-D1–D9 ahead of the item specs) |
| [`development/phase-6-plan.md`](development/phase-6-plan.md) | WEG implementation plan (decisions P6-D1–D9) |
| [`development/phase-7-plan.md`](development/phase-7-plan.md) | Taxation implementation plan (decisions P7-D1–D9: rules as versioned code, the tax year, WEG money when spent, owners' shares, the tax-year view) |
| [`development/phase-8-plan.md`](development/phase-8-plan.md) | Depreciation implementation plan (decisions P8-D1–D13) |
| [`development/freigabe-afa-erfassung.md`](development/freigabe-afa-erfassung.md) | Release protocol for the productive AfA recording: the three release stages, their prerequisites and the owner's decisions (none released yet) |
| [`development/vc-x-13-import-messung.md`](development/vc-x-13-import-messung.md) | Measurement of the bank import (VC-X-13): how long a 10,000-row file holds the account lock, what waits, what caps an import; no chunking needed before the go-live |
| [`development/real-data-run.md`](development/real-data-run.md) | Run of the implemented API with a real bank export, a real loan and real rent payments; findings F1–F11 and their follow-ups |
| [`development/betrieb.md`](development/betrieb.md) | Operations (German): daily backup of DE (PostgreSQL), MRE (MongoDB) and the MRE files, encryption before the off-site copy, retention, monitoring, restore step by step, restore rehearsals (`scripts/ops/`); reverse proxy (Caddy), access only over the VPN, TLS with the local CA, secrets (`deploy/caddy/`, `docker-compose.proxy.yml`, `.env.example`) |
| [`development/invariant-suite.md`](development/invariant-suite.md) | Implemented invariants and their test coverage |
| [`development/ui-guide.md`](development/ui-guide.md) | Hand-over guide for the first user interface (draft): information architecture, style guide, data contracts, view-by-view fit to the implemented API, open decisions |
| [`development/api-inventory.md`](development/api-inventory.md) | Generated list of the routes the backend registers (`yarn api:inventory`, checked in CI) |

Documents that no longer apply are kept under [`archive/`](archive/) with a note on what superseded them.

The `germany/*` documents are versioned domain knowledge with statutory references; they are not legal or tax advice. Who confirmed each point is listed in [`germany/verification-checklist.md`](germany/verification-checklist.md).
