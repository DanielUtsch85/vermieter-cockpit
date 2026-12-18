# Rechercheauswertung vom 13.12.2026: elf Steuerfragen, abgeglichen mit DE

**Projekt:** Vermieter Cockpit DE
**Datum:** 13.12.2026
**Form:** schriftliche Rechercheauswertung. Der Projektinhaber hat sie am 13.12.2026 im Chat übergeben („Endlich sind alle Antworten da, nimm diese bitte und verarbeite sie“).
**Herkunft:** nach eigener Angabe „ausschließlich auf den vorliegenden Recherchenotizen (Stand 13.12.2026)“; mehrere Primärquellen nur über Sekundärquellen oder maschinelle Zusammenfassungen ausgewertet.
**Bezug:** [`beratungsfragen.md`](beratungsfragen.md), [`verification-checklist.md`](verification-checklist.md), [`pruefbericht-2026-11-01.md`](pruefbericht-2026-11-01.md)
**Nachtrag 15.12.2026:** Eine zweite Recherche beantwortet dieselben elf Fragen: [`steuerrecherche-2026-12-15.md`](steuerrecherche-2026-12-15.md) (Recherche, keine Steuerberatung, kein Live-Abgleich der amtlichen Texte). Sie kennt das BMF-Schreiben vom 26.01.2026 nicht und zitiert bei B1 noch das Schreiben vom 20.10.2017; nach der Entscheidung des Projektinhabers vom 15.12.2026 ist das ein weiterer Grund, P2 (`legalBasis` von `DE_ANSCHAFFUNGSNAHE@1`) erst nach Prüfung der Randnummern am Original anzufassen. P1 (Umstellung der Kennzahl entfällt), P5 (nicht bauen), P6, P7, P8 (Spec ja, Code gesperrt) sind dort am 15.12.2026 entschieden.

**Nachtrag 18.12.2026:** Die Steuerrecherche vom 18.12.2026 hat der Steuerberater am 18.12.2026 mündlich zum Dokument mit Prüfsumme `60add355…` bestätigt (laut Projektinhaber): [`steuerrecherche-2026-12-18.md`](steuerrecherche-2026-12-18.md). Damit gilt: BMF 20.10.2017 ist **ersetzt durch BMF 26.01.2026**, BStBl I S. 272 (Abschnitt III, Rn. 54–68; Frist Rn. 62–65, Grenze Rn. 66–68); BMF-Arbeitshilfe Stand März 2026. Die VERIFY-Vermerke zu diesen Fundstellen sind durch die Notiz vom 18.12.2026 aufgelöst; welche Aussagen bestätigt sind, steht dort je Frage und in der Prüfliste.

> **Einordnung:** Die Auswertung ist **Recherche**, keine Bestätigung einer Fachperson. Sie sagt selbst: „Dieser Bericht ist eine Rechercheauswertung und ersetzt keine Steuerberatung.“ Deshalb ändert diese Notiz **keine** Zeile der Prüfliste auf `Fachperson`, **keine** Regelversion und **keinen** Schalter. Sie hält fest, was die Recherche ergibt, wo DE dazu steht und was daraus als Frage an die Steuerberatung und als Entscheidung des Projektinhabers folgt. Alle Zahlen unten sind die erfundenen Beispielwerte der Auswertung; personenbezogene Daten enthält die Notiz nicht.

Die Auswertung nummeriert ihre Fragen A1 bis D1. Diese Kennungen sind **nicht** die Zeilen der Prüfliste (dort ist A1 der Schuldzinsabzug). In dieser Notiz heißen sie deshalb **R-A1** bis **R-D1**.

Einordnung der Auswertung, hier übernommen: **gesichert** = Gesetz oder BFH; **Verwaltungspraxis** = BMF-Schreiben, Richtlinien, Hinweise, Arbeitshilfe; **Einzelentscheidung** = Finanzgericht; **offen** = nicht entschieden oder keine Quelle gefunden; **eigene Ableitung** = Schluss der Recherche ohne ausdrücklichen Beleg.

---

## 1. Was sich 2025/2026 geändert hat (laut Auswertung)

- **BMF-Schreiben vom 26.01.2026** (Abgrenzung Erhaltungsaufwand, Anschaffungs-, Herstellungs- und anschaffungsnahe Herstellungskosten) ersetzt die Schreiben vom 18.07.2003 und vom **20.10.2017** und gilt in allen offenen Fällen. Sein Abschnitt III (Rn. 54–68) regelt die anschaffungsnahen Herstellungskosten, darunter die taggenaue Frist (Rn. 62) und das Kriterium „erbrachte Bauleistung“ mit Schätzung (Rn. 63). Die Randnummern stammen aus einer maschinellen Auswertung eines PDF-Abdrucks (**VERIFY**); eine BStBl-Fundstelle fehlt. **Folge für DE:** Wo DE das Schreiben vom 20.10.2017 zitiert, ist der Verweis veraltet. Umgestellt ist in diesem PR nur `beratungsfragen.md` (Abschnitt 4); `api-design.md` §58B, Prüfliste A2a und `legalBasis` von `DE_ANSCHAFFUNGSNAHE@1` zitieren noch das alte Schreiben und folgen mit P2.
- **BMF-Schreiben vom 22.02.2023** (kürzere Nutzungsdauer, Gutachteranforderungen) ist mit Schreiben vom **01.12.2025** aufgehoben. DE führt das bereits so (`depreciation.md` B7, Prüfliste B7, `api-design.md` §59G: „DE judges nothing“). Keine Änderung nötig.
- **BMF-Arbeitshilfe zur Kaufpreisaufteilung:** Fassung „Stand Februar 2026“ (Vorfassung 24.01.2025); was sich geändert hat, ist nicht nachvollziehbar dokumentiert. DE nennt an mehreren Stellen „Stand März 2026“; die Auswertung nennt „Februar 2026“ (veröffentlicht laut KPMG am 11.03.2026). **VERIFY**, welche Bezeichnung zutrifft.
- **Neue Rechtsprechung:** BFH 14.01.2025, IX R 19/24 (Rücklage erst bei Verausgabung, Hinweis auf § 6 Abs. 1 Nr. 1a EStG); FG München 26.06.2026, 8 K 1147/23 (spätes Gutachten mit Stichtag Erwerb, ab Anschaffung in offenen Jahren); FG Münster 02.04.2025, 14 K 654/23 E; FG Berlin-Brandenburg 09.07.2026, 5 K 1107/24 (Vertragsaufteilung trotz 29,86 % Unterschreitung anerkannt); Revision IX R 22/25 zu § 23 EStG anhängig.
- **Noch nicht in Kraft:** **§ 6f EStG** (Jahressteuergesetz 2026, Kaufpreisaufteilung). Bundestag 12.11.2026 beschlossen; Bundesrat berät am **18.12.2026**; nicht verkündet. Soll nur für Kaufverträge **nach der Verkündung** gelten. § 7 Abs. 4 Satz 2 EStG bleibt im Bundestagsbeschluss unverändert; die Ausschussempfehlung des Bundesrats wollte ihn auf die Fertigstellung beschränken, ein Vermittlungsverfahren ist nicht ausgeschlossen. Die Auswertung empfiehlt: § 6f EStG nur als angekündigte Regel mit Datumsschalter führen.

