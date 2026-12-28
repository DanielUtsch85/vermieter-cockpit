# Open decisions and settings for the project owner

**As of:** 2026-12-10. This file collects what waits for the project owner after the pull requests #425 to #436: the
merge order, the decisions with a proposal each, and the repository settings only the owner can change. It is a
working list. A decision taken is recorded in the document it affects (backlog, ADR, `release.md`, …) as
„Entscheidung des Projektinhabers, YYYY-MM-DD“, and its row here is ticked with a link; when every row is done, this file
is deleted in a pull request of its own.

Operational points about the productive installation are not listed here: they concern the security of a concrete
installation and were sent to the owner privately.

## 1. Merge order

All checks are green on every pull request below (state 2026-12-10). The pull requests are stacked; this order keeps
every diff small. Each description says which commit is its own.

**Chain A: CI security checks (VC-X-84), agent skills, project site (VC-X-85)**

- [ ] #425 CodeQL, CI catalog `docs/development/ci-checks.md`, skill `add-ci-check` (VC-X-84 part 1)
- [ ] #426 Dependency Review (part 2)
- [ ] #427 ShellCheck (part 5)
- [ ] #428 actionlint and zizmor (part 4)
- [ ] #429 Markdown link check (part 6)
- [ ] #430 Trivy image scan, report only, ADR-045 (part 3)
- [ ] #431 skill `spec-first-change`
- [ ] #432 skill `db-migration`
- [ ] #433 skill `tax-rule-change`
- [ ] #435 project site for GitHub Pages; merging publishes nothing

**Chain B: independent of chain A**

- [ ] #434 skill `finish-change`
- [ ] #436 release process (proposal)
- [ ] this pull request

## 2. Decisions

Each has a proposal; "as proposed" is a complete answer.

| # | Decision | Proposal | Where | Decided |
|---|---|---|---|---|
| D1 | Accept ADR-045: image scans report only until their first findings are reviewed | accept, by merging #430 | #430, `architecture-decisions.md` | [x] accepted, report only (Entscheidung des Projektinhabers, 2026-12-10, chain A; confirmed 2026-12-12); ADR-045 status set to Accepted |
| D2 | After the first image scan on `main`: does it block, and from which severity? | images built here block on HIGH and CRITICAL findings with a fixed version; pulled MRE images keep reporting (there is no MRE upgrade: VC-X-06, MRE 1.x excluded) | ADR-045 rule 4 | [x] no: the image scan stays report only (Entscheidung des Projektinhabers, 2026-12-12: „ADR-045 bleibt nur berichtend, Trivy und die anderen Sicherheitsprüfungen blockieren keinen Merge“) |
| D3 | Licence policy of Dependency Review | an allow-list of permissive licences (MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, CC0-1.0, …) derived from the licences actually in `yarn.lock`; no GPL, AGPL or SSPL | #426, VC-X-84 | [ ] |
| D4 | Dependabot cooldown (zizmor recommends 7 days before a new release is proposed) | 7 days for all ecosystems; the exception in `.github/zizmor.yml` is then removed | #428, VC-X-84 | [x] 4 days for every entry, security updates without waiting (Entscheidung des Projektinhabers, 2026-12-12); `dependabot.yml` and `zizmor.yml` (`days: 4`), betrieb.md §11.6 |
| D5 | The project site's number check: block every pull request that changes routes, migrations or test files until the site is updated, or only report | block; the fix is one command, `python3 .github/scripts/site-check.py --write` | #435, VC-X-85 | [ ] |
| D6 | Publish the project site at https://danielutsch85.github.io/vermieter-cockpit/ | yes, once Impressum and Datenschutz are filled in by the owner | #435, VC-X-85 | [ ] |
| D7 | Adopt the release process | yes | #436 | [ ] |
| D8 | Tag `v0.1.0` as a pre-release once chain A is merged | yes; `v1.0.0` at the documented go-live (Phase-7 freeze point) | #436 | [ ] |
| D9 | Signed tags | yes | #436 | [ ] |
| D10 | Commit message format: `coding-guidelines.md` §14 says `<domain>: <summary>`, the history uses `<type>(<scope>): <summary>` | align §14 to the practice, in a one-line follow-up pull request | #434 | [ ] |

## 3. Repository settings

Only the owner can change these; tick each with the date.

- [x] Dependency graph (2026-12-10; Dependency Review is green since)
- [ ] Settings → Advanced Security: private vulnerability reporting (the reporting path of `SECURITY.md`)
- [ ] Settings → Advanced Security: secret scanning with push protection
- [ ] Settings → Advanced Security: Dependabot alerts
- [ ] Settings → Actions → General: approval required for workflows from outside contributors
- [ ] Labels `bug`, `proposal`, `domain` (used by the issue forms; a missing label is ignored silently)
- [ ] Settings → Branches: protection on `main` (pull request required, the CI jobs as required checks). If the owner's
      own or agent pull requests run under the owner's account, "Require review from Code Owners" would block them:
      leave it bypassable for admins
- [ ] The entry in `.github/CODEOWNERS` checked
- [ ] The contact address in `CODE_OF_CONDUCT.md` (marked TODO)

