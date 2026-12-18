# Steuerrecherche vom 15.12.2026: Antworten auf die elf Steuerfragen, abgeglichen mit DE

**Projekt:** Vermieter Cockpit DE
**Datum:** 15.12.2026
**Form:** schriftliche Steuerrecherche („Steuerrecherche zum Vermieter-Cockpit“). Der Projektinhaber hat sie am 15.12.2026 im Chat übergeben: „Bitte als Antworten auf die Steuerfragen einloggen!“
**Herkunft:** nach eigener Angabe auf Grundlage der im Repository dokumentierten Fundstellen und der darin benannten Gesetze, Verwaltungsanweisungen und Entscheidungen; „Ein Live-Abgleich der amtlichen Texte war in dieser Sitzung technisch nicht möglich.“ Ausgangspunkt ist der Prüfbericht vom 01.11.2026.
**Ablage:** im Repository, auf Entscheidung des Projektinhabers vom 15.12.2026 (Abschnitt 3); der Wortlaut steht im Anhang. Die Datei enthält keine personenbezogenen Daten, nur erfundene Beispielzahlen.
**Bezug:** [`beratungsfragen.md`](beratungsfragen.md), [`recherche-2026-12-13.md`](recherche-2026-12-13.md), [`verification-checklist.md`](verification-checklist.md), [`pruefbericht-2026-11-01.md`](pruefbericht-2026-11-01.md), [`../development/freigabe-afa-erfassung.md`](../development/freigabe-afa-erfassung.md)

**Nachtrag 18.12.2026:** Die Steuerrecherche vom 18.12.2026 hat der Steuerberater am 18.12.2026 mündlich zum Dokument mit Prüfsumme `60add355…` bestätigt (laut Projektinhaber): [`steuerrecherche-2026-12-18.md`](steuerrecherche-2026-12-18.md). Damit gilt: BMF 20.10.2017 ist **ersetzt durch BMF 26.01.2026**, BStBl I S. 272 (Abschnitt III, Rn. 54–68; Frist Rn. 62–65, Grenze Rn. 66–68); BMF-Arbeitshilfe Stand März 2026. Die VERIFY-Vermerke zu diesen Fundstellen sind durch die Notiz vom 18.12.2026 aufgelöst; welche Aussagen bestätigt sind, steht dort je Frage und in der Prüfliste.

> **Einordnung: Recherche, keine Steuerberatung, kein Live-Abgleich der amtlichen Texte.** So hat der Projektinhaber sie am 15.12.2026 eingeordnet (Abschnitt 3). Die Antworten sind als **Antworten auf die Steuerfragen** festgehalten, wie er es verlangt hat; sie bestätigen die Linie von DE an vielen Stellen, sind aber **keine Fachbestätigung**. Das Dokument nennt keine Fachperson, unterscheidet selbst „gut belegt“ von „plausiblen Auslegungen“, hat die amtlichen Texte nicht abgeglichen und zitiert bei B1 noch das BMF-Schreiben vom 20.10.2017, das nach der Recherche vom 13.12.2026 durch das Schreiben vom 26.01.2026 ersetzt ist; das neue Schreiben kennt es nicht. Deshalb ändert diese Notiz **keine** Zeile der Prüfliste auf `Fachperson`, **keine** Regelversion, **keinen** gepinnten Hash, **keinen** Schalter, und das Freigabeprotokoll stützt **keinen** Haken auf sie. Alle Zahlen sind die erfundenen Beispielwerte der Recherche.

Die Recherche beantwortet dieselben elf Fragen A1 bis D1 wie die Rechercheauswertung vom 13.12.2026. Wie dort heißen sie hier **R-A1** bis **R-D1**, weil A1 usw. in der Prüfliste andere Zeilen sind. Der vollständige Wortlaut steht im Anhang.

Einordnung der Recherche, hier übernommen: **gut belegt** = Gesetz, BFH oder Verwaltungsanweisung tragen die Aussage; **plausibel** = nachvollziehbare Auslegung ohne eindeutige Fallentscheidung; **Einzelfall** = abhängig von den konkreten Verhältnissen.

---

## 1. Die elf Antworten, abgeglichen mit DE

Je Frage: die Antwort in einem Satz, ihre Einordnung, ob sie mit DE, dem Prüfbericht vom 01.11.2026 und der Recherche vom 13.12.2026 übereinstimmt, und welche offene Frage sie berührt. „Folge (Vorschlag)“ ist nicht entschieden; „Folge (entschieden 15.12.2026)“ verweist auf Abschnitt 3.

### R-A1. Warnschwelle der Kaufpreisaufteilung (`beratungsfragen.md` §2)

- **Antwort:** Zehn Prozentpunkte sind als interner Anlass zur Sichtprüfung vertretbar; eine steuerliche Toleranzschwelle dieser Höhe ergibt sich aus den Quellen nicht. Eine symmetrische Warnung ist als Datenprüfung plausibel. Für die Würdigung zählt die Qualität des Vergleichswerts (typisierte BMF-Berechnung gegen objektbezogenes Gutachten). Einordnung: wahrscheinliche Antwort.
- **DE heute:** `DE_LAND_BUILDING_PLAUSIBILITY@1` warnt ab 10 Prozentpunkten in beide Richtungen und zeigt seit §58Y (VC-X-99) die relative Abweichung des Bodenwerts mit Richtung informativ daneben; die Vergleichsbewertung trägt eine Quelle.
- **Abgleich:** Stützt die heutige Warnung als Prüfanlass. Anders als die Recherche vom 13.12.2026 schlägt sie **keine** Umstellung auf die relative Abweichung vor; sie nennt aber auch keine Zahl. Die Nachfrage in §2 (relative Schwelle, Gewicht der Herkunft des Vergleichswerts, ab wann ein Gutachten) bleibt offen.
- **Folge (entschieden 15.12.2026):** P1: `@1` bleibt bei 10 Prozentpunkten, die Umstellung auf die relative Abweichung entfällt, die relative Anzeige bleibt informativ.

