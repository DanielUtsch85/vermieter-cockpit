# Fragenkatalog an die Steuerberatung, AfA, Vorbereitung vom 28.12.2026

**Projekt:** Vermieter Cockpit DE
**Stand:** 28.12.2026, zusammengestellt vom Projektinhaber; zur Ablage als `docs/germany/beratungsfragen-afa-2026-12-28.md`.
**Bezug:** die offenen AfA-Punkte aus `beratungsfragen.md` § 4 und § 5, das Freigabeprotokoll `freigabe-afa-erfassung.md` (Stufen 1 bis 3) und die offenen Prüfvermerke in `api/depreciation.md` (§59F, §59G, §59H, §59I) und `api/financing.md` (§58V).
**Form der Antwort:** wie am 18.12., 22.12. und 27.12.2026: je Frage „Trifft zu“, „Trifft nicht zu“ oder „Einzelfall“, mit einem Satz Begründung und, wo möglich, der Fundstelle. Die Bestätigung erfolgt mündlich zum Dokument mit Prüfsumme; der Projektinhaber hält Datum und Prüfsumme fest.

**Alle Zahlen sind erfunden.** Keine echten Objekte, Darlehen oder Personen. Ausnahme: H8 fragt nach dem Bestand des Projektinhabers, ohne Zahlen.

**Was die Runde für die Freigabestufen bedeutet.** Die Bestätigungen der Kanzlei zu Stufe 2 (Fragen 14 bis 17 und 23) liegen seit dem 18.12.2026 vor; Stufe 2 wartet nur noch auf ein produktiv erfasstes Stufe-1-Jahr und den Lauf der echten Jahresabrechnung durch die Phasen 6 bis 8. Stufe 3 verlangt seit dem 18.12.2026 eine Bestätigung je Eintrag bei dessen Freigabe (Umstellungsmonat, Restwert je Eigentümer, letzter Monat). H1 probt diese Bestätigung an einem erfundenen Fall. H2 bis H7 lösen die verbliebenen Prüfvermerke auf, die heute Jahre vorläufig halten. H8 ist eine Bestandsfrage ohne Rechnung.

**Reihenfolge nach Dringlichkeit:** H1 bis H3 betreffen Beträge, die DE ab Stufe 3 rechnet; H4 bis H7 Fälle, die DE heute nicht rechnet oder vorläufig hält; H8 kann schriftlich nachgereicht werden.

---

## H1. Kürzere Nutzungsdauer mit spätem Nachweis: Probe der Bestätigung je Eintrag (§59G, §59I; Freigabeprotokoll Stufe 3; Steuerrecherche 18.12.2026 A1 bis A3)

**Sachverhalt (synthetisch):** Kauf einer vermieteten Wohnung, Übergang 01.07.2024, Gebäudeanteil 300.000 €, Baujahr 1962. Die Jahre 2024 und 2025 sind mit 2 % erklärt und bestandskräftig (2024: 3.000 €, 2025: 6.000 €). Ein Gutachten nach § 7 Abs. 4 Satz 2 EStG, erstellt im Februar 2027, belegt zum Stichtag des Erwerbs eine Restnutzungsdauer von 25 Jahren. Die Kanzlei nennt 2026 als erstes verfahrensrechtlich offenes Jahr.

**Was DE tut (§59I, seit VC-X-102 und VC-X-111):** Umstellung im Monat des Stichtags, frühestens im Januar des ersten offenen Jahres; hier Umstellungsmonat `S` = 01/2026. Restwert `R` = 300.000 € − 9.000 € = 291.000 €. Letzter Monat `L` = 06/2049 (25 Jahre ab 07/2024). Verteilung: 291.000 € auf 282 Monate = 1.031,91 € je Monat, 12.382,98 € je volles Jahr 2026 bis 2048, Rest 2049. Die Freigabe des Eintrags verlangt, dass die Kanzlei genau diese drei Werte bestätigt; weicht ihre Aussage ab, ist der Eintrag nicht freigebbar.

