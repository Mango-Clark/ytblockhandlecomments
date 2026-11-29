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

`npm run build` stages generated userscript + Markdown files and publishes them as one recoverable transaction. A write or rename failure restores the previous complete set. One process at a time can publish generated files. A separate release lock keeps standalone builds out and allows checkout and commit hooks to verify and build. An index-change hook cannot build while Git stages release outputs under the output lock. If an interrupted operation leaves `.ytblock-output-lock` or `.ytblock-release-lock`, remove the empty lock directory after confirming no corresponding process is active. `npm run check:build` builds in memory and never writes; it fails when any generated output is outdated. `npm run typecheck` checks main source + script/test TypeScript configs. `npm run verify` checks for generated-file drift before running tests or writing build outputs. Build first after intentional source changes.

## Build Workflow

`build-userscript.ts` reads the one-line `VERSION` file. It uses `src/14-bootstrap.ts` as bundle entry and replaces `{{version}}` in userscript source + `src/template/` Markdown templates. `src/template/README*.md` generates root README files; `src/template/docs/*.md` generates matching `docs/*.md` files. `docs/AGENTS.md` remains direct-managed.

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

No leading `v`; use `1.3.0`, not `v1.3.0`. The examples with options use a second `--` for PowerShell compatibility.

The normal run checks out `dev`, updates and commits the release files, then atomically pushes the branch and matching tag to `origin`. Run the pre-release checks before invoking the command.

### Master Promotion

Use `--ff-master` to fast-forward local `master` to completed `dev` release. Use `--push-master` to fast-forward + push to `origin/master`:

```powershell
npm run bump:version -- 1.3.0 -- --push-master
```

Before changing files, the script verifies that `master` is an ancestor of `dev` and is available in this worktree. If the branches diverge, the script stops and prints a command to inspect their history.

### Check Mode

Use `--check` to verify version references already updated without writing, building, committing, or tagging:

```powershell
npm run bump:version -- 1.3.0 -- --check
```

Success when no version update needed; error when managed files contain older version. Skips completed TODO removal, done only during real release bump.

### Preconditions

Before normal run:

1. Confirm clean worktree with `git status --short`.
2. Confirm target tag absent with `git tag --list "v<version>"`.
3. Confirm requested version is intended release; versions below the local `dev` branch version fail unless `--force-version` is passed.
4. Review pending commits on `dev` and run `npm run verify` while on `dev`. The release command publishes during the same invocation.

The script stops before changing branches or files if the command has unknown or duplicate arguments, the worktree is dirty, the version would downgrade `dev`, or the target tag exists. Missing expected version reference also stops run.

### Release Effects

On success, script:

1. Updates `VERSION`.
2. Moves current `src/template/docs/CHANGELOG*.md` `Unreleased` entries into new release section; creates fresh empty `Unreleased` section.
3. Removes completed entries from `src/template/docs/TODO.md`.
4. Builds the userscript and Markdown in memory from the proposed version and templates, then publishes all file changes together.
5. Stages explicit version, templates, generated documentation, TODO, + userscript files.
6. Creates release commit + `v<version>` tag.
7. With `--ff-master` or `--push-master`, fast-forwards local `master` from `dev` without switching the checkout.
8. Pushes `dev`, the tag, and `master` if requested with `--push-master`, in one atomic operation. A rejected atomic push leaves the local commit and tag available for recovery.

To intentionally allow a lower target version, pass `--force-version` after the second separator: `npm run bump:version -- 1.4.9 -- --force-version`. Local `master` promotion uses fast-forward only.

Release commit:

```text
chore: bump version to <MAJOR.MINOR.PATCH>
```

Inspect the release commit and tag after the command returns:

```powershell
git show --stat --oneline HEAD
git tag --list "v<MAJOR.MINOR.PATCH>"
git status --short --branch
```

## Development Rules

- Keep scripts deterministic, rerunnable, worktree-safe.
- Update focused tests when script behavior changes.
- Run relevant tests, `npm run typecheck`, + `npm run check:build` after changes.
- Commit generated userscript + documentation outputs with their source/template changes; never commit local tool state.
