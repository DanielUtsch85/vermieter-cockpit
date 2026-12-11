# Vorschlag zur Weiterführung des Projekts

**Status: Vorschlag eines Mitwirkenden (Marius Kalder, 2026-12-10), keine Entscheidung des Projektinhabers.** Dieses
Dokument entscheidet nichts. Es beschreibt eine mögliche Richtung und sammelt die Fragen, über die der Projektinhaber
entscheiden muss (Abschnitt 6). Was er entscheidet, wird wie üblich mit „Entscheidung des Projektinhabers, Datum“
eingetragen; bis dahin gilt alles hier als Vorschlag.

**Entscheidungen des Projektinhabers, 2026-12-10:** E1 bis E7 sind entschieden, siehe Abschnitt 6.1. Wo sie vom
Vorschlag abweichen (vor allem E1: Weg C statt B), gilt die Entscheidung; der Text des Vorschlags bleibt unverändert
stehen.

Grundlage ist `main` bei `4991d72` (2026-12-10) und die Testumgebung, die am selben Tag aufgesetzt wurde.

## 1. Kurzfassung

Das Projekt hat eine **solide, gut getestete Grundlage**, ist aber **in die Tiefe gewachsen, bevor es im Alltag genutzt
wurde**, und es fühlt sich für Benutzer wie **zwei Anwendungen** an (Cockpit und MicroRealEstate im Tab-Wechsel).

Vorschlag in einem Satz: **Erst nutzen und ordnen, dann vereinen, dann ausbauen.**

1. **Erproben:** die vorhandenen Abläufe in der Testumgebung von Anfang bis Ende durchspielen und festhalten, was fehlt,
   stört oder überflüssig ist.
2. **Ordnen:** eine einseitige Landkarte, kleinere Dokumente, ein lesbares Backlog, einheitliche Begriffe.
3. **Vereinen:** eine einzige Oberfläche für Vermieter, über eine Architekturentscheidung (ADR) des Projektinhabers.
4. **Ausbauen:** neue Fachbereiche erst, wenn 1–3 stehen und der Go-live erfolgt ist.

## 2. Ausgangslage

### 2.1 Umfang (gezählt auf `main`, 2026-12-10)

| Teil | Umfang |
|---|---|
| `services/de-backend`, Produktivcode | 514 Dateien, rund 94.000 Zeilen |
| `services/de-backend`, Tests | 404 Dateien, rund 119.000 Zeilen |
| `webapps/cockpit`, Produktivcode | 130 Dateien, rund 22.000 Zeilen |
| `webapps/cockpit`, Tests | 94 Dateien, rund 20.000 Zeilen |
| `docs/` | 54 Markdown-Dateien, rund 48.000 Zeilen, davon `architecture/api-design.md` allein 16.471 |
| zum Vergleich: MicroRealEstate (`479d0ad`, alle Dienste und Apps, ohne Tests) | rund 32.000 Zeilen |
| Laufzeit | 13 Container, davon 3 MRE-Overlays (Sicherheitsfixes) |

Die Produktspezifikation (`docs/product/product-specification.md`, Zeile 540) legt fest: "Version 1.0 is considered
complete when a private landlord can operate one rental apartment entirely inside the platform." (Übersetzung: Version
1.0 gilt als fertig, wenn ein privater Vermieter eine Mietwohnung vollständig in der Plattform betreiben kann.) Gemessen
daran ist der Umfang sehr groß.

### 2.2 Stärken

- **Fachliche Tiefe:** deutsches Steuerrecht (Anlage V, § 11 EStG, anschaffungsnahe Herstellungskosten, AfA), WEG und
  Hausgeld, Eigentumsanteile über Zeiträume, Darlehen über mehrere Objekte. Das ist der eigentliche Wert gegenüber MRE.
- **Saubere Architektur:** Schichten `domains/` → `application/` → `infrastructure/`, durch Architekturtests geschützt;
  die größten Dateien liegen bei 500–1.000 Zeilen.
- **Hohe Testabdeckung** (Tests zu Code etwa 1,3 : 1), Abnahmetests ACC bis ACC8 je Phase, exakte Geldarithmetik,
  Prüfpfad, Realm-Trennung.
