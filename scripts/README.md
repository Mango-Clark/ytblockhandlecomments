# Scripts

Repository maintenance scripts: build, validate, release userscript.

Run all commands from repository root. Scripts use installed project tools + current Git repository; no dependency installation or Git configuration.

## Files

- `build-userscript.ts`: reads `VERSION`, bundles `src/14-bootstrap.ts`, and generates userscript + Markdown outputs from `src/template/` templates.
- `bump-version.ts`: updates `VERSION`, release templates, builds generated files, commits release, creates + pushes matching `vMAJOR.MINOR.PATCH` tag.
- `tsconfig.json`: TypeScript config for scripts.

## Commands

Run from repository root:

```powershell
npm run build
npm run check:build
npm run bump:version -- 1.2.1
npm run bump:version -- 1.2.1 -- --check
npm run typecheck
```

`npm run build` stages generated userscript + Markdown files and publishes them as one recoverable transaction. A write or rename failure restores the previous complete set. `npm run check:build` builds in memory and never writes; it fails when any generated output is outdated. `npm run typecheck` checks main source + script/test TypeScript configs.

## Build Workflow

Ten localized README outputs come from `src/i18n/locales.ts`. English stays at root `README.md`; translations use `docs/<locale>/README.md`. Korean Wiki, changelog, and the direct-managed contribution guide share `docs/ko-kr/`. Build expands relative `{{language_links}}` and `{{translation_contributors}}` from the shared metadata. The release script consumes the same output list and updates the Korean changelog at its locale path. Other documents retain their current languages.

`build-userscript.ts` reads the one-line `VERSION` file. It uses `src/14-bootstrap.ts` as bundle entry and replaces `{{version}}` in userscript source + `src/template/` Markdown templates. `src/template/README.md` generates root `README.md`; templates under `src/template/docs/` generate matching paths under `docs/`. `docs/AGENTS.md` and `docs/ko-kr/CONTRIBUTING.md` remain direct-managed.

After source changes:

1. Run `npm run build`.
2. Run `npm run check:build` to verify generated file sync.
3. Run relevant tests + `npm run typecheck`.
4. Commit source templates + generated userscript/document changes together.

## Release Bump

### Normal Run

Pass exactly one semantic version in `MAJOR.MINOR.PATCH` format:

```powershell
npm run bump:version -- 1.3.0
```

No leading `v`; use `1.3.0`, not `v1.3.0`. With an option after version, npm 12 requires a second `--` before that option so npm forwards it to `scripts/bump-version.ts`.

Normal run checks out `dev`, commits and tags release `a.b.c`, then commits `a.b.c+` development output before pushing `dev` and the release tag to `origin`. The plus is this project's development marker, not a release tag or a SemVer build-metadata identifier.

### Master Promotion

Use `--ff-master` to fast-forward local `master` to completed `dev` release. Use `--push-master` to fast-forward + push to `origin/master`:

```powershell
npm run bump:version -- 1.3.0 -- --push-master
```

Before file changes, script verifies `master` is ancestor of `dev`. Promotion merges the release tag, so `master` retains `a.b.c` while `dev` uses `a.b.c+`. Otherwise aborts without merge/rebase and prints manual Git commands to resolve branch relationship.

### Check Mode

Use `--check` to verify version references already updated without writing, building, committing, or tagging:

```powershell
npm run bump:version -- 1.3.0 -- --check
```

Success when no version update is needed, including matching `a.b.c+` development state; error when managed files contain an older version. Skips completed TODO removal, done only during real release bump.

### Preconditions

Before normal run:

1. Confirm clean worktree with `git status --short`.
2. Confirm target tag absent with `git tag --list "v<version>"`.
3. Confirm requested version is intended release; lower versions fail unless `--force-version` is passed.

Script stops before file changes if worktree dirty or target tag exists. Missing expected version reference also stops run.

### Release Effects

On success, script:

1. Updates `VERSION`.
2. Moves current `src/template/docs/CHANGELOG*.md` `Unreleased` entries into new release section; creates fresh empty `Unreleased` section.
3. Removes completed entries from `src/template/docs/TODO.md`.
4. Builds userscript + generated Markdown files.
5. Stages explicit version, templates, generated documentation, TODO, + userscript files.
6. Creates release commit + `v<version>` tag.
7. Writes `a.b.c+` to `VERSION`, rebuilds generated output, and commits development resumption on `dev`.
8. Pushes `dev` and the release tag to `origin`.
9. With `--ff-master`, fast-forwards local `master` from the release tag; with `--push-master`, fast-forwards + pushes to `origin/master`.

The development VERSION and all generated outputs publish in one recoverable transaction. If development generation fails after the release tag, fix the cause, inspect the worktree, and retry from the clean release commit with `npm run bump:version -- a.b.c -- --resume-dev`. Resume requires HEAD to equal the existing release tag and VERSION to remain plain `a.b.c`; it never recreates the release tag or relaxes the normal duplicate-tag guard. If Git staging/commit/push fails after publication, inspect and finish that Git step before retrying; do not discard work or delete a shared tag.

To intentionally allow a lower target version, pass `--force-version` after the second separator: `npm run bump:version -- 1.4.9 -- --force-version`. Master promotion remains opt-in; command never merges or rebases.

Release commit:

```text
chore: bump version to <MAJOR.MINOR.PATCH>
```

Review commit + tag before publishing:

```powershell
git show --stat --oneline HEAD
git tag --list "v<MAJOR.MINOR.PATCH>"
git status --short --branch
git push origin v<MAJOR.MINOR.PATCH>
```

## Development Rules

- Keep scripts deterministic, rerunnable, worktree-safe.
- Update focused tests when script behavior changes.
- Run relevant tests, `npm run typecheck`, + `npm run check:build` after changes.
- Commit generated userscript + documentation outputs with their source/template changes; never commit local tool state.
