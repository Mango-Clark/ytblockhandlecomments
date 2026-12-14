<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# Changelog

[English](CHANGELOG.md) | [한국어](ko-kr/CHANGELOG.md)

Notable project changes documented here.

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- None

### Changed

- None

### Deprecated

- None

### Removed

- None

### Fixed

- None

### Security

- None

## [1.7.1] - 2026-12-15

### Added

- Preview and import a downloaded JSON or text block-list backup directly from a file.
- Support releases based on a selected commit in dev history.

### Changed

- Batch verification updates for unchanged handle and UCID pairs to speed up large refreshes.

- Build releases on temporary branches, merge them into dev with development output, and resume interrupted merges or pushes from the release tag.

- Build the searchable timezone catalog when the picker opens. Opening settings formats only the selected timezone.

- Expose the displayed block rule as the accessible name of its selection checkbox.

- Clarify TODO direct edits, carry them into the next commit, and clear completed items before a new planning cycle.

### Deprecated

- None

### Removed

- None

### Fixed

- Report failed-handle copies only after the clipboard operation succeeds.

### Security

- None

## [1.7.0] - 2026-12-06

### Added

- Hide a revealed blocked comment again using its button.

- Save block lists in v3, migrate valid older stores, and resume interrupted pair changes on reload.

- Export and import app settings as JSON without the API key or block list.

### Changed

- Verify that failed or cancelled settings imports preserve unsaved form input.

- Clarify the direct-edit workflow for planning-only TODO updates in contribution guidance and the generated TODO notice.

- Add a command that verifies the committed userscript against the build output.

- Group journal entries by handle so large pair imports avoid repeated full-list scans.

- Configure ten-locale scopes for WIKI, CHANGELOG, and CONTRIBUTING, with matching document generation and release handling.

- Consolidate the English and Korean contribution guide scope in `i18n-mason.toml`.

- Run TypeScript build, release, and test commands on Node.js without native TypeScript support.

- Test imported settings synchronization and localized invalid v3 storage feedback.

- Test settings import failure feedback and state preservation.

- Test settings backup export, confirmation, and invalid-file handling in the settings UI.

- Test invalid block-list import and storage feedback across all interface languages.

- Export unpaired and empty block lists using the v3 backup format.

- Group paired block rules and preserve pair links in JSON and text backups, verifying conflicting UCIDs on import.

### Deprecated

- None

### Removed

- None

### Fixed

- Show a storage error when the initial v3 block-list write fails during migration.

- Restore case-distinct pairs from v3 backups offline when their exact spellings do not conflict.

- Preserve timeout and cancellation in saved API key test results.

- Report a save failure when another tab's changes cause a handle addition to be rejected.

- Recover interrupted pair changes with their original matching settings after settings change.

- Preserve other channels' rules and pairs when updating a handle under case-insensitive matching.

- Build and release checks use the available English and Korean changelog and wiki templates.

- Initialize Korean release notes in Korean when given a relative changelog path.

- Refresh the settings import confirmation when the interface language changes.

- Ignore stale settings imports after navigation or a newer file selection.

- Validate legacy block-list rules and synchronization revisions before use; preserve invalid snapshots and explain recovery.

- Preserve unknown block-list storage versions and reject writes instead of overwriting them during migration.

- Reject invalid block-list JSON before applying any entries.

### Security

- Keep raw API errors out of key-test records and pairing diagnostics. Show the error category and HTTP status.

## [1.6.0] - 2026-11-30

### Added

- Install the development userscript separately with a trailing `+` version and update it from the `dev` branch.
- Blocked-channel rows explain stale, mismatch, and unverified states from saved evidence, with explicit unknown-cause notices and ten-language translations.
- Searchable console timezone selection with localized countries, IANA cities, common abbreviations, current UTC offsets, and keyboard navigation; existing system/fixed/custom settings remain compatible.
- UI and README translations for Japanese, German, Simplified/Traditional Chinese, French, Brazilian Portuguese, Russian, and Indonesian, with shared translation credits.

- Added English and Korean contribution guides covering repository workflow, documentation, commits, and validation.
- Independent lookup policies for creation, updates, and immediate pairing; settings section navigation.

### Changed