- **Disziplinierter Prozess:** Spezifikation vor Code, Entscheidungen des Projektinhabers dokumentiert, kostenlose
  Sicherheitsprüfungen in CI, gepinnte Images und Actions.
- **Echte Datenprobe** nach Phase 4 (`real-data-run.md`) und Steuerprüfung vom 2026-11-01.

### 2.3 Schwächen

| Schwäche | Woran man es sieht | Folge |
|---|---|---|
| Zwei Oberflächen | Objekte, Mieter und Verträge in MRE (`/landlord`, neuer Tab), Finanzen und Steuer im Cockpit | Hin und Her für Benutzer, zwei Designs, zwei Begriffswelten |
| Uneinheitliche Begriffe | MRE übersetzt „Property“ mit „Grundstück“, das Cockpit spricht von „Objekt“ | Verwirrung, z. B. „Grundstücksinformation“ für eine Wohnung |
| Dokument-Monolithen | `api-design.md` mit 16.471 Zeilen, Abschnitte wie §58W, §59B | schwer zu überblicken, Abschnittsnummern kollidieren zwischen Branches |
| Überladenes Backlog | Zeilen mit über 7.000 Zeichen | keine Übersicht mehr |
| Fehlende Orientierung | keine einseitige Landkarte, kein Einstieg für Neue | hohe Einstiegshürde für Mitwirkende |
| Umfang vor Nutzung | Phasen 0–8 umgesetzt, Go-live noch offen; im Cockpit fehlen noch Eigentum, Erwerb, Kautionen, WEG, Steuerjahr, AfA | viel gebaut, wenig im Alltag erprobt |
| Abhängigkeit von MRE-Interna | drei Sicherheits-Overlays, MRE-Stand vom 2025-12-09 | eigene Overlays auf der Basis `479d0ad` pflegen (VC-X-06); ein Upgrade auf MRE 1.x ist ausgeschlossen (Abschnitt 6.1) |

## 3. Zielbild

**Für Vermieter:** eine Anwendung, eine Oberfläche, eine Sprache. Vom Objekt über Mieter und Miete bis zur Anlage V,
ohne zu wissen, dass zwei Systeme dahinter arbeiten.

**Technisch:** zwei Motoren, eine Oberfläche.

```
Browser ──► eine Oberfläche (deutsch, ein Design nach ui-guide.md §4)
              ├─► de-backend: deutsche Fachlogik, Finanzen, Steuer (PostgreSQL)
              └─► MRE (gepinnt, im Hintergrund): Objekte, Mieter, Verträge, Mieten (MongoDB)
```

MRE bleibt die Quelle für das, was es heute verwaltet (`mre-integration.md` §52); nichts wird doppelt gespeichert.

## 4. Leitprinzipien

1. **Nutzung vor Ausbau.** Ein Bereich wird erst erweitert, wenn sein Ablauf in der Testumgebung von Anfang bis Ende
   funktioniert.
2. **Eine Oberfläche ist das Ziel**, die Daten bleiben, wo sie hingehören.
3. **Kein Komplett-Fork von MRE.** Er würde die Verantwortung für alle acht MRE-Dienste und ihre Sicherheitslücken
   übernehmen und die bewusst robuste Finanzarchitektur (PostgreSQL, exakte Dezimalzahlen) verwässern.
4. **Bestehendes erhalten.** Kein Neubau von Null; die getestete Fachlogik ist das Kapital des Projekts.
5. **Kleine Schritte, jeder für sich nutzbar** (Strangler-Fig-Muster).
6. **Der bewährte Prozess bleibt:** Spezifikation vor Code, Entscheidungen durch den Projektinhaber.

## 5. Fahrplan

Die Etappen bauen aufeinander auf; Etappe 1 und 2 können parallel laufen. Aufwand grob: klein = Tage, mittel = wenige
Wochen, groß = mehrere Wochen.

### Etappe 0: Erproben (klein)

- Testumgebung fertigstellen: Pipeline über GitHub Actions anbinden (stündlich neuester `main`, Rücksprung über die
  Oberfläche); nur erfundene Daten.