For the project site, after D6 (steps in `docs/development/projektseite.md` section 3, added by #435):

- [ ] Impressum and Datenschutz filled in and checked
- [ ] Settings → Pages → Source: GitHub Actions
- [ ] Environment `github-pages`: deployment from `main` only
- [ ] Repository variable `SITE_PUBLISH` = `true`, then the workflow run once

## 4. Follow-ups by the contributor after the merges

- [ ] The first green runs ticked in `docs/development/ci-checks.md` (date and run). Dependency Review stays open until a
      pull request changes `yarn.lock`; the image scan until its first findings on `main` are reviewed (D2)
- [ ] The dependency graph as a row under "Repository settings" in the catalog
- [ ] `ci-checks.md` and `projektseite.md` in the documentation index, the catalog linked from `CONTRIBUTING.md`
- [ ] The owner's answers recorded in the documents they affect, and ticked here

## 5. Decisions of 2026-12-12

Entscheidung des Projektinhabers, 2026-12-12, in the chat; quoted as given. Each answer is to a question of the pull
request named; „wie gebaut“ and „so lassen“ mean the behaviour on `main` stays as it is.

**Dependabot cooldown (D4, VC-X-84 part 4).** „cooldown: default-days: 4, einheitlich für alle Gruppen.“ Exception:
„Bei einer Version, die eine Sicherheitslücke schließt, zählt keine Wartezeit, sie wird gemergt, sobald die CI grün ist.
Das war schon bei cross-spawn (#449) so.“ Reason: „Das Projekt hat eine Installation, Lockfile-Pins und grüne CI als
Netz; die Wartezeit schützt nur vor dem seltenen Fall einer binnen Tagen zurückgezogenen Version, und dafür reichen
vier.“ Implemented in #467 (`.github/dependabot.yml`, `.github/zizmor.yml`, `betrieb.md` §11.6).

**ADR-045 (D1, D2).** „ADR-045 bleibt nur berichtend, Trivy und die anderen Sicherheitsprüfungen blockieren keinen
Merge; das war die Entscheidung zu Stapel A am 10.12.“ ADR-045 is set to Accepted.

**#447, the month overview (api-design §37.8)**

1. Where: „wie gebaut. Die Unterseite und der eine Link „Monatsübersicht“ bleiben; §37.9 baut darauf auf.“
2. Choosing the month: „wie gebaut, nur die beiden Links. Ein Monatsfeld kommt erst, wenn der Echtbetrieb zeigt, dass
   jemand mehr als drei Monate zurückspringt.“
3. Rows instead of a table: „wie gebaut. Das ist dieselbe Entscheidung wie gestern für §37.9.“
4. An empty month: „wie gebaut, der Satz statt „0 von 0“.“

**#445, open tasks on the overview**

1. An expired `PENDING`: „wie umgesetzt, nicht zählen. Dazu eine kleine Backlog-Zeile: „abgelaufene Lease auf
   `PENDING` sichtbar machen“, Spec-Änderung in §37.4, nach dem Go-live. Ein hängender Versuch darf nicht dauerhaft
   unsichtbar bleiben, aber das ist kein Fall für jetzt.“ Backlog row VC-X-96.
2. `REMOVAL_REQUIRED`/`REMOVAL_FAILED`: „als vierter Zähler ergänzen, in einem eigenen kleinen PR, nicht in #445. Der
   Filter existiert, das Backend bleibt unverändert; Text „Zahlung aus MRE zu entfernen“, Link mit
   `status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED,REMOVAL_FAILED`. Eine offene MRE-Aufgabe, die nicht auf der
   Übersicht steht, widerspricht dem Zweck der Karte.“ Follow-up pull request, beside step 2 of VC-X-88.
3. Kind of merge: „Merge-Commit, ist so geschehen.“

**#444, the Kassenbuch download (api-design §58S)**

1. The success message: „so lassen, mit N aus dem Server-Header.“
2. An empty list: „so lassen, keine Knöpfe bei `total = 0`.“
3. A file of splits: „nicht jetzt. Ein Issue erst, wenn jemand sie braucht; kein Vorrats-Issue.“
4. The hint: „so lassen, der Satz bleibt kurz. Das vorangestellte `'` gehört nicht in die Oberfläche, sondern als ein
   Satz in den Handbuch-Teil zum Export“; added to the row „Export“ of `ui-guide.md` §6.1.

„Die beiden Folgearbeiten (vierter Zähler, Backlog-Zeile zu `PENDING`) laufen neben Schritt 2, nicht davor.“

**#469, tenants and properties in the Cockpit (api-design §37.10, VC-X-97)**

„Alle wie vorgeschlagen bis auf die letzte, mit Zusätzen“: questions 1 to 10 as proposed, with additions; question 11
„Drei PRs statt zwei“: (1) the rename to „Mieten“ with the forwards, the menu, the links and the browser run's paths;
(2) the backend read with its contract test first, and the tenant list and detail; (3) the property list and detail. The
answers are quoted in full in api-design §37.10, "Decided (Entscheidung des Projektinhabers, 2026-12-12)".

## 6. Decisions of 2026-12-13

Entscheidung des Projektinhabers, 2026-12-13, in the chat; quoted as given.

**Step 3 of way C (VC-X-98, VC-X-91).** „**Schritt 3 starten**, Spezifikation zuerst: Objekte bearbeiten zusammen mit
VC-X-91 (Objektart „Haus“).“ The two requirements for the spec are quoted in full in api-design §37.11, "The decided
basis (verbatim)", and in ADR-046's amendment, "Addendum … the write path".

**The ten questions of §37.11 (#478).** „Die zehn Fragen zu #478, entschieden. Acht wie vorgeschlagen, zwei anders (4
und 10)“: `price` is not editable in this step, and the contract test's case without `_id` gets its rule now instead of
a stop. The answers are quoted in full in api-design §37.11, "The questions, decided".

**ui-guide §3.1, the row „Mieter“.** „**„Mieter“ in §3.1 bleibt P1.** Ja.“

**CodeQL and Dependency Review.** „**CodeQL und Dependency Review bleiben blockierend.** Ja, der Katalog bleibt, wie er
ist. „Nur berichtend“ gilt für Trivy (ADR-045) und für alles, was Bilder und Transitives scannt; die beiden anderen
prüfen genau unseren Code und unsere Lockfile-Änderungen mit wenig Rauschen.“ This reads the sentence of section 5 on
ADR-045 („Trivy und die anderen Sicherheitsprüfungen blockieren keinen Merge“): it does not include CodeQL and
Dependency Review. `docs/development/ci-checks.md` stays as it is.

**The two questions of code PR (3) of §37.11 (#482).** „Beide angenommen.“ (1) „Übernehmen“ after a `412` keeps the
user's changed fields and takes every other field fresh from MRE with the new `ETag`; it sends nothing, the user saves
again, and only a field both changed differently is marked with MRE's value beside it. (2) ui-guide §3.1's row
„Objekte“ loses „nur lesend“ and „Ändern in MRE“. The answers are quoted in full in api-design §37.11, "Decisions on
code PR (3)".

**The tax research of 2026-12-13, P1–P9 (VC-X-99).** „P1–P9 (VC-X-99), alle wie vorgeschlagen, mit drei
Präzisierungen“ (P1: the relative deviation shown now, informatively, with its direction; the metric changes in `@1`
only with the advisor's answer. P2: the documents cite „BMF 26.01.2026, Abschnitt III (ersetzt BMF 20.10.2017;
Randnummern ungeprüft)“ now; `legalBasis` in place, with the old hash in a comment, only after the margin numbers are
checked, before the go-live. P4: informative from 12 % of the comparison base, with a sentence on § 175 AO). Order: the
P1 display, P4 and P9 as one small spec PR after step 4; everything else waits for the advisor's office. Productive AfA
recording stays disabled. Quoted in full in `docs/germany/recherche-2026-12-13.md` §3a.

**ADR-046 Accepted.** „ADR-046: Accepted, Datum 13.12. Ich habe ihn vollständig gelesen, englisch und deutsch; er gibt
die Entscheidungen E1, die Reihenfolge, den Schreibpfad und das Vertragstest-Ergebnis zu _id richtig wieder. Eine
Korrektur dabei: Die Statuszeile „angenommen, wenn Daniel diesen ADR gelesen hat“ wird zu „Accepted 2026-12-13,
Entscheidung des Projektinhabers“. Daniel kann ihn jederzeit nachlesen; nichts darin widerspricht seinen
Entscheidungen.“ Both status lines of ADR-046 (English and German) are changed. Because that message speaks of Daniel in the third person, the
owner was asked to confirm that the acceptance is his own; he confirmed on 2026-12-14: „ja habe ich“.

**Project site, the Pages source.** „In Settings → Pages die Quelle auf „GitHub Actions“ stellen, weil pages.yml selbst
deployt; „Deploy from a branch“ passt nicht zum Workflow. Die Repository-Variable SITE_PUBLISH = true erst setzen, wenn
Impressum und Datenschutzerklärung auf der Seite stehen; bis dahin bleibt VC-X-85 „prepared, not published“. Das ist
eine Einstellung, nur Daniel kann sie setzen.“ This matches `projektseite.md` section 3, steps 2 and 4; the checkboxes
in section 3 above stay for the owner to tick.

**Dependabot alerts the contributor cannot read.** For alert 24 and any like it (the alerts API answers `403` to the
coding session): „Ist der Alert eine Sicherheitslücke in einer von uns verwendeten Version und Dependabot bietet einen
Fix-PR, wird dieser ohne Wartezeit gemergt, sobald die CI grün ist, wie bei cross-spawn. Betrifft er nur eine
transitive Entwicklungsabhängigkeit ohne erreichbaren Pfad, kommt er als „dismissed: not reachable“ mit einem Satz
Begründung, die die Programmiersitzung formuliert und Daniel im Alert einträgt.“

**The start of step 4 of way C (VC-X-100).** „1 ja“ to the question „Go für Schritt 4 (E-Mails und PDFs)?“, with the
proposal to write only the spec that night. With three requirements for the spec: step 4 stays read-only as far as it
can (PDFs shown and downloaded, sent reminders with their date); sending e-mails is a write path of its own after the
pattern of §37.11 behind `ALLOW_SENDING_EMAILS`, off in operation and turned on only by the owner; the `/documents/*`
routes get contract tests first, also against the overlay of #458; no real tenant data in tests, fixtures, screenshots
or rendered PDFs. Quoted in full in api-design §37.12, "The decided basis". In the same answer, „2 ja“: #483 merged
once CI is green.

**The ten questions of step 4 (VC-X-100), 2026-12-14.** All as proposed, with one change and two additions: the
download's file name is `<typ>-<JJJJ-MM>-<name>.pdf`, the Tenant's name reduced to the character set of the overlay of
#458, no id; the send dialog is a `ConfirmStep` with the PDF's preview visibly opened before sending, with type, month,
Tenant name and the date of the last sending; until the owner turns both switches on, the Cockpit shows „Senden ist in
dieser Installation ausgeschaltet“; all four templates, the AuditRecord with type, month and MRE Tenant id only. Code
PRs in the order (1), (3), (2), (4). Quoted in full in api-design §37.12, "The owner's decision".

## 7. Decisions of 2026-12-16

Entscheidung des Projektinhabers, 2026-12-16, in the chat; quoted in full in api-design §37.13, "The questions, decided".

**Step 5 of way C (VC-X-103), the eleven questions of #503.** „alle wie vorgeschlagen, mit Zusätzen zu 1, 4 und 7.“

**Names in the DE backend, in transit (question 1): a revision of §37.9 decision 2 for one write path.** „Namen im
Transit: ja, in der engen Form von Regel 3. Das revidiert §37.9 Entscheidung 2 genau für diesen einen Schreibpfad und ist
so in owner-decisions.md festzuhalten. Drei Verschärfungen: Die Antwort von GET /tenants wird im Backend nicht
zwischengespeichert, auch nicht für die Dauer der Idempotenz; der Datenschutztest prüft Logs, Fehlerantworten,
AuditRecord, Idempotenz-Zeile und Trace-Attribute mit einem erfundenen Namen, der sonst nirgends vorkommt; und die
Mutation „Name in einem Log-Aufruf“ muss rot werden. Alternative A (Overlay für Teil-Bodies) lehne ich ab, weil sie
MRE-Logik zum Zusammenführen in unsere Verantwortung holt; Alternative B wäre das Ende von Schritt 5.“

So the DE backend may carry a Tenant's name, contacts and address **only** from MRE's `GET /tenants` answer into the
body of `PATCH /tenants/:id`, inside the MRE client, for the command `POST /api/v1/mre-tenants/{id}/lease/amend`
(api-design §37.13 rule 3). Every other DE route keeps §37.9 decision 2 unchanged: the DE backend reads, keeps, logs and
answers no name.

**The rent change (question 4).** If contract case 3 shows that MRE cannot hold two lines of one property, code PR (1)
stops and the question comes back with the finding; a change of the rent in place is not a substitute, and
`AMOUNTS_FROM` then drops out of step 5.

**The dialog (question 7).** Terms from the effective month with a confirmed match or a written-back payment are named
one by one, not only counted.

**Withdrawing a termination (contract case 8 of #504).** MRE keeps `terminationDate` when it is sent as `null`, as `''`
or left out, and still rebuilds the schedule; MRE's own form sends `''` and cannot withdraw it either. Decision:
„Option 1: `WITHDRAW_TERMINATION` entfällt für Schritt 5.“ Option 2 (a termination on the end date) „erzeugt einen
Zustand, der lügt“; option 3 (an overlay) „das Verhältnis von Nutzen zu Verantwortung stimmt nicht“. The Cockpit says
„Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.“ and does not point to „In MRE öffnen“ for it.
Backlog VC-X-104 keeps the two ways for later (a small overlay, or DE's own module); „Entschieden wird das, wenn der Fall
im Echtbetrieb zum ersten Mal auftritt.“ Quoted in full in api-design §37.13, "Contract case 8".

**The send dialog's recipients and keys (open after #493).** „Frage aus #493: Ja, so wie am 15.12. entschieden, mit den zwei Zusätzen: Hat der Bestand mehr als ein Mitglied, steht im Dialog der Satz „Kopie an die weiteren Mitglieder des Bestands“; und der Schlüssel je Mitteilungsart wird einmal pro Dialog erzeugt und in einer Map gehalten, ein Wechsel der Art und zurück erzeugt keinen neuen, mit einer Mutation dafür.“ So MRE's recipients stay as they
are (every contact address, the Realm's registered members in blind copy); the dialog names the copy when the Realm has
more than one registered member; and each template's `Idempotency-Key` is made once per dialog and kept in a map
(api-design §37.12, "The recipients and the keys").

## 8. Decisions of 2026-12-17

Entscheidung des Projektinhabers, 2026-12-17, in the chat. The decision on VC-X-63 is quoted in full in api-design §58Z,
"Decided".

**A database role of its own for the DE backend (VC-X-63), the eight questions of #515.** „alle wie vorgeschlagen, mit
vier Zusätzen“: `de-migrate` with `restart: "no"` and the owner's password only in its environment; `DE_DB_APP_PASSWORD`
made with `openssl rand -hex 32`, the control of `betrieb.md` §9.5 then checks nine values, and the hint at the end of §8
that `docker compose up` restores the rights after a restore; the changeover on the Mac mini with the backup first and
three checks in this order (§9.6, `backup-check.sh`, one booking confirmed), the way back the previous commit; the refusal
to start as a superuser or owner names the remedy in one sentence. `DELETE` on other tables is not restricted now
(backlog VC-X-106, after version 1). One code PR, with three gate cases in `compose-smoke`.

**Four questions after #518 and #514.** Entscheidung des Projektinhabers, 2026-12-17, in the chat: „Alle vier entschieden.“

- **`update.sh --status` in `compose-smoke`:** „Ja, als eigener kleiner PR mit Backlog-Eintrag.“ With four conditions:
  „Für `--status` entfallen die Prüfungen „Zweig `main`“ und „keine lokalen Änderungen“; sie gehören zum Update, nicht
  zum Lesen des Zustands. Für die anderen Modi bleiben sie.“ The step sets `COMPOSE_CMD`, `COCKPIT_BASE_URL`,
  `DE_BACKEND_URL` and `UPDATE_LOG_DIR` to the CI stack and a runner folder; „Läuft der Stack in `compose-smoke` ohne
  `docker-compose.proxy.yml`, wird der Job um den Proxy erweitert, statt die Prüfungen auf `/landlord/signin` oder
  `/cockpit/` abzuschwächen. Die acht Prüfungen müssen in CI genau die sein, die der Mac mini ausführt, sonst bringt der
  Schritt nichts.“ „Der Datenvergleich (`zaehle`) läuft in CI als Eigentümer `de`, wie auf dem Mac mini.“ „Schlägt der
  Schritt fehl, ist der PR rot. Kein `continue-on-error`.“
- **The date of §58Z:** „17.12. bleibt. Ein Datum je Entscheidung, überall gleich: api-design §58Z, betrieb.md §9.5 und
  owner-decisions.md nennen den 17.12. Das Datum ist das, das ich der Entscheidung gegeben habe, nicht die Uhr eines
  Rechners.“
- **„Mitglied“ in the copy sentence of §6.6a:** „„Mitglied“ = registriertes Mitglied (`registered: true`). So wie in
  #514 umgesetzt, bleibt es. MRE setzt nur registrierte Mitglieder in Blindkopie, und der Satz darf keine Kopie
  versprechen, die niemand bekommt. Die Alternative „alle Mitglieder zählen“ ist abgelehnt.“
- **ui-guide §6.6a:** „Go.“ The copy sentence under „Empfänger“, and the line „Idempotency-Key“ brought in line with #514:
  „ein Schlüssel je Dialog und Art, in einer Map gehalten; Wechsel der Art und zurück nutzt den ersten Schlüssel
  wieder.“

## 9. Decisions of 2026-12-18

Entscheidung des Projektinhabers, 2026-12-18, in the chat.

- **#519 and #520:** „Beide PRs: Go zum Merge.“ #519 on `611e2f6`, #520 on `bc46cab`. Non-blocking for the next docs
  change: the row of `ci-checks.md` to `[x]` together with „done“ for VC-X-107.
- **`--status` fails on „?“:** „Ja. Das Skript ist die Prüfung, nicht die CI. Auf dem Mac mini darf „ZUSTAND IN
  ORDNUNG“ nicht erscheinen, wenn Mongo oder Postgres nicht antworten; genau das ist der Fall, in dem der Zustand nicht
  in Ordnung ist.“ In the `--status` branch the same check as before the update, with `fehler=1` and the message which
  count is missing; the `grep` in `ci.yml` goes in the same PR, „die Prüfung steht an einer Stelle“. A small PR of its
  own, ShellCheck as usual.
- **A sentence on the blind copy in api-design §37.12:** „Ja. Als Feststellung, keine Änderung am Dialog: MRE nimmt nur
  `fromEmail` aus der Blindkopie heraus.“ If the only registered member has another address than the sending account, it
  gets a copy although the dialog does not show the sentence. The sentence belongs to „As implemented“, with a reference
  to `emailparts/recipients/invoice/index.js` at `479d0ad`; „Kein zweiter Satz in ui-guide; der Fall betrifft den
  Absender selbst, nicht eine fremde Adresse.“
- **The two further findings on the blind copy:** „Ja, beide Feststellungen in §37.12 Punkt 6 ergänzen.“ One sentence each,
  with the place in `emailparts/recipients/invoice/index.js` at `479d0ad`; „Beide Punkte bleiben Feststellungen: keine
  Änderung am Dialog, kein Overlay, kein Backlog-Eintrag.“ And one sentence in `betrieb.md` §9.10: „Die Absenderadresse
  des Sendekontos in MRE in derselben Schreibweise eintragen wie die Mitgliedsadresse, sonst bekommt der Absender seine
  eigene Mail als Blindkopie.“

### The tax research of 2026-12-18

Entscheidung des Projektinhabers, 2026-12-18, handed over in the chat as the file „Entscheidungen des Projektinhabers,
2026-12-18: Steuerrecherche vom 18.12.2026“ together with the document it decides on (SHA-256 `60add355…65fc5`). The
record, the document verbatim and the comparison with DE per question: `docs/germany/steuerrecherche-2026-12-18.md`.

- **The confirmation and its form:** „Der Projektinhaber ist das Dokument am 18.12.2026 persönlich mit dem
  Steuerberater durchgegangen; der Steuerberater hat alle Bewertungen A1–E7 bestätigt. Form: **mündlich zu einem durch
  Prüfsumme eindeutig bezeichneten Dokument.** Keine E-Mail, keine schriftliche Stellungnahme.“ And: „wir brauchen keine
  Mail, ich bin das Dokument persönlich mit ihm durchgegangen und zwar heute“. The release protocol accepts this form in
  place of the written statement of 2026-11-02 (`freigabe-afa-erfassung.md`).
- **Superseded the same day:** the chat message of the evening („Alle fünf bleiben bei der Steuerberatung. Nichts davon
  wird auf Grundlage der Recherche vom 15.12. gebaut oder freigegeben; …“), which kept every open point until a written
  answer, is superseded by the confirmation above.
- **Question 23 (B5):** „Alle Darlehen des Bestands finanzieren erworbene Bestandsobjekte ohne eigene Herstellung (keine
  Anbauten, Dachausbauten, größeren Umbauten). Frage 23 gilt für diesen Bestand als beantwortet: Aktivierung von
  Darlehenszinsen ausgeschlossen, Zinsen sind Werbungskosten, soweit die Valuta der Vermietung dient.“ VC-X-36 shrinks
  to a lock: `422 VALIDATION_ERROR`, reason `LOAN_INTEREST_CAPITALIZATION_EXCLUDED`. **Antwortform korrigiert am
  21.12.2026** (Entscheidung des Projektinhabers): `422 TREATMENT_NOT_ALLOWED` with `details: { reason:
  'LOAN_INTEREST_CAPITALIZATION_EXCLUDED', categoryType, allowed }` (without `CAPITALIZED`) and the German `message`,
  instead of `422 VALIDATION_ERROR`: „Eine neue Form desselben Codes will ich nicht.“ (api-design §59E, "Amendment:
  capitalisation excluded for this portfolio", "Decided".)
- **Stage 2:** „Die Bedingung „Fragen 14 bis 17 und 23“ ist erfüllt […]. Das Kästchen bleibt leer bis zum
  Freigabeeintrag des Projektinhabers“. **„Stufe 3 bleibt gesperrt.“** Recording (`DEPRECIATION_RECORDING_ENABLED`)
  stays off: „Erfassung (`DEPRECIATION_RECORDING_ENABLED`) bleibt aus; keine Stufe wird freigegeben.“
- **The land/building threshold (B4):** „B4 habe ich schon am Code geprüft: `allocation-plausibility.ts:143` gibt eine
  leere Liste zurück, wenn `magnitude * t.d < t.n * total * cSum`, sonst die Warnung. Gewarnt wird also ab zehn Punkten
  einschließlich. Das ist der Stand, den §58T festschreiben soll; dort braucht es keine Rückfrage mehr.“ (api-design
  §58T.)
- **C5 and E6:** „C5 und E6 bleiben wie gesagt zu prüfen, Abweichungen bitte fragen statt anpassen.“ Checked: DE has no
  Sammelposten option (C5) and counts a Sonderumlage with its use, in the tax year of the use (E6, §58B); neither
  deviates, so nothing was adapted.
- **A1, the release note (changed on 2026-12-20):** „Notiz wird nicht geparst, die gespeicherten Werte sind der Nachweis. Das ersetzt den Satz „die Notiz muss sie enthalten“ aus meiner Datei vom 18.12.“ The check of a release is done by the three values DE showed and stores with it (api-design §59I "Amendment: the release confirms the three values", VC-X-111); the release note only has to be non-empty.
- **The per-question decisions** (A1–E7) are recorded with their consequence in the note's section 1; the backlog rows
  VC-X-36, VC-X-56, VC-X-99, VC-X-101 and VC-X-108 to VC-X-113 follow them.
- **The order of the pull requests:** „1. Doku-PR (heute) […] 2. Spec-PR §59H (ganzes Jahr ab Jahresbeginn), dann
  Code-PR §59H (Migration `role`). 3. Spec-PR §59F (E1 Leistungsstand zum 31.12.; E2 `verified: true`), dann Code-PR mit
  Hash-Aktualisierung. 4. Spec-PR VC-X-56 (D1–D4, Testfall), dann Code-PR. 5. Spec-PR §59I-Freigabetext (drei Werte),
  dann Code-PR. 6. Code-PR Sperre VC-X-36 (422) und die drei Hinweise (A6, E4; B1a nur Backlog).“ And: „Jeder PR nennt
  „Entscheidung des Projektinhabers, 2026-12-18“ mit dem jeweiligen Zitat; der Projektinhaber liest jeden PR vor dem
  Merge.“
- **The merge rule for these six pull requests:** „Das „Gut zum Merge“ der Review-Session bleibt Voraussetzung, mein Go
  im Chat ist der Auslöser. Beides, nicht eines von beiden.“
- **The section:** „Die Entscheidungen vom 18.12. gehören in §9.“ (The decision file named §8.)
- **The open points of #524** (Entscheidung des Projektinhabers, 2026-12-18, in the chat):
  - **Fundstelle im Code:** „Ja, eigener kleiner Code-PR. `legalBasis` von `DE_ANSCHAFFUNGSNAHE@1` auf „BMF 26.01.2026,
    BStBl I S. 272, Rn. 54–68 (ersetzt BMF 20.10.2017)“. Die Änderung ändert den `ruleVersionHash`; das ist vor dem
    dokumentierten Go-live-Eintrag in derselben Version erlaubt (§58F „Freeze point“, §60 Frage 11). Der Pin in
    `frozen-rules.test.ts` wird im selben Commit ausdrücklich angepasst, ebenso der Hash in der Go-live-Vorlage des
    Freigabeprotokolls, in `invariant-suite.md` und in der Backlog-Zeile VC-X-39, mit Vermerk „geändert am …, Grund:
    Fundstelle“. Der Go-live-Eintrag am Starttag prüft die Hashes ohnehin neu.“
  - **Schwelle:** „Ja, im selben PR. `landShareDeviationVerified: true` in `DE_LAND_BUILDING_PLAUSIBILITY@1`, Hash
    ausdrücklich aktualisiert. Der Kommentar muss sagen, was bestätigt ist: zehn Punkte als interner Prüfanlass,
    vertretbar laut Bestätigung vom 18.12.2026 (B4), **keine** gesetzliche Toleranz. „Verified“ heißt hier „als
    Prüfanlass bestätigt“, nicht „Rechtsgrenze“.“
  - **Notiz im Fragenkatalog:** „Nicht so lassen. Der Vermerk war eine Arbeitsanweisung an den Projektinhaber, und sie
    ist erledigt. Ersetzen durch: „Vom Projektinhaber am 18.12.2026 bestätigt: Alle Darlehen des Bestands finanzieren
    erworbene Bestandsobjekte ohne eigene Herstellung.“ Kein Vorname in öffentlichen Dokumenten, dort heißt es
    „Projektinhaber“.“
  - **Go for #524:** „Ja, bedingt. Gemergt wird, sobald die Review-Session „Gut zum Merge“ auf dem Stand mit Punkt 3
    gibt und CI grün ist. Ein weiteres Go von mir braucht es dafür nicht. Punkte 1 und 2 kommen danach als eigener
    Code-PR, vor PR 2 (§59H-Spec) oder parallel dazu; beides ist mir recht, solange der Hash-PR allein steht.“

## 10. Decisions of 2026-12-22

### The tax research of 2026-12-22 (F1–F4)

Entscheidung des Projektinhabers, 2026-12-22, handed over in the chat as the text „Entscheidungen des Projektinhabers zur
Steuerrecherche vom 22.12.2026 (F1–F4)“ together with the document it decides on (SHA-256 `36ed073f…05f4`). The record,
the document unchanged with its checksum file, the comparison with DE per question and the decision verbatim:
`docs/germany/steuerrecherche-2026-12-22-abgleich.md`; the question catalog: `docs/germany/beratungsfragen-2026-12-21.md`.

- **The confirmation and its form:** „vom Steuerberater geprüft und freigegeben, Meldung des Projektinhabers am
  22.12.2026. Form wie am 18.12.: **mündlich zum Dokument mit Prüfsumme**, keine E-Mail.“ The document's last paragraph
  is wrong for this project and noted as such in the comparison; the document stays unchanged. „Stufe 3 bleibt gesperrt.
  Kein Pin wandert durch dieses Dokument.“
- **F1 (`beratungsfragen.md` § 11):** the start month of the joining owner's part of an addition is confirmed; §59H rule
  2a and `DE_AFA_MOVABLE_LINEAR@1` stay. `ADDITION_OWNER_START_TO_VERIFY` stays **open** with a new text (§59H). The
  joining owner's own acquisition cost of the existing kitchen is a gap of DE: backlog VC-X-114, spec after the release
  PR v0.1.0.
- **F2 (§ 8):** no change of the calculation, „**kein Hinweis** auf eine mögliche vorrangige Privattilgung“; §58V gets the
  sentence when a new set is to be recorded and the three levels of evidence. § 8 closed.
- **F3 (§ 9):** „Einzelfall, DE muss 0 %, Teilabzug und 100 % darstellen können“. The decision of 2026-11-07 (§58V
  question 4) is lifted: a set wholly outside letting from the end of letting, an open hint at the end of letting with a
  proposed ratio, day-accurate interest periods by §58L; self-use as an open question of the spec. Spec PR §58V first,
  then a code PR with a migration and its own go.
- **F4 (§ 10):** closed with the note „§ 10 für den vom Projektinhaber am 18.12.2026 beschriebenen Bestand erledigt. Keine
  Finanzierung eigener Herstellungsmaßnahmen angegeben. Bei veränderter Mittelverwendung erneut prüfen.“ The lock of #548
  stays.
- **Order:** „1. **Doku-PR** (Go hiermit) … 2. **Spec-PR §58V** … Go zum Start hiermit, Merge nach Entscheidung der Fragen
  und „Gut zum Merge“. 3. **Code-PR §58V** … Eigenes Go nach dem Spec-Merge. 4. **Code-PR §59H-Hinweistext**, klein, kein
  Pin-Wechsel; darf mit 3 zusammen. Go hiermit. 5. **Spec-PR Kaufpreisanteil bewegliche Wirtschaftsgüter** (1.2), nach
  dem Release-PR v0.1.0. Eigenes Go später.“ „Der Release-PR v0.1.0 läuft parallel und wartet nicht auf diese Reihe.“

### The licence policy of Dependency Review (VC-X-84 part 2)

Entscheidung des Projektinhabers, 2026-12-22, in the chat („Lizenz-PR: bauen“), on the basis of the action's README in
v5.0.1 (`deny-licenses` „deprecated for possible removal in the next major release“, works, excludes `allow-licenses`):

- `deny-licenses`, no allow-list. When a major update removes the option, the check fails visibly on the pin pull request;
  then the switch to `allow-licenses` with the licences then in the lockfile (backlog VC-X-116).
- Every SPDX spelling per licence, since the action compares literally: GPL-2.0, GPL-3.0, AGPL-3.0, LGPL-2.1 and LGPL-3.0
  each as bare, `-only` and `-or-later` identifier; also SSPL-1.0, EUPL-1.2, CC-BY-NC-4.0, CC-BY-SA-4.0.
- `LicenseRef-clearlydefined-OTHER` not denied; unknown licences show in the job summary.
- Exceptions per package only by `allow-dependencies-licenses` (purl), each with a backlog row. `license-check: true`;
  `fail-on-scopes: runtime, development` stays.
- Release: tag and GitHub release v0.1.0 are created by the project owner, who published them on 2026-12-22 as a
  pre-release with the tag on `cf94f9a` (the then current `main`; only documents and CI after the release commit
  `6674be34d38c66a82a21ed0a3a324451258697bf`); the rule „only the project owner tags“ stays unchanged everywhere (#568
  closed unmerged).

## 11. Decisions of 2026-12-27

Three decisions of the project owner of 2026-12-27, handed over in the chat, recorded verbatim.

### The spec pull requests B1–B7

The decisions on the open questions of the spec pull requests #633, #634, #636, #638, #639, #641 and #642, the merges and
the order of the code pull requests:

> Entscheidung des Projektinhabers, 2026-12-27, zu den Spec-PRs B1–B7
>
> == #633 (B1, update.sh, VC-X-135): alle sechs wie vorgeschlagen, eine Ergänzung ==
> 1. Schreibstopp am Proxy: Caddy antwortet auf alles außer GET/HEAD mit 503 und Retry-After, geschaltet über eine Datei ohne Neustart; Anmeldung und Sitzungserneuerung bleiben offen. Ergänzung: Läuft der Stack ohne Proxy, bricht das Skript vor dem Bau mit klarer Meldung ab; ein Update ohne Schreibstopp gibt es nicht.
> 2. Dauer: nach dem Bau bis nach den Prüfungen; bei Fehler bis zur Entscheidung über den Rückweg.
> 3. Bestehender 503-Text des Cockpits; nach Fehler fragt das Skript nach dem Rückweg.
> 4. Datei $UPDATE_LOG_DIR/geprueft; kein Git-Tag.
> 5. Gate in compose-smoke mit absichtlich kaputter Migration.
> 6. Gebaute Images bleiben, wenn die Sicherung scheitert.
>
> == #634 (B2, Monat im Verwendungszweck, VC-X-136): alle fünf wie vorgeschlagen ==
> 1. Heutige Schreibweisen plus MM.YY und MM/YY; Monatsname ohne Jahr und volles Datum bleiben ungelesen.
> 2. Zwei Monate: genau ein passender gilt; mehrere passende oder keiner: kein Vorschlag.
> 3. Regel 1 erreicht nur einen Mieter, zu dem die Buchung im Lauf passt oder dessen IBAN-Historie passt.
> 4. Spalte suggestion_hint mit Migration, olderOpenTerm im DTO. Go für die ui-guide-Zeile mit dem Text „Beim selben Mieter ist ein älterer Monat offen: {Monat}.“
> 5. Fenster des Laufs plus der Monat davor.
>
> == #636 (B3, Rücklastschrift, VC-X-137): alle fünf wie vorgeschlagen ==
> 1. Hinweis endet mit Freigabe der Zuordnung oder Kenntnisnahme („Zur Kenntnis genommen, Zuordnung bleibt“, auditiert), was zuerst kommt; Migration für die Kenntnisnahme.
> 2. Kandidat: gleicher Gesamtbetrag der Überweisung, gleiche IBAN auf beiden Seiten, Eingang höchstens 60 Tage vor der Rückbuchung, nur der jüngste.
> 3. Hinweis beim Lesen berechnet, nur die Kenntnisnahme gespeichert.
> 4. Rückbuchungen vor dem Code-PR bekommen den Hinweis auch.
> 5. Am Termin in der Monatsansicht mit „Zuordnung ansehen“ und „Rückbuchung ansehen“. Go für die ui-guide-Zeile mit dem Text „Miete zurückgebucht, Zuordnung prüfen“.
>
> == #638 (B4, CAPITALIZED ohne Verknüpfung, VC-X-138): alle fünf wie vorgeschlagen ==
> 1. Nur MAINTENANCE und WEG_SPENDING.
> 2. Eine unverknüpfte Ausgabe im Fenster hält das Ergebnis offen, auch wenn sie die Grenze nicht erreichen kann.
> 3. Neues Feld anschaffungsnaheExtension: true mit Migration.
> 4. DE_ANSCHAFFUNGSNAHE@1 an Ort und Stelle mit Änderungsnotiz und neuem Pin (vor dem Einfrierpunkt).
> 5. Keine bestehende Einordnung wird geändert; Betroffene erscheinen ab dem Code-PR in der Liste.
> Ablauf (obere Schranke, NOT_COMPUTABLE mit CAPITALIZED_NOT_LINKED, NOT_FINAL) wie beschrieben. Die Frage an die Kanzlei (Katalog G2) läuft parallel; ihre Antwort kann die Zweiteilung ändern, nicht den Umbau.
>
> == #639 (B5, Zinsen bei Miteigentum, VC-X-139): alle vier wie vorgeschlagen ==
> 1. Hinweis auch auf Objektebene.
> 2. Bei allen Eigentümern.
> 3. Endet nur, wenn jeder Eigentümer Darlehensnehmer ist; eine Bestätigung erst nach Antwort der Kanzlei (Katalog G1) mit eigener Spec.
> 4. Keine Sonderregel für Ehegatten.
>
> == #641 (B6, offener Entwurf, VC-X-140): 1–5 wie vorgeschlagen, Frage 6 Go ==
> 1. Entwurf: geänderte Eingabe, offene Rückfrage mit Entwurf, laufende Anfrage.
> 2. Texte „Entwurf verwerfen?“, „Auf dieser Seite sind Eingaben nicht gespeichert. Sie gehen verloren, wenn Sie die Seite verlassen.“, „Weiter bearbeiten“, „Verwerfen“.
> 3. Zurück: Adresse zurücksetzen und fragen.
> 4. Dasselbe Konto: E-Mail im Token; fehlende oder abweichende E-Mail gilt als anderes Konto (sichere Richtung).
> 5. Feldliste an LoanCreate.tsx im selben Code-PR; andere Formulare, wenn sie ohnehin angefasst werden.
> 6. Go für den Ersatzsatz in ui-guide §7.2 wie in §47.3 Frage 6 vorgeschlagen und für die Zeile mit den Texten aus Frage 2 in §7.4.
>
> == #642 (B7, eine Verdrahtung, VC-X-141): alle sechs wie vorgeschlagen ==
> 1. createCommands(inputs): AppCommands; main.ts ruft createApp selbst.
> 2. Nur die Einstellungen, die die Befehle lesen.
> 3. Zwischenspeicher der Anmeldeprüfung bleibt in main.ts.
> 4. Die vier Texttests zur Startreihenfolge bleiben.
> 5. Jedes Paar mit gleicher Signatur in einer Gruppe, im Code-PR einzeln aufgelistet.
> 6. Erster PR: ganze Verdrahtung plus Tests des Mietbereichs; danach ein PR je Bereich.
>
> == Merges und Start-Gos ==
> Alle sieben Spec-PRs mergen nach Einarbeitung und „Gut zum Merge“.
> Start-Go für die Code-PRs in dieser Reihenfolge, jeweils nach Merge der Spec: B1 (#633), B2 (#634), B3 (#636), B4 (#638), B5 (#639), B6 (#641, nach #640), B7 erster PR (#642). Die Folge-PRs je Bereich zu B7 brauchen kein eigenes Go, solange sie nur Tests umstellen.
> Steuern-Code-PR 3 nach B4.

### Steuern code PR 3 and the items that wait

> Entscheidung des Projektinhabers, 2026-12-27
>
> 1. Steuern-Code-PR 3 (VC-X-131; 15-%-Prüfung, §6.11-Texte, Menüpunkt, deutsche Wörter für die Änderungsarten): Start-Go hiermit, wirksam mit dem Merge des B4-Code-PRs (VC-X-138). Kein weiteres Go nötig.
> 2. VC-X-45 (AfA-Stufen 2 und 3), VC-X-38 Teil 2, VC-X-139-Bestätigung: warten auf die Antworten der Kanzlei zum Katalog vom 26.12.2026. Keine Vorarbeit.
> 3. VC-X-71 (Wartezeit bei Übertragung an MRE): Der Praxistest ist meine Aufgabe; ich mache ihn am Go-live-Tag mit den zwei Geräten zusammen mit der Prüfung nach §93A Regel 10.
> 4. VC-X-87 Frage 1, VC-X-96, VC-X-142, VC-X-143: nach dem Go-live, keine Entscheidung jetzt. Zu VC-X-143 gilt vorab: Die §59B-Grenze (Treffpunkt von Steuer und AfA nur in infrastructure/) bleibt, bis ich sie ausdrücklich aufhebe.

### The tax research of 2026-12-27 (G1–G7)

Handed over together with the document it decides on (SHA-256 `e2fa3171…a32e95`) and the question catalog of
2026-12-26. The record, the document unchanged with its checksum file, the comparison with DE per question and the
decision verbatim: `docs/germany/steuerrecherche-2026-12-27-abgleich.md`; the question catalog:
`docs/germany/beratungsfragen-2026-12-26.md`.

> Entscheidung des Projektinhabers, 2026-12-27 (Ergänzung): Fachbestätigung zur Steuerrecherche vom 27.12.2026
>
> Der Steuerberater hat alle Bewertungen G1–G7 mündlich zum Dokument mit Prüfsumme e2fa31714053ad99d70818928c628d191f049561ad5d6ca36e8adcecb6a32e95 bestätigt, laut Projektinhaber am 27.12.2026, ohne Abweichung.
>
> == Ablage (Doku-PR, ergänzt) ==
> - steuerrecherche-2026-12-27.md: Status „vom Steuerberater geprüft und freigegeben, mündlich zum Dokument mit Prüfsumme e2fa3171…a32e95, laut Projektinhaber am 27.12.2026“.
> - beratungsfragen.md: je Abschnitt „Antwort (Steuerrecherche 27.12.2026; mündlich bestätigt durch den Steuerberater zum Dokument mit Prüfsumme e2fa3171…a32e95, laut Projektinhaber am 27.12.2026)“. §§ 2 und 12 geschlossen; § 3 geschlossen bis auf die Angabe Buchungstag/Valuta (Punkt 4); §§ 6 und 7 geschlossen mit Umsetzung VC-X-24 (Punkt 7); neue Abschnitte 13 (G1), 14 (G2), 15 (G5) mit Antwort und Umsetzungsverweis.
> - verification-checklist.md: betroffene Zeilen mit „Fachperson, 27.12.2026 (mündlich zum Dokument mit Prüfsumme e2fa3171…a32e95)“.
> - owner-decisions: neuer Abschnitt mit dieser Entscheidung.
>
> == Specs mit Go, in dieser Reihenfolge ==
> 5. G1, Spec §58D (neu, ersetzt Entscheidung 3 vom 01.11.2026): Zinsen eines Darlehens gehen an seine Darlehensnehmer, soweit sie Eigentümer des Objekts sind, untereinander nach ihren Eigentumsanteilen am Buchungstag; Eigentümer ohne Darlehensnehmerstellung erhalten nichts; ein Darlehensnehmer ohne Eigentum ergibt einen offenen Punkt am Objekt. Sind alle Eigentümer Darlehensnehmer, ändert sich nichts. §58V Frage 6 (Empfänger nach Vermietungsende) folgt derselben Zurechnung, Entscheidung vom 22.12.2026 aufgehoben. Der Hinweis aus B5 (VC-X-139) entfällt mit dieser Umsetzung; der B5-Code-PR entfällt, wenn die neue Spec vorher fertig ist, sonst wird er klein gehalten. Offene Fragen in der Spec: in place oder neue Version mit Stichtag; wie betroffene frühere Jahre je Person ausgewiesen werden (Kenntnisnahme-Fingerprint ändert sich); Verhalten bei ACKNOWLEDGED Jahren.
> 6. G7, Spec VC-X-24: Historie von E-Mail und Telefon zwei Jahre ab Änderung, auf Antrag sofort; Namen und Registernummer zehn Jahre; Sperren je Partei und Jahr statt je Realm, vom Projektinhaber gesetzt; Buchungsbelege acht Jahre als Satz in betrieb.md; Marker-Ersetzung gilt als Löschung und wird so dokumentiert. Vor dem Go-live.
> 7. G4, Spec §59J: Nebenkosten je Kostenart „gemeinsam“ oder „direkt zugeordnet“; nur gemeinsame nach der Quote auf den beweglichen Anteil; PURCHASE_PART_TO_VERIFY je Erwerb durch Bestätigung des Nutzers erledigt. Nach 5 und 6.
>
> == Code-Gos ==
> Die Code-PRs zu 5, 6 und 7 brauchen je ein Start-Go nach Merge der Spec. Punkte 1 bis 4 aus der Entscheidung von heute Vormittag bleiben wie entschieden; B4 nach Einarbeitung von Punkt 1.

Added in the chat: „Die Specs zu G1 und G7 lese ich vor dem Merge selbst, weil beide Entscheidungen von mir aufheben. Und
die AfA-Stufen 2 und 3 bleiben gesperrt; die Fragen dafür (VC-X-35) waren nicht Teil dieser Runde.“ The sections 13, 14
and 15 of `beratungsfragen.md` existed since 2026-12-26 in a different order (13 is G5, 14 is G2, 15 is G1); their
numbers stay, since specs, backlog and issues refer to them.

## 12. Decisions of 2026-12-28

### The tax research of 2026-12-28 (H1–H8, AfA)

Handed over in the chat together with the document as a zip with its checksum file and the question catalog of
2026-12-28. The Kanzlei confirmed the original version (SHA-256 `946b0d5e…fb28`, not in the repository) orally; the
filed version carries a confirmation note (SHA-256 `e3328542…1757`). The record, the document unchanged with its
checksum file, the comparison with DE per question, the result of the rounding check (point 3: DE deviates) and the
decision verbatim: `docs/germany/steuerrecherche-2026-12-28-abgleich.md`; the question catalog, filed unchanged on the
owner's instruction of the same day: `docs/germany/beratungsfragen-afa-2026-12-28.md`.

> **Entscheidung des Projektinhabers, 2026-12-28, zur Steuerrecherche AfA vom 28.12.2026 (H1–H8)**
>
> Status: Die Kanzlei hat die Ausgangsfassung (SHA-256 946b0d5e6a2dca612e94534f4c3320353b1e5a8e92c406165f606d6cf425fb28) am 28.12.2026 mündlich geprüft und für richtig befunden, laut Projektinhaber, einschließlich der Einzelfallvorbehalte. Abgelegt wird die Fassung mit Prüfvermerk (SHA-256 e3328542bfcc6a79cf22c163212aca78f75422a33f1f31bf16912dee81031757, 41.237 Bytes).
>
> == Ablage (Doku-PR, vor dem Go-live erlaubt) ==
> - docs/germany/steuerrecherche-2026-12-28.md unverändert; Kopf mit beiden Prüfsummen und dem Satz, dass die Ausgangsfassung nicht im Repository liegt (nachgereicht, wenn vorhanden).
> - docs/germany/steuerrecherche-2026-12-28-abgleich.md nach dem Muster vom 27.12.
> - beratungsfragen.md: § 4 (H1–H5), § 5 (H6), neue §§ 16 (H7) und 17 (H8), je „Antwort (Steuerrecherche 28.12.2026; mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 28.12.2026)“.
> - verification-checklist.md: betroffene Zeilen „Fachperson, 28.12.2026 (mündlich zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28; abgelegt mit Prüfvermerk als e3328542…1757)“. „Einzelfall“-Zeilen bleiben und nennen die verlangten Angaben.
> - owner-decisions: dieser Abschnitt.
>
> == Jetzt wirksam ==
> 1. H1c, Form für Stufe 3: Die Bestätigung je Eintrag braucht für einen produktiven Eintrag eine schriftliche Erklärung der Kanzlei (E-Mail genügt), nicht die mündliche Form. freigabe-afa-erfassung.md, Zeile „Bestätigung §59G Fragen 2 und 11“, entsprechend; die Vorlage aus H1c wird der Freigabetext von §59I. Die mündliche Form zum Dokument mit Prüfsumme bleibt für Recherchedokumente.
> 2. H1a, vierte Aussage: Die Freigabe eines §59I-Eintrags bestätigt neben S, R_i und L ausdrücklich die Prognose für das Wechseljahr (Restnutzungsdauer ab Stichtag unter Einschluss der Änderungen bis zum Wechseljahr). Spec-Ergänzung §59I, kleiner PR, kein Rechenwechsel.
> 3. H1a, Rundung: prüfen, ob DE den Jahresbetrag als round(R × 12 ÷ Monate) bildet und den Rest im letzten Jahr ausgleicht (23 × 12.382,98 + 6.191,46 = 291.000,00). Rundet DE je Monat (1.031,91 × 12 = 12.382,92), ist das eine Abweichung: Spec-Satz und Korrektur in place mit ausdrücklichem Pin-Wechsel, vor Stufe 1. Ergebnis mir melden.
> 4. H1b, Eintragsblatt: Spec für ein lesendes Blatt je §59I-Eintrag mit den Angaben aus H1b (Objekt, Eigentümer, Erwerb, Basis; je Vorjahr erklärte und anerkannte AfA mit Belegverweis; erstes offenes Jahr mit Grund; Gutachten mit Stichtag, Ersteller, Qualifikation, Methode; S, R, L, Monatszahl, Jahres- und Schlussbetrag, Rundung, Versionsstand, Prüfsumme des Blatts). Voraussetzung von Stufe 3; Eintrag in freigabe-afa-erfassung.md. Spec nach dem Go-live, Go hiermit.
> 5. H1d: DECLARED_AFA_DIFFERS bleibt Sperre. Keine Änderung.
> 6. H2: SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY bleibt offen; die Annahme „unverändertes Ende ohne Neuschätzung“ ist nicht bestätigt. Dokumentationssatz in §59G: Neuschätzung ist Einzelfall der Kanzlei; DE rechnet weiter wie heute und hält die Jahre offen. Backlog-Zeile für eine Eingabe nach H2d (Grund, Identität des Wirtschaftsguts, Entstehungsjahr, Stichtag, Methode, neuer Endmonat oder Satz, Restwert, Beleg), erst bei echtem Fall.
> 7. H3: ADDITION_AFTER_EXHAUSTION bleibt; LATER_ITEM_TO_VERIFY entfällt nach dokumentierter Einordnung durch den Nutzer (kein Automatismus nach Wertanteil). ui-guide-Go für die Prüffragen aus H3d als Hinweistext der Einordnungshilfe bei Küchenposten: „Welche Funktion war defekt? Welche neue Nutzung ist jetzt möglich? Welche tragenden Teile der Küche bleiben erhalten? Ist ein Gerät unabhängig von der Küche nutzbar? Bei bereits abgelaufener AfA die weitere Nutzungsdauer prüfen lassen.“ Dazu der Satz: „Der gleichwertige Ersatz eines fest eingebauten defekten Geräts ist Erhaltungsaufwand, unabhängig von der 800-€-Grenze.“ Kein Rechenwechsel.
> 8. H4: STRADDLES_START bleibt, keine Voreinstellung für den Teil vor dem Übergang. ui-guide-Go für den Hinweistext aus H4c: „Leistungsanteile vor und ab Übergang getrennt erfassen. Vorherige Arbeiten gesondert einordnen. Zeitliche Zuordnung allein entscheidet weder über Sofortabzug noch über Aktivierung.“ Spec nach dem Go-live (Go hiermit): Teilung am Fristbeginn, der Teil ab Übergang geht in die 15-%-Prüfung (H4b), der Teil davor bleibt offen, bis der Nutzer ihn einordnet (Anschaffungskosten des Gebäudes, zusätzlicher Kaufpreis, Herstellungskosten, vorab entstandene Werbungskosten), ohne Vorgabe; Aufmaß mit Zeit- und Preisbezug als Beleg.
> 9. H5: Grenzen (< 50 / < 40 Jahre) und Rechenweg für 2006–2022 bestätigt. DE_AFA_BUILDING_LINEAR@1: kürzere Nutzungsdauer als bestätigt markieren, HISTORICAL_RULE_TO_VERIFY entfällt dafür; eigener Code-PR mit ausdrücklichem Pin-Wechsel (vorher/nachher im Kommentar), vor Stufe 1, nach dem Go-live. Der Nachweis je Fall und die tatsächliche AfA-Historie bleiben Sache der Freigabe je Eintrag (H1); der Kontrollfall aus H5c (nur 2 % abgezogen) läuft über DECLARED_AFA_DIFFERS.
> 10. H6: Spec nach dem Go-live (Go hiermit): Mindert ein Eigentümer seinen Anteil während einer §-82b-Verteilung, zieht er den veräußerten Bruchteil seines offenen Rests (einschließlich des laufenden Jahres) im Veräußerungsjahr ab, der übrige Rest läuft weiter (Beispiel: 8.000 € in 2027, dann 2.000 €); der Käufer erhält nichts; keine Monatskürzung. Das Jahr trägt einen offenen Hinweis bis zur Kenntnisnahme mit Bestätigung der Kanzlei, weil die Auslegung nicht höchstrichterlich belegt ist. Bis zum Code bleibt DE's Verhalten; § 5 bleibt offen.
> 11. H7: keine Änderung. Die Verhältnisrechnung gilt als allgemein bestätigt; LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY wird weiter je Satz durch Bestätigung informativ, wie heute. Satz in §58V: bei Verkauf, Umschuldung, neuer Auszahlung oder Nutzungswechsel neuer Satz ab dem Tag der Änderung.
> 12. H8: Der Bestandsabgleich (vier Prüfungen je Objekt und Erwerb aus H8a) ist Aufgabe des Projektinhabers mit der Kanzlei, ohne DE. Backlog-Zeile P2 (nach dem Go-live, nur bei Bedarf aus dem Abgleich): externer AfA-Betrag je Objekt, Eigentümer, Erwerbsanteil, Wirtschaftsgut und Jahr mit Beleg und Freigabe, kein Doppelansatz; OWNER_WITHOUT_ACQUISITION unterscheidet fehlenden Erwerb von bekannter externer Reihe.
>
> == Freigabestufen ==
> Stufe 2 unverändert (wartet auf Stufe-1-Jahr und echte Jahresabrechnung). Stufe 3: zusätzliche Voraussetzungen Punkt 1, 2 und 4. Stufe 1: Punkt 3 und 9 vor der ersten Einschaltung. Kein Pin wandert durch dieses Dokument; die Pins wandern mit den PRs zu 3 und 9.
>
> == Reihenfolge nach dem Go-live ==
> Doku-PR jetzt; dann 3 (Prüfung, ggf. Korrektur), 2, 9, 4, 8, 10, 7/8-Texte mit dem jeweiligen PR; 6, 11, 12 als Zeilen. Start-Gos für die Code-PRs zu 3, 9 und 10 hiermit nach Merge der jeweiligen Spec; 4 und 8 bekommen ihr Code-Go nach der Spec.

Where each point went: point 1 to `freigabe-afa-erfassung.md` ("How a stage is released" 3 and the stage-3 row
„Bestätigung §59G Fragen 2 und 11“, with the H1c template as the release text of §59I); points 2 and 4 as stage-3 rows
there and backlog VC-X-154 and VC-X-155; point 3, the rounding check, reported to the owner on 2026-12-28 (a
deviation; spec VC-X-150); point 6 to `api/depreciation.md` §59G "Note of 2026-12-28" and backlog VC-X-152; point 7 to
backlog VC-X-158; point 8 to backlog VC-X-156; point 9 to VC-X-151 (spec); point 10 to backlog VC-X-157; point 11 to
`api/financing.md` §58V "Note of 2026-12-28"; point 12 to backlog VC-X-153 and `beratungsfragen.md` §17. The owner's
instruction of the morning that only this documentation pull request merges before the go-live („Bis zum Go-live nur
dieser Doku-PR.“) was lifted the same day, and the evening decision changes the order (points 1 and 3, see
[below](#the-order-of-the-work-the-go-live-date-and-the-freeze-evening-of-2026-12-28)).

### The order of the work, the go-live date and the freeze (evening of 2026-12-28)

During the day the owner first lifted the restriction „Bis zum Go-live nur dieser Doku-PR“ in the chat: „Ich habe mich unentschieden, wir können vor dem Go Live schon weiter arbeiten!“; on Dependabot #675 and #676 (asked whether the date 2027-01-01 still held): „Nein auch hier können wir jeder Zeit weiter machen“ (both merged the same day). In the evening he recorded the decision below. It supersedes the go-live date of the decision of the morning (point 4 of the go-live decision, `freigabe-afa-erfassung.md`) and the timing words „nach dem Go-live“ of the H1–H8 decision above (its point 1); the H1–H8 decision itself is quoted unchanged above.

> **Entscheidung des Projektinhabers, 2026-12-28, abends: Go-live-Termin aufgehoben, Arbeit ohne Einschränkung**
>
> 1. Der Go-live am 03.01.2027 entfällt; ein neues Datum nenne ich später. Die Regel „bis zum Starttag nur Tests, Dokumente, Dependabot“ ist aufgehoben. Alle Entscheidungen mit „nach dem Go-live“ gelten ab sofort, in der jeweils genannten Reihenfolge.
> 2. §58F-Freeze: Er gilt erst mit dem Protokolleintrag des Projektinhabers am Starttag, nicht seit #680. Kleiner Doku-PR: den Satz in freigabe-afa-erfassung.md und betrieb.md §9.6.4 entsprechend; die Hashes in der Vorlage werden am Starttag auf den dann gültigen Stand gesetzt. Bis dahin bleiben Regeländerungen in place mit ausdrücklichem Pin-Wechsel zulässig.
> 3. Reihenfolge der freigegebenen Arbeit:
>    a) Doku-PRs: Steuerrecherche 28.12. (Ablage, Abgleich, beratungsfragen, Prüfliste), Punkt 2 oben.
>    b) AfA aus der Entscheidung von heute: Punkt 3 (Rundungsprüfung, ggf. Korrektur mit Pin), Punkt 2 (vierte Aussage §59I), Punkt 9 (DE_AFA_BUILDING_LINEAR@1, Pin), Punkt 4 (Eintragsblatt, Spec), Punkt 8 (§59F Teilung am Fristbeginn, Spec), Punkt 10 (§82b Teilverkauf, Spec).
>    c) VC-X-31 Code-PR (§26.2A) nach Merge von #682.
>    d) Refactorings: #623 Schritt 2, #625 Schritt 2, #627, #629.
>    e) Dependabot #675/#676 ab 01.01.2027 (4-Tage-Regel bleibt).
> 4. Weiter vorbehalten: #624 (VC-X-142), Rest von #626 (VC-X-143, §59B-Grenze), AfA-Stufen, DEPRECIATION_RECORDING_ENABLED.
> 5. Hourly check: Stand aktualisieren; #281 nicht anfassen.

Point 2 is carried out in `freigabe-afa-erfassung.md` ("Go-live der ersten produktiven Installation") and `betrieb.md` §9.6.4. Point 3 b fixes the order of the AfA specs VC-X-150 (point 3), VC-X-154 (point 2), VC-X-151 (point 9), VC-X-155 (point 4), VC-X-156 (point 8) and VC-X-157 (point 10). Dependabot #675 and #676 (point 3 e) were already merged earlier that day on the chat line quoted above.

### The spec pull requests #683 and #684 (VC-X-150, VC-X-151)

> **Entscheidung des Projektinhabers, 2026-12-28**
>
> == #684 (VC-X-151, H5-Vermerk in DE_AFA_BUILDING_LINEAR@1) ==
> 1. Pin-Wechsel ja, wie entschieden; die Bestätigung gehört in die Regelversion, die bei Stufe 1 einfriert.
> 2. Vermerk am Ende der Quellenangabe, wie am 18.12.; kein neuer Parameter, @2-Pin bleibt.
> 3. Gekürzte Prüfsumme (946b0d5e…fb28), wie die Vermerke davor; der volle Wert steht im abgelegten Dokument und im Abgleich.
>
> == #683 (VC-X-150, Jahresbetrag der Restwertverteilung) ==
> 1. Wechseljahr mit k < 12 Monaten: wie vorgeschlagen, round(R_i × k ÷ N).
> 2. Anteil nach S gemindert: wie vorgeschlagen, Regel 5 mit gewichteten Monaten, Rest im letzten gehaltenen Jahr.
> 3. Je Eigentümeranteil runden, Komponente als Summe: wie vorgeschlagen.
> 4. Abweichung: den alten Wert CUMULATIVE_HALF_UP aus dem Typ entfernen; Tests mit alten Zahlen werden umgeschrieben. Vor dem Einfrieren soll der Regeltyp nur Werte tragen, die produktiv gelten.
> 5. Abweichung: die feste Jahresregel gilt auch für die nachträglichen Kosten über die Restnutzungsdauer (§59G Frage 8), weil sie zum selben L laufen. Das entspricht der Rechnung der Kanzlei zu H2 (33.000 € → 1.692,31 € je volles Jahr, Gesamtbetrag 14.075,29 €, Rest 7.037,57 € in 2049). Die anderen kumulativen Rundungen (Bandjahre) bleiben.
> Start-Go für den Code-PR mit dem Merge der Spec; Pins von @1 und @2 ausdrücklich, vorher und nachher im Kommentar, Beispiel des Projektinhabers als Test zum Cent.

Recorded in `api/depreciation.md` §59I (VC-X-150) and §59A (VC-X-151).

### The spec pull request #682 (VC-X-31, §26.2A)

> **Entscheidung des Projektinhabers, 2026-12-28, #682 (VC-X-31, §26.2A)**
>
> 1. null auf einer Zeile überschreibt die Vorgabe: wie vorgeschlagen.
> 2. Mehrere Erwerbe je Änderung: wie vorgeschlagen, geprüft und gesperrt in id-Reihenfolge.
> 3. Cockpit: wie vorgeschlagen, Backend und Vertrag zuerst; „Verkäufer behält einen Teil“ im Bereich „Erwerbe“ als eigener Spec-PR mit ui-guide-Text für mein Go.
> 4. Wann: wie vorgeschlagen, Spec jetzt, Code nach dem Go-live. Start-Go für den Code-PR hiermit, ab 04.01.2027, nach Merge der Spec.
> Die Punkte 5 bis 7 nach Vollmacht sind in Ordnung.
>
> #281: Nein, nichts ergänzen. Die vier Lücken aus #680 habe ich am 28.12. selbst geschlossen (Kästchen 1–4, Punkt 5 mit Bedingungen und Freeze, Punkt 6 mit update.sh, Prüfungen und Darlehensvergleich, Stand-Absatz und Kommentar). Falls die stündliche Prüfung den alten Stand hält: Issue neu lesen.

The time of day in the #281 paragraph was removed on the owner's decision (Entscheidung des Projektinhabers, 2026-12-28: „es bleibt „am 28.12.2026““); the quote is otherwise unchanged.

The same day the owner corrected point 4 in the chat: „Bei 4 hab ich mich vertan, dass geht auch jetzt schon“: the code pull request of VC-X-31 may be built now; its start go holds from the merge of the spec. Recorded in `api/ownership.md` §26.2A.