### R-B1. Dreijahresfrist (`beratungsfragen.md` §1)

- **Antwort:** Maßgeblich ist der Übergang des wirtschaftlichen Eigentums, taggenau; entscheidend sind die innerhalb der Frist tatsächlich erbrachten Bauleistungen. Bei fristüberschreitenden Maßnahmen zählt der Teil innerhalb der Frist, belegt durch Teilrechnungen, Aufmaße, Bautagebuch oder eine Aufteilung durch den Auftragnehmer, besser als eine pauschale Verteilung nach Kalendertagen; sonst eine dokumentierte Schätzung. Einordnung: gut belegt.
- **Abgleich:** Stimmt mit dem Prüfbericht (Fragen 14–16), der Recherche vom 13.12.2026 und DE überein. Teilweise beantwortet ist die Nachfrage zur **Schätzmethode**: Belege des Leistungsstands vor Zeitanteil. Offen bleiben das Fristende bei einem Übergang „zum TT.MM., 0:00 Uhr“ und der Fall „Material vor, Einbau nach Fristende“.
- **Fundstelle, Widerspruch:** Die Recherche zitiert **BMF 20.10.2017, BStBl I S. 1447**. Nach der Recherche vom 13.12.2026 ist dieses Schreiben durch das BMF-Schreiben vom 26.01.2026 ersetzt; §58B und Prüfliste A2a zitieren deshalb seit der Entscheidung vom 13.12.2026 (P2) das neue Schreiben. Welche Fundstelle gilt, ist am Original zu prüfen (**VERIFY**, Abschnitt 4); inhaltlich stellen beide auf die Durchführung ab.
- **Folge (Vorschlag):** keine Änderung an DE; die Fundstelle bleibt wie mit P2 entschieden.

### R-B2. Die 15-%-Grenze (`beratungsfragen.md` §1)

- **Antwort:** Aufwendungen ohne Umsatzsteuer über das ganze Fenster, Erstattungen mindern; Vergleichsgröße sind die Anschaffungskosten des Gebäudes **einschließlich der dem Gebäude zuzurechnenden Erwerbsnebenkosten**, ohne Grund und Boden; „mehr als 15 %“ (Basis 200.000 €: Grenze 30.000 €, genau 30.000 € lösen nicht aus); über der Grenze werden die erfassten Aufwendungen insgesamt Herstellungskosten. Erweiterungen und jährlich üblicherweise anfallende Erhaltungsarbeiten sind ausgenommen; ein nach Erwerb neu entstandener Schaden ist gesondert zu prüfen. Einordnung: gut belegt.
- **Abgleich:** Stimmt mit dem Prüfbericht (Frage 20), der Recherche vom 13.12.2026 und DE überein (`DE_ANSCHAFFUNGSNAHE@1`: strikt „mehr als“, Kaufpreis plus aktive Nebenkosten ohne Finanzierungskosten). Damit ist die Nachfrage zur **Vergleichsbasis** in §1 inhaltlich beantwortet, als Recherche. Offen bleiben die **einzelnen Positionen** (KfW/BAFA, Eigenleistung, Planungskosten, Küche, Inventar, Außenanlagen) und der neu genannte Fall des nach Erwerb entstandenen Schadens.
- **Folge (Vorschlag):** keine Änderung an DE. Der nach Erwerb entstandene Schaden als zusätzliche Frage an die Kanzlei (§1).

### R-B3. WEG-Instandsetzung aus Hausgeld (`beratungsfragen.md` §1)

- **Antwort:** Zuführungen zur Erhaltungsrücklage wirken erst bei Verwendung durch die WEG (BFH IX R 19/24, gut belegt). Den Eigentümeranteil einer tatsächlich erbrachten Instandsetzung am Gemeinschaftseigentum in die 15-%-Prüfung aufzunehmen, auch wenn sie aus laufendem Hausgeld bezahlt wird, ist plausibel; das Rücklagenurteil entscheidet den Hausgeldfall nicht unmittelbar. Nachweis: Jahresabrechnung mit Eigentümeranteil, Einzelrechnung, Leistungszeitraum; ohne sie den Fall zur Prüfung markieren. 15-%-Prüfung und Abzugsjahr sind getrennte Fragen.
- **Abgleich:** Stimmt mit dem Prüfbericht und mit DE überein (§58M, Migration 0068: die beurteilten Kostenzeilen zählen, datiert nach der Leistung; ohne Leistungsdaten manuelle Prüfung). Die Nachfrage zu **rücklagenfinanzierten** WEG-Maßnahmen (Bauleistung oder Verausgabung als Zeitpunkt für die Frist?) beantwortet die Recherche nicht ausdrücklich; sie stellt für die 15-%-Prüfung auf Art der Maßnahme und Leistungszeitpunkt ab.
- **Folge (Vorschlag):** keine.

### R-B4. Vertragliche Aufteilung und Erwerbsnebenkosten (`beratungsfragen.md` §2)

- **Antwort:** Eine ernsthaft vereinbarte, wirtschaftlich haltbare Aufteilung ist grundsätzlich zu berücksichtigen; sonst gesonderte Bewertung und Verteilung nach dem Verhältnis der Werte. Die BMF-Arbeitshilfe ist Orientierung und ersetzt im Streitfall keine objektbezogene Wertermittlung. Gemeinsame Erwerbsnebenkosten nach Kaufpreisanteilen, direkte Zuordnung vorrangig; Finanzierungskosten gesondert. Einordnung: gut belegt.
- **Abgleich:** Stimmt mit dem Prüfbericht und DE überein (Nebenkosten nach Anteilen, Finanzierungskosten nicht in der Basis). Zu § 6f EStG, zur mitübernommenen Erhaltungsrücklage und zum Sachwertverfahren sagt die Recherche nichts; diese Teile der Nachfrage in §2 bleiben offen. P3 (§ 6f EStG) bleibt „warten“.
- **Folge (Vorschlag):** keine.

### R-B5. Bauzeitzinsen (`beratungsfragen.md` §10)

