# Schriftliche Antwort der Steuerberatung vom 15.12.2026 auf die elf Steuerfragen, abgeglichen mit DE

**Projekt:** Vermieter Cockpit DE
**Datum:** 15.12.2026
**Fachperson (Funktion, ohne Namen):** Steuerberatung. Der Projektinhaber hat das Dokument am 15.12.2026 im Chat übergeben („Bitte als Antworten auf die Steuerfragen einloggen!“) und auf die Frage, ob es die Antwort der Steuerberatung ist, geantwortet: „Ja“.
**Form der Bestätigung:** schriftlich, ein Dokument „Steuerrecherche zum Vermieter-Cockpit“ (Markdown, 85 Zeilen). Es unterscheidet selbst „gut belegt“ von „plausiblen Auslegungen“ und sagt: „Ein Live-Abgleich der amtlichen Texte war in dieser Sitzung technisch nicht möglich.“ Ausgangspunkt ist der Prüfbericht vom 01.11.2026.
**Umfang:** die elf Fragen A1 bis D1 der Gesprächsvorlage (hier R-A1 bis R-D1), d. h. Prüfbericht Fragen 8, 9, 11, 12, 14 bis 18 und 23 sowie `beratungsfragen.md` §1 bis §4 und §10.
**Datei:** SHA-256 `1f64f51420fa942e2b9c47f7e56f0dcadd6a5c779da7cbd5f982f7eee1b52e7e`; aufbewahrt beim Projektinhaber, **nicht** im Repository (`api-design.md` §60A, A5; [`../development/freigabe-afa-erfassung.md`](../development/freigabe-afa-erfassung.md), „How a stage is released“ 3). Ablageort: beim Projektinhaber, nachzutragen.
**Bezug:** [`beratungsfragen.md`](beratungsfragen.md), [`recherche-2026-12-13.md`](recherche-2026-12-13.md), [`verification-checklist.md`](verification-checklist.md), [`pruefbericht-2026-11-01.md`](pruefbericht-2026-11-01.md)

> **Einordnung:** Schriftliche Antwort der Steuerberatung, laut Projektinhaber (15.12.2026). Sie bestätigt **schriftlich**, was sie selbst „gut belegt“ nennt; was sie „plausibel“, „wahrscheinlich“ oder „Einzelfall“ nennt oder offenlässt, gilt hier als **nicht** bestätigt. Die Prüfliste trägt die schriftliche Bestätigung in den Zeilen A1, A2, A2a, A2b, A3, A4, B7 und B8 nach, je mit dem bestätigten Umfang. Fundstellen, die die Antwort selbst nicht am amtlichen Text geprüft hat, bleiben **VERIFY** (Abschnitt 4). Diese Notiz ändert **keine** Regelversion, **keinen** gepinnten Hash, **keinen** Schalter und hakt **keinen** Punkt des Freigabeprotokolls ab; die Folgen für P1 und P5 bis P8 und für §59G sind Vorschläge (Abschnitt 3). Die produktive AfA-Erfassung bleibt deaktiviert. Alle Zahlen sind die erfundenen Beispielwerte der Antwort; personenbezogene Daten enthält die Notiz nicht.

Die Antwort behandelt dieselben elf Fragen wie die Rechercheauswertung vom 13.12.2026. Wie dort heißen sie hier **R-A1** bis **R-D1**, weil A1 usw. in der Prüfliste andere Zeilen sind. Der Wortlaut bleibt außerhalb des Repositorys; unten steht je Frage eine Zusammenfassung.

Einordnung der Antwort, hier übernommen: **gut belegt** = Gesetz, BFH oder Verwaltungsanweisung tragen die Aussage; **plausibel** = nachvollziehbare Auslegung ohne eindeutige Fallentscheidung; **Einzelfall** = abhängig von den konkreten Verhältnissen.

---

## 1. Die elf Antworten, abgeglichen mit DE

Je Frage: die Antwort in Kürze, ihre Einordnung, ob sie mit DE, dem Prüfbericht vom 01.11.2026 und der Recherche vom 13.12.2026 übereinstimmt, und welche offene Frage sie berührt. „Folge“ ist ein **Vorschlag**; entschieden ist davon nichts.

### R-A1. Warnschwelle der Kaufpreisaufteilung (`beratungsfragen.md` §2)

