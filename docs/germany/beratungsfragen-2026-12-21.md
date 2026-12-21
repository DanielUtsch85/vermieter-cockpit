# Fragenkatalog an die Steuerberatung, Vorbereitung vom 21.12.2026

**Projekt:** Vermieter Cockpit DE
**Stand:** 21.12.2026, vom Projektinhaber am 21.12.2026 zur Ablage gegeben; unter der Linie unten unverändert, nur die Überschriften eine Ebene tiefer gesetzt.
**Bezug:** die offenen Fragen §§ 8, 9 und 11 von [`beratungsfragen.md`](beratungsfragen.md) und der offene Hinweis `ADDITION_OWNER_START_TO_VERIFY` (`api-design.md` §59H); § 10 als Vorschlag (F4). Dieses Dokument ändert keine Regel und keinen Status.
**Antwort:** die Steuerrecherche vom 22.12.2026, vom Steuerberater geprüft und freigegeben, mündlich zum Dokument mit der Prüfsumme `36ed073f…05f4`, laut Projektinhaber am 22.12.2026: [`steuerrecherche-2026-12-22-abgleich.md`](steuerrecherche-2026-12-22-abgleich.md). Das Datum der Runde unten ist offen geblieben; der Wortlaut des Katalogs ist unverändert.

---

## Fragen an die Steuerberatung, Runde vom [Datum eintragen] (Vorbereitung 21.12.2026)

**Zweck:** die drei offenen Beratungsfragen §§ 8, 9 und 11 aus `docs/germany/beratungsfragen.md` und der offene Hinweis `ADDITION_OWNER_START_TO_VERIFY`. Dazu ein Vorschlag, § 10 mit der Bestätigung des Projektinhabers vom 18.12.2026 zu schließen.

**Form der Antwort:** wie am 18.12.2026: je Frage „Trifft zu“, „Trifft nicht zu“ oder „Einzelfall“, mit einem Satz Begründung und, wo möglich, der Fundstelle. Die Bestätigung erfolgt mündlich zu diesem Dokument; es wird vorher mit Prüfsumme in `docs/germany/` abgelegt, damit die Bestätigung eindeutig bezogen ist.

**Alle Zahlen sind erfunden.** Keine echten Objekte, Darlehen oder Personen.

---

### F1. Einbauküche: AfA-Beginn der Ergänzung für einen Miteigentümer, der im Ergänzungsjahr erwirbt (§ 11; `ADDITION_OWNER_START_TO_VERIFY`)

**Sachverhalt (synthetisch):** Vermietete Eigentumswohnung mit Einbauküche (bewegliches Wirtschaftsgut, eigene Anlage, Nutzungsdauer 10 Jahre ab 2022). Eigentümer A hält 1/1. Am 01.07.2027 erwirbt B 1/2 von A. Am 08.10.2027 wird die Küche um einen Geschirrspüler ergänzt, der Teil der Küche wird (nachträgliche Anschaffungskosten 1.200 €, kein eigenständiges Wirtschaftsgut).

**Was DE rechnet (§59H Regel 2 und 2a, bestätigt C2 am 18.12.2026 für den Normalfall):**
- Die Ergänzung wird ab Januar 2027 auf den Restbuchwert aufgeschlagen und über die verbleibende Nutzungsdauer der Küche verteilt (R 7.4 Abs. 9 Satz 1 und 3 EStR). Für A, der seit Januar hält, läuft seine Hälfte der Ergänzung ab Januar 2027.
- Für B, der erst im Juli erwirbt, beginnt seine Hälfte der Ergänzung im **Juli 2027** (Monat seines Erwerbs), nicht im Januar, bis zum unveränderten letzten Monat der Küche. Sein Restbuchwert der älteren Küchenteile ist null, weil dieser Anteil in seinem eigenen Erwerb vom 01.07.2027 steckt. Nur dieser Anteil ist in DE als „vorläufig“ markiert.