**Fragen:**
- (a) Sind `S`, `R` und `L` im Beispiel richtig: Beginn im Januar des ersten offenen Jahres, Restwert nach den tatsächlich berücksichtigten 2 %, Ende nach der Restnutzungsdauer ab dem Erwerbsstichtag?
- (b) Genügt der Kanzlei für die Bestätigung je Eintrag ein Blatt von DE mit den drei Werten, dem Rechenweg, dem Gutachten (Stichtag, Ersteller, Qualifikation) und den Bescheiden der Jahre vor `S`? Fehlt etwas?
- (c) Ist die Form „mündlich zum Dokument mit Prüfsumme“ auch für die Bestätigung je Eintrag ausreichend, oder will die Kanzlei je Eintrag einen schriftlichen Vermerk?
- (d) Bei zu hoher bisheriger AfA (A3b vom 18.12.2026 offen): Wird beim Wechsel zu Satz 2 der tatsächliche Restwert (Anschaffungskosten minus berücksichtigte AfA) verteilt, oder der rechnerische nach dem richtigen Satz?

**Was sich mit der Antwort ändert:** (a) bis (c) bestimmen den Freigabetext von §59I und das Blatt, das DE je Eintrag ausgibt. Trifft (d) zu für den tatsächlichen Restwert, bleibt `DECLARED_AFA_DIFFERS` eine Sperre nur zur Anzeige; sonst braucht DE eine Regel.

---

## H2. Nachträgliche Herstellungskosten bei kürzerer Nutzungsdauer: ohne und mit Neuschätzung (§59G; Steuerrecherche 18.12.2026 A4; Nachfrage R-C2; Prüfvermerk `SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY`)

**Sachverhalt (synthetisch):** Das Gebäude aus H1, Restnutzungsdauer bis 06/2049. Im Jahr 2030 Herstellungskosten von 33.000 € (Dachausbau zu Wohnraum, abgenommen 15.10.2030). Kein neues Gutachten.

**Was DE tut:** Die 33.000 € werden ab Januar 2030 auf die Monate bis zum unveränderten `L` = 06/2049 verteilt (234 Monate, 1.692,31 € je Jahr). Der Posten trägt den offenen Vermerk, die Jahre bleiben vorläufig. Eine Eingabe für eine neue Restnutzungsdauer hat DE nicht.

**Fragen:**
- (a) Trifft zu, dass ohne Ergänzungsgutachten die bisherige Restnutzungsdauer weitergilt und Restwert plus Herstellungskosten darauf verteilt werden (R 7.4 Abs. 9 EStR)? Dann wäre DE's Rechnung der Normalfall und der Vermerk könnte entfallen.
- (b) Verlängert eine Maßnahme die Restnutzungsdauer nur, wenn ein Ergänzungsgutachten sie neu feststellt, und gilt die neue Dauer dann ab dem Jahr der Maßnahme für den gesamten Restwert einschließlich der Herstellungskosten?
- (c) Erreicht die neu geschätzte Restnutzungsdauer wieder die typisierte Dauer (hier 50 Jahre ab Erwerb), gilt dann der typisierte Satz auf die erhöhte Basis, oder bleibt die Verteilung nach Restnutzungsdauer?
- (d) Braucht DE eine Eingabe „neue Restnutzungsdauer ab Jahr, Beleg“, oder genügt es, einen solchen Fall nicht zu rechnen und zur Kanzlei zu verweisen?

**Was sich mit der Antwort ändert:** Trifft (a) zu, wird der Vermerk informativ und die Jahre können abschließen. (b) bis (d) entscheiden, ob eine Eingabe für die Neuschätzung spezifiziert wird.

---

## H3. Einbauküche: Ergänzung nach vollständiger Abschreibung, Grenze zur Erhaltung (§59H; Steuerrecherche 18.12.2026 C1 bis C4; Prüfvermerke `LATER_ITEM_TO_VERIFY`, `ADDITION_AFTER_EXHAUSTION`)

**Sachverhalt (synthetisch):** Einbauküche für 12.000 €, eingebaut Juli 2022, Nutzungsdauer 10 Jahre, letzter Monat 06/2032. (1) Im März 2034, nach vollständiger Abschreibung, werden Kochfeld und Arbeitsplatte für 3.000 € durch höherwertige ersetzt. (2) Im Jahr 2027 wird der defekte Geschirrspüler für 900 € netto durch ein gleichwertiges Gerät ersetzt. (3) Im Jahr 2029 werden Fronten, Arbeitsplatte, Spüle und alle Geräte für 9.000 € erneuert; Korpus und Aufhängung bleiben.