---

## 2. Die elf Fragen, abgeglichen mit DE

Je Frage: die Kurzantwort der Auswertung, ihre Einordnung, wo DE heute steht, und die Folge. „Folge“ ist ein **Vorschlag**; entschieden ist davon nichts.

### R-A1. Warnschwelle der Kaufpreisaufteilung

- **Auswertung:** Eine feste Schwelle ist als Prüfanlass vertretbar, nicht als Rechtsgrenze (BFH IX R 12/14, IX R 26/19: Gesamtwürdigung, Abweichung nur Indiz). Die Gerichte messen die **relative Abweichung des vertraglichen Bodenwerts vom Vergleichs-Bodenwert**, nicht Prozentpunkte des Bodenanteils. Einzelentscheidungen: unter etwa 10 % unbeachtlich (FG München 12 K 861/19: 9,88 %), FG Düsseldorf 13 K 1262/21 E korrigiert bei 29,7 % (21,2 % gegen den gerichtlichen Bodenwert; **VERIFY**, Abschnitt 5), FG Berlin-Brandenburg 5 K 1107/24 erkennt bei 29,86 % an. Vorgeschlagene Orientierung (eigene Ableitung): bis 10 % unauffällig, 10–20 % Graubereich, ab etwa 20–30 % erhöhtes Risiko. Richtung unterscheiden: zu niedriger Bodenanteil „Beanstandungsrisiko“, zu hoher „möglicherweise verschenkte AfA“. Herkunft des Vergleichswerts (Gutachten nach ImmoWertV, eigene Verkehrswertermittlung, Arbeitshilfe, reiner Bodenrichtwert) und Kaufvertragsdatum (wegen § 6f EStG) als Felder.
- **Einordnung:** Maßstab und Indizwirkung gesichert; Zahlenwerte Einzelentscheidungen; Stufung, Richtung und Rangfolge eigene Ableitung.
- **DE heute:** `DE_LAND_BUILDING_PLAUSIBILITY@1` (VC-X-44, `api-design.md` §58T) warnt mit `ALLOCATION_DEVIATES_FROM_COMPARISON` ab **10 Prozentpunkten des Grundstücksanteils** in beide Richtungen; der Wert ist ausdrücklich vorläufig (Entscheidung des Projektinhabers, 2026-11-06). Die Warnung ändert keine Zahl. Die Vergleichsbewertung trägt eine Quelle.
- **Befund:** Die Auswertung rechnet nach: Im Fall FG Düsseldorf liegen Vertrag (32,7 %) und Gericht (40,5 %) **7,8 Prozentpunkte** auseinander; die heutige Schwelle hätte geschwiegen, obwohl das Gericht korrigierte. Bei kleinen Bodenanteilen wird das stärker (10 % gegen 19 %: 9 Punkte, relativ 47 %).
- **Folge (Vorschlag, Frage P1 unten):** Die Kennzahl auf die relative Abweichung umstellen, (Vergleichs-Bodenwert − vertraglicher Bodenwert) ÷ Vergleichs-Bodenwert, die Prozentpunkte daneben anzeigen. Die Entscheidung vom 06.11.2026 sieht vor, eine Antwort der Steuerberatung vor der Freischaltung von Stufe 1 in `@1` einzuarbeiten; eine Recherche ist keine solche Antwort. Deshalb entscheidet der Projektinhaber, ob er die Kennzahl jetzt ändert oder die Antwort der Kanzlei abwartet (`beratungsfragen.md` §2 ist entsprechend neu gefasst).

### R-B1. Dreijahresfrist