- **Antwort:** Zehn Prozentpunkte sind als interner Anlass zur Sichtprüfung vertretbar; eine steuerliche Toleranzschwelle dieser Höhe ergibt sich aus den Quellen nicht. Eine symmetrische Warnung ist als Datenprüfung plausibel. Für die Würdigung zählt die Qualität des Vergleichswerts (typisierte BMF-Berechnung gegen objektbezogenes Gutachten). Einordnung: wahrscheinliche Antwort.
- **DE heute:** `DE_LAND_BUILDING_PLAUSIBILITY@1` warnt ab 10 Prozentpunkten in beide Richtungen und zeigt seit §58Y (VC-X-99) die relative Abweichung des Bodenwerts mit Richtung informativ daneben; die Vergleichsbewertung trägt eine Quelle.
- **Abgleich:** Stützt die heutige Warnung als Prüfanlass. Anders als die Recherche vom 13.12.2026 schlägt die Antwort **keine** Umstellung auf die relative Abweichung vor; sie nennt aber auch keine Zahl. Die Nachfrage in §2 (relative Schwelle, Gewicht der Herkunft des Vergleichswerts, ab wann ein Gutachten) bleibt offen.
- **Folge (Vorschlag):** Abschnitt 3, P1.

### R-B1. Dreijahresfrist (`beratungsfragen.md` §1)

- **Antwort:** Maßgeblich ist der Übergang des wirtschaftlichen Eigentums, taggenau; entscheidend sind die innerhalb der Frist tatsächlich erbrachten Bauleistungen. Bei fristüberschreitenden Maßnahmen zählt der Teil innerhalb der Frist, belegt durch Teilrechnungen, Aufmaße, Bautagebuch oder eine Aufteilung durch den Auftragnehmer, besser als eine pauschale Verteilung nach Kalendertagen; sonst eine dokumentierte Schätzung. Einordnung: gut belegt.
- **Abgleich:** Stimmt mit dem Prüfbericht (Fragen 14–16), der Recherche vom 13.12.2026 und DE überein. Teilweise beantwortet ist die Nachfrage zur **Schätzmethode**: Belege des Leistungsstands vor Zeitanteil. Offen bleiben das Fristende bei einem Übergang „zum TT.MM., 0:00 Uhr“ und der Fall „Material vor, Einbau nach Fristende“.
- **Fundstelle, Widerspruch:** Die Antwort zitiert **BMF 20.10.2017, BStBl I S. 1447**. Nach der Recherche vom 13.12.2026 ist dieses Schreiben durch das BMF-Schreiben vom 26.01.2026 ersetzt; §58B und Prüfliste A2a zitieren deshalb seit der Entscheidung vom 13.12.2026 (P2) das neue Schreiben. Welche Fundstelle gilt, ist am Original zu prüfen (**VERIFY**, Abschnitt 4); inhaltlich stellen beide auf die Durchführung ab.
- **Folge (Vorschlag):** keine Änderung an DE; die Fundstelle bleibt wie mit P2 entschieden.

### R-B2. Die 15-%-Grenze (`beratungsfragen.md` §1)

- **Antwort:** Aufwendungen ohne Umsatzsteuer über das ganze Fenster, Erstattungen mindern; Vergleichsgröße sind die Anschaffungskosten des Gebäudes **einschließlich der dem Gebäude zuzurechnenden Erwerbsnebenkosten**, ohne Grund und Boden; „mehr als 15 %“ (Basis 200.000 €: Grenze 30.000 €, genau 30.000 € lösen nicht aus); über der Grenze werden die erfassten Aufwendungen insgesamt Herstellungskosten. Erweiterungen und jährlich üblicherweise anfallende Erhaltungsarbeiten sind ausgenommen; ein nach Erwerb neu entstandener Schaden ist gesondert zu prüfen. Einordnung: gut belegt.
- **Abgleich:** Stimmt mit dem Prüfbericht (Frage 20), der Recherche vom 13.12.2026 und DE überein (`DE_ANSCHAFFUNGSNAHE@1`: strikt „mehr als“, Kaufpreis plus aktive Nebenkosten ohne Finanzierungskosten). Damit ist die Nachfrage zur **Vergleichsbasis** in §1 schriftlich beantwortet. Offen bleiben die **einzelnen Positionen** (KfW/BAFA, Eigenleistung, Planungskosten, Küche, Inventar, Außenanlagen) und der neu genannte Fall des nach Erwerb entstandenen Schadens.
- **Folge (Vorschlag):** keine Änderung an DE. Der nach Erwerb entstandene Schaden als zusätzliche Frage an die Kanzlei (§1).

