---
name: investor-pitch
description: Build, update and version the German investor pitch (PDF) of Vermieter Cockpit DE from the repository's current state. Use when the pitch is to be created, refreshed or checked, or after a change that moves the project's status, features or decisions. Proposal (not yet decided by the project owner).
---

# Investor pitch

**Status: proposal of a contributor (Marius Kalder, 2026-12-11), not a decision of the project owner.** Whether the
project pitches to investors at all, and what the pitch says about the business model, the team and the ask, is the
owner's call. Until he has approved a version, every page carries "Entwurf – nicht vom Projektinhaber freigegeben".

The skill builds a 10-page PDF (landscape, German) from three sources and versions it:

| Source | Maintained by | Content |
|---|---|---|
| facts | **only the script** `scripts/collect_facts.py` | measured from the repository: phases, routes, migrations, test files, acceptance tests, lines of code, backlog, release tag, commit |
| `pitch-content.yaml` | **this skill** (an agent following it) | the narrative: elevator pitch, problem, solution, state, differences, roadmap, risks, business-model options |
| `pitch-inputs.yaml` | **people only** (the project owner) | approval, contact, team, business model, ask; market figures with their sources; competitors |

Layout: `templates/pitch.html.j2`. Fonts: the project site's self-hosted fonts in `site/fonts/` (SIL Open Font License).

## Where things live

- **Templates** (this folder) are in the repository. They hold no investor data: `pitch-inputs.yaml` here has empty
  approval, team, business-model and ask fields.
- **Output** lives **outside** the repository, e.g. `../vermieter-cockpit-pitch` next to the clone. The script refuses an
  output folder inside the repository. On the first run it copies both YAML files there; from then on the **copies in
  the output folder** are edited, never the templates (unless the template itself should change for everyone).
- **Never** commit a built PDF, a filled `pitch-inputs.yaml`, `state.json` or the changelog of the output folder, and
  never publish them. Only the project owner passes investor material on.

## Prerequisites

```bash
pip install jinja2 pyyaml pypdf playwright && python3 -m playwright install chromium
```

Without Playwright the script falls back to an installed Google Chrome (`--headless --print-to-pdf`). For looking at the
pages: `pdftoppm` (poppler).

## Each run

Run from the repository root.

### 1. Fetch and measure

```bash
git fetch upstream            # in a fork; a clone of the original has only origin
python3 .claude/skills/investor-pitch/scripts/collect_facts.py . --ref upstream/main
```

The pitch always measures `upstream/main` (or `origin/main` in a clone of the original), never a working branch.

### 2. Find out what changed since the last version

- Last version: `state.json` in the output folder (`version`, `facts.source.commit`).
- Changes since: `git log --oneline <last-commit>..upstream/main`, and the differences in `docs/STATUS.md`,
  `docs/development/backlog.md`, `docs/roadmap.md` and decisions recorded as "Entscheidung des Projektinhabers, <date>".

### 3. Update the narrative (`pitch-content.yaml` in the output folder)

Change only what the development actually moved:

| What changed | What to update |
|---|---|
| a new feature, phase or rework | `gebaut.funktionen`; the pillars in `loesung` |
| new areas finished in the user interface | `gebaut.hinweis_oberflaeche` (what the interface offers, what is API only) |
| a decision of the project owner | `fahrplan`, `risiken`, with the decision's date |
| go-live, a release tag | `fahrplan` (move the first stage on), the elevator pitch |
| AfA recording released | `gebaut.hinweis`, the risk "Steuerliche Korrektheit" |
| the tax advisor's written confirmation | `anders` ("Deutsches Recht im Kern"), `risiken` |
| an MRE upgrade or a licence question | the risk "Abhängigkeit von MicroRealEstate" |

Never type a number: write `{{ f.<name> }}` (e.g. `{{ f.test_files }}`) and the script inserts the measured value.

### 4. Build

```bash
python3 .claude/skills/investor-pitch/scripts/build_pitch.py --repo . --out ../vermieter-cockpit-pitch \
  --note "<one sentence: why this version>"
```

- No change in facts, narrative, inputs or layout → no new version (`unchanged`).
- **Versions** `vMAJOR.MINOR`: MINOR goes up with every change; MAJOR (`--major`) only when asked for (a new narrative,
  a decided business model, a new ask).
- Every version is kept: `versions/Vermieter-Cockpit-Investoren-Pitch-vX.Y-<date>.pdf` with its facts
  (`….facts.json`). `CHANGELOG.md` lists per version the reason, the commit, the approval state and every changed figure
  (old → new). `--force` builds without a change (e.g. after a layout fix).

### 5. Check before reporting

1. The script reports **10 pages**; more means a slide overflows: shorten its text, build again with `--force`.
2. Look at the pages (`pdftoppm -r 60 -png <pdf> /tmp/pitch`, then read the images): no cut text, no empty boxes.
3. The figures on page 4 match the facts file of the version.
4. "Entwurf – nicht vom Projektinhaber freigegeben" is on every page while `freigabe.freigegeben_von` is empty.

### 6. Report

The version, its reason, the main changes from `CHANGELOG.md`, the path of the PDF. For a draft, say that the project
owner must approve it before it is passed on.

## Rules

- **Invent nothing.** No user numbers, revenue, valuations, commitments or quotes. What is not decided shows as "offen".
- **Never fill approval, contact, team, business model or ask in `pitch-inputs.yaml` yourself**, not even "for now".
  Take only what the person you work for states explicitly, and note who said it and when.
- **Market figures** only with source, URL and retrieval date. Older than 12 months or the source gone: research again
  (web search) or remove the figure. Prefer official statistics (Destatis, Zensus) and research institutes; label
  association figures as such.
- **Competitors** only by their public self-description or test reports. No claim that they lack something; no
  superlatives about this project ("only", "best", "first").
- **Honest state:** what works only through the API is not shown as a finished interface; features that are off or
  unconfirmed (AfA recording, the tax advisor's written confirmation) are named as such.
- **Licence:** the project is MIT. MicroRealEstate is used in its MIT version up to `479d0ad`; later MRE versions are
  under a different licence (owner's decision of 2026-12-10). Keep the risk section current on this.
- **No real personal data** in the pitch, in the templates or in examples.
- **No commits, tags or publishing** by an agent (`AGENTS.md`).

## Keeping it current

A skill runs when it is called. To keep the pitch current without thinking about it, either run this skill at the end
of a change that moves the project's status (the same moment as `update-project-site`), or set up a scheduled task on
the machine that holds the clone (e.g. weekly) that runs it and reports only when a new version was built.

## Troubleshooting

| Message | Cause and fix |
|---|---|
| `unknown ref upstream/main` | `git fetch upstream`; in a clone of the original the script measures `origin/main` itself |
| `the output folder … lies inside the repository` | choose a folder outside it, e.g. `../vermieter-cockpit-pitch` |
| `fonts not found in …/site/fonts` | the project site's fonts are missing; check out `main` |
| `missing Python packages` | install the prerequisites |
| `no browser for the PDF` | `python3 -m playwright install chromium` |
| `WARNING: 11 pages` | a slide overflows: shorten its text in `pitch-content.yaml`, `--force` |
| `unrendered template code` | a `{{ f.<name> }}` with a wrong name; take the names from the facts |
| a figure looks wrong | run `collect_facts.py` and compare with the repository; fix the script, never the number |
