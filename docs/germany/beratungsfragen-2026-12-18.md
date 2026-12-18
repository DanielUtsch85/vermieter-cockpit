# Fragenkatalog an die Steuerberatung vom 18.12.2026

**Projekt:** Vermieter Cockpit DE
**Stand:** 18.12.2026, Wortlaut des Projektinhabers, unverändert unter der Linie unten bis auf einen Bearbeitungsvermerk in B5, den der Projektinhaber durch seine Bestätigung ersetzt hat (Entscheidung des Projektinhabers, 2026-12-18: „Der Vermerk war eine Arbeitsanweisung an den Projektinhaber, und sie ist erledigt.“); die Überschriften eine Ebene tiefer gesetzt
**Antwort:** die Steuerrecherche vom 18.12.2026, vom Steuerberater am 18.12.2026 mündlich zum Dokument mit der Prüfsumme `60add355…65fc5` bestätigt, laut Projektinhaber: [`steuerrecherche-2026-12-18.md`](steuerrecherche-2026-12-18.md)

> **Einordnung.** Dieser Katalog bittet um eine **schriftliche** Antwort. Am 18.12.2026 hat der Projektinhaber entschieden, dass für das Freigabeprotokoll stattdessen die mündliche Bestätigung zum Dokument mit Prüfsumme genügt: „wir brauchen keine Mail, ich bin das Dokument persönlich mit ihm durchgegangen und zwar heute“ ([`../development/owner-decisions.md`](../development/owner-decisions.md) §9). Die Zahlen im Katalog sind erfunden.

---

## Fragen an die Steuerberatung (Stand 18.12.2026)

**Anlass:** Für die Einkünfte aus Vermietung und Verpachtung führe ich eine eigene Software (Vermieter Cockpit), die unter anderem die AfA, die 15-%-Prüfung bei anschaffungsnahen Herstellungskosten und die Jahresübersicht berechnet. Die Rechenregeln werden eingefroren, sobald die Erfassung produktiv eingeschaltet wird. Deshalb brauche ich zu den Punkten unten eine **schriftliche** Antwort (E-Mail genügt), mit Datum und Ihrer Funktion. Die mündliche Bestätigung des Prüfberichts vom 01.11.2026 habe ich; für die Freigabe der Software zählt nur eine schriftliche Aussage.

**Was ich brauche:** Je Frage „trifft zu“, „trifft nicht zu“ oder „Einzelfall“ mit einem Satz Begründung und, wo möglich, der Fundstelle (Gesetz, Richtlinie, BMF-Schreiben, BFH). Bei „Einzelfall“ bitte sagen, welche Angabe aus meinem Bestand Sie für die Entscheidung brauchen. Alle Zahlenbeispiele unten sind erfunden; die echten Werte besprechen wir im Gespräch.

**Reihenfolge nach Dringlichkeit:** Block A (kürzere Nutzungsdauer), Block B (Freigabe der 15-%-Prüfung und der Grund-und-Boden-Aufteilung), Block C (Einbauküche), Block D (Hausgeld), Block E (weitere offene Punkte, ohne Eile). Die Nummern in Klammern sind die Fragen Ihres Prüfberichts vom 01.11.2026.

---

### Block A: Kürzere Nutzungsdauer eines Gebäudes mit späterem Gutachten (§ 7 Abs. 4 Satz 2 EStG)

Ausgangslage: Ein Gebäude wird seit dem Erwerb mit dem gesetzlichen Satz (2 %) abgeschrieben. Später belegt ein Gutachten eine kürzere Restnutzungsdauer zu einem bestimmten Stichtag. Einige Jahre seit dem Erwerb sind bereits bestandskräftig veranlagt.

