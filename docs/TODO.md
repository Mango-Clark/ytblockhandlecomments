<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# TODO

## P0 — Critical

## P1 — High

## P2 — Normal

## P3 — Low

## Blocked

## Backlog

## Done

- [x] (A) Localize UI and README in ten locales and update current documentation.
  - (0) Baseline: `d0cd7a105bf9da440b951f6f37dfb12eee9ecb94`.
  - (1) Support en-us, ko-kr, ja-jp, de-de, zh-cn, zh-tw, fr-fr, pt-br, ru-ru, and id-id with complete matching catalogs.
  - (2) Preserve saved en/ko choices; select browser languages with regional/script matching and English fallback; provide a shared language picker.
  - (3) Preserve drafts, focus, list state, and cross-tab updates; translate owned UI without changing storage or external protocols.
  - (4) Generate ten complete README translations, shared language links, and translation credits; update existing-language guides and locale rules.
  - (5) Author regression cases; run lint, Markdown lint, typecheck, build, generated-output check, and independent review. Do not run tests or full verify.
  - (6) All allowed checks and independent static review passed. Local browser preview covered ten locales at 1366px/light and 320px/dark with maximum scale, plus menu/language changes preserving a draft. Live YouTube, tests, and full verify were not run.

- [x] (B) Separate UCID pairing directions and lookup policies; simplify settings and redundant checks.
  - (0) Baseline: `388ab9082aac239f22156a8a73c3db1ae761d556`.
  - (1) Create handle-to-UCID pairs; update handles from stable UCIDs; preserve blocking on lookup or persistence failure.
  - (2) Configure creation, updates, and immediate pairing independently; preserve low-mode and refresh behavior.
  - (3) Provide settings section navigation, separate settings from list operations, and preserve input/list state on return.
  - (4) Migrate UCID fields and synchronization metadata idempotently; preserve revisions, deletions, and unrelated changes.
  - (5) Remove obsolete pairing checks and only proven redundant checks elsewhere; retain state and boundary protection.
  - (6) Update paired docs and generated output; run static checks/build and independent review. Do not execute tests or `npm run verify`.
  - (7) Lint, Markdown lint, typecheck, build, generated-output check, and independent review passed. Tests and full verify were not run by user instruction.

- [x] (C) Repair UCID detection layout and unify Settings with the API section's vertical layout.
  - (0) Baseline: `5d7f9a91c954a64e81e5ad1f184733cc7393ac4f`.
  - (1) Match eight navigation destinations to eight sections with consistent headings, borders, spacing, and controls.
  - (2) Give UCID detection and each pairing option an independent field; preserve custom interval visibility and draft values.
  - (3) Keep navigation, translations, themes, scale, keyboard focus, and list-return state; prevent narrow-screen overflow.
  - (4) Update regression cases, paired docs, changelog, and generated output; run allowed static checks and independent review without tests or full verify.
  - (5) Static checks/build and independent review passed. Synthetic browser preview covered desktop, 320px light and 390px dark at maximum scale; tests/full verify were not executed.

- [x] (D) Group non-English documentation under locale folders.
  - (0) Baseline: `72e1f60b215ae4f9ba1ee3559443820a3a64db6a`.
  - (1) Keep English paths; move translated READMEs and Korean guides into `docs/<locale>/`, with matching template paths.
  - (2) Preserve translation content and credits; update relative links, locale metadata, documentation rules, generation, and release paths.
  - (3) Update affected regression cases; run lint, Markdown lint, typecheck, build, generated-output and link checks, and independent review. Do not run tests or full verify.
  - (4) All allowed checks and independent static review passed; 201 relative links across 20 documents have existing targets. Tests and full verify were not run by user instruction.

- [x] (E) Clarify disabled pagination and pair lookup directions.
  - (0) Baseline: `b91521c91b03fba00861edb364ff70432b4e043d`.
  - (1) Stop showing a loading cursor on inactive pagination; explain one-page results and preserve multi-page navigation.
  - (2) Show creation/update directions in actions, explain fallback for missing UCIDs, and label the actual direction of attempted lookups in results.
  - (3) Keep all ten translations aligned; preserve lookup policy, storage, filtering, sorting, and result export behavior.
  - (4) Update regression cases and paired docs, run allowed static/build checks and independent review. Do not run tests or full verify.
  - (5) Lint, Markdown lint, typecheck, build, generated-output check, and independent static review passed. Tests/full verify and browser visual checks were not executed; the user prohibited further Computer Use.

- [x] (F) Make debug and test logs visible and explain logging controls.
  - (0) Baseline: `2ef113511580926312cb066057d9aa5008089e77`.
  - (1) Keep severity filtering and redaction; expose enabled debug output without requiring the browser Verbose filter and make test output visible at every configured level.
  - (2) Explain event severity versus payload detail, output destinations, and bounded event coverage in all ten UI locales.
  - (3) Record normal observer attachment without comment content or channel identifiers; update regression cases/docs and run allowed checks/review without tests, verify, or Computer Use.
  - (4) Lint, Markdown lint, typecheck, build, generated-output check, and independent review passed. Tests, full verify, and Computer Use were not run.

- [x] (G) Resume development with a plus version after release bumps.
  - (0) Baseline: `ebbb72567733a2a22a5aec9244d9b23a74a36349`.
  - (1) Accept `a.b.c+` in VERSION/build output and compare base versions safely; release arguments/tags remain `a.b.c`.
  - (2) Commit/tag the release, then commit generated `a.b.c+` development output; optional master promotion targets the release tag. Preserve existing release preflight and push safeguards.
  - (3) Update regression cases and workflow docs; run allowed static/build checks and independent review without executing tests, verify, or an actual version bump/push.
  - (4) Allowed checks and independent review passed. VERSION stayed unchanged; tests, verify, actual release/push, and Computer Use were not executed. Development publication is atomic and --resume-dev preserves release guards.

