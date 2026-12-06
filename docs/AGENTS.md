# Docs Rules

Generated user docs are built from `src/template/` templates via `npm run build`.
Edit templates for generated files. Maintain `docs/AGENTS.md` and `docs/ko-kr/CONTRIBUTING.md` directly. Follow the [TODO exception](#todo) for planning-only edits.

## Common

- English first; update the Korean pair and every configured README locale immediately after.
- Keep paired structure, terminology, links, commands, dates, and versions aligned.
- Preserve code blocks, inline code, paths, commands, dates, and versions exactly.
- Keep paired section order identical.
- Follow DavidAnson/markdownlint rules.
- Do not add locales unless requested.

## README

- Edit `src/template/README.md`, then `src/template/docs/<locale>/README.md` for the nine translations, then build. English stays at the root; non-English documentation belongs in `docs/<locale>/`.
- UI, README, and CONTRIBUTING support ten locales. WIKI and CHANGELOG support English and Korean. Preserve shared language-link and contributor placeholders.
- Feature descriptions must match implemented behavior.

## WIKI

- For behavior/storage changes, update `src/template/docs/WIKI.md` first, then `src/template/docs/ko-kr/WIKI.md`, then build.
- Document user behavior, storage effects, and configuration constraints.
- Keep implementation-only reference details out of README.

## Changelog

- Update `src/template/docs/CHANGELOG.md` first, then `src/template/docs/ko-kr/CHANGELOG.md`, then build.
- Record technical changes, including internal implementation, build/tooling, storage, test-affecting, and non-visible behavior changes.
- Omit only changes with no meaningful technical effect, such as pure formatting or wording cleanup.
- Follow Keep a Changelog 1.1.0 sections: `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`.
- Keep `Unreleased` first. Use `YYYY-MM-DD`.

## CONTRIBUTING

- Keep translations in `src/template/docs/<locale>/CONTRIBUTING.md`, except Korean which is direct-managed at `docs/ko-kr/CONTRIBUTING.md`; update English first, then all nine translations, then build.

## TODO

- For TODO-only updates, edit `src/template/docs/TODO.md` and `docs/TODO.md` directly. Skip the build and include the changes in the next commit.
- Keep these ordered sections: `P0 — Critical`, `P1 — High`, `P2 — Normal`, `P3 — Low`, `Blocked`, `Backlog`, and, when present, `Done`.
- Before adding new tasks, if no open items exist outside `Done`, remove the entire `Done` section. Recreate it when work is completed.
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
