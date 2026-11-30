<!-- Generated from src/template/docs/TODO.md. For TODO-only updates, edit both TODO files directly and skip builds and commits. See docs/AGENTS.md. -->
# TODO

## P0 — Critical

## P1 — High

## P2 — Normal

- [ ] (A) Support settings JSON export and import.
  - (0) Baseline: `c34e8a055f38c1a953effa53b301fac4b1791abb`.
  - (1) Verify settings entry points, translated labels, layout, confirmation, navigation and unsaved state.
  - (2) Verify valid, invalid, repeated and failed imports and cross-tab updates.

- [ ] (B) Group paired block rules and preserve pairs in backups.
  - (0) Baseline: `4c70a5f6a8a8070140957ecd7db6aa4888f6e868`.
  - (1) Verify grouping, ID search and filters, selection, deletion, and shared IDs.
  - (2) Verify JSON and text round trips, conflict lookup, failures and concurrent updates.

- [ ] (C) Migrate validated block-list storage to v3.
  - (0) Baseline: `038c6be7a699148bd4dc1a671b29bb7b7b876526`.
  - (1) Verify invalid data and storage failure messages across languages and navigation.
  - (2) Verify v1/v2 migration, v3 persistence, sync, partial failures, and retries.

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