**Frage:** Ist für B der Beginn mit dem Erwerbsmonat (Juli) richtig, wie es für Gebäude bestätigt ist (E2 vom 18.12.2026: keine AfA vor dem eigenen Erwerb), oder gilt für ein bewegliches Wirtschaftsgut etwas anderes (etwa Januar nach R 7.4 Abs. 9 auch für den später eingetretenen Miteigentümer, oder der Einbautag Oktober)?

**Was sich mit der Antwort ändert:**
- „Trifft zu“: Der Hinweis wird von „offen“ auf „informativ“ gesetzt oder entfällt; die Zahl bleibt.
- „Trifft nicht zu“ mit Januar: Regel 2a wird geändert, Regelversion `DE_AFA_MOVABLE_LINEAR@1` in place vor dem Go-live (Pin wandert).
- „Trifft nicht zu“ mit Einbautag: DE müsste je Eigentümer unterschiedliche Startmonate je Ergänzung rechnen; Spec-Änderung §59H.
- „Einzelfall“: Hinweis bleibt offen, Freigabe je Eintrag wie bei §59I.

---

### F2. Darlehen teils außerhalb der Vermietung: Entwicklung der Anteile über die Laufzeit (§ 8; Prüfbericht Frage 21, VC-X-43)

**Sachverhalt (synthetisch):** Darlehen 200.000 €, ausgezahlt 2024. 160.000 € (4/5) finanzieren den Kauf einer vermieteten Wohnung, 40.000 € (1/5) einen privaten Pkw. 2026 Sondertilgung 40.000 €, keine Zweckbestimmung im Tilgungsauftrag. 2028 Verkauf des Pkw, kein Erlös ins Darlehen.

**Was DE tut (§58V, Migration 0077):** Ein Aufteilungssatz des Darlehens trägt neben dem Objekt einen Teil „außerhalb der Vermietung“ (hier 1/5) mit Belegen zur Mittelverwendung. Zinsen dieses Teils gehen in keine Steuerjahresansicht, keinen Eigentümeranteil und keine AfA-Basis. DE ändert den Satz nie von selbst; eine geänderte Verwendung erfasst der Nutzer als neuen Satz ab dem Tag der Änderung.

**Fragen:**
- F2a: Bleibt der private Anteil über die Laufzeit so, wie die Mittel bei Auszahlung verwendet wurden (1/5), oder dürfen Tilgungen (auch Sondertilgungen ohne Zweckbestimmung) vorrangig dem privaten Teil zugerechnet werden, sodass der Vermietungsanteil steigt (hier nach 2026 auf 1/1)?
- F2b: Ändert der Verkauf des privat angeschafften Gegenstands (2028) ohne Tilgung etwas am Anteil?
- F2c: Welche Belege genügen als Nachweis der Mittelverwendung bei einem einheitlichen Darlehen (Kaufvertrag plus Kontoauszug der Auszahlung; reicht die Bezeichnung „Immobiliendarlehen“ nicht)?

**Was sich mit der Antwort ändert:**
- „Trifft zu“ (Anteil bleibt wie bei Auszahlung): keine Änderung; § 8 wird geschlossen.
- Tilgung darf zugerechnet werden: DE braucht keinen neuen Rechenweg, aber einen Hinweis am Satz („Tilgung kann den Vermietungsanteil ändern; Satz prüfen“) und eine Anleitung, wann ein neuer Satz zu erfassen ist. Spec §58V, dann Code.
- „Einzelfall“: Hinweis wie oben, Anteile bleiben Angabe des Nutzers.

---

### F3. Nachträgliche Schuldzinsen: das Darlehen läuft weiter, die Vermietung endet (§ 9; Prüfbericht Frage 21, VC-X-43)

