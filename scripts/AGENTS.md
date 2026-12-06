# Script Rules

- Scripts must be deterministic, rerunnable, and worktree-safe.
- Preserve exact version, docs, and generated-file behavior.
- Script behavior changes require focused tests and relevant typecheck.
- Never track local tool state or unintended generated artifacts.

## Release Script

- `npm run bump:version -- <MAJOR.MINOR.PATCH>` requires a clean worktree.
- It is the canonical release workflow and updates versioned files, generated output, commit, and `vMAJOR.MINOR.PATCH` tag, then pushes the release result.
- Build and tag the release on a temporary local branch and clean up its worktree. Commit the `MAJOR.MINOR.PATCH+` build in the dev merge. Optional master promotion fast-forwards to the release tag.
- Resume an interrupted integration or push from the existing release tag.
- Never bypass clean-worktree, duplicate-tag, staging, or release safety checks.
