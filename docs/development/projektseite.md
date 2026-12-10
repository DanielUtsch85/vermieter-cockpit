# Projektseite: Inhalt, Prüfung und Veröffentlichung über GitHub Pages (VC-X-85)

**Stand:** vorbereitet, nicht veröffentlicht. Die Seite liegt in `site/`, der Workflow `.github/workflows/pages.yml`
prüft sie bei jedem Pull Request und veröffentlicht sie erst, wenn der Projektinhaber es einschaltet (Abschnitt 3).
Ziel-Adresse: **https://danielutsch85.github.io/vermieter-cockpit/**

## 1. Was die Seite ist

Eine statische Vorstellung des Projekts auf Deutsch: was es kann, die Grundsätze, der ehrliche Stand, für wen es passt,
wie man es selbst betreibt und wie man mitmacht. Sie bietet **keinen Dienst** an und verarbeitet keine Daten von
Vermietern oder Mietern.

| Datei | Inhalt |
|---|---|
| `site/index.html` | die Startseite |
| `site/styles.css` | Gestaltung, Schriften per `@font-face` aus `site/fonts/` |
| `site/impressum.html`, `site/datenschutz.html` | **Vorlagen** mit Platzhaltern `[BITTE AUSFÜLLEN: …]` |
| `site/fonts/` | Inter, Space Grotesk, IBM Plex Mono (Teilmenge Latin, aus Fontsource), je mit ihrer Lizenz (SIL Open Font License 1.1) |
| `site/favicon.svg`, `site/.nojekyll` | Symbol; `.nojekyll` schaltet die Jekyll-Verarbeitung von GitHub Pages ab |

**Datenschutz als Bauregel:** Die Seite setzt keine Cookies, hat kein Tracking und lädt nichts von fremden Servern, auch
keine Schriften (eingebundene Google Fonts würden die IP-Adresse jedes Besuchers an Google übermitteln). Die Prüfung in
Abschnitt 2 hält das ein.

## 2. Die Prüfung (`.github/scripts/site-check.py`)

Läuft im Job `check` bei jedem Pull Request und jedem Push auf `main`, nur mit der Python-Standardbibliothek:

1. **Zahlen:** Jedes Element mit `data-fact` zeigt den Wert, den das Repository heute hat:
   `routes` (Zeile `Routes: N.` in `docs/development/api-inventory.md`), `migrations` (Einträge in
   `migrations/index.ts`), `test-files` (getrackte `*.test.ts(x)` und `*.spec.ts(x)`), `acceptance-tests`
   (`*acceptance.e2e.test.ts`). Ein Pull Request, der eine Route, eine Migration oder eine Testdatei hinzufügt, scheitert
   hier, bis die Seite nachgezogen ist: `python3 .github/scripts/site-check.py --write` schreibt die Werte.
2. **Keine fremden Ressourcen:** kein `<script>`, `<link>`, `<img>`, `<iframe>` oder CSS-`url()`/`@import`, das von
   einem anderen Server lädt. Links, denen ein Besucher folgt (`<a href>`), sind erlaubt.
3. **Lokale Links:** jede relative Datei und jeder `#anker` existiert.
4. **Nur bei `--release`** (Job `build`): kein Platzhalter `[BITTE AUSFÜLLEN` mehr übrig.

## 3. Veröffentlichen: Schritte für den Projektinhaber

Einmalig, in dieser Reihenfolge:

1. **Impressum und Datenschutz ausfüllen.** In `site/impressum.html` und `site/datenschutz.html` jeden Platzhalter
   `[BITTE AUSFÜLLEN: …]` durch echte Angaben ersetzen (Name, ladungsfähige Anschrift, E-Mail) und die Texte rechtlich
   prüfen lassen, besonders den Abschnitt zu GitHub als Hosting-Anbieter und zur Übermittlung in die USA. Die Vorlagen
   sind keine Rechtsberatung. Lokal prüfen: `python3 .github/scripts/site-check.py --release` meldet `0 problem(s)`.
   Per Pull Request auf `main` bringen.
2. **GitHub Pages einschalten:** Repository → **Settings → Pages → Build and deployment → Source: „GitHub Actions“**.
   (Nicht „Deploy from a branch“: Das würde andere Ordner, etwa `docs/` mit der Spezifikation, veröffentlichen können.)
3. **Umgebung prüfen:** Settings → **Environments → github-pages** (legt GitHub beim Einschalten an) → unter
   „Deployment branches and tags“ nur **`main`** zulassen.
4. **Veröffentlichung freischalten:** Settings → **Secrets and variables → Actions → Variables → New repository
   variable**: Name `SITE_PUBLISH`, Wert `true`. Ohne diese Variable prüft der Workflow nur und veröffentlicht nichts.
5. **Erster Lauf:** Actions → **Project site → Run workflow** (Branch `main`). Die Jobs `check`, `build` und `deploy`
   laufen; `deploy` nennt am Ende die Adresse.
6. **Prüfen:** https://danielutsch85.github.io/vermieter-cockpit/ öffnen; Impressum und Datenschutz sind aus der
   Fußzeile erreichbar; in den Entwicklerwerkzeugen des Browsers (Netzwerk) geht keine Anfrage an einen anderen Server.
7. **Eintragen:** in `docs/development/ci-checks.md` die Zeilen der Projektseite mit Datum und Lauf abhaken, Backlog
   VC-X-85 auf `done` setzen.

Danach veröffentlicht jeder Push auf `main` die Seite neu.

**Abschalten:** Variable `SITE_PUBLISH` löschen oder auf `false` setzen (es wird nichts mehr veröffentlicht), oder unter
Settings → Pages „Unpublish site“ (die Seite verschwindet).

**Eigene Domain (optional, später):** Settings → Pages → Custom domain, beim DNS-Anbieter einen `CNAME`-Eintrag auf
`danielutsch85.github.io`, „Enforce HTTPS“ einschalten. Impressum und Datenschutz bleiben dieselben.

## 4. Die Seite aktuell halten

Der Ablauf steht im Skill `.claude/skills/update-project-site/SKILL.md`: Bei jeder Änderung, die den Stand, die
Funktionen oder die Zahlen des Projekts bewegt, wird die Seite im selben Pull Request nachgezogen. Für die Zahlen
erzwingt das die Prüfung aus Abschnitt 2; für Texte (Stand, Funktionen, „Passt eher nicht“) prüft es der Skill gegen
`docs/STATUS.md` und den Code.
