# Vermieter Cockpit DE

[English](README.md) · **Deutsch**

Eine auf Deutschland ausgerichtete Erweiterung von [MicroRealEstate](https://github.com/microrealestate/microrealestate) (MRE) für Investition, Finanzen, Steuern und WEG-Verwaltung, selbst gehostet, für private Vermieter von Wohnraum in Deutschland.

> **Stand:** Die Phasen 0–8 des Backends sind umgesetzt, jede durch einen Abnahmetest von Anfang bis Ende belegt. Die Cockpit-Oberfläche deckt Buchungen, Import, Mieten (mit Mietabgleich und Monatsübersicht), Mieter, Objekte und Finanzierung ab. Die produktive AfA-Erfassung bleibt ausgeschaltet, bis die Antworten des Steuerberaters eingearbeitet sind und der Projektinhaber sie freigibt. Das Projekt ist **noch nicht im Produktivbetrieb**. Einzelheiten: [`docs/STATUS.md`](docs/STATUS.md) (englisch).

## Was es kann

MRE bleibt der Kern für die Vermietung: Objekte, Mieter, Mietverträge, Mietsoll. Vermieter Cockpit DE ergänzt, was Vermieter in Deutschland darüber hinaus brauchen:

- ein maßgebliches Kassenbuch nur mit echten Geldbewegungen, mit Bankimport und Bankabgleich
- Eigentum über die Zeit, Erwerbe mit Kosten und der Aufteilung auf Grund und Gebäude
- Darlehen mit Tilgungsplan, Verteilung auf Objekte und Restschuld
- Mietabgleich zwischen den Mietterminen in MRE und dem tatsächlichen Geldeingang, mit Rückschrieb an MRE
- Kautionen und WEG (Wirtschaftsplan, Jahresabrechnung, Sonderumlage)
- steuerliche Einordnung, das Steuerjahr je Objekt und Eigentümer sowie AfA-Pläne

Es unterstützt die Vorbereitung und Auswertung der Steuer. Es ist keine Buchhaltungssoftware, keine Steuerberatung und kein Ersatz für MRE.

## Architektur auf einen Blick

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

Der Leitgedanke: **MRE ist der operative Kern. Erweitert wird dort, wo deutsche Vermieter- und Investitionsanforderungen beginnen, und MRE selbst wird nur geändert, wo es nötig ist.** MRE beantwortet, ob eine Miete als beglichen gilt; das DE-Kassenbuch beantwortet, ob tatsächlich Geld geflossen ist. Beides wird ausdrücklich verknüpft, nie vermischt.

| Teil | Wo | Technik |
|---|---|---|
| DE-Backend | [`services/de-backend`](services/de-backend) | Node.js 24, TypeScript, Express, Kysely, PostgreSQL |
| Cockpit-Oberfläche | [`webapps/cockpit`](webapps/cockpit) | React, Vite, Tailwind, TanStack Query |
| MRE | gepinnte Upstream-Images, kleine Overlays in [`deploy/`](deploy) | Node.js, MongoDB, Redis |
| Betrieb | [`docker-compose.yml`](docker-compose.yml), [`docker-compose.proxy.yml`](docker-compose.proxy.yml), [`scripts/ops`](scripts/ops) | Docker Compose, Caddy |

## Schnellstart

Voraussetzungen: Node.js 24 (siehe `.nvmrc`) und Docker. Yarn ist im Repository gepinnt.

```bash
yarn install
yarn build && yarn test                       # alle Workspaces
docker compose up -d --build --wait           # DE-Backend + PostgreSQL + MRE
yarn workspace @vermieter-cockpit/cockpit dev # http://localhost:5173/cockpit/
```

Weitere Befehle, Datenbank- und Vertragstests, die Entwicklungsumgebung der Oberfläche und CI: [`CONTRIBUTING.md`](CONTRIBUTING.md) (englisch). Eine produktive Installation (Reverse-Proxy, Zugriff, Sicherung, Secrets): [`docs/development/betrieb.md`](docs/development/betrieb.md).

## Wo es weitergeht

| Ich will … | Lesen |
|---|---|
| wissen, was fertig ist und was als Nächstes kommt | [`docs/STATUS.md`](docs/STATUS.md) |
| Produkt und Begriffe verstehen | [`docs/vision.md`](docs/vision.md), [`docs/glossary.md`](docs/glossary.md), [`docs/product/product-specification.md`](docs/product/product-specification.md) |
| die Architektur verstehen | [`docs/architecture/architecture-overview.md`](docs/architecture/architecture-overview.md), [`docs/architecture/architecture-decisions.md`](docs/architecture/architecture-decisions.md) |
| die API nutzen oder erweitern | [`docs/architecture/api-design.md`](docs/architecture/api-design.md), [`docs/development/api-inventory.md`](docs/development/api-inventory.md) |
| beitragen (jeder mit GitHub-Konto) | [`docs/project-brief.md`](docs/project-brief.md), [`AGENTS.md`](AGENTS.md), [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| alle Dokumente sehen | [`docs/README.md`](docs/README.md) |
| eine Sicherheitslücke melden | [`SECURITY.md`](SECURITY.md) (englisch), nie als öffentliches Issue |

Überschneiden sich Dokumente, gilt die Rangfolge in [`AGENTS.md`](AGENTS.md). Die Dokumente unter `docs/germany/` sind versioniertes Fachwissen, keine Rechts- oder Steuerberatung.

Die ausführliche Dokumentation ist überwiegend englisch; der Betrieb (`betrieb.md`) und die Oberfläche (`ui-guide.md`) sind deutsch.

## Lizenz

MIT, siehe [`LICENSE`](LICENSE).
