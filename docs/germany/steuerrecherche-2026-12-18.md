# Steuerrecherche vom 18.12.2026: 27 Antworten, mündlich bestätigt durch die Steuerberatung, abgeglichen mit DE

**Projekt:** Vermieter Cockpit DE
**Datum:** 18.12.2026
**Dokument:** `Vermieter-Cockpit_Steuerrecherche_2026-12-18.md`, 36.482 Bytes, SHA-256 `60add35534bf757953a1c5f11fd9d7c2fbe35ab4d2eab18ee86b4fdbe0165fc5`. Es ist eine KI-Recherche mit 27 Antworten (A1–A6, B1–B5 mit B1a–B1c, C1–C5, D1–D4, E1–E7). Sie beantwortet den Fragenkatalog des Projektinhabers vom 18.12.2026 ([`beratungsfragen-2026-12-18.md`](beratungsfragen-2026-12-18.md)). Die Prüfsumme wurde beim Einchecken an der übergebenen Datei nachgerechnet und stimmt.
**Bestätigung:** Der Projektinhaber ist das Dokument am 18.12.2026 persönlich mit dem Steuerberater (Funktion: Steuerberater des Projektinhabers; kein Name) durchgegangen. Der Steuerberater hat alle Bewertungen A1–E7 bestätigt. **Form:** mündlich, zu dem durch die Prüfsumme eindeutig bezeichneten Dokument, laut Projektinhaber. Es gibt keine E-Mail und keine Stellungnahme in Textform.
**Ablage:** Das Dokument liegt beim Projektinhaber; sein Wortlaut steht im Anhang. Die Überschriften sind dort um zwei Ebenen tiefer gesetzt, der übrige Text ist unverändert. Die Prüfsumme gilt für die übergebene Datei, nicht für den Anhang. Die Datei enthält keine personenbezogenen Daten; alle Zahlen sind erfundene Rechenbeispiele.
**Bezug:** [`beratungsfragen.md`](beratungsfragen.md), [`verification-checklist.md`](verification-checklist.md), [`pruefbericht-2026-11-01.md`](pruefbericht-2026-11-01.md), [`recherche-2026-12-13.md`](recherche-2026-12-13.md), [`steuerrecherche-2026-12-15.md`](steuerrecherche-2026-12-15.md), [`../development/freigabe-afa-erfassung.md`](../development/freigabe-afa-erfassung.md), [`../development/owner-decisions.md`](../development/owner-decisions.md) §9

> **Einordnung.** Das Dokument ist eine KI-Recherche. Es sagt selbst: „Die schriftliche Bestätigung deiner Steuerberatung steht aus.“ Fachperson ist es erst durch die Bestätigung des Steuerberaters vom 18.12.2026. Sie ist mündlich erfolgt, zu genau diesem Dokument, laut Projektinhaber. Der Projektinhaber hat am 18.12.2026 entschieden, dass diese Form für das Freigabeprotokoll genügt, an Stelle der schriftlichen Stellungnahme aus der Entscheidung vom 02.11.2026 (Abschnitt 3): „wir brauchen keine Mail, ich bin das Dokument persönlich mit ihm durchgegangen und zwar heute“. Dasselbe Muster hat der Prüfbericht vom 01.11.2026, der ebenfalls mündlich bestätigt ist.
>
> Bestätigt sind die **Rechtsaussagen** des Dokuments, nicht die Berechnung der Software. Bei **„Einzelfall“** hat der Steuerberater bestätigt, dass die Frage vom Einzelfall abhängt. Solche Fälle bleiben in DE offen, mit den Angaben, die das Dokument dafür verlangt. Diese Notiz ändert **keine** Regelversion, **keinen** gepinnten Hash und **keinen** Schalter. Was gebaut wird, folgt in eigenen Spec- und Code-PRs (Abschnitt 4). Die produktive AfA-Erfassung bleibt ausgeschaltet. Keine Stufe wird freigegeben.

Die Fragen heißen hier wie im Dokument, mit vorangestelltem **S-**: S-A1 bis S-E7. Ohne den Vorsatz wären sie mit den gleichnamigen Zeilen der Prüfliste zu verwechseln. Die Bewertungen sind die des Dokuments:
- **Trifft zu** gilt unter den genannten Voraussetzungen.
- **Trifft nicht zu** verwirft die vorgeschlagene Pauschalregel und nennt die Alternative.
- **Einzelfall** heißt, die Software lässt den Fall bis zur fachlichen Entscheidung offen.

Die Spalte „Folge“ nennt die Entscheidung des Projektinhabers vom 18.12.2026 (Abschnitt 3).

---

## 1. Die Antworten, abgeglichen mit DE

### Block A: kürzere Nutzungsdauer, Restwert, Teilverkauf (`api-design.md` §59G, §59I)

| Frage | Bewertung | Kernaussage | DE heute | Folge |
|---|---|---|---|---|
| **S-A1** Umstellung im Stichtagsmonat, frühestens im Januar des ersten offenen Jahres | Trifft nicht zu (als allgemeine Regel); Beginn: Einzelfall | Die Formel ist keine Rechtsregel, sondern eine Rechenannahme, die je Fall zu bestätigen ist. Beide Beispielrechnungen stimmen, wenn Beginn, Restwert und Ende bestätigt sind. | §59I rechnet genau diese Formel (VC-X-102, Migration 0080). Freigegeben wird ein Eintrag nur mit `ADVISOR_CONFIRMED`, Freigabenotiz und `firstOpenYear`. | §59I bleibt als Rechenweg. Neu: Die Freigabe bestätigt ausdrücklich die drei Werte, die DE rechnet: Umstellungsmonat `S`, Restwert je Eigentümer `R_i` und letzten Monat `L`. Weicht die Aussage der Kanzlei davon ab, ist der Eintrag nicht freigebbar. Spec- und Code-PR folgen (VC-X-111); ein Eingabefeld für abweichende Werte gibt es erst bei einem echten Fall (VC-X-112). |
| **S-A2** Erstes offenes Jahr | Einzelfall | Die Kanzlei beurteilt die Änderbarkeit je Jahr und Streitpunkt. Ein späteres Gutachten öffnet keine früheren Jahre. | `firstOpenYear` wird bei der Freigabe angegeben; DE prüft es nicht. | keine Änderung; `firstOpenYear` bleibt eine Aussage der Freigabe |
| **S-A3a** Zu geringe AfA | Einzelfall | Die zulässige Wahl von 2 % ist keine unterlassene AfA. Bei echter Unterlassung läuft der gesetzliche Satz weiter, bei Satz 2 wird das Restvolumen verteilt. Ein pauschaler Sofortabzug ist ausgeschlossen. | `DECLARED_AFA_DIFFERS` sperrt und nennt beide Beträge. | keine Änderung (P5 vom 15.12.: nicht bauen) |
| **S-A3b** Zu hohe AfA | Einzelfall | Unter Satz 1 gilt der richtige Satz auf die bisherige Basis bis zur Ausschöpfung (BFH IX R 12/13). Beim Wechsel zu Satz 2 ist die Rechnung offen. | wie S-A3a | keine Änderung |
| **S-A3c** Miteigentümer getrennt | Trifft zu | Die AfA wird je Kostenträger und Erwerb geführt; bindende Werte eines Feststellungsbescheids werden übernommen. | je Eigentümer getrennt (§59G) | keine Änderung |
| **S-A4** Nachträgliche HK bei Satz 2 (Prüfbericht Frage 9) | Trifft zu; Neuschätzung Einzelfall | Restwert plus nachträgliche HK über die neu geschätzte Restdauer. Für ein Ergänzungsgutachten gibt es keine feste Grenze. | so gerechnet; keine Eingabe für eine Neuschätzung (P6 vom 15.12.) | keine Änderung; Frage 9 bestätigt (Prüfliste B11) |
| **S-A5** Schwellen und bisherige AfA (Prüfbericht Frage 8) | Trifft zu | Die Grenzen sind < 33 / < 50 / < 40 Jahre; die bisherige AfA geht ins Restvolumen; keine automatische Rückwirkung. Das BMF-Schreiben von 2023 ist am 01.12.2025 aufgehoben. | so umgesetzt (§59G) | keine Änderung; Frage 8 bestätigt (Prüfliste B7) |
| **S-A6** Teilverkauf nach zwei Erwerben (Prüfbericht Frage 11) | Einzelfall | Anteilig nur bei belegtem anteiligem Abgang aus allen Erwerben; Vertrag und Grundbuch können anders zuordnen. Für § 23 EStG gelten die Erwerbe getrennt. | DE kürzt anteilig über alle Erwerbe. | Die Rechnung bleibt. Neu ist ein informativer Hinweis `SHARE_REDUCTION_SPLIT_BY_CONTRACT` (VC-X-108). |

