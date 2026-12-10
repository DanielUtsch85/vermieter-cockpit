---
name: tax-rule-change
description: Add or change a German tax, depreciation (AfA), WEG or rent rule of the DE backend - versioned rule modules, the pinned hashes in frozen-rules.test.ts and their freeze points, sources and VERIFY flags, the verification checklist and the tax advisor's questions, and the AfA release stages. Use before touching domains/taxation/rules, domains/depreciation/rules, the tax-year view or docs/germany.
---

# German tax and depreciation rules

A wrong rule here ends up in someone's tax return. The project therefore treats each rule as versioned, sourced code
whose content is pinned, and never as a silent edit (`AGENTS.md` §30, ADR-041, api-design §58 and §60). This skill is
the procedure. It does not replace the specification: a rule change is a change of specified behaviour, so
`.claude/skills/spec-first-change/SKILL.md` applies first.

## 0. Stop conditions

Stop and describe the gap instead of writing code (`AGENTS.md` §30, §33) when:

- the rule is not specified in `docs/germany/` or the specification leaves it open;
- you would have to choose between legal readings: that choice is the tax advisor's and the project owner's;
- no source can be named (law, ordinance, BMF letter, EStR/EStH, published ruling).

Never present a researched reading as confirmed. The application supports tax preparation; it gives no tax advice.

## 1. How a rule exists in code

- A rule version is a `RuleVersion` (`shared/rule-version.ts`): `ruleCode`, `version` (1, 2, …), `title`, `legalBasis`,
  `effectiveFrom`, `effectiveTo` (`null` while open), `parameters`, `source` (the documents and decisions it follows).
- Modules: Phase-7 rules in `domains/taxation/rules/` (listed in its `versions.ts`), Phase-8 rules in
  `domains/depreciation/rules/` (its `versions.ts`); `domains/tax-rules/` composes both into `TAX_RULES`. The registry
  (`shared/rule-registry.ts`) refuses duplicate or overlapping versions at start.
- The database stores only the reference `ruleCode@version` on the record that applied it, and the start checks that
  every stored reference exists. **A version stays in the code as long as any stored record names it**: never delete or
  renumber one.
- Results that rest on an unconfirmed reading carry an **open flag** (`…_TO_VERIFY`, `…_ASSUMED`, `NOT_FINAL`), which
  keeps a year from being `final`. Do not drop such a flag without the confirmation that resolves it.

## 2. Changing a rule: new version or in place?

`services/de-backend/src/infrastructure/hashing/frozen-rules.test.ts` pins the `ruleVersionHash` of every frozen version
as a literal. A change of `title`, `legalBasis`, `effectiveFrom`, `parameters` or `source` moves the hash and turns the
test red; setting `effectiveTo` does not.

- **After the rule's freeze point, a change is always a new version** (`@n+1`), and the pinned literal of the old
  version is never touched. The old version gets `effectiveTo`; the new one starts the day after.
  - Freeze point of the AfA rules (`DE_AFA_*`): the first productive enablement of `DEPRECIATION_RECORDING_ENABLED`.
  - Freeze point of the Phase-7 rules (`DE_CASH_TIMING`, `DE_ANSCHAFFUNGSNAHE`, …): the documented go-live of the first
    productive installation (recorded in `docs/development/freigabe-afa-erfassung.md`).
  - `DE_CATEGORY_DEFAULTS@1` is frozen already.
- **Before the freeze point**, a version may change in place only by a decision of the project owner, and then:
  update the literal **explicitly in the same commit**, with a comment above it that names the change, its reason (the
  decision or the advisor's answer, with date, in the project's wording) and the hash **before** (as the existing
  comments do: "Before: @1 75dec496…3bc6").
- Every new parameter gets a **counter-check** in `frozen-rules.test.ts`: on a copy of the rule, changing the parameter
  moves the hash. Pin a new rule version when it is introduced.
- Recording, release and switches are never changed by an agent: `DEPRECIATION_RECORDING_ENABLED` and
  `DEPRECIATION_RECORDING_STAGE` stay as they are; releasing a stage is an owner entry in
  `docs/development/freigabe-afa-erfassung.md`.

## 3. Sources and who confirmed what

- `source` of the rule and the specification name the legal basis precisely (paragraph, sentence, date of the BMF letter,
  ruling number) and the decision that adopted it.
- `docs/germany/verification-checklist.md`: the row of the point, with its result (`OK`, `KORREKTUR`, `NUANCE`, `OFFEN`,
  `BEANTWORTET`) and **"Bestätigt durch"**, exactly one of:
  - `Recherche`: researched, no professional; the state of every point without a better entry;
  - `Primärquelle`: carried directly by the law or a published ruling, with the citation in the row;
  - `Fachperson, <Datum>`: confirmed by a tax advisor or lawyer, with a note under `docs/germany/` (date, form, scope).
  `OK` is a research result, not a release. Never write `Fachperson` for anything a professional did not confirm.
- An oral confirmation is written as the project writes it: „mündlich bestätigt durch den Steuerberater, laut
  Projektinhaber am YYYY-MM-DD“. A written confirmation stays outside the repository; only the note with date, role,
  scope and the file's SHA-256 is kept (`freigabe-afa-erfassung.md`, "How a stage is released" 3).
- A new question for the advisor goes into `docs/germany/beratungsfragen.md` (its own numbered section, the spec's
  current state, why it matters); the affected results stay `NOT_FINAL` with an open flag until it is answered.

## 4. Tests

- Unit tests of the rule with the legal examples (boundary values on both sides, e.g. exactly 15 % vs. above, the band
  edges of completion years), in exact money and fractions, never floats.
- The affected acceptance tests (ACC7 for taxation, ACC8 for depreciation) stay green; a change of their expected
  figures is stated explicitly in the pull request with the reason ("ACC8 updated explicitly").
- Mutations named in the specification each turn a test red.
- Counter-checks in `frozen-rules.test.ts` as in section 2.

## 5. Documents

- `docs/germany/<area>.md` (the rule), `docs/architecture/api-design.md` (the section and its "As implemented"),
  `docs/development/phase-7-plan.md` or `phase-8-plan.md` where a decision changes, the verification checklist, the
  advisor's questions, and for AfA the stage checklists in `freigabe-afa-erfassung.md`.
- The pull request lists: which rule versions changed, in place or new; the pinned hashes before and after; which
  checklist rows changed their "Bestätigt durch"; which open flags remain.

## 6. Handing over

- Commit only if the person you work for wants you to; otherwise propose the message, e.g.
  `feat(taxation): DE_CASH_TIMING@2 mit … (VC-X-…)`.
- Say plainly which tests ran. Never claim that a rule is confirmed or that a year is final when an open flag remains.