- Current post-release development is marked `1.5.4+` in VERSION and generated userscript/documentation; the `v1.5.4` release tag remains unchanged.
- Releases keep plain version tags; the bump workflow then commits `a.b.c+` development output on dev. Builds accept the plus marker, version comparisons use the base version, and optional master promotion targets the release tag.
- Non-English documentation and matching templates now use locale folders under `docs/`; relative language/document links and Korean release changelog handling follow the new paths.
- Language selection now offers ten locales and browser-based automatic selection with English fallback; saved English/Korean choices remain compatible. All catalogs share a typed message contract, and localized READMEs participate in transactional generation and releases.
- Current README and contribution guidance describe the latest pairing/settings behavior and translation workflow.

- Settings now uses eight uniform sections with headings above vertical fields, help, and actions; display/theme share one section and diagnostics remain under logs.

- Pair updates follow stable UCIDs to current handles and replace previous handle rules. UID names and stored/synchronized metadata migrate to UCID fields while preserving revisions and deletions.
- Configuration lives in Settings; pair operations/status/results live in the block list. Draft inputs and list state survive navigation.
- Regression tests cover bidirectional lookup, migration, conflicts, cancellation, and partial-write recovery.

### Deprecated

- None

### Removed

- Obsolete stored-UID existence checks, old-handle re-resolution, forced update-check toggles, and API-key requirements for page lookup.

### Fixed

- Honor a newer block-list clear from another tab when recovering from a failed paired-handle rename.
- Restore all saved pair spellings when case-sensitive matching is re-enabled.
- Keep newer changes from other tabs when recovering from a failed paired-rule deletion.
- Date release notes using the release operator’s local calendar day.
- Use the handle from YouTube’s visible comment-author badge even when the label is duplicated, and ignore conflicting stale author metadata when a comment element is reused.
- Pair operations now log their start and in-flight progress instead of only completion. Debug events cover correlated item/request IDs, direction, page/API attempts and fallback, cache/HTTP/metadata outcomes, selection skips, and persistence failures without private identifiers or response text.
- Enabled debug and test logs remain visible without the browser Verbose filter. Logging settings explain severity versus payload detail; successful comment-observer attachment emits a bounded debug event without comment identifiers.
- Inactive pagination no longer looks busy; single-page results explain why navigation is unavailable. Pair actions and new per-handle results display lookup directions, including the missing-UCID creation path during updates.
- Separate UCID detection/pairing fields prevent inline layout collisions; settings inputs fit narrow screens and retain custom interval drafts.

- Queued creation skips completed pairs; transient storage failures remain retryable, and rollback preserves unrelated rules.
- Restart comment host discovery when the video or its page root changes, including after a timeout.
- Keep a revealed blocked comment from revealing another comment in a reused element.
- Preserve multiline regular expressions in text backups and accept existing mixed comma-separated imports.
- Save automatically added handles once per comment batch, applying successful additions to case variants in handle mode.
- Align matching and keyword help with the selected mode and default settings.
- Check committed generated files against current sources before verification runs tests or writes build outputs.
- Preserve whitespace in API status messages, pair results, and downloaded logs when bundling the userscript.
- Validate release arguments, downgrades, and master worktree availability before making changes.
- Serialize standalone builds and releases while allowing release checkout and commit hooks to verify and build.
- Prepare release templates and generated files together before writing either set.
- Publish the release branch, tag, and optional master update together in one atomic push.
- Report failed pair lookups and cancel active requests while reading the response.
- Preserve the original spelling of stored handle variants and prevent deleted rules from reappearing across tabs when case matching changes.
- Discard pair lookup results after the original handle rule is removed or replaced, checking persistent storage only when applying results.
- Remove UCID rules for all deleted handle case variants while preserving UCIDs still used by another pair. Report failed pair metadata writes and attempt to restore the block list.
- Clarify that the Settings reset also resets keyword automation, logging, and channel lookup settings.
- Enable pair actions without an API key when the current lookup only uses public channel pages, even if fresh pairs are skipped.
- Track Settings API tests and block-list pair actions independently, and discard API test results after the key changes.
- Preserve an active pair under a legacy case-insensitive key when deleting a different exact-case handle.
- Release obsolete comment-host discovery roots when navigating or attaching to a comment host.