- **Antwort:** Einzelfall. Schuldzinsen mit Vermietungsbezug sind grundsätzlich Werbungskosten, auch vor dem ersten Mietzufluss; für nachweislich zur Herstellung eingesetztes Fremdkapital im Herstellungszeitraum kommt eine Einbeziehung in die Herstellungskosten in Betracht (§ 255 Abs. 3 S. 2 HGB als handelsrechtlicher Rahmen, keine pauschale steuerliche Regel). Derselbe Betrag nie zugleich Werbungskosten und AfA; eine freie Wahl nach Buchungskategorie wäre „fachlich zu weitgehend“.
- **Abgleich:** Stimmt mit DE überein (§59E: bei Abziehbarkeit keine Aktivierung, aktiviert nur der Gebäudeanteil im Herstellungszeitraum mit Belegen). Die Frage in §10, ob **im Bestand** ein Ausnahmefall vorliegt, ist eine Tatsachenfrage zum Bestand und bleibt offen.
- **Folge (Vorschlag):** keine.

### R-C1. Kürzere Nutzungsdauer bei späterem Gutachten (`beratungsfragen.md` §4)

- **Antwort:** Grundsatz gut belegt (§ 7 Abs. 4 S. 2 EStG; BFH IX R 25/19, IX R 14/23): maßgeblich ist, welchen Zustand das Gutachten für welchen **Stichtag** belegt, nicht sein Erstellungsdatum. Aus dem Erstellungsdatum folgt **weder automatisch der Januar dieses Jahres als Umstellungszeitpunkt** noch eine rückwirkende Änderung bestandskräftiger Bescheide; ob frühere Jahre änderbar sind, ist verfahrensrechtlich zu prüfen. Für einen unterjährigen Nachweis ohne eindeutigen Stichtag gibt es keine allgemeine Januarregel. Rechnerische und steuerlich berücksichtigte AfA getrennt ausweisen; unterlassene AfA nicht ohne Weiteres als Sammelbetrag nachholbar; überhöhte Abzüge können das Restvolumen mindern; **keine universelle Restwertformel**. Umstellungsjahr und abweichender Restwert: offen.
- **Abgleich:** Bestätigt die Recherche vom 13.12.2026 im Grundsatz (Stichtag, Verfahrensrecht). **Sie stützt zwei Entscheidungen vom 02.11.2026 nicht** (`api-design.md` §59G, offene Fragen 2 und 11): die Umstellung ab Januar des Nachweisjahres und die Restwertregel bei abweichend erklärter AfA. Beide sind nach `freigabe-afa-erfassung.md` für Stufe 3 **schriftlich** zu bestätigen; diese Recherche ist dafür keine Bestätigung und spricht eher gegen eine feste Januarregel. Der getrennte Ausweis entspricht DE heute (`DECLARED_AFA_DIFFERS`, kein stiller Ansatz).
- **Folge:** Entschieden am 15.12.2026 (Abschnitt 3): P5 wird nicht gebaut; §59G Frage 2 wird als Spec-PR neu vorgelegt (Umstellung zum Stichtag des Gutachtens, keine Januar-Regel); Stufe 3 bleibt gesperrt.

### R-C2. Nachträgliche Herstellungskosten bei kürzerer Nutzungsdauer (`beratungsfragen.md` §4)

- **Antwort:** Plausibel: Restwert und nachträgliche Herstellungskosten gemeinsam über die maßgebliche Restnutzungsdauer verteilen (R 7.4 Abs. 9 EStR); zu klären bleibt, ob die Maßnahme die Nutzungsdauer verändert hat; ein eigener Einbau kann gesondert zu beurteilen sein.
- **Abgleich:** Stimmt mit dem Prüfbericht (Fragen 6, 9) und der Recherche vom 13.12.2026 überein. Die Frage nach der **Neuschätzung** der Restnutzungsdauer (P6) beantwortet sie nicht; sie nennt sie als zu klären.
- **Folge (entschieden 15.12.2026):** P6: der offene Hinweis bleibt, keine Eingabe für eine Neuschätzung.

### R-C3. Teilverkauf nach mehreren Erwerben (`beratungsfragen.md` §4)

- **Antwort:** Plausible Rechenannahme, rechtlich nicht abschließend belegt: anteilige Kürzung beider Erwerbe (synthetisch: 100.000 € und 160.000 € → 50.000 € und 80.000 € als fortgeführte ursprüngliche Bemessungsgrundlagen; die anteilig bisher abgezogene AfA ist je Erwerb zusätzlich zu berücksichtigen, 130.000 € sind deshalb kein steuerlicher Restwert). Kaufvertrag und dingliche Zuordnung können entscheiden; eine Primärquelle für eine allgemeine Zuordnungsregel fehlt.
- **Abgleich:** Stimmt mit dem Prüfbericht (Frage 11, mündlich bestätigt) und mit DE überein (anteilig, getrennte AfA-Historien). Die schriftliche Bestätigung und die Voraussetzungen einer gezielten Zuordnung bleiben offen.
- **Folge (entschieden 15.12.2026):** P7 bleibt „nein“.

### R-C4. Einbauküche und spätere Ergänzung (`beratungsfragen.md` §4)