### Block B: Dreijahresfrist, 15 %, WEG, Kaufpreis, Zinsen (`api-design.md` §58B, §58K, §58M, §58T, §59E; Prüfbericht Fragen 14–17 und 23)

| Frage | Bewertung | Kernaussage | DE heute | Folge |
|---|---|---|---|---|
| **S-B1** Leistungszeitraum (Frage 14) | Trifft zu | Maßgeblich ist die Durchführung, taggenau ab dem Übergang. Es zählen die bis zum Fristende erbrachten Leistungen. Eine Schätzung nach belegtem Leistungsstand ist zulässig, eine pauschale Zeitanteiligkeit bei ungleichmäßigem Verlauf nicht. | so umgesetzt (VC-X-38, §59F) | keine Änderung; Frage 14 bestätigt (Prüfliste A2a) |
| **S-B1a** Übergang „zum 01.03., 0:00 Uhr“ | Trifft zu | Die Frist endet am letzten Februartag drei Jahre später (01.03.2025 bis einschließlich 29.02.2028; §§ 187, 188 BGB, § 108 AO). | DE zählt bis zum gleichen Kalendertag einschließlich (`de-anschaffungsnahe.ts`); das ist der Fall eines Übergangs im Tagesverlauf. | Keine Codeänderung, die Markierung am Fristrand deckt den einen Tag. Neu: ein Satz in §58B. Die Backlog-Zeile VC-X-109 führt ein optionales Kennzeichen „Übergang zu Tagesbeginn“; gebaut wird es erst bei Bedarf. |
| **S-B1b** Material vor, Einbau nach Fristende | Einzelfall | Eine bloße Anlieferung belegt noch keine Bauleistung. | `NOT_FINAL` am Fristrand | keine Änderung |
| **S-B1c** Anwendbares BMF-Schreiben | Trifft zu | BMF 26.01.2026 ersetzt die Schreiben vom 18.07.2003 und 20.10.2017. Rn. 62–65 regeln die Frist, Rn. 66–68 die Grenze und ihre nachträgliche Änderung. | Die Dokumente zitierten das neue Schreiben mit „Randnummern ungeprüft“; `legalBasis` von `DE_ANSCHAFFUNGSNAHE@1` nennt noch „BMF 20.10.2017“. | Die Fundstellen stehen fest (Abschnitt 4); die VERIFY-Vermerke zu Randnummern und Schreiben sind aufgelöst. Offen ist `legalBasis` im Code (Abschnitt 5). |
| **S-B2** Umfang, Erstattungen, Grenzwert (Frage 15) | Trifft zu | Netto, abzüglich zugehöriger Erstattungen, gegen 15 % der Gebäude-AK mit Nebenkosten; „mehr als“, bei 200.000 € also ab 30.000,01 €. Schönheitsreparaturen, verdeckte Altmängel und Kosten der Betriebsbereitschaft zählen mit; später durch Dritte oder Zufall entstandene Substanzschäden nicht. | so umgesetzt; ob ein Schaden später entstanden ist, entscheidet die Klassifikation des Nutzers | Keine Codeänderung. Die Zusätze gehen ins Glossar bzw. in die Klassifikationshilfe. Frage 15 bestätigt (Prüfliste A2). |
| **S-B3** Instandsetzung aus laufendem Hausgeld (Frage 16) | Trifft zu | Der Eigentümeranteil an Bauleistungen am Gemeinschaftseigentum zählt mit, auch aus laufendem Hausgeld. Eine Zuführung zur Rücklage ist weder Bauleistung noch Aufwand. | VC-X-27 (§58M) zählt so; das ist damit fachlich gedeckt. | Keine Codeänderung; die Nachweise kommen als Hinweistext in die Beurteilung der Kostenzeile. Frage 16 bestätigt (Prüfliste A2b). |
| **S-B4** Kaufpreisaufteilung (Frage 17) | Trifft zu | Die Vertragsaufteilung gilt, sonst die Verkehrswerte; die Nebenkosten folgen dem Verhältnis. Die Arbeitshilfe (Stand März 2026) dient der Plausibilisierung. Kosten der Bestellung einer Finanzierungsgrundschuld sind Finanzierungskosten. Warnanlass: „mehr als zehn“ Punkte. | `allocation-plausibility.ts:143` warnt ab zehn Punkten einschließlich (`magnitude · t.d < t.n · total · cSum` gibt keine Warnung). | Die Warnung bleibt bei „ab zehn einschließlich“; eine Warnung darf strenger sein (§58T). Die Grundschuldkosten kommen in die Klassifikationshilfe (VC-X-42). Frage 17 bestätigt (Prüfliste A3, E2). |
| **S-B5** Zinsen im konkreten Bestand (Frage 23) | Einzelfall | Bei ausschließlicher Finanzierung vermieteter Bestandskäufe ohne Herstellung kann die Aktivierung für diese Darlehen gesperrt werden. Die Zinsen sind dann Werbungskosten, soweit die Valuta der Vermietung dient. | `CAPITALIZED` an `LOAN_INTEREST` ist mit Nachweis möglich (VC-X-36, §59E). | Der Projektinhaber bestätigt den Sachverhalt (Abschnitt 3). DE lehnt `CAPITALIZED` an Zinsen künftig ab (VC-X-36, Spec und Code folgen). |

### Block C: Einbauküche (`api-design.md` §59H, VC-X-101; Prüfbericht Fragen 12, 13)

| Frage | Bewertung | Kernaussage | DE heute | Folge |
|---|---|---|---|---|
| **S-C1** Ergänzung im Januar | Trifft zu | (Restbuchwert + Zugang) ÷ Restmonate ab Januar; das Ende bleibt. | spezifiziert (§59H), nicht gebaut | Der Rechenweg ist bestätigt; Code nach dem Spec-PR. |
| **S-C2** Beginn erst im Zugangsmonat | Trifft nicht zu | Nachträgliche AK/HK zählen bei der Jahres-AfA ab Jahresbeginn (R 7.4 Abs. 9 S. 1, 3 EStR), auch bei einem Zugang im Oktober: (4.000 + 2.000) ÷ 48 = 125 €/Monat für das ganze Jahr. | §59H Regel 1 (c) beschränkt auf einen Zugang im Januar. | Regel 1 (c) entfällt: Jeder Zugang `role: ADDITION` in einem späteren Kalenderjahr wird ab Januar dieses Jahres gerechnet. Spec-PR, dann Code mit Migration `role` (VC-X-101). |
| **S-C3** Wesentlichkeit | Einzelfall | Es gibt keine Betragsgrenze. Ersatz ist Erhaltung, eine Erweiterung oder Verbesserung nachträgliche HK; ein unselbständiges Teil ist kein GWG. | Klassifikation des Nutzers | Hinweistext in der Klassifikationshilfe |
| **S-C4** Ergänzung bei Restwert null | Einzelfall | Die verbleibende Dauer ist neu zu schätzen. | `ADDITION_AFTER_EXHAUSTION` + `LATER_ITEM_TO_VERIFY`, nicht gerechnet | keine Änderung |
| **S-C5** GWG bis 800 € ohne Sammelposten | Trifft zu | Netto für den Grenztest, ohne Vorsteuerabzug brutto abziehbar; kein Sammelposten nach § 6 Abs. 2a. | DE kennt keine Sammelposten-Option (im Code geprüft am 18.12.2026: kein Pfad zu § 6 Abs. 2a). | nur Dokumentation; Prüfliste B9 bestätigt |

### Block D: Hausgeld-Anteil über 15 % (VC-X-56)

| Frage | Bewertung | Kernaussage | DE heute | Folge |
|---|---|---|---|---|
| **S-D1** Anteil aus den Werbungskosten herausnehmen | Trifft zu | **Alle** einbezogenen Aufwendungen des Fensters werden HK, auch die früherer Jahre. Der sofort abgezogene Hausgeld-Anteil wird storniert und der Gebäude-AfA zugeordnet, und zwar nur einmal. | `NOT_FINAL` mit `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD`; der Anteil bleibt im Hausgeld. | VC-X-56 wird spezifiziert (Spec-PR, dann Code). |
| **S-D2** Maßgebliches Jahr | Einzelfall; Umsetzung entschieden | Der Sofortabzug wird im Jahr berichtigt, in dem er angesetzt wurde. Die AfA darauf beginnt ab Jahresbeginn des Entstehungsjahres der Kosten, nie vor dem eigenen Erwerb (S-E2). | wie S-D1 | wie S-D1 |
| **S-D3** Nur netto | Trifft nicht zu | Der 15-%-Vergleich ist netto, die AfA-Basis brutto (§ 9b EStG), nach dem gültigen Schlüssel und abzüglich Erstattungen. Eine Sammelzeile ohne Einzelmaßnahmen wird nicht aktiviert. | wie S-D1 | wie S-D1, mit neuem Grund `HAUSGELD_LINE_NOT_ITEMIZED` |
| **S-D4** Nur ein Jahr | Trifft nicht zu | Ein späteres Über- oder Unterschreiten ist ein rückwirkendes Ereignis (BMF Rn. 68; § 175 Abs. 1 S. 1 Nr. 2 AO); die Folgejahre werden neu gebildet. | Die Vorwarnung (`anschaffungsnahe-pre-warning.ts`) sagt das schon. | wie S-D1, Hinweis `ASSESSMENT_CHANGE_175_AO`; der Text der Vorwarnung wird angeglichen |

