# Steuerrecherche vom 22.12.2026: Runde F1–F4, mündlich bestätigt durch die Steuerberatung, abgeglichen mit DE

**Projekt:** Vermieter Cockpit DE
**Datum:** 22.12.2026
**Dokument:** [`steuerrecherche-2026-12-22.md`](steuerrecherche-2026-12-22.md), 19.646 Bytes, SHA-256 `36ed073faf9e275c6ac85b1a0b6d2e4df4e8c2f9e33dc0ede0ca1ab2e74705f4`. Es liegt **unverändert** im Repository, mit der übergebenen Prüfsummendatei daneben ([`steuerrecherche-2026-12-22.md.sha256`](steuerrecherche-2026-12-22.md.sha256)); nachprüfbar in `docs/germany/` mit `sha256sum -c steuerrecherche-2026-12-22.md.sha256`. Die Prüfsumme wurde beim Einchecken nachgerechnet und stimmt. Es ist eine KI-Recherche mit vier Antworten (F1–F4) auf den Fragenkatalog vom 21.12.2026 ([`beratungsfragen-2026-12-21.md`](beratungsfragen-2026-12-21.md)). Alle Zahlen sind erfundene Rechenbeispiele; die Datei enthält keine personenbezogenen Daten.
**Bestätigung:** Der Steuerberater des Projektinhabers (Funktion; kein Name) hat das Dokument geprüft und freigegeben, Meldung des Projektinhabers am 22.12.2026. **Form:** wie am 18.12.2026 mündlich, zu dem durch die Prüfsumme eindeutig bezeichneten Dokument, laut Projektinhaber. Keine E-Mail.
**Bezug:** [`beratungsfragen.md`](beratungsfragen.md) §§ 8–11, [`verification-checklist.md`](verification-checklist.md), [`steuerrecherche-2026-12-18.md`](steuerrecherche-2026-12-18.md), [`../development/owner-decisions.md`](../development/owner-decisions.md) §10, `api-design.md` §58V und §59H

> **Einordnung.** Das Dokument ist eine KI-Recherche. Fachperson ist es erst durch die Bestätigung des Steuerberaters vom 22.12.2026, mündlich zu genau diesem Dokument, laut Projektinhaber. Bestätigt sind die **Rechtsaussagen** des Dokuments, nicht die Berechnung der Software. Bei **„Einzelfall“** hat der Steuerberater bestätigt, dass die Frage vom Einzelfall abhängt; solche Fälle bleiben in DE offen.
>
> **Der letzte Absatz des Dokuments trifft für dieses Projekt nicht zu.** Er geht davon aus, dass am 18.12.2026 für die Produktivfreigabe eine Aussage in Textform verlangt wurde. Seit dem 18.12.2026 gilt im Projekt die mündliche Bestätigung zum Dokument mit Prüfsumme (`owner-decisions.md` §9, „The tax research of 2026-12-18“). Der Projektinhaber hat am 22.12.2026 entschieden, das hier zu vermerken und das Dokument unverändert zu lassen (Abschnitt 3).
>
> Diese Notiz ändert **keine** Regelversion, **keinen** gepinnten Hash und **keinen** Schalter. **Stufe 3 bleibt gesperrt.** Die produktive AfA-Erfassung bleibt ausgeschaltet. Was gebaut wird, folgt in eigenen Spec- und Code-PRs (Abschnitt 4).

Die Fragen heißen hier wie im Dokument, mit vorangestelltem **S-**: S-F1 bis S-F4. Die Bewertungen sind die des Dokuments. Die Spalte „Folge“ nennt die Entscheidung des Projektinhabers vom 22.12.2026 (Abschnitt 3).

---

## 1. Die Antworten, abgeglichen mit DE