- **Auswertung:** Frist taggenau ab Übergang des wirtschaftlichen Eigentums (BMF 26.01.2026, Rn. 62); es zählt die bis Fristende **erbrachte Bauleistung**, notfalls geschätzt (Rn. 63); Abschluss, Abrechnung und Zahlung sind unerheblich. Fristende nach § 108 Abs. 1 AO mit §§ 187 Abs. 1, 188 Abs. 2 BGB (Übergang 01.07.2023 → Fristende 01.07.2026, 24 Uhr); bei Übergang „zum 01.07., 0:00 Uhr“ vorsorglich der 30.06.2026 (eigene Ableitung). Keine Schätzmethode vorgegeben.
- **Einordnung:** Verwaltungspraxis; Fristende-Berechnung und Schätzmethode eigene Ableitung.
- **DE heute:** Stimmt. Das Fenster läuft vom `economicTransferDate` bis zum selben Kalendertag drei Jahre später, beide einschließlich, nach denselben Vorschriften (`api-design.md` §58B); gemessen wird seit VC-X-38 die Leistung, mit belegten Leistungsständen (§59F). Die Prüfliste A2a ist seit dem 01.11.2026 `Fachperson`.
- **Folge:** Nur die Fundstelle (Abschnitt 4). Neu für die Steuerberatung: welche Schätzmethode das Finanzamt annimmt und ob bei einem Übergang „zum 0:00 Uhr“ der Vortag zählt (`beratungsfragen.md` §1). Die Ein-Tages-Option ist ein Vorschlag, nicht in DE.

### R-B2. Die 15-%-Grenze

- **Auswertung:** Bestätigt: Summe über drei Jahre, netto, nach Erstattungen Dritter, schädlich erst **über** 15 %, dann sind alle Aufwendungen Herstellungskosten; bei Überschreiten erhöht der **Bruttobetrag** die AfA-Basis; eine spätere Erstattung mindert die AfA-Basis (BFH IX R 25/14; BMF Rn. 54, 67). Schönheitsreparaturen, Standardhebung und verdeckte Mängel einbeziehen; Erweiterungen, jährlich übliche Erhaltungsarbeiten, nach Erwerb entstandene Schäden und Mieterabfindungen ausschließen. Eine Überschreitung im zweiten oder dritten Jahr ändert bestandskräftige Vorjahre (§ 175 Abs. 1 Satz 1 Nr. 2 AO; BMF Rn. 68). **Vergleichsbasis mit anteiligen Nebenkosten** gut vertretbar, aber im Abschnitt III nicht ausdrücklich amtlich. **Offen:** KfW- und BAFA-Zuschüsse (Abzug plausibel, eigene Ableitung), Eigenleistung und Planungskosten, Einbauküche, Inventar, Außenanlagen (voraussichtlich weder Prüfsumme noch Basis).
- **Einordnung:** Kern gesichert; Ausschlüsse teils Verwaltungspraxis; Nebenkosten, Zuschüsse eigene Ableitung; die übrigen Positionen offen.
- **DE heute:** Stimmt in der Mechanik (strikt „mehr als“, netto, Erstattungen, alle Kosten des Zeitraums; Prüfliste A2, Prüfbericht 15/16). Die Basis ist Kaufpreis plus aktive Erwerbsnebenkosten ohne Finanzierungskosten (`api-design.md` §58B, Frage 5).
- **Folge:** Die offenen Positionen gehen als Einzelfragen an die Steuerberatung (`beratungsfragen.md` §1). Ob DE eine Vorwarnstufe (etwa ab 12–13 %) und einen Hinweis auf die rückwirkende Änderung braucht, ist Frage P4 unten.

### R-B3. WEG, Hausgeld, Rücklage

- **Auswertung:** Der Anteil an Instandsetzungen des Gemeinschaftseigentums zählt nach Hessischem FG 18.06.2024 (Aktenzeichen **10 K 1736/19**, nicht 4 K) zur 15-%-Prüfung der Wohnung, entschieden aber nur für selbst veranlasste Arbeiten. Rücklagenzuführungen zählen nicht (BFH IX R 19/24: erst bei Verausgabung); der BFH geht dort selbst davon aus, dass rücklagenfinanzierte Maßnahmen anschaffungsnahe Herstellungskosten sein können (Nebenbemerkung). Für die Frist zählt die Ausführung der Bauleistung. Zwei Zeitebenen (eigene Ableitung): Ausführung für die 15-%-Prüfung, Verausgabung bzw. Zahlung für das Abzugsjahr. **Offen:** ob bei Rücklagenfinanzierung die Verausgabung durch die WEG die Bauleistung als Zeitpunkt verdrängt. Unterlagen: Beschluss, Rechnungen der WEG mit Leistungszeitraum, Verwalterbestätigung zum Leistungsstand, Rücklagenentwicklung.
- **Einordnung:** Einzelentscheidung plus BFH-Nebenbemerkung; hausgeld- und rücklagenfinanzierte Fälle offen.
- **DE heute:** Hausgeld-Instandsetzung zählt, datiert nach der Leistung (VC-X-27, §58M; Prüfbericht Frage 20, `Fachperson`); über 15 % kein Umbuchen des Hausgeld-Anteils, sondern `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` (offene Frage VC-X-56, `beratungsfragen.md` §4). Rücklagenzuführung nicht.
- **Folge:** Die Zeitpunktfrage bei Rücklagenfinanzierung geht an die Steuerberatung (`beratungsfragen.md` §1). Keine Änderung an DE ohne Antwort.

### R-B4. Aufteilung und Nebenkosten

- **Auswertung:** Der Vertrag bindet, solange er die realen Werte nicht grundsätzlich verfehlt; sonst Verhältnis der Verkehrswerte (keine Restwertmethode); Vergleichs-, Ertrags- und Sachwertverfahren gleichrangig (BFH IX R 12/21). Die Arbeitshilfe ist bis zur Verkündung des § 6f EStG nur Schätzhilfe. Nebenkosten im selben Verhältnis (durchgängige Praxis, kein eigener BFH-Rechtssatz); Notar und Grundbuch für die Grundschuld sind Geldbeschaffungskosten, nicht Anschaffungskosten. Gemischte Notarrechnungen aufteilen. Das FG Berlin-Brandenburg 2026 soll bei Mehrfamilienhäusern grundsätzlich das Sachwertverfahren sehen; das steht in Spannung zum BFH und soll nicht als Regel übernommen werden.
- **Einordnung:** Kern gesichert; Arbeitshilfe Verwaltungspraxis; § 6f EStG geplant, nicht in Kraft.
- **DE heute:** Stimmt: P8-D3 (Vertrag übernehmen), Nebenkosten im Verhältnis der Aufteilung, Finanzierungskosten nicht (`api-design.md` §58B Frage 5; VC-X-42).
- **Folge:** Ein Kaufvertragsdatum als Schalter für § 6f EStG wird erst nach der Verkündung spezifiziert (Frage P3 unten). Neu an die Steuerberatung: Gutachten bei Erwerben nach Verkündung, mitübernommene Erhaltungsrücklage (`beratungsfragen.md` §2).