### Security

- Read identity from the comment and its author area so mentions and replies cannot trigger blocking or auto-dislike.
- Update Markdown lint dependencies to versions that resolve the minimatch, smol-toml, and KaTeX advisories.
- Keep API keys out of the YouTube document. Settings shows only the saved status and uses a browser prompt to enter a replacement.

## [1.5.4] - 2026-09-19

### Added

- Added optional low-performance mode with smaller comment batches, delayed search, paused automatic pair lookup, and serial manual pair requests.
- Paginated block and pair-result lists (100 rows normally, 50 in low mode), preserving selection across pages.
- Added grouped logging controls with saved-entry status, console preview, test output, empty-state actions, and confirmed clear.

### Changed

- Published generated userscript and Markdown outputs through a staged transaction with rollback on write or rename failures, while keeping `--check` read-only.
- Moved manager selection and view-cache invalidation behind the `12a` list boundary while preserving list rendering behavior.
- Moved manager list-row rendering behind the typed `12a` list boundary while preserving the public manager entry point and row interactions.
- Removed the manager runtime's open-ended index signature and declared its app and persisted view state fields explicitly.
- Moved logging-setting validation, persistence, and retention cleanup results behind the `12b` feature boundary while keeping runtime rendering and messages unchanged.
- Moved pair-result list and dialog presentation behind the `12d` feature boundary while preserving the public manager wrappers and existing lifecycle behavior.
- Moved manager import parsing and persistence counting behind the `12c` feature boundary while preserving the public `BlockListManager` entry point and dialog behavior.
- Distinguished missing, invalid, and failed GM reads; failed baselines now block writes, migrations, and remote merges until recovery, and startup shows a safe reload diagnostic.
- Added bounded timeouts and run-scoped cancellation for page/API pair lookups, with separate timeout and cancellation results; closing a manager dialog detaches its UI while shared app work continues.
- Made pair metadata converge across tabs with per-pair revisions, deletion tombstones, clear revisions, scalar conflict ordering, idempotent remote merges, and rollback on failed merged writes.
- Made pair updates, API-test result persistence, and block-list imports report storage failures explicitly, suppress success-only side effects, and roll back partial pair mutations where possible.
- Renamed the documentation template directory to `src/template/` and updated build and release tooling references.
- Made the block-list controller own selection, filters, pagination, caches, scheduled search work, and dialog disposal; API-test and pairing busy state now have separate lifecycle owners and independent operation generations, while disposed list state is cleared and stale results are ignored after close or re-open.
- Made generated-file replacement atomic so a complete output is prepared before it replaces the userscript or documentation artifact.
- Centralized GM storage error handling, documented numeric module prefixes as reading-order guidance, and added a complete repository verification command.
- Split manager list, settings, export, and pairing feature boundaries behind a stable public manager entry point.
- Reduced duplicate settings/list rendering, repeated pair-summary work, block-save rollback copies, and saved-log status overhead.

- Tracked matcher-affecting settings separately so display, theme, logging, pair-policy, and API-configuration changes do not rebuild matchers or rescan comments.
- Reused a single toast live region and prevented repeated userscript injection from duplicating the stylesheet or application runtime.
- Bounded the handle lookup cache to the 256 most recently used results and reused pair summaries during notification rendering.
- Reused the block-list search index across filter-only updates and replaced list rows in one DOM operation for smoother management of large rule sets.
- Batched comment mutations per animation frame, deferred offscreen matching until intersection, and cached matching configuration outside the per-comment hot path.
- Preserved block-list search, filters, valid selections, and scroll position across adjacent manager dialogs, with a one-click filter reset.
- Batched same-turn saved-log writes, migrated legacy arrays to revisioned log state, merged concurrent cross-tab additions, and trimmed immediately after retention reductions.

### Deprecated

- None

### Removed

- None

### Fixed

- Kept accepted regex rules active when `RegExp.source` expands slash or line-terminator escaping beyond the input-length limit, preserving literal backslashes during runtime validation.