- **Antwort:** Grundfall gut belegt: eine vollständig erneuerte Einbauküche ist ein einheitliches bewegliches Wirtschaftsgut, zehn Jahre linear ab Anschaffungsmonat (BFH IX R 14/15). Bei einer Ergänzung zuerst klären: Teil der bestehenden Küche, eigenes Wirtschaftsgut oder Wiederherstellung. Ist sie aktivierungspflichtig, Teil der Küche und bleibt die Restnutzungsdauer unverändert, ist Restbuchwert plus Zugang über die Restnutzungsdauer plausibel (synthetisch, Zugang zum Jahresbeginn: 4.000 € + 2.000 € über vier Restjahre = 1.500 € je Jahr). Ein unterjähriger Zugang ist zusätzlich zu prüfen; eine allgemeine Monatsregel folgt aus dem Urteil nicht.
- **Abgleich:** Grundfall stimmt mit dem Prüfbericht (Fragen 12, 13) und DE überein. Der Rechenweg der Ergänzung deckt sich mit dem der Recherche vom 13.12.2026, setzt aber eine **unveränderte** Restnutzungsdauer und einen Zugang **zum Jahresbeginn** voraus (die Recherche vom 13.12.2026 rechnete mit einer neu geschätzten Restnutzungsdauer und dem 1.1. des Ergänzungsjahres). Offen bleiben: wann eine Ergänzung wesentlich ist, und der unterjährige Zugang.
- **Folge (entschieden 15.12.2026):** P8: Spec-PR für genau diesen einen Fall, Umsetzung gesperrt bis zur Bestätigung durch eine Fachperson; alles andere bleibt `LATER_ITEM_TO_VERIFY`.

### R-D1. Zehn-Tage-Regel bei längeren Zinsintervallen (`beratungsfragen.md` §3)

- **Antwort:** Wahrscheinlich anwendbar, sofern die Zinsen regelmäßig wiederkehren: § 11 EStG setzt kein monatliches Intervall voraus. Zahlung **und** Fälligkeit müssen im Zehn-Tage-Zeitraum liegen (BFH X R 2/21), dazu die wirtschaftliche Zugehörigkeit zum angrenzenden Jahr. Nachweise: Darlehensvertrag oder Zahlungsplan, Zinsabrechnung, Zahlungsbeleg; bei gemischter Rate der Zinsanteil gesondert. Eine unmittelbare BFH-Entscheidung zu längeren Intervallen liegt nicht vor.
- **Abgleich:** Stimmt mit dem Prüfbericht (Frage 18), der Recherche vom 13.12.2026 und `DE_CASH_TIMING@1` überein (Jahreswechsel nur mit erfasster Fälligkeit). Die Sonderfälle der Nachfrage in §3 (Zinsperioden über den Jahreswechsel, Bankarbeitstag-Klausel, SEPA-Lastschrift, Jahresbescheinigung oder Kontoauszug) beantwortet sie nicht.
- **Folge (Vorschlag):** keine.

---

## 2. Zusammenfassung

- **Bestätigt DE (als Recherche):** R-A1 (10 Prozentpunkte als Prüfanlass), R-B1, R-B2 (einschließlich der Vergleichsbasis mit Gebäude-Nebenkosten), R-B3, R-B4, R-B5, R-C3, der Grundfall von R-C4, R-D1. Der Schluss der Recherche selbst: Sie „stützt insbesondere die Regeln zur Kaufpreisaufteilung und zur 15-%-Prüfung“.
- **Nach der Recherche weiter prüfbedürftig:** die feste Warnschwelle, Bauzeitzinsen im Einzelfall, Umstellungsjahr und Restwert bei spätem Nutzungsdauernachweis, der Teilverkauf und spätere Küchenzugänge.
- **Spricht gegen eine Festlegung in DE:** die Umstellung ab Januar des Nachweisjahres (§59G, Frage 2) als allgemeine Regel und eine universelle Restwertformel (§59G, Frage 11). Frage 2 wird auf Entscheidung vom 15.12.2026 als Spec-PR neu vorgelegt (Stichtag des Gutachtens, keine Januar-Regel); Frage 11 bleibt offen; Stufe 3 bleibt gesperrt.
- **Widerspricht einer Fundstelle in DE:** BMF 20.10.2017 (R-B1) gegen BMF 26.01.2026 (Recherche vom 13.12.2026, P2). **VERIFY.**
- **Unverändert:** Regelmodule, gepinnte Hashes, Schalter, Freigabestufen, das „Bestätigt durch“ jeder Prüflistenzeile. Die produktive AfA-Erfassung bleibt deaktiviert.

## 3. Entscheidung des Projektinhabers, 2026-12-15

Auf die Frage, ob die Recherche als Antwort der Steuerberatung gilt, und auf die Vorschläge zu P1, P5 bis P8, §59G Frage 2, dem Haken für Stufe 2 und dem Ablageort, im Chat, wörtlich:

> Vorweg das Wichtigste: Die hochgeladene Datei ist **Recherche, keine Fachbestätigung**. Sie sagt es selbst in der Einleitung, ein Live-Abgleich der amtlichen Texte war nicht möglich, und sie zitiert bei B1 noch das BMF-Schreiben vom 20.10.2017, das laut unserer Notiz vom 13.12. durch das Schreiben vom 26.01.2026 ersetzt ist. Sie bestätigt also unsere Linie an vielen Stellen, aber sie ist kein Dokument, auf das das Freigabeprotokoll einen Haken stützen darf.
>
> Die acht Punkte:
>
> 1. **P1: ja.** `@1` bleibt bei 10 Prozentpunkten, die Umstellung auf die relative Abweichung entfällt, die relative Anzeige bleibt informativ daneben. A1 nennt zehn Punkte als internen Prüfanlass vertretbar; mehr brauchen wir nicht.
> 2. **P5: ja, nicht bauen.** `DECLARED_AFA_DIFFERS` trennt errechnete und erklärte AfA, und C1 sagt, dass Bestandskraft und Berichtigung verfahrensrechtliche Fragen sind, keine der Software.
> 3. **P6: ja**, offener Hinweis bleibt, keine Eingabe für eine Neuschätzung.
> 4. **P7: bleibt Nein.**
> 5. **P8: Spec-PR ja, Code nein.** Die Spezifikation für genau den einen Fall (Ergänzung wird Teil der Küche, Zugang zum Jahresbeginn, Restnutzungsdauer unverändert) darf geschrieben werden. Die Umsetzung bleibt gesperrt, bis eine Fachperson den Rechenweg bestätigt; C4 nennt ihn „plausibel“, nicht belegt. Alles andere bleibt `LATER_ITEM_TO_VERIFY`.
> 6. **§59G Frage 2: ja, neu vorlegen** als Spec-PR: Umstellung zum Stichtag des Gutachtens, frühestens im ersten verfahrensrechtlich offenen Jahr; keine Januar-Regel. Stufe 3 bleibt gesperrt.
> 7. **Haken für Stufe 2: nein, nicht abhaken.** Der Punkt heißt „schriftliche Bestätigung der Fragen 14 bis 17 und 23“, und diese Datei ist keine. Frage 16 steht darin als plausibel, Frage 23 als Einzelfall, und die Quelle ist eine Recherche ohne Abgleich am Original. Der Haken wartet auf eine schriftliche Stellungnahme der Steuerberatung, auch wenn sie nur zwei Sätze lang ist. In der Notiz steht stattdessen: „Recherche vom 15.12. stützt 14, 15, 17; 16 und 23 offen; Fachbestätigung ausstehend.“
> 8. **Ablageort:** ins Repository als `docs/germany/steuerrecherche-2026-12-15.md`, mit einem Einordnungskasten wie in der Notiz vom 13.12. („Recherche, keine Steuerberatung, kein Live-Abgleich der amtlichen Texte“), verlinkt aus `recherche-2026-12-13.md` und aus `beratungsfragen.md`. Die Datei enthält keine personenbezogenen Daten, nur Beispielzahlen; sie kann öffentlich stehen. Die Fundstellen-Links bitte durch den Link-Check laufen lassen, bevor sie eingecheckt werden.
>
> Ein Nachtrag für die Notiz: Die Datei kennt das BMF-Schreiben vom 26.01.2026 nicht. Das ist ein weiterer Grund, P2 erst nach Prüfung der Randnummern am Original anzufassen.