**Was DE tut:** Fall (1) rechnet DE nicht (`ADDITION_AFTER_EXHAUSTION`), Fall (2) und (3) sind Sache der Einordnung durch den Nutzer: Erhaltungsaufwand (sofort), Ergänzung (Restbuchwert plus Zugang über die Restnutzungsdauer, bestätigt am 18.12.2026 für den Grundfall) oder neues Wirtschaftsgut (neue zehnjährige Reihe). Eine Grenze, ab wann eine Ergänzung wesentlich ist, kennt DE nicht.

**Fragen:**
- (a) Fall (1): Ist die Ergänzung nach vollständiger Abschreibung ein eigenes Wirtschaftsgut mit eigener Nutzungsdauer (welcher?), oder nachträgliche Anschaffungskosten der Küche, die mangels Restnutzungsdauer sofort abziehbar oder neu zu schätzen sind?
- (b) Fall (2): Trifft zu, dass der Austausch eines einzelnen defekten Geräts durch ein gleichwertiges Erhaltungsaufwand ist, auch wenn das Gerät für sich über 800 € netto kostet?
- (c) Fall (3): Ab welchem Umfang ist eine Erneuerung „vollständig“ im Sinne des Prüfberichts (neues Wirtschaftsgut, neue Reihe ab dem Einbaumonat)? Zählt der Wert der ersetzten Teile im Verhältnis zur Küche, oder die Funktion?
- (d) Gibt es eine praktikable Grenze für „wesentliche Ergänzung“ (etwa Funktionserweiterung oder Wertanteil), die DE als Hinweis anzeigen darf, ohne zu beraten?

**Was sich mit der Antwort ändert:** (a) bestimmt, ob §59H einen Fall „Zugang nach Erschöpfung“ erhält. (b) bis (d) werden Hinweistexte der Einordnungshilfe; eine Zahl rechnet DE daraus nicht.

---

## H4. Arbeiten vor dem Übergang des wirtschaftlichen Eigentums, bezahlt vom Käufer (§59F; Steuerrecherche 18.12.2026 E3 „Einzelfall“; Vermerk `STRADDLES_START`)

**Sachverhalt (synthetisch):** Kaufvertrag 15.02.2027, Übergang von Besitz, Nutzen und Lasten 15.03.2027. Der Käufer beauftragt mit Zustimmung des Verkäufers eine Sanierung von Bad und Elektrik, Leistung 01.03. bis 30.04.2027, Rechnung 20.000 € netto an den Käufer; nach Aufmaß entfallen 8.000 € auf die Zeit vor dem Übergang.

**Was DE tut:** Eine Maßnahme über den Fristbeginn rechnet DE nicht und ordnet sie nicht ein (`STRADDLES_START`); nur eine Maßnahme über das Fristende teilt sie (bis zum Fristende aktiviert, danach sofort abziehbar). Am 18.12.2026 wurde bestätigt, dass Arbeiten vor dem Übergang nicht unter die 15-%-Regel fallen.

**Fragen:**
- (a) Die 8.000 € vor dem Übergang: beim Käufer Anschaffungskosten des Gebäudes (Herstellung der Betriebsbereitschaft vor dem Erwerb), vorweggenommene Werbungskosten oder Herstellungskosten?
- (b) Die 12.000 € nach dem Übergang: regulär in der 15-%-Prüfung des Erwerbs (Instandsetzung im Dreijahresfenster)?
- (c) Kann DE eine Standardbehandlung für den Teil vor dem Übergang anbieten (Vorschlag: Anschaffungskosten des Gebäudes, mit Hinweis), oder bleibt es Einzelfall, sodass DE weiter nicht rechnet und zur Kanzlei verweist?
- (d) Genügt das Aufmaß des Auftragnehmers als Aufteilung, wie am 15.12.2026 für das Fristende beschrieben?

**Was sich mit der Antwort ändert:** Trifft (c) für eine Standardbehandlung zu, wird §59F um die Teilung am Fristbeginn ergänzt; sonst bleibt der Vermerk und ein Satz in der Dokumentation.

---

## H5. Kürzere Nutzungsdauer in den Jahren 2006 bis 2022 (§59A; `DE_AFA_BUILDING_LINEAR@1`; Prüfvermerk `HISTORICAL_RULE_TO_VERIFY`, verbleibender Teil)

**Sachverhalt (synthetisch):** Kauf 01.04.2015, Gebäudeanteil 180.000 €, Baujahr 1958; ein Gutachten belegt zum Erwerb eine Restnutzungsdauer von 30 Jahren. Die Jahre 2015 bis 2022 sollen nachträglich mit DE gerechnet werden.

