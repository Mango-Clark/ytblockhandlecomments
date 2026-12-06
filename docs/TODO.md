<!-- Generated from src/template/docs/TODO.md. For TODO updates, see docs/AGENTS.md. -->
# TODO

## P0 — Critical

## P1 — High

## P2 — Normal

## P3 — Low

## Blocked

## Backlog

## Done

- [x] (A) Verify block-list JSON import validation.
  - (0) Baseline: `01398551877bdc3b9a4c9a922a3470838a4d1c26`.
  - (1) Check invalid file feedback, translations and unchanged navigation.

- [x] (B) Add a button to restore the `차단됨` message after revealing a blocked comment.
  - (0) Baseline: `a41caddf22179661c8f8840de5d61d21bdf0e35a`.
  - (1) Verify repeated reveal and restore, translations, navigation, mode changes, and reused comments.

- [x] (C) Prevent pair updates from deleting another channel's block rules.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Update only the exact existing entries for the resolved UCID, including when handle matching ignores case.
  - (2) Verify unrelated handles and pairs survive updates and remain intact after restart.

- [x] (D) Align build and release document lists with the available translation templates.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Make build, build verification and release checks pass for the supported template set.

- [x] (E) Resume interrupted storage journal operations with their original settings.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Recover a failed operation after settings change without leaving the block list in conflict.
  - (2) Verify users can edit rules after recovery and that restoring the old setting is unnecessary.

- [x] (F) Report whether a handle was actually saved after stale cross-tab writes.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Return success only when the requested handle is persisted; verify stale writes do not report success.

- [x] (G) Resolve Korean changelog paths correctly during release note initialization.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Verify relative Korean paths retain their locale and release notes do not initialize to `None`.

- [x] (H) Keep API error results free of response secrets before displaying them.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Show error type and HTTP status without storing or rendering raw response content.

- [x] (I) Restore case-distinct handles from v3 backups without network lookup.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Use the exact backed-up handle spelling for conflicts and verify offline import succeeds.

- [x] (J) Reduce repeated full-list scans when preparing and validating large pair imports.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Verify bulk import work scales without per-pair full-list searches.

- [x] (K) Preserve API test timeout and cancellation results when saving settings.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Verify immediate and persisted results both retain `timeout` and `cancelled`.

- [x] (L) Keep the committed userscript synchronized with the latest source.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Verify generated output includes source changes and add a check that detects stale committed output.

- [x] (M) Clarify TODO update rules across documentation and contribution guidance.
  - (0) Baseline: `4d99c8ba13bcf4f982016f7d666278f0863de56a`.
  - (1) Make direct edits to both TODO files and the build/commit exception consistent across instructions.

- [x] (N) Support settings JSON export and import.
  - (0) Baseline: `c34e8a055f38c1a953effa53b301fac4b1791abb`.
  - (1) Verify settings entry points, translated labels, layout, confirmation, navigation and unsaved state.
  - (2) Verify valid, invalid, repeated and failed imports and cross-tab updates.

- [x] (O) Group paired block rules and preserve pairs in backups.
  - (0) Baseline: `4c70a5f6a8a8070140957ecd7db6aa4888f6e868`.
  - (1) Verify grouping, ID search and filters, selection, deletion, and shared IDs.
  - (2) Verify JSON and text round trips, conflict lookup, failures and concurrent updates.

- [x] (P) Migrate validated block-list storage to v3.
  - (0) Baseline: `038c6be7a699148bd4dc1a671b29bb7b7b876526`.
  - (1) Verify invalid data and storage failure messages across languages and navigation.
  - (2) Verify v1/v2 migration, v3 persistence, sync, partial failures, and retries.

- [x] (Q) Report the actual clipboard result when copying failed pairing handles.
  - (0) Baseline: `af146eaaf155a6bdfa6f7632e52e14bfdc9fab03`.
  - (1) Delay clipboard completion and verify the copied count appears only after success.
  - (2) Deny clipboard access and fail the fallback copy. Verify the user sees a failure and can still export the handles.

- [x] (R) Give each block-list selection checkbox the accessible name of its rule.
  - (0) Baseline: `af146eaaf155a6bdfa6f7632e52e14bfdc9fab03`.
  - (1) Find handle, channel ID and regex checkboxes by their displayed rule names after filtering or changing pages. Select one by keyboard and verify only that rule is selected.

- [x] (S) Restore a downloaded block-list backup directly from a file.
  - (0) Baseline: `af146eaaf155a6bdfa6f7632e52e14bfdc9fab03`.
  - (1) Import JSON and text files produced by the export dialog and compare the restored rules and pairs with a pasted import.
  - (2) Verify cancellation, malformed JSON and oversized files leave existing rules and pairs intact.

- [x] (T) Defer building the full timezone catalog until the picker opens.
  - (0) Baseline: `af146eaaf155a6bdfa6f7632e52e14bfdc9fab03`.
  - (1) Open settings with a saved timezone. Verify its label and offset appear without formatting every region.
  - (2) Open the picker and search by country. Verify labels follow the selected language and offsets reflect the date across a daylight-saving transition.