**A1. Umstellungszeitpunkt.** Die Software stellt im **Monat des Stichtags des Gutachtens** auf die Verteilung des Restwerts um, frühestens aber im **Januar des ersten verfahrensrechtlich noch offenen Jahres**. Das Ende der Restnutzungsdauer wird vom Stichtag an gezählt und verschiebt sich nicht, wenn die Umstellung wegen bestandskräftiger Jahre später beginnt. Es gibt keine Regel „ab Januar des Jahres, in dem das Gutachten erstellt wurde“. Trifft dieser Rechenweg zu?

Erfundenes Beispiel: Erwerb Januar 2020, Gebäudeanteil 300.000 €, 2 %. Gutachten mit Stichtag 01.07.2024, Restnutzungsdauer 30 Jahre, Ende also Juni 2054.

| | Jahr 2024 noch offen | 2024 und 2025 bestandskräftig |
|---|---|---|
| Umstellung | Juli 2024 | Januar 2026 |
| AfA bis zur Umstellung | 27.000 € (2020 bis Juni 2024) | 36.000 € (2020 bis 2025) |
| Restwert | 273.000 € | 264.000 € |
| Verteilung | 360 Monate bis Juni 2054 | 342 Monate bis Juni 2054 |
| AfA 2024 | 3.000 € + 4.550 € = 7.550 € | 6.000 € (unverändert) |
| AfA ab 2026 je Jahr | 9.100 € | 9.263,16 € |

**A2. Welches Jahr ist „offen“?** Die Software prüft die Bestandskraft nicht; das erste offene Jahr wird bei der Freigabe von Hand eingetragen. Wer kann mir das erste offene Jahr verbindlich nennen, und reicht dafür Ihre Aussage im Rahmen der Veranlagung?

**A3. Restwert bei abweichend erklärter AfA (Ihre Frage 11 im Sinne der Software).** Weicht die in den Bescheiden bis zum Jahr vor der Umstellung berücksichtigte AfA von der rechnerischen ab, welcher Restwert gilt ab der Umstellung?
- (a) **Zu wenig berücksichtigt** (z. B. nur 2 % statt eines höheren Satzes): Gilt der tatsächliche Restwert (Anschaffungskosten minus berücksichtigte AfA) ÷ Restnutzungsdauer, sodass die nicht genutzte Differenz auf die Restlaufzeit verteilt wird? Oder gilt „unterlassene AfA wird nicht nachgeholt“?
- (b) **Zu viel berücksichtigt**: Restwert ÷ Restnutzungsdauer, oder der bisherige Jahresbetrag bis zum Verbrauch des Restvolumens (BFH IX R 12/13)?
- (c) Gilt die Antwort je Miteigentümer getrennt, wenn Miteigentümer getrennt veranlagt werden?

Die Software rechnet in solchen Fällen heute **nicht** weiter und legt den Fall Ihnen vor. Ich möchte wissen, ob sie einen der Fälle (a) oder (b) selbst rechnen darf.

**A4. Nachträgliche Herstellungskosten bei kürzerer Nutzungsdauer (Ihre Frage 9, schriftlich).** Restwert plus nachträgliche Herstellungskosten werden über die verbleibende Restnutzungsdauer verteilt. Bitte schriftlich bestätigen. Zusatzfrage: Nach R 7.4 Abs. 9 EStR ist die Restnutzungsdauer nach einer Maßnahme neu zu schätzen. Ab welcher Größenordnung verlangen Sie ein Ergänzungsgutachten, und was gilt, wenn die neue Restnutzungsdauer wieder die typisierte Dauer erreicht?

**A5. Kürzere Nutzungsdauer allgemein (Ihre Frage 8, schriftlich).** Schwellen „weniger als 33 / 50 / 40 Jahre“, die bisherige AfA geht in das Restvolumen ein, keine beliebige Rückwirkung. Bitte schriftlich bestätigen.