### Block E: Zeitgrenzen, Zuschüsse, Umlagen, Vorsteuer

| Frage | Bewertung | Kernaussage | DE heute | Folge |
|---|---|---|---|---|
| **S-E1** Nachträgliche HK von Oktober bis März | Trifft zu | Je Entstehungsjahr ab Jahresbeginn, belegt durch den Leistungsstand zum 31.12. Abschlagszahlungen und Bestellungen zählen nicht. | `PERFORMANCE_SPANS_YEAR_END` sperrt. | Berechenbar mit belegtem Stand zum 31.12., sonst bleibt die Sperre („Leistungsstand zum 31.12. fehlt“). §59F, Spec, dann Code (VC-X-110). |
| **S-E2** Beginn am 01.01. vor eigenem Erwerb | Trifft nicht zu | Beim Erwerb am 01.07. fallen 6/12 der Jahres-AfA auf die erhöhte Basis an; keine AfA vor dem Erwerb und kein eigener Beginn im Oktober. | So rechnet `notBeforeOwnerStart`, mit dem Flag `SUBSEQUENT_COST_OWNER_START_TO_VERIFY`. | Das Flag entfällt: `verified: true` in `DE_AFA_BUILDING_LINEAR@1`/`@2`, mit ausdrücklicher Hash-Aktualisierung (VC-X-110). |
| **S-E3** Arbeiten vor dem Übergang | Einzelfall | fallen nicht unter die 15-%-Regel; die Einordnung ist Sache der Kanzlei | `STRADDLES_START` / `PERFORMANCE_REQUIRED`, nicht gerechnet | keine Änderung; ein Satz in die Dokumentation |
| **S-E4** Verteilungsdauer je Maßnahme frei | Trifft nicht zu | Je Objekt und Zahlungsjahr ein Zeitraum; Miteigentümer wählen einheitlich; die Wahl wird fortgeführt. Verkauft ein Miteigentümer seinen ganzen Anteil, ist sein Rest im Verkaufsjahr abziehbar. | `distributionYears` je Klassifikation | Kein Verbot. Neu ist ein informativer Hinweis `DISTRIBUTION_82B_PERIOD_DIFFERS` (VC-X-113); Prüfliste A5 bleibt teilweise. |
| **S-E5** Erstattungen, Zuschüsse, Versicherungen | Einzelfall | Zuerst ist der Rechtsgrund festzustellen; das Dokument gibt eine Tabelle nach Zahlungsgrund. | keine eigene Rechenregel | Die Tabelle kommt als Hinweistext in die Klassifikationshilfe; Prüfliste A10 bleibt `Recherche`. |
| **S-E6** Sonderumlage | Trifft zu | Entscheidend ist die tatsächliche Verwendung durch die WEG. Erhaltung zählt im Jahr der Verausgabung durch die WEG, Herstellung über die AfA; eine Umbuchung in die Rücklage genügt nicht. | Eine Sonderumlage zählt erst mit ihrer Verwendung, im Steuerjahr des Verwendungsdatums (`api-design.md` §58B, „What becomes deductible later“). Die Zahlung bleibt `WEG_FUNDS`. | keine Änderung; Prüfliste C6 bestätigt |
| **S-E7** Nicht abziehbare Vorsteuer | Trifft zu | Nicht abziehbare USt gehört in die AK/HK bzw. den Bruttoaufwand. Der 15-%-Test und die GWG-Grenze sind netto. | aktivierte Posten brutto (`GROSS_LINE_AMOUNT`), 15-%-Test netto | keine Änderung; Prüfbericht Frage 10 bestätigt (Prüfliste A6, B5) |

---

## 2. Was sich daraus für die Freigabe ergibt

- **Stufe 2, „Fragen 14 bis 17 und 23“:** Die Bedingung ist **erfüllt am 18.12.2026**. S-B1 bis S-B4 sind „Trifft zu“; S-B5 ist „Einzelfall“ und durch den Projektinhaber für seinen Bestand entschieden (Abschnitt 3). Das Kästchen bleibt leer, bis der Projektinhaber Stufe 2 freigibt. Ihre übrigen Bedingungen sind offen: ein produktiv erfasstes Stufe-1-Jahr und die echte Jahresabrechnung durch Phase 6 bis 8.
- **Stufe 3 bleibt gesperrt.** S-A1 macht die Bestätigung des Rechenwegs von §59I zu einer Bestätigung je Eintrag bei dessen Freigabe. Die Zeile im Freigabeprotokoll ist entsprechend umformuliert. Von den Fragen 8, 9, 11 und 12 sind 8 und 9 bestätigt. Frage 11 (Teilverkauf) ist Einzelfall. Frage 12 ist im Grundfall bestätigt und für den unterjährigen Zugang korrigiert (S-C1, S-C2).
- **Prüfliste:** Die Zeilen, deren Aussage hier „Trifft zu“ ist, tragen `Fachperson, 18.12.2026 (mündlich zum Dokument mit Prüfsumme 60add355…)`. Wo eine Aussage „Trifft nicht zu“ ist, übernimmt die Zeile die korrigierte Aussage. „Einzelfall“-Zeilen bleiben wie sie sind und nennen die verlangten Angaben.

## 3. Entscheidung des Projektinhabers, 2026-12-18

Übergeben im Chat als Datei „Entscheidungen des Projektinhabers, 2026-12-18: Steuerrecherche vom 18.12.2026“. Wörtlich hier die Teile, die die Bestätigung und ihre Form betreffen; die Entscheidungen je Frage stehen in Abschnitt 1 („Folge“) und in [`owner-decisions.md`](../development/owner-decisions.md) §9.

> **Bestätigung:** Der Projektinhaber ist das Dokument am 18.12.2026 persönlich mit dem Steuerberater durchgegangen; der Steuerberater hat alle Bewertungen A1–E7 bestätigt. Form: **mündlich zu einem durch Prüfsumme eindeutig bezeichneten Dokument.** Keine E-Mail, keine schriftliche Stellungnahme.
>
> **Entscheidung des Projektinhabers, 2026-12-18 (wörtlich):** „wir brauchen keine Mail, ich bin das Dokument persönlich mit ihm durchgegangen und zwar heute“. Das Freigabeprotokoll (`freigabe-afa-erfassung.md`) akzeptiert diese Form anstelle der schriftlichen Stellungnahme aus der Entscheidung vom 02.11.2026.
>
> **B5 (Frage 23):** Der Projektinhaber bestätigt am 18.12.2026: Alle Darlehen des Bestands finanzieren erworbene Bestandsobjekte ohne eigene Herstellung (keine Anbauten, Dachausbauten, größeren Umbauten). Frage 23 gilt für diesen Bestand als beantwortet: Aktivierung von Darlehenszinsen ausgeschlossen, Zinsen sind Werbungskosten, soweit die Valuta der Vermietung dient.
>
> **Stufe 2:** Die Bedingung „Fragen 14 bis 17 und 23“ ist erfüllt (B1–B4 „Trifft zu“, B5 mit der Bestätigung oben). Das Kästchen bleibt leer bis zum Freigabeeintrag des Projektinhabers; im Status steht „erfüllt am 18.12.2026, Notiz …“. Die übrigen Stufe-2-Bedingungen (Stufe-1-Jahr produktiv, echte Jahresabrechnung durch Phase 6–8) sind weiter offen.
>
> **Stufe 3 bleibt gesperrt.**

Am Abend desselben Tages hatte der Projektinhaber im Chat noch entschieden, alle offenen Punkte bis zu einer **schriftlichen** Antwort bei der Steuerberatung zu lassen („Alle fünf bleiben bei der Steuerberatung …“). Diese Entscheidung ist durch die Bestätigung oben überholt, noch am 18.12.2026. Der Fragenkatalog ([`beratungsfragen-2026-12-18.md`](beratungsfragen-2026-12-18.md)) bittet ebenfalls um eine schriftliche Antwort. Für das Freigabeprotokoll gilt nun die mündliche Bestätigung zum Dokument mit Prüfsumme.

