# Landkarte: das Projekt auf einer Seite

Diese Seite ist der Einstieg für Neue und für jeden, der nach einer Pause zurückkommt. Sie sagt, welche Teile es gibt,
was sie tun, wie sie mit MicroRealEstate (MRE) zusammenspielen, wo man anfängt und welches Dokument wofür gilt. Sie
wiederholt keine Fakten: Für Stand, Regeln und Verträge verweist sie auf das Dokument, das sie führt.

Backlog VC-X-89, erster Schritt von Etappe 1 aus [`weiterfuehrung.md`](weiterfuehrung.md)
(Entscheidung des Projektinhabers, 2026-12-10, E3: „zuerst die Landkarte, dann das Backlog kürzen, dann
`api-design.md` aufteilen, ein Fachbereich je PR“).

## 1. Worum es geht

Vermieter Cockpit DE (kurz **DE**) ergänzt MRE um das, was ein Vermieter in Deutschland zusätzlich braucht: ein
Kassenbuch aus den Bankumsätzen, Eigentum und Erwerb, Finanzierung, Mietabgleich, Kautionen, WEG, die Steuerjahressicht
der Anlage V und die AfA. **MRE bleibt führend für Objekte, Mieter, Verträge und Mietsollstellungen**; DE verweist
darauf, gleicht ab und schreibt nur an genau festgelegten Stellen zurück. Grundsätze: [`../constitution.md`](../constitution.md),
Produktbild: [`../vision.md`](../vision.md), Stand heute: [`../STATUS.md`](../STATUS.md).

## 2. Die Teile

| Teil | Ort | Aufgabe |
|---|---|---|
| **DE-Backend** | [`services/de-backend`](../../services/de-backend) | Die Fachlogik und die API unter `/api/v1` (Node.js 24, TypeScript, PostgreSQL). Schichten: `domains/` (Regeln, ohne Datenbank), `application/` (Anwendungsfälle), `api/` (HTTP, darf `domains/` nur über `application/` erreichen), `infrastructure/postgres/` (Speicher, Migrationen), `integrations/` (MRE, Bankimport) |
| **Cockpit** | [`webapps/cockpit`](../../webapps/cockpit) | Die Oberfläche des Vermieters (React, Vite). Bereiche heute: Übersicht, Buchungen, Import, Mieten, Mieter, Objekte, Finanzierung. Spricht nur mit dem DE-Backend und dem MRE-Anmeldedienst |
| **MRE** | gepinnte Images, Stand `479d0ad` | Objekte, Mieter, Verträge, Mietsollstellungen, Anmeldung und Realms. MRE 1.x ist ausgeschlossen (Lizenz; Entscheidung des Projektinhabers, 2026-12-10) |
| **MRE-Overlays** | [`deploy/mre-*`](../../deploy) | Eigene, minimale Korrekturen auf dem gepinnten MRE-Stand, je Dienst ein Dockerfile mit Patch und Prüfsummen ([`betrieb.md`](betrieb.md) §11) |
| **Proxy** | [`deploy/caddy`](../../deploy/caddy), `docker-compose.proxy.yml` | Ein Ursprung für Cockpit, DE und MRE mit TLS ([`betrieb.md`](betrieb.md) §9) |
| **Stack** | `docker-compose.yml` | MRE (MongoDB) und DE (PostgreSQL) nebeneinander, alle Images per Digest gepinnt |
| **Betrieb** | [`scripts/ops`](../../scripts/ops) | Sicherung, Prüfung, Wiederherstellung, Update ([`betrieb.md`](betrieb.md)) |
| **Projektseite** | [`site/`](../../site) | Öffentliche Seite auf GitHub Pages, vorbereitet, nicht veröffentlicht ([`projektseite.md`](projektseite.md)) |
| **CI** | `.github/workflows` | Bauen, Tests mit Datenbank, Compose-Stack, Browserlauf, Sicherheitsprüfungen ([`ci-checks.md`](ci-checks.md)) |

## 3. Die Fachbereiche im DE-Backend

Je Bereich: der Ordner unter `services/de-backend/src/domains/`, die Abschnitte von
[`api-design.md`](../architecture/api-design.md) und das fachliche Dokument.