**A6. Teilverkauf nach mehreren Erwerben (Ihre Frage 11, schriftlich).** Ein Eigentümer hat seinen Anteil in zwei Erwerben aufgebaut (erfunden: Gebäudeanteile 100.000 € und 160.000 €) und verkauft die Hälfte seines Anteils. Die Software kürzt beide Erwerbe anteilig (50.000 € und 80.000 € fortgeführte Bemessungsgrundlage, je Erwerb mit seiner bisherigen AfA). Bitte schriftlich bestätigen. Zusatzfragen: Unter welchen Voraussetzungen (Grundbuch, Vertragsklausel) ist stattdessen die Zuordnung zu einem bestimmten Erwerb möglich? Gilt dieselbe Zuordnung für die Zehnjahresfrist des § 23 EStG?

---

### Block B: Schriftliche Bestätigung für die 15-%-Prüfung und die Kaufpreisaufteilung (Ihre Fragen 14 bis 17 und 23)

Ihre Antworten vom 01.11.2026 habe ich mündlich. Bitte bestätigen Sie die folgenden Sätze schriftlich, oder korrigieren Sie sie.

**B1 (Frage 14), Dreijahresfrist.** Maßgeblich ist die Durchführung der Maßnahme, nicht Rechnungs- oder Zahlungsdatum. Die Frist läuft taggenau ab Übergang des wirtschaftlichen Eigentums. Bei einer Maßnahme über das Fristende hinaus zählen die bis zum Fristende erbrachten Leistungen, notfalls geschätzt anhand belegter Leistungsstände. Zusatzfragen: (a) Endet die Frist bei einem Übergang „zum 01.03., 0:00 Uhr“ mit dem letzten Tag des Februars drei Jahre später oder mit dem 01.03.? (b) Material geliefert vor Fristende, Einbau danach: zählt der Materialanteil mit? (c) Welches BMF-Schreiben wenden Sie in offenen Fällen an: das vom 20.10.2017 oder das vom 26.01.2026 (Abschnitt III)? Bitte mit den Randnummern, die die Dreijahresfrist betreffen.

**B2 (Frage 15), Umfang der 15 %.** Alle Aufwendungen des Dreijahreszeitraums ohne Umsatzsteuer, abzüglich Erstattungen, gegen die Anschaffungskosten des Gebäudes einschließlich der dem Gebäude zuzurechnenden Nebenkosten, ohne Grund und Boden. Die Grenze ist „mehr als 15 %“ (bei 200.000 € also ab 30.000,01 €). Schönheitsreparaturen zählen mit; Erweiterungen und jährlich übliche Erhaltungsarbeiten nicht. Ein nach dem Erwerb neu entstandener Schaden ist gesondert zu beurteilen.

**B3 (Frage 16), Instandsetzung des Gemeinschaftseigentums aus dem Hausgeld.** Hier fehlt mir eine klare Aussage. Der Eigentümeranteil an einer tatsächlich durchgeführten Instandsetzung am Gemeinschaftseigentum **zählt in die 15-%-Prüfung mit**, auch wenn die WEG sie aus dem laufenden Hausgeld und nicht aus der Erhaltungsrücklage bezahlt hat. Maßgeblicher Zeitpunkt ist die erbrachte Bauleistung. Trifft das zu? Welchen Nachweis verlangen Sie (Jahresabrechnung mit Eigentümeranteil, Einzelrechnung, Leistungszeitraum)? Zuführungen zur Erhaltungsrücklage zählen erst bei Verwendung (BFH IX R 19/24); das habe ich so verstanden.

**B4 (Frage 17), Aufteilung Grund und Boden / Gebäude.** Die vertragliche Aufteilung wird übernommen, soweit sie wirtschaftlich haltbar ist; sonst nach Verkehrswerten. Die BMF-Arbeitshilfe dient der Plausibilisierung, ist aber nicht zwingend. Die Nebenkosten des Erwerbs werden im selben Verhältnis aufgeteilt. Zusatzfrage: Die Software warnt, wenn der vertragliche Gebäudeanteil um mehr als zehn Prozentpunkte von der Arbeitshilfe abweicht. Halten Sie zehn Prozentpunkte als Anlass für eine Prüfung für angemessen, oder nennen Sie einen anderen Wert?