### R-B3. WEG-Instandsetzung aus Hausgeld (`beratungsfragen.md` §1)

- **Antwort:** Zuführungen zur Erhaltungsrücklage wirken erst bei Verwendung durch die WEG (BFH IX R 19/24, gut belegt). Den Eigentümeranteil einer tatsächlich erbrachten Instandsetzung am Gemeinschaftseigentum in die 15-%-Prüfung aufzunehmen, auch wenn sie aus laufendem Hausgeld bezahlt wird, ist plausibel; das Rücklagenurteil entscheidet den Hausgeldfall nicht unmittelbar. Nachweis: Jahresabrechnung mit Eigentümeranteil, Einzelrechnung, Leistungszeitraum; ohne sie den Fall zur Prüfung markieren. 15-%-Prüfung und Abzugsjahr sind getrennte Fragen.
- **Abgleich:** Stimmt mit dem Prüfbericht und mit DE überein (§58M, Migration 0068: die beurteilten Kostenzeilen zählen, datiert nach der Leistung; ohne Leistungsdaten manuelle Prüfung). Die Nachfrage zu **rücklagenfinanzierten** WEG-Maßnahmen (Bauleistung oder Verausgabung als Zeitpunkt für die Frist?) beantwortet die Antwort nicht ausdrücklich; sie stellt für die 15-%-Prüfung auf Art der Maßnahme und Leistungszeitpunkt ab.
- **Folge (Vorschlag):** keine.

### R-B4. Vertragliche Aufteilung und Erwerbsnebenkosten (`beratungsfragen.md` §2)

- **Antwort:** Eine ernsthaft vereinbarte, wirtschaftlich haltbare Aufteilung ist grundsätzlich zu berücksichtigen; sonst gesonderte Bewertung und Verteilung nach dem Verhältnis der Werte. Die BMF-Arbeitshilfe ist Orientierung und ersetzt im Streitfall keine objektbezogene Wertermittlung. Gemeinsame Erwerbsnebenkosten nach Kaufpreisanteilen, direkte Zuordnung vorrangig; Finanzierungskosten gesondert. Einordnung: gut belegt.
- **Abgleich:** Stimmt mit dem Prüfbericht und DE überein (Nebenkosten nach Anteilen, Finanzierungskosten nicht in der Basis). Zu § 6f EStG, zur mitübernommenen Erhaltungsrücklage und zum Sachwertverfahren sagt die Antwort nichts; diese Teile der Nachfrage in §2 bleiben offen. P3 (§ 6f EStG) bleibt „warten“.
- **Folge (Vorschlag):** keine.

### R-B5. Bauzeitzinsen (`beratungsfragen.md` §10)

- **Antwort:** Einzelfall. Schuldzinsen mit Vermietungsbezug sind grundsätzlich Werbungskosten, auch vor dem ersten Mietzufluss; für nachweislich zur Herstellung eingesetztes Fremdkapital im Herstellungszeitraum kommt eine Einbeziehung in die Herstellungskosten in Betracht (§ 255 Abs. 3 S. 2 HGB als handelsrechtlicher Rahmen, keine pauschale steuerliche Regel). Derselbe Betrag nie zugleich Werbungskosten und AfA; eine freie Wahl nach Buchungskategorie wäre „fachlich zu weitgehend“.
- **Abgleich:** Stimmt mit DE überein (§59E: bei Abziehbarkeit keine Aktivierung, aktiviert nur der Gebäudeanteil im Herstellungszeitraum mit Belegen). Die Frage in §10, ob **im Bestand** ein Ausnahmefall vorliegt, ist eine Tatsachenfrage zum Bestand und bleibt offen.
- **Folge (Vorschlag):** keine.

### R-C1. Kürzere Nutzungsdauer bei späterem Gutachten (`beratungsfragen.md` §4)