Was daraus folgt (die Recherche bleibt Recherche):

- **P1:** erledigt. `DE_LAND_BUILDING_PLAUSIBILITY@1` bleibt bei 10 Prozentpunkten; die Umstellung der Kennzahl entfällt; die relative Abweichung bleibt informativ daneben (`api-design.md` §58Y).
- **P5:** wird nicht gebaut; `DECLARED_AFA_DIFFERS` bleibt.
- **P6:** der offene Hinweis bleibt; keine Eingabe für eine Neuschätzung.
- **P7:** nein.
- **P8:** ein Spec-PR für genau einen Fall (Ergänzung wird Teil der Küche, Zugang zum Jahresbeginn, Restnutzungsdauer unverändert); **Umsetzung gesperrt**, bis eine Fachperson den Rechenweg bestätigt. Alles andere bleibt `LATER_ITEM_TO_VERIFY`.
- **§59G Frage 2:** ein Spec-PR legt sie neu vor: Umstellung zum Stichtag des Gutachtens, frühestens im ersten verfahrensrechtlich offenen Jahr, keine Januar-Regel. Stufe 3 bleibt gesperrt.
- **Freigabeprotokoll, Stufe 2:** nicht abgehakt; dort steht: „Recherche vom 15.12. stützt 14, 15, 17; 16 und 23 offen; Fachbestätigung ausstehend.“
- **P2 (Nachtrag):** Die Recherche kennt das BMF-Schreiben vom 26.01.2026 nicht. Ein weiterer Grund, `legalBasis` von `DE_ANSCHAFFUNGSNAHE@1` erst nach Prüfung der Randnummern am Original anzufassen.
- **Prüfliste:** keine Zeile ändert ihr „Bestätigt durch“.

## 4. Vor Verwendung am Originaltext zu prüfen

> **Stand 18.12.2026:** BMF 20.10.2017, BStBl I S. 1447, ist **ersetzt durch BMF 26.01.2026**, BStBl I S. 272; in offenen Fällen gilt das neue Schreiben (Abschnitt III, Rn. 54–68). Der VERIFY-Vermerk dazu ist durch [`steuerrecherche-2026-12-18.md`](steuerrecherche-2026-12-18.md) (S-B1c) aufgelöst.

Die Recherche hat die amtlichen Texte nach eigener Angabe nicht live abgeglichen. Daher **VERIFY** für alle Fundstellen, insbesondere:

- BMF 20.10.2017, BStBl I S. 1447, gegen BMF 26.01.2026 (Abschnitt III): welches Schreiben gilt in offenen Fällen.
- Daten und Aktenzeichen: BFH 16.09.2015 IX R 12/14; 21.07.2020 IX R 26/19; 14.06.2016 IX R 25/14; 09.05.2017 IX R 6/16; 14.01.2025 IX R 19/24; 28.07.2021 IX R 25/19; 23.01.2024 IX R 14/23; 03.08.2016 IX R 14/15; 16.02.2022 X R 2/21.
- R 7.4 Abs. 9 EStR (Wortlaut, Muss oder Kann der Jahresbeginn-Regel, Anwendung auf bewegliche Wirtschaftsgüter).
- BMF 01.12.2025 (Aufhebung des Schreibens vom 22.02.2023).
- **Link-Check der Fundstellen (15.12.2026, vor dem Einchecken):** erreichbar die Links auf `gesetze-im-internet.de` zu § 6, § 7 und § 9 EStG und § 255 HGB, die beiden BFH-Seiten (sie zeigen IX R 14/15 und IX R 19/24) und die vier Repository-Links. Nicht prüfbar: die beiden Links auf `bundesfinanzministerium.de` (die ganze Seite antwortet automatisierten Abrufen mit 503) und § 11 EStG (Zeitüberschreitung); von Hand prüfen.
- § 6 Abs. 1 Nr. 1a, §§ 7, 9, 11 EStG, § 255 Abs. 3 HGB: Wortlaut in der geltenden Fassung.

---

## Anhang: Wortlaut der Recherche

Unverändert übernommen, wie am 15.12.2026 übergeben. Die Überschriften sind um eine Ebene versetzt; sonst ist nichts geändert.

### Steuerrecherche zum Vermieter-Cockpit