**Sachverhalt (synthetisch):** Darlehen hat 2020 eine vermietete Wohnung finanziert (Satz 1/1 auf dieses Objekt). Verkauf der Wohnung am 30.06.2028, Veräußerungserlös 150.000 €, Restschuld 180.000 €; das Darlehen läuft weiter, Zinsen monatlich. Variante: Erlös 200.000 €, Restschuld 180.000 € (Erlös hätte die Restschuld gedeckt), Darlehen trotzdem weitergeführt.

**Was DE tut (§58V Frage 4, Entscheidung 07.11.2026):** Ein Satz trägt immer mindestens ein Objekt, ein Teil außerhalb der Vermietung muss kleiner als 1/1 sein. Nach dem Verkauf ordnet DE die Zinsen weiter nach dem erfassten Satz dem (verkauften) Objekt zu und entscheidet nicht, ob sie abziehbar sind. Ein Satz ganz außerhalb der Vermietung ist bewusst nicht erfassbar, bis diese Frage beantwortet ist.

**Fragen:**
- F3a: Sind die Zinsen nach dem Verkauf nachträgliche Werbungskosten aus Vermietung und Verpachtung, und zwar insoweit, wie der Erlös die Restschuld nicht tilgen konnte (hier 30.000 € von 180.000 €, also 1/6 der Zinsen)? Oder ganz oder gar nicht?
- F3b: Gilt in der Variante (Erlös hätte gereicht, wurde aber nicht zur Tilgung verwendet) kein Abzug?
- F3c: Dasselbe bei Ende der Vermietung durch Selbstnutzung statt Verkauf?
- F3d: Welche Belege (Verkaufsabrechnung, Kontoauszüge zur Erlösverwendung)?

**Was sich mit der Antwort ändert:**
- Abzug anteilig nach Erlösverwendung: DE braucht einen Satz ab Verkaufstag mit Vermietungsanteil kleiner 1/1 und einem Teil außerhalb (bereits möglich), plus einen Hinweis, der den Anteil aus Erlös und Restschuld vorschlägt. Spec §58V, dann Code.
- Kein Abzug: DE braucht den heute gesperrten Satz „ganz außerhalb der Vermietung“ (Anteil 1/1 außerhalb). Spec §58V, Migration (Check-Constraint), dann Code.
- Voller Abzug: keine Änderung.

---

### F4. Bauzeitzinsen: Ausnahmefall im Bestand (§ 10) – Vorschlag: mit der Bestätigung vom 18.12.2026 schließen

**Stand:** Der Projektinhaber hat am 18.12.2026 bestätigt, dass alle Darlehen des Bestands erworbene Bestandsobjekte ohne eigene Herstellung finanzieren (B5). Damit gibt es im Bestand keinen Bau, also auch keine Bauzeitzinsen und keinen Ausnahmefall. Die Aktivierung von Zinsen ist seit #548 in DE gesperrt.

**Vorschlag:** § 10 wird als „für diesen Bestand erledigt (B5, 18.12.2026)“ geschlossen; keine Frage an die Beratung. Nur falls die Beratung widerspricht, bleibt § 10 offen.

---

### Nach der Runde

1. Antworten als Datei `docs/germany/steuerrecherche-[Datum].md` oder als Ergänzung dieses Dokuments ablegen, Prüfsumme festhalten, Form der Bestätigung „mündlich zum Dokument mit Prüfsumme, [Datum]“.
2. `beratungsfragen.md` §§ 8, 9, 10, 11 auf den neuen Stand; `verification-checklist.md` die Zeilen zu VC-X-43 und VC-X-101 auf `Fachperson, [Datum]`.
3. Je nach Antwort zu F1: Hinweis `ADDITION_OWNER_START_TO_VERIFY` auf informativ setzen (Code-PR, Pin bewegt sich nicht) oder Regel 2a ändern (Spec-PR, dann Code-PR mit Pin-Wechsel).
4. Je nach Antwort zu F2 und F3: Spec-PR §58V.