## 4. Fundstellen, die damit feststehen

- **BMF-Schreiben vom 26.01.2026, BStBl I S. 272:** gilt in allen offenen Fällen und ersetzt die Schreiben vom 18.07.2003 und vom 20.10.2017. Abschnitt III mit Rn. 54–68 betrifft die anschaffungsnahen Herstellungskosten: Rn. 62–65 die Frist, Rn. 66–68 die Grenze und ihre nachträgliche Änderung (S-B1, S-B1c). Wo die Dokumente „Randnummern ungeprüft“ oder „VERIFY“ zu diesem Schreiben trugen, steht jetzt diese Fundstelle. „BMF 20.10.2017“ wird überall als „ersetzt durch BMF 26.01.2026“ geführt.
- **BMF-Arbeitshilfe zur Kaufpreisaufteilung, Stand März 2026** (S-B4); der Vermerk „Februar oder März“ ist aufgelöst.
- **R 7.4 Abs. 9 S. 1 und 3 EStR:** nachträgliche AK/HK zählen bei der Jahres-AfA ab Jahresbeginn (S-C2, S-E1, S-D2).
- **BMF 01.12.2025:** Aufhebung des Schreibens vom 22.02.2023 zur kürzeren Nutzungsdauer (S-A5).

## 5. Was diese Notiz nicht erledigt

- **`legalBasis` von `DE_ANSCHAFFUNGSNAHE@1`** im Code nennt noch „BMF 20.10.2017, Rn. 1 ff.“. Nach der Entscheidung vom 13.12.2026 (P2) wird sie erst geändert, wenn die Randnummern am Original geprüft sind, und dann in place mit ausdrücklicher Aktualisierung des gepinnten Hashes, vor dem Go-live. Die Randnummern stehen jetzt fest (Abschnitt 4). Die Änderung ist ein eigener kleiner Code-PR; **entschieden am 18.12.2026** (`owner-decisions.md` §9): neue Fundstelle „BMF 26.01.2026, BStBl I S. 272, Rn. 54–68 (ersetzt BMF 20.10.2017)“, Pin und dokumentierte Hashes ausdrücklich angepasst.
- **`landShareDeviationVerified` von `DE_LAND_BUILDING_PLAUSIBILITY@1`** steht im Code noch auf `false`. Die Schwelle selbst ist entschieden (zehn Punkte einschließlich, `api-design.md` §58T). Den Parameter auf `true` zu setzen bewegt den gepinnten Hash; **entschieden am 18.12.2026:** im selben Code-PR wie `legalBasis`, als interner Prüfanlass bestätigt, keine gesetzliche Toleranz.
- **Die Spec- und Code-PRs** aus Abschnitt 1 folgen in der entschiedenen Reihenfolge (`owner-decisions.md` §9): §59H, §59F (S-E1, S-E2), VC-X-56, der Freigabetext von §59I, die Sperre von VC-X-36 und die Hinweise zu S-A6 und S-E4.
- **Die Hinweistexte der Klassifikationshilfe** (S-B2, S-B3, S-B4, S-C3, S-E5) kommen mit dem jeweiligen Spec-PR.

---

## Anhang: Wortlaut des Dokuments

Unverändert bis auf die Überschriften, die zwei Ebenen tiefer stehen. SHA-256 der übergebenen Datei: `60add35534bf757953a1c5f11fd9d7c2fbe35ab4d2eab18ee86b4fdbe0165fc5`. Nachprüfbar: Wer den Text unterhalb der nächsten Leerzeile bis zum Dateiende nimmt und bei jeder Überschrift zwei `#` entfernt, erhält eine Datei mit genau dieser Prüfsumme (36.482 Bytes; geprüft beim Einchecken).

### Vermieter Cockpit – Steuerliche Rechenregeln

**Vermietung und Verpachtung · Stand 18.12.2026 · ChatGPT, KI-Rechercheassistenz**

Antworten auf 27 Fragen zu privat vermieteten Immobilien in Deutschland. Stand der Recherche und Funktion sind für die Projektdokumentation ausgewiesen.

> **Status für die Freigabe**
>
> Diese Ausarbeitung ist eine KI-Recherche. Die schriftliche Bestätigung deiner Steuerberatung steht aus. Der Prüfbericht vom 01.11.2026, Bescheide, Gutachten und Bestandsunterlagen lagen mir nicht vor. Die Zahlen sind ausschließlich Rechenbeispiele.

#### Welche Regeln sich für die Umsetzung eignen

| Block | Ergebnis für das Vermieter Cockpit |
| --- | --- |
| A – Gebäude | Gutachtenmonat und erstes offenes Jahr reichen für die Umstellung nicht aus. Vorjahresfehler und Methodenwechsel getrennt prüfen. |
| B – Erwerb | 15-%-Vergleich mit Nettobaukosten und den Anschaffungskosten des Gebäudeanteils. Gemeinschaftseigentum einbeziehen. Kaufpreisaufteilung und Zinsen anhand der Belege prüfen. |
| C – Küche | Bei unverändertem Wirtschaftsgut und gleicher Restlaufzeit auch unterjährige Ergänzungen ab Jahresbeginn einrechnen. |
| D – Hausgeld | Bei Grenzübertritt alle betroffenen Jahre neu berechnen. Abgezogene Beträge abgleichen und Doppelabzug ausschließen. |
| E – Sonderfälle | Entstehungsjahr, Erwerbsmonat und Verwendung durch die WEG unterscheiden. Zuschüsse nach Rechtsgrund einordnen. |

#### So sind die Bewertungen zu lesen

**Trifft zu** gilt für die ausdrücklich genannten Voraussetzungen. **Trifft nicht zu** verwirft die vorgeschlagene Pauschalregel und nennt die Alternative. **Einzelfall** bedeutet für die Software, den Fall bis zur fachlichen Entscheidung offen zu lassen. Die erforderlichen Angaben stehen bei der jeweiligen Frage.

Die verlinkten Fundstellen sind anklickbar. Gesetz und Rechtsprechung bilden die Grundlage. Richtlinien und BMF-Schreiben zeigen, wie die Finanzverwaltung die Vorschriften anwendet. Eigene Schlussfolgerungen und vorgeschlagene Prüfungen sind als solche gekennzeichnet.

> **Dokumentation · 18.12.2026**
>
> Funktion · ChatGPT, KI-Rechercheassistenz | Umfang · A1–A6, B1–B5, C1–C5, D1–D4, E1–E7. Für eine spätere Regelversion die schriftliche Antwort der Kanzlei separat mit Datum, Funktion, Fragenumfang und eigener Prüfsumme erfassen.

#### Block A – Ab wann gilt das Gutachten?

Entscheidend sind die für den jeweiligen Zeitraum nachgewiesene Nutzungsdauer, die Wahl der AfA-Methode und die Änderbarkeit der Bescheide.

##### A1 – Automatische Umstellung im Stichtagsmonat

**Trifft nicht zu**

Für die Formel „späterer Zeitpunkt aus Gutachtenmonat und erstem offenen Januar“ fehlt eine allgemeine Rechtsgrundlage. § 7 Abs. 1 Satz 4 EStG regelt die Monatskürzung im Erwerbs- oder Herstellungsjahr. Daraus folgt kein Monatswechsel bei einem späteren Gutachten. Auch das Erstellungsjahr gibt keinen festen Start vor.

**Einzelfall für den Beginn.** Nachweis einer schon beim Erwerb kürzeren Dauer und spätere tatsächliche Verkürzung unterscheiden. Benötigt werden Erwerbsdatum, Gutachten mit Bezugszeitraum, etwaige Schadens- oder Umbauzeitpunkte und AfA-Verlauf. Start, Restwert und Restdauer bestätigen lassen.