**B5 (Frage 23), Darlehenszinsen in der AfA-Basis.** Hier brauche ich keine allgemeine Aussage, sondern eine zu meinem Bestand. Mein Verständnis: Es gibt kein Wahlrecht, abziehbare Schuldzinsen in die AfA zu verschieben. Eine Aktivierung kommt nur für Fremdkapital in Betracht, das nachweislich während eines Herstellungszeitraums für die Herstellung eingesetzt wurde (§ 255 Abs. 3 Satz 2 HGB, BFH IX R 2/12). Frage: Mein Bestand besteht aus erworbenen Bestandsobjekten ohne eigene Herstellung [*Vom Projektinhaber am 18.12.2026 bestätigt: Alle Darlehen des Bestands finanzieren erworbene Bestandsobjekte ohne eigene Herstellung.*]. Sind damit alle Darlehenszinsen Werbungskosten, und kann die Software die Aktivierung von Zinsen für meinen Bestand ausschließen? Wenn nein: in welchem Fall meines Bestands wäre sie zu prüfen?

---

### Block C: Spätere Ergänzung einer Einbauküche (Ihre Fragen 12 und 13)

Bestätigt ist: Eine Einbauküche ist ein einheitliches bewegliches Wirtschaftsgut mit zehn Jahren Nutzungsdauer ab dem Anschaffungsmonat; eine Reparatur ist Erhaltung, eine wesentliche Ergänzung nachträgliche Anschaffungskosten, eine vollständige Erneuerung ein neues Wirtschaftsgut. Offen ist die Rechnung der Ergänzung.

**C1. Rechenweg.** Die Software soll für genau diesen Fall rechnen: Die Ergänzung wird Teil der bestehenden Küche, wird im **Januar** eines späteren Jahres geliefert und eingebaut, die Restnutzungsdauer bleibt unverändert. Dann gilt ab diesem Januar: (Restbuchwert zum 1. Januar + Zugang) ÷ verbleibende Monate; das Ende der Küche verschiebt sich nicht. Erfundenes Beispiel: Küche Januar 2027 für 10.000 €, 1.000 € je Jahr; am 01.01.2033 Restbuchwert 4.000 €, 48 Monate verbleibend; Ergänzung Januar 2033 für 2.000 € → 2033 bis 2036 je 1.500 €. Trifft das zu?

**C2. Unterjähriger Zugang.** Liegt die Ergänzung nicht im Januar: Gilt derselbe Rechenweg ab dem Monat des Zugangs (Restbuchwert zu diesem Monat + Zugang ÷ verbleibende Monate), oder ab Jahresbeginn, oder etwas anderes? Die Software rechnet diesen Fall bis zu Ihrer Antwort nicht.

**C3. Wesentlichkeit.** Ab wann ist eine Ergänzung „wesentlich“ und damit zu aktivieren (Betrag, Anteil am Wert der Küche, Art des Teils)? Gilt für kleine Teile die Grenze für geringwertige Wirtschaftsgüter?

**C4. Ergänzung nach Ablauf.** Wird eine Ergänzung erst eingebaut, nachdem die Küche vollständig abgeschrieben ist: eigenes Wirtschaftsgut mit eigener Nutzungsdauer, oder Erhaltungsaufwand?

**C5. Geringwertige Wirtschaftsgüter bei Vermietung.** Für Werbungskosten gilt über § 9 Abs. 1 Satz 3 Nr. 7 Satz 2 EStG die Sofortabschreibung bis 800 € netto (§ 6 Abs. 2 EStG), aber **nicht** der Sammelposten nach § 6 Abs. 2a EStG. Trifft das zu?

---

### Block D: Anschaffungsnaher Anteil im Hausgeld über der 15-%-Grenze

Übersteigt die Summe der Aufwendungen die 15 % erst durch den Eigentümeranteil einer aus dem Hausgeld bezahlten Instandsetzung (Block B, B3), steckt dieser Anteil im Hausgeld, das als Werbungskosten abgezogen wird.