- Restored offscreen hidden comments after rule removal and ignored late intersection callbacks for detached or unobserved comments.
- Canonicalized bounded legacy log IDs by entry content to prevent duplicates across reloads, trimmed snapshots, and stale old-tab writes.
- Restored live logging status after a failed batched storage write rolls back optimistic entries.
- Limited live log updates to logging status controls so unrelated dialogs and unsaved settings input are not refreshed.
- Corrected ISO week-year and IANA-timezone ordinal/week timestamp calculations at calendar boundaries.

### Security

- Rejected repeated alternatives and nested variable repetitions even with fixed repeat counts, preventing accepted regex rules from freezing the manager while scanning many handles.

- Prevented browser freezes from regex safety-check bypasses involving nested groups and consecutive repetitions. Added conservative complexity validation before matching, including stored/imported rules and cross-tab updates; unsupported expressions are skipped.

- Omitted sensitive diagnostic fields and redacted recognizable credential or identifier values, including JWTs and API-key-shaped strings.

## [1.5.3] - 2026-08-21

### Added

- None

### Changed

- None

### Deprecated

- None

### Removed

- None

### Fixed

- Prevented the userscript from running inside YouTube `/embed*` player frames on external sites.

### Security

- None

## [1.5.2] - 2026-08-20

### Added

- None

### Changed

- Processed bulk handle-to-channel-ID pair lookups concurrently with a bounded request limit while preserving result order.

### Deprecated

- None

### Removed

- None

### Fixed

- None

### Security

- None

## [1.5.1] - 2026-07-28

### Added

- None

### Changed

- Indexed pair metadata by handle to keep repeated status lookups responsive for large block lists.

### Deprecated

- None

### Removed

- None

### Fixed

- Prevented automatic UCID-pair creation from being skipped when another pair operation is running.

### Security

- Forced patched `brace-expansion` and `js-yaml` versions in development tooling.

## [1.5.0] - 2026-07-18

### Added

- Marked default saved-setting choices in Settings dialog with muted `(Default)` label.
- Configurable cached handle-to-channel-ID lookup using public YouTube channel page by default; explicit API lookup, API fallback, intervals, on-add resolution.

### Changed

- None

### Deprecated

- None

### Removed

- None

### Fixed

- Added privacy-limited page, comments-host, extraction diagnostics to debug metrics.
- Restored API/pair controls after async errors; merged overlapping pair requests into one active run.
- Routed nested-dialog keyboard/backdrop actions to top dialog only; restored opener focus after close.
- Limited YouTube-theme discovery to direct `ytd-app` lifecycle changes; disabled theme observers outside YouTube theme modes.
- Preserved settings, rules, pair metadata, API keys, logs when Tampermonkey rejects write; showed retry guidance instead of success.
- Prevented legacy block-list entries reappearing after migrated v2 rule deletion or list clear.
- Prevented concurrent cross-tab block-list writes losing additions; add/delete/clear conflicts converge deterministically.
- Restricted handle context-menu interception to comment authors; preserved YouTube context menu for other handle links.
- Stopped comment-host discovery fallback to broad page roots; bounded failed mutation retries.
- Attached Shorts comment observation to stable panel, not single comment renderer.
- Added page-key-deduplicated YouTube SPA detection for page-data and History API updates.
- Added fallback channel-ID extraction paths and pair-mode diagnostics for missing comment channel IDs.
- Reapplied keyword/auto-dislike actions when YouTube reuses comment DOM node for new identity.

### Security

- None

## [1.4.0] - 2026-07-12

### Added

- Release-script options to fast-forward and optionally push `master` after required `origin/dev` push.

### Changed

- None

### Deprecated

- None

### Removed

- None

### Fixed

- Prevented YouTube theme observers reacting to userscript theme-class changes and repeatedly refreshing page.

### Security

- None

## [1.3.0] - 2026-07-11

### Added

- V0-V5 diagnostic-detail settings for log payloads.
- JSON/plain-text downloads and return action in block-list export dialog.
- Per-option explanations for keyword automation settings.
- Unified block/keyword automation dialog for regex rules and detailed keyword settings.
- Selectable system, YouTube, inverted, custom userscript UI themes.

### Changed

- Added spacing before settings matching group; highlighted reset actions as destructive.
- Moved detailed keyword settings from Settings, leaving master enable/disable control.

### Deprecated

- None

### Removed

- None

### Fixed