- **Durchspielen in festen Szenarien** mit erfundenen Daten, jeweils von Anfang bis Ende:
  1. Bestand einrichten: Objekt in MRE, Verknüpfung im Cockpit, Konto, Erwerb, Eigentum.
  2. Ein Monat Alltag: Bankimport, Buchungen aufteilen, Mietabgleich, Übertragung an MRE.
  3. Finanzierung: Darlehen, Zahlungsplan, Zins und Tilgung.
  4. WEG: Wirtschaftsplan, Hausgeld, Abrechnung.
  5. Steuerjahr: Anlage-V-Sicht, AfA als Vorschau.
- **Erkenntnisliste** wie bei `real-data-run.md`: je Szenario was funktioniert, was fehlt, was stört, was überflüssig
  wirkt. Bereiche, die heute nur über die API gehen, werden als „nur API“ markiert.

**Ergebnis:** eine belastbare Liste, was Benutzer wirklich brauchen, als Grundlage für Etappe 3 und 4.

### Etappe 1: Ordnen (klein bis mittel, nur Dokumentation)

- **Landkarte auf einer Seite** (`docs/development/landkarte.md`): Module, ihre Aufgabe, Zusammenspiel mit MRE, wo man
  anfängt, welche Dokumente wofür gelten.
- **`api-design.md` aufteilen** in ein Dokument je Fachbereich (z. B. `api/ledger.md`, `api/taxation.md`) mit stabilen
  Namen statt fortlaufender Nummern; alte Abschnittsnummern bleiben als Anker auffindbar.
- **Backlog entschlacken:** eine Zeile = Kennung, Status, ein Satz, Link. Die Geschichte gehört in Spezifikation und PR.
- **Begriffe festlegen:** „Objekt“ für die MRE-Property, im Glossar und im Styleguide (`ui-guide.md` §4.4).

### Etappe 2: Sprache und Navigation angleichen (klein)

- Im Cockpit überall dieselben Begriffe.
- Statt „MicroRealEstate öffnen“ (neuer Tab, Startseite) **Sprünge direkt zur richtigen Stelle** (das Objekt, der
  Mieter) und ein Rückweg ins Cockpit.
- Die deutsche Übersetzung von MRE upstream verbessern („Objekt“ statt „Grundstück“), als Beitrag an MicroRealEstate.

### Etappe 3: Eine Oberfläche (groß, nach Entscheidung E1)

Drei Wege, Entscheidung durch den Projektinhaber über ein ADR (Abschnitt 6, E1):

**Entschieden (E1, 2026-12-10): Weg C, schrittweise**, festgehalten in ADR-046; siehe Abschnitt 6.1.

| | A: MRE komplett forken | **B: MRE-Oberfläche übernehmen und zusammenführen** | C: Cockpit baut die MRE-Bildschirme nach |
|---|---|---|---|
| eine App für Benutzer | sofort | bald | erst am Ende |
| Aufwand | Umbau der Fachlogik in MREs Welt | mittel: zusammenführen, Vite → Next.js prüfen | hoch: Neubau |
| Sicherheitsverantwortung | alle acht MRE-Dienste | nur die Oberfläche | nur die Oberfläche |
| MRE-Backend-Upgrades | praktisch vorbei | weiter möglich | weiter möglich |
| passt zur heutigen Architektur | nein | weitgehend | ja |

Nachtrag 2026-12-10: Ein Upgrade auf MRE 1.x ist ausgeschlossen (Abschnitt 6.1). Die Zeile „MRE-Backend-Upgrades“ ist
damit gegenstandslos; bei B und C bleibt das Backend auf der Basis `479d0ad`, Sicherheitsfixes kommen als eigene
Overlays (VC-X-06).

