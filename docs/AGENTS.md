# Docs Rules

Generated user docs are built from `src/template/` templates via `npm run build`.
Generated files carry a build notice; edit templates only. `docs/AGENTS.md` and `docs/ko-kr/CONTRIBUTING.md` are direct-managed.

## Common

- English first; update the Korean pair and every configured README locale immediately after.
- Keep paired structure, terminology, links, commands, dates, and versions aligned.
- Preserve code blocks, inline code, paths, commands, dates, and versions exactly.
- Keep paired section order identical.
- Follow DavidAnson/markdownlint rules.
- Do not add locales unless requested.

## README

- Edit `src/template/README.md`, then `src/template/docs/<locale>/README.md` for the nine translations, then build. English stays at the root; non-English documentation belongs in `docs/<locale>/`.
- UI, README, WIKI, CHANGELOG, and CONTRIBUTING support the ten locales in `i18n-mason.toml`; other docs retain their existing languages. Preserve shared language-link and contributor placeholders.
- Feature descriptions must match implemented behavior.

## WIKI

- Keep WIKI translations in `src/template/docs/<locale>/WIKI.md`; for behavior/storage changes, update English first, then all nine translations, then build.
- Document user behavior, storage effects, and configuration constraints.
- Keep implementation-only reference details out of README.

## Changelog

- Keep CHANGELOG translations in `src/template/docs/<locale>/CHANGELOG.md`; update English first, then all nine translations, then build.
- Record technical changes, including internal implementation, build/tooling, storage, test-affecting, and non-visible behavior changes.
- Omit only changes with no meaningful technical effect, such as pure formatting or wording cleanup.
- Follow Keep a Changelog 1.1.0 sections: `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`.
- Keep `Unreleased` first. Use `YYYY-MM-DD`.

## CONTRIBUTING

- Keep translations in `src/template/docs/<locale>/CONTRIBUTING.md`, except Korean which is direct-managed at `docs/ko-kr/CONTRIBUTING.md`; update English first, then all nine translations, then build.

## TODO

- `src/template/docs/TODO.md` is planning-only. For TODO-only updates, edit both it and generated `docs/TODO.md` directly; skip builds and commits.
- Keep exactly these ordered sections: `P0 — Critical`, `P1 — High`, `P2 — Normal`, `P3 — Low`, `Blocked`, `Backlog`, `Done`.
- Use `- [ ]` for open work and `- [x]` only in `Done`.
- One concise actionable task per top-level item; nested bullets only for acceptance details.
- Every code-scope top-level item must include an indented `(0)` detail with the full baseline commit hash.
- Use current `HEAD` when creating or materially revising a TODO item.
- Prefix top-level items sequentially per section: `(A)`, `(B)`, ... `(Z)`, `(AA)`, ... .
- Prefix acceptance details `(1)`, `(2)`, ... and restart per item.
- Do not add assignees or deadlines.
- Merge duplicate/same-outcome items without changing intent.
- `P0`: blockers, data loss, security, critical bugs.
- `P1`: core functionality, blocking dependencies, required fixes.
- `P2`: normal features and important non-urgent improvements.
- `P3`: refactoring, optimization, documentation, convenience work.
- Put currently unexecutable work in `Blocked` with `- Blocked by: reason`.
- Put unclear-priority ideas in `Backlog`.
- Move work to `Done` only after implementation and relevant verification.
- Keep each priority section ordered highest-to-lowest urgency.