**Was DE tut:** Die Jahre 2006 bis 2022 rechnet DE mit der früheren Regelversion (2 % und 2,5 % nach Fertigstellungsjahr, bestätigt am 01.11.2026). Bei kürzerer Nutzungsdauer bleiben diese Jahre vorläufig, weil die Grenzen und der Nachweis für diese Jahre nicht bestätigt sind.

**Fragen:**
- (a) Trifft zu, dass § 7 Abs. 4 Satz 2 EStG in den Jahren 2006 bis 2022 mit den Grenzen „weniger als 50 Jahre“ (Fertigstellung nach 1924) und „weniger als 40 Jahre“ (vor 1925) galt, unverändert bis zur Neufassung durch das JStG 2022, und dass die Grenze „weniger als 33 Jahre“ erst für Gebäude mit dem 3-%-Satz ab 2023 gilt?
- (b) Gelten für den Nachweis in diesen Jahren dieselben Anforderungen wie heute (Gutachten zur Restnutzungsdauer; BFH IX R 25/19 vom 28.07.2021 zur Methodenfreiheit), und ist das BMF-Schreiben vom 22.02.2023 für diese Jahre ohne Bedeutung, nachdem es am 01.12.2025 aufgehoben wurde?
- (c) Im Beispiel: 180.000 € auf 30 Jahre ab 04/2015, 2015 mit 9/12 (4.500 €), ab 2016 je 6.000 €. Trifft zu?

**Was sich mit der Antwort ändert:** Trifft (a) bis (c) zu, wird die kürzere Nutzungsdauer in der früheren Regelversion als bestätigt markiert (ausdrücklicher Wechsel des Prüfsummen-Pins), und die Jahre können abschließen. Diese Jahre erhalten nie eine neue Version; die Bestätigung muss deshalb vor der ersten Erfassung vorliegen.

---

## H6. § 82b EStDV: Verkauf nur eines Teils des eigenen Anteils (`beratungsfragen.md` § 5, vom Prüfbericht nicht beantwortet; §58C)

**Sachverhalt (synthetisch):** Alleineigentümer, größerer Erhaltungsaufwand 20.000 € im Jahr 2025, verteilt auf fünf Jahre (4.000 € je Jahr 2025 bis 2029). Am 01.07.2027 verkauft er die Hälfte seines Anteils; er bleibt mit 1/2 Eigentümer und vermietet weiter.

**Was DE tut:** Die Verteilung läuft je Eigentümer über seine ununterbrochene Eigentumszeit; bei Verkauf des ganzen Anteils ist der Rest im Veräußerungsjahr abziehbar (bestätigt am 01.11.2026). Eine bloße Anteilsänderung ohne vollständigen Verkauf faltet nichts: Der Eigentümer zieht weiter 4.000 € je Jahr ab, der Käufer erhält nichts.

**Fragen:**
- (a) Trifft zu, dass der Verkäufer beim Verkauf eines Teils seines Anteils den auf den verkauften Teil entfallenden Rest (hier 1/2 von 12.000 € = 6.000 € für 2027 bis 2029, abzüglich des Jahres 2027 anteilig?) im Veräußerungsjahr sofort abzieht und den übrigen Rest weiter verteilt?
- (b) Oder bleibt die Verteilung unverändert, weil der Verkäufer Eigentümer und Vermieter bleibt?
- (c) Wie ist das Jahr des Teilverkaufs selbst zu behandeln: voller Jahresbetrag 4.000 € plus Sofortabzug des Rests für den verkauften Teil?

**Was sich mit der Antwort ändert:** Trifft (a) zu, erhält §58C eine Regel zur Teilfaltung mit Bruch; trifft (b) zu, bleibt DE's Verhalten und § 5 wird geschlossen.

---

## H7. Darlehen für mehrere Objekte: Aufteilung der Zinsen nach Kaufpreisen (`api/financing.md` §58V; Prüfvermerk `LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY`)

**Sachverhalt (synthetisch):** Ein Darlehen über 300.000 € finanziert zwei am selben Tag erworbene vermietete Wohnungen mit Kaufpreisen 200.000 € und 100.000 €; die Valuta wurde in einer Summe an den Notar gezahlt. Zinsen 2027: 9.000 €.