**Fundstellen** · [§ 7 Abs. 1 und 4 EStG](https://www.gesetze-im-internet.de/estg/__7.html?level=1) · [§ 11c Abs. 1 EStDV](https://www.gesetze-im-internet.de/estdv_1955/__11c.html) · [BFH 23.01.2024, IX R 14/23, Rz. 6 ff.](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202410086/)

| Beispiel A1 | Annahme ab Juli 2024 | Annahme ab Januar 2026 |
| --- | --- | --- |
| Bisherige AfA | 54 × 500 € = 27.000 € | 72 × 500 € = 36.000 € |
| Restwert und Laufzeit | 273.000 € / 360 Monate | 264.000 € / 342 Monate |
| AfA 2024 | 3.000 € + 4.550 € = 7.550 € | 6.000 € |
| Volles Jahr 2026 | 9.100 € | 9.263,16 € |

Beide Rechnungen stimmen, **wenn** das Ende Juni 2054 und die jeweiligen Startwerte bestätigt sind. Bestandskraft allein verlängert die technische Prognose nicht. Eine neue Schätzung kann das Ende ändern. Monatsbeträge erst nach der Summierung runden.

##### A2 – Erstes verfahrensrechtlich offenes Jahr

**Einzelfall**

Deine Kanzlei kann die Änderbarkeit schriftlich für die interne Eingabe beurteilen. Die Entscheidung über einen Änderungsantrag trifft das Finanzamt, im Streitfall das Finanzgericht. Eine verbindliche Auskunft nach § 89 Abs. 2 AO betrifft grundsätzlich noch nicht verwirklichte Sachverhalte.

**Je Jahr und Streitpunkt** Bescheide samt Bekanntgabe, Einsprüche, Vorbehalt, Umfang der Vorläufigkeit, Festsetzungsfrist und ggf. Feststellungsbescheid prüfen. Ein späteres Gutachten öffnet frühere Jahre nicht von selbst. Einzelne Jahre können gesperrt bleiben.

**Fundstellen** · [§ 89 Abs. 2 AO](https://www.gesetze-im-internet.de/ao_1977/__89.html) · [§§ 164–165, 169 ff., 172 ff., 180, 182, 351, 355 AO](https://www.gesetze-im-internet.de/ao_1977/) · [§ 175 Abs. 2 AO](https://www.gesetze-im-internet.de/ao_1977/__175.html)

##### A5 – Schwellen und bisherige AfA

**Trifft zu**

Bei privaten Wohngebäuden nach Fertigstellung gelten ab 2023 3 % und weniger als 33 Jahre, für 1925–2022 2 % und weniger als 50 Jahre, davor 2,5 % und weniger als 40 Jahre. Ab Erwerb beurteilen und verbrauchte AfA berücksichtigen. Keine automatische Rückwirkung. Eine bloße Modellzahl genügt nicht. Das BMF hob die Vorgaben vom 22.02.2023 am 01.12.2025 auf.

**Fundstellen** · [§ 7 Abs. 4 Satz 1 Nr. 2 und Satz 2 EStG](https://www.gesetze-im-internet.de/estg/__7.html?level=1) · [§ 11c EStDV](https://www.gesetze-im-internet.de/estdv_1955/__11c.html) · [BMF 01.12.2025, Aufhebung des Schreibens von 2023](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-12-01-afa-von-gebaeuden.pdf?__blob=publicationFile&v=1#page=1)

#### Block A – Restwert, Baumaßnahmen und Verkauf

Bei Methodenwechsel und abweichender AfA die Sperre beibehalten. Erst nach fachlicher Zuordnung des Fehlers darf die Software die passende Folgerechnung anwenden.

##### A3a – Zu geringe AfA

**Einzelfall**

Die zulässige Wahl von 2 % ist keine unterlassene AfA, nur weil später eine kürzere Dauer belegt wird. Bei echter Unterlassung unter § 7 Abs. 4 Satz 1 und unveränderter Nutzungsdauer läuft der gesetzliche Satz auf die bisherige Basis weiter. Der Abschreibungszeitraum verlängert sich.

War bereits Satz 2 maßgeblich, lässt die Verwaltung eine Verteilung des noch nicht abgesetzten Volumens über die verbleibende Nutzungsdauer zu. Kein pauschaler Sofortabzug des Fehlbetrags. Benötigt werden Methode, Fehlerursache, Jahreswerte und Änderbarkeit.

**Fundstellen** · [H 7.4 EStH „Unterlassene oder überhöhte AfA“](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html) · [BFH IX R 14/23, Rz. 6](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202410086/)

##### A3b – Zu hohe AfA

**Einzelfall**

Bei nicht mehr änderbarer Überabschreibung eines Privatgebäudes unter Satz 1 und unveränderter Nutzungsdauer gilt der richtige gesetzliche Satz auf die bisherige Bemessungsgrundlage bis zur Ausschöpfung des Restwerts. Der letzte Jahresbetrag ist gedeckelt. Ein früherer falscher Betrag wird nicht fortgeschrieben.

Bei gleichzeitigem Wechsel zu Satz 2 beantwortet das Urteil die Berechnung nicht abschließend. Dafür sind die tatsächlichen Abzüge, die richtige Basis, der Fehlergrund und die anerkannte neue Restdauer erforderlich.

**Fundstellen** · [BFH 21.11.2013, IX R 12/13, Leitsatz 1](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE201410090/) · [H 7.4 EStH](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html)

##### A3c – Miteigentümer getrennt führen

**Trifft zu**

AfA dem jeweiligen Kostenträger und Erwerb zuordnen. Getrennte Veranlagung allein genügt nicht. Bindende Werte eines Feststellungsbescheids übernehmen.

**Fundstellen** · [R 21.6 Satz 3 EStR](https://amtliche-handbuecher.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/f-Vermietung-und-Verpachtung-21/Paragraf-21/inhalt.html) · [§ 182 Abs. 1 AO](https://www.gesetze-im-internet.de/ao_1977/__182.html)

##### A4 – Nachträgliche Herstellungskosten bei Satz 2

**Trifft zu**

Bleibt es dasselbe Gebäude, gilt im Regelfall Restwert plus nachträgliche Herstellungskosten, verteilt auf die neu geschätzte Restdauer. Maßgeblich ist der Zustand bei Abschluss der Arbeiten. Satz 2 der Richtlinie lässt vereinfachend auch den bisherigen Prozentsatz zu.

**Einzelfall bei Verlängerung.** Keine feste Euro- oder Prozentgrenze für ein Ergänzungsgutachten. Bei Eingriffen in Tragwerk oder Nutzbarkeit Leistungsbeschreibung und aktualisierte Prognose einholen. Entfällt der Nachweis der kürzeren Dauer, ist Satz 1 der Ausgangspunkt. Vereinfachung und Übergang vorab klären.

**Fundstellen** · [H 7.3 und H 7.4 EStH, R 7.4 Abs. 9 Sätze 1–4 EStR](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html) · [§ 7 Abs. 4 EStG](https://www.gesetze-im-internet.de/estg/__7.html?level=1)

##### A6 – Teilverkauf nach zwei Erwerben

**Einzelfall**

Nur bei belegtem hälftigem Abgang aus beiden Erwerben verbleiben 50.000 € und 80.000 € Kostenbasis mit jeweils halber bisheriger AfA. Das sind keine Restwerte. Grundbuchhistorie, beide Erwerbsurkunden und Verkaufsvertrag müssen zeigen, welcher Anteil rechtlich identifizierbar übertragen wird. Eine bloße Zuordnungsklausel genügt dafür nicht sicher.

Für § 23 die Erwerbe getrennt und grundsätzlich anhand der bindenden Verpflichtungsgeschäfte prüfen. Derselbe nachgewiesene Verkaufsgegenstand ist maßgeblich. Eine allgemeine Quotenregel oder freie Auswahl folgt aus dem Urteil nicht.

**Fundstellen** · [BFH 27.06.2017, IX R 37/16, Gründe II.2](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE201710242/) · [BFH 08.04.2014, IX R 18/13](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE201410197/) · [§ 23 Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__23.html)

#### Block B – Dreijahresfrist und 15-%-Grenze

*Fragen 14 und 15 des Prüfberichts vom 01.11.2026*

Das BMF-Schreiben vom 26.01.2026 gilt in allen offenen Fällen. Abschnitt III behandelt die anschaffungsnahen Herstellungskosten in den Randnummern 54 bis 68.

##### B1 – Leistungszeitraum und Fristüberschreitung

**Trifft zu**

Taggenau ab dem tatsächlichen Übergang von Besitz, Gefahr, Nutzungen und Lasten rechnen. Erstrecken sich Arbeiten über das Fristende, zählen nur bis dahin erbrachte Bauleistungen. Auftrag, Rechnung, Abnahme oder Zahlung allein entscheiden die Fristzuordnung nicht.

Leistungsstand mit Aufmaß, Teilrechnungen, Bautagebuch oder Bestätigung des Unternehmens dokumentieren. Eine nachvollziehbare Schätzung ist zulässig. Keine pauschale zeitanteilige Verteilung, wenn die Arbeiten ungleichmäßig verlaufen.

**Fundstellen** · [BMF 26.01.2026, BStBl I S. 272, Rn. 62–63](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16) · [§ 9 Abs. 5 Satz 2 EStG](https://www.gesetze-im-internet.de/estg/__9.html) · [§ 6 Abs. 1 Nr. 1a EStG](https://usth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-6/paragraf-6.html)

##### B1a – Übergang am 01.03. um 0 Uhr

**Trifft zu**

Ist der Tagesbeginn tatsächlich maßgeblich, zählt der 01.03. mit. Letzter Tag ist der letzte Februartag drei Jahre später. Beispiel 01.03.2025 bis einschließlich 29.02.2028. Bei einem auslösenden Ereignis im Tagesverlauf kann die Fristberechnung anders ausfallen.

**Fundstellen** · [§ 187 Abs. 1 und 2 BGB](https://www.gesetze-im-internet.de/bgb/__187.html) · [§ 188 Abs. 2 BGB](https://www.gesetze-im-internet.de/bgb/__188.html) · [§ 108 Abs. 1 AO](https://www.gesetze-im-internet.de/ao_1977/__108.html) · [BMF Rn. 62](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16)

##### B1b – Material vor Fristende, Einbau danach

**Einzelfall**

Eine bloße Anlieferung belegt für sich noch keine erbrachte Bauleistung. Bei einem einheitlichen Werkauftrag würde ich nur dem belegten Baufortschritt zugehöriges Material erfassen. Das BMF entscheidet den reinen Lieferfall nicht ausdrücklich.

Erforderlich sind Auftrag, Liefer- und Einbaudatum, Zuordnung des Materials, Übergang der Verfügungsmacht und etwaige eigenständige Teilleistungen. Eigenbeschaffung und Eigenleistung separat prüfen.

**Fundstellen** · [BMF Rn. 63](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16)

##### B1c – Anwendbares Schreiben

**Trifft zu**

Das Schreiben vom 26.01.2026 ersetzt die Schreiben vom 18.07.2003 und 20.10.2017. Rn. 62–65 regeln die Frist einschließlich Rechtsnachfolge und Entnahme. Rn. 66–68 betreffen die Grenze und ihre nachträgliche Änderung.

**Fundstellen** · [BMF 26.01.2026, Anwendung auf S. 1 und Abschnitt III](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16)

##### B2 – Umfang, Erstattungen und Grenzwert

**Trifft zu**

Erfasste Baukosten ohne Umsatzsteuer nach Abzug zugehöriger Erstattungen mit 15 % der Gebäudeanschaffungskosten einschließlich zurechenbarer Nebenkosten vergleichen. Boden und eigenständige Wirtschaftsgüter aussondern. Bei 200.000 € wird die Grenze erst ab 30.000,01 € überschritten. Bei verschiedener Nutzung je selbständigem Gebäudeteil prüfen, bei teilentgeltlichem Erwerb nur für den entgeltlichen Teil.

Schönheitsreparaturen, verdeckte Altmängel und ggf. Kosten der Betriebsbereitschaft zählen mit. Erweiterungen und jährlich übliche Erhaltungsarbeiten bleiben außerhalb. Nachweislich erst später durch schuldhafte Dritte oder Zufall entstandene, zuvor nicht angelegte Substanzschäden sind ausgenommen. Eigenständige Aktivierungsgründe stets gesondert prüfen.

**Fundstellen** · [BMF Rn. 54–61, 66–69 und 77](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16) · [§ 255 Abs. 1 HGB](https://www.gesetze-im-internet.de/hgb/__255.html) · [Hessisches FG 18.06.2024, 10 K 1736/19](https://recht.nulegal.eu/rechtsprechung/fg-hessen/2024-06-18/10-k-1736-19)

#### Block B – WEG, Kaufpreis und Finanzierung

*Fragen 16, 17 und 23 des Prüfberichts vom 01.11.2026*

Für die Eigentumswohnung zählen die Kosten der erworbenen Einheit einschließlich ihres Anteils am Gemeinschaftseigentum. Finanzierungskosten werden getrennt beurteilt.

##### B3 – Instandsetzung aus laufendem Hausgeld

**Trifft zu**

Der zurechenbare Anteil an einer einschlägigen Bauleistung am Gemeinschaftseigentum gehört in die Prüfung. Das Hessische FG bezieht diese Arbeiten ausdrücklich ein. Dass die Finanzierung aus laufendem Hausgeld daran nichts ändert, folgt aus dem Leistungsbezug der Vorschrift. Der konkrete Zahlungsweg war keine gesonderte Entscheidungsfrage.

**Nachweisempfehlung.** Einzelabrechnung mit Kostenverteilung, Beschluss, aufgeschlüsselte Rechnung und Leistungszeitraum zusammenführen. Bei Entnahme aus der Rücklage zusätzlich die Zahlung an das Unternehmen dokumentieren. Eine Zuführung allein ist weder Bauleistung noch sofort abziehbarer Aufwand.

**Fundstellen** · [Hessisches FG 18.06.2024, 10 K 1736/19](https://recht.nulegal.eu/rechtsprechung/fg-hessen/2024-06-18/10-k-1736-19) · [BMF Rn. 55–63](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16) · [§ 16 Abs. 2 WEG](https://www.gesetze-im-internet.de/woeigg/__16.html) · [BFH 14.01.2025, IX R 19/24](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202510025/)

##### B4 – Kaufpreisaufteilung und Nebenkosten

**Trifft zu**

Eine ernsthafte, wirtschaftlich tragfähige Vertragsaufteilung ist grundsätzlich anzusetzen. Scheingeschäft, Missbrauch oder eine grundlegende Verfehlung der Wertverhältnisse schließen das aus. Sonst den Gesamtkaufpreis nach dem Verhältnis der gesondert ermittelten Verkehrswerte verteilen. Das Bewertungsverfahren muss zum Objekt passen.

Gemeinsame Erwerbsnebenkosten folgen dem Aufteilungsverhältnis. Direkt zurechenbare Kosten einzeln zuordnen. Kosten für die Bestellung einer Finanzierungsgrundschuld gehören grundsätzlich zu den Finanzierungskosten. Die BMF-Arbeitshilfe dient der Plausibilitätskontrolle.

**Fundstellen** · [BFH IX R 12/14](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE201510315/) · [BFH IX R 26/19, Rz. 17–19](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202010257/) · [BFH IX R 26/24](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202520322/) · [BMF-Arbeitshilfe, März 2026](https://www.bundesfinanzministerium.de/Content/DE/Downloads/Steuern/Berechnung-Aufteilung-Grundstueckskaufpreis.html) · [§ 255 Abs. 1 HGB](https://www.gesetze-im-internet.de/hgb/__255.html)

> **Empfehlung für die Warnung**
>
> Mehr als zehn Prozentpunkte absolute Differenz sind als interner Prüfanlass vertretbar. Eine gesetzliche Toleranz gibt es nicht. Auch geringere Differenzen prüfen, wenn Bodenwert, Gebäudezustand oder Grundstücksbesonderheiten auffallen. Beispiel 80 % statt 70 % ergibt genau zehn Punkte und löst bei „mehr als“ keine Warnung aus.

##### B5 – Zinsen im konkreten Bestand

**Einzelfall**

Die Angabe „nur erworbene Bestandsobjekte ohne eigene Herstellung“ ist noch ungeprüft. Bei ausschließlicher Finanzierung vermieteter Bestandskäufe ohne Herstellung kann die Aktivierung für diese Darlehen gesperrt werden. Zinsen sind insoweit Werbungskosten, wie die Valuta tatsächlich der Vermietung dient. Private Anteile sind auszusondern.

**Prüfen.** Darlehensliste, Auszahlungen und Zahlungswege, Nutzung, Umschuldungen sowie Anbauten, Dachausbauten und größere Umbauten je Objekt. Nur tatsächlich für Herstellung eingesetzte Mittel und Zinsen des Herstellungszeitraums kommen in Betracht. Der BFH entschied einen Fall ohne anfängliche Vermietungsabsicht und ließ die Behandlung schon abziehbarer Zinsen offen. Keine doppelte Berücksichtigung.

**Fundstellen** · [§ 9 Abs. 1 Satz 3 Nr. 1 EStG](https://www.gesetze-im-internet.de/estg/__9.html) · [§ 255 Abs. 3 HGB](https://www.gesetze-im-internet.de/hgb/__255.html) · [BFH IX R 2/12, Gründe II.3](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE201210166/) · [H 21.2 EStH zu Bauzeitzinsen](https://amtliche-handbuecher.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/f-Vermietung-und-Verpachtung-21/Paragraf-21/inhalt.html)

#### Block C – Ergänzung einer Einbauküche

*Fragen 12 und 13 des Prüfberichts vom 01.11.2026*

Für die moderne einheitliche Einbauküche hat der BFH zehn Jahre Nutzungsdauer anerkannt. Eine vollständige Erneuerung beginnt eine neue Abschreibung.

##### C1 – Ergänzung im Januar

**Trifft zu**

Nach sechs Jahren bleiben 4.000 € von 10.000 €. Der Zugang von 2.000 € verteilt sich mit dem Restwert auf die vier verbleibenden Jahre. Das Ende bleibt Dezember 2036.

**Fundstellen** · [BFH 03.08.2016, IX R 14/15](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/pdf/STRE201610271?type=1646225765#page=1) · [H 7.3 und H 7.4 EStH „Nachträgliche Anschaffungs- oder Herstellungskosten“](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html)

| Prüfgröße | Zugang Januar 2033 | Zugang Oktober 2033 |
| --- | --- | --- |
| Restwert am 01.01. | 4.000 € | 4.000 € |
| Zugang / Restdauer | 2.000 € / 48 Monate | 2.000 € / 48 Monate |
| AfA 2033 bis 2036 | je 1.500 € | je 1.500 € |
| Restwert Ende 2036 | 0 € | 0 € |

##### C2 – Beginn erst im Zugangsmonat

**Trifft nicht zu**

Für dasselbe Wirtschaftsgut werden nachträgliche Anschaffungs- oder Herstellungskosten bei der Jahres-AfA so behandelt, als seien sie zu Jahresbeginn angefallen. Auch beim Zugang im Oktober ergibt sich daher (4.000 € + 2.000 €) / 48 = 125 € je Monat für das gesamte Jahr. Bereits gebuchte AfA des Jahres verrechnen.

**Fundstellen** · [R 7.4 Abs. 9 Sätze 1 und 3 EStR](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html) · [§ 7 Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__7.html?level=1)

##### C3 – Aktivierung und geringwertige Teile

**Einzelfall**

Es gibt keine allgemeine Betrags- oder Prozentgrenze. Gleichwertiger Ersatz eines defekten Teils ist regelmäßig Erhaltung. Eine Erweiterung oder wesentliche Verbesserung kann nachträgliche Herstellungskosten begründen. Ein unselbständiges Teil ist kein eigenes geringwertiges Wirtschaftsgut (GWG). Benötigt werden Funktion vorher und nachher, Einbauart, Rechnung und eigenständige Nutzbarkeit.

**Fundstellen** · [§ 255 Abs. 1–2 HGB](https://www.gesetze-im-internet.de/hgb/__255.html) · [BFH IX R 14/15, Rz. 30](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/pdf/STRE201610271?type=1646225765#page=1) · [§ 6 Abs. 2 EStG](https://usth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-6/paragraf-6.html)

##### C4 – Ergänzung bei Restwert null

**Einzelfall**

Fortgesetzte Nutzung und Restwert null schließen sich nicht aus. Bei integrierter aktivierungspflichtiger Ergänzung die verbleibende Nutzungsdauer neu schätzen und den Zugang darüber abschreiben. Reparatur sofort abziehen, ein neues selbständiges Wirtschaftsgut separat behandeln. Erforderlich sind Zustand, Weiterverwendungsplan und Teileliste.

**Fundstellen** · [R 7.4 Abs. 9 EStR](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html) · [§ 7 Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__7.html?level=1)

##### C5 – GWG bis 800 € ohne Sammelposten

**Trifft zu**

Bei selbständig nutzbaren, beweglichen und abnutzbaren Gegenständen besteht das Wahlrecht bis einschließlich 800 € nach Abzug enthaltener Umsatzsteuer für den Grenztest. Ohne Vorsteuerabzug umfasst der Sofortabzug den Bruttobetrag. § 9 verweist nur auf § 6 Abs. 2 Sätze 1–3, der Sammelposten nach Abs. 2a entfällt.

**Fundstellen** · [§ 9 Abs. 1 Satz 3 Nr. 7 Satz 2 EStG](https://www.gesetze-im-internet.de/estg/__9.html) · [§ 6 Abs. 2 und 2a EStG](https://usth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-6/paragraf-6.html) · [§ 9b Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__9b.html)

#### Block D – Welche Jahre sind zu korrigieren?

Bei einer Überschreitung wechselt die steuerliche Behandlung aller erfassten Aufwendungen. Die ursprünglichen Hausgeldzahlungen bleiben dokumentiert.

##### D1 – Anteil aus den Werbungskosten herausnehmen

**Trifft zu**

Den bereits sofort abgezogenen Anteil stornieren und den aktivierungspflichtigen Betrag der Gebäude-AfA zuordnen. Das gilt für sämtliche einbezogenen Kosten, einschließlich früherer Jahre. Nur den übersteigenden Betrag oder den letzten WEG-Posten umzubuchen wäre falsch. Bereits aktivierte Beträge nur einmal ansetzen.

**Fundstellen** · [§ 6 Abs. 1 Nr. 1a EStG](https://usth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-6/paragraf-6.html) · [§ 9 Abs. 5 Satz 2 EStG](https://www.gesetze-im-internet.de/estg/__9.html) · [BMF Rn. 66–68](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16)

##### D2 – Ein einziges maßgebliches Buchungsjahr

**Einzelfall**

Für die Frist zählt die erbrachte Bauleistung. Den Sofortabzug in dem Jahr berichtigen, in dem er tatsächlich angesetzt wurde. Bei der AfA zählt das Entstehungsjahr der Kosten, im Regelfall ab dessen Beginn, mit der Erwerbsgrenze aus E2. Die Jahresabrechnung dient als Nachweis.

Benötigt werden bisherige Steueransätze, Hausgeldzahlungen, Leistungsstände, WEG-Zahlung, Abrechnung und Kostenverteilung. Bei einer Rücklage ist die Einzahlung selbst noch kein abzugsfähiger Posten.

**Fundstellen** · [BMF Rn. 62–63 und 68](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16) · [§ 11 Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__11.html) · [R 7.4 Abs. 9 Satz 3 EStR](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html) · [BFH IX R 19/24](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202510025/)

##### D3 – Nettobetrag auch für die Aktivierung

**Trifft nicht zu**

Für den Grenzvergleich gilt der anteilige Nettobetrag. Zur AfA-Basis gehört zusätzlich die nicht abziehbare Umsatzsteuer. Den gültigen Verteilungsschlüssel und zugehörige Erstattungen berücksichtigen. Bei einer Sammelzeile „Instandhaltung“ Maßnahmenliste, Rechnungen, Steuersätze und Leistungsstände anfordern. Pauschale nicht ungeprüft aktivieren.

**Fundstellen** · [§ 9b Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__9b.html) · [§ 16 Abs. 2 WEG](https://www.gesetze-im-internet.de/woeigg/__16.html) · [BMF Rn. 63 und 67–69](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16)

##### D4 – Korrektur auf ein Jahr beschränken

**Trifft nicht zu**

Späteres Über- oder Unterschreiten ist nach der Finanzverwaltung ein rückwirkendes Ereignis. Betroffene frühere Bescheide sind nach § 175 Abs. 1 Satz 1 Nr. 2 AO zu korrigieren. Den AfA-Verlauf der Folgejahre neu bilden. Unbeteiligte Hausgeldpositionen bleiben unverändert.

**Fundstellen** · [BMF Rn. 68](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16) · [§ 175 AO](https://www.gesetze-im-internet.de/ao_1977/__175.html)

> **Rechentest · Erwerb im Januar, 2 % AfA, 19 % Umsatzsteuer, kein Vorsteuerabzug**
>
> Gebäude 200.000 €. Im ersten Jahr 28.000 € netto für Reparaturen, im zweiten Jahr 2.500 € netto anteilige WEG-Arbeiten. 30.500 € liegen über 30.000 €. Die Basis steigt im ersten Jahr um 33.320 € und im zweiten um weitere 2.975 €. Zusätzliche AfA im ersten Jahr 666,40 €, ab dem zweiten 725,90 € jährlich. Bei 500 € zugehöriger Nettoerstattung im dritten Jahr bleiben genau 30.000 €. Die Umqualifizierung entfällt, soweit keine anderen Aktivierungsgründe bestehen.

#### Block E – Baumaßnahmen über Zeitgrenzen

Die folgenden Ergebnisse setzen lineare AfA und eine fortbestehende Vermietungsabsicht voraus. Ein neu geschaffenes Wirtschaftsgut hat einen eigenen AfA-Beginn.

##### E1 – Nachträgliche Kosten von Oktober bis März

**Trifft zu**

Bei echten nachträglichen Herstellungskosten am selben, bereits abschreibbaren Gebäude ist der im jeweiligen Jahr entstandene Betrag grundsätzlich ab Jahresbeginn einzubeziehen. Den bis 31.12. wirtschaftlich entstandenen Aufwand belegen und den übrigen Teil dem Folgejahr zuordnen. Die Abnahme im März entscheidet nicht allein.

**Abgrenzung.** Abschlagszahlungen oder bloße Bestellungen reichen nicht aus. Bei erstmaliger Herstellung oder einem anderen Wirtschaftsgut beginnt die AfA grundsätzlich mit Fertigstellung. Bei Zweifeln Vertrag, Aufmaße, Jahresabgrenzung und Nutzbarkeit prüfen.

**Fundstellen** · [R 7.4 Abs. 1, Abs. 9 Sätze 1, 3–4 und H 7.4 EStH](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html) · [§ 255 Abs. 2 HGB](https://www.gesetze-im-internet.de/hgb/__255.html) · [Ergänzend HHR zu § 7a, Anm. 14](https://www.steuerberater-center.de/media/EStG_007a_304_06-2021_komplett.pdf#page=12)

##### E2 – Beginn am 1. Januar vor eigenem Erwerb

**Trifft nicht zu**

Für den am 01.07. angeschafften, sofort vermieteten Anteil sind grundsätzlich sechs Zwölftel der Jahres-AfA auf die erhöhte Basis anzusetzen. Bei nachträglichen Kosten vom 15.10. entsteht weder eine AfA vor Erwerb noch ein eigener Beginn im Oktober. Das folgt aus dem Zusammenspiel von Erwerbsbeginn und Jahresregel.

Bei 10.000 € zusätzlichen Herstellungskosten und 2 % sind das 100 € zusätzliche AfA im Erwerbsjahr. Ein abweichender Zeitpunkt der Betriebsbereitschaft oder ein neues Wirtschaftsgut erfordert eine eigene Prüfung.

**Fundstellen** · [§ 7 Abs. 1 Satz 4 und Abs. 4 EStG](https://www.gesetze-im-internet.de/estg/__7.html?level=1) · [R 7.4 Abs. 1–2 und Abs. 9 Satz 3 EStR](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-7/paragraf-7.html) · [§ 11c Abs. 1 EStDV](https://www.gesetze-im-internet.de/estdv_1955/__11c.html)

##### E3 – Arbeiten vor dem wirtschaftlichen Übergang

**Einzelfall**

Vor Anschaffung getätigte Aufwendungen fallen nicht in die 15-%-Regel. Sie können Erwerbsgegenleistung, Kosten der Betriebsbereitschaft, Herstellungskosten oder vorweggenommene Werbungskosten sein. Ohne zurechenbaren Vermietungszusammenhang kommt kein Werbungskostenabzug in Betracht.

Benötigt werden Kauf- und Werkvertrag, Auftraggeber, Kostenschuldner, etwaige Verkäuferpflichten, Zugang zum Objekt, Zustand, Leistungsaufteilung und Nachweis der Vermietungsabsicht. Zahlung durch den Käufer allein entscheidet nichts.

**Fundstellen** · [BFH 28.04.2020, IX B 121/19](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/pdf/STRE202050137?type=1646225765#page=1) · [§ 255 Abs. 1–2 HGB](https://www.gesetze-im-internet.de/hgb/__255.html) · [BMF Abschnitte I–III](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16)

##### E4 – Verteilungsdauer je Maßnahme frei festlegen

**Trifft nicht zu**

Größere Erhaltungsaufwendungen an Privatgebäuden mit mehr als 50 % Wohnnutzfläche können ab dem Zahlungsjahr gleichmäßig über zwei bis fünf Jahre verteilt werden. Je Objekt und Zahlungsjahr einen Zeitraum führen. Eine freie Einzelwahl für jede Rechnung desselben Jahres ist nicht gesichert. Miteigentümer desselben Objekts müssen einheitlich wählen.

Die ausgeübte Wahl grundsätzlich fortführen. Änderungen hängen von der verfahrensrechtlichen Lage ab. Verkauft einer seinen gesamten Miteigentumsanteil, ist nach der anteiligen Auslegung sein Rest im Verkaufsjahr abziehbar. Die anderen führen ihre Anteile fort. Erforderlich sind bisherige Verteilung, Quoten und Übertragungsvertrag.

**Fundstellen** · [§ 82b Abs. 1–3 EStDV](https://www.gesetze-im-internet.de/estdv_1955/__82b.html) · [R 21.1 Abs. 6 und H 21.1 EStH](https://amtliche-handbuecher.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/f-Vermietung-und-Verpachtung-21/Paragraf-21/inhalt.html) · [HHR, Anhang 5 zu § 7a, Anm. 13–14, 25](https://www.steuerberater-center.de/media/EStG_0007a-anh_193_07-2001.pdf#page=18)

#### Block E – Zuschüsse, Umlagen und Vorsteuer

Jeder Geldfluss braucht einen Bezug zur ursprünglichen Ausgabe und zur einzelnen Maßnahme. Für die steuerliche Zuordnung sind zusätzlich Zweck und Zeitpunkt entscheidend.

##### E5 – Erstattungen, Zuschüsse und Versicherungen

**Einzelfall**

Die beschriebene Jahreslogik passt für typische Zuschüsse zu sofort abziehbarer Erhaltung oder Schuldzinsen. Im Abzugsjahr mindern sie den Aufwand, bei späterer Zahlung liegen regelmäßig Einnahmen im Zuflussjahr vor. Für andere Zahlungen ist zuerst der Rechtsgrund festzustellen.

**Fundstellen** · [R 21.5 Abs. 1–3 und H 21.2 EStH](https://amtliche-handbuecher.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/f-Vermietung-und-Verpachtung-21/Paragraf-21/inhalt.html) · [BMF Rn. 67–68](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-01-26-instandsetzung-modernisierung-gebaeude.pdf?__blob=publicationFile&v=5#page=16) · [§ 11 EStG](https://www.gesetze-im-internet.de/estg/__11.html)

| Zahlungsgrund | Folge für die Jahresübersicht |
| --- | --- |
| Baukostenzuschuss | Bei einem echten Herstellungskostenzuschuss grundsätzlich ab dem Bewilligungsjahr die AfA-Basis mindern. Eine Gegenleistung für Mietpreisbindung kann Mieteinnahme sein. |
| Laufende Verteilung nach § 82b | Im Zuflussjahr den offenen Aufwand mindern und den Rest gleichmäßig auf die verbleibenden Jahre verteilen. Übersteigende Beträge sind Einnahmen. |
| Versicherungsleistung | Mietausfall und Ersatz von abgezogenen Kosten von reinem Substanzersatz trennen. Frühere außergewöhnliche AfA prüfen, etwa nach BFH IX R 1/14. |
| 15-%-Prüfung | Zugehörige Erstattung zusätzlich dem Prüfvorgang zuordnen. Bei Grenzwechsel die Vorjahre nach D4 prüfen. Doppelzählung vermeiden. |

**Benötigt** werden Bewilligungsbescheid oder Versicherungsabrechnung, Zweck, Empfänger, Bewilligungs- und Zuflussdatum sowie die bisherige Behandlung der Ausgabe.

##### E6 – Sonderumlage für spätere Baumaßnahmen

**Trifft zu**

Bei einer vorab eingesammelten Bauumlage entscheidet die tatsächliche Verwendung. Abziehbare Erhaltung grundsätzlich im Jahr der Verausgabung durch die WEG berücksichtigen. Bei Herstellung gelten die AfA-Regeln. Eine bloße Umbuchung in die Rücklage genügt nicht.

Bei einer Nachfinanzierung bereits bezahlter Rechnungen oder einem Eigentümerwechsel sind Beschluss, Zahlungsnachweise, Kostenanteil und Erwerbsvertrag gesondert zu prüfen.

**Fundstellen** · [BFH IX R 19/24 zur Rücklage](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202510025/) · [FG Niedersachsen 28.06.2005, 13 K 613/03 zur Sonderumlage](https://www.steuer-telex.de/doc/sonderumlage-bei-wohnungseigentuemergemeinschaften-als-werbungskosten-1093441) · [§ 11 EStG](https://www.gesetze-im-internet.de/estg/__11.html)

##### E7 – Nicht abziehbare Vorsteuer

**Trifft zu**

Bei steuerfreier Wohnraumvermietung ohne Vorsteuerabzug gehören nicht abziehbare Umsatzsteuerbeträge zu den jeweiligen Anschaffungs- oder Herstellungskosten bzw. zum Bruttoaufwand. Für den 15-%-Test und die GWG-Grenze bleibt es bei der Nettoprüfung. Bei Mischnutzung den abziehbaren Anteil ermitteln.

**Fundstellen** · [§ 9b Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__9b.html) · [§ 4 Nr. 12 Buchst. a UStG](https://www.gesetze-im-internet.de/ustg_1980/__4.html) · [§ 15 Abs. 2 und 4 UStG](https://www.gesetze-im-internet.de/ustg_1980/__15.html) · [§ 6 Abs. 1 Nr. 1a und Abs. 2 EStG](https://usth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-6/paragraf-6.html)