| Frage | Bewertung | Aussage | DE heute | Folge |
|---|---|---|---|---|
| **S-F1** Einbauküche: Beginn der Ergänzung für einen Miteigentümer, der im Ergänzungsjahr erwirbt (`beratungsfragen.md` § 11) | Trifft zu (Juli als Startmonat); „Restbuchwert null“ trifft nicht zu als allgemeine Aussage | Der eintretende Miteigentümer beginnt seinen Anteil an der Ergänzung im Monat seines Erwerbs (§ 7 Abs. 1 S. 4 EStG; R 7.4 Abs. 9 S. 3 EStR). Er hat eigene Anschaffungskosten für den miterworbenen Küchenanteil; dieser Kaufpreisanteil gehört genau einmal in eine eigene Küchen-AfA mit Restnutzungsdauer und nicht in die Gebäude-Basis. Ein Nullwert ist nur im Datensatz der Ergänzung sachgerecht. | §59H Regel 2a: Startmonat = Erwerbsmonat, `R` = 0 im Datensatz der Ergänzung, offener Hinweis `ADDITION_OWNER_START_TO_VERIFY`, nur dieser Anteil `PROVISIONAL`. Einen Kaufpreisanteil für vorhandene bewegliche Wirtschaftsgüter kennt DE nicht. | Regel 2a bleibt; `DE_AFA_MOVABLE_LINEAR@1` unverändert, kein Pin-Wechsel. Der Hinweis bleibt **offen**, mit neuem Text (§59H). Neue Backlog-Zeile VC-X-114 für den Kaufpreisanteil; dann wird der Hinweis informativ. |
| **S-F2** Darlehen teils außerhalb der Vermietung (§ 8) | F2a Trifft zu; F2b Trifft nicht zu (die Quote ändert sich nicht); F2c Einzelfall | Beim einheitlichen Festkredit mindert eine Tilgung beide Anteile proportional, keine vorrangige Privattilgung (BFH IX R 21/91). Der Verkauf des privat Angeschafften ändert die Quote nicht, solange der Erlös nicht belegt für eine neue Einkunftsquelle verwendet wird. Nachweis vom Kredit bis zum Empfänger; „Immobiliendarlehen“ allein genügt nicht. | §58V: Satz mit Teil außerhalb der Vermietung, von DE nie selbst geändert; eine geänderte Verwendung als neuer Satz ab dem Tag der Änderung. | Keine Rechenänderung, **kein Hinweis** auf eine vorrangige Privattilgung. §58V bekommt einen Satz, wann ein neuer Satz zu erfassen ist, und die drei Nachweisstufen aus F2c (Spec-PR §58V). § 8 geschlossen. |
| **S-F3** Nachträgliche Schuldzinsen (§ 9) | F3a Trifft zu für den nicht ablösbaren Teil, Einzelfall für die Quote; F3b Trifft zu; F3c Trifft zu; F3d Einzelfall | Abziehbar bleibt der Teil der Zinsen auf die Schuld, die der verfügbare Erlös nicht ablösen konnte; ein Erlös, der die Schuld gedeckt hätte, beendet den Abzug beim bisherigen Objekt; bei endgültiger Selbstnutzung kein weiterer Abzug (BFH IX R 45/13, IX R 40/14, IX R 4/17; BMF 27.07.2015, BStBl I S. 581, Abschnitt 1.1). | §58V Frage 4 (Entscheidung vom 07.11.2026): Ein Satz trägt mindestens ein Objekt, ein Teil außerhalb ist kleiner als 1/1; DE ordnet Zinsen nach dem Verkauf weiter nach dem erfassten Satz zu. | DE muss 0 %, Teilabzug und 100 % darstellen können: Satz ganz außerhalb ab dem Vermietungsende, offener Hinweis am Darlehen bei Vermietungsende, ein Vorschlag der Quote, Tagesabgrenzung nach §58L; Selbstnutzung als offene Frage. Spec-PR §58V, dann Code-PR mit Migration. |
| **S-F4** Bauzeitzinsen im Bestand (§ 10) | Trifft zu | § 10 kann für den beschriebenen Bestand mit Verweis auf die Bestandsangabe vom 18.12.2026 geschlossen werden; bei späterer Finanzierung einer Herstellungsmaßnahme erneut öffnen. | Aktivierung von Darlehenszinsen gesperrt (`LOAN_INTEREST_CAPITALIZATION_EXCLUDED`, #548). | § 10 geschlossen mit dem empfohlenen Vermerk; die Sperre bleibt. |

## 2. Vermerk zur Bestätigung

Die Felder, die das Dokument im Abschnitt „Dokumentation der späteren Bestätigung“ für einen separaten Vermerk vorsieht:

| Feld | Eintrag |
|---|---|
| Bezugsdatei | `steuerrecherche-2026-12-22.md` |
| Prüfsumme | SHA-256 `36ed073faf9e275c6ac85b1a0b6d2e4df4e8c2f9e33dc0ede0ca1ab2e74705f4` (aus `steuerrecherche-2026-12-22.md.sha256`, nachgerechnet) |
| Datum und Funktion der Fachperson | 22.12.2026, Steuerberater des Projektinhabers |
| Bestätigte Fragen und etwaige Abweichungen | F1–F4 wie bewertet; keine Abweichung gemeldet |
| Form der Rückmeldung | mündlich zum Dokument mit Prüfsumme, laut Projektinhaber |
| VC-X-43 und VC-X-101 | Prüfliste: `Fachperson, 22.12.2026 (mündlich zum Dokument mit Prüfsumme 36ed073f…05f4)`, Zeilen A1 (S-F2, S-F3) und B8 (S-F1) |

## 3. Entscheidung des Projektinhabers, 2026-12-22

Übergeben im Chat als Text „Entscheidungen des Projektinhabers zur Steuerrecherche vom 22.12.2026 (F1–F4)“, zusammen mit dem Dokument und seiner Prüfsummendatei. Wörtlich:

> **0. Dokument und Bestätigung**
>
> - `steuerrecherche-2026-12-22.md`, SHA-256 `36ed073faf9e275c6ac85b1a0b6d2e4df4e8c2f9e33dc0ede0ca1ab2e74705f4`, 19.646 Bytes. Prüfsumme gegen die `.sha256`-Datei geprüft, stimmt.
> - Bestätigung: vom Steuerberater geprüft und freigegeben, Meldung des Projektinhabers am 22.12.2026. Form wie am 18.12.: **mündlich zum Dokument mit Prüfsumme**, keine E-Mail. Der letzte Absatz des Dokuments („am 18.12. wurde eine schriftliche Aussage verlangt“) ist falsch; das wird im Abgleich vermerkt, das Dokument bleibt unverändert.
> - Ablage: `docs/germany/steuerrecherche-2026-12-22.md` unverändert, Abgleich S-F1…S-F4 wie am 18.12. gelöst. Fragenkatalog als `docs/germany/beratungsfragen-2026-12-21.md`. Prüflistenvermerk: `Fachperson, 22.12.2026 (mündlich zum Dokument mit Prüfsumme 36ed073f…05f4)`. `owner-decisions.md` neuer Abschnitt §10.
> - Stufe 3 bleibt gesperrt. Kein Pin wandert durch dieses Dokument.
>
> **1. F1 (§ 11, `ADDITION_OWNER_START_TO_VERIFY`): Trifft zu, plus eine Lücke**
>
> - Startmonat bestätigt: Der im Ergänzungsjahr eintretende Miteigentümer beginnt seinen Anteil an der Ergänzung im Monat seines Erwerbs (§ 7 Abs. 1 S. 4 EStG, R 7.4 Abs. 9 S. 3 EStR). §59H Regel 2a bleibt. `DE_AFA_MOVABLE_LINEAR@1` unverändert, kein Pin-Wechsel.
> - „Restbuchwert null“ gilt nur im Datensatz der Ergänzung. Der eintretende Eigentümer hat eigene Anschaffungskosten für den miterworbenen Küchenanteil (Kaufpreisanteil K), die genau einmal in einer eigenen Küchen-AfA mit Restnutzungsdauer stehen müssen und aus der Gebäude-Basis heraus. DE kennt heute keinen Kaufpreisanteil für vorhandene bewegliche Wirtschaftsgüter (§28 teilt nur Boden/Gebäude, P8-D8 lässt nichts vom Verkäufer übergehen). Das ist eine Lücke, kein Fehler der Ergänzungsrechnung.
> - Entscheidung:
>   1. `ADDITION_OWNER_START_TO_VERIFY` bleibt **offen**, neuer Text: „Beginn mit dem Eigentumserwerb im Ergänzungsjahr (bestätigt 22.12.2026). Offen: eigene Anschaffungskosten dieses Eigentümers an der Küche und ihre Restnutzungsdauer sind in DE nicht erfasst; Gebäude-Basis prüfen.“ Textänderung in Code und §59H, keine Rechenänderung. Wird informativ, sobald Punkt 2 gebaut ist.
>   2. Neue Backlog-Zeile (nächste freie VC-X-Nummer): **Kaufpreisanteil für vorhandene bewegliche Wirtschaftsgüter beim Erwerb.** Der Käufer kann einen Kaufpreisanteil K einer vorhandenen eigenen Anlage zuordnen; K mindert die Gebäude-Basis des Erwerbs (§28) und wird als eigener Posten des Käufers an der Anlage mit Restnutzungsdauer ab seinem Erwerbsmonat abgeschrieben (§59B, P8-D8). Spec zuerst, mit offenen Fragen (Ort der Eingabe §28 oder §59B; Restnutzungsdauer als Angabe mit Beleg oder aus dem Enddatum der Anlage; Freigabestufe). Nicht vor Go-live nötig.
>   3. §59H „As implemented“: Satz zur Bestätigung vom 22.12. und zur Lücke. `beratungsfragen.md` § 11: „Bestätigt (Startmonat); offen bleibt die Erfassung der eigenen Anschaffungskosten des eintretenden Eigentümers (Backlog …)“.
>
> **2. F2 (§ 8, VC-X-43): Trifft zu für die unveränderte Quote**
>
> - F2a: Beim einheitlichen Festkredit mindert eine Tilgung beide Anteile proportional, keine vorrangige Privattilgung (BFH IX R 21/91). F2b: Verkauf des privat Angeschafften ändert die Quote nicht, solange der Erlös nicht belegt für eine neue Einkunftsquelle verwendet wird. F2c Einzelfall: Nachweis vom Kredit bis zum Empfänger, „Immobiliendarlehen“ allein genügt nicht.
> - Entscheidung: keine Rechenänderung, **kein Hinweis** auf eine mögliche vorrangige Privattilgung. §58V bekommt einen Satz: Ein neuer Satz ist nur bei geänderter Kreditstruktur (getrennte Teilkredite, Kontokorrent, Umschuldung) oder bei belegter neuer Mittelverwendung zu erfassen, mit Wirksamkeitsdatum und Beleg. Die Belegliste zu §58V nennt die drei Nachweisstufen aus F2c.
> - `beratungsfragen.md` § 8 geschlossen; Prüfliste VC-X-43 (Anteile): `Fachperson, 22.12.2026`.
>
> **3. F3 (§ 9, VC-X-43): Einzelfall, DE muss 0 %, Teilabzug und 100 % darstellen können**
>
> Grundlage: BFH IX R 45/13, IX R 40/14, IX R 4/17; BMF 27.07.2015, BStBl I S. 581, Abschnitt 1.1. Entscheidung, Spec §58V zuerst, dann Code mit Migration:
>
> 1. **Satz ganz außerhalb der Vermietung zulassen.** Die Entscheidung vom 07.11.2026 (§58V Frage 4) wird aufgehoben: Ein Satz darf 0 % Vermietung und 1/1 außerhalb tragen, **nur** ab einem Wirksamkeitsdatum nicht vor dem Ende der Vermietung des bisher zugeordneten Objekts (Verkauf: wirtschaftlicher Übergang; Selbstnutzung: Datum der Aufgabe), mit Belegverweis. Der bisherige Satz bleibt als Geschichte. Migration für den CHECK aus 0077.
> 2. **Vermietungsende als Prüfanlass.** Endet die Vermietung eines Objekts, dem ein Darlehenssatz Anteile zuordnet (Verkauf des gesamten Anteils nach §25/§26), setzt DE am Darlehen einen **offenen** Hinweis (Code-Name im Spec-PR vorschlagen, etwa `LOAN_LETTING_ENDED_REVIEW`): „Vermietung des finanzierten Objekts beendet; Satz ab dem Vermietungsende prüfen (Erlösverwendung, Ablösbarkeit).“ Offen, bis ein neuer Satz mit Wirksamkeitsdatum ab dem Vermietungsende erfasst ist. Kein stillschweigendes Weiterrechnen mit 100 %, kein Abbruch: die Jahre ab dem Vermietungsende am Darlehen `PROVISIONAL`, nicht `final`.
> 3. **Ein Vorschlag, keine Entscheidung.** Kennt DE Restschuld zum Vermietungsende (Konditionen und Zahlungen, §41–§44) und einsetzbaren Erlös (Eingabe am Hinweis oder aus dem Veräußerungsdatensatz, wenn er einen Preis trägt), zeigt der Hinweis: nicht ablösbare Schuld = max(0, Restschuld − einsetzbarer Erlös); Zinsquote = nicht ablösbare Schuld / tatsächlich weiter verzinste Schuld, höchstens 100 %; bei vollständiger Ablösung keine Quote. Der Nutzer erfasst den Satz, DE schreibt ihn nicht selbst. Fehlt eine Größe, nur der Hinweis ohne Zahl.
> 4. **Zinszeiträume** über das Vermietungsende hinweg: Tagesabgrenzung nach §58L, kein neuer Rechenweg.
> 5. **Selbstnutzung** als Vermietungsende: im Spec-PR als offene Frage (eigene Angabe „Selbstnutzung ab“ oder nur über den 0 %-Satz). Mein Vorschlag: zunächst nur über den Satz, eigene Angabe erst bei echtem Fall.
>
> `beratungsfragen.md` § 9: „Einzelfall, Rechenrahmen bestätigt (22.12.2026); Umsetzung Spec §58V“. Prüfliste VC-X-43 (Verkaufsseite): `Fachperson, 22.12.2026`.
>
> **4. F4 (§ 10): Trifft zu, schließen**
>
> `beratungsfragen.md` § 10 mit dem Vermerk: „§ 10 für den vom Projektinhaber am 18.12.2026 beschriebenen Bestand erledigt. Keine Finanzierung eigener Herstellungsmaßnahmen angegeben. Bei veränderter Mittelverwendung erneut prüfen.“ Sperre aus #548 bleibt.
>
> **5. Reihenfolge**
>
> 1. **Doku-PR** (Go hiermit): Dokument mit Prüfsumme und Abgleich, Fragenkatalog, `beratungsfragen.md` §§ 8–11, Prüfliste, `owner-decisions.md` §10, Backlog-Zeile aus 1.2, Hinweistext aus 1.1 in §59H (nur Doku, Code in 4).
> 2. **Spec-PR §58V** (F3 Punkte 1–5, F2-Satz), Entwurf mit offenen Fragen. Go zum Start hiermit, Merge nach Entscheidung der Fragen und „Gut zum Merge“.
> 3. **Code-PR §58V** mit Migration und offenem Hinweis. Eigenes Go nach dem Spec-Merge.
> 4. **Code-PR §59H-Hinweistext**, klein, kein Pin-Wechsel; darf mit 3 zusammen. Go hiermit.
> 5. **Spec-PR Kaufpreisanteil bewegliche Wirtschaftsgüter** (1.2), nach dem Release-PR v0.1.0. Eigenes Go später.
>
> Der Release-PR v0.1.0 läuft parallel und wartet nicht auf diese Reihe.

## 4. Was diese Notiz nicht erledigt

- **Spec-PR §58V** (S-F3 Punkte 1–5 und der Satz aus S-F2), dann **Code-PR §58V** mit Migration und offenem Hinweis, mit eigenem Go nach dem Spec-Merge.
- **Kein Code-PR zum Hinweistext von §59H nötig.** Der Code führt den Hinweis nur als Code mit `details`, ohne deutschen Text, und kein Client gibt ihn als Text aus. Der neue Wortlaut steht in §59H Regel 2a (mit dieser Notiz geändert); damit ist Punkt 4 der Reihenfolge erledigt.
- **Spec-PR VC-X-114** (Kaufpreisanteil für vorhandene bewegliche Wirtschaftsgüter), nach dem Release-PR v0.1.0, mit eigenem Go.