Dieses Dokument beantwortet die Fragen A1 bis D1 aus der Gesprächsvorlage zur privaten Wohnraumvermietung in Deutschland. Es unterscheidet den gut belegten Regelfall von plausiblen Auslegungen, für die die herangezogenen Fundstellen keine eindeutige Fallentscheidung liefern. Grundlage sind die öffentlich dokumentierten Fundstellen im Repository und die nachstehend benannten Gesetze, Verwaltungsanweisungen und Entscheidungen. Ein Live-Abgleich der amtlichen Texte war in dieser Sitzung technisch nicht möglich. Der Prüfbericht vom 1. November 2026 dient als Ausgangspunkt für die Fragen.

### A1 · Warnschwelle für die Kaufpreisaufteilung

**Wahrscheinliche Antwort.** Zehn Prozentpunkte sind als interner Anlass zur Sichtprüfung vertretbar. Eine allgemeine steuerliche Toleranzschwelle dieser Höhe ergibt sich aus den herangezogenen Quellen nicht. Eine symmetrische Warnung ist als Datenprüfung plausibel. Für die steuerliche Würdigung kommt es auf die Qualität des Vergleichswerts und die konkreten Verhältnisse an. Eine typisierte BMF-Berechnung und ein objektbezogenes, methodisch nachvollziehbares Verkehrswertgutachten haben unterschiedliche Aussagekraft. Als Unterlagen kommen insbesondere Kaufvertrag, Bewertungsstichtag, Grundstücks- und Gebäudedaten sowie die dokumentierte Wertermittlung in Betracht. Die Software kann die Abweichung erklären und die Werte zur Prüfung anzeigen.

