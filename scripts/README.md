# Scripts

Repository maintenance scripts: build, validate, release userscript.

Run all commands from repository root. Scripts use installed project tools + current Git repository; no dependency installation or Git configuration.

## Files

- `build-userscript.ts`: reads `VERSION`, bundles `src/14-bootstrap.ts`, and generates userscript + Markdown outputs from `src/template/` templates.
- `bump-version.ts`: builds and tags the stable release on a temporary branch, merges it into dev, then publishes the requested refs together.
- `tsconfig.json`: TypeScript config for scripts.

## Commands

Run from repository root:

```powershell
npm run build
npm run check:build
npm run check:committed-userscript
npm run bump:version -- 1.2.1
npm run bump:version -- 1.2.1 -- --check
npm run typecheck
```

`npm run build` stages generated userscript + Markdown files and publishes them as one recoverable transaction. A write or rename failure restores the previous complete set. One process at a time can publish generated files. A separate release lock keeps standalone builds out and allows checkout and commit hooks to verify and build. An index-change hook cannot build while Git stages release outputs under the output lock. If an interrupted operation leaves `.ytblock-output-lock` or `.ytblock-release-lock`, remove the empty lock directory after confirming no corresponding process is active. `npm run check:build` builds in memory and never writes; it fails when any generated output is outdated. `npm run typecheck` checks main source + script/test TypeScript configs. `npm run verify` checks for generated-file drift before running tests or writing build outputs. Build first after intentional source changes.

Run `npm run check:committed-userscript` after committing source and generated output. It checks that `HEAD` contains `ytblockhandlecomments.js` and that the version, TypeScript sources, and generated userscript match the verified working copy.

## Build Workflow

`build-userscript.ts` reads the one-line `VERSION` file. It uses `src/14-bootstrap.ts` as bundle entry and replaces `{{version}}` in userscript source + `src/template/` Markdown templates. `src/template/README.md` generates the English README. `src/template/docs/` generates matching files under `docs/`, including localized README files. `docs/AGENTS.md` remains direct-managed.

A plain `MAJOR.MINOR.PATCH` in `VERSION` builds the stable userscript. A trailing `+` builds the development userscript with a distinct name and namespace and updates from `dev`.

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

The normal run uses the current `dev` tip as the release base. It builds and tags the stable release in a temporary branch and worktree, then merges the tag into `dev`. The merge commit contains the development build at `MAJOR.MINOR.PATCH+`. It atomically pushes `dev` and the matching tag to `origin`. The temporary branch stays local, and the script removes it and its worktree before merging into `dev`.

### Release from dev History

Pass `--base <SHA>` with the full commit ID of an ancestor of `dev`. To include supplementary commits, pass `--release-commit <SHA>` once per commit, in application order. Use single-parent commits whose patches apply to the chosen base. The script applies them on the temporary release branch before the bump. Keep the source commits reachable until the release is complete.

```powershell
npm run bump:version -- 1.3.0 -- --base <BASE_SHA> --release-commit <PATCH_SHA> --push-master
```

The bump is the tip of the release and the second parent of the dev merge. The previous dev tip is the first parent, so commits after the base remain on dev. The changelog moves shipped entries into the release section and keeps later additions under `Unreleased`. Changes to released history, edits or removals of entries already present at the base, and ambiguous duplicate or differently categorized entries require reconciliation before tagging. Choose a base that includes the intended edits, or reconcile the changelog on dev and retry.

### Master Promotion

Use `--ff-master` to fast-forward local `master` to the stable release tag. Use `--push-master` to also publish `master` in the atomic release push.

```powershell
npm run bump:version -- 1.3.0 -- --push-master
```

Before building, the script verifies that local `master` is an ancestor of the selected base and is available for promotion. If it cannot fast-forward, or if another worktree has checked out `master`, the script stops. The destination is the exact bump commit referenced by the tag.

### Check Mode

Use `--check` to verify version references already updated without writing, building, committing, or tagging:

```powershell
npm run bump:version -- 1.3.0 -- --check
```

Check mode accepts the tagged release version and its matching `+` development version when both changelogs include the release. Completed TODO removal happens during the release.

### Preconditions

Before normal run:

1. Confirm clean worktree with `git status --short`.
2. Confirm target tag absent with `git tag --list "v<version>"`.
3. Confirm requested version is intended release; versions below the local `dev` branch version fail unless `--force-version` is passed.
4. Review pending commits on `dev` and run `npm run verify` while on `dev`. The release command publishes during the same invocation.

The script stops before building a release if the command has unknown or duplicate arguments, the worktree is dirty, the version would downgrade `dev`, or the target tag exists. Missing expected version reference also stops run.

### Release Effects

On success, script:

1. Creates the temporary release branch at the base and applies any supplementary commits.
2. Sets `VERSION` to `MAJOR.MINOR.PATCH`, moves both changelogs’ `Unreleased` entries, removes completed TODO entries, and builds generated output.
3. Commits the stable build and tags the bump commit. Removes the temporary worktree and branch.
4. Merges the release into `dev` with two parents. Restores `MAJOR.MINOR.PATCH+`, preserves later changelog entries, regenerates output, and commits the merge.
5. With `--ff-master` or `--push-master`, fast-forwards local `master` to the stable bump commit.
6. Pushes `dev`, the tag, and `master` if requested with `--push-master`, in one atomic operation.

### Resume a Release

Before tagging, a failed build, supplementary pick or changelog reconciliation leaves the original dev history and patch commits available. Correct the cause and rerun the original command.

After tagging, fix the reported problem and run `npm run bump:version -- MAJOR.MINOR.PATCH -- --resume-dev` with the original master and `--force-version` options if used. The tag identifies the release. For an in-progress merge, resolve and stage the reported source conflicts, then run the resume command to regenerate the version, changelogs, and generated files and commit the merge. Keep the merge open until the command finishes. If there is a build or hook failure, inspect `git status` and fix the cause before resuming. If you abort the merge with `git merge --abort`, the resume command can restart the merge from the tag.

If the atomic push fails, the dev merge and tag remain local. The same resume command reuses them and retries the push. The retry pushes the original release merge commit even if local dev has since gained more commits. It also accepts a clean legacy release whose bump commit is tagged and still at the dev tip. If a legacy commit hook rejects the development commit, inspect the staged changes, restore the generated release files from the tag after preserving any manual edits, then retry from the clean dev tip.

After abrupt process termination, check `git worktree list` and `git branch --list "release-tmp-*"`. Once the release process has stopped and you have inspected any work to preserve, remove only the abandoned release worktree and its branch. An existing release tag can be resumed after cleanup.

To intentionally allow a lower target version, pass `--force-version` after the second separator: `npm run bump:version -- 1.4.9 -- --force-version`. Local `master` promotion uses fast-forward only.

Release commit:

```text
chore: bump version to <MAJOR.MINOR.PATCH>
```

Inspect the release commit and tag after the command returns:

```powershell
git show --stat --oneline v<MAJOR.MINOR.PATCH>
git log -1 --oneline dev
git tag --list "v<MAJOR.MINOR.PATCH>"
git status --short --branch
```

## Development Rules

- Keep scripts deterministic, rerunnable, worktree-safe.
- Update focused tests when script behavior changes.
- Run relevant tests, `npm run typecheck`, + `npm run check:build` after changes.
- Commit generated userscript + documentation outputs with their source/template changes; never commit local tool state.