**Vorschlag: B.** Die Vermieter-Oberfläche von MRE (Stand `479d0ad`, MIT-Lizenz; neuere MRE-Versionen stehen unter der Sustainable Use
License und sind ausgeschlossen) wird ins Repository übernommen, die Cockpit-Bildschirme
werden dort hineingeführt, ein Design nach `ui-guide.md` §4. Die MRE-Dienste laufen weiter gepinnt im Hintergrund,
`de-backend` bleibt unverändert die Fachlogik. Damit lösen sich nebenbei Wünsche wie die Art der Immobilie
„Einfamilienhaus“ (VC-X-91, #455) ohne Overlay.

**Vor der Entscheidung:** ein Machbarkeits-Check von höchstens einigen Tagen. Er klärt:
- Größe und Aufbau der MRE-Oberfläche und wie stark sie an MRE-Interna hängt;
- Aufwand für den Umzug der Cockpit-Bildschirme (heute Vite) in die gemeinsame App (Next.js) oder umgekehrt;
- Anmeldung und Realm in der gemeinsamen App (ADR-034 bleibt gültig);
- wie MRE-Verbesserungen an der Oberfläche künftig übernommen werden.

**Reihenfolge danach** (jeder Schritt für sich nutzbar): gemeinsame Hülle und Navigation → **Objekt-Akte** (MRE-Stammdaten
und Mieter neben Erwerb, Eigentum, WEG, Darlehen, AfA auf einer Seite) → die häufigsten Abläufe → die übrigen
MRE-Bildschirme bleiben, wo sie sind, bis sie gebraucht werden.

### Etappe 4: Umfang prüfen (klein, laufend)

Mit der Erkenntnisliste aus Etappe 0 jeden Fachbereich einordnen: **behalten**, **vereinfachen**, **vorerst
ausblenden** (über einen Schalter wie `DEPRECIATION_RECORDING_ENABLED`) oder **zurückstellen**. Nichts wird gelöscht,
was getestet funktioniert; aber nicht alles muss in Version 1.0 sichtbar sein.

### Etappe 5: Go-live (mittel)

Wie in `docs/STATUS.md` beschrieben: Checkliste aus Issue #281, leere Datenbank, Backup auf dem Produktivrechner,
Freigabe im Protokoll. Ergänzend vorgeschlagen:
- vor dem Go-live das **MRE-Upgrade (VC-X-06)** zumindest bewerten: Je länger der Abstand zu MRE wächst, desto teurer
  wird es; bei Variante B betrifft es nur noch die Backend-Dienste (überholt durch die Entscheidung vom 2026-12-10,
  Abschnitt 6.1: kein Upgrade auf MRE 1.x; an seine Stelle tritt die Pflege der Basis `479d0ad`, VC-X-06);
- ein **Versionsstand `v0.1.0`** nach `docs/development/release.md`, damit klar ist, was produktiv läuft.

### Etappe 6: Ausbau (danach)

Erst jetzt neue Fachbereiche (z. B. Phase 9: Auswertungen) und die Freigabestufen der AfA-Erfassung, priorisiert nach
der Erkenntnisliste und dem echten Betrieb.

## 6. Entscheidungen des Projektinhabers

| Nr. | Frage | Vorschlag | Alternativen |
|---|---|---|---|
| E1 | Eine Oberfläche: Weg A, B oder C (Etappe 3)? Das ändert die Entscheidung vom 2026-10-30 (`ui-guide.md` §7.1: kein Eingriff in die MRE-Landlord-App) und berührt ADR-036 und `mre-integration.md` §56. | B, nach Machbarkeits-Check, festgehalten als ADR-046 (Proposed, englisch mit deutscher Fassung) | A; C; beim heutigen Stand bleiben |
| E2 | Etappe 0 vor jedem weiteren Fachausbau? | ja | parallel weiterbauen |
| E3 | Dokumentation umbauen (Etappe 1), insbesondere `api-design.md` aufteilen? | ja, schrittweise, ein Fachbereich je PR | nur Landkarte; nichts ändern |
| E4 | Einheitlicher Begriff für die MRE-Property in der Oberfläche? | „Objekt“ | „Immobilie“; MRE-Begriffe beibehalten |
| E5 | Umfang von Version 1.0: welche Bereiche sichtbar, welche vorerst ausgeblendet (Etappe 4)? | nach der Erkenntnisliste aus Etappe 0 entscheiden | heute festlegen |
| E6 | MRE-Upgrade (VC-X-06) vor oder nach dem Go-live? | bewerten vor dem Go-live, umsetzen je nach Ergebnis | nach dem Go-live |
| E7 | Beiträge an MicroRealEstate (Übersetzung, kleine Verbesserungen) über ein eigenes Konto? | ja, wo es dem Projekt nützt | keine Upstream-Beiträge |

### 6.1 Entscheidungen des Projektinhabers, 2026-12-10

Der Projektinhaber hat das Dokument und das Review gelesen. Die Analyse trifft in weiten Teilen zu (zwei Oberflächen,
zwei Begriffswelten, ein Dokument-Monolith, viel Tiefe vor der Nutzung), der Rhythmus „erst nutzen und ordnen, dann
vereinen, dann ausbauen“ ist richtig. Anders gewichtet: Erprobt wird nicht nur in der Testumgebung, sondern vor allem im
laufenden Betrieb des Projektinhabers; der erste echte Monat liefert mehr als fünf Szenarien mit erfundenen Daten.
Beides zusammen ist Etappe 0.

| Nr. | Entscheidung |
|---|---|
| E1 | **Weg C, schrittweise, nicht B.** Das Cockpit ist die eine Oberfläche und baut nur die Bildschirme nach, die ein Vermieter wöchentlich braucht, in der Reihenfolge, die Etappe 0 zeigt; die MRE-Oberfläche bleibt für den Rest erreichbar, bis sie niemand mehr öffnet (Strangler-Muster, Prinzip 5). Die Entscheidung vom 2026-10-30 (`ui-guide.md` §7.1) bleibt bestehen, ein Komplett-Fork bleibt ausgeschlossen. Der Machbarkeits-Check bleibt, mit der Frage für C: Welche MRE-Bildschirme nutzt der Vermieter wöchentlich, welche `/api/v2`-Aufrufe brauchen sie, und wie stabil sind die im gepinnten Stand `479d0ad`. Festgehalten in ADR-046 (Proposed; angenommen, wenn Daniel ihn gelesen hat). Machbarkeits-Check: VC-X-88; Objektart „Einfamilienhaus“: VC-X-91. |
| E2 | **Ja**, als Echtbetrieb des Projektinhabers plus die fünf Szenarien in der Testumgebung. Die Pipeline der Testumgebung läuft nur auf `schedule` und `workflow_dispatch` auf `main`, nie auf `pull_request` (und, als Ergänzung zur Entscheidung, auch nicht auf `pull_request_target`); ihre Secrets liegen in einem Environment mit Schutzregel. |
| E3 | **Ja, in dieser Reihenfolge:** zuerst die Landkarte, dann das Backlog kürzen, dann `api-design.md` aufteilen, ein Fachbereich je PR. Bedingung für die Aufteilung: Jede alte Abschnittsnummer bleibt als Anker erreichbar, weil Code, Tests und PR-Texte sie zu Hunderten zitieren; der Link-Check hält das. Landkarte: VC-X-89. |
| E4 | **„Objekt“**; im Cockpit ist es das schon. Dazu die Übersetzung upstream, siehe E7. |
| E5 | **Nach Etappe 0**, mit dem heutigen Stand als Mindestmaß: Buchungen, Import, Mietabgleich, Finanzierung. Was nur über die API geht, bleibt in 1.0 ausgeblendet, nicht gelöscht. |
| E6 | **Ersetzt durch die Entscheidung vom 2026-12-10 abends (unten): kein Upgrade auf MRE 1.x.** Zuerst entschieden: jetzt bewerten, nach dem Go-live umsetzen. Beim Lesen der Lizenz am 2026-12-10 zeigte sich, dass die Releases 1.x eine neue Codebasis unter anderer Lizenz sind; VC-X-90 dokumentiert jetzt, dass es kein Upgrade gibt und warum. |
| E7 | **Ja, aber nur Übersetzungen**, über das eigene Konto des Mitwirkenden, zuerst „Objekt“ statt „Grundstück“. Keine Code-Beiträge: Was an MRE 1.x geht, steht unter der Sustainable Use License und ließe sich nicht zurücknehmen (siehe unten). |

**Nachtrag, 2026-12-10 abends: MRE 1.x ist grundsätzlich ausgeschlossen** (Entscheidung des Projektinhabers, nach
Lesen der Lizenz am Upstream-Stand v1.3.0 vom 2026-12-05). Bis Commit `479d0ad` (2025-12-09) steht MRE unter der
MIT-Lizenz; das ist der gepinnte Stand. Ab Commit `a95d44d` (2026-02-11), also für alle Releases 1.x, gilt die
„Sustainable Use License v2.0“: nur privat und nicht kommerziell, höchstens fünf Mieteinheiten, kein Hosting und keine
Verwaltung für Dritte, keine Weitergabe in einem bezahlten Angebot. Gründe:

1. Die Grenze von fünf Einheiten und das Verbot der Nutzung für Dritte schließen jeden Weg aus, den das Projekt
   offenhalten will (Pilot mit mehreren Vermietern, gehosteter Dienst, Paket für Selbsthoster); auch der Eigenbetrieb
   hinge am Zählen der Einheiten.
2. Dieses Repository steht unter MIT und nimmt Beiträge aus Forks an; Code unter der Sustainable Use License darin
   würde das Projekt als Ganzes lizenzrechtlich belasten.
3. Von 1.x braucht das Projekt nur Sicherheitsfixes; die löst es mit eigenen Overlays selbst.

Folgen: `479d0ad` bleibt dauerhaft die Basis. VC-X-06 wird von „MRE-Upgrade“ zu „MRE-Baseline pflegen“:
Sicherheitslücken werden wie #396 mit eigenen, minimalen Overlays behoben, nach Upstream-Meldungen, aber selbst
geschrieben und nicht aus 1.x übernommen. VC-X-90 dokumentiert, dass es kein Upgrade gibt und warum. Weg C (E1) ist
damit zugleich der Weg aus der Abhängigkeit von einem Stand, der keine Updates mehr bekommt; langfristig heißt das ein
eigenes Modul für Mieter und Verträge in DE, als Perspektive in ADR-046, nicht als nächster Schritt. Eine eigene
Lizenzprüfung nach VC-X-90 entfällt, sie ist mit dieser Entscheidung gemacht.

Wo Abschnitt 5 und 10 etwas anderes sagen (Vorschlag B in Etappe 3, „bei Variante B“ in Etappe 5, ADR-046 erst nach
dem Machbarkeits-Check), gilt diese Tabelle.

## 7. Was ausdrücklich nicht vorgeschlagen wird

- kein Komplett-Fork von MRE (Abschnitt 4, Prinzip 3);
- kein Neubau von Null und kein Wechsel der Technik für die Fachlogik;
- kein Ändern bestehender Entscheidungen ohne den Projektinhaber;
- keine echten Mieter- oder Finanzdaten in Test- oder Vorführumgebungen.

## 8. Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Etappe 3 dauert länger als gedacht | Machbarkeits-Check vorab; Schritte so schneiden, dass jeder allein nutzbar ist |
| Übernommene MRE-Oberfläche entfernt sich von upstream | Änderungen klein halten; Upstream-Beiträge, wo möglich (E7) |
| Die MRE-API ist kein stabiler, öffentlicher Vertrag | Pinning, Vertragstests gegen die gepinnte Version (`mre-integration.md` §49), MRE-Zugriffe gebündelt in einem Adapter |
| Doku-Umbau bindet Zeit ohne sichtbares Ergebnis | in kleinen PRs, je Fachbereich; Landkarte zuerst |
| Wissen hängt an wenigen Personen | Landkarte und kleinere Dokumente senken die Einstiegshürde |

## 9. Woran man Erfolg misst

- Jedes Szenario aus Etappe 0 läuft **in einer Oberfläche** von Anfang bis Ende, ohne Tab-Wechsel.
- Eine neue Person findet sich mit der Landkarte in **einer Stunde** im Projekt zurecht.
- Kein Dokument und keine Backlog-Zeile ist so lang, dass man es nicht mehr überblickt.
- Der Go-live ist erfolgt und als Version `v0.1.0` markiert.

## 10. Nächste Schritte

1. Projektinhaber liest diesen Vorschlag und entscheidet E2 bis E4 (schnell, ohne Vorarbeit möglich).
2. Testumgebung: Pipeline anbinden, dann Szenarien 1–5 durchspielen, Erkenntnisliste anlegen.
3. Landkarte schreiben (Etappe 1).
4. Machbarkeits-Check für Etappe 3, dann ADR-046 zur Entscheidung E1.
