# Changelog

Notable changes to Vermieter Cockpit DE. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/) once the first release is tagged.

The detailed history of every item is in [`docs/development/backlog.md`](docs/development/backlog.md) and in the pull requests; this file lists what matters to someone running or using the cockpit.

## [Unreleased]

Planned (proposal, not yet decided by the owner; [`docs/development/release.md`](docs/development/release.md)): a first pre-release `v0.1.0` once the open pull requests on documentation, contribution and CI are merged, not for real data; `v1.0.0` with the go-live of the first productive installation (go-live checklist, issue #281). The `v1.0.0` tag marks the freeze point of the Phase-7 tax rules (api-design §58F), so it records which code and rule state applies from then on.

### Added

- Drei Hinweise aus der Steuerrecherche (api-design §58Y, VC-X-99), alle nur informativ, keine Zahl ändert sich: Die Boden/Gebäude-Aufteilung zeigt beim Vergleichswert zusätzlich die relative Abweichung des Bodenanteils und ihre Richtung (die Warnung bleibt bei 10 Prozentpunkten). Die Prüfung der anschaffungsnahen Herstellungskosten warnt ab 12 % vor der 15-%-Grenze, mit dem Restbetrag bis 15 % und einem Hinweis auf § 175 AO. Bei den Darlehen zeigt „Zahlungen {Jahr}“ eine Zeile, wenn die gebuchten Zinsraten nicht zum Plan passen („Zinsraten: 3 von 4 laut Plan gebucht (fehlt: …). Bitte prüfen.“).
- Mieten: eine Mitteilung senden (api-design §37.12, VC-X-100, Code-PR (4)). „Senden …“ in der Monatsübersicht und auf der Terminseite öffnet den Dialog „E-Mail senden“: Art, Monat, Mieter, alle Empfänger-Adressen aus MRE, „Zuletzt gesendet“ und die Vorschau des PDFs; „Jetzt senden“ geht erst nach der Vorschau. Das DE-Backend sendet über MRE (`POST /api/v1/mre-rent-notices/send`, mit `Idempotency-Key`), höchstens einmal je Schlüssel, und verbucht Ergebnis und AuditRecord. Ausgeschaltet ausgeliefert: Senden geht nur, wenn `DE_ALLOW_SENDING_EMAILS=true` im DE-Backend und `ALLOW_SENDING_EMAILS` in MRE gesetzt sind; beides schaltet nur der Projektinhaber ein (`betrieb.md` §9.10). Bis dahin steht „Senden ist in dieser Installation ausgeschaltet“.
- Mieten: gesendete Mitteilungen und ihre PDFs (api-design §37.12, VC-X-100, Code-PR (3)). Die Monatsübersicht zeigt je Termin, welche Zahlungsaufforderung, Mahnung, letzte Mahnung oder Rechnung MRE als gesendet verbucht hat, mit dem Tag der letzten Sendung und der Anzahl; die Abdeckung eines Termins zeigt dasselbe. „Gesendet“ heißt: MRE hat den Versand verbucht, nicht dass die E-Mail ankam. Unter „Dokumente (PDF)“ lassen sich die vier PDFs eines Termins in der Monatsübersicht, der Abdeckung eines Termins und der Mietgeschichte eines Mieters anzeigen (neuer Tab) und herunterladen (`<typ>-<JJJJ-MM>-<name>.pdf`). Der Browser holt sie direkt bei MRE; sie gehen nie durch das DE-Backend. Das DE-Backend liest von den Sendungen nur Vorlage und Zeitpunkt, nie den Empfänger. Senden kommt erst mit Code-PR (4).
- Cockpit: neuer Bereich „Mieter“ nach „Mieten“ (api-design §37.10, VC-X-97): die Mieter aus MRE, nur lesend, mit Filter „Laufend · Beendet · Alle“ und Suche nach Name; im Detail Mietvertrag, Kontakt und die Mietgeschichte mit Deckung und Stand laut MRE je Termin. Ändern bleibt in MRE („In MRE öffnen“). Die API hat dafür `GET /api/v1/rent-reconciliations/tenants/{mreTenantId}/history`.
- Cockpit: neuer Bereich „Objekte“ nach „Mieter“ (api-design §37.10, VC-X-97): die Objekte aus MRE, nur lesend, mit Art, Fläche, Miete laut MRE, Adresse, „vermietet an“ oder „frei“ und ob das Objekt im Cockpit verknüpft ist; Suche nach Name und Adresse. Im Detail die Beschreibung und die Belegung mit Links zu den Mietern; der Türcode und die Telefonnummer des Objekts werden nicht gezeigt. Ändern bleibt in MRE, Verknüpfen unter Einrichtung → Objekte.
- Objekte bearbeiten: Art, Name, Beschreibung, Fläche und Adresse eines Objekts lassen sich im Cockpit ändern; das Cockpit schreibt über das DE-Backend in MicroRealEstate. Neu ist die Art „Haus“ (Einfamilienhaus, Doppelhaushälfte, Reihenhaus, Zweifamilienhaus; kein WEG-Objekt). Ein Objekt ohne bekannte Art erscheint unter „Offene Aufgaben“. Ein Objekt der Art „Haus“ nicht in der MRE-Oberfläche speichern: Sie setzt die Art zurück.
- Contribution guidelines for external contributors, security policy, code of conduct, issue and pull request templates.
- `docs/STATUS.md` as the one place for the project status; `docs/README.md` as the documentation index; a German README (`README.de.md`).
- A release process with version scheme and tagging steps (`docs/development/release.md`), as a proposal.
- Mietabgleich: Monatsübersicht. Für einen Monat zeigt das Cockpit alle Miettermine aus MicroRealEstate mit Sollbetrag, bestätigt zugeordneter Summe und offenem Betrag, auch Termine ohne Zuordnung; jeder Termin öffnet seine Detailansicht. Offene Termine stehen oben, darüber „n von m Terminen offen“; keine Summen. The API route `GET /api/v1/rent-reconciliations/months/{month}` (api-design §37.8, VC-X-86; Issue #440).
- Mieten: die Monatsübersicht zeigt jetzt die Namen der Mieter, den Stand laut MicroRealEstate neben dem Bankabgleich, Summen und Filter. Die Namen liest nur der Browser direkt aus MicroRealEstate; das DE-Backend sieht sie nie. „In MRE öffnen“ führt zur Monatsseite in MicroRealEstate (VC-X-94, api-design §37.9).
- Cockpit: „Offene Aufgaben“ on the overview counts, for the chosen Bestand, imports with open review items, bookings still to review and confirmed rent matches not transferred to MRE, each linking its list with that filter, labelled with the time of the reads; reads only (Issue #439). The API's rent reconciliation list takes the filter `mreWriteBackState` (a comma list; api-design §37.1, VC-X-87).
- Cockpit: „Offene Aufgaben“ on the overview has a fourth count, „Zahlung aus MRE zu entfernen“: released rent matches whose payment is still in MRE (removal required or failed), linking the rent list with that filter.
- Cockpit: „Kassenbuch herunterladen“ and „Kassenbuch herunterladen für Excel“ over the transaction list download the Kassenbuch as CSV (both dialects of api-design §58S) with the list's current filters, and say how many bookings the file holds (Issue #441).

### Changed

- Cockpit: der Bereich „Mietabgleich“ heißt jetzt „Mieten“ (api-design §37.10, VC-X-97). Er öffnet mit der Monatsübersicht des laufenden Monats; die Liste der Zuordnungen mit den Vorschlägen ist die Unterseite „Abgleich“. Alte Lesezeichen und Links unter `…/mietabgleich` führen weiter auf die neuen Seiten, ihre Filter bleiben erhalten.
- Dependabot proposes a new version only 4 days after its release, the same for every group; security updates come without waiting.
- The README is reduced to an overview; status, documentation index and development notes moved to their own files.
- MicroRealEstate stays on commit `479d0ad`, the last one under the MIT licence; its releases 1.x (Sustainable Use License) are excluded. Security fixes for MRE come as own overlays (`docs/development/betrieb.md` §11.7); the PDF-route fix of #396 is now formulated independently of upstream, with the same behaviour.

### Fixed

- Finanzierung: Ein im Feld „Stichtag“ (Restschuld) oder „Jahr“ (Zahlungen) eingegebener Wert wird nicht mehr überschrieben, wenn die Zahlen erst danach geladen sind; „Anzeigen“ zeigt den eingegebenen Tag.

### Security

- E-Mail-Versand: Der Hinweis, der Versand sei im Stack aus, war falsch. Der MRE-Emailer bei `479d0ad` versendet bei `NODE_ENV: production` unabhängig von `ALLOW_SENDING_EMAILS: 'false'`, sobald in den MRE-Einstellungen eines Bestands ein E-Mail-Konto eingetragen ist. Bis der Schalter wirkt (api-design §37.12, VC-X-100): kein E-Mail-Konto in MRE eintragen (`docs/development/betrieb.md` §9.4).
- E-Mail-Versand: `ALLOW_SENDING_EMAILS` ist jetzt der einzige Schalter des MRE-Emailers (eigenes `emailer`-Overlay auf `479d0ad`, `docs/development/betrieb.md` §11.10, VC-X-100). Mit `'false'`, dem Wert des Stacks, verlässt keine E-Mail die Installation, auch wenn in den MRE-Einstellungen ein E-Mail-Konto eingetragen ist. Ein Vertragstest in CI zeigt das gegen einen lokalen SMTP-Fänger, und mit `'true'` genau eine E-Mail mit PDF. Den Schalter schaltet nur der Projektinhaber ein.
- The PDF route of the MRE `pdfgenerator` checks its input: only the four document types of the pinned templates, a tenant id and a term of digits; the generated file names are plain names inside their directories; umlauts and other special characters of a tenant's name become `_` in the PDF file name the landlord app downloads (overlay `vcx93-pdf-route.patch`, `docs/development/betrieb.md` §11.8, VC-X-93).

### State before the first release

Phases 0–8 of the backend, the cockpit's first usable slice and financing; productive AfA recording disabled. See [`docs/STATUS.md`](docs/STATUS.md).