**Fundstellen** · BFH vom 16.09.2015, IX R 12/14, und vom 21.07.2020, IX R 26/19. [BMF-Arbeitshilfe](https://www.bundesfinanzministerium.de/Content/DE/Downloads/Steuern/Berechnung-Aufteilung-Grundstueckskaufpreis.html)

### B1 · Dreijahresfrist bei anschaffungsnahen Herstellungskosten

**Gut belegt.** Maßgeblich ist grundsätzlich der Übergang des wirtschaftlichen Eigentums, bei einem gewöhnlichen Kauf regelmäßig der Übergang von Besitz, Gefahr, Nutzen und Lasten. Die Frist ist taggenau zu bestimmen. Entscheidend ist, welche Bauleistungen innerhalb der Frist tatsächlich erbracht wurden. Rechnung, Zahlung und Abnahme können Nachweise liefern. Bei einer fristüberschreitenden Maßnahme zählt der innerhalb der Frist erbrachte Teil. Teilrechnungen, Aufmaße, Bautagebuch oder eine nachvollziehbare Aufteilung durch den Auftragnehmer sind dafür geeigneter als eine pauschale Verteilung nach Kalendertagen. Bei fehlenden belastbaren Angaben kommt eine sachgerechte, dokumentierte Schätzung in Betracht.

**Fundstellen** · BMF vom 20.10.2017, BStBl I S. 1447. [§ 6 Abs. 1 Nr. 1a EStG](https://www.gesetze-im-internet.de/estg/__6.html)

### B2 · Berechnung der 15-%-Grenze

**Gut belegt.** Die einzubeziehenden Aufwendungen werden über das gesamte Dreijahresfenster ohne Umsatzsteuer zusammengezählt. Zugehörige Erstattungen mindern nach der BFH-Rechtsprechung grundsätzlich den eigenen Aufwand. Vergleichsgröße sind die Anschaffungskosten des Gebäudes einschließlich der dem Gebäude zuzurechnenden Erwerbsnebenkosten. Der Grundstücksanteil bleibt außen vor. Die gesetzliche Grenze liegt bei **mehr als 15 %**. Bei einer Gebäude-Basis von 200.000 € liegt sie bei 30.000 €. Genau 30.000 € lösen die Vorschrift nicht aus. Wird die Grenze überschritten, werden die erfassten Aufwendungen insgesamt zu anschaffungsnahen Herstellungskosten.

Typische Renovierungen und Schönheitsreparaturen können mitzählen. Das Gesetz nimmt Erweiterungen und jährlich üblicherweise anfallende Erhaltungsarbeiten aus dieser Prüfung aus. Erweiterungen können bereits nach den allgemeinen Regeln Herstellungskosten sein. Gesondert zu prüfen sind etwa Aufwendungen für einen nach Erwerb neu entstandenen Schaden.

**Fundstellen** · BFH vom 14.06.2016, IX R 25/14, und vom 09.05.2017, IX R 6/16. [§ 6 Abs. 1 Nr. 1a EStG](https://www.gesetze-im-internet.de/estg/__6.html)

### B3 · WEG-Instandsetzung aus Hausgeld

**Gut belegter Grundsatz, plausible Anwendung auf die 15-%-Prüfung.** Zuführungen zur Erhaltungsrücklage führen beim vermietenden Wohnungseigentümer erst bei Verwendung der Mittel durch die WEG zu steuerlich relevanten Aufwendungen. Der BFH hat diesen Grundsatz 2025 bestätigt. Bei einer tatsächlich erbrachten, sachlich einschlägigen Instandsetzung am Gemeinschaftseigentum spricht viel dafür, den zuzurechnenden Eigentümeranteil in die 15-%-Prüfung aufzunehmen, auch wenn die WEG die Maßnahme aus laufendem Hausgeld finanziert. Die Anwendung auf die 15-%-Prüfung folgt aus der Art der Maßnahme und dem Leistungszeitpunkt. Das Rücklagenurteil selbst entscheidet den Hausgeldfall nicht unmittelbar.

Als Nachweis eignen sich die Jahresabrechnung mit Eigentümeranteil, die Einzelrechnung oder Leistungsaufstellung und Unterlagen zum Leistungszeitraum. Ohne diese Angaben sollte das Cockpit den Fall zur Prüfung markieren. Die 15-%-Prüfung und das Jahr eines gegebenenfalls abzugsfähigen Aufwands sind getrennte Fragen.

**Fundstellen** · [BFH vom 14.01.2025, IX R 19/24](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202510025/) · [§ 6 EStG](https://www.gesetze-im-internet.de/estg/__6.html)

### B4 · Vertragliche Aufteilung und Erwerbsnebenkosten

**Gut belegt.** Eine ernsthaft vereinbarte und wirtschaftlich haltbare Aufteilung ist grundsätzlich zu berücksichtigen. Fehlt eine tragfähige Aufteilung, werden Grund und Boden sowie Gebäude gesondert bewertet und der Gesamtkaufpreis nach dem Verhältnis ihrer Werte verteilt. Die BMF-Arbeitshilfe ist eine Orientierung und kann eine objektbezogene Wertermittlung im Streitfall nicht ersetzen. Gemeinsame Erwerbsnebenkosten wie Grunderwerbsteuer und gewöhnliche Kaufvertragskosten werden grundsätzlich im Verhältnis der Kaufpreisanteile aufgeteilt. Soweit ein Posten eindeutig einem Teil zugeordnet werden kann, ist diese direkte Zuordnung vorzuziehen. Finanzierungskosten gesondert beurteilen.

**Fundstellen** · BFH vom 16.09.2015, IX R 12/14, und vom 21.07.2020, IX R 26/19. [BMF-Arbeitshilfe](https://www.bundesfinanzministerium.de/Content/DE/Downloads/Steuern/Berechnung-Aufteilung-Grundstueckskaufpreis.html)

### B5 · Bauzeitzinsen

**Einzelfall.** Schuldzinsen mit wirtschaftlichem Zusammenhang zur Vermietung kommen grundsätzlich als Werbungskosten in Betracht. Das gilt bei belegter Vermietungsabsicht auch vor dem ersten Mietzufluss. Für nachweislich zur Herstellung eingesetztes Fremdkapital während des Herstellungszeitraums kommt eine Einbeziehung in die Herstellungskosten in Betracht. § 255 Abs. 3 Satz 2 HGB beschreibt den handelsrechtlichen Rahmen. Daraus allein ergibt sich keine pauschale steuerliche Behandlung sämtlicher Darlehenszinsen privater Vermieter. Vor einer Aktivierung sind der steuerliche Ansatz im konkreten Fall und dessen konsistente Anwendung zu klären. Der Gebäude-AfA sind nur wirksam angesetzte, der Gebäudeherstellung zurechenbare Beträge hinzuzurechnen. Derselbe Zinsbetrag darf nicht zugleich als Werbungskosten abgezogen werden.

Für die Prüfung braucht es insbesondere Darlehensvertrag, Mittelverwendung, Bauzeitraum und Zinsabrechnungen sowie bei gemischter Finanzierung eine nachvollziehbare Zuordnung der Mittel. Eine freie Wahl zwischen Sofortabzug und AfA allein anhand der Buchungskategorie wäre fachlich zu weitgehend.

**Fundstellen** · [§ 9 Abs. 1 Satz 3 Nr. 1 EStG](https://www.gesetze-im-internet.de/estg/__9.html) · [§ 255 Abs. 3 HGB](https://www.gesetze-im-internet.de/hgb/__255.html) · [Prüfbericht, Frage 23](https://github.com/DanielUtsch85/vermieter-cockpit/blob/main/docs/germany/pruefbericht-2026-11-01.md)

### C1 · Kürzere Nutzungsdauer bei späterem Gutachten

**Grundsatz gut belegt, Umstellungsjahr und abweichender Restwert offen.** Eine kürzere tatsächliche Nutzungsdauer kann nach § 7 Abs. 4 Satz 2 EStG angesetzt werden, wenn sie für das konkrete Gebäude hinreichend belegt ist. Der BFH lässt geeignete sachverständige Methoden zu. Maßgeblich ist, welchen Zustand das Gutachten für welchen Stichtag nachvollziehbar belegt. Aus dem Datum seiner Erstellung oder Vorlage ergibt sich weder automatisch der Januar dieses Jahres als Umstellungszeitpunkt noch eine rückwirkende Änderung bestandskräftiger Bescheide. Ein später erstelltes Gutachten kann einen früheren Stichtag belegen. Ob frühere Jahre geändert werden können, ist zusätzlich verfahrensrechtlich zu beurteilen.

Für einen unterjährig erstellten Nachweis ohne eindeutigen Bewertungsstichtag lässt sich aus den Quellen keine allgemeine Januarregel ableiten. Bei abweichender bisheriger AfA sollte das Cockpit die rechnerische und die steuerlich berücksichtigte AfA getrennt ausweisen. Unterlassene AfA ist nicht ohne Weiteres in einem späteren Jahr als Sammelbetrag nachholbar. Überhöhte Abzüge können das verbleibende Abschreibungsvolumen mindern. Eine universelle Restwertformel für beide Fälle lässt sich daraus nicht ableiten. Dafür sind unter anderem Bestandskraft, AfA-Methode und mögliche Berichtigungen der Vorjahre relevant.

**Fundstellen** · BFH vom 28.07.2021, IX R 25/19, und vom 23.01.2024, IX R 14/23. [§ 7 Abs. 4 EStG](https://www.gesetze-im-internet.de/estg/__7.html) · [BMF zur Aufhebung des Schreibens von 2023](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-12-01-afa-von-gebaeuden.html)

### C2 · Nachträgliche Herstellungskosten bei kürzerer Nutzungsdauer

**Plausibler Ansatz mit Voraussetzungen.** Die AfA-Richtlinien sehen für Gebäude eine Bemessung nach der Restnutzungsdauer vor, wenn sich das Gebäude einschließlich der nachträglichen Herstellungskosten bei Anwendung des bisherigen Prozentsatzes innerhalb der tatsächlichen Nutzungsdauer nicht voll abschreiben lässt. Bei bereits belegter kürzerer Nutzungsdauer ist es plausibel, den verbleibenden Gebäuderestwert und die dem Gebäude zuzurechnenden nachträglichen Herstellungskosten gemeinsam über die maßgebliche Restnutzungsdauer zu verteilen. Zu klären bleibt, ob die Maßnahme selbst die Nutzungsdauer verändert hat. Für einen konkreten Plan sind das Entstehungs- beziehungsweise Fertigstellungsjahr der Maßnahme, die einschlägige zeitliche Verwaltungsregel und der gültige Nutzungsdauernachweis erforderlich. Ein eigener abschreibbarer Einbau kann eine gesonderte Beurteilung erfordern.

**Fundstellen** · R 7.4 Abs. 9 EStR und [§ 7 Abs. 4 EStG](https://www.gesetze-im-internet.de/estg/__7.html)

### C3 · Teilverkauf nach mehreren Erwerben

**Plausible Rechenannahme, rechtlich nicht abschließend belegt.** Bei einem undifferenzierten Verkauf der Hälfte eines aus zwei Erwerben aufgebauten Anteils ist die anteilige Kürzung beider Erwerbskomponenten eine nachvollziehbare Modellierung. Bei ursprünglichen Gebäude-Bemessungsgrundlagen von 100.000 € und 160.000 € bleiben dann 50.000 € und 80.000 € als fortgeführte ursprüngliche Bemessungsgrundlagen. Die anteilig bisher abgezogene AfA ist je Erwerb zusätzlich zu berücksichtigen. Die Summe von 130.000 € ist daher für sich genommen kein steuerlicher Restwert. Kaufvertrag und dingliche Zuordnung können für die Behandlung entscheidend sein. Für eine allgemeingültige Zuordnungsregel in genau dieser Konstellation liefert die ausgewertete Dokumentation keine eindeutige Primärquelle.

**Fundstellen** · [§ 7 EStG](https://www.gesetze-im-internet.de/estg/__7.html) · [Prüfbericht, Frage 11 und Rechenbeispiel](https://github.com/DanielUtsch85/vermieter-cockpit/blob/main/docs/germany/pruefbericht-2026-11-01.md)

### C4 · Einbauküche und spätere Ergänzung

**Grundfall gut belegt, Ergänzung einzelfallabhängig.** Eine vollständig erneuerte Einbauküche ist nach dem BFH regelmäßig ein einheitliches bewegliches Wirtschaftsgut. Ausgangspunkt sind zehn Jahre lineare AfA mit monatsanteiligem Beginn im Anschaffungsmonat. Eine Reparatur kann laufender Erhaltungsaufwand sein. Die Erneuerung der gesamten Küche führt grundsätzlich zu einem neuen Wirtschaftsgut. Bei einer wesentlichen Ergänzung ist zuerst zu bestimmen, ob sie Teil der bestehenden Küche wird, ein eigenständiges Wirtschaftsgut bildet oder nur deren bisherigen Zustand wiederherstellt.

Falls die Ergänzung aktivierungspflichtig ist, Teil der bestehenden Küche wird und deren Restnutzungsdauer unverändert bleibt, ist die Verteilung von Restbuchwert und Zugang über die Restnutzungsdauer ein plausibler Ansatz. Beispiel für einen Zugang zum Jahresbeginn: 4.000 € Restbuchwert plus 2.000 € aktivierungspflichtige Ergänzung ergeben bei vier Restjahren 1.500 € pro Jahr. Bei einem unterjährigen Zugang ist die zeitliche Behandlung zusätzlich zu prüfen. Aus dem Küchenurteil allein folgt für die Ergänzung keine allgemeine Monatsregel.

**Fundstellen** · [BFH vom 03.08.2016, IX R 14/15](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE201610271/) · [§ 7 Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__7.html) · R 7.4 Abs. 9 EStR

### D1 · Zehn-Tage-Regel bei vierteljährlichen, halbjährlichen oder jährlichen Darlehenszinsen

**Wahrscheinlich anwendbar, sofern die Zinszahlungen regelmäßig wiederkehren.** § 11 EStG setzt kein monatliches Intervall voraus. Planmäßig wiederkehrende Zinszahlungen aus einem Dauerschuldverhältnis sprechen daher auch bei längeren Intervallen für die Einordnung als regelmäßig wiederkehrende Ausgaben. Für die Verschiebung ins Jahr der wirtschaftlichen Zugehörigkeit müssen nach der BFH-Rechtsprechung **Zahlung und Fälligkeit** im Zehn-Tage-Zeitraum um den Jahreswechsel liegen. Hinzu kommt die wirtschaftliche Zugehörigkeit zum angrenzenden Kalenderjahr. Darlehensvertrag oder verbindlicher Zahlungsplan, Zinsabrechnung und Zahlungsbeleg sind die maßgeblichen Nachweise. Bei einer gemischten Rate ist der Zinsanteil separat zu beurteilen. Für die exakte Konstellation der längeren Zinsintervalle liegt in den ausgewerteten Unterlagen keine unmittelbare BFH-Fallentscheidung vor.

**Fundstellen** · [§ 11 EStG](https://www.gesetze-im-internet.de/estg/__11.html) · BFH vom 16.02.2022, X R 2/21, zu Fälligkeit und Zahlung innerhalb des Zehn-Tage-Zeitraums.

### Bedeutung für die AfA-Erfassung im Projekt

Die Recherche stützt insbesondere die Regeln zur Kaufpreisaufteilung und zur 15-%-Prüfung. Für die Umsetzung bleiben die feste Warnschwelle, Bauzeitzinsen, die Umstellung und der Restwert bei späterem Nutzungsdauernachweis, der Teilverkauf und spätere Küchenzugänge prüfbedürftig. Die im Repository festgelegte Freigabe je Stufe erfordert weiterhin die dort benannten Nachweise und Projektentscheidungen.

[Freigabeprotokoll](https://github.com/DanielUtsch85/vermieter-cockpit/blob/main/docs/development/freigabe-afa-erfassung.md) · [Beratungsfragen](https://github.com/DanielUtsch85/vermieter-cockpit/blob/main/docs/germany/beratungsfragen.md) · [Prüfliste mit amtlichen Fundstellen](https://github.com/DanielUtsch85/vermieter-cockpit/blob/main/docs/germany/verification-checklist.md)