**Was DE tut:** Ein Aufteilungssatz „nach Kaufpreis“ verteilt die Zinsen im Verhältnis der Kaufpreise (6.000 € und 3.000 €). Bis eine Fachperson den Satz bestätigt, trägt jedes Jahr den offenen Vermerk; die Bestätigung erfolgt je Satz im Cockpit und ändert keine Zahl. Ein Darlehen mit einem Teil außerhalb der Vermietung ist nur als manueller Satz erfassbar.

**Fragen:**
- (a) Trifft zu, dass bei einheitlicher Finanzierung mehrerer Objekte die Aufteilung der Schuldzinsen nach den Anschaffungskosten der Objekte sachgerecht ist, wenn die Mittel nicht einzelnen Objekten zugeordnet wurden?
- (b) Welche Belege genügen: Darlehensvertrag, Auszahlungsnachweis, Kaufverträge? Ändert eine spätere Tilgung das Verhältnis (vgl. S-F2 vom 22.12.2026: proportional, keine vorrangige Tilgung)?
- (c) Wird ein Objekt verkauft und das Darlehen läuft weiter, gilt für dessen Anteil die Regel zu nachträglichen Schuldzinsen vom 22.12.2026 (ablösbarer Teil endet, der Rest bleibt)?

**Was sich mit der Antwort ändert:** Trifft (a) zu, kann die Bestätigung je Satz als Regelbestätigung gelten und der Vermerk wird informativ; sonst bleibt die Bestätigung je Satz.

---

## H8. Unentgeltlicher oder teilentgeltlicher Erwerb im Bestand (§ 11d EStDV; §59A, P8-D13)

**Stand:** DE rechnet nur entgeltliche Erwerbe mit linearer AfA nach § 7 Abs. 4 EStG. Ein unentgeltlicher oder teilentgeltlicher Erwerb, eine Erbfolge, ein Zuschuss oder eine früher gewählte andere Methode wird nicht gerechnet (`OWNER_WITHOUT_ACQUISITION`, „nicht gerechnet“ mit Grund), weil der Rechtsnachfolger die AfA des Rechtsvorgängers fortführt und DE dessen Reihe nicht kennt.

**Fragen (ohne Zahlen):**
- (a) Liegt im Bestand des Projektinhabers ein Erwerb vor, der ganz oder teilweise unentgeltlich war, oder ein Objekt, für das vor der Nutzung von DE eine andere AfA-Methode (degressiv, § 7b, § 7h, § 7i) oder ein Zuschuss berücksichtigt wurde?
- (b) Falls ja: Welche Angaben des Rechtsvorgängers braucht die Kanzlei, damit die fortgeführte Reihe außerhalb von DE geführt und in der Steuerjahresansicht als externer Betrag erfasst werden kann?
- (c) Trifft zu, dass DE solche Erwerbe weiter nicht rechnen soll, statt eine Fortführung mit fremden Werten anzubieten?

**Was sich mit der Antwort ändert:** Trifft (a) nicht zu, wird § 11d EStDV für diesen Bestand als nicht einschlägig vermerkt. Trifft (a) zu, entsteht eine Backlog-Zeile für die Erfassung eines externen AfA-Betrags je Objekt und Jahr; (c) bleibt die Grenze von DE.

---

## Nach der Runde

- Antworten als Steuerrecherche-Dokument mit SHA-256; Bestätigung mündlich zum Dokument mit Prüfsumme, Datum festhalten.
- Ablage als `docs/germany/steuerrecherche-<Datum>.md` mit Abgleich; `beratungsfragen.md` § 4 (H1 bis H5), § 5 (H6), neuer Abschnitt für H7 und H8; `verification-checklist.md` mit `Fachperson, <Datum> (mündlich zum Dokument mit Prüfsumme …)`; `freigabe-afa-erfassung.md`: der Freigabetext von §59I nach H1.
- Folgen im Code je nach Antwort: H1 Freigabetext und Blatt je Eintrag; H2 Vermerk informativ oder Eingabe für die Neuschätzung (Spec); H3 §59H Zugang nach Erschöpfung (Spec) und Hinweistexte; H4 §59F Teilung am Fristbeginn (Spec) oder Dokumentationssatz; H5 Pin-Wechsel in `DE_AFA_BUILDING_LINEAR@1`; H6 §58C Teilfaltung (Spec) oder Schließen von § 5; H7 Vermerk informativ; H8 gegebenenfalls Backlog-Zeile.
- Keine Regeländerung und kein Pin-Wechsel vor der Bestätigung. Die produktive AfA-Erfassung bleibt ausgeschaltet; Stufe 3 bleibt gesperrt.
