<!--
Thank you for contributing. Issues and pull requests may be in English or German.
Security problems: never here, see SECURITY.md.
No real personal data anywhere in this pull request (names, IBANs, tax figures, addresses, screenshots).
-->

## What and why

<!-- What does this change, and why? Link the issue: "Closes #123". -->

## Reference

- Backlog item: <!-- e.g. VC-X-10, or "none" -->
- Specification: <!-- e.g. api-design §37.4, or "spec PR, no code" -->
- Owner decision: <!-- link or quote with date, or "none needed" -->
- Decided under standing authorization (AGENTS.md §33A): <!-- one line per decision, or "none" -->

## Kind of change

- [ ] Documentation only
- [ ] Spec PR (documents first, no implementation)
- [ ] Bug fix
- [ ] Feature
- [ ] Operations / CI / dependencies

## Checklist

- [ ] One coherent change, no unrelated refactoring
- [ ] Tests added or updated; financial invariants still hold
- [ ] Migration included where required: <!-- number, or "none" -->
- [ ] Public API changed: route inventory regenerated (`yarn api:inventory`) and api-design updated, or "no API change"
- [ ] Tax or depreciation rule changed: new rule version or pin updated explicitly, with source, or "no rule change"
- [ ] Documents updated (glossary, specs, backlog row, `docs/STATUS.md` if the status moves)
- [ ] Synthetic data only

## Checks run

<!-- Which of these did you run locally? Do not tick what you did not run; CI runs all of them. -->

- [ ] `yarn build` and `yarn typecheck`
- [ ] `yarn lint` and `yarn format:check`
- [ ] `yarn size:check`
- [ ] `yarn test` (with `DE_TEST_DATABASE_URL` for database tests: yes / no)
- [ ] Compose stack or browser tests: <!-- which, or "not run" -->

## AI assistance

- [ ] This change was written with an AI coding agent: <!-- tool name -->
- [ ] I have read the whole diff and I am responsible for it