### R-B5. Bauzeitzinsen

- **Auswertung:** In die AfA-Basis nur, wenn die Zinsen bei Zahlung **keine** Werbungskosten waren (etwa Bau zunächst zum Verkauf, dann Vermietung; BFH 23.05.2012, IX R 2/12, § 255 Abs. 3 Satz 2 HGB). Im Normalfall Sofortabzug, kein Wahlrecht (BFH 07.11.1989, IX R 190/85); ob ein Wahlrecht noch besteht, hat der BFH 2012 offengelassen. Fundstellen unsicher: „BStBl II 2012, 674“ nicht gefunden (nur BFH/NV 2012, 1383); die Zinsregel steht in der gelesenen Fassung in **R 6.3 Abs. 4** EStR, nicht Abs. 5.
- **Einordnung:** Sonderfall gesichert; Wahlrecht im Normalfall offen.
- **DE heute:** Stimmt im Kern. Bauzeitzinsen sind eine eigene Kategorie (`ConstructionPeriodInterest`, VC-X-36, `api-design.md` §59E, nach Prüfbericht Frage 23, `Fachperson`): `advanceExpenseDeductible: true` macht `CAPITALIZED` unmöglich (kein freies Wahlrecht); aktiviert wird nur der Anteil der Mittel für das Gebäude (`buildingFundsShare`, nie für den Boden), im Herstellungszeitraum, mit der Behandlung der Vorjahre (`earlierYearsTreatment`) und Belegen.
- **Folge:** Keine Änderung an DE. Die Auswertung bestätigt die Bedingungen und kehrt nur die Frage an die Kanzlei um: vom Normalfall Sofortabzug ausgehen und fragen, ob im Bestand ein Ausnahmefall vorliegt (`beratungsfragen.md` §10 neu). Die zwei unsicheren Fundstellen sind als VERIFY vermerkt.

### R-C1. Kürzere Nutzungsdauer mit spätem Nachweis

- **Auswertung:** Das Wahlrecht nach § 7 Abs. 4 Satz 2 EStG besteht fort. Entscheidend sind der **Bewertungsstichtag** (Erwerb) und die **verfahrensrechtliche Offenheit** der Jahre, nicht das Erstellungsdatum des Gutachtens: In offenen Jahren ab Anschaffung (FG München 8 K 1147/23; FG Münster 14 K 654/23 E). Nach bestandskräftigen Jahren: **tatsächlicher Restwert** (Anschaffungskosten minus in den Bescheiden berücksichtigte AfA) ÷ Restnutzungsdauer ab dem **ersten offenen Jahr**; die Umstellung „ab Januar des Nachweisjahres“ ist zulässig, aber keine Untergrenze; eine unterjährige Umstellung ist nirgends belegt. Bei Unterabschreibung geht die Differenz nicht verloren, sie verteilt sich auf die Restlaufzeit (Beispiel: 300.000 €, 25 Jahre, 2020–2023 mit 2 % bestandskräftig → 276.000 € ÷ 21 = 13.142,86 € ab 2024). Bei Überabschreibung zwei Wege: Restwert ÷ Restnutzungsdauer (240.000 ÷ 21 = 11.428,57 €) oder nach BFH IX R 12/13 der bisherige Betrag bis zum Verbrauch (12.000 € für 20 Jahre); welcher gilt, ist nicht entschieden. Die Beträge des FG Münster lassen sich nicht exakt nachrechnen (266.261 ÷ 23 × 10 ÷ 12 = 9.647 €, notiert 9.652 €).
- **Einordnung:** Fortbestand des Wahlrechts gesichert; Wirkung in offenen Jahren Einzelentscheidungen; der Wechsel nach Bestandskraft und sein Rechenweg **eigene Ableitung, offen**.
- **DE heute:** §59G (VC-X-41): Umstellung ab Januar des Nachweisjahres `YE` (offene Frage 2, VERIFY); bei abweichend erklärter AfA rechnet DE die Jahre ab `YE` nicht (`DECLARED_AFA_DIFFERS`) und legt den Fall dem Berater vor (Frage 11, VERIFY). Beides ist für Stufe 3 schriftlich zu bestätigen. Der Hinweis des Projektinhabers in `beratungsfragen.md` §4 lautet: „Unterlassene AfA wird bei Gebäuden nicht nachgeholt, zu viel abgezogene AfA mindert den Restwert.“
- **Befund:** Die Auswertung stützt den zweiten Teil dieses Hinweises (der Restwert folgt der berücksichtigten AfA) und widerspricht dem ersten für diesen Fall: Wer in bestandskräftigen Jahren 2 % angesetzt hat, hat das Wahlrecht noch nicht ausgeübt; die Differenz verteilt sich auf die Restlaufzeit. Außerdem kann die Umstellung **vor** `YE` beginnen, wenn frühere Jahre noch offen sind. DE rechnet hier vorsichtig nicht und markiert; falsch rechnet es nichts.
- **Folge:** Die beiden Fragen in `beratungsfragen.md` §4 sind neu gefasst (erstes offenes Jahr, beide Rechenwege bei Überabschreibung). Ob DE den Status je Veranlagungsjahr (bestandskräftig, Vorbehalt, Einspruch, nicht veranlagt) erfassen soll, ist Frage P5 unten. **Zeitlicher Hinweis der Auswertung:** Wer ein Nutzungsdauer-Gutachten erwägt, soll den Antrag nicht aufschieben (Bundesrat 18.12.2026). Das betrifft den Bestand des Projektinhabers, nicht die Software.