| Bereich | Ordner | api-design | Fachdokument |
|---|---|---|---|
| Personen und externe Verweise | `party` | §19–§20 ([`api/party.md`](../architecture/api/party.md)) | [`domain-model.md`](../architecture/domain-model.md) |
| Objekte (Verweis auf MRE) | `property-reference` | §21–§23 ([`api/property-reference.md`](../architecture/api/property-reference.md)) | [`mre-integration.md`](../architecture/mre-integration.md) |
| Mietverträge (Verweis auf MRE) | `rental-contract-reference` | §24 ([`api/rental-contract-reference.md`](../architecture/api/rental-contract-reference.md)) | [`mre-integration.md`](../architecture/mre-integration.md) |
| Eigentum | `ownership` | §25–§26, §58Q–§58R ([`api/ownership.md`](../architecture/api/ownership.md)) | [`phase-2-plan.md`](phase-2-plan.md) |
| Erwerb | `acquisition` | §27–§28, §58N, §58T ([`api/acquisition.md`](../architecture/api/acquisition.md)) | [`phase-2-plan.md`](phase-2-plan.md) |
| Konten, Kassenbuch, Bankimport | `ledger` | §29–§36 ([`api/ledger.md`](../architecture/api/ledger.md)) | [`business-rules.md`](../product/business-rules.md) |
| Mietabgleich und Rückschreiben an MRE | `rent-reconciliation` | §37–§40 ([`api/rent-reconciliation.md`](../architecture/api/rent-reconciliation.md)) | [`phase-4-plan.md`](phase-4-plan.md), [`rent-and-operating-costs.md`](../germany/rent-and-operating-costs.md) |
| Finanzierung | `financing` | §41–§46, §58O–§58P, §58V ([`api/financing.md`](../architecture/api/financing.md)) | [`phase-3-plan.md`](phase-3-plan.md) |
| Kautionen | `security-deposit` | §47 ([`api/security-deposit.md`](../architecture/api/security-deposit.md)) | [`phase-5-plan.md`](phase-5-plan.md) |
| WEG | `weg` | §49–§51A ([`api/weg.md`](../architecture/api/weg.md)) | [`weg.md`](../germany/weg.md), [`phase-6-plan.md`](phase-6-plan.md) |
| Steuern (Anlage V) | `taxation`, `tax-rules` | §55–§58M, §58Y ([`api/taxation.md`](../architecture/api/taxation.md)) | [`taxation.md`](../germany/taxation.md), [`phase-7-plan.md`](phase-7-plan.md) |
| AfA | `depreciation` | §59–§60A ([`api/depreciation.md`](../architecture/api/depreciation.md)) | [`depreciation.md`](../germany/depreciation.md), [`phase-8-plan.md`](phase-8-plan.md), [`freigabe-afa-erfassung.md`](freigabe-afa-erfassung.md) |
| Prüfspur | `audit` | §17, §58U ([`api/audit.md`](../architecture/api/audit.md)) | [`invariant-suite.md`](invariant-suite.md) |
| Querschnitt (Grundsätze, Anmeldung §8, Realm §9, Rechte §10, Fehler, Idempotenz, Versionen, Export, Abfragen) | `shared`, `api/` | §1–§16, §18, §58S, §58W–§58X, §75–§108 | [`coding-guidelines.md`](coding-guidelines.md) |
| Eigene Datenbankrolle | `infrastructure/postgres/service-role.ts` | §58Z | [`betrieb.md`](betrieb.md) |

Nicht gebaut sind §52–§54 (Instandhaltungsprojekt, Dokumente, MRE-Dokumentverweis) und §61–§74 (Bewertung,
Kennzahlen, Berichte, Suche, Automatisierung, KI-Vorschläge): spätere Bereiche ohne Ordner und ohne Route. §75–§108 sind
dagegen übergreifende Regeln (MRE-Adapter, Paginierung, Sortierung, Filter, Geld, Datum, Prüfhinweise, Validierung,
Health, Teststrategie, Benennung), teils gebaut, etwa die Health-Routen (§93). Welche Routen es wirklich gibt, steht in
[`api-inventory.md`](api-inventory.md).

## 4. Zusammenspiel mit MRE

- **Anmeldung:** Das Cockpit meldet sich über den MRE-Anmeldedienst an; das DE-Backend prüft jedes Token und die
  Mitgliedschaft im Realm selbst ([`mre-integration.md`](../architecture/mre-integration.md) §47).
