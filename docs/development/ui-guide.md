> **Status (30.10.2026): Entwurf zur Übergabe, noch nicht übergeben.**
> Der Leitfaden wurde gegen den Referenzstand dd110b9 geprüft; seine Aussagen zu vorhandenen Routen, Lücken und Limits treffen zu. Vor der Übergabe an ein Frontend-Team ging es um drei Dinge; alle drei sind erledigt, die Übergabe selbst steht aus:
>
> 1. **Backend-Voraussetzungen:** erledigt. Die Lese-Endpunkte für FinancialAccounts und PropertyReferences (#160, mit #162 und #165; `docs/architecture/api-design.md` §23.3 und §29.3) sowie der Token-Verifikations-Cache und der Sitzungsvertrag für Clients (#161, mit #163; `docs/architecture/mre-integration.md` §47.1 und §47.2).
> 2. **Entscheidungen des Projektinhabers:** am 30.10.2026 getroffen und in Abschnitt 7.1, 7.2, 11 und 13 eingetragen: gemeinsame Origin hinter einem Reverse-Proxy, eigene App im Monorepo mit dem MRE-Stack, Version 1 auf die drei P0-Bereiche begrenzt, Import ohne Vorschau, kein Audit-Verlauf in Version 1.
> 3. **Beilagen:** im Repository. `docs/development/design-tokens.css` trägt die Tokens aus Abschnitt 4.1; `docs/development/api-inventory.md` ist das Routeninventar, erzeugt aus dem Router der App (`createApp`) durch `yarn api:inventory` und in CI durch `yarn api:inventory:check` und die Backend-Tests geprüft, damit es nicht von `main` abweicht.
>
> Die in Abschnitt 9 genannten HTML-Entwürfe sind die Canvas-Skizzen vom 29.10.2026; sie sind Gestaltungsskizzen, keine Spezifikation.

# Vermieter Cockpit DE – Leitfaden für die erste Benutzeroberfläche

**Übergabe an Entwicklung und Design · Version 1.0 · 30.10.2026**

**Referenzstand:** [dd110b9](https://github.com/DanielUtsch85/vermieter-cockpit/commit/dd110b90f9da6680ffcb22a79323d6350021449d)  
**Geltung:** vorhandene DE-API für Phasen 0–8 (Stand `main` [6582365](https://github.com/DanielUtsch85/vermieter-cockpit/commit/6582365c9bde59b6c2b99b336fcb9a75a3f753c0)). Phase 8 (AfA) ist implementiert: Anlagen, Plan, aktivierte Posten und Planversionen (api-design §59–§60); das Erfassen von Planversionen ist standardmäßig ausgeschaltet (`DEPRECIATION_RECORDING_ENABLED`). Die Detailaussagen dieses Leitfadens (Limits, Lücken, Rollen) sind gegen den Referenzstand dd110b9 geprüft, und die Permalinks im Quellenabschnitt am Ende zeigen bewusst auf diesen Stand; Routenbestand und Phasenstand sind gegen 6582365 geprüft. Das aktuelle Routeninventar steht in `docs/development/api-inventory.md`.  
**Ziel:** eine verständliche Oberfläche auf vorhandenen Datenstrukturen und Fachbefehlen aufbauen, ohne diese für das Layout umzubauen.

## 1. Entscheidung für den Projektstart

Die Oberfläche ist ein Client der Fach-API, keine zweite Fachanwendung. Sie formatiert, erklärt, navigiert und führt ausdrücklich ausgelöste Befehle aus. Geldberechnung, Verteilung, steuerliche Regeln und erlaubte Zustandswechsel bleiben im Backend.

**Eine vollständige Oberfläche ganz ohne Ergänzungen lässt sich zum geprüften Stand nicht zusagen.** Die Fachabläufe sind weitgehend verfügbar; wichtige Einstiegspunkte zum Wiederfinden von Konten fehlen. Diese Lücken dürfen nicht durch lokale Schattenverzeichnisse oder erfundene Endpunkte verdeckt werden.

Empfohlene Entscheidung:

1. Vor dem ersten Sprint die MRE-Sitzungsintegration sowie die verlässliche Auswahl von Konto und Objekt klären.
2. Zunächst vorhandene Listen und Fachabläufe umsetzen: Buchungen, Importergebnis, Mietabgleich, Darlehen, Kautionen, WEG.
3. Die Startseite als Arbeitsnavigation beginnen. Portfolio-Kennzahlen, globale Suche, Benachrichtigungszentrale und vorgelagerte fachliche Importvorschau zurückstellen.
4. Falls die Auswahl von Konten/Objekten mit dem vorhandenen MRE-Kontext nicht abgedeckt werden kann, eine kleine additive Lese-API gesondert beschließen. Keine Änderung an Finanzinvarianten, Entitätsnamen oder Persistenz allein für ein UI.

Die bisherigen Bilder und HTML-Dateien sind **Gestaltungsskizzen**. Dieser Leitfaden korrigiert ihre technischen Annahmen. Insbesondere sind Importvorschau, globale Kennzahlen, vollständige Änderungsverläufe, Dokument-Uploads und globale Suche keine automatisch vorhandenen Backend-Funktionen.

## 2. Quellen und Verbindlichkeit

- Verfassung und akzeptierte Architekturentscheidungen bleiben maßgeblich.
- Die ausführlichen Verträge stehen in docs/architecture/api-design.md.
- Tatsächlich verfügbare Routen und Payload-Formate wurden in src/api geprüft; ihre Registrierung wurde mit src/api/app.ts abgeglichen.
- Authentifizierung: docs/architecture/mre-integration.md §47.1 (Token-Prüfung im Backend) und §47.2 (Sitzungsvertrag für Clients).
- Frontend-Ausrichtung und Stack-Entscheidung: docs/architecture/technology.md §7 und §7.1.
- Eingaben und Versionierung: src/api/validation.ts.
- Transaktions-DTO und Filter: src/api/transaction-dto.ts.
- Gemeinsame Fehler: src/api/error-answers.ts.
- `docs/development/api-inventory.md` listet implementierte Routen, **nicht** geplante Routen aus der Spezifikation. Es wird mit `yarn api:inventory` aus dem Router der App erzeugt und in CI geprüft; es ist kein OpenAPI-Schema.

Bei einem Widerspruch nicht stillschweigend ein UI-Verhalten erfinden: Fundstelle dokumentieren, Vertragsfrage klären und erst dann anbinden. Nach neuem Backend-Stand Routen und DTOs erneut prüfen; ein alter Prototyp ist keine API-Spezifikation.

## 3. Informationsarchitektur und Einstieg

### 3.1 Navigation

| Navigation | Inhalt | Startpriorität |
|---|---|---|
| Übersicht | Arbeitsnavigation, Datum, Verbindungskontext, Links zu vorhandenen Listen | P1, ohne erfundene Kennzahlen |
| Buchungen | Liste, Detail, Aufteilung, Bestätigung, Korrektur | P0 |
| Import | Datei/Konto wählen, Import ausführen, Ergebnis und Klärfälle | P0 |
| Mieten | Unterseiten „Monatsübersicht“ (Einstieg, `…/mieten`) und „Abgleich“ (`…/mieten/abgleich`): Vorschläge, bestätigte Zuordnungen, Abdeckung, Übertragung und Entfernung; je Termin „Gesendet laut MRE“ und „Dokumente (PDF)“ anzeigen und herunterladen, direkt aus MRE (api-design §37.12); „Senden …“ einer Mitteilung je Termin (§6.6a); bis api-design §37.10 hieß der Bereich „Mietabgleich“ (Entscheidung des Projektinhabers, 2026-12-12) | P0 |
| Mieter | Liste (`…/mieter`, Filter „Laufend · Beendet · Alle“ in der URL, Suche nur nach Name) und Detail (`…/mieter/<MRE-ID>`) mit Mietvertrag, Kontakt und Mietgeschichte, je Termin „Dokumente (PDF)“ anzeigen und herunterladen (api-design §37.12); aus MRE (api-design §37.10); „Vertrag ändern“ (Kündigung, Verlängerung, Miete oder Nebenkosten ab einem Monat) über das DE-Backend und die Aufgabe „Mietplan in MRE prüfen“ (api-design §37.13, §6.6b); Kontakt und Name ändern in MRE | P1 |
| Objekte | Liste (`…/objekte`, Suche nach Name und Adresse, nicht in der URL) und Detail (`…/objekte/<MRE-ID>`) mit Art, Fläche, Miete laut MRE, Adresse, Belegung mit Links zu den Mietern und „im Cockpit verknüpft“; aus MRE, ohne Türcode und Telefon; bearbeiten (Art, Name, Beschreibung, Fläche, Adresse) über das DE-Backend; Verknüpfen unter Einrichtung → Objekte (api-design §37.10, §37.11) | P1 |
| Finanzierung | Darlehen, Konditionen, Plan, Ist-Restschuld, Objektzuordnung | P1 |
| Personen | Liste (`…/personen`, Filter Name, Art und Status in der URL, voreingestellt aktive) mit Art und Verwendung, Detail (`…/personen/<id>`), „Person anlegen“, „Umbenennen“ und „Ungültig setzen“ nur für eine nicht verwendete Person (api-design §19.2, VC-X-167; §6.14); direkt nach „Finanzierung“ (Entscheidung des Projektinhabers, 2027-01-01, Frage 5); Kontaktangaben und MRE-Referenzen nicht auf dieser Seite | P1 |
| Kautionen | Erwartet/erhalten/gehalten/zurückgezahlt, Abschluss | P1 |
| WEG | WEG, Mitgliedschaften, Wirtschaftsplan, Jahresabrechnung, Sonderumlagen | P1 |
| Erwerbe | Erwerb, Nebenkosten, Zahlungslinks, Eigentümerverteilung | P1 |
| Export | CSV des Kassenbuchs, JSON je Objekt | P1 (Entscheidung des Projektinhabers, 2026-11-06) |
| Steuern | Steuerjahressicht pro Objekt und Eigentümer, Klassifikationen, 15 %-Prüfung (Phase 7) | P2, nach den P1-Bereichen; AfA (Phase 8, Routen vorhanden): Einordnung offen, Entscheidung des Projektinhabers |

**Entscheidung (30.10.2026):** Version 1 umfasst genau die P0-Zeilen, Buchungen, Import und Mietabgleich, als durchgehender Ablauf gegen die echte API, dazu die Übersicht als Arbeitsnavigation. Die P1-Zeilen folgen danach in der Reihenfolge Finanzierung, Kautionen, WEG, Erwerbe, Personen, Objekte. Menüpunkte für P1 erscheinen erst, wenn ihr Bereich fertig ist. (Die Tabelle steht in der Reihenfolge des Menüs; „Personen“ steht dort direkt nach „Finanzierung“, Entscheidung des Projektinhabers, 2027-01-01.)

Keine aktiven Menüpunkte für Investment (keine Routen). Die Steuerrouten von Phase 7 und die AfA-Routen von Phase 8 existieren, sind aber nicht Teil von Version 1; ob und wann AfA in die Oberfläche kommt, entscheidet der Projektinhaber (offen). Späteres Modul höchstens in der Produktplanung nennen, nicht mit einem scheinbar funktionierenden Leerformular veröffentlichen.

### 3.2 App-Shell

- Links konstante Navigation; oben aktueller Realm/Bestand, Seitentitel und Sitzungsstatus.
- Die Auswahl eines Bestandes ist ein Wechsel des Berechtigungskontexts, kein einfacher Tabellenfilter.
- Unterseiten mit Breadcrumbs: Finanzierung → Darlehen → Konditionen.
- Listenfilter und Seitennummern in der URL ablegen; keine Tokens, IBANs oder freien Verwendungszwecke in URLs.
- Deep Links nutzen stabile DE-IDs. Datumsangaben und Auswahlkontext müssen beim Teilen reproduzierbar sein.
- Rollen im UI aus der geprüften Identität ableiten. Eine Party als Eigentümer ist **keine** Anmelderolle.
- Globale Suche und Glocke erst implementieren, wenn es einen definierten Datenweg gibt. Keine funktionslosen Zier-Controls.

### 3.3 Grenzen der Zusammenstellung

Mehrere existierende Detailabfragen können eine Seite füllen. Daraus entsteht aber kein gemeinsamer Datenbank-Snapshot. Die UI darf verschiedene Ladezeitpunkte nicht als atomaren Gesamtstand darstellen. Kennzahlen mit Datum/Zeitraum und Herkunft beschriften; nach Mutationen betroffene Karten neu laden.

Keine komplette Mandantenhistorie bei jedem Seitenaufruf herunterladen, um fehlende Portfolio-Abfragen zu ersetzen. Eine Liste zeigt serverseitig gefilterte Ergebnisse; lokale Suche ist nur dann zulässig, wenn sie ausdrücklich „auf dieser Seite“ heißt.

### 3.4 Menü „Neu“ (VC-X-166)

Grundlage:

> **Entscheidung des Projektinhabers, 2027-01-01 (Wiederholung der Entscheidung vom 29.12.2026): Einstieg zum Anlegen von Entitäten (Cockpit)**
>
> Befund aus der Probenutzung: Die Anlege-Funktionen liegen je Bereich und sind ohne Vorwissen nicht findbar; eine Bank (Person, Art Organisation) entsteht heute nur innerhalb von „Darlehen anlegen“. Drei Arbeiten, drei Backlog-Zeilen (neue VC-X-Nummern), Priorität P2, vor VC-X-117.
>
> 1. Menü „Neu“ (Cockpit, kein Fachcode): Ein Eintrag „Neu“ im Kopf oder in der Seitenleiste listet alle anlegbaren Dinge mit ihrem Bereich und verlinkt auf die vorhandenen Anlegeseiten: Darlehen, Person (Bank, Verwalter, Darlehensnehmer), Kaution, WEG, Wirtschaftsplan, Erwerb, Einstufung. Darunter der Hinweis: „Mieter, Objekte und Wohnungen pflegen Sie in MRE.“ Nur Links; Einträge für Bereiche ohne Lesezugriff ausblenden, nicht ausgrauen. ui-guide: neuer Abschnitt mit dieser Liste und dem Hinweistext; Go hiermit. Der Eintrag „Person“ verlinkt bis zu Punkt 2 auf „Darlehen anlegen“ mit Ankertext „Person anlegen (über Darlehen)“.
> 2. Personenseite (kleine Spec, dann Code): Liste der Personen mit Name, Art, Verwendung (Darlehensgeber, Darlehensnehmer, Verwalter, Eigentümer), Anlegen und Umbenennen; Löschen nicht, Ungültigsetzen nur, wenn die Person nirgends verwendet wird. Backend: bestehende Party-Routen prüfen; fehlt eine Liste oder das Umbenennen, in der Spec vorschlagen, Fragen an mich. Ort: eigener Menüpunkt „Personen“ unter Stammdaten oder neben Finanzierung, Vorschlag in der Spec. „Person anlegen“ im Darlehensdialog bleibt. Keine Mieter aus MRE auf dieser Seite (§20.1), das steht als Satz in der Spec.
> 3. Leere Listen (Cockpit): Jede leere Liste nennt, was fehlt, und bietet das Anlegen direkt an, zum Beispiel „Noch keine WEG. WEG anlegen“, „Noch kein Darlehen. Darlehen anlegen“, entsprechend für Kautionen, Erwerbe, Wirtschaftspläne; Listen aus MRE (Mieter) nennen MRE. ui-guide §7: eine Regel „Leere Liste nennt den nächsten Schritt“ mit diesem Muster; Go hiermit.
>
> Nach Vollmacht §33A entscheidet die Programmier-Session Platzierung und Form des Menüs; Texte, die vom Muster oben abweichen, kommen zu mir. Reihenfolge: 1 und 3 als ein Cockpit-PR, dann die Spec zu 2, dann VC-X-117.

„Neu“ listet, was sich im Cockpit anlegen lässt, mit seinem Bereich, und verlinkt auf die vorhandene Anlegeseite; es ist nur eine Liste von Links, kein Formular. Braucht das Anlegen einen Zusammenhang, führt der Link dorthin, wo es beginnt.

| Eintrag (Linktext) | Bereich | Ziel |
|---|---|---|
| Darlehen anlegen | Finanzierung | „Darlehen anlegen“ (`…/finanzierung/neu`) |
| Person anlegen — Bank, Verwalter, Darlehensnehmer | Personen | „Person anlegen“ der Personenseite (`…/personen/neu`, §6.14; `api/party.md` §19.2 Regel 4, VC-X-167); bis dahin „Person anlegen (über Darlehen)“ |
| Kaution anlegen | Kautionen | „Kaution anlegen“ (`…/kautionen/neu`) |
| WEG anlegen | WEG | „WEG anlegen“ (`…/weg/neu`) |
| Wirtschaftsplan anlegen (über WEG) | WEG | die Liste der WEGs (`…/weg`): ein Wirtschaftsplan gehört zu einer Mitgliedschaft einer WEG und entsteht dort mit „Wirtschaftsplan erfassen“ |
| Erwerb anlegen | Erwerbe | „Erwerb anlegen“ (`…/erwerbe/neu`) |
| Ausgabe einordnen (über Steuerjahr) | Steuern | die Auswahl von Objekt und Jahr (`…/steuern`): ein Posten wird in seiner Steuerjahressicht eingeordnet („Neu einordnen“, §6.13) |

Darunter der Hinweis: „Mieter, Objekte und Wohnungen pflegen Sie in MRE.“

Ein Eintrag erscheint nur, wenn sein Bereich in der Navigation steht (§3.1, dieselbe Prüfung wie das Menü); sonst fehlt er, er wird nie ausgegraut. Heute stehen alle fünf Bereiche der Einträge in der Navigation, also erscheinen alle sieben Einträge.

**Texte entschieden (Entscheidung des Projektinhabers, 2027-01-01):** Die Linktexte „Darlehen anlegen“, „Kaution anlegen“, „WEG anlegen“ und „Erwerb anlegen“ sind die vorhandenen Aktionen der Bereiche, „Person anlegen (über Darlehen)“ war der entschiedene Ankertext bis zur Personenseite; seit VC-X-167 heißt der Eintrag „Person anlegen“ (Entscheidung des Projektinhabers, 2027-01-01, zu #770: „Person anlegen“; `api/party.md` §19.2 Regel 4). „Wirtschaftsplan anlegen (über WEG)“: Go. Für die Einstufung: „Ausgabe einordnen (über Steuerjahr)“, passend zum Verb der Fläche („Neu einordnen“); „Einstufung anlegen“ entfällt. Der Zusatz „Bank, Verwalter, Darlehensnehmer“ unter „Person“ und die Angabe des Bereichs unter jedem Link („Finanzierung“, „Kautionen“, „WEG“, „Erwerbe“, „Steuern“, die Namen der Navigation): Go.

#### Decided under standing authorization (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2027-01-01)

- **Platzierung und Form:** „Neu“ ist ein Knopf im Kopf der App-Shell (§3.2), vor „Bestand wechseln“, der die Liste als Aufklappliste unter sich öffnet (`aria-expanded`, `aria-controls`); Escape schließt sie und gibt den Fokus an den Knopf zurück, die Wahl eines Eintrags, ein Klick daneben und ein Fokus, der die Liste verlässt, schließen sie ebenfalls. Vorschlag war das, Alternative ein eigener Eintrag „Neu“ in der Seitenleiste mit einer eigenen Seite. Grund: Der Kopf ist auf jeder Seite und auf kleinen Bildschirmen ohne das Menü sichtbar, und die Seitenleiste bleibt die Liste der Bereiche (§3.1); die Entscheidung überlässt Platzierung und Form ausdrücklich der Programmier-Session, und ein späterer PR kann sie ohne Datenfolgen ändern (§33A.1).

## 4. Style Guide

### 4.1 Visuelle Richtung

Ruhige Arbeitsoberfläche für private Vermieter: helle Flächen, klare Tabellen, wenig Dekoration. Vertrauen entsteht durch nachvollziehbare Zahlen, erkennbare Quellen und eindeutige Aktionen. Keine großen Renditegrafiken ohne Berechnungsgrundlage.

`docs/development/design-tokens.css` trägt diese Werte als CSS-Custom-Properties; sie ist ein Vorschlag, keine neue Framework-Vorgabe.

| Token | Wert | Verwendung |
|---|---|---|
| background | #F5F7F9 | Seitenhintergrund |
| surface | #FFFFFF | Tabellen, Formulare, Karten |
| text | #16243A | Titel, wichtige Zahlen |
| muted | #526278 | Sekundärtext auf hellen Flächen |
| border | #DDE5ED | Trennlinien |
| primary | #087F79 | Primäraktion, Links, Fokus |
| success-text / bg | #086448 / #E8F5EE | erfolgreich, bestätigt |
| warning-text / bg | #805300 / #FFF3D8 | offen, prüfen, unklar |
| danger-text / bg | #A52B40 / #FCECEF | Fehler, destruktive Aktion |
| info-text / bg | #315A7A / #EDF4FA | Hinweise, Quellen |

Kontrast für reale Komponenten einschließlich Hover, Disabled und Fokus messen. Ziel WCAG 2.2 AA; Farben nie als einzigen Informationsträger verwenden. Ein Minuszeichen bezeichnet einen Geldabfluss, keine technische Fehlermeldung.

### 4.2 Typografie und Layout

- Systemschrift oder selbst gehostete Inter, keine externen Font-Abfragen mit Mandantendaten.
- Fließtext 14–16 px, Formulare vorzugsweise 16 px, kleine Beschriftungen mindestens 12 px.
- Haupttitel 28–32 px; Abschnitte 18–20 px; Zahlen mit tabular-nums.
- Abstandsraster 4/8/12/16/24/32 px.
- Kartenradius 10–12 px, Eingaben 6–8 px; subtile Schatten nur bei überlagerten Elementen.
- Inhalt maximal etwa 1440 px; Desktop-Navigation 220–240 px.
- Primäre Ziele mindestens 44 × 44 px anstreben. Sichtbare Fokusmarkierung, beschriftete Icons.
- Tabellen rechtsbündig für Beträge, linksbündig für Text; Datum konsequent formatiert.
- Kleine Bildschirme: Navigation als Drawer, Details unter der Liste, Tabellen mit kontrolliertem horizontalem Scrollen. Betrag, Status und Hauptaktion dürfen nicht verloren gehen.

### 4.3 Komponenten

Benötigt werden: AppShell, Breadcrumbs, PageHeader, FilterBar, paginierte DataTable, MoneyText, DateText, StatusBadge, SourceBadge, DetailDrawer, SplitEditor, EntityPicker, ReasonDialog, VersionConflictDialog, FlagsPanel, EmptyState, ErrorState und LoadingState.

Jede Komponente behandelt Fokus, Tastatur, zugängliche Namen, Ladezustand und Fehler. Ein Drawer erhält einen echten Dialog- oder Region-Kontext; ein Formularfehler fokussiert das erste fehlerhafte Feld und zeigt eine Zusammenfassung.

### 4.4 Sprache

- Deutsch für Nutzer, API-Schlüssel unverändert im Client.
- „Buchung bestätigen“, „Zuordnung bestätigen“ und „An MRE übertragen“ sind drei verschiedene Aktionen.
- „Ungültig setzen“, „Zeitraum beenden“, „Zuordnung aufheben“, „Stornieren“ und „Korrigieren“ nicht als einheitliches „Löschen“ übersetzen.
- Kein allgemeiner Erfolgs-Toast „Alles gespeichert“, wenn nur ein Teilschritt erfolgreich war.
- Herkunft explizit: „Aus Bankimport“, „MRE-Zahlungsstand“, „Aus bestätigten Buchungen“, „Plan aus Konditionen“.
- Bei null: „Nicht verfügbar“ oder ein begründeter Leerzustand. Niemals 0,00 € erfinden.
- Fehler aus Codes und details in verständliche Meldungen übersetzen; englische Backend-Messages nicht als alleinige Übersetzungsquelle benutzen.

## 5. Datenverträge im Frontend

### 5.1 Begriffe und Identitäten

| Nutzerbegriff | Technischer Bezug | Regel |
|---|---|---|
| Objekt/Wohnung | PropertyReference | DE-Verknüpfung zur MRE-Property, keine neue Unit-Entität |
| Person/Organisation | Party | Kann Eigentümer oder Kreditnehmer sein; kein Benutzerkonto |
| Eigentumsanteil | Ownership | Gilt in einem Zeitraum; keine globale Prozentzahl |
| Erwerb | Acquisition | Eigene Entität, nicht MRE-Property.price |
| Finanzkonto | FinancialAccount | Quelle/Ziel von Geld; nicht MRE Account und nicht Loan |
| Darlehen | Loan | Über Allocation-Sets mehreren Objekten zuordenbar |
| Mietverhältnis in MRE | mreTenantId | Nicht mit Party-ID oder Lease-Definition verwechseln |
| Mietforderung | mreTenantId + mreRentTerm | MRE-Schlüssel exakt transportieren |
| Buchungsaufteilung | TransactionSplit | Teilbetrag mit Kategorie und zulässigen Fachreferenzen |

DE-UUIDs und MRE-IDs niemals austauschen oder aus Namen ableiten. Im Client separate Typen benutzen. Antworten verwenden ressourcenspezifische Schlüssel wie transactionId, financialAccountId und propertyReferenceId, nicht überall id.

### 5.2 Geld, Brüche und Datum

- Money-Transport: { "amount": "850.00", "currency": "EUR" }. Betrag ist ein String, kein JSON-number.
- Zurzeit EUR, zwei Nachkommastellen. Lokalisierte Eingabe „1.234,56“ explizit zu „1234.56“ normalisieren. Mehrdeutige Formate ablehnen statt raten.
- Kein parseFloat, Number oder Fließkomma für fachliche Summen. Exakte Dezimal-/Cent-Verarbeitung auch für die reine Validierung.
- Backend erlaubt bis 18 Vorkommastellen. Große Werte dürfen beim Formatieren nicht durch Number an Präzision verlieren.
- Transaktionsbetrag und Splitbetrag sind nicht negativ; Richtung ist INFLOW/OUTFLOW auf der Transaktion. Vorzeichen nur bei der Darstellung ergänzen.
- Abweichungen, Restschulden und WEG-Zeilen können **signierte** Werte sein. Keine generelle globale „Beträge müssen positiv sein“-Validierung.
- Eigentumsanteile exakt als Bruch n/d; keine Rückrechnung aus gerundeten Prozentanzeigen. Prozent dürfen sekundäre Anzeige sein.
- MEA in der WEG übernimmt die gedruckten Größen mit den erlaubten Nachkommastellen; nicht ungeprüft den Ownership-Bruchvalidator dafür wiederverwenden.
- BusinessDate ist YYYY-MM-DD ohne Zeitzonenverschiebung; vorhandener gemeinsamer Validator akzeptiert 1900–2100. Keine UTC-Mitternachtskonvertierung für reine Geschäftsdaten.
- Technische Zeitstempel mit Zeitzone; Anzeige nachvollziehbar in Europe/Berlin. Explizite Stichtage bei Abfragen bevorzugen.
- Der MRE-Miettermin ist ein Schlüssel YYYYMMDDHH, kein beliebig konvertierbarer JavaScript-Zeitstempel.

### 5.3 DTOs und Formulare

Nicht das komplette Response-Objekt an einen Schreibendpunkt zurücksenden. Separate Request- und Response-Typen pro Befehl; strikte Schemas lehnen fremde Schlüssel ab. Insbesondere keine UI-only Felder wie displayLabel, selected oder computedTotal mitsenden.

Unterschied beachten: ausgelassen = unverändert, null = optionalen Wert löschen, leerer String kann normalisiert oder abgelehnt werden. Je Route prüfen.

Kategorien aus GET /financial-categories laden. Fachcodes in Requests verwenden; Anzeige übersetzen. Kein eigener, vom Seed unabhängiger Kategorienkatalog.

## 6. Ansichten und Backend-Passung

### 6.1 Umsetzbarkeitsmatrix

„Direkt“ heißt: Fach-API existiert. Es garantiert nicht, dass jede Referenzauswahl ohne Integrationsklärung funktioniert.

| Ansicht/Funktion | Status | Konsequenz |
|---|---|---|
| Buchungsliste, Detail und Fachaktionen | Direkt | Vorhandene Filter und DTOs nutzen |
| Import ausführen, Ergebnis und Klärfälle | Direkt mit bekanntem Konto | Keine fachliche Vorschau vor dem Import |
| Mietabgleich, Vorschläge und MRE-Übertragung | Direkt mit bekanntem MRE-Kontext | DE-Zuordnung und MRE-Status getrennt |
| Darlehen, Kautionen, Parteien, WEG-Listen | Direkt | Eigene Listen-Endpunkte vorhanden |
| Erwerb, Eigentum und WEG pro bekanntem Objekt | Direkt | Objekt-ID muss verlässlich verfügbar sein |
| Vollständige Kontoauswahl nach Neuladen | Vorhanden (#160, #165) | GET /financial-accounts (Filter `status`, `accountType`; seitenweise) und GET /financial-accounts/{id} mit `ETag`; api-design §29.3 |
| Allgemeine DE-Objektliste und passives Objektdetail | Vorhanden (#160, #165) | GET /property-references (Filter `externalReferenceState`; seitenweise) und GET /property-references/{id} mit `ETag`, aus dem Cache ohne MRE-Aufruf; nur link und refresh schreiben; api-design §23.3 |
| Export | Direkt (VC-X-04; Kassenbuch-Download über der Buchungsliste, #441) | Routen aus der Spec (api-design §58S; Entscheidung des Projektinhabers, 2026-11-06). In der Datei „für Excel“ beginnt ein Text, der mit `=`, `+`, `-`, `@`, Tabulator oder Zeilenumbruch anfängt, mit einem Hochkomma (Schutz vor Formeln, api-design §58S; Entscheidung des Projektinhabers, 2026-12-12, zu #444 Frage 4) |
| Unverändernde fachliche Importvorschau | Lücke | Kein dry-run/preview-Endpunkt |
| Liste früherer Importläufe | Lücke | GET eines bekannten Batches vorhanden, kein Batch-Listen-Endpunkt |
| Audit-Timeline aller Änderungen | Nicht in Version 1 (Entscheidung 30.10.2026) | Kein Audit-Read, und die Aufbewahrung personenbezogener Daten im Audit (VC-X-24) ist offen. Die Korrekturkette einer Buchung (Original, Storno, Ersatz) kommt aus dem Transaction-DTO und ist die sichtbare Historie |
| Portfolio-KPIs, Kontostand, Gesamt-LTV, globale Aufgabenanzahl | Lücke | Keine entsprechende Aggregate-API |
| Volltextsuche über alle Buchungen | Lücke | Kein q-/search-Filter der Transaktionsliste |
| Server-Sortierung nach beliebiger Tabellenspalte | Lücke | Kein generischer sort-Parameter |
| Suche/Benachrichtigungen über alle Module | Lücke | Kein globaler Dienst |
| Dokument-Upload und PDF-Anhänge | Lücke | Quellenangaben sind kein Dokumentenmanagement |
| Steuerjahressicht, Klassifikationen, 15 %-Prüfung (Phase 7) | Direkt, nach Version 1 | Routen vorhanden (api-design §55–§58C); der AfA-Block der Sicht liest die AfA aus Phase 8 (VC-8-05), nicht berechenbare AfA ist mit `DEPRECIATION_NOT_AVAILABLE` geflaggt |
| AfA-Oberflächen | Offen, Entscheidung des Projektinhabers | Routen vorhanden (api-design §59–§60); das Erfassen von Planversionen ist ausgeschaltet und wird in Stufen freigegeben (VC-X-45). Das Cockpit hat noch keinen AfA-Client. Was die Oberfläche zeigen muss, wenn sie kommt: die Liste unter dieser Tabelle |
| Investment-Oberflächen | Nicht verfügbar | Keine Routen |

**AfA-Oberflächen: was sie zeigen müssen, wenn sie kommen.** Das ist eine Anforderungsliste, keine Oberfläche. Ob und wann AfA ins Cockpit kommt, bleibt offen (Entscheidung des Projektinhabers, 2026-12-21: „Keine Oberfläche, nur die Anforderungsliste.“).

- **Rolle je Posten (api-design §59H, VC-X-101):** Ein Posten mit `role: ADDITION` trägt den Hinweis „Nachträgliche Anschaffung, AfA ab Januar des Zugangsjahres“ (Wortlaut: Entscheidung des Projektinhabers, 2026-12-21, im Chat; „Zugangsjahr“ statt „des Jahres“, passend zu R 7.4 Abs. 9 EStR; die Spec-Nummer steht hier, nicht im Hinweis). Ein Posten mit `ACQUISITION_COST` trägt keinen Hinweis. Der Anteil eines Eigentümers, der erst im Jahr der Ergänzung hinzukommt, beginnt mit seinem Eintrittsmonat, nicht im Januar (§59H Regel 2a); an diesem Anteil steht zusätzlich der offene Hinweis `ADDITION_OWNER_START_TO_VERIFY`. Beim Ändern sendet die Oberfläche die Rolle jedes Postens mit, so wie sie gelesen wurde: Eine weggelassene Rolle ändert nichts, zurück auf Anschaffungskosten geht es nur mit ausdrücklichem `role: ACQUISITION_COST` (§59H „As implemented“ 2 und 7; Entscheidung des Projektinhabers zu #527 Punkt 1).
- **Freigabeblock bei später kürzerer Nutzungsdauer (§59I, Amendment VC-X-111):** Der Block `shorterUsefulLifeRelease` der Kaufkomponente zeigt die drei Werte so, wie DE sie rechnet: Umstellungsmonat, Restwert je Eigentümer und letzten Monat. Dazu kommt der deutsche Text `text` aus der API, unverändert. DE zeigt die Werte an, der Nutzer gibt sie nicht ein. Der Freigabedialog trägt den Hilfetext aus §59I („Der Vermerk nennt, wer die drei Werte bestätigt hat und wann; DE hat die Werte angezeigt und speichert sie mit der Freigabe.“).
- **Eintrag mit Nachweis von Anfang an, frühere Jahre abgeschlossen (§59K, VC-X-160):** Das Eingabeformular fragt auch hier das erste offene Jahr und die erklärte AfA je Eigentümer ab, mit den Texten des späten Nachweises. Formularsatz (ui-guide-Go, Entscheidung des Projektinhabers, 2026-12-29, B7): „Für Jahre, die schon abgeschlossen sind, geben Sie die erklärte AfA je Eigentümer an. DE rechnet ab dem ersten offenen Jahr mit dem verbleibenden Rest weiter.“
- **Einordnungshilfe bei Küchenposten (api-design §59H, Ergänzung vom 2027-01-01, VC-X-158):** An jedem Posten einer Einzelanlage, an dem `LATER_ITEM_TO_VERIFY` offen ist, und solange `ADDITION_AFTER_EXHAUSTION` steht, zeigt die Oberfläche als Hinweistext (ui-guide-Go: Entscheidung des Projektinhabers, 2026-12-28, Punkt 7, H3): „Welche Funktion war defekt? Welche neue Nutzung ist jetzt möglich? Welche tragenden Teile der Küche bleiben erhalten? Ist ein Gerät unabhängig von der Küche nutzbar? Bei bereits abgelaufener AfA die weitere Nutzungsdauer prüfen lassen.“ Dazu: „Der gleichwertige Ersatz eines fest eingebauten defekten Geräts ist Erhaltungsaufwand, unabhängig von der 800-€-Grenze.“ DE stuft nicht nach Wertanteil ein und schlägt keine Einordnung vor. `LATER_ITEM_TO_VERIFY` endet mit der dokumentierten Einordnung des Nutzers (Begründung Pflicht) und ist wieder offen, wenn sich Posten, Rolle oder Erwerbsdatum danach ändern; `LATER_ITEM_CLASSIFIED` steht dann als Information. Nach vollständiger AfA (`ADDITION_AFTER_EXHAUSTION`) bleibt der Hinweis offen.
- **Offene Hinweise:** `ADDITION_OWNER_START_TO_VERIFY` (§59H Regel 2a, am Anteil des betroffenen Eigentümers) und `SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED` (§59I, Amendment Regel 4: die Werte haben sich nach der Freigabe geändert, neu freigeben) stehen als offen, nicht als Information.

**Nicht als Workaround verwenden:** refresh-POST bei jedem Rendern zum Lesen; Datenbankzugriff aus dem Frontend; kompletter Export aller Seiten für jede Kachel; Kontolisten ausschließlich in localStorage; MRE-IDs als DE-UUIDs; Browserberechnung einer steuerlichen Wahrheit.

### 6.2 Übersicht – zunächst Arbeitsnavigation

**Layout:** Seitentitel, Bestand, Links zu Buchungen/Import/Mietabgleich, zuletzt in dieser Sitzung besuchte Ressourcen. Keine vollständigen, dauerhaften Aufgaben-Zähler versprechen.

Zähler dürfen aus einer **benannten vorhandenen Liste** stammen, etwa dem total der Vorschlagsliste. Zeitraumfilter nur anbieten, wenn genau diese Liste den Filter besitzt. Die Mietabgleichsliste hat keinen allgemeinen from/to-Filter; das Zeitfenster gehört zum suggest-Befehl.

Nicht vorhandene Gesamtkennzahlen weglassen. Keine „Vermögen“, „Eigenkapital“, „Rendite“ oder „Kontostand“-Kacheln aus unvollständigen Buchungsdaten.

### 6.3 Buchungen – erste vollständige Arbeitsansicht

**Layout:** Filter, Tabelle, Detailpanel. Filter: financialAccountId, status, provenance, reviewable=true, current=true, propertyReferenceId, financialCategoryCode, bookingDateFrom/To, page, pageSize.

- GET /transactions: Listen-DTO **ohne Splitdetails**.
- GET /transactions/{transactionId}: Detail mit splits und ETag.
- GET /property-references/{propertyReferenceId}/transactions: Kontextliste.
- Keine erfundenen q, sort, counterparty oder unreconciled-Parameter. Nur tatsächlich unterstützte Parameter senden; unbekannte werden abgelehnt.
- pageSize maximal 200, Standard 50. Gesamtanzahl aus total; Seitensumme nie „Gesamtsumme“ nennen.
- Fachobjektbezogene Liste zeigt volle Transaktionsbeträge. Eine Transaktion kann mehrere Objekte über ihre Splits betreffen. Daraus keinen Objekt-Cashflow durch Aufsummieren der Zeilen ableiten.
- Detail: Datum, Betrag/Richtung, Gegenpartei, Zweck, Herkunft, Status, Konto-ID/aufgelöstes Label, Splitreferenzen, Korrekturverknüpfungen.
- Gegenpartei ist sichtbar, aber im manuellen Create/Amend nicht frei editierbar. Keine editierbaren Felder anbieten, die das Request-Schema nicht kennt.

Statusbeschriftung:

| API | Anzeige | Interaktion |
|---|---|---|
| IMPORTED | Importiert · zu prüfen | Detail, erlaubte Feldänderungen, Splits, Bestätigen |
| UNREVIEWED | Ungeprüft | Wie oben |
| CLASSIFIED | Aufgeteilt | Prüfen und bestätigen; nicht mit reviewable=true gleichsetzen |
| CONFIRMED | Bestätigt | Lesen, fachlich erlaubte Korrektur/Storno |
| RECONCILED | Abgeglichen | Nicht allein daraus „an MRE übertragen“ ableiten |
| CORRECTED | Korrigiert/storniert | Kette zeigen; Original nicht editieren |
| IGNORED | Ignoriert | Wiederherstellen gemäß Backend-Regeln |

Keine Status-Selectbox, die beliebige Zustände schreibt. Buttons lösen Fachbefehle aus. Backend bleibt letzte Instanz, auch wenn UI-Aktionen passend deaktiviert werden.

Der Statusfilter der Buchungsliste bietet RECONCILED nicht an, solange kein Schritt den Status vergibt; die Kurzwahl current=true heißt „Nur aktuelle (bestätigt, ohne Storno und Korrigierte)“. Ein Status RECONCILED aus der Adresse gilt für deren Liste weiter, wird unter der Auswahl genannt und entfällt mit „Filter anwenden“ (#381; Entscheidung des Projektinhabers, 2026-11-16).

„Stornieren“ ist eine eigene Aktion neben „Korrigieren“, mit Rückfrage („Jetzt stornieren“) und Pflichtgrund, nur für bestätigte Buchungen, die nicht selbst ein Storno sind. Danach gibt es weder Korrigieren noch Stornieren: beide Abschnitte verschwinden sofort wie nach dem Neuladen (an der Stelle von „Stornieren“ steht bis zum Verlassen der Seite die Rückmeldung „Storno ausgeführt“ mit der Kette Original → Storno); sichtbar bleibt die Kette „Korrekturen“ mit dem Link auf das Storno (#383; Entscheidung des Projektinhabers, 2026-11-17).

Bei einer bestätigten Buchung mit Mietanteil steht unter dem Status, wie weit ihr Mietanteil Mietterminen zugeordnet ist: „Miete zugeordnet“, „Miete teilweise zugeordnet · noch frei 250,00 €“ oder „Miete nicht zugeordnet“; es zählen nur bestätigte Zuordnungen (api-design §30.1A). Die Kurzwahl „Mietanteil noch frei“ (URL-Parameter `rentAllocation=NONE,PARTIAL`) zeigt nur Buchungen, deren Mietanteil noch nicht oder nur teilweise zugeordnet ist; sie ist nicht mit dem Statusfilter gekoppelt (#381, #385; Entscheidung des Projektinhabers, 2026-11-17).

### 6.4 Split-Editor

Zeilen: Kategorie, Betrag, Bezug, optionale Beschreibung. Referenztyp steuert passende Felder.

- 1–100 Splits, gleiche Währung, exakte Summe gleich Betrag; keine kanonische Rundungstoleranz.
- PUT /transactions/{id}/splits ersetzt das **gesamte** Set. Kein Einzelzeilen-PATCH erfinden.
- Ein Split hat keine eigene Richtung.
- loanId schließt propertyReferenceId aus; Objektzuordnung erfolgt am Darlehen.
- securityDepositId schließt loanId und propertyReferenceId aus.
- WEG-Settlement mit wegAnnualStatementId braucht das passende Objekt und erlaubt keinen Loan-/Kautionsbezug.
- Sonderumlage mit wegSpecialAssessmentId braucht das passende Objekt; kein Loan, keine Kaution und keine Jahresabrechnung auf demselben Split.
- Unsupported am Referenzstand: rentalContractReferenceId, wegId, maintenanceProjectId, acquisitionId, taxClassificationId im Split. Weg ist stattdessen über Objekt/Mitgliedschaft und ggf. konkrete Abrechnung/Sonderumlage angebunden.
- Nicht verwendete Referenzen beim Typwechsel gezielt entfernen.
- Vorschlag ist editierbarer Formularentwurf. Er wird erst durch PUT und danach explizites Bestätigen zur bestätigten Buchung.

### 6.5 CSV-Import – technisch korrekter Ablauf

Schritte **1 Datei & Konto → 2 Import ausführen → 3 Ergebnis & Klärfälle**.

**Entscheidung (30.10.2026):** Es gibt keine fachliche Vorschau vor dem Import und keinen Dry-Run-Endpunkt. Der Import ist idempotent; ein zweiter Lauf derselben Datei erzeugt keine zweite Buchung. Das Ergebnis mit den Klärfällen nach dem POST ist die Prüfansicht.

Vor dem Import möglich: Dateiname, Größe, ausgewähltes Konto, Adapterversion und Mapping/Vorlage zeigen. Eine lokale CSV-Anzeige darf nur „Dateiinhalt, ungeprüft“ heißen. Sie berechnet keine Duplikate oder kanonische Zeilenidentitäten.

POST /imports/bank-transactions ist multipart/form-data:
- genau ein file-Part und ein Text-Part metadata;
- Content-Type mit Boundary vom Browser setzen lassen;
- Dateilimit 5 MiB; generischer Adapter höchstens 10.000 Zeilen;
- metadata enthält financialAccountId, adapterId, adapterVersion sowie Optionen auf derselben Ebene.

Beispiel metadata für vorhandene v2-Vorlage:

~~~json
{
  "financialAccountId": "<DE-Konto-UUID>",
  "adapterId": "generic-csv",
  "adapterVersion": "2",
  "preset": "vr-banking"
}
~~~

Nicht zugleich preset und columnMapping senden. Es gibt keinen separaten Read-Endpunkt für Presets. Die am Referenzstand vorhandene Vorlage kann als geprüfte, versionierte Client-Konfiguration abgebildet werden; unbekannte Vorlagen nicht erfinden.

Nach erfolgreichem POST: importBatchId, row-Ergebnisse, Zähler und continuity aus der Antwort anzeigen. Über GET /imports/{id} erneut lesen. Klärfälle über GET /imports/{id}/review-items laden.

Klärfall zeigt neue Zeile und konkurrierende Transaktionen nebeneinander. Aktionen:
- CREATE: „Als eigenständige Buchung übernehmen“.
- SKIP: „Nicht als neue Buchung übernehmen“.

Keine „Zusammenführen“-Funktion erfinden. Nach resolve Ergebnis und Liste neu lesen. Verweise auf einen früheren owning batch respektieren; dessen Item aufrufen, nicht unter dem neuen Batch lösen.

**Bisherige Importe (#369; Entscheidung des Projektinhabers, 2026-11-16):** Unter dem Formular listet die Seite „Import“ die Importe des Bestands über GET /imports (api-design §32.6), neueste zuerst, 20 je Seite, die Seite in der URL (`?page=`). Je Import: Datei (ohne Namen „Datei ohne Namen“), Zeitpunkt, Konto, Zähler (neue Buchungen, Duplikate, Zeilen mit Fehler, übersprungen) und Status. Ein Import mit Status NEEDS_REVIEW ist hervorgehoben: Badge „Klärfälle offen“, Rahmen und „n offene Klärfälle“ aus needsReviewCount; sein Verweis heißt „Klärfälle bearbeiten“, sonst „Ergebnis öffnen“. Die Liste sendet keinen Filter. Nach einem Import und nach resolve wird sie neu gelesen. Über der Liste filtern „Konto der Importe“ und die Kurzwahl „Nur mit offenen Klärfällen“ (`status=NEEDS_REVIEW`), beide in der URL (`?status=`, `?financialAccountId=`), angewendet mit „Filter anwenden“ ab Seite 1. Je Import steht der Buchungszeitraum seiner Zeilen einschließlich der Duplikate, ohne datierte Zeile nichts.

Bei Timeout nicht einfach behaupten, dass nichts importiert wurde. Bekannte Batch-ID wieder lesen; sonst dieselbe Datei mit identischem Konto/Adapter/Optionen bewusst erneut senden und die serverseitige Duplikaterkennung nutzen. Kein beliebig neuer Dateiinhalt zur Umgehung.

### 6.6 Mietabgleich – drei getrennte Bestätigungen

1. Unbestätigte Buchung öffnen.
2. GET /rent-reconciliations/split-proposal?transactionId=…&mreTenantId=…&mreRentTerm=… lesen.

   Mieter und Miettermin werden aus Listen gewählt (#364, api-design §37.7): „Mieter aus bisherigen Zuordnungen“ nennt die MRE-IDs der Mieter aus den Zuordnungen des Bestands, die zuletzt zugeordneten zuerst, ohne Namen; „Miettermin aus MRE“ nennt die Termine des gewählten Mieters vom zweiten Monat vor bis zum Monat nach dem Buchungsdatum, je mit Datum, Schlüssel, Sollbetrag aus MRE und offenem Betrag. Die Wahl füllt die Felder „Mieter in MRE (ID)“ und „Miettermin“, die eingebbar bleiben: für einen Mieter ohne bisherige Zuordnung, einen Termin außerhalb des Fensters oder wenn MRE nicht erreichbar ist (dann nennt die Liste nur die Zuordnungen in DE und sagt das). Wählen sendet nichts.

   „Vorschlag in Aufteilung übernehmen“ setzt als Bezug jedes Teilbetrags das Objekt des Mietvertrags, wenn genau ein in DE verknüpftes Objekt den Termin umfasst; weitere, nicht verknüpfte Objekte desselben Vertrags werden genannt (api-design §37.6). Sonst bleibt „Kein Bezug“, und der Termin nennt den Grund (kein Objekt, mehrere verknüpfte Objekte, nicht verknüpft). Vor dem Speichern weist der Split-Editor auf Teilbeträge in einer Mietkategorie ohne Objekt hin; gespeichert wird trotzdem (kein Blocker).

3. Aufteilung prüfen; vollständig zuordnen; PUT /transactions/{id}/splits.
4. POST /transactions/{id}/confirm.
5. POST /rent-reconciliations/suggest mit from/to als YYYY-MM, maximal zwölf Monate.
6. Vorschläge prüfen und über /confirm bestätigen oder mit Begründung /reject ablehnen.
7. Erst danach separat /write-back-to-mre auslösen.

**Buchung bestätigen ≠ Mietzuordnung bestätigen ≠ MRE-Zahlung übertragen.** Keine Automatik aus einem Button „Alles erledigen“ bauen.

GET /rent-reconciliations liefert Referenzen, nicht alle Objekt- und Mieternamen. Labels nicht aus IDs raten; vorhandene Referenzdaten/Integration nutzen. Vorschlag kann gemindert, aber nicht erhöht bestätigt werden.

Trägt ein Vorschlag den Hinweis `OLDER_TERM_OPEN` (api-design §37.14 Regel 3), zeigt das Detail unter „Vorschlag“: „Beim selben Mieter ist ein älterer Monat offen: {Monat}.“ ({Monat} aus `olderOpenTerm`, z. B. „Januar 2027“; Go des Projektinhabers, 2026-12-27, VC-X-136).

Vorschlagslauf gibt skipped.unconfirmed und skipped.noRentCash zurück: bei leerer Liste die Ursache erklären und zu Buchungen führen. „Keine Vorschläge“ heißt nicht „Alle Mieten bezahlt“.

Abdeckungsansicht:
- GET /rent-reconciliations/terms/{mreTenantId}/{mreRentTerm}
- GET /transactions/{transactionId}/rent-reconciliations

MRE-Zahlungen und DE-matchedTotal getrennt zeigen. coverage/openAmount mit Quelle darstellen. AVAILABLE, NOT_RETURNED und UNAVAILABLE unterscheiden. Bei null keine „bezahlt“-Aussage. Selbst bei fachlicher MRE-Ausfalltoleranz kann die vorgelagerte Authentifizierungsprüfung weiter 503 liefern.

Monatsübersicht (#440, api-design §37.8): `…/mieten/monat/<JJJJ-MM>`; der Einstieg des Bereichs „Mieten“ (`…/mieten`) zeigt sie für den laufenden Monat (Europe/Berlin), „Abgleich“ verlinkt sie, „Vorheriger Monat“ und „Nächster Monat“ als Links. Die alten Pfade unter `…/mietabgleich` leitet der Router des Cockpits mit unveränderter Query auf die neuen Pfade weiter (api-design §37.10 Regel 1). GET /rent-reconciliations/months/{month} liefert jeden Miettermin des Monats aus MRE und aus den Zuordnungen von DE; je Termin Datum und Deckung, „Soll laut MRE“, „Bestätigt zugeordnet“ und „Offen“ (negativ als „Überzahlt“, ohne Sollbetrag „unbekannt“), MRE-ID des Mieters und Terminschlüssel, „ohne Zuordnung“ bei einem Termin ohne jede Zuordnung, und „Termin öffnen“ zur Abdeckungsansicht. Reihenfolge wie vom Backend geliefert, nie im Browser sortiert: offene Termine zuerst (Deckung nicht MATCHED; eine unbekannte Deckung zählt als offen), darunter zuerst die ohne jede Zuordnung; innerhalb jeder Gruppe nach Mietverhältnis-ID, dann Termin. Darüber „n von m Terminen offen“, aus den gelieferten Terminen gezählt und nur, wenn MRE geantwortet hat. Ist MRE nicht erreichbar, steht statt des Zählers ein Hinweis, und gezeigt sind nur die Termine mit Zuordnung in DE, Soll und offener Betrag „unbekannt“.

Mieten-Monatsansicht (VC-X-94, api-design §37.9; Entscheidung des Projektinhabers, 2026-12-11): Die Namen der Mieter liest der Browser über den zentralen API-Client aus GET /api/v2/tenants; sie bleiben im Seitenspeicher und gehen nie in eine Anfrage an /api/v1, in eine URL oder in Storage. Schlägt das Lesen fehl, steht wie bisher die ID, mit einem Hinweis. „Stand laut MRE“ („bezahlt“, „teilweise bezahlt“, „nicht bezahlt“, „noch nicht fällig“, jeweils mit „gezahlt x von y“) und „Deckung (Bankabgleich)“ sind zwei getrennte, beschriftete Angaben untereinander, nie ein gemeinsames Urteil; der Unterschied wird einmal unter der Liste erklärt, nicht je Termin. Die Summen (Soll laut MRE, bestätigt zugeordnet auf Termine laut MRE, offen, überzahlt) kommen als `totals` vom Backend und stehen in einer Zeile unter dem Zähler, nur wenn MRE geantwortet hat; der Browser rechnet nichts (§5.2). Die Filter nach Deckung und nach Stand laut MRE liegen in der URL, der Suchtext nicht; die Suche geht nur über den angezeigten Namen. Keine Aktionen auf der Seite; ein Link „In MRE öffnen“ führt zur Monatsseite in MRE.

Miete zurückgebucht (VC-X-137, api-design §37.15; Entscheidung des Projektinhabers, 2026-12-27, Go für diese Zeile): Trägt eine bestätigte Zuordnung den Hinweis einer Rückbuchung, steht am Termin der Monatsansicht „Miete zurückgebucht, Zuordnung prüfen“ mit dem Datum der Rückbuchung und den Links „Zuordnung ansehen“ und „Rückbuchung ansehen“. In der Zuordnung steht derselbe Text mit „Zur Kenntnis genommen, Zuordnung bleibt“; der Hinweis endet damit oder mit „Zuordnung aufheben“. Die Deckung bleibt unverändert; nichts wird automatisch aufgehoben oder an MRE gesendet.

Zuordnung besitzt status **und** mreWriteBackState. Zwei getrennte Badges verwenden. Ein Aufheben der Zuordnung ist kein erfolgreiches Entfernen aus MRE. Nach release ggf. gesondert /remove-from-mre anbieten.

Bei konkurrierender Übertragung Retry-After respektieren, Detail neu laden; keine eng getaktete Endlosschleife. Wiederholung des ausdrücklich vorgesehenen Befehls ist etwas anderes als eine eigenständig konstruierte MRE-PATCH-Anfrage. Die UI schreibt **nie direkt** MRE-Zahlungsrecords.

### 6.6a Mitteilung aus MRE senden (VC-X-100, api-design §37.12 Regel 5)

Eine E-Mail geht sofort und lässt sich nicht zurückholen. Deshalb nur ein Weg, nur für einen Mieter und einen Termin, immer mit Bestätigungsschritt.

- **Wo:** „Senden …“ steht in jeder Zeile der Monatsübersicht, deren Termin MRE kennt, und auf der Terminseite unter „Dokumente aus MRE“. Keine Sammelaktion, kein Senden aus Listen ohne Termin.
- **Schalter:** GET /mre-rent-notices/sending entscheidet. Aus: statt des Knopfs der Text „Senden ist in dieser Installation ausgeschaltet“, kein Knopf, keine Anfrage an /send. Ist der Schalter nicht lesbar, steht nichts.
- **Dialog „E-Mail senden“** (ConfirmStep, §7): Art (Zahlungsaufforderung, Mahnung, Letzte Mahnung, Rechnung; Bezeichnungen wie bei „Dokumente (PDF)“), Monat, Mieter, Empfänger, „Zuletzt gesendet“ für die gewählte Art („noch nie“; „unbekannt“, wenn MRE keinen Stand liefert).
- **Empfänger:** alle E-Mail-Adressen der Kontakte des Mieters aus MRE, wie MRE sie anschreibt (jede Adresse einmal). Gelesen im Browser über GET /api/v2/tenants; Name und Adressen nie in einer URL, in Storage, in Logs oder an /api/v1. Ohne Adresse: „Keine E-Mail-Adresse in MRE“, Senden gesperrt. Hat der Bestand mehr als ein registriertes Mitglied (`registered: true`), steht darunter „Kopie an die weiteren Mitglieder des Bestands“: MRE setzt die registrierten Mitglieder in Blindkopie. Die Zahl kommt aus GET /api/v2/realms im Browser; keine Namen oder Adressen, nichts über das DE-Backend. Solange die Zahl nicht gelesen ist, steht der Satz nicht (api-design §37.12, „The recipients and the keys“).
- **Vorschau:** „Vorschau anzeigen“ lädt das PDF aus MRE in den Dialog. „Jetzt senden“ bleibt gesperrt, bis die Vorschau angezeigt wird, und sagt das. Wechsel der Art, Abbrechen und Senden geben die Vorschau frei.
- **Bestätigungssatz** vor dem Knopf: „Die E-Mail geht sofort an … Sie lässt sich nicht zurückholen.“
- **Idempotency-Key:** einer je Dialog und Art, in einer Map gehalten: erzeugt, wenn die Art zum ersten Mal gewählt wird; eine Wiederholung im selben Dialog nutzt ihn erneut, auch nach einem Wechsel der Art und zurück. Ein neuer Dialog beginnt ohne Schlüssel. Nie automatisch wiederholen.
- **Ergebnis** als Statusmeldung am Termin: „Gesendet am …“; „Nicht gesendet: der Versand ist in MRE ausgeschaltet.“; „MRE hat den Versand nicht verbucht. Bitte in MRE prüfen.“; „Ob die E-Mail gesendet wurde, ist unklar. Bitte in MRE prüfen.“ Danach den Termin neu lesen.
- **Fehler:** 409 SEND_IN_PROGRESS „Diese E-Mail wird gerade gesendet.“; 502 MRE_SEND_FAILED „MRE konnte die E-Mail nicht senden. Ist in MRE ein E-Mail-Konto eingerichtet?“; 409 SENDING_DISABLED liest den Schalter neu.

### 6.6b Mietvertrag ändern (VC-X-103, api-design §37.13 Regel 8)

Eine Vertragsänderung lässt MRE den Mietplan neu berechnen. Deshalb vor dem Senden sagen, was sich ändert, und immer mit Bestätigungsschritt.

- **Wo:** „Vertrag ändern“ auf der Karte „Mietvertrag“ des Mieters. Der Vertrag wird dann über GET /mre-tenants/{id}/lease frisch gelesen, mit seinem ETag. Drei Änderungen: „Kündigung eintragen“, „Vertrag verlängern“, „Miete oder Nebenkosten ändern ab …“; was `editable` nicht erlaubt, ist ausgegraut, mit dem Grund darunter („Vertrag ist in MRE unvollständig …“).
- **Dialog:** je Änderung einer, mit den Werten „laut MRE“ (Mietbeginn, Mietende, Kündigung; für Beträge jede Zeile mit Miete und Nebenkosten). „Miete oder Nebenkosten ändern ab …“: Objekt, „Ab Monat“ (vorbelegt: nächster Monat), Miete und alle Nebenkostenpositionen ab dem Monat, vorbelegt mit den Werten laut MRE. Gesendet wird nur, was sich gegenüber MRE ändert. „Weiter“ prüft die Eingabe und öffnet den Bestätigungsschritt (ConfirmStep, §7).
- **Vor dem Bestätigen,** aus Vertrag und geladener Mietgeschichte, ohne eigene Anfrage: „Ab <Monat>: Miete laut MRE <alt> → <neu>“; „<n> Monate werden neu berechnet, davon <m> mit Zahlungen und <k> mit Zuordnungen aus dem Bankabgleich“ (Kündigung: „<n> Monate enden …“ und die Monate mit Namen; Verlängerung: die neuen Monate); darunter jeder Termin ab dem Monat mit bestätigter Zuordnung oder Zahlung einzeln, mit Monat und Art, ohne Betrag und ohne Namen. Zählungen, keine DE-Summen.
- **Idempotency-Key:** einer je bestätigter Änderung; eine Wiederholung nach unklarer Antwort nutzt ihn erneut. Nie automatisch wiederholen.
- **Danach:** Mieterliste aus MRE, Mietgeschichte, offene Aufgaben und Vertrag neu lesen; Meldung mit `affectedTerms`. Eine Abweichung des Mietplans (Warnung `MRE_LEASE_DRIFT`) steht als Hinweis, bis er ausgeblendet wird, mit Link zur Aufgabe.
- **412:** die Werte, die sich gegenüber dem angezeigten Stand geändert haben, und „Neu laden“; die Eingabe bleibt, gesendet wird erst nach erneuter Bestätigung.
- **Fehler** auf Deutsch nach `details.reason`; eine Ablehnung von MRE selbst ist als solche bezeichnet, nie mit MREs Text.
- **Gekündigt:** „Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.“ Kein Zurücknehmen, kein „In MRE öffnen“ dafür.
- **Aufgabe „Mietplan in MRE prüfen“:** über der Karte „Mietvertrag“, wenn GET /mre-lease-drifts?mreTenantId=… einen Eintrag liefert: Zeitpunkt, die Termine und „Geprüft“ für genau diesen Eintrag. Ein 409 NEWER_DRIFT zeigt, dass es eine neuere Abweichung gibt, und liest neu. Auf der Übersicht zählt „Offene Aufgaben“ sie; bei genau einer führt der Link zum Mieter, sonst zur Mieterliste.
- **Name:** nur aus dem eigenen MRE-Lesen des Browsers; nichts davon an /api/v1.

### 6.7 Objekte, Personen, Eigentum und Erwerb

**Objekt:** Die UI darf DE-Fachdetails für eine bekannte propertyReferenceId zusammensetzen: transactions, ownerships, acquisitions, loans und weg-memberships. Objektname/Adresse/Fläche stammen aus MRE bzw. explizit aktualisiertem Cache.

Da ein passives DE-Objekt-GET fehlt, vollständige Objektliste und Rehydration als Integrationspunkt behandeln. Keine Objekt-Stammdaten in DE neu editieren. Bearbeitet wird in MRE über das DE-Backend (api-design §37.11); DE speichert davon nichts. Bilder, Zimmerzahl und Vermietungsstatus nur anzeigen, wenn der konkrete MRE-Datenweg geprüft ist.

**Zu MRE:** Objekte, Mieter und Mietverhältnisse entstehen in MRE. Der Link „MicroRealEstate öffnen“ führt auf `/landlord` derselben Origin, die Vermieteroberfläche von MRE (VC-X-80), und öffnet in einem neuen Tab (`target="_blank"`, `rel="noopener noreferrer"`); das Cockpit bleibt im bisherigen Tab. Der Link gibt weder Token noch Bestand (Realm) weiter (#388, #390; Entscheidung des Projektinhabers, 2026-11-17).

**Personen:** Listen/Detail vorhanden. PERSON und ORGANIZATION mit typabhängigen Formularen; partyType bleibt nach Erstellung fix. Deaktivieren ist kein Löschen; keine automatische Reaktivierung oder Namens-Deduplizierung. Die Seite „Personen“ ist in §6.14 beschrieben; eine verwendete Person wird nicht ungültig gesetzt (api-design §19.2).

**Eigentum:** Stichtag und Gültigkeitszeitraum immer sichtbar. Historie und asOf-Abfrage nicht vermischen. close beendet, void korrigiert fehlerhafte Erfassung. Ein Eigentümerwechsel wird mit /property-references/{id}/ownership-changes atomar ausgeführt, nicht als lose Folge von Einzelaufrufen.

**Erwerb:** DRAFT → CONFIRMED oder CANCELLED. Invariante Felder nicht mit einem allgemeinen Editformular versehen. Kosten und tatsächliche Zahlungslinks getrennt. Zahlung wird aus existierender Transaktion verknüpft, nicht durch „als bezahlt markieren“ erfunden.

Boden-/Gebäudeaufteilung ist eingegebene, versionierte Information, kein automatisches BMF-Gutachten. Korrektur nennt supersedes; bei Konflikt aktuelle Aufteilung neu laden. Owner-allocation liefert bestätigte oder PROVISIONAL-Daten. Vorläufige Verteilung sichtbar beschriften; nicht selbst Prozentwerte neu verteilen.

### 6.8 Finanzierung

Liste über /loans, Detail über /loans/{id}. Tabs: Überblick, Konditionen, Plan, Zahlungen, Zuordnung, Bankbestätigungen.

- Ist/Plan/Abweichung direkt aus /remaining-debt, mit asOf. perProperty=true nur bei vorhandener Objektzuordnung.
- planned=null ist kein Nullsaldo. Bei LOAN_NOT_ALLOCATED Zuordnung erklären.
- fixedRateEnd zeigt einen **Planwert**, nicht den prognostizierten Effekt aller Sondertilgungen. Nach Zinsbindung unbekannten Folgezins kennzeichnen.
- Kein lokal berechneter Tilgungsplan als Wahrheit. Planpunkte kommen aus /schedule.
- Tatsächliche historische Verlaufsgrafik hat keine eigene Zeitreihen-API. Im ersten Schritt Stichtagsvergleich und Zahlungsdaten verwenden; keine erfundene Ist-Kurve.
- Monatliche Planlogik nicht als exakter Bankabschluss für jeden Teilzinsfall bewerben.
- Neue Konditionsperiode anhängen, nicht historische Werte überschreiben; nur erlaubte letzte Periode void.
- Ein Darlehen bleibt eine Entität. Mehrere Objekte über datierte Allocation-Sets, Summe exakt 1/1.
- /payment-proposal liefert nur einen Vorschlag. Unallocated und flags zeigen; keine unbeaufsichtigte Split-/Confirm-Kette.
- Bankbestätigung ist Betrag/Datum/Quelle, kein vorhandener PDF-Upload. Abweichung verändert keine Buchung.
- /close mit passendem Grund; Refinanzierung referenziert Nachfolgedarlehen. Voraussetzungen aus Fehlerdetails erklären.

**Wie gebaut (Schritt F1, #409, PR #411; Nachtrag mit Freigabe des Projektinhabers, 2026-12-06):**

- Jeder Reiter ist eine eigene Seite mit eigener URL: `…/finanzierung/<loanId>` (Überblick), `…/<loanId>/konditionen`, `…/<loanId>/zuordnung`; anlegen unter `…/finanzierung/neu`. Die Reiter sind Links, keine ARIA-Tablist; ein Deep Link öffnet genau diesen Reiter.
- F1 hat die Reiter Überblick, Konditionen und Zuordnung. Plan, Zahlungen und Bankbestätigungen kommen mit Schritt F2 dazu; bis dahin gibt es für sie keine Platzhalter.
- Der Personenfilter der Liste heißt „Kreditgeber oder Darlehensnehmer“, weil `partyId` in `GET /loans` beide Rollen trifft.
- „Darlehen anlegen“ bietet „Person anlegen“ an (PR #413; Entscheidung des Projektinhabers, 2026-12-06): Art und ein einziges Feld „Name“ (gesendet als `partyType` und `displayName`), Rückfrage vor dem Senden; die neue Person ist danach im Feld gewählt, das die Eingabe geöffnet hat. Ein Bestand ohne Personen zeigt zwei Knöpfe, „Person anlegen (Kreditgeber)“ und „Person anlegen (Darlehensnehmer)“.

**Wie gebaut (Schritt F2, #409, PR #414; Freigabe des Projektinhabers, 2026-12-06):**

- Das Detail hat alle sechs Reiter, jeder mit eigener URL: dazu `…/<loanId>/plan`, `…/<loanId>/zahlungen` und `…/<loanId>/bankbestaetigungen`.
- Plan (`GET /schedule`, Beschriftung „Plan aus Konditionen“): `rebasedOn` mit Link auf die auslösende Buchung, je Eintrag der Hinweis `BOOKED_SPLIT_DIFFERS_FROM_PLAN` mit gebuchter und geplanter Aufteilung; `fixedRateEnd` als Planwert mit dem Hinweis auf den unbekannten Folgezins. Die Einträge zeigt die Seite je Jahr (`?jahr=`, Standard das laufende Jahr nach deutscher Zeit, Links „Vorjahr“ und „Folgejahr“); der Filter ist reine Darstellung, die Route liefert den ganzen Plan, Zusammenfassung und `rebasedOn` bleiben ungefiltert. Ein Jahr ohne Einträge nennt den Grund und den Planzeitraum.
- Restschuld im Überblick (`GET /remaining-debt`, Stichtag in der URL als `?stichtag=`): `actual` („Aus bestätigten Buchungen“), `planned`, `difference`, `plannedAsContracted`, `differenceAsContracted`; `planned=null` als „Nicht verfügbar“. Die Verteilung je Objekt nur bei gültiger Objektzuordnung; sonst die Erklärung, bei `LOAN_NOT_ALLOCATED` mit Link auf die Zuordnung.
- Zahlungen eines Jahres (`GET /payments?year=`, Jahr in der URL als `?jahr=`): gezahlte Zinsen und Tilgung, Zahl der bestätigten Buchungen, je Objekt wie bei der Restschuld; ein Jahr ohne Beträge je Objekt sagt „Keine Beträge je Objekt in diesem Jahr.“
- Zinsraten laut Plan (api-design §58Y Teil C, VC-X-99; Go des Projektinhabers, 2026-12-14): unter „Zahlungen {Jahr}“ eine neutrale Zeile aus `instalments`, nur wenn der Status weder `AS_PLANNED` noch `NO_SCHEDULE` ist, z. B. „Zinsraten: 3 von 4 laut Plan gebucht (fehlt: 31.10.2027). Bitte prüfen.“; ohne Fehlerfarbe, nichts auf der Übersicht.
- Bankbestätigungen (`balance-statements`): Liste mit dem Vergleich zur Ist-Restschuld des Tages („verändert keine Buchung“), Erfassen mit Tag, Saldo, Quelle und Notiz nach Rückfrage, ohne Datei. Ungültig setzen mit Pflichtgrund an jeder gültigen Bankbestätigung, auch bei abgeschlossenem Darlehen (Schritt F4).

**Darlehen nach dem Vermietungsende (VC-X-121; vorgeschlagen, api-design §58V, Ergänzung vom 2026-12-23; gilt mit dem Go des Projektinhabers auf dem Spec-PR):**

- Überblick: je offenem Prüfhinweis `LOAN_LETTING_ENDED_REVIEW` ein Hinweis (kein Fehler) mit dem Text „Vermietung des finanzierten Objekts beendet; Satz ab dem Vermietungsende prüfen (Erlösverwendung, Ablösbarkeit).“ (im Cockpit zum Code hinterlegt; die Antwort trägt keinen Text), Objekt, „Vermietungsende: {Datum}“ und den Aktionen „Vorschlag zur Zinsquote“ und „Satz ab {Datum} erfassen“. Ein erledigter Hinweis ist eine neutrale Zeile „Vermietungsende {Datum} ({Objekt}): geprüft, Satz ab {Datum}“ mit Link auf den Satz. Die Liste zeigt nichts.
- Vorschlag zur Zinsquote: Eingaben „Einsetzbarer Erlös“ und „Tag der Verwendung“ (Standard das Vermietungsende), weder gespeichert noch in der URL. Angezeigt: Restschuld am Tag vor dem Vermietungsende, Kaufpreis laut Erwerb (nur zur Information), nicht ablösbarer Teil, Restschuld am Tag der Verwendung, die Quote als Bruch mit Prozent („1/6 (16,67 %)“) oder „vollständig ablösbar: kein vermietungsbezogener Anteil“. Immer dabei: „Der Vorschlag wird nicht übernommen. Erfassen Sie den Satz selbst; DE speichert nichts.“ „Als Satz ab {Datum} vorbereiten“ füllt das Formular nur vor, wenn der Satz vor dem Vermietungsende allein dieses Objekt nennt; gesendet wird erst nach Rückfrage.
- Zuordnung, „Satz anfügen“: Auswahl „Ganz außerhalb der Vermietung (keine Objekte)“ mit dem Kästchen „Selbstnutzung (Vermietungsende durch eigene Nutzung)“; Nachweise Pflicht, Hilfetext „Verkauf, Darlehen, verbleibender Erlös; bei Selbstnutzung der Beginn der eigenen Nutzung“. Ein Satz ohne Objekte zeigt „Ganz außerhalb der Vermietung“, mit `lettingEnd` die Zeile „Grund: Selbstnutzung“.

**Wie gebaut (Schritt F4, #409; vorgeschlagen, api-design §41, Ergänzung vom 2026-12-23, VC-X-124; gilt mit dem Go des Projektinhabers auf dem Spec-PR):**

- Jede Aktion öffnet ihr Formular an Ort und Stelle und endet in der Rückfrage; gesendet wird erst nach „Ja“, immer mit If-Match (ETag des Darlehens, sonst `version` der Zeile). Bei 412: „Das wurde seit dem Laden geändert. Es wurde nichts gesendet.“ mit „Aktuellen Stand laden“; der Entwurf bleibt. Ein gleicher Stand heißt „Bereits so erfasst.“
- Überblick, nur bei laufendem Darlehen: „Korrigieren“ (Kreditgeber, Darlehensnehmer, Laufzeitende, Vertragsnummer, Quellen, Notizen; Betrag, Beginn, Auszahlung und Erwerb „Nicht änderbar: Darlehen ungültig setzen und neu erfassen.“; ohne Grundfeld, die Rückfrage zeigt „vorher → nachher“), „Darlehen abschließen“ (Abschlusstag; Grund „Zurückgezahlt“, „Umgeschuldet“ mit Nachfolgedarlehen, „Sonstiges“ mit Bemerkung) und „Ungültig setzen“ mit Pflichtgrund und dem Satz „Ein ungültiges Darlehen zählt nirgends mehr. Es lässt sich nicht zurücknehmen.“ Ein abgeschlossenes Darlehen zeigt das Nachfolgedarlehen als Link.
- „Ungültig setzen“ mit Pflichtgrund nur an der letzten gültigen Konditionsperiode und der letzten gültigen Zuordnung, nur bei laufendem Darlehen; an jeder gültigen Bankbestätigung, auch bei abgeschlossenem Darlehen.
- Steuerbestätigung nur an einer Zuordnung nach Kaufpreisen mit mehreren Objekten: „Steuerlich bestätigt am {Datum}: {Grund}“, „Steuerlich bestätigen“ (Grund, optional Steuerberater; „Ihre eigene Angabe: Der Kaufpreisschlüssel dieses Satzes gibt die Nutzung und die steuerliche Zuordnung der Zinsen wieder. DE prüft das nicht.“) und „Bestätigung zurückziehen“ mit Grund. Nie „Löschen“.
- Ablehnungen aus dem Code mit ihren Details erklärt (Buchungen und Darlehen als Links, die Restschuld bei „Zurückgezahlt“); ein unbekannter Grund neutral: „Der Vorgang wurde abgelehnt ({Grund}). Bitte die Seite neu laden.“

**Sondertilgungen (VC-X-164; ui-guide-Go des Projektinhabers, 2026-12-31, zu Frage 9 von `api/financing.md` §41, Nachtrag vom 2026-12-31, mit der Anpassung an Frage 1):**

- Im Detail einer Ausgangsbuchung mit Darlehen: „Als Sondertilgung buchen“, mit der Rückfrage „Die Restschuld sinkt um <Betrag> ab dem <Wertstellungsdatum>; der Tilgungsplan wird ab diesem Tag neu gerechnet.“
- Die Bezeichnung „Sondertilgung“; in der Restschuld „davon Sondertilgungen bis <Datum>“.
- Bei `AMOUNT_DIFFERS_FROM_SCHEDULE` mit positiver Differenz: „<Differenz> über der Rate, geht in die Tilgung (Sondertilgung in der Rate)“.

**Darlehensnehmer mit Datum (VC-X-149; Texte mit dem Go des Projektinhabers, 2027-01-02, zu Frage 3 von `api/financing.md`, Nachtrag vom 2027-01-01, wörtlich):**

- Überblick, nur bei laufendem Darlehen: Aktion „Darlehensnehmer wechseln“ mit den Feldern „Gültig ab“, „Darlehensnehmer“ und „Grund“; Rückfrage „Ab {Datum} sind die Darlehensnehmer {Namen}; Zinsen ab diesem Tag gehen an sie.“ Gesendet mit If-Match (ETag des Darlehens) und dem Idempotency-Key des Vorhabens.
- Liste „Darlehensnehmer im Zeitverlauf“, je Periode eine Zeile „ab {Datum}: {Namen}“; eine ungültige grau mit „ungültig“. „Wechsel aufheben“ mit Grund nur am letzten gültigen Wechsel (If-Match: `version` der Periode), nie an der ersten Periode.
- Im Überblick heißt die Zeile „Darlehensnehmer (ab {Datum})“, wenn die letzte gültige Periode nach der ersten beginnt; sonst „Darlehensnehmer“ wie bisher.
- Ablehnungen: `BORROWER_CHANGE_NOT_APPENDED` „Wechsel werden nur angehängt: „Gültig ab“ muss nach dem Beginn des letzten Wechsels ({lastValidFrom}) liegen.“; `BORROWERS_UNCHANGED` „Die Darlehensnehmer sind dieselben wie bisher; es gibt nichts zu wechseln.“; `BORROWER_CHANGE_NOT_LAST` „Es gibt einen späteren Wechsel; nur der letzte lässt sich aufheben.“; `FIRST_BORROWER_PERIOD` „Die Darlehensnehmer ab Vertragsbeginn lassen sich nicht aufheben; falsch erfasste Namen über „Korrigieren“ berichtigen.“ Kein neuer Feldcode.

### 6.9 Kautionen

Liste und Detail vorhanden. Im Detail expectedAmount und die abgeleiteten received, interestCredited, returned, outstanding, held sowie Status/Flags anzeigen. Der gespeicherte status ACTIVE/CLOSED/VOID und der abgeleitete Fachzustand sind verschieden.

Erhaltenes Geld nicht per Formular in received eintragen: importieren/erfassen, passenden Split mit securityDepositId setzen und Buchung bestätigen. Zinsen reduzieren nicht automatisch die erwartete Einzahlung. Negative held-Werte nicht ausblenden.

holdingFinancialAccountId muss ein Konto des Typs SECURITY_DEPOSIT sein; Auswahl der Konten ist Teil der benannten Leselücke.

Abschluss mit closingDate/reason/closingNote; Einbehalt und andere Gründe brauchen Erläuterung. Bei UNCONFIRMED_CASH oder späteren Buchungen betroffene Transaktionen verlinken. checkMre=true zeigt Vergleich, keinen Cash-Beweis. Abschluss und Wiedereröffnung sind explizite Befehle.

**Wie gebaut (vorgeschlagen, api-design §47, Ergänzung vom 2026-12-23, VC-X-125; gilt mit dem Go des Projektinhabers auf dem Spec-PR):**

- Liste mit Mieter (Name aus MRE), Erwartet, Erhalten, Gehalten, Zurückgezahlt, Zustand, Status und Hinweisen; Filter in der Adresse; ungültige Kautionen nur auf Wunsch und als „Ungültig“, nie mit ihrem Zustand.
- Detail: Beträge mit Quelle („aus bestätigten Buchungen“, Erwartet „laut Anlage“ oder „laut MRE“), negatives Gehalten sichtbar; Zahlungen mit Link zur Buchung; jeder Hinweis mit Details; Abschluss mit „Gehalten beim Abschluss“ und „Einbehalten“; „Mit MRE vergleichen“ nur auf Knopfdruck: „Ein Vergleich, kein Zahlungsnachweis.“
- „Kaution anlegen“: Mieter aus MRE, Erwartet (leer: Betrag laut MRE), Kautionskonto (nur Konten des Typs Kautionskonto; die Kontenauswahl ist keine Leselücke mehr), Verzinst, Notizen.
- Befehle wie in Schritt F4 der Finanzierung (Rückfrage, immer If-Match, 412 behält den Entwurf): „Korrigieren“ (abgeschlossen nur Notizen), „Kaution abschließen“ (Zurückgezahlt, Einbehalten oder Sonstiges; Bemerkung bei Einbehalten und Sonstiges Pflicht), „Wiedereröffnen“, „Ungültig setzen“ mit Pflichtgrund. Nie „Löschen“.
- In der Aufteilung einer Buchung ist „Kaution“ wählbar (laufende Kautionen, nach Mietername), für Kautionseingang, Rückzahlung und Kautionszinsen; die Buchung zeigt „Kaution: {Mieter}“ als Link.

### 6.10 WEG

Einstieg über vorhandene WEG-Liste; Mitgliedschaften verbinden ein Objekt mit einer WEG in einem Zeitraum. Keine neue Unit-Hierarchie anlegen. Nutzersprache „Wohnung“ ist zulässig; technischer Bezug bleibt propertyReferenceId.

Bei einem Objekt der Art „Haus“ zeigt jede WEG-Seite den Hinweis „Kein WEG-Objekt“; nichts wird ausgeblendet.

Tabs: Mitgliedschaften, Wirtschaftsplan, Jahresabrechnung, Sonderumlagen.

- WEG-Geschäftsjahr kann vom Kalenderjahr abweichen. Perioden ausdrücklich anzeigen.
- Wirtschaftsplan: gedruckte Verteilung und Beträge aufnehmen, nicht automatisch Haushaltszahlungen erzeugen.
- /transactions/{id}/hausgeld-proposal nutzen. HAUSGELD_ONLY/RESERVE_ONLY-Fälle und Unklarheiten zeigen; bestehende Buchung bleibt eigene Geldquelle.
- Rücklagenbeiträge und Sonderumlagen sind WEG_FUNDS, keine automatisch abziehbaren Betriebsausgaben.
- Jahresabrechnung: DRAFT editierbar über vollständigen PUT; CONFIRMED unveränderlich. Korrektur als neuer Nachfolger mit supersedes, alte Version bleibt lesbar.
- Gedruckte Werte und Prüfhinweise nebeneinander. Flags sind nicht immer Schreibverbote.
- /comparison erklärt bezahlt/tatsächlich/Differenz; Abrechnungsspitze, unbezahlte Vorschüsse und Zahlungen auf Vorgänger sauber unterscheiden.
- Nachzahlung/Erstattung mittels /settlement-proposal zu bestehender Transaktion; keine bestätigten Altbuchungen rückwirkend neu aufteilen.
- Sonderumlage: Beschluss, Wohnungsanteil, Raten, Fälligkeiten, Verwendungen. Verwendungen sind Fachinformationen und erzeugen keine Bankbuchungen.
- Überschneidungs-/Mitgliedschaftsfehler mit Datum und referenziertem Objekt zeigen.

**Wie gebaut (entschieden, api-design §51A, Ergänzung vom 2026-12-24, VC-X-127; Go des Projektinhabers vom 2026-12-24 auf dem Spec-PR):**

- Liste der WEGs mit Name, Verwalter, Beginn des Wirtschaftsjahrs und Status; Filter in der Adresse; ungültige WEGs nur auf Wunsch. „WEG anlegen“ mit Name, Verwalter (aktive Personen), Wirtschaftsjahr und Notizen.
- Detail mit den Tabs Mitgliedschaften, Wirtschaftsplan, Jahresabrechnung, Sonderumlagen; bei mehreren Mitgliedschaften wählt „Wohnung“ über den Tabs, welche gezeigt wird (in der Adresse). „Kein WEG-Objekt“ neben einem Haus, nichts wird ausgeblendet.
- Mitgliedschaft: Wohnung, Miteigentumsanteil wie gedruckt in deutscher Schreibweise, von, bis; „Mitgliedschaft beenden“ und „Ungültig setzen“ nennen, was die Mitgliedschaft hält, mit Links.
- Wirtschaftsplan: gedruckte Gruppen, Beträge und Zeilen; die abgeleiteten Anteile „umlagefähig“ und „nicht umlagefähig“ mit Quelle; keine Korrektur, sondern ungültig setzen und neu erfassen; nie eine Buchung.
- Jahresabrechnung: Entwurf über den vollständigen Inhalt bearbeiten; „Bestätigen“ trotz Hinweisen, mit „ersetzt die bestätigte Abrechnung“ als Korrektur; ungültig nur als Entwurf; ersetzte Abrechnungen bleiben lesbar. Der Abgleich zeigt bezahlt, tatsächlich und Differenz je Klasse, die nicht bezahlten Vorschüsse und den Ausgleich der Abrechnungsspitze getrennt.
- Sonderumlage: Beschluss, Zweck laut Beschluss („keine steuerliche Einordnung“), Anteil, Raten mit gedeckt und überfällig, Zahlungen, Verwendungen („erzeugen keine Buchung“).
- Befehle wie in Schritt F4 der Finanzierung (Rückfrage, If-Match, 412 behält den Entwurf, Pflichtgrund beim Ungültigsetzen). Nie „Löschen“.
- In der Aufteilung einer Buchung sind „Jahresabrechnung“ (nur bestätigte, der Wohnung) und „Sonderumlage“ wählbar; „Hausgeld-Vorschlag“ und „Abrechnung ausgleichen“ füllen den Entwurf nach einer Rückfrage, nie bei einer bestätigten Buchung.

### 6.11 Steuern: Hinweise zur 15 %-Prüfung mit Hausgeld (VC-X-56, api-design §58M)

Die Texte gelten im Bereich „Steuern“, in der Steuerjahressicht und in der 15 %-Prüfung (Go des Projektinhabers für diese Texte, 2026-12-20; Satz geändert nach der Entscheidung des Projektinhabers vom 2026-12-26, Frage 12). Je Hinweis ein Satz, was DE festgestellt hat, und ein Satz, was der Nutzer tun kann. Die Texte beraten nicht: Fragen zum Einzelfall gehen an die Kanzlei. Werte in geschweiften Klammern kommen aus `details` und werden nie im Browser berechnet (§5.2); Beträge in Beispielen sind erfunden.

- **`HAUSGELD_SHARE_CAPITALIZED`** (Information, an der Gegenbuchung in „Hausgeld“): „Diese Position der WEG-Jahresabrechnung ist als anschaffungsnaher Herstellungsaufwand eingeordnet; ihr Anteil zählt deshalb nicht als Werbungskosten dieses Jahres, sondern geht in die AfA des Gebäudes ein. Die Einordnung können Sie in der 15 %-Prüfung des Erwerbs ansehen und ändern.“ Mit Link auf die Prüfung (`details.acquisitionId`) und die Position (`details.statementId`, `details.position`).
- **`HAUSGELD_LINE_NOT_ITEMIZED`** (Grund für „vorläufig“, neben `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD`): „Die Instandhaltungskosten liegen über 15 %, und mindestens eine Position der WEG-Jahresabrechnung nennt keine einzelnen Maßnahmen; eine solche Sammelposition ordnet DE nicht als Herstellungsaufwand ein, deshalb bleibt das Jahr vorläufig. Ist die Position einzeln belegt (zum Beispiel durch eine Aufstellung der Verwaltung), kennzeichnen Sie sie an der Position als einzeln belegt und hinterlegen Sie den Beleg; sonst klären Sie die Behandlung mit Ihrer Kanzlei.“ (Gesendet wird `itemized: true` mit `sourceReferences`; ohne Beleg antwortet die API `422 ITEMIZED_EVIDENCE_REQUIRED`. Ein Feld für einzelne Maßnahmen gibt es nicht.) Je betroffener Position ein Link.
- **`ASSESSMENT_CHANGE_175_AO`** (Information am abgeschlossenen Jahr, nie in Fehlerfarbe; Überschrift: „Bescheidänderung nach § 175 Abs. 1 S. 1 Nr. 2 AO möglich“; Entscheidung des Projektinhabers, 2026-12-20: „Alternative nehmen: „Bescheidänderung … möglich““): bei `direction` `ABOVE` „Die Instandhaltungskosten des Erwerbs liegen jetzt über 15 %; das betrifft die Einordnung von Kosten dieses schon abgeschlossenen Jahres, und ein bereits ergangener Bescheid kann deshalb nach § 175 Abs. 1 S. 1 Nr. 2 AO geändert werden (rückwirkendes Ereignis).“, bei `NO_LONGER_ABOVE` „Die Instandhaltungskosten des Erwerbs liegen nicht mehr über 15 %; das betrifft die Einordnung von Kosten dieses schon abgeschlossenen Jahres, und ein bereits ergangener Bescheid kann deshalb nach § 175 Abs. 1 S. 1 Nr. 2 AO geändert werden (rückwirkendes Ereignis).“ Darunter in beiden Fällen: „Das ist eine Information; die Änderung des Bescheids ist Sache Ihrer Kanzlei.“ Die Quellen aus `details.sources` als Links, ohne Beträge.
- **`LINE_SHARE_DIFFERS`** an der Jahresabrechnung (Information): „Der gedruckte Anteil der Position {position} ({printed}) weicht vom Anteil nach dem Verteilungsschlüssel ({derived}) um mehr als einen Cent ab; DE übernimmt den gedruckten Betrag. Prüfen Sie die Abrechnung und fragen Sie bei Bedarf bei der Verwaltung nach.“ Am aktivierten Posten (offen, das Jahr bleibt vorläufig) statt des zweiten Satzes: „Solange die Abweichung besteht, bleibt das Jahr vorläufig; klären Sie den gültigen Anteil mit der Verwaltung und bei Fragen zur Behandlung mit Ihrer Kanzlei.“ Beispiel mit erfundenen Werten: gedruckt 412,50 €, nach Schlüssel 412,47 €.
- **`PREDECESSOR_CLASSIFIED`** (an einer Position einer berichtigten Jahresabrechnung, auch in der Liste von `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`): „Diese Jahresabrechnung ersetzt eine frühere Fassung, deren Positionen schon eingeordnet waren; DE übernimmt diese Einordnung nicht. Ordnen Sie die Position in dieser Fassung erneut ein.“ Mit Link auf die frühere Fassung (`details.statementId`).
- **Vorwarnung `ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD`** (Information, ab 12 %; angeglichen an `note`, api-design §58M Amendment Punkt 16): „Die Instandhaltungskosten seit dem Erwerb liegen bei {percentOfBasis} % der Vergleichsbasis; bis zur Grenze von 15 % fehlen noch {remainingToThreshold}, der Zeitraum endet am {windowUntil}. Liegen sie in diesem Zeitraum über 15 %, werden alle Instandhaltungskosten des Zeitraums, auch der aus dem Hausgeld gezahlte Anteil, zu anschaffungsnahen Herstellungskosten: der Abzug in schon veranlagten Jahren wird nach § 175 Abs. 1 S. 1 Nr. 2 AO rückgängig gemacht, und die AfA der Folgejahre wird neu berechnet.“ Ist `percentOfBasisUpper` gesetzt und verschieden, steht „{percentOfBasis} bis {percentOfBasisUpper} %“. Keine Zahl ändert sich durch die Vorwarnung.
- **`CAPITALIZED_NOT_LINKED`** (Grund eines Eintrags unter „Unbestimmt“ und Grund für „vorläufig“; api/taxation.md §58B, Ergänzung vom 2026-12-26, VC-X-138; Go des Projektinhabers, 2026-12-27, Abend, Punkt 4.1; gilt bis zum Cockpit-PR zum Feld `anschaffungsnaheTreatment`, VC-X-138 Teil 2): „Diese aktivierte Ausgabe im Dreijahresfenster ist nicht mit dem Erwerb verknüpft; DE weiß nicht, ob sie zur 15 %-Grenze zählt, deshalb bleibt die Prüfung offen. Ordnen Sie sie ein: mit dem Erwerb verknüpft (zählt) oder als Erweiterung (zählt nicht); Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.“
- **`CAPITALIZED_NOT_LINKED` ab VC-X-138 Teil 2** (ersetzt den Text davor mit dem Cockpit-PR zum Feld `anschaffungsnaheTreatment`; api/taxation.md §58B, Ergänzung vom 2026-12-27; Go des Projektinhabers, 2026-12-28, #664 Frage 9): „Diese aktivierte Ausgabe im Dreijahresfenster ist noch nicht eingeordnet; DE weiß nicht, ob sie zur 15 %-Grenze zählt, deshalb bleibt die Prüfung offen. Ordnen Sie sie ein: zählt zur Grenze (mit dem Erwerb verknüpft oder in genau einem Fenster) oder zählt nicht, mit Grund; Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.“
- **Zustände der Einordnung zur 15 %-Prüfung** (`anschaffungsnaheTreatment`; Go des Projektinhabers, 2026-12-28, #664 Frage 9): `COUNTS` „Zählt“, `EXCLUDED` „Zählt nicht“, `OPEN` „Offen“.
- **Gründe für „Zählt nicht“** (`anschaffungsnaheExclusionReason`; Go des Projektinhabers, 2026-12-28, #664 Frage 9): `EXTENSION` „Erweiterung (neue Fläche oder Substanz)“, `ANNUAL_MAINTENANCE` „Jährlich übliche Erhaltungsarbeit“, `LATER_DAMAGE` „Später entstandener Schaden, beim Erwerb nicht angelegt“, `NOT_BUILDING_WORK` „Keine Bauleistung am Gebäude“.
- **`COUNTS_SEVERAL_ACQUISITIONS`** (Grund eines Eintrags unter „Unbestimmt“ und Grund für „vorläufig“; api/taxation.md §58B, Ergänzung vom 2026-12-27, VC-X-138 Teil 2; Entscheidung des Projektinhabers, 2026-12-28, Punkt 2): „Diese Ausgabe soll zur 15 %-Grenze zählen, liegt aber im Dreijahresfenster mehrerer Erwerbe dieses Objekts; DE zählt sie nur einmal und weiß nicht, bei welchem Erwerb, deshalb bleibt die Prüfung offen. Verknüpfen Sie die Ausgabe mit dem Erwerb, zu dem sie gehört; Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.“
- **`ANSCHAFFUNGSNAHE_EXCLUDED`** (Information, an einem Eintrag unter „Nicht gezählt“; api/taxation.md §58B, Ergänzung vom 2026-12-27, VC-X-138 Teil 2; Entscheidung des Projektinhabers, 2026-12-28, Punkt 2): „Diese Ausgabe zählt nach Ihrer Einordnung nicht zur 15 %-Grenze: {Grund}. Die Einordnung können Sie hier ansehen und ändern.“ {Grund} aus den vier Begriffen vom 28.12.
- **Arbeiten über den Übergang** (an einer Quelle mit `PERFORMANCE_STRADDLES_WINDOW` und `edge: "START"`, an der Ablehnung `STRADDLES_START` und an der Eingabe des Teils vor dem Übergang; api/depreciation.md §59F, Ergänzung vom 2026-12-28, VC-X-156; Go des Projektinhabers, 2026-12-28, zur Steuerrecherche H1–H8, Punkt 8): „Leistungsanteile vor und ab Übergang getrennt erfassen. Vorherige Arbeiten gesondert einordnen. Zeitliche Zuordnung allein entscheidet weder über Sofortabzug noch über Aktivierung.“
- **Einordnung des Teils vor dem Übergang** (`beforeTransferCategory`, am Teil `BEFORE_TRANSFER` einer am Übergang geteilten Quelle und an den Gründen `BEFORE_TRANSFER_PART_OPEN` und `BEFORE_TRANSFER_PART_CLASSIFIED`; api/depreciation.md §59F, Ergänzung vom 2026-12-28, VC-X-156; Go des Projektinhabers, 2026-12-29, zu #689 Frage 7): `BUILDING_ACQUISITION_COST` „Anschaffungskosten des Gebäudes“, `ADDITIONAL_PURCHASE_PRICE` „Zusätzlicher Kaufpreis“, `PRODUCTION_COST` „Herstellungskosten“, `ADVANCE_WERBUNGSKOSTEN` „Vorab entstandene Werbungskosten“, ohne Kategorie „Offen“.
- **`DISTRIBUTION_82B_PARTIAL_SALE`** (offener Hinweis des Jahres unter „Stand des Jahres“, mit „Zur Kenntnis nehmen“; api/taxation.md §58C, Ergänzung „§ 82b, an owner reduces their share during a distribution“, VC-X-157; Entscheidung des Projektinhabers, 2026-12-29, Frage 6: „ui-guide-Go für den Flag-Text wie vorgeschlagen“): „{Eigentümer} hat am {Datum} einen Teil seines Anteils verkauft ({vorher} → {nachher}). DE zieht den verkauften Bruchteil des offenen Rests der Verteilung nach § 82b EStDV ({Betrag}) in diesem Jahr ab; die Auslegung ist nicht höchstrichterlich belegt. Nehmen Sie den Hinweis zur Kenntnis, wenn Ihre Kanzlei sie bestätigt hat.“ {Eigentümer} der Name der Person aus `ownerPartyId`, {Datum} `reductionDate`, {vorher} und {nachher} `shareBefore` und `shareAfter` als `n/d`, {Betrag} `foldedAmount`, jeweils wie gesendet; fehlt ein Wert, zeigt das Cockpit den Eintrag wie jede Änderung. Der „Grund“ der Kenntnisnahme ist der Vermerk zur Bestätigung der Kanzlei.

### 6.12 Erwerbe und Eigentum

Ergänzt §6.7 (Eigentum, Erwerb) für den P1-Bereich „Erwerbe“.

**Wie gebaut (entschieden, api-design §27–§28, Ergänzung vom 2026-12-25, VC-X-128; Go des Projektinhabers vom 2026-12-25 auf dem Spec-PR):**

- Liste der Erwerbe mit Objekt, Käufern, Vertrag vom, Übergang, erworbenem Anteil, Kaufpreis und Status; Filter in der Adresse, je Ansicht genau ein Lesen; voreingestellt „Alle“, stornierte Erwerbe darin als „Storniert“ gekennzeichnet. „Erwerb anlegen“ mit Objekt, Kaufpreis, Anteil, Daten, Käufern (nur aktive Personen, „Person anlegen“ daneben) und Verkäufern; Kaufpreis, Anteil, Daten und Beteiligte sind danach fest, ein falscher Entwurf wird storniert und neu angelegt.
- Detail mit den Tabs Überblick, Eigentum, Kosten und Zahlungen, Aufteilung, Verteilung je Eigentümer. Im Überblick „Eigentum ab“ und das Aufteilungsregime so, wie das Backend sie liefert; „Finanziert durch“ verlinkt die Darlehen, die Steuerbestätigung einer Zuordnung bleibt in „Finanzierung“.
- „Übergang erfassen“ nur ohne Datum, mit mindestens einer Quelle. „Bestätigen“ nennt jede Verletzung in Worten, mit Links; „Eigentum an den Übergang angleichen“ nur, wo es greift; jeder Grund, warum es nicht greift oder blockiert ist, in Worten mit den betroffenen Zeilen. „Stornieren“ nur als Entwurf, mit Pflichtgrund.
- Eigentum: „Eigentumswechsel erfassen“ am Tag des Übergangs mit dem Erwerb, die Zeilen der Verkäufer vom Vortag zum Beenden vorgeschlagen, die Anteile der Käufer eingegeben, nie berechnet. Eigentum eines Objekts mit Stichtag in der Adresse und getrennter Historie.
- Kosten und Zahlungen: der Kaufpreis als erste Zeile, dann die Kosten; bezahlt und Zahlungsstand vom Backend. „Zahlung verknüpfen“ wählt eine bestehende Buchung des Objekts; eine korrigierte Buchung zählt nicht und verlinkt ihre Ersatzbuchung. Nie „als bezahlt markieren“.
- Aufteilung: „Neue Aufteilung erfassen“ ersetzt die aktuelle (supersedes), mit Vergleich und Begründung; das Cockpit rechnet keine Summe nach. Hinweise nach § 6f EStG nur als Information, nie in Fehlerfarbe; ersetzte Aufteilungen bleiben lesbar.
- Verteilung je Eigentümer wie geliefert; „Vorläufig“ beschriftet, solange der Erwerb nicht bestätigt ist.
- Befehle wie in Schritt F4 der Finanzierung (Rückfrage, If-Match, 412 behält den Entwurf, Pflichtgrund beim Stornieren, Ungültigsetzen und Lösen). Nie „Löschen“. Keine AfA, keine steuerliche Einordnung der Kosten, keine 15 %-Prüfung in diesem Bereich.

### 6.13 Steuern: Steuerjahressicht, Einordnung, 15 %-Prüfung

Ergänzt §6.11 für den Bereich „Steuern“ (P2, nach den P1-Bereichen; api-design §58C, Ergänzung vom 2026-12-25, VC-X-131). Ohne AfA: die AfA-Oberfläche ist zurückgestellt (Entscheidung des Projektinhabers, 2026-12-24 und 2026-12-25).

**Wie zu bauen (entschieden, api-design §58C, Ergänzung vom 2026-12-25, VC-X-131; Go des Projektinhabers vom 2026-12-26 auf dem Spec-PR):**

- Auswahl von Objekt und Jahr; Sicht je Objekt und je Eigentümer aus einer Route. Jeder Betrag ist ein Feld der Antwort; das Cockpit summiert, rundet und rechnet keine steuerlichen Werte.
- „Vorläufig“, solange offene Punkte stehen, mit ihrer Zahl je Art. Ohne offene Punkte: „Keine offenen Punkte nach den Regeln von DE“ mit dem Satz „Das ist keine steuerliche Prüfung.“ und der Zeile „Nutzung im Jahr laut Ihrer Angabe: {Nutzungen}. DE prüft diese Angabe nicht.“ (T30; {Nutzungen}: je Zeitraum „{T3} vom {von} bis {bis}“, verbunden mit „; “; Beispiel: „Nutzung im Jahr laut Ihrer Angabe: voll vermietet vom 01.01.2027 bis 31.12.2027. DE prüft diese Angabe nicht.“); ohne Zeiträume „Für dieses Jahr gibt es keine Angabe zur Nutzung.“ (T31). Die Zeile ersetzt „Nicht von DE geprüft: verbilligte oder unentgeltliche Überlassung (§ 21 Abs. 2 EStG).“ (Anweisung des Projektinhabers, 2026-12-26, zu #618; ersetzt nach api/taxation.md §58ZA, entschiedene Frage 12, mit dem ui-guide-Go des Projektinhabers vom 2026-12-31 zu #763, VC-X-134). Nie „endgültig“, „geprüft“ oder „bestätigt“ für ein Jahr.
- Keine AfA-Zeilen und kein AfA-Block. Ergebnis und Summe der Werbungskosten nur bei der Grundlage `BEFORE_DEPRECIATION`, mit dem Satz „Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.“ Bei `AFTER_DEPRECIATION` und `PARTIAL_DEPRECIATION` an beiden Stellen kein Betrag, sondern der Satz „Ergebnis und Summe der Werbungskosten enthalten eine vorläufige AfA, die das Cockpit noch nicht zeigt; beide erscheinen erst mit der AfA-Oberfläche.“
- Einordnen mit Rückfrage wie in Schritt F4 der Finanzierung (If-Match, Idempotency-Key, 412 behält den Entwurf); „Vom Steuerberater bestätigt“ nur als Erfassung „laut Eingabe“.
- Hinweise: ein Satz, was DE festgestellt hat, ein Satz, was der Nutzer in DE tun kann; Fragen zum Einzelfall gehen an die Kanzlei.
- **`LOAN_BORROWER_NOT_OWNER`** (offener Punkt am Zinsposten eines Darlehens, api/taxation.md §58D, Ergänzung vom 2026-12-27, Regel 6, VC-X-146; Bezeichnung „Darlehensnehmer ohne Eigentum am Objekt“; Go des Projektinhabers, 2026-12-27, Abend, Frage 4 zu #648): „Ein Darlehensnehmer dieses Darlehens ist am maßgeblichen Tag nicht Eigentümer des Objekts; DE rechnet ihm keine Zinsen zu. Prüfen Sie die Darlehensnehmer des Darlehens und die Eigentumsanteile; wer die Zinsen tatsächlich trägt, klären Sie mit Ihrer Kanzlei.“
- Die Steuerbestätigung einer Darlehenszuordnung bleibt in „Finanzierung“.

**Nutzung im Jahr (VC-X-134, api/taxation.md §58ZA; ui-guide-Go des Projektinhabers, 2026-12-31, zu #763: „Texte T1–T84 wörtlich wie vorgeschlagen“; T23a nach Frage 11, Entscheidung des Projektinhabers, 2026-12-31; T27 hat das Go und wird mit Code-PR 3 gebaut):**

Werte in geschweiften Klammern kommen aus der Antwort und werden nie im Browser berechnet (§5.2); Beträge in Beispielen sind erfunden. Die Nummern (T1 …) sind die der Spezifikation.

- **T1** (Einleitung des Abschnitts „Nutzung im Jahr“): „Hier geben Sie an, wie das Objekt in diesem Jahr genutzt wurde. Die Angabe gilt für das ganze Objekt und alle Eigentümer; DE leitet sie nicht aus Mieten, Verträgen oder MRE ab.“
- **T2** (`statementId: null`): „Für {Jahr} gibt es noch keine Angabe zur Nutzung.“
- **T3** (`use`): `FULL_RENT` „voll vermietet“, `REDUCED_RENT` „verbilligt vermietet“, `OWN_USE_OR_FREE` „selbstgenutzt / unentgeltlich überlassen“, `VACANT` „leer stehend“.
- **T4** (`localRentBasis`): `MIETSPIEGEL` „Mietspiegel“, `MIETDATENBANK` „Mietdatenbank“, `GUTACHTEN` „Gutachten“, `VERGLEICHSWOHNUNGEN` „Vergleichswohnungen“.
- **T5** (`band`, angezeigt als „Bereich: …“): `BELOW_HALF` „unter 50 %“, `FORECAST_DECIDES` „50 % bis unter 66 %“, `FROM_66` „ab 66 %“.
- **T6** (`tier`, angezeigt als „Stufe laut Regel von DE: …“): `FULL` „voll“, `PARTIAL` „anteilig“.
- **T7** (`band`/`tier` `null`): „keine Stufe: für dieses Jahr hat DE keine Regel zur verbilligten Vermietung“
- **T8** (`forecast`): „Totalüberschussprognose (Ihre Angabe): positiv“ / „… negativ“ / „… keine Angabe“
- **T9** (ein Zeitraum, den `USE_REDUCTION_NOT_APPLIED` nennt): „Anteil laut Regel von DE: {share} – nicht angewendet“
- **T10** (unter den Zeiträumen, mit `USE_REDUCTION_NOT_APPLIED`): „DE kürzt die Werbungskosten, auch AfA und Schuldzinsen, nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat. Bis dahin stehen sie ungekürzt in der Sicht, und das Jahr bleibt vorläufig.“
- **T11** (`ruleVersion: null`): „Für dieses Jahr hat DE keine Regel zur verbilligten Vermietung; klären Sie die Behandlung mit Ihrer Kanzlei.“
- **T12** (ein Lauf von `uncovered`): „Ohne Angabe: {von} bis {bis} ({Tage} Tage) – zu prüfen“
- **T13** (unter den Läufen ohne Angabe): „Für diese Tage stehen die Werbungskosten ungekürzt in der Sicht. Das Jahr bleibt vorläufig, bis Sie die Nutzung für jeden Tag mit Eigentum angeben.“
- **T20** (`USE_STATUS_MISSING`, Bezeichnung, auch unter „Vorläufig“): „Nutzung im Jahr: zu prüfen“
- **T21** (`USE_STATUS_MISSING`, Satz): mit Läufen „Für {Zeiträume} fehlt die Angabe, wie das Objekt genutzt wurde; die Werbungskosten dieser Tage stehen ungekürzt in der Sicht, und das Jahr bleibt vorläufig. Geben Sie unter „Nutzung im Jahr“ an, ob das Objekt voll vermietet, verbilligt vermietet, selbstgenutzt oder unentgeltlich überlassen war oder leer stand.“ Ohne Läufe (`uncovered: []`): „Für dieses Jahr gibt es keine Angabe zur Nutzung; das Jahr bleibt vorläufig. Geben Sie die Nutzung unter „Nutzung im Jahr“ an.“ {Zeiträume}: „{von} bis {bis}“ je Eintrag, verbunden mit „, “.
- **T22** (`USE_REDUCTION_NOT_APPLIED`, Bezeichnung, auch unter „Vorläufig“): „Kürzung nach § 21 Abs. 2 EStG nicht angewendet“
- **T23** (`USE_REDUCTION_NOT_APPLIED`, Satz): „Nach Ihrer Angabe zur Nutzung liegt der Anteil laut Regel von DE für {Zeiträume} unter 1. DE kürzt die Werbungskosten, auch AfA und Schuldzinsen, nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat; bis dahin stehen sie ungekürzt in der Sicht, und das Jahr bleibt vorläufig. Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.“ Mit `use.ruleVersion: null` stattdessen, wenn jeder Zeitraum in `details.periods` `REDUCED_RENT` ist: „Für dieses Jahr hat DE keine Regel zur verbilligten Vermietung; DE kürzt nichts, und das Jahr bleibt vorläufig. Klären Sie die Behandlung mit Ihrer Kanzlei.“
- **T23a** (`USE_REDUCTION_NOT_APPLIED`, Satz mit `use.ruleVersion: null`, wenn nicht jeder Zeitraum in `details.periods` `REDUCED_RENT` ist; welcher Satz gilt, liest das Cockpit aus `details.periods[].use`): „Für dieses Jahr hat DE keine Regel nach § 21 Abs. 2 EStG; DE kürzt die Werbungskosten nicht, auch nicht für die Zeiträume, in denen das Objekt nach Ihrer Angabe selbstgenutzt oder unentgeltlich überlassen war, und das Jahr bleibt vorläufig. Klären Sie die Behandlung mit Ihrer Kanzlei.“
- **T24** (`USE_REDUCED_RENT`, Bezeichnung): „Verbilligte Vermietung“
- **T25** (`USE_REDUCED_RENT`, Satz): „Für {Zeiträume} ist das Objekt nach Ihrer Angabe verbilligt vermietet; Verhältnis und Stufe stehen unter „Nutzung im Jahr“. DE kürzt die Werbungskosten nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat.“ Hat ein genannter Zeitraum den Bereich `FORECAST_DECIDES` und `forecast: null`, dazu: „Im Bereich von 50 % bis unter 66 % gilt nach der Regel von DE die Stufe „voll“ nur mit Ihrer Angabe einer positiven Totalüberschussprognose mit Beleg, sonst „anteilig“; DE rechnet die Prognose nicht.“ (der Bereich aus dem Zeitraum des Abschnitts, nach den Daten zugeordnet)
- **T26** (`USE_VACANT`, Bezeichnung und Satz): „Leerstand“: „Für {Zeiträume} stand das Objekt nach Ihrer Angabe leer; DE zieht die Werbungskosten dieser Tage ab. Das setzt voraus, dass Sie das Objekt vermieten wollten; das prüft DE nicht. Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.“
- **T30, T31** (`review.final: true`): siehe die Zeile zu „Vorläufig“ oben.
- **T40** (Art der Änderung `USE_STATEMENT_CREATED`): „Angabe zur Nutzung erfasst“
- **T41** (Art der Änderung `USE_STATEMENT_VOIDED`): „Angabe zur Nutzung ungültig gesetzt“
- **T50** (Sicht je Eigentümer): „Die Nutzung gilt für das ganze Objekt. Angeben und ungültig setzen können Sie sie in der Sicht des Objekts.“
- **T51** (Knöpfe und Überschriften): „Nutzung angeben“, „Angaben anzeigen“, „Frühere Angaben“, „Ungültig seit {Datum}: {Grund}“, „Zeitraum {n}“, „von“, „bis“, „Nutzung“, „Zeitraum hinzufügen“, „Zeitraum entfernen“, „Notiz (optional)“, „Weiter“, „Abbrechen“, „Neu angeben“
- **T52** (eine `VALID`-Angabe): „Nicht änderbar: Angabe ungültig setzen und neu angeben.“
- **T53** (die Eingaben bei `REDUCED_RENT`): „Vereinbarte Warmmiete je Monat (Kaltmiete und Betriebskosten, die der Mieter zahlt)“, „Beleg zur vereinbarten Miete (eine Angabe je Zeile, z. B. der Mietvertrag)“, „Ortsübliche Warmmiete je Monat (Kaltmiete und umlagefähige Betriebskosten)“, „Grundlage der ortsüblichen Miete“, „Beleg zur ortsüblichen Miete (eine Angabe je Zeile: Quelle, Stand, Vergleichswohnungen)“, „Totalüberschussprognose (Ihre Angabe)“ mit „keine Angabe“, „positiv“, „negativ“, „Beleg zur Prognose (eine Angabe je Zeile, z. B. die Berechnung und wer sie erstellt hat)“
- **T54** (die eigenen Probleme des Formulars): „Zeitraum {n}: bitte die Nutzung wählen.“, „Zeitraum {n}: bitte „von“ und „bis“ angeben.“, „Zeitraum {n}: Betrag im Format 1.234,56 angeben.“, „Zeitraum {n}: bitte die Grundlage der ortsüblichen Miete wählen.“, „Zeitraum {n}: mindestens ein Beleg je Miete.“, „Zeitraum {n}: zur Prognose gehört ein Beleg.“, „Beleg: höchstens 10 Angaben mit je höchstens 500 Zeichen.“, „Höchstens 12 Zeiträume.“
- **T55** (unter den Zeiträumen des Formulars): „Die Angabe gilt für das ganze Objekt. Nutzt nur ein Eigentümer das Objekt oder nur einen Teil davon, kann DE das nicht abbilden: Geben Sie die Nutzung an, die für das Objekt gilt, und klären Sie den Fall mit Ihrer Kanzlei.“
- **T60** (bei den Eingaben von `REDUCED_RENT`): „DE rechnet aus den beiden Warmmieten das Verhältnis und die Stufe; die Totalüberschussprognose rechnet DE nicht. DE kürzt die Werbungskosten nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat; bis dahin stehen sie ungekürzt in der Sicht, und das Jahr bleibt vorläufig, solange der Anteil unter 1 liegt.“
- **T61** (Rückfrage, Titel): „Nutzung für {Jahr} angeben?“
- **T62** (Rückfrage, Satz): „Die Angabe ist danach fest. Stimmt sie nicht, setzen Sie sie ungültig und geben die Nutzung neu an; die ungültige Angabe bleibt sichtbar.“
- **T63** (Rückfrage, Knöpfe): „Ja, Nutzung angeben“, beim Senden „Wird gespeichert …“

Ablehnungen nach dem Muster dieses Abschnitts (§7.4 bleibt):

- **T70** (`409`, `reason: USE_STATEMENT_EXISTS`): „Nutzung nicht angegeben. Für dieses Jahr gibt es inzwischen eine Angabe zur Nutzung. Die Sicht wurde neu geladen; Ihre Angaben sind erhalten. Wollen Sie die Angabe ersetzen, setzen Sie sie zuerst ungültig.“
- **T71** (`422 PERIOD_OUTSIDE_YEAR`): „Zeitraum {n} liegt nicht ganz im Jahr {Jahr}.“
- **T72** (`422 PERIOD_ORDER`): „Zeitraum {n}: „bis“ liegt vor „von“, oder der Zeitraum beginnt vor dem vorigen. Bitte die Zeiträume nach Datum ordnen.“
- **T73** (`422 PERIODS_OVERLAP`): „Zeitraum {n} überschneidet sich mit dem vorigen.“
- **T74** (`422 REDUCED_RENT_INPUT_MISSING`): „Zeitraum {n} (verbilligt vermietet): es fehlen {Felder}.“
- **T75** (`422 REDUCED_RENT_INPUT_NOT_ALLOWED`): „Zeitraum {n}: Mieten, Grundlage, Belege und Prognose gibt es nur bei „verbilligt vermietet“.“
- **T76** (`422 RENT_NOT_POSITIVE`): „Zeitraum {n}: {Felder} muss über 0,00 € liegen.“
- **T77** (`{Felder}`, verbunden mit „, “): `agreedRent` „vereinbarte Warmmiete“, `agreedRentEvidence` „Beleg zur vereinbarten Miete“, `localRent` „ortsübliche Warmmiete“, `localRentBasis` „Grundlage der ortsüblichen Miete“, `localRentEvidence` „Beleg zur ortsüblichen Miete“, `forecast` „Totalüberschussprognose“, `forecastEvidence` „Beleg zur Prognose“
- **T78** (ein `422`-Code ohne Text): „Nutzung nicht angegeben. Der Server hat die Angaben abgelehnt ({Code}).“
- **T80** (Ungültig setzen, Grund): „Grund (Pflicht)“
- **T81** (Ungültig setzen, Titel der Rückfrage): „Angabe zur Nutzung ungültig setzen?“
- **T82** (Ungültig setzen, Satz der Rückfrage): „Das Jahr hat danach keine Angabe zur Nutzung und bleibt vorläufig, bis Sie eine neue angeben. Die ungültige Angabe bleibt mit Ihrem Grund sichtbar.“
- **T83** (Ungültig setzen, Knöpfe): „Ungültig setzen“, „Ja, ungültig setzen“, beim Senden „Wird ungültig gesetzt …“
- **T84** (Ungültig setzen, `412`): „Die Angabe zur Nutzung wurde inzwischen geändert.“, dann das bestehende „Es wurde nichts gesendet; die Sicht wurde neu geladen, Ihre Angaben sind erhalten. Bitte prüfen und erneut senden.“
- **Weitere Zeilen** (ui-guide-Go des Projektinhabers, 2027-01-01, zu #767; Zeile 1 mit geändertem Wortlaut):
  - (Formular, Ausgang unklar) „Ob die Angabe angekommen ist, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; die Angabe entsteht dadurch nicht doppelt.“
  - (Laden der Angaben) „Angaben werden geladen …“
  - (Ungültig setzen, Rückfrage, unter T82) die Zeile „Grund: „{Grund}““
  - (Bildschirmleser, Problemliste des Formulars) „Probleme der Angabe“

### 6.14 Personen (VC-X-167, api-design §19.2)

**Wie gebaut (entschieden, Entscheidung des Projektinhabers, 2027-01-01, zu #770; Code unter Vollmacht):**

- Menüpunkt „Personen“ direkt nach „Finanzierung“. Liste unter `…/personen` mit Name, „Art“ und „Verwendung“; Filter Name, Art und Status in der Adresse, voreingestellt aktive Personen. Eine inaktive Person trägt „ungültig“. Ein Lesen je Ansicht; die Verwendung kommt vom Backend (`uses`), das Cockpit zählt nichts.
- „Verwendung“ nennt die vier Rollen in fester Reihenfolge, sonst „—“. Im Detail steht für eine Person, die nur an anderer Stelle verwendet wird (z. B. als Berater oder Käufer), „an anderer Stelle verwendet“.
- „Person anlegen“ unter `…/personen/neu` mit dem Formular aus „Darlehen anlegen“ (Art und Name, Rückfrage), danach das Detail der neuen Person. „Person anlegen“ im Darlehensdialog bleibt; der Eintrag im Menü „Neu“ wechselt mit VC-X-166.
- „Umbenennen“ im Detail: Name und die Namensfelder der Art (Vorname und Nachname oder Firmenname), auch für eine inaktive Person; gesendet werden nur geänderte Felder, mit Rückfrage „vorher → nachher“ und `If-Match`; ein `412` behält den Entwurf.
- „Ungültig setzen“ nur für eine aktive Person, die nirgends verwendet wird, mit Pflichtgrund und Rückfrage. Nie „Löschen“.
- Keine Mieter aus MRE auf dieser Seite; Kontaktangaben und MRE-Referenzen zeigt die Seite nicht.

**Texte (Go des Projektinhabers, 2027-01-01, zu #770, Frage 6):**

- „Art“, „Verwendung“
- „Darlehensgeber“, „Darlehensnehmer“, „Verwalter“, „Eigentümer“ (die Rollen `LENDER`, `BORROWER`, `WEG_ADMINISTRATOR`, `OWNER`, in dieser Reihenfolge)
- „ungültig“ (Kennzeichen einer inaktiven Person)
- „an anderer Stelle verwendet“ (Detail, keine der vier Rollen, aber verwendet)
- „Ungültig setzen“, „Umbenennen“, „Person anlegen“
- „Mieter aus MRE erscheinen hier nicht; sie werden in MRE gepflegt.“ (Liste und „Person anlegen“)
- (`409 PARTY_IN_USE`) „Nicht ungültig gesetzt: die Person wird noch verwendet. Die Sicht wurde neu geladen.“

**Weitere Zeilen (Go des Projektinhabers, 2027-01-01; nach den Mustern dieser Anleitung):**

- (Übersicht) „Personen und Organisationen mit Verwendung: anlegen, umbenennen, ungültig setzen“
- (Filter) „Name“, „Art“ mit „Alle“, „Person“, „Organisation“; „Status“ mit „Aktiv“, „ungültig“, „Alle, auch ungültige“; „Filter anwenden“, „Filter zurücksetzen“
- (Liste) „Personen werden geladen …“, „In diesem Bestand gibt es noch keine Person.“, „Keine Person passt zu diesen Filtern.“, der Link „Person {Name} öffnen“
- (Anlegen ohne Rolle) Überschrift „Person anlegen“, Hinweis „Nur Art und Name.“, Rückfrage „Die Person wird als „Aktiv“ angelegt. Die Art lässt sich danach nicht ändern.“
- (Detail) „Person wird geladen …“, „Zu den Personen“, „Diese Person gibt es in diesem Bestand nicht.“
- (Umbenennen) „Name“, „Vorname“, „Nachname“, „Firmenname“; „Weiter“, „Abbrechen“; Rückfrage „Person jetzt umbenennen?“ mit je Feld „{Feld}: {vorher} → {nachher}“ („keine Angabe“ für ein leeres Feld), „Ja, umbenennen“, beim Senden „Wird umbenannt …“; „Nichts geändert.“; Ablehnung „Nicht umbenannt“; Prüfungen „Bitte den Namen angeben.“ und „Höchstens 200 Zeichen.“
- (Ungültig setzen) Rückfrage „Person ungültig setzen?“ mit „Die Person wird nicht gelöscht; sie bleibt als „ungültig“ erhalten.“, „Grund“, „Ja, ungültig setzen“, beim Senden „Wird ungültig gesetzt …“; Ablehnung „Nicht ungültig gesetzt“

## 7. Client-Architektur und Authentifizierung

### 7.1 Framework und Module

**Entscheidung (30.10.2026):** Die Oberfläche ist eine eigene Anwendung im Monorepo unter `webapps/cockpit`, kein Eingriff in die MRE-Landlord-App (Verfassung: MRE nur ändern, wo nötig; ADR-036 Upgrade-Fähigkeit). Der Stack folgt dem gepinnten MRE-Landlord-Frontend, damit niemand zwei Welten lernt: React 18, TypeScript, Tailwind, TanStack Query für Cache und Invalidierung. Gebaut wird mit Vite statt Next.js, weil hinter einem Login kein Server-Rendering nötig ist. Die DTO-Typen kommen aus den Zod-Schemata des Backends über ein gemeinsames Workspace-Paket, damit nicht zwei Wahrheiten über die API entstehen. Konkrete Versionen vor Implementierung am gepinnten Upstream prüfen; keine zusätzliche Designbibliothek. Maßgeblich festgehalten ist die Entscheidung in docs/architecture/technology.md §7.1.

Schichten: Komponenten → View-/Form-Modelle → typisierter API-Client → DE-API. Keine Imports aus PostgreSQL-Adaptern oder DE-Anwendungsservices in Browsercode. Backend-Regeln nicht als kopierte zweite Domainbibliothek im UI fortschreiben.

API-Client zentral für Base-URL, Realm, Token, Fehler, Versionen und Anfragenabbruch. Keine direkte MRE-Vertragslogik in jeder React-Komponente.

### 7.2 Sitzung und Realm

Jeder DE-Fachrequest:
- Authorization: Bearer <MRE-Landlord-Access-Token>
- organizationid: <mreRealmId>

Der dokumentierte MRE-Access-Token ist nur etwa 30 Sekunden gültig. Vor dem UI-Start müssen Wiederverwendung der MRE-Sitzung, Token-Erneuerung und Realm-Auswahl praktisch gegen die gepinnte Installation geprüft werden. Kein separater DE-Passwortspeicher; kein ACCESS_TOKEN_SECRET im Browser.

Am Referenzstand hat nur administrator DE-Zugriff. renter und unbekannte Rollen haben ihn nicht. Keine Eigentümer-/Steuerberaterrollen allein aus der visionären Spezifikation als verfügbare Berechtigung implementieren.

**Entscheidung (30.10.2026):** gemeinsame Origin hinter einem Reverse-Proxy, kein CORS. Der verbindliche Sitzungsvertrag für Clients (Anmeldung und Refresh über den MRE-Authenticator, Proxy-Schnitt, Realm-Auswahl, Bedeutung von 401/403/503, was DE nie tut) steht in docs/architecture/mre-integration.md **§47.2**; dieser Leitfaden wiederholt ihn nicht. Die Token-Prüfung im Backend ist pro Token und Realm höchstens 30 s gecacht (§47.1, #163).

Kein Refresh-Token in URLs oder Logs. Persistenz und Cookies nur gemäß geprüfter MRE-Sitzungsintegration; keine spontane Langzeitablage von Tokens in localStorage.

**Erneuerung im Hintergrund (#366; Entscheidung des Projektinhabers, 2026-11-16):** Das Refresh-Token von MRE lebt im Produktivmodus 600 s. Das Cockpit erneuert die Sitzung über denselben Refresh wie bei Bedarf (§47.2, ein Refresh zur Zeit), alle 240 s nach der letzten Erneuerung (zwei Fünftel der 600 s: ein Versuch ohne Antwort wird nach weiteren 240 s wiederholt, noch vor Ablauf), aber nur solange der Tab sichtbar ist **und** die letzte Eingabe höchstens 30 Minuten zurückliegt. Als Eingabe zählen Taste, Zeiger-Druck, Klick, geänderte Felder und Mausrad, nicht Mausbewegung und Scrollen. Ein verborgener Tab erneuert nicht; wird er innerhalb der 30 Minuten wieder sichtbar, wird eine fällige Erneuerung sofort nachgeholt. Ohne Eingabe läuft die Sitzung aus wie zuvor; ein `403` des Refresh führt wie bisher zur Anmeldeseite mit derselben URL, ohne erneuten Versuch. Ein ungespeicherter Entwurf (Aufteilung, Korrektur, jedes Formular) lebt nur im Speicher der Seite. Vor dem Verlassen der Seite fragt das Cockpit nach (mre-integration.md §47.3); läuft die Sitzung ab, liegt die Anmeldung über der Seite, und nach der Anmeldung mit demselben Konto ist der Entwurf noch da. Meldet sich ein anderes Konto an, wird die Seite verworfen. Die Erneuerung im Hintergrund vermeidet den Ablauf, solange gearbeitet wird; läuft die Sitzung dennoch ab, bleibt der Entwurf nach mre-integration.md §47.3 erhalten (Tests in `webapps/cockpit/src/durchstich/durchstich-sitzung-erneuerung.test.tsx`; Folgesatz geändert nach der Entscheidung des Projektinhabers vom 2026-12-27, Abend, Punkt 5.2).

### 7.3 Cache, Konflikte und Wiederholungen

Cache-Key beginnt mit Realm und authentifizierter Sitzung, danach Ressource/Filter/Stichtag. Bei Realm-Wechsel laufende Requests abbrechen, Cache und Auswahllisten leeren; späte Antworten des alten Kontexts nicht anzeigen.

Mutationen erst nach bestätigter Serverantwort fachlich grün markieren. Optimistische Finanzzustände und Offline-Schreibwarteschlangen für den ersten Release vermeiden.

Wo unterstützt, bei Änderungen immer den gelesenen starken ETag senden, z.B. If-Match: "3". Fehlt ein ETag-Header, aber version ist im DTO vorhanden, den Vertrag je Route beachten.

Bei 412:
1. Eingaben als lokalen Entwurf erhalten.
2. Aktuellen Datensatz neu lesen.
3. Unterschiede zeigen.
4. Nutzer erneut entscheiden lassen.

Nicht bloß mit details.currentVersion automatisch wiederholen. No-op kann trotz veraltetem ETag erfolgreich sein; den konkreten Serverausgang akzeptieren.

Für unterstützte Create-/Correct-/Reverse-Befehle stabilen Idempotency-Key je **fachlicher Benutzerabsicht** erzeugen. Derselbe Request nach Timeout nutzt denselben Schlüssel. Geänderter Payload oder bewusste neue Buchung ist eine neue Absicht. Nicht jeder Klick und jeder Netzwerk-Retry bekommt einen neuen Schlüssel.

Replay kann einen historischen Snapshot zurückgeben. Danach bei vorhandenem Read aktuelle Daten neu laden; nicht den historischen Stand ungeprüft in einen frischeren Cache schreiben. Der Server behält Schlüssel zurzeit unbegrenzt.

Nicht alle Mutationen unterstützen denselben Mechanismus: Import nutzt seine Zeilen-/Dateiidentität; Write-back hat eigene Claim-/Markerlogik. Header nicht als Garantie an jeden Endpunkt kleben.

Nach Mutation gezielt invalidieren: Buchung und Listen, zugehörige Mietabdeckung, Darlehenssaldo/-zahlungen, Kautionsfiguren und WEG-Vergleiche, soweit betroffen. Client-seitige referenzübergreifende Zahlen nicht mit alten Werten mischen.

### 7.4 Fehler und Ladezustände

| Ergebnis | UI-Verhalten |
|---|---|
| Lädt | Skeleton/Busy-Status, Formzustand erhalten, keine Nullwerte als Platzhalter |
| Leer | Unterschied zwischen keine Daten, keine Filtertreffer und keine verfügbaren Vorschläge |
| 400 / 422 | error.details.fields an konkrete Eingaben binden; zusätzliche fachliche reasons/flags beachten |
| 401 | Sitzung kontrolliert erneuern; automatische Wiederholung nur mit geklärter Request-/Retry-Semantik |
| 403 | Zugriff verweigert; nicht automatisch in anderen Realm ausweichen |
| 404 | Nicht gefunden oder nicht zugänglich; keine Existenz in anderem Bestand verraten |
| 409 | Fachkonflikt aus code und details.reason erklären; passende Ressource verlinken |
| 412 | Versionskonflikt mit Vergleich statt blindem Retry |
| 413 | Dateigröße erklären; Datei nicht nachträglich automatisch zerteilen und importieren |
| 503 / Timeout | Zustand unklar bzw. Dienst nicht verfügbar; kein Erfolg vortäuschen; Retry-After beachten |
| Unbekannter Code/Enum | Sichere allgemeine Anzeige mit Code; keine gefährliche Aktion freischalten |
| Seitenwechsel mit offenem Entwurf | Rückfrage „Entwurf verwerfen?“: „Auf dieser Seite sind Eingaben nicht gespeichert. Sie gehen verloren, wenn Sie die Seite verlassen.“, Knöpfe „Weiter bearbeiten“ (Vorgabe) und „Verwerfen“ (mre-integration.md §47.3) |

Fehlerenvelope tatsächlich: { error: { code, message, details? } }. Ein traceId wird nicht allgemein garantiert. Auf details.reason achten: viele fachliche Fehler kommen unter code=CONFLICT mit genauerer Ursache.

Backend-Flags vollständig darstellen; bekannte Codes übersetzen, unbekannte nicht verschlucken. Warnung, Referenz auf fehlende Daten und harter Fehler brauchen verschiedene Komponenten.

### 7.5 Leere Liste nennt den nächsten Schritt (VC-X-168)

Grundlage: Entscheidung des Projektinhabers, 2027-01-01, Punkt 3 (im Wortlaut in §3.4): „Jede leere Liste nennt, was fehlt, und bietet das Anlegen direkt an, zum Beispiel „Noch keine WEG. WEG anlegen“, „Noch kein Darlehen. Darlehen anlegen“, entsprechend für Kautionen, Erwerbe, Wirtschaftspläne; Listen aus MRE (Mieter) nennen MRE.“

Regel: Eine Liste, die ohne Filter leer ist, sagt „Noch kein(e) ‹Ding›.“ und bietet darunter die Anlegeaktion ihres Bereichs an („‹Ding› anlegen“ als Link oder, wo das Anlegen auf der Seite geschieht, der vorhandene Knopf). Eine Liste aus MRE sagt „Noch kein ‹Ding›. ‹Dinge› pflegen Sie in MRE.“ und bietet kein Anlegen an. Die Unterscheidung aus §7.4 bleibt: Ein leeres Ergebnis wegen eines Filters oder einer Suche behält seinen Text („… passt zu diesen Filtern.“) und wird nicht zur Aufforderung zum Anlegen. Ist das Anlegen gerade nicht möglich (Kautionen, solange MRE nicht lesbar ist), steht nur der Satz da.

| Liste | leer ohne Filter | Anlegen |
|---|---|---|
| Finanzierung, Darlehen | „Noch kein Darlehen.“ | Link „Darlehen anlegen“ |
| Kautionen | „Noch keine Kaution.“ | Link „Kaution anlegen“ |
| WEG | „Noch keine WEG.“ | Link „WEG anlegen“ |
| Erwerbe | „Noch kein Erwerb.“ | Link „Erwerb anlegen“ |
| WEG, Reiter „Wirtschaftsplan“ | „Noch kein Wirtschaftsplan für diese Mitgliedschaft.“ | der vorhandene Knopf „Wirtschaftsplan erfassen“ darunter |
| Mieter (aus MRE) | „Noch kein Mieter. Mieter pflegen Sie in MRE.“ | — |
| Objekte (aus MRE) | „Noch kein Objekt. Objekte pflegen Sie in MRE.“ | — |

**Texte entschieden (Entscheidung des Projektinhabers, 2027-01-01):** Wörtlich aus der Entscheidung sind „Noch keine WEG.“ mit „WEG anlegen“ und „Noch kein Darlehen.“ mit „Darlehen anlegen“; „Noch keine Kaution.“ und „Noch kein Erwerb.“ folgen dem Muster („entsprechend“), „Noch keine Kaution.“: Go. „Noch kein Wirtschaftsplan für diese Mitgliedschaft.“ mit dem vorhandenen Knopf „Wirtschaftsplan erfassen“: Go. „Noch kein Mieter. Mieter pflegen Sie in MRE.“ und „Noch kein Objekt. Objekte pflegen Sie in MRE.“: Go. Die unten genannten unveränderten Listen: einverstanden.

Nicht geändert, weil der Text schon nennt, was fehlt, und das Anlegen in derselben Ansicht direkt darunter steht: die Mitgliedschaften, Jahresabrechnungen und Sonderumlagen einer WEG, Konditionen und Bankbestätigungen eines Darlehens, die Importe (Formular darüber), der Abgleich („Vorschläge ermitteln“ auf der Seite) und „Objekte verknüpfen“ (nennt MicroRealEstate). Die Buchungen haben im Cockpit kein Anlegen; ihr Leertext nennt Bankimport und manuelle Erfassung.

## 8. Beispielintegration eines vorhandenen Ablaufs

Die folgenden relativen Pfade enthalten /api/v1. UUIDs sind Platzhalter, keine kopierfertigen realen IDs. Status, Felder und Header der konkreten Antwort verwenden.

~~~http
GET /api/v1/transactions?page=1&pageSize=50&reviewable=true
Authorization: Bearer <token>
organizationid: <realm>
~~~

Detail abrufen; nicht von der Listenzeile auf vollständige Splits schließen.

~~~http
GET /api/v1/transactions/<transactionId>
Authorization: Bearer <token>
organizationid: <realm>
~~~

Angenommen, Antwort hat ETag: "3", Betrag 850.00 EUR, unbestätigter Eingang:

~~~http
PUT /api/v1/transactions/<transactionId>/splits
Authorization: Bearer <token>
organizationid: <realm>
If-Match: "3"
Content-Type: application/json

{
  "splits": [
    {
      "amount": { "amount": "700.00", "currency": "EUR" },
      "financialCategoryCode": "RENT_BASE",
      "propertyReferenceId": "<DE-Objekt-UUID>"
    },
    {
      "amount": { "amount": "150.00", "currency": "EUR" },
      "financialCategoryCode": "RENT_OPERATING_COST_ADVANCE",
      "propertyReferenceId": "<DE-Objekt-UUID>"
    }
  ]
}
~~~

Danach den **neu zurückgegebenen** ETag verwenden. Split-IDs, Positionen oder Status nicht aus der Detailantwort zurück in dieses Input-Schema kopieren.

~~~http
POST /api/v1/transactions/<transactionId>/confirm
Authorization: Bearer <token>
organizationid: <realm>
If-Match: "<version-aus-der-Split-Antwort>"
~~~

Für Korrekturen bestätigter Daten:

~~~json
{
  "reason": "Falsche Kategorie bei der Prüfung festgestellt",
  "replacement": {
    "description": "Korrigierter Verwendungszweck"
  }
}
~~~

Dieses Objekt an POST /transactions/{id}/correct mit unterstütztem If-Match und Idempotency-Key senden. Antwort enthält original, reversal und replacement; kein einzelner Datensatz. Bei bestehendem bestätigtem Mietabgleich kann die Korrektur abgewiesen werden; zuerst den vorgesehenen Release-/Removal-Ablauf erklären.

## 9. Bezüge zu den vorhandenen HTML-Entwürfen

| Entwurfselement | Für Produktionsbeginn ändern |
|---|---|
| Übersicht mit Portfolio-Ein-/Ausgängen | Weglassen, bis vollständige Aggregation definiert ist |
| Liste „Deine Objekte“ | Gebaut als Bereich „Objekte“ (api-design §37.10): Liste aus der Objektliste von MRE, „im Cockpit verknüpft“ aus den Objektreferenzen von DE |
| Live-Suche in allen Buchungen | Nur implementierte Filter; lokale Suche ausdrücklich auf aktuelle Seite beschränken |
| CSV-Vorschau mit Duplikaten vor Import | Zu Importergebnis **nach** POST umbauen |
| Datei-Upload im Prototyp | Echten multipart-Import nur nach bewusster Bestätigung aktivieren |
| Klick „bestätigen“ mit Toast | Echte Anfrage, Status/Version neu lesen, Fachfehler behandeln |
| Vollständige Änderungsverlauf-Akkordeons | Nur verfügbare Zeitstempel/Korrekturbezüge; kein erfundener Audit-Verlauf |
| Objektfoto, Zimmerzahl, Status | Nur mit geprüftem MRE-Datenweg |
| Restschuld-Kurve „Ist“ | Ohne historische Quelle nicht zeichnen |
| Bankbestätigung als PDF-Link | Als Datum/Betrag/Quelle darstellen; Upload ist nicht vorhanden |
| Zusätzliche Fachmodule | Kautionen, WEG und die Steuerjahressicht können aufgenommen werden; AfA erst nach Entscheidung des Projektinhabers (Routen vorhanden, Erfassen ausgeschaltet) |

Die Mockups sind keine pixelgenaue Pflicht. Fachlich korrekte, einfache Abläufe haben Vorrang.

## 10. Umsetzungsreihenfolge

### Sprint-Vorbereitung: Integrations-Gate

- Gepinnten Backend-Stand festhalten und Routeninventar prüfen.
- MRE-Login, Refresh, Realm-Auswahl und zulässige Deploy-Origin demonstrieren.
- Herkunft der Konto- und DE-Objekt-Auswahl schriftlich klären.
- Falls diese nicht verfügbar ist: explizite additive Backend-Aufgabe oder beschränkter Pilot mit bekanntem Kontext. IDs per Hand sind allenfalls ein Entwicklerwerkzeug, keine freigegebene Endnutzerlösung.
- Import ohne dry-run akzeptieren oder zusätzliche Vorschau separat planen.
- Keine fachlichen Endpunkte verändern, nur um einen Screenshot zu imitieren.

### Erster nutzbarer Durchstich

1. AppShell und Sitzung.
2. Buchungsliste/Detail mit vorhandenen Filtern.
3. Split-Editor mit exakter Summe und If-Match.
4. Bestätigung und Korrektur.
5. Echte CSV-Datei importieren und einen Klärfall lösen.
6. Mietvorschlag prüfen, bestätigen und getrennt an MRE übertragen.
7. Fehler- und Konfliktfälle im selben Durchstich demonstrieren.

### Danach

Darlehen und Erwerb → Kautionen → WEG. Arbeitsübersicht erst mit belastbaren Datenquellen ausbauen. Die Steuerjahressicht (Phase 7) als letztes Modul nach WEG; der AfA-Block erst nach Entscheidung des Projektinhabers (Phase 8 implementiert, Erfassen ausgeschaltet). Ein Spezifikations-PR ist kein Go-live-Signal, nur eine Zeile im Routeninventar ist eines.

## 11. Abnahmekriterien für die Programmierer

**Entscheidung (30.10.2026):** Die Kriterien sind in Pflicht für Version 1 und Später geteilt. Später heißt: vor dem ersten Release nicht gefordert, aber nicht gestrichen.

### Pflicht für Version 1

- Ein vollständiger Nutzerablauf läuft mit echter API; Mockdaten sind im Testmodus sichtbar beschriftet und gelangen nie in produktive Requests.
- Jeder aktive Button besitzt implementierten Datenweg und Fehlerfall.
- Kein neuer Fachzustand wird ausschließlich im Browser gespeichert.
- Bestätigte Buchungen bleiben unveränderlich; Korrekturen bleiben verknüpft.
- Beträge werden ohne Fließkomma verarbeitet; Splits unterscheiden sich nicht durch Browserrundung.
- Geschäftsdaten verschieben sich nicht bei Zeitzonenwechsel.
- 412 erhält den lokalen Entwurf und führt nicht zu stiller Überschreibung.
- Timeout bei Create/Correct erzeugt beim kontrollierten Retry keine neue Absicht.
- MRE-Schreibvorgänge werden nie durch bloßes Rendern, Refetch oder Tabwechsel ausgelöst.
- Release und Removal werden getrennt und im richtigen Status angeboten.
- Realm-Wechsel entfernt vorherige Daten und selektierte Ressourcen; in Version 1 genügt dafür ein vollständiges Neuladen der Anwendung.
- Alle Listen besitzen leer/lädt/Fehler-Zustände; Pagination und Filter funktionieren mit mehr als einer Seite.
- Ein unknown enum oder neuer Fehlercode ergibt keine leere Seite.
- Tastaturnavigation und Fokus nach Dialogen sind geprüft; Icons haben beschriftete Namen.
- Keine persönlichen Bankdaten, Token oder ganze Serverantworten in Telemetrie/Console.
- Keine Platzhalter-Uploads oder scheinbar funktionierenden Backend-Erweiterungen.
- Durchstich gegen gepinntes MRE und PostgreSQL; zusätzlich ein kontrollierter Praxistest mit echten Daten und festgehaltener Erwartung.

### Später

- Geld über 2^53 Cent wird ohne Präzisionsverlust eingegeben und angezeigt.
- Realm-Wechsel bricht laufende Requests ab und verwirft verspätete Antworten des alten Kontexts ohne Neuladen.
- Screenreader-Namen und gemessene Kontraste in allen Zuständen (Hover, Disabled, Fokus) nach WCAG 2.2 AA.
- Visuelle Regressionstests (Abschnitt 12, Punkt 6).

## 12. Teststrategie

1. **Komponenten:** Geld-Eingabe/-Formatierung, Bruchanzeige, Flags, Fehlerzuordnung, Fokus und Tabellen.
2. **Client-Verträge:** tatsächliche Request- und Response-Formate, strikte Query-Whitelist, Versionen, Realm und Abbruch veralteter Requests.
3. **Integrationsabläufe:** Import → Klärfall → Split → Confirm → Mietabgleich → Write-back → Release/Removal → Korrektur.
4. **Finanzierung/Kaution/WEG:** Backend-Figuren lesen statt im Browser eine zweite Rechenwahrheit testen.
5. **Fehlerfälle:** abgelaufener Token, 403/404, 409, 412, 413, MRE nicht erreichbar, verlorene Antwort und doppelter Klick.
6. **Visuelle Regression:** Kernansichten bei Desktop/Mobil und langen Labels/großen Beträgen. Keine Tests schreiben, die nur CSS-Klassennamen spiegeln.

API-Mocks ausschließlich aus den echten DTO-Mappings ableiten. Neu spezifizierte Steuerfelder nicht vorzeitig in produktiven Fake-Antworten als verfügbar erscheinen lassen.

## 13. Offene Entscheidungen vor Beginn

| Frage | Zuständig | Ergebnis muss sein | Entscheidung (30.10.2026) |
|---|---|---|---|
| Wie nutzt die DE-Oberfläche die MRE-Sitzung einschließlich Refresh? | Frontend + Integration | Funktionierender Anmeldedurchstich, kein separater DE-Login | **Entschieden:** kein DE-Login; Sitzungsvertrag in mre-integration.md §47.2 (#161, #163). Der Anmeldedurchstich wird im Sprint 0 demonstriert. |
| Wie findet man bestehende FinancialAccounts wieder? | Frontend + Backend | Geprüfte Quelle; sonst additive Read-Aufgabe | **Entschieden und umgesetzt:** additive Reads, #160 (#165; api-design §29.3). |
| Wie entstehen auswählbare DE-PropertyReferences aus dem MRE-Kontext? | Frontend + Integration | Stabile UUID-Auflösung, keine Namensheuristik | **Entschieden und umgesetzt:** additive Reads, #160 (#165; api-design §23.3); Anzeigedaten aus dem Cache, Aktualisierung nur über refresh. |
| Gemeinsame Origin oder separate Domain? | Deployment | Header-/Cookie-/CORS-Vertrag | **Entschieden:** gemeinsame Origin hinter einem Reverse-Proxy; kein CORS (Abschnitt 7.2). |
| Importergebnis statt Vorab-Duplikatvorschau akzeptiert? | Produkt | Eindeutige Beschriftung oder separat beschlossener Preview-Vertrag | **Entschieden:** ja, kein Preview-Vertrag (Abschnitt 6.5). |
| Welche Navigation ist im ersten Release wirklich erreichbar? | Produkt + Frontend | Kleine, vollständig funktionierende Auswahl | **Entschieden:** Buchungen, Import, Mietabgleich und die Übersicht als Arbeitsnavigation (Abschnitt 3.1). |
| Soll ein vollständiger Audit-Verlauf sichtbar sein? | Produkt + Backend | Falls ja, expliziter Read-Vertrag und Datenschutzumfang | **Entschieden:** nicht in Version 1; Korrekturkette aus dem Transaction-DTO reicht (Abschnitt 6.1). |
| Eigene App oder Erweiterung der MRE-Landlord-App; welcher Stack? | Produkt + Frontend | Keine Grundsatzdiskussion im ersten Sprint | **Entschieden:** eigene App unter `webapps/cockpit`, React 18, TypeScript, Tailwind, TanStack Query, Vite; DTO-Typen aus den Backend-Schemata (Abschnitt 7.1). |

Damit ist vor dem Sprint 0 keine Backend-Frage mehr offen; alles andere ist entschieden oder wird im Integrations-Gate demonstriert. Die Beilagen liegen im Repository (`docs/development/design-tokens.css`, `docs/development/api-inventory.md`).

## 14. Definition des Erfolgs

Ein Nutzer kann nach erneutem Anmelden und nach Neuladen des Browsers seine relevanten Daten zuverlässig wiederfinden, eine Bankdatei übernehmen, eine Buchung prüfen, eine Zuordnung bestätigen und deren MRE-Status verstehen. Jede Zahl nennt Zeitraum und Quelle. Konflikte und unklare Zustände bleiben sichtbar. Das Layout erzwingt keine Veränderung des Fachmodells.

Wo der heutige API-Stand diesen Anspruch nicht vollständig erfüllt, wird die Lücke **vor** der UI-Implementierung entschieden. Das verhindert größere Backend-Umbauten später, statt sie nur in die Zukunft zu verschieben.

## Anhang: Referenzen

- [AGENTS.md](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/AGENTS.md)
- [docs/constitution.md](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/docs/constitution.md)
- [docs/architecture/architecture-decisions.md](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/docs/architecture/architecture-decisions.md)
- [docs/architecture/api-design.md](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/docs/architecture/api-design.md)
- [docs/architecture/data-model.md](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/docs/architecture/data-model.md)
- [docs/architecture/mre-integration.md](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/docs/architecture/mre-integration.md)
- [docs/architecture/technology.md](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/docs/architecture/technology.md)
- [docs/development/coding-guidelines.md](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/docs/development/coding-guidelines.md)
- [services/de-backend/src/api/app.ts](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/services/de-backend/src/api/app.ts)
- [services/de-backend/src/api/validation.ts](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/services/de-backend/src/api/validation.ts)
- [services/de-backend/src/api/transaction-dto.ts](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/services/de-backend/src/api/transaction-dto.ts)
- [services/de-backend/src/api/error-answers.ts](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/services/de-backend/src/api/error-answers.ts)
- [services/de-backend/src/api/imports.ts](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/services/de-backend/src/api/imports.ts)
- [services/de-backend/src/api/financial-accounts.ts](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/services/de-backend/src/api/financial-accounts.ts)
- [services/de-backend/src/api/property-references.ts](https://github.com/DanielUtsch85/vermieter-cockpit/blob/dd110b90f9da6680ffcb22a79323d6350021449d/services/de-backend/src/api/property-references.ts)