### R-C2. Nachträgliche Herstellungskosten

- **Auswertung:** Bei Gebäuden nach § 7 Abs. 4 **Satz 2**: Restwert plus nachträgliche HK auf die **neu geschätzte** Restnutzungsdauer; die Neuschätzung ist Pflicht (R 7.4 Abs. 9 EStR), die Kosten gelten als zu Jahresbeginn entstanden. Bei Satz 1: höhere Basis, gleicher Satz; Restnutzungsdauer nur, wenn sonst die volle Absetzung nicht erreicht wird (H 7.4 EStH, Beispiel 2: 300.000 € × 2 % = 6.000 €, 208.000 € Rest in 34,7 Jahren). Risiko: Erreicht die neue Restnutzungsdauer die typisierte Dauer, entfällt die Grundlage für Satz 2 (eigene Ableitung). Offen: ab welcher Maßnahme ein neues Gutachten nötig ist; Jahresbeginn (R 7.4 Abs. 9) gegen Beendigung der Arbeiten (H 7.4) bei mehrjährigen Maßnahmen.
- **Einordnung:** Verwaltungspraxis auf BFH-Grundlage.
- **DE heute:** Satz 1: gemeinsame Bemessungsgrundlage, Satz bleibt (`POOLED_BASIS`, Prüfbericht Fragen 6, 9). Bei kürzerer Nutzungsdauer: Restwert + HK über die Restnutzungsdauer; „der bisherige Satz ist eine zulässige, aber nicht zwingende Vereinfachung“ (Prüfbericht Frage 9). Mehrjährige Maßnahmen rechnet DE bis zur Antwort nicht (`PERFORMANCE_SPANS_YEAR_END`).
- **Befund:** Die Auswertung verlangt bei Satz 2 eine **Neuschätzung** der Restnutzungsdauer; DE hat dafür keine Eingabe und verteilt auf die bisherige Restnutzungsdauer. Das ist keine Rechenabweichung, solange die Neuschätzung die alte Dauer bestätigt, wohl aber, wenn sie sie verlängert (Beispiel der Auswertung: 310.000 ÷ 19 = 16.315,79 € gegen 310.000 ÷ 25 = 12.400 €).
- **Folge:** Frage an die Steuerberatung (`beratungsfragen.md` §4); ob DE bei nachträglichen HK eines Satz-2-Gebäudes eine Neuschätzung verlangt, ist Frage P6 unten.

### R-C3. Teilverkauf nach mehreren Erwerben

- **Auswertung:** Getrennte AfA-Reihen je Erwerb gesichert (BFH 14.11.2023, IX R 1/22; FG Hamburg 1 K 248/10). Welche Reihe beim Teilverkauf abgeht, ist **nicht entschieden**; die quotale Kürzung (im Beispiel 100.000 € und 160.000 €, je zur Hälfte → 50.000 € und 80.000 €) ist die am besten vertretbare Lösung, aber eigene Ableitung. Eine gezielte Zuordnung kommt in Betracht, wenn die Anteile rechtlich selbständig geblieben sind oder der Vertrag einen Erwerb genau bezeichnet; die zentrale Passage des FG Hamburg ist nur maschinell ausgewertet. Die Zuordnung soll für AfA und § 23 EStG gleich sein.
- **Einordnung:** Trennung gesichert; Zuordnung offen.
- **DE heute:** Anteilig über alle Erwerbe; `SHARE_REDUCTION_SPLIT_TO_VERIFY` ist seit dem Prüfbericht vom 01.11.2026 aufgelöst (Frage 11: „anteilig über alle Erwerbe, nicht FIFO/LIFO“, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01).
- **Befund:** Die Recherche stuft die Lösung als nicht belegt ein; die mündliche Bestätigung des Steuerberaters bleibt bestehen. Die Auswertung empfiehlt, C3 als offene Frage zu stellen.
- **Folge:** Keine Änderung an DE. In `beratungsfragen.md` §4 steht eine Nachfrage nach schriftlicher Bestätigung und nach den Voraussetzungen einer gezielten Zuordnung. Eine manuelle Zuordnung mit Pflichtbegründung wäre ein neuer Fall (Frage P7 unten).

### R-C4. Einbauküche und spätere Ergänzung

- **Auswertung:** Einheitliches Wirtschaftsgut, zehn Jahre linear, ab Anschaffungsmonat (BFH IX R 14/15; BMF 16.05.2017). Eine wesentliche Ergänzung: **Restwert zum 1.1. plus Zugang auf die (neu zu schätzende) Restnutzungsdauer**, ab Jahresbeginn des Ergänzungsjahres; weder eine neue Zehnjahresfrist für die ganze Küche noch eine eigene Reihe für den Zugang. Beispiel: 12.000 €, Juli 2022, Ergänzung 2026 für 3.000 € → Restwert 7.800 €, 78 Monate Rest, 10.800 ÷ 6,5 = 1.661,54 € jährlich 2026–2031, 830,77 € in 2032, Summe 15.000 €. Ersatz eines Teils ist Erhaltungsaufwand (Kommentierung), vollständiger Austausch ein neues Wirtschaftsgut. Ob die Jahresbeginn-Fiktion (R 7.4 Abs. 9) für bewegliche Wirtschaftsgüter Muss oder Kann ist, ist nicht verifiziert.
- **Einordnung:** Grundsatz gesichert; Restwertmethode Verwaltungspraxis plus eigene Ableitung.
- **DE heute:** Die Einbauküche läuft als bewegliches Wirtschaftsgut (zehn Jahre, monatsanteilig; Prüfbericht Fragen 12, 13, `Fachperson`). Die AfA einer späteren Ergänzung rechnet DE nicht (`LATER_ITEM_TO_VERIFY`).
- **Folge:** Die Auswertung liefert einen Rechenweg für `LATER_ITEM_TO_VERIFY`. Er ist Recherche; umgesetzt wird er erst nach Bestätigung der Steuerberatung und Entscheidung des Projektinhabers (Frage P8 unten; `beratungsfragen.md` §4).

