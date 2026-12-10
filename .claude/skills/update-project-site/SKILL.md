---
name: update-project-site
description: Keep the public project site in site/ (GitHub Pages, VC-X-85) true after every change that moves the project's status, features, limits or numbers - the facts the CI checks, the texts it cannot check, the privacy rules of the site, and what never to fill in. Use at the end of every feature, phase, UI area, go-live or release step, and whenever site/ or .github/scripts/site-check.py is touched.
---

# Update the project site

The site in `site/` tells the public what Vermieter Cockpit DE can do and how far it is. A claim there that the code
does not back is worse than no site. Its guide is `docs/development/projektseite.md`; this skill is the procedure for
keeping it true. It runs at the end of a change, together with the documents of that change.

## 1. When the site must change

| The change … | update on the site |
|---|---|
| adds or removes a route, a migration, a test file or an acceptance test | the numbers: `python3 .github/scripts/site-check.py --write` (CI fails until they match) |
| makes a feature usable, in the API or the cockpit UI | "Was es kann" (the card of its area) and "Ehrlicher Stand" → "Umgesetzt" |
| closes something listed under "Noch offen" (a UI area, the go-live, the tax advisor's written confirmation, the AfA release) | move it to "Umgesetzt", or reword it to what is still open |
| changes a limit named in "Für wen es passt" (e.g. a Nebenkostenabrechnung or ELSTER export now exists) | that list |
| changes how to install or run it | "Selbst hosten" (the commands must run as written) |
| happens in a new month | the date in `data-fact-date` ("Ehrlicher Stand, <Monat Jahr>") when any status text changed |

A change that moves none of these leaves the site alone.

## 2. Truth rules

- Every statement is backed by the code or `docs/STATUS.md` **today**, on the branch being merged. Planned, specified or
  "in review" is not "Umgesetzt". When in doubt, leave it under "Noch offen".
- No invented numbers, users, quotes, logos or screenshots. Numbers are only those `site-check.py` computes.
- The limits stay visible: "Noch nicht im Produktivbetrieb" until the documented go-live; "Keine Steuer- oder
  Rechtsberatung" always; the AfA note until a release stage is recorded in `docs/development/freigabe-afa-erfassung.md`.
- German, plain, as the existing text; terms as in `docs/glossary.md`.

## 3. Privacy and security rules of the site

- Nothing is loaded from another server: no CDN, no Google Fonts, no analytics, no embedded video or map. Fonts and
  images live in `site/`. `site-check.py` refuses external `<script>`, `<link>`, `<img>`, `<iframe>`, CSS `url()` and
  `@import`; a link a visitor clicks (`<a href>`) is fine.
- No cookies, no forms, no JavaScript unless a feature truly needs it; then inline-free (`site/*.js`) and named in the
  pull request. A new font comes with its licence file in `site/fonts/`.
- **Impressum and Datenschutz are filled only by the project owner** with real details. Never invent a name, address or
  e-mail, never replace a `[BITTE AUSFÜLLEN: …]` placeholder with a guess. A change that adds a third-party service to
  the site needs the owner's decision and an update of `site/datenschutz.html` in the same pull request.
- Publishing is the owner's switch (`SITE_PUBLISH`, `docs/development/projektseite.md` section 3). An agent never sets
  it, never changes the Pages settings, and never weakens the release check.

## 4. Steps

1. Read the change's documents (`docs/STATUS.md`, the backlog row, "As implemented") and the current `site/index.html`.
2. Edit only the sections section 1 names; keep the structure, classes and `data-fact` elements.
3. `python3 .github/scripts/site-check.py --write`, then `python3 .github/scripts/site-check.py` (must report
   `0 problem(s)`).
4. Look at the page at phone width as well (narrow the browser or open `site/index.html` locally): nothing cut off,
   buttons at least 44 px high.
5. In the pull request, under "Changes", one line: what the site now says differently, or "site: numbers only".
6. Commit only if the person you work for wants you to; the message form is e.g.
   `docs(site): Stand nach <Änderung>` when the site changes alone.

## 5. Changing the site's machinery

A change to `.github/workflows/pages.yml` or `.github/scripts/site-check.py` is a CI change:
follow `.claude/skills/add-ci-check/SKILL.md` as well (pins, permissions, catalog `docs/development/ci-checks.md`).