- **Lesen:** DE liest Objekte, Mieter, Verträge und Sollstellungen über die MRE-API und hält höchstens eine
  nicht führende Kopie für die Anzeige.
- **Schreiben:** nur an festgelegten Stellen, jeweils mit eigenem Schritt und Prüfung danach: Mietzahlungen aus dem
  Abgleich (§37–§40), Objekt- und Vertragsänderungen aus dem Cockpit (§37.11, §37.13), Mietschreiben (§37.12, Versand
  ausgeschaltet).
- **Weg C:** Das Cockpit wird schrittweise die eine Oberfläche; die MRE-Oberfläche bleibt für den Rest erreichbar
  (ADR-046 in [`architecture-decisions.md`](../architecture/architecture-decisions.md), Machbarkeits-Check VC-X-88).

## 5. Wo man anfängt

| Wer | Zuerst lesen | Dann |
|---|---|---|
| Neu im Projekt | diese Seite, [`../STATUS.md`](../STATUS.md) | [`../project-brief.md`](../project-brief.md), [`../glossary.md`](../glossary.md) |
| Code beitragen | [`CONTRIBUTING.md`](../../CONTRIBUTING.md), [`AGENTS.md`](../../AGENTS.md) | [`coding-guidelines.md`](coding-guidelines.md), der Abschnitt von api-design zum Bereich (§3 oben) |
| Verhalten ändern | `.claude/skills/spec-first-change/SKILL.md` | erst die Spezifikation, dann der Code |
| Oberfläche bauen | [`ui-guide.md`](ui-guide.md) | [`api-inventory.md`](api-inventory.md) |
| Betreiben | [`betrieb.md`](betrieb.md) | [`release.md`](release.md) |
| Steuer- oder AfA-Regel | [`../germany/verification-checklist.md`](../germany/verification-checklist.md) | [`../germany/beratungsfragen.md`](../germany/beratungsfragen.md), [`freigabe-afa-erfassung.md`](freigabe-afa-erfassung.md) |

Lokal starten: [`CONTRIBUTING.md`](../../CONTRIBUTING.md). Sicherheitsprobleme nie öffentlich melden:
[`SECURITY.md`](../../SECURITY.md).

## 6. Welches Dokument gilt wofür

Widersprechen sich Dokumente, gilt die Rangfolge in [`AGENTS.md`](../../AGENTS.md) („canonical authority hierarchy“):
Constitution, angenommene Architekturentscheidungen, Domänenmodell, Datenmodell, Glossar, API-Design, die fachlichen
Spezifikationen, dann Umsetzungsdokumente und zuletzt der Code. Für das geprüfte Verhalten von MRE ist
[`mre-integration.md`](../architecture/mre-integration.md) maßgeblich.

| Frage | Dokument |
|---|---|
| Was ist gebaut, was fehlt? | [`../STATUS.md`](../STATUS.md) |
| Was steht an, in welchem Zustand? | [`backlog.md`](backlog.md) |
| Was hat der Projektinhaber entschieden? | [`owner-decisions.md`](owner-decisions.md) und der Abschnitt „Decided“ der jeweiligen Spezifikation |
| Wie verhält sich eine Route? | [`api-design.md`](../architecture/api-design.md), Routenliste in [`api-inventory.md`](api-inventory.md) |
| Wie ist etwas gespeichert? | [`data-model.md`](../architecture/data-model.md), die Migrationen in `infrastructure/postgres/migrations/` |
| Welche Invariante hält was? | [`invariant-suite.md`](invariant-suite.md) |
| Was ist steuerlich bestätigt, von wem? | [`../germany/verification-checklist.md`](../germany/verification-checklist.md) |
| Was hat sich für Nutzer geändert? | [`CHANGELOG.md`](../../CHANGELOG.md) |
| Welche Prüfung läuft in CI? | [`ci-checks.md`](ci-checks.md) |
| Alle Dokumente mit Zweck | [`../README.md`](../README.md) |

## 7. Was als Nächstes in Etappe 1 kommt

1. Das Backlog kürzen: eine Zeile = Kennung, Status, ein Satz, Link; die Geschichte bleibt in Spezifikation und PR.
2. `api-design.md` aufteilen, ein Fachbereich je PR; jede alte Abschnittsnummer bleibt als Anker erreichbar.

Wenn sich ein Ort oder ein Bereich ändert, wird diese Seite im selben PR angepasst.