### R-D1. Zehn-Tage-Regel für Darlehenszinsen

- **Auswertung:** Ja: Auch Quartals-, Halbjahres- und Jahreszinsen sind regelmäßig wiederkehrend; die Länge des Intervalls und gleichbleibende Beträge sind unerheblich (BFH XI R 48/05, VIII R 47/70). Abweichende Zuordnung nur, wenn die Zinsen wirtschaftlich zu einem anderen Jahr gehören, die **Fälligkeit** und die **Zahlung** beide im Fenster 22.12. bis 10.01. liegen (BFH X R 2/21); dann zwingend, ohne Wahlrecht; keine Verlängerung wegen Wochenende (H 11 EStH). Eine freiwillige Zahlung vor Fälligkeit hilft nicht (BFH VIII R 25/20). Die Übertragung auf Darlehenszinsen eines Vermieters ist eigene Ableitung. **Offen:** Zinsperioden über den Jahreswechsel (etwa 15.10. bis 14.01.), Bankarbeitstag-Klauseln, Abfluss bei SEPA-Lastschrift. Jahresbescheinigungen der Bank weisen oft periodengerecht aus und weichen dann vom steuerlich maßgeblichen Jahr ab.
- **Einordnung:** Grundsätze gesichert; Anwendung auf diesen Fall eigene Ableitung.
- **DE heute:** Stimmt: `DE_CASH_TIMING@1` verschiebt nur mit erfasster Fälligkeit und Zahlung im Fenster (VC-X-39, VC-X-53); die Frage nach Intervallen über einen Monat ist offen (`beratungsfragen.md` §3, Nachfrage).
- **Folge:** Die Recherche stützt die Umsetzung; die Nachfrage bleibt offen, bis die Steuerberatung antwortet, und nennt jetzt die Sonderfälle. Die Plausibilitätsprüfung auf die Zahl der Raten je Jahr ist Frage P9 unten.

---

## 3. Fragen an den Projektinhaber (entschieden am 13.12.2026, Abschnitt 3a)

Die Vorschläge, wie sie zur Entscheidung standen. Entschieden sind sie in Abschnitt 3a. Die produktive AfA-Erfassung bleibt deaktiviert.

- **P1. Warnschwelle (R-A1):** Die Kennzahl von `DE_LAND_BUILDING_PLAUSIBILITY` auf die relative Abweichung des Bodenwerts umstellen?
  - *Vorschlag:* ja, in `@1`, solange Stufe 1 nicht freigeschaltet ist, aber erst mit der Antwort der Kanzlei auf `beratungsfragen.md` §2 (die Entscheidung vom 06.11.2026 knüpft das Einarbeiten an die Antwort der Steuerberatung). Bis dahin bleiben die 10 Prozentpunkte; auf Wunsch zeigt DE die relative Zahl vorher schon informativ daneben an (keine neue Warnung).
  - *Alternative:* sofort umstellen, mit 10 % relativ als vorläufigem Wert. Die Richtungstexte und die Herkunft des Vergleichswerts kommen mit derselben Änderung.
- **P2. Veraltete Fundstelle BMF 20.10.2017 (R-B1):** `DE_ANSCHAFFUNGSNAHE@1` zitiert in `legalBasis` „BMF 20.10.2017, Rn. 1 ff.“. Eine Änderung bewegt den gepinnten Hash.
  - *Vorschlag:* in `beratungsfragen.md` ersetzt (dieser PR). **Noch alt, mit P2:** `api-design.md` §58B (die Abschnitte zum gemessenen Datum und die Regeltabelle zu `DE_ANSCHAFFUNGSNAHE@1`), Prüfliste A2a und `legalBasis` von `DE_ANSCHAFFUNGSNAHE@1`; dort „BMF 26.01.2026, Abschnitt III (ersetzt BMF 20.10.2017)“, sobald die Randnummern geprüft sind. In der Regel `@1` in place vor dem Go-live auf „BMF 26.01.2026, Abschnitt III“ ändern, wenn die Randnummern am Original geprüft sind, mit dem Hash vorher im Kommentar (tax-rule-change, Abschnitt 2). Inhaltlich ändert sich nichts: beide Schreiben stellen auf die Durchführung ab.
  - *Alternative:* `@1` unverändert lassen und die neue Fundstelle erst mit einer `@2` führen.
- **P3. § 6f EStG (R-B4):** Ein Kaufvertragsdatum als Schalter vorbereiten?
  - *Vorschlag:* nein, erst nach der Verkündung spezifizieren; bis dahin gilt für alle Verträge die BFH-Rechtsprechung, und DE ändert nichts. Nach dem 18.12.2026 prüft die Coding-Session den Stand und legt eine Spezifikation vor.
- **P4. Vorwarnstufe und rückwirkende Änderung bei 15 % (R-B2):** Eine informative Vorwarnung ab etwa 12–13 % und einen Hinweis auf § 175 AO?
  - *Vorschlag:* ja als eigener, kleiner Spec-Punkt, nur informativ, keine Zahl ändert sich.
  - *Alternative:* nichts, die Prüfung zeigt den Stand ohnehin.