- Restored idempotent comment `⋯` menu injection for reused/delayed YouTube popups.

### Security

- None

## [1.2.0] - 2026-07-11

### Added

- Independent local log retention and browser-console logging settings with configurable level, retention, text-file download.

### Changed

- None

### Deprecated

- None

### Removed

- None

### Fixed

- None

### Security

- None

## [1.1.0] - 2026-07-11

### Added

- Selectable identity blocking with default `handle` rules or UCID pair `id` rules.
- Independent pair-update checks for stored UCID verification and handle re-resolution.
- Configurable keyword automation for comment text, author handles, pinned labels.

### Changed

- Pair creation still resolves `handle` to UCID regardless of update-check settings.
- Keyword actions deduplicate per comment; avoid duplicate block-list/pair requests.

### Deprecated

- None

### Removed

- None

### Fixed

- None

### Security

- None

## [1.0.2] - 2026-07-11

### Added

- Configurable console-log prefixes, optional timestamps, ISO/custom time formats, timezone selection.

### Changed

- Settings dialog now category-list layout with grouped controls, descriptions, automatic-save note.

### Deprecated

- None

### Removed

- None

### Fixed

- None

### Security

- None

## [1.0.1] - 2026-07-04

### Added

- Loading bars while API key tests and pair create/update actions await API responses.
- Navigation buttons between settings dialog and block list.
- Five-level text size and UI scale settings.

### Changed

- None

### Deprecated

- None

### Removed

- None

### Fixed

- Block-list dialog now appends existing settings, API, pair sections to dialog body.

### Security

- None

## [1.0.0] - 2026-07-04

### Added

- None

### Changed

- Changed readable `src/` source slices from JavaScript to TypeScript; generated userscript unchanged.
- Changed tests from JavaScript to TypeScript; Node test runner workflow unchanged.
- Changed build/version scripts from JavaScript to TypeScript; existing npm commands preserved.
- Userscript builds now bundle explicit TypeScript modules with esbuild; generated output excluded from ESLint.
- Added TypeScript project boundaries for source, script, test files, preventing editor diagnostics treating split userscript files as one strict module.
- Added project `typecheck` script running TypeScript checks for source, scripts, tests.

### Deprecated

- None

### Removed

- None

### Fixed

- None

### Security

- None

## [0.9.0] - 2026-06-24

### Added

- Blocked-comment display modes: full hide, placeholder, click-to-reveal.
- Confirmation-gated reset button for app display/matching settings.

### Changed

- Grouped related settings-dialog controls for easier scanning.

### Deprecated

- None

### Removed

- None

### Fixed

- Prevented blocked top-level comment threads hiding or auto-disliking child replies.

### Security

- None

## [0.8.0] - 2026-06-23

### Added

- Three-mode auto-dislike setting for blocked comments: off, newly hidden only, always while hidden.

### Changed

- Default auto-dislike mode now off.
- Split Korean/English i18n dictionaries into separate source files.

### Deprecated

- None

### Removed

- None

### Fixed

- None

### Security

- None

## [0.7.0] - 2026-06-18

### Added

- Separate settings dialog for API, UCID detection, regex auto-add, debug counters.
- Optional regex matched-handle auto-add; future channel comments use handle matching before regex.

### Changed

- None

### Deprecated

- None

### Removed

- None

### Fixed

- Shared UCID deletion keeps matching rules while other pairs use same UCID.
- Remote `blocked_v2` sync normalizes/deduplicates items locally.
- Watch-page pair review banner stays hidden for full stale interval after `Later` or recent pair check.
- Invalid imports remain open, exposing validation failures.

### Security

- API fetches use `referrerPolicy: 'no-referrer'`.
- Import text capped before `JSON.parse`.
- Pasted API keys sanitized before storage.

## [0.6.0] - 2026-05-20

### Added

- No-dependency `node:test` harness with local DOM shim for userscript regression tests.
- Pair-run result filtering, sorting, failed-handle copy/export helpers.
- Structured quota guidance after repeated YouTube Data API quota test failures.
- Role-based `src/` files with no-dependency build/check script for root userscript distribution file.

### Changed

