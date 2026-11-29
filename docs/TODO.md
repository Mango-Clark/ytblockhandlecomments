<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# TODO

## P0 — Critical

## P1 — High

## P2 — Normal

## P3 — Low

## Blocked

## Backlog

## Done

- [x] (A) Keep reveal state scoped to one blocked comment.
  - (0) Baseline: `26817931744735fa3c82b165c1ca589210fb24aa`.
  - (1) Clicking the reveal button shows that comment across refreshes, and a different blocked comment starts collapsed when YouTube reuses the same element.

- [x] (B) Keep saved and newly entered API keys outside the YouTube document.
  - (0) `750cb8ec0862ed5a200486f8a88a07592fd502d3`.
  - (1) Verify both dialogs show saved status only and can save, cancel, test, and clear without adding a credential input to the page.

- [x] (C) Describe the full settings reset before confirmation.
  - (0) `44c6317ef320b77e191345c70c93fe59c6111fd5`.
  - (1) Verify cancellation preserves settings and confirmation resets keyword rules, logging options, and lookup settings.

- [x] (D) Enable manual pairing without a key when public-page lookup can run.
  - (0) `3cbd87309fec96d618c27ad7d1bdafdf9910b752`.
  - (1) Verify Settings, the block list, and selected-handle actions distinguish page lookup from API lookup, UID checks, and API testing.
  - (2) With stored UID checks enabled and no key, a full update can look up missing pairs when existing pairs are still fresh. Forced update of a selected fresh pair requires a key.

- [x] (E) Isolate API test progress from pairing and bind results to the tested key.
  - (0) `090ad03e809e9aa9e4ae04f1531875ecc50e1895`.
  - (1) Verify overlapping operations can finish in either order and key changes prevent stale results and quota guidance from being saved.