- **P5. Status je Veranlagungsjahr (R-C1):** bestandskräftig, Vorbehalt der Nachprüfung, Einspruch offen, nicht veranlagt erfassen, damit DE das erste offene Jahr kennt?
  - *Vorschlag:* erst nach der Antwort der Steuerberatung auf die neu gefasste Frage in §4 spezifizieren; bis dahin rechnet DE in diesen Fällen weiter nicht (`DECLARED_AFA_DIFFERS`).
- **P6. Neuschätzung bei Satz-2-Gebäuden (R-C2):** Bei nachträglichen HK eines Gebäudes mit kürzerer Nutzungsdauer eine neu geschätzte Restnutzungsdauer verlangen?
  - *Vorschlag:* nach der Antwort der Steuerberatung; bis dahin ein offener Hinweis an solchen Jahren statt einer stillen Annahme.
- **P7. Gezielte Zuordnung beim Teilverkauf (R-C3):** eine manuelle Zuordnung zu einem Erwerb mit Pflichtbegründung zulassen?
  - *Vorschlag:* nein, solange die Steuerberatung die Voraussetzungen nicht nennt; die anteilige Lösung bleibt.
- **P8. Spätere Ergänzung der Einbauküche (R-C4):** den Rechenweg der Auswertung (Restwert zum 1.1. plus Zugang ÷ Restnutzungsdauer) umsetzen?
  - *Vorschlag:* erst nach Bestätigung durch die Steuerberatung; bis dahin bleibt `LATER_ITEM_TO_VERIFY`.
- **P9. Plausibilität der Zinsraten (R-D1):** eine Prüfung der Zahl der Raten je Jahr (nicht drei oder fünf Quartalsraten) und Prüffälle für Perioden über den Jahreswechsel und Fälligkeiten nahe 22.12./10.01.?
  - *Vorschlag:* ja als Spec-Punkt für die Darlehen (informativ).

## 3a. Entscheidung des Projektinhabers, 2026-12-13

Im Chat, wörtlich:

> P1–P9 (VC-X-99), alle wie vorgeschlagen, mit drei Präzisierungen:
>
> • P1 Warnschwelle: @1 bleibt bei 10 Prozentpunkten, bis die Kanzlei auf §2 antwortet. Jetzt schon: die relative Abweichung des Bodenwerts informativ daneben anzeigen, ohne neue Warnung, dazu die Richtung („Bodenanteil niedriger/höher als Vergleich“). Die Umstellung der Kennzahl selbst kommt mit der Antwort, in @1, solange Stufe 1 nicht freigeschaltet ist. Hinweis für den Spec-Punkt: Der Befund ruht auf der FG-Düsseldorf-Zahl (19,3 % oder 21,2 %, Abschnitt 5); die relative Anzeige ist davon unabhängig, die Schwelle nicht.
> • P2 Fundstelle: legalBasis von DE_ANSCHAFFUNGSNAHE@1 erst ändern, wenn die Randnummern am Original geprüft sind, dann in place mit altem Hash im Kommentar, vor dem Go-live. Die Dokumente (§58B, Prüfliste A2a) dürfen sofort „BMF 26.01.2026, Abschnitt III (ersetzt BMF 20.10.2017; Randnummern ungeprüft)“ schreiben.
> • P3 § 6f EStG: nein, erst nach Verkündung. Die Programmiersitzung prüft nach dem 18.12. den Stand und legt dann eine Spec vor.
> • P4 Vorwarnstufe: ja, informativ ab 12 % der Vergleichsbasis, mit einem Satz zu § 175 AO; keine Zahl ändert sich, eigener kleiner Spec-Punkt.
> • P5 Status je Veranlagungsjahr: erst nach der Antwort der Steuerberatung; DECLARED_AFA_DIFFERS bleibt.
> • P6 Neuschätzung bei Satz 2: nach der Antwort; bis dahin ein offener Hinweis an solchen Jahren, keine stille Annahme.
> • P7 gezielte Zuordnung: nein, anteilig bleibt.
> • P8 Einbauküche: erst nach Bestätigung; LATER_ITEM_TO_VERIFY bleibt.
> • P9 Zinsraten: ja, informative Plausibilitätsprüfung der Ratenzahl je Jahr plus die genannten Prüffälle, als Spec-Punkt bei den Darlehen.
>
> Reihenfolge: P1-Anzeige, P4 und P9 als ein gemeinsamer kleiner Spec-PR nach Schritt 4; alles andere wartet auf die Kanzlei. Die produktive AfA-Erfassung bleibt deaktiviert.

Was daraus folgt (keine Fachperson hat bestätigt; Recherche bleibt Recherche):

- **Sofort, in der Dokumentation (P2):** `api-design.md` §58B (die drei Stellen zum gemessenen Datum und zum Streifen nach dem Fensterende) und Prüfliste A2a schreiben „BMF 26.01.2026, Abschnitt III (ersetzt BMF 20.10.2017; Randnummern ungeprüft)“. Unverändert bleiben `legalBasis` von `DE_ANSCHAFFUNGSNAHE@1`, der gepinnte Hash und die Regeltabelle in §58B, die den Code wiedergibt. Sie ändern sich erst, wenn die Randnummern am Original geprüft sind: in place, mit dem alten Hash im Kommentar, vor dem Go-live (`tax-rule-change`, Abschnitt 2).
- **Ein gemeinsamer kleiner Spec-PR nach Schritt 4 von Weg C (VC-X-100):**
  - P1: die relative Abweichung des Bodenwerts informativ neben den Prozentpunkten, mit der Richtung, ohne neue Warnung;
  - P4: eine informative Vorwarnung ab 12 % der Vergleichsbasis mit einem Satz zu § 175 AO;
  - P9: eine informative Plausibilitätsprüfung der Zahl der Zinsraten je Jahr mit den Prüffällen bei den Darlehen.
  In keinem der drei ändert sich eine Zahl. Spezifiziert in `api-design.md` §58Y, die neun Fragen am 14.12.2026 entschieden (alle wie vorgeschlagen, mit Anmerkungen zu 4 und 9); umgesetzt mit dem Code-PR zu VC-X-99.
