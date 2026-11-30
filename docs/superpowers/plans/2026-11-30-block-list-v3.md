# Block list v3 implementation plan

**Goal:** Migrate persisted block rules to v3 and safely validate v1/v2/v3 imports.

**Architecture:** Keep `blocked_v3` authoritative with a durable pending projection marker. Preserve revision-based `blocked_v2` bridging and the separate pair store. Validate all source versions before writes, preserve original data, and report partial synchronization distinctly.

**Tech stack:** TypeScript, synchronous Tampermonkey storage API, Node test runner.

**Spec:** [Block list v3 storage and migration](../specs/2026-11-30-block-list-v3-design.md).

## Constraints

- Retain rule revisions, clear and deletion tombstones, case variants, and pair metadata.
- Protect invalid or future-version data and never restore stale v1 data after v2/v3 exists.
- Treat v3 and v2 writes as separate; retain durable pending state and recover on restart.
- Preserve v2 compatibility, surface limitations of simultaneous old writers, and do not claim transactional guarantees unavailable from GM storage.
- Run focused tests, independent review, and full `npm run verify` for every completed patch; update generated docs and both changelogs.

## Tasks

Persist the changed v3 state and journal in the same write. The journal holds at most one operation: serialize all journaled operations and block all block-list mutations while recovery is pending, including unrelated edits, so no write can replace the journal. Check the pair entry revisions, pair clear revision, and block clear revision before recovery. An already-applied pair target is idempotent; a newer conflicting change remains a conflict and is never overwritten or blindly rolled back. Refresh the UI to show partial state and recovery guidance. Before starting, re-read the latest snapshot and pending status; after writing, check that the operation ID still matches. Surface a detected conflict and document that no CAS can eliminate the final cross-tab race. Test rollback failure, two disjoint pair operations starting concurrently and restarting, and distinguish cancellation before and after the v3 commit.

Tasks 3–5 form one delivery unit: keep v3 runtime writes disabled and do not integrate intermediate commits into `dev` until the journal, recovery, caller handling, independent review, and full verification all pass.

1. **Backup format:** Verify historical v1 and v2 imports and v3 pair validation; always export v3 including empty and unpaired lists. Cover malformed version-specific input and compatibility.
2. **Source protection:** Reject unknown or corrupt v1/v2/v3 sources without replacing them, including delayed remote events, empty writes, errors, retry, and pair-store preservation. Validate sync revisions and deleted entries before using them.
3. **Persisted v3 migration:** Add a v3 runtime snapshot with explicit migration and projection state. Migrate valid v1/v2 data without reintroducing deleted rules, preserve original sources and all case variants, and distinguish absent, empty, invalid, and failed reads. Cover startup, repeat, restart and every write-failure boundary.
4. **Compatibility bridge:** Reconcile current v2 and v3 snapshots using revision ordering before local writes, on startup and on remote callbacks; persist v3 pending state before projecting to v2 and acknowledge only after read-back. Test overlapping writers, late and repeated events, interrupted projection, old-tab changes while closed, rollback, and v3 conflict handling. Document the unavoidable no-CAS race.
5. **Pair lookup and UI:** Coordinate pair rename, clear, removal and import through a durable operation journal written atomically with v3. Record operation ID, previous and intended rules and pairs, touched revisions, and recovery stage. On restart, reconcile v2/v3, apply pair changes only if expected revisions still match, and mark conflicts without overwriting newer data. Distinguish failure before commit, pending partial commit, completed operation, and conflict in callers and UI. Verify v3, projection, pair and journal-ack failures, cancellation, shared UCIDs, concurrent edits, rollback and repeat recovery.
6. **Delivery:** Update English/Korean Wiki and changelogs, run versioned import and full migration tests, obtain independent review, run full verification, and integrate each completed commit into local `dev` without pushing.

## Interfaces and execution checks

- `src/04a-storage-validation.ts`: add validators for v3 snapshots and journal records. Require `version: 3`, `items`, `sync.clock`, `sync.entries`, and `bridge`; validate all revisions and pair intent fields before mutation. Reuse existing v1/v2 validators.
- `src/04-storage-v2.ts`: retain `StorageV2`'s public API for callers while introducing `KEY_V3 = 'blocked_v3'`. Its v3 snapshot contains `items`, `sync`, and `bridge: { legacyComplete, pending, operation }`. `operation` is null or a versioned record containing an ID, kind, phase, previous and target rule values, affected rule revisions, previous and target pair values, pair revisions, and both clear revisions. Preserve legacy source keys.
- Add a coordinator module under `src/` that returns a discriminated result: `failed-before-commit`, `pending`, `committed`, or `conflict`. Its begin operation writes rules and journal together to v3; recovery validates the snapshot, reloads both stores, merges revisions, and advances the journal only when preconditions still hold. Recovery must recognize an already-applied target and be idempotent. Pending affected operations cannot start again.
- Extend the storage result contract for every mutation, including `addHandle`, `addId`, `addRegex`, `remove`, `clear`, and bulk `setAll`. Route App, menu, keyword automation, regex automation, and manager callers through a result that distinguishes v3 committed with v2 projection pending from no commit; update actual visible state and emit a persistent actionable warning without reporting an all-stores success. Test ordinary handle/ID/regex additions and removals, not only pair operations, at every write boundary and on retry.
- Route `App.removeEntries`, `App.clearAllEntries`, `PairService._saveResolvedPair`, and `persistManagerBackup` through that coordinator. Propagate partial results to manager dialogs and notifications; closing a dialog aborts only a pre-commit lookup, never a committed recovery.
- `src/13-app.ts`: consume both `blocked_v2` and `blocked_v3` remote events by re-reading current snapshots, then refresh the UI and comment matcher. Do not trust stale callback payloads. Keep the old v2 projection readable by old clients.
- `tests/storage-v3.test.ts`: first write failing tests for validated v1/v2→v3 startup, empty state, idempotence, corrupted/future versions, clear/tombstone and case preservation, no legacy resurrection, and each v3/v2/ack read/write failure. Run `node --test tests/storage-v3.test.ts` after build.
- `tests/storage-write-failure.test.ts`, `tests/pair-service.test.ts`, and `tests/regex-and-import.test.ts`: add tests for journaled rename, delete, clear and import at each failure boundary, restart recovery, duplicate retry, pair/block clear changes, shared UCIDs, cancellation before/after commit and concurrent edits. Run each focused test file after build.
- `tests/navigation.test.ts` and `tests/storage-v2.test.ts`: simulate old/new and new/new tabs, callbacks delivered late or twice, v2 updates while v3 tabs are closed, and pending acknowledgement races. Test failure reporting and UI refresh without asserting impossible CAS guarantees.
- Implementation sequence: commit only independently complete backup/source validation changes. Keep v3 runtime code isolated until coordinator, recovery and callers work together. Build with `npm run build`, run the focused tests, request independent review, fix findings, and run `npm run verify`; then commit and fast-forward local `dev`. Leave existing user `AGENTS.md` edits intact.