- [x] (H) Add a searchable country/city timezone picker.
  - (0) Baseline: `6edcbd7bb913e8ae1f3e23915fb016c18389f418`.
  - (1) Offer browser/system, UTC, country/city zones, fixed offsets, and custom input with current offsets and country-based alphabetical sorting.
  - (2) Search localized/English countries, IANA cities, common abbreviations, and UTC offsets using bundled public IANA metadata; retain existing stored values and custom drafts.
  - (3) Support keyboard selection, Escape, focus, theme/scale, language refresh, and settings lifecycle without document-level listeners.
  - (4) Update all UI locales, regression cases and paired docs; run allowed static/build checks and independent review without tests, verify, or Computer Use.
  - (5) Lint, Markdown lint, typecheck, build, generated-output check, and independent review passed. Invalid custom-mode drafts and initial ArrowUp were corrected during review. Tests, verify, and Computer Use were not run.

- [x] (I) Mark current post-release development as 1.5.4+.
  - (0) Baseline: `2319bc4ec95f514af7dac3ef1d25d8e094d11842`.
  - (1) Publish VERSION and every generated version reference as `1.5.4+`; preserve release history and the existing `v1.5.4` tag.
  - (2) Run allowed static/build checks and independent review; do not execute tests, full verify, a release, tag mutation, push, or Computer Use.
  - (3) All allowed static/build checks and independent review passed. Current references use 1.5.4+; the existing release tag still contains plain 1.5.4. Tests, verify, release/push, and Computer Use were not executed.

- [x] (J) Emit pair progress logs while a run is in flight.
  - (0) Baseline: `41a8ae426aec489b0b28aef258436c35c3800be4`.
  - (1) Log manual start/join/failure and service queue, batch/item progress, lookup direction, page/API attempts, fallback, response status, cache hits, and persistence outcomes before completion.
  - (2) Correlate concurrent logs with numeric run/item/request IDs; exclude handles, UCIDs, API keys, URLs, raw responses, and external error text.
  - (3) Preserve lookup policy, cache, cancellation, concurrency, storage behavior, and severity/detail filtering; keep VERSION at 1.5.4+.
  - (4) Author regression cases and update paired docs; run allowed static/build checks and independent review without tests, verify, or Computer Use.
  - (5) Allowed static/build checks and independent review passed; regression cases cover pre-completion output, shared runs, fallback correlation/privacy, cache hits, persistence failures, cancellation, and timeout reason codes. Tests, verify, and Computer Use were not run.

- [x] (K) Explain stale, mismatch, and unverified states in blocked-channel rows.
  - (0) Baseline: `78c4fa00825eb362c886aa523b73c2fdc7840c06`.
  - (1) Show the state reason beside each affected channel's existing metadata: stale age threshold, differing saved UCIDs versus a stored mismatch flag, missing UCID/time versus a stored unverified flag.
  - (2) Mark unavailable causes explicitly; preserve saved errors as evidence without claiming a new lookup or inventing a cause. Keep all ten UI locales aligned.
  - (3) Preserve storage and lookup behavior, filters, pagination, selection, language refresh, and nonaffected row types; update regression cases and paired docs.
  - (4) Run allowed static/build checks and independent review; do not run tests, verify, or Computer Use. Keep VERSION at 1.5.4+.
  - (5) Allowed static/build checks and independent review passed. Stored flags retain an unknown-cause notice independently of saved errors; redundant timestamp checking was removed. Regression cases were authored; tests, verify, and Computer Use were not run.

- [x] (L) Keep reveal state scoped to one blocked comment.
  - (0) Baseline: `26817931744735fa3c82b165c1ca589210fb24aa`.
  - (1) Clicking the reveal button shows that comment across refreshes, and a different blocked comment starts collapsed when YouTube reuses the same element.

- [x] (M) Keep saved and newly entered API keys outside the YouTube document.
  - (0) `750cb8ec0862ed5a200486f8a88a07592fd502d3`.
  - (1) Verify both dialogs show saved status only and can save, cancel, test, and clear without adding a credential input to the page.

- [x] (N) Describe the full settings reset before confirmation.
  - (0) `44c6317ef320b77e191345c70c93fe59c6111fd5`.
  - (1) Verify cancellation preserves settings and confirmation resets keyword rules, logging options, and lookup settings.

- [x] (O) Enable manual pairing without a key when public-page lookup can run.
  - (0) `3cbd87309fec96d618c27ad7d1bdafdf9910b752`.
  - (1) Verify Settings, the block list, and selected-handle actions distinguish page lookup from API lookup, UID checks, and API testing.
  - (2) With stored an API-only policy enabled and no key, a full update can look up missing pairs when their creation policy uses channel pages and existing pairs are still fresh. Forced update of a selected fresh pair uses the update policy.

- [x] (P) Isolate API test progress from pairing and bind results to the tested key.
  - (0) `090ad03e809e9aa9e4ae04f1531875ecc50e1895`.
  - (1) Verify overlapping operations can finish in either order and key changes prevent stale results and quota guidance from being saved.

- [x] (Q) Support right-click on YouTube’s visible comment-author badge.
  - (0) Baseline: `f6b18cc658ba0e1d01e1a872bf0626888f42b40e`.
  - (1) A click on the author badge resolves the author; comment-body handles keep the browser menu.