**D1.** Ist der Anteil aus den Werbungskosten herauszunehmen und in die AfA-Bemessungsgrundlage aufzunehmen?

**D2.** In welchem Jahr: im Jahr der Hausgeldzahlung, im Jahr der Bauleistung oder im Jahr der Jahresabrechnung?

**D3.** Mit welchem Betrag: der in der Jahresabrechnung ausgewiesene Eigentümeranteil netto, oder ein anderer Wert? Was gilt, wenn die Jahresabrechnung nur eine Position „Instandhaltung“ ohne Einzelmaßnahmen ausweist?

**D4.** Verändert sich dadurch das Hausgeld der übrigen Jahre, oder bleibt die Korrektur auf das eine Jahr beschränkt?

---

### Block E: Weitere offene Punkte (ohne Eile, gern gesammelt)

**E1. Herstellungskosten einer Maßnahme über den Jahreswechsel.** Eine aktivierungspflichtige Maßnahme beginnt im Oktober und wird im März abgenommen. Wird je Entstehungsjahr abgeschrieben, jeweils ab Jahresbeginn des Jahres, in dem der Teil erbracht wurde (R 7.4 Abs. 9 EStR, mit belegten Leistungsständen zum 31.12.), oder insgesamt erst ab Fertigstellung?

**E2. Herstellungskosten im Jahr des eigenen Erwerbs.** Entstehen nachträgliche Herstellungskosten im Jahr, in dem der Eigentümer seinen Anteil erwirbt (Übergang 01.07., Abnahme 15.10.): beginnt die AfA darauf am 01.01. (Jahresbeginn) oder erst mit dem Übergang?

**E3. Arbeiten vor dem Übergang des wirtschaftlichen Eigentums.** Eine Maßnahme beginnt vor dem Übergang und endet danach, der Käufer zahlt die Rechnung. Ist der vor dem Übergang erbrachte Teil beim Käufer sofort abziehbarer Erhaltungsaufwand, Anschaffungskosten oder gar nicht abziehbar?

**E4. § 82b EStDV.** Kann der Verteilungszeitraum (zwei bis fünf Jahre) je Maßnahme frei gewählt werden, und ist er danach gebunden? Was geschieht mit dem Rest, wenn nur ein Miteigentümer seinen Anteil verkauft?

**E5. Erstattungen und Zuschüsse.** Erstattete Werbungskosten im selben Jahr mindern die Aufwendungen, in einem späteren Jahr sind sie Einnahmen; Zuschüsse und Versicherungsleistungen mindern je nach Charakter Anschaffungs-/Herstellungskosten oder Aufwand. Trifft das so zu?

**E6. Sonderumlage.** Eine Sonderumlage ist nach der tatsächlichen Verwendung durch die WEG zu beurteilen (Erhaltung als Werbungskosten, Herstellung nur über AfA), nicht nach dem Zahlungsdatum. Trifft das zu, und in welchem Jahr ist der Erhaltungsanteil abziehbar: Zahlung oder Verwendung?

**E7. Umsatzsteuer bei Vermietern ohne Option.** Nicht abziehbare Vorsteuer gehört zu den Anschaffungs-/Herstellungskosten (§ 9b Abs. 1 EStG); Werbungskosten werden brutto angesetzt. Bitte kurz schriftlich bestätigen.

---

### Was mit Ihren Antworten geschieht

Ihre schriftliche Antwort bleibt bei mir. In der Projektdokumentation wird nur vermerkt: Datum, Ihre Funktion ohne Namen, welche Fragen beantwortet sind, und eine Prüfsumme der Datei. Rechenregeln ändert die Software nur mit einer neuen, datierten Regelversion. Fälle, die Sie als „Einzelfall“ einstufen, rechnet die Software nicht; sie zeigt sie als offen an und legt sie Ihnen vor.