- Added automated tests for manager search, dialog i18n refresh, pair result disclosure state, navigation observer reset, pair update skip/force behavior, regex safety/import literal round-trips.
- Build writes compact root userscript; readable source remains in `src/`.
- Moved support docs to `docs/`; updated internal links; kept root `README*.md` landing pages.
- Expanded regex match lists paginate results and update only affected regex row.

### Deprecated

- None

### Removed

- None

### Fixed

- None

### Security

- None

## [0.5.1] - 2026-05-20

### Added

- None

### Changed

- UCID mismatch handling replaces stale stored UCID rules with latest resolved UCID instead of retaining old channel ID.

### Deprecated

- None

### Removed

- None

### Fixed

- Plain-text regex import accepts exported `/pattern/flags` literals and escaped slash patterns.

### Security

- Added regex pattern, flag, target-length, heuristic safety checks reducing page freezes from catastrophic user regexes during comment matching/manager scans.

## [0.5.0] - 2026-05-20

### Added

- Manager dialog shows current userscript version.

### Changed

- Default `Update Pair` skips fresh verified pairs until stale interval expires; selected-handle bulk updates force refreshes for explicit requests.

### Fixed

- Reset transient comment observers/metadata caches on video navigation so long YouTube sessions avoid retaining detached comment DOM nodes.

## [0.4.0] - 2026-04-12

### Added

- New `app_settings_v1` storage for handle case-sensitivity settings
- Block-list row checkboxes, visible-results select-all, selected-count display
- `all|handle|id|regex` type filtering and handle-tag filtering in manager dialog
- Bulk actions: delete selected entries; create/update pairs for selected handles
- Manager search with indexed substring lookup
- Regex rows expose matched-handle counts, inline expansion, matching-handle selection
- Detailed per-handle pair-run results in manager and watch-page follow-up dialog
- API key testing with stored diagnostics in `youtube_data_api_v3_config`
- Menu command/dialog refresh hooks for live i18n updates
- `GM_unregisterMenuCommand` userscript grant

### Changed

- Handle rules preserve stored casing; compare per `handleCaseSensitive`
- Pair metadata matching follows same handle comparison policy as block rules
- Manager dialog adds dedicated handle case-sensitivity section and expanded list-maintenance toolbar
- Cross-tab sync refreshes local state when `app_settings_v1` and `lang` change
- API config storage now version 2; retains latest key-test result
- Watch-page pair banner can show detailed pair-run results after updates
- Refactored manager dialog to share per-render view state for visible/selected rule calculations
- Regex-row matching uses dialog-session cache; computes full match arrays only on expand or `Select matching handles`
- Selection-only actions update visible checkboxes, counters, bulk-action state without rebuilding full rule-list DOM
- Expanded comment-hiding pipeline from `/watch` to `/watch` and `/shorts/<id>`
- Refactored page sync/comments-host discovery around explicit page-mode helper
- Kept pair-banner watch-only; reused comment matching/mutation path on Shorts

### Fixed

- Comment DOM text and `/@...` links preserve exact handle casing for case-sensitive mode
- Filtered tag views show only matching handle entries, excluding unrelated `id`/`regex` rows
- Optional UCID detection toggle backed by new `pair_meta_v1` storage
- Handle↔UCID pair creation/refresh actions in manager dialog
- Pair status badges and metadata for blocked handles
- Watch-page banner prompts pair review for stale/mismatch items
- Cross-tab pair-metadata synchronization
- Local-only YouTube Data API v3 API key storage in manager dialog
- Pair creation/update use `channels.list` with `forHandle` filter
- Manager dialog gains UCID section, pair summary cards, pair timestamps
- UCID resolution requires user API key instead of channel-page scraping
- `id` rule matching controlled by UCID detection toggle, not always active
- Removing handle rule also removes paired UCID rule and pair metadata
- Pair actions disabled until API key saved
- Docs describe API-key UCID flow and local-only key storage
- Preserved handle-only blocking fallback when UCID lookup fails or pair cannot be verified
- Reduced reliance on fragile YouTube channel-page HTML for UCID lookup
- Removed main `Select matching handles` latency by avoiding whole-list rerenders on regex-row selection
- Reduced repeated manager work rebuilding search/selection state within same interaction cycle
- Blocked comments/replies now hide on supported Shorts pages instead of watch-only skipping
- Storage refresh targets active attached comments host, enabling immediate post-block hiding on Shorts