- **Antwort:** Grundsatz gut belegt (§ 7 Abs. 4 S. 2 EStG; BFH IX R 25/19, IX R 14/23): maßgeblich ist, welchen Zustand das Gutachten für welchen **Stichtag** belegt, nicht sein Erstellungsdatum. Aus dem Erstellungsdatum folgt **weder automatisch der Januar dieses Jahres als Umstellungszeitpunkt** noch eine rückwirkende Änderung bestandskräftiger Bescheide; ob frühere Jahre änderbar sind, ist verfahrensrechtlich zu prüfen. Für einen unterjährigen Nachweis ohne eindeutigen Stichtag gibt es keine allgemeine Januarregel. Rechnerische und steuerlich berücksichtigte AfA getrennt ausweisen; unterlassene AfA nicht ohne Weiteres als Sammelbetrag nachholbar; überhöhte Abzüge können das Restvolumen mindern; **keine universelle Restwertformel**. Umstellungsjahr und abweichender Restwert: offen.
- **Abgleich:** Bestätigt die Recherche vom 13.12.2026 im Grundsatz (Stichtag, Verfahrensrecht). **Sie stützt zwei Entscheidungen vom 02.11.2026 nicht** (`api-design.md` §59G, offene Fragen 2 und 11): die Umstellung ab Januar des Nachweisjahres und die Restwertregel bei abweichend erklärter AfA. Beide sind nach `freigabe-afa-erfassung.md` für Stufe 3 **schriftlich** zu bestätigen; die Antwort bestätigt sie nicht und spricht eher gegen eine feste Januarregel (Abschnitt 3). Der getrennte Ausweis entspricht DE heute (`DECLARED_AFA_DIFFERS`, kein stiller Ansatz).
- **Folge (Vorschlag):** keine Änderung an DE und an §59G. siehe Abschnitt 3 (P5, §59G Fragen 2 und 11); Stufe 3 bleibt ohne die schriftliche Bestätigung gesperrt.

### R-C2. Nachträgliche Herstellungskosten bei kürzerer Nutzungsdauer (`beratungsfragen.md` §4)

- **Antwort:** Plausibel: Restwert und nachträgliche Herstellungskosten gemeinsam über die maßgebliche Restnutzungsdauer verteilen (R 7.4 Abs. 9 EStR); zu klären bleibt, ob die Maßnahme die Nutzungsdauer verändert hat; ein eigener Einbau kann gesondert zu beurteilen sein.
- **Abgleich:** Stimmt mit dem Prüfbericht (Fragen 6, 9) und der Recherche vom 13.12.2026 überein. Die Frage nach der **Neuschätzung** der Restnutzungsdauer (P6) beantwortet sie nicht; sie nennt sie als zu klären.
- **Folge (Vorschlag):** Abschnitt 3, P6.

### R-C3. Teilverkauf nach mehreren Erwerben (`beratungsfragen.md` §4)

- **Antwort:** Plausible Rechenannahme, rechtlich nicht abschließend belegt: anteilige Kürzung beider Erwerbe (synthetisch: 100.000 € und 160.000 € → 50.000 € und 80.000 € als fortgeführte ursprüngliche Bemessungsgrundlagen; die anteilig bisher abgezogene AfA ist je Erwerb zusätzlich zu berücksichtigen, 130.000 € sind deshalb kein steuerlicher Restwert). Kaufvertrag und dingliche Zuordnung können entscheiden; eine Primärquelle für eine allgemeine Zuordnungsregel fehlt.
- **Abgleich:** Stimmt mit dem Prüfbericht (Frage 11, mündlich bestätigt) und mit DE überein (anteilig, getrennte AfA-Historien). Die schriftliche Bestätigung und die Voraussetzungen einer gezielten Zuordnung bleiben offen.
- **Folge (Vorschlag):** keine; P7 bleibt „nein“.

### R-C4. Einbauküche und spätere Ergänzung (`beratungsfragen.md` §4)

- **Antwort:** Grundfall gut belegt: eine vollständig erneuerte Einbauküche ist ein einheitliches bewegliches Wirtschaftsgut, zehn Jahre linear ab Anschaffungsmonat (BFH IX R 14/15). Bei einer Ergänzung zuerst klären: Teil der bestehenden Küche, eigenes Wirtschaftsgut oder Wiederherstellung. Ist sie aktivierungspflichtig, Teil der Küche und bleibt die Restnutzungsdauer unverändert, ist Restbuchwert plus Zugang über die Restnutzungsdauer plausibel (synthetisch, Zugang zum Jahresbeginn: 4.000 € + 2.000 € über vier Restjahre = 1.500 € je Jahr). Ein unterjähriger Zugang ist zusätzlich zu prüfen; eine allgemeine Monatsregel folgt aus dem Urteil nicht.
- **Abgleich:** Grundfall stimmt mit dem Prüfbericht (Fragen 12, 13) und DE überein. Der Rechenweg der Ergänzung deckt sich mit dem der Recherche vom 13.12.2026, setzt aber eine **unveränderte** Restnutzungsdauer und einen Zugang **zum Jahresbeginn** voraus (die Recherche vom 13.12.2026 rechnete mit einer neu geschätzten Restnutzungsdauer und dem 1.1. des Ergänzungsjahres). Offen bleiben: wann eine Ergänzung wesentlich ist, und der unterjährige Zugang.
- **Folge (Vorschlag):** Abschnitt 3, P8.