- **Wartet auf die Kanzlei:** die Umstellung der Kennzahl in P1 (`@1` bleibt bis dahin bei 10 Prozentpunkten), P5, P6 (bis dahin ein offener Hinweis an solchen Jahren, mit dem Spec-Punkt), P8.
- **Nein:** P3 vor der Verkündung (nach dem 18.12.2026 prüft die Programmiersitzung den Stand und legt dann eine Spezifikation vor), P7.

---

## 4. In diesem Pull Request geändert

- `beratungsfragen.md`: Fundstelle BMF 26.01.2026 statt 20.10.2017; §1 um Schätzmethode, Fristende, offene Positionen der 15-%-Prüfung und den Zeitpunkt bei Rücklagenfinanzierung ergänzt; §2 Nachfrage neu gefasst (relative Abweichung, Richtung, Herkunft des Vergleichswerts, Kaufvertragsdatum, § 6f EStG, Gutachten, mitübernommene Rücklage); §3 Nachfrage um Fälligkeitserfordernis und Sonderfälle ergänzt; §4 Fragen zur kürzeren Nutzungsdauer, Neuschätzung, Teilverkauf und Einbauküche neu gefasst; §10 Bauzeitzinsen neu.
- `verification-checklist.md`: Hinweis auf diese Notiz; die Zeilen behalten ihr „Bestätigt durch“.
- Nicht geändert: Regelmodule, gepinnte Hashes, Schalter, Freigabestufen. Noch mit dem Schreiben vom 20.10.2017 (folgen mit P2): `api-design.md` §58B und die Regeltabelle, Prüfliste A2a, `legalBasis` von `DE_ANSCHAFFUNGSNAHE@1`. *(Nachtrag 13.12.2026, nach der Entscheidung in Abschnitt 3a: §58B und Prüfliste A2a zitieren jetzt das Schreiben vom 26.01.2026; `legalBasis` und die Regeltabelle folgen nach der Prüfung der Randnummern.)*

## 5. Vor Verwendung am Originaltext zu prüfen (aus der Auswertung)

> **Stand 18.12.2026:** Die Fundstellen zum BMF-Schreiben vom 26.01.2026 (BStBl I S. 272, Rn. 54–68) und zur Arbeitshilfe (Stand März 2026) sind bestätigt; siehe [`steuerrecherche-2026-12-18.md`](steuerrecherche-2026-12-18.md) Abschnitt 4. Die übrigen Punkte bleiben, wie sie sind.

- BMF 26.01.2026: alle Randnummern (52, 54–68, 77); BStBl-Fundstelle.
- BMF 01.12.2025 (Aufhebung des Schreibens vom 22.02.2023): nicht im Original gelesen; DATEV nennt abweichende Daten.
- JStG 2026: Ergebnis der Bundesratssitzung am 18.12.2026, Verkündungsdatum, Wortlaut von § 6f und § 52 Abs. 14b EStG in der Fassung BT-Drs. 21/9139.
- Hessisches FG 18.06.2024 (10 K 1736/19): Aktenzeichen, Rechtskraft, Passage zum Gemeinschaftseigentum.
- BFH IX R 19/24: Passage zu § 6 Abs. 1 Nr. 1a EStG; Zuordnung der OFD Frankfurt.
- FG Berlin-Brandenburg 5 K 1107/24: Aussage zum Sachwertverfahren, maßgeblicher Bodenrichtwert, Rechtskraft; FG Hamburg zum Bodenrichtwert-Stichtag (Aktenzeichen fehlt).
- Thüringer FG III 740/05, BFH IX R 86/97: nur über Zitate.
- FG Düsseldorf 13 K 1262/21 E: die Bezugssummen der 29,7 % und 21,2 %; aus den Anteilen 32,7 % (Vertrag) und 40,5 % (Gericht) folgen bei gleicher Gesamtsumme relativ 19,3 % (Hinweis im Review zu #480). Der Befund zu P1 ruht auf dieser Zahl.
- BMF-Arbeitshilfe Stand Februar 2026 mit Anleitung: nicht abrufbar.
- H 7.3, H 7.4 EStH, R 7.3, R 7.4 Abs. 9 und 10 EStR: Wortlaut, Beispiele, Muss oder Kann der Jahresbeginn-Regel.
- R 6.3 und H 6.3 EStR/EStH (Absatz 4 oder 5), BFH IX R 2/12 (BStBl-Fundstelle).
- BFH IX R 25/19, IX R 14/23: Volltexte; FG Münster 14 K 654/23 E: Beträge; FG Baden-Württemberg 3 K 738/22: nur Sekundärwiedergabe; FG München 8 K 1147/23: Rechtskraft.
- FG Hamburg 1 K 248/10: Volltext, Zuordnung des 2004 veräußerten Anteils; BMF 14.03.2006: Fundstelle; Revision IX R 22/25.
- BMF 16.05.2017 (Einbauküche): nur Zusammenfassungen.
- H 11 EStH aktuell; BFH X R 44/16 (BStBl 2018 oder 2019); BFH VIII B 58/18 (Datum); weitere nur über Zweitquellen.
- Gesetzeswortlaute (§§ 6, 7, 9, 11, 23 EStG, § 255 HGB, § 82b EStDV, § 1008 BGB): überwiegend nicht eigens abgerufen.