## [0.3.0] – 2026-04-07

### Added

- Lightweight performance counters at `window.__ytCommentBlockerPerf`

### Changed

- Scoped comment observation to watch pages/comments host instead of full page
- Switched refresh from broad subtree rescans to incremental processing of affected comment roots
- Cached comment handle/channel metadata per node; deduplicated `IntersectionObserver.observe()` registration

### Fixed

- Reduced YouTube UI delay from global DOM observation/repeated comment rescans

## [0.2.4] – 2025-08-17

### Added

- Userscript metadata: add `@homepage`

### Changed

- Userscript metadata: edit `@namespace`

## [0.2.3] – 2025-08-17

### Fixed

- Apply blocks/unblocks live without refresh by re-evaluating comment nodes and removing update-blocking cache guard.

## [0.2.2] – 2025-08-15

### Changed

- Docs: bump README (EN/KO) version to v0.2.2
- Docs: add one-click install raw URL and Userscript metadata section
- Docs: clarify language toggle behavior for open UI

## [0.2.1] – 2025-08-15

### Added

- Inline regex input in block-list dialog
- “Build/Test Regex” button opening regexr.com
- Sticky separated regex toolbar unaffected by scrolling

### Changed

- Reduced regex-section button height for tighter UI
- Added bilingual link bars to README/changelogs
- Updated userscript @namespace and @updateURL/@downloadURL to GitHub repo

## [0.2.0] – 2025-08-15

### Added

- Channel ID blocking with ID-first matching, handle fallback
- Regex handle blocking with validation/import/export
- i18n (Korean/English) and accessibility improvements (ARIA roles, aria-live)
- IntersectionObserver visibility processing and WeakSet node caching
- Tampermonkey language-toggle menu

### Changed

- Storage upgraded to v2 schema `{version:2, items:[{type:'id'|'handle'|'regex', ...}]}` with automatic migration
- Switched from inline hiding styles to class toggling for batched updates

### Fixed

- Reduced redundant scans via scoped refresh and rAF debounce

## [0.1.5] – 2025-08-15

### Fixed

- Optimized cross-tab sync: prevent remote-update echo writes causing cascading updates/exponential slowdown across many tabs

### Changed

- Storage avoids redundant writes when handle list unchanged

## [0.1.4] – 2025-08-14

### Changed

- Fixed block-list dialog footer so Import, Export, Close remain visible

## [0.1.3] – 2025-08-14

### Changed

- Enlarged default dialog UI for readability

### Fixed

- Widened export-list dialog
- Exported text uses real line breaks between handles

## [0.1.2] – 2025-08-08

### Added

- Added `@updateURL` and `@downloadURL` userscript metadata
- Documented storage versioning, delegated context-menu events, cross-tab sync, JSON import/export

### Changed

- Rewrote README in English; added Korean translation

## [0.1.1] – 2025-08-08

### Fixed

- Corrected "Tampermonkey" spelling in README

## [0.1.0] – 2025-08-08

### Added

- Refactored codebase to class-based OOP
- Separated automatic menu injection into `MenuEnhancer` class
- Added block-list export formats: JSON and line-by-line text
- Added JSON-schema/multi-format import
- Added versioned storage key `blockedHandles_v1` and automatic migration from legacy `blockedHandles`
- Added cross-tab sync with `GM_addValueChangeListener`
- Normalized handles to lowercase
- Added dialog focus trap
- Improved performance via MutationObserver and requestAnimationFrame debounce

### Changed

- Switched direct DOM binding to delegated event handling
- Improved list UI with dynamic rendering

### Deprecated

- Retained `blockedHandles` key; no longer used internally

### Fixed

- Fixed missed blocking in some comment threads

### Security

- Reduced XSS risk by prioritizing dialog text nodes

## [0.0.1] – 2025-07-06

### Added

- Block/unblock comment authors by right-clicking their `@handle`
- Added `MutationObserver` for live comment blocking
- Block-list popup UI for review/unblock
- Export/import block list as newline-separated text
- Added two Tampermonkey menu commands:
  - 🔍 Manage block list
  - 🗑️ Clear block list
- Custom toast notifications and simple dialog UI