### R-D1. Zehn-Tage-Regel bei längeren Zinsintervallen (`beratungsfragen.md` §3)

- **Antwort:** Wahrscheinlich anwendbar, sofern die Zinsen regelmäßig wiederkehren: § 11 EStG setzt kein monatliches Intervall voraus. Zahlung **und** Fälligkeit müssen im Zehn-Tage-Zeitraum liegen (BFH X R 2/21), dazu die wirtschaftliche Zugehörigkeit zum angrenzenden Jahr. Nachweise: Darlehensvertrag oder Zahlungsplan, Zinsabrechnung, Zahlungsbeleg; bei gemischter Rate der Zinsanteil gesondert. Eine unmittelbare BFH-Entscheidung zu längeren Intervallen liegt nicht vor.
- **Abgleich:** Stimmt mit dem Prüfbericht (Frage 18), der Recherche vom 13.12.2026 und `DE_CASH_TIMING@1` überein (Jahreswechsel nur mit erfasster Fälligkeit). Die Sonderfälle der Nachfrage in §3 (Zinsperioden über den Jahreswechsel, Bankarbeitstag-Klausel, SEPA-Lastschrift, Jahresbescheinigung oder Kontoauszug) beantwortet sie nicht.
- **Folge (Vorschlag):** keine.

---

## 2. Zusammenfassung

- **Schriftlich bestätigt (gut belegt):** R-B1 (Frist, Leistungskriterium, Teil innerhalb der Frist), R-B2 (15-%-Grenze einschließlich der Vergleichsbasis mit den Erwerbsnebenkosten des Gebäudes), der Grundsatz von R-B3 (Rücklage erst bei Verwendung), R-B4 (Aufteilung, Nebenkosten, Finanzierungskosten), der Grundsatz von R-C1 (Stichtag des Gutachtens, nicht Erstellungsdatum), der Grundfall von R-C4 (Einbauküche ein Wirtschaftsgut, zehn Jahre).
- **Als plausibel, wahrscheinlich oder Einzelfall bezeichnet (nicht bestätigt):** R-A1 (10 Prozentpunkte als Prüfanlass vertretbar), die Anwendung von R-B3 auf Hausgeld-Instandsetzungen, R-B5, R-C2, R-C3, die Ergänzung in R-C4, R-D1 für längere Intervalle (der Grundsatz „Zahlung und Fälligkeit im Zeitraum“ ist BFH X R 2/21).
- **Offen gelassen:** Umstellungsjahr und Restwert bei spätem Nutzungsdauernachweis; die Antwort sieht **keine allgemeine Januarregel** und **keine universelle Restwertformel**. Das betrifft §59G Fragen 2 und 11 (Abschnitt 3).
- **Fundstelle im Widerspruch:** BMF 20.10.2017 (R-B1) gegen BMF 26.01.2026 (Recherche vom 13.12.2026, P2). **VERIFY.**
- **Unverändert:** Regelmodule, gepinnte Hashes, Schalter, Freigabestufen. Die produktive AfA-Erfassung bleibt deaktiviert.

## 3. Folgen, zur Entscheidung des Projektinhabers

Nach der Entscheidung vom 15.12.2026 werden P1-Schwelle, P5 bis P8 und die Prüflistenzeilen mit den Antworten der Steuerberatung angefasst. Die Prüflistenzeilen sind in diesem PR nachgetragen; der Rest sind **Vorschläge**:

- **P1 Warnschwelle:** *Vorschlag:* `@1` bleibt bei 10 Prozentpunkten; die Antwort hält sie als internen Prüfanlass für vertretbar und nennt keine relative Schwelle. Die Umstellung der Kennzahl entfällt; die relative Abweichung bleibt informativ daneben (§58Y). *Alternative:* trotzdem auf die relative Abweichung umstellen (die Recherche vom 13.12.2026 spricht dafür, die Antwort nicht dagegen).
- **P5 Status je Veranlagungsjahr:** *Vorschlag:* nicht bauen. Die Antwort verlangt die verfahrensrechtliche Prüfung im Einzelfall und den getrennten Ausweis von rechnerischer und berücksichtigter AfA; das tut DE mit `DECLARED_AFA_DIFFERS` schon, ohne zu rechnen. *Alternative:* den Status je Jahr als reine Angabe erfassen (Spec-PR).
- **P6 Neuschätzung bei Satz-2-Gebäuden:** *Vorschlag:* der offene Hinweis an solchen Jahren bleibt; die Antwort nennt „ob die Maßnahme die Nutzungsdauer verändert hat“ als zu klären, also keine stille Annahme. Keine Eingabe für eine Neuschätzung.
- **P7 gezielte Zuordnung:** bleibt „nein“; die Antwort nennt die anteilige Kürzung plausibel und Vertrag und dingliche Zuordnung als möglicherweise entscheidend, ohne Regel.
- **P8 spätere Ergänzung der Einbauküche:** *Vorschlag:* ein kleiner Spec-PR nur für den Fall, den die Antwort rechnet: aktivierungspflichtige Ergänzung als Teil der Küche, Zugang zum Jahresbeginn, Restnutzungsdauer unverändert → (Restbuchwert + Zugang) ÷ Restjahre. Jeder andere Fall (unterjähriger Zugang, eigenes Wirtschaftsgut, geänderte Restnutzungsdauer) bleibt `LATER_ITEM_TO_VERIFY`. *Alternative:* `LATER_ITEM_TO_VERIFY` für alle Fälle, weil die Antwort den Ansatz nur „plausibel“ nennt.
- **§59G Frage 2 (Umstellung ab Januar des Nachweisjahres; Entscheidung des Projektinhabers, 2026-11-02):** Die Antwort sieht dafür keine allgemeine Regel; maßgeblich sei der belegte Stichtag des Gutachtens und das Verfahrensrecht. *Vorschlag:* die Entscheidung vom 02.11.2026 in einem Spec-PR neu vorlegen (Umstellung zum Stichtag des Gutachtens, frühestens im ersten verfahrensrechtlich offenen Jahr, sonst kein Ansatz); bis dahin bleibt Stufe 3 gesperrt. *Alternative:* §59G unverändert lassen; Stufe 3 bleibt dann gesperrt, bis die Steuerberatung die Januarregel schriftlich bestätigt.
- **§59G Frage 11 (Restwert bei abweichend erklärter AfA):** nicht bestätigt („keine universelle Restwertformel“). Stufe 3 bleibt gesperrt; keine Änderung an DE.
- **Freigabeprotokoll:** *Vorschlag:* den Punkt „Written confirmation of questions 14 to 17 and 23“ (Stufe 2) erst abhaken, wenn der Projektinhaber entscheidet, ob „plausibel“ (Frage 16, Hausgeld) und „Einzelfall“ (Frage 23, Bauzeitzinsen) genügen; die Stände der Punkte sind in diesem PR nachgetragen. Für Stufe 3 genügt die Antwort nicht (Fragen 8 und 11 nur im Grundsatz bzw. plausibel, §59G Fragen 2 und 11 offen).

## 4. Vor Verwendung am Originaltext zu prüfen

Die Antwort hat die amtlichen Texte nach eigener Angabe nicht live abgeglichen. Daher **VERIFY** für alle Fundstellen, insbesondere:

- BMF 20.10.2017, BStBl I S. 1447, gegen BMF 26.01.2026 (Abschnitt III): welches Schreiben gilt in offenen Fällen.
- Daten und Aktenzeichen: BFH 16.09.2015 IX R 12/14; 21.07.2020 IX R 26/19; 14.06.2016 IX R 25/14; 09.05.2017 IX R 6/16; 14.01.2025 IX R 19/24; 28.07.2021 IX R 25/19; 23.01.2024 IX R 14/23; 03.08.2016 IX R 14/15; 16.02.2022 X R 2/21.
- R 7.4 Abs. 9 EStR (Wortlaut, Muss oder Kann der Jahresbeginn-Regel, Anwendung auf bewegliche Wirtschaftsgüter).
- BMF 01.12.2025 (Aufhebung des Schreibens vom 22.02.2023).
- § 6 Abs. 1 Nr. 1a, §§ 7, 9, 11 EStG, § 255 Abs. 3 HGB: Wortlaut in der geltenden Fassung.
